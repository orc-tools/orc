// Sidebar rows and project listings cross laptop boundaries. Chat, files, launches and
// mutations run in the owning laptop's existing window.
import { esc, showToast } from './core.js';
import { leaveForLaptop } from './laptop-switch.js';

export const LAPTOP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>';
export let laptops = [];
export let linkRunListMode = null;
export let thisComputerOnly = false;
export const LOCAL_ONLY_HINT = 'Turn off Hide other computers in the computer menu to open another computer.';
let activeLaptopId = null;
let setModeHandler = null;
const snapshots = new Map();
// Ownership and visibility are enough to draw the destination. The other
// laptops publish their rows independently as their reads finish.
let notifyChecked;
const laptopsReady = new Promise(resolve => { notifyChecked = resolve; });
export function markLinkedLaptopsChecked() { notifyChecked(); }
let laptopsChecked = false;
laptopsReady.then(() => {
  laptopsChecked = true;
  if (countWait) changed();
});
export function onLinkedLaptopsChecked(listener) { laptopsReady.then(listener); }

// An early click can beat the first link response. Keep single-computer
// switching usable if the optional link module or its request never loads.
export function waitForLaunchLaptops() {
  return new Promise(resolve => {
    const fallback = setTimeout(resolve, 1200);
    onLinkedLaptopsChecked(() => {
      clearTimeout(fallback);
      resolve();
    });
  });
}
const changed = () => document.dispatchEvent(new CustomEvent('orc:linked-runs'));
export const linkedId = (owner, id) => '@' + owner + ':' + id;
export function updateCurrentLaptopId(id) {
  activeLaptopId = typeof id === 'string' && id ? id : null;
}
export function currentLaptopId() {
  return laptops.find(item => item.current)?.id || activeLaptopId || null;
}
export function refForRunId(id, currentId = currentLaptopId()) {
  if (!id || typeof id !== 'string') return null;
  if (id.startsWith('@')) {
    const sep = id.indexOf(':');
    if (sep > 1 && sep < id.length - 1) return { owner: id.slice(1, sep), id: id.slice(sep + 1) };
  }
  return { owner: currentId || null, id };
}
export function resolveTransferRunId(ref, currentId = currentLaptopId()) {
  if (!ref) return null;
  if (typeof ref === 'string') return ref;
  if (typeof ref.id !== 'string' || !ref.id) return null;
  if (!ref.owner) return ref.id;
  if (!currentId) return null;
  return ref.owner === currentId ? ref.id : linkedId(ref.owner, ref.id);
}
export function updateLinkRunListMode(mode, localOnly = false) {
  const changed = localOnly !== thisComputerOnly;
  thisComputerOnly = localOnly;
  linkRunListMode = !localOnly && (mode === 'combined' || mode === 'separate') ? mode : null;
  if (changed) document.dispatchEvent(new Event('orc:local-only'));
}
export function registerLinkModeSetter(handler) {
  setModeHandler = handler;
}
export function setLinkRunListMode(mode) {
  if (!thisComputerOnly) return setModeHandler?.(mode);
}

function linkedRow(owner, row) {
  const key = id => linkedId(owner, id);
  const meta = { ...row.meta };
  for (const field of ['parentRunId', 'planRunId', 'planBuildRunId', 'runId']) {
    if (meta[field]) meta[field] = key(meta[field]);
  }
  if (Array.isArray(meta.runGroup?.members)) {
    const group = { ...meta.runGroup };
    if (group.root) group.root = key(group.root);
    if (group.planRunId) group.planRunId = key(group.planRunId);
    group.members = group.members.map(member => member.runId ? { ...member, runId: key(member.runId) } : member);
    meta.runGroup = group;
  }
  const mapChildren = children => children.map(child => child?.childRunId ? { ...child, childRunId: key(child.childRunId) } : child);
  if (Array.isArray(meta.evals?.children)) meta.evals = { ...meta.evals, children: mapChildren(meta.evals.children) };
  for (const field of ['relationshipChildren', 'forks']) {
    if (Array.isArray(meta[field])) meta[field] = mapChildren(meta[field]);
  }
  return { ...row, meta, id: key(row.id), owner, originalId: row.id };
}

