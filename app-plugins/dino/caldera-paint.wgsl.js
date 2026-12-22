// The shaders behind Dino's living Home. Everything is in painting pixels: the
// painting with its two sides is WIDE by TALL, and where nothing happens it is
// drawn as it was painted.
export const WIDE = 2218, TALL = 941;
// The painting's own picture starts here, and is this much of it.
export const LEFT = 273, ACROSS = 1672;
// Rows above this have no lava, so the maps of it start here.
export const TOP = 400;
// The crater's mouth, and the foot of the mountain it grows from.
export const CRATER = [796, 634], FOOT = [806, 744];
// The part of the painting that the ash of an eruption can cover.
export const ASH = [480, 0, 1360, 780];
export const SEGMENTS = 256;
// The lava that is in the painting anyway has this number in the map.
export const PAINTED = 255;

// What every picture here is told, and how to find a place in the painting.
const frame = /* wgsl */`
const WIDE = vec2f(${WIDE}., ${TALL}.);
const TOP = ${TOP}.;
const FOOT = vec2f(${FOOT.join('., ')}.);
struct Frame {
  canvas: vec2f, scale: vec2f,
  middle: f32, lift: f32, time: f32, day: f32,
  page: vec3f, sky: f32,
  grown: f32, flash: f32, poured: f32,
  ash: vec4f,
};
@group(0) @binding(0) var<uniform> F: Frame;
@group(0) @binding(1) var smoothly: sampler;
@group(0) @binding(2) var around: sampler;
fn grain(p: vec2f) -> vec4f { return textureSampleLevel(grainT, around, p / 256., 0.); }
// Which way down is, and how much of what is painted here is air.
fn lay(p: vec2f) -> vec4f {
  let at = clamp(p / 4., vec2f(.5), vec2f(554., 234.5)) + vec2f(0., WIDE.y - TOP);
  return textureSampleLevel(mapT, smoothly, at / vec2f(textureDimensions(mapT)), 0.);
}
// The volcano is as big as the project has made it: where a place on it is in
// the painting.
fn before(p: vec2f) -> vec2f {
  let away = p - FOOT;
  let w = smoothstep(470., 90., abs(away.x)) * smoothstep(6., -70., away.y) * smoothstep(-560., -240., away.y);
  return FOOT + away * mix(1., 1. / F.grown, w);
}
`;

