// Finds the Before and After pictures behind a press, and opens them side by
// side (pair-viewer.js). On a phone, and with a finger, the picture viewer
// (app-shell.js) keeps showing one at a time.
import { reportChunkLoadError } from './chunk-load.js';
import { downloadFile, isOtherComputerWindow, toast, touchKeyboard } from './core.js';
import { canCopyImage, copyPair, gifSource, openImageMenu, startCopyImage, suggestedImageFilename } from './image-menu.js';
import { loadStyle } from './lazy-css.js';
import { canShareFile } from './media-export.js';

export const WIDE_RATIO = 2.4;  // A strip across a page: width for its height.
export const longPage = (width, height) => height > WIDE_RATIO * width;

// WebKit can drop focus as the page stops being inert. Retry once on the
// next frame, unless the reader has already moved on to another control.
export function restorePictureFocus(opener, isOpen) {
  if (!opener?.isConnected) return;
  opener.focus({ preventScroll: true });
  requestAnimationFrame(() => {
    if (document.activeElement === document.body && opener.isConnected && !isOpen()) {
      opener.focus({ preventScroll: true });
    }
  });
}

// A fitted full-page capture can be only a few pixels wide. Let a press
// bring it up to the available width, even past the usual eightfold limit.
export function pictureZoom(width, height, fittedWidth, availableWidth) {
  const read = fittedWidth && longPage(width, height) ? Math.min(width, availableWidth) / fittedWidth : 0;
  return { click: Math.max(2, read), max: Math.max(8, read) };
}

const PAIR_LABELS = [['Before', 'After'], ['Mockup', 'Built']];
export const pairsFit = () => window.innerWidth >= 700 && !touchKeyboard();

// What stands over each picture of a screen.
export const sideLabels = ({ labels = PAIR_LABELS[0] }) => labels;

// Both viewers export the selected GIF and keep the full comparison available.
export function pairExportMenu(anchor) {
  const menu = document.createElement('orc-menu');
  menu.className = 'pair-export';
  menu.hidden = true;
  menu.setAttribute('size', 'compact');
  menu.innerHTML = '<span slot="trigger">Export</span>';
  anchor.before(menu);
  let current, gif;

  function actions() {
    const row = (key, text) => `<button type="button" role="menuitem" data-export="${key}">${text}</button>`;
    menu.querySelectorAll('[data-export], [role=separator]').forEach(item => item.remove());
    const images = [
      canCopyImage(gif) && row('copy', 'Copy image'),
      gif && row('gif', 'Download GIF'),
    ];
    menu.insertAdjacentHTML('beforeend', images.concat(current?.before ? [
      row('png', 'Download PNG'),
      canShareFile('image/png', 'comparison.png') && row('share-png', 'Share image…'),
      '<div role="separator"></div>',
      !isOtherComputerWindow() && row('copy-mp4', 'Copy MP4'),
      row('mp4', 'Download MP4'),
      canShareFile('video/mp4', 'comparison.mp4') && row('share-mp4', 'Share video…'),
    ] : []).filter(Boolean).join(''));
  }

  menu.addEventListener('click', async event => {
    const action = event.target.closest('[data-export]')?.dataset.export;
    if (!action || !current || menu.disabled) return;
    const screen = current;
    if (action === 'gif') return downloadFile(gif.href, suggestedImageFilename(gif));
    if (action === 'copy') {
      if (gif) return startCopyImage(gif);
      copyPair(screen);
      return;
    }
    menu.disabled = true;
    const note = toast(action.endsWith('mp4') ? 'Making video…' : 'Making image…', { tone: 'loading' });
    try {
      const { exportPair } = await import('./pair-export.js');
      await exportPair(screen, action, note);
    } catch (error) {
      if (error.name === 'AbortError') note.dismiss();
      else note.update({ tone: 'error', title: 'Could not export comparison', description: error.message });
    } finally {
      menu.disabled = false;
    }
  });

  function show(screen, visible) {
    // When both are visible, prefer the result over the reference.
    const next = visible ? gifSource(visible) : gifSource(screen?.after) || gifSource(screen?.before);
    if (screen?.before === current?.before && screen?.after === current?.after && next?.href === gif?.href) return;
    menu.close();
    current = screen;
    gif = next;
    menu.hidden = !gif && !screen?.before;
    menu.setAttribute('label', screen?.before ? 'Export comparison' : 'Export GIF');
    if (!menu.hidden) actions();
  }
  function openContext(event, image, returnTo) {
    openImageMenu(event, image, returnTo, current?.before && current.after ? current : null);
  }
  return { menu, show, openContext };
}

