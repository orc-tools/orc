// The Factory uses the same caldera as Home, but its moving pieces are
// lightweight SVG. It can open without loading the 3D scenes.
const at = (x, y, svg, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${svg}</g>`;
const part = (name, svg) => `<g class="dino-${name}">${svg}</g>`;
const path = (d, fill, stroke = 'none', width = 1) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`;
const line = (d, stroke, width) => path(d, 'none', stroke, width);
const oval = (x, y, rx, ry, fill) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"/>`;
const dot = (x, y, r, fill) => oval(x, y, r, r, fill);

const ink = '#211929', ivory = '#fff0d0', honey = '#ffbd57', fire = '#fa642b';
const slate = { hide: '#665972', light: '#96869f', shade: '#40364e', chest: '#bf8b7e' };
const iris = { hide: '#a88ad9', light: '#e4c6fa', shade: '#664586', chest: '#ffe1ba' };
const blue = { hide: '#6fa6cc', light: '#ade0ef', shade: '#365478', chest: '#ffe2b4' };

function eye(x, y, size = 1) {
  return at(x, y, part('blink',
    dot(0, 0, 3.1, ink) + dot(.15, .1, 2.55, honey) + dot(.43, -.18, 2.08, '#191323')
    + dot(1.04, -1.1, .84, '#fff') + dot(-.6, .59, .32, ivory)), size);
}

// The feet keep their spot while the tail counterbalances each nod.
function rex() {
  const { hide, light, shade, chest } = slate;
  const tail = path('M-5-5Q-13 1-18-4Q-23-8-26-5Q-23-6-19 0Q-13 8-4 5Z', shade, ink)
    + path('M-7-4Q-13 0-18-4Q-21-6-23-5Q-20-5-17-1Q-12 3-6 0Z', hide)
    + path('M-19-4l2-1 .8 2M-16-2l2-2 1 2M-12-2l1-3 3 2', fire);
  const body = path('M-8-3Q-8-11 3-13L10-10Q8-6 9-1Q10 7 1 8Q-10 9-8-3Z', hide, ink)
    + path('M-7-1Q-2 6 5 4L1 8Q-7 8-7-1Z', shade)
    + path('M7-9Q4-2 1-1Q0 5-3 6Q9 9 8-2L8-8Z', chest)
    + path('M-7-5l-4-2 4-1 2-4 3 3 1-5 4 3', fire, ink, .65);
  const haunch = path('M-8 7Q-13 3-9-3Q-5-8-1-3Q1 2-4 7L-3 10Q-1 10 0 12H-9Z', hide, ink)
    + path('M-9 4Q-6 6-3 2L-5 7L-4 10H-8Z', shade)
    + path('M-9 1Q-9-4-5-4L-7-2Z', light)
    + path('M-1 12l-2-1-1 1M-5 12l-1-1-1 1', ivory);
  const arm = path('M2-5Q5-6 5-3L7-2L8 0L6 1L5 0Q0 0 2-5Z', hide, ink, .8)
    + path('M6 .4L7-1 8 1M4.5 0L5.6-.8 5.9 1Z', ivory);
  const crest = path('M-3-9L-7-11L-5-13L-9-17L-5-18L-7-23L-2-22Q-1-25 1-26L3-23L7-25L7-21Z', fire, ink, .85)
    + path('M-6-22L-3-21L-4-20M-1-22L1-25L1-22M4-23L6-24L5-22', honey);
  const head = path('M-5-16C-5-23 5-25 10-20Q12-18 16-17C22-15 21-8 15-8H4Q-5-8-5-16Z', hide, ink, 1.1)
    + path('M-4-16Q-2-23 5-22Q0-21-1-15Q-2-11 5-9Q-4-9-4-16Z', shade)
    + path('M1-20Q6-24 10-19L14-17Q10-17 8-19Q6-21 1-20Z', light)
    + path('M1-12Q7-10 11-11L19-12Q19-8 14-8.5H6Z', shade)
    + line('M1-13Q6-10 12-11L19-12', ink, 1)
    + path('M8-11l1 1.9 1-1.9M13-11l1 1.6 1-1.85', ivory)
    + oval(16.1, -14.45, .93, .59, ink) + eye(5.7, -16.5, 1.14)
    + dot(.2, -14.3, .65, honey) + dot(1.4, -15.4, .45, fire);
  return part('tail', tail)
    + path('M3 5H8L7 9Q11 9 11 11H3Z', shade, ink)
    + part('chest', body + part('paw', arm) + part('sniff', crest + head)) + haunch;
}

function trike() {
  const { hide, light, shade, chest } = blue;
  const frill = path('M-11-4C-20-7-18-16-14-16Q-13-23-6-21Q0-27 6-21Q13-23 14-16C18-16 20-7 11-4Z', shade, ink, 1.2)
    + path('M-13-8Q-19-16-12-15Q-12-21-6-19Q0-25 6-19Q12-21 12-15Q19-16 13-8Q8-16 0-16Q-8-16-13-8Z', hide)
    + path('M-13-13l2-2 1 4M-7-17l3-1-1 4M-2-19l2-2 2 2-2 3M7-17l-3-1 1 4M13-13l-2-2-1 4', honey);
  const horns = path('M-10-10L-12-22L-5-12M10-10L12-22L5-12', ivory, ink, .82);
  const face = oval(0, -6, 11, 9.7, hide) + oval(0, -11, 4, 2.4, light)
    + eye(-6.2, -6, .84) + eye(6.2, -6, .84)
    + oval(0, -.65, 5.94, 4.3, chest)
    + path('M-2-3L0-10L2-3Q0-1-2-3Z', ivory, ink, .75)
    + dot(-3, -.8, .63, ink) + dot(3, -.8, .63, ink) + line('M-2 1Q0 2.5 2 1', ink, .8);
  return path('M-11 6Q-14-4 0-6Q14-4 11 6L10 11H4L3 8H-3L-4 11H-10Z', shade, ink)
    + path('M-10 9H-5V6H-10ZM5 9H10V6H5Z', hide)
    + part('nuzzle', frill + horns + face);
}

function bronto() {
  const { hide, light, shade, chest } = iris;
  const neck = path('M-2 2Q5-3 3-14C1-25 18-26 18-18Q20-12 10-12Q11 1 5 5Z', hide, ink)
    + path('M2 3Q8 0 7-13Q12-11 17-15Q15-12 9-13Q10 2 4 5Z', chest)
    + path('M4-18Q4-23 12-22Q6-21 4-18Z', light)
    + eye(9.4, -18.6, .86) + dot(16, -17, .62, ink)
    + line('M12-15Q14-14 17-15.5', ink, .8);
  return part('tail', path('M-9-2Q-16 4-21-1Q-19 8-9 6Z', shade, ink))
    + path('M-12 4L-11 11H-6L-5 6H0V11H5V3Z', shade, ink)
    + part('browse', neck)
    + path('M-14 3C-14-7 0-8 6 1Q7 8-4 8Q-14 8-14 3Z', hide, ink)
    + path('M-13 3Q-6 8 5 3Q5 7-4 7Q-11 7-13 3Z', chest)
    + dot(-8, -.6, 1.6, light) + dot(-4, -2, 1, light);
}

function hatchling(skin) {
  const chick = oval(0, -5, 10, 11, ink) + oval(0, -5, 9, 10, skin.hide)
    + eye(-4.4, -7, .91) + eye(4.4, -7, .91) + oval(0, -2, 4, 2.8, skin.chest)
    + line('M-2-2Q0 0 2-2', ink, .8)
    + path('M-9-13Q-7-23 4-20L9-14L5-15L2-12L-2-15L-5-12Z', ivory, ink)
    + dot(-2, -17, 1.2, skin.shade);
  return part('peek', chick)
    + path('M-12-2L-7 1L-4-3L0 1L4-2L7 1L12-2Q12 12 0 12Q-12 12-12-2Z', ivory, ink, 1.15)
    + path('M-11 0L-7 2Q-6 10 7 9Q-7 15-11 0Z', '#d5a176')
    + dot(5, 5, 1.7, skin.shade) + dot(1, 8, 1, skin.hide);
}

// Each outcrop has a lit top, a split in the rock and columns below it.
// The same outline places its selection ring and the ends of the paths.
function outcrop(kit, rx, ry, top = kit.palette.shelf) {
  const p = kit.palette;
  const sides = path('M-45-1L-41 10L-34 13L-30 21L-19 20L-13 27L-5 26L1 34L15 29L19 23L31 21L34 14L41 11L45-1Z', p.wall, ink, 1.2)
    + path('M-42 4L-30 10L-31 19L-35 14L-40 10ZM-23 14L-10 17L-9 25L-14 26ZM3 18L17 15L14 28L3 32ZM22 15L33 10L29 20L19 22Z', p.facet)
    + path('M-42 2L-23 12L1 17L25 13L42 3L38 9L22 16L15 17L11 25L12 17L-1 21L-23 15L-26 19L-27 14Z', fire)
    + path('M-26 13L-9 16L-3 19L-14 17ZM9 17L28 12L20 16Z', honey);
  const lid = path('M-45-1L-37-12L-18-18L4-21L26-17L40-10L45 0L35 10L13 18L-7 19L-30 13Z', top, p.edge, 1.1)
    + path('M-44-1L-32-6L-10-6L-25 1L-30 12ZM7 18L20 7L40 2L34 9Z', p.plane)
    + line('M-34-11L-20-15L-14-14M25-14L35-10L38-5M-23 10L-16 13L-9 13M18 13L27 9', p.edge, .8)
    + path('M-31 13L-20 5L-11 5L-20 7L-24 12ZM33 11L24 5L33 8L37 7Z', fire);
  return `<g transform="scale(${kit.n(rx / 45)} ${kit.n(ry / 21)})">${kit.shadow(40, 12, 24)}${sides}${lid}</g>`;
}

function crystals(x, y, size = 1) {
  return at(x, y,
    path('M-6 0L-10-10L-4-8L-1-22L4-16L3-7L9-12L7-2L1 1Z', '#c64a2a', ink, .9)
    + path('M-6-1L-9-9L-4-6L-1 0ZM-4-8L-1-21L2-14L-1-1ZM2 0L5-8L8-10L6-3Z', fire)
    + path('M-4-8L-1-21L0-15L-3-3ZM3-4L8-10L6-5ZM-7-5L-9-9L-6-6Z', honey)
    + path('M-3-11L-1-20L-1-16Z', ivory), size);
}

function page() {
  return path('M-6-4L4-7L7 4L-3 7Z', ivory, ink) + line('M-3-2L2-3M-2 1L3 0', '#9d6149', 1.2);
}

function egg(size = 1) {
  return at(0, 0, oval(0, -4.5, 4.9, 6.25, ivory) + dot(-1.6, -6.3, .95, slate.hide)
    + dot(2.1, -4.6, .8, slate.hide) + dot(-.8, -2.5, .64, slate.hide)
    + path('M-7-3Q0 0 7-3L5 1Q0 4-5 1Z', '#bc7246', ink, .9), size);
}

const stationRim = { rx: 43, ry: 21 };
const hallRim = { rx: 96, ry: 44 };

export default {
  articulated: true,
  palette: {
    light: {
      ground: '#f3e4d7', dust: '#b26040', shadow: 'rgba(66, 31, 42, .19)',
      shelf: '#bc9390', nest: '#d8ae89', plane: '#aa7d78', facet: '#6d4b51', wall: '#473443', edge: '#ffdac0',
      post: '#522e33', rail: '#693e40', bed: '#99503b', seam: '#ffb569', stud: '#773c2a',
      ruin: '#c6aba3', ruinEdge: '#775661', off: '#ada09d', crate: ivory, blip: '#9e360b',
    },
    dark: {
      ground: '#17151c', dust: '#f2884b', shadow: 'rgba(8, 4, 12, .52)',
      shelf: '#716172', nest: '#866461', plane: '#55495d', facet: '#473749', wall: '#2c2436', edge: '#da9a72',
      post: '#f3c391', rail: '#301f27', bed: '#b4502d', seam: '#fd9e48', stud: '#6d3524',
      ruin: '#3a3141', ruinEdge: '#8f7581', off: '#625665', crate: ivory, blip: '#fff6ac',
    },
  },

  // Keep the distant rim fixed as the floor pans. Resolve the painting
  // against the plugin, since the stage's background lives in Orc's CSS.
  backdrop({ mode, palette: p }) {
    const sky = new URL(mode === 'light' ? 'caldera-day.webp' : 'caldera.webp', import.meta.url);
    return `radial-gradient(ellipse 44% 41% at 50% 46%, ${fire}1c, transparent),
      linear-gradient(${p.ground}, transparent 38%),
      radial-gradient(ellipse 63% 36% at 50% 59%, color-mix(in srgb, ${p.ground} 90%, transparent),
        color-mix(in srgb, ${p.ground} 68%, transparent) 53%, transparent),
      url("${sky.href}") center bottom / 100% 100% no-repeat ${p.ground}`;
  },

  ground({ palette: p }) {
    const ash = [[42, 42, 1.5], [76, 29, .8], [253, 91, 1.1], [398, 48, 1.6],
      [457, 195, 1.1], [151, 261, 1.6], [164, 252, .9], [288, 299, 1], [68, 127, 1]];
    return { tile: {
      width: 492, height: 336,
      svg: `<g opacity=".46">${ash.map(([x, y, r]) => dot(x, y, r, p.dust)).join('')}
        ${path('M312 166l6-7-3 6ZM323 157l2-4-1 4ZM27 310l3-6 1 3Z', p.dust)}</g>`,
    } };
  },

  hall(kit) {
    return {
      svg: outcrop(kit, hallRim.rx, hallRim.ry)
        + crystals(-53, -13, 1.76) + crystals(52, -16, 1.45)
        + oval(-14, 24, 42, 10, kit.palette.shadow)
        + oval(51, 12, 23, 9, ink) + oval(51, 9, 23, 8, kit.palette.plane)
        + oval(51, 8, 18, 5, fire) + oval(51, 8, 13, 3, honey),
      creature: [-17, -3], creatureScale: 2.77, lamps: [[-78, -4], [78, -4]],
      scales: [49, -25], label: 92, labelClear: [-14, 25, 98, 102], rim: hallRim,
    };
  },

  station(kit, kind, spot) {
    const nursery = kind === 'subagent';
    const side = spot?.side || 1;
    const p = kit.palette;
    return {
      svg: outcrop(kit, stationRim.rx, stationRim.ry, nursery ? p.nest : p.shelf)
        + crystals(-25 * side, -4, nursery ? .62 : .85)
        + oval(0, 10, nursery ? 15 : 19, 4.5, p.shadow),
      creature: [0, -3], lamp: [31 * side, -2], job: [-25 * side, 8],
      label: nursery ? 48 : 56, labelClear: [0, 8, 36, 36], rim: stationRim,
    };
  },

  creature(kit, kind, spot) {
    if (kind === 'main') return rex();
    if (kind === 'advisor') return bronto();
    const i = (spot?.index || 0) % 3;
    const creature = kind === 'worker' ? [trike, bronto, rex][i]() : hatchling([slate, iris, blue][i]);
    // Look towards the work coming from the hall.
    return spot?.side > 0 ? `<g transform="scale(-1 1)">${creature}</g>` : creature;
  },

  ruin(kit) {
    const p = kit.palette;
    return { svg: kit.disc({ rx: 39, ry: 18, side: 8, top: 'ruin', wall: 'wall', rim: 'ruinEdge', dash: '5 5' })
      + line('M-26 1L-14-3L-8 1L3-5M-10-1L-9 6L3 9L8 17', p.wall, 1.8) };
  },

  advisor(kit) {
    return {
      svg: outcrop(kit, 49, 23) + crystals(-23, -8, .68) + kit.books({ x: 27, y: -3 }),
      front: at(4, -3, kit.openBook(), 1.38),
      creature: [-6, -6], creatureScale: 1.58, lamp: [-36, -1], page: [43, 6],
      label: 58, labelClear: [-5, 8, 50, 51], rim: { rx: 49, ry: 23 },
    };
  },

  // The forge only runs while the agent works. The engine selects the tool
  // and stops all its motion with the rest of the floor.
  work(kit, kind) {
    const flash = (x, y, delay) => at(x, y, `<path class="ff-flick" d="M0-5L1-1L4 0L1 1L0 5L-1 1L-4 0L-1-1Z" fill="${honey}" style="animation-delay:${delay}s"/>`);
    let tool;
    if (kind === 'run') {
      const cog = path('M-3-17H3L4-13L8-11L12-14L16-9L13-6L14-3L18-2V4L13 5L12 8L14 12L9 16L6 13L3 14L2 18H-4L-5 13L-8 12L-12 14L-16 9L-13 5L-14 3L-18 2V-4L-13-5L-12-8L-14-12L-9-16L-6-13L-4-14Z', honey, ink, 1.8)
        + dot(0, 0, 10, fire) + dot(0, 0, 7, ink) + dot(0, 0, 4, ivory);
      tool = at(0, -12, `<g class="ff-spin">${cog}</g>`) + flash(-18, -15, -.5) + flash(19, -4, 0);
    } else if (kind === 'read') {
      tool = at(-3, -22, kit.openBook(), 1.35)
        + at(3, -15, `<g class="ff-fall">${page()}</g>`);
    } else if (kind === 'edit') {
      const mallet = line('M0 0L-13-19', '#b87251', 5)
        + path('M-23-16L-10-26L-4-18L-17-8Z', ivory, ink, 1.5)
        + path('M-20-14L-7-23L-4-18L-17-8Z', '#a48c9d');
      tool = path('M-16-7H14L10-2H5L10 3H-10L-6-2Z', slate.shade, ink)
        + line('M-12-8H7', honey, 3)
        + at(11, 0, `<g class="ff-sway" style="animation-duration:.85s">${mallet}</g>`)
        + flash(-15, -12, 0) + flash(-3, -17, -.21);
    } else {
      tool = `<g class="ff-sway" style="animation-duration:1.9s">${egg(2.18)}</g>` + flash(15, -21, -.3);
    }
    return at(51, 7, tool);
  },

  pile(kit) {
    return {
      svg: outcrop(kit, 50, 10) + line('M-32 1L-15 5H17L32 1', kit.palette.edge, 1),
      from: [40, -14], step: [11.5, 8.3],
    };
  },

  piece(kit, failed) {
    return path('M-2-6Q-5-10-6-6L-5-4Q-7-1-4-1L-2-2H2Q5 0 6-2L5-4Q7-8 4-8L2-6Z', ivory, ink, .7)
      + (failed ? kit.failureMark({ y: -4.2 }) : '');
  },

  crate() { return egg(1.25); },

  page,

  blip({ palette: p }, direction) {
    return direction === 'up' ? dot(0, 0, 3.7, ivory) : path('M-5 0L0-4L5 0L0 4Z', p.blip, ink, .7);
  },

  path({ palette: p }) {
    return [{ color: p.rail, width: 10 }, { color: p.bed, width: 6 },
      { color: p.seam, width: 3.5 }, { color: p.stud, width: 4, dash: '1 11', cap: 'butt' }];
  },
};
