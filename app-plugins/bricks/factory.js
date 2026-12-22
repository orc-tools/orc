// Each viewport cuts a single part from a local sheet. Positions are the
// bottom centre of a part, in floor units. Source rectangles are in pixels.
const sheets = {
  hall: [new URL('./factory-hall.webp', import.meta.url), 1254, 1254],
  bench: [new URL('./factory-benches.webp', import.meta.url), 1448, 1086],
  crew: [new URL('./factory-crew.webp', import.meta.url), 1774, 887],
};
const part = (sheet, ...crop) => (x, foot, w, h) =>
  `<svg data-ff-sheet="${sheet}" x="${x - w / 2}" y="${foot - h}" width="${w}" height="${h}" viewBox="${crop.join(' ')}" preserveAspectRatio="none" overflow="hidden"></svg>`;

const workshop = part('hall', 0, 0, 1254, 1254);
const plate = part('bench', 26, 84, 336, 245);
const terminals = [426, 786, 1146].map(x => part('bench', x, 48, 252, 286));
const presses = [94, 454, 814].map(x => part('bench', x, 383, 210, 326));
const draftingTable = part('bench', 1118, 369, 274, 344);
const barrier = part('bench', 46, 788, 279, 263);
const pallet = part('bench', 394, 792, 314, 237);
const result = part('bench', 790, 774, 226, 271);
const cross = part('bench', 1152, 774, 231, 271);

const mechanic = part('crew', 98, 1, 300, 439);
const operator = part('crew', 544, 1, 277, 439);
const foreman = part('crew', 984, 1, 300, 439);
const builder = part('crew', 1430, 1, 278, 439);
const red = part('bench', 1152, 774, 231, 123);
const hook = part('crew', 174, 610, 101, 228);
const blue = part('crew', 482, 528, 375, 279);
const gold = part('crew', 969, 527, 282, 270);
const mail = part('crew', 1398, 542, 310, 233);

const facing = (side, markup) => side > 0 ? `<g transform="scale(-1 1)">${markup}</g>` : markup;
const shadow = (x, y, rx, ry) => [1.15, 1, .85].map(scale =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx * scale}" ry="${ry * scale}" fill="#020511" opacity=".24"/>`).join('');
const footprint = (w, h, y) => [1, 2, 4, 6].map(depth =>
  `<path d="M-${w} ${y + depth}l${w} -${h} ${w} ${h} -${w} ${h}Z" fill="#030611" opacity=".16"/>`).join('');
const base = footprint(45, 23, 10) + plate(0, 33, 94, 59);
const paint = (kind, slot) => kind === 'worker' ? [0, 0, 1, 1, 2, 1][slot % 6] : [0, 1, 0, 0, 2, 1, 2][slot % 7];
const job = [0, 21];
const rim = { rx: 43, ry: 21 };
const lamps = { busy: '#ffbf09', ok: '#00dd76', fail: '#ff3028', queued: '#2aaaff', idle: '#8492a5' };

// The first nine places leave a clear belt to the pallet and room between
// the two front rows for their plates. More jobs use the outer rings.
const workshopBox = { left: -94, right: 94, top: -137, bottom: 54 };
const layout = {
  slots: [[-232, -23], [232, -23], [-120, 68], [120, 68], [145, -109],
    [-232, 85], [232, 85], [-74, 178], [74, 178]],
  advisor: { x: -145, y: -109 }, belts: true, pallet: { x: 121, y: -17 },
  workshop: workshopBox, hall: { ...workshopBox, right: 164 },
  station: { left: -46, right: 46, top: -41, bottom: 33 },
  frame: { pad: { top: 64, right: 18, bottom: 60, left: 18 }, most: 2.2 },
  compact: { pad: { top: 110, right: 16, bottom: 57, left: 16 }, most: 1.8 },
  solo: { pad: { top: 67, right: 18, bottom: 45, left: 18 }, most: 3.2 },
};

