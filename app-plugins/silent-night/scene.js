import { Vector3 } from 'three';
import { createStage, back, fall, keys, mix, out, pulse, range, smooth, whip, wobble } from '../../ui/yeet/stage.js';
import { createFlecks, fling } from '../../ui/yeet/cast.js';
import { createFactory } from '../../ui/yeet/factory.js';
import { SCENES } from '../../ui/js/scene-poses.js';
import { workshop } from './workshop.js';
import skin from './factory.js';

const look = {
  words: { yeet: 'Merged', pr: 'PR opened' },
  background: 'radial-gradient(ellipse at 50% 65%, light-dark(#f1f7fe,#304865), light-dark(#aec8de,#0c101a) 74%)',
  ink: 'light-dark(#122b40,#edf6fe)',
  glow: '0 2px 8px light-dark(#ffffffda,#0c101acc)',
  flash: '#e5f1fa',
  flashGlow: '#afcce4',
};

const unit = x => Math.max(-1, Math.min(1, x));
// A blink: shut at `at`, open again `half` a second either side.
const spike = (t, at, half = .09) => Math.max(0, 1 - Math.abs(t - at) / half);
// How far a track moved over the last `lag` seconds: what a pom-pom or a braid trails behind.
const drift = (track, t, lag = .12) => keys(t, track) - keys(t - lag, track);
const hand = (t, T) => ({ x: keys(t, T.x), y: keys(t, T.y), z: keys(t, T.z), roll: keys(t, T.roll) });
// A lob from `a` to `b` that rises `height` above the straight line.
const lob = (target, a, b, u, height) => target.set(mix(a.x, b.x, u), mix(a.y, b.y, u) + 4 * height * u * (1 - u), mix(a.z, b.z, u));

// Spring-in entrance used by PR opened.
const ENTRANCE = {
  y: [[.08, -4.2], [.5, .7, out], [.72, 0, fall], [.84, .16, out], [.96, 0, fall]],
  squash: [[.3, 1.2], [.5, 1.02], [.68, 1.1], [.75, .76], [.86, 1.1], [.98, .9], [1.1, 1]],
  ears: [[.08, -.6], [.45, -.6], [.6, .4, out], [.75, -.4], [.9, .3], [1.05, 0]],
};

