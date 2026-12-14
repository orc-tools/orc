import { defineFunMode } from '/js/fun-modes.js';

const aero = defineFunMode({
  id: 'aero',
  homeLayerId: 'aero-sky',
  buildHomeLayer({ piece }) {
    const sky = piece('aero-sky');
    sky.id = 'aero-sky';
    sky.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 13; i++) {
      sky.append(piece('aero-bubble', {
        left: (i * 37 + 5) % 98 + '%',
        top: (i * 23 + 38) % 96 + '%',
        width: 5 + (i * 13) % 26 + 'px',
        'animation-delay': -i * 1.5 + 's',
        'animation-duration': 9 + i % 7 + 's',
      }));
    }
    return sky;
  },
  typing({ kind, streak, spawn }) {
    const count = kind === 'paste' ? 4 : kind === 'space' ? 2 : 1;
    for (let i = 0; i < count; i++) {
      spawn('aero-bubble aero-typed', '', {
        '--aero-drift': ((streak + i) % 2 ? 1 : -1) * (8 + i * 6) + 'px',
        width: (kind === 'delete' ? 4 : 7 + i * 2) + 'px',
      });
    }
  },
});

export function activate(ctx) {
  return aero.activate(ctx);
}
