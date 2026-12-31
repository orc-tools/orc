// A craft for every run, moored at the cloud: a balloon, an airship or a boat.
// It flies and is lit from inside while its thread is at work, and lies on its
// berth in pale colours while nobody is, so nobody has to read a label to see
// which ones are awake.
import { FRONT, line, mix, once, plates, spot, star, surface, TAU, wires } from './craft.js';
import { FACING } from './sky.js';

/** The middle of a berth, from where Townlet puts a hall. */
const MIDDLE = [0.8, 0, 0.8];
/** The cloths a craft is made of: its main colour, the one beside it and what its trimmings have. */
const CLOTHS = [
  ['coral', 'cream', 'saffron'], ['sea', 'cream', 'coral'], ['violet', 'peach', 'saffron'],
  ['saffron', 'raspberry', 'cream'], ['azure', 'cream', 'raspberry'], ['raspberry', 'peach', 'sea'],
];
/** How many steps the light goes through from the flame to the crown. */
export const GLOWS = 14;
const GORES = 16;

/** The skin of a balloon that reaches one unit to each side. Its crown is at 1 and its mouth at -1.28. @param {number} swirl how far its panels wind around it */
const drop = swirl => (u, v) => {
  const a = v * Math.PI * 0.9;
  const low = a > Math.PI / 2;
  const out = (low ? Math.sin(a) ** 1.25 : Math.sin(a)) * (0.95 + 0.05 * Math.abs(Math.sin(u * GORES * Math.PI)));
  return spot(u * TAU + swirl * v, out, Math.cos(a) * (low ? 1.35 : 1));
};
/** The skin of an airship, with its nose at 1 along x. */
const cigar = (u, v) => {
  const [a, b] = [v * Math.PI, u * TAU];
  const out = Math.sin(a) ** (a < Math.PI / 2 ? 0.8 : 1.2) * (0.96 + 0.04 * Math.abs(Math.sin(u * 12 * Math.PI)));
  return [Math.cos(a), Math.cos(b) * out, Math.sin(b) * out];
};

/** Which of its three cloths each panel of a balloon has. @type {((i: number, j: number) => number)[]} */
const PATTERNS = [
  i => i % 2,
  (i, j) => Number(j > 3 + (i % 2) * 2 && j < 8 + (i % 2) * 2),
  i => Number(i % 4 > 1),
];

/** @param {number} pattern */
const envelope = pattern => once(`envelope ${pattern}`, () => surface(drop(pattern === 2 ? 1.5 : 0), {
  across: GORES, along: GLOWS, fine: [2, 1], puffed: true, kind: (i, j) => j * 3 + (j > 1 && j < GLOWS - 1 ? PATTERNS[pattern](i, j) : 2),
}));
const hull = () => once('airship', () => surface(cigar, {
  across: 12, along: 10, fine: [2, 2], puffed: true,
  kind: (i, j) => Math.round(((1 - Math.cos(((i + 0.5) / 12) * TAU)) / 2) * (GLOWS - 1)) * 3 + (j && j < 9 ? i % 2 : 2),
}));

/** Draws cloth. @param {[number, object][]} panels each with its glow and which cloth it is, as `glow * 3 + cloth` @param {boolean} lit */
function sew(kit, panels, cloths, { lit, awake }) {
  for (const [name, geometry] of panels) {
    const cloth = cloths[name % 3];
    kit.mesh(`${cloth}.${awake ? 0 : 1}`, geometry, undefined, { lit: lit && `${cloth}glow.${Math.floor(name / 3)}` });
  }
}

/** Whoever is at work stands here and looks out. */
function pilot(kit, at) {
  kit.group({ at }, () => {
    kit.post('crew.0', [0.2, 0.45, 0.14], [0, 0, 0], { sides: 8 });
    kit.ball('skin.0', 0.21, [0, 0.6, 0], { detail: 1, smooth: true });
    kit.dome('crew.0', [0.24, 0.2], [0, 0.66, 0], { sides: 8, detail: 2 });
  });
}

