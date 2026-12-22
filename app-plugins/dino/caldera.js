import {
  AdditiveBlending, DirectionalLight, OrthographicCamera, Sprite, SpriteMaterial, TextureLoader, Vector3,
} from 'three';
import { clamp, createStage, mix, pulse, smooth, wobble } from '../../ui/yeet/stage.js';
import { keyframes, paint, sample } from '../../ui/yeet/cast.js';
import { BASE, createRex, volcanoStage } from './rex.js';
import { volcanicBackdrop } from './caldera-effects.js';

// The foot of the ledge in the painting sits 14% above the bottom. Only
// render the lower 56% of the panorama. The rest of the sky stays in CSS.
const HEIGHT = 11, WIDTH = HEIGHT * 16 / 9;
const VIEW = HEIGHT * .56;
const ANCHOR = .757, X = WIDTH * ANCHOR, Y = HEIGHT * .14;

// The eyes find the viewer before the head turns. A dip winds up the
// greeting, then two short paw beats and a longer pause before the sneeze.
export const PUFF = 5.23;
const REST = { ...BASE, ry: -.91, turn: -.116, nod: -.104, tilt: .094, arm: .1, swish: .49, pupil: .52, brow: .1 };
const LEDGE = keyframes(REST, [
  [0, {}], [.82, {}],
  [1.04, { lx: .92, ly: .28, pupil: .78 }],
  [1.49, { turn: .34, tilt: .26, nod: -.16, lx: .38, arm: .18 }],
  [1.82, { s: -.038, nod: .04, rx: .05, arm: .02, tail: .76 }],
  [2.1, { s: .025, nod: -.17, rx: -.04, rz: -.064, wave: 1, tilt: .09, jaw: .14, lx: .14 }, 'o'],
  [2.44, { s: 0, wave: .61, tilt: .18, jaw: .08 }],
  [2.76, { wave: .99, nod: -.09, tilt: .1, jaw: .15 }],
  [3.01, { wave: .65, tilt: .2, jaw: .05 }],
  [3.46, { wave: 0, rx: 0, rz: 0, arm: .16, jaw: 0, nod: -.045, tail: .36, lx: -.6, ly: 0 }],
  [4, REST],
  [4.42, { nod: -.025, s: -.018, brow: .21 }],
  [5.09, { rx: -.06, nod: -.26, s: .021, arm: .25, tail: .68, brow: .57, ly: .44 }],
  [PUFF + .12, { s: -.055, rx: .1, nod: .13, arm: .46, jaw: .24, tail: .15, ly: 0 }, 'o'],
  [5.76, { s: .012, rx: -.024, nod: -.07, jaw: .015, brow: 0, arm: .15, tail: .43 }],
  [6.13, { lx: -.63, ly: .84, s: 0, rx: 0, pupil: .85, jaw: 0 }],
  [6.74, { turn: -.33, nod: -.24, tilt: -.085, lx: -.27, ly: .45, arm: .08 }],
  [7.46, { tilt: -.15, ly: .15 }],
  [7.86, { lx: .4, ly: -.34 }],
  [8.83, REST], [10, REST],
]);

// Petted: eyes shut in a squint, head up into the hand, tail high.
const PETTED = { ...REST, bliss: 1, nod: -.1, turn: .1, tilt: .3, tail: .8, swish: .75, blush: 1, arm: .4 };
// One pat lasts this long, however short the press.
const PAT = 1.2;
const reach = x => Math.max(-1, Math.min(1, x));

