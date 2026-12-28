// The Bloom's shaders. Positions are CSS pixels of the view, x to the right and
// y down. Colours are the display's own, as the paintings are, so light is
// added to them the way jellyfish.rickbooth.me does it.

export const STRANDS = 24, NODES = 18, SPLATS = 24, RINGS = 4;

const sea = /* wgsl */`
struct Sea {
  size: vec2f, dpr: f32, time: f32,
  day: f32, dt: f32, growth: f32, splats: f32,
  pointer: vec4f,
  hand: vec4f,
  rings: array<vec4f, ${RINGS}>,
  bar: vec4f,
  splat: array<vec4f, ${SPLATS * 2}>,
}
// a: x, y, radius, angle       b: turn, tilt, pulse, beat
// c: depth, alpha, alarm, glow  d: vx, vy, spin, grown
// e: hue, flip, seed, sweep     f: kind, disc, height, cover
// g: strands, reach, dent, warm
struct Jelly { a: vec4f, b: vec4f, c: vec4f, d: vec4f, e: vec4f, f: vec4f, g: vec4f }
`;

const noise = /* wgsl */`
fn hash(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn soft(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2f(1, 0)), u.x), mix(hash(i + vec2f(0, 1)), hash(i + vec2f(1, 1)), u.x), u.y);
}
fn fbm(p: vec2f) -> f32 { return .55 * soft(p) + .28 * soft(p * 2.03 + 7.1) + .13 * soft(p * 4.01 + 3.7); }
`;

// Where a point of a bell at rest is now. The same for the painted tissue and
// for the roots of its tentacles, so the two never part.
const pose = /* wgsl */`
fn crest(front: f32, strength: f32) -> f32 { return exp(-front * front * .0014) * strength; }
fn swim(j: Jelly, rest: vec3f, time: f32) -> vec3f {
  var p = rest;
  let pulse = j.b.z; let beat = j.b.w;
  if (j.f.y > .5) {
    let edge = smoothstep(.16, 1., length(p.xy * vec2f(1., 1.32)));
    p = vec3f(p.xy * (1. - pulse * (.03 + .125 * edge)), p.z * (1. + pulse * .36));
    p.y += .014 * edge * sin(time * 2.2 + p.x * 9. + j.e.z * 9.) + (1. - edge) * pulse * .05;
  } else {
    let trail = max(0., -p.y);
    let rim = 1. - smoothstep(.02, .87, abs(p.y));
    let squeeze = pulse * (.045 + .125 * rim);
    p = vec3f(p.x * (1. - squeeze), p.y + pulse * (.12 * max(0., p.y) - .075 * rim), p.z * (1. - squeeze));
    // The stroke runs down the arms, the fine folds behind the thick ones.
    let lag = trail * 2.85 + p.z * 1.3; let stream = smoothstep(0., 1.45, trail);
    p.x += stream * (.105 * sin(beat - lag) + .042 * sin(time * 2.12 - lag * 1.4 + p.x * 4.));
    p.z += stream * .18 * cos(time * 1.23 - lag + p.x * 3.);
    p.y += stream * (.066 * cos(beat - lag + p.x) + .02 * sin(time * 2.2 - p.x * 8. - trail * 6.));
  }
  return p;
}
// Turned to face its way and laid on the view; z is towards the reader.
fn place(j: Jelly, p: vec3f) -> vec3f {
  let ct = cos(j.b.x); let st = sin(j.b.x); let cl = cos(j.b.y); let sl = sin(j.b.y);
  var q = vec3f(p.x * ct + p.z * st, p.y, p.z * ct - p.x * st);
  q = vec3f(q.x, q.y * cl - q.z * sl, q.y * sl + q.z * cl);
  q.x *= j.e.y;
  let ca = cos(j.a.w); let sa = sin(j.a.w);
  let r = j.a.z;
  return vec3f(j.a.xy + r * vec2f(q.x * ca + q.y * sa, q.x * sa - q.y * ca), q.z * r);
}
fn tissuePoint(j: Jelly, rest: vec3f) -> vec3f {
  var world = place(j, swim(j, rest, sea.time));
  let trail = select(max(0., -rest.y), max(0., -rest.y - .35) * .7, j.f.y > .5);
  let r = j.a.z;
  // Loose tissue trails behind the way the animal goes and gives to the water.
  let flow = textureSampleLevel(water, smp, clamp(world.xy / sea.size, vec2f(0), vec2f(1)), 0.).xy;
  let loose = smoothstep(.0, 1.7, trail);
  let give = r * select(.35, .8, j.g.x > 0.);
  world = vec3f(world.xy - clamp(j.d.xy * loose * .34, vec2f(-give), vec2f(give)) + clamp(flow * (.02 + loose * .20), vec2f(-r * .4), vec2f(r * .4)), world.z);
  if (j.g.z > .001) {
    let away = world.xy - sea.pointer.xy;
    let dent = exp(-dot(away, away) / (r * r * .30 + 90.)) * j.g.z;
    world = vec3f(world.xy + normalize(away + vec2f(.01)) * dent * r * .20, world.z);
  }
  for (var i = 0; i < ${RINGS}; i++) {
    let ring = sea.rings[i];
    if (ring.w <= .001) { continue; }
    let d = world.xy - ring.xy;
    world = vec3f(world.xy + d / max(1., length(d)) * crest(length(d) - ring.z, ring.w) * 9., world.z);
  }
  return world;
}
`;

