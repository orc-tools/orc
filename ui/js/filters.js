import { currentLaptopId, isAsleep, laptops, laptopLabel, linkedSidebar, laptopArrival, onLinkedLaptopsChecked, openLaptop, refForRunId, resolveTransferRunId, restoreSidebarPreview, sidebarPreview, warmLaptop } from './linked-runs.js';
import { openInNewWindow, wantsNewWindow } from './desktop-windows.js';
// orc-ui: Saved filter views, the filter menu, search, and the run list.

import { clearFailedRead, markRunRead, refresh, chatComposerReady, focusChatComposer, updateChatRun, orcRegisterOverlayCloser, prefetchChat, prefetchPlan } from './panel-navigation.js';
import { chatTabAvailable } from './chat-timeline.js';
import { landingTab, openSameRunPlan } from './plan-reveal.js';
import { matchingPrUrl, prBadgeHtml, prQuery, prReviewCardHtml, resolvePrUrls } from './pr-badge.js';
import { bindHoverCard } from './hover-card.js';
import { autoUpdate } from '../vendor/orc-ds.min.js';
import { placeTip } from './floating.js';
import { pressHold } from './press-hold.js';
import { focusPhonePrompt } from './phone-shell.js';
import { loadStyle } from './lazy-css.js';
import { $, CHAT_KEY, EDIT_ICON, GEAR_ICON, MORE_ICON, focusControl, PLANNING_PAGE, absoluteStamp, deliveryTagHtml, focusTagHtml, serversTaskTagHtml, announce, canonicalPhase, captureFocus, collapsedGroups, esc, focusRunDestination, followSidebarHash, highlightSearchMatch, holdInert, isOpenConversation, isSidebarDone, isMergeQueued, mergeWrappingUpUntil, needsAttention, isQuestionRun, labelMenuTrigger, lastActiveRunId, lastSearchSignature, nativeInput, powerMode, restoreFocus, returnSettleSwipe, slideRowAway, slideRowBack, reviewParent, reviewsForRun, runById, runCreated, runStarted, runs, runsLoaded, runStateTagHtml, searchControl, setFocusRunDestination, setLastActiveRunId, setLastSearchSignature, setSidebarGroupByState, setSidebarOpen, showToast, sidebarGroupBy, sidebarProjectOrder, sessionStatus, sessionStatusHtml, needsYouLampHtml, CONTROL_KEY, toastKept } from './core.js';
import { harnessMark, modelAgent } from './agent-marks.js';
import { activeThreadSource, pluginThreads, selectThreadSource, threadSources, threadStateLabel } from './plugin-threads.js';
import { cachedConfigData, normPath } from './config-data.js';
import { confirmChange } from './confirm-change.js';
import { effortLabel } from './launch-options.js';
import { glideSidebar, reducedMotion, sidebarTops } from './motion.js';
import { knownHarnesses } from './harnesses.js';
import { unpushedMainHtml, watchRepoSync } from './repo-sync.js';
import { runListIndex, isDesignRun, externalReviewAuthor, groupCountsLabel, groupStepOf, groupWait, isExternalReview, isLocalReviewRun, isOrchestrationWorker, isRequestedWorker, isPlanGroupRoot, isPlanningRun, isPlanRevealPending, isPlanTabHidden, openManualSteps, pairedBuildOf, shownManualSteps, planStartingSince, presentRun, runNoteLabel, runState, stateText, isProjectChat } from './run-presentation.js';
import { forgetUndo, offerUndo, rememberUndo } from './undo-history.js';
import { waitForPaneClosed } from './session-close.js';
import { JOB_VERBS, jobRole } from './orchestrate-routes.js';
import { hintedLabel, shortcutHint, shortcutMatches } from './shortcuts.js';
import { flushManualSteps, openStepsDue } from './manual-steps-state.js';
import { paintedFunMode } from './fun-modes.js';
import { mountRunRowSlot, mountSidebarHeadSlot, themeComponent } from './theme-components.js';
import { SIDEBAR_INSIDE_ROWS, contentQuery, contentResult, insideHeading, insideHits, nextInsideHits, moreText, onContentResults, retryContentSearch, whereHtml } from './run-content-search.js';
import { activeFilterToken, buildAgeOptions, buildModelOptions, buildProjectOptions, matchesAgeFilter, matchingModel, matchesProjectFilter, parseSearchQuery, replaceFilterToken } from './search-filters.js';
import { checkTerminals, confirmSettle, settleScope } from './settle-preview.js';
import { PHONE_MEDIA } from './layout-media.js';
import { editBatch, hasRunBatch, sidebarBatches } from './sidebar-batches.js';
// [{ id, name, conds: [{ key, op: 'is'|'not'|'any', value }] }] —
// persisted so filters survive a refresh. Single-value operators keep string
// values; set operators use string arrays.
// A view's conditions are grouped: conds AND together within a group, groups OR
// together across the view — so (session-status=running AND done=false) OR (session-status=running AND
// project=rails). `groups` is an array of groups, each an array of conds.
// orchestration.py's ROLES; each has a branch-line colour in index.html
// The sidebar on a machine that has never started a run.
// A reviewed PR chip in a run row names who picked it up or approved it.
if (globalThis.document?.addEventListener) {
  bindHoverCard(document, '#list .pr-tag[data-review]', chip => {
    const run = runById(chip.closest('.run')?.dataset.id);
    return run ? prReviewCardHtml(run.meta, chip.getAttribute('href')) : '';
  });
}

const NO_RUNS_HTML = '<p><strong>No runs yet</strong></p><p>Your first run will show up here.</p>';
const HIDDEN_LAPTOPS_EMPTY_HTML = '<p><strong>No runs shown</strong></p><p>Laptops taken out of the combined list keep their own.</p>';
const WORKER_ROLE_LABELS = {
  research: 'Research', implementation: 'Implementation', review: 'Review',
  design: 'Design', test: 'Test', general: 'General',
};

const PRE_SETTLEMENT_FILTER_VIEW_SEEDS = [
  { id: 'active', name: 'Active', groups: [[
    { key: 'session-status', op: 'any', value: ['idle', 'running'] },
    { key: 'done', op: 'is', value: 'false' },
  ], [
    { key: 'phase', op: 'is', value: 'ship' },
    { key: 'status', op: 'is', value: 'awaiting-gate' },
    { key: 'done', op: 'is', value: 'false' },
  ], [
    { key: 'session-status', op: 'any', value: ['idle', 'running'] },
    { key: 'outcome', op: 'is', value: 'answered' },
  ], [
    { key: 'phase', op: 'is', value: 'planning' },
    { key: 'status', op: 'is', value: 'awaiting-gate' },
    { key: 'done', op: 'is', value: 'false' },
  ], [{ key: 'conversation', op: 'is', value: 'open' }]] },
  { id: 'done', name: 'Done', groups: [[{ key: 'done', op: 'is', value: 'true' }]] },
];
const DONE_SEED = PRE_SETTLEMENT_FILTER_VIEW_SEEDS[1];
const NEEDS_ATTENTION_SEED = { id: 'needs-attention', name: 'Needs attention', groups: [[
  { key: 'attention', op: 'is', value: 'true' },
  { key: 'settled', op: 'is', value: 'false' },
]] };
const FILTER_VIEW_SEEDS = [
  { id: 'active', name: 'Active', groups: [[{ key: 'settled', op: 'is', value: 'false' }]] },
  NEEDS_ATTENTION_SEED,
];
// Version 8 swapped the untouched Done built-in for Needs attention, right
// after Active or where Done stood. An edited or renamed Done is the user's
// own view, and a list with neither built-in left gets none back.
function migrateNeedsAttentionSeed(views) {
  const doneAt = views.findIndex(view => sameView(view, DONE_SEED));
  const kept = views.filter(view => !sameView(view, DONE_SEED));
  if (kept.some(view => view.id === NEEDS_ATTENTION_SEED.id)) return kept;
  const activeAt = kept.findIndex(view => view.id === FILTER_VIEW_SEEDS[0].id);
  const at = activeAt >= 0 ? activeAt + 1 : doneAt;
  return at < 0 ? kept : [...kept.slice(0, at), NEEDS_ATTENTION_SEED, ...kept.slice(at)];
}
// The version-2 built-ins, from when runs could be paused: Active excluded
// paused runs and a Paused view listed them.
const PAUSE_ERA_ACTIVE_SEED = { id: 'active', name: 'Active', groups: [[
  { key: 'session-status', op: 'any', value: ['idle', 'running'] },
  { key: 'status', op: 'not', value: 'paused' },
  { key: 'done', op: 'is', value: 'false' },
], PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0].groups[1]] };
const PAUSED_SEED = { id: 'paused', name: 'Paused', groups: [[{ key: 'status', op: 'is', value: 'paused' }]] };
const LEGACY_ACTIVE_FILTER_SEEDS = [
  [{ id: 'active', name: 'Active', groups: [[
    { key: 'session-status', op: 'any', value: ['idle', 'running'] },
  ]] }, () => [PAUSE_ERA_ACTIVE_SEED, PAUSED_SEED]],
  [{ id: 'active', name: 'Active', groups: [[
    { key: 'session-status', op: 'any', value: ['idle', 'running'] },
    { key: 'status', op: 'not', value: 'paused' },
  ]] }, () => [PAUSE_ERA_ACTIVE_SEED]],
];
// Only a precise old built-in view migrates. A named "Active" view is ordinary
// user data once it differs at all; deleted/empty lists stay deleted/empty.
// Stamped so it runs at most once per browser: deleting the done row off Active
// leaves the exact superseded shape again, and an every-load migration would
// keep restoring done=false under the user.
const FILTER_VIEW_MIGRATION_KEY = 'orcFilterViewsMigration';
const FILTER_VIEW_MIGRATION_VERSION = '8';
const PRE_CONVERSATION_ACTIVE_SEED = { ...PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0],
  groups: PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0].groups.slice(0, 4) };
function migrateConversationActiveSeed(views) {
  return views.map(view => sameView(view, PRE_CONVERSATION_ACTIVE_SEED) ? PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0] : view);
}
const PRE_QUESTION_ACTIVE_SEED = { ...PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0],
  groups: PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0].groups.slice(0, 2) };
function migrateQuestionActiveSeed(views) {
  return views.map(view => sameView(view, PRE_QUESTION_ACTIVE_SEED) ? PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0] : view);
}
const PRE_PLANNING_ACTIVE_SEED = { ...PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0],
  groups: PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0].groups.slice(0, 3) };
function migratePlanningActiveSeed(views) {
  return views.map(view => sameView(view, PRE_PLANNING_ACTIVE_SEED) ? PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0] : view);
}
const SESSION_ACTIVE_FILTER_SEED = { id: 'active', name: 'Active',
  groups: [PAUSE_ERA_ACTIVE_SEED.groups[0]] };
const sameView = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function migrateShipActiveSeed(views) {
  return views.map(view => sameView(view, SESSION_ACTIVE_FILTER_SEED) ? PAUSE_ERA_ACTIVE_SEED : view);
}
function migratePauseEraSeeds(views) {
  return views.filter(view => !sameView(view, PAUSED_SEED))
    .map(view => sameView(view, PAUSE_ERA_ACTIVE_SEED) ? PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0] : view);
}
function migrateLegacyActiveSeed(views) {
  let migrated = false;
  return views.flatMap(view => {
    if (migrated) return [view];
    const serialized = JSON.stringify(view);
    const hit = LEGACY_ACTIVE_FILTER_SEEDS.find(([old]) => JSON.stringify(old) === serialized);
    if (!hit) return [view];
    migrated = true;
    return hit[1]();
  });
}
function validConds(conds) {
  return (Array.isArray(conds) ? conds : []).filter(c => {
    if (!c || typeof c.key !== 'string') return false;
    if ((c.op === 'is' || c.op === 'not') && typeof c.value === 'string') return true;
    return c.op === 'any' && Array.isArray(c.value)
      && c.value.length > 0 && c.value.every(value => typeof value === 'string');
  }).map(c => ({ ...c, value: Array.isArray(c.value) ? [...new Set(c.value)] : c.value }));
}
// The session-status field was called `tmux-status` while tmux was a transport.
// Stored views keep whatever key they were saved with, so the old name is
// renamed on load — before the legacy Active-seed migration, whose exact-shape
// match is written against the current key.
const LEGACY_SESSION_STATUS_KEY = 'tmux-status';
function renameLegacySessionStatusKey(views) {
  if (!Array.isArray(views)) return views;
  const renameCond = c => (c && c.key === LEGACY_SESSION_STATUS_KEY ? { ...c, key: 'session-status' } : c);
  return views.map(v => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v.groups)) return { ...v, groups: v.groups.map(g => (Array.isArray(g) ? g.map(renameCond) : g)) };
    if (Array.isArray(v.conds)) return { ...v, conds: v.conds.map(renameCond) };
    return v;
  });
}
// `active=true` historically meant paneAlive. The set operator preserves the
// surrounding AND group without duplicating it into two OR branches.
function migrateActiveGroup(group) {
  return [group.map(c => {
    if (c.key !== 'active') return c;
    const wantsAlive = (c.value === 'true') === (c.op === 'is');
    return wantsAlive
      ? { key: 'session-status', op: 'any', value: ['idle', 'running'] }
      : { key: 'session-status', op: 'is', value: 'offline' };
  })];
}
// non-string/malformed entries would throw in esc() and blank the whole app —
// same guard shape as the old orcSearchChips sanitizer. Also migrates the
// pre-groups flat `conds` shape: a legacy view's conds become one AND group.
function sanitizeFilterViews(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(v => v && typeof v.id === 'string' && typeof v.name === 'string'
      && (Array.isArray(v.groups) || Array.isArray(v.conds)))
    .map(v => {
      const sourceGroups = Array.isArray(v.groups) ? v.groups : [v.conds];
      const groups = sourceGroups.map(validConds).filter(g => g.length).flatMap(migrateActiveGroup);
      return { id: v.id, name: v.name, groups };
    });
}
export let filterViews = [];
{
  let rawViews = null;
  try { rawViews = localStorage.getItem('orcFilterViews'); } catch (e) {}
  if (rawViews === null) {
    // seed only when the key is absent — an empty array means the user
    // deleted every seed, and that choice must never be un-done
    filterViews = FILTER_VIEW_SEEDS.map(v => ({ id: v.id, name: v.name, groups: v.groups.map(g => g.map(c => ({ ...c }))) }));
    try { localStorage.setItem('orcFilterViews', JSON.stringify(filterViews)); } catch (e) {}
    // a fresh seed is already the current shape — stamp it so the legacy
    // migration never gets a chance to rewrite an edit of it later
    try { localStorage.setItem(FILTER_VIEW_MIGRATION_KEY, FILTER_VIEW_MIGRATION_VERSION); } catch (e) {}
  } else {
    let parsed = [];
    try { parsed = JSON.parse(rawViews); } catch (e) {}
    let stamp = null;
    try { stamp = localStorage.getItem(FILTER_VIEW_MIGRATION_KEY); } catch (e) {}
    const stored = renameLegacySessionStatusKey(Array.isArray(parsed) ? parsed : []);
    // Each step runs once, for a browser stamped before its version.
    const stampedAt = /^[1-9][0-9]*$/.test(stamp || '') ? Number(stamp) : 0;
    let migrated = stored;
    if (stampedAt < 1) migrated = migrateLegacyActiveSeed(migrated);
    if (stampedAt < 2) migrated = migrateShipActiveSeed(migrated);
    if (stampedAt < 3) migrated = migratePauseEraSeeds(migrated);
    if (stampedAt < 4) migrated = migrateQuestionActiveSeed(migrated);
    if (stampedAt < 5) migrated = migratePlanningActiveSeed(migrated);
    if (stampedAt < 6) migrated = migrateConversationActiveSeed(migrated);
    if (stampedAt < 7) migrated = migrated.map(view =>
      sameView(view, PRE_SETTLEMENT_FILTER_VIEW_SEEDS[0]) ? FILTER_VIEW_SEEDS[0] : view);
    if (stampedAt < 8) migrated = migrateNeedsAttentionSeed(migrated);
    if (stamp !== FILTER_VIEW_MIGRATION_VERSION) {
      try { localStorage.setItem(FILTER_VIEW_MIGRATION_KEY, FILTER_VIEW_MIGRATION_VERSION); } catch (e) {}
    }
    filterViews = sanitizeFilterViews(migrated);
    // Persist legacy active=true/false migration once so future edits expose
    // the session-status field rather than carrying hidden compatibility data.
    if (JSON.stringify(parsed) !== JSON.stringify(filterViews)) {
      try { localStorage.setItem('orcFilterViews', JSON.stringify(filterViews)); } catch (e) {}
    }
  }
}
function saveFilterViews() {
  try { localStorage.setItem('orcFilterViews', JSON.stringify(filterViews)); } catch (e) {}
}
// Runs settled by hand, as in T3 Code: { runId: settledAtMs }. They leave the
// list for the Settled shelf whatever their state.
const SETTLED_RUNS_KEY = 'orcSettledRuns';
function sanitizeRunIds(value) {
  return [...new Set((Array.isArray(value) ? value : [])
    .filter(id => typeof id === 'string')
    .map(id => id.trim())
    .filter(Boolean))];
}
function loadRunIds(key) {
  let raw = null;
  try { raw = localStorage.getItem(key); } catch (e) {}
  if (raw === null) return [];
  let parsed = [];
  try { parsed = JSON.parse(raw); } catch (e) {}
  const ids = sanitizeRunIds(parsed);
  if (raw !== JSON.stringify(ids)) {
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch (e) {}
  }
  return ids;
}
// Runs used to be pinnable in the sidebar; clear the list they were kept in.
try { localStorage.removeItem('orcPinnedRunIds'); } catch (e) {}
const GROUP_LABELS = { project: 'Project', laptop: 'Laptop', none: 'None' };
const SORT_LABELS = {
  newest: 'Newest',
  oldest: 'Oldest',
  'needs-you': 'Needs you first',
  priority: 'Priority',
};
const SIDEBAR_SORT_KEY = 'orcSidebarSortBy';
let sidebarSortBy = 'newest';
try {
  const saved = localStorage.getItem(SIDEBAR_SORT_KEY);
  if (Object.hasOwn(SORT_LABELS, saved)) sidebarSortBy = saved;
} catch (e) {}

const PRIORITY_ORDER_KEY = 'orcSidebarPriorityRuns';
// The retired Priority grouping saved every visible run on each move, so its
// order would pin the whole list above any new run.
try { localStorage.removeItem('orcSidebarPriorityOrder'); } catch (e) {}
let priorityRunIds = loadRunIds(PRIORITY_ORDER_KEY);
let priorityGroups = new Map();
let priorityGroupOf = new Map();
let priorityDragId = null;

// TESTABLE: sidebar priority order.
// `group` is the drawn order of the moved run's group. The run and every row
// above its new place become prioritised, because a prioritised run always
// leads its group. Other groups keep their places in the saved order.
function movePriorityRun(saved, group, id, to, existing) {
  const from = group.indexOf(id);
  if (from < 0 || !(to >= 0) || to >= group.length || from === to) return null;
  const next = group.filter(other => other !== id);
  next.splice(to, 0, id);
  const placed = new Set(saved);
  const lead = next.slice(0, Math.max(to, next.findLastIndex(other => placed.has(other))) + 1);
  const members = new Set(lead);
  const lastSlot = saved.findLastIndex(other => members.has(other));
  const live = new Set(existing);
  const result = [];
  let taken = 0;
  saved.forEach((other, index) => {
    result.push(members.has(other) ? lead[taken++] : other);
    if (index === lastSlot) result.push(...lead.slice(taken));
  });
  if (lastSlot < 0) result.push(...lead);
  return result.filter(other => live.has(other));
}
// END TESTABLE: sidebar priority order.

let prioritySyncInFlight = 0;
let priorityImported = false;
function pushPriorityOrder(payload) {
  if (typeof fetch !== 'function') return;
  prioritySyncInFlight++;
  fetch('/api/priority-runs', {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(5000),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  }).then(res => {
    if (res.ok && typeof powerMode !== 'undefined' && powerMode === 'low') {
      refresh({ force: true }).catch(() => {});
    }
  }).catch(() => {}).finally(() => { prioritySyncInFlight--; });
}
export function syncPriorityRuns(headerValue) {
  if (headerValue === null || headerValue === undefined) return false;
  let parsed = null;
  try { parsed = JSON.parse(headerValue); } catch { return false; }
  const serverRuns = sanitizeRunIds(parsed);
  if (!priorityImported) {
    priorityImported = true;
    if (!serverRuns.length && priorityRunIds.length) {
      pushPriorityOrder({ import: priorityRunIds });
      return false;
    }
  }
  if (prioritySyncInFlight || JSON.stringify(serverRuns) === JSON.stringify(priorityRunIds)) return false;
  priorityRunIds = serverRuns;
  try {
    if (serverRuns.length || localStorage.getItem(PRIORITY_ORDER_KEY) !== null) {
      localStorage.setItem(PRIORITY_ORDER_KEY, JSON.stringify(serverRuns));
    }
  } catch (e) {}
  return true;
}
function savePriorityOrder(next) {
  try {
    localStorage.setItem(PRIORITY_ORDER_KEY, JSON.stringify(next));
  } catch (e) {
    return sidebarToastError('Could not save the priority order — enable browser storage, then try again');
  }
  priorityRunIds = next;
  priorityImported = true;
  renderList();
  pushPriorityOrder({ runs: next });
  return true;
}
// Only while the order is still the one this move made: another window or a
// laptop can have changed it since.
let priorityMoves = 0;
function changePriorityOrder(next) {
  const previous = priorityRunIds;
  if (!savePriorityOrder(next)) return false;
  const holds = order => () => JSON.stringify(priorityRunIds) === JSON.stringify(order);
  const put = (order, words) => () => {
    if (!savePriorityOrder(order)) return false;
    announce(words);
    return true;
  };
  rememberUndo({ key: `priority:${++priorityMoves}`, stands: holds(next), canRedo: holds(previous),
    undo: put(previous, 'The priority order is back as it was'), redo: put(next, 'The priority order is changed again') });
  return true;
}
const priorityRunTitle = id => {
  const meta = (runs.find(run => run.id === id) || linkedRunRow(id))?.meta || {};
  return meta.title || meta.sourceRef || id;
};
export function priorityPosition(id) {
  const group = priorityGroups.get(priorityGroupOf.get(id));
  return group ? { index: group.indexOf(id), count: group.length, placed: priorityRunIds.includes(id) } : null;
}
export function movePriorityRoot(id, to) {
  const group = priorityGroups.get(priorityGroupOf.get(id));
  const next = group && movePriorityRun(priorityRunIds, group, id, to, runs.map(run => run.id));
  if (!next || !changePriorityOrder(next)) return false;
  announce(`Moved ${priorityRunTitle(id)} to position ${to + 1} of ${group.length}`);
  return true;
}
export function clearPriorityRoot(id) {
  if (!priorityRunIds.includes(id) || !changePriorityOrder(priorityRunIds.filter(other => other !== id))) return false;
  announce(`Removed ${priorityRunTitle(id)} from the priority order`);
  return true;
}
// A slow interrupt must not hold the list open. Keep provisional moves out
// of localStorage so another client cannot import a refused cancellation.
const cancelling = new Map();
export function beginCancel(id) {
  const pending = { at: Date.now() };
  cancelling.set(id, pending);
  const open = decodeURIComponent(location.hash.slice(1).split('/')[0]) === id;
  if (open) location.hash = 'new';
  const allSettled = renderList();
  if (open && allSettled) setSidebarOpen(false);
  return () => {
    if (cancelling.get(id) === pending) cancelling.delete(id);
  };
}

let settledAt = {};
{
  let parsed = null;
  try { parsed = JSON.parse(localStorage.getItem(SETTLED_RUNS_KEY)); } catch (e) {}
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    Object.entries(parsed).forEach(([id, at]) => {
      if (id.trim() && Number.isFinite(at)) settledAt[id.trim()] = at;
    });
  }
}
// A review still open under a parent that finished on its own has no listed
// row to sit beneath, so it takes a top-level row of its own. A parent settled
// by hand takes its reviews to the shelf with it.
function strandedReviewIds(byId, list = runs, marks = settledAt) {
  return new Set(list.filter(run => {
    const parent = reviewParent(run, list, byId);
    return parent && !(parent.id in marks) && !(run.id in marks)
      && isSidebarDone(parent.meta || {}, parent.files || [])
      && !isSidebarDone(run.meta || {}, run.files || []);
  }).map(run => run.id));
}
function inheritedSettledReviewIds(stranded = strandedReviewIds(), byId = runListIndex(runs).byId,
                                   marks = settledAt, reviews = byId.values()) {
  const result = new Set();
  for (const run of reviews) {
    if (!isLocalReviewRun(run.meta) || stranded.has(run.id)) continue;
    let current = run;
    const seen = new Set([run.id]);
    while (isLocalReviewRun(current.meta)) {
      const parent = byId.get(current.meta.parentRunId);
      if (!parent || seen.has(parent.id)) break;
      if (parent.id in marks || isSidebarDone(parent.meta || {}, parent.files || [])) {
        result.add(run.id);
        break;
      }
      seen.add(parent.id);
      current = parent;
    }
  }
  return result;
}
// Per-run sidebar warnings: runId -> { message, kind: 'steps' | 'action', awaitingCount }.
// Open-step warnings stay until each step is ticked, skipped or closed, or the run is settled; transient action errors
// (settle save, Start, Prioritise) clear when switching runs or retrying.
const runWarnings = new Map();
let renderedRunIds = new Set();
let renderedSettleActions = new Map();
let renderedLinkedTargets = new Map();
let lastInheritedIds = new Set();
let warningActiveRunId = null;

export function runSettleAction(id) {
  if (!id) return null;
  if (renderedSettleActions.has(id)) return renderedSettleActions.get(id);
  if (id.startsWith('@') || lastInheritedIds.has(id)) return null;
  return isSettledByHand(id) ? 'unsettle' : 'settle';
}

// A linked computer's run as its row shows it.
export const linkedRunRow = id => renderedLinkedTargets.get(id);
// Opens the run on its own computer, which then does what `request` asks:
// `{ settle: 'settle' | 'undo' }`, or `{ action }` for any other menu item.
export function actOnLinkedRun(id, request) {
  const target = renderedLinkedTargets.get(id);
  if (target) {
    visitLinkedRun(target.owner, target.originalId, '#' + encodeURIComponent(target.originalId), request);
    return true;
  }
  const row = [...document.querySelectorAll('#list .run[data-owner]')].find(el => el.dataset.id === id);
  if (row) {
    visitLinkedRun(row.dataset.owner, row.dataset.original, '#' + encodeURIComponent(row.dataset.original), request);
    return true;
  }
  return false;
}
const stepsWarningText = count => `Tick, skip or close ${count} step${count === 1 ? '' : 's'} in Chat to settle.`;
const stepsCountFromReason = reason => {
  const match = typeof reason === 'string' && reason.match(/\b(\d+)\s+steps?\b/i);
  return match ? Number(match[1]) : 0;
};
function sidebarToastError(message) {
  if (typeof showToast === 'function') showToast(message);
  else announce(message);
  return false;
}
export function setRunWarning(id, message, { kind = 'action', awaitingCount = false } = {}) {
  if (!id) return sidebarToastError(message);
  runWarnings.set(id, { message, kind, awaitingCount });
  renderList();
  // A run hidden on a collapsed shelf or by a filter has no visible card, so
  // fall back to an error toast instead of leaving an unseen warning behind.
  // A swiped one brings its warning back with it.
  if (!listRenderPending && !renderedRunIds.has(id) && !swipedAway.has(id)) {
    runWarnings.delete(id);
    return sidebarToastError(message);
  }
  announce(message);
  return false;
}
export function clearRunWarning(id, { kind = null, render = false } = {}) {
  const current = runWarnings.get(id);
  if (!current || (kind && current.kind !== kind)) return false;
  runWarnings.delete(id);
  if (render) renderList();
  return true;
}
function clearTransientRunWarnings() {
  let cleared = false;
  for (const [id, entry] of [...runWarnings]) {
    if (entry.kind === 'action') {
      runWarnings.delete(id);
      cleared = true;
    }
  }
  return cleared;
}
function syncRunWarnings(activeId) {
  if (warningActiveRunId !== null && activeId !== warningActiveRunId) clearTransientRunWarnings();
  warningActiveRunId = activeId;
  if (!runWarnings.size) return;
  const { byId } = runListIndex(runs);
  for (const [id, entry] of [...runWarnings]) {
    const run = byId.get(id);
    if (!run) { runWarnings.delete(id); continue; }
    if (entry.kind === 'steps') {
      if (id in settledAt) { runWarnings.delete(id); continue; }
      const steps = openManualSteps(run.meta);
      if (steps > 0) {
        entry.awaitingCount = false;
        entry.message = stepsWarningText(steps);
      } else if (!entry.awaitingCount) {
        runWarnings.delete(id);
      }
    }
  }
}
let settledQueue = Promise.resolve();
let settledImported = false;
let lastSidebarSettledEtag = null;
function queueSettledRequest(task) {
  const result = settledQueue.then(task);
  settledQueue = result.catch(() => {});
  return result;
}
async function requestSettledState(data, expectedPlan) {
  const headers = !data && lastSidebarSettledEtag ? { 'If-None-Match': lastSidebarSettledEtag } : undefined;
  const response = await fetch('/api/sidebar-settled', {
    cache: 'no-store', signal: AbortSignal.timeout(data ? 15000 : 5000),
    ...(headers ? { headers } : {}),
    ...(data ? { method: 'POST', headers: {
      'Content-Type': 'application/json',
      ...(expectedPlan ? { 'X-Orc-Settle-Plan': expectedPlan } : {}),
    }, body: JSON.stringify(data) } : {}),
  });
  if (response.status === 304) return false;
  if (response.status === 412) throw new Error('The paired plan changed', { cause: 'plan-changed' });
  if (response.status === 409) {
    // The host refuses to settle a run whose steps for the user are not ticked.
    const refusal = new Error('Settle refused');
    refusal.reason = (await response.json().catch(() => ({}))).error;
    throw refusal;
  }
  if (!response.ok) throw new Error('Could not save settled runs');
  const etag = response.headers?.get?.('ETag') || null;
  if (etag) lastSidebarSettledEtag = etag;
  const state = await response.json();
  const next = Object.fromEntries(Object.entries(state).filter(([, at]) => Number.isFinite(at)));
  // Every poll lands here, and the stored copy names each settled run, so it
  // is written only when the answer differs from the one already held.
  if (JSON.stringify(next) === JSON.stringify(settledAt)) return false;
  settledAt = next;
  for (const id of cancelling.keys()) {
    if (id in next) cancelling.delete(id);
  }
  try { localStorage.setItem(SETTLED_RUNS_KEY, JSON.stringify(settledAt)); } catch (e) {}
  if (typeof document !== 'undefined' && typeof document.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    document.dispatchEvent(new CustomEvent('orc:settled-changed'));
  }
  return true;
}
async function importSettledRuns() {
  if (settledImported) return false;
  const changed = await requestSettledState({ import: settledAt });
  settledImported = true;
  return changed;
}
export function syncSettledRuns(expectedEtag = null) {
  return queueSettledRequest(async () => {
    if (!settledImported) return importSettledRuns();
    if (expectedEtag && expectedEtag === lastSidebarSettledEtag) return false;
    return requestSettledState();
  }).catch(() => false);
}
function saveSettledRun(id, settled, expectedPlan) {
  return queueSettledRequest(async () => {
    await importSettledRuns();
    await requestSettledState({ runId: id, settled }, expectedPlan);
    runWarnings.delete(id);
    return true;
  });
}
async function toggleSettledRun(id, settled = !(id in settledAt), expectedPlan) {
  clearRunWarning(id, { kind: 'action', render: true });
  return saveSettledRun(id, settled, expectedPlan).catch(error => {
    if (error.cause === 'plan-changed') return 'plan-changed';
    if (error.reason) {
      const steps = openManualSteps(runs.find(run => run.id === id)?.meta);
      const count = steps || stepsCountFromReason(error.reason);
      return showStepsLeft(id, count ? stepsWarningText(count) : error.reason, { awaitingCount: !steps });
    }
    return setRunWarning(id, 'Could not save settled runs to the host. Try again when connected.');
  });
}
// A run with steps left for the user stays listed, and its Chat is where they are
// ticked, skipped or closed. A run still building holds them back, so there a refused
// settle is what shows them.
function showStepsLeft(id, message, { awaitingCount = false } = {}) {
  openStepsDue(id);
  location.hash = `${encodeURIComponent(id)}/${CHAT_KEY}`;
  const shown = setRunWarning(id, message, { kind: 'steps', awaitingCount });
  const run = runs.find(entry => entry.id === id);
  if (run) updateChatRun(run);
  return shown;
}
export const stepsWarningShown = id => runWarnings.get(id)?.kind === 'steps';
// Settles made here, with the runs that settled with each, for ⌘Z.
const settleKey = id => `settle:${id}`;
const forgetSettleUndo = id => forgetUndo(settleKey(id));
// A settle the host made for an action here, such as a Superseded by link, undoes with ⌘Z too.
// Doing it again is a settle like any other, so it asks what a settle asks.
// `history` holds the runs that settled with it the last time.
export function rememberSettle(id, children = []) {
  const history = { children };
  rememberUndo({ key: settleKey(id), stands: () => id in settledAt, undo: () => undoSettle(id, history.children),
    canRedo: () => canSettle(id), redo: () => toggleSettle(id, { history }) });
}
function rememberUnsettle(id) {
  const history = { children: [] };
  rememberUndo({ key: settleKey(id), stands: () => canSettle(id), undo: () => toggleSettle(id, { history }),
    canRedo: () => id in settledAt, redo: () => undoSettle(id, history.children) });
}
const canSettle = id => !(id in settledAt) && runs.some(run => run.id === id && run.meta?.status !== 'cancelled');
export async function undoSettle(id, children) {
  const run = runs.find(r => r.id === id);
  if (!run) return 'gone';
  const { playUnsettle } = await import('./settle-scenes.js');
  const unsettled = await playUnsettle(async () => {
    if (!await toggleSettledRun(run.id, false)) return false;
    for (const also of children) {
      if (also.id in settledAt) await toggleSettledRun(also.id, false);
    }
    renderList();
    return true;
  }, () => { location.hash = encodeURIComponent(run.id); });
  if (!unsettled) return false;
  const title = (run.meta || {}).title || (run.meta || {}).sourceRef || run.id;
  announce(`Un-settled ${title}`);
  if (chatComposerReady()) focusChatComposer();
  else if (settledExpanded && $('settled-drawer')) $('title').focus();
  else [...document.querySelectorAll('#list .run-link')].find(link => link.dataset.id === run.id)?.focus();
  return true;
}
export const isSettledByHand = id => id in settledAt;
export const settledByHand = () => settledAt;

