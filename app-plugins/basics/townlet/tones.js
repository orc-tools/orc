// Every colour in Basics, made from the accent that is chosen in Settings.
const PAPER = '#ffffff';
const INK = '#191918';
/** The theme paints these two almost like a run that needs you. */
const SIGNS = { planning: '#ffd633', failed: '#f0566a' };

const parts = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
/** How light a colour looks, from 0 to 1. */
const light = color => parts(color).reduce((sum, part, i) => sum + part * [0.299, 0.587, 0.114][i], 0) / 255;
/** Part of the way from one colour to another. */
const mix = (from, to, share) => `#${parts(from).map((part, i) => Math.round(part + (parts(to)[i] - part) * share).toString(16).padStart(2, '0')).join('')}`;

/** Both palettes. An accent can be anything, so each tone says how light it is, and paper or ink takes it there. */
export function tones(accent) {
  const now = light(accent);
  const tone = wanted => {
    // Nothing is darker than ink, whatever the accent.
    const goal = Math.max(wanted, light(INK));
    return goal < now ? mix(accent, INK, (now - goal) / (now - light(INK))) : mix(accent, PAPER, (goal - now) / (1 - now));
  };
  /** The same with some grey in it, for the desk. It is the largest thing in the picture, and an accent can be loud. */
  const calm = wanted => mix(tone(wanted), mix('#000000', PAPER, wanted), 0.28);
  return {
    day: {
      ground: '#fbfaf7', sheet: '#f1efea', cover: tone(0.42), wall: '#fffefb', shade: '#e6e3dc',
      water: calm(0.69), shallow: calm(0.67), deep: calm(0.71),
      roof: tone(0.42), accent: tone(0.42), lantern: tone(0.42), leaf: [tone(0.5), tone(0.62), tone(0.38)],
      hill: [tone(0.36), tone(0.46), tone(0.56), tone(0.66), tone(0.77), tone(0.88)],
      cloth: tone(0.8), glass: tone(0.3), pane: '#ffe7b0', edge: '#8b8a85', print: tone(0.9), cut: tone(0.76), lead: INK, frame: '#2b2b2a',
      wood: '#dcc7a4', metal: '#b9bcc0', smoke: '#ffffff',
      white: PAPER, plan: tone(0.2), chalk: tone(0.32), crew: [tone(0.46), '#666560', tone(0.64), '#918f89', tone(0.84), '#bfbdb5'],
      light: '#ffdf9e', sun: '#fff8ec', sky: '#eef2f7', haze: calm(0.78), ...SIGNS,
    },
    night: {
      ground: '#4a4a4d', sheet: '#3a3a3d', cover: tone(0.16), wall: '#6a6a6e', shade: '#48484b',
      water: calm(0.12), shallow: calm(0.1), deep: calm(0.09),
      roof: tone(0.3), accent: tone(0.4), lantern: tone(0.8), leaf: [tone(0.24), tone(0.3), tone(0.2)],
      hill: [tone(0.16), tone(0.19), tone(0.22), tone(0.26), tone(0.3), tone(0.35)],
      cloth: tone(0.26), glass: '#202123', pane: '#ffd48a', edge: '#17171a', print: '#68686b', cut: '#7c7c80', lead: '#0f0f10', frame: '#9d9da1',
      wood: '#5e564b', metal: '#5b5d62', smoke: '#707076',
      white: '#77777b', plan: tone(0.09), chalk: tone(0.17), crew: [tone(0.3), '#39393b', tone(0.42), '#59595c', tone(0.54), '#7b7b7f'],
      light: '#ffdc9e', sun: '#e6e6ec', sky: '#9a9ca6', haze: '#161617', ...SIGNS,
    },
  };
}
