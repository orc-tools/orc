// Which element of the built page is which layer in Figma, with no page in it.
// The run's own map comes first and what Claude worked out next. The rest is
// found from what a person would go by: the same words, the same place in the
// same thing, the same size and look, and a box round the same contents. A part
// it is not sure of stays alone, since a wrong pair calls a right build wrong.
//
// A part of either side is {id, in, kind, text, box, look}: `in` is the id of the
// part it sits in, `kind` is text, picture or box, and `look` is what lookOf() in
// element-facts.js read, or null.
import { isDrawn } from './element-facts.js';

const SURE = 0.72;
// How far ahead of the next best a pair must be.
const CLEAR = 0.07;
const ROUNDS = 8;
const WORDS = 60;
// The most candidate pairs weighed inside one part. Past it the words decide alone.
const WEIGHED = 400_000;

export const plainWords = text => String(text || '').toLowerCase().replace(/[‘’]/g, '\'').replace(/[“”]/g, '"')
  .replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().slice(0, WORDS).trim();

const right = box => box.x + box.width;
const bottom = box => box.y + box.height;
export const sameBox = (a, b, by = 2) => Math.abs(a.x - b.x) <= by && Math.abs(a.y - b.y) <= by
  && Math.abs(right(a) - right(b)) <= by && Math.abs(bottom(a) - bottom(b)) <= by;

const ratio = (a, b) => (Math.max(a, b) < 1 ? 1 : Math.max(0, Math.min(a, b) / Math.max(a, b)));
const near = (by, room) => Math.max(0, 1 - Math.abs(by) / room);

// How alike two boxes sit in the parts around them. What is pushed down by a
// taller heading above it still keeps its distance to the bottom.
function placeOf(a, aroundA, b, aroundB) {
  const along = (start, end, size) => {
    const from = (a[start] - aroundA[start]) - (b[start] - aroundB[start]);
    const to = (end(aroundA) - end(a)) - (end(aroundB) - end(b));
    return Math.min(Math.abs(from), Math.abs(to), Math.abs((from - to) / 2)) / Math.max(24, Math.min(80, aroundA[size] * 0.12));
  };
  return near(along('x', right, 'width'), 1) * near(along('y', bottom, 'height'), 1);
}

const alike = (a, b) => Math.max(0, 1 - Math.max(...a.map((channel, index) => Math.abs(channel - b[index]) / (index === 3 ? 1 : 255))) * 4);

// How alike two parts look, or null when either side has not been read.
function looksAlike(a, b, kind) {
  if (!a.look || !b.look) return null;
  if (kind === 'text') {
    const [x, y] = [a.look.type, b.look.type];
    if (!x || !y) return null;
    return 0.5 * near(x.size - y.size, 4) + 0.2 * near(x.weight - y.weight, 400) + 0.3 * alike(x.color, y.color);
  }
  if (!isDrawn(a.look) && !isDrawn(b.look)) return null;
  if (isDrawn(a.look) !== isDrawn(b.look)) return 0.2;
  return 0.6 * alike(a.look.fill, b.look.fill) + 0.2 * near(a.look.corners[0] - b.look.corners[0], 8)
    + 0.2 * (a.look.border.some(Boolean) === b.look.border.some(Boolean));
}

// How sure it is that two parts are one, from 0 to 1.
function likeness(layer, element, around) {
  const text = layer.kind === 'text';
  if (text !== (element.kind === 'text')) return 0;
  const { box } = layer, other = element.box;
  const place = placeOf(box, around.layer.box, other, around.element.box);
  if (!place) return 0;
  const look = looksAlike(layer, element, layer.kind);
  if (text) {
    if (layer.words && layer.words === element.words) return 0.7 + 0.3 * place;
    // Example data has other words in the build, so it takes the same place and type.
    const type = look ?? 0.75 * ratio(box.height, other.height);
    return 0.45 * place + 0.45 * type + 0.1 * ratio(box.height, other.height);
  }
  const size = ratio(box.width, other.width) * ratio(box.height, other.height);
  if (size < 0.4 || layer.words && element.words && layer.words !== element.words) return 0;
  const pictures = layer.kind === 'picture' && element.kind === 'picture' ? 0.05 : 0;
  return (look == null ? 0.55 * size + 0.45 * place : 0.45 * size + 0.35 * place + 0.2 * look) + pictures;
}

function treeOf(parts) {
  const nodes = new Map(parts.map((part, order) => [part.id, { ...part, order, words: plainWords(part.text), kids: [], up: null, match: null }]));
  for (const node of nodes.values()) {
    node.up = nodes.get(node.in) || null;
    node.up?.kids.push(node);
  }
  return nodes;
}
const holds = (outer, inner) => {
  for (let at = inner; at; at = at.up) if (at === outer) return true;
  return false;
};
const related = (a, b) => (holds(a, b) || holds(b, a)) && sameBox(a.box, b.box, 4);