const light = /* wgsl */`
fn lightCoords(uv: vec2f) -> vec2f { return vec2f((uv.x - .62) * min(1., sea.size.x / sea.size.y * .72) + .67, uv.y); }
// Bands of sun that fan out and soften with depth.
fn shafts(p: vec2f, time: f32) -> f32 {
  var x = (p.x - .68 + .32 * p.y) / (1. + p.y * .48);
  let sun = exp(-x * x * 11.);
  x += .014 * sin(x * 18. + time * .68) + .006 * sin(time * .93 - x * 31.);
  let wide = .5 + .5 * cos(x * 49. + time * .6 + 1.4 * sin(x * 27. - time * .44));
  let fine = .5 + .5 * cos(x * 152. - time * .65 + 1.8 * cos(x * 86. + time * .75));
  let glint = .5 + .5 * cos(x * 472. + time * .71 + 2. * sin(x * 241. - time * .4));
  let scatter = .5 + .5 * sin(x * 843. + 3. * glint - time * .72);
  return sun * (.23 + wide * wide * (.32 + fine * .57) + fine * fine * (.12 + glint * .27) + glint * scatter * (.19 + .25 * wide));
}
fn waterBase(uv: vec2f) -> vec3f {
  let y = uv.y;
  let night = mix(mix(vec3f(.016, .108, .196), vec3f(.005, .048, .106), smoothstep(0., .42, y)), vec3f(.002, .017, .046), smoothstep(.34, 1.05, y));
  let noon = mix(mix(vec3f(.40, .82, .90), vec3f(.07, .53, .80), smoothstep(-.02, .40, y)), vec3f(.012, .235, .55), smoothstep(.30, 1.08, y));
  let halo = (lightCoords(uv) - vec2f(.70, .30)) * vec2f(1.7, 1.);
  let near = exp(-dot(halo, halo) * 3.);
  return mix(night + vec3f(.006, .060, .108) * near, noon + vec3f(.09, .15, .12) * near, sea.day);
}
`;

const full = /* wgsl */`
struct Full { @builtin(position) at: vec4f, @location(0) uv: vec2f }
@vertex fn fullVertex(@builtin(vertex_index) i: u32) -> Full {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Full(vec4f(p * vec2f(2, -2) + vec2f(-1, 1), 0, 1), p);
}
`;

