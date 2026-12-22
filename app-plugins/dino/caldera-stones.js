// The stones by the rex's ledge: one basalt column for each of the project's
// newest merges.
import { clamp, smooth } from '../../ui/yeet/stage.js';
import { STANDING } from '../../ui/yeet/world.js';
import { cut } from './caldera-engine.js';
import { PARTS } from './caldera-streams.js';

export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Where stones can stand, in painting pixels, as rows of columns from the back
// to the front: [foot, how tall each is, from the ledge outwards]. The columns
// of a row stand side by side and each row fills the gaps of the one behind.
// None stands in front of the rex or of the lava that falls behind it.
const ACROSS = 34;
const GROUPS = [
  // Steps from the tip of the ledge down into the lava.
  { x: 1346, out: -1, shade: 1, wet: true, rows: [[868, 86, 58, 36], [886, 78, 64, 46, 30], [904, 80, 62, 50, 34, 26], [922, 66, 58, 44, 32, 24], [941, 62, 50, 46, 30, 24]] },
  // Organ pipes against the rock in the corner, the tallest of them all, so
  // that a merge still raises something to look at when most of these stand.
  { x: 1862, out: 1, shade: .7, last: 7, rows: [[798, 92, 146, 182], [820, 74, 112, 150], [844, 56, 84, 118], [870, 40, 64, 86], [898, 32, 46, 62]] },
  // The low shelf in front.
  { x: 1652, out: 1, shade: .86, rows: [[906, 30, 38, 32, 42, 36], [924, 34, 28, 40, 34, 46], [941, 26, 36, 30, 44, 36, 48]] },
];
export const PLACES = GROUPS.flatMap(({ x, out, shade, wet = false, last = 0, rows }, group) => rows.flatMap(([foot, ...talls], row) => talls.map((tall, i) => {
  const seed = hash(group * 31 + row * 11.9 + i * 7.3 + 2), other = hash(group * 17 + row * 5.3 + i * 3.1 + 9), across = (i + (row % 2) * .5) * ACROSS;
  return { group, x: x + out * across + (seed - .5) * 5, y: foot + (other - .5) * 4, tall: tall * (.9 + .2 * seed), wide: 38 + 5 * other, seed, wet, shade,
    // The first to come up stand nearest to where their group begins.
    turn: Math.hypot(across, (foot - rows[0][0]) * 1.4) / 44 + group * .2 + seed * .5 + last };
})))
  .sort((a, b) => a.turn - b.turn).map((place, id) => ({ ...place, id, sheet: sheetFor(place) }));

// The painted column whose shape comes closest.
function sheetFor({ tall, wide, seed }) {
  const near = [...PARTS.stones].map((box, i) => [Math.abs(box[3] / box[2] - tall / wide) + (i % 3) * .12 * seed, box]).sort((a, b) => a[0] - b[0]);
  return near[Math.floor(seed * 2.99)][1];
}

// How many of `room` stones this many merges have raised: one each, up to the
// newest STANDING. A few places are left for the merges still to be seen.
export const standing = (merges, room) => Math.min(merges, STANDING, room - Math.min(12, Math.ceil(room / 4)));

const RISE_S = 2.8;

export function createStones() {
  // How far up each stone is, 0 to 1, and when it last came up.
  const stones = PLACES.map(place => ({ place, up: false, high: 0, from: null, heat: 0 }));
  let names = [], sees = () => true;
  const seen = () => stones.filter(({ place }) => sees(place));
  function raiseTo(count) {
    let up = seen().filter(stone => stone.up).length;
    for (const stone of seen()) {
      if (up >= count) break;
      if (stone.up) continue;
      stone.up = true;
      up++;
    }
  }
  const wanted = merges => standing(merges, seen().length);
  // The newest merges are the last to have come up.
  function give(newest) {
    const last = seen().filter(stone => stone.up).reverse();
    names = newest.slice(0, last.length).map((run, i) => ({ run, stone: last[i] }));
  }

  return {
    // The newest merges and the stone each one raised.
    get names() { return names; },
    get count() { return seen().filter(({ up }) => up).length; },
    // Stands as `merges` have built it. `shows` says which places are in sight,
    // and `kept` is what save() returned, less the stones of merges that are
    // about to raise one again.
    begin({ merges, newest, events }, shows, kept = []) {
      sees = shows;
      const again = new Set(events.flatMap(({ runs = [] }) => runs.map(({ id }) => id)));
      const up = new Set(kept.filter(({ run }) => !again.has(run)).map(({ id }) => id));
      for (const stone of stones) Object.assign(stone, { up: up.has(stone.place.id), from: null, heat: 0 });
      raiseTo(wanted(merges));
      for (const stone of stones) stone.high = Number(stone.up);
      give(newest);
    },
    // The run list can still be arriving, so this catches up without a show.
    // The first `coming` of the newest are still to be raised.
    catchUp({ merges, newest }, coming) {
      raiseTo(wanted(merges - coming));
      if (names.length < newest.length - coming) give(newest.slice(coming));
    },
    // One more merge: the nearest place in sight with no stone gets one, red
    // hot. With none left, the last stone is made again.
    raise(run, now) {
      const room = seen(), stone = room.find(({ up }) => !up) || room.at(-1);
      if (!stone) return null;
      Object.assign(stone, { up: true, from: now, high: 0 });
      names = [{ run, stone }, ...names.filter(name => name.stone !== stone)].slice(0, STANDING);
      return stone;
    },
    // The stones that are up, each with the run it is named after, if any.
    save: () => stones.filter(({ up }) => up).map(stone => ({ id: stone.place.id, run: names.find(name => name.stone === stone)?.run.id })),
    // Moves every stone, adds it to the picture and says whether any is still
    // on its way. `shake(stone, how fast)` hears of the ones coming up.
    frame(now, dt, engine, shake) {
      let moving = false;
      for (const stone of stones) {
        if (stone.from === null) {
          moving ||= Math.abs(Number(stone.up) - stone.high) > .01;
          stone.high += (Number(stone.up) - stone.high) * (1 - Math.exp(-dt * 1.6));
          continue;
        }
        const t = now - stone.from;
        stone.high = smooth(clamp(t / RISE_S)) * (1 + .02 * Math.sin(t * 9) * Math.exp(-t * 1.2));
        stone.heat = .95 * smooth(clamp(t * 3)) * Math.exp(-Math.max(0, t - 2.2) / 5.5);
        moving ||= t < 3.4;
        if (t < RISE_S) shake(stone, 1 - t / RISE_S);
        if (t > 3 && stone.heat < .004) Object.assign(stone, { from: null, heat: 0 });
      }
      for (const { place, high, heat } of [...stones].sort((a, b) => a.place.y - b.place.y)) {
        if (high < .02) continue;
        const { x, y, tall, wide, wet, shade, sheet, seed } = place, ring = Math.max(heat, wet ? .3 : 0);
        if (ring > .02) engine.add('pieces', x, y - 2, wide * 2.1, wide * .62, 0, 0, 0, 0, 1, 1, 1, Math.min(1, ring), 6, 0, 0, seed);
        engine.add('pieces', x, y + 3, wide, tall, ...(seed > .5 ? cut(sheet) : mirrored(cut(sheet))), shade, shade, shade, heat, 0, wet ? 1.5 : .3, Math.min(1, high), seed);
        if (heat > .05) engine.add('lamps', x, y - tall * high * .4, 130, .7, 1, .42, .12, heat * .5);
      }
      return moving;
    },
  };
}
const mirrored = ([a, b, c, d]) => [c, b, a, d];
