import { PR_BODY_RE } from './core.js';
import { chatTabAvailable } from './chat-timeline.js';
import { SHEET_MEDIA } from './layout-media.js';
import { resolvePrUrls } from './pr-badge.js';
import { busyLabel, canonicalPhase, isLocalReviewRun, isQuestionRun, isShipReady, runningLabel, runState, shipMergingLabel } from './run-presentation.js';

export const PR_BODY_LOCKED_STATUSES = ['merged', 'merged-to-parent', 'cancelled'];
// A run in one of these will not draft a pull request any more.
export const PR_DRAFT_OVER_STATUSES = ['complete', ...PR_BODY_LOCKED_STATUSES];

export const prPanelSheet = typeof matchMedia === 'function' ? matchMedia(SHEET_MEDIA) : null;

export function prBodyPaths(run) {
  return (run?.files || []).map(file => file.path)
    .filter(path => path === 'pr-body.md' || PR_BODY_RE.test(path))
    .sort((a, b) => (a === 'pr-body.md' ? -1 : b === 'pr-body.md' ? 1 : a.localeCompare(b)));
}

export function prPanelAvailable(run) {
  // A review's published recap is its result, with or without a PR.
  if (isLocalReviewRun(run?.meta) && run.meta.review?.resultDigest) return true;
  return prBodyPaths(run).length > 0 || resolvePrUrls(run?.meta).urls.length > 0
    || (Array.isArray(run?.meta?.deliveryHistory) && run.meta.deliveryHistory.length > 0);
}

export function currentRound(entries) {
  return Math.max(0, ...entries.map(entry => entry.round)) + 1;
}

export function selectedRound(history, working) {
  if (history.picked != null) return history.picked;
  const previous = history.current - 1;
  return working && history.rows?.[previous]?.description?.trim() ? previous : history.current;
}

// The round a run is working on before it has a PR body, or null when nothing
// is running. `since` is when the turn began in epoch ms, as Chat counts it,
// and null when the host does not say.
export function roundInProgress(run, entries = []) {
  const meta = run?.meta;
  if (!meta || PR_DRAFT_OVER_STATUSES.includes(meta.status)) return null;
  const state = runState(meta, run.files);
  if (state.key !== 'working') return null;
  let label = state.label;
  if (meta.status === 'running' && label === busyLabel(meta)) {
    // runningLabel hands back the raw phase when it has no words for it.
    const step = runningLabel(meta);
    if (step && step !== canonicalPhase(meta.phase, meta.lifecycleVersion)) label = step;
  }
  const turn = meta.headlessTurn;
  const since = turn?.state === 'running' && turn.userTurnAt > 0 ? turn.userTurnAt * 1000 : null;
  return { round: currentRound(entries), label, since, branch: meta.branch || '' };
}

export function isPrDeliveryReady(meta) {
  return Boolean(meta && !isQuestionRun(meta) && meta.lifecycleVersion === 4
    && (isShipReady(meta) || (meta.status === 'escalated' && ['ship', 'ship-review'].includes(meta.phase)
      && meta.mergeConflict?.target === 'main')));
}

export function prFooterEligible(run) {
  if (!run || isLocalReviewRun(run.meta) || prBodyPaths(run).length === 0) return false;
  if (!isPrDeliveryReady(run.meta) && !shipMergingLabel(run.meta)) return false;
  return prPanelSheet?.matches || !chatTabAvailable(run);
}
