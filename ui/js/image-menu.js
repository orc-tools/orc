import { onOrcDocument } from './orc-documents.js';
// orc-ui: custom right-click menu on content images across the shell, lightbox,
// and same-origin artifact iframes. Offers opening the full-quality image in
// the default browser, revealing its local file in Finder or Explorer, copying
// the image or its URL, and saving a copy.

import { $, announce, esc, toast } from './core.js';
import { downloadBlob } from './media-export.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { fileManagerName, localImageAction, revealInFileManagerLabel } from './finder.js';

const CHROME_IMAGE = [
  '#logo-icon',
  '.persona-face',
  '[data-persona]',
  '.model-icon img',
  '.project-icon',
  '.app-plugin-icon',
  '.ss-entity-icon',
  '.orch-preset-image',
  '.preset-image img',
  '[data-no-image-menu]',
].join(', ');

const imageMenu = $('image-menu');
let target = null;
let dismissedOverLightboxAt = 0;

function hasNativeActions() {
  return Boolean(window.__orcNativeImageActions && window.webkit?.messageHandlers?.orcImageContext);
}

function postNativeAction(action, url, filename) {
  window.webkit.messageHandlers.orcImageContext.postMessage({ action, url, filename });
}

export function suggestedImageFilename(url) {
  if (/^data:image\/gif[;,]/i.test(url.href)) return 'image.gif';
  const fromPath = url.searchParams.get('path');
  if (fromPath) {
    const name = fromPath.replace(/\\/g, '/').split('/').pop();
    if (name) return name;
  }
  const rawSegment = url.pathname.split('/').filter(Boolean).pop() || '';
  let decoded = rawSegment;
  try { decoded = decodeURIComponent(rawSegment); } catch {}
  return decoded || 'image.png';
}

export function canRevealImageOnDisk(url) {
  if (window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) return false;
  if (url.origin !== location.origin) return false;
  const path = url.pathname;
  if (path.startsWith('/runs/')) return path.split('/').filter(Boolean).length >= 3;
  if (path.startsWith('/api/attachments/')) return path.length > '/api/attachments/'.length;
  if (/^\/api\/runs\/[^/]+\/chat-image$/.test(path)) {
    return Boolean(url.searchParams.get('path')) && !url.searchParams.has('image');
  }
  if (/^\/api\/runs\/[^/]+\/media$/.test(path)) {
    return Boolean(url.searchParams.get('path')) && !url.searchParams.get('blob');
  }
  return false;
}

function canOpenOriginal(url) {
  return url.protocol === 'http:' || url.protocol === 'https:';
}

function imageUrl(img) {
  if (!img || img.matches(CHROME_IMAGE) || img.closest('[aria-hidden="true"]')) return null;
  const raw = img.currentSrc || img.getAttribute('src') || img.src;
  if (!raw) return null;
  let url;
  try {
    url = new URL(raw, img.ownerDocument.baseURI);
  } catch {
    return null;
  }
  if (!['http:', 'https:', 'data:', 'blob:'].includes(url.protocol)) return null;
  return url;
}

function viewportPoint(event, img) {
  let dx = 0;
  let dy = 0;
  let win = img.ownerDocument.defaultView;
  while (win && win !== window && win.frameElement) {
    const rect = win.frameElement.getBoundingClientRect();
    dx += rect.left;
    dy += rect.top;
    win = win.parent;
  }
  if (event.clientX || event.clientY) {
    return { x: event.clientX + dx, y: event.clientY + dy };
  }
  const rect = img.getBoundingClientRect();
  return { x: rect.left + dx + 16, y: rect.bottom + dy };
}

function openOriginal(url) {
  if (hasNativeActions()) {
    postNativeAction('openOriginal', url.href, suggestedImageFilename(url));
    return;
  }
  window.open(url.href, '_blank', 'noopener');
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => resolve(probe);
    probe.onerror = () => reject(new Error('Could not decode the image'));
    probe.src = src;
  });
}

