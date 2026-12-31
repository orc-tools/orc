// The Design tab's canvases: Figma's frames and the built page on the same
// pixels, moved together, with rulers, guides and the gap between two parts on
// both. `design-tab.js` puts the conversation about each line beside it, hands
// the lines over with `setLines`, and hears through `onLine`, `onPart`,
// `onFrame` and `onEmpty` what was pressed. In the QA browser the built side is
// the running app itself (`design-dock.js`), so there the bench draws Figma and
// the rulers round the app, takes the app's boxes from `setLive`, and says
// through `onAim`, `onGuides` and `onPan` what the app should show.
import { fileUrl } from './core.js';
import { reducedMotion } from './motion.js';
import { SHORTCUT_IS_MAC } from './shortcuts.js';
import { CLOSE, RULER, bandsFor, between, boundsOf, compareSizes, differenceText, dotSpot, fitView, flattenLayers, gapsFor, isOff, layOutBoards, lookAt, partAt, relationOf, ticks, zoomAround } from './design-geometry.js';
import { isOffLine, isSettled, placesOf, titleOf } from './design-talk.js';
import { safe } from './figma-actions.js';

const DRAG = 4;
const PAN = 40;
const ZOOM = 1.25;
const SETTLE = 250;
const GLIDE_MS = 260;
const FADE_MS = 320;
const ALT = SHORTCUT_IS_MAC ? '⌥' : 'Alt';
// What a run's tab was showing, kept while Orc is open so leaving the tab and
// coming back lands on the same spot.
const remembered = new Map();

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
      <header class="fd-cap"><b>${name}</b><span class="fd-cap-end"></span></header>
      <div class="fd-canvas" tabindex="0" role="group" aria-label="${name} canvas. Arrow keys move it, plus and minus zoom, 0 fits the frame.">
        <div class="fd-world"></div>
        <div class="fd-marks" aria-hidden="true"></div>
        <div class="fd-pins"></div>
        ${RULERS}
        <div class="fd-guides"></div>
      </div>
    </section>`;
}

const VIEWS = [['both', 'Side by side'], ['swipe', 'Swipe'], ['figma', 'Figma'], ['built', 'Built']];
const viewsHtml = () => `<div class="fd-seg" role="group" aria-label="What to show">${VIEWS
  .map(([value, text]) => `<button type="button" data-view="${value}">${text}</button>`).join('')}</div>`;
const zoomHtml = () => `<div class="fd-seg fd-zoom" role="group" aria-label="Zoom">
    <button type="button" data-zoom="out" aria-label="Zoom out">−</button>
    <button type="button" data-zoom="life" title="Zoom to 100%"></button>
    <button type="button" data-zoom="in" aria-label="Zoom in">+</button>
    <button type="button" data-zoom="fit">Whole<span> frame</span></button></div>`;

const LINKED = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.3 9.7l3.4-3.4"/><path d="M7.4 4.6l1-1a2.8 2.8 0 0 1 4 4l-1 1"/><path d="M8.6 11.4l-1 1a2.8 2.8 0 0 1-4-4l1-1"/></svg>';
const togetherHtml = () => `<div class="fd-seg fd-move"><button type="button" class="fd-together" aria-label="Both sides move together" title="Both sides move together">${LINKED}</button></div>`;

// Figma lies over the built page in Swipe, up to this line.
const swipeHtml = () => `<div class="fd-swipe" role="slider" tabindex="0" aria-label="How much of Figma to show" aria-orientation="horizontal" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 5L2.5 8l3 3M10.5 5l3 3-3 3"/></svg></div>`;

const NO_LINES = { lines: [], open: null, place: 0, fixed: [], closed: false };

