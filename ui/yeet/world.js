// What every living Home shares. A world is a WebGPU scene behind the prompt
// box that shows a project's runs. The theme draws it. This file tells it what
// has happened, how far it has grown and where the notes are, and decides when
// it starts, how often it draws and when it gives its memory back.

// --- What has happened ---------------------------------------------------

// The newest merges, each of which a world shows as a piece of its own.
export const STANDING = 40;
// How far a world has grown, 0 to 1. Each merge adds less than the last, so a
// project with thousands of them still has room.
export const growth = merges => Math.min(1, Math.log2(1 + Math.max(0, merges)) / 12);

const SHOWN_KEY = 'orcWorldMerges';
const isAwake = state => state === 'working' || state === 'waiting';

// The word for what has happened to a run, from what was last known of it.
function change(was, state) {
  if (!isAwake(state)) return isAwake(was?.state) ? 'ended' : null;
  if (!was?.woke) return 'started';
  if (was.state === state) return null;
  return state === 'waiting' ? 'waiting' : 'resumed';
}

// What a world is told, read afresh each time the run list changes. The list
// arrives in two parts, most merged runs in the later one, so a merge is news
// only when it is newer than the last this project showed, or when its run was
// here unmerged. A project never opened before has shown everything up to now.
// Merges are told first and seen later, since a scene can go before its show.
export function createFeed(projectSessions, { storage = globalThis.localStorage, now = () => Date.now() / 1000 } = {}) {
  const shown = () => {
    try { return JSON.parse(storage.getItem(SHOWN_KEY)) || {}; } catch { return {}; }
  };
  // `known` has the last of each run as {run, state, woke}, where `woke` is
  // whether it has been live while this project was open.
  let project = null, known = null, opened = 0, since = 0, latest = 0, untold = [], unseen = [];

  // Merges up to `time` are not news again, even once the page is reloaded.
  function mark(time) {
    const all = shown();
    if (!known || all[project] >= time) return;
    try { storage.setItem(SHOWN_KEY, JSON.stringify({ ...all, [project]: time })); } catch {}
  }

  return {
    // null while the list is loading. `runs` are the live ones, `newest` the
    // last STANDING merges, and `events` what has changed and not been told:
    // {type, run} for started, waiting, resumed and ended, then one
    // {type: 'merged', runs} for the merges each read found.
    read(path) {
      const rows = projectSessions(path);
      if (!rows) return null;
      const first = !known || path !== project;
      if (first) {
        project = path;
        known = new Map();
        opened = now();
        since = latest = shown()[path] ?? opened;
        untold = [];
        unseen = [];
      }
      const runs = [], merged = [], news = [], next = new Map();
      for (const run of rows) {
        const was = known.get(run.id);
        next.set(run.id, { run, state: run.state, woke: was?.woke || isAwake(run.state) });
        if (run.state === 'merged') {
          merged.push(run);
          latest = Math.max(latest, run.mergedAt || 0);
          if (was?.state !== 'merged' && (was || run.mergedAt > since)) news.push(run);
          continue;
        }
        if (isAwake(run.state)) runs.push(run);
        const type = first ? null : change(was, run.state);
        // A computer that answers late brings runs that were already going.
        if (type === 'started' && !was && run.owner && run.startedAt < opened) continue;
        if (type) untold.push({ type, run });
      }
      // A run can leave the list for one read, on its way to the merged part or
      // from it. A merge that comes back is not another merge.
      for (const [id, was] of known) {
        if (next.has(id)) continue;
        if (isAwake(was.state)) untold.push({ type: 'ended', run: was.run });
        next.set(id, was.state === 'merged' ? was : { ...was, state: 'gone' });
      }
      known = next;
      const newestFirst = (a, b) => (b.mergedAt || b.startedAt) - (a.mergedAt || a.startedAt);
      merged.sort(newestFirst);
      if (news.length) untold.push({ type: 'merged', runs: news.sort(newestFirst) });
      return { project, runs, merges: merged.length, newest: merged.slice(0, STANDING), events: [...untold] };
    },
    // The scene has been told the events of the last read.
    told() {
      unseen.push(...untold.filter(({ type }) => type === 'merged'));
      untold = [];
      mark(unseen.length ? since : latest);
    },
    // The reader has seen every merge it was told.
    seen() {
      unseen = [];
      mark(latest);
    },
    // That scene has gone, and merges nobody saw are news to the next one.
    retell() {
      untold.unshift(...unseen);
      unseen = [];
    },
  };
}

