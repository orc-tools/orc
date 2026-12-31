import { distances, scaled, size } from './calipers-measure.js';

const clamp = (n, max) => Math.max(0, Math.min(n, max));

function centre({ axis, start, end, x, y, hex }) {
  if (hex) return { x: x + .5, y: y + .5 };
  const mid = (start + end) / 2;
  return axis === 'height' ? { x: x + .5, y: mid } : { x: mid, y: y + .5 };
}

// The viewer, loupe and attached crops all read the same untouched bitmap.
// Only the translucent overlay and the crop copy get ink. Like Orc's markup,
// gold on black stays visible on either a dark or a light picture.
export function drawMark(ctx, span, rect, width, height, scale, marks) {
  const { x, y } = centre(span);
  const vertical = span.axis === 'height';
  const cx = rect.left + x * rect.sx;
  const cy = rect.top + y * rect.sy;
  const half = span.hex ? 0 : span.length * (vertical ? rect.sy : rect.sx) / 2;
  const dx = vertical ? 0 : half, dy = vertical ? half : 0;
  if (cx + dx < 0 || cx - dx > width || cy + dy < 0 || cy - dy > height) return;
  ctx.save();
  ctx.translate(cx, cy);
  if (vertical) ctx.rotate(Math.PI / 2);
  ctx.beginPath();
  if (span.hex) {
    // Leave the centre clear without covering a whole letter at Fit.
    ctx.arc(0, 0, 3.5, 0, 2 * Math.PI);
  } else {
    ctx.moveTo(-half, 0);
    ctx.lineTo(half, 0);
    for (const p of [-half, half]) {
      ctx.moveTo(p, -6);
      ctx.lineTo(p, 6);
    }
  }
  ctx.strokeStyle = 'black';
  ctx.lineWidth = span.hex ? 3 : 4;
  ctx.stroke();
  ctx.strokeStyle = marks ? 'gold' : 'white';
  ctx.lineWidth = span.hex ? 1.5 : 2;
  ctx.stroke();
  ctx.restore();
  if (!marks) return;
  const index = marks.indexOf(span);
  const label = `${index ? 'B' : 'A'}  ${span.hex || size(span.length, scale)}`;
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  const w = Math.ceil(ctx.measureText(label).width) + 14;
  const left = vertical ? (cx + 12 + w > width ? cx - w - 12 : cx + 12) : cx - w / 2;
  const lower = span.hex && marks.length === 2 && index === (marks[0].y > marks[1].y ? 0 : 1);
  const below = cy < 34 || (lower && cy < height - 34);
  const top = vertical ? cy - 11 : (below ? cy + 12 : cy - 34);
  const lx = clamp(left, width - w - 2), ly = clamp(top, height - 24);
  badge(ctx, label, lx, ly, w, 'gold');
}

function badge(ctx, label, lx, ly, w, colour) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(lx, ly, w, 22, 6);
  else ctx.rect(lx, ly, w, 22);
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.strokeStyle = 'black';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'black';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + 7, ly + 11);
}

