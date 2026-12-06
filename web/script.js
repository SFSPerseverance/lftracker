// web/script.js  (merged + adapted)
// ---------- BEGIN MERGED FILE ----------

// ViewBox-based zoom and pan for the terrain maps
// + Aircraft tracking overlaid as SVG markers via WebSocket
// - preserves vector quality (no pixelation for vector shapes)
// - clamps panning to map edges (no infinite movement)
// - default viewBox = no-pan; zoom-in enables panning
// - wheel-to-zoom centered on pointer

const container = document.getElementById('map-container');
const svgEl = document.getElementById('map-viewport');
const airportLayer = document.getElementById('airport-layer');
const flightTrailLayer = document.getElementById('flight-trails');
const trailLegend = document.getElementById('trail-legend');
const serverFilter = document.getElementById('server-filter');
const recordedServerIds = new Set();
const MAX_TRAIL_SEGMENTS = 120;
let origVB = null;     // {x,y,w,h} original viewBox
let curVB = null;      // current viewBox being displayed
const MIN_SCALE = 1;   // cannot zoom out below default (scale = 1)
const MAX_SCALE = 20;  // upper zoom cap (times)
let currentScale = 1;  // how many times zoomed in relative to original (1 = default)

// --- aircraft tracking state (SVG-adapted) ---
const aircraftMarkers = new Map();     // id -> { g, iconEl, labelEl, state, target, lastTs }
let ws = null;
let reconnectAttempts = 0;
const maxReconnectAttempts = 5;
let reconnectTimeout = null;
const RENDER_WS_URL = (location.protocol === 'https:' ? 'wss://' : 'ws://') + 'horizon-backend-4f8h.onrender.com/ws/aircraft';

const aircraftIcons = {
    fighter: ['A10', 'MG21', 'MG37'],
    narrowbody: ['B73'],
    narrowbody_tailengine: ['BA11'],
    sevenfiveseven: ['B75'],
    fourengine: ['B74', 'MD19'],
    threeengine: ['L101', 'FA50'],
    singleprop: ['TBM7'],
    businessjet: ['CL60', 'FA20', 'FA2F'],
};

const iconFiles = {
    fighter: 'icons/a10.svg',
    narrowbody: 'icons/narrowbody.svg',
    narrowbody_tailengine: 'icons/narrowbody.svg',
    threeengine: 'icons/threeengine.svg',
    singleprop: 'icons/singleprop.svg',
    businessjet: 'icons/narrowbody.svg',
    fourengine: 'icons/fourengine.svg',
    sevenfiveseven: 'icons/sevenfiveseven.svg'
};

function getAircraftIcon(category) {
    const file = iconFiles[category] || iconFiles['narrowbody'];
    return file;
}

function getAircraftCategory(icaoCode) {
    for (const [category, prefixes] of Object.entries(aircraftIcons)) {
        if (prefixes.some(prefix => String(icaoCode || '').toUpperCase().startsWith(prefix))) {
            return category;
        }
    }
    return 'default';
}

function setAircraftInQuery(id) {
    const url = new URL(location.href);
    url.searchParams.set('aircraft', id);
    history.pushState({ aircraft: id }, '', url.toString());
}

function getAircraftFromQuery() {
    const params = new URLSearchParams(location.search);
    return params.get('aircraft');
}

const appearancePaths = new Map([
    ['atc', 'assets/retro.svg'],
    ['retro', 'assets/retro.svg'],
    ['crt', 'assets/crt.svg'],
    ['terrain', 'assets/terrain-map.svg'],
]);
const appearanceKey = 'lftracker.mapAppearance';
const appearanceSelect = document.getElementById('map-appearance');
const appearanceStatus = document.getElementById('appearance-status');
const mapArtwork = document.getElementById('map-artwork');
const settings = document.getElementById('settings');

function restoreAppearance() {
    try {
        return localStorage.getItem(appearanceKey);
    } catch {
        return null;
    }
}

function applyAppearance(appearance) {
    document.body.dataset.appearance = appearance;
    appearanceSelect.value = appearance;
    mapArtwork.setAttribute('href', appearancePaths.get(appearance));
}

