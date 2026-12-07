// Ordered dithering with an RGB332 palette: 8 red × 8 green × 4 blue = 256 colors.
const photoDitherMatrix = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function quantizePhotoPixels(pixels, width, height, strength = 1) {
    for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i += 4) {
            const pattern = (photoDitherMatrix[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
            const threshold = 0.5 + (pattern - 0.5) * strength;
            for (let c = 0; c < 3; c++) {
                const lastLevel = c === 2 ? 3 : 7;
                const level = Math.min(lastLevel, Math.floor(pixels[i + c] * lastLevel / 255 + threshold));
                pixels[i + c] = Math.round(level * 255 / lastLevel);
            }
        }
    }
}

async function applyPhotoDither(image, maxWidth, strength = 1) {
    const source = image.src;
    const input = new Image();
    input.crossOrigin = 'anonymous';
    input.src = source;
    try {
        await input.decode();
        if (image.src !== source) return;
        const displayWidth = image.clientWidth || maxWidth;
        const reduction = Math.min(1, Math.min(displayWidth, maxWidth) / input.naturalWidth, 1200 / input.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(input.naturalWidth * reduction));
        canvas.height = Math.max(1, Math.round(input.naturalHeight * reduction));
        const context = canvas.getContext('2d');
        if (!context) return;
        context.drawImage(input, 0, 0, canvas.width, canvas.height);
        const { width, height } = canvas;
        const frame = context.getImageData(0, 0, width, height);
        const shortSide = Math.min(width, height);
        const ditherScale = Math.min(1, Math.max(0, (shortSide - 120) / 480));
        quantizePhotoPixels(frame.data, width, height, strength * ditherScale);
        context.putImageData(frame, 0, 0);
        image.src = canvas.toDataURL('image/png');
    } catch {
        // The unprocessed photo is still shown if its origin denies canvas access.
    }
}

