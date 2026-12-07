const $ = id => document.getElementById(id);
const status = $('status');
const message = text => { status.textContent = text; };
const make = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };
const photoId = new URLSearchParams(location.search).get('photo');
const uploadForm = $('upload-form');
const filters = $('filters');
let catalog = [], user, page = 0, galleryVersion = 0;

async function api(path, init) {
    const response = await fetch('/api' + path, init);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'The photo library is unavailable.');
    return data;
}

const post = (path, data) => api(path, {
    method: 'POST',
    ...(data instanceof FormData ? { body: data } : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data || {}) })
});

function optionList(select, entries, blank) {
    const previous = select.value;
    select.replaceChildren();
    if (blank != null) select.append(new Option(blank, ''));
    for (const [value, name] of entries) select.append(new Option(name, value));
    if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
}

function modelSelections(id, blank) {
    optionList($(id), catalog.map(model => [model.key, model.name]), blank);
}

function refreshLiveries(aircraftId, liveryId, blank) {
    const model = catalog.find(item => item.key === $(aircraftId).value);
    optionList($(liveryId), (model?.liveries || []).map(livery => [livery.name, livery.name]), blank);
    return model;
}

function refreshUploadOptions(preserve = false) {
    const model = refreshLiveries('upload-aircraft', 'upload-livery', null);
    const livery = model?.liveries.find(item => item.name === $('upload-livery').value);
    const container = $('configuration-fields');
    const old = preserve ? Object.fromEntries([...container.querySelectorAll('select')].map(select => [select.dataset.option, select.value])) : {};
    container.replaceChildren();
    for (const [name, values] of Object.entries(model?.options || {})) {
        const label = make('label', name);
        const select = make('select');
        select.dataset.option = name;
        const required = livery?.required?.[name];
        const choices = typeof values === 'object' ? Object.entries(values) : [['false', 'No'], ['true', 'Yes']];
        if (required != null) {
            select.append(new Option((choices.find(([key]) => key === String(required))?.[1] || required) + ' (required)', required));
            select.disabled = true;
        } else {
            optionList(select, choices, 'Choose an option');
            select.required = true;
            if (choices.some(([key]) => key === old[name])) select.value = old[name];
        }
        label.append(select);
        container.append(label);
    }
    $('configuration').hidden = !container.childElementCount;
}

function aircraftName(key) {
    return catalog.find(model => model.key === key)?.name || key;
}

function photoHeading(photo) {
    return aircraftName(photo.aircraft) + ' · ' + photo.livery;
}

function imageNode(photo) {
    const image = make('img');
    image.src = photo.url;
    image.alt = photoHeading(photo);
    image.loading = 'lazy';
    image.addEventListener('load', () => applyPhotoDither(image, photoId ? 1200 : 480), { once: true });
    return image;
}

async function loadGallery(reset = false) {
    const version = ++galleryVersion;
    if (reset) page = 0;
    const search = new URLSearchParams({
        page, aircraft: $('filter-aircraft').value, livery: $('filter-livery').value
    });
    const data = await api('/photos?' + search);
    if (version !== galleryVersion) return;
    const gallery = $('gallery');
    if (reset) gallery.replaceChildren();
    if (!data.photos.length && reset) gallery.append(make('p', 'No photos found.'));
    for (const photo of data.photos) {
        const link = make('a');
        link.href = photo.page;
        link.append(imageNode(photo), make('strong', photoHeading(photo)), make('p', 'Photo by ' + photo.username + ' · ' + photo.score + ' votes'));
        gallery.append(link);
    }
    $('more').hidden = !data.more;
    page++;
}

async function showPhoto() {
    const { photo, comments, voted } = await api('/photos/' + encodeURIComponent(photoId));
    $('photo-title').textContent = photoHeading(photo);
    const content = $('photo-content');
    content.replaceChildren(imageNode(photo), make('p', 'Photo by ' + photo.username));
    if (photo.caption) content.append(make('p', photo.caption));
    const model = catalog.find(item => item.key === photo.aircraft);
    for (const [key, value] of Object.entries(photo.configuration)) {
        content.append(make('p', key + ' — ' + (model?.options[key]?.[value] ?? value)));
    }
    const score = make('p', photo.score + ' votes');
    content.append(score);
    if (user) {
        const vote = make('button', voted ? 'Remove upvote' : 'Upvote');
        let active = voted;
        vote.setAttribute('aria-pressed', active);
        vote.addEventListener('click', () => perform(vote, async () => {
            const result = await post('/photos/' + photo.id + '/vote', { active: !active });
            active = result.voted;
            vote.textContent = active ? 'Remove upvote' : 'Upvote';
            vote.setAttribute('aria-pressed', active);
            score.textContent = result.score + ' votes';
        }));
        content.append(vote);
    }
    $('comments').replaceChildren(...comments.map(comment => {
        const item = make('li');
        item.append(make('strong', comment.username), make('p', comment.body));
        return item;
    }));
    $('photo-detail').hidden = false;
    $('browse').hidden = true;
    $('comment-form').hidden = !user;
}

async function perform(control, action) {
    control.disabled = true;
    message('');
    try { await action(); } catch (error) { message(error.message); }
    finally { control.disabled = false; }
}

filters?.addEventListener('submit', event => {
    event.preventDefault();
    perform(filters.querySelector('button'), () => loadGallery(true));
});
$('more')?.addEventListener('click', event => perform(event.currentTarget, () => loadGallery()));
$('filter-aircraft')?.addEventListener('change', () => refreshLiveries('filter-aircraft', 'filter-livery', 'All liveries'));
$('upload-aircraft')?.addEventListener('change', () => refreshUploadOptions());
$('upload-livery')?.addEventListener('change', () => refreshUploadOptions(true));
uploadForm?.addEventListener('submit', event => {
    event.preventDefault();
    perform(uploadForm.querySelector('button'), async () => {
        const body = new FormData(uploadForm);
        const options = Object.fromEntries([...$('configuration-fields').querySelectorAll('select')].map(select => [select.dataset.option, select.value]));
        body.set('options', JSON.stringify(options));
        const { id } = await post('/photos', body);
        location.href = '/?photo=' + encodeURIComponent(id);
    });
});
$('comment-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    perform(form.querySelector('button'), async () => {
        await post('/photos/' + encodeURIComponent(photoId) + '/comments', { body: form.elements.body.value });
        form.reset();
        await showPhoto();
    });
});
$('sign-out')?.addEventListener('click', event => perform(event.currentTarget, async () => {
    await post('/logout');
    location.href = '/';
}));

(async () => {
    try {
        const [models, session] = await Promise.all([api('/catalog'), api('/me')]);
        catalog = models.catalog;
        user = session.user;
        if (user) {
            $('account').textContent = 'Signed in as ' + user.username;
            $('account').hidden = $('sign-out').hidden = false;
            $('sign-in').hidden = true;
        }

        if (uploadForm) {
            $('upload-signin').hidden = Boolean(user);
            uploadForm.hidden = !user;
            if (user) {
                modelSelections('upload-aircraft', null);
                refreshUploadOptions();
            }
        } else {
            modelSelections('filter-aircraft', 'All aircraft');
            refreshLiveries('filter-aircraft', 'filter-livery', 'All liveries');
            if (photoId) await showPhoto();
            else await loadGallery(true);
        }
        if (new URLSearchParams(location.search).has('signin')) message('Roblox sign-in could not be completed.');
    } catch (error) {
        message(error.message);
    }
})();
