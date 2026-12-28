// What the theme brings to the graphics chip: the Bloom on Home, its send-offs and the Swarm floor.
import { createFactory } from '../../ui/yeet/factory.js';
import swarm from './factory.js';
import { sendOffs } from './send-off.js';
export { growBloom } from './bloom-world.js';
export { takeHands } from './bloom-hands.js';
export default { ...sendOffs, factory: (container, options) => createFactory(container, swarm, options) };
