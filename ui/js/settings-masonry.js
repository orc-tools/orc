// Packs a Settings panel's cards into columns, each card into the column that
// is shortest so far, so a tall card never leaves a hole beside it. CSS
// columns would reorder the cards and misreport positions in WebKit, so the
// cards keep their DOM order (and tab order) and are placed absolutely.
//
// A card is any laid-out element under the container: wrappers drawn with
// `display: contents` are walked through. A `.settings-card` takes one
// column, or `data-masonry-span` columns; anything else (a bar, a note) runs
// across every column below what came before it.

export const MASONRY_MIN_COLUMN = 330;
export const MASONRY_GAP = 16;

export function masonryColumns(width, minColumn = MASONRY_MIN_COLUMN, gap = MASONRY_GAP) {
  return Math.max(1, Math.min(3, Math.floor((width + gap) / (minColumn + gap))));
}

// items: [{ height, span }] where span is a column count or 'all'.
// Returns each item's { column, span, top } and the packed height.
export function masonryPlacements(items, columns, gap = MASONRY_GAP) {
  const tops = new Array(columns).fill(0);
  const places = items.map(({ height, span }) => {
    const width = span === 'all' ? columns : Math.max(1, Math.min(columns, span || 1));
    let column = 0;
    let top = Infinity;
    for (let start = 0; start + width <= columns; start++) {
      const lowest = Math.max(...tops.slice(start, start + width));
      if (lowest < top) { top = lowest; column = start; }
    }
    for (let index = column; index < column + width; index++) tops[index] = top + height + gap;
    return { column, span: width, top };
  });
  return { places, height: Math.max(0, Math.max(...tops) - gap) };
}

function layoutItems(container) {
  const items = [];
  const walk = parent => {
    for (const child of parent.children) {
      const display = getComputedStyle(child).display;
      if (display === 'none') continue;
      if (display === 'contents') walk(child);
      else items.push(child);
    }
  };
  walk(container);
  return items;
}

function itemSpan(item) {
  if (!item.classList.contains('settings-card')) return 'all';
  return Number(item.dataset.masonrySpan) || 1;
}

function pack(container) {
  const width = container.clientWidth;
  if (!width) return;
  const columns = masonryColumns(width);
  const items = layoutItems(container);
  const columnWidth = (width - (columns - 1) * MASONRY_GAP) / columns;
  // Set every width first, then read every height, so one pass lays out once.
  const spans = items.map(item => {
    const span = itemSpan(item);
    const count = span === 'all' ? columns : Math.min(columns, span);
    item.style.width = `${count * columnWidth + (count - 1) * MASONRY_GAP}px`;
    return span;
  });
  const { places, height } = masonryPlacements(items.map((item, index) => ({ height: item.offsetHeight, span: spans[index] })), columns);
  items.forEach((item, index) => {
    const { column, top } = places[index];
    item.style.left = `${column * (columnWidth + MASONRY_GAP)}px`;
    item.style.top = `${top}px`;
  });
  container.style.height = `${height}px`;
  container.dataset.masonryColumns = String(columns);
  container.dataset.masonryPacked = '';
}

const packed = new WeakSet();

// Packs now and again whenever the container's width, a card's height, or the
// set of shown cards changes. Stops by itself once the container leaves the page.
export function mountSettingsMasonry(container) {
  if (!container || packed.has(container)) return;
  packed.add(container);
  let frame = 0;
  const watched = new WeakSet();
  const sizes = new ResizeObserver(() => schedule());
  const run = () => {
    frame = 0;
    if (!container.isConnected) {
      sizes.disconnect();
      shape.disconnect();
      return;
    }
    pack(container);
    for (const item of layoutItems(container)) {
      if (watched.has(item)) continue;
      watched.add(item);
      sizes.observe(item);
    }
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(run); };
  const shape = new MutationObserver(schedule);
  shape.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  sizes.observe(container);
  run();
}
