// Sidebar rows and project listings cross laptop boundaries. Chat, files, launches and
// mutations run in the owning laptop's existing window.
import { esc, isOtherComputerWindow, showToast } from './core.js';
import { leaveForLaptop } from './laptop-switch.js';

export const LAPTOP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>';
const HEADLESS_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="7" rx="1.5"/><rect x="3" y="13" width="18" height="7" rx="1.5"/><path d="M7 7.5h.01M7 16.5h.01"/></svg>';
export const computerIcon = headless => (headless ? HEADLESS_ICON : LAPTOP_ICON);
// The end of a computer menu's row. The server icon says headless there, because
// the word beside "this device" made the whole menu wider.
export const computerNoteHtml = (note, headless) => (note ? `<span class="link-menu-note">${esc(note)}</span>` : '')
  + (headless ? `<span class="link-menu-headless" role="img" aria-label="headless" title="Headless">${HEADLESS_ICON}</span>` : '');
export let laptops = [];
// Run on can show another computer's list without moving the window. Its
// actual owner still handles drafts, local run IDs and transfer tickets.
export let sidebarLaptop = null;
export const sidebarLaptops = () => !laptops.length && sidebarLaptop ? [sidebarLaptop] : laptops;
export let linkRunListMode = null;
let activeLaptopId = null;
let selfPeerId = null;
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
// A saved draft can show Retry at that point and still use the first reply.
export function waitForLaunchLaptops({ onTimeout, timeout = 1200 } = {}) {
  return new Promise(resolve => {
    const fallback = setTimeout(onTimeout ?? resolve, timeout);
    onLinkedLaptopsChecked(() => {
      clearTimeout(fallback);
      resolve();
    });
  });
}
const changed = () => document.dispatchEvent(new CustomEvent('orc:linked-runs'));
export const linkedId = (owner, id) => '@' + owner + ':' + id;
export function updateCurrentLaptopId(id, peerId) {
  selfPeerId = peerId || null;
  activeLaptopId = typeof id === 'string' && id ? id : null;
}
export function currentLaptopId() {
  return laptops.find(item => item.current)?.id || activeLaptopId || null;
}
// "self" and the view ports belong to the window that resolved the link.
// A link shared with a different window needs the owning computer's peer id.
export function runLink(id) {
  const current = launchLaptops.find(item => item.current);
  const owner = current?.peerId || selfPeerId;
  if (!/^[0-9a-f]{16}$/.test(owner)) return location.origin + '/#' + encodeURIComponent(id);
  const home = launchLaptops.find(item => item.thisDevice && !item.current)?.href || location.origin;
  return new URL('/#' + linkedId(owner, encodeURIComponent(id)), home).href;
}

export function runLinkOwner(peerId) {
  if (peerId === selfPeerId && currentLaptopId() === 'self') return { current: true };
  return launchLaptops.find(item => item.peerId === peerId);
}

