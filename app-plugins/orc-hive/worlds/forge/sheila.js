import { TAU, line, clamp, ease, solid, cross, unit, plates, once, star } from '../amp/craft.js';
import { costumes, flourishes } from './encores.js';

// Sheila's portrait, in head space: about 45 portrait pixels to the unit.
// x is left/right, y is up, +z is towards the viewer when she looks up.
const skin = '#88c952',
  ivory = '#fff3d2',
  ink = '#281320',
  brass = '#ffad35';
const ends = [-1, 1],
  phi = Math.PI,
  zero = [0, 0, 0];
const diff = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const bump = (x, y, a, b) => Math.exp((-x * x) / (a * a) - (y * y) / (b * b));
const wave = (t) => Math.sin(phi * clamp(t));

// t is measured from the splash, not from the last render. Looking, bracing,
// celebrating and settling all scrub and pause with Townlet's clock.
const rest = {
  wink: 0,
  chuckle: 0,
  heave: 0,
  pump: 0,
  nod: 0,
  focus: 0,
  wonder: 0,
  glint: 0,
  curious: 0,
  grin: 0,
  laugh: 0,
  gasp: 0,
  pout: 0,
  tilt: 0,
  yaw: 0,
  pitch: 0,
  slide: 0,
  rise: 0,
  back: 0,
  hand: 0,
  turnHand: 0,
  wave: 0,
  squint: 0,
  pupil: 0,
  droop: 0,
  knit: 0,
};
const beat = (t, a, b, c, d) => ease(a, b, t) * ease(d, c, t);
export function react(q, t, theme, side) {
  Object.assign(q, rest);
  q.island = theme;
  q.phase = t;
  const magic = theme === 'amp',
    proud = theme === 'alpenglow';
  // The eyes find a moving target just before the head does. The shooting
  // star arcs much higher than the train; the brick bounces into view.
  q.look = side * beat(t, -2.29, -1.54, -1.01, -0.08);
  q.track = side * beat(t, -2.53, -2.21, -0.96, -0.21);
  q.lift = beat(t, -2.46, -2.04, -1.87, -1.31) * (magic ? 1 : proud ? 0.18 : 0.5) - beat(t, -1.72, -1.19, -0.78, -0.11) * (magic ? 0.96 : 0.53);
  q.drop = beat(t, -1.06, -0.03, 0.04, 0.38);
  q.brace = beat(t, -0.41, -0.035, 0.01, 0.23);
  q.catch = beat(t, 0.025, 0.355, 0.53, 1.14);
  q.blink = beat(t, -2.54, -2.45, -2.404, -2.275) * (theme === 'jellyfish' || proud ? 0 : 1);
  q.bright = beat(t, -2.4, -1.87, -1.36, -0.36);
  q.swing = beat(t, -0.006, 0.249, 0.271, 0.471) - 0.77 * beat(t, 0.342, 0.53, 0.57, 0.82) + 0.41 * beat(t, 0.71, 0.906, 0.92, 1.193);
  switch (theme) {
    case 'jellyfish':
      q.chuckle = beat(t, 0.066, 0.232, 0.841, 1.066);
      q.heave = beat(t, 0.014, 0.251, 0.29, 0.549) + 0.81 * beat(t, 0.434, 0.644, 0.68, 1.041);
      q.laugh = 0.42 * beat(t, -1.812, -1.221, -0.71, -0.11) + 0.66 * beat(t, 0.029, 0.236, 0.84, 1.384) + 0.34 * q.heave;
      q.tilt = -0.163 * q.chuckle;
      break;
    case 'bricks':
      q.curious = beat(t, -2.27, -1.85, -0.86, -0.22);
      q.wink = beat(t, 0.295, 0.418, 0.785, 0.967);
      q.grin = beat(t, 0.05, 0.322, 0.862, 1.397);
      q.tilt = 0.212 * q.wink + 0.12 * q.curious;
      break;
    case 'alpenglow':
      q.pump = beat(t, 0.063, 0.332, 0.559, 0.948);
      q.nod = beat(t, 0.385, 0.622, 0.665, 1.066);
      q.focus = beat(t, -2.29, -1.52, -0.49, 0.08);
      q.grin = beat(t, 0.05, 0.322, 0.862, 1.397);
      q.tilt = -0.091 * q.pump;
      break;
    case 'amp':
      q.wonder = beat(t, -2.225, -1.767, -0.54, 0.26);
      q.glint = beat(t, -1.91, -1.51, -0.12, 0.45);
      q.laugh = 0.92 * beat(t, 0.249, 0.555, 0.942, 1.421);
      q.tilt = 0.098 * q.wonder;
      break;
    case 'aero': {
      const read = beat(t, -0.45, -0.11, 0.54, 0.81),
        scan = read * (2 * ease(0.01, 0.38, t) - 1);
      q.curious = beat(t, -1.81, -1.19, -0.52, -0.1);
      q.track += scan * 1.28;
      q.yaw = 0.124 * scan;
      q.tilt = 0.175 * read + 0.09 * q.curious;
      q.focus = 0.92 * read;
      q.pout = 0.58 * read;
      q.back = -0.55 * read;
      q.pitch = 0.052 * read;
      q.nod = 0.64 * beat(t, 0.62, 0.809, 0.847, 1.12);
      q.grin = beat(t, 0.59, 0.865, 1.04, 1.45);
      break;
    }
    case 'hotel': {
      q.hand = beat(t, -0.08, 0.238, 0.975, 1.352);
      q.wave = q.hand * Math.sin((t - 0.21) * 15);
      q.turnHand = 0.43 * q.wave - 0.155 * q.hand;
      q.laugh = 0.81 * beat(t, -0.46, 0.243, 0.81, 1.39);
      q.tilt = 0.145 * q.hand - 0.038 * q.wave;
      q.slide = -0.453 * q.hand;
      q.rise = -0.19 * q.hand + 0.106 * q.wave;
      q.curious = 0.54 * beat(t, -1.96, -1.36, -0.74, -0.16);
      q.pupil = 0.14 * q.hand;
      break;
    }
    case 'fallback': {
      const wet = beat(t, 0.074, 0.195, 0.731, 1.027),
        shake = Math.sin(20 * (t - 0.071)) * wet;
      q.chuckle = wet;
      q.yaw = 0.387 * shake;
      q.slide = 0.32 * shake;
      q.tilt = -0.164 * shake;
      q.pitch = 0.105 * wet;
      q.swing += 0.99 * wet * Math.sin(20 * (t - 0.158));
      q.droop = 0.82 * wet;
      q.gasp = 0.77 * wet;
      q.laugh = beat(t, 0.82, 1.03, 1.168, 1.52);
      q.wonder = 0.49 * beat(t, -1.24, -0.69, -0.34, 0.07);
      break;
    }
    case 'headliner': {
      const high = beat(t, 0.275, 0.517, 0.836, 1.159);
      q.hand = beat(t, -0.149, 0.25, 0.882, 1.24);
      q.turnHand = -0.32 * q.hand;
      q.chuckle = beat(t, -0.098, 0.154, 0.909, 1.11);
      q.pitch = -0.215 * high;
      q.tilt = 0.11 * beat(t, -1.57, -0.879, -0.42, 0.14) - 0.236 * high;
      q.heave = 0.37 * q.hand + 0.49 * high;
      q.wonder = 0.96 * beat(t, -0.043, 0.181, 0.26, 0.581);
      q.laugh = (1 - q.wonder) * beat(t, -0.93, -0.335, 0.974, 1.407);
      q.slide = -0.245 * q.hand;
      break;
    }
    case 'upside-down': {
      const jolt = beat(t, 0.021, 0.187, 0.442, 0.998),
        shiver = beat(t, 0.206, 0.393, 0.782, 1.026);
      q.focus = beat(t, -2.13, -1.56, -0.783, -0.097);
      q.gasp = beat(t, -0.157, 0.139, 0.681, 1.093);
      q.knit = -q.gasp;
      q.pupil = -0.46 * q.gasp;
      q.slide = -0.893 * jolt + 0.105 * shiver * Math.sin(t * 38);
      q.back = 0.72 * jolt;
      q.rise = 0.36 * jolt;
      q.tilt = 0.226 * jolt + 0.039 * shiver * Math.sin(t * 38);
      q.pitch = -0.152 * jolt;
      q.track += 1.17 * shiver;
      q.yaw = 0.25 * shiver;
      q.droop = 1.5 * q.gasp;
      q.grin = beat(t, 0.99, 1.16, 1.236, 1.536);
      break;
    }
    case 'dino': {
      const cuddle = beat(t, -0.24, 0.315, 0.738, 1.428);
      q.wonder = 0.57 * beat(t, -2.18, -1.7, -1.022, -0.18);
      q.tilt = 0.286 * cuddle;
      q.slide = -0.38 * cuddle;
      q.pitch = 0.119 * cuddle;
      q.pupil = 0.32 * cuddle;
      q.droop = 0.54 * cuddle;
      q.knit = -0.88 * cuddle;
      q.laugh = 0.66 * cuddle;
      q.rise = -0.34 * cuddle + 0.12 * Math.sin(t * 14) * cuddle;
      break;
    }
    case 'synthwave': {
      const dance = beat(t, -0.789, -0.267, 0.922, 1.451),
        sway = dance * Math.sin(8.42 * t);
      q.tilt = 0.216 * sway;
      q.slide = 0.532 * sway;
      q.yaw = -0.181 * sway;
      q.pitch = 0.116 * dance * Math.sin(16.84 * t - 0.35);
      q.rise = 0.24 * dance * Math.cos(16.84 * t);
      q.swing += 0.83 * Math.cos(8.42 * t) * dance;
      q.grin = dance;
      q.curious = 0.72 * dance;
      break;
    }
    case 'swamp': {
      q.hand = beat(t, -0.114, 0.39, 0.991, 1.405);
      q.turnHand = -0.86 * q.hand;
      q.focus = beat(t, -1.923, -1.199, 0.616, 0.965);
      q.knit = 0.89 * q.focus;
      q.yaw = 0.281 * q.hand;
      q.track += 1.14 * q.hand;
      q.tilt = -0.181 * q.hand;
      q.pupil = -0.1 * q.hand;
      q.slide = -0.428 * q.hand;
      q.grin = beat(t, 0.59, 0.933, 1.127, 1.504);
      q.pout = 0.62 * q.focus * (1 - q.grin);
      break;
    }
    case 'basics': {
      const breath = beat(t, -0.73, -0.283, -0.084, 0.243),
        puff = beat(t, -0.048, 0.214, 0.661, 0.938);
      q.back = 0.394 * breath - 0.578 * puff;
      q.pout = puff;
      q.chuckle = puff;
      q.wonder = 0.282 * breath * (1 - puff);
      q.pitch = -0.15 * puff;
      q.yaw = -0.25 * puff;
      q.tilt = 0.103 * breath - 0.165 * puff;
      q.slide = -0.391 * puff;
      q.track -= beat(t, 0.749, 0.909, 1.135, 1.456);
      q.lift += beat(t, 0.789, 1.012, 1.161, 1.498);
      q.grin = 0.6 * beat(t, 0.841, 1.022, 1.133, 1.473);
      break;
    }
    case 'phosphor': {
      const first = beat(t, -1.82, -1.7, -1.15, -1.032),
        second = beat(t, -0.73, -0.641, -0.222, -0.109);
      q.tilt = 0.142 * first - 0.128 * second;
      q.focus = first + second + beat(t, 0.015, 0.13, 0.234, 0.374);
      q.nod = 0.84 * beat(t, 0.14, 0.228, 0.279, 0.387);
      q.hand = beat(t, 0.22, 0.416, 1.007, 1.316);
      q.turnHand = -0.109 * q.hand;
      q.grin = q.hand;
      q.knit = 0.733 * q.hand;
      q.squint = 0.15 * q.hand;
      q.slide = -0.526 * q.hand;
      q.rise = 0.149 * q.hand;
      break;
    }
    case 'orbit': {
      const follow = beat(t, -0.092, 0.221, 1.044, 1.478),
        a = TAU * ease(-0.064, 1.371, t) - 1.028;
      q.track += 1.34 * follow * Math.sin(a);
      q.lift += follow * (0.623 - 0.443 * Math.cos(a));
      q.tilt = follow * 0.195 * Math.cos(a);
      q.yaw = 0.391 * follow * Math.sin(a - 0.29);
      q.pitch = -0.186 * follow * (0.89 - 0.363 * Math.cos(a));
      q.slide = 0.357 * follow * Math.sin(a - 0.37);
      q.pupil = 0.263 * follow;
      q.wonder = 0.64 * beat(t, 0.08, 0.359, 0.803, 1.211);
      q.laugh = (1 - q.wonder) * beat(t, 0.792, 1.016, 1.239, 1.53);
      break;
    }
  }
  q.perk = 0.73 * q.wonder + 0.59 * q.bright + q.catch + 0.46 * q.swing + 0.48 * q.heave - 0.64 * q.brace - 2.76 * q.droop;
}

