// The Design tab's canvases: Figma's frames and the built page on the same
// pixels, moved together, with rulers and guides. Pointing at a part on either
// side outlines it on both, with a second pointer in the same spot, its size and
// the space round it, and the strip under them (design-strip.js) says what is the
// same. design-parts.js reads and pairs the parts. `design-tab.js` puts the
// conversation about each line beside it, hands the lines over with `setLines`,
// and hears through `onLine`, `onPart`, `onFrame` and `onEmpty` what was pressed.
// In the QA browser the built side is the running app itself (`design-dock.js`),
// so there the bench draws Figma and the rulers round the app. It takes the app's
// parts from `setLive`, its pointer from `point` and its presses from `press`, and
// says through `onShow`, `onGuides` and `onPan` what the app should show.
import { fileUrl } from './core.js';
import { bindZoom } from './zoom.js';
import { reducedMotion } from './motion.js';
import { SHORTCUT_IS_MAC } from './shortcuts.js';
import { compareParts, spacesAround } from './design-facts.js';
import { CLOSE, RULER, bandsFor, between, boundsOf, clampScale, dotSpot, fitView, gapsFor, isOff, layOutBoards, lookAt, numberSpot, partAt, relationOf, ticks, zoomAround } from './design-geometry.js';
import { builtParts, designParts, pairSides, partFor } from './design-parts.js';
import { TICK, hintHtml, offName, shortFacts, stripHtml } from './design-strip.js';
import { isOffLine, isSettled, placesOf, titleOf } from './design-talk.js';
import { safe } from './figma-actions.js';

const DRAG = 4;
const PAN = 40;
const ZOOM = 1.25;
const SETTLE = 250;
const GLIDE_MS = 260;
const FADE_MS = 320;
// A label over a part: its height with the space under it, and how wide a letter
// of its numbers and of its words is, and of both in the running app.
const TAG = { room: 21, digit: 7.25, letter: 6.4, app: 6.6 };
// The size of a gap's number, on a picture and in the running app.
const pillSize = text => ({ width: text.length * TAG.digit + 12, height: 18 });
const appPillSize = text => ({ width: text.length * TAG.app + 8, height: 16 });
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

// Where the pointer would be on the side it is not on.
const GHOST = '<svg class="fd-ghost" viewBox="0 0 14 18" width="14" height="18" aria-hidden="true"><path d="M1.5 1.5v12.4l3.4-3 2.2 4.9 2.3-1-2.2-4.8h4.6z"/></svg>';

// Draws only what is new, since most of it is worked out again on every frame.
function draw(node, html) {
  if (node.drawn === html) return false;
  node.drawn = html;
  node.innerHTML = html;
  return true;
}

