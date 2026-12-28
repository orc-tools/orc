// Basics: a paper model on a desk, in paper, ink and one accent. Each run gets
// a pad of its own and builds on it with folded card. Bare wood and lamplight
// aside, any other colour stands for a state, so the states stand out.
import { ground, keepsake, landmark, verge, wild } from './desk.js';
import { home, roamer, wagon, worker } from './folk.js';
import { halls, plans } from './halls.js';
import { bunting, flag, ruin, ruler, signal, site, tower, works } from './states.js';
import { tones } from './tones.js';

export const agents = { scale: 1.16, monument: 1.08, verge };

export default color => ({
  shape: 'square',
  around: 'land',
  air: 'none',
  travel: { wagon: 'road', roamer: 'air' },
  light: { from: [-0.62, 0.62, 0.42], sun: 1.1, sky: 0.95 },
  look: { edges: { color: 'edge', width: 1.1, strength: 0.4 }, clouds: 0.3 },
  ...tones(color('--accent')),
  parts: {
    ground, wild, landmark, keepsake, site, works, tower, signal, bunting, flag, ruin, home, worker, wagon, roamer,

    /** A ruler from one page to the next. */
    bridge: (kit, { length }) => ruler(kit, 1.05, [-0.7, length + 0.7], 0.02),

    hall(kit, { level, busy, state }) {
      const kind = kit.pick([0, 1, 2]);
      kit.shade([5.4, 5], [0.2, 0.03, 0.2], 0.3);
      if (state === 'planning') {
        plans[kind](kit);
        kit.light('planning', 6, [0.8, 1, 0.8], { strength: 0.4, day: 0 });
        return;
      }
      halls[kind](kit, level, busy);
      if (busy) {
        kit.light('light', 4.6, [0.6, 1, 2.6], { strength: 0.75, day: 0 });
        kit.light('light', 4.2, [2.7, 1, 0], { strength: 0.65, day: 0 });
      }
    },
  },
});