// Cache the control grids, including normals and per-vertex occlusion. The
// renderer packs all stationary parts into the same draw as the head.
function patch(k, name, c, kind, n, m, vertex, tint = (u, v) => [u, v, 1]) {
  const { shape, colors } = once('Sheila ' + name, () => {
    const grid = line(m, (j) => line(n, (i) => vertex(i, j)));
    const get = (x, y) => grid[clamp(y, 0, m)][(x + n) % n];
    const nodes = grid.map((row, j) =>
      row.map((p, i) => {
        let across = diff(get(i + 1, j), get(i - 1, j));
        if (Math.hypot(...across) < 1e-4) {
          const next = j === 0 ? 1 : m - 1;
          across = diff(get(i + 1, next), get(i - 1, next));
        }
        const down = diff(get(i, j + 1), get(i, j - 1));
        const normal = unit(cross(down, across));
        return [[...p, ...normal], tint(i / n, j / m, ...p).map((b) => Math.round(clamp(b) * 255))];
      }),
    );
    const data = [],
      rgb = [];
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const a = nodes[j][i],
          b = nodes[j + 1][i],
          c = nodes[j + 1][i + 1],
          d = nodes[j][i + 1];
        for (const [vec, col] of [a, b, c, a, c, d]) {
          data.push(...vec);
          rgb.push(...col);
        }
      }
    return { shape: solid(data), colors: Uint8Array.from(rgb) };
  });
  k.mesh(c, shape, zero);
  const p = k.drawing.pieces.at(-1);
  p.surface = kind;
  p.shape.rim = colors;
}

