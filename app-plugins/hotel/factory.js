// Hotel's Factory floor (ui/yeet/factory.js): the lobby, a marble checker by
// day and a softly lit dance floor by night. The main agent's orc bellhop
// keeps the door of the hotel itself: three storeys of balconies and windows
// with a neon sign on the roof and a canopy over the red carpet. Every worker
// is a guest room with two of its walls cut away and a guest in it, every
// subagent a concierge's desk in its alcove, the paths are red carpet with a
// brass edge, and a finished job waits as a suitcase. While the main agent
// works, the hotel shows it: the front desk's bell rings for commands, a
// telescope sweeps the roof for reading, a feather duster works the windows
// for edits and the clock's hand goes round for thought. Folded towels of
// finished work pile up on a stand of their own.
// app-plugins/README.md documents the parts.

const poly = (kit, points, fill, extra = '') => `<polygon points="${points.map(([x, y]) => `${kit.n(x)},${kit.n(y)}`).join(' ')}" fill="${fill}"${extra}/>`;
// A flat panel on a wall: `face(u, v)` gives the spot `u` along the wall and
// `v` up it.
const pane = (kit, face, u, v, width, height, fill, extra) => poly(kit, [face(u, v), face(u + width, v), face(u + width, v + height), face(u, v + height)], fill, extra);

