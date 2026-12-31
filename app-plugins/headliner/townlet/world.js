// Every run cuts a record. Patch leads connect the decks to Gary's drum riser.
import { crate, dot, drawPlanLines, solid } from '/js/townlet-draft.js';

const front = Math.PI / 4, face = { tilt: Math.PI / 2, sides: 14 };
const sides = [-1, 1];
const inks = ['raspberry', 'aqua', 'brass'];
const colours = {
  vinyl: '#21122d', groove: '#68436f', chrome: '#ede2ec', orc: '#d6ee28', inkBlack: '#130c20',
  raspberry: '#ff1971', aqua: '#0fe5eb', brass: '#ffcc17', stock: '#fff2cf', plum: '#41264e',
};

// The pressing is flat: two triangles per segment rather than a tube for each groove.
function bands(arcs) {
  const points = [];
  const point = (r, i) => [r * Math.cos(i * Math.PI / 16), r * Math.sin(i * Math.PI / 16)];
  for (const [inner, outer, start = 0, length = 32] of arcs) {
    for (let i = start; i < start + length; i++) {
      const a = point(inner, i), b = point(inner, i + 1), c = point(outer, i + 1), d = point(outer, i);
      points.push(a, b, c, a, c, d);
    }
  }
  return { attributes: {
    position: { count: points.length, getX: i => points[i][0], getY: () => 0, getZ: i => points[i][1] },
    normal: { getX: () => 0, getY: () => 1, getZ: () => 0 },
  } };
}

const grooves = bands([[2.5, 2.55], [3.5, 3.55], [4.36, 4.42]]);
const glints = bands([0, 16].flatMap(i => [[1.7, 4.8, i, 2], [2.1, 4.8, i + 2.5, 1]]));
const rim = bands([[4.81, 4.97], [2.1, 2.18]]);
const strobes = bands(Array.from({ length: 16 }, (_, i) => [4.52, 4.65, i * 2, 1]));
// Picture discs: split wax, a sunburst, the gig poster's checks, or plain black.
const split = bands([[1.98, 4.78, 0, 16]]);
const rays = bands(Array.from({ length: 8 }, (_, i) => [1.98, 4.78, i * 4, 1]));
const checks = bands(Array.from({ length: 16 }, (_, i) => [[3.38, 3.93, 2 * i, 1], [3.93, 4.48, 2 * i + 1, 1]]).flat());

function record(kit, { wild, centre }) {
  const label = centre ? 'brass' : wild ? 'paper' : kit.pick(inks);
  const shell = wild ? 'wax' : 'vinyl';
  kit.post(shell, [4.84, 1, 5.06], [0, -1, 0], { sides: 32 });
  kit.post(wild ? 'etch' : label, [5.07, .12], [0, -.35, 0], { sides: 32, glow: wild ? 0 : .52 });
  const print = centre ? null : kit.pick([split, rays, checks, null]);
  if (print) kit.mesh(wild ? 'sheen' : label, print, [0, .003, 0], {
    turn: kit.random(0, Math.PI * 2), shade: wild ? .92 : print === split ? .22 : .42,
  });
  kit.mesh(wild ? 'sheen' : 'groove', glints, [0, .006, 0], { turn: kit.random(-.7, .65) });
  kit.mesh(wild ? 'etch' : 'plum', grooves, [0, .012, 0]);
  kit.mesh(wild ? 'etch' : label, rim, [0, .018, 0], { glow: wild ? 0 : .45 });
  if (!wild && print !== checks) kit.mesh('stock', strobes, [0, .022, 0], { glow: .35 });
  kit.post(label, [2, .035], [0, 0, 0], { sides: 24, shade: wild ? 1 : .82 });
  if (wild) {
    kit.post('etch', [.47, .02], [0, .035, 0], { sides: 12 });
    kit.post('sheen', [.2, .08], [0, .055, 0], { sides: 10 });
  }
}

function bridge(kit, { length }) {
  kit.bar('vinyl', [0, 0, -.6], [0, 0, length + .6], .28);
  for (const z of [0, length]) {
    kit.post('brass', [.24, .9], [0, 0, z - .45], { ...face, sides: 8 });
    kit.post('inkBlack', [.26, .12], [0, 0, z - .06], { ...face, sides: 8 });
  }
  kit.bar('aqua', [0, .15, .45], [0, .15, length - .45], .07, { glow: .6 });
}

function bolt(kit, at, scale) {
  kit.group({ at, scale, tilt: face.tilt }, () => {
    kit.slab('brass', [[.02, -.84], [.65, -.94], [-.08, .08], [-.58, .16]], .07, [0, 0, 0], { glow: .85 });
    kit.slab('brass', [[-.25, -.04], [.45, -.14], [-.57, .97]], .08, [0, 0, 0], { glow: .85 });
  });
}

