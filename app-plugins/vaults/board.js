// A project's board: pieces the user moves, sizes and writes on, wherever they
// like. The board scrolls like any page, so a trackpad, a wheel, a finger and a
// page inside it all move it the way they do everywhere else.
import { announce, toast } from '/js/core.js';
import { reducedMotion } from '/js/motion.js';
import { icon } from './parts.js';
import { COLOURS, KINDS, pieceEditor, pieceHtml, pieceName, saysSomething, WRITTEN } from './pieces.js';

const VIEWS_KEY = 'orc.projects.boards';
const GRID = 8;
const LEAST = { w: 160, h: 80 };
const SIZES = { note: [320, 160], list: [340, 260], table: [380, 240] };
const PICTURE_MOST = 560;
// Room past the last piece: to grow into on the right, and under the chat.
const PAST = { right: 400, bottom: 360 };
const MARGIN = 40;
const ZOOM = { least: .25, most: 2, steps: [.25, .5, .75, 1, 1.25, 1.5, 2] };
// How far a press travels before it is a drag, and how near an edge scrolls.
const SLACK = 4, EDGE = 44, EDGE_SPEED = 16;
const SAVE_KEYS_MS = 500, KEEP_VIEW_MS = 300;
const CONTROLS = 'a, button, input, textarea, label';
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const snap = value => Math.round(value / GRID) * GRID;
const clamp = (value, least, most) => Math.min(most, Math.max(least, value));
const placeOf = ({ x, y, w, h }) => ({ x, y, w, h });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const toolButton = (tool, mark, label) => `<button type="button" data-tool="${tool}" aria-label="${label}" title="${label}">${icon(mark)}</button>`;

function readViews() {
  try { return JSON.parse(localStorage.getItem(VIEWS_KEY)) || {}; } catch { return {}; }
}
const asDataUrl = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(new Error('Orc could not read that file.'));
  reader.readAsDataURL(file);
});
const measure = src => new Promise((resolve, reject) => {
  const picture = new Image();
  picture.onload = () => resolve([picture.naturalWidth || 420, picture.naturalHeight || 300]);
  picture.onerror = () => reject(new Error('That file is not a picture Orc can show.'));
  picture.src = src;
});

/**
 * Builds the board in `host`. `change(body)` posts one change and resolves to
 * whether Orc took it, `keepPicture(dataUrl)` stores a picture and names it,
 * `ask(piece)` starts a request about a page, and `pages` shows the pages.
 */
