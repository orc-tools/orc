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
    hall(kit, plot);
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
  light: { from: [-0.5, 0.86, 0.42], sun: 0.7, sky: 1.06 },
  look: { edges: { color: 'line', width: 1.2, strength: 1 }, haze: 0.4, clouds: 0 },
  day: {
    // Paper, and the desk that it lies on
    ground: '#fbf8ea', band: '#dcebd2', hole: '#a9bd9d', grid: '#a9bf9b', water: '#c8d6b8', shallow: '#c8d6b8', deep: '#bccdab', foam: '#a9bf9b', haze: '#c8d6b8',
    sun: '#fffdf2', sky: '#fbfff6',
    // Ink: the bold outline, the hairlines, and what is only hinted at
    pen: '#0f5b2e', line: '#5d9a74', ember: '#7aa682', leaf: '#d3e8c9', accent: '#116436',
    // Machines and their screens
    wall: '#fdfcf3', roof: '#dbe6cc', tube: '#12301c', glow: '#1f8248', beam: '#3ddc78', text: '#c4ffd4', gold: '#e8a33a', burnt: '#5a2f0c', light: '#7dffa0', smoke: '#b9c7ae',
    // A darker yellow than the theme has, because the lines of a plan get lost on paper. What is ready keeps away from the green of work, and what waits from that yellow. By night too
    planning: '#cf9b00', ready: '#bdee00', waiting: '#f57f22',
    // Whoever lives there. The crew has the colours of a terminal.
    face: '#a9eabb', hood: '#3f8a5e', coat: '#69a584', hair: '#14402a', ivory: '#fffdf0', vest: '#f08a2c',
    crew: ['#d5483d', '#2f74d0', '#d9a514', '#a04fc4', '#12999b', '#e0679f'],
  },
  night: {
    ground: '#06110a', band: '#0a1e11', hole: '#1b5c33', grid: '#0c2716', water: '#030805', shallow: '#030805', deep: '#020503', foam: '#2fbf5e', haze: '#030805',
    sun: '#c9ffd8', sky: '#a8ffc0',
    pen: '#46fa72', line: '#1f7d3f', ember: '#2a7a44', leaf: '#07160c', accent: '#46fa72',
    wall: '#081a0e', roof: '#0e2a17', tube: '#020a05', glow: '#1c9148', beam: '#46fa72', text: '#d2ffdc', gold: '#ffbd59', burnt: '#3a1c05', light: '#46fa72', smoke: '#1d4a2c',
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
