// The town, the same in Orc's own window and in one of its own. It asks how the
// runs are doing while someone can see it, and what each computer wears.
import { costCurrency, exchangeRate, formatCostNow, formatWholeCostNow } from '/js/currency.js';
import { onReducedMotionChange, reducedMotion } from '/js/motion.js';
import { runState } from '/js/run-presentation.js';
import { AMP, ampRuns, withAmp } from './amp.js';
import { busiest, stats, usageHtml } from './board.js';
import { districts, mergedToday, RULES, together } from './districts.js';
import { coasts, islands, ownerOf, waitingForIslands } from './islands.js';
import { mountTown } from '/js/townlet.js';
import { themeColor, worldOf } from '/js/townlet-worlds.js';

/** It looks at Orc this often, in milliseconds. */
const EVERY = 5000;
/** After this long without a look, whatever changed has simply happened. */
const OLD = 60_000;
/** Give nearby computers and Amp a chance to share the first picture. */
const TOGETHER = 180;
/** Keep filling in crews in the background for this long on opening. */
const PATIENCE = 2500;
/** When the first town takes longer than this to appear, the page says that it is on its way. */
const SILENCE = 400;
/** Someone who goes through the themes sees the world of the one they stop at. */
const BROWSING = 250;
/** Amp's list is asked for this often. The server starts Amp for each new one. */
const AMP_EVERY = 22_000;
/** When no new one came for this long, the page says from when the one is that it shows. */
const AMP_LATE = 120_000;
/** Townlet keeps the town under this name, so a reload puts every run back on its own plot. */
const NAME = 'orc-hive';