// Connect checks each phone at the destination, so it can offer addresses
// but must never probe another computer for a run on the phone's behalf.
export async function runLinkDestinations(id, signal) {
  const others = launchLaptops.filter(item => !item.current);
  const reachable = item => !item.asleep && item.href;
  const candidates = others.filter(reachable);
  const approved = candidates.filter(item => item.href.startsWith('https://'));
  if (approved.length || candidates.some(item => item.connect)) return { choices: approved };

  // Keep confirmed matches when one computer times out. Only a complete
  // set of answers from the computers still linked can trigger a switch.
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener('abort', abort);
  const timeout = setTimeout(abort, 6000);
  try {
    const answers = await Promise.allSettled(candidates.map(async item => {
      const response = await fetch('/api/link/has-run/' + encodeURIComponent(item.id) + '/' + encodeURIComponent(id),
        { cache: 'no-store', signal: controller.signal });
      const found = response.ok ? (await response.json()).found : null;
      if (typeof found !== 'boolean') throw new Error('Incomplete run lookup');
      return found;
    }));
    if (signal.aborted) return null;
    const current = launchLaptops.filter(item => !item.current);
    let incomplete = current.length !== others.length;
    const owners = [];
    for (const item of current) {
      const index = candidates.findIndex(entry => entry.id === item.id && entry.href === item.href && entry.peerId === item.peerId);
      const answer = answers[index];
      if (!reachable(item) || answer?.status !== 'fulfilled') {
        incomplete = true;
      } else if (answer.value) {
        owners.push(item);
      }
    }
    if (!owners.length && incomplete) return null;
    if (owners.length === 1 && !incomplete) return { owner: owners[0] };
    return { choices: owners, duplicate: owners.length > 1, incomplete };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  }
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
export function updateLinkRunListMode(mode) {
  linkRunListMode = mode === 'combined' || mode === 'separate' ? mode : null;
}
export function registerLinkModeSetter(handler) {
  setModeHandler = handler;
}
export function setLinkRunListMode(mode) {
  return setModeHandler?.(mode);
}

function linkedRow(owner, row) {
  const key = id => linkedId(owner, id);
  const meta = { ...row.meta };
  for (const field of ['parentRunId', 'planRunId', 'planBuildRunId', 'openedByRun', 'runId']) {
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
    etag: res.headers.get('ETag') || (res.status === 304 ? previous?.etag : null),
    unchanged: res.status === 304,
    rows: res.status === 304 ? previous.rows : await res.json(),
    inboxUnread: hasUnreadInbox(res.headers),
    // Only projects and usage are still answered for a computer that is asleep.
    asleep: res.headers.has('X-Orc-Link-Offline'),
    stale: res.headers.get('X-Orc-Link-Stale') === '1',
    settled: res.headers.get('X-Orc-Settled-Etag') || (res.status === 304 && previous.settled),
    marks: res.headers.get('X-Orc-Sidebar-Settled-Etag') || (res.status === 304 && previous.marks),
  };
}

export const readLinkedAlerts = (id, previous) => readPart(id, 'alerts', previous);

// Separate sidebars load peer games on demand when the game picker opens.
export async function readLinkedGames(id) {
  const live = await readPart(id, 'live');
  const settled = live.settled ? await readPart(id, 'settled') : null;
  const byId = new Map();
  for (const part of [live, settled]) {
    for (const row of part?.rows || []) {
      if (row.meta?.gameLaunches?.length && !byId.has(row.id)) {
        byId.set(row.id, linkedRow(id, row));
      }
    }
  }
  return [...byId.values()];
}

// A laptop that stops answering often comes straight back, so its runs stay,
// greyed out, this long. `lastSeen` is when a window opened since then was told.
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
  countReady = laptopsChecked && sidebarLaptops().every(item => item.current || !item.href || snapshots.get(item.id)?.read);
  if (countReady) clearTimeout(countWait);
  else countWait ||= setTimeout(() => {
    countReady = true;
    changed();
  }, FIRST_COUNT_WAIT_MS);
  return countReady;
}

// The sidebar's rows, and the computers that have not been away too long.
export function countedSidebar(local, settledAt) {
  const sidebar = linkedSidebar(local, settledAt);
  const shown = sidebarLaptops();
  const counted = shown.filter(item => !item.hidden
    && (item.current || (snapshots.has(item.id) && !isGone(snapshots.get(item.id)))));
  return {
    ...sidebar,
    computers: shown.length ? counted : [{ current: true }],
  };
}

export function pollLaptop(item, options) {
  if (item.current || !item.href) return;
  const { id } = item;
  if (!snapshots.has(id)) snapshots.set(id, { runs: [] });
  const state = snapshots.get(id);
  if (item.asleep) setAsleep(state, true, item.lastSeen);
  poll(id, state, { ...options, split: item.splitRuns && !item.asleep });
  return state;
}

// Only matching replies can place new rows on the shelf. Keep the visible
// list separate from cached responses so partial reads can still use 304s.
function linkedList(id, previous, live, archive, times) {
  const byId = new Map();
  for (const row of live) {
    if (typeof row.id === 'string' && !byId.has(row.id)) byId.set(row.id, linkedRow(id, row));
  }
  let settledAt = times;
  if (!archive) {
    // A run missing from live could be moving to the archive. Keep its
    // previous row and placement until we have both halves of the list.
    settledAt = Object.create(null);
    for (const key of byId.keys()) {
      if (times && Object.hasOwn(times, key)) settledAt[key] = times[key];
    }
    for (const row of previous.runs) {
      const key = row.originalId;
      if (byId.has(key)) continue;
      byId.set(key, row);
      if (Object.hasOwn(previous.settledAt, key)) settledAt[key] = previous.settledAt[key];
    }
  } else {
    // A matching archive proves membership even without timestamps. Never
    // copy a stale mark onto a reopened run. Null sorts by run activity.
    settledAt ??= Object.create(null);
    for (const row of archive) {
      if (typeof row.id !== 'string' || byId.has(row.id)) continue;
      byId.set(row.id, linkedRow(id, row));
      if (!times) settledAt[row.id] = previous.settledAt && Object.hasOwn(previous.settledAt, row.id)
        ? previous.settledAt[row.id] : null;
    }
  }
  return { runs: [...byId.values()], settledAt };
}

