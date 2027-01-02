// Opening a run's QA browser: in place inside Orc's shell on this Mac
// (Orc.app and local desktop browsers), and in this tab on another machine or
// a linked laptop unless it chose its own window (qaOwnWindow in qa-picker.js).
import { showToast } from './toast.js';
import { loadStyles } from './lazy-css.js';
import { esc, keepRecent, runById, versionedFileUrl } from './core.js';
import { qaOwnWindow } from './qa-picker.js';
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

export const qaBrowserEnabled = () => (globalThis.ORC_APP_PLUGINS === undefined ? true : pluginEnabled('qa-browser'));

// A QA run, and the review of a pull request, always have the window: the
// review writes its steps while it reviews. Any other run has it once it has
// reached its Ship gate (or delivered past it) and has steps to walk: the
// ones its agent published, or its PR body's QA section. While a run is
// still building or working before Ship, pr-body.md may already be on disk
// before the change is ready to QA. A paired phone or browser has it too:
// the app it tests comes through Orc Connect's localhost forwarding.
export function qaAvailable(run) {
  if (!qaBrowserEnabled()) return false;
  const meta = run?.meta;
  if (isQaRun(meta) || isPullRequestReview(meta)) return true;
  if (!hasReachedShip(meta) || runDocs(run).length) return false;
  return (run?.files || []).some(file => file?.path === 'qa/steps.json' || file?.path === 'pr-body.md');
}

export const QA_KEY = '__qa__';
const qaSource = ({ path }) => ['qa/steps.json', 'qa/results.json', 'qa/shot-links.json', 'checks.json', 'shots/manifest.json',
  'pr-body.md', 'qa/director/manifest.json', 'qa/director/guided.json'].includes(path);

// Saved evidence can be reviewed during Build, before opening the live app is available.
export function qaTabAvailable(run) {
  const meta = run?.meta;
  if (!meta || meta.status === 'cancelled' || isOrchestrationWorker(meta) || isQuestionRun(run)
      || isPlanningRun(meta) || meta.source === 'reproduction' || runDocs(run).length) return false;
  return (run.files || []).some(qaSource) || qaAvailable(run);
}

// Reading a guide never judges a step or finishes a live QA session. Keep
// the bookmark local, and retire it when the author rewrites the steps.
export function guidePosition(id, steps, position) {
  const key = 'orc-qa-tab:' + id;
  const version = steps.map(s => s.hash).join(':');
  try {
    if (position) return sessionStorage.setItem(key, JSON.stringify({ version, position }));
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.version === version) return saved.position;
  } catch {}
}

// What the run's QA tab shows, kept through a reload of this window: the saved
// 'guide', the live 'steps' or one of the tools. Empty is the first screen,
// which asks how to QA the run.
export function qaTabView(id, view) {
  const key = 'orc-qa-tab-view:' + id;
  try {
    if (view === undefined) return sessionStorage.getItem(key) || '';
    if (view) sessionStorage.setItem(key, view);
    else sessionStorage.removeItem(key);
  } catch {}
  return view || '';
}

export function walkthroughKey(run) {
  const { meta } = run;
  if (!qaTabAvailable(run) || !(hasReachedShip(meta) || qaAvailable(run)
      || (meta.status === 'awaiting-gate' && meta.phase === 'ship-review'))) return null;
  // A commit can date a picture without changing the saved files.
  return JSON.stringify([meta.phase, meta.status, meta.shotsStale,
    (run.files || []).filter(qaSource).map(({ path, size, mtime }) => [path, size, mtime])]);
}

export const extraPictures = ({ steps, pictures }) => pictures.filter(p => !steps.some(s => s.shots?.includes(p.label)));

export const pullPictureUrl = (runId, pr, src) =>
  `/api/runs/${encodeURIComponent(runId)}/pull-request/asset?${new URLSearchParams({ url: pr, src })}`;
export const pullPictureSide = (heading, alt) =>
  (/^\W*(before|after)\b/i.exec(heading) || /^\W*(before|after)\b/i.exec(alt))?.[1].toLowerCase();

