// Opening a run's QA window (ui/qa.html at /qa/<run-id>): its own window in
// Orc.app, which gives it a browser beside the steps, and a popup anywhere
// else.
import { showToast } from './toast.js';
import { pluginEnabled } from './harnesses.js';
import { isDone, isFinalReady, isOrchestrationWorker, isPlanningClosed, isPlanningComplete, isPlanTabHidden, isPlanningRun, isQaRun, isQuestionRun } from './run-presentation.js';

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
// before the change is ready to QA. Only the host has it: the window runs
// the steps' commands and browser on the host, which a paired phone or
// browser cannot watch or drive.
export function qaAvailable(run) {
  if (window.ORC_INSTANCE?.remote) return false;
  const meta = run?.meta;
  if (isQaRun(meta) || isPullRequestReview(meta)) return true;
  if (!hasReachedShip(meta) || runDocs(run).length) return false;
  return (run?.files || []).some(file => file?.path === 'qa/steps.json' || file?.path === 'pr-body.md');
}

export const docPlace = run => (run?.meta?.htmlDocsPlace === 'run' ? 'run' : 'checkout');
const hasReadyPlan = meta => isPlanningRun(meta) && meta.status !== 'cancelled'
  && !isPlanTabHidden(meta) && (isPlanningComplete(meta) || isPlanningClosed(meta));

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
  if (window.ORC_INSTANCE?.remote) return null;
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

export function openQaWindow(runId) {
  const bridge = window.webkit?.messageHandlers?.orcQa;
  if (bridge) {
    bridge.postMessage({ action: 'open', runId });
    return;
  }
  window.open(`/qa/${encodeURIComponent(runId)}`, `orc-qa-${runId}`, 'popup,width=1440,height=900');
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
