// The central switcher fans out the workstations' windows. The floor engine
// places every orc, lights the lamps and carries folders along the glass tubes.
// While the main agent works, its windows show it: a console scrolling for
// commands, a magnifier scanning for reading, a pencil writing for edits and
// the busy ring turning for thought. Glossy orbs of finished work pile up on a
// glass platform beside it.
const pair = draw => [-1, 1].map(side => `<g transform="scale(${side} 1)">${draw(side)}</g>`).join('');

function platform(kit, rx, ry, side = 9) {
  const { palette: p } = kit;
  return kit.disc({ rx, ry, side, rim: 'rim', rimWidth: 2 })
    + `<ellipse rx="${rx - 4}" ry="${ry - 3}" fill="none" stroke="${p.wall}" stroke-width="1.5"/>
      <ellipse rx="${rx - 7}" ry="${ry - 5}" fill="${p.pool}"/>
      <path d="M${-rx} 0a${rx} ${ry} 0 0 0 ${rx * 2} 0" fill="none" stroke="white" stroke-width="2"/>
      <path d="M${-rx + 3} 3a${rx - 3} ${ry - 2} 0 0 0 ${rx * 2 - 6} 0" fill="none" stroke="${p.rim}" stroke-opacity=".6"/>`;
}

function windowPane(p, x, y, tilt, accent) {
  return `<g transform="translate(${x} ${y}) skewY(${tilt})">
    <rect x="-31" y="-22" width="62" height="46" rx="4" fill="${p.wall}" stroke="${p.wall}" stroke-width="2"/>
    <rect x="-31" y="-24" width="62" height="46" rx="4" fill="${p.top}" stroke="white"/>
    <rect x="-27" y="-14" width="54" height="32" rx="1" fill="${p.window}"/>
    <rect x="14" y="-23" width="13" height="6" rx="1.5" fill="#df5943"/>
    <path d="M19 -22l4 4m0 -4l-4 4" stroke="white"/>
    <circle cx="-24" cy="-19" r="3" fill="${accent}"/>
    <path d="M-21 -6h31M-21 -1h17" stroke="${p.wall}" stroke-width="2" opacity=".7"/>
    <rect x="-22" y="5" width="44" height="8" rx="2" fill="#8ea7b1"/>
    <path class="ff-pulse" d="M-21 9h33" stroke="${accent}" stroke-width="6" stroke-dasharray="5 1"/>
    <path d="M-21 7h42" stroke="white" stroke-opacity=".75" stroke-width="2"/>
    <path d="M-7 -23L-28 20H-16L5 -23Z" fill="white" opacity=".22"/>
  </g>`;
}

function folder() {
  return `<path d="M-9 6V-7h7l2 2h9V6Z" fill="#ffb010" stroke="#9a5600" stroke-linejoin="round"/>
    <path d="M-7 1v-5H7v5" fill="white"/>
    <path d="M-9 6l-1 -8h20L9 6Z" fill="#ffdd53" stroke="#b6770c" stroke-linejoin="round"/>
    <path d="M-9 -1H9" stroke="#fffacd"/>`;
}

