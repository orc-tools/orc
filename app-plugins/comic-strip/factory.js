// Comic Strip's Factory floor (ui/yeet/factory.js): an inked print-shop
// rooftop. The main agent's orc runs The Daily Orc Print House, an Art Deco
// front with newsprint rolls at its door, every station is a hand-ruled comic
// panel with a piece of the print shop and one of the orc crew on it, and the
// paths are inked gutters with a dashed centre line. Finished jobs wait as
// tied bundles of papers. While the main agent works, the house shows it:
// sound-effect bursts as the presses run, a magnifier over the windows as it
// reads, a dip pen inking the masthead as it edits and a thought balloon as it
// thinks; rolls of newsprint stack up on a pallet panel beside it.
// app-plugins/README.md documents the parts.

const PANEL = [[-35, -15], [33, -18], [36, 15], [-33, 17]];

const inked = (p, width = 1.5) => ` stroke="${p.ink}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;

// A comic panel: four corners ruled a little off square, a block of colour
// under it for its side and a flat ink shadow thrown down and to the right.
function panel(kit, { sx = 1, sy = sx, side = 9, top = 'paper', wall = 'panelSide', rim = 'ink', rimWidth = 1.8, dash = null, shadow = true } = {}) {
  const p = kit.palette;
  const at = (dx, dy) => PANEL.map(([x, y]) => `${kit.n(x * sx + dx)},${kit.n(y * sy + dy)}`).join(' ');
  const line = ` stroke="${kit.color(rim)}" stroke-width="${rimWidth}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
  return (shadow ? `<polygon points="${at(5, side + 5)}" fill="${p.shadow}"/>` : '')
    + `<polygon points="${at(0, side)}" fill="${kit.color(wall)}"${line}/>`
    + `<polygon points="${at(0, 0)}" fill="${kit.color(top)}"${line}/>`;
}

// Halftone: dots shrinking away from one corner.
function halftone(kit, x, y, { step = 5, rows = 4, r = 1.7, color, flip = 1 } = {}) {
  let dots = '';
  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < rows - i; j += 1) {
      const size = r - (i + j) * (r / (rows + 1));
      dots += `<circle cx="${kit.n(x + i * step * flip)}" cy="${kit.n(y + j * step * 0.6)}" r="${kit.n(size)}" fill="${color}"/>`;
    }
  }
  return dots;
}

// A box seen from its corner with an ink line round it.
function block(kit, { size = 7, height = 6, color, x = 0, y = 0 }) {
  const p = kit.palette;
  const s = size;
  const h = height;
  const points = [[-s, 0], [0, s / 2], [s, 0], [s, -h], [0, -h - s / 2], [-s, -h]].map(([px, py]) => `${kit.n(px + x)},${kit.n(py + y)}`).join(' ');
  return `<polygon points="${points}" fill="${p.paper}"/>${kit.cube({ size, height, color, x, y })}`
    + `<polygon points="${points}" fill="none"${inked(p, 1.2)}/>`
    + `<path d="M${kit.n(x - s)} ${kit.n(y - h)}L${kit.n(x)} ${kit.n(y - h + s / 2)}L${kit.n(x + s)} ${kit.n(y - h)}M${kit.n(x)} ${kit.n(y - h + s / 2)}V${kit.n(y + s / 2)}" fill="none"${inked(p, 1)}/>`;
}

// One of the orc crew: `hat` is 'cap' (a newsboy's flat cap), 'shade' (an
// editor's eyeshade) or 'fold' (a pressman's folded paper hat).
function orc(p, hat, shirt) {
  const hats = {
    cap: `<path d="M-8.5 -11.5C-8.5 -18 8 -18.5 8.5 -11.5Z" fill="${p.cap}"${inked(p, 1.2)}/><path d="M-11.5 -11h13" fill="none"${inked(p, 2.2)}/>`,
    shade: `<path d="M-8.5 -11.5h17l2.5 3h-22Z" fill="${p.trim}"${inked(p, 1.2)}/>`,
    fold: `<path d="M-9 -11.5L0 -20L9 -11.5Z" fill="${p.paper}"${inked(p, 1.2)}/><path d="M-5 -13.5h10" fill="none"${inked(p, 0.9)}/>`,
  };
  return `<path d="M-8 9.5C-8 2 -5 -1.5 0 -1.5C5 -1.5 8 2 8 9.5Z" fill="${shirt}"${inked(p, 1.3)}/>`
    + `<path d="M-7 -9L-13.5 -12.5L-8 -4.5ZM7 -9L13.5 -12.5L8 -4.5Z" fill="${p.orc}"${inked(p, 1.2)}/>`
    + `<ellipse cy="-7" rx="8.2" ry="7" fill="${p.orc}"${inked(p, 1.3)}/>`
    + `<path d="M-4.6 -2.4l1.1 -3.4l1.3 3.4ZM2.2 -2.4l1.3 -3.4l1.1 3.4Z" fill="${p.tusk}"${inked(p, 0.7)}/>`
    + `<circle cx="-3.1" cy="-8" r="1.3" fill="${p.ink}"/><circle cx="3.1" cy="-8" r="1.3" fill="${p.ink}"/>`
    + hats[hat];
}

