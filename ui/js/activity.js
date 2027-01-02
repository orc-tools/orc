import { homeHistory } from './home-history.js';
import { mountHomePrompt } from './home-prompt.js';
import { hideEmbeddedQa, installQaHost } from './qa-host.js';
import { isQaPageHash, qaBrowserEnabled } from './qa-launch.js';
if (typeof document !== 'undefined') installQaHost();
import { countedSidebar, draftReceipt, laptopArrival, linkedCountReady, launchLaptops, laptops, linkedId, onLinkedLaptopsChecked, openLaptop, phoneDraftBridge, pollLaptop, refuseAsleep, runLinkDestinations, runLinkOwner, selectSidebarLaptop, setSelfName, sidebarLaptop, sidebarLaptops, thisComputer, thisComputerPhrase, updateViewedInbox, waitForLaunchLaptops } from './linked-runs.js';
import { leaveForLaptop } from './laptop-switch.js';
import { selectThreadSource } from './plugin-threads.js';
import { githubRepoName } from './project-repos.js';
import { checkoutChoice, loadDestination, namedPick, pickedProject, sendToDestination } from './linked-launch.js';
import { computerCopies, hasLinkedLaunchLaptops, launchCatalogState, launchComputer, launchProjectCopies, mountLaunchPicker, rememberLaunchComputer, runOnMenuHtml } from './launch-picker.js';
import { START_CHOICES, START_LABELS, pluginStartChoices, startChoiceHtml } from './start-choices.js';
import { paintLaunchFallback } from './launch-fallback.js';
import { bindPluginLinks, connectedRunRoute, inAppHash, plainRunId, showToast, submitKey, TOUCH_KEYBOARD, touchKeyboard as ncOnTouch } from './core.js';
import { offerUndo } from './undo-history.js';
import { PHONE_MEDIA } from './layout-media.js';
import { newRequestId } from './request-id.js';
import { confirmChange } from './confirm-change.js';
import { isStyleLoaded, loadStyles } from './lazy-css.js';
import { observeServerBuild, reportChunkLoadError } from './chunk-load.js';
import { matchingRunDescription, showRepeatPrompt } from './repeat-prompt.js';
import { chatMounted, focusChatComposer } from './chat.js';
import { clearFailedRead, holdReadRuns, reportSeen, stripHeldRead, bindActivityNavigation, orcCloseOverlays } from './panel-navigation.js';
import { cachedConfigData, fetchConfigData, normPath } from './config-data.js';
import './account-toggle.js';
import { bindDictation, cancelDictation, canFinishDictation, ensureLaunchControls, finishDictation, firstPage, hideServers, hideSkills, hideWelcome, interceptSkillsRoute, showServers, showWelcome } from './secondary-screens.js';
import { launchDestination, appPluginsSettled, whenAppPluginsReady, beforePluginRoute, hidePluginViews, isPluginOverlayRoute, showPluginView, pluginViewFamily } from './app-plugins.js';
import './fast-toggle.js';
import './permission-toggle.js';
import { EVALS_REPORT, evalsPanelHtml } from './evals-state.js';
import './cloud-toggle.js';
import { effortFieldHtml, mountLaunchSelection, projectCloudAvailability, timeLimitMenuHtml } from './launch-selection.js';
import { cloudHarness, cloudProjects, defaultsToFast, enabledHarnesses } from './harnesses.js';
import { cloudModeForSelection } from './default-machine.js';
import { bindPrivateReport, hasPendingAttachments, stageReportFiles } from './private-report.js';
import { ATTACH_LABEL, bindPromptComposer, composerText, promptComposerHtml } from './prompt-composer.js';
import { bindPastedSecrets } from './pasted-secrets.js';
import { bindLogReview } from './trace-sift.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { bindChatSkills } from './chat-skills-state.js';
import { noteSent, portablePrompt, prepareReferences, referenceHint } from './portable-runs.js';
import { SHORTCUT_IS_MAC, shortcutMatches } from './shortcuts.js';
// orc-ui: Activity view (#stats), new-conversation composer, and shell router.

import { openRun, setMainPlaceholder } from './artifact.js';
import { factoryShowing } from './secondary-screens.js';
import { themeAllowsCharacterMotion } from './character-motion.js';
import { parentAgent } from './control.js';
import { $, CHAT_KEY, PAGE_ROUTES, showMainView, afterFirstPaint, announce, esc, focusRunDestination, gateNoun, isOrcApp, isOtherComputerWindow, isQuestionRun, markFirstPaintReady, mergeWrappingUpUntil, queueBuildsOnly, queueBuildsOnlyOf, queueMode, queueRunsAtOnceOf, runningLabel, reviewsForRun, runById, runCreated, runs, runsLoaded, sessionActivity, setFocusRunDestination, setPowerMode, setQueueBuildsOnly, setQueueRunsAtOnce, setRuns, showsMergedTerminalLabel, carrySoundState, soundKindForStates, soundStateOf, statusActivity, toast, CONTROL_KEY } from './core.js';
import { activateSidebarRun, captureSidebarSwitchState, focusControl, openSearch, releaseOpenRunRow, renderList, runProjectPath, settledByHand, sidebarRunTitle, syncPriorityRuns, syncSettledRuns } from './filters.js';
import { noteSidebarEvent, pruneSidebarEvents, showSidebarRow } from './sidebar-edge-cue.js';
import { agentAccountNamesMap, agentAccountsMap, knownAgentLabel, launchTakesFast, ncAgents, ncLaunchBackend, offersPermissionSwitch, permissionPreference } from './launch-options.js';
import { quietNow } from './quiet.js';
import { playSound, setEventSounds } from './sound.js';
import { holdSentAnswers } from './answer-mode-state.js';
import { holdPostedReviews, postedReviewOf, reviewDay } from './pr-review-state.js';
import { runListIndex, isOrchestrationWorker, planOf, runState, themeRunState } from './run-presentation.js';
import { holdManualSteps, noteFollowUpStarted } from './manual-steps-state.js';
import { holdPlanRevisions, holdPlanStarts } from './plan-starts.js';
import { ensureGitIdentity } from './git-identity.js';
import { confirmLaunchUpgrades } from './model-upgrades.js';
import { hasDraftContext, launchAttempts } from './launch-attempts.js';
import { composeTicketPrompt, ticketKey } from './tickets.js';
import { addPromptTicket, clearPromptTickets, mountPromptTickets, planContextPrompt, promptMeeting, promptPlanContext, promptTickets, removePromptTicket, restorePromptTickets, setAgentPlaceholder, setPromptMeeting, setPromptPlanContext, updatePromptTicket } from './prompt-tickets.js';
import {
  boardNoteTicket, flashBoardNote, hideBoardNotes, holdBoardNotes,
  mountNotesHost, revealBoardNote, showBoardNotes,
} from './notes-board.js';
import { openingMainTab, unmountMainTab } from './plugin-main-tabs.js';
import { sceneLeft } from './page-scene.js';
import { canChangeScreen, changeScreen, screenSwapped } from './screen-change.js';
import { setCostCurrency } from './currency.js';
import { chooseDestination, chooseProjectShips, describeShipPreview, loadProjectShipPreview, projectShipPreviewState, projectShips, setComposerShip, shipChoiceChanged, shipMenuLine } from './ship-when-done.js';
import { onLiveEvent } from './live-events.js';
import { movedSettingsHash, projectName, prPushActionOf, projectSettingsTargetHash, requestSettingsSpotlight, setSettingsViewActive, settingsData, settingsDirty, settingsProjectForPath, settingsRenderedHash, settingsViewActive } from './settings-state.js';

let activityPageMod = null;
let activityPageGen = 0;
const activityStyles = ['/activity.css', '/waterfall.css'];
function showStats(focusHeading) {
  showMainView();
  const gen = ++activityPageGen;
  const mount = mod => {
    $('stats-view').hidden = false;
    mod.mountActivityPage($('stats-view'));
    if (focusHeading) $('stats-view').querySelector('h2')?.focus();
  };
  if (activityPageMod && activityStyles.every(isStyleLoaded)) {
    mount(activityPageMod);
    return;
  }
  return Promise.all([import('./activity-page.js'), loadStyles(activityStyles, { retryOnError: true })]).then(([mod]) => {
    activityPageMod = mod;
    if (gen === activityPageGen) mount(mod);
  }).catch(error => reportChunkLoadError(error, { label: 'Activity' }));
}
function hideStats() {
  activityPageGen++;
  activityPageMod?.unmountActivityPage();
  $('stats-view').hidden = true;
}

// Waiting on you (js/ready-page.js), with the run after the slash first.
const onReadyPage = hash => hash === 'ready' || hash.startsWith('ready/');
let readyPageMod = null;
let readyPageGen = 0;
function showReady(hash) {
  showMainView();
  const gen = ++readyPageGen;
  const mount = mod => {
    $('ready-view').hidden = false;
    mod.mountReadyPage($('ready-view'), decodeURIComponent(hash.slice('ready/'.length)));
  };
  if (readyPageMod) {
    mount(readyPageMod);
    return;
  }
  return Promise.all([import('./ready-page.js'), loadStyles(['/ready-page.css', '/qa-tab.css', '/run-prompts.css'])]).then(([mod]) => {
    readyPageMod = mod;
    if (gen === readyPageGen) mount(mod);
  }).catch(error => reportChunkLoadError(error, { label: 'Waiting on you' }));
}
function hideReady() {
  readyPageGen++;
  readyPageMod?.unmountReadyPage();
  $('ready-view').hidden = true;
}

