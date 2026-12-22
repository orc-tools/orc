// The Factory tab's floor: a run's main agent as the hall in the middle and
// each subagent and Orchestrate worker as a platform round it, drawn flat in
// SVG and tipped back a little, so every piece keeps a short side. What moves
// between them is what the run handed over: blips run out along a station's
// path for each set of instructions, a finished job's crate rides back to the
// hall once the main agent has it, and a station whose agent has closed is
// decommissioned: its crew leaves, its lamp goes out and it stands empty
// until a newer station needs its place. The main agent's own work shows at
// the hall: a drawing for the kind of work under way (thinking, reading,
// editing or running), and a pile beside it that gains a piece for every ten
// tool calls it finishes, a piece holding a failure marked.
// Each run's floor is a town on one map: `travel` slides the view from one
// run's town to the next.
// Theme packages bundle this with a skin (app-plugins/<id>/factory.js);
// app-plugins/README.md documents the skin. The host (ui/js/factory.js) feeds
// it snapshots and drives frames.
import {
  ADVISOR, CLOSED, FINISHED, HALL_RIM, ISLAND_SCALE, ISLAND_STATIONS, STATION_RIM, TILT, TRIP_TIME, fitView, floorPath,
  islandSpots, openingFloor, packetBlips, pathData, pathLength, pathPoint, pileSpot, planFloor, reopened, slotPosition, tripLeft,
  tripMood, tripShift, weathering,
} from './factory-layout.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

const clamp = t => Math.max(0, Math.min(1, t));
const range = (t, a, b) => clamp((t - a) / (b - a));
const smooth = t => t * t * (3 - 2 * t);
const mix = (a, b, t) => a + (b - a) * t;
const back = (t, overshoot = 1.7) => {
  const u = t - 1;
  return 1 + (overshoot + 1) * u * u * u + overshoot * u * u;
};
// Numbers for SVG, to a tenth.
const n = value => Math.round(value * 10) / 10;

// ---------- the skin kit ----------

// The advisor's books, bottom up.
const BOOK_COLOURS = ['#c2553f', '#3f7fa8', '#d9b24a'];
// An evals judge's scales: brass, and darker where the light misses it.
const SCALES_BRASS = '#d9b24a';
const SCALES_SHADE = '#9a7a2a';

// What every palette starts from: the theme's own tokens, so a skin sets only
// what its world changes. The status keys light the lamps.
const BASE_PALETTE = {
  ground: 'color-mix(in srgb, var(--bg) 88%, var(--accent))',
  speck: 'color-mix(in srgb, var(--muted) 32%, transparent)',
  top: 'color-mix(in srgb, var(--panel) 78%, var(--accent))',
  wall: 'color-mix(in srgb, var(--panel) 50%, var(--heading) 22%)',
  rim: 'color-mix(in srgb, var(--accent) 45%, var(--border))',
  hallTop: 'color-mix(in srgb, var(--panel) 70%, var(--accent))',
  hallWall: 'color-mix(in srgb, var(--panel) 40%, var(--heading) 30%)',
  shadow: 'rgba(0, 0, 0, 0.28)',
  post: 'var(--heading)',
  pathEdge: 'color-mix(in srgb, var(--bg) 70%, var(--muted))',
  path: 'color-mix(in srgb, var(--accent) 70%, var(--bg))',
  crate: 'var(--yellow)',
  blip: 'var(--accent)',
  page: '#ffffff',
  pageEdge: 'var(--accent)',
  link: 'var(--accent)',
  light: 'var(--yellow)',
  ruin: 'color-mix(in srgb, var(--bg) 80%, var(--muted))',
  ruinEdge: 'color-mix(in srgb, var(--muted) 70%, var(--bg))',
  cloud: 'color-mix(in srgb, var(--cyan) 22%, #ffffff)',
  creature: 'var(--green)',
  belly: 'color-mix(in srgb, var(--green) 45%, #ffffff)',
  eye: 'var(--heading)',
  busy: 'var(--yellow)',
  ok: 'var(--green)',
  fail: 'var(--red)',
  queued: 'var(--accent)',
  idle: 'var(--muted)',
  wait: 'var(--orange)',
  ring: 'var(--accent)',
  off: 'color-mix(in srgb, var(--muted) 40%, var(--bg))',
  piece: 'var(--cyan)',
  pieceShade: 'color-mix(in srgb, var(--cyan) 55%, var(--bg))',
  mark: 'var(--red)',
  steam: 'color-mix(in srgb, var(--heading) 70%, transparent)',
  spark: 'var(--yellow)',
};

// Reads CSS colours as the page resolves them under `container`, so tokens
// and mixes become plain colours; outside a page they stay as written. Parts
// are drawn as the floor fills, so the probe stays until `done`.
function resolver(container) {
  if (typeof document === 'undefined' || !container) return Object.assign(value => value, { done() {} });
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
  container.append(probe);
  const cache = new Map();
  const read = value => {
    // A skin's literal hex colours already work in SVG. Only values that
    // need the page's CSS should force a style read.
    if (typeof value !== 'string' || value.startsWith('#')) return value;
    if (!cache.has(value)) {
      probe.style.color = '';
      probe.style.color = value;
      cache.set(value, probe.style.color ? getComputedStyle(probe).color : value);
    }
    return cache.get(value);
  };
  read.done = () => probe.remove();
  return read;
}

// The kit every part builder receives: the resolved `palette`, `mode`,
// `reducedMotion`, and helpers that return SVG markup for the shapes the
// floor is made of. Every part is drawn about its own spot on the floor, at
// 0,0, with y down the screen. `resolve` turns CSS colours into plain ones.
export function createKit(skin = {}, { mode = 'dark', reducedMotion = false, resolve = value => value } = {}) {
  // Only colours: a palette made for the old 3D floor also holds numbers.
  const own = Object.fromEntries(Object.entries(skin?.palette?.[mode] || {}).filter(([, value]) => typeof value === 'string'));
  const palette = Object.fromEntries(Object.entries({ ...BASE_PALETTE, ...own }).map(([key, value]) => [key, resolve(value)]));
  const color = value => palette[value] ?? resolve(value);
  const attrs = values => Object.entries(values).filter(([, value]) => value !== null && value !== undefined && value !== false)
    .map(([key, value]) => ` ${key}="${typeof value === 'number' ? n(value) : value}"`).join('');
  const outline = (rim, rimWidth, dash) => attrs({ stroke: rim && color(rim), 'stroke-width': rim && rimWidth, 'stroke-dasharray': dash });
  const kit = {
    palette, mode, reducedMotion, color, attrs, n, TILT,
    // A round platform `rx` across with a side `side` deep and its shadow
    // under it; colours are palette keys or CSS colours.
    disc({ rx = STATION_RIM.rx, ry = rx * 0.53, side = 9, top = 'top', wall = 'wall', rim = null, rimWidth = 1.5, dash = null, shadow = 'shadow' } = {}) {
      return (shadow ? `<ellipse cy="${n(side + 6)}" rx="${n(rx + 5)}" ry="${n(ry + 2)}" fill="${color(shadow)}"/>` : '')
        + `<path d="M${n(-rx)} 0v${n(side)}a${n(rx)} ${n(ry)} 0 0 0 ${n(rx * 2)} 0v${n(-side)}Z" fill="${color(wall)}"/>`
        + `<ellipse rx="${n(rx)}" ry="${n(ry)}" fill="${color(top)}"${outline(rim, rimWidth, dash)}/>`;
    },
    // A square platform turned to a diamond, `rx` from its middle to a side
    // corner, its two front walls `side` deep.
    slab({ rx = 36, ry = rx / 2, side = 9, top = 'top', left = 'wall', right = 'wall', rim = null, rimWidth = 1.5, dash = null, shadow = 'shadow' } = {}) {
      return (shadow ? `<ellipse cy="${n(side + 6)}" rx="${n(rx + 3)}" ry="${n(ry + 2)}" fill="${color(shadow)}"/>` : '')
        + `<polygon points="${n(-rx)},0 0,${n(ry)} 0,${n(ry + side)} ${n(-rx)},${n(side)}" fill="${color(left)}"/>`
        + `<polygon points="0,${n(ry)} ${n(rx)},0 ${n(rx)},${n(side)} 0,${n(ry + side)}" fill="${color(right)}"/>`
        + `<polygon points="${n(-rx)},0 0,${n(ry)} ${n(rx)},0 0,${n(-ry)}" fill="${color(top)}" stroke-linejoin="round"${outline(rim, rimWidth, dash)}/>`;
    },
    // A box seen from its corner, `size` from its middle to a side corner and
    // `height` tall, standing at `x`, `y`: its top in full colour, its sides
    // fainter.
    cube({ size = 7, height = size * 8 / 7, color: fill = 'crate', x = 0, y = 0 } = {}) {
      const c = color(fill);
      const p = list => list.map(([px, py]) => `${n(px + x)},${n(py + y)}`).join(' ');
      const s = size;
      const h = height;
      return `<polygon points="${p([[-s, 0], [0, s / 2], [0, -h + s / 2], [-s, -h]])}" fill="${c}" fill-opacity=".72"/>`
        + `<polygon points="${p([[0, s / 2], [s, 0], [s, -h], [0, -h + s / 2]])}" fill="${c}" fill-opacity=".5"/>`
        + `<polygon points="${p([[-s, -h], [0, -h + s / 2], [s, -h], [0, -h - s / 2]])}" fill="${c}"/>`;
    },
    // A failed batch keeps the same cross in flight and on the pile. A skin
    // with its own red face or band can leave the backing disc off.
    failureMark({ x = 0, y = -5, fill = 'mark', ink = mode === 'dark' ? '#101722' : '#ffffff' } = {}) {
      return `<g transform="translate(${x} ${y})">`
        + (fill ? `<circle r="3.45" fill="${color(fill)}"/>` : '')
        + `<path class="ff-failure" d="M-1.65-1.65l3.3 3.3m0-3.3l-3.3 3.3" stroke="${color(ink)}" stroke-width="1.35" stroke-linecap="round"/></g>`;
    },
    // A soft shadow on the ground.
    shadow(rx, ry = rx * 0.5, y = 0) {
      return `<ellipse cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${palette.shadow}"/>`;
    },
    // The advisor's stack of three books, its foot at `x`, `y`, and the book
    // open in front of it.
    books({ x = 22, y = 3 } = {}) {
      return BOOK_COLOURS.map((colour, index) => kit.cube({ size: 10, height: 5, color: colour, x, y: y - index * 6 })).join('');
    },
    // An evals judge's set of scales, its foot at `x`, `y`: one shared
    // drawing, like the advisor's books, that every theme's hall carries.
    scales({ x = 0, y = 0 } = {}) {
      const at = (px, py) => `${n(px + x)} ${n(py + y)}`;
      const pan = side => `<path d="M${at(side - 8, -13)}a8 4.5 0 0 0 16 0Z" fill="${SCALES_BRASS}"/>`
        + `<path d="M${at(side, -27)}L${at(side - 7, -13)}M${at(side, -27)}L${at(side + 7, -13)}" stroke="${SCALES_SHADE}" stroke-width="1"/>`;
      return `<ellipse cx="${n(x)}" cy="${n(y + 1)}" rx="10" ry="3.6" fill="${SCALES_SHADE}"/>`
        + `<path d="M${at(0, 0)}V${n(y - 30)}" stroke="${SCALES_BRASS}" stroke-width="3" stroke-linecap="round"/>`
        + `<path d="M${at(-19, -27)}H${n(x + 19)}" stroke="${SCALES_BRASS}" stroke-width="2.4" stroke-linecap="round"/>`
        + `<circle cx="${n(x)}" cy="${n(y - 31)}" r="2.6" fill="${SCALES_BRASS}"/>` + pan(-19) + pan(19);
    },
    openBook() {
      return '<polygon points="-11,8 2,3 2,15 -11,20" fill="#fff"/><polygon points="2,3 15,8 15,20 2,15" fill="#e9e4d4"/>'
        + '<path d="M-8 11l7 -2.7M-8 15l7 -2.7M5 8.5l7 2.7M5 12.5l7 2.7" stroke="#9a9484" stroke-width="1"/>';
    },
    // A Persistent run's standing brass hourglass, its foot at `x`, `y`.
    // The engine layers live sand paths inside `glass` and draws `frame` over them.
    hourglass({ x = 0, y = 0 } = {}) {
      const at = (px, py) => `${n(px + x)} ${n(py + y)}`;
      return {
        back: `<ellipse cx="${n(x)}" cy="${n(y + 1.5)}" rx="10" ry="3.8" fill="${SCALES_SHADE}" opacity=".7"/>`
          + `<ellipse cx="${n(x)}" cy="${n(y)}" rx="8.8" ry="3.1" fill="${SCALES_BRASS}" stroke="${SCALES_SHADE}" stroke-width="1"/>`
          + `<path d="M${at(-6.4, -1)}C${at(-6.4, -9)} ${at(-1.3, -13)} ${at(-1.3, -15)}C${at(-1.3, -17)} ${at(-6.4, -21)} ${at(-6.4, -29)}H${n(x + 6.4)}C${at(6.4, -21)} ${at(1.3, -17)} ${at(1.3, -15)}C${at(1.3, -13)} ${at(6.4, -9)} ${at(6.4, -1)}Z" fill="${palette.steam}" fill-opacity=".22" stroke="${SCALES_BRASS}" stroke-width="1.1" stroke-linejoin="round"/>`,
        front: `<path d="M${at(-7.8, 0)}V${n(y - 30)}M${at(7.8, 0)}V${n(y - 30)}" stroke="${SCALES_SHADE}" stroke-width="1.8" stroke-linecap="round"/>`
          + `<ellipse cx="${n(x)}" cy="${n(y - 30)}" rx="8.8" ry="3.1" fill="${SCALES_BRASS}" stroke="${SCALES_SHADE}" stroke-width="1"/>`
          + `<circle cx="${n(x)}" cy="${n(y - 32.5)}" r="2.1" fill="${SCALES_BRASS}"/>`,
      };
    },
  };
  return kit;
}

