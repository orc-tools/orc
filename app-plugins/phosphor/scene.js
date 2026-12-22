// Gary catches the gathered page on a floppy and skims it into the drive.
// Sheila stamps Enter and sends a paper plane out through the monitor.
// Both performances run on the host's clock, including seeks and replays.
import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Float32BufferAttribute,
  MeshBasicMaterial, PlaneGeometry, RepeatWrapping, TorusGeometry, Vector3,
} from 'three';
import { createStage, mix, out, pulse, range, smooth, wobble } from '../../ui/yeet/stage.js';
import {
  arc, contactShadow, createFlecks, fling, keyframes, keysV, paint, sample, wrap,
} from '../../ui/yeet/cast.js';
import { createFactory } from '../../ui/yeet/factory.js';
import factorySkin from './factory.js';
import {
  add, cable, createHacker, createKeyboard, ENTER, gold, group, ink, lit, matte, panel, phosphor,
} from './hacker.js';

const RELEASE = 3.32, INSERT = 3.92, STRIKE = 3.05;
const TAU = Math.PI * 2;
const CRT_ANGLE = -.38;
const PAPER = '#caffd5', BLACK = '#060d08';
const mono = size => `bold ${size}px "JetBrains Mono", monospace`;

function backdrop(scene, lands) {
  // Fade the grid into the horizon. Its light follows the strike or the
  // disk landing, so the floor stays under the characters' feet.
  const grid = paint(1024, 512, (ctx, w, h) => {
    const fade = ctx.createLinearGradient(0, 0, 0, h);
    fade.addColorStop(0, 'transparent');
    fade.addColorStop(.61, phosphor);
    fade.addColorStop(1, 'transparent');
    ctx.strokeStyle = fade;
    ctx.lineWidth = 2.4;
    for (let x = 0; x <= w; x += 48) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 0; y <= h; y += 48) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  });
  const floor = add(scene, new PlaneGeometry(20, 10), new MeshBasicMaterial({
    map: grid, transparent: true, depthWrite: false, toneMapped: false,
  }), 1, -.14, -1.5);
  floor.rotation.x = -Math.PI / 2;

  // Leave a clear centre behind the cast. Only the texture coordinates move.
  const tile = paint(768, 768, ctx => {
    ctx.fillStyle = '#24c765';
    ctx.font = mono(22);
    const glyphs = '01A37F25E6C48B9D';
    for (let col = 0; col < 24; col++) {
      for (let i = 0; i < 11; i++) {
        ctx.globalAlpha = (1 - i / 11) * .74;
        ctx.fillText(glyphs[(i * 5 + col * 11) % 16], 32 * col, (col * 293 + 768 - i * 24) % 768);
      }
    }
  });
  tile.wrapT = RepeatWrapping;
  const material = new MeshBasicMaterial({ map: tile, transparent: true, depthWrite: false, toneMapped: false });
  for (const side of [-1, 1]) {
    add(scene, new PlaneGeometry(8, 10), material, .95 + side * 6.5, 4.86, -2);
  }
  return t => {
    tile.offset.y = t * .1;
    floor.material.opacity = .52 + .28 * pulse(t, lands, lands + .65);
  };
}

// Keep the live action, including queueing, in frame on narrow stages.
// The prompt is one prepainted line at a fixed depth in the camera.
const promptInk = 'light-dark(#116436,#83ff9e)';
function prompt(container, scene, camera, word, lands) {
  const probe = document.createElement('span');
  probe.style.color = promptInk;
  container.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const map = paint(1536, 192, (ctx, width, height) => {
    const line = '> ' + word + '_';
    ctx.font = mono(136);
    const size = Math.min(136, Math.floor(136 * (width - 32) / ctx.measureText(line).width));
    ctx.font = mono(size);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(line, width / 2, height / 2);
  });
  const height = 2 * Math.tan(camera.fov * Math.PI / 360);
  const width = height * Math.min(.96, camera.aspect * .92);
  const material = new MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  scene.add(camera);
  const line = add(camera, new PlaneGeometry(width, width / 8), material, 0, 0, -1);
  line.renderOrder = 10;
  return t => {
    const progress = out(range(t, lands, lands + .22));
    material.opacity = progress * (1 - smooth(range(t, 4.22, 4.52)));
    line.visible = material.opacity > 0;
    line.position.y = (.346 + .023 * progress) * height;
  };
}

