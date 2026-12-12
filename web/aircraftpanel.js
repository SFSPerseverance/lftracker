import { uploadLiveryLabel } from '../photo-community/site/livery-labels.mjs?v=2';

// Aircraft Details Panel
// Shows a sliding panel from the left when an aircraft is clicked

// Global variable to track selected aircraft
window.selectedAircraft = null;

const usernameCache = new Map();

// Initialize Supabase client
const SUPABASE_URL = 'https://qhffydtxzlwoxgllvtif.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFoZmZ5ZHR4emx3b3hnbGx2dGlmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjI1NzkwNjAsImV4cCI6MjA3ODE1NTA2MH0.CAac[...]'

// Load Supabase if not already loaded
if (typeof supabase === 'undefined') {
  const script = document.createElement('script');
  script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.39.0/dist/umd/supabase.min.js';
  document.head.appendChild(script);
}

let supabaseClient;
function getSupabaseClient() {
  if (!supabaseClient && typeof supabase !== 'undefined') {
    supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  }
  return supabaseClient;
}

// Create the panel element
function createAircraftPanel() {
  // Check if panel already exists
  let panel = document.getElementById('aircraft-panel');
  if (panel) return panel;

  // Create panel container
  panel = document.createElement('div');
  panel.id = 'aircraft-panel';

  // Callsign header
  const callsignHeader = document.createElement('div');
  callsignHeader.id = 'aircraft-callsign';
  panel.appendChild(callsignHeader);

  const pilotHeader = document.createElement('div');
  pilotHeader.id = 'aircraft-pilot';
  panel.appendChild(pilotHeader);

  // Image container (16:9 aspect ratio)
  const imageContainer = document.createElement('div');
  imageContainer.id = 'aircraft-image-container';

  const placeholderText = document.createElement('div');
  placeholderText.textContent = 'No Image';
  imageContainer.appendChild(placeholderText);

  panel.appendChild(imageContainer);

  const gallery = document.createElement('div');
  gallery.id = 'aircraft-photo-gallery';
  gallery.hidden = true;
  panel.appendChild(gallery);

  // Row for type + operator
  const typeRow = document.createElement('div');
  typeRow.id = 'aircraft-type-row';

  // Aircraft type
  const aircraftType = document.createElement('div');
  aircraftType.id = 'aircraft-type';
  typeRow.appendChild(aircraftType);

  const aircraftAirline = document.createElement('div');
  aircraftAirline.id = 'aircraft-airline';
  typeRow.appendChild(aircraftAirline);

  panel.appendChild(typeRow);

  const telemetry = document.createElement('dl');
  telemetry.id = 'flight-telemetry';
  panel.appendChild(telemetry);

  // Close button (X in top right of panel)
  const closeButton = document.createElement('button');
  closeButton.id = 'aircraft-panel-close';
  closeButton.type = 'button';
  closeButton.setAttribute('aria-label', 'Close aircraft details');
  closeButton.innerHTML = '&times;';
  closeButton.addEventListener('click', closeAircraftPanel);
  panel.appendChild(closeButton);

  document.querySelector('.tracker-directory').appendChild(panel);

  return panel;
}

async function getRobloxUsername(userId) {
  // Check cache first
  if (usernameCache.has(userId)) {
    return usernameCache.get(userId);
  }

  try {
    const response = await fetch(`https://users.roproxy.com/v1/users/${userId}`);
    if (!response.ok) {
      throw new Error('User not found');
    }
    const data = await response.json();
    const username = data.name;

    // Cache the result
    usernameCache.set(userId, username);
    return username;
  } catch (error) {
    console.error('Error fetching Roblox username:', error);
    return null;
  }
}

