// Silent Night on project home: coloured lights twinkle on the fir under its
// steady star, and a breeze carries snow through the woods. theme.css lays the
// fir over the tree in the woods' picture (dusk.webp by night, day-woods.webp
// by day) and holds it all still when motion is off or a draft is being written.

import { defineFunMode } from '/js/fun-modes.js';

// Each bulb sits on one of the lights painted on the fir: its colour, where it
// hangs as a share of the picture in dusk.webp and then in day-woods.webp, its
// width as a share of the picture's width, and how long it takes to brighten
// and fade. The clocks share no beat, so the lights take turns and the tree is
// never dark.
const BULBS = [
  ['ruby', 82.38, 42.77, 82.33, 36.5, 2.48, 3.6], ['pine', 83.37, 45.14, 83.26, 40.25, 1.65, 4.3],
  ['blue', 80.32, 46.32, 80.35, 40.5, 2.23, 3.3], ['gold', 81.47, 47.51, 81.57, 37.33, 1.98, 4],
  ['pine', 82.38, 48.93, 81.45, 42.33, 1.57, 4.7], ['blue', 84.37, 50.82, 84.27, 46.5, 2.4, 3.7],
  ['ruby', 80.23, 51.53, 80.12, 47.67, 1.9, 4.4], ['pine', 81.72, 53.43, 82.33, 44.17, 2.15, 3.4],
  ['gold', 79.24, 56.51, 79.19, 53.33, 1.82, 4.1], ['ruby', 84.7, 57.7, 84.71, 54.75, 2.48, 4.8],
  ['blue', 82.88, 58.17, 83.08, 55.83, 1.82, 3.8], ['gold', 81.64, 58.41, 81.71, 50, 1.9, 4.5],
  ['ruby', 80.48, 58.88, 81.1, 50, 2.56, 3.5], ['pine', 78.5, 62.44, 78.5, 61.8, 1.74, 4.2],
  ['gold', 85.44, 62.44, 84.07, 62.5, 1.9, 4.9], ['blue', 79.32, 62.67, 80.52, 56.67, 1.82, 3.9],
  ['gold', 80.32, 64.33, 81.66, 56.17, 1.74, 4.6], ['pine', 83.62, 64.33, 83.53, 63.22, 2.4, 3.6],
  ['ruby', 82.38, 64.81, 82.35, 64.08, 1.74, 4.3], ['blue', 81.31, 65.28, 81.05, 65.33, 1.57, 3.3],
  ['blue', 85.61, 67.41, 85.7, 67.17, 1.9, 4], ['gold', 77.84, 68.12, 77.79, 68.33, 1.65, 4.7],
  ['ruby', 78.83, 68.12, 78.78, 68.17, 2.23, 3.7], ['pine', 80.07, 69.55, 80.09, 70.08, 1.74, 4.4],
  ['gold', 84.61, 69.55, 83.6, 69.5, 1.74, 3.4], ['gold', 81.97, 69.78, 82.03, 70, 2.23, 4.1],
  ['blue', 80.89, 70.97, 80.7, 71.83, 1.98, 4.8], ['ruby', 83.37, 70.97, 83.31, 71.17, 2.23, 3.8],
];

// Fine snow drifts through the treetops in two sheets, each a tile of flakes
// falling by exactly its own height so the loop never shows: how tall a tile
// is (px), how many flakes it holds, their radius (px) and strength, and how
// long a tile takes to fall. A sheet moves as one piece, so it costs the same
// however many flakes it holds.
const SHEETS = [
  { name: 'distant', lag: -4.8, tile: 440, count: 28, radius: [1.1, 1.8], alpha: [.3, .7], time: 33 },
  { name: 'treetops', lag: -4.1, tile: 620, count: 18, radius: [1.8, 2.7], alpha: [.35, .65], time: 36 },
];
// Nearer flakes pass one by one, larger, softer and quicker: how many, and
// the range each picks from for its size (a share of its 12px box), strength,
// seconds to fall, fall (a share of the window's height), drift with the wind
// and sideways flutter (px). theme.css hides every other one on a phone.
const DEPTHS = [
  { name: 'clearing', count: 12, lag: -3.6, size: [20, 30.3], alpha: [.39, .78], time: [12.5, 20], fall: [44, 55], push: [16, 100], sway: [5, 11] },
  { name: 'close', count: 5, lag: -3.2, size: [35, 47], alpha: [.22, .34], time: [9.8, 13], fall: [56, 66], push: [14, 105], sway: [8, 18] },
];

// The same snow every time the screen is laid.
function seeded(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

const fixed = (value, digits = 2) => +value.toFixed(digits);

function fir(piece) {
  const tree = piece('silent-night-fir');
  tree.append(piece('silent-night-star'));
  for (const [glass, x, y, dayX, dayY, diameter, time] of BULBS) {
    tree.append(piece('silent-night-bulb', {
      '--silent-night-dusk-x': x + '%', '--silent-night-dusk-y': y + '%',
      '--silent-night-day-x': dayX + '%', '--silent-night-day-y': dayY + '%', '--silent-night-diameter': diameter + '%',
      '--glass': 'var(--silent-night-' + glass + ')',
      '--time': time + 's', '--start': fixed(-(x * 7 + y * 3) % time) + 's',
    }));
  }
  return tree;
}

const between = (random, [low, high]) => low + random() * (high - low);

function sheet(piece, { name, lag, tile, count, radius, alpha, time }, random) {
  const flakes = [];
  for (let i = 0; i < count; i++) {
    const strength = fixed(between(random, alpha) * 100, 1);
    flakes.push(`radial-gradient(circle ${fixed(between(random, radius))}px at ${fixed((i + random()) * 100 / count)}% `
      + `${Math.round(random() * tile)}px, color-mix(in srgb, var(--silent-night-ice) ${strength}%, transparent) 27%, transparent)`);
  }
  const band = piece('silent-night-air silent-night-band silent-night-' + name, { '--lag': lag + 's' });
  band.append(piece('silent-night-sheet', {
    '--silent-night-tile': tile + 'px', '--time': time + 's', 'background-image': flakes.join(', '),
  }));
  return band;
}

function air(piece, depth, random) {
  const layer = piece('silent-night-air silent-night-' + depth.name, { '--lag': depth.lag + 's' });
  const pick = range => between(random, range);
  for (let i = 0; i < depth.count; i++) {
    const size = pick(depth.size);
    const time = pick(depth.time);
    layer.append(piece('silent-night-flake', {
      left: fixed(-5 + (i + random()) * 105 / depth.count) + '%',
      top: fixed(35.5 + random() * 12) + '%',
      '--size': fixed(size) + '%', '--height': fixed(size * (.85 + random() * .3)) + '%',
      '--alpha': fixed(pick(depth.alpha) * 100, 1) + '%', '--time': fixed(time) + 's', '--start': fixed(-random() * time) + 's',
      '--fall': fixed(pick(depth.fall)) + 'vh', '--push': fixed(pick(depth.push)) + 'px',
      '--sway': fixed(pick(depth.sway)) + 'px', '--period': fixed(4.2 + random() * 4) + 's',
    }));
  }
  return layer;
}

export const { activate } = defineFunMode({
  id: 'silent-night',
  homeLayerId: 'silent-night-woods',
  buildHomeLayer({ piece }) {
    const woods = piece('silent-night-woods');
    woods.id = 'silent-night-woods';
    woods.setAttribute('aria-hidden', 'true');
    const random = seeded(1224);
    woods.append(fir(piece), ...SHEETS.map(depth => sheet(piece, depth, random)), ...DEPTHS.map(depth => air(piece, depth, random)));
    return woods;
  },
});
