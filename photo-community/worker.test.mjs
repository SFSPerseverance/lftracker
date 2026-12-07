import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from './worker.mjs';
import { catalog, validateConfiguration } from './catalog.mjs';

const origin = 'https://photos.example.test';
const sql = await readFile(new URL('./migrations/0001_photos.sql', import.meta.url), 'utf8');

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

    t.mock.method(globalThis, 'fetch', async (url, init) => {
        if (url.endsWith('/token')) {
            assert.equal(init.body.get('redirect_uri'), origin + '/auth/callback');
            assert.ok(init.body.get('code_verifier'));
            return Response.json({ access_token: 'fixture' });
        }
        assert.equal(init.headers.Authorization, 'Bearer fixture');
        return Response.json({ sub: '12345', preferred_username: 'pilot', name: 'Test Pilot' });
    });
    const good = await call('/auth/callback?state=' + state + '&code=test', { headers: { Cookie: oauthCookie } });
    assert.equal(good.headers.get('Location'), '/upload/');
    const session = good.headers.getSetCookie().find(value => value.startsWith('__Host-lf-session=')).split(';')[0];
    const headers = { Cookie: session, Origin: origin };
    assert.equal((await (await call('/api/me', { headers })).json()).user.username, 'pilot');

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
    const top = await call('/api/photos?top=1&aircraft=1-11&livery=Generic');
    assert.equal(top.headers.get('Access-Control-Allow-Origin'), env.TRACKER_ORIGIN);
    const rows = (await top.json()).photos;
    assert.equal(rows.length, 5);
    assert.equal(rows[0].id, ids[0]);
    assert.equal((await call(rows[0].url)).headers.get('Content-Type'), 'image/png');
    assert.equal((await write(photo + '/vote', { active: false })).score, 0);
    await write('/api/logout', {});
    assert.equal((await (await call('/api/me', { headers })).json()).user, null);
});
