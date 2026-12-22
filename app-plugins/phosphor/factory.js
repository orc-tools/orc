// The mainframe. Each station is a component wired to the CPU, and
// finished jobs return along the traces on floppy disks.

const pen = (p, width = 1.3, key = 'ink') => `stroke="${p[key]}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"`;

// The floor supplies the working and still states. Moving the hands out
// of phase makes a keystroke legible even in a small station.
function hacker(p, braided) {
  const hands = [-1, 1].map(side =>
    `<g class="ff-bob" style="animation-duration:.65s;animation-delay:${side * .16}s">`
    + `<path d="M${side * 6} 5v5" ${pen(p, 4.5, 'lid')}/>`
    + `<ellipse cx="${side * 6}" cy="10" rx="3" ry="2" fill="${p.face}" ${pen(p, 1, 'ink')}/></g>`).join('');
  return `<path d="M-9 11Q-9 0 0 0T9 11Z" fill="${p.lid}" ${pen(p)}/>`
    + `<path d="M-2 3.5v4M2 3.5v4" ${pen(p, 1, 'hot')}/>`
    + `<g class="ff-sway" style="animation-duration:4.8s">`
    + `<path d="M-7 -5L-13 -9Q-12 -3 -7 -2M7 -5L13 -9Q12 -3 7 -2" fill="${p.face}" ${pen(p, 1)}/>`
    + `<circle cy="-6" r="8.7" fill="${p.lid}" ${pen(p)}/>`
    + `<ellipse cy="-5" rx="7.3" ry="6.9" fill="${p.face}"/>`
    + (braided ? `<path d="M6 -9Q0 -18 -7 -8L2 -12ZM-7 -6L-9 0L-8 5" ${pen(p, 3, 'body')}/><circle cx="-8" cy="5" r="1.5" fill="${p.amber}"/>` : '')
    + `<rect x="-7" y="-8.5" width="14" height="5" rx="2" fill="${p.screen}"/>`
    + `<path class="ff-pulse" d="M-3 -6.7v1.5M3 -6.7v1.5" ${pen(p, 1.7, 'shades')}/>`
    + `<path d="M-4 -1l1 -2 1 2M2 -1l1 -2 1 2" fill="${p.hot}"/></g>${hands}`;
}

function bug(p) {
  const legs = [-1, 1].map(side =>
    `<path class="ff-sway" style="animation-duration:.74s;animation-delay:${side * .185}s" `
    + `d="M${side * 6} -1l${side * 5} -3M${side * 7} 3h${side * 5}M${side * 6} 6l${side * 5} 3" ${pen(p, 1.4)}/>`).join('');
  return legs + `<ellipse cy="2" rx="7.6" ry="7.4" fill="${p.lid}" ${pen(p)}/><path d="M0 -2v11" ${pen(p, 1, 'dim')}/>`
    + `<g class="ff-sway"><path d="M-2 -8q-1 -5 -6 -5M2 -8q1 -5 6 -5" fill="none" ${pen(p)}/>`
    + `<circle cy="-6" r="4.5" fill="${p.screen}" ${pen(p)}/><path d="M-2 -6v1M2 -6v1" ${pen(p, 1.8, 'shades')}/></g>`;
}

function terminal(p) {
  const boots = [-1, 1].map(side =>
    `<path class="ff-bob" style="animation-duration:.92s;animation-delay:${side * .23}s" `
    + `d="M${side * 4} 3v6h${side * 3}" fill="none" ${pen(p, 2)}/>`).join('');
  return boots + `<g class="ff-sway" style="animation-duration:3.4s">`
    + `<rect x="-10" y="-12" width="20" height="17" rx="3" fill="${p.lid}" ${pen(p)}/>`
    + `<rect x="-7" y="-9" width="14" height="10" rx="1.5" fill="${p.screen}"/>`
    + `<path d="M-4.5 -6.5l2.6 2.4l-2.6 2.4" fill="none" ${pen(p, 1.3, 'shades')}/>`
    + `<path class="ff-pulse" d="M0.5 -1.6h4.2" ${pen(p, 1.4, 'shades')}/><circle cx="6" cy="3" r="1" fill="${p.amber}"/></g>`;
}