// What the rex does of its own accord and how it takes a hand. `hit()` gives
// its touch ovals as fractions of the canvas, head first.
export function createPet(hit) {
  let now = 0, paused = 0, held = false, patUntil = -1, warmth = 0, wag = 0;
  const aim = { x: 0, y: 0 }, lean = { x: 0, y: 0 };
  const petted = () => held || now < patUntil;
  return {
    hit, petted,
    // `point` is where the hand is, as fractions of the canvas. A pat from the
    // keyboard has none and lands square on the head.
    pet(point) {
      if (!held) patUntil = now + PAT;
      held = true;
      const [head] = hit();
      aim.x = point ? reach((point.x - head.x) / head.w) : 0;
      aim.y = point ? reach((point.y - head.y) / head.h) : 0;
    },
    release() { held = false; },
    // Moves on to `seconds`, poses it for the ten-second loop and returns how
    // far into the loop that is. The loop stands still under a hand once any
    // sneeze has finished.
    idle(seconds, pose) {
      const step = Math.min(.1, Math.max(0, seconds - now));
      now = seconds;
      warmth = clamp(warmth + (petted() ? step / .2 : -step / .6));
      if (warmth) {
        const at = (seconds - paused) % 10;
        if (at < 4.2 || at > 6.4) paused += step;
        wag += step * 2.4 * warmth;
        for (const axis of ['x', 'y']) lean[axis] += (aim[axis] - lean[axis]) * Math.min(1, step * 9);
      }
      const t = (seconds - paused) % 10;
      sample(LEDGE, t, pose);
      pose.nod += .027 * Math.sin(seconds * 2.6) + .09 * wobble(t, PUFF + .12);
      pose.arm += .04 * Math.cos(seconds * 2.6);
      pose.open -= pulse(t, 1.64, 1.86) + pulse(t, 5.14, 5.56) + pulse(t, 7.63, 7.86);
      return t;
    },
    enjoy(pose) {
      pose.wag = wag;
      if (!warmth) return;
      const amount = smooth(warmth);
      for (const key in PETTED) if (key !== 'wag') pose[key] = mix(pose[key], PETTED[key], amount);
      pose.turn += .28 * lean.x * amount;
      pose.tilt += .1 * lean.x * amount;
      pose.nod += .14 * lean.y * amount;
    },
  };
}

// What it does about the things around it. `mood` is {look, awe, hopped}: what
// it watches, as fractions of the canvas, how much of an eruption it sees, and
// when it last had something to hop for.
function createHeed(hit) {
  const watch = { turn: 0, nod: 0, tilt: 0, lx: 0, ly: 0 };
  let now = 0, heed = 0;
  return (seconds, { look, awe, hopped }, pose) => {
    const step = Math.min(.1, Math.max(0, seconds - now));
    now = seconds;
    heed += ((look ? 1 : 0) - heed) * (1 - Math.exp(-step * 5));
    if (look) {
      const [{ x, y }] = hit(), across = look.x - x, down = look.y - y, ease = 1 - Math.exp(-step * 6.5);
      const turn = Math.max(-.62, Math.min(.7, -.05 + across * 1.5));
      const wanted = { turn, tilt: .05 + turn * .2, nod: Math.max(-.42, Math.min(.3, -.12 + down * .5)),
        lx: Math.max(-1, Math.min(1, across * 2.6)), ly: Math.max(-.6, Math.min(1, -down * 1.4)) };
      for (const key in watch) watch[key] += (wanted[key] - watch[key]) * ease;
    }
    const heeding = smooth(clamp(heed));
    for (const key in watch) pose[key] = mix(pose[key], watch[key], heeding);
    pose.wave *= 1 - heeding;
    for (const [key, much] of [['jaw', .32], ['brow', .6], ['pupil', .9], ['tail', .8], ['arm', .5]]) pose[key] = mix(pose[key], much, awe);
    // Two hops, the second lower.
    const since = seconds - hopped;
    if (since <= 0 || since >= 1.5) return;
    const hop = since % .5 / .5;
    pose.y += Math.sin(Math.PI * hop) * .5 * (1 - since / 2);
    pose.s += hop < .12 || hop > .9 ? -.07 : .04;
    Object.assign(pose, { happy: 1, arm: 1, jaw: .35 });
  };
}

function breath(scene, rex) {
  const glow = paint(32, 32, ctx => {
    const light = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    light.addColorStop(0, '#fffde4');
    light.addColorStop(.22, '#ffa332');
    light.addColorStop(1, 'rgba(255,58,3,0)');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 32, 32);
  });
  const sparks = Array.from({ length: 14 }, () => {
    const spark = new Sprite(new SpriteMaterial({
      map: glow, blending: AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
    }));
    spark.visible = false;
    scene.add(spark);
    return { spark, origin: spark.position.clone() };
  });
  return t => {
    sparks.forEach(({ spark, origin }, i) => {
      const age = t - PUFF - .028 * i;
      // Once a spark leaves the nose it drifts freely as the head lifts.
      const alive = age > 0 && age < 1.12;
      if (alive && !spark.visible) rex.nostrils[i % 2].getWorldPosition(origin);
      spark.visible = alive;
      if (!alive) return;
      spark.position.copy(origin);
      spark.position.x -= age * (1.01 + .32 * Math.sin(i * 11));
      spark.position.y += age * (.45 + .26 * Math.cos(i * 14)) + age * age * .67;
      spark.position.z += age * .4;
      spark.scale.setScalar((.11 + i % 3 * .053) * (1 - age * .47));
      spark.material.opacity = pulse(age, 0, 1.12);
    });
  };
}

