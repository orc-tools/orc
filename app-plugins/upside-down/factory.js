// Upside Down's Factory floor (ui/yeet/factory.js): the edge of a small town
// in the 1980s. The main agent's kid stands with a walkie-talkie before the
// house at the end of the road, a string of lights along its porch and a
// radio mast beside it. Every station is a kerbed lot with one of the kids on
// it: a worker's holds a hangout (a cabin, the radio shack, the arcade or a
// school bus fitted out as a lookout) and a subagent's something they put up
// themselves (a stick fort, a tent, a phone box or a walkie-talkie post). The
// paths are bike trails, and a finished job comes home as a cardboard box on
// the back of a bike. By day it is autumn, leaves on the dry grass; by night
// it is the same street gone dark, the tree bare, vines over the house and
// spores in the air. While the kid works the house shows it: the mast and
// the walkie-talkie send out calls for commands, a string of lights runs
// along the eaves for reading, a hammer boards up a window for editing and
// a twenty-sided die turns over the kid's head for thinking. Finished work
// piles up as pumpkins on a lot of its own. app-plugins/README.md documents
// the parts.

const line = (colour, width = 1.3) => `stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;

// A kid: `style` is the hair (cap, curls or bob), `extra` what they carry.
function kid(p, { skin, hair, shirt, style, extra = '' }) {
  const tops = {
    cap: `<path d="M-6.6 -8.6A6.6 6.6 0 0 1 6.6 -8.6Z" fill="${p.cap}"/><path d="M-3.4 -8.6C-3.4 -11.6 -2 -13.6 0 -14.1C2 -13.6 3.4 -11.6 3.4 -8.6Z" fill="${p.capFront}"/>`
      + `<rect x="-8" y="-9.4" width="16" height="2.2" rx="1.1" fill="${p.cap}"/>`,
    curls: [[-4.6, -11.4, 3.3], [0, -13, 3.5], [4.6, -11.4, 3.3], [-6.4, -8, 2.3], [6.4, -8, 2.3]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${hair}"/>`).join(''),
    bob: `<path d="M-7 -3.2V-8A7 7 0 0 1 7 -8V-3.2H4.8V-8.4C2 -8.4 -1 -9.4 -2.6 -11C-3.2 -9.6 -4.2 -8.8 -4.8 -8.4V-3.2Z" fill="${hair}"/>`,
  };
  return `<rect x="-4.8" y="4" width="4" height="5.5" rx="1" fill="${p.denim}"/><rect x="0.8" y="4" width="4" height="5.5" rx="1" fill="${p.denim}"/>`
    + `<rect x="-6.2" y="-3" width="12.4" height="8.6" rx="3.2" fill="${shirt}"/>`
    + `<circle cx="-6.8" cy="2.4" r="1.9" fill="${skin}"/><circle cx="6.8" cy="2.4" r="1.9" fill="${skin}"/>`
    + `<circle cy="-7.2" r="6.3" fill="${skin}"/>`
    + `<circle cx="-2.3" cy="-6.4" r="1" fill="${p.ink}"/><circle cx="2.3" cy="-6.4" r="1" fill="${p.ink}"/>`
    + tops[style] + extra;
}
const KIDS = [
  p => ({ skin: p.skinA, hair: p.hairA, shirt: p.shirtA, style: 'cap' }),
  p => ({ skin: p.skinB, hair: p.hairC, shirt: p.shirtB, style: 'curls' }),
  p => ({ skin: p.skinA, hair: p.hairB, shirt: p.shirtC, style: 'bob' }),
];
const walkie = p => `<rect x="6.6" y="-3.4" width="3.8" height="6.4" rx="0.9" fill="${p.walkie}"/><path d="M9.4 -3.4v-5.4" ${line(p.walkie, 1.1)}/>`;
const glasses = p => `<circle cx="-2.4" cy="-6.4" r="2.3" ${line(p.ink, 0.9)}/><circle cx="2.4" cy="-6.4" r="2.3" ${line(p.ink, 0.9)}/>`;