const hasUnreadInbox = headers => headers.get('X-Orc-Inbox-Unread') === '1';
export let viewedInboxUnread = false;
export function updateViewedInbox(headers) {
  const unread = hasUnreadInbox(headers);
  if (unread === viewedInboxUnread) return;
  viewedInboxUnread = unread;
  document.dispatchEvent(new CustomEvent('orc:laptop-menu'));
}

async function readPart(id, part, previous, { swr = false } = {}) {
  const headers = {};
  if (previous?.etag) headers['If-None-Match'] = previous.etag;
  if (swr && !previous && part !== 'search') headers['X-Orc-Link-SWR'] = '1';
  const res = await fetch('/api/link/sidebar/' + encodeURIComponent(id) + '/' + part, {
    cache: 'no-store', headers,
  });
  if (!res.ok && res.status !== 304) throw new Error('Could not load linked runs');
  return {
    etag: res.headers.get('ETag') || previous?.etag,
    rows: res.status === 304 ? previous.rows : await res.json(),
    inboxUnread: hasUnreadInbox(res.headers),
    asleep: res.headers.has('X-Orc-Link-Offline'),
    stale: res.headers.get('X-Orc-Link-Stale') === '1',
    settled: res.headers.get('X-Orc-Settled-Etag') || (res.status === 304 && previous.settled),
    marks: res.headers.get('X-Orc-Sidebar-Settled-Etag') || (res.status === 304 && previous.marks),
  };
}

// Separate sidebars load peer games on demand when the game picker opens.
export async function readLinkedGames(id) {
  const live = await readPart(id, 'live');
  const settled = live.settled ? await readPart(id, 'settled') : null;
  const byId = new Map();
  for (const part of [live, settled]) {
    for (const row of part?.rows || []) {
      if (row.meta?.gameLaunches?.length && !byId.has(row.id)) {
        byId.set(row.id, { ...linkedRow(id, row), hostOffline: part.asleep });
      }
    }
  }
  return [...byId.values()];
}

// A laptop that stops answering often comes straight back, so a scene keeps
// its runs this long. `lastSeen` is when a window opened since then was told.
const GONE_AFTER_MS = 2 * 60_000;
function setAsleep(state, asleep, lastSeen) {
  state.asleep = asleep;
  state.asleepAt = asleep ? state.asleepAt || lastSeen || Date.now() : 0;
}
const isGone = state => Boolean(state?.asleepAt && Date.now() - state.asleepAt >= GONE_AFTER_MS);

// The scenes on Home stand for every computer's runs, so the first count waits
// for each one's first answer rather than start small and jump. A slow one gets
// a second. Afterwards runs come and go as they are heard of.
const FIRST_COUNT_WAIT_MS = 1000;
let countReady = false;
let countWait = 0;
export function linkedCountReady() {
  if (countReady) return true;
  countReady = laptopsChecked && [...snapshots.values()].every(state => state.read);
  if (countReady) clearTimeout(countWait);
  else countWait ||= setTimeout(() => {
    countReady = true;
    changed();
  }, FIRST_COUNT_WAIT_MS);
  return countReady;
}

// The sidebar's rows without those of computers that have been away too long,
// and the computers left.
export function countedSidebar(local, settledAt) {
  const sidebar = linkedSidebar(local, settledAt);
  const counted = laptops.filter(item => !item.hidden
    && (item.current || (snapshots.has(item.id) && !isGone(snapshots.get(item.id)))));
  return {
    ...sidebar,
    runs: sidebar.runs.filter(row => !row.owner || !isGone(snapshots.get(row.owner))),
    computers: laptops.some(item => item.current) ? counted : [{ current: true }],
  };
}

