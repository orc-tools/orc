// Chat and Pull request share the same completion bar.
import { esc } from './core.js';
import { settleWithScene } from './filters.js';
import { outsideMarkdownHtml } from './user-markdown.js';
import { loadStyles } from './lazy-css.js';
import { GUIDE_DONE, guidePosition, QA_KEY, readWalkthroughSummary, walkthroughKey, walkthroughSlides } from './qa-launch.js';
import { resolvePrUrls } from './pr-badge.js';
import { prBodyPaths } from './pr-panel-state.js';
import { readEvidence } from './ship-offer.js';
import { agentWorking, hasOpenPullRequest, isBuildRun, isMergeQueued, isMerged, isMergedToParent, isOrchestrationWorker, isShipReady,
  mergeWrappingUp, prBodyPending, prHasUnpushedCommits, shownManualSteps } from './run-presentation.js';
import { CLOSE_ICON } from './toast.js';

// A switch from Chat to Pull request may beat the next run-list update. Keep
// only the last displayed count, and retire it as soon as the listing changes.
let lastChecklist;
export const checklistKey = ({ id, meta, files = [] }) => JSON.stringify([id, meta.gateDigest, meta.manualSteps,
  meta.manualStepIds, files.find(file => file.path === 'manual-steps.json')]);

export function resultSteps(run) {
  if (lastChecklist?.key === checklistKey(run)) return lastChecklist.count;
  lastChecklist = null;
  return shownManualSteps(run.meta, run.files) || null;
}

const READY = 'Ready for review. Check the result before you approve shipping.';

// The description says what was built. Only the run can say how far it got.
export function deliveryLine({ meta }, steps, pr = null, deployment = meta.deploy) {
  if (!isBuildRun(meta) || isOrchestrationWorker(meta) || meta.shipHold || meta.outcome || meta.noDiffCompletion) return '';
  if (meta.status === 'awaiting-gate' && (isShipReady(meta) || meta.phase === 'ship-review')) {
    if (agentWorking(meta) || meta.mergeConflict || meta.mergeQueueConflict || meta.mergeCheckoutWait || meta.shipReverify) return '';
    if (isMergeQueued(meta)) return 'Queued to merge. Wait for the merge to finish.';
    return READY;
  }
  if (isMergedToParent(meta)) return 'Merged into the parent run. Review it there before shipping.';
  if (meta.status === 'merged' || meta.broughtToMainAt) {
    if (mergeWrappingUp(meta)) return 'The merge is finishing.';
    const deploy = deployment?.state;
    if (deploy === 'failed') return 'Merged, but deployment failed. Check the deploy log in Chat.';
    if (deploy === 'running' || deploy === 'queued') return 'Merged. Wait for deployment to finish.';
    if (deploy === 'deployed' && deployment.siteVerified === false) return 'Deployment finished. Orc could not verify the site. Check the log in Chat.';
    const state = deploy === 'deployed' ? 'Merged and deployed.' : 'Merged. Deployment is unconfirmed.';
    return steps === 0 ? state + ' No steps due now.' : state;
  }
  if (meta.status !== 'complete') return '';
  if (pr?.state === 'loading') return 'Checking the pull request status…';
  if (pr?.state === 'unavailable') return 'Could not confirm the pull request status. Try again.';
  const current = pr?.state ? { ...meta, prState: pr.state } : meta;
  if (current.prState === 'closed') return 'The pull request closed without merging.';
  if (current.prState === 'merged') return 'Pull request merged. Deployment is unconfirmed.';
  if (hasOpenPullRequest(current) || pr?.state === 'open' || pr?.state === 'draft') {
    if (prHasUnpushedCommits(current)) return 'The latest commits still need a push. Review them in Chat.';
    if (prBodyPending(current)) return 'The pull request is open. Review the unpublished description.';
    if (current.prState === 'draft') return 'Draft pull request. Review it before requesting feedback.';
    return 'Pull request open. Check the review before merging.';
  }
  return 'Run finished. Orc has no record of a deployment.';
}

function summaryText(text) {
  if (!text) return '';
  const html = outsideMarkdownHtml(text, { preview: true });
  if (html === null) return text;
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.textContent.trim();
}