// A sculptor's stroke has a taper and an independent front-to-back radius.
// Keep the frame on the camera-facing side through the turns of a braid.
function curve(nodes, t) {
  const last = nodes.length - 1,
    f = clamp(t) * last,
    i = Math.min(last - 1, Math.floor(f)),
    s = f - i;
  const a = nodes[Math.max(i - 1, 0)],
    b = nodes[i],
    c = nodes[i + 1],
    d = nodes[Math.min(last, i + 2)];
  return b.map((x, j) => x + 0.5 * s * (c[j] - a[j] + s * (2 * a[j] - 5 * x + 4 * c[j] - d[j] + s * (3 * (x - c[j]) + d[j] - a[j]))));
}
function lock(k, name, c, points, kind = 11, segments = 20, sides = 12) {
  const path = typeof points === 'function' ? points : (t) => curve(points, t);
  const frames = once('sweep ' + name, () =>
    line(segments, (t) => {
      const [x, y, z, r, d = r] = path(t),
        tangent = unit(diff(path(clamp(t + 0.002)), path(clamp(t - 0.002))));
      const across = unit([-tangent[1], tangent[0], 0]);
      return { pos: [x, y, z], across, front: cross(tangent, across), w: Math.max(0.002, r), h: Math.max(0.002, d) };
    }),
  );
  patch(
    k,
    name,
    c,
    kind,
    sides,
    segments,
    (u, v) => {
      const { pos, across, front, w, h } = frames[Math.round(segments * v)],
        a = TAU * (u - 0.5);
      return pos.map((x, i) => x + w * Math.sin(a) * across[i] + h * Math.cos(a) * front[i]);
    },
    (u, v) => [u, v, 0.45 + 0.55 * Math.pow(wave(v), 0.38)],
  );
}