/** @param {{ level: number, lit: boolean, awake: boolean, up: number }} how `up` is how high it hovers */
function balloon(kit, cloths, { level, lit, awake, up }) {
  const pattern = kit.pick([0, 1, 2]);
  const size = 1.95 + level * 0.23;
  const mouth = up + (awake ? 1.95 : 1.35);
  kit.box('wicker', [1.2, 0.8, 1.2], [0, up, 0], { round: 0.16 });
  kit.box('gold', [1.34, 0.16, 1.34], [0, up + 0.74, 0], { round: 0.07 });
  kit.mesh('gold', wires([0, 1, 2, 3].map(i => [spot(i * TAU / 4 + FRONT, 0.8, up + 0.8), spot(i * TAU / 4 + FRONT, size * 0.27, mouth + 0.05)]), 0.07));
  if (awake) pilot(kit, [0, up + 0.55, 0.1]);
  if (lit) {
    kit.cone('ember', [0.17, 0.75], [0, up + 1.3, 0], { glow: 1, sides: 7 });
    kit.light('flame', 1.2, [0, up + 1.6, 0], { strength: 0.6, halo: 1.5, day: 0.5 });
  }
  // One that rests has lost some of its air.
  const tall = awake ? 1 : 0.84;
  kit.group({ at: [0, mouth + 1.28 * size * tall, 0], scale: [size * (awake ? 1 : 1.02), size * tall, size * (awake ? 1 : 1.02)] }, () => sew(kit, envelope(pattern), cloths, { lit, awake }));
  return mouth + 2.28 * size * tall;
}

function airship(kit, cloths, { level, lit, awake, up }) {
  const [long, wide] = [2.35 + level * 0.2, 1.2 + level * 0.13];
  const y = up + 1.5 + wide;
  kit.group({ at: [0, y, 0], turn: 0.3 }, () => {
    kit.group({ scale: [long, wide, wide] }, () => sew(kit, hull(), cloths, { lit, awake }));
    // Its fins, with the wide end behind.
    const fin = way => [[-0.5, 0.62], [-0.82, 0.38], [-1.16, 0.5], [-1.2, 1.12], [-0.92, 1.2]].map(([x, out]) => [x * long, way[0] * out * wide, way[1] * out * wide]);
    kit.mesh(`${cloths[2]}.${awake ? 0 : 1}`, plates([[1, 0], [-0.8, 0.6], [0.1, 1], [-0.1, -1]].map(fin)), undefined, { lit: lit && `${cloths[2]}glow.${GLOWS >> 1}` });
    kit.group({ at: [-1.2 * long, 0, 0] }, () => {
      kit.ball('gold', 0.16, [0, 0, 0], { detail: 1 });
      const blade = turn => [[0, 0.1, turn], [0, 0.78, turn + 0.22], [0, 0.78, turn - 0.22]].map(([x, far, a]) => [x, Math.cos(a) * far, Math.sin(a) * far]);
      kit.mesh('gold', plates([0, 1, 2].map(i => blade(0.5 + (i * TAU) / 3))));
    });
    // The cabin hangs under it.
    kit.group({ at: [0.1, -wide - 0.95, 0] }, () => {
      kit.mesh('gold', wires([-0.8, 0.8].flatMap(x => [-0.3, 0.3].map(z => [[x, 0.7, z], [x * 1.1, 1.35, z * 1.6]])), 0.08));
      kit.box('wicker', [2.2, 0.72, 0.95], [0, 0, 0], { round: 0.2 });
      kit.box('gold', [2.3, 0.13, 1.05], [0, 0.66, 0], { round: 0.05 });
      for (const x of [-0.66, 0, 0.66]) kit.box('glass', [0.42, 0.32, 0.08], [x, 0.22, 0.46], { lit: lit && 'light' });
      if (awake) pilot(kit, [0.45, 0.45, 0.2]);
    });
  });
  if (lit) kit.light('light', 1.6, [0.3, up + 1, 0.9], { strength: 0.5, halo: 2, day: 0.2 });
  return y + wide;
}

const keel = () => once('keel', () => surface((u, v) => {
  const [s, a] = [mix(-1, 1, u), mix(Math.PI / 2, -Math.PI / 2, v)];
  const full = Math.max(0, 1 - s * s);
  const rail = 0.75 * Math.abs(s) ** 2.4;
  return [s * 2.3, rail - Math.cos(a) * (0.25 + 0.75 * full ** 0.6), Math.sin(a) * 0.92 * full ** 0.7];
}, { across: 14, along: 8, both: true, kind: (i, j) => (j === 0 || j === 7 ? 1 : 0) }));