export const waterShader = sea + noise + light + full + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var water: texture_2d<f32>;
@group(0) @binding(3) var ceiling: texture_2d<f32>;
@group(0) @binding(4) var turning: sampler;
fn crest(front: f32, strength: f32) -> f32 { return exp(-front * front * .0014) * strength; }
@fragment fn waterFragment(v: Full) -> @location(0) vec4f {
  let time = sea.time; let day = sea.day; let uv = v.uv; let at = uv * sea.size;
  let flow = textureSampleLevel(water, smp, uv, 0.);
  var p = lightCoords(uv);
  var lifted = 0.;
  for (var i = 0; i < ${RINGS}; i++) {
    let ring = sea.rings[i];
    if (ring.w <= .001) { continue; }
    let away = at - ring.xy; let far = length(away); let wave = far - ring.z;
    p += away / max(1., far) * (.009 * crest(wave, ring.w) * sin(wave * .16));
    lifted += crest(wave, ring.w);
  }
  p += clamp(flow.xy * .00004, vec2f(-.02), vec2f(.02));
  var colour = waterBase(uv);
  let murk = fbm(vec2f(uv.x * sea.size.x / sea.size.y, uv.y) * 2.6 + vec2f(time * .012, -time * .006) + flow.xy * .0009);
  colour *= .86 + .28 * murk;
  let beams = shafts(p, time);
  let deep = exp(-p.y * mix(3.5, 1.7, day));
  colour += mix(vec3f(.105, .250, .360), vec3f(.20, .27, .24), day) * mix(beams, pow(beams, .8) * .9, day) * deep;
  colour += lifted * mix(vec3f(.032, .100, .150), vec3f(.10, .13, .12), day);

  // The broad swell bends the view through the surface. Shorter waves running
  // across it catch pieces of the sun on the opposite face of each crest.
  if (p.y < .48) {
    let q = vec2f(p.x + .073, .05 + p.y * 1.96);
    let a = dot(q, vec2f(21., 13.)) + time * .91;
    let b = dot(q, vec2f(-49., 28.)) + time * 1.19 + sin(a);
    let c = dot(q, vec2f(97., 56.)) - time * 1.75 + cos(b);
    let d = dot(q, vec2f(-201., 119.)) + time * 2.43 + 1.4 * sin(c);
    let slope = vec2f(sin(a) + .48 * cos(b) + .16 * sin(c), cos(a) + .46 * sin(b) + .17 * sin(c) + .07 * cos(d));
    let bend = slope * vec2f(.009, .016) * (1. - smoothstep(.26, .68, q.y));
    let sky = textureSampleLevel(ceiling, turning, q + bend, 0.).rgb;
    let back = textureSampleLevel(ceiling, turning, q - bend * .7, 0.).rgb;
    let glint = smoothstep(.52, .96, back.g) * smoothstep(.2, 1., cos(c + slope.x * 3. + .6 * sin(d)));
    let light = sky * (.92 + .10 * sin(b) + .07 * cos(c)) + back * glint * .55;
    let lit = mix(light * .81 + colour * .25, light * vec3f(.83, .68, .55) + colour * .57, day);
    colour = mix(lit, colour, smoothstep(.055, .48, p.y));
  }
  // Stirred plankton lights the water round it.
  if (flow.z > .001) {
    let grains = .50 + .55 * soft(at * .055 + flow.xy * .0035 + time * .35) + .45 * soft(at * .017 - time * .16);
    colour += flow.z * grains * mix(vec3f(.018, .245, .345), vec3f(.11, .17, .12), day);
  }
  let edge = (uv - .5) * vec2f(1.05, .92);
  colour *= 1. - dot(edge, edge) * mix(.62, .22, day);
  return vec4f(colour, 1.);
}
`;

export const tissueShader = sea + pose + light + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var<storage, read> jellies: array<Jelly>;
@group(0) @binding(2) var smp: sampler;
@group(0) @binding(3) var water: texture_2d<f32>;
@group(0) @binding(4) var art: texture_2d_array<f32>;
struct Tissue {
  @builtin(position) at: vec4f,
  @location(0) uv: vec2f, @location(1) world: vec3f, @location(2) rest: vec2f, @location(3) @interpolate(flat) id: u32,
}
@vertex fn tissueVertex(@location(0) rest: vec3f, @location(1) uv: vec2f, @builtin(instance_index) id: u32) -> Tissue {
  let j = jellies[id];
  let world = tissuePoint(j, rest);
  var out: Tissue;
  out.at = vec4f(world.x / sea.size.x * 2. - 1., 1. - world.y / sea.size.y * 2., 0., 1.);
  out.uv = uv; out.world = world; out.rest = vec2f(rest.x, rest.y / j.f.z); out.id = id;
  return out;
}
fn turned(c: vec3f, by: f32) -> vec3f {
  let k = vec3f(.57735); let co = cos(by);
  return c * co + cross(k, c) * sin(by) + k * dot(k, c) * (1. - co);
}
@fragment fn tissueFragment(v: Tissue) -> @location(0) vec4f {
  let j = jellies[v.id];
  let day = sea.day; let far = j.c.x;
  let paint = textureSampleBias(art, smp, v.uv, i32(j.f.x), far * 1.1 - .5);
  let normal = normalize(cross(dpdx(v.world), dpdy(v.world)) + vec3f(0, 0, 1e-5));
  if (paint.a < .004) { discard; }
  var ink = max(turned(paint.rgb, j.e.x), vec3f(0));
  // Thin paint was mixed for black water. Over bright water it is lit from behind.
  ink *= 1. + day * (1. - paint.a) * .85;
  let uv = v.world.xy / sea.size;
  let sun = shafts(lightCoords(uv) - vec2f(.00014, .00023) * v.world.z, sea.time) * exp(-uv.y * 1.3);
  let gloss = pow(max(0., dot(normal * sign(normal.z + 1e-6), normalize(vec3f(.3, -.72, 1.)))), 6.);
  var lit = ink * (.93 + sun * .30 + day * .16) + vec3f(.74, .9, 1.) * gloss * (.05 + sun * .16);
  // A light runs round the rim: soft and blue in a stroke, amber when its run needs someone.
  let disc = j.f.y > .5;
  let r = length(v.rest);
  let rim = select(exp(-pow((v.rest.y + .02) * 7.5, 2.)) * smoothstep(1.12, .9, abs(v.rest.x)), exp(-pow((r - .95) * 7., 2.)), disc);
  let round = select(acos(clamp(v.rest.x, -1., 1.)), atan2(v.rest.y, v.rest.x), disc);
  let sweep = pow(.5 + .5 * cos(round - j.e.w), 7.);
  let lobes = .72 + .28 * cos(round * 40.);
  let alarm = j.c.z;
  lit += vec3f(.16, .42, .62) * rim * (.10 * j.b.z + .55 * j.c.w) * lobes * (1. - alarm);
  lit += vec3f(1., .52, .16) * (rim * (.16 + .95 * sweep) * lobes + sweep * paint.a * .10) * alarm;
  lit *= 1. + .16 * j.c.w;
  // On its way up a finished one fills with the sun.
  lit = mix(lit, lit * .92 + vec3f(.24, .19, .12) * paint.a * (1. + .5 * gloss), j.g.w);
  // Distance is water: less of the animal, more of the sea in front of it.
  let veil = far * mix(.66, .74, day);
  lit = mix(lit, waterBase(uv) * mix(1.5, 1.08, day), veil);
  let alpha = paint.a * j.c.y * smoothstep(.30, .75, j.d.w);
  return vec4f(lit * alpha, alpha * mix(mix(j.f.w, max(j.f.w, .78), day), 1., far * .5));
}
`;

