// How to lay bricks. Everything snaps to the studs: sizes and places count in
// studs across and in plates up, and three plates are as tall as a brick.
//
// The viewer stands towards +x and +z. So a building has a left wall, which
// faces +z, and a right wall, which faces +x, and nobody sees its back.
import { crate } from '/js/townlet-draft.js';

/** How far apart two studs are. A plot is sixteen of them wide. */
export const STUD = 0.6;
export const PLATE = 0.24;
/** A brick is this many plates tall. */
export const BRICK = 3;

export const TAU = Math.PI * 2;
export const TURN = Math.PI / 2;
/** Turns something from +z to the viewer. */
export const FRONT = Math.PI / 4;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];

// ── Studs ────────────────────────────────────────────────────────────────────────────────────────

const [RADIUS, HEIGHT, SIDES] = [0.18, 0.12, 8];

/** The triangles of one stud, each with the way it looks. A stud that never turns only needs its front, and a town has ten thousand of them. */
function stud(whole) {
  const corner = (i, y) => {
    const angle = ((i + 0.5) / SIDES) * TAU;
    return [Math.cos(angle) * RADIUS, y, -Math.sin(angle) * RADIUS];
  };
  const triangles = [];
  for (let i = 1; i < SIDES - 1; i++) triangles.push([[0, 1, 0], [corner(0, HEIGHT), corner(i, HEIGHT), corner(i + 1, HEIGHT)]]);
  for (let i = 0; i < SIDES; i++) {
    const angle = ((i + 1) / SIDES) * TAU;
    const out = [Math.cos(angle), 0, -Math.sin(angle)];
    if (!whole && out[0] + out[2] < 0.5) continue;
    triangles.push([out, [corner(i, 0), corner(i + 1, 0), corner(i + 1, HEIGHT)]], [out, [corner(i, 0), corner(i + 1, HEIGHT), corner(i, HEIGHT)]]);
  }
  return triangles;
}
const shapes = { front: stud(false), whole: stud(true) };

/** Studs on these spots as one geometry. The kit only reads the corners of a geometry and where they face, so this needs no three.js. */
function geometry(spots, y, whole) {
  const [position, normal] = [[], []];
  for (const [x, z] of spots) {
    for (const [out, corners] of shapes[whole ? 'whole' : 'front']) {
      for (const [cx, cy, cz] of corners) {
        position.push(x + cx, y + cy, z + cz);
        normal.push(...out);
      }
    }
  }
  const read = all => ({ count: all.length / 3, getX: i => all[i * 3], getY: i => all[i * 3 + 1], getZ: i => all[i * 3 + 2] });
  return { attributes: { position: read(position), normal: read(normal) } };
}

const fields = new Map();
/** As many studs as fit on a field of `w` by `d`, around its middle. `keep` says which of them are there, and then the field needs a name. */
function field(size, y, whole, keep, name = '') {
  const [w, d] = size.map(studs => Math.floor(studs + 0.1));
  const key = [w, d, y, whole, name].join();
  if (!fields.has(key)) {
    const spots = [];
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (!keep || keep(i, j)) spots.push([(i + 0.5 - w / 2) * STUD, (j + 0.5 - d / 2) * STUD]);
    fields.set(key, geometry(spots, y, whole));
  }
  return fields.get(key);
}

/** The middle of a brick whose corner with the lowest x and z is on this stud. */
const middle = ([w, d], [x, y, z]) => [(x + w / 2) * STUD, y * PLATE, (z + d / 2) * STUD];

/** Only the studs. `keep(i, j)` picks some of them, and `name` tells one pick from another. */
export const studs = (kit, color, size, at, { whole = false, keep, name, ...look } = {}) => (
  kit.mesh(color, field(size, 0, whole, keep, name), middle(size, at), look));

// ── Bricks ───────────────────────────────────────────────────────────────────────────────────────

/** A brick with nothing on top, for wherever the next one covers it. */
export const block = (kit, color, [w, h, d], at, look) => kit.box(color, [w * STUD, h * PLATE, d * STUD], middle([w, d], at), look);

/** A brick of a plan, in the blue of the drawing that it stands on. */
export const planned = (kit, [w, h, d], at) => crate(kit, [w * STUD, h * PLATE, d * STUD], middle([w, d], at), { glass: 'print' });

/** The look of a brick that turns: its studs can be seen from all sides. */
export const WHOLE = { whole: true };

/** A brick with its studs. */
export function brick(kit, color, [w, h, d], at, { whole = false, ...look } = {}) {
  block(kit, color, [w, h, d], at, look);
  kit.mesh(color, field([w, d], h * PLATE, whole), middle([w, d], at), look);
}