function punk(kit, { index, role, drummer } = {}) {
  const hair = role === 'clearer' ? 'brass' : index === 1 ? 'aqua' : 'raspberry';
  kit.box('vinyl', [.48, .56, .36]);
  kit.box(hair, [.5, .1, .38], [0, .16, 0]);
  kit.ball('orc', [.42, .4, .37], [0, .85, 0], { smooth: true });
  kit.ball('inkBlack', [.23, .115, .058], [0, .71, .335], { detail: 0 });
  if (drummer) {
    kit.ball('raspberry', [.108, .06, .025], [.01, .66, .382]);
    kit.box('stock', [.17, .036, .02], [0, .763, .384]);
    kit.post('brass', [.09, .06], [-.4, .84, .13], { ...face, glow: .72 });
    kit.post('inkBlack', [.06, .02], [-.4, .84, .19], face);
    kit.cone('plum', [.054, .09], [0, .827, .386], { sides: 3 });
  }
  for (const side of sides) {
    kit.cone('orc', [.17, .43], [side * .3, .86, 0], { lean: -side * 1.1 });
    if (drummer) kit.ball('stock', [.11, .093, .054], [side * .155, .944, .33]);
    kit.ball('inkBlack', .054, [side * .14 + .017, .96, .372], { detail: 0 });
    kit.bar('inkBlack', [side * .043, 1.015, .365], [side * .283, 1.09, .245], .08);
    kit.cone('stock', [.064, .2], [side * .165, .643, .37]);
  }
  for (let i = -2; i <= 2; i++) kit.cone(hair, [.17, .53 - .07 * Math.abs(i)], [i * .125, 1.12 - .04 * Math.abs(i), 0], { lean: .25 - .27 * i });
}

// A rolled surround, a recessed cone and a metal dust cap, all facing the audience.
function speaker(kit, trim, at, scale) {
  kit.group({ at, scale, tilt: face.tilt }, () => {
    kit.post(trim, [.74, .11, .7], [0, 0, 0], { sides: 16, glow: .45 });
    kit.spun('inkBlack', [[.64, .09], [.62, .23], [.5, .27], [.43, .23]], [0, 0, 0], { sides: 16 });
    kit.post('groove', [.43, .06, .21], [0, .23, 0], { sides: 12 });
    kit.dome('chrome', [.21, .11], [0, .29, 0], { sides: 10, detail: 2 });
  });
}

// Two moving banks per meter at most. When the band stops, bake the bars
// into the cabinet instead of leaving a draw call for each bank.
function meter(kit, { busy, trim }, at, width = 1) {
  kit.group({ at, scale: [width, 1, 1] }, () => {
    if (!busy) {
      for (let i = -3; i <= 3; i++) kit.box(trim, [.3, .108, .08], [i * .46, 0, 0], { glow: .12 });
      return;
    }
    for (const bank of [0, 1]) {
      kit.moving({}, bars => {
        for (let i = bank; i < 7; i += 2) bars.box(trim, [.3, .6 - .065 * Math.abs(i - 3), .08], [(i - 3) * .46, 0, 0], { glow: 1 });
      }, (bars, t) => { bars.scale.y = .66 + .34 * Math.sin(t * 8 + bank * 4); });
    }
  });
}

function rack(kit, { level, trim, busy }) {
  for (let i = 0; i < level - 1; i++) {
    const y = i * .44;
    kit.box('inkBlack', [3.74, .43, 1.74], [0, y, 0]);
    kit.box('groove', [3.68, .065, 1.78], [0, y + .34, 0]);
    kit.box(trim, [1.86, .095, .05], [-.61, y + .13, .88], { glow: busy ? .8 : 0 });
    for (const x of [.85, 1.22, 1.59]) kit.box('chrome', [.16, .16, .07], [x, y + .09, .88]);
  }
}

