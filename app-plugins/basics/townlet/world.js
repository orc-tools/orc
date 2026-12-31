// Basics: a paper model on a desk, in paper, ink and one accent. Each run gets
// a pad of its own and builds on it with folded card. Wood, brass and lamplight
// aside, any other colour stands for a state, so the states stand out.
import { ground, keepsake, landmark, landscapes, verge, wild } from './desk.js';
import { home, roamer, wagon, worker } from './folk.js';
import { halls, plans } from './halls.js';
import { bunting, flag, ruin, ruler, signal, site, tower, works } from './states.js';
import { tones } from './tones.js';

function building(kit, kind, { level, busy }) {
  kit.shade([5.4, 5], [0.2, 0.03, 0.2], 0.44);
  halls[kind](kit, level, busy);
  if (busy) {
    kit.light('light', 4, [0.6, 1, 2.1], { strength: 0.7, day: 0 });
    kit.light('light', 3.6, [2.2, 1, 0], { strength: 0.6, day: 0 });
  }
}

// Agents has smaller pages, with a verge in place of the pop-up.
export const agents = {
  scale: 1.16, monument: 1.08, verge,
  ground: kit => ground(kit, { miniature: true }),
  hall: (kit, place) => building(kit, kit.pick([0, 1, 2]), place),
};

export default color => ({
  shape: 'square',
  around: 'land',
  air: 'none',
  travel: { wagon: 'road', roamer: 'air' },
  light: { from: [-0.66, 0.72, 0.37], sun: 1.16, sky: 0.91 },
  look: { edges: { color: 'edge', width: 1, strength: 0.24 }, clouds: 0.25 },
  ...tones(color('--accent')),
  parts: {
    ground, wild, landmark, keepsake, site, works, tower, signal, bunting, flag, ruin, home, worker, wagon, roamer,

    /** A ruler from one page to the next. */
    bridge: (kit, { length }) => ruler(kit, 1.05, [-0.7, length + 0.7], 0.02),

    hall(kit, place) {
      // Townlet seeds the hall from the run, the page from its coordinates.
      // Choose both parts of the pop-up before branching on state or level.
      const family = kit.pick([0, 1, 2]);
      const landscape = kit.pick(landscapes);
      const kind = family + kit.pick([0, 3]);
      if (place.state === 'planning') {
        plans[kind](kit);
        kit.light('planning', 6, [0.8, 1, 0.8], { strength: 0.4, day: 0 });
        return;
      }
      kit.group(landscape(kit), () => building(kit, kind, place));
    },
  },
});