// The rex on its ledge. With `atlas` it stands in front of the lava currents
// drawn from that, and with `follows` it keeps to the size of its host.
export function ledge(stage, { atlas, follows = Boolean(atlas) } = {}) {
  const { scene, renderer, floor, key, glow } = stage;
  volcanoStage(stage);
  renderer.shadowMap.enabled = false;
  key.castShadow = false;
  floor.visible = false;
  const camera = new OrthographicCamera(-X, WIDTH - X, VIEW - Y, -Y, .1, 40);
  camera.position.set(0, 2, 14);
  camera.lookAt(0, 0, 0);
  // Short windows compress the painting. Keep the rex proportional and pin its
  // feet at the same horizontal fraction as the still background layer.
  const host = stage.canvas.parentElement;
  const ratio = renderer.getPixelRatio();
  function resize() {
    // ResizeObserver can report fractional CSS sizes. Use the same rounded
    // client dimensions as the initial frame to avoid dropping a pixel.
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const span = VIEW * width / height;
    camera.left = -span * ANCHOR;
    camera.right = span * (1 - ANCHOR);
    camera.updateProjectionMatrix();
    // This shadowless strip can keep the glints and smile sharp even on
    // software renderers. Limit the extra work to a one-megapixel frame.
    const native = Math.min(1, Math.sqrt(1_000_000 / (width * height)));
    renderer.setDrawingBufferSize(width, height, Math.max(ratio, native));
  }
  const rex = createRex();
  scene.add(rex.root);
  const shade = paint(256, 128, ctx => {
    ctx.scale(2, 1);
    const shadow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    shadow.addColorStop(0, '#0b060cf5');
    shadow.addColorStop(.48, '#0b060cb0');
    shadow.addColorStop(1, '#0b060c00');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, 128, 128);
  });
  const contact = new Sprite(new SpriteMaterial({ map: shade, depthWrite: false }));
  contact.scale.set(3.85, .68, 1);
  contact.position.set(.05, .03, -.25);
  scene.add(contact);
  const renderBackdrop = atlas && volcanicBackdrop(scene, atlas);
  const puff = breath(scene, rex);
  let observer;
  if (follows) {
    stage.canvas.style.removeProperty('width');
    stage.canvas.style.removeProperty('height');
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(host);
  }
  const pose = {};
  const spot = new Vector3();
  // Each touch oval as fractions of the canvas, head first.
  function hit() {
    const width = camera.right - camera.left, height = camera.top - camera.bottom;
    return rex.touch.map(({ node, w, h }) => {
      node.getWorldPosition(spot).project(camera);
      return { x: (1 + spot.x) / 2, y: (1 - spot.y) / 2, w: w / width, h: h / height };
    });
  }
  const { idle, enjoy, ...pet } = createPet(hit), heed = createHeed(hit);
  const blaze = new DirectionalLight(0xff7a2e, 0);
  blaze.position.set(-7, 3.4, -3);
  scene.add(blaze);
  return {
    ...pet,
    // `mood` is what goes on around it, on a Home where things do.
    render(seconds, mood) {
      const t = idle(seconds, pose);
      if (mood) heed(seconds, mood, pose);
      enjoy(pose);
      rex.pose(pose, seconds, seconds - t + PUFF);
      glow.intensity = 12 + 1.6 * Math.sin(seconds * 3) + 8 * pulse(t, 4.2, 5.42);
      blaze.intensity = 9 * (mood?.awe ?? 0);
      renderBackdrop?.(seconds);
      puff(t);
      renderer.render(scene, camera);
    },
    dispose() {
      observer?.disconnect();
      rex.dispose();
      stage.dispose(atlas ? [atlas] : []);
    },
  };
}

// Keep the still visible until both the sampler and the first frame exist.
export async function createCaldera(container) {
  const atlas = await new TextureLoader().loadAsync(new URL('caldera-effects.webp', import.meta.url).href);
  if (!container.isConnected) {
    atlas.dispose();
    return;
  }
  let stage;
  try {
    stage = createStage(container, { environment: false });
    return ledge(stage, { atlas });
  } catch (error) {
    atlas.dispose();
    stage?.dispose();
    throw error;
  }
}

// The rex alone, to stand in front of a Home that draws its own lava.
export const standRex = container => ledge(createStage(container, { environment: false }), { follows: true });
