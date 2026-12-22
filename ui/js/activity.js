import { hideEmbeddedQa, installQaHost } from './qa-host.js';
import { isQaPageHash, qaBrowserEnabled } from './qa-launch.js';
if (typeof document !== 'undefined') installQaHost();
import { countedSidebar, LAPTOP_ICON, laptopArrival, linkedCountReady, launchLaptops, openLaptop, thisComputerOnly, updateViewedInbox, waitForLaunchLaptops } from './linked-runs.js';
import { loadDestination, sendToDestination } from './linked-launch.js';
import { hasLinkedLaunchLaptops, launchCatalogState, launchProjectCopies, mountLaunchPicker } from './launch-picker.js';
import { focusLaunchFallback, launchFallbackHtml, paintLaunchFallback, wireLaunchFallback } from './launch-fallback.js';
import { showToast } from './core.js';
import { newRequestId } from './request-id.js';
import { loadStyles } from './lazy-css.js';
import { observeServerBuild, reportChunkLoadError } from './chunk-load.js';
import { ATTACH_ACCEPT, ATTACH_LABEL } from './prompt-composer.js';
import { matchingRunDescription, showRepeatPrompt } from './repeat-prompt.js';
import { focusChatComposer } from './chat.js';
import { clearFailedRead, holdReadRuns, reportSeen, stripHeldRead, bindActivityNavigation, orcCloseOverlays } from './panel-navigation.js';
import { cachedConfigData, fetchConfigData, normPath } from './config-data.js';
import './account-toggle.js';
import { bindDictation, cancelDictation, canFinishDictation, ensureLaunchControls, finishDictation, hideServers, hideSkills, hideWelcome, interceptSkillsRoute, maybeOpenWelcome, showServers, showWelcome } from './secondary-screens.js';
import { appPluginsSettled, beforePluginRoute, hidePluginViews, isPluginOverlayRoute, showPluginView, pluginViewFamily } from './app-plugins.js';
import './fast-toggle.js';
import { fitLaunchBar } from './launch-bar-fit.js';
import './permission-toggle.js';
import { EVALS_REPORT, evalsPanelHtml } from './evals-state.js';
import { designPanelHtml, designSummaryLine } from './design-state.js';
import './cloud-toggle.js';
import { mountLaunchSelection, projectCloudAvailability, timeLimitMenuHtml } from './launch-selection.js';
import { cloudHarness, enabledHarnesses } from './harnesses.js';
import {
  cloudModeForSelection, defaultMachineFallbacks, defaultMachineForPath, defaultMachineHostLabel, defaultMachineIsLocal,
  defaultMachineLabel, defaultMachineMatchesComputer, normalizeDefaultMachine,
} from './default-machine.js';
import { bindReproduce, stageReportFiles } from './reproduce.js';
import { bindPromptComposer, composerText, promptComposerHtml } from './prompt-composer.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { bindChatSkills } from './chat-skills-state.js';
import { SHORTCUT_IS_MAC, shortcutMatches } from './shortcuts.js';
// orc-ui: Activity view (#stats), new-conversation composer, and shell router.

import { openRun } from './artifact.js';
import { renderEmptyStateSlot } from './theme-components.js';
import { factoryShowing, unmountFactory } from './secondary-screens.js';
import { themeAllowsCharacterMotion } from './character-motion.js';
import { parentAgent } from './control.js';
import { $, CHAT_KEY, afterFirstPaint, announce, esc, focusRunDestination, gateNoun, isOrcApp, isOtherComputerWindow, isQuestionRun, markFirstPaintReady, mergeWrappingUpUntil, queueBuildsOnly, queueBuildsOnlyOf, queueMode, queueRunsAtOnceOf, runningLabel, reviewsForRun, runById, runCreated, runs, runsLoaded, sessionActivity, setFocusRunDestination, setPowerMode, setQueueBuildsOnly, setQueueRunsAtOnce, setRuns, showsMergedTerminalLabel, carrySoundState, soundKindForStates, soundStateOf, statusActivity, toast, CONTROL_KEY } from './core.js';
import { activateSidebarRun, captureSidebarSwitchState, focusControl, releaseOpenRunRow, renderList, runProjectPath, settledByHand, sidebarRunTitle, syncPriorityRuns, syncSettledRuns } from './filters.js';
import { noteSidebarEvent, pruneSidebarEvents } from './sidebar-edge-cue.js';
import { agentAccountNamesMap, agentAccountsMap, ncAgents, ncLaunchBackend, offersPermissionSwitch, permissionPreference, proactivePlanning } from './launch-options.js';
import { quietNow } from './quiet.js';
import { playSound, setEventSounds } from './sound.js';
import { holdSentAnswers } from './answer-mode-state.js';
import { holdPostedReviews } from './pr-review-state.js';
import { isOrchestrationWorker, planOf, runState, themeRunState } from './run-presentation.js';
import { holdManualSteps, noteFollowUpStarted } from './manual-steps-state.js';
import { holdPlanRevisions, holdPlanStarts } from './plan-starts.js';
import { ensureGitIdentity } from './git-identity.js';
import { confirmLaunchUpgrades } from './model-upgrades.js';
import { launchAttempts } from './launch-attempts.js';
import { composeTicketPrompt, ticketKey } from './tickets.js';
import { addPromptTicket, clearPromptTickets, mountPromptTickets, planContextPrompt, promptMeeting, promptPlanContext, promptTickets, removePromptTicket, restorePromptTickets, setAgentPlaceholder, setPromptMeeting, setPromptPlanContext, updatePromptTicket } from './prompt-tickets.js';
import { flashPluginNote, hidePluginNotes, holdPluginNotes, mountNotesHost, pluginNoteTicket, revealPluginNote, showPluginNotes } from './app-plugins.js';
import { factoryVisualsEnabled, onFactoryVisualsChange } from './motion.js';
import { sceneLeft } from './page-scene.js';
import { canChangeScreen, changeScreen, screenSwapped } from './screen-change.js';
import { setCostCurrency } from './currency.js';
import { describeShipPreview, projectShipPreviewState, savedShipWhenDoneForProject } from './ship-when-done.js';
import { prPushActionOf, projectSettingsTargetHash, requestSettingsSpotlight, setSettingsViewActive, settingsData, settingsDirty, settingsProjectForPath, settingsRenderedHash, settingsViewActive } from './settings-state.js';

let activityPageMod = null;
let activityPageGen = 0;
function showStats(focusHeading) {
  window.orcCloseContentFind?.();
  document.querySelectorAll('.run').forEach(el => el.classList.remove('active'));
  $('empty').hidden = true; $('head').hidden = true;
  $('tabs').hidden = true; $('version-banner').hidden = true;
  $('content').hidden = true; $('settings-view').hidden = true;
  $('new-view').hidden = true; $('gallery-view').hidden = true;
  if ($('bots-view')) $('bots-view').hidden = true;
  $('run-times').hidden = true;
  const gen = ++activityPageGen;
  const mount = mod => {
    $('stats-view').hidden = false;
    mod.mountActivityPage($('stats-view'));
    if (focusHeading) $('stats-view').querySelector('h2')?.focus();
  };
  if (activityPageMod) {
    mount(activityPageMod);
    return;
  }
  return Promise.all([import('./activity-page.js'), loadStyles(['/activity.css', '/waterfall.css'])]).then(([mod]) => {
    activityPageMod = mod;
    if (gen === activityPageGen) mount(mod);
  }).catch(error => reportChunkLoadError(error, { label: 'Activity' }));
}
function hideStats() {
  activityPageGen++;
  activityPageMod?.unmountActivityPage();
  $('stats-view').hidden = true;
}

let scenesMod = null;
let scenesGen = 0;
function showGallery(cameFrom) {
  const gen = ++scenesGen;
  if (scenesMod) {
    scenesMod.showGallery(cameFrom);
    return;
  }
  return Promise.all([import('./scenes.js'), loadStyles(['/animations-gallery.css', '/settings.css'])]).then(([mod]) => {
    scenesMod = mod;
    if (gen === scenesGen && location.hash === '#gallery') mod.showGallery(cameFrom);
  }).catch(error => reportChunkLoadError(error, { label: 'the gallery' }));
}
function hideGallery() {
  scenesGen++;
  if (scenesMod) scenesMod.hideGallery();
  else $('gallery-view').hidden = true;
}

let themeCreatorMod = null;
let themeCreatorGen = 0;
function showThemeCreator(cameFrom) {
  const gen = ++themeCreatorGen;
  const mount = mod => mod.showThemeCreator({ cameFrom, openChat: openStartedChat });
  if (themeCreatorMod) return mount(themeCreatorMod);
  return Promise.all([import('./theme-creator.js'), loadStyles(['/settings.css', '/theme-creator.css'])]).then(([mod]) => {
    themeCreatorMod = mod;
    if (gen === themeCreatorGen) mount(mod);
  }).catch(error => reportChunkLoadError(error, { label: 'the theme creator' }));
}
function hideThemeCreator() {
  themeCreatorGen++;
  themeCreatorMod?.hideThemeCreator();
}

let settingsPageMod = null;
let settingsPagePromise = null;
let settingsLoadGen = 0;
function loadSettingsPage() {
  return settingsPageMod ? Promise.resolve(settingsPageMod) : (settingsPagePromise ??= Promise.all([
    import('./settings-page.js'),
    loadStyles(['/settings.css']),
  ]).then(([mod]) => {
    settingsPageMod = mod;
    return mod;
  }, err => {
    settingsPagePromise = null;
    throw err;
  }));
}
export async function loadSettings(options) {
  const mod = await loadSettingsPage();
  return mod.loadSettings(options);
}
export function syncSettingsPowerMode(body) {
  if (settingsPageMod) settingsPageMod.syncSettingsPowerMode(body);
}
function showSettings() {
  const gen = ++settingsLoadGen;
  if (settingsPageMod) return settingsPageMod.showSettings();
  return loadSettingsPage().then(mod => {
    if (gen === settingsLoadGen) return mod.showSettings();
    return undefined;
  }).catch(error => {
    reportChunkLoadError(error, { label: 'Settings' });
  });
}
function hideSettings() {
  settingsLoadGen++;
  if (settingsPageMod) settingsPageMod.hideSettings();
  else {
    $('settings-view').hidden = true;
    setSettingsViewActive(false);
    $('settings-btn')?.setAttribute('label', 'Settings');
  }
}
$('focus-indicator')?.addEventListener('click', event => {
  if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  requestSettingsSpotlight('run-mode');
});
function showChangelog() {
  const gen = ++settingsLoadGen;
  if (settingsPageMod) {
    settingsPageMod.showChangelog();
    return;
  }
  return loadSettingsPage().then(mod => {
    if (gen === settingsLoadGen && location.hash === '#changelog') mod.showChangelog();
  }).catch(() => {});
}
function hideChangelog() {
  if (settingsPageMod) settingsPageMod.hideChangelog();
  else $('changelog-view').hidden = true;
}
function flushSettingsSave() {
  settingsPageMod?.flushSettingsSave();
}
let newConvInited = false;
let ncSelection;
let ncSkillInvocation;
let ncRecoveryRun = null;
let ncRepeat = null;
// The launch whose prompt a failure last put back in the composer, and that text.
let ncHandedBack = null;
// What this window changed and the host has not listed yet stays shown over
// each run list it sends: answers sent, manual steps ticked, Start work.
function holdLocalChanges(list) {
  const plans = holdPlanRevisions(holdManualSteps(holdSentAnswers(holdReadRuns(list))));
  return holdPostedReviews(holdPlanStarts(plans));
}

function markRunRead(run, { redraw = true } = {}) {
  if (!run?.meta?.unread) return run;
  if (!reportSeen(run.id, 'read', run.meta.unreadVersion)) return run;
  const cleared = stripHeldRead(run);
  if (cleared !== run) {
    setRuns(runs.map(item => (item.id === run.id ? cleared : item)));
    if (redraw) renderList({ trustRunRefs: true });
  }
  return cleared;
}

function markActiveRunRead() {
  const hash = location.hash.slice(1);
  if (viewFamily(hash) !== 'run') return;
  const runId = hashRunId(hash);
  if (!runId) return;
  clearFailedRead(runId);
  const lookupRun = id => (typeof runById === 'function' ? runById(id) : runs.find(r => r.id === id));
  const active = lookupRun(runId);
  if (active?.meta?.unread) markRunRead(active, { redraw: true });
}
launchAttempts.subscribe((attempt, kind) => {
  if (kind === 'accepted' || kind === 'settled') {
    setRuns(launchAttempts.withPendingRuns(runs));
    renderList();
    if (attempt.request && attempt.runId) refresh({ force: true });
  }
  // The theme creator shows its own launches and keeps their answers.
  if (attempt.recovery?.source === 'theme') return;
  if (attempt.request && kind === 'needs-trust') ncLaunchNeedsTrust(attempt);
  else if (attempt.request && (kind === 'settled' || (kind === 'accepted' && !attempt.starting && attempt.state !== 'needs-trust'))) {
    if (attempt.state === 'failed') {
      if (attempt.request.repeatOf && !attempt.runId) return;
      const material = launchAttempts.recover(attempt.id, ncDraftMaterial());
      ncHandedBack = material ? { id: attempt.id, text: material.text || '' } : null;
      ncLaunchFailed(attempt.error, material);
    } else if (attempt.response?.routedTo) {
      if (ncHandedBack?.id === attempt.id) ncHandedBack = null;
      ncLaunchResolved();
    } else {
      // A launch timed out while its server restarted, gave the prompt back,
      // and then turned out to be running: take the prompt out again unless
      // it has been edited since, so it cannot start the run twice.
      const prompt = $('nc-prompt');
      if (ncHandedBack?.id === attempt.id && prompt && prompt.value === ncHandedBack.text) ncClearSubmittedDraft(prompt);
      if (ncHandedBack?.id === attempt.id) ncHandedBack = null;
      ncLaunchStarted(runs.find(run => run.id === attempt.runId) || { id: attempt.runId, files: [] });
    }
  }
});

let ncRemote = null;
let ncExplicitDestination = false;
// The project an explicit pick was made for; it never carries to another.
let ncExplicitProject = '';
// The default was reached but could not start, which only a new try can tell.
let ncHoldPick = false;
// The default machine turned the cloud runner on, so leaving its project turns it off.
let ncDefaultCloud = false;
// Change default was opened, so the cached settings may name the old one.
let ncDefaultStale = false;

function ncDraftMaterial() {
  const prompt = $('nc-prompt');
  return { text: prompt?.value || '', attachments: window.orcTextareaAttachments?.(prompt) || [],
    tickets: promptTickets(), meeting: promptMeeting(), planContext: promptPlanContext() };
}

// TESTABLE: which composer selects a run preseeds (#new/<run-id>).
export function newConvPresetFor(run) {
  const meta = (run || {}).meta || {};
  const project = normPath(String(meta.mainRepoPath || meta.repoPath || ''));
  return { agent: parentAgent(meta), project: project || null };
}
// END TESTABLE: which composer selects a run preseeds
// Wanted nc-project value, held until loadNewConvProjects() renders its options.
let newConvPendingProject = null;
export function ncCurrentProject() {
  if (ncRemote) return '';
  return newConvPendingProject ?? $('nc-project')?.value ?? '';
}
const NC_HANDOFF_KEY = 'orcNewConvHandoff';
function consumeNewConvHandoff(handoffId) {
  if (!handoffId) return null;
  try {
    const raw = localStorage.getItem(NC_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.id !== handoffId) return null;
    localStorage.removeItem(NC_HANDOFF_KEY);
    const project = typeof parsed.project === 'string' && parsed.project.trim() ? normPath(parsed.project.trim()) : null;
    const prompt = typeof parsed.prompt === 'string' ? parsed.prompt : null;
    return { project, prompt };
  } catch {
    return null;
  }
}
const NC_PROJECT_KEY = 'orcNewConvProject';
function ncSavedProject() {
  try { return localStorage.getItem(NC_PROJECT_KEY) || null; } catch { return null; }
}
// The project you are in outside a run: the home screen's pick, or the last
// one it saved when another screen is showing. The terminal opens at its root.
window.orcCurrentProject = () => ncCurrentProject() || ncSavedProject() || '';
function ncSaveProject(project) {
  try {
    if (project) localStorage.setItem(NC_PROJECT_KEY, project);
    else localStorage.removeItem(NC_PROJECT_KEY);
  } catch {}
}
let modelPickerRequested = false;
let ncPrefill = null;
// The meeting Calendar's Generate flashcard sent, until New conversation shows.
let ncPendingMeeting = null;
let ncPendingPlanContext = null;
// New conversation with one thing as its badge, in `project` when given.
function openContextComposer(context, project = null) {
  ncPendingPlanContext = context;
  prefillNewConversation('', null, null, project);
  if (location.hash === '#new') route();
  else location.hash = 'new';
}
function openPlanComposer(plan, text = '') {
  if (!plan?.runId || !plan.markdown) return;
  ncPendingPlanContext = { runId: plan.runId, title: plan.title || plan.runId, markdown: plan.markdown };
  prefillNewConversation(text);
  const target = `new/${encodeURIComponent(plan.runId)}`;
  if (location.hash === `#${target}`) route();
  else location.hash = target;
}
// The owner's Feedback page's Start work: New conversation with the feedback
// as a badge, so the user adds what to do and presses Plan. `record` is
// { id, title, markdown, project? }; the run started from it is announced
// as orc:feedback-run so the page can link the two.
window.orcComposeFeedback = record => {
  if (!record?.id || !record.markdown) return;
  openContextComposer({ kind: 'feedback', id: record.id, title: record.title || 'Feedback', markdown: record.markdown }, record.project || null);
};
let ncPrefillFollowUp = null;
let ncPrefillProject = null;
// What the draft starts a run for: a follow-up step, `{ runId, stepId }`, or
// failed checks, `{ runId, checkIds }`. Its run is noted on them, so they link to it. Any other prefill,
// emptying the draft, or sending it lets it go.
let ncFollowUp = null;
// The next #new open replaces the composer's text with this, such as a
// fork's draft or a follow-up's Start run. The third argument is unused; it
// stays so plugins that pass a project fourth keep working.
export function prefillNewConversation(text, followUp = null, _unused = null, project = null) {
  ncPrefill = text;
  ncPrefillFollowUp = followUp;
  ncPrefillProject = project;
}
// Ship when done, while on and showing, ships the change run once it reaches
// Ship. It shows only while Start builds: a plan ships from the plan page's
// own switch beside Start work.
function ncAutoMergeOn() {
  const toggle = $('nc-auto-merge');
  const slot = toggle?.closest?.('.newconv-field');
  return Boolean(toggle?.checked) && !slot?.hidden && !slot?.hasAttribute('data-plans') && ncStartMode() === 'orc';
}

// Matches typed slash/dollar entry commands that override the composer's
// default start mode on the server (typed_review_entry in ui/serve.py).
function ncTypedStartMode(draft) {
  const match = /^\s*[/$]orc(?:([:-])([a-z-]+))?(?=\s|$)/.exec(String(draft || ''));
  if (!match) return null;
  const name = match[2];
  if (!name || name === 'run') return 'orc';
  if (name === 'plan') return 'orc-plan';
  if (name === 'plan-session') return 'orc-plan-session';
  if (name === 'review') return 'orc-review';
  return null;
}

function ncActiveTypedStartMode() {
  if (promptMeeting() || promptPlanContext()) return null;
  if (typeof promptTickets === 'function' && promptTickets().some(ticket => String(ticket.body || '').trim())) return null;
  return ncTypedStartMode($('nc-prompt')?.value || '');
}