export default {
  palette: {
    light: {
      ground: '#86d6f3', top: '#8adcff', pool: '#c6faff', rim: '#e6ffff', wall: '#205880',
      window: '#ebfaff', post: '#173854', shadow: '#123c635c', path: '#26bcf5', ring: '#003883',
      console: '#0d2a45', output: '#7cf06a', handle: '#2a7fd4', lens: '#c6faff', found: '#ffe14d', writing: '#1f8fe0',
      eraser: '#ff8fb1', spinner: '#0f7fd0', orb: '#38cdee', orbShade: '#1689c6', orbFail: '#ec5a42', orbFailShade: '#ad3622',
    },
    dark: {
      ground: '#0a345e', top: '#187bc0', pool: '#184a80', rim: '#8af6ff', wall: '#062045',
      window: '#9ad8f1', post: '#dbfaff', shadow: '#0015338c', path: '#1280cd', ring: '#ffffbc',
      console: '#04142a', output: '#8dff6e', handle: '#4aa8ff', lens: '#c6faff', found: '#ffe14d', writing: '#0b5fa8',
      eraser: '#ff8fb1', spinner: '#0b6cc0', orb: '#3fd6f6', orbShade: '#0f72b4', orbFail: '#ff6a50', orbFailShade: '#b53a26',
    },
  },

  backdrop({ mode }) {
    const wash = mode === 'dark' ? '#03163380' : '#b6efff55';
    // This background is consumed by the host stylesheet, outside the package.
    const sky = new URL('./aurora.webp', import.meta.url).href;
    return `linear-gradient(${wash}, ${wash}), url("${sky}") center / cover`;
  },

  ground() {
    const bubbles = [[22, 36, 6], [41, 24, 3], [167, 132, 10], [206, 61, 2], [82, 168, 4]]
      .map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" stroke="white" fill="none" opacity=".28"/>
        <circle cx="${x - r * .32}" cy="${y - r * .48}" r="${r * .19}" fill="white" opacity=".55"/>`).join('');
    return { tile: { width: 246, height: 203, svg: bubbles } };
  },

  hall(kit) {
    const p = kit.palette;
    return {
      svg: platform(kit, 92, 44, 13)
        + pair(sign => windowPane(p, 39, -33, -16, sign < 0 ? '#efac20' : '#02cddb'))
        + windowPane(p, 0, -46, 0, '#6bc814')
        + `<ellipse cx="0" cy="19" rx="35" ry="10" fill="${p.shadow}"/>`,
      front: `<g transform="translate(0 31) scale(1.2)">${folder()}</g>`,
      lamps: [[-78, 1], [78, 1]], creature: [0, 6], creatureScale: 2.25,
      rim: { rx: 92, ry: 44 }, label: 83,
    };
  },

  station(kit, kind, { side }) {
    const x = side < 0 ? -1 : 1;
    return {
      svg: platform(kit, 36, 18) + `<ellipse cy="6" rx="13" ry="4" fill="${kit.palette.shadow}"/>`,
      lamp: [23 * x, -4], job: [-19 * x, 8], creature: [0, -4], label: 40,
      rim: { rx: 36, ry: 18 },
    };
  },

  creature(kit, kind, spot) {
    const sheila = kind === 'advisor' || (spot && (spot.index + Number(kind === 'worker')) % 2 === 1);
    const wings = pair(() => `<path d="M6 -4C5 -15 14 -22 16 -18Q20 -11 6 -4M6 -3C18 -11 18 4 13 3Q9 2 6 -3"
        fill="#51e9ff" stroke="#e2ffff" stroke-width="1.2"/>
      <path d="M6 -8L14 -10Q13 -5 8 -4" fill="#87d246" stroke="#205535" stroke-width=".6"/>
      ${sheila ? '<ellipse cx="8" cy="0" rx="2" ry="4" fill="#6b3532"/>' : ''}`);
    return `${wings}
      <circle cy="-6" r="9" fill="#90db39" stroke="#164446" stroke-width="1.2"/>
      <path d="M-8 -3Q0 5 8 -3Q0 9 -8 -3" fill="#42933e"/>
      ${sheila ? '<path d="M-9 -7C-10 -19 10 -19 9 -7L4 -12Q0 -8 -9 -7" fill="#633542"/><circle cx="7" cy="-13" r="3" fill="#ff74bc"/><circle cx="7" cy="-13" r="1.4" fill="#ffef60"/>' : ''}
      <ellipse cx="-1" cy="-12" rx="4" ry="1.4" fill="white" opacity=".5"/>
      <path d="M-4 -3Q0 1 4 -3" stroke="#133245" fill="none"/>
      ${pair(() => `<circle cx="3.6" cy="-6" r="2.3" fill="white"/><circle cx="3.4" cy="-6" r="1.45" fill="#062745"/>
        <path d="M2 -8L5.5 -9.3" stroke="#16303b" stroke-linecap="round" stroke-width="1.25"/>
        <path d="M2 -1L4 -4V-1" fill="white"/>`)}`;
  },

  ruin(kit, kind, spot) {
    return {
      svg: kit.disc({ rx: 36, ry: 18, top: 'ruin', wall: 'ruinEdge', rim: 'off', dash: '4 3' })
        + `<path d="M-9 0H9" stroke="${kit.palette.off}" stroke-width="3" stroke-linecap="round"/>`,
      lamp: [spot.side < 0 ? -23 : 23, -4],
    };
  },

  advisor(kit) {
    return {
      svg: platform(kit, 44, 22) + kit.books({ x: 24, y: 4 }), front: kit.openBook(),
      creature: [-3, -6], creatureScale: 1.4, lamp: [-31, -2], page: [0, 5],
      rim: { rx: 44, ry: 22 }, label: 48,
    };
  },

  // The main agent's work on the switcher's windows: the middle one is
  // framed at 0,-46 and the side ones lean back at ±39,-33.
  work(kit, kind) {
    const p = kit.palette;
    const at = (x, y, markup) => `<g transform="translate(${x} ${y})">${markup}</g>`;
    const style = (delay, duration) => `style="animation-delay: ${delay}s${duration ? `; animation-duration: ${duration}s` : ''}"`;
    const sparkle = (x, y, r, delay) => at(x, y, `<path class="ff-flick" d="M0 ${-r}Q0 0 ${r} 0Q0 0 0 ${r}Q0 0 ${-r} 0Q0 0 0 ${-r}Z" fill="white" stroke="${p.rim}" stroke-width=".6" ${style(delay)}/>`);
    if (kind === 'run') {
      // The middle window turns console, its output scrolling up past a
      // blinking cursor.
      const lines = [[-44, 30, 0], [-47, 22, -0.8], [-50, 34, -1.6]]
        .map(([y, width, delay]) => at(-15, y, `<path class="ff-rise" d="M0 0h${width}" stroke="${p.output}" stroke-width="2" stroke-linecap="round" ${style(delay)}/>`)).join('');
      return `<rect x="-26" y="-63" width="52" height="24" rx="2" fill="${p.console}" stroke="white" stroke-opacity=".8"/>`
        + `<path d="M-24 -61.5h48" stroke="white" stroke-opacity=".25" stroke-width="2"/>`
        + lines
        + `<path d="M-22 -45.5l3 2l-3 2" stroke="${p.output}" stroke-width="1.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
        + at(-16, -45, `<rect class="ff-blink" width="4" height="3" fill="${p.output}"/>`);
    }
    if (kind === 'read') {
      // A magnifier scanning the left window, a found line lit up.
      const glass = `<path d="M-6 4L-12 15" stroke="${p.wall}" stroke-width="4.6" stroke-linecap="round"/>`
        + `<path d="M-6 4L-12 15" stroke="${p.handle}" stroke-width="2.8" stroke-linecap="round"/>`
        + `<circle r="8.5" fill="${p.lens}" fill-opacity=".55" stroke="${p.wall}" stroke-width="3.6"/>`
        + `<circle r="8.5" fill="none" stroke="white" stroke-width="1.7"/>`
        + `<path d="M-5 -3a5.6 5.6 0 0 1 4.4 -3.8" stroke="white" stroke-width="1.7" fill="none" stroke-linecap="round"/>`;
      return `<g transform="scale(-1 1) translate(39 -33) skewY(-16)"><rect class="ff-pulse" x="-1" y="-14" width="26" height="6" rx="1.5" fill="${p.found}" opacity=".85"/>`
        + `<path d="M1 -11h22" stroke="${p.wall}" stroke-width="2" opacity=".7"/></g>`
        + at(-53, -53, `<g class="ff-drift" ${style(0, 3)}><g class="ff-sway" ${style(-0.4, 2.4)}>${glass}</g></g>`);
    }
    if (kind === 'edit') {
      // A pencil writing a fresh line across the right window, sparkling.
      const pencil = '<path d="M0 0L-1.4 -5.6L8.6 -20.6L12.6 -18L2.6 -3Z" fill="#ffb010" stroke="#9a5600" stroke-width=".8" stroke-linejoin="round"/>'
        + '<path d="M0 0L-1.4 -5.6L2.6 -3Z" fill="#ffe1b0"/><path d="M0 0l-.5 -2l1.4 .9Z" fill="#173854"/>'
        + `<path d="M8.6 -20.6L12.6 -18L14 -20.2L10 -22.8Z" fill="${p.eraser}"/>`
        + '<path d="M1.2 -6.6L10.2 -20.1" stroke="white" stroke-opacity=".7" stroke-width="1.1" stroke-linecap="round"/>';
      return `<g transform="translate(39 -33) skewY(-16)"><path class="ff-pulse" d="M-1 -11h22" stroke="${p.writing}" stroke-width="2.2" stroke-linecap="round"/></g>`
        + at(60, -50, `<g class="ff-sway" ${style(0, 0.9)}>${pencil}</g>`)
        + sparkle(46, -56, 4, 0) + sparkle(78, -52, 3.2, -0.35) + sparkle(52, -40, 2.6, -0.7);
    }
    // Thinking: the busy ring turning in the middle window, and a bubble or
    // two rising off the platform's pool.
    const dots = Array.from({ length: 8 }, (_, index) => {
      const a = index * Math.PI / 4;
      return `<circle cx="${kit.n(Math.cos(a) * 6.5)}" cy="${kit.n(Math.sin(a) * 6.5)}" r="${kit.n(1.3 + index * 0.12)}" fill="${p.spinner}" opacity="${kit.n(0.25 + index * 0.1)}"/>`;
    }).join('');
    const bubble = (x, y, r, delay) => at(x, y, `<g class="ff-rise" ${style(delay, 3.4)}><circle r="${r}" fill="white" fill-opacity=".15" stroke="white" stroke-opacity=".8"/>`
      + `<circle cx="${kit.n(-r * 0.35)}" cy="${kit.n(-r * 0.45)}" r="${kit.n(r * 0.25)}" fill="white" opacity=".85"/></g>`);
    return `<circle cy="-50" r="10" fill="white" opacity=".85"/>`
      + at(0, -50, `<g class="ff-spin" ${style(0, 1.4)}>${dots}</g>`)
      + bubble(-62, -6, 3.4, 0) + bubble(-54, 6, 2.2, -1.2) + bubble(60, -2, 2.8, -2.2);
  },

  // A glass platform of its own beside the switcher, where glossy orbs of
  // finished work pile up.
  pile(kit) {
    const p = kit.palette;
    return {
      svg: platform(kit, 47, 11, 5)
        + pair(() => `<path d="M10 7Q30 6 39 2" fill="none" stroke="white" stroke-width="1.6"/><circle cx="43" cy="1" r="1.8" fill="${p.orb}"/>`),
      from: [0, -52], step: [11.1, 9.6],
    };
  },

  piece(kit, failed) {
    const p = kit.palette;
    const [face, shade] = failed ? [p.orbFail, p.orbFailShade] : [p.orb, p.orbShade];
    return `<circle cy="-5.3" r="5" fill="${face}" stroke="${shade}" stroke-width=".85"/>`
      + `<path d="M-4.9-5a4.9 4.9 0 0 0 9.8 0Q1 1-4.9-5" fill="${shade}"/>`
      + '<path d="M-3.6-8Q-1-11.2 2.5-8.9Q-.8-8.8-3.6-6Z" fill="white" opacity=".92"/>'
      + (failed ? kit.failureMark({ fill: null, ink: '#101722' })
        : '<ellipse cx="1.6" cy="-2.9" rx="2" ry=".95" fill="white" opacity=".65"/><circle cx="-2.6" cy="-5" r=".8" fill="white"/>');
  },

  path({ palette: p }) {
    return [{ color: p.wall, width: 9, opacity: .65 }, { color: p.path, width: 6 }, { color: p.rim, width: 2 }];
  },
  crate: folder,
  blip(kit, direction) {
    return `<circle r="4" fill="${direction === 'down' ? '#94f347' : '#ffca36'}" stroke="#135061"/>
      <ellipse cx="-1" cy="-1.7" rx="1.8" ry="1" fill="white"/>`;
  },
};
