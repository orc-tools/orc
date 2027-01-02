// What is the same about one part in Figma and in the build, as rows to read one
// under the other, and the space round it on both. A part is what design-parts.js
// made of it, and `look` what lookOf() in element-facts.js read. What looks the
// same counts as the same, however it is made: a margin for a padding, no fill
// for white on white. What one side does not say is not judged.
import { CLOSE, boundsOf, measurePair } from './design-geometry.js';
import { plainWords, sameBox } from './design-match.js';
import { isDrawn, rgbaOf } from './element-facts.js';

// Past this a space is what was left over, not one somebody chose.
const FAR = 120;
const WHITE = [255, 255, 255, 1];
const EDGE_NAMES = ['top', 'right', 'bottom', 'left'];
const DIRECTIONS = [
  { key: 'above', name: 'Space above', way: 'up', edge: 'top', start: 'y', size: 'height', before: true },
  { key: 'right', name: 'Space right', way: 'across', edge: 'right', start: 'x', size: 'width' },
  { key: 'below', name: 'Space below', way: 'down', edge: 'bottom', start: 'y', size: 'height' },
  { key: 'left', name: 'Space left', way: 'back', edge: 'left', start: 'x', size: 'width', before: true }];

const close = (a, b, by = CLOSE) => Math.abs(a - b) <= by;
// Sizes and spaces are judged as they read, and as the run's own check has them.
const near = (a, b) => close(Math.round(a), Math.round(b));
const allClose = (a, b, by) => a.every((value, index) => close(value, b[index], by));
const num = value => String(Math.round(value * 10) / 10);
const clip = text => (text.length > 40 ? `${text.slice(0, 39)}…` : text);

// ---------- colours ----------
const clear = color => color[3] < 0.02;
const sameColor = (a, b) => allClose(a.slice(0, 3), b.slice(0, 3), 2) && close(a[3], b[3], 0.03);
const over = (color, behind) => [...[0, 1, 2].map(index => color[index] * color[3] + behind[index] * (1 - color[3])), 1];
const colorName = color => `#${color.slice(0, 3).map(channel => Math.round(channel).toString(16).padStart(2, '0')).join('').toUpperCase()}${color[3] < 0.995 ? ` ${Math.round(color[3] * 100)}%` : ''}`;

// What is behind a part, from every fill it sits on, or null where one is not known.
function behind(part) {
  const at = part.up;
  if (!at) return WHITE;
  if (!at.look || at.look.picture || at.filled) return null;
  return at.look.fill[3] > 0.995 ? at.look.fill : (under => under && over(at.look.fill, under))(behind(at));
}
const seen = (color, part) => (color[3] > 0.995 ? color : (under => under && over(color, under))(behind(part)));

// Two colours as they look where they are, each with its words. No fill reads as
// what shows through it when that is what makes the two the same.
function compareColors(a, layer, b, element) {
  const [figma, built] = [seen(a, layer), seen(b, element)];
  const same = sameColor(a, b) || (figma && built ? sameColor(figma, built) : null);
  const say = (color, shown) => (!clear(color) ? colorName(color) : same && shown ? colorName(shown) : 'None');
  return { figma: say(a, figma), built: say(b, built), same, colors: [a, b].map((color, index) => (clear(color) && same ? [figma, built][index] : color)) };
}

// ---------- shadows, and borders drawn as one ----------
function shadowsOf(look) {
  return (look.shadow ? look.shadow.split(/,(?![^(]*\))/) : []).map(text => {
    const [x = 0, y = 0, blur = 0, spread = 0] = (text.replace(/[\w-]+\([^)]*\)|#[0-9a-f]+/gi, '').match(/-?[\d.]+(?=px)/g) || []).map(Number);
    const color = /[\w-]+\([^)]*\)|#[0-9a-f]+/i.exec(text);
    return { x, y, blur, spread, color: color ? rgbaOf(color[0]) : [0, 0, 0, 1] };
  }).filter(({ x, y, blur, spread, color }) => !clear(color) && (x || y || blur || spread));
}
const isRing = ({ x, y, blur, spread }) => !x && !y && !blur && spread > 0;