// The parts, each drawn about the middle of its foot.
const PARTS = {
  // A chip in its package: a lid, a face and four legs.
  chip: p => `<path d="M-8 -4v4.5M-3 -4v4.5M3 -4v4.5M8 -4v4.5" ${pen(p, 1.4)}/>`
    + `<rect x="-12" y="-23" width="24" height="7" fill="${p.lid}" ${pen(p)}/><rect x="-12" y="-16" width="24" height="12" fill="${p.body}" ${pen(p)}/>`
    + `<circle cx="-8" cy="-19.5" r="1.3" fill="${p.ink}"/><path d="M-8 -12h16M-8 -8h10" ${pen(p, 1, 'dim')}/>`,
  // A coil: a ring wound with wire.
  coil: p => `<path d="M-7 -3v3.5M7 -3v3.5" ${pen(p, 1.4)}/>`
    + `<circle cy="-14" r="11" fill="${p.body}" ${pen(p)}/><circle cy="-14" r="4" fill="${p.lid}" ${pen(p)}/>`
    + `<path d="M0 -25v7M0 -10v7M-11 -14h7M4 -14h7M-7.8 -21.8l5 5M2.8 -11.2l5 5M7.8 -21.8l-5 5M-2.8 -11.2l-5 5" ${pen(p, 1, 'dim')}/>`,
  // A memory board stood in its slot.
  memory: p => `<rect x="-13" y="-4" width="26" height="4.5" rx="1" fill="${p.lid}" ${pen(p)}/>`
    + `<rect x="-11.5" y="-26" width="23" height="22" rx="1" fill="${p.body}" ${pen(p)}/>`
    + `<rect x="-8.5" y="-23" width="7" height="6" fill="${p.lid}" ${pen(p, 1)}/><rect x="1.5" y="-23" width="7" height="6" fill="${p.lid}" ${pen(p, 1)}/>`
    + `<path d="M-8.5 -13h17M-8.5 -9.5h17" ${pen(p, 1, 'dim')}/>`,
  // A capacitor: a can with its stripe.
  capacitor: p => `<path d="M-3.5 -3v3.5M3.5 -3v3.5" ${pen(p, 1.4)}/>`
    + `<path d="M-7.5 -22V-5a7.5 3 0 0 0 15 0V-22Z" fill="${p.body}" ${pen(p)}/>`
    + `<path d="M-7.5 -22V-5a7.5 3 0 0 0 4 2.6V-19.6Z" fill="${p.dim}"/>`
    + `<ellipse cy="-22" rx="7.5" ry="3" fill="${p.lid}" ${pen(p)}/><path d="M-2.5 -22h5M0 -23.2v2.4" ${pen(p, 0.9)}/>`,
  // A resistor on its two leads.
  resistor: p => `<path d="M-9 -12h-4.5V0.5M9 -12h4.5V0.5" fill="none" ${pen(p, 1.4)}/>`
    + `<rect x="-9.5" y="-16.5" width="19" height="9" rx="4" fill="${p.body}" ${pen(p)}/>`
    + `<path d="M-4.5 -16.5v9M-0.5 -16.5v9M4.5 -16.5v9" ${pen(p, 1.3, 'dim')}/>`,
  // A transistor: a half-round can on three legs.
  transistor: p => `<path d="M-5 -5v5.5M0 -5v5.5M5 -5v5.5" ${pen(p, 1.4)}/>`
    + `<path d="M-8 -5V-15A8 8 0 0 1 8 -15V-5Z" fill="${p.body}" ${pen(p)}/>`
    + `<path d="M-8 -14h16" ${pen(p, 1, 'dim')}/><path d="M-3.5 -9.5h7" ${pen(p, 1, 'dim')}/>`,
};
const WORKER_PARTS = ['chip', 'coil', 'memory'];
const SUBAGENT_PARTS = ['capacitor', 'resistor', 'transistor'];
const partOf = (kind, spot) => (kind === 'worker' ? WORKER_PARTS : SUBAGENT_PARTS)[(spot?.index || 0) % 3];

