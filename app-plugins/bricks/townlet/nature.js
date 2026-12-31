// What grows and stands on empty plates.
import { brick, BRICK, spot, TAU, TURN, upright, WHOLE } from './bricks.js';
import { duck } from './sets.js';
import { plane } from './traffic.js';

/** A spruce of round plates, each smaller than the one below. */
function spruce(kit, size) {
  kit.group({ scale: size }, () => {
    kit.post('trunk', [0.13, 0.4], [0, 0, 0], { sides: 6 });
    [[0.68, 0.32], [0.54, 0.74], [0.4, 1.16], [0.26, 1.58]].forEach(([radius, y], i) => {
      kit.post('leaf', [radius, 0.34, radius * 0.66], [0, y, 0], { sides: 8, turn: i * 0.4, shade: 0.9 + i * 0.08 });
    });
    kit.post('leaf', [0.12, 0.26, 0.05], [0, 1.96, 0], { sides: 6, shade: 1.2 });
  });
}

/** Round crowns, some in blossom, with a cluster of three studs on top. */
function tree(kit, size) {
  kit.group({ scale: size }, () => {
    kit.post('trunk', [0.15, 0.7], [0, 0, 0], { sides: 6 });
    kit.post('crown', [0.62, 0.28, 0.8], [0, 0.6, 0], { sides: 8, shade: 0.76 });
    kit.post('crown', [0.8, 0.34], [0, 0.88, 0], { sides: 8 });
    kit.post('crown', [0.68, 0.34, 0.54], [0, 1.22, 0], { sides: 8, shade: 1.16 });
    for (let i = 0; i < 3; i++) kit.post('crown', [0.14, 0.12], spot(i * TAU / 3, 0.3, 1.56), { shade: 1.32 });
  });
}

function flowers(kit, count, wide) {
  for (let i = 0; i < count; i++) {
    const [x, , z] = spot(i * 2.4, wide * Math.sqrt((i + 0.5) / count));
    const tall = kit.random(0.2, 0.36);
    kit.post('leaf.1', [0.03, tall], [x, 0, z], { sides: 3 });
    kit.post(`flower.${i % 3}`, [0.12, 0.09], [x, tall, z], { sides: 6 });
  }
}

export const small = [
  kit => spruce(kit, kit.random(0.95, 1.25)),
  kit => spruce(kit, kit.random(0.8, 1.05)),
  kit => tree(kit, kit.random(0.85, 1.1)),
  kit => tree(kit, kit.random(0.7, 0.95)),
  kit => tree(kit, kit.random(0.95, 1.2)),
  kit => flowers(kit, 7, 0.6),
  kit => flowers(kit, 5, 0.45),
  // Bricks that nobody has put away yet.
  kit => {
    const colors = ['red', 'blue', 'yellow', 'white'];
    const first = Math.floor(kit.random(0, 4));
    kit.group({ scale: 0.8 }, () => {
      brick(kit, colors[first], [2, BRICK, 1], [-1, 0, -0.5], WHOLE);
      if (kit.chance(0.6)) kit.group({ at: [0.3, 0, 0.74], turn: 0.9 }, () => brick(kit, colors[(first + 1) % 4], [1, BRICK, 1], [-0.5, 0, -0.5], WHOLE));
    });
  },
];

