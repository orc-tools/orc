// Vista Aero: a town above the clouds, on lenses of glass with a lawn on each.
// What everyone knows from a desktop stands around in it: windows and folders, a shield that
// asks for permission, a ring that turns while something is busy, and a bin that can fly.
// Only the sides that face the viewer (+x and +z) get doors and windows.
import { circle, face, folder, FRONT, hovering, orc, pearl, plate, roamers, round, spot, strand, TAU, TURN, UP, wings } from './cast.js';
import { halls, plans, screen } from './halls.js';
import { large, small, tree } from './wild.js';

// ── What the town stands on ──────────────────────────────────────────────────────────────────────

/** Something round that is spun around the middle of a plot. */
const lens = (kit, color, profile, look) => kit.spun(color, profile, [0, 0, 0], { sides: 32, ...look });

/** A stripe of the lawn, cut off where the lawn ends. */
function stripe(kit, from, to, radius) {
  const end = (x, side) => [x, side * Math.sqrt(radius ** 2 - x ** 2)];
  const middle = (from + to) / 2;
  kit.slab('meadow', [end(from, 1), end(middle, 1), end(to, 1), end(to, -1), end(middle, -1), end(from, -1)], 0.012);
}

/** A cloud that lies against the edge of a plot. What is below the sky is never seen, so it is only the upper half of one. */
function cloud(kit, at, size) {
  kit.group({ at, turn: FRONT, scale: size }, () => {
    for (const [x, z, wide] of [[0, 0, 0.74], [-0.66, 0.1, 0.5], [0.62, 0.12, 0.56]]) kit.dome('cloud', [wide, wide * 0.62], [x, 0, z], { sides: 10, detail: 2, smooth: true });
  });
}

/** A round floor of milk glass with a white edge. */
function floor(kit, [x, z], radius, sides) {
  kit.post('rim', [radius, 0.05], [x, 0.02, z], { sides });
  kit.post('path', [radius - 0.12, 0.056], [x, 0.02, z], { sides });
}

// ── What says how a run is doing ─────────────────────────────────────────────────────────────────

/** The pointer. Its tip is at 0 and it looks to +z. */
function pointer(kit) {
  // Townlet cuts the front of a shape into triangles from its first corner, and the back from its last.
  // Both are the tip here, which sees every other corner, so these may have dents. Made of several
  // shapes, it had dotted lines in Chromium where they met.
  const arrow = [[0, 0], [0, -1.6], [0.36, -1.26], [0.62, -1.84], [0.86, -1.74], [0.6, -1.16], [1.12, -1.16], [0, 0]];
  const edge = [[-0.08, 0.2], [-0.08, -1.79], [0.33, -1.4], [0.58, -1.94], [0.97, -1.78], [0.72, -1.24], [1.31, -1.24], [-0.08, 0.2]];
  face(kit, 'brow', edge, 0.12, [0, 0, -0.08]);
  face(kit, 'gloss', arrow, 0.14, [0, 0, 0], { glow: 0.85 });
}

/** The shield that asks for permission. Its middle is at 0 and it looks to +z. */
function shield(kit) {
  const [shoulder, waist] = [[0.9, 0.86], [0.88, 0]];
  const outline = [[0, 1.1], shoulder, waist, [0.62, -0.64], [0, -1.16], [-0.62, -0.64], [-0.88, 0], [-0.9, 0.86]];
  face(kit, 'gloss', outline.map(([x, y]) => [x * 1.15, y * 1.13]), 0.22, [0, 0, -0.14], { glow: 0.85 });
  for (const side of [-1, 1]) {
    const flip = corners => corners.map(([x, y]) => [x * side, y]);
    face(kit, 'waiting', flip([[0, 1.1], shoulder, waist, [0, 0]]), 0.1, [0, 0, 0.04], { glow: side < 0 ? 1 : 0.6 });
    face(kit, 'waiting', flip([[0, 0], waist, [0.62, -0.64], [0, -1.16]]), 0.1, [0, 0, 0.04], { glow: side < 0 ? 0.6 : 1 });
  }
  face(kit, 'gloss', [[-0.16, 0.7], [0.16, 0.7], [0.1, -0.26], [-0.1, -0.26]], 0.08, [0, 0, 0.13], { glow: 1 });
  plate(kit, 'gloss', 0.15, 0.08, [0, -0.52, 0.13], { glow: 1 });
}

/** A round button with a mark on it. It looks to +z. */
function seal(kit, color, size, mark) {
  kit.group({ scale: size }, () => {
    plate(kit, 'rim', 1.12, 0.2, [0, 0, -0.16]);
    kit.dome(color, [1, 0.34], [0, 0, 0.02], { tilt: TURN, sides: 26, detail: 3, smooth: true, glow: 0.72 });
    kit.group({ at: [0, 0.44, 0.2], tilt: TURN, scale: [0.76, 0.2, 0.42] }, () => kit.dome('gloss', [1, 1], [0, 0, 0], { sides: 18, detail: 3, smooth: true, clear: 0.62 }));
    for (const [from, to] of mark) kit.bar('gloss', [...from, 0.36], [...to, 0.36], 0.21, { glow: 1 });
  });
}
const TICK = [[[-0.5, 0.02], [-0.12, -0.38]], [[-0.18, -0.38], [0.5, 0.42]]];
const CROSS = [[[-0.36, -0.36], [0.36, 0.36]], [[-0.36, 0.36], [0.36, -0.36]]];

