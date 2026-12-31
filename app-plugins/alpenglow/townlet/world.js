// A little mountain railway. The station windows and the locomotive's
// headlamp face the viewer across the tracks.
import { blown, crate, dot, drawPlanLines, gabled, patch, solid } from '/js/townlet-draft.js';
import { dapple } from '/js/townlet-ground.js';

const front = Math.PI / 4;
const sideways = Math.PI / 2;
const eaveHeight = level => 1.67 + (level - 1) * .62;

// Both maps have the same express. The brass bands are short sections of
// the boiler, so they catch the light without a torus for every stripe.
function express(kit) {
  kit.box('iron', [1.94, .36, 5.35], [0, .65, 0]);
  kit.box('train', [2, .18, 5.44], [0, .94, 0]);
  kit.box('brass', [2.02, .06, 5.46], [0, 1.09, 0]);
  kit.box('train', [1.88, 1.82, 1.58], [0, 1, -1.72]);
  kit.box('brass', [2.08, .09, 1.86], [0, 2.73, -1.72]);
  kit.box('iron', [2.2, .23, 1.92], [0, 2.82, -1.72], { round: .1 });
  const boiler = { tilt: sideways, sides: 16 };
  kit.post('train', [.79, 3.21], [0, 1.8, -.94], boiler);
  for (const z of [-.68, .48, 1.88]) kit.post('brass', [.808, .08], [0, 1.8, z], boiler);
  kit.post('iron', [.73, .18], [0, 1.8, 2.27], boiler);
  kit.post('brass', [.39, .2], [0, 1.84, 2.43], boiler);
  kit.post('light', [.29, .05], [0, 1.84, 2.63], { ...boiler, glow: 1 });
  kit.light('light', 4.5, [0, 1.84, 2.72], { strength: 1.05, halo: 1.4 });
  kit.dome('brass', [.3, .33], [0, 2.53, -.13]);
  kit.post('iron', [.24, .81, .36], [0, 2.47, 1.46], { sides: 10 });
  kit.post('brass', [.39, .1], [0, 3.18, 1.46], { sides: 10 });
  kit.smoke('smoke', [0, 3.3, 1.46], { count: 6, height: 2, size: .39, speed: .22 });
  for (const side of [-1, 1]) {
    kit.box('iron', [.08, .94, 1.22], [side * .94, 1.63, -1.72]);
    for (const z of [-2, -1.44]) kit.box('light', [.08, .72, .46], [side * .98, 1.75, z], { glow: .86 });
    kit.box('brass', [.07, .08, 3.18], [side * .79, 1.86, .66]);
    kit.post('iron', [.17, .23], [side * .72, .83, 2.67], { tilt: sideways });
    for (const z of [-1.78, -.6, .6, 1.78]) {
      const wheel = { lean: -side * sideways, sides: 12 };
      kit.post('iron', [.54, .26], [side * .86, .54, z], wheel);
      kit.post('train', [.4, .08], [side * 1.12, .54, z], wheel);
      kit.post('brass', [.18, .09], [side * 1.2, .54, z], wheel);
    }
    kit.box('brass', [.09, .1, 3.63], [side * 1.29, .45, 0]);
  }
}

function track(kit, start, end, gauge) {
  const span = end - start;
  const ties = Math.ceil(span / .45);
  for (let i = 0; i < ties; i++) kit.box('wood', [gauge + .4, .14, .29], [0, -.1, start + (i + .5) * span / ties]);
  for (const x of [-gauge / 2, gauge / 2]) kit.box('brass', [.075, .08, span], [x, .04, (start + end) / 2]);
}

