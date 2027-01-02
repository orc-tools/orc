// The Design tab's arithmetic, with no page in it: where the canvas is, what
// its rulers count, which part is under the pointer, and how a gap in Figma
// compares with the same gap in the build. A view is {x, y, scale}: a point in
// the design's own pixels is drawn at `x + point * scale`.
import { gapLines } from './measure-gaps.js';
import { Transform, zoomAround as anchored } from './zoom.js';

export const RULER = 20;
// As close as `orc-figma check` asks for, so the tab and Ship agree.
export const CLOSE = 1;
const SCALES = [0.05, 16];
const BOARD_GAP = 80;

export const clampScale = scale => Math.min(SCALES[1], Math.max(SCALES[0], scale));

// Zoom while the point under the pointer stays under it.
export function zoomAround(view, scale, x, y) {
  const next = clampScale(scale);
  const to = anchored(new Transform(view.scale, view.x, view.y), next, x, y);
  return { scale: next, x: to.x, y: to.y };
}

// What stays clear round a frame, with room for its label over it.
const CLEAR = { x: RULER + 26, y: RULER + 44, end: 26 };
// The whole box in the pane, never larger than life, in the middle of its width.
// `largest` lets it go further.
export function fitView(box, pane, largest = 1) {
  const scale = clampScale(Math.min(largest, (pane.width - CLEAR.x - CLEAR.end) / box.width, (pane.height - CLEAR.y - CLEAR.end) / box.height));
  return { scale, x: Math.max(CLEAR.x, (RULER + pane.width - box.width * scale) / 2) - box.x * scale, y: CLEAR.y - box.y * scale };
}