/** A sail that hangs from a mast at x = 0. It is wider at its foot and full of wind. */
const sail = (long, tall) => once(`sail ${long} ${tall}`, () => surface((u, v) => [
  long * u * (0.12 + 0.88 * v) + 0.1 * long * Math.sin(v * Math.PI) * u, tall * (1 - v) + 0.12 * tall * u * v, 0.75 * Math.sin(u * Math.PI * 0.9) * (0.35 + 0.65 * Math.sin(v * Math.PI)),
], { across: 1, along: GLOWS - 2, fine: [5, 1], both: true, kind: (i, j) => (j + 2) * 3 + (j % 5 > 2 ? 0 : 1) }));

function boat(kit, cloths, { level, lit, awake, up }) {
  const size = 0.92 + level * 0.08;
  kit.group({ at: [0, up + 1.05 * size, 0], turn: 0.25, scale: size }, () => {
    for (const [side, geometry] of keel()) kit.mesh(side ? `${cloths[0]}.${awake ? 0 : 1}` : 'wood', geometry);
    const rails = [1, -1].map(side => line(16, t => { const s = mix(-1, 1, t); return [s * 2.32, 0.03 + 0.75 * Math.abs(s) ** 2.4, side * 0.94 * Math.max(0, 1 - s * s) ** 0.7]; }));
    kit.mesh('gold', wires(rails, 0.12));
    kit.slab('wicker', line(15, t => [Math.cos(t * TAU * 15 / 16) * 1.75, Math.sin(t * TAU * 15 / 16) * 0.74]), 0.06, [0, -0.22, 0]);
    const top = 4.7;
    kit.post('wicker', [0.1, top + 0.45, 0.06], [0.1, -0.2, 0], { sides: 7 });
    if (level > 2) kit.post('wicker', [0.08, 3.1, 0.05], [-1.35, -0.1, 0], { sides: 6 });
    kit.mesh('gold', wires([[[0.1, top, 0], [2.25, 0.75, 0]], [[0.1, top, 0], [-2.2, 0.72, 0]]], 0.045));
    if (awake) {
      kit.group({ at: [-0.05, 0.42, 0], turn: Math.PI }, () => kit.group({ scale: [1, 1, -1] }, () => sew(kit, sail(1.95, 3.9), cloths, { lit, awake })));
      if (level > 1) kit.group({ at: [0.32, 0.55, 0] }, () => sew(kit, sail(1.55, 3.2), [cloths[1], cloths[0], cloths[2]], { lit, awake }));
      if (level > 2) kit.group({ at: [-1.5, 0.5, 0.05], turn: Math.PI, scale: [0.62, 1, -1] }, () => sew(kit, sail(1.55, 2.3), [cloths[2], cloths[0], cloths[1]], { lit, awake }));
    } else {
      // Its sails are rolled up along their booms.
      kit.bar(`${cloths[1]}.1`, [-0.05, 0.62, 0], [-1.95, 0.8, 0], 0.3, { sides: 7 });
      kit.bar(`${cloths[0]}.1`, [0.35, 0.75, 0], [1.7, 1.55, 0], 0.22, { sides: 7 });
    }
    kit.mesh(`${cloths[2]}.${awake ? 0 : 1}`, plates([[[0.1, top + 0.24, 0], [-1.0, top + 0.02, 0.12], [0.1, top - 0.2, 0]]]), undefined, { lit: lit && `${cloths[2]}glow.${GLOWS >> 2}` });
    kit.ball(lit ? 'light' : 'glass', 0.17, [-2.05, 1.12, 0], { detail: 1, ...(lit && { glow: 1 }) });
    if (awake) pilot(kit, [-0.9, -0.15, 0.35]);
  });
  if (lit) kit.light('light', 1.6, [0, up + 1.2 * size, 0.9], { strength: 0.5, halo: 2.2, day: 0.2 });
  // It sails on a cloud of its own.
  if (awake) for (const [x, r] of [[-1, 0.62], [0.05, 0.8], [1.05, 0.58]]) kit.ball('puff', [r * 1.25, r * 0.7, r], [x * size, up - 0.12, 0.05], { detail: 2, smooth: true });
  return up + 6.2 * size;
}

