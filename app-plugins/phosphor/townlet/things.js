// Things that turn up all over town: the disk that everything ends up on, and
// the bugs.
import { block, blob, disc, dots, front, SIGNS, wire } from './craft.js';

/** A floppy disk that stands upright and faces +z, `size` wide. `ink` is what somebody wrote on its label with. */
export function floppy(kit, color, size, at = [0, 0, 0], { sign = SIGNS.tick, ink = color, lit = false, ...place } = {}) {
  const shine = lit ? { lit: color } : {};
  kit.group({ at, ...place, scale: size }, () => {
    block(kit, color, [1, 1, 0.12], [0, 0, 0], shine);
    front(kit, 'roof', [0.52, 0.32], [0.04, 0.67, 0.065]);
    front(kit, 'tube', [0.13, 0.22], [0.16, 0.72, 0.07]);
    front(kit, 'ground', [0.76, 0.5], [0, 0.05, 0.065]);
    dots(kit, ink, sign, 0.4 / sign[0].length, [0, 0.13, 0.075], shine);
  });
}

/** A bug as large as a dog. It looks to +z. */
export function bug(kit, { color = 'roof', pen = 'pen', eyes = 'text' } = {}) {
  for (const side of [-1, 1]) {
    for (const [z, out] of [[0.3, 0.2], [0, 0], [-0.3, -0.24]]) wire(kit, pen, [[[side * 0.24, 0.26, z * 0.7], [side * 0.5, 0.36, z + out * 0.4], [side * 0.66, 0.02, z + out]]], 0.05, { glow: 1 });
    wire(kit, pen, [[[side * 0.08, 0.42, 0.52], [side * 0.2, 0.62, 0.72]]], 0.04, { glow: 1 });
  }
  blob(kit, color, [0.36, 0.27, 0.46], [0, 0.3, -0.06], { pen });
  blob(kit, color, [0.23, 0.2, 0.2], [0, 0.3, 0.46], { pen });
  wire(kit, pen, [[[0, 0.56, 0.24], [0, 0.585, -0.06], [0, 0.5, -0.38]]], 0.045, { glow: 1 });
  for (const side of [-1, 1]) kit.group({ at: [side * 0.1, 0.34, 0.65] }, () => disc(kit, eyes, [0, 0.055], [0, 0, 0], { glow: 1 }, 8));
}
