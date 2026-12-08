const source = document.getElementById('logo-source');
const canvas = document.getElementById('logo-model');
const motion = matchMedia('(prefers-reduced-motion: reduce)');

function extrudeLogo(image) {
    const { naturalWidth: width, naturalHeight: height } = image;
    const bitmap = document.createElement('canvas');
    bitmap.width = width;
    bitmap.height = height;
    const drawing = bitmap.getContext('2d');
    drawing.drawImage(image, 0, 0);
    const { data } = drawing.getImageData(0, 0, width, height);
    const opaque = (x, y) => x >= 0 && x < width && y >= 0 && y < height && data[(y * width + x) * 4 + 3] >= 128;
    const vertices = [];
    const depth = 22;
    const vertex = (x, y, z, side) => vertices.push(x - width / 2, height / 2 - y, z, x / width, y / height, side);
    function quad(a, b, c, d, side) {
        for (const point of [a, b, c, a, c, d]) vertex(...point, side);
    }
    // Both ends share the same texture coordinates. Seen from behind, it reads backward.
    for (const z of [-depth, depth]) {
        quad([0, 0, z], [width, 0, z], [width, height, z], [0, height, z], 0);
    }
    function wall(x, y, endX, endY, shade) {
        quad([x, y, -depth], [endX, endY, -depth], [endX, endY, depth], [x, y, depth], shade);
    }
    // Trace exterior and interior alpha edges to join the textured ends with solid geometry.
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            if (!opaque(x, y)) continue;
            if (!opaque(x - 1, y)) wall(x, y, x, y + 1, 1);
            if (!opaque(x + 1, y)) wall(x + 1, y, x + 1, y + 1, 2);
            if (!opaque(x, y - 1)) wall(x, y, x + 1, y, 3);
            if (!opaque(x, y + 1)) wall(x, y + 1, x + 1, y + 1, 1);
        }
    }
    return new Float32Array(vertices);
}

function createRenderer(gl) {
    function shader(type, code) {
        const handle = gl.createShader(type);
        gl.shaderSource(handle, code);
        gl.compileShader(handle);
        if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(handle));
        return handle;
    }
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER, `
        attribute vec3 position;
        attribute vec2 uv;
        attribute float side;
        uniform float angle;
        varying vec2 texturePoint;
        varying float wallShade;
        void main() {
            float c = cos(angle), s = sin(angle);
            vec3 p = vec3(c * position.x + s * position.z, position.y, -s * position.x + c * position.z);
            gl_Position = vec4(p.x / 227.0, p.y / 70.0, -p.z / 512.0, 1.0 - p.z / 1000.0);
            texturePoint = uv;
            wallShade = side;
        }`));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `
        precision mediump float;
        uniform sampler2D face;
        varying vec2 texturePoint;
        varying float wallShade;
        void main() {
            if (wallShade < 0.5) {
                vec4 pixel = texture2D(face, texturePoint);
                if (pixel.a < 0.5) discard;
                gl_FragColor = pixel;
            } else {
                float red = wallShade < 1.5 ? 146.0 : wallShade < 2.5 ? 182.0 : 219.0;
                gl_FragColor = vec4(red / 255.0, 0.0, 0.0, 1.0);
            }
        }`));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const vertices = extrudeLogo(source);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    for (const [name, size, offset] of [['position', 3, 0], ['uv', 2, 3], ['side', 1, 5]]) {
        const attribute = gl.getAttribLocation(program, name);
        gl.enableVertexAttribArray(attribute);
        gl.vertexAttribPointer(attribute, size, gl.FLOAT, false, 24, offset * 4);
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST);
    const angle = gl.getUniformLocation(program, 'angle');
    gl.viewport(0, 0, canvas.width, canvas.height);
    return radians => {
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.uniform1f(angle, radians);
        gl.drawArrays(gl.TRIANGLES, 0, vertices.length / 6);
    };
}

source.decode().then(() => {
    if (motion.matches) return;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false });
    if (!gl) return;
    const render = createRenderer(gl);
    const started = performance.now();
    function frame(now) {
        if (gl.isContextLost()) {
            canvas.hidden = true;
            source.hidden = false;
            return;
        }
        render(motion.matches ? 0 : (now - started) * (2 * Math.PI / 8000));
        requestAnimationFrame(frame);
    }
    render(0);
    canvas.hidden = false;
    source.hidden = true;
    requestAnimationFrame(frame);
}).catch(() => { /* Keep the static logo when 3D rendering is unavailable. */ });