export const agents = {
  // Use the six railway stops at the scale of a single worker's plot.
  scale: .94, monument: 1,
  day: { water: '#148f92', shoal: '#46bca7', ripple: '#35a9a2', glint: '#a1e7ce' },
  night: { water: '#0c354c', shoal: '#15546b', ripple: '#175370', glint: '#398ca1' },
  // The water stays at the same height even where the plot shrinks.
  underlay(kit) {
    kit.group({ turn: front }, () => {
      for (const side of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const angle = kit.random(-1.3, 1.3);
          const r = kit.random(5.32, 10);
          const x = side * r * Math.cos(angle), z = r * Math.sin(angle);
          kit.box('ripple', [kit.random(.62, 1.88), .03, .12], [x, -.85, z]);
          kit.box(kit.chance(.33) ? 'glint' : 'ripple', [kit.random(.22, .83), .03, .08], [x + .24, -.85, z + .24]);
        }
      }
    });
  },
  edge(kit) {
    kit.post('shoal', [2.08, .08, 1.87], [0, -.91, 0], { sides: 8 });
    kit.post('rock', [1.86, .84, 1.39], [0, -.92, 0], { sides: 7 });
    summit(kit, -.35, -.2, 1.56, kit.random(1.8, 2.8));
    fir(kit, [.95, -.13, .46], kit.random(.51, .78));
    fir(kit, [.32, -.13, 1.17], .45);
  },
  ground(kit, { centre }) {
    kit.post('shoal', [5.18, .08, 4.94], [0, centre ? -.91 : -1.05, 0], { sides: 11 });
    kit.post('rock', [4.68, .92, 4.35], [0, -1.07, 0], { sides: 12 });
    kit.post('ground', [4.41, .21, 4.28], [0, -.21, 0], { sides: 12 });
    for (let i = 0; i < 12; i++) {
      const angle = (i + .5) * Math.PI / 6;
      const x = Math.cos(angle), z = Math.sin(angle);
      kit.ball(kit.pick(['rock', 'ridge', 'stone']), [kit.random(.48, .93), kit.random(.36, .8), .62],
        [4.34 * x, -.59, 4.34 * z], { detail: 0, turn: angle });
      if (i % 3 !== 1) continue;
      dapple(kit, 'meadow', i / 3, kit.random(.8, 1.24), [3 * x, 0, 3 * z], { sides: 7 });
    }
    kit.group({ turn: front }, () => {
      for (const side of [-1, 1]) {
        const x = side * (centre ? .68 : 2.31), z = centre ? 3.38 : 2.85;
        kit.ball('pine', [.62, .36, .45], [x, .13, z], { detail: 0 });
        for (const dx of [-.32, 0, .29]) kit.ball(dx ? 'train' : 'snow', .16, [x + dx, kit.random(.33, .54), z + .15], { detail: 0 });
        if (centre) continue;
        fir(kit, [side * 3.36, 0, -1.49], kit.random(1.06, 1.45));
        fir(kit, [side * 3.82, 0, -.45], kit.random(.6, .86));
        fir(kit, [side * 3.54, 0, .83], kit.random(.43, .68));
      }
    });
  },
  bridge(kit, { length }) {
    kit.box('iron', [2.12, .26, length], [0, -.34, length / 2]);
    track(kit, -.24, length + .24, 1.64);
    for (const z of [.74, length - .74]) {
      kit.box('rock', [2.32, .74, .49], [0, -1, z]);
      for (const x of [-1.06, 1.06]) {
        kit.box('iron', [.18, .62, .2], [x, -.27, z]);
        kit.box('light', [.16, .2, .18], [x, .35, z], { lit: true });
      }
    }
  },
  landmark(kit) {
    // Centre the line on the bridge, with the engine coming out of the pass.
    kit.group({ at: [-.48, -.04, -.48] }, () => {
      summit(kit, -2.17, -1.94, 2.56, 7.48);
      summit(kit, -.1, -3.18, 2.14, 6.96);
      summit(kit, -3.28, -.42, 1.52, 4.6);
      for (const [x, z, size] of [[-2.49, 1.22, 1.18], [-2.04, 2.35, .63], [2.28, -2.02, 1.29], [2.96, -1.26, .81], [3.15, .86, .82]]) {
        fir(kit, [x, 0, z], size);
      }
      kit.box('rock', [3.54, 2.16, 1.32], [0, 0, -2.75]);
      kit.post('rock', [1.77, 1.32], [0, 2.16, -3.41], { tilt: sideways, sides: 16 });
      kit.box('iron', [2.64, 2.16, .1], [0, 0, -2.06]);
      kit.post('iron', [1.32, .1], [0, 2.16, -2.06], { tilt: sideways, sides: 16 });
      for (const x of [-1.56, 1.56]) kit.box('stone', [.48, 2.16, .43], [x, 0, -2.04]);
      for (let i = -4; i <= 4; i++) {
        kit.group({ at: [0, 2.16, -2.04], lean: i * Math.PI / 9 }, () => {
          kit.box(i ? 'stone' : 'brass', [.49, i ? .48 : .6, .43], [0, 1.32, 0], { shade: i % 2 ? .85 : 1 });
        });
      }
      track(kit, -2, 3.61, 1.64);
      kit.group({ at: [0, .12, .81], scale: .93 }, express);
    });
  },
};

function fir(kit, at, scale) {
  const width = scale * kit.random(.78, 1.12);
  kit.group({ at, scale: [width, scale, width] }, () => {
    kit.box('beam', [.24, .65, .24]);
    const needles = kit.pick(['fir', 'fir', 'fir', 'pine', 'pine', 'brass']);
    kit.cone(needles, [.94, 1.46], [0, .42, 0], { shade: .74, sides: 5 });
    kit.cone(needles, [.79, 1.31], [0, 1.16, 0], { turn: .36, sides: 5 });
    kit.cone(needles, [.58, 1.32], [0, 1.88, 0], { shade: 1.18, sides: 5 });
    if (kit.chance(.36)) kit.cone('snow', [.4, .82], [0, 2.43, 0]);
  });
}

// Each rib runs from the foot through the broken snow line to the summit.
// Cut the three colours from the same points so there are no overlapping
// skins or gaps. Townlet takes flat position and normal attributes.
const peak = (() => {
  const summit = [.18, 1, -.1];
  const ribs = [.41, .64, .53, .72, .47, .61, .32, .67, .48, .59].map((snow, i) => {
    const a = i * Math.PI / 5;
    const radius = i % 2 ? .79 : 1;
    const foot = [Math.sin(a) * radius, 0, Math.cos(a) * radius];
    const edge = foot.map((x, j) => x * (1 - snow) + summit[j] * snow);
    return [foot, edge];
  });
  const faces = { ridge: [], snow: [], alpenglow: [] };
  ribs.forEach(([a, b], i) => {
    const [c, d] = ribs[(i + 1) % ribs.length];
    faces.ridge.push(a, c, b, b, c, d);
    (i === 2 || i === 5 || i === 8 ? faces.alpenglow : faces.snow).push(b, d, summit);
  });
  const attribute = list => ({ count: list.length, getX: i => list[i][0], getY: i => list[i][1], getZ: i => list[i][2] });
  return Object.entries(faces).map(([color, points]) => {
    const normals = [];
    for (let i = 0; i < points.length; i += 3) {
      const [a, b, c] = points.slice(i, i + 3);
      const [u, v] = [b, c].map(p => p.map((x, j) => x - a[j]));
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const normal = n.map(x => x / Math.hypot(...n));
      normals.push(normal, normal, normal);
    }
    return [color, { attributes: { position: attribute(points), normal: attribute(normals) } }];
  });
})();

