// What stands and drives in the streets: cars, a pickup and a bike, the
// machines of the arcade, and a telephone. All of it stands on y = 0 and
// looks at +z.
import { orcHead } from './cast.js';
import { both, plate, profile, tube, TURN } from './neon.js';

function wheel(kit, [x, y, z], radius, wide = 0.18) {
  kit.post('jet', [radius, wide], [x - wide / 2, y, z], { lean: -TURN, sides: 10 });
  kit.post('chrome', [radius * 0.52, wide + 0.04], [x - wide / 2 - 0.02, y, z], { lean: -TURN, sides: 6 });
}

/** A car like a wedge, 2.7 long and 1.2 wide, with a light of its own under it. */
export function car(kit, color, glow) {
  profile(kit, color, [[-1.3, 0.2], [1.3, 0.18], [1.35, 0.3], [0.58, 0.5], [-1.26, 0.6], [-1.35, 0.42]], 1.16);
  profile(kit, 'jet', [[-1.32, 0.16], [1.28, 0.14], [1.28, 0.26], [-1.32, 0.3]], 1.2);
  // The glass, with the roof on it.
  profile(kit, 'jet', [[-0.98, 0.56], [0.56, 0.48], [-0.08, 0.86], [-0.56, 0.88]], 0.98);
  kit.box(color, [0.86, 0.06, 0.5], [0, 0.85, -0.32]);
  for (const z of [-0.84, 0.86]) both(side => wheel(kit, [side * 0.54, 0.21, z], 0.21));
  kit.box('tail', [1.04, 0.1, 0.05], [0, 0.42, -1.33], { glow: 1 });
  both(side => {
    // Its lamps are up, and fins run along its sides, the way they were worn.
    kit.box(color, [0.28, 0.13, 0.12], [side * 0.38, 0.36, 1.02]);
    kit.box('light', [0.24, 0.1, 0.04], [side * 0.38, 0.375, 1.09], { glow: 1 });
    for (let i = 0; i < 3; i++) kit.box('jet', [0.04, 0.035, 0.62], [side * 0.59, 0.33 + i * 0.065, -0.34]);
    kit.box(color, [0.05, 0.06, 0.12], [side * 0.6, 0.58, 0.3]);
    kit.box(glow, [0.05, 0.06, 1.3], [side * 0.57, 0.11, 0], { glow: 1 });
  });
}

/** The pickup of the road crew, 3.1 long. Its bed is 0.62 high and starts behind the cab. */
export function pickup(kit) {
  profile(kit, 'truck', [[-1.56, 0.26], [1.5, 0.26], [1.54, 0.62], [1.4, 0.74], [-1.56, 0.78]], 1.2);
  profile(kit, 'glass', [[-0.02, 0.76], [0.98, 0.74], [0.56, 1.24], [0.1, 1.26]], 1.06, [0, 0, 0], { shade: 0.8 });
  kit.box('truck', [1.1, 0.07, 0.56], [0, 1.23, 0.32]);
  // The stripe that everybody had on theirs.
  both(side => {
    ['disc.1', 'disc.3', 'disc.5'].forEach((color, i) => kit.box(color, [0.03, 0.07, 3 - i * 0.12], [side * 0.605, 0.42 + i * 0.085, -0.02]));
    wheel(kit, [side * 0.56, 0.27, 0.96], 0.29, 0.22);
    wheel(kit, [side * 0.56, 0.27, -0.92], 0.29, 0.22);
    kit.box('light', [0.24, 0.16, 0.06], [side * 0.4, 0.46, 1.53], { glow: 1 });
    kit.box('tail', [0.2, 0.2, 0.05], [side * 0.48, 0.48, -1.57], { glow: 1 });
    kit.bar('chrome', [side * 0.5, 0.74, -0.16], [side * 0.5, 1.42, -0.16], 0.08);
    kit.box('truck', [0.1, 0.24, 1.4], [side * 0.55, 0.7, -0.86]);
  });
  kit.box('truck', [1.2, 0.24, 0.1], [0, 0.7, -1.52]);
  kit.box('jet', [1.02, 0.04, 1.32], [0, 0.62, -0.84]);
  kit.bar('chrome', [-0.54, 1.42, -0.16], [0.54, 1.42, -0.16], 0.08);
  for (let i = 0; i < 4; i++) kit.post('yellow', [0.11, 0.08], [i * 0.28 - 0.42, 1.52, -0.14], { tilt: TURN, sides: 8, glow: 1 });
  kit.box('chrome', [1.24, 0.12, 0.12], [0, 0.24, 1.54]);
}

