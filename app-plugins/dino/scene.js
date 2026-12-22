// The volcanic rex headbutts a locked kiosk for Merge and Yeet.
// Opening a PR hatches the same character from an egg.
import {
  BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, Sprite, SpriteMaterial,
  TorusGeometry, Vector3,
} from 'three';
import { back, clamp, createStage, mix, pulse, range, smooth, wobble } from '../../ui/yeet/stage.js';
import { arc, drawParticles, keyframes, paint, particles, sample, spray, wrap } from '../../ui/yeet/cast.js';
import { createFactory } from '../../ui/yeet/factory.js';
import factorySkin from './factory.js';
import { BASE, createRex, FOOT_X, volcanoStage } from './rex.js';
export { createCaldera } from './caldera.js';
export { growCaldera } from './caldera-world.js';

const INK = 0x23160f;
const FONT = 'Inter,system-ui,sans-serif';
const ROCKS = [0x837584, 0x463c50, 0xb4a6a1, 0x5a5262];
const LAVA = [0xff7a2e, 0xffb347, 0xffe08a, 0xff4d2e];
const SHELL = [0xb6998e, 0x524653, 0xffb655];
const TAU = Math.PI * 2;

// A three-toed track: a heel pad and three clawed toes fanned ahead of it.
function printPath(ctx, x, y, size) {
  const s = size / 100;
  ctx.beginPath();
  ctx.ellipse(x, y + 26 * s, 15 * s, 17 * s, 0, 0, TAU);
  ctx.fill();
  [[-.62, 30], [0, 42], [.62, 30]].forEach(([angle, length]) => {
    ctx.save();
    ctx.translate(x, y + 18 * s);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(-8.5 * s, 0);
    ctx.quadraticCurveTo(-10 * s, -length * s * .75, 0, -(length + 16) * s);
    ctx.quadraticCurveTo(10 * s, -length * s * .75, 8.5 * s, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

// White shapes, tinted per sprite, so one texture serves every colour.
function dinoTextures() {
  const print = paint(128, 128, ctx => {
    ctx.fillStyle = '#fff';
    printPath(ctx, 64, 62, 104);
  });
  const chip = paint(64, 64, ctx => {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    [[8, 30], [26, 6], [54, 14], [58, 40], [34, 58], [14, 50]].forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    ctx.beginPath();
    [[26, 6], [54, 14], [34, 30]].forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.fill();
  });
  const ember = paint(128, 128, ctx => {
    const shine = ctx.createRadialGradient(64, 64, 0, 64, 64, 60);
    shine.addColorStop(0, 'rgba(255,255,255,1)');
    shine.addColorStop(.25, 'rgba(255,255,255,.75)');
    shine.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, 128, 128);
  });
  const dust = paint(128, 128, ctx => {
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    [[50, 70, 30], [80, 62, 26], [66, 46, 24]].forEach(([x, y, r]) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
    });
  });
  return { print, chip, ember, dust, list: [print, chip, ember, dust] };
}

function blobShadow(scene, opacity = .3) {
  const shadow = new Mesh(new CircleGeometry(1, 40), new MeshBasicMaterial({ color: 0x2a1a0c, transparent: true, opacity, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  return shadow;
}

function setShadow(shadow, rex, ground = 0, strength = .3) {
  const height = Math.max(0, rex.root.position.y - ground);
  shadow.position.set(rex.root.position.x, ground + .01, rex.root.position.z + .1);
  shadow.scale.set(1.5, 1.1, 1).multiplyScalar(rex.size * (1 - clamp(height / 2) * .45));
  shadow.material.opacity = strength * range(rex.root.position.y, ground - 1, ground) * (1 - clamp(height / 2) * .6);
}

// A roar you can see: rings leave the mouth one after another and widen
// towards the viewer as they fade.
function roarRings(scene, camera, count = 3) {
  const rings = Array.from({ length: count }, () => {
    const ring = new Mesh(new TorusGeometry(1, .05, 5, 40), new MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false, toneMapped: false }));
    ring.visible = false;
    scene.add(ring);
    return ring;
  });
  const from = new Vector3();
  return (t, at, rex) => {
    rex.mouth.getWorldPosition(from);
    rings.forEach((ring, i) => {
      const age = t - at - i * .11;
      ring.visible = age > 0 && age < .55;
      if (!ring.visible) return;
      const u = age / .55;
      ring.position.copy(from);
      ring.position.z += .2 + u * 1.6;
      ring.quaternion.copy(camera.quaternion);
      ring.scale.setScalar(.25 + u * 1.7);
      ring.material.opacity = (1 - u) * .75;
    });
  };
}


const LANDS = 3.32;
const ROAR = 3.86;
const LOCKOUT = 1.9;
// One wag of the finger, and one AH.
const WAG = .17;
// Where the overlay's torn page balls up, in halves of the view from its
// centre: scene-poses.js moves it 17% across and 5% up.
const GATHER = [.34, .1];
// Where the terminal's flight ends: a point of the view, as GATHER is, and
// its depth. A fixed point in the scene would leave a phone's screen.
const FAR = [.5, .42, -30];
const KIOSK = { turn: -.5, size: 1.15, x: [1.3, 2.4], y: [2.45, 2.8] };
const PHOSPHOR = '#ffc76f';
const SKIN = '#f2c29b';
const SHIRT = '#2f9fc4';
const KEYCAPS = [0xe8dfc8, 0xbfb59b, 0x5b564a, 0xffe08a];

// The lockout screen, after the one in the film: a cartoon in glasses and a
// loud shirt wags a finger beside rows of the same line. `wag` is -1 or 1.
function drawLockout(ctx, wag) {
  ctx.fillStyle = '#e9eef2';
  ctx.fillRect(0, 0, 256, 384);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(12, 384);
  ctx.quadraticCurveTo(16, 262, 112, 250);
  ctx.quadraticCurveTo(208, 262, 212, 384);
  ctx.closePath();
  ctx.fillStyle = SHIRT;
  ctx.fill();
  ctx.clip();
  ['#ffd23f', '#57b55a', '#ff7d8f'].forEach((tint, k) => {
    ctx.fillStyle = tint;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.ellipse((i * 67 + k * 41 + 20) % 224, 268 + (i * 43 + k * 29) % 110, 15, 8, i + k, 0, TAU);
      ctx.fill();
    }
  });
  ctx.restore();

  ctx.save();
  ctx.translate(112, 252);
  ctx.rotate(wag * .09);
  ctx.fillStyle = SKIN;
  ctx.beginPath();
  ctx.arc(0, -84, 68, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#3b2a1e';
  ctx.beginPath();
  ctx.arc(0, -84, 70, Math.PI * 1.1, Math.PI * 1.9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#2b2b2b';
  ctx.lineWidth = 6;
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  [-1, 1].forEach(side => {
    ctx.beginPath();
    ctx.arc(side * 28, -88, 20, 0, TAU);
    ctx.fill();
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.moveTo(-8, -88);
  ctx.lineTo(8, -88);
  ctx.stroke();
  ctx.lineWidth = 5;
  [-1, 1].forEach(side => {
    ctx.beginPath();
    ctx.arc(side * 28, -82, 9, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  });
  ctx.beginPath();
  ctx.arc(0, -64, 30, Math.PI * .16, Math.PI * .84);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(204, 336);
  ctx.rotate(wag * .2);
  ctx.fillStyle = SHIRT;
  ctx.fillRect(-20, -46, 40, 60);
  ctx.fillStyle = SKIN;
  ctx.fillRect(-14, -124, 28, 80);
  ctx.beginPath();
  ctx.arc(0, -134, 23, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-9, -208, 18, 70, 9);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#10161c';
  ctx.fillRect(256, 0, 256, 384);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe08a';
  ctx.font = `bold 66px ${FONT}`;
  ctx.fillText('AH AH', 384, 84);
  ctx.fillText('AH!', 384, 154);
  ctx.textAlign = 'left';
  ctx.fillStyle = PHOSPHOR;
  ctx.font = 'bold 13px ui-monospace,Menlo,monospace';
  for (let i = 0; i < 10; i++) ctx.fillText("YOU DIDN'T SAY THE MAGIC WORD!", 264, 196 + i * 20 + wag * 5);
}

function kioskTextures(title) {
  const idle = paint(512, 384, (ctx, w, h) => {
    ctx.fillStyle = '#0c1a10';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = PHOSPHOR;
    ctx.font = 'bold 30px ui-monospace,Menlo,monospace';
    ['RAWR-OS 65.0', '', '> ship', `  ${title.trim().slice(0, 22)}`, '> _'].forEach((line, i) => ctx.fillText(line, 30, 66 + i * 54));
  });
  const denied = [-1, 1].map(wag => paint(512, 384, ctx => drawLockout(ctx, wag)));
  const keys = paint(256, 96, (ctx, w, h) => {
    ctx.fillStyle = '#8f8670';
    ctx.fillRect(0, 0, w, h);
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = (i * 5 + row * 3) % 11 ? '#e8dfc8' : '#bfb59b';
        ctx.fillRect(10 + i * 20, 8 + row * 21, 16, 17);
      }
    }
  });
  const bubble = paint(512, 288, ctx => {
    ctx.fillStyle = '#fffdf2';
    ctx.strokeStyle = '#23160f';
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.roundRect(10, 10, 492, 200, 44);
    ctx.fill();
    ctx.stroke();
    // The tail covers the stretch of outline it grows out of.
    ctx.beginPath();
    ctx.moveTo(300, 204);
    ctx.lineTo(372, 278);
    ctx.lineTo(372, 204);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(300, 210);
    ctx.lineTo(372, 278);
    ctx.lineTo(372, 210);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#c8371f';
    ctx.font = `bold 84px ${FONT}`;
    ctx.fillText('AH AH AH!', 256, 114, 440);
    ctx.fillStyle = '#23160f';
    ctx.font = `bold 23px ${FONT}`;
    ctx.fillText("YOU DIDN'T SAY THE MAGIC WORD!", 256, 170, 440);
  });
  return { idle, denied, keys, bubble, list: [idle, ...denied, keys, bubble] };
}

// The point at depth `z` that shows at (x, y) of the view.
function seenAt(camera, x, y, z) {
  const ray = new Vector3(x, y, .5).unproject(camera).sub(camera.position);
  return camera.position.clone().addScaledVector(ray, (z - camera.position.z) / ray.z);
}

// A park kiosk: a beige terminal on a rock column, its screen centred on
// `home`. The terminal is `set`, which the headbutt knocks off the column.
function createKiosk(scene, home, maps) {
  const stone = new MeshStandardMaterial({ color: 0x635a6a, roughness: .95, flatShading: true });
  const casing = new MeshStandardMaterial({ color: 0xa19496, roughness: .6 });
  const trim = new MeshStandardMaterial({ color: 0x645668, roughness: .7 });
  const dark = new MeshStandardMaterial({ color: 0x2b2a24, roughness: .5 });
  const height = home.y - .74 * KIOSK.size;
  const column = new Mesh(new CylinderGeometry(.42, .64, height, 7), stone);
  column.position.set(home.x, height / 2, home.z - .08);
  column.castShadow = true;

  const set = new Group();
  const part = (geometry, material, x, y, z) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    set.add(mesh);
    return mesh;
  };
  part(new BoxGeometry(1.5, 1.2, .9), casing, 0, 0, 0);
  part(new BoxGeometry(1.1, .9, .5), casing, 0, 0, -.6);
  part(new BoxGeometry(1.3, 1, .06), dark, 0, 0, .44);
  part(new BoxGeometry(1.4, .14, 1.3), trim, 0, -.67, .2);
  const board = part(new BoxGeometry(1.2, .08, .4), [trim, trim, new MeshStandardMaterial({ map: maps.keys, roughness: .7 }), trim, trim, trim], 0, -.56, .68);
  board.rotation.x = .22;
  const glass = part(new PlaneGeometry(1.2, .9), new MeshBasicMaterial({ map: maps.idle, toneMapped: false }), 0, 0, .475);
  glass.castShadow = false;
  const lamp = part(new SphereGeometry(.035, 8, 6), new MeshBasicMaterial({ color: 0xff982e, toneMapped: false }), .7, -.54, .46);
  lamp.castShadow = false;
  set.position.copy(home);
  set.rotation.y = KIOSK.turn;
  scene.add(column, set);
  return { column, set, glass, lamp };
}

// Beats: stomp up through the tear and land with a thud (0.15-1.3), spot the
// kiosk and tread round to it (1.42-1.74), paddle the tiny arms at a keyboard
// they cannot reach (1.8) and jump as the screen locks: AH AH AH (1.9). The
// kiosk swallows the page as it balls up (2.3-2.6), which is one insult too
// many: a stamping, steaming tantrum (2.6-3.05), then rear back (3.17) and
// headbutt the terminal off its column (3.32), watch it go, roar after it
// (3.86) and settle, pleased.
const YEET = keyframes(BASE, [
  [0, { y: -3.7, z: -1.4, ry: .3, s: .3, rx: -.25, nod: -.3, jaw: .7, arm: 1, flail: 1, pupil: .4, tail: .9, swish: .6 }],
  [.15, {}],
  [.6, { y: 1, z: 0, s: .18, rx: -.1 }, 'o'],
  [.9, { y: 0, s: .1, rx: .05, jaw: .3, nod: .05, arm: .5 }, 'i'],
  [.98, { s: -.28, w: .1, rx: .2, jaw: .6, happy: 1, nod: .2, flail: .4, blush: .8 }, 'o'],
  [1.18, { s: .06, w: 0, rx: -.04, jaw: .2, nod: -.05, arm: .15, flail: 0 }],
  [1.3, { s: 0, rx: 0, happy: 0, jaw: 0, blush: .3 }],
  [1.42, { turn: .5, lx: .7, ly: .1, nod: -.1, tilt: .12, pupil: .7 }],
  [1.5, {}],
  [1.74, { ry: .8, turn: .05, tilt: 0, stomp: .5, swish: .8, tail: .7, lx: .2, ly: -.3 }],
  [1.8, { stomp: 0, nod: .22, rx: .2, arm: 1, flail: 1, ly: -.8, pupil: .5 }],
  [LOCKOUT, {}],
  [LOCKOUT + .1, { x: -.25, y: .22, s: .12, rx: -.16, nod: -.2, arm: .6, flail: 0, jaw: .5, pupil: .1, lx: .3, ly: .3 }, 'o'],
  [LOCKOUT + .24, { y: 0, s: -.08 }, 'i'],
  [2.26, { s: 0, rx: 0, nod: -.05, jaw: .3, tilt: -.16, pupil: .5 }],
  [2.46, { tilt: 0, jaw: .7, nod: -.12, pupil: .9, ly: .2 }],
  [2.6, { rx: .22, nod: .1, jaw: 1, brow: 1, arm: 1, flail: 1, stomp: .9, blush: 1, pupil: .2, tail: 1, swish: 1, s: .06 }],
  [2.84, { s: -.135, w: .06, nod: .22, arm: .6, tail: .45, lx: .7 }],
  [3.05, { s: .07, w: 0, rx: -.12, arm: .95, tail: .86 }],
  [3.17, { x: -.15, ry: .95, rx: -.42, nod: -.3, s: .08, arm: .3, flail: 0, stomp: 0, jaw: .2, pupil: 1 }],
  [LANDS, { x: .5, ry: .8, rx: .42, nod: .15, s: -.06, tail: .2, pupil: .3, jaw: 0 }, 'c'],
  [3.39, { x: .44, rx: .31, s: -.11, w: .045, nod: .25, arm: .06, lx: .9, ly: .72 }],
  [3.53, { x: .3, rx: .09, s: .05, w: 0, nod: -.1, arm: .32 }, 'o'],
  [3.66, { rx: 0, nod: -.3, turn: .15, lx: .5, ly: .8, brow: .2, pupil: .8, arm: .2, blush: .4 }],
  [ROAR, { rx: -.2, nod: -.5, jaw: 1, s: .14, arm: 1, flail: 1, brow: .7, lx: .3, ly: .4, pupil: .2, tail: 1.1, swish: .9 }, 'o'],
  [4.09, { jaw: .9, flail: .3, lx: -.65, ly: 0 }],
  [4.29, { ry: .48, turn: -.37, jaw: .07, nod: .13, rx: .035, s: -.044, happy: .95, arm: .24, flail: 0, brow: 0, tail: .25 }],
  [4.53, { x: .1, ry: .25, turn: -.16, jaw: 0, nod: -.08, rx: 0, s: .016, happy: 0, blush: .9, tilt: .17, pupil: .8, lx: 0, tail: .65, swish: .42 }],
  [4.95, { tilt: .07, arm: .1, s: 0, tail: .4 }],
]);

// Leave room for the title above the eyes. The shot widens as the rex
// rears up and closes partway when its feet touch down.
function frameRoar(camera, start, peak, land, settle) {
  const { y, z } = camera.position;
  return (t, shake) => {
    const rise = smooth(range(t, start, peak)) - .52 * smooth(range(t, land, settle));
    camera.position.y = y + 1.88 * rise + shake;
    camera.position.z = z + 4.5 * rise;
  };
}

function createDinoYeet(container, title) {
  const stage = createStage(container);
  const { canvas, scene, camera, glow, renderer, dispose, warm } = stage;
  volcanoStage(stage);
  const rex = createRex(1.12);
  scene.add(rex.root);
  const shadow = blobShadow(scene);
  const halo = new Mesh(new TorusGeometry(2.3, .024, 5, 64), new MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: .3 }));
  scene.add(halo);

  const p = { ...BASE };
  // The track is written with the rex at the centre; `shift` moves the whole
  // act sideways.
  let shift = 0;
  function pose(t) {
    sample(YEET, t, p);
    p.x += shift;
    // Tuck the feet on takeoff and plant them again before the headbutt.
    const leap = arc(t, 2.94, .38);
    p.y += leap * .58;
    p.ll += leap * .8;
    p.rl += leap * .5;
    p.open *= 1 - pulse(t, 1.34, 1.44) - pulse(t, 2.3, 2.38) * .8;
    // Brace for contact, then let the tail catch up with the landing.
    p.open *= 1 - pulse(t, LANDS - .085, LANDS + .118);
    p.rz += wobble(t, LANDS, 15, 7) * .12;
    p.nod -= wobble(t, ROAR, 13, 5) * .12;
    rex.pose(p, t, LANDS);
  }

  // The kiosk stands where the headbutt lands, and the whole act slides
  // across so its screen covers the spot where the page balls up: the
  // overlay's papers lie under the canvas, so the page goes into the screen.
  pose(LANDS);
  rex.root.updateMatrixWorld();
  const home = rex.forehead.getWorldPosition(new Vector3()).add(new Vector3(.4, 0, .34));
  camera.updateMatrixWorld();
  const gather = seenAt(camera, GATHER[0], GATHER[1], home.z);
  const far = seenAt(camera, ...FAR);
  shift = Math.min(KIOSK.x[1], Math.max(KIOSK.x[0], gather.x)) - home.x;
  home.x += shift;
  home.y = Math.min(KIOSK.y[1], Math.max(KIOSK.y[0], gather.y));
  halo.position.set(shift, 2.2, -1.8);

  const maps = kioskTextures(title);
  const { column, set, glass, lamp } = createKiosk(scene, home, maps);
  maps.denied.forEach(map => renderer.initTexture(map));
  const ghostMaterial = new MeshBasicMaterial({ color: 0xffe2b8, transparent: true, opacity: .3, depthWrite: false });
  const ghosts = Array.from({ length: 5 }, () => new Mesh(new BoxGeometry(1.5, 1.2, .9), ghostMaterial));
  scene.add(...ghosts);
  const bubble = new Sprite(new SpriteMaterial({ map: maps.bubble, transparent: true, depthWrite: false, toneMapped: false }));
  bubble.position.set(Math.min(home.x + .05, seenAt(camera, 1, 0, home.z + .5).x - 1.45), home.y + 1.5, home.z + .5);
  scene.add(bubble);

  const textures = dinoTextures();
  const twinkle = new Sprite(new SpriteMaterial({ map: textures.ember, color: 0xff7a2e, transparent: true, depthWrite: false, toneMapped: false }));
  const ripple = new Mesh(new TorusGeometry(1, .04, 4, 40), new MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false, toneMapped: false }));
  const gulp = new Sprite(new SpriteMaterial({ map: textures.ember, color: 0xfff6dc, transparent: true, depthWrite: false, toneMapped: false }));
  gulp.position.set(home.x - .25, home.y, home.z + .6);
  scene.add(twinkle, ripple, gulp);
  const roar = roarRings(scene, camera);

  pose(2.8);
  rex.root.updateMatrixWorld();
  const crown = rex.crown.getWorldPosition(new Vector3());
  const bonk = spray(home.clone().add(new Vector3(-.2, 0, .5)), LANDS - .03, 26, { speed: 3.8, up: .5, depth: 1.4, life: 1.05, size: .34, side: 1, color: KEYCAPS });
  const eruption = [.88, 2.94, ROAR].flatMap(at => spray(new Vector3(shift, .12, .6), at, 26, {
    speed: 3.2, up: 3.8, depth: 1.4, life: 1.05, gravity: 4.8, size: .25, map: textures.ember, color: LAVA,
  }));
  const sparks = spray(new Vector3(home.x, home.y - .6, home.z), LANDS, 12, { speed: 2.2, up: 1.6, depth: .6, life: .7, size: .3, phase: .3, map: textures.ember, color: LAVA });
  const steam = [2.62, 2.78, 2.94].flatMap((at, i) => spray(crown, at, 4, { speed: 1.1, up: 1.9, depth: .3, life: .6, size: .62, gravity: .2, phase: i * .6, map: textures.dust, color: 0xfff6dc }));
  const thud = spray(new Vector3(shift, .2, .9), .93, 14, { speed: 2.6, up: 1.3, depth: .8, life: .85, size: .34, phase: .5 });
  const treads = [1.56, 1.68, 2.66, 2.8, 2.94].flatMap((at, i) => spray(new Vector3(shift + (i % 2 ? 1 : -1) * FOOT_X * 1.12, .1, .9), at, 4, { speed: 1.2, up: .8, depth: .4, life: .5, size: .22, phase: i }));
  const prints = [0, 1, 2, 3].map(i => ({
    at: 4.4 + i * .1, o: new Vector3(shift - .7 + i * .45, 3.9, .8), v: new Vector3((i - 1.5) * .25, .8 + (i % 2) * .3, .2),
    gravity: 0, life: .6, size: .3 + (i % 2) * .08, spin: (i % 2 ? .5 : -.5), map: textures.print, color: LAVA[i % 3],
  }));
  const bits = particles(scene, [...eruption, ...bonk, ...sparks, ...steam, ...thud, ...treads, ...prints], [textures.chip, textures.ember, textures.chip, textures.dust], [...ROCKS, ...LAVA]);

  function flight(t, target) {
    const s = 1 - Math.exp(-Math.max(0, t - LANDS) * 4.6);
    target.lerpVectors(home, far, s);
    target.y += Math.sin(s * Math.PI) * 1.2;
    return target;
  }

  const frame = frameRoar(camera, LANDS, ROAR, 4.22, 4.66);
  function render(t) {
    pose(t);
    const locked = t >= LOCKOUT;
    const thrown = t >= LANDS;
    const wags = (t - LOCKOUT) / WAG;
    glass.material.map = locked ? maps.denied[Math.floor(wags) % 2] : maps.idle;
    lamp.material.color.set(locked ? 0xff4d2e : 0xff982e);
    set.visible = t < 4.02;
    if (!thrown) {
      // It bulges on the page it swallows, and rocks with the finger.
      const swallow = pulse(t, 2.28, 2.6) * .1 + wobble(t, 2.6, 22, 7) * .07;
      set.position.copy(home);
      set.rotation.set(0, KIOSK.turn, locked ? Math.sin(wags * Math.PI) * .035 : 0);
      set.scale.set(1 + swallow, 1 - swallow * .8, 1 + swallow).multiplyScalar(KIOSK.size);
    } else {
      const spin = t - LANDS;
      flight(t, set.position);
      set.rotation.set(spin * 8, KIOSK.turn + spin * 11, spin * 6);
      set.scale.setScalar(KIOSK.size * (1 - range(t, 3.82, 4.02)));
    }
    column.rotation.z = wobble(t, LANDS, 18, 5) * .09;
    ghosts.forEach((ghost, i) => {
      const at = t - (i + 1) * .028;
      ghost.visible = thrown && at > LANDS && t < 3.9;
      flight(at, ghost.position);
      ghost.rotation.copy(set.rotation);
      ghost.scale.setScalar(.8 * (1 - i * .17) * (1 - range(t, 3.6, 3.9)));
    });
    bubble.visible = locked && t < LANDS + .08;
    const said = back(range(t, LOCKOUT, LOCKOUT + .16), 2.2) * (1 - range(t, LANDS - .02, LANDS + .08));
    const beat = 1 + Math.abs(Math.sin(wags * Math.PI)) * .05;
    bubble.scale.set(2.5 * said * beat, 1.4 * said * beat, 1);
    bubble.material.rotation = Math.sin(wags * Math.PI) * .04;
    const flashed = pulse(t, 2.36, 2.62);
    gulp.visible = flashed > 0;
    gulp.scale.setScalar(.4 + flashed * 1.6);
    gulp.material.opacity = flashed * .8;

    const pop = range(t, 3.98, 4.12);
    const fade = 1 - range(t, 4.12, 4.45);
    twinkle.visible = ripple.visible = pop > 0 && fade > 0;
    flight(4, twinkle.position);
    twinkle.scale.setScalar(3.4 * back(pop, 2.4) * fade * (1 + Math.sin(t * 30) * .05));
    twinkle.material.opacity = fade;
    ripple.position.copy(twinkle.position);
    ripple.quaternion.copy(camera.quaternion);
    ripple.scale.setScalar(.2 + (1 - (1 - range(t, 3.98, 4.35)) ** 2) * 2.6);
    ripple.material.opacity = (1 - range(t, 4, 4.35)) * .8;
    roar(t, ROAR, rex);
    drawParticles(bits, t);

    setShadow(shadow, rex);
    const emerge = range(t, .12, 1.55);
    halo.material.opacity = .2 * Math.sin(emerge * Math.PI) + .06;
    halo.scale.setScalar(1 + range(t, .2, 1.5) * .4);
    glow.intensity = 9 + Math.sin(t * 3) * 3 + pulse(t, 3.3, 3.7) * 9 + pulse(t, ROAR, 4.3) * 6;
    const impact = pulse(t, LANDS, 3.6) * .04 + pulse(t, ROAR, 4.3) * .02;
    const quake = pulse(t, .9, 1.2) * .07 + pulse(t, 2.6, 3.05) * .025;
    camera.position.x = .25 + Math.sin(t * 90) * impact;
    frame(t, Math.sin(t * 75) * quake);
    renderer.render(scene, camera);
  }
  return { ready: warm(), canvas, render, dispose() { rex.dispose(); dispose([...maps.list, ...textures.list]); } };
}