async function poll(id, state, { refresh = false, split = false } = {}) {
  if (state.busy) {
    // A launch can finish during the read that started when the menu opened.
    if (refresh) state.refresh = true;
    return;
  }
  state.busy = true;
  const previous = state.pending || state;
  const swr = !refresh && !previous.live;
  let stale = false;
  try {
    // On first contact with a peer that advertises both parts we need all
    // three reads. Start them together and check the live row set's tags in
    // case a run moved mid-flight. Later polls usually need just live.
    const liveRead = readPart(id, 'live', previous.live, { swr });
    const read = (part, useCache, cached = previous[part]) =>
      readPart(id, part, cached, { swr: useCache }).catch(() => cached);
    const early = swr && split && { settled: read('settled', true), marks: read('marks', true) };
    const live = await liveRead;
    // A slow shelf should not hold up details for rows already on screen.
    if (state.preview && snapshots.get(id) === state && !live.stale) {
      const rows = new Map(live.rows.map(row => [row.id, row]));
      state.preview.runs = state.preview.runs.map(run => {
        const row = rows.get(run.originalId);
        return row ? linkedRow(id, row) : run;
      });
      changed();
    }
    async function companion(part, tag) {
      const cached = previous[part];
      let found = tag && tag === cached?.etag ? cached : await (early ? early[part] : read(part, swr));
      // Only retry a speculative read if the peer confirmed it has the part.
      if (early && tag && tag !== found?.etag && (!found || !live.stale)) {
        found = await read(part, false, found);
      }
      // A fresh live reply validates matching cached rows, even on a 304.
      if (!live.stale && tag && tag === found?.etag && found.stale) return { ...found, stale: false };
      return found;
    }
    const [settled, marks] = await Promise.all([
      live.settled ? companion('settled', live.settled) : null,
      companion('marks', live.marks),
    ]);
    if (snapshots.get(id) !== state) return;
    const missingArchive = live.settled && live.settled !== settled?.etag;
    const missingMarks = live.marks && live.marks !== marks?.etag;
    // Give mismatched first replies one refresh to catch up. After that
    // publish live runs and unread mail even if the archive is still down.
    if (swr && (missingArchive || (missingMarks && marks))) {
      state.pending = { live, settled, marks };
      stale = true;
      return;
    }
    state.pending = null;
    stale = Boolean(live.stale || (missingArchive ? live.settled !== state.live?.settled : settled?.stale)
      || (missingMarks ? live.marks !== state.live?.marks : marks?.stale));
    // A fresh live response (including a 304) can replace the preview.
    // Use the same reconciliation as every other poll when only part of
    // the shelf is available, so a missing timestamp cannot freeze a row.
    const preview = state.preview;
    if (!live.stale && !settled?.stale && !marks?.stale) state.preview = null;
    if (!preview && !state.asleep && state.live?.rows === live.rows && state.live.stale === live.stale
        && state.live.inboxUnread === live.inboxUnread
        && state.live.settled === live.settled && state.live.marks === live.marks
        && state.settled?.rows === settled?.rows && state.settled?.etag === settled?.etag
        && state.marks?.rows === marks?.rows && state.marks?.etag === marks?.etag) {
      state.live = live;
      return;
    }
    const list = linkedList(id, preview || state, live.rows, missingArchive ? null : settled?.rows || [],
      missingMarks ? null : marks?.rows);
    Object.assign(state, { live, settled, marks, missingArchive }, list);
    setAsleep(state, false);
    state.read = true;
  } catch {
    if (snapshots.get(id) !== state || (state.asleep && state.read)) return;
    setAsleep(state, true);
    state.read = true;
  } finally {
    state.busy = false;
    if ((state.refresh || (!refresh && stale)) && snapshots.get(id) === state && !state.refreshTimer) {
      state.refresh = false;
      state.refreshTimer = setTimeout(() => {
        state.refreshTimer = 0;
        if (snapshots.get(id) === state) poll(id, state, { refresh: true });
      }, 0);
    }
  }
  if (sidebarLaptops().some(item => item.id === id)) changed();
  else {
    if (galleryOpen) document.dispatchEvent(new CustomEvent('orc:gallery-runs'));
    if (chatOpen) document.dispatchEvent(new CustomEvent('orc:chat-linked-runs'));
  }
}