// The PR a draft asks to have reviewed: one PR link, alone or beside a short
// ask to review it. Mirrors pr_review_ask in ui/run_pull_request.py, which
// starts the review on the server; tests/fixtures/pr-review-asks.json holds
// the cases both must agree on.
const NC_PR_LINK = /https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:\/[\w/-]*)?(?:[?#]\S*)?/g;
const NC_REVIEW_ASK = /\b(?:review(?:ing)?|look(?:ing)? (?:at|over|through)|(?:have|take) a look|check (?:out|over|through|this|it)|go(?:ing)? (?:over|through))\b/i;
const NC_OTHER_WORK = /\b(?:fix(?:es|ing)?|plan(?:s|ning)?|build|implement|add|change|update|address|rebase|merge|resolve|write|refactor|rename|remove|delete|ship|push|deploy|land|follow[- ]?up|continue|finish)\b/i;
function ncPrReviewAsk(draft) {
  const text = String(draft || '').trim();
  const links = [...text.matchAll(NC_PR_LINK)];
  if (links.length !== 1) return null;
  const [link] = links;
  const url = `https://github.com/${link[1]}/${link[2]}/pull/${link[3]}`;
  if (link[0] === text) return url;
  const rest = `${text.slice(0, link.index)} ${text.slice(link.index + link[0].length)}`;
  const words = rest.split(/\s+/).filter(Boolean).length;
  return words <= 30 && NC_REVIEW_ASK.test(rest) && !NC_OTHER_WORK.test(rest) ? url : null;
}
// Whether the draft holds a PR link that Start would review, before any pick.
function ncDraftAsksReview() {
  if (promptMeeting() || promptPlanContext() || ncActiveTypedStartMode()) return false;
  if (typeof promptTickets === 'function' && promptTickets().length) return false;
  return Boolean(ncPrReviewAsk($('nc-prompt')?.value));
}
// A pick from the menu while a PR link is in the draft: Plan first for a link
// that is only a reference. It holds for this draft, so editing the text never
// turns it back into a review, and leaves the saved start choice alone.
let ncLinkChoice = null;
function ncResetLinkChoice() { ncLinkChoice = null; }
// Start reviews the pasted PR unless the user picked something else for it.
const ncPastedReview = () => ncLinkChoice === null && !ncSelection?.evals && ncDraftAsksReview();

const externalChoices = new Map();
function ncExternalIntent() {
  const agent = ncSelection?.externalAgent;
  if (!agent) return null;
  const { actions, cloudLabel } = agent.externalRun;
  const draft = $('nc-prompt').value.trim();
  const action = actions.find(a => a.id === externalChoices.get(agent.id))
    || (ncDraftAsksReview() && actions.find(a => a.cloudRequiresPr)) || actions[0];
  const localOnly = action.cloudRequiresPr && !draft.match(NC_PR_LINK);
  ncSelection.externalAction = action;
  const cloud = Boolean(!localOnly && ncSelection.externalCloud);
  const ticket = promptTickets().length === 1 ? ticketKey(promptTickets()[0]) : draft;
  const subject = /^[A-Z][A-Z0-9]*-\d+$/i.test(ticket) ? ' ' + ticket : '';
  return { external: agent, action, cloud, localOnly, label: action.label,
    verb: action.conversation ? `${action.label.toLowerCase()} with ${agent.label}${subject && ` about${subject}`}`
      : `${action.label.toLowerCase()}${subject} with ${agent.label}`, line: cloud ? `on ${cloudLabel}` : 'on this computer' };
}

function ncExternalAttachment() {
  return window.orcTextareaAttachments?.($('nc-prompt'))?.[0] || ncLinkedTickets().flatMap(ticket => ticket.images || [])[0];
}

function externalAttachmentError(agent, file) {
  const name = file.name || String(file).split('/').pop().replace(/\]$/, '');
  return `${agent.label} can’t take ${name}. ${agent.externalRun.attachmentHint}`;
}

// A browser without storage still keeps its selection for this page.
const NC_START_CHOICE_KEY = 'orcComposerStart';
let ncChoice = null;
function ncStartChoice() {
  // Keep the saved choice for when the first project is added.
  if (ncFirstProjectMissing()) return 'ask';
  // Evals belongs to the draft. Leaving it restores the saved start choice.
  if (ncSelection?.evals) return 'evals';
  if (ncLinkChoice !== null) return ncLinkChoice;
  if (ncChoice === null) {
    try { ncChoice = localStorage.getItem(NC_START_CHOICE_KEY); } catch (_) {}
    ncChoice = ncValidChoice(ncChoice);
  }
  return ncChoice;
}
function ncValidChoice(key) {
  return !['evals', 'review'].includes(key) && NC_START_CHOICES.some(choice => choice.key === key) ? key : 'plan';
}
function ncSaveStartChoice(key) {
  ncChoice = ncValidChoice(key);
  try { localStorage.setItem(NC_START_CHOICE_KEY, ncChoice); } catch (_) {}
}
function ncApplyStartChoice(key, { focusPrompt = false } = {}) {
  if (key === 'review') {
    ncResetLinkChoice();
    if (ncSelection.evals) ncSelection.setEvals(false);
    else ncSyncIntent();
    announce('Review: Enter reviews the pull request.');
    if (focusPrompt) requestAnimationFrame(() => $('nc-prompt')?.focus());
    return;
  }
  if (key === 'evals') {
    ncSelection.setEvals(true);
    return;
  }
  if (ncDraftAsksReview()) ncLinkChoice = ncValidChoice(key);
  else ncSaveStartChoice(key);
  if (ncSelection.evals) ncSelection.setEvals(false);
  else ncSyncIntent();
  const message = key === 'design' ? 'Design: Enter starts a visual plan.'
    : key === 'plan' ? 'Plan first: Enter writes a plan.'
    : ncAutoMergeOn() ? 'Build & ship: Enter skips the plan and ships when done.'
    : 'Build now: Enter skips the plan and stops at Ship.';
  announce(message);
  if (focusPrompt) requestAnimationFrame(() => $('nc-prompt')?.focus());
}

// A meeting, linked plan or typed command can override the start menu.
function ncForcedStartMode() {
  // Linked feedback is a report like a ticket: it plans first, as usual.
  if (promptMeeting() || (promptPlanContext() && promptPlanContext().kind !== 'feedback')) return 'orc';
  const typed = ncActiveTypedStartMode();
  if (typed === 'orc') return 'orc';
  // Typed /orc:plan, /orc:plan-session, and /orc:review send 'orc-plan' so
  // newConvInput drops build-only flags while typed_review_entry() promotes
  // the exact server mode.
  return typed ? 'orc-plan' : null;
}
// Ship when done only changes what Build now does once it reaches Ship, so the
// menu stays while it is on: Plan first and Design are still a click away, and
// picking one hides Ship when done until Build now is picked again.
const ncStartChoiceDecides = () => !ncFirstProjectMissing() && !ncForcedStartMode();

// What Start and Enter launch. A new request gets a plan run
// (skills/orc-plan/SKILL.md), which writes a short plan and stops, unless the
// menu says Build now or Evals.
// A pasted PR sends the plan mode, as a typed /orc:review does, so build-only
// toggles stay off and typed_review_entry in ui/serve.py starts the review.
function ncStartMode() {
  if (ncSelection?.externalAgent) return 'orc';
  if (ncForcedStartMode()) return ncForcedStartMode();
  if (ncPastedReview()) return 'orc-plan';
  return ['build', 'evals'].includes(ncStartChoice()) ? 'orc' : 'orc-plan';
}

// What the primary button is called and what pressing it does. The label is
// the button, the verb finishes "Enter to …" on a keyboard, and the line
// states the concrete outcome on both desktop and touch screens.
// `queued` is the label while Queue mode would hold the run for its turn
// (ncQueues()), `queuedLine` shortens the line beside it, and `builds` says whether it builds, which Queue mode queues
// even when it queues only builds (ui/power_mode.py queues_in_low).
const NC_START_INTENTS = {
  ask: { label: 'Ask', queued: 'Queue question', verb: 'ask', line: 'No project needed.' },
  plan: { label: 'Plan', queued: 'Queue plan', verb: 'plan', line: 'nothing builds until you start it' },
  design: { label: 'Design', queued: 'Queue design', verb: 'design', line: 'compare mockups, then plan' },
  planSession: { label: 'Plan', queued: 'Queue plan', verb: 'plan', line: 'asks questions first' },
  build: { label: 'Build', queued: 'Queue build', verb: 'build', line: 'skips the plan, stops at Ship for you', queuedLine: 'stops at Ship for you', builds: true },
  autoMerge: { label: 'Build & ship', queued: 'Queue build', verb: 'build and ship', line: 'skips the plan and ships when done', queuedLine: 'ships when done', builds: true },
  evals: { label: 'Run evals', queued: 'Queue evals', verb: 'run evals', line: 'builds and compares candidates' },
  flashcard: { label: 'Make flashcard', queued: 'Queue flashcard', verb: 'make the flashcard', line: '' },
  planContext: { label: 'Start', queued: 'Queue', verb: 'start', line: '', builds: true },
  syncConflict: { label: 'Start', queued: 'Queue', verb: 'start', line: 'nothing merges until you ship it', builds: true },
  review: { label: 'Review', queued: 'Queue review', verb: 'review', line: 'reads the PR without changing code' },
};
// Whether Queue mode would hold what Start launches until its turn. Then the
// button queues it and Start now beside it starts it at once, as Start now
// does on a queued run or on the plan page.
const ncQueues = (intent = ncStartIntent()) => intent.external ? false : ncRemote
  ? ncRemote.options?.queueMode && (intent.builds === true || !ncRemote.options.queueBuildsOnly)
  : queueMode() && (intent.builds === true || !queueBuildsOnly);
// Turning Queue mode on or off, or what it queues, relabels Start at once.
globalThis.document?.addEventListener('orc:power-mode', () => ncSyncIntent());
// The Plan button's menu, in the order it lists them. Review shows only while
// the draft holds a PR link Start would review, and Plan first then says
// it takes the link as a reference.
const NC_START_CHOICES = [
  { key: 'review', name: 'Review', line: 'Pasted a PR link, so Orc reviews it', pastedPr: true },
  { key: 'plan', name: 'Plan first', line: 'Nothing builds until you start it', prLine: 'Uses the link as a reference, no review' },
  { key: 'build', name: 'Build now', line: 'Skips the plan, stops at Ship' },
  { key: 'design', name: 'Design', line: 'Compare mockups, then plan' },
  { key: 'evals', name: 'Evals', line: 'Build and compare candidates' },
];
// Names what ncStartMode() launches. Evals wins over Auto merge, as it does
// when the run starts.
function ncStartIntent() {
  if (ncSelection?.externalAgent) return ncExternalIntent();
  if (promptMeeting()) return NC_START_INTENTS.flashcard;
  const context = promptPlanContext();
  if (context?.kind === 'sync-conflict') return NC_START_INTENTS.syncConflict;
  if (context && context.kind !== 'feedback') return NC_START_INTENTS.planContext;
  const typed = ncActiveTypedStartMode();
  if (typed === 'orc-plan-session') return NC_START_INTENTS.planSession;
  if (typed === 'orc-plan') return NC_START_INTENTS.plan;
  if (typed === 'orc-review' || ncPastedReview()) return NC_START_INTENTS.review;
  if (ncStartMode() === 'orc-plan') return NC_START_INTENTS[ncStartChoice()];
  if (ncSelection?.evals) return NC_START_INTENTS.evals;
  return ncAutoMergeOn() ? NC_START_INTENTS.autoMerge : NC_START_INTENTS.build;
}
// A touch screen has no Enter key to describe, so the tray names the
// mode instead. The same query hides keyboard-only hints in ui/project-home.css.
const NC_TOUCH_QUERY = '(hover: none) and (pointer: coarse)';
const ncOnTouch = () => Boolean(window.matchMedia?.(NC_TOUCH_QUERY).matches);
let ncTouchWatched = false;

// The QA page (qa-page.js) is a mode of #new-view, so the composer is on
// screen only when the view is visible without it.
const homeShowing = () => !$('new-view').hidden && !$('new-view').hasAttribute('data-qa');

function coverRunWithHome() {
  window.orcCloseContentFind?.();
  document.querySelectorAll('.run').forEach(el => el.classList.remove('active'));
  $('empty').hidden = true; $('head').hidden = true;
  $('tabs').hidden = true; $('version-banner').hidden = true;
  $('content').hidden = true;
  $('settings-view').hidden = true; $('stats-view').hidden = true;
  $('gallery-view').hidden = true;
  if ($('bots-view')) $('bots-view').hidden = true;
}

let qaPageMod = null;
let qaPageGen = 0;
async function showQa(target, focus) {
  const gen = ++qaPageGen;
  coverRunWithHome();
  const view = $('new-view');
  // The page shares home's scene and scroller, which are built once.
  if (!newConvInited) { newConvInited = true; buildNewConversation(view); }
  hidePluginNotes();
  view.setAttribute('data-qa', '');
  view.hidden = false;
  try {
    [qaPageMod] = await Promise.all([import('./qa-page.js'), loadStyles(['/command-palette.css', '/qa-page.css'])]);
  } catch (error) {
    if (gen === qaPageGen) reportChunkLoadError(error);
    return;
  }
  if (gen === qaPageGen) qaPageMod.showQaPage(target, { focus });
}
function hideQa() {
  qaPageGen++;
  qaPageMod?.hideQaPage();
  $('new-view').removeAttribute('data-qa');
}

function showNewConversation(presetRunId, focusPrompt) {
  const recoveringRun = ncRecoveryRun;
  ncRecoveryRun = null;
  coverRunWithHome();
  const view = $('new-view');
  view.hidden = false;
  if (ncRemote && (presetRunId || ncPrefill !== null || ncPrefillProject !== null || recoveringRun)) {
    ncReturnLocal();
    ncExplicitDestination = false;
  }
  if (ncRemote && ncFallback && !ncPendingDestination) {
    // Change default may have saved another computer since the question.
    const { path, borrowed } = ncFallback;
    if (path && !borrowed) {
      ncReturnLocal();
      newConvPendingProject = path;
      ncDefaultStale = true;
    }
  }
  const presetRun = presetRunId ? runs.find(r => r.id === presetRunId) : null;
  const preset = presetRun ? newConvPresetFor(presetRun) : null;
  if (!newConvInited) { newConvInited = true; buildNewConversation(view, preset?.agent); }
  else {
    ncLaunchResolved();
    if (!recoveringRun && !ncRemote) ncSelection.open(preset?.agent);
  }
  const handoffProject = ncPrefillProject;
  ncPrefillProject = null;
  // '' asks for No project; null leaves the choice to the preset or memory.
  if (handoffProject !== null) newConvPendingProject = handoffProject;
  else if (preset) newConvPendingProject = preset.project;
  else newConvPendingProject ??= ncSavedProject();
  // Paint the name now from the project already known, so the heading does not
  // sit empty and then resize when loadNewConvProjects resolves.
  if (newConvPendingProject) ncRenderHeader(newConvPendingProject);
  if (ncPendingDestination) {
    const pending = ncPendingDestination;
    ncPendingDestination = null;
    ncChooseLaunchProject(pending);
  } else if (!ncRemote) loadNewConvProjects();
  showPluginNotes();
  let prefilled = false;
  if (ncPrefill !== null) {
    ncCloseRepeat();
    prefilled = true;
    const prompt = $('nc-prompt');
    if (!ncPendingPlanContext) setPromptPlanContext(null);
    if (ncMissingProject) { ncMissingProject = null; launchNotice(''); }
    prompt.value = ncPrefill;
    ncPrefill = null;
    ncSetFollowUp(ncPrefillFollowUp);
    ncPrefillFollowUp = null;
    prompt.dispatchEvent(new Event('input', { bubbles: true }));
    const end = prompt.value.length;
    prompt.setSelectionRange(end, end);
  }
  if (ncPendingMeeting) {
    const meeting = ncPendingMeeting;
    ncPendingMeeting = null;
    // Prep runs always started on Claude at low effort; the user can change both.
    if (ncAgents().includes('claude')) ncSelection.restore({ agent: 'claude', effort: 'low', orchestration: false });
    setPromptMeeting(meeting);
    ncSyncComposer?.();
  }
  if (ncPendingPlanContext) {
    const plan = ncPendingPlanContext;
    ncPendingPlanContext = null;
    ncSetFollowUp(null);
    setPromptPlanContext(plan);
    focusPrompt = true;
    ncSyncComposer?.();
  }
  if (focusPrompt) ncFocusPrompt();
  if (prefilled) {
    queueMicrotask(() => {
      const p = $('nc-prompt');
      if (p) { const end = p.value.length; p.setSelectionRange(end, end); }
    });
  }
  if (modelPickerRequested) {
    modelPickerRequested = false;
    queueMicrotask(() => {
      const picker = $('nc-model');
      if (!picker) return;
      if (typeof picker.open === 'function') picker.open();
      else ensureLaunchControls().then(() => $('nc-model')?.open?.()).catch(() => {});
    });
  }
  if (recoveringRun) ncLaunchFailed(launchAttempts.forRun(recoveringRun)?.error,
    launchAttempts.recover(recoveringRun, ncDraftMaterial()));
}
// Programmatic focus into the prompt: on view open, and again after the project
// switcher retargets project home in place (the palette dialog closing hands
// focus back to the button or body it was opened from, not the textarea).
// Suppress the composer focus ring for this programmatic focus — it isn't a
// deliberate keyboard focus. The existing blur handler clears the flag, so a
// real Tab back into the field still shows the ring.
function ncFocusPromptNow() {
  $('nc-prompt')?.closest('.newconv-prompt')?.setAttribute('data-suppress-focus-ring', '');
  $('nc-prompt')?.focus();
}
function ncFocusPrompt() {
  ncFocusPromptNow();
  // The attachment client wraps a newly built textarea in a mutation microtask,
  // so restore the intended focus after that DOM move.
  queueMicrotask(() => $('nc-prompt')?.focus());
}
function hideNewConversation() {
  ncCloseRepeat();
  if (!$('new-view').hidden) hidePluginNotes();
  $('new-view').hidden = true;
}

// TESTABLE: configured project ordering for the new-conversation picker.
export function newConvProjectsByRecency(projects, repos) {
  const configured = new Set(Object.keys(repos || {}));
  return (Array.isArray(projects) ? projects : [])
    .filter(project => configured.has(project.path))
    .sort((a, b) => (b.lastRun || 0) - (a.lastRun || 0));
}
// END TESTABLE: configured project ordering for the new-conversation picker.

// TESTABLE: project-run destinations.
function ncRunArtifact(run) {
  const paths = new Set((run.files || []).map(file => file.path));
  // The run's own default: its Chat, or answer.md when there is no Chat.
  if (isQuestionRun(run)) return '';
  if (paths.has('planning/planning.html')) return 'planning/planning.html';
  if (paths.has('pr-body.md')) return 'pr-body.md';
  if (run.meta?.lifecycleVersion !== 4 && paths.has('ship/ship.html')) return 'ship/ship.html';
  if (paths.has('present/present.html')) return 'present/present.html';
  if (paths.has('recap/recap.html')) return 'recap/recap.html';
  if (paths.has('plan.html')) return 'plan.html';
  return '';
}

function ncRunHref(run) {
  const artifact = ncRunArtifact(run);
  return `#${encodeURIComponent(run.id)}${artifact ? `/${artifact}` : ''}`;
}

// END TESTABLE: project-run destinations.

let ncConfigCache = null;
let ncSelfId = null;
let ncSelfName = '';
let ncPendingDefaultMachine = null;
// The palette asks for focus on the first choice; typing takes it back.
let ncFocusFallback = false;
let ncLaptopsChecked = false;
let ncApplyingDefaultMachine = false;
let ncLaunchEffort = {};
let ncAgentAccounts = {};
let ncAgentAccountNames = {};
let ncLaunchCache = ncLaunchBackend();
try { localStorage.removeItem('orcNewConvTransport'); } catch {}
// Settings' "When a run starts": `ui.startedRun: "background"` makes a plain
// Start stay on the composer, and ⌘ flips whichever way is the default.
// Missing means open, so a new install lands in the run it just started.
const ncStartsInBackground = () => globalThis.ORC_STARTED_RUN_BACKGROUND === true;
const inBackground = e => ({ background: ncStartsInBackground() !== Boolean(e.metaKey || e.ctrlKey) });
// Refresh the Start and Copy buttons when the launch configuration arrives.
let ncSyncComposer = null;
// True while dictation is finishing before a submit. While active, action
// buttons are disabled and Enter is ignored so a second submit cannot race.
let ncBusy = false;
function ncSetBusy(busy) {
  ncBusy = busy;
  ncSyncComposer?.();
}
let ncAvailabilityKnown = false;
const ncHasAgent = () => ncAgents(true).length > 0;
// Nothing to launch into means Start cannot work at all, which is when the
// composer switches to Connect an agent instead.
function ncLaunchable() {
  if (ncRemote) return true;
  if (!ncHasAgent()) return false;
  // Before /api/config lands nothing is known yet, and Start is the answer for
  // almost every machine — so the composer opens on Start and only swaps to
  // Connect an agent once the server has actually said no transport is offered.
  if (!ncAvailabilityKnown) return true;
  return ncLaunchCache.available || enabledHarnesses().some(agent => agent.externalRun);
}
function ncAgentSetupHref() {
  return !window.ORC_INSTANCE?.remote && ncNoProjects() ? '#welcome' : '#settings/account';
}
function ncOpenAgentSetup() {
  const promptEl = $('nc-prompt');
  if (promptEl && !promptEl.hasAttribute('data-private-report')) ncSaveDraft(promptEl.value, window.orcTextareaAttachments?.(promptEl) || []);
  location.hash = ncAgentSetupHref();
}
// Renders the header from whatever /api/runs + /api/config last returned —
// no dedicated fetch, no new loading state. showNewConversation passes the
// project it already knows so the name is on screen before /api/config lands.
// A new machine has no projects, and an empty switcher is a dead end.
function ncNoProjects() {
  return ncAvailabilityKnown && !ncProjectsCache.length;
}
// A transferred draft can already have an explicit No project destination.
let ncExplicitNoProject = false;
function ncFirstProjectMissing() {
  return !ncRemote && ncNoProjects() && !ncExplicitNoProject && !ncMissingProject && !ncProjectsLoadFailed;
}
document.addEventListener('orc:project-added', event => {
  if (event.detail?.linkedClone) {
    launchNotice(event.detail.missingAgent ? 'The selected agent is unavailable here. Check the agent before sending.' : '');
  }
});
const projectComposerExtensions = new Map();

// What a theme is told about each session: enough to draw it, never the run itself.
function ncProjectSessions(path, { workingOnly = false } = {}) {
  const key = normPath(path).toLowerCase();
  const disk = settingsProjectForPath(path, ncProjects())?.checkoutPath;
  const checkout = disk ? normPath(disk).toLowerCase() : key;
  return ncSessions({ workingOnly, matches: run => {
    const project = normPath(runProjectPath(run)).toLowerCase();
    return project === key || project === checkout;
  } });
}

// Every computer in the run list, or null until each has had its chance to answer.
function ncAllSessions({ workingOnly = false } = {}) {
  if (!runsLoaded || !linkedCountReady()) return null;
  return ncSessions({ workingOnly, ...countedSidebar(runs, settledByHand()) });
}

function ncSessions({ runs: rows = runs, settledAt = settledByHand(), workingOnly = false, matches = () => true } = {}) {
  if (!runsLoaded) return null;
  // One run has a different id in each computer's window, but the same place in the order.
  const own = run => run.originalId || run.id;
  return rows.filter(run => run.id && run.meta?.status !== 'cancelled' && !isOrchestrationWorker(run.meta) && matches(run)
    && (!workingOnly || (!(run.id in settledAt) && runState(run.meta, run.files).key === 'working')))
    .map(run => ({
      id: run.id, startedAt: Date.parse(run.meta?.launchedAt) / 1000 || runCreated(run) || 0,
      title: sidebarRunTitle({ id: own(run), meta: run.meta }), state: themeRunState(run.meta, run.files, run.id in settledAt),
      mergedAt: Date.parse(run.meta?.mergedAt) / 1000 || null,
      ...(run.owner ? { owner: run.owner, originalId: run.originalId } : {}),
    })).sort((a, b) => b.startedAt - a.startedAt || own(b).localeCompare(own(a)) || b.id.localeCompare(a.id));
}

function ncOpenSession({ id, owner, originalId }) {
  if (owner) openLaptop(owner, '#' + encodeURIComponent(originalId), { id: originalId });
  else location.hash = encodeURIComponent(id);
}

function mountProjectComposer(extension, root) {
  extension.mount?.dispose?.();
  extension.mount = extension.render({
    tray: root.querySelector('.nc-tray'),
    bar: root.querySelector('.nc-startbar-config'),
    panels: root.querySelector('.nc-plugin-panels'),
    currentProject: ncCurrentProject,
    projectName: ncProjectName,
    projectSessions: ncProjectSessions,
    machineSessions: () => ncSessions(),
    allSessions: ncAllSessions,
    countedComputers: () => countedSidebar([], {}).computers.map(({ current }) => ({ current: Boolean(current) })),
    openSession: ncOpenSession,
  });
  extension.mount?.update?.(ncCurrentProject());
}

export function extendProjectComposer(render) {
  const extension = { render, mount: null };
  projectComposerExtensions.set(render, extension);
  const root = $('new-view');
  if (root?.querySelector('.nc-tray')) mountProjectComposer(extension, root);
  return () => {
    extension.mount?.dispose?.();
    projectComposerExtensions.delete(render);
  };
}
function ncRenderHeader(project = $('nc-project')?.value || '', { settled = ncAvailabilityKnown } = {}) {
  const name = $('nc-project-name');
  if (!name) return;
  if (ncRemote) project = ncRemote.project?.name || ncRemote.origin?.name || '';
  // Before /api/config answers, no project only means the list hasn't loaded;
  // the heading stays hidden until it has a name to ask about.
  if (!project && !settled) return;
  for (const { mount } of projectComposerExtensions.values()) mount?.update?.(ncRemote ? '' : project);
  refreshLaunchPicker?.();
  const adding = !project && ncFirstProjectMissing();
  name.textContent = project ? ncProjectName(project) : adding ? 'Add a project' : 'No project';
  $('nc-switch-project').title = adding ? 'Add project' : 'Switch project';
  // With No project there is nothing to build, so an unplaced composer asks
  // "What should Orc do?" on its own and leaves the switcher after it.
  $('nc-title').classList.toggle('unplaced', !project);
  // Evals and Ship when done need a repository, so No project hides them.
  $('new-view')?.toggleAttribute('data-no-project', !project);
  $('nc-start').querySelector('[data-start-choice="evals"]').hidden = !project || Boolean(ncSelection?.externalAgent);
  if (!project && ncSelection?.evals) ncSelection.setEvals(false);
}

// Older Orc windows may still transfer a draft on arrival.
let incomingDraft;
let refreshLaunchPicker;
let ncFallback = null;
function ncDestinationBlocked() {
  return incomingDraft || ncFallback || (ncRemote && !ncRemote.options) || $('nc-laptop-notice')?.hidden === false;
}

function launchNotice(message, { keepFallback = false } = {}) {
  if (!keepFallback) ncCloseFallback();
  if (!$('nc-laptop-notice')) {
    if (message) showToast(message);
    return;
  }
  if (ncMissingProject) {
    message = [message, 'Choose a project or use No project before sending.'].filter(Boolean).join(' ');
  }
  $('nc-laptop-notice').hidden = !message;
  $('nc-laptop-missing').textContent = message;
  const acceptBtn = $('nc-laptop-accept');
  if (acceptBtn) {
    acceptBtn.textContent = ncRemote?.failed ? 'Retry' : ncRemote?.missing || ncMissingProject ? 'Use No project' : 'Use current choices';
  }
  ncSyncComposer?.();
}

function ncDefaultMachineSettingsHash(projectPath) {
  return projectPath ? `#settings/project/${encodeURIComponent(projectPath)}` : '#settings/projects';
}

// This computer's one copy of a project another computer lists.
function ncLocalPath(project) {
  const matches = ncProjectsCache.filter(item => project?.launchKey && item.launchKey === project.launchKey);
  return matches.length === 1 ? matches[0].path : '';
}

function ncProjectCopies({ path, launchKey }) {
  const current = launchLaptops.find(item => item.current);
  const local = ncProjectsCache.map(project => ({ ...project, name: ncProjectName(project.path) }));
  if (current) return launchProjectCopies(local, current, { path, launchKey });
  const project = local.find(item => path ? item.path === path : launchKey && item.launchKey === launchKey);
  return project ? [{ computer: { id: 'self', name: ncSelfName || 'this computer', current: true }, project }] : [];
}

// Ask where this run goes when the default machine cannot take it. The
// question is all that blocks sending, and closing it is all that unblocks it.
function ncAskFallback(reason, { choice, path = '', origin = null, project = null, unreachable = false, retry = false, borrowed = false }) {
  launchNotice('', { keepFallback: true });
  const copies = defaultMachineFallbacks(ncProjectCopies({ path, launchKey: origin?.launchKey }), choice, {
    selfId: ncSelfId, localOnly: thisComputerOnly || Boolean(ncLocalContext($('nc-prompt'))),
  });
  const opened = !ncFallback;
  ncFallback = {
    reason, choice, path, origin, project, unreachable, retry, borrowed, copies,
    projectName: origin?.name || ncProjectName(path),
    clone: origin?.cloneRepo || '',
    cloneTo: launchLaptops.find(item => item.current)?.name || 'this computer',
    settingsHash: ncDefaultMachineSettingsHash(path),
  };
  paintLaunchFallback(ncFallback);
  if (opened) refreshLaunchPicker?.();
  ncSyncComposer?.();
  if (ncFocusFallback) {
    ncFocusFallback = false;
    // After ncFocusPrompt's own microtask, which would take focus back.
    setTimeout(focusLaunchFallback);
  }
}

function ncCloseFallback() {
  if (!ncFallback) return;
  ncFallback = null;
  paintLaunchFallback(null);
  refreshLaunchPicker?.();
  ncSyncComposer?.();
}

function ncComputerProblem(choice) {
  const computer = launchLaptops.find(item => defaultMachineMatchesComputer(choice, item, ncSelfId));
  const label = choice.kind === 'cloud' ? defaultMachineHostLabel(choice, launchLaptops, ncSelfId)
    : defaultMachineLabel(choice, launchLaptops, ncSelfId);
  if (!computer) return `${label} isn’t linked right now.`;
  if (computer.asleep) return `${label} is asleep.`;
  if (computer.connect) return `Orc can’t start runs on ${label} from here.`;
  if (!computer.href || launchCatalogState(computer.id)?.offline) return `Couldn’t reach ${label}.`;
  return '';
}

function ncCloudProblem(choice, projectPath) {
  const cloud = cloudHarness();
  if (!cloud || cloud.id !== choice.harness) return `${choice.label} isn’t enabled on this computer.`;
  const availability = projectCloudAvailability(ncConfigCache, ncProjectsCache, projectPath, { toggle: false });
  if (availability.hidden.includes(cloud.id)) return `${choice.label} isn’t enabled for ${ncProjectName(projectPath)}.`;
  if (availability.unavailable[cloud.id]) return availability.unavailable[cloud.id];
  const current = ncSelection.value || {};
  if (cloudModeForSelection(cloud, current.agent, current.model)) return '';
  return `${choice.label} can’t run ${current.model || current.agent || 'the selected model'}.`;
}

function ncDefaultMachineProblem(choice, projectPath) {
  if (!defaultMachineIsLocal(choice, ncSelfId)) return ncComputerProblem(choice);
  return choice.kind === 'cloud' ? ncCloudProblem(choice, projectPath) : '';
}

function ncDropDefaultCloud() {
  if (!ncDefaultCloud) return;
  ncDefaultCloud = false;
  if (ncSelection?.cloud) ncSelection.setCloud(false);
}

function ncApplyDefaultMachine(projectPath, explicitDefault = null) {
  if (ncApplyingDefaultMachine || ncDefaultStale || ncRemote || ncMissingProject || ncExplicitDestination) return;
  const saved = defaultMachineForPath(ncConfigCache, projectPath, normPath);
  // Another computer's settings can hold the default, so a reload here finds none.
  const borrowed = ncFallback?.borrowed && ncFallback.path === projectPath ? ncFallback.choice : null;
  const choice = projectPath && ncSelection && !ncSelection.externalAgent
    && (normalizeDefaultMachine(explicitDefault) || saved || borrowed);
  const isLocal = defaultMachineIsLocal(choice, ncSelfId);
  if (!choice || (thisComputerOnly && !isLocal)) return ncCloseFallback();
  if (!isLocal && !ncLaptopsChecked) {
    // Until the first check every other computer looks missing.
    waitForLaunchLaptops().then(() => {
      ncLaptopsChecked = true;
      if (homeShowing() && ncCurrentProject() === projectPath) ncApplyDefaultMachine(projectPath, choice);
    });
    return;
  }
  const reason = ncDefaultMachineProblem(choice, projectPath);
  if (reason) return ncAskFallback(reason, { choice, path: projectPath, unreachable: !isLocal, borrowed: !saved });
  if (!isLocal) {
    if (ncBusy || !ncProjectsCache.some(item => item.path === projectPath)) return;
    ncChooseLaunchProject({ computer: launchLaptops.find(item => defaultMachineMatchesComputer(choice, item, ncSelfId)), defaultMachine: choice });
    return;
  }
  if (choice.kind === 'cloud' && !ncSelection.cloud) {
    ncApplyingDefaultMachine = true;
    try { ncSelection.setCloud(true); }
    finally { ncApplyingDefaultMachine = false; }
    ncDefaultCloud = true;
  }
  ncCloseFallback();
}

// Computers wake, sleep and list their projects while the question is open.
function ncRecheckFallback() {
  if (!ncFallback || $('new-view')?.hidden) return;
  if (!ncRemote) return ncApplyDefaultMachine(ncCurrentProject());
  const reason = ncFallback.unreachable ? ncComputerProblem(ncFallback.choice) : ncFallback.reason;
  if (reason) ncAskFallback(reason, ncFallback);
  else ncRetryDefault();
}

function ncRetryDefault() {
  const { choice, origin, project } = ncFallback;
  const computer = launchLaptops.find(item => defaultMachineMatchesComputer(choice, item, ncSelfId)) || ncRemote?.computer;
  return ncChooseLaunchProject({ computer, project, origin, defaultMachine: choice, retrying: true });
}

function ncPickComputer(choice) {
  const failed = Boolean(ncFallback && ncRemote && !ncFallback.unreachable);
  ncChooseLaunchProject(choice);
  ncHoldPick = failed;
}

function ncPickFallback(id) {
  const copy = ncFallback?.copies.find(item => item.computer.id === id);
  if (!copy) return;
  const { computer, project } = copy;
  ncPickComputer({ computer, project, key: project.checkoutKey || project.launchKey });
}

function cloneForComposer(repo, launchKey, missingAgent = false) {
  launchNotice(`Finish cloning ${repo} or choose another project before sending.`);
  window.orcOpenAddProject(repo, { name: repo }, null, { launchKey, missingAgent });
}

function ncReturnLocal() {
  if (!ncRemote) return;
  ncRemote = null;
  ncSelection?.setDestination(null);
  ncSelection?.refresh(ncLaunchEffort, ncAgentAccounts, ncAgentAccountNames);
  launchNotice('');
  refreshLaunchPicker?.();
}

function ncLocalContext(prompt) {
  return prompt.hasAttribute('data-private-report') || promptTickets().length || promptMeeting()
    || promptPlanContext() || ncFollowUp;
}

function ncComparableChoices() {
  return { ...ncSelection.settings, account: ncSelection.account, permission: ncSelection.permissionMode,
    evals: ncSelection.evals ? JSON.stringify(ncSelection.evalsCandidates) : null,
    design: ncSelection.design ? JSON.stringify(ncSelection.designConfig) : null, timeLimitHours: ncSelection.timeLimitHours };
}

export async function ncChooseLaunchProject({ computer, project, key, cloneRepo, defaultMachine, origin: named, focusFallback = false, noProject = false, retrying = false }) {
  if (ncBusy || (thisComputerOnly && computer && !computer.current)) return;
  if (computer?.connect && !computer.current && !defaultMachine) {
    if (!ncDraftEmpty()) {
      showToast(`Choose ${computer.name} before starting a draft. Your draft stays here.`);
      return;
    }
    if (computer.href && !computer.asleep) location.assign(new URL('#new', computer.href).href);
    return;
  }
  if (computer && computer.id === ncRemote?.computer.id && !project && !noProject && ncRemote.options) {
    if (!ncFallback) return;
    project = ncRemote.project;
  }
  const path = ncCurrentProject();
  const origin = named || (ncRemote ? ncRemote.project || ncRemote.origin
    : ncMissingProject ? { name: ncMissingProject.project, launchKey: ncMissingProject.launchKey }
      : path ? { name: ncProjectName(path), launchKey: ncProjectsCache.find(p => p.path === path)?.launchKey, localPath: path } : null);
  // A project can default to this computer without having a copy here.
  const absent = Boolean(computer?.current && named && defaultMachine && !project
    && !ncProjectsCache.some(item => named.launchKey && item.launchKey === named.launchKey));
  if (!absent && (!computer || computer.current)) {
    if (cloneRepo) return cloneForComposer(cloneRepo, key);
    if (!project && !ncRemote && !named) {
      if (!ncFallback || !path) return;
      project = ncProjectsCache.find(item => item.path === path);
      if (!project) return;
    }
    if (!project && origin) {
      const matches = ncProjectsCache.filter(p => origin.launchKey && p.launchKey === origin.launchKey);
      if (matches.length === 1) project = matches[0];
    }
    ncSwitchProject(project?.path || '', key || project?.checkoutKey || project?.launchKey,
      { defaultMachine, explicit: !defaultMachine });
    if (!project && origin) {
      ncMissingProject = { project: origin.name, launchKey: origin.launchKey };
      launchNotice(`Unavailable here: ${origin.name}.`);
    }
    return;
  }
  if (!newConvInited || !homeShowing()) {
    ncPendingDestination = { computer, project, key, defaultMachine, origin: named, focusFallback, noProject };
    location.hash = 'new';
    return;
  }
  const prompt = $('nc-prompt');
  if (ncLocalContext(prompt)) {
    const tied = 'This draft uses context from this computer.';
    if (retrying) {
      ncAskFallback(tied, { ...ncFallback, unreachable: false, retry: true });
    } else if (defaultMachine && path && !project && !named) {
      ncAskFallback(tied, { choice: defaultMachine, path });
    } else {
      showToast('This draft includes context tied to this computer. Remove it before switching.');
    }
    return;
  }
  const previous = ncComparableChoices();
  const carriedPreset = ncSelection.presetSnapshot;
  const destination = { computer, project, origin: project || noProject ? null : origin, defaultMachine };
  ncCloseRepeat();
  ncMissingProject = null;
  ncRemote = destination;
  ncExplicitDestination = !defaultMachine;
  ncHoldPick = false;
  ++ncProjectsLoadGeneration;
  ncLaunchResolved();
  ncRenderHeader('', { settled: true });
  ncSkillInvocation?.refresh();
  ncFocusFallback ||= focusFallback;
  const asked = named || project || origin;
  const askedPath = (!project && asked?.localPath) || ncLocalPath(asked);
  const ask = (reason, state) => ncAskFallback(reason, {
    choice: defaultMachine, origin: asked, project, path: askedPath,
    borrowed: !defaultMachineForPath(ncConfigCache, askedPath, normPath), ...state,
  });
  if (absent) return ask(`${computer.name} doesn’t have ${named.name}.`);
  const unreachable = defaultMachine ? ncComputerProblem(defaultMachine) : '';
  if (unreachable) return ask(unreachable, { unreachable: true });
  launchNotice('');
  try {
    const options = await loadDestination(destination);
    if (ncRemote !== destination) return;
    destination.options = options;
    ncSelection.setDestination(options, previous, carriedPreset);
    if (defaultMachine?.kind === 'cloud') ncSelection.setCloud(true);
    ncRenderHeader('', { settled: true });
    const next = ncComparableChoices();
    const changed = Object.keys(previous).filter(k => previous[k] && previous[k] !== next[k])
      .map(key => ({ timeLimitHours: 'time limit', evals: 'Evals', design: 'Design' })[key] || key);
    for (const item of ncSelection.destinationReview || []) {
      if (!changed.includes(item)) changed.push(item);
    }
    if (defaultMachine?.kind === 'cloud' && next.agent !== defaultMachine.harness) {
      ask(`${defaultMachine.label} is unavailable on ${computer.name}.`);
    } else {
      launchNotice(changed.length ? `Your previous ${changed.join(', ')} choice isn’t available on ${computer.name}. Check the new choices before sending.` : '');
    }
    ncFocusPrompt();
  } catch (error) {
    if (ncRemote !== destination) return;
    destination.failed = !destination.missing;
    if (defaultMachine) {
      ask(destination.missing ? `${computer.name} doesn’t have ${asked.name}.` : error.message, { retry: true });
      return;
    }
    launchNotice(error.message + ' Your draft is here.');
  }
}
let ncPendingDestination = null;
document.addEventListener('orc:launch-laptops', ncRecheckFallback);
document.addEventListener('orc:launch-catalogs', ncRecheckFallback);

function matchesLaunchKey(project, key) {
  return key && (project.launchKey === key || project.checkoutKey === key);
}

function matchLaunchLaptop(projects, { project, launchKey, choice, cloneRepo, machineOnly, defaultMachine }) {
  const matches = projects.filter(p => matchesLaunchKey(p, launchKey));
  const match = matches.length === 1 && matches[0];
  newConvPendingProject = match ? match.path : '';
  ncMissingProject = null;
  ncExplicitNoProject = Boolean(machineOnly && !project);
  ncPendingDefaultMachine = defaultMachine ? normalizeDefaultMachine(defaultMachine) : null;
  if (match) $('nc-prompt').dataset.launchKey = launchKey;
  if (ncAgents().includes(choice.agent)) ncSelection.restore(choice);
  if (!match && cloneRepo && !matches.length) {
    cloneForComposer(cloneRepo, launchKey, choice.agent && ncSelection.value.agent !== choice.agent);
    return;
  }
  const missing = [];
  if (!match && !ncExplicitNoProject) {
    ncMissingProject = { project: ncProjectName(project) || 'project', launchKey };
    missing.push(ncMissingProject.project);
  }
  if (choice.agent && ncSelection.value.agent !== choice.agent) missing.push(choice.agent);
  if (missing.length) {
    const next = ncMissingProject ? '' : ' Check the agent before sending.';
    launchNotice(`Unavailable here: ${missing.join(', ')}.${next}`);
  }
}

function buildNewConversation(view, presetAgent) {
  view.innerHTML = `
    <div class="nc-fireflies" aria-hidden="true"></div>
    <div class="nc-mist" aria-hidden="true"></div>
    <div class="nc-scroll">
    <div class="newconv">
      <div class="nc-startbar">
        <div class="nc-destination">
          <orc-menu id="nc-laptop" label="Run on" hidden>
            <span slot="trigger">${LAPTOP_ICON} Run on <strong id="nc-laptop-name" translate="no"></strong></span>
            <div id="nc-laptop-items"></div>
          </orc-menu>
        </div>
        <h2 id="nc-title" class="nc-title" tabindex="-1">What should <span class="nc-title-in">we build in</span><span class="nc-title-unplaced">Orc do?</span> <button type="button" id="nc-switch-project" class="nc-project-switch" title="Switch project"><span id="nc-project-name"></span></button><span class="nc-title-in">?</span></h2>
        <div id="nc-laptop-notice" role="status" hidden>
          <span id="nc-laptop-missing"></span>
          <button type="button" class="settings-btn-inline" id="nc-laptop-accept">Use current choices</button>
        </div>
        ${promptComposerHtml({ id: 'nc-prompt', rows: 4, placeholder: 'Describe the task…', footer: `
            <div class="nc-startbar-config">
              <div class="newconv-field nc-startbar-model">
                <orc-model-picker id="nc-model" independent-execution presets></orc-model-picker>
              </div>
              <div class="newconv-field nc-startbar-effort">
                <orc-effort-slider id="nc-effort"></orc-effort-slider>
              </div>
              <div class="newconv-field nc-startbar-time-limit" hidden>
                ${timeLimitMenuHtml('nc')}
              </div>
              <div class="newconv-field nc-startbar-fast">
                <orc-fast-toggle id="nc-fast" named></orc-fast-toggle>
              </div>
              <div class="newconv-field nc-startbar-permission">
                <orc-permission-toggle id="nc-permission"></orc-permission-toggle>
              </div>
              <div class="newconv-field nc-startbar-auto-merge" hidden></div>
              <div class="newconv-field nc-startbar-cloud">
                <orc-cloud-toggle id="nc-cloud"></orc-cloud-toggle>
              </div>
              <div class="newconv-field nc-startbar-account" hidden>
                <orc-account-toggle id="nc-account"></orc-account-toggle>
              </div>
            </div>
            <span class="nc-actions">
              <orc-icon-button id="nc-attach" label="${ATTACH_LABEL}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg></orc-icon-button>
              <input id="nc-attach-input" type="file" accept="${ATTACH_ACCEPT}" multiple hidden>
              <orc-button id="nc-start-now" size="compact" variant="ghost" title="Start this run now, beside the runs in the queue" hidden>Start now</orc-button>
              <orc-split-button id="nc-start" size="compact" label="What Enter starts" menu-label="Choose what Enter starts">
                <orc-button id="nc-send" size="compact" disabled>Plan</orc-button>
                ${NC_START_CHOICES.map(choice => `<button type="button" slot="menu" role="menuitemradio" aria-checked="false" class="nc-start-choice" data-start-choice="${choice.key}"${choice.pastedPr ? ' hidden' : ''}><svg class="nc-start-tick" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span class="nc-start-choice-text"><span class="nc-start-choice-name">${choice.name}</span><span class="nc-start-choice-line">${choice.line}</span></span></button>${choice.pastedPr ? '<div slot="menu" role="separator" class="nc-start-sep" hidden></div>' : ''}`).join('')}
              </orc-split-button>
            </span>
          ` })}
        <div class="nc-tray">
          <span class="nc-repeat-hint" role="status"></span>
          <span id="nc-effort-notice" class="nc-status" role="status" hidden></span>
          <span id="nc-cli-notice" class="nc-status error" role="status" hidden></span>
          <span id="nc-status" class="nc-status keys" role="status" aria-live="polite" aria-atomic="true"><strong>Enter to plan</strong> — nothing builds until you start it</span>
          <details id="nc-ship-preview" class="nc-ship-preview" hidden><summary id="nc-ship-preview-summary" aria-live="polite"></summary><p class="nc-ship-preview-more"></p></details>
          <span id="nc-newline-hint" class="nc-newline-hint">Shift+Enter for a new line</span>
        </div>
        ${launchFallbackHtml}
      </div>
      <div class="nc-plugin-panels"></div>
      ${evalsPanelHtml}
      ${designPanelHtml}
    </div>
    </div>
    <div class="nc-project-state" hidden>
      <orc-select id="nc-project" label="Project" searchable></orc-select>
    </div>`;
  for (const extension of projectComposerExtensions.values()) mountProjectComposer(extension, view);
  // Both pickers feed the same project selection for tickets and launches.
  $('nc-switch-project').addEventListener('click', async () => {
    await waitForLaunchLaptops();
    if (view.hidden || ncBusy) return;
    if (ncNoProjects() && !hasLinkedLaunchLaptops()) window.orcOpenAddProject?.();
    else window.orcOpenSwitchProjectPalette?.();
  });
  window.dispatchEvent(new CustomEvent('orc-newconv-ready', { detail: { root: view } }));
  ncSelection = mountLaunchSelection(view, {
    capabilities: ncLaunchEffort, presetAgent, accounts: ncAgentAccounts, accountNames: ncAgentAccountNames,
  });
  const syncDefaultMachineChoice = () => {
    const project = ncCurrentProject();
    if (ncConfigCache || ncFallback) ncApplyDefaultMachine(project, ncPendingDefaultMachine);
  };
  document.addEventListener('orc:local-only', () => {
    if (thisComputerOnly) {
      ncPendingDestination = null;
      if (ncRemote) {
        ncReturnLocal();
        ncExplicitDestination = false;
        if (!view.hidden) loadNewConvProjects();
      }
    }
    syncDefaultMachineChoice();
  });
  view.querySelector('#nc-model')?.addEventListener('change', syncDefaultMachineChoice);
  view.querySelector('#nc-cloud')?.addEventListener('change', () => {
    // Turning the project's own runner off is a pick for this send.
    if (ncDefaultCloud && !ncSelection.cloud) {
      ncDefaultCloud = false;
      ncExplicitDestination = true;
      ncExplicitProject = ncCurrentProject();
    }
    syncDefaultMachineChoice();
  });
  fitLaunchBar(view.querySelector('.nc-startbar-config'));
  window.addEventListener('orc-plugins-changed', () => {
    ncSyncComposer?.();
    if (ncAvailabilityKnown && !ncLaunchCache.available && ncHasAgent()) ncFetchProjects().catch(() => {});
  });
  window.addEventListener('orc-config-changed', () => ncSyncComposer?.());
  window.addEventListener('orc-ship-preview-changed', () => ncSyncIntent());
  const ncTray = view.querySelector('.nc-tray');
  if (ncTray && typeof ResizeObserver !== 'undefined') {
    let trayFitFrame = 0;
    let lastTrayWidth = -1;
    let lastTraySig = '';
    const fitTray = () => {
      trayFitFrame = 0;
      const previewEl = ncTray.querySelector('#nc-ship-preview');
      const summary = previewEl?.querySelector('summary');
      const width = Math.round(ncTray.clientWidth);
      const sig = previewEl?.dataset.signature || '';
      if (window.innerWidth <= 700 || !previewEl || previewEl.hidden || !summary) {
        ncTray.removeAttribute('data-tight');
        lastTrayWidth = width;
        lastTraySig = sig;
        return;
      }
      if (width === lastTrayWidth && sig === lastTraySig) return;
      lastTrayWidth = width;
      lastTraySig = sig;
      ncTray.removeAttribute('data-tight');
      const lineHeight = parseFloat(getComputedStyle(summary).lineHeight) || 18;
      if (summary.getBoundingClientRect().height > lineHeight * 1.45) {
        ncTray.setAttribute('data-tight', '');
      }
    };
    const scheduleTrayFit = (force = false) => {
      if (force) lastTraySig = '';
      if (!trayFitFrame) trayFitFrame = requestAnimationFrame(fitTray);
    };
    ncTray._fitShipTray = () => scheduleTrayFit(true);
    new ResizeObserver(() => scheduleTrayFit(false)).observe(ncTray);
    new MutationObserver(() => scheduleTrayFit(true)).observe(ncTray, { attributes: true, attributeFilter: ['hidden'], subtree: true });
    scheduleTrayFit(true);
  }
  ncSyncAgentAvailability();
  $('nc-project').addEventListener('change', ncSyncAgentAvailability);
  $('nc-model').addEventListener('change', () => $('nc-prompt').focus());

  const configRow = view.querySelector('.nc-startbar-config');
  const prompt = $('nc-prompt'), send = $('nc-send');
  const start = $('nc-start');
  // The design system opens a menu from its arrow's left edge, which hangs it
  // past the composer; line its right edge up with the button's instead. Its
  // layer places itself again when the window or the visual viewport (a phone's
  // keyboard) resizes, so line it up again after that.
  const alignMenu = () => {
    const layer = start.menu?.shadowRoot?.querySelector('[part~="menu"]');
    if (!layer || !start.open) return;
    const left = start.getBoundingClientRect().right - layer.offsetWidth;
    layer.style.left = `${Math.max(8, Math.min(left, innerWidth - layer.offsetWidth - 8))}px`;
  };
  start.addEventListener('open', alignMenu);
  const realign = () => requestAnimationFrame(alignMenu);
  window.addEventListener('resize', realign);
  window.visualViewport?.addEventListener('resize', realign);
  // Themes recolour and reshape the primary button on the button itself; the
  // arrow beside it takes the same fill, ink and corners.
  const matchSendButton = () => {
    const style = getComputedStyle(send);
    const fill = style.getPropertyValue('--orc-green').trim();
    const ink = style.getPropertyValue('--orc-button-text').trim();
    const radius = getComputedStyle(start).getPropertyValue('--orc-button-radius').trim();
    for (const [name, value] of [['--orc-split-button-fill', fill], ['--orc-split-button-ink', ink], ['--orc-split-button-radius', radius]]) {
      if (value) start.style.setProperty(name, value);
      else start.style.removeProperty(name);
    }
    if (fill) start.style.setProperty('--orc-split-button-fill-hover', `color-mix(in srgb, ${fill} 86%, var(--orc-heading, #e0e5e2))`);
    else start.style.removeProperty('--orc-split-button-fill-hover');
  };
  window.addEventListener('orc-theme-painted', matchSendButton);
  new MutationObserver(matchSendButton).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-basics-accent'],
  });
  // A pick in another tab changes what Enter starts here too.
  window.addEventListener('storage', event => {
    if (event.key !== NC_START_CHOICE_KEY) return;
    ncChoice = ncValidChoice(event.newValue);
    ncSyncIntent();
  });
  start.querySelectorAll('[data-start-choice]').forEach(item => item.addEventListener('click', () => {
    ncApplyStartChoice(item.dataset.startChoice, { focusPrompt: true });
  }));
  const attachInput = $('nc-attach-input');
  prompt.addEventListener('orc:before-attach', event => {
    if (!ncSelection.externalAgent) return;
    event.preventDefault();
    ncLaunchFailed(externalAttachmentError(ncSelection.externalAgent, event.detail[0]));
  });
  $('nc-model').addEventListener('change', () => {
    if ($('nc-status').classList.contains('error')) ncLaunchResolved();
  });
  $('nc-attach').addEventListener('click', () => attachInput.click());
  iconButtonTooltip($('nc-attach'));
  attachInput.addEventListener('change', () => {
    const files = Array.from(attachInput.files || []);
    attachInput.value = '';
    prompt.focus();
    window.orcAttachFiles?.(prompt, files);
  });
  prompt.value = ncSavedDraft();
  const savedAttachments = ncSavedAttachments();
  if ((prompt.value || savedAttachments.length) && !laptopArrival && ncPrefill === null) {
    ncMissingProject = ncSavedMissingProject();
    if (ncMissingProject) launchNotice(`Unavailable here: ${ncMissingProject.project}.`);
  }
  ncSetFollowUp(ncSavedFollowUp(prompt.value));
  window.orcRestoreAttachments?.(prompt, savedAttachments);
  prompt.setAttribute('aria-describedby', 'nc-status');
  ncSkillInvocation = bindChatSkills(prompt, () => {
    const repo = ncCurrentProject();
    const agent = ncSelection.value.agent;
    return repo && agent ? `/api/skills?${new URLSearchParams({ repo, agent })}` : null;
  });
  $('nc-model').addEventListener('change', () => ncSkillInvocation.refresh());
  bindPromptComposer(prompt);
  bindReproduce(prompt, start, ncCurrentProject);
  bindDictation(prompt, { owner: ncCurrentProject, changed: () => ncSyncComposer?.() });
  mountPromptTickets(prompt, {
    changed: () => ncSyncComposer?.(),
    reveal: id => flashPluginNote(id) || revealPluginNote(id),
  });
  mountNotesHost({
    view,
    add: (ticket, fromRect) => addPromptTicket(ticket, fromRect),
    removed: id => removePromptTicket(id, { liveOnly: true }),
    updated: ticket => updatePromptTicket(ticket),
  });
  const promptSurface = prompt.closest('.newconv-prompt');
  prompt.addEventListener('pointerdown', () => { promptSurface.dataset.suppressFocusRing = ''; });
  prompt.addEventListener('input', () => { promptSurface.dataset.suppressFocusRing = ''; });
  prompt.addEventListener('input', () => { if (!prompt.value.trim()) ncSetFollowUp(null); });
  // Only reset suppression on a real in-page focus move. A window blur (e.g.
  // switching to a terminal pane) also fires here; clearing then would let the ring
  // flash when the window refocuses the still-focused textarea.
  prompt.addEventListener('blur', () => { if (document.hasFocus()) delete promptSurface.dataset.suppressFocusRing; });
  // An image-only prompt is legitimate — the attachment client fires `input`
  // when a thumbnail lands, so this re-runs on paste/drop/remove too.
  // Button state alone. ncSetBusy() calls this around a submit, so it must not
  // clear the launch notice the submit just painted — only real input does.
  const syncButtons = () => {
    const plan = promptPlanContext();
    const hasContext = promptTickets().length || promptMeeting() || plan?.kind || window.orcTextareaHasAttachments?.(prompt);
    const filled = Boolean(prompt.value.trim() || (!(plan && !plan.kind) && hasContext));
    // With no signed-in agent or installed CLI, hide unavailable model controls
    // and make Connect an agent the primary action.
    const launchable = ncLaunchable();
    if (configRow) configRow.hidden = !launchable;
    if (!launchable) {
      if ($('nc-effort-notice')) $('nc-effort-notice').hidden = true;
      if ($('nc-cli-notice')) $('nc-cli-notice').hidden = true;
    }
    const refused = ncSelection.externalAgent && ncExternalAttachment();
    if (refused) ncLaunchFailed(externalAttachmentError(ncSelection.externalAgent, refused));
    send.hidden = false;
    send.disabled = ncBusy || !(filled || canFinishDictation(prompt));
    if (refused || (ncSelection.externalAgent && window.orcTextareaUploading?.(prompt))) send.disabled = true;
    if (ncSelection.blocker || (!promptMeeting() && !plan && ncSelection.evalsBlocker) || ncProjectListPending()) send.disabled = true;
    if (!launchable) send.disabled = ncBusy;
    if (ncDestinationBlocked()) send.disabled = true;
    // Every change to the prompt, typed or programmatic, passes through here.
    if (prompt.hasAttribute('data-private-report')) ncSaveDraft('');
    else ncSaveDraft(prompt.value, window.orcTextareaAttachments?.(prompt) || []);
    // A pick for a pasted PR link belongs to that draft alone, so emptying
    // the composer, by hand or by a launch, lets the next link say Review.
    if (!prompt.value.trim()) ncResetLinkChoice();
    // What Enter does follows the draft: a typed /orc:run builds.
    ncSyncIntent();
  };
  const sync = () => {
    if (!launchAttempts.pending) ncLaunchResolved();
    syncButtons();
  };
  prompt.addEventListener('input', sync);
  prompt.addEventListener('input', () => { ncFocusFallback = false; });
  view.addEventListener('change', syncButtons);
  prompt.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.defaultPrevented && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (ncBusy) return;
      if (!ncLaunchable()) ncOpenAgentSetup();
      else newConvSubmit(ncStartMode(), 'start', inBackground(e));
    }
  });
  send.addEventListener('click', e => {
    if (!ncLaunchable()) ncOpenAgentSetup();
    else newConvSubmit(ncStartMode(), 'start', inBackground(e));
  });
  // Shown only while Start queues (ncSyncIntent), so it always skips the queue.
  $('nc-start-now')?.addEventListener('click', e => {
    if (ncLaunchable()) newConvSubmit(ncStartMode(), 'start', { ...inBackground(e), now: true });
  });
  ncSyncComposer = syncButtons;
  refreshLaunchPicker = mountLaunchPicker(computer => ncPickComputer({ computer }), () => ncRemote?.computer, () => Boolean(ncFallback));
  wireLaunchFallback({
    pick: ncPickFallback,
    more: () => $('nc-laptop').shadowRoot.querySelector('[part~="trigger"]').click(),
    clone: () => window.orcOpenAddProject(ncFallback.clone, { name: ncFallback.clone }, null, { launchKey: ncFallback.origin.launchKey }),
    retry: ncRetryDefault,
  });
  $('nc-laptop-accept').addEventListener('click', () => {
    if (ncRemote?.failed || ncRemote?.missing) {
      ncChooseLaunchProject({ ...ncRemote, noProject: ncRemote.missing });
      return;
    }
    if (ncMissingProject) {
      ncSwitchProject('');
      return;
    }
    launchNotice('');
    ncFocusPrompt();
  });
  // A tablet that gains a trackpad swaps the mode line for the shortcuts.
  if (!ncTouchWatched) {
    ncTouchWatched = true;
    window.matchMedia?.(NC_TOUCH_QUERY).addEventListener?.('change', () => ncSyncIntent());
  }
  sync();
  ncSyncIntent();
  matchSendButton();
}