// The shortcut uses this computer's runs. The sidebar passes the visible runs
// and settlement marks from all the computers it shows.
const ASKING = ['blocked', 'ready'];
export function runsWaitingOnYou(all = runs, settled = settledAt, now = Date.now()) {
  return all.filter(({ id, meta }) => !(id in settled) && !isOrchestrationWorker(meta || {})
    && needsAttention(meta || {}, now) && ASKING.includes(runState(meta, [], now).key))
    .sort((a, b) => (a.mtime || 0) - (b.mtime || 0));
}

// The open run, for the one draw that follows settling it here: its row
// leaves for the shelf ahead of the page, so the settle scene has the gap to
// close.
let leavingRunId = null;
export function groupedPlanBuild(plan, byId = null, marks = settledAt) {
  const build = pairedBuildOf(plan, runs, byId);
  if (build && (plan.id in marks || !(build.id in marks))) return build;
  return null;
}
// Runs swiped off the list. Each stays off it while the host settles the run,
// and comes back when Orc has a question first or the host refuses.
const swipedAway = new Map();
// What undoes each slide, for the draw that takes its row off the list.
let slidOut = [];
function swipeAway(id) {
  const swiped = swipedAway.get(id) || { at: Date.now() };
  swipedAway.set(id, swiped);
  swiped.gone ||= (async () => {
    const row = listedRow(id);
    listSwipes++;
    if (row) slidOut.push(await slideRowAway(row));
    listSwipes--;
    drawGliding(id);
    // A row the list keeps after all comes back as it left.
    const kept = !listRenderPending && listedRow(id);
    if (kept) slideRowBack(kept);
  })();
  return swiped.gone;
}
async function swipeBack(id) {
  if (!swipedAway.has(id)) return;
  await swipedAway.get(id).gone;
  swipedAway.delete(id);
  const kept = listedRow(id);
  drawGliding(id);
  const row = listedRow(id);
  if (row && !kept) slideRowBack(row);
}
const sidebarRow = id => [...document.querySelectorAll('#list .run')].find(el => el.dataset.id === id) || null;
// The run's row in the list itself, not on the Settled shelf.
function listedRow(id) {
  const row = sidebarRow(id);
  return row?.closest('#settled-drawer') ? null : row;
}
// Draws the list with its rows gliding to their new places around run `id`.
let glidingAround = null;
function drawGliding(id) {
  (glidingAround ||= new Set()).add(id);
  return renderList();
}
// What this page already knows will hold a settle up: steps left, unfinished
// work or child runs to ask about. Only the host can tell the rest.
function settleHeldUp(id) {
  const run = runs.find(r => r.id === id);
  return !run || openManualSteps(run.meta) > 0 || presentRun(run).unfinished
    || settleScope(run, runs, settledAt).offered.length > 0;
}
// A search lists settled runs too, and a build keeps its row while its plan is
// the open page. Neither row has anywhere to go.
function staysListed(id) {
  const openId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  return Boolean(listedQuery) || pairedBuildOf(runs.find(run => run.id === openId), runs)?.id === id;
}
// One swiped run settles at a time, since each may have a question. The rows
// leave without waiting for each other.
let swipeQueue = Promise.resolve();
async function settleSwiped(id, row) {
  if (settleHeldUp(id) || staysListed(id)) await returnSettleSwipe(row);
  else swipeAway(id);
  swipeQueue = swipeQueue.then(() => toggleSettle(id, { swiped: true })).catch(() => swipeBack(id));
}
// A Your turn run whose branch never left where it started leaves no work
// behind, so it settles unasked. When Orc can't tell, it still asks.
async function branchUnchanged(id) {
  const response = await fetch(`/api/runs/${encodeURIComponent(id)}/branch-changes`).catch(() => null);
  const data = response?.ok ? await response.json().catch(() => null) : null;
  return data?.changes === false;
}
// Compare identities, not sidebar order. A refresh can finish while the host
// checks terminals, so never apply an answer to a different group.
function scopeKey(scope) {
  const key = r => [r.id, !!r.meta?.remote, presentRun(r).state.key];
  const members = group => group.map(key).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([key(scope.run), members(scope.workers), members(scope.offered)]);
}

async function inspectSettlement(id, previous = null) {
  const read = () => {
    const run = runs.find(r => r.id === id);
    return run && !(id in settledAt) ? settleScope(run, runs, settledAt) : null;
  };
  let scope = read();
  while (scope) {
    const key = scopeKey(scope);
    const { state, unfinished } = presentRun(scope.run);
    const [terminals, unchanged] = await Promise.all([
      checkTerminals(scope),
      !previous && unfinished && state.key === 'idle' ? branchUnchanged(id) : false,
    ]);
    scope = read();
    if (!scope || scopeKey(scope) !== key) continue;
    const plans = new Map();
    for (const [buildId, planId] of terminals.plans) {
      plans.set(buildId, runs.find(r => r.id === planId) || { id: planId, meta: {} });
    }
    // The plan is part of its run, so a different one is no news by itself.
    const changed = previous && (key !== previous.key
      || (terminals.unknown && !previous.terminals.unknown)
      || [...terminals.busy].some(rid => !previous.terminals.busy.has(rid)));
    const confirm = (unfinished && !unchanged) || scope.offered.length || terminals.unknown || terminals.busy.size;
    return { ...scope, key, plans, terminals, changed, confirm };
  }
  return null;
}

async function inspectSettlements(ids, previous = null) {
  const scopes = (await Promise.all(ids.map(id =>
    inspectSettlement(id, previous?.scopes.find(scope => scope.run.id === id))))).filter(Boolean);
  if (!scopes.length) return null;
  return { scopes, confirm: scopes.some(scope => scope.confirm),
    changed: previous && (scopes.length !== previous.scopes.length || scopes.some(scope => scope.changed)) };
}

// Asks once, however many runs are settling together. With `previous`, the
// choice the host turned down, it asks again only about what changed since.
let checkingSettlement = false;
async function chooseSettlement(ids, previous = null) {
  if (checkingSettlement) return null;
  checkingSettlement = true;
  try {
    const settlement = await inspectSettlements(ids, previous);
    if (!settlement) return null;
    if (previous ? !settlement.changed : !settlement.confirm) return { ...settlement, include: previous?.include };
    await Promise.all(ids.map(swipeBack));
    return await confirmSettle(settlement, shown => inspectSettlements(shown.scopes.map(scope => scope.run.id), shown), !!previous);
  } finally {
    checkingSettlement = false;
  }
}

// The plan the host must still find paired with `target`, or it refuses.
const expectedPlan = (scope, target) => !target.meta?.remote && (scope.plans.get(target.id)?.id || '-');
// The workers, and the children the user included, that follow a settled run.
async function settleChildren(scope, include, save = toggleSettledRun) {
  const children = [];
  for (const child of [...scope.workers, ...(include ? scope.offered : [])]) {
    const saved = await save(child.id, true, expectedPlan(scope, child));
    if (saved === 'plan-changed') {
      setRunWarning(child.id, 'This run changed while Orc was settling it. Settle it separately.');
      break;
    }
    if (!saved) break;
    forgetSettleUndo(child.id);
    children.push({ id: child.id });
    closeSettledSession(child);
  }
  return children;
}
const SETTLE_CHANGED = 'This run changed while Orc was settling it. Try again.';

// `history` is the step of ⌘Z or ⇧⌘Z this is, which records nothing new.
// With `swiped`, its row slides off the list to the left.
async function settleRun(id, settled = true, { stepsTicked = false, history = null, swiped = false } = {}) {
  if (settled) await flushManualSteps(id);
  const listed = runs.find(r => r.id === id);
  if (!listed) return false;
  const run = stepsTicked ? { ...listed, meta: { ...listed.meta, manualSteps: 0 } } : listed;
  const title = (run.meta || {}).title || (run.meta || {}).sourceRef || run.id;
  const openSteps = settled ? openManualSteps(run.meta) : 0;
  if (openSteps) {
    return showStepsLeft(run.id, stepsWarningText(openSteps));
  }
  let choice = settled ? await chooseSettlement([id]) : null;
  if (settled && !choice) return false;
  const save = () => toggleSettledRun(run.id, settled, settled && expectedPlan(choice.scopes[0], run));
  let result = await save();
  if (result === 'plan-changed') {
    choice = await chooseSettlement([id], choice);
    if (!choice) return false;
    result = await save();
  }
  if (result === 'plan-changed') return setRunWarning(id, SETTLE_CHANGED);
  if (!result) return false;
  const settledNow = run.id in settledAt;
  const children = settledNow && choice ? await settleChildren(choice.scopes[0], choice.include) : [];
  if (swiped && settledNow && !staysListed(run.id)) await swipeAway(run.id);
  if (history) history.children = children;
  else if (settledNow) rememberSettle(run.id, children);
  else rememberUnsettle(run.id);
  announce(!settledNow ? `Un-settled ${title}`
    : children.length ? `Settled ${title} and ${children.length} child run${children.length === 1 ? '' : 's'}` : `Settled ${title}`);
  if (settledNow) closeSettledSession(run);
  const plan = settledNow && choice?.scopes[0].plans.get(run.id);
  if (plan && isSettledByHand(plan.id)) closeSettledSession(plan);
  leavingRunId = settledNow ? run.id : null;
  const allSettled = swiped ? drawGliding(run.id) : renderList();
  leavingRunId = null;
  return { allSettled };
}

// Settles a group's runs in one go: one question, one ⌘Z. A run the host
// refuses stays listed and is named, without opening its Chat over the rest.
// `history` is the step of ⇧⌘Z this is, which records nothing new.
export async function settleGroup({ key, title, runs: members }, history = null) {
  const kept = [];
  const keep = (run, reason) => { kept.push({ title: sidebarRunTitle(run), reason }); return false; };
  await Promise.all(members.map(run => flushManualSteps(run.id)));
  const ready = members.filter(({ id }) => {
    const run = runs.find(r => r.id === id);
    const steps = openManualSteps(run?.meta);
    if (steps) keep(run, stepsWarningText(steps));
    return run && !steps;
  });
  const choice = ready.length ? await chooseSettlement(ready.map(run => run.id)) : { scopes: [] };
  if (!choice) return false;
  const save = async (id, settled, plan) => {
    const run = runs.find(r => r.id === id) || { id };
    try {
      await saveSettledRun(id, settled, plan);
      return true;
    } catch (error) {
      return keep(run, error.cause === 'plan-changed' ? SETTLE_CHANGED
        : error.reason || 'Could not save settled runs to the host.');
    }
  };
  const settled = [];
  const asked = [];
  for (const scope of choice.scopes) {
    const { run } = scope;
    const plan = scope.plans.get(run.id);
    if (!await save(run.id, true, expectedPlan(scope, run))) continue;
    forgetSettleUndo(run.id);
    asked.push(run.id);
    settled.push(run.id, ...(await settleChildren(scope, choice.include, save)).map(child => child.id));
    closeSettledSession(run);
    if (plan && isSettledByHand(plan.id)) closeSettledSession(plan);
  }
  if (settled.length) {
    if (history) Object.assign(history, { settled, asked });
    else rememberGroupSettle(key, title, { settled, asked });
    announce(`Settled ${settled.length} run${settled.length === 1 ? '' : 's'} in ${title}`);
  }
  const allSettled = renderList();
  if (settled.includes(decodeURIComponent(location.hash.slice(1).split('/')[0]))) {
    if (allSettled) setSidebarOpen(false);
    location.hash = 'new';
  } else if (settled.length) ($('settled-head') || searchControl()).focus();
  toastKept('settled', kept);
  return settled.length > 0;
}

// `settled` came back together; `asked` are the group's own runs, which redo
// asks about again with their child runs under them.
function rememberGroupSettle(key, title, history) {
  rememberUndo({ key: `settle:group:${key}`, stands: () => history.settled.some(id => id in settledAt), undo: async () => {
    for (const id of history.settled) {
      if (id in settledAt && runs.some(run => run.id === id) && !await toggleSettledRun(id, false)) return false;
    }
    renderList();
    announce(`Un-settled ${title}`);
    return true;
  }, canRedo: () => history.asked.some(canSettle),
  redo: () => settleGroup({ key, title, runs: runs.filter(run => history.asked.includes(run.id) && canSettle(run.id)) }, history) });
}

// Settles a run, or puts a settled one back, from its row's button or from
// elsewhere (the run menu, the command palette), then hands focus to where
// the row went: the shelf when settled, back into the list when not.
export async function toggleSettle(id, { unsettle = false, control = null, history = null, swiped = false } = {}) {
  const open = id === decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  const row = control?.closest('.run') || sidebarRow(id);
  const startHash = location.hash;
  const settled = unsettle ? settleRun(id, false) : settleWithScene(id, { open, row, history, swiped });
  if (!await settled) {
    // a refresh while the confirm was open replaced the row it hands focus back to
    const currentRow = sidebarRow(id);
    if (location.hash === startHash && (control || (row?.isConnected ? row : currentRow)?.querySelector('.run-options')?.offsetWidth)) {
      const trigger = control?.isConnected ? control : currentRow?.querySelector('.run-options') || currentRow?.querySelector('.run-link');
      (trigger?.offsetWidth ? trigger : currentRow?.querySelector('.run-options') || currentRow?.querySelector('.run-link') || $('settled-head') || searchControl())?.focus();
    }
    return false;
  }
  // After a swipe, focus moves only if it went with the row, never out of a draft.
  if (location.hash !== startHash || (swiped && document.activeElement !== document.body)) return true;
  const movedRow = sidebarRow(id);
  const moved = movedRow?.querySelector('.run-options') || movedRow?.querySelector('.run-link');
  (moved || $('settled-head') || searchControl()).focus();
  return true;
}

