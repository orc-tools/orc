import { roomPhoto, wallRoomTimes } from './model-space.js';
import { span } from './span.js';

const aspect = 10 / 7;
const paneEdge = 14;
const bellFoot = 56;        // the bell hangs in the pane's top corner
const storeyMax = 132, frontMax = 96, frontMin = 54;

// How far each part of the page reaches past its own box: the composer's brick
// frame on all sides, and the legs under the tray.
const pageParts = [
  ['.nc-title, .qa-home-box', { side: 0, above: 0, below: 0 }],
  ['.newconv-prompt', { side: 28, above: 44, below: 44 }],
  ['.nc-tray', { side: 0, above: 0, below: trayLegHeight }],
];

// The tray's legs disappear when the composer fills a narrow pane.
function trayLegHeight(tray) {
  const legs = getComputedStyle(tray.closest('.nc-startbar'), '::after');
  return legs.display === 'none' ? 0 : parseFloat(legs.height);
}

// The parts of the page that stand in front of the wall, in pane pixels with
// the page scrolled to its top.
export function pageBlocks(view, frame, scrolled, floorY) {
  return pageParts.flatMap(([selector, reach]) => [...view.querySelectorAll(selector)].flatMap(el => {
    const box = el.getBoundingClientRect();
    const top = box.top - frame.top + scrolled;
    if (!box.width || !box.height || top >= floorY) return [];
    const below = typeof reach.below === 'function' ? reach.below(el) : reach.below;
    return [{ x: box.left - frame.left - reach.side, r: box.right - frame.left + reach.side,
      y: top - reach.above, b: top + box.height + below }];
  }));
}

// Where little rooms fit in the wall, in the order they open. Everything is in
// pane pixels. A room is ten studs by seven and stands on whole brick courses,
// clear of the page and the furniture. `print` is the size of the wall's photo.
export function roomSlots(wall, wanted = 0, maxRows = 7) {
  const { pane, floorY, course, blocks, print } = wall;
  if (!blocks.length) return [];
  const slots = [];
  const bench = { w: roomPhoto.bench.width * print, h: roomPhoto.bench.height * print };
  const shelves = { w: roomPhoto.shelves.width * print, h: roomPhoto.shelves.height * print };
  const overlaps = (room, box, gap) => room.x < box.r + gap && room.x + room.w > box.x - gap
    && room.y < box.b + gap && room.y + room.h > box.y - gap;
  const clear = room => room.x >= paneEdge && room.x + room.w <= pane.w - paneEdge && room.y >= bellFoot
    && !blocks.some(block => overlaps(room, block, 7));
  // `up` counts the courses between the floor line and the room's sill.
  const roomAt = (x, up, rows) => ({
    x, y: floorY - (up + rows) * course, w: rows * course * aspect, h: rows * course,
  });

  // Beside the composer. One column is centred in the space. More columns start
  // beside the composer and alternate storeys, like the bond of the wall.
  const page = { x: Math.min(...blocks.map(block => block.x)), r: Math.max(...blocks.map(block => block.r)) };
  const side = Math.min(page.x, pane.w - page.r);
  const rows = [7, 6, 5, 4].find(n => n <= maxRows && n * course <= storeyMax && n * course * aspect <= side - 2 * paneEdge) || 0;
  const width = rows * course * aspect, gap = Math.max(28, width * .3);
  const columns = rows ? Math.max(1, Math.floor((side - paneEdge) / (width + gap))) : 0;
  const aboveArt = Math.ceil(Math.max(bench.h, shelves.h) / course + .5);
  // Storeys line up across the wall, whether or not there is furniture below.
  const lowest = aboveArt % (rows + 1) || 1;
  for (let column = 0; column < columns; column++) for (const right of [false, true]) {
    const inner = columns === 1 ? (side - width) / 2 : gap + column * (width + gap);
    const x = right ? page.r + inner : page.x - inner - width;
    const overArt = right ? x + width > pane.w - shelves.w - paneEdge : x < bench.w + paneEdge;
    let shown = 0;
    for (let up = lowest, storey = 0; floorY - (up + rows) * course >= bellFoot; up += rows + 1, storey++) {
      if ((overArt && up < aboveArt) || (columns > 1 && (column + storey) % 2)) continue;
      const room = roomAt(x, up, rows);
      if (!clear(room)) continue;
      slots.push({ ...room, key: (right ? 'R' : 'L') + column + '-' + storey,
        rank: column * 7 + shown++ * 2.6 + (right ? .5 : 0) });
    }
  }

  // Behind the crew, one storey between the page and the floor. An even number
  // keeps the middle free for the arch. A phone has space for a closer pair.
  const middle = (page.x + page.r) / 2;
  const front = [[1, 5], [0, 5], [1, 4], [0, 4], [0, 3]].find(([up, n]) => n * course <= frontMax
    && n * course >= frontMin && clear(roomAt(middle - n * course * aspect / 2, up, n)));
  if (front) {
    const [up, n] = front, frontWidth = n * course * aspect;
    const reach = Math.min(middle - bench.w, pane.w - shelves.w - middle) - 12;
    const space = Math.floor((reach * 2 + frontWidth * .6) / (frontWidth * 1.6));
    const count = space >= 4 ? 4 : space >= 2 || reach >= frontWidth + 9 ? 2 : 0;
    const pitch = space >= 2 ? frontWidth * 1.6 : frontWidth + 18;
    const beside = slots.map(slot => ({ x: slot.x, y: slot.y, r: slot.x + slot.w, b: slot.y + slot.h }));
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * pitch;
      const room = roomAt(middle + off - frontWidth / 2, up, n);
      if (!clear(room) || beside.some(box => overlaps(room, box, 20))) continue;
      slots.push({ ...room, key: 'F' + i,
        rank: 1.2 + (Math.abs(off) / pitch - .5) * 3 + (off > 0 ? .5 : 0) });
    }
  }
  // A shorter wall can fit another storey with smaller rooms. Keep the
  // largest size that seats the crew, down to the same four-course minimum.
  if (slots.length < wanted && rows > 4) {
    const smaller = roomSlots(wall, wanted, rows - 1);
    if (smaller.length > slots.length) return smaller;
  }
  return slots.sort((a, b) => a.rank - b.rank);
}

