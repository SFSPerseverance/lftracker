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

export async function purgeFlightHistory(db, now = Date.now()) {
    await db.prepare('DELETE FROM flight_history WHERE captured_at < ?').bind(now - retentionMs).run();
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