// Merged, lands at 3.32. Gary: spring up and bounce (0.08-1.0), keep the star
// up from mitten to mitten (1.08-1.84), double-take at the tree and hop
// (1.98-2.46), flick the star overhead (2.54), crouch, jump and head it
// (3.05), land as the tree lights (3.3), cheer, look up (3.5), take the
// tree's snow on the hat (3.64-3.73), shake it off (3.86) and laugh (4.25 on).
const TOSS = [1.08, 1.42, 1.5, 1.84], FLICK = 2.54, HEADER = 3.05, SHAKE = 3.9;
const GARY = {
  x: [[2.6, 0], [2.9, .08], [3.05, .14, out], [3.3, .1], [3.62, .1], [3.7, .18], [3.9, .1], [4.2, 0]],
  y: [[.08, -4.2], [.5, .8, out], [.72, 0, fall], [.84, .18, out], [.96, 0, fall], [1.98, 0], [2.1, .26, out], [2.22, 0, fall], [2.34, .2, out], [2.46, 0, fall],
    [2.8, 0], [2.94, -.12], [3.05, .62, out], [3.12, .66, out], [3.3, 0, fall], [3.62, 0], [3.7, -.14], [3.86, 0, out]],
  squash: [[.3, 1.2], [.5, 1.02], [.68, 1.1], [.75, .74], [.86, 1.1], [.98, .9], [1.1, 1], [1.98, 1], [2.02, .88], [2.1, 1.1], [2.22, .88], [2.34, 1.08], [2.46, .9], [2.56, 1],
    [2.78, 1], [2.94, .82], [3.04, 1.22, out], [3.07, .9], [3.14, 1.1], [3.26, 1.08], [3.33, .76], [3.46, 1.08], [3.56, 1], [3.62, 1], [3.7, .78], [3.86, 1.05], [4, .96], [4.1, 1]],
  turn: [[1, .1], [1.9, .1], [1.98, .5, whip], [2.46, .45], [2.6, .15], [2.94, .1], [3.05, .3], [3.3, .45], [3.5, .35], [3.62, .2], [4.25, .08]],
  nod: [[.08, -.2], [.9, 0], [1.9, 0], [1.98, -.15], [2.46, -.12], [2.6, -.3], [2.8, -.42], [2.94, -.2], [3.05, .12, whip], [3.2, -.1], [3.3, -.2], [3.45, -.15], [3.52, -.4], [3.64, -.3], [3.7, .25, out], [3.86, 0], [4.25, -.05]],
  tilt: [[1, 0], [2.46, 0], [2.8, .1], [2.94, .24], [3.05, -.3, whip], [3.2, -.12], [3.3, -.05], [3.74, -.05], [3.8, .2], [3.86, -.2], [3.92, .16], [3.98, -.1], [4.05, 0], [4.25, -.08]],
  lookX: [[1.9, 0], [1.98, .9], [2.46, .9], [2.6, .2], [2.94, .1], [3.05, .6], [3.32, .9], [3.45, .9], [3.52, .2], [3.7, 0]],
  lookY: [[.08, .8], [.9, 0], [1.9, 0], [1.98, .7], [2.46, .6], [2.6, .9], [2.94, 1], [3.05, .9], [3.32, .9], [3.45, .8], [3.52, 1], [3.7, 0]],
  brow: [[.08, .6], [1, .4], [1.9, .4], [1.98, 1, out], [2.46, .7], [2.6, .6], [2.94, -.4], [3.05, -.6], [3.15, .6], [3.32, 1, out], [3.45, .8], [3.52, 1], [3.66, -.6], [3.86, .5], [4.25, .6]],
  scowl: [[1, 0], [1.9, 0], [1.98, -.5], [2.46, -.3], [2.6, 0], [2.94, 1.3], [3.05, 1.4], [3.15, 0], [3.32, -.6], [3.5, -.9], [3.66, .6], [3.86, -.3], [4.25, -.5]],
  smile: [[1, 1.3], [1.9, 1.3], [1.98, 1], [2.46, 1.4], [2.6, .6], [2.94, .3], [3.05, .4], [3.15, 1], [3.32, 1.6, out], [3.5, .5], [3.66, .2], [3.86, 1.2], [4.25, 1.7]],
  open: [[.2, .8], [.9, .7], [1.05, .3], [1.9, .3], [1.98, .9, out], [2.46, .6], [2.6, .5], [2.94, 0], [3.05, 0], [3.15, .5], [3.32, 1, out], [3.48, .8], [3.54, .45], [3.64, 0], [3.86, .2], [4.25, 1]],
  wide: [[1.9, 1], [1.98, 1.18, out], [2.46, 1.05], [2.6, 1.1], [2.94, 1], [3.3, 1], [3.36, 1.12], [3.5, 1.2], [3.64, 1]],
  shut: [[3.62, 0], [3.66, 1], [3.86, 1], [3.94, 0]],
  wink: [[2.84, 0], [2.9, 1], [3, 1], [3.06, 0]],
  joy: [[4.25, 0], [4.29, 1]],
  ears: [[.08, -.6], [.45, -.6], [.6, .4, out], [.75, -.4], [.9, .3], [1.05, 0], [1.9, 0], [1.98, .4, out], [2.2, .1], [2.46, .2], [2.94, .15], [3.05, .4, whip], [3.3, -.5], [3.4, .4, out], [3.6, .2], [3.7, .1], [3.86, .5, out], [4.1, .1], [4.3, .25]],
  hat: [[.45, 0], [.55, .1, out], [.75, 0, fall], [3, 0], [3.05, -.1], [3.12, .06], [3.3, 0], [3.64, 0], [3.7, -.12], [3.9, .04], [4.05, 0]],
  // The near mitten flicks the star up, catches it, flicks it overhead, then cheers.
  near: {
    x: [[1, .95], [1.08, 1.02], [1.2, .98], [1.78, .98], [1.84, 1.02], [1.9, 1.05], [2, 1.2], [2.46, 1.15], [2.5, 1.1], [2.56, 1], [2.7, 1], [2.94, 1.15], [3.05, 1.3, out], [3.3, 1.2], [3.4, 1.3, out], [3.55, 1.25], [3.7, 1.1], [3.86, 1.3], [4.25, 1], [4.35, 1.3, out], [4.6, 1.25]],
    y: [[1, -1.02], [1.04, -1.15], [1.08, -.7, out], [1.25, -1.05], [1.78, -1], [1.84, -1], [1.9, -1.22, out], [2, -.6], [2.1, -.3, out], [2.22, -.6], [2.34, -.3, out], [2.44, -.75], [2.48, -.95], [2.54, -.3, out], [2.7, -.7], [2.94, -1.25], [3.05, -.6, out], [3.3, -1.1], [3.4, .15, out], [3.55, 0], [3.7, -.9], [3.86, -.2, out], [4.25, -1], [4.35, .2, out], [4.6, .05]],
    z: [[1, .8], [4.6, .8]],
    roll: [[1, .3], [1.08, -.1], [1.25, .3], [1.84, .2], [2, -.3], [2.46, -.2], [2.54, -.2], [2.7, .2], [2.94, .5], [3.05, -.5], [3.3, 0], [3.4, -.5], [3.55, -.4], [3.7, .6], [3.86, -.6], [4.25, .3], [4.35, -.3], [4.6, -.25]],
  },
  far: {
    x: [[1, -.95], [1.36, -1], [1.5, -1], [1.7, -.95], [2.94, -1.05], [3.05, -1.15, out], [3.3, -1.08], [3.4, -1.1, out], [3.55, -1.08], [3.7, -1.02], [3.86, -1.08], [4.25, -.75], [4.6, -.7]],
    y: [[1, -1.05], [1.36, -1], [1.42, -1], [1.46, -1.2, out], [1.5, -.7, out], [1.7, -1.05], [1.98, -1.05], [2.1, -.6, out], [2.22, -1], [2.34, -.6, out], [2.46, -1.05], [2.94, -.8], [3.05, -1.3], [3.3, -1.1], [3.4, .15, out], [3.55, 0], [3.7, -.9], [3.86, -.2, out], [4.25, -1.3], [4.6, -1.3]],
    z: [[1, .78], [4.25, .78], [4.4, .95]],
    roll: [[1, -.3], [1.42, -.2], [1.5, .1], [1.7, -.3], [3.3, -.3], [3.4, .5], [3.55, .4], [3.7, -.6], [3.86, .6], [4.25, -.9], [4.6, -.9]],
  },
};
// Lumps the tree lets go of: where on the boughs, when, and where each sits on the hat.
const LUMPS = [
  { from: [-1.25, 1.5, .55], at: 3.36, sit: [-.3, -.02, .1], size: .2 },
  { from: [-1, 2.25, .45], at: 3.39, sit: [.22, .04, .14], size: .24 },
  { from: [-.78, 3, .4], at: 3.42, sit: [-.02, .2, 0], size: .2 },
  { from: [-1.1, 1.9, .6], at: 3.45, sit: [.06, 0, .3], size: .17 },
];

