// All geometry here is in decoded image pixels. Edges are between pixels:
// [start, end) includes the first sample and excludes the first different one.
export function measure(image, point, axis, tolerance) {
  const { width, height, data } = image;
  const { x, y } = point;
  const origin = 4 * (y * width + x);
  const same = i => Math.abs(data[i] - data[origin]) <= tolerance
    && Math.abs(data[i + 1] - data[origin + 1]) <= tolerance
    && Math.abs(data[i + 2] - data[origin + 2]) <= tolerance
    && Math.abs(data[i + 3] - data[origin + 3]) <= tolerance;
  function span(vertical) {
    const at = vertical ? y : x;
    const stride = vertical ? width * 4 : 4;
    const limit = vertical ? height : width;
    let start = at, end = at + 1;
    // Compare to the seed, not the neighbour: noise mustn't walk up a gradient.
    while (start > 0 && same(origin + (start - 1 - at) * stride)) start--;
    while (end < limit && same(origin + (end - at) * stride)) end++;
    return { x, y, start, end, length: end - start, axis: vertical ? 'height' : 'width' };
  }
  if (axis !== 'auto') return span(axis === 'height');
  const across = span(false), down = span(true);
  return down.length < across.length ? down : across;
}

export function scaled(px, scale) {
  return Number((px / scale).toFixed(2));
}

export function size(px, scale) {
  return scale === 1 ? `${px} px` : `${scaled(px, scale)} CSS px`;
}

// Follow connected runs of a single fill, so a label in the middle of a
// button doesn't stop the measurement. Cache one byte per source pixel only
// while using guides. Disconnected buttons of the same colour get different IDs.
export function regionPicker({ width, height, data }) {
  const pixels = new Uint32Array(data.buffer);
  const ids = new Uint8Array(width * height);
  const regions = [null];
  return ({ x, y }) => {
    const seed = y * width + x;
    if (ids[seed]) return regions[ids[seed]];
    if (regions.length === 256) { ids.fill(0); regions.length = 1; }
    const colour = pixels[seed], pending = [seed];
    const id = regions.length;
    const box = { left: x, right: x + 1, top: y, bottom: y + 1 };
    while (pending.length) {
      const index = pending.pop();
      if (ids[index]) continue;
      const row = Math.floor(index / width), base = row * width;
      let start = index, end = index + 1;
      while (start > base && pixels[start - 1] === colour) start--;
      while (end < base + width && pixels[end] === colour) end++;
      ids.fill(id, start, end);
      box.left = Math.min(box.left, start - base);
      box.right = Math.max(box.right, end - base);
      box.top = Math.min(box.top, row);
      box.bottom = Math.max(box.bottom, row + 1);
      for (const offset of [-width, width]) {
        if (start + offset < 0 || end + offset > pixels.length) continue;
        let inRun = false;
        for (let i = start + offset; i < end + offset; i++) {
          const fresh = !ids[i] && pixels[i] === colour;
          if (fresh && !inRun) pending.push(i);
          inRun = fresh;
        }
      }
    }
    regions.push(box);
    return box;
  };
}

// All guides run between pixel boundaries, except explicit point-to-point
// guides, which join pixel centres. Touching edges have a gap of zero.
export function distances([a, b]) {
  if (!b) return null;
  const contains = (p, q) => p.left <= q.left && p.top <= q.top && p.right >= q.right && p.bottom >= q.bottom;
  if (contains(a, b) && contains(b, a)) return null;
  const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
  const top = Math.max(a.top, b.top), bottom = Math.min(a.bottom, b.bottom);
  const x = (left + right) / 2, y = (top + bottom) / 2;
  const lines = [];
  if (contains(a, b) || contains(b, a)) {
    const [outer, inner] = contains(a, b) ? [a, b] : [b, a];
    lines.push({ name: 'Top', start: outer.top, end: inner.top, at: x, vertical: true },
      { name: 'Right', start: inner.right, end: outer.right, at: y },
      { name: 'Bottom', start: inner.bottom, end: outer.bottom, at: x, vertical: true },
      { name: 'Left', start: outer.left, end: inner.left, at: y });
    return { title: `Insets of ${inner === a ? 'A' : 'B'}`, lines };
  }
  const points = a.left === a.right;
  const overlap = right > left && bottom > top;
  const across = overlap || right < left || (!points && right === left);
  const down = overlap || bottom < top || (!points && top === bottom);
  if (across) lines.push({ name: 'Horizontal', start: Math.min(left, right), end: Math.max(left, right),
    at: down && !overlap ? (a.top < b.top ? bottom : top) : y });
  if (down) lines.push({ name: 'Vertical', start: Math.min(top, bottom), end: Math.max(top, bottom), vertical: true,
    at: across && !overlap ? (a.left < b.left ? left : right) : x });
  return { title: points ? 'Point distance' : overlap ? 'Overlap' : 'Edge gap', lines, diagonal: across && down && !overlap };
}

export function colourAt({ data, width }, { x, y }) {
  const i = (y * width + x) * 4;
  const [r, g, b, alpha] = data.subarray(i, i + 4);
  const opaque = alpha === 255;
  const hex = '#' + (opaque ? [r, g, b] : [r, g, b, alpha]).map(c => c.toString(16).padStart(2, '0')).join('').toUpperCase();
  const rgb = `rgb(${r} ${g} ${b}${opaque ? '' : ` / ${Number((alpha / 255).toFixed(3))}`})`;
  const linear = c => c / 255 <= .04045 ? c / 255 / 12.92 : ((c / 255 + .055) / 1.055) ** 2.4;
  const luminance = opaque ? .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b) : null;
  return { x, y, hex, rgb, luminance };
}