// Full cheeks, a tapered jaw and a short rounded chin. Push the face out
// around the smile and recede under the eyes, brows and each tusk.
function section(y) {
  const t = clamp((0.02 - y) / 3.9, -1, 1),
    r = Math.sqrt(1 - t * t);
  return [3.15 * r * (1 - 0.207 * ease(0.46, 1, t)) * (1 + 0.04 * bump(0, t - 0.44, 1, 0.22)), 2.79 * r, 0.94 * Math.max(0, t) ** 1.54];
}
function face(x, y) {
  x = Math.abs(x);
  const [w, d, z] = section(y);
  return (
    z +
    d * Math.sqrt(Math.max(0, 1 - (x / Math.max(0.001, w)) ** 2)) +
    0.34 * bump(x - 2.11, y + 1.112, 0.71, 0.58) -
    0.263 * bump(x - 1.57, y + 0.45, 0.81, 0.58) +
    0.075 * bump(x - 1.5, y - 0.4, 0.87, 0.34) +
    0.18 * bump(x, y + 1.95, 1.27, 0.9) +
    0.19 * bump(x, y + 2.99, 1, 0.59) -
    0.18 * bump(x - 1.19, y + 2.21, 0.42, 0.4) -
    0.028 * bump(x, y + 2.5 - 0.32 * x * x, 1.05, 0.104) +
    0.037 * bump(x, y + 2.67 - 0.32 * x * x, 0.87, 0.181)
  );
}
function portrait(k) {
  patch(
    k,
    'face',
    skin,
    9,
    98,
    68,
    (u, v) => {
      const a = (u - 0.5) * TAU,
        y = 0.02 + 3.9 * Math.cos(phi * v),
        [w, d, z] = section(y),
        x = w * Math.sin(a);
      return [x, y, Math.cos(a) > 0 ? face(x, y) : z + d * Math.cos(a)];
    },
    (u, v, px, y, z) => {
      const x = Math.abs(px),
        f = ease(0.1, 1.54, z);
      const underFringe = px < 1.54 ? 1.22 + 1.51 * ease(-1.16, 1.63, px) : 2.85 - 1.34 * (px - 1.55);
      const shadow =
        0.74 * bump(x - 1.58, y + 0.37, 0.82, 0.606) +
        0.47 * bump(x - 1.43, y - 0.62, 0.83, 0.21) +
        0.92 * bump(x, y + 1.92, 0.61, 0.29) +
        0.97 * bump(x - 1.301, y + 2.14, 0.37, 0.43) +
        0.23 * bump(x, y + 2.48 - 0.32 * x * x, 1.04, 0.178) +
        0.67 * ease(underFringe - 0.48, underFringe + 0.31, y);
      const edge = 1 - 0.73 * ease(2.48, 3.18, x) - 0.51 * ease(3.1, 3.98, -y);
      const a = (1 - f * Math.min(0.92, shadow)) * edge;
      const blush = bump(x - 2.15, y + 1.36, 0.65, 0.4) * f;
      return [0.86 * a + 0.76 * blush, a * (1 - 0.29 * blush), a * (1 - 0.09 * blush)];
    },
  );
}

function ear(k, side, trip) {
  // A leaf with a pronounced folded rim, a translucent warm hollow and a
  // rounded lobe. Follow the edge all the way around the back.
  patch(
    k,
    'leaf',
    '#9cdf40',
    9,
    44,
    22,
    (u, v) => {
      const a = -TAU * u,
        dx = Math.sin(a),
        dy = Math.cos(a),
        r = Math.sin(phi * v);
      const point = Math.pow(Math.max(0, 0.81 * dx + 0.5864 * dy), 11);
      const x = 3.723 + r * (1.13 * dx + 0.765 * point),
        y = -0.09 + r * (1.082 * dy + 0.913 * point + 0.42 * dx);
      const z = 0.58 * Math.cos(phi * v) - 0.67 * Math.exp(-((r * r) / 0.35)) * (v < 0.5 ? 1 : 0) + 0.16 - 0.33 * (x - 3.66) + 0.19 * y;
      return [x, y, z];
    },
    (u, v) => {
      const h = ease(0.09, 0.32, v) * (1 - ease(0.41, 0.82, v));
      return [0.55 + 0.45 * h, 0.26 + 0.74 * h, 0.39 + 0.61 * h];
    },
  );
  k.ball('#81bd39', [0.441, 0.44, 0.38], [3.732, -0.827, 0.088], { smooth: true, detail: 2 });
  k.moving(
    { at: [3.989, -0.74, 0.365], turn: 0.61 },
    (hoop) => {
      hoop.ball('#ffce64', 0.147, zero, { detail: 2, smooth: true });
      patch(hoop, 'hoop', brass, 7, 28, 10, (u, v) => {
        const a = TAU * u,
          b = TAU * v,
          r = 0.369 + 0.125 * Math.cos(b);
        return [r * Math.sin(a), -0.352 + 1.15 * r * Math.cos(a), 0.074 + 0.125 * Math.sin(b)];
      });
    },
    (hoop) => {
      hoop.rotation.z = side * 0.07 * Math.sin(trip.time * 2.8) + side * 0.14 * trip.look - 0.405 * trip.swing - side * 0.86 * trip.tilt - 0.14 * trip.perk;
      hoop.rotation.x = 0.17 * trip.swing + 0.15 * trip.nod;
    },
  );
}

