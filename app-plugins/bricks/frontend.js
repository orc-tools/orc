import { defineFunMode } from '/js/fun-modes.js';
import { extendProjectComposer } from '/js/activity.js';
import { buildWorkshop } from './workshop.js';

function typing({ streak, kind, spawn }) {
  const count = kind === 'paste' ? 4 : 1;
  for (let i = 0; i < count; i++) {
    const index = streak + i;
    spawn('bricks-stud', '', {
      '--bricks-piece': (index % 8) * 100 / 7 + '%',
      '--bricks-dx': (index % 2 ? 1 : -1) * (18 + i * 12) + 'px',
      '--bricks-dy': (kind === 'delete' ? 4 : -22 - i * 2) + 'px',
    });
  }
}

let removeWorkshop;
const bricks = defineFunMode({
  id: 'bricks', typing,
  onPaint(active) {
    if (active) removeWorkshop ??= extendProjectComposer(buildWorkshop);
    else {
      removeWorkshop?.();
      removeWorkshop = null;
    }
  },
});
export function activate(ctx) {
  return bricks.activate(ctx);
}
