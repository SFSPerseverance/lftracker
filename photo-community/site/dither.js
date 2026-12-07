const photoDitherMatrix = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const photoColorKey = (r, g, b) => ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);

function photoColorBox(colors) {
    const min = [255, 255, 255], max = [0, 0, 0], sum = [0, 0, 0];
    let count = 0;
    for (const [r, g, b, weight] of colors) {
        const color = [r, g, b];
        count += weight;
        for (let channel = 0; channel < 3; channel++) {
            min[channel] = Math.min(min[channel], color[channel]);
            max[channel] = Math.max(max[channel], color[channel]);
            sum[channel] += color[channel] * weight;
        }
    }
    const range = max.map((value, channel) => value - min[channel]);
    const span = Math.max(...range);
    return { colors, count, axis: range.indexOf(span), priority: count * span ** 2, mean: sum.map(value => Math.round(value / count)) };
}

function buildPhotoPalette(pixels) {
    const histogram = new Map();
    for (let i = 0; i < pixels.length; i += 4) {
        if (!pixels[i + 3]) continue;
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const key = photoColorKey(r, g, b);
        const totals = histogram.get(key);
        if (totals) {
            totals[0] += r;
            totals[1] += g;
            totals[2] += b;
            totals[3]++;
        } else {
            histogram.set(key, [r, g, b, 1]);
        }
    }
    if (!histogram.size) return [];
    const samples = [...histogram.values()].map(([r, g, b, count]) => [r / count, g / count, b / count, count]);
    // Split the boxes with the most color variation until the palette is full.
    const boxes = [photoColorBox(samples)];
    while (boxes.length < 256) {
        let index = 0;
        for (let i = 1; i < boxes.length; i++) {
            if (boxes[i].priority > boxes[index].priority) index = i;
        }
        const { colors, count, axis, priority } = boxes[index];
        if (!priority) break;
        colors.sort((a, b) => a[axis] - b[axis]);
        let split = 1, leftCount = colors[0][3];
        while (split < colors.length - 1 && leftCount < count / 2) leftCount += colors[split++][3];
        boxes[index] = photoColorBox(colors.slice(0, split));
        boxes.push(photoColorBox(colors.slice(split)));
    }
    return boxes.map(box => box.mean);
}

function quantizePhotoPixels(pixels, width, height, strength = 1) {
    const palette = buildPhotoPalette(pixels);
    if (!palette.length) return;
    const lookup = new Uint16Array(1 << 18);
    for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i += 4) {
            if (!pixels[i + 3]) continue;
            const offset = (photoDitherMatrix[(y & 3) * 4 + (x & 3)] - 7.5) * strength;
            const r = Math.max(0, Math.min(255, pixels[i] + offset));
            const g = Math.max(0, Math.min(255, pixels[i + 1] + offset));
            const b = Math.max(0, Math.min(255, pixels[i + 2] + offset));
            const key = photoColorKey(r, g, b);
            if (!lookup[key]) {
                const red = (r & 252) + 1.5, green = (g & 252) + 1.5, blue = (b & 252) + 1.5;
                let best = Infinity;
                for (let j = 0; j < palette.length; j++) {
                    const [pr, pg, pb] = palette[j];
                    const distance = (red - pr) ** 2 + (green - pg) ** 2 + (blue - pb) ** 2;
                    if (distance < best) {
                        best = distance;
                        lookup[key] = j + 1;
                    }
                }
            }
            const [pr, pg, pb] = palette[lookup[key] - 1];
            pixels[i] = pr;
            pixels[i + 1] = pg;
            pixels[i + 2] = pb;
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