export function selectSidebarLaptop(item) {
  const next = item?.current ? null : item;
  if (next?.id === sidebarLaptop?.id) return;
  sidebarLaptop = next;
  if (!laptops.length) {
    if (next && !snapshots.has(next.id)) pollLaptop(next);
    changed();
  }
  document.dispatchEvent(new CustomEvent('orc:sidebar-laptop'));
}

// Only a mounted Chat or Gallery needs the rest of the lists in Separate mode.
let chatOpen = false;
export function watchChatRuns(open) {
  chatOpen = open;
  if (!open) return;
  for (const item of launchLaptops) {
    if (!item.current && !item.connect && item.href && !snapshots.has(item.id)) pollLaptop(item);
  }
}

// Index each snapshot once, without retaining a superseded list.
const openerIndexes = new WeakMap();
function openerIndex(rows) {
  if (openerIndexes.has(rows)) return openerIndexes.get(rows);
  const byId = new Map(), byOpener = new Map();
  for (const row of rows) {
    byId.set(row.originalId, row);
    const mark = row.meta.openedByLinked;
    if (typeof mark?.peer !== 'string' || !/^[0-9a-f]{16}([0-9a-f]{48})?$/.test(mark.peer)) continue;
    const key = linkedId(mark.peer.slice(0, 16), mark.runId);
    if (!byOpener.has(key)) byOpener.set(key, []);
    byOpener.get(key).push(row);
  }
  const index = { byId, byOpener };
  openerIndexes.set(rows, index);
  return index;
}

// The switcher's "self" is relative to the window. Chat links and the
// opener's saved launch addresses use the computers' stable peer ids.
export function linkedOpenedRuns(chat, launches = []) {
  const current = launchLaptops.find(item => item.current)?.peerId;
  const result = [];
  for (const item of launchLaptops) {
    if (item.current || item.connect || item.peerId === current || !/^[0-9a-f]{16}$/.test(item.peerId)) continue;
    const state = snapshots.get(item.id);
    if (!state?.runs.length) continue;
    // Ignore transfer previews. Only the owner's lists and this chat's
    // launch receipts can identify an opener, never a plain watch or title.
    const { byId, byOpener } = openerIndex(state.runs);
    const address = id => linkedId(item.peerId, id);
    const children = new Set(byOpener.get(linkedId(current, chat)));
    for (const id of launches) {
      const ref = refForRunId(id);
      if (ref?.owner !== item.peerId) continue;
      const row = byId.get(ref.id);
      if (row && row.meta.openedByLinked == null) children.add(row);
    }
    for (const row of children) {
      const meta = { ...row.meta };
      const qualify = run => ({ ...run, runId: address(run.runId) });
      if (meta.startAfter?.runId) meta.startAfter = qualify(meta.startAfter);
      if (Array.isArray(meta.waitFor?.runs)) meta.waitFor = { ...meta.waitFor, runs: meta.waitFor.runs.map(qualify) };
      result.push({ ...row, meta, id: address(row.originalId), computer: item.name,
        lastSeen: Boolean(item.asleep || !item.href || state.asleep || state.live?.stale || state.settled?.stale || state.missingArchive),
        settled: Object.hasOwn(state.settledAt || {}, row.originalId) });
    }
  }
  return result;
}

let galleryOpen = false;
export function galleryComputers() {
  // Visibility in the sidebar is independent of Gallery. Connect phones
  // have separate device approvals and cannot read another host's lists.
  return launchLaptops.filter(item => !item.connect && (item.current || (item.href && !item.asleep)))
    .map(item => item.hidden ? { ...item, hidden: false } : item);
}
export function gallerySnapshot(id) {
  const state = snapshots.get(id);
  return state && !isGone(state) ? state.runs : [];
}
export function watchGallery(open) {
  galleryOpen = open;
  if (!open || laptops.length) return;
  for (const item of galleryComputers()) {
    if (!item.current && item.id !== sidebarLaptop?.id) pollLaptop(item);
  }
}