function summit(kit, x, z, width, height) {
  kit.group({ at: [x, -.06, z], turn: kit.random(0, 6), scale: [width, height * kit.random(.8, 1.14), width] }, () => {
    for (const [color, geometry] of peak) kit.mesh(color, geometry);
  });
}

function ridge(kit, at, scale) {
  kit.group({ at, scale }, () => {
    summit(kit, -1.13, .22, 1.56, 2.93);
    summit(kit, .12, -.1, 2.16, 4.45);
    summit(kit, 1.25, .47, 1.36, 2.24);
  });
}

// Every stop keeps railway time, even the ones high above the tree line.
function clock(kit, [x, y, z], busy) {
  const face = { tilt: sideways, sides: 12 };
  kit.post('brass', [.53, .1], [x, y, z], face);
  kit.post('snow', [.43, .04], [x, y, z + .1], { ...face, lit: busy });
  kit.bar('iron', [x - .23, y + .15, z + .15], [x, y, z + .15], .082);
  kit.bar('iron', [x, y, z + .15], [x + .14, y + .31, z + .15], .082);
}

function entrance(kit, x, z, { busy, roof }) {
  kit.box('iron', [.84, 1.2, .13], [x, .17, z]);
  kit.window([.59, .48], [x, .72, z + .08], { lit: busy });
  kit.box(roof, [1.56, .13, .64], [x, 1.41, z + .19], { tilt: .22 });
  kit.box('brass', [1.58, .08, .1], [x, 1.35, z + .51]);
  if (busy) kit.light('light', 4.7, [x, 1.3, z + .84], { strength: .93, day: .04 });
}

// The village terminus has two full wings. At the pass the building stays
// low and the clock rises on its own, at one end of the platform.
function station(kit, lot) {
  const { plan, busy, side, level, roof, kind } = lot;
  const spire = kind === 'spire';
  const x = spire ? side * 1.43 : 0;
  const wing = spire ? Math.ceil(level / 2) : level;
  const eaves = eaveHeight(wing);
  const dial = spire ? 2.68 + (level - 1) * .48 : eaves + .32;
  const width = spire ? 2.72 : 4;
  const center = spire ? -side * .73 : 0;
  const z = spire ? .36 : .93;
  kit.group({ at: [center, 0, 0] }, () => {
    if (plan) {
      crate(kit, [width, eaves, 2.5], [0, 0, 0], { glass: 'glass' });
      return gabled(kit, [width + .52, 1.08, 3.05], [0, eaves, 0]);
    }
    kit.box('wall', [width, eaves - .18, 2.5], [0, .18, 0]);
    kit.box('beam', [width + .24, .17, 2.76], [0, eaves - .17, 0]);
    kit.gable(roof, [width + .52, 1.08, 3.05], [0, eaves, 0]);
    kit.box('brass', [width + .55, .08, .11], [0, eaves + 1.04, 0]);
    for (const edge of [-1, 1]) {
      for (const end of [-1.25, 1.25]) kit.box('beam', [.14, eaves, .15], [edge * (width / 2 - .03), 0, end]);
      kit.box('brass', [width + .54, .09, .1], [0, eaves - .03, edge * 1.49]);
    }
    const floors = Math.ceil(wing / 2);
    for (let i = 0; i < floors; i++) {
      const y = .18 + (eaves - .18) * i / floors;
      kit.box('beam', [width + .13, .13, 2.66], [0, y, 0]);
      for (const bay of spire ? [-.62, .62] : [-1.23, 1.23]) {
        kit.box('wood', [.95, .94, .13], [bay, y + .21, 1.25]);
        kit.window([.71, .69], [bay, y + .31, 1.34], { lit: busy });
        kit.box('beam', [.065, .72, .07], [bay, y + .3, 1.38]);
        if (!i) {
          kit.box('fir', [.92, .16, .24], [bay, .38, 1.42]);
          kit.box('train', [.7, .12, .18], [bay, .52, 1.46]);
        }
      }
      for (const end of [-.45, .45]) kit.box('glass', [width + .05, .69, .59], [0, y + .31, end], { lit: busy });
    }
    const chimney = -side * (width / 2 - .58);
    kit.box('train', [.43, 1.45, .46], [chimney, eaves, -.45]);
    kit.box('beam', [.55, .17, .56], [chimney, eaves + 1.4, -.45]);
  });
  if (plan) {
    crate(kit, [1.46, dial + .54, 1.47], [x, 0, z], { glass: 'glass' });
    if (spire) drawPlanLines(kit, [[x - 1, dial + .64, z + 1], [x, dial + 2.24, z], [x + 1, dial + .64, z + 1]]);
    patch(kit, [.75, 1.12], [x, 0, z + .76]);
    return dot(kit, .46, [x, dial, z + .77]);
  }
  kit.box('stone', [4.72, .19, 3.53], [0, 0, .27]);
  kit.box('wood', [1.46, dial + .54, 1.47], [x, 0, z]);
  kit.box('beam', [1.64, .14, 1.65], [x, dial + .5, z]);
  for (const edge of [-1, 1]) {
    kit.box('beam', [.11, dial + .5, .13], [x + edge * .66, 0, z + .73]);
    if (dial > 2.95) kit.window([.25, dial - 2.48], [x + edge * .19, 1.78, z + .76], { lit: busy });
  }
  if (spire) {
    kit.hip(roof, [2, 1.6, 2], [x, dial + .64, z]);
    kit.ball('brass', .16, [x, dial + 2.24, z], { detail: 0 });
    kit.box('brass', [1.69, .1, 1.7], [x, dial + .58, z]);
    kit.box('beam', [1.52, .14, 1.54], [x, dial - .7, z]);
    kit.box('glass', [.08, dial - 1.4, .48], [x + side * .73, .54, z], { lit: busy });
    kit.box('path', [4.95, .035, 1.9], [0, 0, 2]);
    for (let i = 0; i < 4; i++) kit.box('stone', [1.16, .066, .48], [x, 0, 2.26 + i * .58]);
  } else {
    kit.gable(roof, [2.35, .88, 1.98], [0, dial + .64, z - .15], { turn: sideways });
    kit.post('path', [2.16, .035], [0, 0, 1.98], { sides: 9 });
    const flowers = kit.pick(['snow', 'brass', 'train']);
    for (const bed of [-1.24, 1.24]) {
      kit.ball('pine', [.48, .33, .64], [bed, .15, 2.68], { detail: 0 });
      for (const dx of [-.22, 0, .22]) kit.ball(flowers, .14, [bed + dx, .42, 2.73 + kit.random(-.19, .19)], { detail: 0 });
    }
  }
  entrance(kit, x, z + .76, lot);
  clock(kit, [x, dial, z + .74], busy);
}