export function createBench(host, { runId, signal, sides = ['figma', 'built'], keep = runId, onLine = () => {}, onPart = () => {}, onFrame = () => {},
  onEmpty = () => {}, onHover = () => {}, onAim = () => {}, onAlt = () => {}, onGuides = () => {}, onPan = () => {} }) {
  // `whole` is set while the canvas shows the whole frame, so it still does
  // once the window changes size.
  const kept = remembered.get(keep) || { show: 'both', swipe: 50, together: true, active: null, views: {}, placed: false, whole: false };
  remembered.set(keep, kept);
  const guides = guidesOf(runId);
  const docked = sides.length === 1;
  const touch = matchMedia('(hover: none)').matches;
  let boards = [];
  let compact = false;
  // The tab's lines: {lines, open, place, fixed, closed}, where `open` and
  // `fixed` are keys, `place` is which of the open line's places, `fixed` holds what has just been put right, and `closed` is a run
  // that takes no more comments.
  let talk = NO_LINES;
  // {from, to, line}: two pairs of parts, and the line they came from.
  let picked = null;
  let hover = null;    // {side, pair}
  let over = null;     // the key of the line the pointer is on, here or in the list
  let gliding = 0;
  let live = null;     // the running app's boxes, by layer id
  let app = null;      // {node, rulers, view, width, height} of the running app
  let pannedAt = 0;
  let settling = null;
  let aimedAt = '[null,null]';
  let altDown = false;
  let framePending = false;

  host.innerHTML = `${docked ? '' : `<div class="fd-bar">
      ${viewsHtml()}
      ${togetherHtml()}
      ${zoomHtml()}
    </div>`}
    <div class="fd-panes">${sides.map(paneHtml).join('')}${docked ? '' : swipeHtml()}</div>
    <div class="fd-read" role="status"></div>`;
  const panes = Object.fromEntries(sides.map(side => {
    const root = host.querySelector(`.fd-pane[data-side="${side}"]`);
    const part = name => root.querySelector(`.fd-${name}`);
    return [side, { side, root, canvas: part('canvas'), world: part('world'), marks: part('marks'), pins: part('pins'),
      guides: part('guides'), end: part('cap-end'), rulers: [...root.querySelectorAll('.fd-ruler')] }];
  }));
  if (docked) panes.figma.end.innerHTML = togetherHtml() + zoomHtml();
  const read = host.querySelector('.fd-read');
  const life = host.querySelector('[data-zoom="life"]');

  // ---------- what is on the canvas ----------
  // Always a frame the run links; the ones around it are only scenery.
  const active = () => boards.find(board => board.frame && board.key === kept.active) || boards[0] || null;
  const joined = () => kept.together || docked || kept.show === 'swipe';
  const viewKey = side => (joined() ? 'both' : side);
  const viewOf = side => kept.views[viewKey(side)] || { x: RULER, y: RULER, scale: 1 };
  const showing = () => {
    if (docked) return 'figma';
    return compact && kept.show === 'both' ? (active()?.frame?.built ? 'built' : 'figma') : kept.show;
  };
  const shown = side => sides.includes(side) && (['both', 'swipe'].includes(showing()) || showing() === side);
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
    picked = from ? { ...picked, from, to: renew(picked.to) } : null;
    for (const side of sides) drawWorld(side);
    drawShow();
    drawBoard();
    if (kept.placed) paint(); else fit();
  }

  function drawWorld(side) {
    const pane = panes[side];
    const html = boards.map(board => {
      const built = board.frame?.built;
      // What only sits beside the linked frames in Figma was never asked for.
      if (side === 'built' && !board.frame) return '';
      const picture = side === 'figma' ? board.image && pictureUrl(runId, board.image, board.from.readAt)
        : built && pictureUrl(runId, built.image, built.checkedAt);
      // The built picture is of the page's own root, which may be another size.
      const size = side === 'built' && board.elements.find(element => element.id === board.id)?.box || board;
      // Figma's picture can have room round the frame, which is cut away.
      const from = side === 'figma' && board.imageBox || { x: 0, y: 0, width: size.width, height: size.height };
      const trim = [-from.y, from.x + from.width - size.width, from.y + from.height - size.height, -from.x].map(Number);
      const place = `left:${Number(board.x + from.x)}px;top:${Number(board.y + from.y)}px;width:${Number(from.width)}px;height:${Number(from.height)}px${trim.some(edge => edge > 0) ? `;clip-path:inset(${trim.map(edge => `${edge}px`).join(' ')})` : ''}`;
      const near = board.frame ? '' : ' is-near';
      if (picture) {
        return `<img class="fd-board${near}" data-frame="${safe(board.key)}" style="${place}" src="${safe(picture)}" alt="${safe(board.name)}, ${side === 'figma' ? 'from Figma' : 'as built'}" draggable="false">`;
      }
      return `<div class="fd-board is-empty${near}" style="${place}">${side === 'figma' ? 'No picture from Figma' : 'Not checked yet'}</div>`;
    }).join('');
    if (pane.drawn === html) return;
    const picture = () => pane.world.querySelector(`img[data-frame="${CSS.escape(active()?.key || '')}"]`);
    const old = side === 'built' ? picture() : null;
    pane.drawn = html;
    pane.world.innerHTML = html;
    if (old && picture() && old.src !== picture().src) fade(old, picture());
  }

  // A page built again shows through the one before it.
  function fade(old, now) {
    if (reducedMotion()) return;
    panes.built.world.append(old);
    now.decode().catch(() => {})
      .then(() => old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out' }).finished)
      .catch(() => {}).then(() => old.remove());
  }

  // What follows the active frame: its guides and the line under the canvases.
  function drawBoard() {
    const here = active();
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
    const marks = boards.filter(board => side === 'figma' || board.frame).map(board => `<span class="fd-label${board === here ? ' is-on' : board.frame ? '' : ' is-near'}" style="left:${view.x + board.x * view.scale}px;top:${view.y + board.y * view.scale - 22}px;max-width:${Math.max(24, board.width * view.scale)}px">${safe(board.name)}</span>`);
    const outline = (box, kind) => box && marks.push(`<i class="fd-box ${kind}" style="left:${view.x + box.x * view.scale}px;top:${view.y + box.y * view.scale}px;width:${box.width * view.scale}px;height:${box.height * view.scale}px"></i>`);
    const target = aimed();
    if (side === 'built' && here?.frame?.built) {
      for (const { box } of missing()) outline(box, 'is-missing');
    }
    const hot = over && over !== talk.open ? pairsFor(lineOf(over)) : [];
    for (const pair of hot.flatMap(partsIn)) outline(pair[side]?.box, 'is-hover');
    if (hover?.side === side && !over && !target && !same(hover.pair, picked?.from)) outline(hover.pair[side]?.box, 'is-hover');
    // A size or gap on the list is shaded with its number; what you measure
    // yourself is drawn as a line between two outlines.
    const listed = picked?.line?.kind === 'size' && (!target || target === picked.to);
    if (listed) marks.push(bandsHtml(side, view, picked));
    else {
      if (target) outline(target[side]?.box, 'is-to');
      if (picked) outline(picked.from[side]?.box, 'is-from');
      if (target) marks.push(gapsHtml(side, view, target));
    }
    if (side === 'built') {
      for (const pair of talk.fixed.flatMap(key => pairsFor(lineOf(key)))) {
        if (pair.line.kind === 'size') marks.push(bandsHtml(side, view, pair, ' is-good'));
        else for (const part of partsIn(pair)) outline(part.built?.box, 'is-good');
      }
    }
    pane.marks.innerHTML = marks.join('');
    paintPins(pane, view);
    if (!here) return;
    paintRulers(pane, view, here);
    paintGuides(pane, view, here);
  }

  // ---------- the tab's lines ----------
  const lineOf = key => talk.lines.find(line => line.key === key) || null;
  const missing = () => talk.lines.filter(line => line.kind === 'missing' && !isSettled(line))
    .flatMap(line => pairsFor(line).map(({ from }) => ({ key: line.key, box: from.figma.box })));

  // A part as a line measures it: a divider is the line Figma draws in its box.
  function partOf(board, id, line) {
    const pair = pairById(board, id), drawn = line?.drawn?.[id];
    return pair && drawn ? { ...pair, figma: { ...pair.figma, box: shift(drawn, board) } } : pair;
  }

  // A line as parts to point at: its part, or both parts of its gap, in each
  // of its places.
  function pairsFor(line) {
    const board = active();
    if (!board || !line) return [];
    return placesOf(line).flatMap(({ layers }, place) => {
      const [first, second] = layers.map(id => partOf(board, id, line));
      return first ? [{ from: second || first, to: second ? first : null, line, place }] : [];
    });
  }
  function pairFor(line) {
    const pairs = pairsFor(line);
    return pairs.find(({ place }) => line.key === talk.open && place === talk.place) || pairs[0] || null;
  }
  // The padding of a card is about what is in it, not about the card.
  const partsIn = ({ from, to }) => (to && !relationOf((from.figma || from.built).box, (to.figma || to.built).box) ? [from, to] : [from]);

  // Every line has the number it has in the list: comments on Figma's side, and
  // each open difference on the built side, once for each of its places. The
  // size that is open is shaded, so it needs no pin.
  function buttonsOn(side) {
    const here = active();
    if (!here) return [];
    return talk.lines.flatMap(line => {
      if (side === 'figma') {
        if (!line.number || isOffLine(line)) return [];
        const box = here.layers.find(layer => layer.id === line.layers[0])?.box;
        const at = line.spot ? { x: here.x + Number(line.spot.x), y: here.y + Number(line.spot.y) } : box && { x: box.x + box.width, y: box.y };
        const name = `Comment ${line.number} from ${line.author || 'you'}`;
        return at ? [{ line, place: 0, at, name, text: String(line.number), look: `fd-pin${line.key === talk.open ? ' is-on' : ''}` }] : [];
      }
      if (!isOffLine(line) || isSettled(line) || !here.frame?.built) return [];
      const pairs = pairsFor(line);
      return pairs.filter(({ place }) => !(line.key === talk.open && line.kind === 'size' && place === talk.place)).map(({ from, to, place }) => ({
        line, place, at: dotSpot(line, from, to), text: String(line.number || ''),
        name: `${titleOf(line)}${pairs.length > 1 ? `, place ${place + 1} of ${pairs.length}` : ''}`,
        look: `fd-pin is-off${line.asked ? ' is-asked' : ''}${line.key === over || line.key === talk.open ? ' is-on' : ''}` }));
    });
  }

  // They move and are never made again, so a press on one always counts.
  function paintPins(pane, view) {
    const old = new Map([...pane.pins.children].map(node => [`${node.dataset.line} ${node.dataset.place}`, node]));
    buttonsOn(pane.side).forEach(({ line, place, at, name, text, look }, index) => {
      const key = `${line.key} ${place}`, node = old.get(key) || document.createElement('button');
      old.delete(key);
      if (node.className !== look) node.className = look;
      if (!node.dataset.line) Object.assign(Object.assign(node, { type: 'button' }).dataset, { line: line.key, place });
      if (node.getAttribute('aria-label') !== name) node.setAttribute('aria-label', name);
      if (node.textContent !== text) node.textContent = text;
      node.style.translate = `${view.x + at.x * view.scale}px ${view.y + at.y * view.scale}px`;
      if (pane.pins.children[index] !== node) pane.pins.insertBefore(node, pane.pins.children[index] || null);
    });
    for (const node of old.values()) node.remove();
  }

  const gapsTo = target => gapsFor(picked.from, target, target === picked.to ? picked.line : null);

  function bandsHtml(side, view, { from, to, line }, tone = '') {
    const room = paneSize(side);
    return bandsFor(line, from, to, side).map(({ down, value, off, box }) => {
      const look = tone || (side === 'built' && off ? ' is-off' : '');
      const x = view.x + box.x * view.scale, y = view.y + box.y * view.scale, width = box.width * view.scale, height = box.height * view.scale;
      // The number stays in sight at the end of a band that runs off the pane,
      // and on the edge of a part, clear of what is in it.
      const at = down ? [Math.min(x + width, room.width) - 12, y + (to ? height / 2 : height)] : [x + width / 2, Math.max(y, RULER) + (to ? 12 : 0)];
      // In Swipe only the start of Figma's band is sure to show.
      if (down && side === 'figma' && showing() === 'swipe') at[0] = Math.max(x, RULER) + 48;
      return `<i class="fd-band${to ? '' : ' is-part'}${look}" data-down="${down}" style="left:${x}px;top:${y}px;width:${width}px;height:${height}px"></i>
        <b class="fd-pill is-band${look}" data-down="${down}" style="left:${at[0]}px;top:${at[1]}px">${Number(value)}</b>`;
    }).join('');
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
  function place(side, view) {
    kept.views[viewKey(side)] = view;
    kept.placed = true;
    paint();
  }
  // A view of the reader's own, which lets go of any glide.
  function setView(side, view) {
    cancelAnimationFrame(gliding);
    kept.whole = false;
    place(side, view);
  }

  // Takes the sides on show to where `goal` puts them, in one move. A CSS
  // transition would leave the marks behind: they are in the window's pixels.
  function glide(goal, moving = sides.filter(shown), still = false) {
    cancelAnimationFrame(gliding);
    const moves = (joined() ? moving.slice(0, 1) : moving).map(side => ({ side, room: paneSize(side), from: viewOf(side) }))
      .filter(({ room }) => room.width && room.height)
      .map(move => ({ ...move, to: goal(move.room, move.from) })).filter(move => move.to);
    if (still || docked || !kept.placed || reducedMotion()) {
      for (const { side, to } of moves) place(side, to);
      return;
    }
    const began = performance.now();
    const step = now => {
      const time = Math.min(1, Math.max(0, now - began) / GLIDE_MS);
      for (const { side, room, from, to } of moves) place(side, between(from, to, room, 1 - (1 - time) ** 3));
      if (time < 1 && !signal.aborted) gliding = requestAnimationFrame(step);
    };
    if (moves.length) gliding = requestAnimationFrame(step);
  }

  function fit(only = null, still = false) {
    if (!active()) return;
    glide(room => fitView(active(), room), only && !joined() ? [only] : sides.filter(shown), still);
    kept.whole = true;
  }

  // Both sides go to a line's parts, unless they are already good to see.
  function look(key) {
    const pair = pairFor(lineOf(key));
    if (!pair) return;
    const box = boundsOf(partsIn(pair).flatMap(part => [part.figma?.box, part.built?.box]).filter(Boolean));
    glide((room, view) => {
      const to = lookAt(box, active(), room, view);
      if (to) kept.whole = false;
      return to;
    });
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
    drawTogether();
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
  }

  // ---------- picking and measuring ----------
  function select(next) {
    picked = next;
    drawRead();
    paint();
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
    const { from, line } = picked;
    const target = aimed();
    if (line && (!target || target === picked.to)) {
      if (line.kind === 'missing') return { name: line.label, bad: 'Missing from the page' };
      if (line.kind === 'impact') return { name: line.label, bad: 'Shared component' };
      if (line.kind === 'eye') return { name: line.label, quiet: 'Judged by eye' };
      if (!live) return { name: line.label, rows: [{ name: '', figma: line.figma, built: line.built }] };
    }
    const compared = Boolean(live || from.board.frame?.built);
    const alone = side => (side === 'built' ? 'No match in Figma' : compared ? 'No match in the build' : 'Not compared yet');
    if (!target) {
      const lone = !from.built ? 'figma' : !from.figma ? 'built' : null;
      return { name: from.name, rows: compareSizes(from.figma?.box, from.built?.box), quiet: lone && alone(lone) };
    }
    const { measured, rows } = gapsTo(target);
    const lone = !measured.built ? 'figma' : !measured.figma ? 'built' : null;
    return { name: (target === picked.to && line?.label) || `${from.name} to ${target.name}`, rows,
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
    // A line of the tab says its numbers in the list, so only what you measure
    // yourself is read out here.
    const told = picked && (docked || !picked.line || aimed() !== picked.to);
    const { name = '', rows = [], bad = '', quiet = '' } = told ? reading() : {};
    const comment = !docked && !talk.closed;
    const hint = comment && !told ? (touch ? 'Tap any part to comment on it' : `Click any part to comment on it. Then hold ${ALT} over another to measure between them.`)
      : comment ? '' : touch ? 'Tap a part, then tap another' : `Click a part, then hold ${ALT} over another`;
    const html = `${touch || comment ? '' : `<kbd title="${SHORTCUT_IS_MAC ? 'Option' : 'Alt'}">${ALT}</kbd>`}${name ? `<b>${safe(name)}</b>` : ''}${rows.map(row => rowHtml(row, rows.length === 1)).join('')}${bad ? `<span class="no">${bad}</span>` : ''}${quiet ? `<span class="fd-quiet">${quiet}</span>` : ''}${hint ? `<span class="fd-hint">${hint}</span>` : ''}`;
    if (read.dataset.html === html) return;
    read.dataset.html = html;
    read.innerHTML = html;
  }

  // The line under the pointer, on a canvas (`tell` the list) or in the list.
  function setOver(key, tell = false) {
    if (over === key) return;
    over = key;
    if (tell) onHover(key);
    paint();
  }

  function setAlt(down) {
    if (altDown === down) return;
    altDown = down;
    drawRead();
    paint();
  }

  // The dashed box on the built side stands for the part that is not there.
  function missingAt(side, clientX, clientY) {
    if (side !== 'built') return null;
    const at = panes.built.canvas.getBoundingClientRect(), view = viewOf('built');
    return partAt(missing(), (clientX - at.left - view.x) / view.scale, (clientY - at.top - view.y) / view.scale)?.key || null;
  }

  function press(side, event) {
    const key = !event.altKey && missingAt(side, event.clientX, event.clientY);
    if (key) return onLine(key);
    const pair = hit(side, event.clientX, event.clientY);
    if (!pair) {
      select(null);
      return onEmpty();
    }
    // Beside the running app there is nothing to comment in, so on a touch
    // screen, with no ⌥, the second tap measures from the first.
    const second = event.altKey || (docked && event.pointerType !== 'mouse' && !picked?.to);
    if (second && picked && !same(pair, picked.from)) return select({ from: picked.from, to: pair });
    if (docked) return pickPart(pair);
    if (pair.board !== active()) return onFrame(pair.board.key);
    // A part only the build has is no layer to comment on.
    return pair.id && !talk.closed ? onPart(pair) : pickPart(pair);
  }
  const pickPart = pair => select(same(pair, picked?.from) && !picked.to && !picked.line ? null : { from: pair, to: null });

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
      if (event.target.closest('[data-line]')) return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, event);
      start = { x: event.clientX, y: event.clientY, moved: pointers.size > 1 };
    });
    on('pointermove', event => {
      const last = pointers.get(event.pointerId);
      if (!last) {
        const other = event.target.closest('.fd-ruler, .fd-guide');
        const key = other ? null : event.target.closest('[data-line]')?.dataset.line || (!event.altKey && missingAt(side, event.clientX, event.clientY)) || null;
        const pair = other || key ? null : hit(side, event.clientX, event.clientY);
        canvas.toggleAttribute('data-over', !docked && Boolean(key || pair));
        setOver(key, true);
        if (altDown === event.altKey && (pair ? hover?.side === side && same(pair, hover.pair) : !hover)) return;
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
      setOver(null, true);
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
      else if (event.key === 'Escape' && !docked) {
        select(null);
        onEmpty();
      } else if (event.key === 'Escape' && picked) select(null);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    on('click', event => {
      const pin = event.target.closest('[data-line]');
      if (pin) return void onLine(pin.dataset.line, Number(pin.dataset.place));
      // A pointer drags a guide out; the keyboard puts one in the middle.
      const ruler = event.target.closest('.fd-ruler');
      if (ruler && !event.detail) middleGuide(side, ruler);
    });
  }
  Object.values(panes).forEach(listen);

  // Picking a part puts the caret in its reply, so this works from there too.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Alt' || event.repeat) return;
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
      // Swipe lays one side over the other, so both go to the same spot.
      if (view === 'swipe' && !kept.together) kept.views.both = { ...viewOf('figma') };
      kept.show = view;
      drawShow();
      if (kept.whole || !talk.open) fit(); else { paint(); look(talk.open); }
    } else if (by === 'fit') {
      apart();
      fit();
    } else if (by) {
      for (const side of joined() ? sides.filter(shown).slice(0, 1) : sides.filter(shown)) {
        zoom(side, by === 'in' ? ZOOM : by === 'out' ? 1 / ZOOM : 1 / viewOf(side).scale);
      }
    }
  }, { signal });
  const linked = host.querySelector('.fd-together');
  const drawTogether = () => linked.setAttribute('aria-pressed', String(kept.together));
  linked.addEventListener('click', () => {
    if (docked) {
      kept.together = !kept.together;
      join();
    } else {
      // Both sides start from where they are.
      const { figma, built } = { figma: viewOf('figma'), built: viewOf('built') };
      kept.together = !kept.together;
      kept.views = kept.together ? { both: showing() === 'built' ? built : figma } : { figma: { ...figma }, built: { ...built } };
      paint();
    }
    drawTogether();
  }, { signal });

  function drawShow() {
    host.querySelector('.fd-panes').dataset.show = showing();
    for (const button of host.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === showing()));
    linked.closest('.fd-move').classList.toggle('is-away', showing() === 'swipe');
  }

  // ---------- Swipe ----------
  const swipe = host.querySelector('.fd-swipe');
  function setSwipe(percent) {
    kept.swipe = Math.min(100, Math.max(0, percent));
    const at = Math.round(kept.swipe);
    swipe.parentElement.style.setProperty('--swipe', `${kept.swipe}%`);
    swipe.setAttribute('aria-valuenow', String(at));
    swipe.setAttribute('aria-valuetext', `${at}% Figma, ${100 - at}% built`);
  }
  if (swipe) {
    const drag = event => {
      const { left, width } = swipe.parentElement.getBoundingClientRect();
      if (width) setSwipe(100 * (event.clientX - left) / width);
    };
    swipe.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      swipe.focus({ preventScroll: true });
      swipe.setPointerCapture(event.pointerId);
    }, { signal });
    swipe.addEventListener('pointermove', event => { if (swipe.hasPointerCapture(event.pointerId)) drag(event); }, { signal });
    swipe.addEventListener('keydown', event => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const by = event.shiftKey ? 10 : 2;
      const to = { ArrowLeft: kept.swipe - by, ArrowRight: kept.swipe + by, Home: 0, End: 100 }[event.key];
      if (to == null) return;
      event.preventDefault();
      event.stopPropagation();
      setSwipe(to);
    }, { signal });
    setSwipe(kept.swipe ?? 50);
  }
  const sized = new ResizeObserver(() => { if (kept.whole && !docked) fit(null, true); else paint(); });
  for (const pane of Object.values(panes)) sized.observe(pane.canvas);
  signal.addEventListener('abort', () => { sized.disconnect(); clearTimeout(settling); cancelAnimationFrame(gliding); }, { once: true });
  drawShow();
  drawTogether();
  drawRead();

  return {
    panes, active, setFrames, showBoard, look, pickPart, setOver, whole: () => fit(),
    boards: () => boards,
    setCompact(value) {
      if (compact === value) return;
      compact = value;
      drawShow();
      fit();
    },
    // The lines to draw and the one that is open. What you picked or measured
    // yourself stays until another line opens.
    setLines(next) {
      const { open, place } = talk;
      talk = { ...NO_LINES, ...next };
      if (!docked && (talk.open !== open || talk.place !== place || !picked)) picked = pairFor(lineOf(talk.open));
      else if (picked?.line) picked = { ...picked, line: lineOf(picked.line.key) || picked.line };
      drawRead();
      paint();
    },
    // Beside the running app: the parts of the line that was open in the tab.
    selectLine(line) {
      const pair = pairFor(line);
      if (!pair) return;
      select(pair);
      reveal(pair.from.figma.box);
    },
    revealComment(key) {
      talk = { ...talk, open: key };
      paint();
      const pin = buttonsOn('figma').find(({ line }) => line.key === key);
      if (pin) reveal({ x: pin.at.x - 12, y: pin.at.y - 12, width: 24, height: 24 });
    },
    // The running app's boxes by layer id, from the frame's own corner.
    setLive(boxes) {
      live = boxes;
      const again = pair => pair && (partOf(pair.board, pair.id, picked.line) || pair);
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
  };
}