/** How high the ring that builds climbs at each level, and how high the pointer does. */
const builtTo = [[1.9, 2.3], [3, 3.2], [4, 4.1], [4.9, 4.7], [5.9, 5.5]];

/** The light that hangs in the sky: a curtain that follows `way` ([x, z] for every share from 0 to 1) and is as tall as `tall` says. */
function aurora(kit, colors, way, tall, clear) {
  const count = 24;
  for (let i = 0; i < count; i++) {
    const [from, to] = [i / count, (i + 1) / count];
    const [[x1, z1], [x2, z2]] = [way(from), way(to)];
    const wide = Math.hypot(x2 - x1, z2 - z1);
    kit.group({ at: [x1, 0, z1], turn: Math.atan2(z1 - z2, x2 - x1) }, () => {
      face(kit, colors[Math.floor(from * colors.length)], [[0, 0], [wide, 0], [wide, tall(to)], [0, tall(from)]], 0.03, [0, 0, 0], { glow: 0.7, clear });
    });
  }
}

// ── The parts ────────────────────────────────────────────────────────────────────────────────────

const parts = {
  ground(kit, { wild }) {
    lens(kit, 'abyss', [[5, -0.89], [5.12, -0.61]]);
    lens(kit, 'tint', [[5.13, -0.61], [5.2, -0.39]]);
    lens(kit, 'sheen', [[5.21, -0.39], [5.25, -0.15]]);
    lens(kit, 'rim', [[5.27, -0.15], [5.27, -0.08], [5.17, -0.03]], { lit: '#3b9cc2' });
    // Well below the floors, or the edges of the stripes come through them in Chromium.
    kit.post('ground', [4.94, 0.04], [0, -0.04, 0], { sides: 32 });
    kit.group({ turn: 0.42 }, () => {
      for (const from of [-4.2, -1.8, 0.6, 3]) stripe(kit, from, from + 1.2, 4.94);
    });
    for (let i = 0; i < 3; i++) cloud(kit, spot(-0.5 + i * 1.05 + kit.random(-0.4, 0.4), 5.3, -0.87), kit.random(0.76, 1.2));
    if (wild) return;
    // Where feet go there is no grass.
    floor(kit, [1.2, 1.2], 2.02, 24);
    floor(kit, [-0.8, -0.8], 3.02, 30);
    kit.post('aqua', [2.5, 0.062], [-0.8, 0.02, -0.8], { sides: 30, lit: '#49c6e6' });
    kit.post('path', [2.39, 0.068], [-0.8, 0.02, -0.8], { sides: 30 });
  },

  // A ribbon of light, from blue to green.
  bridge(kit, { length }) {
    const [from, long] = [-0.75, length + 1.5];
    const at = share => [0, Math.sin(share * Math.PI) * 0.5 + 0.03, from + share * long];
    const count = 10;
    const colors = ['tint', 'aqua', 'aqua', 'aurora', 'lime'];
    for (let i = 0; i < count; i++) {
      const [, low, z] = at(i / count);
      const [, high, next] = at((i + 1) / count);
      const steep = Math.atan2(high - low, next - z);
      kit.box(colors[Math.floor((i / count) * colors.length)], [1.02, 0.09, Math.hypot(next - z, high - low) + 0.03], [0, (low + high) / 2, (z + next) / 2], { tilt: -steep, lit: ['#1f7fc0', '#2496c4', '#2aa6c0', '#33b39a', '#5cb878'][Math.floor(i / 2)] });
    }
    for (const side of [-0.54, 0.54]) {
      strand(kit, 'rim', 6, share => { const [, y, z] = at(share); return [side, y + 0.07, z]; }, 0.12);
      strand(kit, 'wall', 5, share => { const [, y, z] = at(0.08 + share * 0.84); return [side, y + 0.52, z]; }, 0.06);
      for (const share of [0.08, 0.36, 0.64, 0.92]) {
        const [, y, z] = at(share);
        kit.bar('wall', [side, y, z], [side, y + 0.52, z], 0.06);
      }
    }
  },

  wild(kit, { room }) {
    kit.pick(room > 1.6 ? large : small)(kit);
  },

  // Gary and Sheila, the orb that starts everything, and the light that dances behind it.
  landmark(kit) {
    floor(kit, [0, 0], 2.8, 40);
    kit.post('aqua', [2.2, 0.085], [0, 0, 0], { sides: 36 });
    kit.post('sheen', [1.5, 0.09], [-0.2, 0, -0.2], { sides: 30 });
    kit.group({ turn: FRONT }, () => {
      kit.group({ at: [0, 0.1, -1.5], sway: 0.012 }, () => {
        aurora(kit, ['tint', 'aqua', 'aurora', 'lime'], share => [(share - 0.5) * 5, Math.sin(share * 7) * 0.4], share => 2.4 + Math.sin(share * Math.PI) * 2.3 + Math.sin(share * 11) * 0.36, 0.52);
        aurora(kit, ['aqua', 'aurora', 'aurora', 'lime'], share => [(share - 0.5) * 4.6, 0.3 + Math.sin(share * 9 + 2) * 0.3], share => 1.5 + Math.sin(share * Math.PI) * 1.8 + Math.sin(share * 13 + 1) * 0.3, 0.44);
      });
      kit.spun('wall', [[1.12, 0], [1.05, 0.2], [0.46, 0.5], [0.27, 1.2], [0.27, 1.7], [0.6, 2.35], [0.72, 2.4]], [0, 0.06, -0.62], { sides: 28 });
      kit.group({ at: [0, 3.3, -0.62], tilt: UP, scale: 1.12 }, () => {
        round(kit, 'orb', [1, 1], [0, 0, 0], { sides: 28, rows: 8, low: 6, lit: 'accent' });
        kit.ball('aqua', [0.76, 0.5, 0.5], [0, -0.44, 0.52], { detail: 2, smooth: true, glow: 1, clear: 0.36 });
        kit.ball('gloss', [0.78, 0.5, 0.62], [0, 0.44, 0.42], { detail: 2, smooth: true, clear: 0.6 });
        plate(kit, 'gloss', 0.36, 0.05, [0, -0.04, 0.98], { glow: 0.9 });
        for (const side of [-1, 1]) {
          face(kit, 'gloss', side < 0 ? [[-0.28, 0.16], [-0.3, -0.14], [-0.82, 0.24]] : [[0.28, 0.16], [0.82, 0.24], [0.3, -0.14]], 0.05, [0, -0.04, 0.97], { glow: 0.9 });
          plate(kit, 'orb', 0.075, 0.03, [side * 0.14, 0.02, 1.03]);
        }
      });
      hovering(kit, { at: [-1.42, 2.35, 1.05], scale: 0.94, tilt: -0.5, turn: 0.16 });
      hovering(kit, { at: [1.42, 2.75, 0.8], scale: 0.86, tilt: -0.5, turn: -0.16 }, { sheila: true, pace: 0.9 });
      kit.light('light', 5.4, [0, 2.4, 1.6], { strength: 0.62, day: 0 });
      kit.light('aqua', 6, [0, 3.3, -0.6], { strength: 0.6, day: 0.12 });
      // A halo is flat. This far back, nobody's forehead comes through it.
      kit.light('aqua', 1, [0, 2.15, -1.9], { strength: 0.8, halo: 4, day: 0.12 });
    });
  },

  // What merged is kept in a pearl.
  keepsake(kit, { index }) {
    kit.post('rim', [0.46, 0.09], [0, 0, 0], { sides: 18 });
    kit.post('aqua', [0.36, 0.1], [0, 0, 0], { sides: 18, lit: '#49c6e6' });
    kit.post('wall', [0.13, 0.16, 0.2], [0, 0.09, 0], { sides: 10 });
    pearl(kit, [0, 0.7, 0], 0.47, [
      () => folder(kit, 0.52, [0, -0.24, 0]),
      () => {
        for (const [x, tall, z] of [[-0.12, 0.52, 0], [0.12, 0.36, 0.06], [0.02, 0.24, 0.2]]) {
          kit.box('roof', [0.2, tall, 0.2], [x, -0.3, z]);
          kit.box('wall', [0.22, 0.03, 0.22], [x, -0.3 + tall, z]);
        }
      },
      () => tree(kit, 0.36, 'leaf.1', [0, -0.34, 0]),
      () => kit.group({ at: [0, -0.3, 0], scale: 0.52 }, () => orc(kit, { shirt: 'crew', sheila: index % 2 === 1 })),
      () => {
        kit.bar('leaf.2', [0, -0.36, 0], [0, 0.04, 0], 0.05);
        circle(5, angle => kit.ball('petal', [0.12, 0.12, 0.06], [Math.sin(angle) * 0.13, 0.1 + Math.cos(angle) * 0.13, 0], { smooth: true }));
        kit.ball('gold', 0.09, [0, 0.1, 0.04], { smooth: true });
      },
    ][index % 5]);
    kit.light('light', 1.3, [0, 0.6, 0.4], { strength: 0.4, day: 0 });
  },

  site(kit) {
    // The sheet that it is drawn on, and the pencil.
    kit.box('print', [3.9, 0.06, 3.5], [0, 0.07, 0], { round: 0.05 });
    for (let i = -3; i <= 3; i++) {
      kit.box('sheen', [3.6, 0.012, 0.035], [0, 0.13, i * 0.5], { shade: 0.86 });
      kit.box('sheen', [0.035, 0.012, 3.2], [i * 0.56, 0.13, 0], { shade: 0.86 });
    }
    kit.moving({ at: [0, 0.14, 1.62] }, pencil => {
      pencil.group({ lean: -0.5, tilt: 0.34, scale: 1.1 }, () => {
        const part = (color, profile) => pencil.spun(color, profile, [0, 0, 0], { sides: 6 });
        part('brow', [[0.001, 0], [0.06, 0.15]]);
        part('page', [[0.06, 0.15], [0.17, 0.46]]);
        part('folder.1', [[0.17, 0.46], [0.17, 2]]);
        part('rim', [[0.18, 2], [0.18, 2.16]]);
        part('petal', [[0.17, 2.16], [0.17, 2.36], [0.1, 2.44]]);
      });
    }, (pencil, t) => {
      pencil.position.x = Math.sin(t * 0.36) * 1.5;
      pencil.position.y = Math.max(0, Math.sin(t * 0.72)) * 0.12;
      pencil.rotation.z = Math.sin(t * 2.2) * 0.05;
    });
    // The table they all look at.
    kit.group({ at: [1.95, 0.06, 1.95], turn: FRONT }, () => {
      kit.post('wall', [0.42, 0.06], [0, 0, 0], { sides: 16 });
      kit.post('wall', [0.09, 0.5], [0, 0.04, 0], { sides: 8 });
      kit.post('rim', [0.62, 0.07], [0, 0.5, 0], { sides: 20 });
      kit.post('print', [0.52, 0.02], [0, 0.565, 0], { sides: 20 });
      for (const [x, tall, z] of [[-0.16, 0.44, -0.06], [0.14, 0.3, 0.02]]) kit.box('planning', [0.22, tall, 0.22], [x, 0.58, z], { glow: 0.8 });
      kit.light('planning', 2.4, [0, 0.9, 0], { strength: 0.6, halo: 0.9, day: 0 });
    });
    kit.light('planning', 3.6, [0, 0.3, 0], { strength: 0.4, day: 0 });
  },

  hall(kit, { level, busy, state }) {
    const kind = kit.pick([0, 1, 2]);
    // A place in planning only ever shows the plan of its hall.
    if (state === 'planning') return plans[kind](kit);
    kit.shade([5.4, 5.2], [0.2, 0.09, 0.2], 0.36);
    halls[kind](kit, level, busy);
    if (!busy) return;
    kit.light('light', 4.6, [0.6, 1, 2.6], { strength: 0.55, day: 0 });
    kit.light('light', 4.2, [2.7, 1, 0], { strength: 0.5, day: 0 });
  },

  // The ring that turns while something is busy, and a pointer that puts in the next piece of glass.
  works(kit, { level }) {
    // Townlet keeps what moves until its place or its shapes change. So how high these two climb is
    // in their place, and a hall that grew gets new ones.
    const [top, high] = builtTo[level - 1];
    kit.moving({ at: [0, top, 0] }, ring => {
      ring.ring('working', [2.5, 0.16], [0, 0, 0], { sides: 32, glow: 0.35 });
      // It gets thicker and brighter towards its head.
      for (let i = 0; i < 16; i++) {
        ring.bar('working', spot((i / 26) * TAU, 2.5), spot(((i + 1.1) / 26) * TAU, 2.5), 0.12 + i * 0.016, { sides: 6, glow: 0.5 + i * 0.03 });
      }
      ring.ball('working', 0.24, spot((16.2 / 26) * TAU, 2.5), { smooth: true, glow: 1 });
    }, (ring, t) => {
      ring.rotation.y = -t * 0.85;
      ring.position.y = (0.5 + Math.cos(t * 0.24) * 0.5) * (1.5 - top);
    });
    const trip = t => {
      // Up in five seconds, a moment to let go, and back for the next one.
      const time = (t / 13) % 1;
      const smooth = x => x * x * (3 - 2 * x);
      return {
        up: time < 0.12 ? 0 : time < 0.5 ? smooth((time - 0.12) / 0.38) : time < 0.62 ? 1 : 1 - smooth((time - 0.62) / 0.38),
        holds: Math.max(0.001, time < 0.1 ? smooth(time / 0.1) : time < 0.54 ? 1 : 1 - smooth(Math.min(1, (time - 0.54) / 0.05))),
      };
    };
    let load;
    kit.moving({ at: [0, high, 0], turn: FRONT }, hand => {
      hand.group({ at: [0.1, 0.14, 0.48], tilt: UP * 0.6, scale: 0.94 }, () => pointer(hand));
      hand.moving({ at: [0, 0, 0] }, glass => screen(glass, [0, -0.7, 0], [1.3, 0.96], 'chart', false), glass => {
        load = glass;
      });
    }, (hand, t) => {
      const { up, holds } = trip(t);
      // The glass has a clock of its own, so it is the hand that says when it lets go.
      load?.scale.setScalar(holds);
      hand.position.set(-0.2 + up * 0.4, (1 - up) * (1.9 - high) + Math.sin(up * Math.PI) * 0.5, 3.2 - up * 0.5);
    });
    // Glass that is still to be put in.
    kit.group({ at: [2.35, 0.07, 2.2], turn: 0.2 }, () => {
      kit.box('wall', [1.1, 0.12, 0.9], [0, 0, 0]);
      for (let i = 0; i < 4; i++) kit.box(i % 2 ? 'sheen' : 'roof', [0.94, 0.07, 0.74], [0, 0.13 + i * 0.1, 0], { turn: (i - 1.5) * 0.05 });
    });
  },

  // A magnifier as tall as a tree looks over everything twice.
  tower(kit) {
    kit.shade([2.6, 2.6], [0, 0.05, 0], 0.36);
    // It stands in a flower bed, because flowers may grow here.
    kit.post('rim', [1.02, 0.07], [0, 0, 0], { sides: 24 });
    kit.post('ground', [0.9, 0.08], [0, 0, 0], { sides: 24 });
    kit.spun('wall', [[0.62, 0], [0.52, 0.2], [0.28, 0.36]], [0, 0.06, 0], { sides: 18 });
    kit.post('handle', [0.19, 1.86, 0.23], [0, 0.38, 0], { sides: 12 });
    for (const y of [0.42, 2.16]) kit.post('gold', [0.26, 0.12], [0, y, 0], { sides: 12 });
    kit.post('rim', [0.13, 0.34], [0, 2.26, 0], { sides: 10 });
    kit.light('reviewing', 2.8, [0, 3.4, 0], { strength: 0.7, halo: 2.6, day: 0.3 });
    kit.moving({ at: [0, 3.62, 0], turn: FRONT }, head => {
      head.ring('handle', [1.06, 0.34], [0, 0, 0], { tilt: TURN, sides: 28 });
      head.ring('rim', [1.02, 0.2], [0, 0, 0.1], { tilt: TURN, sides: 28 });
      plate(head, 'reviewing', 0.96, 0.05, [0, 0, -0.02], { glow: 0.85, clear: 0.34 });
      face(head, 'gloss', [[-0.62, -0.2], [-0.3, -0.62], [0.52, 0.5], [0.16, 0.76]], 0.02, [0, 0, 0.07], { clear: 0.45, glow: 0.8 });
      head.ray('reviewing', [9.5, 3.4], [0, 0, 0.1], { tilt: 0.5, strength: 1.5, day: 0.75 });
    }, (head, t) => {
      head.rotation.y = Math.sin(t * 0.27) * 0.8;
    });
  },

  // It needs your permission to go on.
  signal(kit) {
    kit.pulse('waiting', 3.4, [0, 0.12, 0]);
    // High enough for the tulips that may grow here to stay under it.
    kit.spun('wall', [[1.18, 0], [1.12, 0.52], [0.86, 0.72]], [0, 0, 0], { sides: 24 });
    kit.post('waiting', [1.17, 0.13], [0, 0.26, 0], { sides: 24, glow: 0.9 });
    kit.post('waiting', [0.7, 0.04], [0, 0.71, 0], { sides: 20, glow: 1 });
    kit.cone('waiting', [0.8, 1.9], [0, 2.36, 0], { tilt: Math.PI, sides: 20, clear: 0.72, glow: 0.9 });
    kit.moving({ at: [0, 3.3, 0], turn: FRONT, scale: 1.42 }, sign => {
      sign.group({ tilt: UP * 0.6 }, () => shield(sign));
    }, (sign, t) => {
      sign.position.y = Math.sin(t * 1.4) * 0.14;
      sign.rotation.y = Math.sin(t * 0.6) * 0.34;
    });
    kit.light('waiting', 9, [0, 2.4, 0], { strength: 1, day: 0.34 });
    kit.light('waiting', 1, [0, 3.3, -0.4], { strength: 0.42, halo: 5, day: 0.8 });
  },

  // Everything is fine, and there is a button that says so.
  bunting(kit) {
    kit.group({ at: [1.95, 0.05, 1.95], turn: FRONT }, () => {
      kit.spun('wall', [[0.7, 0], [0.62, 0.14], [0.2, 0.3], [0.12, 0.9]], [0, 0, 0], { sides: 20 });
      kit.group({ at: [0, 1.72, 0], tilt: UP * 0.7 }, () => seal(kit, 'ready', 0.92, TICK));
      kit.light('ready', 3.8, [0, 1.7, 0.6], { strength: 0.6, day: 0.14 });
      kit.light('ready', 1, [0, 1.7, -0.6], { strength: 0.5, halo: 3, day: 0.4 });
    });
    const poles = [[-2.3, 2.3], [0.5, 3.3], [3.3, 0.5], [2.4, -2.2]];
    poles.forEach(([x, z], i) => {
      kit.bar('wall', [x, 0, z], [x, 2.4, z], 0.12, { sides: 8 });
      kit.ball('ready', 0.21, [x, 2.5, z], { smooth: true, glow: 1 });
      kit.light('ready', 2.4, [x, 2.4, z], { strength: 0.42, halo: 0.9, day: 0.1 });
      const next = poles[i + 1];
      if (!next || i === 1) return;
      const hang = share => [x + (next[0] - x) * share, 2.36 - Math.sin(share * Math.PI) * 0.6, z + (next[1] - z) * share];
      strand(kit, 'rim', 9, hang, 0.045);
      for (let k = 1; k < 9; k++) kit.ball(k % 2 ? 'ready' : 'gloss', k % 2 ? 0.15 : 0.11, hang(k / 9), { detail: 0, smooth: true, glow: k % 2 ? 0.9 : 0.5 });
    });
  },

  // A flag with four panes.
  flag(kit) {
    kit.group({ at: [2.05, 0.05, 2.05], turn: FRONT }, () => {
      kit.spun('wall', [[0.56, 0], [0.5, 0.16], [0.14, 0.3]], [0, 0, 0], { sides: 18 });
      kit.post('wall', [0.08, 5.1, 0.05], [0, 0.2, 0], { sides: 8 });
      kit.ball('gold', 0.16, [0, 5.38, 0], { smooth: true });
      for (const [column, row, glow] of [[0, 0, 0.5], [1, 0, 0.3], [0, 1, 0.9], [1, 1, 0.65]]) {
        kit.flag('done', [1.04, 0.76], [0.08 + column * 1.11, 3.5 + row * 0.83 + column * 0.07, 0], { glow });
      }
      kit.light('done', 3.4, [0.8, 2, 0.4], { strength: 0.6, halo: 1.4, day: 0 });
    });
  },

  // It has stopped responding.
  ruin(kit, { level, state }) {
    const size = 0.86 + level * 0.05;
    kit.shade([5, 4.8], [0.1, 0.09, 0.1], 0.44);
    kit.box('stone', [3, 0.12, 2.7], [0, 0.06, 0], { round: 0.05, shade: 0.9 });
    // What is left of the ground floor.
    for (const [x, z, wide, tall, deep] of [[-1.1, -1, 0.3, 1.7, 0.8], [-0.2, -1.1, 1.3, 1.1, 0.3], [0.9, -1, 0.7, 0.6, 0.3], [-1.2, 0.1, 0.24, 0.8, 0.9]]) kit.box('roof', [wide, tall * size, deep], [x, 0.16, z], { shade: 0.86 }).box('wall', [wide + 0.08, 0.08, deep + 0.08], [x, 0.16 + tall * size, z], { shade: 0.92 });
    kit.group({ at: [-0.16, 0.1, 0.1], turn: FRONT + 0.22, lean: 0.34, tilt: -0.24, scale: size }, () => {
      kit.box('roof', [2.5, 2.2, 0.4], [0, 0, 0], { round: 0.1, shade: 0.9 });
      kit.box('sheen', [2.3, 0.12, 0.03], [0, 1.98, 0.2]);
      kit.box('close', [0.36, 0.2, 0.05], [0.92, 1.91, 0.2], { round: 0.04 });
      kit.box('crash', [2.26, 1.72, 0.04], [0, 0.12, 0.2]);
      for (const [y, long] of [[1.44, 0.9], [1.12, 1.7], [0.92, 1.5], [0.72, 1.62]]) kit.box('page', [long, 0.1, 0.03], [long / 2 - 0.96, y, 0.235]);
      // A crack from one corner to the other.
      strand(kit, 'brow', 5, share => [-0.9 + share * 1.9, 0.2 + share * 1.5 + (Math.round(share * 5) % 2) * 0.24, 0.26], 0.05);
    });
    // The rest lies around in shards.
    for (const [x, z, tall, lean, turn] of [[1.3, 0.7, 1.15, -0.3, 0.7], [1.75, -0.5, 0.86, -0.5, 1.2], [-1.5, 1.2, 1, 0.42, 0.4], [0.5, 1.7, 0.7, -0.2, 0.9], [-0.5, 1.75, 0.5, 0.3, 0.5]]) {
      kit.group({ at: [x, 0.08, z], turn, lean, scale: size }, () => face(kit, 'pane', [[-0.3, 0], [0.32, 0], [0.12, tall], [-0.12, tall * 0.62]], 0.07, [0, 0, 0], { shade: 0.92 }));
    }
    for (let i = 0; i < 7; i++) kit.box(i % 2 ? 'sheen' : 'roof', [kit.random(0.16, 0.34), 0.07 + i * 0.004, kit.random(0.14, 0.26)], [kit.random(-1.6, 1.9), 0.09, kit.random(0.9, 2)], { turn: i * 1.7 });
    if (state !== 'failed') return;
    kit.group({ at: [1.95, 0.05, 1.95], turn: FRONT }, () => {
      kit.spun('wall', [[0.56, 0], [0.5, 0.12], [0.16, 0.24], [0.1, 0.7]], [0, 0, 0], { sides: 18 });
      kit.group({ at: [0, 1.36, 0], tilt: UP * 0.7 }, () => seal(kit, 'failed', 0.78, CROSS));
      kit.light('failed', 3.6, [0, 1.3, 0.5], { strength: 0.75, halo: 2.2, day: 0.16 });
    });
  },

  // Icons, for whoever works here. Each is a house in the colour of its owner.
  home(kit, { index, awake }) {
    kit.shade([1.7, 1.7], [0, 0.05, 0], 0.3);
    const inside = { lit: awake };
    if (index % 3 === 0) {
      kit.box('rim', [1.2, 0.07, 1], [0, 0, 0], { round: 0.03 });
      kit.group({ at: [0, 0.05, -0.04], tilt: -0.12 }, () => {
        kit.box('crew', [1.1, 1.14, 0.72], [0, 0, 0], { round: 0.13 });
        kit.box('crew', [0.88, 0.44, 0.03], [0, 0.6, 0.35], { shade: 1.28 });
        kit.box('rim', [0.46, 0.6, 0.05], [-0.18, 0.02, 0.35]);
        kit.box('glass', [0.34, 0.52, 0.06], [-0.18, 0.04, 0.36], inside);
        plate(kit, 'glass', 0.14, 0.05, [0.26, 0.5, 0.36], inside);
      });
    } else if (index % 3 === 1) {
      kit.post('rim', [0.64, 0.1], [0, 0, 0], { sides: 20 });
      kit.post('crew', [0.56, 0.4], [0, 0.08, 0], { sides: 16 });
      kit.dome('crew', [0.56, 0.6], [0, 0.48, 0], { sides: 16, detail: 5, smooth: true });
      kit.dome('crew', [0.36, 0.2], [0, 0.94, 0], { sides: 12, detail: 2, smooth: true, shade: 1.28 });
      kit.post('rim', [0.6, 0.06], [0, 0.45, 0], { sides: 16 });
      kit.box('rim', [0.48, 0.62, 0.2], [0, 0.08, 0.46]);
      kit.box('glass', [0.34, 0.52, 0.06], [0, 0.1, 0.55], inside);
    } else {
      kit.box('rim', [1.24, 0.07, 0.96], [0, 0, 0], { round: 0.03 });
      kit.group({ at: [0, 0.05, -0.26], tilt: 0.24 }, () => {
        kit.box('crew', [1.12, 0.96, 0.07], [0, 0, 0], { shade: 0.86 });
        kit.box('crew', [0.46, 0.14, 0.07], [-0.3, 0.93, 0], { shade: 0.86 });
      });
      kit.box('page', [0.94, 0.8, 0.05], [0.02, 0.12, 0.04]);
      kit.group({ at: [0, 0.05, 0.34], tilt: -0.24 }, () => {
        kit.box('crew', [1.16, 0.84, 0.07], [0, 0, 0]);
        kit.box('crew', [1.14, 0.3, 0.02], [0, 0.5, 0.04], { shade: 1.28 });
        kit.box('glass', [0.34, 0.46, 0.04], [0, 0.03, 0.03], inside);
      });
    }
    if (awake) kit.light('light', 1.7, [0.1, 0.5, 0.8], { strength: 0.55, halo: 0.5, day: 0 });
  },

  worker(kit, { role, index }) {
    if (role === 'clearer') {
      orc(kit, { shirt: 'vest', cap: 'helmet', left: [0.24, 0.44, 0.26] });
      kit.bar('wood', [0.24, 0.94, 0.12], [0.24, 0.12, 0.38], 0.05);
      kit.box('gold', [0.32, 0.17, 0.12], [0.24, 0, 0.42]);
    } else if (role === 'reviewer') {
      orc(kit, { shirt: 'reviewing', sheila: true, left: [0.26, 0.56, 0.26] });
      kit.bar('handle', [0.26, 0.5, 0.28], [0.26, 0.76, 0.32], 0.05);
      kit.ring('rim', [0.15, 0.06], [0.26, 0.9, 0.34], { tilt: TURN, sides: 12 });
      plate(kit, 'reviewing', 0.13, 0.03, [0.26, 0.9, 0.33], { glow: 0.9 });
    } else {
      orc(kit, { shirt: 'crew', sheila: index === 1, ...(index === 2 ? {} : { left: [0.18, 0.42, 0.26], right: [-0.18, 0.42, 0.26] }) });
      if (index === 0) folder(kit, 0.42, [0, 0.28, 0.32]);
      if (index === 1) kit.box('sheen', [0.44, 0.4, 0.05], [0, 0.26, 0.33]).box('close', [0.1, 0.06, 0.06], [0.14, 0.58, 0.33]);
      if (index === 2) kit.bar('metal', [0.27, 0.22, 0.1], [0.29, 0.6, 0.26], 0.06).box('metal', [0.16, 0.12, 0.07], [0.29, 0.58, 0.27]);
    }
  },

  // What nobody needs any more goes in the bin, and the bin can fly.
  wagon(kit, { cargo }) {
    kit.group({ at: [0, -0.3, 0] }, () => {
      kit.ring('aqua', [0.52, 0.16], [0, 0.02, 0], { sides: 20, glow: 0.85 });
      kit.post('tint', [0.5, 0.12], [0, 0.04, 0], { sides: 20 });
      kit.spun('sheen', [[0.6, 0], [0.86, 1.1]], [0, 0.14, 0], { sides: 4, clear: 0.16 });
      for (const [x, z] of [[0, 0.61], [0.61, 0], [0, -0.61], [-0.61, 0]]) kit.box('rim', x ? [0.12, 0.12, 1.34] : [1.34, 0.12, 0.12], [x, 1.2, z], { round: 0.03 });
      // Round and round it goes.
      circle(4, turn => kit.group({ turn }, () => kit.group({ at: [0, 0.66, 0.55], tilt: 0.16 }, () => {
        circle(3, lean => kit.group({ lean }, () => {
          kit.bar('leaf.2', [-0.17, 0.2, 0], [0.12, 0.2, 0], 0.09);
          kit.cone('leaf.2', [0.12, 0.17], [0.1, 0.2, 0], { sides: 4, lean: -TURN });
        }));
      })));
      wings(kit, [0.6, 0.86, -0.1], (half, side) => {
        half.ball('wing', [0.9, 0.06, 0.34], [side * 0.72, 0.3, 0], { detail: 2, smooth: true, lean: side * 0.4, glow: 0.3 });
        half.ball('wing', [0.56, 0.05, 0.26], [side * 0.46, -0.06, -0.4], { detail: 2, smooth: true, lean: side * -0.05, turn: side * 0.5, glow: 0.3 });
      }, (half, side, t) => {
        half.rotation.z = side * Math.sin(t * 3.4) * 0.22;
      });
      kit.group({ at: [0, 0.66, 0.24], scale: 0.9 }, () => orc(kit, { shirt: 'vest', cap: 'helmet', left: [0.3, 0.6, 0.3], right: [-0.3, 0.6, 0.3] }));
      if (cargo === 'rubble') {
        for (let i = 0; i < 13; i++) {
          const wide = kit.random(0.13, 0.21);
          kit.ball(['page', 'sheen', 'page', 'roof'][i % 4], [wide, wide * 0.84, wide], [kit.random(-0.4, 0.4), 1.12 + (i > 8 ? 0.24 : 0), kit.random(-0.46, 0.06)], { detail: 0, turn: i });
        }
      } else if (cargo === 'keepsake') {
        kit.group({ at: [0, 0.84, -0.26], scale: 0.86 }, () => kit.part('keepsake', { index: 0 }));
      }
      kit.light('light', 2.4, [0, 0.4, 0], { strength: 0.6, halo: 1.3, day: 0.1 });
    });
  },

  roamer(kit, { index }) {
    roamers[index % roamers.length](kit);
  },
};