async function imageToPngBlob(href) {
  const blob = await fetchImage(href);
  if (blob.type === 'image/png') return blob;
  const objectUrl = URL.createObjectURL(blob);
  try {
    const source = typeof createImageBitmap === 'function'
      ? await createImageBitmap(blob)
      : await loadImageElement(objectUrl);
    const width = source.width || source.naturalWidth;
    const height = source.height || source.naturalHeight;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(source, 0, 0);
    if (typeof source.close === 'function') source.close();
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!png) throw new Error('Could not convert the image to PNG');
    return png;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function reportImageCopy(promise) {
  promise.then(
    () => toast('Copied image', { tone: 'success' }),
    error => toast('Could not copy image', { tone: 'error', description: error?.message || 'Clipboard write failed' }),
  );
}

export function gifSource(src) {
  if (!src) return null;
  let url;
  try { url = new URL(src, location.href); } catch { return null; }
  if (url.protocol === 'data:') return /^data:image\/gif[;,]/i.test(src) ? url : null;
  if (!canOpenOriginal(url) && url.protocol !== 'blob:') return null;
  return /\.gif$/i.test(suggestedImageFilename(url)) ? url : null;
}

function localGif(url) {
  return window.ORC_INSTANCE?.windows && canRevealImageOnDisk(url);
}

export function canCopyImage(gif) {
  return Boolean((gif && ((hasNativeActions() && gif.origin === location.origin) || localGif(gif)))
    || (navigator.clipboard?.write && window.ClipboardItem));
}

export function startCopyImage(url, filename = suggestedImageFilename(url)) {
  if (hasNativeActions() && url.origin === location.origin) {
    postNativeAction('copyImage', url.href, filename);
    toast('Copied image', { tone: 'success' });
    return;
  }
  if (/\.gif$/i.test(filename)) {
    if (localGif(url)) reportImageCopy(localImageAction('copy-gif', url.href));
    else reportImageCopy(copyGif(url));
    return;
  }
  copyPng(() => imageToPngBlob(url.href));
}

// Rich text editors can paste an embedded animation even when the browser
// only accepts PNG on the image clipboard. Never put a still frame first.
async function copyGif(url) {
  if (!canCopyImage()) throw new Error('This browser cannot copy GIFs. Save the GIF instead.');
  const gif = fetchImage(url.href).then(async blob => {
    if (!/^GIF8[79]a$/.test(await blob.slice(0, 6).text())) throw new Error('Could not load the GIF.');
    return blob.slice(0, blob.size, 'image/gif');
  });
  if (ClipboardItem.supports?.('image/gif')) return writeImage({ 'image/gif': gif });
  const html = gif.then(blob => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(new Blob([`<img src="${reader.result}">`], { type: 'text/html' }));
    reader.readAsDataURL(blob);
  }));
  const formats = { 'text/html': html };
  if (ClipboardItem.supports?.('web image/gif')) formats['web image/gif'] = gif;
  return writeImage(formats);
}

export async function copyPair(screen) {
  const png = import('./pair-export.js').then(module => module.pairPng(screen));
  const filename = screen.labels ? screen.labels.join('-').toLowerCase() + '.png' : 'before-after.png';
  try {
    if (!canCopyImage()) return downloadBlob(await png, filename);
    const copied = await writeImage({ 'image/png': png }).then(() => true, () => false);
    if (copied) return toast('Copied image', { tone: 'success' });
    const blob = await png;
    // Outside a modal walkthrough the notification button is inert.
    if (document.querySelector('dialog.qa-tour[open]')) return downloadBlob(blob, filename);
    toast('Could not copy image', { tone: 'error', description: 'Download the PNG to share it instead.',
      actions: [{ label: 'Download PNG', onClick: () => downloadBlob(blob, filename) }] });
  } catch (error) {
    toast('Could not export comparison', { tone: 'error', description: error.message });
  }
}

