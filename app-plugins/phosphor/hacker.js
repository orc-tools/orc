// Two hackers at the same console. Their boots and keycaps stay in stage
// space while the shoulders, face, braid and hood move with the performance.
import {
  BoxGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, QuadraticBezierCurve3, Shape,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { pulse, range, smooth } from '../../ui/yeet/stage.js';
import { bendLimb } from '../../ui/yeet/cast.js';

export const phosphor = '#46fa72';
export const gold = 0xffbd59;
export const ink = 0x101d2b;

export function group(parent, x = 0, y = 0, z = 0) {
  const node = new Group();
  parent.add(node);
  node.position.set(x, y, z);
  return node;
}

export function add(parent, shape, material, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(shape, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = !material.isMeshBasicMaterial;
  parent.add(mesh);
  return mesh;
}

export const matte = color => new MeshStandardMaterial({ color, roughness: .72 });
export const lit = color => new MeshBasicMaterial({ color, toneMapped: false });

export function panel(w, h, depth, radius) {
  const x = w / 2, y = h / 2;
  const r = Math.min(x, y, radius);
  const path = new Shape();
  path.moveTo(-x + r, -y);
  path.lineTo(x - r, -y);
  path.quadraticCurveTo(x, -y, x, -y + r);
  path.lineTo(x, y - r);
  path.quadraticCurveTo(x, y, x - r, y);
  path.lineTo(-x + r, y);
  path.quadraticCurveTo(-x, y, -x, y - r);
  path.lineTo(-x, -y + r);
  path.quadraticCurveTo(-x, -y, -x + r, -y);
  return new ExtrudeGeometry(path, {
    depth, curveSegments: 4, bevelSize: .012, bevelThickness: .012, bevelSegments: 2,
  }).translate(0, 0, -depth / 2);
}

export function cable(parent, material, radius, a, b, c) {
  const curve = new QuadraticBezierCurve3(new Vector3(...a), new Vector3(...b), new Vector3(...c));
  return add(parent, new TubeGeometry(curve, 10, radius, 6), material);
}

function costume(sheila) {
  return {
    skin: matte(sheila ? 0x75cf97 : 0x71c881), ear: matte(0x328060), nose: matte(0x389461),
    hair: matte(0x163638), coat: matte(sheila ? 0x43538b : 0x284653), cuff: matte(ink),
    boot: matte(0x344160), sole: matte(0xc2d9d1), ivory: matte(0xfff3d5),
    signal: lit(phosphor), metal: matte(0x659693), trim: matte(gold),
    lens: lit(0x081821), pupil: lit(0xc2ffdb),
  };
}

function face(spine, suit, ball, sheila) {
  const head = group(spine, 0, 1.1, .04);
  const skull = group(head, 0, .62);
  const { skin, ear, hair, cuff, coat, signal, ivory, lens, trim } = suit;
  ball(skull, sheila ? hair : coat, 0, .07, -.15, .85, .88, .77);
  ball(skull, cuff, 0, 0, .1, .795, .81, .65);
  ball(skull, skin, 0, 0, .19, .735, .75, .61);
  ball(skull, skin, 0, -.315, .46, .54, .38, .37);
  if (sheila) {
    ball(skull, hair, -.13, .59, .48, .57, .2, .26).rotation.z = .32;
    ball(skull, hair, .42, .55, .45, .32, .19, .23).rotation.z = -.53;
  } else {
    // A piped edge around the open hood.
    add(skull, new TorusGeometry(.764, .032, 8, 48), suit.metal, 0, 0, .31).scale.y = 1.04;
  }
  const sides = [-1, 1].map(side => {
    const earBase = group(skull, side * .68, -.03, .03);
    const cone = new ConeGeometry(.26, .77, 12);
    const fin = add(earBase, cone, skin, side * .278, .13);
    fin.rotation.z = side * -1.1;
    fin.scale.z = .62;
    const inner = add(earBase, cone, ear, side * .295, .115, .084);
    inner.rotation.z = side * -1.11;
    inner.scale.set(.55, .68, .36);
    if (sheila) add(earBase, new TorusGeometry(.115, .028, 8, 18), trim, side * .185, -.14, .1);

    const eye = group(skull, side * .304, .079, .725);
    eye.rotation.y = side * .32;
    add(eye, panel(.584, .34, .09, .13), cuff);
    add(eye, panel(.526, .28, .018, .1), lens, 0, 0, .058);
    const pupil = add(eye, panel(.078, .147, .012, .038), suit.pupil, 0, 0, .083);
    const brow = add(eye, panel(.38, .058, .055, .026), hair, 0, .236, -.015);
    add(eye, new BoxGeometry(.105, .022, .025), signal, side * .289, .035, .055);
    const tusk = add(skull, new ConeGeometry(.071, sheila ? .17 : .225, 12), ivory, side * .298, -.325, .765);
    tusk.rotation.z = side * -.23;
    return { side, earBase, pupil, brow };
  });
  add(skull, new BoxGeometry(.17, .06, .1), cuff, 0, .086, .806);
  const nose = add(skull, new CylinderGeometry(.043, .139, .161, 3), suit.nose, 0, -.142, .846);
  nose.rotation.y = Math.PI;
  const smile = group(skull, 0, -.335, .832);
  cable(smile, cuff, .024, [-.22, .004, -.024], [0, -.09, .036], [.22, .018, -.024]);
  const grin = ball(smile, cuff, 0, -.022, .005, .195, 1, .04);
  const braid = group(skull, -.679, -.106, .29);
  if (sheila) {
    for (let i = 0; i < 5; i++) {
      const lock = ball(braid, hair, -.024 * (i % 2), -.16 * i, 0, .13, .168, .126);
      lock.rotation.z = (i % 2 ? 1 : -1) * .47;
    }
    add(braid, new CylinderGeometry(.085, .094, .1, 12), trim, 0, -.775);
    ball(braid, hair, 0, -.916, 0, .086, .121, .082);
  }

  return (p, lag, t) => {
    head.rotation.set(p.nod, p.turn, p.tilt, 'YXZ');
    const sway = (lag.turn - p.turn) * .6 + (lag.side - p.side);
    braid.rotation.set(-.26 + (p.nod - lag.nod) * .65, 0, -.22 + sway);
    const blink = Math.max(pulse(t, .72, .84), pulse(t, 1.87, 2), pulse(t, 3.03, 3.15), pulse(t, 4.48, 4.59));
    for (const { side, earBase, pupil, brow } of sides) {
      earBase.rotation.z = side * (.12 * p.grin + (lag.sink - p.sink) * .9 + .04 * Math.sin(t * 4 + side));
      pupil.position.x = p.gaze * .115;
      pupil.position.y = -.026 * p.nod;
      pupil.scale.y = 1 - .95 * blink;
      brow.rotation.z = side * (.24 - .16 * p.grin + .18 * p.sink);
      brow.position.y = .215 + p.brow * (side > 0 ? .094 : .045);
    }
    smile.rotation.z = p.grin * .16;
    grin.scale.y = .01 + .074 * p.grin;
  };
}

// One solver for sleeves and trousers. The target is the centre of the
// palm or boot, so turning the torso never drags a foot along the ground.
function joint(parent, base, upper, fore, radius, cloth, ball, pole) {
  const shoulder = group(parent, ...base);
  const elbow = group(shoulder, upper);
  const end = group(parent);
  const limb = { shoulder, elbow, upper, fore };
  for (const [mount, length] of [[shoulder, upper], [elbow, fore]]) {
    add(mount, new CylinderGeometry(radius * .92, radius, length, 14), cloth, length / 2).rotation.z = -Math.PI / 2;
    ball(mount, cloth, 0, 0, 0, radius, radius, radius);
  }
  const delta = new Vector3();
  return {
    end, elbow,
    move(target) {
      parent.worldToLocal(delta.copy(target)).sub(shoulder.position);
      bendLimb(limb, delta, pole);
      end.position.copy(shoulder.position).add(delta);
    },
  };
}

function arm(spine, side, suit, ball) {
  const limb = joint(spine, [side * .51, .85, 0], .66, .65, .185, suit.coat, ball, new Vector3(side, -.9, -.75));
  add(limb.elbow, new CylinderGeometry(.185, .185, .19, 14), suit.cuff, .45).rotation.z = Math.PI / 2;
  add(limb.elbow, new CylinderGeometry(.192, .192, .043, 14), suit.signal, .392).rotation.z = Math.PI / 2;
  const hand = limb.end;
  ball(hand, suit.boot, 0, 0, 0, .187, .134, .167);
  const digits = [-1, 0, 1].map(i => {
    const finger = group(hand, i * .096, -.035, .085);
    ball(finger, suit.skin, 0, -.063, .069, .064, .077, .109);
    return finger;
  });
  const thumb = ball(hand, suit.skin, -side * .146, .012, .095, .078, .086, .111);
  return (target, curl, pitch) => {
    limb.move(target);
    // Keep palms level with the keys, independent of the elbow's plane.
    hand.quaternion.copy(spine.quaternion).invert();
    hand.rotateX(pitch);
    hand.rotateY(-side * .14);
    hand.getWorldPosition(target);
    digits.forEach((finger, i) => { finger.rotation.x = curl * 1.53 + Math.abs(i - 1) * .24; });
    thumb.rotation.x = curl - .22;
    thumb.position.z = .095 + curl * .086;
  };
}

function leg(hips, side, suit, ball) {
  const limb = joint(hips, [side * .25, 0, 0], .466, .452, .178, suit.cuff, ball, new Vector3(.16 * side, 0, 1));
  const boot = limb.end;
  ball(boot, suit.boot, 0, -.026, .062, .24, .177, .35);
  ball(boot, suit.sole, 0, -.116, .076, .25, .08, .366);
  ball(boot, suit.trim, 0, .086, .1, .15, .034, .055);
  const target = new Vector3();
  return (kick, jump) => {
    limb.move(target.set(side * .365, .196 + jump + .32 * kick, side * .08 - .25 * kick));
    boot.rotation.set(kick * .79, side * .21, 0);
  };
}

export function createHacker(scene, sheila) {
  const suit = costume(sheila);
  const sphere = new SphereGeometry(1, 24, 16);
  const ball = (parent, material, x, y, z, a, b, c) => {
    const mesh = add(parent, sphere, material, x, y, z);
    mesh.scale.set(a, b, c);
    return mesh;
  };
  const hips = group(scene);
  const spine = group(hips);
  ball(hips, suit.cuff, 0, .084, 0, .49, .27, .384);
  ball(spine, suit.coat, 0, .597, 0, .582, .646, .464);
  add(spine, new CylinderGeometry(.534, .516, .156, 24), suit.cuff, 0, .224).scale.z = .832;
  add(spine, new TorusGeometry(.41, .132, 10, 24), suit.cuff, 0, 1.004, -.063).rotation.x = 1.4;
  const cords = [-1, 1].map(side => {
    const tie = group(spine, side * .157, .978, .42);
    add(tie, new CylinderGeometry(.018, .018, .36, 8), suit.ivory, 0, -.18);
    add(tie, new CylinderGeometry(.03, .03, .091, 8), suit.trim, 0, -.346);
    return tie;
  });
  const expression = face(spine, suit, ball, sheila);
  const legs = [-1, 1].map(side => leg(hips, side, suit, ball));
  const arms = [-1, 1].map(side => arm(spine, side, suit, ball));

  return (p, lag, hands, t) => {
    hips.position.set(p.shift, 1.02 - p.sink + p.jump, 0);
    spine.rotation.set(p.lean, p.twist, p.side, 'YXZ');
    legs[0](p.kick, p.jump);
    legs[1](0, p.jump);
    for (let i = 0; i < 2; i++) {
      const { point, curl, pitch } = hands[i];
      arms[i](point, curl, pitch);
      cords[i].rotation.set(-.18 + lag.lean - p.lean, 0, (lag.twist - p.twist) * .47 + (i ? .09 : -.09));
    }
    expression(p, lag, t);
  };
}

// The two hands play staggered phrases. Returning to a frame in an export
// must light exactly the key under each finger, even when time goes back.
const NOTES = [[1, 3, 4, 2, 3, 1, 2, 4], [7, 6, 8, 7, 9, 6, 7, 8]];
export const ENTER = new Vector3(-.888, 1.55, .86);
export function createKeyboard(scene) {
  const deck = group(scene, 0, 1.285, 1);
  deck.rotation.x = .24;
  const shell = matte(ink);
  add(deck, panel(2.18, .13, .593, .06), shell);
  add(deck, new BoxGeometry(1.692, .028, .02), lit(phosphor), .113, -.014, .298);
  const normal = matte(0x759999), pressed = lit(0xcaffde);
  const cap = panel(.133, .05, .132, .02);
  const keys = Array.from({ length: 30 }, (_, i) =>
    add(deck, cap, normal, (i % 10 - 4.5) * .18 + .11, .111, (Math.floor(i / 10) - 1) * .174));
  const enter = add(deck, panel(.202, .075, .43, .03), matte(gold), ENTER.x, .116);
  const glow = lit(gold);
  add(deck, new BoxGeometry(.21, .034, .028), glow, ENTER.x, -.016, .305);
  const destinations = keys.map(key => key.getWorldPosition(new Vector3()));
  const rest = new Vector3();
  return (t, hands, press, retract) => {
    deck.position.y = 1.285 - retract * .38;
    deck.scale.setScalar(1 - retract);
    deck.visible = retract < 1;
    enter.position.y = .116 - press * .057;
    glow.color.set(press > .2 ? 0xfff3cd : gold);
    for (const key of keys) {
      key.position.y = .111;
      key.material = normal;
    }
    hands.forEach(({ point, typing }, side) => {
      if (!typing) return;
      const beat = t * 4 + side * .5;
      const i = Math.floor(beat), phase = beat - i;
      const index = n => NOTES[side][n % 8] + ((n + side) % 3) * 10;
      const key = keys[index(i)];
      const down = pulse(phase, .18, .65) * typing;
      rest.copy(destinations[index(i)]).lerp(destinations[index(i + 1)], smooth(range(phase, .58, 1)));
      rest.y += .294 - down * .127;
      rest.z -= .17;
      point.lerp(rest, typing);
      key.position.y -= down * .045;
      if (down > .6) key.material = pressed;
    });
  };
}
