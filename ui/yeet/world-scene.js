// What the scenes on living Homes share. world.js decides when a scene is up and
// tells it what has happened; this is the scene's own half: a run's own luck,
// which runs there is room for, the reader's mouse over the picture, and a
// send-off the scene plays itself with the word laid into the picture. A theme
// keeps its world, its lettering and how they move.
import { SCENES } from '../js/scene-poses.js';
import { OPEN_GROUND, openGpu } from './world.js';

// A steady number from 0 to 1 for a run and a purpose, so a run looks the same
// every time Home opens.
export function lot(text, salt = 0) {
  let hash = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

// The runs a picture has room for, the oldest first: every one that waits for its
// reader, then the newest.
export function pickRuns(runs, most = 100) {
  const byAge = [...runs].sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0));
  const picked = new Set([...byAge].sort((a, b) => (a.state === 'waiting') - (b.state === 'waiting')).slice(-most));
  return byAge.filter(run => picked.has(run));
}

// --- The reader's mouse --------------------------------------------------

// A press that moves no further than this has stayed where it was.
const STILL_PX = 6;
// A mouse that has been still for this long is resting.
const REST_MS = 200;

// Tells `world` where the mouse is with point({x, y}), as fractions of the
// picture, and point(null) once it has left. `world.over` is then the run it is on,
// and its row in the run list lights up: nothing is written over a picture. The
// list scrolls to that row once the mouse rests there. clickRun(run) handles a
// click on a run, opening it by default. Open ground gets press({x, y}).
// `runs()` is what followRuns() answered with.
// Home has the class `inside` while the mouse is on the picture and `onRun` while it
// is on a run.
// A theme that draws the pointer itself passes it as `pointer`: its element
// `cursor`, whose data-state is hidden, near, contact or pressed, draw(x, y, now)
// in pixels, ripple(x, y) and reset().
export function followMouse(canvas, world, runs, { inside, onRun, pointer, clickRun = run => runs()?.open(run) }) {
  const view = canvas.closest('#new-view'), life = new AbortController(), { signal } = life;
  // `begun` is the run the last press began on, and where on the page that was.
  let at = null, held = false, box = null, begun = null, row = null, rest = 0;
  if (pointer) canvas.parentElement.append(pointer.cursor);
  const isOpen = event => event.isPrimary && event.pointerType === 'mouse' && event.target.matches(OPEN_GROUND);
  function move(event) {
    if (!at) view.classList.add(inside);
    box = canvas.getBoundingClientRect();
    at = { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
    world.point(at);
    // Only a move starts this, so runs that drift under a mouse left alone scroll nothing.
    clearTimeout(rest);
    rest = setTimeout(() => { if (world.over) runs()?.show(world.over); }, REST_MS);
  }
  // The list puts new rows in place of the old ones whenever it changes.
  function light(id) {
    if (row && !(row.isConnected && row.dataset.id === id)) {
      row.removeAttribute('data-pointed');
      row = null;
    }
    row ??= id ? document.querySelector(`#list .run[data-id="${CSS.escape(id)}"]`) : null;
    row?.toggleAttribute('data-pointed', true);
  }
  function leave() {
    if (!at) return;
    at = null;
    held = false;
    clearTimeout(rest);
    world.point(null);
    light(null);
    view.classList.remove(inside);
    if (onRun) view.classList.remove(onRun);
    if (!pointer) return;
    pointer.reset();
    pointer.cursor.dataset.state = 'hidden';
  }
  view.addEventListener('pointermove', event => {
    if (isOpen(event)) move(event);
    else leave();
  }, { passive: true, signal });
  view.addEventListener('pointerleave', leave, { signal });
  window.addEventListener('blur', leave, { signal });
  view.addEventListener('pointerdown', event => {
    begun = null;
    if (event.button || !isOpen(event)) return;
    move(event);
    held = true;
    if (world.over) {
      begun = { run: world.over, x: event.clientX, y: event.clientY };
      return;
    }
    pointer?.ripple(at.x * box.width, at.y * box.height);
    world.press(at);
  }, { signal });
  document.addEventListener('pointerup', () => { held = false; }, { passive: true, signal });
  // A press on a run must not take the prompt's focus on its way.
  view.addEventListener('mousedown', event => { if (begun) event.preventDefault(); }, { signal });
  // By the time the button is up the run can have moved on, or the mouse can have
  // been dragged off it. Text dragged from the prompt and let go over a run ends in
  // a click here too, and opens nothing.
  view.addEventListener('click', event => {
    if (!begun || !event.target.matches(OPEN_GROUND)) return;
    const { run, x, y } = begun;
    if (Math.hypot(event.clientX - x, event.clientY - y) < STILL_PX || world.over?.id === run.id) clickRun(run);
  }, { signal });
  return {
    // Once a frame, after the world has said what the mouse is over.
    draw(now) {
      if (!at) return;
      light(world.over?.id);
      if (onRun) view.classList.toggle(onRun, !!world.over);
      if (!pointer) return;
      pointer.cursor.dataset.state = held ? 'pressed' : world.over ? 'contact' : 'near';
      pointer.draw(at.x * box.width, at.y * box.height, now);
    },
    stop() {
      leave();
      life.abort();
      pointer?.cursor.remove();
    },
  };
}

// --- Send-offs -----------------------------------------------------------

// The send-offs a scene plays itself, for a theme's scene module. `grow(gpu)`
// builds the scene as createWorld() has it built, and it also answers to
// cast(kind, title), which sets it up, and play(time, dt). `lettering` is for
// letterWord() below. A page without WebGPU gets Orc's own cast in the theme's
// colours.
export function worldSendOffs(grow, lettering) {
  if (globalThis.document && !globalThis.navigator?.gpu) return {};
  const play = kind => (container, title, word) => playSendOff({ grow, lettering, kind, container, title, word });
  return { yeet: play('yeet'), pr: play('pr') };
}

function playSendOff({ grow, lettering, kind, container, title, word }) {
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  // Under the page, so its torn halves part over the scene and the ball they make
  // is seen being caught.
  canvas.style.zIndex = '1';
  container.append(canvas);
  let gpu = null, scene = null, letters = null, last = 0, over = false;
  async function start() {
    gpu = await openGpu(canvas);
    if (!gpu) throw new Error('No graphics chip for the send-off');
    gpu.device.lost.then(() => { over = true; });
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    if (!over) scene = await grow({ ...gpu, layer: document.createElement('div') });
    if (over) return dispose();
    scene.resize(Math.round(container.clientWidth * scale), Math.round(container.clientHeight * scale));
    scene.cast(kind, title);
    // Orc says what is happening ("Merging"), or a preview how it ends.
    if (word) letters = await letterWord({ ...gpu, word, kind, scale }, lettering);
    // The scene settles before the page moves.
    while (!over && !(await scene.warm()));
  }
  function dispose() {
    over = true;
    scene?.destroy();
    gpu?.device.destroy();
    gpu = scene = letters = null;
  }
  return {
    canvas, masksPage: true, ready: start(), dispose,
    render(time) {
      if (over || !scene) return;
      scene.play(time, Math.min(.1, Math.max(.001, time - last)));
      letters?.draw(gpu.context.getCurrentTexture().createView(), time);
      last = time;
    },
  };
}

const CARDS = /* wgsl */`
struct Card { place: vec4f, turn: vec4f, piece: vec4f }
@group(0) @binding(0) var<storage, read> cards: array<Card>;
@group(0) @binding(1) var sheet: texture_2d<f32>;
@group(0) @binding(2) var soft: sampler;
struct Seen { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) strength: f32 }
@vertex fn cardVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Seen {
  let card = cards[i + 1u]; let size = cards[0].place.xy;
  let corner = vec2f(f32(v & 1u), f32(v >> 1u)); let p = (corner * 2. - vec2f(1.)) * card.place.zw;
  let at = card.place.xy + vec2f(p.x * card.turn.x - p.y * card.turn.y, p.x * card.turn.y + p.y * card.turn.x);
  return Seen(vec4f(at.x / size.x * 2. - 1., 1. - at.y / size.y * 2., 0., 1.), card.piece.xy + corner * card.piece.zw, card.turn.z);
}
@fragment fn cardFragment(seen: Seen) -> @location(0) vec4f { return textureSampleLevel(sheet, soft, seen.uv, 0.) * seen.strength; }`;
// How far one row of letters goes before the next begins.
const SHEET_PX = 4096;
// How long before the word lands its first letter can set out, and when the last
// one has gone.
const EARLY_S = .5, GONE_S = 4.8;

// Paints every letter once at the size it lands, and says where in the word it
// belongs: {x, y} is the middle of its card, from the middle of the word.
function paintLetters(word, size, most, { font, tracking = 0, leading, room, tall, foot, paint }) {
  const sheet = document.createElement('canvas');
  let ink = sheet.getContext('2d'), px = size;
  const wide = text => ink.measureText(text).width + text.length * tracking * px, widest = lines => Math.max(...lines.map(wide));
  ink.font = font(px);
  let lines = [word];
  const words = word.split(' ');
  if (wide(word) > most && words.length > 1) {
    [lines] = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]).sort((a, b) => widest(a) - widest(b));
  }
  px = size * Math.min(1, most / widest(lines));
  ink.font = font(px);
  const pad = Math.ceil(px * room), h = Math.ceil(px * tall) + pad * 2, cards = [];
  let left = 0, top = 0, across = 0;
  lines.forEach((line, row) => {
    const start = -wide(line) / 2, y = (row - (lines.length - 1) / 2) * px * leading;
    [...line].forEach((letter, i) => {
      if (letter === ' ') return;
      const own = ink.measureText(letter).width, w = Math.ceil(own) + pad * 2;
      const x = start + wide(line.slice(0, i + 1)) - tracking * px - own;
      if (left + w > SHEET_PX) {
        left = 0;
        top += h;
      }
      cards.push({ letter, u: left, v: top, w, h, x: x + w / 2 - pad, y });
      left += w;
      across = Math.max(across, left);
    });
  });
  // A canvas that changes size forgets how it was set up.
  Object.assign(sheet, { width: across, height: top + h });
  ink = sheet.getContext('2d');
  Object.assign(ink, { font: font(px), lineJoin: 'round', textBaseline: 'alphabetic' });
  for (const { letter, u, v } of cards) paint(ink, letter, u + pad, v + pad + px * foot, px);
  return { sheet, cards, px };
}