// A square of floor seen from its corner with the two walls behind it
// standing `height` tall: a room with its front cut away.
function room(kit, { rx = 36, ry = 18, side = 9, height = 17, top = 'floor', rim = 'brass', rimWidth = 1.5, dash = null, shadow = true, walls = true } = {}) {
  const p = kit.palette;
  const floor = kit.slab({ rx, ry, side, top, left: 'floorSide', right: 'floorSideDark', rim, rimWidth, dash, shadow: shadow ? 'shadow' : null });
  if (!walls) return floor;
  return floor
    + poly(kit, [[-rx, 0], [0, -ry], [0, -ry - height], [-rx, -height]], p.wallL)
    + poly(kit, [[0, -ry], [rx, 0], [rx, -height], [0, -ry - height]], p.wallR)
    + `<polyline points="${-rx},${-height} 0,${kit.n(-ry - height)} ${rx},${-height}" fill="none" stroke="${p.wallTop}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
    + `<path d="M0 ${-ry}v${-height}" stroke="${p.wallR}" stroke-width="1"/>`;
}

// A box seen from its corner, standing on the parallelogram `a b c d` (`a`
// the left corner, `d` the front one).
function box(kit, [a, b, c, d], height, { top, left, right }) {
  const up = ([x, y]) => [x, y - height];
  return poly(kit, [a, d, up(d), up(a)], left) + poly(kit, [d, c, up(c), up(d)], right) + poly(kit, [up(a), up(b), up(c), up(d)], top);
}

// A guest or one of the staff: `look` is { skin, hair, shirt, style }, the
// style 'bob', 'bun', 'quiff' or 'cap' (a concierge's peaked cap).
function person(p, look) {
  const hair = {
    bob: `<path d="M-7 -4.5C-8 -15.5 8 -15.5 7 -4.5L5 -5.5C5 -9.5 -5 -9.5 -5 -5.5Z" fill="${look.hair}"/>`,
    bun: `<circle cy="-14.6" r="3" fill="${look.hair}"/><path d="M-6.4 -8C-6 -14.6 6 -14.6 6.4 -8C3 -10.6 -3 -10.6 -6.4 -8Z" fill="${look.hair}"/>`,
    quiff: `<path d="M-6.4 -8C-7 -14 2 -16.5 7 -11.5C3.5 -11.5 -2 -11 -6.4 -8Z" fill="${look.hair}"/>`,
    cap: `<path d="M-6.4 -9.4C-6 -15 6 -15 6.4 -9.4Z" fill="${look.shirt}"/><path d="M-7.6 -9.2h15.2" stroke="${p.brass}" stroke-width="1.6" stroke-linecap="round"/>`,
  };
  return `<path d="M-7.5 10C-7.5 3.5 -4.5 0.5 0 0.5C4.5 0.5 7.5 3.5 7.5 10Z" fill="${look.shirt}"/>`
    + (look.style === 'cap' ? `<circle cy="4" r="0.9" fill="${p.brass}"/><circle cy="7.2" r="0.9" fill="${p.brass}"/>` : `<path d="M-2.6 0.8L0 4L2.6 0.8Z" fill="${look.skin}"/>`)
    + `<circle cy="-6.4" r="6.6" fill="${look.skin}"/>${hair[look.style]}`
    + `<circle cx="-2.4" cy="-6" r="1" fill="${p.ink}"/><circle cx="2.4" cy="-6" r="1" fill="${p.ink}"/>`
    + (look.glasses ? `<circle cx="-2.4" cy="-6" r="2.3" fill="none" stroke="${p.ink}" stroke-width=".8"/><circle cx="2.4" cy="-6" r="2.3" fill="none" stroke="${p.ink}" stroke-width=".8"/>` : '');
}

// The orc bellhop in his pillbox cap.
const BELLHOP = p => `<path d="M-8 10C-8 3.5 -5 0.5 0 0.5C5 0.5 8 3.5 8 10Z" fill="${p.livery}"/>`
  + `<circle cy="3.6" r="0.9" fill="${p.brass}"/><circle cy="6.8" r="0.9" fill="${p.brass}"/>`
  + `<path d="M-7 -8.4L-12.6 -11.4L-8 -4ZM7 -8.4L12.6 -11.4L8 -4Z" fill="${p.orc}"/><ellipse cy="-6.2" rx="7.8" ry="6.8" fill="${p.orc}"/>`
  + `<path d="M-4.2 -1.6l1 -2.8l1.1 2.8ZM2.1 -1.6l1.1 -2.8l1 2.8Z" fill="#fff"/>`
  + `<circle cx="-2.8" cy="-7" r="1.1" fill="${p.ink}"/><circle cx="2.8" cy="-7" r="1.1" fill="${p.ink}"/>`
  + `<rect x="-5.2" y="-16" width="10.4" height="5" rx="1.2" fill="${p.livery}"/><path d="M-5.2 -12.2h10.4" stroke="${p.brass}" stroke-width="1.1"/>`;

const GUESTS = [
  { hair: '#3b2416', skin: '#f0c8a0', shirt: '#d7559a', style: 'bob' },
  { hair: '#e6c15a', skin: '#f6d7b8', shirt: '#28a4d0', style: 'quiff' },
  { hair: '#1c1a22', skin: '#b9805a', shirt: '#7c5cf0', style: 'bun' },
];

// What a guest room holds: its bed, and something on a wall.
function bedroom(kit, index) {
  const p = kit.palette;
  const lw = (u, v) => [-36 + 36 * u, -18 * u - v];
  const rw = (u, v) => [36 * u, -18 + 18 * u - v];
  const top = (s, t) => [-25 + 16 * s + 10 * t, -6 - 8 * s + 5 * t];
  const blanket = [p.blanketA, p.blanketB, p.blanketC][index % 3];
  const wall = [
    pane(kit, rw, 0.3, 6, 0.4, 8, p.glass, ` stroke="${p.frame}" stroke-width="1.2"`) + `<path d="M${kit.n(rw(0.5, 6)[0])} ${kit.n(rw(0.5, 6)[1])}v-8" stroke="${p.frame}" stroke-width="1"/>`,
    pane(kit, rw, 0.32, 6, 0.34, 8, p.art, ` stroke="${p.brass}" stroke-width="1.4"`),
    pane(kit, rw, 0.36, 5, 0.26, 10, p.glass, ` stroke="${p.brass}" stroke-width="1.4"`),
  ][index % 3];
  return wall + pane(kit, lw, 0.56, 6, 0.26, 6, p.art, ` stroke="${p.brass}" stroke-width="1.2"`)
    + box(kit, [[-25, -1], [-9, -9], [1, -4], [-15, 4]], 5, { top: blanket, left: p.wood, right: p.woodDark })
    + poly(kit, [top(0.56, 0), top(0.66, 0), top(0.66, 1), top(0.56, 1)], p.linen)
    + poly(kit, [top(0.72, 0.12), top(0.95, 0.12), top(0.95, 0.88), top(0.72, 0.88)], p.linen);
}

// What stands behind a concierge's desk.
const BACKS = {
  // The key rack.
  keys: (kit, p) => poly(kit, [[-32, -11], [-16, -19], [-16, -31], [-32, -23]], p.wood)
    + [[-28, -19], [-24, -21], [-20, -23], [-28, -14.5], [-24, -16.5], [-20, -18.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.1" fill="${p.brass}"/>`).join(''),
  // A palm in its pot.
  palm: (kit, p) => `<path d="M-24 -14c-1 -8 -6 -12 -10 -12M-24 -14c0 -9 1 -14 3 -17M-24 -14c2 -7 6 -10 10 -10M-24 -14c-3 -5 -7 -6 -10 -5" stroke="${p.leaf}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`
    + `<path d="M-28 -14h8l-1.2 6h-5.6Z" fill="${p.pot}"/>`,
  // A luggage trolley with a case on it.
  trolley: (kit, p) => `<path d="M-31 -9v-14a6.5 6.5 0 0 1 13 0v8" stroke="${p.brass}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`
    + kit.cube({ size: 6, height: 6, color: p.crate, x: -24.5, y: -12 }),
};