export const strandShader = sea + pose + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var<storage, read> jellies: array<Jelly>;
@group(0) @binding(2) var<storage, read_write> nodes: array<vec4f>;
@group(0) @binding(3) var water: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;
const TAU = 6.2831853;
fn root(j: Jelly, k: f32) -> vec3f {
  let a = (k + .5) / max(1., j.g.x) * TAU + j.e.z;
  if (j.f.y > .5) { return vec3f(cos(a) * .965, sin(a) * .965 * j.f.z, .0); }
  return vec3f(cos(a) * .88, .03 + .05 * sin(a), sin(a) * .61);
}
// How long a tentacle is, in bells. The crown jelly has one long one.
fn reach(j: Jelly, k: f32) -> f32 {
  let varied = .74 + .26 * sin(k * 7.3 + j.e.z * 5.) + .16 * cos(k * 13.1);
  if (j.f.x > 2.5) { return select(j.g.y * varied, 3.3, k < .5); }
  return j.g.y * varied;
}
// One group per visible jelly and one thread per strand. Build from the bell out
// each frame, so a length correction never becomes a kick in the next frame.
@compute @workgroup_size(${STRANDS}) fn strands(@builtin(global_invocation_id) g: vec3u) {
  let j = jellies[g.x / ${STRANDS}u]; let k = f32(g.x % ${STRANDS}u);
  if (k >= j.g.x) { return; }
  let rest = root(j, k);
  var p = tissuePoint(j, rest).xy;
  let step = reach(j, k) * j.a.z / ${NODES - 1}.;
  let base = g.x * ${NODES}u;

  // Long arms stream with the painting. The short fringe follows the rim of a disc.
  let fringe = j.f.y > .5 && !(j.f.x > 2.5 && k == 0.);
  let right = vec2f(cos(j.a.w), sin(j.a.w));
  let aft = vec2f(-right.y, right.x) - right * j.e.y * select(.5, 0., j.f.y > .5);
  let axis = normalize(select(aft, p - j.a.xy, fringe));
  let across = vec2f(axis.y, -axis.x);
  let spread = select(rest.x * j.e.y, 0., fringe);
  let phase = j.e.z * 11. + k * 2.39;
  let trailing = clamp(dot(j.d.xy, across) / j.a.z * .32, -.4, .4);
  var wash = 0.;
  for (var n = 0u; n < ${NODES}u; n++) {
    let along = f32(n) / ${NODES - 1}.;
    let flow = textureSampleLevel(water, smp, clamp(p / sea.size, vec2f(0), vec2f(1)), 0.).xy;
    wash = mix(wash, clamp(dot(flow, across) * .0016, -.25, .25), .3);
    let wave = .14 * sin(phase + sea.time * .56 - along * 7.) + .075 * sin(j.b.w - along * 5.);
    let bend = spread * (.16 - .6 * along) + wave + (wash - trailing) * along;
    let heading = normalize(axis + across * bend);
    nodes[base + n] = vec4f(p, -heading.y, heading.x);
    p += step * heading;
  }
}
`;

export const ribbonShader = sea + light + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var<storage, read> jellies: array<Jelly>;
@group(0) @binding(2) var<storage, read> nodes: array<vec4f>;
struct Ribbon {
  @builtin(position) at: vec4f,
  @location(0) side: f32, @location(1) along: f32, @location(2) wide: f32, @location(3) @interpolate(flat) id: vec2u, @location(4) world: vec2f,
}
// One triangle strip per strand, using the two sides of each node just once.
@vertex fn ribbonVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) strand: u32) -> Ribbon {
  let id = strand / ${STRANDS}u; let k = strand % ${STRANDS}u;
  let j = jellies[id];
  let node = nodes[strand * ${NODES}u + v / 2u];
  let side = select(-1., 1., v % 2u == 1u);
  let along = f32(v / 2u) / ${NODES - 1}.;
  let long = select(1., 1.5, j.f.x > 2.5 && k == 0u);
  let thick = clamp(j.a.z / 95., .34, 1.5) * long;
  let wide = thick * (1.10 * (1. - along * .74)) + .85;
  let world = node.xy + node.zw * side * wide;
  var out: Ribbon;
  out.at = vec4f(world.x / sea.size.x * 2. - 1., 1. - world.y / sea.size.y * 2., 0., 1.);
  out.side = side * wide; out.along = along; out.wide = wide; out.id = vec2u(id, k); out.world = world;
  return out;
}
@fragment fn ribbonFragment(v: Ribbon) -> @location(0) vec4f {
  let j = jellies[v.id.x]; let k = f32(v.id.y); let day = sea.day;
  let tint = .5 + .5 * sin(k * 6.9 + v.along * 4. + sea.time * .7);
  var ink = vec3f(.99, .58, .33);
  if (j.f.x > .5) { ink = mix(vec3f(.66, .80, 1.), vec3f(.90, .92, 1.), tint); }
  if (j.f.x > 1.5) { ink = mix(vec3f(.86, .26, .20), vec3f(.97, .66, .30), tint); }
  if (j.f.x > 2.5) { ink = mix(vec3f(.95, .30, .29), vec3f(.74, .82, 1.), tint * .75); }
  let bead = pow(max(0., cos(v.along * 11. - sea.time * .48 + k * 7. + j.e.z * 20.)), 90.);
  let round = 1. - smoothstep(max(0., v.wide - 1.35), v.wide, abs(v.side));
  let far = j.c.x; let alarm = j.c.z;
  ink = mix(ink, vec3f(1., .70, .34), alarm * .55);
  let fade = smoothstep(0., .05, v.along) * (1. - smoothstep(.55, 1., v.along) * .82);
  var alpha = round * fade * mix(.40, .62, day) * j.c.y * smoothstep(.45, 1., j.d.w) * (1. - far * .45);
  let uv = v.world / sea.size;
  ink = mix(ink * mix(1., .92, day), waterBase(uv) * 1.6, far * .55);
  let spark = mix(vec3f(.34, .66, .95), vec3f(1., .62, .26), alarm) * bead * (.85 + .9 * alarm + .8 * j.c.w) * round * j.c.y * smoothstep(.6, 1., j.d.w) * (1. - far * .7) * mix(1., .35, day);
  return vec4f(ink * alpha + spark * .8, alpha);
}
`;

