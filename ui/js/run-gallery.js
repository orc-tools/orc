// The gallery (#run-gallery): the pictures of past runs. A run with nothing to
// look at stays out. They hang as one wall, newest first, or as a timeline for
// each project, which goes back in time to the left. The names along the top
// show one project alone (#run-gallery/<project>), and one search covers them
// all. A picture opens large, with Open run beside it.
import { clockTime, runShotManifest } from './assets-state.js';
import { dateStamp, esc, runCreated, runs, runsLoaded, sidebarFoldLeft, stampInSentence } from './core.js';
import { queryRank, runActivity, runProject, runProjectPath, sidebarRunTitle } from './filters.js';
import { galleryComputers, gallerySnapshot, linkedId, watchGallery } from './linked-runs.js';
import { reducedMotion } from './motion.js';
import { threadSources } from './plugin-threads.js';
import { openPairs, pairsChanged, pairsFit } from './picture-pairs.js';
import { contentResult, onContentResults, readAllContent, retainContentResults } from './run-content-search.js';
import { galleryMovie, pictureCover, playIcon, previewPictures, runPictures, starIcon, starsByRun, toggleRunStar } from './run-pictures.js';
import { isOrchestrationWorker } from './run-presentation.js';
import { buildProjectCatalog } from './search-filters.js';

const ROUTE = 'run-gallery';
// How far past the screen pictures are read, so a scroll meets them drawn.
const AHEAD = 900;
// Runs with pictures read each way while one is open large.
const AROUND = 3;
// The target column width and the gap round each picture. A phone has two.
const COLUMN = 270, GAP = 14, PHONE_GAP = 8;
// Uneven widths stagger even identical screenshots without cropping them.
const COLUMN_WEIGHTS = [14, 8, 11, 6, 10];
// A tile's width for its height. A wider or taller picture is cropped to fill
// it, and one still to be read takes the shape most of them have.
const NARROWEST = .5, WIDEST = 3.2, GUESS = 1.78;
// A timeline's pictures are this tall, up to these when it is on its own, and
// this wide at most for that. The rest is its name above and its dates below.
const TALL = 210, PHONE_TALL = 160, TALLEST = 440, WIDEST_ALONG = 2.2;
const LANE_HEAD = 44, LANE_FOOT = 58;
const LAYOUT_KEY = 'orcGalleryLayout';
const icon = paths => `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const WALL = icon('<rect x="4" y="4" width="6.5" height="9"/><rect x="4" y="17" width="6.5" height="3"/><rect x="14.5" y="4" width="5.5" height="3.5"/><rect x="14.5" y="11.5" width="5.5" height="8.5"/>');
const TIMELINE = icon('<rect x="4" y="4" width="6.5" height="8"/><rect x="14.5" y="4" width="5.5" height="8"/><path d="M3 18h18M7 16v4M17 16v4"/>');
const SEARCH = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';

let host = null;
let heading, search, favourite, projectNav, layouts, body, board, lanesEl, status;
let shown = false;
let project = '';             // The key of the one project shown, or '' for them all.
let query = '', favourites = false;
let order = [];               // Project keys, settled as the page opens so no name moves under a press.
let names = new Map();        // Project key -> its name.
let list = [];                // The runs on the wall, newest first.
let showing = '';             // What picked them. A change starts the wall again from the top.
let stars = new Map();
let scrolled = null;            // Where the page stood when it was left.
let goBack = null;            // Where to put it back to, once it is on screen.
let timeline = false;
try { timeline = localStorage.getItem(LAYOUT_KEY) === 'timeline'; } catch {}
const tiles = new Map();      // run id -> tile
const manifests = new Map();
const broken = new Set();     // Addresses that failed to load.

let computers = [], byId = new Map(), owners = new Map();
const runById = id => byId.get(id);
function runHash(id) {
  const run = runById(id);
  if (run?.thread) return run.thread.href;
  const owner = owners.get(run?.owner);
  return '#' + encodeURIComponent(owner ? linkedId(owner.peerId || owner.id, run.originalId) : id);
}

// Amp's own list supplies a result only when its normal status checks have
// already found one. Never page through threads or open chats for Gallery.
function galleryRows() {
  computers = galleryComputers();
  owners = new Map(computers.map(item => [item.id, item]));
  const rows = runs.filter(run => inGallery(run) && hasPicture(run));
  for (const item of computers) {
    if (item.current) continue;
    for (const row of gallerySnapshot(item.id)) if (inGallery(row) && hasPicture(row)) rows.push(row);
  }
  for (const source of threadSources()) {
    for (const row of source.rows) {
      if (!row.thread.galleryImage || !row.thread.href) continue;
      rows.push({ ...row, id: '@' + source.plugin + ':' + row.id, mtime: row.thread.started || row.mtime });
    }
  }
  byId = new Map(rows.map(row => [row.id, row]));
  if (remotePreview && previewSource(runById(remotePreview.id)) !== remotePreview.source) {
    remotePreview.dialog.close();
    remotePreview = null;
    previewing = '';
  }
  for (const id of tiles.keys()) {
    if (!byId.has(id)) {
      tiles.get(id).el.remove();
      tiles.delete(id);
      manifests.delete(id);
    }
  }
  return rows;
}
const hashFor = key => `#${ROUTE}${key ? `/${encodeURIComponent(key)}` : ''}`;
const inGallery = run => !run.pending && !isOrchestrationWorker(run.meta);
const localCapture = run => !run.owner && !run.thread && !run.meta?.remote;
// Its file list says whether a run has anything to look at, before a read.
const pictured = new WeakMap();
function hasPicture(run) {
  const { files } = run;
  if (!files) return false;
  if (!pictured.has(files)) {
    pictured.set(files, run.owner
      ? runPictures(run, manifests, { computer: owners.get(run.owner), gallery: true }).length > 0
      : files.some(({ path, size }) => path === 'shots/manifest.json' || (size && galleryMovie(path))));
  }
  return pictured.get(files);
}
const coverUrl = asset => asset?.poster || asset?.url;
const coverVersion = asset => asset?.poster ? JSON.stringify([asset.url, asset.poster]) : asset?.url;
function picturesOf(run) {
  const pictures = run.thread
    ? [{ path: 'cover', title: run.meta.title, url: run.thread.galleryImage }]
    : runPictures(run, manifests, { computer: owners.get(run.owner), gallery: true });
  return pictures.filter(asset => !broken.has(coverUrl(asset)));
}

