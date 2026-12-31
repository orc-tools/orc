import { TAU, line, wires, plates, surface, star, ease, once } from '../amp/craft.js';
import { folds } from './cargo.js';

const sides = [-1, 1],
  zero = [0, 0, 0],
  front = { tilt: Math.PI / 2, sides: 32 };
const gold = '#ffc24a',
  ice = '#a3fcff',
  cream = '#fff4b9',
  pink = '#ff468d',
  mint = '#61ffb4',
  navy = '#141632';
const smooth = { smooth: true, detail: 2 },
  glitter = { glow: 0.82 };
function stroke(k, c, points, w, glow = 0) {
  k.mesh(c, wires([points], w, 8), zero, { glow });
}
function sparkle(k, c, r, p) {
  k.mesh(c, star(4, r, r * 0.28, 0.078), p, glitter);
}

// All props are meshes in the same scene as the islands. A prop that isn't
// on stage doesn't submit a draw, update a buffer or run its choreography.
function on(k, q) {
  return (theme, [start, inAt, outAt, end], build, pose) => {
    if (!q.themes.has(theme)) return;
    k.moving({}, build, (g) => {
      const t = q.phase;
      g.visible = q.island === theme && t > start && t < end;
      if (!g.visible) return;
      const u = (t - start) / (end - start),
        weight = ease(start, inAt, t) * ease(end, outAt, t);
      g.scale.setScalar(weight);
      pose(g, t, u, weight);
    });
    // Townlet deduplicates equal geometry at the same rest position. Each
    // copy still needs its own transform, including the two heart pupils.
    k.drawing.movers.at(-1).key = `${theme}:${k.drawing.movers.length}`;
  };
}

