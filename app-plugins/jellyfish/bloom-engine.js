// Draws the Bloom on the graphics chip: the water and its sun, a fluid the
// jellies and the pointer stir, painted tissue on swimming bells, simulated
// tentacles, plankton, and a lens. bloom-world.js decides what is where.
import {
  STRANDS, NODES, SPLATS, RINGS, waterShader, tissueShader, strandShader, ribbonShader, spriteShader, moteShader, fluidShader, lensShader,
} from './bloom-shaders.wgsl.js';

export const JELLIES = 116, CROWD = 220, STARS = 24, LAMPS = 40, MOTES = 2600;
const FLOATS = 28, HDR = 'rgba16float', CELL = 7, BLOOM = 5;
// The paintings share a 900 by 506.25 frame. Each bell's rim is measured in it.
const FRAME = { wide: 900, tall: 506.25 };
export const KINDS = [
  { file: 'sea-nettle', x: 641, y: 201, radius: 159, height: .73, angle: .32, period: 4.3, disc: 0, cover: 1, strands: 20, reach: 3.1 },
  {
    file: 'moon-jelly', x: 617, y: 220, radius: 201, height: .74, angle: .02, period: 3.7, disc: 1, cover: .4, strands: 24, reach: .34,
  },
  { file: 'lions-mane', x: 679, y: 179, radius: 209, height: .59, angle: .1, period: 5.4, disc: 0, cover: 1, strands: 24, reach: 3.5 },
  {
    file: 'crown-jelly', x: 651, y: 155, radius: 169, height: .51, angle: -.45, period: 3.8, disc: 1, cover: 1, strands: 22, reach: .74,
  },
];

// The visible half of a bell, running on down into the fluted arms, with the
// painting projected on it once, at rest.
function tissue({ x, y, radius, height, angle, disc }, columns, rows) {
  const data = [], index = [], c = Math.cos(angle), s = Math.sin(angle);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const u = (i / columns) * 2 - 1, v = 1 - (j / rows) * 2;
      let across, along, z;
      if (disc) {
        across = u * 1.36;
        along = v * 1.36;
        const r2 = across ** 2 + along ** 2;
        z = .52 * Math.max(0, 1 - r2) ** .68;
        // The long tentacle and the fringe run on past the rim.
        if (height < .6 && v < 0) along = v * 2.2;
      } else {
        along = v > .5 ? (v - .5) * 2.2 : (v - .5) * 2.6;
        const trail = Math.max(0, -along) * height;
        across = u * (1.12 + trail * .64) - trail * .56;
        const folds = Math.sin(across * 17 + trail * 3) * .09 + .08 * Math.cos(across * 9 - trail * 4);
        z = .81 * Math.max(0, 1 - across ** 2 - along ** 2) ** .68 + folds * Math.min(1, trail * 3);
      }
      const up = along * height;
      data.push(across, up, z, (x + radius * (across * c + up * s)) / FRAME.wide, (y + radius * (across * s - up * c)) / FRAME.tall);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i, b = a + columns + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { data, index };
}