/** A bike that draws a wall of light behind it. */
export function bike(kit, color) {
  for (const z of [-0.52, 0.56]) {
    kit.post('jet', [0.3, 0.2], [-0.1, 0.3, z], { lean: -TURN, sides: 12 });
    both(side => kit.ring(color, [0.2, 0.08], [side * 0.11, 0.3, z], { lean: TURN, sides: 12, glow: 1.1 }));
  }
  profile(kit, 'white', [[-0.62, 0.42], [0.5, 0.36], [0.62, 0.62], [0.2, 0.74], [-0.72, 0.66]], 0.26);
  profile(kit, color, [[-0.5, 0.36], [0.42, 0.32], [0.46, 0.42], [-0.5, 0.46]], 0.3, [0, 0, 0], { glow: 1 });
  // Its rider lies low.
  kit.box('violet', [0.32, 0.26, 0.5], [0, 0.72, -0.18], { tilt: 0.5, round: 0.06 });
  both(side => {
    kit.bar('violet', [side * 0.16, 0.92, 0.02], [side * 0.2, 0.74, 0.42], 0.09, { sides: 5 });
    kit.bar('denim', [side * 0.16, 0.7, -0.34], [side * 0.2, 0.36, -0.1], 0.11, { sides: 5 });
  });
  kit.group({ at: [0, 1.1, 0.14], scale: 0.21 }, () => orcHead(kit, { shades: true }));
  for (let i = 0; i < 4; i++) kit.box(color, [0.05, 0.42, 0.66], [0, 0.1, -1.1 - i * 0.66], { glow: 1, clear: 0.35 + i * 0.17 });
}

// ── The arcade ───────────────────────────────────────────────────────────────────────────────────

/** A machine with a game in it, 0.92 wide and 1.75 tall. */
function cabinet(kit, on) {
  kit.box('jet', [0.86, 0.08, 0.8]);
  profile(kit, 'crew', [[-0.42, 0.06], [0.4, 0.06], [0.46, 0.66], [0.3, 0.84], [-0.42, 0.84]], 0.92);
  profile(kit, 'crew', [[-0.42, 0.82], [0.12, 0.82], [-0.08, 1.46], [-0.42, 1.46]], 0.92);
  profile(kit, 'crew', [[-0.42, 1.44], [0.2, 1.44], [0.26, 1.74], [-0.42, 1.78]], 0.92);
  // The screen, the stick and the buttons.
  kit.group({ at: [0, 0.82, 0.14], tilt: -0.3 }, () => {
    kit.box('jet', [0.78, 0.66, 0.05]);
    kit.box(on ? 'screen' : 'glass', [0.66, 0.54, 0.05], [0, 0.06, 0.02], on ? { glow: 1 } : { shade: 0.7 });
  });
  kit.box('jet', [0.8, 0.05, 0.28], [0, 0.78, 0.36], { tilt: 0.34 });
  kit.bar('metal', [-0.2, 0.8, 0.38], [-0.2, 0.96, 0.4], 0.045);
  kit.ball('tail', 0.065, [-0.2, 0.98, 0.4], { detail: 0 });
  for (let i = 0; i < 3; i++) kit.box(['yellow', 'pink', 'violet'][i], [0.08, 0.05, 0.08], [0.06 + i * 0.13, 0.81, 0.38], { glow: on ? 1 : 0 });
  kit.box(on ? 'yellow' : 'glass', [0.78, 0.2, 0.05], [0, 1.5, 0.22], { tilt: -0.2, ...(on && { glow: 1 }) });
  kit.box('jet', [0.3, 0.28, 0.03], [0, 0.2, 0.42], { shade: 1.4 });
}