const plankton = /* wgsl */`
struct Mote { position: vec4f, glow: vec4f }
`;

export const spriteShader = sea + plankton + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var<storage, read> sprites: array<vec4f>;
@group(0) @binding(2) var<storage, read> motes: array<Mote>;
struct Sprite { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) a: vec4f, @location(2) @interpolate(flat) b: vec4f, @location(3) world: vec2f }
fn corner(i: u32) -> vec2f { return vec2f(f32((i << 1u) & 2u) , f32(i & 2u)) - 1.; }
fn quad(v: u32) -> vec2f { return array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(-1, 1), vec2f(-1, 1), vec2f(1, -1), vec2f(1, 1))[v]; }
fn clip(p: vec2f) -> vec4f { return vec4f(p.x / sea.size.x * 2. - 1., 1. - p.y / sea.size.y * 2., 0., 1.); }

// Pools of light: x, y, radius, power and a colour.
@vertex fn lampVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Sprite {
  let a = sprites[i * 2u]; let b = sprites[i * 2u + 1u]; let q = quad(v); let p = a.xy + q * a.z;
  return Sprite(clip(p), q, a, b, p);
}
@fragment fn lampFragment(v: Sprite) -> @location(0) vec4f {
  let d = dot(v.uv, v.uv);
  let g = max(0., exp(-d * 4.2) - .015) * v.a.w;
  return vec4f(v.b.rgb * g, g * v.b.a);
}

