// Set to the deployed HTTPS Worker origin to enable the community gallery.
const PHOTO_COMMUNITY_ORIGIN = 'https://photos.legacyflight.net';
const PHOTO_COMMUNITY_UPLOADS_ENABLED = false;

const photoCatalogReady = fetch(new URL('/api/catalog', PHOTO_COMMUNITY_ORIGIN), {
    signal: AbortSignal.timeout(6000)
}).then(async response => {
    if (!response.ok) return;
    const { catalog } = await response.json();
    if (!Array.isArray(catalog)) return;
    for (const model of catalog) {
        const current = gameAircraft.find(item => item.key === model.key);
        if (current) current.liveries = model.liveries;
        else gameAircraft.push(model);
    }
    for (const entry of aircraftMarkers.values()) {
        entry.filters.airline = getAircraftFilterAirline(entry.raw, getGameAircraft(entry.raw));
    }
    applyAircraftFilters();
}).catch(() => { /* The bundled game catalog is available while the photo library is offline. */ });

if (PHOTO_COMMUNITY_ORIGIN) {
    const entry = document.getElementById('photo-library-entry');
    if (entry) {
        entry.querySelector('a').href = PHOTO_COMMUNITY_ORIGIN;
        entry.hidden = false;
    }
}
