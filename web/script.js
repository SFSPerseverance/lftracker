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
const airportDirectory = document.getElementById('airport-directory');
const aircraftDirectory = document.getElementById('aircraft-directory');
const directoryEmpty = document.getElementById('directory-empty');
const aircraftFilterForm = document.getElementById('aircraft-filters');
const serverFilter = document.getElementById('filter-server');
const typeFilter = document.getElementById('filter-type');
const airlineFilter = document.getElementById('filter-airline');
const minAltitudeFilter = document.getElementById('filter-altitude-min');
const maxAltitudeFilter = document.getElementById('filter-altitude-max');
const altitudeError = document.getElementById('filter-altitude-error');
const recordedServers = new Set();
let directorySignature = '';
const flightTrailLayer = document.getElementById('flight-trails');
const MAX_TRAIL_SEGMENTS = 120;
let origVB = null;     // {x,y,w,h} original viewBox
let curVB = null;      // current viewBox being displayed
const AIRCRAFT_REMOVAL_GRACE_MS = 60000;
const pendingAircraftRemovals = new Map();
let mapBaseUnitsPerPixel;
const MIN_SCALE = 1;   // cannot zoom out below default (scale = 1)
const MAX_SCALE = 20;  // upper zoom cap (times)
let currentScale = 1;  // how many times zoomed in relative to original (1 = default)

// --- aircraft tracking state (SVG-adapted) ---
const aircraftMarkers = new Map();     // id -> { g, iconEl, labelEl, state, target }
let ws = null;
let reconnectAttempts = 0;
let reconnectTimeout = null;
const AIRCRAFT_WS_URL = 'wss://lftracker-telemetry.sfsperseverance.workers.dev/ws/aircraft';
const AIRCRAFT_SNAPSHOT_URL = 'https://lftracker-telemetry.sfsperseverance.workers.dev/api/aircraft';
const iconRequests = new Map();
let lastSocketReport = -Infinity;
let socketReportVersion = 0;
let snapshotPending = false;
let snapshotTimer;

const aircraftIcons = {
    overture: ['OVERTURE', 'BOOM OVERTURE'],
    mig21: ['MG21', 'MIG21', 'MIG-21'],
    falcon20: ['FA20', 'FA2F'],
    falcon50: ['FA50'],
    md220: ['MD19', 'MD220', 'MD-220'],
    fighter: ['A10', 'A-10'],
    mig37: ['MG37', 'MIG37', 'MIG-37'],
    saturnv: ['SATURNV', 'SATURN V', 'SATURN-V'],
    santa: ['SNTA', 'SANTASLEIGH', "SANTA'S SLEIGH"],
    narrowbody: ['B73'],
    bac111: ['BA11', 'BAC111', 'BAC-111'],
    sevenfiveseven: ['B75'],
    fourengine: ['B74'],
    threeengine: ['L101'],
    singleprop: ['TBM7'],
    cl600: ['CL60'],
};

