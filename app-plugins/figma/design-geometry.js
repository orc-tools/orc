// The Design tab's arithmetic, with no page in it: where the canvas is, what
// its rulers count, which part is under the pointer, and how a gap in Figma
// compares with the same gap in the build. A view is {x, y, scale}: a point in
// the design's own pixels is drawn at `x + point * scale`.
import { gapLines } from '/js/measure-gaps.js';

export const RULER = 20;
// As close as `orc-figma check` asks for, so the tab and Ship agree.
export const CLOSE = 1;
const SCALES = [0.05, 16];
const BOARD_GAP = 80;

export const clampScale = scale => Math.min(SCALES[1], Math.max(SCALES[0], scale));

// Zoom while the point under the pointer stays under it.
export function zoomAround(view, scale, x, y) {
  const next = clampScale(scale);
  const ratio = next / view.scale;
  return { scale: next, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio };
}

// The whole box in the pane, never larger than life, with room for its label.
export function fitView(box, pane) {
  const left = RULER + 26, top = RULER + 44, edge = 26;
  const scale = clampScale(Math.min(1, (pane.width - left - edge) / box.width, (pane.height - top - edge) / box.height));
  return { scale, x: left - box.x * scale, y: top - box.y * scale };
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

const EDGES = { top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' };

// The readout's rows: each gap in Figma beside the same one in the build. A
// side with no pair is null, and an edge with no gap there is 0.
export function compareGaps({ figma, built }) {
  const names = [...new Set([...(figma || []), ...(built || [])].map(line => line.side))];
  const value = (lines, side) => (lines ? Math.round(lines.find(line => line.side === side)?.value || 0) : null);
  return names.map(side => ({ side, name: EDGES[side] || '', figma: value(figma, side), built: value(built, side) }));
}

export function compareSizes(figma, built) {
  return [['Width', 'width'], ['Height', 'height']].map(([name, key]) => ({
    side: key, name, figma: figma ? Math.round(figma[key]) : null, built: built ? Math.round(built[key]) : null }));
}

export const isOff = ({ figma, built }) => figma != null && built != null && Math.abs(built - figma) > CLOSE;

export function differenceText(row) {
  if (row.figma == null || row.built == null) return '';
  if (!isOff(row)) return 'Matches';
  return row.built < row.figma ? `${row.figma - row.built} too small` : `${row.built - row.figma} too big`;
}

// Every layer of a frame with its box from the frame's own corner; Figma
// gives each one from its parent's.
export function flattenLayers(root) {
  const parts = [];
  const visit = (layer, x, y) => {
    if (layer.width != null && layer.height != null) {
      parts.push({ id: layer.id, name: layer.name, box: { x, y, width: Number(layer.width), height: Number(layer.height) } });
    }
    for (const child of layer.children || []) visit(child, x + Number(child.x || 0), y + Number(child.y || 0));
  };
  visit(root, 0, 0);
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
          width: item.width, height: item.height, image: item.image, frame: null, from: frame };
        boards.push(board);
      }
      if (item.own) Object.assign(board, { frame, name: frame.name, width: frame.width, height: frame.height, image: frame.image || board.image });
    }
  }
  // The frames Orc compares come first in the list; the others follow.
  return [...boards.filter(board => board.frame), ...boards.filter(board => !board.frame)];
}