// The lodge's A-frame reaches all the way down to the snow.
function lodge(kit, lot) {
  const { plan, busy, level, roof, side } = lot;
  const rise = 3.84 + (level - 1) * .53;
  const dial = rise * .58;
  if (plan) {
    kit.group({ turn: sideways }, () => gabled(kit, [2.9, rise, 4.36], [0, .18, 0], { glass: 'glass' }));
    drawPlanLines(kit, [[-2.18, .18, 1.45], [0, rise + .18, 1.45], [2.18, .18, 1.45]]);
    patch(kit, [.82, 1.25], [0, 0, 1.48]);
    return dot(kit, .46, [0, dial, 1.48]);
  }
  kit.post('snow', [3.35, .04], [0, 0, .4], { sides: 9 });
  kit.post('snow', [1.63, .05], [side, 0, 2.56], { sides: 7 });
  kit.box('beam', [4.52, .19, 3]);
  for (let i = 0; i < 4; i++) kit.box('wood', [1.28, .1, .36], [0, 0, 1.96 + .51 * i]);
  kit.gable('wall', [2.7, rise, 4.36], [0, .18, 0], { turn: sideways });
  kit.box('snow', [.62, .18, 3.16], [0, rise + .2, 0]);
  const length = Math.hypot(rise, 2.18);
  for (const edge of [-1, 1]) {
    kit.group({ at: [0, rise + .18, 0], lean: -edge * Math.atan2(rise, 2.18) }, () => {
      kit.box(roof, [length, .2, 3.14], [edge * length / 2, 0, 0]);
      kit.box('snow', [length * .58, .12, 3.16], [edge * length * .29, .2, 0]);
      kit.box('brass', [length, .09, .1], [edge * length / 2, .05, 1.58]);
    });
    kit.box('wood', [.65, .97, .12], [edge * .96, .42, 1.36]);
    kit.window([.49, .72], [edge * .96, .55, 1.44], { lit: busy });
    kit.box('beam', [.09, .76, .09], [edge * .96, .52, 1.48]);
  }
  kit.box('beam', [2.54, .13, .17], [0, 1.59, 1.36]);
  kit.box('wood', [.24, rise - 1.6, .14], [0, 1.68, 1.36]);
  kit.box('train', [.46, 2.36, .52], [side * 1.08, rise * .48, -.57]);
  kit.box('iron', [.61, .2, .67], [side * 1.08, rise * .48 + 2.36, -.57]);
  entrance(kit, 0, 1.45, lot);
  clock(kit, [0, dial, 1.44], busy);
}