const iconFiles = {
    overture: 'icons/overture.svg',
    mig21: 'icons/mig21.svg',
    falcon20: 'icons/falcon20.svg?v=3',
    falcon50: 'icons/falcon50.svg?v=3',
    md220: 'icons/md220.svg?v=3',
    fighter: 'icons/a10.svg?v=3',
    mig37: 'icons/mig37.svg',
    saturnv: 'icons/saturnv.svg',
    santa: 'icons/santa.svg?v=7',
    narrowbody: 'icons/narrowbody.svg?v=2',
    bac111: 'icons/bac111.svg',
    threeengine: 'icons/threeengine.svg?v=2',
    singleprop: 'icons/singleprop.svg?v=2',
    cl600: 'icons/cl600.svg?v=2',
    fourengine: 'icons/fourengine.svg?v=2',
    sevenfiveseven: 'icons/sevenfiveseven.svg?v=2'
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

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function initializeMap() {
    const { x, y, width, height } = svgEl.viewBox.baseVal;
    origVB = { x, y, w: width, h: height };
    installAirportMarkers();
    onResize();
    enableMapNavigation();
    enableMapButtons();
    if (window.matchMedia('(max-width: 640px)').matches) {
        document.querySelector('.directory > details').open = false;
    }
    new ResizeObserver(onResize).observe(container);
    initializeAircraftTracking();
}

function clampMapAxis(value, origin, mapSize, viewSize) {
    // Limit the camera center to a region five map widths or heights across.
    const extra = mapSize * 2;
    const center = clamp(value + viewSize / 2, origin - extra, origin + mapSize + extra);
    return center - viewSize / 2;
}

const terrainPatterns = document.querySelectorAll('.terrain-dither');
const oceanCanvas = document.getElementById('ocean-dither');
const oceanContext = oceanCanvas.getContext('2d', { alpha: false });
const oceanFallback = document.getElementById('map-ocean');
const oceanPalette = new Uint32Array(Uint8Array.of(50, 62, 100, 255, 61, 80, 100, 255, 51, 88, 100, 255).buffer);
// Bayer thresholds distribute the second shade evenly through each 8×8 tile.
const oceanDither = [
    0, 48, 12, 60, 3, 51, 15, 63,
    32, 16, 44, 28, 35, 19, 47, 31,
    8, 56, 4, 52, 11, 59, 7, 55,
    40, 24, 36, 20, 43, 27, 39, 23,
    2, 50, 14, 62, 1, 49, 13, 61,
    34, 18, 46, 30, 33, 17, 45, 29,
    10, 58, 6, 54, 9, 57, 5, 53,
    42, 26, 38, 22, 41, 25, 37, 21
];
let oceanFrame = 0;
let oceanImage;
let oceanPixels;

function drawDitheredOcean() {
    oceanFrame = 0;
    const { clientWidth: width, clientHeight: height } = oceanCanvas;
    if (!width || !height || !curVB) return;

    if (!oceanImage || width !== oceanImage.width || height !== oceanImage.height) {
        oceanCanvas.width = width;
        oceanCanvas.height = height;
        oceanImage = oceanContext.createImageData(width, height);
        oceanPixels = new Uint32Array(oceanImage.data.buffer);
    }

    const first = Number(document.getElementById('ocean-palette').getAttribute('x1'));
    const last = Number(document.getElementById('ocean-palette').getAttribute('x2'));
    const max = oceanPalette.length - 1;
    const scale = max / (2 * (last - first));
    const dx = curVB.w / width * scale;
    const dy = curVB.h / height * scale;
    const start = (curVB.x + curVB.y - 2 * first) * scale + (dx + dy) / 2;

    let pixel = 0;
    for (let y = 0; y < height; y++) {
        const row = start + y * dy;
        const matrixRow = (y & 7) * 8;
        for (let x = 0; x < width; x++) {
            const shade = clamp(row + x * dx, 0, max);
            const base = Math.floor(shade);
            const threshold = oceanDither[matrixRow + (x & 7)];
            const index = (shade - base) * 64 > threshold + 0.5 ? base + 1 : base;
            oceanPixels[pixel++] = oceanPalette[index];
        }
    }

    oceanContext.putImageData(oceanImage, 0, 0);
    oceanFallback.setAttribute('display', 'none');
}

function setViewport(x, y, w, h) {
    curVB = {
        x: clampMapAxis(x, origVB.x, origVB.w, w),
        y: clampMapAxis(y, origVB.y, origVB.h, h),
        w, h
    };
    svgEl.setAttribute('viewBox', `${curVB.x} ${curVB.y} ${w} ${h}`);
    if (oceanContext && !oceanFrame) oceanFrame = requestAnimationFrame(drawDitheredOcean);
    const markerScale = w / svgEl.clientWidth;
    for (const pattern of terrainPatterns) pattern.setAttribute('patternTransform', `scale(${markerScale})`);
    for (const marker of airportLayer.children) {
        marker.setAttribute('transform', `translate(${marker.dataset.x}, ${marker.dataset.y}) scale(${markerScale})`);
    }
}

function viewportSize(scale) {
    const { clientWidth: width, clientHeight: height } = svgEl;
    if (!width || !height) return null;
    mapBaseUnitsPerPixel ??= Math.max(origVB.w / width, origVB.h / height);
    const unitsPerPixel = mapBaseUnitsPerPixel / scale;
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

function enableMapButtons() {
    const zoom = (factor) => {
        if (!curVB) return;
        const rect = svgEl.getBoundingClientRect();
        zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
    };
    document.getElementById('map-zoom-out').addEventListener('click', () => zoom(0.8));
    document.getElementById('map-zoom-in').addEventListener('click', () => zoom(1.25));
    document.getElementById('map-reset').addEventListener('click', () => {
        currentScale = MIN_SCALE;
        mapBaseUnitsPerPixel = undefined;
        const size = viewportSize(currentScale);
        if (!size) return;
        setViewport(origVB.x + (origVB.w - size.w) / 2, origVB.y + (origVB.h - size.h) / 2, size.w, size.h);
    });
}

function enableMapNavigation() {
    const pointers = new Map();
    const midpoint = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
    let suppressClick = false;
    let dragOrigin = null;

    container.addEventListener('wheel', (event) => {
        if (!curVB || !event.deltaY) return;
        event.preventDefault();
        zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? 1.125 : 1 / 1.125);
    }, { passive: false });

    container.addEventListener('pointerdown', (event) => {
        if (event.target.closest('.map-logo')) return;
        if (!curVB || event.button !== 0 || pointers.size >= 2) return;
        if (!pointers.size) {
            suppressClick = false;
            dragOrigin = { x: event.clientX, y: event.clientY };
        }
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
        } else if (suppressClick) {
            panMap(next.x - previous.x, next.y - previous.y);
        } else if (dragOrigin && Math.hypot(next.x - dragOrigin.x, next.y - dragOrigin.y) >= 5) {
            suppressClick = true;
            panMap(next.x - dragOrigin.x, next.y - dragOrigin.y);
        }
    });

    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        container.addEventListener(type, event => pointers.delete(event.pointerId));
    }
    container.addEventListener('click', event => {
        if (suppressClick && event.detail) event.stopPropagation();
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

function drawSantaRoute(entry) {
    const points = santaRoutePoints.map(([x, z]) => {
        const { sx, sy } = gameWorldToSvg(x, z);
        return { x: sx, z: sy, altitude: santaFlightAltitude };
    });
    const route = document.createDocumentFragment();
    points.forEach((point, index) => {
        route.append(createTrailSegment(point, points[(index + 1) % points.length]));
    });
    entry.history.replaceChildren(route);
    entry.liveTrail.setAttribute('display', 'none');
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
        const pin = document.createElementNS(svgNS, 'rect');
        pin.setAttribute('class', 'airport-pin');
        pin.setAttribute('x', '-4');
        pin.setAttribute('y', '-4');
        pin.setAttribute('width', '8');
        pin.setAttribute('height', '8');
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', '9');
        label.setAttribute('y', '4');
        label.textContent = airport.code;
        marker.append(title, hitArea, pin, label);
        airportLayer.append(marker);
        appendDirectoryItem(airportDirectory, airport.name, () => showAirportDetails(airport, marker));
    }
}

function appendDirectoryItem(list, name, activate) {
    const row = document.createElement('li');
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = name;
    control.addEventListener('click', activate);
    row.append(control);
    list.append(row);
}

function refreshFilterOptions(select, values, format = value => value) {
    const selected = select.value;
    if (selected) values.add(selected);
    const sorted = [...values].sort((a, b) => format(a).localeCompare(format(b)) || a.localeCompare(b));
    if (select.options.length === sorted.length + 1 &&
        sorted.every((value, index) => select.options[index + 1].value === value)) return;
    select.replaceChildren(select.options[0], ...sorted.map(value => new Option(format(value), value)));
    select.value = selected;
}

function matchesAircraftFilters(entry) {
    const { server, type, airline } = entry.filters;
    if ((serverFilter.value && server !== serverFilter.value) ||
        (typeFilter.value && type !== typeFilter.value) ||
        (airlineFilter.value && airline !== airlineFilter.value)) return false;
    const min = minAltitudeFilter.valueAsNumber;
    const max = maxAltitudeFilter.valueAsNumber;
    if (min > max) return false;
    if (!Number.isFinite(min) && !Number.isFinite(max)) return true;
    const altitude = entry.raw.altitude / 0.3048;
    return Number.isFinite(entry.raw.altitude) && !(altitude < min || altitude > max);
}

function refreshAircraftDirectory() {
    const total = document.getElementById('aircraft-total');
    const countLabel = '(' + aircraftMarkers.size + ' aircraft)';
    if (total.textContent !== countLabel) total.textContent = countLabel;
    const types = new Set();
    const airlines = new Set();
    const entries = [];
    for (const [id, entry] of aircraftMarkers) {
        const { type, airline } = entry.filters;
        if (type) types.add(type);
        if (airline) airlines.add(airline);
        if (matchesAircraftFilters(entry)) {
            entries.push({ id, name: entry.raw.callsign || entry.raw.icao || 'Unknown aircraft' });
        }
    }
    refreshFilterOptions(serverFilter, recordedServers, value => value.slice(-6));
    refreshFilterOptions(typeFilter, types);
    refreshFilterOptions(airlineFilter, airlines);
    entries.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    directoryEmpty.textContent = aircraftMarkers.size ? 'No aircraft match these filters.' : 'No aircraft to display.';
    const signature = JSON.stringify(entries);
    if (signature === directorySignature) return;
    directorySignature = signature;

    aircraftDirectory.replaceChildren();
    directoryEmpty.hidden = entries.length > 0;
    for (const { id, name } of entries) {
        appendDirectoryItem(aircraftDirectory, name, () => {
            const aircraft = findAircraftById(id);
            if (aircraft) showAircraftDetails(aircraft);
        });
    }
}

function applyAircraftFilters() {
    altitudeError.hidden = !(minAltitudeFilter.valueAsNumber > maxAltitudeFilter.valueAsNumber);
    refreshAircraftVisibility();
    refreshAircraftDirectory();
}

aircraftFilterForm.addEventListener('input', applyAircraftFilters);
aircraftFilterForm.addEventListener('submit', event => event.preventDefault());
aircraftFilterForm.addEventListener('reset', () => setTimeout(applyAircraftFilters, 0));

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

function getAircraftFilterAirline(aircraft, model) {
    const reported = String(aircraft.airline || '').trim();
    return getGameOperator(aircraft, model) || (/^no data$/i.test(reported) ? '' : reported);
}

function updateAircraftVisibility(entry) {
    const visible = matchesAircraftFilters(entry);
    const selected = String(window.selectedAircraft?.id) === String(entry.raw.id);
    entry.g.setAttribute('display', visible ? 'inline' : 'none');
    entry.g.classList.toggle('is-selected', selected);
    entry.trail.setAttribute('display', visible && selected ? 'inline' : 'none');
}

function refreshAircraftVisibility() {
    for (const entry of aircraftMarkers.values()) updateAircraftVisibility(entry);
}

// helper: add or merge aircraft into store and update array view
function addOrUpdateAircraftInStore(incoming) {
    if (!incoming) return null;
    const id = String(incoming.id || incoming.callsign || '').trim();
    if (!id) return null;

    const existing = window.aircraftMap.get(id) || {};
    // merge with incoming (incoming wins)
    const merged = Object.assign({}, existing, incoming, { id });
    // Motion applies to this report only. Older senders can omit either field.
    merged.velocity = incoming.velocity;
    merged.angularVelocity = incoming.angularVelocity;
    // Ensure numeric fields are numbers if strings arrive (optional safety)
    if (merged.latitude != null) merged.latitude = Number(merged.latitude);
    if (merged.longitude != null) merged.longitude = Number(merged.longitude);
    if (merged.heading != null) merged.heading = Number(merged.heading);
    // store
    window.aircraftMap.set(id, merged);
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

function getCachedAircraftIcon(url) {
    if (!iconRequests.has(url)) {
        const request = getPathFromSVG(url).catch(error => {
            iconRequests.delete(url);
            throw error;
        });
        iconRequests.set(url, request);
    }
    return iconRequests.get(url);
}

async function getPathFromSVG(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Aircraft icon could not load: ' + res.status);
    const text = await res.text();
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, "image/svg+xml");
    const path = doc.querySelector('path');
    return path ? { d: path.getAttribute('d'), transform: path.getAttribute('transform') } : null;
}

// Telemetry's synthetic position grid advances about one map unit per 1.64 metres.
const METRES_PER_TRACKER_UNIT = 1.64;
const INITIAL_MOTION_PREDICTION_MS = 6000;

function svgVelocity(velocity, heading) {
    let { x, z } = velocity ?? {};
    if (Number.isFinite(velocity)) {
        const radians = heading * Math.PI / 180;
        x = velocity * Math.sin(radians);
        z = velocity * Math.cos(radians);
    }
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    const unitsPerMillisecond = 1 / (METRES_PER_TRACKER_UNIT * 1000);
    const origin = gameWorldToSvg(0, 0);
    const next = gameWorldToSvg(x, z);
    return { x: (next.sx - origin.sx) * unitsPerMillisecond, z: (next.sy - origin.sy) * unitsPerMillisecond };
}

// Predict between reports and fade out the correction from the last marker position.
function advanceAircraft(entry, now) {
    const elapsed = Math.max(0, now - entry.startedAt);
    const prediction = Math.min(elapsed, entry.predictionLimit);
    const remaining = Math.exp(-elapsed / entry.correctionDuration);
    entry.state.x = entry.target.x + entry.velocity.x * prediction + entry.correction.x * remaining;
    entry.state.z = entry.target.z + entry.velocity.z * prediction + entry.correction.z * remaining;
    entry.state.heading = entry.target.heading + entry.target.headingRate * prediction + entry.headingCorrection * remaining;
}

const trailColors = [[102, 204, 255], [102, 255, 153], [255, 204, 102], [255, 153, 204]];
let trailGradientId = 0;

function trailColor(altitude) {
    if (!Number.isFinite(altitude)) return '#cccccc';
    const position = clamp(altitude / 0.3048 / 10000, 0, trailColors.length - 1);
    const index = Math.min(Math.floor(position), trailColors.length - 2);
    const channels = trailColors[index].map((channel, i) =>
        Math.round(channel + (trailColors[index + 1][i] - channel) * (position - index)));
    return 'rgb(' + channels.join(', ') + ')';
}

function createTrailSegment(from, to) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const line = document.createElementNS(svgNS, 'line');
    const coordinates = { x1: from.x, y1: from.z, x2: to.x, y2: to.z };
    for (const [name, value] of Object.entries(coordinates)) line.setAttribute(name, value);

    const startColor = trailColor(from.altitude);
    const endColor = trailColor(to.altitude);
    if (startColor === endColor) {
        line.setAttribute('stroke', startColor);
        return line;
    }

    const gradient = document.createElementNS(svgNS, 'linearGradient');
    gradient.id = 'trail-gradient-' + ++trailGradientId;
    gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
    for (const [name, value] of Object.entries(coordinates)) gradient.setAttribute(name, value);
    for (const [offset, color] of [['0%', startColor], ['100%', endColor]]) {
        const stop = document.createElementNS(svgNS, 'stop');
        stop.setAttribute('offset', offset);
        stop.setAttribute('stop-color', color);
        gradient.append(stop);
    }
    const defs = document.createElementNS(svgNS, 'defs');
    const segment = document.createElementNS(svgNS, 'g');
    defs.append(gradient);
    line.setAttribute('stroke', 'url(#' + gradient.id + ')');
    segment.append(defs, line);
    return segment;
}

