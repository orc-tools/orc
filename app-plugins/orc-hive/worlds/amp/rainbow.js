// The way up: a rainbow from the shore of the next island to the edge of the cloud.
import { cross, line, mix, plates, unit } from './craft.js';

/** How many colours it has. */
const STRIPES = 7;
const STEPS = 30;
const WIDE = 3.4;

/** @param {number[]} from where it starts @param {number[]} to where it ends, both as [x, y, z] */
export function rainbow(kit, from, to) {
  const far = Math.hypot(to[0] - from[0], to[2] - from[2]);
  const side = unit(cross([0, 1, 0], [to[0] - from[0], 0, to[2] - from[2]]));
  const high = 3 + far * 0.13;
  const path = line(STEPS, t => [0, 1, 2].map(axis => mix(from[axis], to[axis], t) + (axis === 1 ? high * 4 * t * (1 - t) : 0)));
  const beside = (at, share) => at.map((v, axis) => v + side[axis] * (0.5 - share) * WIDE);
  for (let i = 0; i < STEPS; i++) {
    // It comes out of the haze over the shore.
    const clear = mix(0.94, 0.14, Math.min(1, (i + 0.5) / 5));
    for (let k = 0; k < STRIPES; k++) {
      const [near, away] = [k / STRIPES, (k + 1) / STRIPES];
      kit.mesh(`rainbow.${k}`, plates([[beside(path[i], near), beside(path[i + 1], near), beside(path[i + 1], away), beside(path[i], away)]]), undefined, { glow: 1, clear });
    }
  }
  // The sea has a rainbow too, once it is dark.
  for (let i = 2; i < STEPS; i += 2) for (let k = 0; k < STRIPES; k += 2) {
    const [x, , z] = beside(path[i], (k + 0.5) / STRIPES);
    kit.light(`rainbow.${k}`, 1.5, [x, 0, z], { strength: 0.55, day: 0 });
  }
  for (let i = 3; i < STEPS - 2; i += 2) {
    const [x, y, z] = beside(path[i], kit.random(-0.1, 1.1));
    kit.smoke('glint', [x, y + 0.1, z], { size: kit.random(0.05, 0.1), height: 1.7, count: 2, speed: kit.random(0.1, 0.2), glow: 1 });
  }
  // Where it touches the shore lies a little cloud.
  for (const [along, aside, r] of [[0, 0, 0.95], [-0.5, 1.25, 0.7], [-0.4, -1.2, 0.75], [0.65, 0.75, 0.6], [0.7, -0.8, 0.55], [-0.9, 0.1, 0.6]]) {
    const [ax, , az] = unit([to[0] - from[0], 0, to[2] - from[2]]);
    kit.ball('puff', [r, r * 0.72, r], [from[0] + ax * along + side[0] * aside, from[1] + r * 0.3, from[2] + az * along + side[2] * aside], { detail: 2, smooth: true });
  }
}
