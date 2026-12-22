// orc-ui: Settings screen form rendering, project settings, and persistence.

import { applyUiConfig, refresh, setNewConvPendingProject, settingsCameFrom } from './activity.js';
import { projectSettingsHash, settingsProjectForPath } from './settings-state.js';
import { cachedConfigData, fetchConfigData, normPath } from './config-data.js';
import { $, CONTROL_KEY, POWER_MODES, RUN_MODE_LABEL, announce, esc, powerModeOf, queueBuildsOnlyOf, queueRunsAtOnceOf, runs, setSidebarProjectOrder } from './core.js';
import { focusControl, projectIconHtml, renderList } from './filters.js';
import { mountRecordingSettings } from './qa-director-settings.js';
import { qaBrowserEnabled } from './qa-launch.js';
import { qaOpensInPlaceByDefault, qaOwnWindow, setQaOwnWindow } from './qa-picker.js';
import { PROACTIVE_PLANNING_DEFAULT, PR_REVIEW_DEFAULT, QA_CHAT_DEFAULT, QA_CHAT_EFFORTS, offersPermissionSwitch, permissionPreference, prReviewChoice, proactivePlanningChoice, qaChatChoice } from './launch-options.js';
import { modelLabel } from './run-presentation.js';
import { modelIsHidden, subscribeModelCatalog, syncModelCatalog } from './model-catalog.js';
import { reducedMotion } from './motion.js';
import { automuteDuringMeetings, meetingCalendarConnected, quietNow, setAutomuteDuringMeetings } from './quiet.js';
import { ADD_SOUND, NO_SOUND, SOUND_EVENTS, allSounds, defaultEventSound, eventSound, eventSoundsToSave, playChoice, playSound, setCustomSounds, setSoundVolume, soundVolume } from './sound.js';
import { setShortcutOverrides, shortcutOverridesForConfig, shortcutRecordingActive } from './shortcuts.js';
import { mountPluginAccounts } from './app-plugins.js';
import { cloudHarness, enabledHarnesses, harnessRunsIn, pluginEnabled } from './harnesses.js';
import { createStandaloneSelection } from './launch-selection.js';
import { ensureLaunchControls } from './secondary-screens.js';
import { launchCatalogState, refreshLaunchCatalogs } from './launch-picker.js';
import { launchLaptops } from './linked-runs.js';
import {
  decodeDefaultMachine, defaultMachineHintText, defaultMachineMatchesComputer,
  defaultMachineSame, encodeDefaultMachine, projectDefaultMachine, writeProjectDefaultMachine,
} from './default-machine.js';
import { openUbuntuStorage } from './ubuntu-storage.js';
import { openQueueModeModal } from './queue-mode-modal.js';
import { devServerFieldsHtml, devServerValues, projectWorktreeServer, writeProjectWorktreeServer } from './dev-server-fields.js';
import { linkSettingsHtml, wireLinkSettings } from './link.js';
import { fastModeSettingsHtml } from './fast-mode-settings.js';
import { mountPluginSettings, pluginSettingsHtml, renderPluginSettingsDetail, unmountPluginSettingsDetail } from './plugin-settings.js';
import { mountSecretSettings, secretSettingsHtml } from './secrets.js';
import { mountThemeGallery, motionVisualsCardHtml, themeGalleryCardHtml } from './theme-gallery.js';
import { mountSidebarNavSettings, sidebarNavCardHtml } from './sidebar-nav-settings.js';
import { mountSettingsSections, settingsRowHtml, settingsSectionGroupHtml, settingsSectionsHtml } from './settings-sections.js';
import { connectSettingsHtml, githubSettingsHtml, devicesSettingsHtml, mountConnect } from './cloud-account.js';
import { connectOwner } from './connect-status.js';
import { accountLoginsHtml, mountAccountLogins } from './account-logins.js';
import { reloadHiddenUsage } from './provider-usage.js';
import { locationRow, mountProjectLocation } from './project-location.js';
import { openAddProject } from './dialogs.js';
import { githubRepoName, projectRepos } from './project-repos.js';
import { attachPathComplete } from './path-complete.js';
import { mountShortcutSettings, shortcutSettingsHtml } from './shortcut-settings.js';
import { fileActionsSettingsHtml } from './files-panel.js';
import { mountFileActionsSettings, unmountFileActionsSettings } from './files-browser-settings.js';
import { mountStorageUsage, storageLimitOptionsHtml, storageUsageHtml, writeStorageLimit } from './storage-usage.js';
import { mountT3codeImport, t3codeImportCardHtml } from './t3code-import.js';
import { deactivateInstructions, instructionsPanelHtml, mountInstructionsSettings } from './instructions.js';
import { activateOrchestrate, deactivateOrchestrate, orchestratePanelHtml } from './orchestrate.js';
import { activateIntegrations, deactivateIntegrations, integrationsPanelHtml, writeIntegrations } from './integrations.js';
import {
  PERMISSION_OPTIONS, STARTED_RUN_KEY, STARTED_RUN_OPTIONS, startedRunOption,
  syncSettingsActions, SETTINGS_TABS_WITHOUT_CONFIG, settingsTabViewPanelsHtml, syncSettingsTabView,
  setSettingsDeferredData, settingsDeferredData, settingsPanelHtml, settingsTabFromHash, settingsTabsHtml, setConnectAdmin,
  wireSettingsTabs, projBoolFields, RETIRED_PROJECT_KEYS, defaultShipAction, devServerSetupUnused,
  MERGE_INTO_CHOICES, PROJECT_SHIP_ACTIONS, projectMergeInto, projectMergeBranchRecent, projectShipOverride,
  ringDevServerSetup, shipActionLabel, shipDefaultCardHtml, SHIP_ACTION_SETTINGS_HASH,
  branchExample, writeDefaultShipAction,
  writePrPushAction, writeProjectShipAction, QUEUE_RUNS_AT_ONCE_OPTIONS, RUNS_AT_ONCE_OPTIONS, projectRunsAtOnce, writeProjectRunsAtOnce,
  projectGeneratedFiles, writeProjectGeneratedFiles, generatedFileRuleRowHtml, projectDeployCommand,
  writeProjectDeployCommand, projectLiveUrl, writeProjectLiveUrl, projectDeployEnvironment,
  writeProjectDeployEnvironment, projectMergeBranch, writeProjectMergeBranch, flushSettingsSave, focusSettingsHeading, keepDevServerSetupInView,
  mergedRepoEntry, projectDeleteBlockersHtml, projectDeleteCountsHtml, projectFieldChecked, projectIndexRowHtml,
  busiestProjectRuns, sortSettingsProjects, projectKeyFromSettingsHash, projectName, projectOrderFromConfigPayload, projectSettingsTargetHash,
  projectSearchMatches, revealSettingsAnchor, scheduleSettingsSave, setSettingsData, setSettingsDirty,
  setSettingsPendingConfig, setSettingsRenderedHash, setSettingsReturnAnnouncement, setSettingsReturnFocusProject,
  setSettingsSaveQueued, setSettingsSaveTimer, setSettingsSaving, settingsControlNeedsDebounce, settingsData,
  settingsDirty, settingsPendingConfig, settingsRevision, settingsSaveQueued, settingsSaveTimer,
  settingsSaving, settingsSkeletonHtml, settingsStatusBarHtml, paintSettingsStatus, paintSettingsSaved,
  settingsViewActive, wireProjectDeleteRunLinks, writeProjectBoolean,
  bindSettingsForm, costCurrencyCardHtml, pluginIdFromSettingsHash, writeCostCurrency,
} from './settings.js';
export { flushSettingsSave, hideChangelog, hideSettings, settingsDeferredData, showChangelog, showSettings } from './settings.js';

document.addEventListener('orc:cloud-account', () => setConnectAdmin(connectOwner()));

export async function loadSettings({ useCache = false } = {}) {
  const activeProject = projectKeyFromSettingsHash();
  const revision = settingsRevision;
  const cached = useCache && (settingsData || cachedConfigData());
  const warm = cached && !cached.configError;
  let restoreThemeFocus = false;
  let restoreHeadingFocus = false;
  if (warm) {
    setSettingsData(cached);
    setSettingsRenderedHash(location.hash.slice(1));
    renderSettingsForm();
  } else {
    $('settings-view').innerHTML = settingsSkeletonHtml(
      '<p class="settings-loading pending-status" role="status">Loading settings…</p>', activeProject);
  }
  try {
    const data = await fetchConfigData({ fresh: !useCache, scope: 'full' });
    if (useCache && (revision !== settingsRevision || settingsDirty || settingsSaving)) return;
    // A refresh must not replace a control while the user is editing it.
    if (warm && $('settings-body')?.contains(document.activeElement)
        && !document.activeElement.matches('.settings-card[data-settings-anchor]') && !devServerSetupUnused()) return;
    const stripLastEdited = payload => (
      payload && Array.isArray(payload.projects)
        ? { ...payload, projects: payload.projects.map(({ lastEdited, ...rest }) => rest) }
        : payload
    );
    const activeTab = settingsTabFromHash();
    const showsLastEdited = activeTab === 'projects' || activeProject !== null;
    const unchanged = warm && JSON.stringify(showsLastEdited ? data : stripLastEdited(data))
      === JSON.stringify(showsLastEdited ? settingsData : stripLastEdited(settingsData));
    // Run counts change with every new run, so a refresh nearly always differs.
    // Rebuilding the form under Themes would reload every theme preview, and
    // rebuilding plugin detail pages or during shortcut recording drops state.
    const defer = warm && !unchanged && !data.configError && settingsViewActive
      && (SETTINGS_TABS_WITHOUT_CONFIG.has(activeTab)
        || pluginIdFromSettingsHash() !== null
        || shortcutRecordingActive());
    setSettingsDeferredData(defer ? data : null);
    if (!defer) setSettingsData(data);
    if (data.config) reloadHiddenUsage(data.config);
    setShortcutOverrides(data.config?.ui?.shortcuts);
    setSidebarProjectOrder(projectOrderFromConfigPayload(data));
    renderList();
    if (defer) return;
    setSettingsDirty(false);
    setSettingsSaveQueued(false);
    setSettingsPendingConfig(null);
    clearTimeout(settingsSaveTimer);
    setSettingsSaveTimer(null);
    if (!settingsViewActive || unchanged) return;
    restoreThemeFocus = document.activeElement === $('theme-btn');
    restoreHeadingFocus = document.activeElement === document.querySelector('#settings-head h2');
    if (settingsData.configError) {
      $('settings-view').innerHTML = settingsSkeletonHtml(
        '<p class="settings-note warn" role="status">config.json has a syntax error — fix it by hand, then retry</p>' +
        '<orc-button id="settings-retry" variant="ghost" size="compact">Retry</orc-button>', projectKeyFromSettingsHash());
      $('settings-retry').onclick = loadSettings;
    } else {
      setSettingsRenderedHash(location.hash.slice(1));
      renderSettingsForm();
    }
  } catch (e) {
    if (warm || !settingsViewActive) return;
    restoreThemeFocus = document.activeElement === $('theme-btn');
    $('settings-view').innerHTML = settingsSkeletonHtml(
      `<p class="settings-note">Couldn't load settings: ${esc(e.message)}</p><orc-button id="settings-retry" variant="ghost" size="compact">Retry</orc-button>`, projectKeyFromSettingsHash());
    $('settings-retry').onclick = loadSettings;
  }
  if (!settingsViewActive) return;
  if (restoreThemeFocus) focusControl($('theme-btn'));
  else if (!warm || restoreHeadingFocus) focusSettingsHeading();
  revealSettingsAnchor();
}

