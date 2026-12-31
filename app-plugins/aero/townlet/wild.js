// What grows where nobody lives: everything is round, and looks as if somebody had polished it.
// The town turns each of these its own way, so none of them has a front.
import { butterfly, circle, drop, round, spot, strand, TAU, TURN } from './cast.js';

/** Match the twelve sides of the crown so the edge of the highlight stays smooth. */
const cap = (kit, color, [wide, tall], [x, y, z]) => kit.dome(color, [wide * 0.38, tall * 0.11], [x, y + tall * 0.91, z], { sides: 12, detail: 2, smooth: true, shade: 1.52 });

export function tree(kit, size, color = 'leaf', at = [0, 0, 0]) {
  kit.group({ at: [at[0], at[1] + 0.001, at[2]], scale: size, sway: 0.012 }, () => {
    kit.post('trunk', [0.11, 0.86, 0.07], [0, 0, 0], { sides: 5 });
    round(kit, color, [0.72, 0.74], [0, 1.34, 0]);
    cap(kit, color, [0.72, 0.74], [0, 1.34, 0]);
  });
}

function poplar(kit, size) {
  kit.group({ at: [0, 0.001, 0], scale: size, sway: 0.018 }, () => {
    kit.post('trunk', [0.08, 0.5], [0, 0, 0], { sides: 5 });
    round(kit, 'leaf.2', [0.4, 1], [0, 1.36, 0]);
    cap(kit, 'leaf.2', [0.4, 1], [0, 1.36, 0]);
  });
}

/** A bush is half a ball. */
function bush(kit, color, size, [x, , z]) {
  kit.dome(color, [size, size * 0.92], [x, 0, z], { sides: 12, detail: 3, smooth: true });
  if (size > 0.32) cap(kit, color, [size, size * 0.92], [x, 0, z]);
}

function tulips(kit, count, reach) {
  for (let i = 0; i < count; i++) {
    const [x, , z] = spot(i * 2.4, reach * Math.sqrt((i + 0.4) / count));
    const tall = kit.random(0.26, 0.44);
    kit.bar('leaf.2', [x, 0, z], [x, tall, z], 0.05);
    kit.ball(`flower.${i % 3}`, [0.12, 0.15, 0.12], [x, tall + 0.08, z], { detail: 0, smooth: true });
  }
}

const hedge = kit => {
  bush(kit, 'leaf.0', 0.44, [0, 0, 0]);
  bush(kit, 'leaf.1', 0.31, [0.48, 0, 0.14]);
  bush(kit, 'leaf.2', 0.25, [-0.3, 0, 0.38]);
};

export const small = [
  kit => tree(kit, kit.random(0.86, 1.16)),
  kit => tree(kit, kit.random(0.7, 0.95)),
  kit => tree(kit, kit.random(0.8, 1.05), 'leaf.1'),
  kit => poplar(kit, kit.random(0.85, 1.15)),
  hedge,
  kit => tulips(kit, 7, 0.5),
  kit => tulips(kit, 5, 0.42),
  // Something new.
  kit => {
    kit.group({ at: [0, 0.001, 0], sway: 0.03 }, () => {
      kit.bar('lime', [0, 0, 0], [0, 0.6, 0], 0.07, { sides: 5 });
      for (const side of [-1, 1]) kit.ball('lime', [0.38, 0.06, 0.2], [side * 0.32, 0.72, 0], { smooth: true, lean: side * 0.46 });
      kit.ball('aqua', 0.08, [0.4, 0.92, 0.03], { detail: 0, smooth: true, glow: 0.5 });
    });
  },
];