function copyPng(makePng) {
  if (!canCopyImage()) {
    toast('Could not copy image', { tone: 'error', description: 'Image clipboard copy is not supported in this browser' });
    return;
  }
  reportImageCopy(writeImage({ 'image/png': makePng() }));
}

async function writeImage(formats) {
  // Start the clipboard write synchronously inside the click gesture for WebKit.
  const blobs = Promise.all(Object.values(formats));
  let write;
  try {
    write = navigator.clipboard.write([new ClipboardItem(formats)]);
  } catch {
    const values = await blobs;
    const resolved = Object.fromEntries(Object.keys(formats).map((type, i) => [type, values[i]]));
    return navigator.clipboard.write([new ClipboardItem(resolved)]);
  }
  await Promise.all([blobs, write]);
}

function startCopyAddress(url, filename) {
  if (hasNativeActions()) {
    postNativeAction('copyImageAddress', url.href, filename);
    toast('Copied image address', { tone: 'success', description: filename });
    return;
  }
  const copied = navigator.clipboard?.writeText?.(url.href);
  if (!copied) {
    toast('Copy failed', { tone: 'error' });
    return;
  }
  copied.then(
    () => toast('Copied image address', { tone: 'success', description: filename }),
    () => toast('Copy failed', { tone: 'error' }),
  );
}

async function fetchImage(href) {
  const response = await fetch(href);
  if (!response.ok) throw new Error('Could not load the image');
  return response.blob();
}

