// How Phosphor is drawn: with a pen on paper by day, and with a beam on glass
// by night. Townlet rules a hairline around every piece. What is here adds the
// bold outline, letters made of dots, and screens. The viewer stands towards +x
// and +z, so a building has a left side, which faces +z, and a right side,
// which faces +x.

export const TAU = Math.PI * 2;
export const TURN = Math.PI / 2;
/** Turns something from +z to the viewer. */
export const FRONT = Math.PI / 4;
/** What lies between the plots is this far below them. */
export const DESK = -0.85;
/**
 * The colour of the faint lines. Townlet keeps whatever shines as bright as it is by day, unless it
 * knows it as a lamp. These have to get darker at night, so they go by the name of one.
 */
export const FAINT = 'ember';

/** A spot this many radians around, and this far out. */
export const spot = (angle, far, y = 0) => [Math.cos(angle) * far, y, Math.sin(angle) * far];
/** Part of the way from one point to another. */
export const between = (from, to, share) => from.map((v, i) => v + (to[i] - v) * share);

/**
 * A glow behind whatever has its middle at `at`. Townlet draws a glow 1.5 nearer to the viewer than
 * its lamp is, so the lamp goes back along the way that the viewer looks. It is as large as it can be
 * without touching the ground, which would cut it off, and never larger than a hall. Not for a group
 * that is turned.
 */
export function halo(kit, color, [x, y, z], { strength = 0.7, day = 0.4 } = {}) {
  kit.light(color, 1, [x - 1.3, y - 1.62, z - 1.3], { strength, halo: Math.min(4.8, (y - 0.63) * 1.6), day });
}

// ── Shapes that the kit does not have ────────────────────────────────────────────────────────────

const minus = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = v => v.map(part => part / (Math.hypot(...v) || 1));

const made = new Map();

/**
 * A geometry from triangles, made once for each key. Their corners run anticlockwise seen from
 * outside. The kit only reads where corners are and where they face, so this needs no three.js. It
 * gets no hairlines, which keeps small things from turning into a blot when the town is far away.
 */
export function geometry(key, draw) {
  if (made.has(key)) return made.get(key);
  const [position, normal] = [[], []];
  for (const [a, b, c] of draw()) {
    const out = unit(cross(minus(b, a), minus(c, a)));
    position.push(...a, ...b, ...c);
    normal.push(...out, ...out, ...out);
  }
  const read = all => ({ count: all.length / 3, getX: i => all[i * 3], getY: i => all[i * 3 + 1], getZ: i => all[i * 3 + 2] });
  made.set(key, { attributes: { position: read(position), normal: read(normal) } });
  return made.get(key);
}

export const quad = (a, b, c, d) => [[a, b, c], [a, c, d]];

const FLOOR = geometry('floor', () => quad([-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]));
const WALL = geometry('wall', () => quad([-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]));

/** Only the top of something flat, [width, depth], or only its front, [width, height]. */
export const floor = (kit, color, [w, d], at, look) => kit.group({ at, scale: [w, 1, d] }, () => kit.mesh(color, FLOOR, [0, 0, 0], look));
export const front = (kit, color, [w, h], at, look) => kit.group({ at, scale: [w, h, 1] }, () => kit.mesh(color, WALL, [0, 0, 0], look));

/** A flat ring that faces +z, or a disc when it has no hole. */
export function disc(kit, color, [inner, outer], at, look, sides = 18) {
  const on = (i, r) => [Math.cos((i / sides) * TAU) * r, Math.sin((i / sides) * TAU) * r, 0];
  kit.mesh(color, geometry(`disc ${inner} ${outer} ${sides}`, () => Array.from({ length: sides }, (_, i) => (
    inner ? quad(on(i, inner), on(i, outer), on(i + 1, outer), on(i + 1, inner)) : [[[0, 0, 0], on(i, outer), on(i + 1, outer)]])).flat()), at, look);
}

/** A thin shape that is seen from both sides, such as a wing. Its corners go around it, and all of them can be seen from the first. */
export const sheet = (kit, color, corners, at, look) => kit.mesh(color, geometry(`sheet ${corners.join(' ')}`, () => (
  corners.slice(2).flatMap((to, i) => [[corners[0], corners[i + 1], to], [corners[0], to, corners[i + 1]]]))), at, look);

