// The river market. Distances here are floor units. Water lines and petals
// share a tile so they stay put when the view moves between runs. While the
// main agent works, sky lanterns lift off the pagoda for commands, letters
// folded into paper boats float in for reading, a brush paints a fresh
// lantern for editing and incense curls up for thinking; finished work
// is a paper lantern lit on a lantern tree on a river barge.
const ink = '#13243a';
const vermilion = '#df4931';
const straw = '#ffce75';
const ivory = '#fff3cc';
const skin = '#a4c662';
const coats = ['#2e5c86', '#b83730', '#23695e', '#71426e'];

const palette = {
  light: {
    ground: '#98d4cc', ripple: '#f8fff0', shade: '#50969b', foam: '#fff7dc',
    post: ink, rim: '#693729', top: '#ffc47a', wall: '#a7442e', roof: '#275570',
    window: '#ffdd96', timber: '#8c382b', leaf: '#368973', bloom: '#f98173',
    light: '#ffe8a7', link: '#355d67', ring: '#163765', shadow: '#3054654d',
    ruin: '#91aca1', ruinEdge: '#4d7476', off: '#6c8584',
    smoke: '#4f7479', censer: '#3d2a2a', ember: '#ff8a3d', barge: '#8c4a32', bargeTop: '#d99a5c',
  },
  dark: {
    ground: '#0c3448', ripple: '#44899c', shade: '#092039', foam: '#8cc9c7',
    post: '#efb660', rim: '#efa34e', top: '#a95a3c', wall: '#472a36', roof: '#154864',
    window: '#ffb533', timber: '#472637', leaf: '#1b675e', bloom: '#fc685b',
    light: '#ffcb58', link: '#f4c077', ring: '#a1ffef', shadow: '#06172fc9',
    ruin: '#354858', ruinEdge: '#6a8390', off: '#405561',
    smoke: '#cfe3e4', censer: '#1b1420', ember: '#ffcb58', barge: '#3a2230', bargeTop: '#8c4c35',
  },
};

const place = (x, y, art, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const reflect = art => art + `<g transform="scale(-1 1)">${art}</g>`;
const dot = (x, y, r, color) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}"/>`;
const strokes = (d, color, w = 1) => `<path d="${d}" stroke="${color}" stroke-linecap="round" stroke-width="${w}" fill="none"/>`;
const shape = (d, color) => `<path d="${d}" fill="${color}"/>`;

function ground({ palette: p }) {
  let svg = '';
  for (let i = 0; i < 36; i++) {
    const x = (i * 197 + i * i * 13) % 498 + 14;
    const y = (i * 73 + i * i * 5) % 354 + 10;
    svg += strokes(`M${x} ${y}h${6 + i % 12}m5 0h3m-17 4h9`, i % 3 ? p.ripple : p.shade, 1.5);
  }
  const pads = shape('M0 0L12 -4A14 6 0 1 0 14 0ZM-24 9a9 4 0 1 0 18 0a9 4 0 1 0 -18 0', p.leaf)
    + shape('M0 0Q-10 0 -10 -8L-4 -6L0 -13L4 -6L10 -8Q9 0 0 0', '#ffa1a0')
    + dot(0, -4, 2, ivory);
  const petal = shape('M0 0q1 -6 9 -5l-2 2 2 1Q5 2 0 0', '#ff9387');
  return { tile: { width: 550, height: 380, svg: `<g opacity=".44">${svg}</g>`
    + place(82, 68, pads) + place(406, 275, pads, .75)
    + place(291, 179, petal) + place(307, 172, petal, .65)
    + place(105, 299, petal) + place(458, 55, petal, .7) } };
}

function lantern(p) {
  return strokes('M0 -12V12', ink, 1.6)
    + shape('M-4 -8h8v16h-8Z', ink)
    + `<rect x="-6" y="-6.5" width="12" height="13" rx="4.8" fill="${vermilion}"/>`
    + `<g class="ff-glow">${dot(0, 0, 5, p.window)}${dot(0, 1, 3, ivory)}</g>`
    + strokes('M-5 -2H5M-5 2H5', '#cd4b29', .7);
}