// The same project just before its events: what a world stands in while it
// warms up, so that it can then show them happening.
export function beforeEvents(reading) {
  const started = new Set(), merged = new Set();
  for (const event of reading.events) {
    if (event.type === 'started') started.add(event.run.id);
    if (event.type === 'merged') for (const run of event.runs) merged.add(run.id);
  }
  return {
    ...reading, merges: reading.merges - merged.size,
    runs: reading.runs.filter(run => !started.has(run.id)),
    newest: reading.newest.filter(run => !merged.has(run.id)),
  };
}

// Merges that land within 20 seconds of the first share its show and its tag.
export function createMergeGroup(within = 20) {
  let from = -Infinity, runs = [];
  return {
    // Whether these start a show of their own.
    join(fresh, now) {
      const opens = now - from > within;
      if (opens) {
        from = now;
        runs = [];
      }
      runs = [...fresh, ...runs];
      return opens;
    },
    get name() {
      return { text: 'Merged: ' + runs[0].title, tail: runs.length > 1 ? ` and ${runs.length - 1} more` : '' };
    },
  };
}

// --- Where there is room -------------------------------------------------

// The free stretches of a row `h` tall around `y`, from left to right.
function stretches(boxes, { y, h, from, to }, margin) {
  const row = boxes.filter(box => box.y < y + h / 2 && box.y + box.h > y - h / 2).sort((a, b) => a.x - b.x);
  const free = [];
  let left = from;
  for (const box of row) {
    const right = Math.min(to, box.x - margin);
    if (right > left) free.push([left, right]);
    left = Math.max(left, box.x + box.w + margin);
  }
  if (left < to) free.push([left, to]);
  return free;
}

// --- Names beside things -------------------------------------------------