function enableAppearanceSettings() {
    const saved = restoreAppearance();
    let active = appearancePaths.has(saved) ? saved : 'retro';
    let pending;
    applyAppearance(active);

    mapArtwork.addEventListener('error', () => {
        appearanceStatus.textContent = 'Map artwork could not load. Choose another appearance or try again.';
        appearanceStatus.hidden = false;
    });

    appearanceSelect.addEventListener('change', async () => {
        const next = appearanceSelect.value;
        const preview = new Image();
        pending = preview;
        preview.src = appearancePaths.get(next);
        appearanceStatus.hidden = true;

        try {
            await preview.decode();
        } catch {
            if (pending !== preview) return;
            appearanceSelect.value = active;
            appearanceStatus.textContent = 'That map could not load. Try again.';
            appearanceStatus.hidden = false;
            return;
        }

        if (pending !== preview) return;
        applyAppearance(next);
        active = next;
        try {
            localStorage.setItem(appearanceKey, next);
        } catch {
            // The selected appearance still applies for this visit.
        }
    });

    settings.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && settings.open) {
            settings.open = false;
            settings.querySelector('summary').focus();
        }
    });
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function initializeMap() {
    const { x, y, width, height } = svgEl.viewBox.baseVal;
    origVB = { x, y, w: width, h: height };
    enableAppearanceSettings();
    serverFilter.addEventListener('change', applyServerFilter);
    installAirportMarkers();
    onResize();
    enableMapNavigation();
    window.addEventListener('resize', onResize);
    initializeAircraftTracking();
}

function clampMapAxis(value, origin, mapSize, viewSize) {
    if (viewSize >= mapSize) return origin + (mapSize - viewSize) / 2;
    return clamp(value, origin, origin + mapSize - viewSize);
}

function setViewport(x, y, w, h) {
    curVB = {
        x: clampMapAxis(x, origVB.x, origVB.w, w),
        y: clampMapAxis(y, origVB.y, origVB.h, h),
        w, h
    };
    svgEl.setAttribute('viewBox', `${curVB.x} ${curVB.y} ${w} ${h}`);
    const markerScale = w / svgEl.clientWidth;
    for (const marker of airportLayer.children) {
        marker.setAttribute('transform', `translate(${marker.dataset.x}, ${marker.dataset.y}) scale(${markerScale})`);
    }
}

function viewportSize(scale) {
    const { clientWidth: width, clientHeight: height } = svgEl;
    if (!width || !height) return null;
    const unitsPerPixel = Math.max(origVB.w / width, origVB.h / height) / scale;
    return { w: width * unitsPerPixel, h: height * unitsPerPixel };
}

function zoomAt(x, y, factor) {
    const rect = svgEl.getBoundingClientRect();
    const px = (x - rect.left) / rect.width;
    const py = (y - rect.top) / rect.height;
    const scale = clamp(currentScale * factor, MIN_SCALE, MAX_SCALE);
    const size = viewportSize(scale);
    if (!size) return;
    currentScale = scale;
    setViewport(curVB.x + px * (curVB.w - size.w), curVB.y + py * (curVB.h - size.h), size.w, size.h);
}

function panMap(dx, dy) {
    const unitsPerPixel = curVB.w / svgEl.clientWidth;
    setViewport(curVB.x - dx * unitsPerPixel, curVB.y - dy * unitsPerPixel, curVB.w, curVB.h);
}

function enableMapNavigation() {
    const pointers = new Map();
    const midpoint = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
    let suppressClick = false;

    container.addEventListener('wheel', (event) => {
        if (!curVB || !event.deltaY) return;
        event.preventDefault();
        zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.125 : 1 / 1.125);
    }, { passive: false });

    container.addEventListener('pointerdown', (event) => {
        if (!curVB || event.button !== 0 || pointers.size >= 2 || event.target.closest('.airport-marker')) return;
        if (!pointers.size) suppressClick = false;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        // Capture at the target so a tap on an aircraft still selects it.
        event.target.setPointerCapture(event.pointerId);
    });

    container.addEventListener('pointermove', (event) => {
        const previous = pointers.get(event.pointerId);
        if (!previous) return;
        const before = [...pointers.values()];
        const next = { x: event.clientX, y: event.clientY };
        pointers.set(event.pointerId, next);

        if (pointers.size === 2) {
            const after = [...pointers.values()];
            const origin = midpoint(before);
            const target = midpoint(after);
            const span = distance(before);
            suppressClick = true;
            if (span > 0) zoomAt(origin.x, origin.y, distance(after) / span);
            panMap(target.x - origin.x, target.y - origin.y);
        } else if (currentScale > MIN_SCALE && (next.x !== previous.x || next.y !== previous.y)) {
            suppressClick = true;
            panMap(next.x - previous.x, next.y - previous.y);
        }
    });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        container.addEventListener(type, event => pointers.delete(event.pointerId));
    }
    container.addEventListener('click', event => {
        if (suppressClick && event.detail && !event.target.closest('.airport-marker')) event.stopPropagation();
    }, true);
}