// The open run's page leaves with its row. Any other run's row leaves alone.
export async function settleWithScene(id, { open = true, row = null, stepsTicked = false, history = null, swiped = false } = {}) {
  const startHash = location.hash;
  const viewingRun = runs.some(run => run.id === decodeURIComponent(startHash.slice(1).split('/')[0]));
  let allSettled = false;
  const settle = async () => {
    const result = await settleRun(id, true, { stepsTicked, history, swiped });
    if (result) swipedAway.delete(id);
    else await swipeBack(id);
    allSettled = result?.allSettled;
    return Boolean(result);
  };
  const arrive = () => {
    if (location.hash !== startHash) return;
    if (allSettled) setSidebarOpen(false);
    location.hash = 'new';
  };
  // The narrow-screen sidebar covers the page, so a swipe there plays no scene.
  const plays = !swiped || (open && !document.body.classList.contains('sidebar-open'));
  const { playSettle, playSettleRow } = plays ? await import('./settle-scenes.js') : {};
  if (open && plays) return playSettle(settle, arrive, { rowGone: swiped });
  const saved = await (plays ? playSettleRow(settle, row) : settle());
  if (saved && (open || (allSettled && viewingRun))) arrive();
  return saved;
}
// session_action's answers when the session already ended, as for a merged or yeeted run.
const ALREADY_CLOSED_ERRORS = new Set(['run has no live session recorded', 'run has no headless turn to stop']);
async function closeSettledSession(run) {
  const meta = run.meta || {};
  // Cached presence can be missing or describe an exited agent with a live terminal.
  if (meta.remote || meta.sessionBackend !== 'headless') return false;
  let res = null;
  try {
    res = await fetch(`/runs/${encodeURIComponent(run.id)}/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'close' }),
    });
  } catch (e) {}
  if (res?.ok) {
    if (await waitForPaneClosed(run.id)) return true;
    return sidebarToastError('Settled, but could not confirm that the agent stopped');
  }
  const body = res ? await res.json().catch(() => ({})) : {};
  if (res?.status === 409 && ALREADY_CLOSED_ERRORS.has(body.error)) return true;
  return sidebarToastError(`Settled, but could not stop the agent: ${body.error || 'orc-ui did not answer'}`);
}
// One filter is always picked while the Active view exists: the menu has no
// unfiltered choice, so a first launch, a stored id from the old All runs, and
// a view that no longer exists all land on Active.
const fallbackViewId = () => (filterViews.some(v => v.id === FILTER_VIEW_SEEDS[0].id) ? FILTER_VIEW_SEEDS[0].id : null);
let activeViewId = null;
try { activeViewId = localStorage.getItem('orcActiveViewId') || null; } catch (e) {}
if (!filterViews.some(v => v.id === activeViewId)) {
  activeViewId = fallbackViewId();
  try {
    if (activeViewId) localStorage.setItem('orcActiveViewId', activeViewId);
    else localStorage.removeItem('orcActiveViewId');
  } catch (e) {}
}
const CUSTOM_VIEW_ID = '__custom__';
const CUSTOM_FILTER_GROUPS_KEY = 'orcCustomFilterGroups';
const CUSTOM_FILTER_ACTIVE_KEY = 'orcCustomFilterActive';
let customFilterGroups = null;
{
  let rawGroups = null;
  let customWasActive = false;
  try {
    rawGroups = sessionStorage.getItem(CUSTOM_FILTER_GROUPS_KEY);
    customWasActive = sessionStorage.getItem(CUSTOM_FILTER_ACTIVE_KEY) === '1';
  } catch (e) {}
  if (rawGroups !== null) {
    let parsed = [];
    try { parsed = JSON.parse(rawGroups); } catch (e) {}
    const restored = (Array.isArray(parsed) ? parsed : []).map(validConds).filter(g => g.length);
    if (restored.length) {
      customFilterGroups = restored;
      try { sessionStorage.setItem(CUSTOM_FILTER_GROUPS_KEY, JSON.stringify(restored)); } catch (e) {}
      if (customWasActive) activeViewId = CUSTOM_VIEW_ID;
    } else {
      try {
        sessionStorage.removeItem(CUSTOM_FILTER_GROUPS_KEY);
        sessionStorage.removeItem(CUSTOM_FILTER_ACTIVE_KEY);
      } catch (e) {}
    }
  } else if (customWasActive) {
    try { sessionStorage.removeItem(CUSTOM_FILTER_ACTIVE_KEY); } catch (e) {}
  }
}
function saveActiveViewId() {
  try {
    if (activeViewId && activeViewId !== CUSTOM_VIEW_ID) localStorage.setItem('orcActiveViewId', activeViewId);
    else localStorage.removeItem('orcActiveViewId');
  } catch (e) {}
  try {
    if (activeViewId === CUSTOM_VIEW_ID && customFilterGroups) {
      sessionStorage.setItem(CUSTOM_FILTER_GROUPS_KEY, JSON.stringify(customFilterGroups));
      sessionStorage.setItem(CUSTOM_FILTER_ACTIVE_KEY, '1');
    } else {
      sessionStorage.removeItem(CUSTOM_FILTER_ACTIVE_KEY);
    }
  } catch (e) {}
}
try { localStorage.removeItem('orcDateFilter'); } catch (e) {}
// Only a named filter joins the saved views. Otherwise it belongs to this tab.
function activateCustomFilter(groups, name = '') {
  if (name) {
    activeViewId = `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    filterViews.push({ id: activeViewId, name, groups });
    saveFilterViews();
  } else {
    customFilterGroups = groups;
    activeViewId = CUSTOM_VIEW_ID;
  }
  saveActiveViewId();
}
function customFilterStartingGroups() {
  const active = filterViews.find(v => v.id === activeViewId) || null;
  const groups = activeViewId === CUSTOM_VIEW_ID ? customFilterGroups : active && active.groups;
  return (groups && groups.length ? groups : [[defaultCond()]])
    .map(group => group.map(cond => ({ ...cond, value: Array.isArray(cond.value) ? [...cond.value] : cond.value })));
}
// pure predicate: does meta satisfy the view's groups? per-key semantics match
// the old inline chip/tag filters exactly; op:'not' negates the same equality.
// conds AND within a group (every), groups OR across the view (some) — an
// unknown key is ignored (neutral true) so it never breaks its group's AND.
export function matchesConds(meta, groups, runId = '', files = []) {
  if (!groups || !groups.length) return true;
  const test = c => {
    const matchesValue = value => {
      if (c.key === 'session-status') return sessionStatus(meta) === value;
      if (c.key === 'conversation') return isOpenConversation(meta, files) === (value === 'open');
      if (c.key === 'settled') return (runId in settledAt && !meta.planProgress?.addedWork) === (value === 'true');
      if (c.key === 'done') return isSidebarDone(meta, files) === (value === 'true');
      if (c.key === 'attention') return needsAttention(meta) === (value === 'true');
      if (c.key === 'outcome') return isQuestionRun(meta, files) === (value === 'answered');
      if (c.key === 'status') return (meta.status || '').toLowerCase() === value;
      if (c.key === 'phase') return canonicalPhase(
        (meta.phase || '').toLowerCase(), meta.lifecycleVersion) === value;
      if (c.key === 'repo') {
        const path = runProjectPath(meta);
        if (value === '') return !path;
        const normalizedPath = normPath(path).toLowerCase();
        const normalizedValue = normPath(value).toLowerCase();
        return normalizedValue === '~' || normalizedValue.startsWith('~/')
          ? normalizedPath === normalizedValue
          : normalizedPath.includes(normalizedValue);
      }
      if (c.key === 'queue') return isMergeQueued(meta) === (value === 'true');
      if (c.key === 'forks') {
      const hasForks = (Array.isArray(meta.relationshipChildren) && meta.relationshipChildren.some(row => !row?.planHandoff))
        || (Array.isArray(meta.forks) && meta.forks.length > 0)
        || Boolean(runId && runs.some(r => (r.meta || {}).parentRunId === runId));
        return hasForks === (value === 'true');
      }
      if (c.key === 'model') return runHarness(meta) === value;
      if (c.key === 'feature') return (meta.feature || '') === value;
      return true;   // unknown key: neutral, ignored
    };
    if (c.op === 'any') return Array.isArray(c.value) && c.value.some(matchesValue);
    const result = matchesValue(c.value);
    return c.op === 'not' ? !result : result;
  };
  return groups.some(group => group.every(test));
}

// A run's project: strict question runs receive projectContext from the
// server's external relationship authority. It stays display-only and never
// occupies repository fields that code actions consume.
export function runProjectPath(value) {
  const meta = value && value.meta && typeof value.meta === 'object' ? value.meta : value || {};
  return typeof meta.projectContext === 'string' && meta.projectContext.trim()
    ? meta.projectContext.trim()
    : String(meta.mainRepoPath || meta.repoPath || '').trim();
}
// Normalize the path as the key. The owning computer supplies the label. The
// sidebar and command palette share both identity and ordering.
export function runProject(r) {
  const path = runProjectPath(r);
  if (!path) return { key: 'other', label: 'Other projects' };
  const label = (r.meta || r).projectDisplayName || path.split('/').filter(Boolean).pop() || 'Other projects';
  return { key: normPath(path).toLowerCase(), label };
}
// ---- run row marks: project icon, harness, age ----
// A project shows its favicon once /api/project-icon has served one. Until
// then, and while it has none, a two-letter monogram stands in, so a row never
// waits on an image. A favicon is asked about once, and again after Orc comes
// back from a restart, when the first answer may have been the restart's.
const projectIconState = new Map();   // project path -> 'loading' | 'ok' | 'none'
const projectIconLabels = new Map();  // project path -> the name its monogram spells
const projectIconImages = new Map();  // project path -> its favicon, held so a redrawn list never asks again
export const projectIconUrl = path => `/api/project-icon?project=${encodeURIComponent(path)}`;
// T3 Code's monogram palette: Tailwind 600 by day, 400 by night.
const MONOGRAM_COLORS = [
  ['#4b5563', '#9ca3af'], ['#dc2626', '#f87171'], ['#ea580c', '#fb923c'], ['#d97706', '#fbbf24'],
  ['#ca8a04', '#facc15'], ['#65a30d', '#a3e635'], ['#16a34a', '#4ade80'], ['#059669', '#34d399'],
  ['#0d9488', '#2dd4bf'], ['#0891b2', '#22d3ee'], ['#0284c7', '#38bdf8'], ['#2563eb', '#60a5fa'],
  ['#4f46e5', '#818cf8'], ['#7c3aed', '#a78bfa'], ['#9333ea', '#c084fc'], ['#c026d3', '#e879f9'],
  ['#db2777', '#f472b6'], ['#e11d48', '#fb7185'],
];
// First letter, then a digit from the first word, else the last word's first
// letter, else the word's last letter: orc → OC, my-app → MA, web3 → W3.
export function projectMonogram(name) {
  const words = String(name || '').normalize('NFKC').trim().match(/[\p{L}\p{N}]+/gu) || [];
  if (!words.length) return 'PR';
  const glyphs = [...words[0]];
  const second = glyphs.slice(1).find(glyph => /\p{N}/u.test(glyph))
    || (words.length > 1 ? [...words[words.length - 1]][0] : glyphs[glyphs.length - 1]);
  return [...`${glyphs[0]}${second}`.toUpperCase()].slice(0, 2).join('');
}
export function projectMonogramColor(name) {
  const seed = String(name || '').normalize('NFKC').trim().toLowerCase() || 'project';
  let index = 0;
  for (const glyph of seed) index = (index * 31 + glyph.codePointAt(0)) % MONOGRAM_COLORS.length;
  return MONOGRAM_COLORS[index];
}
function loadProjectIcon(path, label) {
  if (typeof Image === 'undefined') return;
  projectIconState.set(path, 'loading');
  const probe = new Image();
  probe.onload = () => {
    projectIconState.set(path, 'ok');
    projectIconImages.set(path, probe);
    // The command palette's rows are in its list's shadow root.
    for (const root of [document, document.getElementById('cmdk-combobox')?.shadowRoot]) {
      root?.querySelectorAll('.project-icon[data-project]').forEach(el => {
        if (el.dataset.project === path) el.outerHTML = projectIconHtml(path, label);
      });
    }
  };
  probe.onerror = () => projectIconState.set(path, 'none');
  probe.src = projectIconUrl(path);
}
// A long list draws its icons with `ask` off and passes itself here, so only
// the rows on screen ask. Dozens at once would hold up whatever the page
// loads next, such as a project's preview.
let iconsOnScreen;
export function askIconsOnScreen(list) {
  iconsOnScreen ||= new IntersectionObserver(entries => {
    for (const { isIntersecting, target } of entries) {
      const path = target.dataset.project;
      if (isIntersecting && !projectIconState.has(path)) loadProjectIcon(path, projectIconLabels.get(path));
    }
  });
  iconsOnScreen.disconnect();
  for (const icon of list.querySelectorAll('.project-monogram[data-project]')) {
    if (!projectIconState.has(icon.dataset.project)) iconsOnScreen.observe(icon);
  }
}
// A favicon that loaded once can still fail in a new <img>, as while Orc
// restarts. Its monogram stands in rather than an empty box. `error` does not
// bubble, so this listens in the capture phase.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('error', event => {
    const img = event.target;
    if (!img?.matches?.('img.project-icon[data-project]')) return;
    const path = img.dataset.project;
    if (projectIconState.get(path) === 'ok') projectIconState.set(path, 'none');
    img.outerHTML = projectMonogramHtml(projectIconLabels.get(path) || '', path);
  }, true);
  document.addEventListener('orc-viewer-reconnected', () => {
    for (const [path, state] of projectIconState) {
      if (state === 'none') loadProjectIcon(path, projectIconLabels.get(path) || '');
    }
  });
}
// A review run reads as a review at a glance, whatever project it checks.
const REVIEW_ICON = '<span class="project-icon review-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.6-4.6"/><path d="m7.8 11 2.2 2.2 4.2-4.4"/></svg></span>';
// Someone else's PR: the arrow points in, at work that came from outside.
const EXTERNAL_REVIEW_ICON = '<span class="project-icon review-icon external-review-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M22 6l-5 5"/><path d="M17 7v4h4"/></svg></span>';
function sidebarPluginIcon(plugin, size) {
  return plugin?.icon && plugin.base
    ? `<img width="${size}" height="${size}" alt="" src="${esc(plugin.base + plugin.icon)}">`
    : '';
}
// A design run is told from a plan run at a glance: a pen and the word Design,
// or the package's start choice, kept when Start builds in this same run.
function designTagHtml(meta) {
  const choice = (isPlanningRun(meta) || meta.planBuildAt) && typeof meta.startChoice?.name === 'string' ? meta.startChoice.name : '';
  if (!choice && !isDesignRun(meta)) return '';
  const plugin = choice && globalThis.ORC_APP_PLUGINS?.plugins?.find(p => p.id === meta.startChoice.plugin
    && (p.contributes?.startChoice || p.retiredStartChoice) && p.enabled && p.state === 'enabled' && !p.error);
  const icon = sidebarPluginIcon(plugin, 14)
    || '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const title = choice ? `Started with ${choice}.` : 'A design run: Orc designs it with you before anything is built.';
  return `<span class="design-run-tag" title="${esc(title)}">${icon}${esc(choice || 'Design')}</span>`;
}
const EXTERNAL_REVIEW_TAG = '<span class="external-review-tag" title="A review of someone else\'s pull request. Its findings go to the author.">External</span>';
export function projectIconHtml(path, label, { ask = true } = {}) {
  if (!path) return '<span class="project-icon project-folder" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg></span>';
  projectIconLabels.set(path, label);
  const state = projectIconState.get(path);
  if (state === 'ok') return `<img class="project-icon" data-project="${esc(path)}" src="${esc(projectIconUrl(path))}" alt="">`;
  if (state === undefined && ask) loadProjectIcon(path, label);
  return projectMonogramHtml(label, path);
}
// Rewriting a list's HTML makes every favicon a new <img>, which can sit blank
// until the server answers its no-cache revalidation. Moving the painted ones
// under `scope` into the new markup keeps a refresh from blinking them.
export function keepProjectIcons(scope, write) {
  const iconSelector = `${scope} img.project-icon[data-project]`;
  const iconsByPath = new Map();
  for (const img of document.querySelectorAll(iconSelector)) {
    if (!img.complete || !img.naturalWidth) continue;
    if (!iconsByPath.has(img.dataset.project)) iconsByPath.set(img.dataset.project, []);
    iconsByPath.get(img.dataset.project).push(img);
  }
  write();
  for (const img of document.querySelectorAll(iconSelector)) {
    const kept = iconsByPath.get(img.dataset.project)?.shift();
    if (kept) img.replaceWith(kept);
  }
}
// Without a path there is no favicon to wait for, so the monogram is final.
export function projectMonogramHtml(label, path = '') {
  const [day, night] = projectMonogramColor(label);
  return `<span class="project-icon project-monogram"${path ? ` data-project="${esc(path)}"` : ''} style="color: light-dark(${day}, ${night})" aria-hidden="true">${esc(projectMonogram(label))}</span>`;
}
// The coding agent behind a run. An old run without `harness` is read from
// whichever session id it recorded.
export function runHarness(meta) {
  const inferred = String(meta.harness || (meta.cursorSessionId ? ''
    : meta.codexThreadId ? 'codex' : meta.sessionId ? 'claude' : '')).toLowerCase();
  return harnessMark(inferred) ? inferred : '';
}
// One login needs no name, so the account replaces the harness name only when
// there is a second to tell it from. A run older than accounts ran on the first.
export function harnessMarkLabel(meta) {
  const agent = runHarness(meta);
  const config = cachedConfigData();
  const mapped = config?.agentAccounts?.[agent];
  const accounts = Array.isArray(mapped) ? mapped : (agent === 'claude' && Array.isArray(config?.claudeAccounts) ? config.claudeAccounts : []);
  const recorded = meta.agentAccount || meta.claudeAccount;
  const account = accounts.length > 1 ? recorded || accounts[0] : '';
  const effort = effortLabel(meta.launchEffort);
  const names = config?.agentAccountNames?.[agent] || (agent === 'claude' ? config?.claudeAccountNames : null) || {};
  const accountText = account ? names[account] || (account.startsWith('.') ? `~/${account}` : account) : '';
  return [accountText || harnessMark(agent)?.[0],
    effort && `${effort} effort`].filter(Boolean).join(' · ');
}
export function harnessMarkHtml(meta) {
  const mark = harnessMark(runHarness(meta));
  if (!mark) return '';
  const label = esc(harnessMarkLabel(meta));
  return `<span class="harness-mark" role="img" aria-label="${label}" title="${label}">${mark[1]}</span>`;
}
export const EVALS_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16M8 20h8M4 6.5h16M7 6.5 4 14m3-7.5 3 7.5m7-7.5-3 7.5m3-7.5 3 7.5"/><path d="M4 14h6a3 3 0 0 1-6 0Zm10 0h6a3 3 0 0 1-6 0Z"/></svg>';
// An evals parent reads as a comparison, not another change run.
export function evalsTagHtml(meta) {
  if (meta.route !== 'evals') return '';
  const count = (meta.evals?.candidates || []).length;
  const label = `Evals comparing ${count} candidate${count === 1 ? '' : 's'}`;
  return `<span class="evals-tag" role="img" aria-label="${label}" title="${label}">${EVALS_ICON}evals</span>`;
}
// Sibling candidates share the prompt as their title; the candidate tells
// them apart.
// An Evals candidate's model and effort, such as "Opus 5.5 · Medium". Its row
// under the parent leads with this, since the project and title repeat the parent's.
export function evalsCandidateLabel(runId, parentMeta) {
  if (parentMeta?.route !== 'evals') return '';
  const child = (parentMeta.evals?.children || []).find(entry => entry.childRunId === runId);
  return typeof child?.label === 'string' ? child.label.trim() : '';
}
// "now", "5m", "2h", "3d", "2w", "4mo", "1y": the age column of a run row.
export function compactAge(date, now = new Date()) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  if (days < 35) return `${Math.floor(days / 7)}w`;
  if (days < 365) return `${Math.floor(days / 30)}mo`;
  return `${Math.floor(days / 365)}y`;
}
// Last activity, the same reading as the run header's: a live session that
// is mid-turn is active now, whatever the run directory's mtime says.
export function runActivity(r, now) {
  if (sessionStatus(r.meta || {}) === 'running') return now;
  return Math.max(r.mtime * 1000, planStartingSince(r.meta || {}) || 0);
}
function runAgeDate(r, now) {
  const since = Date.parse(r.meta?.taskWait?.since);
  if (Number.isFinite(since)) return new Date(since);
  const running = sessionStatus(r.meta || {}) === 'running';
  const raw = running ? now : runActivity(r, now);
  // Floor running timestamps to the minute so `datetime` and `title` stay
  // identical across every 3-second poll within the same minute.
  const ms = running ? Math.floor(raw / 60000) * 60000 : raw;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? null : date;
}
// What a list of runs says under a title: how the run stands and how long ago
// it moved, since its folder name says neither. An Evals candidate leads with
// its model, as its title repeats its parent's.
export function runSummary(run, { project = false, now = Date.now() } = {}) {
  const parentId = run.meta?.parentRunId;
  const candidate = parentId ? evalsCandidateLabel(run.id, runs.find(r => r.id === parentId)?.meta) : '';
  const date = runAgeDate(run, now);
  return [candidate, stateText(presentRun(run, { now }).state), date && compactAge(date, new Date(now)), project && runProject(run).label]
    .filter(Boolean).join(' · ');
}
export function runAgeHtml(r, now) {
  const date = runAgeDate(r, now);
  if (!date) return '';
  return `<time class="run-age" datetime="${date.toISOString()}" title="${r.meta?.taskWait ? 'Waiting since' : 'Last activity'} ${absoluteStamp(date)}">${compactAge(date, new Date(now))}</time>`;
}
function nextCompactAgeChangeAt(dateMs, now) {
  const minutes = Math.floor((now - dateMs) / 60000);
  if (minutes < 60) return dateMs + (Math.max(0, minutes) + 1) * 60000;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return dateMs + (hours + 1) * 3600000;
  const days = Math.floor(hours / 24);
  if (days < 7) return dateMs + (days + 1) * 86400000;
  if (days < 35) return dateMs + (Math.floor(days / 7) + 1) * 7 * 86400000;
  if (days < 365) return dateMs + (Math.floor(days / 30) + 1) * 30 * 86400000;
  return dateMs + (Math.floor(days / 365) + 1) * 365 * 86400000;
}
function nextRowExpiryAt(r, now) {
  const meta = r.meta || {};
  let next = Infinity;
  const ageDate = runAgeDate(r, now);
  if (ageDate) {
    next = Math.min(next, nextCompactAgeChangeAt(ageDate.getTime(), now));
    if (sessionStatus(meta) === 'running') {
      next = Math.min(next, (Math.floor(now / 60000) + 1) * 60000);
    }
  }
  const starting = planStartingSince(meta, now);
  if (starting !== null) next = Math.min(next, starting + 5 * 60 * 1000);
  if (meta.forkingSince) {
    const forkingEnd = (meta.forkingSince + 900) * 1000;
    if (forkingEnd > now) next = Math.min(next, forkingEnd);
  }
  const wrapUntil = mergeWrappingUpUntil(meta);
  if (wrapUntil !== null && wrapUntil > now) next = Math.min(next, wrapUntil);
  return next;
}
// Saved project order (Settings) as lowercase keys; unknown projects sort after.
export function projectOrderKeys() {
  return (typeof sidebarProjectOrder === 'undefined' ? [] : sidebarProjectOrder).map(p => String(p).toLowerCase());
}
// Query tolerance: 0 = substring hit, or every word of the query found in
// any order ("search sidebar" for "Sidebar search"), 1 = loose hit, -1 = miss.
// A loose hit is what lets a half-remembered or mistyped word ("cmk plt") still
// land on the run; word hits stay ranked above it. Each typed word has to sit
// in one word of the run's name, so letters scattered over a title or a folder
// path never match. (The Settings matcher's typo tolerance costs 200ms a key
// over 5,000 runs.)
// ponytail: subsequence over a handful of short words — no scoring library.
function subsequenceOf(needle, hay) {
  let i = 0;
  for (let j = 0; j < hay.length && i < needle.length; j++) if (hay[j] === needle[i]) i++;
  return i === needle.length;
}
// Inside the word, or its letters in order from the same first letter, in a word
// no more than about twice as long.
function looseHit(typed, word) {
  return word.includes(typed) || (typed.length >= 3 && word[0] === typed[0]
    && word.length <= typed.length * 2 + 1 && subsequenceOf(typed, word));
}
// A run's searchable text, lowercased once rather than on every key. A rename
// or a phase change edits meta in place, so the cache holds the values it
// lowercased and redoes them when one differs. The first NAME_FIELDS are its
// name, whose words are what a loose hit looks in: the last of them is the
// title it had as an answered question, before it went on as a build.
const NAME_FIELDS = 4;
const searchFieldCache = new WeakMap();
function searchFields(r) {
  const meta = r.meta || {};
  const source = [r.originalId || r.id, meta.title, meta.sourceRef, meta.answerTitle, meta.phase, meta.branch, runProjectPath(r), meta.projectDisplayName,
    r.thread ? r.thread.place : typeof laptops === 'undefined' ? '' : laptops.find(item => r.owner ? item.id === r.owner : item.current)?.name];
  const cached = r.meta && searchFieldCache.get(r.meta);
  if (cached && cached.source.every((value, index) => value === source[index])) return cached;
  const fields = source.map(v => (v ? String(v).toLowerCase() : ''));
  const entry = { source, fields };
  if (r.meta) searchFieldCache.set(r.meta, entry);
  return entry;
}
// Both search surfaces score one query against the whole list. Keep just
// that query's words and parsed pull request while the list is visited.
let lastSearch;
function prepareSearch(q) {
  if (lastSearch?.q !== q) {
    lastSearch = {
      q, words: q.split(/\s+/).filter(Boolean),
      pr: q.includes('#') || q.startsWith('https://') ? prQuery(q) : null,
    };
  }
  return lastSearch;
}
function includesQuery(fields, { q, words }) {
  return fields.some(value => value.includes(q))
    || (words.length > 1 && words.every(word => fields.some(value => value.includes(word))));
}
// Lower is better. The run's name beats a hit in its other fields and
// either beats a loose match. A context-only ancestor has no score.
function searchTier(r, q) {
  const query = prepareSearch(q);
  const entry = searchFields(r);
  if (query.pr) {
    if (!matchingPrUrl(resolvePrUrls(r.meta).urls, query.pr)) return Infinity;
    return includesQuery(entry.fields.slice(0, NAME_FIELDS), query) ? 0 : 1;
  }
  if (entry.query === query) return entry.tier;
  entry.query = query;
  const name = entry.fields.slice(0, NAME_FIELDS);
  if (includesQuery(name, query)) entry.tier = 0;
  else if (includesQuery(entry.fields, query)) entry.tier = 1;
  else {
    entry.words ??= name.flatMap(v => v.split(/[^\p{L}\p{N}]+/u)).filter(Boolean);
    entry.tier = query.words.length && query.words.every(t => entry.words.some(w => looseHit(t, w))) ? 2 : Infinity;
  }
  return entry.tier;
}
export function queryRank(r, q) {
  const tier = searchTier(r, q);
  return tier === Infinity ? -1 : tier === 2 ? 1 : 0;
}
// Says why a run is listed under a title the search does not hold: the
// title it had as an answer, unless the rest of the run explains the match.
export function earlierTitleText(r, q) {
  const earlier = r.meta?.answerTitle;
  if (!q || !earlier || earlier === r.meta.title) return '';
  const query = prepareSearch(q);
  const { fields } = searchFields(r);
  const others = fields.filter((_, index) => index !== NAME_FIELDS - 1);
  return query.pr || !Number.isFinite(searchTier(r, q)) || includesQuery(others, query)
    ? '' : `first called “${earlier}”`;
}
function matchesQuery(r, q) {
  return queryRank(r, q) >= 0;
}
// ---- settled shelf ----
// It shares the state tag's class, so a theme's lettering for row tags reaches it.
const SETTLED_TAG = '<span class="state-tag settled-tag" data-part="settled-tag"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>Settled</span>';
const SETTLED_EXPANDED_KEY = 'orcSidebarSettledExpanded';
const SETTLED_FIRST_PAGE = 10;
const SETTLED_PAGE = 25;
let settledExpanded = false;
try { settledExpanded = localStorage.getItem(SETTLED_EXPANDED_KEY) === '1'; } catch (e) {}
let settledLimit = SETTLED_FIRST_PAGE;
// The open shelf is a drawer over the live runs. Every sidebar refresh draws
// it again, so a slide still under way restarts at its elapsed point, and a
// closing drawer stays drawn until its slide ends.
const DRAWER_MS = { open: 340, close: 240 };
let drawerMotion = null;
let drawerMotionTimer;
function drawerMotionNow() {
  if (!drawerMotion) return null;
  const elapsed = Date.now() - drawerMotion.at;
  return elapsed < DRAWER_MS[drawerMotion.dir] ? { dir: drawerMotion.dir, elapsed } : null;
}
function setSettledExpanded(open) {
  cancelPendingScrollRestore();
  settledExpanded = open;
  if (open) settledLimit = SETTLED_FIRST_PAGE;
  if (!computerList) {
    try { localStorage.setItem(SETTLED_EXPANDED_KEY, open ? '1' : '0'); } catch (e) {}
  }
  clearTimeout(drawerMotionTimer);
  const still = reducedMotion();
  drawerMotion = still ? null : { dir: open ? 'open' : 'close', at: Date.now() };
  if (drawerMotion) drawerMotionTimer = setTimeout(() => { drawerMotion = null; renderList(); }, DRAWER_MS[drawerMotion.dir]);
  renderList();
}
// Orchestrating runs whose fork toggle is open. Workers a run chose for itself
// are rarely worth a look, so their rows start hidden on every page load.
const expandedForkRuns = new Set();
// A search can match every run, so it draws its best rows a page at a time.
const SEARCH_PAGE = 50;
let searchLimit = SEARCH_PAGE;
let listedQuery = '';
let listedRawQuery = '';
let insideLimit = 0;
let searchDrawn = 0;
let searchMatched = 0;
let searchFilterPickerOpen = false;
let searchFilterState = null;
let searchFilterActiveIndex = 0;
let searchFilterDismissed = null;
let pendingSearchFilter = null;
let searchFilterAnnounceTimer;
// A first edit or paste needs only one frame. During a burst, wait a
// little longer than the last gap so each key needn't search every computer.
let lastSearchEdit;
function searchPause(event) {
  const now = performance.now();
  const gap = now - lastSearchEdit;
  lastSearchEdit = now;
  if (event?.isComposing) return 150;
  if (!(gap < 220) || event?.data?.length > 1) return 16;
  return Math.min(150, Math.max(60, gap + 32));
}
let searchRenderTimer;
function cancelSearchPause() {
  if (searchRenderTimer === undefined) return;
  clearTimeout(searchRenderTimer);
  searchRenderTimer = undefined;
}
function searchShownText() {
  return searchDrawn < searchMatched ? `First ${searchDrawn} of ${searchMatched} matching runs shown`
    : `${$('count').textContent} runs shown`;
}
// A search spans every run, so it leaves nothing to settle.
export function settledRuns(shownIds, q, now, byId, inheritedIds, list = runs, marks = settledAt) {
  if (q) return [];
  byId ??= runListIndex(list).byId;
  inheritedIds ??= inheritedSettledReviewIds(undefined, byId);
  const filtered = list.filter(r => !reviewParent(r, list, byId) && !shownIds.has(r.id)
    && (r.id in marks || inheritedIds.has(r.id) || isSidebarDone(r.meta || {}, r.files || [])));
  const settledTimes = new Map();
  const startedTimes = new Map();
  for (const r of filtered) {
    settledTimes.set(r.id, marks[r.id] ?? (runActivity(r, now) || 0));
    startedTimes.set(r.id, runStarted(r, list, byId));
  }
  return filtered.sort((a, b) => (settledTimes.get(b.id) - settledTimes.get(a.id))
    || (startedTimes.get(b.id) - startedTimes.get(a.id)));
}
// `count` also takes in the settled rows the list holds for the open run.
function settledShelfHtml(settled, trees, renderRun, count) {
  if (!count) return '';
  const motion = drawerMotionNow();
  const drawn = settledExpanded || motion?.dir === 'close';
  const page = [];
  if (drawn) {
    for (const tree of trees()) {
      if (page.length >= settledLimit) break;
      page.push(...tree);
    }
  }
  const more = settled.length - page.length;
  const heading = `<h2 id="settled-shelf" class="settled-heading" data-part="settled-shelf"><button id="settled-head" type="button" data-key="settled-toggle" aria-expanded="${settledExpanded}" aria-controls="settled-body"><span class="chevron" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></span>Settled <span class="settled-count">(${count})</span></button></h2>`;
  if (!drawn) return `${heading}<div id="settled-body" role="group" aria-labelledby="settled-head" hidden></div>`;
  const moving = motion ? ` ${motion.dir === 'open' ? 'is-opening' : 'is-closing'}" style="--drawer-t:-${motion.elapsed}ms` : '';
  // The scrim dims the live runs that peek out above the drawer, and a click
  // on them closes it.
  return `<div id="settled-scrim" class="settled-scrim${moving}" aria-hidden="true"></div>
    <div id="settled-drawer" class="settled-drawer${moving}" data-part="settled-drawer">${heading}
    <div id="settled-body" role="group" aria-labelledby="settled-head">${page.map(row => renderRun(row, true, true)).join('')}${more > 0 ? `<button id="settled-more" class="settled-more" type="button" data-key="settled-more">Show ${Math.min(more, SETTLED_PAGE)} more</button>` : ''}</div></div>`;
}
function clearFilters({ clearSearch, cleared, focus }) {
  cancelPendingScrollRestore();
  if (clearSearch) {
    cancelSearchPause();
    $('search').value = '';
    searchFilterDismissed = null;
    if (typeof closeSearchFilterPicker === 'function') closeSearchFilterPicker();
    syncSearchActions();
  } else { activeViewId = fallbackViewId(); saveActiveViewId(); updateFilterBtn(); }
  renderList();
  announce(`${cleared} cleared — ${$('count').textContent} runs shown`);
  searchControl().focus(focus);
}
// Set when the last draw kept a row only because its run was open: one a
// search or view would hide, or a started plan folded behind its work.
// Leaving that run changes which rows are listed.
let listFollowsOpenRun = false;
// Opening another run draws the list again. A screen that is no run, such as
// the new-run composer, has to ask.
export function releaseOpenRunRow(openingId) {
  const leavingRun = !runs.some(run => run.id === openingId);
  const clearedWarnings = leavingRun && clearTransientRunWarnings();
  if (leavingRun) {
    openingRunLink = false;
    followedRunId = revealPending = revealPendingInsets = null;
    cancelRevealAlign();
  }
  if ((listFollowsOpenRun && leavingRun) || clearedWarnings) renderList();
}
const isRealListDom = list => Boolean(list && list.nodeType === 1 && typeof document?.createElement === 'function');
const rowDomCache = new Map();
const groupDomCache = new Map();
let htmlTemplateEl = null;
let shelfHeadingEl = null;
let shelfClosedBodyEl = null;
let shelfScrimEl = null;
let shelfDrawerEl = null;
let shelfDrawerBodyEl = null;
let shelfMoreEl = null;
let searchMoreEl = null;
let insideSectionEl = null;
let filterEmptyEl = null;
let lastClearFiltersOpts = null;
let lastSettledTotal = 0;
let onRowInserted = null;
let onRowRemoved = null;
let onListReconciled = null;
let onRowsDrawn = null;

function htmlToElement(html) {
  if (!htmlTemplateEl) htmlTemplateEl = document.createElement('template');
  htmlTemplateEl.innerHTML = html;
  return htmlTemplateEl.content.firstElementChild;
}

function collectPaintedIcons(root) {
  const iconsByPath = new Map();
  if (!root) return iconsByPath;
  for (const img of root.querySelectorAll('img.project-icon[data-project]')) {
    if (!img.complete || !img.naturalWidth) continue;
    const key = img.dataset.project;
    if (!iconsByPath.has(key)) iconsByPath.set(key, []);
    iconsByPath.get(key).push(img);
  }
  return iconsByPath;
}

function restorePaintedIcons(root, iconsByPath) {
  if (!root || !iconsByPath.size) return;
  for (const img of root.querySelectorAll('img.project-icon[data-project]')) {
    const kept = iconsByPath.get(img.dataset.project)?.shift();
    if (kept) img.replaceWith(kept);
  }
}

function reconcileChildren(container, desired) {
  if (!container.firstElementChild) {
    if (!desired.length) return;
    const frag = document.createDocumentFragment();
    for (const node of desired) frag.appendChild(node);
    container.appendChild(frag);
    return;
  }
  const desiredSet = new Set(desired);
  let child = container.firstElementChild;
  while (child) {
    const next = child.nextElementSibling;
    if (!desiredSet.has(child)) child.remove();
    child = next;
  }
  let cursor = container.firstElementChild;
  for (const node of desired) {
    if (node === cursor) {
      cursor = cursor.nextElementSibling;
    } else {
      container.insertBefore(node, cursor);
    }
  }
}

function invalidateRowDomCache(id) {
  for (const prefix of ['main:', 'shelf:']) {
    const cached = rowDomCache.get(prefix + id);
    if (cached) {
      cached.contextKey = null;
      cached.html = null;
    }
  }
}

// The run whose row the list last scrolled to, and the one whose row it still
// has to: on load the run opens before the list has drawn its row.
let openingRunLink = true;
let followedRunId = null;
let revealPending = null;
let revealPendingInsets = null;
let glidingRunId = null;
let revealAlignFrame = 0;
let glidingScroller = null;
// WebKit can lay out the list between removing “Checking usage…” and
// inserting the provider rows. Keep room for that taller list until then.
function arrivalListHeight(list) {
  const usage = $('sidebar-usage');
  return list.clientHeight + (usage && !usage.querySelector('.usage-row') ? usage.offsetHeight : 0);
}
// When there are no runs below the linked one, give the list room to scroll
// it clear of usage. Retire only space already off screen, so neither usage
// growing nor the reader scrolling back can move the row a second time.
let arrivalSpace = 0;
function trimArrivalSpace() {
  if (!arrivalSpace || glidingRunId) return;
  const list = $('list');
  const spare = Math.floor(list.scrollHeight - arrivalListHeight(list) - list.scrollTop);
  if (spare <= 0) return;
  arrivalSpace = Math.max(0, arrivalSpace - spare);
  if (arrivalSpace) list.style.setProperty('--arrival-space', `${arrivalSpace}px`);
  else list.style.removeProperty('--arrival-space');
}
// The row the list last scrolled to, and the scroller it sits in. Until the
// reader moves the list, a redraw keeps this row where it landed.
let keptRow = null;
export function cancelRevealAlign() {
  if (revealAlignFrame) cancelAnimationFrame(revealAlignFrame);
  revealAlignFrame = 0;
  glidingRunId = null;
  if (glidingScroller) {
    glidingScroller.removeEventListener('wheel', yieldRevealToReader);
    glidingScroller = null;
    trimArrivalSpace();
  }
}
const SEPARATE_SCROLL_KEY_PREFIX = 'orcSeparateSidebarScroll:';
const INITIAL_HOLD_MS = 450;
const LATE_ANCHOR_MS = 5000;
let pendingScrollRestore = null;
let separateRestoreChecked = false;
let initialHoldActive = Boolean(typeof laptopArrival !== 'undefined' && laptopArrival);
let initialHoldTimer = 0;
let initialHoldTransferDone = !initialHoldActive;
let initialHoldRunsReady = false;
let initialHoldOwnerReady = !initialHoldActive;
let initialHoldNeedsRender = false;
let arrivingRows;
let sidebarEditedDuringTransfer = false;

function cancelPendingScrollRestore() {
  if (!initialHoldTransferDone) sidebarEditedDuringTransfer = true;
  pendingScrollRestore = null;
}

function armPendingScrollRestore(state) {
  if (!state) return;
  pendingScrollRestore = {
    scrollTop: Number.isFinite(state.scrollTop) ? state.scrollTop : 0,
    rawAnchor: state.anchor || null,
    anchor: null,
    drawerScroll: Number.isFinite(state.drawerScroll) ? state.drawerScroll : 0,
    rawDrawerAnchor: state.drawerAnchor || null,
    drawerAnchor: null,
    rawExpandedForks: Array.isArray(state.expandedForks) ? state.expandedForks : null,
    refsResolved: false,
    skipReveal: Boolean(state.skipReveal),
    preserveCollapsed: Boolean(state.preserveCollapsed),
    until: null,
  };
  resolvePendingScrollRestoreRefs();
}

function resolvePendingScrollRestoreRefs() {
  if (!pendingScrollRestore || pendingScrollRestore.refsResolved) return;
  const currentId = typeof currentLaptopId === 'function' ? currentLaptopId() : null;
  const resolveRef = raw => {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof resolveTransferRunId !== 'function') return null;
    const id = resolveTransferRunId(raw, currentId);
    if (!id) return null;
    return Number.isFinite(raw.offset) ? { id, offset: raw.offset } : null;
  };
  if (pendingScrollRestore.rawAnchor?.owner && !currentId) return;
  if (pendingScrollRestore.rawDrawerAnchor?.owner && !currentId) return;
  if (pendingScrollRestore.rawExpandedForks?.some(ref => ref?.owner) && !currentId) return;
  pendingScrollRestore.anchor = resolveRef(pendingScrollRestore.rawAnchor);
  pendingScrollRestore.drawerAnchor = resolveRef(pendingScrollRestore.rawDrawerAnchor);
  if (pendingScrollRestore.rawExpandedForks) {
    expandedForkRuns.clear();
    for (const ref of pendingScrollRestore.rawExpandedForks) {
      const id = typeof resolveTransferRunId === 'function' ? resolveTransferRunId(ref, currentId) : null;
      if (id) expandedForkRuns.add(id);
    }
  }
  pendingScrollRestore.refsResolved = true;
}

function applyAnchoredPosition(scroller, anchor, fallbackTop) {
  if (!scroller || !scroller.isConnected || !scroller.clientHeight) return false;
  const isDrawer = scroller.id === 'settled-body';
  if (anchor?.id) {
    const target = [...scroller.querySelectorAll('.run')].find(
      el => el.dataset.id === anchor.id && Boolean(el.closest('#settled-body')) === isDrawer
    );
    if (target && target.getClientRects().length) {
      const topEdge = scroller.getBoundingClientRect().top + scroller.clientTop;
      const desiredTop = scroller.scrollTop + (target.getBoundingClientRect().top - topEdge) - anchor.offset;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const clamped = Math.max(0, Math.min(maxScroll, desiredTop));
      if (Math.abs(scroller.scrollTop - clamped) > 0.5) scroller.scrollTop = clamped;
      return true;
    }
  }
  if (Number.isFinite(fallbackTop) && fallbackTop >= 0) {
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const clamped = Math.max(0, Math.min(maxScroll, fallbackTop));
    if (Math.abs(scroller.scrollTop - clamped) > 0.5) scroller.scrollTop = clamped;
  }
  return false;
}

function releaseInitialHold() {
  if (!initialHoldActive) return;
  initialHoldActive = false;
  if (initialHoldTimer) {
    clearTimeout(initialHoldTimer);
    initialHoldTimer = 0;
  }
  if (initialHoldNeedsRender) {
    initialHoldNeedsRender = false;
    renderList();
  }
}

function maybeReleaseInitialHold() {
  if (!initialHoldActive) return;
  if (initialHoldTransferDone && initialHoldRunsReady && initialHoldOwnerReady) {
    releaseInitialHold();
  }
}

if (initialHoldActive) {
  initialHoldTimer = setTimeout(() => {
    // A busy WebKit page can still be loading the link module. Keep the
    // transferred rows together until we know which computers are visible.
    if (arrivingRows?.rows.length && !initialHoldOwnerReady) {
      initialHoldTimer = setTimeout(releaseInitialHold, 2000);
    } else releaseInitialHold();
  }, INITIAL_HOLD_MS);
}

export function captureSidebarSwitchState() {
  const listEl = $('list');
  const drawerEl = $('settled-drawer') && $('settled-body');
  const currentId = typeof currentLaptopId === 'function' ? currentLaptopId() : null;
  const refOf = id => (typeof refForRunId === 'function' ? refForRunId(id, currentId) : (id ? { owner: currentId, id } : null));
  const anchorOf = scroller => {
    const a = captureScrollAnchor(scroller);
    if (!a) return null;
    const ref = refOf(a.id);
    if (!ref) return null;
    const offset = Number.isFinite(a.offset)
      ? a.offset
      : a.top - (scroller.getBoundingClientRect().top + scroller.clientTop);
    return { ...ref, offset: Math.round(offset * 100) / 100 };
  };
  const filter = activeViewId === CUSTOM_VIEW_ID ? customFilterGroups : filterViews.find(view => view.id === activeViewId)?.groups;
  return {
    group: sidebarGroupBy,
    sort: sidebarSortBy,
    query: $('search')?.value || '',
    view: activeViewId,
    filter,
    settledExpanded,
    settledLimit,
    collapsedGroups: { ...collapsedGroups },
    expandedForks: [...expandedForkRuns].map(refOf).filter(Boolean),
    scrollTop: listEl ? listEl.scrollTop : 0,
    anchor: listEl ? anchorOf(listEl) : null,
    drawerScroll: drawerEl ? drawerEl.scrollTop : 0,
    drawerAnchor: drawerEl ? anchorOf(drawerEl) : null,
    skipReveal: true,
  };
}

export function saveSeparateSidebarState(laptopId) {
  try {
    const key = `${SEPARATE_SCROLL_KEY_PREFIX}${laptopId || 'self'}`;
    const state = captureSidebarSwitchState();
    sessionStorage.setItem(key, JSON.stringify({
      scrollTop: state.scrollTop,
      anchor: state.anchor,
      drawerScroll: state.drawerScroll,
      drawerAnchor: state.drawerAnchor,
      savedAt: Date.now(),
    }));
  } catch {}
}

export function restoreSeparateSidebarState(laptopId) {
  if (separateRestoreChecked) return false;
  separateRestoreChecked = true;
  if (typeof laptopArrival !== 'undefined' && laptopArrival) return false;
  const key = `${SEPARATE_SCROLL_KEY_PREFIX}${laptopId || 'self'}`;
  const navType = typeof performance !== 'undefined' ? performance.getEntriesByType?.('navigation')?.[0]?.type : '';
  if (navType === 'reload') {
    try { sessionStorage.removeItem(key); } catch {}
    return false;
  }
  const returning = Boolean(globalThis.orcLaptopArrival) || navType === 'back_forward';
  if (!returning) return false;
  let saved = null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return false;
    saved = JSON.parse(raw);
    sessionStorage.removeItem(key);
  } catch {
    return false;
  }
  if (!saved || typeof saved !== 'object') return false;
  armPendingScrollRestore({
    scrollTop: saved.scrollTop,
    anchor: saved.anchor,
    drawerScroll: saved.drawerScroll,
    drawerAnchor: saved.drawerAnchor,
    skipReveal: true,
    preserveCollapsed: false,
  });
  if (runsLoaded) renderList();
  return true;
}