// ---------- the stock parts ----------

// The parts a skin leaves out: a plain floor in the theme's own colours, with
// a round-headed worker at every platform.
export const stock = {
  palette: { light: {}, dark: {} },
  ground(kit) {
    const dots = [[40, 60, 3], [210, 30, 2], [330, 150, 3.4], [120, 220, 2.4], [280, 290, 2], [380, 330, 3], [60, 340, 2.6]];
    return { tile: { width: 420, height: 380, svg: dots.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${kit.palette.speck}"/>`).join('') } };
  },
  hall(kit) {
    const p = kit.palette;
    return {
      svg: kit.disc({ rx: HALL_RIM.rx, ry: HALL_RIM.ry, side: 12, top: 'hallTop', wall: 'hallWall', rim: 'rim' })
        + `<polygon points="-6,-4 26,12 26,-26 -6,-42" fill="${p.hallWall}"/>`
        + `<polygon points="26,12 58,-4 58,-42 26,-26" fill="${p.wall}"/>`
        + `<polygon points="-6,-42 26,-26 58,-42 26,-58" fill="${p.top}" stroke="${p.rim}" stroke-width="1.5" stroke-linejoin="round"/>`
        + `<rect x="31" y="-24" width="8" height="10" rx="1.5" fill="${p.light}" opacity=".85"/>`
        + `<rect x="44" y="-30" width="8" height="10" rx="1.5" fill="${p.light}" opacity=".6"/>`,
      creature: [-34, 10], lamps: [[-78, -2], [80, -2]], label: 72, rim: HALL_RIM,
    };
  },
  station(kit) {
    return { svg: kit.disc({ rim: 'rim' }), creature: [-3, -4], lamp: [21, -5], job: [-20, 10], label: 46, rim: STATION_RIM };
  },
  creature(kit) {
    const p = kit.palette;
    return `<ellipse cy="-6" rx="9" ry="8" fill="${p.creature}"/>`
      + `<ellipse cy="-3" rx="5.5" ry="3.6" fill="${p.belly}"/>`
      + `<circle cx="-3.2" cy="-9" r="1.5" fill="${p.eye}"/><circle cx="3.2" cy="-9" r="1.5" fill="${p.eye}"/>`;
  },
  ruin(kit) {
    return { svg: kit.disc({ top: 'ruin', wall: 'ruinEdge', rim: 'ruinEdge', dash: '4 4' }) };
  },
  advisor(kit) {
    return {
      svg: kit.disc({ rx: 42, ry: 22, side: 10, rim: 'ring', rimWidth: 2 })
        + kit.books({ y: 4 }),
      front: kit.openBook(),
      creature: [-6, -6], creatureScale: 1.35, lamp: [-30, -2], page: [2, 2], label: 58, rim: { rx: 42, ry: 22 },
    };
  },
  crate(kit) {
    return kit.cube({ size: 7, color: 'crate' });
  },
  blip(kit, direction) {
    const p = kit.palette;
    return `<circle r="${direction === 'down' ? 3 : 2.6}" fill="${direction === 'down' ? p.blip : p.crate}" stroke="${p.ground}" stroke-width="1"/>`;
  },
  page(kit) {
    const p = kit.palette;
    return `<polygon points="-6,1 2,-4 7,0 -1,5" fill="${p.page}" stroke="${p.pageEdge}" stroke-width="1"/>`;
  },
  // The main agent's work, over the hall: smoke from the chimney for
  // commands, pages drawn in at the door for reading, sparks on the roof for
  // editing and thought bubbles for thinking. `hall` is the hall part, so its
  // `top` ([x, y], where the work rises from) places them.
  work(kit, kind, hall) {
    const p = kit.palette;
    const [x, y] = hall?.top || [26, -58];
    const at = (dx, dy) => `translate(${n(x + dx)} ${n(y + dy)})`;
    if (kind === 'run') {
      return `<rect x="${n(x + 14)}" y="${n(y - 2)}" width="7" height="12" rx="1" fill="${p.hallWall}"/>`
        + [0, 1, 2].map(index => `<g transform="${at(17.5, -4)}"><circle class="ff-puff" r="${4 + index}" fill="${p.steam}" style="animation-delay: ${n(-index * 0.85)}s"/></g>`).join('');
    }
    if (kind === 'read') {
      return [0, 1, 2].map(index => `<g transform="${at(-44 + index * 8, 34 - index * 4)}"><g class="ff-fall" style="animation-delay: ${n(-index * 0.6)}s">${stock.page(kit)}</g></g>`).join('');
    }
    if (kind === 'edit') {
      return [[-8, -4], [6, -10], [16, 0], [-2, -14]].map(([dx, dy], index) => `<g transform="${at(dx, dy)}"><path class="ff-flick" d="M0 -4L1 -1L4 0L1 1L0 4L-1 1L-4 0L-1 -1Z" fill="${p.spark}" style="animation-delay: ${n(-index * 0.27)}s"/></g>`).join('');
    }
    return [[-10, -8, 2.2], [-4, -16, 3.2], [6, -26, 5]].map(([dx, dy, r], index) => `<g transform="${at(dx, dy)}"><circle class="ff-pulse" r="${r}" fill="${p.page}" stroke="${p.pageEdge}" stroke-width="1" style="animation-delay: ${n(-index * 0.4)}s"/></g>`).join('');
  },
  // The ground the main agent's pile stands on, about its own middle and no
  // bigger than PILE_GROUND, where the engine stands it beside the hall;
  // `from`, where each piece leaves the hall; and `step`, how far apart
  // pieces stand across and up a row.
  pile(kit, hall) {
    const p = kit.palette;
    return {
      svg: kit.shadow(52, 8, 10) + kit.disc({ rx: 50, ry: 12, side: 5, rim: 'rim', shadow: null })
        + `<path d="M-44 3Q0 16 44 3M-23 2L-18 9M23 2L18 9" stroke="${p.rim}" stroke-width="1.5" fill="none"/>`,
      from: hall?.top || [26, -58], step: [11.2, 9.6],
    };
  },
  // The label sits on the front of the box so the next row leaves it clear.
  piece(kit, failed) {
    const p = kit.palette;
    return `<path d="M-5-8l2-2h8v8L3 0h-8Z" fill="${p.pieceShade}" stroke="${p.post}" stroke-width=".65"/>`
      + `<path d="M-5-8h8v8h-8Z" fill="${p.piece}"/><path d="M-5-8l2-2h8L3-8Z" fill="${p.page}" opacity=".65"/>`
      + (failed ? kit.failureMark({ x: -1, y: -4 })
        : `<path d="M1-10l-2 2v3.4" fill="none" stroke="${p.pieceShade}" stroke-width="2.4"/>`);
  },
  path(kit) {
    const p = kit.palette;
    return [{ color: p.pathEdge, width: 11 }, { color: p.path, width: 5, dash: '.1 11' }];
  },
};

// ---------- the engine ----------

// A station rises in over RISE and sinks away over SINK. A finished job's
// crate pops up over POP and drops into the hall over DROP.
const RISE = 0.75;
const SINK = 0.6;
const POP = 0.45;
const DROP = 0.45;
// A closed station stands lit this long, then is decommissioned: whoever
// worked it leaves over VACATE, its lamp goes out over POWER_DOWN, and it
// turns to its empty look over FOLD.
const DWELL = 6;
const VACATE = 0.5;
const POWER_DOWN = 0.35;
const FOLD = 0.7;
// The weathering a decommissioned station gets when nothing says how long
// ago it closed.
const UNKNOWN_WEATHER = 0.5;
// Blips of one hand-off follow each other this far apart, and a snapshot
// that brings several messages at once sends this many trains.
const BLIP_GAP = 0.13;
const BURST = 3;
// How far zooming scales the framing: out to 1 / 1.5 of it, in to 2.5 times.
const ZOOM_OUT = 1 / 1.5;
const ZOOM_IN = 2.5;
// Picking a piece brings the view in on it this much, the camera's fly-in of
// old.
const FOCUS_ZOOM = 1.7;
// The advisor rises in over ADVISOR_ARRIVE, a page leaves the hall every
// PAGE_EVERY or so while it reads and drifts for PAGE_FLIGHT, its answer's
// light takes ADVISOR_LIGHT to reach the hall, and it is gone ADVISOR_LEAVE
// after that.
const ADVISOR_ARRIVE = 0.9;
const ADVISOR_LIGHT = 1.2;
const ADVISOR_LEAVE = 0.8;
const PAGE_EVERY = 0.85;
const PAGE_FLIGHT = 1.9;
const PAGES_MAX = 10;
// The drawing the hall wears for each kind of work the main agent does, by
// the kind the feed names (run_waterfall.NOW_KIND, plus `think`).
const WORK_EFFECT = { think: 'think', read: 'read', search: 'read', edit: 'edit', command: 'run', tool: 'run', agent: 'think' };
const WORK_EFFECTS = ['think', 'read', 'edit', 'run'];
// The pile beside the hall holds at most PILE_MAX pieces. A new piece flies
// from the hall to its place over ARRIVE, the next ARRIVE_GAP after it; a
// snapshot that brings more than ARRIVALS_MAX at once stands the rest at
// once. One that comes when the pile is full flies to its top and is gone.
const PILE_MAX = 30;
const PILE_ROWS = [8, 7, 6, 5, 4];
const ARRIVE = 0.9;
const ARRIVE_GAP = 0.35;
const ARRIVALS_MAX = 3;
// The room a piece of the pile takes from its foot, which the labels keep off.
const PIECE_BOX = { w: 13, h: 14 };
// The palette key that lights a station's lamp in each state, and the hall's.
const STATION_LAMP = { queued: 'queued', running: 'busy', ready: 'ok', done: 'ok', failed: 'fail', stopped: 'idle', unknown: 'idle' };
// An island's hall lamps say where its candidate has got to: orange while it
// waits on you. A candidate that has not started or has stopped stands unlit.
const ISLAND_LAMP = { queued: 'queued', running: 'busy', waiting: 'wait', ready: 'ok', done: 'ok', failed: 'fail', stopped: 'idle' };
const ISLAND_UNLIT = new Set(['queued', 'stopped', 'unknown']);
// While the judge writes its report, each settled candidate's result rides
// in to it along its path, one crate every RIDE_EVERY seconds.
const RIDE_EVERY = 4.5;
// Where the judge's scales stand on its hall, unless the skin's hall says.
const SCALES_SPOT = [46, 24];
// The order an island fills its first ring: its far side and front first,
// and last the side facing the judge, where its path comes in.
const ISLAND_SLOTS = [0, 2, 3, 4, 1];
const HALL_LAMP = { working: 'busy', waiting: 'wait', idle: 'idle', done: 'off', stopped: 'idle' };
// The room the view keeps clear round the floor on screen: labels stand over
// the pieces.
const PAD = { top: 70, right: 52, bottom: 22, left: 52 };
// Each piece's extent about its spot, for framing.
const HALL_BOX = { left: -112, right: 112, top: -96, bottom: 62 };
const STATION_BOX = { left: -50, right: 50, top: -64, bottom: 34 };
const ADVISOR_BOX = { left: -58, right: 58, top: -74, bottom: 38 };
// An island, its hall and its first ring of stations at ISLAND_SCALE.
const ISLAND_BOX = { left: -205, right: 205, top: -92, bottom: 96 };
// Where a pick lands on an island: most of it, stations included.
const ISLAND_PICK = { rx: 176, ry: 74 };
// How far a cloud agent's platform floats over its cloud.
const CLOUD_LIFT = 10;

// Motion runs only on a piece at work (`is-working`), and never with reduced
// motion. A skin marks the parts that move with these classes.
const STYLE = `
.ff-floor * { pointer-events: none; }
.ff-floor:not(.ff-still) .is-working .ff-articulated { --ff-motion: ease-in-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-bob { animation: ff-bob 2.2s ease-in-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-glow { animation: ff-glow 1.7s ease-in-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-pulse { animation: ff-pulse 1.7s ease-in-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-rise { animation: ff-rise 2.4s ease-in infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-puff { animation: ff-puff 2.6s ease-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-fall { animation: ff-fall 1.8s ease-in infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-flick { animation: ff-flick 1.1s ease-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-spin { animation: ff-spin 3s linear infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-sway { animation: ff-sway 1.2s ease-in-out infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-blink { animation: ff-blink .9s step-end infinite var(--ff-delay, 0s); }
.ff-floor:not(.ff-still) .is-working .ff-drift { animation: ff-drift 2.4s ease-in-out infinite var(--ff-delay, 0s); }
.ff-puff, .ff-flick, .ff-spin { transform-box: fill-box; transform-origin: center; }
.ff-sway { transform-box: fill-box; transform-origin: 50% 100%; }
@keyframes ff-bob { 50% { transform: translateY(-2.5px); } }
@keyframes ff-glow { 50% { opacity: .5; } }
@keyframes ff-pulse { 50% { opacity: .35; } }
@keyframes ff-rise { 0% { transform: translateY(0); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateY(-14px); opacity: 0; } }
@keyframes ff-puff { 0% { transform: translateY(0) scale(.5); opacity: 0; } 20% { opacity: .9; } 100% { transform: translateY(-22px) scale(1.4); opacity: 0; } }
@keyframes ff-fall { 0% { transform: translate(-10px, -18px); opacity: 0; } 30% { opacity: 1; } 85% { opacity: 1; } 100% { transform: translate(0, 0); opacity: 0; } }
@keyframes ff-flick { 0% { transform: scale(.3); opacity: 0; } 25% { transform: scale(1.2); opacity: 1; } 60%, 100% { transform: scale(.6); opacity: 0; } }
@keyframes ff-spin { to { transform: rotate(360deg); } }
@keyframes ff-sway { 0%, 100% { transform: rotate(-12deg); } 50% { transform: rotate(12deg); } }
@keyframes ff-blink { 50% { opacity: .25; } }
@keyframes ff-drift { 50% { transform: translateX(4px); } }
`;

const makeNode = (name, attributes = {}, markup = '') => {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined) node.setAttribute(key, typeof value === 'number' ? String(n(value)) : value);
  }
  if (markup) node.innerHTML = markup;
  return node;
};