async function poll(id, state, { refresh = false } = {}) {
  if (state.busy) return;
  state.busy = true;
  const swr = !refresh && !state.live;
  let stale = false;
  try {
    const live = await readPart(id, 'live', state.live, { swr });
    const [settled, marks] = await Promise.all([
      !live.settled ? null : live.settled === state.settled?.etag ? state.settled : readPart(id, 'settled', state.settled, { swr }).catch(() => state.settled),
      live.marks && live.marks === state.marks?.etag ? state.marks : readPart(id, 'marks', state.marks, { swr }).catch(() => state.marks),
    ]);
    stale = Boolean(live.stale || settled?.stale || marks?.stale);
    if (snapshots.get(id) !== state) return;
    if (state.live?.rows === live.rows && state.settled === settled && state.marks?.rows === marks?.rows
        && state.asleep === live.asleep && state.live.stale === live.stale
        && state.live.inboxUnread === live.inboxUnread) return;
    const byId = new Map();
    for (const row of [...live.rows, ...(settled?.rows || [])]) {
      if (typeof row.id === 'string' && !byId.has(row.id)) byId.set(row.id, linkedRow(id, row));
    }
    setAsleep(state, live.asleep);
    Object.assign(state, { live, settled, marks, read: true, runs: [...byId.values()] });
    changed();
  } catch {
    if (snapshots.get(id) === state && !(state.asleep && state.read)) {
      setAsleep(state, true);
      state.read = true;
      changed();
    }
  } finally {
    state.busy = false;
    if (!refresh && stale && snapshots.get(id) === state && !state.refreshTimer) {
      state.refreshTimer = setTimeout(() => {
        state.refreshTimer = 0;
        if (snapshots.get(id) === state) poll(id, state, { refresh: true });
      }, 0);
    }
  }
}

export function updateLaptops(next, destinations = next) {
  launchLaptops = destinations;
  let different = JSON.stringify(next) !== JSON.stringify(laptops);
  laptops = next;
  for (const id of snapshots.keys()) {
    if (!next.some(item => item.id === id && !item.current && item.href)) {
      const removed = snapshots.get(id);
      if (removed?.refreshTimer) clearTimeout(removed.refreshTimer);
      snapshots.delete(id);
    }
  }
  for (const item of next) {
    if (item.current || !item.href) continue;
    if (!snapshots.has(item.id)) {
      snapshots.set(item.id, { runs: [] });
    }
    const state = snapshots.get(item.id);
    if (item.asleep) setAsleep(state, true, item.lastSeen);
    if (isGone(state) !== Boolean(state.gone)) {
      state.gone = !state.gone;
      different = true;
    }
    poll(item.id, state);
  }
  document.dispatchEvent(new CustomEvent('orc:launch-laptops'));
  if (different) changed();
}

// Separate mode has no sidebar snapshots. Read only the live part while
// the menu is open, without mixing the other laptops into the run list.
const menuReads = new Map();
export function refreshLaptopMenu(open) {
  const targets = open && !laptops.length
    ? launchLaptops.filter(item => !item.connect && !item.current && !item.asleep && item.href) : [];
  for (const id of menuReads.keys()) {
    if (!targets.some(item => item.id === id)) menuReads.delete(id);
  }
  for (const { id } of targets) {
    const state = menuReads.get(id) || {};
    if (state.busy) continue;
    state.busy = true;
    menuReads.set(id, state);
    readPart(id, 'live', state.live).catch(() => null).then(live => {
      if (menuReads.get(id) !== state) return;
      Object.assign(state, { busy: false, live });
      document.dispatchEvent(new CustomEvent('orc:laptop-menu'));
    });
  }
}

export function laptopMenuLive(id) {
  const state = snapshots.get(id) || menuReads.get(id);
  const live = state?.live;
  return state?.asleep || live?.asleep || live?.stale ? null : live;
}

export function linkedSidebar(local, settledAt) {
  const current = laptops.find(item => item.current);
  if (!current) return { runs: local, settledAt };
  const visible = item => !item?.hidden;
  const runs = visible(current) ? [...local] : [];
  const marks = visible(current) ? { ...settledAt } : {};
  for (const [id, snapshot] of snapshots) {
    const owner = laptops.find(item => item.id === id);
    if (!visible(owner)) continue;
    for (const row of snapshot.runs) runs.push(row);
    for (const [run, at] of Object.entries(snapshot.marks?.rows || {})) marks[linkedId(id, run)] = at;
  }
  const ownerOf = row => row.owner ? laptops.find(item => item.id === row.owner) : current;
  return { runs, settledAt: marks, ownerOf };
}