// The stage and the draft use the same dimensions and ink. Only the
// positions scale with the image, so ticks and numbers stay legible at Fit.
export function drawGuides(ctx, boxes, rect, width, height, scale, pinned) {
  const x = v => rect.left + v * rect.sx, y = v => rect.top + v * rect.sy;
  function stroke(colour) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'black';
    ctx.stroke();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
  const reading = distances(boxes);
  const colours = [pinned ? 'gold' : 'white', 'white'];
  for (const [i, box] of boxes.entries()) {
    ctx.beginPath();
    if (box.left === box.right) ctx.arc(x(box.left), y(box.top), 4, 0, 2 * Math.PI);
    else ctx.rect(x(box.left), y(box.top), (box.right - box.left) * rect.sx, (box.bottom - box.top) * rect.sy);
    stroke(colours[i]);
  }
  if (!pinned) return;
  if (reading?.diagonal) {
    const [h, v] = reading.lines;
    ctx.beginPath();
    ctx.rect(x(h.start), y(v.start), (h.end - h.start) * rect.sx, (v.end - v.start) * rect.sy);
    ctx.setLineDash([4, 4]);
    stroke('white');
    ctx.setLineDash([]);
  }
  ctx.font = '600 12px Inter, system-ui, sans-serif';
  const labels = [];
  function place(text, cx, cy, vertical, colour, below = false) {
    if (cx < 0 || cx > width || cy < 0 || cy > height) return;
    const w = Math.ceil(ctx.measureText(text).width) + 14;
    // Prefer the inside of the picture to pinning a label against the edge.
    const side = vertical && cx > width * .5 ? -1 : 1;
    for (const offset of [1, -1, 2, -2, 3, -3]) {
      const left = clamp(cx - w / 2 + (vertical ? side * offset * (w / 2 + 8) : 0), width - w - 1);
      const top = clamp(cy - 11 + (vertical ? 0 : offset * (below ? 19 : -19)), height - 23);
      if (labels.some(l => left < l.left + l.w + 2 && left + w + 2 > l.left && Math.abs(top - l.top) < 24)) continue;
      labels.push({ text, left, top, w, colour });
      break;
    }
  }
  const inset = reading?.lines.length === 4;
  let projected = false;
  for (const { name, start, end, at, vertical } of reading?.lines || []) {
    const a = vertical ? y(start) : x(start), b = vertical ? y(end) : x(end);
    let pos = vertical ? x(at) : y(at);
    // A long horizontal gap can span other controls on the same row.
    // Project the edges above them rather than striking through their labels.
    if (!vertical && reading.lines.length === 1 && b - a > 160 && boxes[0].left !== boxes[0].right) {
      const [left, right] = boxes[0].left < boxes[1].left ? boxes : [boxes[1], boxes[0]];
      const above = y(Math.min(left.top, right.top)) - 10;
      if (above > 32 && above < height) {
        projected = true;
        pos = above;
        ctx.beginPath();
        ctx.moveTo(a, y(left.top)); ctx.lineTo(a, pos);
        ctx.moveTo(b, y(right.top)); ctx.lineTo(b, pos);
        ctx.setLineDash([3, 3]);
        stroke('white');
        ctx.setLineDash([]);
      }
    }
    const outside = inset && vertical && b - a < 28 && (name === 'Top' ? a > 30 : height - b > 30);
    ctx.save();
    if (vertical) ctx.transform(0, 1, 1, 0, 0, 0);
    ctx.beginPath();
    ctx.moveTo(outside && name === 'Top' ? a - 8 : a, pos);
    ctx.lineTo(outside && name === 'Bottom' ? b + 8 : b, pos);
    for (const edge of [a, b]) { ctx.moveTo(edge, pos - 5); ctx.lineTo(edge, pos + 5); }
    stroke('gold');
    ctx.restore();
    const mid = (a + b) / 2;
    const value = scaled(end - start, scale);
    const label = inset ? String(value) : `${value} px`;
    if (outside) place(label, pos, name === 'Top' ? a : b, false, 'gold', name === 'Bottom');
    else place(label, vertical ? pos : mid, vertical ? mid : pos, vertical, 'gold');
  }
  for (const [i, box] of boxes.entries()) {
    const below = boxes.length === 2 && y(box.bottom) < height - 30 && (projected || box.top >= boxes[1 - i].bottom);
    const left = x(box.left);
    // Leave the fill clear even when its inset labels are larger than it is.
    place(i ? 'B' : 'A', inset && left > 28 ? left - 14 : left, y(below ? box.bottom : box.top), false, colours[i], below);
  }
  for (const l of labels) badge(ctx, l.text, l.left, l.top, l.w, l.colour);
}

