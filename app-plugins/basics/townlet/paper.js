// What Basics is made of: card that is cut and folded, lines in ink, and the
// few things that lie on a desk. The buildings are in halls.js.
export const TURN = Math.PI / 2;
export const FRONT = Math.PI / 4;
export const TAU = Math.PI * 2;
/** The desk lies this far below the sheets. */
export const DESK = -0.85;

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Part of the way from one point to another. */
export const between = (from, to, share) => from.map((v, i) => v + (to[i] - v) * share);

/** Which way a flat piece with these corners faces. */
function facing([a, b, c]) {
  const [u, v] = [b, c].map(corner => corner.map((n, i) => n - a[i]));
  const way = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return way.map(n => n / Math.hypot(...way));
}

/**
 * A flat piece of card. Its corners run around it and lie in one plane, which
 * can lean any way, so two of them that share an edge make a fold.
 */
export function card(kit, color, corners, look = {}, thick = 0.05) {
  const [a] = corners;
  const way = facing(corners);
  const up = way.map(n => (way[1] < 0 ? -n : n));
  const [turn, tilt] = [Math.atan2(up[0], up[2]), Math.acos(Math.min(1, up[1]))];
  // Where the corners are before the card is tilted and turned.
  const flat = corners.map(corner => {
    const [x, y, z] = corner.map((n, i) => n - a[i]);
    const far = x * Math.sin(turn) + z * Math.cos(turn);
    return [x * Math.cos(turn) - z * Math.sin(turn), far * Math.cos(tilt) - y * Math.sin(tilt)];
  });
  kit.slab(color, flat, thick, a.map((n, i) => n - up[i] * thick / 2), { ...look, turn, tilt });
}

/** The kit reads just the corners of each triangle and which way they face. */
function mesh(position, normal) {
  const read = all => ({ count: all.length, getX: i => all[i][0], getY: i => all[i][1], getZ: i => all[i][2] });
  return { attributes: { position: read(position), normal: read(normal) } };
}

/** One flat impression per ink. Raised edges on the fine rules would cast shadows of their own. */
export function print(kit, paths, { color = 'print', wide = 0.05, y = 0.012, ...look } = {}) {
  const corners = [];
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const [[x, z], [u, v]] = [path[i - 1], path[i]];
      const half = wide / (2 * Math.hypot(u - x, v - z));
      const [dx, dz] = [(z - v) * half, (u - x) * half];
      const a = [x + dx, 0, z + dz];
      const c = [u - dx, 0, v - dz];
      corners.push(a, [u + dx, 0, v + dz], c, a, c, [x - dx, 0, z - dz]);
    }
  }
  kit.mesh(color, mesh(corners, Array(corners.length).fill([0, 1, 0])), [0, y, 0], look);
}

/** A sign drawn in one stroke, upright and facing +z. Its corners and ends are square, like the tick in Basics' send-off, unless it is `round`. */
function stroke(kit, color, points, wide, { round = false, deep = 0.5, ...look } = {}) {
  kit.group({ scale: [1, 1, deep] }, () => {
    for (let i = 1; i < points.length; i++) {
      const [[x, y], [toX, toY]] = [points[i - 1], points[i]];
      const reach = round ? 0 : wide / 2 / Math.hypot(toX - x, toY - y);
      const [dx, dy] = [(toX - x) * reach, (toY - y) * reach];
      kit.bar(color, [x - dx, y - dy, 0], [toX + dx, toY + dy, 0], wide, look);
    }
    if (round) for (const [x, y] of points) kit.post(color, [wide / 2, wide], [x, y, -wide / 2], { ...look, sides: 12, tilt: TURN });
  });
}

/** The tick of the send-off (app-plugins/basics/scene.js), this many units wide. It stands on its lowest point. */
export function tick(kit, color, size, look) {
  const unit = size / 18;
  stroke(kit, color, [[3, 13.5], [9, 19.5], [21, 5.5]].map(([x, y]) => [(x - 12) * unit, (21.9 - y) * unit]), 3.4 * unit, look);
}

/** A question mark, this tall. It stands on its dot. */
export function ask(kit, color, size) {
  const hook = [190, 160, 130, 100, 70, 40, 10, -20, -48].map(angle => spot((angle / 360) * TAU, 0.24)).map(([x, , y]) => [x, y + 0.67]);
  stroke(kit, color, [...hook, [0.03, 0.44], [0, 0.36]].map(point => point.map(n => n * size)), 0.16 * size, { round: true });
  stroke(kit, color, [[0, 0.09 * size]], 0.18 * size, { round: true });
}