function projectDetailControlsHtml(p, repos, defaultAction, defaultInstructions = '') {
  // Historical missing keys remain on for existing projects. A newly added
  // project gets the same explicit profile as automatic first-run setup.
  const entry = mergedRepoEntry(repos, p.key || p.path);
  if (p.added) {
    entry.worktree ??= true;
    entry.attribution ??= false;
    if (p.initialShipAction) entry.shipAction ??= p.initialShipAction;
  }
  const wtVal = entry.worktree === true ? 'on' : entry.worktree === false ? 'off' : 'inherit';
  const toggle = f => `<orc-switch class="settings-check" id="proj-${f.key}" name="proj-${f.key}" data-proj-field="${f.key}" label="${esc(f.label)}" ${projectFieldChecked(entry, f) ? 'checked' : ''}></orc-switch>`;
  const controls = group => projBoolFields().filter(f => f.group === group).map(toggle).join('');
  const harnessSections = enabledHarnesses().filter(harness => harness.projectSettings).map(harness => `
      <div class="proj-item proj-switch-row" aria-describedby="hint-proj-${esc(harness.id)}">
        <p class="settings-subblock-title">${esc(harness.label)}</p>
        <div class="project-control-grid">${controls(harness.id)}</div>
        <p class="settings-hint" id="hint-proj-${esc(harness.id)}">${esc(harness.projectSettings.hint)}</p>
      </div>`).join('');
  // A count saved by hand above the menu's choices stays selectable.
  const shipOverride = projectShipOverride(entry);
  const instructions = typeof entry.prBodyInstructions === 'string' && entry.prBodyInstructions.trim()
    ? entry.prBodyInstructions : defaultInstructions;
  const instructionsSummary = projectInstructionsSummary(entry.prBodyInstructions, defaultInstructions);
  const genRules = projectGeneratedFiles(entry);
  const generatedSummary = projectGeneratedFilesSummary(genRules.length);
  const deployCommand = projectDeployCommand(entry);
  const deploySummary = projectDeploySummary(deployCommand);
  const liveUrl = projectLiveUrl(entry);
  const deployEnvironment = projectDeployEnvironment(entry);
  const liveSummary = projectLiveDeploymentSummary(liveUrl, deployEnvironment);
  const runsAtOnce = projectRunsAtOnce(entry);
  const runsAtOnceOptions = RUNS_AT_ONCE_OPTIONS.some(option => option.value === runsAtOnce) ? RUNS_AT_ONCE_OPTIONS
    : [...RUNS_AT_ONCE_OPTIONS, { value: runsAtOnce, label: `${runsAtOnce} at a time` }];
  const chevronRight = '<svg class="proj-chevron" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  return `<div class="settings-sections project-detail" data-project-settings-key="${esc(p.key || p.path)}">
    ${settingsSectionsHtml('Project settings', `
      <fieldset class="settings-fieldset proj-section" id="proj-section-delivery" data-section="delivery" data-section-icon="merge">
        <legend class="settings-label" id="proj-section-heading-delivery" tabindex="-1">Ship &amp; merge</legend>
        <div class="proj-rows">
          <div class="proj-item proj-row proj-ship-row">
            <div class="proj-row-left">
              <p class="proj-row-label" aria-hidden="true">Ship action</p>
              <p class="settings-hint proj-ship-summary" id="hint-proj-ship-action">${esc(projectShipHintText(shipOverride, defaultAction))}</p>
              <div class="proj-ship-help">
                <details class="proj-inline-help">
                  <summary>How Ship works${chevronRight}</summary>
                  <p>Choose the main button at Ship. A run can still use a different action from its menu.</p>
                  <p>Open PR keeps agents focused on your request. With a merge action, agents also fix related issues. Yeet it merges, pushes and settles the run.</p>
                  <p>Orc removes the worktree after a merge or once the PR is open.</p>
                </details>
                <a class="proj-default-link" href="${SHIP_ACTION_SETTINGS_HASH}">Change global default</a>
              </div>
            </div>
            <div class="proj-row-control">
              <orc-select id="proj-ship-action" name="proj-ship-action" data-proj-ship-action data-default-ship-action="${esc(defaultAction)}" label="Ship action" aria-describedby="hint-proj-ship-action">
                <option value="" ${shipOverride ? '' : 'selected'}>Use the default (${esc(shipActionLabel(defaultAction))})</option>
                ${PROJECT_SHIP_ACTIONS.map(action => `<option value="${action.value}" ${shipOverride === action.value ? 'selected' : ''}>${esc(action.label)}</option>`).join('')}
              </orc-select>
            </div>
          </div>
          ${projectMergeBranchFieldHtml(entry, (shipOverride || defaultAction) !== 'pr')}
          <details class="proj-item proj-folding" data-proj-folding="instructions">
            <summary>
              <span class="proj-row-label">PR instructions</span>
              <span class="proj-folding-value"><span data-proj-summary="instructions">${esc(instructionsSummary)}</span>${chevronRight}</span>
            </summary>
            <div class="proj-editor">
              <label class="sr-only" for="proj-pr-body-instructions">Pull request description instructions</label>
              <textarea id="proj-pr-body-instructions" name="prBodyInstructions" rows="7" aria-describedby="hint-proj-pr-body"
                        placeholder="Use Orc’s default instructions">${esc(instructions)}</textarea>
              <p class="settings-hint" id="hint-proj-pr-body">These instructions guide the PR description. Clear to restore the default. Orc keeps the PR template and required evidence.</p>
            </div>
          </details>
          <details class="proj-item proj-folding" data-proj-folding="generated" data-proj-generated-files>
            <summary>
              <span class="proj-row-label">Generated files</span>
              <span class="proj-folding-value"><span data-proj-summary="generated">${esc(generatedSummary)}</span>${chevronRight}</span>
            </summary>
            <div class="proj-editor">
              <p class="settings-hint">When both branches change a matching file, Orc can run a command to regenerate it.</p>
              <div class="gen-rules-list" id="proj-gen-rules">${genRules.map(generatedFileRuleRowHtml).join('')}</div>
              <div><orc-button id="proj-gen-add" type="button" variant="ghost" size="compact">Add rule</orc-button></div>
            </div>
          </details>
        </div>
      </fieldset>
      <fieldset class="settings-fieldset proj-section" id="proj-section-workspace" data-section="workspace" data-section-icon="workspace">
        <legend class="settings-label" id="proj-section-heading-workspace" tabindex="-1">Runs &amp; workspace</legend>
        <div class="proj-rows">
          ${projectDefaultMachineFieldHtml(p, entry)}
          <div class="proj-item proj-row">
            <div class="proj-row-left">
              <p class="proj-row-label" aria-hidden="true">Runs at once</p>
              <p class="settings-hint">On this computer only</p>
            </div>
            <div class="proj-row-control">
              <orc-select id="proj-runs-at-once" name="proj-runs-at-once" data-proj-runs-at-once label="Runs at once">
                ${runsAtOnceOptions.map(option => `<option value="${option.value}" ${runsAtOnce === option.value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
              </orc-select>
            </div>
          </div>
          <div class="proj-item proj-row proj-wt-wrap">
            <div class="proj-row-left">
              <p class="proj-row-label" aria-hidden="true">Managed worktree</p>
            </div>
            <div class="proj-row-control">
              <orc-select id="proj-wt" name="proj-wt" data-proj-worktree label="Managed worktree">
                <option value="inherit" ${wtVal === 'inherit' ? 'selected' : ''}>Default (on)</option>
                <option value="on" ${wtVal === 'on' ? 'selected' : ''}>On</option>
                <option value="off" ${wtVal === 'off' ? 'selected' : ''}>Off</option>
              </orc-select>
            </div>
          </div>
          ${projectDevServerHtml(entry, wtVal === 'off')}
        </div>
      </fieldset>
      <fieldset class="settings-fieldset proj-section" id="proj-section-deployment" data-section="deployment" data-section-icon="deploy">
        <legend class="settings-label" id="proj-section-heading-deployment" tabindex="-1">Deployment</legend>
        <div class="proj-rows">
          <div class="proj-item proj-deploy-command">
            <details class="proj-folding" data-proj-deploy data-proj-folding="deploy">
              <summary>
                <span class="proj-row-label">Deploy after merge</span>
                <span class="proj-folding-value"><span data-proj-summary="deploy">${esc(deploySummary)}</span>${chevronRight}</span>
              </summary>
              <div class="proj-editor">
                <div class="settings-field">
                  <label class="proj-editor-label" for="proj-deploy-command">Command</label>
                  <input id="proj-deploy-command" name="deployCommand" data-proj-deploy-command type="text"
                         maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                         aria-describedby="hint-proj-deploy" placeholder="sh tools/deploy.sh"
                         value="${esc(deployCommand)}">
                </div>
                <p class="settings-hint" id="hint-proj-deploy">Runs in the project checkout once the merge reaches origin. Leave empty to deploy by hand.</p>
              </div>
            </details>
            <div class="proj-suggest" data-proj-suggest="deploy" role="status" aria-live="polite" hidden></div>
          </div>
          <details class="proj-item proj-folding proj-live-deployment" data-proj-live-deployment data-proj-folding="live">
            <summary>
              <span class="proj-row-label">Live deployment</span>
              <span class="proj-folding-value"><span data-proj-summary="live">${esc(liveSummary)}</span>${chevronRight}</span>
            </summary>
            <div class="proj-editor">
              <div class="settings-field">
                <label class="proj-editor-label" for="proj-live-url">Live URL</label>
                <input id="proj-live-url" name="liveUrl" data-proj-live-url type="url"
                       maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                       aria-describedby="hint-proj-live-deploy" placeholder="https://example.com"
                       value="${esc(liveUrl)}">
              </div>
              <div class="settings-field">
                <label class="proj-editor-label" for="proj-deploy-env">GitHub environment</label>
                <input id="proj-deploy-env" name="deployEnvironment" data-proj-deploy-env type="text"
                       maxlength="200" autocomplete="off" spellcheck="false" translate="no"
                       aria-describedby="hint-proj-live-deploy" placeholder="Production"
                       value="${esc(deployEnvironment)}">
              </div>
              <p class="settings-hint" id="hint-proj-live-deploy">Where the run header’s live badge and Deployed card link once a merge is live. Leave both empty to follow GitHub’s primary production deployment.</p>
            </div>
          </details>
        </div>
      </fieldset>
      <fieldset class="settings-fieldset proj-section" id="proj-section-agents" data-section="agents" data-section-icon="agent" aria-describedby="hint-proj-agent">
        <legend class="settings-label" id="proj-section-heading-agents" tabindex="-1">Agents</legend>
        <div class="proj-rows">
          <div class="proj-item proj-switch-row">
            ${controls('agent')}
            <p class="settings-hint" id="hint-proj-agent">Credit Claude Code in commits and pull requests. Updates <code translate="no">.claude/settings.local.json</code> immediately.</p>
          </div>
          ${harnessSections}
        </div>
      </fieldset>
      <fieldset class="settings-fieldset proj-section cp-danger" id="proj-section-delete" data-section="delete" data-section-icon="trash">
        <legend class="settings-label" id="proj-section-heading-delete" tabindex="-1">Delete project</legend>
        <div class="proj-rows">
          <div class="proj-item proj-remove">
            <p class="settings-hint">Permanently removes this project’s Orc data. Your files and Git branches stay intact.</p>
            <orc-button id="project-delete-open" class="danger" variant="ghost" size="compact">Delete project…</orc-button>
          </div>
          <div id="project-delete-preview" role="status" aria-live="polite" aria-atomic="true"></div>
        </div>
      </fieldset>`)}
  </div>
  ${settingsStatusBarHtml()}`;
}

const PROJECT_SHIP_HINTS = {
  pr: 'Agents stick to the requested change.',
  merge: 'Merges into your target branch on this computer.',
  'merge-and-push': 'Pushes the merged branch to origin.',
  yeet: 'Merges, pushes to origin and settles the run.',
};

function projectShipHintText(value, defaultAction) {
  return PROJECT_SHIP_HINTS[value || defaultAction] || PROJECT_SHIP_HINTS.pr;
}

function projectInstructionsSummary(value, defaultInstructions = '') {
  const trimmed = String(value ?? '').trim();
  const def = String(defaultInstructions ?? '').trim();
  return trimmed && trimmed !== def ? 'Custom' : 'Orc default';
}

function projectGeneratedFilesSummary(count) {
  if (!count) return 'No rules';
  return count === 1 ? '1 rule' : `${count} rules`;
}

function projectDeploySummary(command) {
  return String(command ?? '').trim() || 'Manual';
}

function projectLiveDeploymentSummary(liveUrl, deployEnvironment) {
  const url = String(liveUrl ?? '').trim();
  if (url) {
    try {
      return new URL(url).hostname || url;
    } catch {
      return url;
    }
  }
  return String(deployEnvironment ?? '').trim() || 'GitHub default';
}

function projectHeaderHtml(p) {
  const name = projectName(p.path);
  const runTotal = Number(p.runCount) || 0;
  const runSummary = `${new Intl.NumberFormat().format(runTotal)} run${runTotal === 1 ? '' : 's'}`;
  return `<div class="project-detail-head">
      ${projectIconHtml(p.path, name)}
      <div class="project-detail-heading">
        <div class="project-detail-title-row">
          <h3 id="project-settings-title" tabindex="-1">${esc(name)}</h3>
          <span class="project-detail-count">${runSummary}</span>
        </div>
        <code class="project-detail-path" translate="no">${esc(p.path)}</code>
      </div>
    </div>`;
}

// Default machine: pick this computer, a linked computer with the project,
// or an enabled cloud harness hosted on this computer. Saved
// defaults stay selectable even when currently offline or unavailable so
// editing another setting never silently clears the choice.
export function projectDefaultMachineOptions(project, entry, {
  config = null, projects = [], laptops = [], catalogState = () => null,
  selfId = null, selfName = '', cloud = null,
} = {}) {
  const saved = projectDefaultMachine(entry);
  const current = Array.isArray(laptops) ? laptops.find(item => item.current) : null;
  const resolvedSelfId = current?.peerId || selfId || 'self';
  const resolvedSelfName = current?.name || selfName || 'This computer';
  const options = [{ value: '', choice: null, label: 'Ask each time', selected: !saved }];
  const addOption = (choice, label, { disabled = false } = {}) => {
    const selected = Boolean(saved && defaultMachineSame(saved, choice));
    options.push({ value: encodeDefaultMachine(choice), choice, label, selected, disabled });
  };
  const selfChoice = { kind: 'computer', id: resolvedSelfId, name: resolvedSelfName };
  addOption(selfChoice, resolvedSelfName);
  const projectLaunchKey = project?.launchKey || '';
  const projectCheckoutKey = project?.checkoutKey || '';
  let unavailable = '';
  for (const computer of Array.isArray(laptops) ? laptops : []) {
    if (computer.current) continue;
    const catalog = catalogState(computer.id);
    const hasCopy = Boolean(catalog?.rows?.some(row => (
      typeof row === 'string'
        ? Boolean(projectLaunchKey && row === projectLaunchKey)
        : Boolean((projectLaunchKey && row?.launchKey === projectLaunchKey)
          || (projectCheckoutKey && row?.checkoutKey === projectCheckoutKey))
    )));
    const computerId = computer.peerId || computer.id;
    const isSaved = Boolean(saved && saved.kind === 'computer' && defaultMachineMatchesComputer(saved, computer, resolvedSelfId));
    if (hasCopy) {
      const suffix = computer.asleep ? ' (asleep)' : catalog?.offline ? ' (unavailable)' : '';
      addOption({ kind: 'computer', id: computerId, name: computer.name }, `${computer.name}${suffix}`);
      if (isSaved && computer.asleep) {
        unavailable = `${computer.name} is asleep. Wake it up before starting runs there.`;
      } else if (isSaved && catalog?.offline) {
        unavailable = `${computer.name} is unreachable right now. Retry when it reconnects.`;
      }
    } else if (isSaved) {
      const stateLabel = computer.asleep ? 'asleep' : catalog?.offline ? 'unavailable' : catalog?.rows ? 'missing copy' : 'checking…';
      addOption({ kind: 'computer', id: computerId, name: computer.name }, `${computer.name} (${stateLabel})`);
      unavailable = computer.asleep
        ? `${computer.name} is asleep. Wake it up before starting runs there.`
        : catalog?.offline
          ? `${computer.name} is unreachable right now. Retry when it reconnects.`
          : catalog?.rows
            ? `This project’s copy is missing on ${computer.name}. Clone it there and retry.`
            : '';
    }
  }
  if (cloud && typeof cloud === 'object') {
    const offered = typeof harnessRunsIn === 'function' ? harnessRunsIn(cloud, config, project, projects) : true;
    const ownersKey = cloud.cloud?.githubOwnersConfig;
    const owners = ownersKey && Array.isArray(config?.[ownersKey]) ? config[ownersKey] : null;
    const owner = project?.githubOwner || '';
    const ownerAllowed = !owners || (Boolean(owner) && owners.some(item => String(item).toLowerCase() === String(owner).toLowerCase()));
    const cloudChoice = {
      kind: 'cloud',
      harness: cloud.id,
      label: cloud.label || cloud.id,
      hostId: resolvedSelfId,
      hostName: resolvedSelfName,
    };
    const isSavedCloud = Boolean(saved && saved.kind === 'cloud' && saved.harness === cloud.id
      && (!saved.hostId || saved.hostId === 'self' || saved.hostId === resolvedSelfId));
    if (offered && ownerAllowed) {
      addOption(cloudChoice, cloud.label || cloud.id);
    } else if (isSavedCloud) {
      addOption(cloudChoice, `${cloud.label || cloud.id} (unavailable)`);
      unavailable = !offered
        ? `${cloud.label || cloud.id} isn’t enabled for this project. Update its plugin settings and retry.`
        : !owner
          ? `This project has no GitHub remote, so ${cloud.label || cloud.id} can’t reach it.`
          : `The ${cloud.label || cloud.id} GitHub app isn’t installed on ${owner}.`;
    }
  }
  if (saved && !options.some(option => option.selected)) {
    const fallbackLabel = saved.kind === 'cloud'
      ? `${saved.label || saved.harness}${saved.hostName ? ` on ${saved.hostName}` : ''} (unavailable)`
      : `${saved.name || saved.id} (unavailable)`;
    addOption(saved, fallbackLabel);
    if (saved.kind === 'cloud') {
      unavailable = saved.hostId && saved.hostId !== 'self' && saved.hostId !== resolvedSelfId
        ? `${saved.label || saved.harness} is hosted on ${saved.hostName || saved.hostId}, which isn’t available here right now.`
        : `${saved.label || saved.harness} isn’t enabled on ${resolvedSelfName}. Enable it in Settings → Plugins and retry.`;
    } else {
      unavailable = `${saved.name || saved.id} isn’t linked right now. Relink it and retry.`;
    }
  }
  return { options, selected: saved, unavailable, selfId: resolvedSelfId, selfName: resolvedSelfName };
}

function defaultMachineContext() {
  const data = typeof settingsData !== 'undefined' ? settingsData : null;
  return {
    config: data?.config || null,
    projects: data?.projects || [],
    laptops: typeof launchLaptops !== 'undefined' ? launchLaptops : [],
    catalogState: typeof launchCatalogState === 'function' ? launchCatalogState : () => null,
    selfId: data?.selfId || null,
    selfName: data?.selfName || '',
    cloud: typeof cloudHarness === 'function' ? cloudHarness() : null,
  };
}

export function projectDefaultMachineFieldHtml(project, entry) {
  const ctx = defaultMachineContext();
  const model = projectDefaultMachineOptions(project, entry, ctx);
  const hint = defaultMachineHintText(model.selected, {
    laptops: ctx.laptops, selfId: model.selfId, selfName: model.selfName, unavailable: model.unavailable,
  });
  const hintClass = model.selected || model.unavailable ? 'settings-hint' : 'settings-hint sr-only';
  return `<div class="proj-item proj-row proj-default-machine" data-proj-default-machine-wrap>
        <div class="proj-row-left">
          <p class="proj-row-label" aria-hidden="true">Default machine</p>
          <p class="${hintClass}" id="hint-proj-default-machine">${esc(hint)}</p>
        </div>
        <div class="proj-row-control">
          <orc-select id="proj-default-machine" name="proj-default-machine" data-proj-default-machine label="Default machine" aria-describedby="hint-proj-default-machine">
            ${model.options.map(option => `<option value="${esc(option.value)}" ${option.selected ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
          </orc-select>
        </div>
      </div>`;
}

// The Live dev server switch and its fields, inside Runs & workspace. A dev
// server only runs inside a worktree, so the block hides while worktrees are
// Off. Field values stay in the page when the switch goes off, so turning it
// straight back on restores them.
export function projectDevServerHtml(entry, worktreeOff = false) {
  const server = projectWorktreeServer(entry) || {};
  const on = Boolean(projectWorktreeServer(entry));
  return `<div class="proj-item proj-switch-row proj-dev-server" data-proj-dev-server ${worktreeOff ? 'hidden' : ''}>
        <orc-switch class="settings-check" id="proj-dev-server" name="proj-dev-server" data-proj-dev-server-on label="Live dev server" aria-describedby="proj-dev-server-status" ${on ? 'checked' : ''}></orc-switch>
        <p class="settings-hint proj-dev-server-status" id="proj-dev-server-status" role="status" aria-live="polite"></p>
        <div class="proj-suggest" data-proj-suggest="dev" role="status" aria-live="polite" hidden></div>
        ${devServerFieldsHtml(server, esc, on)}
      </div>`;
}

// What the project's own files suggest for its dev server and deploy, shown
// as a "Use this" row. Nothing is saved until the user presses it.
export function commandSuggestionHtml(kind, suggestion) {
  if (!suggestion?.command) return '';
  const from = suggestion.source ? `Found in ${esc(suggestion.source)}` : 'Suggested';
  return `<span class="proj-suggest-text">${from}: <code translate="no">${esc(suggestion.command)}</code></span>
    <span class="proj-suggest-actions">
      <orc-button type="button" variant="ghost" size="compact" data-proj-suggest-use="${kind}">Use this</orc-button>
      <orc-button type="button" variant="ghost" size="compact" data-proj-suggest-dismiss="${kind}">Not now</orc-button>
    </span>`;
}

// The status line under the switch, from the detection answer.
export function devServerStatusText(detection, stored) {
  if (!detection) return '';
  if (detection.excluded) return `Not available: ${detection.reason || 'this project runs its own servers'}.`;
  if (detection.supported && detection.detected?.command) {
    return stored ? `Detected: ${detection.detected.command}. Your saved command takes precedence.` : '';
  }
  return `Not detected automatically: ${detection.reason || 'unsupported project'}. You can enter a command by hand.`;
}

async function loadProjectCommandSuggestions(project) {
  const view = document.querySelector('[data-project-settings-key]');
  if (!view) return;
  let detection;
  try {
    const res = await fetch(`/api/worktree-server?project=${encodeURIComponent(project.key || project.path)}`);
    detection = res.ok ? await res.json() : { supported: false, reason: `detection failed (${res.status})` };
  } catch (e) {
    detection = { supported: false, reason: e.message };
  }
  if (!view.isConnected) return; // navigated away mid-fetch
  const toggle = $('proj-dev-server');
  const stored = projectWorktreeServer(mergedRepoEntry(settingsData.config.repos || {}, project.key || project.path));
  const status = $('proj-dev-server-status');
  if (status) status.textContent = devServerStatusText(detection, stored);
  if (toggle && detection.excluded && !stored) toggle.setAttribute('disabled', '');
  const devSuggestion = detection.supported && !stored && detection.detected?.command
    ? { ...detection.detected, source: detection.source } : null;
  const deploySuggestion = !$('proj-deploy-command')?.value.trim() ? detection.deploy : null;
  for (const [kind, suggestion] of [['dev', devSuggestion], ['deploy', deploySuggestion]]) {
    const slot = view.querySelector(`[data-proj-suggest="${kind}"]`);
    if (!slot) continue;
    slot.innerHTML = commandSuggestionHtml(kind, suggestion);
    slot.hidden = !suggestion?.command;
    slot.suggestion = suggestion;
  }
  keepDevServerSetupInView();
}

function wireProjectDevServer(project, markDirty) {
  const view = document.querySelector('[data-project-settings-key]');
  const block = view?.querySelector('[data-proj-dev-server]');
  if (!block) return;
  const toggle = $('proj-dev-server');
  const fields = block.querySelector('[data-proj-dev-server-fields]');
  toggle?.addEventListener('change', () => {
    fields.hidden = !toggle.checked;
    if (toggle.checked && !$('proj-dev-command').value.trim()) $('proj-dev-command').focus();
  });
  $('proj-wt')?.addEventListener('change', () => {
    block.hidden = $('proj-wt').value === 'off';
    ringDevServerSetup();
  });
  view.addEventListener('click', event => {
    const use = event.target.closest('[data-proj-suggest-use]');
    const dismiss = event.target.closest('[data-proj-suggest-dismiss]');
    const button = use || dismiss;
    if (!button) return;
    const kind = button.dataset.projSuggestUse || button.dataset.projSuggestDismiss;
    const slot = view.querySelector(`[data-proj-suggest="${kind}"]`);
    const suggestion = slot?.suggestion;
    if (slot) { slot.hidden = true; slot.innerHTML = ''; }
    if (!use || !suggestion) return;
    if (kind === 'deploy') {
      const details = view.querySelector('[data-proj-deploy]');
      if (details) details.open = true;
      const field = $('proj-deploy-command');
      field.value = suggestion.command;
      const summary = view.querySelector('[data-proj-summary="deploy"]');
      if (summary) summary.textContent = projectDeploySummary(field.value);
      field.focus();
    } else {
      $('proj-dev-command').value = suggestion.command;
      if (suggestion.install && !$('proj-dev-install').value.trim()) $('proj-dev-install').value = suggestion.install;
      if (Array.isArray(suggestion.copy) && !$('proj-dev-copy').value.trim()) $('proj-dev-copy').value = suggestion.copy.join('\n');
      toggle.checked = true;
      fields.hidden = false;
      $('proj-dev-command').focus();
    }
    markDirty({ currentTarget: button });
  });
  loadProjectCommandSuggestions(project);
}

// Merge into: where a project's merges land, beside how it ships. A set
// branch or Ask each run shows the branch box and the recent branches. Open
// PR has no merge to aim. Switching to it clears the merge controls while
// leaving recent branches available if the user switches back.
const MERGE_INTO_HINTS = {
  '': 'Runs start from this branch and merge back into it.',
  fixed: 'Runs start from this branch and merge back into it.',
  ask: 'Ship asks which branch to merge into, starting from the last one.',
};
export function projectMergeBranchFieldHtml(entry, merges) {
  const branch = projectMergeBranch(entry);
  const recent = projectMergeBranchRecent(entry);
  const into = projectMergeInto(entry);
  const chip = name => `<button type="button" class="proj-merge-chip" data-merge-branch-chip="${esc(name)}" aria-pressed="${name === branch}" translate="no">${esc(name)}</button>`;
  return `<div class="proj-item proj-row proj-merge-branch" data-merge-into-field ${merges ? '' : 'hidden'}>
        <div class="proj-row-left">
          <p class="proj-row-label" id="proj-merge-into-label" aria-hidden="true">Merge into</p>
          <p class="settings-hint" id="hint-proj-merge-branch">${MERGE_INTO_HINTS[into]}</p>
        </div>
        <div class="proj-branch-fields">
          <orc-segmented id="proj-merge-into" data-proj-merge-into label="Merge into" aria-describedby="hint-proj-merge-branch" value="${esc(into)}">${MERGE_INTO_CHOICES.map(choice =>
            `<button type="button" value="${esc(choice.value)}">${esc(choice.label)}</button>`).join('')}</orc-segmented>
          <div class="proj-merge-more" data-merge-branch-more ${into ? '' : 'hidden'}>
            <input id="proj-merge-branch" name="mergeBranch" data-proj-merge-branch type="text"
                   maxlength="200" autocomplete="off" spellcheck="false" translate="no" aria-label="Branch"
                   aria-describedby="hint-proj-merge-branch" placeholder="release/next"
                   value="${esc(branch)}">
            <div class="proj-merge-recent" role="group" aria-label="Recent branches" ${recent.length ? '' : 'hidden'}>
              <span class="proj-merge-recent-title">Recent</span>${recent.map(chip).join('')}
            </div>
          </div>
        </div>
      </div>`;
}

function renderProjectSettingsForm(projectKey) {
  const config = settingsPendingConfig || settingsData.config;
  const project = settingsProjectForPath(projectKey, settingsData.projects);
  const body = project
    ? projectDetailControlsHtml(project, config.repos || {}, defaultShipAction(config), settingsData.defaultPrBodyInstructions)
    : `<section aria-labelledby="project-settings-title"><h3 id="project-settings-title" tabindex="-1">Project not found</h3><p class="settings-note error" role="alert">This project is no longer available.</p><a class="settings-btn-inline" href="#settings/projects">Return to Settings</a></section>`;
  const fromRun = settingsCameFrom?.endsWith(`/${CONTROL_KEY}`)
    && projectSettingsTargetHash(settingsCameFrom, runs, '', settingsData.projects) === projectSettingsHash(project?.key || projectKey).slice(1);
  const back = {
    backHref: fromRun ? `#${settingsCameFrom}` : '#settings/projects',
    backLabel: fromRun ? 'Back to run settings' : 'Back to projects',
    ...(project ? { projectHeaderHtml: projectHeaderHtml(project) } : {}),
  };
  $('settings-view').innerHTML = settingsSkeletonHtml(body, projectKey, back);
  if (project) wireProjectSettingsEvents(project);
  const title = $('project-settings-title');
  title?.focus();
  announce(project ? `Settings, ${project.path}` : 'Settings, project not found');
}

// Agents always run headlessly, so this card only appears when no CLI is installed.
function sessionBackendCardHtml(ui, headlessAvailable) {
  if (headlessAvailable !== false) return '';
  return `<div class="settings-card" data-settings-anchor="agent-sessions" data-section-icon="agent" data-section-need="Install the Claude or Codex CLI to start a run.">
    <fieldset class="settings-fieldset"><legend class="settings-label">Agent sessions</legend>
    <p class="settings-note warn settings-block">Install the Claude or Codex CLI to start a run.</p>
    </fieldset>
  </div>`;
}

// ui.archiveSettledAssetsDays: missing means 7 days, false means never.
// A hand-edited day count outside the list keeps its own option, so saving
// another setting never rewrites it.
function archiveAssetValue(days) {
  if (days === false) return 'never';
  return Number.isInteger(days) && days > 0 ? String(days) : '7';
}

function archiveAssetOptions(days) {
  const counts = [1, 3, 7, 14, 30];
  if (Number.isInteger(days) && days > 0 && !counts.includes(days)) counts.push(days);
  return [['never', 'Never'], ...counts.sort((a, b) => a - b).map(n => [String(n),
    n === 1 ? 'After 1 day' : `${n} days${n === 7 ? ' (default)' : ''}`])];
}

// `selected` in the markup, not a later `.value =`, as the Ship action select.
function archiveAssetOptionsHtml(days) {
  const chosen = archiveAssetValue(days);
  return archiveAssetOptions(days).map(([value, label]) =>
    `<option value="${value}" ${chosen === value ? 'selected' : ''}>${label}</option>`).join('');
}

// Settings' "QA window" card (`ui.qaChat`, launch-options.js). Greg only runs
// on Claude Code models.
let qaChatCatalogUnsubscribe = null;

// The agent then the model, as "Claude Sonnet 5.5".
function qaChatModelName(id, catalogLabel) {
  const named = modelLabel(id);
  if (/^Claude\b/.test(named)) return named;
  return `Claude ${catalogLabel || id}`;
}

// The Claude Code models Orc knows, less the ones hidden in the model picker.
// The saved model, the one picked but not yet saved and the default are always
// listed, so a model the catalogue no longer names is never swapped silently.
function qaChatModelOptionsHtml(picked, saved, defaultModel) {
  const catalog = (globalThis.ORC_DISCOVERED_MODELS?.claude || []).filter(row => typeof row?.id === 'string' && row.id);
  const kept = id => id === saved || id === picked;
  const listed = catalog.filter(row => kept(row.id) || !modelIsHidden('claude', row.id));
  const missing = [defaultModel, saved, picked].filter((id, index, ids) =>
    id && ids.indexOf(id) === index && !listed.some(row => row.id === id)
    && (kept(id) || !modelIsHidden('claude', id)));
  return [...missing.map(id => ({ id })), ...listed].map(row =>
    `<option value="${esc(row.id)}" ${row.id === picked ? 'selected' : ''}>${esc(qaChatModelName(row.id, row.label))}</option>`).join('');
}

// A catalogue that lands after the form drew redraws the list and keeps an
// unsaved pick.
function syncQaChatModelOptions() {
  const ui = settingsData.config?.ui;
  for (const [id, saved, defaultModel] of [
    ['set-qa-chat-model', qaChatChoice(ui).model, QA_CHAT_DEFAULT.model],
    ['set-proactive-planning-model', proactivePlanningChoice(ui).model, PROACTIVE_PLANNING_DEFAULT.model],
  ]) {
    const select = $(id);
    if (!select) continue;
    const html = qaChatModelOptionsHtml(select.value, saved, defaultModel);
    if (html === select.innerHTML) continue;
    select.innerHTML = html;
    select.syncCustomSelect?.();
  }
}

function settingsChoiceHtml(id, label, value, options, noteHtml) {
  return settingsRowHtml(label, `<orc-segmented id="set-${id}" label="${esc(label)}" aria-describedby="hint-${id} note-${id}" value="${esc(value)}">
        ${options.map(option => `<button type="button" value="${esc(option.value)}">${esc(option.label)}</button>`).join('')}
      </orc-segmented>
      <ul class="settings-choice-hints settings-hint" id="hint-${id}" role="list">
        ${options.map(option => `<li><span class="sr-only">${esc(option.label)}:</span> ${esc(option.hint)}</li>`).join('')}
      </ul>`, { hint: noteHtml, hintId: `note-${id}` });
}

// What Review in Orc starts on (`ui.prReview`). A review can run on any agent,
// so this is the review dialog's own picker and slider. It goes with the Pull
// requests plugin. `prReviewPick` is a choice made here since the form drew:
// saving anything else leaves the setting as it is.
let prReviewSelection = null;
let prReviewPick = null;

function prReviewCardHtml() {
  return `<div class="settings-card" data-settings-anchor="pr-review" data-section-icon="github" data-pr-review-card${pluginEnabled('pull-requests') ? '' : ' hidden'}>
    <fieldset class="settings-fieldset" aria-describedby="hint-pr-review">
      <legend class="settings-label">Pull request reviews</legend>
      ${settingsRowHtml('Review model', '<orc-model-picker id="set-pr-review-model" floating></orc-model-picker>',
        { hint: 'What Review in Orc starts on. You can pick another for one review.', hintId: 'hint-pr-review' })}
      ${settingsRowHtml('Review effort', '<orc-effort-slider id="set-pr-review-effort"></orc-effort-slider>')}
    </fieldset>
    </div>`;
}

function paintPrReview() {
  const picker = $('set-pr-review-model');
  if (!picker || !prReviewSelection) return;
  const state = prReviewSelection.snapshot();
  picker.selection = state;
  const effort = $('set-pr-review-effort');
  effort.selection = state;
  effort.closest('.settings-row').hidden = !state.takesEffort;
}

async function mountPrReview(markDirty) {
  const picker = $('set-pr-review-model');
  if (!picker) return;
  prReviewSelection = prReviewPick = null;
  const [selection] = await Promise.all([
    createStandaloneSelection(prReviewChoice((settingsPendingConfig || settingsData.config).ui)),
    ensureLaunchControls(),
  ]);
  if (!picker.isConnected) return;
  prReviewSelection = selection;
  const pick = (event, change) => {
    change();
    const { agent, model, effort } = selection.value;
    prReviewPick = { agent, model, effort };
    paintPrReview();
    markDirty(event);
  };
  picker.addEventListener('change', event => {
    const { agent, model } = picker.choice;
    // The effort stays where it was set, when the new model has that level.
    pick(event, () => selection.restore({ agent, ...(model ? { model } : {}), effort: selection.value.effort }));
  });
  $('set-pr-review-effort').addEventListener('change', event => {
    const effort = event.currentTarget.value;
    pick(event, () => selection.choose({ effort }));
  });
  paintPrReview();
}

// Both cards belong to the QA browser and go when it is switched off.
function qaChatCardHtml(ui) {
  const chosen = qaChatChoice(ui);
  const hidden = qaBrowserEnabled() ? '' : ' hidden';
  return `<div class="settings-card" data-settings-anchor="qa-window" data-section-icon="browser" data-qa-card${hidden}>
    <fieldset class="settings-fieldset">
      <legend class="settings-label">QA browser</legend>
      ${settingsRowHtml('Chat model', `<orc-select id="set-qa-chat-model" name="set-qa-chat-model" label="Chat model" aria-describedby="hint-qa-chat">
          ${qaChatModelOptionsHtml(chosen.model, chosen.model, QA_CHAT_DEFAULT.model)}
        </orc-select>`, { hint: 'The model Greg answers on when you chat in the QA browser. You can pick another for one session from the chat itself.', hintId: 'hint-qa-chat' })}
      ${settingsRowHtml('Chat effort', `<orc-segmented id="set-qa-chat-effort" label="Chat effort" aria-describedby="hint-qa-chat" value="${chosen.effort}">${QA_CHAT_EFFORTS.map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('')}</orc-segmented>`)}
      ${qaOpensInPlaceByDefault() ? `<orc-switch class="settings-check" id="set-qa-own-window" label="Open QA in its own window" aria-describedby="hint-qa-own-window" ${qaOwnWindow() ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-qa-own-window">On this device QA opens in this tab, with Back to Orc at the top of its steps. Saved on this device only.</p>` : ''}
    </fieldset>
    </div>
    <div class="settings-card" data-settings-anchor="auto-qa" data-section-icon="record" data-qa-card${hidden}>
    <fieldset class="settings-fieldset" id="qa-recording">
      <legend class="settings-label">Auto-QA</legend>
      <div data-recording-fields></div>
      <p class="settings-hint settings-foot" role="status">Loading recording settings…</p>
    </fieldset>
    </div>`;
}

// Alerts: one row per event, in the order a run reaches them, with its pop-up
// switch and its sound side by side. A row whose event has no sound of its own
// says so where the sound would be.
const ALERT_ROWS = [
  { key: 'plan', sound: 'plan' },
  { key: 'attention', sound: 'attention' },
  { key: 'answered', label: 'Question answered', hint: 'A question run has its answer.', soundNote: 'Plays the Input is needed sound' },
  { key: 'ship', sound: 'ship' },
  { key: 'merged', sound: 'merged' },
  { key: 'finished', sound: 'finished' },
];

// These groups start on, so Settings saves a row only when switched off.
const REVIEW_ALERT_ROWS = [
  { key: 'reviewPrompts', label: 'Pull request needs you', hint: 'A review to answer, fixes to push, or a PR to ask about, nudge or merge, for a run you do not have open. The pop-up has the buttons, and nothing starts until you press one.', soundNote: 'No sound', on: 'default' },
];
const VAULT_ALERT_ROWS = [
  { key: 'vaultReady', label: 'Vault is ready', hint: 'A vault’s page finished building, or its build failed.', soundNote: 'No sound', on: 'default' },
  { key: 'vaultProposal', label: 'Vault proposal waiting', hint: 'A note proposed for a vault is waiting for you to approve it.', soundNote: 'No sound', on: 'default' },
];

function alertRowHtml(row, alertChoices, soundChoices) {
  const event = row.sound ? SOUND_EVENTS.find(candidate => candidate.id === row.sound) : null;
  const label = row.label || event.label;
  const hint = row.hint || event.hint;
  const on = row.on === 'default' ? alertChoices?.[row.key] !== false : alertChoices?.[row.key] === true;
  return `<div class="settings-alert-row" role="row">
        <div class="settings-alert-when" role="cell">
          <span class="settings-alert-name" id="alert-name-${row.key}">${esc(label)}</span>
          <span class="settings-hint" id="hint-alert-${row.key}">${esc(hint)}</span>
        </div>
        <div class="settings-alert-popup" role="cell">
          <orc-switch name="set-alert-${row.key}" id="set-alert-${row.key}" data-alert="${row.key}"${row.on === 'default' ? ' data-alert-default="on"' : ''} aria-label="${esc(label)} pop-up" aria-describedby="hint-alert-${row.key}" ${on ? 'checked' : ''}></orc-switch>
        </div>
        <div class="settings-alert-sound" role="cell">${event ? eventSoundRowHtml(event, soundChoices) : `<span class="settings-hint">${esc(row.soundNote)}</span>`}</div>
      </div>`;
}

function alertsHtml(ui) {
  const rows = list => list.map(row => alertRowHtml(row, ui.eventAlerts, ui.eventSounds)).join('');
  return `<fieldset class="settings-fieldset" data-settings-anchor="notifications" id="event-alerts">
    <legend class="settings-label">Alerts</legend>
    <p class="settings-hint">What Orc does when a run reaches each point. Choosing a sound plays it.</p>
    <div class="settings-alert-table" role="table" aria-label="Alerts" data-settings-anchor="event-sounds">
      <div class="settings-alert-head" role="row">
        <span role="columnheader">When</span><span role="columnheader">Pop-up</span><span role="columnheader">Sound</span>
      </div>
      <div role="rowgroup" id="event-sound-rows">${rows(ALERT_ROWS)}</div>
      ${[['reviews', 'Pull requests', REVIEW_ALERT_ROWS], ['vaults', 'Vaults', VAULT_ALERT_ROWS]].map(([id, name, list]) => `<div role="rowgroup" aria-labelledby="alert-group-${id}">
        <div class="settings-alert-group" role="row"><span role="rowheader" id="alert-group-${id}">${name}</span></div>
        ${rows(list)}
      </div>`).join('')}
    </div>
    <div class="settings-alert-foot">
      <div class="settings-automute">
        <orc-switch class="settings-check" name="set-alert-phone" id="set-alert-phone" data-alert="phone" label="Also send these alerts to signed-in iPhones" aria-describedby="hint-alert-phone" ${ui.eventAlerts?.phone === true ? 'checked' : ''}></orc-switch>
        <p class="settings-hint" id="hint-alert-phone">Choose which automation alerts each vault sends in its Automations settings.</p>
      </div>
      <div id="custom-sounds" class="settings-custom-sounds">${customSoundsHtml()}</div>
    </div>
    <input type="file" id="sound-file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aif,.aiff" hidden>
    <span id="sound-test-status" class="settings-note" role="status" aria-live="polite"></span>
  </fieldset>`;
}

// An event's sound: its select, and Play once there is something to play.
function eventSoundRowHtml(event, choices) {
  const chosen = eventSound(event.id, choices);
  const following = event.follows && !Object.hasOwn(Object(choices), event.id) ? event.follows : '';
  const options = [[NO_SOUND, 'No sound'], ...allSounds().map(sound => [sound.id, sound.label]), [ADD_SOUND, 'Your own sound…']];
  return `<div class="settings-event-sound">
          <orc-select id="set-sound-${event.id}" name="set-sound-${event.id}" aria-label="${esc(event.label)} sound" aria-describedby="hint-alert-${event.id}"${following ? ` data-sound-following="${esc(following)}"` : ''}>
            ${options.map(([value, label]) => `<option value="${value}" ${chosen === value ? 'selected' : ''}>${esc(label)}${value === defaultEventSound(event.id, choices) ? ' (default)' : ''}</option>`).join('')}
          </orc-select>
          <button type="button" id="sound-play-${event.id}" class="settings-btn-inline" aria-label="Play the ${esc(event.label)} sound" ${chosen === NO_SOUND ? 'disabled hidden' : ''}>Play</button>
        </div>`;
}

function customSoundsHtml() {
  const added = allSounds().filter(sound => sound.custom);
  const list = added.length ? `<p class="settings-custom-sounds-title" id="custom-sounds-title">Your sounds</p>
      <ul class="settings-custom-sound-list" aria-labelledby="custom-sounds-title">${added.map(sound => `<li>
        <span>${esc(sound.label)}</span>
        <button type="button" class="settings-btn-inline" data-play-sound="${esc(sound.id)}" aria-label="Play ${esc(sound.label)}">Play</button>
        <button type="button" class="settings-btn-inline" data-remove-sound="${esc(sound.id)}" aria-label="Remove ${esc(sound.label)}">Remove</button>
      </li>`).join('')}</ul>` : '';
  return `${list}
      <button type="button" id="sound-add" class="settings-btn-inline" aria-describedby="hint-sound-add">Add a sound file…</button>
      <p class="settings-hint" id="hint-sound-add">MP3, WAV, M4A, OGG, FLAC or AIFF, up to 5 MB. Orc keeps a copy in ~/.orc/sounds on the computer it runs on, and any event with a sound can play it.</p>`;
}

const AUTOMUTE_HINT = 'No sound while a meeting on your calendar is on. The orc in the top left dozes until it ends; point at it or click it to unmute.';

// Automute during meetings, and why a fanfare is not playing: a Play button
// plays during a meeting and a fanfare does not, which would read as a fault
// with Sound effects ticked and nothing saying why.
function renderSoundQuietNote() {
  const note = $('sound-quiet-note');
  const quiet = quietNow();
  const inMeeting = quiet?.reason === 'meeting';
  if (note) {
    note.hidden = !inMeeting;
    if (inMeeting) note.textContent = `Muted until ${new Date(quiet.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} for your meeting.`;
  }
  const automute = $('set-automute');
  const hint = $('hint-automute');
  if (!automute || !hint) return;
  const calendar = globalThis.ORC_APP_PLUGINS?.plugins?.find(plugin => plugin.id === 'calendar');
  const calendarOn = Boolean(calendar && calendar.installed && calendar.enabled && calendar.state === 'enabled');
  const connected = calendarOn && meetingCalendarConnected();
  // With nothing to read meetings from, it shows off and keeps your choice for later.
  automute.toggleAttribute('disabled', !connected);
  automute.checked = connected && automuteDuringMeetings();
  automute.closest('.settings-automute')?.classList.toggle('is-unavailable', !connected);
  if (connected) hint.textContent = AUTOMUTE_HINT;
  else hint.innerHTML = `<a href="${calendarOn ? '#settings/plugin/calendar' : '#settings/plugins/plugin-calendar'}">Connect a calendar</a> so Orc knows when you're in a meeting.`;
}
function syncPluginCards() {
  const review = $('settings-view')?.querySelector?.('[data-pr-review-card]');
  if (review) review.hidden = !pluginEnabled('pull-requests');
  for (const card of $('settings-view')?.querySelectorAll?.('[data-qa-card]') || []) card.hidden = !qaBrowserEnabled();
}
globalThis.document?.addEventListener?.('orc:quiet', renderSoundQuietNote);
globalThis.window?.addEventListener?.('orc-plugins-changed', () => {
  renderSoundQuietNote();
  syncPluginCards();
});
// A model upgrade moved a default this form shows. Unsaved edits stay, and
// their save finds the newer config and reloads.
globalThis.window?.addEventListener?.('orc-model-places-updated', () => {
  if (settingsViewActive && settingsData && !settingsDirty && !settingsSaving) loadSettings({ useCache: true });
});

export function renderSettingsForm({ focusPlugin = null } = {}) {
  if (settingsDeferredData) {
    setSettingsData(settingsDeferredData);
    setSettingsDeferredData(null);
  }
  deactivateInstructions();
  deactivateOrchestrate();
  deactivateIntegrations();
  unmountPluginSettingsDetail();
  unmountFileActionsSettings();
  const pluginId = pluginIdFromSettingsHash();
  if (pluginId !== null) {
    renderPluginSettingsDetail(pluginId);
    return;
  }
  const projectKey = projectKeyFromSettingsHash();
  if (projectKey !== null) {
    renderProjectSettingsForm(projectKey);
    return;
  }
  setConnectAdmin(connectOwner());
  const tab = settingsTabFromHash() || 'general';
  $('settings-view').innerHTML = settingsSkeletonHtml('');
  const { projects } = settingsData;
  const config = settingsPendingConfig || settingsData.config;
  const orderedProjects = sortSettingsProjects(projects);
  const busiest = busiestProjectRuns(orderedProjects);
  const now = Date.now();
  const ui = config.ui || {};
  const planning = proactivePlanningChoice(ui);
  const branch = config.branch || {};

  setCustomSounds(settingsData.customSounds);
  // Missing means on, the same rule every other Orc config boolean follows.
  const sounds = ui.sounds !== false;
  const volume = Math.round(soundVolume() * 100);
  const prefix = branch.prefix || '';
  const queueRunsAtOnce = String(queueRunsAtOnceOf(ui));
  const queueRunsAtOnceOptions = QUEUE_RUNS_AT_ONCE_OPTIONS.some(option => option.value === queueRunsAtOnce)
    ? QUEUE_RUNS_AT_ONCE_OPTIONS
    : [...QUEUE_RUNS_AT_ONCE_OPTIONS, { value: queueRunsAtOnce, label: `${queueRunsAtOnce} at a time` }];

  $('settings-body').innerHTML = `
    ${settingsTabsHtml(tab)}
    ${settingsPanelHtml('general', tab, settingsSectionsHtml('General sections', `
    ${settingsSectionGroupHtml('general-runs', 'Runs', `
    ${sessionBackendCardHtml(ui, settingsData.headlessAvailable)}
    <div class="settings-card" data-settings-anchor="composer" data-section-icon="compose">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Composer &amp; new runs</legend>
      <div class="settings-group" data-settings-anchor="new-runs">
        ${settingsChoiceHtml('started-run', 'When a run starts', startedRunOption(ui).value,
          STARTED_RUN_OPTIONS, `<kbd>${STARTED_RUN_KEY}</kbd> uses the other option once.`)}
      </div>
      <div class="settings-subblock" data-settings-anchor="permissions">
        ${settingsChoiceHtml('permission-default', 'Default permissions', permissionPreference(ui.permissionDefault),
          PERMISSION_OPTIONS, 'With Auto, Claude Code uses auto mode and Codex uses full auto. Other agents still skip checks.')}
        <orc-switch class="settings-check" id="set-offer-permissions" name="set-offer-permissions" label="Offer the permissions switch" aria-describedby="hint-offer-permissions" ${offersPermissionSwitch(ui) ? 'checked' : ''}></orc-switch>
        <p class="settings-hint" id="hint-offer-permissions">Shows a switch when you start a conversation, so one run can differ from the default. Hidden, every run uses the default, as runs started from tickets always do.</p>
      </div>
      ${fastModeSettingsHtml(ui)}
      <div class="settings-subblock" data-settings-anchor="proactive-planning">
        <orc-switch class="settings-check" id="set-proactive-planning" name="set-proactive-planning" label="Proactive planning" aria-describedby="hint-proactive-planning" ${ui.proactivePlanning === true ? 'checked' : ''}></orc-switch>
        <p class="settings-hint" id="hint-proactive-planning">When a review leaves comments on a run’s PR, Orc plans the fixes in the background straight away, so Address feedback opens a ready plan. Planning itself changes nothing. Each plan uses the model below.</p>
        ${settingsRowHtml('Planning model', `<orc-select id="set-proactive-planning-model" name="set-proactive-planning-model" label="Planning model" aria-describedby="hint-proactive-planning">
            ${qaChatModelOptionsHtml(planning.model, planning.model, PROACTIVE_PLANNING_DEFAULT.model)}
          </orc-select>`)}
        ${settingsRowHtml('Planning effort', `<orc-segmented id="set-proactive-planning-effort" label="Planning effort" aria-describedby="hint-proactive-planning" value="${planning.effort}">${QA_CHAT_EFFORTS.map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('')}</orc-segmented>`)}
      </div>
      <p class="settings-hint settings-foot">Saved on this computer only: your other computers keep their own answer.</p>
    </fieldset>
    </div>
    <div class="settings-card" data-settings-anchor="performance" data-section-icon="gauge">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Performance</legend>
      <div class="settings-group" data-settings-anchor="run-mode">
        ${settingsChoiceHtml('power-mode', RUN_MODE_LABEL, powerModeOf(ui), POWER_MODES,
          'Queue mode follows sidebar priority order and caps test and build workers.')}
        <div class="settings-dependent" id="queue-builds" ${powerModeOf(ui) === 'low' ? '' : 'hidden'}>
          ${settingsRowHtml('Runs working at once', `<orc-select id="set-queue-runs-at-once" name="set-queue-runs-at-once" label="Runs working at once">
              ${queueRunsAtOnceOptions.map(option => `<option value="${option.value}" ${queueRunsAtOnce === option.value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
            </orc-select>`)}
          <orc-switch class="settings-check" id="set-queue-builds" name="set-queue-builds" label="Only queue build runs" aria-describedby="hint-queue-builds" ${queueBuildsOnlyOf(ui) ? 'checked' : ''}></orc-switch>
          <p class="settings-hint" id="hint-queue-builds">Plans, questions, reviews and flashcards start straight away. Builds take open slots in priority order, and each keeps its place until Ship.</p>
        </div>
        <p class="settings-hint settings-foot">Every mode runs only the tests a change touches. A change reaches each run from its next message. Saved on this computer only: your other computers keep their own mode.</p>
      </div>
    </fieldset>
    </div>
    ${prReviewCardHtml()}
    ${qaChatCardHtml(ui)}`)}
    ${settingsSectionGroupHtml('general-computer', 'This computer', `
    <div class="settings-card" data-settings-anchor="storage-usage" data-section-icon="storage">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Storage</legend>
      <div class="settings-block">
        <div id="storage-usage" class="storage-usage" aria-live="polite">${storageUsageHtml({ folders: [] })}</div>
        <p class="settings-hint">Measured once a day and when you open Settings. Orc warns you once each time the total passes the limit. It deletes nothing itself: Clean up moves old Orc versions nothing is using to the Bin.</p>
      </div>
      ${settingsRowHtml('Warn when Orc’s files pass', `<orc-select id="set-storage-limit" name="set-storage-limit" label="Warn when Orc’s files pass">
          ${storageLimitOptionsHtml(ui.storageWarnGb)}
        </orc-select>`)}
      <div class="settings-subblock" data-settings-anchor="storage">
        ${settingsRowHtml(window.ORC_INSTANCE?.windows ? 'Archive settled runs’ files' : 'Move settled runs’ files to the Bin', `<orc-select id="set-archive-assets" name="set-archive-assets" label="${window.ORC_INSTANCE?.windows ? 'Archive settled runs’ files' : 'Move settled runs’ files to the Bin'}" aria-describedby="hint-archive-assets">
            ${archiveAssetOptionsHtml(ui.archiveSettledAssetsDays)}
          </orc-select>`, { hint: `Screenshots stay at lower quality while their full-size copies, recordings and other large files move to ${window.ORC_INSTANCE?.windows ? '<code>~/.orc/archived-assets</code> in Ubuntu' : 'the Bin'}. Plans, PR bodies, decisions and chat history stay.`, hintId: 'hint-archive-assets' })}
        ${settingsRowHtml('Export data', '<orc-button id="proj-export-btn" variant="ghost" size="compact" aria-describedby="hint-export-data">Export data…</orc-button>', { hint: 'Download a zip archive of run history and artifacts for the projects you choose.', hintId: 'hint-export-data' })}
      </div>
    </fieldset>
    </div>
    <div class="settings-card" data-settings-anchor="updates" data-section-icon="update">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Updates</legend>
      <orc-switch class="settings-check" id="set-auto-update" name="set-auto-update" label="Automatic updates" aria-describedby="hint-auto-update" ${ui.autoUpdate ?? Boolean(globalThis.ORC_INSTANCE?.checkoutUpdates) ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-auto-update">${globalThis.ORC_INSTANCE?.checkoutUpdates
        ? 'Orc checks GitHub’s main every minute and installs what is new once no Orc window has had focus for a minute. Saved on this computer only.'
        : 'Orc installs each new release by itself while no run is working, then tells you what changed. Copies unpacked from a download can’t update themselves. Saved on this computer only.'}</p>
    </fieldset>
    </div>
    ${t3codeImportCardHtml()}`)}
    ${settingsSectionGroupHtml('general-interface', 'Interface', `
    ${costCurrencyCardHtml(ui)}
    ${shortcutSettingsHtml({ tipsOn: ui.shortcutTips !== false })}
    ${fileActionsSettingsHtml()}`)}`), 'settings-sections settings-general')}
    ${settingsPanelHtml('projects', tab, `
    <div class="settings-card" data-settings-anchor="projects">
    <fieldset class="settings-fieldset" id="settings-projects">
      <legend class="settings-label">Projects</legend>
      ${locationRow('settings-location')}
      <p class="settings-hint" id="projects-hint">Open a project to change how it ships, its worktree and tickets, or to delete it.</p>
      ${window.ORC_INSTANCE?.windows && !window.ORC_INSTANCE?.remote
        ? `<orc-button id="ubuntu-open" variant="ghost" size="compact">${config.ubuntuStorage?.disk ? 'Check Ubuntu storage' : 'Move projects to the new drive…'}</orc-button>` : ''}
      <div id="proj-toolbar">
        ${orderedProjects.length ? `<div id="proj-search-box">
          <svg class="proj-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="proj-search" name="proj-search" placeholder="Search projects…" aria-label="Search projects" aria-controls="settings-projects-list" autocomplete="off" spellcheck="false">
        </div>` : ''}
      </div>
      ${orderedProjects.length ? '<p id="proj-search-status" class="settings-note" role="status" aria-live="polite"></p>' : ''}
      <ol id="settings-projects-list" role="list">${orderedProjects.length ? orderedProjects.map(project => projectIndexRowHtml(project, now, busiest)).join('') : '<li id="settings-projects-empty" class="settings-note">No projects yet. Add a repository path below.</li>'}</ol>
      <div id="proj-add">
        <orc-input type="text" id="proj-add-path" placeholder="~/Projects/my-repo" aria-label="Folder path or GitHub link to add"></orc-input>
        <orc-button id="proj-add-btn" variant="ghost" size="compact">Add repo</orc-button>
        <span id="proj-add-status" class="settings-note" role="status" aria-live="polite"></span>
      </div>
    </fieldset>
    </div>
    ${shipDefaultCardHtml(config, orderedProjects)}`, 'settings-projects')}
    ${settingsPanelHtml('appearance', tab, settingsSectionsHtml('Appearance sections', `
    ${sidebarNavCardHtml()}
    ${motionVisualsCardHtml()}
    ${themeGalleryCardHtml()}`), 'settings-sections settings-appearance')}
    ${settingsPanelHtml('sounds', tab, `
    <div class="settings-card" data-settings-anchor="sound-effects">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Sound</legend>
      <div class="settings-sound-strip">
        <orc-switch class="settings-check cp-power" id="set-sounds" name="set-sounds" label="Sound effects" description="Every sound Orc makes: the ones chosen here for each event, and the spoken lines of themes and delivery scenes. Runs still show their usual tag." ${sounds ? 'checked' : ''}></orc-switch>
        <div class="settings-volume-field">
          <div class="settings-volume">
            <label for="sound-volume">Volume</label>
            <input type="range" id="sound-volume" min="0" max="100" step="5" value="${volume}" style="--cp-level: ${volume / 100}" tabindex="0" aria-describedby="hint-sound-volume">
            <output id="sound-volume-value" for="sound-volume">${volume}%</output>
          </div>
          <p class="settings-hint" id="hint-sound-volume">Saved in this browser only. Other browsers and the desktop app keep their own volume.</p>
        </div>
        <div class="settings-automute">
          <orc-switch class="settings-check" id="set-automute" label="Automute during meetings" aria-describedby="hint-automute"></orc-switch>
          <p class="settings-hint" id="hint-automute"></p>
          <p class="settings-note" id="sound-quiet-note" hidden></p>
        </div>
      </div>
    </fieldset>
    </div>
    <div class="settings-card settings-event-options">
    ${alertsHtml(ui)}
    </div>`, 'settings-sounds')}
    ${settingsPanelHtml('account', tab, settingsSectionsHtml('Account & devices sections', `
    ${connectSettingsHtml()}
    ${accountLoginsHtml(ui)}
    ${settingsSectionGroupHtml('account-services', 'Services', `
    ${githubSettingsHtml(config)}
    <div class="settings-plugin-accounts" data-plugin-accounts></div>
    ${secretSettingsHtml()}`)}
    ${settingsSectionGroupHtml('account-devices', 'Devices', `
    ${devicesSettingsHtml()}
    ${linkSettingsHtml()}`)}`), 'settings-sections settings-account')}
    ${settingsPanelHtml('orchestrate', tab, orchestratePanelHtml(), 'settings-panel-single settings-panel-wide settings-orchestrate')}
    ${settingsPanelHtml('integrations', tab, integrationsPanelHtml(config), 'settings-panel-single settings-panel-wide settings-integrations')}
    ${settingsPanelHtml('instructions', tab, instructionsPanelHtml(), 'settings-instructions')}
    ${settingsPanelHtml('plugins', tab, pluginSettingsHtml(), 'settings-panel-single settings-panel-wide')}
    ${settingsStatusBarHtml()}
  `;
  $('settings-body').insertAdjacentHTML('afterend', settingsTabViewPanelsHtml(tab));
  syncSettingsActions(tab);
  // <orc-input> carries value as a property, not an attribute, so the saved
  // settings are seeded once the markup is in the document.
  const branchPrefix = $('set-branch-prefix');
  if (branchPrefix) {
    branchPrefix.value = prefix;
    const paintBranchExample = () => { $('branch-example').textContent = branchExample(branchPrefix.value); };
    branchPrefix.addEventListener('input', paintBranchExample);
    paintBranchExample();
  }
  qaChatCatalogUnsubscribe?.();
  qaChatCatalogUnsubscribe = subscribeModelCatalog(syncQaChatModelOptions);
  syncModelCatalog();
  wireSettingsTabs();
  wireSettingsEvents();
  renderSoundQuietNote();
  wireLinkSettings();
  mountSidebarNavSettings();
  mountThemeGallery();
  mountPluginSettings(focusPlugin);
  mountShortcutSettings({ onChange: () => scheduleSettingsSave() });
  mountFileActionsSettings();
  mountAccountLogins();
  mountConnect(document.querySelector('#settings-panel-account .settings-sections-main'));
  document.querySelectorAll('[data-plugin-accounts]').forEach(mountPluginAccounts);
  mountSecretSettings();
  mountSettingsSections($('settings-panel-general'), id => `#settings/general/${encodeURIComponent(id)}`);
  mountSettingsSections($('settings-panel-appearance'), id => `#settings/appearance/${encodeURIComponent(id)}`);
  mountSettingsSections($('settings-panel-account'), id => `#settings/account/${encodeURIComponent(id)}`);
  syncSettingsTabView();
  mountInstructionsSettings(tab === 'instructions');
  if (tab === 'orchestrate') activateOrchestrate();
  if (tab === 'integrations' || tab === 'account') activateIntegrations(tab);
}

function wireSettingsEvents() {
  const body = $('settings-body');
  body.onsubmit = e => { e.preventDefault(); flushSettingsSave(); };
  $('settings-retry-save').onclick = saveSettings;
  const markDirty = event => scheduleSettingsSave({ debounce: settingsControlNeedsDebounce(event.currentTarget) });
  const projectList = $('settings-projects-list');
  const projectSearch = $('proj-search');
  const applyProjectSearch = () => {
    if (!projectSearch) return;
    const rows = [...projectList.querySelectorAll('.proj-row')];
    const { query, matches, visible } = projectSearchMatches(rows.map(row => ({ path: row.dataset.projectKey })), projectSearch.value);
    rows.forEach((row, i) => { row.hidden = !matches[i]; });
    $('proj-search-status').textContent = !query ? ''
      : visible ? `Showing ${visible} of ${rows.length} projects` : 'No projects match';
  };
  projectSearch?.addEventListener('input', applyProjectSearch);
  // Staged project paths, search filters and the per-browser volume must not schedule config persistence.
  body.querySelectorAll('input, select, orc-select, orc-checkbox, orc-switch, orc-input, textarea').forEach(el => {
    if (el.closest('[data-github-alerts], [data-github-account]') || el.closest('.settings-volume') || el.closest('#proj-add') || el.closest('#proj-search-box') || (el.closest('#account-logins') && !el.closest('#sidebar-usage-card')) || el.closest('#link-card') || el.closest('#secrets-card') || el.closest('#file-actions-card') || el.closest('#theme-settings') || el.closest('#theme-gallery') || el.closest('#pair-custom') || el.closest('.settings-event-sound') || el.closest('#custom-sounds') || el.closest('#settings-panel-instructions') || el.closest('#settings-panel-orchestrate') || el.id === 'sound-file') return;
    // A switch with no name acts at once, as a plugin's does.
    if (el.matches('orc-switch:not([name])')) return;
    el.addEventListener(settingsControlNeedsDebounce(el) ? 'input' : 'change', markDirty);
  });
  $('set-pr-push-action')?.addEventListener('change', markDirty);
  body.querySelector('[data-ship-overrides-more]')?.addEventListener('click', event => {
    const button = event.currentTarget;
    const folded = [...button.closest('#ship-overrides').querySelectorAll('.ship-override[hidden]')];
    folded.forEach(chip => { chip.hidden = false; });
    button.remove();
    folded[0]?.focus();
  });
  const powerModeControl = $('set-power-mode');
  powerModeControl?.addEventListener('change', event => {
    if (powerModeControl.value === 'low' && powerModeOf(settingsData?.config?.ui) !== 'low') {
      openQueueModeModal({
        onCancel: () => {
          powerModeControl.value = 'standard';
          powerModeControl.shadowRoot?.querySelector('[role="radio"][aria-checked="true"]')?.focus();
        },
      });
      return;
    }
    showQueueBuildsSwitch(powerModeControl.value);
    markDirty(event);
  });
  mountPrReview(markDirty);
  mountRecordingSettings($('qa-recording'));
  $('set-permission-default')?.addEventListener('change', markDirty);
  $('set-started-run')?.addEventListener('change', markDirty);
  $('set-cost-currency')?.addEventListener('change', markDirty);
  $('set-qa-chat-effort')?.addEventListener('change', markDirty);
  $('set-proactive-planning-effort')?.addEventListener('change', markDirty);
  $('set-qa-own-window')?.addEventListener('change', event => setQaOwnWindow(event.target.checked));

  mountProjectLocation('settings-location', () => {
    if (settingsViewActive && !settingsDirty && !settingsSaving) loadSettings();
  });
  $('ubuntu-open')?.addEventListener('click', () => openUbuntuStorage(() => {
    if (settingsViewActive && !settingsDirty) loadSettings();
    refresh({ force: true });
  }));
  const addBtn = $('proj-add-btn');
  const addInput = $('proj-add-path');
  const addStatus = $('proj-add-status');
  const showAddedProject = async body => {
    if (!addInput.isConnected || !settingsViewActive) return;
    setNewConvPendingProject(body.key);
    if (settingsDirty || settingsSaving) return;
    await loadSettings();
    const status = $('proj-add-status');
    if (status) status.textContent = body.added ? `Added ${body.key}` : 'Already listed';
  };
  const addRepo = async () => {
    if (addBtn.disabled) return;
    const raw = addInput.value.trim();
    if (!raw) { addInput.focus(); return; }
    addBtn.disabled = true;
    addStatus.className = 'settings-note';
    addStatus.textContent = 'Checking…';
    try {
      if (/^(?:[a-z]+:\/\/|git@)/i.test(raw)) {
        const name = /^(?:https:|ssh:|git@)/i.test(raw) && githubRepoName(raw);
        if (!name || /\/\.{1,2}$/.test(name)) {
          addStatus.className = 'settings-note error';
          addStatus.textContent = 'Paste an HTTPS or SSH link to a GitHub repository.';
          return;
        }
        const github = await projectRepos(name);
        addStatus.textContent = '';
        if (!addInput.isConnected || addInput.value.trim() !== raw || !settingsViewActive) return;
        if (!github.available) {
          addStatus.className = 'settings-note error';
          addStatus.textContent = 'Check your connection, enable GitHub and sign in on this computer.';
          return;
        }
        const picked = github.repos.find(repo => repo.name.toLowerCase() === name.toLowerCase());
        openAddProject(picked?.name || name, picked || { name }, github, null, showAddedProject);
        return;
      }
      if (window.ORC_INSTANCE?.windows) {
        const res = await fetch('/api/project-add', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: raw }),
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Could not add project');
        await showAddedProject(body);
        return;
      }
      const res = await fetch('/api/check-path?path=' + encodeURIComponent(raw));
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'HTTP ' + res.status);
      if (!body.exists) {
        addStatus.className = 'settings-note error';
        addStatus.textContent = `No directory at ${body.key}`;
        return;
      }
      if (settingsData.projects.some(p => normPath(p.key || p.path) === normPath(body.key))) {
        addStatus.className = 'settings-note warn';
        addStatus.textContent = 'Already listed';
        return;
      }
      const proj = {
        path: body.key, key: body.key, runCount: 0, lastRun: null,
        lastEdited: body.lastEdited ?? null, added: true, initialShipAction: body.initialShipAction,
      };
      settingsData.projects.push(proj);
      const ordered = sortSettingsProjects(settingsData.projects);
      const insertAt = ordered.indexOf(proj);
      const list = $('settings-projects-list');
      $('settings-projects-empty')?.remove();
      const rowHtml = projectIndexRowHtml(proj, Date.now(), busiestProjectRuns(ordered));
      const existingRows = list.querySelectorAll('.proj-row');
      if (insertAt >= 0 && insertAt < existingRows.length) {
        existingRows[insertAt].insertAdjacentHTML('beforebegin', rowHtml);
      } else {
        list.insertAdjacentHTML('beforeend', rowHtml);
      }
      applyProjectSearch();
      addInput.value = '';
      addStatus.className = 'settings-note ok';
      addStatus.textContent = `Added ${body.key}`;
      setNewConvPendingProject(body.key);
      scheduleSettingsSave();
    } catch (e) {
      addStatus.className = 'settings-note error';
      addStatus.textContent = "Couldn't check path: " + e.message;
    } finally {
      addBtn.disabled = false;
    }
  };
  addBtn.onclick = addRepo;
  attachPathComplete(addInput, { after: $('proj-add-status') });
  addInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addRepo(); }
  });

  const exportDialog = $('export-dialog');
  const exportList = $('export-list');
  const exportGo = $('export-go');
  // <orc-checkbox> keeps its native input in a shadow root, so the row state is
  // read from the host element rather than from an `input:checked` selector.
  const exportRows = () => [...exportList.querySelectorAll('orc-checkbox')];
  const syncExportGo = () => {
    exportGo.disabled = !exportRows().some(el => el.checked);
  };
  mountStorageUsage();
  mountT3codeImport();
  $('proj-export-btn').onclick = () => {
    exportList.innerHTML = sortSettingsProjects(settingsData.projects).map(p => {
      const runs = p.runCount || 0;
      return `<div class="settings-check">
        <orc-checkbox data-export-key="${esc(p.key || p.path)}" label="${esc(p.path)}" ${runs ? 'checked' : 'disabled'}></orc-checkbox>
        <span class="export-count">${runs} run${runs === 1 ? '' : 's'}</span>
      </div>`;
    }).join('');
    if (!exportRows().some(el => !el.hasAttribute('disabled'))) {
      exportList.insertAdjacentHTML('beforeend', '<p class="settings-note">No projects with runs to export.</p>');
    }
    exportRows().forEach(el => el.addEventListener('change', syncExportGo));
    syncExportGo();
    exportDialog.show();
  };
  exportGo.onclick = () => {
    const keys = exportRows().filter(el => el.checked).map(el => el.dataset.exportKey);
    if (!keys.length) return;
    // <a download> instead of location.href: a server error (stale run
    // counts) becomes a failed download, not a navigation off the SPA
    const a = document.createElement('a');
    a.href = '/api/export?' + keys.map(k => 'projects=' + encodeURIComponent(k)).join('&');
    a.download = '';
    document.body.appendChild(a);
    a.click();
    a.remove();
    exportDialog.close();
  };
  $('export-cancel').onclick = () => exportDialog.close();
  const soundStatus = $('sound-test-status');
  let soundTimer;
  const bounceVolumeLamps = () => {
    const fader = $('sound-volume');
    if (!fader?.animate || reducedMotion()) return;
    const level = fader.value / 100;
    fader.animate({ '--cp-level': [level, 0.2, level * 0.85, 0.35, level] }, { duration: 800, easing: 'ease-out' });
  };
  const playTestSound = play => async () => {
    clearTimeout(soundTimer);
    if (await play()) {
      soundStatus.className = 'settings-note';
      soundStatus.textContent = '';
      bounceVolumeLamps();
    } else {
      soundStatus.className = 'settings-note error';
      soundStatus.textContent = "Couldn't play — this browser blocks audio";
      soundTimer = setTimeout(() => { soundStatus.textContent = ''; soundStatus.className = 'settings-note'; }, 4000);
    }
  };
  const showSoundError = message => {
    clearTimeout(soundTimer);
    soundStatus.className = 'settings-note error';
    soundStatus.textContent = message;
  };
  // Adding or removing a sound redraws every row, keeping what each shows.
  const soundRowValue = (id, overrides) => {
    if (overrides && Object.hasOwn(overrides, id)) return overrides[id];
    const control = $(`set-sound-${id}`);
    if (!control) return undefined;
    const follows = control.dataset?.soundFollowing;
    return follows ? soundRowValue(follows, overrides) : control.value;
  };
  const rowValues = overrides => Object.fromEntries(SOUND_EVENTS.map(event => [event.id, soundRowValue(event.id, overrides)]));
  const redrawSoundRows = (choices, { save = false } = {}) => {
    settingsData.customSounds = allSounds().filter(sound => sound.custom).map(sound => ({ id: sound.id, label: sound.label, url: sound.clip }));
    for (const event of SOUND_EVENTS) {
      const cell = $(`set-sound-${event.id}`)?.closest?.('.settings-event-sound');
      if (cell) cell.outerHTML = eventSoundRowHtml(event, choices);
    }
    $('custom-sounds').innerHTML = customSoundsHtml();
    wireSoundRows();
    if (save) scheduleSettingsSave();
  };
  const fileInput = $('sound-file');
  let addFor = null;
  const pickSoundFile = eventId => {
    addFor = eventId;
    fileInput.click();
  };
  const wireSoundRow = event => {
    const select = $(`set-sound-${event.id}`);
    const button = $(`sound-play-${event.id}`);
    const preview = playTestSound(() => playChoice(select.value));
    let shown = select.value;
    button.onclick = preview;
    select.addEventListener('change', () => {
      if (select.value === ADD_SOUND) {
        // The row goes back to its sound until a file is added for it.
        pickSoundFile(event.id);
        const values = rowValues({ [event.id]: shown });
        redrawSoundRows(eventSoundsToSave(settingsData?.config?.ui?.eventSounds, id => values[id]));
        return;
      }
      shown = select.value;
      if (select.dataset) delete select.dataset.soundFollowing;
      const followers = SOUND_EVENTS.filter(other => other.follows === event.id);
      if (typeof eventSoundsToSave === 'function' && (followers.length || event.follows)) {
        const nextChoices = eventSoundsToSave(settingsData?.config?.ui?.eventSounds, id => rowValues()[id]);
        if (event.follows && select.dataset && !Object.hasOwn(nextChoices || {}, event.id)) {
          select.dataset.soundFollowing = event.follows;
        }
        for (const follower of followers) {
          const row = $(`set-sound-${follower.id}`)?.closest?.('.settings-event-sound');
          if (!row) continue;
          row.outerHTML = eventSoundRowHtml(follower, nextChoices);
          wireSoundRow(follower);
        }
      }
      if (typeof scheduleSettingsSave === 'function') scheduleSettingsSave();
      button.disabled = button.hidden = select.value === NO_SOUND;
      if (!button.disabled) preview();
    });
  };
  const wireSoundRows = () => {
    for (const event of SOUND_EVENTS) {
      wireSoundRow(event);
    }
    const added = $('custom-sounds');
    if (!added) return;
    added.querySelectorAll('[data-play-sound]').forEach(button => {
      button.onclick = playTestSound(() => playChoice(button.dataset.playSound));
    });
    added.querySelectorAll('[data-remove-sound]').forEach(button => {
      button.onclick = async () => {
        button.disabled = true;
        try {
          const name = button.dataset.removeSound.slice('custom:'.length);
          const res = await fetch(`/api/sounds/${encodeURIComponent(name)}`, { method: 'DELETE' });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body.error || 'Couldn’t remove that sound');
          setCustomSounds(body.sounds);
          // A row that played it falls back to its event's default.
          redrawSoundRows(eventSoundsToSave(settingsData?.config?.ui?.eventSounds, id => rowValues()[id]), { save: true });
        } catch (error) {
          button.disabled = false;
          showSoundError(error.message);
        }
      };
    });
    $('sound-add').onclick = () => pickSoundFile(null);
  };
  wireSoundRows();
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    const eventId = addFor;
    fileInput.value = '';
    addFor = null;
    if (!file) return;
    soundStatus.className = 'settings-note';
    soundStatus.textContent = `Adding ${file.name}…`;
    try {
      const res = await fetch('/api/sounds', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-Orc-Filename': encodeURIComponent(file.name) },
        body: file,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.sound) throw new Error(body.error || 'Couldn’t add that sound');
      soundStatus.textContent = '';
      setCustomSounds(body.sounds);
      const values = rowValues(eventId ? { [eventId]: body.sound.id } : undefined);
      redrawSoundRows(eventSoundsToSave(settingsData?.config?.ui?.eventSounds, id => values[id]), { save: Boolean(eventId) });
      playTestSound(() => playChoice(body.sound.id))();
    } catch (error) {
      showSoundError(error.message);
    }
  });
  $('sound-volume').addEventListener('input', event => {
    const { value } = event.currentTarget;
    setSoundVolume(value / 100);
    event.currentTarget.style.setProperty('--cp-level', value / 100);
    $('sound-volume-value').textContent = `${value}%`;
  });
  $('set-sounds').addEventListener('change', event => {
    if (event.currentTarget.checked) return playTestSound(() => playSound('soundsOn'))();
  });
  $('set-automute')?.addEventListener('change', event => setAutomuteDuringMeetings(event.currentTarget.checked));
}

