// Pocket's Factory floor (ui/yeet/factory.js): the handheld's own main board,
// seen through the shell. The floor is purple solder mask with traces and
// gold vias; the main agent is the game's hero, stood beside the processor: a
// black package on gold legs with a fan on its lid and the cartridge slot in
// its side. Every station is a little board of its own, rounded like the
// handheld, with a chip under a heat sink on it for a worker and a capacitor
// for a subagent, kept by a sprite out of the game: the hero, a slime or a
// ghost. The paths are the data bus, and finished jobs come home as
// cartridges. app-plugins/README.md documents the parts.

// A sprite from rows of letters, one pixel each, stood on its feet at 0,9.
function sprite(rows, colours, unit = 2) {
  const width = rows[0].length;
  const left = -width * unit / 2;
  const top = 9 - rows.length * unit;
  let svg = '';
  rows.forEach((row, r) => {
    for (let c = 0; c < width;) {
      const pixel = row[c];
      let run = 1;
      while (c + run < width && row[c + run] === pixel) run++;
      // A sliver of overlap, so no seam shows between two pixels.
      if (pixel !== '.') svg += `<rect x="${left + c * unit}" y="${top + r * unit}" width="${run * unit + 0.3}" height="${unit + 0.3}" fill="${colours[pixel]}"/>`;
      c += run;
    }
  });
  return svg;
}

const HERO = [
  '...ccccc...',
  '..ccccccc..',
  '.cccccccccc',
  '..sssssss..',
  '..sessses..',
  '..sssssss..',
  '.ttttttttt.',
  '.sttttttts.',
  '..ttttttt..',
  '..bbb.bbb..',
];
const SLIME = [
  '....ooo....',
  '..ooooooo..',
  '.oollooooo.',
  '.ooooooooo.',
  'ooeeoooeeoo',
  'ooeeoooeeoo',
  'ooooooooooo',
  '.ooooooooo.',
];
const GHOST = [
  '...wwwww...',
  '..wwwwwww..',
  '.wwwwwwwww.',
  '.wweewweew.',
  '.wweewweew.',
  '.wwwwwwwww.',
  '.wwwwwwwww.',
  '.wwwwwwwww.',
  '.ww.www.ww.',
];
const hero = p => sprite(HERO, { c: p.heroCap, s: p.skin, e: p.pixelDark, t: p.heroTunic, b: p.pixelDark });
const sage = p => sprite(HERO, { c: p.sageHat, s: p.skin, e: p.pixelDark, t: p.sageRobe, b: p.pixelDark });
const slime = p => sprite(SLIME, { o: p.slime, l: p.slimeShine, e: p.pixelDark });
const ghost = p => sprite(GHOST, { w: p.ghost, e: p.pixelDark });

const legs = (p, xs) => xs.map(x => `<rect x="${x}" y="-2" width="2.6" height="4" fill="${p.gold}"/>`).join('');
const chip = p => legs(p, [-10, -5, 2.4, 7.4])
  + `<rect x="-12" y="-9" width="24" height="7" fill="${p.chip}"/><rect x="-12" y="-15" width="24" height="6" fill="${p.chipTop}"/>`;