const callsignToAirline = {
  "HONG KONG DRAGON": "Dragonair",
  "MALÉV": "Malév",
  "RCAF": "Royal Canadian Air Force",
  "DEV": "Developer",
  "HAPAG LLOYD": "Hapag-Lloyd",
  "BRANIFF": "Braniff International",
  "SPEEDBIRD": "British Airways",
  "KLM": "KLM Royal Dutch Airlines",
  "FLA PALM": "Air Florida x Singapore Airlines",
  "MAERSKAIR": "Malaysian Airlines",
  "SAUDIA": "Saudia",
  "ROY": "Royal Canada",
  "BAHAMAS": "Bahamasair",
  "PEOPLE": "People Express",
  "DELTA": "Delta Air Lines",
  "EASTERN": "Eastern Air Lines",
  "HAWAIIAN": "Hawaiian Airlines",
  "SUN": "Sun International",
  "INDAIR": "Indian Airlines",
  "CLIPPER": "Pan Am",
  "OCEANIC": "Oceanic Airlines",
  "SHAMROCK": "Aer Lingus",
  "CSN": "China Southern",
  "THAI": "Thai Airways",
  "ANSETT": "Ansett Australia",
  "PIEDMONT": "Piedmont Airlines",
  "MOZAMBIQUE": "LAM Mozambique Airlines",
  "AIR TRANSAT": "Air Transat",
  "JORDANIAN": "Royal Jordanian",
  "CONDOR": "Condor",
  "BAC": "Home Delivery",
  "ALL NIPPON": "CP (All Nippon Airways)",
  "CATHAY": "Cathay Pacific",
  "RYANAIR": "Ryanair",
  "CACTUS": "America West",
  "TAG AVIATION": "TAG Aviation",
  "WORLDWAYS": "Worldways Canada",
  "LEGACY": "Legacy",
  "AVIANCA": "Avianca",
  "POKO": "Poko",
  "CONTINENTAL": "Continental Airlines",
  "AIRFRANS": "Air France",
  "FLEXAIR": "Florida Express",
  "AERO ASIA": "Aero Asia",
  "SAS": "Scandinavian Airlines",
  "SCANDINAVIAN": "Scandinavian Airlines",
  "AEROPERÚ": "Aeroperú",
  "LUFTHANSA": "Lufthansa",
  "AIR PORTUGAL": "TAP Air Portugal",
  "AIRCAL": "Air California",
  "ANA": "All Nippon Airways",
  "EMPRESS": "ANA Cargo",
  "BOEING": "Boeing",
  "CANADAIR": "Canadair",
  "ALOHA": "Aloha Airlines",
  "QUEBECAIR": "Quebecair",
  "CYPRUS": "Cyprus Airways",
  "LTU": "LTU International",
  "DUB": "Emirates (Dubai)",
  "USAIR": "USAir",
  "QANTAS": "Qantas",
  "NASA": "NASA",
  "TWA": "Trans World Airlines",
  "SOUTHWEST": "Southwest Airlines",
  "THAI AIR": "Thai Airways",
  "AMERICAN": "American Airlines",
  "BEATOURS": "British Airtours",
  "WEST INDIAN": "BWIA West Indies Airways",
  "AIR CANADA": "Air Canada",
  "TRANSAERO": "Transaero Airlines",
  "UNITED": "United Airlines",
  "ALPHA USER": "Alpha User",
  "SWISSAIR": "Swissair",
  "DTA": "Angola Airlines"
};

// Fetch aircraft image from Supabase
async function getAircraftImage(icao, livery) {
  const client = getSupabaseClient();
  if (!client) {
    console.warn('Supabase client not initialized yet');
    return null;
  }

  try {
    // Query the images table for matching ICAO and livery
    const { data, error } = await client
      .from('images')
      .select('public_url, crop_json, created_at, uploader_id')
      .eq('icao', icao)
      .eq('livery', livery)
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) {
      console.error('Error fetching aircraft image:', error);
      return null;
    }

    if (data && data.length > 0) {
      return {
        url: data[0].public_url,
        cropJson: data[0].crop_json,
        uploaderId: data[0].uploader_id  // ADD THIS
      };
    }

    return null;
  } catch (error) {
    console.error('Error querying Supabase:', error);
    return null;
  }
}

const formatFlightNumber = (value, fractionDigits = 0) =>
  typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: fractionDigits })
    : '';

function formatFlightPosition(aircraft) {
  const world = getAircraftWorldPosition(aircraft);
  if (!world) return '';

  // Use world origin as 0° N/E and normalize both axes over 50,000 studs.
  const latitude = formatFlightNumber(Math.abs(world.z) * (90 / 50000), 3);
  const longitude = formatFlightNumber(Math.abs(world.x) * (180 / 50000), 3);
  return `${latitude}° ${world.z < 0 ? 'S' : 'N'}, ${longitude}° ${world.x > 0 ? 'W' : 'E'}`;
}

