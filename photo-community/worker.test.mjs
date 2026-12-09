import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from './worker.mjs';
import { appendFlightReports, readFlightHistory } from './flight-history.mjs';
import { catalog, validateConfiguration } from './catalog.mjs';

const origin = 'https://photos.example.test';
const sql = (await Promise.all(['0001_photos.sql', '0002_flight_history.sql', '0003_photo_reports.sql'].map(file =>
    readFile(new URL('./migrations/' + file, import.meta.url), 'utf8')
))).join('\n');

function fakeBindings() {
    const sqlite = new DatabaseSync(':memory:');
    sqlite.exec('PRAGMA foreign_keys=ON; ' + sql);
    const DB = {
        prepare(text) {
            const statement = sqlite.prepare(text);
            const bind = (...args) => ({
                first: async () => statement.get(...args) || null,
                all: async () => ({ results: statement.all(...args) }),
                run: async () => ({ meta: { changes: Number(statement.run(...args).changes) } })
            });
            return { bind };
        },
        async batch(statements) {
            sqlite.exec('BEGIN');
            try {
                for (const statement of statements) await statement.run();
                sqlite.exec('COMMIT');
            } catch (error) {
                sqlite.exec('ROLLBACK');
                throw error;
            }
        }
    };
    const storage = new Map();
    const IMAGES = {
        async put(id, body, { httpMetadata }) { storage.set(id, { body, httpMetadata }); },
        async delete(id) { storage.delete(id); },
        async get(id) {
            const record = storage.get(id);
            if (!record) return null;
            return { body: record.body, writeHttpMetadata: headers => headers.set('Content-Type', record.httpMetadata.contentType) };
        }
    };
    return { DB, IMAGES, PHOTO_ORIGIN: origin, ROBLOX_CLIENT_ID: 'test', ROBLOX_CLIENT_SECRET: 'test', TRACKER_ORIGIN: 'https://tracker.example.test' };
}

test('live catalog validates livery requirements and add-ons', () => {
    const model = catalog.find(row => row.key === '757-200');
    const livery = model.liveries.find(row => row.required?.Engines);
    const config = { Engines: livery.required.Engines, SatCom: 'Y', Winglets: 'W' };
    assert.deepEqual(validateConfiguration(model.key, livery.name, config), config);
    assert.equal(validateConfiguration(model.key, livery.name, { ...config, Engines: config.Engines === 'PW' ? 'RB' : 'PW' }), null);
    assert.equal(validateConfiguration(model.key, livery.name, { ...config, unknown: 'Y' }), null);
    assert.equal(validateConfiguration(model.key, livery.name, {}), null);
    assert.equal(validateConfiguration('Falcon-20F', 'Generic', {}) != null, true);
});