// `eye` is where the star is, in Gary's own space, while he keeps it up.
function garyAt(t, eye) {
  const follow = eye ? range(t, 1, 1.08) * (1 - range(t, 1.86, 1.96)) : 0;
  const chase = eye ? unit(eye.x / 1.1) : 0, rise = eye ? unit(eye.y / 1.2) : 0;
  const shake = .5 * Math.sin(26 * (t - 3.86)) * pulse(t, 3.86, 4.26);
  const laugh = range(t, 4.25, 4.4) * Math.abs(Math.sin(15 * (t - 4.25)));
  const turn = keys(t, GARY.turn) + shake + follow * .22 * chase;
  return {
    turn, nod: keys(t, GARY.nod) - follow * .2 * Math.max(0, rise), tilt: keys(t, GARY.tilt) + .05 * laugh,
    squash: keys(t, GARY.squash) - .05 * laugh,
    lookX: mix(keys(t, GARY.lookX), chase, follow), lookY: mix(keys(t, GARY.lookY), rise, follow),
    blink: Math.max(spike(t, .98), spike(t, 1.93), keys(t, GARY.shut)), wink: keys(t, GARY.wink), joy: keys(t, GARY.joy),
    wide: keys(t, GARY.wide), brow: keys(t, GARY.brow), scowl: keys(t, GARY.scowl),
    smile: keys(t, GARY.smile), open: keys(t, GARY.open), ears: keys(t, GARY.ears) + .5 * shake, hat: keys(t, GARY.hat),
    pomZ: -2.4 * drift(GARY.tilt, t) + 1.4 * shake + .5 * wobble(t, 3.05, 18, 5) + .3 * wobble(t, 3.7, 15, 4),
    pomX: 1.6 * drift(GARY.nod, t) + .5 * wobble(t, .75, 15, 4) + .4 * wobble(t, 3.32, 15, 4),
    hands: [hand(t, GARY.far), hand(t, GARY.near)],
  };
}