export function laptopLabel(owner) {
  if (!owner) return '';
  const name = owner.name + (owner.asleep || snapshots.get(owner.id)?.asleep ? ' · Asleep' : '');
  return '<span class="run-laptop" title="' + esc(name) + '">' + LAPTOP_ICON + '<span translate="no">' + esc(name) + '</span></span>';
}

// Keep the launch destinations independent of sidebar grouping and visibility.
export let launchLaptops = [];

export async function readLaunchProjects(id) {
  const { rows, asleep, stale } = await readPart(id, 'projects?details=1');
  const legacy = Array.isArray(rows);
  const projects = legacy ? rows : rows?.projects;
  if (!Array.isArray(projects)) throw new Error('Unavailable');
  return { rows: projects, legacy, offline: asleep || stale };
}

async function exchange(data) {
  const res = await fetch('/api/link/transfer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await res.json().catch(() => null);
  if (!res.ok || !result) throw new Error(result?.error || 'Could not switch computers. Try again.');
  const count = data.payload?.draft?.attachments?.length;
  if (count && result.copied !== count) {
    throw new Error('Update Orc on the computer you connected through to switch with attachments. Your draft is here.');
  }
  return result;
}

const warmedRuns = new Map();
const WARM_THROTTLE_MS = 10000;

export function warmLaptop(target, runId) {
  if (!target || target === 'self') return;
  const item = laptops.find(entry => entry.id === target);
  if (!item || item.current || item.asleep || !item.href) return;
  const key = runId ? `${target}:${runId}` : target;
  const now = Date.now();
  if (now - (warmedRuns.get(key) || 0) < WARM_THROTTLE_MS) return;
  warmedRuns.set(key, now);
  if (warmedRuns.size > 200) warmedRuns.delete(warmedRuns.keys().next().value);
  fetch('/api/link/warm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(runId ? { peer: target, runId } : { peer: target }),
  }).catch(() => {});
}

let switching = false;
export async function openLaptop(target, hash, payload) {
  const owner = () => (payload.draft ? launchLaptops : laptops).find(entry => entry.id === target)
    || launchLaptops.find(entry => entry.id === target);
  const item = owner();
  if (switching) return;
  switching = true;
  try {
    if (thisComputerOnly) throw new Error(LOCAL_ONLY_HINT);
    if (payload.draft) {
      const catalog = item?.href && !item.current && !item.asleep && await readLaunchProjects(target).catch(() => null);
      if (!catalog || catalog.offline || owner()?.href !== item.href || owner()?.asleep) {
        throw new Error('Couldn’t reach that computer. Your draft is here. Try again when it reconnects.');
      }
      if (!payload.machineOnly && !catalog.rows.some(row =>
        (typeof row === 'string' ? row : row.checkoutKey || row.launchKey) === payload.launchKey)) {
        throw new Error(`This project is no longer available on ${item.name}. Your draft is here. Choose another copy.`);
      }
    } else {
      if (!item?.href || item.current) return showToast('This laptop is unavailable.');
      if (item.asleep && item.hasCache === false) return showToast(`Couldn’t reach ${item.name}. Try again when it’s awake.`);
    }
    const dest = new URL(item.href);
    dest.hash = hash;
    const { key } = await exchange({ target, payload: { ...payload, from: currentLaptopId() }, port: dest.port });
    if (thisComputerOnly) throw new Error(LOCAL_ONLY_HINT);
    dest.searchParams.set('orc-transfer', key);
    leaveForLaptop({ ...item, href: dest.href, seamless: true });
    return true;
  } catch (error) {
    if (payload.draft) throw error;
    showToast(error.message);
  } finally {
    switching = false;
  }
}

function arrival() {
  const url = new URL(location.href);
  const take = url.searchParams.get('orc-transfer');
  if (!take) return null;
  url.searchParams.delete('orc-transfer');
  history.replaceState(history.state, '', url);
  return exchange({ take }).catch(error => { showToast(error.message); return null; });
}

export const laptopArrival = arrival();