export default {
  sheets, layout,
  palette: {
    light: { ...lamps, ground: '#dedfe5', top: '#edeef3', wall: '#b8bac4' },
    dark: { ...lamps, ground: '#131a28', top: '#1c2535', wall: '#060a14' },
  },
  ground({ palette: p, mode }) {
    const stud = (x, y) => `<g transform="translate(${x} ${y})">
      <ellipse cy="1.5" rx="2.95" ry="1.9" fill="#000" opacity=".23"/>
      <ellipse cy=".95" rx="2.7" ry="1.7" fill="${p.wall}"/>
      <ellipse rx="2.7" ry="1.65" fill="${p.top}"/>
      <path d="M-2.4 -.55Q-1.3 -1.95 .95 -1.42" fill="none" stroke="#fff" stroke-opacity=".21" stroke-width=".5"/>
    </g>`;
    const scale = mode === 'light' ? .73 : 1;
    return { tile: { width: 14 * scale, height: 9 * scale,
      svg: `<g transform="scale(${scale})">${stud(3.5, 2) + stud(10.5, 6.5)}</g>` } };
  },
  hall() {
    return {
      svg: footprint(87, 46, 8) + workshop(1, 53, 190, 190),
      creature: [-13, 30], creatureScale: 1.37, lamps: [[-76, 0], [57, 8]],
      label: 110, rim: { rx: 88, ry: 44 },
    };
  },
  lamp() {
    // The post inherits the live signal colour from the engine.
    return `<ellipse rx="5.2" ry="2.7" fill="#141722"/>
      <path d="M0 0v-17" stroke="#181925" stroke-width="4.5"/><path d="M-1 0v-16" stroke="#9498a3"/>
      <ellipse cy="-13" rx="4.5" ry="2" fill="#22232a"/>
      <g opacity=".15"><circle class="ff-pulse" cy="-18" r="9"/></g>
      <rect x="-4" y="-23" width="8" height="10" rx="3"/>
      <ellipse cy="-21" rx="3.5" ry="1.5" fill="#fff" opacity=".42"/>
      <path d="M-2 -20v5" stroke="#fff" stroke-width="1.5" opacity=".7"/>`;
  },
  station(kit, kind, { slot, side }) {
    const worker = kind === 'worker';
    const variant = paint(kind, slot);
    const machine = worker
      ? presses[variant](14, 8, 28, 46) + `<g class="ff-bob">${gold(14, -6, 12, 9)}</g>`
      : terminals[variant](14, 12, 34, 37) + `<g class="ff-glow">${gold(7, 10, 11, 9)}</g>`;
    return {
      svg: base + facing(side, shadow(14, 5, 14, 6) + machine),
      creature: [side * 15, 14], lamp: [side * 34, 0], rim, label: 44, job,
      failure: cross(...job, 20, 21),
    };
  },
  creature(kit, kind, spot) {
    const figure = kind === 'main' ? mechanic : kind === 'advisor' ? foreman
      : (kind === 'worker' ? [foreman, builder, mechanic] : [operator, builder, mechanic])[paint(kind, spot.slot)];
    return shadow(0, -1, 10, 3.5) + facing(spot?.side, figure(0, 0, 29, 44));
  },
  advisor() {
    return { svg: base + draftingTable(13, 11, 36, 51), creature: [-15, 13], creatureScale: 1,
      lamp: [-34, 0], label: 46, rim, page: [11, -4] };
  },
  ruin() {
    return { svg: base + barrier(0, 10, 51, 39) };
  },
  path() {
    return [
      { color: '#080b12', width: 13 }, { color: '#89919d', width: 11.5 },
      { color: '#101420', width: 10 }, { color: '#424853', width: 8.5, dash: '1.4 3', cap: 'butt' },
      { color: '#a2aab7', width: 8.5, dash: '.4 4', cap: 'butt' },
    ];
  },
  work(kit, kind) {
    const cargo = { think: gold, read: mail, edit: red, run: blue }[kind];
    const size = kind === 'run' ? 28 : kind === 'edit' ? 18 : 15;
    return `<g class="ff-bob">${cargo(74, -19, size, 16)}</g>`;
  },
  crate: () => result(0, 0, 19, 21),
  blip: (kit, direction) => direction === 'down' ? mail(0, 6, 16, 12) : result(0, 6, 13, 14),
  page: () => mail(0, 6, 16, 12),
  pile() {
    // Stack a layer back to front so each brick hides the joint behind it.
    const places = Array.from({ length: 30 }, (_, i) => {
      const layer = Math.floor(i / 9);
      const [x, y] = [[0, -2], [-1, -1], [1, -1], [-2, 0], [0, 0], [2, 0], [-1, 1], [1, 1], [0, 2]][i % 9];
      return [x * 9, y * 4 + 3 - layer * 8];
    });
    return {
      svg: '<path d="M-48 14l20 -10" stroke="#151821" stroke-width="10"/><path d="M-48 14l20 -10" stroke="#59606a" stroke-width="8" stroke-dasharray="1 3" stroke-linecap="butt"/>' + footprint(36, 13, 11) + pallet(0, 24, 74, 46),
      from: [74, -19], places, hoist: { color: '#191b21', pin: [74, -71], hook: hook(0, -12, 9, 19) },
    };
  },
  piece(kit, failed) {
    return failed ? `<g class="ff-failure">${cross(0, 0, 18, 17)}</g>` : gold(0, 0, 19, 16);
  },
};