export const large = [
  // A pond. The fish have all the time in the world.
  kit => {
    kit.post('rim', [1.92, 0.07], [0, 0, 0], { sides: 26, lit: '#307eac' });
    kit.post('tint', [1.78, 0.078], [0, 0, 0], { sides: 26 });
    kit.post('aqua', [1.48, 0.084], [-0.12, 0, -0.12], { sides: 26, shade: 1.32, lit: '#11658a' });
    for (const [angle, arc] of [[1.5, 1.48], [4.1, 0.94]]) {
      strand(kit, 'sheen', 6, t => spot(angle + arc * t, 1.57, 0.09), 0.06, { glow: 0.62 });
    }
    for (const [angle, far, size] of [[0.4, 1.3, 0.28], [1.1, 1.42, 0.2], [3.5, 1.25, 0.26]]) {
      kit.post('leaf.0', [size, 0.02], spot(angle, far, 0.09), { sides: 9, shade: 1.15 });
      kit.ball('flower.0', [size * 0.4, size * 0.3, size * 0.4], spot(angle, far, 0.14), { detail: 0 });
    }
    kit.moving({ at: [0, 0.12, 0] }, water => {
      for (const [angle, far, size, color] of [[0, 0.86, 1, 'koi'], [2.2, 1.12, 0.8, 'flower.1'], [4, 0.7, 0.85, 'koi']]) {
        water.group({ at: spot(angle, far), turn: -angle, scale: size }, () => {
          water.ball(color, [0.12, 0.05, 0.3], [0, 0, 0], { smooth: true });
          water.slab('koi', [[0, -0.2], [0.13, -0.46], [-0.13, -0.46]], 0.03, [0, 0, 0]);
          water.box('koi', [0.36, 0.02, 0.1], [0, -0.01, 0.04]);
        });
      }
    }, (water, t) => {
      water.rotation.y = -t * 0.17;
    });
    for (const [angle, size] of [[2.3, 0.4], [2.7, 0.28], [5.4, 0.34]]) bush(kit, 'leaf', size, spot(angle, 1.9));
  },
  // The fountain catches its own reflection in a bead of water.
  kit => {
    kit.post('rim', [1.9, 0.18], [0, 0, 0], { sides: 24 });
    kit.post('tint', [1.72, 0.19], [0, 0, 0], { sides: 24 });
    kit.post('aqua', [1.42, 0.2], [0, 0, 0], { sides: 24, lit: '#11658a' });
    kit.spun('wall', [[0.6, 0.2], [0.24, 0.56], [0.18, 1.1], [0.95, 1.38], [0.96, 1.5]], [0, 0, 0], { sides: 16 });
    kit.post('aqua', [0.88, 0.1], [0, 1.42, 0], { sides: 16 });
    circle(6, angle => strand(kit, 'sheen', 6, t => spot(angle, 0.7 + t * 0.82, 1.52 + t - 2.32 * t * t), 0.09, { sides: 5 }));
    drop(kit, [0, 2.02, 0], 0.54);
  },
  // It turns whichever way the wind blows.
  kit => {
    kit.dome('ground', [1.6, 0.42], [0, -0.02, 0], { sides: 22, detail: 3, smooth: true });
    kit.post('rim', [0.36, 0.12], [0, 0.36, 0], { sides: 14 });
    kit.post('wall', [0.1, 3.7, 0.06], [0, 0.42, 0], { sides: 8 });
    kit.moving({ at: [0, 1.4, 0] }, rotor => {
      for (const y of [0, 2.5]) rotor.post('aqua', [0.16, 0.12], [0, y, 0], { sides: 10, lit: '#75e9ff' });
      circle(3, angle => {
        // Each blade bends out and twists on its way up.
        const blade = share => spot(angle + share * 1.3, 0.1 + Math.sin(share * Math.PI) ** 0.8 * 0.8, 0.06 + share * 2.5);
        strand(rotor, 'wall', 9, blade, 0.13, { sides: 5 });
      });
    }, (rotor, t) => {
      rotor.rotation.y = t * 0.55;
    });
    tree(kit, 0.7, 'leaf.1', [-1.5, 0, 0.7]);
    bush(kit, 'leaf.0', 0.36, [1.3, 0, 0.95]);
  },
  // A hill that you have seen before.
  kit => {
    kit.dome('meadow', [2, 0.95], [-0.1, -0.02, -0.1], { sides: 26, detail: 4, smooth: true });
    kit.dome('ground', [1.1, 0.5], [1.05, -0.02, 0.85], { sides: 18, detail: 3, smooth: true });
    tree(kit, 1.16, 'leaf.2', [-0.2, 0.84, -0.16]);
    kit.group({ at: [1.1, 0.4, 0.8] }, () => tulips(kit, 4, 0.34));
  },
  // Oranges, all year round.
  kit => {
    kit.post('rim', [1.55, 0.14], [0, 0, 0], { sides: 20 });
    kit.post('meadow', [1.4, 0.03], [0, 0.14, 0], { sides: 20 });
    for (const [x, z, size] of [[0, -0.1, 0.92], [0.74, 0.36, 0.62], [-0.6, 0.56, 0.66], [-0.5, -0.72, 0.58]]) {
      tree(kit, size, 'leaf.0', [x, 0.16, z]);
      circle(3, (angle, i) => kit.ball('koi', 0.085, [x + Math.cos(angle) * 0.64 * size, 0.16 + (1.24 + (i % 2) * 0.3) * size, z + Math.sin(angle) * 0.64 * size], { detail: 0 }), 0.6);
    }
    kit.dome('pane', [1.44, 1.72], [0, 0.14, 0], { sides: 20, detail: 4, smooth: true, clear: 0.74 });
    const rib = (angle, up) => spot(angle, Math.cos(up) * 1.46, 0.14 + Math.sin(up) * 1.74);
    circle(6, angle => strand(kit, 'wall', 4, share => rib(angle, share * TURN), 0.06));
    kit.ring('wall', [Math.cos(0.6) * 1.46, 0.07], [0, 0.14 + Math.sin(0.6) * 1.74, 0], { sides: 12 });
    kit.ball('gold', 0.12, [0, 1.92, 0], { smooth: true, lit: true });
  },
  // Where the butterflies go.
  kit => {
    kit.post('meadow', [1.7, 0.035], [0, 0, 0], { sides: 22, shade: 1.08 });
    tulips(kit, 19, 1.5);
    butterfly(kit, 'aqua', 0.5, { at: [0.2, 1.25, 0.1], turn: 0.8 }, 0.9);
    bush(kit, 'leaf.0', 0.42, [-1.55, 0, -0.9]);
  },
  // A desktop daisy, big enough for the morning dew to rest on its petals.
  kit => {
    kit.dome('ground', [1.65, 0.32], [0, 0, 0], { sides: 16, detail: 3, smooth: true });
    kit.bar('leaf.2', [0, 0.3, 0], [0, 1.6, 0], 0.18);
    const color = kit.pick(['petal', 'page']);
    circle(8, turn => kit.group({ turn }, () => {
      kit.ball(color, [0.42, 0.22, 0.88], [0, 1.62, 0.98], { tilt: -0.2, smooth: true });
    }));
    kit.dome('gold', [0.64, 0.6], [0, 1.56, 0], { sides: 16, detail: 4, smooth: true });
    drop(kit, [0.04, 2.02, 1.16], 0.23);
  },
  // A leaf, the morning after.
  kit => {
    kit.group({ at: [0, 0.34, 0], turn: 0.5, lean: 0.1 }, () => {
      const leaf = Array.from({ length: 18 }, (_, i) => {
        const angle = (i / 18) * TAU;
        return [Math.cos(angle) * 1.95, Math.sin(angle) * 0.92 * (1 - Math.cos(angle) * 0.34)];
      });
      kit.slab('lime', leaf, 0.1, [0, 0, 0], { round: 0.05 });
      kit.bar('leaf.1', [-1.8, 0.12, 0], [1.75, 0.12, 0], 0.07);
      for (const [x, side] of [[-1, 1], [-1, -1], [-0.3, 1], [-0.3, -1], [0.4, 1], [0.4, -1]]) kit.bar('leaf.1', [x, 0.11, 0], [x + 0.55, 0.11, side * 0.62], 0.04);
      kit.bar('leaf.1', [-1.8, 0.1, 0], [-2.2, -0.36, 0], 0.09);
      for (const [x, z, size] of [[0.2, 0.42, 0.36], [-0.62, -0.32, 0.24], [0.98, -0.26, 0.2], [-0.9, 0.46, 0.14]]) drop(kit, [x, 0.08 + size * 0.86, z], size);
    });
  },
];