// The offered projects, shared by the composer's hidden select and the command
// palette's Switch project tier so the two can never disagree about the list or
// its order. ncProjects() is the last successful fetch: the palette renders it
// immediately and re-renders when the refetch lands.
let ncProjectsCache = [];
export function ncProjects() {
  return ncProjectsCache;
}
// config.repos keys and project.path are both server-canonical (~-form), so a
// direct key match is the same identity the endpoint enforces. Most-recently-
// used first — this list is about "what am I working on now", unlike Settings'
// drag-ordered index. Never-run projects trail.
export async function ncFetchProjects() {
  const d = await fetchConfigData();
  ncConfigCache = d.config || null;
  ncSelfId = d.selfId || null;
  ncSelfName = d.selfName || '';
  globalThis.ORC_STARTED_RUN_BACKGROUND = ncConfigCache?.ui?.startedRun === 'background';
  ncDefaultStale = false;
  ncLaunchEffort = d.launchEffort || {};
  ncAgentAccounts = agentAccountsMap(d);
  ncAgentAccountNames = agentAccountNamesMap(d);
  if (!ncRemote) ncSelection?.refresh(ncLaunchEffort, ncAgentAccounts, ncAgentAccountNames);
  ncLaunchCache = ncLaunchBackend(d);
  ncAvailabilityKnown = true;
  ncProjectsLoadFailed = false;
  // A project hidden on the Projects screen leaves the switcher. One that is
  // open or being opened stays, so its home still loads from a run's link.
  const hidden = new Set((d.config?.ui?.hiddenProjects || []).map(path => normPath(path)));
  const open = [newConvPendingProject, $('nc-project')?.value];
  ncProjectsCache = newConvProjectsByRecency(d.projects, (d.config && d.config.repos) || {})
    .filter(project => !hidden.has(normPath(project.path)) || open.includes(project.path));
  // Composer already exists by the time this resolves (showNewConversation
  // builds it before calling loadNewConvProjects), so apply immediately
  // instead of waiting for the next keystroke to run sync().
  // The project list is stored first: with availability known and no projects,
  // the start arrow turns off, which closes its open menu.
  ncSyncComposer?.();
  ncSyncIntent();
  return ncProjectsCache;
}
window.addEventListener('orc:projects-hidden', () => { ncFetchProjects().catch(() => {}); });
function ncSyncAgentAvailability() {
  if (ncRemote) return;
  const project = ncCurrentProject();
  const { hidden, unavailable } = projectCloudAvailability(ncConfigCache, ncProjectsCache, project);
  ncSelection?.setHidden(hidden);
  ncSelection?.setUnavailable(unavailable);
  ncSyncIntent();
  if (project) ncApplyDefaultMachine(project, ncPendingDefaultMachine);
}
export function ncProjectName(path) {
  return String(path || '').replace(/\/+$/, '').split('/').pop() || String(path || '');
}
export function ncSwitchProject(path, key, { defaultMachine, explicit = false, focusFallback = false } = {}) {
  ncReturnLocal();
  ncCloseFallback();
  ncDropDefaultCloud();
  ncFocusFallback = focusFallback;
  ncExplicitDestination = explicit;
  ncExplicitProject = path;
  ncHoldPick = false;
  ncMissingProject = null;
  ncExplicitNoProject = path === '';
  if ($('nc-laptop-notice')?.hidden === false) launchNotice('');
  cancelDictation($('nc-prompt'));
  if ($('nc-prompt')) {
    if (key) $('nc-prompt').dataset.launchKey = key;
    else delete $('nc-prompt').dataset.launchKey;
  }
  newConvPendingProject = path;
  ncPendingDefaultMachine = defaultMachine ? normalizeDefaultMachine(defaultMachine) : null;
  if (location.hash.replace(/^#/, '').split('/')[0] === 'new') {
    loadNewConvProjects();
    ncFocusPrompt();
  } else {
    location.hash = 'new';
  }
}

// Re-fetched on every show so a project added/edited in Settings appears here
// without a reload. Filtered to config.repos — the endpoint rejects anything
// else, so run-history-only projects must not be offered.
async function loadNewConvProjects() {
  const sel = $('nc-project');
  if (!sel) return;
  const generation = ++ncProjectsLoadGeneration;
  if (typeof laptopArrival !== 'undefined' && laptopArrival && incomingDraft === undefined) {
    const prompt = $('nc-prompt');
    prompt.readOnly = true;
    ncSetBusy(true);
    const payload = await laptopArrival;
    if (generation !== ncProjectsLoadGeneration) return;
    prompt.readOnly = false;
    incomingDraft = payload?.draft && location.hash === '#new' ? payload : null;
    if (incomingDraft) {
      // A previous visit may have restored this computer's old thumbnails.
      window.orcClearAttachments?.(prompt);
      ncRestoreDraft(incomingDraft.draft);
    }
    ncSetBusy(false);
  }
  if (ncProjectsCache.length) {
    ncApplyProjects(ncProjectsCache, { provisional: true });
  } else {
    ncProjectsLoadFailed = false;
    sel.setCustomSelectStatus?.('Loading projects…', true);
    ncSyncComposer?.();
  }
  try {
    const projects = await ncFetchProjects();
    if (generation !== ncProjectsLoadGeneration) return;
    if (incomingDraft) {
      matchLaunchLaptop(projects, incomingDraft);
      incomingDraft = null;
    }
    ncApplyProjects(projects);
  } catch (e) {
    if (generation !== ncProjectsLoadGeneration) return;
    ncProjectsLoadFailed = true;
    ncDefaultStale = false;
    sel.setCustomSelectStatus?.("Couldn’t load projects — reopen New conversation to retry");
    if (!$('nc-project-name')?.textContent) ncRenderHeader('', { settled: true });
    ncSyncComposer?.();
  }
}

let ncProjectsLoadGeneration = 0;
let ncProjectsLoadFailed = false;
// A remembered name can appear before the picker has any options. An empty
// value means "No project" only after the list has arrived.
function ncProjectListPending() {
  return !ncRemote && !ncProjectsLoadFailed && !$('nc-project').querySelector('option');
}
// A provisional apply paints the cached list while the refetch is in flight.
// It keeps a pending project it cannot find, because a project added a moment
// ago is only in the refetched list.
function ncApplyProjects(projects, { provisional = false } = {}) {
  const sel = $('nc-project');
  if (!sel) return;
  const prev = sel.value;
  const wanted = ncMissingProject ? '' : newConvPendingProject;
  const has = path => projects.some(p => p.path === path);
  const draft = $('nc-prompt').dataset;
  if (draft.launchKey && !provisional && !projects.some(p => p.path === (wanted ?? prev) && matchesLaunchKey(p, draft.launchKey))) {
    launchNotice('This project is no longer available here. Check the project before sending.');
    delete draft.launchKey;
  }
  if (!provisional || has(wanted)) newConvPendingProject = null;
  const target = wanted === '' ? ''
    : wanted && has(wanted) ? wanted
    : prev && has(prev) ? prev
      : (projects[0]?.path ?? '');
  if (target) ncExplicitNoProject = false;
  if ((!provisional || has(wanted)) && target !== ncExplicitProject) ncExplicitDestination = false;
  if (target !== prev) {
    ncDropDefaultCloud();
    ncCloseRepeat();
    cancelDictation($('nc-prompt'));
  }
  // A draft sent to No project, such as Settings' Optimize, keeps the project
  // you last worked in for the next New conversation.
  if ((!provisional || has(wanted)) && wanted !== '') ncSaveProject(target);
  // `selected` in the markup, not a later `.value =`: <orc-select> mirrors
  // its light-DOM options into the shadow select on every sync, and that
  // mirror copies each option's `selected` — so a value assigned in the same
  // tick as innerHTML is silently reverted by the next sync, which is why
  // Switch project appeared to do nothing.
  // "No project" trails the real ones so the default selection is still the
  // project you last worked in — it is there for a question that needs no
  // repository, not as the resting state.
  sel.innerHTML = projects.map(p => {
    const selected = p.path === target ? ' selected' : '';
    return `<option value="${esc(p.path)}"${selected}>${esc(ncProjectName(p.path))}</option>`;
  }).join('') + `<option value=""${target ? '' : ' selected'}>No project</option>`;
  sel.syncCustomSelect?.();
  sel.setCustomSelectStatus?.(projects.length ? '' : 'No projects available');
  // Switching project retargets the composer — the previous launch's
  // confirmation no longer describes what Enter would start.
  ncLaunchResolved();
  ncRenderHeader(newConvPendingProject ?? undefined);
  ncSyncAgentAvailability();
  ncPendingDefaultMachine = null;
  window.dispatchEvent(new CustomEvent('orc-project-changed', { detail: { project: target, config: ncConfigCache } }));
  ncSyncComposer?.();
  ncSkillInvocation?.refresh();
}

// The composer's ticket badges, with the board's live copy of each note when
// it has one: edits made after attaching still send the current text and images.
function ncLinkedTickets() {
  return promptTickets().map(entry => {
    if (entry.sourceRun) return entry;
    const live = pluginNoteTicket(entry.id);
    return { ...entry, body: live?.body ?? entry.body, images: live?.images ?? entry.images };
  });
}

function newConvInput(mode = 'orc') {
  const { agent, model, effort, fast } = ncSelection.value;
  const transport = ncLaunchCache.backend;
  // The entry command must precede attachment references for harness parsing.
  const promptEl = $('nc-prompt');
  const tickets = ncLinkedTickets();
  const plan = promptPlanContext();
  const withAttachments = text => window.orcAppendAttachmentReferences?.(text, promptEl) ?? text;
  const compose = value => {
    const description = composerText(value).trim();
    // Feedback or a sync conflict is a request on its own; a plan, which has
    // no kind, needs to be told what to do.
    if (((plan && !plan.kind)) && !description) return '';
    return withAttachments(
      plan ? planContextPrompt(plan, description)
      : composeTicketPrompt(tickets, description),
    );
  };
  const prompt = compose(promptEl.value);
  const prefix = agent === 'codex' ? '$' : '/';
  // A plan records the preset for Start work and runs on its lead alone.
  const planning = mode === 'orc-plan' || mode === 'orc-plan-session';
  // A meeting's prep run or a plan context run takes the agent, model, effort
  // and speed, and none of the composer's other launch options.
  const standalone = Boolean(promptMeeting() || (plan && plan.kind !== 'feedback'));
  const orchestration = mode === 'orc' && !standalone && ncSelection.orchestration;
  const command = mode === 'orc' ? 'run' : mode.replace(/^orc-/, '');
  // Only a change run fans out; planning and tickets never carry evals. A
  // candidate's own prompt replaces the typed text alone: it keeps the tickets
  // and attachments every candidate shares.
  const ownPrompt = candidate => candidate.prompt
    ? { ...candidate, prompt: compose(candidate.prompt) } : candidate;
  const evals = mode === 'orc' && !standalone && ncSelection.evals ? { candidates: ncSelection.evalsCandidates.map(ownPrompt) } : null;
  const autoMerge = mode === 'orc' && !evals && !standalone && ncAutoMergeOn();
  // Orchestrate is each candidate's own; the judge takes none.
  const orchestrationPreset = planning ? ncSelection.selectedPreset
    : orchestration ? ncSelection.orchestrationPreset : null;
  return { agent, model, effort, fast, orchestration: !evals && orchestration, orchestrationPreset, autoMerge, evals, mode, prompt, transport,
           tickets, command: `${prefix}orc:${command}${prompt ? ` ${prompt}` : ''}` };
}

function ncLaunchResolved() {
  clearTimeout(ncLaunchTimer);
  const status = $('nc-status');
  if (!status || !(status.classList.contains('launching') || status.classList.contains('error'))) return;
  status.classList.remove('launching', 'error');
  // Back to the hint for whatever Enter currently does, not a hardcoded one.
  ncSyncIntent();
}
// The confirmation is a "most recent launch" notice, not a persistent state —
// it expires on its own so a composer left open doesn't still claim a run just
// started minutes ago.
let ncLaunchTimer = 0;
const NC_LAUNCH_NOTICE_MS = 30000;
// The surfaced run is announced here and highlighted in Recent Prompts. Keep
// navigation user-driven, but make the confirmation itself a direct run link.
// The run whose startup trust notice is showing, so its polls do not redraw it.
let ncTrustRun = null;
function ncShowStatusSurface() {
  const status = $('nc-status');
  const preview = $('nc-ship-preview');
  if (status) status.hidden = false;
  if (preview) preview.hidden = true;
  const promptEl = $('nc-prompt');
  if (promptEl && promptEl.getAttribute('aria-describedby') !== 'nc-status') {
    promptEl.setAttribute('aria-describedby', 'nc-status');
  }
  return status;
}

function ncLaunchNeedsTrust(attempt) {
  const status = $('nc-status');
  if (!status || ncTrustRun === attempt.runId) return;
  ncShowStatusSurface();
  clearTimeout(ncLaunchTimer);
  status.classList.remove('launching', 'error');
  status.classList.add('needs-trust');
  ncTrustRun = attempt.runId;
  const agent = attempt.record?.agent === 'codex' ? 'Codex' : 'Claude';
  const message = document.createElement('span');
  message.textContent = `${agent} needs you to finish its trust review and close the panel. Your prompt is queued for 5 minutes.`;
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = 'Open terminal';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const response = await fetch(`/runs/${encodeURIComponent(attempt.runId)}/open-session`, { method: 'POST' });
      if (!response.ok) throw new Error('Could not open the terminal. Try again.');
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  });
  status.replaceChildren(message, button);
  announce(message.textContent);
}
function ncLaunchStarted(run) {
  const status = $('nc-status');
  if (!status) return;
  ncShowStatusSurface();
  status.classList.remove('error', 'needs-trust');
  ncTrustRun = null;
  status.classList.add('launching');
  status.innerHTML = `<a class="nc-run-link" href="${ncRunHref(run)}"><svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M176.49,95.51a6,6,0,0,1,0,8.49l-56,56a6,6,0,0,1-8.49,0l-24-24a6,6,0,0,1,8.49-8.49L116,147.51l52-52A6,6,0,0,1,176.49,95.51ZM230,128A102,102,0,1,1,128,26,102.12,102.12,0,0,1,230,128Zm-12,0a90,90,0,1,0-90,90A90.1,90.1,0,0,0,218,128Z"/></svg>Run started — open run</a>`;
  clearTimeout(ncLaunchTimer);
  ncLaunchTimer = setTimeout(ncLaunchResolved, NC_LAUNCH_NOTICE_MS);
}
function ncRestoreDraft(material) {
  const promptEl = $('nc-prompt');
  if (promptEl && material) {
    promptEl.value = material.text || '';
    if (material.request?.launchKey) promptEl.dataset.launchKey = material.request.launchKey;
    window.orcRestoreAttachments?.(promptEl, material.attachments || []);
    restorePromptTickets(material.tickets || [], material.meeting, material.planContext);
    ncSetFollowUp(material.request?.followUp || null);
    ncSyncComposer?.();
  }
}
function ncLaunchFailed(message, material) {
  if (material) ncSelection.restore({ ...material.request,
    ...(typeof material.orchestration === 'boolean' ? { orchestration: material.orchestration } : {}) });
  ncRestoreDraft(material);
  const status = $('nc-status');
  if (!status) return;
  ncShowStatusSurface();
  clearTimeout(ncLaunchTimer);
  status.classList.remove('launching', 'needs-trust');
  ncTrustRun = null;
  status.classList.add('error');
  status.textContent = message || 'No run appeared — try again from the composer';
}