function borderOf(look) {
  if (look.border.some(Boolean)) return { widths: look.border, color: look.line };
  const ring = shadowsOf(look).find(isRing);
  return ring ? { widths: Array(4).fill(ring.spread), color: ring.color } : { widths: [0, 0, 0, 0], color: null };
}
function borderName({ widths }) {
  const sides = EDGE_NAMES.filter((_, index) => widths[index]), [width] = widths.filter(Boolean);
  if (!sides.length) return 'None';
  return `${num(width)}${sides.length < 4 ? ` ${sides.join(' and ')}` : ''}`;
}
const shadowName = shadows => (shadows.length ? `${[shadows[0].x, shadows[0].y, shadows[0].blur, ...(shadows[0].spread ? [shadows[0].spread] : [])].map(num).join(' ')}${shadows.length > 1 ? ` and ${shadows.length - 1} more` : ''}` : 'None');
const sameShadow = (a, b) => allClose([a.x, a.y, a.blur, a.spread], [b.x, b.y, b.blur, b.spread]) && allClose(a.color.slice(0, 3), b.color.slice(0, 3), 6) && close(a.color[3], b.color[3], 0.05);

// ---------- type ----------
const SYSTEM = /^(?:system-ui|-apple-system|blinkmacsystemfont|ui-sans-serif|\.?sf ?(?:pro|ns|compact).*|san francisco)$/;
const familyOf = name => {
  const plain = name.toLowerCase().replace(/[\s_-]*(?:variable|var|vf)$/, '').trim();
  return SYSTEM.test(plain) ? 'system' : plain.replace(/[\s_-]+/g, '');
};
const familyName = name => (/^(?:-apple-system|blinkmacsystemfont|system-ui)$/i.test(name) ? 'System font' : name || 'Not known');
const styleName = ({ italic, under }) => [italic && 'Italic', /underline/.test(under) && 'Underlined', /line-through/.test(under) && 'Struck through'].filter(Boolean).join(', ') || 'Plain';
// A line height left to the font is the height of a line, where there is only one.
const leadingOf = (part, { size, leading }) => leading || (part.box.height < size * 2 ? part.box.height : null);

// ---------- where it is ----------
const THIN = 2;
const DIVIDER = /divider|separator|hairline/i;
// The box a layer is seen to have. A divider that Figma keeps in a taller box,
// and the page draws as the line alone, is that line, as in _line_box() of
// figma_design.py.
function seenBox({ box, match, name, kids = [] }) {
  for (const [start, size, other] of [['y', 'height', 'width'], ['x', 'width', 'height']]) {
    if (!match || match.box[size] > THIN || box[size] <= THIN || match.box[other] <= THIN) continue;
    const line = kids.find(kid => kid.box[size] <= THIN)?.box || (DIVIDER.test(name) && box);
    if (line) return { ...box, [start]: line[start] + (line[size] - match.box[size]) / 2, [size]: match.box[size] };
  }
  return box;
}

const within = (part, holder) => { for (let at = part; at; at = at.up) if (at === holder) return true; return false; };
// The nearest thing round a part that is matched too and is not the same box.
function holderOf({ box, match, up }) {
  let holder = up;
  while (holder && (!holder.match || sameBox(holder.box, box) || sameBox(holder.match.box, match.box))) holder = holder.up;
  return holder;
}

// A part inside a border is a little smaller for it, which is no difference
// while each of its edges is within a pixel of where Figma has it.
function sameSize(layer, element, start, size) {
  const [a, b] = [seenBox(layer), element.box], holder = layer.match === element && holderOf(layer);
  const edges = (box, around) => [box[start], box[start] + box[size]].map(edge => Math.round(edge - around[start]));
  return near(a[size], b[size]) || Boolean(holder && allClose(edges(a, holder.box), edges(b, holder.match.box)));
}

// ---------- what is inside ----------
// The nearest parts inside both, through whatever only one side wraps them in.
function pairsIn(layer, element, found = []) {
  for (const kid of layer.kids || []) if (kid.match && within(kid.match, element)) found.push(kid); else pairsIn(kid, element, found);
  return found;
}
function roomIn(box, boxes) {
  const inner = boundsOf(boxes);
  return [inner.y - box.y, box.x + box.width - inner.x - inner.width, box.y + box.height - inner.y - inner.height, inner.x - box.x];
}
const four = ([top, right, bottom, left]) => (top !== bottom || left !== right ? [top, right, bottom, left] : top === left ? [top] : [top, left]).map(num).join(' ');

