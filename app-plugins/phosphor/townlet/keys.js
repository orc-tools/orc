// Where the crew lives: a row of keys along the front of a plot, which makes a
// keyboard of it. Each has a line and a letter in the colour of whoever lives
// there, and both shine while they are at work.
import { FAINT, front, key, SIGNS } from './craft.js';

const LETTERS = ['prompt', 'dollar', 'hash', 'star', 'slash', 'brace'].map(name => SIGNS[name]);

/** How wide a key is, how high, and how far its walls lean in. */
const [WIDE, HIGH, LEAN] = [1.16, 0.74, 0.17];

export function home(kit, { index, awake }) {
  kit.box('roof', [WIDE + 0.24, 0.07, WIDE + 0.24]);
  key(kit, 'wall', [WIDE, HIGH], [0, 0.05, 0], { pen: awake ? 'crew' : FAINT, ink: awake ? 'crew' : FAINT, sign: LETTERS[index % LETTERS.length], on: awake });
  // The way in, on the wall that leans back.
  kit.group({ at: [0, 0.07, WIDE / 2 + 0.012], tilt: -LEAN }, () => {
    front(kit, awake ? 'crew' : FAINT, [0.4, 0.5], [0, 0, 0], awake ? { glow: 0.9 } : {});
    front(kit, awake ? 'text' : 'tube', [0.29, 0.43], [0, 0, 0.012], awake ? { glow: 0.8 } : {});
  });
  if (awake) kit.light('crew', 1.5, [0, 0.5, 0.8], { strength: 0.32, day: 0.04 });
}
