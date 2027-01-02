// orc-ui: Chat tab. The run's conversation, read back from its agent's own
// transcript (GET /api/runs/<id>/chat) and continued from the composer under
// it (POST /runs/<id>/chat-send). The transcript stays the source of truth:
// nothing here is kept beyond what the reader expanded, is still typing, and
// whether they asked to see every step.

import { refresh, restoreFailedLaunchPrompt, bindChatNavigation, openRun, openStartedChat, revealDiffPanel, reflectRunChange, reportSeen } from './panel-navigation.js';
import { cachedConfigData, fetchConfigData } from './config-data.js';
import './account-toggle.js';
import './fast-toggle.js';
import { usageSulkHtml } from './character-motion.js';
import { decideDeployOffer, deployOfferText, undoSettingChange } from './chat-settings.js';
import { makeEvalsSite, publishedLocalEval, siteRunLinks } from './evals-state.js';
import { syncStack } from './stack-health.js';
import { syncContinuation } from './build-continuation.js';
import { SHIP_ACTION_SETTINGS_HASH, requestDeployCommandEdit, requestDevServerSetup, requestLiveDeploymentEdit } from './settings-state.js';
import { pushPick, pushSplitHtml, setPushPick } from './push-split.js';
import { $, CHAT_KEY, ORDER, PLANNING_PAGE, announce, artifactPageUnloading, relativeStamp, calendarAvailable, esc, flashcardMeeting, FLASHCARD_ASK, isFlashcardRun, parseFlashcardPrompt, downloadFile, fileUrl, keepRecent, linkHtml, mediaRoute, hasOwnedLivePane, isDone, isHeadlessRun, isQuestionRun, isReadOnlyRun, isShipReady, pushedMerge, mergeWrappingUp, repeatPressGuard, takesReviewRound, reviewsForRun, runState, runs, sessionStatus, showInCalendar, showToast, startWorkLabel, stateText, submitKey, touchKeyboard } from './core.js';
import { bindPrivateReport, hasPendingAttachments, stageReportFiles } from './private-report.js';
import { ATTACH_LABEL, autoGrow, bindPromptComposer, composerText, promptComposerHtml } from './prompt-composer.js';
import { bindPastedSecrets } from './pasted-secrets.js';
import { bindLogReview } from './trace-sift.js';
import { fileChipHtml } from './attachment-file.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { bindChatSkills, bindSkillRefs, skillRefsHtml } from './chat-skills-state.js';
import { knownRun, ownRunPage, runRefHtml, runRefsHtml, runRefsKey, syncRunRefs } from './run-refs.js';
import { pressHold } from './press-hold.js';
import { linearBadgeHtml, linearIssue } from './linear-issues.js';
import { selectReview } from './review-panel.js';
import { openAddProject, openQueueDialog, postOpenTerminal, resumeId } from './dialogs.js';
import { descriptionOpen, openBranchFile, toggleDiffPanel } from './diff-panel-state.js';
import { fileReferencePath, fileReferenceLines } from './files-panel.js';
import { linkLines, openFileLink, openMissingOnGithub } from './file-links.js';
import { bindChatLinkMenu } from './chat-link-menu.js';
import { installUpdateNow } from './desktop-update.js';
import { activeRequest, buildProgressHtml, deployAttemptKey, deployFixRequest, deployRowHtml, deploySetupHtml, isDeployFixTurn, isDeploySetupTurn, openDeployLog, openDeploySetup, orcUpdateHtml } from './deploy-card.js';
import { addedReceipt } from './automation-card.js';
import { toggleWatch, watchRowHtml } from './watch-card.js';
import { selectingTextIn } from './chat-card.js';
import { FEEDBACK_HANDOFF, openedRunsAt, ROWS_EARLIER, ROWS_SHOWN, TURN_OUTLINE_MIN, activeTurnIndex, attachmentKind, attachmentUrl, chatRows, chatTabAvailable, chatTurnOutline, chatWorking, earlierToggleKey, failedExit, filePathParts, formatDuration, formatElapsed, hasDetail, mediaKind, mergeBadgeLabel, mediaReferencePath, pairedChatRows, pausedLabel, runFolderClips, splitAttachments, stepToggleKey, summarizeWork, uncertainReply, windowStart, workLabel, workLogState } from './chat-timeline.js';
import { firstOffsetAfter } from './vertical-offsets.js';
import { EFFORT_NAMES, JOBS, JOB_VERBS, PICTURE_TOOLS, jobRole } from './orchestrate-routes.js';
import { harnessMark, modelAgent } from './agent-marks.js';
import { agentAccountNamesMap, agentAccountsMap, ncAgents, ncDefaultAgent, runModelLabel, sessionModelBadge, sessionModelPillHtml, switchDividerLabel } from './launch-options.js';
import { knownHarness, localLaunch } from './harnesses.js';
import { createLaunchSelection, launchModelFor } from './launch-selection.js';
import { failedFirstLaunch, isSettledSession, rescueExpectedOwner, switchBlocker } from './run-rescue-state.js';
import { launchAttempts } from './launch-attempts.js';
import { agentWorking, awaitsPrMerge, doneSinceReply, draftingWord, isDesignRun, isLocalReviewRun, chatChecksReady, conflictResolutionWaitingText, modelLabel, deployHoldsRun, isConflictResolutionPending, isDraftingPlan, isExternalConversation, isMerged, isPlanReady, isPlanRevealPending, isPlanningClosed, isPlanningComplete, isPlanningRun, isSidebarDone, limitResumeText, manualStepsDue, openManualSteps, pairedPlanOf, planStepsLeft, planStopReason, planningWorkStarted, hasOpenPullRequest, prBodyPending, reviewOver, prHasUnpushedCommits, prAddressBlocker, prRoundBlocker, prUnpushedText, prAddressChoice, prAddressRequest, prSuggestionsRequest, prNeedsAttention, prPushButton, reviewRequestName, prPushPending, prPushRequest, prRepliesPending, runWait, shipGateMissing, shipMergingButtonHtml, shipMergingLabel, shotsStaleNote, shotsStaleText, showsWaitingOnYou, stalledRun, waitRunNames, waitingOnBackgroundTasks } from './run-presentation.js';
import { linkedOpenedRuns, watchChatRuns } from './linked-runs.js';
import { openedRunsOf } from './opened-runs-model.js';
import { backgroundPart, createRunBanner } from './run-banner.js';
import { planUnseen, revealPlan, revealedMeta } from './plan-reveal.js';
import { feedbackBatchModel, feedbackBatchPreview, openNoteImages, planNotesCount, planNotesTurn, sentNotesHtml } from './plan-notes-model.js';
import { clearRunWarning, isSettledByHand, runProject, stepsWarningShown } from './filters.js';
import { checklistKey, doneBarHtml, dropPictures, followPictures, settleFromBar, syncChatOutcome, syncDoneBar } from './run-done.js';
import { codexFollowupExtension } from './codex-followups.js';
import { closedOffersTitle, offerParts, offerReply, offerState, offerStylesReady, offerTicksHtml, offerTicksKey, shownOffers, toggleNumber } from './chat-offers.js';
import { forkIntoComposer } from './control.js';
import { subagentRowHtml, subagentSummary } from './chat-subagents.js';
import { trackUsage } from './usage-tracking.js';
import { keepToastsClearOf } from './toast.js';
import { offerUndo, refusedForGood } from './undo-history.js';
import { requestClone } from './project-repos.js';
import { applyManualStepsCount, doStepsRequest, effectiveOpenSteps, fixHereRequest, isDoStepsRequest, manualStepsCard, releaseManualStepsHold } from './manual-steps-state.js';
import { renderSecretRequests } from './secrets.js';
import { pendingQuestionKey, markSentQuestions, releaseSentQuestions, settleSentQuestions } from './answer-mode-state.js';
import { REVIEW_ASK, notePrRoundPush, prRoundCardPending, repaintPrRoundCard, savePrRoundEdits } from './pr-review-state.js';
import { rebuildBar, syncDeliveryWidth, watchDeliveryFrame } from './delivery-frame.js';
import { hasDescription } from './run-results.js';
import { PR_PANEL, prPanelOwnsDelivery, prPanelSheet, shipActionsAvailable, shipActionsKey } from './pr-panel-state.js';
import { ampReturnHtml, bindAmpChoice, competingAmpPr } from './plugin-threads.js';
import { commentStylesReady, mergeButtonShown, mergeOffer, mergePullRequest, pickMergeMethod } from './chat-pr-merge.js';
import { followPullRequests, markSuggestionsSent, pickSuggestion, prCardHtml, prStatuses, rereadPullRequest, setAddressChoice, togglePrFold, updatePress } from './chat-pr-card.js';
import { SLACK_CHANNEL_RE, applyFormat, channelOf, closeSlackAsk, insertMention, linkSelection, mentionBefore, mentionPlace, mentionQuery, openSlackAsk, postReviewAsk, restoreSelection, saveSelection, slackDraft, slackEditorBeforeInput, slackEditorKeydown, slackEditorPaste, slackMarkdown, slackOffer, slackPeople, slackPostFor } from './chat-slack-ask.js';
import { groupPullRequests } from './pr-status.js';
import { ASSET_ICONS, onRunDiffFiles, resolveRunAsset, runAssets, runDiffFiles } from './assets-state.js';
import { openAssetClips, openRunAsset, bindDictation, cancelDictation, canFinishDictation, finishDictation, ensureLaunchControls } from './secondary-screens.js';
import { textDiagramSvg } from './text-diagram.js';
import { runButtonHtml, shellLines } from './shell-lines.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { bindSideChat } from './chat-side.js';
import { loadStyle } from './lazy-css.js';
import { walkthroughTranscript } from './walkthrough-transcript.js';
import { chatDetailsExtension } from './chat-details.js';
import { USER_MARKDOWN_TOKENIZER, replaceOutsideCode } from './user-markdown.js';
import { reducedMotion } from './motion.js';
import { liveEventsWatchRun, onLiveEvent, setLiveChatRun } from './live-events.js';
import { fileManagerName } from './platform.js';

let manualStepsMod = null;
let manualStepsLoading = null;
function loadManualSteps() {
  return manualStepsMod ? Promise.resolve(manualStepsMod) : (manualStepsLoading ??= import('./manual-steps.js').then(mod => {
    manualStepsMod = mod;
    return mod;
  }, err => {
    manualStepsLoading = null;
    throw err;
  }));
}

// A single local run has its own page. A lone Amp launch can finish without one.
const showOpenedRuns = children => children.length > 1 || !!children[0]?.amp || !!children[0]?.meta.ampThread;
let openedRunsMod = null;
let openedRunsLoading = null;
function loadOpenedRuns() {
  return openedRunsLoading ??= import('./opened-runs.js').then(async mod => {
    await mod.openedStylesReady();
    openedRunsMod = mod;
  }).catch(err => {
    openedRunsLoading = null;
    throw err;
  });
}

// Another run's news moves these rows, and does not redraw this Chat by itself.
function chatChildren() {
  const { runId, session } = mounted;
  return openedRunsOf(runId, runs, linkedOpenedRuns(runId, session.data.linkedLaunches));
}
for (const event of ['orc:runs', 'orc:linked-runs', 'orc:chat-linked-runs', 'orc:plugin-threads']) {
  document.addEventListener(event, () => {
    if (mounted?.root.isConnected && (mounted.opened || showOpenedRuns(chatChildren()))) renderChat();
  });
}
for (const event of ['orc:runs', 'orc:launch-laptops', 'orc:linked-runs']) {
  document.addEventListener(event, () => {
    if (mounted?.list.isConnected && !chatPressed()) syncRunRefs(mounted.list, mounted.runId);
  });
}

// A render between a press on a reply's link and its release would cost the
// click, so the rows wait for the release.
let pressedList = null;
let pressedRender = false;
const chatPress = pressHold({
  after: () => {
    pressedList = null;
    if (!mounted?.list.isConnected) return;
    if (pressedRender) renderChat();
    syncRunRefs(mounted.list, mounted.runId);
  },
});
const chatPressed = () => chatPress.held && pressedList === mounted?.list;
document.addEventListener('pointerdown', event => {
  if (!mounted?.list.contains(event.target) || !chatPress.press(event)) return;
  pressedList = mounted.list;
  pressedRender = false;
}, true);

// False when the rows aren't needed, or their module is still on its way.
function syncOpenedRuns(run) {
  const children = chatChildren();
  if (!showOpenedRuns(children)) {
    mounted.opened?.dispose();
    mounted.opened = null;
    return false;
  }
  if (!openedRunsMod) {
    loadOpenedRuns().then(() => { if (mounted?.runId === run.id) renderChat(); }).catch(() => {});
    return false;
  }
  const { scroller, session } = mounted;
  if (mounted.opened) mounted.opened.update(children);
  else mounted.opened = openedRunsMod.createOpenedRuns(run.id, children, {
    onDraw: () => scroller._chatFollowEnd?.(),
    onToggle: () => { session.follow = false; },
  });
  return true;
}

let runChecksMod = null;
let runChecksLoading = null;
function loadRunChecks() {
  return runChecksMod ? Promise.resolve(runChecksMod) : (runChecksLoading ??= import('./run-checks.js').then(mod => {
    runChecksMod = mod;
    return mod;
  }, err => {
    runChecksLoading = null;
    throw err;
  }));
}

const AGENT_NAMES = { claude: 'Claude', codex: 'Codex' };
// While the agent works the transcript grows every second or two; idle, a
// slower poll still catches a turn started from the terminal.
const POLL_WORKING_MS = 1000;
const POLL_IDLE_MS = 3000;
const POLL_WORKING_SSE_MS = 10000;
const POLL_IDLE_SSE_MS = 30000;
const POLL_HIDDEN_MS = 5000;
const LIVE_EVENT_COALESCE_MS = 40;
// A sent message stays on screen as "sent" until the transcript records it.
const OUTBOX_TTL_MS = 30000;
// A message handed to a busy turn reaches the transcript only at the agent's
// next step, which a long tool call can hold for minutes.
const STEERED_OUTBOX_TTL_MS = 15 * 60000;
const ORC_ENTRY = /^[/$]orc(?::run|:orc)?$/;
// The reader is "at the end" within this many pixels, so a stray pixel of
// scroll never stops the timeline following new work.
const FOLLOW_SLACK_PX = 40;
// Brisk, capped ease-out glide when sending a message while scrolled up,
// so even a long conversation reaches the sent message in roughly a quarter second.
const SEND_GLIDE_MIN_MS = 180;
const SEND_GLIDE_MAX_MS = 280;
const SEND_GLIDE_SCROLL_KEYS = new Set(['PageUp', 'Home', 'ArrowUp']);
const glideDurationMs = distance =>
  Math.round(Math.min(SEND_GLIDE_MAX_MS, Math.max(SEND_GLIDE_MIN_MS, 140 + Math.sqrt(Math.max(0, distance)) * 3)));
const SESSIONS_MAX = 32;
const MAX_CACHED_LISTS = 8;
const LIVE_SSE_STATUSES = new Set(['running', 'awaiting-gate', 'merging', 'merging-to-parent', 'escalated']);
// A merged run still pushing keeps its stream, so Settle shows when the push ends.
const isLiveSseRun = run => Boolean(run?.pending || LIVE_SSE_STATUSES.has(run?.meta?.status)
  || (run?.meta && mergeWrappingUp(run.meta)));
const ICON = (body, extra = '') => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${body}</svg>`;
// Auto merge's ship, for its badges here and its package's buttons.
export const SHIP_PATHS = [
  '<path d="M2 12h14l6-2-2.5 5.5A3 3 0 0 1 16.8 17H6.2a3 3 0 0 1-2.8-1.9L2 12Z"/>',
  '<path d="M5 12V8h8l3 4M8 8V4h3v4"/>',
  '<path d="M2 21c2.5 0 2.5-1.5 5-1.5s2.5 1.5 5 1.5 2.5-1.5 5-1.5 2.5 1.5 5 1.5"/>',
].join('');
export const CHAT_DOWN_ICON = ICON('<path d="M12 5v14"/><path d="M19 12l-7 7-7-7"/>');
const ICONS = {
  ship: ICON(SHIP_PATHS),
  notes: ICON('<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>'),
  gitMerge: ICON('<circle cx="6" cy="5" r="3"/><path d="M6 8v10M18 8a6 6 0 0 1-6 6H6"/><circle cx="6" cy="21" r="2"/><circle cx="18" cy="5" r="3"/>'),
  pullRequest: ICON('<circle cx="6" cy="5.5" r="2.5"/><path d="M6 8v13M18 16V9a3 3 0 0 0-3-3h-3M14.5 3l-3 3 3 3"/><circle cx="18" cy="18.5" r="2.5"/>'),
  command: ICON('<path d="M4 17l6-5-6-5"/><path d="M12 19h8"/>'),
  read: ICON('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  edit: ICON('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  search: ICON('<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>'),
  web: ICON('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/>'),
  agent: ICON('<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4"/><path d="M9 13h.01"/><path d="M15 13h.01"/><path d="M9 17h6"/>'),
  mcp: ICON('<path d="M9 2v5"/><path d="M15 2v5"/><path d="M7 7h10v4a5 5 0 0 1-10 0z"/><path d="M12 16v6"/>'),
  thinking: ICON('<path d="M9 18h6"/><path d="M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V16h8v-1.3A7 7 0 0 0 12 2z"/>'),
  todo: ICON('<path d="M3 6l2 2 3-3"/><path d="M3 13l2 2 3-3"/><path d="M11 6h10"/><path d="M11 13h10"/><path d="M11 20h10"/>'),
  question: ICON('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
  sideChat: ICON('<path d="M5 3h8.5A2.5 2.5 0 0 1 16 5.5v4a2.5 2.5 0 0 1-2.5 2.5H8.2L4.5 15v-3.1A2.5 2.5 0 0 1 2.5 9.5v-4A2.5 2.5 0 0 1 5 3z"/><path d="M19.4 9.1a2.5 2.5 0 0 1 2.1 2.4v4a2.5 2.5 0 0 1-2 2.4V21l-3.7-3h-4.3a2.5 2.5 0 0 1-2.3-1.6"/>'),
  plan: ICON('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 10h6"/><path d="M9 14h6"/>'),
  skill: ICON('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  other: ICON('<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>'),
  error: ICON('<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16h.01"/>'),
  info: ICON('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>'),
  more: ICON('<path d="M5 12h.01"/><path d="M12 12h.01"/><path d="M19 12h.01"/>'),
  chevron: ICON('<path d="M9 6l6 6-6 6"/>', ' class="chat-chevron"'),
  copy: ICON('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
  check: ICON('<path d="M5 12l5 5L20 7"/>'),
  clock: ICON('<circle cx="12" cy="12" r="9"/><path d="M12 7.5V12l3 2"/>'),
  stop: ICON('<path d="M18 6L6 18"/><path d="M6 6l12 12"/>'),
  play: ICON('<path d="M7 4.5v15l12-7.5z"/>'),
  pause: ICON('<path d="M9 5v14"/><path d="M15 5v14"/>'),
  compact: ICON('<path d="M4 14h6v6"/><path d="M20 10h-6V4"/><path d="M14 10l7-7"/><path d="M3 21l7-7"/>'),
  up: ICON('<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>'),
  chevronDown: ICON('<path d="M6 9l6 6 6-6"/>'),
  file: ICON('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
  attach: ICON('<path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/>'),
};


// ---------- per-run state ----------
// One entry per run whose chat was opened (or launched) this page lifetime:
// the items read so far and the reader's own choices. Switching runs and back
// resumes from the cursor instead of reading the whole transcript again.
const cachedChatLists = new Map();
const sessions = new Map();
export function turnVersionsFor(runId) {
  return sessions.get(runId)?.data.turnVersions || [];
}
function replyVersion(row, context) {
  if (!row.terminal) return null;
  return context.versions?.find(version => version.at === row.item.at &&
    (version.replyId === row.item.id || row.item.id.endsWith(':' + version.replyId)));
}
function replyVersionHtml(row, context) {
  const version = replyVersion(row, context);
  if (!version) return '';
  const label = version.reason ? 'Checkpoint unavailable' : `Turn ${version.turn} changes`;
  const button = (action, text) => `<button type="button" data-chat-action="${action}" data-version="${esc(version.id)}"
    data-focus-key="${action}-${esc(version.id)}">${esc(text)}</button>`;
  return `<div class="chat-turn-actions">${button('turn-changes', label)}${version.reason ? '' : button('try-here', 'Try from here')}</div>`;
}
// The Pull request panel's Zerohands chip opens this run's Chat with the
// review's steps shown under the PR card's Review row.
window.addEventListener('orc:show-pr-review', event => {
  const { runId, url } = event.detail || {};
  if (!runId || !url) return;
  sessionFor(runId).showReviewOf = url;
  location.hash = `${encodeURIComponent(runId)}/${CHAT_KEY}`;
});
function sessionFor(runId) {
  let session = sessions.get(runId);
  if (session) {
    sessions.delete(runId);
    sessions.set(runId, session);
  } else {
    session = { runId, items: new Map(), order: [], cursor: null, data: {}, loaded: false, more: false,
                expanded: new Set(), outbox: [], savedReplies: [], follow: true, settled: null,
                sending: false, sendingNow: null, status: null };
    try {
      const saved = JSON.parse(sessionStorage.getItem(replyRecoveryKey(runId)));
      session.unconfirmed = saved?.unconfirmed === true;
      if (Array.isArray(saved?.drafts)) session.savedReplies = saved.drafts.filter(draft =>
        typeof draft?.text === 'string' && Array.isArray(draft.attachments) && draft.attachments.every(path => typeof path === 'string'));
    } catch { /* Storage off or unreadable. */ }
    sessions.set(runId, session);
    for (const id of sessions.keys()) {
      if (sessions.size <= SESSIONS_MAX) break;
      if (id !== runId && mounted?.runId !== id && !sessions.get(id).sending && !sessions.get(id).outbox.some(entry => entry.chatSubmission)) {
        sessions.delete(id);
        cachedChatLists.delete(id);
      }
    }
  }
  return session;
}

// A linked computer's saved transcript can predate even the listing we
// requested it against. Only a live read can confirm that checklist.
function cachedChat(response) {
  return response.headers?.get?.('X-Orc-Link-Stale') === '1'
    || Boolean(response.headers?.get?.('X-Orc-Link-Cache'));
}

let activePrefetch = null;
export function prefetchChat(runId) {
  if (!runId || mounted?.runId === runId) return;
  const existing = sessions.get(runId);
  if (existing?.loaded) return;
  if (activePrefetch?.runId === runId) return;
  activePrefetch?.controller.abort();
  const controller = new AbortController();
  const entry = { runId, controller, promise: null };
  const run = runs.find(row => row.id === runId);
  entry.promise = (async () => {
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/chat`,
        { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return false;
      const page = await response.json();
      if (controller.signal.aborted) return false;
      const session = sessionFor(runId);
      session.livePush = response.headers?.get?.('X-Orc-Live-Events') === '1';
      if (!session.loaded) {
        session.staleRefresh = cachedChat(response);
        applyPayload(session, page, session.staleRefresh || !run ? null : checklistKey(run));
      }
      return true;
    } catch {
      return false;
    } finally {
      if (activePrefetch === entry) activePrefetch = null;
    }
  })();
  activePrefetch = entry;
}

// What the conversation holds now, for a page that shows its message box
// without Chat: how a reply would go, the queue and the model.
export async function readChatState(runId) {
  const session = sessionFor(runId);
  if (!session.loaded) {
    prefetchChat(runId);
    return activePrefetch?.runId === runId ? activePrefetch.promise : false;
  }
  if (chatMounted(runId) || session.reading) return false;
  session.reading = true;
  const { cursor } = session;
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/chat${cursor ? `?since=${encodeURIComponent(cursor)}` : ''}`,
      { cache: 'no-store' });
    if (!response.ok) return false;
    const page = await response.json();
    // Chat opened meanwhile and reads for itself.
    if (chatMounted(runId) || session.cursor !== cursor) return false;
    applyPayload(session, page);
    return true;
  } catch { return false; } finally { session.reading = false; }
}

let mounted = null;   // { runId, root, session, run, view: {working, starting, mode} }
let pollTimer = 0;
let pollDueAt = 0;
let polling = false;
let pollAgain = false;
let pollController = null;
let tickTimer = 0;
let stampTimer = 0;
let outboxSeq = 0;
// Keep these aligned with the queue policies in ui/serve.py.
const QUEUE_STATUSES = ['running', 'awaiting-gate'];
const CHAT_QUEUE_STATUSES = [...QUEUE_STATUSES, 'escalated', 'complete', 'merging', 'merging-to-parent'];

const chatAttachmentKey = runId => `chat:${runId}`;
// The box under the pull request holds the same draft in a tray of its own:
// one key can only name one box on the page.
const NOTES_BOX_KEY = 'changes:';
export const notesAttachmentKey = runId => NOTES_BOX_KEY + runId;
// The run whose draft a message box holds, whichever of the two it is.
export const draftRunId = box => [chatAttachmentKey(''), NOTES_BOX_KEY]
  .flatMap(start => box.dataset.orcAttachmentKey?.startsWith(start) ? box.dataset.orcAttachmentKey.slice(start.length) : [])[0];

export function chatMounted(runId) {
  return !!mounted && mounted.runId === runId && mounted.root.isConnected;
}

export function chatAgentName(meta) {
  const harness = (meta || {}).harness;
  return AGENT_NAMES[harness] || knownHarness(harness)?.label || AGENT_NAMES[(meta || {}).sessionId ? 'claude' : ''] || 'The agent';
}

launchAttempts.subscribe(attempt => {
  if (chatMounted(attempt.runId)) renderChat();
});

// ---------- mounting ----------
function unmountChat() {
  const previous = mounted;
  if (!previous) return;
  // Back skips the outside click that dismisses the picker. Don't restore it on Forward.
  if (previous.modelShortcut && !previous.session.switching) previous.session.switcherOpen = false;
  previous.turnNav.dispose();
  cancelChatGlide();
  if (previous.list?.children.length > 0 && previous.session?.loaded) {
    previous.list.remove();
    // The walkthrough and its controls belong to this mount, not the cache.
    previous.resultRow.remove();
    previous.opened?.element.remove();
    // A return visit starts at the latest window. Keep those nodes, not
    // thousands more that Find or Show earlier temporarily brought in.
    while (previous.list.childElementCount > ROWS_SHOWN) previous.list.firstElementChild.remove();
    keepRecent(cachedChatLists, previous.runId, {
      list: previous.list,
      firstRow: previous.firstRow,
      mergeRowIds: previous.mergeRowIds,
    }, MAX_CACHED_LISTS);
  }
  mounted = null;
  setLiveChatRun(null);
  keepToastsClearOf(null);
  previous.dispose();
  previous.opened?.dispose();
  watchChatRuns(false);
  previous.resultText?.controller.abort();
  previous.resultPictures?.controller.abort();
  dropPictures(previous);
  previous.banner.dispose();
  pollController?.abort();
  clearTimeout(pollTimer);
  pollTimer = 0;
  pollDueAt = 0;
  syncTicker(false);
}

// The cards a run's Chat borrows for the questions waiting on it, back in
// their own place before `#content`, so that nothing redrawn takes them along.
export function parkQuestionCards() {
  const shell = $('content-shell');
  for (const id of ['pending-q', 'answer-card']) {
    if ($(id).parentElement !== shell) shell.insertBefore($(id), $('content'));
  }
}

/** Takes the mounted Chat away, for a screen that showed one outside a run's own page. */
export function closeChat() {
  const root = mounted?.root;
  parkQuestionCards();
  unmountChat();
  root?.remove();
}

/** Shows `run`'s Chat in `container`: a run's own page, or a vault's. One is on screen at a time. Its turns go in `turnsHost`. */
export function mountChat(run, container, turnsHost = $('tabbar')) {
  const session = sessionFor(run.id);
  if (chatMounted(run.id) && mounted.root.parentElement === container) {
    mounted.run = run;
    setLiveChatRun(run.id, { live: isLiveSseRun(run) });
    renderChat();
    schedulePoll(0);
    return;
  }
  // Two would share the ids of everything in them.
  if (mounted && mounted.root.parentElement !== container) closeChat();
  else unmountChat();
  setLiveChatRun(run.id, { live: isLiveSseRun(run) });
  session.revealedMessage = null;
  session.shownFrom = undefined;
  session.wholeChat = false;
  session.follow = true;
  const cachedList = cachedChatLists.get(run.id);
  const canReuseList = Boolean(cachedList && session.loaded);
  if (cachedList) cachedChatLists.delete(run.id);
  const agent = chatAgentName(run.meta);
  const questions = $('pending-q');
  container.innerHTML = `<section class="chat" data-part="chat" data-run-id="${esc(run.id)}" aria-label="Chat">
    <details class="stack-chat" hidden><summary data-stack-summary>Stack health</summary>
      <section class="stack-health" aria-label="Stack health" hidden></section></details>
    <div class="chat-body">
      <div class="chat-scroll">
        <div class="chat-lane chat-rows" role="log" aria-live="off" aria-label="Conversation with ${esc(agent)}"></div>
      </div>
      <button type="button" class="chat-jump jump-latest" hidden>${CHAT_DOWN_ICON}<span>Latest message</span></button>
    </div>
    <section class="chat-reviews" aria-label="Reviews" hidden>
      <div class="chat-lane">
        <button type="button" class="chat-reviews-toggle chat-subagents-toggle" aria-controls="run-panel-review">
          ${ICONS.search}<span class="chat-reviews-summary"></span>${ICONS.chevron}
        </button>
      </div>
    </section>
    <div class="chat-composer"><div class="chat-lane">
      <div class="chat-secrets" hidden></div>
      <div class="chat-plugin-banners" hidden></div>
      <div class="chat-continuation chat-follow-row" role="region" aria-label="Linked build" hidden></div>
      <div class="chat-plan-bar" role="region" aria-label="Plan" hidden><span class="status-spinner" aria-hidden="true" hidden></span><p class="chat-plan-text" role="status"><span class="chat-plan-say"></span><span class="chat-plan-note"></span></p><orc-button variant="ghost" size="compact" data-chat-action="view-plan" hidden>View plan</orc-button></div>
      <div class="chat-steps-row">
        <div class="chat-checks" hidden></div>
        <div class="chat-steps" hidden></div>
        <div class="chat-ship-media" hidden></div>
        <div class="chat-ship-diff" hidden></div>
        <button type="button" class="chat-ship-pr" data-chat-action="pr-description" aria-controls="run-diff" aria-expanded="false" title="Read the pull request’s description" hidden>${ICONS.pullRequest}PR description</button>
        <div class="chat-delivery" hidden></div>
        <div class="chat-flashcard" role="region" aria-label="Flashcard" hidden><orc-button variant="primary" size="compact" data-chat-action="show-calendar">Show in Calendar</orc-button></div>
      </div>
      ${doneBarHtml()}
      <div class="chat-next-stack chat-follow-row" role="region" aria-label="Next in this stack" hidden><p class="chat-follow-row-copy"><span class="chat-follow-row-say">Next in this stack</span><span class="chat-next-stack-pr"></span><span class="chat-next-stack-meta chat-follow-row-meta"></span></p><orc-button class="chat-next-stack-open" variant="ghost" size="compact" data-chat-action="review-next">Review next</orc-button></div>
      <p class="chat-amp-return" role="status" hidden></p>
      <p class="chat-ship-hold" role="status" hidden></p>
      <p class="chat-ship-missing" role="status" hidden>${ICONS.error}<span>${esc(agent)} stopped before opening Ship, so there is no Yeet or Merge button yet. Ask it to finish Ship.</span></p>
      <p class="chat-tasks-waiting" role="status" hidden></p>
      <ul id="chat-subagents-list" class="chat-subagents-list" aria-label="Subagent details" hidden></ul>
      <div class="chat-review-round chat-follow-row" role="region" aria-label="New on this PR" hidden><p class="chat-follow-row-copy"><span class="chat-follow-row-say">New on this PR</span><span class="chat-review-round-news chat-follow-row-meta"></span></p><orc-button class="chat-review-round-open" variant="ghost" size="compact" data-chat-action="review-round">Re-review</orc-button></div>
      <div id="chat-switcher" class="chat-switcher" role="dialog" aria-label="Switch model or account" hidden></div>
      <div class="run-banner" hidden></div>
      ${promptComposerHtml({ id: 'chat-prompt', label: `Message ${agent}`, rows: 2,
                             placeholder: `Reply to ${agent}…`, footer: `
        <span class="chat-composer-info">
          <button type="button" id="chat-effort" class="chat-session-settings" aria-haspopup="dialog" aria-expanded="false" aria-controls="chat-switcher" hidden></button>
          <button type="button" id="chat-side-toggle" class="chat-side-toggle" aria-controls="side-chat" aria-expanded="false" title="Ask a side question">${ICONS.sideChat}Side chat</button>
          <button type="button" class="chat-subagents-chip" aria-expanded="false" aria-controls="chat-subagents-list" hidden>
            <span class="chat-subagents-label">${ICONS.agent}<span class="chat-subagents-summary"></span></span>
          </button>
          <span id="chat-status" class="chat-status" role="status" aria-live="polite" aria-atomic="true"></span>
        </span>
        <span class="chat-controls">
          <span class="chat-actions">
            <span class="chat-plugin-actions"></span>
            <orc-icon-button id="chat-attach" label="${ATTACH_LABEL}" size="compact">${ICONS.attach}</orc-icon-button>
            <input id="chat-attach-input" type="file" multiple hidden>
          </span>
          <span class="chat-submit">
            <orc-button id="chat-stop" variant="ghost" size="compact" hidden><span class="chat-stop-mark" aria-hidden="true"></span>Stop</orc-button>
            <orc-button id="chat-send" variant="primary" size="compact" disabled>Send</orc-button>
            <orc-split-button id="chat-send-options" size="compact" label="Send options" menu-label="More send options" hidden>
              <button type="button" slot="menu" role="menuitem" class="push-choice" id="chat-send-now"><span class="push-choice-text"><span class="push-choice-name">Send now</span><span class="push-choice-line" id="chat-send-now-line"></span></span></button>
              <button type="button" slot="menu" role="menuitem" class="push-choice" id="chat-queue-reply"><span class="push-choice-text"><span class="push-choice-name">Queue reply</span><span class="push-choice-line">Waits until this turn ends.</span></span></button>
            </orc-split-button>
          </span>
        </span>` })}
    </div></div>
  </section>`;
  const root = container.querySelector(':scope > .chat');
  const scroller = root.querySelector('.chat-scroll');
  let list = root.querySelector('.chat-rows');
  if (canReuseList) {
    list.replaceWith(cachedList.list);
    list = cachedList.list;
  }
  const jump = root.querySelector('.chat-jump');
  const body = root.querySelector('.chat-body');
  const reviews = root.querySelector('.chat-reviews');
  const composer = root.querySelector('.chat-composer');
  const stepsRow = root.querySelector('.chat-steps-row');
  const turnNav = createTurnNav(scroller, turn => mounted.rowById.get(turn.rowId), jumpToChatTurn);
  turnsHost.querySelectorAll(':scope > .chat-turns-nav').forEach(node => node.remove());
  turnsHost.append(turnNav.element);
  // Only a run's own page has the cards for its questions.
  if (container === $('content')) scroller.append(questions, $('answer-card'));
  // Attachments belong to this run's draft, not to whichever Chat the
  // shared textarea id happens to be in next.
  $('chat-prompt').dataset.orcAttachmentKey = chatAttachmentKey(run.id);
  mounted = {
    runId: run.id, root, session, run,
    scroller, list, jump, body, reviews, composer, stepsRow,
    resultRow: elementFrom(`<div class="chat-row chat-row-result"><section class="chat-outcome" aria-label="Build result" hidden></section></div>`),
    done: root.querySelector('.chat-done'),
    turnNav,
    lastGutter: null, lastFloat: null, lastMaxScroll: 0,
    firstRow: canReuseList ? cachedList.firstRow : undefined,
    mergeRowIds: canReuseList ? new Set(cachedList.mergeRowIds) : new Set(),
    cardClips: new Map(), view: { working: false, starting: false, mode: 'idle' },
    failedReads: 0, rereading: false,
  };
  mounted.banner = createRunBanner(root.querySelector('.run-banner'), session, {
    onDraw() {
      syncChatTicker();
      // WebKit can clamp the transcript while Swarm progress replaces the
      // worker count, even when the banner ends up exactly the same height.
      scroller._chatFollowEnd?.();
    },
  });
  mounted.dispose = wireChat(root, session);
  watchChatRuns(true);
  if (canReuseList) mounted.observeMedia(list);
  ensureChatConfig({ maxAgeMs: CHAT_CONFIG_MAX_AGE_MS });
  renderChat({ syncScroll: false });
  if (session.follow) scrollToEnd(true);
  const firstRead = pollChat();
  takeModelShortcut(firstRead);
}

// Consume the Plan or Pull request shortcut once, even if the badge is now
// disabled. Pull request can sit beside a Chat that is already open.
function takeModelShortcut(firstRead) {
  const { root, session, run } = mounted;
  const chatHash = `#${encodeURIComponent(run.id)}/${CHAT_KEY}`;
  if (location.hash !== `${chatHash}?settings=model` || !(isPlanningComplete(run.meta) || hasDescription(run))) return;
  history.replaceState(history.state, '', chatHash);
  const badge = $('chat-effort');
  const open = () => {
    if (!badge.isConnected || location.hash !== chatHash || badge.hidden || badge.disabled) return;
    mounted.modelShortcut = true;
    openChatSwitcher();
  };
  // A first visit from Pull request can have a different live effort from launch.
  if (!firstRead || session.loaded || isPlanningComplete(run.meta)) return open();
  firstRead.then(() => {
    // Don't take focus back if the reader started typing or dismissed the picker.
    if (!root.contains(document.activeElement)) open();
  });
}

// Back undoes the shortcut. The page can be the same Chat, so nothing else shuts it.
window.addEventListener('popstate', () => {
  if (!mounted?.modelShortcut) return;
  mounted.modelShortcut = false;
  closeChatSwitcher();
});

// Polls of the Chat on screen. A plan that finishes while you are on it opens
// by itself, once. A Chat opened on a plan already waiting, by a link or from
// another of the run's tabs, keeps its View plan bar.
export function updateChatRun(run) {
  if (!chatMounted(run.id)) return;
  const finished = !planUnseen(mounted.run) && planUnseen(run);
  mounted.run = run;
  setLiveChatRun(run.id, { live: isLiveSseRun(run) });
  if (finished && chatOnScreen()) {
    revealPlan(run);
    return;
  }
  renderChat();
  takeModelShortcut();
  if (!pollTimer && !polling) schedulePoll(0);
}

// The run's chat composer is on screen and takes typing.
export function chatComposerReady() {
  const prompt = $('chat-prompt');
  return Boolean(prompt?.checkVisibility() && !prompt.disabled);
}

// Programmatic focus, as after a launch lands here: no keyboard ring. The
// attachment client wraps a newly built textarea in a mutation microtask,
// and moving the focused node drops its focus, so focus again after that.
export function focusChatComposer() {
  const focus = () => {
    const prompt = $('chat-prompt');
    if (!prompt || prompt.disabled) return;
    prompt.closest('.newconv-prompt')?.setAttribute('data-suppress-focus-ring', '');
    prompt.focus();
  };
  focus();
  queueMicrotask(focus);
}

function chatOnScreen() {
  return !!mounted && mounted.root.isConnected && !!mounted.root.offsetParent;
}

// ---------- polling ----------
function schedulePoll(delay) {
  clearTimeout(pollTimer);
  pollDueAt = performance.now() + delay;
  pollTimer = setTimeout(() => { pollTimer = 0; pollDueAt = 0; pollChat(); }, delay);
}

function scheduleLivePoll() {
  if (polling) { pollAgain = true; return; }
  if (pollTimer && pollDueAt <= performance.now() + LIVE_EVENT_COALESCE_MS) return;
  schedulePoll(LIVE_EVENT_COALESCE_MS);
}

// Chat has the log and the controls. Retire them if the listing already
// knows about a retry or a later stage, until Chat catches up.
function chatDeployment(listed, detail) {
  if (!detail || !listed) return detail || null;
  const difference = Date.parse(listed.requestedAt) - Date.parse(detail.requestedAt);
  if (difference) return difference > 0 ? null : detail;
  if (listed.state === 'deployed' && listed.siteVerified === false && detail.siteVerified !== false) return null;
  const stage = { queued: 0, running: 1, failed: 2, deployed: 2 };
  return stage[listed.state] > stage[detail.state] ? null : detail;
}

async function pollChat() {
  if (!chatOnScreen()) return;
  if (document.hidden) return schedulePoll(POLL_HIDDEN_MS);
  // One request at a time; a poll asked for meanwhile runs when it lands.
  if (polling) { pollAgain = true; return; }
  polling = true;
  pollAgain = false;
  const pollStart = performance.now();
  const { runId, session } = mounted;
  if (activePrefetch?.runId === runId) {
    const prefetched = await activePrefetch.promise;
    if (!chatMounted(runId)) {
      polling = false;
      if (chatOnScreen()) schedulePoll(0);
      return;
    }
    // A long chat's prefetch holds its end: drawn now, the rest read after.
    if (prefetched && session.loaded && (!session.more || session.tail)) {
      polling = false;
      const working = renderChat(session.follow ? { syncScroll: false } : undefined);
      const sseBacked = liveEventsWatchRun(runId) && session.livePush;
      const coalesceWait = Math.max(0, Math.round(LIVE_EVENT_COALESCE_MS - (performance.now() - pollStart)));
      schedulePoll(session.staleRefresh ? 0 : pollAgain ? coalesceWait : session.more ? 50 : working ? (sseBacked ? POLL_WORKING_SSE_MS : POLL_WORKING_MS)
        : (sseBacked ? POLL_IDLE_SSE_MS : POLL_IDLE_MS));
      return;
    }
  }
  const wasLoaded = session.loaded;
  const hadSteps = wasLoaded ? effectiveOpenSteps(runId, session.data.manualSteps) : null;
  const controller = pollController = new AbortController();
  let lastData = null;
  let payloadChanged = false;
  let staleResponse = false;
  let failed = false;
  try {
    let pages = 0;
    const deadline = performance.now() + 400;
    while (true) {
      // A run-list update can arrive while Chat is in flight. Keep this
      // checklist tied to the listing we actually requested it against.
      const stepsKey = checklistKey(mounted.run);
      const prevCursor = session.cursor;
      const previousQueue = session.data.queued;
      const query = prevCursor ? `?since=${encodeURIComponent(prevCursor)}` : '';
      const headers = {};
      if (globalThis.ORC_LINK_VIEW && (!prevCursor || session.staleRefresh)) {
        if (session.staleRefresh) {
          headers['X-Orc-Link-Refresh'] = '1';
          session.staleRefresh = false;
        } else if (!wasLoaded) {
          headers['X-Orc-Link-SWR'] = '1';
        }
      }
      const path = `/api/runs/${encodeURIComponent(runId)}/chat${query}`;
      const early = !wasLoaded && !prevCursor && globalThis.orcTakeLaptopRead?.(path, controller.signal);
      const response = (early && await early) || await fetch(path, {
        cache: 'no-store', signal: controller.signal, ...(Object.keys(headers).length ? { headers } : {}),
      });
      failed = !response.ok;
      if (failed) break;
      session.livePush = response.headers?.get?.('X-Orc-Live-Events') === '1';
      staleResponse = cachedChat(response);
      const page = await response.json();
      if (!chatMounted(runId)) break;
      // A send or removal completed after this read began. Its updated queue
      // wins. Keep the cursor so the next poll also gets these transcript rows.
      if (previousQueue !== session.data.queued) {
        pollAgain = true;
        break;
      }
      if (applyPayload(session, page, staleResponse ? null : stepsKey)) payloadChanged = true;
      lastData = page;
      pages += 1;
      // The end of a long chat is drawn at once; the whole of it comes later.
      if (wasLoaded || page.tail || page.more !== true || !page.cursor || page.cursor === prevCursor
          || pages >= 20 || performance.now() >= deadline) break;
    }
  } catch (error) {
    // Aborted, or the viewer is unreachable and the shell's own banner says so.
    failed = !controller.signal.aborted;
  }
  polling = false;
  if (!chatMounted(runId)) {
    // The reader moved to another run's Chat while this was out.
    if (chatOnScreen()) schedulePoll(0);
    return;
  }
  mounted.failedReads = failed ? mounted.failedReads + 1 : 0;
  const nowSteps = lastData && hadSteps !== null ? confirmedStepsLeft(mounted) : null;
  if (nowSteps !== null && nowSteps !== hadSteps) {
    payloadChanged = true;
    if (!nowSteps) clearRunWarning(runId, { kind: 'steps' });
    // Replacing a matching count would discard the listing's step IDs.
    if (nowSteps !== openManualSteps(mounted.run.meta)) {
      const token = applyManualStepsCount(runId, nowSteps);
      reflectRunChange(runId);
      refresh({ force: true }).finally(() => releaseManualStepsHold(runId, token));
    }
  }
  // Even an unchanged transcript can be the first successful poll after
  // losing the connection. Retry the file without repainting the whole Chat.
  if (lastData && session.answerFile?.retryAt) publishedAnswerFor(mounted.run);
  const needsIdleCheck = Boolean(mounted.view.working && mounted.run?.meta?.sessionAlive === false);
  const working = (!wasLoaded || payloadChanged || needsIdleCheck)
    ? renderChat(!wasLoaded && session.follow ? { syncScroll: false } : undefined)
    : Boolean(mounted.lastRenderActive);
  const sseBacked = liveEventsWatchRun(runId) && session.livePush;
  const coalesceWait = Math.max(0, Math.round(LIVE_EVENT_COALESCE_MS - (performance.now() - pollStart)));
  if (staleResponse) session.staleRefresh = true;
  const delay = staleResponse ? 0 : pollAgain ? coalesceWait : lastData && lastData.more ? 50
    : mounted.failedReads === 1 ? POLL_WORKING_MS
    : working ? (sseBacked ? POLL_WORKING_SSE_MS : POLL_WORKING_MS)
    // No event says how an Orc update ends, so ask until it does.
    : (sseBacked && session.data.orcUpdate?.state !== 'installing' ? POLL_IDLE_SSE_MS : POLL_IDLE_MS);
  schedulePoll(delay);
}

// With another page on screen this poll reads nothing and leaves no later one
// waiting, so coming back to the Chat reads what changed at once.
onLiveEvent('chat', ev => {
  if (ev?.runId && chatMounted(ev.runId)) scheduleLivePoll();
});
onLiveEvent('state', ({ connected, reopened, resumed }) => {
  if (!mounted || !chatOnScreen()) return;
  if (!connected) schedulePoll(mounted.view.working ? POLL_WORKING_MS : POLL_IDLE_MS);
  else if (reopened || resumed) schedulePoll(0);
});

// A queued message Orc sent on its own (Start now, the end of a turn) leaves
// the queue before the transcript records it. It moves to the outbox as it
// leaves, as Send now does, so its bubble stays put and turns solid instead of
// vanishing. A message removed from the queue is not handed off, and one the
// transcript never shows goes after the outbox's usual wait.
function handOffSentQueue(session, data) {
  if (!session.loaded || data.reset || !Array.isArray(data.queued)) return;
  const still = new Set(data.queued.map(entry => entry.id));
  const now = Date.now();
  const leaving = [];
  for (const item of session.data.queued || []) {
    if (still.has(item.id) || session.unqueued?.has(item.id) || item.id === session.sendingNow) continue;
    if (!item.text && item.resumed) continue;
    if (session.outbox.some(entry => entry.queueId === item.id
      || (item.chatSubmission && entry.chatSubmission === item.chatSubmission))) continue;
    const entry = { id: ++outboxSeq, queueId: item.id, text: item.text || '', note: item.note, resumed: item.resumed,
      gateAnswers: item.gateAnswers, chatSubmission: item.chatSubmission, state: 'sending', handoff: true,
      at: now, seen: nextPromptIndex(session, item.text || '', item.resumed) };
    session.outbox.push(entry);
    if (item.text && !item.chatSubmission && !item.note) leaving.push(entry);
  }
  // queued_prompt can release the whole queue as one user turn. Keep the
  // original bubbles until that exact batch or the individual echoes appear.
  if (leaving.length > 1) {
    const text = leaving.map(entry => entry.text).join('\n\n');
    const batch = { text, seen: promptCount(session, text) };
    for (const entry of leaving) entry.batch = batch;
  }
}

function applyPayload(session, data, stepsKey) {
  const previousKey = session.checklistKey;
  session.checklistKey = Array.isArray(data.manualSteps) ? stepsKey : null;
  const prevOutboxLen = session.outbox.length;
  const prevTail = session.tail === true;
  const prevMore = session.more === true;
  const prevLoaded = session.loaded === true;
  const prevPressed = session.pressedAutoMerge?.size || 0;
  const previousIds = new Set((session.data.queued || []).map(item => item.id));
  handOffSentQueue(session, data);
  const itemsChanged = Boolean(data.reset || data.items?.length);
  if (itemsChanged) session.orderedItems = null;
  // While Orc reads a long chat again from the start, it sends the chat's end
  // first. Messages already shown stay until the whole chat replaces them.
  const tail = data.tail === true;
  if (session.tail && !tail && data.reset) session.tailEnded = true;
  if (data.reset && !(tail && session.items.size)) {
    session.items.clear();
    session.order = [];
  }
  session.tail = tail;
  for (const item of data.items || []) {
    if (!item || !item.id) continue;
    if (!session.items.has(item.id)) session.order.push(item.id);
    session.items.set(item.id, item);
  }
  session.cursor = data.cursor || null;
  session.loaded = true;
  session.more = data.more === true;
  const nextData = {
    replyRoute: data.replyRoute, queueUncertain: data.queueUncertain === true,
    supported: data.supported !== false, harness: data.harness || null,
    effort: data.effort || null, model: data.model || null,
    agentAccount: data.agentAccount || data.claudeAccount || null,
    claudeAccount: data.claudeAccount || null,
    state: data.state || null, startPrompt: data.startPrompt || null, launch: data.launch || null,
    queued: Array.isArray(data.queued) ? data.queued : [], queueError: data.queueError || null, queueHeld: data.queueHeld === true, runPause: data.runPause || null,
    focusPaused: data.focusPaused === true, pauses: Array.isArray(data.pauses) ? data.pauses : [],
    turnFailure: data.turnFailure || null, permissionFallback: data.permissionFallback || null,
    subagents: Array.isArray(data.subagents) ? data.subagents : [],
    turnVersions: Array.isArray(data.turnVersions) ? data.turnVersions : [],
    swarmWorkers: Number(data.swarmWorkers) || 0,
    secretRequests: Array.isArray(data.secretRequests) ? data.secretRequests : [],
    manualSteps: Array.isArray(data.manualSteps) ? data.manualSteps : [],
    cloneOffers: data.cloneOffers || [],
    linkedLaunches: data.linkedLaunches || [],
    fixHere: data.fixHere === true,
    checks: Array.isArray(data.checks) ? data.checks : [],
    mergeConfirmation: data.mergeConfirmation || null,
    prUpdates: Array.isArray(data.prUpdates) ? data.prUpdates : [],
    settingChanges: Array.isArray(data.settingChanges) ? data.settingChanges : [],
    runActions: Array.isArray(data.runActions) ? data.runActions : [],
    walkthroughs: Array.isArray(data.walkthroughs) ? data.walkthroughs : [],
    watches: Array.isArray(data.watches) ? data.watches : [],
    addedAutomations: Array.isArray(data.addedAutomations) ? data.addedAutomations : [],
    autoMergeChanges: Array.isArray(data.autoMergeChanges) ? data.autoMergeChanges : [],
    buildProgress: data.buildProgress || [],
    deploy: data.deploy || null,
    orcUpdate: data.orcUpdate || null,
    deploySetup: data.deploySetup || null,
    deploySetupManual: data.deploySetupManual || null,
  };
  const nextDataJson = JSON.stringify(nextData);
  const dataChanged = nextDataJson !== session.dataJson;
  const versionsChanged = dataChanged && JSON.stringify(session.data.turnVersions || []) !== JSON.stringify(nextData.turnVersions);
  if (session.walkthroughLog && JSON.stringify(session.data.walkthroughs) !== JSON.stringify(nextData.walkthroughs)) {
    session.walkthroughLog = null;
  }
  session.data = nextData;
  session.dataJson = nextDataJson;
  if (versionsChanged) document.dispatchEvent(new CustomEvent('orc:turn-versions', { detail: session.runId }));
  for (const change of session.data.autoMergeChanges) session.pressedAutoMerge?.delete(change.id);
  const now = Date.now();
  const recorded = new Set((data.items || []).map(item => item.chatSubmission).filter(Boolean));
  const queuedIds = new Set(session.data.queued.map(item => item.id));
  const newSteers = session.data.queued.filter(item => item.steer && !previousIds.has(item.id));
  session.outbox = session.outbox.filter(entry => {
    if (entry.handoff && (queuedIds.has(entry.queueId) || now - entry.at >= OUTBOX_TTL_MS)) return false;
    if (entry.chatSubmission) return !recorded.has(entry.chatSubmission);
    if (entry.batch && promptCount(session, entry.batch.text) > entry.batch.seen) return false;
    if (promptCount(session, entry.text, entry.resumed) > entry.seen) return false;
    if (entry.state === 'sending') return true;
    if (entry.state !== 'steered') return now - entry.at < OUTBOX_TTL_MS;
    // Older servers give us no steer id. Match each new requeue only once.
    if (entry.steerId) return !queuedIds.has(entry.steerId) && now - entry.at < STEERED_OUTBOX_TTL_MS;
    const index = newSteers.findIndex(item => item.text === entry.text);
    if (index >= 0) newSteers.splice(index, 1);
    return index < 0 && now - entry.at < STEERED_OUTBOX_TTL_MS;
  });
  return !prevLoaded || itemsChanged || dataChanged || previousKey !== session.checklistKey || prevTail !== session.tail || prevMore !== session.more
    || prevOutboxLen !== session.outbox.length || prevPressed !== (session.pressedAutoMerge?.size || 0);
}

// 32 hex characters. crypto.randomUUID is missing over plain http, such as a phone on LAN.
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

// A fresh delivery ID follows this send through the queue and transcript,
// even when the same run submits identical answers in two rounds.
export function showSendingAnswers(runId, gateAnswers) {
  const id = randomId();
  const session = sessionFor(runId);
  const entry = { id, chatSubmission: id, gateAnswers, state: 'sending' };
  session.outbox.push(entry);
  followSentMessage(runId, session, renderChat);
  return { id, finish(delivered) {
    if (delivered) entry.state = 'sent';
    else {
      session.outbox = session.outbox.filter(other => other !== entry);
      session.expanded.delete(`answers:${id}`);
    }
    if (chatMounted(runId)) {
      renderChat();
      schedulePoll(0);
    }
  } };
}

// Transcripts split skill commands from arguments and attachment references
// from text; outbox entries still contain the original submitted string. A
// follow-up reaches the agent wrapped in the orc entry command, which the
// transcript records as the message's command. The server picks that wrapper
// from run state Chat may not have polled yet, so either form counts.
function promptCount(session, text, resumed = false) {
  const wanted = displayCommand(splitAttachments(text).text.trim());
  const answer = questionReplyAnswers(text);
  let count = 0;
  for (const item of session.items.values()) {
    if (item.kind === 'notice' && answer !== null && item.answer === answer) count += 1;
    if (item.kind !== 'user' || (resumed && !item.resumed)) continue;
    const recorded = (item.text || '').trim();
    const forms = [[item.command, recorded].filter(Boolean).join(' ')];
    if (ORC_ENTRY.test(item.command || '')) forms.push(recorded);
    if (forms.some(form => displayCommand(form) === wanted)) count += 1;
  }
  return count;
}

// The transcript has no client id for ordinary messages. Reserve successive
// occurrences so one new row can retire only one identical pending reply.
function nextPromptIndex(session, text, resumed = false) {
  let index = promptCount(session, text, resumed);
  for (const pending of session.outbox) {
    if (pending.text === text && !!pending.resumed === !!resumed && pending.seen >= index) index = pending.seen + 1;
  }
  return index;
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && chatOnScreen()) {
    schedulePoll(0);
  }
});

// ---------- derived state ----------
function orderedItems(session) {
  return session.orderedItems ??= session.order.map(id => session.items.get(id)).filter(Boolean);
}

// A headless run takes a message between turns too: sending starts the next.
// A run from before headless sessions takes one as well: the message resumes
// its conversation headlessly.
export function sessionTakesChat(meta) {
  if (meta.route === 'external') {
    const takes = isExternalConversation(meta) ? ['working', 'idle'] : ['needs-you'];
    return meta.status === 'running' && takes.includes(meta.externalRun?.status);
  }
  return hasOwnedLivePane(meta) || isHeadlessRun(meta) || !!resumeId(meta)
    || (meta.harness === 'codex' && meta.sessionAlive === true);
}

// An answered question or a merged run stays terminal, but its agent still
// takes messages: it answers a further question in place, or starts the work
// as a new run.
const takesFollowUp = run => (isQuestionRun(run) || run.meta?.status === 'merged')
  && run.meta?.remote !== true;

// A Chat that only shows what happened: nothing can be sent from it, so its
// run can start no review round either.
export function isReadOnlyChat(run) {
  const meta = run.meta || {};
  if (meta.route === 'external') return !sessionTakesChat(meta) || meta.remote === true;
  return isReadOnlyRun(meta) && !takesFollowUp(run) && !publishedLocalEval(meta) && !takesReviewRound(meta);
}

// Whether a message sent now reaches the agent, as the composer's Send would
// send it: an open question takes it as its answer, and a busy agent or a
// read-only run takes none.
const composerTakesMessage = mode => !['readonly', 'busy', 'question', 'starting', 'failed'].includes(mode);

function composerMode(run, session, working, starting) {
  const meta = run.meta || {};
  if (launchAttempts.forRun(run.id)?.state === 'failed') return 'failed';
  if (isReadOnlyChat(run)) return 'readonly';
  if (meta.route === 'external') return meta.externalRun.status === 'working' ? 'working' : 'idle';
  const answered = takesFollowUp(run);
  if (starting) return 'starting';
  if (!sessionTakesChat(meta)) return answered ? 'answered' : meta.sessionAlive === true ? 'detached' : 'offline';
  // The server refuses a message that the open question would take as its
  // answer; Codex steers past its async questions instead.
  if (meta.pendingQuestion && meta.harness !== 'codex') return 'question';
  if (!working) return 'idle';
  // Chat can continue after escalation or completion without reopening the run.
  return answered || meta.harness === 'codex' || CHAT_QUEUE_STATUSES.includes(meta.status) ? 'working' : 'busy';
}

// ---------- rendering ----------
const TIME = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const DAY_TIME = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const FULL_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'medium' });
// The dividers that head each part of a plan shown with its build.
const PART_DIVIDERS = { plan: 'is-plan', 'start-work': 'is-start-work' };
const TIME_CACHE_MAX = 2000;
const timeHtmlCache = new Map();
let timeCacheDay = new Date().toDateString();
function todayKey() {
  const day = new Date().toDateString();
  if (day !== timeCacheDay) {
    timeCacheDay = day;
    timeHtmlCache.clear();
  }
  return timeCacheDay;
}

function timeHtml(at) {
  const raw = at || '';
  if (!raw) return '';
  const todayStr = todayKey();
  let html = timeHtmlCache.get(raw);
  if (html !== undefined) return html;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) html = '';
  else {
    const today = date.toDateString() === todayStr;
    html = `<time class="chat-time" datetime="${esc(date.toISOString())}" title="${esc(FULL_TIME.format(date))}">${esc((today ? TIME : DAY_TIME).format(date))}</time>`;
  }
  if (timeHtmlCache.size >= TIME_CACHE_MAX) timeHtmlCache.clear();
  timeHtmlCache.set(raw, html);
  return html;
}

function formatTurnClock(at) {
  if (!at) return '';
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  return (date.toDateString() === todayKey() ? TIME : DAY_TIME).format(date);
}

// A row's time in the left gutter, shown on hover or focus as a reply's is.
function gutterTimeHtml(at) {
  const time = timeHtml(at);
  return time ? `<div class="chat-gutter-time">${time}</div>` : '';
}

// Model-authored HTML stays escaped; remote images stay opt-in links.
function safeHref(href) {
  const value = String(href || '').trim();
  return /^(https?:|mailto:)/i.test(value) ? value : null;
}
// Match the original URL before a linked window rewrites loopback links
// to Connect. Its own /runs/ route already serves the viewed computer.
function chatPageLink(href, text) {
  if (!mounted || !/\.html?(?:[?#]|$)/i.test(href)) return null;
  const media = href.replace(/^\.\//, '');
  if (media.startsWith('media/')) {
    const raw = media.split(/[?#]/)[0];
    let path;
    try { path = decodeURIComponent(raw); } catch { return null; }
    if (!mounted.run?.files?.some(file => file.path === path)) return null;
    href = fileUrl(mounted.runId, path) + media.slice(raw.length);
  } else if (!/^(?:https?:\/\/|\/runs\/)/i.test(href)) return null;
  const route = mediaRoute(href);
  if (route?.source !== 'run' || !/\.html?$/i.test(route.path)
    || ORDER.includes(route.path.toLowerCase()) || route.path.split('/').some(part => !part || part.startsWith('.'))) return null;
  const url = new URL(href, document.baseURI);
  if (url.username || url.password) return null;
  if (/^media\/[^/]+-mockup\.html?$/i.test(route.path) || /^open in browser$/i.test(text)) return linkHtml(href, text);
  return `<a href="${esc(url.pathname + url.search + url.hash)}" data-text-stage="page" aria-haspopup="dialog">${text}</a>`;
}
// A run named in its own Chat is the page the reader is on: its words stay and
// lead nowhere, and a link to one of its pages needs no card about the run.
const otherRun = id => (id === mounted?.runId ? null : knownRun(id));
function chatLinkHtml(href, text, runLink) {
  const page = mounted ? ownRunPage(href, mounted.runId) : null;
  return page === '' ? text : linkHtml(href, text, page === null ? { runLink } : {});
}
function localHtmlPath(value) {
  return /^(?:\.\/)?[\w-][\w ./-]*\.html?$/i.test(value)
    && !value.split('/').some(part => part === '..' || part === '.git');
}
function chatFileLink(path, text, lines) {
  const range = lines ? ` data-chat-file-lines="${lines.start}-${lines.end}"` : '';
  return `<a href="#${encodeURIComponent(mounted.runId)}/__chat__" data-chat-file="${esc(path)}"${range} title="Open in Files">${text}</a>`;
}
const ASSET_CHEVRON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
function chatAssetLink(path, labelHtml = null) {
  const kind = mediaKind(path) || 'image';
  const name = path.replace(/\\/g, '/').split('/').pop() || path;
  const label = labelHtml || esc(name);
  return `<a href="#${encodeURIComponent(mounted.runId)}/__chat__" class="chat-asset-link" data-chat-asset="${esc(path)}" title="${esc(`Open in Assets — ${path}`)}"><span class="chat-asset-icon" aria-hidden="true">${ASSET_ICONS[kind] || ASSET_ICONS.image}</span><span class="chat-asset-label">${label}</span> <span class="chat-asset-cue">Assets${ASSET_CHEVRON}</span></a>`;
}
function chatMediaPath(value) {
  const direct = mediaReferencePath(value);
  if (direct) return direct;
  const bare = mediaReferencePath(value, { allowBare: true });
  if (!bare || !mounted?.run) return null;
  const clean = bare.replace(/^\.\//, '');
  const inRun = (mounted.run.files || []).some(file => file.path === clean);
  const inDiff = (runDiffFiles(mounted.run) || []).some(file => file.path === clean);
  return inRun || inDiff ? clean : null;
}
// Only paths under a real filesystem root link to Finder, so an API route
// such as `/runs/x/open-in` stays code.
const FINDER_PATH = /^(?:~|\/(?:Users|Volumes|Applications|private|home|mnt|tmp|opt|var\/folders))(?:\/[^/\0<>"`|*?\r\n]*)*$/;
export function finderPath(value) {
  const path = typeof value === 'string' ? value.trim() : '';
  return FINDER_PATH.test(path) && !path.split('/').includes('..') ? path : null;
}
// A home folder links when the prose places something in it ("saved to
// Downloads", "your Pictures folder"), so "Claude Desktop" stays a name.
const FINDER_TEXT = new RegExp([
  String.raw`(^|[\s(\[])((?:~|\/(?:Users|Volumes|private|home|mnt|tmp|var\/folders))\/[\w.@+%~-]*(?:\/[\w.@+%~-]+)*\/?)`,
  String.raw`(\b(?:(?:[Tt]o|[Ii]nto|[Ii]n|[Ff]rom|[Uu]nder|[Ii]nside)\s+(?:(?:the|your|my)\s+)?|(?:[Oo]n\s+(?:the|your|my)|[Yy]our|[Mm]y)\s+))?\b(Downloads|Desktop|Documents|Pictures|Movies|Music)\b(?![\w/-]|\.\w)(\s+folder\b)?`,
].join('|'), 'g');
function finderLinkHtml(path, text, knownFolder) {
  const marker = knownFolder ? ` data-known-folder="${esc(knownFolder)}"` : '';
  return `<a href="#${encodeURIComponent(mounted.runId)}/__chat__" data-chat-finder="${esc(path)}"${marker} title="Open in ${fileManagerName()}">${text}</a>`;
}
function finderTextHtml(html) {
  return html.replace(FINDER_TEXT, (match, lead, path, place, folder, suffix) => {
    if (path) {
      const stop = path.match(/\.*$/)[0];
      const clean = path.slice(0, path.length - stop.length);
      if (mediaKind(clean)) return `${lead}${chatAssetLink(clean)}${stop}`;
      return `${lead}${finderLinkHtml(clean, esc(clean))}${stop}`;
    }
    if (!place && !suffix) return match;
    const knownFolder = window.ORC_INSTANCE?.windows && folder === 'Downloads' ? folder : null;
    return `${place || ''}${finderLinkHtml(`~/${folder}`, folder, knownFolder)}${suffix || ''}`;
  });
}
// Finder is on the Mac that runs Orc, so a viewer elsewhere gets the file.
async function downloadChatFile(path) {
  const url = `/api/runs/${encodeURIComponent(mounted.runId)}/chat-file?path=${encodeURIComponent(path)}`;
  const response = await fetch(`${url}&check=1`);
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not download the file');
  downloadFile(url, result.name);
}
function revealInFinder(path, knownFolder) {
  // A linked view would open Finder on the other laptop.
  if (window.ORC_LINK_VIEW) { downloadChatFile(path).catch(error => showToast(error.message)); return; }
  fetch('/api/finder/reveal', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, knownFolder }),
  }).then(async response => {
    const result = await response.json().catch(() => ({}));
    if (result.download) return downloadChatFile(path);
    if (!response.ok) throw new Error(result.error || `Could not open ${fileManagerName()}`);
    announce(`Opened in ${fileManagerName()}`);
  }).catch(error => showToast(error.message));
}
// A shell command block gets a Terminal button, which types it into a new
// terminal tab. Shell means a `!` command, an aws command, a block fenced as a
// shell language, or an untagged block starting with a common command or an
// orc- helper.
// Untagged blocks need that first word, so plain output or a path gets none.
// Several lines need the fence, and a shell that holds them until Enter.
const SHELL_FENCES = new Set(['bash', 'sh', 'zsh', 'shell', 'console']);
const SHELL_WORDS = new Set([
  'sudo', 'bash', 'sh', 'zsh', 'brew', 'git', 'gh', 'open', 'cd', 'ls', 'launchctl',
  'defaults', 'curl', 'wget', 'docker', 'make', 'mkdir', 'chmod', 'kill', 'killall', 'ssh',
  'rm', 'cp', 'mv', 'cat', 'touch', 'export', 'source', 'xcrun', 'xcodebuild',
  // Package managers and runners for JavaScript, Python and other languages.
  'node', 'npm', 'npx', 'pnpm', 'pnpx', 'yarn', 'bun', 'bunx', 'deno', 'corepack',
  'nvm', 'fnm', 'volta', 'python', 'python3', 'pip', 'pip3', 'pipx', 'uv', 'uvx',
  'poetry', 'pytest', 'cargo', 'rustup', 'go', 'ruby', 'gem', 'bundle', 'rails',
  'php', 'composer', 'swift', 'dotnet', 'mvn', 'gradle',
  // Deploy and infrastructure command lines.
  'wrangler', 'vercel', 'netlify', 'firebase', 'supabase', 'flyctl', 'fly',
  'heroku', 'gcloud', 'az', 'kubectl', 'helm', 'terraform',
]);
function runnableBlock(text, lang = '') {
  const line = String(text || '').trim();
  if (!line) return null;
  const fence = String(lang || '').trim().split(/\s/)[0].toLowerCase();
  if (/[\n\t]/.test(line)) {
    const lines = window.ORC_TERMINAL_HOLDS_PASTES && SHELL_FENCES.has(fence) ? shellLines(line) : '';
    return lines || null;
  }
  if (/^!(?!!)\s*\S/.test(line)) return line;
  // A `$ ` prompt is how a reply shows a command, not part of it.
  const command = line.replace(/^\$\s+/, '');
  if (!command) return null;
  if (/^aws\s+\S/.test(command)) return command;
  if (SHELL_FENCES.has(fence)) return command;
  const word = command.split(/\s/)[0];
  // Orc's own helpers are all named orc-<something>.
  return !fence && (SHELL_WORDS.has(word) || /^orc-[\w-]+$/.test(word)) ? command : null;
}
// The shell line a `!` command stands for: a shell would read the `!` as
// history expansion.
function shellLine(command) {
  return command.replace(/^!\s*/, '');
}
const markdownParsers = {};
// runnable: false leaves out the Terminal buttons, for text whose commands are the
// agent's to run, such as a plan it wrote for itself.
function markdownParser(breaks, followups = false, user = false, runnable = true) {
  const key = `${followups ? 1 : 0}:${user ? 'user' : 'full'}:${runnable ? 1 : 0}:` + (breaks ? 'breaks' : 'plain');
  if (markdownParsers[key] !== undefined) return markdownParsers[key];
  const marked = window.marked;
  let linkDepth = 0;
  markdownParsers[key] = marked && marked.Marked ? new marked.Marked({
    gfm: true, breaks,
    extensions: followups ? [codexFollowupExtension(esc), chatDetailsExtension(esc, ICONS.chevron)] : [],
    tokenizer: user ? USER_MARKDOWN_TOKENIZER : undefined,
    renderer: {
      html(token) { return esc(String(token.text ?? token.raw ?? '')); },
      link(token) {
        linkDepth += 1;
        let text;
        try { text = this.parser.parseInline(token.tokens); }
        finally { linkDepth -= 1; }
        const href = safeHref(token.href);
        // A bare link reads as its badge; a link given words keeps them.
        const bare = !token.raw.startsWith('[');
        const issue = href && bare && linearIssue(href);
        if (issue) return linearBadgeHtml(issue);
        const page = chatPageLink(token.href, text);
        if (page) return page;
        const orcMedia = !href && mounted && mediaRoute(token.href);
        if (orcMedia && mediaKind(orcMedia.path)) {
          return `<a href="${esc(token.href)}">${text}</a>`;
        }
        const asset = !href && mounted && chatMediaPath(token.href);
        if (asset) return chatAssetLink(asset, token.text.trim() === token.href.trim() ? null : text);
        if (href) return chatLinkHtml(href, text, bare ? 'bare' : 'named');
        const file = mounted && fileReferencePath(token.href);
        const folder = mounted && !file && finderPath(token.href);
        return file ? chatFileLink(file, text, fileReferenceLines(token.href))
          : folder ? finderLinkHtml(folder, text) : text;
      },
      text(token) {
        const html = marked.Renderer.prototype.text.call(this, token);
        if (!mounted || linkDepth || token.tokens) return html;
        const linked = runRefsHtml(html, otherRun);
        return finderTextHtml(user ? skillRefsHtml(linked, transcriptSkill) : linked);
      },
      codespan(token) {
        const code = marked.Renderer.prototype.codespan.call(this, token);
        // Backticks the user typed mean exactly these characters: no link,
        // image or Run button.
        if (linkDepth || user) return code;
        const rawCode = token.raw.match(/^(`+)([\s\S]*?)\1$/)?.[2];
        const value = rawCode?.includes("\n")
          ? rawCode.replace(/[ \t]*\r?\n[ \t]*/g, "").trim() : token.text;
        if (mounted && /^\/(?!\/)[^\r\n]+\.(?:png|jpe?g|webp|gif|bmp|avif)$/i.test(value)) {
          return chatImageHtml(`/api/runs/${encodeURIComponent(mounted.runId)}/chat-image?path=${encodeURIComponent(value)}`, value.split('/').pop(), { source: value });
        }
        const run = runRefHtml(value, otherRun);
        if (run) return run;
        const href = safeHref(value);
        const page = chatPageLink(value, code);
        if (page) return page;
        if (href && !/\s/.test(value)) return chatLinkHtml(href, code, 'bare');
        if (mounted && localHtmlPath(value)) {
          return `<a href="#${encodeURIComponent(mounted.runId)}/__chat__" data-chat-html="${esc(value)}" title="Open in browser">${code}</a>`;
        }
        const media = mounted && chatMediaPath(value);
        if (media) return chatAssetLink(media);
        const file = mounted && fileReferencePath(value);
        if (file) return chatFileLink(file, code, fileReferenceLines(value));
        const folder = mounted && finderPath(value);
        if (folder) return finderLinkHtml(folder, code);
        if (runnable && mounted && /^!(?!!)\s*\S/.test(value)) {
          // It opens in a terminal, so it reads as the shell line, without the
          // `!` the chat box needs. A linked view pastes it there, so keeps it.
          const [title, shown] = window.ORC_LINK_VIEW ? ['Paste into the chat box', code]
            : ['Type it into a terminal tab', `<code>${esc(shellLine(value))}</code>`];
          return `<span class="chat-shell-command"><button type="button" class="chat-paste-command" data-chat-paste="${esc(value)}" title="${title}">${shown}</button>${runButtonHtml(shellLine(value))}</span>`;
        }
        return code;
      },
      // The wrapper anchors the copy button, which would otherwise scroll
      // sideways with a wide block. ui/md-callouts.js handles its click.
      // A Mermaid block stays bare: ui/js/mermaid.js swaps it for a diagram,
      // which would strand the button outside it. A text diagram is drawn
      // here; its hidden <pre> keeps the source for the button to copy.
      code(token) {
        const block = marked.Renderer.prototype.code.call(this, token);
        if (token.lang === 'mermaid') return block;
        const copy = `<orc-icon-button class="code-copy" variant="ghost" size="compact" label="Copy code">${ICONS.copy}</orc-icon-button>`;
        if (token.lang === 'diagram') {
          return `<div class="chat-code chat-diagram"><div class="chat-diagram-frame" tabindex="0">${textDiagramSvg(token.text)}</div><pre hidden><code>${esc(token.text)}</code></pre>${copy}</div>`;
        }
        const command = runnable && mounted && runnableBlock(token.text, token.lang);
        return `<div class="chat-code">${block}${copy}${command ? runButtonHtml(shellLine(command)) : ''}</div>`;
      },
      // A table spans the column like every other block. Its wrapper scrolls
      // sideways when it is too wide, so the table itself never has to shrink.
      table(token) {
        token.header.forEach((header, column) => {
          if (header.text.trim().toLowerCase() !== 'status') return;
          for (const row of token.rows) {
            const prefix = row[column]?.tokens[0];
            if (prefix?.type !== 'text') continue;
            const label = /^\p{Extended_Pictographic}\uFE0F? +\p{L}+(?:(?: +\p{L}+){1,2}(?=[.!:]|$))?/u;
            prefix.text = prefix.text.replace(label, match => match.replace(/ /g, '\u00a0'));
          }
        });
        return `<div class="chat-table">${marked.Renderer.prototype.table.call(this, token)}</div>`;
      },
      image(token) {
        const href = safeHref(token.href);
        const label = esc(String(token.text || token.href || 'image'));
        const source = localImageSource(String(token.href || ''));
        if (source && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(source) && mounted) {
          const normalized = normalizeImagePath(source);
          const alt = token.text || humanizeImageLabel(normalized) || 'Image';
          return chatImageHtml(`/api/runs/${encodeURIComponent(mounted.runId)}/chat-image?path=${encodeURIComponent(source)}`, alt, { source: normalized });
        }
        return href ? linkHtml(href, label) : label;
      },
    },
  }) : null;
  return markdownParsers[key];
}
// A command the user typed mid-message reaches the agent as a skill, so it
// shows as one too. The skill list loads on first need and rerenders the chat.
let skillsVersion = 0;
function transcriptSkill(name) {
  const skills = mounted?.skillInvocation;
  const skill = skills?.skill(name);
  if (!skill) skills?.preload();
  return skill;
}
const markdownCache = new Map();
const MARKDOWN_KEPT = 2000;
function markdownHtml(text, { breaks = false, followups = false, user = false, runnable = true } = {}) {
  const key = `${mounted?.runId || ""}:${breaks ? 1 : 0}:${followups ? 1 : 0}:${user ? `1:${skillsVersion}` : 0}:${runnable ? 1 : 0}:${runRefsKey(text)}:${text}`;
  let html = markdownCache.get(key);
  // Every render asks for each message on screen again. Dropping the entry
  // unused for longest keeps them all; dropping the oldest would, past the
  // limit, parse every message again on every render.
  if (html !== undefined) markdownCache.delete(key);
  else {
    const parser = markdownParser(breaks, followups, user, runnable);
    try {
      html = parser ? parser.parse(text) : `<p>${esc(text)}</p>`;
      if (!user && html.includes('chat-image')) html = groupChatImagesHtml(html);
    } catch (error) { html = `<p>${esc(text)}</p>`; }
  }
  markdownCache.set(key, html);
  if (markdownCache.size > MARKDOWN_KEPT) markdownCache.delete(markdownCache.keys().next().value);
  return html;
}

// Some harness agents embed local images as file:// URLs. Chat serves them by path,
// like a bare path; a file URL naming another host stays unrendered.
function localImageSource(href) {
  if (!/^file:\/\//i.test(href)) return href;
  try {
    const url = new URL(href);
    return url.hostname ? '' : decodeURIComponent(url.pathname);
  } catch (error) { return ''; }
}

function normalizeImagePath(value) {
  return String(value || '').trim().replace(/^\.\//, '');
}

function humanizeImageLabel(path) {
  const base = normalizeImagePath(path).split('/').pop()?.replace(/\.[^.]+$/, '') || '';
  const words = base.replace(/[-_]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'Image';
}

function chatImageCaption(label, source) {
  const text = String(label || '').trim();
  if (text && text !== 'Image') return text;
  return source ? humanizeImageLabel(source) : '';
}

function chatImageGalleryHtml(cards) {
  const count = cards.length;
  return `<div class="chat-image-gallery" data-count="${count}" data-cols="${Math.min(count, 3)}">${cards.join('')}</div>`;
}

function isImageOnlyParagraph(node) {
  if (!node || node.nodeType !== 1 || node.tagName !== 'P') return false;
  let hasImage = false;
  for (const child of node.childNodes) {
    if (child.nodeType === 3) {
      if (child.textContent.trim()) return false;
      continue;
    }
    if (child.nodeType !== 1) return false;
    if (child.tagName === 'BR') continue;
    if (child.matches('a.chat-image')) {
      hasImage = true;
      continue;
    }
    return false;
  }
  return hasImage;
}

function groupChatImagesHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const children = [...tpl.content.childNodes];
  for (let i = 0; i < children.length; i += 1) {
    if (!isImageOnlyParagraph(children[i])) continue;
    const run = [];
    let j = i;
    while (j < children.length) {
      if (isImageOnlyParagraph(children[j])) {
        run.push(children[j]);
        j += 1;
        continue;
      }
      if (children[j].nodeType === 3 && !children[j].textContent.trim()) {
        j += 1;
        continue;
      }
      break;
    }
    const images = run.flatMap(p => [...p.querySelectorAll('a.chat-image')]);
    if (images.length >= 2) {
      const gallery = document.createElement('div');
      gallery.className = 'chat-image-gallery';
      gallery.dataset.count = String(images.length);
      gallery.dataset.cols = String(Math.min(images.length, 3));
      for (const img of images) gallery.append(img);
      run[0].replaceWith(gallery);
      for (let k = 1; k < run.length; k += 1) run[k].remove();
    } else if (images.length === 1 && run.length === 1) {
      run[0].replaceWith(images[0]);
    }
    i = j - 1;
  }
  return tpl.innerHTML;
}

function chatImageHtml(url, label, { source = '', caption = true } = {}) {
  const captionText = caption ? chatImageCaption(label, source) : '';
  const pathAttr = source ? ` data-chat-image-path="${esc(normalizeImagePath(source))}"` : '';
  return `<a class="chat-image" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(label)}"${pathAttr}><span class="chat-image-frame"><img src="${esc(url)}" alt="${esc(label)}" loading="lazy"></span>${captionText ? `<span class="chat-image-caption">${esc(captionText)}</span>` : ''}</a>`;
}

function toolImagesHtml(items) {
  if (!mounted) return '';
  return items.flatMap(item => (item.images || []).map((key, index) =>
    chatImageHtml(`/api/runs/${encodeURIComponent(mounted.runId)}/chat-image?image=${encodeURIComponent(key)}`, `Tool image ${index + 1}`, { caption: false }))).join('');
}

function parseAnswerMediaMeta(markdown) {
  const order = [];
  const captions = new Map();
  const seen = new Set();
  const pattern = /!\[([^\]]*)\]\(\s*(?:<([^>\r\n]+)>|([^\s)]+))(?:\s+"[^"\r\n]*")?\s*\)/g;
  for (const match of String(markdown || '').matchAll(pattern)) {
    const rawPath = normalizeImagePath(match[2] || match[3] || '');
    if (!rawPath.startsWith('media/') || seen.has(rawPath)) continue;
    seen.add(rawPath);
    order.push(rawPath);
    const alt = match[1].trim();
    if (alt) captions.set(rawPath, alt);
  }
  return { order, captions };
}

function answerFileKey(run) {
  const answer = run?.files?.find(file => file.path === 'answer.md');
  return answer ? `${answer.size}:${answer.mtime ?? run.mtime}` : '';
}

// The fallback reply and gallery captions share one read per file version.
// A successful empty answer is cacheable. A failed read waits for a later
// refresh, backing off even if the transcript is streaming rapidly.
function publishedAnswerFor(run) {
  const { session } = mounted;
  const key = answerFileKey(run);
  if (!key) {
    session.answerFile = null;
    return null;
  }
  const previous = session.answerFile?.key === key ? session.answerFile : null;
  if (previous && (!previous.retryAt || performance.now() < previous.retryAt)) return previous;
  const entry = session.answerFile = { key };
  fetch(fileUrl(run.id, 'answer.md'), { cache: 'no-store' })
    .then(response => (response.ok ? response.text() : null))
    .catch(() => null)
    .then(text => {
      if (session.answerFile !== entry) return;
      if (text === null) {
        entry.delay = Math.min((previous?.delay || 500) * 2, 30_000);
        entry.retryAt = performance.now() + entry.delay;
        return;
      }
      entry.text = text;
      if (mounted?.session === session) renderChat({ syncScroll: false });
    });
  return entry;
}

function publishedMediaHtml(paths, existingHtml) {
  if (!paths?.length || !mounted) return '';
  const tpl = document.createElement('template');
  tpl.innerHTML = existingHtml;
  const rendered = new Set(
    [...tpl.content.querySelectorAll('[data-chat-image-path]')]
      .map(el => normalizeImagePath(el.getAttribute('data-chat-image-path')))
  );
  const missing = paths.map(normalizeImagePath).filter(path => path && !rendered.has(path));
  if (!missing.length) return '';
  const answer = publishedAnswerFor(mounted.run);
  const meta = answer?.text ? (answer.media ??= parseAnswerMediaMeta(answer.text)) : null;
  const ordered = meta?.order?.length
    ? [...missing].sort((a, b) => {
        const ia = meta.order.indexOf(a);
        const ib = meta.order.indexOf(b);
        return (ia === -1 ? Infinity : ia) - (ib === -1 ? Infinity : ib);
      })
    : missing;
  const cards = ordered.map(path => {
    const label = meta?.captions.get(path) || humanizeImageLabel(path);
    const url = `/api/runs/${encodeURIComponent(mounted.runId)}/chat-image?path=${encodeURIComponent(path)}`;
    return chatImageHtml(url, label, { source: path });
  });
  return cards.length >= 2 ? chatImageGalleryHtml(cards) : cards[0];
}

// An img error carries no response body. Ask only for failed previews and
// keep the generic label if the server has no explanation.
async function chatImageReason(url) {
  try {
    const response = await fetch(url, { cache: 'no-store', mode: 'same-origin' });
    if (response.ok || !response.headers.get('content-type')?.includes('application/json')) {
      await response.body?.cancel();
      return '';
    }
    const { error } = await response.json();
    if (typeof error !== 'string') return '';
    switch (error) {
      case 'image unavailable in this run':
      case 'image unavailable': return "Orc can't find or open this file in this run.";
      case 'image is on another machine': return 'This image is on another computer.';
      case 'transcript image unavailable': return 'This image is missing from the conversation.';
      case 'unsupported image type': return "Orc can't preview this image format.";
      case 'image too large': return 'This image exceeds the 12 MB preview limit.';
      default: return error;
    }
  } catch {
    return '';
  }
}

function showImageFailure(img) {
  const link = img.closest('.chat-image');
  const failure = document.createElement('span');
  failure.className = 'chat-image-error';
  failure.innerHTML = `<span role="status"><span>Image unavailable: ${esc(img.alt)}</span><span class="chat-image-reason"></span></span>
    <button type="button" class="chat-action" aria-label="Retry ${esc(img.alt)}">Retry</button>`;
  const retry = failure.querySelector('button');
  const reason = failure.querySelector('.chat-image-reason');
  // Keep the button outside the link and omit broken images from the lightbox.
  link.hidden = img.hidden = true;
  link.after(failure);
  let attempt = 0;
  async function explain() {
    const current = attempt;
    const text = await chatImageReason(link.href);
    if (current === attempt) reason.textContent = text;
  }
  explain();
  retry.addEventListener('click', () => {
    if (retry.hasAttribute('aria-disabled')) return;
    attempt++;
    reason.textContent = 'Retrying…';
    retry.setAttribute('aria-disabled', 'true');
    img.loading = 'eager';
    img.src = link.href;
  });
  function failed() {
    retry.removeAttribute('aria-disabled');
    reason.textContent = '';
    explain();
  }
  img.addEventListener('error', failed);
  img.addEventListener('load', () => {
    const focused = document.activeElement === retry;
    img.removeEventListener('error', failed);
    link.hidden = img.hidden = false;
    failure.remove();
    if (focused) link.focus({ preventScroll: true });
  }, { once: true });
}

document.addEventListener('error', event => {
  const media = event.target;
  // Only Chat's linked previews retry via href. Plugins own their media cards.
  if (media.matches?.('a.chat-image img')) {
    if (!media.hidden) showImageFailure(media);
    return;
  }
  if (!media.matches?.('.chat-attachment-video video, .chat-attachment-audio audio')) return;
  media.hidden = true;
  if (media.matches('.chat-attachment-audio audio')) {
    const label = media.previousElementSibling;
    if (label) label.hidden = true;
  }
  media.nextElementSibling.hidden = false;
}, true);

function copyButtonHtml(key, label) {
  return `<button type="button" class="chat-copy" data-copy="${esc(key)}" data-focus-key="copy:${esc(key)}" aria-label="${esc(label)}" title="${esc(label)}">${ICONS.copy}</button>`;
}

function attachmentsHtml(item) {
  const paths = item.attachments || [];
  if (!paths.length && !item.imageCount) return '';
  const thumbs = paths.map(path => {
    const url = attachmentUrl(path);
    const name = path.split('/').pop();
    const kind = url ? attachmentKind(name) : '';
    if (kind === 'file') return `<span class="chat-attachment">${fileChipHtml(path, url)}</span>`;
    if (kind === 'video') {
      // The fragment makes the player paint a frame instead of staying blank.
      return `<span class="chat-attachment chat-attachment-video"><video src="${esc(url)}#t=0.1" controls muted playsinline preload="metadata" aria-label="${esc(name)}"></video><span class="chat-attachment-name" hidden>${ICONS.file}<span>${esc(name)}</span></span></span>`;
    }
    if (kind === 'audio') {
      return `<span class="chat-attachment chat-attachment-audio"><span class="chat-attachment-audio-name">${esc(name)}</span><audio src="${esc(url)}" controls preload="metadata" aria-label="${esc(name)}"></audio><span class="chat-attachment-name" hidden>${ICONS.file}<span>${esc(name)}</span></span></span>`;
    }
    return url
      ? `<a class="chat-attachment" href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="${esc(name)}" loading="lazy"></a>`
      : `<span class="chat-attachment chat-attachment-name">${ICONS.file}<span>${esc(name)}</span></span>`;
  });
  if (item.imageCount) thumbs.push(`<span class="chat-attachment chat-attachment-name">${ICONS.file}<span>${item.imageCount === 1 ? 'Pasted image' : `${item.imageCount} pasted images`}</span></span>`);
  return `<div class="chat-attachments">${thumbs.join('')}</div>`;
}

function questionReplyAnswers(text) {
  const match = /^<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>$/.exec((text || '').trim());
  if (!match) return null;
  try {
    const replies = JSON.parse(match[1]);
    return Array.isArray(replies) && replies.length > 0 && replies.every(reply => typeof reply?.answer === 'string')
      ? replies.map(reply => reply.answer).join('\n') : null;
  } catch { return null; }
}

function displayCommand(text) {
  return replaceOutsideCode(questionReplyAnswers(text) ?? text ?? '', /(?<=^|\s)\$(orc(?:[:-][\w:.-]+)?)(?=\s|$)/g, (_, name) => `/${name}`);
}

function pendingMessageHtml(entry, expanded) {
  if (entry.gateAnswers) return gateAnswersHtml(entry, expanded, true);
  const item = splitAttachments(entry.displayText || entry.text);
  const text = displayCommand(item.text);
  return `${text ? `<div class="chat-md">${markdownHtml(text, { breaks: true, user: true })}</div>` : ''}${attachmentsHtml(item)}`;
}

const UNCONFIRMED = 'Delivery unconfirmed. Check Chat before resending or resuming the queue.';

// What holds the run's messages: its pause, or a first turn that waits.
const messageHold = (meta, data) => data.runPause
  || (meta?.startAfter?.waiting === true ? (meta.startAfter.queue === true ? 'queued' : 'start') : null);

// What Send does for this run now. The button's label and tooltip say it,
// and `text` is only for something unusual: a paused run or a held queue.
// While the agent works, Send reads Send now wherever the reply goes in at
// once, and a run whose turn can be waited out (`canQueue`) offers Queue
// reply in the arrow's menu.
function replyCue(run, { mode }, data, agent) {
  if (!['idle', 'working'].includes(mode)) return {};
  if (!takesFollowUp(run)) {
    const hold = messageHold(run?.meta, data);
    if (hold || data.focusPaused || data.replyRoute === 'queue') {
      const text = hold === 'until-idle' ? 'Your reply waits until other runs are idle.'
        : hold === 'queued' ? 'Your reply waits until this build starts.'
        : hold === 'start' ? 'Your reply waits until this run starts.'
        : hold ? 'Your reply waits until you resume the run.'
        : 'Your reply waits for this run’s turn in the queue.';
      return { label: 'Queue reply', text };
    }
  }
  const held = data.queueHeld ? 'Queued replies wait until you resume the queue.' : '';
  if (mode === 'idle') return data.queueHeld && data.queued?.length ? { text: 'This can start a new turn. Queued messages stay held.' } : {};
  switch (data.replyRoute) {
    case 'steer':
      return { label: 'Send now', canQueue: true, text: held, tip: `${agent} reads this at its next step, without stopping.` };
    case 'thread':
      return { label: 'Send now', text: held, tip: 'Codex can take this while working or start a new turn.' };
    case 'interrupt':
      return { label: 'Send now', canQueue: true, text: held, tip: `Stops ${agent}’s current turn and sends this, even if delivery fails.` };
    default:
      // A terminal session may hold this for the turn's end, so Send
      // promises nothing about when.
      return { text: held, tip: 'Your reply may wait for this turn or interrupt it.' };
  }
}

function queuedMessageStatus(row, context) {
  if (row.stranded) return 'Not sent · this run no longer sends queued messages';
  if (context.runPause === 'queued') return 'Queued · waiting for this project’s builds';
  if (context.runPause === 'start') return 'Queued · waiting for this run to start';
  if (context.runPause) return 'Queued · waiting for the run to resume';
  if (context.focusPaused) return 'Queued · waiting for this run’s turn';
  if (context.queueHeld) return context.queueError ? 'Held · check delivery before retrying'
    : 'Held after Stop · send individually or resume queue';
  return row.entry.steer && context.working
    ? `Queued · ${context.agent} may see this while working`
    : 'Queued · waiting for an available turn';
}

function queueActions({ entry, stranded }, context) {
  const id = esc(entry.id);
  const confirming = context.confirming === entry.id;
  const remove = `<button type="button" class="${confirming ? 'chat-action' : 'chat-unqueue'}" data-unqueue="${id}" data-focus-key="unqueue:${id}">Remove from queue</button>`;
  if (confirming) {
    return `<div class="chat-interrupt" role="group" aria-labelledby="chat-consequence">
      <p id="chat-consequence">Sending this ${entry.note ? 'note' : 'reply'} now may <strong>stop ${esc(context.agent)}’s current turn.</strong></p>
      <div><button type="button" class="chat-action" data-keep-queued data-focus-key="send-now:${id}">Keep queued</button>
      ${remove}
      <button type="button" class="chat-action" data-confirm-send="${id}" data-focus-key="confirm:${id}" aria-describedby="chat-consequence">Interrupt &amp; send</button></div></div>`;
  }
  const label = context.runPause ? 'Send this one' : context.working ? 'Interrupt &amp; send…'
    : context.focusPaused ? 'Start &amp; send this one' : context.queueHeld ? 'Send this one' : 'Send now';
  return `<div class="chat-meta">
    <button type="button" class="chat-unqueue" ${context.runPause ? 'disabled' : ''} data-send-now="${id}" data-focus-key="send-now:${id}">${label}</button>
    ${stranded && entry.text && !entry.note ? `<button type="button" class="chat-unqueue" data-unqueue="${id}" data-to-composer="1" data-focus-key="recompose:${id}">Move to the composer</button>` : ''}
    ${remove}</div>`;
}

// A badge that records what happened: it names the event, and hovering it
// says the rest and when.
function recordBadgeHtml(icon, label, { tone = '', detail = '', at } = {}) {
  const date = new Date(at || '');
  const title = [detail, Number.isNaN(date.getTime()) ? '' : FULL_TIME.format(date)].filter(Boolean).join('\n');
  return `<span class="chat-system-badge${tone ? ` is-${tone}` : ''}"${title ? ` title="${esc(title)}"` : ''}>${icon}<span>${esc(label)}</span></span>`;
}

// The note Orc resumes a paused run with (`resumed`, ui/run_chat.py).
function resumedBadgeHtml(item, at) {
  return recordBadgeHtml(ICONS.play, 'Run resumed', { detail: item.resumed.replace(/^\[Orc\] /, ''), at });
}

// A message not yet in the transcript: the badge alone when all it says is
// that the run resumed. A queued one never shows the badge: the run has not
// resumed until Orc sends it.
function pendingBodyHtml(entry, context, lead = '', { queued = false } = {}) {
  if (entry.note) return noteCardHtml(entry);
  const badge = entry.resumed && !queued ? resumedBadgeHtml(entry, entry.queuedAt || entry.at) : '';
  const bubble = badge && !entry.text ? '' : `<div class="chat-bubble" data-part="chat-bubble">${lead}${pendingMessageHtml(entry, context.expanded)}</div>`;
  return badge + bubble;
}

function forwardedBadge(item) {
  const source = item.forwardedFrom;
  if (!source?.runId) return '';
  const target = source.messageId ? `?message=${encodeURIComponent(source.messageId)}` : '';
  return `<a class="chat-forwarded" href="#${encodeURIComponent(source.runId)}/${CHAT_KEY}${target}" title="Open original message in parent conversation">${ICON('<path d="M9 10V5l7 7-7 7v-5H7a4 4 0 0 1-4-4V6"/>')}<span>Forwarded</span></a>`;
}

// The message a Chat link names: `?message=<id>`, or `?feedback=<batch>` from
// a plan's Open in Chat (planNotesChatHash), the turn that handed that batch
// of notes to the session. Until that turn has loaded, the batch itself is
// the target, which no row carries.
function linkedMessage(session = mounted?.session) {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const batch = params.get('feedback');
  if (!batch) return params.get('message');
  return planNotesTurn(batch, session?.items, session?.planPart?.items) || `feedback:${batch}`;
}

function revealLinkedMessage(session, root) {
  const target = linkedMessage(session);
  if (!target) { session.revealedMessage = null; return; }
  if (session.revealedMessage === target) return;
  const row = root.querySelector(`[data-message-id="${CSS.escape(target)}"]`);
  if (!row) {
    // A link into the plan's part of a paired run waits for that part.
    if (session.loaded && !session.more && (!session.planPart || session.planPart.loaded)) {
      session.revealedMessage = target;
      announce('The original message is no longer available in this conversation.');
    }
    return;
  }
  session.revealedMessage = target;
  cancelChatGlide();
  session.follow = false;
  requestAnimationFrame(() => {
    if (!root.isConnected || mounted?.root !== root) return;
    session.follow = false;
    // The row may have repainted since (its notes badge loading, say).
    const shown = row.isConnected ? row : root.querySelector(`[data-message-id="${CSS.escape(target)}"]`);
    if (!shown) return;
    shown.scrollIntoView({ block: 'center', behavior: 'instant' });
    shown.tabIndex = -1;
    shown.focus({ preventScroll: true });
    syncLastTop(mounted.scroller);
    syncChatJump();
  });
}

// A context child launches with only its brief's path, so the bubble shows
// the brief itself: the request the user typed, then a toggle opening the
// copied parent context. Its "Context child: <parent title>" heading would
// hide the request. The <artifact> lines that wrap each copied file are for
// the agent; the heading above names it. A run started from a finished plan
// links to the plan page, which a run badge would not: that opens the plan
// run's Chat.
const promptPlan = body => {
  const source = knownRun(/^Run: `([^`\n]+)`$/m.exec(body)?.[1] || '');
  return source && isPlanningComplete(source.meta) ? source : null;
};
function promptFileHtml(item, expanded) {
  const key = `prompt:${item.id}`;
  const open = expanded.has(key);
  const [first, ...rest] = item.promptFile.body.trim().split('\n');
  const parent = /^#\s+(?:Context child|Follow-up):\s+(.+)$/.exec(first)?.[1];
  const split = rest.findIndex(line => /^##\s/.test(line));
  const request = parent && split > 0 ? rest.slice(0, split).join('\n').trim() : '';
  const title = request ? `Context from ${parent}` : first.replace(/^(?:#{1,6}|[-*+]|\d+[.)])\s+/, '');
  const more = (request ? rest.slice(split) : rest).join('\n').replace(/^<\/?artifact\b[^\n]*>$/gm, '').trim();
  const toggle = (name, html) => `<button type="button" class="${name} chat-toggle" data-toggle="${esc(key)}" data-focus-key="toggle:${esc(key)}" aria-expanded="${open}">${html}</button>`;
  const plan = request ? promptPlan(item.promptFile.body) : null;
  const planLink = plan
    ? `<a class="chat-prompt-plan" href="#${encodeURIComponent(plan.id)}/${PLANNING_PAGE}" aria-label="Open the plan: ${esc(plan.meta?.title || plan.id)}">Open the plan</a>` : '';
  return (request ? `<div class="chat-md">${markdownHtml(request, { breaks: true, user: true })}</div>` : '')
    + planLink
    + toggle(`chat-prompt-file${request ? ' is-context' : ''}`, `<span class="chat-prompt-file-title">${esc(title)}</span>${ICONS.chevron}`)
    + (open ? `${more ? `<div class="chat-md chat-prompt-file-body">${markdownHtml(more, { breaks: true })}</div>` : ''}${toggle('chat-prompt-file-less', 'Show less')}` : '');
}


// The gate page each serialized answers block came from (GATE_PAGES in
// ui/serve.py), so the bubble can point back at the tab that already shows them.
const GATE_ANSWER_TABS = {
  Plan: 'plan.html', Planning: 'planning/planning.html', Review: 'review.html',
  Audit: 'audit.html', Build: 'build-review.html', QA: 'qa-review.html',
};

// Answers sent from a gate page arrive as one long numbered block. Show a
// one-line summary that opens to each question and its answer.
function gateAnswersHtml(item, expanded, pending = false) {
  const { label, runId, answers, notes } = item.gateAnswers;
  const key = `answers:${item.chatSubmission || item.id}`;
  const open = expanded.has(key);
  const tab = GATE_ANSWER_TABS[label];
  const count = answers.length === 1 ? '1 answer' : `${answers.length} answers`;
  const summary = [answers.length ? count : '', notes ? 'notes' : ''].filter(Boolean).join(' + ');
  const toggle = `<button type="button" class="chat-gate-answers-toggle chat-toggle" data-toggle="${esc(key)}" data-focus-key="toggle:${esc(key)}" aria-expanded="${open}"><span class="chat-gate-answers-title">${esc(label)} answers</span><span class="chat-gate-answers-count">${esc(summary)}</span>${ICONS.chevron}</button>`;
  const link = pending ? '' : label === 'Clarification'
    ? `<button type="button" class="chat-gate-answers-link" data-view-questions="${esc(item.id)}" data-question-run="${esc(runId)}" data-focus-key="questions:${esc(item.id)}">View questions</button>`
    : tab ? `<a class="chat-gate-answers-link" href="#${encodeURIComponent(runId)}/${tab}">Open ${esc(label)}</a>` : '';
  const body = open ? `<ol class="chat-gate-answers-list">${answers.map(entry => `<li><div class="chat-gate-answers-question">${esc(entry.question)}</div><div class="chat-md">${markdownHtml(entry.answer, { breaks: true, user: true })}</div></li>`).join('')}</ol>${notes ? `<div class="chat-gate-answers-notes"><div class="chat-gate-answers-question">Notes</div><div class="chat-md">${markdownHtml(notes, { breaks: true, user: true })}</div></div>` : ''}` : '';
  return `<div class="chat-gate-answers"><div class="chat-gate-answers-head">${toggle}${link}</div>${body}</div>`;
}


// The notes the server holds for a run whose handoff turns Chat shows: read
// once per mount, and again each time one opens, since Orc's answers land
// after the turn. Chat paints again when a read finishes.
function feedbackNotes(runId, { force = false } = {}) {
  const session = mounted?.session;
  if (!session) return null;
  session.feedbackNotes ||= new Map();
  const entry = session.feedbackNotes.get(runId) || {};
  if (entry.loading || (!force && session.feedbackNotes.has(runId))) return entry;
  session.feedbackNotes.set(runId, entry);
  entry.loading = (async () => {
    try {
      const response = await fetch(`/runs/${encodeURIComponent(runId)}/artifact-feedback`, { cache: 'no-store' });
      if (response.ok) entry.state = await response.json();
    } catch { /* Chat keeps what it had, or the instruction itself. */ }
    entry.loading = null;
    if (mounted?.session === session) renderChat();
  })();
  return entry;
}

const notesHandoffLabel = batch => (batch?.items.length ? `Orc sent your ${planNotesCount(batch.items.length)}` : 'Orc sent your notes');

function walkthroughRowHtml({ id, item }, { expanded, runId }) {
  const open = expanded.has(id);
  const count = (n, noun) => n ? `${n} ${noun}${n === 1 ? '' : 's'}` : '';
  const summary = [count(item.questions, 'question'), count(item.feedback, 'note'), item.pending && 'Answering…'].filter(Boolean).join(' · ');
  let body = '';
  if (open) {
    const { session } = mounted;
    if (!session.walkthroughLog) {
      const log = session.walkthroughLog = {};
      log.ready = fetch(`/api/runs/${encodeURIComponent(runId)}/walkthrough-chat`, { cache: 'no-store' })
        .then(response => response.json()).then(data => { log.rows = data.exchanges || []; })
        .catch(() => { log.rows = []; })
        .finally(() => { if (mounted?.session === session && session.walkthroughLog === log) renderChat(); });
    }
    const rows = session.walkthroughLog.rows;
    const key = rows?.find(row => row.requestId === item.id)?.step.key;
    body = !rows ? '<p class="is-waiting">Loading discussion…</p>' : !key ? 'Could not load this discussion. Close and reopen to retry.'
      : walkthroughTranscript(rows.filter(row => row.step.key === key), chatImageHtml);
  }
  return `<div class="chat-row chat-row-user chat-row-walkthrough">
    <button type="button" class="chat-system-badge chat-notes-badge chat-walkthrough-badge chat-toggle" data-toggle="${esc(id)}" data-focus-key="toggle:${esc(id)}" aria-expanded="${open}">
      ${ICONS.question}<span class="chat-notes-label">Walkthrough · Step ${esc(String(item.number))}</span>
      <span class="chat-notes-preview">${esc(item.title)}</span><span>${esc(summary)}</span>${ICONS.chevron}
    </button>
    ${open ? `<div class="chat-walkthrough-log"><strong>${esc(item.title)}</strong>${body}</div>` : ''}
  </div>`;
}

// The Turns list names a notes handoff as its badge does, once the notes are read.
function turnOrcLabel(item, orc) {
  if (!orc.notes) return '';
  const entry = feedbackNotes(orc.notes.runId);
  return notesHandoffLabel(entry?.state ? feedbackBatchModel(entry.state, orc.notes.batchId) : null);
}

// Orc handing a batch of notes to the session, as a badge in Orc's own colour.
// A click opens the notes and Orc's answers; when the batch cannot be read
// (an older run, or gone) it opens to the instruction Orc sent instead.
function notesHandoffHtml(item, runId, batchId, context) {
  const key = `notes:${item.id}`;
  const open = context.expanded.has(key);
  const entry = feedbackNotes(runId);
  const batch = entry?.state ? feedbackBatchModel(entry.state, batchId) : null;
  const label = notesHandoffLabel(batch);
  const preview = feedbackBatchPreview(batch);
  const previewHtml = preview
    ? `<span class="chat-notes-sep" aria-hidden="true">·</span><span class="chat-notes-preview">${esc(preview)}</span>`
    : '';
  const body = !open ? ''
    : batch ? `${batch.overallNote ? `<p class="chat-notes-overall">${esc(batch.overallNote)}</p>` : ''}${sentNotesHtml(runId, batch.items, { pages: true })}`
    : entry?.loading ? '<p class="chat-notes-loading is-waiting">Loading your notes…</p>'
    : `<div class="chat-md">${markdownHtml(item.text.trim(), { breaks: true })}</div>`;
  return `<div class="chat-row chat-row-user chat-row-notes" data-part="transcript-message" data-message-id="${esc(item.id)}" data-notes-run="${esc(runId)}" data-notes-batch="${esc(batchId)}">
    <button type="button" class="chat-system-badge chat-notes-badge chat-toggle" data-toggle="${esc(key)}" data-focus-key="toggle:${esc(key)}" aria-expanded="${open}" title="Sent by Orc · ${open ? 'hide' : 'show'} your notes">${ICONS.notes}<span class="chat-notes-label">${esc(label)}</span>${previewHtml}${ICONS.chevron}</button>
    ${open ? `<div class="chat-bubble chat-notes" data-part="chat-bubble">${body}</div>` : ''}
    <div class="chat-meta">${timeHtml(item.at)}${copyButtonHtml(item.id, 'Copy Orc’s instruction')}</div>
  </div>`;
}

// A flashcard run's first message lays the meeting out as Calendar does.
function flashcardPromptHtml(prompt) {
  const rows = prompt.rows.map(([label, value]) => `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('');
  const quote = (text, label) => text
    ? `<blockquote class="chat-flashcard-invite"><span class="chat-flashcard-invite-label">${label}</span> ${esc(text)}</blockquote>` : '';
  return `<div class="chat-md"><p>${esc(FLASHCARD_ASK)}</p><dl class="chat-flashcard-meeting">${rows}</dl>${quote(prompt.note, 'From you:')}${quote(prompt.invite, 'From the invite:')}</div>`;
}

// A note from another run in this run's group, or the answer to one this run
// asked (`orc-note`, ui/run_notes.py): who it is from, then what it says.
// A note waiting in the queue or being sent (`note` on the entry,
// run_chat.queued_view) shows this same card, so nothing changes shape when
// the agent reads it.
function noteCardHtml(item) {
  const note = item.note;
  const label = note.label || note.from || 'another run';
  // Linked notes arrive with the address itself as the sender label.
  const address = label === note.from && label.startsWith('@') && runRefHtml(label);
  const from = address || esc(label);
  const head = note.kind === 'answer' ? `${from} answered your note`
    : note.kind === 'ask' ? `${from} asks` : `Note from ${from}`;
  const link = note.from && !address ? `<a href="#${encodeURIComponent(note.from)}" data-run-link="named">${head}</a>` : head;
  return `<div class="chat-note">
      <div class="chat-note-head">${ICONS.info}<span>${link}</span></div>
      ${note.question ? `<p class="chat-note-question">${esc(note.question)}</p>` : ''}
      <div class="chat-md">${markdownHtml(item.text || '', { breaks: true, user: true })}</div>
    </div>`;
}

function noteRowHtml(item) {
  return `<div class="chat-row chat-row-note" data-part="transcript-message" data-message-id="${esc(item.id)}" data-note-kind="${esc(item.note.kind)}">
    ${noteCardHtml(item)}
    <div class="chat-meta">${timeHtml(item.at)}</div>
  </div>`;
}

function userRowHtml(row, context) {
  const item = row.item;
  if (item.note) return noteRowHtml(item);
  // Merge instructions Orc sends for the user show as a badge naming the
  // step. Match them exactly so ordinary user messages stay intact.
  const badge = mergeBadgeLabel((item.text || '').trim());
  if (badge && !item.attachments?.length && !item.imageCount) {
    return `<div class="chat-row chat-row-merge"><button type="button" class="chat-system-badge chat-merge-prompt" aria-haspopup="dialog" aria-controls="queue-dialog" title="Open merge queue">${ICONS.gitMerge}<span>${badge}</span></button></div>`;
  }
  const text = displayCommand((item.text || '').trim());
  const handoff = !item.promptFile?.body && !item.attachments?.length ? FEEDBACK_HANDOFF.exec(text) : null;
  if (handoff) return notesHandoffHtml(item, handoff[1], handoff[2], context);
  // The agent's own `!` shell mode; `!!` and a lone `!` stay prose.
  const shell = !item.promptFile?.body && !item.gateAnswers ? /^!(?!!)\s*(\S[\s\S]*)$/.exec(text)?.[1] : null;
  const label = item.source
    ? `<span class="chat-bubble-label">Sent by ${esc(item.source === 'plugin' ? 'a plugin' : item.source)}</span>`
    : /^About question \d+(?: \([^)]*\))?: /.test(text) ? '<span class="chat-bubble-label">Asked from Answer mode</span>'
    : /^About the plan: /.test(text) ? '<span class="chat-bubble-label">Asked from the PR comments plan</span>'
    : REVIEW_ASK.test(text) ? '<span class="chat-bubble-label">Asked from Your review</span>'
    : item.steer ? `<span class="chat-bubble-label">Sent while ${esc(context.agent)} worked</span>`
    : shell ? '<span class="chat-bubble-label">Shell command</span>' : '';
  const commandName = (item.command || '').replace(/^\$/, '/');
  const command = commandName && !ORC_ENTRY.test(commandName)
    ? `<span class="chat-command" data-skill-ref="${esc(commandName.slice(1))}" tabindex="0">${esc(commandName)}</span>` : '';
  if (command) mounted?.skillInvocation?.preload();
  let setup = '';
  if (item.projectSetup?.length) {
    const key = `setup:${item.id}`;
    const open = context.expanded.has(key);
    setup = `<button type="button" class="chat-system-badge chat-notes-badge chat-toggle" data-toggle="${esc(key)}" data-focus-key="toggle:${esc(key)}" aria-expanded="${open}" title="Show the choices Orc sent with this message">${ICONS.todo}Project setup${ICONS.chevron}</button>
      ${open ? `<div class="chat-walkthrough-log"><strong>Orc included these unfinished choices from New project.</strong>
        <ul class="chat-gate-answers-list">${item.projectSetup.map(line => `<li>${esc(line)}</li>`).join('')}</ul></div>` : ''}`;
  }
  const attachments = attachmentsHtml(item);
  const forwarded = forwardedBadge(item);
  const meetingPrompt = !item.promptFile?.body && !item.attachments?.length && isFlashcardRun(mounted?.run)
    ? parseFlashcardPrompt(text) : null;
  const body = meetingPrompt ? flashcardPromptHtml(meetingPrompt)
    : item.promptFile?.body ? promptFileHtml(item, context.expanded)
    : item.gateAnswers ? gateAnswersHtml(item, context.expanded)
    : shell ? `<pre class="chat-shell"><span class="chat-shell-prompt" aria-hidden="true">!</span><code>${esc(shell)}</code></pre>`
    : text ? `<div class="chat-md">${markdownHtml(text, { breaks: true, user: true })}</div>` : '';
  return `<div class="chat-row chat-row-user" data-part="transcript-message" data-message-id="${esc(item.id)}">
    ${setup}
    ${label || command ? `<div class="chat-bubble-head">${command}${label}</div>` : ''}
    ${text || attachments ? `<div class="chat-bubble${shell ? ' is-shell' : ''}" data-part="chat-bubble">${forwarded}${body}${attachments}</div>` : ''}
    <div class="chat-meta">${timeHtml(item.at)}${text && !item.pending ? copyButtonHtml(item.id, 'Copy message') : ''}</div>
  </div>`;
}

function questionOptionHtml(label, answer) {
  const picked = answer === label;
  return `<li class="chat-question-option${picked ? ' is-picked' : answer != null ? ' is-passed' : ''}"${picked ? ' aria-current="true"' : ''}>${picked
    ? `<span class="chat-question-mark" aria-hidden="true">${ICONS.check}</span>` : '<span class="chat-question-mark" aria-hidden="true"></span>'}<span>${esc(label)}</span></li>`;
}

// Codex asks async questions through an ordinary reply that also carries
// the choices, so the pick can be marked on the question itself.
function questionCardHtml(questions) {
  const answered = questions.every(q => typeof q.answer === 'string');
  return `<div class="chat-question${answered ? ' is-answered' : ''}">
    <div class="chat-question-head">${ICONS.question}<span>${questions.length === 1 ? 'Question' : `${questions.length} questions`}</span>${answered ? '<span class="chat-question-state">Answered</span>' : ''}</div>
    ${questions.map(q => {
      const answer = typeof q.answer === 'string' ? q.answer : null;
      const typed = answer !== null && !(q.options || []).includes(answer);
      return `<div class="chat-question-item">
        <div class="chat-md chat-question-title">${markdownHtml(q.title || '')}</div>
        ${(q.options || []).length ? `<ul class="chat-question-options">${q.options.map(option => questionOptionHtml(option, answer)).join('')}</ul>` : ''}
        ${typed ? `<div class="chat-question-typed"><span class="chat-question-mark" aria-hidden="true">${ICONS.check}</span><div><span class="chat-question-typed-label">Your answer</span><div class="chat-md">${markdownHtml(answer, { breaks: true, user: true })}</div></div></div>` : ''}
      </div>`;
    }).join('')}
  </div>`;
}

function assistantRowHtml(row, context) {
  const item = row.item;
  const questions = Array.isArray(item.questions) && item.questions.length ? item.questions : null;
  let bodyHtml = '';
  if (!questions) {
    bodyHtml = markdownHtml(item.text || '', { followups: true });
    if (row.publishedMedia?.length) bodyHtml += publishedMediaHtml(row.publishedMedia, bodyHtml);
    const ticked = tickedOffer(row, context);
    if (ticked) bodyHtml = offerTicksHtml(bodyHtml, ticked, context.offers.state);
  }
  // The time follows the content so a phone, which has no gutter, can set
  // the final reply's time below its text.
  return `<div class="chat-row chat-row-assistant${questions ? ' chat-row-question' : ''}${row.terminal ? ' is-terminal' : ''}" data-part="transcript-message">
    ${questions ? questionCardHtml(questions) : `<div class="chat-md">${bodyHtml}</div>`}
    ${replyVersionHtml(row, context)}
    ${row.timeOnFold ? '' : gutterTimeHtml(item.at)}
  </div>`;
}

// Work a coordinator handed to another model, as a badge in its job's colour
// from the Orchestrate route board: "Reviewing with Astra 6 · Max". The
// badge moves on to "Reviewed" once a later status check sees the task done.
const HANDOFF_ENDED = { failed: 'failed', cancelled: 'cancelled', interrupted: 'stopped' };

// "Astra 6" and "Sonnet 5.5", as the route board names them.
function handoffModelName(model) {
  const label = modelLabel(model).replace(/^Claude /, '');
  const gpt = label.match(/^GPT (\S+) (\w+)$/);
  return gpt ? `${gpt[2]} ${gpt[1]}` : label;
}

export function handoffBadge(item) {
  const handoff = item.handoff || {};
  const role = jobRole(handoff.role);
  const job = JOBS.find(entry => entry.id === role);
  const [doing, done] = JOB_VERBS[role];
  const model = handoffModelName(handoff.model);
  const tool = role === 'images' ? PICTURE_TOOLS[handoff.agent] : '';
  const who = tool || [model, EFFORT_NAMES[handoff.effort]].filter(Boolean).join(' · ');
  const finished = handoff.state === 'completed';
  const ended = HANDOFF_ENDED[handoff.state] || (item.status === 'error' ? 'failed' : '');
  const took = finished ? Date.parse(handoff.finishedAt) - Date.parse(handoff.startedAt) : NaN;
  const status = finished ? ['done', formatDuration(took)].filter(Boolean).join(' · ') : ended;
  return { tone: job.tone, verb: finished ? done : doing, who, status, runId: handoff.runId || '', title: handoff.title || item.title || '' };
}

function handoffBadgeHtml(item) {
  const badge = handoffBadge(item);
  const tone = badge.tone === 'muted' ? 'var(--muted)' : `var(--${badge.tone})`;
  const body = `<span class="chat-handoff-dot" aria-hidden="true"></span><span>${esc(badge.verb)}${badge.who
    ? ` with <strong>${esc(badge.who)}</strong>` : ''}</span>${badge.status ? `<span class="chat-handoff-status">${esc(badge.status)}</span>` : ''}`;
  const attributes = `class="chat-handoff" style="--job: ${tone}"${badge.title ? ` title="${esc(badge.title)}"` : ''}`;
  return badge.runId
    ? `<a ${attributes} href="#${esc(encodeURIComponent(badge.runId))}" data-track="Chat handoff">${body}</a>`
    : `<span ${attributes}>${body}</span>`;
}

const ICON_FOR = item => item.kind === 'thinking' ? 'thinking' : (ICONS[item.category] ? item.category : 'other');
const STATUS_TEXT = { error: 'failed', declined: 'declined', interrupted: 'stopped' };

// Most failed steps are followed by one that works, so a failure reads as a
// plain note; red is for what needs the person.
// An advisor step says which model read and for how long, or that no
// answer came and why.
function advisorStatus(item) {
  const facts = item.advisor || {};
  if (item.status === 'running') return '';
  if (item.status === 'done') {
    return [modelLabel(facts.model).replace(/^Claude /, ''), formatDuration(facts.durationMs)].filter(Boolean).join(', ');
  }
  return ['no answer', facts.errorText].filter(Boolean).join(': ');
}

function statusText(item) {
  if (item.category === 'advisor') return advisorStatus(item);
  if (item.status !== 'error' || !failedExit(item)) return STATUS_TEXT[item.status] || '';
  if (item.category === 'search' && item.exitCode === 1 && !item.output) return 'no matches';
  return `exited ${item.exitCode}`;
}

function diffHtml(diff) {
  return diff.split('\n').map(line => {
    const tone = line.startsWith('@@') ? 'hunk' : line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : '';
    return `<span${tone ? ` class="chat-diff-${tone}"` : ''}>${esc(line)}</span>`;
  }).join('\n');
}

function detailHtml(item) {
  const parts = [];
  if (item.kind === 'thinking') {
    parts.push(`<div class="chat-thinking-text">${esc(item.text || '')}</div>`);
  } else if (item.category === 'plan' && item.detail) {
    parts.push(`<div class="chat-md">${markdownHtml(item.detail, { runnable: false })}</div>`);
  } else if (item.category === 'todo' && item.todos) {
    parts.push(`<ul class="chat-todos">${item.todos.map(todo => `<li class="is-${esc(todo.status)}"><span class="sr-only">${todo.status === 'completed' ? 'Done: ' : todo.status === 'in_progress' ? 'In progress: ' : 'To do: '}</span>${esc(todo.text)}</li>`).join('')}</ul>`);
  } else {
    if (item.description) parts.push(`<p class="chat-detail-note">${esc(item.description)}</p>`);
    if (item.detail && item.detail !== item.title) {
      parts.push(`<pre class="chat-pre">${item.category === 'command' ? '<span class="chat-prompt-sign" aria-hidden="true">$ </span>' : ''}${esc(item.detail)}</pre>`);
    }
    if (item.diff) parts.push(`<pre class="chat-pre chat-diff">${diffHtml(item.diff)}</pre>`);
    if (item.output) parts.push(`<pre class="chat-pre chat-output">${esc(item.output)}</pre>`);
    if (failedExit(item)) parts.push(`<p class="chat-detail-note">Exit code ${item.exitCode}</p>`);
  }
  return `<div class="chat-work-detail">${parts.join('')}${toolImagesHtml([item])}</div>`;
}

// The live slot's verb carries the travelling sheen, which chat.css draws
// from data-text so the word is in the page once. Only the slot's does: an
// unfinished step in the log stays a plain line, so one chip shows at a time.
function workVerbHtml(verb, live) {
  const text = esc(verb);
  return `<span class="chat-work-verb${live ? ' chat-live' : ''}">${text}${live
    ? `<span class="chat-sheen" aria-hidden="true" data-text="${text}"></span>` : ''}</span>`;
}

const workIconHtml = icon => `<span class="chat-work-icon" aria-hidden="true">${ICONS[icon]}</span>`;

function workToggleHtml(key, open, body, tone = '') {
  return `<button type="button" class="chat-work-line chat-toggle${tone}" data-toggle="${esc(key)}" data-focus-key="toggle:${esc(key)}" aria-expanded="${open}">${body}${ICONS.chevron}</button>`;
}

// more: the other unfinished steps the live slot stands for.
function workLineParts(item, { live = false, more = [], rowId, expanded, thinkingLabel = '' }) {
  const base = workLabel(item, live && item.kind === 'thinking');
  const verb = live && item.kind === 'thinking' && thinkingLabel ? thinkingLabel : base.verb;
  const { subject, mono } = base;
  const status = statusText(item) || (item.category === 'read' && item.detail) || '';
  const others = more.map(other => {
    const label = workLabel(other);
    return `${label.verb} ${label.subject}`.trim();
  });
  // Outside the label, so a long command truncates before the state does.
  const suffix = `${status ? `<span class="chat-work-status">${esc(status)}</span>` : ''}${more.length
    ? `<span class="chat-work-status" title="${esc(others.join('\n'))}">+${more.length} more</span>` : ''}`;
  const label = `<span class="chat-work-label">${workVerbHtml(verb, live)}${subject ? ` <span class="chat-work-subject${mono ? ' chat-mono' : ''}">${esc(subject)}</span>` : ''}</span>${suffix}`;
  const tone = item.status === 'declined' || item.status === 'interrupted' ? ' is-muted' : '';
  const body = `${workIconHtml(ICON_FOR(item))}${label}`;
  const detail = hasDetail(item);
  const key = stepToggleKey(rowId, item.id);
  const open = detail && expanded.has(key);
  const line = detail ? workToggleHtml(key, open, body, tone) : `<div class="chat-work-line${tone}">${body}</div>`;
  const parts = [{ key: `line:${key}`, html: line }];
  if (open) parts.push({ key: `detail:${key}`, html: detailHtml(item) });
  return parts;
}

const workLineHtml = (item, options) => workLineParts(item, options).map(part => part.html).join('');

function workLogParts(row, expanded) {
  const { toggleKey, hiddenCount, open, shown } = workLogState(row, expanded);
  const parts = [];
  if (hiddenCount > 0) {
    parts.push({
      key: toggleKey,
      html: workToggleHtml(toggleKey, open, `${workIconHtml('more')}<span class="chat-work-label">${hiddenCount} earlier step${hiddenCount === 1 ? '' : 's'}</span>`),
    });
  }
  for (const item of shown) parts.push(...workLineParts(item, { rowId: row.id, expanded }));
  return parts;
}

function workLogHtml(row, expanded) {
  return `<div class="chat-row chat-row-work">${workLogParts(row, expanded).map(part => part.html).join('')}</div>`;
}

// The offer whose numbers this reply's list takes ticks for, while it stands.
const tickedOffer = (row, { offers }) => (offers?.rowId === row.id ? offers.list.find(offer => offer.ticks) : null);

const rowSpecCache = new WeakMap();

function rowSpecKey(row, context) {
  const day = todayKey();
  if (row.kind === 'fold' || row.kind === 'divider') return day;
  if (row.kind === 'assistant') {
    const text = row.item?.text || '';
    if (/media\/[\w.-]+\.html/i.test(text)) return null;
    let mediaKey = '';
    if (row.publishedMedia?.length) {
      const key = answerFileKey(mounted.run);
      const cached = mounted.session.answerFile;
      mediaKey = `${row.publishedMedia.join(',')}|${key}|${cached?.key === key && cached.text ? 1 : 0}`;
    }
    const ticked = tickedOffer(row, context);
    return `${mounted?.runId || ''}|${day}|${row.terminal ? 1 : 0}|${row.timeOnFold ? 1 : 0}|${runRefsKey(text)}|${mediaKey}|${JSON.stringify(replyVersion(row, context))}|${ticked ? offerTicksKey(ticked, context.offers.state) : ''}`;
  }
  if (row.kind === 'user') {
    const item = row.item;
    if (!item || item.note || item.promptFile?.body || item.gateAnswers || item.command || item.projectSetup) return null;
    const text = (item.text || '').trim();
    if (FEEDBACK_HANDOFF.test(text)) return null;
    return `${mounted?.runId || ''}|${day}|${skillsVersion}|${runRefsKey(item.text || '')}|${isFlashcardRun(mounted?.run) ? 1 : 0}|${context.agent}`;
  }
  if (row.kind === 'work' && !row.log && !row.pinned) {
    const items = row.items || [];
    if (items.some(item => item.status === 'running')) return null;
    const open = items.length > 1 && context.expanded.has(row.id);
    const stepMask = items.length === 1 || open
      ? items.map(item => (context.expanded.has(stepToggleKey(row.id, item.id)) ? '1' : '0')).join('')
      : '';
    return `${mounted?.runId || ''}|${open ? 1 : 0}|${stepMask}`;
  }
  if (row.kind === 'files') {
    return `${row.fromDiff ? 1 : 0}|${row.hasDiff ? 1 : 0}|${row.clips?.length || 0}|${row.more ?? ''}|${row.count}`;
  }
  if (row.kind === 'notice') {
    const detailOpen = row.item?.detail && context.expanded.has(`notice:${row.id}`) ? 1 : 0;
    return `${day}|${row.quota ? (context.canSwitch ? 1 : 0) : 0}|${detailOpen}`;
  }
  return null;
}

function rowSpec(row, context) {
  if (row.kind === 'result') return { id: row.id, node: mounted.resultRow };
  if (row.kind === 'opened-runs') return { id: row.id, node: mounted.opened.element };
  if (row.kind === 'offers') {
    return { id: row.id, className: 'chat-row chat-row-offers',
      parts: offerParts(context.offers.list, context.offers.state, { pill: offerPillHtml() }) };
  }
  if (row.kind === 'work' && (row.log || row.pinned)) {
    return {
      id: row.id,
      className: 'chat-row chat-row-work',
      parts: row.log
        ? workLogParts(row, context.expanded)
        : row.items.flatMap(item => workLineParts(item, { rowId: row.id, expanded: context.expanded })),
    };
  }
  if (row.kind === 'live' && !row.quiet && row.item) {
    return {
      id: row.id,
      className: 'chat-row chat-row-work chat-row-thinking',
      parts: workLineParts(row.item, { live: true, more: row.more, rowId: row.groupId, expanded: context.expanded, thinkingLabel: row.label }),
    };
  }
  const key = rowSpecKey(row, context);
  if (key !== null) {
    const cached = rowSpecCache.get(row);
    if (cached && cached.key === key) {
      if (row.kind === 'files' && row.clips?.length) mounted?.cardClips.set(row.id, row.clips);
      return cached.spec;
    }
    const spec = { id: row.id, html: rowHtml(row, context) };
    rowSpecCache.set(row, { key, spec });
    return spec;
  }
  return { id: row.id, html: rowHtml(row, context) };
}

function workRowHtml(row, expanded) {
  if (row.log) return workLogHtml(row, expanded);
  const items = row.items;
  if (items.length === 1) {
    return `<div class="chat-row chat-row-work">${workLineHtml(items[0], { rowId: row.id, expanded })}</div>`;
  }
  const open = expanded.has(row.id);
  const icon = workIconHtml(ICON_FOR(items.find(item => item.kind === 'tool') || items.at(-1)));
  return `<div class="chat-row chat-row-work">
    ${workToggleHtml(row.id, open, `${icon}<span class="chat-work-label">${esc(summarizeWork(items))}</span>`)}
    ${open ? `<div class="chat-work-group">${items.map(item => workLineHtml(item, { rowId: row.id, expanded })).join('')}</div>` : ''}
  </div>`;
}

function syncAudioShortcuts(root, list, run) {
  if (!mounted.cardClips.size) return;
  let assets;
  const linked = new Set();
  for (const link of list.querySelectorAll('.chat-row-assistant [data-chat-asset]')) {
    const path = link.dataset.chatAsset;
    if (mediaKind(path) !== 'audio' || link.closest('.chat-row [hidden], details:not([open])')) continue;
    const asset = resolveRunAsset(run, path, assets ??= runAssets(run));
    if (asset && !asset.sourceRun && !asset.external && !asset.linked) linked.add(asset.path);
  }
  for (const button of root.querySelectorAll('[data-clips-row]')) {
    const clips = mounted.cardClips.get(button.dataset.clipsRow);
    const duplicate = clips?.length === 1 && linked.has(clips[0]);
    const host = button.closest('.chat-files-run') ? button.closest('.chat-ship-media, .chat-row-files') : button;
    if (host.hidden !== duplicate) host.hidden = duplicate;
  }
}

function clipsHtml(row) {
  const clips = row.clips;
  if (!clips?.length) return '';
  mounted.cardClips.set(row.id, clips);
  const label = clips.length === 1 ? 'Play clip' : `Play ${clips.length} clips`;
  return `<button type="button" class="chat-files-play" data-chat-action="clips" data-clips-row="${esc(row.id)}" data-focus-key="clips" aria-controls="run-panel-assets" title="${esc(clips.join('\n'))}">${ICONS.play}<span>${label}</span></button>`;
}

const statHtml = (row, showZero = false) => {
  const parts = [];
  if (showZero || row.additions) parts.push(`<span class="chat-plus">+${row.additions}</span>`);
  if (showZero || row.deletions) parts.push(`<span class="chat-minus">−${row.deletions}</span>`);
  return parts.length ? `<span class="chat-stat">${parts.join(' ')}</span>` : '';
};

const filesStripHtml = (clips, details) => `<div class="chat-files chat-files-run"><div class="chat-files-bar">${clips}${details}</div></div>`;

// At Ship the run's diff leaves the conversation for the line beside the
// delivery button: its clips, and the link to its files while the side panel,
// where the Pull request tab's own count is that link, is shut.
function shipFilesHtml(row, { panelOpen }) {
  const clips = clipsHtml(row);
  return {
    media: clips ? filesStripHtml(clips, '') : '',
    diff: panelOpen ? '' : `<button type="button" class="chat-ship-files" data-chat-action="run-diff" data-focus-key="diff" aria-controls="run-diff">
      <span class="sr-only">Open diff: </span><span class="chat-ship-files-count">${row.count} file${row.count === 1 ? '' : 's'}</span> ${statHtml(row)}
    </button>`,
  };
}

function changedFileHtml(file, { sharedFolder }) {
  const path = esc(file.path);
  const label = `Open branch diff for ${path}, ${file.additions} added, ${file.deletions} removed this turn`;
  const { dir, base } = filePathParts(file.path);
  const prefix = dir && !sharedFolder ? `<span class="chat-files-dir"><bdi dir="ltr">${esc(dir)}</bdi></span>` : '';
  const name = `<span class="chat-files-name"><bdi dir="ltr">${esc(base)}</bdi></span>`;
  return `<li><button type="button" class="chat-files-row" data-chat-diff-file="${path}" data-chat-file="${esc(file.fullPath || file.path)}"
    title="${path}" aria-label="${label}" aria-controls="run-diff"><span class="chat-mono chat-files-path">${prefix}${name}</span>${statHtml(file, true)}</button></li>`;
}

function filesRowHtml(row) {
  const clips = clipsHtml(row);
  // The run's whole diff has no card of its own: the header's side-panel
  // button already counts its files and opens it. Only its clips stay.
  if (row.fromDiff && row.hasDiff) {
    return clips ? `<div class="chat-row chat-row-files">${filesStripHtml(clips, '')}</div>` : '';
  }
  if (!row.count) return clips ? `<div class="chat-row chat-row-files">${filesStripHtml(clips, '')}</div>` : '';
  const folder = esc(row.sharedFolder);
  return `<div class="chat-row chat-row-files"><div class="chat-files">
    <div class="chat-files-head">
      ${clips}<span class="chat-files-title">Edits recorded this turn</span>
      <span class="chat-files-total">${row.count} file${row.count === 1 ? '' : 's'} ${statHtml(row, true)}</span>
    </div>
    ${folder ? `<div class="chat-mono chat-files-folder" title="${folder}"><bdi dir="ltr">${folder}</bdi></div>` : ''}
    <ul class="chat-files-list">${row.files.map(file => changedFileHtml(file, row)).join('')}</ul>
    ${row.collapsible ? `<button type="button" class="chat-files-more" data-toggle="${esc(row.moreId)}" data-focus-key="toggle:${esc(row.moreId)}" aria-expanded="${!row.more}">${row.more ? `Show ${row.more} more file${row.more === 1 ? '' : 's'}` : 'Show fewer files'}</button>` : ''}
  </div></div>`;
}

function rowHtml(row, context) {
  switch (row.kind) {
    case 'user': return userRowHtml(row, context);
    case 'walkthrough': return walkthroughRowHtml(row, context);
    case 'assistant': return assistantRowHtml(row, context);
    case 'work': return workRowHtml(row, context.expanded);
    case 'handoff': return `<div class="chat-row chat-row-handoff">${row.items.map(handoffBadgeHtml).join('')}</div>`;
    case 'fold': {
      const time = timeHtml(row.at);
      return `<div class="chat-row chat-row-fold">
      <button type="button" class="chat-fold chat-toggle" data-toggle="${esc(row.id)}" data-focus-key="toggle:${esc(row.id)}" aria-expanded="${row.expanded}">${esc(row.label)}${ICONS.chevron}</button>${time ? `<span class="chat-fold-time">${time}</span>` : ''}</div>`;
    }
    case 'working': return `<div class="chat-row chat-row-working"><span class="chat-working">${row.since
      ? `${context.planning ? esc(context.planningWord) : 'Working'} for <span class="chat-working-time" data-since="${esc(row.since)}"></span>`
      : esc(row.label || `Starting ${context.agent}…`)}</span></div>`;
    case 'starting': return `<div class="chat-row wait-line"><span class="status-spinner" aria-hidden="true"></span><div><p class="chat-working"><strong>${esc(row.label)}</strong></p>${row.detail ? `<p>${esc(row.detail)}</p>` : ''}</div></div>`;
    case 'live': return row.quiet
      ? '<div class="chat-row chat-row-thinking is-quiet" aria-hidden="true"><div class="chat-work-line"></div></div>'
      : `<div class="chat-row chat-row-work chat-row-thinking">${row.item
        ? workLineHtml(row.item, { live: true, more: row.more, rowId: row.groupId, expanded: context.expanded, thinkingLabel: row.label })
        : `<div class="chat-work-line">${workIconHtml('thinking')}<span class="chat-work-label">${workVerbHtml(row.label || 'Thinking', true)}</span></div>`}</div>`;
    case 'files': return filesRowHtml(row);
    case 'notice': {
      const error = row.item.tone === 'error' || row.item.tone === 'warning';
      const key = `notice:${row.id}`;
      const open = !!row.item.detail && context.expanded.has(key);
      const answer = typeof row.item.answer === 'string' ? row.item.answer : null;
      const body = `<span class="chat-work-icon${error ? ' is-error' : ''}" aria-hidden="true">${ICONS[error ? 'error' : answer !== null ? 'check' : 'info']}</span><span class="chat-work-label">${esc(row.item.text || '')}${answer ? ` <span class="chat-work-subject">“${esc(answer)}”</span>` : ''}</span>`;
      const switchAction = row.quota && context.canSwitch
        ? `<button type="button" class="chat-action chat-notice-action" data-chat-action="switch-model" data-focus-key="switch:${esc(row.id)}">Switch model or account</button>` : '';
      return `<div class="chat-row chat-row-notice${error ? ' is-error' : ''}">${row.item.detail
        ? `${workToggleHtml(key, open, body)}${switchAction}${timeHtml(row.item.at)}${open ? `<div class="chat-work-detail"><pre class="chat-pre chat-output">${esc(row.item.detail)}</pre></div>` : ''}`
        : `<div class="chat-work-line">${body}</div>${switchAction}${timeHtml(row.item.at)}`}</div>`;
    }
    case 'merge-confirmation': {
      const { branch, target, commit, parked, at } = row.item;
      const pushed = context.pushedMerge;
      const code = `<code>${esc(commit)}</code>`;
      const linked = pushed?.commit?.startsWith(commit)
        ? `<a href="${esc(pushed.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open pushed commit ${esc(commit)} on GitHub">${code}</a>` : code;
      const notes = (parked || []).map(note => `<p>${esc(note)}</p>`).join('');
      return `<div class="chat-row chat-row-assistant chat-merge-confirmation">
        <div class="chat-md"><p>Orc merged <code>${esc(branch)}</code> into <code>${esc(target)}</code> ${pushed ? 'and pushed' : 'at'} ${linked}.</p>${notes}</div>
        ${gutterTimeHtml(at)}</div>`;
    }
    case 'pr-card': return prCardHtml(row.status, { expanded: context.expanded, canAddress: context.canSwitch, blocker: context.addressBlocker, roundBlocker: context.roundBlocker, answering: context.answering, slack: slackCard(row.status, context) });
    case 'setting-change': return settingChangeRowHtml(row);
    case 'run-action': return runActionRowHtml(row);
    case 'watch': return watchRowHtml(row.item);
    case 'automation': return addedAutomationRowHtml(row);
    case 'auto-merge': {
      const { enabled, at } = row.item;
      const state = enabled ? 'on' : 'off';
      return `<div class="chat-row chat-row-badge">${recordBadgeHtml(ICONS.ship, `Ship when done ${state}`, { tone: state, at })}</div>`;
    }
    case 'resumed': return row.joined
      ? `<div class="chat-row chat-row-badge is-joined">${resumedBadgeHtml(row.item, row.item.at)}</div>`
      : `<div class="chat-row chat-row-badge" data-part="transcript-message" data-message-id="${esc(row.item.id)}">${resumedBadgeHtml(row.item, row.item.at)}</div>`;
    case 'earlier': return `<div class="chat-row chat-row-divider chat-row-earlier">
      <button type="button" class="chat-fold" data-chat-action="earlier" data-focus-key="earlier">Show earlier messages</button></div>`;
    case 'divider': {
      const label = row.item.kind === 'model-switch'
        ? switchDividerLabel(row.item)
        : (row.item.text || 'Conversation compacted');
      const part = PART_DIVIDERS[row.item.kind];
      return `<div class="chat-row chat-row-divider${part ? ` ${part}` : ''}" role="separator">${row.item.kind === 'compaction' ? ICONS.compact : ''}<span>${esc(label)}</span></div>`;
    }
    case 'interrupt': {
      // A paused turn with steps says this on its fold line instead.
      const label = row.pausedBy ? pausedLabel(row.pausedBy) : `You stopped ${esc(context.agent)}`;
      return `<div class="chat-row chat-row-notice"><div class="chat-work-line"><span class="chat-work-icon" aria-hidden="true">${ICONS[row.pausedBy && row.pausedBy !== 'message' ? 'pause' : 'stop']}</span><span class="chat-work-label">${label}</span></div></div>`;
    }
    case 'launch': return `<div class="chat-row chat-row-launch is-${esc(row.state)}"><orc-callout variant="${row.state === 'failed' ? 'red' : 'orange'}"><p>${esc(row.text)}</p>${row.state === 'failed'
      ? `<div class="chat-callout-actions"><button type="button" class="chat-action" data-chat-action="back">Back to the composer</button>${context.canSwitch ? '<button type="button" class="chat-action" data-chat-action="switch-model" data-focus-key="switch-launch">Switch model or account</button>' : ''}</div>`
      : '<button type="button" class="chat-action" data-chat-action="open-session">Open terminal</button>'}</orc-callout></div>`;
    case 'build-progress': return buildProgressHtml(row.build);
    case 'orc-update': return orcUpdateHtml(row.update);
    case 'deploy-setup': return deploySetupHtml(row.setup, { agent: context.agent, canAsk: context.takesMessage });
    case 'deploy': return deployRowHtml(row.deploy, { builds: row.builds, canFix: context.canMessage, liveUrl: context.liveUrl, expanded: context.expanded });
    case 'turn-failed': return turnFailedHtml(row, context);
    case 'run-stalled': return runStalledHtml(row, context);
    case 'queue-held': return queueHeldHtml(row);
    case 'run-wait': return heldLineHtml({ icon: 'pause', action: 'wait-continue', label: 'Continue now',
      title: 'Resume the run now, without waiting for the merge',
      second: { action: 'wait-stop', label: 'Stop waiting', title: 'Stop watching for the merge and leave the run for you to reply to' },
      html: `<strong>Waiting for ${runLinks(row.wait)} to merge.</strong> ${esc(row.wait.reason || '')} Orc checks as runs change and continues this run once ${row.wait.need === 'all' ? 'they have' : 'one has'} merged.` });
    case 'start-after-waiting': return heldLineHtml(row.queue ? { icon: 'pause', action: 'start-now', label: 'Start now',
      title: QUEUED_BUILD.title, html: `<strong>${QUEUED_BUILD.lead}</strong> ${QUEUED_BUILD.text}` } : { icon: 'pause', action: 'start-now', label: 'Start now',
      html: `<strong>Waiting for <a href="#${encodeURIComponent(row.targetRunId)}">${esc(row.targetTitle)}</a> to finish.</strong> This run branches from its changes once it lands.` });
    case 'queued': return `<div class="chat-row chat-row-user is-queued${row.stranded ? ' is-stranded' : ''}${row.entry.note ? ' is-note' : ''}" data-part="transcript-message">
      <div class="chat-bubble-head"><span class="chat-bubble-label">${esc(queuedMessageStatus(row, context))}</span></div>
      ${pendingBodyHtml(row.entry, context, forwardedBadge(row.entry), { queued: true })}
      ${queueActions(row, context)}
    </div>`;
    case 'outbox': return `<div class="chat-row chat-row-user is-outbox${row.entry.note ? ' is-note' : ''}" data-part="transcript-message">
      <div class="chat-bubble-head"><span class="chat-bubble-label">${row.entry.state === 'sending' ? 'Sending…' : 'Sent'}</span></div>
      ${pendingBodyHtml(row.entry, context)}
    </div>`;
    case 'empty': return row.loading
      ? `<div class="chat-row chat-row-empty is-loading${row.opening ? ' late-wait' : ''}" role="status"><span class="status-spinner" aria-hidden="true"></span><span class="sr-only">${esc(row.text)}</span></div>`
      : row.failed ? `<div class="chat-row chat-row-empty" role="alert"><p>${esc(row.text)}</p>
        <button type="button" class="chat-action${context.rereading ? ' is-waiting' : ''}" data-chat-action="reread" data-focus-key="reread"${context.rereading ? ' aria-disabled="true"' : ''}>${context.rereading ? 'Trying…' : 'Try again'}</button></div>`
      : `<div class="chat-row chat-row-empty"><p>${esc(row.text)}</p></div>`;
    default: return '';
  }
}

// What is starting: its model and effort, then the project it works in.
function startDetail(run) {
  const model = run.meta?.launchModel ? runModelLabel(run.meta) : '';
  const project = runProject(run);
  return [model, project.key !== 'other' && project.label].filter(Boolean).join(' in ');
}

// A build that Queue run holds, whichever way it waits (queuedForProject).
const QUEUED_BUILD = { lead: 'Queued behind this project’s builds.', title: 'Start this build now, beside the builds ahead of it',
  text: 'It starts once they reach Ship, finish or need you.' };

// Why the run is holding still, in the words of whoever held it: a failed
// send is a problem to fix, so it keeps its callout. A pause or a Stop is a
// choice, so those read as one calm line with the one button that undoes it.
function queueHeld(row) {
  const waits = 'anything you send waits.';
  if (row.error) return { error: true, text: `Queue held. ${row.error}`, action: 'Resume queue' };
  if (row.runPause === 'until-idle') {
    return { lead: 'Paused until other runs are idle.', action: 'Resume now',
      text: `Orc picks it up once no other run is working; ${waits}` };
  }
  if (row.runPause === 'queued') return { ...QUEUED_BUILD, action: 'Start now' };
  if (row.runPause) {
    return { lead: 'Paused by you.', action: 'Resume run', text: `It picks up here when you resume it; ${waits}` };
  }
  if (row.focusPaused) {
    const queue = row.focus?.scope === 'project' ? 'this project’s queue' : 'the queue';
    const lead = row.focus?.position ? `#${row.focus.position} in ${queue}.` : `Waiting in ${queue}.`;
    return { lead, action: 'Start now', title: 'Start this run now, beside the runs ahead of it',
      text: `New replies wait for this run’s turn.` };
  }
  return { lead: 'Stopped.', icon: 'stop', action: 'Resume queue',
    text: row.queued ? `${row.queued} queued ${row.queued === 1 ? 'reply waits' : 'replies wait'} until you resume. A new reply goes first.`
      : 'Updates from workers or other runs wait until you resume.' };
}

function heldLineHtml({ icon, html, action, label, title, second }) {
  const button = ({ action, label, title }) => `<button type="button" class="chat-action" data-chat-action="${action}" data-focus-key="${action}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;
  return `<div class="chat-row chat-row-held" role="status"><span class="chat-held-icon" aria-hidden="true">${ICONS[icon]}</span>`
    + `<p>${html}</p>${second ? `<span class="chat-held-actions">${button({ action, label, title })}${button(second)}</span>` : button({ action, label, title })}</div>`;
}

// The runs a wait names, each a link to its run.
const runLinks = wait => waitRunNames(wait, run => `<a href="#${encodeURIComponent(run.runId)}">${esc(run.title || run.runId)}</a>`);

function queueHeldHtml(row) {
  const held = queueHeld(row);
  if (held.error) {
    return `<div class="chat-row chat-row-notice chat-row-held-error"><orc-callout variant="orange"><p>${esc(held.text)}</p>`
      + `<button type="button" class="chat-action" data-chat-action="resume-queue" data-focus-key="resume-queue">${esc(held.action)}</button></orc-callout></div>`;
  }
  return heldLineHtml({ icon: held.icon || 'pause', action: 'resume-queue', label: held.action, title: held.title,
    html: `<strong>${esc(held.lead)}</strong> ${esc(held.text)}` });
}

// A turn stopped by a usage limit that Orc will continue on its own.
function limitWaitHtml(row, limit, switchBtn) {
  const agent = row.agentName || 'The agent';
  const turn = esc(String(row.turn));
  const which = limit.source === 'error' && limit.window ? `the ${limit.window} limit` : 'the limit';
  const lead = limit.state === 'scheduled' && limitResumeText(limit.resumeAt)
    ? `<strong class="chat-limit-when">Orc continues this run at ${esc(limitResumeText(limit.resumeAt))}</strong>, when ${esc(which)} resets.`
    : '<strong class="chat-limit-when">Orc continues this run once your usage frees up.</strong>';
  const sooner = limit.checksUsage
    ? (limit.state === 'scheduled' ? 'If your limit frees up sooner, Orc continues then. ' : 'Orc checks your usage every minute. ')
    : '';
  const said = row.error ? `${agent} said: ${row.error}` : '';
  return `<div class="chat-row chat-row-launch is-limit-wait"><orc-callout variant="yellow">`
    + usageSulkHtml()
    + `<p>${esc(agent)} hit its usage limit. ${lead}</p>`
    + (sooner || said ? `<p class="chat-stalled-note">${esc(sooner + said)}</p>` : '')
    + `<div class="chat-callout-actions">`
    + `<button type="button" class="chat-action is-primary" data-chat-action="unstick" data-unstick-mode="continue" data-focus-key="unstick:${turn}">Continue now</button>`
    + `<button type="button" class="chat-action" data-chat-action="limit-auto" data-limit-auto="off" data-turn="${turn}" data-focus-key="limit-auto:${turn}">Don’t continue automatically</button>`
    + `${switchBtn}</div></orc-callout></div>`;
}

function turnFailedHtml(row, context) {
  const stalled = row.stalled;
  const switchBtn = context.canSwitch
    ? `<button type="button" class="chat-action" data-chat-action="switch-model" data-focus-key="switch-turn:${esc(String(row.turn))}">Switch model or account</button>`
    : '';
  const retryBtn = `<button type="button" class="chat-action" data-chat-action="retry" data-turn="${esc(String(row.turn))}" data-focus-key="retry:${esc(String(row.turn))}">Retry</button>`;
  if (!stalled) {
    return `<div class="chat-row chat-row-launch is-failed"><orc-callout variant="red"><p>${esc(row.text)}</p><div class="chat-callout-actions">${retryBtn}${switchBtn}</div></orc-callout></div>`;
  }
  const limit = stalled.kind === 'limit_reached' ? stalled.limit || {} : null;
  if (limit && stalled.autoSafe && !stalled.autoAttempted) return limitWaitHtml(row, limit, switchBtn);
  const fresh = stalled.action === 'fresh_session';
  const limitNote = limit?.state === 'off' ? 'Orc won’t continue this run on its own.'
    : limit?.state === 'stopped' ? 'Orc continued it after the limit a few times and it stopped each time, so it’s over to you.'
    : limit?.state === 'unknown' ? 'It didn’t say when the limit lifts, so Orc won’t continue on its own.'
      : '';
  const note = limitNote ? `<p class="chat-stalled-note">${esc(limitNote)}</p>`
    : stalled.autoAttempted
      ? `<p class="chat-stalled-note">${esc(stalled.autoError || (limit ? 'Orc continued once after the limit and it stopped again.' : fresh ? 'Orc tried starting a fresh session once and it stopped again.' : 'Orc nudged once automatically and it stopped again.'))}</p>`
      : '';
  const primary = fresh
    ? `<button type="button" class="chat-action is-primary" data-chat-action="unstick" data-unstick-mode="fresh_session" data-focus-key="unstick:${esc(String(row.turn))}">Unstick session</button>`
    : `<button type="button" class="chat-action is-primary" data-chat-action="unstick" data-unstick-mode="continue" data-focus-key="unstick:${esc(String(row.turn))}">Continue</button>${retryBtn}`;
  return `<div class="chat-row chat-row-launch is-failed"><orc-callout variant="red">`
    + (limit ? usageSulkHtml() : '')
    + `<p>${esc(row.text)}</p>${note}<div class="chat-callout-actions">${primary}${switchBtn}</div></orc-callout></div>`;
}

function runStalledHtml(row, context) {
  const stalled = row.stalled;
  const mode = stalled.action || 'auto';
  const note = stalled.autoAttempted
    ? `<p class="chat-stalled-note">${esc(stalled.autoError || 'Orc nudged once automatically and it stopped again.')}</p>`
    : '';
  const freshBtn = mode !== 'fresh_session' && context.canSwitch
    ? '<button type="button" class="chat-action" data-chat-action="unstick" data-unstick-mode="fresh_session" data-focus-key="unstick-fresh">Fresh session</button>'
    : '';
  const switchBtn = context.canSwitch
    ? '<button type="button" class="chat-action" data-chat-action="switch-model" data-focus-key="switch-stalled">Switch model or account</button>'
    : '';
  // Before Chat has the failed turn's own error, the limit wait reads from the watchdog's copy.
  const limit = stalled.kind === 'limit_reached';
  if (limit && stalled.autoSafe && !stalled.autoAttempted) {
    return limitWaitHtml({ turn: stalled.turn, agentName: row.agentName, error: stalled.detail }, stalled.limit || {}, switchBtn);
  }
  return `<div class="chat-row chat-row-launch is-stalled"><orc-callout variant="orange">`
    + (limit ? usageSulkHtml() : '')
    + `<p class="chat-stalled-summary">${esc(stalled.summary || '')}</p>${note}<div class="chat-callout-actions"><button type="button" class="chat-action is-primary" data-chat-action="unstick" data-unstick-mode="${esc(mode)}" data-focus-key="unstick:${esc(String(stalled.turn ?? ''))}">${esc(stalled.actionLabel || 'Continue')}</button>${freshBtn}${switchBtn}</div></orc-callout></div>`;
}

function elementFrom(html) {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

// Keyed by part key inside a live/pinned work row so adding new steps or
// folding earlier ones never detaches an open step's <pre> or drops its scroll
// or selection. Obsolete parts leave first so surviving nodes stay in place.
function reconcileParts(container, parts) {
  let changed = false;
  const wanted = new Set(parts.map(part => part.key));
  const existing = new Map();
  for (const child of [...container.children]) {
    const key = child._chatPartKey;
    if (key && wanted.has(key) && !existing.has(key)) existing.set(key, child);
    else { child.remove(); changed = true; }
  }
  parts.forEach(({ key, html }, index) => {
    let child = existing.get(key);
    if (!child || child._chatHtml !== html) {
      const fresh = elementFrom(html) || document.createElement('div');
      fresh._chatPartKey = key;
      fresh._chatHtml = html;
      if (child) child.replaceWith(fresh);
      child = fresh;
      changed = true;
    }
    const at = container.children[index];
    if (at !== child) { container.insertBefore(child, at || null); changed = true; }
  });
  return changed;
}

// A row's redraw keeps its [data-keep-live] nodes, such as the Slack ask's
// message box: each moves into the matching spot in the fresh row, with what
// was typed in it, its caret, focus and scroll (moving a node resets its
// scroll to the top). A split button's open menu opens again in the fresh
// row, on the same item. Returns what to run once the fresh row is in place.
function keepLiveNodes(old, fresh) {
  const restores = [];
  const splitKey = split => split.querySelector(':scope > [data-focus-key]')?.dataset.focusKey || split.getAttribute('label');
  const freshSplits = [...fresh.querySelectorAll('orc-split-button')];
  for (const split of old.querySelectorAll('orc-split-button[open]')) {
    const next = freshSplits.find(other => splitKey(other) === splitKey(split));
    if (!next || next.hasAttribute('disabled')) continue;
    const at = [...split.children].indexOf(document.activeElement);
    restores.push(() => {
      // The attribute, not show(), which would take focus from the composer.
      next.setAttribute('open', '');
      if (at !== -1) next.children[at]?.focus({ preventScroll: true });
    });
  }
  for (const node of old.querySelectorAll('[data-keep-live]')) {
    const spot = fresh.querySelector(`[data-keep-live="${CSS.escape(node.dataset.keepLive)}"]`);
    if (!spot) continue;
    const focused = node === document.activeElement || node.contains(document.activeElement);
    const selection = document.getSelection();
    const range = selection?.rangeCount && node.contains(selection.anchorNode) ? selection.getRangeAt(0) : null;
    const caret = range && [range.startContainer, range.startOffset, range.endContainer, range.endOffset];
    const field = 'selectionStart' in node && focused ? [node.selectionStart, node.selectionEnd] : null;
    const { scrollTop, scrollLeft } = node;
    spot.replaceWith(node);
    restores.push(() => {
      node.scrollTop = scrollTop;
      node.scrollLeft = scrollLeft;
      if (!focused) return;
      node.focus({ preventScroll: true });
      if (field) node.setSelectionRange(...field);
      if (caret && node.contains(caret[0]) && node.contains(caret[2])) {
        const again = document.createRange();
        again.setStart(caret[0], caret[1]);
        again.setEnd(caret[2], caret[3]);
        selection.removeAllRanges();
        selection.addRange(again);
      }
    });
  }
  return () => restores.forEach(restore => restore());
}

// Keyed by row id. An unchanged row keeps its node, and with it focus, a
// text selection and any image already loaded. Obsolete rows leave first so
// rows below them (such as an open work group when Working for disappears)
// never move across a turn settling.
function reconcileRows(list, rows) {
  // A row with nothing to show, such as a run's diff with no clips, takes no
  // node: an empty one would sit between the rows the spacing rules pair.
  rows = rows.filter(row => row.parts || row.html || row.node);
  let changed = false;
  const wanted = new Set(rows.map(row => row.id));
  const focused = list.contains(document.activeElement) ? document.activeElement : null;
  let replacementSummary;
  const focusKey = focused?.dataset.focusKey || null;
  const focusRow = focused?.closest('[data-row-id]')?.dataset.rowId || null;
  // A finished step moves from the live chip to the log, then into a group.
  // Its command, diff and output can each have their own reading position.
  const scrolled = [];
  for (const pre of list.querySelectorAll('.chat-row-work .chat-work-detail > .chat-pre')) {
    const top = pre.scrollTop;
    if (top) scrolled.push({ pre, top, key: pre.parentElement.previousElementSibling.dataset.toggle });
  }
  const existing = new Map();
  for (const element of [...list.children]) {
    const id = element.dataset.rowId;
    if (id && wanted.has(id) && !existing.has(id)) existing.set(id, element);
    else { element.remove(); changed = true; }
  }
  const observeMedia = list === mounted?.list ? mounted.observeMedia : null;
  rows.forEach(({ id, html, parts, className, node }, index) => {
    let element = existing.get(id);
    let inserted = false;
    if (parts) {
      if (!element || !element._chatParts || element.className !== className) {
        const fresh = document.createElement('div');
        fresh.className = className;
        fresh.dataset.rowId = id;
        fresh._chatParts = true;
        if (element) element.replaceWith(fresh);
        element = fresh;
        changed = true;
        inserted = true;
      }
      if (reconcileParts(element, parts)) {
        changed = true;
        inserted = true;
      }
    } else if (!element || element._chatParts || element._chatHtml !== html) {
      const fresh = node || elementFrom(html) || document.createElement('div');
      fresh.dataset.rowId = id;
      fresh._chatHtml = html;
      // Keep the changing seconds out of the row comparison so a poll
      // leaves the working line and its entrance animation in place.
      if (fresh.matches('.chat-row-working')) updateClocks(fresh);
      if (element) {
        if (element.matches('.chat-row-assistant')) {
          const previous = element.querySelectorAll('.chat-details');
          fresh.querySelectorAll('.chat-details').forEach((section, i) => {
            const old = previous[i];
            if (!old || old.firstElementChild.textContent !== section.firstElementChild.textContent) return;
            section.open = old.open;
            if (focused === old.firstElementChild) replacementSummary = section.firstElementChild;
          });
        }
        const restore = keepLiveNodes(element, fresh);
        element.replaceWith(fresh);
        restore();
      }
      element = fresh;
      changed = true;
      inserted = true;
    }
    const at = list.children[index];
    if (at !== element) {
      list.insertBefore(element, at || null);
      changed = true;
    }
    if (inserted) {
      existing.set(id, element);
      syncRunRefs(element, mounted?.runId);
      observeMedia?.(element);
    }
  });
  if (list === mounted?.list) mounted.rowById = existing;
  for (const { pre, top, key } of scrolled) {
    if (pre.isConnected) continue;
    const next = list.querySelector(`[data-toggle="${CSS.escape(key)}"] + .chat-work-detail > pre[class="${pre.className}"]`);
    if (next) next.scrollTop = top;
  }
  // Focus that went with a replaced or removed row lands on its successor:
  // the same control, else the row's first control, else the composer. A
  // linked message holds focus on its own row (revealLinkedMessage), so that
  // focus goes back to the row. An open menu has already put its own back.
  if (focused && !focused.isConnected && !list.contains(document.activeElement)) {
    const row = focusRow && existing.get(focusRow);
    const linked = focused.dataset.messageId ? `[data-message-id="${CSS.escape(focused.dataset.messageId)}"]` : '';
    const message = linked && row && (row.matches(linked) ? row : row.querySelector(linked));
    if (message) {
      message.tabIndex = -1;
      message.focus({ preventScroll: true });
      return changed;
    }
    const target = replacementSummary || (focusKey && list.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`))
      || row?.querySelector('button:not([tabindex="-1"]), a[href]') || $('chat-prompt');
    target?.focus({ preventScroll: true });
  }
  return changed;
}

function turnMetaHtml(turn) {
  const parts = [];
  const clock = formatTurnClock(turn.at);
  if (clock) parts.push(esc(clock));
  if (turn.duration) parts.push(esc(turn.duration));
  if (turn.files?.count) {
    const label = `${turn.files.count} ${turn.files.count === 1 ? 'file' : 'files'}`;
    parts.push(`${label} <span class="chat-turns-add">+${turn.files.additions}</span> <span class="chat-turns-del">−${turn.files.deletions}</span>`);
  }
  for (const badge of turn.badges || []) {
    parts.push(`<span class="chat-turns-badge" data-tone="${esc(badge.tone)}">${esc(badge.text)}</span>`);
  }
  return parts.map(part => `<span>${part}</span>`).join(' <span aria-hidden="true">·</span> ');
}

// A step Orc took for the person reads in Orc's colour, as its badge does in Chat.
function turnTitleHtml(turn) {
  if (!turn.orc) return esc(turn.prompt);
  return `<span class="chat-turns-item-orc">${esc(turn.prompt)}</span>${turn.detail ? ` · ${esc(turn.detail)}` : ''}`;
}

// Chat may need to reveal earlier rows before jumping. Plugin conversations
// supply their own row lookup and jump, but share the outline and controls.
export function createTurnNav(scroller, rowFor, jump) {
  const turnsNav = document.createElement('div');
  turnsNav.className = 'chat-turns-nav';
  turnsNav.hidden = true;
  const turnStep = (step, label, icon) => `<button type="button" class="chat-turns-step" data-turn-step="${step}" aria-label="${label}" title="${label}">${icon}</button>`;
  const previousTurn = turnStep(-1, 'Previous turn', ICONS.up);
  const nextTurn = turnStep(1, 'Next turn', CHAT_DOWN_ICON);
  // A phone's tab row has no room for the arrows, so there they sit in the list's head.
  turnsNav.innerHTML = `<div class="chat-turns-pill" role="group" aria-label="Conversation turns">
      ${previousTurn}
      <button type="button" class="chat-turns-toggle" aria-haspopup="dialog" aria-expanded="false" aria-controls="chat-turns-popover">
        <span class="chat-turns-label">Turns <span class="chat-turns-sep">·</span> <span class="chat-turns-pos"></span></span>
        ${ICONS.chevronDown}
      </button>
      ${nextTurn}
    </div>
    <div id="chat-turns-popover" class="chat-turns-popover" role="dialog" aria-label="Conversation turns" hidden>
      <div class="chat-turns-pop-head">
        <span class="chat-turns-pop-heading">
          <span class="chat-turns-pop-title">Conversation turns</span>
          <span class="chat-turns-pop-count" role="status"></span>
        </span>
        <span class="chat-turns-pop-steps">${previousTurn}${nextTurn}</span>
      </div>
      <orc-input class="chat-turns-search" size="compact" type="search" aria-label="Search turns" placeholder="Search prompts or #turn" hidden></orc-input>
      <ol class="chat-turns-list"></ol>
    </div>`;
  const turnsToggle = turnsNav.querySelector('.chat-turns-toggle');
  const turnsPos = turnsNav.querySelector('.chat-turns-pos');
  const turnsSteps = [...turnsNav.querySelectorAll('[data-turn-step]')];
  const turnsPopover = turnsNav.querySelector('#chat-turns-popover');
  const turnsCount = turnsNav.querySelector('.chat-turns-pop-count');
  const turnsSearch = turnsNav.querySelector('.chat-turns-search');
  const turnsList = turnsNav.querySelector('.chat-turns-list');
  let turns = [];
  let turnsHtml = '';
  let turnsOpen = false;
  let activeTurn = 0;
  let turnJump = null;
  let firstShownIndex = 0;
  let turnSyncRaf = 0;

  function renderTurnsList() {
    if (!turnsOpen) return;
    turnsSearch.hidden = turns.length < 5;
    const query = turnsSearch.hidden ? '' : turnsSearch.value.trim().toLowerCase();
    const number = /^#(\d+)$/.exec(query);
    const matches = !query ? turns : turns.filter(turn => number
      ? turn.index === Number(number[1])
      : `${turn.prompt} ${turn.detail}`.toLowerCase().includes(query));
    const count = query ? `${matches.length} of ${turns.length}` : `${turns.length} turns`;
    if (turnsCount.textContent !== count) turnsCount.textContent = count;
    const html = matches.map(turn => `<li class="chat-turns-item">
      <button type="button" data-turn-index="${turn.index - 1}">
        <span class="chat-turns-item-index">${turn.index}</span>
        <span class="chat-turns-item-title">${turnTitleHtml(turn)}</span>
        <span class="chat-turns-item-meta">${turnMetaHtml(turn)}</span>
      </button>
    </li>`).join('') || '<li class="chat-turns-empty">No matching turns.</li>';
    if (turnsHtml !== html) {
      const focused = document.activeElement?.dataset.turnIndex;
      turnsHtml = html;
      turnsList.style.setProperty('--turn-index-width', `${String(turns.length).length}ch`);
      turnsList.innerHTML = html;
      if (focused != null) turnsList.querySelector(`[data-turn-index="${focused}"]`)?.focus({ preventScroll: true });
    }
    markCurrentTurn(turnsList, activeTurn);
  }

  function markCurrentTurn(list, index) {
    const current = list.querySelector('[aria-current="true"]');
    if (current?.dataset.turnIndex === String(index)) return;
    current?.removeAttribute('aria-current');
    list.querySelector(`[data-turn-index="${index}"]`)?.setAttribute('aria-current', 'true');
  }

  function setTurnsPopoverOpen(open, { restoreFocus = false } = {}) {
    const next = Boolean(open) && turns.length >= TURN_OUTLINE_MIN;
    if (turnsOpen === next) return;
    turnsOpen = next;
    turnsPopover.hidden = !next;
    turnsToggle.setAttribute('aria-expanded', String(next));
    if (next) {
      renderTurnsList();
      const active = turnsList.querySelector(`[data-turn-index="${activeTurn}"]`)
        || turnsList.querySelector('[data-turn-index]');
      active?.scrollIntoView?.({ block: 'nearest' });
      if (turnsSearch.hidden || touchKeyboard()) active?.focus({ preventScroll: true });
      else turnsSearch.focus({ preventScroll: true });
    } else {
      turnsSearch.value = '';
      turnsList.replaceChildren();
      turnsHtml = '';
      if (restoreFocus) turnsToggle.focus({ preventScroll: true });
    }
  }

  function scheduleSyncActiveTurn() {
    if (turns.length < TURN_OUTLINE_MIN || turnSyncRaf) return;
    turnSyncRaf = requestAnimationFrame(() => {
      turnSyncRaf = 0;
      syncActiveTurn();
    });
  }

  function syncActiveTurn(forcedIndex = null) {
    if (turns.length < TURN_OUTLINE_MIN) return;
    if (turnSyncRaf) {
      cancelAnimationFrame(turnSyncRaf);
      turnSyncRaf = 0;
    }
    let index = forcedIndex;
    // A jump near the end can leave the chat still counting as at the bottom, so
    // the turn jumped to stands until the reader scrolls away from where it landed.
    if (index === null && turnJump) {
      if (turnJump.top === scroller.scrollTop) index = turnJump.index;
      else turnJump = null;
    }
    if (index === null) {
      const atTop = scroller.scrollTop <= 2;
      const atBottom = atEnd(scroller);
      if (atTop && !atBottom) {
        index = 0;
      } else if (atBottom) {
        index = turns.length - 1;
      } else {
        const scrollerTop = scroller.getBoundingClientRect().top;
        index = activeTurnIndex(turns, scroller.clientHeight, {
          offsetOf(turn) {
            if (turn.rowIndex < firstShownIndex) return -Infinity;
            const el = rowFor(turn);
            return el ? el.getBoundingClientRect().top - scrollerTop : Infinity;
          },
        });
      }
    }
    index = Math.max(0, Math.min(turns.length - 1, index));
    activeTurn = index;
    const posText = `${index + 1} / ${turns.length}`;
    if (!turnsPos.firstChild) turnsPos.textContent = posText;
    else if (turnsPos.firstChild.data !== posText) turnsPos.firstChild.data = posText;
    for (const button of turnsSteps) {
      const disabled = button.dataset.turnStep === '-1' ? index <= 0 : index >= turns.length - 1;
      if (button.disabled !== disabled) button.disabled = disabled;
    }
    if (turnsOpen) markCurrentTurn(turnsList, index);
  }

  function syncTurnNav(outline, { atBottom = false, first = 0 } = {}) {
    turns = outline;
    firstShownIndex = first;
    const show = turns.length >= TURN_OUTLINE_MIN;
    if (turnsNav.hidden !== !show) turnsNav.hidden = !show;
    if (!show) {
      turnJump = null;
      setTurnsPopoverOpen(false);
      return;
    }
    if (turnsOpen) renderTurnsList();
    syncActiveTurn(atBottom ? turns.length - 1 : null);
  }

  function jumpToTurn(index) {
    if (!turns.length) return;
    const targetIndex = Math.max(0, Math.min(turns.length - 1, index));
    if (!jump(turns[targetIndex])) return;
    turnJump = { index: targetIndex, top: scroller.scrollTop };
    syncActiveTurn(targetIndex);
    announce(`Turn ${targetIndex + 1} of ${turns.length}`);
  }
  turnsToggle.addEventListener('click', () => {
    setTurnsPopoverOpen(!turnsOpen);
  });
  for (const button of turnsSteps) {
    button.addEventListener('click', () => {
      const target = activeTurn + Number(button.dataset.turnStep);
      setTurnsPopoverOpen(false, { restoreFocus: turnsPopover.contains(button) });
      jumpToTurn(target);
    });
  }
  turnsSearch.addEventListener('input', () => {
    renderTurnsList();
    turnsList.scrollTop = 0;
  });
  turnsPopover.addEventListener('keydown', event => {
    if (event.isComposing) return;
    const searching = event.target === turnsSearch;
    if (searching && event.key === 'Enter') {
      event.preventDefault();
      turnsList.querySelector(turnsSearch.value.trim() ? '[data-turn-index]' : '[aria-current]')?.click();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const row = event.target.closest('.chat-turns-item');
    if (!searching && !row) return;
    event.preventDefault();
    const down = event.key === 'ArrowDown';
    const next = searching ? (down ? turnsList.firstElementChild : turnsList.lastElementChild)
      : (down ? row.nextElementSibling : row.previousElementSibling);
    if (!next && !down && !turnsSearch.hidden) turnsSearch.focus();
    else next?.querySelector('button')?.focus();
  });
  turnsList.addEventListener('click', event => {
    const button = event.target.closest('[data-turn-index]');
    if (!button) return;
    const index = Number(button.dataset.turnIndex);
    setTurnsPopoverOpen(false, { restoreFocus: true });
    jumpToTurn(index);
  });
  const onTurnOutsidePointer = event => {
    if (!turnsOpen) return;
    if (!turnsNav.contains(event.target)) setTurnsPopoverOpen(false);
  };
  const onTurnEscape = event => {
    if (!turnsOpen || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    setTurnsPopoverOpen(false, { restoreFocus: true });
  };
  document.addEventListener('pointerdown', onTurnOutsidePointer);
  document.addEventListener('keydown', onTurnEscape, true);
  return {
    element: turnsNav,
    update: syncTurnNav,
    schedule: scheduleSyncActiveTurn,
    resize() {
      if (turnsOpen && turnsList.contains(document.activeElement)) document.activeElement.scrollIntoView({ block: 'nearest' });
    },
    dispose() {
      if (turnSyncRaf) cancelAnimationFrame(turnSyncRaf);
      document.removeEventListener('pointerdown', onTurnOutsidePointer);
      document.removeEventListener('keydown', onTurnEscape, true);
      turnsNav.remove();
    },
  };
}

function jumpToChatTurn(turn) {
  const { session, scroller } = mounted;
  cancelChatGlide();
  session.follow = false;
  let el = mounted.rowById.get(turn.rowId);
  if (!el) {
    session.wholeChat = true;
    renderChat({ syncScroll: false });
    el = mounted.rowById.get(turn.rowId);
  }
  if (!el) return;
  const offset = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 48;
  scroller.scrollTop = Math.max(0, Math.min(maxScrollOf(scroller), offset));
  syncLastTop(scroller);
  syncChatJump();
  return true;
}

// Batches chat layout measurements before applying CSS/attribute writes:
// composer overflow mode, classic scrollbar gutter (--chat-scrollbar), and
// how far the steps row or side chat's drawer floats over the timeline (--chat-float).
function syncChatLayout({ gutter = true } = {}) {
  if (!mounted) return false;
  const { root, scroller, body, reviews, composer, stepsRow: row } = mounted;
  // Phase 1: layout reads.
  const available = root.clientHeight;
  let overflowChanged = false;
  let overflow = false;
  const wasOverflow = root.hasAttribute('data-composer-overflow');
  const rowFloating = Boolean(row && !row.hidden && getComputedStyle(row).position === 'absolute');
  const rowHeight = rowFloating ? row.offsetHeight : 0;
  if (available > 0) {
    const outerY = (element, includeHeight = true) => {
      if (!element || element.hidden) return 0;
      const style = getComputedStyle(element);
      const margins = (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
      if (includeHeight) return element.offsetHeight + margins;
      return margins + (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
    };
    let total = outerY(body, false) + outerY(reviews, true) + outerY(composer, true);
    if (wasOverflow) {
      total -= 12;
      const cap = Math.min(window.innerHeight * 0.46, 440);
      for (const card of composer.querySelectorAll('.chat-card:not([data-folded]):not(.chat-card-ghost)')) {
        if (card.offsetHeight > cap) total -= (card.offsetHeight - cap);
      }
    } else if (rowFloating) {
      total += rowHeight;
    }
    overflow = total > available + 1;
    overflowChanged = overflow !== wasOverflow;
  }
  const nextGutter = gutter ? Math.max(0, scroller.offsetWidth - scroller.clientWidth) : mounted.lastGutter;
  const gutterChanged = gutter && nextGutter !== mounted.lastGutter;
  const side = mounted.sideChat;
  const drawer = side && !side.hidden && side.classList.contains('is-narrow')
    ? side.offsetHeight - composer.offsetHeight - reviews.offsetHeight : 0;
  let nextFloat = Math.max(rowHeight, drawer);
  let floatChanged = nextFloat !== mounted.lastFloat;

  // Phase 2: style and attribute writes.
  if (overflowChanged) {
    root.toggleAttribute('data-composer-overflow', overflow);
    if (!overflow) root.scrollTop = 0;
  }
  if (gutterChanged) {
    mounted.lastGutter = nextGutter;
    root.style.setProperty('--chat-scrollbar', `${nextGutter}px`);
  }
  if (overflowChanged && row) {
    const nextFloating = getComputedStyle(row).position === 'absolute';
    nextFloat = Math.max(nextFloating ? row.offsetHeight : 0, drawer);
    floatChanged = nextFloat !== mounted.lastFloat;
  }
  if (floatChanged) {
    mounted.lastFloat = nextFloat;
    root.style.setProperty('--chat-float', `${nextFloat}px`);
  }
  return overflowChanged || gutterChanged || floatChanged;
}

function revealOpenedCard(root, card) {
  if (!card || !root.hasAttribute('data-composer-overflow')) return;
  const rootRect = root.getBoundingClientRect();
  const cardRect = card.getBoundingClientRect();
  const pad = 16;
  if (cardRect.top < rootRect.top + pad || cardRect.bottom > rootRect.bottom) {
    root.scrollTop = Math.max(0, root.scrollTop + (cardRect.top - rootRect.top) - pad);
  }
}

function maxScrollOf(scroller) {
  return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
}

function syncLastTop(scroller) {
  const maxScroll = maxScrollOf(scroller);
  scroller._chatLastTop = Math.min(scroller.scrollTop, maxScroll);
  scroller._chatLastMax = maxScroll;
  if (mounted?.scroller === scroller) mounted.lastMaxScroll = maxScroll;
  return maxScroll;
}

// Following can resume a little before the end. Keep the shortcut until
// the reader reaches the bottom, allowing for fractional scroll positions.
export function atScrollBottom(scroller, tolerance = 2) {
  return maxScrollOf(scroller) - scroller.scrollTop <= tolerance;
}

const atEnd = scroller => atScrollBottom(scroller, FOLLOW_SLACK_PX);

function syncChatJump() {
  if (!mounted) return;
  const { jump, scroller, glide } = mounted;
  const hidden = !!glide || atScrollBottom(scroller);
  if (jump.hidden !== hidden) jump.hidden = hidden;
}

function recordChatScroll(scroller, session) {
  const maxScroll = maxScrollOf(scroller);
  const top = Math.min(scroller.scrollTop, maxScroll);
  const gap = maxScroll - top;
  const last = scroller._chatLastTop ?? top;
  // WebKit clamps the scroll when the timeline is taller for an instant, as
  // when the composer lays out in steps, and the event arrives once the
  // bottom has moved again. A drop from the old bottom while the bottom
  // itself moved is that clamp, not the reader scrolling up.
  const lastMax = scroller._chatLastMax ?? maxScroll;
  const clamped = maxScroll !== lastMax && last >= lastMax - 2;
  // Opening on a phone's width, WebKit can apply the first jump to the end
  // against the size the timeline had before the composer filled in, and
  // report that shorter scroll once. Nobody has scrolled yet: put it back.
  if (mounted?.scroller === scroller && mounted.openingJump && !clamped && top < last - 2) {
    scroller.scrollTop = last;
    return;
  }
  // Rubber-band overscroll past bottom clamps to maxScroll so rebound never
  // looks like scrolling up. Any intentional upward scroll >2px stops follow;
  // scrolling back down into the slack (or reaching the bottom) re-engages it.
  if (top < last - 2 && gap > 2 && !clamped) {
    session.follow = false;
  } else if (gap <= 2 || (gap <= FOLLOW_SLACK_PX && top > last + 2)) {
    session.follow = true;
  }
  scroller._chatLastTop = top;
  scroller._chatLastMax = maxScroll;
}

function captureScrollAnchor(scroller, list) {
  const viewTop = scroller.getBoundingClientRect().top;
  const anchors = [];
  const rows = list.children;
  const first = firstOffsetAfter(rows, viewTop, row => row.hidden ? null : row.getBoundingClientRect().bottom);
  for (let i = first; i < rows.length && anchors.length < 3; i++) {
    const child = rows[i];
    const rowId = child.dataset.rowId;
    if (child.hidden || !rowId || rowId === 'earlier' || rowId === 'loading-earlier') continue;
    // A step can move from the live row into the log, or fold lines above
    // the reader. Prefer the visible step and keep its row as a fallback.
    if (child._chatParts && child.classList.contains('chat-row-work')) {
      for (const part of child.children) {
        const box = part.getBoundingClientRect();
        if (box.bottom <= viewTop) continue;
        anchors.push({ part, offset: box.top - viewTop });
        break;
      }
    }
    anchors.push({ rowId, offset: child.getBoundingClientRect().top - viewTop });
  }
  return anchors;
}

function restoreScrollAnchor(scroller, rowById, anchors) {
  if (!anchors?.length) return;
  const viewTop = scroller.getBoundingClientRect().top;
  for (const anchor of anchors) {
    let child = anchor.part || rowById.get(anchor.rowId);
    if (anchor.part && !child.isConnected) {
      child = null;
      for (const row of rowById.values()) {
        if (!row._chatParts || row.hidden) continue;
        for (const part of row.children) {
          if (part._chatPartKey === anchor.part._chatPartKey) { child = part; break; }
        }
        if (child) break;
      }
    }
    if (!child || child.hidden) continue;
    const delta = (child.getBoundingClientRect().top - viewTop) - anchor.offset;
    if (Math.abs(delta) > 0.5) {
      const maxScroll = maxScrollOf(scroller);
      scroller.scrollTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + delta));
    }
    syncLastTop(scroller);
    return;
  }
}

// Reveal only what the reader opened. A short section clears Latest; a
// taller one starts at its heading instead of following its end off screen.
function toggleChatSection(opener, update) {
  const { scroller, session, list, jump } = mounted;
  cancelChatGlide();
  recordChatScroll(scroller, session);
  const follow = session.follow;
  const box = opener?.getBoundingClientRect();
  const height = box && list.offsetHeight;
  session.follow = false;
  update();
  if (box && !atScrollBottom(scroller)) {
    syncChatJump();
    // A fold can insert several rows, not just a single detail element.
    const bottom = box.bottom + list.offsetHeight - height;
    const overflow = bottom - jump.getBoundingClientRect().top + 12;
    const room = box.top - scroller.getBoundingClientRect().top - 12;
    if (overflow > 0 && room > 0) scroller.scrollTop += Math.min(overflow, room);
  }
  session.follow = follow && atEnd(scroller);
  syncLastTop(scroller);
  syncChatJump();
}

function cancelChatGlide() {
  const glide = mounted?.glide;
  if (!glide) return;
  mounted.glide = null;
  if (glide.frame) cancelAnimationFrame(glide.frame);
  glide.cleanup?.();
}

function shouldSmoothScrollToEnd(root, session) {
  if (reducedMotion() || typeof requestAnimationFrame !== 'function') return false;
  const scroller = root.querySelector('.chat-scroll');
  if (!scroller || scroller.clientHeight <= 0) return false;
  if (mounted?.glide) return true;
  recordChatScroll(scroller, session);
  return !session.follow && !atEnd(scroller);
}

function finishChatGlide(root, session, scroller) {
  cancelChatGlide();
  session.follow = true;
  const maxScroll = maxScrollOf(scroller);
  scroller.scrollTop = maxScroll;
  syncLastTop(scroller);
  syncChatJump();
  const list = mounted?.list || root.querySelector('.chat-rows');
  if (mounted?.session === session && !session.wholeChat && list && list.children.length > ROWS_SHOWN * 2) {
    renderChat({ syncScroll: false });
  }
}

function startSmoothScrollToEnd(root, session) {
  cancelChatGlide();
  const scroller = root.querySelector('.chat-scroll');
  if (!scroller) return;
  const initialTarget = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  const distance = initialTarget - scroller.scrollTop;
  if (distance <= 1 || reducedMotion() || typeof requestAnimationFrame !== 'function') {
    finishChatGlide(root, session, scroller);
    return;
  }
  const duration = glideDurationMs(distance);
  const end = performance.now() + duration;
  let remaining = duration;
  const controller = new AbortController();
  const { signal } = controller;
  const glide = {
    scroller,
    frame: 0,
    position: scroller.scrollTop,
    expectedTop: scroller.scrollTop,
    cleanup: () => controller.abort(),
  };
  mounted.glide = glide;
  syncChatJump();

  const interrupt = () => {
    if (mounted?.glide !== glide) return;
    cancelChatGlide();
    session.follow = false;
    syncLastTop(scroller);
    syncChatJump();
  };

  scroller.addEventListener('wheel', event => {
    if (event.deltaY < 0) interrupt();
  }, { passive: false, signal });
  scroller.addEventListener('touchstart', interrupt, { passive: true, signal });
  scroller.addEventListener('pointerdown', event => {
    if (event.target === scroller && (event.offsetX >= scroller.clientWidth || event.offsetX < 0)) interrupt();
  }, { passive: true, signal });
  document.addEventListener('keydown', event => {
    if (!SEND_GLIDE_SCROLL_KEYS.has(event.key)) return;
    const target = event.target;
    if (target?.closest?.('textarea, input, [contenteditable]') && !scroller.contains(target)) return;
    interrupt();
  }, { passive: true, signal });

  const step = now => {
    glide.frame = 0;
    if (!mounted || mounted.glide !== glide || !root.isConnected || !scroller.isConnected) {
      cancelChatGlide();
      return;
    }
    if (reducedMotion()) {
      finishChatGlide(root, session, scroller);
      return;
    }
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const currentTop = scroller.scrollTop;
    // Ignore browser clamping when layout shrinks (e.g., pending question hiding);
    // only a genuine upward scroll below maxScroll interrupts the glide.
    if (currentTop < glide.expectedTop - 2 && currentTop < maxScroll - 2) {
      interrupt();
      return;
    }
    if (currentTop > glide.position) glide.position = currentTop;
    else if (glide.position > maxScroll) glide.position = maxScroll;

    const next = Math.max(0, Math.min(remaining, end - now));
    const fraction = remaining > 0 ? 1 - (next / remaining) ** 3 : 1;
    if (maxScroll - glide.position <= 0.5 || next <= 0) {
      finishChatGlide(root, session, scroller);
      return;
    }
    glide.position += (maxScroll - glide.position) * fraction;
    scroller.scrollTop = glide.position;
    glide.expectedTop = scroller.scrollTop;
    syncLastTop(scroller);
    remaining = next;
    glide.frame = requestAnimationFrame(step);
  };
  glide.frame = requestAnimationFrame(step);
}

function followSentMessage(runId, session, render = null) {
  if (!chatMounted(runId)) {
    session.follow = true;
    return;
  }
  const { root } = mounted;
  const glide = shouldSmoothScrollToEnd(root, session);
  if (!glide) {
    cancelChatGlide();
    session.follow = true;
  }
  if (render) render({ syncScroll: false });
  if (glide) startSmoothScrollToEnd(root, session);
  else scrollToEnd(true);
}

function scrollToEnd(force = false, { layoutChanged = false } = {}) {
  if (!mounted) return;
  const { session, scroller } = mounted;
  if (force) {
    cancelChatGlide();
    session.follow = true;
  } else if (mounted.glide) {
    return;
  }
  const maxScroll = maxScrollOf(scroller);
  if (session.follow) {
    const gap = maxScroll - scroller.scrollTop;
    // A swapped card can clamp the scroll and leave the bottom where it was.
    const clamped = scroller.scrollTop < scroller._chatLastTop - 1;
    if (force || (gap > 1 && (layoutChanged || clamped || maxScroll !== mounted.lastMaxScroll))) {
      scroller.scrollTop = maxScroll;
      // Until a scroll event reports the end, only Chat itself has scrolled.
      if (maxScroll > 0) mounted.openingJump ??= true;
    }
    scroller._chatLastTop = Math.min(scroller.scrollTop, maxScroll);
    scroller._chatLastMax = maxScroll;
    mounted.lastMaxScroll = maxScroll;
  }
  syncChatJump();
}

// Whether the open Chat shows this run's agent at work, or null when Chat is
// on another run. The Pull request panel reads a running check the same way.
export const chatWorkingOn = runId => (mounted?.runId === runId && mounted.view ? mounted.view.working : null);

// Once Merge is pressed the bar's run is no longer at Ship, so its frame goes;
// a disabled Merging… button holds the slot until the merge and wrap-up end.
const chatMergingLabel = meta => (isQuestionRun(meta) ? '' : shipMergingLabel(meta));

function showMergingButton(delivery, label) {
  const shown = delivery.firstElementChild;
  if (shown?.classList.contains('ship-merging')) {
    if (shown.textContent !== label) shown.textContent = label;
    return;
  }
  delivery.innerHTML = shipMergingButtonHtml(label);
  delivery.removeAttribute('data-queue-notice');
  delivery.removeAttribute('data-queue-line');
  delivery.style.width = '';
}

// The plan bar says Planning while the agent writes the plan, then offers the
// plan while it waits at its gate for Start work. Once work has started the
// run's Plan tab keeps it one click away.
const PLAN_NOTES = {
  asked: () => `Nothing is built until you read the plan and press ${startWorkLabel()}.`,
  automatic: () => 'The build starts by itself when the plan is ready.',
  ships: () => 'Ship when done is on, so the build ships by itself once you start it.',
};
// Why a build stopped for a plan, by planStopReason. One the user asked for
// needs no note.
const PLAN_STOP_NOTES = {
  look: 'Orc stopped for a plan because there are designs to pick from.',
  runs: 'Orc stopped for a plan because the work needs several runs.',
  undo: 'Orc stopped for a plan because a mistake would be hard to undo.',
};

// The agent is at work on a plan and nothing waits on the user.
function chatPlanning(run, { working, waitingOnYou }) {
  const meta = run.meta || {};
  return working && !waitingOnYou && isDraftingPlan(meta)
    && meta.status !== 'awaiting-gate' && !showsWaitingOnYou(meta)
    && runState(meta, run.files || []).key === 'working';
}

function syncPlanBar(bar, target, planning, { automatic, ships }, meta) {
  const reveal = target?.kind === 'reveal';
  bar.hidden = !target && !planning;
  if (bar.hidden) return;
  const design = isDesignRun(meta), word = draftingWord(meta);
  // Said until the build starts: a started build's own button says it.
  const waiting = isPlanningRun(meta) && !planningWorkStarted(meta) && !isPlanningClosed(meta);
  const waitingNote = waiting ? [PLAN_STOP_NOTES[planStopReason(meta)], ships && PLAN_NOTES.ships()].filter(Boolean).join(' ') : '';
  const [name, say, note] = planning ? [word, word, automatic ? PLAN_NOTES.automatic() : waitingNote || PLAN_NOTES.asked()]
    : reveal ? (design ? ['Design ready', 'The design is ready.', waitingNote] : ['Plan ready', 'The plan is ready.', waitingNote])
    : ['Plan', 'This run has a plan.', waitingNote];
  bar.classList.toggle('is-planning', planning);
  bar.setAttribute('aria-label', name);
  bar.querySelector('.status-spinner').hidden = !planning;
  // A live region: writing the same words again could read them out again.
  for (const [part, text] of [['.chat-plan-say', say], ['.chat-plan-note', note]]) {
    const node = bar.querySelector(part);
    if (node.textContent !== text) node.textContent = text;
  }
  const button = bar.querySelector('orc-button');
  button.hidden = planning;
  button.setAttribute('variant', reveal ? 'primary' : 'ghost');
}

function chatPlanTarget(run) {
  if (!run) return null;
  const meta = revealedMeta(run);
  if (isPlanRevealPending(meta)) return { kind: 'reveal', source: 'planning' };
  if (!isPlanReady(meta)) return null;
  if (isPlanningComplete(meta)) return { kind: 'tab', source: 'planning', hash: `${encodeURIComponent(run.id)}/${PLANNING_PAGE}` };
  if ((run.files || []).some(file => file.path === 'plan.html')) {
    return { kind: 'tab', source: 'plan-page', hash: `${encodeURIComponent(run.id)}/plan.html` };
  }
  return null;
}


// Redraws the done bar's push split button only when what it shows changed,
// so an open menu survives the poll's repaints.
function syncDonePush(host, state) {
  host.hidden = !state;
  const signature = state ? JSON.stringify([state.label, state.choice ?? null, state.choosable, state.disabled, globalThis.ORC_PR_PUSH_ACTION ?? null]) : '';
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;
  host.innerHTML = !state ? ''
    : state.choosable ? pushSplitHtml({ label: state.label, choice: state.choice, disabled: state.disabled })
      : `<orc-button variant="primary" size="compact" data-chat-action="push"${state.disabled ? ' disabled' : ''}>${esc(state.label)}</orc-button>`;
}

// Draws `runId`'s Chat again if it is the one on screen.
function repaintChat(runId) {
  if (chatMounted(runId)) renderChat();
}

// Sends a review round's approved push or replies. A v4 run's go straight to
// orc-pr: the request holds until GitHub has both, and the server leaves what
// happened, pushed or failed, as a card in the PR's card at the foot of Chat
// (chat-pr-card.js), which the next poll brings in. Any other run's agent is
// asked with `message`. The round's card says it is under way from the press.
// Returns `error`, why Orc refused; `notice`, what failed after the push had
// landed; or `asked`, once the agent has the request.
async function sendRound(run, session, { action, body, message, label, before }) {
  const meta = run.meta || {};
  const { commit } = meta.prFeedback || {};
  const inRound = action === 'pr-push' ? prPushPending(meta) : prRepliesPending(meta);
  const direct = inRound && commit && meta.lifecycleVersion === 4 && !meta.delivery
    && !(meta.repositories?.length > 1 || meta.prUrls?.length > 1);
  session.sending = true;
  session.pushing = action === 'pr-push';
  if (inRound) notePrRoundPush(run, 'sending', body);
  repaintChat(run.id);
  let reply = { error: (inRound && await savePrRoundEdits(run)) || await before?.() };
  if (!reply.error && direct) {
    reply = await postPress(run.id, 'send-answers', { action, feedbackCommit: commit, ...body });
    if (chatMounted(run.id)) schedulePoll(0);
  } else if (!reply.error) {
    // From here the message in the conversation says it instead.
    session.pushing = false;
    reply = { error: await postChat(run.id, session, message, label, { quiet: true }) };
    // The card keeps Pushing… until the run shows its agent at work on it.
    if (!reply.error) await refresh({ force: true });
  }
  const { error = '', reviewRequestError } = reply;
  if (inRound) notePrRoundPush(run, error ? 'failed' : direct ? 'done' : 'asked', { error });
  session.sending = session.pushing = false;
  // The refreshed run lets the round's card go once its push is out.
  if (direct && !error) await refresh({ force: true });
  repaintChat(run.id);
  return { error, asked: !direct && !error,
    notice: reviewRequestError ? `Pushed, but ${reviewRequestName()} was not asked: ${reviewRequestError}` : '' };
}

// One press of a push button: the done bar's, the round card's, or the one on
// the pop-up that says the fixes are ready (review-prompts.js). `choice` is
// the one picked from its menu, if any, else the Settings default. Returns
// what sendRound does.
export async function pushToPr(run, choice, from = 'Chat') {
  const session = sessionFor(run.id);
  if (session.sending || session.prBodyUpdating) return { error: 'Orc is still sending your last press on this run. Try again in a moment.' };
  const meta = run.meta || {};
  const { label, postReplies, requestReview } = prPushButton(meta, choice);
  trackUsage('chat.push', `${from} › ${label}`, { postReplies, requestReview, body: prBodyPending(meta), picked: !!choice });
  const result = await sendRound(run, session, {
    action: 'pr-push', body: { postReplies, requestReview }, message: prPushRequest(run.id, meta, choice), label,
    // A locally edited description has its own explicit publish action.
    before: prBodyPending(meta) && !meta.prBody.userAuthored && !meta.prBody.conflict ? () => updatePrBody(run, session) : undefined,
  });
  // The pick lasts until its push goes out.
  if (!result.error) setPushPick(run.id);
  return result;
}

// Says how a push or its replies went beside the message box, unless the
// round's own card is there to say it.
function sayRoundResult(run, session, { error, notice }) {
  if (notice || (error && !prRoundCardPending(run))) setStatus(session, notice || error, 'error');
}

// A press on the checks card is answered with the checks as they are now.
function showChecks(runId, session, checks) {
  session.data.checks = checks;
  if (chatMounted(runId)) renderChat();
  reflectRunChange(runId);
}

export async function decideCheck(runId, decision) {
  const { checks, error } = await postPress(runId, 'check-decision', decision);
  if (Array.isArray(checks)) showChecks(runId, sessionFor(runId), checks);
  return error;
}

// Sends a press on a card, with what it carries. Returns Orc's reply, with
// `error` in words the card can show when it refused.
async function postPress(runId, action, data) {
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/${action}`, { method: 'POST',
      ...(data ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}) });
    const reply = await response.json().catch(() => null) || {};
    return response.ok ? reply : { ...reply, error: reply.error || 'Orc could not do that. Try again.' };
  } catch {
    return { error: 'Orc did not answer. Try again.' };
  }
}

// Fix it for the tests red on Orc's own main: Orc starts one run for all of
// them, or adds them to the one already fixing main. The place it was pressed
// shows the press at once (`repaint`), then opens that run's Chat, or says why
// there is none. It opens whatever Settings' "When a run starts" says, which is
// about the composer.
async function fixRedMain(runId, session, { repaint, onScreen }) {
  if (session.mainPress?.starting) return;
  trackUsage('chat.fix-main', 'Chat › Fix the tests failing on main');
  session.mainPress = { starting: true };
  repaint();
  const { checks, runId: fixId, error } = await postPress(runId, 'fix-main');
  session.mainPress = error ? { error } : null;
  showChecks(runId, session, checks || session.data.checks);
  repaint();
  if (error || !fixId) return;
  await refresh({ force: true });
  // Someone who has moved to another page meanwhile stays there.
  if (onScreen()) openStartedChat(fixId);
}

// Whether this run's own agent can take work: not once the run is done,
// cancelled, merging or read-only. Review fixes waiting on their push leave the
// phase at done while the PR is still open, so that run can.
const canWorkInRun = (run, mode) => (!isSidebarDone(run.meta || {}, run.files || []) || prPushPending(run.meta || {}))
  && !['cancelled', 'merging', 'merging-to-parent'].includes(run.meta?.status)
  && !isReadOnlyRun(run.meta || {})
  && (mode === 'idle' || mode === 'working');

// Whether the run's agent already has a message that `matches`: sent, queued or
// what its turn is working on.
const agentHasRequest = (session, items, working, matches) =>
  [...session.outbox.filter(entry => ['sent', 'steered'].includes(entry.state)), ...(session.data.queued || [])]
    .some(entry => matches(entry.text)) || (working && !!activeRequest(items, matches));

// Where a run's failed checks can be fixed, for Chat's card and for
// Checks in Pull request, where Chat may not be on screen. `send(text, usage)`
// takes the request to this run's agent, `repaint` redraws the caller and
// `onScreen` says whether the reader is still there. Red failures on an open
// run go back to this run's agent first; on-main failures start a new run
// unless the user picks this one, and finished runs always do.
export function checkFixOptions(run, { working, mode, send, repaint, onScreen }) {
  const runId = run.id;
  mode ??= composerMode(run, null, working, !!launchAttempts.forRun(runId)?.starting);
  return {
    onFixInRun: canWorkInRun(run, mode) ? text => {
      // An earlier press on main's fix no longer says what happened last.
      const session = sessions.get(runId);
      if (session?.mainPress?.error) session.mainPress = null;
      return send(text, ['chat.fix-checks', 'Chat › Fix failed checks']);
    } : null,
    // A new run is noted on the checks it fixes so they show it until it merges.
    onFixInNewRun: (text, checkIds) => {
      trackUsage('chat.fix-checks-new-run', 'Chat › Fix failed checks in a new run');
      forkIntoComposer(runId, text, { runId, checkIds });
    },
    // Confirming a flagged related build tracks it on the check just like Fix it.
    onLinkFixRun: async links => {
      trackUsage('chat.link-check-fix-run', 'Chat › Track existing fix run for failed check');
      const { checks } = await postPress(runId, 'check-fix', { links });
      // A refusal is settled by the next poll.
      if (Array.isArray(checks)) showChecks(runId, sessionFor(runId), checks);
    },
    onFixMain: () => fixRedMain(runId, sessionFor(runId), { repaint, onScreen }),
    mainPress: sessions.get(runId)?.mainPress || null,
  };
}

// Point at main for a stacked PR whose parent has landed: Orc moves it on
// GitHub. The row shows the press at once, and goes once the PR has moved.
async function pointAtMain(runId, session, url) {
  if (session.pointing?.pending) return;
  trackUsage('chat.point-at-main', 'Chat › Point the PR at main');
  session.pointing = { pending: true };
  renderChat();
  const { error } = await postPress(runId, 'point-at-main');
  if (!error) {
    rereadPullRequest(url);
    await refresh({ force: true });
  }
  session.pointing = error ? { error } : null;
  if (chatMounted(runId)) renderChat();
}

// Update from main on the PR card: Orc merges the PR's base into the branch
// and pushes it, or hands a real conflict to this run's agent (ui/serve.py
// update_from_base). The row shows the press at once.
async function updateFromBase(run, session, button) {
  if (session.updatingBase?.pending) return;
  // A click leaves a button unfocused in WebKit, and a repaint keeps focus
  // only where it already is.
  button.focus({ preventScroll: true });
  const meta = run.meta || {};
  const blocker = updatePress(meta, { unpushed: prHasUnpushedCommits(meta), sending: session.sending })?.blocker;
  session.updatingBase = blocker ? { error: blocker } : { pending: true };
  repaintChat(run.id);
  if (blocker) return;
  trackUsage('chat.update-from-base', 'Chat › Update the PR from main');
  const { error, state, files } = await postPress(run.id, 'update-from-base');
  // Once the branch holds its base, the row goes before GitHub is read again.
  rereadPullRequest(button.dataset.prUrl, error || state === 'conflicted' ? {} : { base: null });
  if (!error) {
    await refresh({ force: true });
    announce(state === 'conflicted' ? `The agent is fixing conflicts in ${plural(files.length, 'file', 'files')}`
      : state === 'push-failed' ? 'The branch is updated, but the push failed' : 'The branch is up to date');
    if (chatMounted(run.id)) schedulePoll(0);
  }
  session.updatingBase = error ? { error } : null;
  repaintChat(run.id);
}

// Update PR body: Orc puts pr-body.md and its screenshots on the open PR
// itself, with no agent turn, bound to the digest the bar showed. Chat's
// PR body updated card confirms it. Returns why it failed, or ''.
export function prUpdateState(id) {
  const session = sessionFor(id);
  return { busy: !!session.prBodyUpdating, error: session.prBodyUpdateError || '' };
}

export async function updatePrBody(run, session = sessionFor(run.id)) {
  if (session.prBodyUpdating) return 'An update is already in progress.';
  const notify = () => {
    repaintChat(run.id);
    document.dispatchEvent(new CustomEvent('orc:pr-body-update', { detail: run.id }));
  };
  session.prBodyUpdating = true;
  session.prBodyUpdateError = '';
  notify();
  try {
    const { error = '' } = await postPress(run.id, 'pr-body-update', { digest: run.meta?.prBody?.digest });
    session.prBodyUpdateError = error;
    if (!error) {
      announce('PR body updated');
      if (chatMounted(run.id)) schedulePoll(0);
    }
    await refresh({ force: true });
    return error;
  } finally {
    session.prBodyUpdating = false;
    notify();
  }
}

function conflictWaitingHtml(meta) {
  const blocker = meta?.mergeWaitingOn;
  const title = typeof blocker?.title === 'string' ? blocker.title.trim() : '';
  const runId = typeof blocker?.runId === 'string' ? blocker.runId.trim() : '';
  if (title && runId) {
    return `Waiting on <a href="#${encodeURIComponent(runId)}">${esc(title)}</a> to finish merging. Orc resolves merge conflicts automatically once it lands.`;
  }
  return esc(conflictResolutionWaitingText(meta));
}

// The index of the first row to draw. The window is cut when the Chat opens
// on a conversation it has read, and again while the reader follows the
// latest work, where rows leaving the top go unseen. It never moves under a
// reader who has scrolled up; only "Show earlier messages" walks it back.
// A build paired with its plan opens its Chat on the plan's conversation,
// read once from the plan run: replies go to the build from Start work on.
// The plan's items stay apart from the build's, which drive working, the
// outbox and what has been read.
function pairedPlanPart(session, run) {
  const plan = pairedPlanOf(run, runs);
  if (!plan) return null;
  if (session.planPart?.runId !== plan.id) {
    session.planPart = { runId: plan.id, items: new Map(), order: [], loaded: false, loading: false, supported: true, retryAt: 0, failures: 0 };
  }
  const part = session.planPart;
  if (!part.loaded && !part.loading && Date.now() >= part.retryAt) loadPlanPart(session.runId, part);
  return { plan, part };
}

async function loadPlanPart(buildId, part) {
  part.loading = true;
  let cursor = null;
  let complete = false;
  try {
    // A long conversation comes in pages; the plan's is finished, so all of it.
    for (let page = 0; page < 50; page++) {
      const query = cursor ? `?since=${encodeURIComponent(cursor)}` : '';
      const response = await fetch(`/api/runs/${encodeURIComponent(part.runId)}/chat${query}`, { cache: 'no-store' });
      if (!response.ok) break;
      const data = await response.json();
      part.supported = data.supported !== false;
      part.autoMergeChanges = data.autoMergeChanges || [];
      if (data.reset || data.items?.length) part.orderedItems = null;
      if (data.reset) {
        part.items.clear();
        part.order = [];
      }
      for (const item of data.items || []) {
        if (!item?.id) continue;
        if (!part.items.has(item.id)) part.order.push(item.id);
        part.items.set(item.id, item);
      }
      cursor = data.cursor || null;
      if (data.more !== true || !cursor) {
        complete = true;
        break;
      }
    }
  } catch { /* the build's own conversation still shows, below the divider */ }
  part.loading = false;
  // A read that broke off, such as while Orc restarts, is tried again on a
  // later render, waiting longer each time.
  part.loaded = complete;
  part.failures = complete ? 0 : part.failures + 1;
  part.retryAt = complete ? 0 : Date.now() + Math.min(60000, 2000 * 2 ** part.failures);
  if (chatMounted(buildId)) renderChat();
}

function firstShownRow(session, rows) {
  // A link to one message reaches rows above the window, as Find does.
  const linked = linkedMessage(session);
  if (linked && session.revealedMessage !== linked
    && (session.items.has(linked) || session.planPart?.items.has(linked))) session.wholeChat = true;
  if (session.wholeChat || !session.loaded) return 0;
  let start = session.shownFrom === null ? 0
    : session.shownFrom === undefined ? -1 : rows.findIndex(row => row.id === session.shownFrom);
  if (start === -1 || (session.follow && rows.length - start > ROWS_SHOWN * 2)) start = windowStart(rows, ROWS_SHOWN);
  if (session.showEarlier) start = windowStart(rows, ROWS_EARLIER, start);
  session.showEarlier = false;
  session.shownFrom = start ? rows[start].id : null;
  return start;
}

function showWholeChat() {
  if (!chatOnScreen() || mounted.session.wholeChat) return;
  mounted.session.wholeChat = true;
  renderChat();
}
document.addEventListener('orc:content-find', showWholeChat);

function showEarlier() {
  const { session, root, scroller } = mounted;
  session.showEarlier = true;
  cancelChatGlide();
  session.follow = false;   // new rows above must not yank the view to the end
  renderChat({ syncScroll: false });
  syncLastTop(scroller);
  syncChatJump();
  // With nothing left to show the button is gone, and focus with it.
  if (!root.querySelector('.chat-row-earlier')) {
    const first = root.querySelector('.chat-rows > *');
    if (first) {
      first.tabIndex = -1;
      first.focus({ preventScroll: true });
    }
  }
  announce('Showing earlier messages');
}

// A line for something this run did because the user asked for it here, with
// what can be done about it now. `mark` is clock while its outcome is unknown,
// and error when it did not happen.
function receiptRowHtml({ text, actions, detail, at, mark = 'check' }) {
  return `<div class="chat-row chat-row-setting-change"><div class="chat-setting-change">`
    + `<span class="chat-setting-change-mark"${mark === 'check' ? '' : ' data-quiet'} aria-hidden="true">${ICONS[mark]}</span>`
    + `<span class="chat-setting-change-text">${text}</span>`
    + (actions ? `<span class="chat-setting-actions">${actions}</span>` : '')
    + (detail ? `<div class="chat-setting-detail">${detail}</div>` : '')
    + `</div>${gutterTimeHtml(at)}</div>`;
}

// Undo, or that it was undone. The button's `action` finds the line by the ID it holds under `name`.
function receiptUndoHtml(row, action, name) {
  return row.item.undoneAt
    ? '<span class="chat-setting-undone">Undone</span>'
    : `<button type="button" class="chat-action chat-setting-undo" data-chat-action="${action}" data-${name}="${esc(row.item.id)}" data-focus-key="${esc(row.id)}">Undo</button>`;
}

function addedAutomationRowHtml(row) {
  const { item } = row;
  return receiptRowHtml({ ...addedReceipt(item), at: item.at,
    actions: item.undo || item.undoneAt ? receiptUndoHtml(row, 'undo-automation', 'added') : '' });
}

// A setting this run changed, with Undo. A saved Live dev server or Deploy after
// merge command also has Edit, which opens the project's settings, and shows
// the saved command underneath.
function settingChangeRowHtml(row) {
  const item = row.item;
  const devServer = item.key === 'devServer' && typeof item.project === 'string';
  const deployCommand = item.key === 'deployCommand' && typeof item.project === 'string';
  const liveDeployment = item.key === 'liveDeployment' && typeof item.project === 'string';
  const editAction = devServer ? 'edit-dev-server' : (deployCommand ? 'edit-deploy-command' : (liveDeployment ? 'edit-live-deployment' : ''));
  const edit = editAction
    ? `<a class="chat-action chat-setting-edit" href="#settings/project/${esc(encodeURIComponent(item.project))}" data-chat-action="${editAction}" data-project="${esc(item.project)}" data-focus-key="${esc(row.id)}:edit">Edit</a>`
    : '';
  const detail = devServer ? [
    item.command && `<span><code translate="no">${esc(item.command)}</code></span>`,
    item.install && `<span>Install <code translate="no">${esc(item.install)}</code></span>`,
    Array.isArray(item.copy) && item.copy.length && `<span>Copies <code translate="no">${item.copy.map(esc).join('</code>, <code translate="no">')}</code></span>`,
  ].filter(Boolean).join('') : (deployCommand && item.command
    ? `<span><code translate="no">${esc(item.command)}</code></span>`
    : (liveDeployment ? [
      item.liveUrl && `<span>URL <code translate="no">${esc(item.liveUrl)}</code></span>`,
      item.deployEnvironment && `<span>Environment <code translate="no">${esc(item.deployEnvironment)}</code></span>`,
    ].filter(Boolean).join('') : ''));
  const offer = deployCommand && !item.undoneAt && item.deployOffer;
  const prompt = offer ? `<span>${deployOfferText(offer)}</span><span class="chat-setting-actions">
    <button type="button" class="chat-action" data-chat-action="deploy-offer" data-change="${esc(item.id)}" data-decision="deploy">Deploy now</button>
    <button type="button" class="chat-action" data-chat-action="deploy-offer" data-change="${esc(item.id)}" data-decision="skip">Skip</button></span>` : '';
  return receiptRowHtml({ text: esc(item.line || ''), actions: edit + receiptUndoHtml(row, 'undo-setting', 'change'), detail: detail + prompt, at: item.at });
}

// Inline receipt for cross-run control actions (`orc-run`, ui/run_control.py).
// Caller rows link to each target run with Undo where reversible; target rows
// attribute which run acted on this run.
function runActionTextHtml(item) {
  let text = esc(item.line || '');
  if (item.role === 'target' && item.callerRunId) {
    const label = esc(item.callerTitle || item.callerRunId);
    const link = `<a href="#${esc(encodeURIComponent(item.callerRunId))}" data-run-link="named">${label}</a>`;
    if (text.startsWith(label)) return link + text.slice(label.length);
    return `${link}: ${text}`;
  }
  const targets = Array.isArray(item.targets) ? item.targets.filter(t => t?.runId) : [];
  if (!targets.length) return text;
  const links = new Map();
  for (const target of targets) {
    const label = esc(target.title || target.runId);
    if (label && !links.has(label)) {
      links.set(label, `<a href="#${esc(encodeURIComponent(target.runId))}" data-run-link="named">${label}</a>`);
    }
  }
  if (!links.size) return text;
  const labels = [...links.keys()].sort((a, b) => b.length - a.length)
    .map(label => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.replace(new RegExp(labels.join('|'), 'g'), match => links.get(match) || match);
}

function runActionRowHtml(row) {
  const item = row.item;
  // Nobody here asked for what a chat on a linked computer did.
  const detail = item.detail || (item.role === 'target' && item.callerRunId?.startsWith('@') ? 'Asked for in that chat.' : '');
  return receiptRowHtml({ text: runActionTextHtml(item), at: item.at, detail: detail && `<span>${esc(detail)}</span>`,
    mark: { unconfirmed: 'clock', failed: 'error' }[item.state],
    actions: item.reversible || item.undoneAt ? receiptUndoHtml(row, 'undo-run-action', 'run-action') : '' });
}

// Starts a review round with `send`, unless a round or a turn is already under
// way (`blocked`). The button pressed, which `id` names on the PR's card, says
// Starting… until Orc has it, and the card says why when Orc refuses.
async function startReviewRound(run, id, send, blocker = prAddressBlocker) {
  const session = sessionFor(run.id);
  const blocked = blocker(run.meta || {}, session.sending);
  if (blocked) return { error: blocked, blocked };
  session.sending = true;
  session.answering = { id };
  repaintChat(run.id);
  const result = await send(session);
  session.sending = false;
  session.answering = result.error ? { id, error: result.error } : null;
  repaintChat(run.id);
  return result;
}

// One press of Address feedback or Fix everything, on a review's card here or
// on the pop-up that brings its buttons over another run (review-prompts.js).
// `item` is the review's card and `choice` the way to answer it. Returns why
// Orc refused as `error`.
export function answerReview(run, item, choice, from = 'Chat') {
  return startReviewRound(run, item.id, async session => {
    // The pop-up's copy carries the links alone, Chat's the comments themselves.
    const asked = item.comments && !item.links ? { ...item, links: item.comments.map(comment => comment.url) } : item;
    const error = await postChat(run.id, session, prAddressRequest(asked, choice.value), undefined, { quiet: true });
    if (error) return { error };
    trackUsage('chat.address-feedback', `${from} › ${choice.label}`, { kind: item.kind, choice: choice.value });
    // The way used last is the one the button offers next time.
    setAddressChoice(choice.value);
    const card = session.data.prUpdates?.find(entry => entry.id === item.id);
    if (card) card.address = false;
    // The host forgets the button too; if that fails, the next round's card
    // still offers it, and nothing more.
    postPress(run.id, 'pr-update-addressed', { id: item.id });
    return {};
    // Only people's comments join a round that waits for its push.
  }, item.comments ? prAddressBlocker : prRoundBlocker);
}

async function addressFeedback(run, session, button) {
  const item = session.data.prUpdates?.find(entry => entry.id === button.dataset.card);
  if (!item?.address) return;
  const { blocked } = await answerReview(run, item, prAddressChoice(button.dataset.addressChoice));
  if (blocked) showToast(blocked);
}

// Address suggestions starts a review round on the ticked optional
// suggestions of a passing review, under the same rules as Address feedback.
// Once sent, those are marked Sent, so they are not asked twice; the button
// stays while any are left.
async function addressSuggestions(run, button) {
  const { who, number, prUrl, links, suggestions, picked } = button.dataset;
  const indexes = (picked || '').split(' ').filter(Boolean).map(Number);
  if (!indexes.length) { showToast(button.title); return; }
  const text = prSuggestionsRequest({ who, number, prUrl, links: (links || '').split(' ').filter(Boolean) });
  const { blocked } = await startReviewRound(run, suggestions, async session => {
    const error = await postChat(run.id, session, text, undefined, { quiet: true });
    if (error) return { error };
    trackUsage('chat.address-suggestions', 'Chat › Address suggestions');
    markSuggestionsSent(suggestions, indexes);
    return {};
  }, prRoundBlocker);
  if (blocked) showToast(blocked);
}

// The Slack row of a PR card (chat-slack-ask.js): its post, what Ask for
// review offers, and the open form's draft.
function slackCard(status, context) {
  const post = slackPostFor(status.url, context.slackPosts);
  const done = status.state === 'merged' || status.state === 'closed';
  return { post, offer: post || done ? null : slackOffer(status.url, context.slackRepaint),
    draft: slackDraft(status.url), canAsk: context.canSwitch };
}

const slackAskSection = node => node?.closest?.('[data-slack-ask]') || null;

function slackAskAction(action, button) {
  const url = button.dataset.prUrl;
  const card = button.closest('.chat-row-pr-card')?.dataset.pr || '';
  if (action === 'slack-ask') {
    openSlackAsk(url, slackOffer(url));
    trackUsage('chat.slack-ask', 'Chat › Ask for review in Slack');
    renderChat();
    focusSlackEditor(url);
    return;
  }
  const section = slackAskSection(button);
  const draft = slackDraft(url);
  if (!section || !draft) return;
  if (action === 'slack-ask-cancel') {
    closeSlackAsk(url);
    renderChat();
    chatList()?.querySelector(`[data-pr="${CSS.escape(card)}"] [data-chat-action="slack-ask"]`)?.focus({ preventScroll: true });
    return;
  }
  if (action === 'slack-ask-edit-label' || action === 'slack-ask-label') {
    if (draft.sending) return;
    if (action === 'slack-ask-label') draft.override = button.dataset.label;
    draft.editLabel = action === 'slack-ask-edit-label' && !draft.editLabel;
    renderChat();
    chatList()?.querySelector(`[data-pr="${CSS.escape(card)}"] [data-chat-action="slack-ask-edit-label"]`)?.focus({ preventScroll: true });
    return;
  }
  if (action === 'slack-ask-pick') {
    draft.editLabel = false;
    if (draft.override) draft.override = null;
    draft.route = draft.routes?.find(route => route.team === button.dataset.team);
    draft.channel = button.dataset.channel;
    section.querySelector('[data-slack-channel]').value = `#${draft.channel}`;
    renderChat();
    return;
  }
  if (action === 'slack-ask-mention') { pickSlackMention(section.querySelector('[data-slack-editor]'), Number(button.dataset.index)); return; }
  if (action === 'slack-ask-link') { finishSlackLink(section, draft); return; }
  if (action === 'slack-ask-post') postSlackAsk(url, section, draft);
}

const chatList = () => mounted?.list || null;

function focusSlackEditor(url) {
  const editor = chatList()?.querySelector(`[data-slack-editor="${CSS.escape(url)}"]`);
  if (!editor) return;
  editor.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  document.getSelection().removeAllRanges();
  document.getSelection().addRange(range);
}

// ⌘⇧U or the link button with text selected: a field for the address, which
// links the selection kept from before it took focus.
function startSlackLink(editor) {
  const url = editor.dataset.slackEditor;
  const draft = slackDraft(url);
  if (!draft) return;
  draft.linking = { range: saveSelection(editor), url: '' };
  renderChat();
  chatList()?.querySelector(`[data-slack-link-url="${CSS.escape(url)}"]`)?.focus({ preventScroll: true });
}

function finishSlackLink(section, draft) {
  const field = section.querySelector('[data-slack-link-url]');
  const editor = section.querySelector('[data-slack-editor]');
  const address = field?.value.trim() || '';
  const range = draft.linking?.range;
  draft.linking = null;
  restoreSelection(editor, range);
  if (address) linkSelection(editor, /^[a-z]+:/i.test(address) ? address : `https://${address}`);
  renderChat();
  editor.focus({ preventScroll: true });
}

// The @ list (chat-slack-ask.js): typing @ and the start of a name searches
// Slack's people, and picking one puts a mention in the box. Its state lives
// on the draft so a redraw keeps it open.
let mentionTimer = 0;

// The box is kept live across redraws, so its own attributes follow the list.
function syncMentionAria(editor) {
  const option = editor.closest('.chat-pr-ask-box')?.querySelector('[data-slack-people] [role="option"][aria-selected="true"]');
  if (option) editor.setAttribute('aria-activedescendant', option.id);
  else editor.removeAttribute('aria-activedescendant');
}

function closeSlackMention(editor, draft) {
  clearTimeout(mentionTimer);
  if (!draft?.mention) return;
  draft.mention = null;
  renderChat();
  syncMentionAria(editor);
}

function updateSlackMention(editor) {
  const url = editor.dataset.slackEditor;
  const draft = slackDraft(url);
  if (!draft) return;
  const query = mentionQuery(editor);
  const dismissed = draft.mentionDismissed;
  if (!query || (dismissed?.node === query.node && dismissed.start === query.start)) {
    closeSlackMention(editor, draft);
    return;
  }
  if (draft.mention?.term === query.term) { placeSlackMention(editor); return; }
  // While Slack is asked, only the people already found who still match stay
  // on the list, so Enter never picks someone the new letters ruled out.
  const term = query.term.toLowerCase();
  const kept = (draft.mention?.people || []).filter(person => person.name.toLowerCase().split(/\s+/).some(word => word.startsWith(term)));
  draft.mention = { ...mentionPlace(editor, query), term: query.term, people: kept, active: 0, loading: true, error: '' };
  renderChat();
  syncMentionAria(editor);
  clearTimeout(mentionTimer);
  mentionTimer = setTimeout(async () => {
    const found = await slackPeople(url, query.term);
    if (slackDraft(url) !== draft || draft.mention?.term !== query.term) return;
    draft.mention = { ...draft.mention, ...found, active: 0, loading: false };
    renderChat();
    syncMentionAria(editor);
  }, 200);
}

// The list follows its @ when the box scrolls or the text before it moves.
// It is moved in place, not redrawn, so a scroll never rebuilds the chat.
function placeSlackMention(editor) {
  const draft = slackDraft(editor.dataset.slackEditor);
  const query = draft?.mention && mentionQuery(editor);
  if (!query) return;
  const place = mentionPlace(editor, query);
  Object.assign(draft.mention, place);
  const list = editor.closest('.chat-pr-ask-box')?.querySelector('[data-slack-people]');
  if (!list) return;
  list.style.left = `${place.left}px`;
  list.style.top = `${place.top}px`;
}

function pickSlackMention(editor, index) {
  const draft = editor && slackDraft(editor.dataset.slackEditor);
  const person = draft?.mention?.people?.[index];
  if (!person) return;
  editor.focus({ preventScroll: true });
  if (!insertMention(editor, person)) { closeSlackMention(editor, draft); return; }
  trackUsage('chat.slack-ask-mention', 'Chat › Mention someone in a review ask');
  closeSlackMention(editor, draft);
}

// The box's keys while the @ list is open, and Backspace over a mention.
// True when the key was the list's.
function slackMentionKeydown(event, editor) {
  // keyCode 229: WebKit's Enter that ends an input method's composition.
  if (event.isComposing || event.keyCode === 229 || event.metaKey || event.ctrlKey || event.altKey) return false;
  const draft = slackDraft(editor.dataset.slackEditor);
  if (event.key === 'Backspace' && !event.shiftKey) {
    const mention = mentionBefore(editor);
    if (!mention) return false;
    event.preventDefault();
    mention.remove();
    updateSlackMention(editor);
    return true;
  }
  const open = draft?.mention;
  if (!open) return false;
  const count = open.people?.length || 0;
  if (event.key === 'Escape') {
    const query = mentionQuery(editor);
    draft.mentionDismissed = query && { node: query.node, start: query.start };
  } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count) {
    open.active = (open.active + (event.key === 'ArrowDown' ? 1 : count - 1)) % count;
  } else if ((event.key === 'Enter' || event.key === 'Tab') && count && !event.shiftKey) {
    event.preventDefault();
    event.stopPropagation();
    pickSlackMention(editor, open.active);
    return true;
  } else {
    return false;
  }
  event.preventDefault();
  event.stopPropagation();
  if (event.key === 'Escape') closeSlackMention(editor, draft);
  else { renderChat(); syncMentionAria(editor); }
  return true;
}

async function postSlackAsk(url, section, draft) {
  if (draft.sending) return;
  const card = section.closest('[data-pr]')?.dataset.pr || '';
  const channel = channelOf(section.querySelector('[data-slack-channel]').value);
  const editor = section.querySelector('[data-slack-editor]');
  const text = slackMarkdown(editor);
  draft.channel = channel;
  // Kept so a box drawn again, if the form ever is, starts from what was typed.
  draft.html = editor.innerHTML;
  draft.error = !SLACK_CHANNEL_RE.test(channel) ? 'Pick a Slack channel, such as review-requests.'
    : !text ? 'Write a message to post.' : '';
  if (draft.error) { renderChat(); return; }
  draft.sending = true;
  renderChat();
  trackUsage('chat.slack-ask-post', 'Chat › Post review ask to Slack');
  const { error } = await postReviewAsk(url, channel, text, draft.route, draft.head, draft.override);
  draft.sending = false;
  // Cancelled, or cancelled and opened again, while it was sending.
  const current = slackDraft(url) === draft;
  if (error) {
    draft.error = error;
    renderChat();
    if (current) slackAskSection(chatList()?.querySelector(`[data-slack-editor="${CSS.escape(url)}"]`))
      ?.querySelector('[data-chat-action="slack-ask-post"]')?.focus({ preventScroll: true });
    return;
  }
  if (current) closeSlackAsk(url);
  renderChat();
  announce(`Posted to #${channel}`);
  if (current) chatList()?.querySelector(`[data-pr="${CSS.escape(card)}"] .chat-pr-facet[data-facet="slack"] a.chat-pr-link`)
    ?.focus({ preventScroll: true });
}

// A failed push's Dismiss hides its card now and tells the host, which keeps
// it hidden after a reload. If that fails the card comes back and says why.
async function dismissPushCard(runId, session, button) {
  // Each poll brings a new list, so the card is looked up in the one there now.
  const cards = () => (session.data.prUpdates ??= []);
  const index = cards().findIndex(entry => entry.id === button.dataset.card);
  if (index < 0) return;
  const card = cards()[index];
  const shown = () => cards().some(entry => entry.id === card.id);
  const show = () => { if (!shown()) cards().splice(Math.min(index, cards().length), 0, card); };
  const save = async change => {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/pr-update-dismissed`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: card.id, ...change }),
    }).catch(() => null);
    return response?.ok ? 200 : response?.status || 0;
  };
  const dismiss = async () => {
    session.data.prUpdates = cards().filter(entry => entry.id !== card.id);
    if (chatMounted(runId)) renderChat();
    if ([200, 404].includes(await save())) return null;
    show();
    if (chatMounted(runId)) renderChat();
    return { message: 'Could not dismiss that failed push. Try again.' };
  };
  trackUsage('chat.dismiss-push', 'Chat › Dismiss failed push');
  const dismissing = dismiss();
  const offer = offerChatUndo({ key: `push:${runId}:${card.id}`, runId, title: 'Dismissed the failed push', back: 'The failed push is back',
    stands: () => !shown(), canRedo: shown, again: dismiss,
    restore: async () => {
      await dismissing;
      const status = await save({ undo: true });
      if (status === 404) return { message: 'A later push worked, so that failure stays dismissed.', gone: true };
      if (status !== 200) return { message: 'Could not bring that failed push back. Try again.' };
      show();
      schedulePoll(0);
      return null;
    } });
  const failure = await dismissing;
  if (!failure) return;
  offer.withdraw();
  showToast(failure.message);
}

// A setting this run changed goes back to what it was; the line says Undone.
async function undoChatSetting(runId, button) {
  button.disabled = true;
  const session = sessions.get(runId);
  const entry = session?.data.settingChanges?.find(item => item.id === button.dataset.change);
  try {
    const change = await undoSettingChange(button.dataset.change);
    if (entry) entry.undoneAt = change.undoneAt;
    announce(`${change.label} is back to ${change.fromText}`);
  } catch (error) {
    if (error.status === 409 && entry) entry.undoneAt = entry.undoneAt || new Date().toISOString();
    else showToast(error.message);
    button.disabled = false;
  }
  if (chatMounted(runId)) renderChat();
}

async function undoRunControlAction(runId, button) {
  button.disabled = true;
  const id = button.dataset.runAction;
  const session = sessions.get(runId);
  const entry = session?.data.runActions?.find(item => item.id === id);
  try {
    const res = await fetch('/api/run-control/undo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(body.error || 'Could not undo that action.'), { status: res.status });
    if (entry) entry.undoneAt = body.action?.undoneAt || new Date().toISOString();
    announce(`Undone: ${entry?.line || 'action'}`);
  } catch (error) {
    if (error.status === 409 && error.message?.includes('already undone') && entry) {
      entry.undoneAt = entry.undoneAt || new Date().toISOString();
    } else {
      showToast(error.message);
    }
    button.disabled = false;
  }
  if (chatMounted(runId)) renderChat();
}

// What this run added to Automations goes again, and the line says what stayed.
async function undoAddedAutomation(runId, button) {
  button.disabled = true;
  const session = sessions.get(runId), id = button.dataset.added;
  try {
    const response = await fetch('/api/automations/chat/undo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, run: runId }) });
    const { added, error } = await response.json().catch(() => ({}));
    if (!added) throw new Error(error || 'Orc could not undo that. Try again.');
    session.data.addedAutomations = session.data.addedAutomations.map(item => item.id === id ? added : item);
    announce(`Removed ${added.title} from Automations${added.vaults.some(vault => vault.stays) ? '. Its vault is still there' : ''}`);
  } catch (error) {
    showToast(error.message);
    button.disabled = false;
  }
  if (chatMounted(runId)) renderChat();
}

function syncDeliveryBar(delivery) {
  if (!mounted) return;
  const { session, scroller } = mounted;
  if (!mounted.glide) recordChatScroll(scroller, session);
  syncComposer();
  syncDeliveryWidth(delivery);
  if (delivery.hasAttribute('data-queue-line')) loadStyle('/chat-pr-merge.css');
  const layoutChanged = syncChatLayout();
  if (session.follow) scrollToEnd(false, { layoutChanged });
  else syncChatJump();
}

// What each run's X put away, on this device only: the version of the done bar,
// and the reply whose suggestions were closed.
const DONE_DISMISSED_KEY = 'orc.chat.doneDismissed';
const OFFERS_CLOSED_KEY = 'orc.chat.offersClosed';

function allPutAway(key) {
  try { return JSON.parse(localStorage.getItem(key)) || {}; } catch { return {}; }
}

const putAway = (key, runId) => allPutAway(key)[runId] || null;

function setPutAway(key, runId, value) {
  const all = allPutAway(key);
  if (value === null) delete all[runId];
  else all[runId] = value;
  // Runs that left the list no longer need their entry.
  for (const id of Object.keys(all)) if (id !== runId && !runs.some(r => r.id === id)) delete all[id];
  try { localStorage.setItem(key, JSON.stringify(all)); } catch {}
}

const REVIEW_ROUND_PROMPT = 'Re-check the PR: review its new commits and the author\'s replies.';
const REVIEW_ROUND_NEWS_MS = 60_000;
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;

// Re-check the PR, over a published PR review's composer, while GitHub has
// new commits, replies from the author or your review requested again since
// its newest round.
// The news as parts, the counts carrying the GitHub page they open.
export function reviewRoundParts(news) {
  if (!news) return [];
  const link = (count, one, many, href) => count > 0 && { text: plural(count, one, many), href: webHref(href) };
  return [news.requested && { text: 'Review requested again' },
    link(news.commits, 'new commit', 'new commits', news.commitsUrl),
    link(news.replies, 'reply', 'replies', news.repliesUrl)].filter(Boolean);
}

function confirmedStepsLeft({ run, session }) {
  return session.checklistKey === checklistKey(run) ? effectiveOpenSteps(run.id, session.data.manualSteps) : null;
}

// Pull request can open before Chat has ever loaded. Use the host's activity then,
// and include a message still being sent when switching tabs mid-turn.
export function doneBarState(run, { working, ready, push = prHasUnpushedCommits(run.meta) } = {}) {
  const { id, meta } = run;
  const session = sessions.get(id);
  const review = isLocalReviewRun(meta) ? reviewOver(meta) : '';
  const awaitingMerge = !review && awaitsPrMerge(meta);
  const body = prBodyPending(meta);
  const busy = session?.sending || (working ?? agentWorking(meta))
    || (chatMounted(id) && session.outbox.length > 0)
    || (hasOpenPullRequest(meta) && meta.deliveryStatus?.checking === true);
  // A new action or another round's verdict brings a dismissed bar back.
  const kind = push ? 'push' : body ? 'body' : review ? `review ${meta.review.round || 1} ${review}` : 'done';
  const transferLocked = Boolean(meta.continuation || meta.continuationImport || meta.continuationStart);
  const hidden = transferLocked || ready || meta.status === 'cancelled' || isQuestionRun(run)
    || !(isLocalReviewRun(meta) ? review : isDone(meta, run.files || [])) || mergeWrappingUp(meta)
    || isSettledByHand(id) || (busy && !session?.pushing)
    // Replies left to post do not hold up Settle once the PR has merged.
    || (prRoundCardPending(run) && !isMerged(meta)) || deployHoldsRun(meta.deploy)
    || (awaitingMerge && kind === 'done') || putAway(DONE_DISMISSED_KEY, id) === kind;
  return { hidden, kind, busy, transferLocked, push, body, review, awaitingMerge };
}

const webHref = value => /^https?:\/\//i.test(value || '') ? value : '';

function renderReviewRound(root, run, session, busy) {
  const row = root.querySelector('.chat-review-round');
  if (!row) return;
  const meta = run.meta || {};
  const open = takesReviewRound(meta);
  const askKey = open ? JSON.stringify([meta.review.resultDigest || '', meta.review.posted?.at || '']) : '';
  const round = session.reviewRound;
  // GitHub is asked again a minute on, as the server's answer is kept that long.
  if (open && (round?.key !== askKey || Date.now() - round.at > REVIEW_ROUND_NEWS_MS)) {
    const asked = session.reviewRound = { key: askKey, at: Date.now(), news: round?.key === askKey ? round.news : null };
    fetch(`/api/runs/${encodeURIComponent(run.id)}/review-round-news`)
      .then(response => response.ok ? response.json() : null)
      .catch(() => null)
      .then(news => {
        if (session.reviewRound !== asked) return;
        asked.news = news;
        if (chatMounted(run.id)) renderChat();
      });
  }
  const parts = open ? reviewRoundParts(session.reviewRound?.news) : [];
  row.hidden = !parts.length || busy;
  const label = row.querySelector('.chat-review-round-news');
  // Rewritten only when the words or an address change, so a focused link stays focused.
  const key = JSON.stringify(parts);
  if (label.dataset.parts === key) return;
  label.dataset.parts = key;
  label.innerHTML = parts.map(part => part.href
    ? `<a href="${esc(part.href)}" target="_blank" rel="noopener noreferrer">${esc(part.text)}</a>` : esc(part.text)).join(' · ');
}

// How long a PR has waited, as the board says it: minutes, hours, then days.
const shortWait = ms => {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  return minutes < 60 ? `${Math.max(1, minutes)}m` : minutes < 1440 ? `${Math.floor(minutes / 60)}h` : `${Math.floor(minutes / 1440)}d`;
};

// Next in this stack, over a posted PR review's composer: the PR in the
// same stack to review next, from the Pull requests board's saved read.
export function nextInStackText(next, now = Date.now()) {
  if (!next?.url) return null;
  const slack = next.slack;
  const by = slack?.byYou ? 'you' : (slack?.by || []).join(', ');
  const waited = Date.parse(next.waitingSince || '');
  const who = slack && slack.state !== 'waiting' && by
    ? `${slack.state === 'approved' ? 'approved' : 'picked up'} by ${by}`
    : Number.isFinite(waited) ? `waiting ${shortWait(now - waited)}` : '';
  return { pr: `#${next.number} ${next.title}`.trim(),
    meta: [next.size > 1 && `${next.position} of ${next.size}`, who].filter(Boolean).join(' · ') };
}

// The review page Review in Orc opens from the Pull requests board.
export const nextInStackHash = next => `#prs/${String(next.repo).split('/').map(encodeURIComponent).join('/')}/${encodeURIComponent(next.number)}/review`;

// The runs reviewing this repository's other PRs. Starting one is news to
// Next in this stack, which skips PRs you already have a review of.
function reviewsBeside(run) {
  const repo = String(run.meta.review.prUrl).replace(/\/pull\/\d+\/?$/i, '/pull/').toLowerCase();
  return runs.filter(other => other.id !== run.id && String(other.meta?.review?.prUrl || '').toLowerCase().startsWith(repo))
    .map(other => other.id).sort();
}

function renderNextInStack(root, run, session, busy) {
  const row = root.querySelector('.chat-next-stack');
  if (!row) return;
  const meta = run.meta || {};
  const open = takesReviewRound(meta) && Boolean(meta.review?.posted);
  const key = open ? JSON.stringify([meta.review.prUrl, meta.review.posted?.at || '', reviewsBeside(run)]) : '';
  const known = session.nextInStack;
  if (open && (known?.key !== key || Date.now() - known.at > REVIEW_ROUND_NEWS_MS)) {
    const asked = session.nextInStack = { key, at: Date.now(), next: known?.key === key ? known.next : null };
    fetch(`/api/runs/${encodeURIComponent(run.id)}/next-in-stack`)
      .then(response => response.ok ? response.json() : null)
      .catch(() => null)
      .then(body => {
        if (session.nextInStack !== asked) return;
        // A failed ask keeps what the last one said for another minute.
        if (body) asked.next = body.next || null;
        if (chatMounted(run.id)) renderChat();
      });
  }
  const next = open ? session.nextInStack?.next : null;
  const text = nextInStackText(next);
  row.hidden = !text || busy;
  if (!text) return;
  row.dataset.href = nextInStackHash(next);
  const pr = row.querySelector('.chat-next-stack-pr');
  if (pr.textContent !== text.pr) { pr.textContent = text.pr; pr.title = text.pr; }
  const label = row.querySelector('.chat-next-stack-meta');
  if (label.textContent !== text.meta) label.textContent = text.meta;
}

// Returns whether the agent is working, which also paces the poll.
function renderChat(options) {
  if (!mounted) return false;
  if (chatPressed()) {
    pressedRender = true;
    return mounted.lastRenderActive;
  }
  const { root, session, run, runId, scroller, list } = mounted;
  const chatHash = `#${encodeURIComponent(runId)}/${CHAT_KEY}`;
  if (location.hash === `${chatHash}?steps`) {
    history.replaceState(history.state, '', chatHash);
    mounted.showSteps = true;
  }
  if (mounted.stackRuns !== runs || mounted.stackChildren !== run.meta?.relationshipChildren) {
    syncStack(root.querySelector('.stack-health'), run);
    mounted.stackRuns = runs;
    mounted.stackChildren = run.meta?.relationshipChildren;
  }
  if (options?.syncScroll !== false && !mounted.glide) recordChatScroll(scroller, session);
  const follow = session.follow;
  // What the reader has in view, read before the cards above the message box
  // repaint: WebKit gives a swapped card no size for one layout pass, which
  // clamps the scroll even when the card keeps its height.
  const anchor = !follow && !mounted.glide && list.children.length > 0
    ? captureScrollAnchor(scroller, list) : null;
  const meta = run.meta || {};
  const delivery = root.querySelector('.chat-delivery');
  const ready = shipActionsAvailable(meta);
  const prOwnsDelivery = prPanelOwnsDelivery(run);
  const reviews = reviewsForRun(runId);
  const latestReview = reviews.at(-1);
  const deliveryKey = shipActionsKey(meta);
  const mergingLabel = chatMergingLabel(meta);
  // A merge that failed back to Ship swaps the Merging… button for the frame.
  if (!mergingLabel && delivery.firstElementChild?.classList.contains('ship-merging')) delivery.replaceChildren();
  if (mergingLabel && !prOwnsDelivery) {
    showMergingButton(delivery, mergingLabel);
  } else if (prOwnsDelivery || !ready || competingAmpPr(meta)) {
    delivery.hidden = true;
    delivery.replaceChildren();
    delivery.removeAttribute('data-queue-notice');
    delivery.removeAttribute('data-queue-line');
    delivery.style.width = '';
  } else if (!delivery.firstChild) {
    const frame = document.createElement('iframe');
    frame.title = 'Ship actions';
    frame.dataset.deliveryKey = deliveryKey;
    frame.src = `/runs/${encodeURIComponent(runId)}/chat-delivery`;
    // A Ship-ready Chat can paint before both the file count and the actions.
    // Lay out the frame at once, then drop its space if the bar came back empty.
    frame.setAttribute('aria-busy', 'true');
    watchDeliveryFrame(frame, delivery, runId, () => {
      frame.removeAttribute('aria-busy');
      delivery.querySelector('.ship-loading')?.remove();
      syncDeliveryBar(delivery);
    });
    let retries = 0;
    frame.addEventListener('load', () => {
      if (frame.contentDocument?.querySelector('#orc-next button, #orc-next orc-split-button') || retries >= 3) return;
      const delay = 1000 * 2 ** retries++;
      setTimeout(() => {
        if (!frame.isConnected || mounted?.runId !== runId || !isShipReady(mounted.run.meta)) return;
        frame.contentWindow?.location.reload();
      }, delay);
    });
    delivery.appendChild(frame);
    delivery.insertAdjacentHTML('beforeend', '<orc-button class="ship-loading late-wait" variant="primary" size="compact" disabled><span class="status-spinner" aria-hidden="true"></span>Loading Ship…</orc-button>');
  } else if (delivery.firstChild.dataset.deliveryKey !== deliveryKey) {
    delivery.firstChild.dataset.deliveryKey = deliveryKey;
    rebuildBar(delivery.firstChild, runId);
  }
  const shipHoldActiveWork = !!meta.shipHold && sessionStatus(meta) === 'running';
  const waitingToResolveConflict = isConflictResolutionPending(meta) && !meta.pendingQuestion && !showsWaitingOnYou(meta);
  // A plain pause shows nothing here: the last reply says what is needed and the sidebar reads Needs input.
  // Only a Ship hold gets a notice, because its reason appears nowhere else.
  const ampReturn = root.querySelector('.chat-amp-return');
  const ampHtml = ampReturnHtml(meta, mounted.view.mode !== 'readonly');
  if (ampReturn._chatHtml !== ampHtml || ampReturn._digest !== meta.gateDigest) {
    ampReturn.innerHTML = ampHtml;
    ampReturn._digest = meta.gateDigest;
    bindAmpChoice(ampReturn, runId, meta);
    ampReturn._chatHtml = ampHtml;
    ampReturn.hidden = !ampHtml;
  }
  const shipHold = root.querySelector('.chat-ship-hold');
  const holdReason = meta.shipHold?.reason ? String(meta.shipHold.reason).replace(/[.\s]+$/, '') : '';
  shipHold.hidden = !holdReason || meta.status !== 'escalated' || waitingToResolveConflict || shipHoldActiveWork;
  const shipHoldText = holdReason
    ? `Not ready to ship: ${holdReason}. Reply here to agree or ask for the change; Ship returns once it is ready again.`
    : '';
  if (shipHold.textContent !== shipHoldText) shipHold.textContent = shipHoldText;
  const secretsHost = root.querySelector('.chat-secrets');
  const checksHost = root.querySelector('.chat-checks');
  const stepsHost = root.querySelector('.chat-steps');
  const prevSecrets = secretsHost.hidden ? 0 : secretsHost.children.length;
  const wasChecksOpen = !checksHost.hidden && !checksHost.hasAttribute('data-folded');
  const wasStepsOpen = !stepsHost.hidden && !stepsHost.hasAttribute('data-folded');
  renderSecretRequests(secretsHost, {
    runId, agent: chatAgentName(meta), requests: session.data.secretRequests || [],
    onSettled: settleChatCard,
  });
  // A finished flashcard's delivery is the card in Calendar, where Open PR would be.
  root.querySelector('.chat-flashcard').hidden = !(calendarAvailable() && flashcardMeeting(meta) && isQuestionRun(run));
  const items = orderedItems(session);
  const launch = launchAttempts.observe(runId, { run, items,
    launch: session.data.launch, startPrompt: session.data.startPrompt });
  const starting = launch.starting;
  const waitingOnBackground = waitingOnBackgroundTasks(meta);
  const liveTurn = meta.route === 'external'
    ? meta.status === 'running' && meta.externalRun?.status === 'working'
    : chatWorking({ items, starting,
      sessionRunning: !waitingOnBackground && sessionStatus(meta) === 'running',
      sessionIdle: waitingOnBackground || (isHeadlessRun(meta) && meta.sessionActivity === 'idle') });
  const working = liveTurn || waitingOnBackground;
  mounted.view = { working, starting, mode: composerMode(run, session, working, starting) };
  // One card per pull request, read again while its checks or review run.
  const { cards: prCards, leftover: looseBuilds } = groupPullRequests(session.data.prUpdates || [], session.data.buildProgress || []);
  const { details: prDetails, confirmed } = followPullRequests(runId, prCards, {
    active: !isMerged(meta) && meta.status !== 'cancelled' && !['closed', 'merged'].includes(meta.prState),
    repaint: () => { if (mounted?.runId === runId) renderChat(); },
  });
  // Settling would strand commits the PR is still missing, so push them first.
  const push = prHasUnpushedCommits(meta);
  // A turn since the refusal may have settled what it named.
  if (working && session.updatingBase?.error) session.updatingBase = null;
  // A review round waiting on its push says it on its own card instead.
  const staleNote = prRoundCardPending(run) ? '' : shotsStaleNote(meta);
  const prCardStatuses = prStatuses(prCards, prDetails, reviewRequestName(), { unpushed: prUnpushedText(meta), meta, move: session.pointing, shotsStale: staleNote,
    update: updatePress(meta, { unpushed: push, last: session.updatingBase,
      sending: session.sending || session.outbox.length > 0 || (session.data.queued || []).length > 0 }) });
  const bannerWaiting = syncBannerExtensions(prCardStatuses, items);
  const waitingOnYou = !!meta.pendingQuestion || (session.data.secretRequests || []).length > 0 || bannerWaiting;
  const planTarget = chatPlanTarget(run);
  const planning = !planTarget && chatPlanning(run, { working,
    waitingOnYou: waitingOnYou || launch.state === 'needs-trust' });
  syncPlanBar(root.querySelector('.chat-plan-bar'), planTarget, planning, {
    automatic: !!session.planStarters?.size, ships: !!session.planShippers?.size,
  }, meta);
  // At Ship one card at most stands open above the line the rest fold onto: a
  // failed check first, then the steps. Chat shows failed checks only once the
  // run reaches Ship (or after), never during Build or Verify, since the agent
  // may still fix them before Ship and the Pull request panel lists them all.
  // The steps card's buttons outlive this render, so they fold the checks as
  // they are then.
  // A merging run keeps the Ship line, its Merging… button where Merge sat.
  const shipLine = ready || !!mergingLabel;
  root.querySelector('.chat-steps-row').toggleAttribute('data-ship', shipLine);
  // Steps for the user wait until they are due, unless a refused settle asked
  // for them, after which they stay through the ticks that clear its warning.
  if (stepsWarningShown(runId)) mounted.stepsAsked = true;
  // View steps must wait for the listing it came from. Even the same count
  // can refer to a different set of actions in a saved conversation.
  const confirmedSteps = confirmedStepsLeft(mounted);
  const stepsLeft = confirmedSteps ?? (openManualSteps(meta) || null);
  if (confirmedSteps === 0) mounted.showSteps = false;
  const waitingForSteps = mounted.showSteps && confirmedSteps === null;
  const steps = !waitingForSteps && (manualStepsDue(meta, run.files || []) || mounted.stepsAsked)
    ? session.data.manualSteps || [] : [];
  const canFixInRun = canWorkInRun(run, mounted.view.mode);
  // An answered question's Chat still takes a reply, so its offers stand.
  const canOffer = !isSettledByHand(runId) && ['idle', 'answered'].includes(mounted.view.mode) && (canFixInRun || isQuestionRun(run));
  // A follow-up can go to this run's agent while the run is open, or once
  // merged when the host says it can reopen in place.
  const canFixHere = !isSettledByHand(runId) && (canFixInRun
    || (session.data.fixHere && ['idle', 'answered', 'working'].includes(mounted.view.mode)));
  // Steps due now can go to any agent that takes a message.
  const canDoSteps = !ready && !isSettledByHand(runId) && !isReadOnlyRun(meta)
    && !['cancelled', 'merging', 'merging-to-parent'].includes(meta.status)
    && ['idle', 'answered', 'working'].includes(mounted.view.mode);
  const doingSteps = agentHasRequest(session, items, working, isDoStepsRequest);
  const checks = session.data.checks || [];
  const showChecks = chatChecksReady(meta, run.files || []);
  const hasLinear = checks.some(check => check?.linearFindings?.length);
  if ((!showChecks && !hasLinear) || !checks.length) {
    checksHost.hidden = true;
    delete checksHost.dataset.folded;
    delete checksHost.dataset.signature;
    checksHost.replaceChildren();
    mounted.checksCard = { open: false, fold() {} };
  } else if (runChecksMod) {
    mounted.checksCard = runChecksMod.renderChecksCard(checksHost, { runId, checks, working,
      show: showChecks, mergeQueued: meta.mergeQueued,
      onToggle: renderChat,
      onHid: (check, step) => offerChatUndo({ key: `check:${runId}:${check.id || check.label}`, runId,
        title: `Hid the check “${check.label}”`, back: `The check “${check.label}” is back`, ...step }),
      onAfterFold: () => {
        recordChatScroll(scroller, session);
        const layoutChanged = syncChatLayout({ gutter: false });
        if (session.follow) scrollToEnd(false, { layoutChanged });
        else syncChatJump();
        if (!checksHost.hidden && !checksHost.hasAttribute('data-folded')) revealOpenedCard(root, checksHost);
      },
      ...checkFixOptions(run, { mode: mounted.view.mode, repaint: renderChat, onScreen: () => chatMounted(runId),
        send: (text, usage) => sendButtonMessage(runId, session, text, usage) }) });
  } else {
    mounted.checksCard = { open: false, fold() {} };
    loadRunChecks().then(() => {
      if (mounted?.runId === runId && checksHost.isConnected) renderChat();
    }).catch(() => {});
  }
  if (!steps.length) {
    stepsHost.hidden = true;
    delete stepsHost.dataset.folded;
    delete stepsHost.dataset.signature;
    stepsHost.replaceChildren();
  } else {
    const stepProps = {
      runId, agent: chatAgentName(meta), steps, beforeDelivery: ready,
      covered: ready && mounted.checksCard.open,
      onUncover: () => mounted.checksCard.fold(), onToggle: renderChat,
      onStartRun: step => {
        trackUsage('chat.start-follow-up', 'Chat › Start a follow-up run');
        forkIntoComposer(runId, `Follow-up: ${step.task}`, { runId, stepId: step.id });
      },
      onFixHere: canFixHere ? step => sendCardMessage(runId, session, fixHereRequest(step),
        ['chat.fix-follow-up-here', 'Chat › Fix a follow-up here']) : null,
      onDoSteps: canDoSteps ? list => sendCardMessage(runId, session, doStepsRequest(list),
        ['chat.do-steps', 'Chat › Do these steps for me']) : null,
      doing: doingSteps,
      onClosed: (step, { reopen, close, isOpen }) => offerChatUndo({ key: `step:${runId}:${step.id}`, runId, title: `Closed “${step.title}”`,
        back: `“${step.title}” is back`, restore: reopen, again: close, canRedo: isOpen }),
      onChanged: ({ steps, token }) => {
        if (steps) session.data.manualSteps = steps;
        if (!effectiveOpenSteps(runId, session.data.manualSteps)) clearRunWarning(runId, { kind: 'steps' });
        reflectRunChange(runId);
        if (token != null) {
          refresh({ force: true }).finally(() => releaseManualStepsHold(runId, token));
        }
      },
    };
    if (manualStepsMod) {
      manualStepsMod.renderManualSteps(stepsHost, stepProps);
      if (mounted.showSteps) {
        const toggle = stepsHost.querySelector('.chat-steps-card[data-state="open"]:not([inert]) .chat-steps-toggle');
        if (toggle?.getAttribute('aria-expanded') === 'true') {
          mounted.showSteps = false;
          toggle.focus({ preventScroll: true });
        } else {
          // Opening the card calls renderChat again with its new toggle.
          toggle?.click();
        }
      }
    } else {
      const placeholder = manualStepsCard(runId, steps, stepProps).html();
      stepsHost.hidden = !placeholder;
      stepsHost.toggleAttribute('data-folded', !!placeholder);
      stepsHost.innerHTML = placeholder;
      loadManualSteps().then(() => {
        if (mounted?.runId === runId && stepsHost.isConnected) renderChat();
      }).catch(() => { if (!manualStepsMod) stepsHost.hidden = true; });
    }
  }
  const repaintCard = () => { if (mounted?.runId === runId) renderChat(); };
  const currentDeploy = chatDeployment(meta.deploy, session.data.deploy);
  // A follow-up on a landed build doesn't invalidate its saved evidence.
  const landed = isMerged(meta) || meta.broughtToMainAt;
  const resultBusy = !landed && (working || starting || waitingOnYou);
  const hasResult = syncChatOutcome(mounted, resultBusy, repaintCard, stepsLeft, confirmed, currentDeploy);
  const { resultRow, done } = mounted;
  for (const status of prCardStatuses) {
    if (status.merge) status.mergeOffer = mergeOffer(status.url, status.merge.head, repaintCard);
    if (status.comments && !commentStylesReady(repaintCard)) status.comments = null;
    // The Pull request panel's Zerohands chip asked for this review opened.
    if (session.showReviewOf === status.url) {
      session.showReviewOf = null;
      session.expanded.add(`pr-review:${status.key}`);
      session.expanded.delete(`pr-min:${status.key}`);
    }
  }
  syncContinuation(root, run);
  const bar = doneBarState(run, { working: working || starting, ready, push });
  const { busy, body, awaitingMerge, transferLocked, hidden: doneHidden } = bar;
  // Settle travels with the result. Keep outstanding PR actions by the input.
  const inlineDone = hasResult && bar.kind === 'done';
  if (inlineDone && done.parentElement !== resultRow) resultRow.append(done);
  else if (!inlineDone && done.parentElement === resultRow) mounted.stepsRow.after(done);
  done.hidden = doneHidden;
  renderReviewRound(root, run, session, busy);
  renderNextInStack(root, run, session, busy);
  if (!doneHidden) {
    const updating = session.prBodyUpdating === true;
    // The PR card's Pushed row already reports stale screenshots when present.
    const onCard = prCardStatuses.some(status => status.rows.some(row => row.name === 'Pushed' && row.detail.includes(staleNote)));
    syncDoneBar(done, run, bar, { stepsLeft, stepsWhere: inlineDone ? ' below' : ' above', stale: onCard ? '' : shotsStaleText(meta),
      updating, updateError: session.prBodyUpdateError, reviewNews: bar.review && reviewRoundParts(session.reviewRound?.news).length });
    const choice = pushPick(run);
    syncDonePush(done.querySelector('.chat-done-push'), push && { ...prPushButton(meta, choice), choice, disabled: updating,
      ...(session.pushing ? { label: 'Pushing…', disabled: true } : {}) });
  } else {
    syncDonePush(done.querySelector('.chat-done-push'), false);
  }
  const agent = chatAgentName(meta);
  const launchPrompt = launch.prompt ? splitAttachments(launch.prompt) : null;
  // Orc's own resume note stays out of Chat while it waits: the held card
  // already says the run is paused, and the note shows as Run resumed once sent.
  const queued = (session.data.queued || []).filter(entry => entry.id !== session.sendingNow && (entry.text || !entry.resumed));
  const queuedAnswers = new Set(queued.map(entry => entry.chatSubmission).filter(Boolean));
  const recordedAnswers = queuedAnswers.size ? new Set(items.map(item => item.chatSubmission)) : null;
  const diffFiles = runDiffFiles(run);
  const deployKey = deployAttemptKey(currentDeploy);
  const deployFailed = currentDeploy?.state === 'failed' && !currentDeploy.dismissedAt;
  // Sent by a card's button and not in the transcript yet.
  const inOutbox = sent => !!sent && session.outbox.some(entry => entry.id === sent.entryId);
  const hasFixOutbox = inOutbox(session.fixingDeploy);
  if (session.fixingDeploy && (!deployFailed || session.fixingDeploy.key !== deployKey || (!working && !hasFixOutbox))) {
    session.fixingDeploy = null;
  }
  const fixingDeploy = deployFailed && (
    Boolean(session.fixingDeploy && (working || hasFixOutbox))
    || (working && isDeployFixTurn(items, currentDeploy))
  );
  const settingUpDeploys = session.requestedDeploySetup || (session.data.deploySetup && isDeploySetupTurn(items));
  let rows = chatRows(items, {
    cache: session.timelineCache ??= { completed: new WeakMap() },
    opensSelf: href => ownRunPage(href, runId) === '',
    // Until its Chat has been read, a run opened midway is not known to be starting.
    working: liveTurn && (session.loaded || starting || launch.state === 'needs-trust'),
    expanded: session.expanded, agentName: agent, startDetail: startDetail(run),
    startPrompt: launch.startPrompt || launchPrompt,
    launch, outbox: session.outbox.filter(entry => !queuedAnswers.has(entry.chatSubmission)),
    queued: queued.filter(entry => !entry.chatSubmission || !recordedAnswers?.has(entry.chatSubmission)).map(entry => ({
      ...entry, stranded: meta.harness !== 'codex' && !takesFollowUp(run)
        && !(entry.source === 'chat' ? CHAT_QUEUE_STATUSES : QUEUE_STATUSES).includes(meta.status),
    })),
    supported: session.data.supported !== false || !session.loaded,
    // One failed read can be Orc restarting, so a second one says so.
    transcriptState: session.loaded ? session.data.state : mounted.failedReads > 1 ? 'failed' : 'loading',
    hasDiff: (run.files || []).some(file => file.path === 'diff.patch'),
    diffFiles,
    folderClips: runFolderClips(run.files),
    waitingOnYou,
    queueError: session.data.queueHeld ? null : session.data.queueError || null,
    turnFailure: session.data.turnFailure || null,
    stalled: stalledRun(meta),
    permissionFallback: session.data.permissionFallback || null,
    answer: session.data.supported === false || session.data.state === 'missing'
      ? publishedAnswerFor(run)?.text || null : null,
    detailed: true,
    mergeConfirmation: session.data.mergeConfirmation,
    // shipReadyAt records the first review, even after a retry. While still
    // at the gate, keep the current result under the latest reply.
    resultAt: !hasResult ? null : meta.status === 'awaiting-gate' ? ''
      : meta.mergedAt || meta.broughtToMainAt || session.data.mergeConfirmation?.at || meta.shipReadyAt || '',
    prCards: prCardStatuses,
    settingChanges: session.data.settingChanges || [],
    runActions: session.data.runActions || [],
    walkthroughs: session.data.walkthroughs || [],
    watches: session.data.watches || [],
    addedAutomations: session.data.addedAutomations || [],
    autoMergeChanges: [...session.data.autoMergeChanges || [], ...session.pressedAutoMerge?.values() || []],
    buildProgress: looseBuilds,
    deploy: currentDeploy,
    fixingDeploy,
    orcUpdate: session.data.orcUpdate,
    deploySetup: settingUpDeploys ? null : session.data.deploySetup,
    pauses: session.data.pauses || [],
  });
  const paired = pairedPlanPart(session, run);
  if (paired) {
    const planAgent = chatAgentName(paired.plan.meta);
    const planItems = orderedItems(paired.part);
    rows = pairedChatRows(chatRows(planItems, {
      cache: paired.part.timelineCache ??= { completed: new WeakMap() },
      opensSelf: href => ownRunPage(href, paired.plan.id) === '',
      expanded: session.expanded, agentName: planAgent, supported: paired.part.supported,
      transcriptState: paired.part.loaded ? 'ready' : 'waiting', detailed: true,
      autoMergeChanges: paired.part.autoMergeChanges || [],
    }), rows, { planLabel: runModelLabel(paired.plan.meta, planAgent), buildLabel: runModelLabel(meta, agent) });
  }
  if (session.loaded && prNeedsAttention(meta)) reportSeen(runId, 'pr-updates-seen');
  // A plain Stop holds only the queue, and keeps holding it after the next
  // reply. With nothing in it, Resume queue would do nothing, and the turn
  // already says who stopped it. A coordinator's Stop also holds its workers' updates.
  if (session.data.queueHeld && (session.data.runPause || session.data.focusPaused || session.data.queueError
      || session.data.queued?.length || meta.orchestration)) {
    rows.push({ kind: 'queue-held', id: 'queue-held', runPause: session.data.runPause, error: session.data.queueError,
      focusPaused: session.data.focusPaused === true, focus: meta.focusQueue || null, queued: queued.length });
  }
  const wait = runWait(meta);
  if (wait) rows.push({ kind: 'run-wait', id: 'run-wait', wait });
  if (meta.startAfter?.waiting === true && meta.status === 'running') {
    rows.push({
      kind: 'start-after-waiting',
      id: 'start-after-waiting',
      queue: meta.startAfter.queue === true,
      targetRunId: meta.startAfter.runId || '',
      targetTitle: meta.startAfter.title || meta.startAfter.runId || 'earlier run',
    });
  }
  mounted.turnWorkIds = new Map();
  for (const row of rows) {
    if (row.kind === 'fold' && row.workIds?.length) mounted.turnWorkIds.set(row.id, row.workIds);
    if (row.kind === 'work' && (row.pinned || (row.log && workLogState(row, session.expanded).hiddenCount === 0))) {
      session.expanded.delete(earlierToggleKey(row.id));
    }
  }
  const confirm = mounted.queueChoice;
  const risk = working && !session.data.runPause;
  if (confirm && (!risk || !queued.some(item => item.id === confirm.id)
      || confirm.focusPaused !== session.data.focusPaused || confirm.held !== session.data.queueHeld || confirm.agent !== agent
      || confirm.turn !== meta.headlessTurn?.turn || confirm.error !== session.data.queueError)) {
    mounted.queueChoice = null;
  }
  const context = { versions: session.data.turnVersions, working: risk, confirming: mounted.queueChoice?.id, expanded: session.expanded, agent, runId, planning, planningWord: draftingWord(meta), queueHeld: session.data.queueHeld, runPause: messageHold(meta, session.data), focusPaused: session.data.focusPaused, queueError: session.data.queueError, canSwitch: mounted.view.mode !== 'readonly',
    takesMessage: composerTakesMessage(mounted.view.mode),
    rereading: mounted.rereading,
    canMessage: !session.sending && composerTakesMessage(mounted.view.mode),
    pushedMerge: pushedMerge(meta),
    liveUrl: meta.deliveryStatus?.live?.url || '',
    addressBlocker: prAddressBlocker(meta, session.sending),
    roundBlocker: prRoundBlocker(meta, session.sending),
    answering: session.answering,
    slackPosts: meta.slackReviewPosts || [],
    slackRepaint: () => { if (mounted?.runId === runId) renderChat(); } };
  const rawChecks = session.data.checks || [];
  const checksPassed = rawChecks.length > 0
    && !rawChecks.some(c => c && (c.status === 'fail' || c.status === 'main' || c.status === 'running' || c.status === 'unfinished'))
    && rawChecks.some(c => c && (c.status === 'pass' || c.status === 'fixed'));
  // The end of a long chat alone would number its turns from the wrong place.
  const turnOutline = session.tail ? []
    : chatTurnOutline(rows, { working: liveTurn, shipReady: ready, checksPassed, orcLabel: turnOrcLabel });
  const shipDiff = shipLine ? rows.findIndex(row => row.kind === 'files' && row.fromDiff && row.hasDiff) : -1;
  mounted.cardClips.clear();
  const shipFiles = shipDiff === -1 ? { media: '', diff: '' }
    : shipFilesHtml(rows.splice(shipDiff, 1)[0], { panelOpen: !$('run-diff').hidden });
  for (const [part, html] of [['.chat-ship-media', shipFiles.media], ['.chat-ship-diff', shipFiles.diff]]) {
    const host = root.querySelector(part);
    if (host._chatHtml !== html) {
      const focusKey = host.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
      host.innerHTML = html;
      host._chatHtml = html;
      if (focusKey) host.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
    }
    host.hidden = !html;
  }
  const description = root.querySelector('.chat-ship-pr');
  description.hidden = !shipLine || !hasDescription(run);
  description.setAttribute('aria-expanded', String(descriptionOpen()));
  const glideTop = mounted.glide ? scroller.scrollTop : null;
  if (session.tailEnded) {
    // The earlier history arrived: it goes above the row shown first, behind
    // Show earlier messages, so what the reader is looking at stays put.
    session.tailEnded = false;
    if (session.shownFrom === null && list.children.length) session.shownFrom = mounted.firstRow;
  }
  context.offers = mounted.offers = runOffers(rows, {
    open: canOffer && !working && !session.data.queueHeld && !session.data.turnFailure && !queued.length && !wait,
    controls: [
      ready && !prOwnsDelivery && 'ship',
      ...doneHidden ? [] : push ? ['push', 'body'] : ['settle', body && 'body'],
      // A reply's own offer to settle waits for the merge too.
      awaitingMerge && 'settle',
      prCardStatuses.some(mergeButtonShown) && 'merge',
      prCardStatuses.some(status => status.rows.some(row => row.address)) && 'address',
    ].filter(Boolean),
  });
  if (mounted.offers) {
    rows.splice(rows.findIndex(row => row.id === mounted.offers.rowId) + 1, 0, { kind: 'offers', id: 'offers' });
  }
  if (syncOpenedRuns(run)) rows.splice(openedRunsAt(rows), 0, { kind: 'opened-runs', id: 'opened-runs' });
  const first = firstShownRow(session, rows);
  const shown = first ? [{ kind: 'earlier', id: 'earlier' }, ...rows.slice(first)] : rows;
  // A merge notice among rows the reader asked to see again is not news.
  const firstRow = shown[first ? 1 : 0]?.id;
  const windowMoved = list.children.length > 0 && mounted.firstRow !== firstRow;
  mounted.firstRow = firstRow;
  const specs = shown.map(row => rowSpec(row, context));
  // Beside a build's pictures, what needs review goes above the last reply.
  const pictured = meta.status === 'awaiting-gate' && mounted.resultCard;
  const extras = [];
  if (ready) {
    for (const item of checks.filter(check => check.deployment && check.status !== 'pass')) {
      (pictured ? extras : specs).push({ id: 'deployment-' + item.id, html: `<div class="chat-row deployment-chat">
        <strong>${esc(item.deployment.headline)}</strong> ${esc(item.detail)}
        <a href="#${encodeURIComponent(runId)}/${PR_PANEL}">Review deployment safety</a></div>` });
    }
  }
  const findings = hasLinear && runChecksMod?.linearFindingsHtml(checks);
  if (findings) extras.push({
    id: 'linear-findings', html: `<div class="chat-row chat-row-linear" aria-live="polite">${findings}</div>`,
  });
  if (extras.length) {
    const reply = shown.findLastIndex(row => row.kind === 'assistant' && row.terminal);
    const beforeReply = !liveTurn && reply > shown.findLastIndex(row => row.kind === 'user');
    const fallback = pictured ? shown.findIndex(row => row.kind === 'result') : -1;
    specs.splice(beforeReply ? reply : fallback < 0 ? specs.length : fallback, 0, ...extras);
  }
  if (session.tail) {
    // The same size as the Show earlier messages row that takes its place.
    specs.unshift({ id: 'loading-earlier', html: `<div class="chat-row chat-row-divider chat-row-earlier" role="status">
      <span class="chat-fold is-loading">Loading earlier messages…</span></div>` });
  }
  if (publishedLocalEval(meta) && !working && !transferLocked) {
    specs.push({ id: 'evals-site', html: `<div class="chat-row"><div class="chat-callout-actions">
      <button type="button" class="chat-action" data-chat-action="evals-site" data-evals-site="${esc(runId)}" data-focus-key="evals-site">Make a site</button>
      ${siteRunLinks(runId, runs, 'chat-action')}</div></div>` });
  }
  // An earlier draft is neither part of the transcript nor a queued send.
  session.savedReplies.forEach((draft, index) => {
    const label = draft.unconfirmed ? 'Earlier draft' : 'Not sent';
    const preview = draft.privateReport ? 'Private report' : draft.text.trim() || 'Attachment';
    specs.push({ id: `draft:${index}`, html: `<div class="chat-row chat-row-launch"><orc-callout variant="orange">
      <p><strong>${label}:</strong> ${esc(preview.length > 100 ? preview.slice(0, 100) + '…' : preview)}</p>
      <div class="chat-callout-actions" data-saved-reply="${index}">
        <button type="button" class="chat-action" data-restore>Restore draft</button>
        <button type="button" class="chat-action">Discard draft</button>
      </div></orc-callout></div>` });
  });
  const rowsChanged = reconcileRows(list, specs);
  syncOfferSetup();
  syncAudioShortcuts(root, list, run);
  if (mounted.glide && glideTop !== null) {
    scroller.scrollTop = Math.min(glideTop, maxScrollOf(scroller));
    mounted.glide.expectedTop = scroller.scrollTop;
    syncLastTop(scroller);
  } else if (anchor) {
    restoreScrollAnchor(scroller, mounted.rowById, anchor);
  }
  let newMergeNotice = false;
  if (rowsChanged) {
    const nextMergeIds = new Set();
    for (const child of list.children) {
      if (child.classList.contains('chat-row-merge') && child.dataset.rowId) {
        nextMergeIds.add(child.dataset.rowId);
        if (!windowMoved && !mounted.mergeRowIds.has(child.dataset.rowId)) newMergeNotice = true;
      }
    }
    mounted.mergeRowIds = nextMergeIds;
  }
  const subagents = (session.data.subagents || []).map(agent =>
    agent.status === 'running' && meta.sessionAlive === false
      ? { ...agent, status: 'unknown' } : agent);
  const agentsRunning = subagents.some(agent => agent.status === 'running');
  // A held queue (a Stop included) means the person stopped it, not the agent.
  root.querySelector('.chat-ship-missing').hidden = transferLocked || !!session.data.queueHeld || !!stalledRun(meta) || !shipGateMissing(meta, working || agentsRunning);
  const tasksWaiting = root.querySelector('.chat-tasks-waiting');
  // A queued run's Ship bar says what Orc is doing with the conflict, so
  // the line under it would only repeat it.
  const waitingHtml = !working && waitingToResolveConflict && !meta.mergeQueued ? conflictWaitingHtml(meta) : '';
  if (tasksWaiting._waitingHtml !== waitingHtml) {
    tasksWaiting.innerHTML = waitingHtml;
    tasksWaiting._waitingHtml = waitingHtml;
  }
  tasksWaiting.hidden = !waitingHtml;
  mounted.banner.update({
    meta, swarmWorkers: transferLocked ? 0 : session.data.swarmWorkers, idle: !working && !transferLocked,
    background: liveTurn || transferLocked ? null : backgroundPart({ meta, agent, checks: session.data.checks || [], waitingOnYou }),
  });
  const agentChip = root.querySelector('.chat-subagents-chip');
  const agentList = root.querySelector('#chat-subagents-list');
  if (!subagents.length && (agentChip === document.activeElement || agentList.contains(document.activeElement))) {
    $('chat-prompt')?.focus({ preventScroll: true });
  }
  agentChip.hidden = !subagents.length;
  const agentSummaryText = subagentSummary(subagents);
  const agentSummaryEl = agentChip.querySelector('.chat-subagents-summary');
  if (agentSummaryEl.textContent !== agentSummaryText) {
    agentSummaryEl.textContent = agentSummaryText;
    agentChip.title = agentSummaryText;
    agentChip.toggleAttribute('data-running', agentsRunning);
  }
  const open = session.expanded.has('subagents');
  agentChip.setAttribute('aria-expanded', String(open));
  agentList.hidden = !open || !subagents.length;
  reconcileRows(agentList, open ? subagents.map(agent => ({ id: agent.id, html: subagentRowHtml(agent) })) : []);
  const reviewControl = mounted.reviews;
  reviewControl.hidden = !reviews.length;
  if (latestReview) {
    const reviewState = runState(latestReview.meta, latestReview.files);
    const reviewSummaryText = `${reviews.length === 1 ? 'Review' : `${reviews.length} reviews`} · ${stateText(reviewState)}`;
    const reviewSummaryEl = reviewControl.querySelector('.chat-reviews-summary');
    if (reviewSummaryEl.textContent !== reviewSummaryText) reviewSummaryEl.textContent = reviewSummaryText;
  }
  // Announce a turn settling under the reader's eyes, judged only on a
  // complete read: a first payload or a backlog still loading says nothing.
  if (session.loaded && !session.more) {
    if (session.settled === false && !working && items.length) announce(`${agent} finished`);
    session.settled = !working;
  }
  syncComposer();
  const layoutChanged = syncChatLayout();
  revealLinkedMessage(session, root);
  let atBottom = false;
  if (newMergeNotice) {
    scrollToEnd(true);
    atBottom = true;
  } else if (follow && session.follow) {
    scrollToEnd(false, { layoutChanged: rowsChanged || layoutChanged });
    atBottom = true;
  } else if (!mounted.glide) {
    atBottom = atEnd(scroller);
    syncChatJump();
  }
  mounted.turnNav.update(turnOutline, { atBottom, first });
  const openedCard = (!wasChecksOpen && !checksHost.hidden && !checksHost.hasAttribute('data-folded') && checksHost)
    || (!wasStepsOpen && !stepsHost.hidden && !stepsHost.hasAttribute('data-folded') && stepsHost)
    || (secretsHost.children.length > prevSecrets && secretsHost.lastElementChild)
    || null;
  if (openedCard) revealOpenedCard(root, openedCard);
  const deploying = currentDeploy?.state === 'running' || !!root.querySelector('.chat-build-live');
  const active = working || agentsRunning || deploying;
  mounted.lastRenderActive = active;
  syncChatTicker();
  syncStampTicker(!!root.querySelector('[data-stamp], .chat-run-ref, [data-run-link]'));
  return active;
}

// Keep the Deploy card's timestamp and run preview ages current in an idle Chat.
function syncStampTicker(stamped) {
  // A running timer is kept, so a Chat that refreshes every few seconds
  // still reaches its next tick.
  if (stamped && stampTimer) return;
  clearInterval(stampTimer);
  stampTimer = 0;
  if (!stamped) return;
  stampTimer = setInterval(() => {
    if (!chatOnScreen()) { clearInterval(stampTimer); stampTimer = 0; return; }
    if (!chatPressed()) syncRunRefs(mounted.list, mounted.runId);
    mounted.root.querySelectorAll('time[data-stamp]').forEach(element => {
      element.textContent = relativeStamp(new Date(element.dateTime));
    });
  }, 30000);
}

// Workers' times in the banner run on while the main agent is idle.
function syncChatTicker() {
  syncTicker(!!mounted && (!!mounted.lastRenderActive || mounted.banner.ticking()));
}

function updateClocks(root) {
  root.querySelectorAll('.chat-working-time').forEach(element => {
    element.textContent = formatElapsed(Date.now() - Date.parse(element.dataset.since));
  });
}

function syncTicker(working) {
  if (working && tickTimer) return;
  clearInterval(tickTimer);
  tickTimer = 0;
  if (!working) return;
  tickTimer = setInterval(() => {
    if (!chatOnScreen()) { clearInterval(tickTimer); tickTimer = 0; return; }
    updateClocks(mounted.root);
  }, 1000);
}

// ---------- composer ----------
// One draft for the conversation: Chat's box and the one under the pull
// request both read and save it, and can be on screen together. Each hears
// of the other's words through `orc:chat-draft`.
const draftKey = runId => `orcChatDraft:${runId}`;
const draftAttachmentsKey = runId => `orcChatDraftAttachments:${runId}`;
function readDraft(runId) {
  try { return sessionStorage.getItem(draftKey(runId)) || ''; } catch (error) { return ''; }
}
function readDraftAttachments(runId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftAttachmentsKey(runId)) || '[]');
    return Array.isArray(saved) ? saved.filter(reference => typeof reference === 'string') : [];
  } catch (error) { return []; }
}
function saveDraft(runId, text, attachments = []) {
  try {
    if (text) sessionStorage.setItem(draftKey(runId), text);
    else sessionStorage.removeItem(draftKey(runId));
    if (attachments.length) sessionStorage.setItem(draftAttachmentsKey(runId), JSON.stringify(attachments));
    else sessionStorage.removeItem(draftAttachmentsKey(runId));
  } catch (error) { /* Storage full or off. The draft won't survive a reload. */ }
  document.dispatchEvent(new CustomEvent('orc:chat-draft', { detail: { runId, text, attachments } }));
}
// Puts a draft another box saved into this one. The box that saved it already
// holds these words, so it is left alone, caret and all.
export function followDraft(prompt, { text, attachments }) {
  if (prompt.value !== text) {
    prompt.value = text;
    autoGrow(prompt);
  }
  if (JSON.stringify(window.orcTextareaAttachments?.(prompt) || []) === JSON.stringify(attachments)) return;
  window.orcClearAttachments?.(prompt);
  window.orcRestoreAttachments?.(prompt, attachments);
}
document.addEventListener('orc:chat-draft', ({ detail }) => {
  const prompt = chatMounted(detail.runId) && $('chat-prompt');
  // A private report is never saved, so an empty draft says nothing about it.
  if (!prompt || prompt.hasAttribute('data-private-report')) return;
  followDraft(prompt, detail);
  syncComposer();
});
export const readChatDraft = runId => ({ text: readDraft(runId), attachments: readDraftAttachments(runId) });
export { saveDraft as saveChatDraft };
const saveComposerDraft = (runId, prompt) => prompt.hasAttribute('data-private-report')
  ? saveDraft(runId, '') : saveDraft(runId, prompt.value, window.orcTextareaAttachments?.(prompt) || []);

// A reload can abandon the POST without running its catch. Keep a copy until
// Orc answers, separate from the next draft. A private report leaves only a
// warning, never its text or file paths. Nothing here is sent automatically.
const replyRecoveryKey = runId => `orcChatRecovery:${runId}`;
function saveReplyRecovery(session) {
  const pending = session.pendingReply;
  const unconfirmed = Boolean(pending || session.unconfirmed);
  const drafts = session.savedReplies.filter(draft => !draft.privateReport);
  if (pending && !pending.privateReport) drafts.push({ ...pending, unconfirmed: true });
  const key = replyRecoveryKey(session.runId);
  try {
    if (unconfirmed || drafts.length) sessionStorage.setItem(key, JSON.stringify({ unconfirmed, drafts }));
    else sessionStorage.removeItem(key);
  } catch { /* The replies are still available in this window. */ }
}

function draftAttachment({ runId, reference, added }) {
  const attachments = readDraftAttachments(runId).filter(path => path !== reference);
  if (added) attachments.push(reference);
  saveDraft(runId, readDraft(runId), attachments);
}
window.addEventListener('orc:chat-draft-attachment', ({ detail }) => draftAttachment(detail));
// An upload in the pull request's box that ends after the box has gone.
window.addEventListener('orc:late-attachment', ({ detail: { key, ...change } }) => {
  if (key.startsWith(NOTES_BOX_KEY)) draftAttachment({ runId: key.slice(NOTES_BOX_KEY.length), ...change });
});

function clearChatDraft(prompt) {
  prompt.value = '';
  window.orcClearAttachments?.(prompt);
  prompt.dispatchEvent(new Event('input', { bubbles: true }));
}

// The message box now showing this run's draft: Chat's, or the one under the
// pull request once it has read the draft. Words put back go through it, or it would save
// its older ones over them.
function openMessageBox(runId) {
  if (chatMounted(runId)) return $('chat-prompt');
  const box = $('changes-chat-text');
  return box?.dataset.chatDraft === runId ? box : null;
}

function restoreFailedDraft(session, { text, attachments, privateReport }, source) {
  const { runId } = session;
  // Only Chat can send a private report.
  const prompt = privateReport && !chatMounted(runId) ? null : openMessageBox(runId);
  // An upload follows its run's attachment key even after leaving Chat.
  if (hasPendingAttachments(prompt || source)) return false;
  if (!prompt) {
    if (readDraft(runId) || readDraftAttachments(runId).length) return false;
    if (privateReport) session.refusedReport = { text, attachments };
    else saveDraft(runId, text, attachments);
    return true;
  }
  // Don't attach the failed message's files to a newer reply.
  if (prompt.value || window.orcTextareaAttachments?.(prompt)?.length) return false;
  prompt.value = text;
  if (privateReport) prompt.setAttribute('data-private-report', '');
  window.orcRestoreAttachments?.(prompt, attachments);
  prompt.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

// A status message belongs to the run it is about, so a reply that fails
// after the reader moved on is not painted into another run's composer.
function setStatus(session, text, tone = '', ms = 6000) {
  session.status = { text, tone, until: Date.now() + ms };
  clearTimeout(session.statusTimer);
  session.statusTimer = setTimeout(() => {
    session.status = null;
    if (chatMounted(session.runId)) syncComposer();
  }, ms);
  if (chatMounted(session.runId)) syncComposer();
}

const chatConfigState = {
  loaded: false,
  loadedAt: 0,
  loading: null,
  agentAccounts: {},
  agentAccountNames: {},
  capabilities: {},
  config: null,
  projects: [],
};

// The server builds the reply from every run's metadata, too much to ask for
// on each run the reader opens, so a mounted Chat reuses a recent copy.
const CHAT_CONFIG_MAX_AGE_MS = 60_000;
function applyChatConfigPayload(config) {
  chatConfigState.config = config?.config || {};
  chatConfigState.agentAccounts = agentAccountsMap(config);
  chatConfigState.agentAccountNames = agentAccountNamesMap(config);
  chatConfigState.capabilities = config?.launchEffort || {};
  chatConfigState.projects = Array.isArray(config?.projects) ? config.projects : [];
  chatConfigState.loaded = true;
  chatConfigState.loadedAt = Date.now();
  if (mounted) {
    refreshChatSelections(mounted);
    syncComposer();
    syncOfferSetup();
  }
}

async function ensureChatConfig({ maxAgeMs = Infinity } = {}) {
  if (chatConfigState.loading) return chatConfigState.loading;
  if (chatConfigState.loaded && Date.now() - chatConfigState.loadedAt < maxAgeMs) return chatConfigState;
  const bootCached = !chatConfigState.loaded ? cachedConfigData() : null;
  if (bootCached) {
    applyChatConfigPayload(bootCached);
    return chatConfigState;
  }
  const request = (async () => {
    try {
      const config = await fetchConfigData({ fresh: chatConfigState.loaded });
      applyChatConfigPayload(config);
    } catch { /* Config unavailable; composer keeps its last known accounts. */ }
    finally {
      if (chatConfigState.loading === request) chatConfigState.loading = null;
    }
    return chatConfigState;
  })();
  chatConfigState.loading = request;
  return request;
}

// The config, or what a plugin offers, changed under the open pickers.
function refreshChatSelections({ session }) {
  for (const selection of [session.switcherSelection, session.offerSelection]) {
    selection?.refresh(chatConfigState.capabilities, chatConfigState.agentAccounts);
  }
}

// What the run's session works at, by the names it recorded.
function sessionSetup(session, run) {
  const meta = run?.meta || {};
  return {
    agent: session.data.harness || meta.harness || (meta.sessionId ? 'claude' : ncDefaultAgent()),
    model: session.data.model || (meta.sessionRescue ? meta.launchModel : null) || meta.launchModel || meta.orchestratorModel || meta.model,
    effort: session.data.effort?.level || meta.launchEffort,
  };
}

// The model picker's choice, starting from what the run's session works at.
function sessionSelection(session, run) {
  const meta = run?.meta || {};
  const setup = sessionSetup(session, run);
  // An old Amp run carries on as the same model on its own agent.
  const { agent: activeAgent, model: rawModel } = localLaunch(setup);
  const presetAgent = ncAgents().includes(activeAgent) ? activeAgent : ncDefaultAgent();
  const recordedAccount = session.data.agentAccount || session.data.claudeAccount || meta.agentAccount || meta.claudeAccount;
  const accounts = Object.keys(chatConfigState.agentAccounts).length
    ? chatConfigState.agentAccounts
    : (recordedAccount ? { [activeAgent]: [recordedAccount] } : { claude: ['.claude'] });
  const kept = new Map();
  const selection = createLaunchSelection({
    storage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) },
    capabilities: chatConfigState.capabilities,
    presetAgent,
    accounts,
  });
  const matchedModel = launchModelFor(presetAgent, rawModel);
  if (matchedModel) selection.choose({ model: matchedModel }, { remember: false });
  if (setup.effort) selection.restore({ effort: setup.effort });
  if (meta.launchFast) selection.restore({ fast: meta.launchFast });
  const currentAccount = recordedAccount || accounts[presetAgent]?.[0];
  if (currentAccount) selection.choose({ account: currentAccount }, { remember: false });
  return selection;
}

function ensureChatSwitcherMounted(session) {
  const switcher = $('chat-switcher');
  if (!switcher || switcher.dataset.mounted === '1') return switcher;
  ensureLaunchControls().catch(() => {});
  switcher.dataset.mounted = '1';
  switcher.innerHTML = `<div class="chat-switcher-controls">
    <orc-model-picker id="chat-model-picker" floating show-agent></orc-model-picker>
    <orc-effort-slider id="chat-effort-slider"></orc-effort-slider>
    <orc-fast-toggle id="chat-fast-toggle" hidden></orc-fast-toggle>
    <div id="chat-switcher-account-field" class="chat-switcher-account" hidden>
      <orc-account-toggle id="chat-switcher-account"></orc-account-toggle>
      <span id="chat-switcher-account-name" class="chat-switcher-account-name"></span>
    </div>
    <p id="chat-switcher-effort-notice" class="chat-switcher-note" hidden></p>
  </div>
  <div class="chat-switcher-footer">
    <p id="chat-switcher-note" class="chat-switcher-note"></p>
    <div class="chat-switcher-actions">
      <orc-button id="chat-switcher-cancel" variant="ghost" size="compact">Cancel</orc-button>
      <orc-button id="chat-switcher-submit" variant="primary" size="compact">Switch &amp; continue</orc-button>
    </div>
  </div>`;
  const switcherPicker = $('chat-model-picker');
  const switcherSlider = $('chat-effort-slider');
  const switcherFast = $('chat-fast-toggle');
  const switcherAccount = $('chat-switcher-account');
  switcherPicker.addEventListener('change', () => {
    if (!session.switcherSelection) return;
    session.switcherError = '';
    const { agent, model } = switcherPicker.choice;
    if (agent) session.switcherSelection.choose({ agent }, { remember: false });
    if (model) session.switcherSelection.choose({ model }, { remember: false });
    renderChatSwitcher();
  });
  switcherSlider.addEventListener('input', () => {
    if (!session.switcherSelection) return;
    session.switcherError = '';
    session.switcherSelection.choose({ effort: switcherSlider.value }, { remember: false });
    renderChatSwitcher();
  });
  switcherSlider.addEventListener('change', () => {
    if (!session.switcherSelection) return;
    session.switcherError = '';
    session.switcherSelection.choose({ effort: switcherSlider.value }, { remember: false });
    renderChatSwitcher();
  });
  switcherFast.addEventListener('change', () => {
    if (!session.switcherSelection) return;
    session.switcherError = '';
    session.switcherSelection.choose({ fast: switcherFast.speed }, { remember: false });
    renderChatSwitcher();
  });
  switcherAccount.addEventListener('change', () => {
    if (!session.switcherSelection) return;
    session.switcherError = '';
    session.switcherSelection.choose({ account: switcherAccount.value }, { remember: false });
    renderChatSwitcher();
  });
  $('chat-switcher-cancel').addEventListener('click', () => closeChatSwitcher({ restoreFocus: true }));
  $('chat-switcher-submit').addEventListener('click', submitChatSwitcher);
  return switcher;
}

function renderChatSwitcher() {
  if (!mounted) return;
  const { run, session } = mounted;
  const switcher = $('chat-switcher');
  if (!switcher) return;
  const open = Boolean(session.switcherOpen && mounted.view.mode !== 'readonly');
  switcher.hidden = !open;
  if (!open || !session.switcherSelection) return;
  ensureChatSwitcherMounted(session);
  const selection = session.switcherSelection;
  const state = selection.snapshot();
  const value = selection.value;
  const picker = $('chat-model-picker');
  const slider = $('chat-effort-slider');
  const fastToggle = $('chat-fast-toggle');
  const accountField = $('chat-switcher-account-field');
  const accountToggle = $('chat-switcher-account');
  const accountName = $('chat-switcher-account-name');
  const effortNotice = $('chat-switcher-effort-notice');
  const note = $('chat-switcher-note');
  const submit = $('chat-switcher-submit');
  const cancel = $('chat-switcher-cancel');
  picker.selection = { ...state, agent: value.agent, model: value.model };
  const showEffort = state.takesEffort || Boolean(state.fixedEffort);
  slider.hidden = !showEffort;
  if (showEffort) slider.selection = state;
  fastToggle.selection = state;
  fastToggle.hidden = !state.takesFast;
  const accounts = state.accounts || [];
  const showAccount = accounts.length > 1;
  accountField.hidden = !showAccount;
  if (showAccount) {
    const names = chatConfigState.agentAccountNames[value.agent] || {};
    accountToggle.agent = value.agent;
    accountToggle.names = names;
    if (JSON.stringify(accountToggle.accounts) !== JSON.stringify(accounts)) {
      accountToggle.accounts = accounts;
    }
    accountToggle.value = selection.account || accounts[0];
    const formatAccount = acc => (acc.startsWith('.') ? `~/${acc}` : (names[acc] || acc));
    const accountLabel = formatAccount(accountToggle.value);
    const longestAccount = accounts.reduce(
      (max, account) => Math.max(max, formatAccount(account).length),
      accountLabel.length,
    );
    accountName.style.setProperty('--account-name-ch', `${longestAccount}ch`);
    accountName.textContent = accountLabel;
    accountName.title = accountLabel.length > 24 ? accountLabel : '';
  }
  effortNotice.textContent = state.effortNotice || '';
  effortNotice.hidden = !state.effortNotice;
  const meta = run.meta || {};
  const runBlocker = switchBlocker(meta);
  const unstarted = !runBlocker && failedFirstLaunch(meta);
  const settled = !runBlocker && isSettledSession(meta);
  const activeTurn = !runBlocker && (mounted.view.working || mounted.view.starting);
  const prompt = $('chat-prompt');
  const hasDraft = Boolean(prompt?.value.trim() || window.orcTextareaHasAttachments?.(prompt));
  const blocker = runBlocker || selection.blocker || (!value.agent ? 'Connect an agent in Settings to switch models.' : '');
  const errorText = session.switcherError || blocker;
  note.classList.toggle('is-error', Boolean(errorText));
  note.classList.toggle('is-warning', !errorText && activeTurn);
  note.textContent = errorText
    ? errorText
    : activeTurn
      ? 'A turn is running. Switching stops this turn and continues in this run.'
      : unstarted
        ? 'This run never started. Start it on the selected agent or account with the same brief.'
        : settled
          ? (hasDraft
            ? 'Replaces the chat session in this run and sends your draft.'
            : 'Replaces the chat session in this run. Status and conversation stay intact.')
          : 'Continues in this run. Conversation, branch, edits, and gates stay intact.';
  const submitLabel = session.switching
    ? 'Switching…'
    : activeTurn
      ? 'Stop turn & switch'
      : unstarted
        ? 'Start on this agent'
        : 'Switch & continue';
  if (submit.textContent !== submitLabel) submit.textContent = submitLabel;
  submit.disabled = Boolean(session.switching || session.sending || window.orcTextareaUploading?.(prompt) || blocker);
  cancel.disabled = Boolean(session.switching);
}

function openChatSwitcher() {
  if (!mounted || mounted.view.mode === 'readonly') return;
  const { session, run } = mounted;
  ensureChatSwitcherMounted(session);
  session.switcherError = '';
  if (!session.switcherOpen || !session.switcherSelection) {
    session.switcherSelection = sessionSelection(session, run);
  }
  session.switcherOpen = true;
  ensureChatConfig();
  syncComposer();
  syncChatLayout({ gutter: false });
  revealOpenedCard(mounted.root, $('chat-switcher'));
  // The controls load lazily. Don't pull someone back from another field.
  const focus = document.activeElement;
  ensureLaunchControls().then(() => {
    if (mounted?.session !== session || !session.switcherOpen || session.switching || document.activeElement !== focus) return;
    $('chat-model-picker')?.shadowRoot?.querySelector('summary')?.focus({ preventScroll: true });
  }).catch(() => {});
}

function closeChatSwitcher({ restoreFocus = false } = {}) {
  if (!mounted || !mounted.session.switcherOpen) return;
  const { session } = mounted;
  $('chat-model-picker')?.close?.();
  session.switcherOpen = false;
  session.switcherError = '';
  syncComposer();
  syncChatLayout({ gutter: false });
  if (restoreFocus) {
    const badge = $('chat-effort');
    if (badge && !badge.hidden && !badge.disabled) badge.focus({ preventScroll: true });
    else $('chat-prompt')?.focus({ preventScroll: true });
  }
}

async function submitChatSwitcher() {
  if (!mounted || $('chat-switcher-submit').disabled || !mounted.session.switcherSelection) return;
  const { runId, session, run } = mounted;
  const prompt = $('chat-prompt');
  if (prompt.hasAttribute('data-private-report') && (!await stageReportFiles(prompt)
      || !chatMounted(runId) || !session.switcherOpen || $('chat-switcher-submit').disabled)) return;
  const selection = session.switcherSelection;
  const meta = run.meta || {};
  if (switchBlocker(meta) || selection.blocker) return;
  const { agent, model, effort, fast } = selection.value;
  const takesEffort = selection.snapshot().takesEffort;
  const account = selection.account;
  const original = prompt.value;
  const attachments = window.orcTextareaAttachments?.(prompt) || [];
  const typed = composerText(original).trim();
  const draft = (window.orcAppendAttachmentReferences?.(typed, prompt) ?? typed).trim();
  const activeTurn = mounted.view.working || mounted.view.starting;
  const prevHarness = session.data.harness || meta.harness || '';
  const prevAccount = session.data.agentAccount || session.data.claudeAccount || meta.agentAccount || meta.claudeAccount || '';
  const payload = { agent, expectedOwner: rescueExpectedOwner(meta) };
  if (meta.sessionRescue?.token) payload.expectedGeneration = meta.sessionRescue.token;
  if (model) payload.model = model;
  if (takesEffort && effort) payload.effort = effort;
  if (agent === 'codex' || fast) payload.fast = fast;
  if (account) {
    if (agent === 'claude') payload.claudeAccount = account;
    else payload.account = account;
  }
  if (draft) payload.prompt = draft;
  session.switcherError = '';
  trackUsage('chat.rescue', 'Chat › Switch session', { agent, activeTurn });
  session.switching = true;
  setStatus(session, activeTurn ? 'Stopping turn and switching session…' : 'Switching session…', '', 60000);
  syncComposer();
  let response = null, body = {};
  try {
    response = await fetch(`/runs/${encodeURIComponent(runId)}/rescue`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    body = await response.json().catch(() => ({}));
  } catch { response = null; }
  if (!response?.ok) {
    const message = body.error || 'Could not switch the session. Try again.';
    session.switcherError = message;
    setStatus(session, message, 'error', 12000);
    // A refused switch can mean the session moved on, and a failed one leaves a
    // new marker on the run. Load it first, or every retry is refused as stale.
    if (response) await refresh({ force: true });
    session.switching = false;
    if (chatMounted(runId)) {
      announce(`Session not switched: ${message}`);
      syncComposer();
    }
    return;
  }
  session.switching = false;
  const here = chatMounted(runId);
  const switchedModel = model && model !== 'default' ? model : null;
  const switchedEffort = takesEffort && effort ? effort : null;
  const switchedAccount = account || null;
  const switchedClaudeAccount = agent === 'claude' ? account : null;
  const dividerId = `switch:${body.token || Date.now()}`;
  const accountChanged = agent === prevHarness
    && Boolean(switchedAccount) && switchedAccount !== prevAccount;
  if (!session.items.has(dividerId)) {
    session.orderedItems = null;
    session.order.push(dividerId);
    session.items.set(dividerId, {
      id: dividerId,
      kind: 'model-switch',
      at: new Date().toISOString(),
      harness: agent,
      ...(switchedModel && { model: switchedModel }),
      ...(switchedEffort && { effort: switchedEffort }),
      ...(switchedAccount && { agentAccount: switchedAccount }),
      ...(switchedClaudeAccount && { claudeAccount: switchedClaudeAccount }),
      ...(accountChanged && { accountChanged: true }),
    });
  }
  session.cursor = null;
  session.data.harness = agent;
  session.data.model = switchedModel;
  session.data.effort = switchedEffort ? { level: switchedEffort, source: 'launch' } : null;
  session.data.agentAccount = switchedAccount;
  session.data.claudeAccount = switchedClaudeAccount;
  session.data.turnFailure = null;
  const turnStarted = body.turnStarted !== false;
  if (run.meta) {
    run.meta = {
      ...run.meta,
      harness: agent,
      sessionBackend: 'headless',
      launchModel: switchedModel || undefined,
      launchEffort: switchedEffort || undefined,
      launchFast: fast,
      agentAccount: switchedAccount || undefined,
      claudeAccount: switchedClaudeAccount || undefined,
      sessionActivity: turnStarted ? 'running' : 'idle',
      sessionAlive: turnStarted,
      sessionRescue: {
        ...(run.meta.sessionRescue || {}),
        ...(body.token ? { token: body.token } : {}),
        state: 'started',
        targetHarness: agent,
      },
    };
  }
  if (draft) {
    // The switch can outlast an edit or a trip to another run. Only consume
    // the draft that went with this request, wherever it lives now.
    const current = openMessageBox(runId);
    const files = current ? window.orcTextareaAttachments?.(current) || [] : readDraftAttachments(runId);
    if (!hasPendingAttachments(current || prompt) && (current?.value ?? readDraft(runId)) === original
        && JSON.stringify(files) === JSON.stringify(attachments)) {
      if (current) clearChatDraft(current);
      else saveDraft(runId, '');
    }
  }
  if (here) {
    const focus = document.activeElement;
    closeChatSwitcher({ restoreFocus: focus === document.body || $('chat-switcher').contains(focus) });
    setStatus(session, 'Session switched');
    announce('Session switched');
    renderChat();
    schedulePoll(0);
  } else {
    session.switcherOpen = false;
  }
  refresh({ force: true });
}

document.addEventListener('pointerdown', event => {
  if (!chatOnScreen() || !mounted?.session.switcherOpen || mounted.session.switching) return;
  const switcher = $('chat-switcher');
  const badge = $('chat-effort');
  const path = event.composedPath();
  if (path.some(node => node === switcher || node === badge
      || node?.dataset?.chatAction === 'switch-model')) return;
  closeChatSwitcher();
});

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  if (!chatOnScreen() || !mounted?.session.switcherOpen || mounted.session.switching) return;
  const picker = $('chat-model-picker');
  if (picker?.details?.open) return;
  event.preventDefault();
  closeChatSwitcher({ restoreFocus: true });
});

// ---------- reply buttons ----------

// What the run's last reply offers, while nothing has answered or done it.
function runOffers(rows, { open, controls }) {
  const { session, run } = mounted;
  mounted.offersClosed = null;
  const reply = rows.findLastIndex(row => row.kind === 'assistant' && row.terminal);
  if (!open || reply === -1 || !session.loaded || session.sending || session.unconfirmed || session.outbox.length
    || run.meta?.pendingQuestion || rows.findLastIndex(row => row.kind === 'user') > reply) return null;
  const { id: rowId, item } = rows[reply];
  // A plan shown above its build has a last reply of its own, to another run.
  if (item.questions?.length || !session.items.has(item.id)) return null;
  const parser = markdownParser(false, true);
  const state = offerState(session, item.id);
  const list = shownOffers(item.text || '', { lexer: parser && (text => parser.lexer(text)), controls,
    done: doneSinceReply(run.meta || {}, item.at), plan: planStepsLeft(run.meta || {}, item.at), picked: state.picked });
  if (session.data.cloneOffers.length) {
    const asked = Date.parse(rows.findLast(row => row.kind === 'user')?.item.at);
    const clones = session.data.cloneOffers.filter(clone => asked <= Date.parse(clone.at)
      && Date.parse(clone.at) <= Date.parse(item.at) && /^[a-f0-9]{16}$/.test(clone.target));
    if (clones.length) {
      const remaining = list.filter(offer => !/^cloned[.!]?$/i.test(offer.words));
      list.splice(0, list.length, ...clones.map(clone => {
        const words = state.cloning === clone.at ? `Cloning to ${clone.name}…` : `Clone ${clone.repo} to ${clone.name} and retry`;
        return { words, send: words, clone };
      }), ...remaining);
    }
  }
  if (!list.length || state.sent) return null;
  if (putAway(OFFERS_CLOSED_KEY, session.runId) === item.id) {
    mounted.offersClosed = item.id;
    return null;
  }
  return offerStylesReady(() => { if (chatMounted(session.runId)) renderChat(); }) ? { rowId, list, state, replyId: item.id } : null;
}

const setupKey = ({ agent, model, effort }) => [agent, model, effort].join('|');
// Named in the message only when it differs from the run's own model.
function offerSetupWords({ setup }) {
  if (!setup) return '';
  const effort = EFFORT_NAMES[setup.effort];
  return [handoffModelName(setup.model), effort && `${effort.toLowerCase()} effort`].filter(Boolean).join(', ');
}

function offerPillHtml() {
  const { run, session, offers } = mounted;
  const { setup } = offers.state;
  return sessionModelPillHtml(...setup ? [{ harness: setup.agent, launchModel: setup.model, launchEffort: setup.effort }] : [run.meta, session.data], {
    markFor: (model, agent) => harnessMark(modelAgent(model, agent))?.[1] || '',
  }) || 'Model';
}

function syncOfferSetup() {
  const host = mounted?.list.querySelector('.chat-offer-setup');
  const selection = mounted?.session.offerSelection;
  if (!host || !selection) return;
  const picker = host.querySelector('orc-model-picker'), slider = host.querySelector('orc-effort-slider');
  if (!host.dataset.bound) {
    host.dataset.bound = '1';
    picker.addEventListener('change', () => {
      const { agent, model } = picker.choice;
      chooseOfferSetup({ ...agent && { agent }, ...model && { model } });
    });
    for (const type of ['input', 'change']) slider.addEventListener(type, () => chooseOfferSetup({ effort: slider.value }));
  }
  const state = selection.snapshot(), { agent, model } = selection.value;
  picker.selection = { ...state, agent, model };
  slider.hidden = !state.takesEffort && !state.fixedEffort;
  if (!slider.hidden) slider.selection = state;
}

function chooseOfferSetup(choice) {
  const { session, run, offers } = mounted;
  if (!offers || !session.offerSelection) return;
  for (const [key, value] of Object.entries(choice)) session.offerSelection.choose({ [key]: value }, { remember: false });
  const chosen = session.offerSelection.value;
  // The picker opens on its default when it does not list the run's model, so
  // only a model the reader picked counts as chosen.
  const recorded = sessionSetup(session, run);
  const own = launchModelFor(recorded.agent, recorded.model) ? sessionSelection(session, run).value : recorded;
  const { agent, model } = choice.model || choice.agent ? chosen : offers.state.setup || own;
  const setup = { agent, model, effort: chosen.effort };
  offers.state.setup = setupKey(setup) === setupKey(own) ? null : setup;
  renderChat({ syncScroll: false });
}

function toggleOfferSetup(open = !mounted.offers?.state.open) {
  const { session, run, offers } = mounted;
  if (!offers) return;
  offers.state.open = open;
  if (open) {
    if (!offers.state.setup) session.offerSelection = sessionSelection(session, run);
    ensureLaunchControls().then(syncOfferSetup).catch(() => {});
    ensureChatConfig();
  }
  renderChat();
  // WebKit gives a pressed button no focus, so Escape would not reach it.
  mounted.list.querySelector('[data-chat-action="offer-setup"]')?.focus({ preventScroll: true });
}

// Reply buttons and the deploy setup card leave with the press, so focus goes
// where the next reply is typed, unless that would raise a phone's keyboard.
function focusReplyBox() {
  if (matchMedia('(pointer: coarse)').matches) document.activeElement?.blur();
  else $('chat-prompt')?.focus({ preventScroll: true });
}

// Closing tells the agent nothing. The offers stay closed until the next reply.
function closeOffers() {
  const { runId, offers } = mounted;
  if (!offers) return;
  const { list, state, replyId } = offers;
  trackUsage('chat.close-offers', 'Chat › Close suggested replies');
  focusReplyBox();
  state.open = false;
  state.cloneAttempt = null;
  setPutAway(OFFERS_CLOSED_KEY, runId, replyId);
  offerChatUndo({ key: `offers:${runId}`, runId, title: closedOffersTitle(list, state), back: 'The suggested replies are back',
    // A later message leaves nothing to bring back.
    stands: () => putAway(OFFERS_CLOSED_KEY, runId) === replyId && (!chatMounted(runId) || mounted.offersClosed === replyId),
    restore: () => { setPutAway(OFFERS_CLOSED_KEY, runId, null); },
    canRedo: () => !putAway(OFFERS_CLOSED_KEY, runId) && (!chatMounted(runId) || mounted.offers?.replyId === replyId),
    again: () => { state.open = false; setPutAway(OFFERS_CLOSED_KEY, runId, replyId); } });
  renderChat();
}

const DONE_BARS = { push: 'unpushed commits bar', body: 'PR body bar' };
export function hideDoneBar(runId, kind, changesOpen) {
  const bar = DONE_BARS[kind] || 'Settle bar';
  const hide = () => setPutAway(DONE_DISMISSED_KEY, runId, kind);
  const hidden = () => putAway(DONE_DISMISSED_KEY, runId) === kind;
  hide();
  offerChatUndo({ key: `done-bar:${runId}`, runId, changesOpen, title: `Hid the ${bar}`, back: `The ${bar} is back`,
    stands: hidden, restore: () => setPutAway(DONE_DISMISSED_KEY, runId, null), canRedo: () => !hidden(), again: hide });
}

// Undo and redo open Chat unless the same action is still visible on Pull request.
// `restore` and `again` return `{ message, gone }` on failure.
function offerChatUndo({ key, runId, changesOpen, title, back, restore, again, stands = () => true, canRedo = () => true }) {
  const inChat = change => async () => {
    if (!chatMounted(runId) && !changesOpen?.()) location.hash = `${encodeURIComponent(runId)}/${CHAT_KEY}`;
    const failure = await change();
    if (chatMounted(runId)) renderChat();
    if (changesOpen?.()) reflectRunChange(runId);
    if (!failure) return true;
    showToast(failure.message);
    return failure.gone ? 'gone' : false;
  };
  const open = () => !isSettledByHand(runId) && runs.some(run => run.id === runId && run.meta?.status !== 'cancelled');
  return offerUndo({ key, title, back, undo: inChat(restore), redo: again && inChat(again),
    stands: () => stands() && open(), canRedo: () => canRedo() && open(),
    blocked: () => (isSettledByHand(runId) ? 'Un-settle this run first, then undo.' : '') });
}

async function cloneAndRetry(runId, session, offers, clone) {
  const { state } = offers;
  if (state.cloning || session.sending) return;
  const { repo, target, launchKey } = clone;
  const attempt = state.cloneAttempt = Symbol();
  const current = () => state.cloneAttempt === attempt && session.replyOffer === state && !state.sent
    && session.data.cloneOffers.some(item => item.at === clone.at && item.target === target && item.launchKey === launchKey)
    && !session.outbox.length && chatMounted(runId) && mounted.offers?.state === state;
  const resume = async result => {
    if (!launchKey || result.project?.launchKey !== launchKey || (result.computer && result.computer.id !== target)) {
      return showToast('The computer did not confirm the requested checkout.');
    }
    if (!current()) {
      return showToast('Project ready. The conversation changed. Ask Orc to retry the blocked runs.');
    }
    const error = await sendCardMessage(runId, session,
      `${repo} is ready on linked computer ${target}. Retry only the launches blocked by that missing project, with the original choices. Skip confirmed starts.`,
      ['chat.clone-retry', 'Chat › Clone and retry']);
    if (error) showToast(error);
    else state.sent = true;
  };
  state.cloning = clone.at;
  renderChat({ syncScroll: false });
  try {
    const { status, result } = await requestClone({ repo, target });
    if (!current()) return;
    if (result.code === 'clone-dir-needed') {
      return openAddProject(repo, null, null, { computer: { id: target, name: clone.name } }, resume);
    }
    if (status !== 200 || result.error) throw new Error(result.error || 'Could not clone the project.');
    await resume(result);
  } catch (error) {
    showToast(error.message);
  } finally {
    state.cloning = false;
    if (chatMounted(runId)) renderChat({ syncScroll: false });
  }
}

function sendOffer(index) {
  const { runId, run, session, offers } = mounted;
  const offer = offers?.list[index];
  if (!offer || offers.state.cloning) return;
  if (offer.clone) return cloneAndRetry(runId, session, offers, offer.clone);
  focusReplyBox();
  sendButtonMessage(runId, session, offerReply(offer, offers.state, offerSetupWords(offers.state)),
    ['chat.reply-offer', 'Chat › Press a reply button'], { generation: run.meta?.externalRun?.generation });
}

// The "Stop the agent" shortcut presses Stop for the run in view. It acts only
// while Stop shows and is not already stopping, and the draft stays put.
// Returns whether it stopped anything, for Orc.app's menu item.
function stopFromShortcut() {
  const stop = $('chat-stop');
  if (!chatOnScreen() || !stop || stop.hidden || stop.disabled) return false;
  stopChat(null, stop);
  return true;
}

window.orcStopChat = stopFromShortcut;

document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || !shortcutMatches('stop-agent', event)) return;
  if (event.repeat) {
    if (chatOnScreen()) event.preventDefault();
    return;
  }
  if (stopFromShortcut()) event.preventDefault();
});

// What the message box says, the same on Chat and on Pull request.
function messageBoxWords(run, view, data) {
  const agent = chatAgentName(run.meta);
  const answering = view.mode === 'question' || (run.meta.route === 'external' && showsWaitingOnYou(run.meta));
  const cue = replyCue(run, view, data, agent);
  return { agent, cue, label: cue.label || 'Send', tip: cue.tip || '',
    name: answering ? `Answer ${agent}'s question` : `Message ${agent}`,
    placeholder: answering ? `Answer ${agent}'s question…`
      : takesReviewRound(run.meta || {}) ? `Ask ${agent} to re-check, or reply about the review…` : `Reply to ${agent}…` };
}
const boxSends = mode => ['idle', 'working', 'answered', 'question'].includes(mode);

function syncComposer() {
  if (!mounted) return;
  const { root, run, session } = mounted;
  const prompt = $('chat-prompt'), send = $('chat-send'), stop = $('chat-stop');
  const status = $('chat-status');
  if (!prompt || !send || !status) return;
  const effortBadge = $('chat-effort');
  const badge = sessionModelBadge(run.meta, session.data);
  const badgeHtml = sessionModelPillHtml(run.meta, session.data, {
    markFor: (model, agent) => harnessMark(modelAgent(model, agent))?.[1] || '',
  });
  if (effortBadge.dataset.html !== badgeHtml) {
    effortBadge.innerHTML = badgeHtml;
    effortBadge.dataset.html = badgeHtml;
  }
  effortBadge.title = badge.title;
  const { mode } = mounted.view;
  if (mode === 'readonly' && session.switcherOpen) session.switcherOpen = false;
  const external = run.meta.route === 'external';
  effortBadge.disabled = external || mode === 'readonly' || Boolean(session.switching);
  effortBadge.setAttribute('aria-expanded', String(Boolean(session.switcherOpen && mode !== 'readonly')));
  root.dataset.mode = mode;
  const agent = chatAgentName(run.meta);
  prompt.disabled = mode === 'readonly';
  send.hidden = mode === 'readonly';
  $('chat-side-toggle').hidden = external || !['codex', 'claude'].includes(run.meta.harness || session.data.harness);
  const attach = $('chat-attach');
  if (attach) attach.hidden = external || mode === 'readonly';
  const reviewRound = takesReviewRound(run.meta || {});
  const { placeholder, name, label, tip, cue } = messageBoxWords(run, mounted.view, session.data);
  prompt.placeholder = placeholder;
  prompt.setAttribute('aria-label', name);
  if (send.textContent !== label) send.textContent = label;
  if (send.title !== tip) send.title = tip;
  const sendNowLine = $('chat-send-now-line');
  if (sendNowLine.textContent !== tip) sendNowLine.textContent = tip;
  const hint = $('chat-reply-cue');
  const warning = session.unconfirmed || session.data.queueUncertain;
  $('chat-checked').hidden = !session.unconfirmed || !!session.data.queueUncertain;
  const description = [warning && UNCONFIRMED, cue.text].filter(Boolean).join(' ');
  hint.classList.toggle('is-risk', !!warning);
  if (hint.textContent !== description) hint.textContent = description;
  const typed = Boolean(prompt.value.trim() || window.orcTextareaHasAttachments?.(prompt));
  const delivery = root.querySelector('.chat-delivery');
  const ready = shipActionsAvailable(run.meta);
  const prOwnsDelivery = prPanelOwnsDelivery(run);
  const bar = delivery.firstChild?.contentDocument?.getElementById('orc-next');
  const hasAction = !!bar?.querySelector('button, orc-split-button');
  const merging = !!chatMergingLabel(run.meta);
  const showDelivery = !prOwnsDelivery && (merging || (ready && hasAction));
  // Stop stays for the whole turn, beside Send, so a draft never hides it. A
  // run that takes no messages mid-turn (busy) shows Stop alone.
  const showStop = mode === 'busy' || mode === 'working';
  const shown = !delivery.hidden;
  delivery.hidden = !showDelivery && !delivery.firstChild?.hasAttribute('aria-busy');
  delivery.inert = !showDelivery;
  // Hidden, the buttons had no width to measure.
  if (showDelivery && !shown && !merging) syncDeliveryWidth(delivery);
  send.hidden = mode === 'readonly' || mode === 'busy';
  send.disabled = session.sending || session.switching || mounted.finishingDictation || window.orcTextareaUploading?.(prompt)
    || !(typed || canFinishDictation(prompt))
    || !boxSends(mode);
  const options = $('chat-send-options');
  // A poll can move Send into or out of the split button while it has
  // focus. Never turn a focused queue choice into an immediate send.
  const focused = document.activeElement;
  if (cue.canQueue && options.hidden) {
    options.prepend(send);
    options.hidden = false;
    if (focused === send) send.focus({ preventScroll: true });
  } else if (!cue.canQueue && !options.hidden) {
    options.close();
    options.before(send);
    options.hidden = true;
    if (focused === send) send.focus({ preventScroll: true });
    else if (options.contains(focused)) prompt.focus({ preventScroll: true });
  }
  options.disabled = send.disabled;
  if (stop) {
    if (!showStop && focused === stop) prompt.focus({ preventScroll: true });
    stop.hidden = !showStop;
    const key = shortcutHint('stop-agent');
    stop.title = key ? `Stop the agent (${key})` : 'Stop the agent';
  }
  const message = {
    failed: `${agent} didn't start. Your prompt is saved.`,
    readonly: external && run.meta.status === 'running' && !isExternalConversation(run.meta) ? `You can reply when ${agent} asks a question.` : 'This run takes no messages.',
    starting: '',
    offline: `${agent} can't take messages here.`,
    detached: `Type into ${agent}'s own terminal.`,
    question: session.sending ? 'Sending your answer…' : '',
    working: '',
    busy: '',
    idle: reviewRound ? 'Re-check starts another review round in this run.' : '',
    answered: '',
  }[mode];
  const override = session.status && session.status.until > Date.now() ? session.status : null;
  const extensionStatus = message ? null : [...(session.extensionStatus?.values() || [])][0] || null;
  status.classList.toggle('error', override ? override.tone === 'error' : extensionStatus?.tone === 'error');
  const text = override ? override.text : message || extensionStatus?.text || '';
  status.hidden = !text;
  effortBadge.hidden = !(badge.text || badge.speedName);
  const action = override || message ? null : extensionStatus?.action || null;
  if (status.textContent !== text + (action ? ` ${action.label}` : '')) {
    status.textContent = action ? '' : text;
    if (action) {
      const said = document.createElement('span');
      said.textContent = said.title = text;
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'chat-status-action';
      link.textContent = action.label;
      link.setAttribute('aria-label', action.about);
      link.addEventListener('click', () => action.run());
      status.append(said, ' ', link);
    }
  }
  renderChatSwitcher();
  syncComposerExtensions();
}

// Plugins add buttons to the composer's action row through
// extendChatComposer(render). `render` gets {runId, mode, meta, live, slot, setStatus,
// setPlanStart, showAutoMerge} when Chat mounts and whenever the run's mode,
// harness, phase or status changes; it owns its own elements in `slot`, and
// setStatus(text, tone, action) puts a lasting line under the prompt ('' clears
// it), ending in a link for `action`: { label, about, run }.
// setPlanStart(true) says this run's plan starts its build by itself, and
// setPlanStart(false, true) that the build ships by itself once you start it.
// showAutoMerge(enabled) draws that flip's badge at once and returns
// {id, takeBack}: the badge stays until the conversation brings the flip saved
// under `id`, or takeBack() removes it. The returned function unregisters.
const composerExtensions = new Set();

function composerContext(render) {
  const { runId, root, run, session, view } = mounted;
  return {
    runId, mode: view.mode, meta: run.meta || {}, live: LIVE_SSE_STATUSES.has(run.meta?.status),
    slot: root.querySelector('.chat-plugin-actions'),
    setStatus(text, tone = '', action = null) {
      session.extensionStatus ||= new Map();
      const current = session.extensionStatus.get(render);
      if (text ? current?.text === text && current?.tone === tone && current?.action?.label === action?.label : !current) return;
      if (text) session.extensionStatus.set(render, { text, tone, action });
      else session.extensionStatus.delete(render);
      if (chatMounted(runId)) syncComposer();
    },
    setPlanStart(automatic, ships = false) {
      session.planStarters ||= new Set();
      session.planShippers ||= new Set();
      if (session.planStarters.has(render) === automatic && session.planShippers.has(render) === ships) return;
      for (const [set, on] of [[session.planStarters, automatic], [session.planShippers, ships]]) {
        if (on) set.add(render);
        else set.delete(render);
      }
      if (chatMounted(runId)) renderChat();
    },
    showAutoMerge(enabled) {
      const id = randomId();
      session.pressedAutoMerge ||= new Map();
      session.pressedAutoMerge.set(id, { id, at: new Date().toISOString(), enabled });
      if (chatMounted(runId)) renderChat();
      return { id, takeBack() {
        if (session.pressedAutoMerge.delete(id) && chatMounted(runId)) renderChat();
      } };
    },
  };
}

function syncComposerExtensions(force = false) {
  if (!mounted) return;
  const { run, view } = mounted;
  const meta = run.meta || {};
  const prUrls = Array.isArray(meta.prUrls) ? meta.prUrls.join(',') : '';
  const key = [
    view.mode, meta.harness, meta.phase, meta.status, Boolean(meta.mergeQueued),
    meta.mainRepoPath || '', meta.mergeBranch || '', meta.baseBranch || '',
    meta.defaultBranch || '', meta.prUrl || '', prUrls,
    meta.source === 'pr' ? meta.sourceUrl || '' : '',
  ].join('|');
  if (!force && mounted.extensionKey === key) return;
  mounted.extensionKey = key;
  for (const render of composerExtensions) render(composerContext(render));
}

export function extendChatComposer(render) {
  composerExtensions.add(render);
  if (mounted?.root.isConnected) render(composerContext(render));
  return () => {
    composerExtensions.delete(render);
    for (const session of sessions.values()) {
      session.extensionStatus?.delete(render);
      session.planStarters?.delete(render);
      session.planShippers?.delete(render);
    }
    if (mounted?.root.isConnected) renderChat();
  };
}

// A card's action settled. Draw Chat again from what the card now holds, since
// a refresh that finds nothing new on the server draws nothing, then poll.
function settleChatCard() {
  if (mounted?.root.isConnected) renderChat();
  schedulePoll(0);
  refresh({ force: true });
}

// Plugins add cards above the composer through extendChatBanners(render).
// `render` gets {runId, agent, meta, data, pullRequests, slot, onSettled, askAgent, agentAsked}
// whenever Chat draws and owns its elements inside `slot`; returning `{waitingOnYou: true}`
// marks the conversation as waiting on the user. `askAgent(text, usage)` sends this
// run's agent a message and resolves to '' or why it did not go; it is null when
// the run cannot take work. `agentAsked(matches)` says whether the agent has such a
// message now: on its way, queued or being worked on. The returned function unregisters.
const bannerExtensions = new Set();

function syncBannerExtensions(pullRequests, items) {
  if (!mounted) return false;
  const { runId, root, run, session, view } = mounted;
  const slot = root.querySelector('.chat-plugin-banners');
  if (!slot) return false;
  let waiting = false;
  const context = {
    runId, agent: chatAgentName(run.meta), meta: run.meta || {}, data: session.data || {},
    pullRequests, slot, onSettled: settleChatCard,
    askAgent: canWorkInRun(run, view.mode) ? (text, usage) => sendCardMessage(runId, session, text, usage) : null,
    agentAsked: matches => session.outbox.some(entry => entry.state === 'sending' && matches(entry.text))
      || agentHasRequest(session, items, view.working, matches),
  };
  for (const render of bannerExtensions) {
    if (render(context)?.waitingOnYou) waiting = true;
  }
  slot.hidden = !slot.childElementCount || [...slot.children].every(child => child.hidden);
  return waiting;
}

export function extendChatBanners(render) {
  bannerExtensions.add(render);
  if (mounted?.root.isConnected) renderChat();
  return () => {
    bannerExtensions.delete(render);
    // Disposing plugins on pagehide must not start requests for the other
    // banners. WebKit rejects those requests as the page goes away.
    if (!artifactPageUnloading && mounted?.root.isConnected) renderChat();
  };
}

async function sendChat({ queueOnly = false } = {}) {
  const composer = mounted;
  if (!composer || $('chat-send').disabled) return;
  const { runId, session, skillInvocation } = composer;
  const external = composer.run.meta.externalRun;
  const prompt = $('chat-prompt');
  const answering = composer.view.mode === 'question';
  if (canFinishDictation(prompt)) {
    const question = pendingQuestionKey(composer.run);
    composer.finishingDictation = true;
    syncComposer();
    let completed;
    try { completed = await finishDictation(prompt); }
    finally {
      composer.finishingDictation = false;
      if (mounted === composer) syncComposer();
    }
    if (!completed || mounted !== composer || $('chat-send').disabled
        || answering !== (composer.view.mode === 'question') || question !== pendingQuestionKey(composer.run)
        || external?.generation !== composer.run.meta.externalRun?.generation) return;
  }
  const privateReport = prompt.hasAttribute('data-private-report');
  if (privateReport && (!await stageReportFiles(prompt) || mounted !== composer || $('chat-send').disabled)) return;
  if (queueOnly && $('chat-send-options').hidden) return;
  await submitReply(runId, session, prompt, { skillInvocation, answering, privateReport, queueOnly, external });
}

// Sends what a message box holds, from Chat or from Pull request. The words leave
// the box at once and come back if they did not go. Returns why they did not,
// or '' once Orc has them.
async function submitReply(runId, session, prompt, { skillInvocation, answering, privateReport, queueOnly, external, from = 'Chat', ...sent }) {
  const original = prompt.value;
  const typed = composerText(original).trim();
  const attachments = window.orcTextareaAttachments?.(prompt) || [];
  const draft = (window.orcAppendAttachmentReferences?.(typed, prompt) ?? typed).trim();
  if (!draft) return '';
  if (!answering) trackUsage('chat.send', `${from} › Send message`, { attachments: attachments.length });
  cancelDictation(prompt);
  session.sending = true;
  const submitted = { text: original, attachments, privateReport };
  session.pendingReply = submitted;
  saveReplyRecovery(session);
  clearChatDraft(prompt);
  const sentQuestions = markSentQuestions(runId);
  const failed = (unconfirmed = false) => {
    if (!restoreFailedDraft(session, submitted, prompt)) session.savedReplies.push({ ...submitted, unconfirmed });
  };
  let error;
  if (external) error = await postChat(runId, session, draft, draft, { ...sent, sentQuestions, failed, generation: external.generation });
  else if (answering) error = await postAnswer(runId, session, draft, sentQuestions, failed, sent.onSent);
  else {
    const displayText = displayCommand(skillInvocation.mentions(draft));
    const text = await skillInvocation(draft);
    error = await postChat(runId, session, text, displayText, { ...sent, sentQuestions, failed, queueOnly });
  }
  session.pendingReply = null;
  saveReplyRecovery(session);
  return error;
}

// Pull request has a message box of its own for the same conversation: Chat's
// draft, words and way to send. Chat may not be mounted, so the host's word
// on whether the agent is working stands in for the transcript's.
export function chatBox(run) {
  const session = sessionFor(run.id);
  const view = { mode: composerMode(run, session, agentWorking(run.meta), false) };
  const words = messageBoxWords(run, view, session.data);
  const sends = boxSends(view.mode);
  return { ...words, tip: sends ? words.tip : `${words.agent} can't take messages right now.`,
    data: session.data, sending: Boolean(session.sending || session.switching), sends, answering: view.mode === 'question' };
}

// `onSent` runs when the message went straight to the agent, not the queue, and
// `onLaunched` with the new run when it started a new conversation.
export async function sendFromBox(run, prompt, { from, skillInvocation, onSent, onLaunched }) {
  const session = sessionFor(run.id);
  if (session.switching) return 'The session is still switching. Try again once it has.';
  if (session.sending) return 'Another message is still being sent. Try again.';
  const { sends, answering, tip } = chatBox(run);
  if (!sends) return tip;
  return submitReply(run.id, session, prompt, { from, skillInvocation, onSent, onLaunched, answering, external: run.meta.externalRun });
}

// The Terminal button types its command into a new terminal tab of the
// run without pressing Enter, so the user reads it and runs it there. The
// agent and the composer are left alone.
function typeInTerminal(command) {
  if (!mounted) return;
  trackUsage('chat.terminal-command', 'Chat › Type command in terminal');
  postOpenTerminal(mounted.runId, command);
}

function markUnconfirmed(runId, session, entry, sentQuestions, body) {
  session.unconfirmed = true;
  session.outbox = session.outbox.filter(other => other !== entry);
  settleSentQuestions(runId, sentQuestions);
  if (body?.error) setStatus(session, body.error, 'error', 12000);
}

function updateReplyQueue(session, body) {
  if (Array.isArray(body.items)) session.data.queued = body.items;
  if (body.held || body.sent && session.data.focusPaused) {
    session.data.queueHeld = !!body.held;
    session.data.runPause = body.runPause || null;
    session.data.focusPaused = !!body.focusPaused;
    session.data.queueError = body.lastError || null;
    session.data.queueUncertain = !!body.uncertain;
  }
}

// Returns why the message did not go, or '' once it has. `quiet` leaves that
// to the caller's own card instead of the line beside the message box.
async function postChat(runId, session, text, displayText, { failed, onSent, onLaunched, onAccepted, queueOnly, generation, quiet = false, sentQuestions = markSentQuestions(runId) } = {}) {
  const queueAtSend = session.data.queued;
  const entry = { id: ++outboxSeq, text, displayText,
    state: 'sending', at: Date.now(), seen: nextPromptIndex(session, text) };
  session.outbox.push(entry);
  followSentMessage(runId, session, renderChat);
  let response = null, body = {};
  try {
    response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-send`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(queueOnly ? { text, queueOnly } : { text, generation }),
    });
    body = await response.json().catch(() => ({}));
  } catch (error) { response = null; }
  session.sending = false;
  const here = chatMounted(runId);
  const refusal = body.error || 'Message not sent. Try again.';
  if (uncertainReply(response, body)) {
    if (body?.code !== 'uncertain' && body?.retryable !== false) failed?.(true);
    markUnconfirmed(runId, session, entry, sentQuestions, body);
  } else if (!response.ok) {
    session.outbox = session.outbox.filter(other => other !== entry);
    releaseSentQuestions(runId, sentQuestions);
    failed?.();
    if (!quiet) setStatus(session, refusal, 'error');
    if (here) announce(`Message not sent: ${body.error || 'try again'}`);
  } else {
    settleSentQuestions(runId, sentQuestions);
    onAccepted?.();
    // Sending un-settles a settled run on the host; move its sidebar row now.
    refresh({ force: true });
    if (body.state === 'launched') {
      session.outbox = session.outbox.filter(other => other !== entry);
      // The answer shows in the new run, so here only this says it was given.
      if (session.replyOffer) session.replyOffer.sent = true;
      onLaunched?.(body.childRunId);
      if (here) announce('Started a new run');
      if (here && body.childRunId) location.hash = encodeURIComponent(body.childRunId);
    } else if (body.queued) {
      session.outbox = session.outbox.filter(other => other !== entry);
      // A poll can already have shown the prompt that this older response
      // calls queued. Let the next poll settle any intervening queue change.
      if (queueAtSend === session.data.queued) updateReplyQueue(session, body);
      if (here && promptCount(session, text) <= entry.seen) announce('Message queued');
    } else {
      entry.state = body.steered ? 'steered' : 'sent';
      if (body.steerId) entry.steerId = body.steerId;
      onSent?.(entry);
      if (here) announce('Message sent');
    }
  }
  if (here) {
    renderChat();
    schedulePoll(250);
  }
  return response?.ok ? '' : response ? refusal : 'Orc did not answer, so this may not have started. Check the run before you try again.';
}

// The answer goes through the same route as the question card's picks, which
// pastes it into the pane's open question instead of a new prompt.
async function postAnswer(runId, session, text, sentQuestions, failed, onSent) {
  followSentMessage(runId, session);
  let response = null, body = {};
  try {
    response = await fetch(`/runs/${encodeURIComponent(runId)}/answer-question`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
    });
    body = await response.json().catch(() => ({}));
  } catch { response = null; }
  session.sending = false;
  const here = chatMounted(runId);
  if (!response || !response.ok) {
    releaseSentQuestions(runId, sentQuestions);
    failed();
    const refusal = body.error || 'Answer not sent. Try again.';
    setStatus(session, refusal, 'error');
    if (here) {
      announce(`Answer not sent: ${body.error || 'try again'}`);
      renderChat();
    }
    return refusal;
  }
  settleSentQuestions(runId, sentQuestions);
  if (!body.queued) onSent?.();
  if (here) {
    announce(body.queued ? 'Answer queued' : 'Answer sent');
    syncComposer();
    schedulePoll(250);
  }
  refresh({ force: true });
  return '';
}

// A button's message to this run's agent, as if the user had typed it: Fix it
// on the checks and deploy cards, Fix here on a follow-up, and a reply's own
// offers. Returns what postChat does. `onAccepted` runs once Orc has taken the
// message, sent or queued; an unconfirmed one never counts.
function sendButtonMessage(runId, session, text, [usageId, usageLabel], options) {
  if (session.sending || !text) return 'Another message is still being sent. Try again.';
  trackUsage(usageId, usageLabel);
  session.sending = true;
  syncComposer();
  return postChat(runId, session, text, text, options);
}

// A message from a card that says itself how it went: the steps card, and
// Checks in Pull request. Answers '' once Orc has taken it, or why not.
async function sendCardMessage(runId, session, text, usage) {
  let accepted = false;
  const error = await sendButtonMessage(runId, session, text, usage, { quiet: true, onAccepted: () => { accepted = true; } });
  return accepted ? '' : error || 'Orc could not confirm this was sent. Check the chat before you try again.';
}
export const sendCheckFix = (runId, text, usage) => sendCardMessage(runId, sessionFor(runId), text, usage);

const refreshPictures = 'Retake all outdated walkthrough screenshots at the current branch commit. Keep the original Before pictures, update the walkthrough and its captions, and leave the code unchanged. Do not push, merge or open a pull request.';

export function canRefreshPictures(run) {
  return run && !isSettledByHand(run.id) && !isMerged(run.meta) && !run.meta.broughtToMainAt
    && !run.meta.mergeQueued && !['merged', 'closed'].includes(run.meta.prState)
    && canWorkInRun(run, composerMode(run, null, agentWorking(run.meta), !!launchAttempts.forRun(run.id)?.starting));
}

export function requestPictures(run) {
  if (!canRefreshPictures(run)) return 'This run can no longer take work.';
  const session = sessionFor(run.id);
  if (session.switching) return 'Wait for the session to finish switching, then try again.';
  if (session.unconfirmed || session.data.queueUncertain) return UNCONFIRMED;
  if (session.requestingPictures) return session.requestingPictures;
  const matches = text => text === refreshPictures;
  if ([...session.outbox, ...(session.data.queued || [])].some(entry => matches(entry.text))
      || (agentWorking(run.meta) && activeRequest(orderedItems(session), matches))) return '';
  session.requestingPictures = sendCardMessage(run.id, session, refreshPictures, ['chat.refresh-pictures', 'Walkthrough › Refresh screenshots'])
    .finally(() => { session.requestingPictures = null; });
  return session.requestingPictures;
}

// The deploy cards' Retry deploy, Dismiss and Don't ask: one POST each, then a poll so
// the card, the done bar and the sidebar follow the new record.
const DEPLOY_ACTIONS = {
  'deploy-retry': { done: 'Deploying again', failed: 'Could not retry the deploy' },
  'deploy-setup-dismiss': { done: "Orc won't ask for this project", failed: 'Could not save that' },
  'deploy-dismiss': { done: 'Deploy failure dismissed', failed: 'Could not dismiss the deploy' },
};
const postDeploy = (runId, action, body = {}) => fetch(`/runs/${encodeURIComponent(runId)}/${action}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function offerDeployUndo(runId) {
  const change = body => async () => {
    const response = await postDeploy(runId, 'deploy-dismiss', body).catch(() => null);
    const { error } = response?.ok ? {} : await response?.json().catch(() => ({})) || {};
    if (!response?.ok) return { message: error || 'Could not change the deploy. Try again.', gone: refusedForGood(response?.status) };
    refresh({ force: true });
    schedulePoll(0);
    return null;
  };
  const deployOf = () => runs.find(run => run.id === runId)?.meta?.deploy;
  const { requestedAt } = deployOf() || {};
  // A retry that fails too is another failure, with its own Dismiss.
  const failed = () => {
    const deploy = deployOf();
    return deploy?.state === 'failed' && !deploy.supersededBy && deploy.requestedAt === requestedAt;
  };
  offerChatUndo({ key: `deploy:${runId}`, runId, title: 'Dismissed the deploy failure', back: 'The deploy failure is back',
    stands: failed, canRedo: failed, restore: change({ undo: true }), again: change({}) });
}

async function deployAction(runId, action, button) {
  const words = DEPLOY_ACTIONS[action];
  button.disabled = true;
  try {
    const response = await postDeploy(runId, action);
    const body = await response.json().catch(() => ({}));
    if (response.ok && action === 'deploy-dismiss') offerDeployUndo(runId);
    if (!mounted || mounted.runId !== runId) return;
    if (!response.ok) setStatus(mounted.session, body.error || words.failed, 'error');
    else {
      announce(words.done);
      // The sidebar and This run is done read the run's meta, not the card.
      refresh({ force: true });
    }
    schedulePoll(0);
  } catch (error) {
    if (mounted) setStatus(mounted.session, words.failed, 'error');
  } finally {
    button.disabled = false;
  }
}

// Update now on a merged Orc change: the installer takes it from here, and Orc
// restarts under this page when it is done.
async function updateNow(runId, button) {
  button.disabled = true;
  trackUsage('chat.update-now', 'Chat › Update now');
  const error = await installUpdateNow();
  if (!mounted || mounted.runId !== runId) return;
  const { session } = mounted;
  if (error) {
    button.disabled = false;
    setStatus(session, error, 'error');
  } else if (session.data.orcUpdate) {
    session.data.orcUpdate = { ...session.data.orcUpdate, state: 'installing' };
    renderChat();
  }
  schedulePoll(0);
}

// A watch card's Pause or Turn on, then a poll so the card follows.
async function watchToggle(runId, button) {
  const enabled = button.dataset.enabled === 'true';
  button.disabled = true;
  try {
    await toggleWatch(button.dataset.watch, enabled);
    announce(enabled ? 'Watch turned on' : 'Watch paused');
  } catch (error) {
    if (mounted?.runId === runId) setStatus(mounted.session, error.message, 'error');
  } finally {
    button.disabled = false;
    schedulePoll(0);
  }
}

async function stopChat(event, stop = $('chat-stop'), { backgroundOnly = false } = {}) {
  if (!mounted) return;
  const { runId, session } = mounted;
  // Disabling the button drops keyboard focus, and success removes it.
  const byKeyboard = backgroundOnly && stop.matches(':focus-visible');
  stop.disabled = true;
  setStatus(session, 'Stopping…');
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-stop`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(backgroundOnly ? { backgroundOnly: true } : {}),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) setStatus(session, body.error || 'Could not stop the agent', 'error');
    else if (backgroundOnly) {
      setStatus(session, 'Background task stopped');
      announce('Background task stopped');
      if (byKeyboard && chatMounted(runId)) $('chat-prompt')?.focus({ preventScroll: true });
      refresh({ force: true });
    } else {
      setStatus(session, 'Stop sent');
      announce('Stop sent');
    }
  } catch (error) {
    setStatus(session, 'Could not stop the agent', 'error');
  } finally {
    stop.disabled = false;
    if (chatMounted(runId)) schedulePoll(300);
  }
}

// Puts a message that left the queue in the run's message box, after what is
// there, or in its draft while its Chat is not open.
function recomposeMessage(runId, text) {
  const prompt = openMessageBox(runId);
  const before = prompt ? prompt.value : readDraft(runId);
  const value = before.trim() ? `${before.trimEnd()}\n\n${text}` : text;
  if (!prompt) return saveDraft(runId, value, readDraftAttachments(runId));
  prompt.value = value;
  prompt.dispatchEvent(new Event('input', { bubbles: true }));
}

// `recompose` puts the message back in the composer as it leaves the queue,
// for a queue the run will no longer send.
async function unqueue(itemId, recompose = false) {
  if (!mounted) return;
  const { runId, session } = mounted;
  const entry = (session.data.queued || []).find(item => item.id === itemId);
  // A poll already on its way may still list it; the next one must not read
  // its absence as a send.
  (session.unqueued ??= new Set()).add(itemId);
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/follow-ups/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      session.unqueued.delete(itemId);
      return setStatus(session, body.error || 'Could not remove that message', 'error');
    }
    session.data.queued = Array.isArray(body.items) ? body.items : [];
    if (entry?.chatSubmission) {
      session.outbox = session.outbox.filter(other => other.chatSubmission !== entry.chatSubmission);
      session.expanded.delete(`answers:${entry.chatSubmission}`);
    }
    if (recompose && entry) recomposeMessage(runId, entry.text);
    // Plan notes and answers are not the user's own words to send again.
    if (!recompose && entry?.text && !entry.note && !entry.chatSubmission && !entry.gateAnswers) {
      // Never back in the queue, which could send it. Edited there, it has no redo.
      offerChatUndo({ key: `queued:${itemId}`, runId, title: 'Removed a message from the queue', back: 'The message is back in the message box',
        restore: () => recomposeMessage(runId, entry.text) });
    } else announce(recompose ? 'Moved to the composer' : 'Removed from the queue');
  } catch (error) {
    session.unqueued.delete(itemId);
    setStatus(session, 'Could not remove that message', 'error');
  }
  if (chatMounted(runId)) renderChat();
}

// Linked commands, plugin requests and terminal output share the composer's
// normal draft and attachment handling. Pasting the same one twice keeps one copy.
function pasteCommand(command) {
  const prompt = $('chat-prompt');
  if (!mounted || !prompt || prompt.disabled || typeof command !== 'string' || !command.trim()) return false;
  const existing = prompt.value.split('\n').map(line => line.trim()).join('\n');
  const incoming = command.trim().split('\n').map(line => line.trim()).join('\n');
  if (!`\n${existing}\n`.includes(`\n${incoming}\n`)) {
    prompt.value = prompt.value ? `${prompt.value}\n${command}` : command;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    announce('Pasted into the chat box');
  }
  prompt.focus();
  prompt.setSelectionRange(prompt.value.length, prompt.value.length);
  return true;
}

// Text and marked-up pictures both return to this run's unsent draft.
export function chatDraftPrompt(run) {
  if (!chatTabAvailable(run)) return null;
  if (!chatMounted(run.id)) {
    history.pushState(null, '', `#${encodeURIComponent(run.id)}/${CHAT_KEY}`);
    openRun(run.id, CHAT_KEY);
  }
  return chatMounted(run.id) ? $('chat-prompt') : null;
}

export function draftInChat(run, text) {
  return Boolean(chatDraftPrompt(run)) && pasteCommand(text);
}

function closeQueueChoice() {
  const id = mounted.queueChoice?.id;
  mounted.queueChoice = null;
  renderChat();
  mounted.list.querySelector(`[data-send-now="${CSS.escape(id)}"]`)?.focus();
}

// The bubble moves to the outbox at once, so it never vanishes between the
// queue and the transcript.
async function sendNow(itemId, interruptTurn) {
  if (!mounted || mounted.session.sendingNow) return;
  const { runId, session } = mounted;
  const item = (session.data.queued || []).find(entry => entry.id === itemId);
  if (!item) return;
  const text = item.text || '';
  const existing = item.chatSubmission && session.outbox.find(entry => entry.chatSubmission === item.chatSubmission);
  const entry = existing || { id: ++outboxSeq, queueId: itemId, text, note: item.note, resumed: item.resumed, gateAnswers: item.gateAnswers, chatSubmission: item.chatSubmission,
    at: Date.now(), seen: nextPromptIndex(session, text, item.resumed) };
  entry.state = 'sending';
  if (!existing) session.outbox.push(entry);
  session.sendingNow = itemId;
  const sentQuestions = markSentQuestions(runId);
  followSentMessage(runId, session, renderChat);
  let response, body = {};
  try {
    response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-send-now`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: itemId, interruptTurn }),
    });
    body = await response.json();
  } catch { response = null; }
  if (uncertainReply(response, body)) {
    markUnconfirmed(runId, session, entry, sentQuestions, body);
  } else if (!response.ok) {
    releaseSentQuestions(runId, sentQuestions);
    session.outbox = session.outbox.filter(other => other !== entry);
    setStatus(session, body.error || 'Could not send that message', 'error');
  } else {
    settleSentQuestions(runId, sentQuestions);
    entry.state = 'sent';
    updateReplyQueue(session, body);
    if (chatMounted(runId)) announce('Message sent');
    refresh({ force: true });
  }
  session.sendingNow = null;
  if (chatMounted(runId)) {
    renderChat();
    schedulePoll(250);
  }
}

async function showDiffFile(runId, row) {
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  for (const type of ['pointerdown', 'keydown', 'click', 'hashchange', 'wheel']) {
    window.addEventListener(type, cancel, { capture: true, signal });
  }
  cancelChatGlide();
  recordChatScroll(mounted.scroller, mounted.session);
  row.parentElement.querySelector('.chat-files-note')?.remove();
  row.setAttribute('aria-busy', 'true');
  try {
    const result = await openBranchFile(runId, row, signal).catch(() => ({ failed: true }));
    if (!result || signal.aborted || !row.isConnected || mounted?.runId !== runId) return;
    const { failed, download, source } = result;
    const message = failed ? 'Couldn’t load the branch diff.' : download ? 'This preview is incomplete.'
      : source ? 'No branch diff for this file.' : 'No branch diff or source for this file.';
    const note = document.createElement('div');
    note.className = 'chat-files-note';
    note.innerHTML = `<span role="status" tabindex="-1">${message}</span>
      ${failed ? '<button type="button" data-retry-file>Try again</button>' : ''}
      ${download ? `<a href="${esc(download)}" download="diff.patch">Download full diff</a>` : ''}
      ${source ? `<button type="button" data-chat-file="${esc(row.dataset.chatFile)}">View source</button>` : ''}
      <button type="button" data-branch-files>View all branch changes</button>`;
    row.after(note);
    note.querySelector('[role="status"]').focus({ preventScroll: true });
    note.scrollIntoView({ block: 'nearest' });
  } finally {
    row.removeAttribute('aria-busy');
    cancel();
  }
}

async function retryTurn(runId, turn, button) {
  button.disabled = true;
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-retry`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ turn }) });
    const body = await response.json().catch(() => ({}));
    if (!mounted || mounted.runId !== runId) return;
    if (!response.ok) setStatus(mounted.session, body.error || 'Could not retry', 'error');
    else announce('Retrying');
    schedulePoll(0);
  } catch (error) {
    if (mounted) setStatus(mounted.session, 'Could not retry', 'error');
  } finally {
    button.disabled = false;
  }
}

async function setLimitAuto(runId, turn, on, button) {
  button.disabled = true;
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-unstick`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: on ? 'limit-auto-on' : 'limit-auto-off', turn }),
    });
    const body = await response.json().catch(() => ({}));
    if (!mounted || mounted.runId !== runId) return;
    if (!response.ok) setStatus(mounted.session, body.error || 'Could not change that', 'error');
    else announce(on ? 'Orc will continue this run on its own' : 'Orc won’t continue this run on its own');
    await refresh({ force: true });
  } catch (error) {
    if (mounted) setStatus(mounted.session, 'Could not change that', 'error');
  } finally {
    button.disabled = false;
  }
}

async function unstickTurn(runId, mode, button) {
  button.disabled = true;
  const isFresh = mode === 'fresh_session';
  setStatus(mounted.session, isFresh ? 'Starting fresh session…' : 'Continuing…');
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/chat-unstick`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: mode || 'auto' }),
    });
    const body = await response.json().catch(() => ({}));
    if (!mounted || mounted.runId !== runId) return;
    if (!response.ok) {
      setStatus(mounted.session, body.error || 'Could not continue', 'error');
    } else {
      mounted.session.data.turnFailure = null;
      announce(isFresh ? 'Fresh session started' : 'Continuing');
      setStatus(mounted.session, isFresh ? 'Fresh session started' : 'Continuing');
      await refresh({ force: true });
    }
    schedulePoll(0);
  } catch {
    if (mounted) setStatus(mounted.session, 'Could not continue', 'error');
  } finally {
    button.disabled = false;
  }
}

onRunDiffFiles(runId => { if (mounted?.runId === runId) renderChat(); });
// The Ship line links the run's files only while the side panel is shut.
function refreshChatLayout() {
  if (mounted?.root.isConnected) renderChat();
}
document.addEventListener('orc:side-panel', refreshChatLayout);
document.addEventListener('orc:walkthrough-closed', ({ detail }) => followPictures(mounted, detail));
prPanelSheet?.addEventListener('change', refreshChatLayout);

export function canSetUpDeploys(runId) {
  return chatMounted(runId) && composerTakesMessage(mounted.view.mode)
    && !!(mounted.session.data.deploySetupManual || mounted.session.data.deploySetup);
}

export function setUpDeploys(runId) {
  if (canSetUpDeploys(runId)) return chatAction('deploy-setup');
}

async function chatAction(action, button) {
  if (!mounted) return;
  const { runId, run, session } = mounted;
  if (action === 'evals-site') return makeEvalsSite(runId, button);
  if (action === 'reread') {
    const shown = mounted;
    if (shown.rereading) return;
    shown.rereading = true;
    renderChat();
    clearTimeout(pollTimer);
    pollTimer = 0;
    // Busy long enough to see, however fast the answer comes.
    await Promise.all([pollChat(), new Promise(resolve => setTimeout(resolve, 500))]);
    shown.rereading = false;
    if (mounted === shown) renderChat();
    return;
  }
  if (action === 'back') {
    restoreFailedLaunchPrompt(runId);
    location.hash = 'new';
    return;
  }
  // The diff docks beside the Chat (⌘B), so the conversation stays in view.
  // The Ship line's link counts every file the run changed, so it opens the
  // diff that lists them: the last turn alone may have changed none.
  if (action === 'turn-changes' || action === 'try-here') {
    revealDiffPanel('diff', { version: button.dataset.version, edit: action === 'try-here', focus: true });
    return;
  }
  if (action === 'run-diff') {
    const onShipLine = !!button.closest('.chat-ship-diff');
    // The Ship line's link gives way to the panel it opened, so focus goes there with it.
    revealDiffPanel('diff', { scope: 'branch', focus: onShipLine });
    return;
  }
  if (action === 'pr-description') {
    // WebKit leaves focus where it was on a press, and the panel gives it back.
    button.focus({ preventScroll: true });
    if (descriptionOpen()) toggleDiffPanel();
    else revealDiffPanel('pr', { focus: true });
    return;
  }
  if (action === 'clips') {
    openAssetClips(run, mounted.cardClips.get(button.dataset.clipsRow), { opener: button });
    return;
  }
  if (action === 'retry') { retryTurn(runId, Number(button.dataset.turn), button); return; }
  if (action === 'unstick') { unstickTurn(runId, button.dataset.unstickMode || 'auto', button); return; }
  if (action === 'limit-auto') { setLimitAuto(runId, Number(button.dataset.turn), button.dataset.limitAuto === 'on', button); return; }
  if (action === 'stop-background') { stopChat(null, button, { backgroundOnly: true }); return; }
  if (action === 'deploy-log' || action === 'deploy-setup') {
    await loadStyle('/chat-deploy-dialogs.css');
    if (mounted?.session !== session) return;
  }
  if (action === 'deploy-log') { openDeployLog(runId, session.data.deploy); return; }
  if (action === 'deploy-fix') {
    const session = mounted.session;
    const { deploy } = session.data;
    if (deploy) {
      const key = deployAttemptKey(deploy);
      sendButtonMessage(runId, session, deployFixRequest(deploy), ['chat.fix-deploy', 'Chat › Fix failed deploy'], {
        onSent: entry => { session.fixingDeploy = { key, entryId: entry.id }; },
      });
    }
    return;
  }
  if (action === 'deploy-setup') {
    const setup = session.data.deploySetupManual || session.data.deploySetup;
    if (setup) {
      openDeploySetup(runId, setup, { agent: chatAgentName(run.meta),
        ask: text => sendButtonMessage(runId, session, text, ['chat.deploy-setup', 'Chat › Set up deploys'], {
          quiet: true, onAccepted: () => { session.requestedDeploySetup = true; },
        }), asked: focusReplyBox, queued: () => {
          session.requestedDeploySetup = true;
          if (chatMounted(runId)) {
            renderChat();
            schedulePoll(0);
            focusReplyBox();
          }
          showToast('Cloudflare deploy queued');
        } });
    }
    return;
  }
  if (action === 'update-now') { updateNow(runId, button); return; }
  if (action in DEPLOY_ACTIONS) { deployAction(runId, action, button); return; }
  if (action === 'offer') { sendOffer(Number(button.dataset.offer)); return; }
  if (action === 'offer-setup') { toggleOfferSetup(); return; }
  if (action === 'offer-close') { closeOffers(); return; }
  if (action === 'switch-model') { openChatSwitcher(); return; }
  if (action === 'deploy-offer') {
    const entry = session.data.settingChanges?.find(item => item.id === button.dataset.change);
    if (!entry?.deployOffer) return;
    try {
      await decideDeployOffer(entry.deployOffer, button);
      delete entry.deployOffer;
      if (chatMounted(runId)) {
        renderChat();
        schedulePoll(0);
        if (button.dataset.decision === 'skip') {
          document.querySelector(`[data-change="${CSS.escape(entry.id)}"]`)?.closest('.chat-setting-change')
            ?.querySelector('.chat-setting-edit')?.focus({ preventScroll: true });
        }
      }
    } catch (error) {
      showToast(error.message);
    }
    return;
  }
  if (action === 'undo-setting') { undoChatSetting(runId, button); return; }
  if (action === 'undo-run-action') { undoRunControlAction(runId, button); return; }
  if (action === 'undo-automation') { undoAddedAutomation(runId, button); return; }
  if (action === 'watch-toggle') { watchToggle(runId, button); return; }
  if (action === 'address-feedback') { addressFeedback(run, session, button); return; }
  if (action === 'address-suggestions') { addressSuggestions(run, button); return; }
  if (action === 'address-pick') {
    // A menu pick only selects, as Push to PR's does: the main half takes its
    // name, and the pick is remembered for every review card on this device.
    const { value, label } = prAddressChoice(button.dataset.addressChoice);
    setAddressChoice(value);
    trackUsage('chat.address-pick', `Chat › Pick ${label}`);
    renderChat();
    announce(`${label} picked. Press ${label} to start it.`);
    return;
  }
  if (action === 'merge-pick') {
    const label = pickMergeMethod(button);
    if (!label) return;
    renderChat();
    announce(`${label} picked. Press ${label} to merge.`);
    return;
  }
  if (action === 'merge-pr') {
    mergePullRequest(button, () => { if (mounted?.runId === runId) renderChat(); }, rereadPullRequest);
    return;
  }
  if (action === 'point-at-main') { pointAtMain(runId, session, button.dataset.prUrl); return; }
  if (action === 'update-from-base') { updateFromBase(mounted.run, session, button); return; }
  if (action === 'dismiss-push') { dismissPushCard(runId, session, button); return; }
  if (action.startsWith('slack-ask')) { slackAskAction(action, button); return; }
  // The link itself opens the project's page; this rings its setting block.
  if (action === 'edit-dev-server') { requestDevServerSetup(button.dataset.project); return; }
  if (action === 'edit-deploy-command') { requestDeployCommandEdit(button.dataset.project); return; }
  if (action === 'edit-live-deployment') { requestLiveDeploymentEdit(button.dataset.project); return; }
  if (action === 'show-calendar') {
    const meeting = flashcardMeeting(mounted.run.meta);
    if (!meeting) return;
    trackUsage('chat.show-calendar', 'Chat › Show in Calendar');
    showInCalendar(meeting.key);
    return;
  }
  if (action === 'view-plan') {
    const target = chatPlanTarget(mounted.run);
    if (!target) return;
    trackUsage('chat.view-plan', 'Chat › View plan', { kind: target.kind, source: target.source });
    if (target.kind === 'reveal') revealPlan(mounted.run);
    else location.hash = target.hash;
    return;
  }
  if (action === 'pr-body-update') {
    if (session.sending || session.prBodyUpdating) return;
    trackUsage('chat.pr-body-update', 'Chat › Update PR body');
    const error = await updatePrBody(run, session);
    if (error) setStatus(session, error, 'error');
    return;
  }
  if (action === 'push-settings') {
    trackUsage('chat.push-settings', 'Chat › Change the default push');
    location.hash = SHIP_ACTION_SETTINGS_HASH;
    return;
  }
  if (action === 'push-pick') {
    // A menu pick only selects the push: the main half takes its name and
    // sends it on the next press (push-split.js).
    const choice = button.dataset.pushChoice;
    setPushPick(runId, choice);
    const { label } = prPushButton(run.meta || {}, choice);
    trackUsage('chat.push-pick', `Chat › Pick ${label}`);
    repaintPrRoundCard(runId);
    renderChat();
    announce(`${label} picked. Press ${label} to send it.`);
    return;
  }
  if (action === 'push') {
    if (session.sending || session.prBodyUpdating) return;
    sayRoundResult(run, session, await pushToPr(run, button.dataset.pushChoice));
    return;
  }
  if (action === 'post-replies') {
    // A pushed round whose replies did not all go out: the round card's retry.
    if (session.sending) return;
    trackUsage('chat.post-replies', 'Chat › Push comments');
    sayRoundResult(run, session, await sendRound(run, session, {
      action: 'pr-replies', body: { postReplies: true }, message: `PR action (${runId}): post replies`, label: 'Push comments',
    }));
    return;
  }
  if (action === 'review-round') {
    if (session.sending) return;
    trackUsage('chat.review-round', 'Chat › Re-check the PR');
    session.sending = true;
    syncComposer();
    await postChat(runId, session, REVIEW_ROUND_PROMPT, 'Re-check the PR');
    return;
  }
  if (action === 'review-next') {
    const href = button.closest('.chat-next-stack')?.dataset.href;
    if (!href) return;
    trackUsage('chat.review-next', 'Chat › Review next in stack');
    location.hash = href;
    return;
  }
  if (action === 'dismiss-done') {
    hideDoneBar(runId, button.closest('.chat-done')?.dataset.kind || 'done');
    renderChat();
    $('chat-prompt')?.focus();
    return;
  }
  if (action === 'settle') {
    await settleFromBar(runId, button, confirmedStepsLeft(mounted) === 0);
    return;
  }
  if (action === 'earlier') { showEarlier(); return; }
  if (action === 'wait-continue' || action === 'wait-stop') {
    const how = action === 'wait-continue' ? 'continue' : 'stop';
    button.disabled = true;
    try {
      const response = await fetch(`/runs/${encodeURIComponent(runId)}/run-wait`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: how }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) setStatus(session, body.error || 'Could not change the wait', 'error');
      else { announce(how === 'continue' ? 'Run continued' : 'Stopped waiting'); refresh({ force: true }).catch(() => {}); schedulePoll(0); }
    } catch {
      setStatus(session, 'Could not change the wait', 'error');
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (action === 'start-now') {
    button.disabled = true;
    try {
      const response = await fetch(`/runs/${encodeURIComponent(runId)}/start-now`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) setStatus(session, body.error || 'Could not start the run', 'error');
      else { announce('Run started'); refresh({ force: true }).catch(() => {}); schedulePoll(0); }
    } catch {
      setStatus(session, 'Could not start the run', 'error');
    } finally {
      button.disabled = false;
    }
    return;
  }
  const resuming = action === 'resume-queue';
  const endpoint = resuming ? 'chat-resume-queue' : 'open-session';
  const failure = resuming ? 'Could not resume the queue' : 'Could not open the session';
  button.disabled = true;
  try {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/${endpoint}`, { method: 'POST' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) setStatus(session, body.error || failure, 'error');
    else if (resuming) { announce('Queue resumed'); schedulePoll(0); }
    else announce('Terminal opened');
  } catch (error) {
    setStatus(session, failure, 'error');
  } finally {
    button.disabled = false;
  }
}

async function copyText(button, text) {
  // A page opened over plain http has no clipboard, which throws here too.
  try { await navigator.clipboard.writeText(text); } catch { return showToast('Copy failed'); }
  button.innerHTML = ICONS.check;
  announce('Copied');
  setTimeout(() => { button.innerHTML = ICONS.copy; }, 1200);
}

function wireChat(root, session) {
  const runId = session.runId;
  const prompt = $('chat-prompt');
  const scroller = root.querySelector('.chat-scroll');
  const jump = root.querySelector('.chat-jump');
  scroller.addEventListener('toggle', event => {
    const details = event.target;
    if (!details.matches('.linear-comparison') || !details.open) return;
    session.follow = false;
    details.scrollIntoView({ block: 'center' });
  }, true);
  prompt.addEventListener('orc:before-attach', event => {
    const meta = mounted?.run?.meta;
    if (meta?.route !== 'external') return;
    event.preventDefault();
    setStatus(session, `${chatAgentName(meta)} can’t take ${event.detail[0].name}. Send ${isExternalConversation(meta) ? 'it as text' : 'a text answer'}.`, 'error');
  });
  prompt.value = readDraft(runId);
  const attachments = readDraftAttachments(runId);
  if (session.refusedReport && !prompt.value && !attachments.length) {
    prompt.value = session.refusedReport.text;
    prompt.setAttribute('data-private-report', '');
    attachments.push(...session.refusedReport.attachments);
  }
  session.refusedReport = null;
  window.orcRestoreAttachments?.(prompt, attachments);
  prompt.closest('.newconv-prompt').querySelector('footer').insertAdjacentHTML('beforebegin',
    '<p id="chat-reply-cue" role="status" aria-atomic="true"></p><button type="button" id="chat-checked" class="chat-action" hidden>I’ve checked Chat</button>');
  $('chat-checked').addEventListener('click', () => {
    session.unconfirmed = false;
    saveReplyRecovery(session);
    syncComposer();
    prompt.focus();
  });
  prompt.setAttribute('aria-describedby', 'chat-reply-cue chat-status');
  $('chat-send').setAttribute('aria-describedby', 'chat-reply-cue');
  // The Slack ask's message box (chat-slack-ask.js): Slack's formatting keys,
  // paste, and the link field's Enter and Escape.
  root.addEventListener('keydown', event => {
    const editor = event.target.closest?.('[data-slack-editor]');
    if (editor && slackMentionKeydown(event, editor)) return;
    if (editor && slackEditorKeydown(event, editor) === 'link') startSlackLink(editor);
    const linkField = event.target.closest?.('[data-slack-link-url]');
    if (linkField && (event.key === 'Enter' || event.key === 'Escape') && !event.isComposing) {
      event.preventDefault();
      const section = slackAskSection(linkField);
      const draft = slackDraft(linkField.dataset.slackLinkUrl);
      if (event.key === 'Escape') linkField.value = '';
      if (section && draft) finishSlackLink(section, draft);
      return;
    }
    // Close the label choices before dismissing the whole draft.
    const askSection = event.key === 'Escape' && !event.isComposing && !event.defaultPrevented && slackAskSection(event.target);
    if (askSection) {
      event.preventDefault();
      const pencil = askSection.querySelector('[data-chat-action="slack-ask-edit-label"][aria-expanded="true"]');
      (pencil || askSection.querySelector('[data-chat-action="slack-ask-cancel"]'))?.click();
    }
  });
  root.addEventListener('paste', event => {
    const editor = event.target.closest?.('[data-slack-editor]');
    if (editor) slackEditorPaste(event, editor);
  });
  root.addEventListener('beforeinput', event => {
    const editor = event.target.closest?.('[data-slack-editor]');
    if (editor) slackEditorBeforeInput(event, editor);
  });
  root.addEventListener('input', event => {
    const box = event.target.closest?.('[data-slack-editor]');
    // A redraw mid-composition would end it: wait for compositionend.
    if (box) { if (!event.isComposing) updateSlackMention(box); return; }
    const field = event.target.closest?.('[data-slack-channel]');
    const draft = field && slackDraft(field.dataset.slackChannel);
    if (!draft) return;
    draft.channel = channelOf(field.value);
    draft.editLabel = false;
    if (draft.override) draft.override = null;
    const matches = draft.routes?.filter(route => route.channel === draft.channel);
    draft.route = matches?.length === 1 ? matches[0] : undefined;
    renderChat();
  });
  // The toolbar keeps the box's selection: a press never takes focus.
  root.addEventListener('mousedown', event => {
    if (event.target.closest?.('[data-slack-format], [data-slack-people]')) event.preventDefault();
  });
  // Scroll never bubbles: listen in the capture phase for the box's own.
  root.addEventListener('scroll', event => {
    if (event.target.matches?.('[data-slack-editor]')) placeSlackMention(event.target);
  }, { capture: true, passive: true });
  root.addEventListener('compositionend', event => {
    const box = event.target.closest?.('[data-slack-editor]');
    if (box) updateSlackMention(box);
  });
  // Moving the caret off an @term, by keys or a click, closes the list.
  root.addEventListener('keyup', event => {
    const box = /^(Arrow(Left|Right)|Home|End)$/.test(event.key) && event.target.closest?.('[data-slack-editor]');
    if (box) updateSlackMention(box);
  });
  root.addEventListener('click', event => {
    const box = event.target.closest?.('[data-slack-editor]');
    if (box) updateSlackMention(box);
  });
  root.addEventListener('focusout', event => {
    const box = event.target.closest?.('[data-slack-editor]');
    if (!box) return;
    // A redraw moves the box and may blur it for a moment: close only once
    // focus has really gone elsewhere.
    setTimeout(() => {
      if (box.isConnected && document.activeElement !== box) closeSlackMention(box, slackDraft(box.dataset.slackEditor));
    }, 0);
  });
  root.addEventListener('click', event => {
    const tool = event.target.closest?.('[data-slack-format]');
    const editor = tool && slackAskSection(tool)?.querySelector('[data-slack-editor]');
    if (editor && applyFormat(editor, tool.dataset.slackFormat) === 'link') startSlackLink(editor);
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && event.target.closest?.('.chat-row-offers')
      && mounted?.offers?.state.open && !mounted.list.querySelector('.chat-offer-setup orc-model-picker')?.details?.open) {
      event.preventDefault();
      toggleOfferSetup(false);
      return;
    }
    if (event.key === 'Escape' && mounted?.queueChoice && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      closeQueueChoice();
    }
  });
  const skillInvocation = mounted.skillInvocation = bindChatSkills(prompt, runId, { onCatalog: () => {
    skillsVersion += 1;
    if (chatMounted(runId)) renderChat();
  } });
  bindSkillRefs(root, name => skillInvocation.skill(name) ?? (skillInvocation.preload(), null));
  const run = mounted.run;
  const disposeSideChat = bindSideChat(root, run, answer => chatMounted(runId) && pasteCommand(answer));
  const sideChat = mounted.sideChat = root.nextElementSibling;
  const sideBox = sideChat.querySelector('.newconv-prompt');
  const disposeLinkMenu = bindChatLinkMenu(root, () => chatMounted(runId) ? mounted.run : run, revealInFinder);
  bindPromptComposer(prompt);
  const pasteDestination = () => {
    const { meta } = mounted.run;
    const setup = sessionSetup(session, mounted.run);
    const account = session.data.agentAccount || meta.agentAccount || meta.claudeAccount;
    const agent = chatAgentName(meta);
    const model = sessionModelBadge(meta, session.data).text || agent;
    return {
      key: [mounted.runId, rescueExpectedOwner(meta), setup.agent, setup.model, account],
      elsewhere: meta.externalRun?.cloud && `${agent}’s cloud`,
      label: ['Chat', !model.startsWith(agent) && agent, model, meta.title || runId],
    };
  };
  bindPastedSecrets(prompt, pasteDestination);
  bindLogReview(prompt, pasteDestination);
  bindPrivateReport(prompt);
  const disposeDictation = bindDictation(prompt, {
    owner: () => runId, changed: syncComposer,
    project: () => runProject(chatMounted(runId) ? mounted.run : run),
  });
  // bindDictation prepends the mic; plugin buttons go in front of it.
  const pluginActions = root.querySelector('.chat-plugin-actions');
  pluginActions.parentElement.prepend(pluginActions);
  autoGrow(prompt);
  prompt.addEventListener('input', () => {
    autoGrow(prompt);
    saveComposerDraft(runId, prompt);
    syncComposer();
  });
  prompt.addEventListener('keydown', event => {
    if (!submitKey(event) || event.shiftKey) return;
    event.preventDefault();
    sendChat();
  });
  // The pressed control disables immediately. Return keyboard users to
  // the draft without raising a phone's keyboard on a tap.
  for (const id of ['chat-send', 'chat-queue-reply', 'chat-send-now', 'chat-stop']) {
    $(id).addEventListener('click', event => {
      if (event.detail === 0) prompt.focus({ preventScroll: true });
      if (id === 'chat-stop') stopChat(event);
      else sendChat({ queueOnly: id === 'chat-queue-reply' });
    });
  }
  const attachInput = $('chat-attach-input');
  $('chat-attach').addEventListener('click', () => attachInput.click());
  iconButtonTooltip($('chat-attach'));
  attachInput.addEventListener('change', () => {
    const files = Array.from(attachInput.files || []);
    attachInput.value = '';
    prompt.focus();
    window.orcAttachFiles?.(prompt, files);
  });
  $('chat-effort').addEventListener('click', () => {
    if (session.switcherOpen) closeChatSwitcher({ restoreFocus: true });
    else openChatSwitcher();
  });
  root.querySelector('.chat-reviews-toggle').addEventListener('click', () => {
    const latest = reviewsForRun(session.runId).at(-1);
    if (!latest) return;
    selectReview(session.runId, latest.id);
    // The panel may still be loading, so it moves focus to its tab itself.
    revealDiffPanel('review', { focus: true });
  });
  root.querySelector('.chat-subagents-chip').addEventListener('click', () => {
    if (session.expanded.has('subagents')) session.expanded.delete('subagents');
    else session.expanded.add('subagents');
    renderChat();
  });
  syncLastTop(scroller);
  scroller._chatFollowEnd = () => {
    if (mounted?.scroller === scroller && session.follow && !mounted.glide) {
      scrollToEnd(false, { layoutChanged: true });
    }
  };
  scroller.addEventListener('scroll', () => {
    if (mounted?.glide && mounted.glide.scroller === scroller) {
      const maxScroll = maxScrollOf(scroller);
      if (scroller.scrollTop < mounted.glide.expectedTop - 2 && scroller.scrollTop < maxScroll - 2) {
        cancelChatGlide();
      } else {
        syncLastTop(scroller);
        return;
      }
    }
    recordChatScroll(scroller, session);
    if (mounted?.openingJump && maxScrollOf(scroller) - scroller.scrollTop <= 2) mounted.openingJump = false;
    syncChatJump();
    mounted?.turnNav.schedule();
  }, { passive: true });
  jump.addEventListener('click', () => scrollToEnd(true));
  // Expanding a row or an image loading changes the height without a render.
  // Composer and panel resizing can shrink the viewport without changing rows.
  const portraitPhone = matchMedia('(max-width: 540px) and (orientation: portrait)');
  const resizeObserver = new ResizeObserver(entries => {
    if (!root.isConnected) return;
    // Rotation can shrink the open list below the focused turn. Leave a
    // manual scroll alone when only the transcript is growing.
    if (entries.some(e => e.target === root)) mounted.turnNav.resize();
    if (!mounted.glide) recordChatScroll(scroller, session);
    // Match the shorthand Latest button in mobile-shell.css. A CSS-only
    // width change would rewrap the history above the reader on dismissal.
    const beside = portraitPhone.matches && document.documentElement.hasAttribute('data-phone-keyboard');
    if (beside !== scroller.hasAttribute('data-jump-gutter')) {
      const anchor = !session.follow && !mounted.glide && captureScrollAnchor(scroller, mounted.list);
      scroller.toggleAttribute('data-jump-gutter', beside);
      restoreScrollAnchor(scroller, mounted.rowById, anchor);
    }
    const layoutChanged = syncChatLayout();
    // With the last check hidden, Ship floats outside the composer's bounds.
    if (sideChat.hidden) keepToastsClearOf(mounted.composer.firstElementChild, 'page', mounted.lastFloat);
    else keepToastsClearOf(sideBox);
    if (session.follow) scrollToEnd(false, { layoutChanged });
    else syncChatJump();
    mounted.turnNav.schedule();
  });
  resizeObserver.observe(root);
  resizeObserver.observe(scroller);
  resizeObserver.observe(mounted.composer);
  resizeObserver.observe(mounted.stepsRow);
  resizeObserver.observe(sideChat);
  resizeObserver.observe(sideBox);
  resizeObserver.observe(mounted.list);
  // Slider's pictures are taller. They grow down from the button, so a second
  // press at the same point still lands on it.
  mounted.resultRow.addEventListener('click', event => {
    if (event.target.closest('.slide-compare')) session.follow = false;
  });
  resizeObserver.observe($('pending-q'));
  resizeObserver.observe($('answer-card'));
  const mediaHeights = new WeakMap();
  const observedMedia = new WeakSet();
  let lastMediaWidth = scroller.clientWidth;
  const mediaResizeObserver = new ResizeObserver(entries => {
    if (!root.isConnected) return;
    const currentWidth = scroller.clientWidth;
    if (currentWidth !== lastMediaWidth) {
      lastMediaWidth = currentWidth;
      for (const entry of entries) mediaHeights.set(entry.target, entry.contentRect.height);
      return;
    }
    if (mounted?.glide) {
      for (const entry of entries) mediaHeights.set(entry.target, entry.contentRect.height);
      return;
    }
    if (!session.follow) {
      const scrollerTop = scroller.getBoundingClientRect().top;
      let deltaAbove = 0;
      for (const entry of entries) {
        const el = entry.target;
        const height = entry.contentRect.height;
        const prev = mediaHeights.get(el);
        mediaHeights.set(el, height);
        if (prev === undefined) continue;
        const delta = height - prev;
        if (Math.abs(delta) > 0.5 && el.getBoundingClientRect().top < scrollerTop) {
          deltaAbove += delta;
        }
      }
      if (Math.abs(deltaAbove) > 0.5) {
        const maxScroll = maxScrollOf(scroller);
        scroller.scrollTop = Math.max(0, Math.min(maxScroll, scroller.scrollTop + deltaAbove));
        syncLastTop(scroller);
      }
    } else {
      for (const entry of entries) mediaHeights.set(entry.target, entry.contentRect.height);
      scrollToEnd(false, { layoutChanged: true });
    }
  });
  mounted.observeMedia = container => {
    if (!container) return;
    for (const el of container.querySelectorAll('.chat-image, .chat-attachment-video')) {
      if (observedMedia.has(el)) continue;
      observedMedia.add(el);
      mediaResizeObserver.observe(el);
    }
  };
  // A tick box beside an optional suggestion picks it for Address suggestions.
  root.addEventListener('change', event => {
    const box = event.target.closest?.('orc-checkbox[data-suggest-pick]');
    if (!box) return;
    pickSuggestion(box.dataset.suggestPick, Number(box.dataset.index), box.checked);
    renderChat({ syncScroll: false });
  });
  // One in a reply's list puts that number in the words its button sends.
  root.addEventListener('change', event => {
    const box = event.target.closest?.('orc-checkbox[data-offer-tick]');
    const offer = box && mounted?.offers?.list.find(entry => entry.ticks);
    if (!offer) return;
    toggleNumber(offer, mounted.offers.state, Number(box.dataset.offerTick), box.checked);
    // The box is drawn again, and WebKit gave the pressed one no focus to carry over.
    box.focus({ preventScroll: true });
    renderChat({ syncScroll: false });
  });
  const repeatedDiscard = repeatPressGuard(root);
  root.addEventListener('click', event => {
    if (event.target.closest('.chat-merge-prompt')) {
      openQueueDialog(session.runId);
      return;
    }
    const htmlLink = event.target.closest('[data-chat-html]');
    if (htmlLink && window.ORC_LINK_VIEW) {
      // open-in would open the page on the linked laptop, which owns the run.
      event.preventDefault();
      const page = htmlLink.dataset.chatHtml.split('/').map(encodeURIComponent).join('/');
      window.open(`/runs/${encodeURIComponent(mounted.runId)}/checkout/${page}`, '_blank', 'noopener');
      return;
    }
    if (htmlLink) {
      event.preventDefault();
      fetch(`/runs/${encodeURIComponent(mounted.runId)}/open-in`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ editor: 'browser', path: htmlLink.dataset.chatHtml }),
      }).then(async response => {
        const result = await response.json();
        if (!response.ok && await openMissingOnGithub(runId, htmlLink.dataset.chatHtml, null, () => chatMounted(runId))) return;
        if (!response.ok) throw new Error(result.error || 'Could not open the page');
        announce('Opened in your browser');
      }).catch(error => showToast(error.message));
      return;
    }
    const assetLink = event.target.closest('[data-chat-asset]');
    if (assetLink) {
      event.preventDefault();
      openRunAsset(mounted.run, assetLink.dataset.chatAsset, { opener: assetLink });
      return;
    }
    const finder = event.target.closest('[data-chat-finder]');
    if (finder) {
      event.preventDefault();
      revealInFinder(finder.dataset.chatFinder, finder.dataset.knownFolder);
      return;
    }
    const run = event.target.closest('[data-chat-run]');
    if (run) {
      typeInTerminal(run.dataset.chatRun);
      return;
    }
    // Clicking the command itself does what Terminal does, so it never reaches
    // the agent. A linked view has no terminal here, so it pastes instead.
    const paste = event.target.closest('[data-chat-paste]');
    if (paste) {
      if (window.ORC_LINK_VIEW) pasteCommand(paste.dataset.chatPaste);
      else typeInTerminal(shellLine(paste.dataset.chatPaste));
      return;
    }
    const summary = event.target.closest('.chat-details > summary');
    if (summary && scroller.contains(summary) && !event.defaultPrevented) {
      // Only a reader's activation pauses follow, not a streamed <details open>.
      event.preventDefault();
      const details = summary.parentElement;
      toggleChatSection(details.open ? null : summary, () => { details.open = !details.open; });
      return;
    }
    const toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      if (toggle.tagName !== 'BUTTON' && selectingTextIn(toggle)) return;
      const key = toggle.dataset.toggle;
      const closing = session.expanded.has(key);
      if (closing) session.expanded.delete(key); else session.expanded.add(key);
      // The PR card's folds slide in place: a repaint would cut the slide short.
      if (togglePrFold(toggle, session.expanded)) return;
      const workIds = mounted.turnWorkIds?.get(key);
      if (workIds?.length) {
        for (const gid of workIds) {
          if (closing) {
            session.expanded.delete(gid);
            session.expanded.delete(earlierToggleKey(gid));
            for (const entry of [...session.expanded]) {
              if (entry.startsWith(`${gid}:`)) session.expanded.delete(entry);
            }
          } else {
            const hasOpenStep = session.expanded.has(earlierToggleKey(gid))
              || [...session.expanded].some(entry => entry.startsWith(`${gid}:`));
            if (hasOpenStep) session.expanded.add(gid);
          }
        }
      }
      const notesRun = toggle.closest('.chat-row-notes')?.dataset.notesRun;
      if (notesRun && session.expanded.has(key)) feedbackNotes(notesRun, { force: true });
      if (closing && toggle.classList.contains('chat-walkthrough-badge') && !session.walkthroughLog?.rows?.length) {
        session.walkthroughLog = null;
      }
      const reveal = !closing && toggle.matches('.chat-work-line, .chat-fold, .chat-prompt-file, .chat-gate-answers-toggle');
      toggleChatSection(reveal ? toggle : null, () => renderChat({ syncScroll: false }));
      if (!closing && toggle.classList.contains('chat-walkthrough-badge')) {
        // Reveal the whole discussion above Merge, or start with the question
        // when the transcript is taller than the available space.
        session.walkthroughLog.ready.then(() => {
          const row = root.querySelector(`[data-row-id="${CSS.escape(key)}"]:has(.chat-walkthrough-log)`);
          if (!row || mounted?.session !== session) return;
          const fits = row.offsetHeight + mounted.lastFloat <= scroller.clientHeight;
          row.scrollIntoView({ block: fits ? 'nearest' : 'start' });
          session.follow = atEnd(scroller);
          syncLastTop(scroller);
          syncChatJump();
        });
      }
      // Folding a long prompt from its foot would leave the view far below it.
      if (toggle.classList.contains('chat-prompt-file-less')) {
        root.querySelector(`.chat-prompt-file[data-toggle="${CSS.escape(key)}"]`)?.scrollIntoView({ block: 'nearest' });
        syncLastTop(scroller);
        syncChatJump();
      }
      return;
    }
    const pictures = event.target.closest('.chat-row-notes [data-plan-note-images]');
    if (pictures) {
      const row = pictures.closest('.chat-row-notes');
      const state = session.feedbackNotes?.get(row.dataset.notesRun)?.state;
      const note = feedbackBatchModel(state, row.dataset.notesBatch)?.items.find(entry => entry.id === pictures.dataset.planNoteImages);
      if (note) openNoteImages(row.dataset.notesRun, note);
      return;
    }
    const copy = event.target.closest('[data-copy]');
    if (copy) {
      const item = session.items.get(copy.dataset.copy) || session.planPart?.items.get(copy.dataset.copy);
      if (item) copyText(copy, item.text || '');
      return;
    }
    const recover = event.target.closest('[data-saved-reply] button');
    if (recover) {
      const index = Number(recover.parentElement.dataset.savedReply);
      if (recover.hasAttribute('data-restore')) {
        if (!restoreFailedDraft(session, session.savedReplies[index], prompt)) {
          return showToast('Finish or clear your current draft first.');
        }
      } else if (repeatedDiscard(event)) return;
      session.savedReplies.splice(index, 1);
      saveReplyRecovery(session);
      renderChat();
      prompt.focus();
      return;
    }
    const now = event.target.closest('[data-send-now]');
    if (now) {
      const id = now.dataset.sendNow;
      if (session.data.runPause) return;
      if (!mounted.view.working) return sendNow(id, false);
      const { meta } = mounted.run;
      mounted.queueChoice = { id, focusPaused: session.data.focusPaused, held: session.data.queueHeld, agent: chatAgentName(meta),
        turn: meta.headlessTurn?.turn, error: session.data.queueError };
      renderChat();
      mounted.list.querySelector('[data-keep-queued]')?.focus();
      return;
    }
    if (event.target.closest('[data-keep-queued]')) return closeQueueChoice();
    const confirm = event.target.closest('[data-confirm-send]');
    if (confirm && mounted.queueChoice?.id === confirm.dataset.confirmSend) {
      const turn = mounted.queueChoice.turn;
      mounted.queueChoice = null;
      return sendNow(confirm.dataset.confirmSend, turn);
    }
    const remove = event.target.closest('[data-unqueue]');
    if (remove) { unqueue(remove.dataset.unqueue, !!remove.dataset.toComposer); return; }
    if (event.target.closest('[data-branch-files]')) return revealDiffPanel('diff', { scope: 'branch', focus: true });
    const diffFile = event.target.closest('[data-chat-diff-file]')
      || event.target.closest('[data-retry-file]')?.closest('li').querySelector('[data-chat-diff-file]');
    if (diffFile) return showDiffFile(runId, diffFile);
    const file = event.target.closest('[data-chat-file]');
    if (file) {
      event.preventDefault();
      openFileLink(runId, file.dataset.chatFile, linkLines(file), () => chatMounted(runId));
      return;
    }
    const action = event.target.closest('[data-chat-action]');
    // Opening Edit in another tab must not queue a spotlight in this one.
    if (action?.matches('.chat-setting-edit') && (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return;
    if (action) chatAction(action.dataset.chatAction, action);
  });
  const onPluginsChanged = () => {
    if (mounted?.session !== session) return;
    refreshChatSelections(mounted);
    if (session.switcherOpen) renderChatSwitcher();
    syncOfferSetup();
  };
  window.addEventListener('orc-plugins-changed', onPluginsChanged);
  const removalParent = root.parentElement || document.body;
  const removalObserver = new MutationObserver(() => {
    if (!root.isConnected) unmountChat();
  });
  removalObserver.observe(removalParent, { childList: true, subtree: removalParent === document.body });
  return () => {
    delete scroller._chatFollowEnd;
    window.removeEventListener('orc-plugins-changed', onPluginsChanged);
    removalObserver.disconnect();
    resizeObserver.disconnect();
    mediaResizeObserver.disconnect();
    skillInvocation.dispose();
    disposeSideChat();
    disposeLinkMenu();
    disposeDictation?.();
  };
}

// The Chat tab's own key, re-exported for the modules that only import here.
export { CHAT_KEY };

if (typeof bindChatNavigation === 'function') {
  bindChatNavigation({ chatComposerReady, focusChatComposer, updateChatRun, showSendingAnswers, chatWorkingOn, updatePrBody, prUpdateState, prefetchChat, draftInChat });
}