function onResize() {
    const size = viewportSize(currentScale);
    if (!size) return;
    const previous = curVB || origVB;
    setViewport(previous.x + (previous.w - size.w) / 2, previous.y + (previous.h - size.h) / 2, size.w, size.h);
}

function gameWorldToSvg(x, z) {
    // The game HUD supplies the center and axis orientation. The visible
    // terrain outlines calibrate the width of the exported square artwork.
    const mapSpan = 60700;
    return {
        sx: origVB.x + origVB.w * (0.5 - (x - 8119.078) / mapSpan),
        sy: origVB.y + origVB.h * (0.5 - (z + 1485.646) / mapSpan)
    };
}

function installAirportMarkers() {
    const svgNS = 'http://www.w3.org/2000/svg';
    for (const airport of gameAirports) {
        const { sx, sy } = gameWorldToSvg(airport.x, airport.z);
        const marker = document.createElementNS(svgNS, 'g');
        marker.dataset.x = sx;
        marker.dataset.y = sy;
        marker.setAttribute('class', 'airport-marker');
        marker.setAttribute('aria-label', airport.name);
        marker.setAttribute('role', 'button');
        marker.setAttribute('tabindex', '0');
        marker.setAttribute('aria-controls', 'airport-panel');
        marker.setAttribute('aria-expanded', 'false');
        marker.addEventListener('click', () => showAirportDetails(airport, marker));
        marker.addEventListener('keydown', (event) => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            showAirportDetails(airport, marker);
        });
        const title = document.createElementNS(svgNS, 'title');
        title.textContent = airport.name;
        const hitArea = document.createElementNS(svgNS, 'rect');
        hitArea.setAttribute('class', 'airport-hit-area');
        hitArea.setAttribute('x', '-10');
        hitArea.setAttribute('y', '-22');
        hitArea.setAttribute('width', '53');
        hitArea.setAttribute('height', '44');
        const pin = document.createElementNS(svgNS, 'circle');
        pin.setAttribute('r', '4');
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', '9');
        label.setAttribute('y', '4');
        label.textContent = airport.code;
        marker.append(title, hitArea, pin, label);
        airportLayer.append(marker);
    }
}

// LFTrackerService encodes Roblox X/Z as synthetic longitude/latitude.
function getAircraftWorldPosition(aircraft) {
    if (Number.isFinite(aircraft.worldX) && Number.isFinite(aircraft.worldZ)) {
        return { x: aircraft.worldX, z: aircraft.worldZ };
    }
    const { latitude, longitude } = aircraft;
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

    const x = longitude * (50000 / 180) + 2500;
    const z = latitude * (25000 / 90) - 2500;
    return { x, z };
}

window.aircraftMap = window.aircraftMap || new Map(); // id -> aircraft object (source of truth)
window.aircraftList = window.aircraftList || [];     // array view (kept in sync)

function getAircraftServerId(aircraft) {
    return String(aircraft?.serverId ?? '').trim();
}

function recordServerId(aircraft) {
    const id = getAircraftServerId(aircraft);
    if (!id || recordedServerIds.has(id)) return;
    recordedServerIds.add(id);

    const option = document.createElement('option');
    option.value = id;
    option.textContent = id;
    serverFilter.append(option);
}

function aircraftMatchesServer(aircraft) {
    return !serverFilter.value || getAircraftServerId(aircraft) === serverFilter.value;
}

function updateAircraftVisibility(entry) {
    const visible = aircraftMatchesServer(entry.raw);
    const selected = String(window.selectedAircraft?.id) === String(entry.raw.id);
    entry.g.setAttribute('display', visible ? 'inline' : 'none');
    entry.g.classList.toggle('is-selected', selected);
    entry.trail.setAttribute('display', visible && selected ? 'inline' : 'none');
}

