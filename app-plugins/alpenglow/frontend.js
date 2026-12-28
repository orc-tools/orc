import { defineFunMode } from '/js/fun-modes.js';
import { reducedMotion } from '/js/motion.js';

// Each print has a matching sheet of brushstrokes. A cel takes a rectangle
// from that 1600 × 1024 sheet and places it on the 1536 × 1024 print. Only
// the birds use extra resolution so their thin wings stay sharp in flight.
function railway(piece) {
  const landscape = piece('alpenglow-landscape');
  const breeze = piece('alpenglow-breeze');
  const cel = (name, [u, v, w, h, density = 1], x, y, seconds, phase = 0) => piece('alpenglow-cel alpenglow-' + name, {
    left: x / 1536 * 100 + '%', top: y / 1024 * 100 + '%',
    width: w / density / 1536 * 100 + '%', height: h / density / 1024 * 100 + '%',
    'background-size': `${1600 / w * 100}% ${1024 / h * 100}%`,
    'background-position': `${u / (1600 - w) * 100}% ${v / (1024 - h) * 100}%`,
    ...seconds && { 'animation-duration': seconds + 's', 'animation-delay': -phase + 's' },
  });
  // Fill in the sky behind the moving clouds and birds with the same paper
  // grain. With motion off, the untouched print underneath has all its detail.
  const flock = piece('alpenglow-flock');
  flock.append(
    cel('gull', [4, 114, 108, 48, 3], 1306, 484, 5.2, .6),
    cel('gull', [120, 114, 108, 48, 3], 1335, 469, 4.7, 2.2),
    cel('gull', [236, 114, 108, 48, 3], 1365, 483, 5.6, 1.4),
  );
  breeze.append(
    cel('sky', [0, 0, 352, 96], 0, 132),
    cel('sky', [368, 0, 320, 156], 1216, 0),
    cel('sky', [704, 0, 528, 172], 1008, 342),
    cel('cloud', [0, 188, 624, 78], -272, 137, 48, 11),
    cel('cloud', [724, 184, 488, 138], 1216, 15, 53, 22),
    cel('cloud', [0, 276, 700, 84], 1008, 357, 68, 20),
    flock,
    cel('lamp', [196, 674, 80, 72], 178, 703, 12.8, 2),
    cel('lamp', [196, 756, 80, 72], 178, 703, 12.8, 8.4),
    cel('lamp', [196, 842, 68, 60], 1386, 588, 18, 7),
    cel('fir', [0, 368, 136, 302], -14, 344, 9.6, .3),
    cel('fir', [0, 686, 176, 304], 42, 540, 9.6, .85),
    cel('fir', [154, 368, 148, 230], 187, 770, 9.6, 1.25),
  );
  // Two light passes per row: the shadow behind one curtain gives way
  // to a pool of light at the next. The high and low streets keep different hours.
  for (let i = 0; i < 2; i++) {
    breeze.append(cel('lamp', [1240, 8 + 177 * i, 352, 86], 1160, 655, 14, 4.4 + 7 * i),
      cel('lamp', [1240, 94 + 177 * i, 352, 70], 1160, 741, 10, .2 + 5 * i));
  }
  for (let i = 0; i < 3; i++) {
    breeze.append(cel('ripple', [324, 382 + 210 * i, 1252, 192], 308, 832, 4.8, 1.6 * i));
  }
  landscape.append(breeze);
  // Align the glints with the pinpoints already painted into the night sky.
  for (const [x, y, size] of [[6.41, 12.06, 7], [8.65, 3.81, 5], [13, 26, 7], [18, 5.5, 10], [27, 7, 6],
    [70, 5, 6], [79, 10, 8], [91, 32, 8], [96.94, 11.23, 5], [98.2, 15.2, 7]]) {
    landscape.append(piece('alpenglow-star', {
      left: x + '%', top: y + '%', width: size + 'px',
      'animation-delay': -x / 5 + 's', 'animation-duration': 5 + y % 7 + 's',
    }));
  }

  const viaduct = piece('alpenglow-viaduct');
  const train = piece('alpenglow-express');
  const engine = piece('alpenglow-engine');
  for (let i = 0; i < 9; i++) {
    engine.append(piece('alpenglow-steam', { 'animation-delay': -i * .48 + 's' }));
  }
  for (let i = 0; i < 3; i++) {
    const coach = piece('alpenglow-coach');
    coach.append(piece('alpenglow-corridor'));
    train.append(coach);
  }
  train.append(engine);
  viaduct.append(train);
  landscape.append(piece('alpenglow-meteor'), viaduct);
  return landscape;
}

// Home can rebuild its board and Chat can replace its transcript. Keep the
// moving landscape outside both so even a bird in flight keeps its place.
let removeScene;
function observationCar(active, _boot, { piece }) {
  if (!active) {
    removeScene?.();
    removeScene = null;
    return;
  }
  const home = document.getElementById('new-view');
  const content = document.getElementById('content');
  if (!home || !content || removeScene) return;
  const scene = piece('alpenglow-scene');
  const landscape = railway(piece);
  scene.setAttribute('aria-hidden', 'true');
  scene.append(landscape);
  home.parentElement.prepend(scene);
  const windows = piece('alpenglow-windows');
  windows.setAttribute('aria-hidden', 'true');
  windows.append(piece('alpenglow-window alpenglow-left'), piece('alpenglow-window alpenglow-right'));

  // A new run, or turning animations back on, must not replay the entrance.
  landscape.addEventListener('transitionend', event => {
    if (event.target === landscape && event.propertyName === 'transform') scene.classList.remove('alpenglow-moving');
  });
  let previous;
  function frame() {
    const pane = content.querySelector(':scope > .chat');
    const view = !home.hidden ? 'home' : !content.hidden && pane ? 'run' : null;
    if (!pane) windows.remove();
    else if (windows.parentNode !== pane) pane.append(windows);
    scene.hidden = !view;
    scene.classList.toggle('alpenglow-moving', !!previous && !!view && previous !== view && !reducedMotion());
    scene.classList.toggle('alpenglow-aboard', view === 'run');
    previous = view;
  }
  frame();
  const watcher = new MutationObserver(frame);
  watcher.observe(home, { attributeFilter: ['hidden'] });
  watcher.observe(content, { attributeFilter: ['hidden'], childList: true });
  removeScene = () => { watcher.disconnect(); scene.remove(); windows.remove(); };
}

export const { activate } = defineFunMode({
  id: 'alpenglow',
  onPaint: observationCar,
  typing({ kind, streak, spawn }) {
    const count = kind === 'paste' ? 5 : 1;
    for (let i = 0; i < count; i++) {
      spawn('alpenglow-spark', '', {
        '--alpenglow-drift': ((streak + i) % 5 - 2) * 9 + 'px',
        'animation-direction': kind === 'delete' ? 'reverse' : 'normal',
        width: kind === 'space' || streak % 12 === 0 ? '11px' : '6px',
      });
    }
  },
});