let projectDeleteState = null;

function projectDeletePayloadParts(body = {}) {
  const blockers = Array.isArray(body.blockers) ? body.blockers
    : Array.isArray(body.activeRuns) ? body.activeRuns
    : Array.isArray(body.unfinishedRuns) ? body.unfinishedRuns : [];
  return {
    blockers,
    counts: body.counts || body.inventory?.counts || {},
    hazards: Array.isArray(body.hazards) ? body.hazards : [],
    token: body.confirmationToken || body.confirmation_token || '',
  };
}

function setProjectDeleteBusy(busy, label = '') {
  const dialog = $('project-delete-dialog');
  const confirm = $('project-delete-confirm');
  const cancel = $('project-delete-cancel');
  dialog?.toggleAttribute('aria-busy', busy);
  // the page-level light-dismiss handler used to refuse a busy dialog; the
  // component light-dismisses unconditionally, so a delete in flight has to opt
  // out itself or a stray backdrop click closes it mid-operation
  dialog?.toggleAttribute('no-light-dismiss', busy);
  if (confirm) {
    confirm.disabled = busy;
    if (label) confirm.textContent = label;
  }
  if (cancel) cancel.disabled = busy;
}

function renderProjectDeleteDialog(project, body) {
  const parts = projectDeletePayloadParts(body);
  projectDeleteState = { project, token: parts.token, preview: body };
  $('project-delete-summary').innerHTML = `<strong>${esc(project.path)}</strong> and its Orc-owned data will be permanently deleted.`;
  $('project-delete-counts').innerHTML = projectDeleteCountsHtml(parts.counts);
  $('project-delete-blockers').innerHTML = projectDeleteBlockersHtml(parts.blockers);
  wireProjectDeleteRunLinks($('project-delete-blockers'));
  const hazardText = parts.hazards.map(item => typeof item === 'string' ? item : item.label || item.message || item.detail || item.error).filter(Boolean);
  const error = $('project-delete-error');
  error.className = hazardText.length ? 'settings-note warn' : 'settings-note';
  error.textContent = hazardText.join(' ');
  const confirm = $('project-delete-confirm');
  confirm.hidden = parts.blockers.length > 0;
  confirm.disabled = !parts.token;
  confirm.textContent = body.progress ? 'Retry deletion' : 'Delete project';
  const dialog = $('project-delete-dialog');
  if (!dialog.open) dialog.show();
  focusControl($('project-delete-cancel'));
}