// Tiled eaves sweep up past the corner posts. Each smaller storey
// repeats the bottom one's paper screens and the twin lamps.
function storey(p) {
  let lattice = '';
  for (let i = -36; i <= 36; i += 6) lattice += `M${i} -21V0`;
  return shape('M-42 0V-25H42V0Z', p.timber)
    + shape('M-37 -2V-20H37V-2Z', p.window)
    + strokes(lattice + 'M-38 -11H38', p.timber, 1.6)
    + strokes('M-42 -23V-1M42 -23V-1M-14 -23V-1M14 -23V-1M-46 0H46', vermilion, 4)
    + reflect(place(48, -12, lantern(p), .95))
    + shape('M-60 -29Q-34 -26 -14 -44H14Q34 -26 60 -29L48 -20H-48Z', ink)
    + shape('M-60 -32Q-36 -29 -12 -46H12Q36 -29 60 -32Q40 -24 0 -24Q-40 -24 -60 -32', p.roof)
    + strokes('M-60 -32Q-35 -28 -12 -46H12Q35 -28 60 -32M-58 -28Q0 -17 58 -28', straw, 1.5)
    + reflect(strokes('M8 -40L15 -28M16 -37L26 -28M26 -34L37 -29', '#88afb1', 1.4));
}

function cherry(p) {
  const crown = [[-16,-28,10], [-8,-40,9], [3,-36,13], [14,-44,9], [18,-29,10], [2,-24,9]];
  return strokes('M-4 2L3 -19L-7 -34M2 -16L17 -35M-1 -26L-15 -29', p.timber, 5)
    + crown.map(([x, y, r]) => dot(x, y, r, p.bloom) + dot(x - 5, y - 3, r * .6, '#ffb799')
      + dot(x + 3, y + 2, 2, ivory)).join('');
}

function deck(kit, rx, ry, side) {
  const p = kit.palette;
  return `<ellipse cy="${side + 4}" rx="${rx + 10}" ry="${ry + 5}" fill="none" stroke="${p.foam}" stroke-width="1.4" stroke-dasharray="32 10 6 4"/>`
    + kit.disc({ rx, ry, side, rim: 'rim', rimWidth: 2 })
    + `<ellipse rx="${rx - 5}" ry="${ry - 4}" fill="none" stroke="${p.timber}" stroke-width="2"/>`;
}

function hall(kit) {
  const p = kit.palette;
  const tier = storey(p);
  const roof = place(0, -56, tier, .56) + place(0, -33, tier, .79) + place(0, -5, tier);
  const bridge = shape('M-24 20H24L38 54H-38Z', p.timber)
    + strokes('M-23 26H23M-26 33H26M-30 41H30M-33 49H33', straw, 3)
    + reflect(strokes('M23 21V9L39 43V55M30 34V23', vermilion, 4) + dot(23, 9, 3, straw) + dot(39, 43, 3, straw));
  return {
    svg: deck(kit, 92, 44, 10) + reflect(place(65, -6, cherry(p)))
      + strokes('M0 -76V-96', ink, 3) + dot(0, -94, 3, straw) + dot(0, -87, 2, straw)
      + roof + shape('M-12 -1V-18H12V-1Z', ink)
      + strokes('M-73 16V28M-60 23V34M-48 27V38M73 16V28M60 23V34M48 27V38', p.timber, 3)
      + reflect(strokes('M43 26L77 15', vermilion, 4) + place(49, 15, lantern(p))),
    front: bridge, creature: [0, 5], creatureScale: 1.76, lamps: [[-78, 18], [78, 18]], label: 103,
  };
}

// Each boat carries an orc. The lead boatman wears a knotted headband,
// the reader has spectacles and the crew tie their hair up with flowers.
function creature({ palette: p }, kind, spot) {
  const leader = kind === 'main', reader = kind === 'advisor';
  const coat = coats[(spot?.index ?? 0) % coats.length];
  return shape('M-10 9L-8 1Q0 -4 8 1L10 9Z', coat)
    + strokes('M-5 0L2 8M5 0L-2 8', ivory, 1.4)
    + reflect(shape('M6 -11L15 -14Q14 -7 7 -5', skin) + dot(8, 6, 2.5, skin))
    + dot(0, -7, 9, skin) + dot(1, -18, 4, ink)
    + shape('M-9 -9Q-11 -17 0 -17Q11 -17 9 -9L5 -13Q-2 -10 -9 -9', ink)
    + (leader ? strokes('M-9 -11Q0 -14 9 -11L13 -14', vermilion, 3)
      + strokes('M-5 -12l1 -1M0 -12l1 -1M5 -11l1 -1', ivory, 1.6)
      : dot(6, -14, 3.3, p.bloom) + dot(6, -14, 1.6, straw))
    + reflect(dot(3.5, -7, 1.5, ink) + shape('M3 -1L4 -5L6 -1Z', ivory))
    + strokes('M-2 -2Q0 0 2 -2', ink, .9)
    + (reader ? reflect(`<circle cx="3.5" cy="-7" r="3" fill="none" stroke="${ink}" stroke-width="1"/>`) : '');
}