const shared = frame + /* wgsl */`
const CRATER = vec2f(${CRATER.join('., ')}.);
const ASH = vec4f(${ASH.join('., ')}.);
struct Stream { from_: f32, to_: f32, heat: f32, fresh: f32 };
@group(0) @binding(3) var plateT: texture_2d<f32>;
@group(0) @binding(4) var flowsT: texture_2d<f32>;
@group(0) @binding(5) var mapT: texture_2d<f32>;
@group(0) @binding(6) var grainT: texture_2d<f32>;
@group(0) @binding(7) var<storage, read> streams: array<Stream, ${SEGMENTS}>;
@group(0) @binding(11) var lavaT: texture_2d<f32>;

struct Cover { @builtin(position) at: vec4f, @location(0) uv: vec2f };
@vertex fn cover(@builtin(vertex_index) i: u32) -> Cover {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Cover(vec4f(uv * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv);
}
fn plate(p: vec2f) -> vec3f { return textureSampleLevel(plateT, smoothly, p / WIDE, 0.).rgb; }
fn flows(p: vec2f) -> vec3f { return textureSampleLevel(flowsT, smoothly, vec2f(p.x / WIDE.x, (p.y - TOP) / (WIDE.y - TOP)), 0.).rgb * step(TOP + 1., p.y); }
// The stream here, how far down it this is, and which way it runs.
fn course(p: vec2f) -> vec3f {
  let at = vec2i(floor(p - vec2f(0., TOP)));
  if (at.y < 0 || at.y >= i32(WIDE.y - TOP) || at.x < 0 || at.x >= i32(WIDE.x)) { return vec3f(0.); }
  return round(textureLoad(mapT, at, 0).rgb * 255.) * vec3f(1., 4., 6.28319 / 256.);
}
// Moves a picture along without it ever leaving its place: two copies slide by
// turns, each unseen while it jumps back.
fn beat(t: f32) -> vec3f { let a = fract(t); return vec3f(a - .5, fract(t + .5) - .5, abs(2. * a - 1.)); }
// The ropes and skin of lava that runs with v: drawn out where it is steep,
// broad where the ground is flat.
fn ropes(p: vec2f, v: vec2f, b: vec3f) -> vec4f {
  let steep = smoothstep(.35, .8, abs(v.y) / max(length(v), .01));
  let one = p - v * b.x; let two = p - v * b.y + 37.;
  const LONG = 1. / vec2f(65., 106.); const BROAD = 1. / vec2f(115., 50.);
  return mix(mix(textureSampleLevel(lavaT, around, one * BROAD, 0.), textureSampleLevel(lavaT, around, two * BROAD, 0.), b.z),
    mix(textureSampleLevel(lavaT, around, one * LONG, 0.), textureSampleLevel(lavaT, around, two * LONG, 0.), b.z), steep);
}
fn fire(t: f32) -> vec3f {
  let c = mix(vec3f(.09, .03, .025), vec3f(.55, .1, .03), smoothstep(0., .34, t));
  return mix(mix(c, vec3f(.95, .37, .07), smoothstep(.28, .62, t)), mix(vec3f(1., .67, .2), vec3f(1., .94, .66), smoothstep(.86, 1., t)), smoothstep(.6, .88, t));
}
// A river as it is now: its colour, and how much of the painting it covers.
fn river(p: vec2f) -> vec4f {
  let c = course(p);
  if (c.x < 1. || c.x > 254.) { return vec4f(0.); }
  let s = streams[u32(c.x)];
  if (s.fresh < .004) { return vec4f(0.); }
  let ragged = (grain(p * 5.).r - .5) * 34.;
  let ahead = s.to_ - c.y + ragged;
  let open = smoothstep(0., 14., ahead) * smoothstep(0., 40., c.y - s.from_ + ragged) * s.fresh;
  if (open < .004) { return vec4f(0.); }
  let v = vec2f(cos(c.z), sin(c.z)) * 46.;
  let b = beat(F.time * .62 + grain(p * 1.3).g * .7);
  let still = flows(p);
  let moved = mix(flows(p - v * b.x), flows(p - v * b.y), b.z);
  var f = max(still * .8, mix(still, moved, .75));
  let skin = ropes(p, v, b) * smoothstep(.2, .6, still.r) * .62;
  f = f * (1. - skin.a) + skin.rgb;
  // Brighter and darker stretches run down with it.
  let run = grain(vec2f(c.y * 1.9 - F.time * 74. + ragged * .8, c.x * 37. + p.x * .3)).r;
  let tip = exp(-max(ahead, 0.) / 34.) * step(s.to_, 5000.);
  f = f * (.8 + .46 * run) + f.r * vec3f(.16, .24, .1) * (smoothstep(.58, .8, run) + 1.6 * tip);
  // Its dark crust belongs to the night, and by day it shows less of it.
  let solid = smoothstep(.02 + .16 * F.day, .4 + .06 * F.day, still.r);
  // A river that waits for its reader glows lower. One whose run has ended goes
  // dark from its edges in.
  f *= mix(vec3f(.42, .24, .26), vec3f(1.), smoothstep(.35, 1., s.heat));
  f = mix(f, fire(clamp(still.r * s.heat * 2. - .12, 0., 1.)) * smoothstep(0., .5, still.r), smoothstep(.5, .15, s.heat));
  return vec4f(f * mix(1., solid, F.day) * open, solid * open);
}
`;