// Sample a bounded grid even for a full Retina screen. Only count opaque
// patches, not a blended edge or a colour invented by shrinking the image.
export function commonColours(image) {
  const { width, height, data } = image;
  const pixels = new Uint32Array(data.buffer);
  const step = Math.ceil(Math.sqrt(width * height / 120000));
  const counts = new Map();
  for (let y = 1; y < height; y += step) {
    for (let x = 1; x < width; x += step) {
      const i = y * width + x;
      const pixel = pixels[i];
      if (data[i * 4 + 3] !== 255 || pixels[i - 1] !== pixel || pixels[i - width] !== pixel) continue;
      const entry = counts.get(pixel);
      if (entry) entry.count++;
      else counts.set(pixel, { x, y, count: 1 });
    }
  }
  return [...counts.values()].filter(p => p.count > 1).sort((a, b) => b.count - a.count)
    .slice(0, 9).map(p => colourAt(image, p).hex);
}

export function colourComparison([a, b]) {
  if (!a) return { result: 'Pick a colour', hint: 'Pin two pixels to check their contrast. For text, aim inside a solid stroke.' };
  if (!b) return { result: 'Colour A', hint: 'Pick another pixel to compare with A.' };
  if (a.luminance === null || b.luminance === null) {
    return { result: 'Contrast unavailable', hint: 'One or both pixels are transparent. Choose two opaque pixels.' };
  }
  const ratio = (Math.max(a.luminance, b.luminance) + .05) / (Math.min(a.luminance, b.luminance) + .05);
  // Never round a failing sample up to a WCAG threshold in the readout.
  const rounded = ratio.toFixed(2);
  const below = (rounded === '4.50' && ratio < 4.5) || (rounded === '3.00' && ratio < 3);
  const value = `${below ? '<' : ''}${rounded}:1`;
  const hint = ratio >= 4.5 ? 'Passes WCAG AA for normal and large text.'
    : ratio >= 3 ? 'Passes WCAG AA for large text only.' : 'Below WCAG AA for normal and large text.';
  const request = ratio < 4.5 ? 'Raise the contrast between A and B to at least 4.5:1.' : '';
  return { result: `Contrast ${value}`, value, hint, request };
}

export function comparison([a, b], scale) {
  if (!a) return { result: 'Pick a gap' };
  const vertical = a.axis === 'height';
  const reference = size(a.length, scale);
  if (!b) return { result: `${vertical ? 'Height' : 'Width'}: ${reference}` };
  const delta = b.length - a.length;
  const direction = vertical ? (delta > 0 ? 'taller' : 'shorter') : (delta > 0 ? 'wider' : 'narrower');
  let result = delta ? `B is ${size(Math.abs(delta), scale)} ${direction}` : `Same ${a.axis}`;
  const request = [];
  if (delta) request.push(`Make B ${reference} ${vertical ? 'tall' : 'wide'}, like A.`);
  // Only compare edge positions for spans on the same row or column.
  if (a.end > b.start && b.end > a.start && a.start !== b.start) {
    const moved = b.start - a.start;
    const way = vertical ? (moved > 0 ? 'lower' : 'higher') : (moved > 0 ? 'right' : 'left');
    result += `. B starts ${size(Math.abs(moved), scale)} ${way}`;
    request.push(`Align B’s ${vertical ? 'top' : 'left'} edge with A’s.`);
  }
  return { result, request: request.join(' ') };
}

export function draftText(image, spans, scale, tolerance, match) {
  const density = scale === 1 ? '' : `, ${scale}× capture`;
  if (spans[0].left !== undefined) {
    const { title, lines } = distances(spans);
    const values = lines.map(line => `${line.name}: ${size(line.end - line.start, scale)}`);
    const locations = spans.map(({ left, top, right, bottom }, i) => `${i ? 'B' : 'A'}: ` + (left === right
      ? `x=${left - .5}, y=${top - .5}` : `x=${left}–${right - 1}, y=${top}–${bottom - 1}`));
    return [`Screenshot (${image.width}×${image.height}${density}): ${title}. ${values.join(', ')}.`,
      'Image pixels from top left, inclusive:', ...locations].join('\n');
  }
  if (spans[0].hex) {
    const { result, hint, request } = colourComparison(spans);
    const lines = spans.map(({ x, y, hex }, i) => `${i ? 'B' : 'A'}: ${hex} at x=${x}, y=${y}`);
    return [match && request ? request : null,
      `Screenshot (${image.width}×${image.height}): ${spans.length > 1 ? `${result}. ${hint}` : 'Colour sample.'}`,
      'Sampled sRGB pixels from top left:', ...lines].filter(Boolean).join('\n');
  }
  const { result, request } = comparison(spans, scale);
  const vertical = spans[0].axis === 'height';
  const lines = spans.map(({ x, y, start, end, length }, i) => {
    const location = vertical ? `x=${x}, y=${start}–${end - 1}` : `y=${y}, x=${start}–${end - 1}`;
    const raw = scale === 1 ? '' : ` (${length} image px)`;
    return `${i ? 'B' : 'A'}: ${size(length, scale)}${raw} at ${location}`;
  });
  const mode = tolerance ? `±${tolerance} per channel` : 'exact colour';
  return [match && request ? request : null, `Screenshot (${image.width}×${image.height}${density}): ${result}.`,
    `${vertical ? 'Vertical' : 'Horizontal'} spans, image pixels from top left, inclusive, ${mode}:`, ...lines].filter(Boolean).join('\n');
}