/** Each computer has its own live list and ETag, even in Hive's standalone window. */
function askOrc(signal) {
  const lists = new Map();
  const get = async (path, headers = {}) => {
    const response = await fetch(path, { cache: 'no-store', headers, signal });
    if (!response.ok && response.status !== 304) throw new Error(`${path} answered ${response.status}`);
    return response;
  };
  async function read(target, owner) {
    const previous = lists.get(owner);
    // The list that Orc has is good enough here. A new one can take a minute while the computer is busy.
    const list = await get(owner ? `/api/link/sidebar/${target}/live` : '/api/runs', {
      'X-Orc-Runs-Part': 'live', 'X-Orc-Runs-Wait': '0', ...(previous?.etag && { 'If-None-Match': previous.etag }),
    });
    const runs = list.status === 304 ? previous.runs : await list.json();
    if (list.status !== 304) lists.set(owner, { runs, etag: list.headers.get('ETag') });
    const query = new URLSearchParams({
      runs: runs.map(({ id }) => id).join(), working: runs.filter(({ meta, files }) => runState(meta, files).key === 'working').map(({ id }) => id).join(),
    });
    const start = Date.now();
    const path = '/api/orc-hive/feed' + (owner ? `/${owner}` : '');
    const feed = async () => (await get(`${path}?${query}`)).json();
    const result = { owner, target, runs, feed: {} };
    try {
      result.feed = await feed();
    } catch (error) {
      // A linked computer without the plugin still has a live run list.
      if (!owner) throw error;
    }
    // The first batch already knows which runs are settled. Don't hold the
    // whole map for the helpers, or draw it again for every batch of them.
    async function crews() {
      while (result.feed.unknown && !document.hidden && Date.now() - start < PATIENCE) result.feed = await feed();
    }
    if (!previous && result.feed.unknown) result.crews = crews().catch(() => {});
    return result;
  }
  /** The last good list of Amp's threads and when it came, or null while there is no Amp. */
  let amp = null;
  let asked = -Infinity;
  let asking = null;
  let failed = false;
  async function askAmp() {
    asked = Date.now();
    try {
      const response = await fetch('/api/amp-threads', { cache: 'no-store', signal });
      // Without the Amp plugin there is no list, and some devices may not see it.
      const { threads, scope, error, code, unavailable } = response.ok ? await response.json() : { error: true, unavailable: [403, 404].includes(response.status) };
      failed = Boolean(error);
      // Switched off or signed out: a list always belongs to an account.
      if (unavailable || code || (!scope && !error)) amp = null;
      // An error can come with the last good list, for whoever has none yet.
      else if (!error || (!amp && threads?.length)) amp = { threads, at: Date.now() };
    } catch {
      failed = true;
    }
    asking = null;
  }
  async function linked() {
    // /api/link always describes the viewer. /api/runs follows the switch, so
    // in a switched window the viewer itself is one of the other computers.
    const status = await (await get('/api/link')).json();
    if (status.remote || status.connect) return {};
    const self = { id: 'self', peerId: status.selfId, name: status.selfName, alias: status.selfAlias, appearance: status.selfAppearance, online: true };
    const shown = status.viewing === 'peer' ? status.peer : self;
    const peers = [self, ...(status.peers || [])].filter(peer => peer.online && peer.id !== shown.id && /^[0-9a-f]{16}$/.test(peer.peerId || peer.id));
    for (const owner of lists.keys()) {
      if (owner && !peers.some(peer => (peer.peerId || peer.id) === owner)) lists.delete(owner);
    }
    const others = await Promise.all(peers.map(async peer => {
      const result = await read(peer.id, peer.peerId || peer.id).catch(() => null);
      return result && Object.assign(result, { computer: peer.alias || peer.name, appearance: peer.appearance });
    }));
    return { computer: shown.alias || shown.name, appearance: shown === self ? undefined : shown.appearance, others: others.filter(Boolean) };
  }
  return async () => {
    const first = !lists.has(undefined);
    const since = Date.now() - asked;
    if (since >= AMP_EVERY) asking ??= askAmp();
    let links;
    const peers = linked().catch(() => ({})).then(value => { links = value; });
    const ready = Promise.all([peers, asking]);
    // Start the clock alongside Orc, not after it. Once open, keep the old
    // islands until the next list arrives instead of taking them away briefly.
    const [here] = await Promise.all([read(), first ? Promise.race([ready, new Promise(done => setTimeout(done, TOGETHER))]) : peers]);
    const picture = () => {
      const { others = [], ...shown } = links ?? {};
      const cloud = amp && { threads: amp.threads, ampAt: failed && Date.now() - amp.at > AMP_LATE ? amp.at : null };
      return withAmp(together({ runs: here.runs, feed: here.feed, ...shown }, others), cloud);
    };
    const initial = picture();
    if (first) {
      initial.waiting = !links || !!asking;
      initial.more = ready.then(async () => {
        const crews = [here, ...(links.others ?? [])].map(result => result.crews).filter(Boolean);
        if (!crews.length && !initial.waiting) return null;
        await Promise.all(crews);
        return picture();
      });
    }
    return initial;
  };
}

/** A total on the board. Next to thousands nobody counts the cents. */
const total = dollars => (dollars < 1000 ? formatCostNow : formatWholeCostNow)(dollars);
const minuteOf = time => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
/** What one dollar is in the currency that Orc shows costs in. */
const rate = () => (costCurrency() === 'gbp' && exchangeRate()?.usdToGbp) || 1;

/**
 * Builds the town in an element.
 * @param {HTMLElement} host
 * @param {{ read?: () => Promise<{ runs: any[], feed: any, computers?: any[], threads?: any[], ampAt?: number }>, usageSnapshot?: () => any, clock?: () => number, every?: number, oldAfter?: number, name?: string, popout?: boolean }} [options] made-up runs come with a `read` and a `clock` of their own
 */
