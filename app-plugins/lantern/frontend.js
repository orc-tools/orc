import { defineFunMode } from '/js/fun-modes.js';
import { reducedMotion } from '/js/motion.js';

function layer(id) {
  const node = document.createElement('div');
  node.id = id;
  node.setAttribute('aria-hidden', 'true');
  return node;
}

// Each light has a permanent resting place when motion is off.
function river({ piece }) {
  const sky = layer('lantern-river');
  for (const [x, y, size, period] of [
    [9, 32, 18, 8], [15, 45, 13, 6], [23, 24, 9, 5], [41, 32, 10, 7],
    [55, 39, 13, 9], [72, 29, 14, 8], [83, 49, 10, 6], [89, 40, 21, 7],
  ]) {
    sky.append(piece('lantern-light', {
      left: x + '%', bottom: y + '%', width: size + 'px',
      'animation-duration': period + 's', 'animation-delay': -x / 13 + 's',
    }));
  }
  return sky;
}

function ripple(x, y, { layerWithRoom, zap }, small = false) {
  const fx = layerWithRoom();
  if (!fx || reducedMotion()) return;
  fx.append(zap(small ? 'lantern-ring lantern-trail' : 'lantern-ring', {
    left: x + 'px', top: y + 'px',
  }));
}

// An edit lifts one petal, a paste scatters a handful and a long streak
// releases a lantern. The shell clips them to the outside of the field.
function typing({ kind, streak, spawn }) {
  if (kind === 'delete') {
    spawn('lantern-eddy', '');
    return;
  }
  if (kind === 'space' || streak % 18 === 0) {
    spawn('lantern-ember', '', { '--lantern-size': streak % 18 === 0 ? '12px' : '6px' });
  }
  if (kind === 'space') return;
  const count = kind === 'paste' ? 5 : 1;
  for (let i = 0; i < count; i++) {
    spawn('lantern-petal', '', { '--lantern-drift': ((streak + i) % 5 - 2) * 10 + 'px' });
  }
}

export const { activate } = defineFunMode({
  id: 'lantern',
  homeLayerId: 'lantern-river',
  buildHomeLayer: river,
  layerId: 'lantern-fx',
  buildLayer: () => layer('lantern-fx'),
  zapSelector: '.lantern-ring',
  zapCap: 16,
  burst: ripple,
  trail: (x, y, helpers) => ripple(x, y, helpers, true),
  typing,
});
