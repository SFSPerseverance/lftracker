// Each data block lives in the marker's screen-scaled coordinate space.
function createAtcBlock(id, marker) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const make = (name, attributes) => {
        const node = document.createElementNS(svgNS, name);
        for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
        return node;
    };

    const scope = make('g', { class: 'atc-target' });
    const leader = make('line', { class: 'atc-leader', x1: 0, y1: 0 });
    const point = make('rect', { class: 'atc-position', x: -4, y: -4, width: 8, height: 8 });
    const block = make('g', { class: 'atc-block', tabindex: 0, role: 'button' });
    const face = make('rect', { class: 'atc-face', width: 152, height: 48, rx: 2 });
    const identification = make('text', { x: 8, y: 15, class: 'atc-identification' });
    const speedAltitude = make('text', { x: 8, y: 30 });
    const typeHeading = make('text', { x: 8, y: 43 });
    block.append(face, identification, speedAltitude, typeHeading);
    scope.append(leader, point, block);
    marker.append(scope);

    let offset = { x: 24, y: -62 };
    let drag;
    const setOffset = (x, y) => {
        offset = { x, y };
        block.setAttribute('transform', `translate(${x}, ${y})`);
        leader.setAttribute('x2', Math.max(x, Math.min(0, x + 152)));
        leader.setAttribute('y2', Math.max(y, Math.min(0, y + 48)));
    };
    setOffset(offset.x, offset.y);

    const select = () => {
        const aircraft = findAircraftById(id);
        if (aircraft) showAircraftDetails(aircraft);
    };

    block.addEventListener('pointerdown', event => {
        if (event.button !== 0 || drag) return;
        event.stopPropagation();
        block.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, offset, moved: false };
    });
    block.addEventListener('pointermove', event => {
        if (event.pointerId !== drag?.id) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        setOffset(drag.offset.x + dx, drag.offset.y + dy);
    });
    block.addEventListener('pointerup', event => {
        if (event.pointerId !== drag?.id) return;
        if (!drag.moved) select();
        drag = null;
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
        block.addEventListener(type, event => {
            if (event.pointerId === drag?.id) drag = null;
        });
    }
    block.addEventListener('click', event => {
        event.stopPropagation();
        if (event.detail === 0) select();
    });
    block.addEventListener('keydown', event => {
        const step = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] }[event.key];
        if (step) setOffset(offset.x + step[0], offset.y + step[1]);
        else if (event.key === 'Enter' || event.key === ' ') select();
        else return;
        event.preventDefault();
    });

    return {
        update(aircraft, fallbackType) {
            const callsign = aircraft.callsign || 'NO CALLSIGN';
            const type = aircraft.icao || fallbackType || '—';
            const altitude = Number.isFinite(aircraft.altitude) ? Math.round(aircraft.altitude / 0.3048) + ' FT' : '— FT';
            const speed = Number.isFinite(aircraft.speed) ? Math.round(aircraft.speed) + ' KT' : '— KT';
            const heading = Number.isFinite(aircraft.heading) ? String(Math.round(aircraft.heading) % 360).padStart(3, '0') + '°' : '—';
            identification.textContent = callsign.length > 21 ? callsign.slice(0, 20) + '…' : callsign;
            speedAltitude.textContent = altitude + '  ' + speed;
            typeHeading.textContent = type + '  HDG ' + heading;
            block.setAttribute('aria-label', [callsign, type, altitude, speed, 'Heading ' + heading].join(', ') + '. Use arrow keys to move the label.');
        }
    };
}