// Writes an attribute only when it changes, so a still floor costs no paint.
const setAttr = (node, name, value) => {
  if (node._ffAttrs?.[name] === value) return;
  (node._ffAttrs ||= {})[name] = value;
  node.setAttribute(name, value);
};
const place = (node, x, y, scale = 1, extra = '') => setAttr(node, 'transform',
  `translate(${n(x)} ${n(y)})${Math.abs(scale - 1) > 1e-3 ? ` scale(${Math.max(0.001, Math.round(scale * 1000) / 1000)})` : ''}${extra}`);
// Turns a crate or blip drawn facing right to face the way it goes, for a
// skin that asks (`mirror: true`).
const facing = (mirror, angle) => (mirror && Math.cos(angle) < 0 ? ' scale(-1 1)' : '');
const fade = (node, opacity) => setAttr(node, 'opacity', opacity >= 0.999 ? '1' : String(Math.round(Math.max(0, opacity) * 1000) / 1000));
const showNode = (node, shown) => setAttr(node, 'display', shown ? 'inline' : 'none');

let floors = 0;

// Where each of the pile's pieces stands, from the pile's spot: the skin's
// own `places`, or rows of PILE_ROWS from the bottom up, `step` apart, each
// filled from its middle out so a row half full still stands balanced.
export function pilePlaces(made = {}) {
  if (Array.isArray(made.places) && made.places.length >= PILE_MAX) return made.places.slice(0, PILE_MAX);
  const [dx, dy] = Array.isArray(made.step) ? made.step : [11, 10];
  return PILE_ROWS.flatMap((count, row) => Array.from({ length: count }, (_, index) => index - (count - 1) / 2)
    .sort((a, b) => Math.abs(a) - Math.abs(b) || a - b)
    .map(offset => [offset * dx, -row * dy]));
}