export const agents = {
  scale: 1.2,
  backdrop: () => `url("${new URL('../aurora.webp', import.meta.url)}") center / cover no-repeat`,
  verge(kit) {
    kit.group({ at: [3.4, 0, -1.42] }, () => tree(kit, 1.15));
    cloud(kit, [-3.7, .16, 1.64], 1.35);
  },
  edge(kit) { cloud(kit, [0, -.6, 0], kit.random(.78, 1.6)); },
};

export default {
  shape: 'round',
  around: 'space',
  air: 'bubbles',
  travel: 'air',
  light: { from: [-0.2, 0.8, 0.62], sun: 1.02, sky: 1.08 },
  look: { haze: 0.5 },
  day: {
    ground: '#74bd45', meadow: '#86cd55', path: '#dcf0f9', rock: '#a9bccb', sand: '#dcf0f9', soil: '#6d8f4a',
    leaf: ['#4aa838', '#6bbd3f', '#37a05a'], trunk: '#8a6a4a', flower: ['#ff7fc0', '#ffffff', '#ffd34d'],
    water: '#f4fcff', deep: '#58b9ef', shallow: '#a9def8', foam: '#b9e8fc',
    wall: '#f6fbff', stone: '#c6d6e2', metal: '#8ea6ba', wood: '#c9914f', door: '#0f6fb8', glass: '#a8e4fb',
    roof: ['#2f98e0', '#17a8b8', '#5a7de0', '#2fae86'], accent: '#0f74c4',
    skin: ['#7fd122', '#74c41e', '#93da3c', '#66b51c'], vest: '#ff8a2b', helmet: '#ffd23f',
    crew: ['#ef4a3c', '#2f8fe6', '#ffb61e', '#8e5fd6', '#22ab7d', '#ff77b7'],
    light: '#fff0b0', smoke: '#ffffff', sun: '#fffdf4', sky: '#d8f1ff', haze: '#bfe6fa',
    // The yellow of the theme is close to the orange of a run that needs you, so a plan has a clearer one.
    planning: '#ffcf0a',
    // Of its own
    gloss: '#ffffff', pane: '#7fdcff', wing: '#4fdcff', rim: '#ffffff', aqua: '#27c4ea', lime: '#a6e23c', cloud: '#ffffff', aurora: '#4fe6a4',
    abyss: '#1470c2', tint: '#2aa2ea', sheen: '#a6e8ff', orb: '#0b6ac4', print: '#1b5fb4', crash: '#1f49b8', close: '#e2513c', koi: '#ff8a2b', handle: '#2a7fd4',
    nose: '#1f8a3c', brow: '#13263a', pupil: '#04213d', ivory: '#ffffff', hair: '#5e2a33', gold: '#ffb21c', petal: '#ff4f9e', denim: '#2a5f9e',
    folder: ['#ffd75a', '#f2a81d'], page: '#ffffff',
  },
  night: {
    ground: '#1f6152', meadow: '#26705d', path: '#40658a',
    water: '#0c4a6e', deep: '#04112a', shallow: '#0a3a5c', foam: '#d6faff',
    wall: '#86a9cf', glass: '#1a3f66', gloss: '#bfeaff', sun: '#c8ecff', sky: '#8cc8e4',
    abyss: '#04203f', tint: '#0b4a7c', sheen: '#1f7aa8', haze: '#05162f', cloud: '#35667f',
    // Two blues that can be told apart, and a yellow and an orange that are not the colour of a lamp.
    working: '#7fb2ff', planning: '#ffcf0a', waiting: '#ffa04d', skin: ['#6bb32a', '#5fa626', '#7cbd3e', '#549722'],
  },
  parts,
};
