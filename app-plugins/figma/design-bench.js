// The Design tab's canvases: Figma's frames and the built page on the same
// pixels, moved together, with rulers, guides and the gap between two parts on
// both. `design-tab.js` puts the list of what is off beside it. In the QA
// browser the built side is the running app itself (`design-dock.js`), so there
// the bench draws Figma and the rulers round the app, takes the app's boxes
// from `setLive`, and says through `onAim`, `onGuides` and `onPan` what the app
// should show.
import { fileUrl, relativeStamp } from '/js/core.js';
import { SHORTCUT_IS_MAC } from '/js/shortcuts.js';
import { CLOSE, RULER, compareGaps, compareSizes, differenceText, fitView, flattenLayers, isOff, layOutBoards, measurePair, partAt, ticks, zoomAround } from './design-geometry.js';
import { safe } from './figma-actions.js';

const DRAG = 4;
const PAN = 40;
const ZOOM = 1.25;
const SETTLE = 250;
const ALT = SHORTCUT_IS_MAC ? '⌥' : 'Alt';
// What a run's tab was showing, kept while Orc is open so leaving the tab and
// coming back lands on the same spot.
const remembered = new Map();

const stamp = at => (at ? relativeStamp(new Date(at)).replace(/^Just now$/, 'just now') : '');
const pictureUrl = (runId, path, at) => `${fileUrl(runId, path)}?v=${encodeURIComponent(at || '')}`;

function guidesOf(runId) {
  const store = `orc-design-guides:${runId}`;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(store) || '{}') || {}; } catch {}
  return {
    of: key => ({ x: [...(saved[key]?.x || [])], y: [...(saved[key]?.y || [])] }),
    set(key, guides) {
      if (guides.x.length || guides.y.length) saved[key] = guides; else delete saved[key];
      try {
        if (Object.keys(saved).length) localStorage.setItem(store, JSON.stringify(saved)); else localStorage.removeItem(store);
      } catch {}
    },
  };
}

const RULERS = `<button type="button" class="fd-ruler" data-axis="x" aria-label="Ruler across. Press to add a guide, or drag one out."><span class="fd-ticks" aria-hidden="true"></span></button>
        <button type="button" class="fd-ruler" data-axis="y" aria-label="Ruler down. Press to add a guide, or drag one out."><span class="fd-ticks" aria-hidden="true"></span></button>
        <span class="fd-corner" aria-hidden="true"></span>`;

function paneHtml(side) {
  const name = side === 'figma' ? 'Figma' : 'Built';
  return `<section class="fd-pane" data-side="${side}" aria-label="${name}">
      <header class="fd-cap"><b>${name}</b><span class="fd-when"></span><span class="fd-cap-end"></span></header>
      <div class="fd-canvas" tabindex="0" role="group" aria-label="${name} canvas. Arrow keys move it, plus and minus zoom, 0 fits the frame.">
        <div class="fd-world"></div>
        <div class="fd-marks" aria-hidden="true"></div>
        <div class="fd-pins"></div>
        ${RULERS}
        <div class="fd-guides"></div>
      </div>
    </section>`;
}

const VIEWS = [['both', 'Side by side'], ['figma', 'Figma'], ['built', 'Built']];
const viewsHtml = () => `<div class="fd-seg" role="group" aria-label="What to show">${VIEWS
  .map(([value, text]) => `<button type="button" data-view="${value}">${text}</button>`).join('')}</div>`;
const zoomHtml = () => `<div class="fd-seg fd-zoom" role="group" aria-label="Zoom">
    <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
    <button type="button" data-zoom="life" title="Zoom to 100%"></button>
    <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
    <button type="button" data-zoom="fit">Fit</button></div>`;

