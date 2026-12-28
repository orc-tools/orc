// The send-offs' word in the site's lettering, for ui/yeet/world-scene.js. Every
// letter is let go on its own, so the word drifts up into place as a bloom does.
import { daylight } from '../../ui/yeet/world.js';

const LEAVES = { yeet: 4.12, pr: 4.16 };

const clamp = x => Math.max(0, Math.min(1, x)), ease = t => 1 - (1 - t) ** 3;

export const lettering = {
  font: px => `620 ${px}px "Jellyfish Display", system-ui, sans-serif`,
  tracking: -.045, leading: 1, room: .42, tall: 1.25, foot: .94,

  // Light first, so it is under the letter and never over it.
  paint(ink, letter, x, y, px) {
    const day = daylight(), face = ink.createLinearGradient(0, y - px * .72, 0, y);
    for (const [at, colour] of day ? [[0, '#0a3d6b'], [1, '#041e38']] : [[0, '#ffffff'], [.6, '#fff3e4'], [1, '#ffcfa8']]) face.addColorStop(at, colour);
    ink.fillStyle = face;
    ink.shadowColor = day ? 'rgb(255 255 255 / 85%)' : 'rgb(255 158 98 / 75%)';
    for (const blur of day ? [.3, .12] : [.36, .16]) {
      ink.shadowBlur = px * blur;
      ink.fillText(letter, x, y);
    }
    ink.shadowColor = 'transparent';
    ink.fillText(letter, x, y);
  },

  pose({ kind, i, count, x, y, across, out, turn, px, t, after }) {
    const side = i % 2 ? 1 : -1;
    let size, light;
    if (kind === 'yeet') {
      // Let go below and carried up, each swaying as it slows.
      const u = clamp((after + .3 - (i * 5 % count) / count * .26) / .62), up = ease(u);
      x += Math.sin(u * 5 + i * 1.7) * (1 - up) * px * .4;
      y += (1 - up) * px * 1.5;
      turn += (1 - up) * side * .6;
      size = .62 + .38 * up;
      light = clamp(u * 2.4);
    } else {
      // Opens from the middle of the word outwards.
      const u = clamp((after + .16 - out * .22) / .5), up = ease(u);
      x -= across * .38 * (1 - up);
      y += (1 - up) * px * .5;
      size = 1 - .85 * (1 - u) ** 3 * Math.cos(u * 5.4);
      light = clamp(u * 3);
    }
    const rest = clamp(after * 2.4 - .5), gone = clamp((t - LEAVES[kind] - out * .08) / .36);
    x += Math.sin(t * 1.9 - i * 1.3) * px * .012 * rest;
    y += Math.sin(t * 2.7 - i * .8) * px * .028 * rest - gone * gone * px * .55;
    turn += Math.sin(t * 2.2 - i * .9) * .026 * rest + gone * side * .16;
    return { x, y, turn, wide: size, tall: size, strength: light * (1 - gone) };
  },
};