const KINDS = [balloon, airship, boat];

/** The one that calls for you. Every craft flies it, whatever it is itself. */
function caller(kit) {
  const [up, size] = [0.95, 2.75];
  const y = up + 1.75 + 1.28 * size;
  kit.box('wicker', [1.2, 0.8, 1.2], [0, up, 0], { round: 0.16 });
  kit.box('gold', [1.34, 0.16, 1.34], [0, up + 0.74, 0], { round: 0.07 });
  kit.mesh('gold', wires([0, 1, 2, 3].map(i => [spot(i * TAU / 4 + FRONT, 0.8, up + 0.8), spot(i * TAU / 4 + FRONT, size * 0.27, up + 1.8)]), 0.07));
  pilot(kit, [0, up + 0.55, 0.1]);
  kit.group({ at: [0, y, 0], scale: size }, () => {
    for (const [name, geometry] of envelope(0)) kit.mesh('waiting', geometry, undefined, { shade: name % 3 === 1 ? 1.1 : 0.96, lit: 'waiting' });
  });
  kit.group({ at: [0, y, 0], tilt: FACING.tilt }, () => {
    const on = ([x, y]) => [x, y, Math.sqrt(Math.max(0, size * size - x * x - y * y)) * 1.06 + 0.12];
    const hook = [[-0.86, 0.72], [-0.72, 1.22], [-0.3, 1.52], [0.24, 1.5], [0.68, 1.16], [0.76, 0.64], [0.5, 0.2], [0.14, -0.1], [0, -0.42], [0, -0.72]].map(([x, y]) => on([x * 1.1, y * 1.1 + 0.1]));
    kit.mesh('mark', wires([hook], 0.46, 6));
    for (const end of [hook[0], hook.at(-1), on([0, -1.42])]) kit.ball('mark', end[1] < -1 ? 0.31 : 0.23, end, { detail: 1, smooth: true });
  });
  return y + size;
}

/** Garlands from the crown to the edge of the berth, for a craft that is ready to leave. */
function dress(kit, top) {
  const ropes = [];
  const flags = [];
  for (let i = 0; i < 6; i++) {
    const turn = ((i + 0.5) / 6) * TAU;
    const rope = line(9, t => { const [x, , z] = spot(turn, 4.1 * t ** 0.85); return [x, mix(top, 0.35, t) - 1.5 * Math.sin(t * Math.PI), z]; });
    ropes.push(rope);
    for (let k = 2; k < 9; k++) {
      const [x, y, z] = rope[k];
      const [ax, , az] = spot(turn + Math.PI / 2, 0.36);
      flags.push([[x - ax, y, z - az], [x + ax, y, z + az], [x, y - 0.85, z]]);
    }
  }
  kit.mesh('gold', wires(ropes, 0.07));
  kit.mesh('ready', plates(flags), undefined, { lit: 'ready' });
  kit.group({ at: [0, top + 0.75, 0], tilt: FACING.tilt }, () => kit.mesh('ready', star(5, 0.95, 0.44, 0.3), undefined, { lit: 'ready' }));
}

export function hall(kit, { level, busy, state }) {
  const kind = kit.pick([0, 1, 2]);
  const cloths = kit.pick(CLOTHS);
  const leaves = state === 'ready';
  const awake = busy || leaves;
  const fly = part => {
    if (state === 'waiting') return caller(part);
    const top = KINDS[kind](part, cloths, { level, lit: awake, awake, up: awake ? 1.15 : 0.3 });
    if (leaves) dress(part, top);
    return top;
  };
  const place = { at: MIDDLE, turn: FRONT };
  // Whoever has nothing to do does not move either.
  if (!busy && state !== 'waiting') kit.group(place, fly);
  else kit.moving(place, fly, (craft, seconds) => {
    craft.position.y = 0.24 * Math.sin(seconds * 0.8);
    craft.rotation.z = 0.025 * Math.sin(seconds * 0.53);
  });
}