function refreshAircraftVisibility() {
    for (const entry of aircraftMarkers.values()) updateAircraftVisibility(entry);
    trailLegend.hidden = !window.selectedAircraft;
}

function applyServerFilter() {
    const selected = window.selectedAircraft;
    if (selected && !aircraftMatchesServer(window.aircraftMap.get(String(selected.id)) || selected)) {
        closeAircraftPanel();
    } else {
        refreshAircraftVisibility();
    }
}

// helper: add or merge aircraft into store and update array view
function addOrUpdateAircraftInStore(incoming) {
    if (!incoming) return null;
    const id = String(incoming.id || incoming.callsign || '').trim();
    if (!id) return null;

    const existing = window.aircraftMap.get(id) || {};
    // merge with incoming (incoming wins)
    const merged = Object.assign({}, existing, incoming, { id });
    // Ensure numeric fields are numbers if strings arrive (optional safety)
    if (merged.latitude != null) merged.latitude = Number(merged.latitude);
    if (merged.longitude != null) merged.longitude = Number(merged.longitude);
    if (merged.heading != null) merged.heading = Number(merged.heading);
    // store
    window.aircraftMap.set(id, merged);
    recordServerId(merged);
    // keep list view in sync
    window.aircraftList = Array.from(window.aircraftMap.values());
    return merged;
}

function findAircraftById(id) {
    if (!id) return null;
    const sid = String(id);
    if (window.aircraftMap && window.aircraftMap instanceof Map) {
        return window.aircraftMap.get(sid) || null;
    }
    if (window.aircraftList && Array.isArray(window.aircraftList)) {
        return window.aircraftList.find(a => String(a.id) === sid) || null;
    }
    return null;
}

// Wait until aircraft exists (poll) — cancels after timeout ms
function waitForAircraft(id, timeout = 5000, interval = 200) {
    return new Promise((resolve, reject) => {
        const start = Date.now();
        const tryFind = () => {
            const a = findAircraftById(id);
            if (a) return resolve(a);
            if (Date.now() - start >= timeout) return reject(new Error('timeout'));
            setTimeout(tryFind, interval);
        };
        tryFind();
    });
}

async function focusAircraftFromURL() {
    const id = getAircraftFromQuery();
    if (!id) return;
    // try immediate find
    const a = findAircraftById(id);
    if (a) {
        showAircraftDetails(a);
        return;
    }
    // otherwise wait for data to arrive (e.g. via websocket)
    try {
        const awaited = await waitForAircraft(id, 10000, 200); // 10s max
        showAircraftDetails(awaited);
    } catch (e) {
        console.warn('Could not find aircraft from URL:', id);
    }
}

// run on initial load
focusAircraftFromURL();

// react to hash changes or back/forward
window.addEventListener('hashchange', () => {
    focusAircraftFromURL();
});

// if using pushState / query parameter approach, listen for popstate
window.addEventListener('popstate', (ev) => {
    focusAircraftFromURL();
});

async function getPathFromSVG(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Aircraft icon could not load: ' + res.status);
    const text = await res.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "image/svg+xml");
    const path = doc.querySelector('path');
    return path ? { d: path.getAttribute('d'), transform: path.getAttribute('transform') } : null;
}

// Predict from the last two reports and fade the position correction in.
function advanceAircraft(entry, now) {
    const elapsed = Math.max(0, now - entry.startedAt);
    const prediction = Math.min(elapsed, entry.predictionLimit);
    const remaining = Math.exp(-elapsed / entry.correctionDuration);
    entry.state.x = entry.target.x + entry.velocity.x * prediction + entry.correction.x * remaining;
    entry.state.z = entry.target.z + entry.velocity.z * prediction + entry.correction.z * remaining;
    entry.state.heading = entry.target.heading + entry.headingCorrection * remaining;
}

function trailBand(altitude) {
    if (!Number.isFinite(altitude)) return 'unknown';
    const feet = altitude / 0.3048;
    if (feet < 5000) return 'low';
    if (feet < 15000) return 'mid';
    if (feet < 25000) return 'high';
    return 'upper';
}

function updateTrailEndpoint(entry) {
    entry.liveTrail.setAttribute('x1', entry.target.x);
    entry.liveTrail.setAttribute('y1', entry.target.z);
    entry.liveTrail.setAttribute('x2', entry.state.x);
    entry.liveTrail.setAttribute('y2', entry.state.z);
}