// A footprint: a square land seen from the front, `rx` by `ry` with a side
// `side` deep, a pin out each side for every entry of `pins`.
function land(kit, { rx = 34, ry = 17, side = 8, top, wall, edge, width = 1.5, dash = null, pins = [] }) {
  const p = kit.palette;
  const n = kit.n;
  const line = `stroke="${edge}" stroke-width="${width}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}`;
  const legs = pins.map(y => `M${n(-rx - 5)} ${y}h5M${rx} ${y}h5`).join('');
  return `<rect x="${n(-rx - 2)}" y="${n(-ry + side + 5)}" width="${n(rx * 2 + 4)}" height="${n(ry * 2 + 1)}" rx="5" fill="${p.shadow}"/>`
    + (legs ? `<path d="${legs}" stroke="${edge}" stroke-width="2"/>` : '')
    + `<rect x="${n(-rx)}" y="${n(-ry + side)}" width="${n(rx * 2)}" height="${n(ry * 2)}" rx="3.5" fill="${wall}" ${line}/>`
    + `<rect x="${n(-rx)}" y="${n(-ry)}" width="${n(rx * 2)}" height="${n(ry * 2)}" rx="3.5" fill="${top}" ${line}/>`;
}

// The manuals: three binders laid flat, and one open.
const binders = p => [['bookA', 3], ['bookB', -3.5], ['bookC', -10]].map(([key, y]) => `<rect x="12" y="${y - 5}" width="22" height="5" fill="${p.lid}" ${pen(p, 1.1, key)}/>`
  + `<rect x="12" y="${y}" width="22" height="5.5" fill="${p.body}" ${pen(p, 1.1, key)}/><path d="M16 ${y + 2.8}h7" ${pen(p, 1, key)}/>`).join('');
const openBook = p => `<polygon points="-11,8 2,3 2,15 -11,20" fill="${p.sheet}" ${pen(p, 1.1)}/><polygon points="2,3 15,8 15,20 2,15" fill="${p.sheet}" ${pen(p, 1.1)}/>`
  + `<path d="M-8 11l7 -2.7M-8 15l7 -2.7M5 8.5l7 2.7M5 12.5l7 2.7" ${pen(p, 1, 'trace')}/>`;