export function createFactory(container, skin = {}, options = {}) {
  const mode = options.mode === 'light' || options.mode === 'dark' ? options.mode
    : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  const reducedMotion = !!options.reducedMotion;
  const layout = skin?.layout;
  const advisorSpot = layout?.advisor || ADVISOR;
  // Resolve local sprite sheets once per floor. Parts only name a sheet
  // and crop it with a nested SVG viewport, never supplying a link.
  const sheets = new Map();
  for (const [key, [url, w, h]] of Object.entries(skin?.sheets || {})) {
    if (url instanceof URL && url.origin === location.origin && url.pathname.endsWith('.webp')) {
      sheets.set(key, makeNode('image', { href: url.href, width: w, height: h }));
    }
  }
  function svgNode(name, attributes, markup) {
    const node = makeNode(name, attributes, markup);
    if (sheets.size && markup?.includes('data-ff-sheet')) {
      for (const frame of node.querySelectorAll('svg[data-ff-sheet]')) {
        const sheet = sheets.get(frame.dataset.ffSheet);
        if (sheet) frame.append(sheet.cloneNode());
      }
    }
    return node;
  }
  // Each part from the skin, or the stock one where the skin has none or
  // what it draws is not SVG, as from a skin made for the old 3D floor.
  const drawn = {
    ground: made => typeof made?.tile?.svg === 'string', path: Array.isArray,
    hall: made => typeof made?.svg === 'string', station: made => typeof made?.svg === 'string',
    ruin: made => typeof made?.svg === 'string', advisor: made => typeof made?.svg === 'string',
    pile: made => typeof made?.svg === 'string',
  };
  const part = name => (...args) => {
    if (typeof skin?.[name] === 'function') {
      try {
        const made = skin[name](...args);
        if ((drawn[name] || (value => typeof value === 'string'))(made)) return made;
      } catch {
        // Drawn by the stock part below.
      }
    }
    return stock[name](...args);
  };
  const resolve = resolver(container);
  const kit = createKit(skin, { mode, reducedMotion, resolve });
  const p = kit.palette;
  const lampColor = key => p[key] || p.idle;
  const id = `ff${++floors}`;

  const canvas = svgNode('svg', { class: `factory-floor ff-floor${reducedMotion ? ' ff-still' : ''}`, 'aria-hidden': 'true' });
  canvas.append(svgNode('style', {}, STYLE));
  const tile = part('ground')(kit).tile;
  const defs = svgNode('defs');
  defs.append(svgNode('pattern', { id: `${id}-ground`, width: tile.width, height: tile.height, patternUnits: 'userSpaceOnUse' }, tile.svg));
  canvas.append(defs);
  // The view: everything on the floor, slid and scaled as one.
  const viewLayer = svgNode('g', { class: 'ff-view' });
  viewLayer.append(svgNode('rect', { x: -40000, y: -40000, width: 80000, height: 80000, fill: `url(#${id}-ground)` }));
  canvas.append(viewLayer);
  container.prepend(canvas);
  // Behind the floor: the skin's own backdrop, a CSS background such as the
  // theme's sky, or else its ground colour.
  const backdrop = typeof skin?.backdrop === 'function' ? skin.backdrop(kit) : null;
  container.style.setProperty('--factory-stage-bg', typeof backdrop === 'string' && backdrop ? backdrop : p.ground);

  const hallPart = part('hall')(kit);
  const hallRim = hallPart.rim || HALL_RIM;
  const pallet = layout?.pallet || pileSpot(hallRim);
  const pathLayers = part('path')(kit);
  const mirror = skin?.mirror === true;

  // ---------- pieces ----------

  function makeTown() {
    const root = svgNode('g', { class: 'ff-town' });
    const paths = svgNode('g', { class: 'ff-paths' });
    const pieces = svgNode('g', { class: 'ff-pieces' });
    const moving = svgNode('g', { class: 'ff-moving' });
    if (layout?.belts) root.append(paths, moving, pieces);
    else root.append(paths, pieces, moving);
    viewLayer.append(root);
    return { root, paths, pieces, moving };
  }

  // Stands a piece in front of everything further back on the floor.
  function stand(town, node, y) {
    node._ffY = y;
    const ahead = [...town.pieces.children].find(other => other._ffY > y);
    town.pieces.insertBefore(node, ahead || null);
  }

  // Lamps on posts whose feet stand at `spots`; their halos glow while the
  // piece works.
  function makeLamps(spots, post) {
    const group = svgNode('g', { class: 'ff-lamps' });
    const halos = [];
    const bulbs = [];
    for (const [x, y] of spots) {
      if (typeof skin?.lamp === 'function') {
        const bulb = svgNode('g', {}, skin.lamp(kit));
        place(bulb, x, y);
        group.append(bulb);
        bulbs.push(bulb);
        continue;
      }
      group.append(svgNode('path', { d: `M${n(x)} ${n(y)}v-19`, stroke: post, 'stroke-width': 2, 'stroke-linecap': 'round' }));
      const halo = svgNode('circle', { class: 'ff-glow', cx: x, cy: y - 22, r: 8, opacity: '0.22' });
      const bulb = svgNode('circle', { cx: x, cy: y - 22, r: 4.2 });
      group.append(halo, bulb);
      halos.push(halo);
      bulbs.push(bulb);
    }
    return { group, halos, bulbs };
  }

  function lightLamps(lamps, colour, lit) {
    for (const halo of lamps.halos) {
      setAttr(halo, 'fill', colour);
      showNode(halo, lit);
    }
    for (const bulb of lamps.bulbs) setAttr(bulb, 'fill', colour);
  }

  function makeCreature(kind, spot, [x, y], scale = 1) {
    const holder = svgNode('g', { class: 'ff-creature' });
    place(holder, x, y, scale);
    holder.append(svgNode('g', { class: skin?.articulated ? 'ff-articulated' : 'ff-bob' }, part('creature')(kit, kind, spot)));
    return holder;
  }

  const makeRing = rim => svgNode('ellipse', { class: 'ff-ring', rx: rim.rx + 6, ry: rim.ry + 5, fill: 'none', 'stroke-width': 2, display: 'none' });

  let town = makeTown();
  const hall = (() => {
    const root = svgNode('g', { class: 'ff-hall', 'data-station': 'main', style: '--ff-delay: -0.9s' });
    const body = svgNode('g');
    const ring = makeRing(hallRim);
    const lamps = makeLamps(hallPart.lamps || [], p.post);
    body.append(svgNode('g', {}, hallPart.svg), ring, lamps.group);
    if (hallPart.creature) body.append(makeCreature('main', null, hallPart.creature, hallPart.creatureScale ?? 1.5));
    if (hallPart.front) body.append(svgNode('g', {}, hallPart.front));
    const [sx, sy] = hallPart.scales || SCALES_SPOT;
    const scales = svgNode('g', { class: 'ff-scales', display: 'none' }, kit.scales({ x: sx, y: sy }));
    body.append(scales);
    const [hx, hy] = hallPart.hourglass || hallPart.scales || SCALES_SPOT;
    const hgParts = kit.hourglass();
    const hgRoot = svgNode('g', { class: 'ff-hourglass', display: 'none' });
    place(hgRoot, hx, hy);
    const hgTop = svgNode('path', { fill: p.busy });
    const hgStream = svgNode('path', { class: 'ff-pulse', d: 'M0 -15.2V-5.5', stroke: p.busy, 'stroke-width': 1.2, 'stroke-dasharray': '1.5 1.4', display: 'none' });
    const hgBottom = svgNode('path', { fill: p.busy });
    hgRoot.append(svgNode('g', {}, hgParts.back), hgTop, hgStream, hgBottom, svgNode('g', {}, hgParts.front));
    body.append(hgRoot);
    const hourglass = { root: hgRoot, top: hgTop, stream: hgStream, bottom: hgBottom, key: '' };
    const arcRx = hallRim.rx + 16;
    const arcRy = hallRim.ry + 10;
    const arcCy = 7;
    const arcRoot = svgNode('g', { class: 'ff-limit-arc', display: 'none' });
    const arcTrack = svgNode('ellipse', { cx: 0, cy: arcCy, rx: arcRx, ry: arcRy, fill: 'none', 'stroke-opacity': '.28', 'stroke-width': 2.5, 'stroke-dasharray': '4 5' });
    const arcFill = svgNode('path', { fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round' });
    const arcTip = svgNode('g', { display: 'none' });
    const arcTipOuter = svgNode('circle', { r: 4 });
    const arcTipInner = svgNode('circle', { r: 1.8, fill: '#e0e5e2' });
    arcTip.append(arcTipOuter, arcTipInner);
    arcRoot.append(arcTrack, arcFill, arcTip);
    body.append(arcRoot);
    const limitArc = { root: arcRoot, track: arcTrack, fill: arcFill, tip: arcTip, tipOuter: arcTipOuter, rx: arcRx, ry: arcRy, cy: arcCy, key: '' };
    // The main agent's work, one drawing for each kind, shown while it does it.
    const work = new Map(WORK_EFFECTS.map(kind => [kind, svgNode('g', { class: 'ff-work', 'data-work': kind, display: 'none' },
      part('work')(kit, kind, hallPart))]));
    body.append(...work.values());
    root.append(body);
    return { root, body, ring, lamps, scales, hourglass, limitArc, work };
  })();
  // The pile stands with the hall, so it travels with it, where no early
  // station's path runs.
  const pilePart = part('pile')(kit, hallPart);
  const pieceMarkup = [false, true].map(failed => part('piece')(kit, failed));
  const pile = (() => {
    const { x, y } = pallet;
    const root = svgNode('g', { class: 'ff-pile', display: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    place(root, x, y);
    const pieces = svgNode('g');
    const flying = svgNode('g');
    root.append(svgNode('g', {}, pilePart.svg), pieces, flying);
    hall.root.append(root);
    const [fx, fy] = pilePart.from || [0, -30];
    return { root, pieces, flying, from: { x: fx - x, y: fy - y }, placed: [], arrivals: [], batches: null, places: pilePlaces(pilePart) };
  })();
  // The hook stays on the hall even when a run has no batch history.
  const hoist = pilePart.hoist;
  const hook = hoist && svgNode('g', { class: 'ff-hook' }, hoist.hook);
  const cable = hoist && svgNode('path', { stroke: hoist.color || p.post, 'stroke-width': 1.4, fill: 'none' });
  if (hoist) hall.root.append(cable, hook);
  function moveHook(x, y) {
    const [px, py] = hoist.pin;
    place(hook, x, y);
    setAttr(cable, 'd', `M${px - 1.6} ${py}L${n(x - 1.6)} ${n(y - 27)}m3.2 0L${px + 1.6} ${py}`);
  }
  stand(town, hall.root, 0);

  const stations = new Map();
  const leaving = new Set();
  const retired = new Set();
  const gone = new Set();
  const packets = [];
  const deliveries = [];
  const pages = [];
  let floorPlan = new Map();
  let waiting = 0;
  let delivered = 0;
  let main = { state: 'idle' };
  let advisor = null;
  let now = 0;
  let last = null;
  let primed = false;
  let hallPulse = -10;
  let highlighted = null;
  let focused = null;
  let disposed = false;
  let built = { worker: 0, subagent: 0 };
  let trip = null;
  let width = 0;
  let height = 0;

  // CSS keeps the crew working. Moving the camera changes one transform
  // and the labels, without walking every station and its lamps again.
  let movingView = false;
  let nextPieces = 0;
  function requestView() {
    if (options.requestFrame) {
      // Start a new movement at the input, even after a long sleep.
      // Manually driven floors keep their own render clock.
      now = performance.now() / 1000;
      if (!movingView && last !== null) last = now;
      options.requestFrame();
    }
    movingView = true;
  }
  function invalidate() {
    nextPieces = 0;
    requestView();
  }

  // The view: the floor point at the middle of the pane and its scale. `pan`
  // slides it from the framing (in floor units) and `zoom` scales it.
  const view = { x: 0, y: 0, scale: 1, set: false };
  const pan = { x: 0, y: 0, grab: null, homing: null };
  const zoom = { goal: 1 };

  // The path along `route`, drawn in the skin's layers, unseen until faded in.
  const trail = (route, opacity = 0) => svgNode('g', { fill: 'none', opacity: String(opacity) }, pathLayers.map(layer =>
    `<path d="${pathData(route)}" stroke="${layer.color}" stroke-width="${layer.width}" stroke-linecap="${layer.cap || 'round'}"${layer.dash ? ` stroke-dasharray="${layer.dash}"` : ''}${layer.opacity !== undefined ? ` stroke-opacity="${layer.opacity}"` : ''}/>`).join(''));

  function makeStation(agentId, agent, slot, initial) {
    const { x: sx, y: sy, ring: ringIndex } = slotPosition(slot);
    const [x, y] = layout?.slots?.[slot] || [sx, sy];
    const side = x < 0 ? -1 : 1;
    const kind = agent.kind === 'worker' ? 'worker' : 'subagent';
    const spot = { slot, side, ring: ringIndex, index: built[kind]++ };
    const made = part('station')(kit, kind, spot);
    const rim = made.rim || STATION_RIM;
    const root = svgNode('g', { class: 'ff-station', 'data-station': agentId, style: `--ff-delay: ${n(-((slot * 0.37) % 2.2))}s` });
    place(root, x, y);
    const body = svgNode('g');
    const cloud = svgNode('g', { display: 'none' }, `<ellipse cx="-14" cy="${CLOUD_LIFT + 9}" rx="22" ry="9" fill="${p.cloud}"/>`
      + `<ellipse cx="12" cy="${CLOUD_LIFT + 11}" rx="24" ry="10" fill="${p.cloud}"/><ellipse cy="${CLOUD_LIFT + 4}" rx="20" ry="9" fill="${p.cloud}"/>`);
    const live = svgNode('g', { class: 'ff-live' }, made.svg);
    const ring = makeRing(rim);
    const lamps = makeLamps([made.lamp || [21, -5]], p.post);
    const creature = makeCreature(kind, spot, made.creature || [0, -4]);
    // What stands in front of whoever works there goes with the station's own drawing.
    const front = made.front ? svgNode('g', { class: 'ff-front' }, made.front) : null;
    const failure = made.failure ? svgNode('g', { class: 'ff-station-failure' }, made.failure) : null;
    body.append(live, ring, lamps.group, creature);
    if (failure) body.append(failure);
    if (front) body.append(front);
    root.append(cloud, body);
    stand(town, root, y);
    const route = floorPath({ x, y }, { hall: hallRim, station: rim });
    const path = trail(route);
    town.paths.append(path);
    const record = {
      id: agentId, slot, kind: agent.kind, spot, x, y, made, rim, root, body, live, front, failure, ring, lamps, creature, cloud, path, route,
      length: pathLength(route), ruin: null, parcel: null, cloudy: false,
      state: agent.state, born: !initial && !reducedMotion ? now : -Infinity, sinkAt: null, failedAt: null, doneAt: null,
      // `closedAt` starts the wait before the station is decommissioned and
      // `offAt` its power-down (-Infinity when it was so before the floor
      // opened).
      closedAt: null, offAt: null, derelict: false, weathered: 0, endedAt: null,
      sent: agent.sent?.packets || 0, sentBytes: agent.sent?.bytes || 0,
    };
    stations.set(agentId, record);
    return record;
  }

  const tripTime = record => clamp((record.length - 150) / 700) * 1.2 + 1.3;
  const jobSpot = record => record.made.job || [-20, 10];
  const makeCrate = () => svgNode('g', { class: 'ff-crate' }, part('crate')(kit));

  function makeBlips(direction, count) {
    return Array.from({ length: count }, () => {
      const blip = svgNode('g', { class: 'ff-blip', display: 'none' }, part('blip')(kit, direction));
      town.moving.append(blip);
      return blip;
    });
  }

  // The main agent hands `record`'s agent instructions: its brief when it is
  // started, then each message sent after. One train of blips per hand-off,
  // as long as the hand-off is big.
  function sendInstructions(record, count, bytes, at) {
    if (reducedMotion || count <= 0) return;
    const trains = Math.min(count, BURST);
    for (let index = 0; index < trains; index += 1) {
      packets.push({ record, start: at + index * 0.5, travel: tripTime(record), blips: makeBlips('down', packetBlips(bytes / count)) });
    }
  }

  function animatePacket(packet) {
    const { record, start, travel, blips } = packet;
    blips.forEach((blip, index) => {
      const t = now - start - index * BLIP_GAP;
      const u = smooth(range(t, 0, travel));
      const shown = t >= 0 && u < 1 && stations.get(record.id) === record;
      showNode(blip, shown);
      if (!shown) return;
      const point = pathPoint(record.route, u);
      place(blip, point.x, point.y - 3, 1, facing(mirror, point.angle));
    });
    return now >= start + travel + (blips.length - 1) * BLIP_GAP;
  }

  // A finished job whose parent has not taken the result yet: its crate
  // waits on the station.
  function holdParcel(record) {
    if (record.parcel) return;
    const crate = makeCrate();
    place(crate, ...jobSpot(record));
    record.body.append(crate);
    record.parcel = crate;
  }

  function dropParcel(record) {
    record.parcel?.remove();
    record.parcel = null;
  }

  function startDelivery(record, at, bytes) {
    if (reducedMotion) {
      dropParcel(record);
      delivered += 1;
      record.closedAt = -Infinity;
      return;
    }
    const waited = !!record.parcel;
    const crate = record.parcel || makeCrate();
    record.parcel = null;
    town.moving.append(crate);
    deliveries.push({
      // A crate that was already waiting sets off from where it stands.
      record, crate, waited, start: at, travel: tripTime(record), landed: false,
      blips: makeBlips('up', bytes > 0 ? packetBlips(bytes) : 0),
    });
  }

  function animateDelivery(delivery) {
    const { record, crate, start, travel, blips } = delivery;
    const t = now - start;
    const [jx, jy] = jobSpot(record);
    const from = { x: record.x + jx, y: record.y + jy - (record.cloudy ? CLOUD_LIFT : 0) };
    const travelEnd = POP + travel;
    const dropEnd = travelEnd + DROP;
    if (t < POP) {
      const pop = range(t, 0, POP);
      const onto = pathPoint(record.route, 1);
      place(crate, mix(from.x, onto.x, smooth(pop)), mix(from.y, onto.y - 4, smooth(pop)) - Math.sin(pop * Math.PI) * 14,
        delivery.waited ? 1 : back(pop, 2.2));
    } else if (t < travelEnd) {
      const u = smooth(range(t, POP, travelEnd));
      const point = pathPoint(record.route, 1 - u);
      place(crate, point.x, point.y - 4 - Math.sin(u * Math.PI) * 10, 1, facing(mirror, point.angle + Math.PI));
    } else {
      const drop = smooth(range(t, travelEnd, dropEnd));
      const door = pathPoint(record.route, 0);
      place(crate, mix(door.x, 0, drop), mix(door.y - 4, -16, drop) - Math.sin(drop * Math.PI) * 12, 1 - drop * 0.7);
      if (!delivery.landed && t >= dropEnd) {
        delivery.landed = true;
        showNode(crate, false);
        if (CLOSED.has(record.state)) {
          record.closedAt = now;
          nextPieces = Math.min(nextPieces, now + DWELL);
        }
        delivered += 1;
        hallPulse = now;
      }
    }
    // The result's bytes follow the crate in, one blip after another.
    blips.forEach((blip, index) => {
      const lag = (index + 1) * BLIP_GAP * 1.6;
      const u = smooth(range(t, POP + lag, travelEnd + lag));
      showNode(blip, u > 0 && u < 1);
      if (u <= 0 || u >= 1) return;
      const point = pathPoint(record.route, 1 - u);
      place(blip, point.x, point.y - 3, 1, facing(mirror, point.angle + Math.PI));
    });
    return t >= dropEnd + BLIP_GAP * 1.6 * (blips.length + 1);
  }

  // A station leaves the floor: it sinks away. One that made way for a newer
  // station is `gone`, so the floor plan does not stand it up again.
  function retire(record, immediately, madeWay = false) {
    record.sinkAt = immediately || reducedMotion ? -Infinity : now;
    if (madeWay) gone.add(record.id);
    dropParcel(record);
    stations.delete(record.id);
    leaving.add(record);
  }

  // A closed station is decommissioned where it stands: its crew leaves, its
  // lamp goes out and it turns to its empty look, all at once when `settled`
  // (as on a floor that opens on it). Its agent stays in the feed and its
  // slot stays taken until a newer station needs it.
  function decommission(record, settled = false) {
    retired.add(record.id);
    record.closedAt = null;
    record.derelict = true;
    record.offAt = settled || reducedMotion ? -Infinity : now;
    const kind = record.kind === 'worker' ? 'worker' : 'subagent';
    const made = part('ruin')(kit, kind, record.spot);
    record.ruin = svgNode('g', { class: 'ff-ruin', opacity: '0' }, made.svg);
    const lamp = makeLamps([made.lamp || record.made.lamp || [21, -5]], p.ruinEdge);
    lamp.halos.forEach(halo => halo.remove());
    lamp.group.setAttribute('class', 'ff-lamps-off');
    for (const bulb of lamp.bulbs) {
      bulb.setAttribute('fill', p.off);
      bulb.setAttribute('stroke', p.ruinEdge);
      bulb.setAttribute('stroke-width', '1.5');
    }
    record.ruin.append(lamp.group);
    record.live.after(record.ruin);
  }

  // An agent working again gets its station back as it was.
  function recommission(record) {
    if (!record.derelict) return;
    record.ruin?.remove();
    record.ruin = null;
    record.derelict = false;
    record.offAt = null;
    record.weathered = 0;
  }

  // What an agent's state means for a station that has just been stood up or
  // has just changed. `at` is when it shows on the frame clock, -Infinity for
  // a state the floor opened on.
  function settle(record, agent, from, at) {
    const settled = at === -Infinity;
    record.closedAt = null;
    if (agent.state !== 'ready' && agent.state !== 'done') dropParcel(record);
    if (agent.state === 'ready') {
      record.doneAt = at;
      holdParcel(record);
    } else if (agent.state === 'done') {
      if (from !== 'ready') record.doneAt = at;
      if (settled) {
        delivered += 1;
        record.closedAt = -Infinity;
      } else if (!FINISHED.has(from)) startDelivery(record, at, agent.returned?.bytes);
      else record.closedAt = at;
    } else if (agent.state === 'failed') record.failedAt = at;
    else if (agent.state === 'stopped') record.closedAt = at;
  }

  // ---------- the advisor ----------

  function summonAdvisor(initial) {
    if (advisor) {
      // Asked again before it had gone: it stays and reads on, growing back
      // from the size it had shrunk to, and the answer's light still on its
      // way goes out.
      if (advisor.leaveAt !== null && !reducedMotion) {
        advisor.from = advisor.size;
        advisor.arrivedAt = now;
      }
      advisor.leaveAt = null;
      advisor.reading = true;
      advisor.light?.remove();
      advisor.light = null;
      return;
    }
    const made = part('advisor')(kit);
    const root = svgNode('g', { class: 'ff-advisor is-working', 'data-station': 'advisor', style: '--ff-delay: -0.4s' });
    place(root, advisorSpot.x, advisorSpot.y);
    const body = svgNode('g');
    const ring = makeRing(made.rim || { rx: 42, ry: 22 });
    body.append(svgNode('g', {}, made.svg), ring);
    if (made.lamp) {
      const lamps = makeLamps([made.lamp], p.post);
      lightLamps(lamps, lampColor('busy'), true);
      body.append(lamps.group);
    }
    body.append(makeCreature('advisor', null, made.creature || [-6, -6], made.creatureScale ?? 1.35));
    if (made.front) body.append(svgNode('g', {}, made.front));
    root.append(body);
    // Pages drift to it from the hall along this way.
    const [px, py] = made.page || [2, 2];
    const to = { x: advisorSpot.x + px, y: advisorSpot.y + py - 6 };
    const from = { x: -hallRim.rx * 1.05, y: -6 };
    const route = layout?.belts ? floorPath(advisorSpot, { hall: hallRim, station: made.rim })
      : { start: from, control: { x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 22 }, end: to };
    const link = layout?.belts ? trail(route) : svgNode('path', { d: pathData(route), fill: 'none', stroke: p.link, 'stroke-width': 2, 'stroke-dasharray': '2 6', 'stroke-linecap': 'round', opacity: '0' });
    town.paths.append(link);
    stand(town, root, advisorSpot.y);
    advisor = {
      root, body, ring, made, route, link, reading: true, arrivedAt: initial || reducedMotion ? -Infinity : now,
      leaveAt: null, light: null, nextPage: now + 0.35, size: 1,
    };
  }

  // Its answer goes back to the hall as a light, and then it leaves. An ask
  // that came to nothing just ends.
  function dismissAdvisor(initial, answered) {
    if (!advisor || !advisor.reading) return;
    advisor.reading = false;
    if (initial || reducedMotion) {
      removeAdvisor();
      return;
    }
    if (answered) {
      advisor.light = svgNode('circle', { r: 5, fill: p.light });
      town.moving.append(advisor.light);
      advisor.lightAt = now;
    }
    advisor.leaveAt = now + (answered ? ADVISOR_LIGHT : 0) + 0.25;
  }

  function removeAdvisor() {
    if (!advisor) return;
    advisor.light?.remove();
    advisor.root.remove();
    advisor.link.remove();
    advisor = null;
    nextPieces = 0;
  }

  function animateAdvisor() {
    for (let index = pages.length - 1; index >= 0; index -= 1) {
      const page = pages[index];
      const u = range(now, page.start, page.start + PAGE_FLIGHT);
      // A page already on its way finishes its flight.
      if (u >= 1) {
        page.node.remove();
        pages.splice(index, 1);
        continue;
      }
      const point = pathPoint(page.route, smooth(u));
      place(page.node, point.x, point.y, 1, ` rotate(${n(Math.sin((now + page.seed) * 2.4) * 14)})`);
      fade(page.node, Math.min(range(u, 0, 0.15), 1 - range(u, 0.8, 1)));
    }
    if (!advisor) return;
    const grow = advisor.arrivedAt === -Infinity ? 1 : range(now, advisor.arrivedAt, advisor.arrivedAt + ADVISOR_ARRIVE);
    const arrive = advisor.from === undefined ? back(grow) : mix(advisor.from, 1, smooth(grow));
    const leave = advisor.leaveAt === null ? 0 : smooth(range(now, advisor.leaveAt, advisor.leaveAt + ADVISOR_LEAVE));
    advisor.size = arrive * (1 - leave);
    place(advisor.body, 0, 0, Math.max(0.001, advisor.size));
    fade(advisor.link, 0.85 * clamp(arrive) * (1 - leave));
    if (advisor.reading && !reducedMotion && now >= advisor.nextPage && pages.length < PAGES_MAX) {
      advisor.nextPage = now + PAGE_EVERY * (0.8 + Math.random() * 0.4);
      const node = svgNode('g', { class: 'ff-page', opacity: '0' }, part('page')(kit));
      town.moving.append(node);
      pages.push({ node, start: now, route: advisor.route, seed: Math.random() * 10 });
    }
    if (advisor.light) {
      const u = smooth(range(now, advisor.lightAt, advisor.lightAt + ADVISOR_LIGHT));
      const point = pathPoint(advisor.route, 1 - u);
      place(advisor.light, point.x, point.y - Math.sin(u * Math.PI) * 18);
      if (u >= 1) {
        advisor.light.remove();
        advisor.light = null;
        hallPulse = now;
      }
    }
    if (advisor.leaveAt !== null && now >= advisor.leaveAt + ADVISOR_LEAVE) removeAdvisor();
  }

  // ---------- an evals judge's candidates ----------

  // Each candidate's run stands round the judge's hall as an island: its own
  // hall with a station for each agent it started, in miniature, and a path
  // to the judge. Nothing moves on an island; while the judge writes its
  // report, each settled candidate's result rides in along its path.
  const islands = new Map();
  const rides = [];
  let judging = false;
  // A candidate waits on you, so the floor stays lit after the judge finishes.
  let held = false;
  const islandRim = { rx: hallRim.rx * ISLAND_SCALE, ry: hallRim.ry * ISLAND_SCALE };

  function makeIsland(islandId, initial) {
    const root = svgNode('g', { class: 'ff-island', 'data-station': islandId });
    const body = svgNode('g');
    const trails = svgNode('g', { class: 'ff-paths' });
    const pieces = svgNode('g', { class: 'ff-pieces' });
    const hallNode = svgNode('g');
    const ring = makeRing(hallRim);
    const lamps = makeLamps(hallPart.lamps || [], p.post);
    hallNode.append(svgNode('g', {}, hallPart.svg), ring, lamps.group);
    if (hallPart.creature) hallNode.append(makeCreature('main', null, hallPart.creature, hallPart.creatureScale ?? 1.5));
    if (hallPart.front) hallNode.append(svgNode('g', {}, hallPart.front));
    body.append(trails, pieces);
    root.append(body);
    const record = {
      id: islandId, root, body, trails, pieces, ring, lamps, path: trail({ start: { x: 0, y: 0 }, control: { x: 0, y: 0 }, end: { x: 0, y: 0 } }),
      x: null, y: null, route: null, length: 0, state: 'queued', settled: false, crewKey: null, crew: [],
      born: initial || reducedMotion ? -Infinity : now, rideAt: Infinity,
    };
    stand(record, hallNode, 0);
    town.paths.append(record.path);
    islands.set(islandId, record);
    return record;
  }

  function moveIsland(record, spot) {
    if (record.x === spot.x && record.y === spot.y) return;
    Object.assign(record, spot);
    place(record.root, spot.x, spot.y);
    stand(town, record.root, spot.y);
    record.route = floorPath(spot, { hall: hallRim, station: islandRim });
    record.length = pathLength(record.route);
    const d = pathData(record.route);
    for (const line of record.path.children) line.setAttribute('d', d);
  }

  // The island's stations, one for each agent its candidate started, as they
  // stand now: lit while at work, dark once done, and an empty platform for
  // one that was stopped. An island right of the judge turns its stations
  // round, so its first ones stand on its far side, off the judge's path.
  function crewIsland(record, crew) {
    const shown = crew.slice(0, ISLAND_STATIONS);
    const turn = record.x > 0 ? -1 : 1;
    const key = JSON.stringify([turn, ...shown.map(agent => [agent.kind, agent.state])]);
    if (record.crewKey === key) return;
    record.crewKey = key;
    for (const node of record.crew) node.remove();
    record.trails.replaceChildren();
    record.crew = shown.map((agent, index) => {
      const slot = ISLAND_SLOTS[index];
      const { x: across, y, ring, side: acrossSide } = slotPosition(slot);
      const x = across * turn;
      const side = acrossSide * turn;
      const kind = agent.kind === 'worker' ? 'worker' : 'subagent';
      const spot = { slot, side, ring, index: slot };
      const made = part('station')(kit, kind, spot);
      const stopped = agent.state === 'stopped';
      const node = svgNode('g', { class: 'ff-island-station' });
      place(node, x, y);
      node.append(svgNode('g', {}, stopped ? part('ruin')(kit, kind, spot).svg : made.svg));
      if (!stopped) {
        const lamp = makeLamps([made.lamp || [21, -5]], p.post);
        const lit = agent.state === 'running' || agent.state === 'failed' || agent.state === 'ready';
        lightLamps(lamp, agent.state === 'done' ? p.off : lampColor(STATION_LAMP[agent.state] || 'idle'), lit);
        node.append(lamp.group, makeCreature(kind, spot, made.creature || [0, -4]));
        if (made.front) node.append(svgNode('g', {}, made.front));
      }
      stand(record, node, y);
      record.trails.append(trail(floorPath({ x, y }, { hall: hallRim, station: made.rim || STATION_RIM }), stopped ? 0.45 : 1));
      return node;
    });
  }

  // `list` is the judge's candidates in a steady order, so each keeps its
  // island's spot; `crowded` when the judge has a crew of its own.
  function syncIslands(list, initial, crowded) {
    const spots = islandSpots(list.length, { crowded });
    const listed = new Set();
    list.forEach((candidate, index) => {
      if (!candidate || typeof candidate.id !== 'string') return;
      listed.add(candidate.id);
      const record = islands.get(candidate.id) || makeIsland(candidate.id, initial);
      moveIsland(record, spots[index]);
      record.state = candidate.state || 'queued';
      record.settled = !!candidate.settled;
      crewIsland(record, Array.isArray(candidate.stations) ? candidate.stations : []);
    });
    for (const [islandId, record] of islands) {
      if (listed.has(islandId)) continue;
      record.root.remove();
      record.path.remove();
      islands.delete(islandId);
    }
  }

  // The judge starts its report: each settled candidate's result sets off in
  // turn, a little after the one before.
  function startJudging() {
    let index = 0;
    for (const record of islands.values()) {
      record.rideAt = now + 0.4 + (index += 1) * 0.9;
    }
  }

  function animateIsland(record) {
    const rise = record.born === -Infinity ? 1 : back(range(now, record.born, record.born + RISE));
    place(record.body, 0, 0, Math.max(0.001, rise) * ISLAND_SCALE);
    lightLamps(record.lamps, lampColor(ISLAND_LAMP[record.state] || 'idle'), !ISLAND_UNLIT.has(record.state));
    const lit = highlighted === record.id || focused === record.id;
    showNode(record.ring, lit);
    setAttr(record.ring, 'stroke', p.ring);
    fade(record.path, clamp(rise) * (record.state === 'stopped' || record.state === 'queued' ? 0.45 : 1));
    if (judging && record.settled && !reducedMotion && now >= record.rideAt) {
      record.rideAt = now + RIDE_EVERY;
      const crate = makeCrate();
      town.moving.append(crate);
      rides.push({ record, crate, start: now, travel: tripTime(record) });
    }
  }

  // A candidate's result on its way in: up off the island, along its path
  // and down into the judge's hall.
  function animateRide(ride) {
    const u = smooth(range(now, ride.start, ride.start + ride.travel));
    const point = pathPoint(ride.record.route, 1 - u);
    const drop = range(u, 0.85, 1);
    place(ride.crate, point.x, point.y - 4 - Math.sin(u * Math.PI) * 10, 1 - drop * 0.6, facing(mirror, point.angle + Math.PI));
    if (u < 1) return false;
    hallPulse = now;
    return true;
  }

  // ---------- snapshots ----------

  function setMain(agent) {
    main = agent || { state: 'idle' };
    // Wake a sleeping floor's clock first, so a piece sent now flies from now.
    invalidate();
    syncPile(main.work);
  }

  // ---------- the main agent's pile ----------

  function makePiece(failed) {
    const node = svgNode('g', { class: 'ff-piece' }, pieceMarkup[failed ? 1 : 0]);
    node._ffFailed = !!failed;
    return node;
  }

  function standPiece(index, node) {
    place(node, ...pile.places[index]);
    if (pile.placed[index]) pile.placed[index].replaceWith(node);
    else pile.pieces.append(node);
    pile.placed[index] = node;
  }

  function landArrival(arrival) {
    if (arrival.place === null) arrival.node.remove();
    else {
      // A fresh snapshot can land even a piece still waiting to take off.
      showNode(arrival.node, true);
      standPiece(arrival.place, arrival.node);
    }
  }

  // The pile as `work` has it ({ batches, pile, lastFailed }): one piece for
  // each finished batch of calls, PILE_MAX at most, each marked as the feed
  // marks it. The first sync, or any with reduced motion, stands it as it is;
  // later ones fly the new pieces in from the hall.
  function syncPile(work) {
    if (!work || !Number.isFinite(work.batches) || !Array.isArray(work.pile)) return;
    const marks = work.pile.slice(0, Math.min(PILE_MAX, pile.places.length)).map(Boolean);
    const fresh = pile.batches === null || reducedMotion ? 0 : Math.max(0, work.batches - pile.batches);
    pile.batches = work.batches;
    // Pieces still in the air land now, so every place has one owner.
    for (const arrival of pile.arrivals) landArrival(arrival);
    pile.arrivals.length = 0;
    while (pile.placed.length > marks.length) pile.placed.pop().remove();
    pile.placed.forEach((node, index) => {
      if (node._ffFailed === marks[index]) return;
      standPiece(index, makePiece(marks[index]));
    });
    const flying = Math.min(fresh, ARRIVALS_MAX);
    const toPlace = Math.min(flying, marks.length - pile.placed.length);
    while (pile.placed.length < marks.length - toPlace) {
      const index = pile.placed.length;
      standPiece(index, makePiece(marks[index]));
    }
    const top = pile.places.reduce((best, spot) => (spot[1] < best[1] ? spot : best), [0, 0]);
    for (let index = 0; index < flying; index += 1) {
      const slot = index < toPlace ? pile.placed.length + index : null;
      const failed = slot !== null ? marks[slot] : index === flying - 1 && !!work.lastFailed;
      const node = makePiece(failed);
      showNode(node, false);
      pile.flying.append(node);
      pile.arrivals.push({ node, place: slot, to: slot !== null ? pile.places[slot] : [top[0], top[1] - 6], start: now + index * (hoist ? ARRIVE : ARRIVE_GAP) });
    }
  }

  // A piece on its way from the hall: up and over in an arc to its place,
  // or to the top of a full pile, where it is gone.
  function animateArrival(arrival) {
    const t = now - arrival.start;
    showNode(arrival.node, t >= 0);
    if (t < 0) return false;
    const u = range(t, 0, ARRIVE);
    const [tx, ty] = arrival.to;
    if (hoist) {
      // Clear the stack, traverse above it, then lower straight onto its studs.
      const lift = smooth(range(u, 0, 0.18));
      const across = smooth(range(u, 0.12, 0.52));
      const drop = range(u, 0.5, 0.7);
      const high = Math.min(pile.from.y, ty) - 10;
      const x = mix(pile.from.x, tx, across);
      const y = mix(mix(pile.from.y, high, lift), ty, drop * drop);
      place(arrival.node, x, y);
      const back = smooth(range(u, 0.7, 1));
      moveHook(pallet.x + mix(x, pile.from.x, back), pallet.y + mix(y, pile.from.y, back) - Math.sin(back * Math.PI) * 12);
    } else {
      const eased = smooth(u);
      place(arrival.node, mix(pile.from.x, tx, eased), mix(pile.from.y, ty, eased) - Math.sin(u * Math.PI) * 30, mix(0.6, 1, eased));
    }
    if (arrival.place === null) fade(arrival.node, 1 - range(u, 0.75, 1));
    if (u < 1) return false;
    landArrival(arrival);
    return true;
  }

  function resetPile() {
    for (const arrival of pile.arrivals) arrival.node.remove();
    pile.arrivals.length = 0;
    for (const node of pile.placed) node.remove();
    pile.placed.length = 0;
    pile.batches = null;
    showNode(pile.root, false);
  }

  function dim() {
    const target = main.state === 'done' && !held ? 1 : 0;
    return trip ? mix(trip.leftDim, target, tripMood(trip.remaining)) : target;
  }

  function apply(snapshot, initial) {
    setMain(snapshot.main);
    const candidates = Array.isArray(snapshot.candidates) ? snapshot.candidates : [];
    syncIslands(candidates, initial, Array.isArray(snapshot.agents) && snapshot.agents.length > 0);
    // A judge's candidates stand round its hall, their paths where the pile would.
    showNode(pile.root, pile.batches !== null && !islands.size);
    showNode(hall.scales, !!snapshot.main?.judge);
    held = candidates.some(candidate => candidate?.state === 'waiting');
    if (snapshot.judging && !judging) startJudging();
    judging = !!snapshot.judging;
    if (snapshot.advisor?.state === 'reading') summonAdvisor(initial);
    else dismissAdvisor(initial, snapshot.advisor?.asks?.at(-1)?.status === 'answered');
    const agents = Array.isArray(snapshot.agents) ? snapshot.agents : [];
    const byId = new Map(agents.map(agent => [agent.id, agent]));
    // An agent that is working again gets its station back.
    for (const agentId of reopened(retired, gone, agents)) {
      const record = stations.get(agentId);
      if (record) recommission(record);
    }
    // The floor opens with the stations that closed a while ago already
    // decommissioned, and those first to make way for newcomers. Those
    // there is no room for are delivered and decommissioned without one.
    let stale = new Set();
    if (initial) {
      const opening = openingFloor(agents, Date.now() - DWELL * 1000);
      stale = opening.stale;
      for (const agentId of opening.gone) {
        gone.add(agentId);
        retired.add(agentId);
        if (byId.get(agentId).state === 'done') delivered += 1;
      }
    }
    const plan = planFloor(floorPlan, agents, gone, stale.size ? new Set([...retired, ...stale]) : retired);
    floorPlan = plan.floor;
    waiting = plan.waiting;
    const still = initial || reducedMotion;
    for (const event of plan.events) {
      const record = stations.get(event.id);
      const agent = byId.get(event.id);
      if (event.type === 'spawn') {
        const made = makeStation(event.id, agent, event.slot, initial);
        settle(made, agent, null, still ? -Infinity : made.born + RISE);
        if (stale.has(event.id)) decommission(made, true);
        if (still) continue;
        sendInstructions(made, 1, agent.sent?.bytes / (agent.sent?.packets || 1), now + 0.2);
      } else if (event.type === 'state' && record) {
        record.state = event.to;
        if (initial) {
          if (record.state === 'done') record.doneAt = -Infinity;
          continue;
        }
        settle(record, agent, event.from, now);
        if (event.to === 'running' && event.from === 'queued' && !reducedMotion) record.born = now;
      } else if ((event.type === 'retire' || event.type === 'remove') && record) {
        retire(record, initial, event.type === 'retire');
      }
    }
    for (const [agentId, record] of stations) {
      const agent = byId.get(agentId);
      if (!agent) continue;
      record.state = agent.state;
      record.kind = agent.kind;
      record.endedAt = Number.isFinite(agent.endedAt) ? agent.endedAt : null;
      record.cloudy = !!agent.cloud;
      const sent = agent.sent?.packets || 0;
      if (sent > record.sent) sendInstructions(record, sent - record.sent, (agent.sent.bytes || 0) - record.sentBytes, now);
      record.sent = sent;
      record.sentBytes = agent.sent?.bytes || 0;
    }
  }

  // ---------- the view ----------

  // What the view frames: the hall, every station and the advisor, and at
  // least the first ring on skins without close-up framing.
  function floorBox() {
    const box = { ...(layout?.hall || HALL_BOX) };
    const grow = (x, y, extent) => {
      box.left = Math.min(box.left, x + extent.left);
      box.right = Math.max(box.right, x + extent.right);
      box.top = Math.min(box.top, y + extent.top);
      box.bottom = Math.max(box.bottom, y + extent.bottom);
    };
    if (!layout) {
      for (const slot of [0, 1]) grow(slotPosition(slot).x, slotPosition(slot).y, STATION_BOX);
    }
    for (const record of stations.values()) grow(record.x, record.y, layout?.station || STATION_BOX);
    if (advisor) grow(advisorSpot.x, advisorSpot.y, layout?.station || ADVISOR_BOX);
    for (const record of islands.values()) grow(record.x, record.y, ISLAND_BOX);
    return box;
  }

  function pieceAt(pieceId) {
    if (pieceId === 'main') return { x: 0, y: -24 };
    if (pieceId === 'advisor') return advisor ? { x: advisorSpot.x, y: advisorSpot.y - 16 } : null;
    const island = islands.get(pieceId);
    if (island) return { x: island.x, y: island.y - 10 };
    const record = stations.get(pieceId);
    return record ? { x: record.x, y: record.y - 14 } : null;
  }

  // Where the view rests before a pan or a zoom: the whole floor, or the
  // picked piece close up.
  function framing(box = floorBox()) {
    const solo = !stations.size && !advisor && !islands.size;
    const frame = (solo ? layout?.solo : width < 600 && layout?.compact) || layout?.frame;
    const whole = fitView(box, width, height, frame || { pad: PAD, least: 0.3, most: 1.25 });
    if (focused === 'main' && layout?.workshop) {
      return fitView(layout.workshop, width, height, layout.solo);
    }
    const piece = focused && pieceAt(focused);
    return piece ? { x: piece.x, y: piece.y, scale: Math.min(whole.scale * FOCUS_ZOOM, frame?.most ? frame.most * FOCUS_ZOOM : 1.8) } : whole;
  }

  const goal = base => ({ x: base.x + pan.x, y: base.y + pan.y, scale: base.scale * zoom.goal });

  function home() {
    invalidate();
    pan.grab = null;
    if (reducedMotion || (Math.hypot(pan.x, pan.y) <= 0.5 && Math.abs(zoom.goal - 1) <= 0.01)) {
      pan.x = pan.y = 0;
      zoom.goal = 1;
      pan.homing = null;
      return;
    }
    pan.homing = { x: pan.x, y: pan.y, zoom: zoom.goal, at: now };
  }

  function placeView(dt) {
    if (!width || !height) return;
    const box = floorBox();
    const base = framing(box);
    if (pan.homing) {
      const u = smooth(range(now, pan.homing.at, pan.homing.at + 0.45));
      pan.x = mix(pan.homing.x, 0, u);
      pan.y = mix(pan.homing.y, 0, u);
      zoom.goal = mix(pan.homing.zoom, 1, u);
      if (u >= 1) pan.homing = null;
    }
    // A drag can take the view off the floor only so far.
    const reachX = (box.right - box.left) * 0.6;
    const reachY = (box.bottom - box.top) * 0.6;
    pan.x = Math.max(box.left - reachX - base.x, Math.min(box.right + reachX - base.x, pan.x));
    pan.y = Math.max(box.top - reachY - base.y, Math.min(box.bottom + reachY - base.y, pan.y));
    let target = goal(base);
    if (trip) {
      const elapsed = now - trip.start;
      trip.remaining = tripLeft(elapsed);
      const along = 1 - trip.remaining;
      // The view pulls back a little midway across.
      const lift = 1 - Math.sin(along * Math.PI) * 0.22;
      target = { x: mix(trip.from.x, target.x, along), y: mix(trip.from.y, target.y, along), scale: mix(trip.from.scale, target.scale, along) * lift };
      if (elapsed >= TRIP_TIME) endTrip();
    }
    // A drag, a trip and reduced motion move the view at once; everything
    // else eases there.
    if (!view.set || reducedMotion || pan.grab || trip) Object.assign(view, target, { set: true });
    else {
      const ease = 1 - Math.exp(-dt * 9);
      view.x = mix(view.x, target.x, ease);
      view.y = mix(view.y, target.y, ease);
      view.scale = mix(view.scale, target.scale, ease);
      if (Math.hypot(view.x - target.x, view.y - target.y) * view.scale < 0.05 && Math.abs(view.scale - target.scale) < 1e-4) {
        Object.assign(view, target);
      }
    }
    setAttr(viewLayer, 'transform', `translate(${n(width / 2)} ${n(height / 2)}) scale(${Math.round(view.scale * 10000) / 10000}) translate(${n(-view.x)} ${n(-view.y)})`);
    return !!trip || !!pan.homing || view.x !== target.x || view.y !== target.y || view.scale !== target.scale;
  }

  function endTrip() {
    if (!trip) return;
    trip.left.root.remove();
    trip = null;
  }

  // ---------- frames ----------

  function animateStation(record) {
    const rise = record.born === -Infinity ? 1 : back(range(now, record.born, record.born + RISE));
    const sink = record.sinkAt === null ? 0 : record.sinkAt === -Infinity ? 1 : smooth(range(now, record.sinkAt, record.sinkAt + SINK));
    const size = Math.max(0.001, rise * (1 - sink));
    place(record.body, 0, record.cloudy ? -CLOUD_LIFT : 0, size);
    showNode(record.cloud, record.cloudy);
    if (record.cloudy) place(record.cloud, 0, 0, size);
    const { state } = record;
    const queued = state === 'queued';
    // How far each part of decommissioning has gone: all the way for a
    // station that was so when the floor opened.
    const along = span => (!record.derelict ? 0 : record.offAt === -Infinity ? 1 : range(now, record.offAt, record.offAt + span));
    const off = smooth(along(FOLD));
    const vacate = smooth(along(VACATE));
    const power = along(POWER_DOWN);
    // A decommissioned station greys further the longer ago its agent closed.
    if (record.derelict && record.endedAt === null) record.weathered = UNKNOWN_WEATHER;
    else if (record.derelict) {
      const age = (Date.now() - record.endedAt) / 1000;
      record.weathered = weathering(age / 60);
      // The fade slows as the station ages, and stops after a day.
      if (record.weathered < 1) nextPieces = Math.min(nextPieces, now + Math.max(5, age / 50));
    }
    fade(record.live, (queued ? 0.55 : 1) * (1 - off));
    if (record.front) fade(record.front, (queued ? 0.55 : 1) * (1 - off));
    if (record.ruin) fade(record.ruin, off * (1 - record.weathered * 0.3));
    fade(record.lamps.group, 1 - power);
    lightLamps(record.lamps, lampColor(STATION_LAMP[state] || 'idle'), state === 'running' || state === 'failed' || state === 'ready');
    // Whoever works the station leaves as it is decommissioned; a queued
    // station has nobody at it yet.
    const manned = !queued && vacate < 1;
    showNode(record.creature, manned);
    if (manned) {
      const [cx, cy] = record.made.creature || [0, -4];
      place(record.creature, cx, cy - vacate * 10);
      fade(record.creature, 1 - vacate);
    }
    record.root.classList.toggle('is-working', state === 'running' && !record.derelict);
    const lit = highlighted === record.id || focused === record.id;
    const failed = state === 'failed' && !record.derelict;
    if (record.failure) showNode(record.failure, failed);
    showNode(record.ring, lit || (failed && !record.failure));
    setAttr(record.ring, 'stroke', lit ? p.ring : p.fail);
    // The path to a station still at work is the bright one; a decommissioned
    // station's path is taken up.
    const live = state === 'queued' || state === 'running' || state === 'ready';
    fade(record.path, (live ? 1 : 0.45) * (1 - off) * clamp(rise) * (1 - sink));
  }

  function persistentProgress(agent) {
    const info = agent?.persistent;
    if (!info) return null;
    const ended = agent.state === 'done' || agent.state === 'stopped';
    const paused = Boolean(info.waiting || info.pausedAt != null);
    const working = agent.state === 'working' && !paused;
    if (info.limited && info.waiting) {
      return { limited: true, progress: 0, tone: ended ? 'done' : 'active', working: false, overtime: false };
    }
    if (!info.limited || !Number.isFinite(info.totalMs) || info.totalMs <= 0 || !Number.isFinite(info.deadlineAt)) {
      return { limited: false, progress: 0.43, tone: ended ? 'done' : 'active', working, overtime: false };
    }
    const refNow = ended && Number.isFinite(info.endedAt)
      ? info.endedAt
      : (paused && Number.isFinite(info.pausedAt) ? info.pausedAt : Date.now());
    const elapsedMs = Math.max(0, refNow - info.startedAt);
    const remainingMs = info.deadlineAt - refNow;
    const overtime = remainingMs < 0;
    const progress = clamp(elapsedMs / info.totalMs);
    const warnThreshold = Math.max(info.totalMs * 0.15, 15 * 60_000);
    const tone = ended && !overtime ? 'done' : (overtime || remainingMs <= warnThreshold) ? 'warn' : 'active';
    return { limited: true, progress, tone, working, overtime };
  }

  function limitArcPath(rx, ry, cy, progress) {
    if (progress <= 0.001) return '';
    if (progress >= 0.999) {
      return `M0 ${n(cy - ry)}A${n(rx)} ${n(ry)} 0 1 1 0 ${n(cy + ry)}A${n(rx)} ${n(ry)} 0 1 1 0 ${n(cy - ry)}`;
    }
    const angle = -Math.PI / 2 + progress * Math.PI * 2;
    const x = rx * Math.cos(angle);
    const y = cy + ry * Math.sin(angle);
    return `M0 ${n(cy - ry)}A${n(rx)} ${n(ry)} 0 ${progress > 0.5 ? 1 : 0} 1 ${n(x)} ${n(y)}`;
  }

  function animateHall() {
    const active = trip && trip.remaining > 0.5 ? trip.leftMain : main;
    const working = active.state === 'working';
    hall.root.classList.toggle('is-working', working);
    const carrying = hoist && pile.arrivals.length;
    if (hoist && !carrying) moveHook(...pilePart.from);
    const effect = working && !carrying ? WORK_EFFECT[active.work?.now] || null : null;
    for (const [kind, layer] of hall.work) showNode(layer, kind === effect);
    lightLamps(hall.lamps, lampColor(HALL_LAMP[active.state] || 'idle'), working || active.state === 'waiting');
    const pulse = reducedMotion ? 0 : Math.sin(range(now, hallPulse, hallPulse + 0.4) * Math.PI) * 0.04;
    place(hall.body, 0, 0, 1 + pulse);
    showNode(hall.ring, highlighted === 'main' || focused === 'main');
    setAttr(hall.ring, 'stroke', p.ring);
    const budget = !active.judge ? persistentProgress(active) : null;
    showNode(hall.hourglass.root, !!budget);
    showNode(hall.limitArc.root, !!budget?.limited);
    if (budget) {
      const sandColour = budget.tone === 'warn' ? p.busy : SCALES_BRASS;
      const remain = budget.limited ? (budget.overtime ? 0 : clamp(1 - budget.progress)) : 0.57;
      const grows = budget.limited ? (budget.overtime ? 0.92 : Math.max(0.06, Math.min(0.92, budget.progress))) : 0.43;
      const showTop = remain > 0.02;
      const showStream = budget.working && !budget.overtime && showTop;
      const hgKey = `${Math.round(remain * 100)}:${Math.round(grows * 100)}:${showStream}:${sandColour}`;
      if (hall.hourglass.key !== hgKey) {
        hall.hourglass.key = hgKey;
        showNode(hall.hourglass.top, showTop);
        if (showTop) {
          const f = Math.max(0.06, Math.min(0.92, remain));
          const topY = -15.4 - 11.2 * f;
          const hw = 5.4 * Math.pow(f, 0.55);
          setAttr(hall.hourglass.top, 'd',
            `M${n(-hw)} ${n(topY)}Q0 ${n(topY + 1.2)} ${n(hw)} ${n(topY)}C${n(hw * 0.85)} ${n(-15.4 - 4 * f)} 1.1 -16.8 0 -15.4C-1.1 -16.8 ${n(-hw * 0.85)} ${n(-15.4 - 4 * f)} ${n(-hw)} ${n(topY)}Z`);
          setAttr(hall.hourglass.top, 'fill', sandColour);
        }
        const peakY = -1.2 - 7.8 * grows;
        const bw = 5.6 * (0.45 + 0.55 * grows);
        setAttr(hall.hourglass.bottom, 'd',
          `M${n(-bw)} -1C${n(-bw * 0.82)} ${n(-1 - 4.5 * grows)} -1.8 ${n(peakY)} 0 ${n(peakY)}C1.8 ${n(peakY)} ${n(bw * 0.82)} ${n(-1 - 4.5 * grows)} ${n(bw)} -1Z`);
        setAttr(hall.hourglass.bottom, 'fill', sandColour);
        showNode(hall.hourglass.stream, showStream);
        setAttr(hall.hourglass.stream, 'stroke', sandColour);
      }
      if (budget.limited) {
        const arcColour = budget.tone === 'warn' ? p.busy : budget.tone === 'done' ? p.ok : p.ring;
        const arcPct = Math.round(budget.progress * 1000);
        const arcKey = `${arcPct}:${arcColour}`;
        if (hall.limitArc.key !== arcKey) {
          hall.limitArc.key = arcKey;
          setAttr(hall.limitArc.track, 'stroke', arcColour);
          const d = limitArcPath(hall.limitArc.rx, hall.limitArc.ry, hall.limitArc.cy, budget.progress);
          showNode(hall.limitArc.fill, !!d);
          if (d) {
            setAttr(hall.limitArc.fill, 'd', d);
            setAttr(hall.limitArc.fill, 'stroke', arcColour);
          }
          const showTip = budget.progress > 0.001 && budget.progress < 0.999;
          showNode(hall.limitArc.tip, showTip);
          if (showTip) {
            const angle = -Math.PI / 2 + budget.progress * Math.PI * 2;
            place(hall.limitArc.tip, hall.limitArc.rx * Math.cos(angle), hall.limitArc.cy + hall.limitArc.ry * Math.sin(angle));
            setAttr(hall.limitArc.tipOuter, 'fill', arcColour);
          }
        }
      }
    }
    if (advisor) {
      showNode(advisor.ring, highlighted === 'advisor' || focused === 'advisor');
      setAttr(advisor.ring, 'stroke', p.ring);
    }
  }

  function render(time) {
    if (disposed) return;
    const dt = last === null ? 0 : Math.min(0.1, Math.max(0, time - last));
    last = time;
    now = time;
    const relayout = movingView || now >= nextPieces;
    if (relayout) movingView = placeView(dt);
    if (now >= nextPieces) {
      nextPieces = Infinity;
      if (!main.judge && main.persistent?.limited && !main.persistent.waiting && main.persistent.pausedAt == null && main.state !== 'done' && main.state !== 'stopped') {
        nextPieces = Math.min(nextPieces, now + 15);
      }
      for (const record of stations.values()) {
        // A station that was closed when the floor opened waits from its first frame.
        if (record.closedAt === -Infinity) record.closedAt = now;
        if (record.closedAt !== null && !record.derelict) {
          if (now >= record.closedAt + DWELL) decommission(record);
          else nextPieces = Math.min(nextPieces, record.closedAt + DWELL);
        }
        animateStation(record);
        if (now < record.born + RISE || (record.derelict && now < record.offAt + FOLD)) nextPieces = 0;
      }
      for (const record of islands.values()) {
        animateIsland(record);
        if (now < record.born + RISE) nextPieces = 0;
        if (judging && record.settled && !reducedMotion) nextPieces = Math.min(nextPieces, record.rideAt);
      }
    }
    for (const record of leaving) {
      animateStation(record);
      if (record.sinkAt === -Infinity || now > record.sinkAt + SINK) {
        record.root.remove();
        record.path.remove();
        leaving.delete(record);
      }
    }
    for (let index = deliveries.length - 1; index >= 0; index -= 1) {
      if (animateDelivery(deliveries[index])) {
        deliveries[index].crate.remove();
        deliveries[index].blips.forEach(blip => blip.remove());
        deliveries.splice(index, 1);
      }
    }
    for (let index = packets.length - 1; index >= 0; index -= 1) {
      if (animatePacket(packets[index])) {
        packets[index].blips.forEach(blip => blip.remove());
        packets.splice(index, 1);
      }
    }
    for (let index = rides.length - 1; index >= 0; index -= 1) {
      if (animateRide(rides[index])) {
        rides[index].crate.remove();
        rides.splice(index, 1);
      }
    }
    for (let index = pile.arrivals.length - 1; index >= 0; index -= 1) {
      if (animateArrival(pile.arrivals[index])) pile.arrivals.splice(index, 1);
    }
    animateHall();
    animateAdvisor();
    // A theme that manages its own clock cannot wake a sleeping host.
    if (!options.requestFrame) return;
    let next = nextPieces;
    if (movingView || leaving.size || deliveries.length || packets.length || rides.length || pages.length || pile.arrivals.length
      || now < hallPulse + 0.4) next = 0;
    if (advisor && !reducedMotion) {
      next = advisor.leaveAt !== null || now < advisor.arrivedAt + ADVISOR_ARRIVE ? 0 : Math.min(next, advisor.nextPage);
    }
    return { layout: relayout, next };
  }

  // Where each label belongs on screen, in CSS pixels from the container's
  // top left: the hall's as `main`, then the advisor's and every station's by
  // agent id. The town ahead's labels wait until it comes into view.
  function anchors() {
    const arriving = !!trip && trip.remaining > 0.3;
    const at = (anchorId, x, y) => ({
      id: anchorId, x: (x - view.x) * view.scale + width / 2, y: (y - view.y) * view.scale + height / 2, hidden: arriving,
    });
    // A fitted nameplate can sit on either side of a station. Give the
    // host the bounds in screen pixels so text stays the same size at any zoom.
    const plate = (key, x, y, offset, box) => {
      if (!box) return at(key, x, y - offset);
      const anchor = at(key, x, y + box.top);
      anchor.below = y > 0;
      anchor.bounds = { x: anchor.x, y: anchor.y + (box.bottom - box.top) * view.scale,
        w: (box.right - box.left) * view.scale, h: (box.bottom - box.top) * view.scale };
      return anchor;
    };
    const result = [plate('main', 0, 0, hallPart.label ?? 72, layout?.workshop)];
    if (advisor) {
      const anchor = plate('advisor', advisorSpot.x, advisorSpot.y, advisor.made.label ?? 58, layout?.station);
      // Its label goes as it leaves.
      anchor.hidden ||= !advisor.reading;
      result.push(anchor);
    }
    for (const [islandId, record] of islands) {
      const anchor = at(islandId, record.x, record.y - (hallPart.label ?? 72) * ISLAND_SCALE - 2);
      anchor.hidden ||= record.born !== -Infinity && now < record.born + RISE * 0.4;
      result.push(anchor);
    }
    for (const [agentId, record] of stations) {
      const label = record.state === 'queued' ? record.made.queuedLabel ?? 28 : record.made.label ?? 46;
      const anchor = plate(agentId, record.x, record.y - (record.cloudy ? CLOUD_LIFT : 0), label, layout?.station);
      anchor.hidden ||= record.born !== -Infinity && now < record.born + RISE * 0.4;
      result.push(anchor);
    }
    return result;
  }

  // Keep labels off the pile and any space the skin reserves for a face
  // or tool. Each box uses its bottom centre, in the same pixels as anchors().
  function keepClear() {
    if (trip && trip.remaining > 0.3) return [];
    const boxes = [];
    const add = (x, y, w, h) => boxes.push({
      x: (x - view.x) * view.scale + width / 2,
      y: (y - view.y) * view.scale + height / 2,
      w: w * view.scale, h: h * view.scale,
    });
    function reserve({ labelClear }, x, y, scale = 1) {
      if (!labelClear) return;
      const [dx, dy, w, h] = labelClear;
      add(x + dx * scale, y + dy * scale, w * scale, h * scale);
    }
    reserve(hallPart, 0, 0);
    if (advisor?.reading) reserve(advisor.made, advisorSpot.x, advisorSpot.y);
    for (const island of islands.values()) reserve(hallPart, island.x, island.y, ISLAND_SCALE);
    for (const record of stations.values()) {
      if (record.state === 'queued' || record.derelict) continue;
      reserve(record.made, record.x, record.y - (record.cloudy ? CLOUD_LIFT : 0));
    }
    if (!pile.placed.length || pile.root.getAttribute('display') === 'none') return boxes;
    const rows = new Map();
    for (const [x, y] of pile.places.slice(0, pile.placed.length)) {
      const row = rows.get(y);
      rows.set(y, row ? [Math.min(row[0], x), Math.max(row[1], x)] : [x, x]);
    }
    for (const [y, [from, to]] of rows) {
      add(pallet.x + (from + to) / 2, pallet.y + y, to - from + PIECE_BOX.w, PIECE_BOX.h);
    }
    return boxes;
  }

  // Whether floor point `point` falls on a piece standing at `x`, `y` with
  // the rim `rim` and its top `top` above its spot.
  const over = (point, x, y, rim, top) => {
    const dx = (point.x - x) / (rim.rx + 8);
    const dy = (point.y - y) / (rim.ry + 10);
    return dx * dx + dy * dy <= 1 || (Math.abs(point.x - x) <= rim.rx * 0.85 && point.y >= y - top && point.y <= y + rim.ry + 14);
  };

  function pick(clientX, clientY) {
    if (trip || !width) return null;
    const box = canvas.getBoundingClientRect();
    const point = { x: view.x + (clientX - box.left - width / 2) / view.scale, y: view.y + (clientY - box.top - height / 2) / view.scale };
    const hits = [...stations.values()].filter(record =>
      over(point, record.x, record.y - (record.cloudy ? CLOUD_LIFT : 0), record.rim, (record.made.label ?? 46) - 4))
      .map(record => ({ id: record.id, y: record.y }));
    if (advisor?.reading && over(point, advisorSpot.x, advisorSpot.y, advisor.made.rim || { rx: 42, ry: 22 }, (advisor.made.label ?? 58) - 4)) {
      hits.push({ id: 'advisor', y: advisorSpot.y });
    }
    for (const record of islands.values()) {
      if (over(point, record.x, record.y, ISLAND_PICK, (hallPart.label ?? 72) * ISLAND_SCALE)) hits.push({ id: record.id, y: record.y });
    }
    if (over(point, 0, 0, hallRim, layout?.workshop ? -layout.workshop.top : (hallPart.label ?? 72) - 6)) hits.push({ id: 'main', y: 0 });
    // The piece nearest the front wins where two overlap.
    return hits.sort((a, b) => b.y - a.y)[0]?.id || null;
  }

  return {
    canvas,
    // Run status can arrive before the first crew snapshot.
    setMain,
    // The first snapshot sets the floor as it already is; later ones animate
    // what changed. { main: { state, cloud }, agents: [{ id, kind, state, cloud,
    // endedAt, sent: { packets, bytes }, returned: { bytes } }] }, where kind is
    // 'subagent' or 'worker' and state is one of queued, running, ready (done,
    // with a result its parent has not taken), done, failed, stopped or
    // unknown. `sent` counts the instructions handed to the agent so far,
    // `returned` sizes its result, and `endedAt` is when it closed, in
    // milliseconds since the epoch. `advisor` ({ state: 'reading' or 'idle',
    // asks: [{ status }] }) brings the advisor in while it reads; when it
    // stops, an `answered` last ask sends its light back to the hall. An evals
    // judge's snapshot also carries `candidates` ([{ id, state, settled,
    // stations: [{ kind, state }] }] in a steady order), each drawn as an
    // island round the hall; `main.judge` puts the scales on the hall,
    // `judging` sends each settled candidate's result in while the judge
    // writes, and a `waiting` candidate keeps the floor lit once it finishes.
    update(snapshot) {
      apply(snapshot || {}, !primed);
      primed = true;
    },
    render,
    resize() {
      width = container.clientWidth;
      height = container.clientHeight;
      requestView();
    },
    anchors,
    nameplates: !!layout?.workshop,
    keepClear,
    pick,
    highlight(pieceId) {
      if (highlighted === (pieceId || null)) return;
      highlighted = pieceId || null;
      invalidate();
    },
    // Brings the view in on one station, the hall (`main`) or the advisor;
    // null pulls it back to the whole floor. Either undoes a pan and a zoom.
    focus(pieceId) {
      if ((pieceId || null) !== focused) home();
      focused = pieceId || null;
    },
    // Panning, in client coordinates: `grab` takes hold of the floor under
    // the pointer (false while travelling), `drag` carries it along, and
    // `release` lets go.
    grab(clientX, clientY) {
      if (trip || !width) return false;
      requestView();
      // Held where it is, even part-way through easing to a pick or a zoom.
      if (view.set) {
        const base = framing();
        zoom.goal = Math.min(Math.max(view.scale / base.scale, ZOOM_OUT), ZOOM_IN);
        pan.x = view.x - base.x;
        pan.y = view.y - base.y;
        view.scale = base.scale * zoom.goal;
      }
      pan.grab = { clientX, clientY, x: pan.x, y: pan.y, scale: view.scale };
      pan.homing = null;
      return true;
    },
    drag(clientX, clientY) {
      if (!pan.grab) return;
      requestView();
      pan.x = pan.grab.x - (clientX - pan.grab.clientX) / pan.grab.scale;
      pan.y = pan.grab.y - (clientY - pan.grab.clientY) / pan.grab.scale;
    },
    release() {
      pan.grab = null;
      requestView();
    },
    // Zooming: above 1 `factor` moves in, below 1 out, as far as the limits.
    // Given a pointer in client coordinates, what is under it stays under it;
    // without one the middle of the view does.
    zoom(factor, clientX, clientY) {
      if (trip || !(factor > 0) || !width) return;
      const next = Math.min(Math.max(zoom.goal * factor, ZOOM_OUT), ZOOM_IN);
      if (next === zoom.goal) return;
      requestView();
      pan.homing = null;
      const base = framing();
      if (clientX !== undefined) {
        const before = goal(base);
        const box = canvas.getBoundingClientRect();
        const offset = { x: clientX - box.left - width / 2, y: clientY - box.top - height / 2 };
        const point = { x: before.x + offset.x / before.scale, y: before.y + offset.y / before.scale };
        const scale = base.scale * next;
        pan.x = point.x - offset.x / scale - base.x;
        pan.y = point.y - offset.y / scale - base.y;
      }
      zoom.goal = next;
    },
    recenter: home,
    // `moved` while the view is panned or zoomed away from where the framing
    // would put it, `recentering` while it is on its way back.
    get moved() { return Math.hypot(pan.x, pan.y) > 0.5 || Math.abs(zoom.goal - 1) > 0.01; },
    get recentering() { return !!pan.homing; },
    // Which way the zoom has run out: 'in', 'out' or null.
    get zoomLimit() { return zoom.goal >= ZOOM_IN - 1e-3 ? 'in' : zoom.goal <= ZOOM_OUT + 1e-3 ? 'out' : null; },
    // Moves to another run's town, which lies towards `direction` ({ x, z })
    // on the map. The floor is cleared, so the next `update` sets the new town
    // as it already is, and the view slides over the ground between the two
    // and arrives at the framing's own zoom. With reduced motion it is there
    // at once.
    travel(direction) {
      invalidate();
      const leftDim = dim();
      endTrip();
      const left = town;
      const leftMain = main;
      stations.clear();
      leaving.clear();
      retired.clear();
      gone.clear();
      packets.length = deliveries.length = pages.length = rides.length = 0;
      islands.clear();
      judging = held = false;
      advisor = null;
      floorPlan = new Map();
      built = { worker: 0, subagent: 0 };
      waiting = delivered = 0;
      primed = false;
      highlighted = focused = pan.grab = pan.homing = null;
      hallPulse = -10;
      pan.x = pan.y = 0;
      zoom.goal = 1;
      // The hall moves on to the new town; the one left keeps a copy, pile and all.
      const copy = hall.root.cloneNode(true);
      resetPile();
      // The town left keeps its judge's scales; the hall ahead waits for its own run's.
      showNode(hall.scales, false);
      showNode(hall.hourglass.root, false);
      showNode(hall.limitArc.root, false);
      town = makeTown();
      stand(town, hall.root, 0);
      if (reducedMotion || last === null || !width) {
        left.root.remove();
        view.set = false;
        return;
      }
      copy._ffY = 0;
      left.pieces.prepend(copy);
      // Far enough that the town left has gone from view before the one
      // ahead comes in.
      const shift = tripShift(direction, Math.max(width, height) / view.scale * 1.25 + 600);
      place(left.root, shift.x, shift.y);
      trip = { left, start: now, remaining: 1, leftMain, leftDim, from: { x: view.x + shift.x, y: view.y + shift.y, scale: view.scale } };
      main = { state: 'idle' };
    },
    get travelling() { return !!trip; },
    get dim() { return dim(); },
    // Agents with no station yet, because every station is still working.
    get waiting() { return waiting; },
    hasStation(agentId) { return stations.has(agentId); },
    // The agents whose stations have been decommissioned, by id. The set is
    // the engine's own: read it, and compare its size to see it change.
    get retired() { return retired; },
    get delivered() { return delivered; },
    dispose() {
      disposed = true;
      resolve.done();
      container.style.removeProperty('--factory-stage-bg');
      canvas.remove();
    },
  };
}
