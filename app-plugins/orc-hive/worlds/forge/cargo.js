import { TAU, line, wires, plates, star, surface } from '../amp/craft.js';
import { finish } from './enamel.js';

// Each island sends a miniature of its own. Model space: y up, +z towards
// the camera. Keep silhouettes and colour separations readable at map scale.
const brass = '#ffa427',
  sun = '#ffda49',
  cream = '#fff9d8',
  ice = '#93fbff',
  dark = '#212038',
  pink = '#ff4886',
  red = '#ee3028';
const front = { tilt: Math.PI / 2, sides: 20 },
  shine = { glow: 0.65 },
  round = { round: 0.095 },
  soft = { smooth: true };
const sides = [-1, 1];
const ribbon = (k, c, points, w, glow = 0.44) => k.mesh(c, wires([points], w, 6), [0, 0, 0], { glow });
const disc = (k, c, x, y, z, r, d = 0.07, glow = 0.02) => k.post(c, [r, d], [x, y, z], { ...front, glow });
const badge = (k, c, x, y, z, r) => k.mesh(c, star(5, r, r * 0.53, 0.08), [x, y, z], shine);

function medusa(k, beat) {
  // A pearl in the arms of a tiny bioluminescent moon jelly. The scalloped
  // bell contracts a moment before the trailing arms, like a swimming kick.
  k.moving(
    { at: [0, 0.13, 0] },
    (cap) => {
      const bell = surface(
        (u, v) => {
          const a = TAU * u,
            lobe = Math.cos(a * 10),
            r = Math.sin(v * 1.68) * (1.42 + 0.056 * lobe * v);
          return [r * Math.sin(a), 1.31 * Math.cos(v * 1.62) + 0.15 * lobe * v ** 5, r * Math.cos(a)];
        },
        { across: 50, along: 10 },
      )[0][1];
      cap.mesh('#f050ad', bell, [0, 0, 0], { glow: 0.35 });
      cap.ring('#fc97ee', [1.33, 0.112], [0, 0.006, 0], { sides: 30, glow: 0.94 });
      for (let i = 0; i < 10; i++) {
        const a = (i * TAU) / 10;
        cap.ball(i % 2 ? ice : '#ffd5fc', [0.42, 0.23, 0.39], [Math.sin(a) * 1.11, -0.07, Math.cos(a) * 1.11], { ...soft, glow: 0.66 });
      }
      for (const [x, y, z, r] of [
        [-0.56, 0.97, 0.79, 0.19],
        [-0.22, 1.15, 0.71, 0.11],
        [-0.84, 0.72, 0.83, 0.086],
        [0.58, 1, 0.73, 0.08],
      ])
        cap.ball('#fff2ff', [r, r * 0.76, r * 0.74], [x, y, z], { ...soft, glow: 0.58 });
      for (const s of sides) {
        cap.ball('#281534', [0.132, 0.19, 0.139], [s * 0.47, 0.439, 1.309], soft);
        cap.ball(cream, 0.043, [s * 0.47 - 0.021, 0.488, 1.444], shine);
        cap.ball('#ff977f', [0.184, 0.083, 0.074], [s * 0.823, 0.29, 1.213], { ...soft, glow: 0.4 });
      }
      ribbon(
        cap,
        '#57164a',
        line(8, (u) => [(u - 0.5) * 0.35, 0.397 - 0.084 * Math.sin(u * Math.PI), 1.467]),
        0.061,
        0,
      );
    },
    (cap) => {
      const p = Math.cos(beat.s * 5);
      cap.scale.set(1 + 0.095 * p, 1 - 0.126 * p, 1 + 0.095 * p);
    },
  );
  for (const s of sides)
    k.moving(
      { at: [0.68 * s, 0, 0] },
      (arm) => {
        for (let j = 0; j < 3; j++)
          ribbon(
            arm,
            [ice, '#b889ff', '#ff79c6'][j],
            line(14, (t) => [
              s * (0.16 * j + 0.19 * Math.sin(t * 6 + j * 0.9) + t * 0.36),
              -t * (2.16 - j * 0.22),
              -0.46 + j * 0.38 + 0.21 * Math.sin(t * 7 + j),
            ]),
            (t) => 0.21 - 0.13 * t,
            0.68,
          );
      },
      (arm) => {
        arm.rotation.z = 0.18 * Math.sin(beat.s * 5 - 0.74) * s - 0.07 * Math.cos(beat.s * 3);
      },
    );
  k.ball('#36d5ed', 0.728, [0, -0.81, 0.34], { ...soft, detail: 2, glow: 0.41 });
  k.ball('#e8ffff', 0.551, [-0.105, -0.692, 0.551], { ...soft, detail: 2, glow: 0.47 });
  k.mesh(cream, star(4, 0.39, 0.094, 0.084), [-0.36, -0.55, 1.143], { glow: 1.29 });
}
function toy(k) {
  k.box('#f79309', [3.51, 1.26, 2.32], [0, -0.79, 0], round);
  k.box('#ffbf11', [3.51, 0.46, 2.32], [0, 0.11, 0], round);
  k.box(sun, [3.47, 0.09, 2.26], [0, 0.53, 0], { round: 0.038 });
  for (const s of sides)
    for (const x of [-1.145, 0, 1.145]) {
      k.post(brass, [0.401, 0.398], [x, 0.59, s * 0.567], { sides: 18 });
      k.post(sun, [0.393, 0.06, 0.359], [x, 0.981, s * 0.567], { sides: 18 });
    }
  badge(k, cream, 0, -0.104, 1.18, 0.46);
}
function express(k, beat) {
  k.group({ scale: [-beat.sign, 1, 1] }, () => {
    k.box('#bf1a20', [3.82, 0.31, 1.24], [0, -0.527, 0], round);
    k.box(brass, [3.66, 0.106, 1.3], [0, -0.258, 0]);
    k.box(red, [1.29, 1.56, 1.25], [-1.16, -0.17, 0], round);
    k.box('#20334c', [1.66, 0.22, 1.5], [-1.17, 1.32, 0], round);
    k.box(brass, [1.55, 0.082, 1.41], [-1.17, 1.22, 0]);
    for (const s of sides) {
      k.box('#ffb238', [0.882, 0.861, 0.08], [-1.158, 0.268, s * 0.616], round);
      k.box('#ffe990', [0.672, 0.647, 0.084], [-1.158, 0.38, s * 0.65], { ...round, glow: 0.54 });
      k.box('#963024', [0.061, 0.641, 0.1], [-1.16, 0.38, s * 0.675]);
    }
    k.bar('#e53023', [-0.62, 0.38, 0], [1.53, 0.38, 0], 1.096, { sides: 16 });
    for (const x of [-0.27, 0.77, 1.35]) k.bar(brass, [x, 0.38, 0], [x + 0.13, 0.38, 0], 1.148, { sides: 16 });
    k.bar(dark, [1.462, 0.38, 0], [1.686, 0.38, 0], 1.162, { sides: 16 });
    k.bar(cream, [1.67, 0.38, 0], [1.784, 0.38, 0], 0.67, { sides: 16, glow: 1.3 });
    k.spun(
      '#24324d',
      [
        [0.237, 0],
        [0.223, 0.41],
        [0.421, 0.65],
        [0.428, 0.79],
        [0.18, 0.79],
        [0.17, 0.42],
      ],
      [0.994, 0.86, 0],
      { sides: 14 },
    );
    k.post(brass, [0.431, 0.085], [0.994, 1.543, 0], { sides: 14 });
    k.dome(brass, [0.297, 0.382], [0.019, 0.902, 0]);
    for (const [x, r] of [
      [-1.15, 0.609],
      [0.116, 0.523],
      [1.188, 0.42],
    ]) {
      k.moving(
        { at: [x, -0.73, 0] },
        (wheel) => {
          disc(wheel, dark, 0, 0, -0.71, r, 1.42);
          disc(wheel, brass, 0, 0, 0.71, r * 0.804);
          disc(wheel, '#b51327', 0, 0, 0.756, r * 0.654);
          for (let j = 0; j < 3; j++) wheel.box(brass, [r * 1.37, 0.06, 0.07], [0, -0.03, 0.821], { lean: (j * Math.PI) / 3 });
          disc(wheel, cream, 0, 0, 0.848, 0.146);
        },
        (wheel) => {
          wheel.rotation.z = -beat.s * 5;
        },
      );
    }
    k.bar('#f8deb3', [-1.17, -0.756, 0.88], [1.183, -0.756, 0.88], 0.121, { sides: 6 });
    for (let i = 0; i < 5; i++)
      k.moving(
        { at: [0, 0, 0.006 * i] },
        (v) => v.ball('#faeeed', 1, [0, 0, 0], { ...soft, glow: 0.12 }),
        (puff) => {
          const t = (beat.s * 0.93 + i / 5) % 1;
          puff.position.set(0.997 - t * t * 2.9, 1.69 + t * 1.34, 0.03);
          puff.scale.setScalar((0.209 + t * 0.27) * Math.min(1, 4 - 4 * t));
        },
      );
  });
}
function shootingStar(k) {
  k.mesh('#ee6c12', star(5, 1.99, 0.99, 0.62), [0, 0, 0], { glow: 0.25 });
  k.mesh('#ffd74c', star(5, 1.81, 0.89, 0.62), [0, 0, 0.133], { glow: 0.57 });
  k.mesh('#fff3aa', star(5, 1.31, 0.64, 0.49), [0, 0, 0.29], { glow: 0.83 });
  for (const s of sides) k.mesh(cream, star(4, 0.329, 0.086, 0.12), [s * 1.426, s * 0.905, 0.45], { glow: 1.12 });
}
export function folds(k) {
  const base = [0, -1.15, 0],
    neck = [1.267, 1.36, 0.09],
    back = [-0.57, 0.45, 0];
  for (const s of sides) {
    const edge = [0.614, -0.32, s * 0.605],
      tip = [-0.876, 1.624, s * 1.53];
    k.mesh(
      s < 0 ? '#8fd3ed' : cream,
      plates([
        [base, edge, back],
        [back, base, [-2.11, 0.93, 0]],
        [edge, base, neck],
      ]),
      [0, 0, 0],
    );
    k.mesh(
      s < 0 ? cream : '#c1eafa',
      plates([
        [back, edge, tip],
        [edge, tip, [-1.04, 0.33, s * 0.805]],
      ]),
      [0, 0, 0],
    );
  }
  k.mesh('#ff6748', plates([[neck, [1.159, 0.77, 0], [1.983, 0.953, 0.083]]]), [0, 0, 0]);
}
function travel(k) {
  k.box('#88432b', [3.13, 2.21, 1.09], [0, -1.21, 0], { round: 0.204 });
  k.box('#d95a25', [3.19, 0.349, 1.129], [0, 0.199, 0], round);
  k.box(brass, [1.113, 0.549, 0.33], [0, 0.99, 0], round);
  k.box(dark, [0.676, 0.247, 0.35], [0, 1.04, 0]);
  for (const s of sides) {
    k.box('#542b2b', [0.322, 2.233, 1.16], [s * 0.976, -1.213, 0], round);
    k.box(brass, [0.422, 0.433, 0.12], [s * 0.976, -0.082, 0.61], round);
  }
  k.box(cream, [1.13, 0.759, 0.058], [0, -0.757, 0.601], { lean: 0.28 });
  badge(k, '#37c2bd', 0.063, -0.394, 0.68, 0.358);
}
function orbit(k) {
  k.post(sun, [0.651, 1.788], [0, -0.935, 0], { sides: 8 });
  k.post(cream, [0.722, 0.399], [0, 0.51, 0], { sides: 8 });
  disc(k, cream, 0, 0.13, 0.49, 0.438, 0.22);
  disc(k, dark, 0, 0.13, 0.696, 0.309, 0.12);
  disc(k, ice, 0, 0.13, 0.804, 0.154, 0.07, 0.65);
  for (const s of sides) {
    k.box(cream, [1.398, 1.59, 0.21], [1.583 * s, -0.84, 0]);
    k.box('#293fb4', [1.229, 1.415, 0.134], [1.583 * s, -0.746, 0.11]);
    for (let i = 0; i < 3; i++) k.box('#3bb5f9', [1.228, 0.046, 0.046], [1.583 * s, (i - 1) * 0.35, 0.192]);
    k.box(ice, [0.06, 1.43, 0.05], [1.583 * s, -0.739, 0.19]);
    k.bar(cream, [0.3 * s, 0.74, 0], [1.277 * s, 1.668, 0], 0.067);
    k.ball(red, 0.131, [1.277 * s, 1.668, 0], shine);
  }
}
function pumpkin(k) {
  for (let i = 0; i < 8; i++) k.ball('#fa6109', [0.863, 1.269, 0.851], [0.766 * Math.sin((i * TAU) / 8), 0, 0.766 * Math.cos((i * TAU) / 8)], soft);
  k.bar('#83ba40', [0, 1, 0], [0.33, 1.843, 0], 0.386, { sides: 7 });
  for (const s of sides)
    k.mesh(
      sun,
      plates([
        [
          [s * 0.14, 0.118, 1.641],
          [s * 0.875, 0.147, 1.472],
          [s * 0.65, 0.78, 1.419],
        ],
      ]),
      [0, 0, 0],
      shine,
    );
  ribbon(
    k,
    cream,
    line(6, (t) => [(2 * t - 1) * 0.893, -0.337 - 0.375 * Math.sin(t * Math.PI) + (Math.round(t * 6) % 2) * 0.181, 1.612 - 0.35 * (2 * t - 1) ** 2]),
    0.163,
    0.71,
  );
}
function ruby(k) {
  k.spun(
    '#294352',
    [
      [0, -1.616],
      [1.029, -1.455],
      [1.277, 0.396],
      [0.686, 1.454],
      [0, 1.747],
    ],
    [0, 0, 0],
    { sides: 7 },
  );
  const a = [0, -0.938, 1.228],
    b = [0, 1.056, 1.228];
  ribbon(k, '#7ffeb8', [a, b, [0.659, 0.309, 1.246], [-0.664, -0.459, 1.218]], 0.145, 0.87);
  ribbon(
    k,
    '#b8ffe9',
    [
      [0.724, -0.477, 1.218],
      [-0.669, 0.38, 1.228],
    ],
    0.123,
    0.88,
  );
}
function album(k) {
  disc(k, '#ca82ff', 0, 0, -0.13, 1.747, 0.145, 0.56);
  disc(k, dark, 0, 0, 0.02, 1.698, 0.132);
  for (const r of [1.51, 1.351, 1.17, 0.91]) k.ring('#825083', [r, 0.029], [0, 0, 0.163], { ...front, sides: 36 });
  disc(k, pink, 0, 0, 0.154, 0.729, 0.08, 0.51);
  badge(k, sun, 0, 0, 0.246, 0.625);
  disc(k, dark, 0, 0, 0.326, 0.13);
  for (const s of sides)
    k.mesh(
      '#d3aeec',
      plates([
        [
          [0.59 * s, 0.644 * s, 0.21],
          [1.46 * s, 0.589 * s, 0.21],
          [0.991 * s, 1.23 * s, 0.21],
        ],
      ]),
      [0, 0, 0],
    );
}
function floppy(k) {
  k.box('#064137', [3.05, 3.02, 0.37], [0, -1.492, 0], round);
  k.box('#b1ffc3', [2.136, 1.044, 0.16], [0.155, 0.524, 0.198]);
  k.box('#123048', [0.514, 0.804, 0.07], [0.649, 0.659, 0.287]);
  k.box('#7df589', [2.263, 1.543, 0.15], [0, -1.492, 0.176]);
  for (let i = 0; i < 3; i++) k.box('#26715a', [1.697, 0.108, 0.071], [0, -0.394 - i * 0.339, 0.27]);
}
function tape(k) {
  k.box('#ed43ad', [3.737, 2.461, 0.432], [0, -1.231, 0], round);
  k.box('#42286e', [3.55, 2.267, 0.471], [0, -1.125, 0], round);
  for (const [j, c] of [pink, sun, ice].entries()) k.box(c, [3.2, 0.206, 0.062], [0, 0.241 + 0.222 * j, 0.268], shine);
  for (const s of sides) {
    disc(k, dark, s * 0.861, -0.109, 0.267, 0.571);
    disc(k, ice, s * 0.861, -0.109, 0.329, 0.398, 0.06, 0.51);
    disc(k, dark, s * 0.861, -0.109, 0.392, 0.166);
  }
  k.box('#d455c7', [1.958, 0.378, 0.145], [0, -1.115, 0.214], round);
}
function life(k) {
  k.ring('#e4382f', [1.211, 0.451], [0, 0, 0], { ...front, sides: 32 });
  k.ring(cream, [1.739, 0.061], [0, 0, 0], { ...front, sides: 28 });
  for (let i = 0; i < 4; i++)
    ribbon(
      k,
      cream,
      line(9, (t) => {
        const a = (i * TAU) / 4 + 0.479 * (t - 0.5);
        return [Math.sin(a) * 1.211, Math.cos(a) * 1.211, 0];
      }),
      0.927,
      0.08,
    );
}
function folder(k) {
  k.box('#109bcc', [3.377, 2.117, 0.233], [0, -1.17, -0.382], round);
  k.box(ice, [1.448, 0.484, 0.226], [-0.947, 0.88, -0.378], round);
  k.box(cream, [2.828, 2.14, 0.161], [0, -0.97, -0.069], { lean: -0.133 });
  k.box('#20d5ed', [3.456, 1.894, 0.333], [0, -1.198, 0.528], { tilt: -0.244, ...round });
  badge(k, cream, 0.973, -0.28, 0.563, 0.426);
}
function egg(k) {
  k.ball(cream, [1.313, 1.691, 1.293], [0, 0, 0], { ...soft, detail: 2 });
  for (const [x, y, r] of [
    [0.056, 0.89, 0.351],
    [-0.856, 0.17, 0.403],
    [0.552, -0.41, 0.48],
    [-0.469, -1.04, 0.284],
    [0.954, 0.516, 0.21],
  ])
    k.ball('#64bd41', [r, r, 0.208], [x, y, 1.166 * Math.sqrt(1 - (x / 1.313) ** 2 - (y / 1.691) ** 2)], { ...soft, turn: x * 0.74, tilt: -y * 0.45 });
}

