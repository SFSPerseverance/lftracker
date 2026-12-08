// Serpentine Floyd–Steinberg with fixed RGB332: 8 red × 8 green × 4 blue.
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
            if (pixels[pixel + 3] < 128) {
                pixels[pixel + 3] = 0;
                continue;
            }
            pixels[pixel + 3] = 255;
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

function ditherPhotoCanvas(input) {
    const canvas = document.createElement('canvas');
    canvas.width = input.naturalWidth;
    canvas.height = input.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(input, 0, 0);
    ditherPhotoFrame(context);
    return canvas;
}

function ditherPhotoFrame(context) {
    const { width, height } = context.canvas;
    const frame = context.getImageData(0, 0, width, height);
    diffusePhotoPixels(frame.data, width, height);
    context.putImageData(frame, 0, 0);
}

function ditherPhotoPreview(fullSize, image) {
    const { width, height } = fullSize;
    if (!image.clientWidth || !image.clientHeight) return fullSize;
    const scaleX = image.clientWidth / width;
    const scaleY = image.clientHeight / height;
    const scale = getComputedStyle(image).objectFit === 'cover'
        ? Math.max(scaleX, scaleY)
        : Math.min(scaleX, scaleY);
    if (scale >= 1) return fullSize;
    const preview = document.createElement('canvas');
    preview.width = Math.max(1, Math.round(width * scale));
    preview.height = Math.max(1, Math.round(height * scale));
    const context = preview.getContext('2d');
    // Average the source dither pattern before rebuilding it on the display grid.
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(fullSize, 0, 0, preview.width, preview.height);
    ditherPhotoFrame(context);
    return preview;
}

async function applyPhotoDither(image) {
    const source = image.src;
    const input = new Image();
    input.crossOrigin = 'anonymous';
    input.src = source;
    try {
        await input.decode();
        if (image.src !== source) return;
        const output = ditherPhotoPreview(ditherPhotoCanvas(input), image).toDataURL('image/png');
        if (output === 'data:,') throw new Error('Image exceeds the canvas size limit');
        image.src = output;
    } catch {
        if (image.src !== source) return;
        image.alt = 'RGB332 preview unavailable';
        image.removeAttribute('src');
    }
    image.dataset.rgb332 = '';
}
