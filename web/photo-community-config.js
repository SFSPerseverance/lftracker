// Set to the deployed HTTPS Worker origin to enable the community gallery.
const PHOTO_COMMUNITY_ORIGIN = '';

if (PHOTO_COMMUNITY_ORIGIN) {
    const entry = document.getElementById('photo-library-entry');
    if (entry) entry.hidden = false;
}