export default {
  palette: {
    dark: {
      ground: '#060d08', band: '#071309', groundTrace: '#0b2a14', shadow: 'rgba(57, 255, 106, 0.05)',
      ink: '#54f37b', dim: '#35834c', trace: '#145226', traceEdge: '#061a0c', hot: '#d2ffdc', amber: '#ffb03a',
      board: '#04140a', boardWall: '#030c06', body: '#030c06', lid: '#0b2613', face: '#73c38b', shades: '#d2ffdc', screen: '#03100a',
      bookA: '#54f37b', bookB: '#4fd8ff', bookC: '#d59bff', sheet: '#061a0c',
      page: '#061a0c', pageEdge: '#54f37b', post: '#54f37b', crate: '#030c06', blip: '#ffb03a',
      ruin: '#020904', ruinEdge: '#1d4a2a', off: '#061a0c',
      mark: '#ff6b5e', markFill: '#3a0d0a',
    },
    light: {
      ground: '#f4f2e4', band: '#edf0dc', groundTrace: '#c5d8bc', shadow: 'rgba(15, 91, 46, 0.1)',
      ink: '#0f5b2e', dim: '#7aa682', trace: '#9cc3a0', traceEdge: '#dfe9d0', hot: '#063a1b', amber: '#a35c00',
      board: '#f8f6e8', boardWall: '#dbe6cc', body: '#fbfaf0', lid: '#dbe6cc', face: '#76be91', shades: '#caffde', screen: '#102a18',
      bookA: '#0f5b2e', bookB: '#00659e', bookC: '#7a3fb0', sheet: '#fbfaf0',
      page: '#fbfaf0', pageEdge: '#0f5b2e', post: '#0f5b2e', crate: '#fbfaf0', blip: '#a35c00',
      ruin: '#eeecd9', ruinEdge: '#9cb89f', off: '#e3ecd3',
      mark: '#b3261e', markFill: '#f6d6d0',
    },
  },

  // The board: bands of greenbar, and now and then a trace between two vias.
  ground(kit) {
    const p = kit.palette;
    const bands = Array.from({ length: 8 }, (_, row) => `<rect y="${row * 48}" width="480" height="24" fill="${p.band}"/>`).join('');
    const traces = ['M40 60H120l30 30H230', 'M300 204V150l42 -42H420', 'M90 300H200l24 -24', 'M380 348v-50l-30 -30'];
    const vias = [[40, 60], [230, 90], [300, 204], [420, 108], [90, 300], [224, 276], [380, 348], [350, 268], [150, 180], [450, 250]];
    return {
      tile: {
        width: 480, height: 384,
        svg: bands + `<path d="${traces.join('')}" fill="none" stroke="${p.groundTrace}" stroke-width="1.6" stroke-linejoin="round"/>`
          + vias.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="${p.ground}" stroke="${p.groundTrace}" stroke-width="1.6"/>`).join(''),
      },
    };
  },

  // The CPU's socket with the monolith stood on it, its die lit, its bus
  // out either side; the keyboard floats before whoever types at it.
  hall(kit) {
    const p = kit.palette;
    const pins = [-30, -18, -6, 6, 18, 30];
    const readout = [[-9, 22], [-4, 32], [1, 15]]
      .map(([y, length], index) => `<path class="ff-pulse" style="animation-delay: ${-index * 0.5}s" d="M-17 ${y}h${length}" ${pen(p, 1.6)}/>`).join('');
    return {
      svg: land(kit, { rx: 92, ry: 44, side: 12, top: p.board, wall: p.boardWall, edge: p.ink, pins })
        + `<rect x="-85" y="-37" width="170" height="74" rx="2" fill="none" ${pen(p, 1, 'dim')}/>`
        + `<path d="M26 -8H52l12 12H85M26 -2H49l12 12H85M26 4H46l12 12H85M-26 -8H-52l-12 -12H-85M-26 -14H-49l-12 -12H-85" fill="none" ${pen(p, 1.2, 'dim')}/>`
        + `<path d="M-84 44v12M-56 44v12M-28 44v12M0 44v12M28 44v12M56 44v12M84 44v12" ${pen(p, 1, 'dim')}/>`
        + `<g transform="translate(0 6)"><rect x="-26" y="-64" width="52" height="11" fill="${p.lid}" ${pen(p, 1.6)}/>`
        + `<rect x="-26" y="-53" width="52" height="58" fill="${p.body}" ${pen(p, 1.6)}/>`
        + `<rect x="-20" y="-48" width="40" height="34" fill="none" ${pen(p, 1, 'dim')}/>`
        + `<path d="M-12 -39h-5M-12 -31h-5M-12 -23h-5M12 -39h5M12 -31h5M12 -23h5M-6 -41v-4M0 -41v-4M6 -41v-4M-6 -21v4M0 -21v4M6 -21v4" ${pen(p, 1, 'dim')}/>`
        + `<rect x="-11" y="-41" width="22" height="20" fill="${p.lid}" ${pen(p)}/>`
        + `<rect class="ff-glow" x="-5.5" y="-36" width="11" height="10" fill="${p.hot}"/>${readout}</g>`,
      front: `<polygon points="-72,33 -40,33 -37,40 -75,40" fill="${p.body}" ${pen(p, 1.2)}/><path d="M-70 35.4h28M-71.5 37.8h31" stroke="${p.ink}" stroke-width="1.2" stroke-dasharray="2 2"/>`,
      creature: [-56, 15], creatureScale: 1.72, lamps: [[-84, -8], [84, -8]], label: 72, rim: { rx: 92, ry: 44 },
    };
  },

  // A footprint with its pins and its silkscreen, the part soldered at the
  // back of it.
  station(kit, kind, spot) {
    const p = kit.palette;
    return {
      svg: land(kit, { top: p.board, wall: p.boardWall, edge: p.ink, pins: [-8, 0, 8] })
        + `<rect x="-29" y="-12.5" width="58" height="25" rx="1.5" fill="none" ${pen(p, 1, 'dim')}/>`
        + `<path d="M-29 -7.5l5 -5" ${pen(p, 1, 'dim')}/>`
        + `<g transform="translate(14 -3)">${PARTS[partOf(kind, spot)](p)}</g>`,
      creature: [-9, -1], lamp: [-28, -2], job: [13, 11], label: 44, rim: { rx: 34, ry: 17 },
    };
  },

  // Hackers work the big parts with a terminal now and then; a subagent's
  // part is kept by a bug or a terminal.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'advisor') return terminal(p);
    if (!spot) return hacker(p, false);
    if (kind === 'subagent') return spot.index % 2 ? terminal(p) : bug(p);
    return spot.index % 3 === 2 ? terminal(p) : hacker(p, spot.index % 3 === 1);
  },

  // A footprint with nothing soldered on it, its outline broken.
  ruin(kit) {
    const p = kit.palette;
    return {
      svg: land(kit, { top: p.ruin, wall: p.ruin, edge: p.ruinEdge, dash: '4 4' })
        + `<rect x="-29" y="-12.5" width="58" height="25" rx="1.5" fill="none" stroke="${p.ruinEdge}" stroke-dasharray="1.5 4" opacity=".7"/>`,
      lamp: [-28, -2],
    };
  },

  // A wider footprint of its own with the manuals on it.
  advisor(kit) {
    const p = kit.palette;
    return {
      svg: land(kit, { rx: 44, ry: 22, side: 10, top: p.board, wall: p.boardWall, edge: kit.color('ring'), width: 2, pins: [-10, 0, 10] })
        + `<rect x="-38" y="-16.5" width="76" height="33" rx="1.5" fill="none" ${pen(p, 1, 'dim')}/>`
        + binders(p),
      front: openBook(p),
      creature: [-6, -8], creatureScale: 1.35, lamp: [-33, -2], page: [46, 6], label: 50, rim: { rx: 44, ry: 22 },
    };
  },

  // The main agent's work at the monolith, whose face spans x -20 to 20 and
  // y -42 to -8 under its lid (y -58 to -47).
  work(kit, kind) {
    const p = kit.palette;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const time = (duration, delay) => `style="animation-duration: ${duration}s; animation-delay: ${delay}s"`;
    if (kind === 'run') {
      // A cooling fan spun up on the board beside the socket, the die
      // flickering under load.
      const blades = [0, 90, 180, 270].map(angle => {
        const r = angle * Math.PI / 180;
        const point = (radius, turn) => `${kit.n(Math.cos(r + turn) * radius)} ${kit.n(Math.sin(r + turn) * radius)}`;
        return `M${point(2.6, 0)}Q${point(7, 0.5)} ${point(7.6, 1.1)}L${point(2.6, 0.9)}Z`;
      }).join('');
      const fan = `<rect x="-10" y="-10" width="20" height="20" rx="2" fill="${p.body}" ${pen(p, 1.4)}/>`
        + `<circle r="8.4" fill="none" ${pen(p, 1, 'dim')}/>`
        + [[-7.6, -7.6], [7.6, -7.6], [-7.6, 7.6], [7.6, 7.6]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="${p.dim}"/>`).join('')
        + `<g class="ff-spin" ${time(0.6, 0)}><path d="${blades}" fill="${p.lid}" ${pen(p, 1.1)}/><circle r="2.6" fill="${p.body}" ${pen(p, 1.1)}/></g>`;
      return at(54, 24, fan) + `<rect class="ff-pulse" ${time(1.2, 0)} x="-5.5" y="-30" width="11" height="10" fill="${p.hot}"/>`;
    }
    if (kind === 'read') {
      // Scan lines sweeping up the monolith's face.
      return [0, -0.8, -1.6].map(delay => at(0, -10,
        `<rect class="ff-rise" ${time(2.4, delay)} x="-19" y="-0.8" width="38" height="1.6" fill="${p.hot}"/>`)).join('')
        + at(0, -24, `<rect class="ff-rise" ${time(2.4, -1.2)} x="-19" y="-0.6" width="38" height="1.2" fill="${p.ink}" opacity=".7"/>`);
    }
    if (kind === 'edit') {
      // A soldering iron rocking on a joint on the board, a wisp of flux
      // smoke off it and a spark at the tip. An unpainted point to the
      // left balances the iron's box, so it rocks on its tip.
      const iron = `<g class="ff-sway" ${time(1.3, 0)}><path d="M40 26L45 21" ${pen(p, 1.6)}/>`
        + `<path d="M45 21L54 12" stroke="${p.ink}" stroke-width="5" stroke-linecap="round"/><path d="M45 21L54 12" stroke="${p.body}" stroke-width="2.6" stroke-linecap="round"/>`
        + `<path d="M55 11L64 2" stroke="${p.ink}" stroke-width="6.4" stroke-linecap="round"/><path d="M55 11L64 2" stroke="${p.lid}" stroke-width="4" stroke-linecap="round"/>`
        + `<rect x="16" y="2" width="1" height="1" fill="none"/></g>`;
      return `<ellipse class="ff-glow" cx="40" cy="27" rx="3.2" ry="1.6" fill="${p.hot}"/>` + iron
        + at(40, 25, `<path class="ff-flick" ${time(0.9, 0)} d="M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z" fill="${p.amber}"/>`)
        + [[38, 20, 0], [42, 18, -1.3]].map(([x, y, delay]) => at(x, y,
          `<circle class="ff-puff" ${time(2.6, delay)} r="2.6" fill="none" ${pen(p, 1, 'dim')}/>`)).join('');
    }
    // Three lights ticking across the lid while the hacker thinks.
    return [-9, 0, 9].map((x, index) => `<rect class="ff-blink" ${time(1.2, kit.n(-1.2 + index * 0.4))} x="${x - 2}" y="-54.5" width="4" height="4" fill="${p.hot}"/>`).join('');
  },

  // A parts tray of its own, where chips of finished work pile up.
  pile(kit) {
    const p = kit.palette;
    const pockets = [-36, -24, -12, 0, 12, 24, 36].map(x => `M${x} -11v20`).join('');
    return {
      svg: `<rect x="-50" y="-9" width="100" height="27" rx="4" fill="${p.shadow}"/>`
        + `<rect x="-48" y="-8" width="96" height="22" rx="3" fill="${p.boardWall}" ${pen(p, 1.4)}/>`
        + `<rect x="-48" y="-13" width="96" height="22" rx="3" fill="${p.board}" ${pen(p, 1.4)}/>`
        + `<path d="${pockets}M-44 -1H44" ${pen(p, 1, 'dim')}/>`
        + `<path d="M-42 4h8l3 3h12M42 4h-8l-3 3h-12M-12 6H12" ${pen(p, 1.2, 'ink')} fill="none"/>`
        + `<path d="M-8 12H8" stroke="${p.amber}" stroke-width="2" stroke-dasharray="2 3"/>`,
      from: [0, -24], step: [11.4, 10],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    const key = failed ? 'mark' : 'ink';
    return `<path d="M-3-8v-1.5M0-8v-1.5M3-8v-1.5M-3-1.9v1.5M0-1.9v1.5M3-1.9v1.5" ${pen(p, 1.3, key)}/>`
      + `<rect x="-4.8" y="-8.1" width="9.6" height="6.4" rx=".8" fill="${failed ? p.mark : p.face}" ${pen(p, 1, key)}/>`
      + (failed ? kit.failureMark({ y: -4.9, fill: null, ink: 'markFill' })
        : `<path d="M-4.7-6a1.15 1.15 0 0 1 0 2.3M-1.4-5h3.7" fill="none" ${pen(p, 1.15, 'hot')}/><circle cx="3" cy="-6.5" r=".7" fill="${p.ink}"/>`);
  },

  // A floppy disk.
  crate(kit) {
    const p = kit.palette;
    return `<path d="M-6 -12.5H4L6 -10.5V0H-6Z" fill="${p.crate}" ${pen(p, 1.2)}/>`
      + `<rect x="-3" y="-12.5" width="6" height="4" fill="${p.lid}" ${pen(p, 1)}/><path d="M-3.5 -4.5h7M-3.5 -2.2h7" ${pen(p, 0.9, 'dim')}/>`;
  },

  // A pulse on the trace: amber out with instructions, bright back with a
  // result.
  blip(kit, direction) {
    const p = kit.palette;
    const colour = direction === 'down' ? p.blip : p.hot;
    return `<rect x="-4.4" y="-4.4" width="8.8" height="8.8" fill="${colour}" opacity=".25"/><rect x="-2.4" y="-2.4" width="4.8" height="4.8" fill="${colour}"/>`;
  },

  // A sheet of printout.
  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.page}" stroke="${p.pageEdge}" stroke-width="1.1" stroke-linejoin="round"/>`;
  },

  // A trace: its clearance, the copper and the signal down the middle.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.traceEdge, width: 10 }, { color: p.trace, width: 5 }, { color: p.ink, width: 1.2, opacity: 0.85 }];
  },
};