// The parts, each drawn about the middle of its foot.
const PARTS = {
  // A chip under a heat sink with its fins stood up.
  fins: p => chip(p) + `<rect x="-10.5" y="-18" width="21" height="4" fill="${p.sinkShade}"/>`
    + [-10.5, -6, -1.5, 3, 7.5].map(x => `<rect x="${x}" y="-28" width="3" height="10" fill="${p.sink}"/>`).join(''),
  // A chip under a stack of cooling plates.
  plates: p => chip(p) + `<rect x="-2.2" y="-29" width="4.4" height="15" fill="${p.sinkShade}"/>`
    + [-29, -24.3, -19.6].map(y => `<rect x="-11.5" y="${y}" width="23" height="2.8" rx="1" fill="${p.sink}"/>`).join(''),
  // A chip under a block with a fan in it.
  fan: p => chip(p) + `<rect x="-10.5" y="-26" width="21" height="12" rx="1.5" fill="${p.sink}"/><rect x="-10.5" y="-17" width="21" height="3" fill="${p.sinkShade}"/>`
    + `<circle cy="-20.5" r="4.4" fill="${p.chip}"/><path class="ff-pulse" d="M-3.4 -20.5h6.8M0 -23.9v6.8" stroke="${p.sink}" stroke-width="1.6" stroke-linecap="round"/>`,
  // A tall capacitor: a can with its stripe.
  can: p => legs(p, [-4.6, 2]) + `<path d="M-7.5 -23V-5a7.5 3 0 0 0 15 0V-23Z" fill="${p.can}"/>`
    + `<path d="M-7.5 -23V-5a7.5 3 0 0 0 4.4 2.7V-20.4Z" fill="${p.canStripe}"/>`
    + `<ellipse cy="-23" rx="7.5" ry="3" fill="${p.sink}"/><path d="M-3.4 -23h6.8M0 -24.4v2.8" stroke="${p.sinkShade}" stroke-width="1"/>`,
  // Two short capacitors side by side.
  pair: p => [-6.5, 6.5].map(x => `<rect x="${x - 1.3}" y="-2" width="2.6" height="4" fill="${p.gold}"/>`
    + `<path d="M${x - 5.5} -15V-5a5.5 2.3 0 0 0 11 0V-15Z" fill="${p.can}"/><path d="M${x - 5.5} -15V-5a5.5 2.3 0 0 0 3 2V-13.2Z" fill="${p.canStripe}"/>`
    + `<ellipse cx="${x}" cy="-15" rx="5.5" ry="2.3" fill="${p.sink}"/>`).join(''),
  // A crystal: a silver can on its side.
  crystal: p => legs(p, [-8, 5.4]) + `<rect x="-12" y="-13" width="24" height="10.5" rx="5.2" fill="${p.sinkShade}"/>`
    + `<rect x="-12" y="-14.5" width="24" height="9.5" rx="4.7" fill="${p.sink}"/><path d="M-6.5 -11.5h9" stroke="${p.silk}" stroke-width="1.4" stroke-linecap="round"/>`,
};
const WORKER_PARTS = ['fins', 'plates', 'fan'];
const SUBAGENT_PARTS = ['can', 'pair', 'crystal'];
const partOf = (kind, spot) => (kind === 'worker' ? WORKER_PARTS : SUBAGENT_PARTS)[(spot?.index || 0) % 3];

// A board rounded at both ends like the handheld: `half` to where each end
// starts to turn, `end` round it, with a side `side` deep.
function board(kit, { half = 20, end = 16, ry = 17, side = 9, top, wall, rim = null, rimWidth = 1.5, dash = null }) {
  const p = kit.palette;
  const outline = rim ? ` stroke="${rim}" stroke-width="${rimWidth}"${dash ? ` stroke-dasharray="${dash}"` : ''}` : '';
  return `<ellipse cy="${side + 7}" rx="${half + end + 3}" ry="${ry + 1}" fill="${p.shadow}"/>`
    + `<path d="M${-half - end} 0v${side}A${end} ${ry} 0 0 0 ${-half} ${ry + side}H${half}A${end} ${ry} 0 0 0 ${half + end} ${side}V0Z" fill="${wall}"/>`
    + `<path d="M${-half} ${-ry}H${half}A${end} ${ry} 0 0 1 ${half} ${ry}H${-half}A${end} ${ry} 0 0 1 ${-half} ${-ry}Z" fill="${top}"${outline}/>`;
}