function screen(title, pr, active) {
  const map = paint(512, 320, (ctx, w, h) => {
    ctx.fillStyle = BLACK;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = phosphor;
    ctx.font = mono(42);
    ctx.fillText(pr ? '> pull request' : '> merge', 26, 63);
    ctx.fillStyle = PAPER;
    ctx.font = mono(31);
    wrap(title, 468, 2, ctx.font).forEach((line, i) => ctx.fillText(line, 26, 133 + i * 40, 460));
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = active ? phosphor : '#224b2a';
      ctx.fillRect(28 + 19 * i, 236, 14, 32);
    }
  });
  return new MeshBasicMaterial({ map, toneMapped: false });
}

// The slot and the face of the tube are the destinations of the two acts.
function terminal(scene, title, pr) {
  const stand = group(scene, 2.91, 0, -.61);
  stand.rotation.y = CRT_ANGLE;
  const casing = matte(0x416066), edge = matte(0x8da8a4), dark = matte(ink);
  add(stand, new CylinderGeometry(.59, .69, .14, 32), dark, 0, .08);
  add(stand, new CylinderGeometry(.265, .35, 1, 24), casing, 0, .59);
  cable(stand, dark, .052, [.48, 1.33, -.52], [1.95, .045, -.73], [.4, .085, -.21]);
  const crt = group(stand, 0, 1.023);
  add(crt, panel(1.78, 1.396, .8, .18), casing, 0, .805, -.38);
  add(crt, panel(2.086, 1.76, .53, .22), edge, 0, .834, .186);
  add(crt, panel(1.909, 1.34, .076, .158), dark, 0, .989, .47);
  const screens = [false, true].map(active =>
    add(crt, new PlaneGeometry(1.757, 1.099), screen(title, pr, active), 0, .988, .523));
  const slot = add(crt, panel(1.066, .08, .03, .04), dark, -.183, .142, .462);
  const lamp = add(crt, panel(.163, .072, .022, .036), lit(gold), .738, .142, .462);
  const arrival = pr ? STRIKE : INSERT;
  const progress = add(crt, new BoxGeometry(1, .11, .006), lit(phosphor), 0, .672, .53);
  return {
    slot: slot.getWorldPosition(new Vector3()),
    glass: screens[0].getWorldPosition(new Vector3()),
    update(t) {
      const beat = wobble(t, arrival, 17, 6);
      crt.rotation.x = -.07 * beat;
      crt.scale.y = 1 - .058 * beat;
      screens[0].visible = t < arrival;
      screens[1].visible = !screens[0].visible;
      lamp.material.color.set(t < arrival ? gold : phosphor);
      progress.visible = t < arrival;
      progress.scale.x = 1.54 * Math.min(.93, .085 + Math.floor(t * 8) / 24);
      progress.position.x = -.78 + progress.scale.x / 2;
    },
  };
}

function sparkles(scene) {
  const pieces = createFlecks(scene, 26, [{
    geometry: new BoxGeometry(1, 1, 1), materials: [lit(gold), lit(0xd0ffe6), lit(phosphor)], size: .075,
  }]);
  return (age, point) => fling(pieces, age, point, 3.5, .73, 2.9, .82);
}

const carry = new Vector3(.064, .335, .078);

function floppy(scene, slot, burst, releasePoint) {
  const disk = group(scene);
  const shell = matte(0x28475c), label = matte(0xebf3d8);
  add(disk, panel(.848, .85, .086, .07), shell);
  add(disk, panel(.45, .28, .02, .02), matte(0x97bcc5), -.038, .279, .059);
  add(disk, new BoxGeometry(.089, .192, .018), shell, .072, .283, .084);
  add(disk, panel(.665, .382, .014, .034), label, 0, -.188, .057);
  add(disk, new BoxGeometry(.655, .083, .02), lit(gold), 0, -.334, .077);
  for (const y of [-.09, -.184]) add(disk, new BoxGeometry(.486, .025, .02), shell, 0, y, .079);
  const launch = releasePoint.clone().add(carry);
  const intoDrive = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), CRT_ANGLE);
  const end = slot.clone().addScaledVector(intoDrive, -.5);
  return (t, hand) => {
    disk.visible = t > 2.16 && t < INSERT + .12;
    const u = range(t, RELEASE, INSERT);
    if (t <= RELEASE) {
      disk.position.copy(hand).addScaledVector(carry, smooth(range(t, 2.16, 2.37)));
      disk.scale.setScalar(out(range(t, 2.16, 2.36)));
      disk.rotation.set(-.18 - 1.1 * smooth(range(t, 2.63, 3.13)), -.19, -.36 + .52 * smooth(range(t, 2.28, 2.69)), 'YXZ');
    } else {
      disk.position.lerpVectors(launch, end, u);
      disk.position.y += arc(t, RELEASE, INSERT - RELEASE) * .56;
      disk.position.z += Math.sin(u * Math.PI) * .9;
      disk.position.addScaledVector(intoDrive, range(t, INSERT, INSERT + .12) * 1.01);
      disk.rotation.set(mix(-1.28, -Math.PI / 2, u), mix(-.19, CRT_ANGLE, u), mix(.16, -TAU, u), 'YXZ');
      disk.scale.setScalar(1);
    }
    burst(t - INSERT, slot);
  };
}