function flightLiveryLabel(aircraft, model) {
  const record = getGameLiveryRecord(aircraft, model);
  if (record) return uploadLiveryLabel(record);
  return getGameOperator(aircraft, model) || '';
}

window.refreshFlightTelemetry = function (aircraft) {
  const panel = document.getElementById('aircraft-panel');
  if (!panel) return;
  const model = getGameAircraft(aircraft);
  const icao = aircraft.icao || model?.icao;
  const livery = flightLiveryLabel(aircraft, model);
  const baseCallsign = (aircraft.callsign || '').split('-')[0].toUpperCase();
  // LFTrackerService already sends speed in knots and altitude in meters.
  const speed = Number.isFinite(aircraft.speed) ? formatFlightNumber(aircraft.speed) + ' kts' : '';
  const altitude = Number.isFinite(aircraft.altitude) ? formatFlightNumber(aircraft.altitude / 0.3048) + ' ft' : '';
  const heading = Number.isFinite(aircraft.heading) ? formatFlightNumber(aircraft.heading) + '°' : '';
  const fallbackName = [aircraft.airframe, aircraft.subtype].filter(Boolean).join('');
  const typeName = model?.name || aircraft.aircraft_type || fallbackName || 'Unknown aircraft';

  panel.querySelector('#aircraft-callsign').textContent = aircraft.callsign || 'Unknown callsign';
  panel.querySelector('#aircraft-type').textContent = icao ? typeName + ' · ' + icao : typeName;
  panel.querySelector('#aircraft-airline').textContent = getGameOperator(aircraft, model) || callsignToAirline[baseCallsign] || '';
  const rows = [
    ['Server ID', getAircraftServerId(aircraft).slice(-6) || 'Unknown'],
    ['Livery', livery],
    ['Altitude', altitude],
    ['Speed', speed],
    ['Heading', heading],
    ['Position', formatFlightPosition(aircraft)],
    ['Departure', aircraft.departure || aircraft.origin],
    ['Arrival', aircraft.arrival || aircraft.destination],
  ];

  const telemetry = panel.querySelector('#flight-telemetry');
  const signature = JSON.stringify(rows);
  if (telemetry.dataset.values === signature) return;
  telemetry.dataset.values = signature;
  telemetry.replaceChildren();
  for (const [label, value] of rows) {
    if (!value) continue;
    const row = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = value;
    row.append(term, detail);
    telemetry.append(row);
  }
  telemetry.hidden = telemetry.childElementCount === 0;
};

async function loadCommunityAircraftPhotos(aircraft, model) {
  const livery = getGameLiveryRecord(aircraft, model);
  if (!PHOTO_COMMUNITY_ORIGIN || !model || !livery) return [];
  const endpoint = new URL('/api/photos', PHOTO_COMMUNITY_ORIGIN);
  endpoint.search = new URLSearchParams({ top: '1', aircraft: model.key, livery: livery.name });
  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return [];
    const { photos } = await response.json();
    return Array.isArray(photos) ? photos.slice(0, 5).map(photo => ({
      url: new URL(photo.url, endpoint).href,
      page: new URL(photo.page, endpoint).href,
      uploaderId: photo.username,
      score: photo.score
    })) : [];
  } catch {
    return [];
  }
}

function aircraftUploadLink(aircraft, model) {
  const url = new URL('/upload/', PHOTO_COMMUNITY_ORIGIN);
  const livery = getGameLivery(aircraft, model);
  if (model) url.searchParams.set('aircraft', model.key);
  if (livery) url.searchParams.set('livery', livery);
  const link = document.createElement('a');
  link.href = url.href;
  link.className = 'aircraft-photo-upload';
  link.innerHTML = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M7 2h2v1h1v1h1v1h1v2h-2V6H9v5H7V6H6v1H4V5h1V4h1V3h1zm-4 9h2v2h6v-2h2v4H3z"/></svg><span>Upload a photo</span>';
  return link;
}