function recordFlightSegment(entry, target) {
    if (Math.hypot(target.x - entry.target.x, target.z - entry.target.z) < 0.01) return;

    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('class', 'flight-trail-' + trailBand(target.altitude));
    line.setAttribute('x1', entry.target.x);
    line.setAttribute('y1', entry.target.z);
    line.setAttribute('x2', target.x);
    line.setAttribute('y2', target.z);
    entry.trail.insertBefore(line, entry.liveTrail);
    if (entry.trail.childElementCount > MAX_TRAIL_SEGMENTS + 1) entry.trail.firstElementChild.remove();
}

function startFlightSegment(entry, target, now) {
    const previous = entry.target;
    const arrivalInterval = now - entry.startedAt;
    const sourceInterval = (target.timestamp - previous.timestamp) * 1000;
    if (Number.isFinite(sourceInterval) && sourceInterval < 0) return false;

    const dx = target.x - previous.x;
    const dz = target.z - previous.z;
    const hasMotion = entry.velocity.x !== 0 || entry.velocity.z !== 0;
    const reportedStop = Number.isFinite(target.speed) && target.speed < 3;
    // A repeated point should not zero the velocity while the last estimate is still valid.
    if (Math.hypot(dx, dz) < 0.01 && hasMotion && !reportedStop && arrivalInterval < entry.predictionLimit) {
        return true;
    }

    const interval = sourceInterval > 0 ? sourceInterval : arrivalInterval;
    const uninterrupted = interval <= 15000;
    advanceAircraft(entry, now);
    if (uninterrupted) recordFlightSegment(entry, target);

    const cadence = clamp(interval, 150, 5000);
    entry.velocity = uninterrupted
        ? { x: dx / cadence, z: dz / cadence }
        : { x: 0, z: 0 };
    entry.correction = uninterrupted
        ? { x: entry.state.x - target.x, z: entry.state.z - target.z }
        : { x: 0, z: 0 };
    entry.headingCorrection = uninterrupted ? shortAngleDiff(entry.state.heading, target.heading) : 0;
    // Limit how much a correction can cancel forward velocity when a report
    // arrives behind the marker. The offset then decays without a hard snap.
    const { x: vx, z: vz } = entry.velocity;
    const speedSquared = vx * vx + vz * vz;
    const alongTrackCorrection = speedSquared > 0
        ? (entry.correction.x * vx + entry.correction.z * vz) / speedSquared
        : 0;
    entry.correctionDuration = Math.max(clamp(cadence / 3, 100, 750), alongTrackCorrection / 0.6);
    entry.predictionLimit = clamp(cadence * 3, 3500, 10000);
    entry.startedAt = now;
    entry.target = target;
    entry.liveTrail.setAttribute('class', 'flight-trail-' + trailBand(target.altitude));
    advanceAircraft(entry, now);
    updateTrailEndpoint(entry);
    return true;
}