export const paint = shared + /* wgsl */`
@group(0) @binding(8) var glowT: texture_2d<f32>;
@group(0) @binding(9) var ashT: texture_2d<f32>;
@group(0) @binding(10) var pouredT: texture_2d<f32>;

// In painting pixels a second: up out of the crater, along with the wind elsewhere.
fn wind(q: vec2f) -> vec2f {
  let up = CRATER.y - 4. - q.y;
  let aside = q.x - CRATER.x - max(up, 0.) * .5;
  let wide = 34. + max(up, 0.) * .5;
  return mix(vec2f(5.5, -.5), vec2f(9., -20.), exp(-aside * aside / (wide * wide)) * smoothstep(0., 24., up) * smoothstep(260., 90., up));
}
fn ashAt(q: vec2f) -> vec4f { return textureSampleLevel(ashT, smoothly, (q - ASH.xy) / ASH.zw, 0.); }

@fragment fn show(in: Cover) -> @location(0) vec4f {
  let pos = in.uv * F.canvas;
  var p = vec2f(F.middle + (pos.x - F.canvas.x * .5) / F.scale.x, WIDE.y - (F.canvas.y - pos.y) / F.scale.y + F.lift);
  if (p.y <= 0.) { return vec4f(F.page, 1.); }
  let q = before(p);
  let land = lay(q);
  var c = plate(q);
  let base = c;

  // Smoke and mist drift. A copy that would come from behind a rock stays put.
  if (land.b > .02) {
    let v = wind(q) * 7.;
    let b = beat(F.time / 7. + grain(q * .55).g);
    let a1 = q - v * b.x; let a2 = q - v * b.y;
    let w1 = smoothstep(.5, .95, lay(a1).b); let w2 = smoothstep(.5, .95, lay(a2).b);
    let drifted = mix(mix(base, plate(a1), w1), mix(base, plate(a2), w2), b.z);
    c = mix(c, drifted, smoothstep(.4, .95, land.b));
  }
  // The painting's own lava creeps down the way it was painted.
  let k = course(q); var hot = 0.;
  if (k.x == ${PAINTED}.) {
    hot = smoothstep(.2, .5, c.r - c.b);
    let v = vec2f(cos(k.z), sin(k.z)) * 44.;
    let b = beat(F.time * .52 + grain(q * 1.3).g * .7);
    let m1 = plate(q - v * b.x); let m2 = plate(q - v * b.y);
    let moved = mix(mix(c, m1, smoothstep(.2, .5, m1.r - m1.b)), mix(c, m2, smoothstep(.2, .5, m2.r - m2.b)), b.z);
    let run = grain(vec2f(k.y * 1.9 - F.time * 58. + grain(q * 5.).r * 30., q.x * .3)).r;
    // The crater and the slopes below it stay the fire they were painted as.
    let skin = ropes(q, v, b) * mix(.95, .84, F.day) * smoothstep(130., 200., distance(q, (CRATER + FOOT) * .5));
    c = mix(c, (mix(c, moved, .7) * (1. - skin.a) + skin.rgb) * (.84 + .3 * run), hot);
  }

  // Lava that runs has its own light, and tints the rock around it. The air
  // takes less of it.
  let glow = textureSampleLevel(glowT, smoothly, q / WIDE, 0.).rgb;
  let stone = mix(c * 2.3 + .05, c * vec3f(.62, .36, .2), F.day) * mix(1., .45, land.b) * (1. - .8 * hot);
  c = 1. - (1. - c) * (1. - clamp(glow * stone + glow * glow * .12, vec3f(0.), vec3f(1.)));

  // The ash of an eruption climbs out of the crater, behind the rocks, and
  // thins out from below once it is over.
  if (F.ash.z > .003) {
    let up = CRATER.y - q.y;
    if (up > -40.) {
      let v = vec2f(8. + up * .03, -52.);
      let b = beat(F.time * .42 + grain(q * .8).g * .5);
      let a = mix(ashAt(q - v * b.x), ashAt(q - v * b.y), b.z);
      let aside = abs(q.x - CRATER.x - max(up, 0.) * .1); let rough = grain(q * 1.1).r - .5;
      let high = up + rough * 150. - aside * .35;
      let there = smoothstep(0., 90., F.ash.x - high) * smoothstep(0., 190., high - F.ash.y) * F.ash.z * smoothstep(.3, .75, land.b)
        * smoothstep(1.1, .72, (aside + rough * clamp(up * .5, 0., 60.)) / (52. + max(up, 0.) * 1.3)) * smoothstep(-16., 6., up);
      // The fire below lights it, and by day it is bright enough as it is.
      let under = exp(-max(up, 0.) / 130.) * F.ash.w * (1. - .7 * F.day);
      c = c * (1. - a.a * there) + (a.rgb * (1. + .35 * under) + a.a * vec3f(.16, .055, .012) * under + a.a * vec3f(.5, .46, .5) * F.flash * (1. - .8 * F.day)) * there;
    }
  }
  let r = river(q);
  c = c * (1. - r.a) + r.rgb;

  if (F.poured > 0.) {
    let h = textureSampleLevel(pouredT, smoothly, q / WIDE, 0.).rg;
    if (h.g > .02) {
      let v = normalize(land.rg * 2. - 1. + vec2f(0., .001)) * 54.;
      let b = beat(F.time * .8 + grain(q * .9).g * .6);
      let one = q - v * b.x; let two = q - v * b.y;
      let broad = mix(grain(one * 1.6).r, grain(two * 1.6).r, b.z) - .5;
      let fine = mix(grain(one * 6.).r, grain(two * 6.).r, b.z) - .5;
      let deep = h.g + broad * .62 + fine * .42;
      let body = smoothstep(.24, .5, deep);
      let core = smoothstep(.36, 1., deep);
      // It cools from its edges in: crust, then red, and only its middle runs.
      let heat = clamp(h.r / max(h.g, .05) * (.23 + .74 * core + .42 * broad + .3 * fine), 0., 1.);
      let crust = mix(vec3f(.07, .055, .06), vec3f(.27, .21, .21), F.day) * (1. + broad + fine);
      let skin = ropes(q, v, b) * smoothstep(.3, .66, heat);
      let lava = fire(heat) * (1. - skin.a) + skin.rgb * (.55 + heat * .6);
      c = mix(c, mix(crust, lava, smoothstep(.06, .3, heat)), body);
    }
  }
  let even = (grain(pos * 256. / 251.).a - .5) / 255.;
  return vec4f(mix(F.page, c, clamp(p.y / (WIDE.y * F.sky), 0., 1.)) + even, 1.);
}
`;

