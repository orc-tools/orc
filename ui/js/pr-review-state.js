import { prPushPending, prRepliesPending } from './run-presentation.js';

export const DRAFT_FILE = 'pr-review-draft.json';
const PR_REPLIES_FILE = 'pr-replies.json';
export const REVIEW_KEY = '__review__';
// Where a round's plan, answers and replies are read, beside Chat.
export const PR_COMMENTS_TAB = 'pr-comments.html';
// What a message sent from Your review's chat box starts with
// (review-chat.js), so the box finds its own exchanges and Chat labels them.
export const REVIEW_ASK = /^About (your review|your comment "[^"\n]*"|Orc's finding "[^"\n]*")(?: \(([^)\n]*)\))?: /;

export const cards = new Map();
export const roundCards = new Map();
const RECENT_CARDS = 12;

// Keep recent models for a return visit. A draft being edited or sent, or a
// round a pop-up is showing, still belongs to its caller even when several
// other reviews have since opened.
export function rememberReviewCard(cache, id, entry) {
  cache.delete(id);
  cache.set(id, entry);
  for (const [oldId, old] of cache) {
    if (cache.size <= RECENT_CARDS) break;
    if (oldId !== id && !old.editing && !old.saving && !old.posting && !old.sent && !old.prompted && !old.view?.edits.size) cache.delete(oldId);
  }
}

// Reviews GitHub has accepted that the run list has not caught up with yet,
// by run id. The sidebar row reads meta.review.posted, so it shows the posted
// label in the same moment as the card instead of on the next poll.
export const postedReviews = new Map();

export function withPostedReview(run, posted) {
  const meta = run.meta || {};
  return { ...run, meta: { ...meta, review: { ...meta.review, posted } } };
}

// Keeps each accepted review on its row until a run list carries it.
export function holdPostedReviews(list) {
  if (cards.size || roundCards.size || postedReviews.size) {
    const missing = new Set([...cards.keys(), ...roundCards.keys(), ...postedReviews.keys()]);
    for (const run of list) {
      if (!missing.delete(run.id)) continue;
      // A round this page pushed keeps its card to say so.
      const round = roundCards.get(run.id);
      if (round?.sent && !round.pushed && !['awaiting-gate', 'running'].includes(run.meta?.status)) roundCards.delete(run.id);
      if (!missing.size) break;
    }
    for (const id of missing) {
      cards.delete(id);
      roundCards.delete(id);
      postedReviews.delete(id);
    }
  }
  if (!postedReviews.size) return list;
  return list.map(run => {
    const posted = postedReviews.get(run.id);
    if (!posted) return run;
    if (run.meta?.review?.posted) {
      postedReviews.delete(run.id);
      return run;
    }
    return withPostedReview(run, posted);
  });
}

const samePr = url => String(url || '').toLowerCase().match(/^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/)?.[0];

// The day a review was posted or finished, "22 Dec", or '' when nothing says.
export function reviewDay(at) {
  const date = new Date(at || NaN);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

// Your newest posted review of the PR at `url` among `list`, for the composer.
export function postedReviewOf(url, list) {
  const wanted = samePr(url);
  return list.filter(run => wanted && run.meta?.review?.posted && samePr(run.meta.review.prUrl) === wanted)
    .sort((a, b) => String(b.meta.review.posted.at || '').localeCompare(String(a.meta.review.posted.at || '')))[0] || null;
}

// The run that carried on from this review of its PR.
export const reviewedAgainIn = (runId, list) => list.find(run => run.meta?.review?.previous?.runId === runId) || null;

export function prDraftFile(run) {
  return run?.meta?.review?.mode === 'flag' && (run.files || []).some(file => file.path === DRAFT_FILE);
}

// 'drafting', 'ready' or 'posted' once the card model has loaded; 'unknown'
// while it loads; 'none' when the run has no readable draft.
export function prReviewState(run) {
  const entry = cards.get(run.id);
  if (entry?.model) return entry.model.state;
  return entry?.error ? 'none' : 'unknown';
}

export function prReviewCardPending(run) {
  return prDraftFile(run) && ['ready', 'posted'].includes(prReviewState(run));
}

// The run's Your review tab shows beside Chat whenever the card does.
export const reviewTabAvailable = run => prReviewCardPending(run);
export const reviewTabHref = runId => `#${encodeURIComponent(runId)}/${REVIEW_KEY}`;

let prReviewMod = null;
let prReviewLoading = null;
function loadPrReviewModule() {
  return prReviewMod ? Promise.resolve(prReviewMod) : (prReviewLoading ??= import('./pr-review-card.js').then(
    mod => { prReviewMod = mod; return mod; },
    err => { prReviewLoading = null; throw err; },
  ));
}

export function loadPrReview(run, onLoad) {
  if (prReviewMod) return prReviewMod.loadPrReview(run, onLoad);
  const loading = loadPrReviewModule().then(mod => mod.loadPrReview(run, onLoad).loading).catch(() => {});
  return { runId: run.id, key: null, loading, model: null, error: '' };
}

export function prRoundCardPending(run) {
  const meta = run?.meta;
  if (!meta || !(run.files || []).some(file => file.path === PR_REPLIES_FILE)) return false;
  const entry = roundCards.get(run.id);
  if (entry?.pushing) return true;
  if (entry?.landed && entry.landed === (meta.prFeedback?.commit ?? null)) return false;
  return (prPushPending(meta) || prRepliesPending(meta))
    && (meta.status === 'awaiting-gate' || (meta.status === 'running' && !!entry?.sent)
      // The PR can merge before the replies are posted, and they still can be.
      || (meta.status === 'merged' && prRepliesPending(meta)));
}

let prRoundPushHandler = null;
let prRoundSaveHandler = null;
export function registerPrRoundPush(handler, saveEdits) {
  prRoundPushHandler = handler;
  prRoundSaveHandler = saveEdits;
}

export function notePrRoundPush(run, state, opts) {
  prRoundPushHandler?.(run, state, opts);
}

// Saves the replies still being edited on the round's card, so a push never
// posts older words than the ones on screen. Resolves to why one did not save,
// or ''.
export async function savePrRoundEdits(run) {
  return await prRoundSaveHandler?.(run) || '';
}

export function repaintPrRoundCard(runId) {
  roundCards.get(runId)?.repaint?.();
}