// What stands at the back of a station: three print-shop pieces for workers
// and three kiosks for subagents.
const PROPS = {
  // A rotary press: two rollers on a bed with the paper running out.
  press: p => `<rect x="-29" y="-14" width="20" height="11" rx="1.5" fill="${p.trim}"${inked(p)}/>`
    + `<circle cx="-23.5" cy="-17" r="5" fill="${p.steel}"${inked(p)}/><circle cx="-14.5" cy="-17" r="5" fill="${p.steel}"${inked(p)}/>`
    + `<circle cx="-23.5" cy="-17" r="1.2" fill="${p.ink}"/><circle cx="-14.5" cy="-17" r="1.2" fill="${p.ink}"/>`
    + `<path d="M-29 -5h20" fill="none"${inked(p, 1)}/>`,
  // The art studio's drawing board on its legs.
  board: p => `<path d="M-25 -8v7M-13 -9v7" fill="none"${inked(p)}/>`
    + `<polygon points="-29,-27 -11,-29 -9,-9 -27,-7" fill="${p.sheet}"${inked(p)}/>`
    + `<path d="M-25 -22l4 -2l3 4l4 -3M-24 -15h11M-24 -11.5h7" fill="none"${inked(p, 1)}/>`,
  // The dispatch loft: bundles tied and stacked.
  stack: (p, kit) => block(kit, { size: 7, height: 5, color: p.sheet, x: -24, y: -6 })
    + block(kit, { size: 7, height: 5, color: p.sheet, x: -13, y: -10 })
    + block(kit, { size: 7, height: 5, color: p.sheet, x: -19, y: -14 }),
  // A newsstand under its striped awning.
  stand: p => `<rect x="-28" y="-19" width="19" height="15" fill="${p.wall}"${inked(p)}/>`
    + `<rect x="-25" y="-14" width="13" height="6" fill="${p.ink}"/>`
    + `<path d="M-23 -11h3M-18 -11h4" stroke="${p.sheet}" stroke-width="1.6"/>`
    + `<polygon points="-31,-18 -6,-18 -9,-27 -28,-27" fill="${p.sheet}"${inked(p)}/>`
    + `<polygon points="-26.2,-18 -21.4,-18 -22.2,-27 -25.6,-27" fill="${p.trim}"/><polygon points="-16.4,-18 -11.4,-18 -13.2,-27 -17,-27" fill="${p.trim}"/>`
    + `<polygon points="-31,-18 -6,-18 -9,-27 -28,-27" fill="none"${inked(p)}/>`,
  // A letterpress bench with its case of type.
  bench: p => `<path d="M-27 -9v7M-11 -10v7" fill="none"${inked(p)}/>`
    + `<polygon points="-30,-13 -8,-14 -8,-9 -30,-8" fill="${p.wall}"${inked(p)}/>`
    + `<rect x="-27" y="-23" width="15" height="9" fill="${p.trim}"${inked(p)}/>`
    + `<path d="M-22 -23v9M-17 -23v9M-27 -18.5h15" fill="none"${inked(p, 0.9)}/>`,
  // The proof booth: a tall box with a lit window.
  booth: p => `<rect x="-27" y="-30" width="16" height="27" fill="${p.wall}"${inked(p)}/>`
    + `<rect x="-24" y="-25" width="10" height="10" fill="${p.glass}"${inked(p, 1)}/>`
    + `<path d="M-19 -25v10M-24 -20h10" fill="none"${inked(p, 0.8)}/>`
    + `<polygon points="-30,-30 -8,-30 -11,-35 -27,-35" fill="${p.trim}"${inked(p)}/>`,
};
const WORKER_PROPS = ['press', 'board', 'stack'];
const SUBAGENT_PROPS = ['stand', 'bench', 'booth'];