const HITS = [1.5, 1.95];
const BURST = 3.05;
const HAT = 3.8;
// The shell splits `split` of the way down from its tip.
const EGG = { rx: 1.16, ry: 1.42, y: 1.44, split: .44 * Math.PI };
const RIM = { y: EGG.y + EGG.ry * Math.cos(EGG.split), r: EGG.rx * Math.sin(EGG.split) };
const SET = 1.25;

// Beats, all inside the egg until the burst: it drops into the nest and thuds
// (0.25-0.9), jolts and cracks on each hit (1.5, 1.95), the cap lifts on two
// eyes that look about (1.95-2.4), the egg rumbles and strains (2.45-3.0),
// then the cap flies off and the rex springs out roaring, arms up (3.05). It
// settles in the shell and the cap comes down on its head as a hat (3.8).
const PR = keyframes(BASE, [
  [0, { y: -.8, s: -.5, w: -.2, arm: .2, tail: 0 }],
  [BURST - .04, {}],
  [3.22, { y: .8, s: .12, w: 0, arm: 1, flail: 1, jaw: 1, nod: -.4, brow: .5, pupil: .2, blush: .8 }, 'o'],
  [3.4, { y: .92, s: .1, lx: .68, ly: .97, tilt: -.08, flail: .35 }, 'o'],
  [3.68, { y: .32, s: -.12, w: .05, jaw: .46, nod: -.15, arm: .46, lx: .2, tilt: .04, flail: 0 }, 'i'],
  [HAT, { y: .36, s: 0, w: 0, jaw: .22, nod: -.02, brow: 0, lx: 0, ly: .85, pupil: .8 }, 'o'],
  [3.91, { nod: .24, s: -.07, happy: 1, arm: .12, jaw: 0 }],
  [4.13, { nod: -.06, s: .02, happy: 0, ly: 0, tilt: .16, wave: 1, arm: .28 }],
  [4.34, { wave: .55, tilt: .11, s: 0 }],
  [4.57, { wave: .98, tilt: -.09, jaw: .1 }],
  [5.1, { wave: 0, arm: .16, tilt: .1, jaw: 0 }],
]);

