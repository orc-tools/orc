// The Servers floor: every project is a stack of server blocks on an
// isometric floor, drawn as one SVG with a button over each stack that picks
// it. Pinned projects stand in the front row as big towers on a plinth, in
// their own colour; the rest sit small and grey behind them, and a project
// with no dev server is an empty dashed plot.
//
// Layout and markup are pure, so they can be tested without a page. The
// caller measures the floor's width and passes what it drew last time, so a
// block moves only when its own state changed.

import { esc } from './dom-text.js';

// tan(30°): the slope of an isometric edge.
const K = 0.5774;
const TAG_HEIGHT = 38;
const TAG_GAP = 10;
const SIDE = 16;
const TOP = 14;
const BOTTOM = 40;

// A pinned tower and a stack at the back. `a` is a block's face width; a
// block's height is `base` when it holds no memory reading and grows by up to
// `span` with its share of the largest server on the page, and a whole
// stack is squeezed to `max`.
const SIZES = {
  tower: { a: 80, base: 20, span: 60, max: 210, plinth: 14, plinthHeight: 12, label: 13, gap: 36 },
  back: { a: 46, base: 12, span: 22, max: 84, plinth: 6, plinthHeight: 0, label: 11, gap: 18 },
};
export function starIcon() {
  return '<svg class="servers-star" width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8Z"/></svg>';
}

// A project's own hue, from its path, so it keeps its colour wherever it
// stands. FNV-1a spreads near-alike paths further apart than a plain sum.
export function projectHue(key) {
  let hash = 0x811c9dc5;
  for (const ch of String(key ?? '')) hash = Math.imul(hash ^ ch.codePointAt(0), 0x01000193) >>> 0;
  return hash % 360;
}

const round = value => Math.round(value * 10) / 10;
const points = list => list.map(([x, y]) => `${round(x)},${round(y)}`).join(' ');

// What one block is: lit and running, dark and stopped, red and failed, or
// waiting on a start, stop or restart.
function blockHeight(block, size, largest) {
  if (block.state === 'fail') return size.base + 6;
  if (block.state !== 'on' && !(block.state === 'wait' && block.bytes)) return size.base;
  if (!block.bytes) return size.base + Math.round(size.span / 5);
  return size.base + Math.round(size.span * Math.min(1, block.bytes / largest));
}

// What a label says, which is all its width depends on.
export const tagText = stack => `${stack.pinned ? '*' : ''}${stack.name}|${stack.sub}|${stack.path || ''}`;

// How wide a stack's label is, so labels in a row never touch: as measured
// on the page when it has been (`widthOf`), else a generous guess.
function tagWidth(stack, widthOf) {
  const measured = widthOf?.(stack);
  if (measured) return measured;
  const name = stack.name.length * 7.4 + 22 + (stack.pinned ? 16 : 0);
  const sub = Math.max(stack.sub.length, stack.path ? stack.path.length * 1.1 : 0) * 6.3 + 22;
  return Math.max(name, sub);
}

function footprint(stack) {
  const size = stack.pinned ? SIZES.tower : SIZES.back;
  return 2 * (size.a + size.plinth);
}

// Pack a group into rows that fit the width, centring each row.
function packRows(stacks, width, widthOf) {
  const usable = Math.max(120, width - 2 * SIDE);
  const rows = [];
  let row = [], used = 0;
  for (const stack of stacks) {
    const size = stack.pinned ? SIZES.tower : SIZES.back;
    const slot = Math.max(footprint(stack), tagWidth(stack, widthOf)) + size.gap;
    if (row.length && used + slot > usable + size.gap) {
      rows.push({ stacks: row, used });
      row = [];
      used = 0;
    }
    row.push({ stack, slot });
    used += slot;
  }
  if (row.length) rows.push({ stacks: row, used });
  return rows;
}