function updateTrailEndpoint(entry) {
    entry.liveTrail.setAttribute('x1', entry.target.x);
    entry.liveTrail.setAttribute('y1', entry.target.z);
    entry.liveTrail.setAttribute('x2', entry.state.x);
    entry.liveTrail.setAttribute('y2', entry.state.z);
}

let flightHistoryTimer;
let flightHistoryVersion = 0;

function showSavedFlightTrail(aircraft) {
    clearInterval(flightHistoryTimer);
    const version = ++flightHistoryVersion;
    if (!aircraft || !PHOTO_COMMUNITY_ORIGIN || !aircraft.serverId) return;

    const refresh = async () => {
        const endpoint = new URL('/api/flight-history', PHOTO_COMMUNITY_ORIGIN);
        endpoint.search = new URLSearchParams({ aircraft: aircraft.id, server: aircraft.serverId });
        try {
            const response = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
            if (!response.ok) return;
            const { points } = await response.json();
            if (version !== flightHistoryVersion || !Array.isArray(points)) return;
            const entry = aircraftMarkers.get(String(aircraft.id));
            if (entry) renderSavedFlightTrail(entry, points);
        } catch {
            // Continue drawing the live trail if stored history is unavailable.
        }
    };
    refresh();
    flightHistoryTimer = setInterval(refresh, 15000);
}