// Retry only the missing part. A slow or failed picture lookup should
// never keep an available description off the screen.
function loadResult(previous, key, read, repaint, initial) {
  if (key && previous?.key === key) return previous;
  previous?.controller.abort();
  if (!key) return null;
  const entry = { key, value: initial, controller: new AbortController() };
  const { signal } = entry.controller;
  let timer, delay = 1000;
  async function load() {
    const value = await read(signal).catch(() => null);
    if (signal.aborted) return;
    if (value == null) {
      timer = setTimeout(load, delay);
      delay = Math.min(delay * 4, 60000);
      if (!entry.failed) {
        entry.failed = true;
        repaint();
      }
      return;
    }
    entry.value = value;
    repaint();
  }
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  load();
  return entry;
}

// Keep the result in the scrolling conversation. A long description must
// never crowd out the reply box or a real approval.
export function syncChatOutcome(view, busy, repaint, steps, details, deploy) {
  const { run, resultRow } = view;
  const host = resultRow.querySelector('.chat-outcome');
  lastChecklist = view.session.checklistKey === checklistKey(run)
    ? { key: view.session.checklistKey, count: steps } : null;
  const { urls } = resolvePrUrls(run.meta);
  const pr = urls.length === 1 && details.get(urls[0]);
  let line = !busy && deliveryLine(run, steps, pr, deploy || run.meta.deploy);
  // Chat may have no PR card, or several. Don't guess which PR is
  // still open from a run-list snapshot while Pull request has a fresher read.
  const disagreement = run.meta.prState && pr?.state !== run.meta.prState;
  if (line && run.meta.status === 'complete' && !run.meta.broughtToMainAt && urls.length && (!pr?.state || disagreement)) {
    line = urls.length === 1 ? 'Pull request created. The side panel has its current status.' : 'The side panel has the status of each pull request.';
  }
  const paths = line ? prBodyPaths(run) : [];
  const tour = line && walkthroughKey(run);
  const gate = run.meta.gateDigest;
  const same = view.resultGate === gate;
  const body = (paths.length || tour) && JSON.stringify([gate, run.files.filter(({ path }) => paths.includes(path))]);
  const evidence = view.resultText = loadResult(view.resultText, body, async signal => {
    const found = await readEvidence(run.id, signal, { denied: {} });
    return found && { ...found, summary: summaryText(found.summary) };
  }, repaint, same ? view.resultText?.value : null);
  const pictures = view.resultPictures = loadResult(view.resultPictures, tour && JSON.stringify([gate, tour]),
    signal => readWalkthroughSummary(run.id, signal), repaint, same ? view.resultPictures?.value : null);
  view.resultGate = gate;
  const slides = pictures?.value ? walkthroughSlides(pictures.value) : [];
  const card = slides.length ? pictureCard(view, pictures.value, repaint) : null;
  if (!card) dropPictures(view);
  // The pictures say what changed, so they stand in for the description's
  // summary. It waits for them, unless they are slow to come back.
  const waiting = pictures && !pictures.value && !pictures.failed;
  renderResult(host, line, {
    summary: card || waiting ? '' : evidence?.value?.summary, card,
    guide: pictures?.value && guideHtml(run.id, pictures.value) });
  return !host.hidden;
}

// The card's code and styles are Pull request's own, fetched for the first run
// that has pictures.
let cards = null, cardsLoading = null;
const loadCards = () => cardsLoading ??= Promise.all([import('./changes-walkthrough.js'), loadStyles(['/qa-tab.css', '/diff-panel.css'])])
  .then(([module]) => { cards = module; }, () => { cardsLoading = null; });