// The padding the build has in effect: its own, with its border where that is what
// makes it Figma's, since a border takes room on a page, or as much room made
// another way.
function paddingOf(layer, element, inside) {
  const want = layer.look.padding, { padding, border } = element.look;
  const has = padding.map((value, side) => (Math.abs(value + border[side] - want[side]) < Math.abs(value - want[side]) ? value + border[side] : value));
  if (!inside.length || allClose(want, has)) return has;
  const figma = roomIn(layer.box, inside.map(kid => kid.box)), built = roomIn(element.box, inside.map(kid => kid.match.box));
  return has.map((value, side) => (close(value, want[side]) ? value : close(figma[side], built[side]) ? want[side] : value || Math.max(0, want[side] + built[side] - figma[side])));
}

// The gap the build has in effect, from the parts that are one gap apart in Figma.
function gapOf(layer, element, inside) {
  const { gap, down } = layer.look, [start, size] = down ? ['y', 'height'] : ['x', 'width'];
  const row = [...inside].sort((a, b) => a.box[start] - b.box[start]);
  const between = (a, b) => b[start] - a[start] - a[size];
  const real = row.slice(1).map((kid, index) => [between(row[index].box, kid.box), between(row[index].match.box, kid.match.box)])
    .filter(([figma]) => close(figma, gap)).map(([, built]) => built);
  return real.length ? real.find(value => !close(value, gap)) ?? gap : element.look.gap ?? null;
}

const cornersOf = ({ look, box }) => (look.corners.every(corner => corner && corner >= Math.min(box.width, box.height) / 2 - 0.6) ? 'Round'
  : look.corners.every(corner => corner === look.corners[0]) ? num(look.corners[0]) : look.corners.map(num).join(' '));
const sizeName = ({ width, height }, rough) => `${rough?.width || rough?.height ? 'About ' : ''}${Math.round(width)} × ${Math.round(height)}`;

/**
 * One part on both sides, as rows {key, name, figma, built, same}: the two values
 * in words, and whether they are the same, or null where that cannot be told. A
 * colour's row also has `colors`, one for each side.
 */
export function compareParts(layer, element) {
  const rows = [], text = layer.kind === 'text' || element.kind === 'text';
  const add = (key, name, figma, built, same, colors = null) => rows.push({ key, name, figma, built, same, ...(colors && { colors }) });
  const a = layer.look, b = element.look;
  if (!text) {
    const sure = [['x', 'width'], ['y', 'height']].filter(([, edge]) => !layer.rough?.[edge] && !element.rough?.[edge]);
    add('size', 'Size', sizeName(seenBox(layer), layer.rough), sizeName(element.box, element.rough), sure.length ? sure.every(edge => sameSize(layer, element, ...edge)) : null);
  }
  if (a && b && !text) {
    const inside = pairsIn(layer, element), padding = paddingOf(layer, element, inside);
    if (a.padding.some(Boolean) || padding.some(Boolean)) add('padding', 'Padding', four(a.padding), four(padding), allClose(a.padding, padding));
    const gap = a.gap != null && (layer.kids || []).length > 1 ? gapOf(layer, element, inside) : null;
    if (gap != null && (a.gap || gap)) add('gap', 'Gap', num(a.gap), num(gap), close(a.gap, gap));
    const picture = [layer, element].some(part => part.kind === 'picture' || part.filled);
    if ((picture || isDrawn(a) || isDrawn(b)) && [...a.corners, ...b.corners].some(Boolean)) {
      const [figma, built] = [cornersOf(layer), cornersOf(element)];
      add('corners', 'Corners', figma, built, figma === built || allClose(a.corners, b.corners));
    }
    if (a.picture || b.picture) add('fill', 'Fill', a.picture ? 'Image' : colorName(a.fill), b.picture ? 'Image' : colorName(b.fill), a.picture && b.picture ? null : false);
    else if (!picture && !(clear(a.fill) && clear(b.fill))) {
      const { figma, built, same, colors } = compareColors(a.fill, layer, b.fill, element);
      add('fill', 'Fill', figma, built, same, colors);
    }
    const [line, drawn] = [borderOf(a), borderOf(b)];
    if (line.color || drawn.color) {
      const color = line.color && drawn.color ? compareColors(line.color, layer, drawn.color, element) : null;
      const say = (border, side) => (border.color ? `${borderName(border)} ${color ? color[side] : colorName(border.color)}` : 'None');
      add('border', 'Border', say(line, 'figma'), say(drawn, 'built'), color ? allClose(line.widths, drawn.widths, 0.5) && color.same : false, [line.color, drawn.color]);
    }
    const [soft, cast] = [a, b].map(look => shadowsOf(look).filter(shadow => !isRing(shadow)));
    if (soft.length || cast.length) add('shadow', 'Shadow', shadowName(soft), shadowName(cast), soft.length === cast.length && soft.every((shadow, index) => sameShadow(shadow, cast[index])));
  }
  if (a && b && text && a.type && b.type) {
    const [want, has] = [a.type, b.type];
    add('font', 'Font', familyName(want.font), familyName(has.font), familyOf(want.font) === familyOf(has.font));
    add('weight', 'Weight', num(want.weight), num(has.weight), close(want.weight, has.weight, 50));
    add('type', 'Text size', num(want.size), num(has.size), close(want.size, has.size, 0.2));
    const lines = [leadingOf(layer, want), leadingOf(element, has)];
    if (lines.every(line => line != null)) add('leading', 'Line height', ...lines.map(num), close(...lines, 0.5));
    if (want.spacing || has.spacing) add('spacing', 'Letter spacing', num(want.spacing), num(has.spacing), close(want.spacing, has.spacing, 0.2));
    if (styleName(want) !== 'Plain' || styleName(has) !== 'Plain') add('style', 'Style', styleName(want), styleName(has), styleName(want) === styleName(has));
    const { figma, built, same, colors } = compareColors(want.color, layer, has.color, element);
    add('color', 'Colour', figma, built, same, colors);
  }
  if (a && b && (a.opacity !== 1 || b.opacity !== 1)) add('opacity', 'Opacity', `${Math.round(a.opacity * 100)}%`, `${Math.round(b.opacity * 100)}%`, close(a.opacity, b.opacity, 0.02));
  if (layer.text && element.text && plainWords(layer.text) !== plainWords(element.text)) add('words', 'Words', clip(layer.text), clip(element.text), null);
  return rows;
}