function paneHtml(side) {
  const name = side === 'figma' ? 'Figma' : 'Built';
  return `<section class="fd-pane" data-side="${side}" aria-label="${name}">
      <header class="fd-cap"><b>${name}</b><span class="fd-cap-end"></span></header>
      <div class="fd-canvas" tabindex="0" role="group" aria-label="${name} canvas. Arrow keys move it, plus and minus zoom, 0 fits the frame.">
        <div class="fd-world"></div>
        <div class="fd-marks" aria-hidden="true"></div>
        <div class="fd-pins"></div>
        ${GHOST}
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

const NO_LINES = { lines: [], open: null, place: 0, fixed: [], closed: false, quiet: false };

export function createBench(host, { runId, signal, sides = ['figma', 'built'], keep = runId, bar = null, onLine = () => {}, onPart = () => {}, onFrame = () => {},
  onEmpty = () => {}, onHover = () => {}, onShow = () => {}, onGuides = () => {}, onPan = () => {} }) {
  // `whole` is set while the canvas shows the whole frame, so it still does
  // once the window changes size.
  const kept = remembered.get(keep) || { show: 'both', swipe: 50, together: true, active: null, views: {}, placed: false, whole: false };
  remembered.set(keep, kept);
  const guides = guidesOf(runId);
  const docked = sides.length === 1;
  const touch = matchMedia('(hover: none)').matches;
  let boards = [];
  let compact = false;
  // The tab's lines: {lines, open, place, fixed, closed, quiet}, where `open` and
  // `fixed` are keys, `place` is which of the open line's places, `fixed` holds
  // what has just been put right, `closed` is a run that takes no more comments,
  // and `quiet` is while the list is shut: nothing is marked until you point.
  let talk = NO_LINES;
  // {from, to, line}: two pairs of parts, and the line they came from.
  let picked = null;
  let hover = null;    // {side, pair}, and in the running app the `node` it is
  let mouse = null;    // {side, clientX, clientY, free} over a canvas, `free` of what lies on it
  let pointer = null;  // {side, x, y, part}: the same in the design's pixels, and the smallest part there
  let over = null;     // the key of the line the pointer is on, here or in the list
  let gliding = 0;
  let live = null;     // the running app's parts, by layer id
  let app = null;      // {node, rulers, view, width, height} of the running app
  let pannedAt = 0;
  let settling = null;
  let shownAt = 'null';
  let altDown = false;
  let framePending = false;

  host.innerHTML = `<div class="fd-panes">${sides.map(paneHtml).join('')}${docked ? '' : swipeHtml()}</div>
    <div class="fd-read" role="status"></div>`;
  const panes = Object.fromEntries(sides.map(side => {
    const root = host.querySelector(`.fd-pane[data-side="${side}"]`);
    const part = name => root.querySelector(`.fd-${name}`);
    return [side, { side, root, canvas: part('canvas'), world: part('world'), marks: part('marks'), pins: part('pins'),
      ghost: part('ghost'), guides: part('guides'), end: part('cap-end'), rulers: [...root.querySelectorAll('.fd-ruler')] }];
  }));
  const tools = bar || panes.figma.end;
  tools.innerHTML = (docked ? '' : viewsHtml()) + togetherHtml() + zoomHtml();
  const read = host.querySelector('.fd-read');
  const life = tools.querySelector('[data-zoom="life"]');

  // ---------- what is on the canvas ----------
  // Always a frame the run links; the ones around it are only scenery.
  const active = () => boards.find(board => board.frame && board.key === kept.active) || boards[0] || null;
  const joined = () => kept.together || docked || kept.show === 'swipe';
  // Each side has its own view, though they mostly move as one: a part further
  // down in the build stays level with Figma's while you are close up on it.
  const viewOf = side => kept.views[side] || { x: RULER, y: RULER, scale: 1 };
  const along = side => (joined() ? sides : [side]);
  const showing = () => {
    if (docked) return 'figma';
    return compact && kept.show === 'both' ? (active()?.frame?.built ? 'built' : 'figma') : kept.show;
  };
  const shown = side => sides.includes(side) && (['both', 'swipe'].includes(showing()) || showing() === side);
  const shift = (box, board) => ({ ...box, x: box.x + board.x, y: box.y + board.y });

  const partsOf = (board, side) => (side === 'figma' ? board.figma : board.built);
  // Beside the running app, an element that is not on its page now is not there to compare.
  const layerOf = part => part.match?.id || part.layer;
  const inApp = part => (part && live && !live[layerOf(part)] ? null : part || null);

  // A part with its match on the other side, where there is one.
  function pairOf(board, side, part) {
    const figma = side === 'figma' ? part : part.match;
    return { board, id: figma?.id || null, name: (figma || part).name, figma, built: inApp(side === 'built' ? part : part.match) };
  }
  function pairById(board, id) {
    const layer = board.figma.find(part => part.id === id);
    return layer ? pairOf(board, 'figma', layer) : null;
  }
  // One that only the running app has is known by its element there.
  const same = (a, b) => Boolean(a && b) && a.board === b.board && a.id === b.id
    && (a.id !== null || (a.built.node || a.built) === (b.built.node || b.built));

  const spotIn = (side, clientX, clientY) => {
    const at = panes[side].canvas.getBoundingClientRect(), view = viewOf(side);
    return { x: (clientX - at.left - view.x) / view.scale, y: (clientY - at.top - view.y) / view.scale };
  };
  // The smallest part at a spot of a canvas, and the pair to show for it.
  function hit(side, clientX, clientY) {
    const { x, y } = spotIn(side, clientX, clientY);
    for (const board of boards) {
      const part = partAt(partsOf(board, side), x, y);
      if (part) return { x, y, part, pair: pairOf(board, side, partFor(part)) };
    }
    return { x, y, part: null, pair: null };
  }

  // The same spot on the other side: as far into the same part, or as far from
  // the frame's corner where nothing round it has a match.
  function opposite({ x, y, part }) {
    let at = part;
    while (at && !at.match) at = at.up;
    if (!at) return { x, y };
    const { box } = at, to = at.match.box;
    // Words start at the same edge, however wide their box is.
    const right = at.kind === 'text' ? Math.min(to.width, x - box.x) : (x - box.x) * to.width / (box.width || 1);
    return { x: to.x + right, y: to.y + (y - box.y) * to.height / (box.height || 1) };
  }

  // What is under the pointer now, which also changes as the canvas moves under it.
  function trace() {
    if (!mouse || !shown(mouse.side)) return;
    const { side, clientX, clientY, free } = mouse;
    const { x, y, part, pair } = hit(side, clientX, clientY);
    pointer = { side, x, y, part };
    if (!free || !pair) hover = null;
    else if (hover?.side !== side || !same(pair, hover.pair)) hover = { side, pair };
  }

  async function readParts(board) {
    const json = path => (path ? fetch(fileUrl(runId, path), { cache: 'no-store', signal })
      .then(response => (response.ok ? response.json() : null)).catch(() => null) : null);
    const { frame } = board;
    const [saved, boxes, looks] = await Promise.all([json(frame.layersFile), json(frame.built?.boxesFile), json(frame.looks?.file)]);
    if (signal.aborted) return;
    const figma = saved?.layers ? designParts(saved.layers, looks?.parts) : [];
    const built = builtParts(Array.isArray(boxes?.elements) ? boxes.elements : []);
    const rest = pairSides(figma, built, frame.matches);
    for (const part of [...figma, ...built]) part.box = shift(part.box, board);
    for (const part of built) part.checked = { box: part.box, look: part.look };
    Object.assign(board, { figma, built, rest });
  }

  // The same pair again, from what has been read since, as `line` measures it.
  function renew(pair, line = null) {
    const board = pair && boards.find(item => item.key === pair.board.key);
    if (!board) return null;
    if (!pair.id) {
      const { node, name } = pair.built, now = live?.[node];
      return now ? onlyInApp(board, { node, name, ...now }) : null;
    }
    return line ? partOf(board, pair.id, line) : pairById(board, pair.id);
  }

  // Draws a new reading of the run, keeping the spot and the selection.
  async function setFrames(frames) {
    const next = layOutBoards(frames);
    const reads = [];
    for (const board of next) {
      Object.assign(board, { figma: [], built: [], rest: { layers: [], elements: [] } });
      if (!board.frame) continue;
      const { readAt, built, looks, matches } = board.frame;
      board.stamp = [readAt, built?.checkedAt, looks?.readAt, matches?.at, board.x, board.y].join('|');
      const old = boards.find(item => item.key === board.key && item.stamp === board.stamp);
      if (old) Object.assign(board, { figma: old.figma, built: old.built, rest: old.rest });
      else reads.push(readParts(board));
    }
    await Promise.all(reads);
    if (signal.aborted) return;
    boards = next;
    hover = null;
    const from = renew(picked?.from, picked?.line);
    picked = from ? { ...picked, from, to: renew(picked.to, picked.line) } : null;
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
      const size = side === 'built' && board.built.find(part => part.layer === board.id)?.checked.box || board;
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
    const picture = () => pane.world.querySelector(`img[data-frame="${CSS.escape(active()?.key || '')}"]`);
    const old = side === 'built' ? picture() : null;
    if (draw(pane.world, html) && old && picture() && old.src !== picture().src) fade(old, picture());
  }

  // A page built again shows through the one before it.
  function fade(old, now) {
    if (reducedMotion()) return;
    panes.built.world.append(old);
    now.decode().catch(() => {})
      .then(() => old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out' }).finished)
      .catch(() => {}).then(() => old.remove());
  }

  // The active frame's guides, on every side.
  function drawBoard() {
    const here = active();
    sides.forEach(drawGuides);
    if (here) onGuides(guides.of(here.key));
  }

  // ---------- drawing what moves ----------
  function paint() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false;
      if (signal.aborted) return;
      trace();
      tellApp();
      drawRead();
      sides.filter(shown).forEach(paintPane);
      paintGhosts();
      if (app?.view && active()) paintRulers(app, app.view, active());
      life.textContent = `${Math.round(viewOf(showing() === 'built' ? 'built' : 'figma').scale * 100)}%`;
    });
  }

  // The part ⌥ is over, or the second part of a pair already picked.
  function aimed() {
    const to = picked && (altDown && hover ? hover.pair : picked.to);
    return to && !same(to, picked.from) ? to : null;
  }
  // The part to say everything about: the one under the pointer, unless ⌥
  // measures to it, or else the one you picked.
  function focused() {
    if (hover) return altDown && aimed() ? null : hover.pair;
    return picked && !aimed() ? picked.from : null;
  }

  // A size or gap on the list is shaded with its number.
  const listed = () => picked?.line?.kind === 'size' && [null, picked.to].includes(aimed());

  // What there is to say about a part, what is off first, and the space round it.
  function about(pair) {
    if (pair.about) return pair.about;
    const { figma, built } = pair, both = figma && built;
    const spaces = both ? spacesAround(figma).filter(({ to }) => inApp(to.match)) : [];
    const rows = [...compareParts(figma || built, built || figma), ...spaces];
    const off = both ? rows.filter(row => row.same === false) : [];
    pair.about = { spaces, off, rows: [...off, ...rows.filter(row => !off.includes(row))] };
    return pair.about;
  }

  function paintPane(side) {
    const pane = panes[side];
    const view = viewOf(side);
    const here = active();
    pane.world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
    pane.canvas.toggleAttribute('data-over', mouse?.side === side && Boolean(hover || over));
    const marks = boards.filter(board => side === 'figma' || board.frame).map(board => `<span class="fd-label${board === here ? ' is-on' : board.frame ? '' : ' is-near'}" style="left:${view.x + board.x * view.scale}px;top:${view.y + board.y * view.scale - 22}px;max-width:${Math.max(24, board.width * view.scale)}px">${safe(board.name)}</span>`);
    const outline = (box, kind) => box && marks.push(`<i class="fd-box ${kind}" style="left:${view.x + box.x * view.scale}px;top:${view.y + box.y * view.scale}px;width:${box.width * view.scale}px;height:${box.height * view.scale}px"></i>`);
    const target = aimed();
    if (side === 'built' && here?.frame?.built) {
      for (const { box } of missing()) outline(box, 'is-missing');
    }
    const hot = over && over !== talk.open ? pairsFor(lineOf(over)) : [];
    for (const pair of hot.flatMap(partsIn)) outline(pair[side]?.box, 'is-hover');
    // What you measure yourself is drawn as a line between two outlines.
    if (listed()) marks.push(bandsHtml(side, view, picked));
    else {
      if (target) outline(target[side]?.box, 'is-to');
      if (picked) outline(picked.from[side]?.box, 'is-from');
      if (target) marks.push(gapsHtml(gapsOn(side, target), view));
    }
    // One set of numbers at a time: these are left out beside another.
    const part = focused(), numbers = part && (hover || !listed());
    if (numbers) marks.push(partHtml(side, view, part, !listed() && !target));
    pane.pins.toggleAttribute('data-faint', Boolean(numbers && part[side]));
    if (side === 'built') {
      for (const pair of talk.fixed.flatMap(key => pairsFor(lineOf(key)))) {
        if (pair.line.kind === 'size') marks.push(bandsHtml(side, view, pair, ' is-good'));
        else for (const each of partsIn(pair)) outline(each.built?.box, 'is-good');
      }
    }
    draw(pane.marks, marks.join(''));
    paintPins(pane, view);
    if (!here) return;
    paintRulers(pane, view, here);
    paintGuides(pane, view, here);
  }

  // Where a part's label goes, the same on both sides: over it, or under it where
  // what is above is too close for a label, or in it where there is no room.
  function seatOf(pair) {
    const showsIn = [...sides.filter(shown).map(side => ({ side, view: viewOf(side), room: paneSize(side) })), ...(app?.view ? [{ side: 'built', view: app.view, room: app }] : [])];
    const boxes = showsIn.filter(({ side }) => pair[side]).map(({ side, view, room }) => {
      const { box } = pair[side], top = view.y + box.y * view.scale;
      return { above: top - TAG.room >= RULER, below: top + (box.height * view.scale) + TAG.room <= room.height, scale: view.scale };
    });
    const tight = key => about(pair).spaces.some(space => space.key === key
      && boxes.some(({ scale }) => Math.min(Number(space.figma), Number(space.built)) * scale < TAG.room));
    const fits = key => boxes.every(box => box[key]);
    if (fits('below') && tight('above') && !tight('below')) return 'below';
    return ['above', 'below'].find(fits) || 'in';
  }

  // A part's label on one side: its size or its type, what is not the same there,
  // and where it starts. The running app's is one line of text.
  function tagOf(side, view, room, pair, spaced) {
    const { rows, spaces, off } = about(pair), { box } = pair[side], seat = seatOf(pair), alone = !pair.figma || !pair.built;
    const says = shortFacts(rows, side), wrong = side === 'built' && off.length ? offName(off) : '';
    if (!says) return null;
    const x = view.x + box.x * view.scale, y = view.y + box.y * view.scale, middle = box.width * view.scale / 2;
    const text = wrong ? `${says}, ${wrong}` : says;
    const wide = room === app ? text.length * TAG.app + 8 : says.length * TAG.digit + (wrong ? wrong.length * TAG.letter + 28 : alone ? 14 : 30);
    // Clear of the line that leaves the middle of a narrow part on that side.
    const crossed = spaced && spaces.some(({ key }) => key === seat) && middle < wide + 12;
    return { says, wrong, text, good: !alone && !off.length, left: Math.max(RULER + 3, Math.min(crossed ? x + middle - 12 - wide : x, room.width - wide - 3)),
      top: seat === 'above' ? y - TAG.room : seat === 'below' ? y + box.height * view.scale + 3 : Math.max(RULER, y) + 3 };
  }

  // A part's outline and label, and the space round it when `spaced`.
  function partHtml(side, view, pair, spaced) {
    const box = pair[side]?.box;
    if (!box) return '';
    const { off } = about(pair), tag = tagOf(side, view, paneSize(side), pair, spaced);
    const look = side === 'built' && off.length ? ' is-off' : '', alone = !pair.figma || !pair.built ? ' is-alone' : '';
    return `<i class="fd-box is-hover${look}${alone}" style="left:${view.x + box.x * view.scale}px;top:${view.y + box.y * view.scale}px;width:${box.width * view.scale}px;height:${box.height * view.scale}px"></i>
      ${spaced ? gapsHtml(spacesOn(side, about(pair)), view) : ''}
      ${tag ? `<b class="fd-pill fd-tag${look}" style="left:${tag.left}px;top:${tag.top}px">${safe(tag.says)}${tag.wrong ? `<span>${safe(tag.wrong)}</span>` : tag.good ? TICK : ''}</b>` : ''}`;
  }

  // The running app draws its own side, as paintPane does here: `now` is about the
  // part under the pointer, and goes from the page as soon as the pointer does.
  function drawnInApp() {
    const { view } = app, target = aimed(), part = focused();
    const kept = { shapes: [], labels: [] }, now = { shapes: [], labels: [] };
    const outline = (to, { built }, dashed = false) => {
      if (built) to.shapes.push({ kind: 'outline', dashed, x: built.box.x, y: built.box.y, width: built.box.width, height: built.box.height });
    };
    const gaps = (to, found) => found.forEach(({ line, off, away }) => {
      const { x1, y1, x2, y2, value } = line, text = String(Math.round(value));
      to.shapes.push({ kind: 'line', x1, y1, x2, y2 });
      to.labels.push({ kind: 'gap', ...numberSpot(line, away, appPillSize(text), view.scale), vertical: x1 === x2, text, off });
    });
    if (picked) outline(kept, picked.from);
    if (target) {
      const to = target === picked.to ? kept : now;
      outline(to, target, true);
      gaps(to, gapsOn('built', target));
    }
    if (part?.built && (hover || !listed())) {
      const spaced = !target && !listed(), tag = tagOf('built', view, app, part, spaced);
      if (!same(part, picked?.from)) outline(now, part);
      if (spaced) gaps(now, spacesOn('built', about(part)));
      if (tag) now.labels.push({ kind: 'tag', x: (tag.left - view.x) / view.scale, y: (tag.top - view.y) / view.scale, text: tag.text, off: Boolean(tag.wrong) });
    }
    return { node: hover?.node || null, kept, now };
  }

  function paintGhosts() {
    for (const { side, ghost } of Object.values(panes)) {
      const away = Boolean(pointer) && pointer.side !== side && showing() !== 'swipe';
      ghost.toggleAttribute('data-on', away);
      if (!away) continue;
      const { x, y } = opposite(pointer), view = viewOf(side);
      ghost.style.translate = `${view.x + x * view.scale}px ${view.y + y * view.scale}px`;
    }
  }

  // ---------- the tab's lines ----------
  const lineOf = key => talk.lines.find(line => line.key === key) || null;
  const missing = () => (talk.quiet ? [] : talk.lines).filter(line => line.kind === 'missing' && !isSettled(line))
    .flatMap(line => pairsFor(line).map(({ from }) => ({ key: line.key, box: from.figma.box })));

  // A part as a line measures it: a divider is the line Figma draws in its box,
  // and the build's side is the element the run mapped, not the words in it.
  function partOf(board, id, line) {
    const pair = pairById(board, id), drawn = line?.drawn?.[id];
    if (!pair) return null;
    const mapped = board.built.find(part => part.layer === id);
    return { ...pair, built: mapped ? inApp(mapped) : pair.built, figma: drawn ? { ...pair.figma, box: shift(drawn, board) } : pair.figma };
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
    if (!here || talk.quiet) return [];
    return talk.lines.flatMap(line => {
      if (side === 'figma') {
        if (!line.number || isOffLine(line)) return [];
        const box = here.figma.find(layer => layer.id === line.layers[0])?.box;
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

  // Each line to draw on one side, and whether its number is off: between what is
  // picked and another part, or round a part.
  function gapsOn(side, target) {
    const { measured, rows } = gapsTo(target);
    return (measured[side] || []).flatMap(line => {
      const row = rows.find(entry => entry.side === line.side);
      return row ? [{ line, off: side === 'built' && isOff(row) }] : [];
    });
  }
  const spacesOn = (side, { spaces, off }) => spaces.filter(space => space.lines[side])
    .map(space => ({ line: space.lines[side], off: side === 'built' && off.includes(space), away: ['above', 'left'].includes(space.key) ? -1 : 1 }));
  // Each gap, as a line from edge to edge with its number on it.
  const gapsHtml = (gaps, view) => gaps.map(({ line, off, away }) => {
    const x = Math.min(line.x1, line.x2) * view.scale + view.x, y = Math.min(line.y1, line.y2) * view.scale + view.y;
    const width = Math.abs(line.x2 - line.x1) * view.scale, height = Math.abs(line.y2 - line.y1) * view.scale;
    const down = line.x1 === line.x2, look = off ? ' is-off' : '', text = String(Math.round(line.value));
    const at = numberSpot(line, away, pillSize(text), view.scale);
    return `<i class="fd-line${look}" style="left:${x}px;top:${y}px;width:${down ? 2 : width}px;height:${down ? height : 2}px"></i>
        <b class="fd-pill${look}" data-down="${down}" style="left:${view.x + at.x * view.scale}px;top:${view.y + at.y * view.scale}px">${text}</b>`;
  }).join('');

  function paintRulers(pane, view, here) {
    const part = (hover?.pair || picked?.from)?.[pane.side]?.box;
    const room = pane.canvas ? paneSize(pane.side) : pane;
    for (const ruler of pane.rulers) {
      const across = ruler.dataset.axis === 'x';
      const [axis, size, edge] = across ? ['x', 'width', 'left'] : ['y', 'height', 'top'];
      const length = room[size];
      const shade = part ? `<i style="${edge}:${view[axis] + part[axis] * view.scale}px;${size}:${part[size] * view.scale}px"></i>` : '';
      draw(ruler.firstElementChild, shade + ticks(view[axis] + here[axis] * view.scale, view.scale, length)
        .map(tick => `<span style="${edge}:${tick.at}px">${tick.value}</span>`).join(''));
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
    kept.views[side] = view;
    kept.placed = true;
    paint();
  }
  // A view of the reader's own, which lets go of any glide.
  function setView(side, view) {
    cancelAnimationFrame(gliding);
    kept.whole = false;
    place(side, view);
  }

  // Takes the sides on show to where `goal` puts them, in one move, and both to
  // the same view while they move together. A CSS transition would leave the
  // marks behind: they are in the window's pixels.
  function glide(goal, moving = sides.filter(shown), still = false) {
    cancelAnimationFrame(gliding);
    const goals = moving.map(side => ({ side, room: paneSize(side), from: viewOf(side) }))
      .filter(({ room }) => room.width && room.height)
      .map(move => ({ ...move, to: goal(move.room, move.from) })).filter(move => move.to);
    const moves = joined() ? goals.slice(0, 1).flatMap(move => sides.map(side => ({ ...move, side, from: viewOf(side) }))) : goals;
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

  // Zooms on a spot of one side, or its middle, and the other side on the same
  // part there. What that leaves the two apart by closes again on the way out.
  function zoom(side, by, x = null, y = null) {
    apart();
    const from = viewOf(side), scale = clampScale(from.scale * by), room = paneSize(side);
    const spot = x == null ? { x: room.width / 2, y: room.height / 2 } : { x, y };
    const next = zoomAround(from, scale, spot.x, spot.y);
    const point = { x: (spot.x - from.x) / from.scale, y: (spot.y - from.y) / from.scale };
    const part = boards.map(board => partAt(partsOf(board, side), point.x, point.y)).find(Boolean);
    for (const each of along(side)) {
      if (each === side || showing() === 'swipe') {
        setView(each, next);
        continue;
      }
      const view = viewOf(each), at = opposite({ ...point, part });
      const to = zoomAround(view, scale, view.x + at.x * view.scale, view.y + at.y * view.scale), keep = Math.min(1, by);
      setView(each, { scale, x: next.x + (to.x - next.x) * keep, y: next.y + (to.y - next.y) * keep });
    }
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
    for (const each of along(side)) {
      const from = viewOf(each);
      setView(each, { ...from, x: from.x + x, y: from.y + y });
    }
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
    paint();
  }

  // The running app is told what to draw, from the canvas's corner, with where the
  // frame's own corner is on it.
  function tellApp() {
    const here = app?.view && active(), shows = JSON.stringify(here ? { left: here.x, top: here.y, ...drawnInApp() } : null);
    if (shows === shownAt) return;
    shownAt = shows;
    onShow(JSON.parse(shows));
  }

  // Why there is only one side to a part.
  const unmatched = (side, { board, figma }) => (side === 'built' ? 'No match in Figma' : live && figma?.match ? 'Not on this page now'
    : board.frame?.built ? 'No match in the build' : 'Not compared yet');

  // The space between two parts, for the strip.
  function gapStrip(target) {
    const { from, line } = picked, { measured, rows } = gapsTo(target);
    const says = !measured.figma && !measured.built ? 'One is only in Figma and the other only in the build'
      : !measured.built ? unmatched('figma', from) : !measured.figma ? unmatched('built', from) : rows.length ? '' : 'No gap: they touch or overlap';
    return { name: (target === picked.to && line?.label) || `${from.name} to ${target.name}`, sides: ['figma', 'built'].filter(side => measured[side]), alone: says && { says },
      rows: rows.map(row => ({ key: row.side, name: row.name || 'Gap', figma: row.figma ?? '', built: row.built ?? '', same: row.figma == null || row.built == null ? null : !isOff(row) })) };
  }

  // Everything about one part, for the strip.
  function partStrip(pair) {
    const { figma, built, id } = pair, lone = !built ? 'figma' : !figma ? 'built' : null, part = figma || built;
    // Claude looked for it and says why there is nothing, or how the two compare.
    const sought = lone && !live && part.why;
    return { name: pair.name, code: figma && built && { name: built.name, selector: built.selector }, rows: about(pair).rows, sides: ['figma', 'built'].filter(side => pair[side]),
      alone: lone && (sought ? { says: lone === 'figma' ? 'Only in Figma' : 'Only in the build', tone: 'no' } : { says: unmatched(lone, pair) }),
      note: sought || (!lone && part.by === 'claude' && part.why) || (built && figma && !figma.look ? 'Fonts and colours not read yet' : ''),
      action: !docked && id && talk.quiet && !talk.closed && same(pair, picked?.from) ? { act: 'comment', text: 'Comment on this' } : null };
  }

  function drawRead() {
    const part = focused(), target = aimed();
    draw(read, part ? stripHtml(partStrip(part)) : target ? stripHtml(gapStrip(target))
      : hintHtml(touch ? 'Tap a part to compare it on both sides.' : `Point at a part to compare it on both sides. Click to keep it, then hold ${ALT} over another to measure between them.`));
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
    paint();
  }

  // The dashed box on the built side stands for the part that is not there.
  function missingAt(side, clientX, clientY) {
    if (side !== 'built') return null;
    const { x, y } = spotIn('built', clientX, clientY);
    return partAt(missing(), x, y)?.key || null;
  }

  function press(side, event) {
    const key = !event.altKey && missingAt(side, event.clientX, event.clientY);
    if (key) return onLine(key);
    const { pair } = hit(side, event.clientX, event.clientY);
    if (!pair) {
      select(null);
      return onEmpty();
    }
    // Beside the running app there is nothing to comment in, so on a touch
    // screen, with no ⌥, the second tap measures from the first.
    const second = event.altKey || (docked && event.pointerType !== 'mouse' && !picked?.to);
    if (docked || (second && picked && !same(pair, picked.from))) return pickPart(pair, second);
    if (pair.board !== active()) return onFrame(pair.board.key);
    // A part only the build has is no layer to comment on.
    return pair.id && !talk.closed && !talk.quiet ? onPart(pair) : pickPart(pair);
  }
  // `second` measures to it from the part already picked.
  function pickPart(pair, second = false) {
    if (second && picked && !same(pair, picked.from)) select({ from: picked.from, to: pair });
    else select(same(pair, picked?.from) && !picked.to && !picked.line ? null : { from: pair, to: null });
  }

  function listen(pane) {
    const { canvas, side } = pane;
    let moved = false;
    const on = (type, handler) => canvas.addEventListener(type, handler, { signal });
    const pointers = bindZoom(canvas, {
      signal, meta: true, scale: () => viewOf(side).scale, factor: dy => Math.exp(-dy / 180),
      zoomBy(by, point, dx, dy) {
        const at = canvas.getBoundingClientRect();
        zoom(side, by, point.clientX - at.left, point.clientY - at.top);
        if (dx || dy) pan(side, dx, dy);
      },
      scroll(event, dx, dy) {
        const sideways = event.shiftKey && !dx;
        pan(side, sideways ? -dy : -dx, sideways ? 0 : -dy);
      },
    });
    // Orc.app reads a sideways wheel as going back, so it stops here.
    on('wheel', event => event.stopPropagation());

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
      pointers.down(event);
      moved = pointers.count > 1;
    });
    on('pointermove', event => {
      if (!pointers.count) {
        const other = event.target.closest('.fd-ruler, .fd-guide');
        const key = other ? null : event.target.closest('[data-line]')?.dataset.line || (!event.altKey && missingAt(side, event.clientX, event.clientY)) || null;
        setOver(key, true);
        altDown = event.altKey;
        mouse = other ? null : { side, clientX: event.clientX, clientY: event.clientY, free: !key };
        if (other) hover = pointer = null;
        paint();
        return;
      }
      const last = pointers.move(event, moved ? 0 : DRAG);
      if (!last && pointers.count === 1) return;
      moved = true;
      // The canvas moves with the pointer, so it stays on the same part.
      mouse = null;
      canvas.dataset.dragging = '';
      if (last) pan(side, event.clientX - last.clientX, event.clientY - last.clientY);
    });
    const lift = event => {
      if (!pointers.up(event)) return;
      if (event.type === 'pointerup' && !moved && event.button === 0) press(side, event);
      if (pointers.count) return;
      delete canvas.dataset.dragging;
      if (event.pointerType === 'mouse') mouse = { side, clientX: event.clientX, clientY: event.clientY, free: true };
    };
    on('pointerup', lift);
    on('pointercancel', lift);
    on('lostpointercapture', lift);
    on('pointerleave', () => {
      setOver(null, true);
      hover = mouse = pointer = null;
      paint();
    });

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
    if (event.key !== 'Alt' || event.repeat || !picked || !hover) return;
    // Alt alone opens the menu bar on Windows.
    event.preventDefault();
    setAlt(true);
  }, { signal });
  document.addEventListener('keyup', event => {
    if (event.key === 'Alt') setAlt(false);
  }, { signal });
  // The key can come up while another window has the keyboard.
  window.addEventListener('blur', () => setAlt(false), { signal });

  read.addEventListener('click', event => {
    if (event.target.closest('[data-strip="comment"]') && picked) onPart(picked.from);
  }, { signal });
  tools.addEventListener('click', event => {
    const view = event.target.closest('[data-view]')?.dataset.view;
    const by = event.target.closest('[data-zoom]')?.dataset.zoom;
    if (view) {
      // Swipe lays one side over the other, so both go to the same spot.
      if (view === 'swipe') kept.views.built = { ...viewOf('figma') };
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
  const linked = tools.querySelector('.fd-together');
  const drawTogether = () => linked.setAttribute('aria-pressed', String(kept.together));
  linked.addEventListener('click', () => {
    kept.together = !kept.together;
    if (docked) join();
    else if (kept.together) {
      // Both go where the one on show is.
      const view = viewOf(showing() === 'built' ? 'built' : 'figma');
      kept.views = { figma: { ...view }, built: { ...view } };
      paint();
    }
    drawTogether();
  }, { signal });

  function drawShow() {
    host.querySelector('.fd-panes').dataset.show = showing();
    for (const button of tools.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === showing()));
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
  const onlyInApp = (board, { node, name, look, ...box }) => ({ board, id: null, name, figma: null,
    built: { node, name, look, kind: 'box', box: shift(box, board) } });
  // The part of the running app the pointer is on, or the words in it where it is on
  // those. One that Figma has no layer for is the build's alone.
  function partInApp(board, { node, x, y, part: { layer, words, name, look, box } }) {
    const says = words && pairById(board, words);
    if (says?.built && partAt([says.built], board.x + x, board.y + y)) return says;
    return (layer && pairById(board, layer)) || onlyInApp(board, { node, name, look, ...box });
  }

  const sized = new ResizeObserver(() => { if (kept.whole && !docked) fit(null, true); else paint(); });
  for (const pane of Object.values(panes)) sized.observe(pane.canvas);
  signal.addEventListener('abort', () => { sized.disconnect(); clearTimeout(settling); cancelAnimationFrame(gliding); }, { once: true });
  drawShow();
  drawTogether();
  drawRead();

  return {
    panes, active, setFrames, showBoard, look, setOver, whole: () => fit(),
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
      else if (picked?.line) picked = pairFor(lineOf(picked.line.key)) || picked;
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
    // The parts of the running app by layer id, as boxes from the frame's own
    // corner with how each one looks, or null for what the last check read. What was
    // picked there and has no layer is by its node.
    setLive(parts) {
      live = parts;
      const board = active();
      for (const part of board?.built || []) {
        const now = live?.[layerOf(part)];
        // The words in an element have a box of their own.
        part.box = now ? shift(part.tag === '#text' && now.words || now, board) : part.checked.box;
        part.look = now?.look || part.checked.look;
      }
      hover = hover?.side === 'built' ? { ...hover, pair: renew(hover.pair) || hover.pair } : null;
      const from = renew(picked?.from, picked?.line);
      picked = from ? { ...picked, from, to: renew(picked.to, picked.line) } : null;
      // A page that loaded again has forgotten what it showed.
      shownAt = '';
      paint();
    },
    // The pointer there, as {x, y, part, node}, from the frame's corner. It can be
    // over Figma before the app says that it left.
    point(at) {
      const board = active();
      if (!board || (!at && mouse)) return;
      hover = pointer = null;
      if (at) {
        const x = board.x + at.x, y = board.y + at.y;
        hover = { side: 'built', node: at.node, pair: partInApp(board, at) };
        pointer = { side: 'built', x, y, part: partAt(board.built.filter(part => part.match && inApp(part)), x, y) };
      }
      paint();
    },
    // A press there picks the part under it, as one here does.
    press({ alt, at }) {
      if (active()) pickPart(partInApp(active(), at), alt);
    },
    // ⌥ pressed or let go there.
    setAlt,
    guides: () => (active() ? guides.of(active().key) : { x: [], y: [] }),
    // How the running app finds each part of the frame: {layer id: selector}, and
    // which of those are the words in what it finds.
    selectors() {
      const matched = (active()?.built || []).filter(part => layerOf(part));
      return { layers: Object.fromEntries(matched.map(part => [layerOf(part), part.selector])), words: matched.filter(part => part.tag === '#text').map(layerOf) };
    },
    // What Orc could not match on this frame, from its own corner.
    rest() {
      const board = active();
      return { layers: board.rest.layers.map(({ id, box }) => ({ id, x: box.x - board.x, y: box.y - board.y, width: box.width, height: box.height })),
        elements: board.rest.elements.map(({ id }) => id) };
    },
    // Whether the running app is laid out other than when the run checked it.
    changedSince: () => Boolean(live && active()?.built.some(part => part.layer && (!inApp(part)
      || ['x', 'y', 'width', 'height'].some(key => Math.abs(part.box[key] - part.checked.box[key]) > CLOSE)))),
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