// Hatchlings, each a star of eight forked arms: x, y, size, angle, then phase, alpha, light and hue.
@vertex fn starVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Sprite {
  let a = sprites[i * 2u]; let b = sprites[i * 2u + 1u]; let q = quad(v) * 1.5;
  let p = a.xy + q * a.z;
  return Sprite(clip(p), q, a, b, p);
}
@fragment fn starFragment(v: Sprite) -> @location(0) vec4f {
  let c = cos(v.a.w); let s = sin(v.a.w);
  let squash = 1. + .22 * sin(v.b.x * .5);
  var p = vec2f(v.uv.x * c + v.uv.y * s, (v.uv.y * c - v.uv.x * s) * squash);
  let phase = fract(v.b.x / 6.2831853);
  let beat = select(0., pow(sin(3.14159 * phase / .58), 2.), phase < .58);
  p /= 1. - .30 * beat;
  let r = length(p); let th = atan2(p.y, p.x);
  let arm = abs(fract(th / .785398 + .5) - .5) * .785398 * r;
  let px = 1.7 / v.a.z;
  let wide = mix(.155, .085, smoothstep(.35, .95, r));
  var limb = (1. - smoothstep(wide - px, wide + px, arm)) * (1. - smoothstep(.96 - px, .96 + px, r));
  let notch = (1. - smoothstep(.028, .028 + px, arm)) * smoothstep(.74, .80, r);
  limb *= 1. - notch * .95;
  let bell = 1. - smoothstep(.46 - px, .46 + px, r);
  let shape = max(limb, bell);
  let mouth = exp(-r * r * 26.);
  let bead = exp(-pow((r - .72) * 13., 2.)) * exp(-arm * arm * 420.);
  var ink = mix(vec3f(1., .56, .36), vec3f(.46, .72, 1.), v.b.w);
  ink = mix(ink, vec3f(1., .86, .70), mouth * .8);
  let day = sea.day;
  let halo = exp(-r * r * 2.6) * .26 * v.b.z * mix(1., .4, day);
  let ring = exp(-pow((r - .47) * 11., 2.));
  let alpha = v.b.y * max(limb * mix(.34, .62, day), bell * mix(.40, .60, day) * (.62 + .5 * ring));
  let colour = ink * (alpha * (1. + .55 * v.b.z) + (bead * .42 + mouth * .30) * v.b.y) + ink * halo * v.b.y;
  return vec4f(colour, alpha * mix(.55, .85, day));
}