// The light of the rivers, a quarter of the painting's size, spread by halving
// it and adding the halves up again.
export const light = shared + /* wgsl */`
@group(0) @binding(10) var pouredT: texture_2d<f32>;
@fragment fn gather(in: Cover) -> @location(0) vec4f {
  let p = in.uv * WIDE;
  var c = vec3f(0.);
  for (var i = 0; i < 4; i++) { c += river(p + vec2f(f32(i & 1) * 2. - 1., f32(i >> 1) * 2. - 1.)).rgb * .25; }
  // The light of the painting's own lava comes and goes a little.
  let own = plate(p);
  c += own * smoothstep(.3, .6, own.r - own.b) * max(grain(p * .5 + F.time * vec2f(9., 6.)).r - .42, 0.) * mix(1.9, .6, F.day);
  if (F.poured > 0.) {
    let h = textureSampleLevel(pouredT, smoothly, in.uv, 0.).rg;
    c = max(c, fire(h.r) * smoothstep(.25, .6, h.g) * smoothstep(.1, .5, h.r));
  }
  return vec4f(c, 1.);
}
`;
export const spread = /* wgsl */`
@group(0) @binding(0) var smoothly: sampler;
@group(0) @binding(1) var fromT: texture_2d<f32>;
struct Cover { @builtin(position) at: vec4f, @location(0) uv: vec2f };
@vertex fn cover(@builtin(vertex_index) i: u32) -> Cover {
  let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return Cover(vec4f(uv * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv);
}
@fragment fn blur(in: Cover) -> @location(0) vec4f {
  let e = 1. / vec2f(textureDimensions(fromT)); var c = vec3f(0.);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let w = f32((2 - abs(x)) * (2 - abs(y))) / 16.;
    c += w * textureSampleLevel(fromT, smoothly, in.uv + vec2f(f32(x), f32(y)) * e, 0.).rgb;
  } }
  return vec4f(c, 1.);
}
`;