/** The four sides of a straight line of this thickness. */
function beam(from, to, thick) {
  const way = unit(minus(to, from));
  const u = unit(cross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const v = cross(way, u);
  const around = [u, v, u.map(part => -part), v.map(part => -part)].map(side => side.map(part => part * thick * 0.7));
  return around.flatMap((side, i) => {
    const next = around[(i + 1) % 4];
    const at = (point, by) => point.map((part, axis) => part + by[axis]);
    return quad(at(from, side), at(from, next), at(to, next), at(to, side));
  });
}

/** Straight lines from point to point, all in one piece. They grow with the town, unlike the hairlines. */
export function wire(kit, color, lines, thick, look) {
  const key = lines.map(points => points.map(point => point.map(part => part.toFixed(3)).join()).join(' ')).join('|');
  kit.mesh(color, geometry(`wire ${thick} ${key}`, () => lines.flatMap(points => points.slice(1).flatMap((to, i) => beam(points[i], to, thick)))), [0, 0, 0], look);
}

/** The same lines in dashes, the way a drawing shows what is not there yet. */
export const dashed = (lines, long = 0.4, gap = 0.22) => lines.flatMap(points => points.slice(1).flatMap((to, i) => {
  const from = points[i];
  const far = Math.hypot(...minus(to, from));
  const count = Math.max(1, Math.round((far + gap) / (long + gap)));
  const step = (far + gap) / count;
  return Array.from({ length: count }, (_, k) => [between(from, to, (k * step) / far), between(from, to, (k * step + step - gap) / far)]);
}));

/** The line around a rectangle that lies flat, [width, depth]. */
export function rim([x, y, z], [w, d]) {
  const [left, right, back, near] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
  return [[left, y, near], [right, y, near], [right, y, back], [left, y, back], [left, y, near]];
}

/** The edges of a box that stands on `at`, without the three that it hides itself. */
export function edges([x, y, z], [w, h, d]) {
  const foot = rim([x, y, z], [w, d]).slice(0, 3);
  return [foot, rim([x, y + h, z], [w, d]), ...foot.map(([cx, , cz]) => [[cx, y, cz], [cx, y + h, cz]])];
}

// ── The bold outline ─────────────────────────────────────────────────────────────────────────────

/** How thick the outline is, and how far above the ground it starts, so that the bars on the paper do not hide it. */
const [PEN, FOOT] = [0.05, 0.02];

/** A prism, one high. The corners of its foot are [x, z], from the left one in the front to the right one and on around. */
const prism = outline => {
  const at = (i, y) => [outline[i % outline.length][0], y, outline[i % outline.length][1]];
  return [
    ...outline.flatMap((_, i) => quad(at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 1))),
    ...outline.slice(2).flatMap((_, i) => [[at(0, 1), at(i + 1, 1), at(i + 2, 1)], [at(0, 0), at(i + 2, 0), at(i + 1, 0)]]),
  ];
};
const globe = () => {
  const [around, up] = [16, 10];
  const at = (i, j) => {
    const [turn, high] = [(i / around) * TAU, (j / up - 0.5) * Math.PI];
    return [Math.cos(turn) * Math.cos(high) * 0.5, Math.sin(high) * 0.5 + 0.5, -Math.sin(turn) * Math.cos(high) * 0.5];
  };
  return Array.from({ length: around * up }, (_, k) => {
    const [i, j] = [k % around, Math.floor(k / around)];
    return quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
  }).flat();
};
const circle = sides => Array.from({ length: sides }, (_, i) => [Math.cos(((i + 0.5) / sides) * TAU) * 0.5, -Math.sin(((i + 0.5) / sides) * TAU) * 0.5]);
const SQUARE = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
/** The same shape, with its top this much of the size of its foot. */
const tapered = (triangles, top) => triangles.map(triangle => triangle.map(([x, y, z]) => (y ? [x * top, y, z * top] : [x, y, z])));
/** What a monitor looks like from above: straight in the front, and narrow where the tube ends. */
export const TUBE = [[-0.5, 0.5], [0.5, 0.5], [0.5, 0.04], [0.3, -0.5], [-0.3, -0.5], [-0.5, 0.04]];

const insideOut = (key, draw) => geometry(`inside ${key}`, () => draw().map(([a, b, c]) => [a, c, b]));
const INSIDE = {
  box: insideOut('box', () => prism(SQUARE)),
  ball: insideOut('ball', globe),
  tube: insideOut('tube', () => prism(TUBE)),
};

/**
 * A bold line around a shape: the shape once more, a little larger and inside out, so that only what
 * sticks out from behind it can be seen. A piece that is a tiny bit see-through throws no shadow,
 * and this one would throw it on the shape itself. `from` is where it starts, seen from the shape.
 */