// Include every versioned URL because the dialog can step to another picture.
function previewSource(run) {
  return run && JSON.stringify([runHash(run.id), picturesOf(run).map(item => item.url)]);
}

// A star says which picture a run is known by. Else it is the first one that
// keeps still.
function coverOf(run, pictures = picturesOf(run)) {
  const starred = stars.get(run.id);
  return pictureCover(pictures, ({ path }) => starred?.has(path));
}

// Puts `nodes` in `parent`, moving only what is out of place: a tile taken out
// and put back loses the focus.
function arrange(parent, nodes) {
  const wanted = new Set(nodes);
  for (const child of [...parent.children]) if (!wanted.has(child)) child.remove();
  nodes.forEach((node, index) => {
    if (parent.children[index] !== node) parent.insertBefore(node, parent.children[index] || null);
  });
}

// ---------- tiles ----------
const shell = document.createElement('li');
shell.className = 'rg-tile';
shell.innerHTML = `<a class="rg-open" data-track="Open picture" tabindex="-1"><span class="rg-art"></span><span class="rg-words"><strong></strong><small></small></span></a>
  <button type="button" class="rg-star" data-track="Favourite run" tabindex="-1">${starIcon}</button><span class="rg-day" aria-hidden="true"></span>`;

function newTile(id) {
  const el = shell.cloneNode(true);
  el.dataset.id = id;
  const [open, star, day] = el.children;
  // `column` holds a tile where it was first seen, and `ratio` is its shape.
  const tile = { id, el, open, star, day, art: open.firstElementChild, drawn: null, column: null, ratio: 0 };
  tiles.set(id, tile);
  return tile;
}

// What a tile's picture comes from. It is read again when that changes.
const madeFrom = run => JSON.stringify([
  owners.get(run.owner)?.href, run.thread?.galleryImage,
  (run.files || []).filter(({ path }) => path === 'shots/manifest.json' || path.startsWith('media/') || path.startsWith('shots/after/') || galleryMovie(path)).map(({ path, size, mtime }) => [path, size, mtime]),
  [...(stars.get(run.id) || [])],
]);

function drawTile(run) {
  const tile = tiles.get(run.id) || newTile(run.id);
  const title = sidebarRunTitle(run), starred = stars.has(run.id);
  const source = owners.get(run.owner)?.name || run.thread?.source;
  // One project alone has its name above the wall already, and so has a timeline.
  const from = timeline || (!query && project) ? '' : names.get(runProject(run).key);
  const about = [from, source, stampInSentence(new Date(runCreated(run) * 1000))].filter(Boolean).join(' · ');
  const href = runHash(run.id);
  if (tile.open.getAttribute('href') !== href) tile.open.setAttribute('href', href);
  if (tile.title !== title || tile.about !== about || tile.starred !== starred) {
    Object.assign(tile, { title, about, starred });
    tile.open.querySelector('strong').textContent = title;
    tile.open.querySelector('small').textContent = about;
    tile.open.setAttribute('aria-label', `${title}, ${about}`);
    tile.star.setAttribute('aria-label', `Favourite ${title}`);
    tile.star.setAttribute('aria-pressed', String(starred));
  }
  const files = madeFrom(run);
  if (tile.from !== files) {
    tile.from = files;
    if ((run.thread || run.owner) && tile.drawn && tile.drawn !== coverVersion(coverOf(run))) {
      tile.drawn = null;
      tile.art.replaceChildren();
    }
    tile.wanted = true;
    if (!tile.drawn) {
      tile.drawn = null;
      tile.el.dataset.state = 'waiting';
    }
  }
  return tile;
}

// Every picture it named has been tried and none would load.
function isBlank(run) {
  const tile = tiles.get(run.id);
  return tile?.drawn === '' && tile.from === madeFrom(run);
}

async function readPictures(run) {
  if (!run.owner && !run.thread) await runShotManifest(run, manifests).promise;
  return picturesOf(run);
}

