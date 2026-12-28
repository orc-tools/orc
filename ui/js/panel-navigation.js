// Views bind their commands at startup. Callers receive the original return value or promise.

export let hasRunSnapshot;
export let refresh;
export let route;
export let prefillNewConversation;
export let openStartedChat;
export let composeWith;
export let openPlanComposer;
export let openContextComposer;
export let ncSwitchProject;
export let ncChooseLaunchProject;
export let restoreFailedLaunchPrompt;
export let applyUiConfig;
export let applyMergeQueueChanges;
export let syncSettingsPowerMode;
export let markRunRead = () => null;
let restoreFailedRead = () => null;
export function bindActivityNavigation(handlers) {
  ({
    hasRunSnapshot, refresh, route, prefillNewConversation, openStartedChat, composeWith, openPlanComposer, openContextComposer, ncSwitchProject,
    ncChooseLaunchProject, restoreFailedLaunchPrompt, applyUiConfig, applyMergeQueueChanges, syncSettingsPowerMode,
    markRunRead = () => null, restoreFailedRead = () => null,
  } = handlers);
}

export let chatComposerReady;
export let focusChatComposer;
export let updateChatRun;
export let showSendingAnswers;
export let chatWorkingOn;
export let updatePrBody;
export let prUpdateState;
export let prefetchChat = () => {};
export let draftInChat = () => false;
export function bindChatNavigation(handlers) {
  ({ chatComposerReady, focusChatComposer, updateChatRun, showSendingAnswers, chatWorkingOn, updatePrBody, prUpdateState,
    prefetchChat = () => {}, draftInChat = () => false } = handlers);
}

export let prefetchPlan = () => {};
export function bindPlanNavigation(handlers) {
  ({ prefetchPlan = () => {} } = handlers);
}

export let openRun;
export function bindRunNavigation(handler) {
  openRun = handler;
}

let openSidePanel = () => {};
export function bindSidePanelNavigation(handler) {
  openSidePanel = handler;
}
// On a phone the panel is a sheet over Chat; this shuts it so Chat shows.
export let closeSidePanelSheet = () => {};
export function bindSidePanelSheetClose(handler) {
  closeSidePanelSheet = handler;
}
// Pictures in Pull request grow over Chat and back (diff-panel.js).
export let enlargeSidePanel = () => {};
export function bindSidePanelEnlarge(handler) {
  enlargeSidePanel = handler;
}
// Something in the panel leads to Chat, which the panel may cover.
export function uncoverChat() {
  enlargeSidePanel(false);
  closeSidePanelSheet();
}
// Opens on a tab without moving focus: an old #<run>/diff.patch or
// a file link lands here.
export function revealDiffPanel(view = 'diff', options) {
  const key = { assets: '__assets__', review: '__reviews__', answer: '__answer__',
    diagram: '__diagram__', techdoc: '__techdoc__' }[view];
  if (key) {
    const id = location.hash.slice(1).split('/')[0];
    if (id) location.hash = `${id}/${key}`;
    return;
  }
  openSidePanel(view, options);
}

export function reflectRunChange(id) {
  document.dispatchEvent(new CustomEvent('orc:run-changed', { detail: id }));
}

// Overlays sit above every routed view and routing does not dismiss them, so a
// shortcut that only changes the hash renders the destination underneath an
// open dialog/lightbox/palette and reads as a dead key. Dialogs close
// generically; overlays with their own teardown (the lightbox un-inerts the
// shell, the palette drops its pending render) register a closer instead.
// Keyed, because per-render owners like the diff review panel re-register.
export function orcRegisterOverlayCloser(key, close) {
  (window.orcOverlayClosers || (window.orcOverlayClosers = new Map())).set(key, close);
}
export function orcCloseOverlays() {
  // orc-dialog reflects `open` on the host, so the host is what matches — the
  // real <dialog> is inside its shadow root and out of reach of this selector.
  document.querySelectorAll('orc-dialog[open]').forEach(dialog => { try { dialog.close(); } catch {} });
  (window.orcOverlayClosers || new Map()).forEach(close => { try { close(); } catch {} });
}

// Opening or focusing a run clears its Unread badge right away while the host
// saves the read, keeping earlier unread keys hidden across in-flight polls.
const heldReads = new Map();
const failedReads = new Map();
const reportingSeen = new Set();

export function clearFailedRead(runId) {
  if (runId) failedReads.delete(runId);
}

function addReadHold(map, runId, hold) {
  let holds = map.get(runId);
  if (!holds) {
    holds = new Set();
    map.set(runId, holds);
  }
  holds.add(hold);
}

function readKeysFor(version) {
  if (!version) return null;
  const keys = String(version).split(',').map(key => key.trim()).filter(Boolean);
  return keys.length ? new Set(keys) : null;
}

function keyCoveredByHolds(holds, key) {
  for (const hold of holds) {
    if (hold.keys === null || hold.keys.has(key)) return true;
  }
  return false;
}

function holdsCoverRead(holds, keys) {
  if (!holds?.size) return false;
  if (!keys) return true;
  for (const key of keys) {
    if (!keyCoveredByHolds(holds, key)) return false;
  }
  return true;
}

export function stripHeldRead(run, holds = heldReads.get(run?.id)) {
  if (!run?.meta?.unread || !holds?.size) return run;
  const keys = readKeysFor(run.meta.unreadVersion);
  if (keys) {
    const remaining = [...keys].filter(key => !keyCoveredByHolds(holds, key));
    if (remaining.length === keys.length) return run;
    const meta = { ...run.meta };
    if (remaining.length > 0) {
      meta.unread = true;
      meta.unreadVersion = remaining.join(',');
    } else {
      delete meta.unread;
      delete meta.unreadVersion;
    }
    return { ...run, meta };
  }
  const meta = { ...run.meta };
  delete meta.unread;
  delete meta.unreadVersion;
  return { ...run, meta };
}

export function holdReadRuns(list) {
  if (!heldReads.size) return list;
  return list.map(run => stripHeldRead(run));
}

function releaseHeldRead(runId, hold) {
  const holds = heldReads.get(runId);
  if (!holds) return;
  holds.delete(hold);
  if (!holds.size) heldReads.delete(runId);
}

export function reportSeen(runId, action, version) {
  if (document.visibilityState !== 'visible' || !document.hasFocus()) return false;
  const headers = version ? { 'X-Orc-Unread-Version': version } : {};
  if (action === 'read') {
    const keys = readKeysFor(version);
    if (holdsCoverRead(heldReads.get(runId), keys) || holdsCoverRead(failedReads.get(runId), keys)) return false;
    const hold = { keys };
    addReadHold(heldReads, runId, hold);
    fetch(`/runs/${encodeURIComponent(runId)}/read`, { method: 'POST', headers })
      .then(response => {
        if (response.ok) {
          failedReads.delete(runId);
          return refresh?.({ force: true });
        }
        addReadHold(failedReads, runId, hold);
        releaseHeldRead(runId, hold);
        return restoreFailedRead?.();
      })
      .catch(() => {
        addReadHold(failedReads, runId, hold);
        releaseHeldRead(runId, hold);
        return restoreFailedRead?.();
      })
      .finally(() => releaseHeldRead(runId, hold));
    return true;
  }
  const key = `${action}:${runId}:${version || ''}`;
  if (reportingSeen.has(key)) return false;
  reportingSeen.add(key);
  fetch(`/runs/${encodeURIComponent(runId)}/${action}`, { method: 'POST', headers })
    .then(response => (response.ok ? refresh?.({ force: true }) : null))
    .catch(() => null)
    .finally(() => reportingSeen.delete(key));
  return true;
}