function stereo(kit, rig) {
  const { plan, trim, lift } = rig;
  if (plan) {
    crate(kit, [3.92, 2.85, 1.7], [0, 0, 0], { glass: 'vinyl' });
    for (const x of [-.97, .97]) {
      kit.ring('planning', [.68, .07], [x, 1.12, .89], { ...face, glow: .95 });
      dot(kit, .22, [x, 1.12, .88]);
    }
    return drawPlanLines(kit, [[-.97, 2.85, 0], [-.97, 3.4, 0], [.97, 3.4, 0], [.97, 2.85, 0]], [[-1.4, 2.3, .9], [1.4, 2.3, .9]]);
  }
  rack(kit, rig);
  kit.group({ at: [0, lift, 0] }, () => {
    kit.box(trim, [3.96, 2.82, 1.78], [0, 0, 0], { round: .19 });
    kit.box('vinyl', [3.68, 2.51, .21], [0, .15, .8], { round: .1 });
    for (const x of [-.97, .97]) {
      speaker(kit, trim, [x, 1.08, .9], 1);
      kit.box('vinyl', [.23, .48, .24], [x, 2.8, -.22]);
      kit.post('chrome', [.23, .18], [x * 1.57, 2.82, 0], { sides: 8 });
    }
    kit.box('vinyl', [2.17, .22, .24], [0, 3.27, -.22]);
    for (let i = -2; i <= 2; i++) kit.box(i === -2 ? 'raspberry' : 'stock', [.24, .12, .3], [i * .3, 2.82, .46]);
    bolt(kit, [0, 1.03, .94], .36);
    meter(kit, rig, [0, 1.96, .94]);
  });
}

// Sheila's offset guitar leans out from the growing amp stack.
const body = [[-.65, -.08], [-.97, .46], [-.83, .89], [-.47, 1.04], [.53, .94], [.9, .64], [.84, .19], [.6, -.15], [.88, -.86], [.66, -1.04], [.21, -.73], [-.25, -.68], [-.8, -.93], [-.94, -.73]];
function guitar(kit, rig) {
  const { plan, trim, side, lift } = rig;
  const x = side * .94, height = 2.66 + lift;
  if (plan) {
    crate(kit, [2.28, height, 1.58], [x, 0, -.28], { glass: 'vinyl' });
    kit.ring('planning', [.78, .08], [x, 1.08, .56], { ...face, glow: .95 });
  } else {
    kit.box('inkBlack', [2.28, height, 1.58], [x, 0, -.28], { round: .14 });
    kit.box(trim, [2.34, .2, 1.64], [x, height - .22, -.28]);
    speaker(kit, trim, [x, 1.05, .5], 1.21);
    for (const dx of [-.71, .71]) kit.post('chrome', [.16, .15], [x + dx, height, -.27], { sides: 8 });
    for (let i = 1; i < rig.level; i++) kit.box('groove', [1.9, .13, .08], [x, 2 + .44 * (i - 1), .53]);
    meter(kit, rig, [x, height - .62, .54], .59);
  }
  kit.group({ at: [-side * .83, 1.16, .89], lean: side * .39, tilt: -.15 }, () => {
    kit.slab(plan ? 'vinyl' : trim, body, .32, [0, 0, 0], { tilt: face.tilt, clear: plan ? .45 : 0 });
    if (plan) return drawPlanLines(kit, [...body, body[0]].map(([x, y]) => [x, -y, .33]),
      [[0, -.4, .37], [0, 3.35, .37]], [[-.27, 2.78, .37], [.27, 2.78, .37], [0, 3.4, .37]]);
    kit.slab('stock', [[-.52, .14], [-.35, .63], [.13, .51], [.63, -.69], [-.23, -.55]], .045, [0, 0, .32], face);
    kit.box('inkBlack', [.38, 2.59, .18], [0, .24, .33]);
    kit.slab(trim, [[-.17, -2.64], [-.43, -3.38], [-.22, -3.54], [.26, -3.02], [.19, -2.64]], .23, [0, 0, .22], face);
    for (let i = 0; i < 3; i++) kit.post('chrome', [.1, .12], [-.23 - .068 * i, 2.84 + .22 * i, .4], { ...face, sides: 6 });
    for (let i = 1; i <= 6; i++) kit.box('chrome', [.36, .04, .025], [0, .39 + .33 * i, .43]);
    for (const y of [-.48, -.13, .26]) kit.box('inkBlack', [.54, .14, .08], [0, y, .4]);
    for (const s of sides) kit.box('stock', [.035, 3.18, .02], [s * .08, -.42, .49]);
    bolt(kit, [-.46, -.31, .39], .32);
  });
}

