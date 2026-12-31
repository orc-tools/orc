import { surface, line, wires, TAU, star } from '../amp/craft.js';
import { finish } from './enamel.js';
import { sheila } from './sheila.js';
const TURN = Math.PI / 2;

const gold = '#f6a02f',
  brass = '#c16a25',
  brown = '#673323',
  leather = '#973f22',
  red = '#ce2e26';
const sides = [-1, 1],
  smooth = { smooth: true, detail: 2 },
  front = { tilt: TURN, sides: 22 };

function detail(k, build) {
  const first = k.drawing.pieces.length;
  build();
  for (const p of k.drawing.pieces.slice(first)) p.surface = 7;
}
function ball(k, c, r, at, opt = {}) {
  k.ball(c, r, at, { smooth: true, ...opt });
  if (c === gold || c === '#ffce63') k.drawing.pieces.at(-1).surface = 7;
}
function curved(k, c, points, width) {
  k.mesh(c, wires([points], width, 8), [0, 0, 0]);
}
function orb(k, c, r, at, look) {
  ball(k, c, r, at, { ...smooth, ...look });
}
function glove(k, s) {
  orb(k, brown, [0.94, 0.864, 0.91], [0, 0, 0]);
  for (let j = -1; j <= 1; j++) ball(k, '#8b4028', [0.35, 0.47, 0.415], [j * 0.463, 0.024, 0.52 - Math.abs(j) * 0.112], { lean: j * 0.115 });
  orb(k, leather, [0.49, 0.48, 0.645], [-s * 0.604, 0.357, 0.117], { lean: -s * 0.32 });
  for (let j = -1; j <= 1; j++) ball(k, '#b36237', [0.136, 0.102, 0.13], [j * 0.45, 0.32, 0.755 - Math.abs(j) * 0.09]);
}
function greeting(k, trip) {
  // Undo the forearm rotation to keep the palm readable as the elbow lifts.
  const poses = ['hotel', 'headliner', 'phosphor', 'swamp'].filter((theme) => trip.themes.has(theme));
  if (!poses.length) return;
  k.moving(
    { at: [0, 0.78, 2.82] },
    (wrist) => {
      for (const pose of poses) {
        wrist.moving(
          { tilt: -0.72 },
          (hand) => {
            const thumb = pose === 'phosphor',
              rock = pose === 'headliner',
              cast = pose === 'swamp';
            orb(hand, '#9d4d2d', [0.882, 0.856, 0.566], [0, 0.112, 0]);
            if (thumb) {
              for (let i = 0; i < 3; i++) orb(hand, '#b96538', [0.659, 0.241, 0.367], [0.276, 0.534 - 0.443 * i, 0.359]);
              orb(hand, leather, [0.395, 0.868, 0.413], [-0.441, 1.029, 0.209], { lean: -0.306 });
            } else {
              for (let i = -1; i <= 1; i++) {
                const folded = rock && !i;
                const h = folded ? 0.38 : i === 0 ? 0.83 : 0.716;
                orb(hand, '#a85530', [0.289, h, 0.346], [i * 0.652, folded ? 0.56 : 0.378 + h, folded ? 0.436 : 0.113], { lean: -i * 0.221 });
                if (!folded) orb(hand, '#cf7943', [0.128, 0.121, 0.083], [i * 0.703, 0.346 + 1.6 * h, 0.405]);
              }
              orb(hand, leather, [0.37, 0.617, 0.362], rock ? [-0.437, 0.172, 0.499] : [-0.944, 0.296, 0.193], { lean: rock ? -0.891 : 0.878 });
              if (cast) orb(hand, gold, [0.368, 0.371, 0.146], [0, 0.037, 0.537]);
            }
          },
          (hand) => {
            hand.visible = trip.hand > 0.1 && trip.island === pose;
            if (!hand.visible) return;
            hand.rotation.z = trip.turnHand;
            hand.rotation.x = pose === 'swamp' ? -1.048 : -0.029;
            hand.scale.setScalar(1 + 0.183 * trip.hand);
          },
        );
      }
    },
    (wrist) => {
      wrist.visible = trip.hand > 0.1;
      if (wrist.visible)
        wrist.rotation.set(0.604 * trip.hand + 0.125 * trip.catch + 0.061 * Math.cos(trip.time * 2.2), -1.176 * trip.hand, 0.367 * trip.hand, 'ZXY');
    },
  );
}
function apron(k, trip) {
  orb(k, '#503333', [3.2, 3.226, 2.097], [0, 4.24, -3.44]);
  orb(k, '#944627', [2.76, 2.91, 1.32], [0, 4.25, -2.231]);
  orb(k, '#5c8a23', [1.95, 2.21, 1.86], [0, 7.76, -3.13]);
  for (const s of sides) {
    orb(k, '#b4784b', [1.46, 1.63, 1.867], [s * 2.65, 5.875, -2.91]);
    orb(k, '#eac189', [1.36, 1.35, 0.77], [s * 2.74, 5.99, -1.997], { tilt: -0.36 });
    k.moving(
      { at: [s * 2.83, 5.81, -2.59] },
      (arm) => {
        orb(arm, '#6caf35', [1.037, 1.06, 1.75], [0, 0.23, 1.26], { tilt: -0.27 });
        arm.group({ at: [-s * 0.02, 0.54, 2.134], tilt: 1.33, turn: s * -0.15 }, () => {
          arm.post(brown, [1.1, 0.833, 1.03], [0, -0.4, 0], { sides: 16 });
          detail(arm, () => {
            for (const y of [-0.36, 0.32]) arm.ring(brass, [1.068, 0.094], [0, y, 0], { sides: 16 });
            for (let i = 0; i < 7; i++) arm.ball(gold, 0.122, [1.092 * Math.sin((i * TAU) / 7), 0, 1.092 * Math.cos((i * TAU) / 7)]);
          });
        });
        if (s > 0) greeting(arm, trip);
        if (s > 0)
          arm.moving(
            { at: [0, 0.78, 2.82] },
            (hand) => glove(hand, 1),
            (hand) => {
              hand.visible = trip.hand <= 0.1;
              hand.rotation.set(0.38 * trip.pump, -0.77 * trip.pump, 0.35 * trip.pump, 'YXZ');
              hand.scale.setScalar(1 + 0.164 * trip.pump);
            },
          );
      },
      (arm) => {
        const up = s > 0 ? trip.pump + trip.hand : 0;
        arm.position.x = 1.386 * up + (s > 0 ? 0.395 * trip.hand - 0.241 * trip.wave : 0);
        arm.position.y = 0.836 * up + 0.194 * trip.heave - 0.091 * trip.brace + (s > 0 ? 0.31 * trip.hand : 0);
        arm.scale.z = 1 + 0.122 * up;
        arm.rotation.set(-0.604 * up - (s > 0 ? 0.125 * trip.catch + 0.061 * Math.cos(trip.time * 2.2) : 0), 1.176 * up, -0.367 * up, 'YXZ');
      },
    );
    k.group({ at: [s * 1.53, 4.9, -1.16], lean: -s * 0.13, tilt: -0.26 }, () => {
      k.box(brown, [0.66, 2.6, 0.34], [0, -1, 0], { round: 0.13 });
      detail(k, () => k.box(gold, [0.807, 0.77, 0.26], [0, 0.25, 0.146], { round: 0.08 }));
      k.box(leather, [0.51, 0.518, 0.32], [0, 0.37, 0.18], { round: 0.06 });
      ball(k, '#ffce63', 0.105, [0, 0.01, 0.23]);
    });
  }
  // Folded scarf and the knot behind the right shoulder.
  orb(k, '#97222a', [2.91, 1.264, 2.194], [0, 7.28, -3.01]);
  for (const [dy, c, w] of [
    [-0.47, '#862128', 0.74],
    [0, red, 1.04],
    [0.48, '#dd4522', 0.58],
  ]) {
    curved(
      k,
      c,
      line(20, (t) => {
        const x = t * 2 - 1;
        return [2.69 * x, 6.68 + dy + 0.57 * Math.abs(x) ** 1.55, -1.046 - x * x * 1.45];
      }),
      w,
    );
  }
  k.group({ at: [0.14, 6.63, -0.463], tilt: -0.61 }, () => {
    detail(k, () => k.post(gold, [0.451, 0.189], [0, 0, -0.031], { ...front, sides: 8 }));
    k.post('#5a262b', [0.329, 0.06], [0, 0, 0.162], front);
    k.mesh('#ffca42', star(4, 0.349, 0.113, 0.091), [0, 0, 0.25], { glow: 0.23 });
  });
  k.moving(
    { at: [2.17, 7.14, -3.22] },
    (flag) => {
      flag.mesh(
        red,
        surface(
          (u, v) => [
            u * 2.94 - 0.54 * Math.sin(Math.PI * v) * u ** 6,
            0.4 - v * 0.97 + u * 0.69 + 0.33 * Math.sin(u * 6.5),
            -0.4 * u + 0.17 * Math.sin(v * 5.6 + u * 4),
          ],
          { across: 12, along: 5, both: true },
        )[0][1],
        [0, 0, 0],
      );
    },
    (flag) => {
      flag.rotation.z = 0.13 * Math.sin(trip.time * 3) + 0.185 * trip.swing;
    },
  );
  k.moving(
    { at: [-2.79, 6.58, 0.21] },
    (hand) => {
      const stick = [
        [-0.95, 1.94, -0.77],
        [2.66, -1.53, 2.54],
      ];
      hand.bar(brown, ...stick, 0.446, { sides: 10 });
      detail(hand, () => {
        hand.bar(gold, stick[0], [-0.53, 1.54, -0.39], 0.494, { sides: 10 });
        hand.ball(gold, 0.338, stick[0], smooth);
        hand.bar(brass, [1.48, -0.4, 1.45], [2.46, -1.32, 2.36], 0.52, { sides: 10 });
      });
      orb(hand, '#7d3820', [0.53, 0.416, 0.716], [2.66, -1.52, 2.54]);
      glove(hand, -1);
    },
    (hand) => {
      hand.rotation.y = 0.29 * Math.sin(trip.time * 1.74);
      hand.rotation.x = 0.132 * Math.cos(trip.time * 1.74);
      hand.position.x = 0.28 * Math.sin(trip.time * 1.74);
      hand.position.y = 0.144 * Math.cos(trip.time * 1.74) + 0.125 * trip.catch + 0.194 * trip.heave - 0.091 * trip.brace;
    },
  );
}
export function keeper(k, trip) {
  const first = k.drawing.pieces.length,
    moves = k.drawing.movers.length;
  apron(k, trip);
  sheila(k, trip);
  finish(k.drawing, first, moves);
}
