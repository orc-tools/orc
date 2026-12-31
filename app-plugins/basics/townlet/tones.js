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
  const calm = wanted => mix(tone(wanted), mix('#000000', PAPER, wanted), 0.48);
  // The same warm metal on the bindings, the rulers and the stand for the crane.
  const brass = mix('#e6b865', '#8a5a0c', 0.23);
  const moon = '#c9dcff';
  return {
    day: {
      ground: '#fbfaf7', sheet: '#f1efea', cover: tone(0.29), wall: '#fffefb', shade: '#e6e3dc',
      kraft: mix('#dcc7a4', PAPER, 0.32), atlas: calm(0.81), chart: calm(0.39),
      water: calm(0.58), shallow: calm(0.45), deep: calm(0.72),
      roof: tone(0.38), accent: tone(0.42), lantern: '#ffedc5', leaf: [tone(0.51), tone(0.68), tone(0.36)],
      hill: [tone(0.36), tone(0.46), tone(0.56), tone(0.66), tone(0.77), tone(0.88)],
      cloth: tone(0.32), glass: tone(0.24), pane: '#ffe7b0', edge: '#8b8a85', print: calm(0.81), cut: tone(0.66), lead: INK, frame: '#2b2b2a',
      wood: '#dcc7a4', metal: '#b9bcc0', brass, smoke: PAPER,
      white: PAPER, plan: tone(0.2), chalk: tone(0.32), crew: [tone(0.46), '#666560', tone(0.64), '#918f89', tone(0.84), '#bfbdb5'],
      light: '#ffdf9e', sun: '#fff8ec', sky: '#eef2f7', haze: calm(0.78), ...SIGNS,
    },
    night: {
      ground: mix('#4a4a4d', moon, 0.12), sheet: mix('#3a3a3d', moon, 0.09), cover: tone(0.2), wall: mix('#6a6a6e', moon, 0.32), shade: '#48484b',
      kraft: mix('#5e564b', moon, 0.09), atlas: calm(0.34), chart: calm(0.21),
      water: calm(0.16), shallow: calm(0.1), deep: calm(0.21),
      roof: tone(0.35), accent: tone(0.4), lantern: tone(0.86), leaf: [tone(0.39), tone(0.52), tone(0.28)],
      hill: [tone(0.19), tone(0.24), tone(0.29), tone(0.34), tone(0.39), tone(0.44)],
      cloth: tone(0.23), glass: '#202123', pane: '#ffd48a', edge: '#17171a', print: '#7c7c80', cut: '#9d9da1', lead: '#0f0f10', frame: '#9d9da1',
      wood: '#5e564b', metal: '#9d9da1', brass: mix(brass, '#5e564b', 0.36), smoke: '#707076',
      white: '#77777b', plan: tone(0.09), chalk: tone(0.17), crew: [tone(0.3), '#39393b', tone(0.42), '#59595c', tone(0.54), '#7b7b7f'],
      light: '#ffdc9e', sun: moon, sky: mix('#9a9ca6', moon, 0.34), haze: calm(0.14), ...SIGNS,
    },
  };
}