// The hotel: a block seen from its corner, windows and balconies on both
// faces, the door under its canopy and the sign along the roof.
function hotel(kit) {
  const p = kit.palette;
  const F = [10, 20];
  const W = 46;
  const D = 23;
  const H = 34;
  const left = (u, v) => [F[0] - W + W * u, F[1] - D + D * u - v];
  const right = (u, v) => [F[0] + W * u, F[1] - D * u - v];
  const line = points => points.map(([x, y]) => `${kit.n(x)},${kit.n(y)}`).join(' ');
  const columns = [0.08, 0.31, 0.54, 0.77];
  // The windows that are dark, as "face row column".
  const dark = new Set(['left 1 0', 'left 2 2', 'right 1 3', 'right 2 1', 'right 0 0']);
  const pulsing = new Set(['left 2 0', 'right 1 1', 'right 2 3']);
  let windows = '';
  for (const [name, face] of [['left', left], ['right', right]]) {
    for (let row = 0; row < 3; row += 1) {
      columns.forEach((u, column) => {
        if (name === 'left' && row === 0 && (column === 1 || column === 2)) return;
        const key = `${name} ${row} ${column}`;
        windows += pane(kit, face, u, 3.5 + row * 10.5, 0.15, 7, dark.has(key) ? p.winOff : p.win, pulsing.has(key) ? ' class="ff-pulse"' : '');
      });
    }
  }
  const balcony = v => `<polyline points="${line([left(0, v), left(1, v), right(1, v)])}" fill="none" stroke="${p.balcony}" stroke-width="1.6" stroke-linejoin="round"/>`;
  const out = ([x, y]) => [x - 10, y + 5];
  const canopy = [left(0.33, 13), left(0.67, 13)];
  const sign = [right(0.12, H), right(0.88, H), right(0.88, H + 10), right(0.12, H + 10)];
  const letters = [0.2, 0.36, 0.52, 0.68].map(u => `M${line([right(u, H + 5)])}L${line([right(u + 0.09, H + 5)])}`).join('');
  return poly(kit, [left(0.4, 0), left(0.6, 0), [left(0.6, 0)[0] - 30, left(0.6, 0)[1] + 15], [left(0.4, 0)[0] - 30, left(0.4, 0)[1] + 15]], p.carpet)
    + poly(kit, [left(0, 0), F, [F[0], F[1] - H], left(0, H)], p.body)
    + poly(kit, [F, right(1, 0), right(1, H), [F[0], F[1] - H]], p.bodyShade)
    + poly(kit, [left(0, H), [F[0], F[1] - H], right(1, H), [F[0], F[1] - 2 * D - H]], p.roof, ` stroke="${p.roofEdge}" stroke-width="1.5" stroke-linejoin="round"`)
    + windows + balcony(12.2) + balcony(22.7)
    + pane(kit, left, 0.38, 0, 0.24, 11.5, p.door)
    + `<path d="M${line([out(canopy[0])])}v9M${line([out(canopy[1])])}v9" stroke="${p.brass}" stroke-width="1.3"/>`
    + poly(kit, [canopy[0], canopy[1], out(canopy[1]), out(canopy[0])], p.carpet)
    + poly(kit, sign, p.board, ` stroke="${p.neon}" stroke-width="1.4" stroke-linejoin="round"`)
    + `<path class="ff-glow" d="${letters}" stroke="${p.neon}" stroke-width="3.2" stroke-linecap="round"/>`;
}


