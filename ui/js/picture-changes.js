import { gifSource } from './image-menu.js';

// Compare decoded screenshots only when asked. Keep the readback and the work
// to group pixels bounded even for full-page and high-density captures.
const LONG_EDGE = 1200;
const MAX_AREAS = 12;

// Divide at the widest clear gutter, so letters stay together, neighbouring
// controls separate, and a dense redesign doesn't produce hundreds of pins.
function areas(tiles) {
  function section(part) {
    let best = { width: 0 };
    for (const axis of ['y', 'x']) {
      const lines = [...new Set(part.map(tile => tile[axis]))].sort((a, b) => a - b);
      for (let i = 1; i < lines.length; i++) {
        const width = lines[i] - lines[i - 1] - 1;
        // Allow more space between words than between rows.
        if (width >= (axis === 'x' ? 6 : 4) && width > best.width) best = { axis, width, at: lines[i] };
      }
    }
    return { part, ...best };
  }
  const parts = [section(tiles)];
  while (parts.length < MAX_AREAS) {
    const cut = parts.reduce((a, b) => a.width >= b.width ? a : b);
    if (!cut.axis) break;
    const split = [[], []];
    for (const tile of cut.part) split[tile[cut.axis] < cut.at ? 0 : 1].push(tile);
    parts.splice(parts.indexOf(cut), 1, ...split.map(section));
  }
  return parts.map(({ part }) => part);
}

function difference(a, b, i, j) {
  return Math.max(Math.abs(a[i] - b[j]), Math.abs(a[i + 1] - b[j + 1]),
    Math.abs(a[i + 2] - b[j + 2]), Math.abs(a[i + 3] - b[j + 3]));
}

function compare(before, after, width, height) {
  const tile = Math.max(3, Math.round(Math.max(width, height) / 160));
  const tiles = [];
  for (let y = 0; y < height; y += tile) {
    for (let x = 0; x < width; x += tile) {
      let strong = 0, faint = 0;
      const right = Math.min(x + tile, width), bottom = Math.min(y + tile, height);
      for (let row = y; row < bottom; row++) {
        for (let i = (row * width + x) * 4; i < (row * width + right) * 4; i += 4) {
          const delta = difference(before, after, i, i);
          if (delta < 20) continue;
          if (delta < 36) { faint++; continue; }
          // A one-pixel shift of the same edge is common in a scaled capture.
          if (i > row * width * 4 && i + 4 < (row + 1) * width * 4 &&
              (difference(before, after, i, i - 4) < 36 || difference(before, after, i, i + 4) < 36) &&
              (difference(after, before, i, i - 4) < 36 || difference(after, before, i, i + 4) < 36)) continue;
          strong++;
        }
      }
      // Keep a fine line or a quieter change in fill, but not scattered JPEG noise.
      if (strong >= Math.min(5, tile) || faint > tile * tile * .75) tiles.push({ x: x / tile, y: y / tile });
    }
  }
  if (!tiles.length) return [];
  return areas(tiles).map(part => {
    const xs = part.map(t => t.x), ys = part.map(t => t.y);
    return {
      left: Math.max(0, (Math.min(...xs) - 1) * tile) / width,
      top: Math.max(0, (Math.min(...ys) - 1) * tile) / height,
      right: Math.min(width, (Math.max(...xs) + 2) * tile) / width,
      bottom: Math.min(height, (Math.max(...ys) + 2) * tile) / height,
    };
  }).sort((a, b) => a.top - b.top || a.left - b.left);
}

// Coordinates are fractions of the image, independent of the viewer's zoom.
const widthOf = media => media.naturalWidth || media.videoWidth;
const heightOf = media => media.naturalHeight || media.videoHeight;

function pictureChanges(before, after) {
  const w = Math.max(widthOf(before), widthOf(after)), h = Math.max(heightOf(before), heightOf(after));
  const scale = Math.min(1, LONG_EDGE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.max(1, Math.round(w * scale));
  const height = canvas.height = Math.max(1, Math.round(h * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  function pixels(img) {
    context.clearRect(0, 0, width, height);
    context.drawImage(img, 0, 0, width, height);
    return context.getImageData(0, 0, width, height).data;
  }
  try {
    return compare(pixels(before), pixels(after), width, height);
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export function comparePictures(img, swap) {
  if (Math.abs(widthOf(img) * heightOf(swap) / (widthOf(swap) * heightOf(img)) - 1) > .01) return { message: 'Different aspect ratios' };
  if ([img, swap].some(pic => gifSource(pic.src))) return { message: 'Still images only' };
  try {
    const areas = pictureChanges(img, swap);
    return { areas, message: areas.length ? '' : 'No changes found' };
  } catch {
    // A cross-origin picture can be displayed but not read back from a canvas.
    return { message: 'Cannot compare these images' };
  }
}
