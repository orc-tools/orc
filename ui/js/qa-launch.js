// Opening a run's QA window (ui/qa.html at /qa/<run-id>): its own window in
// Orc.app, which gives it a browser beside the steps, a popup in a browser on
// this Mac, and this tab on another machine unless it chose its own window
// (qaOwnWindow in qa-picker.js).
import { showToast } from './toast.js';
import { openQaPicker, qaOpensInPlaceByDefault, qaOwnWindow } from './qa-picker.js';
import { loadStyle } from './lazy-css.js';
import { pluginEnabled } from './harnesses.js';
import { isDone, isFinalReady, isOrchestrationWorker, isPlanningClosed, isPlanningComplete, isPlanUnseen, isPlanningRun, isQaRun, isQuestionRun } from './run-presentation.js';

const PULL_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)\/?$/;
const isPullRequestReview = meta => meta?.route === 'local-review' && PULL_URL.test(meta?.review?.prUrl || '');

const QA_PATH = /^\/qa\/([A-Za-z0-9][A-Za-z0-9_.-]*)$/;

const hasReachedShip = meta => !!meta && !isOrchestrationWorker(meta) && meta.status !== 'cancelled' && (
  isFinalReady(meta)
  || isDone(meta)
  || meta.status === 'merging'
  || meta.status === 'merging-to-parent'
);

// A QA run, and the review of a pull request, always have the window: the
// review writes its steps while it reviews. Any other run has it once it has
// reached its Ship gate (or delivered past it) and has steps to walk: the
// ones its agent published, or its PR body's QA section. While a run is
// still building or working before Ship, pr-body.md may already be on disk
// before the change is ready to QA. A paired phone or browser has it too:
// the app it tests comes through Tailscale's localhost forwarding.
export function qaAvailable(run) {
  const meta = run?.meta;
  if (isQaRun(meta) || isPullRequestReview(meta)) return true;
  if (!hasReachedShip(meta) || runDocs(run).length) return false;
  return (run?.files || []).some(file => file?.path === 'qa/steps.json' || file?.path === 'pr-body.md');
}

export const docPlace = run => (run?.meta?.htmlDocsPlace === 'run' ? 'run' : 'checkout');
const hasReadyPlan = meta => isPlanningRun(meta) && meta.status !== 'cancelled'
  && !isPlanUnseen(meta) && (isPlanningComplete(meta) || isPlanningClosed(meta));

// A run whose diff only made HTML documents (serve.py's `htmlDocs`, such as
// a slide deck) has nothing to walk in the QA window: its header offers each
// document, which opens in the default browser on the host, instead. Steps
// its agent published still mean QA. A ready plan run's or answered question
// run's standalone HTML pages live in its run folder and open directly over HTTP.
export function runDocs(run) {
  const meta = run?.meta;
  if (!meta || isQaRun(meta) || isPullRequestReview(meta)) return [];
  const list = Array.isArray(meta.htmlDocs) ? meta.htmlDocs.filter(path => typeof path === 'string' && path) : [];
  if (!list.length) return [];
  if (docPlace(run) === 'run') return (hasReadyPlan(meta) || isQuestionRun(run)) ? list : [];
  if (window.ORC_INSTANCE?.remote || !hasReachedShip(meta)) return [];
  if ((run?.files || []).some(file => file?.path === 'qa/steps.json')) return [];
  return list;
}

async function openRunDoc(runId, path) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/asset`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'open-doc', place: 'checkout', path }),
  }).catch(() => null);
  if (response?.ok) return;
  const result = await response?.json().catch(() => ({}));
  showToast(result?.error || 'Orc is not answering, so the document did not open.');
}

// A run that only answered about a PR (sourcePrUrl) has no checkout or app to
// walk steps against, so its QA is Review in Orc on that PR: the QA window of
// the review already under way, else the Pull requests view that starts one.
export function pullRequestQa(run, allRuns = []) {
  const pr = PULL_URL.exec(run?.meta?.sourcePrUrl || '');
  if (!pr) return null;
  const key = match => `${match[1]}/${match[2]}#${match[3]}`.toLowerCase();
  const review = allRuns.find(other => other?.id !== run.id && isPullRequestReview(other.meta)
    && other.meta.status !== 'cancelled' && key(PULL_URL.exec(other.meta.review.prUrl)) === key(pr));
  if (review) {
    return { href: `/qa/${encodeURIComponent(review.id)}`, title: 'Walk through the QA steps of this PR’s review in Orc' };
  }
  if (!pluginEnabled('pull-requests')) return null;
  return { href: `#prs/${[pr[1], pr[2], pr[3]].map(encodeURIComponent).join('/')}/review`,
    title: 'Review this PR in Orc: check it out, start its app and walk its QA steps' };
}

// Orc.app's QA window loads this Mac's own Orc, so a linked laptop's window,
// which shows the other laptop's runs, opens QA as a browser would.
const nativeQa = () => (window.ORC_LINK_VIEW ? null : window.webkit?.messageHandlers?.orcQa || null);
const POPUP = 'popup,width=1440,height=900';

// A popup must open before the first await, or the browser blocks it: a
// caller that waits for its run opens the window first and fills it later
// (openQaWindow's `reserved`). Null where QA opens in Orc.app or in place.
export function reserveQaWindow() {
  return !nativeQa() && qaOwnWindow() ? window.open('about:blank', '_blank', POPUP) : null;
}

export function openQaWindow(runId, reserved = null) {
  const page = `/qa/${encodeURIComponent(runId)}`;
  if (reserved) return reserved.location.replace(page);
  const bridge = nativeQa();
  if (bridge) return bridge.postMessage({ action: 'open', runId });
  // A blocked popup opens QA in this tab instead.
  if (!qaOwnWindow() || !window.open(page, `orc-qa-${runId}`, POPUP)) location.assign(page);
}

// Open QA browser, beside Hide sidebar and in ⌘K: pick a run, a pull
// request or a fresh session, and its QA window opens. A pull request no run
// of yours has goes to Review in Orc's setup page, which starts the review.
export async function openQaBrowser() {
  // The picker's styles live with the palette's, which load on first use.
  await loadStyle('/command-palette.css').catch(() => {});
  openQaPicker({
    windowSwitch: qaOpensInPlaceByDefault(),
    onPick: pick => {
      if (pick.kind === 'review') location.hash = pick.hash;
      else openQaWindow(pick.runId);
    },
  });
}

const qaBrowserButton = document.getElementById('qa-browser-btn');
if (qaBrowserButton) {
  qaBrowserButton.addEventListener('click', openQaBrowser);
}

// Every link to a QA window opens that window, wherever the link is: the run
// header's QA button, or the "Open QA" link a QA run's agent ends its reply
// with. Following it in place would swap Orc itself for the QA page. A
// document's button, shown in QA's place, opens it on the host.
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0) return;
  const doc = event.target.closest?.('[data-open-doc]');
  if (doc) {
    if (doc.dataset.docPlace === 'run') return;
    event.preventDefault();
    openRunDoc(doc.dataset.runId, doc.dataset.openDoc);
    return;
  }
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.('a[href]');
  if (!link) return;
  let url;
  try {
    url = new URL(link.href, location.href);
  } catch {
    return;
  }
  const match = url.origin === location.origin && QA_PATH.exec(url.pathname);
  if (!match) return;
  event.preventDefault();
  openQaWindow(decodeURIComponent(match[1]));
}, true);
