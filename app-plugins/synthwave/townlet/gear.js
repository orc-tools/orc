// What makes the music: cassettes, speakers, keys and meters. Everything faces
// +z. What stands does so on y = 0, and what hangs on a wall is around its middle.
import { both, plate, TAU, TURN } from './neon.js';

/** A cassette, 1.15 wide. */
export function cassette(kit, label) {
  kit.box('tape', [1.15, 0.74, 0.16], [0, 0, 0], { round: 0.04 });
  kit.box('white', [1, 0.42, 0.03], [0, 0.24, 0.08]);
  kit.box(label, [1, 0.13, 0.035], [0, 0.5, 0.082], { glow: 0.36 });
  kit.box(label, [1, 0.06, 0.035], [0, 0.26, 0.082], { glow: 0.36 });
  kit.box('jet', [0.7, 0.2, 0.05], [0, 0.34, 0.08]);
  both(side => {
    kit.post('white', [0.08, 0.03], [side * 0.21, 0.44, 0.105], { tilt: TURN, sides: 8, glow: 0.4 });
    kit.post('jet', [0.04, 0.01], [side * 0.21, 0.44, 0.135], { tilt: TURN, sides: 6 });
  });
  plate(kit, 'tape', [[-0.38, 0], [0.38, 0], [0.32, 0.17], [-0.32, 0.17]], 0.05, [0, 0, 0.08], { shade: 1.3 });
}

/** The cone of a speaker, with a neon tube around it. */
export function speaker(kit, radius, at, on, tint = 'pink') {
  kit.group({ at, scale: radius, tilt: TURN }, () => {
    kit.post('jet', [1, 0.1], [0, 0, 0], { sides: 14 });
    kit.ring(tint, [1.06, 0.16], [0, 0.09, 0], { sides: 14, lit: on && tint });
    kit.post('metal', [0.81, 0.12, 0.62], [0, 0.1, 0], { sides: 14 });
    kit.post('dark', [0.64, 0.04], [0, 0.2, 0], { sides: 14 });
    kit.post('chrome', [0.3, 0.12, 0.18], [0, 0.24, 0], { sides: 8 });
  });
}

/** The lights of a meter, from the lowest to the loudest. */
const LOUD = ['violet', 'pink', 'pink', 'orange', 'yellow'];

/** A row of bars that rise and fall while someone is at work: the lower lights stay on, and the upper ones come and go. */
export function meter(kit, [wide, tall], at, on, bars = 7) {
  kit.group({ at }, () => {
    kit.box('dark', [wide + 0.16, tall + 0.14, 0.06], [0, -tall / 2 - 0.07, 0]);
    const [w, h] = [wide / bars, tall / LOUD.length];
    for (let i = 0; i < bars; i++) {
      const high = 2 + Math.round((Math.sin(i * 2.4 + 1) * 0.5 + 0.5) * (LOUD.length - 2));
      for (let k = 0; k < high; k++) {
        const still = k < high - 2;
        kit.box(on ? LOUD[k] : 'glass', [w * 0.72, h * 0.66, 0.04], [(i - (bars - 1) / 2) * w, (k + 0.17) * h - tall / 2, 0.04], on ? { glow: 1, ...(!still && { blink: 0.22 + ((i * 5 + k) % 4) * 0.07 }) } : { shade: 0.8 });
      }
    }
  });
}

/** Piano keys. Their front is at z = 0 and they reach `deep` behind it. While somebody plays, some of them light up. */
export function keys(kit, wide, at, on, { deep = 0.5, count = Math.round(wide / 0.24) } = {}) {
  kit.group({ at }, () => {
    const w = wide / count;
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * w;
      const played = on && kit.chance(0.3);
      kit.box('ivory', [w * 0.88, 0.08, deep], [x, 0, -deep / 2]);
      if (played) kit.box(kit.pick(['pink', 'violet', 'yellow']), [w * 0.88, 0.03, deep * 0.5], [x, 0.075, -deep * 0.26], { glow: 1.1, blink: kit.random(0.12, 0.26) });
      if (i < count - 1 && [1, 1, 0, 1, 1, 1, 0][i % 7]) kit.box('dark', [w * 0.52, 0.09, deep * 0.56], [x + w / 2, 0.06, -deep * 0.72]);
    }
  });
}

/** A spool of tape that lies flat. */
export function spool(kit, radius) {
  kit.post('dark', [radius, 0.05], [0, 0, 0], { sides: 14 });
  kit.ring('pink', [radius, 0.1], [0, 0.06, 0], { sides: 14, lit: 'pink' });
  for (let i = 0; i < 3; i++) kit.group({ turn: (i / 3) * TAU }, () => kit.box('metal', [radius * 0.3, 0.07, radius * 0.86], [0, 0.03, radius * 0.45], { shade: 1.1 }));
  kit.post('white', [radius * 0.24, 0.12], [0, 0.03, 0], { sides: 6 });
}

/** A knob with a mark on it, on a wall. */
export function knob(kit, radius, at, color = 'metal') {
  kit.post(color, [radius, 0.1], at, { tilt: TURN, sides: 9 });
  kit.box('dark', [radius * 0.24, radius * 0.9, 0.03], [at[0], at[1], at[2] + 0.1]);
}