// Draws the run's cover once its tile comes near.
// A slow computer gets three visible requests at most. Amp shares one
// account, so it reads a single picture at a time.
const pendingCovers = new Map();
async function fill(tile) {
  tile.wanted = false;
  const { from } = tile, run = runById(tile.id);
  if (!run) return;
  const lane = run.thread ? 'thread' : run.owner;
  if (lane) {
    const busy = [...pendingCovers.values()].filter(load => load.lane === lane).length;
    if (busy >= (run.thread ? 1 : 3)) {
      tile.wanted = true;
      return;
    }
  }
  const pictures = lane ? picturesOf(run) : await readPictures(run);
  if (tile.from !== from) return;
  const cover = coverOf(run, pictures);
  if (tile.drawn === (coverVersion(cover) || '')) return;
  if (!cover) {
    tile.drawn = '';
    stale = true;
    near();
    return;
  }
  const still = !cover.video || cover.poster;
  const media = document.createElement(still ? 'img' : 'video');
  let timer;
  const finished = () => {
    if (!lane) return;
    clearTimeout(timer);
    media.onload = media.onerror = null;
    pendingCovers.delete(tile);
    near();
  };
  const ready = (width, height) => {
    finished();
    if (tile.from !== from) return;
    const ratio = Math.max(NARROWEST, Math.min(WIDEST, width / height || GUESS));
    if (tile.ratio !== ratio) {
      tile.ratio = ratio;
      loose = true;
    }
    tile.drawn = coverVersion(cover);
    tile.el.dataset.state = 'picture';
    tile.art.replaceChildren(media);
    if (cover.video) {
      tile.art.insertAdjacentHTML('beforeend', `<span class="rg-clip">${playIcon}<span></span></span>`);
      if (!lane) sayLength(tile.art.querySelector('.rg-clip span'), still ? null : media, cover.url);
    }
    near();
  };
  media.onerror = () => {
    finished();
    broken.add(coverUrl(cover));
    if (tile.from === from) { tile.wanted = true; near(); }
  };
  if (still) {
    media.alt = '';
    media.decoding = 'async';
    media.draggable = false;
    media.onload = () => ready(media.naturalWidth, media.naturalHeight);
    if (lane) {
      const cancel = () => {
        finished();
        media.removeAttribute('src');
        tile.wanted = true;
      };
      pendingCovers.set(tile, { lane, from, cancel });
      timer = setTimeout(() => {
        broken.add(coverUrl(cover));
        cancel();
      }, 15000);
    }
    media.src = coverUrl(cover);
    return;
  }
  Object.assign(media, { muted: true, playsInline: true, preload: 'metadata' });
  media.onloadedmetadata = () => ready(media.videoWidth, media.videoHeight);
  // WebKit undoes a seek made before the first frame is painted.
  media.onloadeddata = () => { if (Number.isFinite(media.duration)) media.currentTime = Math.min(1, media.duration / 4); };
  media.src = cover.url;
}

function sayLength(text, clip, url) {
  // WebKit can first give a length of next to nothing, and the real one after.
  const say = ({ duration }) => {
    if (!Number.isFinite(duration) || duration < .5) return false;
    text.textContent = clockTime(duration);
    return true;
  };
  const video = clip || Object.assign(document.createElement('video'), { preload: 'metadata', muted: true });
  const release = () => { if (!clip) video.removeAttribute('src'); };
  if (clip && say(clip)) return;
  video.addEventListener(clip ? 'durationchange' : 'loadedmetadata', function heard() {
    if (say(video)) release();
    else video.addEventListener('durationchange', heard, { once: true });
  }, { once: true });
  if (!clip) video.src = url;
}

// ---------- the wall ----------
// Each run goes to the shortest column, newest first. Places come from the
// pictures' shapes alone, so only the tiles near the screen are in the page and
// thousands of runs scroll like a few.
// On a timeline `lane` stands in for the column, and `right` is how far back a
// picture is from the newest: one that finds its shape only moves older ones.
const places = new Map();     // run id -> { index, column, left, top, width, height } or { index, of, lane, right, day, dawn, top, width, height }
let columns = 0;
let stop = '';                // The run Tab lands on. Its tile is always in the page.
let round = 0;                // Counts the lists drawn: a tile is brought up to date once in each.
let looking = 0, loose = false, stale = false;
let room = 0;                 // The width there is, side to side.
const lanes = new Map();      // Project key -> its timeline, while it is shown.

function near() {
  if (!looking) looking = requestAnimationFrame(() => { looking = 0; lookNear(); });
}
// How far a place on a timeline is from the left of the screen.
const across = ({ lane, right, width }) => (lane.wide > room ? room - lane.track.scrollLeft : lane.wide) - right - width;
const onScreen = (at, ahead = 0) =>
  at.top < body.scrollTop + body.clientHeight + ahead && at.top + at.height > body.scrollTop - ahead
  && (!at.lane || (across(at) < room + ahead && across(at) + at.width > -ahead));

