// Dino's Factory floor (ui/yeet/factory.js): a dinosaur park in a jungle
// clearing. The main agent's rex stands at the park gate, its torches lit in
// the run's colour and the thatched visitor centre behind it. Every station
// is a slab of rock: workers get a fenced paddock with a dinosaur in it,
// subagents a paved back room (the hatchery, the amber lab, the control desk)
// kept by a hatchling. The paths are dirt tracks with the tour cars' guide
// rail down the middle, and a finished job waits as an egg in its nest.
// While the main agent works, the gate shows it: a tour jeep idling out for
// commands, a trail of footprints for reading, a mallet carving a pier for
// edits and an egg wobbling on the thatch for thought. Fossil bones of
// finished work stack up on a dig beside it.
// app-plugins/README.md documents the parts.

// The slab's corners, going round from the left.
const ROCK = [[-34, -2], [-24, -14], [-4, -18], [20, -15], [34, -3], [26, 11], [4, 18], [-20, 15]];
const FRONT = [0, 7, 6, 5, 4];
const BACK = [0, 1, 2, 3, 4];

// A slab of rock with flat-cut sides, a line of strata along its front.
function slab(kit, { sx = 1, sy = sx, side = 9, top = 'earth', wall = 'rock', strata = 'rockShade', rim = 'rockRim', rimWidth = 1.5, dash = null, shadow = true } = {}) {
  const at = dy => ROCK.map(([x, y]) => `${kit.n(x * sx)},${kit.n(y * sy + dy)}`).join(' ');
  const front = FRONT.map(index => `${kit.n(ROCK[index][0] * sx)},${kit.n(ROCK[index][1] * sy + side * 0.55)}`).join(' ');
  return (shadow ? `<ellipse cy="${kit.n(side + 6)}" rx="${kit.n(34 * sx + 5)}" ry="${kit.n(18 * sy + 2)}" fill="${kit.palette.shadow}"/>` : '')
    + `<polygon points="${at(side)}" fill="${kit.color(wall)}" stroke="${kit.color(wall)}" stroke-width="1.5" stroke-linejoin="round"/>`
    + (strata ? `<polyline points="${front}" fill="none" stroke="${kit.color(strata)}" stroke-width="1.5" stroke-linejoin="round"/>` : '')
    + `<polygon points="${at(0)}" fill="${kit.color(top)}" stroke="${kit.color(rim)}" stroke-width="${rimWidth}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}

// A run of fence along some of the slab's corners: posts and two wires.
function fence(kit, corners) {
  const p = kit.palette;
  const feet = corners.map(index => [ROCK[index][0] * 0.9, ROCK[index][1] * 0.86]);
  const wire = lift => `<polyline points="${feet.map(([x, y]) => `${kit.n(x)},${kit.n(y - lift)}`).join(' ')}" fill="none" stroke="${p.wire}" stroke-width="1"/>`;
  return wire(3.5) + wire(7)
    + feet.map(([x, y]) => `<path d="M${kit.n(x)} ${kit.n(y)}v-9" stroke="${p.wood}" stroke-width="2.4" stroke-linecap="round"/>`).join('');
}

const eyes = (p, x, y, gap = 0) => `<circle cx="${x}" cy="${y}" r="2.1" fill="#fff"/><circle cx="${x + 0.4}" cy="${y}" r="1.1" fill="${p.pupil}"/>`
  + (gap ? `<circle cx="${x + gap}" cy="${y}" r="2.1" fill="#fff"/><circle cx="${x + gap + 0.4}" cy="${y}" r="1.1" fill="${p.pupil}"/>` : '');

// A chubby rex, side on: a big head, a small arm and a tail.
const REX = p => `<path d="M-5 0C-11 1 -14 -2 -16 -6C-14 1 -11 7 -4 8Z" fill="${p.rex}"/>`
  + `<rect x="-5.5" y="6" width="4.2" height="4.5" rx="1.6" fill="${p.rexDark}"/><rect x="0.5" y="6" width="4.2" height="4.5" rx="1.6" fill="${p.rexDark}"/>`
  + `<ellipse cx="-1" cy="2" rx="7.4" ry="7" fill="${p.rex}"/><ellipse cx="1.2" cy="4" rx="4.2" ry="4.4" fill="${p.belly}"/>`
  + `<path d="M-2 -14h8.5a4.5 4.5 0 0 1 4.5 4.5v3.5a2 2 0 0 1 -2 2h-9a4.5 4.5 0 0 1 -4.5 -4.5v-3a2.5 2.5 0 0 1 2.5 -2.5Z" fill="${p.rex}"/>`
  + `<path d="M3.5 -6.6h7.4" stroke="${p.rexDark}" stroke-width="1.2" stroke-linecap="round"/>`
  + `<path d="M5 -6l1 1.8l1 -1.8ZM8 -6l1 1.8l1 -1.8Z" fill="#fff"/>`
  + `<path d="M4.5 0.5l3.2 1.2" stroke="${p.rexDark}" stroke-width="1.8" stroke-linecap="round"/>`
  + eyes(p, 2.6, -10.4);

// A three-horn, face on: the frill, two brow horns and one on the nose.
const TRIKE = p => `<ellipse cy="6" rx="8.5" ry="4.6" fill="${p.trike}"/>`
  + `<rect x="-6.5" y="7" width="4" height="3.6" rx="1.4" fill="${p.frill}"/><rect x="2.5" y="7" width="4" height="3.6" rx="1.4" fill="${p.frill}"/>`
  + `<path d="M-11.5 -3C-13 -13 -6 -17 0 -17C6 -17 13 -13 11.5 -3Z" fill="${p.frill}"/>`
  + `<circle cx="-7.5" cy="-11" r="1.2" fill="${p.trike}"/><circle cy="-14" r="1.2" fill="${p.trike}"/><circle cx="7.5" cy="-11" r="1.2" fill="${p.trike}"/>`
  + `<path d="M-6 -6l-2.2 -8.5l5 6ZM6 -6l2.2 -8.5l-5 6Z" fill="${p.horn}"/>`
  + `<ellipse cy="-2" rx="7" ry="6.6" fill="${p.trike}"/>`
  + `<path d="M-1.8 1L0 -3.6L1.8 1Z" fill="${p.horn}"/>`
  + eyes(p, -3.6, -4, 6.6);

// A long-neck, side on.
const BRONTO = p => `<path d="M-9 4C-13 4 -15 6 -16.5 8.5" stroke="${p.bronto}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`
  + `<rect x="-8.5" y="6" width="4" height="4.6" rx="1.5" fill="${p.brontoDark}"/><rect x="-0.5" y="6" width="4" height="4.6" rx="1.5" fill="${p.brontoDark}"/>`
  + `<path d="M3 3C6.5 -3 6 -9 7.5 -13" stroke="${p.bronto}" stroke-width="4.6" stroke-linecap="round" fill="none"/>`
  + `<ellipse cx="-3" cy="4" rx="8.5" ry="5.6" fill="${p.bronto}"/>`
  + `<ellipse cx="9" cy="-14.5" rx="4.4" ry="3" fill="${p.bronto}"/>`
  + eyes(p, 9.2, -15.2);

// A hatchling still in the bottom half of its egg, the top on its head.
const HATCHLING = (p, skin) => `<circle cy="-3.5" r="6.6" fill="${skin}"/>` + eyes(p, -2.9, -4.6, 5.4)
  + `<path d="M-4.6 -8.4C-3 -12.4 3 -12.4 4.6 -8.4l-2.3 1.3l-2.3 -1.6l-2.3 1.6Z" fill="${p.egg}"/>`
  + `<path d="M-8.2 1l2.7 2.6l2.8 -2.6l2.7 2.6l2.7 -2.6l2.8 2.6l2.7 -2.6C8.8 6.5 5 10.5 0 10.5C-5 10.5 -8.8 6.5 -8.2 1Z" fill="${p.egg}"/>`
  + `<circle cx="-3" cy="6.5" r="1" fill="${p.speck}"/><circle cx="2.5" cy="7.6" r="0.9" fill="${p.speck}"/><circle cx="4.4" cy="4.8" r="0.7" fill="${p.speck}"/>`;

const leafFan = (p, x, y, scale = 1) => `<path d="M${x} ${y}c${-2 * scale} ${-6 * scale} ${-6 * scale} ${-9 * scale} ${-10 * scale} ${-9 * scale}M${x} ${y}c0 ${-7 * scale} ${1 * scale} ${-11 * scale} ${3 * scale} ${-13 * scale}M${x} ${y}c${3 * scale} ${-5 * scale} ${7 * scale} ${-7 * scale} ${11 * scale} ${-6 * scale}" stroke="${p.leaf}" stroke-width="${2.4 * scale}" stroke-linecap="round" fill="none"/>`;

// What stands at the back of a station.
const PROPS = {
  fern: p => leafFan(p, -21, -7, 1) + leafFan(p, -11, -11, 0.7),
  tree: p => `<path d="M-19 -8C-18 -16 -19 -22 -18 -27" stroke="${p.wood}" stroke-width="3.4" stroke-linecap="round" fill="none"/>`
    + `<circle cx="-23" cy="-28" r="6.5" fill="${p.leafDark}"/><circle cx="-13" cy="-29" r="6.5" fill="${p.leafDark}"/><circle cx="-18" cy="-33" r="7" fill="${p.leaf}"/>`,
  bone: p => `<path d="M-27 -6l6 -10l8 2l4 8Z" fill="${p.stone}"/><path d="M-21 -16l2 9" stroke="${p.stoneShade}" stroke-width="1.2"/>`
    + `<path d="M-24 2l9 -3" stroke="${p.bone}" stroke-width="2.2" stroke-linecap="round"/>`
    + `<circle cx="-24.6" cy="0.8" r="1.5" fill="${p.bone}"/><circle cx="-23.6" cy="3.2" r="1.5" fill="${p.bone}"/><circle cx="-15.4" cy="-2.2" r="1.5" fill="${p.bone}"/><circle cx="-14.4" cy="0.2" r="1.5" fill="${p.bone}"/>`,
  // The hatchery: two eggs in a nest.
  nest: p => `<ellipse cx="-19" cy="-8" rx="10" ry="4.4" fill="${p.wood}"/><ellipse cx="-19" cy="-9" rx="7.4" ry="2.8" fill="${p.woodDark}"/>`
    + `<ellipse cx="-22" cy="-13" rx="3.4" ry="4.6" fill="${p.egg}"/><ellipse cx="-15.5" cy="-12.5" rx="3.2" ry="4.3" fill="${p.egg}"/>`
    + `<circle cx="-22.6" cy="-13.5" r="0.8" fill="${p.speck}"/><circle cx="-15" cy="-11.5" r="0.8" fill="${p.speck}"/>`,
  // The amber lab: a piece of amber on its stand.
  amber: p => `<path d="M-24 -6h10l-2 -7h-6Z" fill="${p.stone}"/><path d="M-25 -6h12" stroke="${p.stoneShade}" stroke-width="1.6" stroke-linecap="round"/>`
    + `<polygon points="-19,-25 -14,-21 -15,-14 -23,-14 -24,-21" fill="${p.amber}"/><polygon points="-19,-25 -14,-21 -18,-19" fill="#fff" opacity=".45"/>`
    + `<path d="M-20 -19l2 2l-1 2" stroke="${p.pupil}" stroke-width=".9" fill="none" stroke-linecap="round"/>`,
  // The control desk: a console with its screen.
  desk: p => `<polygon points="-28,-5 -10,-7 -10,-14 -28,-12" fill="${p.stoneShade}"/><polygon points="-28,-12 -10,-14 -12,-18 -26,-16" fill="${p.stone}"/>`
    + `<rect x="-25" y="-28" width="12" height="9" rx="1" fill="${p.doorway}"/><rect class="ff-pulse" x="-23.6" y="-26.6" width="9.2" height="6.2" fill="${p.glass}"/>`
    + `<path d="M-19 -19v3" stroke="${p.doorway}" stroke-width="1.6"/>`,
};
const WORKER_PROPS = ['fern', 'tree', 'bone'];
const SUBAGENT_PROPS = ['nest', 'amber', 'desk'];

export default {
  palette: {
    light: {
      ground: '#cfe3b0', tuft: '#a9c985', print: '#bdd49a', shadow: 'rgba(40, 60, 20, 0.22)',
      earth: '#d6b077', earthIn: '#e0bf8a', rock: '#9c8463', rockShade: '#7d6748', rockRim: '#8a7352', flag: '#d3cdba', flagLine: '#aba592',
      wood: '#7a5636', woodDark: '#5b4028', wire: '#6b4b30', thatch: '#6f4e2c', thatchLine: '#8f6a40', timber: '#ecd7ab', timberShade: '#cdb685',
      stone: '#b7b09c', stoneShade: '#8f8873', doorway: '#3d2715', window: '#ffe2a8', glass: '#8fd6cf',
      rex: '#4f9d7a', rexDark: '#3b7a5e', belly: '#f6e9b8', trike: '#6f93b8', frill: '#56789c', bronto: '#9a86c4', brontoDark: '#7c69a8',
      horn: '#fff8e6', pupil: '#1c2a16', egg: '#fff6dc', speck: '#c9a36b', leaf: '#5f9a4a', leafDark: '#467a36', amber: '#e39a2e', bone: '#fff8e6',
      trackEdge: '#b99564', track: '#e0c693', rail: '#6b5235', stud: '#fff3d6',
      post: '#3d2715', crate: '#fff6dc', blip: '#467a36', ruin: '#c3d2ab', ruinSide: '#afbd98', ruinEdge: '#8a9a76', off: '#c3d2ab',

      jeep: '#e2a63c', jeepStripe: '#467a36', tyre: '#2b2118', dust: '#e9d6ab', tag: '#d2453a', boneShade: '#d9cba6',
    },
    dark: {
      ground: '#1c1814', tuft: '#2b3521', print: '#28211b', shadow: 'rgba(0, 0, 0, 0.4)',
      earth: '#7a5a3a', earthIn: '#886745', rock: '#4a3b2c', rockShade: '#33281d', rockRim: '#5e4a36', flag: '#6f695d', flagLine: '#555046',
      wood: '#a07a52', woodDark: '#6b4d31', wire: '#8a6a48', thatch: '#9a7646', thatchLine: '#6f5230', timber: '#d6bc90', timberShade: '#b0966a',
      stone: '#8a8474', stoneShade: '#625d4c', doorway: '#120c08', window: '#ffd98a', glass: '#7fd6cf',
      rex: '#5fb58d', rexDark: '#3f8a69', belly: '#f6e9b8', trike: '#7fa3c8', frill: '#5d83ab', bronto: '#a996d6', brontoDark: '#8572b6',
      horn: '#fff8e6', pupil: '#16210f', egg: '#fff6dc', speck: '#c9a36b', leaf: '#5f9a4a', leafDark: '#3f7332', amber: '#e39a2e', bone: '#efe6cf',
      trackEdge: '#2b221a', track: '#54412e', rail: '#1c1510', stud: '#c9a87a',
      post: '#c9a87a', crate: '#fff6dc', blip: '#9fd67f', ruin: '#26211c', ruinSide: '#1f1a16', ruinEdge: '#51463a', off: '#26211c',

      jeep: '#e0a840', jeepStripe: '#3f7332', tyre: '#120c08', dust: '#b9aa90', tag: '#e8584a', boneShade: '#bfb293',
    },
  },

  // The clearing: tufts of fern and a line of three-toed footprints.
  ground(kit) {
    const p = kit.palette;
    const tufts = [[70, 90, 1], [330, 60, 0.8], [520, 200, 1.1], [200, 300, 0.9], [420, 380, 1], [90, 400, 0.7]];
    const prints = [[250, 150], [278, 128], [262, 100], [560, 330], [584, 306]];
    return {
      tile: {
        width: 640, height: 440,
        svg: tufts.map(([x, y, scale]) => leafFan({ leaf: p.tuft }, x, y, scale)).join('')
          + prints.map(([x, y]) => `<g fill="${p.print}"><ellipse cx="${x}" cy="${y}" rx="4" ry="3"/><ellipse cx="${x - 5}" cy="${y - 5}" rx="1.8" ry="2.6"/>`
            + `<ellipse cx="${x}" cy="${y - 7}" rx="1.8" ry="2.8"/><ellipse cx="${x + 5}" cy="${y - 5}" rx="1.8" ry="2.6"/></g>`).join(''),
      },
    };
  },

  // The park gate on the biggest slab, the thatched visitor centre behind
  // it. The gate's two torches are the hall's lamps.
  hall(kit) {
    const p = kit.palette;
    const thatch = [-43, -36, -29].map((y, row) => `<path d="M${-44 + row * 6} ${y}H${44 - row * 6}" stroke="${p.thatchLine}" stroke-width="1.5" stroke-linecap="round"/>`).join('');
    const pillar = x => `<rect x="${x - 6}" y="-26" width="12" height="42" fill="${p.stone}"/><rect x="${x + 2}" y="-26" width="4" height="42" fill="${p.stoneShade}"/>`
      + `<path d="M${x - 6} -12h12M${x - 6} 2h12" stroke="${p.stoneShade}" stroke-width="1.3"/>`
      + `<polygon points="${x - 5},-30 ${x + 5},-30 ${x + 7},-26 ${x - 7},-26" fill="${p.wood}"/>`;
    return {
      svg: slab(kit, { sx: 2.72, sy: 2.45, side: 12, rimWidth: 2 })
        + `<ellipse cx="0" cy="14" rx="52" ry="16" fill="${p.earthIn}"/>`
        + leafFan(p, -76, -4, 1.1) + leafFan(p, 74, 22, 0.9)
        // The visitor centre.
        + '<g transform="translate(0 -2) scale(1.12)">'
        + `<rect x="-40" y="-27" width="80" height="27" fill="${p.timber}"/><rect x="-40" y="-27" width="80" height="5" fill="${p.timberShade}"/>`
        + `<rect x="-33" y="-17" width="9" height="9" rx="1" fill="${p.window}"/><rect x="24" y="-17" width="9" height="9" rx="1" fill="${p.window}"/>`
        + `<polygon points="-50,-25 -32,-50 32,-50 50,-25" fill="${p.thatch}"/>${thatch}`
        + `<rect x="-9" y="-20" width="18" height="20" fill="${p.doorway}"/>`
        // The gate: two stone piers, the beam across them and its doors open.
        + `<polygon points="-22,-20 -13,-15 -13,13 -22,16" fill="${p.wood}"/><polygon points="22,-20 13,-15 13,13 22,16" fill="${p.wood}"/>`
        + `<path d="M-17.5 -17.5v32M17.5 -17.5v32" stroke="${p.woodDark}" stroke-width="1.2"/>`
        + pillar(-28) + pillar(28)
        + `<path d="M-37 -24Q0 -37 37 -24" stroke="${p.woodDark}" stroke-width="7" fill="none" stroke-linecap="round"/>`
        + `<path d="M-37 -24Q0 -37 37 -24" stroke="${p.wood}" stroke-width="3.6" fill="none" stroke-linecap="round"/></g>`,
      creature: [-62, 16], creatureScale: 1.5, lamps: [[-31.4, -35.6], [31.4, -35.6]], label: 72, rim: { rx: 92, ry: 44 },
    };
  },

  // A slab of rock: a fenced paddock of bare earth for a worker, a paved
  // back room for a subagent.
  station(kit, kind, spot) {
    const p = kit.palette;
    const index = spot?.index || 0;
    if (kind === 'worker') {
      return {
        svg: slab(kit) + `<ellipse cx="2" cy="1" rx="22" ry="10" fill="${p.earthIn}"/>` + fence(kit, BACK) + PROPS[WORKER_PROPS[index % 3]](p) + fence(kit, FRONT),
        creature: [1, -6], lamp: [23, -3], job: [-16, 8], label: 46, rim: { rx: 34, ry: 18 },
      };
    }
    return {
      svg: slab(kit, { top: 'flag' })
        + `<path d="M-29 3L-8 -16M-20 14L12 -16M2 17L30 -8" stroke="${p.flagLine}" stroke-width="1" fill="none"/>`
        + PROPS[SUBAGENT_PROPS[index % 3]](p),
      creature: [3, -6], lamp: [23, -3], job: [-16, 9], label: 46, rim: { rx: 34, ry: 18 },
    };
  },

  // The rex keeps the gate and a long-neck reads for it. Paddocks hold a
  // three-horn, a long-neck or a rex; the back rooms are run by hatchlings.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'main') return REX(p);
    if (kind === 'advisor') return BRONTO(p);
    const index = spot?.index || 0;
    if (kind === 'worker') return [TRIKE, BRONTO, REX][index % 3](p);
    return HATCHLING(p, [p.rex, p.bronto, p.trike][index % 3]);
  },

  // A bare slab, fence and all gone.
  ruin(kit) {
    return { svg: slab(kit, { top: 'ruin', wall: 'ruinSide', strata: null, rim: 'ruinEdge', dash: '4 4', shadow: false }) };
  },

  // A slab of its own with a stack of books and an open one.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: slab(kit, { sx: 1.26, sy: 1.24, side: 10, top: 'flag', rim: 'ring', rimWidth: 2 })
        + leafFan(p, -30, 4, 0.8)
        + kit.books(),
      front: kit.openBook(),
      creature: [-8, -8], creatureScale: 1.35, lamp: [-31, -4], page: [44, 6], label: 52, rim: { rx: 43, ry: 22 },
    };
  },

  // The main agent's work at the gate. The visitor centre's parts are in its
  // own frame (the gate's piers stand at ±28, the thatch rises to -50).
  work(kit, kind) {
    const p = kit.palette;
    const n = kit.n;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const style = (delay, duration) => `style="animation-delay: ${delay}s${duration ? `; animation-duration: ${duration}s` : ''}"`;
    const centre = markup => `<g transform="translate(0 -2) scale(1.12)">${markup}</g>`;
    if (kind === 'run') {
      // A tour jeep idling out of the gate, puffing exhaust.
      const jeep = `<rect x="-11" y="-9" width="22" height="7" rx="1.6" fill="${p.jeep}"/>`
        + `<path d="M-11 -5.4h22" stroke="${p.jeepStripe}" stroke-width="1.8"/>`
        + `<path d="M-6 -9v-6h9l3 6" fill="none" stroke="${p.tyre}" stroke-width="1.4" stroke-linejoin="round"/>`
        + `<polygon points="3.6,-14 5.2,-14 7.6,-9 4.4,-9" fill="${p.glass}"/>`
        + `<circle cx="-6.5" cy="-1.6" r="3.2" fill="${p.tyre}"/><circle cx="6.5" cy="-1.6" r="3.2" fill="${p.tyre}"/>`
        + `<circle cx="-6.5" cy="-1.6" r="1.2" fill="${p.stone}"/><circle cx="6.5" cy="-1.6" r="1.2" fill="${p.stone}"/>`
        + `<circle cx="11" cy="-7" r="1.3" fill="${p.window}"/>`;
      const puffs = [[-18, 20, 3.6, 0], [-21, 17, 4.6, -0.85], [-16, 15, 3, -1.7]]
        .map(([x, y, r, delay]) => at(x, y, `<circle class="ff-puff" r="${r}" fill="${p.dust}" ${style(delay)}/>`)).join('');
      return `<ellipse cx="2" cy="26" rx="15" ry="3" fill="${p.shadow}"/>` + puffs
        + at(2, 26, `<g class="ff-drift" ${style(0, 0.5)}>${jeep}</g>`);
    }
    if (kind === 'read') {
      // Tracking: a trail of three-toed prints lighting up, one after
      // another, across the clearing to the gate.
      const print = `<ellipse rx="3.4" ry="2.6"/><ellipse cx="-4.2" cy="-4.4" rx="1.5" ry="2.3"/><ellipse cy="-6" rx="1.5" ry="2.4"/><ellipse cx="4.2" cy="-4.4" rx="1.5" ry="2.3"/>`;
      return [[74, 30, 0], [61, 22, 1], [48, 30, 2], [35, 22, 3]]
        .map(([x, y, index]) => `<g transform="translate(${x} ${y}) rotate(-72) scale(1.25 .85)"><g class="ff-blink" fill="${p.doorway}" ${style(n(-0.4 * (3 - index)), 1.6)}>${print}</g></g>`).join('');
    }
    if (kind === 'edit') {
      // A mallet carving claw marks into the right-hand pier, chips flying.
      const mallet = `<path d="M0 0L7 -11" stroke="${p.wood}" stroke-width="2.4" stroke-linecap="round"/>`
        + `<polygon points="3.4,-14.6 10.8,-10 8.4,-6.6 1,-11.2" fill="${p.stoneShade}"/><polygon points="3.4,-14.6 10.8,-10 10,-8.8 2.6,-13.4" fill="${p.stone}"/>`;
      const chip = (x, y, delay) => at(x, y, `<polygon class="ff-flick" points="-1.6,-1 1.4,-1.6 1.2,1.4 -1,1.2" fill="${p.stone}" ${style(delay, 0.9)}/>`);
      return centre(`<path class="ff-pulse" d="M24.6 -10l2 6.4M27.6 -11l.8 7M30.4 -10l-.8 6.4" stroke="${p.doorway}" stroke-width="1.3" stroke-linecap="round" fill="none"/>`
        + at(36, -2, `<g class="ff-sway" ${style(0, 0.7)}>${mallet}</g>`)
        + chip(33, -14, 0) + chip(37, -10, -0.3) + chip(31, -16.5, -0.6));
    }
    // Thinking: an egg on the thatch, wobbling as it gets ready to hatch.
    const egg = `<ellipse cy="-6.6" rx="5.4" ry="6.8" fill="${p.egg}"/>`
      + `<path d="M-4.6 -7.4l2.2 1.6l2 -2.2l2.2 2l2.6 -1.8" stroke="${p.speck}" stroke-width="1" fill="none" stroke-linejoin="round"/>`
      + `<circle cx="-2" cy="-10" r=".9" fill="${p.speck}"/><circle cx="2.4" cy="-3" r=".8" fill="${p.speck}"/>`
      + `<ellipse cx="-2" cy="-9.4" rx="1.4" ry="2" fill="#fff" opacity=".6"/>`;
    const wobble = (x, flip, delay) => at(x, -43, `<path class="ff-blink" d="M0 -3q${2 * flip} 3 0 6" stroke="${p.thatchLine}" stroke-width="1.2" fill="none" stroke-linecap="round" ${style(delay, 0.8)}/>`);
    return centre(`<ellipse cx="-12" cy="-37" rx="8" ry="2.6" fill="${p.wood}"/><path d="M-19 -37.6h14" stroke="${p.woodDark}" stroke-width="1"/>`
      + at(-12, -37.4, `<g class="ff-sway" ${style(0, 1.8)}>${egg}</g>`)
      + wobble(-21, -1, 0) + wobble(-3, 1, -0.4));
  },

  // A dig on a slab of its own beside the gate, where fossil bones of
  // finished work stack up like logs.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: slab(kit, { sx: 1.45, sy: .64, side: 5, top: 'earthIn', shadow: false })
        + `<path d="M-33 1l8 5 34 2 26-5M-18-3l-2 9M18-4l2 9" stroke="${p.rockShade}" stroke-dasharray="3 2" fill="none"/>`
        + `<path d="M-38 2l3-3 4 2 1 3ZM15 8l4-3 3 2Z" fill="${p.stone}"/><circle cx="-8" cy="6" r="1.6" fill="${p.amber}"/>`,
      from: [0, -18], step: [11.5, 8.3],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    return `<path d="M-1.6-6C-2-10-7-8-5-4.3C-7-.6-2 .9-1.6-2.5H1.6C2 .9 7-.6 5-4.3C7-8 2-10 1.6-6Z" fill="${p.bone}" stroke="${p.rockShade}" stroke-width=".96"/>`
      + `<path d="M-4.5-2.4q1 1.65 2.5-.9h4q1.3 2.55 2.5.9" stroke="${p.boneShade}" stroke-width="1.25" fill="none"/>`
      + (failed ? kit.failureMark({ y: -4.2, fill: 'tag' }) : '');
  },

  // An egg in its nest.
  crate(kit) {
    const p = kit.palette;
    return `<ellipse cy="1" rx="6.5" ry="2.6" fill="${p.wood}"/><ellipse cy="-4" rx="4.4" ry="5.8" fill="${p.crate}"/>`
      + `<circle cx="-1.4" cy="-5" r="0.9" fill="${p.speck}"/><circle cx="1.6" cy="-2.4" r="0.8" fill="${p.speck}"/>`;
  },

  // A leaf on the wind.
  blip(kit) {
    return `<path d="M-4.4 0C-2 -3.4 2 -3.4 4.4 0C2 3.4 -2 3.4 -4.4 0Z" fill="${kit.palette.blip}"/>`;
  },

  // A dirt track, the tour cars' guide rail down the middle.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.trackEdge, width: 11 }, { color: p.track, width: 8 }, { color: p.rail, width: 2.2 }, { color: p.stud, width: 1.2, dash: '.1 9' }];
  },
};