export function costumes(k, q) {
  const wear = on(k, q);
  wear(
    'aero',
    [-0.67, -0.347, 0.794, 1.105],
    (specs) => {
      // The two light catches ride the frame rather than the pupils, so
      // you can still see her reading the folder from left to right.
      for (const s of sides)
        specs.group({ at: [1.546 * s, 0, 0], turn: 0.165 * s }, () => {
          specs.ring('#063858', [1.031, 0.126], zero, front);
          specs.ring('#22c8e4', [1.066, 0.07], [0, 0, 0.091], { ...front, glow: 0.24 });
          specs.ring('#77eeff', [0.963, 0.027], [0, 0, 0.11], front);
          specs.bar('#17698d', [s * 1, 0, 0], [s * 1.872, 0.17, -2.37], 0.155);
          specs.ball(gold, 0.156, [s * 1.097, 0.013, 0.057], smooth);
          for (const [a, b] of [
            [-0.854, -0.17],
            [2.258, 2.703],
          ])
            stroke(
              specs,
              ice,
              line(10, (t) => {
                const theta = a + (b - a) * t;
                return [0.873 * Math.sin(theta), 0.875 * Math.cos(theta), 0.18];
              }),
              (t) => 0.097 * Math.sin(t * Math.PI) ** 0.5,
              0.49,
            );
        });
      stroke(
        specs,
        '#063858',
        line(14, (t) => [1.11 * t - 0.555, 0.18 * Math.sin(t * Math.PI) + 0.01, 0.22]),
        0.19,
      );
      stroke(
        specs,
        gold,
        line(14, (t) => [1.11 * t - 0.555, 0.18 * Math.sin(t * Math.PI) + 0.04, 0.317]),
        0.073,
      );
      sparkle(specs, cream, 0.256, [-2.293, 0.793, 0.398]);
    },
    (g, t, u, w) => {
      g.scale.set(1, w, 1);
      g.position.set(0, -0.438 - 0.17 * ease(0.031, 0.645, t) + 0.63 * (1 - w), 3.229);
      g.rotation.z = 0.036 * Math.sin(10 * t);
    },
  );

  wear(
    'hotel',
    [-0.57, -0.22, 0.992, 1.379],
    (cap) => {
      cap.spun(
        '#b51b36',
        [
          [0, 0],
          [1.287, 0.04],
          [1.49, 1.041],
          [1.41, 1.17],
          [0, 1.19],
        ],
        zero,
        { sides: 28 },
      );
      cap.post('#631626', [1.345, 0.259], [0, 0.079, 0], { sides: 28 });
      for (const [y, r] of [
        [0.034, 1.311],
        [0.332, 1.369],
        [1.113, 1.472],
      ])
        cap.ring(gold, [r, 0.074], [0, y, 0], { sides: 28 });
      cap.ball('#ffbe42', [0.378, 0.391, 0.127], [0, 0.659, 1.42], smooth);
      cap.mesh('#9f1d28', star(5, 0.299, 0.13, 0.041), [0, 0.664, 1.553]);
      cap.ball(gold, [0.237, 0.15, 0.228], [0, 1.232, 0], smooth);
      stroke(
        cap,
        gold,
        [
          [0, 1.273, 0],
          [0.93, 1.324, 0.196],
          [1.513, 1.159, 0.47],
          [1.726, 0.34, 0.584],
        ],
        0.096,
      );
      cap.ball(gold, [0.179, 0.357, 0.194], [1.739, 0.238, 0.594], smooth);
    },
    (g, t, u, w) => {
      g.position.set(1.656, 3.159 + 0.352 * (1 - w) + 0.137 * Math.sin(14 * t) * w, 1.238);
      g.rotation.set(0.25, 0, -0.405 - 0.103 * q.wave - 0.261 * (1 - w));
    },
  );

  wear(
    'synthwave',
    [-0.805, -0.45, 1.031, 1.331],
    (shades) => {
      // A pair of mirrored lenses with the island's sunset in them.
      for (const s of sides)
        shades.group({ at: [s * 1.59, 0, 0], turn: 0.105 * s }, () => {
          const path = [
            [-1.23, 0.611],
            [-1.107, -0.476],
            [-0.857, -0.838],
            [0.589, -0.838],
            [1.159, -0.578],
            [1.397, 0.718],
          ];
          for (const [z, m, c, glow] of [
            [0, 1.106, pink, 0.61],
            [0.045, 1.047, navy, 0],
            [0.075, 0.929, '#36256f', 0.08],
          ]) {
            shades.mesh(c, plates([path.map(([x, y]) => [s * m * x, m * y, z])]), zero, { glow });
          }
          for (const [i, c] of ['#ffe379', '#ff9954', '#ff5167', '#f231af'].entries()) {
            const y = 0.522 - i * 0.201,
              r = 0.664;
            const edge = (h) => Math.sqrt(r * r - h * h);
            shades.mesh(
              c,
              plates([
                [
                  [-edge(y), y, 0.117],
                  [-edge(y - 0.149), y - 0.149, 0.117],
                  [edge(y - 0.149), y - 0.149, 0.117],
                  [edge(y), y, 0.117],
                ],
              ]),
              zero,
              { glow: 0.61 },
            );
          }
          for (const [j, h] of [-0.312, -0.454, -0.689].entries())
            shades.bar('#37dffc', [-0.921 + s * 0.04, h, 0.135], [0.921 - s * 0.04, h, 0.135], 0.023 + 0.018 * j, { glow: 0.49 });
          for (let i = -2; i < 3; i++) shades.bar('#b479ff', [i * 0.241, -0.264, 0.136], [i * 0.399, -0.698, 0.136], 0.029, { glow: 0.45 });
          shades.bar(pink, [1.361 * s, 0.614, 0], [1.863 * s, 0.41, -2.35], 0.18);
          shades.ball(cream, 0.071, [s * 1.251, 0.558, 0.107], glitter);
        });
      shades.box(pink, [1.047, 0.18, 0.117], [0, 0.422, 0.043], { glow: 0.57 });
      sparkle(shades, ice, 0.351, [-2.455, 0.692, 0.346]);
      sparkle(shades, cream, 0.202, [-2.072, 0.419, 0.329]);
    },
    (g, t, u, w) => {
      g.position.set(0, -0.347 + 2.54 * (1 - w) - 0.139 * Math.sin(u * TAU * 2.28) * Math.exp(-3 * u), 3.24);
      g.scale.set(1, w, 1);
    },
  );

  for (const s of sides)
    wear(
      'dino',
      [-0.125, 0.127, 0.912, 1.198],
      (heart) => {
        heart.mesh(
          '#ff2456',
          once('heart', () => {
            const path = line(40, (t) => {
              const a = t * TAU;
              return [Math.sin(a) ** 3, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a) + 2) / 16, 0.022];
            });
            return plates(path.slice(1).map((p, i) => [[0, 0, 0.239], p, path[i]]));
          }),
          zero,
          { glow: 0.47 },
        );
        heart.ball('#ffcdcd', [0.168, 0.105, 0.062], [-0.448, 0.49, 0.231], { ...smooth, lean: 0.36, glow: 0.62 });
      },
      (g, t, u, w) => {
        g.position.set(1.515 * s, -0.425, 3.173);
        g.rotation.y = 0.232 * s;
        g.scale.setScalar(w * (0.519 + 0.091 * Math.sin(14 * t)));
      },
    );
}