function paperPlane(scene, glass, burst) {
  const plane = group(scene);
  const paper = matte(0xd3ffea), fold = matte(0x5cbaa1);
  for (const side of [-1, 1]) {
    const wing = new BufferGeometry();
    wing.setAttribute('position', new Float32BufferAttribute([
      .59, 0, 0, -.4, 0, side * .065, -.51, .045, side * .47,
      .59, 0, 0, -.4, 0, side * .065, -.4, -.225, 0,
    ], 3));
    wing.computeVertexNormals();
    wing.addGroup(0, 3, 0);
    wing.addGroup(3, 3, 1);
    paper.side = fold.side = DoubleSide;
    add(plane, wing, [paper, fold]);
  }
  const flight = new CatmullRomCurve3([
    glass, new Vector3(3.35, 2.72, 1.06), new Vector3(2.14, 1.85, 2.82),
    new Vector3(-.1, 1.8, 3.44), new Vector3(-4.94, 3.36, 3.81),
  ]);
  const direction = new Vector3();
  return t => {
    plane.visible = t > STRIKE && t < 4.49;
    if (plane.visible) {
      const u = range(t, STRIKE, 4.49);
      flight.getPoint(u, plane.position);
      flight.getTangent(u, direction);
      plane.rotation.set(-.38 - .62 * pulse(t, STRIKE, 3.99),
        -Math.atan2(direction.z, direction.x), Math.asin(direction.y), 'YZX');
    }
    plane.scale.setScalar(out(range(t, STRIKE, 3.38)));
    burst(t - STRIKE, glass);
  };
}

const typing = {
  shift: 0, sink: .04, lean: .118, twist: .08, side: 0, nod: .22, tilt: 0, turn: 0,
  gaze: 0, grin: 0, brow: 0, jump: 0, kick: 0,
};

// Eyes lead the turn. The catching arm gives under the weight, winds
// across the chest, then opens as the hips turn toward the drive.
const merge = keyframes(typing, [
  [0, {}], [.55, { turn: -.14, nod: .34 }], [.92, { gaze: 1, brow: .6 }],
  [1.18, { turn: .52, lean: .03, nod: -.06, tilt: -.11 }],
  [1.58, { turn: 0, gaze: -.3, nod: .27, lean: .17, sink: .1 }],
  [1.89, { gaze: 1, brow: .9 }], [2.19, { shift: .06, twist: .225, turn: .35, lean: -.08, nod: -.16, tilt: .12 }],
  [2.36, { sink: .19, lean: .08, nod: .01, brow: .15, side: -.02 }, 'o'],
  [2.66, { shift: 0, sink: 0, turn: .24, nod: .11, tilt: -.14, grin: .58, brow: .88 }],
  [2.89, { gaze: .89, turn: .5, grin: .15 }],
  [3.09, { shift: -.19, twist: -.51, turn: .86, sink: .23, side: .16, lean: .155, nod: .01 }],
  [RELEASE, { shift: .18, twist: .51, turn: .25, sink: .065, lean: .01, side: -.17, nod: -.14, grin: .65 }, 'i'],
  [3.51, { shift: .196, twist: .68, turn: .28, sink: .14, lean: .165, nod: -.19, kick: .54 }, 'o'],
  [3.94, { kick: 0, tilt: -.07, turn: .47, twist: .41, nod: .35, lean: .02, side: -.05, sink: .085 }],
  [4.16, { shift: -.034, gaze: 0, turn: -.15, nod: -.16, twist: .1, side: .046, grin: 1, brow: 1 }],
  [4.35, { tilt: .12, nod: -.018, sink: .04 }],
  [4.58, { tilt: .1, grin: .58 }], [4.95, typing],
]);