export function restoreFailedLaunchPrompt(runId) {
  ncRecoveryRun = runId;
}

function ncLaunchSending(session, transport) {
  const status = $('nc-status');
  if (!status) return;
  ncShowStatusSurface();
  clearTimeout(ncLaunchTimer);
  status.classList.remove('error');
  status.classList.add('launching');
  status.innerHTML = `<svg width="13" height="13" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M176.49,95.51a6,6,0,0,1,0,8.49l-56,56a6,6,0,0,1-8.49,0l-24-24a6,6,0,0,1,8.49-8.49L116,147.51l52-52A6,6,0,0,1,176.49,95.51ZM230,128A102,102,0,1,1,128,26,102.12,102.12,0,0,1,230,128Zm-12,0a90,90,0,1,0-90,90A90.1,90.1,0,0,0,218,128Z"/></svg>Sent to ${transportLabel(transport)}session "${esc(String(session || ''))}"<span class="nc-launch-dot" aria-hidden="true"></span>`;
}

// The unsent prompt outlives the page: a merge reinstalls Orc, the daemon
// restarts, and Orc.app reloads the window, which would otherwise wipe it.
const NC_DRAFT_KEY = 'orcComposerDraft';
const NC_DRAFT_ATTACHMENTS_KEY = 'orcComposerDraftAttachments';
// Keep the unresolved origin with the draft across reloads and further switches.
const NC_MISSING_PROJECT_KEY = 'orcComposerMissingProject';
let ncMissingProject = null;
function ncSavedMissingProject() {
  try {
    const saved = JSON.parse(localStorage.getItem(NC_MISSING_PROJECT_KEY));
    if (typeof saved?.project === 'string' && saved.project) {
      return { project: saved.project, launchKey: typeof saved.launchKey === 'string' ? saved.launchKey : null };
    }
  } catch {}
  return null;
}
function ncSavedDraft() {
  try { return localStorage.getItem(NC_DRAFT_KEY) || ''; } catch (e) { return ''; }
}
function ncSavedAttachments() {
  try {
    const saved = JSON.parse(localStorage.getItem(NC_DRAFT_ATTACHMENTS_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(reference => typeof reference === 'string') : [];
  } catch (e) { return []; }
}
// What the draft starts a run for outlives the page with it, so a reload
// between Fix it (or a follow-up's Start run) and Start still notes the new
// run on the checks or step it was started for, and they stop offering Fix it.
const NC_DRAFT_FOLLOW_UP_KEY = 'orcComposerDraftFollowUp';
function ncSetFollowUp(followUp) {
  ncFollowUp = followUp;
  try {
    if (followUp) localStorage.setItem(NC_DRAFT_FOLLOW_UP_KEY, JSON.stringify(followUp));
    else localStorage.removeItem(NC_DRAFT_FOLLOW_UP_KEY);
  } catch (e) {}
}
// The saved marker, only while the restored draft still names its run.
function ncSavedFollowUp(text) {
  try {
    const saved = JSON.parse(localStorage.getItem(NC_DRAFT_FOLLOW_UP_KEY) || 'null');
    return saved && typeof saved.runId === 'string' && saved.runId && String(text || '').includes(saved.runId) ? saved : null;
  } catch (e) { return null; }
}
function ncSaveDraft(text, attachments = []) {
  try {
    if (text) localStorage.setItem(NC_DRAFT_KEY, text);
    else {
      localStorage.removeItem(NC_DRAFT_KEY);
      localStorage.removeItem(NC_DRAFT_FOLLOW_UP_KEY);
    }
    // A reload loses the live connection and selection. Require a fresh pick
    // before this draft can fall back to the viewer's last local checkout.
    const project = ncRemote?.project || ncRemote?.origin;
    const unresolved = ncRemote ? {
      project: (project?.name || 'No project') + ' on ' + ncRemote.computer.name,
      launchKey: project?.launchKey,
    } : ncMissingProject;
    if ((text || attachments.length) && unresolved) localStorage.setItem(NC_MISSING_PROJECT_KEY, JSON.stringify(unresolved));
    else localStorage.removeItem(NC_MISSING_PROJECT_KEY);
    if (attachments.length) localStorage.setItem(NC_DRAFT_ATTACHMENTS_KEY, JSON.stringify(attachments));
    else localStorage.removeItem(NC_DRAFT_ATTACHMENTS_KEY);
  } catch (e) {}
}
const NC_SHIP_CHEVRON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function ncAppendParts(parent, parts) {
  if (!parts) return;
  if (parts.before) parent.append(parts.before);
  if (parts.code) {
    const code = document.createElement('code');
    code.textContent = parts.code;
    parent.append(code);
  }
  if (parts.after) parent.append(parts.after);
}

function ncMakeSpan(className, content = null) {
  const span = document.createElement('span');
  if (className) span.className = className;
  if (typeof content === 'string') span.textContent = content;
  else if (content) ncAppendParts(span, content);
  return span;
}

function ncMakeChevron() {
  const tpl = document.createElement('template');
  tpl.innerHTML = NC_SHIP_CHEVRON;
  return tpl.content.firstElementChild;
}

function ncRenderShipPreview(container, { on, projectName, queues, preview, saveFailed, savedOn }) {
  const summary = container.querySelector('#nc-ship-preview-summary');
  const more = container.querySelector('.nc-ship-preview-more');
  if (!summary || !more) return;
  const described = describeShipPreview(preview);
  const sig = JSON.stringify([on, projectName, queues, preview, saveFailed, savedOn]);
  if (container.dataset.signature === sig) return;
  container.dataset.signature = sig;

  const nodes = [];
  if (!on) {
    const desktop = ncMakeSpan('nc-sp-desktop');
    const lead = document.createElement('strong');
    lead.textContent = queues ? 'Enter to queue' : 'Enter to build';
    desktop.append(lead, queues ? ' — waits its turn, waits at Ship · ' : ' — waits at Ship · ');
    desktop.append(
      ncMakeSpan('nc-sp-long', described.composerOffLong),
      ncMakeSpan('nc-sp-short', described.composerOffShort),
    );
    if (saveFailed) desktop.append(ncMakeSpan('nc-sp-error', ' · Not saved in this browser'));
    desktop.append(ncMakeChevron());

    const touch = ncMakeSpan('nc-sp-touch');
    const touchLead = document.createElement('strong');
    touchLead.textContent = queues ? 'Queued · waits at Ship' : 'Waits at Ship';
    touch.append(touchLead, ' · ');
    ncAppendParts(touch, described.composerOffTouch);
    const scope = ncMakeSpan('nc-sp-scope');
    if (saveFailed) scope.append(ncMakeSpan('nc-sp-error', 'Not saved here'));
    else scope.append('Ship when done');
    scope.append(ncMakeChevron());
    touch.append(scope);

    nodes.push(desktop, touch);
  } else {
    const desktopLead = ncMakeSpan('nc-sp-desktop nc-sp-long');
    const enterLead = document.createElement('strong');
    enterLead.textContent = queues ? 'Enter to queue' : 'Enter to build';
    desktopLead.append(enterLead, queues ? ' · waits its turn, then ' : ' · ');

    const outcome = document.createElement('strong');
    ncAppendParts(outcome, described.composerOn);

    const scope = ncMakeSpan('nc-sp-scope');
    scope.append(ncMakeSpan('nc-sp-desktop', ' · '));
    if (saveFailed) {
      scope.append(ncMakeSpan('nc-sp-error', 'Not saved in this browser'));
    } else {
      scope.append('Saved ');
      const longScope = ncMakeSpan('nc-sp-long', 'for ');
      longScope.append(ncMakeSpan('nc-sp-project', projectName || 'this project'));
      scope.append(longScope, ncMakeSpan('nc-sp-short', 'here'));
    }
    scope.append(ncMakeChevron());

    nodes.push(desktopLead, outcome, ncMakeSpan('nc-sp-nowrap', ' · No stop at Ship'), scope);
  }
  summary.replaceChildren(...nodes);
  container.closest?.('.nc-tray')?._fitShipTray?.();

  const moreNodes = ['Build now skips the plan. '];
  if (queues) moreNodes.push('Wait for your turn in the queue, or press Start now to skip it. ');
  if (!on) {
    moreNodes.push('Orc waits for you to choose Ship. ');
    const offWrap = document.createElement('span');
    ncAppendParts(offWrap, described.composerMoreOff);
    moreNodes.push(offWrap, ' ');
  } else {
    const onWrap = document.createElement('span');
    ncAppendParts(onWrap, described.composerMoreOn);
    moreNodes.push(onWrap, ' ');
  }
  if (saveFailed) {
    moreNodes.push('Could not save this choice in this browser.');
  } else {
    moreNodes.push('This browser remembers the switch for future ');
    const strongProj = document.createElement('strong');
    strongProj.textContent = projectName || 'this project';
    moreNodes.push(strongProj, ' builds. Existing runs stay as they are.');
  }
  more.replaceChildren(...moreNodes);
}

function syncExternalMenu(start, intent) {
  const agent = intent.external;
  if (start.externalAgent !== agent) {
    setAgentPlaceholder(agent?.externalRun.placeholder);
    start.externalAgent = agent;
    start.querySelectorAll('[data-external-choice]').forEach(item => item.remove());
    const template = start.querySelector('[data-start-choice="build"]');
    for (const action of agent?.externalRun.actions || []) {
      const item = template.cloneNode(true);
      delete item.dataset.startChoice;
      item.dataset.externalChoice = action.id;
      item.hidden = false;
      item.querySelector('.nc-start-choice-name').textContent = action.label;
      item.querySelector('.nc-start-choice-line').textContent = action.description;
      item.addEventListener('click', () => {
        externalChoices.set(agent.id, action.id);
        ncLaunchResolved();
        ncSyncIntent();
        $('nc-prompt').focus();
      });
      start.append(item);
    }
    start.querySelectorAll('[data-start-choice]').forEach(item => {
      item.hidden = Boolean(agent) || (item.dataset.startChoice === 'evals' && !ncCurrentProject());
    });
  }
  if (!agent) return;
  start.querySelectorAll('[data-external-choice]').forEach(item => {
    item.setAttribute('aria-checked', String(item.dataset.externalChoice === intent.action.id));
  });
  const toggle = $('nc-cloud');
  toggle.checked = intent.cloud;
  toggle.unavailable = intent.localOnly ? 'Link a pull request to review it in the cloud.' : '';
}

function ncSyncIntent() {
  const send = $('nc-send'), status = $('nc-status');
  if (!send) return;
  // Every draft change passes through here. Each write is skipped when
  // nothing changed: replacing the button's label between a press and its
  // release loses the click, and rewriting the hint has a screen reader say it
  // again.
  const set = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
  // Ship when done shows only beside a build: Plan first hands it to the
  // plan page, where Start work offers it. Update before reading ncStartIntent()
  // so ncAutoMergeOn() sees the current mode.
  document.querySelector('.nc-startbar-auto-merge')?.toggleAttribute('data-plans', Boolean(ncSelection?.externalAgent) || ncStartMode() !== 'orc');
  const intent = ncStartIntent();
  const planMode = intent === NC_START_INTENTS.design ? 'design'
    : intent === NC_START_INTENTS.plan || intent === NC_START_INTENTS.ask ? 'plan'
    : '';
  ncSelection?.setDesign?.(planMode === 'design');
  ncSelection?.setPlanMode?.(planMode);
  // While Start plans or designs, the model picker names the preset route that runs first.
  const picker = $('nc-model');
  if (picker) picker.planMode = planMode;
  set(send, 'variant', 'primary');
  const launchable = ncLaunchable();
  const queues = launchable && ncQueues(intent);
  const label = !launchable ? 'Connect an agent' : queues ? intent.queued : intent.label;
  if (send.textContent !== label) send.textContent = label;
  const startNow = $('nc-start-now');
  if (startNow) {
    if (startNow.hidden === queues) startNow.hidden = !queues;
    if (startNow.disabled !== send.disabled) startNow.disabled = send.disabled;
  }
  // The menu arrow shows only while the choice decides what Enter does: a
  // typed command or a meeting already says. With no agent to
  // launch, the button connects one and the arrow has nothing to offer.
  const start = $('nc-start');
  if (start) {
    syncExternalMenu(start, intent);
    const decides = launchable && (intent.external ? intent.external.externalRun.actions.length > 1 : ncStartChoiceDecides());
    if (start.hasAttribute('data-no-choice') === decides) start.toggleAttribute('data-no-choice', !decides);
    const arrowDisabled = !decides || ncBusy;
    if (start.disabled !== arrowDisabled) start.disabled = arrowDisabled;
    const pastedPr = !intent.external && ncDraftAsksReview();
    const choice = ncPastedReview() ? 'review' : ncStartChoice();
    start.querySelectorAll('[data-start-choice]').forEach(item => {
      set(item, 'aria-checked', String(item.dataset.startChoice === choice));
      const entry = NC_START_CHOICES.find(option => option.key === item.dataset.startChoice);
      if (entry?.pastedPr && item.hidden === pastedPr) item.hidden = !pastedPr;
      const line = item.querySelector('.nc-start-choice-line');
      const text = pastedPr && entry?.prLine ? entry.prLine : entry?.line;
      if (line && text && line.textContent !== text) line.textContent = text;
    });
    const sep = start.querySelector('.nc-start-sep');
    if (sep && sep.hidden === pastedPr) sep.hidden = !pastedPr;
  }
  if (status && !status.classList.contains('launching') && !status.classList.contains('error')) {
    const evalsBlocker = launchable && !promptMeeting() && !(promptPlanContext() && promptPlanContext().kind !== 'feedback') && ncSelection?.evalsBlocker;
    const loadingProject = launchable && $('nc-prompt')?.value && ncProjectListPending();
    const { verb } = intent;
    const background = ncStartsInBackground();
    const touch = ncOnTouch();
    const shipPreviewEl = $('nc-ship-preview');
    const activeProject = ncCurrentProject();
    const showShipPreview = Boolean(
      shipPreviewEl && launchable && activeProject
      && !ncSelection?.blocker && !evalsBlocker && !loadingProject
      && !promptMeeting() && !(promptPlanContext() && promptPlanContext().kind !== 'feedback')
      && !intent.external && ncStartMode() === 'orc' && !ncSelection?.evals && !status.classList.contains('needs-trust')
    );
    if (showShipPreview) {
      const previewState = projectShipPreviewState(activeProject, { config: ncConfigCache });
      const on = ncAutoMergeOn();
      const projectName = previewState.projectName || ncProjectName(activeProject);
      ncRenderShipPreview(shipPreviewEl, {
        on,
        projectName,
        queues,
        preview: previewState,
        saveFailed: previewState.saveFailed,
        savedOn: on && savedShipWhenDoneForProject(activeProject),
      });
      status.classList.remove('blocked');
      status.classList.toggle('keys', !touch);
      status.hidden = true;
      shipPreviewEl.hidden = false;
      const promptEl = $('nc-prompt');
      if (promptEl && promptEl.getAttribute('aria-describedby') !== 'nc-ship-preview-summary') {
        promptEl.setAttribute('aria-describedby', 'nc-ship-preview-summary');
      }
    } else {
      if (shipPreviewEl) shipPreviewEl.hidden = true;
      status.hidden = false;
      const promptEl = $('nc-prompt');
      if (promptEl && promptEl.getAttribute('aria-describedby') !== 'nc-status') {
        promptEl.setAttribute('aria-describedby', 'nc-status');
      }
    // The hint leads with what the button does, in the button's own word.
    let lead = '', hint, setupLink = null;
    const designLine = intent === NC_START_INTENTS.design && ncSelection?.designConfig
      ? designSummaryLine(ncSelection.designConfig) : '';
    const intentLine = queues
      ? ['waits its turn', designLine || intent.queuedLine || intent.line].filter(Boolean).join(', ') + ' · Start now skips the queue'
      : designLine || intent.line;
    if (!launchable) {
      lead = 'Connect an agent to start';
      const missingCli = ncAvailabilityKnown && !ncLaunchCache.available;
      const reason = missingCli ? 'no agent CLI is installed yet.' : 'no agent is signed in yet.';
      const href = ncAgentSetupHref();
      const linkLabel = href === '#welcome' ? 'Open setup' : 'Open Account & devices';
      setupLink = { href, label: linkLabel };
      hint = `${lead} — ${reason} ${linkLabel}`;
    } else if (ncSelection?.blocker) hint = ncSelection.blocker;
    else if (evalsBlocker) hint = `${evalsBlocker} · Add a candidate below`;
    else if (loadingProject) hint = 'Loading projects…';
    else if (ncRemote?.options) {
      const here = launchLaptops.find(item => item.current)?.name || 'this computer';
      lead = (touch ? label : `Enter to ${queues ? 'queue' : verb}`) + ' on ' + ncRemote.computer.name;
      hint = `${lead} — you stay on ${here}`;
    } else if (touch) {
      lead = label;
      hint = intentLine ? `${lead} — ${intentLine}` : lead;
    } else {
      lead = `Enter to ${queues ? 'queue' : verb}${background ? ' in the background' : ''}`;
      hint = intentLine ? `${lead} — ${intentLine}` : lead;
    }
    // Why the button is disabled stays readable on a touch screen, and so does
    // the mode line; only hints about keys are hidden there.
    status.classList.toggle('blocked', Boolean(launchable && (ncSelection?.blocker || evalsBlocker)));
    status.classList.toggle('keys', launchable && intent !== NC_START_INTENTS.ask && !ncSelection?.blocker && !evalsBlocker && !loadingProject && !touch);
    const link = status.querySelector('a.nc-setup-link');
    const sameSetupLink = setupLink
      ? Boolean(link && link.getAttribute('href') === setupLink.href && link.textContent === setupLink.label)
      : !link;
    const expectedChildren = (lead ? 1 : 0) + (setupLink ? 1 : 0);
    if (status.textContent !== hint || Boolean(status.querySelector('strong')) !== Boolean(lead)
      || !sameSetupLink || status.childElementCount !== expectedChildren
      || (lead && status.firstElementChild?.textContent !== lead)) {
      const nodes = [];
      if (lead) {
        const strong = document.createElement('strong');
        strong.textContent = lead;
        nodes.push(strong);
      }
      if (setupLink) {
        const mid = hint.slice(lead.length, hint.length - setupLink.label.length);
        if (mid) nodes.push(mid);
        const anchor = document.createElement('a');
        anchor.className = 'nc-setup-link';
        anchor.href = setupLink.href;
        anchor.textContent = setupLink.label;
        nodes.push(anchor);
      } else {
        nodes.push(hint.slice(lead.length));
      }
      status.replaceChildren(...nodes);
    }
    }
  }
}

// The transport name for launch copy, with its trailing space, chosen from a
// fixed set — never the server's string interpolated into HTML. An absent or
// unrecognised value drops the name rather than guessing the wrong one.
function transportLabel(transport) {
  if (transport === 'headless') return 'headless ';
  return '';
}

// An explicit pick overrides the project's saved machine for this send, and
// for the next ones too while that machine still cannot take them.
function ncRestoreDefault() {
  const path = ncRemote ? ncLocalPath(ncRemote.project) : ncCurrentProject();
  const choice = defaultMachineForPath(ncConfigCache, path, normPath);
  if (choice && (ncHoldPick || ncDefaultMachineProblem(choice, path))) return;
  ncExplicitDestination = false;
  if (!ncRemote) ncApplyDefaultMachine(path);
  else if (choice) ncSwitchProject(path);
}

function ncOpenRemote(computer, id) {
  openLaptop(computer.id, '#' + encodeURIComponent(id), { list: captureSidebarSwitchState() });
}

async function ncSendRemote(destination, request, prompt) {
  const { computer } = destination;
  const material = ncDraftMaterial();
  const status = ncShowStatusSurface();
  ncSetBusy(true);
  status.classList.remove('error');
  status.classList.add('launching');
  status.textContent = `Sending to ${computer.name}…`;
  try {
    const result = await sendToDestination(destination, request, material.attachments);
    const open = () => ncOpenRemote(computer, result.runId);
    if (result.state === 'repeat') {
      const confirm = () => {
        if (ncRemote !== destination || ncBusy || !unchanged()) return;
        return ncSendRemote(destination, { ...request, requestId: newRequestId(), repeatOf: result.runId }, prompt);
      };
      toast(`A run already exists on ${computer.name}.`, {
        actions: [{ label: 'Open run', onClick: open }, { label: 'Start a new run', onClick: confirm }],
      });
      return;
    }
    if (ncRemote === destination && unchanged()) {
      ncClearSubmittedDraft(prompt);
      ncSelection.accepted();
      if (ncExplicitDestination) ncRestoreDefault();
      if (homeShowing()) ncFocusPrompt();
    }
    toast(`${result.queued ? 'Queued' : 'Started'} on ${computer.name}`, {
      actions: [{ label: 'Open run', onClick: open }],
    });
  } catch (error) {
    if (ncRemote === destination) ncLaunchFailed(error.message);
    else showToast(error.message);
  } finally {
    ncSetBusy(false);
    if (ncRemote === destination && status.classList.contains('launching')) ncLaunchResolved();
  }

  function unchanged() {
    return JSON.stringify(material) === JSON.stringify(ncDraftMaterial());
  }
}

async function newConvSubmit(launchMode = 'orc', launchAction = 'start', { background = false, now = false } = {}) {
  if (ncBusy) return;
  if (ncRepeat || ncDestinationBlocked()) return;
  const repo = ncRemote ? ncRemote.launchKey : $('nc-project').value;
  const promptEl = $('nc-prompt');
  const status = $('nc-status');
  // An empty value is No project, a run in a folder of its own, once the
  // list has loaded. Until then the hint reads Loading projects….
  if (!repo && ncProjectListPending()) return;
  if (canFinishDictation(promptEl)) {
    ncSetBusy(true);
    let completed;
    try { completed = await finishDictation(promptEl); }
    finally { ncSetBusy(false); }
    if (!completed) return;
  }
  const external = ncExternalIntent();
  if (external) {
    if (!repo || promptMeeting() || promptPlanContext()) {
      return ncLaunchFailed(`Choose a project and enter a request for ${external.external.label}.`);
    }
    if (window.orcTextareaUploading?.(promptEl)) return;
    const attachment = ncExternalAttachment();
    if (attachment) return ncLaunchFailed(externalAttachmentError(external.external, attachment));
  }
  if (ncRemote) {
    if (!ncRemote.options) return;
    const target = ncRemote;
    ncSetBusy(true);
    try {
      if (await window.orcWaitForAttachments?.(promptEl) === false) throw new Error('Check the attachments and try again.');
    } catch (error) {
      return ncLaunchFailed(error.message);
    } finally {
      ncSetBusy(false);
    }
    if (ncRemote !== target) return;
    if (ncLocalContext(promptEl)) return ncLaunchFailed('Remove the context tied to this computer before sending.');
  }
  if (promptEl.hasAttribute('data-private-report')) {
    if (window.orcTextareaUploading?.(promptEl)) return;
    await stageReportFiles(promptEl);
  }
  const meeting = promptMeeting();
  if (meeting) launchMode = 'orc';
  const { agent, model, effort, fast, orchestration, orchestrationPreset, autoMerge: chosenAutoMerge, evals: chosenEvals, mode, prompt, transport, tickets } = newConvInput(launchMode);
  // No project hides Evals and Ship when done; a choice remembered from a
  // project stays out of its launch rather than being refused.
  const evals = repo ? chosenEvals : null;
  const autoMerge = Boolean(repo) && chosenAutoMerge;
  const hasTicketImages = tickets.some(ticket => (ticket.images || []).length > 0);
  if (!prompt && !hasTicketImages && !meeting) return;
  const designBlocker = !repo && mode === 'orc-plan' && ncSelection.designMixedModels
    ? 'Choose a project to use multiple Design models.' : '';
  if (ncSelection.blocker || designBlocker) {
    ncShowStatusSurface();
    status.textContent = ncSelection.blocker || designBlocker;
    status.classList.remove('launching');
    status.classList.add('error');
    return;
  }
  if (evals && (launchAction !== 'start' || ncSelection.evalsBlocker)) {
    ncShowStatusSurface();
    status.textContent = launchAction !== 'start' ? 'Ship cannot launch an eval — turn Evals off first' : ncSelection.evalsBlocker;
    status.classList.remove('launching');
    status.classList.add('error');
    return;
  }
  if (meeting) launchAction = 'start';
  cancelDictation(promptEl);
  const permissionMode = ncSelection.permissionMode;
  const timeLimitHours = evals ? 0 : ncSelection.timeLimitHours;
  const launchKey = !ncRemote && promptEl.dataset?.launchKey;
  const request = external ? {
    repo, agent, model, mode: 'orc', prompt, externalAction: external.action.id, cloud: external.cloud,
    repeatPolicy: 'ask', requestId: newRequestId(), tickets: tickets.map(ticket => ticket.id),
  } : { repo, ...ncExplicitDestination && !ncRemote && { explicitDestination: true }, ...launchKey && { launchKey }, agent, model, effort, fast, orchestration, claudeAccount: ncSelection.claudeAccount,
    ...(agent !== 'claude' && ncSelection.account ? { account: ncSelection.account } : {}),
    repeatPolicy: 'ask', requestId: newRequestId(),
    ...mode === 'orc-plan' && ncStartIntent() === NC_START_INTENTS.design && { design: ncSelection.designConfig || true },
    // Start that does not read Review starts what it says, even for a PR link
    // the server would otherwise review (typed_review_entry in ui/serve.py).
    ...ncStartIntent() !== NC_START_INTENTS.review && { prReview: false },
    mode, prompt, transport, launchAction, tickets: tickets.map(ticket => ticket.id), ...evals && { evals }, ...autoMerge && { autoMerge },
    ...permissionMode && { permissionMode }, ...now && { now: true }, ...timeLimitHours && { timeLimitHours }, ...meeting && { meetingPrep: meeting }, ...orchestrationPreset && { orchestrationPreset } };
  const planCtx = promptPlanContext();
  if ((mode === 'orc-plan' || mode === 'orc-plan-session') && !meeting && !(planCtx && planCtx.kind !== 'feedback') && ncSelection.plannerLaunch) {
    request.plannerLaunch = ncSelection.plannerLaunch;
  }
  if (ncRemote) {
    const snapshot = ncSelection.presetSnapshot;
    if (snapshot && orchestrationPreset) {
      request.orchestrationPreset = orchestrationPreset;
      request.orchestrationPresetSnapshot = snapshot;
    }
    return ncSendRemote(ncRemote, request, promptEl);
  }
  if (!external && !ncSelection.cloud) {
    const draft = JSON.stringify(ncDraftMaterial());
    const route = location.hash;
    const current = () => !ncRemote && $('nc-project').value === repo && location.hash === route
      && !ncSelection.cloud && !!request.explicitDestination === ncExplicitDestination
      && draft === JSON.stringify(ncDraftMaterial());
    ncSetBusy(true);
    try {
      if (mode === 'orc' && repo && !meeting &&
          !await ensureGitIdentity({ repo, explicitDestination: !!request.explicitDestination, evals: !!evals }, current)) return;
      const preset = orchestration || orchestrationPreset ? ncSelection.selectedPreset : null;
      if (!await confirmLaunchUpgrades(request, preset, current)) return;
      if (!preset && request.model !== model && ncSelection.value.model === model) ncSelection.upgrade(request);
    } catch (error) {
      if (current()) ncLaunchFailed(error.message);
      return;
    } finally {
      ncSetBusy(false);
    }
  }
  // What a plugin's part of the composer adds, such as the feature the run joins.
  for (const { mount } of projectComposerExtensions.values()) Object.assign(request, mount?.launchFields?.(repo));
  const copies = tickets.filter(ticket => ticket.sourceRun);
  if (copies.length) request.ticketCopies = Object.fromEntries(copies.map(ticket => [
    ticket.id, { runId: ticket.sourceRun, images: ticket.images || [] },
  ]));
  // Taken before the draft is cleared: clearing it would let the marker go.
  if (ncFollowUp) request.followUp = ncFollowUp;
  ncSetFollowUp(null);
  const material = structuredClone({ ...ncDraftMaterial(), tickets, orchestration: ncSelection.orchestration });
  const feedbackContext = promptPlanContext();
  const feedback = feedbackContext?.kind === 'feedback' ? feedbackContext.id : null;
  const skillPrompt = external ? prompt : ncSkillInvocation(prompt);
  ncClearSubmittedDraft(promptEl);
  const heldNotes = holdPluginNotes(tickets.filter(ticket => !ticket.sourceRun).map(ticket => ticket.id));
  promptEl.closest('.newconv-prompt')?.setAttribute('data-suppress-focus-ring', '');
  promptEl.focus();
  ncLaunchSending(repo ? ncProjectName(repo) : 'No project', transport);
  // Start and Enter both land here, so a theme that animates the send-off
  // (Comic Strip throws its paper plane) listens for this rather than a click.
  const animations = [];
  if (themeAllowsCharacterMotion()) {
    window.dispatchEvent(new CustomEvent('orc-newconv-launch', {
      detail: { background, waitUntil: animation => animations.push(animation) },
    }));
  }
  const landing = Promise.allSettled(animations);
  try {
    request.prompt = await skillPrompt;
  } catch {
    heldNotes.restore();
    meetingLaunch(meeting, { error: 'Failed to prepare prompt' });
    return ncLaunchFailed('Failed to prepare prompt', ncDraftEmpty() ? { ...material, request } : null);
  }
  // A prompt that no longer names the run is no longer that run's follow-up.
  const { followUp } = request;
  if (followUp && !request.prompt.includes(followUp.runId)) delete request.followUp;
  meetingLaunch(meeting, {});
  const attempt = await launchAttempts.start(request, material);
  const finish = (result, current) => ncFinishLaunch(result, request, { background, landing, current, feedback });
  if (attempt.state === 'repeat') {
    heldNotes.restore();
    ncOfferRepeat(attempt.response.runId, request, material, finish);
  } else {
    await finish(attempt, true);
  }
}

function ncOfferRepeat(runId, request, material, finish) {
  const { description, details } = matchingRunDescription(runId);
  const promptEl = $('nc-prompt');
  meetingLaunch(request.meetingPrep, { runId });
  const confirmed = { ...request, repeatOf: runId, requestId: newRequestId() };
  let dismiss;
  const confirm = async () => {
    const started = await launchAttempts.start(confirmed, material);
    if (started.response && started.state === 'failed') return (started.error || 'The launch failed.') + ' Edit the prompt to try again.';
    if (!started.response || started.state === 'repeat') return started.error || 'Could not start a new run. Try again.';
    const current = Boolean(dismiss && ncRepeat === dismiss);
    if (current) {
      ncCloseRepeat();
      ncClearSubmittedDraft(promptEl);
      ncFocusPromptNow();
    }
    await finish(started, current);
  };
  if (!ncDraftEmpty() || $('nc-project').value !== request.repo || !homeShowing()) {
    // A late match still offers both runs without replacing the next draft.
    const actions = [
      { label: 'Open existing run', onClick: () => openStartedChat(runId) },
      { label: 'Start a new run', dismiss: false, onClick: async notice => {
        notice.update({ title: 'Starting a new run…', actions: [], tone: 'loading' });
        const error = await confirm();
        if (error) notice.update({ title: error, actions, tone: 'error' });
        else notice.dismiss();
      } },
    ];
    const notice = toast('A run already exists for this prompt.', { description, actions });
    details?.then(text => { if (text) notice.update({ description: text }); });
    return;
  }
  ncRestoreDraft({ ...material, request, tickets: material.tickets.map(ticket => ({ ...ticket, sourceRun: runId })) });
  ncLaunchResolved();
  dismiss = showRepeatPrompt({ box: promptEl.closest('.newconv-prompt'), runId,
    description, details, close: ncCloseRepeat, confirm });
  ncRepeat = dismiss;
}

async function ncFinishLaunch(attempt, request, { background, landing, current, feedback = null }) {
  const { followUp, meetingPrep: meeting, transport, evals } = request;
  if (followUp?.stepId && attempt.runId) noteFollowUpStarted(followUp.runId, followUp.stepId, attempt.runId);
  if (feedback && attempt.runId) window.dispatchEvent(new CustomEvent('orc:feedback-run', { detail: { id: feedback, runId: attempt.runId } }));
  const data = attempt.response;
  meetingLaunch(meeting, data?.runId ? { runId: data.runId } : { error: attempt.error || 'Orc did not start the run.' });
  if (!data) return;
  if (attempt.starting) ncLaunchSending(data.session, data.transport || transport);
  if (!background && data.run) await landing;
  if (current && ncDraftEmpty()) {
    ncSelection.accepted();
    if (ncExplicitDestination) ncRestoreDefault();
    if (data.routedTo && data.runId) {
      const targetHash = `@${encodeURIComponent(data.routedTo)}:${encodeURIComponent(data.runId)}`;
      const computerName = data.computerName || 'default computer';
      toast(`${data.queued ? 'Queued' : 'Started'} on ${computerName}`, {
        actions: [{ label: 'Open run', onClick: () => { location.hash = targetHash; } }],
      });

      return;
    }
    if (!background && data.run && homeShowing()) {
      if (evals) location.hash = encodeURIComponent(data.runId) + '/' + EVALS_REPORT;
      else openStartedChat(data.runId);
    }
  }
}
function ncClearSubmittedDraft(promptEl) {
  promptEl.value = '';
  if (promptEl.dataset) delete promptEl.dataset.launchKey;
  clearPromptTickets();
  window.orcClearAttachments?.(promptEl);
  ncSyncComposer?.();
}
function ncCloseRepeat(focus = false) {
  ncRepeat?.();
  ncRepeat = null;
  if (focus) ncFocusPromptNow();
}
// Nothing left in the composer that a launch would send.
function ncDraftEmpty(material = ncDraftMaterial()) {
  return !material.text && !material.attachments.length && !material.tickets.length && !material.meeting && !material.planContext;
}

// Calendar follows the prep run the composer starts for one of its meetings:
// sending (no runId or error), started (runId) or refused (error).
function meetingLaunch(meeting, detail) {
  if (meeting) window.dispatchEvent(new CustomEvent('orc:meeting-prep', { detail: { key: meeting.key, ...detail } }));
}

// Calendar's Generate flashcard: New conversation with the meeting as a badge,
// so the note, model and effort are the user's to pick before Start.
window.orcComposeMeeting = meeting => {
  if (!meeting?.key || !meeting.title) return;
  ncPendingMeeting = meeting;
  if (location.hash === '#new') route();
  else location.hash = 'new';
};

function openStartedChat(runId) {
  location.hash = `${encodeURIComponent(runId)}/${CHAT_KEY}`;
  // Route now so the Chat is mounted before its composer takes focus; the
  // later hashchange finds it already there.
  route();
  focusChatComposer();
}


// Cached across polls so the diff loop can gate playSound() without waiting
// on Settings to be open — set from the boot-time /api/config fetch (see
// palette.js) and refreshed on every successful save below.
let soundsEnabled = true;
export const setSoundsEnabled = value => { soundsEnabled = value; };
// The Sound effects switch itself, whatever a meeting is keeping quiet.
export const soundsSwitchOn = () => soundsEnabled;
// What a saved config changes on an open page: a Settings save here, or a
// setting a chat changed (chat-settings.js).
export function applyUiConfig(cfg) {
  const ui = cfg?.ui || {};
  soundsEnabled = ui.sounds !== false;
  setEventSounds(ui.eventSounds);
  globalThis.ORC_OFFER_FAST_MODE = ui.offerFastMode !== false;
  globalThis.ORC_SHOW_USAGE = ui.showUsage !== false;
  globalThis.ORC_SHOW_FIVE_HOUR_LIMITS = ui.showFiveHourLimits !== false;
  globalThis.ORC_OFFER_PERMISSIONS = offersPermissionSwitch(ui);
  globalThis.ORC_PERMISSION_DEFAULT = permissionPreference(ui.permissionDefault);
  globalThis.ORC_STARTED_RUN_BACKGROUND = ui.startedRun === 'background';
  setCostCurrency(ui.costCurrency);
  globalThis.ORC_PR_PUSH_ACTION = prPushActionOf(cfg);
  const proactiveModel = ui.proactivePlanningModel && typeof ui.proactivePlanningModel === 'object' ? ui.proactivePlanningModel : {};
  globalThis.ORC_PROACTIVE_PLANNING = proactivePlanning({ ...proactiveModel, on: ui.proactivePlanning === true });
  globalThis.ORC_REVIEW_PROMPTS = ui.eventAlerts?.reviewPrompts !== false;
  setQueueBuildsOnly(queueBuildsOnlyOf(ui));
  setQueueRunsAtOnce(queueRunsAtOnceOf(ui));
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('orc-config-changed', { detail: { config: cfg } }));
  }
}
const isHiddenBrowserTab = () => !(typeof isOrcApp === 'function' && isOrcApp())
  && typeof document !== 'undefined' && Boolean(document.hidden);