/** Pinball, 0.8 wide and 1.4 long. */
function pinball(kit, on) {
  both(side => {
    kit.bar('chrome', [side * 0.34, 0, 0.6], [side * 0.34, 0.6, 0.6], 0.07);
    kit.bar('chrome', [side * 0.34, 0, -0.5], [side * 0.34, 0.7, -0.5], 0.07);
  });
  kit.group({ at: [0, 0.56, 0.06], tilt: 0.12 }, () => {
    kit.box('crew', [0.8, 0.24, 1.34]);
    kit.box(on ? 'violet' : 'glass', [0.66, 0.03, 1.16], [0, 0.23, 0.02], on ? { glow: 0.8 } : {});
    for (const [x, z, color] of [[-0.14, -0.3, 'yellow'], [0.16, -0.22, 'pink'], [0, -0.04, 'yellow']]) kit.post(color, [0.085, 0.09], [x, 0.25, z], { sides: 7, glow: on ? 1.1 : 0 });
    both(side => kit.bar('white', [side * 0.24, 0.28, 0.32], [side * 0.05, 0.28, 0.42], 0.06));
  });
  kit.box('crew', [0.88, 0.84, 0.24], [0, 0.84, -0.6]);
  kit.box(on ? 'screen' : 'glass', [0.72, 0.6, 0.04], [0, 0.98, -0.47], on ? { glow: 1 } : { shade: 0.7 });
  kit.box('jet', [0.94, 0.08, 0.3], [0, 1.68, -0.6]);
}

/** An arch this wide to each side, whose round top starts at this height. */
const arch = (half, high) => [[-half, 0], [half, 0], ...Array.from({ length: 9 }, (_, i) => [Math.cos((i / 8) * Math.PI) * half, high + Math.sin((i / 8) * Math.PI) * half])];

/** A jukebox, 0.96 wide and 1.6 tall. */
function jukebox(kit, on) {
  const shine = on ? { glow: 1.1 } : {};
  kit.box('jet', [1, 0.1, 0.66]);
  plate(kit, 'crew', arch(0.48, 1.06), 0.56, [0, 0.08, -0.3]);
  plate(kit, 'jet', arch(0.3, 0.42), 0.03, [0, 0.72, 0.26]);
  tube(kit, on ? 'yellow' : 'glass', arch(0.4, 0.96).slice(1).concat([[-0.4, 0]]).map(([x, y]) => [x, y + 0.14, 0.28]), 0.08, shine);
  kit.box(on ? 'screen' : 'glass', [0.5, 0.34, 0.04], [0, 0.76, 0.28], on ? { glow: 1 } : { shade: 0.7 });
  kit.post('jet', [0.15, 0.03], [0, 1.24, 0.3], { tilt: TURN, sides: 9, shade: 1.5 });
  kit.post('pink', [0.05, 0.03], [0, 1.24, 0.32], { tilt: TURN, sides: 6, ...shine });
  for (let i = 0; i < 4; i++) kit.box('gold', [0.5, 0.05, 0.04], [0, 0.2 + i * 0.11, 0.27]);
}

/** The home of one of the crew: a cabinet, a pinball machine or a jukebox. Its lights are on while they are at work. */
export function arcade(kit, index, on) {
  [cabinet, pinball, jukebox][index % 3](kit, on);
  if (on) kit.light('crew', 1.9, [0.2, 0.7, 0.8], { strength: 0.75, halo: 0.7, day: 0 });
}

// ── The telephone ────────────────────────────────────────────────────────────────────────────────

/** The receiver of a telephone around its middle, about two wide. */
export function receiver(kit, color, look) {
  const back = [[-0.92, 0.02, 0], [-0.62, 0.34, 0], [-0.22, 0.46, 0], [0.22, 0.46, 0], [0.62, 0.34, 0], [0.92, 0.02, 0]];
  for (let i = 1; i < back.length; i++) kit.bar(color, back[i - 1], back[i], 0.34, { sides: 7, ...look });
  both(side => {
    kit.post(color, [0.36, 0.3, 0.3], [side * 0.94, -0.3, 0], { sides: 10, ...look });
    kit.post('jet', [0.26, 0.04], [side * 0.94, -0.33, 0], { sides: 10 });
  });
}