/** A round brick around the middle of a stud, or of four when `x` and `z` are whole. The radius counts in studs. */
export const round = (kit, color, [radius, h, top = radius], [x, y, z], look) => (
  kit.post(color, [radius * STUD, h * PLATE, top * STUD], [x * STUD, y * PLATE, z * STUD], { sides: 12, ...look }));

/**
 * Two walls in bond: every course starts half a brick further, and the walls take turns at the corner.
 * @param {string[]} colors one for each course, from the ground up
 * @param {['left' | 'right', number, number, number, number][]} [holes] what stays open: the wall, from which stud to which, the lowest course and how many
 * @param {string} [core] what fills the inside. It shows in the holes, and until something lies on top.
 */
export function walls(kit, colors, [w, d], [x, y, z], holes = [], core = 'black') {
  colors.forEach((color, course) => {
    const odd = course % 2;
    const lay = (wall, end, shift, put) => {
      const open = holes.filter(([where, , , low, count]) => where === wall && course >= low && course < low + count);
      for (let from = 0; from < end;) {
        const hole = open.find(([, start, stop]) => from >= start && from < stop);
        const next = hole ? hole[2] : Math.min(end, from + 2 - ((from + shift) % 2), ...open.map(([, start]) => start).filter(start => start > from));
        if (!hole) put(from, next - from, y + course * BRICK);
        from = next;
      }
    };
    lay('left', w - odd, odd, (from, long, up) => block(kit, color, [long, BRICK, 1], [x + from, up, z + d - 1]));
    lay('right', d - 1 + odd, 1 - odd, (from, long, up) => block(kit, color, [1, BRICK, long], [x + w - 1, up, z + from]));
  });
  block(kit, core, [w - 1, colors.length * BRICK, d - 1], [x, y, z]);
}

/** Draws something on a wall, facing out. `along` and `out` count in studs from the corner of the building with the lowest x and z. */
export const on = (kit, wall, [along, y, out], draw) => kit.group(
  wall === 'left' ? { at: [along * STUD, y * PLATE, out * STUD] } : { at: [out * STUD, y * PLATE, along * STUD], turn: TURN }, () => draw(kit));

/** A window in its frame. It fills a hole of `w` studs by `h` plates. */
export function pane(kit, wall, at, [w, h], { lit = false, frame = 'white' } = {}) {
  on(kit, wall, at, () => {
    kit.box(frame, [w * STUD, h * PLATE, 0.12]);
    const count = Math.max(1, Math.round(w));
    const wide = (w * STUD - 0.08) / count - 0.08;
    for (let i = 0; i < count; i++) kit.window([wide, h * PLATE - 0.18], [(i - (count - 1) / 2) * (wide + 0.08), 0.09, 0.06], { lit });
  });
}

/** Something flat that stands up and faces +z: an outline of [across, up], this thick. Outlines have no dents. */
export const upright = (kit, color, outline, thick, [x, y, z] = [0, 0, 0], look) => (
  kit.slab(color, outline.map(([across, up]) => [across, -up]), thick, [x, y, z], { tilt: TURN, ...look }));

/** Yellow and black, for whatever you had better not touch. It is `long` and faces +z, around its middle. */
export function hazard(kit, long, tall, [x, y, z], thick = 0.1) {
  kit.box('yellow', [long, tall, thick], [x, y, z]);
  const count = Math.round(long / (tall * 1.5));
  for (let i = 0; i < count; i++) {
    const across = ((i + 0.5) / count - 0.5) * long;
    const [half, slant] = [long / count / 4, tall * 0.32];
    upright(kit, 'black', [[-half - slant, 0], [half - slant, 0], [half + slant, tall], [-half + slant, tall]], 0.03, [x + across, y, z + thick / 2]);
  }
}

/**
 * A sign laid in bricks, which faces +z and stands on the ground. Its black back makes it readable from afar, whatever is behind it.
 * @param {[number, number][][]} rows one for each course from the ground up: its bricks, each as the first stud and how many
 */
export function sign(kit, color, rows, glow) {
  const middle = Math.max(...rows.flat().map(([from, long]) => from + long)) / 2;
  rows.forEach((row, course) => {
    const y = course * BRICK;
    for (const [from, long] of row) brick(kit, color, [long, BRICK, 1], [from - middle, y, -0.5], { ...WHOLE, glow });
    if (!row.length) return;
    const [left, right] = [row[0][0], row.at(-1)[0] + row.at(-1)[1]];
    block(kit, 'black', [right - left + 0.7, BRICK + 1.5, 0.7], [left - middle - 0.35, y - 0.75, -1.1]);
  });
}
