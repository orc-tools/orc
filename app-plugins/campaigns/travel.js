// The trip to a project's new page: a star field you fly through, with the
// project's own pictures and words going past. It drifts while the wizard is
// open, jumps when a build starts, cruises for as long as the build takes and
// lands on the page. One WebGL canvas; with motion off it is one still picture.
import { onReducedMotionChange, reducedMotion } from '/js/motion.js';
import { softwareRenderer } from '/js/webgl.js';

// Distances are in heights of the window at arm's length, speeds in those a second.
const DEPTH = 64;
const NEAR = .4;
const LENS = 1.15;
const STARS = 1700;
// What stands along the way, over and over: enough pictures to see the project
// by, with its words between them.
const ALONG = ['picture', 'word', 'picture', 'word', 'word'];
const PLACES = 20;
const GLIDE = 4;
const DRIFT = .7;
const CRUISE = 8;
const JUMP = 112;
const ARRIVE = 160;
const TEXTURE_MAX = 900;
const PIXELS_MAX = 3.4e6;
const LOADS_AT_ONCE = 4;
const GHOSTS = 14;
// A screen that draws 120 times a second would spend a long build's battery on it.
const FRAME_MS = 1000 / 72;
export const ARRIVE_MS = 1150;

const VIEW = `#version 300 es
precision highp float;
uniform float aspect, roll;
uniform vec2 aim;
const float DEPTH = ${DEPTH.toFixed(1)}, NEAR = ${NEAR}, LENS = ${LENS};
vec2 turned(vec2 p) { float s = sin(roll), c = cos(roll); return mat2(c, s, -s, c) * p; }`;

const SKY_VERTEX = `${VIEW}
layout(location = 0) in vec2 corner;
out vec2 at;
void main() { at = corner * vec2(aspect, 1.) - aim; gl_Position = vec4(corner, 0., 1.); }`;
// Clouds lie on the walls of a tunnel, so they stream outwards as you travel.
const SKY = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D cloud;
uniform vec3 base, near, far;
uniform float travel, clouds, glow;
out vec4 color;
float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  float r = length(at), turn = atan(at.y, at.x) / 6.2831853;
  vec2 wall = vec2(turn * 2., .42 / (r + .09) + travel * .011);
  float mist = textureLod(cloud, wall, 0.).r * .62 + textureLod(cloud, wall * vec2(2., 1.7) + .31, 0.).g * .38;
  mist = smoothstep(.46, .92, mist) * smoothstep(.02, .8, r);
  vec3 c = mix(base, near, mist * clouds);
  c = mix(c, far, (exp(-r * 11.) * .62 + exp(-r * 2.9) * .26) * glow);
  c = mix(c, base * .5, smoothstep(.75, 2.1, r) * .6);
  color = vec4(c + (grain(gl_FragCoord.xy) - .5) / 200., 1.);
}`;

// A star is a line from where it is to where it was a moment ago, so it is a
// dot at rest and a streak at speed.
const STAR_VERTEX = `${VIEW}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 star;
uniform float travel, streak, pixel, gain;
uniform vec4 inks[4];
out vec3 at;
out vec4 ink;
void main() {
  float z = mod(star.z - travel, DEPTH) + NEAR, before = z + streak;
  vec2 head = turned(star.xy) * LENS / z, tail = turned(star.xy) * LENS / before;
  // Even the nearest star is a point of light: the quad leaves room for its glow.
  float size = .03 + .09 * pow(fract(star.w * 7.31), 3.);
  float wide = clamp(size / z, pixel * 1.7, .017), thin = clamp(size / before, pixel * 1.1, .017);
  vec2 along = head - tail;
  float run = length(along);
  vec2 way = run > 1e-5 ? along / run : vec2(1., 0.);
  vec2 p = mix(tail - way * thin, head + way * wide, corner.x) + vec2(-way.y, way.x) * corner.y * mix(thin, wide, corner.x);
  at = vec3(mix(-1., run / wide + 1., corner.x), corner.y, run / wide);
  float lit = smoothstep(DEPTH, DEPTH * .45, z) * smoothstep(NEAR, NEAR + 1.4, z) * (.35 + .65 * fract(star.w * 3.17));
  ink = inks[int(star.w * 3.999)];
  ink *= lit * gain;
  gl_Position = vec4((p + aim) / vec2(aspect, 1.), 0., 1.);
}`;
const STAR = `#version 300 es
precision highp float;
in vec3 at;
in vec4 ink;
out vec4 color;
void main() {
  float d = length(vec2(at.x - clamp(at.x, 0., at.z), at.y));
  float tail = at.z > .5 ? mix(.08, 1., clamp(at.x / at.z, 0., 1.)) : 1.;
  color = ink * (smoothstep(.5, .18, d) + .38 * max(0., exp(-d * d * 4.5) - .012)) * tail;
}`;

// A picture is a card on the tunnel's wall, turned to the way you came from.
const CARD_VERTEX = `${VIEW}
layout(location = 0) in vec3 point;
layout(location = 1) in vec2 on;
out vec2 at;
void main() { at = on; gl_Position = vec4((turned(point.xy) * LENS + aim * point.z) / vec2(aspect, 1.), 0., point.z); }`;
const CARD = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D picture;
uniform vec2 size;
uniform vec4 line;
uniform vec3 base;
uniform float alpha, fog, framed;
out vec4 color;
void main() {
  vec4 c = texture(picture, at);
  if (framed > .5) {
    vec2 q = abs(at - .5) * size - size * .5 + .07;
    float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .07, soft = fwidth(d);
    c = vec4(mix(base, c.rgb, c.a), 1.);
    c.rgb = mix(c.rgb, line.rgb, line.a * smoothstep(-.022 - soft, -.022 + soft, d));
    c.rgb = mix(c.rgb, base, fog);
    c *= smoothstep(soft, -soft, d);
  } else c *= 1. - fog;
  color = c * alpha;
}`;