export function drawGuideCrop(canvas, source, boxes, scale) {
  const width = 328;
  const [a, b] = boxes;
  const x = Math.min(a.left, b.left), y = Math.min(a.top, b.top);
  const w = Math.max(a.right, b.right) - x, h = Math.max(a.bottom, b.bottom) - y;
  const zoom = Math.min(3, (width - 64) / w, 164 / h);
  const height = Math.max(112, Math.ceil(h * zoom) + 64);
  // Shift a crop near an image edge to include useful context instead of
  // transparent padding. Keep room for the endpoint tags outside the boxes.
  let left = (width - w * zoom) / 2 - x * zoom;
  if (source.width * zoom > width) {
    left = -clamp(-left, source.width * zoom - width);
    left = Math.max(20 - x * zoom, Math.min(left, width - 20 - (x + w) * zoom));
  }
  const top = (height - h * zoom) / 2 - y * zoom;
  canvas.width = width * 3;
  canvas.height = height * 3;
  const ctx = canvas.getContext('2d');
  ctx.scale(3, 3);
  ctx.imageSmoothingEnabled = zoom < 1;
  ctx.drawImage(source, left, top, source.width * zoom, source.height * zoom);
  drawGuides(ctx, boxes, { left, top, sx: zoom, sy: zoom }, width, height, scale, true);
  return left >= 0 && top >= 0 && left + source.width * zoom <= width && top + source.height * zoom <= height;
}

// Keep nearby marks together in context. Split far-away or crowded marks
// into two equally magnified strips. The preview is the actual attachment.
export function drawCrops(canvas, source, spans, scale) {
  const width = 328, strip = 112;
  const vertical = spans[0].axis === 'height';
  const longest = Math.max(...spans.map(s => s.length || 1));
  const zoom = spans[0].hex ? 1 : Math.min(1 / scale, ((vertical ? strip : width) - 28) / longest);
  const [a, b = a] = spans.map(centre);
  const dx = Math.abs(a.x - b.x) * zoom, dy = Math.abs(a.y - b.y) * zoom;
  // Text and fill on the same control usually fit in a single strip. Leave
  // room for both rings and put the labels on opposite sides.
  const together = spans[0].hex
    ? Math.hypot(dx, dy) >= 10 && dx <= width - 112 && dy <= 36
    : dy >= 34 && dx + (vertical ? 0 : longest * zoom) <= width - 28 && dy + (vertical ? longest * zoom : 0) <= strip * 2 - 56;
  const height = together && !spans[0].hex ? strip * 2 : strip;
  const centres = together ? [{ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }] : spans.map(centre);
  canvas.width = width * 3;
  canvas.height = height * 3 * centres.length;
  const ctx = canvas.getContext('2d');
  ctx.scale(3, 3);
  ctx.imageSmoothingEnabled = !Number.isInteger(zoom * 3);
  for (const [index, { x, y }] of centres.entries()) {
    const left = width / 2 - x * zoom, top = height / 2 - y * zoom;
    ctx.save();
    ctx.translate(0, index * height);
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.drawImage(source, left, top, source.width * zoom, source.height * zoom);
    for (const [i, s] of spans.entries()) {
      if (together || i === index) drawMark(ctx, s, { left, top, sx: zoom, sy: zoom }, width, height, scale, spans);
    }
    if (index) {
      ctx.fillStyle = 'black';
      ctx.fillRect(0, 0, width, 1);
    }
    ctx.restore();
  }
}

// Map through the rendered rectangle, not devicePixelRatio or the nominal
// zoom. WebKit rounds the two dimensions independently at fractional zoom.
export function sampleAt(source, clientX, clientY) {
  const r = source.getBoundingClientRect();
  const x = Math.floor((clientX - r.left) * source.width / r.width);
  const y = Math.floor((clientY - r.top) * source.height / r.height);
  return x >= 0 && x < source.width && y >= 0 && y < source.height ? { x, y } : null;
}

export function drawLoupe(canvas, source, point) {
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  const { x, y } = point;
  ctx.drawImage(source, x - 13, y - 9, 27, 19, 0, 0, 270, 190);
  ctx.beginPath();
  for (let col = 10; col < 270; col += 10) { ctx.moveTo(col, 0); ctx.lineTo(col, 190); }
  for (let row = 10; row < 190; row += 10) { ctx.moveTo(0, row); ctx.lineTo(270, row); }
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(128,128,128,.55)';
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'black';
  ctx.strokeRect(128, 88, 14, 14);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'white';
  ctx.strokeRect(128, 88, 14, 14);
}