let windowClosed = false;
let silentCatchUp = false;
export function markSilentSoundCatchUp() { silentCatchUp = true; }
export function silenceSoundsUntilVisible() { windowClosed = true; silentCatchUp = true; }
export function noteWindowVisible() { windowClosed = false; }
// What every sound asks before it plays, Settings' Play buttons aside: a
// meeting on your calendar silences Orc as ui.sounds off does (quiet.js),
// and windows viewing another computer, closed windows, or hidden browser
// tabs stay quiet.
export const soundsAreEnabled = () => soundsEnabled && !quietNow()
  && !(typeof isOtherComputerWindow === 'function' && isOtherComputerWindow())
  && !windowClosed && !isHiddenBrowserTab();
// Fires the sound chosen for one run's sound-state edge, gated
// by soundsAreEnabled(). The poll feeds it remembered states (below); the
// meta-shaped wrapper after it keeps the transition-to-sound mapping
// unit-testable without invoking refresh() itself.
function maybePlaySoundForStates(prevState, nextState, { silent = false } = {}) {
  const kind = soundKindForStates(prevState, nextState);
  if (kind && !silent && soundsAreEnabled()) playSound(kind);
  return kind;
}
function maybePlayTransitionSound(prevMeta, nextMeta) {
  if (!prevMeta || !nextMeta) return;
  maybePlaySoundForStates(soundStateOf(prevMeta), soundStateOf(nextMeta));
}

