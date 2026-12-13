const params = new URLSearchParams(location.search);
const airportCode = value => String(value ?? '').trim().toUpperCase();
const airportName = value => String(value ?? '').trim().slice(0, 100);

if (params.get('view') === 'overlay') {
    const code = airportCode(params.get('icao'));
    const name = airportName(params.get('airport'));
    if (/^[A-Z0-9]{4}$/.test(code) && name) {
        const banner = document.getElementById('overlay').content.cloneNode(true);
        banner.querySelector('.airport-code').textContent = code;
        banner.querySelector('.airport-name').textContent = name;
        document.body.append(banner);
    }
} else {
    document.body.classList.add('setup');
    document.body.append(document.getElementById('setup').content.cloneNode(true));
    const form = document.querySelector('form');
    const output = document.getElementById('overlay-url');
    const status = document.getElementById('copy-status');
    const nameInput = form.elements.airport;
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));

    form.addEventListener('submit', event => {
        event.preventDefault();
        const name = airportName(nameInput.value);
        if (!name) {
            nameInput.setCustomValidity('Enter an airport name.');
            nameInput.reportValidity();
            return;
        }
        const url = new URL(location.pathname, location.origin);
        url.search = new URLSearchParams({ view: 'overlay', icao: airportCode(form.elements.icao.value), airport: name });
        output.value = url.href;
        document.getElementById('preview').href = url.href;
        document.getElementById('result').hidden = false;
        status.textContent = '';
    });

    document.getElementById('copy').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(output.value);
            status.textContent = 'Overlay URL copied.';
        } catch {
            output.select();
            status.textContent = 'Press Ctrl+C to copy the selected URL.';
        }
    });
}
