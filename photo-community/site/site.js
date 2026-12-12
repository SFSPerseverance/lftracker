import { liveryLabel, liveryFilterLabels, uploadLiveryLabel } from './livery-labels.mjs?v=2';

const $ = id => document.getElementById(id);
const status = $('status');
const message = text => { status.textContent = text; };
const make = (tag, text) => { const node = document.createElement(tag); if (text) node.textContent = text; return node; };
const query = new URLSearchParams(location.search);
const photoId = query.get('photo');
const moderation = query.get('moderation') === '1' && !photoId;
const ownAlbum = query.get('album') === 'own' && !photoId;
const uploadForm = $('upload-form');
const filters = $('filters');
const uploadPrefillKey = 'legacyflight-upload-prefill';
if (uploadForm && (query.has('aircraft') || query.has('livery'))) {
    try {
        sessionStorage.setItem(uploadPrefillKey, JSON.stringify({ aircraft: query.get('aircraft'), livery: query.get('livery') }));
    } catch { /* The selections in the current URL still work. */ }
}
let catalog = [], user, page = 0, galleryVersion = 0;
let relatedPhoto;
let relatedVersion = 0;
let canModerate = false;
let reportPage = 0;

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
    optionList($(liveryId), (model?.liveries || []).map(livery => [livery.name, uploadLiveryLabel(livery)]), blank);
    return model;
}