// Small labels a world moves with the things they name. show() takes the ones
// wanted this frame and takes down the rest. {x, y} is what a label points at, as
// fractions of the layer, and `own` the box of the thing itself, if it is more
// than a point: the line starts at its edge. `below` is the side the label is on when both have
// room, and `kind` its colour: waiting, merged or neither. A long `text` is cut
// short, its `tail` never. `covers` are boxes to keep clear of, such as the
// notes, which lie over the world. For them, its thing and the labels before
// it, a label changes side, goes beside its thing or further along its line.
// Where no place near by has room for all of it, it is cut shorter, and with no
// room at all it waits for some.
export function createTags(layer) {
  const EDGE_PX = 10, LEAST_PX = 120, LINE_PX = 12, POINT_PX = 6, FURTHEST_PX = 260, WHOLE_PX = 200, tags = new Map();
  let width = 0, height = 0;

  // How far below its thing the middle of a label can be, the best first.
  function rows(tall, below) {
    const side = below ? 1 : -1, near = (LINE_PX + tall / 2) * side, list = [near, -near, 0];
    for (let off = EDGE_PX; off < FURTHEST_PX; off += EDGE_PX) list.push(off * side, -off * side);
    return list;
  }
  // The free stretch a label can lie in there, in pixels: one at least that wide
  // which its line or its thing touches.
  function room({ x, y, own }, tall, wide, off, covers) {
    const edge = EDGE_PX / width, at = Math.max(edge, Math.min(1 - edge, x));
    const row = { y: y + off / height, h: (tall + EDGE_PX) / height, from: edge, to: 1 - edge };
    if (row.y < row.h / 2 || row.y > 1 - row.h / 2) return null;
    own ??= { x: x - POINT_PX / width, y: y - POINT_PX / height, w: 2 * POINT_PX / width, h: 2 * POINT_PX / height };
    const beside = own.y < row.y + row.h / 2 && own.y + own.h > row.y - row.h / 2, near = edge * 1.01;
    const [left, right] = beside ? [own.x, own.x + own.w] : [at, at];
    const free = stretches([...covers, own], row, edge)
      .find(([from, to]) => from <= right + near && to >= left - near && (to - from) * width >= wide);
    return free?.map(end => end * width) ?? null;
  }

  return {
    show(wanted, covers = []) {
      ({ clientWidth: width, clientHeight: height } = layer);
      const keys = new Set(wanted.map(({ key }) => key)), taken = [...covers];
      for (const [key, tag] of tags) {
        if (keys.has(key)) continue;
        tag.el.remove();
        tags.delete(key);
      }
      for (const thing of wanted) {
        const { key, text, tail = '', kind = '', below = false } = thing;
        let tag = tags.get(key);
        if (!tag) {
          const el = document.createElement('span'), name = document.createElement('b');
          el.className = 'world-tag';
          el.append(name);
          layer.append(el);
          tags.set(key, tag = { el, name, says: null });
        }
        const { el, name } = tag;
        if (tag.says !== text + tail) {
          const title = document.createElement('span');
          title.textContent = text;
          name.replaceChildren(title, tail);
          name.style.maxWidth = '';
          el.hidden = false;
          Object.assign(tag, { says: text + tail, wide: name.offsetWidth, tall: name.offsetHeight, off: null });
        }
        // It stays where it was while most of it still fits. Otherwise the
        // nearest place for all of it is best, unless that is far off.
        const all = rows(tag.tall, below), least = Math.min(tag.wide, LEAST_PX);
        let free = null;
        const fits = (to, wide) => (free = room(thing, tag.tall, wide, to, taken));
        const off = tag.off !== null && fits(tag.off, Math.max(least, tag.shown * .8)) ? tag.off
          : all.find(to => Math.abs(to) < WHOLE_PX && fits(to, tag.wide)) ?? all.find(to => fits(to, least));
        el.hidden = !free;
        if (!free) continue;
        const [from, to] = free, wide = Math.min(tag.wide, to - from), at = thing.x * width, top = off - tag.tall / 2;
        const left = Math.max(from, Math.min(to - wide, at - wide / 2)), reaches = at > left - EDGE_PX && at < left + wide + EDGE_PX;
        if (tag.off !== off) Object.assign(tag, { off, shown: wide });
        const { y: ownTop, h: ownTall } = thing.own ?? { y: thing.y, h: 0 };
        const skip = Math.max(0, off > 0 ? ownTop + ownTall - thing.y : thing.y - ownTop) * height;
        taken.push({ x: left / width, y: thing.y + top / height, w: wide / width, h: tag.tall / height });
        el.dataset.kind = kind;
        el.toggleAttribute('data-below', off > 0);
        el.style.transform = `translate(${at.toFixed(1)}px, ${(thing.y * height).toFixed(1)}px)`;
        el.style.setProperty('--skip', skip.toFixed(1) + 'px');
        el.style.setProperty('--line', (reaches ? Math.max(0, Math.abs(off) - tag.tall / 2 - 1 - skip) : 0).toFixed(1) + 'px');
        name.style.maxWidth = wide < tag.wide ? wide.toFixed(1) + 'px' : '';
        name.style.translate = `${(left - at).toFixed(1)}px ${top}px`;
      }
    },
  };
}

// --- The graphics chip ---------------------------------------------------

