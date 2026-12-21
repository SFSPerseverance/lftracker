import { validateConfiguration } from './catalog.mjs';
import { getLiveryCatalog } from './public-liveries.mjs';
import { liveryFilterLabels } from './site/livery-labels.mjs';
import { purgeFlightHistory, readFlightHistory } from './flight-history.mjs';

const roblox = 'https://apis.roblox.com/oauth/v1';
const brandedPhotoOrigin = 'https://photos.legacyflight.net';
const siteOwnerId = '2484047761';
const photoIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
// Universe ID of the LegacyFlight Beta I start place, 17883602911.
const legacyFlightUniverseId = 6128676256;
const maxImageBytes = 6 * 1024 * 1024;
const sessionAge = 7 * 86400;
const now = () => Math.floor(Date.now() / 1000);
const url64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const random = () => url64(crypto.getRandomValues(new Uint8Array(32)));
const hash = async text => url64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

class RequestError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

function json(data, status = 200, headers = {}) {
    return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

function trackerCors(request, env) {
    const origin = request.headers.get('Origin');
    const allowed = [env.TRACKER_ORIGIN, 'https://tracker.legacyflight.net'].filter(Boolean);
    if (origin && allowed.includes(origin)) return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
    return { Vary: 'Origin' };
}

async function getLegacyFlightVotes() {
    try {
        const response = await fetch('https://games.roblox.com/v1/games/votes?universeIds=' + legacyFlightUniverseId, {
            signal: AbortSignal.timeout(8000)
        });
        if (response.ok) {
            const { data } = await response.json();
            const votes = data?.find(game => game.id === legacyFlightUniverseId);
            if ([votes?.upVotes, votes?.downVotes].every(count => Number.isSafeInteger(count) && count >= 0)) {
                return json({ likes: votes.upVotes, dislikes: votes.downVotes });
            }
        }
    } catch (error) {
        console.warn('Roblox vote counts could not be loaded', error);
    }
    throw new RequestError(502, 'ROBLOX vote counts are temporarily unavailable.');
}

function cookie(request, key) {
    return request.headers.get('Cookie')?.split('; ').find(part => part.startsWith(key + '='))?.slice(key.length + 1);
}

function setCookie(key, value, age) {
    return `${key}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
}

function redirect(location, cookies) {
    const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
    for (const value of cookies) headers.append('Set-Cookie', value);
    return new Response(null, { status: 303, headers });
}

async function currentUser(request, db) {
    const session = cookie(request, '__Host-lf-session');
    if (!session || !/^[\w-]{43}$/.test(session)) return null;
    return db.prepare('SELECT users.* FROM sessions JOIN users ON user_id = users.id WHERE token_hash = ? AND expires > ?')
        .bind(await hash(session), now()).first();
}

async function robloxLogin(request, env, url) {
    if (!env.ROBLOX_CLIENT_ID || !env.ROBLOX_CLIENT_SECRET || !env.PHOTO_ORIGIN) {
        throw new RequestError(503, 'ROBLOX sign-in has not been configured.');
    }
    const photoOrigin = new URL(env.PHOTO_ORIGIN);
    const callback = env.ROBLOX_REDIRECT_URI ||
        (photoOrigin.origin === 'https://lftracker-photos.sfsperseverance.workers.dev'
            ? 'https://sfsperseverance.github.io/lftracker/photos/auth/callback.html'
            : new URL('/auth/callback', photoOrigin).href);
    if (url.pathname === '/auth/login') {
        const state = (url.origin === brandedPhotoOrigin ? 'photos_' : 'worker_') + random();
        const verifier = random();
        const next = url.searchParams.get('next');
        const destination = ['upload', 'album'].includes(next) || photoIdPattern.test(next || '') ? next : 'gallery';
        const authorize = new URL(roblox + '/authorize');
        authorize.search = new URLSearchParams({
            client_id: env.ROBLOX_CLIENT_ID, redirect_uri: callback, response_type: 'code',
            scope: 'openid profile', state, code_challenge: await hash(verifier), code_challenge_method: 'S256'
        });
        return redirect(authorize.href, [setCookie('__Host-lf-oauth', state + '.' + verifier + '.' + destination, 600)]);
    }

    const [state, verifier, destination] = (cookie(request, '__Host-lf-oauth') || '').split('.');
    const code = url.searchParams.get('code');
    const returnPage = destination === 'upload' ? '/upload/' : destination === 'album' ? '/?album=own' :
        photoIdPattern.test(destination || '') ? '/?photo=' + destination : '/';
    const failurePage = returnPage + (returnPage.includes('?') ? '&' : '?') + 'signin=failed';
    const clearState = setCookie('__Host-lf-oauth', '', 0);
    if (!code || !state || !verifier || state !== url.searchParams.get('state')) {
        return redirect(failurePage, [clearState]);
    }

    const token = await fetch(roblox + '/token', {
        method: 'POST',
        body: new URLSearchParams({
            grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: callback,
            client_id: env.ROBLOX_CLIENT_ID, client_secret: env.ROBLOX_CLIENT_SECRET
        })
    });
    if (!token.ok) return redirect(failurePage, [clearState]);
    const { access_token } = await token.json();
    if (!access_token) return redirect(failurePage, [clearState]);
    const profile = await fetch(roblox + '/userinfo', { headers: { Authorization: 'Bearer ' + access_token } });
    if (!profile.ok) return redirect(failurePage, [clearState]);
    const { sub, preferred_username: username, name } = await profile.json();
    if (!/^\d+$/.test(sub) || typeof username !== 'string') return redirect(failurePage, [clearState]);
    const session = random();
    await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE expires <= ?').bind(now()),
        env.DB.prepare('INSERT INTO users VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET username=excluded.username, display_name=excluded.display_name')
            .bind(sub, username, typeof name === 'string' ? name : username),
        env.DB.prepare('INSERT INTO sessions VALUES (?, ?, ?)').bind(await hash(session), sub, now() + sessionAge)
    ]);
    return redirect(returnPage, [clearState, setCookie('__Host-lf-session', session, sessionAge)]);
}

async function boundedBody(request, limit) {
    const declared = Number(request.headers.get('Content-Length'));
    if (declared > limit) throw new RequestError(413, 'The upload is too large.');
    if (!request.body) throw new RequestError(400, 'A request body is required.');
    const reader = request.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) {
            await reader.cancel();
            throw new RequestError(413, 'The upload is too large.');
        }
        chunks.push(value);
    }
    return new Response(new Blob(chunks), { headers: { 'Content-Type': request.headers.get('Content-Type') || 'application/octet-stream' } });
}

async function readJson(request) {
    try {
        return await (await boundedBody(request, 4096)).json();
    } catch (error) {
        if (error instanceof RequestError) throw error;
        throw new RequestError(400, 'Invalid request data.');
    }
}

function supportedImageType(bytes) {
    if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => bytes[i] === byte)) return 'image/png';
    if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
    const text = new TextDecoder().decode(bytes.slice(0, 12));
    if (text.startsWith('RIFF') && text.slice(8) === 'WEBP') return 'image/webp';
    return null;
}

function photoOutput(row) {
    const { configuration, ...data } = row;
    return { ...data, configuration: JSON.parse(configuration), url: '/images/' + row.id, page: '/?photo=' + row.id };
}

const selectPhoto = 'SELECT p.id,p.aircraft,p.livery,p.configuration,p.caption,p.created,p.score,u.username FROM photos p JOIN users u ON p.user_id=u.id';

async function listPhotoReports(db, page) {
    const offset = Math.min(1000, Math.max(0, Number.parseInt(page, 10) || 0)) * 25;
    const { results } = await db.prepare(`SELECT r.photo_id, r.reason, r.created, p.aircraft, p.livery, uploader.username,
        reporter.username AS reporter FROM photo_reports r JOIN photos p ON p.id = r.photo_id
        JOIN users uploader ON uploader.id = p.user_id JOIN users reporter ON reporter.id = r.reporter_id
        ORDER BY r.created DESC, r.photo_id, r.reporter_id LIMIT 26 OFFSET ?`).bind(offset).all();
    return json({
        reports: results.slice(0, 25).map(({ photo_id, reason, created, reporter, ...photo }) => ({
            reason, created, reporter,
            photo: { ...photo, id: photo_id, url: '/images/' + photo_id, page: '/?photo=' + photo_id }
        })),
        more: results.length > 25
    });
}
async function listPhotos(db, url, headers, ownerId) {
    const aircraft = url.searchParams.get('aircraft');
    const livery = url.searchParams.get('livery');
    const groups = !ownerId ? url.searchParams.getAll('liveryGroup').filter(Boolean).slice(0, 4) : [];
    const exclude = url.searchParams.get('exclude');
    const top = !ownerId && url.searchParams.get('top') === '1';
    if (top && (!aircraft || !livery)) throw new RequestError(400, 'Aircraft and livery are required.');
    const page = Math.min(1000, Math.max(0, Number.parseInt(url.searchParams.get('page'), 10) || 0));
    const clauses = [], values = [];
    if (ownerId) { clauses.push('p.user_id = ?'); values.push(ownerId); }
    if (aircraft) { clauses.push('p.aircraft = ?'); values.push(aircraft); }
    if (livery) { clauses.push('p.livery = ?'); values.push(livery); }
    if (exclude && !top) { clauses.push('p.id <> ?'); values.push(exclude); }
    if (groups.length && !top) {
        const selected = new Set(groups.map(group => group.toLowerCase()));
        const variants = (await getLiveryCatalog()).flatMap(model => model.liveries
            .filter(livery => liveryFilterLabels(livery).some(label => selected.has(label.toLowerCase())))
            .map(livery => [model.key, livery.name]));
        if (!variants.length) return json({ photos: [], more: false }, 200, headers);
        clauses.push("(p.aircraft, p.livery) IN (SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?))");
        values.push(JSON.stringify(variants));
    }
    const where = clauses.length ? ' WHERE ' + clauses.join(' AND ') : '';
    const order = top ? 'p.score DESC, p.created DESC, p.id' : 'p.created DESC, p.id';
    const limit = top ? 5 : exclude ? 12 : 24;
    const { results } = await db.prepare(selectPhoto + where + ' ORDER BY ' + order + ' LIMIT ? OFFSET ?')
        .bind(...values, limit + (top ? 0 : 1), top ? 0 : page * limit).all();
    return json({ photos: results.slice(0, limit).map(photoOutput), more: results.length > limit }, 200, headers);
}

async function createPhoto(request, env, user) {
    let form;
    try {
        form = await (await boundedBody(request, maxImageBytes + 65536)).formData();
    } catch (error) {
        if (error instanceof RequestError) throw error;
        throw new RequestError(400, 'Use the photo upload form.');
    }
    const file = form.get('image');
    const caption = String(form.get('caption') || '').trim();
    if (!(file instanceof File) || !file.size || file.size > maxImageBytes) throw new RequestError(400, 'Choose an image up to 6 MB.');
    if (caption.length > 300) throw new RequestError(400, 'Use a caption of 300 characters or fewer.');
    let options;
    try { options = JSON.parse(String(form.get('options') || '{}')); }
    catch { throw new RequestError(400, 'Invalid aircraft configuration.'); }
    const aircraft = String(form.get('aircraft') || ''), livery = String(form.get('livery') || '');
    const configuration = validateConfiguration(aircraft, livery, options, await getLiveryCatalog());
    if (!configuration) throw new RequestError(400, 'Choose a valid aircraft, livery and compatible options.');
    const content = await file.arrayBuffer();
    const contentType = supportedImageType(new Uint8Array(content));
    if (!contentType) throw new RequestError(415, 'Use a JPEG, PNG or WebP image.');

    const id = crypto.randomUUID(), created = now();
    await env.IMAGES.put(id, content, { httpMetadata: { contentType } });
    try {
        const result = await env.DB.prepare(`INSERT INTO photos(id,user_id,aircraft,livery,configuration,caption,media_type,created)
            SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM photos WHERE user_id = ? AND created > ?) < 10`)
            .bind(id, user.id, aircraft, livery, JSON.stringify(configuration), caption, contentType, created, user.id, created - 3600).run();
        if (!result.meta.changes) throw new RequestError(429, 'Upload limit reached. Try again in an hour.');
    } catch (error) {
        await env.IMAGES.delete(id);
        throw error;
    }
    return json({ id }, 201);
}

export default {
    async scheduled(_event, env) {
        await purgeFlightHistory(env.DB);
    },
    async fetch(request, env) {
        try {
            const url = new URL(request.url);
            const { pathname } = url;
            if (request.method === 'GET' && ['/auth/login', '/auth/callback'].includes(pathname)) {
                return await robloxLogin(request, env, url);
            }
            const image = pathname.match(/^\/images\/([0-9a-f-]{36})$/);
            if (request.method === 'GET' && image) {
                const object = await env.IMAGES.get(image[1]);
                if (!object) throw new RequestError(404, 'Photo not found.');
                const headers = new Headers({ ...trackerCors(request, env), 'Cache-Control': 'public, max-age=0, must-revalidate', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" });
                object.writeHttpMetadata(headers);
                return new Response(object.body, { headers });
            }
            if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

            if (request.method === 'GET' && pathname === '/api/flight-history') {
                const points = await readFlightHistory(env.DB, url.searchParams.get('aircraft'), url.searchParams.get('server'));
                const headers = trackerCors(request, env);
                return points ? json({ points }, 200, headers) : json({ error: 'Invalid aircraft or server.' }, 400, headers);
            }
            if (request.method === 'GET' && pathname === '/api/catalog') {
                return json({ catalog: await getLiveryCatalog() }, 200, trackerCors(request, env));
            }
            if (request.method === 'GET' && pathname === '/api/photos') return await listPhotos(env.DB, url, trackerCors(request, env));
            if (!['GET', 'POST', 'DELETE'].includes(request.method)) throw new RequestError(405, 'Method not allowed.');
            if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) throw new RequestError(403, 'Invalid request origin.');
            const user = await currentUser(request, env.DB);
            if ((request.method !== 'GET' || pathname === '/api/me/photos') && !user) throw new RequestError(401, 'Sign in with ROBLOX first.');
            const isOwner = user?.id === siteOwnerId;
            if (pathname === '/api/me' && request.method === 'GET') return json({ user, canViewGameRating: isOwner, canModerate: isOwner });
            if (pathname === '/api/moderation/reports' && request.method === 'GET') {
                if (!user) throw new RequestError(401, 'Sign in with ROBLOX first.');
                if (!isOwner) throw new RequestError(403, 'Only the site owner can view reports.');
                return await listPhotoReports(env.DB, url.searchParams.get('page'));
            }
            if (pathname === '/api/me/game-rating' && request.method === 'GET') {
                if (!user) throw new RequestError(401, 'Sign in with ROBLOX first.');
                if (!isOwner) throw new RequestError(403, 'This calculator is available to the owner.');
                return await getLegacyFlightVotes();
            }
            if (pathname === '/api/me/photos' && request.method === 'GET') return await listPhotos(env.DB, url, null, user.id);
            if (pathname === '/api/logout' && request.method === 'POST') {
                await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await hash(cookie(request, '__Host-lf-session'))).run();
                return json({ ok: true }, 200, { 'Set-Cookie': setCookie('__Host-lf-session', '', 0) });
            }
            if (pathname === '/api/photos' && request.method === 'POST') return await createPhoto(request, env, user);

            const match = pathname.match(/^\/api\/photos\/([0-9a-f-]{36})(?:\/(vote|comments|report))?$/);
            if (!match) throw new RequestError(404, 'Page not found.');
            const [, id, action] = match;
            if (!action && request.method === 'DELETE') {
                const photo = await env.DB.prepare('SELECT user_id FROM photos WHERE id=?').bind(id).first();
                if (!photo || (!isOwner && photo.user_id !== user.id)) throw new RequestError(404, 'Photo not found.');
                await env.IMAGES.delete(id);
                await env.DB.prepare('DELETE FROM photos WHERE id=? AND user_id=?').bind(id, photo.user_id).run();
                return json({ ok: true });
            }
            const photo = await env.DB.prepare(selectPhoto + ' WHERE p.id = ?').bind(id).first();
            if (!photo) throw new RequestError(404, 'Photo not found.');
            if (action === 'report' && request.method === 'POST') {
                const { reason } = await readJson(request);
                const text = typeof reason === 'string' ? reason.trim() : '';
                if (!text || text.length > 500) throw new RequestError(400, 'Enter a report reason of 1–500 characters.');
                const result = await env.DB.prepare(`INSERT INTO photo_reports (photo_id, reporter_id, reason, created)
                    SELECT id, ?, ?, ? FROM photos WHERE id = ?
                    ON CONFLICT(photo_id, reporter_id) DO NOTHING`).bind(user.id, text, now(), id).run();
                if (!result.meta.changes) throw new RequestError(409, 'You have already reported this photo, or it was removed.');
                return json({ ok: true }, 201);
            }
            if (!action && request.method === 'GET') {
                const { results: comments } = await env.DB.prepare('SELECT c.id,c.body,c.created,u.username FROM comments c JOIN users u ON c.user_id=u.id WHERE c.photo_id=? ORDER BY c.created DESC,c.id LIMIT 100').bind(id).all();
                const voted = user && await env.DB.prepare('SELECT 1 FROM votes WHERE photo_id=? AND user_id=?').bind(id, user.id).first();
                return json({ photo: photoOutput(photo), comments, voted: Boolean(voted) });
            }
            if (action === 'vote' && request.method === 'POST') {
                const { active } = await readJson(request);
                if (typeof active !== 'boolean') throw new RequestError(400, 'A vote must be on or off.');
                const sql = active ? 'INSERT OR IGNORE INTO votes(photo_id,user_id) VALUES (?,?)' : 'DELETE FROM votes WHERE photo_id=? AND user_id=?';
                await env.DB.prepare(sql).bind(id, user.id).run();
                const updated = await env.DB.prepare('SELECT score FROM photos WHERE id=?').bind(id).first();
                return json({ score: updated.score, voted: active });
            }
            if (action === 'comments' && request.method === 'POST') {
                const { body } = await readJson(request);
                const comment = typeof body === 'string' ? body.trim() : '';
                if (!comment || comment.length > 500) throw new RequestError(400, 'Comments must contain 1–500 characters.');
                const result = await env.DB.prepare(`INSERT INTO comments SELECT ?,?,?,?,? WHERE
                    (SELECT COUNT(*) FROM comments WHERE user_id=? AND created>?) < 10`)
                    .bind(crypto.randomUUID(), id, user.id, comment, now(), user.id, now() - 60).run();
                if (!result.meta.changes) throw new RequestError(429, 'Please wait before posting another comment.');
                return json({ ok: true }, 201);
            }
            throw new RequestError(405, 'Method not allowed.');
        } catch (error) {
            if (error instanceof RequestError) return json({ error: error.message }, error.status);
            console.error('Photo service request failed', error);
            return json({ error: 'Photo service temporarily unavailable.' }, 500);
        }
    }
};
