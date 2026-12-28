// The flat stage. Each job cuts a single; the results travel the patch
// cables in road cases and the finished records stack up in their sleeves.
const ink = '#1c0920', gold = '#ffdb24', blue = '#1ee6e7', pink = '#ff2476', cream = '#fff2cf';
const path = (d, fill, stroke = 'none', width = 1) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;
const at = (x, y, art, scale = 1) => `<g transform="translate(${x} ${y}) scale(${scale})">${art}</g>`;
const dot = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const bolt = path('M1-12H9L1-2H7L-6 13-2 2H-8Z', gold, ink, 1.4);
const note = path('M0 0v-14l9 3v5L2-10V0a5 4-10 1 1-2-3Z', blue, ink);
const speaker = path('M-13 0v-54h26V0z', ink, cream, 2)
  + [-14, -40].map(y => dot(0, y, 11, pink) + dot(0, y, 9, '#432957') + dot(0, y, 5, ink)).join('');

function record(kit, radius, label) {
  const grooves = [.54, .72, .86].map(k =>
    `<ellipse rx="${radius * k}" ry="${radius * k / 2}" fill="none" stroke="#72557d"/>`).join('');
  return kit.disc({ rx: radius, ry: radius / 2, side: 6, top: ink, wall: label, rim: cream }) + grooves
    + `<ellipse rx="${radius * .42}" ry="${radius * .21}" fill="${label}"/>`;
}

export default {
  palette: {
    light: { ground: '#ffe6a8', speck: '#edb978', ring: '#941355', link: '#8e1357', post: ink },
    dark: { ground: '#241631', speck: '#45274f', ring: gold, link: blue, post: cream },
  },
  ground({ palette }) {
    return { tile: { width: 56, height: 32, svg: dot(14, 8, 2, palette.speck) + dot(42, 24, 2, palette.speck) } };
  },
  hall(kit) {
    return {
      svg: record(kit, 94, pink) + at(-59, 1, speaker, 1.21) + at(59, 1, speaker, 1.21)
        + path('M-75-66H75V-81H-75Z', ink, pink, 2)
        + [-57, -39, -21, 21, 39, 57].map((x, i) => dot(x, -73, 4, [blue, cream, gold][i % 3])).join('')
        + at(0, -74, bolt, 1.7),
      creature: [0, 0], creatureScale: 1.85, lamps: [[-79, 12], [79, 12]], label: 94,
      labelClear: [0, 35, 164, 124], rim: { rx: 94, ry: 47 },
      front: path('M-38-13H38L30 20H-30Z', ink, blue, 2)
        + [-23, -16, -9, 9, 16, 23].map(x => path(`M${x} 10v${-9 - (x * x) % 12}`, 'none', pink, 3)).join('')
        + at(0, 3, bolt, .9),
    };
  },
  station(kit, kind, { side, index }) {
    const label = [pink, blue, gold][index % 3];
    return {
      svg: record(kit, 42, label) + (kind === 'worker' ? at(-side * 25, -2, speaker, .7) : at(-side * 22, -16, note)),
      creature: [0, 1], lamp: [side * 31, 5], job: [-side * 15, 10], label: 53,
      rim: { rx: 42, ry: 21 }, labelClear: [0, 12, 65, 54],
    };
  },
  creature(kit, kind, spot) {
    const hair = kind === 'main' ? pink : kind === 'advisor' ? gold : [blue, pink, gold][spot.index % 3];
    return path('M-7 0v-13H7V0Z', ink, cream) + path('M-8-15l-8-5 5 10h22l5-10-8 5', '#bce331', ink)
      + dot(0, -15, 9, ink) + dot(0, -15, 8, '#deec1e')
      + path('M-7-17H7l-1 4H1l-1-2-1 2h-5z', ink) + path('M-6-23l-1-7 4 3 4-6 2 6 6-2-4 7z', hair, ink)
      + path('M-4-11l2 2-2 1m8-3-2 2 2 1', cream) + at(0, -4, bolt, .36);
  },
  advisor(kit) {
    return {
      svg: record(kit, 46, gold) + at(27, -3, speaker, .8),
      front: kit.openBook(), creature: [0, -4], creatureScale: 1.27, page: [0, 4], lamp: [-32, 4],
      label: 56, labelClear: [0, 16, 72, 64], rim: { rx: 46, ry: 23 },
    };
  },
  ruin(kit) {
    return { svg: record(kit, 37, '#745d78') + path('M-16-15l17 11-6 7 15 13', 'none', cream, 2), lamp: [29, 2] };
  },
  path: () => [{ color: ink, width: 8 }, { color: blue, width: 2.2 }, { color: gold, width: 5, dash: '3 31' }],
  crate: () => path('M-10 4v-13h20V4zM-10-5h20M-6-9V4M6-9V4', ink, cream, 1.5) + at(0, -2, bolt, .48),
  blip: (_, direction) => direction === 'up' ? at(0, 2, note, .65) : at(0, 0, bolt, .72),
  page: () => path('M-6-8H6V8H-6ZM-4-4H4M-4-1H4M-4 2H1', cream, ink),
  work(kit, kind) {
    if (kind === 'think') return at(-22, -38, '<g class="ff-puff">' + note + '</g>');
    if (kind === 'read') return at(27, -29, '<g class="ff-drift">' + kit.openBook() + '</g>');
    if (kind === 'edit') return at(-31, -24, '<g class="ff-sway">' + path('M-2 0L-6-23H0L2-2Z', gold, ink) + '</g>');
    return at(30, -38, '<g class="ff-spin">' + dot(0, 0, 15, blue) + dot(0, 0, 13, ink) + bolt + '</g>');
  },
  pile: () => ({
    svg: path('M-50-4H50L43 10H-43Z', ink, gold, 2) + path('M-33 4H33', 'none', pink, 3),
    from: [33, -12], step: [11, 9],
  }),
  piece: (kit, failed) => path('M-5 0v-9H5V0Z', failed ? '#b91f31' : blue, ink)
    + (failed ? kit.failureMark() : dot(0, -4.5, 4, ink) + dot(0, -4.5, 1.8, pink)),
};