// Merging Orc restarts the daemon and reloads its webview; sessionStorage
// preserves the sound edge across that reload without replaying old tabs.
const SOUND_BASELINE_KEY = 'orcSoundStates';
const SOUND_BASELINE_MAX_AGE_MS = 15 * 60 * 1000;
let soundStates = null; // Map runId -> soundStateOf(meta)
let soundSettleTimer = null;
function loadSoundBaseline() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SOUND_BASELINE_KEY) || 'null');
    if (raw && raw.states && Date.now() - raw.at < SOUND_BASELINE_MAX_AGE_MS)
      return new Map(Object.entries(raw.states));
  } catch (e) {}
  return new Map();
}
function saveSoundBaseline() {
  try {
    sessionStorage.setItem(SOUND_BASELINE_KEY,
      JSON.stringify({ at: Date.now(), states: Object.fromEntries(soundStates) }));
  } catch (e) {}
}
let soundPaintPending = false;
let soundPaintSilent = false;
function scheduleTransitionSounds({ silent = false } = {}) {
  if (silent) soundPaintSilent = true;
  if (soundPaintPending) return;
  soundPaintPending = true;
  let finished = false;
  let frame;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    soundPaintPending = false;
    const quiet = soundPaintSilent;
    soundPaintSilent = false;
    playTransitionSounds({ silent: quiet });
  };
  // Background webviews can pause animation frames, so audio cannot depend on paint.
  const timer = setTimeout(finish, 250);
  frame = requestAnimationFrame(() => { frame = requestAnimationFrame(finish); });
}
function refreshSettledSounds() {
  renderList();
  scheduleTransitionSounds();
}
export function playTransitionSounds({ silent = false } = {}) {
  if (!soundStates) soundStates = loadSoundBaseline();
  const next = new Map();
  const now = Date.now();
  let wake = Infinity;
  runs.forEach(r => {
    const meta = r.meta || {};
    const prev = soundStates.get(r.id);
    const state = carrySoundState(prev, soundStateOf({ meta, files: r.files }));
    // The run list's edge cue follows the event, sound or none.
    noteSidebarEvent(r.id, maybePlaySoundForStates(prev, state, { silent }));
    next.set(r.id, state);
    const until = mergeWrappingUpUntil(meta);
    if (until !== null && until > now && until < wake) wake = until;
  });
  soundStates = next;
  pruneSidebarEvents(id => next.get(id));
  saveSoundBaseline();
  clearTimeout(soundSettleTimer);
  soundSettleTimer = wake === Infinity ? null
    : setTimeout(refreshSettledSounds, wake - now + 50);
}

let prevHash = null;   // hash of the previous route — #gallery closes back to it
let prevHashWasPluginView = false;
let openingInitialView = false;
// A plugin can finish starting after the first route, which then read a link
// to the plugin's view as a run id.
let routeWaitsForPlugins = false;
let routeLoading = false;
let routeLoadGen = 0;
function trackRouteLoad(result) {
  const gen = ++routeLoadGen;
  if (!result || typeof result.then !== 'function') {
    routeLoading = false;
    return result;
  }
  routeLoading = true;
  return result.finally(() => {
    if (gen === routeLoadGen) routeLoading = false;
  });
}
if (typeof window !== 'undefined') window.addEventListener('orc-plugins-changed', () => {
  if (prevHash === null || prevHashWasPluginView || prevHash !== location.hash.slice(1)) return;
  // A run id route() set aside until plugins settled opens (or loads) now.
  if (pluginViewFamily(prevHash) || (routeWaitsForPlugins && appPluginsSettled())) route();
});
export let settingsCameFrom = null;   // hash the settings family was entered from — null/'' when deep-loaded
// #settings, #settings/<tab> and #settings/project/<key> all show the Settings view.
function isSettingsHash(h) { return h === 'settings' || (h || '').startsWith('settings/'); }
// Gear toggle: closing goes back to wherever settings was opened from — a
// deep-loaded settings view has nothing behind it, so it falls through to the
// run list, same as closing the gallery.
export function closeSettingsToOrigin() {
  if (settingsCameFrom) location.hash = settingsCameFrom;
  else if (runs.length) location.hash = encodeURIComponent(runs[0].id);
  else { location.hash = ''; $('empty').hidden = false; }
  focusControl($('settings-btn'));   // back to the trigger — a view that focuses its own heading still wins
}

function inSettingsFamily(h) { return isSettingsHash(h) || h === 'changelog'; }
function hashRunId(hash) { return decodeURIComponent((hash || '').split('/')[0] || ''); }
function staysOnRun(fromHash, toHash) {
  const fromRunId = hashRunId(fromHash);
  return fromRunId !== '' && fromRunId === hashRunId(toHash);
}

// Returns a promise when the destination still has its first content to
// fetch, which today is Settings; every other view returns nothing.
export function route(event) {
  if (event && typeof document !== 'undefined' && document.documentElement?.hasAttribute?.('data-qa-open')) {
    hideEmbeddedQa({ restoreFocus: false, restoreHash: false, refreshRun: false });
  }
  routeWaitsForPlugins = false;
  routeLoadGen++;
  routeLoading = false;
  let hash = location.hash.slice(1);
  // The first runs response can arrive after someone starts using the sidebar.
  const focusDestination = !openingInitialView || document.activeElement === document.body;
  openingInitialView = false;
  // Read before anything below covers or uncovers the run pane.
  const leftFactory = factoryShowing();
  // Skills was a screen of its own before it was a Settings tab; old links,
  // bookmarks and the plugin page it had under Plugins land on the tab.
  const skillsHash = hash === 'skills' || hash.startsWith('skills/') ? `settings/${hash}`
    : hash === 'settings/plugin/skills-manager' ? 'settings/skills' : null;
  if (skillsHash) {
    history.replaceState(history.state, '', `#${skillsHash}`);
    hash = skillsHash;
  }
  // Orchestrate was a plugin, with its board at Settings → Plugins →
  // Orchestrate; saved links to that page land on its own tab.
  if (hash === 'settings/plugin/orchestrate') {
    history.replaceState(history.state, '', '#settings/orchestrate');
    hash = 'settings/orchestrate';
  }
  // Files browser was a plugin; saved links to its settings land on File actions under General.
  if (hash === 'settings/plugin/files-browser') {
    history.replaceState(history.state, '', '#settings/general/file-actions');
    hash = 'settings/general/file-actions';
  }
  const skillsGuard = interceptSkillsRoute(hash);
  if (skillsGuard?.stop) return;
  // Plugin routes may redirect or open an overlay over the current screen.
  const intercepted = beforePluginRoute(hash, event, prevHash);
  if (intercepted?.stop) return;
  if (intercepted && 'hash' in intercepted) hash = intercepted.hash;
  // Tickets live on project home as notes. `#tickets/<id>` links from runs,
  // the palette and old bookmarks land on that note.
  if (hash === 'tickets' || hash.startsWith('tickets/')) {
    const ticketId = decodeURIComponent(hash.slice(8));
    history.replaceState(history.state, '', '#new');
    hash = 'new';
    if (ticketId) revealPluginNote(ticketId);
  }
  // A saved map selection opens that run. The workspace bookmark opens Home.
  if (hash === 'factory-atlas' || hash.startsWith('factory-atlas/')) {
    hash = hash.split('/')[1] || 'new';
    history.replaceState(history.state, '', '#' + hash);
  }
  // Saved `#timings` links and bookmarks land on Activity.
  if (hash === 'timings') {
    history.replaceState(history.state, '', '#stats');
    hash = 'stats';
  }
  // Saved `#instructions` links and bookmarks land on Settings → Instructions.
  if (hash === 'instructions' || hash.startsWith('instructions/')) {
    const next = 'settings/instructions' + hash.slice('instructions'.length);
    history.replaceState(history.state, '', `#${next}`);
    hash = next;
  }
  if (hash === 'gallery' && window.ORC_SHOW_ANIMATIONS_GALLERY !== true) {
    history.replaceState(history.state, '', '#new');
    hash = 'new';
  }
  const [hashBase, hashQuery = ''] = hash.split('?');
  let ncHandoff = null;
  if (hashQuery && (hashBase === 'new' || hashBase.startsWith('new/'))) {
    const handoffId = new URLSearchParams(hashQuery).get('handoff');
    if (handoffId) ncHandoff = consumeNewConvHandoff(handoffId);
    history.replaceState(history.state, '', `#${hashBase}`);
    hash = hashBase;
  }
  if (isQaPageHash(hash) && !qaBrowserEnabled()) {
    history.replaceState(history.state, '', '#new');
    hash = 'new';
  }
  const onQa = isQaPageHash(hash);
  if (!onQa) hideQa();
  const newShortcut = $('new-shortcut');
  if (newShortcut) newShortcut.hidden = hash === 'new' || hash.startsWith('new/');
  // Servers, and Servers › Logs at `servers/logs[/<source>]`.
  const onServers = hash === 'servers' || hash.startsWith('servers/');
  if (!onServers) hideServers();
  if (hash !== 'settings/skills' && !hash.startsWith('settings/skills/')) hideSkills();
  hidePluginViews(hash);
  if (hash !== 'stats') hideStats();
  // Every other view, not only the run fallthrough, ends a gallery theme preview.
  if (hash !== 'gallery') hideGallery();
  if (hash !== 'welcome') hideWelcome();
  if (hash !== 'new-theme') hideThemeCreator();
  const cameFrom = prevHash;
  prevHash = hash;
  prevHashWasPluginView = !!pluginViewFamily(hash);
  releaseOpenRunRow(hashRunId(hash));
  // Settings opens the theme creator and is where closing it returns, so the
  // creator is never the screen that closing Settings goes back to.
  if (inSettingsFamily(hash) && !inSettingsFamily(cameFrom) && cameFrom !== 'new-theme') {
    settingsCameFrom = event?.oldURL && event.newURL === location.href
      ? new URL(event.oldURL).hash.slice(1) : cameFrom;
  }
  if (isSettingsHash(hash)) {
    if (settingsViewActive && settingsRenderedHash !== hash && settingsDirty) flushSettingsSave();
    hideChangelog();
    return trackRouteLoad(showSettings());
  }
  if (settingsViewActive && settingsDirty) flushSettingsSave();
  hideSettings();
  if (hash === 'changelog') {
    trackRouteLoad(showChangelog());
    return;
  }
  hideChangelog();
  if (onServers) {
    return trackRouteLoad(showServers(hash));
  }
  if (showPluginView(hash)) return;
  if (hash === 'stats') {
    trackRouteLoad(showStats(focusDestination));
    return;
  }
  if (hash === 'welcome') {
    hideNewConversation();
    showWelcome();
    return;
  }
  if (hash === 'new-theme') {
    hideNewConversation();
    coverRunWithHome();
    trackRouteLoad(showThemeCreator(cameFrom));
    return;
  }
  if (onQa) {
    trackRouteLoad(showQa(decodeURIComponent(hash.slice(3)) || null, focusDestination));
    return;
  }
  // `new` alone, or `new/<run-id>` to preselect that run's project + agent.
  if (hash === 'new' || hash.startsWith('new/')) {
    if (ncHandoff) {
      orcCloseOverlays();
      if (ncHandoff.prompt !== null) prefillNewConversation(ncHandoff.prompt, null, null, ncHandoff.project);
      else if (ncHandoff.project) ncPrefillProject = ncHandoff.project;
    }
    showNewConversation(decodeURIComponent(hash.slice(4)) || null, focusDestination);
    return;
  }
  hideNewConversation();
  if (hash === 'gallery') {
    trackRouteLoad(showGallery(cameFrom));
    return;
  }
  const [id, ...rest] = hash.split('/');
  if (id) {
    const runId = decodeURIComponent(id);
    const lookupRun = id => typeof runById === 'function' ? runById(id) : runs.find(r => r.id === id);
    const destination = lookupRun(runId);
    // Plugin hashes like #bots/... look like missing runs until startAppPlugins finishes;
    // the orc-plugins-changed listener above re-routes once the plugin registers its view.
    if (typeof appPluginsSettled === 'function' && !appPluginsSettled()
      && !destination) {
      routeWaitsForPlugins = true;
      return;
    }
    const tab = rest.join('/') || null;
    const sameRun = staysOnRun(cameFrom, hash);
    if (!sameRun && typeof clearFailedRead === 'function') clearFailedRead(runId);
    const destinationUnread = Boolean(destination?.meta?.unread);
    if (destinationUnread && typeof markRunRead === 'function') markRunRead(destination, { redraw: false });
    let sidebarActivated = false;
    if (!sameRun) {
      const previousRunId = hashRunId(cameFrom);
      const previous = previousRunId !== runId && lookupRun(previousRunId);
      // Opening an unread run clears it immediately so the sidebar redraws the row without Unread.
      const redrawUnread = previous?.meta?.unread || destinationUnread;
      sidebarActivated = previous && !redrawUnread && activateSidebarRun(runId);
      if (!sidebarActivated) renderList({ trustRunRefs: Boolean(redrawUnread) });
    } else if (destinationUnread) {
      renderList({ trustRunRefs: true });
    }
    openRun(runId, tab, {
      focusTitle: cameFrom === 'changelog' || focusRunDestination,
      fromFactory: !!leftFactory && leftFactory !== runId,
      sidebarActivated,
    });
    setFocusRunDestination(false);
  }
}