export function openBoard({ host, signal, pages, change, keepPicture, ask }) {
  host.innerHTML = `<div class="bd-scroll"><div class="bd-space"><div class="bd-world"></div></div></div>
    <p class="bd-hint" hidden>Ask the chat to add something, or double-click to write a note.</p>
    <div class="bd-tools" role="toolbar" hidden></div>
    <div class="bd-zoom" role="group" aria-label="Zoom">
      <button type="button" data-zoom="out" aria-label="Zoom out" title="Zoom out">${icon('minus')}</button>
      <button type="button" class="bd-percent" data-zoom="reset" title="Back to 100%"></button>
      <button type="button" data-zoom="in" aria-label="Zoom in" title="Zoom in">${icon('plus')}</button>
      <button type="button" data-zoom="fit" aria-label="Fit the board" title="Fit the board">${icon('fit')}</button></div>`;
  const [scroller, hint, tools, zoomBar] = host.children;
  const space = scroller.firstElementChild, world = space.firstElementChild, percent = zoomBar.querySelector('.bd-percent');

  const nodes = new Map(); // piece id -> { node, body, drawn }
  // `draft` is a piece being written for the first time, which Orc has not been
  // told of. `press` is the drag in hand and `keyed` a move made with the arrows.
  let data = null, draft = null, zoom = 1, origin = { x: 0, y: 0 };
  let selected = '', editing = null, press = null, keyed = null, steps = [];
  let savingKeys = 0, keepingView = 0, toolsDrawn = '';

  const unsaved = []; // what Orc could not take, until it is open to be written again: { slug, piece, written }
  let drafts = 0;
  const isDraft = id => id.startsWith('draft-');
  const all = () => [...(data?.pieces || []), ...(draft ? [draft] : [])];
  const find = id => all().find(piece => piece.id === id);

  // ---- Where things are ----

  function bounds() {
    const pieces = all();
    if (!pieces.length) return { x: 0, y: 0, w: 0, h: 0 };
    const x = Math.min(...pieces.map(piece => piece.x)), y = Math.min(...pieces.map(piece => piece.y));
    return { x, y, w: Math.max(...pieces.map(piece => piece.x + piece.w)) - x, h: Math.max(...pieces.map(piece => piece.y + piece.h)) - y };
  }
  function place(piece) {
    const node = nodes.get(piece.id)?.node;
    if (node) Object.assign(node.style, { left: `${piece.x - origin.x}px`, top: `${piece.y - origin.y}px`, width: `${piece.w}px`, height: `${piece.h}px` });
  }
  // The scroller starts at zero, so the board is laid out from its own top left
  // corner. When that corner moves, the view moves with it and nothing jumps.
  function layout() {
    const box = bounds(), before = origin;
    origin = { x: Math.min(0, box.x - MARGIN), y: Math.min(0, box.y - MARGIN) };
    world.style.transform = `scale(${zoom})`;
    space.style.width = `${(box.x + box.w - origin.x + PAST.right) * zoom}px`;
    space.style.height = `${(box.y + box.h - origin.y + PAST.bottom) * zoom}px`;
    space.style.backgroundSize = `${20 * zoom}px ${20 * zoom}px`;
    space.style.backgroundPosition = `${-origin.x * zoom}px ${-origin.y * zoom}px`;
    all().forEach(place);
    if (before.x !== origin.x) scroller.scrollLeft += (before.x - origin.x) * zoom;
    if (before.y !== origin.y) scroller.scrollTop += (before.y - origin.y) * zoom;
    percent.textContent = `${Math.round(zoom * 100)}%`;
    placeTools();
  }
  /** The place on the board under a point of the window. */
  function at(clientX, clientY) {
    const box = scroller.getBoundingClientRect();
    return { x: (clientX - box.left + scroller.scrollLeft) / zoom + origin.x, y: (clientY - box.top + scroller.scrollTop) / zoom + origin.y };
  }
  /** The part of the board on screen. */
  function view() {
    return { x: scroller.scrollLeft / zoom + origin.x, y: scroller.scrollTop / zoom + origin.y, w: scroller.clientWidth / zoom, h: scroller.clientHeight / zoom };
  }
  function lookAt(x, y, smooth) {
    scroller.scrollTo({ left: (x - origin.x) * zoom, top: (y - origin.y) * zoom, behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
  }
  function zoomTo(next, clientX, clientY) {
    const box = scroller.getBoundingClientRect();
    const [px, py] = [clientX ?? box.left + box.width / 2, clientY ?? box.top + box.height / 2];
    const under = at(px, py);
    zoom = clamp(next, ZOOM.least, ZOOM.most);
    if (Math.abs(zoom - 1) < .02) zoom = 1;
    layout();
    lookAt(under.x - (px - box.left) / zoom, under.y - (py - box.top) / zoom);
    keepView();
  }
  function show(box, most) {
    if (!box.w) return;
    zoom = clamp(Math.min((scroller.clientWidth - 48) / box.w, (scroller.clientHeight - 48) / box.h), ZOOM.least, most);
    layout();
    lookAt(box.x - (scroller.clientWidth / zoom - box.w) / 2, box.y - 24 / zoom);
  }
  // A free place for a new piece where the user is looking, or the middle of it.
  function freeSpot(w, h) {
    const room = view(), pieces = all();
    for (let y = snap(room.y + 32); y + h < room.y + room.h; y += 32) {
      for (let x = snap(room.x + 40); x + w < room.x + room.w; x += 32) {
        if (!pieces.some(piece => hit({ x: x - 16, y: y - 16, w: w + 32, h: h + 32 }, piece))) return { x, y };
      }
    }
    return { x: snap(room.x + Math.max(16, (room.w - w) / 2)), y: snap(room.y + Math.max(16, (room.h - h) / 3)) };
  }
  function keepView() {
    clearTimeout(keepingView);
    const slug = data?.project.slug;
    keepingView = setTimeout(() => {
      if (!slug || slug !== data?.project.slug || !scroller.clientWidth) return;
      const { x, y } = view();
      try { localStorage.setItem(VIEWS_KEY, JSON.stringify({ ...readViews(), [slug]: [Math.round(x), Math.round(y), zoom] })); } catch {}
    }, KEEP_VIEW_MS);
  }

  // ---- Drawing ----

  function entryFor(piece) {
    const known = nodes.get(piece.id);
    if (known) return known;
    const node = document.createElement('section');
    node.className = `bd-piece is-${piece.type}`;
    node.dataset.piece = piece.id;
    node.tabIndex = 0;
    node.innerHTML = `<div class="pc-body"></div>${piece.type === 'page' ? '<div class="pc-page"></div>' : ''}<span class="bd-size" aria-hidden="true"></span>`;
    const entry = { node, body: node.firstElementChild, drawn: null };
    nodes.set(piece.id, entry);
    world.append(node);
    return entry;
  }
  function drawPiece(piece) {
    const entry = entryFor(piece), { node, body } = entry;
    node.setAttribute('aria-label', pieceName(piece));
    if (piece.type === 'note') node.dataset.colour = piece.colour || 'yellow';
    const html = editing?.id === piece.id ? entry.drawn : pieceHtml(piece, data);
    if (entry.drawn !== html) {
      entry.drawn = html;
      const { scrollTop } = body, ticked = body.contains(document.activeElement) && document.activeElement.dataset.tick;
      body.innerHTML = html;
      body.scrollTop = scrollTop;
      if (ticked) body.querySelector(`[data-tick="${CSS.escape(ticked)}"]`)?.focus({ preventScroll: true });
    }
    if (piece.type === 'page') {
      pages.show(piece, node.querySelector('.pc-page'), data.pages[piece.id]);
      node.classList.toggle('is-building', pages.building(piece.id));
    }
  }
  const stack = () => all().forEach((piece, index) => { nodes.get(piece.id).node.style.zIndex = index + 1; });

  /** Draws the board as Orc has it, around whatever the user is in the middle of. */
  function draw(next) {
    const first = data?.project.slug !== next.project.slug;
    if (first) clear();
    const before = new Set(data?.pieces.map(piece => piece.id));
    const mine = keyed ? { id: keyed.id } : press?.moved && press.id ? { id: press.id } : null;
    if (mine) mine.place = placeOf(find(mine.id));
    data = next;
    if (draft && editing?.id !== draft.id) draft = null;
    if (mine && find(mine.id)) Object.assign(find(mine.id), mine.place);
    for (const [id, { node }] of nodes) {
      if (find(id)) continue;
      node.remove();
      nodes.delete(id);
      pages.drop(id);
      if (editing?.id === id) editing = null;
      if (keyed?.id === id) keyed = null;
      if (press?.id === id) letGo(false);
      if (selected === id) selected = '';
    }
    all().forEach(drawPiece);
    stack();
    hint.hidden = all().length > 0;
    if (first) {
      const [x, y, kept] = readViews()[data.project.slug] || [0, 0, 1];
      zoom = clamp(Number(kept) || 1, ZOOM.least, ZOOM.most);
      layout();
      lookAt(x, y);
      queueMicrotask(reopen);
      return;
    }
    layout();
    drawTools();
    const added = data.pieces.filter(piece => !before.has(piece.id));
    if (!added.length || editing || press) return;
    for (const piece of added) nodes.get(piece.id).node.classList.add('is-new');
    if (!added.some(piece => hit(piece, view()))) lookAt(added[0].x - MARGIN, added[0].y - MARGIN, true);
  }

  // ---- The piece in hand ----

  function select(id) {
    if (selected === id) return;
    nodes.get(selected)?.node.classList.remove('is-selected');
    selected = id;
    nodes.get(id)?.node.classList.add('is-selected');
    drawTools();
  }
  function drawTools() {
    const piece = find(selected);
    tools.hidden = !piece || Boolean(press?.moved);
    if (!piece) return;
    const colours = piece.type === 'note' ? `<span class="bd-colours" role="group" aria-label="Colour">${COLOURS.map(colour =>
      `<button type="button" data-colour="${colour}" title="${colour}" aria-label="${colour}" aria-pressed="${(piece.colour || 'yellow') === colour}"></button>`).join('')}</span>` : '';
    const page = piece.type === 'page' ? toolButton('ask', 'chat', 'Ask for a change') + (pages.canUndo(piece) ? toolButton('undo-page', 'undo', 'Undo this page’s last change') : '') : '';
    const html = `${colours}${editing?.id === piece.id ? toolButton('done', 'check', 'Done') : toolButton('edit', 'edit', WRITTEN.includes(piece.type) ? 'Edit' : 'Rename')}${page}
      ${toolButton('zoom', 'fit', 'Zoom to it')}${all().at(-1) === piece ? '' : toolButton('front', 'front', 'Bring to the front')}${toolButton('remove', 'trash', 'Remove from the board')}`;
    if (toolsDrawn !== html) {
      const { tool, colour } = tools.contains(document.activeElement) ? document.activeElement.dataset : {};
      toolsDrawn = html;
      tools.innerHTML = html;
      if (tool || colour) (tools.querySelector(tool ? `[data-tool="${tool}"]` : `[data-colour="${colour}"]`) || tools.querySelector('button')).focus({ preventScroll: true });
    }
    tools.setAttribute('aria-label', pieceName(piece));
    placeTools();
  }
  // Above the piece, or under its top edge when that is where the window ends.
  function placeTools() {
    const node = nodes.get(selected)?.node;
    if (!node || tools.hidden) return;
    const box = node.getBoundingClientRect(), room = host.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = tools;
    tools.classList.toggle('is-away', box.bottom < room.top || box.top > room.bottom || box.right < room.left || box.left > room.right);
    const above = box.top - room.top - h - 10;
    const x = clamp(box.right - room.left - w, 8, Math.max(8, room.width - w - 8));
    const y = clamp(above >= 8 ? above : box.top - room.top + 8, 8, Math.max(8, room.height - h - 8));
    tools.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // ---- Changing pieces ----

  // A change to what a piece says is one step in Orc's own Undo. A move is not,
  // so the board remembers those itself, in with the others.
  function post(body, step = {}) {
    if (body.op !== 'raise') steps.push(step);
    return change(body).then(done => {
      if (!done) steps = steps.filter(each => each !== step);
      return done;
    });
  }
  // For what ends after a wait, when another project may be on screen.
  const postTo = (slug, body) => (data?.project.slug === slug ? post(body) : change(body, slug));
  function movePiece(piece, to, from) {
    const fields = Object.fromEntries(Object.entries(to).filter(([side, value]) => value !== from[side]));
    if (!Object.keys(fields).length) return;
    Object.assign(piece, to);
    post({ op: 'change', id: piece.id, fields }, { id: piece.id, place: from });
    if (data.pieces.slice(data.pieces.indexOf(piece) + 1).some(other => hit(piece, other))) raise(piece);
  }
  function raise(piece) {
    data.pieces = [...data.pieces.filter(each => each !== piece), piece];
    stack();
    post({ op: 'raise', id: piece.id });
    drawTools();
  }
  function undo() {
    if (!steps.length && !data?.canUndo) return;
    const step = steps.pop(), piece = step?.id && find(step.id);
    if (step?.id && !piece) undo();
    else if (piece) {
      Object.assign(piece, step.place);
      layout();
      change({ op: 'change', id: step.id, fields: step.place });
      announce('Put back where it was.');
    } else change({ op: 'undo' }).then(done => { if (done) announce('Undone.'); });
  }
  async function remove(piece) {
    if (editing?.id === piece.id) finish({ keep: false });
    if (isDraft(piece.id)) return;
    const { slug } = data.project;
    draw({ ...data, pieces: data.pieces.filter(each => each !== piece) });
    if (!await post({ op: 'remove', id: piece.id })) return;
    toast(`Removed ${piece.title ? `“${piece.title}”` : `the ${KINDS[piece.type].toLowerCase()}`}`, { tone: 'success', actions: [{ label: 'Undo', onClick: () => { if (data?.project.slug !== slug || !find(piece.id)) postTo(slug, { op: 'restore', id: piece.id }); } }] });
  }

  function edit(id, written = null) {
    const piece = find(id);
    if (!piece || editing?.id === id) return;
    finish();
    select(id);
    const { node, body } = nodes.get(id), editor = pieceEditor({ ...piece, ...written });
    editing = { id, editor };
    node.classList.add('is-editing');
    body.replaceChildren(editor.node);
    editor.node.addEventListener('submit', event => event.preventDefault());
    editor.focus();
    drawTools();
  }
  async function finish({ keep = true, focus = false } = {}) {
    if (!editing) return;
    const { id, editor } = editing, { slug } = data.project, piece = find(id), entry = nodes.get(id), written = editor.read();
    editing = null;
    entry.node.classList.remove('is-editing');
    entry.drawn = null;
    let body;
    if (isDraft(id)) {
      if (!keep || !saysSomething(written)) {
        draw(data);
        queueMicrotask(reopen);
        return;
      }
      const { type, x, y, w, h, colour } = piece;
      body = { op: 'add', type, fields: { x, y, w, h, ...(colour && { colour }), ...written } };
    } else {
      const fields = Object.fromEntries(Object.entries(written).filter(([name, value]) => !same(value, piece[name] ?? (typeof value === 'string' ? '' : []))));
      if (keep && Object.keys(fields).length) body = { op: 'change', id, fields };
    }
    const saved = Object.fromEntries(Object.keys(written).map(name => [name, piece[name]]));
    if (body) Object.assign(piece, written);
    drawPiece(piece);
    drawTools();
    if (focus) entry.node.focus({ preventScroll: true });
    if (body && !await post(body)) {
      Object.assign(piece, saved);
      unsaved.push({ slug, piece, written });
    }
    queueMicrotask(reopen);
  }
  // What Orc could not take is put back in the user's hands, once they are free.
  function reopen() {
    if (editing || !data) return;
    const at = unsaved.findIndex(each => each.slug === data.project.slug);
    if (at < 0) return;
    const [{ piece, written }] = unsaved.splice(at, 1);
    if (isDraft(piece.id)) showDraft(piece);
    if (find(piece.id)) edit(piece.id, written);
    else reopen();
  }
  function showDraft(piece) {
    draft = piece;
    drawPiece(draft);
    stack();
    hint.hidden = true;
    layout();
  }

  /** Puts a new piece of `type` where the user is looking, open to be written. */
  function add(type, spot = null) {
    if (!data) return;
    finish();
    const [w, h] = SIZES[type];
    showDraft({ id: `draft-${++drafts}`, type, w, h, ...(spot || freeSpot(w, h)) });
    edit(draft.id);
  }
  async function addPictures(files, spot = null) {
    if (!data) return;
    const { slug } = data.project;
    for (const file of [...files].filter(each => each.type.startsWith('image/'))) {
      try {
        const src = await asDataUrl(file), [width, height] = await measure(src);
        const scale = Math.min(1, PICTURE_MOST / width, PICTURE_MOST / height);
        const size = { w: Math.max(LEAST.w, snap(width * scale)), h: Math.max(LEAST.h, snap(height * scale)) };
        const picture = await keepPicture(slug, src);
        const at = spot || (data?.project.slug === slug ? freeSpot(size.w, size.h) : {});
        await postTo(slug, { op: 'add', type: 'picture', fields: { picture, ...size, ...at } });
      } catch (error) { toast(error.message, { tone: 'error' }); }
    }
  }

  // ---- Dragging ----

  function follow() {
    const dx = press.at[0] - press.from[0], dy = press.at[1] - press.from[1];
    if (press.kind === 'pan') {
      scroller.scrollLeft = press.scroll[0] - dx;
      scroller.scrollTop = press.scroll[1] - dy;
      return;
    }
    const piece = find(press.id), was = press.place;
    const x = (dx + scroller.scrollLeft - press.scroll[0]) / zoom, y = (dy + scroller.scrollTop - press.scroll[1]) / zoom;
    Object.assign(piece, press.kind === 'size' ? { w: Math.max(LEAST.w, snap(was.x + was.w + x) - was.x), h: Math.max(LEAST.h, snap(was.y + was.h + y) - was.y) }
      : { x: snap(was.x + x), y: snap(was.y + y) });
    place(piece);
  }
  // Held near an edge, the board comes along.
  function creep() {
    if (!press?.moved || press.kind === 'pan') return;
    const box = scroller.getBoundingClientRect(), [x, y] = press.at;
    const pull = (from, to, point) => clamp((point < from + EDGE ? point - from - EDGE : point > to - EDGE ? point - to + EDGE : 0) / EDGE, -1, 1) * EDGE_SPEED;
    const dx = pull(box.left, box.right, x), dy = pull(box.top, box.bottom, y);
    if (dx || dy) {
      scroller.scrollLeft += dx;
      scroller.scrollTop += dy;
      follow();
    }
    requestAnimationFrame(creep);
  }
  function letGo(keep) {
    if (!press) return;
    const { moved, kind, id, place: was } = press;
    press = null;
    host.classList.remove('is-moving', 'is-panning');
    if (!moved || kind === 'pan') return;
    // The click a drag ends with is not a press of what was under it.
    const quiet = event => { event.preventDefault(); event.stopPropagation(); };
    window.addEventListener('click', quiet, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', quiet, true));
    const piece = find(id);
    if (!piece) return;
    nodes.get(id).node.classList.remove('is-lifted');
    const to = placeOf(piece);
    Object.assign(piece, keep && isDraft(id) ? to : was);
    if (keep && !isDraft(id)) movePiece(piece, to, was);
    layout();
    drawTools();
  }
  scroller.addEventListener('pointerdown', event => {
    if (press || event.button > 1) return;
    const node = event.button ? null : event.target.closest('.bd-piece'), id = node?.dataset.piece || '';
    const from = [event.clientX, event.clientY];
    const start = kind => { press = { kind, id, moved: false, from, at: from, scroll: [scroller.scrollLeft, scroller.scrollTop], place: id && placeOf(find(id)) }; };
    if (!node) {
      if (event.target === scroller) return; // its scrollbars
      finish();
      select('');
      if (event.pointerType === 'mouse') start('pan');
      return;
    }
    if (editing && editing.id !== id) finish();
    const was = selected;
    select(id);
    if (event.target.closest('.bd-size')) start('size');
    // A finger scrolls the board until the piece under it is the one picked.
    else if (editing?.id !== id && !event.target.matches('input') && (event.pointerType !== 'touch' || was === id)) start('move');
  });
  window.addEventListener('pointermove', event => {
    if (!press) return;
    press.at = [event.clientX, event.clientY];
    if (!press.moved) {
      if (Math.hypot(press.at[0] - press.from[0], press.at[1] - press.from[1]) < SLACK) return;
      press.moved = true;
      host.classList.add(press.kind === 'pan' ? 'is-panning' : 'is-moving');
      nodes.get(press.id)?.node.classList.add('is-lifted');
      drawTools();
      requestAnimationFrame(creep);
    }
    follow();
  }, { signal });
  window.addEventListener('pointerup', () => letGo(true), { signal });
  window.addEventListener('pointercancel', () => letGo(false), { signal });

  // ---- Pressing ----

  function useTool(tool, piece) {
    if (tool === 'edit') edit(piece.id);
    else if (tool === 'done') finish({ focus: true });
    else if (tool === 'ask') ask(piece);
    else if (tool === 'undo-page') pages.undo(piece);
    else if (tool === 'zoom') show(piece, 1.5);
    else if (tool === 'front') raise(piece);
    else if (tool === 'remove') remove(piece);
  }
  function paint(piece, colour) {
    if ((piece.colour || 'yellow') === colour) return;
    piece.colour = colour;
    drawPiece(piece);
    drawTools();
    if (!isDraft(piece.id)) post({ op: 'change', id: piece.id, fields: { colour } });
  }
  function step(way) {
    if (way === 'reset') zoomTo(1);
    else if (way === 'fit') show(bounds(), 1);
    else zoomTo(way === 'in' ? ZOOM.steps.find(each => each > zoom + .01) || ZOOM.most : [...ZOOM.steps].reverse().find(each => each < zoom - .01) || ZOOM.least);
  }
  host.addEventListener('click', event => {
    const { zoom: way, tool, colour } = event.target.closest('[data-zoom], [data-tool], [data-colour]')?.dataset || {};
    if (way) step(way);
    else if (find(selected) && tool) useTool(tool, find(selected));
    else if (find(selected) && colour && tools.contains(event.target)) paint(find(selected), colour);
  });
  scroller.addEventListener('dblclick', event => {
    const node = event.target.closest('.bd-piece');
    if (node && !event.target.closest(CONTROLS)) edit(node.dataset.piece);
    else if (!node && event.target !== scroller) {
      const { x, y } = at(event.clientX, event.clientY);
      add('note', { x: snap(x - 16), y: snap(y - 16) });
    }
  });
  scroller.addEventListener('change', event => {
    const { tick } = event.target.dataset, piece = find(event.target.closest('.bd-piece')?.dataset.piece);
    if (!tick || !piece || editing?.id === piece.id) return;
    piece.items = piece.items.map(item => (item.id === tick ? { ...item, done: event.target.checked } : item));
    post({ op: 'tick', id: piece.id, item: tick, done: event.target.checked });
  });
  document.addEventListener('focusin', event => {
    const id = world.contains(event.target) ? event.target.closest('.bd-piece').dataset.piece : '';
    if (editing && editing.id !== id && !tools.contains(event.target)) finish();
    if (id) select(id);
  }, { signal });
  scroller.addEventListener('scroll', () => {
    placeTools();
    keepView();
  }, { passive: true });

  // ---- Zooming ----

  host.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoomTo(zoom * Math.exp(-clamp(event.deltaY, -50, 50) * .01), event.clientX, event.clientY);
  }, { passive: false });
  // A trackpad's pinch in Orc.app and Safari.
  let pinched = 1;
  host.addEventListener('gesturestart', event => {
    event.preventDefault();
    pinched = zoom;
  });
  host.addEventListener('gesturechange', event => {
    event.preventDefault();
    zoomTo(pinched * event.scale, event.clientX, event.clientY);
  });

  // ---- Keys ----

  function saveKeys() {
    clearTimeout(savingKeys);
    const piece = keyed && find(keyed.id), from = keyed?.from;
    keyed = null;
    if (!piece) return;
    const to = placeOf(piece);
    Object.assign(piece, from);
    movePiece(piece, to, from);
    layout();
  }
  function nudge(piece, [dx, dy], sizing) {
    if (keyed?.id !== piece.id) {
      saveKeys();
      keyed = { id: piece.id, from: placeOf(piece) };
    }
    Object.assign(piece, sizing ? { w: Math.max(LEAST.w, piece.w + dx * GRID), h: Math.max(LEAST.h, piece.h + dy * GRID) }
      : { x: piece.x + dx * GRID, y: piece.y + dy * GRID });
    layout();
    nodes.get(piece.id).node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    clearTimeout(savingKeys);
    savingKeys = setTimeout(saveKeys, SAVE_KEYS_MS);
  }
  // Returns whether the board used the key, which then goes no further.
  function useKey(event) {
    const { key } = event, command = event.metaKey || event.ctrlKey;
    if (editing) {
      if (key !== 'Escape' && !(key === 'Enter' && command)) return false;
      finish({ focus: true });
      return true;
    }
    if (press?.moved && key === 'Escape') {
      letGo(false);
      return true;
    }
    if (command && !event.shiftKey && key.toLowerCase() === 'z') {
      saveKeys();
      undo();
      return true;
    }
    const piece = event.target.matches('.bd-piece') && find(event.target.dataset.piece);
    if (!piece || command || event.altKey) return false;
    if (ARROWS[key]) nudge(piece, ARROWS[key], event.shiftKey);
    else if (key === 'Enter') edit(piece.id);
    else if (key === 'Delete' || key === 'Backspace') remove(piece);
    else if (key === 'Escape') {
      select('');
      event.target.blur();
    } else return false;
    return true;
  }
  host.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const writing = Boolean(editing), used = useKey(event);
    if (used) event.preventDefault();
    // Orc's own shortcuts are single letters, which here are words.
    if (used || writing) event.stopPropagation();
  });
  world.addEventListener('focusout', saveKeys);

  // ---- Pictures dropped and pasted ----

  const carries = event => [...(event.dataTransfer?.items || [])].some(item => item.kind === 'file' && item.type.startsWith('image/'));
  host.addEventListener('dragover', event => {
    if (!carries(event)) return;
    event.preventDefault();
    host.classList.add('is-dropping');
  });
  host.addEventListener('dragleave', event => { if (!host.contains(event.relatedTarget)) host.classList.remove('is-dropping'); });
  host.addEventListener('drop', event => {
    host.classList.remove('is-dropping');
    if (!carries(event)) return;
    event.preventDefault();
    const { x, y } = at(event.clientX, event.clientY);
    addPictures(event.dataTransfer.files, { x: snap(x), y: snap(y) });
  });
  document.addEventListener('paste', event => {
    if (!host.offsetParent || editing || !event.clipboardData?.files.length) return;
    if (document.activeElement !== document.body && !scroller.contains(document.activeElement)) return;
    event.preventDefault();
    addPictures(event.clipboardData.files);
  }, { signal });

  const resized = new ResizeObserver(placeTools);
  resized.observe(host);
  signal.addEventListener('abort', () => resized.disconnect(), { once: true });

  function clear() {
    clearTimeout(keepingView);
    clearTimeout(savingKeys);
    for (const [id, { node }] of nodes) {
      node.remove();
      pages.drop(id);
    }
    nodes.clear();
    [data, draft, editing, press, keyed, selected, steps] = [null, null, null, null, null, '', []];
    origin = { x: 0, y: 0 };
    tools.hidden = true;
  }

  return {
    draw, add, addPictures, undo, clear,
    canUndo: () => steps.length > 0 || Boolean(data?.canUndo),
    /** A vault's page started or stopped building. */
    pageChanged(id) {
      nodes.get(id)?.node.classList.toggle('is-building', pages.building(id));
      drawTools();
    },
    /** Keeps what is being written or moved, before the board leaves the screen. */
    settle() {
      finish();
      saveKeys();
    },
  };
}
