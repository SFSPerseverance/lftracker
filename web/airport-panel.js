const airportPanel = document.getElementById('airport-panel');
const airportClose = document.getElementById('airport-panel-close');
let selectedAirportMarker = null;

function showAirportDetails(airport, marker) {
    closeAircraftPanel();
    if (selectedAirportMarker) selectedAirportMarker.setAttribute('aria-expanded', 'false');
    selectedAirportMarker = marker;
    marker.setAttribute('aria-expanded', 'true');
    document.getElementById('airport-name').textContent = airport.name.replace(/\s*\([^()]+\)$/, '');
    document.getElementById('airport-code').textContent = airport.code;
    document.getElementById('airport-spawns').textContent = airport.spawnPositions;
    airportPanel.hidden = false;
    airportClose.focus();
}

function closeAirportDetails(restoreFocus = false) {
    if (!selectedAirportMarker) return;
    airportPanel.hidden = true;
    selectedAirportMarker.setAttribute('aria-expanded', 'false');
    if (restoreFocus) selectedAirportMarker.focus();
    selectedAirportMarker = null;
}

airportClose.addEventListener('click', () => closeAirportDetails(true));
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && selectedAirportMarker) {
        event.preventDefault();
        closeAirportDetails(true);
    }
});