// The reader's own scroll, press or key wins over the list's. A Mac trackpad
// sends wheel events that move nothing, as a gesture ends or a finger lands,
// and those leave the glide running.
function yieldRevealToReader(event) {
  if (event.type === 'wheel' && !event.deltaX && !event.deltaY) return;
  openingRunLink = false;
  keptRow = null;
  cancelPendingScrollRestore();
  cancelRevealAlign();
}
for (const moved of ['wheel', 'touchmove', 'pointerdown', 'keydown']) {
  $('list')?.addEventListener?.(moved, yieldRevealToReader, { capture: true, passive: true });
}
// Opening another run scrolls the list just far enough to show its whole row.
// The same run opening again, on another tab or after a refresh moved its row,
// leaves the list where the reader put it.
export function followOpenRun(id) {
  if (id === followedRunId) return;
  // Restore the computer list before looking for the row. A refresh of the
  // same run leaves any thread list the reader switched to alone.
  selectThreadSource(null);
  followedRunId = revealPending = id;
  revealPendingInsets = null;
  cancelRevealAlign();
  if (pendingScrollRestore?.skipReveal) {
    if (!initialHoldActive) revealOpenRunRow(id, null, { instant: true });
    return;
  }
  revealOpenRunRow();
}
// Scrolls a run's row into view without opening it, as the run list's edge
// cue asks (sidebar-edge-cue.js). The open run stays the one the list follows.
export function revealSidebarRow(id, insets = null) {
  revealPending = id;
  revealPendingInsets = insets;
  cancelRevealAlign();
  revealOpenRunRow(id, insets);
}
function rowRevealEdge(row, scroller, insets = null) {
  // A pinned group header covers the top of the scroller, so a row under it
  // is hidden. The header's own height and offset say how much it covers.
  const head = row.closest('.run-group')?.querySelector(':scope > .run-group-head');
  const pin = head && getComputedStyle(head);
  const covered = pin?.position === 'sticky' ? head.offsetHeight + (parseFloat(pin.top) || 0) : 0;
  const scrollerTop = scroller.getBoundingClientRect().top + scroller.clientTop;
  const scrollerBottom = scrollerTop + scroller.clientHeight;
  const box = row.getBoundingClientRect();
  const topInset = Math.max(0, insets?.topInset || 0);
  const bottomInset = Math.max(0, insets?.bottomInset || 0);
  const maxTop = Math.max(covered, scroller.clientHeight - box.height);
  const top = scrollerTop + Math.min(Math.max(covered, topInset), maxTop);
  const maxBottom = Math.max(0, scrollerBottom - top - box.height);
  const bottom = scrollerBottom - Math.min(bottomInset, maxBottom);
  return { top, bottom, box };
}
function revealTargetScrollTop(row, scroller, fromTop, insets = null) {
  const { top, bottom, box } = rowRevealEdge(row, scroller, insets);
  const error = fromTop ? box.top - top : box.bottom - bottom;
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  // Floor when revealing the top edge and ceil when revealing the bottom edge
  // so WebKit integer scroll rounding never clips a card's border or foot.
  const raw = scroller.scrollTop + error;
  const target = fromTop ? Math.floor(raw + 0.05) : Math.ceil(raw - 0.05);
  return { target: Math.max(0, Math.min(maxScroll, target)), error, top, bottom, box };
}
// How long a revealed row is held in place once it lands: as long as the
// arrival flash (.edge-cue-arrived in run-sidebar.css). A run that has just
// changed state often re-sorts or resizes the rows around it, and WebKit has
// no scroll anchoring, so a row above shrinking would slide it under the edge.
const REVEAL_HOLD_MS = 1400;
function scheduleRevealAlign(id, row, scroller, fromTop, duration, insets = null) {
  if (typeof requestAnimationFrame !== 'function') return;
  glidingRunId = id;
  // The wheel must reach the page before the compositor scrolls. Otherwise
  // an alignment frame can move the list after the reader's wheel.
  glidingScroller = scroller;
  scroller.addEventListener('wheel', yieldRevealToReader, { passive: false });
  let targetRow = row;
  const startTop = scroller.scrollTop;
  let targetTop = revealTargetScrollTop(row, scroller, fromTop, insets).target;
  let startTime = null;
  let holdEnd = null;
  let lastWrittenTop = null;
  // While held, a scroll the list did not make (a script, a scrollbar drag)
  // lets the row go. Rows moving around it never change scrollTop here.
  // WebKit can lag on committing scrollTop after a write, so wait two frames
  // after the final snap before locking settledTop.
  let settledTop = null;
  let verifyFrames = 0;
  const step = now => {
    revealAlignFrame = 0;
    if (glidingRunId !== id) return cancelRevealAlign();
    if (startTime === null) {
      startTime = now;
      holdEnd = now + duration + REVEAL_HOLD_MS;
    }
    if (!targetRow.isConnected) {
      targetRow = [...($('list')?.querySelectorAll('.run') || [])]
        .find(el => el.dataset.id === id && el.getClientRects().length);
      if (!targetRow || (targetRow.closest('#settled-body') || $('list')) !== scroller) return cancelRevealAlign();
    } else if (!targetRow.getClientRects().length) {
      return cancelRevealAlign();
    }
    const elapsed = now - startTime;
    if (duration > 0 && elapsed < duration) {
      if (lastWrittenTop === null || Math.abs(scroller.scrollTop - lastWrittenTop) <= 1) {
        const latest = revealTargetScrollTop(targetRow, scroller, fromTop, insets).target;
        if (Math.abs(latest - targetTop) > 1) targetTop = latest;
      }
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - (1 - progress) ** 3;
      const rawTop = startTop + (targetTop - startTop) * eased;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const wanted = Math.max(0, Math.min(maxScroll, fromTop ? Math.floor(rawTop) : Math.ceil(rawTop)));
      if (Math.abs(scroller.scrollTop - wanted) >= 0.5) scroller.scrollTop = wanted;
      lastWrittenTop = wanted;
      settledTop = null;
    } else {
      if (settledTop !== null && Math.abs(scroller.scrollTop - settledTop) > 1) return cancelRevealAlign();
      const { target } = revealTargetScrollTop(targetRow, scroller, fromTop, insets);
      if (Math.abs(scroller.scrollTop - target) >= 1) {
        scroller.scrollTop = target;
        lastWrittenTop = target;
        settledTop = null;
        verifyFrames = 2;
      } else if (verifyFrames > 0) {
        verifyFrames--;
        settledTop = verifyFrames === 0 ? scroller.scrollTop : null;
      } else {
        settledTop = scroller.scrollTop;
      }
    }
    if (now < holdEnd) revealAlignFrame = requestAnimationFrame(step);
    else cancelRevealAlign();
  };
  revealAlignFrame = requestAnimationFrame(step);
}
function revealOpenRunRow(id = revealPending, insets = revealPendingInsets, { instant = false } = {}) {
  const list = $('list');
  // A collapsed sidebar lays out no list. The row is shown once it opens.
  if (!id || !list?.getClientRects?.().length) return;
  const row = [...list.querySelectorAll('.run')].find(el => el.dataset.id === id && el.getClientRects().length);
  if (!row) {
    // A run with no row to show sits in a closed group or behind a filter,
    // and opening that later must not move the list. A run the list has not
    // heard of yet keeps waiting for its row.
    if (runs.some(run => run.id === id)) {
      revealPending = revealPendingInsets = null;
      cancelRevealAlign();
    }
    return;
  }
  const scroller = row.closest('#settled-body') || list;
  // A list still taking its place has no height to measure the row against.
  if (!scroller.clientHeight) return;
  revealPending = revealPendingInsets = null;
  cancelRevealAlign();
  // Usage arrives after plugins and can change height more than once. Aim
  // for the initial midpoint, never the moving foot of the list. At the
  // end of the list allow at most two extra rows of space below the link.
  const usage = $('sidebar-usage');
  const arrival = openingRunLink && !instant && !insets && scroller === list && !list.scrollTop
    && globalThis.ORC_SHOW_USAGE && (usage?.hidden || !usage?.querySelector('.usage-row'));
  openingRunLink = false;
  if (arrival) {
    const height = arrivalListHeight(list);
    const start = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    const range = Math.max(0, list.scrollHeight - height);
    const room = height - row.offsetHeight;
    const extra = 2 * row.offsetHeight;
    // A list that fits reports its viewport height, not where its rows end.
    const end = range ? start - range : room;
    insets = { topInset: Math.max(room / 2, end - extra) };
    if (start <= insets.topInset + 1) return;
    if (end > insets.topInset) {
      arrivalSpace = Math.ceil(end - insets.topInset);
      list.style.setProperty('--arrival-space', `${arrivalSpace}px`);
    }
  }
  const { top, bottom, box } = rowRevealEdge(row, scroller, insets);
  // A pixel of slack, so a row that fits by a fraction counts as in view.
  const above = box.top < top - 1;
  const below = box.bottom > bottom + 1;
  if (!arrival && !above && !below) return;
  // The shortest way there, and a row taller than the list shows from its top.
  const fromTop = arrival || above || box.height > bottom - top;
  keptRow = { id, scroller };
  if (instant) {
    scroller.scrollTop = revealTargetScrollTop(row, scroller, fromTop, insets).target;
    return;
  }
  const initialDelta = fromTop ? box.top - top : box.bottom - bottom;
  const smooth = !reducedMotion() && typeof requestAnimationFrame === 'function';
  if (!smooth) scroller.scrollTop = revealTargetScrollTop(row, scroller, fromTop, insets).target;
  const duration = smooth ? Math.min(550, Math.max(150, 12 * Math.sqrt(Math.abs(initialDelta)))) : 0;
  scheduleRevealAlign(id, row, scroller, fromTop, duration, insets);
}
let lastListGroupBy = null;
let lastListSortBy = null;
// The row a redraw holds in place, as WebKit has no scroll anchoring: the row
// the list last scrolled to while it is in view, else the first row whose top
// shows, else the first row with any part showing. A row cut off at the top
// would hold its hidden top still, and the rows under it would move.
function captureScrollAnchor(scroller) {
  if (!scroller || scroller.scrollTop <= 0 || !scroller.isConnected || !scroller.clientHeight) return null;
  const isDrawer = scroller.id === 'settled-body';
  const topEdge = scroller.getBoundingClientRect().top + scroller.clientTop;
  const bottomEdge = topEdge + scroller.clientHeight;
  const kept = keptRow?.scroller === scroller ? keptRow.id : null;
  let partial = null;
  let whole = null;
  for (const el of scroller.querySelectorAll('.run')) {
    if (!el.dataset.id || Boolean(el.closest('#settled-body')) !== isDrawer) continue;
    const rect = el.getBoundingClientRect();
    if (!rect.height || rect.bottom <= topEdge) continue;
    if (rect.top >= bottomEdge) break;
    const anchor = { id: el.dataset.id, top: rect.top, offset: rect.top - topEdge };
    if (el.dataset.id === kept) return anchor;
    partial ||= anchor;
    if (!whole && rect.top >= topEdge - 1) {
      whole = anchor;
      if (!kept) break;
    }
  }
  return whole || partial;
}
function restoreScrollAnchor(scroller, anchor) {
  if (!scroller || !anchor || scroller.scrollTop <= 0 || !scroller.isConnected) return;
  const isDrawer = scroller.id === 'settled-body';
  const target = [...scroller.querySelectorAll('.run')].find(
    el => el.dataset.id === anchor.id && Boolean(el.closest('#settled-body')) === isDrawer
  );
  if (!target || !target.getClientRects().length) return;
  const topEdge = scroller.getBoundingClientRect().top + scroller.clientTop;
  const delta = (target.getBoundingClientRect().top - topEdge) - anchor.offset;
  if (Math.abs(delta) > 0.5) scroller.scrollTop += delta;
}
let lastSavedCollapsedGroupsJson = null;
function saveCollapsedGroups() {
  const nextJson = JSON.stringify(collapsedGroups);
  if (lastSavedCollapsedGroupsJson === null) {
    try { lastSavedCollapsedGroupsJson = localStorage.getItem('orcSidebarCollapsedGroups'); } catch {}
  }
  if (nextJson === lastSavedCollapsedGroupsJson) return;
  lastSavedCollapsedGroupsJson = nextJson;
  try { localStorage.setItem('orcSidebarCollapsedGroups', nextJson); } catch (e) {}
}

