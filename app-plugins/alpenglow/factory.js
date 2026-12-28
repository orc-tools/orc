// A little funicular network. The station clock, dispatcher's post and
// baggage cart sit on the same map as the outlying halts and signal boxes.
const ink = '#102737', gold = '#ffc363', cream = '#fff2ce', red = '#cf3829';
const path = (d, fill, stroke = 'none', w = 1) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"/>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const at = (x, y, body, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${body}</g>`;
const fir = path('M-2 0v-9h4v9', '#693d26') + path('M0-34L-8-16h4L-12-4h24L4-16h4z', '#125354')
  + path('M0-34L-8-16h4L-12-4h12z', '#34917c') + path('M0-34l-5 12 5-3 5 3z', cream);
const clock = dot(0, 0, 11, gold) + dot(0, 0, 9, ink) + dot(0, 0, 7.6, cream)
  + path('M-4-3L0 0 2-6', 'none', ink, 1.7) + dot(0, 0, 1.5, red);
const post = path('M-2 1v-41h4V1', ink) + dot(0, -40, 3, gold)
  + path('M0-40h19l-5 6 5 6H0z', red) + path('M5-34h6m-3-3v6', 'none', cream, 2);
const lights = path('M-14 0v-17h28V0z', gold, ink, 2) + path('M-5-17V0M5-17V0M-14-11h28', 'none', '#854425', 2);

