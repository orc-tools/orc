// What stands in the rooms where nobody lives: the lobby, the garden and the
// pool. The small things also stand along the back of the other rooms.
import { both, guest, GUESTS, spot, TURN } from './cast.js';
import { flat, lamp, lounger, luggage, palm, parasol, sofa } from './lobby.js';

const table = (kit, at, wide = 0.5) => kit.group({ at }, () => {
  kit.post('wood', [0.05, 0.3], [0, 0, 0], { sides: 4 });
  kit.box('paper', [wide, 0.07, wide], [0, 0.3, 0]);
});

/** A tree that somebody clips every morning. */
function topiary(kit) {
  kit.box('paper', [0.52, 0.4, 0.52]);
  kit.box('brass', [0.56, 0.07, 0.56], [0, 0.34, 0]);
  kit.box('trunk', [0.09, 0.3, 0.09], [0, 0.4, 0]);
  kit.ball('leaf.0', 0.42, [0, 1, 0], { detail: 1 });
  kit.ball('leaf.0', 0.27, [0, 1.56, 0], { detail: 1, shade: 1.1 });
}

export const small = [
  kit => palm(kit, kit.random(1, 1.25)),
  kit => palm(kit, kit.random(0.85, 1.05)),
  topiary,
  // A place to wait.
  kit => kit.group({ turn: kit.pick([0, TURN]) }, () => sofa(kit, 1.3)),
  kit => lamp(kit, 1.6),
  kit => kit.group({ turn: kit.pick([0, TURN]) }, () => luggage(kit, 2 + kit.random(0, 2) | 0)),
];

// ── The large ones ───────────────────────────────────────────────────────────────────────────────

/** The pool, with somebody who never leaves it. */
function pool(kit) {
  kit.box('paper', [3.9, 0.14, 3.1]);
  kit.box('azure', [3.4, 0.03, 2.6], [0, 0.13, 0], { lit: 'pool' });
  for (const [x, z, w] of [[-0.9, -0.7, 0.7], [0.6, -0.3, 0.9], [-0.4, 0.6, 0.6], [1, 0.8, 0.5]]) kit.box('foam', [w, 0.02, 0.07], [x, 0.155, z], { shade: 0.98 });
  // The ladder and the diving board.
  both(side => kit.bar('metal', [1.2 + side * 0.17, 0.1, -1.36], [1.2 + side * 0.17, 0.62, -1.28], 0.07));
  kit.box('blue', [0.5, 0.24, 0.5], [-1.95, 0.12, 0.2]);
  kit.box('paper', [1.1, 0.07, 0.36], [-1.55, 0.36, 0.2]);
  kit.light('pool', 3.4, [0, 0.4, 0], { strength: 0.6, day: 0 });
  kit.moving({ at: [0.2, 0.2, 0.1] }, float => {
    float.ring('livery', [0.36, 0.3], [0, 0.04, 0], { sides: 10 });
    for (let i = 0; i < 4; i++) float.box('paper', [0.17, 0.19, 0.17], spot(i * TURN + 0.4, 0.36, -0.05));
    float.group({ at: [0, -0.42, 0], scale: 0.95 }, () => guest(float, GUESTS[1], 'both'));
  }, (float, t) => {
    float.position.set(Math.sin(t * 0.13), Math.sin(t * 0.9) * 0.02, Math.sin(t * 0.21) * 0.65);
    float.rotation.y = t * 0.11;
  });
}

/** The lounge: two sofas, a rug, and guests who have all the time in the world. */
function lounge(kit) {
  kit.box('rug', [3.3, 0.04, 2.7]);
  kit.box('ground', [2.9, 0.02, 2.3], [0, 0.03, 0], { shade: 1.02 });
  kit.box('rug', [2.5, 0.02, 1.9], [0, 0.04, 0]);
  kit.group({ at: [-0.1, 0.04, -1] }, () => sofa(kit, 2));
  kit.group({ at: [-1.35, 0.04, 0.35], turn: TURN }, () => sofa(kit, 1.5));
  kit.group({ at: [1.35, 0.04, -1.05] }, () => lamp(kit, 1.7));
  table(kit, [0, 0.05, 0.2], 0.9);
  kit.box('livery', [0.16, 0.2, 0.16], [-0.18, 0.42, 0.24]);
  kit.box('leaf.1', [0.2, 0.18, 0.2], [0.18, 0.42, 0.1]);
  kit.group({ at: [-0.5, 0.26, -0.92], scale: 0.94 }, () => guest(kit, GUESTS[0]));
  kit.group({ at: [-1.28, 0.26, 0.6], turn: TURN, scale: 0.94 }, () => guest(kit, GUESTS[3]));
  kit.group({ at: [-1.4, 0, -1.1] }, () => palm(kit, 1.15));
}

/** The tiles of the dance floor in each of its four colours. */
const DISCO = [0, 1, 2, 3].map(color => flat([...Array(16)].flatMap((_, i) => {
  const [x, z] = [i % 4, i >> 2];
  return (x + z * 3) % 4 === color ? [[(x - 1.5) * 0.7, (z - 1.5) * 0.7, 0.64, 0.64]] : [];
})));