function outline(kit, inside, [w, h, d], at, { turn, tilt, lean, pen = 'pen', from = FOOT } = {}) {
  kit.group({ at, turn, tilt, lean }, () => {
    kit.group({ at: [0, from, 0], scale: [w + PEN * 2, h + PEN - from, d + PEN * 2] }, () => kit.mesh(pen, inside, [0, 0, 0], { glow: 1, clear: 0.01 }));
  });
}

/** A box with a bold outline. */
export function block(kit, color, size, at = [0, 0, 0], look = {}) {
  kit.box(color, size, at, look);
  outline(kit, INSIDE.box, size, at, look);
}

/** A round post with a bold outline. */
export function drum(kit, color, [radius, height], at = [0, 0, 0], { sides = 12, ...look } = {}) {
  kit.post(color, [radius, height], at, { ...look, sides });
  outline(kit, insideOut(`post ${sides}`, () => prism(circle(sides))), [radius * 2, height, radius * 2], at, look);
}

/** A smooth ball with a bold outline and no other line on it, for whoever is alive. */
export function blob(kit, color, size, at = [0, 0, 0], look = {}) {
  const [x, y, z] = typeof size === 'number' ? [size, size, size] : size;
  // The outline carries the curve on small things like beetles and braids.
  kit.ball(color, [x, y, z], at, { detail: Math.max(x, y, z) < 0.5 ? 1 : 2, smooth: true, ...look });
  const { turn, tilt, lean, pen } = look;
  kit.group({ at, turn, tilt, lean }, () => outline(kit, INSIDE.ball, [x * 2, y * 2, z * 2], [0, -y, 0], { pen, from: -PEN }));
}

/** A spike with a bold outline, for ears and tusks: how thick it is, how long, and how flat. */
export function spike(kit, color, [thick, long, flat = thick], at = [0, 0, 0], { pen, shade, glow, ...look } = {}) {
  const draw = () => tapered(prism(circle(6)), 0.04);
  kit.group({ at, ...look }, () => {
    kit.group({ scale: [thick * 2, long, flat * 2] }, () => kit.mesh(color, geometry('spike', draw), [0, 0, 0], { shade, glow }));
    outline(kit, insideOut('spike', draw), [thick * 2, long + PEN, flat * 2], [0, 0, 0], { pen });
  });
}

/** The cap of a key: narrower at its top, where its letter stands. `size` is how wide its foot is. */
export function key(kit, color, [size, high], at = [0, 0, 0], { pen, turn, sign, ink = 'pen', on = false } = {}) {
  const top = 0.78;
  kit.group({ at, turn }, () => {
    kit.post(color, [size * Math.SQRT1_2, high, size * Math.SQRT1_2 * top], [0, 0, 0], { sides: 4 });
    outline(kit, insideOut('key', () => tapered(prism(SQUARE), top)), [size, high, size], [0, 0, 0], { pen });
    floor(kit, 'roof', [size * 0.66, size * 0.66], [0, high + 0.01, 0]);
    const dot = (size * 0.46) / Math.max(sign.length, sign[0].length);
    kit.group({ at: [0, high + 0.02, (sign.length * dot) / 2], tilt: -TURN }, () => dots(kit, ink, sign, dot, [0, 0, 0], on ? { glow: 1 } : {}));
  });
}

// ── Letters ──────────────────────────────────────────────────────────────────────────────────────

/** Signs made of dots, from the top down, with a # for each dot that is on. */
export const SIGNS = {
  ask: [' #### ', '##  ##', '##  ##', '   ## ', '  ##  ', '  ##  '],
  cross: ['##   ##', '### ###', ' ##### ', '  ###  ', ' ##### ', '### ###', '##   ##'],
  tick: ['       ##', '      ###', '##   ### ', '### ###  ', ' #####   ', '  ###    ', '   #     '],
  prompt: ['##   ', ' ##  ', '  ## ', ' ##  ', '##   '],
  brace: [' ##', ' # ', '## ', ' # ', ' ##'],
  unbrace: ['## ', ' # ', ' ##', ' # ', '## '],
  hash: [' # # ', '#####', ' # # ', '#####', ' # # '],
  dollar: [' ####', '# #  ', ' ### ', '  # #', '#### '],
  star: ['# # #', ' ### ', '#####', ' ### ', '# # #'],
  slash: ['    #', '   # ', '  #  ', ' #   ', '#    '],
  semicolon: ['##', '##', '  ', '##', ' #', '# '],
  enter: ['      ##', '      ##', '  #   ##', ' ##   ##', '########', ' ##     ', '  #     '],
};