function lookNear() {
  if (!shown || document.hidden) return;
  if (stale) return draw();
  if (loose) place();
  // Only a page that is laid out can be put back to where it stood.
  if (goBack && !loose) {
    body.scrollTop = goBack.top;
    for (const [key, left] of goBack.lanes) if (lanes.has(key)) lanes.get(key).track.scrollLeft = left;
    goBack = null;
  }
  mount();
  const seen = tile => places.has(tile.id) && onScreen(places.get(tile.id));
  for (const [tile, load] of pendingCovers) if (load.from !== tile.from || !seen(tile)) load.cancel();
  for (const el of body.querySelectorAll('.rg-tile')) {
    const tile = tiles.get(el.dataset.id), run = runById(tile.id);
    if (!tile.wanted || pendingCovers.has(tile)) continue;
    if ((!run.owner && !run.thread) || seen(tile)) fill(tile);
  }
}

// What stays still while other pictures arrive or find their shape: the one in
// use, or else the first on screen that `next` still has, once the wall is
// scrolled.
function heldRun(next) {
  const used = previewing || document.activeElement?.closest('.rg-tile')?.dataset.id;
  if (places.has(used) && onScreen(places.get(used))) return used;
  if (!body.scrollTop) return '';
  const kept = next === list ? places : new Set(next.map(({ id }) => id));
  return list.find(({ id }) => kept.has(id) && places.has(id) && onScreen(places.get(id)))?.id;
}

// Works out every place again. A tile already seen keeps its column, so it only
// moves up or down as the ones above it change. `next` is the new list.
function place(next = list) {
  const held = heldRun(next), was = places.get(held), along = timeline ? heldAlong(next) : [];
  // The run list folds away as this page opens. Laid out for the width that
  // leaves, the wall is drawn once and not again at every width on the way.
  room = body.clientWidth && Math.round(body.clientWidth + sidebarFoldLeft());
  list = next;
  places.clear();
  loose = !room;
  if (loose) return;
  const side = parseFloat(getComputedStyle(host).getPropertyValue('--rg-side'));
  if (timeline) placeAlong(side);
  else placeColumns(room - side * 2);
  for (const [lane, id, right] of along) if (places.has(id)) lane.track.scrollLeft -= places.get(id).right - right;
  const now = places.get(held);
  // Even an unchanged scroll position, set again, stops a flick in WebKit.
  if (was && now && was.top !== now.top) body.scrollTop += now.top - was.top;
  mount();
}

function placeColumns(room) {
  const gap = room < 600 ? PHONE_GAP : GAP;
  const count = Math.max(2, Math.floor((room + gap) / (COLUMN + gap)));
  if (count !== columns) {
    columns = count;
    for (const tile of tiles.values()) tile.column = null;
  }
  const shares = [0], feet = Array(count).fill(0);
  for (let i = 0; i < count; i++) shares.push(shares[i] + COLUMN_WEIGHTS[i % COLUMN_WEIGHTS.length]);
  const unit = (room - gap * (count - 1)) / shares[count];
  const edges = shares.map((share, i) => Math.round(share * unit) + i * gap);
  list.forEach(({ id }, index) => {
    const tile = tiles.get(id);
    const column = tile?.column ?? feet.indexOf(Math.min(...feet));
    const left = edges[column], width = edges[column + 1] - gap - left;
    const height = Math.round(width / (tile?.ratio || GUESS));
    places.set(id, { index, column, left, top: feet[column], width, height });
    feet[column] += height + gap;
  });
  board.style.height = `${Math.max(0, Math.max(...feet) - gap)}px`;
}