test('Roblox sign-in, session auth, uploads, ranked photos, votes, and comments', async t => {
    const env = fakeBindings();
    const call = (path, init) => worker.fetch(new Request(origin + path, init), env);
    const login = await call('/auth/login?next=upload');
    assert.equal(login.status, 303);
    const authorize = new URL(login.headers.get('Location'));
    const state = authorize.searchParams.get('state');
    assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
    const oauthCookie = login.headers.get('Set-Cookie').split(';')[0];
    const callback = await call('/auth/callback?state=bad&code=test', { headers: { Cookie: oauthCookie } });
    assert.equal(callback.headers.get('Location'), '/upload/?signin=failed');

    let profile = { sub: '12345', preferred_username: 'pilot', name: 'Test Pilot' };
    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (url === 'https://games.roblox.com/v1/games/votes?universeIds=6128676256') {
            return Response.json({ data: [{ id: 6128676256, upVotes: 2337, downVotes: 1405 }] });
        }
        if (url.endsWith('/token')) {
            assert.equal(init.body.get('redirect_uri'), origin + '/auth/callback');
            assert.ok(init.body.get('code_verifier'));
            return Response.json({ access_token: 'fixture' });
        }
        assert.equal(init.headers.Authorization, 'Bearer fixture');
        return Response.json(profile);
    });
    const good = await call('/auth/callback?state=' + state + '&code=test', { headers: { Cookie: oauthCookie } });
    assert.equal(good.headers.get('Location'), '/upload/');
    const session = good.headers.getSetCookie().find(value => value.startsWith('__Host-lf-session=')).split(';')[0];
    const headers = { Cookie: session, Origin: origin };
    assert.equal((await (await call('/api/me', { headers })).json()).user.username, 'pilot');
    const ratingPath = '/api/me/game-rating';
    assert.equal((await call(ratingPath)).status, 401);
    assert.equal((await call(ratingPath, { headers })).status, 403);

    const upload = () => {
        const form = new FormData();
        form.set('image', new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0ioAAAAASUVORK5CYII=', 'base64')], { type: 'image/png' }), 'photo.png');
        form.set('livery', 'Generic');
        form.set('options', '{}');
        form.set('aircraft', '1-11');
        return form;
    };
    assert.equal((await call('/api/photos', { method: 'POST', headers: { Origin: origin }, body: upload() })).status, 401);
    assert.equal((await call('/api/photos', { method: 'POST', headers: { ...headers, Origin: 'https://other.example.test' }, body: upload() })).status, 403);
    const ids = [];
    for (let i = 0; i < 6; i++) {
        const response = await call('/api/photos', { method: 'POST', headers, body: upload() });
        assert.equal(response.status, 201);
        ids.push((await response.json()).id);
    }

    const write = async (path, data) => {
        const response = await call(path, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        assert.ok(response.ok);
        return response.json();
    };
    const photo = '/api/photos/' + ids[0];
    await write(photo + '/vote', { active: true });
    assert.equal((await write(photo + '/vote', { active: true })).score, 1);
    await write(photo + '/comments', { body: 'Great angle.' });
    assert.equal((await (await call(photo, { headers })).json()).comments[0].body, 'Great angle.');
    const top = await call('/api/photos?top=1&aircraft=1-11&livery=Generic', { headers: { Origin: env.TRACKER_ORIGIN } });
    assert.equal(top.headers.get('Access-Control-Allow-Origin'), env.TRACKER_ORIGIN);
    const rows = (await top.json()).photos;
    assert.equal(rows.length, 5);
    assert.equal(rows[0].id, ids[0]);
    const original = await call(rows[0].url);
    assert.equal(original.headers.get('Content-Type'), 'image/png');
    assert.deepEqual(await original.arrayBuffer(), await upload().get('image').arrayBuffer());
    assert.equal((await write(photo + '/vote', { active: false })).score, 0);

    profile = { sub: '56789', preferred_username: 'other', name: 'Other Pilot' };
    const albumLogin = await call('/auth/login?next=album');
    const albumState = new URL(albumLogin.headers.get('Location')).searchParams.get('state');
    const albumSession = await call('/auth/callback?state=' + albumState + '&code=test', {
        headers: { Cookie: albumLogin.headers.get('Set-Cookie').split(';')[0] }
    });
    assert.equal(albumSession.headers.get('Location'), '/?album=own');
    const otherHeaders = { Cookie: albumSession.headers.getSetCookie().find(value => value.startsWith('__Host-lf-session=')).split(';')[0], Origin: origin };
    const album = '/api/me/photos';
    assert.equal((await call(album)).status, 401);
    assert.deepEqual((await (await call(album, { headers: otherHeaders })).json()).photos, []);
    assert.equal((await (await call(album, { headers })).json()).photos.length, 6);
    assert.equal((await call(photo, { method: 'DELETE', headers: otherHeaders })).status, 404);
    assert.equal((await call(photo, { method: 'DELETE', headers: { ...headers, Origin: 'https://other.example.test' } })).status, 403);
    assert.equal((await call(photo, { method: 'DELETE', headers })).status, 200);
    assert.equal((await call(photo, { headers })).status, 404);
    assert.equal((await call(rows[0].url)).status, 404);
    assert.equal((await (await call(album, { headers })).json()).photos.length, 5);
    profile = { sub: '2484047761', preferred_username: 'owner', name: 'Owner' };
    const ownerLogin = await call('/auth/login');
    const ownerState = new URL(ownerLogin.headers.get('Location')).searchParams.get('state');
    const ownerSession = await call('/auth/callback?state=' + ownerState + '&code=test', {
        headers: { Cookie: ownerLogin.headers.get('Set-Cookie').split(';')[0] }
    });
    const ownerHeaders = { Cookie: ownerSession.headers.getSetCookie().find(value => value.startsWith('__Host-lf-session=')).split(';')[0] };
    assert.equal((await (await call('/api/me', { headers: ownerHeaders })).json()).canViewGameRating, true);
    assert.deepEqual(await (await call(ratingPath, { headers: ownerHeaders })).json(), { likes: 2337, dislikes: 1405 });
    const variants = [
        ['737-200', 'AirFlorida'],
        ['737-200', 'AirFlorida X Singapore'],
        ['737-100', 'SingaporeAirlines'],
        ['1-11', 'BritishAirways'],
        ['1-11', 'BritishAirways2'],
    ];
    for (const [type, livery] of variants) {
        await env.DB.prepare("INSERT INTO photos(id,user_id,aircraft,livery,configuration,caption,media_type,created) VALUES (?, ?, ?, ?, '{}', '', 'image/png', 1)")
            .bind(crypto.randomUUID(), '12345', type, livery).run();
    }
    async function matchingLiveries(group, aircraft = '') {
        const search = new URLSearchParams({ liveryGroup: group, aircraft });
        const { photos } = await (await call('/api/photos?' + search)).json();
        return photos.map(photo => photo.livery).sort();
    }
    assert.deepEqual(await matchingLiveries('Air Florida'), ['AirFlorida', 'AirFlorida X Singapore']);
    assert.deepEqual(await matchingLiveries('Singapore Airlines'), ['AirFlorida X Singapore', 'SingaporeAirlines']);
    assert.deepEqual(await matchingLiveries('Singapore Airlines', '737-200'), ['AirFlorida X Singapore']);
    assert.deepEqual(await matchingLiveries('British Airways'), ['BritishAirways', 'BritishAirways2']);
    const related = new URLSearchParams({ aircraft: '1-11', livery: 'Generic', exclude: ids[1] });
    const relatedPhotos = (await (await call('/api/photos?' + related)).json()).photos;
    assert.equal(relatedPhotos.length, 4);
    assert.ok(relatedPhotos.every(photo => photo.id !== ids[1] && photo.livery === 'Generic'));
    const collaboration = new URLSearchParams();
    collaboration.append('liveryGroup', 'Air Florida');
    collaboration.append('liveryGroup', 'Singapore Airlines');
    const shared = (await (await call('/api/photos?' + collaboration)).json()).photos;
    assert.equal(shared.length, 3);
    const reportEndpoint = '/api/photos/' + ids[1] + '/report';
    const reportQueue = '/api/moderation/reports';
    const sendReport = (headers, reason) => call(reportEndpoint, {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ reason })
    });
    assert.equal((await sendReport({ Origin: origin }, 'Wrong livery')).status, 401);
    assert.equal((await sendReport(otherHeaders, ' ')).status, 400);
    assert.equal((await sendReport(otherHeaders, 'Wrong livery')).status, 201);
    assert.equal((await sendReport(otherHeaders, 'Duplicate')).status, 409);
    assert.equal((await call(reportQueue, { headers: otherHeaders })).status, 403);
    assert.equal((await call(reportQueue)).status, 401);
    const { reports } = await (await call(reportQueue, { headers: ownerHeaders })).json();
    assert.equal(reports[0].reason, 'Wrong livery');
    assert.equal(reports[0].photo.id, ids[1]);
    assert.equal(reports[0].photo.url, '/images/' + ids[1]);
    assert.equal((await call('/api/photos/' + ids[1], { method: 'DELETE', headers: { ...ownerHeaders, Origin: origin } })).status, 200);
    assert.equal((await call('/images/' + ids[1])).status, 404);
    assert.deepEqual((await (await call(reportQueue, { headers: ownerHeaders })).json()).reports, []);
    await write('/api/logout', {});
    assert.equal((await (await call('/api/me', { headers })).json()).user, null);
});

