// Orbit's Factory floor (ui/yeet/factory.js): a ring station drawn as its own
// schematic. There is no ground, only a plotting grid with a few stars on it.
// The main agent's astronaut stands on the habitat wheel round the station's
// core, solar wings out either side; every station is a six-sided docking pad
// with a module berthed on it (a lab, a greenhouse or an observatory for a
// worker; a pod, a cubesat or a probe for a subagent) and an astronaut or a
// service drone beside it, and the paths are plotted approach courses. Every
// hull is a flat fill with its edges inked over it: cyan line on navy by
// night, ink on paper by day. While the main agent works, the station fires
// its thrusters for commands, takes a signal into its dish for reading,
// swings a robot arm welding the core for editing and plots a little orbit
// for thinking; finished work stands as cubesats on a cargo pad.
// app-plugins/README.md documents the parts.

const inked = (p, width = 1.2) => `stroke="${p.line}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;

// A small round astronaut: backpack, suit, helmet and visor.
const ASTRONAUT = (p, suit, shade) => `<rect x="-8" y="-3" width="16" height="10" rx="3" fill="${shade}" ${inked(p, 1)}/>`
  + `<ellipse cx="-3.4" cy="9.4" rx="3" ry="1.8" fill="${shade}"/><ellipse cx="3.4" cy="9.4" rx="3" ry="1.8" fill="${shade}"/>`
  + `<rect x="-6" y="-1" width="12" height="10" rx="4.5" fill="${suit}" ${inked(p, 1)}/>`
  + `<rect x="-2.6" y="3" width="5.2" height="2.2" rx="1.1" fill="${p.trim}"/>`
  + `<circle cy="-6" r="7.6" fill="${suit}" ${inked(p, 1)}/>`
  + `<rect x="-5.2" y="-9.4" width="10.4" height="6.8" rx="3.4" fill="${p.visor}"/>`
  + `<path d="M-2.8 -7.4h3.2" stroke="${p.glint}" stroke-width="1.3" stroke-linecap="round"/>`;

// A service drone: a ball with one lens, a thruster either side and two feet.
const DRONE = p => `<path d="M-4 5l-2.5 4.5M4 5l2.5 4.5" ${inked(p, 1.4)} fill="none"/>`
  + `<rect x="-13" y="-5.5" width="5" height="7" rx="1.5" fill="${p.hullSide}" ${inked(p, 1)}/>`
  + `<rect x="8" y="-5.5" width="5" height="7" rx="1.5" fill="${p.hullSide}" ${inked(p, 1)}/>`
  + `<circle cy="-2" r="8.6" fill="${p.drone}" ${inked(p, 1)}/>`
  + `<path d="M0 -10.6v-4" ${inked(p, 1.2)}/><circle cy="-15.2" r="1.5" fill="${p.trim}"/>`
  + `<circle cy="-2" r="4.6" fill="${p.visor}"/><circle class="ff-pulse" cy="-2" r="2.1" fill="${p.lens}"/>`;

// The modules, each drawn about the middle of its foot.
const MODULES = {
  // A lab: a pressure can on two legs, a porthole and an aerial.
  lab: p => `<path d="M-7 0v-5M7 0v-5" ${inked(p, 1.6)}/>`
    + `<rect x="-12" y="-21" width="24" height="16" rx="6" fill="${p.hull}" ${inked(p)}/>`
    + `<path d="M-6 -21v16M6 -21v16" stroke="${p.line}" stroke-width=".8" opacity=".55"/>`
    + `<circle cy="-13" r="3.3" fill="${p.window}" ${inked(p, 1)}/>`
    + `<path d="M7 -21v-7" ${inked(p)}/><circle cx="7" cy="-29" r="1.6" fill="${p.trim}"/>`,
  // A greenhouse: a glass dome over a sprout.
  greenhouse: p => `<path d="M0 -5v-8M0 -9c-4 0 -5.5 -2.5 -5.5 -5c3.5 0 5.5 2 5.5 5M0 -11.5c4 0 5.5 -2.5 5.5 -5c-3.5 0 -5.5 2 -5.5 5" fill="${p.leaf}" stroke="${p.leaf}" stroke-width="1"/>`
    + `<path d="M-11 -5A11 16 0 0 1 11 -5Z" fill="${p.glass}" fill-opacity=".38" ${inked(p)}/>`
    + `<path d="M-10 -11.5h20" stroke="${p.line}" stroke-width=".8" opacity=".55"/>`
    + `<rect x="-12.5" y="-5" width="25" height="5" rx="1.5" fill="${p.hull}" ${inked(p)}/>`,
  // An observatory: a dome on a drum, its telescope out of the slit.
  observatory: p => `<path d="M-10 -11A10 10.5 0 0 1 10 -11Z" fill="${p.hullLit}" ${inked(p)}/>`
    + `<path d="M1 -15L10 -26" stroke="${p.line}" stroke-width="5" stroke-linecap="round"/><path d="M1 -15L10 -26" stroke="${p.hull}" stroke-width="2.6" stroke-linecap="round"/>`
    + `<circle cx="10.6" cy="-26.8" r="1.7" fill="${p.window}"/>`
    + `<rect x="-10" y="-11" width="20" height="11" rx="1" fill="${p.hull}" ${inked(p)}/>`
    + `<rect x="-2.6" y="-7" width="5.2" height="7" rx="1" fill="${p.window}"/>`,
  // A pod: a capsule on three legs.
  pod: p => `<path d="M-8.5 0l3 -6M8.5 0l-3 -6M0 0v-5" ${inked(p, 1.4)}/>`
    + `<path d="M-9 -5C-9 -16 -5 -23 0 -25C5 -23 9 -16 9 -5Z" fill="${p.hull}" ${inked(p)}/>`
    + `<path d="M-8.6 -8.5h17.2" stroke="${p.line}" stroke-width=".8" opacity=".55"/>`
    + `<circle cy="-15" r="3" fill="${p.window}" ${inked(p, 1)}/>`,
  // A cubesat: a box on a strut with a solar panel either side.
  cubesat: p => `<path d="M0 0v-6" ${inked(p, 1.4)}/>`
    + `<polygon points="-7,-13.5 -18,-17.5 -18,-8.5 -7,-4.5" fill="${p.panel}" ${inked(p, 1)}/>`
    + `<polygon points="7,-13.5 18,-17.5 18,-8.5 7,-4.5" fill="${p.panel}" ${inked(p, 1)}/>`
    + `<path d="M-12.5 -15.5v9M12.5 -15.5v9" stroke="${p.line}" stroke-width=".8" opacity=".7"/>`
    + `<polygon points="-7,-17 0,-13.5 0,-3 -7,-6.5" fill="${p.hull}" ${inked(p)}/><polygon points="0,-13.5 7,-17 7,-6.5 0,-3" fill="${p.hullSide}" ${inked(p)}/>`
    + `<polygon points="-7,-17 0,-20.5 7,-17 0,-13.5" fill="${p.hullLit}" ${inked(p)}/>`
    + `<path d="M0 -20.5v-6" ${inked(p)}/><circle cy="-27.2" r="1.5" fill="${p.trim}"/>`,
  // A probe: a box on two feet under a dish, a boom out one side.
  probe: p => `<path d="M-5 -3l-3.5 3M5 -3l3.5 3" ${inked(p, 1.4)}/>`
    + `<path d="M-6 -8h-9" ${inked(p, 1.2)}/><rect x="-18" y="-10.5" width="4.5" height="5" rx="1" fill="${p.panel}" ${inked(p, 1)}/>`
    + `<rect x="-6.5" y="-13" width="13" height="10" rx="1.5" fill="${p.hull}" ${inked(p)}/>`
    + `<path d="M1 -13L3 -19" ${inked(p, 1.4)}/>`
    + `<ellipse cx="3" cy="-20.5" rx="9.5" ry="4.4" transform="rotate(-24 3 -20.5)" fill="${p.hullLit}" ${inked(p)}/>`
    + `<path d="M3.6 -21.6L7.6 -29" ${inked(p, 1)}/><circle cx="7.8" cy="-29.6" r="1.5" fill="${p.trim}"/>`,
};
const WORKER_MODULES = ['lab', 'greenhouse', 'observatory'];
const SUBAGENT_MODULES = ['pod', 'cubesat', 'probe'];
const moduleOf = (kind, spot) => (kind === 'worker' ? WORKER_MODULES : SUBAGENT_MODULES)[(spot?.index || 0) % 3];

// A six-sided docking pad `rx` across with a side `side` deep. `edge` inks
// every edge; `dash` breaks the line.
function pad(kit, { rx = 36, ry = 18, side = 9, top, left, front, right, edge, edgeWidth = 1.5, dash = null }) {
  const p = kit.palette;
  const [a, b, c, d, e, f] = [[-rx, 0], [-rx / 2, -ry], [rx / 2, -ry], [rx, 0], [rx / 2, ry], [-rx / 2, ry]];
  const down = ([x, y]) => [x, y + side];
  const points = list => list.map(([x, y]) => `${kit.n(x)},${kit.n(y)}`).join(' ');
  const line = `stroke="${edge}" stroke-width="${edgeWidth}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
  return `<ellipse cy="${kit.n(side + 7)}" rx="${kit.n(rx + 3)}" ry="${kit.n(ry + 1)}" fill="${p.shadow}"/>`
    + `<polygon points="${points([a, f, down(f), down(a)])}" fill="${left}" ${line}/>`
    + `<polygon points="${points([f, e, down(e), down(f)])}" fill="${front}" ${line}/>`
    + `<polygon points="${points([e, d, down(d), down(e)])}" fill="${right}" ${line}/>`
    + `<polygon points="${points([a, b, c, d, e, f])}" fill="${top}" ${line}/>`;
}