function upsertSVGPlane(aircraft) {
    if (!svgEl || !curVB) return;
    const id = aircraft.id || aircraft.callsign;
    const world = getAircraftWorldPosition(aircraft);
    if (!id || !world) return;

    const position = gameWorldToSvg(world.x, world.z);
    const now = performance.now();
    let entry = aircraftMarkers.get(id);
    const target = {
        x: position.sx,
        z: position.sy,
        heading: Number.isFinite(aircraft.heading) ? aircraft.heading : (entry?.target.heading ?? 0),
        altitude: aircraft.altitude,
        speed: aircraft.speed,
        timestamp: aircraft.timestamp
    };

    if (entry) {
        if (!startFlightSegment(entry, target, now)) return;
        entry.lastTs = Date.now();
        entry.raw = aircraft;
    } else {
        const svgNS = 'http://www.w3.org/2000/svg';
        const g = document.createElementNS(svgNS, 'g');
        g.setAttribute('data-aircraft-id', id);
        g.style.cursor = 'pointer';

        const iconGroup = document.createElementNS(svgNS, 'g');
        const icon = document.createElementNS(svgNS, 'path');
        icon.setAttribute('fill', 'rgb(255, 170, 0)');
        icon.setAttribute('stroke', '#000');
        icon.setAttribute('stroke-width', '12');
        icon.setAttribute('d', 'M256 20 L390 440 L256 352 L122 440 Z');
        iconGroup.append(icon);

        iconGroup.setAttribute('class', 'aircraft-silhouette');
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('class', 'aircraft-callsign-label');
        label.setAttribute('y', '-22');
        label.setAttribute('text-anchor', 'middle');
        const title = document.createElementNS(svgNS, 'title');
        g.append(title, iconGroup, label);

        g.addEventListener('click', (event) => {
            const latest = aircraftMarkers.get(id)?.raw;
            if (latest && typeof showAircraftDetails === 'function') showAircraftDetails(latest);
            event.stopPropagation();
        });

        const atcBlock = createAtcBlock(id, g);
        const trail = document.createElementNS(svgNS, 'g');
        const liveTrail = document.createElementNS(svgNS, 'line');
        liveTrail.setAttribute('class', 'flight-trail-' + trailBand(target.altitude));
        trail.append(liveTrail);
        flightTrailLayer.append(trail);
        svgEl.append(g);

        entry = {
            g, iconGroup, icon, label, title, trail, liveTrail, atcBlock,
            state: { ...target },
            target,
            startedAt: now,
            velocity: { x: 0, z: 0 },
            correction: { x: 0, z: 0 },
            headingCorrection: 0,
            correctionDuration: 100,
            predictionLimit: 0,
            lastTs: Date.now(),
            raw: aircraft
        };
        aircraftMarkers.set(id, entry);
        updateTrailEndpoint(entry);

        const category = getAircraftCategory(aircraft.icao || getGameAircraft(aircraft)?.icao);
        getPathFromSVG(getAircraftIcon(category)).then(pathData => {
            if (!pathData?.d) return;
            icon.setAttribute('d', pathData.d);
            if (pathData.transform) icon.setAttribute('transform', pathData.transform);
        }).catch(console.warn);
    }

    if (String(window.selectedAircraft?.id) === id) {
        if (aircraftMatchesServer(aircraft)) window.refreshFlightTelemetry?.(aircraft);
        else closeAircraftPanel();
    }
    updateAircraftVisibility(entry);
    const model = getGameAircraft(aircraft);
    entry.label.textContent = aircraft.callsign || '';
    entry.atcBlock.update(aircraft, model?.icao);
    entry.title.textContent = [aircraft.callsign, model?.name || aircraft.icao].filter(Boolean).join(' · ');
}

// Remove stale markers older than threshold
function cleanupStaleAircraft() {
    const now = Date.now();
    for (const [id, entry] of aircraftMarkers) {
        if (now - entry.lastTs > 30 * 1000) removeAircraftSVG(id);
    }
}

// helper to compute shortest angle difference in degrees
function shortAngleDiff(target, current) {
    let diff = (target - current) % 360;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    return diff;
}

// animation loop: smooth interpolation and place markers
function aircraftRenderLoop(now) {
    requestAnimationFrame(aircraftRenderLoop);
    if (!curVB || !svgEl.clientWidth) return;

    const markerScale = curVB.w / svgEl.clientWidth;
    for (const entry of aircraftMarkers.values()) {
        advanceAircraft(entry, now);
        updateTrailEndpoint(entry);
        entry.g.setAttribute('transform', `translate(${entry.state.x}, ${entry.state.z}) scale(${markerScale})`);
        entry.iconGroup.setAttribute('transform', `rotate(${-entry.state.heading}) scale(0.0625) translate(-256, -256)`);
    }

    if (Math.random() < 0.01) cleanupStaleAircraft();
}

function applyCRTEffect(el, { flicker = true, glow = true } = {}) {
  if (!el) return;
  el.classList.add('crt');
  if (flicker) el.classList.add('flicker');
  if (glow) el.classList.add('crt-glow');
}
function removeCRTEffect(el) {
  if (!el) return;
  el.classList.remove('crt','flicker','crt-glow');
}



// WebSocket helpers (similar reconnect/backoff logic you provided)
function initializeAircraftTracking() {
    connectWS();
    requestAnimationFrame(aircraftRenderLoop);
}