export function activateSidebarRun(id) {
  // A theme's own row draws the open state itself, so it needs the draw.
  const themedRows = typeof themeComponent === 'function' && themeComponent('runRow');
  const found = id && (typeof runById === 'function' ? runById(id) : runs.find(r => r.id === id));
  if (clearTransientRunWarnings() || listFollowsOpenRun || themedRows || !found) return false;

  const escapedId = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
    ? CSS.escape(id)
    : String(id).replace(/"/g, '\\"');
  const cachedEntry = rowDomCache.get(`main:${id}`) || rowDomCache.get(`settled:${id}`);
  const destination = (cachedEntry?.el?.isConnected && cachedEntry.el)
    || (typeof document.querySelector === 'function'
      ? document.querySelector(`.run[data-id="${escapedId}"]`)
      : [...document.querySelectorAll('.run')].find(el => el.dataset.id === id));
  const destinationLink = destination && destination.querySelector('.run-link');
  if (!destinationLink || (typeof hasRunBatch === 'function' && hasRunBatch(id))) return false;

  highlightSidebarRow(destination);
  const group = destination.closest('.run-group');
  const header = group?.querySelector('.run-group-head');
  if (header) {
    header.setAttribute('aria-expanded', 'true');
    header.parentElement.querySelector('.run-group-body').hidden = false;
    collapsedGroups[header.dataset.group] = false;
    saveCollapsedGroups();
  }
  // The next full draw would otherwise read this run as newly opened and
  // open its group again after the reader closed it.
  if (typeof setLastActiveRunId === 'function') setLastActiveRunId(id);
  return true;
}
function highlightSidebarRow(destination) {
  const activeRows = typeof document.querySelector === 'function'
    ? document.querySelectorAll('.run.active')
    : document.querySelectorAll('.run');
  const rowsToUpdate = new Set(activeRows);
  rowsToUpdate.add(destination);
  rowsToUpdate.forEach(row => {
    const current = row === destination;
    const wasActive = row.classList?.contains?.('active');
    row.classList.toggle('active', current);
    const link = row.querySelector('.run-link');
    if (current) link?.setAttribute('aria-current', 'page');
    else link?.removeAttribute('aria-current');
    if (wasActive !== current) invalidateRowDomCache(row.dataset.id);
  });
}

let openingLinkedRow = false;
// A new swipe can start while the previous row is still gliding back.
let listSwipes = 0;
let listRenderPending = false;
function prefetchSidebarRow(row) {
  const id = row?.dataset?.opens || row?.dataset?.id;
  if (!id) return;
  const activeId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  if (id === activeId) return;
  const run = typeof runById === 'function' ? runById(id) : runs.find(r => r.id === id);
  if (!run) return;
  if (landingTab(run) === PLANNING_PAGE) prefetchPlan(run);
  else if (chatTabAvailable(run)) prefetchChat(run.id);
}

let listHoverPrefetchTimer = 0;
let listHoverRunId = '';
// A refresh between pressing a row and releasing it waits, or the run would
// take a second click to open.
const listPress = pressHold({
  released: () => closeIdleSearch(),
  after: () => { if (listRenderPending) renderList(); },
});
function holdListForPress(event) {
  const row = event.target?.closest?.('.run[data-id]');
  if (listPress.press(event) && row && !event.target.closest('.run-actions, .fork-toggle')) prefetchSidebarRow(row);
}
$('list')?.addEventListener?.('pointerdown', holdListForPress, true);
$('list')?.addEventListener?.('pointerover', event => {
  if (event.pointerType === 'touch') return;
  const row = event.target?.closest?.('.run[data-id]');
  if (!row || event.target?.closest?.('.run-actions, .fork-toggle')) return;
  const id = row.dataset.opens || row.dataset.id || '';
  if (!id || id === listHoverRunId) return;
  listHoverRunId = id;
  clearTimeout(listHoverPrefetchTimer);
  listHoverPrefetchTimer = setTimeout(() => {
    listHoverPrefetchTimer = 0;
    prefetchSidebarRow(row);
  }, 80);
});
$('list')?.addEventListener?.('pointerleave', () => {
  listHoverRunId = '';
  clearTimeout(listHoverPrefetchTimer);
  listHoverPrefetchTimer = 0;
});
// A plan's step waiting on other runs: its repository, its name and how many
// it waits on, in the plan's group until its own run starts and takes the row.
// It names the agent it will start on as a run's meta does (waiting_agent in
// ui/run_relationships.py), so its row ends in the same mark.
function waitingStepRowHtml(r, last, withProject, owner) {
  const target = r.owner ? ` data-owner="${esc(r.owner)}" data-original="${esc(r.originalId)}"` : '';
  const href = (r.owner ? owner.href : '') + '#' + encodeURIComponent(r.originalId || r.planId);
  const step = r.waitingStep;
  const wait = groupWait(r.group, step);
  const since = step.since ? new Date(step.since) : new Date((r.mtime || 0) * 1000);
  return `<div class="run fork-child run-waiting-step${last ? ' fork-last' : ''}" data-id="${esc(r.id)}" data-opens="${esc(r.planId)}"${target} data-part="run-row" data-state="waiting">
    ${withProject && r.group.repos > 1 && step.repo ? `<div class="run-project" data-part="run-project">${step.path ? projectIconHtml(step.path, step.repo) : projectMonogramHtml(step.repo)}<span class="run-project-name">${esc(step.repo)}</span></div>` : ''}
    <a class="run-link" href="${esc(href)}" data-id="${esc(r.planId)}" title="${esc(step.title)}"><div class="name" data-part="run-title"><span class="sr-only">Step ${step.step} of the plan — </span>${esc(step.title)}</div></a>
    <div class="sub" data-part="run-meta"><span class="sub-tags"><span class="state-tag state-waiting" data-part="state-tag" data-state="waiting" title="${esc(wait.title)}">${esc(wait.label)}</span></span><span class="run-end">${Number.isNaN(since.getTime()) ? '' : `<time class="run-age" datetime="${since.toISOString()}">${compactAge(since)}</time>`}${harnessMarkHtml(step)}</span></div>
  </div>`;
}

// A package's own thread (plugin-threads.js) has no run behind it: its card
// links to the package view when provided, otherwise to the external thread.
const THREAD_OUT_ICON = '<svg class="thread-out" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
const THREAD_REST_MS = 7 * 86400000;
function swipeCueHtml(label) {
  return `<span class="settle-swipe-cue" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>${label}</span>`;
}

function threadRowHtml(r, withProject, textQuery, now) {
  const { href, url, place, messages, state, archiveKey } = r.thread;
  const stateLabel = threadStateLabel(state);
  const needsYou = state === 'waiting' || state === 'approval';
  const destination = href ? (href === location.hash ? ' aria-current="page"' : '') : ' target="_blank" rel="noopener"';
  const [agent, mark] = harnessMark(r.meta.harness) || [r.meta.harness, esc(r.meta.harness)];
  const path = runProjectPath(r);
  const label = path ? runProject(r).label : place;
  const where = label && (withProject || !path)
    ? `${path ? projectIconHtml(path, label) : ''}<span class="run-project-name">${esc(label)}</span>` : '';
  const age = runAgeHtml(r, now);
  const meta = `<span class="sub-tags">${stateLabel ? `<span class="state-tag state-${state}" data-part="state-tag" data-state="${state}">${stateLabel}</span>` : ''}${messages ? `<span>${messages} ${messages === 1 ? 'message' : 'messages'}</span>` : ''}</span><span class="run-end">${age}${href ? '' : THREAD_OUT_ICON}</span>`;
  return `<div class="run run-thread${needsYou ? ' needs-you' : ''}" data-id="${esc(r.id)}" data-part="run-row" data-state="thread"${archiveKey ? ` data-archive-key="${esc(archiveKey)}"` : ''}>
    ${archiveKey ? `<div class="run-actions">${swipeCueHtml('Archive')}</div>` : ''}
    <div class="run-project" data-part="run-project"><span class="thread-tag" aria-hidden="true">${mark}</span>${where}</div>
    <a class="run-link" href="${esc(href || url)}"${destination} data-id="${esc(r.id)}" title="${esc(href ? r.meta.title : `${r.meta.title} (opens in ${agent})`)}"><div class="name" data-part="run-title"><span class="sr-only">${esc(agent)} thread — </span>${highlightSearchMatch(r.meta.title, textQuery)}</div></a>
    <div class="sub" data-part="run-meta">${meta}</div>
  </div>`;
}

// A refresh drops the rows of closed groups from the DOM. Keep their
// membership so a pending scroll badge can still open the right group.
const closedGroupHeads = new Map();
export function closedGroupHeadFor(id) {
  return closedGroupHeads.get(id);
}

export function sidebarRunTitle({ id, meta }) {
  return meta?.title || meta?.sourceRef || id.replace(/-\d{8}-\d{4,6}$/, '');
}

export function sidebarRunUnread(run, rows, activeId, badges = presentRun(run).badges, reviewing) {
  if (!badges.unread || (run.id === activeId && document.hasFocus())) return false;
  if (reviewing === undefined && run.meta?.route === 'qa') {
    const review = reviewsForRun(run.id, rows).at(-1);
    reviewing = review && presentRun(review).state.key === 'working';
  }
  return !reviewing;
}

export function renderList({ trustRunRefs = false } = {}) {
  if (listPress.held || openingLinkedRow || priorityDragId || listSwipes) {
    listRenderPending = true;
    return;
  }
  if (initialHoldActive) {
    if (runsLoaded) initialHoldRunsReady = true;
    initialHoldNeedsRender = true;
    maybeReleaseInitialHold();
    return;
  }
  listRenderPending = false;
  const marks = cancelling.size || swipedAway.size ? { ...settledAt } : settledAt;
  for (const [id, pending] of [...cancelling, ...swipedAway]) marks[id] = pending.at;
  // The host settles a build's plan with it, so the plan's row must not take its place.
  if (swipedAway.size) for (const run of runs) {
    const swiped = swipedAway.get(pairedBuildOf(run, runs)?.id);
    if (swiped) marks[run.id] = swiped.at;
  }
  const sidebar = typeof linkedSidebar === 'function' ? linkedSidebar(runs, marks) : { runs, settledAt: marks };
  const tops = glidingAround && !reducedMotion() && sidebarTops(glidingAround);
  glidingAround = null;
  const cleared = renderSidebarRows(sidebar, trustRunRefs);
  slidOut.forEach(undo => undo());
  slidOut = [];
  if (tops) glideSidebar(tops, { duration: 200 });
  return cleared;
}

function renderSidebarRows({ runs: computerRuns, settledAt, ownerOf, computers, notice }, trustRunRefs) {
  const source = typeof activeThreadSource === 'function' && activeThreadSource();
  const runs = source ? [] : computerRuns;
  const separatePeer = ownerOf && !laptops.length;
  resolvePendingScrollRestoreRefs();
  if (pendingScrollRestore?.until && Date.now() > pendingScrollRestore.until) {
    pendingScrollRestore = null;
  }
  const focusedBefore = typeof document !== 'undefined' ? document.activeElement : null;
  const focus = captureFocus();
  const drawerScroll = $('settled-drawer') && $('settled-body')?.scrollTop;
  const activeView = filterViews.find(v => v.id === activeViewId) || null;
  const conds = source ? [] : activeViewId === CUSTOM_VIEW_ID ? (customFilterGroups || []) : activeView ? activeView.groups : [];
  // A run refresh still updates the rows while the next query waits for its pause.
  const rawQuery = searchRenderTimer === undefined ? ($('search').value || '') : listedRawQuery;
  const q = rawQuery.trim().toLowerCase();
  const parsedQuery = q ? parseSearchQuery(rawQuery) : { text: '' };
  const textQuery = parsedQuery.text;
  // A run's own thread is on the run's row already, and so is one whose PR a run writes.
  let threads = runsLoaded && typeof pluginThreads === 'function' ? source?.rows || (separatePeer ? [] : pluginThreads({ sharedOnly: true })) : [];
  const groups = runsLoaded && typeof threadSources === 'function' ? threadSources().filter(list => list.onWaiting) : [];
  if (threads.length || groups.length) {
    const runThreads = new Set(computerRuns.map(({ meta }) => meta?.threadLink?.url
      || (!['cancelled', 'failed'].includes(meta?.status) && meta?.ampThread?.url)).filter(Boolean));
    threads = threads.filter(row => !runThreads.has(row.thread.url));
    for (const list of groups) {
      const seen = new Set(runThreads);
      const rows = separatePeer ? [] : list.rows.filter(({ thread }) => {
        if (!thread.needsReply || seen.has(thread.url)) return false;
        seen.add(thread.url);
        return true;
      });
      list.onWaiting(rows.map(row => row.id));
    }
  }
  // Keep recent conversations in place when work stops. Older ones stay
  // visible while running, waiting for input or ready for handover.
  const rests = row => now - row.mtime * 1000 > THREAD_REST_MS
    && (!row.thread.state || ['idle', 'replied', 'stopped', 'error'].includes(row.thread.state));
  const exactProjectLabels = parsedQuery.project
    ? new Set([...runs, ...threads].map(run => runProject(run).label.toLowerCase())) : null;
  const matchesStructured = run => {
    if (parsedQuery.project && !matchesProjectFilter(run, parsedQuery.project.value, {
      runProjectPath, runProject, exactLabels: exactProjectLabels,
    })) return false;
    if (parsedQuery.model?.value) {
      const { value, quoted, closed } = parsedQuery.model;
      if (!matchingModel(run, value, quoted && closed)) return false;
    }
    if (parsedQuery.age) {
      const ageDate = runAgeDate(run, now);
      const createdSec = typeof runCreated === 'function' ? runCreated(run) : NaN;
      const ageMs = ageDate ? ageDate.getTime() : (Number.isFinite(createdSec) ? createdSec * 1000 : NaN);
      if (!matchesAgeFilter(ageMs, parsedQuery.age.parsed, now)) return false;
    }
    return true;
  };
  const tagged = !source && !q && (!!activeView || activeViewId === CUSTOM_VIEW_ID);
  const activeId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  const now = Date.now();
  const { byId, reviews, reviewsByParent } = runListIndex(runs);
  const stranded = strandedReviewIds(byId, reviews, settledAt);
  const inheritedIds = inheritedSettledReviewIds(stranded, byId, settledAt, reviews);
  lastInheritedIds = inheritedIds;
  // A former build may have taken the plan onto the shelf with it.
  const settledIds = {
    has: id => (Object.prototype.hasOwnProperty.call(settledAt, id) || inheritedIds.has(id))
      && !byId.get(id)?.meta?.planProgress?.addedWork,
  };
  // A review lives in its run's Chat, and a plan in the row of the build it
  // is paired with, so neither lists a row of its own. Multi-step plans keep
  // their own row above their remaining step(s) until every step settles.
  const childRuns = new Map();
  for (const run of runs) {
    const pid = run.meta?.parentRunId;
    if (!pid || stranded.has(run.id)) continue;
    if (!childRuns.has(pid)) childRuns.set(pid, []);
    childRuns.get(pid).push(run);
  }
  const pairedPlans = new Map();
  for (const run of runs) {
    const build = groupedPlanBuild(run, byId, settledAt);
    if (build) pairedPlans.set(run.id, build);
  }
  const rowFor = run => pairedPlans.get(run.id) || (!stranded.has(run.id) && reviewParent(run, runs, byId)) || run;
  const rowless = run => rowFor(run) !== run;
  const parentOf = run => stranded.has(run.id) ? undefined : (run.meta || {}).parentRunId;
  // A starting run's pane is not up yet, so session filters would read it as
  // offline and drop it until the agent adopts it, then bring it back.
  const filterMeta = r => (r.pending ? { ...r.meta, sessionAlive: true } : r.meta || {});
  // A worker the user asked for keeps its row while it is live, then folds
  // away with the workers the coordinator chose for itself.
  const foldsAway = run => isOrchestrationWorker(run.meta) && !(isRequestedWorker(run.meta)
    && !settledIds.has(run.id) && !isSidebarDone(run.meta, run.files || []) && sessionStatus(filterMeta(run)) !== 'offline');
  const orchestrating = id => (childRuns.get(id) || []).some(foldsAway);
  // A worker under a closed fork toggle leaves the list with all beneath it;
  // a search spans every run, so it collapses nothing, but it still knows
  // which runs the toggles fold away, for the note that it went past them.
  const collapsedIds = new Set();
  const foldInto = ids => {
    const fold = run => {
      if (ids.has(run.id)) return;
      ids.add(run.id);
      (childRuns.get(run.id) || []).forEach(fold);
    };
    return fold;
  };
  const collapse = foldInto(collapsedIds);
  const foldedIds = q ? new Set() : collapsedIds;
  childRuns.forEach((children, pid) => {
    if (!expandedForkRuns.has(pid)) children.filter(foldsAway).forEach(foldInto(foldedIds));
  });
  // A run found inside whose title only matches loosely is listed with the
  // content matches, where it says what matched.
  const insideResult = !source && textQuery && typeof contentResult === 'function' ? contentResult(textQuery, computers) : null;
  const insideIds = new Set(insideResult ? insideResult.hits.map(hit => hit.id) : []);
  // The source already filtered the visible rows. Their labels alone
  // cannot answer a project or model search. Stop relying on that match
  // as soon as the reader edits the query or selects a different view.
  let previewFilter;
  const matched = runs.filter(r => {
    if (r.previewPlacement && (q || !settledIds.has(r.id))) {
      previewFilter ??= sidebarFilterKey(q);
      if (r.previewPlacement.filter === previewFilter) return !r.previewPlacement.context;
    }
    return q ? matchesStructured(r)
      && (!textQuery || (insideIds.has(r.id) ? queryRank(r, textQuery) === 0 : matchesQuery(r, textQuery)))
      : !settledIds.has(r.id) && !collapsedIds.has(r.id) && matchesConds(filterMeta(r), conds, r.id, r.files || []);
  });
  const listedThreads = threads.filter(row => (q ? matchesStructured(row) && (!textQuery || matchesQuery(row, textQuery))
    : !rests(row) && matchesConds(row.meta, conds, row.id)));
  // A search spans every run. Say so when it finds one the filter would hide.
  const filterName = source ? '' : activeView ? activeView.name : activeViewId === CUSTOM_VIEW_ID ? 'Custom' : '';
  const beyondFilter = !!q && matched.some(r => settledIds.has(r.id) || foldedIds.has(r.id)
    || isSidebarDone(r.meta || {}, r.files || []) || !matchesConds(filterMeta(r), conds, r.id, r.files || []))
    || !!q && listedThreads.some(row => rests(row) || !matchesConds(row.meta, conds, row.id));
  const scopeNote = $('search-scope');
  if (scopeNote) {
    // A live region: write only a change, or every redraw reads it out again.
    const note = !beyondFilter ? '' : filterName ? `Searching all runs, not only ${filterName}` : 'Searching all runs, settled ones too';
    scopeNote.hidden = !beyondFilter || Boolean(searchFilterPickerOpen);
    if (scopeNote.textContent !== note) scopeNote.textContent = note;
  }
  const matchedIds = new Set(matched.map(r => r.id));
  let shown = runs.filter(r => matchedIds.has(r.id));
  const restsOnShelf = r => settledIds.has(r.id) || isSidebarDone(r.meta || {}, r.files || []);
  // The open run has a row while it is open, settled or not. An open drawer
  // covers the list, so a run opened from it stays in the drawer rather than
  // leaving for the list behind. Settling ends a run's session, so a settled
  // child is listed without one.
  // A search that finds the open run only inside it lists it there instead.
  const activeRun = activeId && activeId !== leavingRunId && !swipedAway.has(activeId) && !shown.some(r => r.id === activeId)
    && !(q && insideIds.has(activeId))
    && runs.find(r => r.id === activeId
      && (q || !settledExpanded || !restsOnShelf(r))
      && (settledIds.has(r.id) || !parentOf(r) || sessionStatus(filterMeta(r)) !== 'offline'));
  if (activeRun) shown.push(activeRun);
  listFollowsOpenRun = Boolean(activeRun);
  const shownIds = new Set(shown.map(r => r.id));
  // Rows listed only because the open run is, which go back to the shelf with
  // it and keep their place in its count. A run with a listed run beneath it
  // is listed for that run's sake, unless a parent of its own takes them.
  const listedBelow = (id, seen = new Set([id])) => (childRuns.get(id) || []).some(child => !seen.has(child.id)
    && seen.add(child.id) && (matchedIds.has(child.id) || listedBelow(child.id, seen)));
  const heldOpen = new Set(activeRun && !q && restsOnShelf(activeRun)
    && (settledIds.has(activeRun.id) || !listedBelow(activeRun.id)) ? [activeRun.id] : []);
  // Skip manually settled ancestors in the active list. With none left,
  // the follow-up becomes a root here and keeps its original run history.
  // A review settled only with its parent has no row of its own to stand on,
  // so opened from the shelf it brings that parent back with it.
  const listedParent = new Map();
  for (let index = 0; index < shown.length; index++) {
    const run = shown[index];
    let pid = parentOf(run);
    const skipped = new Set([run.id]);
    while (!q && !(heldOpen.has(run.id) && inheritedIds.has(run.id)) && pid && !skipped.has(pid) && !shownIds.has(pid) && settledIds.has(pid)) {
      skipped.add(pid);
      pid = byId.get(pid)?.meta?.parentRunId;
    }
    if (skipped.size > 1) listedParent.set(run.id, pid);
    if (pid && !shownIds.has(pid)) {
      const parent = byId.get(pid);
      if (parent) {
        shown.push(parent);
        shownIds.add(pid);
        if (heldOpen.has(run.id) && !listedBelow(pid)) heldOpen.add(pid);
      }
    }
  }
  const questionRoots = new Map(shown.filter(r => isQuestionRun(r))
    .map(r => [r.id, r]));
  for (let index = 0; index < shown.length; index++) {
    const run = shown[index];
    if (!questionRoots.has(run.id)) continue;
    const root = questionRoots.get(run.id);
    const descendantConds = conds.map(group => group.filter(condition => condition.key !== 'repo'
      || !matchesConds(root.meta || {}, [[condition]], root.id, root.files || [])));
    (childRuns.get(run.id) || []).filter(candidate => !collapsedIds.has(candidate.id)
      && (q || (!settledIds.has(candidate.id)
        && matchesConds(filterMeta(candidate), descendantConds, candidate.id, candidate.files || []))))
      .forEach(child => {
        if (!shownIds.has(child.id)) { shown.push(child); shownIds.add(child.id); }
        questionRoots.set(child.id, root);
      });
  }
  // A plan whose Start work launched a listed run sits first inside that run;
  // with its run hidden or settled, the plan keeps its own row. Once its work
  // has started, the plan folds behind its run's fork toggle like a worker.
  const planHosts = new Map();
  const startedPlanHosts = new Set();
  shown.forEach(run => {
    const planId = (run.meta || {}).planRunId;
    const host = planHosts.get(planId);
    if (planId && !(run.meta || {}).parentRunId && (!host || runCreated(run) > runCreated(host))) planHosts.set(planId, run);
  });
  for (const [planId, host] of [...planHosts]) {
    const plan = byId.get(planId);
    const listed = shownIds.has(planId);
    if (!plan || pairedPlans.has(planId) || !isPlanningRun(plan.meta) || settledIds.has(planId)
      || (!listed && (q || isSidebarDone(plan.meta || {}, plan.files || [])))) {
      planHosts.delete(planId);
      continue;
    }
    // Where the plan stands, not whether its agent is answering a message:
    // the tree keeps its shape while the plan reads Working.
    const planState = presentRun(plan).state;
    if ((planState.resting || planState).key === 'started') {
      startedPlanHosts.add(host.id);
      if (!q && !expandedForkRuns.has(host.id)) {
        if (activeId !== planId) {
          const before = new Set(collapsedIds);
          collapse(plan);
          shown = shown.filter(run => before.has(run.id) || !collapsedIds.has(run.id) || !shownIds.delete(run.id));
          continue;
        }
        listFollowsOpenRun = true;
      }
    }
    if (!listed) {
      shown.push(plan);
      shownIds.add(planId);
    }
  }
  const ownParentId = r => parentOf(r) || planHosts.get(r.id)?.id;
  const sidebarParentId = r => listedParent.has(r.id) ? listedParent.get(r.id) : ownParentId(r);
  // A search that finds a paired plan, or the plan opened on one of its own
  // pages, lists the build it shows as.
  for (const plan of shown.filter(run => pairedPlans.has(run.id) && (q || run.id === activeId))) {
    const build = pairedPlans.get(plan.id);
    if (!shownIds.has(build.id)) {
      shown.push(build);
      shownIds.add(build.id);
      if (heldOpen.has(plan.id)) heldOpen.add(build.id);
    }
  }
  shown = shown.filter(run => !rowless(run));
  const shelfMotion = !q ? drawerMotionNow() : null;
  const shelfDrawn = Boolean(!q && (settledExpanded || shelfMotion?.dir === 'close'));
  const forcedIds = new Set();
  const applyExpandedForks = (hasTarget, addTarget, deleteTarget) => {
    for (const id of expandedForkRuns) {
      const inList = shownIds.has(id);
      if (!inList && !hasTarget(id)) continue;
      const seen = new Set([id]);
      const force = parent => (childRuns.get(parent.id) || []).forEach(run => {
        if (collapsedIds.has(run.id) || rowless(run) || seen.has(run.id)) return;
        seen.add(run.id);
        forcedIds.add(run.id);
        if (inList) {
          listedParent.delete(run.id);
          deleteTarget(run.id);
          if (!shownIds.has(run.id)) {
            shown.push(run);
            shownIds.add(run.id);
            if (heldOpen.has(id)) heldOpen.add(run.id);
          }
        } else if (!shownIds.has(run.id)) {
          addTarget(run);
        }
        force(run);
      });
      force(byId.get(id));
    }
  };
  let settled = [];
  let settledCount = 0;
  if (shelfDrawn) {
    const shelved = new Map(settledRuns(shownIds, q, now, byId, inheritedIds, runs, settledAt)
      .filter(run => !collapsedIds.has(run.id) && !rowless(run)).map(run => [run.id, run]));
    for (const run of [...shelved.values()]) {
      const family = [run];
      const seen = new Set([run.id]);
      let parent = byId.get(sidebarParentId(run));
      while (parent && !seen.has(parent.id)) {
        seen.add(parent.id);
        family.push(parent);
        parent = byId.get(sidebarParentId(parent));
      }
      const attachAt = family.findIndex(member => shownIds.has(member.id));
      const detached = attachAt === -1 ? family : family.slice(0, attachAt);
      // a run settled by hand stays on the shelf, with its descendants, even
      // under a visible parent
      if (attachAt !== -1 && !detached.some(member => settledIds.has(member.id))) {
        for (const member of family) {
          if (!shownIds.has(member.id) && !rowless(member)) {
            shown.push(member);
            shownIds.add(member.id);
            if (heldOpen.has(family[attachAt].id)) heldOpen.add(member.id);
          }
          shelved.delete(member.id);
        }
      } else {
        for (const member of detached) {
          if (!rowless(member)) shelved.set(member.id, member);
        }
      }
    }
    // An open fork toggle lists the whole subtree in its run's own section,
    // whatever the view would filter out or settle; the main list wins.
    applyExpandedForks(id => shelved.has(id), run => shelved.set(run.id, run), id => shelved.delete(id));
    settled = [...shelved.values()];
    settledCount = settled.length;
  } else if (!q) {
    // While the Settled drawer is closed, only its total count is shown, so
    // skip sorting and building trees across all settled runs.
    const shelvedIds = new Set();
    const unsettledShelved = [];
    const settledShelvedWithParent = [];
    for (const r of runs) {
      if (shownIds.has(r.id) || collapsedIds.has(r.id) || rowless(r) || reviewParent(r, runs, byId)) continue;
      const marked = settledIds.has(r.id);
      if (!marked && !isSidebarDone(r.meta || {}, r.files || [])) continue;
      shelvedIds.add(r.id);
      if (!marked) unsettledShelved.push(r);
      else if (sidebarParentId(r)) settledShelvedWithParent.push(r);
    }
    for (const run of unsettledShelved) {
      const family = [run];
      const seen = new Set([run.id]);
      let parent = byId.get(sidebarParentId(run));
      while (parent && !seen.has(parent.id)) {
        seen.add(parent.id);
        family.push(parent);
        parent = byId.get(sidebarParentId(parent));
      }
      const attachAt = family.findIndex(member => shownIds.has(member.id));
      const detached = attachAt === -1 ? family : family.slice(0, attachAt);
      if (attachAt !== -1 && !detached.some(member => settledIds.has(member.id))) {
        for (const member of family) {
          if (!shownIds.has(member.id) && !rowless(member)) {
            shown.push(member);
            shownIds.add(member.id);
            if (heldOpen.has(family[attachAt].id)) heldOpen.add(member.id);
          }
          shelvedIds.delete(member.id);
        }
      } else {
        for (const member of detached) {
          if (!rowless(member)) shelvedIds.add(member.id);
        }
      }
    }
    for (const run of settledShelvedWithParent) {
      const pid = sidebarParentId(run);
      if (!pid || shownIds.has(pid) || shelvedIds.has(pid)) continue;
      const seen = new Set([run.id]);
      let parent = byId.get(pid);
      while (parent && !seen.has(parent.id) && !shownIds.has(parent.id) && !shelvedIds.has(parent.id)) {
        seen.add(parent.id);
        if (!rowless(parent)) shelvedIds.add(parent.id);
        parent = byId.get(sidebarParentId(parent));
      }
    }
    applyExpandedForks(id => shelvedIds.has(id), run => shelvedIds.add(run.id), id => shelvedIds.delete(id));
    settledCount = shelvedIds.size;
  }
  for (const thread of q ? [] : threads.filter(rests)) {
    settledCount++;
    if (!shelfDrawn) continue;
    const below = settled.findIndex(run => (settledAt[run.id] ?? runActivity(run, now)) < thread.mtime * 1000);
    settled.splice(below === -1 ? settled.length : below, 0, thread);
  }
  const heldCount = shown.filter(run => heldOpen.has(run.id)).length;
  const visibleCount = shown.length + listedThreads.length;
  // Below the title matches, the runs found by what is inside them. A run
  // already listed by its title stays there, once, on top.
  if (q !== listedQuery) insideLimit = 0;
  const insideOptions = {
    computers,
    known: { has: id => byId.has(id) && !rowless(byId.get(id)) && matchesStructured(byId.get(id)) },
    // A loose title match moves here when a later page finds it inside the run.
    exclude: { has: id => shownIds.has(id) && (insideIds.has(id) || !textQuery || queryRank(byId.get(id), textQuery) === 0) },
  };
  const inside = insideResult
    ? insideHits(insideResult, { ...insideOptions, limit: insideLimit || SIDEBAR_INSIDE_ROWS })
    : { hits: [], count: 0 };
  const retryInside = insideResult?.status === 'unavailable' && window.matchMedia(PHONE_MEDIA).matches;
  const insideShown = !!insideResult && (retryInside || insideResult.status === 'loading' || !!insideResult.indexing || inside.count > 0);
  const insideEntries = inside.hits.map(hit => [byId.get(hit.id), 0, false, hit]);
  const insideMore = Math.max(0, inside.count - insideEntries.length);
  const totalCount = runs.filter(run => !rowless(run)).length + threads.length;
  // The open run and ancestors kept for context aren't results. A matching
  // review or paired plan counts for the row it shares with its host.
  const contextRows = new Set(q || (tagged && activeViewId !== fallbackViewId()) ? shown : []);
  if (contextRows.size) for (const run of matched) contextRows.delete(rowFor(run));
  const resultCount = visibleCount - contextRows.size;
  $('count').textContent = !runsLoaded || (!source && notice) ? '' : q || tagged ? `${resultCount}/${totalCount}` : totalCount;
  const railCount = $('runs-rail-count');
  if (railCount) {
    const countText = runsLoaded && resultCount > 0 ? String(resultCount) : '';
    if (railCount.textContent !== countText) railCount.textContent = countText;
    railCount.hidden = !countText;
  }
  // A machine with no runs yet has nothing for a filter to hide.
  const noRuns = runsLoaded && !totalCount && (!q || (!source && notice));
  const waitingForThreads = source && (source.more || source.loading || source.error || source.warning);
  const noRunsHtml = source ? '<p>No ' + esc(source.label) + ' yet</p>' : notice ? `<p role="status">${esc(notice)}</p>`
    : typeof laptops !== 'undefined' && Array.isArray(laptops) && laptops.some(item => item.hidden) ? HIDDEN_LAPTOPS_EMPTY_HTML : NO_RUNS_HTML;
  // With every run settled or done, no filter is hiding one: the list is clear.
  // The open run's own rows are not work left in it, and neither is a thread.
  const cleared = runsLoaded && !q && shown.length === heldCount && settledCount + heldCount > 0
    && runs.every(restsOnShelf);
  const allSettled = cleared && !visibleCount;
  let emptyStateHtml = '';
  lastClearFiltersOpts = null;
  if (!waitingForThreads && noRuns) emptyStateHtml = noRunsHtml;
  else if (allSettled) emptyStateHtml = '<p>All settled</p>';
  else if (runsLoaded && !waitingForThreads && !resultCount && (q || tagged) && !insideShown) {
    emptyStateHtml = `<p>No runs match ${tagged ? 'these filters' : 'your search'}</p>`;
    // Clearing a view goes back to Active, so on Active itself it would do nothing.
    if (!tagged || activeViewId !== fallbackViewId()) {
      lastClearFiltersOpts = { clearSearch: !tagged, cleared: tagged ? 'Filters' : 'Search' };
      emptyStateHtml += `<button id="clear-filters" class="clear-filters" type="button" data-key="clear-filters">${tagged ? 'Clear filters' : 'Clear search'}</button>`;
    }
  }
  // Sorting compares each run many times, and reading its start time parses
  // ids. A plan and the builds it starts sort by when the plan began, so
  // Start work and the build's launch leave the row where it was.
  const memo = (times, read) => run => {
    if (!times.has(run.id)) times.set(run.id, read(run));
    return times.get(run.id);
  };
  const startedAt = memo(new Map(), run => run.thread?.started ?? runStarted(run, runs, byId));
  const createdAt = memo(new Map(), run => run.thread?.started ?? runCreated(run));
  const creationDirection = !q && sidebarSortBy === 'oldest' ? -1 : 1;
  const compareRunCreation = (a, b) => creationDirection * (startedAt(b) - startedAt(a))
    // two steps of one plan share its start, so their own launches decide
    || creationDirection * (createdAt(b) - createdAt(a))
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  // Only inside the run it started does a plan come first.
  const compareSiblings = (a, b) => (planHosts.has(b.id) - planHosts.has(a.id)) || compareRunCreation(a, b);
  const makeTrees = (list, compareRoots = compareRunCreation) => {
    const listIds = new Set(list.map(r => r.id));
    const kids = new Map();
    list.forEach(r => {
      const pid = sidebarParentId(r);
      if (pid && pid !== r.id && listIds.has(pid)) {
        if (!kids.has(pid)) kids.set(pid, []);
        kids.get(pid).push(r);
      }
    });
    kids.forEach((children, parentId) => {
      const parent = byId.get(parentId);
      // A plan's runs across repositories list in the order of its steps.
      const steps = isPlanGroupRoot(parent?.meta, parentId)
        ? new Map(parent.meta.runGroup.members.filter(member => member.runId).map(member => [member.runId, member.step ?? 1000]))
        : null;
      children.sort(steps ? (a, b) => ((steps.get(a.id) ?? 1000) - (steps.get(b.id) ?? 1000)) || compareSiblings(a, b) : compareSiblings);
    });
    const roots = list.filter(r => !listIds.has(sidebarParentId(r)));
    roots.sort(compareRoots);
    const trees = [], seen = new Set();
    const walkInto = (r, depth, into) => {
      if (seen.has(r.id)) return;
      seen.add(r.id);
      into.push([r, depth]);
      const children = kids.get(r.id) || [];
      // A plan's step that waits on another has no run yet, but lists in its
      // group all the same, in its step's place, saying what it waits on.
      const waiting = !q && isPlanGroupRoot(r.meta, r.id)
        ? r.meta.runGroup.members.filter(member => member.state === 'waiting')
        : [];
      if (!waiting.length) {
        children.forEach(k => walkInto(k, depth + 1, into));
        return;
      }
      const stepOf = new Map(r.meta.runGroup.members.filter(member => member.runId).map(member => [member.runId, member.step ?? 1000]));
      const rows = [...children.map(k => ({ step: stepOf.get(k.id) ?? 1000, run: k })),
        ...waiting.map(member => ({ step: member.step ?? 1000, member }))];
      // Children arrive in step order already; a stable sort slots each wait in.
      rows.sort((a, b) => a.step - b.step);
      rows.forEach(({ run, member }) => (run ? walkInto(run, depth + 1, into)
        : into.push([{ id: `${r.id}~step-${member.step}`, waitingStep: member, group: r.meta.runGroup, planId: r.id, owner: r.owner, originalId: r.originalId, meta: {}, mtime: r.mtime }, depth + 1])));
    };
    const markLast = tree => {
      if (tree.length > 1) tree[tree.length - 1].push(true);
    };
    roots.forEach(r => {
      const tree = [];
      walkInto(r, 0, tree);
      if (tree.length) { markLast(tree); trees.push(tree); }
    });
    list.forEach(r => {
      if (seen.has(r.id)) return;
      const tree = [];
      walkInto(r, 0, tree);
      if (tree.length) { markLast(tree); trees.push(tree); }
    });
    return trees;
  };
  // A tree is grouped by its root so a matching fork never becomes separated
  // from the parent that provides its stacked-branch context.
  const trees = source ? makeTrees(listedThreads, (a, b) => b.mtime - a.mtime)
    : makeTrees([...shown, ...listedThreads]);
  const treeTier = new Map(trees.map(tree => [tree, textQuery ? Math.min(...tree.map(([r]) => searchTier(r, textQuery))) : 0]));
  const needsYouFirst = !source && sidebarSortBy === 'needs-you';
  // While searching, the best-matching trees lead, grouped or not, and the
  // most recently active wins a tie: that is the run the searcher means.
  if (q) {
    const treeActivity = new Map(trees.map(tree => [tree, Math.max(...tree.map(([r]) => runActivity(r, now) || 0))]));
    trees.sort((a, b) => (treeTier.get(a) - treeTier.get(b)) || (treeActivity.get(b) - treeActivity.get(a)));
  } else if (needsYouFirst) {
    // A waiting fork brings its whole tree with it. Trees with no request
    // keep their newest-first order behind the ones the shortcut visits.
    const waiting = runsWaitingOnYou(shown, settledAt, now);
    const rank = new Map(waiting.map((run, index) => [run.id, index]));
    const first = new Map(trees.map(tree => [tree, Math.min(...tree.map(([run]) => rank.get(run.id) ?? rank.size))]));
    trees.sort((a, b) => first.get(a) - first.get(b));
  }
  const groupBy = source ? 'none' : ownerOf && !separatePeer && sidebarGroupBy === 'laptop' ? 'laptop'
    : typeof sidebarGroupBy !== 'undefined' && sidebarGroupBy === 'project' ? 'project' : 'none';
  const projectGroup = root => {
    const anchor = root.previewPlacement?.group;
    if (!anchor || runProjectPath(root)) return runProject(root);
    const known = byId.get(anchor);
    return known && !known.previewPlacement ? runProject(known) : { key: 'preview:' + anchor, label: 'Loading project…' };
  };
  const groupKey = root => groupBy === 'laptop' ? ownerOf(root).id : (groupBy === 'project' ? projectGroup(root).key : '');
  const priorityRoot = new Map();
  priorityGroups = new Map();
  priorityGroupOf = new Map();
  if (!source && !q && sidebarSortBy === 'priority') {
    const rank = new Map(priorityRunIds.map((id, index) => [id, index]));
    const position = tree => rank.get(tree[0][0].id) ?? rank.size;
    trees.sort((a, b) => position(a) - position(b));
    trees.forEach(tree => {
      const root = tree[0][0];
      if (root.owner || root.thread) return;
      const group = groupKey(root);
      if (!priorityGroups.has(group)) priorityGroups.set(group, []);
      priorityGroups.get(group).push(root.id);
      priorityGroupOf.set(root.id, group);
      tree.forEach(([r]) => priorityRoot.set(r.id, root.id));
    });
  }
  const childCounts = new Map();
  // Collapsed workers still count, so the tag names what its toggle reveals.
  for (const run of new Set([...shown, ...settled, ...runs.filter(run => collapsedIds.has(run.id) && !rowless(run))])) {
    if (planHosts.has(run.id)) continue;
    const parentId = ownParentId(run);
    childCounts.set(parentId, (childCounts.get(parentId) || 0) + 1);
  }
  const activeRunChanged = activeId !== (typeof lastActiveRunId === 'undefined' ? null : lastActiveRunId);
  if (typeof lastActiveRunId !== 'undefined') setLastActiveRunId(activeId);
  syncRunWarnings(activeId);
  renderedRunIds = new Set();
  renderedSettleActions = new Map();
  renderedLinkedTargets = new Map();
  closedGroupHeads.clear();
  const rowSlotData = new Map();
  const runlessRowHtml = (r, last, withProject) => (r.thread ? threadRowHtml(r, withProject, textQuery, now)
    : waitingStepRowHtml(r, last, withProject, ownerOf?.(r)));
  const renderRun = ([r, depth, last, hit], withProject = groupBy !== 'project', shelved = false) => {
    if (r.waitingStep || r.thread) return runlessRowHtml(r, last, withProject);
    renderedRunIds.add(r.id);
    const meta = r.meta || {};
    const title = sidebarRunTitle(r);
    const earlierTitle = earlierTitleText(r, textQuery);
    const { sidebar, badges, state: ownState } = presentRun(r);
    const reviews = meta.route === 'qa' ? reviewsForRun(r.id, runs, byId, reviewsByParent) : [];
    const reviewIds = new Set(reviews.map(review => review.id));
    const latestReview = reviews.at(-1);
    const reviewState = latestReview && presentRun(latestReview).state;
    // While a review runs, its state and agent session stand in for the row's.
    const reviewing = reviewState?.key === 'working';
    const state = reviewing ? reviewState : ownState;
    const reviewTag = reviewing || (isLocalReviewRun(meta) && state.key === 'working');
    const notReview = row => !reviewIds.has(row?.childRunId);
    // Work a plan started is its own run, linked as superseding the plan.
    const nForks = ((meta.relationshipChildren || []).filter(row => notReview(row) && !row?.planHandoff).length
      || (meta.forks || []).filter(notReview).length
      || (childCounts.get(r.id) || 0)) + startedPlanHosts.has(r.id);
    // the indent/connector is CSS-only — give AT a text equivalent
    const parentId = sidebarParentId(r);
    const parentRun = depth ? byId.get(parentId) : null;
    const role = depth && isOrchestrationWorker(meta) ? meta.orchestrationWorker?.role : null;
    const workerRole = Object.hasOwn(WORKER_ROLE_LABELS, role) ? role : null;
    // Under its plan, a step's run says which step it builds.
    const groupStep = depth && isPlanGroupRoot(parentRun?.meta, parentId) ? groupStepOf(meta, r.id) : null;
    const childKind = workerRole ? `${WORKER_ROLE_LABELS[workerRole]} worker` : groupStep ? `Step ${groupStep}` : isLocalReviewRun(meta) ? 'Review'
      : parentRun?.meta?.route === 'evals' ? 'Eval candidate'
      : planHosts.has(r.id) ? 'Plan' : 'Fork';
    const forkPrefix = depth ? `<span class="sr-only">${childKind} of ${esc((parentRun && parentRun.meta && parentRun.meta.title) || parentId)} — </span>` : '';
    const settledByHand = r.id in settledAt;
    const groupRoot = isPlanGroupRoot(meta, r.id);
    const groupRepos = groupRoot && meta.runGroup.repos > 1;
    // A step's run builds in its plan's project, which the plan's row names.
    const ownProject = !groupStep || parentRun.meta.runGroup.repos > 1;
    // A plan whose runs span repositories names how many, not its own project.
    // An Evals candidate under its parent is named by its model alone.
    const candidate = depth ? evalsCandidateLabel(r.id, parentRun?.meta) : '';
    const project = withProject && !candidate && ownProject ? (groupRepos ? { key: 'group', label: `${meta.runGroup.repos} repositories` } : runProject(r)) : null;
    const projectIcon = project && (groupRepos ? projectMonogramHtml('Plan') : isExternalReview(meta) ? EXTERNAL_REVIEW_ICON : isLocalReviewRun(meta) ? REVIEW_ICON : projectIconHtml(runProjectPath(r), project.label));
    const externalTag = isExternalReview(meta) ? EXTERNAL_REVIEW_TAG : '';
    const designTag = designTagHtml(meta);
    // The row is too narrow for both, and whose PR it is says more than the project.
    const reviewAuthor = externalReviewAuthor(meta);
    // dimmed because closing the toggle takes these rows away again
    const revealed = forcedIds.has(r.id) && restsOnShelf(r);
    // A settled row in the list, held there by the open run or the runs
    // beneath it, says so where a live row gives its state. A search result
    // and a row a fork toggle shows are listed for another reason, and keep it.
    const settledInList = !q && !shelved && !revealed && settledIds.has(r.id);
    // Settle / Unsettle live at the top of #run-menu; keep a non-interactive
    // swipe cue on live rows for the left-swipe gesture.
    const settleAction = settledByHand ? 'unsettle' : (shelved || settledInList ? null : 'settle');
    renderedSettleActions.set(r.id, settleAction);
    if (r.owner && r.originalId) renderedLinkedTargets.set(r.id, r);
    const swipeCue = settleAction === 'settle'
      ? swipeCueHtml('Settle')
      : '';
    const priorityRootId = !shelved && priorityRoot.get(r.id);
    // The reader is on this run already; opening it reports it read.
    const unread = sidebarRunUnread(r, runs, activeId, badges, reviewing);
    const planMatch = hit?.where === 'plan' && r.files?.some(file => file.path === PLANNING_PAGE)
      && (!isPlanTabHidden(meta) || isPlanRevealPending(meta));
    const forksLabel = `${nForks} fork${nForks > 1 ? 's' : ''}`;
    const forksOpen = expandedForkRuns.has(r.id);
    // A plan's group says how its runs are getting on in place of a fork count.
    const forkTag = !nForks || groupRoot ? ''
      : !q && (orchestrating(r.id) || startedPlanHosts.has(r.id)) ? `<button class="fork-tag fork-toggle" type="button" data-key="forks-${esc(r.id)}" data-run-id="${esc(r.id)}" aria-label="${forksLabel}" aria-expanded="${forksOpen}" title="${forksOpen ? 'Hide worker and settled forks' : 'Show all forks'}">⑂ ${nForks}</button>`
      : `<span class="fork-tag" aria-label="${forksLabel}">⑂ ${nForks}</span>`;
    const noteLabel = settledInList ? '' : runNoteLabel(meta.runNote);
    const openSteps = !shelved && !settledInList ? shownManualSteps(meta, r.files || []) : 0;
    const warning = runWarnings.get(r.id)?.message || '';
    const wait = !reviewing && state.key === 'working' && meta.taskWait;
    // Named by its job, as the chat's handoff badge names it; the title is the hover.
    const waitLabel = wait && JOB_VERBS[jobRole(wait.role)][0];
    const owner = ownerOf?.(r);
    const laptop = owner && !separatePeer ? laptopLabel(owner) : '';
    const runHref = id => (r.owner ? owner.href : '') + '#' + encodeURIComponent(id);
    const href = runHref(r.originalId || r.id);
    const waitTag = wait && wait.runId
      ? `<a class="state-tag state-working" data-part="state-tag" data-state="working" data-task-wait href="${esc(runHref(wait.runId))}" title="${esc(wait.title)}">${esc(waitLabel)}</a>`
      : '';
    const mergeReadyLabel = state.key === 'ready' && state.want === 'merge' ? state.detail : '';
    // A live run that waits on the reader leads its state with the Gate Orange
    // lamp; a top-level row also takes the warm tint and hairline, and a
    // nested child keeps the lamp alone.
    const sessionLamp = ['queued', 'paused'].includes(state.key) ? '' : sessionStatusHtml(reviewing ? latestReview.meta : meta);
    const needsYou = state.key === 'blocked' && !state.merged && !shelved && !settledInList && !reviewTag && !sessionLamp;
    // A project's chat works in no repo, so its row names the project instead.
    const projectName = !project ? '' : project.key !== 'other' ? project.label : (isProjectChat(meta) && meta.feature) || 'No project';
    rowSlotData.set(r.id, {
      id: r.id, title, state: state.key, stateLabel: waitLabel || mergeReadyLabel || stateText(state), stateDetail: state.detail || '',
      active: r.id === activeId, settled: shelved || settledInList, depth, workerRole, forks: nForks,
      project: projectName,
      questions: badges.questions || 0, attention: Boolean(badges.attention && !reviewing), unread,
      stale: Boolean(sidebar.stale), openSteps, warning, agent: meta.harness || '', href,
    });
    return `<div class="run${externalTag ? ' external-review' : ''}${depth ? ' fork-child' : ''}${workerRole ? ` worker-${workerRole}` : ''}${depth && planHosts.has(r.id) ? ' plan-child' : ''}${last ? ' fork-last' : ''}${revealed ? ' fork-revealed' : ''}${warning ? ' has-warning' : ''}${needsYou && !depth ? ' needs-you' : ''}${owner && !owner.current && isAsleep(owner) ? ' is-asleep' : ''}" data-id="${esc(r.id)}" data-part="run-row" data-state="${esc(state.key)}"${settleAction ? ` data-settle-action="${settleAction}"` : ''}${r.owner ? ` data-owner="${esc(r.owner)}" data-original="${esc(r.originalId)}"` : ''}${unread ? ' data-unread' : ''}${priorityRootId ? ` data-priority-root="${esc(priorityRootId)}"${depth ? '' : ' draggable="true"'}` : ''}>
      <div class="run-actions" data-part="run-actions">${swipeCue}<button type="button" class="run-options" data-key="options-${esc(r.id)}" aria-label="Actions for ${esc(title)}" aria-haspopup="menu" aria-controls="run-menu">${MORE_ICON}</button></div>
      ${project ? `<div class="run-project" data-part="run-project">${projectIcon}${externalTag}${designTag}<span class="run-project-name">${reviewAuthor ? `<span class="sr-only">by </span>${esc(reviewAuthor)}` : esc(projectName)}</span>${laptop}</div>` : externalTag ? `<div class="run-project" data-part="run-project">${EXTERNAL_REVIEW_ICON}${externalTag}<span class="run-project-name"><span class="sr-only">by </span>${esc(reviewAuthor)}</span>${laptop}</div>` : laptop ? `<div class="run-project" data-part="run-project">${laptop}</div>` : ''}
      <a class="run-link" href="${esc(href)}" data-id="${esc(r.id)}"${priorityRootId && !depth ? ' draggable="false"' : ''} title="${esc(workerRole ? `${childKind}: ${title}` : candidate ? `${candidate}: ${title}` : title)}"${r.id === activeId ? ' aria-current="page"' : ''}>
      <div class="name" data-part="run-title">${forkPrefix}${candidate ? `<span class="evals-candidate-tag">${highlightSearchMatch(candidate, textQuery)}</span>` : highlightSearchMatch(title, textQuery)}</div>
      </a>
      ${planMatch ? `<a class="run-where run-plan-link" data-part="run-where" data-key="plan-match-${esc(r.id)}" href="${esc(href)}/${PLANNING_PAGE}" aria-label="${esc(`Open plan for ${title}`)}">${whereHtml(hit, textQuery)}</a>`
        : hit || earlierTitle ? `<div class="run-where" data-part="run-where">${hit ? whereHtml(hit, textQuery) : highlightSearchMatch(earlierTitle, textQuery)}</div>` : ''}
      <div class="sub" data-part="run-meta"><span class="sub-tags">
        ${project ? '' : designTag}
        ${needsYou ? needsYouLampHtml(state) : sessionLamp}
        ${settledInList ? SETTLED_TAG : waitTag || runStateTagHtml(reviewTag ? { ...state, key: 'reviewing' } : state, mergeReadyLabel)}
        ${badges.questions && !state.countsQuestions ? `<span class="waiting-tag question-tag">${badges.questions} ${badges.questions === 1 ? 'question' : 'questions'}</span>` : ''}
        ${openSteps && !state.countsSteps ? `<span class="steps-tag">${openSteps} ${openSteps === 1 ? 'step' : 'steps'} left</span>` : ''}
        ${groupRoot && !settledInList ? `<span class="run-group-counts">${esc(groupCountsLabel(meta.runGroup))}</span>` : ''}
        ${groupStep ? `<span class="run-group-step">Step ${groupStep}</span>` : ''}
        ${prBadgeHtml(meta, textQuery)}
        ${unread ? '<span class="unread-tag"><span class="dot" aria-hidden="true"></span>Unread</span>' : ''}
        ${forkTag}
        ${deliveryTagHtml(meta, { linkLive: false, withPushed: false, files: r.files || [], working: state.key === 'working' })}
        ${sidebar.stale ? '<span class="stale-tag" aria-label="no recent activity">stale</span>' : ''}
        ${noteLabel ? `<span class="run-note-tag">${esc(noteLabel)}</span>` : ''}
        ${focusTagHtml(meta)}
        ${serversTaskTagHtml(meta)}
        ${evalsTagHtml(meta)}
      </span><span class="run-end">${runAgeHtml(r, now)}${harnessMarkHtml(meta)}</span></div>
      ${warning ? `<p class="run-warning">${esc(warning)}</p>` : ''}
    </div>`;
  };
  const signature = (activeViewId || '') + '|' + q;
  const previousSignature = typeof lastSearchSignature === 'undefined' ? null : lastSearchSignature;
  const searchChanged = !!signature && signature !== previousSignature;
  if (typeof lastSearchSignature !== 'undefined') setLastSearchSignature(signature || null);
  const listEl = $('list');
  const realDom = isRealListDom(listEl);
  const shelfTrees = () => {
    const settledOrder = new Map(settled.map((run, index) => [run.id, index]));
    return makeTrees(settled, () => 0).sort((a, b) => Math.min(...a.map(([r]) => settledOrder.get(r.id)))
      - Math.min(...b.map(([r]) => settledOrder.get(r.id))));
  };
  const queryChanged = q !== listedQuery;
  if (queryChanged) {
    listedQuery = q;
    listedRawQuery = rawQuery;
    searchLimit = SEARCH_PAGE;
  }
  // Trees stay whole, so a page can end a few rows over.
  let room = q ? searchLimit : Infinity;
  let waiting = 0;
  searchDrawn = 0;
  searchMatched = visibleCount;
  const pageOf = list => list.filter(tree => {
    if (room <= 0) {
      waiting += tree.length;
      return false;
    }
    room -= tree.length;
    searchDrawn += tree.length;
    return true;
  });
  const insideTitle = retryInside ? 'Could not search inside runs.' : insideResult && insideHeading(insideResult, inside.count);
  const insideMoreText = retryInside ? 'Retry' : insideMore ? moreText(insideMore) : '';
  const revealInside = async () => {
    if (retryInside) {
      retryContentSearch(textQuery, computers);
      renderList();
      return;
    }
    try {
      const fresh = await nextInsideHits(textQuery, insideOptions, inside.hits);
      if (textQuery !== contentQuery(parseSearchQuery($('search').value).text)) return;
      insideLimit = Math.max(insideLimit, inside.hits.length + fresh.length);
      renderList();
      const next = fresh[0] && $('list').querySelector(`.run-inside .run-link[data-id="${CSS.escape(fresh[0].id)}"]`);
      (next || $('search')).focus();
    } catch {
      showToast('Could not load more runs. Try again.');
    }
  };
  const insideClass = `run-inside${insideResult?.status === 'loading' ? ' is-pending' : ''}`;
  const insideHtml = () => (insideShown
    ? `<section class="${insideClass}" data-part="run-inside" aria-labelledby="run-inside-head"><p id="run-inside-head" class="run-inside-head">${esc(insideTitle)}</p><div class="run-inside-body">${insideEntries.map(entry => renderRun(entry, true)).join('')}</div><button type="button" class="search-more run-inside-more"${insideMoreText ? '' : ' hidden'}>${esc(insideMoreText)}</button></section>`
    : '');
  const searchMoreHtml = () => (waiting
    ? `<button id="search-more" class="search-more" type="button" data-key="search-more">Show ${Math.min(waiting, SEARCH_PAGE)} more</button>` : '');
  const orderGroups = () => {
    const groups = new Map();
    trees.forEach(tree => {
      const root = tree[0][0];
      const key = groupKey(root);
      if (!groups.has(key)) {
        const label = groupBy === 'laptop' ? ownerOf(root).name : projectGroup(root).label;
        groups.set(key, { key, label, path: groupBy === 'laptop' ? '' : runProjectPath(root), trees: [] });
      }
      groups.get(key).trees.push(tree);
    });
    const projectOrder = projectOrderKeys();
    // A search floats the group holding the best match to the top, and more
    // matches at that tier win a tie, instead of leaving it under every
    // project that merely matched the path. Without a query the order stands.
    const relevance = group => {
      const tiers = group.trees.map(tree => treeTier.get(tree));
      const best = Math.min(...tiers);
      return { best, hits: tiers.filter(tier => tier === best).length };
    };
    return [...groups.values()].sort((a, b) => {
      if (q) {
        const ar = relevance(a), br = relevance(b);
        if (ar.best !== br.best) return ar.best - br.best;
        if (ar.hits !== br.hits) return br.hits - ar.hits;
      }
      const ai = projectOrder.indexOf(a.key), bi = projectOrder.indexOf(b.key);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? Infinity : ai) - (bi === -1 ? Infinity : bi);
      return a.label.localeCompare(b.label);
    });
  };

  if (!realDom) {
    const shelf = settledShelfHtml(settled, shelfTrees, renderRun, settledCount + heldCount);
    const writeList = html => keepProjectIcons('#list', () => {
      listEl.innerHTML = (emptyStateHtml ? `<div id="filter-empty">${emptyStateHtml}</div>` : '') + html;
    });
    if (emptyStateHtml && !visibleCount) {
      writeList(shelf);
    } else if (groupBy === 'none') {
      writeList(pageOf(trees).flat().map(entry => renderRun(entry)).join('') + searchMoreHtml() + insideHtml() + shelf);
    } else {
      const ordered = orderGroups();
      const drawnGroups = [];
      const groupsHtml = ordered.map(group => {
        const storageKey = `${groupBy}:${group.key}`;
        const containsActive = group.trees.some(tree => tree.some(([r]) => r.id === activeId));
        if (!pendingScrollRestore?.preserveCollapsed && (searchChanged || (activeRunChanged && containsActive))) collapsedGroups[storageKey] = false;
        const collapsed = collapsedGroups[storageKey] === true;
        // A closed group draws no rows under a search, which leaves the page to
        // the groups below it.
        const groupTrees = q && collapsed ? [] : pageOf(group.trees);
        if (!groupTrees.length && !collapsed) return '';
        drawnGroups.push(group);
        const head = `<button class="run-group-head" type="button" data-group="${esc(storageKey)}" aria-expanded="${!collapsed}"><span class="chevron" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></span>${groupBy === 'project' ? projectIconHtml(group.path, group.label) : ''}<span class="run-group-label">${esc(group.label)}</span>${group.path ? unpushedMainHtml(group.path) : ''}</button>`;
        return `<section class="run-group" data-part="run-group">${head}<div class="run-group-body"${collapsed ? ' hidden' : ''}>${groupTrees.flat().map(entry => renderRun(entry)).join('')}</div></section>`;
      }).join('');
      writeList(groupsHtml + searchMoreHtml() + insideHtml() + shelf);
      saveCollapsedGroups();
      watchRepoSync(drawnGroups.map(group => group.path), renderList);
    }
    if (lastClearFiltersOpts) $('clear-filters').onclick = () => clearFilters(lastClearFiltersOpts);
    if (typeof mountSidebarHeadSlot === 'function') {
      mountSidebarHeadSlot({ runCount: runs.length, lowPower: typeof powerMode !== 'undefined' && powerMode === 'low' });
    }
    if (typeof themeComponent === 'function' && themeComponent('runRow') && typeof mountRunRowSlot === 'function') {
      // A plan's waiting step has no run behind it, so no theme row to mount.
      document.querySelectorAll('.run').forEach(el => rowSlotData.has(el.dataset.id) && mountRunRowSlot(el, rowSlotData.get(el.dataset.id)));
    }
    document.querySelectorAll('.run').forEach(el => {
      el.classList.toggle('active', el.dataset.id === activeId);
      el.onclick = event => openSidebarRow(el, event);
    });
    // Stop the click reaching .run's own onclick so it opens the PR, not the run.
    document.querySelectorAll('.pr-tag, a.pushed-tag').forEach(el => el.onclick = event => event.stopPropagation());
    document.querySelectorAll('.fork-toggle').forEach(el => el.onclick = event => {
      event.stopPropagation();
      const id = el.dataset.runId;
      if (!expandedForkRuns.delete(id)) expandedForkRuns.add(id);
      renderList();
    });
    const settledHead = $('settled-head');
    if (settledHead) settledHead.onclick = () => setSettledExpanded(!settledExpanded);
    const drawer = $('settled-drawer');
    if (drawer) {
      if (drawerScroll) $('settled-body').scrollTop = drawerScroll;
      $('settled-scrim').onclick = () => setSettledExpanded(false);
      drawer.onkeydown = event => {
        if (event.key !== 'Escape' || !settledExpanded) return;
        event.preventDefault();
        event.stopPropagation();
        setSettledExpanded(false);
        $('settled-head')?.focus();
      };
    }
    const settledMore = $('settled-more');
    if (settledMore) settledMore.onclick = () => {
      const firstNew = $('settled-body').querySelectorAll('.run-link').length;
      settledLimit = firstNew + SETTLED_PAGE;
      renderList();
      const rows = $('settled-body')?.querySelectorAll('.run-link');
      rows?.[firstNew]?.focus();
      announce(`${Math.min(settled.length, settledLimit)} of ${settled.length} settled runs shown`);
    };
    const insideButton = listEl.querySelector?.('.run-inside-more');
    if (insideButton) insideButton.onclick = revealInside;
    const searchMore = $('search-more');
    if (searchMore) searchMore.onclick = () => {
      const firstNew = searchDrawn;
      searchLimit = firstNew + SEARCH_PAGE;
      renderList();
      $('list').querySelectorAll('.run-link')[firstNew]?.focus();
      announce(`${searchDrawn} of ${searchMatched} matching runs shown`);
    };
    document.querySelectorAll('.run-group-head').forEach(el => el.onclick = () => {
      const collapsed = el.getAttribute('aria-expanded') === 'true';
      el.setAttribute('aria-expanded', String(!collapsed));
      el.parentElement.querySelector('.run-group-body').hidden = collapsed;
      collapsedGroups[el.dataset.group] = collapsed;
      saveCollapsedGroups();
      // A closed group drew no rows under a search, so opening it has to draw them.
      if (!collapsed || q) renderList();
    });
    restoreFocus(focus);
    return cleared;
  }

  // Real DOM incremental reconciliation path.
  const activeTheme = typeof paintedFunMode === 'function' ? (paintedFunMode() || '') : '';
  const hasRunRowTheme = typeof themeComponent === 'function' && Boolean(themeComponent('runRow'));
  const hasStatusLampTheme = typeof themeComponent === 'function' && Boolean(themeComponent('statusLamp'));
  const cfg = cachedConfigData();
  const cfgAccountsKey = cfg ? JSON.stringify([
    cfg.claudeAccounts || null, cfg.claudeAccountNames || null,
    cfg.agentAccounts || null, cfg.agentAccountNames || null,
  ]) : '';
  const activeThemeKey = `${activeTheme}|${hasRunRowTheme ? 1 : 0}|${hasStatusLampTheme ? 1 : 0}`;
  const globalContextKey = `${activeThemeKey}|${cfgAccountsKey}`;
  const docHasFocus = typeof document !== 'undefined' && document.hasFocus?.() ? 1 : 0;
  const pendingCreations = [];
  const liveRowKeys = new Set();
  const liveGroupKeys = new Set();

  const resolveRow = (entry, withProject, shelved) => {
    const [r, depth, last, hit] = entry;
    const cacheKey = `${shelved ? 'shelf' : hit ? 'inside' : 'main'}:${r.id}`;
    liveRowKeys.add(cacheKey);
    const cached = rowDomCache.get(cacheKey);
    if (r.waitingStep || r.thread) {
      const html = runlessRowHtml(r, last, withProject);
      if (cached && cached.html === html && cached.el) {
        return { cacheKey, r, el: cached.el, active: false };
      }
      const slot = { cacheKey, r, html, parentRun: null, latestReview: null, contextKey: '', nextAgeAt: Infinity, slotData: null, slotSig: '', active: false, shelved, cached, el: null };
      pendingCreations.push(slot);
      return slot;
    }
    const meta = r.meta || {};
    const parentId = sidebarParentId(r);
    const parentRun = depth ? byId.get(parentId) : null;
    const reviews = meta.route === 'qa' ? reviewsForRun(r.id, runs, byId, reviewsByParent) : [];
    const latestReview = reviews.at(-1) || null;
    const isActive = r.id === activeId;
    const forksOpen = expandedForkRuns.has(r.id);
    const revealed = forcedIds.has(r.id) && restsOnShelf(r);
    const settledByHand = r.id in settledAt;
    const settledInList = !q && !shelved && !revealed && settledIds.has(r.id);
    const priorityRootId = !shelved ? (priorityRoot.get(r.id) || '') : '';
    const canToggleForks = !q && (orchestrating(r.id) || startedPlanHosts.has(r.id));
    const warning = runWarnings.get(r.id)?.message || '';
    const iconState = withProject ? (projectIconState.get(runProjectPath(r)) || '') : '';
    const contextKey = `${globalContextKey}|${depth ? 1 : 0}|${last ? 1 : 0}|${withProject ? 1 : 0}|${shelved ? 1 : 0}|${isActive ? 1 : 0}|${isActive ? docHasFocus : ''}|${q}|${parentId || ''}|${planHosts.has(r.id) ? 1 : 0}|${startedPlanHosts.has(r.id) ? 1 : 0}|${childCounts.get(r.id) || 0}|${canToggleForks ? 1 : 0}|${forksOpen ? 1 : 0}|${settledByHand ? 1 : 0}|${settledInList ? 1 : 0}|${revealed ? 1 : 0}|${priorityRootId}|${warning}|${iconState}|${reviews.length}|${hit ? `${hit.where}:${hit.path || ''}` : ''}`;

    if (trustRunRefs && cached && cached.el && cached.runRef === r && cached.parentRef === parentRun
        && cached.reviewRef === latestReview && cached.contextKey === contextKey && now < cached.nextAgeAt) {
      renderedRunIds.add(r.id);
      const settleAction = settledByHand ? 'unsettle' : (shelved || settledInList ? null : 'settle');
      renderedSettleActions.set(r.id, settleAction);
      if (r.owner && r.originalId) renderedLinkedTargets.set(r.id, r);
      return { cacheKey, r, el: cached.el, active: isActive };
    }

    const html = renderRun(entry, withProject, shelved);
    const slotData = hasRunRowTheme ? rowSlotData.get(r.id) : null;
    const slotSig = slotData ? JSON.stringify(slotData) : '';
    const nextAgeAt = latestReview ? Math.min(nextRowExpiryAt(r, now), nextRowExpiryAt(latestReview, now)) : nextRowExpiryAt(r, now);
    if (cached && cached.el && cached.html === html && cached.themeKey === activeThemeKey && cached.slotSig === slotSig) {
      cached.runRef = r;
      cached.parentRef = parentRun;
      cached.reviewRef = latestReview;
      cached.contextKey = contextKey;
      cached.nextAgeAt = nextAgeAt;
      return { cacheKey, r, el: cached.el, active: isActive };
    }
    const slot = {
      cacheKey, r, html, parentRun, latestReview, contextKey, nextAgeAt,
      slotData, slotSig, active: isActive, shelved, cached, el: null,
    };
    pendingCreations.push(slot);
    return slot;
  };

  const batches = sidebarBatches({
    rows: byId, settledIds, trees, activeId, now, titleOf: sidebarRunTitle, redraw: renderList,
    groupKey, flat: !!q || needsYouFirst || sidebarSortBy === 'priority',
  });
  // Selection changes the visible row in a folded batch and the next link.
  if (hasRunBatch(activeId)) listFollowsOpenRun = true;
  const mainSlots = (section, withProject) => batches.slots(section,
    item => resolveRow(item, withProject, false), closedGroupHeads);
  let mainRowSlots = null;
  let groupDescriptors = null;

  if ((waitingForThreads || emptyStateHtml) && !visibleCount) {
    delete listEl.dataset.groupBy;
  } else if (groupBy === 'none') {
    delete listEl.dataset.groupBy;
    mainRowSlots = mainSlots(pageOf(trees), true);
  } else {
    listEl.dataset.groupBy = groupBy;
    const ordered = orderGroups();
    const drawnGroups = [];
    groupDescriptors = [];
    for (const group of ordered) {
      const storageKey = `${groupBy}:${group.key}`;
      const containsActive = group.trees.some(tree => tree.some(([r]) => r.id === activeId));
      if (!pendingScrollRestore?.preserveCollapsed && (searchChanged || (activeRunChanged && containsActive))) collapsedGroups[storageKey] = false;
      const collapsed = collapsedGroups[storageKey] === true;
      const groupTrees = collapsed ? [] : pageOf(group.trees);
      if (!groupTrees.length && !collapsed) continue;
      drawnGroups.push(group);
      liveGroupKeys.add(storageKey);
      const headInnerHtml = `<span class="chevron" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></span>${groupBy === 'project' ? projectIconHtml(group.path, group.label) : ''}<span class="run-group-label">${esc(group.label)}</span>${group.path ? unpushedMainHtml(group.path) : ''}`;
      let entry = groupDomCache.get(storageKey);
      if (!entry) {
        const section = document.createElement('section');
        section.className = 'run-group';
        section.dataset.part = 'run-group';
        const head = document.createElement('button');
        head.className = 'run-group-head';
        head.type = 'button';
        head.dataset.group = storageKey;
        const body = document.createElement('div');
        body.className = 'run-group-body';
        section.append(head, body);
        entry = { section, head, body, headInnerHtml: null };
        groupDomCache.set(storageKey, entry);
      }
      if (entry.headInnerHtml !== headInnerHtml) {
        const icons = collectPaintedIcons(entry.head);
        entry.head.innerHTML = headInnerHtml;
        restorePaintedIcons(entry.head, icons);
        entry.headInnerHtml = headInnerHtml;
      }
      const expandedStr = String(!collapsed);
      if (entry.head.getAttribute('aria-expanded') !== expandedStr) entry.head.setAttribute('aria-expanded', expandedStr);
      if (entry.body.hidden !== collapsed) entry.body.hidden = collapsed;
      if (collapsed) {
        for (const tree of group.trees) {
          for (const [run] of tree) closedGroupHeads.set(run.id, entry.head);
        }
      }
      const slots = mainSlots(groupTrees, false);
      groupDescriptors.push({ entry, slots });
    }
    saveCollapsedGroups();
    watchRepoSync(drawnGroups.map(group => group.path), renderList);
  }

  batches.finish();

  // Settled shelf slots (reuses the same batched parser when rows change).
  lastSettledTotal = settledCount;
  const shelfTotalCount = settledCount + heldCount;
  const shelfActive = Boolean(shelfTotalCount && shelfDrawn);
  let shelfRowSlots = null;
  let shelfMoreCount = 0;
  if (shelfActive) {
    const page = [];
    for (const tree of shelfTrees()) {
      if (page.length >= settledLimit) break;
      page.push(...tree);
    }
    shelfMoreCount = settled.length - page.length;
    shelfRowSlots = page.map(row => resolveRow(row, true, true));
  }

  const insideSlots = insideShown ? insideEntries.map(entry => resolveRow(entry, true, false)) : [];

  const settling = leavingRunId || swipedAway.size;
  const canAnchorList = !settling && !searchChanged && !queryChanged
    && lastListGroupBy === groupBy && lastListSortBy === sidebarSortBy;
  const listAnchor = canAnchorList ? captureScrollAnchor(listEl) : null;
  const drawerAnimating = Boolean(shelfDrawerEl?.classList.contains('is-opening')
    || shelfDrawerEl?.classList.contains('is-closing'));
  const drawerAnchor = !settling && shelfActive && !drawerAnimating && shelfDrawerBodyEl?.isConnected
    ? captureScrollAnchor(shelfDrawerBodyEl) : null;
  lastListGroupBy = groupBy;
  lastListSortBy = sidebarSortBy;

  if (pendingCreations.length) {
    if (!htmlTemplateEl) htmlTemplateEl = document.createElement('template');
    htmlTemplateEl.innerHTML = pendingCreations.map(slot => slot.html).join('');
    const created = [...htmlTemplateEl.content.children];
    for (let i = 0; i < pendingCreations.length; i++) {
      const slot = pendingCreations[i];
      const el = created[i];
      if (!el) continue;
      if (!slot.r.waitingStep) el.classList.toggle('active', slot.active);
      if (slot.cached?.el) {
        const icons = collectPaintedIcons(slot.cached.el);
        restorePaintedIcons(el, icons);
        onRowRemoved?.(slot.cached.el);
      }
      if (hasRunRowTheme && slot.slotData && typeof mountRunRowSlot === 'function') {
        mountRunRowSlot(el, slot.slotData);
      }
      onRowInserted?.(el, slot.shelved);
      rowDomCache.set(slot.cacheKey, {
        el,
        html: slot.html,
        runRef: slot.r,
        parentRef: slot.parentRun,
        reviewRef: slot.latestReview,
        contextKey: slot.contextKey,
        nextAgeAt: slot.nextAgeAt,
        themeKey: activeThemeKey,
        slotSig: slot.slotSig,
      });
      slot.el = el;
    }
  }

  const syncReusedActive = slot => {
    if (slot.heading) return slot.el;
    if (slot.member || slot.el?.hasAttribute('data-in-batch')) slot.el.toggleAttribute('data-in-batch', !!slot.member);
    slot.el?.toggleAttribute('data-search-context', contextRows.has(slot.r));
    if (slot.el && !slot.r.waitingStep && slot.el.classList.contains('active') !== slot.active) {
      slot.el.classList.toggle('active', slot.active);
    }
    return slot.el;
  };

  const desiredListChildren = [];
  if (emptyStateHtml) {
    if (!filterEmptyEl) {
      filterEmptyEl = document.createElement('div');
      filterEmptyEl.id = 'filter-empty';
    }
    if (filterEmptyEl.innerHTML !== emptyStateHtml) filterEmptyEl.innerHTML = emptyStateHtml;
    desiredListChildren.push(filterEmptyEl);
  }
  if (groupDescriptors) {
    for (const desc of groupDescriptors) {
      reconcileChildren(desc.entry.body, desc.slots.map(syncReusedActive).filter(Boolean));
      desiredListChildren.push(desc.entry.section);
    }
  } else if (mainRowSlots) {
    for (const slot of mainRowSlots) {
      const el = syncReusedActive(slot);
      if (el) desiredListChildren.push(el);
    }
  }

  if (waiting > 0) {
    if (!searchMoreEl) {
      searchMoreEl = htmlToElement('<button id="search-more" class="search-more" type="button" data-key="search-more"></button>');
    }
    const label = `Show ${Math.min(waiting, SEARCH_PAGE)} more`;
    if (searchMoreEl.textContent !== label) searchMoreEl.textContent = label;
    desiredListChildren.push(searchMoreEl);
  }

  if (insideShown) {
    if (!insideSectionEl) {
      insideSectionEl = htmlToElement('<section data-part="run-inside" aria-labelledby="run-inside-head"><p id="run-inside-head" class="run-inside-head"></p><div class="run-inside-body"></div><button type="button" class="search-more run-inside-more"></button></section>');
    }
    const [headEl, bodyEl, moreEl] = insideSectionEl.children;
    if (insideSectionEl.className !== insideClass) insideSectionEl.className = insideClass;
    if (headEl.textContent !== insideTitle) headEl.textContent = insideTitle;
    reconcileChildren(bodyEl, insideSlots.map(syncReusedActive).filter(Boolean));
    moreEl.onclick = revealInside;
    if (moreEl.hidden !== !insideMoreText) moreEl.hidden = !insideMoreText;
    if (moreEl.textContent !== insideMoreText) moreEl.textContent = insideMoreText;
    desiredListChildren.push(insideSectionEl);
  }

  if (shelfTotalCount > 0) {
    if (!shelfHeadingEl) {
      shelfHeadingEl = htmlToElement('<h2 id="settled-shelf" class="settled-heading" data-part="settled-shelf"><button id="settled-head" type="button" data-key="settled-toggle" aria-expanded="false" aria-controls="settled-body"><span class="chevron" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></span>Settled <span class="settled-count"></span></button></h2>');
    }
    const headBtn = shelfHeadingEl.firstElementChild;
    const countSpan = headBtn?.querySelector('.settled-count');
    const expStr = String(settledExpanded);
    if (headBtn && headBtn.getAttribute('aria-expanded') !== expStr) headBtn.setAttribute('aria-expanded', expStr);
    const countStr = `(${shelfTotalCount})`;
    if (countSpan && countSpan.textContent !== countStr) countSpan.textContent = countStr;

    if (!shelfActive) {
      if (!shelfClosedBodyEl) {
        shelfClosedBodyEl = htmlToElement('<div id="settled-body" role="group" aria-labelledby="settled-head" hidden></div>');
      }
      desiredListChildren.push(shelfHeadingEl, shelfClosedBodyEl);
    } else {
      const motionClass = shelfMotion ? (shelfMotion.dir === 'open' ? ' is-opening' : ' is-closing') : '';
      const scrimClass = `settled-scrim${motionClass}`;
      const drawerClass = `settled-drawer${motionClass}`;
      const scrimClassChanged = !shelfScrimEl || shelfScrimEl.className !== scrimClass;
      const drawerClassChanged = !shelfDrawerEl || shelfDrawerEl.className !== drawerClass;
      if (!shelfScrimEl) {
        shelfScrimEl = htmlToElement(`<div id="settled-scrim" class="${scrimClass}" aria-hidden="true"></div>`);
      } else if (scrimClassChanged) {
        shelfScrimEl.className = scrimClass;
      }
      if (!shelfDrawerEl) {
        shelfDrawerEl = htmlToElement(`<div id="settled-drawer" class="${drawerClass}" data-part="settled-drawer"></div>`);
      } else if (drawerClassChanged) {
        shelfDrawerEl.className = drawerClass;
      }
      if (!shelfDrawerBodyEl) shelfDrawerBodyEl = htmlToElement('<div id="settled-body" role="group" aria-labelledby="settled-head"></div>');
      const delay = shelfMotion ? `-${shelfMotion.elapsed}ms` : '';
      for (const [el, changed] of [[shelfScrimEl, scrimClassChanged], [shelfDrawerEl, drawerClassChanged]]) {
        if (!delay) {
          if (el.style.getPropertyValue('--drawer-t')) el.style.removeProperty('--drawer-t');
        } else if (changed || !el.isConnected) {
          el.style.setProperty('--drawer-t', delay);
        }
      }
      const drawerBodyChildren = shelfRowSlots.map(syncReusedActive).filter(Boolean);
      if (shelfMoreCount > 0) {
        if (!shelfMoreEl) shelfMoreEl = htmlToElement('<button id="settled-more" class="settled-more" type="button" data-key="settled-more"></button>');
        const moreLabel = `Show ${Math.min(shelfMoreCount, SETTLED_PAGE)} more`;
        if (shelfMoreEl.textContent !== moreLabel) shelfMoreEl.textContent = moreLabel;
        drawerBodyChildren.push(shelfMoreEl);
      }
      reconcileChildren(shelfDrawerBodyEl, drawerBodyChildren);
      reconcileChildren(shelfDrawerEl, [shelfHeadingEl, shelfDrawerBodyEl]);
      desiredListChildren.push(shelfScrimEl, shelfDrawerEl);
    }
  }

  if (waitingForThreads) {
    const footer = listEl.querySelector('.thread-page') || document.createElement('div');
    footer.className = 'thread-page';
    const plugin = source.retryLabel && globalThis.ORC_APP_PLUGINS?.plugins?.find(p => p.id === source.plugin);
    const issue = source.error || source.warning;
    const canLoadMore = source.more && !source.error && !source.loading;
    let content = '';
    if (source.loading) content = `<span role="status">${esc(source.loadingLabel || 'Loading more…')}</span>`;
    else if (issue) content = `<span role="status">${esc(issue)}</span><button type="button" class="clear-filters">${sidebarPluginIcon(plugin, 18)}${esc(source.retryLabel || 'Retry')}</button>`;
    if (canLoadMore) content += '<button type="button" class="search-more">Show more</button>';
    if (footer.innerHTML !== content) footer.innerHTML = content;
    desiredListChildren.push(footer);
    if (canLoadMore) {
      requestAnimationFrame(() => {
        // A collapsed shelf can keep the list short for the entire history.
        if (activeThreadSource() === source && (q || (!settledCount && nearEndOfList()))) source.loadMore();
      });
    }
  }
  reconcileChildren(listEl, desiredListChildren);
  // The scrim blocks the pointer. Keep Tab and assistive technology out of
  // the same covered rows, including ones inserted by a refresh.
  holdInert('settled-drawer', shelfActive ? desiredListChildren.filter(el => el !== shelfScrimEl && el !== shelfDrawerEl) : []);
  let skipRevealThisPass = false;
  if (pendingScrollRestore) {
    if (pendingScrollRestore.until === null) pendingScrollRestore.until = Date.now() + LATE_ANCHOR_MS;
    skipRevealThisPass = pendingScrollRestore.skipReveal;
    if (shelfActive && shelfDrawerBodyEl) {
      applyAnchoredPosition(shelfDrawerBodyEl, pendingScrollRestore.drawerAnchor, pendingScrollRestore.drawerScroll);
    }
    const anchored = applyAnchoredPosition(listEl, pendingScrollRestore.anchor, pendingScrollRestore.scrollTop);
    if (anchored && pendingScrollRestore.anchor?.id) {
      keptRow = { id: pendingScrollRestore.anchor.id, scroller: listEl };
    }
  } else {
    if (shelfActive && drawerScroll && shelfDrawerBodyEl && shelfDrawerBodyEl.scrollTop !== drawerScroll) {
      shelfDrawerBodyEl.scrollTop = drawerScroll;
    }
    restoreScrollAnchor(shelfDrawerBodyEl, drawerAnchor);
    restoreScrollAnchor(listEl, listAnchor);
    // New search words list new results, so they start from the top. A row still
    // held after its run opened must let go, or it pulls the list back down.
    if (queryChanged) {
      cancelRevealAlign();
      if (listEl.scrollTop > 0) listEl.scrollTop = 0;
    }
  }

  for (const [key, entry] of rowDomCache) {
    if (!liveRowKeys.has(key)) {
      onRowRemoved?.(entry.el);
      rowDomCache.delete(key);
    }
  }
  for (const key of groupDomCache.keys()) {
    if (!liveGroupKeys.has(key)) groupDomCache.delete(key);
  }

  if (typeof mountSidebarHeadSlot === 'function') {
    mountSidebarHeadSlot({ runCount: runs.length, lowPower: typeof powerMode !== 'undefined' && powerMode === 'low' });
  }
  onListReconciled?.();
  if (!focusedBefore || !focusedBefore.isConnected || document.activeElement !== focusedBefore) {
    restoreFocus(focus);
  }
  if (typeof syncSearchFilterPicker === 'function' && searchFilterPickerOpen && searchFilterState?.kind !== 'age') {
    syncSearchFilterPicker({ announceChange: false, preserveActive: true });
  }
  revealOpenRunRow(revealPending, revealPendingInsets, { instant: skipRevealThisPass });
  onRowsDrawn?.(pendingCreations.map(slot => slot.el));
  return cleared;
}
let searchAnnounceTimer;
// Content matches arrive after the title matches drawn from memory.
onContentResults(term => { if (term === contentQuery(parseSearchQuery($('search').value).text)) renderList(); });
// A top-level row drags its whole tree, and the drop lands above or below the
// tree under the pointer. Only a tree in the dragged run's own group accepts it.
function priorityDropAt(element, clientY) {
  const target = element?.closest?.('.run[data-priority-root]');
  if (!priorityDragId || !target) return null;
  const rootId = target.dataset.priorityRoot;
  if (!priorityGroupOf.has(priorityDragId) || priorityGroupOf.get(rootId) !== priorityGroupOf.get(priorityDragId)) return null;
  const rows = [...$('list').querySelectorAll('.run[data-priority-root]')].filter(row => row.dataset.priorityRoot === rootId);
  const top = rows[0].getBoundingClientRect().top;
  const bottom = rows.at(-1).getBoundingClientRect().bottom;
  const after = clientY > (top + bottom) / 2;
  return { rootId, after, row: after ? rows.at(-1) : rows[0] };
}
function clearPriorityDrop() {
  $('list').querySelectorAll('.run.drop-before, .run.drop-after').forEach(row => row.classList.remove('drop-before', 'drop-after'));
}
export const canDragPriority = row => row?.getAttribute('draggable') === 'true' && priorityGroupOf.has(row.dataset.id);
export function startPriorityDrag(row) {
  priorityDragId = row.dataset.id;
  row.classList.add('dragging');
}
export function markPriorityDrop(element, clientY) {
  const drop = priorityDropAt(element, clientY);
  if (priorityDragId) clearPriorityDrop();
  drop?.row.classList.add(drop.after ? 'drop-after' : 'drop-before');
  return drop;
}
export function dropPriorityDrag(element, clientY) {
  const drop = priorityDropAt(element, clientY);
  const id = priorityDragId;
  const without = drop && priorityGroups.get(priorityGroupOf.get(id)).filter(other => other !== id);
  endPriorityDrag();
  if (drop && drop.rootId !== id) movePriorityRoot(id, without.indexOf(drop.rootId) + (drop.after ? 1 : 0));
  return drop;
}
export function endPriorityDrag() {
  priorityDragId = null;
  clearPriorityDrop();
  $('list').querySelectorAll('.run.dragging').forEach(row => row.classList.remove('dragging'));
  if (listRenderPending && !listPress.held) renderList();
}
// The content box narrows when the scrollbar appears, so this also fires when
// a scroller starts or stops overflowing. The open drawer scrolls in place of
// the list, and every render draws a new one.
const gutterSize = new ResizeObserver(entries => {
  for (const { target } of entries) target.style.setProperty('--list-gutter', `${target.offsetWidth - target.clientWidth}px`);
  trimArrivalSpace();
  // The sidebar opening from collapsed gives the list its first layout.
  if (revealPending) revealOpenRunRow(revealPending);
});
gutterSize.observe($('list'));
let gutterDrawer = null;
// The closed shelf lies over the foot of the list's frame, and every render
// draws a new one. The list reads this height to end where the shelf begins.
const shelfSize = new ResizeObserver(([entry]) => {
  $('list').style.setProperty('--settled-shelf-height', `${entry.target.offsetHeight}px`);
});
// A row's tags stay on one line. They are drawn most needed first, so when the
// row is too narrow the ones that run past its edge drop whole, from the end,
// and the line's hover title names them. The run's state never drops; on a row
// too narrow for it alone it shortens instead. A PR you searched for by number
// keeps that number, and the state shortens beside it. The tag line's width
// comes from the row, not its tags, so hiding one never makes the observer
// below fire again.
export function fitRunTagsBatch(lines) {
  const restoreNumber = tag => {
    if (tag.dataset?.prNumber && tag.lastChild.data === 'PR') tag.lastChild.data = tag.dataset.prNumber;
  };
  const items = [];
  for (const line of lines) {
    if (!line) continue;
    const tags = [...line.children];
    for (const tag of tags) {
      tag.classList.remove('tag-dropped', 'tag-squeezed');
      restoreNumber(tag);
    }
    line.removeAttribute('title');
    items.push({ line, tags });
  }
  // Phone rows wrap. Keep the PR link and fork controls on the next line.
  if (typeof matchMedia === 'function' && matchMedia(PHONE_MEDIA).matches) return;
  const results = [];
  for (const { line, tags } of items) {
    // A hidden sidebar or drawer measures nothing; it fits again once shown.
    if (!line.clientWidth) continue;
    const edge = line.getBoundingClientRect().right + 0.5;
    const state = tags.findIndex(tag => tag.classList.contains('state-tag'));
    const first = tags.findIndex((tag, i) => i > state && tag.getBoundingClientRect().right > edge);
    const stateSqueezed = state >= 0 && tags[state].getBoundingClientRect().right > edge;
    const found = first < 0 ? -1 : tags.findIndex((tag, i) => i >= first && tag.dataset?.prFound != null);
    results.push({ line, tags, state, first, stateSqueezed, found, edge });
  }
  // Only a number that would drop the link needs a second, batched measurement.
  const crowded = results.filter(row => row.found < 0 && row.tags[row.first]?.dataset?.prNumber);
  for (const row of crowded) row.tags[row.first].lastChild.data = 'PR';
  for (const row of crowded) {
    row.first = row.tags.findIndex((tag, i) => i >= row.first && tag.getBoundingClientRect().right > row.edge);
  }
  for (const { line, tags, state, first, stateSqueezed, found } of results) {
    if (first >= 0) {
      const dropped = found < 0 ? tags.slice(first) : tags.filter((_, i) => i > state && i !== found);
      for (const tag of dropped) {
        tag.classList.add('tag-dropped');
        restoreNumber(tag);
      }
      // The fork count reads "⑂ 2", so a tag without words gives its label instead.
      const names = dropped.map(tag => {
        if (tag.dataset?.prNumber) return tag.dataset.prNumber;
        const text = tag.textContent.replace(/\s+/g, ' ').trim();
        return /\p{L}/u.test(text) ? text : tag.getAttribute('aria-label') || '';
      }).filter(Boolean);
      if (names.length) line.title = `Also: ${names.join(', ')}`;
    }
    if (stateSqueezed || (found >= 0 && state >= 0)) tags[state].classList.add('tag-squeezed');
  }
}
export function fitRunTags(line) {
  fitRunTagsBatch([line]);
}
const visibleTagLines = new Set();
const pendingTagLines = new Set();
let tagLinesRaf = 0;
function flushTagLinesFit() {
  tagLinesRaf = 0;
  const lines = [...pendingTagLines].filter(line => line.isConnected);
  pendingTagLines.clear();
  if (lines.length) fitRunTagsBatch(lines);
}
const tagLineSize = new ResizeObserver(entries => {
  for (const entry of entries) pendingTagLines.add(entry.target);
  if (!tagLinesRaf) tagLinesRaf = requestAnimationFrame(flushTagLinesFit);
});
const listTagObserver = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        visibleTagLines.add(entry.target);
        tagLineSize.observe(entry.target);
      } else {
        visibleTagLines.delete(entry.target);
        pendingTagLines.delete(entry.target);
        tagLineSize.unobserve(entry.target);
      }
    }
  }, { root: $('list'), rootMargin: '200px 0px' })
  : null;