function createDinoPr(container, title) {
  const stage = createStage(container);
  const { canvas, scene, camera, glow, renderer, dispose, warm } = stage;
  volcanoStage(stage);
  const textures = dinoTextures();

  const speckled = paint(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#67535e';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      ctx.fillStyle = i % 3 ? 'rgba(39,32,44,.7)' : 'rgba(255,135,44,.8)';
      ctx.beginPath();
      ctx.ellipse((i * 97 + 31) % w, (i * 53 + 17) % h, 9 + (i * 7) % 14, 7 + (i * 5) % 9, i, 0, TAU);
      ctx.fill();
    }
  });
  const shellMaterial = new MeshStandardMaterial({ map: speckled, roughness: .5, side: DoubleSide });
  const half = (from, length) => {
    const mesh = new Mesh(new SphereGeometry(1, 30, 16, 0, TAU, from, length), shellMaterial);
    mesh.scale.set(EGG.rx, EGG.ry, EGG.rx);
    mesh.castShadow = true;
    return mesh;
  };
  // Broken edges: a ring of flat shards around each rim, out of step so the
  // two halves mesh while the egg is whole.
  const jagged = (parent, y, flip) => {
    const tooth = new ConeGeometry(.17, .3, 3);
    for (let i = 0; i < 14; i++) {
      const a = (i + (flip ? .5 : 0)) / 14 * TAU;
      const shard = new Mesh(tooth, shellMaterial);
      shard.position.set(Math.sin(a) * RIM.r, y + (flip ? -.13 : .13), Math.cos(a) * RIM.r);
      shard.rotation.set(flip ? Math.PI : 0, a, 0);
      shard.scale.z = .2;
      parent.add(shard);
    }
  };

  // The nest and all in it, sized to fill the frame.
  const set = new Group();
  set.scale.setScalar(SET);
  scene.add(set);
  const egg = new Group();
  set.add(egg);
  const shell = new Group();
  egg.add(shell);
  const lower = half(EGG.split, Math.PI - EGG.split);
  lower.position.y = EGG.y;
  shell.add(lower);
  jagged(shell, RIM.y, false);
  // The cap turns about the middle of its rim, so it lifts like a lid.
  const cap = new Group();
  cap.position.y = RIM.y;
  const dome = half(0, EGG.split);
  dome.position.y = EGG.y - RIM.y;
  cap.add(dome);
  jagged(cap, 0, true);
  shell.add(cap);

  // A crack zigzags across the front under the rim, one stretch per hit.
  const crackMaterial = new MeshBasicMaterial({ color: 0xff9737 });
  const onShell = (phi, theta) => new Vector3(
    EGG.rx * 1.006 * Math.sin(theta) * Math.sin(phi), EGG.y + EGG.ry * Math.cos(theta), EGG.rx * 1.006 * Math.sin(theta) * Math.cos(phi),
  );
  const course = [[-.7, .5], [-.5, .56], [-.3, .49], [-.12, .57], [.06, .5], [.24, .58], [.42, .51], [.6, .57], [.78, .5]]
    .map(([phi, theta]) => onShell(phi, theta * Math.PI));
  const basis = new Matrix4();
  const cracks = course.slice(1).map((to, i) => {
    const from = course[i];
    const along = to.clone().sub(from);
    const piece = new Mesh(new BoxGeometry(along.length() + .03, .035, .02), crackMaterial);
    piece.position.copy(from).add(to).multiplyScalar(.5);
    const outward = piece.position.clone().setY(0).normalize();
    along.normalize();
    piece.quaternion.setFromRotationMatrix(basis.makeBasis(along, outward.clone().cross(along), outward));
    piece.visible = false;
    shell.add(piece);
    return piece;
  });

  // All that shows before the hatch: two eyes in the dark under the lifted cap.
  const peekers = [-1, 1].map(side => {
    const eye = new Group();
    eye.position.set(side * .3, RIM.y + .03, RIM.r - .32);
    const white = new Mesh(new SphereGeometry(.2, 16, 12), new MeshBasicMaterial({ color: 0xfffbea }));
    const pupil = new Mesh(new SphereGeometry(.1, 12, 10), new MeshBasicMaterial({ color: INK }));
    pupil.position.z = .14;
    eye.add(white, pupil);
    egg.add(eye);
    return { eye, pupil };
  });

  const twig = new MeshStandardMaterial({ color: 0x413a49, roughness: .95 });
  const nest = new Mesh(new TorusGeometry(1.42, .24, 7, 20), twig);
  nest.rotation.x = Math.PI / 2;
  nest.scale.z = .8;
  nest.position.y = .2;
  nest.castShadow = true;
  set.add(nest);
  const crystal = new MeshStandardMaterial({ color: 0xe36125, roughness: .8, side: DoubleSide });
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * TAU + .3;
    const blade = new Mesh(new ConeGeometry(.2, 1.1, 4), crystal);
    blade.position.set(Math.sin(a) * 1.75, .34, Math.cos(a) * 1.5);
    blade.rotation.set(Math.cos(a) * 1.1, 0, -Math.sin(a) * 1.1);
    blade.scale.z = .25;
    set.add(blade);
  }

  const label = paint(512, 200, (ctx, w, h) => {
    ctx.fillStyle = '#b5a98f';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.14)' : 'rgba(60,45,25,.12)';
      ctx.fillRect((i * 89) % w, (i * 37) % h, 14 + (i * 7) % 20, 3);
    }
    ctx.textAlign = 'center';
    const carve = (text, y) => {
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fillText(text, w / 2 + 2, y + 2);
      ctx.fillStyle = '#3d3222';
      ctx.fillText(text, w / 2, y);
    };
    ctx.font = `bold 50px ${FONT}`;
    carve('PULL REQUEST', 70);
    ctx.font = `bold 26px ${FONT}`;
    wrap(title.trim(), 440, 2, ctx.font).forEach((line, i) => carve(line, 118 + i * 34));
    ctx.fillStyle = '#d9622b';
    printPath(ctx, 34, 150, 44);
    printPath(ctx, 478, 150, 44);
  });
  const stone = new MeshStandardMaterial({ color: 0x635a6a, roughness: .95 });
  const plaque = new Mesh(new BoxGeometry(2.7, 1.05, .16), [stone, stone, stone, stone, new MeshStandardMaterial({ map: label, roughness: .9 }), stone]);
  plaque.position.set(0, .56, 1.72);
  plaque.rotation.x = -.3;
  plaque.castShadow = true;
  set.add(plaque);

  const rex = createRex(.82);
  rex.hatchling();
  egg.add(rex.root);
  const shadow = blobShadow(scene, .32);
  shadow.scale.set(2.3 * SET, 1.7 * SET, 1);

  const top = new Vector3(0, RIM.y + .3, .3).multiplyScalar(SET);
  const seam = new Vector3(0, RIM.y, RIM.r).multiplyScalar(SET);
  const bits = particles(scene, [
    ...spray(seam, HITS[0], 5, { speed: 1.6, up: 1.6, depth: .6, life: .7, size: .26 }),
    ...spray(seam, HITS[1], 7, { speed: 1.9, up: 1.8, depth: .7, life: .75, size: .3, phase: .4 }),
    ...spray(top, BURST, 32, { speed: 3.6, up: 4.7, depth: 1.7, life: 1.22, size: .32, gravity: 4, map: textures.ember, color: LAVA }),
    ...spray(top, BURST - .02, 36, { speed: 4.2, up: 2.6, depth: 1.6, life: 1.2, size: .46, gravity: 2.8 }),
    ...[0, 1, 2, 3, 4, 5].map(i => ({
      at: 4.05 + i * .15, o: new Vector3((i % 3 - 1) * 1.4, 4.6, .5), v: new Vector3(Math.sin(i * 2.1) * .3, .85, .15),
      gravity: 0, life: .8, size: .28 + (i % 3) * .07, spin: i % 2 ? .5 : -.5, map: textures.print, color: LAVA[i % 3],
    })),
  ], [textures.chip, textures.chip, textures.ember], SHELL);
  const ring = new Mesh(new TorusGeometry(1, .06, 6, 48), new MeshBasicMaterial({ color: 0xffb347, transparent: true, depthWrite: false, toneMapped: false }));
  ring.position.set(0, (RIM.y + 1.2) * SET, -.4);
  const flash = new Sprite(new SpriteMaterial({ map: textures.ember, color: 0xffe2b8, transparent: true, depthWrite: false, toneMapped: false }));
  flash.position.set(0, (RIM.y + .9) * SET, -.9);
  scene.add(ring, flash);
  const roar = roarRings(scene, camera);

  const p = { ...BASE };
  const frame = frameRoar(camera, BURST - .5, BURST + .11, 3.46, 3.98);
  const onHead = new Vector3();
  const headTurn = new Quaternion(), eggTurn = new Quaternion();
  const LID = new Vector3(1, 0, 0), TUMBLE = new Vector3(1, 0, .3).normalize();
  function render(t) {
    const fallIn = range(t, .25, .68);
    const hop = .3 * arc(t, HITS[0], .24) + .45 * arc(t, HITS[1], .3) + .22 * arc(t, BURST, .2);
    const rumble = range(t, 2.45, 3.02) * (t < BURST ? 1 : 0);
    egg.position.set(Math.sin(t * 63) * .04 * rumble, mix(8, 0, fallIn * fallIn) + hop, 0);
    egg.rotation.set(0, 0, wobble(t, .68, 9, 3) * .12 + wobble(t, HITS[0], 14, 5) * .14 - wobble(t, HITS[1], 13, 5) * .17
      + Math.sin(t * 51) * .04 * rumble + wobble(t, BURST, 16, 6) * .05);
    const thud = wobble(t, .68, 16, 6) * .2;
    const strain = smooth(rumble) * .1;
    const pop = wobble(t, BURST, 14, 5) * .16;
    shell.scale.set(1 + thud * .6 + strain * .5 - pop * .4, 1 - thud - strain + pop, 1 + thud * .6 + strain * .5);
    cracks.forEach((piece, i) => { piece.visible = t >= HITS[i < 3 ? 0 : 1] && t < BURST + .5; });

    const peek = smooth(range(t, 1.98, 2.1)) * (1 - smooth(range(t, 2.36, 2.44)));
    const look = Math.sin(range(t, 2.08, 2.36) * TAU);
    peekers.forEach(({ eye, pupil }) => {
      eye.visible = peek > .05 && t < BURST;
      eye.scale.set(1, peek * (1 - pulse(t, 2.2, 2.27) * .9), 1);
      pupil.position.x = look * .07;
    });

    sample(PR, t, p);
    p.y += arc(t, BURST, .59) * .28;
    p.rz += .16 * wobble(t, BURST, 12, 5);
    p.tilt += .09 * wobble(t, HAT, 14, 6);
    rex.root.visible = t > BURST - .04;
    rex.pose(p, t);

    // The cap rattles on each hit, lifts on the peeking eyes, then flies off
    // with the burst and comes down on the head, where it stays.
    const opened = t >= BURST;
    if (!opened) {
      const rattle = pulse(t, HITS[0], HITS[0] + .2) * .08 + pulse(t, HITS[1], HITS[1] + .12) * .1 + Math.abs(Math.sin(t * 40)) * .05 * rumble;
      cap.position.set(0, RIM.y + rattle + peek * .34, -peek * .1);
      cap.quaternion.setFromAxisAngle(LID, -peek * .3 - rattle * .6);
      cap.scale.setScalar(1);
    } else {
      egg.updateMatrixWorld();
      egg.worldToLocal(rex.crown.getWorldPosition(onHead));
      onHead.y -= .08;
      rex.head.getWorldQuaternion(headTurn).premultiply(egg.getWorldQuaternion(eggTurn).invert());
      const u = range(t, BURST, HAT);
      const settle = smooth(range(t, HAT - .25, HAT));
      cap.position.set(mix(Math.sin(u * 2.4) * .9, onHead.x, settle), mix(RIM.y + 4 * u * (1 - u) * 2.4 + u * 1.6, onHead.y, settle), mix(-u * .5, onHead.z, settle));
      cap.quaternion.setFromAxisAngle(TUMBLE, (1 - settle) * u * 9).slerp(headTurn, settle);
      cap.rotateX(-.42 * settle + wobble(t, HAT, 14, 6) * .2);
      cap.scale.setScalar(mix(1, .7, smooth(range(t, BURST + .1, HAT))));
    }

    const blast = range(t, BURST - .02, BURST + .6);
    ring.visible = blast > 0 && blast < 1;
    ring.quaternion.copy(camera.quaternion);
    ring.scale.setScalar(.3 + (1 - (1 - blast) ** 2) * 3.6);
    ring.material.opacity = (1 - blast) * .9;
    const shine = clamp(Math.exp(-(t - BURST) * 6) * 1.6) * (t > BURST - .02 ? 1 : 0);
    flash.visible = shine > .02;
    flash.scale.setScalar(2 + shine * 4);
    flash.material.opacity = clamp(shine) * .7;
    roar(t, BURST + .08, rex);
    drawParticles(bits, t);

    shadow.position.set(egg.position.x * SET, .01, .2);
    shadow.material.opacity = .32 * fallIn * (1 - clamp(egg.position.y / 2) * .6);
    const shake = Math.exp(-Math.max(0, t - BURST) * 9) * (t > BURST ? 1 : 0) + Math.exp(-Math.max(0, t - .68) * 12) * (t > .68 ? .5 : 0);
    glow.intensity = 9 + Math.sin(t * 3) * 2 + shine * 7;
    glow.position.set(0, (RIM.y + 2.2) * SET, -.6);
    camera.position.x = .25 + Math.sin(t * 97) * shake * .08;
    frame(t, Math.cos(t * 83) * shake * .06);
    renderer.render(scene, camera);
  }
  return { ready: warm(), canvas, render, dispose() { rex.dispose(); dispose([speckled, label, ...textures.list]); } };
}


export default {
  factory: (container, options) => createFactory(container, factorySkin, options),
  look: {
    words: { yeet: 'BONK! RAWR~', pr: 'PR HATCHED!' },
    background: 'radial-gradient(ellipse at 50% 86%,light-dark(#ffc58b,#a64223),light-dark(#ebd9cc,#39212b) 46%,light-dark(#d4c7c4,#100f18) 90%)',
    ink: 'light-dark(#3d2630,#ffead5)',
    glow: '0 0 48px light-dark(#ff9c5370,#ff752a90)',
    flash: 'light-dark(#a3370a,#ffc777)',
    flashGlow: 'light-dark(#cf492480,#ff752a90)',
  },
  yeet: createDinoYeet,
  pr: createDinoPr,
};
