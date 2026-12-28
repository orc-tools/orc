// What lies flat on the ground, for every world.

/**
 * A patch of another shade, the `i`th of its kind. Each lies a hair above the one before it, because two at
 * one height streak where they cross. The side leans far in, so that it is as light as the top: upright, it
 * is thinner than a pixel and shows as a dotted line.
 * @param {number} wide its radius
 * @param {number} [look.from] how high the first one is. A path starts at about 0.035.
 */
export function dapple(kit, color, i, wide, at, { from = 0.015, ...look } = {}) {
  kit.post(color, [wide, from + i * 0.002, wide * 0.92], at, look);
}