// Work in the plane of the portrait, independent of the head's secondary
// motion. This keeps a startled recoil separate from what startled her.
export function flourishes(k, q) {
  const play = on(k, q);
  for (const s of sides)
    for (let j = 0; j < 3; j++) {
      const delay = 0.084 * j + (s > 0 ? 0.093 : 0);
      play(
        'fallback',
        [0.041 + delay, 0.229 + delay, 0.41 + delay, 0.89 + delay],
        (foam) => {
          for (const [x, y, r] of [
            [0, 0, 0.29],
            [0.38, -0.818, 0.153],
            [-0.047, -1.451, 0.089],
          ]) {
            foam.ball('#22befd', [r, r * 1.72, r], [x, y, 0], { ...smooth, glow: 0.33 });
            foam.ball(ice, [r * 0.37, r * 0.766, r * 0.21], [x - r * 0.372, y + r * 0.47, r * 0.86], { ...smooth, glow: 0.97 });
          }
        },
        (g, t, u, w) => {
          g.position.set(s * (1.327 + u * (6.72 + j * 0.62)), -4.422 + u * (21.629 - 3.12 * j) - 15 * u * u, 4.29);
          g.rotation.z = -s * Math.atan2(6.72 + j * 0.62, 21.629 - 3.12 * j - 30 * u);
          g.scale.setScalar(w * (1.19 - 0.175 * j));
        },
      );
    }
  for (const j of [0, 1, 2]) {
    const d = 0.233 * j;
    play(
      'headliner',
      [-0.081 + d, 0.099 + d, 0.515 + d, 1.025 + d],
      (note) => {
        const tint = [pink, ice, '#ffcb47'][j];
        for (let i = 0; i <= (j === 0 ? 1 : 0); i++) {
          note.ball(tint, [0.391, 0.29, 0.176], [i * 1.03 - 0.25, i * 0.198 - 0.47, 0], { ...smooth, lean: 0.42, glow: 0.61 });
          note.bar(tint, [i * 1.03, i * 0.198 - 0.477, 0], [i * 1.03, i * 0.198 + 0.912, 0], 0.166, glitter);
        }
        if (!j) note.bar(tint, [0, 0.825, 0], [1.035, 1.023, 0], 0.289, glitter);
        else
          stroke(
            note,
            tint,
            [
              [0, 0.921, 0],
              [0.161, 0.684, 0],
              [0.47, 0.431, 0],
              [0.487, 0.17, 0],
            ],
            (t) => 0.292 - 0.16 * t,
            0.734,
          );
        sparkle(note, cream, 0.192, [-0.69, 0.445, 0]);
      },
      (g, t, u, w) => {
        g.position.set(-2.047 - (6.013 - j * 0.381) * (1 - (1 - u) ** 2.2), -2.583 + u * 7.093 + 0.461 * Math.sin(5 * u + 1.29 * j), 4.244);
        g.rotation.z = 0.339 * Math.sin(8 * u + j * 1.186);
        g.scale.setScalar(w * (1.17 - 0.093 * j));
      },
    );
  }

  play(
    'upside-down',
    [0.03, 0.326, 0.86, 1.318],
    (boo) => {
      const sheet = surface(
        (u, v) => {
          const a = TAU * u,
            r = Math.sqrt(1 - Math.max(0, 1 - v * 2.03) ** 2) * (0.955 + 0.172 * v * v);
          return [Math.sin(a) * r, 1.17 - 2.238 * v + 0.198 * Math.cos(8 * a) * v ** 5, Math.cos(a) * r];
        },
        { across: 40, along: 12, both: true },
      )[0][1];
      boo.mesh('#cbceff', sheet, zero, { glow: 0.36 });
      for (const s of sides) {
        boo.ball(navy, [0.16, 0.241, 0.119], [s * 0.425, 0.169, 0.921], smooth);
        boo.ball('#ff7c9a', [0.193, 0.079, 0.07], [s * 0.546, -0.12, 0.937], smooth);
        boo.ball('#e3dfff', [0.23, 0.476, 0.281], [1.041 * s, -0.13, 0.15], { ...smooth, lean: -s * 0.661, glow: 0.29 });
      }
      boo.ball('#483364', [0.16, 0.203, 0.082], [0, -0.241, 1.052], smooth);
      for (const s of sides) sparkle(boo, '#ecabff', 0.281, [s * 1.264, 0.89 * s, 0.547]);
    },
    (g, t, u, w) => {
      g.position.set(1.77 + 3.847 * ease(-0.071, 0.46, u) + 0.477 * Math.sin(t * 10), -6.137 + 6.889 * ease(-0.07, 0.63, u) + 1.707 * u, 4.064);
      g.rotation.set(0.148, -0.249, 0.332 * Math.sin(11 * t));
      g.scale.setScalar(1.149 * w);
    },
  );

  play(
    'dino',
    [0.056, 0.351, 0.938, 1.431],
    (baby) => {
      // A hatchling peeks out of the same spotted shell as the incoming egg.
      for (let i = 0; i < 4; i++) baby.ball('#ff9951', [0.178, 0.35, 0.219], [0.29 + i * 0.246, 1.246 - 0.118 * i * i, 0], { ...smooth, lean: -i * 0.41 });
      baby.ball('#75d23a', [1.127, 1.039, 0.97], [0, 0.387, 0], smooth);
      for (const s of sides) {
        baby.ball('#231c31', [0.168, 0.229, 0.114], [s * 0.484, 0.635, 0.848], smooth);
        baby.ball(cream, 0.051, [s * 0.488 - 0.063, 0.733, 0.966], glitter);
      }
      baby.ball('#a2eb50', [0.932, 0.581, 0.68], [0, 0.103, 0.791], smooth);
      for (const s of sides) baby.ball('#46723d', [0.074, 0.117, 0.064], [0.264 * s, 0.219, 1.454], smooth);
      stroke(
        baby,
        '#395426',
        line(12, (t) => [0.782 * (t - 0.5), -0.131 - 0.113 * Math.sin(Math.PI * t), 1.379 - 0.394 * (t - 0.5) ** 2]),
        0.047,
      );
      baby.mesh(
        '#fff2cf',
        surface(
          (u, v) => {
            const a = u * TAU,
              b = v * 1.65,
              r = 1.126 * Math.sin(b);
            return [r * Math.sin(a), -0.355 - 1.112 * Math.cos(b) + v ** 5 * 0.221 * ((Math.acos(Math.cos(10 * a)) / Math.PI) * 2 - 1), r * Math.cos(a)];
          },
          { across: 40, along: 9, both: true },
        )[0][1],
        zero,
      );
      for (const x of [-0.513, 0.396]) baby.ball('#8ed34a', [0.191, 0.179, 0.098], [x, -0.677 + x * 0.29, 0.965], { ...smooth, turn: x * 0.94 });
      sparkle(baby, cream, 0.283, [1.4, 0.583, 0.47]);
      sparkle(baby, cream, 0.172, [-0.968, 1.383, 0.47]);
    },
    (g, t, u, w) => {
      g.position.set(1.234 + 3.617 * ease(-0.084, 0.382, u), -6.758 + 4.315 * ease(-0.017, 0.373, u) + 0.247 * Math.sin(t * 14) - 1.43 * (1 - w), 4.279);
      g.rotation.set(0.135, -0.341, 0.191 * Math.cos(12 * t));
      g.scale.setScalar(1.113 * w);
    },
  );

  play(
    'swamp',
    [0.086, 0.413, 0.873, 1.362],
    (glyph) => {
      stroke(
        glyph,
        mint,
        [
          [0, -0.938, 0],
          [0, 1.056, 0],
          [0.659, 0.309, 0],
          [-0.664, -0.459, 0],
        ],
        0.165,
        0.92,
      );
      stroke(
        glyph,
        cream,
        [
          [0.724, -0.477, 0],
          [-0.669, 0.38, 0],
        ],
        0.139,
        0.935,
      );
      glyph.ring('#32e6b0', [1.249, 0.041], zero, { ...front, glow: 0.923 });
      for (let i = 0; i < 12; i++) {
        const a = (TAU * i) / 12;
        const pos = (r) => [r * Math.sin(a), r * Math.cos(a), 0];
        if (i % 3) glyph.bar(mint, pos(1.366), pos(1.501), 0.084, glitter);
        else sparkle(glyph, cream, 0.272, pos(1.335));
      }
    },
    (g, t, u, w) => {
      g.position.set(2.212 + 3.593 * ease(0, 0.304, u), -5.98 + 6.772 * ease(0, 0.471, u) + 0.282 * Math.sin(11 * t), 3.826);
      g.rotation.set(0.11, TAU * ease(0, 0.41, u), 0.171 * Math.sin(5 * t));
      g.scale.setScalar(w * (1.169 + 0.076 * Math.cos(17 * t)));
    },
  );

  for (let i = 0; i < 3; i++) {
    const d = i * 0.169;
    play(
      'basics',
      [0.084 + d, 0.272 + d, 0.752 + d, 1.184 + d],
      (bird) => {
        bird.group({ scale: [-1, 1, 1] }, () => folds(bird));
        for (let j = 1; j < 6; j++) bird.ball(cream, 0.118 - j * 0.015, [1.27 + 0.445 * j, -0.326 * j, 0.073], glitter);
      },
      (g, t, u, w) => {
        g.position.set(-1.863 - (6.456 + 0.51 * i) * (1 - (1 - u) ** 2.29), -2.813 + u * (8.316 - i * 2.46) + 0.334 * Math.sin(TAU * u + i), 4.31);
        g.rotation.set(-0.42 + 0.143 * Math.sin(17 * t), 0.244, -0.215 + 0.217 * Math.sin(8 * u), 'YXZ');
        g.scale.setScalar((0.642 - 0.081 * i) * w);
      },
    );
  }

  // The two strokes appear a few frames apart, like a tiny terminal drawing
  // its own confirmation. The whole check is only two batched meshes.
  for (let j = 0; j < 2; j++)
    play(
      'phosphor',
      [0.209 + j * 0.137, 0.312 + j * 0.151, 1.023, 1.226],
      (tick) => {
        for (let i = 0; i < (j ? 6 : 3); i++) {
          const x = (j ? i + 3 : i) - 4,
            y = (j ? i : -i + 3) - 2;
          tick.box('#114352', [0.391, 0.654, 0.206], [x * 0.359, y * 0.359 - 0.103, 0]);
          tick.box('#6bff9c', [0.366, 0.635, 0.128], [x * 0.359, y * 0.359, 0.134], { glow: 0.862 });
        }
        for (const [x, y] of j
          ? [
              [1.85, 1.237],
              [1.73, -0.485],
              [0.873, -0.774],
            ]
          : [
              [-1.946, -0.63],
              [-1.044, 1.022],
            ])
          tick.box(mint, [0.228, 0.228, 0.187], [x, y, 0.261], glitter);
      },
      (g, t, u, w) => {
        g.position.set(5.85, 0.762 + 0.248 * ease(0.322, 0.471, t), 3.717);
        g.scale.setScalar(Math.ceil(w * 4) / 4);
      },
    );

  play(
    'orbit',
    [-0.051, 0.172, 1.142, 1.453],
    (world) => {
      world.ball('#fe793f', 0.856, zero, smooth);
      for (const [h, c, r] of [
        [0.417, '#ffc65c', 0.733],
        [-0.191, '#ffac42', 0.853],
        [-0.322, '#ffdc74', 0.811],
      ])
        world.ring(c, [r, 0.063], [0, h, 0], { sides: 28 });
      for (const [r, w, c] of [
        [1.367, 0.118, ice],
        [1.576, 0.053, '#88aafa'],
      ])
        world.ring(c, [r, w], zero, { sides: 36, glow: 0.66 });
      sparkle(world, cream, 0.31, [1.28, 0.691, 0.3]);
    },
    (g, t, u, w) => {
      const a = TAU * ease(-0.064, 1.371, t) - 1.028;
      g.position.set(5.927 * Math.sin(a), 2.734 - 0.538 * Math.cos(a) + 1.113 * Math.sin(a), 5.07 * Math.cos(a));
      g.rotation.set(0.427, 0.201, -0.362 + 0.13 * Math.sin(a));
      g.scale.setScalar(w * (1.056 + 0.131 * Math.cos(a)));
    },
  );
  for (const j of [0, 1, 2, 3])
    play(
      'orbit',
      [0.059 + 0.051 * j, 0.234 + 0.05 * j, 1.19, 1.527],
      (dust) => {
        sparkle(dust, j % 2 ? cream : ice, 0.361 - 0.046 * j, zero);
      },
      (g, t) => {
        const a = TAU * ease(-0.064, 1.371, t - 0.081 - j * 0.048) - 1.028;
        g.position.set(5.927 * Math.sin(a), 2.734 - 0.538 * Math.cos(a) + 1.113 * Math.sin(a), 5.07 * Math.cos(a));
        g.rotation.z = 5 * t;
      },
    );
}
