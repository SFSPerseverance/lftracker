// Use a top-level navigation so the Worker's SameSite=Lax OAuth cookie is available.
const response = new URLSearchParams(location.search);
const photoOrigin = response.get('state')?.startsWith('photos_')
    ? 'https://photos.legacyflight.net'
    : 'https://lftracker-photos.sfsperseverance.workers.dev';
const callback = new URL('/auth/callback', photoOrigin);
for (const key of ['code', 'state', 'error']) {
    const value = response.get(key);
    if (value) callback.searchParams.set(key, value);
}
if (callback.search) location.replace(callback.href);
