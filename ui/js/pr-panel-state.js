import { PR_BODY_RE } from './core.js';
import { chatTabAvailable } from './chat-timeline.js';
import { SHEET_MEDIA } from './layout-media.js';
import { resolvePrUrls } from './pr-badge.js';
import { isLocalReviewRun, isQuestionRun, isShipReady, shipMergingLabel } from './run-presentation.js';

export function isSidePanelSheet() {
  return typeof matchMedia === 'function' && matchMedia(SHEET_MEDIA).matches;
}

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

export function isPrDeliveryReady(meta) {
  return Boolean(meta && !isQuestionRun(meta) && meta.lifecycleVersion === 4
    && (isShipReady(meta) || (meta.status === 'escalated' && ['ship', 'ship-review'].includes(meta.phase)
      && meta.mergeConflict?.target === 'main')));
}

export function prFooterEligible(run, { sheet = isSidePanelSheet() } = {}) {
  if (!run || isLocalReviewRun(run.meta) || prBodyPaths(run).length === 0) return false;
  if (!isPrDeliveryReady(run.meta) && !shipMergingLabel(run.meta)) return false;
  return sheet || !chatTabAvailable(run);
}
