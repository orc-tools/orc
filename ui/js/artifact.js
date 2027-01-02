import { addResultTabs, ASSETS, CHANGES, hasDescription, isResultTab } from './run-results.js';
import { hasAssets } from './assets-state.js';
import { PR_PANEL, prPanelSheet } from './pr-panel-state.js';
// orc-ui: Artifact shell: tabs and version history.

import { chatTabAvailable, mediaKind } from './chat-timeline.js';
import { refresh, bindRunNavigation, hasRunSnapshot, markRunRead, reflectRunChange, revealDiffPanel, closeSidePanelSheet } from './panel-navigation.js';
import { readScroll, saveScroll } from './artifact-load.js';
import { loadFile } from './artifact-content.js';
import { requestControlSection } from './control.js';
import { byPeople, prChipContent, resolvePrUrls } from './pr-badge.js';
import { harnessMark, LINEAR_MARK_SVG, SLACK_MARK_SVG } from './agent-marks.js';
import { $, CHAT_KEY, CLARIFICATION_PAGE, LABELS, PLANNING_PAGE, calendarAvailable, deliveryTagHtml, serversTaskTagHtml, DECISION_FILES, GEAR_ICON, SOURCE_LABELS, announce, artifactPageUnloading, canonicalPhase, captureFocus, currentArtifactLoad, doneSettled, esc, fileUrl, flashcardMeeting, flashcardWhen, hasOwnedLivePane, hideTabHoverIndicator, isFinalReady, isMergedToParent, isPlanBuiltInRun, isPlanningRun, isPresentReady, isQuestionRun, isShipReady, isSidebarDone, mediaSignature, moveTabHoverIndicator, moveTabIndicator, prPushPending, prRepliesPending, pullRequestKey, renderedArtifactKey, requestedArtifactKey, restoreFocus, restoreTabIndicator, reviewParent, runById, runTimesHtml, runs, setCurrentArtifactLoad, setRenderedArtifactKey, setRequestedArtifactKey, versionLabel, CONTROL_KEY, PR_BODY_RE, linkedMarkdownTab, tabsFor, showMainView } from './core.js';
import { followOpenRun, groupedPlanBuild, isSettledByHand, renderList, settleWithScene, syncSettledRuns } from './filters.js';
import { showToast } from './toast.js';
import { batchNextLink } from './sidebar-batches.js';
import { dismissSidebarEvent } from './sidebar-edge-cue.js';
import { renderCodexQuestions } from './pending-questions.js';
import { TERMINAL_ICON, handPlanPageOver, isTerminalOpen, mcpMounted, openAnswerMode, openRunAsset, planPageMounted, reviewTabMounted, syncAnswerCard, syncAnswerMode, unmountMcp, unmountPlanPage, unmountReviewTab, updateEvalsPage, updateMcpRun, updatePlanPage, updateReviewTab } from './secondary-screens.js';
import { DIFF_ICON, isDiffPanelOpen, sidePanelAvailable, syncDiffPanel } from './diff-panel-state.js';
import { amAskHolds, markSentQuestions, questionsPending, releaseSentQuestions, settleSentQuestions } from './answer-mode-state.js';
import { landingTab, recordPlanReveal, revealedMeta } from './plan-reveal.js';
import { selectReview } from './review-panel.js';
import { EVALS_REPORT } from './evals-state.js';
import { isPlanRevealPending, isPlanTabHidden, isPlanningComplete, isProjectRedirect, planOf, presentRun, runGroupOf } from './run-presentation.js';
import { chatMounted, parkQuestionCards, sessionTakesChat, updateChatRun } from './chat.js';
import { FACTORY_KEY, factoryMounted, unmountFactory, updateFactoryRun } from './secondary-screens.js';
import { appChipsHtml } from './app-chips.js';
import { runLinkBadges } from './run-link-chips.js';
import { MCP_KEY, mcpTabAvailable } from './mcp-state.js';
import { isMainTab, mainTabsFor, unmountMainTab, updateMainTab, watchMainTabs } from './plugin-main-tabs.js';
import { ampThreadNotice, ampThreadUrl } from './plugin-threads.js';
import { PR_COMMENTS_TAB, REVIEW_KEY, loadPrReview, prDraftFile, reviewTabAvailable } from './pr-review-state.js';
import { planPageShows } from './plan-page-state.js';
import { docPlace, pullRequestQa, QA_KEY, qaTabAvailable, qaBrowserEnabled, runDocs } from './qa-launch.js';
import { renderEmptyStateSlot, renderThemeTabBar } from './theme-components.js';
import { hintedLabel, shortcutHint } from './shortcuts.js';

// A checklist: the QA window's steps.
const QA_ICON = '<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7 2 2 4-4"/><path d="m3 17 2 2 4-4"/><path d="M13 7h8"/><path d="M13 17h8"/></svg>';

// The reaction the review post has: eyes once picked up, a check once done.
const SLACK_REVIEW_STATES = {
  'picked-up': ['👀', 'picked up'],
  approved: ['✅', 'done'],
  waiting: ['', 'no reaction yet'],
};

// Keep the shell-wide focus-modality contract independent of optional
// artifact features. Pointer-focused text controls use their border cue;
// keyboard-focused controls retain the full focus ring.
const orcTextEntry = el => el instanceof Element
  && el.matches('textarea, select, orc-select, orc-model-select, input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"])');
document.addEventListener('pointerdown', e => {
  const t = e.target instanceof Element && e.target.closest('input, textarea, select, orc-select, orc-model-select');
  if (orcTextEntry(t)) t.dataset.suppressFocusRing = '';
}, true);
document.addEventListener('input', e => {
  if (orcTextEntry(e.target)) e.target.dataset.suppressFocusRing = '';
}, true);
document.addEventListener('focusout', e => {
  if (document.hasFocus() && orcTextEntry(e.target)) delete e.target.dataset.suppressFocusRing;
}, true);
let orcPointerModality = false;
document.addEventListener('pointerdown', () => { orcPointerModality = true; }, true);
document.addEventListener('keydown', () => { orcPointerModality = false; }, true);
document.addEventListener('focusin', e => {
  if (!orcPointerModality || !orcTextEntry(e.target)) return;
  (e.target.closest('.newconv-prompt') || e.target).dataset.suppressFocusRing = '';
}, true);

const PHASE_TAB = {
  plan: ['plan.html'],
  // Build keeps the review pages ahead of Plan, but lands on Plan in practice:
  // virtual_gate_entries withholds an in-progress review tab entirely, so the
  // list falls through while the build runs. Once a build gate is actually
  // pending, build-review.html exists and this must land on it.
  build: ['review.html', 'audit.html', 'build-review.html', 'plan.html'],
  ponytail: ['review.html', 'audit.html', 'build-review.html', 'plan.html'],
  mvp: ['mvp/mvp.html', 'plan.html'],
  review: ['review.html', 'audit.html', 'build-review.html'],
  a11y: ['review.html', 'audit.html', 'build-review.html'],
  analytics: ['review.html', 'audit.html', 'build-review.html'],
  audit: ['review.html', 'audit.html', 'build-review.html'],
  qa: ['recap/recap.html', 'qa-review.html', 'review.html', 'audit.html', 'build-review.html'],
  recap: ['recap/recap.html'],
  docs: ['docs/feature.md'],
  present: ['present/present.html', 'recap/recap.html'],
  done: ['present/present.html', 'recap/recap.html'],
  clarification: ['__chat__'],
  planning: ['planning/planning.html'],
  verify: ['verification-receipt.json', 'build-summary.md', 'plan.html'],
  ship: ['ship/ship.html', 'verification-receipt.json'],
};
const REVIEW_RECAP_PAGE = 'review/recap.html';
const PLANNING_TAB = 'planning/planning.html';
function defaultTab(meta, tabs, files = []) {
  // An answered question reads as its conversation; answer.md stays the
  // landing only for a run whose conversation Orc cannot read.
  if (isQuestionRun(meta, files)) return tabs.some(t => t.key === CHAT_KEY) ? CHAT_KEY : 'answer.md';
  // A review reads in Chat with its recap in the side panel; the recap page
  // is the landing only for an old review whose conversation Orc cannot read.
  if (meta.route === 'local-review') return tabs.some(t => t.key === CHAT_KEY) ? CHAT_KEY : REVIEW_RECAP_PAGE;
  const prPlan = prPlanTab(meta, tabs);
  if (prPlan) return prPlan;
  // A planning session has one page whatever its phase says, closed or not.
  if (isPlanningRun(meta) && tabs.some(t => t.key === PLANNING_TAB)) return PLANNING_TAB;
  // While the agent is working, what it is doing right now is the
  // conversation; a gate or a finished run still opens on its artifact.
  if (meta.status === 'running' && tabs.some(t => t.key === CHAT_KEY)) return CHAT_KEY;
  const phase = canonicalPhase(meta.phase, meta.lifecycleVersion);
  const phaseTabs = [3, 4].includes(meta.lifecycleVersion) && phase === 'done'
    ? PHASE_TAB.ship : PHASE_TAB[phase];
  for (const key of phaseTabs || []) {
    if (tabs.some(t => t.key === key)) return key;
  }
  return tabs[0] && tabs[0].key;
}