function renderSavedFlightTrail(entry, reports) {
    const firstLive = entry.history.nextElementSibling;
    const startTime = Number(firstLive?.dataset.startTime ?? entry.target.timestamp);
    const segments = document.createDocumentFragment();
    let previous;

    const add = (point) => {
        if (previous && point.time > previous.time && point.time - previous.time <= 30 &&
            Math.hypot(previous.x - point.x, previous.z - point.z) >= 0.01) {
            segments.append(createTrailSegment(previous, point));
        }
        previous = point;
    };

    for (const [time, latitude, longitude, altitude] of reports) {
        if (!Number.isFinite(time) || time >= startTime) continue;
        const world = getAircraftWorldPosition({ latitude, longitude });
        if (!world) continue;
        const point = gameWorldToSvg(world.x, world.z);
        add({ time, altitude, x: point.sx, z: point.sy });
    }

    const firstPoint = firstLive?.startPoint || entry.target;
    if (Number.isFinite(startTime)) add({ ...firstPoint, time: startTime });
    entry.history.replaceChildren(segments);
}

function recordFlightSegment(entry, target) {
    if (Math.hypot(target.x - entry.target.x, target.z - entry.target.z) < 0.01) return;

    const segment = createTrailSegment(entry.target, target);
    segment.dataset.startTime = entry.target.timestamp;
    segment.startPoint = entry.target;
    entry.trail.insertBefore(segment, entry.liveTrail);
    if (entry.trail.childElementCount > MAX_TRAIL_SEGMENTS + 2) entry.history.nextElementSibling.remove();
}