function refreshBrowseLiveries() {
    const aircraft = $('filter-aircraft').value;
    const models = aircraft ? catalog.filter(model => model.key === aircraft) : catalog;
    const labels = new Map();
    for (const model of models) {
        for (const livery of model.liveries) {
            for (const label of liveryFilterLabels(livery)) labels.set(label.toLowerCase(), label);
        }
    }
    optionList($('filter-livery'), [...labels].sort((a, b) => a[1].localeCompare(b[1])), 'All liveries');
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

function initializeUploadSelections() {
    const aircraft = $('upload-aircraft');
    const livery = $('upload-livery');
    let prefill = { aircraft: query.get('aircraft'), livery: query.get('livery') };
    try {
        if (!prefill.aircraft && !prefill.livery) prefill = JSON.parse(sessionStorage.getItem(uploadPrefillKey) || 'null') || prefill;
        if (user) sessionStorage.removeItem(uploadPrefillKey);
    } catch { /* The selections in the current URL still work. */ }
    if (!user) return;
    modelSelections('upload-aircraft', null);
    if (catalog.some(model => model.key === prefill.aircraft)) {
        aircraft.value = prefill.aircraft;
        const model = refreshLiveries('upload-aircraft', 'upload-livery', null);
        const match = model?.liveries.find(item => item.name.toLowerCase() === prefill.livery?.toLowerCase());
        if (match) livery.value = match.name;
    }
    refreshUploadOptions();
}

function aircraftName(key) {
    return catalog.find(model => model.key === key)?.name || key;
}

function photoHeading(photo) {
    const model = catalog.find(item => item.key === photo.aircraft);
    const livery = model?.liveries.find(item => item.name === photo.livery);
    return aircraftName(photo.aircraft) + ' · ' + liveryLabel(livery || { name: photo.livery });
}

function imageNode(photo) {
    const image = make('img');
    image.alt = photoHeading(photo);
    image.loading = 'lazy';
    image.addEventListener('load', () => applyPhotoDither(image), { once: true });
    image.addEventListener('error', () => { image.dataset.rgb332 = ''; }, { once: true });
    image.src = photo.url;
    return image;
}

function photoCard(photo) {
    const link = make('a');
    link.href = photo.page;
    link.append(imageNode(photo), make('strong', photoHeading(photo)), make('p', 'Photo by ' + photo.username + ' · ' + photo.score + ' votes'));
    const card = make('article');
    card.append(link);
    return card;
}

function moderationDeleteButton(photo, afterDelete) {
    const button = make('button', 'Delete photo');
    button.type = 'button';
    button.addEventListener('click', () => {
        if (!window.confirm('Permanently delete this photo and its comments?')) return;
        perform(button, async () => {
            await api('/photos/' + encodeURIComponent(photo.id), { method: 'DELETE' });
            afterDelete();
        });
    });
    return button;
}

async function loadReports() {
    const { reports, more } = await api('/moderation/reports?page=' + reportPage);
    const gallery = $('report-gallery');
    for (const { photo, reporter, reason, created } of reports) {
        const card = photoCard(photo);
        const details = make('p', 'Reported by ' + reporter + ' · ' + new Date(created * 1000).toLocaleDateString());
        card.append(details, make('p', 'Reason: ' + reason), moderationDeleteButton(photo, () => location.reload()));
        gallery.append(card);
    }
    if (!reportPage && !reports.length) gallery.append(make('p', 'No photos have been reported.'));
    $('moderation-more').hidden = !more;
    reportPage++;
}

$('moderation-more')?.addEventListener('click', event => perform(event.currentTarget, loadReports));

async function loadGallery(reset = false) {
    const version = ++galleryVersion;
    if (reset) page = 0;
    const search = new URLSearchParams({ page });
    if (!ownAlbum) {
        search.set('aircraft', $('filter-aircraft').value);
        search.set('liveryGroup', $('filter-livery').value);
    }
    const data = await api((ownAlbum ? '/me/photos?' : '/photos?') + search);
    if (version !== galleryVersion) return;
    const gallery = $(ownAlbum ? 'album-gallery' : 'gallery');
    if (reset) gallery.replaceChildren();
    if (!data.photos.length && reset) gallery.append(make('p', ownAlbum ? 'You haven’t uploaded any photos yet.' : 'No photos found.'));
    for (const photo of data.photos) {
        const card = photoCard(photo);
        if (ownAlbum) {
            const remove = make('button', 'Delete photo');
            remove.type = 'button';
            remove.setAttribute('aria-label', 'Delete photo of ' + photoHeading(photo));
            remove.addEventListener('click', () => {
                if (!window.confirm('Permanently delete this photo and its comments?')) return;
                perform(remove, async () => {
                    await api('/photos/' + encodeURIComponent(photo.id), { method: 'DELETE' });
                    card.remove();
                    await loadGallery(true);
                    message('Photo deleted.');
                });
            });
            card.append(remove);
        }
        gallery.append(card);
    }
    $(ownAlbum ? 'album-more' : 'more').hidden = !data.more;
    page++;
}

async function loadRelatedPhotos(view) {
    if (!relatedPhoto) return;
    const version = ++relatedVersion;
    const gallery = $('related-gallery');
    const notice = $('related-status');
    const search = new URLSearchParams({ exclude: relatedPhoto.id });
    if (view === 'aircraft' || view === 'airframe') search.set('aircraft', relatedPhoto.aircraft);
    if (view === 'aircraft') search.set('livery', relatedPhoto.livery);
    if (view === 'airline') {
        const model = catalog.find(item => item.key === relatedPhoto.aircraft);
        const livery = model?.liveries.find(item => item.name === relatedPhoto.livery);
        for (const label of liveryFilterLabels(livery || { name: relatedPhoto.livery })) search.append('liveryGroup', label);
    }
    for (const button of $('related-photos').querySelectorAll('[data-feed]')) {
        button.setAttribute('aria-pressed', String(button.dataset.feed === view));
    }
    gallery.replaceChildren();
    notice.textContent = 'Loading photos…';
    try {
        const { photos } = await api('/photos?' + search);
        if (version !== relatedVersion) return;
        gallery.append(...photos.map(photoCard));
        notice.textContent = photos.length ? '' : 'No other photos in this feed.';
    } catch (error) {
        if (version === relatedVersion) notice.textContent = error.message;
    }
}

$('related-photos')?.addEventListener('click', event => {
    const button = event.target.closest('button[data-feed]');
    if (button) loadRelatedPhotos(button.dataset.feed);
});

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
    if (canModerate) content.append(moderationDeleteButton(photo, () => { location.href = '/'; }));
    $('comments').replaceChildren(...comments.map(comment => {
        const item = make('li');
        item.append(make('strong', comment.username), make('p', comment.body));
        return item;
    }));
    $('photo-detail').hidden = false;
    $('browse').hidden = true;
    $('comment-form').hidden = !user;
    $('report-photo').hidden = !user;
    $('report-signin').hidden = Boolean(user);
    $('report-signin').querySelector('a').href = '/auth/login?next=' + encodeURIComponent(photo.id);
    if (relatedPhoto?.id !== photo.id) {
        relatedPhoto = photo;
        loadRelatedPhotos('feed');
    }
}