// A flared brass bell above a low turntable. Only the pressing turns.
function gramophone(kit, rig) {
  const { plan, trim, side, lift, busy } = rig;
  const top = .94 + lift * .68;
  if (plan) {
    crate(kit, [3.9, top, 2.4], [0, 0, 0], { glass: 'vinyl' });
    kit.ring('planning', [.89, .07], [side * .62, top + .1, .13], { glow: .95 });
  } else {
    kit.box('vinyl', [3.85, top, 2.38], [0, 0, 0], { round: .14 });
    for (const y of [.08, top - .22]) kit.box(trim, [4, .19, 2.52], [0, y, 0]);
    for (const x of [-1.43, 1.43]) kit.post('brass', [.18, .12], [x, top * .5, 1.18], face);
    kit.box('brass', [1.8, .14, .06], [0, top * .5, 1.21], { glow: busy ? .85 : 0 });
    const disc = deck => {
      deck.post('inkBlack', [1, .09], [0, 0, 0], { sides: 20 });
      deck.post(trim, [.42, .04], [0, .09, 0], { sides: 12 });
      deck.group({ scale: .2 }, () => deck.mesh('chrome', glints, [0, .48, 0]));
    };
    const spindle = { at: [side * .62, top, .13], scale: .98 };
    if (busy) kit.moving(spindle, disc, (deck, t) => { deck.rotation.y = t * 2; });
    else kit.group(spindle, disc);
    kit.post('chrome', [.14, .29], [-side * .77, top, .08], { sides: 8 });
    kit.bar('chrome', [-side * .77, top + .25, .08], [side * .18, top + .18, .68], .12);
  }
  const pipe = plan ? 'planning' : 'brass';
  kit.post(pipe, [.2, 1.03], [-side * 1.22, top, -.61], { sides: 8, glow: plan ? .95 : .26 });
  kit.group({ at: [-side * 1.22, top + .93, -.61], turn: side * .86, tilt: .92 }, () => {
    if (plan) {
      kit.ring('planning', [1.36, .085], [0, 1.99, 0], { glow: .95 });
      for (const s of sides) drawPlanLines(kit, [[0, 0, 0], [s * .54, 1.44, 0], [s * 1.36, 1.99, 0]]);
      return;
    }
    kit.spun('brass', [[.2, 0], [.29, .86], [.64, 1.52], [1.42, 1.96], [1.42, 2.07], [1.27, 2.07], [.61, 1.67], [.19, .92]], [0, 0, 0], { sides: 12, shade: .65 });
    kit.ring('brass', [1.36, .17], [0, 2.06, 0], { sides: 12, turn: Math.PI / 12, glow: .69 });
    kit.post('inkBlack', [.45, .06], [0, 1.41, 0], { sides: 12 });
  });
}

// The horseshoe of neon sits above a ribbed grille that stretches with use.
const arch = Array.from({ length: 13 }, (_, i) => [Math.cos(i * Math.PI / 12), -Math.sin(i * Math.PI / 12)]);
function jukebox(kit, rig) {
  const { plan, trim, lift } = rig;
  const y = 2.2 + lift;
  if (plan) {
    drawPlanLines(kit, [[1.67, .1, .91], ...arch.map(([x, z]) => [1.67 * x, y - 1.67 * z, .91]), [-1.67, .1, .91], [1.67, .1, .91]],
      [[-1.67, y - .38, .91], [1.67, y - .38, .91]]);
    kit.ring('planning', [.82, .08], [0, y, .88], { ...face, glow: .95 });
    return;
  }
  for (const [color, r, z] of [['inkBlack', 1.76, -.88], [trim, 1.61, .68], ['stock', 1.35, .74], ['vinyl', 1.22, .81]]) {
    const outline = [[r, y], ...arch.map(([x, a]) => [r * x, r * a]), [-r, y]];
    kit.slab(color, outline, z < 0 ? 1.56 : .08, [0, y, z], { tilt: face.tilt, glow: color === trim ? .66 : 0 });
  }
  kit.post('brass', [.94, .09], [0, y, .9], { ...face, sides: 20, glow: .5 });
  kit.post('vinyl', [.45, .055], [0, y, 1], face);
  bolt(kit, [0, y, 1.06], .37);
  for (let i = -3; i <= 3; i++) kit.box('chrome', [.096, y - 1.39, .09], [.3 * i, .18, .93]);
  for (const s of sides) kit.bar(trim, [s * 1.24, y - 1.23, 1.04], [0, y - 1.88, 1.04], .14, { glow: .52 });
  kit.box(trim, [3.66, .24, 2.12], [0, 0, 0], { round: .08 });
  kit.box('inkBlack', [3.4, .86, .32], [0, y - 1.21, 1], { round: .1 });
  meter(kit, rig, [0, y - .96, 1.18], .91);
}