// How long a frame keeps the chip busy, for browsers that can say. A frame
// spreads `begin` into its first pass and `end` into its last, calls
// `collect` before the encoder finishes and `read` once it is submitted.
function createStopwatch(device) {
  if (!device.features.has('timestamp-query')) return { ms: 0, begin: {}, end: {}, collect() {}, read() {} };
  const querySet = device.createQuerySet({ type: 'timestamp', count: 2 });
  const resolved = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const mapped = device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  let reading = false;
  const watch = {
    ms: 0,
    get begin() { return reading ? {} : { timestampWrites: { querySet, beginningOfPassWriteIndex: 0 } }; },
    get end() { return reading ? {} : { timestampWrites: { querySet, endOfPassWriteIndex: 1 } }; },
    collect(encoder) {
      if (reading) return;
      encoder.resolveQuerySet(querySet, 0, 2, resolved, 0);
      encoder.copyBufferToBuffer(resolved, 0, mapped, 0, 16);
    },
    read() {
      if (reading) return;
      reading = true;
      mapped.mapAsync(GPUMapMode.READ).then(() => {
        const [from, to] = new BigInt64Array(mapped.getMappedRange());
        const ms = Number(to - from) / 1e6;
        mapped.unmap();
        reading = false;
        if (ms > 0 && ms < 1000) watch.ms = watch.ms ? watch.ms * .9 + ms * .1 : ms;
      }, () => {});
    },
  };
  return watch;
}

// Has a device's destroy() let go of every texture and buffer made on it. On its
// own, the browser can keep them until it next collects garbage, and a page that
// nobody is using puts that off.
function takeAllWithIt(device) {
  const made = [], destroy = device.destroy.bind(device);
  for (const make of ['createTexture', 'createBuffer']) {
    const create = device[make].bind(device);
    device[make] = plan => {
      made.push(create(plan));
      return made.at(-1);
    };
  }
  device.destroy = () => {
    for (const piece of made.splice(0)) piece.destroy();
    destroy();
  };
}

// The canvas's own device, or null where a world cannot run. A software
// adapter manages about a frame a second, so only a test takes one.
async function openGpu(canvas, test) {
  const adapter = await globalThis.navigator?.gpu?.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter || ((adapter.info?.isFallbackAdapter ?? adapter.isFallbackAdapter) && !test)) return null;
  const timing = ['timestamp-query'].filter(feature => adapter.features.has(feature));
  const device = await adapter.requestDevice({ requiredFeatures: timing });
  takeAllWithIt(device);
  const context = canvas.getContext('webgpu'), format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });
  return { canvas, device, context, format, watch: createStopwatch(device) };
}

// --- When a world is there -----------------------------------------------

const NARROW_PX = 700, AWAKE_MS = 8000, IDLE_MS = 50, HIDDEN_MS = 30_000, FADE_MS = 400, HOLD_LAUNCH_MS = 600;
// How long a scene draws before the merges it was told count as seen.
const SEEN_S = 4;
// More than this a frame and it draws fewer pixels; less, and it draws more.
const BUSY_MS = 11, SPARE_MS = 5.5, STUCK_MS = 30, SMALLEST = .75;
// Tests save {"scale"} here to run on a software adapter and to reach the scene
// through the layer.
const TEST_KEY = 'orcWorldTest';
// No usable chip, or one that was lost: this page keeps today's Home.
let refused = false;

const wait = ms => new Promise(done => { setTimeout(done, ms); });