const isOn = (rows, x, y) => rows[y]?.[x] === '#';
const eachDot = (rows, draw) => rows.flatMap((row, y) => [...row].flatMap((_, x) => (isOn(rows, x, y) ? draw(x, y) : [])));

/** Dots on a surface that faces +z. `size` is how large one of them is, and the lowest row stands on `at`. */
export function dots(kit, color, rows, size, at, look) {
  const half = Math.max(...rows.map(row => row.length)) / 2;
  kit.group({ at, scale: [size, size, 1] }, () => kit.mesh(color, geometry(`dots ${rows.join('/')}`, () => eachDot(rows, (x, y) => {
    const [left, low] = [x - half, rows.length - 1 - y];
    return quad([left, low, 0], [left + 1, low, 0], [left + 1, low + 1, 0], [left, low + 1, 0]);
  })), [0, 0, 0], look));
}

/**
 * The same dots as solid blocks with a bold outline, as thick as one of them is wide. They stand on
 * `at`. Where two of them touch neither has a side or an outline, so that no seam shows between them.
 */
export function blocks(kit, color, rows, size, at, { pen = 'pen', turn, ...look } = {}) {
  const half = Math.max(...rows.map(row => row.length)) / 2;
  const sides = by => eachDot(rows, (x, y) => {
    const [left, right, below, above] = [[-1, 0], [1, 0], [0, 1], [0, -1]].map(([dx, dy]) => (isOn(rows, x + dx, y + dy) ? 0 : 1));
    const [l, r, b, t] = [x - half - by * left, x - half + 1 + by * right, rows.length - 1 - y - by * below, rows.length - y + by * above];
    const [n, f] = [0.5 + by, -0.5 - by];
    return [
      ...quad([l, b, n], [r, b, n], [r, t, n], [l, t, n]), ...quad([r, b, f], [l, b, f], [l, t, f], [r, t, f]),
      ...(right ? quad([r, b, n], [r, b, f], [r, t, f], [r, t, n]) : []), ...(left ? quad([l, b, f], [l, b, n], [l, t, n], [l, t, f]) : []),
      ...(above ? quad([l, t, n], [r, t, n], [r, t, f], [l, t, f]) : []), ...(below ? quad([l, b, f], [r, b, f], [r, b, n], [l, b, n]) : []),
    ];
  });
  const name = rows.join('/');
  kit.group({ at, turn, scale: size }, () => {
    kit.mesh(color, geometry(`blocks ${name}`, () => sides(0)), [0, 0, 0], look);
    kit.mesh(pen, insideOut(`blocks ${name} ${size}`, () => sides(PEN / size)), [0, 0, 0], { glow: 1, clear: 0.01 });
  });
}

// ── Screens ──────────────────────────────────────────────────────────────────────────────────────

/** The vents across the top of a monitor or a tape drive. */
const VENTS = geometry('vents', () => Array.from({ length: 7 }, (_, i) => {
  const x = (i - 3) * 0.15;
  return quad([x - 0.04, 0, 0.5], [x + 0.04, 0, 0.5], [x + 0.04, 0, -0.5], [x - 0.04, 0, -0.5]);
}).flat());
export const vents = (kit, [w, d], at) => kit.group({ at, scale: [w, 1, d] }, () => kit.mesh('line', VENTS));

/** The glass sits down inside a moulded lip. Two streaks of reflected light lie behind the letters. */
const PANE = [
  [-0.44, 0, 0], [0.44, 0, 0], [0.5, 0.09, 0], [0.5, 0.91, 0],
  [0.44, 1, 0], [-0.44, 1, 0], [-0.5, 0.91, 0], [-0.5, 0.09, 0],
];
const GLASS = geometry('glass', () => PANE.slice(2).map((to, i) => [PANE[0], PANE[i + 1], to]));
const lip = ([x, y], z) => [x * 1.14, y * 1.2 - 0.1, z];
const BEZEL = geometry('bezel', () => PANE.flatMap((a, i) => {
  const b = PANE[(i + 1) % PANE.length];
  return [...quad(a, lip(a, 0.04), lip(b, 0.04), b), ...quad(lip(a, 0.04), lip(a, -0.04), lip(b, -0.04), lip(b, 0.04))];
}));
const GLINT = geometry('glint', () => [
  ...quad([0.03, 0, 0], [0.14, 0, 0], [0.37, 1, 0], [0.26, 1, 0]),
  ...quad([0.18, 0, 0], [0.21, 0, 0], [0.44, 1, 0], [0.41, 1, 0]),
]);

