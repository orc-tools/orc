// Shared by the Factory tab (factory.js) and the landing page's floor.
// Measure on resize. A label near the top can slide left of the zoom buttons
// while it still covers its anchor. Farther right it must stay below them,
// even when another label pushes it into a different slot.
export function factoryLabelArea(stage, controls) {
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const left = controls.offsetLeft - 4;
  const below = controls.offsetTop + controls.offsetHeight + 4;
  function place(x, y, { w, h }, slot) {
    const half = w / 2;
    const right = y - h < below && x <= left && w <= left ? left : width;
    x = Math.min(Math.max(x, half), Math.max(half, right - half));
    const top = h + (x + half > left ? below : 4);
    y = Math.min(Math.max(y, top), Math.max(top, height - 6));
    return { x, y, w, h, slot, top };
  }
  return { width, height, place };
}

// Where each floor label sits, in CSS pixels: on its anchor when that is clear,
// else lifted or dropped a whole pill height at a time to the nearest slot that
// covers nothing placed before it. Items come in priority order and are laid
// down in it, so which pill yields never flips while the camera drifts; a pill
// keeps a slot it already holds while that stays clear, so two labels at the
// same height do not trade places every frame. Each item is { x, y, w, h, slot }
// with (x, y) the bottom centre; returns the chosen slot and y for each. The
// compact floor returns null for a label that must yield to the roster. The
// boxes in `clear`, given the same way, are laid down before any pill; an
// item with `free` set may cover them, as the main agent's label may its own
// pile rather than leave its hall to another station's label.
export function factoryLabelSlots(items, height, clear = []) {
  const gap = 3;
  const placed = clear.map(box => ({ ...box, clear: true }));
  const covered = (item, y) => placed.reduce((sum, other) => {
    if (other.clear && item.free) return sum;
    const across = (item.w + other.w) / 2 + gap - Math.abs(item.x - other.x);
    const down = Math.min(y, other.y) - Math.max(y - item.h, other.y - other.h) + gap;
    return across > 0 && down > 0 ? sum + across * down : sum;
  }, 0);
  return items.map(item => {
    const step = item.h + gap;
    const top = item.top ?? item.h + 4;
    const bottom = Math.max(top, height - 6);
    const order = [0, item.slot || 0, -1, 1, -2, 2, -3, 3, -4, 4];
    let best = null;
    for (const slot of order) {
      const y = item.y + slot * step;
      if (y < top || y > bottom) continue;
      const overlap = covered(item, y);
      if (!best || overlap < best.overlap) best = { slot, y, overlap };
      if (!overlap) break;
    }
    best ??= { slot: 0, y: Math.min(Math.max(item.y, top), bottom) };
    if (item.compact && best.overlap) {
      // A partial row can fit between labels of different heights.
      const edges = [top, bottom];
      for (const box of placed) edges.push(box.y - box.h - gap, box.y + item.h + gap);
      const y = edges.filter(y => y >= top && y <= bottom && !covered(item, y))
        .sort((a, b) => Math.abs(a - item.y) - Math.abs(b - item.y))[0];
      if (y == null) return null;
      best = { slot: (y - item.y) / step, y };
    }
    placed.push({ x: item.x, y: best.y, w: item.w, h: item.h });
    return { slot: best.slot, y: best.y };
  });
}

// Nameplates stay outside the figures even when the floor shrinks. Try
// the outward edge first, then the opposite edge. Leave a crowded job to
// its roster entry when neither side has room.
export function factoryNameplateSlots(items, { width, place }, clear) {
  const occupied = [...clear];
  for (const { bounds } of items) {
    // The corners of each diamond base are empty above the floor.
    if (bounds) occupied.push({ ...bounds, w: bounds.w * .78 });
  }
  const crowded = width < 600 && items.length > 4;
  const backRow = Math.min(...items.map(item => item.y));
  return items.map(item => {
    // On phones the hall and a long failure message cannot sit abreast.
    // Leave a second line of plates between the controls and the back row.
    if (crowded && item.id === 'main') {
      const header = place(item.x, item.h + 5, item);
      if (header.y < backRow - 3) {
        occupied.push(header);
        return header;
      }
    }
    for (const below of [!!item.below, !item.below]) {
      const y = below ? (item.bounds?.y ?? item.y) + item.h + 9 : item.y - 9;
      const candidates = [0, -16, 16, -32, 32].map(dx => [item.x + dx, y]);
      if (crowded && !below) candidates.push([item.x, backRow - 6]);
      for (const [x, bottom] of candidates) {
        const box = place(x, bottom, item);
        if (occupied.some(other => Math.abs(box.x - other.x) < (box.w + other.w) / 2 + 3
          && box.y + 3 > other.y - other.h && other.y + 3 > box.y - box.h)) continue;
        occupied.push(box);
        return { ...box, below };
      }
    }
    return null;
  });
}

// The size of a set of instructions or a result, as a job ticket writes it.
export function factoryBytesText(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1000) return `${bytes} B`;
  const [value, unit] = bytes < 1e6 ? [bytes / 1e3, 'kB'] : [bytes / 1e6, 'MB'];
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${unit}`;
}