const VIEW_FAMILIES = { stats: 'activity', timings: 'activity', tickets: 'new', changelog: 'changelog', servers: 'servers',
  welcome: 'welcome', new: 'new', 'new-theme': 'new-theme', qa: 'qa', gallery: 'gallery', instructions: 'settings' };
function viewFamily(hash) {
  if (isSettingsHash(hash)) return 'settings';
  if (pluginViewFamily(hash)) return pluginViewFamily(hash);
  const [head] = (hash || '').split('/');
  return VIEW_FAMILIES[head] || (head ? 'run' : 'empty');
}
if (typeof onFactoryVisualsChange === 'function') onFactoryVisualsChange(() => {
  if (!factoryVisualsEnabled()) unmountFactory();
  if (!settingsViewActive && viewFamily(location.hash.slice(1)) === 'run') route();
});
// Families that share the sidebar and main pane. Moves among them are
// ordinary navigation; every other family replaces the whole screen.
const WORKSPACE_FAMILIES = new Set(['run', 'empty', 'new', 'qa', 'bots']);
function staysOnScreen(fromFamily, toFamily) {
  return fromFamily === toFamily || (WORKSPACE_FAMILIES.has(fromFamily) && WORKSPACE_FAMILIES.has(toFamily));
}

let lastPointerDown = null;
if (typeof addEventListener === 'function') addEventListener('pointerdown', ({ clientX, clientY, timeStamp }) => {
  lastPointerDown = { clientX, clientY, timeStamp };
}, { capture: true, passive: true });
let viewTransitionRouted = true;
// Both screens of a change share the docked sidebar, so it sits the blur out
// in a layer of its own. That layer paints over the page's, so the sidebar
// blurs with the page after all when it is the phone's drawer, which slides
// away as the screen changes, or when something such as a dialog's dim
// covers it.
function sidebarSittingOut() {
  const sidebar = $('run-sidebar');
  if (!sceneLeft()) return null;
  const box = sidebar.getBoundingClientRect();
  return sidebar.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)) ? sidebar : null;
}
// Cap the wait for a cold destination so a slow request cannot hold the
// previous screen indefinitely.
const VIEW_LOAD_HOLD_MS = 250;

// Only hashchange gets the transition: direct route() callers need the new
// view mounted when route() returns, and the screen change runs its update a
// frame later.
export function routeWithViewTransition(event) {
  if (!viewTransitionRouted) return;   // the pending update routes whatever hash is current by then
  const to = viewFamily(location.hash.slice(1));
  // A chat address opens the mini assistant over the screen it came from,
  // which needs the event's oldURL and never leaves that screen.
  if (isPluginOverlayRoute(location.hash.slice(1)) || prevHash === null || staysOnScreen(viewFamily(prevHash), to)
    || !canChangeScreen()) {
    route(event);
    return;
  }
  // Event timestamps, not performance.now(): Playwright's clock fakes the latter.
  const pointer = lastPointerDown && event.timeStamp - lastPointerDown.timeStamp < 1000 ? lastPointerDown : null;
  const gearBox = (to === 'settings' || viewFamily(prevHash) === 'settings') && $('settings-btn').getBoundingClientRect();
  const gear = gearBox?.width ? gearBox : null;
  const x = pointer ? pointer.clientX : gear ? gear.left + gear.width / 2 : innerWidth / 2;
  const y = pointer ? pointer.clientY : gear ? gear.top + gear.height / 2 : innerHeight / 2;
  const stillSidebar = sidebarSittingOut();
  stillSidebar?.style.setProperty('view-transition-name', 'orc-sidebar');
  viewTransitionRouted = false;
  changeScreen(to, () => {
    viewTransitionRouted = true;
    const loading = route(event);
    window.orcTrackView?.();
    return loading && Promise.race([loading, new Promise(resolve => setTimeout(resolve, VIEW_LOAD_HOLD_MS))]);
  }, { x, y }).then(() => stillSidebar?.style.removeProperty('view-transition-name'));
}

export let lastRunsStr = null;
export const initialViewReady = () => lastRunsStr !== null && prevHash !== null && !routeWaitsForPlugins && !routeLoading;
const hasRunSnapshot = () => lastRunsStr !== null;
// Validator for the conditional poll in refresh(). Anything that replaces the
// runs snapshot out of band drops it, so the next poll refetches in full
// instead of being answered 304 against bytes this module no longer holds —
// otherwise the "mark dirty and repaint next poll" paths below never repaint.
let lastRunsEtag = null;
// The settled part of the list: thousands of finished rows that rarely
// change, fetched only when the live part's X-Orc-Settled-Etag moves.
let lastSettledEtag = null;
let lastSettledRows = [];
let lastLiveEtag = null;
let lastLiveRows = [];
const invalidateLiveRuns = () => {
  lastRunsStr = '';
  lastRunsEtag = null;
};

// Structural equality check so polls keep the previous run object reference
// for unchanged runs, letting renderList skip rebuilding their DOM or HTML.
function sameJsonValue(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameJsonValue(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (!Object.prototype.hasOwnProperty.call(b, k) || !sameJsonValue(a[k], b[k])) return false;
  }
  return true;
}

function sameRunSnapshot(a, b) {
  if (a === b) return true;
  return Boolean(a && b)
    && a.id === b.id
    && a.mtime === b.mtime
    && Boolean(a.pending) === Boolean(b.pending)
    && sameJsonValue(a.meta, b.meta)
    && sameJsonValue(a.files, b.files);
}

function reuseUnchangedRuns(nextRuns, prevById) {
  if (!prevById.size) return nextRuns;
  return nextRuns.map(run => {
    const prev = prevById.get(run.id);
    return prev && sameRunSnapshot(prev, run) ? prev : run;
  });
}

// Live rows win a collision: a run that just left the settled part is newer
// there. Server order is newest activity first.
function mergeRunParts(live, settled) {
  if (!settled.length) return live;
  const liveIds = new Set(live.map(run => run.id));
  return live.concat(settled.filter(run => !liveIds.has(run.id)))
    .sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
}

function applyRunsDelta(baseRows, delta) {
  const byId = new Map(baseRows.map(run => [run.id, run]));
  for (const id of delta.removed) byId.delete(id);
  for (const run of delta.upserted) byId.set(run.id, run);
  return [...byId.values()].sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
}

function parseRunsPartBody(body, response, baseEtag, baseRows) {
  if (response.headers.get('X-Orc-Runs-Delta') === '1') {
    const parsed = JSON.parse(body);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)
      || !baseEtag || parsed.base !== baseEtag
      || !Array.isArray(parsed.upserted) || !Array.isArray(parsed.removed)) {
      return null;
    }
    return applyRunsDelta(baseRows, parsed);
  }
  return JSON.parse(body);
}

// Playwright route globs such as **/api/runs never match a query string, so
// the part travels in a header.
let staleRunsPending = false;
let staleRunsTimer = 0;

function fetchRunsPart(part, etag, deltaBase = null, { swr = false, refresh = false } = {}) {
  const linkView = Boolean(globalThis.ORC_LINK_VIEW);
  if (part === 'live' && swr && !refresh) {
    const early = globalThis.orcTakeLaptopRead?.('/api/runs');
    if (early) return early.then(response => response || fetchRunsPart(part, etag, deltaBase, { swr, refresh }));
  }
  return fetch('/api/runs', {
    cache: 'no-store',
    headers: {
      'X-Orc-Runs-Part': part,
      ...(etag ? { 'If-None-Match': etag } : {}),
      ...(deltaBase ? { 'X-Orc-Runs-Delta-Base': deltaBase } : {}),
      ...(linkView && swr && !refresh ? { 'X-Orc-Link-SWR': '1' } : {}),
      ...(linkView && refresh ? { 'X-Orc-Link-Refresh': '1' } : {}),
    },
  });
}

// One live poll, plus the settled part when it changed. The two are fetched
// separately, so a run moving between them could be missing from both; the
// live part is fetched up to three times until its settled tag matches the
// settled rows held. A pair still mismatched after that, or once the settled
// part has nothing newer (an asleep linked laptop's saved pair), is returned
// as is.
//
// renderKey is what refresh() compares to decide whether to repaint. It
// carries the settled tag as well as the live tag: a change only among
// settled runs leaves the live rows identical, and must still repaint.
async function fetchRunParts({ force = false, deferSettled = null, refreshFresh = false } = {}) {
  let settledEtag = lastSettledEtag, settledRows = lastSettledRows;
  const liveEtag = lastLiveEtag, liveRows = lastLiveRows;
  const swr = !force && !refreshFresh && lastRunsStr === null;
  for (let attempt = 0; ; attempt++) {
    const liveIfNoneMatch = !force && attempt === 0 ? lastRunsEtag : null;
    const liveDeltaBase = attempt === 0 ? liveEtag : null;
    const response = await fetchRunsPart('live', liveIfNoneMatch, liveDeltaBase, { swr, refresh: refreshFresh });
    if (response.status === 304) return { response };
    // An asleep linked laptop answers 503 with an error object; refresh()
    // counts a throw as a missed poll and keeps the list it shows.
    if (!response.ok) throw new Error(`run list: ${response.status}`);
    let finalResponse = response;
    let body = await finalResponse.text();
    let live = parseRunsPartBody(body, finalResponse, liveDeltaBase, liveRows);
    if (live === null) {
      finalResponse = await fetchRunsPart('live', null, null, { refresh: refreshFresh });
      if (!finalResponse.ok) throw new Error(`run list: ${finalResponse.status}`);
      body = await finalResponse.text();
      live = JSON.parse(body);
    }
    const stale = finalResponse.headers?.get?.('X-Orc-Link-Stale') === '1'
      || (swr && Boolean(finalResponse.headers?.get?.('X-Orc-Link-Cache')));
    const wanted = finalResponse.headers.get('X-Orc-Settled-Etag');
    // No settled tag means the reply is the whole list: an older server, or a
    // test double that mocks /api/runs.
    if (!wanted) {
      return { response: finalResponse, body, live, liveEtag: null, renderKey: `null\n${body}`,
        settledEtag: null, settledRows: [], consistent: true, stale };
    }
    const nextLiveEtag = finalResponse.headers.get('ETag');
    if (nextLiveEtag && typeof deferSettled === 'function' && deferSettled(live)) {
      const renderKey = `deferred:${wanted}\n${nextLiveEtag}`;
      return { response: finalResponse, body, live, liveEtag: nextLiveEtag, renderKey,
        settledEtag, settledRows, consistent: false, deferredSettledEtag: wanted, stale };
    }
    let nothingNewer = false;
    if (wanted !== settledEtag) {
      const settledBase = settledEtag;
      const settled = await fetchRunsPart('settled', settledEtag, settledBase);
      if (settled.status !== 304 && !settled.ok) throw new Error(`settled runs: ${settled.status}`);
      nothingNewer = settled.status === 304 || settled.headers.get('ETag') === settledEtag;
      if (!nothingNewer) {
        const settledBody = await settled.text();
        const parsedSettled = parseRunsPartBody(settledBody, settled, settledBase, settledRows);
        if (parsedSettled !== null) {
          settledRows = parsedSettled;
          settledEtag = settled.headers.get('ETag');
        } else {
          const fullSettled = await fetchRunsPart('settled', null, null);
          if (!fullSettled.ok) throw new Error(`settled runs: ${fullSettled.status}`);
          settledRows = JSON.parse(await fullSettled.text());
          settledEtag = fullSettled.headers.get('ETag');
        }
      }
    }
    if (wanted === settledEtag || nothingNewer || attempt === 2) {
      const nextLiveEtag = finalResponse.headers.get('ETag');
      const renderKey = nextLiveEtag ? `${settledEtag}\n${nextLiveEtag}` : `${settledEtag}\n${body}`;
      return { response: finalResponse, body, live, liveEtag: nextLiveEtag, renderKey,
        settledEtag, settledRows, consistent: wanted === settledEtag, stale };
    }
  }
}
let refreshing = false;
let deferredSettledPromise = null;
const NON_RUN_ROOTS = new Set([
  'new', 'new-theme', 'qa', 'settings', 'changelog', 'servers', 'welcome', 'gallery', 'tickets', 'timings', 'instructions',
]);

function initialViewNeedsSettled(liveRows) {
  const head = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  if (head === 'stats') return true;
  if (!head) return liveRows.length === 0;
  if (NON_RUN_ROOTS.has(head) || pluginViewFamily(head)) return false;
  return !liveRows.some(r => r.id === head);
}

function hydrateDeferredSettled(wanted, pendingConsistent, queueRevision) {
  if (deferredSettledPromise) return deferredSettledPromise;
  deferredSettledPromise = (async () => {
    try {
      const settled = await fetchRunsPart('settled', lastSettledEtag, lastSettledEtag);
      if (settled.status !== 304 && !settled.ok) return;
      if (queueRevision !== mergeQueueRevision) return;
      const settledRows = settled.status === 304
        ? lastSettledRows
        : (parseRunsPartBody(await settled.text(), settled, lastSettledEtag, lastSettledRows)
          || await fetchRunsPart('settled', null, null).then(r => (r.ok ? r.json() : null)));
      if (!Array.isArray(settledRows)) return;
      const settledEtag = settled.status === 304 ? lastSettledEtag : (settled.headers.get('ETag') || null);
      lastSettledEtag = settledEtag;
      lastSettledRows = settledRows;
      if (pendingConsistent && lastLiveEtag === pendingConsistent.liveEtag && settledEtag === wanted) {
        lastRunsEtag = pendingConsistent.responseEtag;
        lastRunsStr = `${settledEtag}\n${lastLiveEtag}`;
      }
      const prevRuns = runs;
      const prevById = prevRuns.length ? new Map(prevRuns.map(p => [p.id, p])) : null;
      const merged = holdLocalChanges(launchAttempts.reconcile(mergeRunParts(lastLiveRows, settledRows)));
      setRuns(prevById ? reuseUnchangedRuns(merged, prevById) : merged);
      renderList({ trustRunRefs: true });
      const head = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
      if (head && !NON_RUN_ROOTS.has(head) && head !== 'stats' && !pluginViewFamily(head)
        && !prevById?.has(head) && runById(head)) {
        route();
      }
      if (location.hash === '#stats' && !$('stats-view').hidden) {
        activityPageMod?.refreshActivityPage();
      }
    } catch {
      // Next poll will reconcile if background settled fetch failed.
    } finally {
      deferredSettledPromise = null;
    }
  })();
  return deferredSettledPromise;
}
// A list requested before Ship confirmed a queue change can arrive after it.
let mergeQueueRevision = 0;
export function applyMergeQueueChanges(changes) {
  if (!changes.size) return refresh({ force: true });
  mergeQueueRevision++;
  setRuns(runs.map(run => {
    const queue = changes.get(run.id);
    if (!queue) return run;
    const meta = { ...run.meta, mergeQueued: queue.queued };
    delete meta.mergeQueueConflict;
    delete meta.mergeCheckoutWait;
    delete meta.mergeQueuePosition;
    if (queue.queued && queue.conflictsWithMain) meta.mergeQueueConflict = { files: queue.conflictFiles };
    if (queue.state === 'waiting-checkout') meta.mergeCheckoutWait = queue.detail;
    if (queue.queued && Number.isInteger(queue.position) && queue.position >= 1) meta.mergeQueuePosition = queue.position;
    return { ...run, meta };
  }));
  renderList();
  invalidateLiveRuns();
  return refresh({ force: true });
}
window.orcMergeQueueChanged = (id, queue) => {
  if (typeof queue?.queued === 'boolean') applyMergeQueueChanges(new Map([[id, queue]]));
};
let missedPolls = 0;
// Two missed run-list polls mean this Mac cannot be reached. Besides the
// banner, the root carries data-viewer-disconnected and an
// orc-viewer-connection event fires, so a plugin can follow the same state
// (the sticky notes board offers the offline ticket page only then).
function showViewerDisconnected(disconnected) {
  $('conn').hidden = !disconnected;
  const root = document.documentElement;
  if (disconnected === ('viewerDisconnected' in root.dataset)) return;
  if (disconnected) root.dataset.viewerDisconnected = '';
  else delete root.dataset.viewerDisconnected;
  document.dispatchEvent(new CustomEvent('orc-viewer-connection', { detail: { disconnected } }));
}
let refreshWaiters = [];
let runsPushedByServer = false;
let lastRunsPollAt = 0;
export const runsPushedLive = () => runsPushedByServer;
export const runPollFallbackDue = (ms) => Date.now() - lastRunsPollAt >= ms;
$('ui-stale-reload').addEventListener('click', () => location.reload());

// Orc.app's page reads as hidden whenever its window is minimised, on another
// Space or covered. This poll is what notices a run became ready and plays its
// sound, so a hidden page keeps polling at this slower pace instead of stopping.
const HIDDEN_POLL_MS = 15000;
let lastHiddenPollAt = -Infinity;
function hiddenPollDue() {
  const now = Date.now();
  if (now - lastHiddenPollAt < HIDDEN_POLL_MS) return false;
  lastHiddenPollAt = now;
  return true;
}