/** A cross, this many units wide. */
export function cross(kit, color, size, look) {
  const [half, foot, head] = [size * 0.4, size * 0.13, size * 0.93];
  for (const side of [-1, 1]) stroke(kit, color, [[side * half, foot], [-side * half, head]], size * 0.19, look);
}

/** A pencil that stands on its point. */
export function pencil(kit, color, long, look = {}) {
  kit.cone('lead', [0.075, 0.2], [0, 0.2, 0], { sides: 6, tilt: Math.PI });
  kit.post('wood', [0.075, 0.36, 0.21], [0, 0.2, 0], { sides: 6 });
  kit.post(color, [0.21, long], [0, 0.56, 0], { sides: 6, ...look });
  kit.post('metal', [0.215, 0.2], [0, 0.56 + long, 0], { sides: 9 });
  kit.post('wall', [0.2, 0.24], [0, 0.76 + long, 0], { sides: 9 });
}

/** One wing of a crane, drawn from where it is joined to the body. `side` is 1 or -1. */
export function wing(kit, color, side, look) {
  const [root, tip] = [[0, 0.07, 0], [side * 1.02, 0.16, -0.06]];
  card(kit, color, [[0, 0, 0.36], root, tip], look, 0.03);
  card(kit, color, [[0, 0, -0.34], root, tip], { ...look, shade: (look?.shade ?? 1) * 0.93 }, 0.03);
}
/** Where the wings are joined. */
export const SHOULDER = [0.07, 0.5, 0];

/** A folded crane without its wings, two wide with them. It faces +z. */
export function crane(kit, color, look) {
  const [chest, rear, keel, back] = [[0, 0.36, 0.42], [0, 0.36, -0.4], [0, 0, 0], [0, 0.66, 0]];
  for (const side of [-1, 1]) {
    const flank = [side * 0.17, 0.4, 0];
    card(kit, color, [chest, flank, keel], look, 0.03);
    card(kit, color, [rear, flank, keel], look, 0.03);
    card(kit, color, [chest, flank, back], look, 0.03);
    card(kit, color, [rear, flank, back], look, 0.03);
  }
  kit.cone(color, [0.1, 1.02], [0, 0.26, 0.3], { ...look, sides: 4, tilt: 0.6 });
  kit.cone(color, [0.085, 0.36], [0, 1.02, 0.8], { ...look, sides: 4, tilt: 2.15 });
  kit.cone(color, [0.1, 1.04], [0, 0.26, -0.28], { ...look, sides: 4, tilt: -0.66 });
}

/** A folded boat, two long. It sails to +z, and the water is at `y = 0`. */
export function boat(kit, color, look) {
  const [bow, stern] = [[0, 0.62, 1], [0, 0.62, -1]];
  const [front, back] = [[0, -0.05, 0.5], [0, -0.05, -0.5]];
  for (const side of [-1, 1]) {
    const rim = [side * 0.42, 0.4, 0];
    card(kit, color, [bow, front, rim], look, 0.04);
    card(kit, color, [front, back, rim], look, 0.04);
    card(kit, color, [back, stern, rim], look, 0.04);
    card(kit, color, [[side * 0.2, 0.22, 0.46], [side * 0.2, 0.22, -0.46], [0, 1.06, 0]], look, 0.04);
  }
}

/**
 * A ball of paper, one unit from its middle to its rim, with a dent or a point
 * at every corner.
 */
function crumpled(seed, rings, sides) {
  const corner = (ring, i) => {
    const [down, around] = [(ring / rings) * Math.PI, ((i % sides) + ring / 2) * (TAU / sides)];
    const dent = Math.sin(ring * 12.9 + (ring % rings ? i % sides : 0) * 78.2 + seed) * 437.5;
    const far = 0.76 + (dent - Math.floor(dent)) * 0.32;
    return [Math.cos(around) * Math.sin(down) * far, Math.cos(down) * far, Math.sin(around) * Math.sin(down) * far];
  };
  const [position, normal] = [[], []];
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = [corner(ring, i), corner(ring, i + 1), corner(ring + 1, i), corner(ring + 1, i + 1)];
      for (const face of [ring && [a, b, c], ring < rings - 1 && [b, d, c]]) {
        if (!face) continue;
        const way = facing(face);
        for (const point of face) {
          position.push(point);
          normal.push(way);
        }
      }
    }
  }
  return mesh(position, normal);
}
const [SMALL, LARGE] = [crumpled(1, 5, 7), crumpled(4, 7, 11)];

/** A sheet that somebody screwed up. */
export const crumple = (kit, color, at, size, look) => (
  kit.group({ at, scale: size, turn: at[0] * 3 + at[2] }, () => kit.mesh(color, size > 0.7 ? LARGE : SMALL, [0, 0, 0], look)));