// PR opened: Sheila reacts around the arriving letter (keyed on
// s = t - lands), cheers as it lands, and waves.
const LETTER = {
  y: [[-1.2, 0], [-.95, -.08], [-.7, .12, out], [-.5, 0, fall], [-.22, -.1], [.04, .34, out], [.26, 0, fall]],
  squash: [[-1.2, 1], [-.95, .88], [-.75, 1.1, out], [-.5, .92], [-.38, 1], [-.22, .84], [-.02, 1.18, out], [.1, 1.04], [.28, .8], [.42, 1.08], [.55, 1]],
  turn: [[-1.4, -.15], [-1.1, -.36], [-.22, -.28], [.04, -.52, whip], [.55, -.46], [.9, -.14]],
  nod: [[-1.4, 0], [-1.05, -.14], [-.22, .14], [.04, -.24, whip], [.35, -.18], [.7, -.04]],
  tilt: [[-1.4, 0], [-1.05, .08], [-.22, .18], [.04, -.2, whip], [.38, -.06], [.8, .04]],
  brow: [[-1.4, .2], [-1.1, .7, out], [-.22, -.2], [.04, 1, out], [.6, .7]],
  scowl: [[-1.4, .2], [-1.1, -.4], [-.22, .7], [.04, -.7, out], [.6, -.5]],
  smile: [[-1.4, 1], [-1.1, 1.35], [-.22, .9], [.04, 1.65, out], [.7, 1.55]],
  open: [[-1.4, 0], [-1.1, .4], [-.22, 0], [.04, .95, out], [.55, .75], [.9, .5]],
  wide: [[-1.4, 1], [-1.1, 1.1], [-.22, 1], [.04, 1.16, out], [.5, 1]],
  ears: [[-1.2, 0], [-1, .3, out], [-.22, -.25], [.04, .5, whip], [.35, .15], [.75, .28]],
  cheer: [[-.1, 0], [.04, 1, out], [.4, .9], [.65, 0]],
  wave: [[.6, 0], [.85, 1, out], [2.2, 1]],
  inner: {
    x: [[-1.4, -.92], [-1.05, -1.18], [-.22, -.86], [.04, -1.36, whip], [.55, -1.25], [.9, -.94]],
    y: [[-1.4, -1.05], [-1.05, -.42], [-.22, -1.12], [.04, .24, whip], [.55, .05], [.9, -1.05]],
    z: [[-1.4, .74], [-.22, .84], [.04, .9], [.9, .74]],
    roll: [[-1.4, -.38], [-1.05, .25], [-.22, -.55], [.04, .65, whip], [.55, .4], [.9, -.38]],
  },
};

