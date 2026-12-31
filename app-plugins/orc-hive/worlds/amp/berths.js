// What a craft is moored to: a round piece of the night sky with a star on it,
// which has the colour of whatever its run is up to.
import { FRONT, star } from './craft.js';

const SIGNS = { waiting: 'waiting', ready: 'ready', merging: 'ready', deploying: 'ready', failed: 'failed' };

/** @param {{ state: string, busy: boolean }} place */
export function berth(kit, { state, busy }) {
  const sign = SIGNS[state];
  kit.post('night.1', [2.75, 0.62, 2.7], [0, -0.5, 0], { sides: 36 });
  kit.post('night.2', [2.45, 0.02], [0, 0.12, 0], { sides: 36 });
  kit.ring('gold', [2.72, 0.17], [0, 0.12, 0], { sides: 36 });
  kit.group({ at: [0, 0.15, 0], turn: FRONT }, () => {
    kit.group({ turn: Math.PI / 8 }, () => kit.mesh('night.0', star(8, 1.55, 0.7, 0.03), undefined, { tilt: -Math.PI / 2 }));
    kit.mesh(sign ?? 'star', star(8, 2.2, 0.62, 0.05), [0, 0.03, 0], { tilt: -Math.PI / 2, lit: sign ?? (busy && 'light') });
  });
  if (sign || busy) kit.light(sign ?? 'light', 6, [0, 0.4, 0], { strength: 2.6, day: 0.12 });
}
