// Use a top-level navigation so the Worker's SameSite=Lax OAuth cookie is available.
const callback = new URL('https://lftracker-photos.sfsperseverance.workers.dev/auth/callback');
const response = new URLSearchParams(location.search);
for (const key of ['code', 'state', 'error']) {
    const value = response.get(key);
    if (value) callback.searchParams.set(key, value);
}
if (callback.search) location.replace(callback.href);
