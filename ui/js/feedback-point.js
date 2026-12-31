// Give Orc feedback: point at part of Orc and say what is off. The outline, its
// label and the bar are drawn here, over the page. The pick opens everyone's
// note box (js/feedback-note.js), or the one a package registered with
// `feedbackNote` (js/app-plugins.js).
import { announce, themeMode } from './core.js';
import { rulesFor, tagOf, uniqueSelector } from './element-facts.js';
import { paintedFunMode } from './fun-modes.js';
import { loadStyle } from './lazy-css.js';
import { shortcutKeyLabel } from './shortcuts.js';

const GAP = 12;
const OUTLINE = 3;
const POLL_MS = 300;
const PICTURE_MS = 1500;
const LINE_PX = 16;
const OPEN_MENU = ':is(orc-menu, orc-split-button)[open]';
const NAME = /^[a-z]+(?:[-_][a-z]+)*$/i;
const STATE_CLASS = /^(?:is|has|no)-|^(?:active|current|disabled|hidden|open|selected)$/;
const KINDS = {
  a: 'Link', button: 'Button', 'orc-button': 'Button', 'orc-icon-button': 'Button', img: 'Picture', video: 'Video',
  input: 'Field', textarea: 'Field', select: 'Menu', table: 'Table', td: 'Cell', th: 'Cell', tr: 'Row', li: 'List item',
  ul: 'List', ol: 'List', p: 'Text', span: 'Text', strong: 'Text', code: 'Code', pre: 'Code', time: 'Time',
  h1: 'Heading', h2: 'Heading', h3: 'Heading', h4: 'Heading', header: 'Header', footer: 'Footer', iframe: 'Page',
};

// Says the note box came or went. Orc.app's QA browser paints over the page, so
// the QA window (js/qa-window.js) hides it while the box and its menus are up.
const noteChanged = () => window.dispatchEvent(new Event('orc:feedback-note'));

let session = null;

const clamp = (value, low, high) => Math.max(low, Math.min(value, high));