// Runs a theme's world behind its Home, as long as Home is on screen.
//
// `home` is the theme's painted layer. It stays up until the world's first good
// frame, and whenever there is no world. `today()` starts what that Home showed
// before it had one and returns how to stop it; it runs where a world cannot.
// `currentProject()` and `projectSessions(path)` come from the composer.
//
// `grow({canvas, device, context, format, watch, layer})` builds the scene, which
// draws on `canvas` and answers to:
//   begin(reading, kept)  stand as this project was before the reading's
//                         events, which news() tells next, from what save() kept
//   warm()                do some of the work of getting ready; a promise of
//                         whether that was all of it
//   shown()               the reader can see it from here on
//   news(reading)         what has changed, with its events. Merges the reader
//                         leaves too soon to see are told again next time
//   launch({x, y})        a run was sent from here
//   resize(width, height) in device pixels
//   room({bar, notes})    where the prompt, as it is when empty, and the notes
//                         and their buttons are; told again after the view
//                         changes size
//   frame(dt)             move and draw; true while something is moving
//   save()                a promise of what to keep while the chip is let go
//   destroy()             take down listeners and elements
export function createWorld({ home, projectSessions, currentProject, grow, today }) {
  const view = document.getElementById('new-view'), root = document.documentElement;
  const layer = document.createElement('div');
  layer.className = 'world';
  layer.dataset.world = 'painting';
  layer.setAttribute('aria-hidden', 'true');
  // The words that lie straight on the world, each with its own scrim.
  const scrims = ['.nc-title', '.nc-tray'].map(css => {
    const scrim = document.createElement('i');
    scrim.className = 'world-scrim';
    layer.append(scrim);
    return { css, scrim };
  });

  const styled = import('/js/lazy-css.js').then(({ loadStyle }) => loadStyle('/world.css'));
  const feed = createFeed(projectSessions), test = readTest();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)'), forced = matchMedia('(forced-colors: active)');
  const life = new AbortController(), { signal } = life;
  const say = state => { layer.dataset.world = state; };
  const live = () => layer.dataset.world === 'live';
  let onScreen = false, asleep = false, turning = false, leaveToday = null;
  let gpu = null, scene = null, place = null, kept = null;
  let raf = 0, timer = 0, last = 0, awake = false, stirred = 0, unseen = 0, looked = 0, room = '', bar = null;
  let scale = test?.scale || Math.min(devicePixelRatio || 1, 1.5), slow = 0, spare = 0, stuck = 0;

  // Where things should be now: a world, today's Home, or neither.
  function aim() {
    if (signal.aborted || !onScreen) return 'away';
    if (refused || view.clientWidth <= NARROW_PX || view.hasAttribute('data-qa') || reduced.matches || forced.matches
      || root.hasAttribute('data-animations-off')) return 'today';
    return document.hidden && (asleep || !scene) ? 'away' : 'world';
  }
  // One change at a time. The page can move on while a world starts or is
  // saved, so each turn ends by asking again.
  async function update() {
    if (turning) return;
    turning = true;
    await styled;
    // The theme hands over its painting before that is in the page.
    if (!layer.isConnected && !signal.aborted) home.after(layer);
    for (;;) {
      const want = aim();
      if (want !== 'world' && scene) await leave();
      else if (want === 'world' && !scene) await start();
      else if (want === 'world' && !(live() && place === currentProject())) await travel();
      else break;
    }
    turning = false;
    if (aim() === 'today') leaveToday ??= today();
    else if (scene || signal.aborted) {
      leaveToday?.();
      leaveToday = null;
    }
  }
  async function start() {
    const canvas = document.createElement('canvas');
    layer.prepend(canvas);
    say('warming');
    try {
      gpu = await openGpu(canvas, test);
      if (!gpu || signal.aborted) return refuse();
      gpu.device.lost.then(({ reason }) => { if (reason !== 'destroyed') refuse('graphics chip lost'); });
      gpu.device.addEventListener('uncapturederror', event => refuse(event.error.message));
      scene = await grow({ ...gpu, layer });
      if (signal.aborted) return refuse();
      fit();
      await stand(kept);
      if (live()) kept = null;
    } catch (error) {
      refuse(error);
    }
  }
  // From one project's world to another's, behind the painting.
  async function travel() {
    const back = kept, from = place, wasLive = live();
    pause();
    say('warming');
    try {
      // A project the reader went straight past has nothing to keep.
      if (wasLive) {
        kept = { place: from, world: await scene.save() };
        await wait(FADE_MS);
      }
      await stand(back);
    } catch (error) {
      refuse(error);
    }
  }
  // Gets the project's world ready out of sight, then lets it be seen.
  async function stand(back) {
    place = currentProject();
    const mine = scene, left = () => scene !== mine || aim() !== 'world' || place !== currentProject();
    unseen = 0;
    feed.retell();
    const reading = await firstReading(left);
    if (left()) return;
    look(true);
    scene.begin(beforeEvents(reading), back?.place === place ? back.world : null);
    while (!(await scene.warm())) {
      if (left()) return;
    }
    await gpu.device.queue.onSubmittedWorkDone();
    if (left()) return;
    say('live');
    scene.shown?.();
    stirred = performance.now();
    news();
    play();
  }
  // The run list and the notes can arrive seconds after the page, and a scene
  // needs both to find its places. It can do without the notes sooner.
  async function firstReading(left) {
    const { appPluginsSettled } = await import('/js/app-plugins.js');
    // Their board comes with a plugin, and draws them once it has them.
    const drawn = () => {
      const board = view.querySelector('.nc-notes');
      return board ? board.dataset.drawn !== undefined : appPluginsSettled();
    };
    for (let tries = 0; tries < 80 && !left(); tries++) {
      const reading = feed.read(place);
      if (reading && (tries > 40 || drawn())) return reading;
      await wait(100);
    }
    return { project: place, runs: [], merges: 0, newest: [], events: [] };
  }
  async function leave() {
    pause();
    if (live() && !signal.aborted) {
      const world = await Promise.race([scene.save(), wait(1500)]).catch(() => null);
      if (world) kept = { place, world };
    }
    drop();
    if (layer.dataset.world !== 'painting') say('freed');
  }
  function drop() {
    pause();
    scene?.destroy();
    gpu?.context.unconfigure();
    gpu?.device.destroy();
    layer.querySelector('canvas')?.remove();
    scene = gpu = null;
    room = '';
  }
  // For the rest of this page. Leaving the theme half way through a start ends
  // here too, and says nothing about the chip.
  function refuse(why) {
    drop();
    if (refused || signal.aborted) return;
    if (why) console.warn('Orc keeps the painted Home: ' + (why.message || why));
    refused = true;
    say('painting');
    update();
  }

  // While nobody can see the window, what happens waits for them.
  function news() {
    const reading = live() && !document.hidden && feed.read(place);
    if (!reading) return;
    scene.news(reading);
    feed.told();
    if (reading.events.length) stirred = performance.now();
    if (reading.events.some(({ type }) => type === 'merged')) unseen = SEEN_S;
  }

  function pause() {
    cancelAnimationFrame(raf);
    clearTimeout(timer);
    raf = timer = last = 0;
    awake = false;
  }
  function play() {
    pause();
    if (live() && !document.hidden) raf = requestAnimationFrame(draw);
  }
  // As often as the screen, up to about 60 times a second, while something
  // moves or a hand is near. Then 20 times a second, which lava does not mind.
  function draw(now) {
    if (now - last < 12) {
      raf = requestAnimationFrame(draw);
      return;
    }
    const dt = last ? Math.min((now - last) / 1000, .1) : 1 / 60;
    last = now;
    try {
      // First, because a canvas that changes size is blank until it is drawn on.
      if (awake && !test) tune();
      if (!scene) return;
      look();
      awake = scene.frame(dt) || now - stirred < AWAKE_MS;
      if (unseen > 0 && (unseen -= dt) <= 0) feed.seen();
    } catch (error) {
      return refuse(error);
    }
    if (awake) raf = requestAnimationFrame(draw);
    else timer = setTimeout(() => { raf = requestAnimationFrame(draw); }, IDLE_MS - 8);
  }
  // Only at full rate: an idle chip slows itself down, and then every frame
  // looks dear.
  function tune() {
    const { ms } = gpu.watch, most = Math.min(devicePixelRatio || 1, 2);
    slow = ms > BUSY_MS ? slow + 1 : 0;
    spare = ms && ms < SPARE_MS ? spare + 1 : 0;
    stuck = scale <= SMALLEST && ms > STUCK_MS ? stuck + 1 : 0;
    if (stuck > 180) refuse('too slow on this graphics chip');
    else if (slow > 50 && scale > SMALLEST) resize(Math.max(SMALLEST, scale * .85));
    else if (spare > 240 && scale < most) resize(Math.min(most, scale * 1.15));
  }
  function resize(to) {
    scale = to;
    slow = spare = 0;
    fit();
  }
  function fit() {
    const width = Math.round(layer.clientWidth * scale), height = Math.round(layer.clientHeight * scale);
    if (scene && width && height) scene.resize(width, height);
  }
  // The prompt and the notes lie over the world. Twice a second is soon enough
  // to follow a note that is being dragged. Nothing behind the prompt should
  // move because it grows as it is typed in, so its place is the empty one's.
  function look(again = false) {
    const now = performance.now();
    if (!again && now - looked < 500) return;
    looked = now;
    const frame = layer.getBoundingClientRect();
    // An element's own box, or with `inside` just that of what is in it.
    const part = (el, inside = false) => {
      const range = document.createRange();
      if (inside) range.selectNodeContents(el);
      const box = (inside ? range : el).getBoundingClientRect();
      return { x: (box.left - frame.left) / frame.width, y: (box.top - frame.top) / frame.height,
        w: box.width / frame.width, h: box.height / frame.height };
    };
    const nowhere = { x: .5, y: 0, w: 0, h: 0 }, start = view.querySelector('.nc-startbar');
    if (!bar || !view.querySelector('#nc-prompt')?.value) bar = start ? part(start, true) : nowhere;
    const places = { bar,
      notes: [...view.querySelectorAll('.nc-note, .nc-note-buttons')].map(note => part(note))
        .filter(note => note.w && note.y < 1 && note.y + note.h > 0) };
    const lines = scrims.map(({ css }) => {
      const line = view.querySelector(css);
      return line ? part(line, true) : nowhere;
    });
    const seen = JSON.stringify([places, lines]);
    if (seen === room) return;
    room = seen;
    lines.forEach(({ x, y, w, h }, i) => {
      const cut = part => (part * 100).toFixed(2) + '%';
      Object.assign(scrims[i].scrim.style, { left: cut(x), top: cut(y), width: cut(w), height: cut(h), visibility: w ? '' : 'hidden' });
    });
    scene.room(places);
  }

  const shownNow = new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    update();
  });
  shownNow.observe(view);
  const marks = new MutationObserver(update);
  marks.observe(root, { attributes: true, attributeFilter: ['data-animations-off'] });
  marks.observe(view, { attributes: true, attributeFilter: ['data-qa'] });
  let fitting = 0;
  const sized = new ResizeObserver(() => {
    clearTimeout(fitting);
    fitting = setTimeout(() => {
      bar = null;
      room = '';
      looked = 0;
      fit();
      play();
      update();
    }, 120);
  });
  sized.observe(view);
  for (const query of [reduced, forced]) query.addEventListener('change', update, { signal });
  let sleeping = 0;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(sleeping);
    asleep = false;
    if (document.hidden) {
      pause();
      sleeping = setTimeout(() => {
        asleep = true;
        update();
      }, HIDDEN_MS);
    } else {
      update();
      news();
      play();
    }
  }, { signal });
  for (const type of ['orc:runs', 'orc:settled-changed', 'orc:linked-runs']) document.addEventListener(type, news, { signal });
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) {
    view.addEventListener(type, () => { stirred = performance.now(); }, { passive: true, signal });
  }
  view.addEventListener('scroll', () => { looked = 0; }, { capture: true, passive: true, signal });
  // Chat opens as soon as the run starts. Held a moment, what the world throws
  // is seen on its way.
  window.addEventListener('orc-newconv-launch', ({ detail }) => {
    const box = view.querySelector('.newconv-prompt')?.getBoundingClientRect();
    if (!live() || !box) return;
    const frame = layer.getBoundingClientRect();
    scene.launch({ x: (box.left + box.width / 2 - frame.left) / frame.width, y: (box.bottom - frame.top) / frame.height });
    stirred = performance.now();
    if (!detail.background) detail.waitUntil(wait(HOLD_LAUNCH_MS));
  }, { signal });
  if (test) layer.world = { get scene() { return scene; }, get ms() { return gpu?.watch.ms || 0; }, get scale() { return scale; } };

  return {
    // The composer changed project.
    update,
    stop() {
      life.abort();
      for (const watcher of [shownNow, marks, sized]) watcher.disconnect();
      clearTimeout(sleeping);
      clearTimeout(fitting);
      drop();
      leaveToday?.();
      leaveToday = null;
      layer.remove();
    },
  };
}

function readTest() {
  try { return JSON.parse(localStorage.getItem(TEST_KEY)); } catch { return null; }
}