function letterAt(t, lands, seen) {
  const s = t - lands, cheer = keys(s, LETTER.cheer), wave = keys(s, LETTER.wave);
  const joyAt = .85;
  const joy = range(s, joyAt - .04, joyAt);
  const giggle = range(s, joyAt, joyAt + .15) * Math.abs(Math.sin(15 * (s - joyAt)));
  const swing = .6 * Math.sin(12 * (s - .65)) * wave;
  const follow = seen ? range(s, -1.24, -1.1) * (1 - range(s, .5, .72)) : 0;
  const lookX = mix(0, unit(seen ? seen.x / 1.4 : 0), follow);
  const lookY = mix(0, unit(seen ? seen.y / 1.2 : 0), follow);
  const inner = hand(s, LETTER.inner);
  const outer = {
    x: mix(mix(.92, 1.32, wave), 1.3, cheer),
    y: mix(mix(-1.05, -.05, wave), .2, cheer),
    z: .78,
    roll: mix(mix(.38, -.25, wave) - swing, -.5, cheer),
  };
  const trail = drift(LETTER.tilt, s) + drift(LETTER.turn, s, .16);
  return {
    turn: keys(s, LETTER.turn),
    nod: keys(s, LETTER.nod),
    tilt: keys(s, LETTER.tilt) + .04 * giggle,
    squash: keys(t, ENTRANCE.squash) * keys(s, LETTER.squash) - .05 * giggle,
    lookX, lookY,
    blink: Math.max(spike(t, 1), spike(s, -1.15)),
    joy,
    wide: keys(s, LETTER.wide),
    brow: keys(s, LETTER.brow),
    scowl: keys(s, LETTER.scowl),
    smile: keys(s, LETTER.smile),
    open: keys(s, LETTER.open),
    ears: keys(t, ENTRANCE.ears) + keys(s, LETTER.ears),
    sway: -1.8 * trail + .25 * wobble(t, .8, 9, 3) + .35 * wobble(t, lands, 11, 3.5) + .12 * swing + .08 * giggle,
    hands: [inner, outer],
  };
}