// Sheila checks the monitor, raises her gauntlet, strikes Enter, then
// jumps clear of the keyboard and tracks the plane as it banks past her.
const opening = keyframes(typing, [
  [0, {}], [.42, { turn: .3, tilt: .045, gaze: .87 }], [.84, { turn: -.17, gaze: -.73, nod: .34 }],
  [1.14, { shift: -.076, twist: -.08, lean: .21, sink: .14, nod: .21 }],
  [1.42, { turn: .58, gaze: 1, nod: -.07, brow: 1, lean: -.06, twist: .16, tilt: -.16, sink: .03 }],
  [1.89, { lean: .08, tilt: 0, turn: .32, nod: .025 }],
  [2.2, { turn: .05, gaze: -.52, lean: .23, sink: .117, nod: .29, grin: .24 }],
  [2.38, { gaze: -1, turn: -.3, tilt: .084 }],
  [2.76, { shift: -.087, lean: -.155, turn: -.265, twist: .24, nod: .23, side: -.124, sink: 0, brow: .78 }],
  [2.89, { turn: -.49, tilt: -.122, brow: 0 }],
  [STRIKE, { shift: -.15, sink: .263, lean: .31, twist: .21, side: .19, nod: .29 }, 'c'],
  [3.18, { sink: .28, gaze: 1, turn: .12, nod: -.15 }],
  [3.32, { shift: .015, sink: .03, lean: -.06, side: -.08, nod: -.14, turn: .46, grin: 1, brow: .94 }],
  [3.62, { twist: .32, side: -.112, lean: -.17, turn: .47, tilt: .175, nod: .18, sink: .065 }],
  [3.89, { shift: .12, sink: .237, lean: .085, twist: .15, side: -.1, tilt: 0, turn: .33, nod: .16 }, 'i'],
  [4.21, { shift: -.04, turn: -.61, gaze: -1, twist: -.21, sink: .04, lean: .035, side: .07, nod: -.085 }],
  [4.54, { turn: .16, gaze: 0, grin: .72, tilt: -.18, brow: .43 }],
  [5.1, typing],
]);

// Each gesture leaves the keyboard and returns to it. The first and last
// keys specify how long to blend with the moving typing targets.
const handsMerge = [
  [[2.52, -.39, 1.78, .8], [2.99, -.98, 1.51, .22], [3.37, -1.11, 1.23, -.21],
    [3.88, -.76, 1.52, .22], [4.2, -.687, 2.948, .89, out], [4.386, -1.07, 3.18, .67],
    [4.66, -.92, 1.94, .41], [4.9, -.37, 1.75, .74]],
  [[1.79, .47, 1.734, .89], [2.23, 1.44, 2.25, .69, out], [2.4, 1.39, 1.73, .75],
    [2.63, 1.17, 1.79, .93], [2.81, 1.15, 1.6, .95], [2.96, .34, 1.218, 1.08], [3.069, -.36, 1.22, 1.05],
    [RELEASE, 1.385, 1.656, .66, u => u * u], [3.52, 1.635, 1.94, .375, out],
    [3.86, 1.08, 1.46, .55], [4.29, .692, 1.33, .265], [4.72, .65, 1.539, .406], [4.95, .42, 1.74, .81]],
];
const handsPr = [
  [[2.25, -.39, 1.73, .785], [2.53, -1.186, 2.034, .55], [2.803, -1.2, 2.963, .35, out],
    [2.86, -1.18, 3.046, .383], [STRIKE, ...ENTER.toArray(), u => u ** 3], [3.14, ...ENTER.toArray()],
    [3.35, -1.29, 2.194, .327, out], [3.595, -1.175, 3.655, .153], [3.911, -.96, 1.53, .36],
    [4.317, -1.263, 2.07, .381], [4.79, -.76, 1.4, .26], [5.1, -.354, 1.74, .81]],
  [[2.49, .441, 1.74, .78], [2.822, 1.156, 1.88, .59], [STRIKE, 1.063, 1.57, .41],
    [3.53, 1.39, 2.525, .38, out], [3.84, 1.36, 2.04, .556], [4.14, .75, 1.43, .434],
    [4.68, .714, 1.448, .337], [5.1, .428, 1.75, .75]],
];