// Every id and class that Orc's stylesheets name, as "#id" and ".class". An
// installed package's own styles may carry its name, so only Orc's files and the
// packages that come with it count.
let styledNames = null;
function readStyledNames() {
  const names = new Set();
  const visit = rules => {
    for (const rule of rules) {
      for (const name of rule.selectorText?.match(/[#.][a-z][\w-]*/gi) || []) names.add(name);
      if (rule.cssRules) visit(rule.cssRules);
    }
  };
  const bundled = (window.ORC_APP_PLUGINS?.plugins || []).filter(plugin => plugin.bundled && plugin.base);
  for (const sheet of document.styleSheets) {
    if (!sheet.href) continue;
    const { pathname } = new URL(sheet.href);
    if (pathname.startsWith('/app-plugin-assets/') && !bundled.some(plugin => pathname.startsWith(plugin.base))) continue;
    try { visit(sheet.cssRules); } catch {}
  }
  return names;
}

// What the markup calls an element, or ''. Only a name that Orc's stylesheets
// use counts: a heading's id is made from its words, and an id with a number in
// it is one of many and may carry a run's or a person's name.
const isOwn = (mark, text) => NAME.test(text) && !STATE_CLASS.test(text) && styledNames.has(mark + text);
const hasOwnId = element => !/^H[1-6]$/.test(element.tagName) && isOwn('#', element.id);
function ownName(element) {
  styledNames ||= readStyledNames();
  const name = hasOwnId(element) ? element.id : [...element.classList].find(text => isOwn('.', text));
  if (!name) return '';
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
}

// A name to show and to send. It never holds the element's text, which can be
// a run's title or a message.
function partName(element) {
  const own = ownName(element);
  if (own.includes(' ') || hasOwnId(element)) return own;
  // A one-word class, such as "name" or "head", says little without its owner.
  const kind = own || KINDS[tagOf(element)] || 'Part';
  for (let at = element.parentElement; at && at !== document.body; at = at.parentElement) {
    const name = ownName(at);
    if (name) return `${kind} in ${name}`;
  }
  return kind;
}

// Orc buttons paint their corners inside the shadow root. Expand pixel radii
// by the outline's outset and let percentages scale with the larger box.
function outlineRadius(element) {
  const face = element.shadowRoot?.querySelector('[part~="button"]') || element;
  const radius = getComputedStyle(face).borderRadius;
  return radius === '0px' ? '' : radius.replace(/[\d.]+px/g, value => `${parseFloat(value) + OUTLINE}px`);
}

// Keep the name clear of the text on short controls, even at the window's top.
function labelTop(rect, height) {
  const top = rect.top - OUTLINE;
  if (rect.height >= 2 * height) return top - height / 2;
  return top - height >= 4 ? top - height : rect.bottom + OUTLINE;
}

// An icon's shapes stand for the element that holds the icon.
function pickable(element) {
  let at = element;
  while (at && !(at instanceof HTMLElement)) at = at.parentElement;
  return at && at !== document.documentElement && at !== document.body ? at : null;
}
const isShown = element => Boolean(element?.isConnected && element.getClientRects().length);

// Scrolled-out rows still have a layout rectangle. Keep the preview and
// the native picture inside the same visible part of each scroll container.
function visibleRect(element) {
  if (!element || getComputedStyle(element).visibility !== 'visible') return null;
  let { left, top, right, bottom } = element.getBoundingClientRect();
  left = Math.max(0, left);
  top = Math.max(0, top);
  right = Math.min(innerWidth, right);
  bottom = Math.min(innerHeight, bottom);
  let containingBlock = null;
  for (let at = element; at; at = at.parentElement) {
    const style = getComputedStyle(at);
    if (style.opacity === '0' || style.contentVisibility === 'hidden') return null;
    // A positioned child can escape a static wrapper's overflow clip.
    if (at === containingBlock || style.transform !== 'none') containingBlock = null;
    const clip = !containingBlock && at !== element;
    if (!containingBlock && (style.position === 'absolute' || style.position === 'fixed')) {
      containingBlock = at.offsetParent || document.documentElement;
    }
    if (!clip || at === document.body || at === document.documentElement) continue;
    const { overflowX, overflowY } = style;
    if (overflowX === 'visible' && overflowY === 'visible') continue;
    const rect = at.getBoundingClientRect();
    // Client sizes and border offsets are measured before scaling.
    if (overflowX !== 'visible') {
      const scale = at.offsetWidth ? rect.width / at.offsetWidth : 1;
      const x = rect.left + at.clientLeft * scale;
      left = Math.max(left, x);
      right = Math.min(right, x + at.clientWidth * scale);
    }
    if (overflowY !== 'visible') {
      const scale = at.offsetHeight ? rect.height / at.offsetHeight : 1;
      const y = rect.top + at.clientTop * scale;
      top = Math.max(top, y);
      bottom = Math.min(bottom, y + at.clientHeight * scale);
    }
  }
  if (right <= left || bottom <= top) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}

function withPanels(measure) {
  if (document.body.hasAttribute('data-fp-probe')) return measure();
  document.body.setAttribute('data-fp-probe', '');
  try { return measure(); } finally { document.body.removeAttribute('data-fp-probe'); }
}

// Probing also makes empty layout wrappers hit-testable. Ignore the
// wrapper itself, but keep any painted children above the target.
function paintsOver(element, x, y, forPicture) {
  if (!visibleRect(element)) return false;
  if (!(element instanceof HTMLElement) || element.matches('img,video,iframe,button,input,select,textarea')) return true;
  const style = getComputedStyle(element);
  // A frame or shadow at the edges leaves the interior clear.
  if (style.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
      (style.backdropFilter && style.backdropFilter !== 'none')) return true;
  // A canvas or background image may be transparent at this point. Respect
  // the page's own hit testing for picking, but never photograph through it.
  if (element instanceof HTMLCanvasElement || style.backgroundImage !== 'none') {
    if (forPicture) return true;
    document.body.removeAttribute('data-fp-probe');
    try { if (getComputedStyle(element).pointerEvents !== 'none') return true; }
    finally { document.body.setAttribute('data-fp-probe', ''); }
  }
  if ([...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim())) return true;
  if (!['::before', '::after'].some(pseudo => !['none', 'normal'].includes(getComputedStyle(element, pseudo).content))) return false;
  // Let the browser test the generated decoration on its own.
  element.setAttribute('data-fp-frame', '');
  try { return document.elementsFromPoint(x, y).includes(element); }
  finally { element.removeAttribute('data-fp-frame'); }
}

function exposedAt(element, layer, x, y, covers, forPicture = false) {
  // A heading's transparent resize handle reaches into the next column.
  const previous = element.tagName === 'TH' ? element.previousElementSibling : null;
  for (const at of document.elementsFromPoint(x, y)) {
    if (layer.contains(at) || (at === previous && x >= at.getBoundingClientRect().right)) continue;
    if (element.contains(at)) return true;
    if (paintsOver(at, x, y, forPicture)) {
      covers?.add(at);
      return false;
    }
  }
  return false;
}

// Layout alone cannot see a sticky header or floating panel. Probe the
// centre and edges for picking, then also check overlaps before capture.
function exposedRect(element, layer, pageBoxes) {
  const rect = visibleRect(element);
  if (!rect) return null;
  const { left, top, right, bottom, width, height } = rect;
  const x = left + width / 2, y = top + height / 2;
  const dx = Math.min(2, width / 2), dy = Math.min(2, height / 2);
  const points = [[x, y], [x, top + dy], [x, bottom - dy], [left + dx, y], [right - dx, y]];
  const covers = pageBoxes ? null : new Set();
  const hits = ([px, py]) => exposedAt(element, layer, px, py, covers, Boolean(pageBoxes));
  if (!pageBoxes) {
    if (points.some(hits)) return rect;
    // A sticky header and footer can leave just a strip between their edges.
    const xs = [left, right], ys = [top, bottom];
    for (const cover of covers) {
      const bounds = cover.getBoundingClientRect();
      xs.push(clamp(bounds.left, left, right), clamp(bounds.right, left, right));
      ys.push(clamp(bounds.top, top, bottom), clamp(bounds.bottom, top, bottom));
    }
    const midpoints = values => {
      const sorted = [...new Set(values)].sort((a, b) => a - b);
      return sorted.slice(1).map((edge, i) => (edge + sorted[i]) / 2);
    };
    const columns = midpoints(xs);
    return midpoints(ys).some(py => columns.some(px => exposedAt(element, layer, px, py))) ? rect : null;
  }
  if (!points.every(hits)) return null;
  for (const [other, bounds] of pageBoxes) {
    const l = Math.max(left, bounds.left), r = Math.min(right, bounds.right);
    const t = Math.max(top, bounds.top), b = Math.min(bottom, bounds.bottom);
    if (l >= r || t >= b || element.contains(other) || other.contains(element)) continue;
    // A fractional overlap can round into the next row in elementsFromPoint.
    const px = clamp((l + r) / 2, left + Math.min(1, dx), right - Math.min(1, dx));
    const py = clamp((t + b) / 2, top + Math.min(1, dy), bottom - Math.min(1, dy));
    if (!hits([px, py])) return null;
  }
  return rect;
}

// Find the nearest sibling controls when a click lands on a nested label.
// Keep the exact endpoints and avoid crossing unrelated parts of the page.
const ITEM = 'li, tr, th, td, button, input, select, textarea, orc-button, orc-icon-button, a, label, .settings-row, .run, ' +
  '[role="row"], [role="listitem"], [role="button"], [role="tab"], [role="cell"], [role="option"], [role="menuitem"]';
function rangeTo(from, to) {
  if (!from || from.contains(to) || to.contains(from)) return [to];
  let start = from, end = to;
  if (from.parentElement !== to.parentElement) {
    while (!start.parentElement.contains(to)) start = start.parentElement;
    while (end.parentElement !== start.parentElement) end = end.parentElement;
    if (!start.matches(ITEM) || !end.matches(ITEM)) return [to];
  }
  if (start.parentElement === document.body) return [to];
  const forward = start.compareDocumentPosition(end) & Node.DOCUMENT_POSITION_FOLLOWING;
  const next = forward ? 'nextElementSibling' : 'previousElementSibling';
  const range = [];
  const positioning = at => {
    const { position } = getComputedStyle(at);
    return position === 'fixed' || position === 'absolute' ? position : 'flow';
  };
  const layout = positioning(start);
  if (positioning(end) !== layout) return [to];
  for (let at = start[next]; at && at !== end; at = at[next]) {
    if (!(at instanceof HTMLElement) || positioning(at) !== layout) continue;
    if (start.tagName === end.tagName && at.tagName !== start.tagName && !at.matches(ITEM)) continue;
    range.push(at);
  }
  range.push(to);
  return range;
}

const pictureBridge = () => window.webkit?.messageHandlers?.orcPagePicture;

// Orc.app's picture of `rect` in this page, as a Blob, or null.
function takePicture(rect) {
  const id = Math.random().toString(36).slice(2);
  return new Promise(resolve => {
    const done = url => {
      clearTimeout(timer);
      window.removeEventListener('orc-page-picture', answer);
      resolve(url ? fetch(url).then(response => response.blob()).catch(() => null) : null);
    };
    const answer = ({ detail }) => { if (detail?.id === id) done(detail.dataUrl); };
    const timer = setTimeout(() => done(''), PICTURE_MS);
    window.addEventListener('orc-page-picture', answer);
    try {
      Promise.resolve(pictureBridge().postMessage({ id, ...rect })).catch(() => done(''));
    } catch { done(''); }
  });
}
// Hide only the overlay's paint. A range shares one layout measurement
// after the next paint, including small panels that overlap just a corner.
function photographer(layer, elementOf) {
  let pending = 0;
  let frame = null;
  const waiting = new Set();
  const measure = async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    frame = null;
    const parts = [...waiting];
    waiting.clear();
    if (!layer.isConnected) return new Map();
    return withPanels(() => {
      const boxes = [];
      for (const other of document.body.querySelectorAll('*')) {
        if (layer.contains(other)) continue;
        const bounds = other.getBoundingClientRect();
        if (bounds.width && bounds.height && bounds.bottom > 0 && bounds.right > 0 &&
            bounds.top < innerHeight && bounds.left < innerWidth) boxes.push([other, bounds]);
      }
      return new Map(parts.map(part => [part, exposedRect(elementOf(part), layer, boxes)]));
    });
  };
  return async part => {
    if (!pictureBridge()) return null;
    pending++;
    layer.dataset.away = '';
    try {
      waiting.add(part);
      const rects = await (frame ||= measure());
      if (!layer.isConnected) return null;
      const rect = rects.get(part);
      if (!rect) return null;
      const { x, y, width, height } = rect;
      return await takePicture({ x, y, width, height });
    } finally {
      if (!--pending) delete layer.dataset.away;
    }
  };
}

const CLICK_HINT = `${shortcutKeyLabel('Mod+Click')} to add or remove · ${shortcutKeyLabel('Shift+Click')} for a range`;
const LAYER_HTML = `
  <div class="fp-catch"></div>
  <div class="fp-marks" aria-hidden="true"></div>
  <div class="fp-bar">
    <span>Point at what’s off</span>
    <span class="fp-shortcuts" hidden></span>
    <orc-button data-note size="compact" variant="ghost" hidden>Hide note</orc-button>
    <orc-button data-write size="compact" variant="ghost" hidden>Just write</orc-button>
    <orc-button data-close size="compact" variant="ghost">Close</orc-button>
  </div>
  <div class="fp-box" hidden></div>`;

function mark() {
  const node = document.createElement('div');
  node.innerHTML = '<div class="fp-outline"></div><span class="fp-name"></span>';
  return node;
}

function drawMark(node, element, name) {
  const [outline, label] = node.children;
  const rect = visibleRect(element);
  node.hidden = !rect;
  if (!rect) return null;
  outline.style.borderRadius = outlineRadius(element);
  outline.style.left = `${rect.left - OUTLINE}px`;
  outline.style.top = `${rect.top - OUTLINE}px`;
  outline.style.width = `${rect.width + 2 * OUTLINE}px`;
  outline.style.height = `${rect.height + 2 * OUTLINE}px`;
  if (label.textContent !== name) label.textContent = name;
  label.hidden = !name;
  const top = labelTop(rect, label.offsetHeight);
  label.style.left = `${clamp(rect.left + 8, 4, Math.max(4, innerWidth - label.offsetWidth - 4))}px`;
  label.style.top = `${clamp(top, 4, innerHeight - label.offsetHeight - 4)}px`;
  return { left: rect.left, top: Math.min(rect.top, top), bottom: Math.max(rect.bottom, top + label.offsetHeight) };
}

// Both kinds of note can have a file limit. Leave the tags alone and keep
// the writer's picture choices as long as the associated picks survive.
function pictureChoices(signal) {
  const node = document.createElement('div');
  node.className = 'feedback-picture-choices';
  node.hidden = true;
  const omitted = new WeakSet();
  let urls = [];
  let revision = 0;
  const clear = () => {
    revision++;
    urls.forEach(url => URL.revokeObjectURL(url));
    urls = [];
    node.replaceChildren();
    node.hidden = true;
  };
  signal.addEventListener('abort', clear);
  const includes = picture => !omitted.has(picture);
  const show = pictures => {
    clear();
    node.hidden = !pictures.length;
    pictures.forEach((picture, index) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = includes(picture);
      input.setAttribute('aria-label', `Include picture ${index + 1}`);
      input.addEventListener('change', () => {
        if (input.checked) omitted.delete(picture); else omitted.add(picture);
      });
      const src = URL.createObjectURL(picture);
      urls.push(src);
      label.append(input, Object.assign(new Image(), { src, alt: '' }));
      node.append(label);
    });
  };
  const refresh = async targets => {
    // Until the first over-limit send there are no checkboxes to refresh.
    if (!revision) return;
    clear();
    const at = revision;
    const pictures = await Promise.all(targets.map(part => part.picture));
    if (at === revision) show(pictures.filter(Boolean));
  };
  return { node, includes, show, refresh };
}

// Goes back to the pointing that is on, or says false when none is. A press from
// the note itself leaves the caret there.
export function backToPointing() {
  // A window that closed under the layer took it off the screen.
  if (session?.stop && !isShown(session.layer)) session.stop();
  if (!session) return false;
  if (!session.layer.contains(document.activeElement)) session.layer.focus({ preventScroll: true });
  return true;
}

// Starts pointing. `note.mount(host, point)` draws the box for the first pick
// and returns its cleanup, and an optional `note.picked(target)` hears of every
// pick. An optional `note.write()` puts Just write in the bar, which stops
// pointing and calls it. Picking again keeps the box and what is typed in it, so
// read `point.target` when you send, or `point.targets` in pick order for a
// note with `multiple: true`. Each holds the part's `name`, `selector`
// and `rules`, the `route`, `theme`, `mode` and `window` it was seen in, and
// `picture`, a promise of a Blob or null.
export async function startPointing(note) {
  if (backToPointing()) return;
  const controller = new AbortController();
  const { signal } = controller;
  const layer = document.createElement('div');
  session = { layer, stop: null };
  await loadStyle('/feedback-point.css');
  styledNames = null;

  layer.id = 'feedback-point';
  layer.tabIndex = 0;
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-label', 'Give Orc feedback');
  layer.innerHTML = LAYER_HTML;
  const [catcher, marks, bar, box] = layer.children;
  const hint = bar.querySelector('span');
  const shortcuts = bar.querySelector('.fp-shortcuts');
  const noteButton = bar.querySelector('[data-note]');
  const previews = [];
  const picks = [];
  const cameFrom = document.activeElement;
  let hovered = null;
  let shift = false;
  let unmount = null;
  // The part the Up arrow started from, so Down goes back the same way.
  let deepest = null;

  // Chat and the sidebar redraw their rows, so a part outlives its element.
  const partOf = element => element && { element, selector: uniqueSelector(element) };
  const elementOf = part => {
    if (!part) return null;
    if (!isShown(part.element)) {
      let again = null;
      try { again = document.querySelector(part.selector); } catch {}
      if (!isShown(again)) return null;
      part.element = again;
    }
    return part.element;
  };
  const pictureOf = photographer(layer, elementOf);
  const placeBox = rects => {
    const rect = rects.at(-1);
    const highest = Math.ceil(bar.getBoundingClientRect().bottom) + GAP;
    box.style.maxHeight = `${Math.max(0, layer.clientHeight - highest - GAP)}px`;
    const { offsetWidth: width, offsetHeight: height } = box;
    const lowest = Math.max(highest, layer.clientHeight - height - GAP);
    // Start beside the latest pick, clearing the others whenever space allows.
    const positions = rects.reverse().flatMap(r => [r.bottom + GAP, r.top - height - GAP])
      .filter(y => y >= highest && y <= lowest);
    const y = positions.find(y => rects.every(r => y >= r.bottom || y + height <= r.top)) ?? positions[0];
    box.style.left = `${clamp(rect?.left ?? box.offsetLeft, GAP, Math.max(GAP, innerWidth - width - GAP))}px`;
    box.style.top = `${clamp(y ?? (rect ? lowest : box.offsetTop), highest, lowest)}px`;
  };
  const candidates = (element, extend) => {
    if (!extend) return [element];
    const selected = picks.map(elementOf);
    const range = rangeTo(selected.at(-1), element).filter(at => at === element || getComputedStyle(at).pointerEvents !== 'none');
    if (range.length === 1) return range;
    return withPanels(() => range.filter(at => at === element ||
      (!selected.some(part => at.contains(part)) && exposedRect(at, layer))));
  };
  const draw = () => {
    const under = elementOf(hovered);
    const rects = [];
    const selected = new Set();
    for (const pick of picks) {
      const element = elementOf(pick);
      selected.add(element);
      const rect = drawMark(pick.mark, element, pick.target.name);
      if (rect) rects.push(rect);
    }
    let count = 0;
    for (const element of under ? candidates(under, shift) : []) {
      if (selected.has(element)) continue;
      if (!previews[count]) {
        const node = mark();
        previews.push(node);
        marks.append(node);
      }
      const preview = previews[count++];
      preview.classList.toggle('fp-preview', picks.length > 0);
      drawMark(preview, element, element === under ? partName(under) : '');
    }
    while (previews.length > count) previews.pop().remove();
    if (!box.hidden) placeBox(rects);
  };
  const point = element => { hovered = partOf(element); deepest = null; draw(); };
  const elementAt = (x, y) => {
    for (const element of document.elementsFromPoint(x, y)) {
      if (layer.contains(element)) continue;
      const part = pickable(element);
      if (visibleRect(part)) return withPanels(() => exposedAt(part, layer, x, y)) ? part : null;
    }
    return null;
  };

  const stop = () => {
    if (signal.aborted) return;
    controller.abort();
    unmount?.();
    layer.remove();
    session = null;
    noteChanged();
    if (cameFrom?.isConnected && cameFrom !== document.body) cameFrom.focus({ preventScroll: true });
  };

  const selection = {
    get target() { return picks.at(-1)?.target; },
    get targets() { return picks.map(part => part.target); },
    pictureChoices: pictureChoices(signal),
    close: stop,
  };
  const showNote = show => {
    box.hidden = !show;
    noteButton.textContent = show ? 'Hide note' : 'Show note';
    draw();
    noteChanged();
    (show ? box.querySelector('textarea, input') : layer)?.focus({ preventScroll: true });
  };
  noteButton.addEventListener('click', () => showNote(box.hidden));

  const makePick = (element, intermediate) => {
    const part = partOf(element);
    part.intermediate = intermediate;
    part.mark = mark();
    marks.append(part.mark);
    part.target = {
      name: partName(element),
      selector: part.selector,
      rules: rulesFor(element).rules.filter(rule => rule.decls.length),
      route: location.hash,
      theme: paintedFunMode() || '',
      mode: document.documentElement.dataset.theme || themeMode,
      window: { width: innerWidth, height: innerHeight, scale: devicePixelRatio },
      picture: pictureOf(part).catch(() => null),
    };
    return part;
  };
  const toggleKey = event => event.metaKey || event.ctrlKey;
  // A range can include a whole row, even when a button fills that row.
  // An explicit pick on a nested part still takes priority.
  const enclosingRow = element => picks.findIndex(part => part.intermediate && elementOf(part)?.contains(element));
  const pick = (element, event) => {
    if (!isShown(element) || !visibleRect(element) || layer.contains(element) || box.querySelector('textarea')?.readOnly) return;
    if (event.type === 'keydown' && !withPanels(() => exposedRect(element, layer))) return;
    hovered = null;
    box.classList.remove('fp-through');
    const tapped = event.pointerType === 'touch' || event.pointerType === 'pen';
    const extend = note.multiple && event.shiftKey;
    const toggle = note.multiple && !extend && (tapped || toggleKey(event));
    const exact = note.multiple ? picks.findIndex(part => elementOf(part) === element) : -1;
    const existing = picks[exact];
    if (existing && !toggle) existing.intermediate = false;
    const index = toggle && !existing ? enclosingRow(element) : exact;
    const removed = toggle && picks[index];
    if (removed) {
      picks.splice(index, 1);
      removed.mark.remove();
    } else if (!extend && !toggle) {
      // Narrowing a selection keeps the existing picture and its opt-out.
      for (const part of picks.splice(0)) if (part !== existing) part.mark.remove();
      picks.push(existing || makePick(element, false));
    } else {
      const range = candidates(element, extend);
      // A click inside an intermediate row refines it to the exact endpoint.
      if (extend && !existing) {
        const row = enclosingRow(element);
        if (row !== -1) picks.splice(row, 1)[0].mark.remove();
      }
      const selected = new Map(picks.map(part => [elementOf(part), part]));
      for (const next of range) {
        const part = selected.get(next);
        if (!part) picks.push(makePick(next, next !== element));
        else if (next === element) {
          // An already selected endpoint becomes the new anchor, with its original picture.
          picks.splice(picks.indexOf(part), 1);
          picks.push(part);
        }
      }
    }
    if (note.multiple) {
      noteButton.hidden = !tapped || !picks.length;
      shortcuts.hidden = !picks.length;
      shortcuts.textContent = tapped ? 'Tap to add or remove' : CLICK_HINT;
      hint.textContent = picks.length ? `${picks.length} selected` : 'Point at what’s off';
      announce(`${removed ? removed.target.name + ' removed' : selection.target.name + ' selected'}. ${picks.length} selected.`);
    }
    selection.pictureChoices.refresh(selection.targets);
    if (picks.length) {
      box.hidden = false;
      unmount ||= note.mount(box, selection) || (() => {});
      note.picked?.(selection.target, selection.targets);
    }
    showNote(Boolean(picks.length));
  };

  const available = at => at && !layer.contains(at) && getComputedStyle(at).pointerEvents !== 'none' &&
    withPanels(() => exposedRect(at, layer));
  const beside = (element, side) => {
    let at = element[side];
    while (at && !available(at)) at = at[side];
    return at;
  };
  // Up goes to what holds a part, Down back in, Left and Right to its neighbours.
  const step = key => {
    const from = elementOf(hovered) || elementOf(picks.at(-1));
    if (!from) { point(elementAt(innerWidth / 2, innerHeight / 2)); return; }
    const steps = {
      ArrowUp: () => from.parentElement,
      ArrowDown: () => {
        const children = [...from.children].filter(available);
        return children.find(child => deepest && child.contains(deepest)) || children[0];
      },
      ArrowLeft: () => beside(from, 'previousElementSibling'),
      ArrowRight: () => beside(from, 'nextElementSibling'),
    };
    const to = pickable(steps[key]?.());
    if (!available(to)) return;
    const start = key === 'ArrowUp' ? deepest || from : key === 'ArrowDown' ? deepest : null;
    point(to);
    deepest = start;
    announce(partName(to));
  };

  const move = event => {
    const element = elementAt(event.clientX, event.clientY);
    const extend = note.multiple && event.shiftKey;
    if (element === elementOf(hovered) && shift === extend) return;
    shift = extend;
    point(element);
  };
  catcher.addEventListener('pointermove', move);
  // Reach a neighbour covered by the draft without unmounting it or
  // interrupting Shift+Enter and other shortcuts while typing.
  const throughOverlay = event => note.multiple && (event.shiftKey || toggleKey(event));
  const overHint = target => bar.contains(target) && !target.closest('orc-button');
  bar.addEventListener('pointermove', event => {
    if (overHint(event.target) && throughOverlay(event)) move(event);
    else if (hovered) point(null);
  });
  bar.addEventListener('pointerleave', () => point(null));
  box.addEventListener('pointermove', event => {
    if (event.buttons || !throughOverlay(event)) return;
    box.classList.add('fp-through');
    move(event);
  });
  // Own a selection press until its click, even if the modifier is released
  // over Build first. A tablet's synthesized click can lose the pointer type.
  let press = null;
  const cancelPress = () => { press = null; };
  layer.addEventListener('pointercancel', cancelPress, true);
  window.addEventListener('blur', cancelPress, { signal });
  layer.addEventListener('pointerdown', event => {
    press = null;
    if (event.button !== 0) return;
    // Use the press itself. A shortcut can end without a modifier keyup.
    if (event.target !== catcher && !(throughOverlay(event) && (box.contains(event.target) || overHint(event.target)))) return;
    press = event;
    event.preventDefault();
    event.stopPropagation();
  }, true);
  layer.addEventListener('click', event => {
    const start = press;
    press = null;
    if (event.target !== catcher && !(event.detail && start && throughOverlay(start))) return;
    if (start && !throughOverlay(start) && document.elementFromPoint(event.clientX, event.clientY) !== catcher) return;
    event.preventDefault();
    event.stopPropagation();
    pick(elementAt(event.clientX, event.clientY), start || event);
  }, true);
  const modifiers = event => {
    if (!note.multiple) return;
    if (!throughOverlay(event)) box.classList.remove('fp-through');
    const extend = Boolean(event.shiftKey);
    if (shift === extend) return;
    shift = extend;
    draw();
  };
  window.addEventListener('keydown', modifiers, { capture: true, signal });
  window.addEventListener('keyup', modifiers, { capture: true, signal });
  window.addEventListener('blur', modifiers, { signal });
  catcher.addEventListener('pointerleave', () => point(null));
  // The page keeps what it had open, since its own listeners never hear a press.
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu']) {
    catcher.addEventListener(type, event => { event.preventDefault(); event.stopPropagation(); });
  }
  catcher.addEventListener('wheel', event => {
    const unit = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? innerHeight : 1;
    for (let at = elementAt(event.clientX, event.clientY); at; at = at.parentElement) {
      const style = getComputedStyle(at);
      const down = event.deltaY && at.scrollHeight > at.clientHeight && /auto|scroll/.test(style.overflowY);
      const across = event.deltaX && at.scrollWidth > at.clientWidth && /auto|scroll/.test(style.overflowX);
      if (!down && !across) continue;
      at.scrollBy({ left: event.deltaX * unit, top: event.deltaY * unit, behavior: 'instant' });
      point(elementAt(event.clientX, event.clientY));
      return;
    }
  }, { passive: true });
  bar.querySelector('[data-close]').addEventListener('click', stop);
  const write = bar.querySelector('[data-write]');
  write.hidden = !note.write;
  write.addEventListener('click', () => { stop(); note.write(); });

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      // An open menu in the box, or a window over the layer, takes the first press.
      const from = event.composedPath()[0];
      const over = from instanceof Element && from.closest('dialog');
      if ([...box.querySelectorAll('orc-model-picker')].some(picker => picker.details?.open) || box.querySelector(OPEN_MENU) || (over && !over.contains(layer))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      stop();
      return;
    }
    if (event.target !== layer || !(event.key.startsWith('Arrow') || event.key === 'Enter')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === 'Enter') pick(elementOf(hovered), event); else step(event.key);
  }, { capture: true, signal });
  window.addEventListener('hashchange', stop, { signal });
  window.addEventListener('scroll', draw, { capture: true, passive: true, signal });
  window.addEventListener('resize', draw, { signal });
  // The page moves and redraws under the layer without telling it.
  const poll = setInterval(() => { if (isShown(layer)) draw(); else stop(); }, POLL_MS);
  const grown = new ResizeObserver(draw);
  grown.observe(box);
  signal.addEventListener('abort', () => { clearInterval(poll); grown.disconnect(); });

  // A modal makes even a top-layer popover outside it inert. Its backdrop
  // covers the viewport, so a hit finds the front dialog in opening order.
  // For orc-dialog the browser reports the host of the shadow dialog.
  const native = CSS.supports('selector(:modal)') ? 'dialog:modal' : 'dialog[open]';
  const modal = document.elementFromPoint(0, 0)?.closest(`${native}, orc-dialog[open]`);
  (modal || document.body).append(layer);
  modal?.addEventListener('close', stop, { signal });
  session.stop = stop;
  if (layer.showPopover) {
    layer.popover = 'manual';
    layer.showPopover();
  }
  // Reclaim focus from Command-K, but not from a note picked before this frame.
  requestAnimationFrame(() => { if (!signal.aborted) backToPointing(); });
  announce('Point at what’s off. Arrow keys move between parts, Enter picks one, Escape leaves.');
}
