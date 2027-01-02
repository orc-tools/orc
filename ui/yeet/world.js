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
// What the page says when the list of runs has changed.
const LIST_CHANGES = ['orc:runs', 'orc:settled-changed', 'orc:linked-runs'];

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

// Merges that land within 20 seconds of the first share its show and its name.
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

// Every computer's runs, for a theme that shows them all in one place, from the
// composer that extendProjectComposer() gives it. `sessions` is what the world's
// projectSessions() answers with, null while the list is loading. open(run) goes to
// a run and show(run) scrolls the run list to it. A line in the corner of Home, with
// the class `className`, says how many are active and where. `changed(count, line)`
// can dress it each time.
export function followRuns(composer, className, changed) {
  const line = document.createElement('span'), number = document.createTextNode(''), scope = document.createElement('span');
  const life = new AbortController();
  let sessions = null;
  line.className = className;
  line.append(number, scope);
  composer.tray.closest('.nc-scroll').append(line);
  function refresh() {
    sessions = composer.allSessions();
    line.hidden = !sessions;
    if (!sessions) return;
    const count = sessions.filter(({ state }) => isAwake(state)).length, computers = composer.countedComputers();
    number.data = count + (count === 1 ? ' active run' : ' active runs');
    scope.textContent = computers.length === 1 && computers[0].current ? ' on ' + computers[0].phrase
      : ' on ' + computers.length + (computers.length === 1 ? ' computer' : ' computers');
    changed?.(count, line);
  }
  // Caught on the way down, so the world hears of the same runs as the line says,
  // whichever of them was there first.
  for (const type of LIST_CHANGES) document.addEventListener(type, refresh, { capture: true, signal: life.signal });
  refresh();
  return {
    get sessions() { return sessions; },
    open: composer.openSession,
    show: composer.showSession,
    dispose() {
      life.abort();
      line.remove();
      sessions = null;
    },
  };
}

// Home where nothing of Orc's is on it, and the sides of the box round the prompt.
// A press or a move whose target matches this is on the scene: notes, buttons and
// the prompt lie over it and keep their own.
export const OPEN_GROUND = '#new-view, .nc-scroll, .newconv, .nc-notes';

// --- Names beside things -------------------------------------------------

// Worlds used to put run names over the picture. They no longer do, and a theme
// that still asks for them gets none. It stays so that such a theme still loads.
export function createTags() {
  return { show() {} };
}

// --- Day and night -------------------------------------------------------

let dark = null;
// 1 while the page is light and 0 while it is dark, which is up to the computer
// until someone picks.
export function daylight() {
  dark ??= matchMedia('(prefers-color-scheme: dark)');
  return (document.documentElement.dataset.theme || (dark.matches ? 'dark' : 'light')) === 'light' ? 1 : 0;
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
// adapter manages about a frame a second, so only a test takes one. Everything
// made on the device goes when it is destroyed.
export async function openGpu(canvas, test = readTest()) {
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
// The Homes, by id, that this page leaves as they are today: no usable chip, one
// that was lost, or a scene that failed or was too slow. It is one theme's scene
// each time, so the others still get to try.
const refused = new Set();

const wait = ms => new Promise(done => { setTimeout(done, ms); });

// Runs a theme's world behind its Home, as long as Home is on screen.
//
// `home` is the theme's painted layer, with an id of its own. It stays up until the
// world's first good frame, and whenever there is no world. `today()` starts what
// that Home showed before it had one and returns how to stop it; it runs where a
// world cannot. `currentProject()` and `projectSessions(path)` come from the composer.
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
    if (refused.has(home.id) || view.clientWidth <= NARROW_PX || view.hasAttribute('data-qa') || reduced.matches || forced.matches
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
    const { homePref } = await import('/js/home-prefs.js');
    // Home mounts the board after its stylesheet loads, independently of plugins.
    const drawn = () => {
      const board = view.querySelector('.nc-notes');
      return board ? board.dataset.drawn !== undefined : !homePref('homeStickyNotes') && !homePref('homeReminders');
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
    if (refused.has(home.id) || signal.aborted) return;
    if (why) console.warn('Orc keeps the painted Home: ' + (why.message || why));
    refused.add(home.id);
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
  for (const type of LIST_CHANGES) document.addEventListener(type, news, { signal });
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