// Poured lava: how hot it is and how much of it there is, at half the size.
export const pour = /* wgsl */`
struct Drop { at: vec2f, size: vec2f, heat: f32 };
@group(0) @binding(0) var<storage, read> drops: array<Drop>;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) heat: f32 };
@vertex fn fall(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  let d = drops[i]; let uv = vec2f(f32(v & 1u), f32(v >> 1u)) * 2. - 1.;
  let p = (d.at + uv * d.size) / vec2f(${WIDE}., ${TALL}.);
  return Out(vec4f(p * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv, d.heat);
}
@fragment fn wet(in: Out) -> @location(0) vec4f {
  let much = 1. - smoothstep(.1, 1., length(in.uv));
  return vec4f(much * in.heat, much, 0., 1.);
}
@vertex fn all(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2. - 1., 0., 1.);
}
@fragment fn cool() -> @location(0) vec4f { return vec4f(0.); }
`;

// Pieces cut from painted sheets, and points of light. `at` is the foot of
// what stands and the middle of what flies.
export const pieces = frame + /* wgsl */`
struct Piece { at: vec2f, size: vec2f, cut: vec4f, tint: vec4f, kind: f32, turn: f32, more: f32, seed: f32 };
@group(0) @binding(3) var partsT: texture_2d<f32>;
@group(0) @binding(4) var glowT: texture_2d<f32>;
@group(0) @binding(5) var grainT: texture_2d<f32>;
@group(0) @binding(6) var<storage, read> all: array<Piece>;
@group(0) @binding(7) var mapT: texture_2d<f32>;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) p: vec2f, @location(2) @interpolate(flat) i: u32 };
@vertex fn put(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Out {
  let d = all[i]; let uv = vec2f(f32(v & 1u), f32(v >> 1u));
  var o = (uv - .5) * d.size;
  if (d.kind < 3.5) { o.y -= d.size.y * .5; }
  // A stone comes up out of the ground: only what is above it shows.
  if (d.kind < .5) { o.y = (uv.y - 1.) * d.size.y * d.more; }
  let c = cos(d.turn); let s = sin(d.turn);
  if (d.kind > 3.5) { o = vec2f(o.x * c - o.y * s, o.x * s + o.y * c); }
  let p = d.at + o;
  let pos = vec2f(F.canvas.x * .5 + (p.x - F.middle) * F.scale.x, F.canvas.y - (WIDE.y - p.y + F.lift) * F.scale.y);
  return Out(vec4f(pos / F.canvas * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv, p, i);
}
fn part(cut: vec4f, uv: vec2f) -> vec4f { return textureSampleLevel(partsT, smoothly, mix(cut.xy, cut.zw, clamp(uv, vec2f(.002), vec2f(.998))), 0.); }
@fragment fn show(in: Out) -> @location(0) vec4f {
  let d = all[in.i]; let glow = textureSampleLevel(glowT, smoothly, in.p / WIDE, 0.).rgb;
  let fade = clamp(in.p.y / (WIDE.y * F.sky), 0., 1.);
  if (d.kind < 1.5) {
    // Stone, and the wood of a fire. It comes up red hot from below.
    let uv = select(in.uv, vec2f(in.uv.x, in.uv.y * d.more), d.kind < .5);
    var c = part(d.cut, uv);
    let night = c.rgb;
    c = vec4f(night * mix(vec3f(.5, .46, .47), vec3f(.94, .74, .7), F.day) * d.tint.rgb, c.a);
    // Its turn says how much the lava it stands in lights it from below.
    let below = d.turn * smoothstep(.3, 1.05, uv.y) * (.8 + .4 * grain(vec2f(in.p.x * 2., F.time * 16.)).r);
    c = vec4f(c.rgb + (glow + vec3f(1., .34, .07) * below) * (c.rgb * 2.2 + .05 * c.a), c.a);
    let hot = clamp(d.tint.a * 1.5 - (1. - uv.y) * .9 + (grain(in.p * 6.).r - .5) * .7, 0., 1.) * smoothstep(0., .1, d.tint.a);
    let seam = smoothstep(.3, .05, max(night.r, night.b)) * hot;
    c = vec4f(c.rgb + c.a * (vec3f(1., .34, .06) * hot * .55 + vec3f(1., .72, .3) * seam * .5), c.a);
    return c * fade;
  }
  if (d.kind < 2.5) {
    // A flame: the painted one, licked upwards.
    let up = 1. - in.uv.y; let t = F.time * 1.25 + d.seed * 9.;
    let sway = (grain(vec2f(in.uv.x * 46. + d.seed * 90., in.uv.y * 62. + t * 88.)).r - .5) * .34 * smoothstep(.02, .75, up);
    let c1 = part(d.cut, vec2f(in.uv.x + sway, in.uv.y + abs(sway) * .3));
    let lick = grain(vec2f(in.uv.x * 40. - d.seed * 60., in.uv.y * 44. + t * 66.)).r;
    let body = smoothstep(up * 1.02 - .3, up * 1.02 - .02, lick * .62 + .3);
    let c = c1.rgb * d.tint.rgb * d.tint.a * body * (.92 + .16 * grain(vec2f(t * 30., d.seed * 200.)).r) * fade;
    return vec4f(c, max(c.r, max(c.g, c.b)) * mix(.45, .8, F.day));
  }
  if (d.kind < 3.5) {
    let c = part(d.cut, in.uv).rgb * d.tint.rgb * d.tint.a * fade;
    return vec4f(c, max(c.r, c.g) * .5);
  }
  if (d.kind < 4.5) {
    // A puff of ash or dust. One from inside the crater stays behind its rim.
    let c = part(d.cut, in.uv) * d.tint.a * fade * mix(1., smoothstep(.3, .8, lay(before(in.p)).b), d.more);
    return vec4f(c.rgb * d.tint.rgb + glow * c.a * .35, c.a);
  }
  let r = length((in.uv - .5) * 2.);
  if (d.kind < 5.5) {
    let c = d.tint.rgb * d.tint.a * (exp(-r * r * 5.) * .55 + smoothstep(.42, .1, r)) * smoothstep(1., .8, r) * fade;
    return vec4f(c, max(c.r, c.g) * mix(.3, .75, F.day));
  }
  // Heat in the ground where a stone comes up.
  let ragged = grain(in.p * 5.).r * .5 + .55;
  let c = fire2(clamp((1.1 - r * ragged * 1.5) * d.tint.a, 0., 1.)) * smoothstep(1., .55, r * ragged * 1.3) * d.tint.a * fade;
  return vec4f(c, max(c.r, c.g) * .8);
}
fn fire2(t: f32) -> vec3f { return mix(mix(vec3f(.4, .07, .02), vec3f(.95, .37, .07), smoothstep(.15, .55, t)), vec3f(1., .82, .4), smoothstep(.55, 1., t)); }
`;

// Fires, embers and the crater shine on what is near them.
export const lamps = /* wgsl */`
struct Lamp { at: vec2f, reach: f32, squash: f32, light: vec4f };
struct Lit { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) light: vec3f };
@group(0) @binding(0) var<storage, read> lamps: array<Lamp>;
@vertex fn put(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Lit {
  let d = lamps[i]; let uv = vec2f(f32(v & 1u), f32(v >> 1u)) * 2. - 1.;
  let p = (d.at + uv * vec2f(d.reach, d.reach * d.squash)) / vec2f(${WIDE}., ${TALL}.);
  return Lit(vec4f(p * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv, d.light.rgb * d.light.a);
}
@fragment fn show(in: Lit) -> @location(0) vec4f {
  let r = length(in.uv); let f = max(1. - r, 0.);
  return vec4f(in.light * f * f * (1. + 2. * exp(-r * 7.)), 1.);
}
`;