// What stands on a lot, each drawn about the middle of its foot.
const PLACES = {
  // A log cabin with a chimney.
  cabin: p => `<rect x="5" y="-24" width="4.5" height="9" fill="${p.brick}"/><rect x="-11" y="-13" width="22" height="13" fill="${p.wood}"/>`
    + `<path d="M-11 -9h22M-11 -5h22" stroke="${p.woodDark}" stroke-width="1"/>`
    + `<polygon points="-14,-13 0,-25 14,-13" fill="${p.roof}"/>`
    + `<rect x="-3.5" y="-8.5" width="6" height="8.5" fill="${p.door}"/><rect x="4.5" y="-9.5" width="4.6" height="4.6" fill="${p.window}"/>`,
  // The radio shack: a shed under its aerial.
  shack: p => `<path d="M6 -14V-33M2 -30.5h8M3.2 -26.5h5.6" ${line(p.mast)}/><circle class="ff-pulse" cx="6" cy="-34" r="1.6" fill="${p.bulbA}"/>`
    + `<rect x="-11" y="-12" width="22" height="12" fill="${p.houseWall}"/><polygon points="-13,-11.5 -13,-14.5 13,-18 13,-11.5" fill="${p.tin}"/>`
    + `<rect x="-8" y="-8" width="6" height="8" fill="${p.door}"/><rect x="1.5" y="-8.5" width="7" height="4.6" fill="${p.window}"/>`,
  // The arcade: a marquee over the door and a screen in the window.
  arcade: p => `<rect x="-12" y="-17" width="24" height="17" fill="${p.brick}"/><rect x="-13.5" y="-23" width="27" height="6.5" rx="1" fill="${p.neon}"/>`
    + [-9, -3, 3, 9].map((x, index) => `<circle class="ff-pulse" style="animation-delay: ${-index * 0.4}s" cx="${x}" cy="-19.7" r="1.2" fill="${p.bulbB}"/>`).join('')
    + `<rect x="-9.5" y="-12" width="7.5" height="7.5" fill="${p.screen}"/><rect x="1" y="-11" width="8.5" height="11" fill="${p.door}"/>`,
  // A school bus with a lookout railed off on its roof.
  bus: p => `<path d="M-9 -15V-21.5H5V-15M-2 -21.5v6.5" ${line(p.mast, 1.2)}/>`
    + `<rect x="-14" y="-15" width="28" height="11.5" rx="2.5" fill="${p.bus}"/><rect x="-14" y="-8" width="28" height="1.5" fill="${p.tyre}" opacity=".55"/>`
    + [-11.5, -5.5, 0.5, 6.5].map(x => `<rect x="${x}" y="-13" width="4.5" height="3.8" fill="${p.glass}"/>`).join('')
    + `<circle cx="-8" cy="-3" r="3.2" fill="${p.tyre}"/><circle cx="8" cy="-3" r="3.2" fill="${p.tyre}"/><circle cx="-8" cy="-3" r="1.2" fill="${p.steel}"/><circle cx="8" cy="-3" r="1.2" fill="${p.steel}"/>`,
  // A fort of sticks leant together, a pennant on top.
  fort: p => `<polygon points="-11,0 0,-21 11,0" fill="${p.woodDark}"/>`
    + `<path d="M-12 0L3 -25M12 0L-3 -25M-6.5 0L1 -23M6.5 0L-1 -23" ${line(p.wood, 1.8)}/>`
    + `<polygon points="-4,0 0,-9 4,0" fill="${p.door}"/><polygon points="3,-25.4 9,-23.4 3.6,-21.6" fill="${p.neon}"/>`,
  // A tent, its flap open.
  tent: p => `<path d="M-13 0l-3.5 2M13 0l3.5 2M0 -19v-5" ${line(p.mast, 1)}/><polygon points="0,-24 6,-22.4 0,-20.8" fill="${p.neon}"/>`
    + `<polygon points="-13,0 0,-19 13,0" fill="${p.canvas}"/><polygon points="0,-19 13,0 5.5,0" fill="${p.canvasShade}"/>`
    + `<polygon points="-4.5,0 0,-10 4.5,0" fill="${p.door}"/>`,
  // A phone box.
  phone: p => `<rect x="-7.5" y="-28" width="15" height="28" rx="1" fill="${p.steel}"/><rect x="-7.5" y="-28" width="15" height="5.5" rx="1" fill="${p.neon}"/>`
    + [[-5.4, -20.5, 7.5], [0.9, -20.5, 7.5], [-5.4, -11, 9], [0.9, -11, 9]].map(([x, y, h]) => `<rect x="${x}" y="${y}" width="4.5" height="${h}" fill="${p.glass}"/>`).join(''),
  // A walkie-talkie strapped to a post, calling.
  post: p => `<path d="M-5.5 0L0 -6.5L5.5 0" ${line(p.wood, 1.6)}/><path d="M0 0V-27" ${line(p.wood, 2.4)}/>`
    + `<rect x="-3.6" y="-23" width="7.2" height="10.5" rx="1.2" fill="${p.walkie}"/><rect x="-2" y="-21" width="4" height="3" fill="${p.steel}"/><path d="M2.2 -23v-8" ${line(p.walkie, 1.3)}/>`
    + `<path class="ff-pulse" d="M6.5 -30.5a5 5 0 0 1 0 8M9.5 -33a8.6 8.6 0 0 1 0 13" ${line(p.blip, 1.2)}/>`,
};
const WORKER_PLACES = ['cabin', 'shack', 'arcade', 'bus'];
const SUBAGENT_PLACES = ['fort', 'tent', 'phone', 'post'];
const placeOf = (kind, spot) => (kind === 'worker' ? WORKER_PLACES : SUBAGENT_PLACES)[(spot?.index || 0) % 4];