// One curved ribbon conforms to the muzzle. Each shape has the same five
// bands (outline, teeth, inside, tongue, outline). Thin bands collapse to
// nothing in a closed smile. Only this tiny position buffer changes.
function expression(halfWidth, centre, arc, height, teeth, tongue, lopsided) {
  const cols = line(36, (t) => {
    const u = -Math.cos(phi * t),
      x = halfWidth * u;
    const r = Math.sqrt(Math.max(0, 1 - u * u));
    const middle = centre + arc * u * u + lopsided * u;
    const top = middle + height * r * 0.5,
      bottom = middle - height * r * 0.5;
    const tooth = teeth * ease(0.97, 0.63, Math.abs(u)) * r ** 0.6;
    const lip = tongue * Math.sqrt(clamp(1 - (u / 0.711) ** 2));
    const rim = 0.061 * r ** 0.74;
    return [top + rim, top, top - tooth, bottom + lip, bottom, bottom - rim].map((y) => [x, y, face(x, y) + 0.088]);
  });
  const bands = [];
  for (let j = 0; j < 5; j++) {
    const points = [];
    for (let i = 0; i + 1 < cols.length; i++) {
      const a = cols[i][j],
        b = cols[i][j + 1],
        c = cols[i + 1][j + 1],
        d = cols[i + 1][j];
      points.push(...a, ...b, ...c, ...a, ...c, ...d);
    }
    bands.push(points);
  }
  return Float32Array.from(bands.flat());
}
function mouth(k, q) {
  const { smile, laugh, grin, o, gasp, pout, parts } = once('Sheila expressions', () => {
    const smile = expression(1.175, -2.498, 0.475, 0.012, 0, 0, 0);
    const delta = (shape) => shape.map((v, i) => v - smile[i]);
    const laugh = delta(expression(1.197, -2.663, 0.578, 0.795, 0.159, 0.233, 0));
    const grin = delta(expression(1.201, -2.539, 0.493, 0.403, 0.317, 0, 0.069));
    const o = delta(expression(0.409, -2.652, 0, 0.778, 0, 0.151, 0));
    const gasp = delta(expression(0.841, -2.623, -0.214, 0.71, 0.287, 0.112, 0));
    const pout = delta(expression(0.315, -2.479, 0.04, 0.272, 0, 0.039, 0.023));
    const parts = ['#371622', '#fff5d8', '#531a32', '#ff7180', '#371622'].map((color, j) => {
      const data = [],
        step = smile.length / 5;
      for (let i = j * step; i < (j + 1) * step; i += 3) {
        data.push(smile[i], smile[i + 1], smile[i + 2], 0.31 * smile[i], -0.35, 1);
      }
      return [color, solid(data)];
    });
    return { smile, laugh, grin, o, gasp, pout, parts };
  });
  let resting = false;
  k.moving(
    {},
    (m) => {
      for (const [c, shape] of parts) {
        m.mesh(c, shape, zero);
        m.drawing.pieces.at(-1).surface = c === '#fff5d8' ? 14 : 13;
      }
    },
    (m) => {
      const neutral = !(q.laugh || q.grin || q.wonder || q.gasp || q.pout);
      if (resting && neutral) return;
      resting = neutral;
      const p = m.children[0].geometry.attributes.position,
        buffer = p.array;
      for (let i = 0; i < buffer.length; i++)
        buffer[i] = smile[i] + q.laugh * laugh[i] + q.grin * grin[i] + q.wonder * o[i] + q.gasp * gasp[i] + q.pout * pout[i];
      p.needsUpdate = true;
    },
  );
}
function features(k, trip) {
  mouth(k, trip);
  for (const s of ends)
    k.group({ scale: [s, 1, 1] }, () => {
      const base = [
        [1.507, -1.606, 2.77, 0],
        [1.487, -1.69, 2.808, 0.085],
        [1.409, -1.955, 2.77, 0.165],
        [1.287, -2.26, 2.622, 0.254],
        [1.236, -2.37, 2.524, 0.236],
        [1.2, -2.439, 2.403, 0],
      ];
      lock(
        k,
        'tusk shadow',
        '#4a301d',
        (t) => {
          const [x, y, z, r] = curve(base, t);
          return [x, y - 0.015, z - 0.114, r * 1.135];
        },
        13,
        15,
        10,
      );
      lock(k, 'ivory', ivory, base, 14, 18, 14);
    });
  const tip = [0, -0.921, 2.893],
    l = [-0.648, -1.763, 3.055],
    r = [0.648, -1.763, 3.055],
    ridge = [0, -1.785, 3.536],
    base = [0, -2.003, 3.094];
  const start = k.drawing.pieces.length;
  for (const [c, verts] of [
    ['#679733', [tip, l, ridge]],
    ['#33552a', [tip, ridge, r]],
    ['#213720', [ridge, l, base, r]],
    ['#294821', [l, tip, [0, -1.5, 2.37], base]],
    ['#253a1b', [tip, r, base, [0, -1.5, 2.37]]],
  ])
    k.mesh(c, plates([verts]), zero);
  for (const p of k.drawing.pieces.slice(start)) p.surface = 13;
  lock(k, 'nose rim', '#aff371', [l.concat(0.018), [-0.56, -1.635, 3.062, 0.051], tip.concat(0.02), [0.111, -1.066, 2.959, 0]], 6, 16, 7);
}