const CLOSER = 1.25;
// Both pictures are taken at twice their size, so they are sharp up to here.
const CLOSEST = 2;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function boundsOf(boxes) {
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

// A few parts up close, in the middle of the pane, but never past the frame's
// own edges.
export function closeView(box, frame, pane) {
  const room = 24;
  const { scale } = fitView({ x: 0, y: 0, width: box.width + room * 2, height: box.height + room * 2 }, pane, CLOSEST);
  const whole = fitView(frame, pane, scale);
  const along = (axis, size) => {
    const space = pane[size] - CLEAR[axis] - CLEAR.end, first = CLEAR[axis] - frame[axis] * scale;
    if (frame[size] * scale <= space) return whole[axis];
    return clamp(CLEAR[axis] + space / 2 - (box[axis] + box[size] / 2) * scale, first + space - frame[size] * scale, first);
  };
  return { scale, x: along('x', 'width'), y: along('y', 'height') };
}

export function inSight(box, view, pane) {
  const left = view.x + box.x * view.scale, top = view.y + box.y * view.scale;
  return left >= RULER && top >= RULER && left + box.width * view.scale <= pane.width && top + box.height * view.scale <= pane.height;
}

// Where to go to see `box`: up close where that is closer than the whole frame
// by enough to be worth it, else the whole frame. Null when it is already in
// sight at about that size.
export function lookAt(box, frame, pane, view) {
  const whole = fitView(frame, pane), near = closeView(box, frame, pane);
  const next = near.scale >= whole.scale * CLOSER ? near : whole;
  return inSight(box, view, pane) && view.scale >= next.scale / CLOSER ? null : next;
}

// Part of the way from one view to another: the middle of what is on show and
// the zoom move together, so the picture never swings past where it is going.
export function between(from, to, pane, part) {
  if (part >= 1) return to;
  const middle = (view, axis, size) => (pane[size] / 2 - view[axis]) / view.scale;
  const scale = from.scale * (to.scale / from.scale) ** part;
  const at = (axis, size) => {
    const a = middle(from, axis, size), b = middle(to, axis, size);
    return pane[size] / 2 - (a + (b - a) * part) * scale;
  };
  return { scale, x: at('x', 'width'), y: at('y', 'height') };
}

// The smallest 1, 2 or 5 step whose ticks leave room for their numbers.
export function tickStep(scale, room = 56) {
  for (let power = 1; ; power *= 10) {
    for (const step of [1, 2, 5]) if (step * power * scale >= room) return step * power;
  }
}

// The ticks along a ruler of `length`, whose zero is drawn at `zero`.
export function ticks(zero, scale, length) {
  const step = tickStep(scale);
  const marks = [];
  for (let n = Math.ceil((RULER - zero) / (step * scale)); zero + n * step * scale < length; n++) {
    marks.push({ at: zero + n * step * scale, value: n * step });
  }
  return marks;
}

const holds = (box, x, y) => x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;

// The smallest part under a point: the one drawn on top of what holds it.
export function partAt(parts, x, y) {
  let found = null;
  for (const part of parts) {
    if (holds(part.box, x, y) && (!found || part.box.width * part.box.height <= found.box.width * found.box.height)) found = part;
  }
  return found;
}

const within = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5
  && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;

export function relationOf(a, b) {
  if (within(a, b)) return within(b, a) ? null : 'inside';
  return within(b, a) ? 'around' : null;
}

// Which ways the second part sits clear of the first, touching included.
function waysApart(a, b) {
  const clear = { down: b.y - a.y - a.height, up: a.y - b.y - b.height, across: b.x - a.x - a.width, back: a.x - b.x - b.width };
  return Object.keys(clear).filter(way => clear[way] >= -0.5);
}

// The gaps from one part to another on each side that has both. Figma says
// how the two sit, so a part that spilled out of its frame in the build, or
// over the part beside it, is still measured between the same edges.
export function measurePair(from, to) {
  const sides = ['figma', 'built'].filter(side => from[side] && to[side]);
  if (!sides.length) return { figma: null, built: null };
  const relation = relationOf(from[sides[0]].box, to[sides[0]].box);
  const ways = sides.map(side => waysApart(from[side].box, to[side].box)).find(found => found.length) || null;
  const measured = { figma: null, built: null };
  for (const side of sides) measured[side] = gapLines(from[side].box, to[side].box, relation, ways);
  return measured;
}

// Where a gap's number goes: the middle of its line. The space round a part has a
// side the part is not on, `away`, -1 or 1, and a number too big for the gap moves
// that way until it is clear of the part.
export function numberSpot({ x1, y1, x2, y2 }, away, { width, height }, scale) {
  const down = x1 === x2, long = Math.abs(down ? y2 - y1 : x2 - x1) * scale;
  const by = away ? away * Math.max(0, (down ? height : width) + 4 - long) / 2 / scale : 0;
  return { x: (x1 + x2) / 2 + (down ? 0 : by), y: (y1 + y2) / 2 + (down ? by : 0) };
}

const EDGES = { top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' };

// The readout's rows: each gap in Figma beside the same one in the build. A
// side with no pair is null, and an edge with no gap there is 0.
export function compareGaps({ figma, built }) {
  const names = [...new Set([...(figma || []), ...(built || [])].map(line => line.side))];
  const value = (lines, side) => (lines ? Math.round(lines.find(line => line.side === side)?.value || 0) : null);
  return names.map(side => ({ side, name: EDGES[side] || '', figma: value(figma, side), built: value(built, side) }));
}

export const isOff = ({ figma, built }) => figma != null && built != null && Math.abs(built - figma) > CLOSE;

// The gaps to show for a pair. A line of what is off is about one edge, so only
// the edge with its two numbers counts when there is one.
export function gapsFor(from, to, item = null) {
  const measured = measurePair(from, to);
  const rows = compareGaps(measured);
  const one = item?.kind === 'size' ? rows.filter(row => row.figma === item.figma && row.built === item.built) : [];
  return { measured, rows: one.length ? one : rows };
}

// Where a line's dot goes on the built side: the middle of its gap, else the
// top right corner of its part, or of the part missing there.
export function dotSpot(line, from, to) {
  if (to) {
    const { measured, rows } = gapsFor(from, to, line);
    const gap = measured.built?.find(entry => entry.side === rows[0]?.side);
    if (gap) return { x: (gap.x1 + gap.x2) / 2, y: (gap.y1 + gap.y2) / 2 };
  }
  const box = (from.built || from.figma).box;
  return { x: box.x + box.width, y: box.y };
}

// What to shade for an open line on one side: each gap from edge to edge of the
// parts it is between, or the part whose own size is off. `down` is whether the
// number is a height.
export function bandsFor(line, from, to, side) {
  const own = from[side]?.box;
  if (!own || line.kind !== 'size') return [];
  if (!to) return [{ down: line.what !== 'width', value: line[side], off: isOff(line), box: own }];
  if (!to[side]) return [];
  const { measured, rows } = gapsFor(from, to, line);
  const around = boundsOf([own, to[side].box]);
  return (measured[side] || []).flatMap(gap => {
    const row = rows.find(entry => entry.side === gap.side);
    if (!row) return [];
    const down = gap.x1 === gap.x2;
    const box = down ? { ...around, y: Math.min(gap.y1, gap.y2), height: Math.abs(gap.y2 - gap.y1) }
      : { ...around, x: Math.min(gap.x1, gap.x2), width: Math.abs(gap.x2 - gap.x1) };
    return [{ down, value: Math.round(gap.value), off: isOff(row), box }];
  });
}

// Every layer of a frame with its box from the frame's own corner; Figma
// gives each one from its parent's.
export function flattenLayers(root) {
  const parts = [];
  const visit = (layer, x, y, around) => {
    if (layer.width != null && layer.height != null) {
      parts.push({ id: layer.id, in: around, name: layer.name, type: layer.type, text: layer.type === 'text' ? layer.name : '',
        box: { x, y, width: Number(layer.width), height: Number(layer.height) } });
    }
    for (const child of layer.children || []) visit(child, x + Number(child.x || 0), y + Number(child.y || 0), layer.id);
  };
  visit(root, 0, 0, null);
  return parts;
}

// Where each frame goes on the canvas: the ones Orc read and the ones beside
// them in Figma keep their places from Figma. A frame from elsewhere goes to
// the right of what is already there.
export function layOutBoards(frames) {
  const boards = [];
  const keyOf = (frame, id) => `${frame.fileKey}/${id}`;
  const find = key => boards.find(board => board.key === key);
  for (const frame of frames) {
    const around = [{ id: frame.nodeId, x: 0, y: 0, width: frame.width, height: frame.height, own: true }, ...(frame.nearby || [])];
    const anchor = around.map(item => ({ item, board: find(keyOf(frame, item.id)) })).find(({ board }) => board);
    let origin = { x: 0, y: 0 };
    if (anchor) origin = { x: anchor.board.x - anchor.item.x, y: anchor.board.y - anchor.item.y };
    else if (boards.length) {
      origin = { x: Math.max(...boards.map(board => board.x + board.width)) + BOARD_GAP - Math.min(...around.map(item => item.x)), y: 0 };
    }
    for (const item of around) {
      const key = keyOf(frame, item.id);
      let board = find(key);
      if (!board) {
        board = { key, id: item.id, name: item.name, x: origin.x + item.x, y: origin.y + item.y,
          width: item.width, height: item.height, image: item.image, imageBox: item.imageBox, frame: null, from: frame };
        boards.push(board);
      }
      if (item.own) Object.assign(board, { frame, from: frame, name: frame.name, width: frame.width, height: frame.height, image: frame.image || board.image, imageBox: frame.image ? frame.imageBox : board.imageBox });
    }
  }
  // The frames Orc compares come first in the list; the others follow.
  return [...boards.filter(board => board.frame), ...boards.filter(board => !board.frame)];
}
