// Who lives where nobody works: sheep that are half cloud themselves, and
// trees of candyfloss.
import { FRONT, mix, spot, TAU } from './craft.js';

function sheep(kit) {
  const wool = kit.pick(['wool.0', 'wool.0', 'wool.1', 'wool.2']);
  kit.group({ scale: kit.random(1.15, 1.45), turn: kit.random(-0.9, 0.9) + FRONT }, () => {
    kit.ball(wool, [0.5, 0.44, 0.62], [0, 0.66, 0], { detail: 2, smooth: true });
    for (let i = 0; i < 7; i++) kit.ball(wool, 0.27, [Math.sin(i * 2.4) * 0.34, 0.74 + Math.cos(i * 1.7) * 0.18, mix(-0.5, 0.48, i / 6)], { detail: 1, smooth: true });
    for (const [x, z] of [[-0.24, 0.32], [0.24, 0.32], [-0.24, -0.34], [0.24, -0.34]]) kit.post('face', [0.08, 0.36], [x, 0, z], { sides: 5 });
    const low = kit.chance(0.4) ? 0.34 : 0;
    kit.group({ at: [0, 0.86 - low, 0.72], tilt: low }, () => {
      kit.ball('face', [0.2, 0.25, 0.26], [0, 0, 0], { detail: 2, smooth: true });
      kit.ball(wool, [0.2, 0.13, 0.17], [0, 0.23, -0.06], { detail: 1, smooth: true });
      for (const side of [-1, 1]) kit.ball('face', [0.17, 0.055, 0.09], [side * 0.26, 0.1, -0.05], { detail: 1, lean: -side * 0.35 });
    });
  });
}

function tree(kit, size) {
  const floss = kit.pick([0, 1, 2]);
  kit.post('stick', [0.13 * size, 1.5 * size, 0.09 * size], [0, 0, 0], { sides: 6 });
  for (let i = 0; i < 8; i++) {
    const [x, , z] = spot(i * 2.4, 0.5 * size * Math.sqrt(1 - Math.abs(i - 3) / 5.5));
    kit.ball(`floss.${floss}`, size * kit.random(0.52, 0.72), [x, (1.35 + i * 0.2) * size, z], { detail: 2, smooth: true, shade: mix(0.94, 1.06, i / 7) });
  }
}

/** @param {{ room: number }} spot */
export function wild(kit, { room }) {
  if (room > 1.5) {
    for (const [turn, far, size] of [[0, 0.5, 1.25], [2.3, 1.45, 0.9], [4.1, 1.5, 0.72]]) kit.group({ at: spot(turn + kit.random(0, TAU / 6), far) }, () => tree(kit, size * kit.random(0.9, 1.1)));
  } else if (kit.chance(0.55)) sheep(kit);
  else if (kit.chance(0.4)) tree(kit, room * 0.72);
}