// A kerbed lot seen from the road: `front` and `back` are half its near and
// far edges, and the kerb is `side` deep.
function lot(kit, { front = 36, back = 29, ry = 17, side = 7, top, wall, rim = null, rimWidth = 1.5, dash = null }) {
  const p = kit.palette;
  const outline = rim ? ` stroke="${rim}" stroke-width="${rimWidth}"${dash ? ` stroke-dasharray="${dash}"` : ''}` : '';
  return `<ellipse cy="${side + 8}" rx="${front + 3}" ry="${ry}" fill="${p.shadow}"/>`
    + `<rect x="${-front}" y="${ry - 2}" width="${front * 2}" height="${side + 2}" rx="1.5" fill="${wall}"/>`
    + `<polygon points="${-back},${-ry} ${back},${-ry} ${front},${ry} ${-front},${ry}" fill="${top}" stroke-linejoin="round"${outline}/>`;
}
const tuft = (p, x, y) => `<path d="M${x - 2.4} ${y}l-1 -3.4M${x} ${y}v-4.4M${x + 2.4} ${y}l1 -3.4" ${line(p.lotMark, 1.2)}/>`;
// A vine: a tendril with a curl at its end.
const vine = (p, d) => `<path d="${d}" ${line(p.vine, 1.7)}/>`;

