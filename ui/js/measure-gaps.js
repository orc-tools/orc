// Figma's measuring, from boxes alone: the gaps between two of them, or from
// the inner one to each edge of the one around it. A box is {x, y, width,
// height}. The Design tab imports this file. The QA browser's inspector
// (js/qa-inspector.js) puts it in front of its agent as plain text, inside the
// page under test, so it may import nothing and hold function declarations only.

// `relation` is what the first box is to the second: 'inside' it, 'around' it,
// or neither. `side` names the edge a gap touches, for matching one side's
// gaps with the other's. `ways` measures along those sides alone, where parts
// that overlap are a negative gap; without it, only parts that are apart count.
export function gapLines(a, b, relation = null, ways = null) {
  const lines = [];
  const add = (side, x1, y1, x2, y2, value) => {
    if (Math.abs(value) >= 0.5) lines.push({ side, x1, y1, x2, y2, value });
  };
  const right = box => box.x + box.width;
  const bottom = box => box.y + box.height;
  if (relation) {
    const [inner, outer] = relation === 'inside' ? [a, b] : [b, a];
    const cx = inner.x + inner.width / 2, cy = inner.y + inner.height / 2;
    add('top', cx, outer.y, cx, inner.y, inner.y - outer.y);
    add('bottom', cx, bottom(inner), cx, bottom(outer), bottom(outer) - bottom(inner));
    add('left', outer.x, cy, inner.x, cy, inner.x - outer.x);
    add('right', right(inner), cy, right(outer), cy, right(outer) - right(inner));
    return lines;
  }
  const overlapX = [Math.max(a.x, b.x), Math.min(right(a), right(b))];
  const overlapY = [Math.max(a.y, b.y), Math.min(bottom(a), bottom(b))];
  const x = overlapX[0] < overlapX[1] ? (overlapX[0] + overlapX[1]) / 2 : a.x + a.width / 2;
  const y = overlapY[0] < overlapY[1] ? (overlapY[0] + overlapY[1]) / 2 : a.y + a.height / 2;
  const wanted = (side, value) => (ways ? ways.includes(side) : value > 0);
  for (const [side, from, to] of [['down', bottom(a), b.y], ['up', bottom(b), a.y]]) {
    if (wanted(side, to - from)) add(side, x, from, x, to, to - from);
  }
  for (const [side, from, to] of [['across', right(a), b.x], ['back', right(b), a.x]]) {
    if (wanted(side, to - from)) add(side, from, y, to, y, to - from);
  }
  return lines;
}