// Evals opens on its comparison, including while candidates are running.
function openingTab(meta, tabs, files = []) {
  if (meta.route === 'evals') return EVALS_REPORT;
  const prPlan = prPlanTab(meta, tabs);
  if (prPlan) return prPlan;
  return tabs.some(t => t.key === CHAT_KEY) ? CHAT_KEY : defaultTab(meta, tabs, files);
}

// TESTABLE: PR comments round tab policy
// A round waiting on the user finishes in Chat (pr-round-card.js), so its PR
// comments tab never opens by itself; it stays the record of the threads.
// The round's button hands the push to the session, so its progress shows in
// the conversation.
function prRoundSent(prevMeta, meta) {
  return prevMeta?.status === 'awaiting-gate' && meta.status === 'running'
    && (prPushPending(meta) || prRepliesPending(meta));
}
// Before it changes anything, a round asks what to do about each comment,
// and the PR comments tab is its plan (ui/run_pr_plan.py): the run opens there.
function prPlanTab(meta, tabs) {
  return meta.status === 'awaiting-gate' && meta.prFeedback?.state === 'awaiting-answers'
    && tabs.some(tab => tab.key === PR_COMMENTS_TAB) ? PR_COMMENTS_TAB : null;
}
// END TESTABLE: PR comments round tab policy

const REVIEW_TABS = new Set(['review.html', 'audit.html', 'build-review.html']);
function lifecycleTabs(meta, tabs, chat) {
  if (meta.route === 'evals') {
    return [{ key: EVALS_REPORT, label: LABELS[EVALS_REPORT] }, ...tabs.filter(tab => tab.key === '__shots__')];
  }
  if (meta.route === 'local-review') return chat ? [] : tabs.filter(tab => tab.key === REVIEW_RECAP_PAGE);
  // A planning session owns no lifecycle artifact; a Notion draft drafted on
  // request is linked from the header, not a tab. Its Planning tab waits for
  // the plan reveal wherever Chat can carry the session.
  if (isPlanningRun(meta)) {
    if (chat && isPlanTabHidden(meta)) return [];
    // Once the rounds are over the page is the plan, and is named for it.
    // Keep the Plan tab present even when a cached file list has not picked up
    // planning/planning.html yet.
    // A design run names its page for the work from the first moment.
    if (meta.designMode && meta.planning?.designStage) return [{ key: PLANNING_TAB, label: 'Design' }];
    if (isPlanningComplete(meta)) return [{ key: PLANNING_TAB, label: meta.designMode ? 'Design' : 'Plan' }];
    return tabs.filter(tab => tab.key === PLANNING_TAB).map(tab => (meta.designMode ? { ...tab, label: 'Design' } : tab));
  }
  if (meta.lifecycleVersion === 4) {
    // The side panel's Pull request replaces the Ship page, whatever the run's status.
    const allowed = new Set([
      'clarification/clarification.html', 'plan.html', 'build-summary.md',
      'docs/feature.md', 'pr-comments.html',
    ]);
    return tabs.filter(tab => allowed.has(tab.key));
  }
  if (meta.lifecycleVersion === 3) {
    const allowed = new Set([
      'clarification/clarification.html', 'plan.html', 'build-summary.md',
      'verification-receipt.json', 'ship/ship.html', 'docs/feature.md',
      'pr-comments.html',
    ]);
    return tabs.filter(tab => allowed.has(tab.key));
  }
  tabs = tabs.filter(tab => tab.key !== 'build-summary.md');
  if (meta.mode !== 'gated' || meta.mvpCheckpointVersion !== 2) return tabs;
  const mvp = tabs.find(tab => tab.key === 'mvp/mvp.html');
  if (!mvp) return tabs;
  const ordered = tabs.filter(tab => tab !== mvp);
  const reviewIdx = ordered.findLastIndex(tab => REVIEW_TABS.has(tab.key));
  if (reviewIdx === -1) return tabs;
  ordered.splice(reviewIdx + 1, 0, mvp);
  return ordered;
}

// The title keeps clear of the run tools in the header's corner, which are as
// wide as their buttons and the side panel button's label make them, and on a
// phone on its side of the tabs beside them too. With the side panel open a
// cut title shows itself whole on hover. Compare the markup we sent, not the
// DOM the tooltip and Branch counts decorate, or polls replace focused links.
let lastTitleHtml, lastLinksHtml;
const runTitleRoom = typeof ResizeObserver === 'function' ? new ResizeObserver(fitRunTitle) : null;
// A theme's title font can arrive late and push the chips below the title
// without resizing anything observed.
globalThis.document?.fonts?.addEventListener?.('loadingdone', fitRunTitle);
function fitRunTitle() {
  const tools = $('links').querySelector('.run-tools');
  const shell = $('head').parentElement;
  const text = $('title').querySelector('.run-title-text');
  // Read everything first: a write in between lays the whole page out again.
  const room = {
    ...(tools?.offsetWidth && { '--run-tools-width': tools.getBoundingClientRect().width }),
    // Turns and Share take room beside the tabs in the landscape header.
    '--run-tabs-width': $('tabbar').getBoundingClientRect().width,
    // What the title and the tabs would like, for the one row QA folds them to.
    ...(text && { '--run-title-width': text.scrollWidth + 1 }),
    '--run-tab-list-width': $('tabs').scrollWidth,
  };
  const cut = text && text.scrollWidth > text.clientWidth;
  for (const [name, width] of Object.entries(room)) {
    const value = `${Math.ceil(width)}px`;
    if (shell.style.getPropertyValue(name) !== value) shell.style.setProperty(name, value);
  }
  if (text) text.title = cut ? text.textContent : '';
  // The room just set can push the chips below the title, so this reads the
  // new layout. Chips beside the title start well above its foot.
  $('links').toggleAttribute('data-below',
    !!text && $('links').getBoundingClientRect().top > text.getBoundingClientRect().bottom - 8);
}
// A rename shows at once, before the next poll repaints the header.
export function setRunTitleText(title) {
  const text = $('title')?.querySelector('.run-title-text');
  if (!text) return;
  lastTitleHtml = null;
  text.textContent = title;
  fitRunTitle();
}
// Observing reports each size once this frame is laid out and before it is drawn.
// Measuring here instead laid out the chat being left, which made opening the
// next run hitch in WebKit.
function watchRunTitleRoom() {
  if (!runTitleRoom) return fitRunTitle();
  runTitleRoom.disconnect();
  for (const node of [$('title'), $('title').querySelector('.run-title-text'), $('links'), $('links').querySelector('.run-tools'), $('tabbar'), $('tabs')]) {
    if (node) runTitleRoom.observe(node);
  }
}

// Leave the node alone when a poll repaints the same markup.
export function paintHtml(node, html) {
  if (node.innerHTML !== html) node.innerHTML = html;
}

// The server names these only at an open gate whose session has gone idle:
// they no longer hold the gate, but a reader should know what is still running.
function backgroundTasksNote(tasks) {
  if (!Array.isArray(tasks) || !tasks.length) return '';
  const count = tasks.length === 1 ? '1 background task' : `${tasks.length} background tasks`;
  const title = `${count} still running:\n${tasks.join('\n')}`;
  return `<span class="background-tasks" title="${esc(title)}">${count} running: <code>${esc(tasks[0])}</code></span>`;
}

