// What a plan is drawn with, for every world. Townlet draws a plan see-through,
// with a thin line along every edge, until the first `kit.ghost` inside it ends.
// By day that is too faint to be read from across the room. So a plan starts
// with a ghost of its walls, or is drawn by `solid` when it has none, and draws
// its bold lines after that. Bright lines get lost on pale ground: there the walls
// are made of glass, and `glass` names the dark colour it has.
const TAU = Math.PI * 2;
/** The viewer stands here, so the sides of something round are a quarter turn from it. */
const FRONT = Math.PI / 4;

/** How everything in a plan shines. */
export const GLOW = { glow: 0.95 };

const spot = (angle, far, y) => [Math.cos(angle) * far, y, Math.sin(angle) * far];

/** Draws a plan that is solid from the start. */
export function solid(kit, plan) {
  kit.ghost('planning', () => {});
  plan(kit);
}

/** Draws from point to point in the colour of a plan. */
export function drawPlanLines(kit, ...lines) {
  for (const points of lines) for (let i = 1; i < points.length; i++) kit.bar('planning', points[i - 1], points[i], 0.1, GLOW);
}

/** A door or a window. It faces the front, like the round one below. */
export const patch = (kit, [wide, tall], at) => kit.box('planning', [wide, tall, 0.05], at, GLOW);
export const dot = (kit, radius, at) => kit.post('planning', [radius, 0.05], at, { tilt: TAU / 4, sides: 12, ...GLOW });

/** The points of a circle around the middle, for `drawPlanLines`. The first corner is on +x. */
export const loop = (radius, y, sides = 16) => Array.from({ length: sides + 1 }, (_, i) => spot((i / sides) * TAU, radius, y));

/** The edges of a box that the viewer can see. It takes the size and the place that `kit.box` takes. */
export function crate(kit, [wide, tall, deep], [x, y, z] = [0, 0, 0], { glass = '' } = {}) {
  const [left, right, back, front, top] = [x - wide / 2, x + wide / 2, z - deep / 2, z + deep / 2, y + tall];
  if (glass) kit.box(glass, [wide, tall, deep], [x, y, z], { clear: 0.5 });
  drawPlanLines(kit,
    [[left, y, front], [right, y, front], [right, y, back]],
    [[left, y, front], [left, top, front], [right, top, front], [right, top, back], [left, top, back], [left, top, front]],
    [[right, y, front], [right, top, front]], [[right, y, back], [right, top, back]]);
}

/** The edges of a roof with two slopes that the viewer can see. Its ridge runs along x, and it takes what `kit.gable` takes. */
export function gabled(kit, [long, tall, wide], [x, y, z] = [0, 0, 0], { glass = '' } = {}) {
  const [left, right, back, front, top] = [x - long / 2, x + long / 2, z - wide / 2, z + wide / 2, y + tall];
  if (glass) kit.gable(glass, [long, tall, wide], [x, y, z], { clear: 0.5 });
  drawPlanLines(kit, [[left, y, front], [right, y, front], [right, top, z], [left, top, z], [left, y, front]], [[right, y, front], [right, y, back], [right, top, z]]);
}

/**
 * The edges of something round that the viewer can see: a line up each side, or up every corner when it has few of them.
 * @param {[number, number][]} profile [radius, height] from bottom to top, which is what `kit.spun` takes
 * @param {number[]} rings the numbers of those that get a line all the way around
 */
export function blown(kit, profile, rings, { sides = 12, glass = '' } = {}) {
  if (glass) kit.spun(glass, profile.map(([radius, y]) => [Math.max(0.001, radius * 0.94), y]), [0, 0, 0], { sides, clear: 0.5 });
  const edges = sides > 8 ? [FRONT - TAU / 4, FRONT + TAU / 4] : loop(1, 0, sides).slice(1).map(([x, , z]) => Math.atan2(z, x)).filter(angle => Math.cos(angle - FRONT) > -0.3);
  drawPlanLines(kit, ...rings.map(i => loop(...profile[i], sides)), ...edges.map(angle => profile.map(([radius, y]) => spot(angle, radius, y))));
}