// A short goods office shares its lot with a millrace or a watering siding.
function freight(kit, lot) {
  const { plan, busy, level, roof, side, kind } = lot;
  const mill = kind === 'mill';
  const x = -side * 1.13;
  const eaves = 1.72 + (level - 1) * (mill ? .46 : .18);
  const dial = eaves + .38;
  kit.group({ at: [x, 0, 0] }, () => {
    if (plan) {
      crate(kit, [2.36, eaves, 2.38], [0, 0, 0], { glass: 'glass' });
      kit.group({ turn: sideways }, () => gabled(kit, [3, 1.43, 2.8], [0, eaves, 0]));
      patch(kit, [.82, 1.25], [0, 0, 1.22]);
      return dot(kit, .46, [0, dial, 1.55]);
    }
    kit.box('stone', [2.68, .2, 3.05], [0, 0, .22]);
    kit.box(mill ? 'wall' : 'wood', [2.36, eaves - .18, 2.38], [0, .18, 0]);
    kit.box('beam', [2.55, .15, 2.54], [0, eaves - .15, 0]);
    kit.gable(roof, [3, 1.43, 2.8], [0, eaves, 0], { turn: sideways });
    kit.box('brass', [.12, .11, 3.06], [0, eaves + 1.36, 0]);
    for (const edge of [-1, 1]) {
      kit.box('beam', [.14, eaves, .15], [edge * 1.15, 0, 1.18]);
      kit.window([.37, .8], [edge * .8, .52, 1.22], { lit: busy });
      kit.box('glass', [2.4, .74, .62], [0, .54, edge * .51], { lit: busy });
    }
    if (eaves > 2.5) {
      kit.window([1.8, .55], [0, eaves - .88, 1.21], { lit: busy });
      for (const bar of [-.46, 0, .46]) kit.box('beam', [.1, .62, .11], [bar, eaves - .92, 1.23]);
    }
    entrance(kit, 0, 1.24, lot);
    clock(kit, [0, dial, 1.5], busy);
  });
  if (mill) {
    const axle = [side * 1.36, 1.15, 1.08];
    if (plan) {
      kit.ring('planning', [1.13, .13], axle, { tilt: sideways, sides: 10, glow: .95 });
      return dot(kit, .22, axle);
    }
    kit.post('shallow', [2.04, .036], [side * 1.21, 0, 1.74], { sides: 9 });
    kit.post('water', [1.66, .043], [side * 1.28, 0, 1.81], { sides: 8 });
    for (const [dx, z] of [[-.42, 2.9], [.53, 2.23], [-.67, 1.83]]) kit.box('foam', [.58, .016, .08], [side * 1.28 + dx, .043, z]);
    kit.box('stone', [2.13, 1.16, 1.35], [side * 1.23, 0, -.24]);
    kit.box('beam', [2.27, .26, 1.44], [side * 1.23, 1.16, -.24]);
    kit.box('shallow', [1.72, .06, 1.3], [side * 1.23, 1.42, -.24]);
    kit.box('shallow', [1.72, 1.44, .12], [side * 1.23, .04, .51]);
    kit.group({ at: axle }, () => {
      kit.ring('beam', [1.03, .19], [0, 0, 0], { tilt: sideways, sides: 10 });
      for (let i = 0; i < 10; i++) kit.group({ lean: i * Math.PI / 5 }, () => {
        kit.box('wood', [.12, 1.07, .18]);
        kit.box('brass', [.42, .15, .61], [0, 1, -.1]);
      });
      kit.post('iron', [.31, 1.13], [0, 0, -.86], { tilt: sideways });
      kit.post('brass', [.19, .13], [0, 0, .27], { tilt: sideways });
    });
  } else {
    const base = 1.64 + (level - 1) * .4;
    kit.group({ at: [side * 1.5, 0, -.18] }, () => {
      if (plan) {
        crate(kit, [1.44, base, 1.44]);
        return blown(kit, [[1.04, base], [1.04, base + 1.55], [.01, base + 2.29]], [0, 1], { sides: 10, glass: 'glass' });
      }
      for (const edge of [-1, 1]) {
        for (const z of [-.72, .72]) kit.box('beam', [.22, base, .22], [edge * .72, 0, z]);
        kit.bar('wood', [edge * .72, .28, .72], [-edge * .72, base, .72], .16);
      }
      kit.post('iron', [1.16, .18], [0, base - .16, 0], { sides: 10 });
      kit.post('train', [1.04, 1.55], [0, base, 0], { sides: 10 });
      for (const y of [.16, .76, 1.34]) kit.post('brass', [1.06, .11], [0, base + y, 0], { sides: 10 });
      kit.cone('iron', [1.26, .74], [0, base + 1.55, 0], { sides: 10 });
      kit.post('brass', [.13, 1.64], [0, base + .37, 0], { tilt: sideways });
      kit.post('iron', [.16, .57], [0, base - .07, 1.61]);
    });
    if (plan) return;
    kit.box('stone', [4.65, .036, 1.46], [0, 0, 2.29]);
    for (let i = -4; i <= 4; i++) kit.box('wood', [.24, .06, 1.21], [i * .51, .036, 2.29]);
    for (const z of [1.91, 2.67]) kit.box('iron', [4.57, .08, .09], [0, .096, z]);
    for (const end of [-2.14, 2.14]) kit.box('beam', [.15, .29, 1.08], [end, .08, 2.29]);
  }
}

function observatory(kit, lot) {
  const { level, busy, plan, side } = lot;
  const rim = 2.35 + (level - 1) * .44;
  const turn = side * 1.33;
  if (plan) {
    blown(kit, [[1.7, .2], [1.7, rim], [1.2, rim + 1.13], [.01, rim + 1.56]], [0, 1], { sides: 10, glass: 'glass' });
    drawPlanLines(kit, [[0, rim, 0], [Math.sin(turn) * 2.5, rim + 2, Math.cos(turn) * 2.5]]);
    return patch(kit, [.8, 1.2], [0, 0, 1.82]);
  }
  kit.post('rock', [2.74, .2, 2.38], [0, 0, 0], { sides: 8 });
  kit.post('stone', [2.26, .14], [0, .2, 0], { sides: 8 });
  for (let i = 0; i < 3; i++) kit.box('stone', [1.68 + i * .22, .32 - i * .1, .46], [0, 0, 2.31 + i * .42]);
  kit.post('wall', [1.63, rim - .84], [0, 0, 0], { sides: 10 });
  kit.post('wood', [1.79, .17], [0, rim - .9, 0], { sides: 10 });
  kit.post('glass', [1.68, .64], [0, rim - .73, 0], { sides: 10, lit: busy });
  for (let i = -3; i <= 3; i++) {
    const a = i * Math.PI / 5;
    kit.box('beam', [.16, rim - .15, .16], [1.64 * Math.sin(a), .1, 1.64 * Math.cos(a)], { turn: a });
  }
  for (const a of [-.3 * Math.PI, .3 * Math.PI]) {
    kit.window([.52, rim - 1.82], [1.57 * Math.sin(a), .61, 1.57 * Math.cos(a)], { turn: a, lit: busy });
  }
  kit.post('brass', [1.87, .18], [0, rim - .12, 0], { sides: 12 });
  kit.dome('roof.2', [1.76, 1.56], [0, rim, 0], { sides: 12 });
  kit.group({ at: [0, rim, 0], turn }, () => {
    kit.group({ scale: [.34, 1, 1] }, () => kit.dome('iron', [1.81, 1.62]));
    kit.group({ tilt: .88 }, () => {
      kit.post('brass', [.26, 1.66, .39], [0, 1.37, 0], { sides: 10 });
      kit.post('iron', [.35, .11], [0, 2.1, 0], { sides: 10 });
      kit.post('iron', [.47, .26], [0, 2.98, 0], { sides: 10 });
      kit.post('shallow', [.35, .04], [0, 3.24, 0], { sides: 10 });
    });
  });
  kit.box('wood', [1.38, 2.36, .8], [0, .22, 1.54]);
  kit.hip('iron', [1.62, .54, 1.19], [0, 2.58, 1.54]);
  entrance(kit, 0, 1.97, lot);
  clock(kit, [0, 2, 1.95], busy);
}