export function updateLaptops(next, destinations = next) {
  const previous = sidebarLaptops();
  const chatChanged = chatOpen && !next.length && JSON.stringify(launchLaptops) !== JSON.stringify(destinations);
  launchLaptops = destinations;
  laptops = next;
  if (sidebarLaptop) sidebarLaptop = destinations.find(item => item.id === sidebarLaptop.id && !item.current && item.href) || null;
  const shown = sidebarLaptops();
  let different = JSON.stringify(shown) !== JSON.stringify(previous);
  // Keep a sleeping computer's last list until it is unlinked.
  for (const id of snapshots.keys()) {
    const destination = destinations.find(item => item.id === id && !item.current && (item.href || (item.asleep && !item.connect)));
    if (!destination) {
      const removed = snapshots.get(id);
      if (removed?.refreshTimer) clearTimeout(removed.refreshTimer);
      snapshots.delete(id);
    } else if (!next.length || destination.hidden) {
      snapshots.get(id).preview = null;
    }
  }
  for (const item of shown) {
    const state = pollLaptop(item);
    if (!state) continue;
    if (isGone(state) !== Boolean(state.gone)) {
      state.gone = !state.gone;
      different = true;
    }
  }
  if (chatOpen) {
    for (const item of destinations) {
      if (!item.connect && !shown.includes(item)) pollLaptop(item);
    }
  } else if (galleryOpen) watchGallery(true);
  document.dispatchEvent(new CustomEvent('orc:launch-laptops'));
  if (different) changed();
  else if (chatChanged) document.dispatchEvent(new CustomEvent('orc:chat-linked-runs'));
}

// Separate needs only the live part for indicators on the other computers.
const menuReads = new Map();
export function refreshLaptopMenu(open) {
  const targets = open && !laptops.length
    ? launchLaptops.filter(item => !item.connect && !item.current && !item.asleep && item.href && item.id !== sidebarLaptop?.id) : [];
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
  const state = menuReads.get(id) || snapshots.get(id);
  const live = state?.live;
  return state?.asleep || live?.stale ? null : live;
}

// Both ends of the ticket live on this device (/api/link stays on
// loopback). Keep just the drawn labels and placement, never the run
// objects, files, paths, project details or chat. No persistent storage.
export function sidebarPreview(target, entries, marks, grouped = false) {
  if (location.hostname !== '127.0.0.1' || globalThis.ORC_INSTANCE?.remote
      || !laptops.some(item => item.id === target && item.href?.startsWith('http://127.0.0.1:'))) return;
  const rows = [];
  const groups = new Map();
  for (const { runRef: run, parentRef, el } of entries) {
    if (!run || run.thread || run.waitingStep || run.pending) continue;
    const owner = run.owner || currentLaptopId();
    const id = run.originalId || run.id;
    // Identify a project group by a row in it, preferably one the
    // destination can already name. No project paths travel with it.
    const group = grouped && el?.closest('.run-group');
    if (group) {
      if (!groups.has(group)) groups.set(group, { owner, id });
      else if (owner === target) Object.assign(groups.get(group), { owner, id });
    }
    if (!owner || owner === target) continue;
    const snapshot = snapshots.get(owner);
    const settled = run.owner ? (snapshot?.preview || snapshot)?.settledAt : marks;
    const { title, phase, status, createdAt, harness } = run.meta || {};
    const item = { owner, id, title: String(title || id).slice(0, 120), phase, status, createdAt, harness, mtime: run.mtime };
    if (group) item.group = groups.get(group);
    if (parentRef) item.parent = parentRef.originalId || parentRef.id;
    if (el?.hasAttribute('data-search-context')) item.context = true;
    if (settled && Object.hasOwn(settled, id)) item.settled = settled[id];
    rows.push(item);
    if (rows.length === 250) break;
  }
  return rows;
}