export const large = [
  // A pond, with the duck on its rounds.
  kit => {
    kit.post('sand', [1.86, 0.17], [0, 0, 0], { sides: 14 });
    kit.post('pond', [1.6, 0.18], [0, 0.01, 0], { sides: 14 });
    for (const angle of [0.4, 2.8, 4.6]) {
      kit.post('meadow', [0.2, 0.06], spot(angle, 1.32, 0.19), { sides: 8 });
      kit.post('flower.0', [0.11, 0.11], spot(angle, 1.32, 0.25));
      kit.box('printed', [0.34, 0.02, 0.08], spot(angle + 0.7, 1.18, 0.19), { turn: -angle - 0.7 + TURN });
    }
    kit.moving({ at: [0, 0.14, 0] }, duck, (swimmer, t) => {
      const angle = t * 0.12;
      swimmer.position.set(Math.sin(angle) * 0.72, Math.sin(t * 1.3) * 0.02, Math.cos(angle) * 0.72);
      swimmer.rotation.y = angle + TURN;
    });
    for (const angle of [0.6, 2.5, 4.4]) kit.group({ at: spot(angle, 2.05), scale: 0.8 }, () => flowers(kit, 4, 0.3));
  },
  // A hill of round plates, with a tree on top.
  kit => {
    [2, 1.5, 0.95].forEach((radius, i) => kit.post('meadow', [radius, 0.24], [0, i * 0.24, 0], { sides: 14, shade: 0.94 + i * 0.07 }));
    for (let i = 0; i < 9; i++) kit.post('meadow', [0.18, 0.11], spot(i * 0.7, i % 2 ? 1.74 : 1.22, i % 2 ? 0.24 : 0.48), { sides: 8, shade: 1.08 });
    kit.group({ at: [0, 0.72, 0] }, () => tree(kit, 1.15));
  },
  // A merry-go-round.
  kit => {
    kit.post('white', [1.7, 0.16], [0, 0, 0], { sides: 16 });
    kit.post('red', [1.55, 0.12], [0, 0.14, 0], { sides: 16 });
    kit.moving({ at: [0, 0.26, 0] }, ride => {
      ride.post('yellow', [0.2, 1.5], [0, 0, 0], { sides: 8 });
      ['blue', 'white', 'green', 'coral'].forEach((color, i) => {
        ride.group({ turn: i * TURN }, () => {
          ride.bar('white', [0, 0, 1.1], [0, 1.5, 1.1], 0.06);
          ride.box(color, [0.52, 0.26, 0.24], [0, 0.42 + (i % 2) * 0.2, 1.1]);
          ride.box(color, [0.16, 0.34, 0.2], [0.24, 0.56 + (i % 2) * 0.2, 1.1]);
        });
      });
      for (let i = 0; i < 8; i++) {
        ride.group({ turn: (i / 8) * TAU }, () => {
          upright(ride, i % 2 ? 'white' : 'red', [[-0.66, 0], [0.66, 0], [0, 1.72]], 0.05, [0, 1.42, 1.56], { tilt: TURN - 1.17 });
        });
      }
      ride.ball('yellow', 0.14, [0, 2.12, 0], { detail: 0, lit: 'light' });
    }, (ride, t) => {
      ride.rotation.y = t * 0.16;
    });
    kit.light('light', 3, [0, 1, 0], { strength: 0.7, day: 0 });
  },
  // A mill, with sails that take their time.
  kit => {
    kit.post('meadow', [1.7, 0.2], [0, 0, 0], { sides: 14 });
    kit.group({ at: [0, 0.2, 0], turn: 0.6 }, () => {
      for (let i = 0; i < 5; i++) kit.post(i % 2 ? 'coral' : 'white', [0.94 - i * 0.09, 0.44], [0, i * 0.44, 0], { sides: 8 });
      kit.cone('blue', [0.74, 0.62], [0, 2.2, 0], { sides: 8 });
      kit.box('brown', [0.4, 0.66, 0.1], [0, 0, 0.84]);
      kit.window([0.26, 0.3], [0, 1.02, 0.72], { lit: true });
      kit.post('black', [0.09, 0.34], [0, 2.02, 0.5], { tilt: TURN, sides: 8 });
      kit.moving({ at: [0, 2.02, 0.84] }, sails => {
        for (let i = 0; i < 4; i++) sails.group({ lean: i * TURN }, () => sails.box('brown', [0.09, 1.5, 0.05]).box('white', [0.36, 1.1, 0.04], [0.2, 0.36, 0.01]));
        sails.post('yellow', [0.12, 0.1], [0, 0, 0], { tilt: TURN, sides: 8 });
      }, (sails, t) => {
        sails.rotation.z = t * 0.22;
      });
    });
    kit.group({ at: [1.2, 0.2, 1] }, () => flowers(kit, 7, 0.5));
  },
  // Tables under parasols, for the lunch break.
  kit => {
    kit.post('path', [1.95, 0.16], [0, 0, 0], { sides: 14 });
    [['blue', 0.3], ['yellow', 2.4], ['coral', 4.5]].forEach(([color, angle]) => {
      kit.group({ at: spot(angle, 1.05, 0.16), turn: angle }, () => {
        kit.post('white', [0.05, 1.3], [0, 0, 0]);
        kit.post('brown', [0.4, 0.07], [0, 0.42, 0], { sides: 10 });
        kit.cone(color, [0.82, 0.36], [0, 1.16, 0], { sides: 8 });
        kit.cone('white', [0.44, 0.22], [0, 1.33, 0], { sides: 8 });
        for (const side of [-1, 1]) kit.post('white', [0.14, 0.24], [side * 0.6, 0, 0], { sides: 8 });
      });
    });
  },
  // The airfield.
  kit => {
    kit.box('grey', [1.9, 0.14, 4.8]);
    kit.box('road', [1.7, 0.02, 4.6], [0, 0.14, 0]);
    for (let i = -2; i <= 2; i++) kit.box('white', [0.09, 0.02, 0.5], [0, 0.15, i * 0.92]);
    kit.group({ at: [0, 0.5, 0.3], turn: 0.12 }, () => plane(kit));
    for (const z of [0.95, -0.2]) kit.box('black', [0.5, 0.3, 0.16], [0, 0.15, z]);
    kit.group({ at: [1.5, 0, -1.7] }, () => {
      kit.post('white', [0.05, 1.7], [0, 0, 0]);
      kit.group({ at: [0, 1.62, 0], turn: 0.7, tilt: TURN + 0.2, sway: 0.05 }, () => {
        ['red', 'white', 'red', 'white'].forEach((color, i) => kit.post(color, [0.17 - i * 0.025, 0.2, 0.145 - i * 0.025], [0, i * 0.2, 0], { sides: 8 }));
      });
    });
  },
  // A grove around a clearing.
  kit => {
    for (const [angle, far, size] of [[3.7, 1.25, 1.3], [5, 1.3, 1.05], [2.5, 1.35, 1.1]]) kit.group({ at: spot(angle, far) }, () => spruce(kit, size));
    kit.group({ at: [0.5, 0, 0.6] }, () => flowers(kit, 9, 0.8));
  },
];
