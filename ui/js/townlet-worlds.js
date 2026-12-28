// Load the painted theme's world only when a map opens. Relative imports
// inside the world stay with its versioned package.
import { availableThemes } from './fun-modes.js';
import { defineWorld } from '/vendor/townlet.js';

const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });

/**
 * One of the theme's colours the way it is painted right now, as '#rrggbb'.
 * @param {string} name such as '--accent'
 */
export function themeColor(name) {
  const probe = document.createElement('i');
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  pen.fillStyle = getComputedStyle(probe).color;
  probe.remove();
  pen.fillRect(0, 0, 1, 1);
  return `#${[...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map(part => part.toString(16).padStart(2, '0')).join('')}`;
}

const parts = color => [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
const hex = all => `#${all.map(part => Math.round(part).toString(16).padStart(2, '0')).join('')}`;
/** Part of the way from one '#rrggbb' to another. */
const mix = (from, to, share) => hex(parts(from).map((part, i) => part + (parts(to)[i] - part) * share));
/** How light a colour looks, from 0 to 1. */
const light = color => parts(color).reduce((sum, part, i) => sum + part * [0.299, 0.587, 0.114][i], 0) / 255;
/** The same colour as it looks on something dark. */
const bright = color => {
  const all = parts(color);
  const lit = hex(all.map(part => part * (235 / Math.max(...all, 1))));
  return mix(lit, '#ffffff', Math.max(0, 0.68 - light(lit)));
};

/**
 * What Orc paints panels and states in, for the labels, the board, the details
 * and whatever stands for a state. Townlet writes on something dark, day and
 * night, so a light theme lends its ink for the board.
 */
const themed = color => {
  const [panel, ink, strong] = ['--panel', '--heading', '--muted-strong'].map(color);
  const day = light(panel) > light(ink);
  const tone = name => (day ? bright(color(name)) : color(name));
  const muted = day ? mix(panel, ink, 0.34) : strong;
  return {
    panel: day ? ink : panel, ink: day ? panel : ink, muted, clearing: muted,
    working: tone('--state-working, var(--accent)'), reviewing: tone('--cyan'), waiting: tone('--orange'), ready: tone('--green'),
    done: tone('--purple'), failed: tone('--red'), planning: tone('--yellow'),
  };
};

/** The default world of a theme that has none of its own. */
const tinted = color => {
  const [accent, green, purple, cyan] = ['--accent', '--green', '--purple', '--cyan'].map(color);
  return {
    air: { day: 'petals', night: 'fireflies' },
    day: {
      ground: mix('#93c765', green, 0.4), water: mix('#45b7c9', cyan, 0.5), wall: mix('#fbf1dc', accent, 0.08),
      roof: [accent, purple, mix(accent, '#e2694a', 0.6), mix(green, '#e5a63f', 0.6)], accent,
    },
  };
};

export async function worldOf(theme, adapt) {
  const source = availableThemes().find(item => item.id === theme);
  const sorry = error => {
    console.error(`Could not draw the ${theme} Townlet world. Using the theme colours instead.`, error);
    describe = tinted;
  };
  let describe = tinted;
  if (source?.townlet) {
    try {
      const { default: world, agents } = await import(source.base + source.townlet);
      describe = color => {
        const base = typeof world === 'function' ? world(color) : world;
        return adapt && agents ? adapt(base, agents) : base;
      };
    } catch (error) {
      sorry(error);
    }
  }
  let colors = '';
  let world = null;
  const make = color => {
    const { day, night, ...rest } = describe(color);
    const both = { day: { ...themed(color), ...day }, night: { ...themed(color), ...night } };
    if (colors !== JSON.stringify(both)) {
      world = defineWorld({ id: theme || 'default', ...rest, ...both });
      colors = JSON.stringify(both);
    }
    return world;
  };
  return color => {
    try {
      return make(color);
    } catch (error) {
      sorry(error);
      return make(color);
    }
  };
}
