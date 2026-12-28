// What the whole city is made of: neon tubes, flat shapes, the grid it stands
// on, and the sun that never quite goes down.
export const TURN = Math.PI / 2;
export const FRONT = Math.PI / 4;
export const TAU = Math.PI * 2;
/** How far the streets lie below the blocks. */
export const STREET = -0.85;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Draws something for the left side, and for the right. */
export const both = draw => [-1, 1].forEach(side => draw(side));
/** The two sides that can be seen, +z and +x, each drawn as if it were the front. */
export const sides = (kit, draw) => [0, TURN].forEach((turn, side) => kit.group({ turn }, () => draw(side)));

/** A neon tube through a few points. It shines by day as well, unless it is told to be `lit` or dark. */
export function tube(kit, color, points, thick, look = { glow: 1.15 }) {
  for (let i = 1; i < points.length; i++) kit.bar(color, points[i - 1], points[i], thick, look);
}

/** A flat shape that stands up and faces +z. Its corners are [x, y], and it has no dents. */
export function plate(kit, color, corners, thick, at, look) {
  kit.slab(color, corners.map(([x, y]) => [x, -y]), thick, at, { tilt: TURN, ...look });
}

/** A shape as it looks from the side, `wide` along x. Its corners are [z, y], and it has no dents. */
export function profile(kit, color, corners, wide, [x, y, z] = [0, 0, 0], look) {
  kit.slab(color, corners.map(([far, high]) => [high, far]), wide, [x + wide / 2, y, z], { lean: TURN, ...look });
}

// ── Triangles ────────────────────────────────────────────────────────────────────────────────────

/**
 * Triangles as one piece. `kit.mesh` only reads corners and normals, so a plain object does.
 * @param {[number, number, number][]} corners three for every triangle, anticlockwise from outside
 */
export function facets(corners) {
  const [points, normals] = [[], []];
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = corners.slice(i, i + 3);
    const [u, v] = [b, c].map(to => to.map((value, axis) => value - a[axis]));
    const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const size = Math.hypot(...normal);
    if (size < 1e-6) continue;
    points.push(a, b, c);
    for (let k = 0; k < 3; k++) normals.push(normal.map(value => value / size));
  }
  const read = list => ({ count: list.length, getX: i => list[i][0], getY: i => list[i][1], getZ: i => list[i][2] });
  return { attributes: { position: read(points), normal: read(normals) } };
}
export const quad = ([a, b, c, d]) => [a, b, c, a, c, d];

/** A strip from one point to another that faces up, as triangles. */
export function strip(from, to, wide) {
  const [x, z] = [to[0] - from[0], to[2] - from[2]];
  const share = wide / 2 / (Math.hypot(x, z) || 1);
  const beside = ([px, py, pz], side) => [px - z * share * side, py, pz + x * share * side];
  return quad([beside(from, 1), beside(to, 1), beside(to, -1), beside(from, -1)]);
}

/** Flat rectangles. @param {[number, number, number, number][]} list the middle, x and z, and the size of each */
export const flat = list => facets(list.flatMap(([x, z, w, d]) => {
  const [left, right, top, foot] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  return quad([[left, 0, foot], [right, 0, foot], [right, 0, top], [left, 0, top]]);
}));

/** The outline of a block whose corners are cut, moved outwards by this much. @returns {[number, number][]} */
export const block = by => {
  const [far, near] = [4.8 + by, 4.35 + by * 0.414];
  return [[far, near], [near, far], [-near, far], [-far, near], [-far, -near], [-near, -far], [near, -far], [far, -near]];
};
/** A line of this width around a block, `by` outside of it. */
export function band(by, wide) {
  const [inner, outer] = [block(by), block(by + wide)].map(line => line.map(([x, z]) => [x, 0, z]));
  return facets(inner.flatMap((point, i) => {
    const next = (i + 1) % inner.length;
    return quad([point, inner[next], outer[next], outer[i]]);
  }));
}

/** The lines inside a square that is `half` wide to each side: those along x, and those along z. One always runs through its middle. */
export function lines(half, step, wide) {
  const count = Math.ceil(half / step - 0.01) - 1;
  const at = Array.from({ length: count * 2 + 1 }, (_, i) => (i - count) * step);
  return [flat(at.map(z => [0, z, half * 2, wide])), flat(at.map(x => [x, 0, wide, half * 2]))];
}

// ── The sun ──────────────────────────────────────────────────────────────────────────────────────

/** Where the bands of the sun start and end, as shares of how wide it is to each side. The gaps get wider on their way down. */
const BANDS = [[1, 0.74], [0.74, 0.5], [0.5, 0.27], [0.21, 0.02], [-0.06, -0.21], [-0.31, -0.43], [-0.55, -0.64], [-0.77, -0.83]];

/** The setting sun around its middle. It faces +z. */
export function sun(kit, radius) {
  BANDS.forEach(([top, foot], i) => {
    const edge = Array.from({ length: 6 }, (_, k) => {
      const y = foot + ((top - foot) * k) / 5;
      return [Math.sqrt(Math.max(0, 1 - y * y)) * radius, y * radius];
    });
    const corners = top === 1 ? [...edge.slice(0, 5), [radius * 0.16, radius * 0.99]] : edge;
    plate(kit, `disc.${i}`, [...corners, ...corners.map(([x, y]) => [-x, y]).reverse()], 0.12, [0, 0, 0], { glow: 1 });
  });
}
