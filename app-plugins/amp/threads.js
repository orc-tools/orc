// The account list stays available to launch confirmations even when another
// sidebar is selected. Refresh older pages as well while a question is pending.
import { activeThreadSource, selectThreadSource, threadRunning } from '/js/plugin-threads.js';
import { cachedConfigData, fetchConfigData } from '/js/config-data.js';
import { announce, setSidebarOpen, showToast } from '/js/core.js';
import { watchNews } from './news.js';

const POLL_MS = 60000;
const VISIBLE_MS = 22000; // Just past the shared first-page cache.

let note = '';
// Why there are no Amp cards, or why they are not up to date. Amp's settings
// show it, and hear `orc:amp-threads-note` on document when it changes.
export const threadsNote = () => note;
function setNote(next) {
  if (next === note) return;
  note = next;
  document.dispatchEvent(new CustomEvent('orc:amp-threads-note'));
}

export function listThreads({ signal, threads, view, base, signIn }) {
  let current = '';
  let visible = [];
  const observations = new Map();
  const news = watchNews({ signal, open: openThread });
  let chat;
  let mounting;
  const close = () => {
    current = '';
    chat?.hide();
  };
  function reset() {
    if (current) location.hash = 'new';
    close();
    chat?.dispose();
    chat = mounting = null;
  }
  function refreshList(archivedId) {
    // A full refresh can take several pages. Retire the confirmed row now,
    // before another swipe can submit it again.
    if (archivedId) {
      observations.delete(archivedId);
      rows.delete(archivedId);
      publish();
    }
    load();
  }

  async function getChat() {
    const pending = mounting ||= import('./thread-chat.js');
    const module = await pending;
    if (signal.aborted || pending !== mounting) return;
    return chat ||= module.mount(base, refreshList, updateState, showWaiting);
  }

  view({
    hash: 'amp-thread', subroutes: true, hide: close,
    async show(hash) {
      current = hash;
      pendingSelection = true;
      selectCurrent();
      const opened = await getChat();
      if (!opened || opened !== chat || current !== hash) return;
      const id = hash.slice('amp-thread/'.length);
      chat.show(id, rows.get(id));
      navigation();
    },
  });
  let on = false;
  let request = 0;
  let timer = null;

  let awaiting = null;
  let scope;
  let rows = new Map();
  let nextOffset = null;
  let failedOffset = 0;
  let busy = false;
  let stalePage = false;
  let signedOut = false;
  let signingIn = '';
  let lastPage = 0;
  let pendingSelection = false;
  const selected = () => activeThreadSource()?.plugin === 'amp';

  function selectCurrent() {
    if (current && pendingSelection && on) {
      selectThreadSource('amp');
      pendingSelection = !selected();
    }
  }

  function openThread(id) {
    location.hash = 'amp-thread/' + id;
  }

  function showWaiting() {
    selectThreadSource('amp');
    setSidebarOpen(true);
    requestAnimationFrame(() => {
      const first = document.querySelector('#list .run-thread.needs-you .run-link');
      first?.focus();
    });
  }

  function navigation() {
    if (!chat || !current) return;
    const id = current.slice('amp-thread/'.length);
    const index = visible.indexOf(id);
    const next = [...visible.slice(index + 1), ...visible.slice(0, Math.max(0, index))]
      .find(other => rows.get(other)?.attention?.canReply && !rows.get(other).stale);
    chat.navigate(visible.length, next && !note ? () => openThread(next) : null, rows.get(id));
  }

  // Keep a newer chat observation even if its tab closes before a slow page
  // arrives. A failed export can make a question stale, never answer it.
  function updateState(id, data) {
    if (!data.state || (scope !== undefined && data.scope !== scope)) return;
    const { state, attention, observedAt, news: said, done, turn, finishId } = data;
    const detail = { state, attention, observedAt, news: said, done, turn, finishId };
    const row = rows.get(id);
    if (row?.observedAt > observedAt) return;
    observations.set(id, { account: data.scope, request, ...detail });
    if (row) {
      const changed = row.state !== state || row.stale || row.news !== said || row.turn !== turn || row.finishId !== finishId || JSON.stringify(row.attention) !== JSON.stringify(attention);
      Object.assign(row, detail, { stale: false });
      if (changed) publish();
      else news.update(scope || '', rows);
    }
  }

  // Redraws wait for the hand to lift. Never apply a swipe to a newer reply
  // or to a different account that took its place during the gesture.
  const archiveKey = row => scope && !note && row?.finishId && !row.stale
    ? `${scope}:${row.finishId}` : '';

  async function archive(id, key) {
    const opened = await getChat();
    const row = rows.get(id);
    if (!opened || opened !== chat || !selected()) return;
    if (!key || archiveKey(row) !== key) {
      showToast('This thread changed. Check the latest reply in Amp.');
      return;
    }
    opened.archiveThread(id, scope, row.finishId, row.title);
  }

  function publish() {
    news.update(scope || '', rows);
    const cards = [...rows.values()].map(({ observedAt, ...row }) => ({ ...row, archiveKey: archiveKey(row) }));
    const stale = (stalePage || cards.some(row => row.stale)) && cards.some(row => row.attention);
    threads('amp', cards, { openInView: true, source: {
      label: 'Amp runs', archive, loading: busy || !!signingIn, loadingLabel: signingIn,
      error: note, more: nextOffset !== null,
      warning: stale ? 'Amp questions may be out of date.' : '',
      onWaiting(ids) {
        if (ids.length !== visible.length) announce(ids.length ? `Amp needs you (${ids.length})` : 'No Amp questions waiting');
        visible = ids;
        navigation();
      },
      loadMore, retry: signedOut ? startSignIn : () => load(note ? failedOffset : 0),
      retryLabel: signedOut ? 'Sign in with Amp' : '',
    } });
    selectCurrent();
  }

  function clearAccount() {
    reset();
    news.clear();
    scope = undefined;
    signingIn = '';
    signedOut = false;
    rows.clear();
    observations.clear();
    visible = [];
    stalePage = false;
    lastPage = 0;
    failedOffset = 0;
    nextOffset = null;
    setNote('');
  }

  async function startSignIn() {
    if (!on || busy || signingIn || !signedOut || signal.aborted) return;
    clearTimeout(timer);
    const id = ++request;
    const report = message => {
      if (signal.aborted || id !== request) return;
      signingIn = message;
      publish();
    };
    report('Checking Amp sign-in…');
    try {
      await signIn(signal, report, 'Finish signing in to Amp. Your runs will appear here.');
    } catch (error) {
      if (signal.aborted || id !== request) return;
      signingIn = '';
      setNote(error.message || 'Could not sign in to Amp. Try again.');
      publish();
      if (!document.hidden) timer = setTimeout(load, POLL_MS);
    }
  }

  function loadMore() {
    if (selected() && !busy && !note && nextOffset !== null) load(nextOffset);
  }

  async function fetchPage(offset) {
    const url = '/api/amp-threads' + (offset ? '?offset=' + offset : '');
    try {
      const response = await fetch(url, { cache: 'no-store', signal });
      if (response.headers.has('X-Orc-Link-Offline')) return { error: 'Reconnect this computer to see Amp runs.' };
      if (response.ok) return await response.json();
      if (response.status === 403) return { error: 'Sign in to Orc to see Amp runs.' };
    } catch { /* Keep the last page during an Orc restart. */ }
    return null;
  }

  async function load(offset = 0) {
    if (!on || signingIn || signal.aborted) return;
    const id = ++request;
    clearTimeout(timer);
    busy = true;
    // An isolated preview can forbid network access altogether. Wait for
    // its capability response before replacing the computer switch.
    if (offset || note || (!rows.size && (selected() || globalThis.ORC_INSTANCE?.kind !== 'isolated'))) publish();

    // Refresh loaded pages together so an archive or reorder below page one
    // is reflected without briefly shrinking the list under the reader.
    const through = offset || lastPage;
    const updated = offset ? new Map(rows) : new Map();
    const pending = new Set(offset ? [] : [...rows.values()].filter(row => row.attention).map(row => row.id));
    let incomplete = false;
    let stale = !!offset && stalePage;
    let checkedBoundary = false;
    let at = offset;
    for (;;) {
      const reply = await fetchPage(at);
      if (signal.aborted || id !== request) return;
      if (reply?.unavailable) {
        // In an isolated copy the very first list can be unavailable.
        // Leave a direct thread link in place to show its own explanation.
        if (scope !== undefined) clearAccount();
        threads('amp', []);
        setNote(reply.error);
        busy = false;
        return;
      }
      if (reply && scope !== undefined && reply.scope !== scope) {
        clearAccount();
        updated.clear();
        pending.clear();
        if (at) return load();
      }
      signedOut = reply?.code === 'signed-out';
      const next = reply?.nextOffset ?? null;
      const stalled = next !== null && (!Number.isSafeInteger(next) || next <= at);
      if (!Array.isArray(reply?.threads) || reply.error || stalled) {
        setNote(reply?.error || (stalled ? 'Amp repeated a page. Try again.' : 'Could not load Amp runs. Try again.'));
        failedOffset = offset;
        break;
      }
      scope = reply.scope;
      incomplete ||= reply.incomplete;
      stale ||= reply.stale;
      for (const row of reply.threads) {
        pending.delete(row.id);
        const seen = observations.get(row.id);
        const prior = seen && seen.account === scope ? seen : rows.get(row.id);
        const noCheck = !row.observedAt && !row.attention && (reply.incomplete || !row.state || row.state === 'idle');
        if (prior && (prior.observedAt > row.observedAt || (!row.observedAt && prior.request === id)
            || (prior.attention && noCheck))) {
          Object.assign(row, { state: prior.state, attention: prior.attention, observedAt: prior.observedAt,
            news: prior.news, done: prior.done, turn: prior.turn, finishId: prior.finishId,
            stale: noCheck && prior.request !== id });
        } else observations.delete(row.id);
        updated.set(row.id, row);
      }
      // Even a page with no new visible cards can advance past Orc runs.
      // A newly started thread can push the last waiting room to the next
      // page. Check that boundary once rather than scanning an entire archive.
      if (next > through && pending.size && !checkedBoundary) {
        checkedBoundary = true;
        at = next;
        continue;
      }
      if (next === null || next > through || (!selected() && !pending.size)) {
        rows = updated;
        for (const key of observations.keys()) if (!rows.has(key)) observations.delete(key);
        stalePage = stale;
        nextOffset = next;
        lastPage = at;
        setNote('');
        break;
      }
      at = next;
    }
    busy = false;
    publish();
    if (rows.has(awaiting)) awaiting = null;
    if (!document.hidden) timer = setTimeout(load, awaiting || selected() || incomplete || visible.length
      || [...rows.values()].some(row => threadRunning(row.state)) ? VISIBLE_MS : POLL_MS);
    awaiting = null;
  }

  function setOn(next) {
    if (next === on) return;
    on = next;
    if (on) {
      load();
      return;
    }
    clearAccount();
    request += 1;
    clearTimeout(timer);
    threads('amp', []);
    setNote('');
  }

  document.addEventListener('orc:amp-thread-started', event => {
    if (!on) return;
    awaiting = event.detail;
    load();
  }, { signal });
  document.addEventListener('orc:thread-source', () => {
    if (!on || busy || signingIn || document.hidden || !selected()) return;
    clearTimeout(timer);
    timer = setTimeout(load, VISIBLE_MS);
  }, { signal });
  document.addEventListener('orc:amp-account-change', () => { clearAccount(); publish(); load(); }, { signal });
  document.addEventListener('visibilitychange', () => { if (on && !document.hidden) load(); }, { signal });
  const configure = config => {
    news.setOn(config?.ui?.eventAlerts?.amp !== false);
    setOn(config?.ampThreads !== false);
  };
  window.addEventListener('orc-config-changed', event => configure(event.detail?.config), { signal });
  // The page loads the settings as it starts, and the server reads every run to
  // answer, so this asks only when the page has none yet.
  Promise.resolve(cachedConfigData() || fetchConfigData())
    .then(({ config }) => { if (!signal.aborted) configure(config); }, () => {});
  return () => { reset(); setOn(false); };
}