function createSendOff(container, title, pr, word) {
  const { scene, camera, glow, canvas, renderer, warm, dispose } = createStage(container);
  const body = pr ? opening : merge;
  const tracks = pr ? handsPr : handsMerge;
  const hands = tracks.map(() => ({ point: new Vector3() }));
  const p = {}, lag = {};
  const perform = createHacker(scene, pr);
  const keyboard = createKeyboard(scene);
  const crt = terminal(scene, title, pr);
  const shadow = contactShadow(scene, .38);
  const base = group(scene);
  add(base, new CylinderGeometry(1.335, 1.39, .12, 48), matte(ink), 0, -.07);
  add(base, new TorusGeometry(1.27, .015, 6, 60), lit(phosphor)).rotation.x = Math.PI / 2;
  glow.color.set(phosphor);
  glow.position.set(.79, 2.58, -1.76);

  function pose(t) {
    sample(body, t, p);
    sample(body, Math.max(0, t - .105), lag);
    const lift = pr ? arc(t, 3.26, .585) : 0;
    p.jump = lift * .339;
    p.kick += lift;
    let typing = 0;
    hands.forEach((hand, side) => {
      const track = tracks[side];
      const reach = smooth(range(t, track[0][0], track[1][0])) - smooth(range(t, track.at(-2)[0], track.at(-1)[0]));
      keysV(t, track, hand.point);
      hand.typing = 1 - reach;
      typing += hand.typing * .5;
      const fist = pr && !side ? pulse(t, 2.37, 4.053) : 0;
      hand.curl = .96 * fist;
      hand.pitch = pr ? -.53 * fist : side ? -.28 * reach : -1.1 * pulse(t, 3.924, 4.66);
    });
    p.nod += typing * .048 * Math.sin(t * 12);
    p.sink += typing * .014 * (1 + Math.sin(t * 15));
    const press = pr ? smooth(range(t, 2.99, STRIKE)) * (1 - smooth(range(t, 3.14, 3.2))) : 0;
    const retract = pr
      ? smooth(range(t, 3.19, 3.5)) - smooth(range(t, 4.53, 4.87))
      : smooth(range(t, 2.61, 2.94)) - smooth(range(t, 4.42, 4.79));
    keyboard(t, hands, press, retract);
    perform(p, lag, hands, t);
  }

  // Sample the release once, so a skipped frame cannot detach the disk.
  pose(RELEASE);
  const burst = sparkles(scene);
  const prop = pr ? paperPlane(scene, crt.glass, burst) : floppy(scene, crt.slot, burst, hands[1].point);
  const lands = pr ? STRIKE : RELEASE;
  const moveBackdrop = backdrop(scene, lands);
  const caption = prompt(container, scene, camera, word, lands);
  const wide = camera.aspect > 1;
  function render(t) {
    pose(t);
    moveBackdrop(t);
    crt.update(t);
    prop(t, hands[1].point);
    shadow.scale.set(1.03 - p.jump, .73 - p.jump * .6, 1);
    shadow.material.opacity = .44 - p.jump * .77;
    shadow.position.x = p.shift;
    glow.intensity = 6 + 5 * pulse(t, lands, lands + .65);
    caption(t);
    // Leave room for the live caption above the action. Fit the
    // whole desk by width on phones and by height on larger stages.
    const room = smooth(range(t, lands - .43, lands + .28)) - smooth(range(t, 4.43, 4.95));
    const distance = Math.max(8.34 + room * 1.61, 9.97 / camera.aspect);
    camera.position.set(.36 + .83 * pulse(t, 0, lands), 3.41 + .39 * room, distance);
    camera.lookAt(1.073, 1.875 + (wide ? .648 : .42) * room, 0);
    renderer.render(scene, camera);
  }
  return { ready: warm(), canvas, render, dispose };
}

export default {
  factory: (container, options) => createFactory(container, factorySkin, options),
  yeet: (container, title, word) => createSendOff(container, title, false, word ?? 'Merging'),
  pr: (container, title, word) => createSendOff(container, title, true, word ?? 'Opening PR'),
  look: {
    drawsWord: true,
    words: { yeet: 'Merging', pr: 'Opening PR' },
    background: 'radial-gradient(ellipse at 50% 58%,light-dark(#fcfbf2,#16351e) 0%,light-dark(#f4f2e4,#0a160d) 56%,light-dark(#d9ebd5,#060d08) 100%)',
    ink: promptInk,
    glow: '0 0 0 transparent',
    flash: 'transparent',
    flashGlow: 'transparent',
  },
};