// The destination supplies its own runs and links. A preview can only
// draw a different, still visible computer. It never populates runById.
export function restoreSidebarPreview(rows, returning = false, filter) {
  if (!Array.isArray(rows)) return;
  const allowed = new Set(laptops.filter(item => !item.current && !item.hidden && item.href).map(item => item.id));
  const previews = new Map();
  for (const item of rows) {
    if (!allowed.has(item?.owner) || typeof item.id !== 'string') continue;
    const { owner, id, title, phase, status, createdAt, harness, mtime } = item;
    const state = snapshots.get(owner);
    if (!state || (!returning && state.read && !state.asleep && !state.live?.stale)) continue;
    if (!previews.has(owner)) previews.set(owner, {
      runs: [], settledAt: Object.create(null), known: new Map(state.runs.map(run => [run.originalId, run])),
    });
    const preview = previews.get(owner);
    const known = preview.known.get(id);
    const meta = { ...known?.meta, title, phase, status, createdAt, harness };
    const row = known ? { ...known, meta, mtime } : linkedRow(owner, { id, meta, mtime, files: [] });
    if (typeof item.parent === 'string') row.meta.parentRunId = linkedId(owner, item.parent);
    row.previewPlacement = { filter, context: item.context, group: resolveTransferRunId(item.group) };
    preview.runs.push(row);
    if (Object.hasOwn(item, 'settled')) preview.settled[id] = item.settled;
  }
  for (const [owner, { runs, settledAt }] of previews) snapshots.get(owner).preview = { runs, settledAt };
}

export function linkedSidebar(local, settledAt) {
  const shown = sidebarLaptops();
  if (!shown.length) return { runs: local, settledAt };
  const current = shown.find(item => item.current && !item.hidden);
  const runs = current ? [...local] : [];
  const marks = current ? { ...settledAt } : {};
  for (const { id, hidden } of shown) {
    const snapshot = snapshots.get(id);
    if (hidden || !snapshot || isGone(snapshot)) continue;
    const list = snapshot.preview || snapshot;
    for (const row of list.runs) runs.push(row);
    for (const [run, at] of Object.entries(list.settledAt || {})) marks[linkedId(id, run)] = at;
  }
  const ownerOf = row => row.owner ? shown.find(item => item.id === row.owner) : current;
  const selected = !laptops.length && snapshots.get(sidebarLaptop.id);
  const notice = !selected || (selected.live && !isGone(selected)) ? ''
    : isAsleep(sidebarLaptop) ? `${sidebarLaptop.name} is asleep.`
    : selected.read ? 'Couldn’t load runs.' : 'Loading runs…';
  return { runs, settledAt: marks, ownerOf, computers: shown, notice };
}

export const isAsleep = owner => Boolean(owner && (owner.asleep || snapshots.get(owner.id)?.asleep));

// Nothing of a sleeping computer opens. Says so, and returns whether it did.
export function refuseAsleep(owner) {
  if (!owner?.asleep) return false;
  showToast(`${owner.name} is asleep. Wake it up to open it.`);
  return true;
}

// Without a title where the row it sits in has a tooltip of its own.
export function laptopLabel(owner, titled = true) {
  if (!owner) return '';
  const name = owner.name + (isAsleep(owner) ? ' · Asleep' : '');
  return '<span class="run-laptop"' + (titled ? ' title="' + esc(name + (owner.headless ? ' · Headless' : '')) + '"' : '') + '>'
    + computerIcon(owner.headless) + '<span translate="no">' + esc(name) + '</span></span>';
}

// Keep the launch destinations independent of sidebar grouping and visibility.
export let launchLaptops = [];

// The link lists no computers until another one is linked, so the name comes
// from the config Orc answers with.
let selfName = '';
export function setSelfName(name) { selfName = name || ''; }
export const thisComputer = () => launchLaptops.find(item => item.current)
  || { id: 'self', name: selfName || 'this computer', current: true };
// On a phone "this computer" would mean the phone, so a sentence names the computer.
export const thisComputerPhrase = () => isOtherComputerWindow() ? thisComputer().name : 'this computer';

export async function readLaunchProjects(id, previous) {
  const { rows, asleep, stale, etag, unchanged } = await readPart(id, 'projects?details=1', previous);
  const offline = asleep || stale;
  // A saved response can still become unavailable or come back online with
  // exactly the same projects. Preserve the peer's draft capabilities too.
  if (unchanged) return { ...previous, etag, offline };
  const legacy = Array.isArray(rows);
  const projects = legacy ? rows : rows?.projects;
  if (!Array.isArray(projects)) throw new Error('Unavailable');
  return { rows: projects, etag, legacy, offline, protectsDrafts: rows?.protectsDrafts === true };
}