// The build's pictures, or null when there are none to show yet.
function pictureCard(view, data, repaint) {
  if (!cards) {
    loadCards().then(() => { if (cards) repaint(); });
    return null;
  }
  const pictures = cards.walkthroughPictures(view.run, data);
  if (!pictures.length) return null;
  const key = JSON.stringify(pictures), last = view.resultCard;
  if (last?.key === key) return last;
  const held = last?.node.contains(document.activeElement) ? document.activeElement : null;
  const card = view.resultCard = Object.assign(cards.mountWalkthrough(view.run, { pictures, state: 'ready', chat: true }, last), { key });
  // Off the page the old card has no height left to read.
  const height = last?.height;
  if (last) last.node.replaceWith(card.node);
  last?.destroy();
  if (!height) card.node.classList.add('changes-tour-loading');
  card.ready.then(() => {
    card.node.classList.remove('changes-tour-loading');
    if (held && view.resultCard === card && document.activeElement === document.body) card.takeFocus(held);
  });
  return card;
}

export function dropPictures(view) {
  view.resultCard?.destroy();
  view.resultCard?.node.remove();
  view.resultCard = null;
}

function guideHtml(id, { steps = [], pictures = [] }) {
  if (!steps.length && !pictures.length) return '';
  const at = guidePosition(id, steps);
  const index = steps.findIndex(step => step.id && step.id === at);
  const done = at === GUIDE_DONE;
  const label = !steps.length ? 'Review screenshots'
    : done ? 'Review again' : index >= 0 ? 'Resume walkthrough' : 'Walk me through it';
  const count = index >= 0 ? `Step ${index + 1} of ${steps.length}` : steps.length ? `${steps.length} step${steps.length === 1 ? '' : 's'}` : '';
  const reviewed = steps.filter(s => s.result?.verdict).length;
  const feedback = steps.filter(s => s.result?.verdict === 'fail' || s.result?.note);
  return `${done || feedback.length ? `<div class="guide-report"><strong>${done ? 'Walkthrough complete' : 'Your QA notes'}</strong>
      <span>${reviewed} of ${steps.length} tested by you</span>
      ${feedback.map(s => `<p>${s.result.verdict === 'fail' ? '<strong>Failed · </strong>' : ''}${esc(s.title)}${s.result.note ? `: ${esc(s.result.note)}` : ''}</p>`).join('')}</div>` : ''}
    <a class="walkthrough-start" href="#${encodeURIComponent(id)}/${QA_KEY}">${label}</a> <span class="guide-count">${count}</span>`;
}

function renderResult(host, line, { summary, card, guide }) {
  if (!summary && !card && !guide) {
    if (!host.hidden) { host.hidden = true; host.replaceChildren(); }
    return;
  }
  // A dialog returns focus to the exact button that opened it. Keep that
  // node through an arriving summary, a status change or a description update.
  if (host.hidden) {
    host.innerHTML = '<div class="run-outcome"></div>';
    host.hidden = false;
  }
  const status = host.querySelector(':scope > .run-outcome');
  if (status.textContent !== line) status.textContent = line;
  // The pictures and the Ship buttons already say so.
  status.hidden = Boolean(card) && line === READY;
  let paragraph = host.querySelector(':scope > p');
  if (!summary) paragraph?.remove();
  else {
    if (!paragraph) status.after(paragraph = document.createElement('p'));
    if (paragraph.textContent !== summary) paragraph.textContent = summary;
  }
  if (card && card.node.parentElement !== host) status.after(card.node);
  let launch = host.querySelector(':scope > .chat-guide');
  if (!guide) launch?.remove();
  else {
    if (!launch) {
      launch = document.createElement('div');
      launch.className = 'chat-guide';
      host.append(launch);
    }
    if (launch._html !== guide) launch.innerHTML = launch._html = guide;
  }
}

// The card goes on from the picture and mode full screen was left in.
export function followPictures(view, { run, picture, compare }) {
  if (view?.runId === run) view.resultCard?.follow(picture, compare);
}

export function doneBarHtml() {
  return `<div class="chat-done" role="region" aria-label="Run done" hidden>
    <div class="chat-done-copy">
      <div class="chat-done-head">
        <p class="chat-done-say"></p>
        <span class="chat-done-sep" aria-hidden="true">·</span>
        <span class="chat-done-stages" aria-label="Finish stages"><span class="chat-stage-done">Built</span><span aria-hidden="true">→</span><span class="chat-stage-current" aria-current="step">Delivered</span><span aria-hidden="true">→</span><span>Settled</span></span>
      </div>
      <p class="chat-done-note"></p>
    </div>
    <span class="chat-done-actions">
      <orc-icon-button class="chat-done-dismiss" size="compact" label="Dismiss" data-chat-action="dismiss-done">${CLOSE_ICON}</orc-icon-button>
      <orc-button class="chat-done-settle" variant="ghost" size="compact" data-chat-action="settle" hidden>Settle</orc-button>
      <orc-button class="chat-done-main" variant="primary" size="compact" data-chat-action="settle">Settle</orc-button>
      <span class="chat-done-push" hidden></span>
    </span>
  </div>`;
}