// Workers run covered stalls. Subagents paddle out from them in skiffs.
function skiff(p, retired = false) {
  return `<ellipse cy="19" rx="46" ry="11" fill="${p.shadow}"/>`
    + strokes('M-41 22Q-24 30 14 29M19 28L33 25M36 22L46 19', p.foam, 1.6)
    + shape('M-45 -9Q0 8 45 -9L30 14Q0 25 -30 14Z', retired ? p.ruin : p.top);
}

function hull(p, retired = false) {
  return shape('M-45 -8Q0 16 45 -8L31 17Q0 27 -31 17Z', retired ? p.ruinEdge : p.wall)
    + strokes('M-44 -6Q0 17 44 -6M-34 12Q0 23 34 12', retired ? p.ruin : p.rim, 2);
}

function station(kit, kind, { index, side }) {
  const p = kit.palette;
  const sail = coats[(index + 1) % coats.length];
  const shop = kind === 'worker';
  const ribs = strokes('M-29 0V-26H29V0', p.timber, 3);
  const curtain = shape('M-34 -25H34V-12L24 -10L15 -13L5 -10L-5 -13L-15 -10L-24 -13L-34 -11Z', sail)
    + strokes('M-14 -23v9M0 -23v9M14 -23v9', ivory, 3);
  const canopy = shape('M-39 -26L-24 -42H24L39 -26Z', p.roof)
    + strokes('M-25 -42H25M-39 -26H39', straw, 2)
    + reflect(place(31, -14, lantern(p), .7));
  const kite = strokes('M-23 1V-42', p.timber, 2)
    + shape('M-21 -41Q-5 -28 -9 -10L-31 -15Q-20 -25 -21 -41', sail)
    + dot(-19, -21, 4.5, ivory) + dot(-19, -21, 2.8, vermilion);
  const counter = strokes('M-27 12H27', p.timber, 6) + strokes('M-29 9H29', straw, 2)
    + place(18, 6, lantern(p), .57);
  const oar = strokes('M5 3L31 24', straw, 2) + strokes('M23 18L32 25', p.timber, 4);
  const face = art => `<g transform="scale(${side} 1)">${art}</g>`;
  return {
    svg: shop ? deck(kit, 43, 22, 7) + ribs + curtain + canopy : skiff(p) + face(kite),
    front: shop ? counter : hull(p) + face(oar),
    rim: { rx: 43, ry: shop ? 22 : 16 }, lamp: [side * 35, 7],
    creature: [0, 0], job: [-side * 20, 7], label: 52, queuedLabel: 49,
  };
}

function ruin({ palette: p }, kind) {
  const boat = skiff(p, true) + strokes('M-23 2V-22L-16 -29', p.ruinEdge, 2) + hull(p, true);
  return { svg: boat + (kind === 'worker' ? strokes('M-28 -4L22 -9M-15 -10L25 -2', p.ruinEdge, 3) : ''), lamp: [26, 2] };
}

function advisor(kit) {
  const p = kit.palette;
  return {
    svg: deck(kit, 45, 22, 9) + place(21, -7, cherry(p), .8) + kit.books({ x: -20, y: 4 }),
    front: kit.openBook(), rim: { rx: 45, ry: 22 }, label: 60,
    lamp: [-33, 0], creature: [0, -5], creatureScale: 1.25, page: [0, 4],
  };
}

function koi(color) {
  return shape('M-5 0Q-1 -7 8 -3Q16 2 5 4L0 7L1 3L-5 1Q-8 6 -13 6L-10 0L-13 -5Q-9 -5 -5 0', ivory)
    + shape('M-10 0Q-3 -2 1 1L-2 3L-6 1Z', color) + dot(4, -1, 3.4, color) + dot(8, -.4, 1, ink);
}

function crate({ palette: p }) {
  return `<g stroke="${p.shade}" stroke-width=".65">${koi(vermilion)}</g>`
    + shape('M-5 -10H6V-5H-5Z', straw) + strokes('M0 -10v5M-5 -11v7M6 -11v7', vermilion, 1.8);
}

// A sky lantern: a paper shade over its flame.
function skyLantern(p) {
  return shape('M-4.5 -6H4.5L3.4 4H-3.4Z', p.window)
    + strokes('M-4.5 -6H4.5M-3.4 4H3.4', vermilion, 1.4)
    + strokes('M0 -5.2V3.2', p.light, 1) + dot(0, 5.6, 1.3, straw);
}

// A paper boat folded from a letter, its seal on the sail.
function paperBoat() {
  return shape('M-8 0H8L4.5 4.5H-4.5Z', ivory) + shape('M-4.5 0L0 -8L4.5 0Z', '#f3e3b3')
    + strokes('M-5 2.2H3', '#b9a882', .9) + dot(0, -2.6, 1.3, vermilion);
}