// ---------- the timelines ----------
// Each project's pictures side by side, oldest on the left. A timeline opens at
// its newest, on the right.
function newLane(key) {
  const el = document.createElement('section');
  el.className = 'rg-lane';
  el.innerHTML = `<header><h3><a tabindex="-1" data-track="Show project"></a></h3><small></small>
    <button type="button" tabindex="-1" data-by="-1" aria-label="Earlier" title="Earlier">${icon('<path d="m15 6-6 6 6 6"/>')}</button><button type="button" tabindex="-1" data-by="1" aria-label="Later" title="Later">${icon('<path d="m9 6 6 6-6 6"/>')}</button></header>
    <div class="rg-track" tabindex="-1"><ul role="list"></ul></div>`;
  const track = el.querySelector('.rg-track');
  const lane = { key, el, track, line: track.firstElementChild, name: el.querySelector('a'), count: el.querySelector('small'), steps: [...el.querySelectorAll('button')], wide: 0 };
  lane.name.href = hashFor(key);
  for (const step of lane.steps) {
    step.onclick = () => track.scrollBy({ left: step.dataset.by * room * .8, behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
  track.addEventListener('scroll', near, { passive: true });
  lanes.set(key, lane);
  return lane;
}

// The picture that stays still along each timeline that has been scrolled.
function heldAlong(next) {
  const kept = new Set(next.map(({ id }) => id)), found = new Map();
  const used = previewing || document.activeElement?.closest('.rg-tile')?.dataset.id;
  for (const [id, at] of places) {
    if (!at.lane?.track.scrollLeft || !kept.has(id) || (found.has(at.lane) && id !== used) || !onScreen(at)) continue;
    found.set(at.lane, [at.lane, id, at.right]);
  }
  return [...found.values()];
}

const dayName = date => {
  const today = new Date(), day = date.toDateString();
  if (day === today.toDateString()) return 'Today';
  if (day === new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).toDateString()) return 'Yesterday';
  return dateStamp(date, { withYear: date.getFullYear() !== today.getFullYear() }).split(' at ')[0];
};

function placeAlong(side) {
  const gap = room < 600 ? PHONE_GAP : GAP, foot = LANE_HEAD + LANE_FOOT;
  const usual = room < 600 ? PHONE_TALL : TALL;
  const alone = project && !query;
  const tall = alone ? Math.max(usual, Math.min(TALLEST, body.clientHeight - foot - 24, Math.round(room / GUESS / 1.7))) : usual;
  const rows = new Map();
  for (const run of list) {
    const { key } = runProject(run);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push(run);
  }
  for (const [key, { el }] of lanes) if (!rows.has(key)) { el.remove(); lanes.delete(key); }
  let top = 0;
  for (const [key, row] of rows) {
    const lane = lanes.get(key) || newLane(key);
    let right = side;
    // From the newest back.
    for (let at = row.length - 1; at >= 0; at--) {
      const { id } = row[at], width = Math.round(tall * Math.min(WIDEST_ALONG, tiles.get(id)?.ratio || GUESS));
      // The first picture of each day says which it is, and the rest the time.
      const made = new Date(runCreated(row[at]) * 1000), day = dayName(made);
      const before = row[at - 1] && dayName(new Date(runCreated(row[at - 1]) * 1000));
      places.set(id, { index: at, of: row.length, lane, right, day: day === before ? dateStamp(made).split(' at ')[1] : day, dawn: day !== before, top: top + LANE_HEAD, width, height: tall });
      right += width + gap;
    }
    lane.wide = right - gap + side;
    lane.name.textContent = names.get(key);
    lane.count.textContent = `${row.length} ${row.length === 1 ? 'picture' : 'pictures'}`;
    lane.line.setAttribute('aria-label', `${names.get(key)}, oldest first`);
    lane.line.style.width = `${lane.wide}px`;
    lane.el.style.height = `${tall + foot}px`;
    top += tall + foot;
  }
  arrange(lanesEl, [...rows.keys()].map(key => lanes.get(key).el));
}

function mount() {
  if (!places.has(stop)) stop = first();
  const nodes = [], along = new Map([...lanes.values()].map(lane => [lane, []]));
  // Which ones first: asking after a tile has moved lays the page out again.
  for (const run of list.filter(({ id }) => places.has(id) && (id === stop || onScreen(places.get(id), AHEAD)))) {
    const at = places.get(run.id);
    let tile = tiles.get(run.id);
    if (tile?.round !== round) {
      tile = drawTile(run);
      tile.round = round;
    }
    if (!at.lane) tile.column = at.column;
    if (tile.at !== at) {
      tile.at = at;
      const [left, right, top] = at.lane ? ['', `${at.right}px`, ''] : [`${at.left}px`, '', `${at.top}px`];
      Object.assign(tile.el.style, { left, right, top, width: `${at.width}px`, height: `${at.height}px` });
      tile.day.textContent = at.day || '';
      tile.day.toggleAttribute('data-dawn', Boolean(at.dawn));
      tile.el.setAttribute('aria-posinset', at.index + 1);
      tile.el.setAttribute('aria-setsize', at.of || list.length);
    }
    tile.open.tabIndex = tile.star.tabIndex = run.id === stop ? 0 : -1;
    (at.lane ? along.get(at.lane) : nodes).push(tile.el);
  }
  arrange(board, nodes);
  for (const [lane, found] of along) {
    arrange(lane.line, found);
    const { track, wide, steps: [earlier, later] } = lane, back = -track.scrollLeft;
    earlier.hidden = later.hidden = wide <= room;
    earlier.disabled = back >= wide - room - 1;
    later.disabled = back < 1;
  }
}

// The newest picture: of the wall, or of the timeline on top.
const first = () => (timeline ? list.findLast(run => places.get(run.id)?.lane === places.get(list[0].id)?.lane) : list[0])?.id || '';

function draw() {
  if (!shown) return;
  stale = false;
  const focused = document.activeElement?.closest('.rg-tile');
  stars = starsByRun();
  const all = galleryRows().filter(run => !isBlank(run)).sort((a, b) => runCreated(b) - runCreated(a));
  names = new Map(buildProjectCatalog(all, { runProjectPath, runProject }).map(({ key, qualified }) => [key, qualified]));
  const now = Date.now(), latest = new Map();
  for (const run of all) {
    const { key } = runProject(run);
    latest.set(key, Math.max(latest.get(key) || 0, runActivity(run, now)));
  }
  // Older runs can arrive after the page opens: a project new to it goes in by
  // when it was worked on, and the names already there keep their order.
  for (const key of [...latest.keys()].filter(key => !order.includes(key)).sort((a, b) => latest.get(b) - latest.get(a))) {
    const place = order.findIndex(other => latest.get(other) < latest.get(key));
    order.splice(place < 0 ? order.length : place, 0, key);
  }

  // A search looks through every project, whichever one is open.
  const one = query ? '' : project, term = query.toLowerCase();
  const found = searchResults();
  const inside = new Set(found.hits.map(({ id }) => id));
  const picked = JSON.stringify([one, query, favourites, timeline]);
  if (showing !== picked) {
    showing = picked;
    columns = 0;
    goBack = null;
    body.scrollTop = 0;
    for (const { track } of lanes.values()) track.scrollLeft = 0;
  }
  round++;
  const next = all.filter(run => (!one || runProject(run).key === one) && (!favourites || stars.has(run.id))
    && (!query || queryRank(run, term) >= 0 || inside.has(run.id)));
  if (timeline) {
    const at = new Map(order.map((key, index) => [key, index]));
    next.reverse().sort((a, b) => at.get(runProject(a).key) - at.get(runProject(b).key));
  }
  board.hidden = timeline;
  lanesEl.hidden = !timeline;
  if (!timeline && lanes.size) {
    lanes.clear();
    lanesEl.replaceChildren();
  }
  place(next);
  if (focused && !document.activeElement?.closest('.rg-tile')) search.focus({ preventScroll: true });
  host.toggleAttribute('data-searching', Boolean(query));
  favourite.setAttribute('aria-pressed', String(favourites));
  for (const button of layouts.children) button.setAttribute('aria-pressed', String((button.value === 'timeline') === timeline));
  drawProjects(one);
  const text = list.length ? '' : emptyWords(one, found);
  if (status.textContent !== text) status.textContent = text;
  near();
}

// The index answers a page at a time, and a gallery shows every match. Each
// page draws as it lands (onContentResults).
let currentSearch;
function searchResults() {
  const peers = computers.filter(item => !item.current && item.href);
  const key = JSON.stringify([query, peers.map(item => item.id)]);
  if (currentSearch?.key !== key) {
    const scopes = query ? [[], ...peers.map(item => [item])] : [];
    retainContentResults(query, scopes);
    currentSearch = { key, scopes, reading: new Set(), failed: new Set() };
  }
  const request = currentSearch;
  const active = () => shown && currentSearch === request;
  const hits = [];
  let loading = false;
  // Read each index independently, so a slow computer cannot hold up the rest.
  for (const scope of request.scopes) {
    const id = scope[0]?.id;
    const found = contentResult(query, scope, active);
    for (const hit of found.hits) hits.push(hit);
    if (found.status === 'loading') loading = true;
    if (found.hits.length >= found.total || request.reading.has(id) || request.failed.has(id)) continue;
    request.reading.add(id);
    readAllContent(query, scope, active).catch(() => request.failed.add(id)).finally(() => {
      request.reading.delete(id);
      if (active()) draw();
    });
  }
  return { hits, loading: loading || request.reading.size > 0 };
}

function emptyWords(one, found) {
  if (!runsLoaded) return 'Loading your runs…';
  if (query) return found.loading ? 'Searching…' : `No ${favourites ? 'favourites' : 'pictures'} match “${query}”.`;
  if (favourites) return `No favourites ${one ? 'in this project ' : ''}yet. Press the star on a picture to keep it here.`;
  if (one) return 'No pictures in this project yet.';
  return 'No pictures yet. Screenshots and clips from your runs show up here.';
}

// Each project, one press away. A single one needs no names.
let namedProjects = '';
function drawProjects(one) {
  projectNav.hidden = !project && names.size < 2;
  const html = ['', ...order.filter(key => names.has(key))]
    .map(key => `<a href="${esc(hashFor(key))}" data-track="Show project"${key === one ? ' aria-current="page"' : ''}>${esc(key ? names.get(key) : 'All projects')}</a>`).join('');
  if (namedProjects === html) return;
  namedProjects = html;
  // A name with the focus keeps it, for the next one along.
  const focused = projectNav.contains(document.activeElement) && document.activeElement.getAttribute('href');
  projectNav.innerHTML = html;
  if (focused) [...projectNav.children].find(link => link.getAttribute('href') === focused)?.focus({ preventScroll: true });
  projectNav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// ---------- opening a picture ----------
const screensOf = pictures => pictures.filter(({ video }) => !video).map(asset => ({ name: asset.title, before: asset.before || '', after: asset.url }));

// The run whose picture is open large: the wall holds still round it.
let previewing = '', remotePreview = null;
function trackPreview(dialog, tile) {
  previewing = tile.id;
  dialog.addEventListener('close', () => {
    if (remotePreview?.dialog === dialog) remotePreview = null;
    if (previewing === tile.id) previewing = '';
    if (shown && !tile.el.isConnected && !previewing) search.focus({ preventScroll: true });
  }, { once: true });
}

let opening = 0;               // The latest press: an earlier one still reading gives way.
async function open(tile) {
  const run = runById(tile.id);
  if (!run) return;
  const press = ++opening, stale = () => press !== opening || !tile.el.isConnected;
  const pictures = await readPictures(run);
  if (stale()) return;
  const at = pictures.indexOf(coverOf(run, pictures));
  if (at < 0) {
    location.hash = runHash(run.id);
    return;
  }
  if (!localCapture(run) || !pairsFit() || pictures.some(({ video }) => video)) {
    const dialog = previewPictures(pictures, tile.open, {
      at, runHref: runHash(run.id), title: sidebarRunTitle(run),
    });
    trackPreview(dialog, tile);
    if (run.thread || run.owner) remotePreview = { id: run.id, source: previewSource(run), dialog };
    return;
  }
  // The arrows carry on along the wall, into runs read as they come near.
  const entries = list.filter(row => localCapture(row) && row.files?.some(file => file.path === 'shots/manifest.json'))
    .map(row => ({ id: row.id, title: sidebarRunTitle(row), offer: null, screens: [] }));
  const start = entries.find(entry => entry.id === run.id);
  if (!start) return;
  start.screens = screensOf(pictures);
  const reads = new Map([[start, null]]);
  function read(entry) {
    if (!reads.has(entry)) {
      const next = runById(entry.id);
      reads.set(entry, next && readPictures(next).then(screensOf));
    }
    return reads.get(entry);
  }
  // Show the selected picture immediately. Each direction can fill in
  // independently, even if a manifest on the other side is slow.
  async function readAlong(place, by, limit = AROUND) {
    for (let found = 0; found < limit && entries[place] && press === opening;) {
      const some = Array.from({ length: AROUND }, (_, step) => entries[place + step * by]).filter(Boolean);
      const pending = some.map(read);
      for (const [index, entry] of some.entries()) {
        const screens = await pending[index];
        if (press !== opening) return;
        if (screens?.length && !entry.screens.length) {
          entry.screens = screens;
          pairsChanged(entries);
        }
        if (entry.screens.length && ++found === limit) return;
      }
      place += some.length * by;
    }
  }
  let last = run.id;
  openPairs({ runs: entries, run: run.id, screen: at, openRun: true,
    onScreen: entry => {
      if (places.has(entry.id)) {
        last = previewing = entry.id;
        tabTo(last);
        mount();
      }
      const place = entries.indexOf(entry);
      readAlong(place - 1, -1);
      readAlong(place + 1, 1);
    },
    beforeWrap: (entry, by) => {
      const place = entries.indexOf(entry);
      return readAlong(place + by, by, 1);
    },
    focusOnClose: () => {
      if (press === opening) opening++;
      previewing = '';
      return places.has(last) ? goTo(last, false) : null;
    } });
}

// ---------- presses ----------
function clearSearch() {
  clearTimeout(typing);
  search.value = query = '';
}
const isPlain = event => !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
function onClick(event) {
  const el = event.target.closest('.rg-tile');
  if (!el) return;
  const tile = tiles.get(el.dataset.id);
  tabTo(tile.id);
  if (event.target.closest('.rg-star')) {
    const run = runById(tile.id);
    if (!run) return;
    const index = list.indexOf(run), { lane } = places.get(tile.id);
    toggleRunStar(runProjectPath(run), run.id, coverOf(run)?.path);
    draw();
    if (el.isConnected) return;
    // The one after it, or before when it was the last of the wall or timeline.
    const next = [list[index], list[index - 1]].find(run => run && places.get(run.id).lane === lane) || list[Math.min(index, list.length - 1)];
    if (next) goTo(next.id);
    else favourite.focus({ preventScroll: true });
    return;
  }
  // With a key held it is a plain link to the run.
  if (!event.target.closest('.rg-open') || !isPlain(event)) return;
  event.preventDefault();
  open(tile);
}
// The open project's own name leaves a search, with no new address.
function onProjectClick(event) {
  if (!isPlain(event) || event.target.closest('a')?.getAttribute('href') !== location.hash) return;
  event.preventDefault();
  clearSearch();
  draw();
  body.scrollTop = 0;
}
function onLayout(event) {
  const next = event.target.closest('button')?.value;
  if (!next || (next === 'timeline') === timeline) return;
  timeline = next === 'timeline';
  try { localStorage.setItem(LAYOUT_KEY, next); } catch {}
  draw();
}

// Tab stops once on the wall, and the arrow keys go through its pictures.
function tabTo(id) {
  const before = tiles.get(stop), { open, star } = tiles.get(id) || drawTile(runById(id));
  if (before) before.open.tabIndex = before.star.tabIndex = -1;
  open.tabIndex = star.tabIndex = 0;
  stop = id;
}
function goTo(id, focus = true) {
  tabTo(id);
  mount();
  const { el, open } = tiles.get(id);
  if (focus) open.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest' });
  return open;
}
// Up and down stay in a column. Left and right go to the picture most level
// with this one in the next.
function beside(from, key) {
  if (timeline) return besideAlong(from, key);
  const across = { ArrowLeft: -1, ArrowRight: 1 }[key] || 0, down = key === 'ArrowDown' ? 1 : -1;
  const here = places.get(from), middle = at => at.top + at.height / 2;
  let found = '', nearest = Infinity;
  for (const [id, at] of places) {
    if (id === from || at.column !== here.column + across) continue;
    const away = across ? Math.abs(middle(at) - middle(here)) : (at.top - here.top) * down;
    if (away >= 0 && away < nearest) [found, nearest] = [id, away];
  }
  return found;
}
// Left goes back in time and right forward. Up and down go to the picture
// nearest above or below on the screen, in the next project's timeline.
function besideAlong(from, key) {
  const here = places.get(from), index = list.findIndex(({ id }) => id === from);
  const by = { ArrowLeft: -1, ArrowRight: 1 }[key];
  if (by) {
    const { id } = list[index + by] || {};
    return places.get(id)?.lane === here.lane ? id : '';
  }
  const all = [...lanes.values()].sort((a, b) => a.el.compareDocumentPosition(b.el) & 4 ? -1 : 1);
  const lane = all[all.indexOf(here.lane) + (key === 'ArrowDown' ? 1 : -1)];
  const middle = at => across(at) + at.width / 2;
  let found = '', nearest = Infinity;
  for (const [id, at] of places) {
    const away = at.lane === lane ? Math.abs(middle(at) - middle(here)) : Infinity;
    if (away < nearest) [found, nearest] = [id, away];
  }
  return found;
}
function onKeydown(event) {
  const { key, target } = event;
  if (event.defaultPrevented || event.isComposing || !isPlain(event) || target.closest('dialog')) return;
  if (key === 'Escape') {
    if (search.value) {
      search.value = '';
      onSearch();
    } else if (project) location.hash = hashFor('');
    else return;
    event.preventDefault();
    return;
  }
  if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(key)) return;
  const from = target.closest('.rg-tile')?.dataset.id;
  const enter = target === heading || (key === 'ArrowDown' && (target === search || projectNav.contains(target)));
  const to = from ? beside(from, key) : enter ? first() : '';
  if (!to) return;
  event.preventDefault();
  goTo(to);
}

let typing;
function onSearch() {
  clearTimeout(typing);
  typing = setTimeout(() => {
    const next = search.value.trim();
    if (next === query) return;
    query = next;
    draw();
  }, search.value ? 90 : 0);
}

// ---------- the page ----------
function build(view) {
  host = view;
  host.innerHTML = `<header class="rg-head"><h2 id="run-gallery-heading" tabindex="-1">Gallery</h2>
      <label class="rg-search">${SEARCH}<input type="search" aria-label="Search every project" placeholder="Search every project…" autocomplete="off" spellcheck="false"></label>
      <div class="rg-actions"><div class="rg-layouts" role="group" aria-label="Layout"><button type="button" value="wall" data-track="Gallery wall">${WALL}<span>Wall</span></button><button type="button" value="timeline" data-track="Gallery timeline">${TIMELINE}<span>Timeline</span></button></div>
      <button type="button" class="rg-favourites" aria-pressed="false">${starIcon}Favourites</button></div></header>
    <nav class="rg-projects" aria-label="Projects" hidden></nav>
    <div class="rg-body"><ul class="rg-board" role="list" aria-label="Pictures"></ul><div class="rg-lanes" hidden></div><p class="rg-status" role="status"></p></div>`;
  heading = host.querySelector('h2');
  search = host.querySelector('input');
  favourite = host.querySelector('.rg-favourites');
  projectNav = host.querySelector('.rg-projects');
  body = host.querySelector('.rg-body');
  board = host.querySelector('.rg-board');
  lanesEl = host.querySelector('.rg-lanes');
  layouts = host.querySelector('.rg-layouts');
  status = host.querySelector('.rg-status');
  search.addEventListener('input', onSearch);
  favourite.onclick = () => {
    favourites = !favourites;
    draw();
  };
  layouts.addEventListener('click', onLayout);
  body.addEventListener('click', onClick);
  // A tile with the focus stays in the page however far the wall is scrolled.
  body.addEventListener('focusin', event => {
    const tile = event.target.closest('.rg-tile');
    if (tile) tabTo(tile.dataset.id);
  });
  projectNav.addEventListener('click', onProjectClick);
  // A mouse wheel only goes up and down, and many names run off the side.
  projectNav.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    event.preventDefault();
    projectNav.scrollLeft += event.deltaY;
  }, { passive: false });
  body.addEventListener('scroll', near, { passive: true });
  host.addEventListener('keydown', onKeydown);
  new ResizeObserver(() => { loose = true; near(); }).observe(body);
  document.addEventListener('visibilitychange', near);
  for (const event of ['orc:runs', 'orc:linked-runs', 'orc:gallery-runs', 'orc:plugin-threads']) {
    document.addEventListener(event, draw);
  }
  document.addEventListener('orc:launch-laptops', () => {
    if (shown && JSON.stringify(computers) !== JSON.stringify(galleryComputers())) draw();
  });
  onContentResults(term => { if (query.toLowerCase() === term) draw(); });
}

export function mountRunGallery(view, key) {
  const returns = !shown && host && key === project;
  if (!host) build(view);
  if (!shown) {
    watchGallery(true);
    order = [];
    // Try again what could not be read last time.
    broken.clear();
    for (const [id, { failed }] of manifests) if (failed) manifests.delete(id);
    for (const tile of tiles.values()) if (!tile.drawn) tile.from = null;
  }
  if (key !== project) clearSearch();
  // From the top there is nothing to hold still, so the columns start even.
  if (!returns || !scrolled?.top) columns = 0;
  shown = true;
  project = key;
  goBack = returns ? scrolled : null;
  draw();
  if (!projectNav.contains(document.activeElement)) heading.focus({ preventScroll: true });
}

export function unmountRunGallery() {
  if (!shown) return;
  scrolled = goBack || { top: body.scrollTop, lanes: [...lanes].map(([key, { track }]) => [key, track.scrollLeft]) };
  shown = false;
  currentSearch = null;
  retainContentResults('', []);
  watchGallery(false);
  for (const load of pendingCovers.values()) load.cancel();
  opening++;
}