export default {
  palette: {
    light: {
      ground: '#b4d3c4', contour: '#90bbac', top: '#ffeac2', wall: '#915538', rim: '#734726',
      rail: '#304d54', tie: '#966549', post: ink, ring: '#00568a', shadow: '#33524442',
      ruin: '#a4b3a4', ruinEdge: '#657b76', light: '#ffad30', link: '#235969',
    },
    dark: {
      ground: '#0e3543', contour: '#1b4956', top: '#a87551', wall: '#562e2b', rim: gold,
      rail: '#d2b689', tie: '#876041', post: gold, ring: '#8bf1f2', shadow: '#06131eb3',
      ruin: '#385560', ruinEdge: '#648189', light: '#ffdb68', link: '#75b2b9',
    },
  },
  ground({ palette: p }) {
    const contour = 'M-26 70C-26-40 100-28 133 28S232 42 223 95S110 120 46 134Q-26 147-26 70Z';
    return { tile: { width: 510, height: 318, svg:
      [1, .78, .56, .34].map(s => at(145 - 99 * s, 100 - 61 * s, path(contour, 'none', p.contour, 1.2), s)
        + at(373 - 99 * s, 215 - 61 * s, path(contour, 'none', p.contour, 1.2), s)).join('')
        + at(138, 109, fir, .65) + at(146, 111, fir, .45) + at(354, 218, fir, .5) + at(372, 223, fir, .8),
    } };
  },
  hall(kit) {
    const wing = at(-38, -8, lights) + at(38, -8, lights);
    return {
      svg: kit.disc({ rx: 92, ry: 44, side: 10, rim: 'rim', rimWidth: 2 })
        + at(-66, 0, fir, 1.7) + at(68, -5, fir, 1.4) + at(53, -39, post)
        + path('M-58 0v-41H58V0z', '#e6a769', ink, 2) + wing
        + path('M-67-34l14-21H53l14 21z', red, ink, 2)
        + path('M-65-35H65M-55-51H55', 'none', gold, 2)
        + path('M-22 0v-53L0-77l22 24V0z', '#8d432c', ink, 2)
        + path('M-30-50L0-84l30 34h-9L0-72l-21 22z', red, ink, 2) + at(0, -52, clock)
        + path('M-15 1v-20a15 15 0 0 1 30 0V1z', ink, gold, 2),
      creature: [0, 8], creatureScale: 1.6, lamps: [[-73, 13], [73, 13]], label: 94,
      labelClear: [0, 35, 160, 120], rim: { rx: 92, ry: 44 },
      front: path('M-77 21H77M-64 31H64', 'none', ink, 4) + path('M-76 20H76M-64 30H64', 'none', gold, 1.4)
        + path('M-41 14H41L35 19H-35Z', '#75452c', gold),
    };
  },
  station(kit, kind, { index, side }) {
    const roof = [red, '#155369', '#2c7866'][index % 3];
    const box = path('M-23 0v-32h46V0z', '#ad623a', ink, 2)
      + path('M-30-30L-19-44H19L30-30z', roof, gold, 2) + at(0, -7, lights, 1.35);
    return {
      svg: kit.disc({ rx: 40, ry: 19, rim: 'rim' }) + (kind === 'worker' ? box : at(-side * 25, 0, fir, 1.2) + at(15, -7, post, .8)),
      creature: [0, 5], lamp: [side * 32, 4], job: [-side * 18, 10], rim: { rx: 40, ry: 19 }, label: 52,
      labelClear: [0, 15, 70, 60],
      front: path('M-25 10H25', 'none', ink, 4) + path('M-25 9H25', 'none', gold, 1.5),
    };
  },
  creature(kit, kind, spot) {
    const coat = kind === 'main' ? ink : kind === 'advisor' ? red : [red, ink, '#1d6d70'][spot.index % 3];
    return path('M-7 0v-10H7V0z', coat, gold) + dot(0, -4, 1, gold)
      + path('M-8-15l-7-4 5 10h20l5-10-7 4Q0-25-8-15', '#78ad54', ink)
      + dot(0, -14, 9, '#aedb69') + path('M-7-12l3 4-3-1m14-3-3 4 3-1', cream)
      + dot(-3, -14, 1.4, ink) + dot(3, -14, 1.4, ink)
      + path('M-9-18l-2-6q11-6 22 0l-2 6Q0-14-9-18', coat, ink)
      + path('M-9-20H9', 'none', gold, 1.4) + dot(0, -22, 2.2, gold);
  },
  ruin(kit) {
    return {
      svg: kit.disc({ rx: 37, ry: 17, top: 'ruin', wall: 'ruinEdge' })
        + path('M-17-22L17 4M-17 4L17-22', 'none', kit.palette.ruinEdge, 5),
      lamp: [29, 1],
    };
  },
  advisor(kit) {
    return {
      svg: kit.disc({ rx: 44, ry: 22, rim: 'rim' }) + at(-26, -4, fir, 1.35)
        + path('M22 2V-37', 'none', ink, 4) + at(22, -38, clock),
      front: kit.openBook(), creature: [0, -2], creatureScale: 1.24, page: [0, 4],
      label: 57, labelClear: [0, 15, 70, 64], lamp: [-32, 8], rim: { rx: 44, ry: 22 },
    };
  },
  path: ({ palette: p }) => [
    { color: p.tie, width: 13, dash: '2 5', cap: 'butt' },
    { color: p.rail, width: 9 }, { color: p.ground, width: 5 },
  ],
  mirror: true,
  crate: () => path('M-11 3v-12h7v4H6l5 8z', red, ink) + path('M-9-7h3v3h-3zM-10 0H8', gold, gold)
    + dot(-6, 4, 3, ink) + dot(3, 4, 3, ink) + dot(-6, 4, 1.6, gold) + dot(3, 4, 1.6, gold),
  blip: (_, direction) => path('M-5-3H5v6H-5z', direction === 'up' ? gold : cream, ink) + dot(2, 0, 1.5, red),
  page: () => path('M-8-5H8V5H-8zM-8-5L0 1 8-5', cream, red),
  work(kit, kind) {
    if (kind === 'think') return at(0, -52, '<g class="ff-spin">' + path('M0-7V0L4 3', 'none', red, 2) + '</g>');
    if (kind === 'read') return at(-30, 8, '<g class="ff-fall">' + kit.openBook() + '</g>');
    if (kind === 'edit') return at(30, 6, '<g class="ff-sway">' + path('M0 0l3-9 9-17 6 3L8-5z', gold, ink) + '</g>');
    return at(44, -58, '<g class="ff-puff">' + dot(0, 1, 5, cream) + dot(-5, -6, 7, cream) + '</g>');
  },
  pile: () => ({
    svg: path('M-46 0H46V7H-46z', red, gold) + dot(-33, 10, 5, ink) + dot(33, 10, 5, ink)
      + dot(-33, 10, 2, gold) + dot(33, 10, 2, gold),
    from: [34, -7], step: [11, 9],
  }),
  piece: (kit, failed) => path('M-5 0v-8H5v8z', failed ? red : '#854325', ink)
    + path('M-3 0v-8m6 0v8m-5-8v-1h4v1', 'none', gold, 1.3) + (failed ? kit.failureMark() : ''),
};