export default {
  palette: {
    dark: {
      ground: '#2e1260', trace: '#3a1c78', via: '#8f7a4a', viaHole: '#1d0b3c', shadow: 'rgba(10, 4, 30, 0.42)',
      mask: '#5229a0', maskSide: '#1d0b3c', maskTrace: '#6a3fc0', silk: '#d9cffa', gold: '#c9a85c', goldShade: '#8f7434',
      chip: '#0d0620', chipTop: '#2a1f4a', chipSide: '#07030f', sink: '#cfcbe0', sinkShade: '#8e89a8', can: '#1a1430', canStripe: '#8e89a8', slot: '#05030a',
      heroCap: '#6fb6ff', heroTunic: '#f5f2fc', skin: '#f6c9a0', pixelDark: '#17121f', slime: '#6fd3e8', slimeShine: '#e6fbff', ghost: '#f5f2fc',
      sageHat: '#f5f2fc', sageRobe: '#c9a8ff',
      bookA: '#6fb6ff', bookB: '#f5f2fc', bookC: '#6fd3e8', sheet: '#ffffff', sheetShade: '#d9cffa', sheetLine: '#9d8cc8',
      busEdge: '#1d0b3c', bus: '#8a5fe0', busGap: '#2e1260', cart: '#cfcbe0', cartLabel: '#6fb6ff',
      post: '#d9cffa', crate: '#cfcbe0', blip: '#ffffff', ruin: '#2a1356', ruinEdge: '#5a3f96', off: '#2a1356',
    },
    light: {
      ground: '#ddd1f6', trace: '#cbbbee', via: '#b99548', viaHole: '#f5f2fc', shadow: 'rgba(70, 40, 150, 0.22)',
      mask: '#9478e3', maskSide: '#5f3fb8', maskTrace: '#aa92ec', silk: '#f5f2fc', gold: '#e2c06a', goldShade: '#a17f2c',
      chip: '#2a1f4a', chipTop: '#453769', chipSide: '#17121f', sink: '#aaa3ca', sinkShade: '#7d759f', can: '#2a1f4a', canStripe: '#b3aecb', slot: '#17121f',
      heroCap: '#1763c9', heroTunic: '#ffffff', skin: '#f6c9a0', pixelDark: '#17121f', slime: '#3fc4d6', slimeShine: '#ffffff', ghost: '#ffffff',
      sageHat: '#ffffff', sageRobe: '#3a2470',
      bookA: '#1763c9', bookB: '#ffffff', bookC: '#3fc4d6', sheet: '#ffffff', sheetShade: '#e4dbf8', sheetLine: '#6f6090',
      busEdge: '#c9b9ee', bus: '#7c5bd6', busGap: '#ddd1f6', cart: '#fdfcff', cartLabel: '#1763c9',
      post: '#33264f', crate: '#fdfcff', blip: '#6a3fc0', ruin: '#d3c6f1', ruinEdge: '#9d8cc8', off: '#d3c6f1',
    },
  },

  // Solder mask: a few traces with their turns, and gold vias.
  ground(kit) {
    const p = kit.palette;
    const traces = ['M30 50H110l28 28H220', 'M30 60H104l28 28H220', 'M250 250V190l36 -36H340', 'M260 250V196l32 -32H340', 'M60 230H150l20 -20', 'M300 60v40'];
    const vias = [[30, 50], [30, 60], [220, 78], [220, 88], [250, 250], [260, 250], [340, 154], [340, 164], [60, 230], [170, 210], [300, 60], [300, 100], [120, 150]];
    return {
      tile: {
        width: 360, height: 300,
        svg: `<path d="${traces.join('')}" fill="none" stroke="${p.trace}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"/>`
          + vias.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${p.via}"/><circle cx="${x}" cy="${y}" r="1.3" fill="${p.viaHole}"/>`).join(''),
      },
    };
  },

  // The main board's own island with the processor on it: a black package on
  // gold legs, a fan on its lid and the cartridge slot in its side.
  hall(kit) {
    const p = kit.palette;
    const front = [-25, -17, -9, -1, 7, 15, 23, 31, 39, 47].map(x => `<rect x="${x}" y="21" width="4" height="7" fill="${p.gold}"/>`).join('');
    const sides = [-15, -7, 1, 9, 17].map(y => `<rect x="-37" y="${y}" width="8" height="3.4" fill="${p.gold}"/><rect x="53" y="${y}" width="8" height="3.4" fill="${p.gold}"/>`).join('');
    const blades = [0, 60, 120].map(turn => `<ellipse cx="12" cy="-13" rx="19" ry="3.2" transform="rotate(${turn} 12 -13)" fill="${p.sink}"/>`).join('');
    return {
      svg: board(kit, { half: 50, end: 44, ry: 44, side: 12, top: p.mask, wall: p.maskSide })
        + `<path d="M-50 -36H50A36 36 0 0 1 50 36H-50A36 36 0 0 1 -50 -36Z" fill="none" stroke="${p.silk}" stroke-dasharray="2 5" opacity=".55"/>`
        + `<path d="M-37 -5H-58l-12 -12M-37 3H-62M61 -5H74M61 3H78M61 11H72l8 8" fill="none" stroke="${p.maskTrace}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`
        + front + sides
        + `<rect x="-30" y="-6" width="84" height="28" rx="3" fill="${p.chipSide}"/><rect x="-30" y="-34" width="84" height="42" rx="3" fill="${p.chip}"/>`
        + `<rect x="-26" y="-30" width="76" height="34" rx="2" fill="${p.chipTop}"/>`
        + `<circle cx="-21" cy="-25" r="2.2" fill="${p.silk}" opacity=".8"/>`
        + `<ellipse cx="12" cy="-13" rx="23" ry="12.5" fill="${p.slot}"/><g class="ff-pulse">${blades}</g><ellipse cx="12" cy="-13" rx="4.6" ry="2.6" fill="${p.sinkShade}"/>`
        + `<rect x="-4" y="11" width="34" height="7" rx="1.5" fill="${p.slot}"/><rect x="-1" y="12.4" width="28" height="2" fill="${p.silk}" opacity=".7"/>`
        + `<ellipse cx="-64" cy="28" rx="6" ry="3" fill="${p.gold}"/><ellipse cx="-48" cy="32" rx="6" ry="3" fill="${p.gold}"/>`,
      creature: [-62, 4], creatureScale: 1.5, lamps: [[-84, -8], [80, -6]], label: 62, rim: { rx: 94, ry: 44 },
    };
  },

  // A little board with its silkscreen, a gold pad under the lamp and one
  // where a finished cartridge waits, and the part soldered at the back.
  station(kit, kind, spot) {
    const p = kit.palette;
    return {
      svg: board(kit, { top: p.mask, wall: p.maskSide })
        + `<path d="M-20 -12.5H20A11.5 12.5 0 0 1 20 12.5H-20A11.5 12.5 0 0 1 -20 -12.5Z" fill="none" stroke="${p.silk}" stroke-dasharray="2 4" opacity=".55"/>`
        + `<path d="M-2 -3H18l8 0" stroke="${p.maskTrace}" stroke-width="2.2" stroke-linecap="round"/>`
        + `<ellipse cx="27" cy="-2" rx="4.6" ry="2.5" fill="${p.gold}"/><ellipse cx="-9" cy="11" rx="6.5" ry="3.2" fill="${p.gold}"/>`
        + `<g transform="translate(-15 -3)">${PARTS[partOf(kind, spot)](p)}</g>`,
      creature: [9, -1], lamp: [27, -2], job: [-9, 12], label: 44, rim: { rx: 36, ry: 17 },
    };
  },

  // The hero's own kind work the chips; slimes and ghosts keep the
  // capacitors.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'advisor') return sage(p);
    if (!spot) return hero(p);
    if (kind === 'subagent') return spot.index % 2 ? ghost(p) : slime(p);
    return spot.index % 3 === 2 ? slime(p) : hero(p);
  },

  // A board with nothing soldered on it: only the silkscreen where the part
  // was.
  ruin(kit) {
    const p = kit.palette;
    return {
      svg: board(kit, { top: p.ruin, wall: p.ruin, rim: p.ruinEdge, dash: '4 4' })
        + `<path d="M-36 0v9A16 17 0 0 0 -20 26H20A16 17 0 0 0 36 9V0" fill="none" stroke="${p.ruinEdge}" stroke-width="1.5" stroke-dasharray="4 4"/>`
        + `<rect x="-27" y="-10" width="24" height="9" rx="1" fill="none" stroke="${p.ruinEdge}" stroke-dasharray="2 3"/>`,
      lamp: [27, -2],
    };
  },

  // A wider board of its own with the game's manuals on it.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: board(kit, { half: 26, end: 20, ry: 22, side: 10, top: p.mask, wall: p.maskSide, rim: kit.color('ring'), rimWidth: 2 })
        + `<path d="M-26 -16.5H26A15 16.5 0 0 1 26 16.5H-26A15 16.5 0 0 1 -26 -16.5Z" fill="none" stroke="${p.silk}" stroke-dasharray="2 4" opacity=".55"/>`
        + `<ellipse cx="-31" cy="-2" rx="4.6" ry="2.5" fill="${p.gold}"/>`
        + kit.cube({ size: 10, height: 5, color: p.bookA, x: 23, y: 3 })
        + kit.cube({ size: 10, height: 5, color: p.bookB, x: 23, y: -3 })
        + kit.cube({ size: 10, height: 5, color: p.bookC, x: 23, y: -9 }),
      front: `<polygon points="-11,8 2,3 2,15 -11,20" fill="${p.sheet}"/><polygon points="2,3 15,8 15,20 2,15" fill="${p.sheetShade}"/>`
        + `<path d="M-8 11l7 -2.7M-8 15l7 -2.7M5 8.5l7 2.7M5 12.5l7 2.7" stroke="${p.sheetLine}" stroke-width="1"/>`,
      creature: [-6, -8], creatureScale: 1.35, lamp: [-31, -2], page: [46, 6], label: 50, rim: { rx: 46, ry: 22 },
    };
  },

  // A cartridge, its label up and its contacts down.
  crate(kit) {
    const p = kit.palette;
    return `<path d="M-6.5 -13H4.5L6.5 -11V0H-6.5Z" fill="${p.cart}"/><rect x="-4.5" y="-11" width="9" height="6" rx="1" fill="${p.cartLabel}"/>`
      + `<rect x="-5" y="-2.6" width="10" height="2.6" fill="${p.goldShade}"/>`;
  },

  // A spark on the bus.
  blip(kit) {
    return `<path d="M0 -5L1.4 -1.4L5 0L1.4 1.4L0 5L-1.4 1.4L-5 0L-1.4 -1.4Z" fill="${kit.palette.blip}"/>`;
  },

  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.sheet}" stroke="${p.sheetLine}" stroke-width="1" stroke-linejoin="round"/>`;
  },

  // The data bus: three traces side by side.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.busEdge, width: 12 }, { color: p.bus, width: 8 }, { color: p.busGap, width: 5 }, { color: p.bus, width: 1.6 }];
  },
};
