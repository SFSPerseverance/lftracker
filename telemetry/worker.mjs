import { DurableObject } from 'cloudflare:workers';
import { appendFlightReports } from '../photo-community/flight-history.mjs';

const activeMs = 30_000;
const checkpointMs = 7_000;
const maxBodyBytes = 512 * 1024;
const allowedOrigins = new Set(['https://tracker.legacyflight.net', 'https://sfsperseverance.github.io']);
const stringFields = ['callsign', 'aircraft_type', 'icao', 'airframe', 'subtype', 'airline', 'livery', 'departure', 'arrival', 'origin', 'destination'];
const numberFields = ['pilot', 'altitude', 'speed', 'worldX', 'worldZ'];
const keyPattern = /^[A-Za-z0-9._-]{1,128}$/;

function json(data, status = 200, request = null) {
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    const origin = request?.headers.get('Origin');
    if (allowedOrigins.has(origin)) headers['Access-Control-Allow-Origin'] = origin;
    return Response.json(data, { status, headers });
}

function validateAircraft(report) {
    if (!report || typeof report !== 'object') return null;
    const { id, serverId, latitude, longitude, heading } = report;
    if (typeof id !== 'string' || typeof serverId !== 'string' || !keyPattern.test(id) || !keyPattern.test(serverId) ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
        !Number.isFinite(heading) || heading < 0 || heading > 360) return null;
    const aircraft = { id, serverId, latitude, longitude, heading };
    for (const field of stringFields) {
        if (typeof report[field] === 'string') aircraft[field] = report[field].slice(0, 160);
    }
    for (const field of numberFields) {
        if (Number.isFinite(report[field])) aircraft[field] = report[field];
    }
    for (const field of ['velocity', 'angularVelocity']) {
        const value = report[field];
        if (Number.isFinite(value)) {
            aircraft[field] = value;
        } else if (value && typeof value === 'object') {
            const x = value.x ?? value.X ?? value[0];
            const y = value.y ?? value.Y ?? value[1];
            const z = value.z ?? value.Z ?? value[2];
            if (field === 'velocity' && Number.isFinite(x) && Number.isFinite(z)) {
                aircraft.velocity = { x, z, ...(Number.isFinite(y) ? { y } : {}) };
            } else if (field === 'angularVelocity' && Number.isFinite(y)) {
                aircraft.angularVelocity = { y };
            }
        }
    }
    return aircraft;
}

async function authenticated(request, expected) {
    const token = request.headers.get('x-admin-token');
    if (!token || token.length > 256 || !/^[a-f0-9]{64}$/.test(expected || '')) return false;
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
    const expectedHash = Uint8Array.from(expected.match(/../g), byte => Number.parseInt(byte, 16));
    return crypto.subtle.timingSafeEqual(hash, expectedHash);
}

export default {
    async fetch(request, env, ctx) {
        const { pathname } = new URL(request.url);
        const stub = ctx.exports.AircraftFeed.getByName('live');
        if (pathname === '/api/aircraft' && request.method === 'POST') {
            if (!await authenticated(request, env.INGEST_TOKEN_SHA256)) return json({ ok: false, error: 'unauthorized' }, 401);
            if (Number(request.headers.get('Content-Length')) > maxBodyBytes) return json({ ok: false, error: 'payload_too_large' }, 413);
            const body = await request.arrayBuffer();
            if (body.byteLength > maxBodyBytes) return json({ ok: false, error: 'payload_too_large' }, 413);
            let reports;
            try { reports = JSON.parse(new TextDecoder().decode(body)); }
            catch { return json({ ok: false, error: 'invalid_aircraft_data' }, 400); }
            if (!Array.isArray(reports) || reports.length > 256) return json({ ok: false, error: 'invalid_aircraft_data' }, 400);
            const aircraft = reports.map(validateAircraft).filter(Boolean);
            const rejected = reports.length - aircraft.length;
            if (rejected) {
                const serverIds = new Set(reports.map(report => report?.serverId)
                    .filter(id => typeof id === 'string' && keyPattern.test(id)));
                console.warn('Invalid aircraft reports skipped', {
                    rejected,
                    accepted: aircraft.length,
                    servers: [...serverIds].map(id => id.slice(-6))
                });
                if (!aircraft.length) return json({ ok: false, error: 'invalid_aircraft_data', rejected }, 400);
            }
            return json({ ...await stub.update(aircraft), rejected });
        }
        if (request.method === 'GET' && pathname === '/api/aircraft') return json(await stub.snapshot(), 200, request);
        if (request.method === 'GET' && pathname === '/ws/aircraft') {
            const origin = request.headers.get('Origin');
            if (origin && !allowedOrigins.has(origin)) return json({ ok: false, error: 'forbidden_origin' }, 403);
            return stub.fetch(request);
        }
        return json({ ok: false, error: 'not_found' }, 404);
    },
};

