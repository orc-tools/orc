// What stands above the cloud and in its middle: the moon that rises behind it,
// and a pool where the night stays all day.
import { ease, FRONT, mix, once, plates, spot, star, surface, wires } from './craft.js';

/** Turned like this, something upright looks straight at the viewer. */
export const FACING = { turn: FRONT, tilt: -0.6 };

/** How many colours the moon has, from its dark edge to where it is brightest. */
export const MOON = 10;

/** A crescent as thick as an arm. Its open side looks to the right. */
const crescent = () => once('crescent', () => {
  // The bite is a smaller circle that lies a little aside.
  const [far, bite, aside] = [6.2, 5.0, 2.7];
  const horn = Math.acos((bite ** 2 - far ** 2 - aside ** 2) / (2 * far * aside)) - 0.03;
  const bands = 16;
  return surface((u, v) => {
    const turn = mix(-horn, horn, v);
    const inner = Math.sqrt(bite ** 2 - (aside * Math.sin(turn)) ** 2) - aside * Math.cos(turn);
    const half = Math.max(0.02, (far - inner) / 2);
    // Only the side that anybody sees, from its outer edge to its inner one.
    const a = mix(-0.35, Math.PI + 0.35, u);
    const out = (far + inner) / 2 + Math.cos(a) * half;
    return [-Math.cos(turn) * out, -Math.sin(turn) * out, Math.sin(a) * half * 0.7];
  }, { across: bands, along: 40, kind: i => Math.round(ease(-1, 4, i) * ease(bands + 1, 5, i) * (MOON - 1)) });
});

export function moon(kit) {
  kit.group(FACING, () => {
    for (const [bright, geometry] of crescent()) kit.mesh(`moon.${bright}`, geometry, undefined, { lit: `moonglow.${bright}` });
    // Stars hang from its upper horn, like from a cradle.
    for (const [x, from, to, size] of [[1.6, 5.4, 1.2, 1.25], [-0.6, 5.0, 3.0, 0.6], [2.9, 4.6, 3.2, 0.5]]) {
      kit.mesh('gold', wires([[[x, from, 0], [x, to, 0]]], 0.06));
      kit.mesh('star', star(5, size, size * 0.46, size * 0.34), [x, to - size * 0.8, 0], { lit: `moonglow.${MOON - 1}` });
    }
  });
}

/** One arm of the galaxy, from its middle outwards, as wide as `wide` says there. */
const arm = (turn, wide, y) => {
  const at = (share, side) => {
    const far = mix(0.2, 3.75, share ** 0.85) + side * wide * Math.sin(share * Math.PI) ** 0.7;
    return spot(turn + mix(0.2, 3.75, share ** 0.85) * 1.15, far, y);
  };
  return Array.from({ length: 26 }, (_, i) => [[i, -1], [i, 1], [i + 1, 1], [i + 1, -1]].map(([k, side]) => at(k / 26, side)));
};

/** A pool of night in the cloud, with a galaxy that turns in it. */
export function pool(kit) {
  for (const [i, far] of [4.7, 4.4, 4.05, 3.7, 3.3].entries()) kit.post(`night.${i}`, [far, 0.04 + i * 0.012, far], [0, 0, 0], { sides: 48 });
  kit.moving({ at: [0, 0.14, 0] }, disc => {
    for (const [i, [color, wide]] of [['dust.3', 0.78], ['dust.2', 0.46], ['dust.1', 0.2]].entries()) {
      disc.mesh(color, plates([0, 1].flatMap(k => arm(k * Math.PI, wide, i * 0.012))), undefined, { glow: 1, clear: [0.72, 0.62, 0.5][i] });
    }
    for (let i = 0; i < 230; i++) {
      const share = disc.random() ** 0.7;
      const far = mix(0.2, 3.75, share);
      const turn = (i % 2) * Math.PI + far * 1.15;
      const [x, , z] = spot(turn, far + disc.random(-1, 1) * 0.62 * disc.random());
      disc.ball(`dust.${disc.pick([0, 0, 1, 2, 3])}`, disc.random(0.028, 0.075), [x, 0.06, z], { detail: 0, glow: 1 });
    }
    disc.ball('dust.1', [0.52, 0.2, 0.52], [0, 0, 0], { detail: 2, smooth: true, glow: 1, clear: 0.45 });
    disc.ball('dust.0', [0.3, 0.2, 0.3], [0, 0.02, 0], { detail: 2, smooth: true, glow: 1 });
  }, (disc, seconds) => {
    disc.rotation.y = seconds * 0.05;
  });
  kit.light('dust.3', 9, [0, 0.4, 0], { strength: 1.6, day: 0.1 });
  kit.light('dust.2', 2, [0, 0.9, 0], { strength: 0.6, day: 0.35, halo: 2.8 });
}
