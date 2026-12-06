import { PR_BODY_RE } from './core.js';
import { resolvePrUrls } from './pr-badge.js';
import { isLocalReviewRun } from './run-presentation.js';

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