export async function refresh({ force = false, openingHash, reapply = false, background = false } = {}) {
  if (refreshing) {
    if (!force) return;
    await new Promise(resolve => refreshWaiters.push(resolve));
    return refresh({ force: true, openingHash, reapply });
  }
  if (document.hidden && !force
    && (!background || isOtherComputerWindow() || windowClosed || !hiddenPollDue())) return;
  refreshing = true;
  const queueRevision = mergeQueueRevision;
  let appliedSnapshot = false;
  let pollSucceeded = false;
  const catchUp = silentCatchUp && !document.hidden && !windowClosed;
  try {
    if (deferredSettledPromise) await deferredSettledPromise;
    const isFirstLoad = lastRunsStr === null;
    let response, parts;
    try {
      // Conditional: most polls find nothing new, and the payload is several
      // megabytes. A 304 skips the transfer, the parse and everything below
      // it — without this the poll blocks the main thread for a few hundred
      // milliseconds every tick, which is what made navigation feel sticky.
      parts = await fetchRunParts({
        force,
        refreshFresh: staleRunsPending,
        deferSettled: isFirstLoad ? (liveRows => !initialViewNeedsSettled(liveRows)) : null,
      });
      staleRunsPending = false;
      response = parts.response;
      if (parts.stale && !staleRunsTimer) {
        staleRunsPending = true;
        staleRunsTimer = setTimeout(() => {
          staleRunsTimer = 0;
          refresh({ force: true });
        }, 0);
      }
    } catch (e) {
      // serve.py gone or unreachable — say so instead of pulsing stale state
      missedPolls++;
      if (missedPolls === 2) { showViewerDisconnected(true); announce('Viewer disconnected — retrying'); }
      return;
    }
    const reconnected = missedPolls > 0;
    if (reconnected && typeof CustomEvent === 'function' && typeof document.dispatchEvent === 'function') {
      document.dispatchEvent(new CustomEvent('orc-viewer-reconnected'));
    }
    if (missedPolls >= 2) announce('Viewer reconnected');
    missedPolls = 0;
    pollSucceeded = true;
    showViewerDisconnected(false);
    if (reconnected && newConvInited) {
      if (ncProjectsLoadFailed || !ncAvailabilityKnown) loadNewConvProjects();
      if (homeShowing()) showPluginNotes();
    }
    if (isOtherComputerWindow()) updateViewedInbox(response.headers);
    observeServerBuild(response.headers, { isApp: isOrcApp() });
    setPowerMode(response.headers.get('X-Orc-Power-Mode'));
    setQueueBuildsOnly(response.headers.get('X-Orc-Queue-Builds-Only') !== 'false');
    const rawQueueRunsAtOnce = response.headers.get('X-Orc-Queue-Runs-At-Once');
    if (rawQueueRunsAtOnce !== null) setQueueRunsAtOnce(Number(rawQueueRunsAtOnce));
    const priorityChanged = syncPriorityRuns(response.headers.get('X-Orc-Priority-Runs'));
    lastRunsPollAt = Date.now();
    runsPushedByServer = response.headers.get('X-Orc-Live-Events') === '1';
    const sidebarSettledEtag = response.headers.get('X-Orc-Sidebar-Settled-Etag');
    if (isFirstLoad) {
      syncSettledRuns(sidebarSettledEtag).then(changed => {
        if (changed && lastRunsStr !== null) renderList();
      });
    } else if ((await syncSettledRuns(sidebarSettledEtag)) || priorityChanged) {
      renderList();
    }
    if (response.status === 304 || queueRevision !== mergeQueueRevision) return;
    // A mismatched pair is applied as it is, and the next poll asks again.
    lastRunsEtag = parts.consistent ? response.headers.get('ETag') : null;
    lastLiveEtag = parts.liveEtag ?? null;
    lastLiveRows = parts.liveEtag ? parts.live : [];
    lastSettledEtag = parts.settledEtag;
    lastSettledRows = parts.settledRows;
    // The server's own bytes, not a re-encode of the parsed object: stringifying
    // a multi-megabyte payload back into a string purely to compare it against
    // the last one is a main-thread stall for an answer we were just handed.
    const str = parts.renderKey;
    // A local override may have expired while the host's bytes stayed the same.
    if (!reapply && str === lastRunsStr) return;
    const firstLoad = lastRunsStr === null;
    const prevRuns = runs;
    const prevById = !firstLoad && prevRuns.length ? new Map(prevRuns.map(p => [p.id, p])) : null;
    lastRunsStr = str;
    const merged = holdLocalChanges(launchAttempts.reconcile(mergeRunParts(parts.live, parts.settledRows)));
    setRuns(prevById ? reuseUnchangedRuns(merged, prevById) : merged);
    if (newConvInited && homeShowing()) ncRenderHeader();
    renderList({ trustRunRefs: !firstLoad });
    if (firstLoad) markFirstPaintReady();
    appliedSnapshot = true;

    if (prevById) {
      const msgs = [];
      const selectedRunId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
      runs.forEach(r => {
        const prev = prevById.get(r.id);
        if (!prev) return;
        const pm = prev.meta || {}, nm = r.meta || {};
        const title = nm.title || r.id;
        if (showsMergedTerminalLabel(nm) && !showsMergedTerminalLabel(pm)) msgs.push(`${title}: merged to main`);
        else if (nm.status !== pm.status && nm.status === 'awaiting-gate' && !nm.mergeQueued) msgs.push(`${title}: awaiting gate — ${gateNoun(nm)}`);
        else if (nm.status !== pm.status && nm.status === 'merging') msgs.push(`${title}: merging to main`);
        else if (nm.status !== pm.status && nm.status === 'merging-to-parent') msgs.push(`${title}: merging to parent`);
        else if (nm.status !== pm.status && nm.status === 'merged-to-parent') msgs.push(`${title}: merged to parent`);
        // gate answered (awaiting-gate -> running) or phase advanced: say what
        // the run is doing now ("Applying review fixes"), not just the phase
        else if (nm.status !== pm.status && nm.status === 'running' && nm.phase) msgs.push(`${title}: ${runningLabel(nm)}`);
        else if (nm.phase !== pm.phase && nm.phase) msgs.push(`${title}: ${(nm.status === 'running' && runningLabel(nm)) || `phase ${nm.phase}`}`);
        if (r.id === selectedRunId) {
          if (pm.sessionAlive !== false && nm.sessionAlive === false) {
            msgs.push(`${title}: session disconnected`);
          } else if (nm.sessionAlive !== false && sessionActivity(nm) !== sessionActivity(pm)) {
            // same fallback as the rendered chip — SR users must hear the
            // state sighted users see, and a fallback-only flip is a no-op
            const activity = sessionActivity(nm) || statusActivity(nm);
            if (activity !== (sessionActivity(pm) || statusActivity(pm))) msgs.push(`${title}: session ${activity}`);
          }
        }
      });
      if (msgs.length) announce(msgs.join('; '));
    }

    if (parts.deferredSettledEtag) {
      hydrateDeferredSettled(parts.deferredSettledEtag, {
        liveEtag: parts.liveEtag,
        responseEtag: response.headers.get('ETag'),
      }, queueRevision);
    }

    if (openingHash && openingHash === location.hash) return;
    if (firstLoad) {
      // Project home, with its sticky notes, is worth opening on a machine with
      // no run history at all, so there is no runs.length guard.
      // The placeholder waits for the list, so a slow first load never says
      // "Select a run" before the page it opens on.
      if (!location.hash) {
        openingInitialView = true;
        location.hash = 'new';
        maybeOpenWelcome({ hasRuns: runs.length > 0 });
      } else if (!newConvInited || $('new-view').hidden || prevHash !== location.hash.slice(1)) {
        $('empty').hidden = false;
        if (typeof renderEmptyStateSlot === 'function') {
          renderEmptyStateSlot($('empty'), { kind: 'no-run', message: 'Select a run', hasDiff: false, runId: null });
        }
        openingInitialView = true;
        route();
      }
      return;
    }

    const hashId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
    // Settings/changelog/gallery/tickets are views, not runs — each owns its own
    // state once loaded, and polling must never rebuild over unsaved input.
    if (!hashId || hashId === 'settings' || hashId === 'welcome' || hashId === 'new-theme' || hashId === 'changelog' || hashId === 'gallery' || pluginViewFamily(hashId)) return;
    // '#stats' Activity is derived from the runs list — repaint it in place when
    // the poll brings new/changed runs (no openRun path for it).
    if (hashId === 'stats') {
      if (!$('stats-view').hidden) activityPageMod?.refreshActivityPage();
      return;
    }
    const prevRun = prevRuns.find(r => r.id === hashId);
    const newRun = runById(hashId);
    if (!newRun) return;
    // While a run is still pending, meta carries payload-only churn (sessionActivity
    // flips) that must not remount the placeholder — it would re-announce the
    // role=status text and restart the animation every poll. Only files/versions
    // or the pending flag itself count until adoption.
    const sig = r => r.pending
      ? JSON.stringify({ files: r.files, versions: r.versions, pending: true })
      : JSON.stringify({ files: r.files, meta: r.meta, versions: r.versions, pending: r.pending });
    const oldSig = prevRun && sig(prevRun);
    const newSig = sig(newRun);
    // A run a plan started shows the plan in its Plan tab (and a paired
    // build in its Chat), so a step started from the plan repaints them too.
    const planSig = (run, list) => JSON.stringify(planOf(run, list)?.meta ?? null);
    const currentTab = location.hash.slice(1).split('/').slice(1).join('/') || null;
    // Candidate status and evidence can change while the parent row stays the same.
    const evalsOpen = newRun.meta?.route === 'evals' && currentTab === EVALS_REPORT;
    if (evalsOpen || oldSig !== newSig || planSig(prevRun, prevRuns) !== planSig(newRun, runs)
      || JSON.stringify(reviewsForRun(hashId, prevRuns)) !== JSON.stringify(reviewsForRun(hashId))) {
      // Never replace a live Control form under the user's cursor. Mark the
      // snapshot dirty so the first poll after focus leaves paints new state.
      if (currentTab === CONTROL_KEY && $('content').contains(document.activeElement)) {
        lastRunsStr = '';
        lastRunsEtag = null;  // ditto: the next poll must return a body to repaint from
        return;
      }
      openRun(hashId, currentTab, { prevRun });
    }
  } finally {
    if (appliedSnapshot) {
      if (catchUp) silentCatchUp = false;
      scheduleTransitionSounds({ silent: catchUp });
    } else if (pollSucceeded && catchUp) {
      silentCatchUp = false;
    }
    refreshing = false;
    refreshWaiters.splice(0).forEach(resolve => resolve());
  }
}

// Refresh first so the destination renders current run state; route in
// finally so a disconnected daemon never swallows the navigation.
async function refreshBeforeRoute(fragment) {
  try {
    await refresh({ force: true });
  } finally {
    const previousHash = location.hash;
    location.hash = '#' + fragment;
    if (location.hash === previousHash) route();
  }
}
window.orcRefreshBeforeRoute = refreshBeforeRoute;

document.addEventListener('keydown', e => {
  // A plain key such as / never matches while a field has focus.
  if (!shortcutMatches('search', e)) return;
  e.preventDefault();
  $('search').focus();
  $('search').input?.select();   // <orc-input> forwards focus but not select
});

// ⌘N / Ctrl+N opens the new-conversation composer (the agents window). Modifier-
// based, so it fires even with an input/textarea focused (mirrors ⌘K).
function orcOpenNewConversation() {
  orcCloseOverlays();
  // Assigning the hash it already holds emits no hashchange, so ⌘N from the
  // composer — or from behind an overlay that was covering it — would repaint
  // nothing. Re-route by hand, same as the activity links in renderRun.
  if (location.hash === '#new') route();
  else location.hash = 'new';
}
window.orcOpenNewConversation = orcOpenNewConversation;

const composerActive = () => homeShowing() && viewTransitionRouted;

function orcOpenModelPicker() {
  orcCloseOverlays();
  if (composerActive() && $('nc-model')) {
    const picker = $('nc-model');
    if (typeof picker.toggle === 'function') picker.toggle();
    else ensureLaunchControls().then(() => $('nc-model')?.toggle?.()).catch(() => {});
    return;
  }
  modelPickerRequested = true;
  orcOpenNewConversation();
}
window.orcOpenModelPicker = orcOpenModelPicker;

function orcToggleFastMode() {
  if (!composerActive() || !ncSelection || $('nc-fast').hidden) return false;
  $('nc-fast').activate();
  return true;
}
window.orcRunFastModeShortcut = orcToggleFastMode;

// One step of the composer's effort, up or down; false outside the composer.
function orcStepEffort(step) {
  if (!composerActive() || !$('nc-effort')) return false;
  const slider = $('nc-effort');
  if (typeof slider.step === 'function') slider.step(step);
  else ensureLaunchControls().then(() => $('nc-effort')?.step?.(step)).catch(() => {});
  return true;
}
window.orcStepEffort = orcStepEffort;

function ncCanToggleBuildMode() {
  const overlayOpen = [...document.querySelectorAll('orc-dialog[open], #lightbox.open')]
    .some(el => (el.dialogEl ? el.dialogEl.open : true));
  return composerActive()
    && !overlayOpen
    && ncLaunchable() && !ncBusy && !ncSelection?.evals && ncStartChoiceDecides();
}

function orcToggleBuildMode() {
  if (!ncCanToggleBuildMode() || ncSelection?.externalAgent) return false;
  const start = $('nc-start');
  const wasOpen = Boolean(start?.open);
  if (wasOpen) start.close?.('programmatic', false);
  ncApplyStartChoice(ncStartChoice() === 'build' ? 'plan' : 'build', { focusPrompt: wasOpen });
  return true;
}
window.orcToggleBuildMode = orcToggleBuildMode;


// ⌘, / Ctrl+, toggles the Settings view: the first press opens it, the next
// one goes back to the view and the focused control it was opened from.
// Modifier-based, so it fires even with an input/textarea focused (mirrors ⌘N).
let settingsShortcutOrigin = null;
function orcOpenSettings(target = 'settings') {
  // A press that dismisses an overlay sitting on Settings reveals Settings; it
  // takes a press with Settings in plain view to close it.
  const covered = !!document.querySelector('orc-dialog[open], #lightbox.open');
  orcCloseOverlays();
  if (settingsViewActive && !$('settings-view').hidden && !covered) {
    closeSettingsFromShortcut();
    return;
  }
  if (!settingsViewActive) settingsShortcutOrigin = { hash: location.hash.slice(1), focus: document.activeElement };
  // Assigning the hash it already holds emits no hashchange, so ⌘, from behind
  // an overlay that was covering Settings would repaint nothing. Re-route by
  // hand, same as ⌘N.
  if (location.hash === `#${target}`) route();
  else location.hash = target;
}
// ⇧⌘, / Ctrl+Shift+, does the same for the project in view: its page in
// Settings, or Settings itself when no project is in view.
function orcOpenProjectSettings() {
  const hash = location.hash.slice(1);
  if (settingsViewActive || isSettingsHash(hash)) {
    orcOpenSettings();
    return;
  }
  // The composer's own project list is the config's; before it has loaded
  // once, the project's page is tried rather than holding the key press up.
  const configured = (settingsData || cachedConfigData())?.projects;
  orcOpenSettings(projectSettingsTargetHash(hash, runs, ncCurrentProject(), Array.isArray(configured) ? configured : null));
}
window.orcOpenProjectSettings = orcOpenProjectSettings;
function closeSettingsFromShortcut() {
  const origin = settingsShortcutOrigin;
  settingsShortcutOrigin = null;
  const focus = origin && origin.hash === (settingsCameFrom || '') ? origin.focus : null;
  closeSettingsToOrigin();
  if (!focus || focus === document.body) return;
  // The gear holds focus until the origin view is back on screen; a control
  // that view re-rendered away leaves it there.
  const restore = () => { if (focus.isConnected && focus.getClientRects().length) focus.focus(); };
  window.addEventListener('hashchange', () => {
    const swapped = screenSwapped();
    if (swapped) swapped.then(restore, () => {});
    else restore();
  }, { once: true });
}
window.orcOpenSettings = orcOpenSettings;

// Worktree dev servers are started per run and nothing reaps them, so a long
// stretch of runs leaves dozens alive — each a node process holding a recursive
// watch over its own node_modules, which is what actually drags the machine
// down. A nudge, not a limit: nothing to dismiss, the warning clears itself once
// the count drops back under the threshold. Its own slow interval rather than a
// hop onto refresh()'s 3s loop — this changes on the scale of minutes, and
// refresh() bails early when the runs payload is unchanged.
const DEV_SERVER_POLL_MS = 30000;
const DEV_SERVER_PORTS_SHOWN = 8;
export async function refreshDevServers() {
  const el = $('dev-servers');
  if (!el || document.hidden) return;
  let data;
  // A failed fetch means serve.py is unreachable, which #conn already reports —
  // leave the warning as it was rather than claiming the servers went away.
  try {
    data = await fetch('/api/dev-servers', { cache: 'no-store' }).then(r => r.json());
  } catch { return; }
  const count = data.count || 0;
  const badge = $('dev-servers-badge');
  if (count <= (data.warnAt ?? 6)) {
    el.hidden = true;
    badge.hidden = true;
    badge.setAttribute('aria-expanded', 'false');
    return;
  }
  const ports = (data.servers || []).map(s => s.port).filter(Boolean);
  const shown = ports.slice(0, DEV_SERVER_PORTS_SHOWN).join(', ');
  const rest = ports.length - DEV_SERVER_PORTS_SHOWN;
  el.innerHTML = `<strong>${count} worktree dev servers still running.</strong> `
    + 'Each one holds a file watcher over its worktree — enough of them and the '
    + 'machine slows to a crawl. Stop the ones you are done with'
    + (shown ? ` (ports <code translate="no">${esc(shown)}${rest > 0 ? `, +${rest} more` : ''}</code>)` : '')
    + '.';
  el.hidden = false;
  badge.hidden = false;
  badge.setAttribute('aria-label', `${count} worktree dev servers still running. Show details.`);
}
const logoWarning = $('logo-warning');
const devServersBadge = $('dev-servers-badge');
const devServersTip = $('dev-servers');
devServersBadge?.addEventListener('click', () => {
  const open = devServersBadge.getAttribute('aria-expanded') !== 'true';
  devServersBadge.setAttribute('aria-expanded', String(open));
  if (open) logoWarning.removeAttribute('data-dismissed');
  else logoWarning.setAttribute('data-dismissed', '');
});
document.addEventListener('pointerdown', event => {
  if (!devServersBadge || devServersBadge.getAttribute('aria-expanded') !== 'true') return;
  if (!devServersBadge.contains(event.target) && !devServersTip?.contains(event.target)) {
    devServersBadge.setAttribute('aria-expanded', 'false');
  }
});
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !devServersBadge || devServersBadge.getAttribute('aria-expanded') !== 'true') return;
    event.stopPropagation();
    devServersBadge.setAttribute('aria-expanded', 'false');
    logoWarning.setAttribute('data-dismissed', '');
    devServersBadge.focus();
  }, true);
}
logoWarning.addEventListener('keydown', event => {
  if (event.key === 'Escape') logoWarning.setAttribute('data-dismissed', '');
});
logoWarning.addEventListener('pointerleave', () => logoWarning.removeAttribute('data-dismissed'));
logoWarning.addEventListener('focusout', () => logoWarning.removeAttribute('data-dismissed'));
afterFirstPaint(() => { refreshDevServers(); });
setInterval(refreshDevServers, DEV_SERVER_POLL_MS);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDevServers(); });
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('focus', markActiveRunRead);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) markActiveRunRead(); });

const RESTORE_DISMISSED_KEY = 'orc.restore.dismissed';
const RESTORE_POLL_MS = 5000;

function restoreDismissed() {
  try { return new Set(JSON.parse(localStorage.getItem(RESTORE_DISMISSED_KEY)) || []); }
  catch { return new Set(); }   // an unreadable store restores rather than staying silent
}

function rememberRestoreDismissed(ids) {
  const all = restoreDismissed();
  ids.forEach(id => all.add(id));
  try { localStorage.setItem(RESTORE_DISMISSED_KEY, JSON.stringify([...all])); } catch {}
}

// focus:false — restoring is a background act on launch. Switching the
// focused pane or raising the terminal for each run would yank the user around.
async function restoreSession(id) {
  let res = null;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/reopen-session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focus: false }),
    });
  } catch { return 'viewer unreachable'; }
  if (res.ok) return null;
  const body = await res.json().catch(() => ({}));
  return body.error || 'reopen failed';
}

function restoreStateText(run) {
  if (run.state === 'restored') return 'Restored';
  if (run.state === 'failed') return `Failed: ${run.error}`;
  if (run.state === 'waiting') return `Waiting: ${run.reason}`;
  return 'Restoring…';
}

// Hiding the banner while focus is inside it would drop focus to the body.
function hideRestoreBanner(el) {
  const inside = el.contains(document.activeElement);
  el.hidden = true;
  if (!inside) return;
  // #title lives inside #head, which every non-run view hides, and
  // #sidebar-toggle is display:none above the narrow breakpoint. On project
  // home the question is the right target, and the sidebar's new-run link is
  // the last resort.
  const target = [$('title'), $('nc-title'), $('sidebar-toggle'), $('new-btn')]
    .find(node => node && node.offsetParent !== null);
  if (target) target.focus();
}

async function offerRestore() {
  const el = $('restore-sessions');
  if (!el) return;
  let runs;
  try {
    runs = (await fetch('/api/restore-candidates', { cache: 'no-store' }).then(r => r.json())).runs || [];
  } catch { return; }
  const dismissed = restoreDismissed();
  runs = runs.filter(run => run && run.id && !dismissed.has(run.id))
    .map(run => ({ ...run, state: run.state === 'waiting' ? 'waiting' : 'pending', error: null }));
  if (!runs.length) return;
  const heading = `${runs.length === 1 ? '1 session was' : `${runs.length} sessions were`} open when Orc last closed.`;
  el.innerHTML =
    `<strong>${heading}</strong><ul class="restore-list"></ul>`
    + '<div class="restore-actions">'
    + '<orc-button data-restore="dismiss" variant="ghost" size="compact">Dismiss</orc-button>'
    + '<span class="restore-status" role="status" aria-live="polite"></span></div>';
  const list = el.querySelector('.restore-list');
  const status = el.querySelector('.restore-status');
  const items = new Map(runs.map(run => {
    const li = document.createElement('li');
    li.dataset.run = run.id;
    li.innerHTML = `<a href="#${encodeURIComponent(run.id)}">${esc(run.title)}</a><span class="restore-state"></span>`;
    list.appendChild(li);
    return [run.id, li];
  }));
  el.hidden = false;
  announce(runs.some(run => run.state === 'pending') ? `${heading} Restoring them now.` : heading);

  // Each run updates in place. Rebuilding the list would throw away the Retry
  // button the keyboard is sitting on and drop focus to the body.
  const render = () => {
    for (const run of runs) {
      const li = items.get(run.id);
      const state = li.querySelector('.restore-state');
      state.textContent = restoreStateText(run);
      state.classList.toggle('error', run.state === 'failed');
      const retry = li.querySelector('[data-restore="retry"]');
      if (run.state === 'failed' && !retry) {
        li.insertAdjacentHTML('beforeend',
          `<orc-button data-restore="retry" data-run="${esc(run.id)}" variant="ghost" size="compact">Retry</orc-button>`);
      } else if (run.state !== 'failed' && retry) {
        if (retry.contains(document.activeElement)) li.querySelector('a').focus();
        retry.remove();
      }
    }
    const count = state => runs.filter(run => run.state === state).length;
    const parts = [];
    if (count('restored')) parts.push(`${count('restored')} restored`);
    if (count('waiting')) parts.push(`${count('waiting')} waiting`);
    if (count('failed')) parts.push(`${count('failed')} failed`);
    status.classList.toggle('error', count('failed') > 0);
    status.textContent = parts.join(', ');
  };

  let restoring = false;
  const restoreDue = async () => {
    if (restoring) return;
    restoring = true;
    for (const run of runs) {
      if (run.state !== 'pending') continue;
      run.state = 'restoring';
      render();
      const error = await restoreSession(run.id);
      if (error) {
        run.state = 'failed'; run.error = error;
        announce(`Could not restore ${run.title}: ${error}`);
      } else {
        run.state = 'restored';
        announce(`Restored ${run.title}`);
      }
      render();
    }
    restoring = false;
    if (runs.every(run => run.state === 'restored')) {
      announce(`${runs.length === 1 ? 'Session' : 'All sessions'} restored`);
      hideRestoreBanner(el);
    }
  };

  const pollWaiting = async () => {
    const waiting = runs.filter(run => run.state === 'waiting');
    if (!waiting.length || el.hidden) return;
    if (!document.hidden) {
      let fresh = null;
      try {
        const ids = waiting.map(run => run.id).join(',');
        fresh = (await fetch(`/api/restore-candidates?ids=${encodeURIComponent(ids)}`, { cache: 'no-store' })
          .then(r => r.json())).runs || [];
      } catch {}
      if (fresh) {
        for (const run of waiting) {
          const now = fresh.find(item => item && item.id === run.id);
          if (!now) run.state = 'restored';   // nothing left to bring back: it is live again
          else if (now.state === 'ready') run.state = 'pending';
          else run.reason = now.reason || run.reason;
        }
        render();
        await restoreDue();
      }
    }
    setTimeout(pollWaiting, RESTORE_POLL_MS);
  };

  el.addEventListener('click', event => {
    const button = event.target.closest('[data-restore]');
    if (!button) return;
    if (button.dataset.restore === 'dismiss') {
      rememberRestoreDismissed(runs.map(run => run.id));
      hideRestoreBanner(el);
      return;
    }
    const run = runs.find(item => item.id === button.dataset.run);
    if (!run || run.state !== 'failed') return;
    run.state = 'pending';
    restoreDue();
  });

  render();
  await restoreDue();
  setTimeout(pollWaiting, RESTORE_POLL_MS);
}
offerRestore();

document.addEventListener('keydown', e => {
  if (!shortcutMatches('new-conversation', e)) return;
  e.preventDefault();
  orcOpenNewConversation();
});

document.addEventListener('keydown', e => {
  if (!shortcutMatches('model-picker', e)) return;
  e.preventDefault();
  if (!e.repeat) orcOpenModelPicker();
});

document.addEventListener('keydown', e => {
  if (!shortcutMatches('fast-mode', e)) return;
  if (!composerActive() || $('nc-fast')?.hidden) return;
  e.preventDefault();
  if (!e.repeat) orcToggleFastMode();
});

// Step the composer's effort with ⌘[ / ⌘].
document.addEventListener('keydown', e => {
  const up = shortcutMatches('effort-up', e);
  if (!up && !shortcutMatches('effort-down', e)) return;
  if (!composerActive()) return;
  e.preventDefault();
  orcStepEffort(up ? 1 : -1);
});

// Switch between Plan first and Build now with ⌘B (Ctrl+B off a Mac).
// Off a Mac the terminal keeps Ctrl+B for tmux, same as the side panel.
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || !shortcutMatches('build-mode', e)) return;
  if (!SHORTCUT_IS_MAC && e.ctrlKey && $('run-terminal')?.contains(document.activeElement)) return;
  if (!ncCanToggleBuildMode()) return;
  e.preventDefault();
  if (!e.repeat) orcToggleBuildMode();
});

document.addEventListener('keydown', e => {
  if (!shortcutMatches('settings', e)) return;
  e.preventDefault();
  orcOpenSettings();
});

document.addEventListener('keydown', e => {
  if (!shortcutMatches('project-settings', e)) return;
  e.preventDefault();
  orcOpenProjectSettings();
});


// Something changed a run on disk (a document renamed from its header) and
// wants the list read again now rather than on the next poll.
document.addEventListener('orc:runs-stale', event => {
  refresh({ force: true }).then(() => event.detail?.then?.());
});

document.addEventListener('orc:run-changed', ({ detail: id }) => {
  renderList();
  if (decodeURIComponent(location.hash.slice(1).split('/')[0] || '') === id) route();
});

bindActivityNavigation({
  hasRunSnapshot, refresh, route, prefillNewConversation, openPlanComposer, openContextComposer, ncSwitchProject,
  restoreFailedLaunchPrompt, applyUiConfig, applyMergeQueueChanges, syncSettingsPowerMode,
  markRunRead,
  restoreFailedRead: () => {
    lastRunsEtag = null;
    lastRunsStr = '';
    return refresh({ force: true, reapply: true });
  },
});

export function setNewConvPendingProject(key) {
  newConvPendingProject = key;
}
