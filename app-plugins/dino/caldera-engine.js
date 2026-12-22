// Draws Dino's living Home with WebGPU: the painting, the lava let into it, the
// light of that lava, and the stones, fires and sparks in front.
// caldera-world.js decides what happens there.
import { ACROSS, ASH, lamps, LEFT, light, paint, pieces, pour, SEGMENTS, spread, TALL, TOP, WIDE } from './caldera-paint.wgsl.js';
import { PARTS } from './caldera-streams.js';

// How many things there can be in one picture.
const PIECES = 2048, LAMPS = 64, DROPS = 384;
// The middle of the painting, and how far back the picture goes to show its sides.
export const MIDDLE = LEFT + ACROSS / 2, FURTHEST = ACROSS / WIDE;
const SOFT = 'rgba16float', WET = 'rg16float', GRAIN = 256;

const fetched = name => fetch(new URL(name + '.webp', import.meta.url)).then(answer => answer.blob())
  .then(blob => createImageBitmap(blob, { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }));

// Four kinds of noise that repeat: broad, broader, fine, and none alike.
function paintGrain() {
  const pixels = new Uint8Array(GRAIN * GRAIN * 4);
  let seed = 7;
  const random = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x6d2b79f5 | 0) >>> 0) / 2 ** 32;
  [[8, 5], [4, 5], [32, 3]].forEach(([base, octaves], channel) => {
    const sum = new Float32Array(GRAIN * GRAIN);
    for (let o = 0, cells = base, much = 1; o < octaves; o++, cells *= 2, much *= .5) {
      const values = Float32Array.from({ length: cells * cells }, random), across = GRAIN / cells;
      for (let i = 0; i < sum.length; i++) {
        const x = (i % GRAIN) / across, y = Math.floor(i / GRAIN) / across, x0 = Math.floor(x), y0 = Math.floor(y);
        const a = x - x0, b = y - y0, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), x1 = (x0 + 1) % cells, y1 = (y0 + 1) % cells;
        sum[i] += much * ((values[y0 * cells + x0] * (1 - u) + values[y0 * cells + x1] * u) * (1 - v)
          + (values[y1 * cells + x0] * (1 - u) + values[y1 * cells + x1] * u) * v);
      }
    }
    let low = Infinity, high = -Infinity;
    for (const value of sum) [low, high] = [Math.min(low, value), Math.max(high, value)];
    sum.forEach((value, i) => { pixels[i * 4 + channel] = (value - low) / (high - low) * 255; });
  });
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = random() * 255;
  return pixels;
}