const fitVisibleRunTags = () => {
  fitRunTagsBatch([
    ...visibleTagLines,
    ...($('settled-body')?.querySelectorAll('.run .sub-tags') || []),
  ]);
};
// A web font that arrives late widens every tag without resizing the line.
document.fonts?.ready.then(() => {
  fitVisibleRunTags();
});

let observedShelfEl = null;
onRowInserted = (el, shelved) => {
  const line = el.querySelector?.('.sub-tags');
  if (!line) return;
  if (shelved || !listTagObserver) tagLineSize.observe(line);
  else listTagObserver.observe(line);
};
onRowRemoved = el => {
  const line = el?.querySelector?.('.sub-tags');
  if (!line) return;
  listTagObserver?.unobserve(line);
  tagLineSize.unobserve(line);
  visibleTagLines.delete(line);
  pendingTagLines.delete(line);
};
// A row drawn again starts with every tag showing. The observers only fit it a
// few frames later, so fit the rows in view now, before their tags are painted
// over the age.
onRowsDrawn = rows => fitRunTagsBatch(rows.filter(row => {
  const box = row?.getBoundingClientRect();
  return box && box.bottom > 0 && box.top < innerHeight;
}).map(row => row.querySelector('.sub-tags')));
onListReconciled = () => {
  const list = $('list');
  const shelf = list.querySelector(':scope > .settled-heading');
  if (shelf !== observedShelfEl) {
    shelfSize.disconnect();
    observedShelfEl = shelf;
    if (shelf) shelfSize.observe(shelf, { box: 'border-box' });
  }
  const drawer = list.querySelector(':scope > .settled-drawer > #settled-body');
  if (drawer !== gutterDrawer) {
    if (gutterDrawer) gutterSize.unobserve(gutterDrawer);
    gutterDrawer = drawer;
    if (drawer) gutterSize.observe(drawer);
  }
};