export class AircraftFeed extends DurableObject {
    constructor(ctx, env) {
        super(ctx, env);
        this.sql = ctx.storage.sql;
        this.sql.exec('CREATE TABLE IF NOT EXISTS checkpoint (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
        this.sql.exec('CREATE TABLE IF NOT EXISTS history_queue (captured_at INTEGER PRIMARY KEY, payload TEXT NOT NULL)');
        const saved = this.sql.exec('SELECT payload FROM checkpoint WHERE id = 1').toArray()[0];
        this.aircraft = new Map(JSON.parse(saved?.payload || '[]').map(aircraft => [aircraft.id, aircraft]));
        this.alarmAt = null;
        this.historyTracks = Object.create(null);
    }

    activeAircraft() {
        const cutoff = (Date.now() - activeMs) / 1000;
        return [...this.aircraft.values()].filter(aircraft => aircraft.timestamp > cutoff);
    }

    snapshot() {
        const aircraft = this.activeAircraft();
        return { ok: true, aircraft, count: aircraft.length, connectedClients: this.ctx.getWebSockets().length };
    }

    send(socket, message) {
        if (socket.readyState !== WebSocket.OPEN) return;
        try { socket.send(message); }
        catch { socket.close(1011, 'Reconnect to aircraft feed'); }
    }

    broadcast(event) {
        const message = JSON.stringify({ ...event, timestamp: Date.now() });
        for (const socket of this.ctx.getWebSockets()) this.send(socket, message);
    }

    async update(reports) {
        const timestamp = Date.now() / 1000;
        for (const aircraft of reports) {
            aircraft.timestamp = timestamp;
            this.aircraft.set(aircraft.id, aircraft);
        }
        if (reports.length) {
            appendFlightReports(this.historyTracks, reports, timestamp);
            this.broadcast({ type: 'aircraft_update', aircraft: reports });
            await this.scheduleAlarm(Date.now() + checkpointMs);
        }
        return { ok: true, success: true, updated: reports.length, total: this.activeAircraft().length, connectedClients: this.ctx.getWebSockets().length };
    }

    async scheduleAlarm(at) {
        if (this.alarmAt !== null && this.alarmAt <= at) return;
        this.alarmAt = at;
        try { await this.ctx.storage.setAlarm(at); }
        catch (error) {
            if (this.alarmAt === at) this.alarmAt = null;
            throw error;
        }
    }

    async alarm() {
        this.alarmAt = null;
        const now = Date.now();
        const cutoff = (now - activeMs) / 1000;
        for (const [id, aircraft] of this.aircraft) {
            if (aircraft.timestamp <= cutoff) {
                this.aircraft.delete(id);
                this.broadcast({ type: 'aircraft_removed', id });
            }
        }
        this.sql.exec('INSERT OR REPLACE INTO checkpoint VALUES (1, ?)', JSON.stringify([...this.aircraft.values()]));
        if (Object.keys(this.historyTracks).length) {
            this.sql.exec('INSERT INTO history_queue VALUES (?, ?)', now, JSON.stringify(this.historyTracks));
            this.historyTracks = Object.create(null);
        }
        const queued = this.sql.exec('SELECT captured_at, payload FROM history_queue ORDER BY captured_at LIMIT 20').toArray();
        if (queued.length) {
            try {
                await this.env.FLIGHT_HISTORY.batch(queued.map(({ captured_at, payload }) =>
                    this.env.FLIGHT_HISTORY.prepare('INSERT OR IGNORE INTO flight_history VALUES (?, ?)').bind(captured_at, payload)));
                this.sql.exec('DELETE FROM history_queue WHERE captured_at <= ?', queued.at(-1).captured_at);
            } catch (error) {
                console.error('Flight history write failed; retaining queued reports', error);
                await this.scheduleAlarm(Date.now() + checkpointMs);
            }
        }
        if (queued.length === 20) await this.scheduleAlarm(Date.now() + checkpointMs);
        if (this.aircraft.size) {
            const oldest = Math.min(...[...this.aircraft.values()].map(aircraft => aircraft.timestamp * 1000));
            await this.scheduleAlarm(Math.max(Date.now() + 1, Math.ceil(oldest + activeMs)));
        }
    }

    fetch(request) {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket required', { status: 426 });
        const [client, server] = Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(server);
        this.send(server, JSON.stringify({ type: 'initial_data', aircraft: this.activeAircraft(), timestamp: Date.now() }));
        return new Response(null, { status: 101, webSocket: client });
    }

    webSocketMessage() {
        // Viewers only receive telemetry. No client messages are required.
    }
}