function showAircraftPhotos(photos, aircraft, imageContainer, gallery, alt, uploadLink) {
  const display = index => {
    const selected = photos[index];
    imageContainer.replaceChildren();
    const image = document.createElement('img');
    image.alt = alt;
    image.src = selected.url;
    image.addEventListener('load', () => applyPhotoDither(image, 640, 0.4), { once: true });
    image.onerror = () => {
      if (window.selectedAircraft === aircraft && image.parentElement === imageContainer) {
        if (uploadLink) imageContainer.replaceChildren(uploadLink);
        else imageContainer.textContent = 'Image failed to load';
      }
    };
    imageContainer.append(image);
    if (selected.uploaderId) {
      const credit = document.createElement(selected.page ? 'a' : 'div');
      credit.className = 'aircraft-photo-credit';
      credit.textContent = 'Photo by ' + selected.uploaderId;
      if (selected.page) credit.href = selected.page;
      imageContainer.append(credit);
    }
    if (uploadLink && index === photos.length - 1) imageContainer.append(uploadLink);
    [...gallery.querySelectorAll('button')].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  };

  photos.forEach((photo, index) => {
    if (!photo.page) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = String(index + 1);
    button.setAttribute('aria-label', 'Photo ' + (index + 1) + ', ' + photo.score + ' votes');
    button.addEventListener('click', () => display(index));
    gallery.append(button);
  });
  gallery.hidden = !gallery.childElementCount;
  display(0);
}

window.showAircraftDetails = async function (aircraft) {
  closeAirportDetails();
  closeAircraftPanel();
  const url = new URL(location.href);
  url.searchParams.set('aircraft', aircraft.id);
  history.pushState({ aircraft: aircraft.id }, '', url.toString());
  window.selectedAircraft = aircraft;
  refreshAircraftVisibility();
  showSavedFlightTrail(aircraft);
  aircraftMarkers.get(aircraft.id)?.icon.setAttribute('fill', 'rgb(230, 77, 46)');

  const panel = createAircraftPanel();
  const imageContainer = panel.querySelector('#aircraft-image-container');
  const pilotEl = panel.querySelector('#aircraft-pilot');
  const gallery = panel.querySelector('#aircraft-photo-gallery');
  gallery.replaceChildren();
  gallery.hidden = true;
  pilotEl.textContent = aircraft.pilot ? 'Pilot ' + aircraft.pilot : 'Unknown pilot';
  imageContainer.textContent = 'Loading image…';
  refreshFlightTelemetry(aircraft);
  panel.classList.add('open');

  const model = getGameAircraft(aircraft);
  const icao = aircraft.icao || model?.icao;
  await Promise.all([
    (async () => {
      const username = aircraft.pilot ? await getRobloxUsername(aircraft.pilot) : null;
      if (username && window.selectedAircraft === aircraft) pilotEl.textContent = username;
    })(),
    (async () => {
      const photos = await loadCommunityAircraftPhotos(aircraft, model);
      if (window.selectedAircraft !== aircraft) return;
      if (!photos.length && icao) {
        const name = (getGameLivery(aircraft, model) || 'GENERIC').toUpperCase();
        const legacy = await getAircraftImage(icao, name);
        if (legacy?.url) photos.push(legacy);
      }
      if (window.selectedAircraft !== aircraft) return;
      const uploadLink = PHOTO_COMMUNITY_ORIGIN ? aircraftUploadLink(aircraft, model) : null;
      if (!photos.length) {
        if (uploadLink) imageContainer.replaceChildren(uploadLink);
        else imageContainer.textContent = 'No image available';
        return;
      }
      showAircraftPhotos(photos, aircraft, imageContainer, gallery, [icao, flightLiveryLabel(aircraft, model)].filter(Boolean).join(' · '), uploadLink);
    })()
  ]);
};

// Close the aircraft panel
window.closeAircraftPanel = function () {
  const panel = document.getElementById('aircraft-panel');
  if (panel) {
    panel.classList.remove('open');
  }
  if (window.selectedAircraft) {
    const marker = aircraftMarkers.get(window.selectedAircraft.id);
    marker?.icon.setAttribute('fill', 'rgb(255, 170, 0)');
  }
  const url = new URL(location.href);
  if (url.searchParams.has('aircraft')) {
    url.searchParams.delete('aircraft');
    history.pushState({}, '', url.toString());
  }
  window.selectedAircraft = null;
  showSavedFlightTrail(null);
  refreshAircraftVisibility();
};

// Close panel on ESC key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    closeAircraftPanel();
  }
});