// BEGIN recap-version-feedback
function planRefinementHtml(id, refinement, open) {
  if (!refinement) return '';
  const changes = refinement.changes || {};
  const changeRows = [
    ['Updated', changes.updatedSections],
    ['Added', changes.addedSections],
    ['Removed', changes.removedSections],
  ].filter(([, sections]) => Array.isArray(sections) && sections.length)
    .map(([label, sections]) => `<li><strong>${label}:</strong> ${esc(sections.join(', '))}</li>`);
  const added = Number(changes.linesAdded) || 0;
  const removed = Number(changes.linesRemoved) || 0;
  const details = Array.isArray(changes.details) ? changes.details : [];
  details.forEach(detail => {
    const delta = detail.before && detail.after
      ? `${detail.before} → ${detail.after}`
      : detail.after ? `Added: ${detail.after}` : detail.before ? `Removed: ${detail.before}` : '';
    if (delta) changeRows.push(`<li><strong>${esc(detail.section || 'Change')}:</strong> ${esc(delta)}</li>`);
  });
  if (added || removed) {
    changeRows.push(`<li class="refinement-stats">${added} line${added === 1 ? '' : 's'} added · ${removed} line${removed === 1 ? '' : 's'} removed</li>`);
  }
  const nextPath = refinement.nextPath;
  const feedback = Array.isArray(refinement.feedback) ? refinement.feedback : [];
  const feedbackRows = feedback.map(thread => {
    const messages = Array.isArray(thread.messages) && thread.messages.length
      ? thread.messages.map(message => `<p><strong>${message.actor === 'agent' ? 'Agent' : 'You'}:</strong> ${esc(message.body || '')}</p>`).join('')
      : `<p><strong>You:</strong> ${esc(thread.question || thread.anchor?.exact || 'Feedback')}</p>`
        + (thread.replies || []).map(reply => `<p><strong>Agent:</strong> ${esc(reply)}</p>`).join('');
    const refs = (thread.resultRefs || []).map(ref => {
      if (!ref || typeof ref !== 'object' || !ref.path) return '';
      return `<a href="${esc(`#${encodeURIComponent(id)}/${String(ref.path).replace(/^\/+/, '')}`)}">${esc(ref.label || 'View result')} →</a>`;
    }).join(' ');
    const outcome = [thread.status, thread.resolved ? 'resolved' : '', thread.action].filter(Boolean).join(' · ');
    return `<div class="refinement-feedback-thread">
      ${messages || '<p class="refinement-empty">No messages recorded.</p>'}
      ${outcome ? `<p><strong>Outcome:</strong> ${esc(outcome)}</p>` : ''}
      ${refs ? `<p class="artifact-thread-links">${refs}</p>` : ''}
    </div>`;
  }).join('');
  const hintBits = [];
  if (Array.isArray(changes.updatedSections) && changes.updatedSections.length) {
    hintBits.push(`Updated: ${changes.updatedSections.join(', ')}`);
  }
  if (added || removed) hintBits.push(`+${added} · −${removed}`);
  const hint = hintBits.join(' · ');
  return `<orc-accordion class="plan-refinement"${open ? ' open' : ''}>
      <span slot="summary">Refinement context${hint ? `<span class="refinement-hint">${esc(hint)}</span>` : ''}</span>
      ${feedbackRows ? `<div class="refinement-block"><h3>Comment threads and outcomes</h3>${feedbackRows}</div>` : ''}
      <div class="refinement-block">
        <h3>${refinement.current ? 'Current plan state' : 'What changed in the next version'}</h3>
        ${refinement.current ? '<p class="refinement-empty">These comments are attached to the current plan.</p>'
          : changeRows.length ? `<ul class="refinement-changes">${changeRows.join('')}</ul>` : '<p class="refinement-empty">No text changes detected.</p>'}
        ${nextPath ? `<a class="refinement-next" href="#${encodeURIComponent(id)}/${esc(nextPath)}">View next version →</a>` : ''}
      </div>
    </orc-accordion>`;
}

function renderVersionBanner(banner, id, current, snap, snaps = [], latestFeedback = []) {
  const currentThreads = !snap && current === 'plan.html' && Array.isArray(latestFeedback) ? latestFeedback : [];
  banner.hidden = !snap && !currentThreads.length;
  banner.innerHTML = snap
    ? `<div class="version-banner-head"><strong>Viewing version from ${esc(versionLabel(snap.ts))}</strong><a href="#${encodeURIComponent(id)}/${esc(current)}">Back to Latest</a></div>`
      + (current === 'plan.html' ? planRefinementHtml(id, snap.refinement, true) : '')
      + (['present/present.html', 'recap/recap.html'].includes(current) && Array.isArray(snap.feedback)
        ? snap.feedback.map(text => `<div class="version-feedback">
            <label>Feedback submitted on this version</label>
            <textarea rows="3" readonly disabled>${esc(text)}</textarea>
          </div>`).join('')
        : '')
    : (currentThreads.length
        ? `<div class="version-banner-head"><strong>Comments on this plan</strong></div>${planRefinementHtml(id, { answers: [], changes: {}, feedback: currentThreads, current: true }, false)}` : '');
  const status = typeof $ === 'function' ? $('version-banner-status') : null;
  if (status) {
    status.textContent = '';
    if (!banner.hidden) requestAnimationFrame(() => { status.textContent = snap ? `Viewing version from ${versionLabel(snap.ts)}.` : 'Plan feedback history available.'; });
  }
}
// END recap-version-feedback


// TESTABLE: pending-run placeholder scene
// A run stub that's still being surfaced (server has created it but no
// artifacts exist yet) gets an animated forging scene instead of the bare
// "No artifacts yet" empty state. Decorative SVG only — the accessible
// content is the status text below it.
function runPendingPlaceholderHtml() {
  return `<div class="run-placeholder">
    <svg class="rp-orc" viewBox="0 0 220 170" aria-hidden="true">
      <defs><linearGradient id="orc-skin-forge" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9dc76b"/><stop offset="1" stop-color="#53743a"/></linearGradient><clipPath id="orc-forge-tile"><rect x="8" y="38" width="104" height="104" rx="24"/></clipPath></defs>
      <g class="rp-anvil">
        <rect x="138" y="130" width="36" height="8" rx="2" fill="color-mix(in srgb, var(--muted) 70%, var(--heading))"/>
        <rect x="146" y="118" width="20" height="12" fill="color-mix(in srgb, var(--muted) 60%, var(--panel))"/>
        <path d="M124 106 h64 l-8 12 h-48 z" fill="var(--muted)"/>
      </g>
      <circle class="rp-workpiece" cx="156" cy="100" r="7" fill="var(--accent)"/>
      <g class="rp-arm">
        <path d="M96 100 L126 78 L140 62 L150 70 L134 84 L106 108 Z" fill="url(#orc-skin-forge)" stroke="#202722" stroke-width="4" stroke-linejoin="round"/>
        <path d="M136 42 l26 11 l-7 16 l-26 -11 Z" fill="var(--muted)" stroke="#202722" stroke-width="3" stroke-linejoin="round"/>
      </g>
      <image href="/pwa/icon-192.png?v=3d-1" x="8" y="38" width="104" height="104" clip-path="url(#orc-forge-tile)"/>
      <g class="rp-sparks">
        <circle class="rp-spark s1" cx="160" cy="94" r="2.4" fill="var(--yellow)"/>
        <circle class="rp-spark s2" cx="166" cy="98" r="2" fill="var(--orange)"/>
        <circle class="rp-spark s3" cx="153" cy="90" r="1.8" fill="color-mix(in srgb, var(--yellow) 45%, var(--panel))"/>
      </g>
    </svg>
    <div class="rp-text" role="status">
      <p class="rp-caption">Forging artifacts…</p>
      <p class="rp-sub">Awaiting artifacts — run is starting</p>
    </div>
  </div>`;
}
// END TESTABLE: pending-run placeholder scene