// A screen's pictures as the picture viewer takes them.
export const screenItems = screen => {
  const { name, before, after, label = '' } = screen;
  return before
    ? [before, after].map((src, side) => ({ src, alt: (side ? screen.afterAlt : screen.beforeAlt) || `${sideLabels(screen)[side]} ${name}`,
      label: sideLabels(screen)[side], set: 0 }))
    : [{ src: after, alt: screen.afterAlt || name, label, set: -1 }];
};

// Keep the viewer lazy. A gallery can gain screens before, during or after
// the import. Once open, only changes to its own list should redraw it.
let viewer;
export function pairsChanged(runs) {
  viewer?.pairsChanged(runs);
}

// Opens screen number `screen` of the run named `run`. The caller owns
// the list and calls pairsChanged(runs) when it changes.
export async function openPairs({ runs, run, screen = 0, ...options }) {
  const selected = runs.find(({ id }) => id === run)?.screens?.[screen];
  if (!pairsFit()) {
    if (!selected) return;
    const items = screenItems(selected);
    window.postMessage({ type: 'orc-lightbox', items, i: options.side === 'before' ? 0 : items.length - 1, feedbackRunId: run }, location.origin);
    return;
  }
  try {
    [viewer] = await Promise.all([import('./pair-viewer.js'), loadStyle('/pair-viewer.css')]);
    viewer.showPairs({ runs, run, screen, selected, ...options });
  } catch (error) { reportChunkLoadError(error, { label: 'the pictures' }); }
}

// "Sign-in after" names a side of the screen, not the screen.
const screenName = alt => alt.replace(/[\s,:(\u2013-]*\b(before|after)\)?$/i, '') || alt;

// The screens the tables under `root` show, a row each, and the one `pressed`
// is in. ui/ship_offer.py reads the same rows from the saved Markdown.
export function tableScreens(root, pressed, { videoLinks = false } = {}) {
  const screens = [];
  let at = -1;
  const textOf = cell => (cell?.textContent || '').replace(/\s+/g, ' ').trim();
  const srcOf = img => img.currentSrc || img.src;
  const add = (screen, ...imgs) => {
    if (imgs.includes(pressed)) at = screens.length;
    screens.push(screen);
  };
  for (const table of root.matches?.('table') ? [root] : root.querySelectorAll('table')) {
    const heads = [...(table.rows[0]?.cells || [])].map(textOf);
    const sideOf = column => /^(before|after)/i.exec(heads[column] || '')?.[1].toLowerCase();
    for (const row of table.rows) {
      const cells = [...row.cells];
      const name = sideOf(0) || cells[0]?.querySelector('img') ? '' : textOf(cells[0]);
      const sides = {}, others = [];
      cells.forEach((cell, column) => {
        for (const item of cell.querySelectorAll(videoLinks ? 'a, img' : 'img')) {
          if (videoLinks && item.matches('a img')) continue;
          const img = item.matches('a')
            ? { src: item.href, alt: item.querySelector('img')?.alt || textOf(item) } : item;
          const side = sideOf(column);
          if (!srcOf(img)) continue;
          if (side && !sides[side]) sides[side] = img;
          else others.push([img, heads[column]]);
        }
      });
      const { before, after } = sides;
      if (after) {
        const says = textOf(cells.find((_, column) => sideOf(column) === 'before'));
        add({ name: name || screenName(after.alt), before: before ? srcOf(before) : null, after: srcOf(after), beforeAlt: before?.alt, afterAlt: after.alt, isNew: !before && /^new\b/i.test(says) }, before, after);
      } else if (before) others.unshift([before, 'Before']);
      for (const [img, label] of others) add({ name: name || img.alt, before: null, after: srcOf(img), isNew: false, label }, img);
    }
  }
  return { screens, at };
}

export function picturePair(pair) {
  const labels = PAIR_LABELS.find(names => pair.length === 2 && names.every((label, side) => pair[side].label === label));
  if (!labels) return null;
  return { name: pair[1].name || pair[1].alt, before: pair[0].src, after: pair[1].src, isNew: false, labels };
}

// The pairs among the pictures another view sent, and the one item `index` is
// in. Only a set of two that says which is which counts: a plan's Today and
// Mockup keep the viewer their notes pin to.
export function sentScreens(items, index) {
  const screens = [];
  let at = -1;
  for (const set of new Set(items.map(item => item.set).filter(value => value >= 0))) {
    const pair = items.filter(item => item.set === set);
    const screen = picturePair(pair);
    if (!screen) continue;
    if (pair.includes(items[index])) at = screens.length;
    screens.push(screen);
  }
  return { screens, at };
}