// The main agent's work about the pagoda.
function work(kit, kind) {
  const p = kit.palette;
  const at = (x, y, art) => `<g transform="translate(${x} ${y})">${art}</g>`;
  const time = (duration, delay) => `style="animation-duration: ${duration}s; animation-delay: ${delay}s"`;
  if (kind === 'run') {
    // Sky lanterns lifting off past the eaves.
    return [[-42, -66, 0], [44, -74, -1.2], [58, -62, -2.4], [-56, -54, -1.8]]
      .map(([x, y, delay]) => at(x, y, `<g class="ff-rise" ${time(3.6, delay)}>${skyLantern(p)}</g>`)).join('');
  }
  if (kind === 'read') {
    // Letters folded into paper boats, floating in to the foot of the bridge.
    return [[-58, 58, 0], [62, 54, -1.1], [-94, 40, -2]].map(([x, y, delay]) => at(x, y,
      `<g class="ff-drift" ${time(3.4, delay)}>${strokes('M-9 6H-3M2 6.5H8', p.foam, 1.3)}`
      + `<g class="ff-bob" ${time(1.9, delay)}>${paperBoat()}</g></g>`)).join('');
  }
  if (kind === 'edit') {
    // A fresh paper lantern hung from the eave, a brush painting it.
    const marks = ['M-4.4 -5.6q3 -2 6 0', 'M-4.6 -.4h8.4', 'M-3.4 4.6q3 1.4 6 -.6']
      .map((d, index) => `<path class="ff-blink" ${time(1.8, -index * 0.6)} d="${d}" stroke="${vermilion}" stroke-width="2" stroke-linecap="round" fill="none"/>`).join('');
    const paper = strokes('M33 -25V-21', ink, 1.3)
      + at(33, -10, shape('M-4.4 -11H4.4V-8.8H-4.4ZM-4.4 8.8H4.4V11H-4.4Z', ink)
        + `<rect x="-8.6" y="-9.4" width="17.2" height="18.8" rx="7" fill="${ivory}"/>`
        + strokes('M-8 -3H8M-8 3H8', '#e3d3a6', .9) + marks);
    const brush = `<g class="ff-sway" ${time(.9, 0)}>${strokes('M43 -8L57 4', p.timber, 3)}`
      + shape('M43.6 -7.2L39.6 -11.8Q38.2 -13.4 40 -10.4L41.2 -5.8Z', ink) + strokes('M42.4 -6.2L44.8 -9', straw, 2) + '</g>';
    return paper + brush;
  }
  // Incense curling up from a censer before the door.
  const curl = 'M0 0c-3 -3 3 -6 0 -9s3 -6 0 -9';
  return shape('M-41 10H-25L-27 18H-39Z', p.censer) + shape('M-42.5 8.4H-23.5V11H-42.5Z', straw)
    + strokes('M-37.5 18.4V21.4M-28.5 18.4V21.4', p.censer, 2) + strokes('M-38 14H-28', straw, 1)
    + `<circle class="ff-glow" cx="-33" cy="8" r="2.4" fill="${p.ember}"/>`
    + [[-34.5, 5, 0], [-31.5, 5, -1.5], [-33, 5, -3]].map(([x, y, delay]) => at(x, y,
      `<path class="ff-rise" ${time(4.5, delay)} d="${curl}" stroke="${p.smoke}" stroke-width="2" stroke-linecap="round" fill="none"/>`)).join('');
}

