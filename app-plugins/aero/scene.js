import { createStage, back, keys, mix, pulse, range, smooth, wobble } from '../../ui/yeet/stage.js';
import { CLEAR_LANDS, createFireworks } from '../../ui/yeet/party.js';
import { createFactory } from '../../ui/yeet/factory.js';
import { models } from './models.js';
import skin from './factory.js';

const LOOK = {
  words: { yeet: 'Merged', pr: 'PR opened', plan: 'Plan ready', clear: 'All settled' },
  background: 'radial-gradient(ellipse at 60% 64%, light-dark(#a7fff1,#098792) 0%, light-dark(#86dafa,#07477e) 46%, light-dark(#aed1ff,#051532) 100%)',
  ink: 'light-dark(#05234b,#ffffff)',
  glow: '0 2px 8px light-dark(#ffffffcc,#003466cc)',
  flash: '#e6ffff',
  flashGlow: '#71faff',
};
const SPARKS = [0x64e4ff, 0xaaff62, 0xffbd43, 0xff86ce];

// Each pose is a function of the playhead, including on a seek in the gallery.
function play(container, act) {
  const stage = createStage(container, { environment: false });
  const { scene, camera, renderer, glow, key, canvas, warm, dispose } = stage;
  canvas.style.background = LOOK.background;
  key.color.set(0xfffaff);
  glow.color.set(0x31caff);
  stage.floor.visible = false;
  key.castShadow = false;
  const cast = models();
  const width = Math.min(1, camera.aspect * 1.18);
  const bubbles = Array.from({ length: 16 }, (_, i) => cast.bubble(scene, .05 + (i * 11 % 17) * .014));
  const pose = act(scene, cast, width, camera);
  function render(t) {
    bubbles.forEach((orb, i) => {
      const x = ((i * 37) % 17 - 8) * .774 + Math.sin(i + t * 1.6) * .33;
      orb.position.set(x, (i * 3.23 + t * (.69 + i % 3 * .25)) % 11 - 3, -3 - i % 3);
    });
    glow.intensity = 7 + pose(t) * 28;
    renderer.render(scene, camera);
  }
  return { ready: warm(), canvas, render, dispose };
}

// Gary catches the folded page as a pearl and lobs it through the open pane.
function merge(scene, cast, width) {
  const { head, pose } = cast.orc(false);
  const frame = cast.pane(), pearl = cast.bubble(scene, .38), seal = cast.tick();
  scene.add(frame, head);
  frame.add(seal);
  seal.position.set(.88, -.42, .55);
  const lands = 3.32;
  return t => {
    const enter = back(range(t, .08, .98), .9);
    const wind = pulse(t, 2.43, 2.94), toss = range(t, 2.79, lands);
    const pop = wobble(t, lands, 13, 5);
    const x = width * keys(t, [[0, 0], [1.35, 0], [2.44, -.69], [3.22, -1.92]]);
    const y = 1.88 - 4 * (1 - enter) + .144 * Math.sin(t * 5) - wind * .45 + pop * .38;
    head.position.set(x, y, .4);
    head.scale.setScalar((1.24 - .28 * smooth(range(t, 1.64, 2.7))) * (.72 + .28 * width));
    pose(t, .38 * pulse(t, 1.46, 3.68), .82 * pulse(t, .62, 1.56) + pulse(t, 2.12, 3.23) - .6 * wind);
    frame.position.set(1.24 * width, 2.1, -1);
    frame.scale.setScalar((.64 + .36 * width) * back(range(t, 1.9, 2.62)) * (1 + .15 * pop));
    frame.rotation.y = -.5 + .62 * smooth(toss);
    frame.rotation.z = -.055 - .2 * pop;
    pearl.position.set(mix(.57, 1.24, toss) * width, 1.98 - wind * .7 + 5.8 * toss * (1 - toss), 1.24 - 1.57 * toss);
    pearl.scale.setScalar(.43 * back(range(t, 2.3, 2.58)) * (1 - range(t, lands - .04, lands + .1)));
    seal.scale.setScalar(back(range(t, lands, lands + .31)));
    return pulse(t, lands - .1, lands + .33);
  };
}

// Sheila deals three windows out of a stack, then brings the review forward.
// For a plan the windows turn into place beside one another instead.
function switcher(scene, cast, width, plan = false) {
  const { head, pose } = cast.orc(true);
  const frames = Array.from({ length: 3 }, cast.pane);
  const seal = cast.tick();
  scene.add(head, ...frames);
  frames[2].add(seal);
  seal.position.set(.89, -.41, .5);
  const lands = plan ? 2.55 : 3.05;
  return t => {
    const sweep = smooth(range(t, lands - .71, lands));
    const ring = wobble(t, lands);
    const lift = pulse(t, .62, 1.72) + pulse(t, lands - .8, lands + .27);
    const turn = smooth(range(t, .82, 1.85));
    head.position.set((.26 + 1.59 * turn) * width, 1.82 + Math.sin(5 * t) * .159 + ring * .45, .49);
    head.scale.setScalar((.72 + .28 * width) * back(range(t, .04, .76)) * (1.26 - turn * .32));
    pose(t, -.51 * turn + .46 * sweep, lift);
    frames.forEach((frame, i) => {
      const show = back(range(t, .88 + .22 * i, 1.57 + .22 * i), 1.35);
      const front = i === 2;
      const target = plan ? (i - 1) * 1.69 - 1.15 : front ? -1.36 : -3.6 + i * .89;
      frame.position.set(width * mix(-3.47 + 1.52 * i, target, sweep),
        2.6 - .37 * i + (show - 1) * 3 + (front ? .28 * sweep : 0), -4 + 1.43 * i + sweep * (front ? .92 : -1.1));
      frame.rotation.y = 1.02 + .7 * (1 - show) - sweep * (plan || front ? .93 : .28);
      frame.rotation.z = -.12 * (1 - sweep) + (front ? ring * .09 : 0);
      frame.scale.setScalar(show * (.59 + .41 * width) * (1 + (front ? .05 : -.16) * sweep));
    });
    seal.scale.setScalar(back(range(t, lands, lands + .27)));
    return pulse(t, lands - .09, lands + .34);
  };
}

function settled(scene, cast, width, camera) {
  const duo = [cast.orc(false), cast.orc(true)];
  scene.add(...duo.map(actor => actor.head));
  const sky = createFireworks(scene, camera, { colors: SPARKS, size: .115, sparks: 22 });
  return t => {
    duo.forEach(({ head, pose }, i) => {
      const side = i ? 1 : -1;
      const meet = pulse(t, .52, 2.38);
      head.position.set(side * (1.89 - .65 * meet) * width, 1.52 + .28 * Math.sin(t * 5.4 + i) + .43 * meet, 0);
      head.scale.setScalar((.61 + .33 * width) * back(range(t, .06 + i * .16, .88 + i * .16)));
      pose(t, -side * .46 * meet, pulse(t, CLEAR_LANDS - .35, CLEAR_LANDS + .35) + .8 * pulse(t, 3, 4.32));
    });
    sky.update(t);
    return sky.flash(t);
  };
}

export default {
  factory: (container, options) => createFactory(container, skin, options),
  yeet: container => play(container, merge),
  pr: container => play(container, (scene, cast, width) => switcher(scene, cast, width)),
  plan: container => play(container, (scene, cast, width) => switcher(scene, cast, width, true)),
  clear: container => play(container, settled),
  look: LOOK,
};