function keys(kit, rig) {
  const { plan, trim, side, lift } = rig;
  for (const s of sides) {
    const height = (s === side ? 3.6 : 2.44) + lift;
    kit.group({ at: [s * 1.43, 0, -.59], turn: -s * .19 }, () => {
      if (plan) return crate(kit, [1.39, height, 1.24], [0, 0, 0], { glass: 'vinyl' });
      kit.box('inkBlack', [1.39, height, 1.24], [0, 0, 0], { round: .09 });
      kit.box(trim, [1.43, .16, 1.28], [0, height - .21, 0]);
      speaker(kit, trim, [0, height - .97, .62], .8);
      if (s === side) speaker(kit, 'brass', [0, height - 2.16, .62], .68);
    });
  }
  const y = 1.12 + lift * .54;
  if (plan) {
    crate(kit, [4.22, .4, 1.42], [0, y - .4, 1.03], { glass: 'vinyl' });
    for (let i = -3; i <= 3; i++) drawPlanLines(kit, [[i * .48, y, .53], [i * .48, y, 1.67]]);
    return;
  }
  kit.box('vinyl', [3.44, y, 1.22], [0, 0, .98]);
  kit.box(trim, [4.22, .45, 1.49], [0, y - .45, 1.02], { round: .1 });
  kit.box('inkBlack', [3.65, .85, .36], [0, y, .45]);
  meter(kit, rig, [0, y + .17, .65]);
  for (let i = -5; i <= 5; i++) kit.box('stock', [.31, .14, 1.1], [i * .34, y, 1.22]);
  for (const i of [-5, -4, -2, -1, 0, 2, 3]) kit.box('inkBlack', [.19, .14, .67], [(i + .5) * .34, y + .14, 1.02]);
}

function tape(kit, rig) {
  const { plan, trim, busy, lift } = rig;
  if (plan) {
    crate(kit, [4, 2.56, 1.44], [0, 0, 0], { glass: 'vinyl' });
    for (const s of sides) {
      kit.ring('planning', [.98, .08], [s * 1.11, 2.54, .97], { ...face, glow: .95 });
      dot(kit, .22, [s * 1.11, 2.54, .98]);
    }
    return drawPlanLines(kit, [[-1.96, 2.08, .89], [-.73, .98, .89], [.73, .98, .89], [1.96, 2.08, .89]]);
  }
  rack(kit, rig);
  kit.group({ at: [0, lift, .24], tilt: -.25 }, () => {
    kit.box(trim, [4, 2.74, 1.44], [0, 0, 0], { round: .14 });
    kit.box('vinyl', [3.8, 1.66, .16], [0, .17, .72]);
    for (const s of sides) {
      kit.post('brass', [.18, .17], [s * .74, 1.06, .82], face);
      kit.bar('stock', [s * 1.92, 2.06, .94], [s * .74, .91, .94], .085);
      const reel = wheel => {
        wheel.post('vinyl', [1.04, .26], [0, 0, 0], { sides: 20 });
        wheel.post('stock', [.94, .07], [0, .26, 0], { sides: 20 });
        wheel.post(trim, [.23, .1], [0, .33, 0], { sides: 8, glow: .6 });
        for (const angle of [0, 2.094, 4.189]) wheel.post('vinyl', [.27, .04], [.57 * Math.cos(angle), .33, .57 * Math.sin(angle)], { sides: 8 });
      };
      const spindle = { at: [s * 1.11, 2.54, .74], tilt: face.tilt };
      if (busy) kit.moving(spindle, reel, (wheel, t) => { wheel.rotation.y = t * 1.8; });
      else kit.group(spindle, reel);
    }
    kit.box('stock', [1.48, .08, .08], [0, .88, .94]);
    for (let i = -3; i <= 3; i++) kit.box(i === -3 ? 'raspberry' : trim, [.32, .24, .1], [i * .44, .36, .83], { glow: busy ? .85 : 0 });
  });
}

function hall(kit, { level, busy, state }) {
  // Townlet seeds the hall from the run ID, including when it draws its plan.
  // Make every choice here, before looking at progress or who's awake.
  const stage = kit.pick([guitar, gramophone, stereo, jukebox, keys, tape]);
  const trim = kit.pick(inks), side = kit.pick(sides);
  const plan = state === 'planning', lift = plan ? 0 : (level - 1) * .44;
  kit.group({ turn: front + kit.random(-.19, .19), at: [0, plan ? .16 : .04, 0] }, () => {
    const rig = { plan, level, lift, busy, trim, side };
    if (plan) return solid(kit, () => stage(kit, rig));
    stage(kit, rig);
    if (busy) kit.light(trim, 4, [0, 1.85 + lift, 1.26], { day: .16, halo: .72, strength: .72 });
  });
}