function connectWS() {
    if (!('WebSocket' in window)) {
        console.warn('WebSocket not supported in this browser.');
        return;
    }
    try {
        ws = new WebSocket(RENDER_WS_URL);
    } catch (err) {
        console.error('WS connect error', err);
        scheduleReconnect();
        return;
    }

    ws.onopen = () => {
        if (typeof showMessage === 'function') showMessage('Connected to live aircraft tracking', 'success');
        reconnectAttempts = 0;
    };

    ws.onmessage = (ev) => {
        let data;
        try { data = JSON.parse(ev.data); }
        catch (e) { console.error('WS parse error', e); return; }

        handleWSMessage(data);
    };

    ws.onclose = (ev) => {
        console.log('WS closed', ev);
        if (typeof showMessage === 'function') showMessage('Aircraft tracking disconnected', 'warning');
        // clear all markers on disconnect
        clearAllAircraftSVG();
        scheduleReconnect();
    };

    ws.onerror = (err) => {
        console.error('WS error', err);
        if (typeof showMessage === 'function') showMessage('Aircraft tracking connection error', 'error');
    };
}

function scheduleReconnect() {
    if (reconnectAttempts >= maxReconnectAttempts) {
        if (typeof showMessage === 'function') showMessage('Failed to reconnect to aircraft tracking', 'error');
        return;
    }
    const delay = Math.min(1000 * Math.pow(2, reconnectAttempts), 30000);
    reconnectAttempts++;
    console.log(`Reconnect attempt ${reconnectAttempts} in ${delay}ms`);
    reconnectTimeout = setTimeout(() => connectWS(), delay);
}

function handleWSMessage(msg) {
    switch (msg.type) {
        case 'initial_data':
            if (Array.isArray(msg.aircraft)) {
                // populate store first, then create markers from stored/merged objects
                msg.aircraft.forEach(a => {
                    const stored = addOrUpdateAircraftInStore(a);
                    if (stored) upsertSVGPlane(stored);
                });
            }
            break;
        case 'aircraft_update':
            if (Array.isArray(msg.aircraft)) {
                msg.aircraft.forEach(a => {
                    const stored = addOrUpdateAircraftInStore(a);
                    if (stored) upsertSVGPlane(stored);
                });
            }
            break;
        case 'aircraft_removed':
            if (msg.id) removeAircraftSVG(msg.id);
            break;
        case 'server_shutdown':
            if (typeof showMessage === 'function') showMessage('Server is shutting down', 'warning');
            clearAllAircraftSVG();
            break;
        default:
            console.log('Unknown WS msg type', msg.type);
    }
}

function removeAircraftSVG(id) {
    const sid = String(id);
    const entry = aircraftMarkers.get(sid);
    if (entry && entry.g && entry.g.parentNode) entry.g.parentNode.removeChild(entry.g);
    entry?.trail.remove();
    aircraftMarkers.delete(sid);
    // remove from store
    if (window.aircraftMap && window.aircraftMap.has(sid)) {
        window.aircraftMap.delete(sid);
        window.aircraftList = Array.from(window.aircraftMap.values());
    }
    if (window.selectedAircraft && String(window.selectedAircraft.id) === sid && typeof closeAircraftPanel === 'function') {
        closeAircraftPanel();
    }
}


function clearAllAircraftSVG() {
    aircraftMarkers.forEach((entry, id) => {
        if (entry.g && entry.g.parentNode) entry.g.parentNode.removeChild(entry.g);
    });
    aircraftMarkers.clear();
    flightTrailLayer.replaceChildren();
    // clear store
    if (window.aircraftMap) window.aircraftMap.clear();
    window.aircraftList = [];
    if (typeof closeAircraftPanel === 'function') closeAircraftPanel();
}

// Expose debug function similar to your original
window.checkAircraftStatus = () => {
    return {
        websocketState: ws ? ws.readyState : 'Not initialized',
        aircraftCount: aircraftMarkers.size,
        reconnectAttempts
    };
};

// Clean up on page unload
window.addEventListener('beforeunload', () => {
    if (ws) ws.close();
    if (reconnectTimeout) clearTimeout(reconnectTimeout);
});

// Make showAircraftDetails globally available if it exists in other code
// (your earlier UI panel functions from the other repo should already be defined on the page).
// If they are not present, clicking markers will simply log the aircraft.
if (typeof showAircraftDetails !== 'function') {
    window.showAircraftDetails = function (aircraft) {
        console.log('Aircraft clicked:', aircraft);
    };
}

initializeMap();
