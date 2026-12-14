// Grand Theft Orc's Factory floor (ui/yeet/factory.js): a motel's motor
// court, on a clear morning in light mode and at dusk in dark. The main agent
// works the reception of an Art Deco motel, cream with aqua trim, a fin tower
// and a palm beside it. Every station is a concrete apron with its corners cut:
// workers get a service garage and subagents a roadside booth (a phone box,
// an ice machine, a snack stand), each with an orc in shades. The paths are
// driveways, and a finished job waits as a coral coupe ready to drive it to
// the front desk. While the main agent works, the motel shows it: the office
// arrow's bulbs chase for commands, searchlights sweep for reading, a spray
// can resprays the wing for edits and a record turns on the roof for thought.
// Bundles of the take stack up on a loading apron beside it.
// app-plugins/README.md documents the parts.

// The apron's corners, going round from the left.
const APRON = [[-34, -8], [-24, -18], [24, -18], [34, -8], [34, 8], [24, 18], [-24, 18], [-34, 8]];

// A concrete apron with cut corners, a painted kerb round its top.
function apron(kit, { sx = 1, sy = sx, side = 9, top = 'apron', wall = 'apronSide', rim = 'kerb', rimWidth = 2, dash = null, shadow = true } = {}) {
  const at = (dy, inset = 1) => APRON.map(([x, y]) => `${kit.n(x * sx * inset)},${kit.n(y * sy * inset + dy)}`).join(' ');
  return (shadow ? `<ellipse cy="${kit.n(side + 6)}" rx="${kit.n(34 * sx + 5)}" ry="${kit.n(18 * sy + 2)}" fill="${kit.palette.shadow}"/>` : '')
    + `<polygon points="${at(side)}" fill="${kit.color(wall)}"/>`
    + `<polygon points="${at(0)}" fill="${kit.color(top)}" stroke="${kit.color(rim)}" stroke-width="${rimWidth}" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}

// An orc in shades. `top` is what is on its head: 'quiff', 'bandana',
// 'visor' or 'hat'.
function orc(p, top, shirt, trim) {
  const tops = {
    quiff: `<path d="M-6.5 -11.5C-6 -17.5 5 -18.5 8 -12.5C4 -14 -2 -13 -6.5 -11.5Z" fill="${p.hair}"/>`,
    bandana: `<path d="M-8 -11.2C-5 -14.6 5 -14.6 8 -11.2L8 -9.4H-8Z" fill="${trim}"/><path d="M7.5 -11l4 -2.2l-1 3.4Z" fill="${trim}"/>`,
    visor: `<path d="M-8 -11C-5 -14.4 5 -14.4 8 -11Z" fill="${trim}"/><path d="M-10.5 -10.4h17" stroke="${trim}" stroke-width="2.2" stroke-linecap="round"/>`,
    hat: `<ellipse cy="-11.4" rx="11" ry="2.4" fill="${p.straw}"/><path d="M-6 -11.6C-6 -17.5 6 -17.5 6 -11.6Z" fill="${p.straw}"/><path d="M-6 -12.6h12" stroke="${trim}" stroke-width="1.8"/>`,
  };
  return `<path d="M-8.5 10C-8.5 3 -5 0 0 0C5 0 8.5 3 8.5 10Z" fill="${shirt}"/>`
    + `<circle cx="-3.4" cy="5.4" r="1.1" fill="${p.dot}"/><circle cx="2.6" cy="3.6" r="1.1" fill="${p.dot}"/><circle cx="3.8" cy="7.4" r="1.1" fill="${p.dot}"/>`
    + `<path d="M-7.4 -8.6L-13 -11.6L-8.4 -4ZM7.4 -8.6L13 -11.6L8.4 -4Z" fill="${p.orc}"/>`
    + `<ellipse cy="-6.4" rx="8" ry="7" fill="${p.orc}"/>`
    + `<path d="M-4.4 -1.6l1 -3l1.2 3ZM2.2 -1.6l1.2 -3l1 3Z" fill="#fff"/>`
    + `<rect x="-7.2" y="-9.6" width="14.4" height="4" rx="1.8" fill="${p.shades}"/><path d="M-5 -8.4h2.4M2 -8.4h2.4" stroke="#fff" stroke-opacity=".55" stroke-width=".9" stroke-linecap="round"/>`
    + tops[top];
}

// A service garage at the back of the apron: its door rolled up, a roof in
// `roof` and something of the trade beside it.
function garage(p, roof, extra) {
  return `<polygon points="-8,-24 -4,-27 -4,-9 -8,-6" fill="${p.wallShade}"/>`
    + `<rect x="-30" y="-24" width="22" height="18" fill="${p.wall}"/>`
    + `<rect x="-27" y="-18" width="16" height="12" fill="${p.interior}"/><path d="M-27 -16.6h16M-27 -14.6h16" stroke="${p.wallShade}" stroke-width="1"/>`
    + `<polygon points="-31,-24 -27,-28 -3,-28 -7,-24" fill="${roof}"/><rect x="-31" y="-24" width="24" height="2.4" fill="${roof}"/>`
    + extra;
}

const EXTRAS = {
  // A stack of tyres.
  tyres: p => [2, -1.5, -5].map(y => `<ellipse cx="-27" cy="${y}" rx="5" ry="2.4" fill="${p.interior}"/><ellipse cx="-27" cy="${y - 0.6}" rx="2" ry="0.9" fill="${p.wallShade}"/>`).join(''),
  // An oil drum.
  drum: p => `<path d="M-31 -6v7a4.2 2 0 0 0 8.4 0v-7Z" fill="${p.aquaDeep}"/><ellipse cx="-26.8" cy="-6" rx="4.2" ry="2" fill="${p.aqua}"/><path d="M-31 -2.4a4.2 2 0 0 0 8.4 0" stroke="${p.wall}" stroke-width="1" fill="none"/>`,
  // A fuel pump.
  pump: p => `<rect x="-31" y="-10" width="8" height="12" rx="1.4" fill="${p.coral}"/><rect x="-29.4" y="-8.4" width="4.8" height="3.6" fill="${p.wall}"/>`
    + `<path d="M-23 -6c3 0 3 5 0.6 6" stroke="${p.interior}" stroke-width="1.2" fill="none" stroke-linecap="round"/><rect x="-31.6" y="1.4" width="9.2" height="1.8" fill="${p.interior}"/>`,
};

// The roadside booths.
const BOOTHS = {
  // A phone box.
  phone: p => `<rect x="-25" y="-31" width="13" height="25" fill="${p.aquaDeep}"/><rect x="-23" y="-27" width="9" height="13" fill="${p.glass}"/>`
    + `<path d="M-18.5 -27v13M-23 -20.5h9" stroke="${p.aquaDeep}" stroke-width="1"/><rect x="-27" y="-34" width="17" height="3.6" rx="1" fill="${p.coral}"/>`,
  // An ice machine.
  ice: p => `<polygon points="-10,-27 -6,-29 -6,-8 -10,-6" fill="${p.wallShade}"/><rect x="-28" y="-27" width="18" height="21" fill="${p.wall}"/>`
    + `<rect x="-28" y="-27" width="18" height="6" fill="${p.aqua}"/><path d="M-24.5 -24h11" stroke="${p.wall}" stroke-width="1.8" stroke-linecap="round"/>`
    + `<rect x="-25.5" y="-18" width="13" height="8" rx="1" fill="${p.wallShade}"/><path d="M-13.6 -15.6v3.4" stroke="${p.interior}" stroke-width="1.2" stroke-linecap="round"/>`,
  // A snack stand under its umbrella.
  stand: p => `<rect x="-27" y="-14" width="16" height="8" rx="1" fill="${p.wall}"/><rect x="-27" y="-14" width="16" height="2.6" fill="${p.aqua}"/>`
    + `<path d="M-19 -14v-14" stroke="${p.interior}" stroke-width="1.3"/>`
    + `<path d="M-31 -24C-29 -34 -9 -34 -7 -24Z" fill="${p.coral}"/><path d="M-23.4 -24C-23 -30 -21 -31.4 -19 -31.5C-17 -31.4 -15 -30 -14.6 -24Z" fill="${p.wall}"/>`,
};

function palm(kit, x, y, scale = 1) {
  const p = kit.palette;
  const s = value => kit.n(value * scale);
  const top = [x + 6 * scale, y - 40 * scale];
  const frond = (dx, dy, lift, colour) => `<path d="M${kit.n(top[0])} ${kit.n(top[1])}q${s(dx / 2)} ${s(lift)} ${s(dx)} ${s(dy)}q${s(-dx / 2.4)} ${s(-dy * 0.2 - 4)} ${s(-dx)} ${s(-dy)}Z" fill="${colour}"/>`;
  return `<path d="M${x} ${y}q${s(-3)} ${s(-22)} ${s(6)} ${s(-40)}" stroke="${p.trunk}" stroke-width="${s(3.4)}" fill="none" stroke-linecap="round"/>`
    + frond(-17, 8, -8, p.frondDark) + frond(17, 9, -8, p.frondDark) + frond(-13, -4, -9, p.frond) + frond(14, -3, -9, p.frond) + frond(1, -13, -6, p.frond);
}


export default {
  // The crate and blips are drawn facing right and turn to face their way.
  mirror: true,
  palette: {
    light: {
      ground: '#efdfc8', mark: '#faf1e2', shade: '#e4d2b8', puddleA: '#e4d2b8', puddleB: '#e9d8c0', shadow: 'rgba(70, 45, 55, 0.2)',
      apron: '#fcf6eb', apronSide: '#c7b5a4', court: '#d9cdd8', courtLine: '#f6eee8', kerb: '#39a399', bay: '#e3d3be', plaza: '#f8dfd2',
      wall: '#fff9ee', wallShade: '#e6d5c0', aqua: '#6ccdc2', aquaDeep: '#2f9a92', coral: '#ef866c', coralDeep: '#d06a54', glass: '#a9d9e0', interior: '#3c343e',
      trunk: '#9a775a', frond: '#3f9a84', frondDark: '#2f7d6a',
      orc: '#7fba62', shades: '#2a2230', hair: '#2a2230', dot: '#fff3d6', straw: '#f0dca8', lilac: '#a78bd0', tee: '#fff9ee',
      asphalt: '#8f8596', roadEdge: '#faf1e2', lane: '#fff7e4',
      post: '#3c343e', crate: '#ef7f66', blip: '#fff9ee', seal: '#ef866c', ruin: '#e6d7c2', ruinSide: '#d3c4af', ruinEdge: '#a8998a', off: '#e0d2be',

      bulb: '#fff3b8', beam: '#f2bf45', cash: '#86c47e', cashShade: '#5b9a5a', cashTop: '#b4e0a6', band: '#fff3d6', bandFail: '#e0453c',
    },
    dark: {
      ground: '#231c30', mark: '#34293f', shade: '#1b1526', puddleA: 'rgba(255, 111, 176, 0.13)', puddleB: 'rgba(121, 222, 216, 0.11)', shadow: 'rgba(0, 0, 0, 0.42)',
      apron: '#3d3252', apronSide: '#181221', court: '#3d3252', courtLine: '#54466c', kerb: '#62d6cd', bay: '#54466c', plaza: '#4c3554',
      wall: '#8d80a8', wallShade: '#65587f', aqua: '#62e0d5', aquaDeep: '#2fb0a8', coral: '#ff7fa6', coralDeep: '#c9507f', glass: '#ffd088', interior: '#150f1d',
      trunk: '#5e4a5c', frond: '#2f7d76', frondDark: '#225e5a',
      orc: '#7fba62', shades: '#150f1d', hair: '#150f1d', dot: '#fff3d6', straw: '#f0dca8', lilac: '#b79ad6', tee: '#f1e8f4',
      asphalt: '#120d19', roadEdge: '#4a3d5c', lane: '#d7a8c8',
      post: '#c9b8d6', crate: '#ff8a70', blip: '#ffe9d0', seal: '#ff7fa6', ruin: '#2b2438', ruinSide: '#1d1727', ruinEdge: '#5d5063', off: '#2b2438',

      bulb: '#fff6c8', beam: '#fff0b8', cash: '#7fcf8f', cashShade: '#4f9a63', cashTop: '#a6e6b0', band: '#fff3d6', bandFail: '#ff4f5e',
    },
  },

  // The court: painted bay marks, and palm shade by day or neon in the
  // puddles at dusk.
  ground(kit) {
    const p = kit.palette;
    const marks = [[90, 70], [420, 40], [560, 250], [250, 330], [60, 300]];
    const pools = [[300, 150, 46, 'puddleA'], [520, 400, 38, 'puddleB'], [130, 420, 30, 'puddleA'], [600, 90, 26, 'puddleB']];
    return {
      tile: {
        width: 680, height: 480,
        svg: pools.map(([x, y, r, key]) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${kit.n(r * 0.36)}" fill="${p[key]}"/>`).join('')
          + marks.map(([x, y]) => `<path d="M${x} ${y}h28M${x + 14} ${y}v14" stroke="${p.mark}" stroke-width="2.4" stroke-linecap="round" fill="none"/>`).join(''),
      },
    };
  },

  // The motel: a rounded bay with a band of windows, the fin tower and a
  // long wing of doors, on the biggest apron with a palm beside it.
  hall(kit) {
    const p = kit.palette;
    const doors = [22, 38, 54].map(x => `<rect x="${x}" y="-5" width="8" height="13" fill="${p.aquaDeep}"/><rect x="${x}" y="-19" width="8" height="7" rx="1" fill="${p.glass}"/>`).join('');
    const bays = [-58, -30, 2, 34, 62].map(x => `<path d="M${x} 34v-12" stroke="${p.courtLine}" stroke-width="2" stroke-linecap="round"/>`).join('');
    return {
      svg: apron(kit, { sx: 2.72, sy: 2.45, side: 12, top: 'court', rimWidth: 2.4 }) + bays
        + palm(kit, -82, -2, 1.05)
        // The wing.
        + '<g transform="translate(-4 4) scale(1.15)">'
        + `<polygon points="70,-26 76,-30 76,4 70,8" fill="${p.wallShade}"/>`
        + `<rect x="12" y="-26" width="58" height="34" fill="${p.wall}"/>${doors}`
        + `<rect x="12" y="-28" width="59" height="4" fill="${p.aqua}"/><rect x="12" y="-9" width="58" height="2" fill="${p.coral}"/>`
        // The bay, its corner rounded.
        + `<path d="M-30 -32H4V8H-46V-16A16 16 0 0 1 -30 -32Z" fill="${p.wall}"/>`
        + `<path d="M-33 -24H0V-14H-41V-16A8 8 0 0 1 -33 -24Z" fill="${p.glass}"/><path d="M-30 -24v10M-20 -24v10M-10 -24v10" stroke="${p.wall}" stroke-width="1.4"/>`
        + `<path d="M-46 -16A16 16 0 0 1 -30 -32H4" stroke="${p.aqua}" stroke-width="3" fill="none" stroke-linecap="round"/>`
        + `<polygon points="-47,-8 -2,-8 2,-1 -51,-1" fill="${p.coral}"/><path d="M-39 -8l-2 7M-27 -8l-1 7M-15 -8l0.5 7" stroke="${p.coralDeep}" stroke-width="1.2"/>`
        + `<rect x="-50" y="4" width="50" height="7" rx="1.5" fill="${p.aqua}"/>`
        + `<path d="M-42 4q2 -8 5 0M-30 4q2 -9 5 0M-18 4q2 -8 5 0" stroke="${p.frond}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
        // The fin tower.
        + `<path d="M-4 -44h20M-3 -39h18M-2 -34h16" stroke="${p.coral}" stroke-width="2.4" stroke-linecap="round"/>`
        + `<path d="M0 8V-48a6 6 0 0 1 12 0V8Z" fill="${p.wall}"/><rect x="4.4" y="-50" width="3.2" height="46" fill="${p.aqua}"/>`
        + `<rect x="1.5" y="-4" width="9" height="12" fill="${p.interior}"/></g>`,
      creature: [-63, 24], creatureScale: 1.5, lamps: [[-88, 6], [86, 6]], label: 70, rim: { rx: 92, ry: 44 },
    };
  },

  // A concrete apron: a service garage on it for a worker, a roadside booth
  // for a subagent.
  station(kit, kind, spot) {
    const p = kit.palette;
    const index = spot?.index || 0;
    const bays = `<path d="M-6 16v-9M10 16v-9" stroke="${p.bay}" stroke-width="1.6" stroke-linecap="round"/>`;
    if (kind === 'worker') {
      const roof = [p.aqua, p.coral, p.lilac][index % 3];
      return {
        svg: apron(kit) + bays + garage(p, roof, EXTRAS[['tyres', 'drum', 'pump'][index % 3]](p)),
        creature: [6, -6], lamp: [27, -3], job: [-13, 11], label: 46, rim: { rx: 35, ry: 18 },
      };
    }
    return {
      svg: apron(kit, { top: 'plaza' }) + BOOTHS[['phone', 'ice', 'stand'][index % 3]](p),
      creature: [4, -6], lamp: [27, -3], job: [-14, 11], label: 46, rim: { rx: 35, ry: 18 },
    };
  },

  // Orcs in shades: reception in a loud shirt, mechanics in bandanas, booth
  // keepers in visors, and the old regular in his straw hat.
  creature(kit, kind, spot) {
    const p = kit.palette;
    if (kind === 'main') return orc(p, 'quiff', p.coral);
    if (kind === 'advisor') return orc(p, 'hat', p.tee, p.aquaDeep);
    const third = spot ? spot.index % 3 === 2 : false;
    if (kind === 'worker') return third ? orc(p, 'quiff', p.aquaDeep) : orc(p, 'bandana', p.lilac, p.coral);
    return third ? orc(p, 'bandana', p.tee, p.aquaDeep) : orc(p, 'visor', p.tee, p.aqua);
  },

  // An empty apron, its kerb worn to dashes.
  ruin(kit) {
    return { svg: apron(kit, { top: 'ruin', wall: 'ruinSide', rim: 'ruinEdge', rimWidth: 1.5, dash: '4 4', shadow: false }) };
  },

  // A corner of the promenade with a palm, a stack of books and an open one.
  advisor(kit) {
    return {
      svg: apron(kit, { sx: 1.26, sy: 1.24, side: 10, top: 'plaza', rim: 'ring' }) + palm(kit, -34, 2, 0.62) + kit.books(),
      front: kit.openBook(),
      creature: [-5, -8], creatureScale: 1.35, lamp: [-24, 12], page: [44, 6], label: 52, rim: { rx: 43, ry: 22 },
    };
  },

  // The main agent's work at the motel, drawn in the motel's own frame: the
  // fin tower stands at 0..12 up to -54, the bay's roof at -32 and the wing
  // runs 12..70 under its cornice at -28.
  work(kit, kind) {
    const p = kit.palette;
    const n = kit.n;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const style = (delay, duration) => `style="animation-delay: ${delay}s${duration ? `; animation-duration: ${duration}s` : ''}"`;
    const motel = markup => `<g transform="translate(-4 4) scale(1.15)">${markup}</g>`;
    if (kind === 'run') {
      // The office arrow lights up on its post, its bulbs chasing to the tip.
      const bulbs = [[44, -48.5], [39, -48.5], [34, -48.5], [29, -48.5], [24.6, -51], [19.6, -46], [16.4, -43], [19.6, -40], [24.6, -35], [29, -37.5], [34, -37.5], [39, -37.5], [44, -37.5]];
      const order = [0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1, 0];
      return motel(`<path d="M37 -37v9" stroke="${p.interior}" stroke-width="2"/>`
        + `<polygon points="47,-46 26,-46 26,-52 15,-43 26,-34 26,-40 47,-40" fill="${p.coral}" stroke="${p.coralDeep}" stroke-width="1.6" stroke-linejoin="round"/>`
        + bulbs.map(([x, y], index) => at(x, y, `<circle class="ff-blink" r="1.2" fill="${p.bulb}" ${style(n(-0.12 * (6 - order[index])), 0.84)}/>`)).join(''));
    }
    if (kind === 'read') {
      // Two searchlights on the wing's roof, sweeping the sky.
      const beam = (x, delay, duration) => at(x, -29, `<g class="ff-sway" ${style(delay, duration)}><polygon points="0,0 -6.5,-29 6.5,-29" fill="${p.beam}" opacity=".55"/>`
        + `<ellipse cy="-29" rx="6.5" ry="1.7" fill="${p.beam}" opacity=".75"/></g>`);
      const lamp = x => `<rect x="${x - 3}" y="-31.5" width="6" height="4" rx="1" fill="${p.interior}"/><ellipse cx="${x}" cy="-31.5" rx="3" ry="1.2" fill="${p.beam}"/>`;
      return motel(beam(50, 0, 2.6) + beam(63, -1.3, 2.2) + lamp(50) + lamp(63));
    }
    if (kind === 'edit') {
      // A spray can rattling at the wing, respraying its stripe.
      const can = `<rect x="-3.2" y="-13" width="6.4" height="13" rx="1.6" fill="${p.aqua}"/>`
        + `<rect x="-3.2" y="-9" width="6.4" height="4" fill="${p.coral}"/>`
        + `<rect x="-2.2" y="-16" width="4.4" height="3.4" rx="1" fill="${p.wall}"/>`
        + `<rect x="-4" y="-17.2" width="3" height="1.8" rx=".6" fill="${p.interior}"/>`
        + `<path d="M-1.6 -12v11" stroke="#fff" stroke-opacity=".5" stroke-width="1.1" stroke-linecap="round"/>`;
      const mist = [[60, -19, 1.8, 0], [54, -16, 2.3, -0.3], [48, -13, 2.8, -0.6], [55, -11.5, 1.6, -0.45]]
        .map(([x, y, r, delay]) => at(x, y, `<circle class="ff-flick" r="${r}" fill="${p.coral}" ${style(delay, 0.9)}/>`)).join('');
      return motel(`<rect class="ff-glow" x="34" y="-10" width="28" height="4" rx="1" fill="${p.coral}"/>`
        + mist + `<g transform="translate(68 -1) scale(1.25)"><g class="ff-sway" ${style(0, 0.45)}>${can}</g></g>`);
    }
    // Thinking: a record turning on the bay's roof, notes drifting up.
    const grooves = [6.4, 4.8].map(r => `<circle r="${r}" fill="none" stroke="${p.wallShade}" stroke-width=".6"/>`).join('');
    const record = `<circle r="8" fill="${p.interior}"/>${grooves}`
      + `<path d="M-5.6 -5.6a8 8 0 0 1 7.8 -2.3" stroke="#fff" stroke-opacity=".45" stroke-width="1.2" fill="none" stroke-linecap="round"/>`
      + `<circle r="2.8" fill="${p.coral}"/><circle cx="1.2" cy="-1.2" r=".7" fill="${p.wall}"/><circle r=".6" fill="${p.interior}"/>`;
    const note = (x, y, colour, delay) => at(x, y, `<g class="ff-rise" ${style(delay, 3)}><ellipse cx="-1" rx="2" ry="1.5" fill="${colour}"/>`
      + `<path d="M.8 0v-7l3 1.6" stroke="${colour}" stroke-width="1.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`);
    return motel(`<path d="M-24 -34v-2" stroke="${p.interior}" stroke-width="2.4"/><rect x="-29" y="-34" width="10" height="2.4" rx="1" fill="${p.aquaDeep}"/>`
      + at(-24, -44, `<g class="ff-spin" ${style(0, 2.4)}>${record}</g>`)
      + note(-12, -42, p.lilac, 0) + note(-35, -44, p.aquaDeep, -1.5));
  },

  // A loading apron beside the motel, where the take stacks up in bundles.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: kit.shadow(51, 8, 10) + apron(kit, { sx: 1.45, sy: .65, side: 5, top: 'plaza', shadow: false })
        + `<path d="M-44 4H-21L-18 7H18L21 4H44" stroke="${p.kerb}" stroke-width="1.5" fill="none"/>`
        + `<path d="M-33 9h12m42 0h12" stroke="${p.courtLine}" stroke-width="2" stroke-dasharray="2 3"/>`,
      from: [3, -2], step: [11.5, 7.8],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    const band = failed ? p.bandFail : p.band;
    return `<path d="M-5.4-.4v-5.7l1.6-1.6H5.4v5.6L3.9-.4Z" fill="${p.cashShade}" stroke="${p.shades}" stroke-width=".65"/>`
      + `<path d="M-5-6h9L5.4-7.5h-9Z" fill="${p.cashTop}"/><path d="M-5-6h9v5h-9Z" fill="${p.cash}"/>`
      + `<path d="M-4.6-4.3h8M-4.6-2.6h8" stroke="${p.cashShade}" stroke-width=".8"/>`
      + (failed ? `<path d="M-3.6-.5V-6l1.5-1.5h6L2.5-6v5.5Z" fill="${band}"/>` + kit.failureMark({ x: -.55, y: -3.45, fill: null })
        : `<path d="M-2-.5V-6l1.5-1.5h3L1-6v5.5Z" fill="${band}"/>`);
  },

  // The coral coupe.
  crate(kit) {
    const p = kit.palette;
    return `<path d="M-8.5 0.5v-2.6l3 -0.9l2.6 -3.2h5.6l3 3.2l2.4 0.7a1 1 0 0 1 0.7 1v1.8Z" fill="${p.crate}"/>`
      + `<path d="M-2.4 -5l-1.9 2.4h3.6v-2.4ZM0.4 -5v2.4h3.9l-2.2 -2.4Z" fill="${p.interior}"/>`
      + `<circle cx="-4.8" cy="0.6" r="2" fill="${p.interior}"/><circle cx="4.8" cy="0.6" r="2" fill="${p.interior}"/>`
      + `<circle cx="-4.8" cy="0.6" r="0.8" fill="${p.wall}"/><circle cx="4.8" cy="0.6" r="0.8" fill="${p.wall}"/>`;
  },

  // An envelope, sealed when it is a result on its way back.
  blip(kit, direction) {
    const p = kit.palette;
    return `<rect x="-4" y="-2.8" width="8" height="5.6" rx=".8" fill="${p.blip}" stroke="${p.interior}" stroke-width=".7"/>`
      + `<path d="M-4 -2.6l4 3l4 -3" stroke="${p.interior}" stroke-width=".7" fill="none"/>`
      + (direction === 'down' ? '' : `<circle cy=".6" r="1.3" fill="${p.seal}"/>`);
  },

  // Driveways: asphalt between pale kerbs, a broken line down the middle.
  path(kit) {
    const p = kit.palette;
    return [{ color: p.roadEdge, width: 11.5 }, { color: p.asphalt, width: 8.5 }, { color: p.lane, width: 1.2, dash: '4 7' }];
  },
};