function landmark(kit) {
  kit.post('vinyl', [4.75, .16], [0, .04, 0], { sides: 32 });
  kit.mesh('brass', strobes, [0, .21, 0], { glow: .95 });
  kit.group({ at: [0, .2, 0], turn: front }, () => {
    kit.post('plum', [3.02, .36], [0, 0, 0], { sides: 24 });
    kit.ring('raspberry', [3, .12], [0, .32, 0], { sides: 24, glow: 1 });
    // Bring Gary downstage, below the label of the run behind him.
    kit.group({ at: [0, 1.18, .83], scale: 2.58, tilt: -.3 }, () => punk(kit, { drummer: true }));
    kit.post('raspberry', [1.06, 1.32], [0, 1.42, .92], { ...face, sides: 24 });
    kit.post('vinyl', [.99, .08], [0, 1.42, 2.24], { ...face, sides: 24 });
    for (const z of [1, 2.22]) kit.ring('chrome', [1.04, .1], [0, 1.42, z], { ...face, sides: 24 });
    bolt(kit, [0, 1.42, 2.33], .82);
    for (const side of sides) {
      const x = side * 2.4, color = side < 0 ? 'raspberry' : 'aqua';
      // Backline and a pair of cross-lights, behind the cymbals.
      kit.group({ at: [side * 2.67, 0, -1.64], turn: -side * .28 }, () => {
        kit.box('inkBlack', [1.65, 3.58, 1.24], [0, 0, 0], { round: .12 });
        for (const y of [.91, 2.56]) speaker(kit, color, [0, y, .62], .91);
        kit.post('chrome', [.36, .48], [0, 3.58, 0], { sides: 8 });
        kit.post(color, [.48, .24], [0, 4.05, 0], { sides: 10, glow: 1 });
        kit.light(color, 5.4, [0, 3.98, 0], { halo: 1.7, day: .18 });
        kit.ray(color, [6.5, 2.6], [0, 4.27, 0], { tilt: -1.05, turn: side * 1.8, strength: .72, day: .22 });
      });
      kit.post('chrome', [.08, 2.5], [x, .36, .72]);
      kit.spun('brass', [[.88, 0], [.88, .08], [.2, .19], [.1, .3]], [x, 2.46, .72], { lean: side * .2, sides: 18, glow: .38 });
      kit.post('chrome', [.09, .85], [side * 1.43, .36, 1.67]);
      kit.group({ at: [side * 1.43, 1.05, 1.67], lean: -side * .18 }, () => {
        kit.post('aqua', [.59, .85], [0, 0, 0], { sides: 14 });
        for (const y of [0, .8]) kit.post('chrome', [.62, .1], [0, y, 0], { sides: 14 });
        kit.post('stock', [.54, .04], [0, .9, 0], { sides: 14 });
      });
      kit.moving({ at: [.52 * side, 2.29, .6] }, arm => {
        arm.bar('orc', [0, 0, 0], [side * .78, 0, .48], .34);
        arm.bar('vinyl', [side * .46, 0, .28], [side * .61, 0, .38], .39);
        arm.ball('orc', .26, [side * .78, 0, .48]);
        arm.bar('stock', [side * .67, -.1, .35], [side * 1.27, .7, 1.12], .11);
      }, (arm, t) => { arm.rotation.z = .67 * Math.sin(t * 7) - side * .05; });
    }
    kit.light('brass', 6, [0, 2, 2.4], { strength: .54, day: .08 });
  });
}

export const agents = {
  day: { water: '#ffe5aa' },
  night: { water: '#20102f' },
  // The paper falls on the stage floor, below the raised decks and cables.
  underlay(kit) {
    for (let i = 0; i < 38; i++) {
      const angle = kit.random(0, Math.PI * 2), r = kit.random(5.2, 10);
      kit.box(kit.pick(inks), [kit.random(.12, .39), .035, .1],
        [r * Math.cos(angle), -.86, r * Math.sin(angle)], { turn: kit.random(0, Math.PI), glow: .32 });
    }
  },
  ground(kit, info) {
    // The record sits in a flight case with strip lights along the lip.
    const trim = info.centre ? 'brass' : kit.pick(inks);
    kit.post('inkBlack', [5.18, .68], [0, -.93, 0], { sides: 8, turn: front / 2 });
    kit.post('plum', [5.2, .18], [0, -.25, 0], { sides: 8, turn: front / 2 });
    for (let i = 0; i < 8; i++) kit.group({ turn: i * front }, () => {
      kit.box(trim, [3.58, .11, .08], [0, -.28, 4.8], { glow: .84 });
      for (const x of [-1.82, 1.82]) kit.box('chrome', [.27, .54, .32], [x, -.54, 4.7]);
    });
    kit.group({ scale: .86 }, () => record(kit, info));
  },
  bridge(kit, info) {
    const { length } = info;
    kit.box('vinyl', [1.72, .43, length], [0, -.61, length / 2]);
    for (const side of sides) {
      kit.box('raspberry', [.13, .16, length], [side * .8, -.25, length / 2], { glow: .9 });
    }
    bridge(kit, info);
  },
  landmark(kit) {
    landmark(kit);
    // Fly a bank of lamps over Gary. Keep the centre open behind his crest.
    kit.group({ turn: front, at: [-2.4, 0, -2.4] }, () => {
      for (const y of [4.9, 5.75]) kit.box('vinyl', [9.6, .23, .48], [0, y, 0]);
      for (const side of sides) {
        const x = side * 4.1, trim = side < 0 ? 'raspberry' : 'aqua';
        for (const dx of [-.42, .42]) kit.box('inkBlack', [.22, 5.8, .5], [x + dx, -.18, 0]);
        for (let i = 0; i < 5; i++) {
          const dx = i % 2 ? .42 : -.42;
          kit.bar(trim, [x + dx, i, 0], [x - dx, i + 1, 0], .15, { glow: .48 });
        }
        for (let i = 0; i < 4; i++) {
          const at = [side * (1.29 + i * 1.02), 5.43, .18];
          kit.post('inkBlack', [.55, .62], at, { ...face, sides: 10 });
          kit.post(i % 2 ? trim : 'stock', [.4, .15], [at[0], at[1], .8], { ...face, glow: 1 });
        }
        kit.ray(trim, [10, 3.1], [x, 5.9, 0], { tilt: -.64, turn: side * 2.38, day: .7 });
      }
      kit.post('vinyl', [1.28, .64], [0, 5.44, -.14], { ...face, sides: 20 });
      kit.ring('raspberry', [1.22, .09], [0, 5.44, .52], { ...face, glow: 1 });
      bolt(kit, [0, 5.44, .56], 1.08);
    });
  },
  scale: 1.12, monument: .9,
};