/**
 * The space on each side of a matched part, to the nearest part beside it or to
 * the edge of what holds it, whichever is closer in Figma: rows as compareParts()
 * gives, with that part as `to` and the line to draw on each side in `lines`.
 */
export function spacesAround(layer) {
  const holder = layer.match && holderOf(layer);
  if (!holder) return [];
  const own = seenBox(layer), pair = part => ({ figma: { box: seenBox(part) }, built: part.match });
  const beside = pairsIn(holder, holder.match).filter(part => !within(layer, part));
  return DIRECTIONS.flatMap(({ key, name, way, edge, start, size, before }) => {
    const [other, breadth] = start === 'y' ? ['x', 'width'] : ['y', 'height'];
    const end = box => box[start] + box[size];
    const room = part => (before ? own[start] - end(seenBox(part)) : seenBox(part)[start] - end(own));
    const facing = ({ box }) => Math.min(box[other] + box[breadth], own[other] + own[breadth]) - Math.max(box[other], own[other]) > 1;
    const [next] = beside.filter(part => room(part) >= -0.5 && facing(part)).sort((one, two) => room(one) - room(two));
    const edgeRoom = before ? own[start] - holder.box[start] : end(holder.box) - end(own);
    const to = next && room(next) <= edgeRoom + 0.5 ? next : holder;
    const measured = measurePair(pair(layer), pair(to)), wanted = to === holder ? edge : way;
    const [figma, built] = ['figma', 'built'].map(side => measured[side].find(line => line.side === wanted) || null);
    const [want, has] = [figma, built].map(line => Math.round(line?.value || 0));
    if ((near(want, 0) && near(has, 0)) || Math.min(Math.abs(want), Math.abs(has)) > FAR) return [];
    const same = near(want, has);
    // Words can have a box as wide as they are or as wide as their column, and
    // what is in a component may have been placed by eye. Neither is a mistake.
    const unsure = [layer, ...(to === holder ? [] : [to])].some(part => part.guess || part.rough?.[start] || part.rough?.[size]
      || (start === 'x' && part.kind === 'text' && !close(part.box.width, part.match.box.width)));
    return same || !unsure ? [{ key, name, figma: String(want), built: String(has), same, to, lines: { figma, built } }] : [];
  });
}