async function picture(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error('no picture at ' + url);
  return createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

export async function createEngine({ canvas, device, context, format, watch }, base) {
  const buffer = (size, usage) => device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
  const pictures = await Promise.all([
    ...KINDS.map(({ file }) => picture(new URL(file + '.webp', base))), picture(new URL('ceiling.webp', base)),
  ]);
  const ceilingArt = pictures.pop(), [{ width, height }] = pictures;

  // --- Textures ---
  const levels = 6;
  const art = device.createTexture({
    size: [width, height, KINDS.length], mipLevelCount: levels, format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  pictures.forEach((source, layer) =>
    device.queue.copyExternalImageToTexture({ source }, { texture: art, origin: [0, 0, layer], premultipliedAlpha: false }, [
      width, height,
    ]),
  );
  const ceiling = device.createTexture({
    size: [ceilingArt.width, ceilingArt.height], format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  device.queue.copyExternalImageToTexture({ source: ceilingArt }, { texture: ceiling }, [ceilingArt.width, ceilingArt.height]);
  for (const each of [...pictures, ceilingArt]) each.close();
  const smooth = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 });
  const plain = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
  const turning = device.createSampler({
    magFilter: 'linear', minFilter: 'linear', addressModeU: 'mirror-repeat', addressModeV: 'clamp-to-edge',
  });

  // Smaller copies of the paintings, weighed by cover so no dark water creeps in at the edges.
  {
    const module = device.createShaderModule({
      code: /* wgsl */ `
      @group(0) @binding(0) var source: texture_2d<f32>;
      @vertex fn v(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * vec2f(2, -2) + vec2f(-1, 1), 0, 1); }
      @fragment fn f(@builtin(position) at: vec4f) -> @location(0) vec4f {
        let p = vec2i(at.xy) * 2; let most = vec2i(textureDimensions(source)) - 1; var sum = vec4f(0);
        for (var i = 0; i < 4; i++) { let c = textureLoad(source, min(p + vec2i(i & 1, i >> 1), most), 0); sum += vec4f(c.rgb * c.a, c.a); }
        return vec4f(sum.rgb / max(sum.a, .001), sum.a / 4.);
      }`,
    });
    const pipeline = device.createRenderPipeline({
      layout: 'auto', vertex: { module }, fragment: { module, targets: [{ format: 'rgba8unorm' }] },
    });
    const encoder = device.createCommandEncoder();
    for (let layer = 0; layer < KINDS.length; layer++) {
      for (let level = 1; level < levels; level++) {
        const view = at =>
          art.createView({ dimension: '2d', baseArrayLayer: layer, arrayLayerCount: 1, baseMipLevel: at, mipLevelCount: 1 });
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view: view(level), loadOp: 'clear', storeOp: 'store' }] });
        pass.setPipeline(pipeline);
        pass.setBindGroup(
          0, device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(level - 1) }] }),
        );
        pass.draw(3);
        pass.end();
      }
    }
    device.queue.submit([encoder.finish()]);
  }

  // --- Buffers ---
  const seaSize = 16 * (2 + 2 + RINGS + 1 + SPLATS * 2) + 16;
  const seaBuffer = buffer(seaSize, GPUBufferUsage.UNIFORM), sea = new Float32Array(seaSize / 4);
  // The runs' own jellies first, each with tentacles, then the crowd, which is drawn a kind at a time.
  const jellyBuffer = buffer((JELLIES + CROWD) * FLOATS * 4, GPUBufferUsage.STORAGE),
    jellies = new Float32Array((JELLIES + CROWD) * FLOATS);
  const nodeBuffer = buffer(JELLIES * STRANDS * NODES * 16, GPUBufferUsage.STORAGE);
  const lampBuffer = buffer(LAMPS * 32, GPUBufferUsage.STORAGE), lamps = new Float32Array(LAMPS * 8);
  const starBuffer = buffer(STARS * 32, GPUBufferUsage.STORAGE), stars = new Float32Array(STARS * 8);
  const moteBuffer = buffer(MOTES * 32, GPUBufferUsage.STORAGE);
  let scattered = false;
  function scatter(w, h) {
    const motes = new Float32Array(MOTES * 8);
    for (let i = 0; i < MOTES; i++) motes.set([Math.random() * w, Math.random() * h, Math.random() ** .55, Math.random()], i * 8);
    device.queue.writeBuffer(moteBuffer, 0, motes);
    scattered = true;
  }
  // Three sizes of each bell: the near ones bend smoothly, the far ones are cheap.
  const parts = [],
    meshes = KINDS.map(kind =>
      [
        [56, kind.disc ? 44 : 64],
        [20, 22],
        [8, 12],
      ].map(([columns, rows]) => {
        const made = tissue(kind, columns, rows);
        parts.push(made);
        return made;
      }),
    );
  const vertices = [], indices = [];
  for (const part of parts) {
    part.base = vertices.length / 5;
    part.first = indices.length;
    part.count = part.index.length;
    for (const value of part.data) vertices.push(value);
    for (const value of part.index) indices.push(value);
  }
  const vertexBuffer = buffer(vertices.length * 4, GPUBufferUsage.VERTEX), indexBuffer = buffer(indices.length * 4, GPUBufferUsage.INDEX);
  device.queue.writeBuffer(vertexBuffer, 0, new Float32Array(vertices));
  device.queue.writeBuffer(indexBuffer, 0, new Uint32Array(indices));

  // --- Pipelines ---
  const module = code => device.createShaderModule({ code });
  const over = {
    color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
  };
  const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const draw = (code, vertex, fragment, { blend, target = HDR, buffers, primitive } = {}) =>
    device.createRenderPipelineAsync({
      layout: 'auto', vertex: { module: code, entryPoint: vertex, buffers }, primitive,
      fragment: { module: code, entryPoint: fragment, targets: [{ format: target, blend }] },
    });
  const run = (code, entryPoint) => device.createComputePipelineAsync({ layout: 'auto', compute: { module: code, entryPoint } });
  const [waterCode, tissueCode, strandCode, ribbonCode, spriteCode, moteCode, fluidCode, lensCode] = [
    waterShader, tissueShader, strandShader, ribbonShader, spriteShader, moteShader, fluidShader, lensShader,
  ].map(module);
  const tissueLayout = [
    {
      arrayStride: 20,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x3' },
        { shaderLocation: 1, offset: 12, format: 'float32x2' },
      ],
    },
  ];
  const [water, body, strands, ribbon, lamp, star, mote, drift, stir, squeeze, relax, flow, bright, down, up, finish] = await Promise.all([
    draw(waterCode, 'fullVertex', 'waterFragment'),
    draw(tissueCode, 'tissueVertex', 'tissueFragment', { blend: over, buffers: tissueLayout }), run(strandCode, 'strands'),
    draw(ribbonCode, 'ribbonVertex', 'ribbonFragment', { blend: over, primitive: { topology: 'triangle-strip' } }),
    draw(spriteCode, 'lampVertex', 'lampFragment', { blend: over }),
    draw(spriteCode, 'starVertex', 'starFragment', { blend: over }), draw(spriteCode, 'moteVertex', 'moteFragment', { blend: over }),
    run(moteCode, 'drift'), run(fluidCode, 'stir'), run(fluidCode, 'squeeze'), run(fluidCode, 'relax'), run(fluidCode, 'flow'),
    draw(lensCode, 'fullVertex', 'bright'), draw(lensCode, 'fullVertex', 'down'), draw(lensCode, 'fullVertex', 'up', { blend: add }),
    draw(lensCode, 'fullVertex', 'finish', { target: format }),
  ]);
  const group = (pipeline, resources) =>
    device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: Object.entries(resources).map(([binding, resource]) => ({
        binding: Number(binding), resource: resource instanceof GPUBuffer ? { buffer: resource } : resource,
      })),
    });

  // --- What depends on the size ---
  let fluid = null, target = null, chain = [], size = { w: 0, h: 0 };
  const texture = (w, h, format, usage) =>
    device.createTexture({ size: [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))], format, usage });
  function pour(w, h) {
    for (const old of fluid?.all || []) old.destroy();
    const make = () => texture(w / CELL, h / CELL, HDR, GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING);
    const speed = [make(), make()], press = [make(), make()], view = each => each.createView();
    const [a, b] = speed.map(view), [p, q] = press.map(view);
    const step = (pipeline, now, pressure, next) => {
      const layout = {};
      if (pipeline === stir) Object.assign(layout, { 0: seaBuffer, 1: now, 3: next, 4: plain });
      else if (pipeline === relax) Object.assign(layout, { 2: pressure, 3: next });
      else Object.assign(layout, { 1: now, 2: pressure, 3: next });
      return [pipeline, group(pipeline, layout)];
    };
    // a → stir → b; its pressure in p and q; b → flow → a. So `a` always holds the water as drawn.
    const steps = [step(stir, a, null, b), step(squeeze, b, p, q)];
    const toP = step(relax, null, q, p), toQ = step(relax, null, p, q);
    for (let i = 0; i < 6; i++) steps.push(toP, toQ);
    steps.push(step(flow, b, q, a));
    fluid = { all: [...speed, ...press], steps, cells: [Math.ceil(speed[0].width / 8), Math.ceil(speed[0].height / 8)], now: a };
    fluid.groups = {
      water: group(water, { 0: seaBuffer, 1: plain, 2: a, 3: ceiling.createView(), 4: turning }),
      body: group(body, { 0: seaBuffer, 1: jellyBuffer, 2: smooth, 3: a, 4: art.createView({ dimension: '2d-array' }) }),
      strands: group(strands, { 0: seaBuffer, 1: jellyBuffer, 2: nodeBuffer, 3: a, 4: plain }),
      mote: group(mote, { 0: seaBuffer, 2: moteBuffer }),
      drift: group(drift, { 0: seaBuffer, 1: moteBuffer, 2: a, 3: plain }),
      ribbon: group(ribbon, { 0: seaBuffer, 1: jellyBuffer, 2: nodeBuffer }), lamp: group(lamp, { 0: seaBuffer, 1: lampBuffer }),
      star: group(star, { 0: seaBuffer, 1: starBuffer }),
    };
  }
  function resize(w, h) {
    const wide = canvas.clientWidth || w, tall = canvas.clientHeight || h;
    if (target && w === canvas.width && h === canvas.height && wide === size.w && tall === size.h) return;
    canvas.width = w;
    canvas.height = h;
    for (const old of [target, ...chain.map(({ texture }) => texture)]) old?.destroy();
    const usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    target = texture(w, h, HDR, usage);
    chain = [];
    for (let i = 1; i <= BLOOM; i++) chain.push({ texture: texture(w / 2 ** i, h / 2 ** i, HDR, usage) });
    for (const level of chain) level.view = level.texture.createView();
    target.view = target.createView();
    const lens = (pipeline, source) =>
      group(pipeline, {
        ...(pipeline === bright || pipeline === finish ? { 0: seaBuffer } : {}), 1: plain, 2: source,
        ...(pipeline === finish ? { 3: chain[0].view } : {}),
      });
    chain.forEach((level, i) => {
      level.fill = lens(i ? down : bright, i ? chain[i - 1].view : target.view);
      level.lift = i + 1 < chain.length ? lens(up, chain[i + 1].view) : null;
    });
    target.show = lens(finish, target.view);
    if (!fluid || Math.abs(size.w - wide) > 1 || Math.abs(size.h - tall) > 1) pour(wide, tall);
    size = { w: wide, h: tall };
    if (!scattered) scatter(wide, tall);
  }

  return {
    size: () => size, resize, sea, jellies, lamps, stars, FLOATS,
    // The first slots hold the live jellies, from the farthest to the nearest.
    // `deep` and `young` are runs of the crowd's slots, each {kind, first, count}.
    render(list, { count, lampCount, starCount, deep, young, youngAfter, motes }) {
      if (!target) return;
      device.queue.writeBuffer(seaBuffer, 0, sea);
      if (count) device.queue.writeBuffer(jellyBuffer, 0, jellies, 0, count * FLOATS);
      if (lampCount) device.queue.writeBuffer(lampBuffer, 0, lamps, 0, lampCount * 8);
      if (starCount) device.queue.writeBuffer(starBuffer, 0, stars, 0, starCount * 8);
      const encoder = device.createCommandEncoder(), groups = fluid.groups;
      const work = encoder.beginComputePass({ ...watch.begin });
      for (const [pipeline, bound] of fluid.steps) {
        work.setPipeline(pipeline);
        work.setBindGroup(0, bound);
        work.dispatchWorkgroups(...fluid.cells);
      }
      if (list.length) {
        work.setPipeline(strands);
        work.setBindGroup(0, groups.strands);
        work.dispatchWorkgroups(list.length);
      }
      work.setPipeline(drift);
      work.setBindGroup(0, groups.drift);
      work.dispatchWorkgroups(Math.ceil(motes / 64));
      work.end();

      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: target.view, loadOp: 'clear', storeOp: 'store' }] });
      const use = (pipeline, bound) => {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, bound);
      };
      use(water, groups.water);
      pass.draw(3);
      use(mote, groups.mote);
      pass.draw(6, Math.round(motes * .7));
      pass.setVertexBuffer(0, vertexBuffer);
      pass.setIndexBuffer(indexBuffer, 'uint32');
      const shoal = groupsOf => {
        for (const { kind, first, count } of groupsOf) {
          if (!count) continue;
          const mesh = meshes[kind][2];
          use(body, groups.body);
          pass.drawIndexed(mesh.count, count, mesh.first, mesh.base, first);
        }
      };
      shoal(deep);
      if (lampCount) {
        use(lamp, groups.lamp);
        pass.draw(6, lampCount);
      }
      list.forEach(({ kind, radius, hairs }, slot) => {
        if (slot === youngAfter) shoal(young);
        if (hairs) {
          use(ribbon, groups.ribbon);
          pass.draw(NODES * 2, hairs, 0, slot * STRANDS);
        }
        const mesh = meshes[kind][radius > 34 ? 0 : 1];
        use(body, groups.body);
        pass.drawIndexed(mesh.count, 1, mesh.first, mesh.base, slot);
      });
      if (youngAfter >= list.length) shoal(young);
      if (starCount) {
        use(star, groups.star);
        pass.draw(6, starCount);
      }
      use(mote, groups.mote);
      pass.draw(6, motes - Math.round(motes * .7), 0, Math.round(motes * .7));
      pass.end();

      const lens = (view, pipeline, bound, load = 'clear', extra = {}) => {
        const to = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: load, storeOp: 'store' }], ...extra });
        to.setPipeline(pipeline);
        to.setBindGroup(0, bound);
        to.draw(3);
        to.end();
      };
      chain.forEach((level, i) => lens(level.view, i ? down : bright, level.fill));
      for (let i = chain.length - 2; i >= 0; i--) lens(chain[i].view, up, chain[i].lift, 'load');
      lens(context.getCurrentTexture().createView(), finish, target.show, 'clear', watch.end);
      watch.collect(encoder);
      device.queue.submit([encoder.finish()]);
      watch.read();
    },
  };
}