export const souvenirs = {
  jellyfish: ['moon jelly', medusa, '#7ffbff', -0.546],
  bricks: ['gold brick', toy, '#ffcc32', 0.01],
  alpenglow: ['steam engine', express, '#ff653e', -0.23],
  amp: ['shooting star', shootingStar, '#ffd28b', -0.651],
  hotel: ['suitcase', travel, '#ffae67', -0.52],
  orbit: ['satellite', orbit, ice, -0.57],
  basics: ['paper crane', folds, cream, -0.249],
  swamp: ['rune stone', ruby, '#8affab', -0.451],
  dino: ['dino egg', egg, '#c0eb49', -0.361],
  aero: ['folder', folder, ice, -0.49],
  synthwave: ['cassette', tape, pink, -0.56],
  phosphor: ['floppy disk', floppy, '#82ffa8', -0.604],
  headliner: ['vinyl record', album, '#ff91fc', -0.62],
  'upside-down': ['jack-o’-lantern', pumpkin, '#fb671e', -0.52],
  fallback: ['life ring', life, '#affeff', -0.47],
};

export function model(k, theme, beat) {
  souvenirs[theme][1](k, beat);
  finish(k.drawing);
}

export function stream(k, theme) {
  const tint = souvenirs[theme][2];
  if (theme === 'amp') {
    for (const [i, c] of ['#ff6782', '#fcaa41', '#ffe76a', '#5debb0', '#60baff', '#bc84ff'].entries())
      ribbon(
        k,
        c,
        line(16, (t) => [0, (2.5 - i) * 0.222 - t * t * 1.32, -0.67 - 10.4 * t]),
        (t) => 0.293 * (1 - t ** 3),
        0.83,
      );
  }
  for (let j = 1; j < 15; j++) {
    const size = 0.32 - j * 0.017,
      at = [Math.sin(j * 2.4) * 0.694, Math.cos(j * 2) * 0.55 - 0.006 * j * j, -1.48 - 0.531 * j];
    if (theme === 'bricks') k.box([sun, red, '#58b5ff'][j % 3], [size * 1.629, size, size], at, { turn: j * 0.64, lean: j, glow: 0.41 });
    else if (theme === 'jellyfish') {
      k.ball(j % 2 ? ice : '#e889fe', size, at, { ...soft, glow: 0.66 });
      k.ball(cream, size * 0.33, [at[0], at[1] + size * 0.849, at[2]], { glow: 1 });
    } else if (theme === 'alpenglow') k.ball(j % 2 ? brass : red, [size, size * 0.73, size * 1.52], at, { detail: 0, glow: 0.89 });
    else k.mesh(j % 2 ? tint : cream, star(4, size * 1.7, size * 0.48, size * 0.46), at, { turn: 1.47, lean: j, glow: 1 });
  }
}
