const wsEndpoint = 'https://lftracker-telemetry.sfsperseverance.workers.dev/ws/aircraft';
const snapshotEndpoint = 'https://lftracker-telemetry.sfsperseverance.workers.dev/api/aircraft';
const retentionMs = 24 * 60 * 60 * 1000;
const validKey = value => /^[A-Za-z0-9._-]{1,128}$/.test(value);
const round = value => Math.round(value * 100000) / 100000;

export function appendFlightReports(tracks, reports, now = Date.now() / 1000) {
    for (const aircraft of reports) {
        if (!aircraft || typeof aircraft !== 'object') continue;
        const { id, serverId, latitude, longitude, altitude, timestamp } = aircraft;
        if (typeof id !== 'string' || typeof serverId !== 'string' ||
            !validKey(id) || !validKey(serverId) ||
            !Number.isFinite(latitude) || !Number.isFinite(longitude) ||
            Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
        const time = Math.round(Number.isFinite(timestamp) ? timestamp : now);
        if (Math.abs(time - now) > 90) continue;
        const key = serverId + '/' + id;
        let points = tracks[key];
        if (!points) {
            if (Object.keys(tracks).length >= 500) continue;
            points = tracks[key] = [];
        }
        if (points.length >= 40 || (points.length && points.at(-1)[0] >= time)) continue;
        points.push([time, round(latitude), round(longitude), Number.isFinite(altitude) ? Math.round(altitude) : null]);
    }
}

export async function collectFlightHistory(db) {
    const started = Date.now();
    const tracks = Object.create(null);
    const persist = () => Object.keys(tracks).length
        ? db.prepare('INSERT INTO flight_history VALUES (?,?) ON CONFLICT(captured_at) DO UPDATE SET tracks=excluded.tracks')
            .bind(started, JSON.stringify(tracks)).run()
        : Promise.resolve();

    await db.prepare('DELETE FROM flight_history WHERE captured_at < ?').bind(started - retentionMs).run();
    let socket;
    try {
        const response = await fetch(wsEndpoint, { headers: { Upgrade: 'websocket' }, signal: AbortSignal.timeout(8000) });
        socket = response.webSocket;
    } catch (error) {
        console.warn('Flight history WebSocket unavailable', error);
    }
    if (!socket) {
        const response = await fetch(snapshotEndpoint, { signal: AbortSignal.timeout(8000) });
        if (response.ok) {
            const { aircraft } = await response.json();
            if (Array.isArray(aircraft)) appendFlightReports(tracks, aircraft);
        }
        await persist();
        return;
    }

    let pending = Promise.resolve();
    await new Promise(resolve => {
        const timer = setTimeout(finish, Math.max(1000, 62000 - (Date.now() - started)));
        const writer = setInterval(() => {
            pending = pending.then(persist).catch(error => console.error('Flight history write failed', error));
        }, 12000);
        function finish() {
            clearInterval(writer);
            clearTimeout(timer);
            resolve();
        }
        socket.addEventListener('message', event => {
            try {
                const report = JSON.parse(event.data);
                if (Array.isArray(report.aircraft)) appendFlightReports(tracks, report.aircraft);
            } catch (error) {
                console.warn('Invalid flight history report', error);
            }
        });
        socket.addEventListener('close', finish, { once: true });
        socket.addEventListener('error', finish, { once: true });
        socket.accept();
    });
    if (socket.readyState === 1) socket.close(1000, 'Recorder interval finished');
    await pending;
    await persist();
}

export async function readFlightHistory(db, aircraft, server, now = Date.now()) {
    if (!aircraft || !server || !validKey(aircraft) || !validKey(server)) return null;
    const path = '$."' + server + '/' + aircraft + '"';
    const { results } = await db.prepare(
        'SELECT json_extract(tracks, ?) AS points FROM flight_history WHERE captured_at >= ? AND points IS NOT NULL ORDER BY captured_at'
    ).bind(path, now - retentionMs).all();
    const points = new Map();
    for (const row of results) {
        for (const point of JSON.parse(row.points)) points.set(point[0], point);
    }
    return [...points.values()].sort((a, b) => a[0] - b[0]);
}