function gaze(k, trip) {
  // Separate rigs so one eye can wink while the other meets the viewer.
  for (const s of ends)
    k.group({ scale: [s, 1, 1] }, () => {
      const shut = () => Math.max(trip.blink, trip.chuckle, s < 0 ? trip.wink : 0);
      k.moving(
        { at: [0, -0.446, 0] },
        (eyes) => {
          const white = (u, r) => {
            const a = TAU * u,
              dx = 0.63 * Math.sin(a) * r,
              dy = 0.51 * Math.cos(a) * r;
            return [1.596 + dx + 0.097 * dy, dy + 0.171 * dx + 0.018, 2.434 - 0.419 * dx + 0.444 * Math.max(0, 1 - r * r) ** 0.69 + 0.014 * dy];
          };
          const lens = (x, y, z, r) => [x, y, z - 0.042, r];
          patch(
            eyes,
            'white',
            '#fff9ed',
            10,
            32,
            11,
            (u, v) => white(1 - u, v),
            (u, v, x, y) => [1 - 0.39 * v ** 6 - 0.21 * ease(0.12, 0.56, y), v, 1],
          );
          lock(
            eyes,
            'lower lid',
            '#352022',
            (t) => {
              const [x, y, z] = white(0.21 + 0.57 * t, 1);
              return lens(x, y, z, 0.049 * wave(t) ** 0.2);
            },
            13,
            21,
            8,
          );
          lock(
            eyes,
            'liner',
            '#29111d',
            (t) => {
              const [x, y, z] = white(-0.3 + 0.55 * t, 1);
              return [x, y + 0.035, z + 0.01, (0.049 + 0.077 * t) * wave(t) ** 0.28];
            },
            13,
            21,
            10,
          );
          for (let j = 0; j < 3; j++) {
            const [x, y, z] = white(0.102 + j * 0.052, 0.986);
            lock(
              eyes,
              'lash' + j,
              ink,
              [
                [x - 0.105, y - 0.051, z + 0.043, 0.023],
                [x + 0.12, y + 0.055, z + 0.033, 0.103],
                [x + 0.304 + j * 0.041, y + 0.23 - j * 0.061, z + 0.024, 0.062],
                [x + 0.374 + j * 0.084, y + 0.461 - j * 0.093, z + 0.012, 0],
              ],
              13,
              11,
              7,
            );
          }
          eyes.moving(
            { at: [1.513, 0.014, 2.979], turn: 0.24 },
            (iris) => {
              patch(
                iris,
                'iris',
                '#632a17',
                12,
                32,
                9,
                (u, v) => [-0.326 * v * Math.sin(TAU * u), 0.335 * v * Math.cos(TAU * u), 0.074 - 0.116 * v * v],
                (u, v, x, y) => [x / 0.66 + 0.5, y / 0.68 + 0.5, v],
              );
              for (const [x, y, r] of [
                [-0.085 * s, 0.118, 0.079],
                [0.098 * s, -0.125, 0.032],
              ]) {
                iris.ball('#fffcf6', [r, r * 0.89, r * 0.53], [x, y, 0.059], { smooth: true, glow: 0.29 });
                iris.drawing.pieces.at(-1).surface = 10;
              }
              iris.moving(
                { at: [-0.043 * s, 0.047, 0.114] },
                (light) => {
                  light.mesh('#fff2a2', star(4, 0.242, 0.082, 0.068), zero, { glow: 0.94 });
                },
                (light) => {
                  light.visible = trip.glint > 0.03;
                  light.scale.setScalar(trip.glint * (0.96 + 0.13 * Math.sin(trip.time * 10)));
                  light.rotation.z = s * 0.249 * Math.sin(trip.time * 6);
                },
              );
            },
            (p) => {
              p.position.x = s * (0.138 * trip.track + 0.014 * Math.sin(trip.time * 4) * trip.bright) - 0.046 * trip.drop;
              p.position.y = -0.121 * trip.drop + 0.096 * trip.lift + 0.016 * trip.catch - 0.037 * trip.nod + 0.009 * Math.sin(trip.time * 2);
              p.scale.setScalar(1 + 0.078 * trip.bright - 0.054 * trip.focus + 0.067 * trip.grin + trip.pupil);
            },
          );
        },
        (eyes) => {
          const open = 1 - shut();
          eyes.visible = open > 0.29;
          eyes.scale.y =
            Math.max(0.07, open) *
            (1 +
              0.19 * trip.wonder +
              0.068 * trip.bright -
              0.169 * trip.focus -
              0.25 * trip.nod -
              0.16 * trip.brace +
              0.101 * s * trip.curious +
              0.052 * trip.wink -
              0.086 * trip.laugh +
              0.26 * trip.gasp -
              trip.squint);
          eyes.position.y = (eyes.scale.y - 1) * 0.074 + 0.108 * trip.chuckle;
        },
      );
      k.moving(
        {},
        (lids) => {
          patch(
            lids,
            'closed lids',
            '#8cca4e',
            9,
            24,
            10,
            (u, v) => {
              const x = 1.592 - 0.745 * v * Math.sin(TAU * u),
                y = -0.423 + 0.485 * v * Math.cos(TAU * u);
              return [x, y, face(x, y) + 0.364 * (1 - v * v) - 0.041];
            },
            (u, v) => [0.94 - 0.29 * v * v, 0.95 - 0.19 * v * v, 0.94 - 0.18 * v * v],
          );
          lock(
            lids,
            'closed lash',
            ink,
            (t) => {
              const x = 0.891 + t * 1.497,
                y = -0.621 + 0.342 * wave(t) ** 0.93 + 0.102 * t;
              return [x, y, face(x, y) + 0.077 + 0.35 * wave(t), 0.113 * wave(t) ** 0.41];
            },
            13,
            19,
            9,
          );
          for (const j of [0, 1])
            lock(
              lids,
              'tip' + j,
              ink,
              [
                [2.01, -0.361, 2.409, 0.025],
                [2.179, -0.413, 2.272, 0.086],
                [2.39 + j * 0.11, -0.329 - j * 0.108, 2.046, 0.063],
                [2.508 + 0.15 * j, -0.122 - 0.157 * j, 1.913, 0],
              ],
              13,
              9,
              7,
            );
        },
        (lids) => {
          lids.visible = 1 - shut() <= 0.29;
          lids.position.y = 0.072 * trip.chuckle - 0.062 * trip.blink;
        },
      );
      k.moving(
        { at: [1.605, 0.782, 0] },
        (brows) => {
          lock(
            brows,
            'arch',
            '#44231e',
            (t) => {
              const [x, y, r] = curve(
                [
                  [0.692, 0.462, 0],
                  [0.787, 0.505, 0.169],
                  [1.191, 0.735, 0.173],
                  [1.71, 0.945, 0.149],
                  [2.079, 0.978, 0.13],
                  [2.371, 0.882, 0.081],
                  [2.537, 0.671, 0],
                ],
                t,
              );
              return [x - 1.605, y - 0.782, face(x, y) + 0.079, r, 0.73 * r];
            },
            11,
            22,
            10,
          );
        },
        (b) => {
          const playful = trip.curious + trip.wink;
          b.position.y =
            0.119 * trip.bright +
            0.253 * trip.wonder +
            0.113 * trip.catch +
            0.121 * trip.heave -
            0.114 * trip.brace -
            0.132 * trip.nod -
            0.068 * trip.focus +
            (0.052 + s * 0.245) * playful +
            0.253 * trip.gasp -
            0.077 * trip.knit;
          b.rotation.z = -0.218 * trip.wonder - 0.139 * trip.chuckle + 0.119 * trip.focus - s * 0.175 * playful + 0.074 * trip.nod + 0.398 * trip.knit;
          b.position.z = -0.112 * b.position.y;
        },
      );
    });
}

