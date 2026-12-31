// A whale that swims through the air around the cloud, with stars on its back.
import { line, mix, once, plates, spot, surface, TAU, wires } from './craft.js';

const LONG = 4.6;
/** How thick it is from its nose, at 0, to its tail, at 1. */
const thick = t => (t ** 0.5 * (1 - t) ** 1.15) / 0.363;
/** Its back rises towards the tail. */
const bend = t => 0.9 * t * t;
/** A spot on its skin. It looks along +z, and `turn` runs from its back over its left side to its belly. */
const skin = (turn, t) => {
  const [wide, high] = [1.55 * thick(t) + 0.1, (Math.cos(turn) < 0 ? 1.15 : 1.4) * thick(t) + 0.14];
  return [-Math.sin(turn) * wide, bend(t) + Math.cos(turn) * high, mix(LONG, -LONG, t)];
};

const body = () => once('whale', () => surface((u, v) => skin(u * TAU, v), {
  across: 20, along: 22,
  kind: (i, j) => { const up = Math.cos(((i + 0.5) / 20) * TAU); return up > 0.25 ? 0 : up > -0.3 ? 1 : (i + (j > 11 ? 1 : 0)) % 2 && j < 12 ? 3 : 2; },
}));

function tail(kit) {
  const half = side => [[[0, 0, 0.5], [side * 0.85, 0.05, 0.25], [side * 1.95, 0.22, -0.95], [side * 1.0, 0.06, -0.72], [0, 0, -0.42]]];
  kit.mesh('whale.0', plates([-1, 1].flatMap(half)));
}

/** @param {(seconds: number) => number[]} way where it is on its round, as [x, y, z] */
export function whale(kit, way) {
  kit.moving({ at: [0, 0, 0] }, fish => {
    for (const [tone, geometry] of body()) fish.mesh(`whale.${tone}`, geometry, undefined, tone > 1 ? { lit: 'whaleglow' } : {});
    // The stars on its back, some of them joined to a sign.
    const stars = Array.from({ length: 46 }, () => [fish.random(-1.15, 1.15), fish.random(0.08, 0.86)]);
    for (const [turn, t] of stars) fish.ball(fish.pick(['dust.0', 'dust.0', 'dust.1', 'dust.3']), fish.random(0.035, 0.1), skin(turn, t), { detail: 0, glow: 1 });
    const signs = [[[0.5, 0.16], [0.2, 0.24], [0.45, 0.34], [0.1, 0.42], [0.35, 0.52]], [[-0.3, 0.2], [-0.6, 0.3], [-0.25, 0.38], [-0.5, 0.5], [-0.15, 0.6], [-0.3, 0.7]]];
    fish.mesh('dust.3', wires(signs.map(sign => sign.map(([turn, t]) => skin(turn, t).map((v, axis) => v + (axis === 1 ? 0.04 : 0)))), 0.035), undefined, { glow: 1 });
    for (const [turn, t] of signs.flat()) fish.ball('dust.0', 0.12, skin(turn, t), { detail: 1, glow: 1 });
    for (const side of [-1, 1]) {
      fish.ball('eye', 0.13, skin(side * 1.75, 0.17), { detail: 1, smooth: true });
      const [x, y, z] = skin(side * 1.9, 0.33);
      fish.mesh('whale.1', plates([[[x, y, z + 0.5], [x + side * -1.1, y - 0.35, z + 0.1], [x + side * -2.0, y - 0.35, z - 1.2], [x + side * -1.0, y - 0.25, z - 0.85], [x, y, z - 0.45]]]));
    }
    fish.moving({ at: [0, bend(0.97), -LONG * 0.94] }, tail, (part, seconds) => { part.rotation.x = 0.42 * Math.sin(seconds * 1.7); });
    // It leaves a trail of stardust.
    for (let i = 0; i < 26; i++) {
      const t = fish.random();
      fish.ball(fish.pick(['dust.0', 'dust.1', 'dust.2', 'dust.3']), mix(0.09, 0.03, t), [fish.random(-0.5, 0.5) * (1 + t), 0.8 + fish.random(-0.4, 0.4) * (1 + t), -LONG - 0.6 - t * 6], { detail: 0, glow: 1 });
    }
  }, (fish, seconds) => {
    const [x, y, z] = way(seconds);
    const [ax, , az] = way(seconds + 0.5);
    fish.position.set(x, y + 0.55 * Math.sin(seconds * 0.5), z);
    fish.rotation.set(-0.07 * Math.cos(seconds * 0.5), Math.atan2(ax - x, az - z), 0.1, 'YXZ');
  });
}

/** Starlight that runs over the edge of the cloud and down to the sea. @param {number} drop how far down that is */
export function fall(kit, drop) {
  const stripes = 9;
  // It starts inside the cloud, so nobody sees where it comes from.
  const at = (share, t) => [mix(-1, 1, share) * mix(1, 1.45, t), -drop * t ** 1.9, 5 * Math.sqrt(t)];
  for (let i = 0; i < stripes; i++) {
    const rows = line(12, t => [at(i / stripes, t), at((i + 1) / stripes, t)]);
    const strips = rows.slice(1).map(([left, right], k) => [rows[k][0], left, right, rows[k][1]]);
    kit.mesh(i % 3 === 1 ? 'fall.0' : i % 3 ? 'fall.1' : 'fall.2', plates(strips), undefined, { lit: `fall.${i % 3}`, clear: 0.18 + 0.1 * Math.abs(i - 4) });
  }
  for (let i = 0; i < 18; i++) kit.smoke(kit.pick(['dust.0', 'dust.1', 'dust.3']), at(kit.random(), mix(0.2, 0.85, i / 17)), { size: kit.random(0.05, 0.12), height: -drop * 0.3, count: 2, speed: kit.random(0.2, 0.34), glow: 1 });
  const foot = at(0.5, 1);
  for (let i = 0; i < 6; i++) {
    const [x, , z] = spot((i / 6) * TAU, 1);
    const r = kit.random(0.5, 0.8);
    kit.ball('puff', [r, r * 0.8, r], [foot[0] + x * 1.25, foot[1] + 0.1, foot[2] + z * 0.8], { detail: 2, smooth: true });
  }
  kit.pulse('fall.2', 3.4, [foot[0], foot[1] + 0.06, foot[2]]);
  kit.light('fall.1', 6, foot, { strength: 1.1, day: 0.2 });
}