// What another computer's subscriptions have left, as its own Orc reports it.
export async function readLinkedUsage(id, swr = false) {
  const { rows, asleep, stale } = await readPart(id, 'usage', null, { swr });
  if (!Array.isArray(rows?.providers)) throw new Error('Unavailable');
  return { usage: rows, asleep, stale };
}

async function exchange(data, signal) {
  const res = await fetch('/api/link/transfer', { signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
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
  const item = sidebarLaptops().find(entry => entry.id === target);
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
export async function openLaptop(target, hash, payload, leave = leaveForLaptop, signal) {
  const owner = () => (payload.draft ? launchLaptops : laptops).find(entry => entry.id === target)
    || launchLaptops.find(entry => entry.id === target);
  const item = owner();
  if (switching) return;
  switching = true;
  try {
    if (payload.draft) {
      const catalog = item?.href && !item.current && !item.asleep && await readLaunchProjects(target).catch(() => null);
      if (!catalog || catalog.offline || owner()?.href !== item.href || owner()?.asleep) {
        throw new Error('Couldn’t reach that computer. Your draft is here. Try again when it reconnects.');
      }
      if (payload.revisions && !catalog.protectsDrafts) {
        throw new Error(`Update Orc on ${item.name} before switching with a draft. Your draft is here.`);
      }
      if (!payload.machineOnly && !catalog.rows.some(row =>
        (typeof row === 'string' ? row : row.checkoutKey || row.launchKey) === payload.launchKey)) {
        throw new Error(`This project is no longer available on ${item.name}. Your draft is here. Choose another copy.`);
      }
    } else {
      if (!item?.href || item.current) return showToast('This laptop is unavailable.');
      if (refuseAsleep(item)) return;
    }
    const dest = new URL(item.href);
    dest.hash = hash;
    const from = currentLaptopId();
    const { key } = await exchange({ target, payload: { ...payload, from }, port: dest.port }, signal);
    if (signal?.aborted) return;
    if (owner()?.href !== item.href || owner()?.asleep) throw new Error('That computer changed. Try again.');
    dest.searchParams.set('orc-transfer', key);
    const run = payload.list?.preview && !payload.draft && !payload.settle && hash === '#' + payload.id
      ? payload.id : null;
    const options = { ...item, href: dest.href, seamless: true, signal };
    if (run) return await leave({ ...options, from, run }) === 'navigating';
    leave(options);
    return true;
  } catch (error) {
    if (payload.draft) throw error;
    if (!signal?.aborted) showToast(error.message);
  } finally {
    switching = false;
  }
}

export const phoneDraftBridge = globalThis.orcPhoneDraft || globalThis.webkit?.messageHandlers?.orcPhoneDraft;

export const takeLaptopTransfer = take => exchange({ take });

// Both view origins reach the viewer's Orc. A missing receipt (older host,
// restart or interrupted switch) always leaves the source draft recoverable.
export async function draftReceipt(draftRevision, saved = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    return (await exchange({ draftRevision, saved }, controller.signal)).saved === true;
  } catch { return false; }
  finally { clearTimeout(timer); }
}

function arrival() {
  const url = new URL(location.href);
  if (url.hash === '#new' && url.searchParams.has('orc-phone-draft')) {
    url.searchParams.delete('orc-phone-draft');
    history.replaceState(history.state, '', url);
    // The phone holds plain text for this origin only. Reuse the regular
    // incoming-draft checks, including the local draft and project match.
    if (!phoneDraftBridge) return null;
    return Promise.race([
      phoneDraftBridge.postMessage({ action: 'take' }),
      new Promise(resolve => setTimeout(() => resolve(null), 2000)),
    ]).then(data => {
      if (!data?.text) throw new Error();
      return { draft: { text: data.text, attachments: [] }, project: data.project,
        launchKey: data.launchKey, machineOnly: true, assistant: true };
    }).catch(() => { showToast('Couldn’t bring the draft over. It’s still on the first computer.'); return null; });
  }
  const take = url.searchParams.get('orc-transfer');
  if (!take) return null;
  url.searchParams.delete('orc-transfer');
  history.replaceState(history.state, '', url);
  return takeLaptopTransfer(take).catch(error => { showToast(error.message); return null; });
}

export const laptopArrival = arrival();