// Where every stack and block goes on a floor `width` wide. Back rows come
// first, so they sit higher up and further away; pinned towers fill the
// front, the first pinned at the front left.
export function layoutFloor(stacks, width, widthOf = null) {
  const largest = Math.max(1, ...stacks.flatMap(stack => stack.blocks.map(block => block.bytes || 0)));
  const pinned = stacks.filter(stack => stack.pinned);
  const back = stacks.filter(stack => !stack.pinned);
  const pinnedRows = packRows(pinned, width, widthOf);
  const rows = [...packRows(back, width, widthOf), ...pinnedRows.reverse()];
  const items = [];
  let lastBase = null;
  for (const row of rows) {
    const placed = row.stacks.map(({ stack, slot }, index) => {
      const size = stack.pinned ? SIZES.tower : SIZES.back;
      let heights = stack.blocks.map(block => blockHeight(block, size, largest));
      const total = heights.reduce((sum, h) => sum + h, 0);
      if (total > size.max) heights = heights.map(h => Math.max(6, Math.floor(h * size.max / total)));
      const tall = heights.reduce((sum, h) => sum + h, 0) + size.plinthHeight;
      const b = size.a * K;
      // Back stacks step back and forth a little, as on a real floor.
      const stagger = !stack.pinned && index % 2 ? 12 : 0;
      const tag = TAG_HEIGHT + (stack.path ? 16 : 0);
      return { stack, size, slot, heights, tall, b, stagger, tag,
        above: tag + TAG_GAP + tall + b, below: (size.a + size.plinth) * K + stagger };
    });
    const above = Math.max(...placed.map(item => item.above - item.stagger));
    const below = Math.max(...placed.map(item => item.below));
    // A row's labels start just under the row behind it, so a tower in front
    // covers that row's floor but never its blocks or labels.
    const base = lastBase === null ? TOP + above : lastBase.base + lastBase.below + above + 6;
    let x = (width - row.used) / 2;
    for (const item of placed) {
      const cx = x + item.slot / 2;
      x += item.slot;
      const cy = base + item.stagger;
      let z = item.size.plinthHeight;
      const blocks = item.stack.blocks.map((block, i) => {
        const placedBlock = { ...block, z0: z, z1: z + item.heights[i] };
        z += item.heights[i];
        return placedBlock;
      });
      items.push({ ...item, cx, cy, blocks, top: cy - item.tall - item.b - TAG_GAP - item.tag });
    }
    lastBase = { base, below };
  }
  const height = Math.max(240, Math.ceil((lastBase ? lastBase.base + lastBase.below : 0) + BOTTOM));
  // Painter's order: further back first, then left to right.
  items.sort((p, q) => p.cy - q.cy || p.cx - q.cx);
  return { width, height, items };
}

// The three faces of a box from height z0 to z1 over a diamond of half-width
// `a` centred on (cx, cy).
function box(cx, cy, a, z0, z1, className = '') {
  const b = a * K;
  const left = [[cx - a, cy - z0], [cx, cy + b - z0], [cx, cy + b - z1], [cx - a, cy - z1]];
  const right = [[cx, cy + b - z0], [cx + a, cy - z0], [cx + a, cy - z1], [cx, cy + b - z1]];
  const top = [[cx, cy - b - z1], [cx + a, cy - z1], [cx, cy + b - z1], [cx - a, cy - z1]];
  const cls = name => `class="${name}${className ? ` ${className}` : ''}"`;
  return `<polygon ${cls('servers-face-l')} points="${points(left)}"/><polygon ${cls('servers-face-r')} points="${points(right)}"/><polygon ${cls('servers-face-t')} points="${points(top)}"/>`;
}

function diamond(cx, cy, a) {
  const b = a * K;
  return points([[cx, cy - b], [cx + a, cy], [cx, cy + b], [cx - a, cy]]);
}

// A lamp and, while the server runs, its port on the block's right face,
// slanted to lie on it.
function blockFace(item, block) {
  const { cx, cy, size } = item;
  const a = size.a;
  const b = a * K;
  const mid = (block.z0 + block.z1) / 2;
  const faceY = dx => cy + b - dx * K - mid;
  const led = Math.max(8, a * 0.16);
  const r = item.stack.pinned ? 4 : 3;
  const lit = block.state !== 'off';
  const halo = lit ? `<circle class="servers-halo" cx="${round(cx + led)}" cy="${round(faceY(led))}" r="${r * 2.2}"/>` : '';
  const lamp = `${halo}<circle class="servers-lamp" cx="${round(cx + led)}" cy="${round(faceY(led))}" r="${r}"/>`;
  const fits = block.z1 - block.z0 >= size.label + 3;
  if (block.state !== 'on' || !block.port || !fits) return lamp;
  const x0 = cx + led + r + 6;
  const y0 = faceY(led + r + 6) + size.label * 0.36;
  return `${lamp}<text class="servers-port" transform="matrix(1 ${-K} 0 1 ${round(x0)} ${round(y0)})">:${esc(String(block.port))}</text>`;
}

