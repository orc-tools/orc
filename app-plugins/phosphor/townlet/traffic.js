// What moves through town: the garbage collector between the plots, and whatever
// flies over them. Everything here heads for +z.
import { blob, block, blocks, DESK, dots, drum, FAINT, front, FRONT, sheet, SIGNS, TURN, wire } from './craft.js';

/** The garbage collector, which is what a clearing crew is called here. */
export function wagon(kit, { cargo }) {
  kit.group({ at: [0, DESK, 0] }, () => {
    for (const z of [-1.05, 0.95]) for (const x of [-0.54, 0.54]) drum(kit, 'tube', [0.28, 0.2], [x - 0.1, 0.28, z], { lean: -TURN, sides: 10, pen: FAINT });
    block(kit, 'roof', [1.08, 0.16, 3], [0, 0.32, 0]);
    // The cab, with a face on its windscreen.
    block(kit, 'vest', [1.08, 0.94, 0.84], [0, 0.48, 1.02], { glow: 0.45 });
    front(kit, 'tube', [0.86, 0.42], [0, 0.88, 1.45]);
    for (const x of [-0.2, 0.2]) front(kit, 'text', [0.09, 0.18], [x, 1, 1.46], { glow: 1 });
    for (const x of [-0.38, 0.38]) front(kit, 'gold', [0.16, 0.12], [x, 0.58, 1.45], { glow: 1 });
    kit.box('gold', [0.26, 0.16, 0.18], [0, 1.42, 1], { glow: 1, blink: 0.6 });
    // What it carries lies in a tray between low walls.
    for (const x of [-0.52, 0.52]) block(kit, 'wall', [0.1, 0.42, 1.9], [x, 0.48, -0.46]);
    block(kit, 'wall', [1.1, 0.42, 0.1], [0, 0.48, -1.42]);
    if (cargo === 'keepsake') kit.group({ at: [0, 0.5, -0.45], scale: 0.86 }, () => kit.part('keepsake', { index: 3 }));
    else if (cargo === 'rubble') {
      // A heap, which has fewer pieces and less room the higher it gets.
      [7, 5, 3].forEach((count, layer) => {
        for (let i = 0; i < count; i++) {
          const [wide, far] = [kit.random(0.34, 0.5), 0.62 - layer * 0.2];
          kit.box(['wall', 'roof', FAINT][i % 3], [wide, wide * 0.7, wide], [kit.random(-0.2, 0.2), 0.52 + layer * 0.26, -0.46 + ((i + 0.5) / count - 0.5) * 2 * far], { turn: i * 1.7 + layer, tilt: kit.random(-0.4, 0.4) });
        }
      });
    }
    kit.light('gold', 2.6, [0, 0.8, 1.9], { strength: 0.5, day: 0.05 });
  });
}

/** Something that keeps its face to the viewer, whichever way it flies. */
function facing(kit, at, draw, move = () => {}) {
  kit.moving({ at }, draw, (body, t) => {
    body.rotation.y = FRONT;
    for (let around = body.parent; around; around = around.parent) body.rotation.y -= around.rotation.y;
    move(body, t);
  });
}

/** Somebody from another game, in the two steps of its walk. */
const VISITOR = [
  [' #     # ', '  #   #  ', ' ####### ', '#########', '#########', ' # ### # ', '##     ##'],
  ['  #   #  ', ' #     # ', ' ####### ', '#########', '#########', '  #####  ', ' ##   ## '],
];

/** It leans back into the light, and takes a step now and then. `dot` is how large one of its dots is. */
function visitor(kit, dot, at = [0, 0, 0]) {
  VISITOR.forEach((rows, step) => facing(kit, at, body => body.group({ tilt: -0.4 }, () => {
    blocks(body, 'ground', rows, dot, [0, 0, 0]);
    for (const x of [-2, 2]) front(body, 'pen', [dot, dot * 1.6], [x * dot, dot * 2.4, dot * 0.51], { glow: 1 });
  }), (body, t) => {
    body.visible = Math.floor(t / 0.9) % 2 === step;
  }));
}

/** Three of them, who came to stay for a while. */
function visitors(kit) {
  for (const [x, z] of [[0, 1.3], [-1.8, -0.9], [1.8, -0.9]]) visitor(kit, 0.2, [x, 0, z]);
}

/** A drop of the cloud's rain, which is a one or a zero. */
const bit = (one, [x, y, z]) => (one ? [[x, y, z], [x, y - 0.26, z]]
  : [[x - 0.08, y, z], [x + 0.08, y, z], [x + 0.08, y - 0.26, z], [x - 0.08, y - 0.26, z], [x - 0.08, y, z]]);

/** The cloud, which is only somebody else's computer. */
function cloud(kit) {
  facing(kit, [0, 0, 0], body => {
    for (const [x, y, z, r] of [[-0.1, 0.36, 0, 0.94], [-1.16, 0.02, 0.1, 0.62], [1.06, 0.08, 0.1, 0.72], [-0.42, -0.02, 0.42, 0.62], [0.42, -0.04, 0.46, 0.6]]) blob(body, 'wall', [r, r * 0.74, r], [x, y, z]);
    dots(body, 'pen', SIGNS.prompt, 0.11, [-0.1, 0.34, 1.12], { glow: 1 });
    wire(body, FAINT, Array.from({ length: 9 }, (_, i) => bit(i % 3, [(i - 4) * 0.3, -0.84 - ((i * 2) % 3) * 0.42, 0.1])), 0.045, { glow: 1 });
  });
}

/** The feathers of a wing, from its root to its tip and back. All of them can be seen from the first point. */
const WING = [[0, 0, 0.42], [0.8, 0.1, 0.5], [1.5, 0.2, 0.2], [1.12, 0.14, 0.02], [1.2, 0.14, -0.24], [0.8, 0.1, -0.2], [0.76, 0.1, -0.5], [0, 0, -0.42]];

/** Mail, which has wings here. */
function mail(kit) {
  block(kit, 'ground', [1.9, 0.18, 1.26]);
  wire(kit, 'pen', [[[-0.94, 0.2, 0.62], [0, 0.2, -0.1], [0.94, 0.2, 0.62]]], 0.06, { glow: 1 });
  dots(kit, 'gold', ['##', '##'], 0.13, [0, 0.12, 0.66], { glow: 1 });
  for (const side of [-1, 1]) {
    const wing = WING.map(([x, y, z]) => [x * side, y, z]);
    kit.moving({ at: [side * 0.98, 0.12, 0] }, feathers => {
      sheet(feathers, 'ground', wing, [0, 0, 0]);
      wire(feathers, 'pen', [[...wing, wing[0]]], 0.055, { glow: 1 });
    }, (feathers, t) => {
      feathers.rotation.z = side * (0.12 + Math.sin(t * 2.4) * 0.34);
    });
  }
}

const passers = [kit => visitor(kit, 0.32), cloud, mail, visitors];

/** Whoever flies over the town now and then. */
export function roamer(kit, { index }) {
  passers[index % passers.length](kit);
}
