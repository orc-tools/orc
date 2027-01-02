import { defineFunMode } from '/js/fun-modes.js';
import { reducedMotion } from '/js/motion.js';
import { animateLake, lakeSpeed } from './lake.js';

// Place a crop from either the print or its sheet of brushstrokes on the
// 1536 × 1024 landscape. Only the birds use extra resolution in the sheet.
function cutouts(piece, sheetWidth) {
  return (name, [u, v, w, h, density = 1], x, y, seconds, phase = 0) => piece('alpenglow-cel alpenglow-' + name, {
    left: x / 1536 * 100 + '%', top: y / 1024 * 100 + '%',
    width: w / density / 1536 * 100 + '%', height: h / density / 1024 * 100 + '%',
    'background-size': `${sheetWidth / w * 100}% ${1024 / h * 100}%`,
    'background-position': `${u / (sheetWidth - w) * 100}% ${v / (1024 - h) * 100}%`,
    ...seconds && { 'animation-duration': seconds + 's', 'animation-delay': -phase + 's' },
  });
}

function paintedLake(breeze, cel, print) {
  // Bend the painted reflections in wider, slower ripples towards the
  // foreground. Start each crop clear of the shore and the near firs.
  const rows = [838, 844, 851, 859, 869, 882, 897, 916, 939, 967, 1000, 1024];
  for (let i = 0; i < rows.length - 1; i++) {
    const y = rows[i], h = rows[i + 1] - y;
    const x = y < 869 ? 328 : y < 916 ? 444 : 520;
    const reflection = print('reflection', [x, y, 1536 - x, h], x, y, (3.6 + i * .23) / lakeSpeed, (i * 1.17) / lakeSpeed);
    reflection.style.setProperty('--alpenglow-swell', (.18 + i * .08) + '%');

    // Alternate the sheet's three sets of brushstrokes. The bright tip
    // of each crest travels through the sun or moon's reflection.
    const v = 382 + (i % 3) * 210 + (y - 832);
    const crest = cel('ripple', [324, v, 1252, h], 308, y, (2.6 + i * .16) / lakeSpeed, (i * .71) / lakeSpeed);
    breeze.append(reflection, crest);
  }
}

function railway(piece) {
  const landscape = piece('alpenglow-landscape');
  const print = piece('alpenglow-print');
  const breeze = piece('alpenglow-breeze');
  const cel = cutouts(piece, 1600);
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
  paintedLake(breeze, cel, cutouts(piece, 1536));
  print.append(breeze);
  landscape.append(print);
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
  const stopLake = animateLake(landscape.querySelector('.alpenglow-breeze'));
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
  removeScene = () => { watcher.disconnect(); stopLake(); scene.remove(); windows.remove(); };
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