/** Lines of code, in a square of one by one. There are a few kinds, so that not all screens show the same. */
const code = kind => geometry(`code ${kind}`, () => Array.from({ length: 6 }, (_, i) => {
  const indent = [0, 0.1, 0.2, 0.2, 0.1, 0][(i + kind) % 6];
  const long = 0.24 + ((i * 7 + kind * 5) % 6) * 0.1;
  const high = 1 - (i + 0.78) / 6;
  return quad([indent - 0.5, high, 0], [indent + long - 0.5, high, 0], [indent + long - 0.5, high + 0.085, 0], [indent - 0.5, high + 0.085, 0]);
}).flat());

/**
 * A screen that faces +z, [width, height]. It glows and is full of code while somebody works, and
 * otherwise it is dark and only shows where the next line would start. `rows` puts dots on it
 * instead, and `draw` whatever else.
 */
export function screen(kit, [w, h], at, on, { rows = null, draw = null, glass = 'glow', text = 'text' } = {}) {
  kit.group({ at }, () => {
    kit.group({ scale: [w, h, w] }, () => {
      kit.mesh('roof', BEZEL);
      kit.mesh(on ? glass : 'tube', GLASS, [0, 0, 0], on ? { glow: 0.85 } : {});
      kit.mesh(on ? glass : 'tube', GLINT, [0, 0, 0.003], on ? { glow: 1.45 } : { shade: 2.2 });
    });
    if (draw) draw([w, h]);
    else if (rows) {
      const size = Math.min((w * 0.7) / Math.max(...rows.map(row => row.length)), (h * 0.7) / rows.length);
      dots(kit, on ? text : FAINT, rows, size, [0, (h - rows.length * size) / 2, 0.02], on ? { glow: 1 } : {});
    } else if (on) kit.group({ at: [0, h * 0.1, 0.02], scale: [w * 0.82, h * 0.8, 1] }, () => kit.mesh(text, code(Math.floor(kit.random(0, 6))), [0, 0, 0], { glow: 1 }));
    else front(kit, FAINT, [w * 0.14, h * 0.09], [w * -0.33, h * 0.74, 0.02]);
  });
}

/** A monitor with its tube at the back. It looks to +z and stands on `at`. */
export function monitor(kit, [w, h, d], at, on, { turn = 0, tilt = 0, lean = 0, color = 'wall', ...show } = {}) {
  kit.group({ at, turn, tilt, lean }, () => {
    kit.group({ scale: [w, h, d] }, () => kit.slab(color, TUBE, 1));
    outline(kit, INSIDE.tube, [w, h, d], [0, 0, 0]);
    vents(kit, [w * 0.54, d * 0.33], [0, h + 0.01, -d * 0.18]);
    screen(kit, [w * 0.78, h * 0.62], [0, h * 0.26, d / 2 + 0.02], on, show);
    front(kit, FAINT, [w * 0.34, h * 0.035], [w * -0.24, h * 0.09, d / 2 + 0.01]);
    front(kit, on ? 'gold' : FAINT, [w * 0.07, h * 0.06], [w * 0.36, h * 0.075, d / 2 + 0.01], on ? { glow: 1 } : {});
  });
}

/** Keys in rows, seen from above, in a square of one by one. */
const KEYS = geometry('keys', () => Array.from({ length: 40 }, (_, i) => {
  const [x, z] = [((i % 10) + 0.14) / 10 - 0.5, (Math.floor(i / 10) + 0.16) / 4 - 0.5];
  return quad([x, 0, z + 0.17], [x + 0.072, 0, z + 0.17], [x + 0.072, 0, z], [x, 0, z]);
}).flat());

/** A keyboard with a golden Enter key, for whoever sits at +z of it. */
export function keyboard(kit, [w, d], at, { turn = 0 } = {}) {
  kit.group({ at, turn }, () => {
    kit.group({ tilt: 0.14 }, () => {
      block(kit, 'wall', [w, 0.14, d]);
      kit.group({ at: [w * -0.07, 0.15, 0], scale: [w * 0.78, 1, d * 0.8] }, () => kit.mesh(FAINT, KEYS, [0, 0, 0], { lit: FAINT }));
      kit.box('gold', [w * 0.12, 0.12, d * 0.44], [w * 0.41, 0.12, d * 0.12], { lit: 'gold' });
    });
  });
}