export default {
  shape: 'round',
  day: {
    ...colours, water: '#f9cb7f', shallow: '#ffe5ba', deep: '#eb8a67', ground: '#fee5ae',
    wax: ['#f4b890', '#f2c795', '#eeb299'], sheen: '#ffdab0', etch: '#d7947d',
    paper: ['#ffe7ae', '#ffa38b', '#a5d6cb'], working: '#447aff',
  },
  night: {
    ...colours, water: '#21132c', shallow: '#56345c', deep: '#130d29', ground: '#57406a', foam: '#b282b3',
    wax: ['#412755', '#3c275b', '#472554'], sheen: '#59366b', etch: '#68417e', paper: ['#774473', '#55447d', '#346581'],
    working: '#719aff', sky: '#c5aeff', haze: '#492c66',
  },
  air: { day: 'petals', night: 'fireflies' },
  parts: {
    ground: record, worker: punk, hall, landmark, bridge,
    wild() {},
    // A roadie rides a flight case between the decks instead of a sailboat.
    roamer(kit, { index }) {
      const trim = inks[index % inks.length];
      kit.box('vinyl', [1.36, .94, 1.76], [0, -.67, 0]);
      for (const y of [-.68, .18]) kit.box(trim, [1.42, .1, 1.82], [0, y, 0], { glow: .82 });
      for (const side of sides) {
        for (const z of [-.78, .78]) kit.box('chrome', [.18, .94, .18], [side * .61, -.67, z]);
        kit.bar('orc', [side * .22, .78, 0], [side * .72, 1.44, .12], .16);
      }
      kit.group({ at: [0, .28, 0], scale: 1.2 }, () => punk(kit, { index }));
      bolt(kit, [0, -.19, .9], .37);
    },
    // The wagon carries the gold record before it has a slot on the stage.
    keepsake(kit, { index = 0 }) {
      const sleeve = ['raspberry', 'aqua', 'plum'][index % 3];
      kit.group({ at: [0, .15, 0], tilt: -.28 }, () => {
        kit.box(sleeve, [.91, .88, .24]);
        kit.post('brass', [.37, .06], [0, .45, .12], { ...face, glow: .65 });
        kit.group({ at: [0, .45, .19], tilt: face.tilt, scale: .075 }, () => {
          kit.mesh('stock', glints, [0, 0, 0], { turn: .87, glow: .85 });
        });
        kit.post('vinyl', [.13, .04], [0, .45, .18], { ...face, sides: 8 });
        kit.post('chrome', [.04, .02], [0, .45, .22], { ...face, sides: 6 });
      });
    },
    home(kit, { awake }) {
      kit.box('vinyl', [1.04, .84, .8], [0, .03, 0]);
      kit.box('groove', [.88, .54, .06], [0, .14, .4]);
      kit.box('crew', [1.07, .12, .82], [0, .8, 0], { glow: awake ? .85 : 0 });
      for (const side of sides) {
        kit.box('chrome', [.09, .13, .1], [side * .18, .92, 0]);
        kit.box('chrome', [.12, .16, .1], [side * .33, .69, .43]);
      }
      kit.box('vinyl', [.45, .08, .12], [0, 1.03, 0]);
      if (awake) kit.light('crew', 1.85, [0, .7, .43], { strength: .72, day: 0 });
    },
    site(kit, { state }) {
      kit.group({ turn: front }, () => {
        kit.box('vinyl', [4.45, .1, 2.26], [0, .04, 0]);
        for (const x of [-2, 2]) kit.box(state === 'planning' ? 'planning' : 'chrome', [.19, .06, 2.14], [x, .14, 0], { glow: .67 });
      });
    },
    flag(kit) {
      kit.group({ turn: front }, () => {
        kit.post('vinyl', [.46, .28], [-3, 0, 0]);
        kit.post('chrome', [.08, 3.9], [-3, .28, 0]);
        kit.ball('brass', .19, [-3, 4.2, 0], { glow: .8 });
        kit.flag('done', [1.85, 1.28], [-3, 2.72, 0], { turn: Math.PI, glow: .7 });
        kit.light('done', 3, [-3, 2.86, 0], { halo: 1.2, day: .1 });
      });
    },
    // Fly a bank of work lights on a truss over the stage being built.
    works(kit, { level, state }) {
      const color = state === 'working' ? 'working' : 'ready';
      const top = 4.12 + (level - 1) * .44;
      kit.group({ turn: front, at: [-.42, 0, -.42] }, () => {
        for (const x of [-2.54, 2.54]) {
          kit.box('vinyl', [.7, .28, .74], [x, 0, 0]);
          for (const dx of [-.2, .2]) kit.box('chrome', [.1, top, .12], [x + dx, 0, 0]);
          for (let i = 0; i < 5; i++) {
            const dx = i % 2 ? .2 : -.2;
            kit.bar(color, [x - dx, i * top / 5, 0], [x + dx, (i + 1) * top / 5, 0], .1, { glow: .6 });
          }
        }
        kit.box('vinyl', [5.65, .34, .46], [0, top, 0]);
        kit.box('chrome', [5.71, .09, .51], [0, top + .32, 0]);
        for (const x of [-2.4, -1.6, 0, 1.6, 2.4]) kit.post(color, [.22, .24], [x, top, .12], { ...face, sides: 8, glow: 1.18 });
      });
    },
    tower(kit) {
      kit.post('vinyl', [.72, .42, .6], [0, 0, 0]);
      kit.post('chrome', [.26, 3.66, .17], [0, .42, 0]);
      for (const y of [.42, 1.88, 3.5]) kit.post('reviewing', [.34, .4], [0, y, 0], { glow: .8 });
      kit.moving({ at: [0, 4.16, 0] }, lamp => {
        lamp.post('vinyl', [.59, 1.21, .74], [0, .18, -.56], { tilt: 2, sides: 10 });
        lamp.post('reviewing', [.61, .14], [0, -.31, .51], { tilt: 2, sides: 10, glow: 1.3 });
        lamp.ray('reviewing', [8.4, 3.6], [0, -.33, .58], { tilt: .44 });
      }, (lamp, t) => { lamp.rotation.y = front + 1.3 * Math.sin(t * .6); });
      kit.light('reviewing', 4, [0, 4, 0], { halo: 1.6, day: .3 });
    },
    signal(kit) {
      kit.pulse('waiting', 3, [0, .13, 0]);
      kit.post('vinyl', [.78, .5, .66], [0, 0, 0], { sides: 10 });
      kit.post('waiting', [.69, .15], [0, .5, 0], { glow: 1, sides: 10 });
      kit.ball('waiting', .43, [0, 1.22, 0], { glow: 1.15 });
      kit.post('waiting', [.26, 2.34, .56], [0, 1.98, 0], { glow: 1.2, sides: 8 });
      kit.light('waiting', 7, [0, 2.4, 0], { halo: 2.3, strength: 1.4, day: .26 });
    },
    ruin(kit, { state }) {
      kit.group({ turn: front }, () => {
        kit.box('inkBlack', [3.3, .35, 1.7]);
        kit.box('plum', [2.16, 1.2, 1.42], [-.79, .35, -.08], { lean: .24 });
        speaker(kit, 'groove', [-.97, .91, .64], .8);
        kit.post('inkBlack', [.78, .29], [1.09, .28, .38], { sides: 12, tilt: .36 });
        kit.bar('chrome', [-2, .08, 1.54], [.37, .18, .94], .17);
        if (state !== 'failed') return;
        for (const side of sides) kit.bar('failed', [.66, 1.87 + side * .61, .24], [1.88, 1.87 - side * .61, .24], .31, { glow: 1.26 });
        kit.smoke('smoke', [-.65, 1.44, 0], { size: .39, height: 3.8, count: 6 });
        kit.light('failed', 5, [1, 1.8, .7], { halo: 1.6, day: .45 });
      });
    },
  },
};
