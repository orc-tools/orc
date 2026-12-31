// What says how a run is doing, besides its craft: comets around one that
// leaves, and a thunderstorm over the wreck of one that failed.
import { skin, SMALL } from './cloud.js';
import { ease, FRONT, line, mix, once, plates, spot, surface, TAU, wires } from './craft.js';
import { FACING } from './sky.js';

/** The middle of a berth, from where Townlet puts what stands on it. */
const MIDDLE = [0.8, 0, 0.8];
export const STORM = 28;

/** While its work goes out, comets circle a craft and sparks go up with it. */
export function works(kit) {
  kit.group({ at: MIDDLE }, () => {
    for (let i = 0; i < 7; i++) kit.smoke('ready', spot((i / 7) * TAU, 2.5, 0.3), { size: 0.1, height: 8.5, count: 3, speed: 0.22, glow: 1 });
    kit.moving({ at: [0, 5.2, 0] }, ring => {
      for (let i = 0; i < 3; i++) {
        const turn = (i / 3) * TAU;
        ring.ball('ready', 0.3, spot(turn, 3.7), { glow: 1, detail: 1, smooth: true });
        ring.mesh('ready', wires([line(12, t => spot(turn - t * 1.25, 3.7))], t => mix(0.42, 0.03, t)), undefined, { glow: 1 });
      }
    }, (ring, seconds) => {
      ring.rotation.set(0.34 * Math.sin(seconds * 0.4), seconds * 1.1, 0.34 * Math.cos(seconds * 0.4));
    });
  });
}

const storm = () => once('storm', () => skin(SMALL, { cell: 0.3, shades: STORM, turn: FRONT, paint: (x, y, z, up) => ease(-1.6, 2, y + up * 0.8) }));

/** The skin of a balloon without air: it lies in folds. */
const wreck = () => once('wreck', () => surface((u, v) => {
  const turn = u * TAU;
  const far = v * 2.3 * (1 + 0.13 * Math.sin(turn * 3 + 1) + 0.07 * Math.sin(turn * 7));
  return spot(turn, far, 0.12 + (1 - v * v) * (0.75 + 0.22 * Math.sin(turn * 5 + v * 3)) + 0.12 * Math.sin(turn * 9) * v);
}, { across: 18, along: 5, fine: [2, 1], both: true, kind: i => i % 2 }));

/** What is left when a thread fails. While it is cleared the storm has passed. */
export function ruin(kit, { state }) {
  kit.group({ at: MIDDLE, turn: FRONT }, () => {
    const cloth = kit.pick(['coral', 'sea', 'violet', 'azure']);
    kit.group({ at: [0.5, 0.1, -0.2] }, () => { for (const [i, geometry] of wreck()) kit.mesh(i ? 'cream.1' : `${cloth}.1`, geometry); });
    kit.group({ at: [-1.65, 0.62, 0.8], lean: 1.15, turn: 0.5 }, () => {
      kit.box('wicker', [1.1, 0.75, 1.1], [0, 0, 0], { round: 0.16 });
      kit.box('gold', [1.24, 0.15, 1.24], [0, 0.68, 0], { round: 0.07 });
    });
    if (state !== 'failed') return;
    kit.group({ at: [0, 6.1, 0] }, () => storm().forEach((geometry, i) => geometry && kit.mesh(`storm.${i}`, geometry, undefined, { lit: i < STORM / 3 && `stormglow.${i}` })));
    kit.group({ at: [0.15, 3.9, 1], tilt: FACING.tilt }, () => {
      const bolt = [[[0.1, 1.5], [0.75, 1.5], [0.2, 0.25], [-0.55, 0.15]], [[-0.1, 0.4], [0.75, 0.4], [-0.75, -1.9], [-0.05, -0.15]]];
      kit.mesh('failed', plates(bolt.map(shape => shape.map(([x, y]) => [x, y, 0]))), undefined, { glow: 1 });
      // Now and then it flashes.
      kit.mesh('flash', plates(bolt.map(shape => shape.map(([x, y]) => [x * 0.62 + 0.04, y * 0.9, 0.06]))), undefined, { glow: 1, blink: 0.4 });
    });
    for (let i = 0; i < 11; i++) kit.smoke('rain', [kit.random(-2.3, 2.3), 5.3, kit.random(-0.7, 1.1)], { size: 0.065, height: -5, count: 3, speed: kit.random(0.55, 0.8), glow: 0.8 });
    kit.light('failed', 4.5, [0, 0.4, 0], { strength: 1.1, day: 0.25 });
    kit.light('failed', 1.2, [0, 4.2, 1.2], { strength: 0.35, halo: 3.2, day: 0.4 });
  });
}

/** Asks to be noticed. The craft itself says what for. */
export function signal(kit) {
  // From where Townlet puts it back to the middle of the berth.
  kit.group({ at: [2.26, 0, -2.6] }, () => {
    kit.pulse('waiting', 4.4, [0, 0.2, 0]);
    kit.light('waiting', 1.8, [0, 6, 0], { strength: 0.35, halo: 6.4, day: 0.5 });
  });
}