// A stack of three logbooks and an open one, as the advisor's desk.
const books = (kit, p) => [['bookA', 3], ['bookB', -3], ['bookC', -9]].map(([key, y]) => kit.cube({ size: 10, height: 5, color: p[key], x: 23, y })).join('');
const openBook = p => `<polygon points="-11,8 2,3 2,15 -11,20" fill="${p.sheet}" ${inked(p, 1)}/><polygon points="2,3 15,8 15,20 2,15" fill="${p.sheetShade}" ${inked(p, 1)}/>`
  + `<path d="M-8 11l7 -2.7M-8 15l7 -2.7M5 8.5l7 2.7M5 12.5l7 2.7" stroke="${p.sheetLine}" stroke-width="1"/>`;

export default {
  palette: {
    dark: {
      ground: '#060a18', grid: 'rgba(98, 214, 232, 0.075)', gridMark: 'rgba(98, 214, 232, 0.3)', star: '#dfe8ff',
      shadow: 'rgba(98, 214, 232, 0.07)', line: '#62d6e8',
      hull: '#16224a', hullSide: '#0d1634', hullLit: '#22336a', hullFront: '#111c40', panel: '#12306a', window: '#bfeaf5', trim: '#b9a2ff',
      glass: '#62d6e8', leaf: '#5fb58d', padTop: '#0c1530', padMark: '#62d6e8', padLight: '#dff6fb',
      suit: '#e8efff', suitShade: '#aebbe0', suitB: '#b9a2ff', suitBShade: '#8c78d6', visor: '#0a1230', glint: '#bfeaf5', drone: '#c9d6f5', lens: '#62d6e8',
      bookA: '#d98a78', bookB: '#62a8d6', bookC: '#b9a2ff', sheet: '#f3f6ff', sheetShade: '#c6d2ee', sheetLine: '#7486b0',
      corridor: '#16224a', course: '#62d6e8', page: '#f3f6ff', pageEdge: '#62d6e8',
      post: '#62d6e8', crate: '#e8efff', blip: '#dff6fb', ruin: '#0a1022', ruinEdge: '#34446e', off: '#0f1730',
      plume: '#dff6fb', spark: '#ffc14d', moon: '#b9a2ff', mark: '#ff7a6b',
    },
    light: {
      ground: '#efe6d0', grid: 'rgba(42, 38, 32, 0.09)', gridMark: 'rgba(42, 38, 32, 0.4)', star: '#6b6150',
      shadow: 'rgba(42, 38, 32, 0.1)', line: '#2a2620',
      hull: '#f9f3e3', hullSide: '#cfc4a6', hullLit: '#fffaf0', hullFront: '#ddd3b8', panel: '#b9cfd2', window: '#1f5f7a', trim: '#6b3fa0',
      glass: '#8fbccb', leaf: '#4f8a66', padTop: '#f6eedb', padMark: '#2a2620', padLight: '#1f5f7a',
      suit: '#fffaf0', suitShade: '#d6cbb0', suitB: '#a9cbd6', suitBShade: '#7ba6b5', visor: '#1f5f7a', glint: '#eaf6fa', drone: '#e9e1cb', lens: '#bfeaf5',
      bookA: '#b8654f', bookB: '#1f5f7a', bookC: '#6b3fa0', sheet: '#fffaf0', sheetShade: '#e6dcc4', sheetLine: '#6b6150',
      corridor: '#e3d8be', course: '#2a2620', page: '#fffaf0', pageEdge: '#2a2620',
      post: '#2a2620', crate: '#fffaf0', blip: '#1f5f7a', ruin: '#e9dfc8', ruinEdge: '#a3977b', off: '#e9dfc8',
      plume: '#ffffff', spark: '#c77a1a', moon: '#6b3fa0', mark: '#b3261e',
    },
  },

  // By night the floor stands under the theme's own sky (theme.css's
  // --orbit-night-sky), the same stars as the chrome round it; by day on the
  // paper of its plotting grid.
  backdrop(kit) {
    return kit.mode === 'dark'
      ? 'var(--orbit-night-sky), '
        + 'radial-gradient(ellipse 70% 70% at 20% 0%, rgb(27 42 107 / .55), transparent 100%), #060a18'
      : null;
  },

  // The plotting grid, a register cross at one crossing in sixteen, and by
  // day a few inked stars (by night the sky behind has its own).
  ground(kit) {
    const p = kit.palette;
    const lines = [30, 90, 150, 210].map(at => `<path d="M${at} 0V240M0 ${at}H240" stroke="${p.grid}"/>`).join('');
    const stars = kit.mode === 'dark' ? [] : [[62, 48, 1.3], [188, 22, 1], [128, 118, 1.5], [20, 172, 1], [226, 196, 1.2], [112, 224, 0.9], [176, 126, 0.9]];
    return {
      tile: {
        width: 240, height: 240,
        svg: lines + `<path d="M84 90h12M90 84v12" stroke="${p.gridMark}"/>`
          + stars.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.star}" opacity=".7"/>`).join(''),
      },
    };
  },

  // The habitat wheel round the core, its hub's spokes across the open
  // middle, solar wings on a truss behind and a dish on top.
  hall(kit) {
    const p = kit.palette;
    const n = kit.n;
    const ribs = [-80, -60, -40, -20, 0, 20, 40, 60, 80].map(x => `M${x} ${n(45 * Math.sqrt(1 - (x / 94) ** 2))}v10`).join('');
    const wing = side => {
      const cells = [0, 1, 2, 3].map(i => `M${side * (70 + i * 9.5)} -55v22`).join('');
      return `<polygon points="${side * 68},-55 ${side * 108},-55 ${side * 108},-33 ${side * 68},-33" fill="${p.panel}" ${inked(p)}/>`
        + `<path d="${cells}M${side * 68} -44H${side * 108}" stroke="${p.line}" stroke-width=".8" opacity=".6"/>`;
    };
    const windows = [-13, -5, 3, 11].map((x, index) => `<rect class="ff-pulse" style="animation-delay: ${-index * 0.4}s" x="${x}" y="${n(-17 + Math.abs(x + 1) * 0.12)}" width="4.4" height="5.5" rx="1" fill="${p.window}"/>`).join('');
    return {
      svg: `<ellipse cy="20" rx="102" ry="46" fill="${p.shadow}"/>`
        + `<path d="M-68 -44H68" stroke="${p.line}" stroke-width="4.6"/><path d="M-68 -44H68" stroke="${p.hull}" stroke-width="2.2"/>`
        + wing(-1) + wing(1)
        + `<path d="M-94 0v10a94 45 0 0 0 188 0v-10Z" fill="${p.hullSide}" ${inked(p, 1.5)}/><path d="${ribs}" stroke="${p.line}" stroke-width=".8" opacity=".5"/>`
        + `<path d="M-58 0a58 27 0 0 1 116 0v10a58 27 0 0 0 -116 0Z" fill="${p.hullSide}"/>`
        + `<path fill-rule="evenodd" d="M-94 0a94 45 0 1 0 188 0a94 45 0 1 0 -188 0ZM-58 0a58 27 0 1 0 116 0a58 27 0 1 0 -116 0Z" fill="${p.hull}" ${inked(p, 1.5)}/>`
        + `<ellipse rx="76" ry="36" fill="none" stroke="${p.window}" stroke-width="2.2" stroke-dasharray="5 11" opacity=".75"/>`
        + `<path d="M-58 1H-20M58 1H20M0 10V27" stroke="${p.line}" stroke-width="6"/><path d="M-58 1H-20M58 1H20M0 10V27" stroke="${p.hull}" stroke-width="3.4"/>`
        + `<path d="M-22 -34V2a22 10.5 0 0 0 44 0V-34Z" fill="${p.hullFront}" ${inked(p, 1.5)}/>`
        + `<path d="M-22 -6a22 10.5 0 0 0 44 0" fill="none" stroke="${p.line}" stroke-width=".8" opacity=".55"/>${windows}`
        + `<ellipse cy="-34" rx="22" ry="10.5" fill="${p.hullLit}" ${inked(p, 1.5)}/>`
        + `<path d="M5 -35v-12" ${inked(p, 1.6)}/>`
        + `<ellipse cx="6" cy="-49" rx="10" ry="4.6" transform="rotate(-22 6 -49)" fill="${p.hull}" ${inked(p)}/>`
        + `<path d="M6.6 -50L10.6 -58" ${inked(p, 1)}/><circle class="ff-pulse" cx="10.8" cy="-58.6" r="1.7" fill="${p.trim}"/>`,
      creature: [-44, 22], creatureScale: 1.5, lamps: [[-78, 6], [78, 6]], label: 72, rim: { rx: 94, ry: 45 },
    };
  },

  // A docking pad with its landing marks and corner lights, and a module
  // berthed at the back of it.
  station(kit, kind, spot) {
    const p = kit.palette;
    const lights = [[-36, 0], [36, 0], [-18, 18], [18, 18]]
      .map(([x, y], index) => `<circle class="ff-pulse" style="animation-delay: ${-index * 0.4}s" cx="${x}" cy="${y}" r="1.9" fill="${p.padLight}"/>`).join('');
    return {
      svg: pad(kit, { top: p.padTop, left: p.hullFront, front: p.hull, right: p.hullSide, edge: p.line })
        + `<ellipse rx="21" ry="10.5" fill="none" stroke="${p.padMark}" stroke-dasharray="3 4" opacity=".5"/>${lights}`
        + `<g transform="translate(-14 -3)">${MODULES[moduleOf(kind, spot)](p)}</g>`,
      creature: [9, -1], lamp: [29, -1], job: [-12, 12], label: 44, rim: { rx: 36, ry: 18 },
    };
  },

  // Astronauts crew the workers' modules, in white or in the mission's
  // colour; a subagent's cubesat and probe are tended by a service drone.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'advisor') return ASTRONAUT(p, p.suitB, p.suitBShade);
    if (!spot) return ASTRONAUT(p, p.suit, p.suitShade);
    if (kind === 'subagent') return spot.index % 3 ? DRONE(p) : ASTRONAUT(p, p.suit, p.suitShade);
    return spot.index % 2 ? ASTRONAUT(p, p.suitB, p.suitBShade) : ASTRONAUT(p, p.suit, p.suitShade);
  },

  // A pad left in orbit: nothing berthed, its lights out, its outline broken.
  ruin(kit) {
    const p = kit.palette;
    return { svg: pad(kit, { top: p.ruin, left: p.ruin, front: p.ruin, right: p.ruin, edge: p.ruinEdge, dash: '4 4' }), lamp: [29, -1] };
  },

  // A wider pad of its own with the mission's logbooks on it.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: pad(kit, { rx: 46, ry: 23, side: 10, top: p.padTop, left: p.hullFront, front: p.hull, right: p.hullSide, edge: kit.color('ring'), edgeWidth: 2 })
        + `<ellipse rx="29" ry="14" fill="none" stroke="${p.padMark}" stroke-dasharray="3 4" opacity=".5"/>`
        + books(kit, p),
      front: openBook(p),
      creature: [-6, -8], creatureScale: 1.35, lamp: [-31, -2], page: [46, 6], label: 50, rim: { rx: 46, ry: 23 },
    };
  },

  // The main agent's work about the station: its rim, its dish (at 6,-49)
  // and its core (22 either side of the middle, its top at -34).
  work(kit, kind) {
    const p = kit.palette;
    const n = kit.n;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const time = (duration, delay) => `style="animation-duration: ${duration}s; animation-delay: ${delay}s"`;
    if (kind === 'run') {
      // Thrusters round the rim firing in turn, each a puff of cold gas.
      const jets = [[-95, 5, -1, 0, 0], [95, 5, 1, 0, -0.55], [36, 51, 0, 1, -0.3], [-64, 43, 0, 1, -0.8]];
      return jets.map(([x, y, dx, dy, delay]) => {
        const [ax, ay] = [-dy, dx];
        const nozzle = `<path d="M${n(-ax * 2.4)} ${n(-ay * 2.4)}L${n(dx * 3 - ax * 3.4)} ${n(dy * 3 - ay * 3.4)}L${n(dx * 3 + ax * 3.4)} ${n(dy * 3 + ay * 3.4)}L${n(ax * 2.4)} ${n(ay * 2.4)}Z" fill="${p.hullLit}" ${inked(p, 1)}/>`;
        const plume = `<path class="ff-flick" ${time(0.9, delay)} d="M${n(dx * 4 - ax * 3.6)} ${n(dy * 4 - ay * 3.6)}L${n(dx * 17)} ${n(dy * 17)}L${n(dx * 4 + ax * 3.6)} ${n(dy * 4 + ay * 3.6)}Z" fill="${p.plume}" ${inked(p, 0.8)}/>`;
        return at(x, y, nozzle + plume);
      }).join('');
    }
    if (kind === 'read') {
      // A signal coming in to the dish, ring after ring.
      const arc = r => {
        const point = degrees => [n(Math.cos(degrees * Math.PI / 180) * r), n(Math.sin(degrees * Math.PI / 180) * r)];
        const [[x1, y1], [x2, y2]] = [point(-62), point(8)];
        return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}`;
      };
      return at(10.8, -58.6, [[14, 0], [10, 0.3], [6, 0.6]].map(([r, delay]) => `<path class="ff-blink" ${time(1.2, delay)} d="${arc(r)}" fill="none" stroke="${p.line}" stroke-width="1.8" stroke-linecap="round"/>`).join(''))
        + `<circle class="ff-glow" cx="10.8" cy="-58.6" r="3.2" fill="${p.window}"/>`;
    }
    if (kind === 'edit') {
      // A robot arm on the ring, swinging about its mount to weld the
      // core's rim, sparks flying.
      const limb = d => `<path d="${d}" stroke="${p.line}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="${d}" stroke="${p.hullLit}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
      // An unpainted point to the right balances the arm's box, so it swings
      // about the mount.
      const arm = `<g class="ff-sway" ${time(1.4, 0)}>${limb('M50 -22L45 -46L28 -35')}`
        + `<circle cx="45" cy="-46" r="2.6" fill="${p.hull}" ${inked(p, 1)}/>`
        + `<path d="M28 -35l-3.4 2.4M28 -35l-1 3.8" ${inked(p, 1.4)}/><rect x="72" y="-23" width="1" height="1" fill="none"/></g>`;
      const sparks = [[25, -31, 0], [21, -35, -0.35], [27, -27, -0.7]].map(([x, y, delay]) => at(x, y,
        `<path class="ff-flick" ${time(0.8, delay)} d="M0 -4.6L1 -1L4.6 0L1 1L0 4.6L-1 1L-4.6 0L-1 -1Z" fill="${p.spark}"/>`)).join('');
      return `<ellipse cx="50" cy="-21" rx="5.6" ry="2.8" fill="${p.hullSide}" ${inked(p, 1.2)}/>` + arm + sparks;
    }
    // A little orbit plotted beside the dish: a world and two moons going
    // round it at their own speeds.
    const orbit = (r, speed, delay, size) => `<g class="ff-spin" ${time(speed, delay)}>`
      + `<circle r="${r}" fill="none" stroke="${p.line}" stroke-width=".9" stroke-dasharray="2 2.4" opacity=".8"/>`
      + `<circle r="${n(r + size)}" fill="none"/><circle cx="${r}" r="${size}" fill="${p.moon}" ${inked(p, 0.8)}/></g>`;
    return at(-36, -57, orbit(11.5, 9, -2, 2) + orbit(6.5, 5, 0, 1.5)
      + `<circle r="3.4" fill="${p.hullLit}" ${inked(p, 1)}/>`);
  },

  // A cargo pad of its own, where cubesats of finished work stand in rows.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: pad(kit, { rx: 49, ry: 11, side: 5, top: p.padTop, left: p.hullFront, front: p.hull, right: p.hullSide, edge: p.line })
        + `<path d="M-38 0H38M-30-6H30" stroke="${p.padMark}" stroke-dasharray="3 4" opacity=".45"/>`
        + `<path d="M-33 3L-22 8H-7M33 3L22 8H7M-17 13.5H17" stroke="${p.padMark}" stroke-width="1.4" fill="none"/>`
        + `<path d="M-5 5l5 2 5-2" fill="none" stroke="${p.trim}" stroke-width="2"/>`
        + [-48, 48].map(x => `<circle cx="${x}" r="1.9" fill="${p.padLight}"/>`).join(''),
      from: [0, -34], step: [11.5, 10],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    return `<path d="M0-8v-2" ${inked(p, 1)}/><circle cy="-10.3" r="1.05" fill="${p.trim}"/>`
      + `<path d="M-5.3-7H5.3v5H-5.3Z" fill="${p.panel}" ${inked(p, .8)}/><path d="M-5-4.5H5" stroke="${p.line}" stroke-width=".7"/>`
      + `<rect x="-3.1" y="-8.6" width="6.2" height="8.2" rx="1" fill="${failed ? p.mark : p.hull}" ${inked(p, .9)}/>`
      + (failed ? kit.failureMark({ y: -4.5, fill: null })
        : `<circle cy="-4.6" r="1.95" fill="${p.glass}"/><circle cx="-.45" cy="-5" r=".85" fill="${p.window}"/>`);
  },

  // A cargo canister.
  crate(kit) {
    const p = kit.palette;
    return `<path d="M-5.5 -9v8a5.5 2.8 0 0 0 11 0v-8Z" fill="${p.crate}" ${inked(p, 1)}/>`
      + `<path d="M-5.5 -5a5.5 2.8 0 0 0 11 0" fill="none" stroke="${p.line}" stroke-width=".8"/>`
      + `<ellipse cy="-9" rx="5.5" ry="2.8" fill="${p.crate}" ${inked(p, 1)}/>`;
  },

  // A signal: a ringed dot.
  blip(kit) {
    const p = kit.palette;
    return `<circle r="4.4" fill="none" stroke="${p.blip}" stroke-width="1" opacity=".6"/><circle r="2.2" fill="${p.blip}"/>`;
  },

  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.page}" stroke="${p.pageEdge}" stroke-width="1" stroke-linejoin="round"/>`;
  },

  // An approach course: a faint corridor, the plotted line and its waypoints.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.corridor, width: 9, opacity: 0.7 }, { color: p.course, width: 1.3, dash: '6 6', opacity: 0.8 }, { color: p.course, width: 3.8, dash: '.1 24' }];
  },
};