// The word of a send-off, laid into the picture itself. Every letter is a card of
// its own, so the word can be thrown, dropped or let go in pieces. `lettering` is
// the theme's:
//   font(px)     the CSS font, which comes with the theme. A page that has not got
//                it yet gives it 0.9 s, then takes the next in its list
//   capitals     whether the word is in them
//   tracking     what is between letters and, as `leading`, from line to line;
//                `room` round a letter for its edge or its glow; how `tall` a card
//                is and where on it the `foot` of a letter is. All in letter sizes
//   lean         {yeet, pr}, how far the word leans, in radians
//   paint(ink, letter, x, y, px)
//                draws one letter with its foot at x, y
//   pose({kind, i, count, x, y, across, out, turn, px, width, height, t, after})
//                where letter `i` is at `t`, `after` seconds from when the word
//                lands. {x, y, turn} is its place in the word, `across` how far
//                that is from the middle and `out` the same from 0 to 1. Answers
//                {x, y, turn, wide, tall, strength}, the last three as fractions
export async function letterWord({ device, format, canvas: { width, height }, word, kind, scale }, lettering) {
  const said = lettering.capitals ? word.toUpperCase() : word, { lands } = SCENES[kind];
  await Promise.race([document.fonts?.load(lettering.font(100), said).catch(() => {}), new Promise(done => { setTimeout(done, 900); })]);
  const { sheet, cards, px } = paintLetters(said, Math.min(156 * scale, Math.max(52 * scale, width * .114)), width * .9, lettering);
  const texture = device.createTexture({ size: [sheet.width, sheet.height], format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
  device.queue.copyExternalImageToTexture({ source: await createImageBitmap(sheet) }, { texture, premultipliedAlpha: true }, [sheet.width, sheet.height]);
  const data = new Float32Array((cards.length + 1) * 12), module = device.createShaderModule({ code: CARDS });
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const pipeline = device.createRenderPipeline({ layout: 'auto', vertex: { module, entryPoint: 'cardVertex' },
    fragment: { module, entryPoint: 'cardFragment', targets: [{ format, blend: { color: over, alpha: over } }] }, primitive: { topology: 'triangle-strip' } });
  const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } },
    { binding: 1, resource: texture.createView() }, { binding: 2, resource: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }) }] });
  data.set([width, height], 0);

  const lean = lettering.lean?.[kind] ?? 0, cos = Math.cos(lean), sin = Math.sin(lean), furthest = Math.max(1, ...cards.map(({ x }) => Math.abs(x)));
  for (const card of cards) Object.assign(card, { dx: card.x * cos - card.y * sin, dy: card.x * sin + card.y * cos });
  // A word in two lines, or one that leans, comes down until its highest letter is
  // clear of the edge.
  const middle = Math.max(height * .09, 16 * scale - Math.min(...cards.map(({ dy }) => dy))) + px * .5;
  return {
    draw(view, t) {
      if (t < lands - EARLY_S || t > GONE_S) return;
      cards.forEach((card, i) => {
        const { x, y, turn, wide, tall, strength } = lettering.pose({ kind, i, count: cards.length, x: width / 2 + card.dx, y: middle + card.dy,
          across: card.x, out: Math.abs(card.x) / furthest, turn: lean, px, width, height, t, after: t - lands });
        data.set([x, y, card.w / 2 * wide, card.h / 2 * tall, Math.cos(turn), Math.sin(turn), strength, 0,
          card.u / sheet.width, card.v / sheet.height, card.w / sheet.width, card.h / sheet.height], (i + 1) * 12);
      });
      device.queue.writeBuffer(buffer, 0, data);
      const encoder = device.createCommandEncoder(), pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(4, cards.length);
      pass.end();
      device.queue.submit([encoder.finish()]);
    },
  };
}
