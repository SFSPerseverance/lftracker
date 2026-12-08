// Set to the deployed HTTPS Worker origin to enable the community gallery.
const PHOTO_COMMUNITY_ORIGIN = 'https://photos.legacyflight.net';
const PHOTO_COMMUNITY_UPLOADS_ENABLED = false;

if (PHOTO_COMMUNITY_ORIGIN) {
    const entry = document.getElementById('photo-library-entry');
    if (entry) {
        entry.querySelector('a').href = PHOTO_COMMUNITY_ORIGIN;
        entry.hidden = false;
    }
}