@vertex fn moteVertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Sprite {
  let m = motes[i]; let q = quad(v);
  let p = m.position.xy + q * m.glow.w;
  return Sprite(clip(p), q, m.glow, m.position, p);
}
@fragment fn moteFragment(v: Sprite) -> @location(0) vec4f {
  let intensity = max(0., exp(-dot(v.uv, v.uv) * 3.4) - .03);
  return vec4f(v.a.rgb, .08) * intensity;
}
`;

export const moteShader = sea + plankton + light + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var<storage, read_write> motes: array<Mote>;
@group(0) @binding(2) var water: texture_2d<f32>;
@group(0) @binding(3) var smp: sampler;
@compute @workgroup_size(64) fn drift(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= arrayLength(&motes)) { return; }
  var m = motes[g.x].position;
  let flow = textureSampleLevel(water, smp, clamp(m.xy / sea.size, vec2f(0), vec2f(1)), 0.);
  let near = 1. - m.z; let t = sea.time; let s = m.w * 97.;
  let own = vec2f(sin(t * .13 + s) + .6 * sin(t * .31 + s * 1.7), .7 * cos(t * .11 + s * 2.3) - .55) * (2. + 5. * near);
  m = vec4f(m.xy + (flow.xy * (.35 + .65 * near) + own) * sea.dt, m.zw);
  let edge = vec2f(12.); let span = sea.size + edge * 2.;
  m = vec4f(fract((m.xy + edge) / span) * span - edge, m.zw);
  // The light is the same across a mote. Work it out once as it moves.
  let uv = m.xy / sea.size; let seed = m.w; let day = sea.day;
  let sun = shafts(lightCoords(uv), t) * exp(-uv.y * 1.6);
  let twinkle = .55 + .45 * sin(t * (.7 + seed * 1.9) + seed * 90.);
  let stirred = min(3.2, flow.z * 2.4 + length(flow.xy) * .0014);
  let quiet = (.10 + .38 * near + sun * .55) * twinkle * select(1., .30, seed > .985);
  let glow = mix(vec3f(.40, .66, .84), vec3f(.92, .98, 1.), day) * quiet * mix(1., .75, day);
  let blue = mix(vec3f(.12, .78, 1.), vec3f(.45, 1., .80), fract(seed * 7.)) * stirred * (.4 + .6 * twinkle) * mix(1.25, .55, day);
  let size = mix(.75, 2.1, near * near) + select(0., 3.4, seed > .985);
  motes[g.x] = Mote(m, vec4f(glow + blue, size));
}
`;