function stackMarkup(item, motion) {
  const { stack, cx, cy, size } = item;
  const classes = ['servers-stack', stack.pinned ? 'is-pinned' : 'is-back'];
  if (stack.picked) classes.push('is-picked');
  if (stack.hidden) classes.push('is-hidden');
  const hue = stack.pinned ? ` style="--servers-hue:${projectHue(stack.key)}"` : '';
  const pad = `<polygon class="servers-pad" points="${diamond(cx, cy, size.a + size.plinth + 4)}"/>`;
  if (stack.plot) {
    return `<g class="${classes.join(' ')} is-plot" data-pick="${esc(stack.key)}"${hue}><polygon class="servers-plot" points="${diamond(cx, cy, size.a)}"/></g>`;
  }
  const plinth = size.plinthHeight
    ? `<g class="servers-plinth${motion.get(stack.key) === 'pin' ? ' is-dropping' : ''}">${box(cx, cy, size.a + size.plinth, 0, size.plinthHeight)}</g>` : '';
  const blocks = item.blocks.map(block => {
    const move = motion.get(block.id);
    return `<g class="servers-block${move ? ` is-${move}` : ''}" data-state="${block.state}" data-block="${esc(block.id)}">${box(cx, cy, size.a, block.z0, block.z1)}${blockFace(item, block)}</g>`;
  }).join('');
  return `<g class="${classes.join(' ')}" data-pick="${esc(stack.key)}"${hue}>${pad}${plinth}${blocks}</g>`;
}

function tagMarkup(item) {
  const { stack, cx, top } = item;
  const classes = ['servers-tag'];
  if (!stack.pinned) classes.push('is-back');
  if (stack.plot) classes.push('is-plot');
  return `<button type="button" class="${classes.join(' ')}" style="left:${round(cx)}px;top:${round(Math.max(4, top))}px" title="${esc(stack.path || stack.name)}" data-pick="${esc(stack.key)}" data-focus-key="pick:${esc(stack.key)}"${stack.picked ? ' aria-current="true"' : ''} aria-controls="servers-detail">
    <span class="servers-tag-name">${stack.pinned ? `${starIcon()}<span class="sr-only">Pinned: </span>` : ''}<span class="servers-tag-text">${esc(stack.name)}</span></span>
    <span class="servers-tag-sub">${esc(stack.sub)}</span>${stack.path ? `<span class="servers-tag-path">${esc(stack.path)}</span>` : ''}</button>`;
}

// Which blocks changed since the floor was last drawn: one that started
// drops on, one that stopped lifts off, and a newly pinned tower drops in
// whole. The first drawing moves nothing.
export function floorMotion(stacks, previous) {
  const motion = new Map();
  if (!previous) return motion;
  for (const stack of stacks) {
    const was = previous.get(stack.key);
    if (!was) continue;
    if (stack.pinned && !was.pinned) {
      motion.set(stack.key, 'pin');
      for (const block of stack.blocks) motion.set(block.id, 'dropping');
      continue;
    }
    for (const block of stack.blocks) {
      const before = was.blocks.get(block.id);
      if (!before || before === block.state) continue;
      if (block.state === 'on' && before !== 'on') motion.set(block.id, 'dropping');
      else if (block.state === 'off' && before !== 'off') motion.set(block.id, 'lifting');
    }
  }
  return motion;
}

// What the floor drew, for the next floorMotion.
export function floorMemory(stacks) {
  return new Map(stacks.map(stack => [stack.key, {
    pinned: stack.pinned, blocks: new Map(stack.blocks.map(block => [block.id, block.state])),
  }]));
}

// Labels go row by row from the back, left to right, so Tab reads the floor
// the way the eye does; a staggered stack keeps its row's place.
function readingOrder(items) {
  return [...items].sort((p, q) => (p.cy - p.stagger) - (q.cy - q.stagger) || p.cx - q.cx);
}

// The floor's SVG and labels, sized to `width`.
export function floorMarkup(stacks, width, motion = new Map(), widthOf = null) {
  const layout = layoutFloor(stacks, width, widthOf);
  const { height, items } = layout;
  return `<svg class="servers-scene" width="${round(width)}" height="${height}" viewBox="0 0 ${round(width)} ${height}" aria-hidden="true" focusable="false">
    <defs><pattern id="servers-tiles" width="${SIZES.back.a * 2}" height="${round(SIZES.back.a * 2 * K)}" patternUnits="userSpaceOnUse">
      <path class="servers-tile" d="M0 ${round(SIZES.back.a * K)} L${SIZES.back.a} 0 L${SIZES.back.a * 2} ${round(SIZES.back.a * K)} L${SIZES.back.a} ${round(SIZES.back.a * 2 * K)} Z"/></pattern></defs>
    <rect class="servers-ground" width="100%" height="100%" fill="url(#servers-tiles)"/>
    ${items.map(item => stackMarkup(item, motion)).join('')}</svg>
    ${readingOrder(items).map(tagMarkup).join('')}`;
}