function markSidebarRunRead(id, { redraw = true } = {}) {
  const opening = id && (typeof runById === 'function' ? runById(id) : runs.find(r => r.id === id));
  if (!opening?.meta?.unread) return;
  if (typeof clearFailedRead === 'function') clearFailedRead(opening.id);
  if (typeof markRunRead === 'function') markRunRead(opening, { redraw });
}

function openLinkedRow(row, event) {
  event.preventDefault();
  const destination = event.target.closest('.run-plan-link, [data-task-wait]');
  const hash = destination?.hash || '#' + encodeURIComponent(row.dataset.original);
  const { owner, original } = row.dataset;
  if (destination || !laptops.length || isAsleep(laptops.find(item => item.id === owner))) {
    return visitLinkedRun(owner, original, hash);
  }
  if (openingLinkedRow) return;
  const controller = new AbortController();
  const previous = document.activeElement;
  openingLinkedRow = true;
  highlightSidebarRow(row);
  // Keep the old frame visible, but never let typing reach the previous run.
  holdInert('combined-run', [document.body]);
  const done = () => {
    if (!openingLinkedRow) return;
    openingLinkedRow = false;
    clearTimeout(timeout);
    window.removeEventListener('pagehide', done);
    window.removeEventListener('keydown', escape, true);
    holdInert('combined-run');
    renderList();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  };
  const cancel = () => {
    controller.abort();
    done();
  };
  const escape = event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    cancel();
  };
  const timeout = setTimeout(() => {
    cancel();
    showToast('Couldn’t open that run. Check the computer and try again.');
  }, 15000);
  window.addEventListener('keydown', escape, true);
  window.addEventListener('pagehide', done);
  visitLinkedRun(owner, original, hash, null, controller.signal).then(navigating => {
    if (!navigating && !controller.signal.aborted) done();
  });
}

function visitLinkedRun(owner, id, hash, request, signal) {
  const list = captureSidebarSwitchState();
  if (signal) list.preview = sidebarPreview(owner, rowDomCache.values(), settledAt, list.group === 'project');
  return openLaptop(owner, hash || '#' + encodeURIComponent(id), { ...request, id, list }, undefined, signal);
}

window.addEventListener('hashchange', () => {
  for (const link of document.querySelectorAll('.run-thread .run-link[href^="#"]')) {
    if (link.hash === location.hash) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
});

function openSidebarRow(row, event) {
  if (row.classList?.contains('run-thread')) {
    if (row.querySelector('.run-link')?.hash) setSidebarOpen(false);
    return;
  }
  if (row.dataset.owner) return openLinkedRow(row, event);
  const planLink = event?.target?.closest?.('.run-plan-link, [data-task-wait]');
  if (planLink && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
  // A waiting step opens its plan until the step has a run of its own.
  const opens = row.dataset.opens || row.dataset.id;
  setFocusRunDestination(document.body.classList.contains('sidebar-open'));
  const selectedRunId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  const alreadySelected = opens === selectedRunId;
  setSidebarOpen(false);
  if (focusRunDestination && (planLink ? location.hash === planLink.hash : alreadySelected)) {
    event.preventDefault();
    setFocusRunDestination(false);
    markSidebarRunRead(opens, { redraw: true });
    $('title').focus();
    return;
  }
  if (planLink) {
    markSidebarRunRead(opens, { redraw: false });
    return;
  }
  // Keep Run Control when switching runs from that tab.
  const keepControl = !alreadySelected && location.hash.slice(1).split('/').slice(1).join('/') === CONTROL_KEY;
  if (keepControl) event.preventDefault();
  else if (openSameRunPlan(opens)) {
    event.preventDefault();
    markSidebarRunRead(opens, { redraw: true });
    return;
  }
  followSidebarHash('#' + encodeURIComponent(opens) + (keepControl ? `/${CONTROL_KEY}` : ''), event);
  markSidebarRunRead(opens, { redraw: true });
}

for (const type of ['pointerenter', 'focusin']) {
  $('list').addEventListener(type, event => {
    const row = event.target instanceof Element ? event.target.closest('.run[data-owner]') : null;
    if (row) warmLaptop(row.dataset.owner, row.dataset.original);
  }, true);
}

$('list').addEventListener('orc:settle-swipe-start', () => { listSwipes++; });
$('list').addEventListener('orc:settle-swipe', async ({ detail: { id, row } }) => {
  if (id && row.dataset.archiveKey) {
    activeThreadSource()?.archive?.(id, row.dataset.archiveKey);
    await returnSettleSwipe(row);
  } else if (id && row.dataset.owner) {
    actOnLinkedRun(id, { settle: 'settle' });
    await returnSettleSwipe(row);
  } else if (id) await settleSwiped(id, row);
  listSwipes--;
  if (listRenderPending && !listPress.held) renderList();
});

$('list').addEventListener('click', async event => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (target.closest('.run-options, .batch-options')) return;
  if (target.closest('.pr-tag, a.pushed-tag')) {
    event.stopPropagation();
    return;
  }
  const forkToggle = target.closest('.fork-toggle');
  if (forkToggle) {
    event.stopPropagation();
    const id = forkToggle.dataset.runId;
    if (!expandedForkRuns.delete(id)) expandedForkRuns.add(id);
    renderList();
    return;
  }
  const batch = target.closest('[data-batch-toggle], [data-decision]');
  if (batch) {
    const { batchToggle, decision } = batch.dataset;
    if (decision) {
      setFocusRunDestination(true);
      setSidebarOpen(false);
      followSidebarHash('#' + encodeURIComponent(decision) + '/' + batch.dataset.page, event);
      markSidebarRunRead(decision, { redraw: true });
    } else {
      collapsedGroups[batchToggle] = batch.getAttribute('aria-expanded') === 'true';
      saveCollapsedGroups();
      renderList();
    }
    return;
  }
  const groupHead = target.closest('.run-group-head');
  if (groupHead) {
    const collapsed = groupHead.getAttribute('aria-expanded') === 'true';
    groupHead.setAttribute('aria-expanded', String(!collapsed));
    groupHead.parentElement.querySelector('.run-group-body').hidden = collapsed;
    collapsedGroups[groupHead.dataset.group] = collapsed;
    saveCollapsedGroups();
    if (!collapsed || listedQuery) renderList();
    return;
  }
  if (target.closest('#settled-head')) {
    setSettledExpanded(!settledExpanded);
    return;
  }
  if (target.closest('#settled-scrim')) {
    setSettledExpanded(false);
    return;
  }
  if (target.closest('#settled-more')) {
    const firstNew = $('settled-body').querySelectorAll('.run-link').length;
    settledLimit = firstNew + SETTLED_PAGE;
    renderList();
    focusRunLink($('settled-body')?.querySelectorAll('.run-link')?.[firstNew]);
    announce(`${Math.min(lastSettledTotal, settledLimit)} of ${lastSettledTotal} settled runs shown`);
    return;
  }
  if (target.closest('.thread-page button')) {
    const source = activeThreadSource();
    if (target.closest('.clear-filters')) source?.retry();
    else source?.loadMore();
    return;
  }
  if (target.closest('#search-more')) {
    const firstNew = searchDrawn;
    searchLimit = firstNew + SEARCH_PAGE;
    renderList();
    focusRunLink($('list').querySelectorAll('.run-link')[firstNew]);
    announce(`${searchDrawn} of ${searchMatched} matching runs shown`);
    return;
  }
  if (target.closest('#clear-filters')) {
    if (lastClearFiltersOpts) clearFilters(lastClearFiltersOpts);
    return;
  }
  const row = target.closest('.run');
  if (!row) return;
  const link = target.closest('a[href]') || row.querySelector('.run-link');
  if (link && wantsNewWindow(event)) {
    event.preventDefault();
    openInNewWindow(link.href);
    return;
  }
  openSidebarRow(row, event);
});

$('list').addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !settledExpanded) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target?.closest('#settled-drawer')) return;
  event.preventDefault();
  event.stopPropagation();
  setSettledExpanded(false);
  $('settled-head')?.focus();
});
// The browser's own drag, which a finger starts by holding a run down.
// row-drag.js moves runs for a mouse.
$('list').addEventListener('dragstart', event => {
  const row = event.target.closest?.('.run');
  if (!canDragPriority(row)) return;
  startPriorityDrag(row);
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', row.dataset.id);
});
$('list').addEventListener('dragover', event => {
  if (!markPriorityDrop(event.target, event.clientY)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
});
$('list').addEventListener('dragleave', event => {
  if (priorityDragId && !$('list').contains(event.relatedTarget)) clearPriorityDrop();
});
$('list').addEventListener('drop', event => {
  if (dropPriorityDrag(event.target, event.clientY)) event.preventDefault();
});
$('list').addEventListener('dragend', endPriorityDrag);

// ---- keyboard flow through the list ----
// Draws a search still waiting on its pause, so a key that acts on the
// results acts on what was typed.
function flushSearchRender() {
  if (searchRenderTimer === undefined) return;
  cancelSearchPause();
  renderList();
}
// Keyboard navigation follows the visible list, never the one under the scrim.
function listRunLinks() {
  const scope = $('settled-drawer') || $('list');
  return [...scope.querySelectorAll('.run .run-link')].filter(link => !link.closest('[hidden]'));
}
function focusRunLink(link) {
  if (!link) return;
  // Native focus centers even a slightly clipped title. Move only far enough
  // to see the whole row, including its project and status.
  link.focus({ preventScroll: true });
  revealOpenRunRow(link.closest('.run').dataset.id, null, { instant: true });
}

// ---- search filter picker ----
function searchInnerInput() {
  const host = $('search');
  return host?.shadowRoot?.querySelector?.('input') || null;
}
function searchCaretPos() {
  const input = searchInnerInput();
  const value = $('search')?.value || '';
  if (input && typeof input.selectionStart === 'number') return input.selectionStart;
  return value.length;
}
function setSearchCaret(caret) {
  const input = searchInnerInput();
  if (!input) return $('search').focus();
  input.focus();
  input.setSelectionRange(caret, caret);
  // WebKit moves the caret without scrolling an appended filter into sight.
  if (caret === input.value.length) input.scrollLeft = input.scrollWidth;
}
function setSearchActiveDescendant(input, optionEl) {
  if (!input) return;
  if ('ariaActiveDescendantElement' in input) {
    input.ariaActiveDescendantElement = optionEl || null;
  }
}
function setSearchComboboxExpanded(open) {
  const input = searchInnerInput();
  if (!input) return;
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-haspopup', 'listbox');
  input.setAttribute('aria-controls', 'search-filter-list');
  input.setAttribute('aria-expanded', String(Boolean(open)));
  if (!open) setSearchActiveDescendant(input, null);
}
function searchFilterDismissKey(token) {
  return `${token.kind}:${token.start}:${token.raw}`;
}
function closeSearchFilterPicker({ restoreList = true } = {}) {
  const picker = $('search-filter-picker');
  const list = $('list');
  clearTimeout(searchFilterAnnounceTimer);
  const wasOpen = searchFilterPickerOpen;
  // Dismissing an untouched shortcut should leave the original search intact.
  if (pendingSearchFilter && $('search').value === pendingSearchFilter.preview) {
    $('search').value = pendingSearchFilter.before;
    syncSearchActions();
  }
  pendingSearchFilter = null;
  searchFilterPickerOpen = false;
  searchFilterState = null;
  searchFilterActiveIndex = 0;
  if (picker) picker.hidden = true;
  if (list && restoreList) list.hidden = false;
  setSearchComboboxExpanded(false);
  return wasOpen;
}
function updateSearchFilterActive(nextIndex, { announceOption = false, scroll = true } = {}) {
  const listEl = $('search-filter-list');
  const options = searchFilterState?.options || [];
  if (!listEl || !options.length) {
    setSearchActiveDescendant(searchInnerInput(), null);
    return;
  }
  const wrapped = ((nextIndex % options.length) + options.length) % options.length;
  searchFilterActiveIndex = wrapped;
  const nodes = [...listEl.querySelectorAll('.search-filter-option')];
  let activeNode = null;
  nodes.forEach((node, index) => {
    const selected = index === wrapped;
    node.setAttribute('aria-selected', String(selected));
    if (selected) activeNode = node;
  });
  setSearchActiveDescendant(searchInnerInput(), activeNode);
  if (scroll && activeNode?.scrollIntoView) activeNode.scrollIntoView({ block: 'nearest' });
  if (announceOption) {
    clearTimeout(searchFilterAnnounceTimer);
    const opt = options[wrapped];
    announce(`${opt.announceText}, ${wrapped + 1} of ${options.length}`);
  }
}
function renderSearchFilterPicker({ kind, token, options, announceChange = false, preserveActive = false }) {
  const picker = $('search-filter-picker');
  const headEl = $('search-filter-head');
  const listEl = $('search-filter-list');
  const emptyEl = $('search-filter-empty');
  const runList = $('list');
  const scopeNote = $('search-scope');
  if (!picker || !headEl || !listEl || !emptyEl) return;

  const [heading, emptyText] = {
    project: ['Projects', 'No matching projects'],
    age: ['Age', 'No matching age filters'],
    model: ['Models', token.value ? 'No matching models' : 'No models recorded for these runs'],
  }[kind];
  const prevKey = preserveActive && searchFilterState?.options?.[searchFilterActiveIndex]?.key;

  headEl.textContent = heading;
  listEl.setAttribute('aria-label', heading);
  if (options.length) {
    const keptIdx = prevKey ? options.findIndex(opt => opt.key === prevKey) : -1;
    searchFilterActiveIndex = keptIdx >= 0 ? keptIdx : 0;
    const html = options.map((opt, index) => {
      const icon = kind === 'project' ? projectIconHtml(opt.path, opt.label)
        : kind === 'model' ? `<span class="harness-mark" aria-hidden="true">${harnessMark(modelAgent(opt.id))?.[1] || ''}</span>` : '';
      const sub = opt.sub ? `<span class="search-filter-sub">${esc(opt.sub)}</span>` : '';
      return `<div class="search-filter-option" role="option" id="search-filter-opt-${index}" data-kind="${esc(kind)}" data-index="${index}" aria-selected="${index === searchFilterActiveIndex}">${icon}<span class="search-filter-label">${esc(opt.label)}</span>${sub}</div>`;
    }).join('');
    keepProjectIcons('#search-filter-list', () => { listEl.innerHTML = html; });
    listEl.hidden = false;
    emptyEl.hidden = true;
    emptyEl.textContent = '';
  } else {
    searchFilterActiveIndex = 0;
    listEl.innerHTML = '';
    listEl.hidden = true;
    emptyEl.textContent = emptyText;
    emptyEl.hidden = false;
  }

  searchFilterState = { kind, token, options, heading, emptyText };
  searchFilterPickerOpen = true;
  picker.hidden = false;
  if (runList) runList.hidden = true;
  if (scopeNote) scopeNote.hidden = true;
  setSearchComboboxExpanded(true);
  const activeNode = options.length ? listEl.querySelector(`#search-filter-opt-${searchFilterActiveIndex}`) : null;
  setSearchActiveDescendant(searchInnerInput(), activeNode);

  if (announceChange) {
    clearTimeout(searchFilterAnnounceTimer);
    searchFilterAnnounceTimer = setTimeout(() => {
      if (!searchFilterPickerOpen || !searchFilterState) return;
      if (!searchFilterState.options.length) {
        announce(searchFilterState.emptyText);
      } else {
        const opt = searchFilterState.options[searchFilterActiveIndex];
        announce(`${searchFilterState.heading}: ${searchFilterState.options.length} ${searchFilterState.options.length === 1 ? 'match' : 'matches'}. ${opt.announceText}`);
      }
    }, 150);
  }
}
function syncSearchFilterPicker({ announceChange = false, preserveActive = false, requireFocus = false } = {}) {
  const picker = $('search-filter-picker');
  if (!picker) return false;
  const searchEl = $('search');
  const inner = searchInnerInput();
  if (requireFocus && document.activeElement !== searchEl && document.activeElement !== inner) return false;
  const raw = searchEl?.value || '';
  const token = activeFilterToken(raw, searchCaretPos());
  if (!token) {
    searchFilterDismissed = null;
    if (closeSearchFilterPicker({ restoreList: true })) renderList();
    return false;
  }
  const dismissKey = searchFilterDismissKey(token);
  if (searchFilterDismissed === dismissKey) {
    if (closeSearchFilterPicker({ restoreList: true })) renderList();
    return false;
  }
  if (searchFilterDismissed && searchFilterDismissed !== dismissKey) searchFilterDismissed = null;
  const options = token.kind === 'project' ? buildProjectOptions(runs, token.value, { runProjectPath, runProject })
    : token.kind === 'model' ? buildModelOptions(linkedSidebar(runs, settledAt).runs, token.value)
    : buildAgeOptions(token.value);
  const changed = !searchFilterPickerOpen
    || searchFilterState?.kind !== token.kind
    || searchFilterState?.token?.value !== token.value
    || searchFilterState?.options?.length !== options.length;
  renderSearchFilterPicker({
    kind: token.kind,
    token,
    options,
    announceChange: announceChange && changed,
    preserveActive,
  });
  return true;
}
function applySearchFilterOption(index) {
  if (!searchFilterPickerOpen || !searchFilterState) return false;
  const opt = searchFilterState.options[index];
  if (!opt) return false;
  const searchEl = $('search');
  const { value, caret } = replaceFilterToken(searchEl.value || '', searchFilterState.token, opt.completion);
  searchEl.value = value;
  searchFilterDismissed = null;
  syncSearchActions();
  cancelSearchPause();
  closeSearchFilterPicker({ restoreList: true });
  renderList();
  announce(`${opt.announceText} selected`);
  setSearchCaret(caret);
  return true;
}

const searchFilterListEl = $('search-filter-list');
if (searchFilterListEl) {
  // Keep focus in #search and don't let a results refresh replace the pressed option.
  // Cancel mousedown, not pointerdown: touch WebKit would drop the click too.
  searchFilterListEl.addEventListener('pointerdown', e => {
    if (!e.target.closest?.('.search-filter-option')) return;
    holdListForPress(e);
  });
  searchFilterListEl.addEventListener('mousedown', e => {
    if (e.target.closest?.('.search-filter-option')) e.preventDefault();
  });
  searchFilterListEl.addEventListener('pointermove', e => {
    const optEl = e.target.closest?.('.search-filter-option');
    if (!optEl || !searchFilterPickerOpen) return;
    const idx = Number(optEl.dataset.index);
    if (Number.isInteger(idx) && idx !== searchFilterActiveIndex) {
      updateSearchFilterActive(idx, { announceOption: false, scroll: false });
    }
  });
  searchFilterListEl.addEventListener('click', e => {
    const optEl = e.target.closest?.('.search-filter-option');
    if (!optEl) return;
    const idx = Number(optEl.dataset.index);
    if (Number.isInteger(idx)) applySearchFilterOption(idx);
  });
}

// ---- search input (free text and structured filters) ----
// The shell owns the clear ×: Chromium (Chrome, Edge) draws the native one only
// while the field is focused or hovered, and Firefox never draws it.
const searchChrome = document.createElement('style');
searchChrome.textContent = `
  input::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; display: none; }
  input { padding-inline: var(--search-start, 14px) var(--search-end, 36px); }
`;
$('search').shadowRoot.append(searchChrome);
// Search rests as a button in #sidebar-head. Opening it swaps the New run
// row below into the full-width search field; closed, the field stays out of
// the Tab order and New run stays reachable.
function setSearchOpen(open) {
  if (searchWrap.hasAttribute('data-search-open') === open) return;
  searchWrap.toggleAttribute('data-search-open', open);
  $('search-open').setAttribute('aria-expanded', String(open));
  // The choices follow a press on a shortcut, so fetch their styles now.
  if (open) loadStyle('/search-filter-picker.css');
  if (open) {
    $('search').removeAttribute('aria-hidden');
    $('new-btn').setAttribute('aria-hidden', 'true');
  } else {
    $('search').setAttribute('aria-hidden', 'true');
    $('new-btn').removeAttribute('aria-hidden');
  }
  searchInnerInput().tabIndex = open ? 0 : -1;
  $('new-btn').tabIndex = open ? -1 : 0;
}
export function openSearch({ select = false } = {}) {
  setSearchOpen(true);
  focusPhonePrompt($('search'));
  if (select) searchInnerInput().select();   // <orc-input> forwards focus but not select
}
function closeSearch({ pointer = false } = {}) {
  setSearchOpen(false);
  // Only a key press shows the focus ring on the icon it lands on.
  const focus = { focusVisible: !pointer };
  if ($('search').value) clearSearch(focus);
  else searchControl().focus(focus);
}
const inSearchControls = node => Boolean(node && (searchWrap.contains(node) || $('filter-menu').contains(node)));
// An empty search closes once focus or a press leaves the search controls. A
// run held under the pointer waits for its release, so the list never moves mid-press.
function closeIdleSearch() {
  if (!$('search').value && !listPress.held && !inSearchControls(document.activeElement)) setSearchOpen(false);
}
const searchWrap = $('search-wrap');
searchInnerInput().tabIndex = -1;
$('search').addEventListener('focus', () => setSearchOpen(true));
$('search-open').addEventListener('mousedown', e => { if (searchWrap.hasAttribute('data-search-open')) e.preventDefault(); });
$('search-open').addEventListener('click', e => {
  if (searchWrap.hasAttribute('data-search-open')) closeSearch({ pointer: e.detail > 0 });
  else openSearch();
});
// WebKit gives a pressed button or link no focus, so a press on the search
// controls blurs the field without leaving search.
let searchBarPressed = false;
document.addEventListener('pointerdown', e => {
  searchBarPressed = inSearchControls(e.target) || $('search-open').contains(e.target);
  if (!searchBarPressed) setTimeout(closeIdleSearch);
}, true);
document.addEventListener('keydown', () => { searchBarPressed = false; }, true);
document.addEventListener('focusin', closeIdleSearch);
searchWrap.addEventListener('focusout', () => { if (!searchBarPressed) setTimeout(closeIdleSearch); });
function labelSearchBar() {
  const search = hintedLabel('Search runs', shortcutHint('search'));
  $('search-open').setAttribute('aria-label', search);
  $('search-open').title = search;
  const key = shortcutHint('new-conversation');
  $('new-btn').title = hintedLabel('New run', key);
  $('new-btn-key').textContent = key || '';
  $('new-btn-key').hidden = !key;
}
labelSearchBar();
window.addEventListener('orc:shortcuts-changed', labelSearchBar);
setSearchComboboxExpanded(false);
const searchRefine = $('search-refine');
function syncSearchActions() {
  const value = $('search').value;
  if (value) setSearchOpen(true);
  const query = parseSearchQuery(value);
  for (const button of searchRefine.querySelectorAll('button')) button.hidden = Boolean(query[button.dataset.filter]);
  searchRefine.hidden = Boolean(activeThreadSource() || !searchRefine.querySelector('button:not([hidden])')
    || query.tokens.some(token => token.quoted && !token.closed));
}
searchRefine.addEventListener('mousedown', e => e.preventDefault());
searchRefine.addEventListener('click', e => {
  const kind = e.target.closest('button')?.dataset.filter;
  if (!kind) return;
  const search = $('search');
  const before = search.value;
  const preview = `${before}${before && !/\s$/.test(before) ? ' ' : ''}${kind}:`;
  pendingSearchFilter = { before, preview };
  searchFilterDismissed = null;
  search.value = preview;
  setSearchCaret(preview.length);
  search.dispatchEvent(new Event('input'));
});
const clearSearch = focus => clearFilters({ clearSearch: true, cleared: 'Search', focus });
// The list waits for a pause in typing; clearing the field draws at once.
$('search').oninput = event => {
  cancelPendingScrollRestore();
  syncSearchActions();
  cancelSearchPause();
  const pickerOpen = syncSearchFilterPicker({ announceChange: true });
  if ($('search').value.trim()) searchRenderTimer = setTimeout(flushSearchRender, searchPause(event));
  else {
    lastSearchEdit = undefined;
    renderList();
  }
  clearTimeout(searchAnnounceTimer);
  if (!pickerOpen) searchAnnounceTimer = setTimeout(() => announce(searchShownText()), 500);
};
$('search').addEventListener('click', () => { syncSearchFilterPicker({ announceChange: false, preserveActive: true }); });
$('search').addEventListener('keyup', e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
    syncSearchFilterPicker({ announceChange: false, preserveActive: true });
  }
});
$('search').addEventListener('blur', () => {
  if (!searchFilterPickerOpen) return;
  closeSearchFilterPicker({ restoreList: true });
  renderList();
});
$('search-clear').addEventListener('mousedown', e => e.preventDefault());
$('search-clear').addEventListener('click', e => closeSearch({ pointer: e.detail > 0 }));
// Escape clears the same way in every browser, then closes an empty search. The
// next one falls through so the phone sidebar can still close.
$('search').addEventListener('keydown', e => {
  if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (searchFilterPickerOpen) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      updateSearchFilterActive(searchFilterActiveIndex + (e.key === 'ArrowDown' ? 1 : -1), { announceOption: true });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (searchFilterState?.options?.length) applySearchFilterOption(searchFilterActiveIndex);
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (searchFilterState?.token) searchFilterDismissed = searchFilterDismissKey(searchFilterState.token);
      closeSearchFilterPicker({ restoreList: true });
      renderList();
      return;
    }
  }
  // Down moves into the results, and Enter opens the top one.
  if (e.key === 'ArrowDown' || e.key === 'Enter') {
    flushSearchRender();
    const first = listRunLinks().find(link => !link.closest('[data-search-context]'));
    if (!first) return;
    e.preventDefault();
    if (e.key === 'Enter') first.click();
    else focusRunLink(first);
    return;
  }
  if (e.key !== 'Escape') return;
  e.preventDefault();
  e.stopPropagation();
  if ($('search').value) clearSearch();
  else closeSearch();
});
// Up and Down move from row to row past each row's own buttons; Up from the
// first row goes back to the search field. Enter on a row's link opens it.
$('list').addEventListener('keydown', e => {
  if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.target.id === 'settled-head' && e.key === 'ArrowDown' && settledExpanded) {
    e.preventDefault();
    focusRunLink(listRunLinks()[0]);
    return;
  }
  const row = e.target.closest?.('.run');
  if (!row) return;
  const drawer = row.closest('#settled-body');
  const links = listRunLinks();
  const at = links.indexOf(row.querySelector('.run-link'));
  if (at === -1) return;
  e.preventDefault();
  const next = links[at + (e.key === 'ArrowDown' ? 1 : -1)];
  if (next) focusRunLink(next);
  else if (e.key === 'ArrowUp') (drawer ? $('settled-head') : $('search')).focus();
});
// The next or previous run as listed, from anywhere. Without the open run in
// the list, next starts at the top and previous at the bottom.
document.addEventListener('keydown', e => {
  const down = shortcutMatches('next-run', e);
  if (!down && !shortcutMatches('previous-run', e)) return;
  e.preventDefault();
  openAdjacentRun(down);
});
export function openAdjacentRun(down) {
  flushSearchRender();
  const activeId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  const source = activeThreadSource();
  const activeRow = [...$('list').querySelectorAll('.run')].find(row =>
    source ? row.querySelector('.run-link')?.hash === location.hash : row.dataset.id === activeId);
  const links = listRunLinks()
    .filter(link => source || !link.closest('.run-thread'));
  const at = links.findIndex(link => link.closest('.run') === activeRow);
  const next = at === -1 ? links.at(down ? 0 : -1) : links[at + (down ? 1 : -1)];
  if (!next) return false;
  next.click();
  return true;
}
function setSidebarGroupBy(value) {
  cancelPendingScrollRestore();
  setSidebarGroupByState(Object.hasOwn(GROUP_LABELS, value) ? value : 'none');
  setLastSearchSignature(null);
  try { localStorage.setItem('orcSidebarGroupBy', sidebarGroupBy); } catch (e) {}
  renderList();
  announce(`group by ${GROUP_LABELS[sidebarGroupBy].toLowerCase()}`);
}
function setSidebarSortBy(value) {
  if (!Object.hasOwn(SORT_LABELS, value)) return;
  cancelPendingScrollRestore();
  sidebarSortBy = value;
  try { localStorage.setItem(SIDEBAR_SORT_KEY, sidebarSortBy); } catch (e) {}
  renderList();
  announce(`sort by ${SORT_LABELS[sidebarSortBy].toLowerCase()}`);
}
// Value options for the Custom and saved-view condition editor.
const FILTER_VALUES = {
  'session-status': () => ['offline', 'idle', 'running'],
  conversation: () => ['open', 'closed'],
  done: () => ['true', 'false'],
  settled: () => ['true', 'false'],
  attention: () => ['true', 'false'],
  outcome: () => ['answered'],
  status: () => ['running', 'awaiting-gate', 'escalated', 'merging', 'merging-to-parent', 'complete', 'merged', 'merged-to-parent', 'cancelled'],
  phase: () => ['launching', 'clarification', 'plan', 'build', 'verify', 'ship', 'grilling', 'review', 'mvp', 'qa', 'recap', 'present', 'done'],
  repo: () => [...new Set(runs.map(r =>
    ((r.meta || {}).mainRepoPath || (r.meta || {}).repoPath || '').split('/').pop().toLowerCase()
  ).filter(Boolean))].sort(),
  forks: () => ['true', 'false'],
  queue: () => ['true', 'false'],
  model: () => ['claude', 'codex', ...knownHarnesses().map(harness => harness.id)],
  // The features runs belong to; the server names each run's feature.
  feature: () => [...new Set(runs.map(r => (r.meta || {}).feature).filter(Boolean))].sort(),
};
const AGENT_LABELS = { claude: 'Claude Code', codex: 'Codex' };
const filterValueLabel = (key, value) => key === 'model' ? AGENT_LABELS[value] || harnessMark(value)?.[0] || 'Unknown agent'
  : key === 'outcome' && value === 'answered' ? 'Answered' : value;