export default {
  palette: {
    light: {
      ground: '#e9dfbd', leafA: '#c98a4a', leafB: '#b5713a', leafC: '#d4a85a', spore: '#cfdcf5', vine: '#4a3a2c', shadow: 'rgba(60, 40, 20, 0.2)',
      lot: '#cdc68e', kerb: '#b3ab95', lotMark: '#a9a26c', trail: '#cbb78c', trailEdge: '#ded2aa', track: '#a8946a',
      houseWall: '#f6eed8', houseShade: '#d6c9aa', roof: '#6e5446', roofShade: '#55403a', trim: '#fffaf0', door: '#3a2a20', window: '#ffe9b8', porch: '#b9a886',
      wood: '#8a6240', woodDark: '#5e4630', tin: '#7d8a80', brick: '#9a5a48', glass: '#9fc3d6', steel: '#a3acb0', canvas: '#c9ba8c', canvasShade: '#a39468',
      bus: '#d0a54e', tyre: '#2b2622', neon: '#23587f', screen: '#6fc3e0', mast: '#5a5148', bulbA: '#5aa9ff', bulbB: '#fffaf0', bulbC: '#b9a2ff',
      skinA: '#e9bd95', skinB: '#a06c48', hairA: '#4a2f1c', hairB: '#b8752a', hairC: '#1d1712', shirtA: '#3d6a9a', shirtB: '#f6eed8', shirtC: '#7a5aa0',
      denim: '#3d5a80', cap: '#23587f', capFront: '#fffaf0', ink: '#1d1410', walkie: '#2b2622',
      crown: '#a98a5e', crownShade: '#8c6f48', trunk: '#5e4630', box: '#c9a36a', boxTape: '#8a6a3a', bike: '#3a2a20',
      bookA: '#9a5a48', bookB: '#23587f', bookC: '#c9a36a', sheet: '#fffaf0', sheetShade: '#eadfc4', sheetLine: '#74624c',
      page: '#fffaf0', pageEdge: '#74624c', post: '#3a2a20', crate: '#c9a36a', blip: '#23587f', ruin: '#ddd3b3', ruinEdge: '#a3956f', off: '#ddd3b3',
      wave: '#23587f', spark: '#c9822f', die: '#b3202a', dieEdge: '#f6d8c8', glow: '#ffe9b8',
      pumpkin: '#e08a2e', pumpkinRib: '#b5651f', stem: '#5a6b2e', mark: '#b3202a',
    },
    dark: {
      ground: '#0a101c', leafA: '#141c2c', leafB: '#141c2c', leafC: '#141c2c', spore: '#cfdcf5', vine: '#03060c', shadow: 'rgba(0, 0, 0, 0.45)',
      lot: '#1b2738', kerb: '#3a465e', lotMark: '#2c3a52', trail: '#1a2333', trailEdge: '#121927', track: '#3a4a66',
      houseWall: '#7286b0', houseShade: '#56688f', roof: '#3a3052', roofShade: '#2a2240', trim: '#93a8cc', door: '#05080f', window: '#ffe2a6', porch: '#3d4a68',
      wood: '#7084ae', woodDark: '#45547a', tin: '#4d6f92', brick: '#7d5c7c', glass: '#6f9fc0', steel: '#6a7894', canvas: '#8797c0', canvasShade: '#5f709a',
      bus: '#958a5c', tyre: '#05080f', neon: '#6fc3e0', screen: '#6fe0ff', mast: '#93a8cc', bulbA: '#5aa9ff', bulbB: '#fff3d2', bulbC: '#b9a2ff',
      skinA: '#e9bd95', skinB: '#a06c48', hairA: '#4a2f1c', hairB: '#b8752a', hairC: '#1d1712', shirtA: '#5a8fc0', shirtB: '#d9d4c4', shirtC: '#9a7fd0',
      denim: '#3d5a80', cap: '#6fc3e0', capFront: '#f4f6fb', ink: '#05080f', walkie: '#8fa0c4',
      crown: '#05080f', crownShade: '#05080f', trunk: '#05080f', box: '#b89a6a', boxTape: '#7a6240', bike: '#93a8cc',
      bookA: '#8c5a6a', bookB: '#5a8fc0', bookC: '#b89a6a', sheet: '#f4f6fb', sheetShade: '#c3ccdc', sheetLine: '#7b88a3',
      page: '#f4f6fb', pageEdge: '#6fc3e0', post: '#93a8cc', crate: '#b89a6a', blip: '#6fc3e0', ruin: '#111a28', ruinEdge: '#34425c', off: '#111a28',
      wave: '#6fc3e0', spark: '#fff3d2', die: '#d8444e', dieEdge: '#ffd6d6', glow: '#fff3d2',
      pumpkin: '#c07434', pumpkinRib: '#8a4f26', stem: '#4d5a36', mark: '#ff6b6b',
    },
  },

  // By day fallen leaves on the dry grass; by night vines along the ground
  // and spores over it.
  ground(kit) {
    const p = kit.palette;
    if (kit.mode === 'dark') {
      const spores = [[53, 37, 1.3], [250, 328, 1.6], [447, 159, 1.2], [164, 400, 1], [361, 301, 1.4], [78, 232, 1.6], [300, 78, 1.2], [470, 380, 1], [200, 180, 0.9], [120, 110, 1]];
      const vines = ['M60 120c10 -8 18 4 28 -4s14 2 22 -6c6 -6 12 -2 10 4', 'M330 220c8 8 16 -4 26 4s14 -2 24 6c8 6 4 12 -2 10', 'M190 290c8 -6 14 4 22 -2s12 2 20 -4'];
      return {
        tile: {
          width: 520, height: 420,
          svg: vines.map(d => `<path d="${d}" ${line(p.leafA, 2)}/>`).join('')
            + spores.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.spore}" opacity=".5"/>`).join(''),
        },
      };
    }
    const leaves = [[60, 50, 20, 'leafA'], [210, 90, -30, 'leafB'], [400, 60, 50, 'leafC'], [120, 210, -15, 'leafC'], [330, 190, 35, 'leafA'], [470, 260, -40, 'leafB'],
      [40, 340, 60, 'leafB'], [250, 330, 10, 'leafA'], [390, 380, -25, 'leafC'], [160, 400, 40, 'leafB']];
    const tufts = [[150, 70], [300, 140], [80, 270], [450, 150], [330, 300], [220, 240]];
    return {
      tile: {
        width: 520, height: 420,
        svg: tufts.map(([x, y]) => `<path d="M${x - 3} ${y}l-1.4 -4M${x} ${y}v-5.4M${x + 3} ${y}l1.4 -4" ${line(p.trail, 1.4)}/>`).join('')
          + leaves.map(([x, y, turn, key]) => `<ellipse cx="${x}" cy="${y}" rx="4.4" ry="2.2" transform="rotate(${turn} ${x} ${y})" fill="${p[key]}" opacity=".75"/>`).join(''),
      },
    };
  },

  // The house at the end of the road on its own lot: its porch strung with
  // lights, the radio mast beside it and a tree behind.
  hall(kit) {
    const p = kit.palette;
    const night = kit.mode === 'dark';
    const bulbs = [-28, -20, -12, -4, 4, 12, 20, 28, 36].map((x, index) => `<circle class="ff-pulse" style="animation-delay: ${-(index % 4) * 0.4}s" cx="${x}" cy="${-7 + (index % 2)}" r="1.7" fill="${p[['bulbA', 'bulbB', 'bulbC'][index % 3]]}"/>`).join('');
    const tree = night
      ? `<path d="M-70 -6V-30M-70 -18l-9 -10M-70 -22l8 -9M-70 -30l-5 -10M-70 -30l5 -11M-79 -28l-4 -3M-62 -31l5 -2" ${line(p.trunk, 2)}/>`
      : `<rect x="-71.5" y="-22" width="3.4" height="16" fill="${p.trunk}"/><circle cx="-76" cy="-30" r="8.5" fill="${p.crownShade}"/><circle cx="-65" cy="-31" r="9" fill="${p.crown}"/><circle cx="-71" cy="-38" r="8.5" fill="${p.crown}"/>`;
    const vines = night
      ? vine(p, 'M-35 -28c5 -3 6 -10 11 -13s4 -7 9 -9') + vine(p, 'M43 -28c-4 2 -7 6 -8 12s-5 6 -4 12') + vine(p, 'M-30 8c1 -7 5 -8 5 -14s4 -6 3 -11')
        + vine(p, 'M-96 44c8 -6 12 2 20 -4s10 0 16 -6') + vine(p, 'M96 44c-6 -5 -12 1 -18 -5s-9 -1 -14 -6')
      : '';
    return {
      svg: lot(kit, { front: 96, back: 80, ry: 44, side: 10, top: p.lot, wall: p.kerb })
        + `<polygon points="0,10 11,10 20,44 -9,44" fill="${p.trail}"/>${tuft(p, -34, 34)}${tuft(p, 44, 30)}${tuft(p, 78, 6)}`
        + tree
        + `<path d="M60 4L66 -56L72 4M61.6 -12h8.8M63 -26h6M64.4 -40h3.2M61.6 -12L69 -26M70.4 -12L63 -26M63 -26L67.6 -40M69 -26L64.4 -40" ${line(p.mast, 1.2)}/>`
        + `<circle class="ff-pulse" cx="66" cy="-58" r="1.9" fill="${p.bulbA}"/>`
        + `<rect x="24" y="-57" width="6" height="12" fill="${p.brick}"/>`
        + `<rect x="-30" y="-28" width="68" height="36" fill="${p.houseWall}"/><rect x="-30" y="-28" width="68" height="5" fill="${p.houseShade}"/>`
        + `<polygon points="-36,-27 -21,-50 29,-50 44,-27" fill="${p.roof}"/><rect x="-36" y="-29" width="80" height="3" rx="1" fill="${p.roofShade}"/>`
        + `<rect x="-22" y="-22" width="9" height="7.5" fill="${p.window}"/><rect x="21" y="-22" width="9" height="7.5" fill="${p.window}"/>`
        + `<rect x="-24" y="-5" width="11" height="8" fill="${p.window}"/><rect x="21" y="-5" width="11" height="8" fill="${p.window}" opacity=".75"/>`
        + `<rect x="0" y="-6" width="9" height="14" fill="${p.door}"/>`
        + `<path d="M-29 -10V8M-8 -10V8M16 -10V8M37 -10V8" stroke="${p.trim}" stroke-width="2"/>`
        + `<polygon points="-34,-9 42,-9 39,-13.5 -31,-13.5" fill="${p.roofShade}"/>`
        + `<rect x="-32" y="8" width="72" height="3.2" fill="${p.porch}"/><rect x="-3" y="11.2" width="15" height="3" fill="${p.porch}"/>`
        + bulbs + vines,
      creature: [-56, 18], creatureScale: 1.5, lamps: [[-88, 28], [88, 16]], label: 72, rim: { rx: 92, ry: 44 },
    };
  },

  // A lot with a tuft or two of grass and whatever the kids keep there.
  station(kit, kind, spot) {
    const p = kit.palette;
    const vines = kit.mode === 'dark' ? vine(p, 'M-36 17c5 -4 8 2 13 -2s7 1 10 -3') + vine(p, 'M36 22c-4 -4 -8 0 -12 -4') : '';
    return {
      svg: lot(kit, { top: p.lot, wall: p.kerb })
        + tuft(p, 20, 12) + tuft(p, -27, 4) + vines
        + `<g transform="translate(-13 -3)">${PLACES[placeOf(kind, spot)](p)}</g>`,
      creature: [11, -1], lamp: [28, -3], job: [-7, 13], label: 44, rim: { rx: 36, ry: 17 },
    };
  },

  // The kids: the main agent's carries the walkie-talkie, and the advisor's
  // wears glasses.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'advisor') return kid(p, { ...KIDS[2](p), extra: glasses(p) });
    if (!spot) return kid(p, { ...KIDS[0](p), extra: walkie(p) });
    return kid(p, KIDS[(spot.index + (kind === 'worker' ? 0 : 1)) % 3](p));
  },

  // An empty lot, taken by the vines.
  ruin(kit) {
    const p = kit.palette;
    return {
      svg: lot(kit, { top: p.ruin, wall: p.ruin, rim: p.ruinEdge, dash: '4 4' })
        + `<path d="M-36 17v7M36 17v7M-36 24h72" stroke="${p.ruinEdge}" stroke-width="1.5" stroke-dasharray="4 4" fill="none"/>`
        + `<path d="M-30 15c5 -6 9 1 13 -5s8 -1 11 -6c3 -4 7 -2 6 2M32 12c-5 -3 -8 2 -12 -3s-7 0 -9 -5" ${line(p.ruinEdge, 1.6)}/>`,
      lamp: [28, -3],
    };
  },

  // A lot of its own with the party's books on it.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: lot(kit, { front: 46, back: 38, ry: 22, side: 8, top: p.lot, wall: p.kerb, rim: kit.color('ring'), rimWidth: 2 })
        + tuft(p, -20, 16)
        + kit.cube({ size: 10, height: 5, color: p.bookA, x: 22, y: 3 })
        + kit.cube({ size: 10, height: 5, color: p.bookB, x: 22, y: -3 })
        + kit.cube({ size: 10, height: 5, color: p.bookC, x: 22, y: -9 }),
      front: `<polygon points="-11,8 2,3 2,15 -11,20" fill="${p.sheet}"/><polygon points="2,3 15,8 15,20 2,15" fill="${p.sheetShade}"/>`
        + `<path d="M-8 11l7 -2.7M-8 15l7 -2.7M5 8.5l7 2.7M5 12.5l7 2.7" stroke="${p.sheetLine}" stroke-width="1"/>`,
      creature: [-6, -8], creatureScale: 1.35, lamp: [-31, -2], page: [46, 6], label: 50, rim: { rx: 44, ry: 22 },
    };
  },

  // The kid's work at the house: the mast stands at 66, the right upstairs
  // window at 21,-22 and the eaves along y -29; the kid stands at -56,18.
  work(kit, kind) {
    const p = kit.palette;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const delay = (seconds, more = '') => `style="animation-delay: ${seconds}s${more}"`;
    // A pair of arcs either side of a middle, `r` out.
    const arcs = r => `M${kit.n(-r * 0.6)} ${kit.n(-r * 0.8)}A${r} ${r} 0 0 0 ${kit.n(-r * 0.6)} ${kit.n(r * 0.8)}M${kit.n(r * 0.6)} ${kit.n(-r * 0.8)}A${r} ${r} 0 0 1 ${kit.n(r * 0.6)} ${kit.n(r * 0.8)}`;
    if (kind === 'run') {
      // Calls going out from the mast, and the walkie-talkie answering.
      return at(66, -48, [[5, -0.4], [9, -0.2], [13, 0]]
        .map(([r, d]) => `<path class="ff-flick" d="${arcs(r)}" ${line(p.wave, 1.6)} ${delay(d)}/>`).join(''))
        + at(-42, 4, [[3.4, -0.3], [6, 0]].map(([r, d]) => `<path class="ff-flick" d="${arcs(r)}" ${line(p.wave, 1.3)} ${delay(d, '; animation-duration: .9s')}/>`).join(''));
    }
    if (kind === 'read') {
      // A string of lights along the eaves, a message running down it.
      const xs = [-32, -23, -14, -5, 4, 13, 22, 31, 40];
      // The string is pinned under the eaves between bulbs and sags to each.
      const y = () => -25;
      const keys = ['bulbA', 'bulbB', 'bulbC'];
      return `<path d="M-36.5 -28.4${xs.map(x => `Q${x} -21.8 ${x + 4.5} -28.4`).join('')}" ${line(p.vine, 0.9)}/>`
        + xs.map((x, index) => `<circle cx="${x}" cy="${y(x)}" r="1.9" fill="${p[keys[index % 3]]}" opacity=".55"/>`
          + at(x, y(x), `<circle class="ff-flick" r="4" fill="${p[keys[index % 3]]}" opacity=".5" ${delay(kit.n(-1.1 + index * 0.12))}/>`)).join('');
    }
    if (kind === 'edit') {
      // Boarding up the upstairs window: planks across it, a hammer at them
      // and sparks off the nails.
      const hammer = `<path d="M0 0V-13" ${line(p.bus, 2.4)}/><rect x="-5" y="-16.5" width="10" height="4.4" rx="1" fill="${p.tyre}"/><rect x="-5" y="-16.5" width="3" height="4.4" rx="1" fill="${p.steel}"/>`;
      const spark = '<path d="M0 -3L0.8 -0.8L3 0L0.8 0.8L0 3L-0.8 0.8L-3 0L-0.8 -0.8Z"';
      return `<path d="M19 -21.4L32 -15.4M19 -15.4L32 -21.4" ${line(p.woodDark, 2.6)}/>`
        + at(35, -4, `<g class="ff-sway" style="animation-duration: .7s">${hammer}</g>`)
        + [[31, -22, 0], [20, -14, -0.35], [27, -26, -0.7]].map(([x, y, d]) => at(x, y, `${spark} class="ff-flick" fill="${p.spark}" ${delay(d)}/>`)).join('');
    }
    // A twenty-sided die turning over the kid's head while they think.
    const corner = turn => [kit.n(7 * Math.cos((turn - 90) * Math.PI / 180)), kit.n(7 * Math.sin((turn - 90) * Math.PI / 180))];
    const hex = [0, 60, 120, 180, 240, 300].map(corner);
    const face = [[0, -4], [3.5, 2.2], [-3.5, 2.2]];
    const die = `<polygon points="${hex.map(c => c.join(',')).join(' ')}" fill="${p.die}" stroke="${p.dieEdge}" stroke-width=".9" stroke-linejoin="round"/>`
      + `<polygon points="${face.map(c => c.join(',')).join(' ')}" fill="none" stroke="${p.dieEdge}" stroke-width=".9" stroke-linejoin="round"/>`
      + `<path d="M0 -4L${hex[0].join(' ')}M3.5 2.2L${hex[2].join(' ')}M-3.5 2.2L${hex[4].join(' ')}M0 -4L${hex[1].join(' ')}M0 -4L${hex[5].join(' ')}M3.5 2.2L${hex[3].join(' ')}M-3.5 2.2L${hex[3].join(' ')}" stroke="${p.dieEdge}" stroke-width=".7" opacity=".8"/>`;
    return at(-54, -17, `<circle class="ff-pulse" r="10" fill="${p.glow}" opacity=".3" style="animation-duration: 2.4s"/>`)
      + at(-54, -17, `<g class="ff-spin" style="animation-duration: 4.5s">${die}</g>`)
      + `<circle cx="-47" cy="-4" r="1.2" fill="${p.glow}"/><circle cx="-49.6" cy="-7.4" r="1.6" fill="${p.glow}"/>`;
  },

  // A lot of its own across the road, with straw down for the pumpkins.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: lot(kit, { front: 48, back: 40, ry: 10, side: 5, top: p.lot, wall: p.kerb })
        + tuft(p, -40, 8) + tuft(p, 42, 8)
        + `<path d="M-30 6l6-1M-12 7l7 1M10 7l6-2M26 8l7-2M-20-8l6 1M18-9l6-1" ${line(p.lotMark, 1.1)}/>`
        + vine(p, 'M-46 3Q-23 10-19 5C-16 1-25 1-23 5M45 2Q27 9 25 5C22 0 32 0 30 5'),
      from: [4, -2], step: [11.35, 9.6],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    return `<path d="M0-7.8q-1-2.6 1.5-3" ${line(p.stem, 1.7)}/>`
      + `<path d="M0-8Q5.2-10 5.2-4.6Q5.2.5 0-.5Q-5.2.5-5.2-4.6Q-5.2-10 0-8Z" fill="${p.pumpkin}" stroke="${p.woodDark}" stroke-width=".85"/>`
      + (failed ? kit.failureMark({ y: -4.35 })
        : `<ellipse cy="-4.3" rx="2.45" ry="3.95" fill="none" stroke="${p.pumpkinRib}" stroke-width="1.15"/>`
          + `<path d="M-1-6.6l-.4 1.8" stroke="${p.window}" stroke-width=".85"/>`);
  },

  // A cardboard box on the back of a bike.
  crate(kit) {
    const p = kit.palette;
    return `<circle cx="-5" cy="-3.4" r="3.2" ${line(p.bike, 1.3)}/><circle cx="6" cy="-3.4" r="3.2" ${line(p.bike, 1.3)}/>`
      + `<path d="M-5 -3.4L-1 -8.6H4L6 -3.4M-1 -8.6L1 -3.4H-5M4 -8.6L4.6 -11.4H7" ${line(p.bike, 1.2)}/>`
      + `<rect x="-8.5" y="-14.6" width="8" height="6" fill="${p.box}"/><path d="M-4.5 -14.6v6" stroke="${p.boxTape}" stroke-width="1.1"/>`;
  },

  // A radio call: a dot with its waves either side.
  blip(kit) {
    const p = kit.palette;
    return `<circle r="2" fill="${p.blip}"/><path d="M-3.6 -3.2a4.8 4.8 0 0 0 0 6.4M3.6 -3.2a4.8 4.8 0 0 1 0 6.4" ${line(p.blip, 1.2)}/>`;
  },

  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.page}" stroke="${p.pageEdge}" stroke-width="1" stroke-linejoin="round"/>`;
  },

  // A bike trail: beaten earth with one tyre's track down it.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.trailEdge, width: 11 }, { color: p.trail, width: 7 }, { color: p.track, width: 1.2, dash: '9 6' }];
  },
};
