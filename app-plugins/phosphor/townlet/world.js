// Phosphor: a town that somebody draws on continuous paper by day, and that
// glows on a green screen by night. All of it is green. Whatever has another
// colour says how a run is doing, or who works on it.
import { worker } from './folk.js';
import { keepsake } from './gifts.js';
import { hall } from './halls.js';
import { home } from './keys.js';
import { landmark } from './oldtown.js';
import { bridge, grid, ground, page, stack } from './paper.js';
import { bunting, flag, ruin, signal, site, tower, works } from './states.js';
import { roamer, wagon } from './traffic.js';
import { wild } from './wilds.js';

export const agents = {
  scale: 1.16,
  monument: 1.06,
  underlay: grid,
  ground: stack,
  hall(kit, plot) {
    hall(kit, plot, true);
    // The pages flank the terminal and light up with its screen.
    for (const side of [-1, 1]) {
      const x = 2.7 * side - .5, z = -.5 - .63 * side;
      page(kit, [1.1, 1.26], [x, 0, z], plot.busy, { turn: Math.PI / 4, tilt: -.22 });
      if (plot.busy) kit.light('glow', 1.5, [x, .57, z + .75], { strength: .52, day: 0 });
    }
  },
};

export default {
  shape: 'square',
  around: 'space',
  air: { day: 'none', night: 'sparks' },
  travel: { wagon: 'road', roamer: 'air' },
  light: { from: [-0.58, 0.88, 0.42], sun: 0.82, sky: 1 },
  look: { edges: { color: 'line', width: 1.1, strength: 0.88 }, haze: 0.5, clouds: 0 },
  day: {
    // Warm printer paper over the cooler green of the circuit boards and the desk.
    ground: '#fff9e9', band: '#d6eace', hole: '#789d80', board: '#c2dec9', trace: '#85b599', contact: '#438963',
    grid: '#74a38f', water: '#9fc4ad', shallow: '#a9ccb6', deep: '#84ad9d', foam: '#ccedd5', haze: '#b0d5bf',
    sun: '#fff8e4', sky: '#f5fff8',
    // Ink: the bold outline, the hairlines, and what is only hinted at
    pen: '#104e35', line: '#4f896c', ember: '#619b7b', leaf: '#abd7b7', accent: '#116436',
    // Machines and their screens
    wall: '#fdfcf3', roof: '#c1dcc4', tube: '#092e20', glow: '#136746', beam: '#3ddc78', text: '#c4ffd4', gold: '#e8a33a', burnt: '#5a2f0c', light: '#7dffa0', smoke: '#b9c7ae',
    // A darker yellow than the theme has, because the lines of a plan get lost on paper. What is ready keeps away from the green of work, and what waits from that yellow. By night too
    planning: '#cf9b00', ready: '#bdee00', waiting: '#f57f22',
    // Whoever lives there. The crew has the colours of a terminal.
    face: '#a9eabb', hood: '#3f8a5e', coat: '#69a584', hair: '#14402a', ivory: '#fffdf0', vest: '#f08a2c',
    crew: ['#d5483d', '#2f74d0', '#d9a514', '#a04fc4', '#12999b', '#e0679f'],
  },
  night: {
    ground: '#0c2a20', band: '#133c29', hole: '#358a60', board: '#0a201b', trace: '#19533e', contact: '#62ec9f',
    grid: '#144337', water: '#061d19', shallow: '#0b2820', deep: '#020a09', foam: '#38c680', haze: '#061815',
    sun: '#daffdc', sky: '#a7ffde',
    pen: '#56f68c', line: '#23785a', ember: '#2f8059', leaf: '#164633', accent: '#46fa72',
    wall: '#174b35', roof: '#103927', tube: '#020e0a', glow: '#138450', beam: '#46fa72', text: '#d2ffdc', gold: '#ffbd59', burnt: '#3a1c05', light: '#56ff94', smoke: '#1d4a2c',
    face: '#66c486', hood: '#103a20', coat: '#1b5432', hair: '#04120a', ivory: '#e6fff0', vest: '#ff9a3d',
    crew: ['#ff6e67', '#5f9dff', '#ffe066', '#cf7dff', '#4fe3e6', '#ff8fc4'],
    planning: '#ffdd7c', working: '#24f77d', ready: '#ceff00', waiting: '#ff9f45',
  },
  parts: {
    ground, bridge, wild, landmark, keepsake,
    hall, site, works, tower, signal, bunting, flag, ruin,
    home, worker, wagon, roamer,
  },
};