export default color => ({
  air: { day: 'petals', night: 'fireflies' },
  light: { from: [-.64, .78, .48], sun: 1.1, sky: 1.08 },
  day: {
    fir: '#276052',
    ground: '#92b77a', meadow: '#aed18a', path: '#e6d6b5', stone: '#c3b69c', rock: '#778993', ridge: '#6c8096',
    water: '#218f99', shallow: '#65ccc1', deep: '#176581', foam: '#f5ffeb', haze: '#f5cfb5', sun: '#ffdfb2', sky: '#ceeaff',
    pine: '#408e6e', snow: '#fffbe9', alpenglow: '#ffcca3', wall: '#fff2ce', beam: '#613326', wood: '#ac6740',
    train: '#cf3021', brass: '#edaa43', iron: '#1b3443', glass: '#235166', light: '#ffda85',
    roof: ['#cf3829', '#125354', '#34917c', '#98591c'],
    accent: color('--alpenglow-red'),
  },
  night: {
    brass: '#fcbd55', iron: '#20293a', fir: '#235449',
    ground: '#385962', meadow: '#486d70', path: '#727887', stone: '#676682', rock: '#314763', ridge: '#45638a',
    water: '#0d455c', shallow: '#1f6c79', deep: '#0b233e', foam: '#7ec7d1', haze: '#14274d', sky: '#94b9ff',
    pine: '#327473', snow: '#b4d6ef', alpenglow: '#e7def7', wall: '#c4ac9e', beam: '#513332', wood: '#805046',
    train: '#bb3029', roof: ['#ac3933', '#236569', '#338178', '#965339'], light: '#ffc464', smoke: '#a8bddb',
  },
  parts: {
    ground(kit, { wild }) {
      kit.tile('stone', .42, -1.14, { grow: .28 });
      kit.tile('rock', .64, -.82, { grow: .08 });
      const frost = wild && kit.chance(.22);
      const turf = frost ? 'rock' : kit.pick(['meadow', 'ground', 'ground']);
      kit.tile(turf, .29, -.29, { grow: .15, round: .1, shade: kit.random(.86, 1) });
      const fleck = frost ? 'snow' : turf === 'meadow' ? 'ground' : 'meadow';
      const start = kit.random(0, 6);
      for (let i = 0; i < 4; i++) {
        const a = start + i * sideways + kit.random(-.4, .4);
        const width = kit.random(.8, frost ? 2.7 : 1.86);
        const r = 4.66 - width;
        dapple(kit, fleck, i, width, [Math.cos(a) * r, 0, Math.sin(a) * r], { sides: 6, shade: kit.random(.84, 1) });
      }
    },
    wild(kit, { room }) {
      if (room > 1.6) {
        if (kit.chance(.39)) return ridge(kit, [0, 0, 0], kit.random(.78, 1.12));
        if (kit.chance(.42)) {
          kit.post('snow', [2.34, .06], [0, 0, 0], { sides: 7 });
          summit(kit, -.62, -.2, 1.68, 5.48);
          summit(kit, .84, .39, 1.36, 2.42);
          return;
        }
        kit.post('stone', [1.95, .07], [0, 0, 0], { sides: 9 });
        kit.post('shallow', [1.79, .04], [0, .04, 0], { sides: 9 });
        kit.post('water', [1.32, .03], [-.12, .06, .15], { sides: 8 });
        kit.box('foam', [.62, .012, .07], [-.43, .09, .47]);
        kit.box('foam', [.35, .012, .07], [.07, .09, .68]);
        fir(kit, [1.52, 0, .95], .78);
        fir(kit, [1.1, 0, 1.47], .53);
      } else if (kit.chance(.62)) {
        fir(kit, [0, 0, 0], room * kit.random(.6, 1.32));
        if (kit.chance(.43)) fir(kit, [.66, 0, .48], room * .54);
      } else {
        const shrub = kit.chance(.6);
        kit.ball(shrub ? 'pine' : 'rock', [.55, kit.random(.24, .58), .45], [0, .1, 0], { detail: 0 });
        kit.ball(shrub ? 'fir' : 'stone', [.36, .28, .31], [.43, .08, -.17], { detail: 0 });
        if (shrub) {
          const flowers = kit.pick(['snow', 'train', 'brass']);
          for (const x of [-.31, -.07, .16]) kit.ball(flowers, .11, [x, kit.random(.24, .36), .31], { detail: 0 });
        }
      }
    },
    bridge(kit, { length }) {
      kit.box('rock', [1.6, .3, length + .25], [0, -.39, length / 2]);
      track(kit, -.7, length + .7, .96);
      for (const z of [0, length]) {
        kit.box('stone', [1.68, .86, .62], [0, -1, z]);
        for (const x of [-.77, .77]) {
          kit.box('iron', [.2, .51, .2], [x, -.14, z]);
          kit.box('light', [.18, .16, .18], [x, .37, z], { lit: true });
        }
      }
    },
    // Townlet seeds the hall with the run ID and the ground with a grid
    // coordinate. Choose the whole lot here, before branching for the plan.
    hall(kit, { level, busy, state }) {
      const family = kit.pick([['chalet', 'lodge'], ['spire', 'tank'], ['mill', 'dome']]);
      const kind = kit.pick(family);
      const side = kit.pick([-1, 1]);
      const roof = kit.pick(['roof.0', 'roof.0', 'roof.1', 'roof.2']);
      const draw = { chalet: station, lodge, spire: station, tank: freight, mill: freight, dome: observatory }[kind];
      const lot = { level, busy, kind, side, roof, plan: state === 'planning' || state === 'queued' };
      kit.group({ turn: front - side * kit.random(.14, .38) }, () => {
        if (lot.plan) return solid(kit, () => draw(kit, lot));
        kit.shade([5.8, 4.9], [0, .056, .22], .46);
        draw(kit, lot);
      });
    },
    home(kit, { awake }) {
      const loft = kit.chance(.46);
      kit.box(loft ? 'wood' : 'beam', [1, .67, .89]);
      if (loft) {
        kit.gable('crew', [1.14, .76, 1.24], [0, .67, 0], { turn: sideways });
        kit.box('iron', [.18, .58, .21], [-.32, .96, -.12]);
      } else kit.gable('crew', [1.26, .54, 1.15], [0, .67, 0]);
      kit.window([.62, .38], [0, .16, .46], { lit: awake });
      kit.box('wood', [.07, .49, .08], [0, .12, .5]);
      if (awake) kit.light('light', 1.9, [0, .56, .69], { strength: .72, day: 0 });
    },
    // Keep the car behind the steepest roofs and the sleepers out of the
    // millpond. Only the car travels, in one moving batch per site.
    works(kit, { level, state }) {
      const cable = eaveHeight(level) + 3.1;
      const back = -2.42;
      const slope = .19;
      const color = state === 'working' ? 'working' : 'ready';
      kit.group({ turn: front }, () => {
        for (const x of [-2.94, 2.94]) {
          const top = cable + x * slope;
          kit.box('stone', [.54, .44, .54], [x, 0, back]);
          kit.box('iron', [.21, top, .27], [x, 0, back]);
          kit.box('brass', [.63, .14, .6], [x, top - .12, back]);
          kit.box(color, [.4, .33, .4], [x, top, back], { glow: .78 });
          for (let i = 0; i < 3; i++) kit.box('wood', [.54, .15, 1.24], [x, .16 * i, -.42], { shade: 1 + .14 * i });
        }
        kit.bar('iron', [-2.94, cable - 2.94 * slope, back], [2.94, cable + 2.94 * slope, back], .075);
        kit.moving({ at: [0, cable, back] }, car => {
          car.box('iron', [.1, .54, .11], [0, -.49, 0]);
          car.box('iron', [.51, .16, .2], [0, -.08, 0], { lean: Math.atan(slope) });
          car.box('train', [1.32, .84, .9], [0, -1.34, 0]);
          car.box('brass', [1.34, .08, .92], [0, -1.05, 0]);
          for (const x of [-.31, .31]) car.window([.49, .39], [x, -.94, .46]);
          car.box(color, [1.46, .15, 1], [0, -.55, 0], { glow: .54 });
        }, (car, time) => {
          const x = Math.sin(time * .37) * 2.13;
          car.position.set(x, x * slope, 0);
        });
      });
    },
    tower(kit) {
      kit.group({ turn: front - .22 }, () => {
        kit.box('stone', [1.23, .41, 1.23]);
        kit.box('beam', [.9, 2.33, .9], [0, .41, 0]);
        for (const y of [.7, 1.33, 1.96]) kit.box('reviewing', [.52, .39, .14], [0, y, .46], { glow: .85 });
        kit.box('brass', [1.61, .19, 1.61], [0, 2.7, 0]);
        kit.box('reviewing', [1.29, .82, 1.29], [0, 2.88, 0], { glow: .98 });
        for (const x of [-.64, 0, .64]) kit.box('iron', [.09, .84, 1.36], [x, 2.88, 0]);
        kit.hip('iron', [1.81, .76, 1.81], [0, 3.72, 0]);
        kit.light('reviewing', 3.6, [0, 3.25, .6], { strength: .84, halo: 1.8 });
        kit.moving({ at: [0, 3.29, .68] }, lamp => {
          lamp.ray('reviewing', [8, 3.3], [0, 0, 0], { tilt: .51, strength: 1.45, day: .75 });
        }, (lamp, time) => { lamp.rotation.y = .44 + .94 * Math.sin(time * .42); });
      });
    },
    signal(kit) {
      kit.pulse('waiting', 3.35, [0, .12, 0]);
      kit.group({ turn: front }, () => {
        kit.post('stone', [.74, .43, .62]);
        kit.box('iron', [.3, 3.73, .35]);
        for (const y of [.6, 1.29, 1.98]) kit.box('waiting', [.34, .35, .38], [0, y, 0], { glow: .72 });
        kit.group({ at: [0, 3.3, 0], lean: .47 }, () => {
          kit.box('waiting', [2.33, .56, .2], [-.99, -.28, 0], { glow: .9 });
          kit.box('snow', [.36, .58, .22], [-1.68, -.29, 0]);
        });
        kit.post('iron', [.72, .41], [0, 3.3, -.16], { tilt: sideways, sides: 12 });
        kit.post('waiting', [.54, .11], [0, 3.3, .25], { tilt: sideways, sides: 12, glow: 1 });
        kit.light('waiting', 6, [0, 3.3, .48], { halo: 2.5, strength: 1.2, day: .55 });
      });
    },
    bunting(kit) {
      kit.group({ turn: front, at: [2, 0, 2] }, () => {
        for (const x of [-2.52, 2.52]) {
          kit.box('iron', [.12, 2.16, .12], [x, 0, 0]);
          kit.ball('ready', .2, [x, 2.23, 0], { glow: .9, detail: 0 });
          kit.light('ready', 3.4, [x, 2, 0], { strength: .75, halo: 1.02 });
        }
        let last = [-2.52, 2.1, 0];
        for (let i = 1; i <= 10; i++) {
          const at = [(i - 5) * .504, 2.1 - .47 * Math.sin(i * Math.PI / 10), 0];
          kit.bar('brass', last, at, .054);
          if (i < 10) kit.cone(i % 2 ? 'ready' : 'snow', [.23, .53], at, { sides: 4, tilt: Math.PI, glow: .7 });
          last = at;
        }
      });
    },
    ruin(kit, { state }) {
      kit.group({ turn: front }, () => {
        kit.box('stone', [4.5, .17, 3.5]);
        kit.box('wall', [3.96, 1.08, .26], [0, .17, -1.21]);
        kit.box('beam', [.23, 2.15, .23], [-1.78, .17, -1.14]);
        kit.bar('beam', [-1.78, 2.2, -1.14], [.68, .19, .97], .24);
        kit.gable('roof.1', [2.28, .68, 1.8], [.75, .34, -.36], { lean: -.24, turn: .52 });
        for (let i = 0; i < 9; i++) {
          kit.box(i % 2 ? 'wood' : 'rock', [.52, .35, .46], [kit.random(-1.64, 1.64), .13, kit.random(.26, 1.4)], { turn: kit.random(0, 3), tilt: .22 });
        }
        if (state !== 'failed') return;
        // A closed crossing, distinct from a site the crew is clearing.
        for (const x of [-1.58, 1.58]) {
          kit.box('iron', [.22, 1.47, .22], [x, 0, 2.1]);
          kit.ball('failed', .26, [x, 1.55, 2.1], { glow: 1, detail: 0 });
          kit.light('failed', 3.4, [x, 1.55, 2.26], { strength: .98, halo: 1.48, day: .35 });
        }
        kit.box('failed', [3.75, .45, .18], [0, .78, 2.3], { glow: .78 });
        for (const x of [-1.2, -.4, .4, 1.2]) kit.box('snow', [.34, .46, .2], [x, .775, 2.3]);
      });
    },
    landmark(kit) {
      kit.group({ turn: front }, () => {
        ridge(kit, [0, 0, -2.73], 1.05);
        fir(kit, [-2.1, 0, -2.4], 1.02);
        fir(kit, [2.25, 0, -1.95], .86);
      });
      kit.post('path', [3.94, .06], [0, 0, 0], { sides: 32 });
      for (let i = 0; i < 40; i++) {
        const turn = i * Math.PI / 20;
        kit.box('wood', [.18, .06, .67], [Math.sin(turn) * 3.65, .016, Math.cos(turn) * 3.65], { turn });
      }
      for (const radius of [3.46, 3.84]) kit.ring('iron', [radius, .08], [0, .08, 0], { sides: 40 });
      kit.group({ turn: front + 1.1 }, () => {
        for (let i = -5; i <= 5; i++) kit.box('wood', [2.62, .1, .27], [0, .06, i * .56]);
        for (const x of [-.98, .98]) kit.box('brass', [.12, .1, 6.2], [x, .16, 0]);
        kit.group({ at: [0, .26, 0], scale: 1.04 }, express);
      });
      kit.light('light', 5.5, [-1, 1, 1], { strength: .88, day: 0 });
    },
    // Townlet adds keepsakes on alternate sides of the centre at 27° intervals.
    // Turn every new coach tangent to the circular line around the engine.
    keepsake(kit, { index = 0 }) {
      const turn = (index % 2 ? 1 : -1) * Math.ceil(index / 2) * 27 * Math.PI / 180;
      kit.group({ turn }, () => {
        for (const x of [-.32, .32]) kit.post('iron', [.13, .57], [x, .18, -.28], { tilt: sideways, sides: 8 });
        kit.box('train', [1, .48, .5], [0, .2, 0]);
        kit.box('brass', [1.01, .04, .52], [0, .35, 0]);
        for (const x of [-.3, 0, .3]) kit.window([.2, .2], [x, .42, .24]);
        kit.box('iron', [1.06, .14, .56], [0, .67, 0], { round: .06 });
      });
    },
  },
});