// The gallery of past runs (js/run-gallery.js), with one project after the slash.
const onRunGallery = hash => hash === 'run-gallery' || hash.startsWith('run-gallery/');
let runGalleryMod = null;
let runGalleryGen = 0;
function showRunGallery(hash) {
  showMainView();
  const gen = ++runGalleryGen;
  const mount = mod => {
    $('run-gallery-view').hidden = false;
    mod.mountRunGallery($('run-gallery-view'), decodeURIComponent(hash.slice('run-gallery/'.length)));
  };
  if (runGalleryMod) {
    mount(runGalleryMod);
    return;
  }
  // The large picture is the home screen's preview.
  return Promise.all([import('./run-gallery.js'), loadStyles(['/run-gallery.css', '/home-prompt.css'])]).then(([mod]) => {
    runGalleryMod = mod;
    if (gen === runGalleryGen) mount(mod);
  }).catch(error => reportChunkLoadError(error, { label: 'the gallery' }));
}
function hideRunGallery() {
  runGalleryGen++;
  runGalleryMod?.unmountRunGallery();
  $('run-gallery-view').hidden = true;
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

let themePageMod = null;
let themePageGen = 0;
function showThemePage(hash, cameFrom) {
  const gen = ++themePageGen;
  const mount = mod => mod.showThemePage({ themeId: decodeURIComponent(hash.slice('themes/'.length)), cameFrom });
  if (themePageMod) return mount(themePageMod);
  return Promise.all([import('./theme-page.js'), loadStyles(['/settings.css', '/theme-page.css'])]).then(([mod]) => {
    themePageMod = mod;
    if (gen === themePageGen) mount(mod);
  }).catch(error => reportChunkLoadError(error, { label: 'the Themes page' }));
}
function hideThemePage() {
  themePageGen++;
  themePageMod?.hideThemePage();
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
let ncHome;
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
function ncDraftMaterial() {
  const prompt = $('nc-prompt');
  return { text: prompt?.value || '', attachments: window.orcTextareaAttachments?.(prompt) || [],
    pendingAttachments: hasPendingAttachments(prompt),
    tickets: promptTickets(), meeting: promptMeeting(), planContext: promptPlanContext(), home: ncHome?.material };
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
export function ncHasProject() {
  return Boolean(ncRemote ? ncRemote.project || ncRemote.origin : ncMissingProject || ncCurrentProject());
}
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
// The meeting Calendar's Make flashcard sent, until New conversation shows.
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
// as a badge, so the user adds what to do and presses Build. `record` is
// { id, title, markdown, project? }; the run started from it is announced
// as orc:context-run, with the badge's kind and ID, so the page can link the two.
window.orcComposeFeedback = record => {
  if (!record?.id || !record.markdown) return;
  openContextComposer({ kind: 'feedback', id: record.id, title: record.title || 'Feedback', markdown: record.markdown }, record.project || null);
};
let ncPrefillFollowUp = null;
let ncPrefillProject = null;
let ncPrefillHome = null;
let ncPendingHome = null;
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
  ncPrefillHome = null;
}
// New conversation with a prompt somebody else wrote, ready to read and start.
// A draft it replaces comes back with Undo.
export function composeWith({ project, prompt, noProject = false }) {
  const box = $('nc-prompt'), text = box ? box.value : ncSavedDraft(), before = ncCurrentProject();
  const home = box ? ncHome?.material : ncSavedHome(text);
  const show = (words, where, material = null) => {
    prefillNewConversation(words, null, null, where);
    ncPrefillHome = material;
    if (location.hash === '#new') route();
    else location.hash = 'new';
  };
  const destination = noProject ? '' : project || null;
  show(prompt, destination);
  if (!home && (!text.trim() || text === prompt)) return;
  const holds = (words, material = null) => () => ($('nc-prompt')?.value ?? ncSavedDraft()).trim() === words.trim()
    && JSON.stringify(ncHome?.material ?? null) === JSON.stringify(material);
  offerUndo({ key: 'prompt-draft', title: 'This replaced your draft', back: 'Your draft is back',
    stands: holds(prompt), undo: () => show(text, before || home?.project, home), canRedo: holds(text, home), redo: () => show(prompt, destination) });
}
// A linked project follows the last local pick. No project on either
// computer must neither inherit nor change that pick's Ship choice.
const ncShipProject = () => (ncRemote && ncHasProject() ? $('nc-project')?.value || '' : ncCurrentProject());
const ncChoiceHidden = key => Boolean(ncSelection?.externalAgent) || (key === 'ship' && !ncShipProject());
// Whether Start's build ships once it reaches Ship. A plan ships from the plan
// page's own switch beside Start work. A Build nobody picked in this browser
// stops at Ship, even in a project whose builds ship.
function ncAutoMergeOn() {
  return !ncWholeRun && !ncSelection?.externalAgent && !ncSelection?.evals && ncStartMode() === 'orc'
    && projectShips(ncShipProject()) && (!ncStartChoiceDecides() || ncPickedStart() === 'build');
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
// A PR you reviewed before starts from that review, so the hint says so.
function ncReviewedBeforeLine() {
  const link = String($('nc-prompt')?.value || '').match(NC_PR_LINK)?.[0];
  const before = link && postedReviewOf(link, runs);
  const day = before && reviewDay(before.meta.review.posted.at);
  return before ? `carries on from your ${day ? `review of ${day}` : 'last review'}` : '';
}
// A pick for a pasted PR applies to this draft only.
let ncDraftChoice = null;
function ncResetLinkChoice() { ncDraftChoice = null; }
// Start reviews the pasted PR unless the user picked something else for it.
const ncPastedReview = () => ncDraftChoice === null && !ncSelection?.evals && ncDraftAsksReview();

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
      : `${action.label.toLowerCase()}${subject} with ${agent.label}`, line: `on ${cloud ? cloudLabel : thisComputerPhrase()}` };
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
// The pick as it was saved, '' when there is none.
function ncPickedStart() {
  if (ncDraftChoice !== null) return ncDraftChoice;
  if (ncChoice === null) {
    try { ncChoice = localStorage.getItem(NC_START_CHOICE_KEY); } catch (_) {}
    ncChoice ??= '';
  }
  return ncChoice;
}
function ncStartChoice() {
  // Keep the saved choice for when the first project is added.
  if (ncFirstProjectMissing()) return 'ask';
  // Evals belongs to the draft. Leaving it restores the saved start choice.
  if (ncSelection?.evals) return 'evals';
  return ncValidChoice(ncPickedStart());
}
// Only a plugin's choice is a pick besides Build. One whose plugin is off
// builds, and comes back when the plugin does.
const ncValidChoice = key => ncPluginChoice(key) ? key : 'build';
function ncSaveStartChoice(key) {
  ncResetLinkChoice();
  ncChoice = ncValidChoice(key);
  try { localStorage.setItem(NC_START_CHOICE_KEY, ncChoice); } catch (_) {}
}
function ncApplyStartChoice(key, { focusPrompt = false } = {}) {
  if (focusPrompt && !ncOnTouch()) requestAnimationFrame(() => $('nc-prompt')?.focus());
  if (key === 'review') {
    ncResetLinkChoice();
    if (ncSelection.evals) ncSelection.setEvals(false);
    else ncSyncIntent({ keepEffort: true });
    announce('Review selected. Orc will review the pull request.');
    return;
  }
  if (ncDraftAsksReview()) ncDraftChoice = ncValidChoice(key);
  else ncSaveStartChoice(key);
  if (ncSelection.evals) ncSelection.setEvals(false);
  else ncSyncIntent({ keepEffort: true });
  const plugin = ncPluginChoice(key);
  const choice = plugin || START_CHOICES.find(item => item.key === key);
  if (choice) announce(`${choice.name} selected. ${choice.line}`);
  // With a prompt already written, picking a choice that compares designs goes
  // on to what to compare.
  if (ncStartIntent().designs && !$('nc-send').disabled && ncLaunchable()) newConvSubmit(ncStartMode());
}

// A package's choice that declares `design` asks what to compare in a second
// step, in the text box's place. The step belongs to one project and one draft; the draft itself stays in the box.
let ncDesignProject = null, ncDesignText = '';
// ⌘ on the press that opened the step still counts when the designs start.
let ncDesignBackground = false;
const ncLaunchProject = () => ncRemote ? ncRemote.launchKey || '' : ncCurrentProject();
function ncDesignBrief() {
  const text = $('nc-prompt').value.trim().replace(/\s+/g, ' ');
  const tickets = promptTickets().map(ticket => ticket.id.toUpperCase());
  return [text, ...tickets].filter(Boolean).join(' + ') || 'Your attached files';
}
function ncShowDesignStep() {
  const prompt = $('nc-prompt');
  const caret = [prompt.selectionStart, prompt.selectionEnd];
  ncDesignProject = ncLaunchProject();
  ncDesignText = prompt.value;
  ncSelection.openDesignStep(ncDesignBrief(), () => {
    if (ncBusy) return;
    ncCloseDesignStep();
    ncSyncIntent();
    ncFocusPromptNow();
    prompt.setSelectionRange(...caret);
  });
  ncSyncIntent();
}
function ncCloseDesignStep() {
  ncSelection.closeDesignStep();
  if ($('nc-status').classList.contains('error')) ncLaunchResolved();
}
async function ncAskDesigns(background) {
  const prompt = $('nc-prompt');
  cancelDictation(prompt);
  ncDesignBackground = background !== ncStartsInBackground();
  ncSetBusy(true);
  try {
    if (await window.orcWaitForAttachments?.(prompt) === false) throw new Error('Check the attachments and try again.');
    await ncSelection.loadDesignStep();
  } catch (error) {
    return ncLaunchFailed(error.message);
  } finally {
    ncSetBusy(false);
  }
  if (ncSelection.designOpen || ncWholeRun || !ncStartIntent().designs || ncDraftEmpty()) return;
  ncLaunchResolved();
  ncShowDesignStep();
  if (homeShowing()) $('nc-send').focus();
  announce(`What do you want to compare? ${$('nc-send').textContent}.`);
}

// A pick from the start menu. Build and Build & ship are one saved choice
// here and a second one Orc holds for the project, so a pick of either sets both.
let ncMenuPicks = 0;
async function ncPickStart(key) {
  const pick = ++ncMenuPicks, project = ncShipProject();
  const current = () => pick === ncMenuPicks && project === ncShipProject();
  if (project && ['build', 'ship'].includes(key)
    && !await chooseProjectShips(project, key === 'ship', { opener: $('nc-start').menu, current, place: 'composer' })) return;
  ncApplyStartChoice(key === 'ship' ? 'build' : key, { focusPrompt: true });
}

// ⌘S beside a build that Start already makes.
setComposerShip({
  builds: () => composerActive() && !ncWholeRun && ncLaunchable() && Boolean(ncShipProject()) && !ncBusy
    && [NC_START_INTENTS.build, NC_START_INTENTS.run, NC_START_INTENTS.autoMerge].includes(ncStartIntent()),
  flip: async () => {
    const pick = ++ncMenuPicks, project = ncShipProject(), ships = !ncAutoMergeOn();
    const current = () => pick === ncMenuPicks && project === ncShipProject();
    if (!await chooseProjectShips(project, ships, { opener: $('nc-prompt'), current, place: 'composer' })) return;
    // Pressing the key picks Build, so a project whose builds ship ships this one.
    if (ncStartChoiceDecides() && ncPickedStart() !== 'build') {
      ncSaveStartChoice('build');
      ncSyncIntent();
    }
    return ships;
  },
});

// A meeting, linked plan or typed command can override the start menu.
function ncForcedStartMode() {
  // Linked feedback is a report like a ticket: it starts as any request does.
  if (promptMeeting() || (promptPlanContext() && promptPlanContext().kind !== 'feedback')) return 'orc';
  const typed = ncActiveTypedStartMode();
  if (typed === 'orc') return 'orc';
  // Typed /orc:plan, /orc:plan-session, and /orc:review send 'orc-plan' so
  // newConvInput drops build-only flags while typed_review_entry() promotes
  // the exact server mode.
  return typed ? 'orc-plan' : null;
}
const ncStartChoiceDecides = () => !ncFirstProjectMissing() && !ncForcedStartMode();

// What Start and Enter launch. Build and Evals start a change run. A question
// with no project and a plugin's choice start a plan run.
// A pasted PR sends the plan mode, as a typed /orc:review does, so build-only
// toggles stay off and typed_review_entry in ui/serve.py starts the review.
function ncStartMode() {
  if (ncWholeRun) return 'orc';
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
// even when it queues only builds (ui/power_mode.py queues_in_low). `designs`,
// which only a package's choice sets, asks what to compare before it starts.
// `build` leaves it to Orc whether a plan comes first
// (skills/_shared/plan-or-build.md). `run` is a typed /orc:run, which plans
// only when the draft asks for a plan.
const NC_START_INTENTS = {
  ask: { label: 'Ask', queued: 'Queue question', verb: 'ask', line: 'No project needed.' },
  plan: { label: 'Plan', queued: 'Queue plan', verb: 'plan', line: 'nothing builds until you start it' },
  planSession: { label: 'Plan', queued: 'Queue plan', verb: 'plan', line: 'asks questions first' },
  build: { label: START_LABELS.build, queued: 'Queue build', verb: 'build', line: 'shows you a plan first if needed', builds: true },
  run: { label: START_LABELS.build, queued: 'Queue build', verb: 'build', line: 'waits at Ship', touchLine: 'Waits at Ship', builds: true },
  autoMerge: { label: START_LABELS.autoMerge, queued: 'Queue build', verb: 'build and ship', line: 'skips the plan and ships when done', queuedLine: 'ships when done', builds: true },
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
const ncPluginChoice = key => pluginStartChoices().find(choice => choice.key === key);
const lowerFirst = text => text.charAt(0).toLowerCase() + text.slice(1);
const ncPluginIntent = ({ plugin, name, verb, line, design }) => ({ plugin, label: name, queued: `Queue ${lowerFirst(name)}`,
  verb, line: lowerFirst(line), designs: design === true });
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
  if (ncStartMode() === 'orc-plan') {
    const plugin = ncPluginChoice(ncStartChoice());
    return plugin ? ncPluginIntent(plugin) : NC_START_INTENTS.ask;
  }
  if (ncSelection?.evals) return NC_START_INTENTS.evals;
  if (ncAutoMergeOn()) return NC_START_INTENTS.autoMerge;
  return typed ? NC_START_INTENTS.run : NC_START_INTENTS.build;
}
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
  hideBoardNotes();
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
  const contextual = presetRunId || ncPrefill !== null || ncPrefillProject !== null || recoveringRun;
  if (contextual) ncReturnLocal();
  const presetRun = presetRunId ? runs.find(r => r.id === presetRunId) : null;
  const preset = presetRun ? newConvPresetFor(presetRun) : null;
  if (!newConvInited) { newConvInited = true; buildNewConversation(view, preset?.agent, { restorePick: !contextual }); }
  else {
    ncLaunchResolved();
    if (!recoveringRun && !ncRemote) ncSelection.open(preset?.agent);
  }
  applyMachineSwitch();
  const handoffProject = ncPrefillProject;
  ncPrefillProject = null;
  // '' asks for No project; null leaves the choice to the preset or memory.
  if (handoffProject !== null) newConvPendingProject = handoffProject;
  else if (preset) newConvPendingProject = preset.project;
  else if (ncPrefill === null && ncDraftHasNoProject()) {
    newConvPendingProject ??= '';
    ncExplicitNoProject = true;
  }
  // A project picked on a linked computer need not be the last local project.
  else newConvPendingProject ??= ncSavedProject();
  // Paint the name now from the project already known, so the heading does not
  // sit empty and then resize when loadNewConvProjects resolves.
  if (newConvPendingProject) ncRenderHeader(newConvPendingProject);
  if (ncPendingDestination) {
    const pending = ncPendingDestination;
    ncPendingDestination = null;
    ncChooseLaunchProject(pending);
  } else if (!ncRemote) loadNewConvProjects();
  else if (ncRemote.held) ncReconnect();
  else ncRouteProject();
  // Opening home needs fresh destinations. Repainting its heading on every
  // list update or project pick can use the picker’s current catalogs.
  refreshLaunchPicker?.();
  showBoardNotes();
  // These drafts use this computer's context, so they leave Amp for one run.
  if (ncPrefill !== null || ncPendingMeeting || ncPendingPlanContext) {
    ncResumeAmp = false;
    if (ncWholeRun) ncExitWholeRun();
  }
  let prefilled = false;
  if (ncPrefill !== null) {
    ncCloseRepeat();
    if (ncSelection?.designOpen) ncCloseDesignStep();
    prefilled = true;
    const prompt = $('nc-prompt');
    ncHome?.reset();
    if (!ncPendingPlanContext) setPromptPlanContext(null);
    if (ncMissingProject) { ncMissingProject = null; launchNotice(''); }
    ncSetFollowUp(ncPrefillFollowUp);
    prompt.value = ncPrefill;
    ncHome?.restore(ncPrefillHome);
    ncPrefillHome = null;
    ncPrefill = null;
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
  if (widgetDraftRequested) takeWidgetDraft();
  if (modelPickerRequested) {
    modelPickerRequested = false;
    queueMicrotask(async () => {
      (await loadingAssistant)?.edit(true);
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
  // Let a tap in the field open the software keyboard. Navigating here or
  // changing projects should leave the page at its normal scale and position.
  if (ncOnTouch()) return;
  ncFocusPromptNow();
  // The attachment client wraps a newly built textarea in a mutation microtask,
  // so restore the intended focus after that DOM move.
  queueMicrotask(() => $('nc-prompt')?.focus());
}
function hideNewConversation() {
  ncCloseRepeat();
  if (!$('new-view').hidden) hideBoardNotes();
  $('new-view').hidden = true;
  $('new-view').querySelector('.home-preview')?.close();
  selectSidebarLaptop(null);
}

// TESTABLE: configured project ordering for the new-conversation picker.
export function newConvProjectsByRecency(projects, repos) {
  const configured = new Set(Object.keys(repos || {}));
  return (Array.isArray(projects) ? projects : [])
    .filter(project => project.configured ?? configured.has(project.path))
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
let ncLaunchEffort = {};
let ncAgentAccounts = {};
let ncAgentAccountNames = {};
let ncLaunchCache = ncLaunchBackend();
try { localStorage.removeItem('orcNewConvTransport'); } catch {}
let ncAssistant = null;
let loadingAssistant;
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
  if (ncWholeRun || ncRemote) return true;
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
    top: root.querySelector('.nc-top'),
    quickActions: root.querySelector('.home-actions'),
    registerPromptLibrary: ncHome?.registerLibrary,
    tray: root.querySelector('.nc-tray'),
    bar: root.querySelector('.nc-startbar-config'),
    start: root.querySelector('#nc-start'),
    // One-off actions on the local draft don't select a start mode or send it.
    // Read at the point of use: the destination and accounts can change.
    draftLaunch() {
      if (!ncSelection || ncBusy || ncRemote || ncWholeRun || ncSelection.externalAgent || ncSelection.evals
          || !homeShowing() || $('nc-prompt').hasAttribute('data-private-report')) return null;
      return {
        controls: ncSelection.controlState,
        models: ncSelection.offeredModels,
        capabilities: ncLaunchEffort,
        choose: ncSelection.chooseForDraft,
      };
    },
    panels: root.querySelector('.nc-plugin-panels'),
    currentProject: ncCurrentProject,
    projectName: ncProjectName,
    projectSessions: ncProjectSessions,
    machineSessions: () => ncSessions(),
    allSessions: ncAllSessions,
    countedComputers: () => countedSidebar([], {}).computers.map(({ current }) => ({ current: Boolean(current), phrase: current ? thisComputerPhrase() : '' })),
    openSession: ncOpenSession,
    showSession: ({ id }) => showSidebarRow(id),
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
function ncUpdateHome(project = ncCurrentProject()) {
  if (!ncHome) return;
  const target = ncRemote?.project || ncRemote?.origin || ncMissingProject;
  const path = ncRemote || ncMissingProject ? target?.localPath : project;
  const repo = ncRemote || ncMissingProject || ncWholeRun ? '' : project;
  const copies = path || target?.launchKey ? ncProjectCopies({ path, launchKey: target?.launchKey }) : [];
  if (target && target === ncRemote?.project && !target.launchKey && target.checkoutKey) {
    copies.push({ computer: ncRemote.computer, project: target });
  }
  const linked = launchLaptops.some(item => !item.current && !item.connect);
  const paths = new Set();
  const addPath = path => { if (path) paths.add(normPath(path)); };
  addPath(path);
  addPath(path && settingsProjectForPath(path, ncProjects())?.checkoutPath);
  const selected = new Set(repo ? paths : []);
  for (const copy of copies) if (linked && copy.computer.current) {
    addPath(copy.project.path);
    addPath(copy.project.checkoutPath);
  }
  const local = runs.filter(row => !row.owner && !row.meta?.remote && !row.meta?.noProject
    && !isOrchestrationWorker(row.meta) && row.meta?.status !== 'cancelled' && paths.has(normPath(runProjectPath(row))));
  const remoteKey = ncRemote?.project && linkedId(ncRemote.computer.id, ncRemote.project.checkoutKey || ncRemote.project.launchKey);
  const gallery = path || (target && (ncLocalPath(target) || remoteKey || target.launchKey)) || '';
  const others = homeHistory(copies, gallery, () => { if (homeShowing()) ncUpdateHome(); });
  const source = thisComputer().name;
  const rows = linked || !repo ? [...local.map(row => ({ ...row, source: linked ? source : undefined,
    viewOnly: !selected.has(normPath(runProjectPath(row))) })), ...others] : local;
  ncHome.update({ repo, remote: Boolean(target || ncWholeRun), gallery, runs: rows });
  if (ncPendingHome && (project || ncAvailabilityKnown)) {
    const saved = ncPendingHome;
    ncPendingHome = null;
    ncHome.restore(saved);
  }
}

function ncRenderHeader(project = $('nc-project')?.value || '', { settled = ncAvailabilityKnown } = {}) {
  const name = $('nc-project-name');
  if (!name) return;
  if (ncWholeRun && ncWholeRepo() !== ncWholeRun.repo) {
    if (ncWholeOption() || !ncConfigCache || incomingDraft || ncProjectListPending()) ncCheckWholeRun();
    else {
      // Amp can't take this project. It comes back with one it can.
      ncResumeAmp = true;
      ncExitWholeRun();
    }
  }
  if (ncRemote) project = ncRemote.project?.name || ncRemote.origin?.name || '';
  else if (ncMissingProject) project = ncMissingProject.project;
  // Before /api/config answers, no project only means the list hasn't loaded;
  // the heading stays hidden until it has a name to ask about.
  if (!project && !settled) return;
  for (const { mount } of projectComposerExtensions.values()) mount?.update?.(ncRemote ? '' : project);
  refreshLaunchPicker?.({ local: true });
  const choosing = !project && (ncMissingProject || ncRemote?.origin);
  const adding = !project && !choosing && ncFirstProjectMissing();
  name.textContent = project ? (ncRemote || ncMissingProject ? project : ncProjectName(project)) : adding ? 'Add a project' : choosing ? 'Choose a project' : 'No project';
  name.title = name.textContent;
  $('nc-switch-project').title = adding ? 'Add project' : 'Switch project';
  // With No project there is nothing to build, so an unplaced composer asks
  // "What should Orc do?" on its own and leaves the switcher after it.
  $('nc-title').classList.toggle('unplaced', !project);
  ncUpdateHome(project);
  // Evals and Build & ship need a repository, so No project hides them.
  $('new-view')?.toggleAttribute('data-no-project', !project);
  $('nc-start').querySelector('[data-start-choice="ship"]').hidden = !project || ncChoiceHidden('ship');
  if (!project && ncSelection?.evals) ncSelection.setEvals(false);
}

// Sidebar transfers also have tickets, but must never suspend draft saves.
let incomingDraft = laptopArrival && location.hash === '#new' ? undefined : null;

// Only take the phone's one-shot transcript once Create has restored its own
// draft. Treat the words as typing, even when they end with “start run”.
let widgetDraftRequested = false;
if (phoneDraftBridge) window.orcOpenWidgetDraft = () => {
  widgetDraftRequested = true;
  orcOpenNewConversation();
};
async function takeWidgetDraft() {
  const prompt = $('nc-prompt');
  if (ncBusy || incomingDraft === undefined || prompt.readOnly) return;
  widgetDraftRequested = false;
  const text = await phoneDraftBridge.postMessage({ action: 'takeWidgetDraft' });
  if (!text) return;
  cancelDictation(prompt);
  prompt.value += (prompt.value && !prompt.value.endsWith('\n') ? '\n' : '') + text;
  prompt.dispatchEvent(new Event('input', { bubbles: true }));
  prompt.setSelectionRange(prompt.value.length, prompt.value.length);
  (await loadingAssistant)?.edit(true);
}

let refreshLaunchPicker;
let ncChooseComputer;
let followMachineSwitch = Boolean(window.orcLaptopArrival && !laptopArrival);
let awaitingSwitch = Boolean(laptopArrival);

// A switch can arrive before either the composer or the first linked computer list.
export function followCurrentComputer() {
  followMachineSwitch = true;
  selectSidebarLaptop(null);
  applyMachineSwitch();
}

function applyMachineSwitch() {
  if (!followMachineSwitch || !ncChooseComputer || !homeShowing() || ncBusy || incomingDraft !== null) return;
  const current = launchLaptops.find(item => item.current);
  if (!current) return;
  followMachineSwitch = false;
  ncChooseComputer(current);
}

laptopArrival?.then(payload => {
  if (awaitingSwitch && payload?.machineOnly && !payload.draft) followCurrentComputer();
});
let ncFallback = null;
let ncCheckingLocal = false;
function ncDestinationBlocked() {
  return incomingDraft || ncFallback || ncCheckingLocal || ncMissingProject || ncAwaitingAmp() || (ncRemote && !ncRemote.options) || $('nc-laptop-notice')?.hidden === false;
}

// While the chosen project has no usable copy on the chosen computer, the
// primary button and Enter do the step that gets one. Nothing can be sent
// before that, so a disabled Start would hide the way on.
function ncProjectStep() {
  if (ncWholeRun || ncFallback || incomingDraft || !(ncMissingProject || ncRemote?.missing) || !ncLaunchable()) return null;
  return ncRecovery() || null;
}

function launchNotice(message, { keepFallback = false } = {}) {
  if (!keepFallback) ncCloseFallback();
  if (!$('nc-laptop-notice')) {
    if (message) showToast(message);
    return;
  }
  $('nc-laptop-notice').hidden = !message;
  $('nc-laptop-missing').textContent = message;
  ncSyncComposer?.();
}

function ncReviewChoice(choice) {
  if (!ncFallback && !ncMissingProject && $('nc-laptop-notice')?.hidden) {
    launchNotice(`Your previous ${choice} isn’t available here. Check the new choice before sending.`);
  }
}

const ncReviewEffort = () => ncReviewChoice('effort');

// The project a draft was for has no copy here. It waits for another choice.
function ncShowMissingProject(missing) {
  ncMissingProject = missing;
  ncExplicitNoProject = false;
  launchNotice('');
  ncRenderHeader();
}

function ncBlockedLine() {
  if (!ncDestinationBlocked() || incomingDraft) return '';
  if (ncAwaitingAmp()) return 'Checking the saved destination…';
  if (ncFallback) return ncFallback.reason;
  if (ncCheckingLocal || ncMissingProject?.checking) return `Checking ${thisComputer().name}…`;
  if (ncMissingProject || ncRemote?.missing) return 'Choose a project to start this draft';
  if (ncRemote && !ncRemote.options) return `Connecting to ${ncRemote.computer.name}…`;
  return 'Check the choices before sending.';
}

// Only an authoritative, empty catalog can offer a clone. A failed read
// leaves the intended project and computer in place for Retry.
function ncRecovery() {
  if (ncFallback) return { reason: ncFallback.reason, label: 'Retry', run: ncRetryDestination };
  const pending = ncMissingProject || (ncRemote?.missing && ncRemote);
  if (!pending || pending.checking) return;
  const computer = ncRemote?.computer || thisComputer();
  const origin = ncDraftOrigin();
  const { matches, changed, legacy } = pending;
  const name = origin.name;
  if (matches?.length) return {
    reason: changed ? `The selected folder on ${computer.name} changed.` : `${computer.name} has ${matches.length} copies of ${name}.`,
    label: 'Choose folder', run: () => ncChooseFolder(computer, origin, matches),
  };
  const reason = !name ? `Run on ${computer.name}.`
    : legacy ? `Check which projects are available on ${computer.name}.`
      : `Orc couldn't find ${name} on ${computer.name}.`;
  const repo = typeof origin.githubRepo === 'string' && githubRepoName(origin.githubRepo);
  if (repo && !legacy && !changed) return {
    reason: `${reason} Clone it to start this draft.`, label: 'Clone from GitHub…',
    run: () => ncCloneRepo(computer, repo), clone: true,
  };
  return { reason, label: 'Choose project', run: () => window.orcOpenSwitchProjectPalette() };
}

function ncChooseFolder(computer, origin, matches) {
  const revision = ncPickRevision;
  window.orcOpenCheckoutPalette({ computer, origin, matches, current: () => revision === ncPickRevision && homeShowing(), choose(project) {
    if (revision === ncPickRevision && homeShowing()) ncChooseLaunchProject({ computer, project, manual: true });
  } });
}

window.orcComposerAdd = (computer, text, picked, github) => ncCloneRepo(computer, text, { repo: picked, data: github }, !picked);

function ncCloneRepo(computer, repo, github, search = false) {
  const revision = ncPickRevision;
  window.orcOpenAddProject(repo, search ? null : github?.repo || { name: repo }, github?.data, { computer }, (body, picked) => {
    if (revision !== ncPickRevision || ncBusy || !homeShowing()) return;
    const target = body.computer || thisComputer();
    if (body.matches) {
      const origin = { name: picked.name.split('/')[1], githubRepo: picked.name };
      if (body.computer) return ncChooseFolder(target, origin, body.matches);
      return ncChooseLaunchProject({ computer: target, origin, manual: true });
    }
    const project = body.computer ? body.project : { ...body.project, path: body.key };
    ncChooseLaunchProject({ computer: target, project, manual: true, remember: true });
    ncFocusPrompt();
  });
}

// This computer's one copy of a project another computer lists.
function ncLocalPath(project) {
  const matches = ncProjectsCache.filter(item => project?.launchKey && item.launchKey === project.launchKey);
  return matches.length === 1 ? matches[0].path : '';
}

// A whole-run destination overlays the computer draft. Its controls never
// write to launch settings or change which computer owns the draft.
let ncWholeRun = null;
let ncConfirmation;
// { controller, message, failed } while the destination signs in, then why it could not.
let ncWholeSignIn = null;

function ncWholeRepo() {
  if (ncMissingProject || ncRemote?.missing || ncRemote?.failed || ncProjectsLoadFailed) return null;
  if (!ncRemote) return ncCurrentProject();
  const project = ncRemote.project || ncRemote.origin;
  return project ? ncLocalPath(project) || null : '';
}

function ncWholeOption() {
  const cloud = cloudHarness();
  const repo = ncWholeRepo();
  if (!cloud || !ncConfigCache || incomingDraft || ncProjectListPending()) return null;
  const item = launchDestination(cloud.id);
  if (!item) return null;
  if (repo === null) return cloudProjects(cloud, ncConfigCache) === 'all' ? item : null;
  if (!repo && Array.isArray(ncConfigCache[cloud.cloud.githubOwnersConfig])) return null;
  const { offered, reason } = projectCloudAvailability(ncConfigCache, ncProjectsCache, repo);
  return offered && !reason ? item : null;
}

function ncWholeBlocker() {
  if (ncWholeRepo() === null) return 'Choose a matching project on this computer or choose No project.';
  if (ncWholeRun.item !== ncWholeOption()) return 'This destination is unavailable. Choose another project.';
  if (ncWholeRepo() !== ncWholeRun.repo) return 'The project changed. Choose the destination again.';
  const prompt = $('nc-prompt');
  if (ncLocalContext(prompt, true)) return 'Remove the context tied to this computer before sending.';
  if (/^\s*(\/|\$orc(?:[:\-]|\s|$))/.test(prompt.value)) return 'Write a prompt without an Orc command.';
  return ncWholeRun.error || '';
}

function ncExitWholeRun() {
  ncWholeRun = null;
  ncStopWholeSignIn();
  $('new-view').removeAttribute('data-whole-run');
  ncUpdateHome();
  $('nc-whole-controls').hidden = true;
  ncLaunchResolved();
  ncSkillInvocation?.refresh();
  refreshLaunchPicker?.();
  ncSyncComposer?.();
}

function ncChooseWholeRun(item, saved = null) {
  const cloud = cloudHarness();
  if (!cloud || ncWholeOption() !== item) return ncSyncComposer();
  if (ncWholeRun?.item === item) return ncCheckWholeRun();
  const { agent, model, effort, fast } = saved || ncSelection.value;
  const mode = saved ? cloud.modes.find(row => row.id === saved.mode) : cloudModeForSelection(cloud, agent, model);
  ncResumeAmp = false;
  // Amp offers Fast on Codex models, but has no Ultrafast tier.
  ncWholeRun = { item, cloud, fast: Boolean(fast), effortPicked: Boolean(saved?.effortPicked) };
  ncLaunchResolved();
  ncSkillInvocation?.refresh();
  $('new-view').setAttribute('data-whole-run', '');
  ncUpdateHome();
  $('nc-whole-controls').hidden = false;
  refreshLaunchPicker({ local: true });
  ncSetWholeMode(mode || cloud.modes[0], effort, !mode ? 'model' : saved?.fallback);
}

// Amp stays the choice after a send or a reload. Text typed for a computer stays there.
function ncResumeWholeRun() {
  const item = ncAmpChoice && (ncResumeAmp || ncDraftEmpty()) && ncWholeOption();
  if (!item || item.id !== ncAmpChoice.id) return false;
  ncChooseWholeRun(item, ncAmpChoice);
  return true;
}

// A reloaded window knows the choice before the plugin that can take the run.
// Sending then would start it on a computer instead.
function ncAwaitingAmp() {
  return Boolean(ncAmpChoice && ncResumeAmp && !ncWholeRun && !(ncConfigCache && appPluginsSettled()));
}

function ncSetWholeMode(mode, effort, fallback = null) {
  const { cloud } = ncWholeRun;
  const models = {};
  for (const row of cloud.modes) (models[row.agent] ??= []).push([row.model, row.label]);
  const options = Object.keys(models).map(agent => [agent, agent === 'claude' ? 'Claude' : 'Codex']);
  const { agent, model } = mode;
  $('nc-whole-model').selection = { agent, model, catalogue: { options, models, presets: [] } };
  const levels = cloud.effortLevels;
  $('nc-whole-effort').selection = { agent, model, effort: levels.includes(effort) ? effort : 'high', effortLevels: levels };
  ncWholeRun.mode = mode.id;
  ncWholeRun.fallback = fallback || (effort && !levels.includes(effort) ? 'effort' : null);
  ncCheckWholeRun();
}

const ncWholeMode = () => ncWholeRun.cloud.modes.find(row => row.id === ncWholeRun.mode);
function ncWholeSpeed() {
  const mode = ncWholeMode();
  return {
    offered: launchTakesFast(mode),
    fast: defaultsToFast(mode?.agent) ? ncWholeRun.fastOnce ?? true : ncWholeRun.fast,
  };
}

async function ncCheckWholeRun() {
  const { item } = ncWholeRun;
  const repo = ncWholeRepo();
  const fastToggle = $('nc-whole-fast');
  const { offered, fast } = ncWholeSpeed();
  fastToggle.checked = fast;
  fastToggle.hidden = fastToggle.closest('.newconv-field').hidden = !offered;
  const selection = { repo, model: ncWholeRun.mode, effort: $('nc-whole-effort').value,
    ...offered && fast && { fast: true } };
  ncSetAmpChoice({ id: item.id, name: item.name, mode: selection.model, effort: selection.effort,
    fast: ncWholeRun.fast, ...ncWholeRun.fallback && { fallback: ncWholeRun.fallback, effortPicked: ncWholeRun.effortPicked } });
  $('nc-whole-model').setup = { effort: selection.effort, fast: Boolean(selection.fast) };
  const draft = ncWholeRun = { ...ncWholeRun, repo, selection, scope: '', error: '', signedOut: false };
  ncLaunchResolved();
  ncSyncComposer();
  if (repo === null || item !== ncWholeOption()) return;
  try {
    draft.scope = await item.check(selection);
  } catch (error) {
    ncWholeRefused(draft, error);
  }
  if (draft === ncWholeRun) ncSyncComposer();
}

function ncWholeRefused(draft, error) {
  const signedOut = Boolean(error.signedOut && draft.item.signIn);
  Object.assign(draft, { scope: '', signedOut, error: signedOut ? `Sign in to send this run to ${draft.item.name}.` : error.message });
}

function ncStopWholeSignIn() {
  ncWholeSignIn?.controller.abort();
  ncWholeSignIn = null;
}

// The draft waits here while its destination signs in. It is sent only when
// the user presses Send.
async function ncSignInWholeRun() {
  const waiting = ncWholeSignIn && !ncWholeSignIn.failed;
  ncStopWholeSignIn();
  if (waiting || !ncWholeRun?.signedOut) return ncSyncComposer();
  const { item } = ncWholeRun;
  const progress = ncWholeSignIn = { controller: new AbortController(), message: 'Checking sign-in…' };
  const { signal } = progress.controller;
  const report = message => {
    if (signal.aborted) return;
    progress.message = message;
    ncSyncComposer();
  };
  ncSyncComposer();
  try {
    await item.signIn(signal, report);
    if (signal.aborted) return;
    const focused = $('nc-status').contains(document.activeElement);
    ncWholeSignIn = null;
    await ncCheckWholeRun();
    if (focused) $('nc-prompt').focus();
  } catch (error) {
    progress.failed = true;
    report(error.message || 'Could not check sign-in. Try again.');
  }
}

function ncWholeSignInHtml(item) {
  const waiting = ncWholeSignIn && !ncWholeSignIn.failed;
  return `${esc(ncWholeSignIn?.message || ncWholeRun.error)} <button type="button" class="nc-setup-link" data-whole-sign-in="">${
    waiting ? 'Cancel' : `Sign in with ${esc(item.name)}`}</button>`;
}

function ncWholeIntent(send, status) {
  const { item, scope, fallback } = ncWholeRun;
  const correction = fallback ? 'Your previous choice isn’t available. Check the model and effort before sending.' : '';
  const label = ncBusy ? 'Sending…' : 'Send to ' + item.name;
  if (send.textContent !== label) send.textContent = label;
  $('nc-start-now').hidden = true;
  $('nc-start').toggleAttribute('data-no-choice', true);
  $('nc-start').disabled = true;
  if (status.classList.contains('error') || status.classList.contains('launching')) return;
  ncShowStatusSurface();
  const blocker = ncWholeBlocker();
  const lead = ncOnTouch() ? '' : `Enter to send to ${item.name}`;
  const line = blocker || (ncBusy ? `Sending to ${item.name}…` : !scope ? `Checking ${item.name}…` : '');
  const hint = [correction, item.hint].filter(Boolean).join(' ');
  status.classList.toggle('blocked', Boolean(blocker));
  status.classList.toggle('keys', Boolean(lead));
  const signIn = ncWholeRun.signedOut && blocker === ncWholeRun.error;
  const html = signIn ? ncWholeSignInHtml(item) : line ? esc(line) : (lead ? `<span class="nc-whole-key"><strong>${esc(lead)}</strong> — </span>` : '') + esc(hint);
  if (status.innerHTML === html) return;
  const focused = status.contains(document.activeElement);
  status.innerHTML = html;
  if (focused) status.querySelector('[data-whole-sign-in]')?.focus();
}

async function ncSendWholeRun() {
  const draft = ncWholeRun;
  if (!draft.scope || ncWholeBlocker()) return;
  const prompt = $('nc-prompt');
  ncLaunchResolved();
  ncSetBusy(true);
  $('nc-whole-controls').inert = true;
  try {
    if (canFinishDictation(prompt) && !await finishDictation(prompt)) return;
    const submitted = prompt.value;
    if (await window.orcWaitForAttachments?.(prompt) === false) throw new Error('Check the attachments and try again.');
    if (prompt.value !== submitted) throw new Error('The prompt changed. Check it before sending.');
    if (ncWholeRun !== draft || ncWholeBlocker() || !prompt.value.trim()) return;
    const material = ncDraftMaterial();
    const portable = await portablePrompt(draft, material.text, ncSkillInvocation, ncFollowUp);
    if (ncWholeRun !== draft || ncWholeBlocker() || JSON.stringify(material) !== JSON.stringify(ncDraftMaterial())) return;
    const text = material.text.trim() + portable.context;
    const body = { ...draft.selection, scope: draft.scope, attachments: material.attachments,
      prompt: window.orcAppendAttachmentReferences?.(text, prompt) ?? text };
    const key = JSON.stringify(body);
    if (draft.attempt?.key !== key) draft.attempt = { key, requestId: newRequestId() };
    const receipt = await draft.item.send({ ...body, requestId: draft.attempt.requestId });
    noteSent(portable.marker, receipt.url);
    delete draft.portable;
    if (ncWholeRun !== draft || draft.item !== ncWholeOption()) return;
    if (JSON.stringify(material) === JSON.stringify(ncDraftMaterial())) {
      ncClearSubmittedDraft(prompt);
      delete ncWholeRun.fastOnce;
      ncCheckWholeRun();
    }
    const status = ncShowStatusSurface();
    status.classList.remove('error');
    status.classList.add('launching');
    ncConfirmation = new AbortController();
    status.replaceChildren(...draft.item.confirmation(receipt, ncConfirmation.signal));
    clearTimeout(ncLaunchTimer);
    ncLaunchTimer = setTimeout(ncLaunchResolved, NC_LAUNCH_NOTICE_MS);
  } catch (error) {
    if (ncWholeRun !== draft) return;
    if (error.signedOut) ncWholeRefused(draft, error);
    else ncLaunchFailed(error.message);
  } finally {
    $('nc-whole-controls').inert = false;
    ncSetBusy(false);
  }
}

function ncProjectCopies({ path, launchKey }) {
  const current = launchLaptops.find(item => item.current);
  const local = ncProjectsCache.map(project => ({ ...project, name: ncProjectName(project.path) }));
  if (current) return launchProjectCopies(local, current, { path, launchKey });
  const project = local.find(item => path ? item.path === path : launchKey && item.launchKey === launchKey);
  return project ? [{ computer: thisComputer(), project }] : [];
}

function ncPickerCopies() {
  const path = ncCurrentProject() || ncRemote?.origin?.localPath;
  const launchKey = (ncRemote?.project || ncRemote?.origin)?.launchKey;
  if (!path && !launchKey) {
    if (ncRemote?.project) return [{ computer: ncRemote.computer, project: ncRemote.project }];
    if (!ncRemote || ncRemote.origin) return [];
    return [{ computer: thisComputer(), noProject: true }];
  }
  const copies = ncProjectCopies({ path, launchKey });
  if (ncRemote?.project && !copies.some(copy => copy.computer.id === ncRemote.computer.id)) {
    copies.push({ computer: ncRemote.computer, project: ncRemote.project });
  }
  return launchLaptops.length ? computerCopies(copies) : copies;
}

function ncAskFallback(reason) {
  launchNotice('', { keepFallback: true });
  ncFallback = { reason };
  ncSyncComposer?.();
}

function ncCloseFallback() {
  if (!ncFallback) return;
  ncFallback = null;
  refreshLaunchPicker?.();
  ncSyncComposer?.();
}

// A resolved draft stays put, even if another computer starts advertising newer runs.
function ncRouteProject() {
  if (!newConvInited || !homeShowing() || ncBusy || launchAttempts.pending || ncWholeRun || ncMissingProject
      || incomingDraft || !ncSelection || ncSelection.externalAgent || ncLocalContext($('nc-prompt'))) return;
  if (ncResumeWholeRun()) return;
  if (ncRemote) {
    if (!ncRemote.held && !ncFallback && !ncRemote.missing
        && !launchLaptops.some(item => item.id === ncRemote.computer.id && !item.asleep)) {
      ncAskFallback(`Couldn’t reach ${ncRemote.computer.name}.`);
    }
    return;
  }
  if (ncManualComputer || ncProjectListPending() || ncProjectsLoadFailed) return;
  const path = ncCurrentProject();
  if (!path && !ncExplicitNoProject) return;
  const choice = launchComputer(ncProjectsCache);
  if (!choice) return;
  const computer = launchLaptops.find(item => item.id === choice.id);
  if (computer?.current || (!computer && choice.id === 'self')) return;
  const origin = ncDraftOrigin();
  if (!computer) {
    ncHoldDestination({ computer: choice, origin });
    ncReconnect();
    return;
  }
  ncChooseLaunchProject({ computer, origin, noProject: !path });
}

function ncRetryDestination() {
  if (!ncRemote) {
    if (ncMissingProject) ncChooseLaunchProject({ computer: thisComputer(), origin: ncDraftOrigin(), manual: true, retrying: true });
    return;
  }
  if (ncRemote.held) {
    ncCloseFallback();
    return ncReconnect();
  }
  const computer = launchLaptops.find(item => item.id === ncRemote.computer.id) || ncRemote.computer;
  ncChooseLaunchProject({ ...ncRemote, computer, retrying: true, noProject: !ncRemote.origin && !ncRemote.project });
}

// Go back to the computer the draft was for when the page closed.
async function ncReconnect() {
  const pending = ncRemote;
  const current = () => ncRemote === pending && homeShowing();
  const linked = waitForLaunchLaptops({ onTimeout() {
    if (current()) ncAskFallback(`Couldn’t reach ${pending.computer.name}.`);
  } });
  await Promise.all([ncFetchProjects().catch(() => {}), linked]);
  if (!current()) return;
  const { project, origin } = pending;
  const computer = launchLaptops.find(item => item.id === pending.computer.id) || pending.computer;
  ncChooseLaunchProject({ computer, project, origin, noProject: !project && !origin, restored: true, manual: ncManualComputer });
}

// An older Orc saved a pick as "project on computer".
function ncRecoverNamedPick(missing) {
  if (ncMissingProject !== missing) return;
  const pick = namedPick(missing, launchLaptops);
  if (!pick) return ncShowMissingProject(missing);
  ncMissingProject = null;
  launchNotice('');
  ncHoldDestination(pick);
  ncReconnect();
}

// Show a saved pick at once. Sending waits until its computer answers.
function ncHoldDestination({ computer, project = null, origin = null, wanted = null }) {
  ncRemote = { computer, project, origin, wanted, held: true };
  ncRenderHeader('', { settled: true });
  refreshLaunchPicker?.();
  ncSyncComposer?.();
}

function cloneForComposer(repo, launchKey, missingAgent = false) {
  launchNotice(`Finish cloning ${repo} or choose another project before sending.`);
  window.orcOpenAddProject(repo, { name: repo }, null, { launchKey, missingAgent });
}

function ncReturnLocal() {
  ncManualComputer = false;
  if (!ncRemote) return;
  ncRemote = null;
  selectSidebarLaptop(null);
  ncSelection?.setDestination(null);
  ncSelection?.refresh(ncLaunchEffort, ncAgentAccounts, ncAgentAccountNames);
  launchNotice('');
  refreshLaunchPicker?.();
}

// Run on sends a snapshot. Moving the window itself still needs the original
// computer to own the follow-up and record the confirmed destination.
function ncLocalContext(prompt, portable = false) {
  return prompt.hasAttribute('data-private-report') || promptTickets().length || promptMeeting()
    || promptPlanContext() || (!portable && ncFollowUp) || ncHome?.material;
}

// Only the explicit computer switch takes the visible composer along.
export async function withSwitchDraft(computer, remote, leave) {
  const prompt = $('nc-prompt');
  if (!prompt || !homeShowing()) return leave();
  if (ncBusy || incomingDraft || prompt.readOnly) return;
  ncSetBusy(true);
  try {
    if (canFinishDictation(prompt) && !await finishDictation(prompt)) return;
    prompt.readOnly = true;
    if (await window.orcWaitForAttachments?.(prompt) === false || window.orcTextareaUploading?.(prompt)) {
      throw new Error('Check the attachments before switching computers. Your draft is here.');
    }
    if (!homeShowing() || !prompt.isConnected) return;
    const material = ncDraftMaterial();
    if (ncDraftEmpty(material) && !ncLocalContext(prompt)) return leave();
    if (remote || ncLocalContext(prompt)) {
      if (await confirmChange({
        heading: 'Leave this draft here?',
        text: remote ? 'Remote connections can’t take your draft to ' + computer.name + '.'
          : 'This draft uses context that only works on this computer.',
        ok: 'Switch without draft',
      })) return leave();
      return;
    }
    const { text, attachments } = material;
    const origin = ncDraftOrigin();
    await leave({
      draft: { text, attachments }, revisions: ncDepartingRevisions(),
      project: origin?.name || ncProjectName(origin?.path || ''), launchKey: origin?.launchKey,
      githubRepo: typeof origin?.githubRepo === 'string' ? githubRepoName(origin.githubRepo) || undefined : undefined,
      machineOnly: true, choice: ncSelection.settings,
    });
  } finally {
    prompt.readOnly = false;
    ncSetBusy(false);
  }
}

function ncDraftOrigin() {
  if (ncRemote) return ncRemote.project || ncRemote.origin;
  if (ncMissingProject) {
    const { project: name, launchKey, githubRepo } = ncMissingProject;
    return { name, launchKey, githubRepo };
  }
  const path = ncCurrentProject();
  const row = ncProjectsCache.find(p => p.path === path);
  return path ? { ...pickedProject(row), name: ncProjectName(path), localPath: path } : null;
}

// A folder choice is meaningful only for this origin on this computer.
let ncPickRevision = 0;
function ncFolderKey(computer, origin) {
  const slug = typeof origin.githubRepo === 'string' && githubRepoName(origin.githubRepo).toLowerCase();
  return JSON.stringify([computer.id, slug || origin.launchKey]);
}

window.orcComposerTarget = () => homeShowing() ? ncRemote?.computer || (ncManualComputer ? thisComputer() : null) : null;
window.orcPickComposerRepo = (repo, github, computer = thisComputer(), remember = false) => {
  const slug = githubRepoName(repo.name);
  if (!slug) return;
  return ncChooseLaunchProject({ computer, origin: { name: slug.split('/')[1], githubRepo: slug }, github: { data: github, repo }, manual: true, remember });
};

// Restore only what the draft brought along. Speed, accounts and saved defaults
// belong to the computer. An unavailable model needs review before sending.
function ncApplyComputerChoice(choice) {
  if (!choice) return;
  const { agent, model, effort } = choice;
  const current = ncSelection.value;
  if (agent !== current.agent || model !== current.model) {
    if (!ncSelection.offeredModels.some(row => row.agent === agent && row.model === model)) return 'model';
    ncSelection.restore({ agent, model, ...effort && { effort } });
  } else if (effort && effort !== current.effort) {
    ncSelection.restore({ effort });
  }
  if (effort && effort !== ncSelection.value.effort) return 'effort';
}

function ncWantedFromAmp(choice) {
  // The linked computer may offer a model this computer cannot display.
  const previousAgent = ncSelection.value.agent;
  if (ncApplyComputerChoice(choice)) return { choices: choice, modelPicked: true };
  const choices = ncComparableChoices();
  // Changing agent on Amp never selected this computer's billing account.
  if (previousAgent !== choice.agent) delete choices.account;
  return { choices, preset: ncSelection.presetSnapshot, modelPicked: true };
}

function ncChangeComputer(computer, modelChoice = null) {
  const noProject = ncRemote ? !ncRemote.origin && !ncRemote.project : ncExplicitNoProject;
  if (computer.current && ncRemote && !modelChoice) {
    const wanted = ncWantedChoices();
    if (wanted.modelPicked && !wanted.preset) modelChoice = wanted.choices;
  }
  return ncChooseLaunchProject({ computer, origin: ncDraftOrigin(), noProject, manual: true, switching: true, modelChoice });
}

function ncOfferRecovery(destination, github, switching) {
  if (!homeShowing() || switching) return;
  if (destination.matches?.length) ncRecovery()?.run();
  else if (github !== undefined && ncRecovery()?.clone) ncCloneRepo(ncRemote?.computer || thisComputer(), ncDraftOrigin().githubRepo, github);
}

function ncComparableChoices() {
  return { ...ncSelection.settings, account: ncSelection.account, permission: ncSelection.permissionMode,
    evals: ncSelection.evals ? JSON.stringify(ncSelection.evalsSetup) : null,
    design: ncSelection.design ? JSON.stringify(ncSelection.designConfig) : null, timeLimitHours: ncSelection.timeLimitHours };
}

function ncRememberComputer(computer) {
  rememberLaunchComputer(computer);
  selectSidebarLaptop(computer);
}

// The model, effort and other choices this draft should start with. Until its
// computer answers, the controls still show this computer's own.
function ncWantedChoices() {
  return (ncRemote && !ncRemote.options && ncRemote.wanted)
    || { choices: ncComparableChoices(), preset: ncSelection.presetSnapshot, ...ncRemote?.modelPicked && { modelPicked: true } };
}

// `remember` is for a computer the person named, so later drafts start there too.
export async function ncChooseLaunchProject({ computer, project, key, cloneRepo, origin: named, github,
    noProject = false, retrying = false, restored = false, manual = false, switching = false, chooseFolder = false, remember = false, modelChoice = null }) {
  if (ncBusy) return;
  computer ||= thisComputer();
  const origin = named || ncDraftOrigin() || { name: '' };
  const exact = project?.checkoutKey;
  if (exact && (project.launchKey || project.githubRepo)) ncChosenFolders.set(ncFolderKey(computer, project), exact);
  if (noProject) ncChosenFolders.clear();
  const expected = chooseFolder ? undefined : ncChosenFolders.get(ncFolderKey(computer, origin));
  if (computer.current) {
    if (remember) ncRememberComputer(computer);
    if (cloneRepo) return cloneForComposer(cloneRepo, key);
    if (project || noProject) {
      ncSwitchProject(project?.path || '', key || exact || project?.launchKey, { manual });
      const review = ncApplyComputerChoice(modelChoice);
      if (review) ncReviewChoice(review);
      return;
    }
    ++ncPickRevision;
    ncReturnLocal();
    ncLocalPick = null;
    ncManualComputer = manual;
    newConvPendingProject = '';
    delete $('nc-prompt').dataset.launchKey;
    ncCheckingLocal = false;
    const review = modelChoice ? ncApplyComputerChoice(modelChoice) : ncSelection.destinationReview.find(key => key === 'effort');
    const pending = { project: origin.name, launchKey: origin.launchKey, githubRepo: origin.githubRepo,
      expected, checking: true, review };
    ncShowMissingProject(pending);
    await loadNewConvProjects();
    if (ncMissingProject === pending && !ncFallback) ncOfferRecovery(pending, github, switching || retrying);
    return;
  }
  if (!newConvInited || !homeShowing()) {
    ncPendingDestination = { computer, project, key, origin: named, noProject, restored, manual, chooseFolder, remember, github };
    location.hash = 'new';
    return;
  }
  const prompt = $('nc-prompt');
  if (ncLocalContext(prompt, true)) {
    showToast('This draft includes context tied to this computer. Remove it before switching.');
    return;
  }
  if (remember) ncRememberComputer(computer);
  const wanted = modelChoice ? ncWantedFromAmp(modelChoice) : ncRemote && !ncRemote.options ? ncRemote.wanted : null;
  ++ncPickRevision;
  const destination = { computer, project, origin: project || noProject ? null : origin, restored, wanted, expected,
    modelPicked: Boolean(wanted?.modelPicked || ncRemote?.modelPicked) };
  ncCloseRepeat();
  ncMissingProject = null;
  ncManualComputer = manual || (retrying && ncManualComputer);
  ncRemote = destination;
  ncLocalPick = null;
  ncCheckingLocal = false;
  ++ncProjectsLoadGeneration;
  ncLaunchResolved();
  ncRenderHeader('', { settled: true });
  ncSkillInvocation?.refresh();
  if (computer.asleep || !computer.href || (!retrying && launchCatalogState(computer.id)?.offline)) {
    return ncAskFallback(computer.asleep ? `${computer.name} is asleep.` : `Couldn’t reach ${computer.name}.`);
  }
  launchNotice('');
  try {
    const options = await loadDestination(destination);
    if (ncRemote !== destination) return;
    if (!options) {
      ncRenderHeader('', { settled: true });
      ncSyncComposer?.();
      ncOfferRecovery(destination, github, switching || retrying || restored);
      return;
    }
    // Controls stay editable while the computer answers.
    const { choices: previous, preset: carriedPreset } = ncWantedChoices();
    destination.options = options;
    ncSelection.setDestination(options, previous, carriedPreset);
    ncRenderHeader('', { settled: true });
    const next = ncComparableChoices();
    const changed = Object.keys(previous).filter(k => previous[k] && previous[k] !== next[k]
      && !(k === 'effort' && ncSelection.restoredEffort))
      .map(key => ({ timeLimitHours: 'time limit', evals: 'Evals', design: 'Design' })[key] || key);
    if (changed.includes('agent') || changed.includes('model')) destination.modelPicked = false;
    for (const item of ncSelection.destinationReview || []) {
      if (!changed.includes(item)) changed.push(item);
    }
    launchNotice(changed.length ? `Your previous ${changed.join(', ')} choice isn’t available on ${computer.name}. Check the new choices before sending.` : '');
    if (!switching && !restored && homeShowing() && !prompt.matches(':focus')
        && (document.activeElement === document.body || document.activeElement === $('nc-switch-project'))) ncFocusPrompt();
  } catch (error) {
    if (ncRemote !== destination) return;
    destination.failed = true;
    ncAskFallback(error.message === 'Unavailable' ? `Couldn’t reach ${computer.name}.` : error.message);
  }
}
let ncPendingDestination = null;
document.addEventListener('orc:launch-laptops', applyMachineSwitch);
document.addEventListener('orc:launch-laptops', ncRouteProject);
document.addEventListener('orc:launch-catalogs', event => {
  const { id, result } = event.detail || {};
  const selected = ncRemote?.project;
  if (selected?.checkoutKey && ncRemote.computer.id === id) {
    const row = result?.rows?.find(item => item.checkoutKey === selected.checkoutKey);
    if (row?.name && row.name !== selected.name) {
      ncRemote.project = { ...selected, name: row.name };
      ncRenderHeader();
    }
  }
  ncRouteProject();
});
window.addEventListener('orc-plugins-changed', () => ncSyncComposer?.());
// A parked Mac page or a history restore can return without rebuilding Home.
window.addEventListener('orc-computer', ncRetireMovedDraft);
window.addEventListener('pageshow', event => { if (event.persisted) ncRetireMovedDraft(); });

function matchesLaunchKey(project, key) {
  return key && (project.launchKey === key || project.checkoutKey === key);
}

function matchLaunchLaptop(projects, { project, launchKey, githubRepo, choice = {}, cloneRepo, machineOnly }) {
  const { matches } = checkoutChoice(projects, { launchKey, githubRepo });
  const match = matches.length === 1 && matches[0];
  newConvPendingProject = match ? match.path : '';
  ncMissingProject = null;
  ncExplicitNoProject = Boolean(machineOnly && !project);
  if (match) $('nc-prompt').dataset.launchKey = match.checkoutKey || launchKey;
  if (machineOnly) ncManualComputer = true;
  if (ncAgents().includes(choice.agent)) ncSelection.restore(choice);
  if (!match && cloneRepo && !matches.length) {
    cloneForComposer(cloneRepo, launchKey, choice.agent && ncSelection.value.agent !== choice.agent);
    return;
  }
  const agent = choice.agent && ncSelection.value.agent !== choice.agent ? `${choice.agent} isn’t available here.` : '';
  if (!match && !ncExplicitNoProject) {
    ncShowMissingProject({ project: ncProjectName(project) || 'the project', launchKey, githubRepo, matches });
  }
  if (agent) launchNotice(`${agent} Check the agent before sending.`);
}

function buildNewConversation(view, presetAgent, { restorePick = true } = {}) {
  view.innerHTML = `
    <div class="nc-fireflies" aria-hidden="true"></div>
    <div class="nc-mist" aria-hidden="true"></div>
    <div class="nc-scroll">
    <div class="newconv">
      <div class="nc-top"></div>
      <div class="nc-startbar">
        <div class="nc-destination">
          ${runOnMenuHtml('nc-laptop')}
        </div>
        <h2 id="nc-title" class="nc-title" tabindex="-1">What should <span class="nc-title-in">we build in</span><span class="nc-title-unplaced">Orc do?</span> <button type="button" id="nc-switch-project" class="nc-project-switch" title="Switch project"><span id="nc-project-name"></span></button><span class="nc-title-in">?</span></h2>
        <div class="nc-assistant"></div>
        ${promptComposerHtml({ id: 'nc-prompt', rows: 4, placeholder: 'Describe the task…', footer: `
            <div class="nc-startbar-config">
              <div class="newconv-field nc-startbar-model">
                <orc-model-picker id="nc-model" presets>
                  <div slot="foot" class="newconv-field nc-startbar-time-limit" hidden>
                    ${timeLimitMenuHtml('nc')}
                  </div>
                  <div slot="foot" class="newconv-field">
                    <orc-fast-toggle id="nc-fast" named></orc-fast-toggle>
                  </div>
                  <div slot="foot" class="newconv-field">
                    <orc-permission-toggle id="nc-permission"></orc-permission-toggle>
                  </div>
                  <div slot="foot" class="newconv-field">
                    <orc-cloud-toggle id="nc-cloud"></orc-cloud-toggle>
                  </div>
                  <div slot="foot" class="newconv-field" hidden>
                    <orc-account-toggle id="nc-account" named></orc-account-toggle>
                  </div>
                </orc-model-picker>
              </div>
              ${effortFieldHtml('nc-effort')}
            </div>
            <div class="nc-startbar-config" id="nc-whole-controls" hidden>
              <div class="newconv-field nc-startbar-model">
                <orc-model-picker id="nc-whole-model">
                  <div slot="foot" class="newconv-field nc-startbar-fast"><orc-fast-toggle id="nc-whole-fast" named></orc-fast-toggle></div>
                </orc-model-picker>
              </div>
              ${effortFieldHtml('nc-whole-effort')}
            </div>
            <span class="nc-actions">
              <orc-icon-button id="nc-attach" label="${ATTACH_LABEL}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l8.6-8.6a3.7 3.7 0 0 1 5.2 5.2l-8.6 8.6a1.8 1.8 0 0 1-2.6-2.6l7.9-7.9"/></svg></orc-icon-button>
              <input id="nc-attach-input" type="file" multiple hidden>
              <orc-button id="nc-start-now" size="compact" variant="ghost" title="Start this run now, beside the runs in the queue" hidden>Start now</orc-button>
              <orc-split-button id="nc-start" size="compact" label="What Enter starts" menu-label="Choose what Enter starts">
                <orc-button id="nc-send" size="compact" disabled>${START_LABELS.build}</orc-button>
                ${START_CHOICES.map(choice => `${startChoiceHtml(choice)}${choice.pastedPr ? '<div slot="menu" role="separator" class="nc-start-sep" hidden></div>' : ''}`).join('')}
              </orc-split-button>
            </span>
          ` })}
        <div class="nc-tray">
        <div id="nc-laptop-notice" role="status" hidden>
          <span id="nc-laptop-missing"></span>
          <button type="button" class="settings-btn-inline" id="nc-laptop-accept">Use current choices</button>
        </div>
          <span class="nc-repeat-hint" role="status"></span>
          <span id="nc-effort-notice" class="nc-status" role="status" hidden></span>
          <span id="nc-cli-notice" class="nc-status error" role="status" hidden></span>
          <span id="nc-status" class="nc-status keys" role="status" aria-live="polite" aria-atomic="true"><strong>Enter to build</strong> — ${NC_START_INTENTS.build.line}</span>
          <details id="nc-ship-preview" class="nc-ship-preview" hidden><summary id="nc-ship-preview-summary" aria-live="polite"></summary><p class="nc-ship-preview-more"></p></details>
          <span id="nc-newline-hint" class="nc-newline-hint">Shift+Enter for a new line</span>
        </div>
      </div>
      <div class="nc-plugin-panels"></div>
      ${evalsPanelHtml}
    </div>
    </div>
    <div class="nc-project-state" hidden>
      <orc-select id="nc-project" label="Project" searchable></orc-select>
    </div>`;
  ncHome = mountHomePrompt(view, {
    changed: () => ncSyncComposer?.(),
    edit: () => ncAssistant?.edit(true),
    getWorking: () => ncAllSessions({ workingOnly: true }),
  });
  for (const type of ['orc:launch-catalogs', 'orc:launch-laptops', 'orc:linked-runs', 'orc:sidebar-laptop', 'orc:runs']) {
    document.addEventListener(type, () => { if (homeShowing()) ncUpdateHome(); });
  }
  for (const extension of projectComposerExtensions.values()) mountProjectComposer(extension, view);
  // Both pickers feed the same project selection for tickets and launches.
  $('nc-switch-project').addEventListener('click', async () => {
    // Only an empty machine needs the first link response to decide whether
    // to open Add project. An open switcher takes linked results as they arrive.
    if (ncNoProjects() && !ncMissingProject) await waitForLaunchLaptops();
    if (view.hidden || ncBusy) return;
    if (ncNoProjects() && !ncMissingProject && !hasLinkedLaunchLaptops()) window.orcOpenAddProject?.();
    else window.orcOpenSwitchProjectPalette?.();
  });
  window.dispatchEvent(new CustomEvent('orc-newconv-ready', { detail: { root: view } }));
  ncSelection = mountLaunchSelection(view, {
    capabilities: ncLaunchEffort, presetAgent, accounts: ncAgentAccounts, accountNames: ncAgentAccountNames,
  });
  window.addEventListener('orc-plugins-changed', () => {
    ncSyncComposer?.();
    if (ncAvailabilityKnown && !ncLaunchCache.available && ncHasAgent()) ncFetchProjects().catch(() => {});
  });
  window.addEventListener('orc-config-changed', event => {
    if (event.detail?.config) ncConfigCache = event.detail.config;
    refreshLaunchPicker?.({ local: true });
    // Settings can stop or start offering Fast while this draft waits.
    if (ncWholeRun && !ncBusy) {
      const { offered, fast } = ncWholeSpeed();
      const toggle = $('nc-whole-fast');
      if (toggle.hidden === offered || toggle.checked !== fast) ncCheckWholeRun();
    }
    ncSyncComposer?.();
  });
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
  // Build & ship says where it goes, which can have changed since the composer opened.
  start.addEventListener('open', () => { if (ncShipProject()) loadProjectShipPreview(ncShipProject(), { force: true }); });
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
    ncChoice = event.newValue;
    ncSyncIntent();
  });
  start.querySelectorAll('[data-start-choice]').forEach(bindStartChoice);
  const attachInput = $('nc-attach-input');
  prompt.addEventListener('orc:before-attach', event => {
    if (ncWholeRun || !ncSelection.externalAgent) return;
    event.preventDefault();
    ncLaunchFailed(externalAttachmentError(ncSelection.externalAgent, event.detail[0]));
  });
  const picker = $('nc-model');
  picker.addEventListener('change', event => {
    if (event.target !== picker) return;   // A control in the picker's foot.
    // Focus on the prompt would close the panel a pointer pick leaves up.
    if (!picker.panelOpen && !ncOnTouch()) prompt.focus();
    if ($('nc-status').classList.contains('error')) ncLaunchResolved();
    ncSkillInvocation.refresh();
  });
  picker.addEventListener('orc-picker-closed', event => {
    if (event.detail.picked && !ncOnTouch() && document.activeElement === picker) prompt.focus();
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
  ncPendingHome = restorePick ? ncSavedHome(prompt.value) : null;
  const savedAttachments = ncSavedAttachments();
  // A project picked on another page before this one was built wins.
  const savedPick = restorePick && newConvPendingProject === null && (prompt.value || savedAttachments.length)
    && incomingDraft !== undefined && ncPrefill === null ? ncSavedPick() : null;
  ncRestorePick(savedPick);
  ncSetFollowUp(ncSavedFollowUp(prompt.value));
  window.orcRestoreAttachments?.(prompt, savedAttachments);
  prompt.setAttribute('aria-describedby', 'nc-status');
  ncSkillInvocation = bindChatSkills(prompt, () => {
    const repo = ncCurrentProject();
    const agent = ncSelection.value.agent;
    return !ncWholeRun && repo && agent ? `/api/skills?${new URLSearchParams({ repo, agent })}` : null;
  }, { references: {
    prepare: refs => prepareReferences(refs, ncFollowUp),
    hint: id => referenceHint(id, ncWholeRun?.item.name || ncRemote?.computer.name),
  } });
  bindPromptComposer(prompt);
  const pasteDestination = () => {
    const project = ncDraftOrigin();
    const name = project?.name || 'No project';
    if (ncWholeRun) return {
      key: [ncWholeRun.item.id, ncWholeRun.selection, ncWholeRepo()],
      elsewhere: ncWholeRun.item.name,
      label: [name, ncWholeRun.item.name, ncWholeMode()?.label],
    };
    const computer = ncRemote?.computer || thisComputer();
    const planner = ncSelection.plannerLaunch;
    const { agent, model } = planner || ncSelection.value;
    const provider = knownAgentLabel(agent);
    const modelName = picker.modelNameFor?.(agent, model) || model || provider;
    const external = ncExternalIntent();
    return {
      key: [computer.id, ncLaunchProject(), project?.launchKey, ncComparableChoices(), planner],
      elsewhere: ncRemote?.computer.name || (external?.cloud && external.external.externalRun.cloudLabel),
      label: [name, computer.name, ncSelection.evals ? 'Evals (multiple agents)' : ncSelection.orchestration ? 'Orchestrate' : '',
        !modelName.startsWith(provider) && provider, modelName],
    };
  };
  bindPastedSecrets(prompt, pasteDestination);
  bindLogReview(prompt, pasteDestination);
  const syncReport = bindPrivateReport(prompt);
  bindDictation(prompt, {
    owner: ncCurrentProject, changed: () => ncSyncComposer?.(), speech: event => ncAssistant?.speech(event),
    project: () => ({
      key: ncRemote ? ncRemote.launchKey && linkedId(ncRemote.computer.id, ncRemote.launchKey) : normPath(ncCurrentProject()).toLowerCase(),
      label: ncDraftOrigin()?.name,
    }),
    // The voice button dictates into the same draft while the editor is folded.
    visible: () => prompt.getClientRects().length || ncAssistant?.active(),
  });
  const phone = matchMedia(PHONE_MEDIA);
  const voiceBox = view.querySelector('.nc-assistant');
  if (phone.matches) voiceBox.setAttribute('aria-busy', 'true');
  const loadAssistant = () => {
    if (!phone.matches) return;
    loadingAssistant ??= Promise.all([
      import('./mobile-assistant.js'), loadStyles(['/mobile-assistant.css']),
    ]).then(([{ mountMobileAssistant }]) => {
      ncAssistant = mountMobileAssistant(view, ncSelection, {
        current: () => ncRemote?.computer || thisComputer(),
        context: () => ({ origin: ncDraftOrigin(), local: ncLocalContext(prompt) || window.orcTextareaHasAttachments?.(prompt) }),
        switchTo: ncChangeComputer,
        start: options => {
          if (ncBusy || !ncLaunchable() || ncDestinationBlocked() || send.disabled) return false;
          // Never let a speech command silently ship, change the queue or
          // start a specialised action. Keep those on their normal buttons.
          if (options.voice && (document.hidden || ![NC_START_INTENTS.build, NC_START_INTENTS.run, NC_START_INTENTS.plan, NC_START_INTENTS.ask].includes(ncStartIntent()))) return false;
          newConvSubmit(ncStartMode(), 'start', { background: ncStartsInBackground(), ...options });
          return true;
        },
      });
      return ncAssistant;
    }).catch(error => {
      loadingAssistant = null;
      reportChunkLoadError(error, { label: 'voice controls' });
    }).finally(() => voiceBox.removeAttribute('aria-busy'));
    return loadingAssistant;
  };
  phone.addEventListener('change', async () => {
    // A window that narrows while the composer is in use keeps it open. Read
    // that now: the picker's panel drops focus as it becomes a phone sheet.
    const box = prompt.closest('.newconv-prompt');
    const editing = box.matches(':focus-within') || box.querySelector('[data-panel-open]');
    const loading = loadAssistant();
    ncSyncIntent();
    const assistant = await loading;
    if (editing) assistant?.edit(true);
  });
  loadAssistant();
  mountPromptTickets(prompt, {
    changed: () => ncSyncComposer?.(),
    reveal: id => flashBoardNote(id) || revealBoardNote(id),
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
    const refused = !ncWholeRun && ncSelection.externalAgent && ncExternalAttachment();
    if (refused) ncLaunchFailed(externalAttachmentError(ncSelection.externalAgent, refused));
    send.hidden = false;
    send.disabled = ncBusy || !(filled || canFinishDictation(prompt));
    if (refused || (!ncRemote && window.orcTextareaUploading?.(prompt))) send.disabled = true;
    if (ncSelection.blocker || (!promptMeeting() && !plan && ncSelection.evalsBlocker) || ncProjectListPending()) send.disabled = true;
    if (!launchable) send.disabled = ncBusy;
    if (ncWholeRun) {
      send.disabled = ncBusy || !ncWholeRun.scope || Boolean(ncWholeBlocker())
        || !(prompt.value.trim() || canFinishDictation(prompt));
    } else if (ncDestinationBlocked()) send.disabled = ncBusy || !ncProjectStep();
    // Every change to the prompt, typed or programmatic, passes through here.
    if (prompt.hasAttribute('data-private-report')) ncSaveDraft('');
    else ncSaveDraft(prompt.value, window.orcTextareaAttachments?.(prompt) || []);
    ncKeepNoProject(prompt);
    // A pick for a pasted link belongs to that draft alone.
    if (!prompt.value.trim()) {
      ncResetLinkChoice();
      ncAssistant?.clear();
    }
    ncAssistant?.syncDraft();
    if (widgetDraftRequested && homeShowing()) takeWidgetDraft();
    // What Enter does follows the draft: a typed /orc:run builds.
    ncSyncIntent();
  };
  const sync = () => {
    if (!launchAttempts.pending) ncLaunchResolved();
    syncButtons();
  };
  const submit = async (e, now = false) => {
    if (ncBusy || e.repeat || e.isComposing) return;
    const step = ncProjectStep();
    if (step) {
      if (!e.repeat) step.run();
      return;
    }
    if (!ncWholeRun && ncDestinationBlocked()) return;
    if (!ncLaunchable()) return ncOpenAgentSetup();
    const options = { ...inBackground(e), now };
    if (phone.matches && !voiceBox.hidden) {
      const draft = prompt.value;
      const assistant = ncAssistant || await loadAssistant();
      if (draft !== prompt.value || !homeShowing()) return;
      // A failed load must not send an unchecked request to the default computer.
      return assistant?.submit(options);
    }
    newConvSubmit(ncStartMode(), 'start', options);
  };
  prompt.addEventListener('input', sync);
  view.addEventListener('change', event => {
    // A choice changed while its computer is away replaces the saved ones.
    if (ncRemote && !ncRemote.options && event.target.closest?.('.nc-startbar-config')) ncRemote.wanted = null;
    if (ncRemote && event.target === $('nc-model')) ncRemote.modelPicked = Boolean(event.target.choice.model);
    syncButtons();
  });
  prompt.addEventListener('keydown', e => {
    if (submitKey(e) && !e.shiftKey) {
      e.preventDefault();
      submit(e);
    }
  });
  send.addEventListener('click', e => submit(e));
  // Shown only while Start queues (ncSyncIntent), so it always skips the queue.
  $('nc-start-now')?.addEventListener('click', e => submit(e, true));
  // Clearing or restoring a submitted draft also changes its privacy state.
  // Faking an input event here would dismiss the launch confirmation.
  ncSyncComposer = () => { syncReport(); syncButtons(); };
  // Prepare just the lists this menu can switch to. Combined already has them.
  $('nc-laptop').addEventListener('open', () => {
    if (laptops.length) return;
    for (const { computer, unavailable } of ncPickerCopies()) {
      if (!unavailable) pollLaptop(computer);
    }
  });
  ncChooseComputer = (item, focus = false) => {
    const current = item.id === (ncRemote?.computer || thisComputer()).id;
    // Editing the slider accepts the effort alone. Keep the computer's model
    // when Amp had to offer a substitute and the picker stayed untouched.
    const mode = ncWholeRun && (ncWholeRun.fallback
      ? ncWholeRun.effortPicked && ncSelection.value
      : ncWholeMode());
    const choice = mode ? { agent: mode.agent, model: mode.model, effort: $('nc-whole-effort').value } : null;
    ncSetAmpChoice(null);
    if (ncWholeRun) ncExitWholeRun();
    if (current || item.current || !ncLocalContext(prompt, true)) {
      ncRememberComputer(item);
      selectThreadSource(null);
    }
    if (current) {
      if (choice && ncRemote && !ncRemote.options) {
        ncRemote.wanted = ncWantedFromAmp(choice);
        ncRemote.modelPicked = true;
      } else if (choice) {
        const review = ncApplyComputerChoice(choice);
        if (review) ncReviewChoice(review);
        else if (ncRemote) ncRemote.modelPicked = true;
      }
      ncManualComputer = true;
      ncSyncComposer();
      return;
    }
    ncChangeComputer(item, choice);
    if (focus) ncFocusPrompt();
  };
  refreshLaunchPicker = mountLaunchPicker({
    id: 'nc-laptop', showing: () => !$('new-view').hidden, selected: () => ncRemote?.computer || thisComputer(),
    extra: () => ncWholeRun?.item || ncWholeOption(), whole: () => ncWholeRun?.item, copies: ncPickerCopies,
    includeAll: true,
    choose(item) {
      if (ncBusy) return;
      awaitingSwitch = false;
      followMachineSwitch = false;
      if (item === ncWholeOption() || item === ncWholeRun?.item) {
        ncChooseWholeRun(ncWholeOption() || item);
        if (ncWholeRun) selectThreadSource(ncWholeRun.cloud.id);
        return;
      }
      ncChooseComputer(item, true);
    },
  });
  document.addEventListener('orc:destinations', () => {
    refreshLaunchPicker({ local: true });
    if (ncWholeRun && !launchDestination(ncWholeRun.cloud.id)) {
      ncResumeAmp = true;
      ncExitWholeRun();
    } else if (ncWholeRun) ncCheckWholeRun();
    else ncRouteProject();
  });
  $('nc-whole-model').addEventListener('change', event => {
    if (!ncWholeRun || ncBusy || event.target !== $('nc-whole-model')) return;
    const { agent, model } = $('nc-whole-model').choice;
    ncSetWholeMode(cloudModeForSelection(ncWholeRun.cloud, agent, model), $('nc-whole-effort').value);
  });
  $('nc-status').addEventListener('click', event => {
    if (event.target.closest('[data-whole-sign-in]')) ncSignInWholeRun();
  });
  $('nc-whole-effort').addEventListener('change', () => {
    if (!ncWholeRun || ncBusy) return;
    if (ncWholeRun.fallback === 'effort') ncWholeRun.fallback = null;
    ncWholeRun.effortPicked = true;
    ncCheckWholeRun();
  });
  $('nc-whole-fast').addEventListener('change', event => {
    if (!ncWholeRun || ncBusy) return;
    if (defaultsToFast(ncWholeMode()?.agent)) ncWholeRun.fastOnce = event.currentTarget.checked;
    else ncWholeRun.fast = event.currentTarget.checked;
    ncCheckWholeRun();
  });
  $('nc-laptop-accept').addEventListener('click', () => {
    launchNotice('');
    ncFocusPrompt();
  });
  // A tablet that gains a trackpad swaps the mode line for the shortcuts.
  if (!ncTouchWatched) {
    ncTouchWatched = true;
    window.matchMedia?.(TOUCH_KEYBOARD).addEventListener?.('change', () => ncSyncIntent());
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
let ncAllProjects = [];
let ncProjectNames = new Map();
export function ncProjects() {
  return ncProjectsCache;
}
// The server knows which paths are configured even through symlinks.
// Older servers send only the paths. Never-run projects trail.
export async function ncFetchProjects() {
  return ncAdoptProjects(await fetchConfigData());
}
function ncAdoptProjects(d) {
  ncProjectNames = new Map((d.projects || []).map(row => [normPath(row.path), projectName(row)]));
  ncConfigCache = d.config || null;
  setSelfName(d.selfName);
  globalThis.ORC_STARTED_RUN_BACKGROUND = ncConfigCache?.ui?.startedRun === 'background';
  ncLaunchEffort = d.launchEffort || {};
  ncAgentAccounts = agentAccountsMap(d);
  ncAgentAccountNames = agentAccountNamesMap(d);
  if (!ncRemote) ncSelection?.refresh(ncLaunchEffort, ncAgentAccounts, ncAgentAccountNames);
  ncLaunchCache = ncLaunchBackend(d);
  ncAvailabilityKnown = true;
  ncProjectsLoadFailed = false;
  // A project hidden in Settings > Projects leaves the switcher. One that is
  // open or being opened stays, so its home still loads from a run's link.
  const hidden = new Set((d.config?.ui?.hiddenProjects || []).map(path => normPath(path)));
  const open = [newConvPendingProject, $('nc-project')?.value];
  ncAllProjects = newConvProjectsByRecency(d.projects, (d.config && d.config.repos) || {});
  const visible = ncAllProjects
    .filter(project => !hidden.has(normPath(project.configKey || project.path)) || open.includes(project.path));
  // A 304 reuses the project objects. Keep the switcher's list in place
  // unless the response or the set of visible checkouts actually changed.
  if (visible.length !== ncProjectsCache.length || visible.some((row, i) => row !== ncProjectsCache[i])) {
    ncProjectsCache = visible;
  }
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
  ncSyncIntent();
  ncRouteProject();
}
export function ncProjectName(path) {
  return ncProjectNames.get(normPath(path || '')) || projectName(path);
}

// Update labels in place. Reapplying a project choice here would also retarget
// a draft, reset launch confirmation and close the user's open pickers.
export async function refreshProjectNames({ reopened = false } = {}) {
  const data = await fetchConfigData({ fresh: true });
  if (reopened && data.projects?.length === ncProjectNames.size &&
      data.projects.every(row => ncProjectNames.get(normPath(row.path)) === projectName(row))) return;
  ncAdoptProjects(data);
  const select = $('nc-project');
  if (select) {
    for (const option of select.querySelectorAll('option[value]')) {
      if (option.value) option.textContent = ncProjectName(option.value);
    }
    select.syncCustomSelect?.();
    ncRenderHeader(ncCurrentProject());
  }
  window.dispatchEvent(new CustomEvent('orc:project-renamed'));
  if (!reopened) await refresh({ force: true });
}
onLiveEvent('state', ({ reopened }) => {
  // Every switch between live runs reopens the stream. Their labels come
  // from the run rows the shell already refreshes. The palette and New fetch
  // their own projects on open; catch up now only if a label is on screen.
  if (reopened && ($('content').hidden || $('cmdk').open)) refreshProjectNames({ reopened }).catch(() => {});
});
onLiveEvent('project-renamed', () => refreshProjectNames().catch(() => {}));
export function ncSwitchProject(path, key, { manual = false } = {}) {
  ++ncPickRevision;
  if (!path) ncChosenFolders.clear();
  ncCheckingLocal = Boolean(path && (manual || key));
  ncLocalPick = path && key ? { localPath: path, checkoutKey: key } : null;
  const returning = ncRemote && path && path === ncLocalPath(ncRemote.project || ncRemote.origin);
  ncReturnLocal();
  ncManualComputer = manual;
  ncCloseFallback();
  ncMissingProject = null;
  ncExplicitNoProject = path === '';
  if ($('nc-laptop-notice')?.hidden === false) launchNotice('');
  if (returning && ncSelection.destinationReview.includes('effort')) ncReviewEffort();
  cancelDictation($('nc-prompt'));
  if ($('nc-prompt')) {
    if (key) $('nc-prompt').dataset.launchKey = key;
    else delete $('nc-prompt').dataset.launchKey;
  }
  newConvPendingProject = path;
  if (location.hash.replace(/^#/, '').split('/')[0] === 'new') {
    loadNewConvProjects();
    ncFocusPrompt();
  } else {
    location.hash = 'new';
  }
}

function ncRestorePick(pick) {
  ncManualComputer = Boolean(pick?.manual);
  ncChosenFolders = new Map(Array.isArray(pick?.folders) ? pick.folders.filter(Array.isArray) : []);
  ncLocalPick = pick?.localPath ? pick : null;
  if (pick?.localPath) {
    ncCheckingLocal = true;
    newConvPendingProject = pick.localPath;
    $('nc-prompt').dataset.launchKey = pick.checkoutKey || pick.launchKey || '';
  } else if (pick?.computer) ncHoldDestination(pick);
  else if (pick) {
    ncShowMissingProject(pick);
    if (pick.manual || pick.githubRepo) pick.checking = true;
    else onLinkedLaptopsChecked(() => ncRecoverNamedPick(pick));
  }
}

// Re-fetched on every show so a project added/edited in Settings appears here
// without a reload. Filtered to config.repos — the endpoint rejects anything
// else, so run-history-only projects must not be offered.
async function loadNewConvProjects() {
  const sel = $('nc-project');
  if (!sel) return;
  const generation = ++ncProjectsLoadGeneration;
  if (incomingDraft === undefined) {
    const prompt = $('nc-prompt');
    prompt.readOnly = true;
    ncSetBusy(true);
    const payload = await laptopArrival;
    if (generation !== ncProjectsLoadGeneration) return;
    let accept = payload?.draft && location.hash === '#new';
    if (accept && !ncDraftEmpty() && (ncLocalContext(prompt) || !ncReturningDraft(payload.revisions))) {
      accept = await confirmChange({
        heading: 'Replace the draft on this computer?',
        text: 'The draft you brought over will replace the text and files saved here. Cancel to keep both drafts on their original computers.',
        ok: 'Replace draft',
      });
      if (generation !== ncProjectsLoadGeneration) return;
    }
    incomingDraft = accept && location.hash === '#new' ? payload : null;
    if (incomingDraft) {
      if (payload.machineOnly && !payload.assistant) followMachineSwitch = true;
      // Keep the intended project through a reload even if the catalogue fails.
      newConvPendingProject = '';
      ncMissingProject = payload.project ? { project: ncProjectName(payload.project), launchKey: payload.launchKey, githubRepo: payload.githubRepo } : null;
      ncExplicitNoProject = !payload.project && !!payload.machineOnly;
      // A previous visit may have restored this computer's old thumbnails.
      window.orcClearAttachments?.(prompt);
      ncPendingHome = null;
      ncHome?.reset();
      ncRestoreDraft(incomingDraft.draft);
      ncStoreRevisions(payload.revisions);
      const revision = Array.isArray(payload.revisions) && payload.revisions.at(-1);
      if (revision && ncMatchesSavedDraft(payload.draft.text, payload.draft.attachments)) {
        await draftReceipt(revision, true);
      }
    } else {
      ncRestorePick(ncSavedPick());
    }
    prompt.readOnly = false;
    ncSetBusy(false);
    if (generation !== ncProjectsLoadGeneration) return;
    if (ncRemote?.held) return ncReconnect();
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
    const review = incomingDraft?.assistant;
    if (incomingDraft) {
      matchLaunchLaptop(ncAllProjects, incomingDraft);
      incomingDraft = null;
      applyMachineSwitch();
    }
    ncApplyProjects(projects);
    if (review && !ncDestinationBlocked()) {
      const draft = $('nc-prompt').value;
      const assistant = await loadingAssistant;
      if (generation === ncProjectsLoadGeneration && draft === $('nc-prompt').value) assistant?.review();
    }
  } catch (e) {
    if (generation !== ncProjectsLoadGeneration) return;
    ncProjectsLoadFailed = true;
    if (ncCheckingLocal) {
      ncCheckingLocal = false;
      const origin = ncDraftOrigin();
      ncShowMissingProject({ project: origin?.name || '', launchKey: origin?.launchKey, githubRepo: origin?.githubRepo });
    }
    if (ncMissingProject) {
      ncMissingProject.checking = false;
      ncAskFallback(`Couldn’t load projects on ${thisComputer().name}.`);
    }
    if (incomingDraft) {
      incomingDraft = null;
      if (!ncMissingProject) launchNotice('Couldn’t load projects. Reopen New run to retry or switch back with your draft.');
    }
    sel.setCustomSelectStatus?.("Couldn’t load projects — reopen New run to retry");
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
  if (!provisional) ncCheckingLocal = false;
  if (!provisional && ncMissingProject?.checking) {
    const pending = ncMissingProject;
    const { project, matches, changed } = checkoutChoice(ncAllProjects, ncDraftOrigin(), pending.expected);
    if (project) {
      ncMissingProject = null;
      newConvPendingProject = project.path;
      $('nc-prompt').dataset.launchKey = project.checkoutKey || project.launchKey;
      if (pending.review) ncReviewChoice(pending.review);
    } else Object.assign(pending, { checking: false, matches, changed });
  }
  // Projects links keep the registered path, which may now be a symlink.
  if (newConvPendingProject) {
    const alias = ncAllProjects.find(row => row.configKey === newConvPendingProject);
    if (alias) newConvPendingProject = alias.path;
  }
  if (!provisional && newConvPendingProject && !projects.some(row => row.path === newConvPendingProject)) {
    const hidden = ncAllProjects.find(row => row.path === newConvPendingProject);
    if (hidden) projects = ncProjectsCache = [...projects, hidden];
  }
  const has = path => projects.some(p => p.path === path);
  if ((ncManualComputer || ncLocalPick) && !provisional && newConvPendingProject && !has(newConvPendingProject)) {
    ncShowMissingProject({ project: ncProjectName(newConvPendingProject), changed: true });
  }
  let wanted = ncMissingProject || (ncExplicitNoProject && !newConvPendingProject) ? '' : newConvPendingProject;
  const draft = $('nc-prompt').dataset;
  if (draft.launchKey && !provisional && !projects.some(p => p.path === (wanted ?? prev) && matchesLaunchKey(p, draft.launchKey))) {
    if (!ncMissingProject) ncShowMissingProject({ project: ncProjectName(wanted || prev), changed: true });
    wanted = '';
    delete draft.launchKey;
  }
  if (!provisional || has(wanted)) newConvPendingProject = null;
  const target = wanted === '' ? ''
    : wanted && has(wanted) ? wanted
    : prev && has(prev) ? prev
      : (projects[0]?.path ?? '');
  if (target) ncExplicitNoProject = false;
  if (target !== prev) {
    ncCloseRepeat();
    cancelDictation($('nc-prompt'));
  }
  // A draft sent to No project, such as Settings' Free up space…, keeps the project
  // you last worked in for the next New conversation.
  if ((!provisional || has(wanted)) && wanted !== '') ncSaveProject(target);
  // A switch applies the cached list and then the fresh one. Rebuilding
  // <orc-select> also rebuilds its native select and every menu item, 100 ms
  // for 85 projects. Nothing shows this one, so a new order, which every new
  // run brings, is no reason to.
  const options = sel.children;
  const names = new Map(Array.from(options, option => [option.value, option.textContent]));
  const sameList = options.length === projects.length + 1
    && projects.every(({ path }) => names.get(path) === ncProjectName(path));
  if (!sameList) {
    // "No project" comes last so a real checkout stays the default.
    sel.innerHTML = projects.map(p => {
      const selected = p.path === target ? ' selected' : '';
      return `<option value="${esc(p.path)}"${selected}>${esc(ncProjectName(p.path))}</option>`;
    }).join('') + `<option value=""${target ? '' : ' selected'}>No project</option>`;
    sel.syncCustomSelect?.();
  } else if (target !== prev) {
    // A later mirror sync reads the light-DOM options. Keep them in step
    // with the control or it will revert to the previous project.
    for (const option of options) option.selected = option.value === target;
    sel.value = target;
  }
  sel.setCustomSelectStatus?.(projects.length ? '' : 'No projects available');
  // Switching project retargets the composer — the previous launch's
  // confirmation no longer describes what Enter would start.
  ncLaunchResolved();
  ncRenderHeader(newConvPendingProject ?? undefined);
  if (!provisional || target === wanted) ncSyncAgentAvailability();
  window.dispatchEvent(new CustomEvent('orc-project-changed', { detail: { project: target, config: ncConfigCache } }));
  ncSyncComposer?.();
  ncSkillInvocation?.refresh();
}

// The composer's ticket badges, with the board's live copy of each note when
// it has one: edits made after attaching still send the current text and images.
function ncLinkedTickets() {
  return promptTickets().map(entry => {
    if (entry.sourceRun) return entry;
    const live = boardNoteTicket(entry.id);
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
    const summary = ncHome?.material?.summary;
    const context = summary?.length ? '\n\nPast requests in this project (context only)\n' + summary.join('\n') : '';
    // Any other badge is a request on its own; a plan, which has no kind,
    // needs to be told what to do.
    if (plan && !plan.kind && !description) return '';
    if (!description && summary?.length && !tickets.length && !plan?.kind && !window.orcTextareaHasAttachments?.(promptEl)) return '';
    return withAttachments(
      plan ? planContextPrompt(plan, description + context)
      : composeTicketPrompt(tickets, description + context),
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
  const evals = mode === 'orc' && !standalone && ncSelection.evals ? ncSelection.evalsSetup : null;
  if (evals) evals.candidates = evals.candidates.map(ownPrompt);
  const autoMerge = mode === 'orc' && !evals && !standalone && ncAutoMergeOn();
  // Orchestrate is each candidate's own; the judge takes none.
  const orchestrationPreset = planning ? ncSelection.selectedPreset
    : orchestration ? ncSelection.orchestrationPreset : null;
  return { agent, model, effort, fast, orchestration: !evals && orchestration, orchestrationPreset, autoMerge, evals, mode, prompt, transport,
           tickets, command: `${prefix}orc:${command}${prompt ? ` ${prompt}` : ''}` };
}

function ncLaunchResolved() {
  ncConfirmation?.abort();
  ncConfirmation = null;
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
    if (material.privateReport) promptEl.setAttribute('data-private-report', '');
    if (material.request?.launchKey) promptEl.dataset.launchKey = material.request.launchKey;
    window.orcRestoreAttachments?.(promptEl, material.attachments || []);
    restorePromptTickets(material.tickets || [], material.meeting, material.planContext);
    ncHome?.restore(material.home);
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
  // A launch with designs that failed goes back to its step, with the reason below it.
  if (material?.request?.design) {
    ncSelection.loadDesignStep().then(() => {
      if (!ncSelection.designOpen && !ncWholeRun && ncStartIntent().designs && !ncDraftEmpty()) {
        const held = [$('nc-prompt'), document.body].includes(document.activeElement);
        ncShowDesignStep();
        if (held && homeShowing()) $('nc-send').focus();
      }
    }).catch(() => {});
  }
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
const NC_PICK_KEY = 'orcComposerMissingProject';
let ncMissingProject = null;
let ncChosenFolders = new Map();
// The chosen checkout can be explicit even when Run on is still automatic.
let ncLocalPick = null;
// Protect the draft during catalog polls. Only a successful launch saves the pick.
let ncManualComputer = false;
// Amp as the Run on choice, with its model and effort. It lasts until the user picks a computer.
const NC_AMP_KEY = 'orcRunOnAmp';
let ncAmpChoice = null;
try {
  const saved = JSON.parse(localStorage.getItem(NC_AMP_KEY));
  if (typeof saved?.id === 'string' && typeof saved.name === 'string') ncAmpChoice = saved;
} catch {}
let ncResumeAmp = Boolean(ncAmpChoice);
function ncSetAmpChoice(choice) {
  ncAmpChoice = choice;
  try {
    if (choice) localStorage.setItem(NC_AMP_KEY, JSON.stringify(choice));
    else localStorage.removeItem(NC_AMP_KEY);
  } catch {}
}
// Either the computer and project picked, or a project missing here.
function ncSavedPick() {
  try {
    const saved = JSON.parse(localStorage.getItem(NC_PICK_KEY));
    if ((saved?.manual || saved?.checkoutKey) && typeof saved.localPath === 'string' && saved.localPath) return saved;
    if (typeof saved?.computer?.id === 'string' && typeof saved.computer.name === 'string') return saved;
    if (saved?.manual && typeof saved.project === 'string') return saved;
    if (typeof saved?.project === 'string' && saved.project) {
      return { project: saved.project, launchKey: typeof saved.launchKey === 'string' ? saved.launchKey : null, githubRepo: saved.githubRepo };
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
function ncMatchesSavedDraft(text, attachments = []) {
  return text === ncSavedDraft() && JSON.stringify(attachments) === JSON.stringify(ncSavedAttachments());
}
// A draft for No project stays there when you come back to it, or reload. An
// empty composer opens on the project you last worked in.
const NC_DRAFT_NO_PROJECT_KEY = 'orcComposerDraftNoProject';
function ncKeepNoProject(prompt) {
  if (incomingDraft === undefined || (ncProjectListPending() && !incomingDraft)) return;
  const kept = !prompt.hasAttribute('data-private-report') && !ncDraftEmpty() && !ncRemote && !ncMissingProject;
  try {
    if (kept && (ncExplicitNoProject || !ncNoProjects()) && !ncCurrentProject()) localStorage.setItem(NC_DRAFT_NO_PROJECT_KEY, 'true');
    else localStorage.removeItem(NC_DRAFT_NO_PROJECT_KEY);
  } catch (e) {}
}
function ncDraftHasNoProject() {
  try { return localStorage.getItem(NC_DRAFT_NO_PROJECT_KEY) !== null; } catch (e) { return false; }
}
// What the draft starts a run for outlives the page with it, so a reload
// between Fix it (or a follow-up's Start run) and Start still notes the new
// run on the checks or step it was started for, and they stop offering Fix it.
const NC_DRAFT_FOLLOW_UP_KEY = 'orcComposerDraftFollowUp';
function ncSetFollowUp(followUp) {
  ncFollowUp = followUp;
  try {
    if (followUp) {
      const title = typeof runById === 'function' && runById(followUp.runId)?.meta?.title;
      localStorage.setItem(NC_DRAFT_FOLLOW_UP_KEY, JSON.stringify({ ...followUp, title }));
    } else localStorage.removeItem(NC_DRAFT_FOLLOW_UP_KEY);
  } catch (e) {}
}
// The saved marker, only while the restored draft still names its run.
function ncSavedFollowUp(text) {
  try {
    const { title, ...saved } = JSON.parse(localStorage.getItem(NC_DRAFT_FOLLOW_UP_KEY) || '{}');
    if (typeof saved.runId !== 'string' || !saved.runId) return null;
    return text.includes(saved.runId) || (title && text.includes('@' + title)) ? saved : null;
  } catch (e) { return null; }
}
const NC_DRAFT_HOME_KEY = 'orcComposerDraftHome:' + (window.ORC_INSTANCE?.runsDir || '');
function ncSavedHome(text) {
  try {
    const saved = JSON.parse(localStorage.getItem(NC_DRAFT_HOME_KEY));
    return saved?.text === text ? saved.home : null;
  } catch { return null; }
}
function ncSaveDraft(text, attachments = []) {
  if (incomingDraft === undefined) return;
  try {
    if (!text && !attachments.length) localStorage.removeItem(NC_REVISIONS_KEY);
    else {
      const { sent, parents } = ncRevisions();
      if (sent && !ncMatchesSavedDraft(text, attachments)) ncStoreRevisions(parents);
    }
    if (!ncPendingHome) {
      const home = !$('nc-prompt')?.hasAttribute('data-private-report') && ncHome?.material;
      if (home) localStorage.setItem(NC_DRAFT_HOME_KEY, JSON.stringify({ text, home }));
      else localStorage.removeItem(NC_DRAFT_HOME_KEY);
    }
    if (text) localStorage.setItem(NC_DRAFT_KEY, text);
    else {
      localStorage.removeItem(NC_DRAFT_KEY);
      localStorage.removeItem(NC_DRAFT_FOLLOW_UP_KEY);
    }
    // A reload loses the live connection. Keep what it needs to reconnect, so
    // the draft never falls back to this computer's last checkout.
    const unresolved = ncRemote ? {
      computer: { id: ncRemote.computer.id, name: ncRemote.computer.name, headless: ncRemote.computer.headless },
      project: pickedProject(ncRemote.project),
      origin: pickedProject(ncRemote.origin),
      wanted: ncWantedChoices(),
      manual: ncManualComputer,
    } : ncMissingProject ? {
      project: ncMissingProject.project, launchKey: ncMissingProject.launchKey, githubRepo: ncMissingProject.githubRepo,
      expected: ncMissingProject.expected, manual: ncManualComputer,
    } : (ncManualComputer || ncLocalPick) && ncCurrentProject() ? {
      ...(ncLocalPick?.localPath === ncCurrentProject() ? ncLocalPick : null), ...ncDraftOrigin(), manual: ncManualComputer,
    } : null;
    if (unresolved && ncChosenFolders.size) unresolved.folders = [...ncChosenFolders];
    if ((text || attachments.length) && unresolved) localStorage.setItem(NC_PICK_KEY, JSON.stringify(unresolved));
    else localStorage.removeItem(NC_PICK_KEY);
    if (attachments.length) localStorage.setItem(NC_DRAFT_ATTACHMENTS_KEY, JSON.stringify(attachments));
    else localStorage.removeItem(NC_DRAFT_ATTACHMENTS_KEY);
  } catch (e) {}
}
// Attachment paths change with every copy. Compare only the local snapshot,
// and carry opaque revision IDs so a return through a third computer works.
const NC_REVISIONS_KEY = 'orcComposerRevisions';
function ncRevisions() {
  try {
    const saved = JSON.parse(localStorage.getItem(NC_REVISIONS_KEY));
    if (Array.isArray(saved?.parents)) return saved;
  } catch {}
  return { parents: [] };
}
function ncStoreRevisions(parents, sent) {
  try {
    localStorage.setItem(NC_REVISIONS_KEY, JSON.stringify({ parents: Array.isArray(parents) ? parents : [], sent }));
  } catch {}
}
function ncDepartingRevisions() {
  const { parents } = ncRevisions();
  const id = newRequestId();
  ncStoreRevisions(parents, id);
  return [...parents.slice(-31), id];
}
function ncReturningDraft(revisions) {
  const { sent } = ncRevisions();
  return typeof sent === 'string' && Array.isArray(revisions) && revisions.includes(sent);
}
// The other origin now owns this revision, even if it has since been sent
// or emptied. An edit here while the receipt was in flight wins instead.
async function ncRetireMovedDraft() {
  const { sent } = ncRevisions();
  if (!sent || !await draftReceipt(sent) || ncRevisions().sent !== sent) return;
  const prompt = $('nc-prompt');
  if (prompt) {
    const { text, attachments, pendingAttachments } = ncDraftMaterial();
    if (ncLocalContext(prompt) || pendingAttachments || !ncMatchesSavedDraft(text, attachments)) return;
    ncClearSubmittedDraft(prompt);
  } else {
    const text = ncSavedDraft();
    if (ncSavedHome(text) || ncSavedFollowUp(text)) return;
    try {
      for (const key of [NC_DRAFT_KEY, NC_DRAFT_ATTACHMENTS_KEY, NC_PICK_KEY, NC_DRAFT_NO_PROJECT_KEY, NC_REVISIONS_KEY]) {
        localStorage.removeItem(key);
      }
    } catch {}
  }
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

// The line under the composer while Start builds and ships, and what it opens to.
function ncRenderShipPreview(container, { project, projectName, queues, preview, saveFailed }) {
  const summary = container.querySelector('#nc-ship-preview-summary');
  const more = container.querySelector('.nc-ship-preview-more');
  if (!summary || !more) return;
  const described = describeShipPreview(preview);
  const sig = JSON.stringify([project, projectName, queues, preview, saveFailed]);
  if (container.dataset.signature === sig) return;
  container.dataset.signature = sig;

  const enterLead = document.createElement('strong');
  enterLead.textContent = queues ? 'Enter to queue' : 'Enter to build';
  const lead = ncMakeSpan('nc-sp-desktop nc-sp-long');
  lead.append(enterLead, queues ? ' · waits its turn, then ' : ' · ');

  const outcome = document.createElement('strong');
  ncAppendParts(outcome, described.composerOn);

  const scope = ncMakeSpan('nc-sp-scope');
  scope.append(ncMakeSpan('nc-sp-desktop', ' · '));
  if (saveFailed) {
    scope.append(ncMakeSpan('nc-sp-error', 'Not saved'));
  } else {
    scope.append('Saved ');
    const longScope = ncMakeSpan('nc-sp-long', 'for ');
    longScope.append(ncMakeSpan('nc-sp-project', projectName || 'this project'));
    scope.append(longScope);
  }
  scope.append(ncMakeChevron());
  summary.replaceChildren(lead, outcome, ncMakeSpan('nc-sp-nowrap', ' · No stop at Ship'), scope);
  container.closest?.('.nc-tray')?._fitShipTray?.();

  const moreNodes = ['Build & ship skips the plan. '];
  if (queues) moreNodes.push('Wait for your turn in the queue, or press Start now to skip it. ');
  const afterChecks = document.createElement('span');
  ncAppendParts(afterChecks, described.composerMoreOn);
  moreNodes.push(afterChecks, ' ');
  if (saveFailed) {
    moreNodes.push('Orc could not save this choice.');
  } else {
    moreNodes.push('Orc remembers Build & ship for future ');
    const strongProj = document.createElement('strong');
    strongProj.textContent = projectName || 'this project';
    moreNodes.push(strongProj, ' builds. Builds already started stay as they are.');
    const changed = shipChoiceChanged(preview.choices, true);
    if (changed) moreNodes.push(` ${changed}`);
  }
  if (preview.destination?.projects.some(entry => entry.chosen)) {
    const change = document.createElement('button');
    change.type = 'button';
    change.className = 'nc-ship-change';
    change.textContent = 'Change where it goes';
    change.addEventListener('click', () => chooseDestination({ repo: project }, { change: true })
      .catch(error => showToast(error.message)));
    moreNodes.push(' ', change);
  }
  more.replaceChildren(...moreNodes);
}

function bindStartChoice(item) {
  item.addEventListener('click', () => ncPickStart(item.dataset.startChoice));
}

function syncPluginChoices(start) {
  const choices = pluginStartChoices();
  const painted = JSON.stringify(choices);
  if (start.pluginChoices === painted) return;
  start.pluginChoices = painted;
  const rows = () => start.querySelectorAll('[data-start-choice^="plugin:"]');
  rows().forEach(item => item.remove());
  start.insertAdjacentHTML('beforeend', choices.map(startChoiceHtml).join(''));
  rows().forEach(item => {
    item.hidden = Boolean(start.externalAgent);
    bindStartChoice(item);
  });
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
        if (!ncOnTouch()) $('nc-prompt').focus();
      });
      start.append(item);
    }
    start.querySelectorAll('[data-start-choice]').forEach(item => {
      item.hidden = ncChoiceHidden(item.dataset.startChoice);
    });
  }
  if (!agent) return;
  start.querySelectorAll('[data-external-choice]').forEach(item => {
    item.setAttribute('aria-checked', String(item.dataset.externalChoice === intent.action.id));
  });
  ncSelection.setCloud(intent.cloud, intent.localOnly ? 'Link a pull request to review it in the cloud.' : '');
}

// `keepEffort` is set for a pick from the start menu (setPlanMode in launch-selection.js).
function ncSyncIntent({ keepEffort = false } = {}) {
  const send = $('nc-send'), status = $('nc-status');
  if (!send) return;
  const voiceBox = $('new-view')?.querySelector?.('.nc-assistant');
  if (voiceBox) voiceBox.hidden = Boolean(ncWholeRun || ncSelection?.externalAgent || ncSelection?.evals
    || ncForcedStartMode() || ncStartIntent().designs || ncStartIntent().plugin || !ncLaunchable());
  if (ncWholeRun) {
    if (ncSelection?.designOpen) ncSelection.closeDesignStep();
    return ncWholeIntent(send, status);
  }
  // Every draft change passes through here. Each write is skipped when
  // nothing changed: replacing the button's label between a press and its
  // release loses the click, and rewriting the hint has a screen reader say it
  // again.
  const set = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
  const touch = ncOnTouch();
  set($('nc-start'), 'menu-label', touch ? 'Choose how to start' : 'Choose what Enter starts');
  set($('nc-start'), 'label', touch ? 'Start mode' : 'What Enter starts');
  const intent = ncStartIntent();
  const planMode = intent.designs ? 'design'
    : intent.plugin || intent === NC_START_INTENTS.plan || intent === NC_START_INTENTS.ask ? 'plan'
    : '';
  ncSelection?.setDesign?.(planMode === 'design', {
    least: 1, solo: !ncLaunchProject() && !ncProjectListPending(),
  });
  ncSelection?.setPlanMode?.(planMode, ncReviewEffort, { keepEffort });
  if (ncSelection?.designOpen && (!intent.designs || !ncLaunchable() || ncDesignProject !== ncLaunchProject()
      || ncDesignText !== $('nc-prompt').value || ncDraftEmpty())) {
    ncSelection.closeDesignStep();
  }
  if (ncSelection?.designOpen) ncSelection.setDesignBrief(ncDesignBrief());
  const comparing = Boolean(ncSelection?.designOpen);
  // The first press only opens the step, so nothing queues yet.
  const asks = Boolean(intent.designs) && !comparing;
  // While Start plans or designs, the model picker names the preset route that runs first.
  const picker = $('nc-model');
  if (picker) picker.planMode = planMode;
  set(send, 'variant', 'primary');
  const launchable = ncLaunchable();
  const step = ncProjectStep();
  const queues = launchable && !step && !asks && ncQueues(intent);
  const total = comparing ? `${ncSelection.designTotal} design${ncSelection.designTotal === 1 ? '' : 's'}` : '';
  const label = !launchable ? 'Connect an agent'
    : step ? step.label
    : comparing ? `${queues ? 'Queue' : 'Start'} ${total}`
    : queues ? intent.queued : intent.label;
  const newline = $('nc-newline-hint');
  const newlineHint = comparing ? 'Esc to go back' : 'Shift+Enter for a new line';
  if (newline && newline.textContent !== newlineHint) newline.textContent = newlineHint;
  if (send.textContent !== label) send.textContent = label;
  const startNow = $('nc-start-now');
  if (startNow) {
    if (startNow.hidden === queues) startNow.hidden = !queues;
    if (startNow.disabled !== send.disabled) startNow.disabled = send.disabled;
  }
  // The menu arrow shows only while the choice decides what Enter does: a
  // typed command or a meeting already says. With no agent to launch or no
  // copy of the project, the button fixes that and the arrow has nothing to offer.
  const start = $('nc-start');
  if (start) {
    syncPluginChoices(start);
    syncExternalMenu(start, intent);
    const decides = launchable && !comparing && (intent.external ? intent.external.externalRun.actions.length > 1 : ncStartChoiceDecides());
    const offered = decides && !step;
    if (start.hasAttribute('data-no-choice') === offered) start.toggleAttribute('data-no-choice', !offered);
    const arrowDisabled = !offered || ncBusy;
    picker?.toggleAttribute('allow-evals', decides && !ncBusy && !intent.external && ncHasProject());
    if (start.disabled !== arrowDisabled) start.disabled = arrowDisabled;
    const pastedPr = !intent.external && ncDraftAsksReview();
    const saved = ncStartChoice();
    const ship = projectShipPreviewState(ncShipProject(), { config: ncConfigCache });
    const choice = ncPastedReview() ? 'review' : ncAutoMergeOn() ? 'ship' : saved;
    start.querySelectorAll('[data-start-choice]').forEach(item => {
      set(item, 'aria-checked', String(item.dataset.startChoice === choice));
      const entry = START_CHOICES.find(option => option.key === item.dataset.startChoice);
      if (entry?.pastedPr && item.hidden === pastedPr) item.hidden = !pastedPr;
      const line = item.querySelector('.nc-start-choice-line');
      const ships = entry?.key === 'ship';
      if (ships && item.disabled !== Boolean(ship.blocker)) item.disabled = Boolean(ship.blocker);
      const text = ships ? shipMenuLine(ship) : pastedPr && entry?.prLine ? entry.prLine : entry?.line;
      if (line && text && line.textContent !== text) line.textContent = text;
    });
    const sep = start.querySelector('.nc-start-sep');
    if (sep && sep.hidden === pastedPr) sep.hidden = !pastedPr;
  }
  if (status && !status.classList.contains('launching') && !status.classList.contains('error')) {
    const evalsBlocker = launchable && !promptMeeting() && !(promptPlanContext() && promptPlanContext().kind !== 'feedback') && ncSelection?.evalsBlocker;
    const loadingProject = launchable && $('nc-prompt')?.value && ncProjectListPending();
    const blockedLine = launchable ? ncBlockedLine() : '';
    const verb = comparing ? 'start' : intent.verb;
    const background = ncStartsInBackground();
    const shipPreviewEl = $('nc-ship-preview');
    const activeProject = ncCurrentProject();
    const showShipPreview = Boolean(
      shipPreviewEl && launchable && activeProject
      && !ncSelection?.blocker && !evalsBlocker && !loadingProject && !blockedLine
      && !promptMeeting() && !(promptPlanContext() && promptPlanContext().kind !== 'feedback')
      && ncAutoMergeOn() && !status.classList.contains('needs-trust')
    );
    if (showShipPreview) {
      const previewState = projectShipPreviewState(activeProject, { config: ncConfigCache });
      const projectName = previewState.projectName || ncProjectName(activeProject);
      ncRenderShipPreview(shipPreviewEl, {
        project: activeProject,
        projectName,
        queues,
        preview: previewState,
        saveFailed: previewState.saveFailed,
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
    const recovery = blockedLine && ncRecovery();
    if (recovery) return paintLaunchFallback(status, recovery, Boolean(step));
    // The hint leads with what the button does, in the button's own word.
    let lead = '', hint, setupLink = null;
    const designLine = asks ? 'pick what to compare next' : '';
    const againLine = intent === NC_START_INTENTS.review ? ncReviewedBeforeLine() : '';
    const notSaved = [NC_START_INTENTS.build, NC_START_INTENTS.run].includes(intent) && projectShipPreviewState(activeProject).saveFailed ? ' · Not saved' : '';
    const intentLine = (queues
      ? ['waits its turn', againLine || designLine || intent.queuedLine || intent.line].filter(Boolean).join(', ') + ' · Start now skips the queue'
      : againLine || designLine || intent.line) + notSaved;
    if (!launchable) {
      lead = 'Connect an agent to start';
      const missingCli = ncAvailabilityKnown && !ncLaunchCache.available;
      const reason = missingCli ? 'no agent is installed yet.' : 'no agent is signed in yet.';
      const href = ncAgentSetupHref();
      const linkLabel = href === '#welcome' ? 'Open setup' : 'Open Account & devices';
      setupLink = { href, label: linkLabel };
      hint = `${lead} — ${reason} ${linkLabel}`;
    } else if (blockedLine) hint = blockedLine;
    else if (ncSelection?.blocker) hint = ncSelection.blocker;
    else if (evalsBlocker) hint = `${evalsBlocker} · Add a candidate below`;
    else if (loadingProject) hint = 'Loading projects…';
    else if (ncRemote?.options) {
      lead = (touch ? label : `Enter to ${queues ? 'queue' : verb}`) + ' on ' + ncRemote.computer.name;
      hint = sidebarLaptop?.id === ncRemote.computer.id ? lead : `${lead} — you stay on ${thisComputer().name}`;
    } else if (touch && intent.touchLine) {
      lead = queues ? `Queued · ${intent.line}` : intent.touchLine;
      hint = lead + notSaved;
    } else if (touch) {
      lead = label;
      hint = intentLine ? `${lead} — ${intentLine}` : lead;
    } else {
      lead = `Enter to ${queues ? 'queue' : verb}${background ? ' in the background' : ''}`;
      hint = intentLine ? `${lead} — ${intentLine}` : lead;
    }
    // Why the button is disabled stays readable on a touch screen, and so does
    // the mode line; only hints about keys are hidden there.
    status.classList.toggle('blocked', Boolean(launchable && (blockedLine || ncSelection?.blocker || evalsBlocker)));
    status.classList.toggle('keys', launchable && intent !== NC_START_INTENTS.ask && !blockedLine && !ncSelection?.blocker && !evalsBlocker && !loadingProject && !touch);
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
    const portable = await portablePrompt(destination, material.text, ncSkillInvocation, ncFollowUp);
    if (ncRemote !== destination || !unchanged() || ncLocalContext(prompt, true)) return;
    const outgoing = { ...request, prompt: request.prompt + portable.context };
    const result = await sendToDestination(destination, outgoing, material.attachments);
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
    noteSent(portable.marker, linkedId(computer.peerId, result.runId));
    delete destination.portable;
    if (sidebarLaptops().some(item => item.id === computer.id && !item.hidden)) pollLaptop(computer, { refresh: true });
    if (ncRemote === destination && unchanged()) {
      ncClearSubmittedDraft(prompt);
      ncSelection.accepted();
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
  if (ncWholeRun) return ncSendWholeRun();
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
  if (!ncRemote && window.orcTextareaUploading?.(promptEl)) return;
  const external = ncExternalIntent();
  const home = ncHome?.material;
  if (home && (home.project !== repo || ncRemote || external || promptMeeting())) {
    return ncLaunchFailed('Remove home references or start in the project where you chose them.');
  }
  if (external) {
    if (!repo || promptMeeting() || promptPlanContext()) {
      return ncLaunchFailed(`Choose a project and enter a request for ${external.external.label}.`);
    }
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
    if (ncRemote !== target || ncDestinationBlocked()) return;
    if (ncLocalContext(promptEl, true)) return ncLaunchFailed('Remove the context tied to this computer before sending.');
  }
  const privateReport = promptEl.hasAttribute('data-private-report');
  if (privateReport && (!await stageReportFiles(promptEl) || !homeShowing() || ncBusy || $('nc-project').value !== repo)) return;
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
  if (mode === 'orc-plan' && ncStartIntent().designs && !ncSelection.designOpen) return ncAskDesigns(background);
  if (ncSelection.designOpen && ncDesignBackground) background = !ncStartsInBackground();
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
  } : { repo, ...launchKey && { launchKey }, ...ncManualComputer && { manualComputer: true },
    agent, model, effort, fast, orchestration, claudeAccount: ncSelection.claudeAccount,
    ...(agent !== 'claude' && ncSelection.account ? { account: ncSelection.account } : {}),
    repeatPolicy: 'ask', requestId: newRequestId(),
    ...mode === 'orc-plan' && ncStartIntent().designs && { design: ncSelection.designConfig || true },
    ...mode === 'orc-plan' && ncStartIntent().plugin && { startChoice: ncStartIntent().plugin },
    ...ncStartIntent() === NC_START_INTENTS.build && { autoPlan: true },
    // Start that does not read Review starts what it says, even for a PR link
    // the server would otherwise review (typed_review_entry in ui/serve.py).
    ...ncStartIntent() !== NC_START_INTENTS.review && { prReview: false },
    ...home?.selected.length && { homeReferences: home.selected.map(({ runId, path, version }) => ({ runId, path, version })) },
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
  if (!external) {
    const draft = JSON.stringify(ncDraftMaterial());
    const route = location.hash;
    const current = () => !ncRemote && $('nc-project').value === repo && location.hash === route
      && draft === JSON.stringify(ncDraftMaterial());
    ncSetBusy(true);
    try {
      if (mode === 'orc' && repo && !meeting &&
          !await ensureGitIdentity({ repo, explicitDestination: true, evals: !!evals }, current)) return;
      const preset = orchestration || orchestrationPreset ? ncSelection.selectedPreset : null;
      if (!await confirmLaunchUpgrades(request, preset, current) || !current()) return;
      if (!preset && request.model !== model && ncSelection.value.model === model) ncSelection.upgrade(request);
    } catch (error) {
      if (current()) ncLaunchFailed(error.message);
      return;
    } finally {
      ncSetBusy(false);
    }
  }
  const copies = tickets.filter(ticket => ticket.sourceRun);
  if (copies.length) request.ticketCopies = Object.fromEntries(copies.map(ticket => [
    ticket.id, { runId: ticket.sourceRun, images: ticket.images || [] },
  ]));
  // Taken before the draft is cleared: clearing it would let the marker go.
  if (ncFollowUp) request.followUp = ncFollowUp;
  ncSetFollowUp(null);
  const material = structuredClone({ ...ncDraftMaterial(), privateReport, tickets, orchestration: ncSelection.orchestration });
  const badge = promptPlanContext();
  const skillPrompt = external ? prompt : ncSkillInvocation(prompt);
  ncClearSubmittedDraft(promptEl);
  const heldNotes = holdBoardNotes(tickets.filter(ticket => !ticket.sourceRun).map(ticket => ticket.id));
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
  const finish = (result, current) => ncFinishLaunch(result, request, { background, landing, current, badge });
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
  ncAssistant?.edit(true);
  dismiss = showRepeatPrompt({ box: promptEl.closest('.newconv-prompt'), runId,
    description, details, close: ncCloseRepeat, confirm });
  ncRepeat = dismiss;
}

async function ncFinishLaunch(attempt, request, { background, landing, current, badge = null }) {
  const { followUp, meetingPrep: meeting, transport, evals } = request;
  if (followUp?.stepId && attempt.runId) noteFollowUpStarted(followUp.runId, followUp.stepId, attempt.runId);
  // The page that a badge came from links to the run.
  if (badge?.kind && attempt.runId) window.dispatchEvent(new CustomEvent('orc:context-run', { detail: { kind: badge.kind, id: badge.id, runId: attempt.runId } }));
  const data = attempt.response;
  meetingLaunch(meeting, data?.runId ? { runId: data.runId } : { error: attempt.error || 'Orc did not start the run.' });
  if (!data) return;
  if (attempt.starting) ncLaunchSending(data.session, data.transport || transport);
  if (!background && data.run) await landing;
  if (current && ncDraftEmpty()) {
    ncSelection.accepted();
    // A later toggle belongs to the next prompt, even while it is empty.
    if (data.routedTo && data.runId) {
      const targetHash = `@${encodeURIComponent(data.routedTo)}:${encodeURIComponent(data.runId)}`;
      const computerName = data.computerName || 'the linked computer';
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
  ++ncPickRevision;
  ncSetFollowUp(null);
  ncChosenFolders.clear();
  ncLocalPick = null;
  ncManualComputer = false;
  promptEl.value = '';
  ncHome?.reset();
  if (promptEl.dataset) delete promptEl.dataset.launchKey;
  clearPromptTickets();
  window.orcClearAttachments?.(promptEl);
  ncAssistant?.edit();
  ncSyncComposer?.();
}
function ncCloseRepeat(focus = false) {
  ncRepeat?.();
  ncRepeat = null;
  if (focus) ncFocusPromptNow();
}
// Nothing left in the composer that a launch would send.
function ncDraftEmpty(material = ncDraftMaterial()) {
  return !material.text && !hasDraftContext(material);
}

// Calendar follows the prep run the composer starts for one of its meetings:
// sending (no runId or error), started (runId) or refused (error).
function meetingLaunch(meeting, detail) {
  if (meeting) window.dispatchEvent(new CustomEvent('orc:meeting-prep', { detail: { key: meeting.key, ...detail } }));
}

// Calendar's Make flashcard: New conversation with the meeting as a badge,
// so the note, model and effort are the user's to pick before Start.
window.orcComposeMeeting = meeting => {
  if (!meeting?.key || !meeting.title) return;
  ncPendingMeeting = meeting;
  if (location.hash === '#new') route();
  else location.hash = 'new';
};

let routedLaunch = null;
function openStartedChat(runId) {
  const landing = openingMainTab(runById(runId));
  const oldURL = location.href;
  location.hash = `${encodeURIComponent(runId)}/${landing || CHAT_KEY}`;
  // Route now so the composer can take focus. The hashchange still reaches
  // every other listener, but needn't paint the same Chat a second time.
  routedLaunch = !landing && oldURL !== location.href ? { oldURL, newURL: location.href, runId } : null;
  route();
  if (!landing && !ncOnTouch()) focusChatComposer();
}

function alreadyRoutedLaunch(event) {
  const launch = routedLaunch;
  routedLaunch = null;
  return launch && event?.oldURL === launch.oldURL && event.newURL === launch.newURL
    && location.href === launch.newURL && chatMounted(launch.runId);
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
  globalThis.ORC_DEFAULT_FAST_MODE = ui.defaultFastMode === true;
  globalThis.ORC_SHOW_USAGE = ui.showUsage !== false;
  globalThis.ORC_SHOW_FIVE_HOUR_LIMITS = ui.showFiveHourLimits !== false;
  globalThis.ORC_OFFER_PERMISSIONS = offersPermissionSwitch(ui);
  globalThis.ORC_PERMISSION_DEFAULT = permissionPreference(ui.permissionDefault);
  globalThis.ORC_STARTED_RUN_BACKGROUND = ui.startedRun === 'background';
  setCostCurrency(ui.costCurrency);
  globalThis.ORC_PR_PUSH_ACTION = prPushActionOf(cfg);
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
// Several windows can show this computer's runs, and each sees the same one
// become ready. The desktop app names the window that plays for them all. The
// others stop polling while they are hidden, so they take over quietly.
let soundsElsewhere = false;
export function playSoundsHere(here) {
  soundsElsewhere = !here;
  if (soundsElsewhere && document.hidden) silentCatchUp = true;
}
export const soundsPlayElsewhere = () => soundsElsewhere;
// What every sound asks before it plays, Settings' Play buttons aside: a
// meeting on your calendar silences Orc as ui.sounds off does (quiet.js),
// and windows viewing another computer, closed windows, hidden browser tabs,
// or windows another one plays for stay quiet.
export const soundsAreEnabled = () => soundsEnabled && !quietNow()
  && !(typeof isOtherComputerWindow === 'function' && isOtherComputerWindow())
  && !windowClosed && !soundsElsewhere && !isHiddenBrowserTab();
// Fires the sound chosen for one run's sound-state edge, gated
// by soundsAreEnabled(). The poll feeds it remembered states (below).
function maybePlaySoundForStates(prevState, nextState, { silent = false } = {}) {
  const kind = soundKindForStates(prevState, nextState);
  if (kind && !silent && soundsAreEnabled()) playSound(kind);
  return kind;
}

// Merging Orc restarts the daemon and reloads its webview; sessionStorage
// preserves the sound edge across that reload without replaying old tabs.
const SOUND_BASELINE_KEY = 'orcSoundStates';
const SOUND_SEEN_KEY = 'orcSoundStatesSeenAt';
const SOUND_BASELINE_MAX_AGE_MS = 15 * 60 * 1000;
let soundStates = null; // Map runId -> soundStateOf(meta)
const finishedSoundRows = new WeakMap();
let soundBaselineSaved = false;
let soundSettleTimer = null;
function loadSoundBaseline() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(SOUND_BASELINE_KEY) || 'null');
    const seen = Number(sessionStorage.getItem(SOUND_SEEN_KEY));
    if (raw && raw.states && Date.now() - Math.max(raw.at, seen) < SOUND_BASELINE_MAX_AGE_MS)
      return new Map(Object.entries(raw.states));
  } catch (e) {}
  return new Map();
}
function saveSoundBaseline(now, changed) {
  // A title or artifact edit keeps the baseline fresh across reloads without
  // serializing every finished run. Retry a failed save before marking it fresh.
  try {
    if (!changed && soundBaselineSaved) {
      sessionStorage.setItem(SOUND_SEEN_KEY, String(now));
      return;
    }
    soundBaselineSaved = false;
    sessionStorage.setItem(SOUND_BASELINE_KEY,
      JSON.stringify({ at: now, states: Object.fromEntries(soundStates) }));
    soundBaselineSaved = true;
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
  let changed = soundStates.size !== runs.length;
  let wake = Infinity;
  runs.forEach(r => {
    const meta = r.meta || {};
    const prev = soundStates.get(r.id);
    const until = mergeWrappingUpUntil(meta);
    if (until !== null && until > now && until < wake) wake = until;
    // Polls keep the same row for unchanged history. A manual status edit
    // can mutate it in place, and an active plan or fork can expire by clock.
    const held = finishedSoundRows.get(r);
    if (held && held.state === prev && held.meta === meta
        && held.status === meta.status && held.files === r.files) {
      next.set(r.id, prev);
      return;
    }
    const state = carrySoundState(prev, soundStateOf({ meta, files: r.files }, now));
    if (state.settled && !meta.forkingSince
        && ['merged', 'merged-to-parent', 'complete', 'cancelled', 'failed'].includes(meta.status)) {
      finishedSoundRows.set(r, { meta, status: meta.status, files: r.files, state });
    }
    if (!changed && !sameJsonValue(prev, state)) changed = true;
    // The run list's edge cue follows the event, sound or none.
    noteSidebarEvent(r.id, maybePlaySoundForStates(prev, state, { silent }));
    next.set(r.id, state);
  });
  soundStates = next;
  pruneSidebarEvents(id => next.get(id));
  saveSoundBaseline(now, changed);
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
// A run a package's start choice opened stays closed until packages have started:
// its own may open it on a tab of its own, and it would land on Chat instead.
const waitsForItsPackage = (run, tab) => !appPluginsSettled() && Boolean(run?.meta?.startChoice) && tab !== CHAT_KEY;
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
    if (gen !== routeLoadGen) return;
    routeLoading = false;
    // A page that could not load leaves the main area empty, and says why in a toast.
    if ($('empty')?.hidden === false) setMainPlaceholder();
  });
}
if (typeof window !== 'undefined') window.addEventListener('orc-plugins-changed', () => {
  if (runs.some(run => run.meta?.startChoice)) renderList();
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
// Themes and the theme creator cover the whole window. Each opens from the other
// and from Settings, so closing Themes or Settings looks past those pages to the
// screen beneath them.
function onThemesPage(h) { return h === 'themes' || Boolean(h?.startsWith('themes/')); }
function inThemesFamily(h) { return onThemesPage(h) || h === 'new-theme'; }
let themesCameFrom = null;
function hashRunId(hash) { return decodeURIComponent((hash || '').split('/')[0] || ''); }
function staysOnRun(fromHash, toHash) {
  const fromRunId = hashRunId(fromHash);
  return fromRunId !== '' && fromRunId === hashRunId(toHash);
}

let runLinkChoice;
let runLinkRequest;
let runLinkTransfer = Promise.resolve();

function beginRunLink() {
  runLinkRequest?.controller.abort();
  const controller = new AbortController();
  const from = location.hash;
  const active = () => !controller.signal.aborted && location.hash === from;
  const deadline = message => setTimeout(() => {
    if (active()) showToast(message);
    controller.abort();
  }, 10000);
  runLinkRequest = { controller, from };
  return { signal: controller.signal, active, deadline };
}

function cancelRunLink() {
  runLinkRequest?.controller.abort();
  runLinkRequest = null;
  runLinkChoice?.dismiss();
  runLinkChoice = null;
}

function openRunDestination(owner, hash) {
  if (refuseAsleep(owner)) return;
  if (!owner?.href) {
    showToast(owner?.hint || 'Can’t reach this run’s computer. Check Account & devices and try again.');
    return;
  }
  // The switch leaves the whole page, including an editor a plugin may hold open.
  const target = linkedId(owner.peerId || owner.id, hash.slice(1));
  if (beforePluginRoute(target, undefined, prevHash)?.stop) return;
  if (owner.connect || owner.href.startsWith('https://')) {
    location.assign(new URL(hash, owner.href).href);
    return;
  }
  // Let an aborted exchange release openLaptop's lock before starting the next.
  const { active, deadline, signal } = beginRunLink();
  runLinkTransfer = runLinkTransfer.then(async () => {
    if (!active()) return;
    const timer = deadline('Couldn’t switch computers. Try the link again.');
    try {
      await openLaptop(owner.id, hash, { list: captureSidebarSwitchState() }, destination => {
        if (active()) leaveForLaptop(destination);
      }, signal);
    } finally {
      clearTimeout(timer);
    }
  });
  return runLinkTransfer;
}

async function followRunLink(link, fromRoute = false) {
  const { active, deadline, signal } = beginRunLink();
  // A plugin can register its own route while discovery is in progress.
  const local = () => !link.owner && (runById(link.id) || pluginViewFamily(link.hash.slice(1)));
  // A newly opened run can be ahead of the local poll. Apply the whole
  // refresh to the current screen, even if the destination never turns up.
  if (!link.owner) {
    const failure = 'Couldn’t check this computer for the run. Try the link again.';
    const timer = deadline(failure);
    let checked = false;
    try {
      if (!appPluginsSettled()) {
        await waitForPoll(whenAppPluginsReady(), signal);
        if (!active()) return;
        if (local()) { location.hash = link.hash; return; }
      }
      await refresh({ force: true, signal, onFresh: () => { checked = true; } });
    } finally {
      clearTimeout(timer);
    }
    if (!active()) return;
    if (local()) { location.hash = link.hash; return; }
    if (!checked) return showToast(failure);
  }
  await waitForLaunchLaptops({ timeout: 10000 });
  if (!active()) return;
  const result = link.owner ? { owner: runLinkOwner(link.owner) } : await runLinkDestinations(link.id, signal);
  if (!active()) return;
  if (result?.owner?.current || local()) {
    if (fromRoute) location.replace(link.hash);
    else location.hash = link.hash;
    return;
  }
  // A bookmarked owner link has already changed the URL. Don't replay it on Back.
  if (fromRoute) {
    history.replaceState(history.state, '', '#' + (prevHash || 'new'));
    if (!prevHash) route();
  }
  if (!result) return showToast('Couldn’t check every computer for this run. Try the link again.');
  if (!result.choices) return openRunDestination(result.owner, link.hash);
  if (!result.choices.length) return showToast('Couldn’t find this run. Check the link and try again when its computer is online.');
  const prompt = result.duplicate ? 'More than one computer has this run.'
    : result.incomplete ? 'Couldn’t check every computer. Choose a match.' : 'Which computer has this run?';
  runLinkChoice = toast(prompt, {
    duration: Infinity,
    actions: result.choices.map(item => ({
      label: item.name,
      onClick: () => openRunDestination(launchLaptops.find(entry => entry.id === item.id && !entry.current), link.hash),
    })),
  });
}

export function route(event) {
  // A run update also routes the current screen while a link is pending.
  if (runLinkRequest?.from !== location.hash || event?.oldURL) cancelRunLink();
  if (event && typeof document !== 'undefined' && document.documentElement?.hasAttribute?.('data-qa-open')) {
    hideEmbeddedQa({ restoreFocus: false, restoreHash: false, refreshRun: false });
  }
  routeWaitsForPlugins = false;
  routeLoadGen++;
  routeLoading = false;
  if (/^#(?:@|%40)/.test(location.hash)) {
    const link = connectedRunRoute(location.hash);
    if (link) return followRunLink(link, true);
  }
  let hash = location.hash.slice(1);
  if (!runById(hashRunId(hash))) unmountMainTab();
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
  // The review and QA cards moved from General to their plugins' own pages.
  const movedSettings = movedSettingsHash(hash);
  if (movedSettings) {
    history.replaceState(history.state, '', `#${movedSettings}`);
    hash = movedSettings;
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
    if (ticketId) revealBoardNote(ticketId);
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
  // Keep old dashboard bookmarks useful without adding a Back button stop.
  if (hash === 'servers' || hash === 'servers/') {
    history.replaceState(history.state, '', '#servers/logs');
    hash = 'servers/logs';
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
  const onServerLogs = hash === 'servers/logs' || hash.startsWith('servers/logs/');
  if (!onServerLogs) hideServers();
  if (hash !== 'settings/skills' && !hash.startsWith('settings/skills/')) hideSkills();
  hidePluginViews(hash);
  if (hash !== 'stats') hideStats();
  if (!onReadyPage(hash)) hideReady();
  if (!onRunGallery(hash)) hideRunGallery();
  // Every other view, not only the run fallthrough, ends a gallery theme preview.
  if (hash !== 'gallery') hideGallery();
  if (hash !== 'welcome') hideWelcome();
  if (hash !== 'new-theme') hideThemeCreator();
  if (!onThemesPage(hash)) hideThemePage();
  const cameFrom = prevHash;
  prevHash = hash;
  prevHashWasPluginView = !!pluginViewFamily(hash);
  releaseOpenRunRow(hashRunId(hash));
  if (inThemesFamily(hash) && !inThemesFamily(cameFrom)) themesCameFrom = cameFrom;
  if (inSettingsFamily(hash) && !inSettingsFamily(cameFrom)) {
    const origin = inThemesFamily(cameFrom) ? themesCameFrom
      : event?.oldURL && event.newURL === location.href ? new URL(event.oldURL).hash.slice(1) : cameFrom;
    if (!inSettingsFamily(origin)) settingsCameFrom = origin;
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
  if (onServerLogs) {
    return trackRouteLoad(showServers(hash));
  }
  if (showPluginView(hash)) return;
  if (hash === 'stats') {
    trackRouteLoad(showStats(focusDestination));
    return;
  }
  if (onReadyPage(hash)) {
    hideNewConversation();
    trackRouteLoad(showReady(hash));
    return;
  }
  if (onRunGallery(hash)) {
    hideNewConversation();
    trackRouteLoad(showRunGallery(hash));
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
  if (onThemesPage(hash)) {
    hideNewConversation();
    coverRunWithHome();
    trackRouteLoad(showThemePage(hash, themesCameFrom));
    return;
  }
  if (onQa) {
    trackRouteLoad(showQa(decodeURIComponent(hash.slice(3)) || null, focusDestination));
    return;
  }
  // `new` alone, or `new/<run-id>` to preselect that run's project + agent.
  if (hash === 'new' || hash.startsWith('new/')) {
    // A lazy screen like Settings may never hide Create before we return.
    if (cameFrom !== hash) ncAssistant?.edit();
    if (ncHandoff) {
      orcCloseOverlays();
      if (ncHandoff.prompt !== null) prefillNewConversation(ncHandoff.prompt, null, null, ncHandoff.project);
      else if (ncHandoff.project) ncPrefillProject = ncHandoff.project;
    }
    const show = () => showNewConversation(decodeURIComponent(hash.slice(4)) || null, focusDestination);
    if (ncRevisions().sent) {
      return trackRouteLoad(ncRetireMovedDraft().then(() => {
        if (location.hash.slice(1) === hash) show();
      }));
    }
    show();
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
      && (!destination || waitsForItsPackage(destination, rest.join('/')))) {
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
  } else {
    // Nothing to open, such as once the run on screen is deleted: ask for a run, not for what the page first waited for.
    setMainPlaceholder();
  }
}

const VIEW_FAMILIES = { stats: 'activity', ready: 'ready', 'run-gallery': 'run-gallery', timings: 'activity', tickets: 'new', changelog: 'changelog', servers: 'servers',
  welcome: 'welcome', new: 'new', 'new-theme': 'new-theme', themes: 'themes', qa: 'qa', gallery: 'gallery', instructions: 'settings' };
function viewFamily(hash) {
  if (isSettingsHash(hash)) return 'settings';
  if (pluginViewFamily(hash)) return pluginViewFamily(hash);
  const [head] = (hash || '').split('/');
  return VIEW_FAMILIES[head] || (head ? 'run' : 'empty');
}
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
  if (alreadyRoutedLaunch(event)) return;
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
  // Revisions and feedback can change without changing the file list.
  return Boolean(a && b) && a.id === b.id && a.mtime === b.mtime && sameJsonValue(a, b);
}

function sameOpenRun(a, b) {
  if (a === b) return true;
  if (!a || !b || !!a.pending !== !!b.pending) return false;
  // Session activity alone must not remount a pending placeholder.
  return sameJsonValue(a.files, b.files) && sameJsonValue(a.versions, b.versions)
    && (!!a.pending || (sameJsonValue(a.meta, b.meta) && sameJsonValue(a.planLatestFeedback, b.planLatestFeedback)));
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
  if (!live.length) return settled;
  const liveIds = new Set(live.map(run => run.id));
  const merged = [];
  let i = 0;
  for (const run of settled) {
    if (liveIds.has(run.id)) continue;
    while (i < live.length && (live[i].mtime || 0) >= (run.mtime || 0)) merged.push(live[i++]);
    merged.push(run);
  }
  while (i < live.length) merged.push(live[i++]);
  return merged;
}

function applyRunsDelta(baseRows, delta) {
  if (!delta.removed.length && !delta.upserted.length) return baseRows;
  const removed = new Set(delta.removed);
  const edits = new Map(delta.upserted.map(run => [run.id, run]));
  const rows = [];
  for (const run of baseRows) {
    if (removed.has(run.id)) continue;
    rows.push(edits.get(run.id) || run);
    edits.delete(run.id);
  }
  for (const added of edits.values()) rows.push(added);
  return rows.sort((a, b) => (b.mtime || 0) - (a.mtime || 0));
}

function applyRunParts(live, settled, reuse = true) {
  const previous = reuse && runs.length ? runListIndex(runs) : null;
  const merged = holdLocalChanges(launchAttempts.reconcile(mergeRunParts(live, settled)));
  setRuns(previous ? reuseUnchangedRuns(merged, previous.byId) : merged);
  return previous;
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

function fetchRunsPart(part, etag, deltaBase = null, { swr = false, refresh = false, signal } = {}) {
  const linkView = Boolean(globalThis.ORC_LINK_VIEW);
  if (part === 'live' && swr && !refresh) {
    const early = globalThis.orcTakeLaptopRead?.('/api/runs');
    if (early) return early.then(response => response || fetchRunsPart(part, etag, deltaBase, { swr, refresh, signal }));
  }
  return fetch('/api/runs', {
    signal,
    cache: 'no-store',
    headers: {
      'X-Orc-Runs-Part': part,
      ...(part === 'live' && swr && !linkView && !refresh && !etag && !deltaBase ? { 'X-Orc-Runs-First': '1' } : {}),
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
// part has nothing newer (a linked laptop's saved pair), is returned
// as is.
//
// renderKey is what refresh() compares to decide whether to repaint. It
// carries the settled tag as well as the live tag: a change only among
// settled runs leaves the live rows identical, and must still repaint.
async function fetchRunParts({ force = false, deferSettled = null, refreshFresh = false, signal } = {}) {
  let settledEtag = lastSettledEtag, settledRows = lastSettledRows;
  const liveEtag = lastLiveEtag, liveRows = lastLiveRows;
  const swr = !force && !refreshFresh && lastRunsStr === null;
  for (let attempt = 0; ; attempt++) {
    const liveIfNoneMatch = !force && attempt === 0 ? lastRunsEtag : null;
    const liveDeltaBase = attempt === 0 ? liveEtag : null;
    const response = await fetchRunsPart('live', liveIfNoneMatch, liveDeltaBase, { swr, refresh: refreshFresh, signal });
    if (response.status === 304) return { response };
    // An asleep linked laptop answers 503 with an error object; refresh()
    // counts a throw as a missed poll and keeps the list it shows.
    if (!response.ok) throw new Error(`run list: ${response.status}`);
    let finalResponse = response;
    let body = await finalResponse.text();
    let live = parseRunsPartBody(body, finalResponse, liveDeltaBase, liveRows);
    if (live === null) {
      finalResponse = await fetchRunsPart('live', null, null, { refresh: refreshFresh, signal });
      if (!finalResponse.ok) throw new Error(`run list: ${finalResponse.status}`);
      body = await finalResponse.text();
      live = JSON.parse(body);
    }
    const stale = finalResponse.headers?.get?.('X-Orc-Link-Stale') === '1'
      || (swr && Boolean(finalResponse.headers?.get?.('X-Orc-Link-Cache')));
    if (finalResponse.headers.get('X-Orc-Runs-First') === '1') {
      // A cold local list has no settled tag yet. An archived deep link
      // needs the full pair before routing. Other views can paint now and
      // use the same immediate refresh as a saved linked-computer list.
      if (!deferSettled?.(live)) {
        if (force) throw new Error('Unexpected partial run list');
        return fetchRunParts({ force: true });
      }
      return { response: finalResponse, body, live, liveEtag: null, renderKey: `first\n${body}`,
        settledEtag: null, settledRows: [], consistent: false, stale: true };
    }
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
      const settled = await fetchRunsPart('settled', settledEtag, settledBase, { signal });
      if (settled.status !== 304 && !settled.ok) throw new Error(`settled runs: ${settled.status}`);
      nothingNewer = settled.status === 304 || settled.headers.get('ETag') === settledEtag;
      if (!nothingNewer) {
        const settledBody = await settled.text();
        const parsedSettled = parseRunsPartBody(settledBody, settled, settledBase, settledRows);
        if (parsedSettled !== null) {
          settledRows = parsedSettled;
          settledEtag = settled.headers.get('ETag');
        } else {
          const fullSettled = await fetchRunsPart('settled', null, null, { signal });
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

function initialViewNeedsSettled(liveRows) {
  const head = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
  if (head === 'stats' || head === 'run-gallery') return true;
  if (!head) return liveRows.length === 0;
  if (PAGE_ROUTES.has(head) || pluginViewFamily(head)) return false;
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
      const previous = applyRunParts(lastLiveRows, settledRows);
      renderList({ trustRunRefs: true });
      const head = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
      if (head && !PAGE_ROUTES.has(head) && !pluginViewFamily(head)
        && !previous?.byId.has(head) && runById(head)) {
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
  if (disconnected) {
    root.dataset.viewerDisconnected = '';
    // The computer switcher also needs the lost host. The portal doesn't.
    if (root.classList.contains('orc-ios-app') && location.port === '4189') {
      $('conn').replaceChildren('Reconnecting… ', Object.assign(document.createElement('a'), {
        href: 'orc-connect://choose', textContent: 'Choose another connection',
      }));
    } else if (/^https:\/\/mac-[0-9a-f]{32}\.orc\.tools$/.test(location.origin)) {
      $('conn').replaceChildren('Reconnecting… ', Object.assign(document.createElement('a'), {
        href: 'https://connect.orc.tools/', rel: 'noreferrer', textContent: 'Choose a machine',
      }));
    }
  } else delete root.dataset.viewerDisconnected;
  document.dispatchEvent(new CustomEvent('orc-viewer-connection', { detail: { disconnected } }));
}
let refreshWaiters = [];
let runsPushedByServer = false;
let lastRunsPollAt = 0;
export const runsPushedLive = () => runsPushedByServer;
export const runPollFallbackDue = (ms) => Date.now() - lastRunsPollAt >= ms;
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

// A link may stop waiting for shared work without cancelling a background poll.
function waitForPoll(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return;
  let stop;
  const cancelled = new Promise(resolve => { stop = () => resolve(); });
  signal.addEventListener('abort', stop);
  return Promise.race([promise, cancelled]).finally(() => signal.removeEventListener('abort', stop));
}

export async function refresh({ force = false, openingHash, onFresh, signal, reapply = false, background = false } = {}) {
  if (signal?.aborted) return;
  if (refreshing) {
    if (!force) return;
    let waiter;
    const pending = new Promise(resolve => { waiter = resolve; });
    refreshWaiters.push(waiter);
    await waitForPoll(pending, signal);
    if (signal?.aborted) {
      refreshWaiters = refreshWaiters.filter(entry => entry !== waiter);
      return;
    }
    return refresh({ force: true, openingHash, onFresh, signal, reapply });
  }
  if (document.hidden && !force
    && (!background || isOtherComputerWindow() || windowClosed || !hiddenPollDue())) return;
  refreshing = true;
  const queueRevision = mergeQueueRevision;
  let appliedSnapshot = false;
  let pollSucceeded = false;
  const catchUp = silentCatchUp && (!document.hidden || background) && !windowClosed;
  try {
    if (deferredSettledPromise) await waitForPoll(deferredSettledPromise, signal);
    if (signal?.aborted) return;
    const isFirstLoad = lastRunsStr === null;
    let response, parts;
    try {
      // Conditional: most polls find nothing new, and the payload is several
      // megabytes. A 304 skips the transfer, the parse and everything below
      // it — without this the poll blocks the main thread for a few hundred
      // milliseconds every tick, which is what made navigation feel sticky.
      parts = await fetchRunParts({
        force, signal,
        refreshFresh: staleRunsPending || Boolean(onFresh),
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
      if (signal?.aborted) return;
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
      if (homeShowing()) showBoardNotes();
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
    } else if ((await waitForPoll(syncSettledRuns(sidebarSettledEtag), signal)) || priorityChanged) {
      renderList();
    }
    if (signal?.aborted || response.status === 304 || queueRevision !== mergeQueueRevision) return;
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
    if (parts.consistent && !parts.stale) onFresh?.();
    // A local override may have expired while the host's bytes stayed the same.
    if (!reapply && str === lastRunsStr) return;
    const firstLoad = lastRunsStr === null;
    const prevRuns = runs;
    lastRunsStr = str;
    const previous = applyRunParts(parts.live, parts.settledRows, !firstLoad);
    if (newConvInited && homeShowing()) ncRenderHeader();
    renderList({ trustRunRefs: !firstLoad });
    if (firstLoad) markFirstPaintReady();
    appliedSnapshot = true;

    if (previous) {
      const msgs = [];
      const selectedRunId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
      runs.forEach(r => {
        const prev = previous.byId.get(r.id);
        if (!prev || prev === r) return;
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
        const open = page => {
          if (location.hash) return;
          openingInitialView = true;
          location.hash = page;
        };
        if (runs.length) open('new');
        else firstPage().then(open);
      } else if (!newConvInited || $('new-view').hidden || prevHash !== location.hash.slice(1)) {
        // A plugin's page and Settings load after the list, so the wait for them has its own words.
        $('empty').hidden = false;
        setMainPlaceholder({ message: 'Loading…', loading: true, late: true });
        openingInitialView = true;
        route();
      }
      return;
    }

    const hashId = decodeURIComponent(location.hash.slice(1).split('/')[0] || '');
    // '#stats' Activity is derived from the runs list — repaint it in place when
    // the poll brings new/changed runs (no openRun path for it).
    if (hashId === 'stats') {
      if (!$('stats-view').hidden) activityPageMod?.refreshActivityPage();
      return;
    }
    // Every other page of Orc's owns its own state once loaded, and polling must
    // never rebuild over unsaved input.
    if (!hashId || PAGE_ROUTES.has(hashId) || pluginViewFamily(hashId)) return;
    const prevRun = previous?.byId.get(hashId);
    const newRun = runById(hashId);
    if (!newRun) return;
    // A run a plan started shows the plan in its Plan tab (and a paired
    // build in its Chat), so a step started from the plan repaints them too.
    const currentTab = location.hash.slice(1).split('/').slice(1).join('/') || null;
    // Candidate status and evidence can change while the parent row stays the same.
    const evalsOpen = newRun.meta?.route === 'evals' && currentTab === EVALS_REPORT;
    if (evalsOpen || !sameOpenRun(prevRun, newRun)
      || !sameJsonValue(planOf(prevRun, prevRuns)?.meta, planOf(newRun, runs)?.meta)
      || !sameJsonValue(reviewsForRun(hashId, prevRuns, previous.byId, previous.reviewsByParent), reviewsForRun(hashId))) {
      // Never replace a live Control form under the user's cursor. Mark the
      // snapshot dirty so the first poll after focus leaves paints new state.
      if (currentTab === CONTROL_KEY && $('content').contains(document.activeElement)) {
        lastRunsStr = '';
        lastRunsEtag = null;  // ditto: the next poll must return a body to repaint from
        return;
      }
      if (waitsForItsPackage(newRun, currentTab)) return;   // route() opens it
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

// Before plugins register, keep the original address on links to other ports.
// On click the known port identifies the computer. It routes the tab itself.
bindPluginLinks((hash, local, clicked) => pluginViewFamily(hash)
  || (!local && !clicked && !appPluginsSettled() && !/\d{8}-\d{4}/.test(hash.split('/')[0])));

// Resolve the computer before a fragment click can add a history entry.
// Local links, modified clicks and links handled by another view stay native.
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const anchor = event.target.closest?.('a[href]');
  if (!anchor || anchor.hasAttribute('download') || !anchor.hash) return;
  const fragment = anchor.getAttribute('href').startsWith('#');
  if (anchor.target && anchor.target !== '_self' && (fragment || anchor.target !== '_blank')) return;
  if (!fragment && (!anchor.closest('.chat') || !plainRunId(anchor.hash))) return;
  const hash = fragment ? anchor.hash : inAppHash(anchor.href, { clicked: true });
  if (!hash) return;
  const link = connectedRunRoute(hash);
  if (!fragment && !link) return;
  const id = link ? null : plainRunId(hash);
  if (!link && (!id || pluginViewFamily(hash.slice(1)))) return;
  cancelRunLink();
  if (id && runById(id)) return;
  event.preventDefault();
  followRunLink(link || { id, hash });
});

document.addEventListener('keydown', e => {
  // A plain key such as / never matches while a field has focus.
  if (!shortcutMatches('search', e)) return;
  e.preventDefault();
  openSearch({ select: true });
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
  if (composerActive() && ncWholeRun) {
    if (!ncBusy) $('nc-whole-model').toggle();
    return true;
  }
  if (composerActive() && $('nc-model')) {
    ncAssistant?.edit(true);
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
  if (!composerActive() || !ncSelection || (ncWholeRun && ncBusy)) return false;
  const toggle = $(ncWholeRun ? 'nc-whole-fast' : 'nc-fast');
  if (toggle.hidden) return false;
  toggle.activate();
  return true;
}
window.orcRunFastModeShortcut = orcToggleFastMode;

// One step of the composer's effort, up or down; false outside the composer.
function orcStepEffort(step) {
  if (!composerActive() || (ncWholeRun && ncBusy) || !$('nc-effort')) return false;
  const slider = $(ncWholeRun ? 'nc-whole-effort' : 'nc-effort');
  if (typeof slider.step === 'function') slider.step(step);
  else ensureLaunchControls().then(() => $('nc-effort')?.step?.(step)).catch(() => {});
  return true;
}
window.orcStepEffort = orcStepEffort;

// The arrow beside the composer's button, disabled while its menu has nothing
// to offer (ncSyncIntent).
function ncStartMenu() {
  const overlayOpen = [...document.querySelectorAll('orc-dialog[open], #lightbox.open')]
    .some(el => (el.dialogEl ? el.dialogEl.open : true));
  const start = $('nc-start');
  return composerActive() && !overlayOpen && !ncWholeRun && start?.show && !start.disabled ? start : null;
}

// Opens the start menu on the choice Enter runs, or closes it. Closing it by
// key puts the cursor back in the prompt. False when there is no menu to open.
function orcToggleStartMenu() {
  const start = ncStartMenu();
  if (!start) return false;
  const focusPrompt = () => requestAnimationFrame(() => $('nc-prompt')?.focus());
  if (start.open) {
    start.close();
    focusPrompt();
    return true;
  }
  start.show();
  start.querySelector('[data-start-choice][aria-checked="true"]:not([hidden], :disabled)')?.focus();
  start.addEventListener('close', event => { if (event.detail?.reason === 'escape') focusPrompt(); }, { once: true });
  return true;
}
window.orcToggleStartMenu = orcToggleStartMenu;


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
  if (!composerActive() || $(ncWholeRun ? 'nc-whole-fast' : 'nc-fast')?.hidden) return;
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

// Open or close the composer's start menu with ⌘B (Ctrl+B off a Mac).
// Off a Mac the terminal keeps Ctrl+B for tmux, same as the side panel.
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || !shortcutMatches('build-mode', e)) return;
  if (!SHORTCUT_IS_MAC && e.ctrlKey && $('run-terminal')?.contains(document.activeElement)) return;
  if (!ncStartMenu()) return;
  e.preventDefault();
  if (!e.repeat) orcToggleStartMenu();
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
  hasRunSnapshot, refresh, route, prefillNewConversation, openStartedChat, composeWith, openPlanComposer, openContextComposer, ncSwitchProject,
  ncChooseLaunchProject, restoreFailedLaunchPrompt, applyUiConfig, applyMergeQueueChanges, syncSettingsPowerMode,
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