// Only pair explicitly labelled, consecutive pictures. A PR attachment isn't
// evidence for a particular step unless the review has made that link.
export function pullPictures(runId, pr, images) {
  const slides = [];
  for (const { src, heading, alt } of images) {
    if (!src) continue;
    const file = { prUrl: pullPictureUrl(runId, pr, src) };
    const side = pullPictureSide(heading, alt);
    const last = slides.at(-1);
    if (side === 'after' && last?.pair?.before && !last.pair.after) last.pair.after = file;
    else slides.push({ title: 'From the pull request', pair: side ? { fromPr: true, [side]: file } : null,
      file, label: 'Screenshot' });
  }
  return slides;
}

// A step contributes its best available evidence. A shared picture appears once.
export function walkthroughSlides({ steps = [], pictures = [] }, attachments = []) {
  const available = pictures.filter(p => p.before || p.after);
  const claimed = new Set(), slides = [];
  function add(pair) {
    if (claimed.has(pair)) return;
    claimed.add(pair);
    slides.push({ title: pair.title || pair.label, pair });
  }
  for (const { title, shots, recordings = [], result } of steps) {
    const pairs = available.filter(p => shots?.includes(p.label));
    if (pairs.length) {
      pairs.forEach(add);
      continue;
    }
    const clips = recordings.filter(c => c.path);
    const file = result?.orc?.shot?.path;
    if (clips.length) slides.push({ title, clip: clips.find(c => c.comparison) || clips[0] });
    else if (file) slides.push({ title, file, label: 'What Orc saw' });
    else for (const shot of result?.shots || []) {
      if (shot.path) slides.push({ title, file: shot.path, label: 'Screenshot' });
    }
  }
  available.forEach(add);
  return slides.concat(attachments);
}

// A saved picture's name in the walkthrough, so a press on it elsewhere opens
// the walkthrough there.
export const slidePicture = ({ pair, file }) => pair ? pair.after && pair.label : typeof file === 'string' && file;

// Where a saved picture, or one attached to the pull request, is served from.
export const mediaSource = (run, file) => (typeof file === 'string' ? versionedFileUrl(run.id, file) : file.prUrl);
export const outdated = (run, shot) => shot.stale || (!shot.head && !shot.fromPr && run.meta.shotsStale);

export function walkthroughCount(slides) {
  const recordings = slides.filter(slide => slide.clip).length;
  const pictures = slides.length - recordings;
  return [pictures && `${pictures} ${pictures === 1 ? 'picture' : 'pictures'}`,
    recordings && `${recordings} ${recordings === 1 ? 'recording' : 'recordings'}`].filter(Boolean).join(' and ');
}

// The last QA summary read for each run. Chat and QA are drawn again on every
// visit, so they start from this and then read it afresh.
const summaries = new Map(); // run id → { key, data }
export const keepQaSummary = (run, data) => keepRecent(summaries, run.id, { key: walkthroughKey(run), data }, 24);
export const lastQaSummary = run => summaries.get(run.id)?.data;
// Only while the run's saved evidence is what it was read from.
export const currentQaSummary = run => (summaries.get(run.id)?.key === walkthroughKey(run) ? lastQaSummary(run) : null);

export async function readWalkthroughSummary(run, signal) {
  const response = await fetch(`/api/runs/${encodeURIComponent(run.id)}/qa/summary`,
    { cache: 'no-store', signal }).catch(() => null);
  if (response?.status === 401 || response?.status === 403) return {};
  const data = response?.ok ? await response.json().catch(() => null) : null;
  if (data) keepQaSummary(run, data);
  return data;
}