function showProjectDeleteBlockers(project, body) {
  const parts = projectDeletePayloadParts(body);
  const preview = $('project-delete-preview');
  if (!preview) return;
  preview.innerHTML = projectDeleteBlockersHtml(parts.blockers) || '<p class="settings-note warn">Project state changed. Check again before deleting.</p>';
  wireProjectDeleteRunLinks(preview);
  announce(`${project.path} can’t be deleted while unfinished work remains`);
}

async function previewProjectDeletion(project, { openDialog = false } = {}) {
  const trigger = $('project-delete-open');
  const preview = $('project-delete-preview');
  if (trigger) trigger.disabled = true;
  if (preview) preview.innerHTML = '<p class="settings-note">Checking project data…</p>';
  try {
    const res = await fetch('/api/project-delete?project=' + encodeURIComponent(project.key || project.path));
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Preview failed (HTTP ${res.status})`);
    const parts = projectDeletePayloadParts(body);
    if (parts.blockers.length && !openDialog) {
      showProjectDeleteBlockers(project, body);
      return;
    }
    if (preview) preview.textContent = '';
    renderProjectDeleteDialog(project, body);
  } catch (error) {
    const message = `Couldn’t check deletion safety: ${error.message}. Try again.`;
    // Detect Settings by the active view, not #project-delete-preview presence —
    // a hidden #settings-view keeps its DOM after the first visit, so the node
    // exists (invisible) long after the user has left Settings.
    const onSettings = location.hash === '#settings' || location.hash.startsWith('#settings/');
    if (onSettings && preview) {
      preview.innerHTML = `<p class="settings-note error">${esc(message)}</p>`;
    } else {
      // Outside Settings: open the existing dialog in an error state so the
      // failure is visible to sighted users too, not only announce()'d.
      announce(message);
      $('project-delete-summary').innerHTML = `<strong>${esc(project.path)}</strong>`;
      $('project-delete-counts').textContent = '';
      $('project-delete-blockers').textContent = '';
      const dialogError = $('project-delete-error');
      dialogError.className = 'settings-note error';
      dialogError.textContent = message;
      $('project-delete-confirm').hidden = true;
      const dialog = $('project-delete-dialog');
      if (!dialog.open) dialog.show();
      focusControl($('project-delete-cancel'));
    }
  } finally {
    if (trigger) trigger.disabled = false;
  }
}

function completeProjectDeletion(project, result = {}) {
  const key = project.key || project.path;
  if (settingsData) {
    settingsData.projects = settingsData.projects.filter(candidate => normPath(candidate.key || candidate.path) !== normPath(key));
    const repos = settingsData.config.repos || {};
    Object.keys(repos).filter(alias => normPath(alias) === normPath(key)).forEach(alias => delete repos[alias]);
    if (Array.isArray(settingsData.config.ui?.projectOrder)) {
      settingsData.config.ui.projectOrder = settingsData.config.ui.projectOrder.filter(alias => normPath(alias) !== normPath(key));
    }
    if (result.configMtime !== undefined) settingsData.configMtime = result.configMtime;
  }
  setSettingsDirty(false);
  setSettingsSaveQueued(false);
  projectDeleteState = null;
  $('project-delete-dialog').close();
  const onSettings = location.hash === '#settings' || location.hash.startsWith('#settings/');
  if (onSettings) {
    setSettingsReturnFocusProject(key);
    setSettingsReturnAnnouncement(`${project.path} deleted`);
    setSettingsRenderedHash(null);
    location.hash = '#settings/projects';
    return;
  }
  // The reader left Settings while the dialog was open: stay put and pull
  // fresh runs through the poll path.
  announce(`${project.path} deleted`);
  refresh({ force: true });
}

async function confirmProjectDeletion() {
  if (!projectDeleteState) return;
  const { project, token } = projectDeleteState;
  if (!token) {
    $('project-delete-dialog').close();
    await previewProjectDeletion(project, { openDialog: true });
    return;
  }
  const error = $('project-delete-error');
  error.className = 'settings-note';
  error.textContent = 'Deleting Orc-managed project data…';
  setProjectDeleteBusy(true, 'Deleting…');
  try {
    const res = await fetch('/api/project-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: project.key || project.path, confirmationToken: token }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status === 409) {
      const parts = projectDeletePayloadParts(body);
      projectDeleteState = { project, token: parts.token, preview: body };
      $('project-delete-counts').innerHTML = projectDeleteCountsHtml(parts.counts);
      $('project-delete-blockers').innerHTML = projectDeleteBlockersHtml(parts.blockers);
      wireProjectDeleteRunLinks($('project-delete-blockers'));
      error.className = 'settings-note error';
      error.textContent = body.error || 'Project state changed. Review the latest blockers, then retry.';
      $('project-delete-confirm').hidden = parts.blockers.length > 0;
      if (parts.blockers.length) {
        setProjectDeleteBusy(false, 'Retry deletion');
        focusControl($('project-delete-blockers').querySelector('a') || $('project-delete-cancel'));
      }
      return;
    }
    const complete = res.ok && body.complete !== false && !body.retryable && !body.error;
    if (complete) {
      completeProjectDeletion(project, body);
      return;
    }
    error.className = 'settings-note error';
    error.textContent = body.error || body.message || `Cleanup is incomplete${res.ok ? '' : ` (HTTP ${res.status})`}. Retry to continue from saved progress.`;
    if (body.counts || body.progress) {
      const counts = body.counts || projectDeleteState.preview?.counts || {};
      $('project-delete-counts').innerHTML = projectDeleteCountsHtml(counts);
    }
  } catch (requestError) {
    error.className = 'settings-note error';
    error.textContent = `Deletion was interrupted: ${requestError.message}. Retry to continue safely.`;
  } finally {
    if ($('project-delete-dialog').open) setProjectDeleteBusy(false, 'Retry deletion');
  }
}

// Open PR hides Merge into; the switch shows the branch box for A set branch
// and Ask each run. Going back to the default branch clears the branch and
// keeps the recent ones. A recent chip fills the box and saves.
function wireProjectMergeBranch(markDirty) {
  const select = document.querySelector('[data-proj-ship-action]');
  const field = document.querySelector('[data-merge-into-field]');
  const into = $('proj-merge-into');
  const input = $('proj-merge-branch');
  if (!select || !field || !into || !input) return;
  const more = document.querySelector('[data-merge-branch-more]');
  const hint = $('hint-proj-merge-branch');
  const chips = () => Array.from(document.querySelectorAll('[data-merge-branch-chip]'));
  const syncChips = () => chips().forEach(chip =>
    chip.setAttribute('aria-pressed', String(chip.dataset.mergeBranchChip === input.value.trim())));
  select.addEventListener('change', () => {
    field.hidden = (select.value || select.dataset.defaultShipAction) === 'pr';
    if (field.hidden) {
      into.value = '';
      input.value = '';
      if (more) more.hidden = true;
      if (hint) hint.textContent = MERGE_INTO_HINTS[''];
      syncChips();
    }
  });
  into.addEventListener('change', event => {
    const value = into.value || '';
    if (!value) input.value = '';
    if (more) more.hidden = !value;
    if (hint) hint.textContent = MERGE_INTO_HINTS[value] || MERGE_INTO_HINTS[''];
    syncChips();
    markDirty(event);
  });
  input.addEventListener('input', syncChips);
  chips().forEach(chip => chip.addEventListener('click', () => {
    input.value = chip.dataset.mergeBranchChip;
    syncChips();
    markDirty({ currentTarget: input });
  }));
}

function wireProjectDefaultMachine(project) {
  const select = $('proj-default-machine');
  const hint = $('hint-proj-default-machine');
  if (!select) return;
  const syncOptions = () => {
    if (!select.isConnected) return;
    if (document.activeElement === select || select.hasAttribute?.('open')) return;
    const saved = decodeDefaultMachine(select.value);
    const entry = { ...(mergedRepoEntry(settingsData.config.repos || {}, project.key || project.path)) };
    if (saved) entry.defaultMachine = saved;
    else delete entry.defaultMachine;
    const ctx = defaultMachineContext();
    const model = projectDefaultMachineOptions(project, entry, ctx);
    const html = model.options.map(option => `<option value="${esc(option.value)}" ${option.selected ? 'selected' : ''}>${esc(option.label)}</option>`).join('');
    if (select.innerHTML !== html) {
      select.innerHTML = html;
      select.syncCustomSelect?.();
    }
    if (hint) {
      hint.textContent = defaultMachineHintText(model.selected, {
        laptops: ctx.laptops, selfId: model.selfId, selfName: model.selfName, unavailable: model.unavailable,
      });
      hint.classList.toggle('sr-only', !model.selected && !model.unavailable);
    }
  };
  select.addEventListener('change', () => {
    const choice = decodeDefaultMachine(select.value);
    const ctx = defaultMachineContext();
    const entry = { ...(mergedRepoEntry(settingsData.config.repos || {}, project.key || project.path)) };
    if (choice) entry.defaultMachine = choice;
    else delete entry.defaultMachine;
    const model = projectDefaultMachineOptions(project, entry, ctx);
    if (hint) {
      hint.textContent = defaultMachineHintText(choice, {
        laptops: ctx.laptops, selfId: model.selfId, selfName: model.selfName, unavailable: model.unavailable,
      });
      hint.classList.toggle('sr-only', !choice && !model.unavailable);
    }
  });
  const onUpdate = event => {
    if (!select.isConnected) {
      document.removeEventListener('orc:launch-laptops', onUpdate);
      document.removeEventListener('orc:launch-catalogs', onUpdate);
      window.removeEventListener('orc-plugins-changed', onUpdate);
      return;
    }
    if (event?.type === 'orc:launch-laptops' && typeof refreshLaunchCatalogs === 'function') {
      refreshLaunchCatalogs();
    }
    syncOptions();
  };
  document.addEventListener('orc:launch-laptops', onUpdate);
  document.addEventListener('orc:launch-catalogs', onUpdate);
  window.addEventListener('orc-plugins-changed', onUpdate);
  if (typeof refreshLaunchCatalogs === 'function') refreshLaunchCatalogs();
}

function wireProjectSummaries(view) {
  const shipSelect = $('proj-ship-action');
  const shipHint = $('hint-proj-ship-action');
  if (shipSelect && shipHint) {
    shipSelect.addEventListener('change', () => {
      shipHint.textContent = projectShipHintText(shipSelect.value, shipSelect.dataset.defaultShipAction);
    });
  }
  const instructionsField = $('proj-pr-body-instructions');
  const instructionsSum = view.querySelector('[data-proj-summary="instructions"]');
  if (instructionsField && instructionsSum) {
    instructionsField.addEventListener('input', () => {
      instructionsSum.textContent = projectInstructionsSummary(instructionsField.value, settingsData?.defaultPrBodyInstructions);
    });
  }
  const deployField = $('proj-deploy-command');
  const deploySum = view.querySelector('[data-proj-summary="deploy"]');
  if (deployField && deploySum) {
    deployField.addEventListener('input', () => {
      deploySum.textContent = projectDeploySummary(deployField.value);
    });
  }
  const liveUrlField = $('proj-live-url');
  const deployEnvField = $('proj-deploy-env');
  const liveSum = view.querySelector('[data-proj-summary="live"]');
  if (liveSum) {
    const syncLive = () => {
      liveSum.textContent = projectLiveDeploymentSummary(liveUrlField?.value, deployEnvField?.value);
    };
    liveUrlField?.addEventListener('input', syncLive);
    deployEnvField?.addEventListener('input', syncLive);
  }
  return () => {
    const genRulesList = $('proj-gen-rules');
    const genSum = view.querySelector('[data-proj-summary="generated"]');
    if (!genRulesList || !genSum) return;
    const count = Array.from(genRulesList.querySelectorAll('[data-gen-rule]')).filter(rowEl =>
      rowEl.querySelector('[data-gen-pattern]')?.value.trim()
      && rowEl.querySelector('[data-gen-command]')?.value.trim()).length;
    genSum.textContent = projectGeneratedFilesSummary(count);
  };
}

function wireProjectSettingsEvents(project) {
  const body = $('settings-body');
  const view = body.querySelector('[data-project-settings-key]');
  syncSettingsActions();
  body.onsubmit = event => { event.preventDefault(); flushSettingsSave(); };
  $('settings-retry-save').onclick = saveSettings;
  const markDirty = event => scheduleSettingsSave({ debounce: settingsControlNeedsDebounce(event.currentTarget) });
  // [data-settings-unsaved] fields feed a button instead of the config.
  body.querySelectorAll(':is(input, select, orc-select, orc-checkbox, orc-switch, orc-input, textarea):not([data-settings-unsaved])').forEach(control =>
    control.addEventListener(settingsControlNeedsDebounce(control) ? 'input' : 'change', markDirty));
  wireProjectMergeBranch(markDirty);
  const syncGenSummary = view ? wireProjectSummaries(view) : () => {};
  const genRulesList = $('proj-gen-rules');
  const genAddBtn = $('proj-gen-add');
  if (genAddBtn && genRulesList) {
    genRulesList.addEventListener('input', syncGenSummary);
    genAddBtn.onclick = () => {
      const wrap = document.createElement('div');
      wrap.innerHTML = generatedFileRuleRowHtml();
      const rowEl = wrap.firstElementChild;
      genRulesList.appendChild(rowEl);
      rowEl.querySelectorAll('input').forEach(input => input.addEventListener('input', markDirty));
      rowEl.querySelector('[data-gen-pattern]')?.focus();
    };
    genRulesList.addEventListener('click', event => {
      const removeBtn = event.target.closest('[data-gen-remove]');
      if (!removeBtn) return;
      const rowEl = removeBtn.closest('[data-gen-rule]');
      if (!rowEl) return;
      const hadContent = Boolean(rowEl.querySelector('[data-gen-pattern]')?.value.trim()
        || rowEl.querySelector('[data-gen-command]')?.value.trim());
      rowEl.remove();
      syncGenSummary();
      if (hadContent || settingsDirty) scheduleSettingsSave();
      genAddBtn.focus();
    });
  }
  // A project's sections have no address of their own, so each entry holds the page's.
  if (view) mountSettingsSections(view, () => projectSettingsHash(project.key || project.path));
  wireProjectDefaultMachine(project);
  wireProjectDevServer(project, markDirty);
  $('project-delete-open').onclick = () => previewProjectDeletion(project);
  $('project-delete-confirm').onclick = confirmProjectDeletion;
  $('project-delete-cancel').onclick = () => $('project-delete-dialog').close();
  $('project-delete-dialog').oncancel = event => {
    if ($('project-delete-dialog').getAttribute('aria-busy') === 'true') event.preventDefault();
  };
}

export function buildConfigFromForm() {
  // deep copy so unknown keys/secrets we don't render (and legacy worktree.repos
  // / worktree.cliRepos) survive the round trip untouched
  const cfg = JSON.parse(JSON.stringify(settingsPendingConfig || settingsData.config));

  cfg.ui = cfg.ui || {};
  delete cfg.ui.notifications;
  const alerts = $('event-alerts');
  if (alerts) {
    const changed = [...alerts.querySelectorAll('[data-alert]')]
      .filter(control => control.checked !== (control.dataset.alertDefault === 'on'))
      .map(control => [control.dataset.alert, control.checked]);
    if (changed.length) cfg.ui.eventAlerts = Object.fromEntries(changed);
    else delete cfg.ui.eventAlerts;
  }
  // Only the answer that differs from the default is persisted — same rule as
  // writeProjectBoolean() applies to the project booleans.
  for (const [id, key, fallback] of [['set-sounds', 'sounds', true], ['set-offer-fast', 'offerFastMode', true], ['set-offer-permissions', 'offerPermissionSwitch', false], ['set-show-usage', 'showUsage', true], ['set-five-hour-limits', 'showFiveHourLimits', true], ['set-queue-builds', 'queueBuildsOnly', true], ['set-auto-update', 'autoUpdate', Boolean(globalThis.ORC_INSTANCE?.checkoutUpdates)], ['set-proactive-planning', 'proactivePlanning', false], ['set-shortcut-tips', 'shortcutTips', true]]) {
    const control = $(id);
    if (!control) continue;
    if (control.checked === fallback) delete cfg.ui[key];
    else cfg.ui[key] = control.checked;
  }
  // A plugin that reports nothing now, such as one signed out, has no switch
  // and keeps its saved answer.
  const usageSwitches = [...($('sidebar-usage-card')?.querySelectorAll?.('[data-usage-shown]') || [])];
  if (usageSwitches.length) {
    const hidden = new Set(Array.isArray(cfg.ui.hiddenUsage) ? cfg.ui.hiddenUsage : []);
    for (const control of usageSwitches) {
      if (control.checked) hidden.delete(control.dataset.usageShown);
      else hidden.add(control.dataset.usageShown);
    }
    if (hidden.size) cfg.ui.hiddenUsage = [...hidden].sort();
    else delete cfg.ui.hiddenUsage;
  }
  // Only mounted rows prove the choices were read from this config.
  if ($('set-sound-ship')) {
    const eventSounds = eventSoundsToSave(cfg.ui.eventSounds, id => {
      const control = $(`set-sound-${id}`);
      if (!control) return undefined;
      const follows = control.dataset?.soundFollowing;
      return follows ? $(`set-sound-${follows}`)?.value : control.value;
    });
    if (eventSounds) cfg.ui.eventSounds = eventSounds;
    else delete cfg.ui.eventSounds;
  }
  if ($('set-permission-default')) {
    cfg.ui.permissionDefault = permissionPreference($('set-permission-default').value);
  }
  if ($('set-started-run')) {
    if ($('set-started-run').value === 'background') cfg.ui.startedRun = 'background';
    else delete cfg.ui.startedRun;
  }
  if ($('set-cost-currency')) writeCostCurrency(cfg, $('set-cost-currency').value);
  if ($('set-qa-chat-model') && $('set-qa-chat-effort')) {
    const qaChat = { model: $('set-qa-chat-model').value || QA_CHAT_DEFAULT.model, effort: $('set-qa-chat-effort').value || QA_CHAT_DEFAULT.effort };
    if (qaChat.model === QA_CHAT_DEFAULT.model && qaChat.effort === QA_CHAT_DEFAULT.effort) delete cfg.ui.qaChat;
    else cfg.ui.qaChat = qaChat;
  }
  if ($('set-pr-review-model') && prReviewPick) {
    if (Object.entries(PR_REVIEW_DEFAULT).every(([key, value]) => prReviewPick[key] === value)) delete cfg.ui.prReview;
    else cfg.ui.prReview = prReviewPick;
  }
  if ($('set-proactive-planning-model') && $('set-proactive-planning-effort')) {
    const planning = { model: $('set-proactive-planning-model').value || PROACTIVE_PLANNING_DEFAULT.model, effort: $('set-proactive-planning-effort').value || PROACTIVE_PLANNING_DEFAULT.effort };
    if (planning.model === PROACTIVE_PLANNING_DEFAULT.model && planning.effort === PROACTIVE_PLANNING_DEFAULT.effort) delete cfg.ui.proactivePlanningModel;
    else cfg.ui.proactivePlanningModel = planning;
  }
  if ($('set-power-mode')) {
    delete cfg.ui.highPower;
    const modeValue = $('queue-mode-dialog')?.open ? 'standard' : $('set-power-mode').value;
    if (modeValue === 'standard') delete cfg.ui.powerMode;
    else cfg.ui.powerMode = modeValue;
  }
  const queueRunsControl = $('set-queue-runs-at-once');
  if (queueRunsControl) {
    const count = Number(queueRunsControl.value);
    if (Number.isInteger(count) && count >= 2 && count <= 9) cfg.ui.queueRunsAtOnce = count;
    else delete cfg.ui.queueRunsAtOnce;
  }
  if ($('set-storage-limit')) writeStorageLimit(cfg, $('set-storage-limit').value);
  const archiveAssets = $('set-archive-assets');
  if (archiveAssets) {
    const days = Number(archiveAssets.value);
    if (archiveAssets.value === 'never') cfg.ui.archiveSettledAssetsDays = false;
    else if (Number.isInteger(days) && days > 0 && days !== 7) cfg.ui.archiveSettledAssetsDays = days;
    else delete cfg.ui.archiveSettledAssetsDays;
  }
  delete cfg.ui.sessionBackend;
  delete cfg.ui.lan;
  delete cfg.ui.fast;
  // Only a mounted card proves the overrides were read from this config.
  if ($('shortcuts-card')) {
    const shortcuts = shortcutOverridesForConfig(cfg.ui.shortcuts);
    if (shortcuts) cfg.ui.shortcuts = shortcuts;
    else delete cfg.ui.shortcuts;
  }

  // Each integration's switch; a missing control leaves its saved answer.
  writeIntegrations(cfg, id => $(`set-integration-${id}`)?.checked);

  if ($('set-branch-prefix')) {
    const prefix = $('set-branch-prefix').value.trim();
    if (prefix) {
      cfg.branch = cfg.branch || {};
      cfg.branch.prefix = prefix;
    } else if (cfg.branch) {
      delete cfg.branch.prefix;
      if (Object.keys(cfg.branch).length === 0) delete cfg.branch;
    }
  }

  const defaultShip = $('set-ship-action');
  if (defaultShip) writeDefaultShipAction(cfg, 'shipAction', defaultShip.value);
  delete cfg.offerOtherShipActions;
  delete cfg.offerShipWhenDone;
  if ($('set-pr-push-action')) writePrPushAction(cfg, $('set-pr-push-action').value);

  cfg.repos = cfg.repos || {};
  const detail = typeof document !== 'undefined' && document.querySelector
    ? document.querySelector('[data-project-settings-key]') : null;
  const indexRows = $('settings-projects-list')?.children || [];
  settingsData.projects.forEach((p, i) => {
    const projectKey = p.key || p.path;
    const detailMatches = detail && normPath(detail.dataset.projectSettingsKey) === normPath(projectKey);
    const candidate = detailMatches ? detail : indexRows[i];
    const row = candidate?.querySelector?.(`[data-proj-field="${projBoolFields()[0].key}"]`) ? candidate : null;
    // Compact index rows carry no inline controls. Never infer missing controls
    // as false or rewrite aliases while navigating the index.
    if (!row && !p.added) return;
    // several keys can alias the same project (tilde form + absolute paths
    // from other machines/usernames) — merge them all into the canonical key
    const aliases = Object.keys(cfg.repos).filter(k => normPath(k) === normPath(projectKey));
    const base = Object.assign({}, ...aliases.map(k => cfg.repos[k]));
    projBoolFields().forEach(f => delete base[f.key]);
    RETIRED_PROJECT_KEYS.forEach(key => delete base[key]);
    delete base.worktree;
    projBoolFields().forEach(f => {
      const checked = row ? row.querySelector(`[data-proj-field="${f.key}"]`).checked
        : f.default !== false;
      writeProjectBoolean(base, f, checked);
    });
    // Index rows must not overwrite detail-only settings.
    const shipActionField = row?.querySelector?.('[data-proj-ship-action]');
    if (shipActionField) {
      writeProjectShipAction(base, shipActionField.value,
        (shipActionField.value || shipActionField.dataset?.defaultShipAction) === 'pr'
          ? '' : row.querySelector?.('[data-proj-merge-into]')?.value || '');
    }
    else if (p.added && !aliases.length && p.initialShipAction) {
      writeProjectShipAction(base, p.initialShipAction);
    }
    const instructionsField = row?.querySelector?.('#proj-pr-body-instructions');
    if (instructionsField) {
      const text = instructionsField.value.trim();
      if (text && text !== settingsData.defaultPrBodyInstructions) base.prBodyInstructions = text;
      else delete base.prBodyInstructions;
    }
    const defaultMachineField = row?.querySelector?.('[data-proj-default-machine]');
    if (defaultMachineField) writeProjectDefaultMachine(base, decodeDefaultMachine(defaultMachineField.value));
    const runsAtOnceField = row?.querySelector?.('[data-proj-runs-at-once]');
    if (runsAtOnceField) writeProjectRunsAtOnce(base, runsAtOnceField.value);
    const genFieldset = row?.querySelector?.('[data-proj-generated-files]');
    if (genFieldset) {
      const genRows = Array.from(genFieldset.querySelectorAll?.('[data-gen-rule]') || []).map(ruleEl => ({
        pattern: ruleEl.querySelector?.('[data-gen-pattern]')?.value || '',
        command: ruleEl.querySelector?.('[data-gen-command]')?.value || '',
      }));
      writeProjectGeneratedFiles(base, genRows);
    }
    const deployField = row?.querySelector?.('[data-proj-deploy-command]');
    if (deployField) writeProjectDeployCommand(base, deployField.value);
    const liveUrlField = row?.querySelector?.('[data-proj-live-url]');
    if (liveUrlField) writeProjectLiveUrl(base, liveUrlField.value);
    const deployEnvField = row?.querySelector?.('[data-proj-deploy-env]');
    if (deployEnvField) writeProjectDeployEnvironment(base, deployEnvField.value);
    const mergeBranchField = row?.querySelector?.('[data-proj-merge-branch]');
    if (mergeBranchField) writeProjectMergeBranch(base, mergeBranchField.value);
    const devServerToggle = row?.querySelector?.('[data-proj-dev-server-on]');
    if (devServerToggle) {
      writeProjectWorktreeServer(base, devServerValues(row, devServerToggle.checked));
    }
    const wtVal = row ? row.querySelector('[data-proj-worktree]').value : 'on';
    if (wtVal === 'on') base.worktree = true;
    else if (wtVal === 'off') base.worktree = false;
    base.setupVersion = Math.max(Number(base.setupVersion) || 0, 1);

    aliases.forEach(k => delete cfg.repos[k]);
    // Saving a listed project is an explicit setup decision. setupVersion
    // keeps that decision durable even when every visible setting is default.
    cfg.repos[projectKey] = base;
  });

  return cfg;
}

// Only Queue mode has builds to queue, and only once the dialog turns it on.
function showQueueBuildsSwitch(mode) {
  const row = $('queue-builds');
  if (row) row.hidden = mode !== 'low';
}

export function syncSettingsPowerMode(body) {
  const mode = powerModeOf({ powerMode: body?.mode });
  const control = $('set-power-mode');
  if (control) control.value = mode;
  const runsControl = $('set-queue-runs-at-once');
  const hasRunsAtOnce = Number.isInteger(body?.runsAtOnce) && body.runsAtOnce >= 1 && body.runsAtOnce <= 9;
  if (runsControl && hasRunsAtOnce) {
    const strValue = String(body.runsAtOnce);
    if (![...runsControl.querySelectorAll('option')].some(option => option.value === strValue)) {
      const option = document.createElement('option');
      option.value = strValue;
      option.textContent = body.runsAtOnce === 1 ? 'One at a time' : `${body.runsAtOnce} at a time`;
      runsControl.appendChild(option);
      runsControl.syncCustomSelect?.();
    }
    runsControl.value = strValue;
  }
  showQueueBuildsSwitch(mode);
  if (settingsData?.config) {
    settingsData.config.ui = settingsData.config.ui || {};
    delete settingsData.config.ui.highPower;
    if (mode === 'standard') delete settingsData.config.ui.powerMode;
    else settingsData.config.ui.powerMode = mode;
    if (hasRunsAtOnce) {
      if (body.runsAtOnce === 1) delete settingsData.config.ui.queueRunsAtOnce;
      else settingsData.config.ui.queueRunsAtOnce = body.runsAtOnce;
    }
    if (typeof body?.configMtime === 'number') settingsData.configMtime = body.configMtime;
  }
  if (control && !settingsDirty) paintSettingsSaved();
}

export async function saveSettings() {
  if (!settingsData) return;
  if (settingsSaving) {
    setSettingsSaveQueued(true);
    return;
  }
  clearTimeout(settingsSaveTimer);
  setSettingsSaveTimer(null);
  setSettingsSaving(true);
  setSettingsSaveQueued(false);
  const saveRevision = settingsRevision;
  paintSettingsStatus('Saving…');
  const cfg = settingsPendingConfig || buildConfigFromForm();
  try {
    const res = await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: cfg, baseMtime: settingsData.configMtime }),
    });
    if (res.status === 200) {
      const body = await res.json();
      settingsData.config = cfg;
      applyUiConfig(cfg);
      if (settingsRevision === saveRevision) setSettingsPendingConfig(null);
      settingsData.configMtime = body.configMtime;
      settingsData.projects.forEach(project => { delete project.added; });
      renderList();
      setSettingsDirty(settingsRevision !== saveRevision);
      if (settingsDirty) paintSettingsStatus('Waiting to save…');
      // The answer saved; only the repository write failed.
      else if (body.attributionFailures?.length) paintSettingsStatus(`Saved — couldn't update ${body.attributionFailures.join(', ')}`, 'warn');
      else paintSettingsSaved();
    } else if (res.status === 409) {
      const body = await res.json().catch(() => ({}));
      const msg = body.error || 'Changed on disk — reloaded';
      await loadSettings();
      // loadSettings() re-renders #settings-status empty (or replaces the view
      // entirely on a corrupt-file reload) — put the explanation back so it
      // survives the reload without moving focus away from the user's route
      paintSettingsStatus(msg, 'warn');
    } else {
      const body = await res.json().catch(() => ({}));
      paintSettingsStatus((body.error || `Failed to save (HTTP ${res.status})`) + ' — change remains unsaved', 'error');
      setSettingsDirty(true);
    }
  } catch (e) {
    paintSettingsStatus('Failed to save: ' + e.message + ' — change remains unsaved', 'error');
    setSettingsDirty(true);
  } finally {
    setSettingsSaving(false);
    if (settingsSaveQueued) {
      setSettingsSaveQueued(false);
      saveSettings();
    }
  }
}

bindSettingsForm({ buildConfigFromForm, loadSettings, renderSettingsForm, saveSettings, unmountPluginSettingsDetail, unmountFileActionsSettings });