// The browser's own save dialog, as in Chrome, Edge and the Windows app. Gives
// null when there is none to show, and rejects with AbortError on Cancel.
async function pickSaveFile(filename) {
  if (typeof window.showSaveFilePicker !== 'function') return null;
  const extension = filename.match(/\.[a-z0-9]{1,10}$/i)?.[0];
  try {
    return await window.showSaveFilePicker({
      suggestedName: filename,
      ...(extension && { types: [{ description: 'Image', accept: { 'image/*': [extension] } }] }),
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    return null;
  }
}

async function saveImageAs(url, filename) {
  if (hasNativeActions() && url.origin === location.origin) {
    postNativeAction('saveImage', url.href, filename);
    return;
  }
  let file;
  try {
    // Before any fetch: the dialog only opens while the click still counts.
    file = await pickSaveFile(filename);
  } catch {
    return;
  }
  if (file) {
    try {
      const blob = await fetchImage(url.href);
      await blob.stream().pipeTo(await file.createWritable());
      toast('Saved image', { tone: 'success', description: file.name });
    } catch (error) {
      toast('Could not save image', { tone: 'error', description: error?.message });
    }
    return;
  }
  return downloadImage(url, filename);
}

async function downloadImage(url, filename) {
  try {
    downloadBlob(await fetchImage(url.href), filename);
  } catch (error) {
    if (url.origin === location.origin || !canOpenOriginal(url)) {
      toast('Could not save image', { tone: 'error', description: error.message });
      return;
    }
    // An external host can allow the picture to display but block fetch.
    const link = Object.assign(document.createElement('a'), {
      href: url.href, download: filename, target: '_blank', rel: 'noopener',
    });
    document.body.append(link);
    link.click();
    link.remove();
  }
}

function imageMenuRows(url, filename, pair) {
  const primary = [
    canOpenOriginal(url) && { key: 'open-original', label: 'Open original', run: () => openOriginal(url) },
    canRevealImageOnDisk(url) && {
      key: 'reveal',
      label: revealInFileManagerLabel(),
      run: () => localImageAction('reveal', url.href).then(() => announce(`Opened in ${fileManagerName()}`)),
    },
  ].filter(Boolean);
  const subject = pair?.labels?.[0] === 'Mockup' ? 'comparison' : 'before and after';
  const secondary = [
    pair && { key: 'copy-pair', label: `${canCopyImage() ? 'Copy' : 'Download'} ${subject}`, run: () => copyPair(pair) },
    { key: 'copy-image', label: 'Copy image', run: () => startCopyImage(url, filename) },
    canOpenOriginal(url) && { key: 'copy-address', label: 'Copy image address', run: () => startCopyAddress(url, filename) },
    { key: 'download', label: 'Save to Downloads', run: () => downloadImage(url, filename) },
    { key: 'save', label: 'Save image as…', run: () => saveImageAs(url, filename) },
  ].filter(Boolean);
  return primary.length ? [...primary, { separator: true }, ...secondary] : secondary;
}

export function isImageMenuOpen() {
  return Boolean(imageMenu && !imageMenu.hidden);
}

export function wasImageMenuDismissedOverLightbox() {
  return Date.now() - dismissedOverLightboxAt < 400;
}

export function closeImageMenu({ refocus = false, fromOutside = false } = {}) {
  if (!imageMenu || imageMenu.hidden) return;
  hideContextMenu(imageMenu);
  if (target?.dialog) {
    target.dialog.removeEventListener('close', closeImageMenu);
    document.body.append(imageMenu);
  }
  if (fromOutside && $('lightbox')?.classList.contains('open')) {
    dismissedOverLightboxAt = Date.now();
  }
  const previous = target;
  target = null;
  if (refocus) previous?.focusable?.focus({ preventScroll: true });
}

export function openImageMenu(event, img, returnTo, pair) {
  if (event.defaultPrevented) return;
  const url = imageUrl(img);
  if (!url) return;
  event.preventDefault();
  event.stopPropagation();
  const { x, y } = viewportPoint(event, img);
  const focusable = returnTo || (img.tabIndex >= 0 ? img : img.closest('a, button'));
  const filename = suggestedImageFilename(url);
  const rows = imageMenuRows(url, filename, pair);
  // A modal walkthrough makes the rest of the document inert.
  const dialog = img.closest('dialog.qa-tour[open]');
  if (dialog) {
    dialog.append(imageMenu);
    dialog.addEventListener('close', closeImageMenu);
  }
  target = { focusable, rows, dialog };
  imageMenu.innerHTML = rows.map((row, index) => (row.separator
    ? '<div role="separator"></div>'
    : `<button type="button" role="menuitem" data-row="${index}" data-key="${row.key}" tabindex="-1"><span class="run-menu-label">${esc(row.label)}</span></button>`)).join('');
  placeContextMenu(imageMenu, img, x, y);
}

function handleContextMenu(event) {
  const node = event.target;
  if (node?.nodeType !== 1) return;
  openImageMenu(event, node.closest('img') || node.closest('.chat-image')?.querySelector('img:not([hidden])'));
}

function bindDocument(doc, isFrame) {
  doc.addEventListener('contextmenu', handleContextMenu);
  if (isFrame) {
    doc.addEventListener('pointerdown', () => closeImageMenu({ fromOutside: true }), true);
    for (const gesture of ['wheel', 'touchmove']) {
      doc.addEventListener(gesture, () => closeImageMenu(), { passive: true });
    }
  }
}

let started = false;
export function startImageMenu() {
  if (started || !imageMenu) return;
  started = true;
  imageMenu.addEventListener('click', async event => {
    const index = event.target.closest('[data-row]')?.dataset.row;
    const row = target?.rows[index];
    if (!row) return;
    closeImageMenu({ refocus: true });
    try {
      await row.run();
    } catch (error) {
      toast(row.key === 'reveal' ? `Could not show it in ${fileManagerName()}` : 'Action failed', {
        tone: 'error', description: error?.message,
      });
    }
  });
  bindContextMenu(imageMenu, options => closeImageMenu(options || { fromOutside: true }));
  for (const gesture of ['wheel', 'touchmove']) {
    document.addEventListener(gesture, () => closeImageMenu(), { passive: true });
  }
  window.addEventListener('hashchange', () => closeImageMenu());
  onOrcDocument(bindDocument);
}