export default {
  palette: {
    light: {
      ground: '#f0f3f4', check: '#e0e7eb', litA: '#e0e7eb', litB: '#e0e7eb', litC: '#e0e7eb', shadow: 'rgba(20, 40, 60, 0.18)', ink: '#10202b',
      floor: '#ffffff', floorCheck: '#e3eaee', floorSide: '#b7c5cf', floorSideDark: '#9db0bc', brass: '#b9902e', rug: '#9cc3da', desk: '#c9dfe9',
      wallL: '#f4ead0', wallR: '#e4d6b4', wallTop: '#fff8e6', glass: '#bfe1f2', frame: '#17628f', art: '#d98aa8',
      wood: '#9a6a36', woodDark: '#7a5026', deskTop: '#b98248', linen: '#ffffff', blanketA: '#2478ab', blanketB: '#c9668f', blanketC: '#3aa7a0',
      body: '#f7edd4', bodyShade: '#dfd1ae', roof: '#2e83b5', roofEdge: '#17628f', win: '#8fc3de', winOff: '#b9d9e8', balcony: '#ffffff', door: '#10202b',
      board: '#151a2c', neon: '#e0489e', carpet: '#7a1f38', carpetEdge: '#b9902e', leaf: '#3c8c5a', pot: '#b3643e',
      orc: '#83c851', livery: '#8a2440', uniform: '#1f3b5c',
      post: '#8a6a1c', crate: '#9a5a30', blip: '#b9902e', ruin: '#e3e8ea', ruinSide: '#cdd5d9', ruinEdge: '#9fb0bb', off: '#dfe5e8',

      towel: '#ffffff', towelShade: '#b4c3ce', towelStripe: '#2e83b5', towelFail: '#d43b3b',
    },
    dark: {
      ground: '#0e1a27', check: '#13263a', litA: '#2a2147', litB: '#143a52', litC: '#3a2046', shadow: 'rgba(0, 0, 0, 0.42)', ink: '#0a1420',
      floor: '#2f5878', floorCheck: '#3a6689', floorSide: '#17324a', floorSideDark: '#102538', brass: '#e0b74a', rug: '#24557a', desk: '#1f4a6e',
      wallL: '#55688c', wallR: '#44557a', wallTop: '#7386aa', glass: '#ffc870', frame: '#1c2438', art: '#d98aa8',
      wood: '#8a5c30', woodDark: '#6a4421', deskTop: '#a8743e', linen: '#efe6d6', blanketA: '#3d7fb5', blanketB: '#c9668f', blanketC: '#3a9a94',
      body: '#5d7193', bodyShade: '#47597d', roof: '#24597f', roofEdge: '#3f7ea8', win: '#ffc870', winOff: '#1c2438', balcony: '#aebcd4', door: '#0a0f1c',
      board: '#0d1220', neon: '#ff5fa8', carpet: '#7d2140', carpetEdge: '#c9a04a', leaf: '#3f8a5a', pot: '#8a4a2c',
      orc: '#83c851', livery: '#a02c4c', uniform: '#3f6fa3',
      post: '#c9a04a', crate: '#b8703c', blip: '#e0b74a', ruin: '#132231', ruinSide: '#0c1722', ruinEdge: '#2f4d63', off: '#132231',

      towel: '#f3ece0', towelShade: '#c4baa8', towelStripe: '#4f9bd2', towelFail: '#ff5a5a',
    },
  },

  // The lobby floor: a checker of tiles seen from the corner, three of them
  // softly lit by night.
  ground(kit) {
    const p = kit.palette;
    const lit = { '1 1': p.litA, '5 2': p.litB, '3 6': p.litC, '6 5': p.litA };
    let tiles = '';
    for (let column = 0; column < 8; column += 1) {
      for (let row = 0; row < 8; row += 1) {
        const x = column * 44 + 22;
        const y = row * 22 + 11;
        tiles += `<polygon points="${x - 22},${y} ${x},${y - 11} ${x + 22},${y} ${x},${y + 11}" fill="${lit[`${column} ${row}`] || p.check}"/>`;
      }
    }
    return { tile: { width: 352, height: 176, svg: tiles } };
  },

  // The hotel on its own square of checked marble, a palm by the door.
  hall(kit) {
    const p = kit.palette;
    let checks = '';
    for (let i = 0; i < 4; i += 1) {
      for (let j = 0; j < 4; j += 1) {
        if ((i + j) % 2) continue;
        const x = -92 + 23 * (i + j);
        const y = 11.5 * (i - j);
        checks += poly(kit, [[x, y], [x + 23, y + 11.5], [x + 46, y], [x + 23, y - 11.5]], p.floorCheck);
      }
    }
    return {
      svg: kit.slab({ rx: 92, ry: 46, side: 12, top: 'floor', left: 'floorSide', right: 'floorSideDark' }) + checks
        + `<polygon points="-92,0 0,46 92,0 0,-46" fill="none" stroke="${p.brass}" stroke-width="2" stroke-linejoin="round"/>`
        + hotel(kit)
        + `<g transform="translate(80 26)">${BACKS.palm(kit, p)}</g>`,
      creature: [-58, 0], creatureScale: 1.5, lamps: [[-85, 0], [78, 4]], label: 72, rim: { rx: 92, ry: 46 },
    };
  },

  // A guest room for a worker, a concierge's desk in a low alcove for a
  // subagent.
  station(kit, kind, spot) {
    const p = kit.palette;
    const index = spot?.index || 0;
    if (kind === 'worker') {
      return {
        svg: room(kit) + `<polygon points="-27,0 0,13.5 27,0 0,-13.5" fill="${p.rug}"/>` + bedroom(kit, index),
        creature: [11, -3], lamp: [28, -1], job: [-10, 12], label: 46, rim: { rx: 36, ry: 18 },
      };
    }
    return {
      svg: room(kit, { height: 7 }) + `<polygon points="-27,0 0,13.5 27,0 0,-13.5" fill="${p.desk}"/>`
        + BACKS[['keys', 'palm', 'trolley'][index % 3]](kit, p)
        + box(kit, [[-27, -1], [-9, -10], [-2, -6.5], [-20, 2.5]], 9, { top: p.deskTop, left: p.wood, right: p.woodDark })
        + `<path d="M-17.6 -13a3 3.2 0 0 1 6 0Z" fill="${p.brass}"/><circle cx="-14.6" cy="-16.6" r="0.9" fill="${p.brass}"/>`,
      creature: [8, -4], lamp: [28, -1], job: [-6, 12], label: 46, rim: { rx: 36, ry: 18 },
    };
  },

  // The orc bellhop keeps the door, guests keep their rooms and a concierge
  // in a peaked cap keeps each desk, with the bellhop standing in at every
  // third. The advisor is a guest in reading glasses.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'main') return BELLHOP(p);
    if (kind === 'advisor') return person(p, { hair: '#d9dde2', skin: '#e9b48c', shirt: p.roof, style: 'bun', glasses: true });
    const index = spot?.index || 0;
    if (kind === 'worker') return person(p, GUESTS[index % 3]);
    if (index % 3 === 2) return BELLHOP(p);
    return person(p, { hair: '#1c1a22', skin: index % 2 ? '#b9805a' : '#f0c8a0', shirt: p.uniform, style: 'cap' });
  },

  // A room stripped out: bare floor, and only the line of where its two
  // walls stood.
  ruin(kit) {
    const p = kit.palette;
    const line = ` stroke="${p.ruinEdge}" stroke-width="1.2" stroke-dasharray="3 3" stroke-linejoin="round"`;
    return {
      svg: kit.slab({ rx: 36, ry: 18, side: 9, top: 'ruin', left: 'ruinSide', right: 'ruinSide', rim: 'ruinEdge', dash: '4 4', shadow: null })
        + poly(kit, [[-36, 0], [0, -18], [0, -24], [-36, -6]], p.ruinSide, line)
        + poly(kit, [[0, -18], [36, 0], [36, -6], [0, -24]], p.ruinSide, line),
    };
  },

  // A reading corner: a rug, a stack of books and an open one.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: room(kit, { rx: 44, ry: 22, side: 10, height: 8, rim: 'ring', rimWidth: 2 })
        + `<polygon points="-33,0 0,16.5 33,0 0,-16.5" fill="${p.rug}"/>` + kit.books(),
      front: kit.openBook(),
      creature: [-6, -8], creatureScale: 1.35, lamp: [-30, -2], page: [44, 6], label: 52, rim: { rx: 44, ry: 22 },
    };
  },

  // The main agent's work at the hotel. Its left face runs from -36,-3 to
  // 10,20 (a spot `v` up it at `u` along is [-36 + 46u, -3 + 23u - v]), the
  // door stands under the canopy at u .38..62 and the flat roof centres on
  // 10,-37.
  work(kit, kind) {
    const p = kit.palette;
    const n = kit.n;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const style = (delay, duration) => `style="animation-delay: ${delay}s${duration ? `; animation-duration: ${duration}s` : ''}"`;
    const face = (u, v) => [n(-36 + 46 * u), n(-3 + 23 * u - v)];
    if (kind === 'run') {
      // The front desk's bell, rung again and again by the red carpet.
      const bell = `<ellipse cy="-.6" rx="6.4" ry="2" fill="${p.woodDark}"/><path d="M-6.4 -.6v-1.4h12.8v1.4" fill="${p.wood}"/>`
        + `<path d="M-5.2 -2A5.2 5.4 0 0 1 5.2 -2Z" fill="${p.brass}"/>`
        + `<path d="M-3 -4.4a3.4 3.4 0 0 1 2.4 -2" stroke="#fff" stroke-opacity=".6" stroke-width="1" fill="none" stroke-linecap="round"/>`
        + `<rect x="-.9" y="-9.4" width="1.8" height="2.4" rx=".6" fill="${p.brass}"/>`;
      const ray = (d, delay) => `<path class="ff-flick" d="${d}" stroke="${p.brass}" stroke-width="1.4" stroke-linecap="round" ${style(delay, 0.8)}/>`;
      return `<g transform="translate(-32 26) scale(1.3)">${bell}`
        + ray('M-8 -8l-3 -2.4', 0) + ray('M0 -12v-3.4', -0.15) + ray('M8 -8l3 -2.4', -0.3)
        + ray('M-9.4 -3.4h-3.2', -0.4) + ray('M9.4 -3.4h3.2', -0.55) + '</g>';
    }
    if (kind === 'read') {
      // A brass telescope on the roof, sweeping the skyline.
      const scope = `<path d="M-4 0l9 -6.4" stroke="${p.brass}" stroke-width="3.6" stroke-linecap="round"/>`
        + `<path d="M5 -6.4l2.6 -1.8" stroke="${p.frame}" stroke-width="4.4" stroke-linecap="round"/>`
        + `<path d="M-3 -1.4l6.4 -4.6" stroke="#fff" stroke-opacity=".45" stroke-width=".9" stroke-linecap="round"/>`
        + `<path d="M-4 0l-1.6 1.1" stroke="${p.ink}" stroke-width="2" stroke-linecap="round"/>`;
      return `<g transform="translate(10 -33) scale(1.5)"><ellipse cy="5.2" rx="5" ry="1.5" fill="${p.shadow}"/>`
        + `<path d="M0 0l-3.4 5M0 0v5.4M0 0l3.4 5" stroke="${p.ink}" stroke-width="1" stroke-linecap="round"/>`
        + `<g class="ff-sway" ${style(0, 2.6)}>${scope}</g></g>`;
    }
    if (kind === 'edit') {
      // Housekeeping: a feather duster working along the top windows.
      const duster = `<path d="M0 0L-7 -11" stroke="${p.wood}" stroke-width="1.8" stroke-linecap="round"/>`
        + `<path d="M-7 -11C-13 -12 -15 -17 -12 -20C-11 -16 -9 -15 -7 -14.6C-9 -17 -9 -21 -6 -22.6C-6 -19 -5 -16 -4.6 -14C-3 -17 0 -18.6 2 -17.6C-1 -15 -3 -13 -7 -11Z" fill="${p.art}"/>`
        + `<path d="M-7 -11C-9 -14 -9.6 -17 -9 -19M-7 -11C-6 -14 -5.6 -17 -4.8 -19" stroke="${p.blanketB}" stroke-width=".8" fill="none"/>`;
      const sparkle = ([x, y], r, delay) => at(x, y, `<path class="ff-flick" d="M0 ${-r}L${n(r * 0.28)} ${n(-r * 0.28)}L${r} 0L${n(r * 0.28)} ${n(r * 0.28)}L0 ${r}L${n(-r * 0.28)} ${n(r * 0.28)}L${-r} 0L${n(-r * 0.28)} ${n(-r * 0.28)}Z" fill="#fff" stroke="${p.brass}" stroke-width=".6" ${style(delay)}/>`);
      const [hx, hy] = face(0.5, 18);
      return at(hx, hy, `<g class="ff-drift" ${style(0, 1.4)}><g class="ff-sway" ${style(-0.3, 0.9)}>${duster}</g></g>`)
        + sparkle(face(0.15, 31), 3.4, 0) + sparkle(face(0.38, 33), 2.6, -0.35) + sparkle(face(0.6, 30), 3, -0.7);
    }
    // Thinking: the clock over the canopy, its long hand going round.
    const [cx, cy] = face(0.5, 22);
    const ticks = [[0, -4.6], [4.6, 0], [0, 4.6], [-4.6, 0]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".7" fill="${p.ink}"/>`).join('');
    return at(cx, cy, `<circle r="7.6" fill="${p.brass}"/><circle r="6.2" fill="${p.linen}"/>${ticks}`
      + `<path d="M0 0l2.4 -2" stroke="${p.ink}" stroke-width="1.4" stroke-linecap="round"/>`
      + `<g class="ff-spin" ${style(0, 4)}><circle r="5" fill="none"/><path d="M0 1V-4.6" stroke="${p.neon}" stroke-width="1.1" stroke-linecap="round"/></g>`
      + `<circle r="1" fill="${p.ink}"/>`);
  },

  // A small stand on its own, rug-topped, where folded towels of finished
  // work pile up.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: kit.shadow(51, 8, 10)
        + kit.slab({ rx: 50, ry: 12, side: 5, top: 'rug', left: 'floorSide', right: 'floorSideDark', rim: 'brass', rimWidth: 1.5, shadow: null })
        + `<path d="M-30 2L0 9 30 2M-22 2L0 7 22 2" fill="none" stroke="${p.brass}" stroke-width="1.1"/>`
        + `<path d="M-3 3L0 1 3 3 0 5Z" fill="${p.brass}"/>`,
      from: [-13, -4], step: [11.5, 7.5],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    return `<rect x="-5.3" y="-7.1" width="10.6" height="6.9" rx="2.3" fill="${p.towel}" stroke="${p.floorSideDark}" stroke-width=".8"/>`
      + `<path d="M-4.5-2.4q0-1.5 2-1.5h6.9M-4-1h8" stroke="${p.towelShade}" stroke-width="1.15" fill="none"/>`
      + `<path d="M-3-6h6" stroke="white" stroke-width=".9"/>`
      + (failed ? kit.failureMark({ y: -3.7, fill: 'towelFail' })
        : `<path d="M1-6.7v5.9M3-6.5v5.4" stroke="${p.towelStripe}" stroke-width="1.15"/>`);
  },

  // A suitcase, strapped and with its handle up.
  crate(kit) {
    const p = kit.palette;
    return kit.cube({ size: 6, height: 6.5, color: 'crate' })
      + `<path d="M-4 -5.4v6.4M-2 -4.4v6.4" stroke="${p.brass}" stroke-width="1"/>`
      + `<path d="M-1.6 -9.6v-1.8h3.2v1.8" stroke="${p.ink}" stroke-width="1.1" fill="none" stroke-linejoin="round"/>`;
  },

  // A key card going out, a brass coin coming back.
  blip(kit, direction) {
    const p = kit.palette;
    if (direction === 'down') return `<rect x="-3.6" y="-2.4" width="7.2" height="4.8" rx="1" fill="#fff" stroke="${p.frame}" stroke-width=".8"/><path d="M-3.2 -.6h6.4" stroke="${p.frame}" stroke-width="1.2"/>`;
    return `<circle r="2.9" fill="${p.blip}"/><circle r="1.4" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".8"/>`;
  },

  // Red carpet with a brass edge.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.carpetEdge, width: 8.5 }, { color: p.carpet, width: 6 }];
  },
};