async function perform(control, action) {
    control.disabled = true;
    message('');
    try { await action(); } catch (error) { message(error.message); }
    finally { control.disabled = false; }
}

function showGameRatingCalculator() {
    const section = $('game-rating');
    const form = $('game-rating-form');
    const target = $('game-rating-target');
    const counts = $('game-rating-counts');
    const result = $('game-rating-result');
    const format = new Intl.NumberFormat('en-US');
    let votes;

    function calculate() {
        if (!votes || !target.validity.valid) {
            result.textContent = '';
            return;
        }
        const percentage = Math.round(target.valueAsNumber * 10);
        if (percentage === 1000 && votes.dislikes > 0) {
            result.textContent = '100% is unreachable while the game has dislikes.';
            return;
        }
        const needed = percentage === 1000 ? 1 :
            Math.max(1, Math.ceil(percentage * votes.dislikes / (1000 - percentage)));
        const additional = Math.max(0, needed - votes.likes);
        result.textContent = 'Total likes needed: ' + format.format(needed) +
            ' · Additional likes needed: ' + format.format(additional);
    }

    async function refresh() {
        const button = form.querySelector('button');
        button.disabled = true;
        counts.textContent = 'Loading ROBLOX votes…';
        votes = null;
        calculate();
        try {
            votes = await api('/me/game-rating');
            const total = votes.likes + votes.dislikes;
            const rating = total ? (100 * votes.likes / total).toFixed(1) + '%' : 'No votes yet';
            counts.textContent = format.format(votes.likes) + ' likes · ' +
                format.format(votes.dislikes) + ' dislikes · ' + rating;
            calculate();
        } catch (error) {
            counts.textContent = error.message;
        } finally {
            button.disabled = false;
        }
    }

    section.hidden = false;
    target.addEventListener('input', calculate);
    form.addEventListener('submit', event => {
        event.preventDefault();
        refresh();
    });
    refresh();
}

filters?.addEventListener('submit', event => {
    event.preventDefault();
    perform(filters.querySelector('button'), () => loadGallery(true));
});
$(ownAlbum ? 'album-more' : 'more')?.addEventListener('click', event => perform(event.currentTarget, () => loadGallery()));
$('filter-aircraft')?.addEventListener('change', refreshBrowseLiveries);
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
$('report-form')?.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    perform(form.querySelector('button'), async () => {
        const feedback = $('report-status');
        feedback.textContent = '';
        try {
            await post('/photos/' + encodeURIComponent(photoId) + '/report', { reason: form.elements.reason.value });
            feedback.textContent = 'Report submitted.';
            form.reset();
        } catch (error) {
            feedback.textContent = error.message;
        }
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
        canModerate = session.canModerate;
        $('moderation-link').hidden = !canModerate;
        if (session.canViewGameRating) showGameRatingCalculator();
        if (user) {
            $('account').textContent = 'Signed in as ' + user.username;
            $('account').hidden = $('sign-out').hidden = false;
            $('sign-in').hidden = true;
        }

        if (uploadForm) {
            $('upload-signin').hidden = Boolean(user);
            uploadForm.hidden = !user;
            initializeUploadSelections();
        } else if (moderation) {
            $('browse').hidden = true;
            if (canModerate) {
                $('moderation').hidden = false;
                $('moderation-link').setAttribute('aria-current', 'page');
                await loadReports();
            } else message(user ? 'Only the site owner can view reports.' : 'Sign in with ROBLOX to continue.');
        } else if (ownAlbum) {
            $('browse').hidden = true;
            $('own-album').hidden = false;
            $('album-link').setAttribute('aria-current', 'page');
            $('sign-in').href = '/auth/login?next=album';
            $('album-signin').hidden = Boolean(user);
            if (user) await loadGallery(true);
        } else {
            modelSelections('filter-aircraft', 'All aircraft');
            refreshBrowseLiveries();
            if (photoId) await showPhoto();
            else await loadGallery(true);
        }
        if (query.has('signin')) message('ROBLOX sign-in could not be completed.');
    } catch (error) {
        message(error.message);
    }
})();