test('flight history deduplicates points and separates aircraft and servers', async () => {
    const { DB } = fakeBindings();
    const tracks = Object.create(null);
    appendFlightReports(tracks, [
        { id: 'TEST', serverId: 'server-a', latitude: 0.111111, longitude: 2, altitude: 555.3, timestamp: 100 },
        { id: 'TEST', serverId: 'server-a', latitude: 0.111111, longitude: 2, altitude: 555.3, timestamp: 100 },
        { id: 'TEST', serverId: 'server-b', latitude: -8, longitude: 2, altitude: 1000, timestamp: 101 },
        { id: 'TEST', serverId: 'server-a', latitude: 0.2, longitude: 3, altitude: null, timestamp: 102 },
        { id: 'OTHER', serverId: 'server-a', latitude: 30, longitude: 5, timestamp: 102 },
    ], 102);
    await DB.prepare('INSERT INTO flight_history VALUES (?,?)').bind(100000, JSON.stringify(tracks)).run();
    await DB.prepare('INSERT INTO flight_history VALUES (?,?)').bind(110000, JSON.stringify(tracks)).run();
    assert.deepEqual(await readFlightHistory(DB, 'TEST', 'server-a', 120000), [[100, 0.11111, 2, 555], [102, 0.2, 3, null]]);
    assert.deepEqual(await readFlightHistory(DB, 'TEST', 'server-b', 120000), [[101, -8, 2, 1000]]);
    assert.deepEqual(await readFlightHistory(DB, 'TEST', 'server-a', 120000 + 86400000), []);
});
