// What the sky is made of. The kit has boxes, posts and balls, and nothing that
// bends: cloth, rope and cloud are drawn here, as plain triangles that
// `kit.mesh` reads, so none of it needs three.js.
export const TAU = Math.PI * 2;
/** Turns something from +z to the viewer. */
export const FRONT = Math.PI / 4;
/** Townlet's camera looks down this steeply, in radians. */
export const STEEP = 0.72;

export const mix = (from, to, share) => from + (to - from) * share;
export const clamp = (value, least = 0, most = 1) => Math.min(most, Math.max(least, value));
/** 0 up to `from`, 1 from `to` on, and gently from one to the other. */
export const ease = (from, to, value) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
/** A spot this many radians around from +z, this far out. It is where `turn` takes something that points at +z. */
export const spot = (turn, far, y = 0) => [Math.sin(turn) * far, y, Math.cos(turn) * far];
/** The points of a curve, from `draw(share)`. */
export const line = (count, draw) => Array.from({ length: count + 1 }, (_, i) => draw(i / count));
const minus = (a, b) => a.map((v, i) => v - b[i]);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = v => { const size = Math.hypot(...v) || 1; return v.map(part => part / size); };

const made = new Map();
/** Shapes are made once for each key and kept, because the same one is drawn many times. */
export const once = (key, make) => {
  if (!made.has(key)) made.set(key, make());
  return made.get(key);
};

/** A geometry the kit can read, from six numbers for each corner: where it is, and which way it looks. @param {number[]} numbers */
export function solid(numbers) {
  const read = from => ({
    count: numbers.length / 6, getX: i => numbers[i * 6 + from], getY: i => numbers[i * 6 + from + 1], getZ: i => numbers[i * 6 + from + 2],
  });
  return { attributes: { position: read(0), normal: read(3) } };
}

/**
 * Wires with a few sides, all in one geometry.
 * @param {number[][][]} lines the points of each
 * @param {number | ((share: number) => number)} thick
 */
export function wires(lines, thick, sides = 3) {
  const radius = typeof thick === 'number' ? () => thick / 2 : share => thick(share) / 2;
  const corners = [];
  for (const line of lines) {
    const rings = line.map((point, i) => {
      const along = unit(minus(line[Math.min(line.length - 1, i + 1)], line[Math.max(0, i - 1)]));
      const side = unit(cross(along, Math.abs(along[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(side, along);
      const r = radius(i / (line.length - 1));
      return Array.from({ length: sides }, (_, k) => {
        const angle = (k / sides) * TAU + Math.PI / 2;
        const out = side.map((v, axis) => v * Math.cos(angle) + up[axis] * Math.sin(angle));
        return [...point.map((v, axis) => v + out[axis] * r), ...out];
      });
    });
    for (let i = 1; i < rings.length; i++) {
      for (let k = 0; k < sides; k++) {
        const j = (k + 1) % sides;
        const [a, b, c, d] = [rings[i - 1][k], rings[i - 1][j], rings[i][j], rings[i][k]];
        corners.push(a, c, b, a, d, c);
      }
    }
  }
  return solid(corners.flat());
}

/**
 * A curved surface from a formula, cut into patches, with one geometry for each kind of patch.
 * @param {(u: number, v: number) => number[]} point both run from 0 to 1. Seen from outside u goes to the right and v goes down
 * @param {object} cut
 * @param {number} cut.across @param {number} cut.along how many patches there are each way
 * @param {[number, number]} [cut.fine] how many pieces a patch has each way
 * @param {(i: number, j: number) => string | number | null} [cut.kind] names a patch, or leaves it out with null
 * @param {boolean} [cut.puffed] each column bulges by itself, with a seam between two of them
 * @param {boolean} [cut.both] it is thin, and seen from both sides
 * @returns {[string | number, object][]} each kind with its geometry
 */
export function surface(point, { across, along, fine = [1, 1], kind = () => '', puffed = false, both = false }) {
  const kinds = new Map();
  const e = 0.03 / across;
  const corner = (u, v, i) => {
    // At a pole every u is the same spot, so the way out is read a little beside it.
    const near = clamp(v, 0.012, 0.988);
    const beside = puffed ? clamp(u, (i + 0.05) / across, (i + 0.95) / across) : u;
    const right = minus(point(beside + e, near), point(beside - e, near));
    const down = minus(point(beside, near + 0.004), point(beside, near - 0.004));
    return [...point(u, v), ...unit(cross(down, right))];
  };
  const back = ([x, y, z, a, b, c]) => [x, y, z, -a, -b, -c];
  for (let i = 0; i < across; i++) for (let j = 0; j < along; j++) {
    const name = kind(i, j);
    if (name === null) continue;
    if (!kinds.has(name)) kinds.set(name, []);
    const numbers = kinds.get(name);
    for (let k = 0; k < fine[0]; k++) for (let l = 0; l < fine[1]; l++) {
      const [left, right] = [k, k + 1].map(k => (i + k / fine[0]) / across);
      const [top, bottom] = [l, l + 1].map(l => (j + l / fine[1]) / along);
      const [a, b, c, d] = [corner(left, top, i), corner(left, bottom, i), corner(right, bottom, i), corner(right, top, i)];
      numbers.push(...a, ...b, ...c, ...a, ...c, ...d);
      if (both) numbers.push(...[a, c, b, a, d, c].flatMap(back));
    }
  }
  return [...kinds].map(([name, numbers]) => [name, solid(numbers)]);
}

/** A star with a ridge to each of its points. It stands upright and looks along +z. */
export const star = (points, far, near, thick) => once(`star ${points} ${far} ${near} ${thick}`, () => {
  const numbers = [];
  const at = i => { const r = i % 2 ? near : far; const a = (i / (points * 2)) * TAU; return [Math.sin(a) * r, Math.cos(a) * r, 0]; };
  for (const side of [1, -1]) {
    for (let i = 0; i < points * 2; i++) {
      const face = side > 0 ? [[0, 0, thick], at(i + 1), at(i)] : [[0, 0, -thick], at(i), at(i + 1)];
      const way = unit(cross(minus(face[1], face[0]), minus(face[2], face[0])));
      for (const spot of face) numbers.push(...spot, ...way);
    }
  }
  return solid(numbers);
});

/** Thin flat pieces with these corners, seen from both sides, all in one geometry. @param {number[][][]} shapes */
export function plates(shapes) {
  const numbers = [];
  for (const shape of shapes) {
    const way = unit(cross(minus(shape[1], shape[0]), minus(shape[2], shape[0])));
    const back = way.map(v => -v);
    for (let i = 2; i < shape.length; i++) {
      numbers.push(...shape[0], ...way, ...shape[i - 1], ...way, ...shape[i], ...way);
      numbers.push(...shape[0], ...back, ...shape[i], ...back, ...shape[i - 1], ...back);
    }
  }
  return solid(numbers);
}