const chestnut = '#743d2e',
  burnt = '#5d3024',
  honey = '#854b33',
  umber = '#49261c';
function fringe(k) {
  patch(
    k,
    'crown',
    burnt,
    11,
    52,
    22,
    (u, v) => {
      const a = TAU * (u - 0.5),
        b = v * (2.036 - 1.09 * Math.max(0, Math.cos(a)) ** 0.88),
        r = Math.sin(b) * (1 + 0.024 * Math.cos(13 * a + 2 * b));
      return [3.525 * r * Math.sin(a), 0.254 + 4.089 * Math.cos(b), -0.351 + 2.816 * r * Math.cos(a)];
    },
    (u, v) => [u, v, 0.52 + 0.27 * wave(v)],
  );
  // Each sweep meets at the off-centre part of Sheila's hair. The last
  // two points of the longest one turn up beyond her temple.
  const waves = [
    [
      burnt,
      [
        [1.63, 3.364, 1.362, 0.031],
        [1.25, 3.945, 1.182, 0.389],
        [0.26, 4.161, 0.922, 0.431],
        [-1.238, 3.778, 0.815, 0.531],
        [-2.96, 2.466, 0.51, 0.49],
        [-3.641, 0.939, 0.43, 0.216],
        [-3.398, 0.379, 0.74, 0.01],
      ],
    ],
    [
      chestnut,
      [
        [1.622, 3.298, 1.677, 0.038],
        [0.86, 3.733, 1.834, 0.422],
        [-0.45, 3.745, 1.701, 0.536],
        [-1.95, 3.104, 1.492, 0.584],
        [-3.12, 1.866, 1.083, 0.467],
        [-3.613, 0.678, 0.679, 0.031],
      ],
    ],
    [
      burnt,
      [
        [1.582, 3.314, 1.862, 0.078],
        [0.72, 3.535, 2.085, 0.328],
        [-0.668, 3.348, 2.135, 0.558],
        [-2.052, 2.517, 1.982, 0.51],
        [-3.32, 1.021, 1.461, 0.384],
        [-3.44, 0.435, 1.34, 0.01],
      ],
    ],
    [
      chestnut,
      [
        [1.578, 3.318, 1.88, 0.034],
        [0.893, 3.249, 2.44, 0.387],
        [-0.186, 2.94, 2.664, 0.596],
        [-1.455, 2.278, 2.54, 0.602],
        [-2.82, 1.378, 1.971, 0.387],
        [-3.54, 0.904, 1.522, 0.18],
        [-4.021, 0.836, 1.34, 0],
      ],
    ],
    [
      burnt,
      [
        [1.55, 3.321, 1.918, 0.011],
        [1.207, 2.995, 2.564, 0.316],
        [0.412, 2.315, 2.814, 0.429],
        [-0.386, 1.654, 2.89, 0.307],
        [-1.327, 1.153, 2.752, 0],
      ],
    ],
    [
      umber,
      [
        [1.645, 3.328, 1.28, 0],
        [1.964, 3.599, 1.035, 0.372],
        [2.73, 3.078, 0.89, 0.521],
        [3.413, 1.522, 0.399, 0.362],
        [3.65, 0.488, 0.298, 0.061],
      ],
    ],
    [
      chestnut,
      [
        [1.57, 3.318, 1.595, 0.028],
        [2.085, 3.32, 1.54, 0.314],
        [2.821, 2.773, 1.509, 0.539],
        [3.416, 1.735, 0.985, 0.472],
        [3.583, 0.455, 0.474, 0.048],
      ],
    ],
    [
      burnt,
      [
        [1.583, 3.331, 1.816, 0.054],
        [2.147, 3.048, 1.907, 0.359],
        [2.681, 2.479, 1.853, 0.453],
        [3.324, 1.576, 1.338, 0.461],
        [3.757, 0.97, 0.901, 0],
      ],
    ],
    [
      chestnut,
      [
        [1.58, 3.328, 1.932, 0],
        [1.819, 2.879, 2.238, 0.235],
        [2.328, 2.094, 2.172, 0.325],
        [2.964, 1.446, 1.861, 0.312],
        [3.56, 1.151, 1.47, 0.227],
        [3.739, 0.663, 1.269, 0],
      ],
    ],
  ];
  waves.forEach(([color, pts], i) => lock(k, 'swoop' + i, color, pts, 11, 24, 14));
}
function plait(k, s, trip) {
  // The paths are offset by one third of a turn. They cross successively
  // over and under one another, ending in a hammered copper binding.
  lock(k, 'temple', burnt, [
    [2.58, 2.38, 0.772, 0.135],
    [3.036, 1.513, 0.926, 0.506],
    [3.289, 0.383, 0.861, 0.496],
    [3.066, -0.646, 0.639, 0.424],
    [3.183, -1.868, 0.548, 0.321],
  ]);
  for (let i = 0; i < 3; i++) {
    lock(
      k,
      'twist' + i,
      i === 1 ? chestnut : burnt,
      [
        [2.491, 0.39 + i * 0.875, 1.052, 0.16],
        [2.936, -0.156 + i * 0.875, 1.196, 0.338],
        [3.322, -0.69 + i * 0.875, 1.036, 0.324],
        [3.526, -1.585 + i * 0.875, 0.531, 0],
      ],
      11,
      14,
    );
  }
  k.moving(
    { at: [3.102, -1.06, 0.857] },
    (braid) => {
      const centre = (t) => [0.268 * wave(t - 0.14) + 0.418 * t, -2.769 * t, 0.414 * t + 0.12 * wave(t)];
      for (let n = 0; n < 3; n++)
        lock(
          braid,
          'plait' + n,
          [chestnut, honey, burnt][n],
          (t) => {
            const a = TAU * (1.13 * t + n / 3 + 0.044),
              [x, y, z] = centre(t),
              f = 0.54 + 0.46 * wave(t) ** 0.38;
            return [x + 0.424 * f * Math.sin(a), y, z + 0.253 * f * Math.sin(2 * a), 0.397 * f, 0.404 * f];
          },
          11,
          44,
          10,
        );
      braid.group({ at: centre(1), lean: -0.136, scale: [1, 0.922, 1] }, () => {
        const first = braid.drawing.pieces.length;
        braid.spun(
          '#da722f',
          [
            [0, -0.185],
            [0.451, -0.184],
            [0.533, -0.12],
            [0.55, 0.129],
            [0.481, 0.184],
            [0, 0.189],
          ],
          zero,
          { sides: 22 },
        );
        for (const y of [-0.161, 0.159]) braid.ring('#ffc454', [0.501, 0.081], [0, y, 0], { sides: 22 });
        braid.ball('#ffcf5d', 0.107, [0, 0, 0.534], { smooth: true });
        for (const p of braid.drawing.pieces.slice(first)) p.surface = 7;
        for (let l = -1; l < 2; l++)
          lock(
            braid,
            'tuft' + l,
            l === 0 ? chestnut : burnt,
            [
              [l * 0.152, 0.096, 0, 0.164],
              [l * 0.232, -0.341, l === 0 ? 0.197 : 0, 0.299],
              [l * 0.215, -0.75, l === 0 ? 0.236 : 0, 0.297],
              [l * 0.136, -1.082, 0.162, 0.181],
              [-0.085, -1.37, 0.338, 0.008],
            ],
            11,
            14,
            10,
          );
      });
    },
    (braid) => {
      braid.rotation.z =
        s * 0.066 * Math.sin(2.45 * trip.time + s * 0.7) -
        s * 0.114 * trip.look +
        0.157 * trip.swing -
        s * 0.73 * trip.tilt +
        0.12 * trip.heave -
        (s > 0 ? 0.12 * trip.pump : 0);
      braid.rotation.x = 0.049 * Math.cos(2.43 * trip.time) + 0.076 * trip.drop - 0.124 * trip.swing + 0.156 * trip.nod;
    },
  );
}

