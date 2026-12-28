// The reader's mouse in the water, which is a small jellyfish of its own.
import { followMouse } from '../../ui/yeet/world-scene.js';
import { createWaterPointer } from './water-pointer.js';

export const takeHands = (canvas, world, runs) =>
  followMouse(canvas, world, runs, { inside: 'jellyfish-in-water', pointer: createWaterPointer(), clickRun: world.nudge });