// A lantern tree on a flat river barge: a mast with bamboo yards that
// shorten as they rise, and each finished batch of work lights a lantern
// under one, the lowest yard first.
function pile(kit) {
  const p = kit.palette;
  const yards = [8, 7, 6, 5, 4].map((count, row) => {
    const x = (count - 1) * 5.5 + 4.1;
    return place(0, -10 * row - 9.8,
      strokes(`M-${x}-.9Q-${x - 2} .1 -${x - 6} 0H${x - 6}Q${x - 2} .1 ${x}-.9`, p.timber, 1.85)
      + strokes(`M-${x - 1}-.8H${x - 1}`, p.top, .96)
      + strokes('M-1.1-1.05V.45M1.1-1.05V.45', p.post, .72)
      + dot(-x, -.92, 1.13, straw) + dot(x, -.92, 1.13, straw));
  }).join('');
  return {
    svg: `<ellipse cy="12.3" rx="52" ry="5.5" fill="${p.shadow}"/>`
      + `<path d="M-51-4Q-48-7-37-7H37Q48-7 51-4L46 4H-46Z" fill="${p.bargeTop}"/>`
      + `<path d="M-49-3H49L43 .8H-43Z" fill="${p.top}"/>`
      + `<path d="M-51-5Q-46 1-33 1H33Q46 1 51-5Q50 2 39 11Q28 14 0 14T-39 11Q-49 3-51-5Z" fill="${p.barge}" stroke="${p.shade}" stroke-width="1"/>`
      + `<path d="M-51-5Q-45 1-32 1H32Q45 1 51-5L47 2Q40 5 16 5H-16Q-40 5-47 2Z" fill="${p.top}"/>`
      + `<path d="M-50-4Q-45 1-32 1H32Q45 1 50-4M-41 9Q-32 12 0 12T41 9" fill="none" stroke="${p.rim}" stroke-width="1.3"/>`
      + `<path d="M-45 3Q-34 6 0 6T45 3" stroke="${p.bargeTop}" stroke-width="1.3" fill="none"/>`
      + reflect(`<path d="M46-1l5-6-1 6-3 3Z" fill="${p.post}"/>`
        + `<path d="M26 7l3-1.8 3 1.4-3 1.7Z" fill="${p.post}"/>`
        + `<path d="M12 7.8l11-.4m11-1 5-.8" stroke="${p.bargeTop}" stroke-width="1.2" fill="none"/>`)
      + `<path d="M-4.8 8L0 5.2 4.8 8 0 10.7Z" fill="${p.post}"/><circle cy="8" r="1.2" fill="${p.barge}"/>`
      + `<path d="M-44 12.5q8 2 18 2.5M-21 16l12 .6M22 15l12-1M39 13l6-1.4" stroke="${p.foam}" stroke-width="1.25" fill="none"/>`
      + `<path d="M-5 15.1H7m4 1.2h6M-31 17l6-.3" stroke="${straw}" opacity=".8" stroke-width="1"/>`
      + `<path d="M0-1V-50" stroke="${p.timber}" stroke-width="3.1"/>`
      + `<path d="M-.8-2V-50" stroke="${p.top}" stroke-width="1.1"/>`
      + yards + shape('M-2.4-49.6L0-52 2.4-49.6 0-48Z', straw),
    from: [0, -14], step: [11, 10],
  };
}

function piece(kit, failed) {
  const p = kit.palette;
  return strokes('M0-9.7V-7.8M0-1.6V-.3', p.post, 1.06)
    + shape('M-2.4-8.8H2.4V-7.2H-2.4ZM-2-2.1H2V-.6H-2Z', ink)
    + `<path d="M-1.9-8.1Q-4.3-7.6-4.3-5.1Q-4.3-2.3-2.1-1.5Q0-1.15 2.1-1.5Q4.3-2.3 4.3-5.1Q4.3-7.6 1.9-8.1Z"
        fill="${failed ? vermilion : p.rim}" stroke="${failed ? '#9c2a1d' : p.bargeTop}" stroke-width=".7"/>`
    + (failed ? kit.failureMark({ y: -4.75, fill: null, ink: ivory })
      : `<ellipse cy="-4.85" rx="3.1" ry="3.38" fill="${p.light}"/><ellipse cy="-4.77" rx="1.94" ry="2.99" fill="${ivory}"/>`
        + '<path d="M-3.85-6.2Q0-5.6 3.85-6.2M-3.8-3.84Q0-3.2 3.8-3.84" stroke="#d0913a" opacity=".72" stroke-width=".64" fill="none"/>')
    + strokes('M-1.8-8.4H1.8M-1.3-1H1.3', p.post, .62);
}

// Both the live floor and the boat scenes look across the same river.
export const banks = {
  dark: new URL('./moonrise.webp', import.meta.url).href,
  light: new URL('./sunset.webp', import.meta.url).href,
};

export default {
  palette, ground, hall, creature, station, ruin, advisor, crate, work, pile, piece, mirror: true,
  backdrop: ({ palette: p, mode }) =>
    `linear-gradient(transparent 8%, ${p.ground} 29%, ${p.shade} 120%), url("${banks[mode]}") 50% -35% / 100% 62% no-repeat ${p.ground}`,
  blip: (_, direction) => place(0, 0, koi(direction === 'down' ? vermilion : '#d5861c'), .55),
  page: () => shape('M-7 -3L7 -5L9 3L-5 5Z', ivory) + dot(3, 1, 1.8, vermilion),
  path: ({ palette: p }) => [
    { color: p.shade, width: 7, opacity: .55 },
    { color: p.foam, width: 4, opacity: .76 },
    { color: p.shade, width: 2, dash: '2 8' },
  ],
};