export default {
  // The crate and blips are drawn facing right and turn to face their way.
  mirror: true,
  palette: {
    light: {
      ground: '#eadfc6', dot: '#d3c4a1', seam: '#c9b993', shadow: 'rgba(25, 38, 50, 0.22)', ink: '#192632',
      paper: '#fffaf0', tint: '#dce9e3', panelSide: '#7fa3a4', hallSide: '#5b8589', sheet: '#fffdf6',
      wall: '#ecd3a0', wallShade: '#c9a970', roofTop: '#8c5f4a', trim: '#2f7c8f', steel: '#aab6ba', glass: '#bfe3e0', door: '#192632',
      orc: '#86b86b', tusk: '#fffdf6', cap: '#8c5f4a', apron: '#e9e1cf', vest: '#5d7f9a', coat: '#a9785a',
      gutter: '#fffaf0', lane: '#2f7c8f',
      post: '#192632', crate: '#f4ead2', blip: '#fffaf0', page: '#fffdf6', pageEdge: '#192632',
      ruin: '#ded3ba', ruinSide: '#cdc1a6', ruinEdge: '#978b74', off: '#d6cbb2',
      pow: '#f6c945', bang: '#d9483b', rollSide: '#e6dcc2',
    },
    dark: {
      ground: '#17232e', dot: '#22323f', seam: '#2b3d4b', shadow: 'rgba(4, 8, 12, 0.5)', ink: '#080e14',
      paper: '#3d5466', tint: '#2f4d5c', panelSide: '#25506a', hallSide: '#1f4459', sheet: '#f1e7cf',
      wall: '#c8ad7c', wallShade: '#9a8058', roofTop: '#7a5444', trim: '#3f9bb0', steel: '#8c9aa1', glass: '#a9e3e2', door: '#080e14',
      orc: '#86b86b', tusk: '#fffdf6', cap: '#a8705a', apron: '#e9e1cf', vest: '#7fa6c4', coat: '#c28f6c',
      gutter: '#46627a', lane: '#fff2d5',
      post: '#080e14', crate: '#f1e7cf', blip: '#fff2d5', page: '#f1e7cf', pageEdge: '#080e14',
      ruin: '#1d2c38', ruinSide: '#16222c', ruinEdge: '#4c606e', off: '#22323f',
      pow: '#f2c443', bang: '#e5574a', rollSide: '#c9bd9f',
    },
  },

  // Rooftop tiles: patches of halftone and a ruled seam here and there.
  ground(kit) {
    const p = kit.palette;
    const patches = [[40, 36, 1], [300, 150, -1], [150, 250, 1], [430, 300, 1]];
    const seams = [[190, 60], [60, 180], [390, 60], [270, 300], [470, 190]];
    return {
      tile: {
        width: 520, height: 360,
        svg: patches.map(([x, y, flip]) => halftone(kit, x, y, { step: 9, rows: 5, r: 3, color: p.dot, flip })).join('')
          + seams.map(([x, y]) => `<path d="M${x} ${y}h26M${x + 13} ${y - 6}v12" stroke="${p.seam}" stroke-width="1.5" stroke-linecap="round"/>`).join(''),
      },
    };
  },

  // The Daily Orc Print House: a stepped Art Deco front with a sunburst over
  // its door, on the biggest panel, with newsprint rolls waiting outside.
  hall(kit) {
    const p = kit.palette;
    const rays = [-60, -30, 0, 30, 60].map(angle => {
      const a = (angle - 90) * Math.PI / 180;
      return `M${kit.n(10 + Math.cos(a) * 5)} ${kit.n(-9 + Math.sin(a) * 5)}L${kit.n(10 + Math.cos(a) * 13)} ${kit.n(-9 + Math.sin(a) * 13)}`;
    }).join('');
    const windows = [-25, -13, 25, 37].map(x => `<rect x="${x}" y="-25" width="8" height="19" fill="${p.glass}"${inked(p, 1.1)}/>`
      + `<path d="M${x} -16h8" fill="none"${inked(p, 0.9)}/>`).join('');
    const roll = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.sheet}"${inked(p)}/>`
      + `<circle cx="${x}" cy="${y}" r="${kit.n(r * 0.55)}" fill="none"${inked(p, 0.9)}/><circle cx="${x}" cy="${y}" r="1.4" fill="${p.ink}"/>`;
    return {
      svg: panel(kit, { sx: 2.6, sy: 2.6, side: 12, top: 'paper', wall: 'hallSide', rimWidth: 2.2 })
        + halftone(kit, 78, -30, { step: 7, rows: 4, r: 2.4, color: p.tint, flip: -1 })
        + halftone(kit, -80, 22, { step: 7, rows: 4, r: 2.4, color: p.tint })
        // The house: its side and roof, then the front.
        + '<g transform="translate(4 3) scale(1.15)">'
        + `<polygon points="50,-31 58,-37 58,4 50,10" fill="${p.wallShade}"${inked(p)}/>`
        + `<polygon points="-30,-31 -22,-37 58,-37 50,-31" fill="${p.roofTop}"${inked(p)}/>`
        + `<rect x="-30" y="-31" width="80" height="41" fill="${p.wall}"${inked(p, 1.8)}/>`
        + `<polygon points="26,-48 31,-52 31,-37 26,-31" fill="${p.wallShade}"${inked(p)}/>`
        + `<rect x="-6" y="-48" width="32" height="17" fill="${p.wall}"${inked(p, 1.8)}/>`
        + `<rect x="2" y="-57" width="16" height="9" fill="${p.wall}"${inked(p, 1.8)}/>`
        // The masthead over the door, its words as bars.
        + `<rect x="-3" y="-45" width="26" height="10" fill="${p.door}"/>`
        + `<path d="M1 -42h18M4 -38h12" stroke="${p.sheet}" stroke-width="1.8" stroke-linecap="round"/>`
        + windows
        + `<path d="M-30 -2h80" fill="none"${inked(p, 1)}/>`
        + `<path d="M-3 10V-9a13 13 0 0 1 26 0V10Z" fill="${p.trim}"${inked(p)}/>`
        + `<path d="${rays}" fill="none" stroke="${p.sheet}" stroke-width="1.3" stroke-linecap="round"/>`
        + `<rect x="5" y="-4" width="10" height="14" fill="${p.door}"/></g>`
        + roll(80, 14, 8) + roll(66, 25, 6),
      creature: [-56, 14], creatureScale: 1.5, lamps: [[-84, -4], [80, -22]], label: 72, rim: { rx: 92, ry: 44 },
    };
  },

  // A panel with a piece of the print shop at its back: workers get the
  // press, the drawing board or the dispatch stack, subagents a kiosk.
  station(kit, kind, spot) {
    const p = kit.palette;
    const worker = kind === 'worker';
    const prop = (worker ? WORKER_PROPS : SUBAGENT_PROPS)[(spot?.index || 0) % 3];
    return {
      svg: panel(kit, { top: worker ? 'paper' : 'tint' })
        + halftone(kit, 28, -11, { step: 4.5, rows: 4, r: 1.6, color: worker ? p.tint : p.paper, flip: -1 })
        + PROPS[prop](p, kit),
      creature: [5, -6], lamp: [27, -3], job: [-20, 9], label: 46, rim: { rx: 36, ry: 18 },
    };
  },

  // The crew: caps for workers, eyeshades at the kiosks, and a pressman's
  // paper hat on every third. The main agent wears the paper hat and the
  // advisor the eyeshade.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'main') return orc(p, 'fold', p.apron);
    if (kind === 'advisor') return orc(p, 'shade', p.coat);
    if (spot && spot.index % 3 === 2) return orc(p, 'fold', p.apron);
    return kind === 'worker' ? orc(p, 'cap', p.vest) : orc(p, 'shade', p.coat);
  },

  // A blank panel, its line gone to dashes.
  ruin(kit) {
    return { svg: panel(kit, { top: 'ruin', wall: 'ruinSide', rim: 'ruinEdge', rimWidth: 1.5, dash: '5 4', shadow: false }) };
  },

  // A reading panel of its own, with a stack of books and an open one.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: panel(kit, { sx: 1.22, sy: 1.26, side: 10, top: 'paper', rim: 'ring', rimWidth: 2.2 })
        + halftone(kit, -38, -13, { step: 5, rows: 4, r: 1.8, color: p.tint })
        + block(kit, { size: 10, height: 5, color: '#c2553f', x: 24, y: 3 })
        + block(kit, { size: 10, height: 5, color: '#3f7fa8', x: 24, y: -3 })
        + block(kit, { size: 10, height: 5, color: '#d9b24a', x: 24, y: -9 }),
      front: `<polygon points="-11,8 2,3 2,15 -11,20" fill="${p.sheet}"${inked(p, 1.2)}/><polygon points="2,3 15,8 15,20 2,15" fill="${p.sheet}"${inked(p, 1.2)}/>`
        + `<path d="M-8 11l7 -2.7M-8 15l7 -2.7M5 8.5l7 2.7M5 12.5l7 2.7" stroke="${p.ink}" stroke-width=".9" stroke-opacity=".55"/>`,
      creature: [-6, -8], creatureScale: 1.35, lamp: [-32, -2], page: [46, 6], label: 52, rim: { rx: 43, ry: 22 },
    };
  },

  // The main agent's work at the Print House. Most of it is drawn in the
  // house's own frame (its front spans -30..50, the masthead -3..23 at
  // -45..-35, the lower roofs sit at -31).
  work(kit, kind) {
    const p = kit.palette;
    const n = kit.n;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const style = (delay, duration) => `style="animation-delay: ${delay}s${duration ? `; animation-duration: ${duration}s` : ''}"`;
    const house = markup => `<g transform="translate(4 3) scale(1.15)">${markup}</g>`;
    if (kind === 'run') {
      // The presses thunder: sound-effect bursts pop off both roofs and the
      // walls shake.
      const burst = (r, colour, bars) => {
        const points = Array.from({ length: 18 }, (_, index) => {
          const a = (index / 18) * Math.PI * 2;
          const radius = index % 2 ? r * 0.58 : r * (index % 4 ? 0.9 : 1.05);
          return `${n(Math.cos(a) * radius)},${n(Math.sin(a) * radius * 0.82)}`;
        }).join(' ');
        return `<polygon points="${points}" fill="${colour}"${inked(p, 1.3)}/>`
          + `<path d="${bars}" fill="none"${inked(p, 1.8)}/>`;
      };
      const shake = (x, y, delay) => at(x, y, `<path class="ff-blink" d="M0 0q3 4 0 8M3 -3q3 7 0 14" fill="none"${inked(p, 1.4)} ${style(delay, 0.5)}/>`);
      // The big burst rattles on the right-hand roof, a smaller one pops on
      // the left, and the wall beside them shakes.
      return house(at(43, -47, `<g class="ff-sway" ${style(0, 0.35)}>${burst(11, p.pow, 'M-5 -1.5h7M-3.5 2.5h7')}</g>`)
        + at(-17, -42, `<g class="ff-flick" ${style(-0.3, 1.4)}>${burst(8.5, p.bang, 'M-4 -1h7M-4 3h4')}</g>`)
        + shake(63, -26, 0) + shake(63, -12, -0.25));
    }
    if (kind === 'read') {
      // A magnifier rocking along the front windows.
      const glass = `<path d="M5 5L11 13" fill="none"${inked(p, 4.6)}/><path d="M5 5L11 13" stroke="${p.trim}" stroke-width="2.4" stroke-linecap="round"/>`
        + `<circle r="7.5" fill="${p.glass}" fill-opacity=".6"${inked(p, 1.8)}/>`
        + `<circle r="7.5" fill="none" stroke="${p.sheet}" stroke-width="1.4" stroke-dasharray="0 4 9 100"/>`
        + `<path d="M-4.5 -2a5 5 0 0 1 3.5 -3.6" stroke="${p.sheet}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
      return house(at(-15, -22, `<g class="ff-drift" ${style(0, 2.8)}><g class="ff-sway" ${style(-0.5, 2.2)}>${glass}</g></g>`));
    }
    if (kind === 'edit') {
      // A dip pen inking the masthead, flicking blots.
      const pen = `<path d="M0 0L-2.6 -6.4L1.4 -7.6Z" fill="${p.steel}"${inked(p, 1)}/><path d="M-.6 -5.8L0 -1.5" stroke="${p.ink}" stroke-width=".8"/>`
        + `<path d="M-2.4 -7L5.6 -25L9.4 -23.4L1.2 -7.8Z" fill="${p.trim}"${inked(p, 1.2)}/>`
        + `<path d="M-2.6 -6.4L1.4 -7.6L1.9 -9.6L-1.7 -8.6Z" fill="${p.ink}"/>`;
      const blot = (x, y, r, delay) => at(x, y, `<g class="ff-flick" ${style(delay, 1.3)}><circle r="${r}" fill="${p.ink}"/><circle cx="${n(r * 1.3)}" cy="${n(-r * 0.6)}" r="${n(r * 0.4)}" fill="${p.ink}"/></g>`);
      return house(`<g transform="translate(21 -37) rotate(30) scale(1.1)"><g class="ff-sway" ${style(0, 1)}>${pen}</g></g>`
        + blot(31, -28, 1.9, 0) + blot(14, -28, 1.5, -0.45) + blot(41, -27, 1.3, -0.9)
        + `<circle class="ff-glow" cx="-22" cy="-28" r="1.6" fill="${p.ink}"/><circle class="ff-glow" cx="-19.6" cy="-29" r=".7" fill="${p.ink}"/>`);
    }
    // Thinking: a thought balloon over the orc, its dots coming in turn.
    const puffs = [[-73, -42, 7], [-64, -47, 8.5], [-54, -43, 7], [-59, -36, 6.5], [-70, -35, 6.5]];
    const balloon = puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.sheet}"${inked(p, 3.2)}/>`).join('')
      + puffs.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.sheet}"/>`).join('');
    const dots = [-70, -64, -58].map((x, index) => at(x, -41, `<circle class="ff-blink" r="1.6" fill="${p.ink}" ${style(n(-0.4 * (2 - index)), 1.2)}/>`)).join('');
    const trail = [[-52, -25, 2.8, 0], [-50, -18, 1.8, -0.5]]
      .map(([x, y, r, delay]) => at(x, y, `<circle class="ff-pulse" r="${r}" fill="${p.sheet}"${inked(p, 1.2)} ${style(delay)}/>`)).join('');
    return trail + balloon + dots;
  },

  // A pallet panel beside the house, where rolls of fresh newsprint stack.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: panel(kit, { sx: 1.36, sy: .62, side: 5, top: 'paper', shadow: false })
        + `<path d="M-39 3H-13M15 4H38" ${inked(p, 1.3)}/><path d="M-28 6H29" stroke="${p.panelSide}" stroke-width="2.4" stroke-dasharray=".3 4"/>`
        + `<path d="M-10 6l3-4 4 1 3-2 3 2 6-1-2 5-8-1-5 2Z" fill="${p.pow}" ${inked(p, 1)}/>`,
      from: [24, -46], step: [11.3, 9.2],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    return `<path d="M-2-8.3L.6-10C5-11 7-4 3.9-2L.2-.7Z" fill="${p.rollSide}" ${inked(p, 1)}/>`
      + `<circle cx="-1" cy="-4.4" r="4.25" fill="${p.sheet}" ${inked(p, 1.1)}/>`
      + (failed ? kit.failureMark({ x: -1, y: -4.4, fill: 'bang' })
        : `<path d="M1.5-4.5a2.5 2.5 0 1 0-2.4 2.6q2-.4 1.1-2.5l-1.5.1" fill="none" ${inked(p, 1.1)}/>`);
  },

  // A bundle of papers tied with string.
  crate(kit) {
    const p = kit.palette;
    return block(kit, { size: 6, height: 5, color: p.crate })
      + `<path d="M-3 -6.5L3 -3.5M3 -6.5L-3 -3.5" stroke="${p.trim}" stroke-width="1.2" stroke-linecap="round"/>`;
  },

  // Instructions go out as paper darts; results come back as an ink blot.
  blip(kit, direction) {
    const p = kit.palette;
    if (direction === 'down') return `<polygon points="-4.5,-3 5,0 -4.5,3 -2,0" fill="${p.blip}"${inked(p, 1)}/>`;
    return `<circle r="2.8" fill="${p.trim}"${inked(p, 1)}/>`;
  },

  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.page}"${inked(p, 1)}/>`;
  },

  // Gutters between panels: an ink line either side and a dashed centre.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.ink, width: 9.5 }, { color: p.gutter, width: 6.5 }, { color: p.lane, width: 1.4, dash: '4 7' }];
  },
};