export function mountHive(host, { read, usageSnapshot, clock = Date.now, every = EVERY, oldAfter = OLD, name = NAME, popout = false } = {}) {
  const page = document.documentElement;
  const ended = new AbortController();
  const { signal } = ended;
  read ??= askOrc(signal);
  const styles = `
    ${popout ? '.stage, .stage:active { cursor: default; }' : ''}
    .labels .label.title[data-id^="island:"] {
      font-size: clamp(1em, 1.25cqw, 1.4em); max-width: max(10em, var(--room)); pointer-events: none;
    }
    .label.title[data-id^="island:"] p { font-size: .76em; opacity: 1; }
    /* Wide enough for "12 need you · 3 failed" in any font. */
    .labels .label.title.calling[data-id^="island:"] { max-width: none; }
    /* Up against the cloud of the storm, which Amp's island does not have. */
    .label.title.calling[data-id^="island:"]:not([data-id$="${AMP}"]) { margin-top: -2.5em; }
    .label[data-id^="@amp:"] b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; }
    .labels.small .label[data-id^="@amp:"]:not(.loud, .picked) { max-width: max(9em, calc(var(--room) * .95)); }
    .labels.small .label[data-id^="@amp:"]:not(.loud, .picked) b { padding-left: 1.1em; text-indent: -1.1em; }
    .forge {
      position: absolute; top: 0; left: 0; cursor: zoom-in; padding: .45em .7em;
      font-weight: 700; font-size: clamp(1em, 1.25cqw, 1.4em); white-space: nowrap;
      paint-order: stroke fill; -webkit-text-stroke: .26em var(--panel);
    }
    .forge::before {
      content: ''; position: absolute; top: 100%; left: 50%; transform: translateX(-50%);
      width: calc(.72 * var(--height)); height: var(--height); border-radius: 45%;
    }
    .forge:hover, .forge:focus-visible { color: var(--glow); }
    .forge[aria-pressed=true] { cursor: zoom-out; }
    :host(.at-forge) .labels { visibility: hidden; }
    .forge.arrived::after {
      content: '+1'; position: absolute; left: 50%; top: calc(100% + .65 * var(--height));
      color: var(--glow); font-size: 1.5em; animation: catch 1.4s both; pointer-events: none;
    }
    @keyframes catch {
      from { transform: translate(-50%, .5em) scale(.6); opacity: 0; }
      25% { transform: translate(-50%, -.25em) scale(1.2); opacity: 1; }
      to { transform: translate(-50%, -1.3em); opacity: 0; }
    }
    .parcel { flex: 1; min-width: 0; display: flex; align-items: center; gap: .65em; padding: 0 1em; white-space: nowrap; }
    .parcel b, .parcel span { overflow: hidden; text-overflow: ellipsis; }
    .parcel b { font-weight: 600; }
    .parcel span { flex: none; max-width: 65%; color: var(--muted); }
    .parcel:not([hidden]) + .ticker { visibility: hidden; position: absolute; inset: 0; }
    /* Townlet adds Agents working on its next frame, after the board mounts. */
    .usage + .figure { order: -1; }
    .figures > .usage {
      flex-grow: 1.45; min-width: min(100%, 23em); max-height: 12.25em; overflow: auto;
      display: grid; align-content: start; gap: .45em; line-height: 1.25;
      --muted-strong: var(--muted); --heading: var(--ink);
    }
    .usage .usage-row { grid-template-columns: minmax(0, 1fr) auto; cursor: inherit; }
    .usage .usage-row-name { font-weight: 500; }
    .usage .usage-row-holds { flex-shrink: 10; overflow: hidden; text-overflow: ellipsis; }
    .usage .usage-row:has(.usage-row-holds) { margin-top: .2em; }
    .usage .usage-headings { font-size: inherit; line-height: 1; }
    .usage .usage-headings > span, .usage .usage-joined > * { width: 3.6em; }
    .usage .usage-headings > span { color: var(--muted); font-weight: 500; }
    /* The board can be dark even in day mode. Keep the batteries on Orc's own palette. */
    .usage .usage-battery { width: 100%; height: auto; --panel: var(--orc-panel); --heading: var(--orc-heading); }
    .usage .usage-exhausted .usage-battery { background: var(--panel); }
    .usage .usage-row-percent { font-size: .95em; line-height: 1.35; }
    @container (max-width: 760px) {
      .figures > .usage { order: 1; flex-basis: 100%; padding: .55em .9em; }
    }
    @container (max-width: 580px) { .parcel b { display: none; } .parcel span { max-width: 100%; } }
  `;
  if (popout) {
    // Stop canvas drags before Townlet captures the pointer. Wheel zoom and
    // controls still reach the stage. Demo close-ups stay inside its shadow root.
    host.addEventListener('pointerdown', event => {
      if (event.composedPath()[0] instanceof HTMLCanvasElement) event.stopPropagation();
    }, { capture: true, signal });
  }
  const tools = host.querySelector('.hive-tools');
  const notice = Object.assign(document.createElement('p'), { className: 'hive-notice', hidden: true });
  notice.setAttribute('role', 'status');
  tools.append(notice);

  const picker = document.createElement('orc-select');
  picker.setAttribute('aria-label', 'Machine');
  picker.setAttribute('size', 'compact');
  picker.hidden = true;
  tools.prepend(picker);
  const machineId = ({ owner }) => owner ?? 'self';
  let watching = '';
  let choices = '';
  function listMachines(computers = []) {
    // Leave an open menu and its keyboard focus alone during ordinary polls.
    const names = computers.map(item => [machineId(item), item.computer || 'This computer']);
    const key = JSON.stringify(names);
    if (key === choices) return;
    choices = key;
    picker.hidden = names.length < 2;
    const selected = picker.value;
    picker.replaceChildren(new Option('All machines', ''), ...names.map(([id, label]) => {
      const duplicate = names.some(([other, name]) => other !== id && name === label);
      return new Option(duplicate ? `${label} (${id.slice(-6)})` : label, id, false, id === selected);
    }));
    picker.syncCustomSelect();
  }

  let town = null;
  /** Where everyone lives. @type {Map<string, string[]>} */
  let homes = new Map();
  /** Merges of today that Old Town has, and those of them that a place did not bring there itself. */
  let kept = new Set();
  let brought = new Set();
  const deliveries = [];
  let since = 0;
  let shadow;
  const button = Object.assign(document.createElement('button'), { className: 'forge', type: 'button', hidden: true });
  const parcel = Object.assign(document.createElement('div'), { className: 'parcel', hidden: true });
  parcel.setAttribute('role', 'status');
  parcel.append(document.createElement('b'), document.createElement('span'));
  let showing, landed;
  function onFrame(stage) {
    // Leave room above her head for the ghost's jump and the bellhop's hat.
    const [x, y] = stage.toScreen(-2.6, 21.3, -2.6);
    const bottom = stage.toScreen(5, 0, 5)[1];
    button.hidden = false;
    button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    button.style.setProperty('--height', `${Math.round(bottom - y)}px`);
    const job = deliveries[0];
    if (job === showing && job?.arrived === landed) return;
    showing = job;
    landed = job?.arrived;
    button.classList.toggle('arrived', !!landed);
    parcel.hidden = !job;
    parcel.firstChild.textContent = job?.name ?? '';
    parcel.lastChild.textContent = !job ? '' : landed ? 'Merged' : `${job.gift} from ${job.from || 'Old Town'}`;
  }
  function zoom(close) {
    shadow.host.classList.toggle('at-forge', close);
    button.title = close ? 'Back to the islands' : 'Zoom in on Sheila';
    button.textContent = close ? 'Back to map' : 'You';
    button.setAttribute('aria-pressed', String(close));
    town.frame(close ? [{ x: -15, z: -15 }, { x: 5, z: 5 }, { x: -3.5, z: 3.5 }, { x: 3.5, z: -3.5 }] : null);
  }
  const closeUp = () => shadow?.host.classList.contains('at-forge');
  button.addEventListener('click', () => zoom(!closeUp()));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && closeUp() && !event.defaultPrevented) zoom(false);
  }, { signal });
  let day = '';
  /** The themes and coastlines the world was made for, the world itself, and the one that is on its way. */
  let worn = '';
  let world = null;
  let dressing = null;
  let source = null;
  let last = null;
  let looked = 0;
  let spent = null;
  let syncPlots = false;
  let timer = 0;
  let request = 0;

  // In Orc the sidebar already checks these accounts. Only the standalone
  // window and a selected peer need a separate, non-blocking minute check.
  const usage = Object.assign(document.createElement('div'), { className: 'usage', hidden: true });
  let reading;
  function showUsage() {
    if (!town || signal.aborted || document.hidden) return;
    const computers = source.computers ?? [];
    const target = computers.find(item => machineId(item) === watching)?.target;
    const computer = !watching && computers.some(item => item.target) ? computers[0].computer : '';
    const path = target ? `/api/link/sidebar/${encodeURIComponent(target)}/usage` : '/api/provider-usage';
    let data;
    if (!target && usageSnapshot) data = usageSnapshot();
    else {
      if (reading?.path !== path || Date.now() - reading.at >= 60_000) {
        const next = { path, at: Date.now(), data: reading?.path === path ? reading.data : null };
        reading = next;
        fetch(path, { cache: 'no-store', signal })
          .then(response => response.ok && !response.headers.has('X-Orc-Link-Offline') ? response.json() : null)
          .catch(() => null)
          .then(result => {
            if (reading !== next) return;
            next.data = result;
            showUsage();
          });
      }
      data = reading.data;
    }
    const html = usageHtml(data, computer, watching === AMP);
    usage.hidden = !html;
    if (usage.innerHTML !== html) usage.innerHTML = html;
  }
  if (usageSnapshot) document.addEventListener('orc:provider-usage', showUsage, { signal });

  const dark = () => (page.dataset.theme ? page.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  const mode = () => (dark() ? 'night' : 'day');
  const motion = () => (reducedMotion() ? 'still' : 'full');
  const arrival = document.createElement('div');
  const island = document.createElement('div');
  let preview;
  const silence = setTimeout(() => {
    arrival.className = 'loading-scene hive-arrival';
    island.className = 'hive-island';
    island.inert = true;
    arrival.append(island, notice);
    host.prepend(arrival);
    notice.textContent = 'Loading Hive…';
    notice.hidden = false;
    wear();
  }, SILENCE);
  const say = text => {
    clearTimeout(silence);
    if (arrival.contains(notice)) {
      tools.append(notice);
      preview?.destroy();
      preview = null;
      arrival.remove();
    }
    notice.textContent = text;
    notice.hidden = !text;
  };

  /** A town for today. Old Town starts empty, because it counts the merges of one day. */
  function open() {
    say('');
    town?.destroy();
    // A filtered town must not overwrite the plots of the whole map.
    const remember = watching ? '' : name;
    if (remember) {
      try {
        const { plots } = JSON.parse(localStorage.getItem(`townlet:${name}`) ?? '{}');
        if (plots) localStorage.setItem(`townlet:${name}`, JSON.stringify({ plots }));
      } catch {
        // Without storage a reload gives the runs other plots.
      }
    }
    [kept, brought] = [new Set(), new Set()];
    deliveries.length = 0;
    since = last.now;
    button.hidden = true;
    ({ town, shadow } = mountTown(host, { world, mode: mode(), motion: motion(), title: 'Old Town', rules: RULES, finish: true, remember, onFrame }, styles));
    // The board lives in Townlet's shadow, outside the sidebar stylesheet.
    shadow.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/provider-usage.css' }));
    shadow.querySelector('.stage').append(button);
    shadow.querySelector('.ticker').before(parcel);
    shadow.querySelector('.figures').prepend(usage);
    zoom(false);
    shadow.addEventListener('click', event => {
      if (closeUp() && event.target.matches('canvas, .stage, [aria-controls="townlet-details"]')) zoom(false);
    }, true);
    syncPlots = Boolean(remember);
    if (!remember) return;
    fetch('/api/orc-hive/plots', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const synced = data?.plots?.[name];
        if (!synced || typeof synced !== 'object') return;
        try {
          const cur = JSON.parse(localStorage.getItem(`townlet:${name}`) ?? '{}');
          const merged = { ...synced, ...(cur.plots || {}) };
          localStorage.setItem(`townlet:${name}`, JSON.stringify({ ...cur, plots: merged }));
        } catch {}
      })
      .catch(() => {});
  }

  function sharePlots() {
    try {
      const { plots } = JSON.parse(localStorage.getItem(`townlet:${name}`) ?? '{}');
      if (plots && Object.keys(plots).length) {
        fetch('/api/orc-hive/plots', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ world: name, plots }),
        }).catch(() => {});
      }
    } catch {}
  }

  /** The merges that Old Town does not know yet. A place that turns to done brings its own. */
  function keepsakes(merged, places) {
    const fresh = merged.filter(({ id }) => !kept.has(id));
    for (const { id, name, at } of fresh) {
      kept.add(id);
      if (at * 1000 <= since || shadow.host.classList.contains('still')) continue;
      // Only a confirmed Orc merge can send a shooting star. Finishing an
      // independent Amp turn or reaching a Ship gate isn't a merge.
      const meta = last.runs.find(run => run.id === id)?.meta;
      const amp = (meta?.ampThread?.url || meta?.threadLink?.url) && last.shores.some(shore => shore.owner === AMP);
      deliveries.push({ name, owner: amp ? AMP : ownerOf(id) });
    }
    const others = fresh.filter(({ id }) => !places.some(place => place.id === id && place.state === 'done'));
    for (const { id } of others) brought.add(id);
    return others.map(({ id, name: title }) => ({ type: 'gone', id: `merged ${id}`, name: title, state: 'done' }));
  }

  /** A rebuilt map settles the plots at once. A merge on that same poll is
   * still news, unless this is the first look or the view has gone stale. */
  function show(rebuilt, stale) {
    const { runs, feed, now, places, ampAt } = last;
    const old = rebuilt || stale;
    const today = new Date(now).toDateString();
    // Filtering is not a run finishing. Start with a fresh ticker and merge count.
    const switching = watching !== picker.value;
    if (!town || switching || day !== today) {
      watching = picker.value;
      spent = null;
      day = today;
      open();
    }
    if (stale) {
      since = now;
      deliveries.length = 0;
    }
    const merged = mergedToday(runs, feed.merged, now);
    const gone = keepsakes(merged, places);
    for (const place of places) if (place.state === 'done' && brought.has(place.id)) place.state = 'finished';
    const minute = JSON.stringify(feed.used);
    const line = spent && minute !== JSON.stringify(spent) ? busiest(places, spent, feed.used) : null;
    spent = feed.used;
    if (old) town.setMotion('still');
    town.apply([...gone, { type: 'town', places, stats: stats(places, feed.usage, merged, { now, money: total, rate: rate() }), news: line && !old ? [line] : [] }]);
    showUsage();
    // Draw past the opening fade before the browser replaces the previous map.
    if (switching) town.advance(1);
    if (old) town.setMotion(motion());
    // The server replaces the whole map. Give Townlet time to save the first
    // complete picture, including new plots on islands that arrived late.
    if (syncPlots && !last.waiting) {
      syncPlots = false;
      setTimeout(sharePlots, 1500);
    }
    if (ampAt) say(`Amp does not answer. Its island is as it was at ${minuteOf(ampAt)}.`);
    else if (places.length || last.waiting) say('');
    else say(watching ? 'Nothing is under way here.' : 'Nothing is under way. Each run you start gets a plot here.');
  }

  /** A switch redraws the latest reading without cancelling a poll or its late islands. */
  async function look(refresh = true) {
    if (refresh) clearTimeout(timer);
    const turn = refresh ? ++request : request;
    const current = () => (!refresh || turn === request) && !document.hidden && !signal.aborted;
    if (!current()) return;
    try {
      const initial = refresh ? await read() : source;
      for (let data = initial; data && current(); data = await data.more) {
        source = data;
        listMachines(data.computers);
        const machine = data.computers?.find(item => machineId(item) === picker.value);
        const mine = ({ id }) => ownerOf(id) === machine.owner;
        const runs = machine ? data.runs.filter(mine) : data.runs;
        const feed = machine ? { ...data.feed, usage: machine.usage, merged: data.feed.merged?.filter(mine) } : data.feed;
        const amp = !machine || machine.owner === AMP;
        const now = clock();
        const places = districts(runs, feed, { now, homes, money: formatCostNow });
        // A thread already represented by a run stays off Amp's island even when that run is hidden.
        if (amp) places.push(...ampRuns(data.threads ?? [], data.runs, { now, homes }));
        const shores = coasts(machine ? [machine] : data.computers, places);
        last = { runs, feed, now, places, ampAt: amp && data.ampAt, shores, waiting: data.waiting };
        const before = world;
        await wear();
        // A theme that changed meanwhile brings another world. The first town waits
        // for it, because in a world without islands every run gets another plot.
        while (!world && current()) await dressing;
        if (!current()) return;
        if (last.places === places) show(looked > 0 && world !== before, data !== initial || (looked > 0 && Date.now() - looked > oldAfter));
        if (!refresh) return;
        looked = Date.now();
        // A late answer must neither postpone the next poll nor replace it.
        if (data === initial) timer = setTimeout(look, every);
      }
    } catch (error) {
      if (!current()) return;
      console.warn('Hive could not read the runs.', error);
      say(town ? `Orc does not answer. This is how things were at ${minuteOf(looked)}.` : 'Orc does not answer. Trying again.');
      clearTimeout(timer);
      timer = setTimeout(look, every);
    }
  }

  /** The page tells us its theme immediately. Peers tell us on the next poll. */
  function wear() {
    if (!last && !arrival.contains(notice)) return;
    const { funMode = '', basicsAccent = '' } = page.dataset;
    const shores = last?.shores;
    const tall = !!shores && host.clientHeight > host.clientWidth * 1.2;
    const wanted = JSON.stringify([funMode, basicsAccent, mode(), shores, tall]);
    if (wanted !== worn || world?.crowded) dressing = dress(wanted, funMode, shores, tall);
    return dressing;
  }

  async function dress(wanted, funMode, shores, tall) {
    worn = wanted;
    const updating = town && watching === picker.value;
    const [draw] = await Promise.all([worldOf(funMode), updating && new Promise(done => setTimeout(done, BROWSING))]);
    if (signal.aborted || wanted !== worn) return;
    const here = draw(themeColor);
    if (!shores) {
      if (!arrival.contains(notice)) return;
      // Old Town and its first ring, without a board, traffic or saved plots.
      const land = {
        ...here, around: 'water', parts: { ...here.parts, roamer() {} },
        layout(Layout) {
          const grid = new Layout(here.shape);
          const cells = Array.from({ length: 7 }, (_, i) => grid.cell(i));
          const bridges = new Map(cells.slice(1).map(cell => [cell.index, grid.towardsMiddle(cell)]));
          grid.land = () => cells;
          grid.bridges = () => bridges;
          return grid;
        },
      };
      preview?.destroy();
      preview = mountTown(island, {
        world: land, mode: mode(), motion: motion(), fps: 15, board: false, finish: true,
      }, ':host { min-height: 0; background: transparent; } .labels, .sorry { display: none; }').town;
      // Square grids put their two outer plots farther out to either side.
      const edge = here.shape === 'square' ? 20 : 15;
      preview.frame([{ x: -edge, z: edge }, { x: edge, z: -edge }]);
      return;
    }
    const next = await islands(shores, here, tall, homes, deliveries);
    if (signal.aborted || wanted !== worn) return;
    world = last.waiting ? waitingForIslands(next, homes) : next;
    if (!updating) return;
    town.setWorld(world);
    town.setMode(mode());
  }

  const themeWatcher = new MutationObserver(wear);
  themeWatcher.observe(page, { attributes: true, attributeFilter: ['data-theme', 'data-fun-mode', 'data-basics-accent'] });
  const sizeWatcher = new ResizeObserver(wear);
  sizeWatcher.observe(host);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', wear, { signal });
  onReducedMotionChange(() => {
    if (reducedMotion()) deliveries.length = 0;
    preview?.setMotion(motion());
    town?.setMotion(motion());
  }, { signal });
  document.addEventListener('visibilitychange', look, { signal });
  picker.addEventListener('change', () => look(false), { signal });
  look();

  return {
    get town() { return town; },
    look,
    destroy() {
      ended.abort();
      clearTimeout(timer);
      clearTimeout(silence);
      themeWatcher.disconnect();
      sizeWatcher.disconnect();
      town?.destroy();
      preview?.destroy();
      arrival.remove();
      picker.remove();
      notice.remove();
    },
  };
}
