// The middle of town: the first terminal, as large as a house, with the orc in
// it. Gary and Sheila sit at its keyboard. Each run that merged today fills one
// more block of the bar under its face, up to 16 of them.
import { block, dots, drum, FAINT, floor, front, FRONT, halo, keyboard, monitor, SIGNS, TURN } from './craft.js';
import { LIDS, PORTRAIT, SPARKLE, typist } from './folk.js';
import { tree } from './wilds.js';

/** How large one dot of the portrait is, and how many blocks the bar has. */
const [DOT, BLOCKS] = [0.137, 16];
/** How high the desk is, and how far it stands in front of whoever types. */
const [DESKTOP, REACH] = [0.74, 0.98];

/** What the great screen shows. */
function portrait(kit, [w, h], done) {
  const [low, tall] = [h - PORTRAIT.length * DOT - 0.12, PORTRAIT.length * DOT];
  kit.group({ at: [0, low, 0.02] }, () => {
    dots(kit, 'beam', PORTRAIT, DOT, [0, 0, 0], { glow: 1 });
    dots(kit, 'text', SPARKLE, DOT, [0, 0, 0.01], { glow: 1 });
    // It blinks now and then, and sometimes twice.
    kit.moving({ at: [0, tall - 4 * DOT, 0.02] }, lids => dots(lids, 'beam', LIDS, DOT, [0, -3 * DOT, 0], { glow: 1 }), (lids, t) => {
      const beat = t % 7.3;
      lids.scale.y = beat < 0.16 || (beat > 0.42 && beat < 0.54) ? 1 : 0.001;
    });
  });
  const each = (w - 0.5) / BLOCKS;
  for (let i = 0; i < BLOCKS; i++) {
    const full = i < done;
    front(kit, full ? 'gold' : FAINT, [each * 0.7, 0.2], [(i + 0.5) * each - (w - 0.5) / 2, 0.14, 0.02], full ? { glow: 1 } : { shade: 0.7 });
  }
}

export function landmark(kit, { done }) {
  kit.shade([8, 8], [0, 0.03, 0], 0.3);
  kit.group({ turn: FRONT }, () => {
    drum(kit, 'roof', [2.9, 0.14], [0, 0, 0], { sides: 8 });
    for (const [x, z, size] of [[-1.5, -4.7, 1.5], [1.7, -4.5, 1.3], [-3.6, -3.7, 1.05], [3.7, -3.6, 1.15]]) kit.group({ at: [x, 0, z] }, () => tree(kit, size, 1));
    // The computer, and the monitor on top of it.
    block(kit, 'roof', [4.9, 1.24, 2.9], [0, 0.14, -1.42]);
    for (const side of [-1, 1]) for (const [y, wide] of [[0.98, 0.9], [0.74, 0.9], [0.4, 0.3]]) front(kit, y > 0.5 ? 'tube' : 'gold', [wide, 0.12], [side * 1.86, y, 0.04], y > 0.5 ? {} : { glow: 1 });
    monitor(kit, [4.7, 4, 2.8], [0, 1.4, -1.5], true, { glass: 'tube', draw: size => portrait(kit, size, done) });
    // The prompt stamped into the lid.
    kit.group({ at: [0, 5.41, -0.43], tilt: -TURN }, () => {
      dots(kit, 'pen', SIGNS.prompt, 0.15, [-0.23, 0, 0]);
      front(kit, 'pen', [0.54, 0.15], [0.34, 0, 0]);
    });

    for (const side of [-1, 1]) {
      kit.group({ at: [side * 0.98, 0.14, 0.62], turn: side * -0.1, scale: 0.94 }, () => typist(kit, side > 0, [DESKTOP, REACH]));
      block(kit, 'wall', [0.22, 0.56, 0.84], [side * 1.7, 0.14, 1.5]);
    }
    block(kit, 'roof', [3.9, 0.14, 1.06], [0, 0.7, 1.5]);
    keyboard(kit, [3.3, 0.84], [0, 0.84, 1.52]);
    floor(kit, FAINT, [2.6, 0.07], [0, 0.15, 2.2]);
    kit.light('light', 5, [0, 1.4, 1.2], { strength: 0.26, day: 0 });
  });
  halo(kit, 'light', [-1, 3.6, -1], { strength: 0.6, day: 0 });
}