// What is in a matched part and has no match, down to the next matched parts.
function loose(node, found = []) {
  for (const kid of node.kids) if (!kid.match) { found.push(kid); loose(kid, found); }
  return found;
}
const matchedIn = (node, found = []) => {
  for (const kid of node.kids) if (kid.match) found.push(kid); else matchedIn(kid, found);
  return found;
};
const inOrder = (a, b) => (Math.abs(a.box.y - b.box.y) > Math.min(a.box.height, b.box.height) / 2 ? a.box.y - b.box.y : a.box.x - b.box.x);

/**
 * Pairs the design's parts with the build's. `given` maps a layer's id to
 * {id, by}: an element somebody already named for it. Gives a map from layer to
 * {id, by}, where `by` is also words, place or contents for what it found itself.
 */
export function matchParts(design, built, given = new Map()) {
  const layers = treeOf(design), elements = treeOf(built);
  const found = new Map();
  const join = (layer, element, by) => {
    layer.match = element;
    element.match ||= layer;
    found.set(layer.id, { id: element.id, by });
  };
  for (const [id, { id: other, by }] of given) if (layers.has(id) && elements.has(other)) join(layers.get(id), elements.get(other), by);
  // The frame is the element it was measured from, whether or not the map says so.
  const [top] = layers.values(), [root] = elements.values();
  if (!top || !root) return found;
  if (!top.match && !root.match) join(top, root, 'place');

  // The same words, as many times in both, inside parts that are one.
  function byWords(from, to) {
    const said = new Map();
    const add = (node, side) => {
      if (node.kind !== 'text' || node.words.length < 2) return;
      if (!said.has(node.words)) said.set(node.words, [[], []]);
      said.get(node.words)[side].push(node);
    };
    from.forEach(node => add(node, 0));
    to.forEach(node => add(node, 1));
    let count = 0;
    for (const [mine, theirs] of said.values()) {
      if (!mine.length || mine.length !== theirs.length) continue;
      mine.sort(inOrder);
      theirs.sort(inOrder).forEach((element, index) => join(mine[index], element, 'words'));
      count += mine.length;
    }
    return count;
  }

  function byPlace(layer, element) {
    const from = loose(layer), to = loose(element);
    if (from.length * to.length > WEIGHED) return 0;
    const best = from.flatMap(mine => to.map(theirs => ({ mine, theirs, score: likeness(mine, theirs, { layer, element }) })))
      .filter(({ score }) => score > SURE - CLEAR).sort((a, b) => b.score - a.score || Math.abs(a.mine.order - a.theirs.order) - Math.abs(b.mine.order - b.theirs.order));
    let count = 0;
    for (const { mine, theirs, score } of best) {
      if (score < SURE || mine.match || theirs.match) continue;
      // A box that only wraps this one is not a rival.
      const rival = best.some(other => other.score > score - CLEAR && !(other.mine === mine && other.theirs === theirs)
        && (other.mine === mine ? !other.theirs.match && !related(other.theirs, theirs) : other.theirs === theirs && !other.mine.match && !related(other.mine, mine)));
      if (rival) continue;
      join(mine, theirs, 'place');
      count++;
    }
    return count;
  }

  // A box round parts that are already matched is the element round theirs.
  function byContents(layer) {
    const inside = matchedIn(layer).map(kid => kid.match);
    if (!inside.length || layer.kind === 'text') return 0;
    let at = inside[0];
    while (at && !inside.every(element => holds(at, element))) at = at.up;
    const own = new Set(inside);
    let best = null;
    for (; at && !(at.match && !own.has(at)); at = at.up) {
      if (at.match || matchedIn(at).some(element => !own.has(element))) continue;
      const size = ratio(layer.box.width, at.box.width) * ratio(layer.box.height, at.box.height);
      const look = looksAlike(layer, at, 'box');
      const score = look == null ? size : 0.7 * size + 0.3 * look;
      if (!best || score > best.score + 0.01) best = { at, score, size };
    }
    if (!best || best.size < (inside.length > 1 ? 0.55 : 0.75) || best.score < 0.6) return 0;
    join(layer, best.at, 'contents');
    return 1;
  }

  for (let round = 0, changed = 1; changed && round < ROUNDS; round++) {
    changed = 0;
    const pairs = () => [...layers.values()].filter(layer => layer.match && layer.kids.length && layer.match.kids.length);
    for (const layer of pairs()) changed += byWords(loose(layer), loose(layer.match));
    for (const layer of [...layers.values()].reverse()) if (!layer.match) changed += byContents(layer);
    if (!changed) for (const layer of pairs()) changed += byPlace(layer, layer.match);
  }
  // A part that moved to another place altogether still says the same thing.
  byWords([...layers.values()].filter(layer => !layer.match), [...elements.values()].filter(element => !element.match));
  return found;
}