export function roomsFor(crew) {
  return crew < 5 ? 0 : Math.min(Object.keys(wallRoomTimes).length, 2 + Math.floor((crew - 5) / 2));
}

// Shuffled, but the same rooms in the same order on every visit.
function roomOrder() {
  let seed = 2166136261;
  const names = Object.keys(wallRoomTimes);
  for (let i = names.length - 1; i > 0; i--) {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + i;
    const j = (seed >>> 0) % (i + 1);
    [names[i], names[j]] = [names[j], names[i]];
  }
  return names;
}

const roomArt = name => new URL('./home-room-' + name + '.webp', import.meta.url).href;

// The frame pushes out of the wall, then the shutter rolls up. Closing runs the
// same clocks backwards, so a room can turn round part-way.
const frameTime = 340, doorAt = 380, doorTime = 720, apart = 280;

export function wallRooms(horizon) {
  const layer = span('bricks-nooks', horizon);
  const rooms = new Map();  // by slot key
  const order = roomOrder();

  function settle(room) {
    for (const clock of room.clocks || []) {
      clock.onfinish = null;
      clock.cancel();
    }
    room.clocks = null;
    room.door?.remove();
    if (!room.closing) return;
    room.node.remove();
    rooms.delete(room.key);
  }

  function clocksFor(room, wait) {
    room.door = span('bricks-nook-door', room.node);
    const shutter = span('bricks-nook-shutter', room.door);
    const frame = room.node.animate([
      { opacity: 0, transform: 'scale(.9)' }, { opacity: 1, offset: .45 }, { opacity: 1, transform: 'scale(1)' },
    ], { duration: frameTime, delay: wait, endDelay: doorAt + doorTime - frameTime, fill: 'both',
      easing: 'cubic-bezier(.2, .9, .3, 1)' });
    const door = shutter.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-101%)' }],
      { duration: doorTime, delay: wait + doorAt, fill: 'both', easing: 'steps(9)' });
    door.onfinish = () => settle(room);
    room.clocks = [frame, door];
  }

  function open(key, name, wait, animate) {
    const node = span('bricks-nook', layer);
    node.dataset.room = name;
    const strip = span('bricks-nook-strip', span('bricks-nook-loop', node));
    strip.style.backgroundImage = 'url("' + roomArt(name) + '")';
    strip.style.setProperty('--nook-time', wallRoomTimes[name] + 's');
    const room = { key, name, node, closing: false, clocks: null, loading: animate };
    rooms.set(key, room);
    if (!animate) return room;
    clocksFor(room, wait);
    const { clocks } = room;
    for (const clock of clocks) clock.pause();
    const pictures = [name, 'shutter'].map(art => Object.assign(new Image(), { src: roomArt(art) }).decode());
    Promise.allSettled(pictures).then(() => {
      room.loading = false;
      if (room.clocks === clocks) for (const clock of clocks) clock.play();
    });
    return room;
  }

  function turn(room, closing, animate) {
    if (room.closing !== closing) {
      room.closing = closing;
      if (animate && !room.loading) {
        const resting = !room.clocks;
        if (resting) clocksFor(room, 0);
        for (const clock of room.clocks) {
          clock.playbackRate = closing ? -1 : 1;
          if (resting) clock.currentTime = doorAt + doorTime;
        }
        return;
      }
    }
    if (!animate || (closing && room.loading)) settle(room);
  }

  // Typing calls this for every new line, so touch only what has changed.
  function place(room, { x, y, w, h }, { floorY, left, zoom }) {
    const box = [left + x / zoom, (floorY - y - h) / zoom, w / zoom, h / zoom].map(n => n.toFixed(3) + 'px');
    if (room.box === box.join()) return;
    room.box = box.join();
    [room.node.style.left, room.node.style.bottom, room.node.style.width, room.node.style.height] = box;
  }

  return {
    // `left` is the pane's left edge and `zoom` the camera's, both as the
    // horizon sees them.
    frame(wall, crew, animate) {
      const wanted = roomsFor(crew);
      if (!wanted && !rooms.size) return;
      const slots = roomSlots(wall, wanted);
      layer.style.setProperty('--nook-px', (1 / wall.zoom).toFixed(4) + 'px');
      const showing = new Set(slots.slice(0, wanted).map(slot => slot.key));
      for (const room of [...rooms.values()]) turn(room, !showing.has(room.key), animate);
      // A room that is still closing may turn round, so use its name last.
      const shown = new Map([...rooms.values()].map(room => [room.name, room]));
      const spare = [...order.filter(name => !shown.has(name)), ...order.filter(name => shown.get(name)?.closing)];
      let opened = 0;
      for (const slot of slots) {
        const room = rooms.get(slot.key)
          || (showing.has(slot.key) && open(slot.key, spare.shift(), opened++ * apart, animate));
        if (room) place(room, slot, wall);
      }
    },
    // Whatever is opening or closing gets there at once when the wall stops.
    motion(moving) {
      if (!moving) for (const room of [...rooms.values()]) settle(room);
    },
  };
}