function startFlightSegment(entry, target, now) {
    const previous = entry.target;
    const arrivalInterval = now - entry.startedAt;
    const sourceInterval = (target.timestamp - previous.timestamp) * 1000;
    if (Number.isFinite(sourceInterval) && sourceInterval < 0) return false;
    if (sourceInterval === 0) return true;

    const dx = target.x - previous.x;
    const dz = target.z - previous.z;
    const hasMotion = entry.velocity.x !== 0 || entry.velocity.z !== 0;
    const reportedStop = Number.isFinite(target.speed) && target.speed < 3;
    // A repeated point should not zero the velocity while the last estimate is still valid.
    if (!target.velocity && !previous.velocity && !target.headingRate && !previous.headingRate &&
        target.heading === previous.heading && Math.hypot(dx, dz) < 0.01 &&
        hasMotion && !reportedStop && arrivalInterval < entry.predictionLimit) {
        return true;
    }

    const interval = sourceInterval > 0 ? sourceInterval : arrivalInterval;
    const uninterrupted = interval <= 15000;
    advanceAircraft(entry, now);
    if (uninterrupted) recordFlightSegment(entry, target);

    const cadence = clamp(interval, 150, 5000);
    entry.velocity = target.velocity ?? (uninterrupted
        ? { x: dx / cadence, z: dz / cadence }
        : { x: 0, z: 0 });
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
    entry.liveTrail.setAttribute('stroke', trailColor(target.altitude));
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
    const heading = Number.isFinite(aircraft.heading) ? aircraft.heading : (entry?.target.heading ?? 0);
    const yaw = aircraft.angularVelocity?.y ?? aircraft.angularVelocity;
    const target = {
        x: position.sx,
        z: position.sy,
        heading,
        velocity: svgVelocity(aircraft.velocity, heading),
        headingRate: Number.isFinite(yaw) ? yaw * (180 / Math.PI / 1000) : 0,
        altitude: aircraft.altitude,
        speed: aircraft.speed,
        timestamp: aircraft.timestamp
    };

    if (entry) {
        if (!startFlightSegment(entry, target, now)) return;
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
        icon.setAttribute('stroke-width', id === santaFlightId ? '4' : '12');
        icon.setAttribute('d', 'M256 20 L390 440 L256 352 L122 440 Z');
        iconGroup.append(icon);

        iconGroup.setAttribute('class', 'aircraft-silhouette');
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('class', 'aircraft-callsign-label');
        label.setAttribute('y', '-24');
        label.setAttribute('text-anchor', 'middle');
        const title = document.createElementNS(svgNS, 'title');
        g.append(title, iconGroup, label);

        g.addEventListener('click', (event) => {
            const latest = aircraftMarkers.get(id)?.raw;
            if (latest && typeof showAircraftDetails === 'function') showAircraftDetails(latest);
            event.stopPropagation();
        });

        const tapTarget = document.createElementNS(svgNS, 'rect');
        tapTarget.setAttribute('class', 'aircraft-touch-target');
        tapTarget.setAttribute('x', '-22');
        tapTarget.setAttribute('y', '-22');
        tapTarget.setAttribute('width', '44');
        tapTarget.setAttribute('height', '44');
        g.insertBefore(tapTarget, iconGroup);

        const atcBlock = createAtcBlock(id, g);
        const trail = document.createElementNS(svgNS, 'g');
        const history = document.createElementNS(svgNS, 'g');
        trail.append(history);
        const liveTrail = document.createElementNS(svgNS, 'line');
        liveTrail.setAttribute('stroke', trailColor(target.altitude));
        trail.append(liveTrail);
        flightTrailLayer.append(trail);
        svgEl.append(g);

        entry = {
            g, iconGroup, icon, label, title, trail, history, liveTrail, atcBlock,
            state: { ...target },
            target,
            startedAt: now,
            velocity: target.velocity ?? { x: 0, z: 0 },
            correction: { x: 0, z: 0 },
            headingCorrection: 0,
            correctionDuration: 100,
            predictionLimit: target.velocity || target.headingRate ? INITIAL_MOTION_PREDICTION_MS : 0,
            raw: aircraft
        };
        aircraftMarkers.set(id, entry);
        updateTrailEndpoint(entry);

        const iconModel = getGameAircraft(aircraft);
        const reportedCategory = getAircraftCategory(aircraft.icao || iconModel?.icao);
        const category = reportedCategory === 'default'
            ? getAircraftCategory(iconModel?.key || aircraft.aircraft_type)
            : reportedCategory;
        getCachedAircraftIcon(getAircraftIcon(category)).then(pathData => {
            if (!pathData?.d) return;
            icon.setAttribute('d', pathData.d);
            if (pathData.transform) icon.setAttribute('transform', pathData.transform);
        }).catch(console.warn);
    }

    const model = getGameAircraft(aircraft);
    const server = getAircraftServerId(aircraft);
    if (server) recordedServers.add(server);
    entry.filters = {
        server,
        type: model?.name || aircraft.aircraft_type || aircraft.icao || '',
        airline: getAircraftFilterAirline(aircraft, model)
    };
    if (String(window.selectedAircraft?.id) === id) window.refreshFlightTelemetry?.(aircraft);
    updateAircraftVisibility(entry);
    entry.label.textContent = aircraft.callsign || '';
    entry.atcBlock.update(aircraft, model?.icao);
    entry.title.textContent = [aircraft.callsign, model?.name || aircraft.icao].filter(Boolean).join(' · ');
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
        if (entry.raw.id === santaFlightId) {
            const motion = santaMotionAt(Date.now());
            const { sx, sy } = gameWorldToSvg(motion.worldX, motion.worldZ);
            Object.assign(entry.raw, motion);
            Object.assign(entry.state, { x: sx, z: sy, heading: motion.heading });
            if (window.selectedAircraft === entry.raw && now >= (entry.nextPanelRefresh || 0)) {
                window.refreshFlightTelemetry?.(entry.raw);
                entry.nextPanelRefresh = now + 1000;
            }
        } else {
            advanceAircraft(entry, now);
            updateTrailEndpoint(entry);
        }
        entry.g.setAttribute('transform', `translate(${entry.state.x}, ${entry.state.z}) scale(${markerScale})`);
        const iconScale = entry.raw.id === santaFlightId ? 0.083 : 0.0625;
        entry.iconGroup.setAttribute('transform', `rotate(${-entry.state.heading}) scale(${iconScale}) translate(-256, -256)`);
    }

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
async function loadAircraftSnapshot() {
    if (snapshotPending || performance.now() - lastSocketReport < 15000) return;
    snapshotPending = true;
    const version = socketReportVersion;
    try {
        const response = await fetch(AIRCRAFT_SNAPSHOT_URL, {
            cache: 'no-store',
            signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) return;
        const { ok, aircraft } = await response.json();
        if (ok && Array.isArray(aircraft) && version === socketReportVersion) {
            handleWSMessage({ type: 'initial_data', aircraft });
        }
    } catch (error) {
        console.warn('Aircraft snapshot unavailable', error);
    } finally {
        snapshotPending = false;
    }
}

const santaFlightAltitude = 12000 * 0.3048;

function initializeAircraftTracking() {
    const santa = addOrUpdateAircraftInStore({
        ...santaMotionAt(Date.now()), id: santaFlightId, callsign: 'SANTA',
        icao: 'SNTA', aircraft_type: 'SantaSleigh', pilotName: 'Santa Claus',
        altitude: santaFlightAltitude, speed: santaSpeedKnots
    });
    upsertSVGPlane(santa);
    drawSantaRoute(aircraftMarkers.get(santaFlightId));
    refreshAircraftDirectory();
    connectWS();
    loadAircraftSnapshot();
    snapshotTimer = setInterval(loadAircraftSnapshot, 5000);
    requestAnimationFrame(aircraftRenderLoop);
}

function connectWS() {
    if (!('WebSocket' in window)) {
        console.warn('WebSocket not supported in this browser.');
        return;
    }
    try {
        ws = new WebSocket(AIRCRAFT_WS_URL);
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

        if (['initial_data', 'aircraft_update', 'aircraft_removed'].includes(data?.type)) {
            lastSocketReport = performance.now();
            socketReportVersion++;
        }
        if (data && typeof data.type === 'string') handleWSMessage(data);
    };

    ws.onclose = (ev) => {
        console.log('WS closed', ev);
        if (typeof showMessage === 'function') showMessage('Aircraft tracking disconnected', 'warning');
        // Keep the last known tracks until the server supplies a fresh snapshot.
        lastSocketReport = -Infinity;
        loadAircraftSnapshot();
        scheduleReconnect();
    };

    ws.onerror = (err) => {
        console.error('WS error', err);
        if (typeof showMessage === 'function') showMessage('Aircraft tracking connection error', 'error');
    };
}

function scheduleReconnect() {
    const delay = Math.min(1000 * 2 ** Math.min(reconnectAttempts, 5), 30000);
    reconnectAttempts++;
    console.log(`Reconnect attempt ${reconnectAttempts} in ${delay}ms`);
    reconnectTimeout = setTimeout(() => connectWS(), delay);
}

function handleWSMessage(msg) {
    switch (msg.type) {
        case 'initial_data':
        case 'aircraft_update': {
            if (!Array.isArray(msg.aircraft)) break;
            const snapshotIds = msg.type === 'initial_data' ? new Set() : null;
            for (const aircraft of msg.aircraft) {
                if (aircraft?.id === santaFlightId || String(aircraft?.icao || '').toUpperCase() === 'SNTA' ||
                    /santa['’]?[s]?\s*sleigh/i.test(String(aircraft?.aircraft_type || aircraft?.airframe || ''))) continue;
                const stored = addOrUpdateAircraftInStore(aircraft);
                if (!stored) continue;
                snapshotIds?.add(stored.id);
                cancelAircraftRemoval(stored.id);
                upsertSVGPlane(stored);
            }
            if (snapshotIds) {
                for (const id of window.aircraftMap.keys()) {
                    if (!snapshotIds.has(id)) queueAircraftRemoval(id);
                }
            }
            refreshAircraftDirectory();
            break;
        }
        case 'aircraft_removed':
            if (msg.id) queueAircraftRemoval(msg.id);
            refreshAircraftDirectory();
            break;
        case 'server_shutdown':
            if (typeof showMessage === 'function') showMessage('Server is shutting down', 'warning');
            break;
        default:
            console.log('Unknown WS msg type', msg.type);
    }
}

function cancelAircraftRemoval(id) {
    clearTimeout(pendingAircraftRemovals.get(id));
    pendingAircraftRemovals.delete(id);
}

function queueAircraftRemoval(id) {
    const key = String(id);
    if (key === santaFlightId) return;
    if (pendingAircraftRemovals.has(key) || !window.aircraftMap.has(key)) return;
    pendingAircraftRemovals.set(key, setTimeout(() => {
        pendingAircraftRemovals.delete(key);
        removeAircraftSVG(key);
        refreshAircraftDirectory();
    }, AIRCRAFT_REMOVAL_GRACE_MS));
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
    clearInterval(snapshotTimer);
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