export async function createEngine({ canvas, device, context, format, watch }, day) {
  const { queue } = device, T = GPUTextureUsage, VERTEX = GPUShaderStage.VERTEX, FRAGMENT = GPUShaderStage.FRAGMENT;
  const module = code => device.createShaderModule({ code });
  const texture = (width, height, kind, usage) => device.createTexture({ size: [width, height], format: kind, usage: usage | T.TEXTURE_BINDING });
  const store = size => device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });

  // --- The painted plates.
  const lay = (bitmap, to, from = [0, 0], at = [0, 0], size = [bitmap.width, bitmap.height]) =>
    queue.copyExternalImageToTexture({ source: bitmap, origin: from }, { texture: to, origin: at, premultipliedAlpha: true }, size);
  const PICTURE = T.COPY_DST | T.RENDER_ATTACHMENT;
  async function loaded(name) {
    const bitmap = await fetched(name), made = texture(bitmap.width, bitmap.height, 'rgba8unorm', PICTURE);
    lay(bitmap, made);
    bitmap.close();
    return made;
  }
  // The painting as it always was, with its sides beside it, and its ash.
  async function openPlates(day) {
    const mode = day ? '-day' : '';
    const [middle, sides, ash] = await Promise.all([fetched('caldera' + mode), fetched('caldera-wide' + mode), loaded('caldera-ash' + mode)]);
    const plate = texture(WIDE, TALL, 'rgba8unorm', PICTURE);
    lay(middle, plate, [0, 0], [LEFT, 0]);
    lay(sides, plate, [0, 0], [0, 0], [LEFT, TALL]);
    lay(sides, plate, [LEFT, 0], [LEFT + ACROSS, 0], [WIDE - LEFT - ACROSS, TALL]);
    middle.close();
    sides.close();
    return { plate, ash };
  }
  const mapBitmap = await fetched('caldera-map'), mapT = texture(mapBitmap.width, mapBitmap.height, 'rgba8unorm', PICTURE);
  lay(mapBitmap, mapT);
  // The page needs the small map too, to know what is under the pointer.
  const land = (() => {
    const wide = Math.ceil(WIDE / 4), tall = Math.ceil(TALL / 4), small = document.createElement('canvas');
    [small.width, small.height] = [wide, tall];
    const pen = small.getContext('2d', { willReadFrequently: true });
    pen.drawImage(mapBitmap, 0, TALL - TOP, wide, tall, 0, 0, wide, tall);
    return { wide, tall, data: pen.getImageData(0, 0, wide, tall).data };
  })();
  mapBitmap.close();
  const [flowsT, parts] = await Promise.all([loaded('caldera-flows'), fetched('caldera-parts')]);
  // The lava on that sheet repeats, so it needs a texture of its own.
  const partsT = texture(parts.width, parts.height, 'rgba8unorm', PICTURE), [[left, top, wide, tall]] = PARTS.lava, lavaT = texture(wide, tall, 'rgba8unorm', PICTURE);
  lay(parts, partsT);
  lay(parts, lavaT, [left, top], [0, 0], [wide, tall]);
  parts.close();
  let plates = await openPlates(day);
  const grainT = texture(GRAIN, GRAIN, 'rgba8unorm', T.COPY_DST);
  queue.writeTexture({ texture: grainT }, paintGrain(), { bytesPerRow: GRAIN * 4 }, [GRAIN, GRAIN]);

  // --- What each frame is told.
  const frame = new Float32Array(20), frameB = device.createBuffer({ size: frame.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const lists = { streams: [SEGMENTS, 4], pieces: [PIECES, 16], lamps: [LAMPS, 8], drops: [DROPS, 6] };
  for (const [name, [most, size]] of Object.entries(lists)) lists[name] = { data: new Float32Array(most * size), size, most, buffer: store(most * size * 4) };
  const poured = texture(Math.ceil(WIDE / 2), Math.ceil(TALL / 2), WET, T.RENDER_ATTACHMENT).createView();
  const glows = Array.from({ length: 6 }, (_, i) => texture(Math.ceil(WIDE / 4) >> i, Math.ceil(TALL / 4) >> i, SOFT, T.RENDER_ATTACHMENT).createView());
  // Stands in for a picture that is being drawn on.
  const none = texture(1, 1, SOFT, T.RENDER_ATTACHMENT).createView();

  // --- How it is drawn.
  const LINEAR = { magFilter: 'linear', minFilter: 'linear' }, AGAIN = { addressModeU: 'repeat', addressModeV: 'repeat' };
  const smoothly = device.createSampler(LINEAR), around = device.createSampler({ ...LINEAR, ...AGAIN });
  const uniform = { buffer: { type: 'uniform' } }, list = { buffer: { type: 'read-only-storage' } }, sampler = { sampler: {} }, pic = { texture: {} };
  const layout = (...kinds) => device.createBindGroupLayout({ entries: kinds.map((kind, binding) => ({ binding, visibility: VERTEX | FRAGMENT, ...kind })) });
  const bind = (to, ...items) => device.createBindGroup({ layout: to,
    entries: items.map((item, binding) => ({ binding, resource: item instanceof GPUBuffer ? { buffer: item } : item })) });
  const paintLayout = layout(uniform, sampler, sampler, pic, pic, pic, pic, list, pic, pic, pic, pic);
  const spreadLayout = layout(sampler, pic), listLayout = layout(list), pieceLayout = layout(uniform, sampler, sampler, pic, pic, pic, list, pic), bare = layout();
  const pipeline = (code, on, target, [vs, fs], { blend, strip } = {}) => device.createRenderPipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: [on] }),
    vertex: { module: code, entryPoint: vs }, fragment: { module: code, entryPoint: fs, targets: [{ format: target, blend }] },
    primitive: { topology: strip ? 'triangle-strip' : 'triangle-list' },
  });
  const both = how => ({ color: how, alpha: how });
  const over = both({ srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }), add = both({ srcFactor: 'one', dstFactor: 'one' });
  const paintCode = module(paint), pourCode = module(pour), spreadCode = module(spread);
  const [show, gather, halve, join, cool, wet, put, shine] = await Promise.all([
    pipeline(paintCode, paintLayout, format, ['cover', 'show']),
    pipeline(module(light), paintLayout, SOFT, ['cover', 'gather']),
    pipeline(spreadCode, spreadLayout, SOFT, ['cover', 'blur']),
    pipeline(spreadCode, spreadLayout, SOFT, ['cover', 'blur'], { blend: both({ srcFactor: 'constant', dstFactor: 'one' }) }),
    pipeline(pourCode, bare, WET, ['all', 'cool'], { blend: both({ srcFactor: 'zero', dstFactor: 'constant' }) }),
    pipeline(pourCode, listLayout, WET, ['fall', 'wet'], { blend: both({ operation: 'max', srcFactor: 'one', dstFactor: 'one' }), strip: true }),
    pipeline(module(pieces), pieceLayout, format, ['put', 'show'], { blend: over, strip: true }),
    pipeline(module(lamps), listLayout, SOFT, ['put', 'show'], { blend: add, strip: true }),
  ]);

  const painting = glow => bind(paintLayout, frameB, smoothly, around, plates.plate.createView(), flowsT.createView(), mapT.createView(), grainT.createView(),
    lists.streams.buffer, glow, plates.ash.createView(), poured, lavaT.createView());
  let full = painting(glows[0]), dim = painting(none);
  const downSets = glows.map(view => bind(spreadLayout, smoothly, view));
  const pieceSet = bind(pieceLayout, frameB, smoothly, around, partsT.createView(), glows[0], grainT.createView(), lists.pieces.buffer, mapT.createView());
  const lampSet = bind(listLayout, lists.lamps.buffer), dropSet = bind(listLayout, lists.drops.buffer), bareSet = bind(bare);

  let wetFor = 0;
  const engine = {
    // What the scene sets before each frame. `zoom` is 1 for the painting as
    // it always was and FURTHEST with both its sides; `grown` is how many
    // times its size the volcano is, and `ash` {newest, oldest, thick, under}
    // says how high the first and the last of it are.
    zoom: 1, shake: [0, 0], grown: 1, flash: 0, day, page: [0, 0, 0], sky: .34, ash: [0, 0, 0, 0],
    streams: lists.streams.data, count: { pieces: 0, lamps: 0, drops: 0 },
    // Adds something to a list for this frame. Past its end, it is left out.
    add(name, ...values) {
      const { data, size, most } = lists[name], at = engine.count[name];
      if (at >= most) return;
      data.set(values, at * size);
      engine.count[name] = at + 1;
    },
    clear() { engine.count = { pieces: 0, lamps: 0, drops: 0 }; },
    // Changes to the painting of the other light mode, once that is there.
    async wear(day) {
      const old = plates;
      plates = await openPlates(day);
      [full, dim] = [painting(glows[0]), painting(none)];
      for (const picture of Object.values(old)) picture.destroy();
      engine.day = day;
    },
    resize(width, height) {
      [canvas.width, canvas.height] = [width, height];
    },
    // Device pixels to a painting pixel, as the painted Home has it: as wide as
    // the view, and squeezed to 78% of it when that is short.
    get scale() {
      const { width, height } = canvas;
      return [width / ACROSS * engine.zoom, Math.min(width * 9 / 16, height * .78) / TALL * engine.zoom];
    },
    // From painting pixels to fractions of the view, and back.
    project([x, y]) {
      const [across, down] = engine.scale;
      return [.5 + (x - MIDDLE) * across / canvas.width, 1 - (TALL - y) * down / canvas.height];
    },
    unproject(x, y) {
      const [across, down] = engine.scale;
      return [MIDDLE + (x - .5) * canvas.width / across, TALL - (1 - y) * canvas.height / down];
    },
    // What is under a painting pixel: which way down is, and how much is air.
    ground(x, y) {
      const i = Math.floor(x / 4), j = Math.floor(y / 4);
      if (i < 0 || j < 0 || i >= land.wide || j >= land.tall) return null;
      const at = (j * land.wide + i) * 4;
      return { down: [land.data[at] / 127.5 - 1, land.data[at + 1] / 127.5 - 1], air: land.data[at + 2] / 255 };
    },
    render(time, dt) {
      const { count } = engine;
      if (count.drops) wetFor = 30;
      const isWet = wetFor > 0;
      wetFor -= dt;
      frame.set([canvas.width, canvas.height, ...engine.scale, MIDDLE + engine.shake[0], engine.shake[1], time, engine.day,
        ...engine.page, engine.sky, engine.grown, engine.flash, Number(isWet), 0, ...engine.ash]);
      queue.writeBuffer(frameB, 0, frame);
      queue.writeBuffer(lists.streams.buffer, 0, lists.streams.data);
      for (const name of Object.keys(count)) if (count[name]) queue.writeBuffer(lists[name].buffer, 0, lists[name].data, 0, count[name] * lists[name].size);

      const encoder = device.createCommandEncoder();
      const draw = (view, steps, { load = 'clear', ...more } = {}) => {
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: 'store', clearValue: [0, 0, 0, 1] }], ...more });
        for (const [how, set, vertices, instances = 1, blend] of steps) {
          if (!instances) continue;
          pass.setPipeline(how);
          if (blend) pass.setBlendConstant(blend);
          pass.setBindGroup(0, set);
          pass.draw(vertices, instances);
        }
        pass.end();
      };
      if (isWet) {
        const left = after => Math.exp(-dt / after);
        draw(poured, [[cool, bareSet, 3, 1, [left(2.6), left(6.5), 0, 1]], [wet, dropSet, 4, count.drops]], { load: 'load' });
      }
      draw(glows[0], [[gather, dim, 3]], watch.begin);
      for (let i = 1; i < glows.length; i++) draw(glows[i], [[halve, downSets[i - 1], 3]]);
      for (let i = glows.length - 1; i > 0; i--) draw(glows[i - 1], [[join, downSets[i], 3, 1, [.9, .9, .9, 1]], ...(i === 1 ? [[shine, lampSet, 4, count.lamps]] : [])], { load: 'load' });
      draw(context.getCurrentTexture().createView(), [[show, full, 3], [put, pieceSet, 4, count.pieces]], watch.end);
      watch.collect(encoder);
      queue.submit([encoder.finish()]);
      watch.read();
    },
  };
  return engine;
}

// Where a painted piece is on its sheet, as fractions of it.
export const cut = ([x, y, w, h]) => [x / PARTS.size[0], y / PARTS.size[1], (x + w) / PARTS.size[0], (y + h) / PARTS.size[1]];