// Send an answer to the question the run's pane is blocked on. The server
// Escapes the picker and pastes into the prompt, so a pick and a typed reply
// are the same request. The question hides on send and comes back with its
// controls and draft on failure — the pane is still waiting then.
function wirePendingAnswer(id, host) {
  const controls = [...host.querySelectorAll('button, input')];
  const restoreReply = typedReply => {
    const input = $('pending-q')?.querySelector('#pq-reply-text');
    if (input && typedReply && !input.value) input.value = typedReply;
  };
  const send = async (text, typedReply = '') => {
    if (!text.trim()) return;
    controls.forEach(c => { c.disabled = true; });
    const sent = markSentQuestions(id);
    announce('sending answer…');
    let res;
    try {
      res = await fetch(`/runs/${encodeURIComponent(id)}/answer-question`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
    } catch {
      releaseSentQuestions(id, sent);
      controls.forEach(c => { c.disabled = false; });
      restoreReply(typedReply);
      return showToast('Your answer was not sent: Orc is not answering. Try again in a moment.');
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      releaseSentQuestions(id, sent);
      controls.forEach(c => { c.disabled = false; });
      restoreReply(typedReply);
      return showToast(body.error || 'Your answer was not sent. Try again.');
    }
    settleSentQuestions(id, sent);
    announce('answer sent to the terminal');
    refresh({ force: true });
  };
  host.querySelectorAll('.pq-pick').forEach(b => {
    b.onclick = () => send(b.dataset.answer);
  });
  const form = host.querySelector('.pq-reply');
  if (form) form.onsubmit = e => {
    e.preventDefault();
    const typed = form.querySelector('input').value;
    send(typed, typed);
  };
}

function paintRunTimes(run) {
  const html = run ? runTimesHtml(run) : '';
  paintHtml($('run-times'), html);
  $('run-times').hidden = !html;
}
// A 304 poll repaints nothing, so relative times need their own clock.
setInterval(() => {
  if ($('tabs').hidden) return;
  const id = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  paintRunTimes(runById(id));
}, 30000);

// What the main area says until a run or a page fills it. A theme that arrives draws it again.
const NO_RUN = { kind: 'no-run', message: 'Select a run', hasDiff: false, runId: null };
let mainPlaceholder = NO_RUN;
/** Asks for a run, or names what is `loading`. A wait that is `late` shows only once it is long enough to notice. */
export function setMainPlaceholder(wait = {}) {
  mainPlaceholder = { ...NO_RUN, ...wait };
  $('empty').classList.toggle('late-wait', Boolean(wait.late));
  if (wait.ampThread) $('empty').replaceChildren(ampThreadNotice(wait.ampThread));
  else renderEmptyStateSlot($('empty'), mainPlaceholder);
}
export function openRun(id, file, opts) {
  let run = typeof runById === 'function' ? runById(id) : runs.find(r => r.id === id);
  // A plan paired with its build shows as the build: its links, and a plan
  // page still open when Start work's build arrives, move to the build's
  // same tab. location.replace tells every hash listener, the terminal too.
  const pairedBuild = groupedPlanBuild(run);
  if (pairedBuild && (!file || [CHAT_KEY, FACTORY_KEY, PLANNING_TAB].includes(file.split('?')[0]))) {
    location.replace(`#${encodeURIComponent(pairedBuild.id)}${file ? `/${file}` : ''}`);
    return;
  }
  if (file?.startsWith(`${CHAT_KEY}?`)) file = CHAT_KEY;
  const bare = !file;
  if (!run) {
    // Plugin routes get first refusal. Old links still work when signed out
    // or when the plugin no longer registers its conversation view.
    if (id === 'amp-thread' && ampThreadUrl(file)) {
      showMainView('empty');
      setMainPlaceholder({ ampThread: file });
      return;
    }
    // orc:// links can target a run started while the window was
    // hidden (polling pauses on document.hidden) — fetch a fresh list once
    // before giving up instead of silently doing nothing
    if (!opts || !opts.retried) {
      const requestedHash = location.hash;
      // Another screen may have cleared the pane. A run on screen stays until this one arrives.
      if ($('content').hidden) showMainView('empty');
      setMainPlaceholder({ message: 'Loading run…', loading: true, runId: id });
      refresh({ force: true, openingHash: requestedHash }).then(() => {
        if (location.hash === requestedHash) openRun(id, file, { ...opts, retried: true });
      }).catch(() => {}).finally(() => setMainPlaceholder());
    } else {
      showToast('Couldn’t find this run on this computer. Check the link and try again.');
    }
    return;
  }
  const parent = reviewParent(run);
  if (parent && (!file || file === REVIEW_RECAP_PAGE || file === 'review/recap.mdx')) {
    selectReview(parent.id, run.id);
    const parentTab = '__reviews__';
    history.replaceState(null, '', `#${encodeURIComponent(parent.id)}${parentTab ? `/${parentTab}` : ''}`);
    openRun(parent.id, parentTab, opts);
    return;
  }
  const focus = captureFocus();
  if (!opts?.sidebarActivated) {
    document.querySelectorAll('.run').forEach(el =>
      el.classList.toggle('active', el.dataset.id === id));
  }
  followOpenRun(id);
  dismissSidebarEvent(id);
  if (run.meta?.unread) run = markRunRead?.(run) || run;
  $('empty').hidden = true;
  $('head').hidden = $('tabs').hidden = $('content').hidden = false;

  // Opening a run without naming a tab lands on its plan until work from it
  // starts, including after a bare link waits for a fresh run list.
  const planLanding = bare ? landingTab(run) : null;
  if (planLanding) file = planLanding;
  // Opening a finished plan records the reveal in the background and renders
  // the Plan tab on the first paint instead of flashing Chat first.
  if (file === PLANNING_PAGE && isPlanRevealPending(revealedMeta(run))) {
    recordPlanReveal(run);
  }
  const meta = revealedMeta(run);
  const paths = run.files.map(f => f.path);
  const { header, badges } = presentRun({ ...run, meta });
  const answered = badges.answered;
  // decisions.md/.log lost their tab — links minted back then (chat logs, skill
  // docs) land on the Decisions row of Run settings, where the trail now lives,
  // instead of silently falling through to the run's default tab.
  const decisionsLink = DECISION_FILES.includes(file);
  if (decisionsLink) {
    file = CONTROL_KEY;
    requestControlSection(id, 'decisions');
  }
  const archivedBriefLink = file === 'grilling.html';
  if (archivedBriefLink) file = paths.includes('grilling.mdx') ? 'grilling.mdx' : null;
  // Clarification links in chat replies and notifications land in Answer mode.
  const clarificationLink = file === CLARIFICATION_PAGE;
  if (clarificationLink) {
    file = CHAT_KEY;
    if (questionsPending(run) || amAskHolds(run)) openAnswerMode(id);
  }
  // While the plan is still hidden (rounds open or cancelled), a planning link
  // opens in Chat and Answer mode instead of a hidden tab.
  const planningLink = file === PLANNING_PAGE && isPlanTabHidden(meta) && chatTabAvailable(run);
  if (planningLink) {
    file = CHAT_KEY;
    if (questionsPending(run) || amAskHolds(run)) openAnswerMode(id);
  }
  // Diff lost its tab to the diff panel (⌘B). A link minted back then opens
  // the panel over the run's default tab, and the hash drops it below so a
  // later poll cannot reopen a panel the user has since closed.
  const gameMenu = /^__game_menu_([0-9a-f]{24})__$/.exec(file || '');
  if (gameMenu) {
    file = null;
    const launch = meta.gameLaunches?.find(scene => scene.sceneKey === gameMenu[1]);
    if (launch) window.orcShowGameActions(run, launch);
    else showToast('This game scene is no longer available on the host.');
  }
  if (file === '__game_assets__') file = ASSETS;
  const diffLink = file === 'diff.patch';
  if (diffLink) file = null;
  // The pull request reads in the side panel, beside Chat. A link to one of
  // several descriptions scrolls the panel to it.
  if (file === CHANGES && !hasDescription(run) && hasAssets(run)) file = ASSETS;
  const prPanelLink = file === PR_PANEL;
  const prBodyLink = prPanelLink || file === CHANGES || file === 'pr-body.md' || PR_BODY_RE.test(file || '')
    || (meta.lifecycleVersion === 4 && file === 'ship/ship.html');
  const group = PR_BODY_RE.test(file || '') ? file : null;
  const recap = meta.route === 'local-review';
  if (prBodyLink) file = recap ? '__recap__' : null;
  const recapLink = meta.route === 'local-review' && chatTabAvailable(run)
    && (file === REVIEW_RECAP_PAGE || file === 'review/recap.mdx');
  if (recapLink) file = '__recap__';
  const evalsLink = meta.route === 'evals' && file === '__evals__';
  if (evalsLink) file = EVALS_REPORT;
  if (answered && file === 'answer.md' && chatTabAvailable(run)) file = '__answer__';
  // Direct hash link to a video file opens the in-window full-screen viewer.
  const videoLink = file && mediaKind(file) === 'video' ? file : null;
  if (videoLink) {
    file = null;
    openRunAsset(run, videoLink, { play: true });
    history.replaceState(null, '', `#${encodeURIComponent(id)}`);
  }
  if (file === 'diagram.md' && paths.includes(file)) file = '__diagram__';
  if (file === 'docs/tech-doc.md' && paths.includes(file)) file = '__techdoc__';
  const releaseBadge = !meta.releaseVersion ? '' : meta.releaseInSettings
    ? ` <a class="settings-version" href="#changelog" aria-label="View release ${esc(meta.releaseVersion)} in changelog">${esc(meta.releaseVersion)}</a>`
    : ` <span class="settings-version" aria-label="Release ${esc(meta.releaseVersion)}">${esc(meta.releaseVersion)}</span>`;
  const deliveryTag = deliveryTagHtml(meta, { files: paths });
  const serversTag = serversTaskTagHtml(meta);
  const ticket = meta.linearTicket;
  const ticketBadge = !ticket ? '' : (() => {
    const content = `${LINEAR_MARK_SVG}${esc(ticket.ref)}`;
    return ticket.url
      ? ` <a class="linear-ticket" href="${esc(ticket.url)}" target="_blank" rel="noopener" aria-label="Linear ticket ${esc(ticket.ref)}">${content}</a>`
      : ` <span class="linear-ticket" title="Linear ticket">${content}</span>`;
  })();
  const titleHtml = `<span class="run-title-text">${esc(meta.title || run.id)}</span>`
    + ticketBadge
    + (serversTag ? ` ${serversTag}` : '')
    + releaseBadge
    + (deliveryTag ? ` ${deliveryTag}` : '');
  const titleChanged = lastTitleHtml !== titleHtml;
  if (titleChanged) $('title').innerHTML = lastTitleHtml = titleHtml;
  $('title').title = run.id;
  // Keep the header as a compact launch strip. Metadata and lifecycle
  // controls remain directly reachable from the selected run's settings cog.
  const links = [];
  // Servers go first, then a headless turn's outcome and background
  // tasks, then the badge pills (source link, PRs, linked runs). Anything new
  // goes after those.
  // Frozen repository delivery is authoritative when present. The flattened
  // prUrls field remains a compatibility projection for older clients.
  const { urls: prUrls, groupedPrs } = resolvePrUrls(meta);
  // A source that is one of the header's PRs (or a review or comment on it)
  // already has its PR chip, so it gets no Source chip of its own.
  const sourcePr = pullRequestKey(meta.sourceUrl);
  const sourceIsPr = !!sourcePr && prUrls.some(url => pullRequestKey(url) === sourcePr);
  const sourceLink = !meta.parentRunId && meta.sourceUrl && !(ticket && meta.source === 'linear') && !sourceIsPr
    ? `<a href="${esc(meta.sourceUrl)}" target="_blank">${esc(SOURCE_LABELS[meta.source] || 'Source')} ↗</a>`
    : '';
  // A flashcard run's chip names its meeting and opens it in Calendar.
  const meeting = calendarAvailable() ? flashcardMeeting(meta) : null;
  const meetingChip = meeting
    ? `<a href="#calendar" class="flashcard-meeting-chip" data-calendar-meeting="${esc(meeting.key)}" title="Show in Calendar">${esc([meeting.title, flashcardWhen(meeting, { short: true })].filter(Boolean).join(' · '))}</a>`
    : '';
  if (!answered) links.push(...appChipsHtml(run));
  // An answer about a PR can still link to a different run's review.
  const docs = runDocs(run);
  if (docs.length) {
    if (docPlace(run) === 'run') {
      links.push(...docs.map(path => `<a class="qa-chip doc-chip" href="${esc(fileUrl(id, path))}" target="_blank" rel="noopener" data-run-id="${esc(id)}" data-open-doc="${esc(path)}" data-doc-place="run" title="Open ${esc(path)} in your browser">Open ${esc(path.split('/').pop())} ↗</a>`));
    } else {
      links.push(...docs.map(path => `<button type="button" class="qa-chip doc-chip" data-run-id="${esc(id)}" data-open-doc="${esc(path)}" title="Open ${esc(path)} in your default browser">Open ${esc(path.split('/').pop())} ↗</button>`));
    }
  } else if (answered || !qaTabAvailable(run)) {
    const prQa = pullRequestQa(run, runs);
    if (prQa) links.push(`<a class="qa-chip" href="${esc(prQa.href)}" title="${esc(prQa.title)}">${QA_ICON}QA</a>`);
  }
  if (header.session) {
    const session = header.session;
    if (session.outcome) {
      const process = session.exitCode == null ? 'Process exit unknown' : `Process exit ${session.exitCode}`;
      const provider = `provider ${session.providerOutcome || 'unknown'}`;
      links.push(`<orc-accordion class="headless-turn-outcome" data-key="turn-outcome"><span slot="summary">${esc(session.label)}</span><div><p>${esc(session.cause || '')}</p><p>${esc(process)}; ${esc(provider)}.</p><p>${esc(session.continuation || '')}</p></div></orc-accordion>`);
    }
    const background = backgroundTasksNote(session.backgroundTasks);
    if (background) links.push(background);
  }
  if (meetingChip || sourceLink) links.push(meetingChip || sourceLink);
  if (meta.threadLink?.url) {
    const { url, name, agent } = meta.threadLink;
    const label = `${harnessMark(agent)?.[0] || 'Agent'} thread`;
    links.push(`<a class="harness-thread" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(name || label)}" title="${esc(name || label)}">${harnessMark(agent)?.[1] || ''}${esc(label)}</a>`);
  }
  if (meta.ampThread?.id) {
    links.push(`<a class="harness-thread" href="#amp-thread/${encodeURIComponent(meta.ampThread.id)}">${harnessMark('amp')?.[1] || ''}Amp thread</a>`);
  }
  // An answered review keeps the PR it reviewed; its Slack and Notion stay hidden.
  for (const url of prUrls) {
    const repo = (url.match(/github\.com\/[^/]+\/([^/]+)\/pull\//) || [])[1];
    const grouped = groupedPrs.find(item => item.url === url);
    const duplicateParticipant = grouped && groupedPrs.filter(
      item => item.participantId === grouped.participantId).length > 1;
    const label = grouped ? `${grouped.participantId}${duplicateParticipant ? ` · ${grouped.branch || grouped.id}` : ''} PR`
      : prUrls.length > 1 && repo ? `${repo} PR` : 'PR';
    links.push(`<a class="pr-link" href="${esc(url)}" target="_blank">${prChipContent(url, label)}</a>`);
  }
  if (!answered && Array.isArray(meta.deliveryHistory)) {
    const seenPrs = new Set(prUrls.map(url => pullRequestKey(url)).filter(Boolean));
    for (const entry of meta.deliveryHistory) {
      const url = typeof entry?.prUrl === 'string' && /^https?:\/\//i.test(entry.prUrl) ? entry.prUrl : '';
      if (!url) continue;
      const key = pullRequestKey(url);
      if (key && seenPrs.has(key)) continue;
      if (key) seenPrs.add(key);
      const prNum = (url.match(/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)/) || [])[1];
      const label = prNum ? `PR #${prNum}` : 'Earlier PR';
      links.push(`<a class="pr-link is-prior" href="${esc(url)}" target="_blank" rel="noopener" title="Earlier merged PR">${prChipContent(url, label)}</a>`);
    }
  }
  for (const post of answered ? [] : meta.slackReviewPosts || []) {
    const [mark, status] = SLACK_REVIEW_STATES[post.state] || SLACK_REVIEW_STATES.waiting;
    const repo = (post.prUrl.match(/github\.com\/[^/]+\/([^/]+)\/pull\//) || [])[1];
    const label = prUrls.length > 1 && repo ? `${repo} Slack` : 'Slack';
    const name = `${label} post in #${post.channel}: ${status}${post.state === 'waiting' ? '' : byPeople(post.by)}`;
    links.push(`<a class="slack-review" data-state="${esc(post.state)}" href="${esc(post.permalink)}" target="_blank" rel="noopener" aria-label="${esc(name)}" title="${esc(name)}">${SLACK_MARK_SVG}${esc(label)}${mark ? ` ${mark}` : ''}</a>`);
  }
  if (!answered && meta.notionUrl) links.push(`<a href="${esc(meta.notionUrl)}" target="_blank">Notion doc ↗</a>`);
  links.unshift(batchNextLink(id));
  links.push(...runLinkBadges(run));
  if (!answered) links.push(runGroupLineHtml(id, meta));
  const chat = chatTabAvailable(run);
  const tabs = answered
    ? (chat ? [] : tabsFor(run).filter(tab => tab.key === 'answer.md'))
    : lifecycleTabs(meta, tabsFor(run), chat);
  // A run a plan started reads that plan in a Plan tab after Chat and Factory,
  // as does a plan run building its own plan. Both share one key, so a run
  // that already has its own Plan tab keeps it.
  if (!answered && !tabs.some(tab => tab.key === PLANNING_TAB)
    && (planOf(run, runs) || isPlanBuiltInRun(meta))) {
    tabs.unshift({ key: PLANNING_TAB, label: 'Plan' });
  }
  const linkedTab = linkedMarkdownTab(run, file);
  if (linkedTab && !tabs.some(tab => tab.key === linkedTab.key)) tabs.push(linkedTab);
  const isSwarm = chat && (
    (meta.orchestration === true && meta.outcome !== 'question')
    || meta.route === 'orchestration-worker'
    || meta.route === 'evals'
    || Boolean(run.tasks?.length || run.subagents?.length)
  );
  const factory = isSwarm;
  if (chat) tabs.unshift({ key: CHAT_KEY, label: 'Chat' }, ...(factory ? [{ key: FACTORY_KEY, label: 'Agents' }] : []));
  if (mcpTabAvailable(run)) tabs.splice(chat ? (factory ? 2 : 1) : 0, 0, { key: MCP_KEY, label: 'MCP' });
  // A review of a colleague's PR reads as GitHub will show it in Your review,
  // beside Chat, once its drafted comments are walked. Its model loads here
  // too, so the tab is there when a link or a reload lands on it.
  if (prDraftFile(run)) loadPrReview(run, () => reflectRunChange(run.id));
  if (reviewTabAvailable(run)) tabs.splice(chat ? 1 : 0, 0, { key: REVIEW_KEY, label: 'Your review' });
  if (qaTabAvailable(run) && !tabs.some(tab => tab.label === 'QA')) tabs.push({ key: QA_KEY, label: 'QA' });
  addResultTabs(run, tabs, chat, file);
  tabs.push(...mainTabsFor(run));
  // Swapping run from another run's Factory stays in the Factory, where the
  // floor travels to this run's town.
  const factoryHop = bare && !planLanding && factory && !!opts?.fromFactory;
  if (factoryHop) file = FACTORY_KEY;
  const factoryFallback = file === FACTORY_KEY && !factory;
  if (questionsPending(run) || amAskHolds(run)) {
    links.push('<button type="button" class="questions-chip" aria-label="Answer questions" aria-controls="answer-mode">Questions</button>');
  }
  links.push('<div class="run-tools" role="group" aria-label="Run tools">');
  if (sidePanelAvailable(run)) {
    links.push(`<button type="button" class="side-panel-chip" aria-label="Side panel" title="${esc(hintedLabel('Side panel', shortcutHint('side-panel')))}" aria-controls="run-diff" aria-expanded="${isDiffPanelOpen()}">${DIFF_ICON}</button>`);
  }
  if (meta.worktree?.path || meta.repoPath || meta.mainRepoPath) {
    links.push(`<button type="button" class="terminal-chip" aria-label="Terminal" title="Terminal" aria-controls="run-terminal" aria-expanded="${isTerminalOpen()}">${TERMINAL_ICON}</button>`);
  }
  links.push(`<a class="control-chip" href="#${encodeURIComponent(id)}/${CONTROL_KEY}" data-key="${CONTROL_KEY}" aria-label="Run settings" title="Run settings"${file === CONTROL_KEY ? ' aria-current="page"' : ''}>${GEAR_ICON}</a>`);
  links.push('</div>');
  const linksHtml = links.join('');
  const linksChanged = lastLinksHtml !== linksHtml;
  if (linksChanged) $('links').innerHTML = lastLinksHtml = linksHtml;
  if (titleChanged || linksChanged) watchRunTitleRoom();
  const mergedTarget = meta.mergedIntoBranch || meta.parentBranch || '';
  // Cancelled runs lead with why: the tag beside the title only carries the
  // reason in a tooltip, which is unreachable on the way past. The words come
  // first — the tint is the redundant cue.
  const superseded = isProjectRedirect(meta);
  const stoppedReason = meta.status === 'cancelled'
    ? `Run ${superseded ? 'superseded' : 'cancelled'}${String(meta.cancelReason || '').trim() ? ` — ${meta.cancelReason.trim()}` : ''}`
    : '';
  stateNoteRunId = id;
  $('run-state-note').className = meta.status === 'cancelled' ? (superseded ? 'stopped' : 'stopped cancelled') : '';
  $('run-state-note').setAttribute('variant', meta.status === 'cancelled' && !superseded ? 'red' : 'neutral');
  $('run-state-note').hidden = !stoppedReason && !isMergedToParent(meta);
  ($('run-state-note-text') || $('run-state-note')).textContent = stoppedReason
    || (isMergedToParent(meta)
      ? `Read-only child record${mergedTarget ? ` · merged into ${mergedTarget}` : ''}`
      : '');
  syncRunStateSettle(run);

  let prRoundSwitch = false;
  if (tabs.some(tab => tab.key === PR_COMMENTS_TAB)) {
    if (chat && file === PR_COMMENTS_TAB && prRoundSent(opts?.prevRun?.meta, meta)) {
      file = CHAT_KEY;
      prRoundSwitch = true;
    }
  }

  // a hash may point at a snapshot (.versions/<tab file>/<ts><ext>) — keep the
  // owning tab highlighted for historical direct links
  const versionOwner = file && file.startsWith('.versions/')
    ? file.slice('.versions/'.length).replace(/\/[^/]+$/, '') : null;
  let tabKey = versionOwner || file;
  if (versionOwner && !tabs.some(t => t.key === versionOwner)) {
    // snapshot of a synthesized page's source (plan.mdx under the plan.html
    // tab) — find the tab whose version list owns this snapshot
    const owner = tabs.find(t => ((run.versions || {})[t.key] || [])
      .some(s => s.path === file || s.sourcePath === file));
    if (owner) tabKey = owner.key;
  }
  const current = (tabKey === CONTROL_KEY || tabKey === ASSETS) || (tabKey && tabs.some(t => t.key === tabKey))
    ? tabKey : openingTab(meta, tabs, run.files);

  $('head').toggleAttribute('data-branch', paths.includes('diff.patch'));
  syncDiffPanel(`${id}/${current}`, current === QA_KEY);
  if (diffLink) revealDiffPanel();
  if (prBodyLink && !recap) {
    // The hash drops the link, so later polls pass without one. pr-panel.js
    // follows it as the descriptions and pictures load.
    if (group) $('run-pr-body').dataset.destination = group;
    else delete $('run-pr-body').dataset.destination;
    // A sheet covers Chat, where a run's news is, so there only a button that
    // names the pull request opens it.
    if (prPanelLink || !prPanelSheet?.matches) revealDiffPanel('pr');
    else closeSidePanelSheet();
  }

  // Keep the shared question nodes outside content before a tab or run replaces them.
  if (current !== CHAT_KEY || !chatMounted(id)) parkQuestionCards();
  syncAnswerMode(run);
  syncAnswerCard(current === CHAT_KEY ? run : null);

  const finalStop = isFinalReady(meta);
  const finalLive = !versionOwner && (isShipReady(meta)
    ? current === 'ship/ship.html'
    : isPresentReady(meta) ? current === 'present/present.html'
    : current === 'recap/recap.html');
  const pq = meta.pendingQuestion && (meta.harness === 'codex' || !(finalStop && finalLive))
    ? meta.pendingQuestion : null;
  const pendingHost = $('pending-q');
  pendingHost.hidden = !pq;
  if (meta.harness === 'codex') {
    pendingHost.dataset.pendingSignature = '';
    renderCodexQuestions(pendingHost, id, meta, announce, refresh);
  } else if (pq) {
    pendingHost.classList.remove('codex-questions');
    pendingHost.dataset.codexSignature = '';
    // Answering sends a chat turn (or pastes into a live pane), and a one-click
    // pick is only unambiguous when there is a single question; multiple
    // questions keep the plain list and answer through the field.
    const answerable = hasOwnedLivePane(meta) || sessionTakesChat(meta);
    const picks = answerable && pq.questions.length === 1
      ? (pq.questions[0].options || []) : [];
    // In Chat the composer under the conversation takes the typed answer.
    const typedHere = answerable && current !== CHAT_KEY;
    const pendingSignature = JSON.stringify([id, pq, answerable, typedHere]);
    if (pendingHost.dataset.pendingSignature !== pendingSignature) {
      pendingHost.dataset.pendingSignature = pendingSignature;
      pendingHost.innerHTML =
        `<div class="pq-head">⏸ Waiting on you in the terminal</div>`
        + pq.questions.map(q =>
          `<div class="pq-q">${q.header ? `<b>${esc(q.header)}</b> — ` : ''}${esc(q.question)}</div>`
          + ((q.options || []).length
            ? `<ul>${q.options.map(o => `<li>${esc(o.label)}`
                + (o.description ? ` — ${esc(o.description)}` : '')
                + (o.preview ? `<pre class="pq-preview">${esc(o.preview)}</pre>` : '')
                + `</li>`).join('')}</ul>` : '')
        ).join('')
        + (picks.length || typedHere
          ? `<div class="pq-actions">`
            + picks.map(o =>
              `<button type="button" class="pq-pick" data-answer="${esc(o.label)}">`
              + `${esc(o.label)}</button>`).join('')
            + (typedHere
              ? `<form class="pq-reply">`
                + `<label class="sr-only" for="pq-reply-text">Answer in your own words</label>`
                + `<input id="pq-reply-text" type="text" autocomplete="off"`
                + ` placeholder="Answer in your own words…">`
                + `<button type="submit">Send answer</button></form>`
              : '')
            + `</div>`
          : '');
      if (answerable) wirePendingAnswer(id, pendingHost);
    }
  } else {
    pendingHost.dataset.pendingSignature = '';
    pendingHost.dataset.codexSignature = '';
  }

  // When the URL named no tab we just resolved one from the run's phase — pin it
  // into the hash so a reload keeps it instead of re-deriving from the (by then
  // advanced) phase, which snapped you to a different artifact (plan -> recap).
  // replaceState adds no history entry and doesn't refire route().
  if (((bare || !file) && current) || factoryHop || factoryFallback || decisionsLink || diffLink || prBodyLink || recapLink || evalsLink || clarificationLink || planningLink || archivedBriefLink || prRoundSwitch) {
    try { history.replaceState(history.state, '', '#' + encodeURIComponent(id) + (current ? '/' + current : '')); } catch {}
  }
  const snaps = (current && (run.versions || {})[current]) || [];
  const viewing = file && file.startsWith('.versions/')
    && snaps.some(s => s.path === file || s.sourcePath === file) ? file : current;
  paintRunTabButtons(id, tabs, current);
  paintRunTimes(run);
  const snap = snaps.find(s => s.path === viewing || s.sourcePath === viewing);
  renderVersionBanner($('version-banner'), id, current, snap, snaps, run.planLatestFeedback || []);
  restoreFocus(focus);
  if (opts?.focusTitle) $('title').focus();

  // A mounted Chat updates in place: rebuilding it on every poll would drop
  // the reader's scroll, expanded rows and half-typed message.
  if (current === CHAT_KEY && id + '/' + CHAT_KEY === requestedArtifactKey && chatMounted(id)) {
    lastEmptySlotData = null;
    updateChatRun(run);
  } else if (current === FACTORY_KEY && id + '/' + FACTORY_KEY === requestedArtifactKey && factoryMounted(id)) {
    lastEmptySlotData = null;
    updateFactoryRun(run);
  } else if (current === QA_KEY && id + '/' + QA_KEY === renderedArtifactKey
      && requestedArtifactKey === renderedArtifactKey && $('content').firstElementChild?.updateQa) {
    $('content').firstElementChild.updateQa(run);
  } else if ((isMainTab(current) || isResultTab(current)) && id + '/' + current === requestedArtifactKey && updateMainTab(run, current)) {
    lastEmptySlotData = null;
  } else if (current === MCP_KEY && id + '/' + MCP_KEY === requestedArtifactKey && mcpMounted(id)) {
    lastEmptySlotData = null;
    updateMcpRun(run);
  } else if (current === REVIEW_KEY && id + '/' + REVIEW_KEY === requestedArtifactKey && reviewTabMounted(id)) {
    lastEmptySlotData = null;
    updateReviewTab(run);
  } else if (viewing === EVALS_REPORT && meta.route === 'evals' && renderedArtifactKey === id + '/' + viewing
      && requestedArtifactKey === renderedArtifactKey) {
    updateEvalsPage(run, $('content').firstElementChild);
  } else if (planPageShows(run, viewing) && id + '/' + viewing === requestedArtifactKey && planPageMounted(id)) {
    lastEmptySlotData = null;
    updatePlanPage(run);
  } else if (planPageShows(run, viewing) && viewing === current && handPlanPageOver(run)) {
    // The plan page took the build over in place: it becomes this tab's
    // render, at the same scroll.
    lastEmptySlotData = null;
    const key = id + '/' + viewing;
    const scrollTop = $('content').scrollTop;
    setRequestedArtifactKey(key);
    setCurrentArtifactLoad({ key, scrollTop, resetStoredScroll: false, mergeSettled: doneSettled(run.meta || {}) });
    setRenderedArtifactKey(key);
    saveScroll(key, scrollTop);
  } else if (current) {
    lastEmptySlotData = null;
    const prevRun = opts && opts.prevRun;
    const prevFile = prevRun && prevRun.files.find(f => f.path === current);
    const newFile = run.files.find(f => f.path === current);
    const loadKey = id + '/' + viewing;
    const renderedSettled = currentArtifactLoad?.key === loadKey
      ? currentArtifactLoad.mergeSettled : undefined;
    const needsReload = !prevRun || !prevFile || !newFile || artifactTabNeedsReload(
      prevFile.size, newFile.size, prevRun.meta, run.meta, current,
      renderedSettled, doneSettled(run.meta || {}))
      || mediaSignature(prevRun) !== mediaSignature(run);
    // reload when the viewed path changed (tab/version switch) or, on the
    // latest file, when the poll saw it change; snapshots are immutable
    // A session that completes while its question page is open swaps to the plan.
    if (loadKey !== requestedArtifactKey || (viewing === current && (needsReload || planPageShows(run, viewing)))) {
      requestArtifactLoad(run, viewing);
    }
  } else {
    currentArtifactLoad?.iframeAbortController?.abort();
    setRequestedArtifactKey(id + '/');
    setCurrentArtifactLoad({ key: requestedArtifactKey });
    setRenderedArtifactKey(requestedArtifactKey);
    // A freshly created run stub has no artifacts yet by definition — show the
    // forging scene instead of the bare empty state. Re-derived from run.pending
    // on every openRun/route pass, so a later poll that drops the flag (or adds
    // artifacts) falls straight back to the normal empty state or real tabs
    // without any state left over here to clean up.
    $('content').removeAttribute('aria-busy');
    // The views renderArtifact mounts are put away as it does, so a plan's
    // unsent note drops its images rather than lingering off the page.
    unmountFactory();
    unmountMcp();
    unmountReviewTab();
    unmountPlanPage();
    unmountMainTab();
    const hasDiff = paths.includes('diff.patch');
    const emptyMessage = hasDiff
      ? `No artifacts yet. The change so far is in the ${hintedLabel('side panel', shortcutHint('side-panel'))}.`
      : 'No artifacts yet';
    lastEmptySlotData = run.pending ? null : { kind: 'no-artifacts', message: emptyMessage, hasDiff, runId: id };
    $('content').innerHTML = run.pending ? runPendingPlaceholderHtml()
      : `<div id="empty" data-part="empty-state">${esc(emptyMessage)}</div>`;
    if (lastEmptySlotData && typeof renderEmptyStateSlot === 'function') {
      const emptyNode = $('content').querySelector?.('#empty');
      if (emptyNode) renderEmptyStateSlot(emptyNode, lastEmptySlotData);
    }
    $('content').scrollTop = 0;
  }
}

let lastRenderedRunTabs = null;
let paintedTabBar;
// The tabs the open run's strip shows, as { id, tabs, current }, for the
// command palette's Open rows.
export const renderedRunTabs = () => lastRenderedRunTabs;
let lastEmptySlotData = null;

// A tab's number goes in after its name, in every theme's own tab bar. It
// changes in place, so the button keeps keyboard focus.
function paintTabBadges(tabs) {
  let moved = false;
  for (const button of $('tabs').querySelectorAll('button')) {
    const badge = tabs.find(tab => tab.key === button.dataset.key)?.badge;
    let mark = button.querySelector('.tab-badge');
    if ((mark?.dataset.says || '') === (badge?.says || '')) continue;
    moved = true;
    if (!badge) { mark.remove(); continue; }
    if (!mark) {
      mark = document.createElement('span');
      mark.className = 'tab-badge';
      button.append(mark);
    }
    mark.dataset.says = badge.says;
    mark.innerHTML = `<span aria-hidden="true">${esc(String(badge.count))}</span><span class="sr-only">, ${esc(badge.says)}</span>`;
  }
  if (moved) requestAnimationFrame(() => restoreTabIndicator(true));
}

function paintRunTabButtons(id, tabs, current) {
  lastRenderedRunTabs = { id, tabs, current };
  const tabBtn = t =>
    `<button type="button" data-part="tab" data-key="${esc(t.key)}" class="${t.key === current ? 'active' : ''}"${t.key === current ? ' aria-current="true"' : ''}>${esc(t.label)}</button>`;
  const stockTabs = tabs.map(tabBtn).join('')
    + (tabs.length
      ? '<span class="tab-indicator" data-part="tab-indicator" aria-hidden="true"></span>'
        + '<span class="tab-hover-indicator" data-part="tab-hover-indicator" aria-hidden="true"></span>'
      : '');
  const html = typeof renderThemeTabBar === 'function'
    ? renderThemeTabBar(tabs.map(t => ({ key: t.key, label: t.label, active: t.key === current })), stockTabs)
    : stockTabs;
  // A plugin notification or poll can paint the same buttons again. Replacing
  // them drops keyboard focus and can briefly shrink the header, clamping the
  // panel below it in WebKit. Plugin icons are cloned separately from the HTML.
  const icons = tabs.map(tab => tab.icon?.outerHTML);
  if (paintedTabBar?.id === id && paintedTabBar.html === html
      && icons.every((icon, i) => icon === paintedTabBar.icons[i])) {
    paintTabBadges(tabs);
    return;
  }
  paintedTabBar = { id, html, icons };
  const tabList = $('tabs');
  tabList.innerHTML = html;
  const tabButtons = tabList.querySelectorAll('button');
  tabButtons.forEach(b => {
    const icon = tabs.find(tab => tab.key === b.dataset.key)?.icon;
    if (icon instanceof SVGElement) {
      const copy = icon.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      b.prepend(copy);
    }
    b.onclick = () => { location.hash = encodeURIComponent(id) + '/' + b.dataset.key; };
    b.onfocus = () => moveTabIndicator(b);
    b.onpointerenter = event => {
      if (event.pointerType === 'touch') return;
      moveTabHoverIndicator(b);
    };
  });
  paintTabBadges(tabs);
  tabList.onpointerleave = () => hideTabHoverIndicator();
  tabList.onfocusout = () => requestAnimationFrame(() => restoreTabIndicator());
  requestAnimationFrame(() => {
    restoreTabIndicator(true);
    const hovered = tabList.querySelector('button:not(.active):hover');
    if (hovered) moveTabHoverIndicator(hovered, true);
    else hideTabHoverIndicator(true);
  });
}

function syncMountedThemeSlots() {
  if (hasRunSnapshot()) renderList();
  if ($('tabs') && !$('tabs').hidden && lastRenderedRunTabs) {
    paintRunTabButtons(lastRenderedRunTabs.id, lastRenderedRunTabs.tabs, lastRenderedRunTabs.current);
  }
  if ($('empty') && !$('empty').hidden) setMainPlaceholder(mainPlaceholder);
  if ($('content') && !$('content').hidden && lastEmptySlotData && typeof renderEmptyStateSlot === 'function') {
    const emptyNode = $('content').querySelector?.('#empty');
    if (emptyNode) renderEmptyStateSlot(emptyNode, lastEmptySlotData);
  }
  const qaOff = !qaBrowserEnabled();
  for (const chip of $('links')?.querySelectorAll?.('a.qa-chip:not(.doc-chip)') || []) {
    chip.hidden = qaOff;
  }
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('orc-theme-painted', syncMountedThemeSlots);
  window.addEventListener('orc-plugins-changed', syncMountedThemeSlots);
}

// TESTABLE: artifact scroll/load policy
function artifactShouldRestoreScroll(previousRequestedKey, nextKey) {
  // null only exists on a full document load, when session-scoped restoration
  // is intentional. Every in-app key transition, including history, resets.
  return previousRequestedKey === null || previousRequestedKey === nextKey;
}

// END TESTABLE: artifact scroll/load policy

// TESTABLE: artifact reload policy
// Pages this run synthesizes as its own gate/step pages — mirrors serve.py's
// GATE_SYNTH keys. Their rendered bytes are status-templated server-side (a
// relabeled delivery button, say), so a same-size phase/status flip can still
// mean changed bytes there with no cheaper signal than phase/status itself.
// Every other tab's bytes only ever change with its reported size.
const LIVE_GATE_PAGES = new Set([
  'clarification/clarification.html', 'plan.html', 'mvp/mvp.html',
  'review.html', 'audit.html', 'build-review.html', 'qa-review.html',
  'recap/recap.html', 'present/present.html', 'ship/ship.html',
  'pr-comments.html',
]);

// `renderedSettled` is what the loaded page was rendered under (doneSettled at
// load time) and `settled` is the run now. A merged run keeps status=merged
// while its session wraps up, so the Ship page's merge band flips from the
// authored gate band to the merge summary with no phase/status change to see:
// only that settled edge, which can also arrive from the clock alone.
function artifactTabNeedsReload(prevSize, nextSize, prevMeta, nextMeta, tabKey,
  renderedSettled, settled) {
  if (prevSize !== nextSize) return true;
  if (!LIVE_GATE_PAGES.has(tabKey)) return false;
  const prev = prevMeta || {};
  const next = nextMeta || {};
  if (prev.phase !== next.phase || prev.status !== next.status) return true;
  if (prev.mergeQueued !== next.mergeQueued
    || prev.mergeCheckoutWait !== next.mergeCheckoutWait
    || prev.mergeConflict?.resolutionPending !== next.mergeConflict?.resolutionPending
    || prev.mergeWaitingOn?.runId !== next.mergeWaitingOn?.runId
    || prev.shipAction !== next.shipAction) return true;
  // Pushed commits bring each pending reply its Post reply button. A posted
  // reply changes its own row, so prFeedback.replies stays out of this.
  if (tabKey === 'pr-comments.html' && prev.prFeedback?.state !== next.prFeedback?.state) return true;
  return renderedSettled !== undefined && settled !== undefined && renderedSettled !== settled;
}
// END TESTABLE: artifact reload policy

function requestArtifactLoad(run, key) {
  const loadKey = run.id + '/' + key;
  const restoreScroll = artifactShouldRestoreScroll(requestedArtifactKey, loadKey);
  currentArtifactLoad?.iframeAbortController?.abort();
  const load = {
    key: loadKey,
    scrollTop: restoreScroll ? readScroll(loadKey) : 0,
    resetStoredScroll: !restoreScroll,
    mergeSettled: doneSettled(run.meta || {}),
  };
  setRequestedArtifactKey(loadKey);
  setCurrentArtifactLoad(load);
  // Remove the outgoing offset synchronously. The rendered owner remains the
  // old key until a guarded DOM commit, so this reset cannot save under the
  // destination key while its response is still in flight.
  // A chat scrolls inside itself, so nothing of it can be saved. Leave it until
  // the next one is in: laying out the chat being left made the switch hitch.
  const resetScroll = () => { $('content').scrollTop = $('content-shell').scrollTop = 0; };
  const leavingChat = !!$('content').querySelector(':scope > .chat');
  if (!restoreScroll && !leavingChat) resetScroll();
  loadFile(run, key, load);
  if (!restoreScroll && leavingChat) resetScroll();
}

let stateNoteRunId = null;
function syncRunStateSettle(run) {
  const button = $('run-state-settle');
  if (!button) return;
  const meta = run?.meta || {};
  const canSettle = Boolean(run && meta.status === 'cancelled'
    && !isSettledByHand(run.id)
    && !isSidebarDone(meta, run.files || []));
  button.hidden = !canSettle;
  button.dataset.runId = canSettle ? run.id : '';
  // A superseded run is replaced by the run it redirected to, and a run of
  // a retired lifecycle stays read-only history; only a run the user
  // cancelled comes back.
  const restore = $('run-state-restore');
  if (!restore) return;
  const retired = meta.lifecycleVersion != null && ![3, 4].includes(meta.lifecycleVersion);
  const canRestore = Boolean(run && meta.status === 'cancelled' && !isProjectRedirect(meta) && !retired);
  restore.hidden = !canRestore;
  restore.dataset.runId = canRestore ? run.id : '';
}

// Restore undoes Cancel on the server: the run takes back the status it had
// and leaves the Settled shelf. The local copy follows at once so the banner
// goes without waiting for the next poll.
async function restoreRun(id) {
  let res = null;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/restore`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    });
  } catch {}
  const body = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) {
    showToast(body.error ? `Could not restore the run: ${body.error}` : 'Could not restore the run.');
    return false;
  }
  const run = runById(id);
  if (run?.meta) {
    run.meta.status = body.status || 'running';
    delete run.meta.cancelReason;
    delete run.meta.settleOnCancel;
  }
  await syncSettledRuns();
  reflectRunChange(id);
  announce('Run restored');
  return true;
}

// Blurring the reply box unfolds the phone title between press and release.
// Keep focus in the draft so the click still lands on the ticket.
$('title').addEventListener('mousedown', event => {
  if (event.target.closest('a.linear-ticket') && document.activeElement.closest('.newconv-prompt') && !$('tabs').offsetHeight) {
    event.preventDefault();
  }
});

// markdown/text tabs scroll #content itself; html tabs scroll inside the
// iframe (saved separately in loadFile), so skip those here.
$('content').addEventListener('scroll', () => {
  if (!artifactPageUnloading && renderedArtifactKey && renderedArtifactKey === requestedArtifactKey
      && !$('content').querySelector('iframe')) {
    currentArtifactLoad.scrollTop = $('content').scrollTop;
    saveScroll(renderedArtifactKey, currentArtifactLoad.scrollTop);
  }
}, { passive: true });
$('run-state-settle')?.addEventListener('click', async event => {
  const button = event.currentTarget;
  const runId = button.dataset.runId;
  if (!runId || button.disabled) return;
  button.disabled = true;
  try {
    await settleWithScene(runId);
  } finally {
    button.disabled = false;
  }
});
$('run-state-restore')?.addEventListener('click', async event => {
  const button = event.currentTarget;
  const runId = button.dataset.runId;
  if (!runId || button.disabled) return;
  button.disabled = true;
  try {
    await restoreRun(runId);
  } finally {
    button.disabled = false;
  }
});
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('orc:settled-changed', () => {
    if (!stateNoteRunId || $('head')?.hidden) return;
    syncRunStateSettle(runById(stateNoteRunId));
  });
}

// A run in a group names the others beside it: each by its repository, or
// by its step when the group builds in one, with its PR once it has one, or
// that it waits. The plan heading the group is not one of them; its steps
// panel lists the group instead. A run that opened the others but has no
// branch of its own handed its work on: it reads as where they came from
// ("From the plan"), not as a peer building in its repository.
export function runGroupLineHtml(id, meta) {
  const group = runGroupOf(meta);
  if (!group || !group.members.some(member => member.runId === id)) return '';
  const others = group.members.filter(member => member.runId !== id && member.state !== 'skipped');
  if (!others.length) return '';
  const byStep = group.plan && group.repos < 2;
  const ownTitle = meta?.title || '';
  // The hover says what the label does not: the title only when it differs
  // from this run's own, then the repository.
  const hover = member => esc([member.title !== ownTitle && member.title,
    member.repo && `${member.repo} repository`,
    member.handedOff && 'no changes of its own'].filter(Boolean).join(' · '));
  const link = (member, label) => member.runId
    ? `<a href="#${encodeURIComponent(member.runId)}" title="${hover(member)}">${label}</a>`
    : `<span title="${hover(member)}">${label}</span>`;
  const sep = '<span aria-hidden="true"> · </span>';
  const parts = [];
  const source = others.find(member => member.opener && member.handedOff);
  if (source) parts.push(`<span class="run-group-member">From ${link(source, source.planBuilt ? 'the plan' : 'the run that opened it')}</span>`);
  const peers = others.filter(member => member !== source);
  if (peers.length) {
    const items = peers.map(member => {
      const label = esc((byStep && Number.isInteger(member.step) ? `step ${member.step}` : member.repo) || member.title || 'run');
      const extra = member.prUrl
        ? ` <a class="run-group-pr" href="${esc(member.prUrl)}" target="_blank" rel="noopener" aria-label="${label} PR">PR</a>`
        : member.state === 'waiting' ? ' <span class="run-group-wait">waiting</span>' : '';
      return `<span class="run-group-member">${link(member, label)}${extra}</span>`;
    });
    parts.push(`With ${items.join(sep)}`);
  }
  return `<span class="run-group-line" data-part="run-group-line">${parts.join(sep)}</span>`;
}

bindRunNavigation(openRun);

watchMainTabs(() => lastRenderedRunTabs && { run: runById(lastRenderedRunTabs.id), tabs: lastRenderedRunTabs.tabs }, tabs => {
  lastRenderedRunTabs.tabs = tabs;
  paintTabBadges(tabs);
});
