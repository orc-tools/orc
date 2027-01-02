// The two sides of a frame as parts to point at and compare: Figma's layers with
// what its code says is inside each component, and the elements of the built page.
// design-match.js then says which is which. Figma gives the parts of a component
// no place, so the code's own CSS is laid out off screen, inside the box Figma
// did give, and read with the function that read the built page.
import { boxOf, lookOf } from './element-facts.js';
import { flattenLayers } from './design-geometry.js';
import { matchParts, sameBox } from './design-match.js';

const SHAPES = new Set(['vector', 'boolean-operation', 'ellipse', 'star', 'polygon', 'line', 'slice']);
const PICTURES = new Set(['img', 'svg', 'canvas', 'video', 'picture']);
const CONTROLS = new Set(['input', 'textarea', 'select', 'button', 'hr']);
// An icon and what is drawn in it are one thing to point at.
const ICON = 48;
const EDGES = ['x', 'y', 'width', 'height'];
// figma_looks.py lets none of these through from Figma's code. The file is the
// run's own, so this does not take its word for it.
const REACHES = /[;{}<>@\\]|(?:url|image|image-set|src|attr|env|var|element)\(/i;

function draw(nodes, { width, height }) {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `all: initial; position: fixed; left: 0; top: 0; width: ${Number(width)}px; height: ${Number(height)}px; visibility: hidden; pointer-events: none; contain: strict`;
  const shadow = host.attachShadow({ mode: 'closed' });
  const drawn = [];
  for (const node of nodes) {
    let made;
    if (typeof node.text === 'string') made = document.createTextNode(node.text);
    else {
      made = document.createElement('div');
      made.style.cssText = 'box-sizing: border-box; border: 0 solid';
      for (const [name, value] of Object.entries(node.css || {})) if (!REACHES.test(value)) made.style.setProperty(name, value);
    }
    const around = drawn[node.in];
    drawn.push(made);
    (around?.nodeType === 1 ? around : shadow).append(made);
  }
  document.body.append(host);
  return { host, drawn };
}

// Every named element of one answer: its box from the outermost one's corner, its
// words and how it looks. `rough` is which sides of the box depend on how wide a
// font draws, which this computer may not have, and `spills` is whether what is in
// it needs more room than it has, so Figma must place that some other way.
function placeCode({ id: top, nodes }, size) {
  const { host, drawn } = draw(nodes, size);
  try {
    const words = nodes.map(node => typeof node.text === 'string');
    const own = nodes.map((node, number) => (words[number] ? null : node.id || (node.name ? `${top}~${number}` : null)));
    const holder = number => {
      let at = nodes[number].in;
      while (at >= 0 && !own[at]) at = nodes[at].in;
      return at;
    };
    const place = () => drawn.map((element, number) => {
      if (!own[number]) return null;
      return boxOf(element);
    });
    const says = new Map();
    const looks = drawn.map((element, number) => (own[number] ? lookOf(element) : null));
    nodes.forEach((node, number) => {
      if (words[number]) return says.set(holder(number), `${says.get(holder(number)) || ''}${node.text}`);
      // Figma can draw a part's border as an element of its own laid over it.
      const look = looks[node.in];
      if (own[number] || !look || look.border.some(Boolean) || node.css?.position !== 'absolute') return null;
      if (!sameBox(drawn[number].getBoundingClientRect(), drawn[node.in].getBoundingClientRect(), 1)) return null;
      const { border, line } = lookOf(drawn[number]);
      return border.some(Boolean) && Object.assign(look, { border, line });
    });
    // A stroke takes no room in Figma's layout, and a border does on a page.
    drawn.forEach((element, number) => { if (!words[number]) element.style.borderWidth = '0'; });
    const exact = place(), origin = exact[0];
    const spills = drawn.map((element, number) => !words[number] && element.scrollHeight > element.clientHeight + 2);
    for (const element of drawn.filter((_, number) => words[number]).map(node => node.parentElement)) {
      const { fontSize, letterSpacing } = getComputedStyle(element);
      element.style.letterSpacing = `${(parseFloat(letterSpacing) || 0) + parseFloat(fontSize) * 0.06}px`;
    }
    const wider = place();
    return exact.flatMap((box, number) => {
      if (!box?.width || !box.height) return [];
      const rough = Object.fromEntries(EDGES.map(edge => [edge, Math.abs(box[edge] - wider[number][edge]) > 0.01]));
      return [{ id: own[number], in: own[holder(number)] || null, name: nodes[number].name || '', text: (says.get(number) || '').replace(/\s+/g, ' ').trim(),
        filled: Boolean(nodes[number].picture), box: { ...box, x: box.x - origin.x, y: box.y - origin.y }, look: looks[number], rough, spills: spills[number] }];
    });
  } finally {
    host.remove();
  }
}

const small = box => box.width <= ICON && box.height <= ICON;

// Figma's side: each layer of the outline, with its look and words from the code,
// and the parts of components the outline leaves out.
export function designParts(root, answers = []) {
  const layers = new Map(flattenLayers(root).map(layer => [layer.id, { ...layer, kind: layer.type === 'text' ? 'text' : SHAPES.has(layer.type) ? 'picture' : 'box' }]));
  const inner = new Map();
  for (const answer of answers) {
    const top = layers.get(answer?.id);
    if (!top || !Array.isArray(answer.nodes) || !answer.nodes.length) continue;
    const placed = placeCode(answer, top.box), byId = new Map(placed.map(item => [item.id, item]));
    for (const item of placed) {
      const layer = layers.get(item.id);
      if (layer) {
        if (!layer.look) Object.assign(layer, { look: item.look, text: item.text || layer.text, ...(item.filled && { kind: 'picture' }) });
        continue;
      }
      if (inner.has(item.id)) continue;
      // From the nearest layer Figma placed itself, so nothing adds up on the way in.
      let from = item;
      while (from && !layers.has(from.id)) from = byId.get(from.in);
      const at = from && layers.get(from.id).box;
      if (!at) continue;
      inner.set(item.id, { ...item, kind: item.text ? 'text' : item.filled ? 'picture' : 'box', inner: true,
        // Where that layer came out another height here, what is in it is somewhere else in Figma too.
        guess: from.spills || Math.abs(from.box.height - at.height) > 2,
        box: { ...item.box, x: at.x + item.box.x - from.box.x, y: at.y + item.box.y - from.box.y } });
    }
  }
  const all = new Map([...layers, ...inner]);
  const speaks = new Set(), shaped = new Set();
  for (const part of all.values()) {
    if (part.text) for (let at = part; at; at = all.get(at.in)) speaks.add(at.id);
    if (part.kind === 'picture') shaped.add(part.in);
  }
  // An icon is a small part with shapes in it and no words. Its strokes are not parts to compare.
  const isIcon = part => part && small(part.box) && shaped.has(part.id) && !speaks.has(part.id);
  const inIcon = part => { for (let at = all.get(part.in); at; at = all.get(at.in)) if (isIcon(at)) return true; return false; };
  const kept = new Map([...all].filter(([, part]) => (part.box.width || part.box.height) && !inIcon(part)));
  const around = part => { let at = part.in; while (at && !kept.has(at)) at = all.get(at)?.in; return at || null; };
  return [...kept.values()].map(part => ({ ...part, in: around(part), name: part.name || part.text || 'Part', kind: isIcon(part) ? 'picture' : part.kind }));
}

// The build's side, from the page's elements as `orc-figma check` listed them.
export function builtParts(elements) {
  const labelled = new Set(elements.filter(element => element.tag === '#text').map(element => element.in));
  const parts = elements.map((element, id) => ({
    id, in: element.in ?? null, layer: element.layer || null, tag: element.tag, name: element.name || `<${element.tag}>`, text: element.text || '',
    selector: element.selector, look: element.look || null, box: Object.fromEntries(EDGES.map(edge => [edge, Number(element[edge]) || 0])),
    kind: PICTURES.has(element.tag) ? 'picture' : element.text && !labelled.has(id) && !CONTROLS.has(element.tag) ? 'text' : 'box',
  }));
  // Before a check said what each one sits in: the smallest one before it that holds it.
  if (elements.some(element => element.in === undefined)) {
    const holds = (outer, box) => outer.x <= box.x + 1 && outer.y <= box.y + 1
      && outer.x + outer.width >= box.x + box.width - 1 && outer.y + outer.height >= box.y + box.height - 1;
    const area = ({ box }) => box.width * box.height;
    for (const part of parts) {
      let around = null;
      for (const other of parts.slice(0, part.id)) if (holds(other.box, part.box) && (!around || area(other) <= area(around))) around = other;
      part.in = around ? around.id : null;
    }
  }
  return parts;
}

// Whether a part is something a person sees, not only what holds other parts.
function counts(part) {
  if (part.kind !== 'box' || CONTROLS.has(part.tag)) return true;
  const { look, up } = part;
  if (!look) return part.type === 'instance';
  const filled = look.fill[3] > 0.02 && !(up?.look?.fill && look.fill.every((channel, index) => Math.abs(channel - up.look.fill[index]) < 0.01));
  return Boolean(filled || look.picture || look.shadow || look.border.some(Boolean));
}

/**
 * Pairs the two sides. A built part's `layer` is the run's own map, and `worked`
 * what Claude worked out: {pairs: [{layer, element, same, why}], alone: [{layer or
 * element, why}]}. Every part gets `match`, the part it is on the other side or
 * null, `by`, who said so, and `why`, with the part it is in as `up` and the ones
 * in it as `kids`. Gives what a person can see that has no match.
 */
export function pairSides(figma, built, worked = {}) {
  const layers = new Map(figma.map(part => [part.id, part]));
  const labels = new Map(built.filter(part => part.tag === '#text').map(part => [part.in, part]));
  const alone = new Map((worked.alone || []).map(item => [item.layer ?? item.element, item.why]));
  const given = new Map(), told = new Map();
  for (const part of built) {
    const layer = layers.get(part.layer);
    // A layer of words is the words in an element, not the box round them.
    if (layer) given.set(layer.id, { id: (layer.kind === 'text' && labels.get(part.id) || part).id, by: 'run' });
  }
  for (const pair of worked.pairs || []) {
    if (!layers.has(pair.layer) || !built[pair.element] || given.has(pair.layer)) continue;
    given.set(pair.layer, { id: pair.element, by: 'claude' });
    told.set(pair.layer, pair);
  }
  for (const [parts, around] of [[figma, part => layers.get(part.in)], [built, part => built[part.in]]]) {
    for (const part of parts) Object.assign(part, { match: null, by: null, why: alone.get(part.id) || '', up: around(part) || null, kids: [] });
    for (const part of parts) part.up?.kids.push(part);
  }
  for (const [id, { id: element, by }] of matchParts(figma, built, given)) {
    const layer = layers.get(id), part = built[element];
    Object.assign(layer, { match: part, by, why: told.get(id)?.why || '', same: told.get(id)?.same });
    // One element can draw two layers. It answers to the one found without Claude.
    if (!part.match || (part.by === 'claude' && by !== 'claude')) Object.assign(part, { match: layer, by, why: layer.why, same: layer.same });
  }
  const inPicture = part => { for (let at = part.up; at; at = at.up) if (at.kind === 'picture') return true; return false; };
  const left = part => !part.match && !alone.has(part.id) && counts(part) && !inPicture(part) && partFor(part) === part;
  return { layers: figma.filter(left), elements: built.filter(left) };
}

// The part to show for the smallest one under the pointer. One that only holds
// others, wraps a part of the same size or is all there is in an icon button
// gives way to the one that has a match, or that is a thing of its own.
export function partFor(part) {
  const { up } = part;
  if (part.match || !up) return part;
  if (counts(part)) {
    if (up.match && sameBox(up.box, part.box) && up.kind === part.kind) return up;
    const icon = part.kind === 'picture' && small(up.box) && up.kids.every(({ kind }) => kind === 'picture');
    return icon && (up.match || counts(up)) ? partFor(up) : part;
  }
  for (let at = up; at; at = at.up) if (at.match || counts(at)) return at;
  return part;
}