/** A square of dance floor. Two of the guests are on it, day and night. */
function dance(kit) {
  kit.box('suit', [3, 0.12, 3]);
  kit.box('brass', [3.06, 0.05, 3.06], [0, 0.02, 0]);
  ['pink', 'azure', 'gold', 'violet'].forEach((color, i) => kit.mesh(color, DISCO[i], [0, 0.125, 0], { lit: color }));
  kit.light('neon', 4, [0, 0.6, 0], { strength: 0.6, day: 0 });
  // The frame that the mirror ball hangs from.
  both(side => {
    kit.box('suit', [0.12, 2.7, 0.12], [side * 1.42, 0, -1.42]);
    kit.box('suit', [0.4, 0.7, 0.34], [side * 1.36, 0.1, -1.08]);
    kit.post('metal', [0.13, 0.05], [side * 1.36, 0.42, -0.92], { tilt: TURN, sides: 8 });
  });
  kit.box('suit', [2.96, 0.12, 0.12], [0, 2.62, -1.42]);
  kit.bar('metal', [0, 2.62, -1.42], [0, 2.3, -1.42], 0.04);
  kit.ball('paper', 0.32, [0, 2.06, -1.42], { detail: 1, lit: 'sign' });
  kit.light('sign', 3, [0, 2, -1.1], { strength: 0.6, halo: 1.7, day: 0 });
  kit.moving({ at: [0, 0.13, 0.1] }, floor => {
    floor.group({ at: [-0.52, 0, 0.1], turn: 0.9 }, () => guest(floor, GUESTS[2], 'left'));
    floor.group({ at: [0.52, 0, -0.1], turn: -0.5 }, () => guest(floor, GUESTS[0], 'right'));
  }, (floor, t) => {
    floor.rotation.y = 0.5 + Math.sin(t * 0.4) * 0.6;
    floor.position.y = Math.abs(Math.sin(t * 1.6)) * 0.05;
  });
}

/** A sun deck, with somebody under a parasol. */
function deck(kit) {
  for (let i = 0; i < 8; i++) kit.box('wood', [3.4, 0.1, 0.37], [0, 0, (i - 3.5) * 0.39], { shade: 1.3 + (i % 2) * 0.08 });
  kit.group({ at: [-0.85, 0.1, -0.1], turn: 0.5 }, () => lounger(kit, 'azure'));
  kit.group({ at: [0.75, 0.1, 0.1], turn: 0.7 }, () => lounger(kit, 'livery'));
  kit.group({ at: [0, 0.1, -0.75], scale: 1.35 }, () => parasol(kit, 'livery', 1.6));
  table(kit, [-0.05, 0.1, 0.5], 0.4);
  kit.box('gold', [0.12, 0.2, 0.12], [-0.05, 0.46, 0.5]);
  kit.group({ at: [1.3, 0.1, -1.1], scale: 1.05 }, () => palm(kit, 1.1));
}

/** The fountain in the garden. */
function fountain(kit) {
  for (const [x, z, w, d] of [[0, -1.6, 3.6, 0.34], [-1.6, 0, 0.34, 3.6], [1.1, 1.6, 1.4, 0.34], [-1.1, 1.6, 1.4, 0.34], [1.6, 1.1, 0.34, 1.4], [1.6, -1.1, 0.34, 1.4]]) kit.box('leaf.0', [w, 0.55, d], [x, 0, z]);
  kit.post('paper', [1.12, 0.3], [0, 0, 0], { sides: 12 });
  kit.post('azure', [0.96, 0.03], [0, 0.29, 0], { sides: 12, lit: 'pool' });
  kit.post('paper', [0.16, 0.8], [0, 0.2, 0], { sides: 8 });
  kit.spun('paper', [[0.1, 0], [0.52, 0.14], [0.52, 0.22], [0, 0.22]], [0, 0.9, 0], { sides: 12 });
  kit.ball('brass', 0.14, [0, 1.24, 0], { detail: 0 });
  kit.smoke('azure', [0, 1.2, 0], { size: 0.1, height: 0.7, count: 5, speed: 0.35 });
  kit.light('pool', 3, [0, 0.7, 0], { strength: 0.6, day: 0 });
}

/** Every second square of a chessboard, with one row less on each side. */
const SQUARES = flat([...Array(36)].flatMap((_, i) => ((i % 6 + (i / 6 | 0)) % 2 ? [[(i % 6 - 2.5) * 0.55, ((i / 6 | 0) - 2.5) * 0.55, 0.55, 0.55]] : [])));

/** Chess, for guests with a lot of time. */
function chess(kit) {
  kit.box('beam', [3.6, 0.1, 3.6]);
  kit.box('paper', [3.3, 0.03, 3.3], [0, 0.09, 0]);
  kit.mesh('suit', SQUARES, [0, 0.125, 0]);
  const man = (x, z, color, tall) => kit.group({ at: [(x - 2.5) * 0.55, 0.12, (z - 2.5) * 0.55] }, () => {
    kit.box(color, [0.4, 0.12, 0.4]);
    kit.box(color, [0.24, tall, 0.24], [0, 0.12, 0]);
    kit.box(color, [0.32, 0.22, 0.32], [0, 0.12 + tall, 0]);
    if (tall > 0.5) kit.box('brass', [0.2, 0.14, 0.2], [0, 0.34 + tall, 0]);
  });
  for (const [x, z, tall] of [[0, 1, 0.3], [2, 0, 0.7], [3, 1, 0.3], [4, 2, 0.3]]) man(x, z, 'azure', tall);
  for (const [x, z, tall] of [[1, 4, 0.3], [3, 5, 0.7], [4, 4, 0.3], [0, 3, 0.45]]) man(x, z, 'livery', tall);
  kit.group({ at: [1.45, 0.1, 1.5], turn: -2.5 }, () => guest(kit, GUESTS[2]));
}

export const large = [pool, lounge, dance, deck, fountain, chess];