function play(container, name) {
  const { scene, camera, renderer, glow, key, floor, canvas, warm, dispose } = createStage(container, { environment: false });
  canvas.style.background = look.background;
  key.color.set(0xfff5e6);
  key.castShadow = false;
  floor.visible = false;
  for (const light of scene.children) {
    if (light.isDirectionalLight && light.position.z < 0) light.color.set(0x91baff);
  }
  glow.color.set(0xffb562);
  const cast = workshop();
  const { lands } = SCENES[name];
  const width = Math.min(1, camera.aspect * 1.28);
  const merge = name === 'yeet';
  const { tree, tip, candles, tiers } = cast.fir();
  const gary = cast.orc(!merge);
  const letter = merge ? null : cast.letter();
  tree.position.set((merge ? 1.22 : -1.76) * width, .22, -1);
  scene.add(tree, gary.root);
  if (letter) scene.add(letter);
  const size = 1.06 * (.63 + .37 * width);
  const lumps = merge ? LUMPS.map(spec => ({ ...spec, mesh: cast.clump(spec.size), from: new Vector3(...spec.from), sit: new Vector3(...spec.sit) })) : [];
  const flecks = merge ? createFlecks(scene, 18, cast.flake) : null;
  for (const mesh of lumps.map(lump => lump.mesh)) {
    mesh.visible = false;
    scene.add(mesh);
  }
  const at = new Vector3(), crown = new Vector3(), eye = new Vector3();

  function place(t, seen) {
    gary.root.position.set((-1.85 + keys(t, GARY.x)) * width, 1.95 + keys(t, GARY.y), .28);
    gary.root.scale.setScalar(size);
    gary.pose(garyAt(t, seen));
  }
  // Where a point on an actor is, in the tree's own space.
  function where(point, target) {
    scene.updateMatrixWorld(true);
    point.getWorldPosition(target);
    return tree.worldToLocal(target);
  }
  // Where the star changes hands, fixed once so the playhead can seek.
  const spot = {};
  if (merge) {
    const hands = [gary.hands[1], gary.hands[0], gary.hands[0], gary.hands[1]];
    TOSS.forEach((time, i) => { place(time); spot[i] = where(hands[i].grip, new Vector3()); });
    place(FLICK);
    spot.flick = where(gary.hands[1].grip, new Vector3());
    place(HEADER);
    spot.header = where(gary.crown, new Vector3());
    spot.header.y += .3;
  }
  const top = new Vector3(0, 4.52, 0);

  function star(t) {
    if (t < TOSS[0]) return where(gary.hands[1].grip, tip.position);
    if (t < TOSS[1]) return lob(tip.position, spot[0], spot[1], range(t, TOSS[0], TOSS[1]), 1.5);
    if (t < TOSS[2]) return where(gary.hands[0].grip, tip.position);
    if (t < TOSS[3]) return lob(tip.position, spot[2], spot[3], range(t, TOSS[2], TOSS[3]), 1.5);
    if (t < FLICK) return where(gary.hands[1].grip, tip.position);
    if (t < HEADER) return lob(tip.position, spot.flick, spot.header, range(t, FLICK, HEADER), 1.45);
    return lob(tip.position, spot.header, top, range(t, HEADER, lands), .3);
  }

  // Derive every pose from the playhead. The gallery can seek in either direction.
  function render(t) {
    const settle = wobble(t, lands, 12, 5);
    if (letter) {
      const reach = smooth(range(t, lands - 1.24, lands));
      const fly = smooth(range(t, lands, lands + .91));
      letter.position.set((.66 - reach * 1.15 - fly * 4) * width, 1.34 + reach * 1.46 + fly * 4.2, 1.25 + reach - fly * 4);
      letter.rotation.set(.28 * (1 - reach), -.39 * (1 - reach) + fly, .22 * (1 - reach) + .08 * settle - fly * .4);
      letter.scale.setScalar((.61 + .68 * reach - fly) * (.66 + .34 * width));
    }
    // The landing whips the whole tree. Set first: the star and the snow are placed in its space.
    tree.rotation.z = letter ? 0 : .055 * wobble(t, lands, 13, 3.5);
    if (merge) {
      // Pose once to find the star, then again with his eyes on it.
      place(t);
      star(t);
      gary.root.updateMatrixWorld(true);
      place(t, gary.root.worldToLocal(eye.copy(tip.position).add(tree.position)));
    } else {
      const s = t - lands;
      gary.root.position.set(1.69 * width, 1.95 + keys(t, ENTRANCE.y) + keys(s, LETTER.y), .28);
      gary.root.scale.setScalar(size);
      gary.root.updateMatrixWorld(true);
      gary.pose(letterAt(t, lands, gary.root.worldToLocal(eye.copy(letter.position))));
    }

    let size_ = .37 * (1 + .42 * settle);
    tip.rotation.z = .3 * wobble(t, lands, 13, 5);
    if (merge && t < lands) {
      star(t);
      const flight = range(t, HEADER, lands);
      size_ = mix(.3, .37, flight) * (1 + .5 * pulse(t, HEADER - .02, HEADER + .1));
      tip.rotation.z = t < HEADER ? -2.4 * t : -6 * Math.PI * out(flight);
    }
    tip.scale.setScalar(size_);

    // The boughs whip with it, the candles all pop at once and the snow lets go.
    const lit = letter ? 1 : smooth(range(t, lands - .04, lands + .2));
    tiers.forEach((tier, i) => {
      tier.rotation.z = letter ? 0 : (.02 + .02 * i) * wobble(t, lands + .03 * (3 - i), 15, 4);
    });
    for (const candle of candles.children) {
      const on = letter ? 1 : back(range(t, lands - .02, lands + .2), 4) * (1 + .12 * Math.sin(31 * t + candle.position.x * 9) * (1 - range(t, lands, lands + .8)));
      candle.visible = on > 0;
      candle.scale.setScalar(.055 * on);
    }
    if (merge) {
      scene.updateMatrixWorld(true);
      gary.crown.getWorldPosition(crown);
      for (const lump of lumps) {
        const u = range(t, lump.at, lump.at + .28);
        lump.mesh.visible = t > lump.at && t < SHAKE;
        at.copy(lump.from).add(tree.position);
        lob(lump.mesh.position, at, eye.copy(lump.sit).multiplyScalar(size).add(crown), fall(u) * .6 + u * .4, .5);
        lump.mesh.scale.set(1 + .25 * pulse(u, .9, 1.2), 1 - .3 * wobble(t, lump.at + .28, 20, 9), 1);
      }
      fling(flecks, t - SHAKE, crown, 3.4, .3, 3.4, .9, .6);
    }
    glow.position.copy(tip.position).add(tree.position);
    glow.position.z += .9;
    glow.intensity = 2 + lit * 5 + 5 * pulse(t, lands, lands + .55) + (merge ? 5 * pulse(t, HEADER - .03, HEADER + .2) : 0);
    renderer.render(scene, camera);
  }
  return { ready: warm(), canvas, render, dispose };
}

export default {
  look,
  factory: (container, options) => createFactory(container, skin, options),
  yeet: container => play(container, 'yeet'),
  pr: container => play(container, 'pr'),
};
