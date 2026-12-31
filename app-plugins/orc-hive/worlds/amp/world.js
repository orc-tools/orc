// Nimbus
import { SHADES } from './cumulus.js';
import { GLOWS, hall } from './crafts.js';
import { MOON, pool } from './sky.js';
import { ruin, signal, STORM, works } from './states.js';
import { wild } from './wild.js';

const parts = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
/** Goes through all of these colours in this many steps, so nothing large has stripes. */
const ramp = (colors, count) => Array.from({ length: count }, (_, i) => {
  const at = (i / (count - 1)) * (colors.length - 1);
  const [from, to] = [colors[Math.floor(at)], colors[Math.ceil(at)]].map(parts);
  return `#${from.map((v, k) => Math.round(v + (to[k] - v) * (at % 1)).toString(16).padStart(2, '0')).join('')}`;
});

/** The cloths: what a craft wears by day, what it wears asleep, and how it glows from its crown down to the flame. */
const CLOTHS = {
  coral: ['#ff6b57', '#d9a49f', ['#a3324a', '#d8485a', '#f4654f', '#ff8a52', '#ffb765', '#ffe39a']],
  saffron: ['#ffb52e', '#dcc493', ['#a8541f', '#dd7c22', '#f9a02c', '#ffbf45', '#ffdc78', '#fff3bd']],
  sea: ['#1fb8b0', '#9cc7c6', ['#155f7c', '#1f8f9f', '#2cb9b0', '#62d6ae', '#b6eca6', '#fbf5b4']],
  azure: ['#3f93f2', '#a5bbdc', ['#2b4aa5', '#3a72d6', '#4b9bf5', '#7fc3f7', '#c6e6ec', '#fff4c9']],
  violet: ['#8c62e6', '#b8aad6', ['#4c2f9b', '#7049cc', '#9a6bec', '#c592f0', '#f0b9d4', '#ffe9bb']],
  raspberry: ['#e83f7e', '#d3a2b8', ['#84235e', '#bd2f70', '#eb4a84', '#ff7d92', '#ffb7a0', '#ffecb4']],
  peach: ['#ffc9a8', '#e0cdc6', ['#b06a63', '#dc9074', '#f7b285', '#ffcf9a', '#ffe4b2', '#fff6d2']],
  cream: ['#fff3dc', '#e6e0dc', ['#b98a76', '#deb08a', '#f6cf9c', '#ffe2ae', '#fff0c6', '#fffbe4']],
};
const cloths = Object.fromEntries(Object.entries(CLOTHS).flatMap(([name, [awake, asleep, glow]]) => [[name, [awake, asleep]], [`${name}glow`, ramp(glow, GLOWS)]]));

export default {
  shape: 'round',
  day: {
    ground: '#e8ecff', water: '#2f8fa3', wall: '#fff6ea', accent: '#ff8d6b',
    cloud: ramp(['#7f7cf0', '#a088f4', '#c998f2', '#f0a3dc', '#ffb3c4', '#ffc9cb', '#ffe2df', '#fff5ef', '#fffbf6', '#ffffff', '#fffbef'], SHADES),
    light: '#fff0c4', fill: '#b98cff', rose: '#ff6fb5', lilac: '#8f6bff', flash: '#fff6e8',
    whale: ['#3f4fb0', '#6f86dd', '#fdf1e6', '#e6d3dd'], whaleglow: '#ffe3d6', eye: '#1d1a3a', fall: ['#c9d6ff', '#e4ecff', '#ffffff'],
    moon: ramp(['#e59bb6', '#ffbfa0', '#ffdc92', '#ffeeb8', '#fffbe6'], MOON), moonglow: ramp(['#b7776f', '#e8a46f', '#ffcf8a', '#ffe9b8', '#fff7dd'], MOON),
    star: '#ffc94d', gold: '#e8b04b', wicker: '#b9793f', wood: '#8f5a38', puff: '#ffffff', mark: '#43200f',
    rainbow: ['#ff6b7c', '#ff9d57', '#ffd95c', '#7bdc8b', '#55c9f3', '#6d8df6', '#aa7cf1'], glint: '#ffffff',
    storm: ramp(['#2a2b50', '#3d3f6b', '#5d608f', '#8d91bb', '#b9bcd9'], STORM), stormglow: ramp(['#ff7a62', '#e2495f', '#96305f', '#4a2456', '#221f45'], Math.ceil(STORM / 3)), rain: '#9fd4ff',
    wool: ['#ffffff', '#ffe1ec', '#e6e2ff'], face: '#3b3350', stick: '#fff4e4', floss: ['#ffb3d1', '#c9b6ff', '#a9e5e0'], ...cloths,
    night: ['#8d8ff0', '#5a5fd0', '#3a3fa6', '#262a7d', '#171b57'], dust: ['#ffffff', '#ffe2a8', '#ff9fd0', '#8fc7ff'],
  },
  night: {
    ground: '#17363f', water: '#0c2532', wall: '#8c7f9a',
    cloud: ramp(['#5a1f8c', '#4b2491', '#3a2a90', '#303093', '#343c9f', '#4149ad', '#5459bd', '#6f6bcb', '#9488da', '#c0abe8', '#f0d3f2'], SHADES),
    light: '#ffe2a6', fill: '#b0a4ff', rose: '#ff6fb5', lilac: '#8f6bff',
    whale: ['#262f86', '#3f4fb4', '#b7a3c4', '#8f7fae'], eye: '#0c0a1e',
    moon: ramp(['#5c4a6e', '#8d7690', '#b7a3a8'], MOON), moonglow: ramp(['#b7776f', '#e8a46f', '#ffcf8a', '#ffe9b8', '#fff7dd'], MOON),
    star: '#9a7c4c', gold: '#8f7350', puff: '#8b86d8', mark: '#2a1208',
    storm: ramp(['#15132e', '#221f45', '#38345f', '#56507f', '#7a739f'], STORM),
    wool: ['#a9a4dc', '#c09fcb', '#9a98dc'], face: '#1a1636', stick: '#8f86ac', floss: ['#b0629f', '#7461c4', '#4c86ab'],
    night: ['#4b4fb4', '#33379a', '#22267a', '#151959', '#0c0f3a'],
  },
  parts: {
    landmark: pool, wild, hall, signal, works, ruin,
    // A cloud has no edges between its berths, and a craft already shows who is on board.
    ground() {}, bridge() {}, home() {}, bunting() {},
  },
};
