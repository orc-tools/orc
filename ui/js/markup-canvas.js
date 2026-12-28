// The editor and the attachment share one bitmap in source pixels. The
// lightbox scales that bitmap, including the lettering, as a single picture.
const clamp = (n, max) => Math.max(0, Math.min(n, max));
const ink = 'gold';
const outline = 'black';

export function imagePoint(canvas, event) {
  const r = canvas.getBoundingClientRect();
  // A walkthrough can letterbox the same bitmap in either comparison pane.
  if (getComputedStyle(canvas).objectFit === 'contain') {
    const scale = Math.min(r.width / canvas.width, r.height / canvas.height);
    return {
      x: clamp(canvas.width / 2 + (event.clientX - r.left - r.width / 2) / scale, canvas.width),
      y: clamp(canvas.height / 2 + (event.clientY - r.top - r.height / 2) / scale, canvas.height),
    };
  }
  return {
    x: clamp((event.clientX - r.left) * canvas.width / r.width, canvas.width),
    y: clamp((event.clientY - r.top) * canvas.height / r.height, canvas.height),
  };
}

export function movedMark(mark, dx, dy, canvas) {
  const { a, b } = mark;
  const shift = (first, last, delta, size) => Math.max(-Math.min(first, last), Math.min(delta, size - Math.max(first, last)));
  const x = shift(a.x, b.x, dx, canvas.width);
  const y = shift(a.y, b.y, dy, canvas.height);
  return { ...mark, a: { x: a.x + x, y: a.y + y }, b: { x: b.x + x, y: b.y + y } };
}

function shape({ kind, a, b, size }) {
  const path = new Path2D();
  const dx = b.x - a.x, dy = b.y - a.y;
  if (kind === 'arrow') {
    const angle = Math.atan2(dy, dx);
    const head = Math.min(size * 1.1, Math.hypot(dx, dy) * .6);
    path.moveTo(a.x, a.y);
    path.lineTo(b.x, b.y);
    for (const direction of [angle - .55, angle + .55]) {
      path.moveTo(b.x, b.y);
      path.lineTo(b.x - head * Math.cos(direction), b.y - head * Math.sin(direction));
    }
  } else if (kind === 'box') path.rect(a.x, a.y, dx, dy);
  else if (kind === 'circle') path.ellipse(a.x + dx / 2, a.y + dy / 2, Math.abs(dx / 2), Math.abs(dy / 2), 0, 0, 2 * Math.PI);
  return path;
}

// Long notes stay complete in the draft. Keep their number legible even
// when the picture has room for only the first few words.
function label(ctx, mark, number) {
  const { a, b, kind, text, size } = mark;
  const h = size * 1.65;
  ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
  let words = text.trim();
  const limit = Math.min(ctx.canvas.width - h, size * 18);
  if (ctx.measureText(words).width + size > limit) {
    const chars = Array.from(words);
    while (chars.length && ctx.measureText(chars.join('') + '…').width + size > limit) chars.pop();
    words = chars.length ? chars.join('') + '…' : '';
  }
  const w = h + (words ? ctx.measureText(words).width + size * .7 : 0);
  const region = kind === 'box' || kind === 'circle';
  const left = region ? Math.min(a.x, b.x) : a.x - (kind === 'arrow' && b.x > a.x ? w - h / 2 : h / 2);
  const top = region ? Math.min(a.y, b.y) - h : a.y - h / 2;
  const x = clamp(left, ctx.canvas.width - w), y = clamp(top, ctx.canvas.height - h);
  const rect = new Path2D();
  const radius = h / 2;
  rect.arc(x + radius, y + radius, radius, Math.PI / 2, Math.PI * 1.5);
  rect.arc(x + w - radius, y + radius, radius, -Math.PI / 2, Math.PI / 2);
  rect.closePath();
  ctx.fillStyle = ink;
  ctx.fill(rect);
  ctx.lineWidth = size * .1;
  ctx.strokeStyle = outline;
  ctx.stroke(rect);
  ctx.fillStyle = outline;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(String(number), x + radius, y + radius, h * .8);
  ctx.textAlign = 'left';
  ctx.fillText(words, x + h, y + radius);
  return rect;
}

export function paintMarkup(ctx, original, marks) {
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.drawImage(original, 0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.lineCap = ctx.lineJoin = 'round';
  const paths = marks.map(mark => {
    const path = shape(mark);
    ctx.lineWidth = mark.size * .39;
    ctx.strokeStyle = outline;
    ctx.stroke(path);
    ctx.lineWidth = mark.size * .23;
    ctx.strokeStyle = ink;
    ctx.stroke(path);
    return path;
  });
  const labels = marks.map((mark, i) => label(ctx, mark, i + 1));
  return ({ x, y }) => {
    for (let i = marks.length - 1; i >= 0; i--) {
      if (ctx.isPointInPath(labels[i], x, y)) return i;
    }
    ctx.lineWidth = 18 * ctx.canvas.width / ctx.canvas.getBoundingClientRect().width;
    for (let i = paths.length - 1; i >= 0; i--) {
      if (ctx.isPointInStroke(paths[i], x, y)) return i;
    }
    return -1;
  };
}

export async function exportPicture(canvas) {
  const limit = 10 * 1024 * 1024;
  const encode = (type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));
  let blob = await encode('image/png');
  if (blob?.size > limit) blob = await encode('image/jpeg', .94);
  if (!blob?.size) throw new Error('Could not make a copy of this picture.');
  if (blob.size > limit) throw new Error('The full-size copy exceeds the 10 MB upload limit.');
  return blob;
}