export function createBench(host, { runId, signal, sides = ['figma', 'built'], keep = runId, onBoard = () => {}, onSelect = () => {}, onComment = () => {},
  onAim = () => {}, onAlt = () => {}, onGuides = () => {}, onPan = () => {}, onTogether = () => {} }) {
  const kept = remembered.get(keep) || { show: 'both', together: true, active: null, views: {}, placed: false };
  remembered.set(keep, kept);
  const guides = guidesOf(runId);
  const docked = sides.length === 1;
  const touch = matchMedia('(hover: none)').matches;
  let boards = [];
  let compact = false;
  // {from, to, item}: two pairs of parts, and the line of What's off they came from.
  let picked = null;
  let hover = null;    // {side, pair}
  let live = null;     // the running app's boxes, by layer id
  let app = null;      // {node, rulers, view, width, height} of the running app
  let pannedAt = 0;
  let settling = null;
  let aimedAt = '[null,null]';
  let altDown = false;
  let framePending = false;

  host.innerHTML = `${docked ? '' : `<div class="fd-bar">
      ${viewsHtml()}
      <orc-switch class="fd-together" label="Move together"${kept.together ? ' checked' : ''}></orc-switch>
      ${zoomHtml()}
    </div>`}
    <div class="fd-panes">${sides.map(paneHtml).join('')}</div>
    <div class="fd-read" role="status"></div>`;
  const panes = Object.fromEntries(sides.map(side => {
    const root = host.querySelector(`.fd-pane[data-side="${side}"]`);
    const part = name => root.querySelector(`.fd-${name}`);
    return [side, { side, root, canvas: part('canvas'), world: part('world'), marks: part('marks'), pins: part('pins'),
      guides: part('guides'), when: part('when'), end: part('cap-end'), rulers: [...root.querySelectorAll('.fd-ruler')] }];
  }));
  if (docked) panes.figma.end.innerHTML = zoomHtml();
  const read = host.querySelector('.fd-read');
  const life = host.querySelector('[data-zoom="life"]');

  // ---------- what is on the canvas ----------
  const active = () => boards.find(board => board.key === kept.active) || boards[0] || null;
  const viewKey = side => (kept.together || docked ? 'both' : side);
  const viewOf = side => kept.views[viewKey(side)] || { x: RULER, y: RULER, scale: 1 };
  const showing = () => (docked || (compact && kept.show === 'both') ? 'figma' : kept.show);
  const shown = side => sides.includes(side) && (showing() === 'both' || showing() === side);
  const shift = (box, board) => ({ ...box, x: box.x + board.x, y: box.y + board.y });

  function partsOf(board, side) {
    if (side === 'figma') return board.layers;
    if (!live) return board.elements;
    if (board !== active()) return [];
    return board.layers.filter(layer => live[layer.id]).map(layer => ({ ...layer, box: shift(live[layer.id], board) }));
  }

  // A part with its match on the other side, where there is one.
  function pairOf(board, side, part) {
    const match = other => (part.id ? partsOf(board, other).find(item => item.id === part.id) || null : null);
    const figma = side === 'figma' ? part : match('figma');
    const built = side === 'built' ? part : match('built');
    return { board, id: part.id, name: (figma || part).name, figma, built };
  }
  function pairById(board, id) {
    const layer = board.layers.find(item => item.id === id);
    return layer ? pairOf(board, 'figma', layer) : null;
  }
  const same = (a, b) => Boolean(a && b) && a.board === b.board
    && (a.id ? a.id === b.id : a.built === b.built && a.figma === b.figma);

  function hit(side, clientX, clientY) {
    const at = panes[side].canvas.getBoundingClientRect();
    const view = viewOf(side);
    const x = (clientX - at.left - view.x) / view.scale, y = (clientY - at.top - view.y) / view.scale;
    for (const board of boards) {
      const part = partAt(partsOf(board, side), x, y);
      if (part) return pairOf(board, side, part);
    }
    return null;
  }

  async function readParts(board) {
    const json = path => fetch(fileUrl(runId, path), { cache: 'no-store', signal })
      .then(response => (response.ok ? response.json() : null)).catch(() => null);
    const { frame } = board;
    const [saved, boxes] = await Promise.all([json(frame.layersFile), frame.built?.boxesFile ? json(frame.built.boxesFile) : null]);
    if (signal.aborted) return;
    board.layers = (saved?.layers ? flattenLayers(saved.layers) : []).map(layer => ({ ...layer, box: shift(layer.box, board) }));
    const names = new Map(board.layers.map(layer => [layer.id, layer.name]));
    board.elements = (Array.isArray(boxes?.elements) ? boxes.elements : []).map(element => {
      const box = Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number(element[key]) || 0]));
      return { id: element.layer || null, name: names.get(element.layer) || element.text || `<${element.tag}>`, box: shift(box, board) };
    });
  }

  // Draws a new reading of the run, keeping the spot and the selection.
  async function setFrames(frames) {
    const next = layOutBoards(frames);
    const reads = [];
    for (const board of next) {
      Object.assign(board, { layers: [], elements: [] });
      if (!board.frame) continue;
      board.stamp = [board.frame.readAt, board.frame.built?.checkedAt, board.x, board.y].join('|');
      const old = boards.find(item => item.key === board.key && item.stamp === board.stamp);
      if (old) Object.assign(board, { layers: old.layers, elements: old.elements });
      else reads.push(readParts(board));
    }
    await Promise.all(reads);
    if (signal.aborted) return;
    boards = next;
    hover = null;
    // A frame read or measured again has other boxes, so its selection goes.
    const renew = pair => {
      const board = pair && boards.find(item => item.key === pair.board.key && item.stamp === pair.board.stamp);
      return board ? { ...pair, board } : null;
    };
    const from = renew(picked?.from);
    if (!from) select(null);
    else picked = { ...picked, from, to: renew(picked.to) };
    for (const side of sides) drawWorld(side);
    drawBoard();
    if (kept.placed) paint(); else fit();
  }

  function drawWorld(side) {
    panes[side].world.innerHTML = boards.map(board => {
      const built = board.frame?.built;
      const picture = side === 'figma' ? board.image && pictureUrl(runId, board.image, board.from.readAt)
        : built && pictureUrl(runId, built.image, built.checkedAt);
      // The built picture is of the page's own root, which may be another size.
      const size = side === 'built' && board.elements.find(element => element.id === board.id)?.box || board;
      const place = `left:${Number(board.x)}px;top:${Number(board.y)}px;width:${Number(size.width)}px;height:${Number(size.height)}px`;
      if (picture) {
        return `<img class="fd-board" style="${place}" src="${safe(picture)}" alt="${safe(board.name)}, ${side === 'figma' ? 'from Figma' : 'as built'}" draggable="false">`;
      }
      const empty = side === 'figma' ? 'No picture from Figma' : board.frame ? 'Not checked yet' : 'Not built yet';
      return `<div class="fd-board is-empty" style="${place}">${empty}</div>`;
    }).join('');
    if (side !== 'figma') return;
    panes.figma.pins.innerHTML = boards.flatMap(board => commentsOf(board).map(({ id, author, spot }, index) => {
      if (!spot) return '';
      // A spot is in the pixels of the frame the comment was read with.
      const origin = boards.find(item => item.frame === board.from) || board;
      return `<button type="button" class="fd-pin" data-comment="${safe(id)}" data-x="${origin.x + Number(spot.x)}" data-y="${origin.y + Number(spot.y)}" aria-label="Comment ${index + 1} from ${safe(author)}">${index + 1}</button>`;
    })).join('');
  }

  const commentsOf = board => (board.from.comments || [])
    .filter(comment => (board.frame ? !comment.frameId : comment.frameId === board.id));

  // What follows the active frame: the times over each pane and its guides.
  function drawBoard() {
    const here = active();
    if (panes.figma) panes.figma.when.textContent = here ? `Read ${stamp(here.from.readAt)}` : '';
    if (panes.built) panes.built.when.textContent = stamp(here?.frame?.built?.checkedAt);
    sides.forEach(drawGuides);
    if (here) onGuides(guides.of(here.key));
    drawRead();
  }

  // ---------- drawing what moves ----------
  function paint() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false;
      if (signal.aborted) return;
      sides.filter(shown).forEach(paintPane);
      if (app?.view && active()) paintRulers(app, app.view, active());
      life.textContent = `${Math.round(viewOf(showing() === 'built' ? 'built' : 'figma').scale * 100)}%`;
    });
  }

  // The part ⌥ is over, or the second part of a pair already picked.
  function aimed() {
    const to = picked && (altDown && hover ? hover.pair : picked.to);
    return to && !same(to, picked.from) ? to : null;
  }

  function paintPane(side) {
    const pane = panes[side];
    const view = viewOf(side);
    const here = active();
    pane.world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    const marks = boards.map(board => `<span class="fd-label${board === here ? ' is-on' : ''}" style="left:${view.x + board.x * view.scale}px;top:${view.y + board.y * view.scale - 22}px;max-width:${Math.max(24, board.width * view.scale)}px">${safe(board.name)}</span>`);
    const outline = (box, kind) => box && marks.push(`<i class="fd-box ${kind}" style="left:${view.x + box.x * view.scale}px;top:${view.y + box.y * view.scale}px;width:${box.width * view.scale}px;height:${box.height * view.scale}px"></i>`);
    const target = aimed();
    if (side === 'built' && here?.frame?.built) {
      for (const item of here.frame.off.filter(entry => entry.kind === 'missing')) {
        outline(here.layers.find(layer => layer.id === item.layers[0])?.box, 'is-missing');
      }
    }
    if (hover?.side === side && !target && !same(hover.pair, picked?.from)) outline(hover.pair[side]?.box, 'is-hover');
    if (target) outline(target[side]?.box, 'is-to');
    if (picked) outline(picked.from[side]?.box, 'is-from');
    if (target) marks.push(gapsHtml(side, view, target));
    pane.marks.innerHTML = marks.join('');
    for (const pin of pane.pins.children) {
      pin.style.translate = `${view.x + pin.dataset.x * view.scale}px ${view.y + pin.dataset.y * view.scale}px`;
    }
    if (!here) return;
    paintRulers(pane, view, here);
    paintGuides(pane, view, here);
  }

  // The gaps to draw. A line of What's off is about one edge, so only the edge
  // with its two numbers is drawn when there is one.
  function gapsTo(target) {
    const measured = measurePair(picked.from, target);
    const rows = compareGaps(measured);
    const item = target === picked.to ? picked.item : null;
    const one = item?.kind === 'size' ? rows.filter(row => row.figma === item.figma && row.built === item.built) : [];
    return { measured, rows: one.length ? one : rows };
  }

  function gapsHtml(side, view, target) {
    const { measured, rows } = gapsTo(target);
    return (measured[side] || []).map(line => {
      const row = rows.find(entry => entry.side === line.side);
      if (!row) return '';
      const x = Math.min(line.x1, line.x2) * view.scale + view.x, y = Math.min(line.y1, line.y2) * view.scale + view.y;
      const width = Math.abs(line.x2 - line.x1) * view.scale, height = Math.abs(line.y2 - line.y1) * view.scale;
      const down = line.x1 === line.x2;
      const off = side === 'built' && isOff(row) ? ' is-off' : '';
      return `<i class="fd-line${off}" style="left:${x}px;top:${y}px;width:${down ? 2 : width}px;height:${down ? height : 2}px"></i>
        <b class="fd-pill${off}" data-down="${down}" style="left:${x + width / 2}px;top:${y + height / 2}px">${Math.round(line.value)}</b>`;
    }).join('');
  }

  function paintRulers(pane, view, here) {
    const part = picked?.from[pane.side]?.box;
    const room = pane.canvas ? paneSize(pane.side) : pane;
    for (const ruler of pane.rulers) {
      const across = ruler.dataset.axis === 'x';
      const [axis, size, edge] = across ? ['x', 'width', 'left'] : ['y', 'height', 'top'];
      const length = room[size];
      const shade = part ? `<i style="${edge}:${view[axis] + part[axis] * view.scale}px;${size}:${part[size] * view.scale}px"></i>` : '';
      ruler.firstElementChild.innerHTML = shade + ticks(view[axis] + here[axis] * view.scale, view.scale, length)
        .map(tick => `<span style="${edge}:${tick.at}px">${tick.value}</span>`).join('');
    }
  }

  // ---------- guides ----------
  // A guide down the page has an x and one across it a y, from the active
  // frame's corner, so both sides draw it at the same pixel.
  function drawGuides(side) {
    const here = active();
    const saved = here ? guides.of(here.key) : { x: [], y: [] };
    panes[side].guides.innerHTML = ['x', 'y'].flatMap(axis => saved[axis].map((value, index) => `<span class="fd-guide" data-axis="${axis}" data-index="${index}" data-value="${Number(value)}" tabindex="0" role="slider" aria-label="Guide ${axis === 'x' ? 'down' : 'across'}. Arrow keys move it, Delete removes it." aria-orientation="${axis === 'x' ? 'horizontal' : 'vertical'}" aria-valuemin="-10000" aria-valuemax="10000" aria-valuenow="${Number(value)}"><b>${Number(value)}</b></span>`)).join('');
  }

  function paintGuides(pane, view, here) {
    for (const guide of pane.guides.children) {
      const { axis, value } = guide.dataset;
      const at = view[axis] + (here[axis] + Number(value)) * view.scale;
      guide.style[axis === 'x' ? 'left' : 'top'] = `${at}px`;
      guide.hidden = at < RULER;
    }
  }

  function changeGuides(change, focus = null) {
    const here = active();
    if (!here) return;
    const next = guides.of(here.key);
    change(next);
    guides.set(here.key, next);
    sides.forEach(drawGuides);
    onGuides(next);
    if (focus) panes[focus.side].guides.querySelector(`[data-axis="${focus.axis}"][data-index="${focus.index}"]`)?.focus();
    paint();
  }

  // Drags a guide, or a new one out of a ruler. Back on the ruler it is gone.
  function dragGuide(event, node, viewNow, axis, index = null) {
    event.preventDefault();
    let last = index;
    const move = ({ clientX, clientY }) => {
      const at = node.getBoundingClientRect();
      const view = viewNow(), here = active();
      if (!here || !view) return;
      const on = axis === 'x' ? clientX - at.left : clientY - at.top;
      changeGuides(next => {
        if (last != null) next[axis].splice(last, 1);
        last = on < RULER ? null : next[axis].push(Math.round((on - view[axis]) / view.scale - here[axis])) - 1;
      });
    };
    const drag = new AbortController();
    const end = () => drag.abort();
    signal.addEventListener('abort', end, { signal: drag.signal });
    window.addEventListener('pointermove', move, { signal: drag.signal });
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, end, { signal: drag.signal });
  }

  function middleGuide(side, ruler) {
    const here = active();
    if (!here) return;
    const axis = ruler.dataset.axis === 'x' ? 'y' : 'x';
    const index = guides.of(here.key)[axis].length;
    changeGuides(next => next[axis].push(Math.round((axis === 'x' ? here.width : here.height) / 2)), { side, axis, index });
  }

  // ---------- moving about ----------
  const paneSize = side => ({ width: panes[side].canvas.clientWidth, height: panes[side].canvas.clientHeight });
  function setView(side, view) {
    kept.views[viewKey(side)] = view;
    kept.placed = true;
    paint();
  }

  function fit(only = null) {
    const here = active();
    if (!here) return;
    for (const side of only && !kept.together ? [only] : sides.filter(shown)) {
      const size = paneSize(side);
      if (size.width && size.height) setView(side, fitView(here, size));
    }
  }

  function zoom(side, by, x = null, y = null) {
    const size = paneSize(side), view = viewOf(side);
    apart();
    setView(side, zoomAround(view, view.scale * by, x ?? size.width / 2, y ?? size.height / 2));
  }
  // The running app keeps the scale it is laid out at, so a zoom beside it
  // lets go of it.
  function apart() {
    if (!docked || !kept.together) return;
    kept.together = false;
    onTogether(false);
  }
  function pan(side, x, y) {
    const view = viewOf(side);
    if (docked && kept.together) {
      pannedAt = Date.now();
      onPan(-x / view.scale, -y / view.scale);
      // The app scrolls a moment later, and maybe not as far, or not at all.
      clearTimeout(settling);
      settling = setTimeout(join, SETTLE);
    }
    setView(side, { ...view, x: view.x + x, y: view.y + y });
  }
  // Figma where the running app is.
  function join() {
    if (kept.together && app?.view) setView('figma', app.view);
  }

  // Brings a box into view when any of it is out of sight.
  function reveal(box) {
    for (const side of sides.filter(shown)) {
      const size = paneSize(side), view = viewOf(side);
      const left = view.x + box.x * view.scale, top = view.y + box.y * view.scale;
      if (left >= RULER && top >= RULER && left + box.width * view.scale <= size.width && top + box.height * view.scale <= size.height) continue;
      pan(side, size.width / 2 - left - box.width / 2 * view.scale, size.height / 2 - top - box.height / 2 * view.scale);
    }
  }

  function showBoard(key) {
    const board = boards.find(item => item.key === key);
    if (!board) return;
    kept.active = key;
    select(null);
    drawBoard();
    fit();
    onBoard(board);
  }

  // ---------- picking and measuring ----------
  function select(next) {
    picked = next;
    if (next && next.from.board !== active()) {
      kept.active = next.from.board.key;
      drawBoard();
      onBoard(next.from.board);
    }
    onSelect(next);
    drawRead();
    paint();
  }

  // One line of What's off: its part, or both parts of its gap.
  function selectItem(item) {
    const [first, second] = item.layers.map(id => pairById(active(), id));
    if (!first) return;
    select({ from: second || first, to: second ? first : null, item });
    reveal((second || first).figma.box);
  }

  // The pair to show in the running app too, live while ⌥ is held.
  const pairKey = () => JSON.stringify([picked?.from.id || null, aimed()?.id || null]);
  function tellAim() {
    // A part only the build has was picked there, and has no layer to name.
    if (picked && !picked.from.id) {
      aimedAt = null;
      return;
    }
    const key = pairKey();
    if (key === aimedAt) return;
    aimedAt = key;
    onAim(...JSON.parse(key));
  }

  // What the line under the canvases says about the selection.
  function reading() {
    const { from, item } = picked;
    const target = aimed();
    if (item && (!target || target === picked.to)) {
      if (item.kind === 'missing') return { name: item.label, bad: 'Missing from the build' };
      if (item.kind === 'eye') return { name: item.label, quiet: 'Judged by eye' };
      if (!live) return { name: item.label, rows: [{ name: '', figma: item.figma, built: item.built }] };
    }
    const compared = Boolean(live || from.board.frame?.built);
    const alone = side => (side === 'built' ? 'No match in Figma' : compared ? 'No match in the build' : 'Not compared yet');
    if (!target) {
      const lone = !from.built ? 'figma' : !from.figma ? 'built' : null;
      return { name: from.name, rows: compareSizes(from.figma?.box, from.built?.box), quiet: lone && alone(lone) };
    }
    const { measured, rows } = gapsTo(target);
    const lone = !measured.built ? 'figma' : !measured.figma ? 'built' : null;
    return { name: item?.label || `${from.name} to ${target.name}`, rows,
      quiet: !measured.figma && !measured.built ? 'One is only in Figma and the other only in the build'
        : lone ? alone(lone) : rows.length ? '' : 'No gap: they touch or overlap' };
  }

  function rowHtml(row, only) {
    const tone = isOff(row) ? 'no' : 'yes';
    if (only) {
      return `${row.figma == null ? '' : `<span>${row.figma} in Figma</span>`}${row.built == null ? '' : `<span>${row.built} built</span>`}
        ${differenceText(row) ? `<span class="${tone}">${differenceText(row)}</span>` : ''}`;
    }
    return row.figma == null || row.built == null ? `<span>${row.name} ${row.figma ?? row.built}</span>`
      : `<span>${row.name} ${row.figma}, built <em class="${tone}">${row.built}</em></span>`;
  }

  function drawRead() {
    tellAim();
    const { name = '', rows = [], bad = '', quiet = '' } = picked ? reading() : {};
    const html = `${touch ? '' : `<kbd title="${SHORTCUT_IS_MAC ? 'Option' : 'Alt'}">${ALT}</kbd>`}${name ? `<b>${safe(name)}</b>` : ''}${rows.map(row => rowHtml(row, rows.length === 1)).join('')}${bad ? `<span class="no">${bad}</span>` : ''}${quiet ? `<span class="fd-quiet">${quiet}</span>` : ''}<span class="fd-hint">${touch ? 'Tap a part, then tap another' : `Click a part, then hold ${ALT} over another`}</span>`;
    if (read.dataset.html === html) return;
    read.dataset.html = html;
    read.innerHTML = html;
  }

  function setAlt(down) {
    if (altDown === down) return;
    altDown = down;
    drawRead();
    paint();
  }

  function press(side, event) {
    const pair = hit(side, event.clientX, event.clientY);
    if (!pair) return select(null);
    // No ⌥ on a touch screen: the second tap measures from the first.
    const second = event.altKey || (event.pointerType !== 'mouse' && !picked?.to);
    if (second && picked && !same(pair, picked.from)) return select({ from: picked.from, to: pair });
    return select(same(pair, picked?.from) && !picked.to ? null : { from: pair, to: null });
  }

  function listen(pane) {
    const { canvas, side } = pane;
    const pointers = new Map();
    let start = null;
    let pinch = null;
    const on = (type, handler, options = {}) => canvas.addEventListener(type, handler, { signal, ...options });

    on('pointerdown', event => {
      if (event.button > 1) return;
      const ruler = event.target.closest('.fd-ruler');
      if (ruler) return void dragGuide(event, canvas, () => viewOf(side), ruler.dataset.axis === 'x' ? 'y' : 'x');
      const guide = event.target.closest('.fd-guide');
      if (guide) return void dragGuide(event, canvas, () => viewOf(side), guide.dataset.axis, Number(guide.dataset.index));
      if (event.target.closest('.fd-pin')) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, event);
      start = { x: event.clientX, y: event.clientY, moved: pointers.size > 1 };
    });
    on('pointermove', event => {
      const last = pointers.get(event.pointerId);
      if (!last) {
        const pair = event.target.closest('.fd-ruler, .fd-guide, .fd-pin') ? null : hit(side, event.clientX, event.clientY);
        if (altDown === event.altKey && hover?.side === side && same(pair, hover.pair)) return;
        altDown = event.altKey;
        hover = pair ? { side, pair } : null;
        drawRead();
        paint();
        return;
      }
      if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG) return;
      start.moved = true;
      canvas.dataset.dragging = '';
      const other = [...pointers.values()].find(item => item.pointerId !== event.pointerId);
      if (other) {
        const at = canvas.getBoundingClientRect();
        const spread = item => Math.hypot(item.clientX - other.clientX, item.clientY - other.clientY) || 1;
        zoom(side, spread(event) / spread(last), (event.clientX + other.clientX) / 2 - at.left, (event.clientY + other.clientY) / 2 - at.top);
      }
      pan(side, (event.clientX - last.clientX) / pointers.size, (event.clientY - last.clientY) / pointers.size);
      pointers.set(event.pointerId, event);
    });
    const lift = event => {
      if (!pointers.delete(event.pointerId)) return;
      if (event.type === 'pointerup' && !start.moved && event.button === 0) press(side, event);
      if (!pointers.size) delete canvas.dataset.dragging;
    };
    on('pointerup', lift);
    on('pointercancel', lift);
    on('pointerleave', () => {
      if (!hover) return;
      hover = null;
      drawRead();
      paint();
    });
    // Orc.app reads a sideways wheel as going back, so it stops here.
    on('wheel', event => {
      event.preventDefault();
      event.stopPropagation();
      if (pinch != null) return;
      const at = canvas.getBoundingClientRect();
      const unit = event.deltaMode === 1 ? 16 : 1;
      if (event.ctrlKey || event.metaKey) return void zoom(side, Math.exp(-event.deltaY * unit / 180), event.clientX - at.left, event.clientY - at.top);
      const sideways = event.shiftKey && !event.deltaX;
      pan(side, -(sideways ? event.deltaY : event.deltaX) * unit, sideways ? 0 : -event.deltaY * unit);
    }, { passive: false });
    // A trackpad pinch reaches WebKit as a gesture, not a wheel.
    on('gesturestart', event => { event.preventDefault(); pinch = viewOf(side).scale; });
    on('gesturechange', event => {
      event.preventDefault();
      if (pinch == null || pointers.size) return;
      const at = canvas.getBoundingClientRect();
      apart();
      setView(side, zoomAround(viewOf(side), pinch * event.scale, event.clientX - at.left, event.clientY - at.top));
    });
    on('gestureend', event => { event.preventDefault(); pinch = null; });

    on('keydown', event => {
      if (event.metaKey || event.ctrlKey) return;
      const guide = event.target.closest('.fd-guide');
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (guide) {
        const { axis } = guide.dataset, index = Number(guide.dataset.index);
        const by = step ? step[axis === 'x' ? 0 : 1] * (event.shiftKey ? 10 : 1) : 0;
        if (by) changeGuides(next => { next[axis][index] += by; }, { side, axis, index });
        else if (event.key === 'Delete' || event.key === 'Backspace') {
          changeGuides(next => next[axis].splice(index, 1));
          canvas.focus({ preventScroll: true });
        } else return;
      } else if (event.target !== canvas) return;
      else if (step) pan(side, -step[0] * PAN, -step[1] * PAN);
      else if (event.key === '+' || event.key === '=') zoom(side, ZOOM);
      else if (event.key === '-') zoom(side, 1 / ZOOM);
      else if (event.key === '0') {
        apart();
        fit(side);
      }
      else if (event.key === 'Escape' && picked) select(null);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    on('click', event => {
      const pin = event.target.closest('.fd-pin');
      if (pin) return void onComment(pin.dataset.comment);
      // A pointer drags a guide out; the keyboard puts one in the middle.
      const ruler = event.target.closest('.fd-ruler');
      if (ruler && !event.detail) middleGuide(side, ruler);
    });
  }
  Object.values(panes).forEach(listen);

  const typing = event => event.target instanceof Element
    && Boolean(event.target.closest('input, textarea, select, [contenteditable], orc-select'));
  document.addEventListener('keydown', event => {
    if (event.key !== 'Alt' || event.repeat || typing(event)) return;
    onAlt(true);
    if (!picked || !hover) return;
    // Alt alone opens the menu bar on Windows.
    event.preventDefault();
    setAlt(true);
  }, { signal });
  document.addEventListener('keyup', event => {
    if (event.key !== 'Alt') return;
    onAlt(false);
    setAlt(false);
  }, { signal });
  // The key can come up while another window has the keyboard.
  window.addEventListener('blur', () => setAlt(false), { signal });

  host.addEventListener('click', event => {
    const view = event.target.closest('[data-view]')?.dataset.view;
    const by = event.target.closest('[data-zoom]')?.dataset.zoom;
    if (view) {
      kept.show = view;
      drawShow();
      fit();
    } else if (by === 'fit') {
      apart();
      fit();
    } else if (by) {
      for (const side of kept.together || docked ? sides.filter(shown).slice(0, 1) : sides.filter(shown)) {
        zoom(side, by === 'in' ? ZOOM : by === 'out' ? 1 / ZOOM : 1 / viewOf(side).scale);
      }
    }
  }, { signal });
  host.querySelector('.fd-together')?.addEventListener('change', event => {
    // Both sides start from where they are.
    const { figma, built } = { figma: viewOf('figma'), built: viewOf('built') };
    kept.together = Boolean(event.target.checked);
    kept.views = kept.together ? { both: showing() === 'built' ? built : figma } : { figma: { ...figma }, built: { ...built } };
    paint();
  }, { signal });

  function drawShow() {
    host.querySelector('.fd-panes').dataset.show = showing();
    for (const button of host.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === showing()));
  }
  const sized = new ResizeObserver(() => paint());
  for (const pane of Object.values(panes)) sized.observe(pane.canvas);
  signal.addEventListener('abort', () => { sized.disconnect(); clearTimeout(settling); }, { once: true });
  drawShow();
  drawRead();

  return {
    panes, active, setFrames, showBoard, selectItem, commentsOf,
    boards: () => boards,
    setCompact(value) {
      if (compact === value) return;
      compact = value;
      drawShow();
      fit();
    },
    revealComment(id) {
      const pins = [...panes.figma.pins.children];
      const pin = pins.find(item => item.dataset.comment === id);
      for (const other of pins) other.classList.toggle('is-on', other === pin);
      if (!pin) return;
      if (!shown('figma')) {
        kept.show = 'both';
        drawShow();
      }
      reveal({ x: Number(pin.dataset.x) - 12, y: Number(pin.dataset.y) - 12, width: 24, height: 24 });
    },
    // The running app's boxes by layer id, from the frame's own corner.
    setLive(boxes) {
      live = boxes;
      const again = pair => pair && (pairById(pair.board, pair.id) || pair);
      if (picked) picked = { ...picked, from: again(picked.from), to: again(picked.to) };
      drawRead();
      paint();
    },
    // Parts picked in the running app, as {layer, name, box}. One that Figma
    // has no layer for is the build's alone.
    pick(from, to = null) {
      const board = active();
      const pair = part => part && board && ((part.layer && pairById(board, part.layer))
        || { board, id: null, name: part.name, figma: null, built: { name: part.name, box: shift(part.box, board) } });
      const next = pair(from) ? { from: pair(from), to: pair(to) } : null;
      picked = next;
      aimedAt = pairKey();
      select(next);
    },
    // ⌥ pressed or let go in the running app, which had the keyboard.
    setAlt: down => setAlt(down && Boolean(picked && hover)),
    aim: () => JSON.parse(pairKey()),
    guides: () => (active() ? guides.of(active().key) : { x: [], y: [] }),
    // Whether the running app is laid out other than when the run checked it.
    changedSince() {
      const board = active();
      return Boolean(live && board?.elements.some(({ id, box }) => id && (!live[id]
        || ['x', 'y', 'width', 'height'].some(key => Math.abs(shift(live[id], board)[key] - box[key]) > CLOSE))));
    },
    // Rulers in the strips round the running app; a guide drags out of them too.
    rule(node) {
      node.innerHTML = RULERS;
      app = { side: 'built', node, rulers: [...node.querySelectorAll('.fd-ruler')], view: null, width: 0, height: 0 };
      node.addEventListener('pointerdown', event => {
        const ruler = event.target.closest('.fd-ruler');
        if (!ruler || event.button !== 0) return;
        // Over the page's own frame the pointer would otherwise be the page's.
        ruler.setPointerCapture(event.pointerId);
        dragGuide(event, node, () => app.view, ruler.dataset.axis === 'x' ? 'y' : 'x');
      }, { signal });
      node.addEventListener('click', event => {
        const ruler = event.target.closest('.fd-ruler');
        if (ruler && !event.detail) middleGuide('figma', ruler);
      }, { signal });
    },
    // Where the frame's corner is in the running app, and the app's scale.
    follow({ origin, scale, width, height }) {
      const here = active();
      if (!app || !here || !scale) return;
      const arrived = !app.view && origin;
      Object.assign(app, { width: width + RULER, height: height + RULER,
        view: origin && { scale, x: RULER + (origin.x - here.x) * scale, y: RULER + (origin.y - here.y) * scale } });
      app.node.style.setProperty('--fd-height', `${app.height}px`);
      paint();
      // A drag here has asked the app to scroll, and joins it when it has.
      if (Date.now() >= pannedAt + SETTLE) join();
      if (arrived && kept.together && picked?.from.figma) reveal(picked.from.figma.box);
    },
    setTogether(on) {
      kept.together = on;
      join();
    },
    together: () => kept.together,
  };
}