const ease = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const soft = (low, high, value) => { const t = clamp((value - low) / (high - low), 0, 1); return t * t * (3 - 2 * t); };

function program(gl, vertex, fragment) {
  const made = gl.createProgram();
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made) || 'The sky did not compile');
  const at = {};
  for (let i = 0; i < gl.getProgramParameter(made, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(made, i);
    at[name.replace('[0]', '')] = gl.getUniformLocation(made, name);
  }
  return { made, at };
}

// Clouds that meet themselves at every edge: noise on a grid that wraps.
function cloudPixels(size) {
  const grid = Array.from({ length: 4 }, () => Float32Array.from({ length: 4096 }, Math.random));
  const smooth = t => t * t * (3 - 2 * t);
  const noise = (values, cells, x, y) => {
    const cx = Math.floor(x * cells), cy = Math.floor(y * cells);
    const tx = smooth(x * cells - cx), ty = smooth(y * cells - cy);
    const value = (i, j) => values[((j + cells) % cells) * 64 + (i + cells) % cells];
    return (value(cx, cy) * (1 - tx) + value(cx + 1, cy) * tx) * (1 - ty) + (value(cx, cy + 1) * (1 - tx) + value(cx + 1, cy + 1) * tx) * ty;
  };
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = (y * size + x) * 4;
      pixels[i] = 255 * (noise(grid[0], 6, u, v) * .55 + noise(grid[1], 14, u, v) * .3 + noise(grid[2], 32, u, v) * .15);
      pixels[i + 1] = 255 * (noise(grid[3], 9, u, v) * .6 + noise(grid[2], 24, u, v) * .4);
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

/**
 * Draws the sky inside `host`, or returns null where WebGL cannot. The place
 * ahead rests `rise` above the middle, in half heights, until the trip starts.
 * `onFrame` hears where it sits, in CSS pixels from the middle, and `named()`
 * says what room its name takes there: [half its width, half its height, how
 * far down its middle is].
 */
export function openSky(host, { rise = 0, named, onFrame } = {}) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'low-power' });
  if (!gl) return null;
  let sky, stars, board;
  try {
    [sky, stars, board] = [program(gl, SKY_VERTEX, SKY), program(gl, STAR_VERTEX, STAR), program(gl, CARD_VERTEX, CARD)];
  } catch (error) {
    console.warn('[projects]', error);
    return null;
  }
  host.append(canvas);
  const life = new AbortController();
  const { signal } = life;
  // Drawing without a graphics card would hold up the rest of the window.
  const software = softwareRenderer(gl);
  const still = () => software || reducedMotion();

  const buffer = data => {
    const made = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, made);
    if (data) gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return made;
  };
  const layout = fill => {
    const made = gl.createVertexArray();
    gl.bindVertexArray(made);
    fill();
    return made;
  };
  const attribute = (index, size, stride = 0, offset = 0, divisor = 0) => {
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(index, divisor);
  };
  const skyShape = layout(() => { buffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])); attribute(0, 2); });
  const starShape = layout(() => {
    buffer(new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]));
    attribute(0, 2);
    const places = new Float32Array(STARS * 4);
    for (let i = 0; i < STARS; i++) {
      const angle = Math.random() * Math.PI * 2, reach = Math.sqrt(Math.random()) * 15 + .5;
      places.set([Math.cos(angle) * reach * 1.4, Math.sin(angle) * reach, Math.random() * DEPTH, Math.random()], i * 4);
    }
    buffer(places);
    attribute(1, 4, 0, 0, 1);
  });
  let corners;
  const cardShape = layout(() => { corners = buffer(); attribute(0, 3, 20); attribute(1, 2, 20, 12); });
  const cloud = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, cloud);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, cloudPixels(256));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);

  function texture(source) {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE);
    return made;
  }

  // ---- What the theme lends it ----
  let paint;
  const pixel = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  pixel.canvas.width = pixel.canvas.height = 1;
  function tokens() {
    const probe = document.createElement('i');
    host.append(probe);
    paint = Object.fromEntries(['sky', 'star', 'blue', 'cyan', 'cloud', 'line'].map(name => {
      probe.style.color = `var(--pp-${name})`;
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = getComputedStyle(probe).color;
      pixel.fillRect(0, 0, 1, 1);
      return [name, [...pixel.getImageData(0, 0, 1, 1).data].slice(0, 3).map(part => part / 255)];
    }));
    probe.remove();
  }
  tokens();

  // ---- The pictures and words ----
  // Each kind of card in the order it goes past; a picture is null until it has loaded.
  const cards = { picture: [], word: [] };
  const turns = { picture: 0, word: 0 };
  let texts = [], wanted = [], name = [0, 0, 0];
  const passing = [];

  function wordCard({ kind, text }) {
    const pen = document.createElement('canvas').getContext('2d');
    const face = getComputedStyle(host).fontFamily;
    const big = `600 44px ${face}`, small = `500 24px ${face}`;
    pen.font = big;
    const shown = text.length > 46 ? text.slice(0, 45).trimEnd() + '…' : text;
    const width = Math.ceil(Math.max(pen.measureText(shown).width, 60)) + 12;
    pen.canvas.width = width;
    pen.canvas.height = 104;
    const css = ([r, g, b]) => `rgb(${r * 255} ${g * 255} ${b * 255})`;
    pen.font = small;
    pen.fillStyle = css(paint.blue);
    pen.fillText(kind[0].toUpperCase() + kind.slice(1), 6, 30);
    pen.font = big;
    pen.fillStyle = css(paint.star);
    pen.fillText(shown, 6, 82);
    return { texture: texture(pen.canvas), ratio: width / 104, framed: false };
  }

  const forget = card => { if (card) gl.deleteTexture(card.texture); };
  function say() {
    cards.word.forEach(forget);
    cards.word = texts.map(wordCard);
  }

  async function loadPicture(src, index) {
    const image = new Image();
    image.src = src;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (signal.aborted || !width || !height) return;
    const scale = Math.min(1, TEXTURE_MAX / Math.max(width, height));
    const pen = document.createElement('canvas').getContext('2d');
    pen.canvas.width = Math.round(width * scale);
    // A tall page goes past as its top, which is the part that says what it is.
    pen.canvas.height = Math.round(Math.min(height, width * 1.5) * scale);
    pen.drawImage(image, 0, 0, pen.canvas.width, height * scale);
    cards.picture[index] = { texture: texture(pen.canvas), ratio: pen.canvas.width / pen.canvas.height, framed: true };
    if (still()) draw();
  }

  function setReferences({ pictures = [], words = [] }) {
    name = named?.() || name;
    texts = words;
    say();
    cards.picture.forEach(forget);
    cards.picture = pictures.map(() => null);
    const queue = pictures.map((src, index) => [src, index]);
    const load = async () => {
      while (queue.length && !signal.aborted) await loadPicture(...queue.shift()).catch(() => {});
    };
    for (let i = 0; i < LOADS_AT_ONCE; i++) load();
    if (still()) draw();
  }

  // Pictures go past on one side and then the other, each at another height,
  // with the words above and below them. A tall window has it the other way
  // round. So nothing hides what comes behind it, and the way ahead stays clear.
  function place(slot) {
    const wide = clamp((aspect - .5) / 1.1, 0, 1), spread = (slot.turn * .618 + .3) % 1, word = slot.kind === 'word';
    const turn = slot.turn * Math.PI + (spread - .5) * (word ? .9 : 1.3) + (word ? wide : 1 - wide) * Math.PI / 2;
    const reach = word ? 1.1 + .35 * spread : 1;
    slot.x = Math.cos(turn) * (1.7 + 2.7 * wide) * reach;
    slot.y = Math.sin(turn) * (3 - .7 * wide) * reach;
  }
  // What the place shows on its next pass: something just said, or the next of its kind.
  function dress(slot) {
    forget(slot.said);
    slot.said = slot.kind === 'word' ? wanted.shift() : null;
    slot.turn = turns[slot.kind]++;
  }
  const cardAt = slot => slot.said || cards[slot.kind][slot.turn % cards[slot.kind].length];

  // ---- The window ----
  let aspect = 1, width = 1, height = 1;
  function resize() {
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    const scale = density * Math.min(1, Math.sqrt(PIXELS_MAX / (box.width * box.height * density * density))) * (software ? .75 : 1);
    [width, height] = [box.width, box.height];
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    aspect = width / height;
    name = named?.() || name;
    for (const slot of passing) place(slot);
    draw();
  }

  // It opens on a glide that settles into the drift.
  let travel = 0, speed = GLIDE, target = DRIFT, rate = 2, surge = 0, clock = 0, last = 0, frame = 0, plan = [];
  let shown = .62, wantedShown = .62, lift = rise;
  const aim = { x: 0, y: rise }, steer = { x: 0, y: 0 };

  for (let i = 0; i < PLACES; i++) {
    // The first pass is already under way and closest together at its near end,
    // so the window never opens on empty sky.
    const slot = { kind: ALONG[i % ALONG.length], z: 3.8 + i * 1.2 + i * i * .1 };
    dress(slot);
    place(slot);
    passing.push(slot);
  }

  function step(dt) {
    clock += dt;
    while (plan.length && clock >= plan[0].at) ({ target, rate } = plan.shift());
    surge = ease(surge, 0, 1.4, dt);
    speed = ease(speed, target + surge * 14, rate, dt);
    shown = ease(shown, wantedShown, 1.6, dt);
    travel += speed * dt;
    // Wrapping both at once keeps every star where it is.
    if (travel > DEPTH * 1024) travel -= DEPTH * 1024;
    const calm = clamp(speed / CRUISE, .4, 1);
    aim.x = ease(aim.x, steer.x + Math.sin(clock * .31) * .05 * calm, 1.7, dt);
    aim.y = ease(aim.y, lift + steer.y + Math.cos(clock * .23) * .035 * calm, 1.7, dt);
    for (const slot of passing) {
      slot.z -= speed * dt;
      if (slot.z > .55) continue;
      slot.z = Math.max(...passing.map(each => each.z)) + DEPTH / PLACES;
      dress(slot);
      place(slot);
    }
  }

  const uniforms = ({ made, at }) => {
    gl.useProgram(made);
    gl.uniform1f(at.aspect, aspect);
    gl.uniform1f(at.roll, -aim.x * .3);
    gl.uniform2f(at.aim, aim.x, aim.y);
    return at;
  };

  // How much shows of a box over another, each [x, y, half its width, half its
  // height] in half heights: none until it is clear of it.
  const clear = (a, b) => soft(0, .14, Math.max(Math.abs(a[0] - b[0]) - a[2] - b[2], Math.abs(a[1] - b[1]) - a[3] - b[3]));

  const quad = new Float32Array(20);
  // `behind` holds the boxes of the pictures drawn so far, which are further away.
  function drawCard(at, card, slot, streak, resting, behind) {
    const { x, y } = slot;
    const tall = card.framed ? Math.min(card.ratio > 1 ? 1.75 : 2.3, 3.6 / card.ratio) : .5;
    const wide = tall * card.ratio;
    const reach = Math.hypot(x, y) || 1;
    const [tiltX, tiltY] = card.framed ? [.62 * x / reach, .5 * y / reach] : [0, 0];
    const box = [x, y, wide / 2, tall / 2].map(length => length * LENS / slot.z);
    // Nothing passes behind the project's name while it is there to read, and no word is written over a picture.
    const [halfWidth, halfHeight, down] = name.map(px => px * 2 / height);
    let alpha = clamp((slot.z - .55) / 1.8, 0, 1) * clamp((DEPTH - slot.z) / 14, 0, 1) * (1 - resting * (1 - clear(box, [0, -down, halfWidth, halfHeight])));
    if (card.framed) behind.push(box);
    else for (const picture of behind) alpha *= clear(box, picture);
    if (alpha <= .004) return;
    gl.bindTexture(gl.TEXTURE_2D, card.texture);
    gl.uniform2f(at.size, wide, tall);
    gl.uniform1f(at.framed, card.framed ? 1 : 0);
    // At rest the pictures stay dim, so what is written over them reads first.
    gl.uniform1f(at.fog, 1 - shown * (1 - clamp((slot.z - 9) / 46, 0, .82)));
    // At speed a card smears back along its own path, as a photograph of it would.
    const ghosts = streak > .5 ? GHOSTS : 1;
    for (let ghost = ghosts - 1; ghost >= 0; ghost--) {
      const back = ghosts > 1 ? streak * ghost / (ghosts - 1) : 0;
      gl.uniform1f(at.alpha, ghosts > 1 ? alpha * (ghost ? .32 * (1 - ghost / ghosts) : .82) : alpha);
      let i = 0;
      for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const across = (u - .5) * wide, up = (v - .5) * tall;
        const z = Math.max(.12, slot.z + back - across * tiltX - up * tiltY);
        quad.set([x + across * Math.sqrt(1 - tiltX * tiltX), y + up * Math.sqrt(1 - tiltY * tiltY), z, u, v], i);
        i += 5;
      }
      gl.bufferData(gl.ARRAY_BUFFER, quad, gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }

  function draw() {
    if (signal.aborted || gl.isContextLost()) return;
    const fast = clamp((speed - CRUISE) / (JUMP - CRUISE), 0, 1.2), going = clamp((speed - DRIFT) / (CRUISE - DRIFT), 0, 1);
    const streak = Math.max(0, speed) * .02 + fast * fast * 11;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.BLEND);
    let at = uniforms(sky);
    gl.bindVertexArray(skyShape);
    gl.bindTexture(gl.TEXTURE_2D, cloud);
    gl.uniform3fv(at.base, paint.sky);
    gl.uniform3fv(at.near, paint.cloud);
    gl.uniform3fv(at.far, paint.blue);
    gl.uniform1f(at.travel, travel);
    gl.uniform1f(at.clouds, .22 + going * .12 + fast * .22);
    gl.uniform1f(at.glow, .3 + going * .45 + fast * .7);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // Light adds up, so where streaks cross they burn brighter.
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    at = uniforms(stars);
    gl.bindVertexArray(starShape);
    gl.uniform1f(at.travel, travel % DEPTH);
    gl.uniform1f(at.streak, streak);
    gl.uniform1f(at.pixel, 2 / canvas.height);
    gl.uniform1f(at.gain, .9 + fast * .2);
    gl.uniform4fv(at.inks, [paint.star, paint.star, paint.blue, paint.cyan].flatMap(ink => [...ink, 1]));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, STARS);

    // The cards go over them: a star in front of a picture would look like dust on it.
    at = uniforms(board);
    gl.bindVertexArray(cardShape);
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(at.line, ...paint.line, 1);
    gl.uniform3fv(at.base, paint.sky);
    const behind = [];
    for (const slot of [...passing].sort((a, b) => b.z - a.z)) {
      const card = cardAt(slot);
      if (card) drawCard(at, card, slot, Math.min(streak, 5), 1 - going, behind);
    }
    onFrame?.({ x: aim.x * height / 2, y: -aim.y * height / 2 });
  }

  function tick(now) {
    frame = 0;
    if (now - last < FRAME_MS * .9) {
      run();
      return;
    }
    // A window that was hidden picks up where it left, rather than leaping.
    step(Math.min(.05, (now - last) / 1000));
    last = now;
    draw();
    run();
  }
  let paused = false;
  function run() {
    if (frame || paused || signal.aborted) return;
    if (still()) { draw(); return; }
    last ||= performance.now();
    frame = requestAnimationFrame(tick);
  }
  function rest() {
    cancelAnimationFrame(frame);
    frame = last = 0;
  }

  const go = (...stages) => { plan = stages.map(([after, to, pace]) => ({ at: clock + after, target: to, rate: pace })); };
  const size = new ResizeObserver(resize);
  size.observe(host);
  signal.addEventListener('abort', () => size.disconnect(), { once: true });
  // The pointer steers a little: the place ahead leans towards it.
  host.parentElement.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    steer.x = (event.clientX - canvas.getBoundingClientRect().left - width / 2) / height * .22;
    steer.y = -(event.clientY - canvas.getBoundingClientRect().top - height / 2) / height * .16;
  }, { signal, passive: true });
  onReducedMotionChange(() => { rest(); run(); }, { signal });
  canvas.addEventListener('webglcontextlost', () => { rest(); canvas.remove(); }, { signal });
  const themed = new MutationObserver(() => {
    tokens();
    say();
    draw();
  });
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-fun-mode', 'style'] });
  signal.addEventListener('abort', () => themed.disconnect(), { once: true });
  resize();
  run();

  return {
    setReferences,
    /** Back to a slow drift, as before a trip or after one that failed. */
    drift() {
      go([0, DRIFT, 1.2]);
      [wantedShown, lift] = [.62, rise];
      run();
    },
    /** A breath back, then the jump, then the pace a build is waited out at. */
    launch() {
      go([0, -3.2, 5], [.5, JUMP, 2.6], [2.1, CRUISE, 1.5]);
      [wantedShown, lift] = [1, rise / 4];
      run();
    },
    /** The same trip joined part way, for a window opened during a build. */
    cruise() {
      go([0, CRUISE, 1.4]);
      [wantedShown, lift] = [1, rise / 4];
      run();
    },
    /** Something the build just read goes past next. */
    pass(kind, text) {
      wanted.push(wordCard({ kind, text }));
      const slot = passing.filter(each => each.kind === 'word' && !each.said && each.z > 20).sort((a, b) => a.z - b.z)[0];
      if (slot) dress(slot);
      surge = 1;
    },
    /** The last stretch. The page takes over once ARRIVE_MS have gone by. */
    arrive() {
      go([0, ARRIVE, 2.8]);
      wantedShown = .4;
      run();
    },
    pause() { paused = true; rest(); },
    resume() { paused = false; run(); },
    dispose() {
      rest();
      life.abort();
      canvas.remove();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