// The water as a fluid: speed in xy, light in z. pressure keeps it from being squeezed.
export const fluidShader = sea + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var now: texture_2d<f32>;
@group(0) @binding(2) var pressure: texture_2d<f32>;
@group(0) @binding(3) var next: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var smp: sampler;
fn at(p: vec2i) -> vec4f { return textureLoad(now, clamp(p, vec2i(0), vec2i(textureDimensions(now)) - 1), 0); }
fn press(p: vec2i) -> vec4f { return textureLoad(pressure, clamp(p, vec2i(0), vec2i(textureDimensions(pressure)) - 1), 0); }
fn curl(p: vec2i) -> f32 { return at(p + vec2i(1, 0)).y - at(p - vec2i(1, 0)).y - at(p + vec2i(0, 1)).x + at(p - vec2i(0, 1)).x; }
@compute @workgroup_size(8, 8) fn stir(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let size = vec2f(textureDimensions(now)); let uv = (vec2f(p) + .5) / size;
  let v = at(p);
  var q = textureSampleLevel(now, smp, uv - v.xy * sea.dt / sea.size, 0.);
  // Small whirls die in a coarse grid. This winds them up again.
  let c = curl(p);
  let slope = vec2f(abs(curl(p + vec2i(1, 0))) - abs(curl(p - vec2i(1, 0))), abs(curl(p + vec2i(0, 1))) - abs(curl(p - vec2i(0, 1))));
  let n = slope / (length(slope) + .5);
  q = vec4f(q.xy + vec2f(n.y, -n.x) * c * sea.dt * 2.6, q.zw);
  q = vec4f(q.xy * exp(-sea.dt * .75), q.z * exp(-sea.dt * .82), 0.);
  let world = uv * sea.size;
  for (var i = 0; i < i32(sea.splats); i++) {
    let s = sea.splat[i * 2]; let f = sea.splat[i * 2 + 1];
    let d = world - s.xy; let w = exp(-dot(d, d) / (s.z * s.z));
    q = vec4f(q.xy + f.xy * w, q.z + s.w * w, 0.);
  }
  let rim = smoothstep(0., .03, uv.x) * smoothstep(0., .03, 1. - uv.x) * smoothstep(0., .03, uv.y) * smoothstep(0., .03, 1. - uv.y);
  textureStore(next, p, vec4f(clamp(q.xy, vec2f(-1400), vec2f(1400)) * rim, min(q.z, 2.5), 0.));
}
@compute @workgroup_size(8, 8) fn squeeze(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy);
  let d = .5 * (at(p + vec2i(1, 0)).x - at(p - vec2i(1, 0)).x + at(p + vec2i(0, 1)).y - at(p - vec2i(0, 1)).y);
  textureStore(next, p, vec4f(press(p).x * .7, d, 0., 0.));
}
@compute @workgroup_size(8, 8) fn relax(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let d = press(p).y;
  let s = press(p + vec2i(1, 0)).x + press(p - vec2i(1, 0)).x + press(p + vec2i(0, 1)).x + press(p - vec2i(0, 1)).x;
  textureStore(next, p, vec4f((s - d) * .25, d, 0., 0.));
}
@compute @workgroup_size(8, 8) fn flow(@builtin(global_invocation_id) g: vec3u) {
  let p = vec2i(g.xy); let v = at(p);
  let slope = .5 * vec2f(press(p + vec2i(1, 0)).x - press(p - vec2i(1, 0)).x, press(p + vec2i(0, 1)).x - press(p - vec2i(0, 1)).x);
  textureStore(next, p, vec4f(v.xy - slope, v.zw));
}
`;

export const lensShader = sea + noise + full + /* wgsl */`
@group(0) @binding(0) var<uniform> sea: Sea;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var source: texture_2d<f32>;
@group(0) @binding(3) var bloom: texture_2d<f32>;
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(source, smp, uv, 0.).rgb; }
fn blur(uv: vec2f, radius: f32) -> vec3f {
  let px = radius / vec2f(textureDimensions(source));
  return .25 * (tap(uv - px) + tap(uv + px) + tap(uv + vec2f(px.x, -px.y)) + tap(uv + vec2f(-px.x, px.y)));
}
@fragment fn bright(v: Full) -> @location(0) vec4f {
  let c = blur(v.uv, 1.);
  let most = max(c.r, max(c.g, c.b));
  return vec4f(c * smoothstep(mix(.74, .95, sea.day), mix(1.5, 1.7, sea.day), most), 1.);
}
@fragment fn down(v: Full) -> @location(0) vec4f {
  return vec4f(blur(v.uv, 1.), 1.);
}
@fragment fn up(v: Full) -> @location(0) vec4f {
  // Bilinear samples between the centre and the corners weight the centre most.
  return vec4f(blur(v.uv, .6) * .72, 1.);
}
@fragment fn finish(v: Full) -> @location(0) vec4f {
  var c = tap(v.uv) + textureSampleLevel(bloom, smp, v.uv, 0.).rgb * mix(.42, .22, sea.day);
  // Only what is brighter than paper is rolled off, so the paintings keep their colours.
  let over = max(c - .80, vec3f(0));
  c = min(c, vec3f(.80)) + .20 * (1. - exp(-over / .20));
  let grain = hash(v.at.xy + fract(sea.time) * 61.) - .5;
  return vec4f(c + grain * .009, 1.);
}
`;