export function sheila(k, trip) {
  k.moving(
    { at: [0, 11.43, -3.73], scale: 1.155 },
    (head) => {
      portrait(head);
      for (const s of ends)
        head.group({ scale: [s, 1, 1] }, () => {
          head.moving(
            { at: [2.86, 0, 0] },
            (fold) => {
              fold.group({ at: [-2.86, 0, 0] }, () => ear(fold, s, trip));
            },
            (fold) => {
              fold.rotation.z = 0.119 * trip.perk + 0.098 * s * trip.wink + 0.026 * Math.sin(trip.time * 2.82 + s);
            },
          );
          plait(head, s, trip);
        });
      fringe(head);
      features(head, trip);
      gaze(head, trip);
      costumes(head, trip);
    },
    (head) => {
      const t = trip.time;
      const pitch = 0.181 * trip.drop - 0.083 * trip.lift - 0.135 * trip.heave + 0.266 * trip.nod - 0.118 * trip.pump - 0.062 * trip.catch + trip.pitch;
      head.rotation.set(
        -0.705 + pitch + 0.022 * Math.sin(t * 1.65),
        0.334 * trip.look - 0.046 * trip.wink + 0.018 * Math.sin(t) + trip.yaw,
        -0.091 * trip.look + trip.tilt + 0.023 * Math.cos(t * 1.62),
        'YXZ',
      );
      head.position.y =
        0.075 * Math.sin(t * 2.32) + 0.368 * trip.catch - 0.291 * trip.brace + 0.252 * trip.heave - 0.338 * trip.nod + 0.104 * trip.wonder + trip.rise;
      head.position.x = 0.23 * trip.look - 0.286 * trip.pump - 0.109 * trip.chuckle + trip.slide;
      head.position.z = 0.319 * trip.brace + 0.211 * trip.nod - 0.223 * trip.heave - 0.129 * trip.catch - trip.back;
    },
  );
  k.group({ at: [0, 11.43, -3.73], scale: 1.155, tilt: -0.72 }, () => flourishes(k, trip));
}
