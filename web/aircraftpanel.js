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
  closeButton.innerHTML = '&times;';
  closeButton.addEventListener('click', closeAircraftPanel);
  panel.appendChild(closeButton);

  document.body.appendChild(panel);

  // Load Press Start 2P font
  if (!document.getElementById('press-start-2p-font')) {
    const link = document.createElement('link');
    link.id = 'press-start-2p-font';
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap';
    document.head.appendChild(link);
  }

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
    ? value.toLocaleString(undefined, { maximumFractionDigits: fractionDigits })
    : '';

function formatFlightPosition(aircraft) {
  const world = getAircraftWorldPosition(aircraft);
  if (!world) return '';

  // Use world origin as 0° N/E and normalize both axes over 50,000 studs.
  const latitude = formatFlightNumber(Math.abs(world.z) * (90 / 50000), 3);
  const longitude = formatFlightNumber(Math.abs(world.x) * (180 / 50000), 3);
  return `${latitude}° ${world.z < 0 ? 'S' : 'N'}, ${longitude}° ${world.x > 0 ? 'W' : 'E'}`;
}

window.refreshFlightTelemetry = function (aircraft) {
  const panel = document.getElementById('aircraft-panel');
  if (!panel) return;
  const model = getGameAircraft(aircraft);
  const icao = aircraft.icao || model?.icao;
  const livery = getGameLivery(aircraft, model);
  const baseCallsign = (aircraft.callsign || '').split('-')[0].toUpperCase();
  // LFTrackerService already sends speed in knots and altitude in meters.
  const speed = Number.isFinite(aircraft.speed) ? formatFlightNumber(aircraft.speed) + ' kts' : '';
  const altitude = Number.isFinite(aircraft.altitude) ? formatFlightNumber(aircraft.altitude / 0.3048) + ' ft' : '';
  const heading = Number.isFinite(aircraft.heading) ? formatFlightNumber(aircraft.heading) + '°' : '';
  const fallbackName = [aircraft.airframe, aircraft.subtype].filter(Boolean).join('');
  const typeName = model?.name || aircraft.aircraft_type || fallbackName || 'Unknown aircraft';

  panel.querySelector('#aircraft-callsign').textContent = aircraft.callsign || 'Unknown callsign';
  panel.querySelector('#aircraft-type').textContent = icao ? typeName + ' · ' + icao : typeName;
  panel.querySelector('#aircraft-airline').textContent = callsignToAirline[baseCallsign] || '';
  const rows = [
    ['Server ID', getAircraftServerId(aircraft) || 'Unknown'],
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

window.showAircraftDetails = async function (aircraft) {
  if (!aircraftMatchesServer(aircraft)) return;
  closeAirportDetails();
  closeAircraftPanel();
  const url = new URL(location.href);
  url.searchParams.set('aircraft', aircraft.id);
  history.pushState({ aircraft: aircraft.id }, '', url.toString());
  window.selectedAircraft = aircraft;
  refreshAircraftVisibility();
  aircraftMarkers.get(aircraft.id)?.icon.setAttribute('fill', 'rgb(230, 77, 46)');

  const panel = createAircraftPanel();
  const imageContainer = panel.querySelector('#aircraft-image-container');
  const pilotEl = panel.querySelector('#aircraft-pilot');
  pilotEl.textContent = aircraft.pilot ? 'Pilot ' + aircraft.pilot : 'Unknown pilot';
  imageContainer.textContent = 'Loading image…';
  refreshFlightTelemetry(aircraft);
  panel.classList.add('open');

  const model = getGameAircraft(aircraft);
  const icao = aircraft.icao || model?.icao;
  const livery = String(aircraft.livery || aircraft.airline || 'GENERIC').toUpperCase();
  await Promise.all([
    (async () => {
      const username = aircraft.pilot ? await getRobloxUsername(aircraft.pilot) : null;
      if (username && window.selectedAircraft === aircraft) pilotEl.textContent = username;
    })(),
    (async () => {
      const image = icao ? await getAircraftImage(icao, livery) : null;
      if (window.selectedAircraft !== aircraft) return;

      imageContainer.textContent = image?.url ? '' : 'No image available';
      if (!image?.url) return;
      const photo = document.createElement('img');
      photo.alt = icao + ' · ' + (getGameLivery(aircraft, model) || livery);
      photo.onerror = () => {
        if (window.selectedAircraft === aircraft) imageContainer.textContent = 'Image failed to load';
      };
      photo.src = image.url;
      imageContainer.append(photo);
      if (image.uploaderId) {
        const credit = document.createElement('div');
        credit.className = 'aircraft-photo-credit';
        credit.textContent = 'Photo by ' + image.uploaderId;
        imageContainer.append(credit);
      }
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
  refreshAircraftVisibility();
};

// Close panel on ESC key
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.defaultPrevented) {
    closeAircraftPanel();
  }
});
