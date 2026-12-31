// What Amp did while you were elsewhere, as pop-ups like the ones for Orc's own
// runs (ui/js/review-prompts.js). A thread that is ready, asks, needs approval
// or failed keeps its pop-up until you close it or open the thread. A plain
// reply goes by itself. The bell lists them all.
//
// What was closed or opened is kept in this browser, and every open window
// follows it. Whatever happened before a browser first looked stays quiet.
import { runs, toast } from '/js/core.js';
import { receiveNotification } from '/js/workspace-notifications.js';
import { finishedText } from './handover.js';

const RECENT_MS = 86400000;
const KEPT = 300;
const hashOf = id => 'amp-thread/' + id;
const pathOf = id => '/api/amp-threads/' + encodeURIComponent(id);
const changedAt = row => Date.parse(row.updatedAt) || 0;

// What `row` has to say, or null while it works and for one that rests.
// `key` changes when it has something new, also in the same words.
export function newsOf(row) {
  const { state, attention, turn, news = '' } = row;
  if (attention && state !== 'approval') return { kind: 'question', key: `question:${attention.id}` };
  // Words that only sound like a question are a reply, as they are in the list.
  const kind = { approval: 'approval', ready: 'ready', replied: 'replied', waiting: 'replied', error: 'error' }[state];
  return kind ? { kind, key: `${kind}:${turn}:${news}` } : null;
}

const SAYS = {
  ready: { title: 'Ready on Amp', bell: 'Ready for a PR', tone: 'success' },
  question: { title: 'Amp needs you', bell: 'Amp has a question' },
  approval: { title: 'Amp needs your approval', bell: 'Approval required in Amp' },
  replied: { title: 'Amp replied', bell: 'Amp replied', goes: true },
  error: { title: 'Amp stopped with an error', bell: 'Amp stopped with an error', tone: 'error' },
};

export function watchNews({ signal, open }) {
  const showing = new Map(); // thread id -> its pop-up
  let scope = '';
  let store = '';
  let record = null;
  let rows = new Map();
  let on = false;

  const readRecord = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(store));
      if (Number.isFinite(saved?.since)) return { since: saved.since, closed: saved.closed || {}, opened: saved.opened || {} };
    } catch { /* This page starts its own. */ }
    return null;
  };
  const save = () => {
    for (const name of ['closed', 'opened']) record[name] = Object.fromEntries(Object.entries(record[name]).slice(-KEPT));
    try { localStorage.setItem(store, JSON.stringify(record)); } catch { /* This page still knows. */ }
  };
  // Last in, last to be dropped.
  const put = (name, id, value) => {
    const latest = readRecord();
    if (latest) record = latest;
    delete record[name][id];
    record[name][id] = value;
    save();
  };

  const isOpen = id => location.hash === '#' + hashOf(id) && !document.hidden;
  const recent = row => changedAt(row) > Math.max(record.since, Date.now() - RECENT_MS);
  const unopened = row => recent(row) && changedAt(row) > (record.opened[row.id] || 0);
  // A thread that is an Orc run's own is told by that run.
  const ownRun = row => runs.some(run => run.meta?.threadLink?.url === row.url);

  function close(id) {
    const shown = showing.get(id);
    showing.delete(id);
    shown?.toast?.dismiss();
  }

  // Every open window can spot the same news. Give Orc the same id for it,
  // without putting the account or the text of a reply in the id.
  async function ring({ row, news, detail }) {
    const key = new TextEncoder().encode(JSON.stringify([scope, row.id, news.key]));
    const digest = await crypto.subtle.digest('SHA-256', key);
    const clientId = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
    receiveNotification({ clientId, title: `Amp · ${row.title}`, message: SAYS[news.kind].bell, detail, url: '#' + hashOf(row.id), quiet: true });
  }

  function draw(shown) {
    const { row, news } = shown;
    const { title, tone = 'info', goes } = SAYS[news.kind];
    const read = { label: news.kind === 'question' && row.attention.canReply ? 'Answer' : 'Open thread', onClick: () => open(row.id) };
    const actions = [read];
    if (news.kind === 'approval') actions.unshift({ label: 'Open in Amp', href: row.url });
    const options = {
      title: `${title}: ${row.title}`, kind: 'prose', tone,
      description: row.project?.split('/').filter(Boolean).pop() || row.place || '',
      detail: shown.detail,
      open: actions.length > 1 ? { onClick: () => open(row.id) } : null,
      openOnCard: true,
      actions, duration: goes ? undefined : Infinity,
    };
    shown.toast = toast(options.title, { ...options, onDismiss: reason => {
      if (reason === 'code' || showing.get(row.id) !== shown) return;
      showing.delete(row.id);
      put('closed', row.id, news.key);
    } });
  }

  async function readWork(id) {
    try {
      const response = await fetch(pathOf(id), { cache: 'no-store', signal, headers: { 'X-Orc-Amp-Messages': 'none' } });
      const data = response.ok ? await response.json() : null;
      if (data?.scope === scope) return data.handover;
    } catch { /* The thread still opens. */ }
  }

  async function show(row, news) {
    const shown = { row, news, toast: null, detail: news.kind === 'question' ? row.attention.question
      : news.kind === 'ready' && row.done ? `${finishedText(row.done)}.` : news.kind === 'approval' ? '' : row.news || '' };
    showing.set(row.id, shown);
    if (news.kind === 'ready') {
      const work = await readWork(row.id);
      if (signal.aborted || showing.get(row.id) !== shown) return;
      // Its commits are in a run already, which says the rest.
      if (work?.runId && !work.action) {
        showing.delete(row.id);
        put('closed', row.id, news.key);
        return;
      }
      if (work?.problem) shown.detail = work.problem;
    }
    ring(shown);
    draw(shown);
  }

  function sync() {
    if (!record) return;
    for (const id of showing.keys()) if (!rows.has(id)) close(id);
    // The newest is first in the list and last to pop up, which puts it in front.
    for (const row of [...rows.values()].reverse()) {
      if (isOpen(row.id)) {
        // The open thread is often ahead of the list, which names its last
        // change later. What it showed by then has been read.
        const seen = Math.max(changedAt(row), (row.observedAt || 0) / 1000);
        if (seen > (record.opened[row.id] || 0)) put('opened', row.id, seen);
        close(row.id);
        continue;
      }
      const shown = showing.get(row.id);
      // Not checked since it last changed, so what is known still stands.
      if (row.stale || (!row.observedAt && row.state !== 'working')) continue;
      const news = newsOf(row);
      const wanted = on && news && unopened(row) && record.closed[row.id] !== news.key && !ownRun(row);
      if (shown && (!wanted || shown.news.key !== news.key)) close(row.id);
      if (wanted && !showing.has(row.id)) show(row, news);
    }
  }

  window.addEventListener('hashchange', sync, { signal });
  document.addEventListener('visibilitychange', sync, { signal });
  window.addEventListener('storage', event => {
    if (!record || event.key !== store) return;
    record = readRecord() || record;
    sync();
  }, { signal });

  return {
    // The list as it now is, for the account it belongs to.
    update(account, list) {
      if (account !== scope) {
        for (const id of [...showing.keys()]) close(id);
        scope = account;
        store = 'orcAmpNews:' + scope;
        record = scope ? readRecord() : null;
        if (scope && !record) {
          record = { since: Date.now(), closed: {}, opened: {} };
          save();
        }
      }
      rows = list;
      sync();
    },
    setOn(next) {
      if (on === next) return;
      on = next;
      sync();
    },
    clear() {
      for (const id of [...showing.keys()]) close(id);
      rows = new Map();
      scope = '';
      record = null;
    },
  };
}