// What the done bar says over a review with nothing left to post.
const REVIEW_OVER = {
  posted: 'Your review is on GitHub.', approved: 'You approved this pull request.',
  merged: 'The pull request merged.', closed: 'The pull request closed.',
};

const settling = new Set();

export async function settleFromBar(runId, button, stepsTicked = false) {
  if (settling.has(runId) || button.hasAttribute('disabled')) return;
  settling.add(runId);
  button.toggleAttribute('disabled', true);
  try {
    await settleWithScene(runId, { stepsTicked });
  } finally {
    settling.delete(runId);
    button.toggleAttribute('disabled', false);
  }
}

export function syncDoneBar(done, run, { kind, review, push, body, awaitingMerge }, {
  stepsLeft, stepsWhere, stale = '', updating = false, updateError = '', reviewNews = false,
}) {
  const { meta } = run;
  done.dataset.kind = kind;
  done.hidden = false;
  const main = done.querySelector('.chat-done-main');
  const settle = done.querySelector('.chat-done-settle');
  const showStages = !review && !push && !meta.noDiffCompletion;
  const label = review ? 'Review done' : push ? 'Unpushed commits' : body ? 'PR body not updated' : 'Run done';
  if (done.getAttribute('aria-label') !== label) done.setAttribute('aria-label', label);
  const summary = meta.status === 'complete' && typeof meta.noDiffCompletion?.summary === 'string'
    ? meta.noDiffCompletion.summary.trim() : '';
  const say = [push ? 'Commits not on the PR yet.'
    : body ? updateError || 'PR body changes not on the PR yet.'
      : REVIEW_OVER[review] || summary || 'This run is done.',
    !push && !body && stepsLeft > 0 && `Tick, skip or close your steps${stepsWhere} to settle it.`,
    !review && stale].filter(Boolean).join(' ');
  const text = done.querySelector('.chat-done-say');
  if (text.textContent !== say) text.textContent = say;
  done.querySelector('.chat-done-sep').hidden = !showStages;
  done.querySelector('.chat-done-stages').hidden = !showStages;
  const stage = done.querySelector('.chat-stage-current');
  const stageLabel = isMerged(meta) ? 'Merged' : 'Delivered';
  if (stage.textContent !== stageLabel) stage.textContent = stageLabel;
  stage.classList.toggle('is-merged', isMerged(meta));
  const note = done.querySelector('.chat-done-note');
  note.hidden = push || awaitingMerge;
  const noteText = review ? `Closes this session.${['merged', 'closed'].includes(review) ? '' : ' The PR stays in Your reviews while it is open.'}`
    : meta.noDiffCompletion ? 'Settle closes this session and keeps the result.'
      : 'Closes its session, terminals and worktree; keeps the branch and PR.';
  if (note.textContent !== noteText) note.textContent = noteText;
  const variant = review && reviewNews ? 'ghost' : 'primary';
  if (main.getAttribute('variant') !== variant) main.setAttribute('variant', variant);
  main.hidden = push;
  main.dataset.chatAction = body ? 'pr-body-update' : 'settle';
  const mainLabel = body ? (updating ? 'Updating PR body…' : 'Update PR body') : 'Settle';
  if (main.textContent !== mainLabel) main.textContent = mainLabel;
  const blocked = stepsLeft > 0 || settling.has(run.id);
  main.toggleAttribute('disabled', body ? updating : blocked);
  // Update PR body leaves a quieter Settle only when Orc cannot see the PR merge.
  settle.hidden = push || !body || awaitingMerge;
  settle.toggleAttribute('disabled', updating || blocked);
}