export function walkthroughButtonHtml(runId, slides) {
  if (!slides.length) return '';
  return `<button type="button" class="walkthrough-start" data-walkthrough="${esc(runId)}"
    aria-haspopup="dialog" title="Open the walkthrough">
    See what changed <span class="walkthrough-count">${walkthroughCount(slides)}</span>
  </button>`;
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
  if (docPlace(run) === 'run') {
    const site = meta.evalSite?.format === 'html' && meta.noProject && meta.status === 'complete';
    return (site || hasReadyPlan(meta) || isQuestionRun(run)) ? list : [];
  }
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
  if (!qaBrowserEnabled()) return null;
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

// Orc.app's QA host loads this Mac's own Orc, so a linked laptop's window,
// which shows the other laptop's runs, opens QA as a browser would.
const nativeQa = () => (window.ORC_LINK_VIEW ? null : window.webkit?.messageHandlers?.orcQa || null);
const qaHost = () => (window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW ? null : window.orcQaHost || null);
// Orc's own page when QA opens in place in it, which is where a page of the app
// can sit beside something else (`beside` in qa-host.js).
export const qaInPlace = () => (qaBrowserEnabled() ? qaHost() : null);
const POPUP = 'popup,width=1440,height=900';

// A popup must open before the first await, or the browser blocks it: a
// caller that waits for its run opens the window first and fills it later
// (openQaWindow's `reserved`). Null when QA opens in place inside Orc or in
// Orc.app.
export function reserveQaWindow() {
  if (qaHost()) return null;
  return !nativeQa() && qaOwnWindow() ? window.open('about:blank', '_blank', POPUP) : null;
}

// `step` is the QA step to open at, and `tool` (browser, terminal, mcp or api)
// the tab to open beside the steps, at the app's `path` in the browser.
export function openQaWindow(runId, reserved = null, step = null, tool = null, path = null) {
  const at = { ...(step && { step }), ...(tool && { tool }), ...(path && { page: path }) };
  const page = `/qa/${encodeURIComponent(runId)}` + (step || tool ? '?' + new URLSearchParams(at) : '');
  if (reserved) return reserved.location.replace(page);
  const host = qaHost();
  if (host) {
    return host.open(runId, { step, ...(tool && { tool }), ...(path && { page: path }) });
  }
  const bridge = nativeQa();
  if (bridge) {
    // Standalone Orc.app QA window reuses its window. Its two WebViews share origin storage.
    if (step || tool) {
      try { localStorage.setItem('orc-qa-jump:' + runId, JSON.stringify({ ...at, at: Date.now() })); } catch {}
    }
    return bridge.postMessage({ action: 'open', runId });
  }
  // A blocked popup opens QA in this tab instead.
  if (qaOwnWindow() && window.open(page, `orc-qa-${runId}`, POPUP)) return;
  // In this tab, Back to Orc returns to the QA page it was opened from.
  const from = (location.hash || '').slice(1);
  location.assign(isQaPageHash(from) ? `/qa/${encodeURIComponent(runId)}?${new URLSearchParams({ ...at, from })}` : page);
}

export const isQaPageHash = hash => hash === 'qa' || hash.startsWith('qa/');

// Open QA browser, in the navigation rail and ⌘K: the QA page (qa-page.js).
// A session opened from the page leaves its address in place, so hiding the
// session is enough to be back on it.
export function openQaBrowser() {
  if (!qaBrowserEnabled()) return;
  const host = qaHost();
  const covered = Boolean(host?.isOpen?.());
  if (covered) host.hide({ restoreFocus: false, restoreHash: false, refreshRun: false });
  if (!covered || !isQaPageHash(location.hash.slice(1))) location.hash = 'qa';
}

// Explicit links to a QA window, like a QA agent's "Open QA" reply, still
// open that window. Following one in place would swap Orc for the QA page. A
// document's button, shown in QA's place, opens it on the host.
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0) return;
  const tour = event.target.closest?.('button[data-walkthrough]');
  if (tour) {
    const run = runById(tour.dataset.walkthrough);
    if (!run) return;
    Promise.all([import('./qa-walkthrough.js'), loadStyles(['/qa-tab.css'])]).then(([view]) => {
      // WebKit doesn't focus a clicked button. Give the dialog a place to return focus.
      tour.focus({ preventScroll: true });
      view.openWalkthrough(run, tour);
    }).catch(() => showToast('Could not open the walkthrough. Try again.'));
    return;
  }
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