const CONDITION_FIELDS = [
  { key: 'session-status', label: 'session status' }, { key: 'done', label: 'done' }, { key: 'settled', label: 'settled' }, { key: 'conversation', label: 'conversation' },
  { key: 'attention', label: 'needs attention' },
  { key: 'outcome', label: 'outcome' },
  { key: 'status', label: 'status' }, { key: 'phase', label: 'phase' },
  { key: 'repo', label: 'project' }, { key: 'feature', label: 'feature' }, { key: 'forks', label: 'has forks' },
  { key: 'queue', label: 'in merge queue' },
  { key: 'model', label: 'agent' },
];
export const VIEW_DELETE_ICON = '<svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';

const filterMenu = $('filter-menu');
function fitPhoneFilterMenu() {
  if (!window.matchMedia(PHONE_MEDIA).matches) {
    filterMenu.style.removeProperty('--orc-menu-max-height');
    return;
  }
  const viewport = window.visualViewport;
  const bottom = (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight);
  const safeBottom = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
  const available = bottom - filterMenu.getBoundingClientRect().bottom - safeBottom - 12;
  filterMenu.style.setProperty('--orc-menu-max-height', `${Math.max(44, available)}px`);
}
filterMenu.addEventListener('open', fitPhoneFilterMenu);
window.addEventListener('resize', () => { if (filterMenu.open) fitPhoneFilterMenu(); });
window.visualViewport?.addEventListener('resize', () => { if (filterMenu.open) fitPhoneFilterMenu(); });
function updateFilterBtn() {
  const active = filterViews.find(v => v.id === activeViewId) || null;
  const isCustom = activeViewId === CUSTOM_VIEW_ID;
  const parts = [active ? active.name : isCustom ? 'Custom' : ''].filter(Boolean);
  filterMenu.classList.toggle('active', parts.length > 0);
  filterMenu.querySelector('.filter-dot').hidden = !parts.length;
  const label = parts.length ? `Filter: ${parts.join(', ')}` : 'Filter, group, and sort runs';
  labelMenuTrigger(filterMenu, label);
}
function orderItemHtml(kind, value, selected, label) {
  return `<button type="button" role="menuitemradio" aria-checked="${selected === value}" data-${kind}="${value}">${label}</button>`;
}
// A menu option with one always-visible side button, like Project's gear.
function itemWithActionHtml(item, action) {
  return `<div class="view-row">${item}<span class="view-actions pinned-action">${action}</span></div>`;
}
const GROUP_ORDER_ACTIONS = {
  project: { attr: 'data-project-order', label: 'Project order' },
};
function groupByItemHtml(value) {
  const picked = sidebarGroupBy === 'laptop' && !laptops.length ? 'none' : sidebarGroupBy;
  const item = orderItemHtml('group', value, picked, GROUP_LABELS[value]);
  const action = GROUP_ORDER_ACTIONS[value];
  if (!action) return item;
  return itemWithActionHtml(item,
    `<button type="button" role="menuitem" ${action.attr} aria-label="${action.label}" title="${action.label}">${GEAR_ICON}</button>`);
}
const INFO_ICON = '<svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm16-40a8,8,0,0,1-8,8,16,16,0,0,1-16-16V128a8,8,0,0,1,0-16,16,16,0,0,1,16,16v40A8,8,0,0,1,144,176ZM112,84a12,12,0,1,1,12,12A12,12,0,0,1,112,84Z"/></svg>';
// Priority's order only picks the next run to start under Queue mode; the
// list itself reorders either way, so the note says both.
function sortByItemHtml([value, label]) {
  const item = orderItemHtml('sort', value, sidebarSortBy, label);
  if (value !== 'priority') return item;
  return itemWithActionHtml(item,
    `<button type="button" role="menuitem" data-priority-info aria-label="About Priority" aria-describedby="priority-info-note">${INFO_ICON}</button>`
    + '<span id="priority-info-note" class="menu-note" role="tooltip" popover="manual">'
    + 'Drag runs to set their order. Orc only uses this order to pick which run starts next when <b>Queue mode</b> is on in Settings.</span>');
}
function renderFilterMenu() {
  hideMenuNote();
  const rows = filterViews.map(v => `<div class="view-row">
      <button type="button" role="menuitemradio" aria-checked="${v.id === activeViewId}" data-view="${esc(v.id)}">${esc(v.name)}</button>
      <span class="view-actions">
        <button type="button" role="menuitem" data-edit-view="${esc(v.id)}" aria-label="Edit view ${esc(v.name)}">${EDIT_ICON}</button>
      </span>
    </div>`).join('');
  $('filter-menu-items').innerHTML =
    '<div class="menu-label" id="filter-views-label">Filter</div>'
    + '<div role="group" aria-labelledby="filter-views-label">'
    + rows
    + `<button type="button" role="menuitemradio" aria-checked="${activeViewId === CUSTOM_VIEW_ID}" data-custom="1">Custom…</button>`
    + '</div>'
    + '<div class="menu-sep"></div>'
    + '<div class="menu-label" id="filter-groupby-label">Group by</div>'
    + '<div role="group" aria-labelledby="filter-groupby-label">' + Object.keys(GROUP_LABELS).filter(key => key !== 'laptop' || laptops.length).map(groupByItemHtml).join('') + '</div>'
    + '<button type="button" role="menuitem" data-group-runs="1">Group runs…</button>'
    + '<div class="menu-sep"></div>'
    + '<div class="menu-label" id="filter-sortby-label">Sort by</div>'
    + '<div role="group" aria-labelledby="filter-sortby-label">'
    + Object.entries(SORT_LABELS).map(sortByItemHtml).join('')
    + '</div>';
  // <orc-menu> counts its items on slotchange, and filling this slotted div
  // fires none, so its "No actions available" note would stay up under them.
  filterMenu.syncItems?.();
  // It also placed its panel before this 'open' handler filled the rows, so a
  // wider menu (a long view name) would keep the old left edge and run off a
  // phone's screen.
  filterMenu.floatingLayer?.update();
}
// Route changes close the overlay without pulling focus back to its trigger.
orcRegisterOverlayCloser('filter-menu', () => filterMenu.close('programmatic', false));
export function selectFilterView(id) {
  cancelPendingScrollRestore();
  activeViewId = id || fallbackViewId();
  saveActiveViewId();
  updateFilterBtn();
  renderList();
  const v = filterViews.find(x => x.id === activeViewId);
  announce(v ? `Filter: ${v.name} — ${$('count').textContent} runs shown` : `filters cleared — ${$('count').textContent} runs shown`);
}
export function selectProjectFilter(projectKey) {
  if (!projectKey) {
    selectFilterView(null);
    return;
  }
  const key = projectKey === 'other' ? '' : normPath(projectKey).toLowerCase();
  activateCustomFilter([[{ key: 'repo', op: 'is', value: key }]]);
  updateFilterBtn();
  renderList();
  announce(`Project filter applied — ${$('count').textContent} runs shown`);
}
function deleteFilterView(id) {
  const index = filterViews.findIndex(view => view.id === id);
  if (index === -1) return;
  const view = filterViews[index];
  const wasActive = activeViewId === id;
  const listed = () => filterViews.some(other => other.id === id);
  const change = edit => () => {
    edit();
    saveFilterViews();
    saveActiveViewId();
    updateFilterBtn();
    renderFilterMenu();
    renderList();
  };
  const remove = change(() => {
    filterViews.splice(filterViews.findIndex(other => other.id === id), 1);
    if (activeViewId === id) activeViewId = fallbackViewId();
  });
  remove();
  offerUndo({ key: `view:${id}`, title: `Deleted the view “${view.name}”`, back: `The view “${view.name}” is back`,
    stands: () => !listed(), canRedo: listed, redo: remove,
    undo: change(() => {
      filterViews.splice(Math.min(index, filterViews.length), 0, view);
      if (wasActive) activeViewId = id;
    }) });
}
filterMenu.addEventListener('open', renderFilterMenu);

// The note opens on hover and focus, and a click pins it until the next
// click or the menu closes. It lives in the top layer because the menu panel
// clips anything that hangs outside it.
let menuNotePinned = false;
let stopMenuNote;
function showMenuNote(button) {
  const note = button.parentElement.querySelector('.menu-note');
  if (!note || note.matches(':popover-open')) return;
  note.showPopover();
  stopMenuNote = autoUpdate(button, note, () => placeTip(button, note, 'right', 12));
}
function hideMenuNote() {
  menuNotePinned = false;
  stopMenuNote?.();
  stopMenuNote = null;
  const note = $('priority-info-note');
  if (note?.matches(':popover-open')) note.hidePopover();
}
const menuItems = $('filter-menu-items');
menuItems.addEventListener('click', e => {
  const button = e.target.closest('[data-priority-info]');
  if (!button) return;
  // <orc-menu> closes on any item click it sees undefaulted.
  e.preventDefault();
  if (menuNotePinned) { hideMenuNote(); return; }
  showMenuNote(button);
  menuNotePinned = true;
});
for (const [type, show] of [['pointerover', true], ['focusin', true], ['pointerout', false], ['focusout', false]]) {
  menuItems.addEventListener(type, e => {
    const button = e.target.closest?.('[data-priority-info]');
    if (!button || button.contains(e.relatedTarget)) return;
    if (show) showMenuNote(button);
    else if (!menuNotePinned && !(type === 'pointerout' && button === document.activeElement)) hideMenuNote();
  });
}
filterMenu.addEventListener('close', hideMenuNote);
filterMenu.addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  if (btn.dataset.groupRuns) { editBatch(); return; }
  if (btn.dataset.group) { setSidebarGroupBy(btn.dataset.group); return; }
  if (btn.dataset.sort) { setSidebarSortBy(btn.dataset.sort); return; }
  if (btn.dataset.custom) { openViewDialog(CUSTOM_VIEW_ID); return; }
  if (btn.dataset.editView) { openViewDialog(btn.dataset.editView); return; }
  // Re-clicking the ticked view keeps it: one filter is always picked.
  if ('view' in btn.dataset) { selectFilterView(btn.dataset.view); return; }
});
updateFilterBtn();

export { focusControl };
// One observer rather than a call at each of the dozen open sites: <orc-dialog>
// reflects `open` on the host, so every dialog announces itself here.
new MutationObserver(records => {
  for (const record of records) {
    // `open` is also <details>'s reflected attribute, and this watches the whole
    // body — without the tag check, expanding a <details> would run this scan
    // and, one day, steal focus into it
    if (record.target.localName !== 'orc-dialog') continue;
    if (!record.target.hasAttribute('open')) continue;
    const wanted = record.target.querySelector('[autofocus]');
    if (wanted) focusControl(wanted);
  }
}).observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });

// The page-level light-dismiss handler is gone with the last native <dialog>:
// every modal is an <orc-dialog>, which light-dismisses itself and opts out
// through no-light-dismiss. Its aria-busy guard had no remaining subject —
// no dialog sets aria-busy on itself, only on its content containers.

// ---- configure view dialog ----
const viewDialog = $('view-dialog');
const viewName = $('view-name-input');
function defaultCond() { return { key: 'status', op: 'is', value: FILTER_VALUES.status()[0] }; }
function condRowHtml(cond) {
  const key = cond.key, op = cond.op;
  const values = Array.isArray(cond.value) ? cond.value : [cond.value];
  const multiple = op === 'any';
  return `<div class="view-cond-row">
    <orc-select aria-label="Field" data-role="field">
      ${CONDITION_FIELDS.map(f => `<option value="${esc(f.key)}"${f.key === key ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}
    </orc-select>
    <orc-select aria-label="Operator" data-role="op">
      <option value="is"${op === 'is' ? ' selected' : ''}>is</option>
      <option value="not"${op === 'not' ? ' selected' : ''}>is not</option>
      <option value="any"${op === 'any' ? ' selected' : ''}>is any of</option>
    </orc-select>
    <orc-select aria-label="Value" data-role="value"${multiple ? ' multiple' : ''}>
      ${(FILTER_VALUES[key] ? FILTER_VALUES[key]() : []).map(v => `<option value="${esc(v)}"${values.includes(v) ? ' selected' : ''}${key === 'model' ? ' translate="no"' : ''}>${esc(filterValueLabel(key, v))}</option>`).join('')}
    </orc-select>
    <button type="button" data-remove-cond="1" aria-label="Remove condition">${VIEW_DELETE_ICON}</button>
  </div>`;
}
// one AND group: its conds joined by an implicit AND, with a per-group add button
function groupHtml(conds) {
  const rows = (conds.length ? conds : [defaultCond()]).map(condRowHtml).join('');
  return `<div class="view-group">${rows}<orc-button data-add-cond="1" class="view-group-add" variant="ghost" size="compact">+ Add condition</orc-button></div>`;
}
// rebuild the whole editor from a groups model; groups are separated by an "or"
// divider (conds AND within a group, groups OR across the view). Every
// condition row is <orc-select> — it enhances itself on connection, no
// separate wiring step needed.
function renderGroups(groups) {
  const safe = groups.length ? groups : [[defaultCond()]];
  $('view-groups').innerHTML = safe.map(groupHtml).join('<div class="view-or" aria-hidden="true">or</div>');
  renumberGroups();
}
// read the current editor state back into a groups model — the source of truth
// on every mutation, so nothing chosen is lost across a re-render
function readGroups() {
  return [...$('view-groups').querySelectorAll('.view-group')].map(g =>
    [...g.querySelectorAll('.view-cond-row')].map(row => ({
      key: row.querySelector('[data-role="field"]').value,
      op: row.querySelector('[data-role="op"]').value,
      value: row.querySelector('[data-role="value"]').multiple
        ? [...row.querySelector('[data-role="value"]').selectedOptions].map(option => option.value)
        : row.querySelector('[data-role="value"]').value,
    })));
}
function groupEls() { return [...$('view-groups').querySelectorAll('.view-group')]; }
// keeps each select announced as "Field, group G condition N" for AT users
function renumberGroups() {
  groupEls().forEach((g, gi) => {
    [...g.querySelectorAll('.view-cond-row')].forEach((row, i) => {
      row.querySelectorAll('orc-select').forEach(sel => {
        const base = sel.dataset.role === 'field' ? 'Field' : sel.dataset.role === 'op' ? 'Operator' : 'Value';
        const label = `${base}, group ${gi + 1} condition ${i + 1}`;
        sel.setAttribute('aria-label', label);
      });
    });
  });
}
$('view-groups').addEventListener('change', e => {
  if (e.target.dataset.role === 'op') {
    const row = e.target.closest('.view-cond-row');
    const valueSelect = row.querySelector('[data-role="value"]');
    const multiple = e.target.value === 'any';
    if (multiple === valueSelect.multiple) return;
    // Changing mode rebuilds orc-select from its original options. Carry the
    // live choice across, or the first of several when returning to one.
    const firstSelected = valueSelect.selectedOptions[0]?.value ?? valueSelect.options[0]?.value;
    valueSelect.multiple = multiple;
    if (firstSelected !== undefined) valueSelect.value = firstSelected;
    return;
  }
  if (e.target.dataset.role !== 'field') return;
  const key = e.target.value;
  const valueSelect = e.target.closest('.view-cond-row').querySelector('[data-role="value"]');
  valueSelect.innerHTML = (FILTER_VALUES[key] ? FILTER_VALUES[key]() : [])
    .map((v, i) => `<option value="${esc(v)}"${i === 0 ? ' selected' : ''}${key === 'model' ? ' translate="no"' : ''}>${esc(filterValueLabel(key, v))}</option>`).join('');
  valueSelect.syncCustomSelect?.();
});
$('view-groups').addEventListener('click', e => {
  if (e.target.closest('[data-add-cond]')) {
    const gi = groupEls().indexOf(e.target.closest('.view-group'));
    const groups = readGroups();
    groups[gi].push(defaultCond());
    renderGroups(groups);
  } else if (e.target.closest('[data-remove-cond]')) {
    const groups = readGroups();
    if (groups.reduce((n, g) => n + g.length, 0) <= 1) return;   // always leave one condition
    const gEl = e.target.closest('.view-group');
    const gi = groupEls().indexOf(gEl);
    const ri = [...gEl.querySelectorAll('.view-cond-row')].indexOf(e.target.closest('.view-cond-row'));
    groups[gi].splice(ri, 1);
    renderGroups(groups.filter(g => g.length));   // an emptied group drops out
  }
});
$('view-add-group').onclick = () => renderGroups([...readGroups(), [defaultCond()]]);
// the length cap and autofill opt-out live on the real field inside the element
nativeInput(viewName, { maxlength: '40', autocomplete: 'off' });
viewName.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('view-save').click(); }
});
$('view-cancel').onclick = () => viewDialog.close();
function openViewDialog(id) {
  const view = id === CUSTOM_VIEW_ID ? null : filterViews.find(v => v.id === id);
  if (id !== CUSTOM_VIEW_ID && !view) return;
  viewDialog.setAttribute('heading', view ? 'Edit view' : 'Custom filter');
  renderGroups(view ? view.groups : customFilterStartingGroups());
  viewName.setAttribute('label', view ? 'View name' : 'Save as a view (optional)');
  viewName.value = view ? view.name : '';
  nativeInput(viewName, { required: view ? '' : null });
  const save = $('view-save');
  const updateName = () => {
    nativeInput(viewName, { 'aria-invalid': null });
    $('view-name-error').hidden = true;
    save.textContent = view ? 'Save' : viewName.value.trim() ? 'Save and apply' : 'Apply';
  };
  viewName.oninput = updateName;
  updateName();
  $('view-delete').hidden = !view;
  $('view-delete').onclick = async () => {
    viewDialog.close();
    if (await confirmChange({ heading: 'Delete view?', text: `Remove “${view.name}” from filters? Your runs will stay.`, ok: 'Delete view' })) {
      deleteFilterView(id);
    }
  };
  save.onclick = () => {
    const name = viewName.value.trim();
    if (view && !name) {
      nativeInput(viewName, { 'aria-invalid': 'true' });
      $('view-name-error').hidden = false;
      viewName.focus();
      return;
    }
    const groups = readGroups().map(validConds).filter(g => g.length);
    if (!groups.length) return;
    if (view) {
      view.name = name;
      view.groups = groups;
      saveFilterViews();
    } else activateCustomFilter(groups, name);
    viewDialog.close();
    updateFilterBtn();
    if (!view || id === activeViewId) renderList();
    const message = name ? `Saved view ${name}` : 'Custom filter applied';
    announce(view ? message : `${message} — ${$('count').textContent} runs shown`);
  };
  viewDialog.show();
  if (view) viewName.focus();
  else focusControl($('view-groups').querySelector('orc-select'));
}


document.addEventListener('orc:linked-runs', () => renderList());
document.addEventListener('orc:plugin-threads', () => renderList());

function nearEndOfList() {
  const list = $('list');
  return list.scrollHeight - list.scrollTop - list.clientHeight < 160;
}
$('list').addEventListener('scroll', () => {
  trimArrivalSpace();
  const source = activeThreadSource();
  if (source?.more && nearEndOfList()) source.loadMore();
}, { passive: true });

// A source owns its query and scroll. The machine's filter, groups and
// Settled drawer remain untouched while its rows are out of view.
let computerList;
document.addEventListener('orc:thread-source', () => {
  const source = activeThreadSource();
  if (source && !computerList) computerList = captureSidebarSwitchState();
  clearTimeout(drawerMotionTimer);
  drawerMotion = null;
  settledExpanded = !source && !!computerList?.settledExpanded;
  settledLimit = source ? SETTLED_FIRST_PAGE : computerList?.settledLimit || SETTLED_FIRST_PAGE;
  cancelSearchPause();
  cancelPendingScrollRestore();
  closeSearchFilterPicker({ restoreList: false });
  $('search').value = source ? '' : computerList?.query || '';
  $('filter-menu').hidden = Boolean(source);
  syncSearchActions();
  closeIdleSearch();
  if (!source) {
    armPendingScrollRestore(computerList);
    computerList = null;
  }
  renderList();
  if (source) $('list').scrollTop = 0;
});
if (typeof onLinkedLaptopsChecked === 'function') {
  onLinkedLaptopsChecked(() => {
    initialHoldOwnerReady = true;
    if (arrivingRows) {
      restoreSidebarPreview(arrivingRows.rows, false, arrivingRows.filter);
      arrivingRows = null;
      if (!initialHoldActive) renderList();
    }
    maybeReleaseInitialHold();
  });
}
function sidebarFilterKey(query) {
  return JSON.stringify([query, activeViewId, activeViewId === CUSTOM_VIEW_ID ? customFilterGroups : null]);
}

export function restoreTransferredList(list, returning = false) {
  if (Object.hasOwn(GROUP_LABELS, list.group)) setSidebarGroupByState(list.group);
  if (Object.hasOwn(SORT_LABELS, list.sort)) sidebarSortBy = list.sort;
  if (list.view !== CUSTOM_VIEW_ID && filterViews.some(view => view.id === list.view)) activeViewId = list.view;
  else if (Array.isArray(list.filter)) {
    customFilterGroups = list.filter;
    activeViewId = CUSTOM_VIEW_ID;
  } else activeViewId = null;
  const nextQuery = typeof list.query === 'string' ? list.query : '';
  $('search').value = nextQuery;
  syncSearchActions();
  closeIdleSearch();
  listedRawQuery = nextQuery;
  listedQuery = nextQuery.trim().toLowerCase();
  if (typeof setLastSearchSignature === 'function') {
    const sig = (activeViewId || '') + '|' + listedQuery;
    setLastSearchSignature(sig || null);
  }
  if (typeof list.settledExpanded === 'boolean') settledExpanded = list.settledExpanded;
  if (Number.isFinite(list.settledLimit) && list.settledLimit > SETTLED_FIRST_PAGE) {
    settledLimit = Math.min(200, Math.floor(list.settledLimit));
  }
  const hasCollapsedGroups = Boolean(list.collapsedGroups && typeof list.collapsedGroups === 'object' && !Array.isArray(list.collapsedGroups));
  if (hasCollapsedGroups) {
    for (const k of Object.keys(collapsedGroups)) delete collapsedGroups[k];
    for (const [k, v] of Object.entries(list.collapsedGroups)) {
      if (typeof v === 'boolean') collapsedGroups[k] = v;
    }
  }
  armPendingScrollRestore({
    scrollTop: list.scrollTop,
    anchor: list.anchor,
    drawerScroll: list.drawerScroll,
    drawerAnchor: list.drawerAnchor,
    expandedForks: list.expandedForks,
    skipReveal: list.skipReveal !== false,
    preserveCollapsed: hasCollapsedGroups,
  });
  updateFilterBtn();
  if (Array.isArray(list.preview)) {
    const filter = sidebarFilterKey(listedQuery);
    if (initialHoldOwnerReady) restoreSidebarPreview(list.preview, returning, filter);
    else arrivingRows = { rows: list.preview, filter };
  }
}

laptopArrival?.then(payload => {
  const hashHead = location.hash.slice(1).split('/')[0] || '';
  const hasList = Boolean(payload?.list);
  const idMatches = !payload?.id || hashHead === encodeURIComponent(payload.id);
  if (!hasList || !idMatches) {
    initialHoldTransferDone = true;
    initialHoldOwnerReady = true;
    maybeReleaseInitialHold();
    return;
  }
  if (!sidebarEditedDuringTransfer) restoreTransferredList(payload.list);
  initialHoldTransferDone = true;
  if (initialHoldActive) {
    initialHoldNeedsRender = true;
    maybeReleaseInitialHold();
  } else {
    renderList();
  }
  if (!(payload.settle || payload.action) || !payload.id) return;
  // Wait for the destination's own records before using its normal checks,
  // confirmation and session cleanup. A hash alone never requests an action.
  const apply = () => {
    if (location.hash !== '#' + encodeURIComponent(payload.id)) return;
    if (!runs.some(run => run.id === payload.id)) {
      document.addEventListener('orc:runs', apply, { once: true });
      return;
    }
    if (payload.settle) toggleSettle(payload.id, { unsettle: payload.settle === 'undo' });
    else document.dispatchEvent(new CustomEvent('orc:arriving-action', { detail: payload }));
  };
  apply();
});
