// Both dither methods use fixed RGB332: 8 red × 8 green × 4 blue.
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

function diffusePhotoPixels(pixels, width, height) {
    let row = new Float32Array((width + 2) * 3);
    let next = new Float32Array(row.length);
    for (let y = 0; y < height; y++) {
        // Alternate scan direction to avoid a visible diagonal bias.
        const direction = y % 2 ? -1 : 1;
        const start = direction === 1 ? 0 : width - 1;
        const step = direction * 3;
        for (let n = 0, x = start; n < width; n++, x += direction) {
            const pixel = (y * width + x) * 4;
            if (!pixels[pixel + 3]) continue;
            for (let c = 0; c < 3; c++) {
                const index = (x + 1) * 3 + c;
                const levels = c === 2 ? 3 : 7;
                const value = Math.max(0, Math.min(255, pixels[pixel + c] + row[index]));
                const color = Math.round(Math.round(value * levels / 255) * 255 / levels);
                pixels[pixel + c] = color;
                const error = (value - color) / 16;
                row[index + step] += error * 7;
                next[index - step] += error * 3;
                next[index] += error * 5;
                next[index + step] += error;
            }
        }
        [row, next] = [next, row];
        next.fill(0);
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
        if (width <= 640) {
            diffusePhotoPixels(frame.data, width, height);
        } else {
            const ditherScale = Math.min(1, Math.max(0, (height - 120) / 480));
            quantizePhotoPixels(frame.data, width, height, strength * ditherScale);
        }
        context.putImageData(frame, 0, 0);
        image.src = canvas.toDataURL('image/png');
    } catch {
        // The unprocessed photo is still shown if its origin denies canvas access.
    }
}
