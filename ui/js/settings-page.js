// orc-ui: Settings screen form rendering, project settings, and persistence.

import { applyUiConfig, ncSwitchProject, offerProjectVerification, refresh, route, setNewConvPendingProject, settingsCameFrom } from './activity.js';
import { projectSettingsHash, settingsProjectForPath } from './settings-state.js';
import { cachedConfigData, fetchConfigData, normPath } from './config-data.js';
import { $, CONTROL_KEY, POWER_MODES, RUN_MODE_LABEL, announce, esc, powerModeOf, queueBuildsOnlyOf, queueRunsAtOnceOf, runs, setSidebarProjectOrder } from './core.js';
import { focusControl, projectIconHtml, renderList } from './filters.js';
import { mountRecordingSettings } from './qa-director-settings.js';
import { qaOpensInPlaceByDefault, qaOwnWindow, setQaOwnWindow } from './qa-picker.js';
import { QA_CHAT_DEFAULT, QA_CHAT_EFFORTS, offersPermissionSwitch, permissionPreference, qaChatChoice } from './launch-options.js';
import { modelLabel } from './run-presentation.js';
import { modelIsHidden, subscribeModelCatalog, syncModelCatalog } from './model-catalog.js';
import { reducedMotion } from './motion.js';
import { automuteDuringMeetings, meetingCalendarConnected, quietNow, setAutomuteDuringMeetings } from './quiet.js';
import { ADD_SOUND, NO_SOUND, SOUND_EVENTS, allSounds, defaultEventSound, eventSound, eventSoundsToSave, playChoice, playSound, setCustomSounds, setSoundVolume, soundVolume } from './sound.js';
import { setShortcutOverrides, shortcutOverridesForConfig } from './shortcuts.js';
import { mountPluginAccounts } from './app-plugins.js';
import { enabledHarnesses } from './harnesses.js';
import { openQueueModeModal } from './queue-mode-modal.js';
import { devServerFieldsHtml, devServerValues, projectWorktreeServer, writeProjectWorktreeServer } from './dev-server-fields.js';
import { linkSettingsHtml, wireLinkSettings } from './link.js';
import { fastModeSettingsHtml, mountFastModeSettings } from './fast-mode-settings.js';
import { mountPluginSettings, pluginSettingsHtml, renderPluginSettingsDetail, unmountPluginSettingsDetail } from './plugin-settings.js';
import { mountSecretSettings, secretSettingsHtml } from './secrets.js';
import { mountThemeGallery, motionVisualsCardHtml, themeGalleryCardHtml } from './theme-gallery.js';
import { devicesSettingsHtml, mountDevicesSettings } from './devices.js';
import { mountSettingsMasonry } from './settings-masonry.js';
import { githubSettingsHtml, mountGithubSettings } from './cloud-account.js';
import { accountLoginsHtml, mountAccountLogins } from './account-logins.js';
import { attachPathComplete } from './path-complete.js';
import { mountShortcutSettings, shortcutSettingsHtml } from './shortcut-settings.js';
import { fileActionsSettingsHtml } from './files-panel.js';
import { mountFileActionsSettings, unmountFileActionsSettings } from './files-browser-settings.js';
import { MAXIMISE_ICON, copyButtonHtml, openTextStage } from './text-stage.js';
import { mountStorageUsage, storageLimitOptionsHtml, storageUsageHtml, writeStorageLimit } from './storage-usage.js';
import { mountT3codeImport, t3codeImportCardHtml } from './t3code-import.js';
import { deactivateInstructions, instructionsPanelHtml, mountInstructionsSettings } from './instructions.js';
import { activateOrchestrate, deactivateOrchestrate, orchestratePanelHtml } from './orchestrate.js';
import { activateIntegrations, deactivateIntegrations, integrationsPanelHtml, writeIntegrations } from './integrations.js';
import {
  PERMISSION_OPTIONS, STARTED_RUN_KEY, STARTED_RUN_OPTIONS, startedRunOption,
  SETTINGS_TABS_SAVING_THEMSELVES, SETTINGS_TABS_WITHOUT_CONFIG, settingsTabViewPanelsHtml, syncSettingsTabView,
  setSettingsDeferredData, settingsDeferredData, settingsPanelHtml, settingsTabFromHash, settingsTabsHtml,
  wireSettingsTabs, projBoolFields, RETIRED_PROJECT_KEYS, defaultShipAction, devServerSetupUnused,
  MERGE_INTO_CHOICES, PROJECT_SHIP_ACTIONS, projectMergeInto, projectMergeBranchRecent, projectShipOverride,
  ringDevServerSetup, shipActionLabel, shipDefaultCardHtml, SHIP_ACTION_SETTINGS_HASH,
  branchExample, writeDefaultShipAction, writeOfferShipWhenDone,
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
    const unchanged = warm && JSON.stringify(data) === JSON.stringify(settingsData);
    // Run counts change with every new run, so a refresh nearly always differs.
    // Rebuilding the form under Themes would reload every theme preview.
    const defer = warm && !unchanged && !data.configError && settingsViewActive
      && SETTINGS_TABS_WITHOUT_CONFIG.has(settingsTabFromHash());
    setSettingsDeferredData(defer ? data : null);
    if (!defer) setSettingsData(data);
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
      <div class="settings-subblock" aria-describedby="hint-proj-${esc(harness.id)}">
        <p class="settings-subblock-title">${esc(harness.label)}</p>
        <div class="project-control-grid">${controls(harness.id)}</div>
        <p class="settings-hint" id="hint-proj-${esc(harness.id)}">${esc(harness.projectSettings.hint)}</p>
      </div>`).join('');
  // A count saved by hand above the menu's choices stays selectable.
  const shipOverride = projectShipOverride(entry);
  const instructions = typeof entry.prBodyInstructions === 'string' && entry.prBodyInstructions.trim()
    ? entry.prBodyInstructions : defaultInstructions;
  const runsAtOnce = projectRunsAtOnce(entry);
  const runsAtOnceOptions = RUNS_AT_ONCE_OPTIONS.some(option => option.value === runsAtOnce) ? RUNS_AT_ONCE_OPTIONS
    : [...RUNS_AT_ONCE_OPTIONS, { value: runsAtOnce, label: `${runsAtOnce} at a time` }];
  const name = projectName(p.path);
  const runTotal = Number(p.runCount) || 0;
  const runSummary = `${new Intl.NumberFormat().format(runTotal)} run${runTotal === 1 ? '' : 's'} recorded`;
  return `<div class="project-detail" data-project-settings-key="${esc(p.key || p.path)}">
    <div class="project-detail-head cp-module">
      ${projectIconHtml(p.path, name)}
      <div class="project-detail-heading">
        <div class="project-detail-title-row">
          <h3 id="project-settings-title" tabindex="-1">${esc(name)}</h3>
          <span class="project-detail-count">${runSummary}</span>
        </div>
        <code class="project-detail-path" translate="no">${esc(p.path)}</code>
      </div>
    </div>
    <div class="project-detail-col">
    <div class="settings-card"><fieldset class="settings-fieldset">
      <legend class="settings-label">Delivery</legend>
      <div class="settings-field">
        <orc-select id="proj-ship-action" name="proj-ship-action" data-proj-ship-action data-default-ship-action="${esc(defaultAction)}" label="Ship action">
          <option value="" ${shipOverride ? '' : 'selected'}>Use the default (${esc(shipActionLabel(defaultAction))})</option>
          ${PROJECT_SHIP_ACTIONS.map(action => `<option value="${action.value}" ${shipOverride === action.value ? 'selected' : ''}>${esc(action.label)}</option>`).join('')}
        </orc-select>
      </div>
      <p class="settings-hint">The button a finished run leads with. The menu beside it offers the other actions for one run. Merge and push also pushes the branch it merged into to origin. Yeet it does the same, then settles the run. The run’s worktree is removed once it is merged or its PR is open. <a href="${SHIP_ACTION_SETTINGS_HASH}">Change the default</a></p>
      <p class="settings-hint">Agents treat this project’s code as their own unless it ships by Open PR. They merge repeated code and fix related problems as they work. With Open PR they keep to the request.</p>
      ${projectMergeBranchFieldHtml(entry, (shipOverride || defaultAction) !== 'pr')}
      <div class="settings-field">
        <label class="settings-label" for="proj-pr-body-instructions">Pull request description instructions</label>
        <textarea id="proj-pr-body-instructions" name="prBodyInstructions" rows="6" aria-describedby="hint-proj-pr-body"
                  placeholder="Use Orc’s default instructions">${esc(instructions)}</textarea>
        <p class="settings-hint" id="hint-proj-pr-body">Edit how Orc writes this project’s pull request descriptions. Clear the field to restore the default. Orc keeps the repository’s PR template and required evidence.</p>
      </div>
      <div class="settings-subblock" data-proj-generated-files>
        <p class="settings-subblock-title">Generated files</p>
        <div class="gen-rules-list" id="proj-gen-rules">${projectGeneratedFiles(entry).map(generatedFileRuleRowHtml).join('')}</div>
        <div><orc-button id="proj-gen-add" type="button" variant="ghost" size="compact">Add rule</orc-button></div>
        <p class="settings-hint">Regenerate, don’t merge. When a merge conflicts or both branches edit a matching file, Orc runs its command instead of merging by hand — for example <code translate="no">manifest.json</code> from <code translate="no">python3 refresh-manifest.py</code> or <code translate="no">**/render.json</code> golden digests.</p>
      </div>
      <div class="settings-subblock proj-deploy-command" data-proj-deploy>
        <div class="settings-field">
          <label class="settings-subblock-title" for="proj-deploy-command">Deploy after merge</label>
          <input id="proj-deploy-command" name="deployCommand" data-proj-deploy-command type="text"
                 maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                 aria-describedby="hint-proj-deploy" placeholder="sh tools/deploy.sh"
                 value="${esc(projectDeployCommand(entry))}">
        </div>
        <div class="proj-suggest" data-proj-suggest="deploy" role="status" aria-live="polite" hidden></div>
        <p class="settings-hint" id="hint-proj-deploy">Once a run’s merge reaches origin, Orc runs this in the project’s own checkout, on the new main. The run shows Deploying, then Deployed or Deploy failed with its log and Retry. Leave it empty to deploy by hand.</p>
      </div>
      <div class="settings-subblock proj-live-deployment" data-proj-live-deployment>
        <p class="settings-subblock-title">Live deployment</p>
        <div class="proj-live-fields">
          <div class="settings-field">
            <label class="proj-live-label" for="proj-live-url">Live URL</label>
            <input id="proj-live-url" name="liveUrl" data-proj-live-url type="url"
                   maxlength="1000" autocomplete="off" spellcheck="false" translate="no"
                   aria-describedby="hint-proj-live-deploy" placeholder="https://example.com"
                   value="${esc(projectLiveUrl(entry))}">
          </div>
          <div class="settings-field">
            <label class="proj-live-label" for="proj-deploy-env">GitHub environment</label>
            <input id="proj-deploy-env" name="deployEnvironment" data-proj-deploy-env type="text"
                   maxlength="200" autocomplete="off" spellcheck="false" translate="no"
                   aria-describedby="hint-proj-live-deploy" placeholder="Production"
                   value="${esc(projectDeployEnvironment(entry))}">
          </div>
        </div>
        <p class="settings-hint" id="hint-proj-live-deploy">Where the run header’s live badge and Deployed card link once a merge is live. Set GitHub environment when a repository deploys more than one production app (such as a site and Storybook). Leave both empty to follow GitHub’s primary production deployment.</p>
      </div>
    </fieldset></div>
    <div class="settings-card"><fieldset class="settings-fieldset" aria-describedby="hint-proj-agent">
      <legend class="settings-label">Agents</legend>
      <div class="project-control-grid">${controls('agent')}</div>
      <p class="settings-hint" id="hint-proj-agent">Include Claude Code’s credit line in this project’s commits and PRs. Saved to the repository’s <code translate="no">.claude/settings.local.json</code> straight away.</p>
      ${harnessSections}
    </fieldset></div>
    </div>
    <div class="project-detail-col">
    <div class="settings-card"><fieldset class="settings-fieldset">
      <legend class="settings-label">Runs &amp; workspace</legend>
      <div class="settings-field proj-wt-wrap">
        <orc-select id="proj-wt" name="proj-wt" data-proj-worktree label="Use a managed worktree">
          <option value="inherit" ${wtVal === 'inherit' ? 'selected' : ''}>Default (on)</option>
          <option value="on" ${wtVal === 'on' ? 'selected' : ''}>On</option>
          <option value="off" ${wtVal === 'off' ? 'selected' : ''}>Off</option>
        </orc-select>
      </div>
      ${projectDevServerHtml(entry, wtVal === 'off')}
      <div class="settings-subblock">
        <div class="settings-field">
          <orc-select id="proj-runs-at-once" name="proj-runs-at-once" data-proj-runs-at-once label="Runs working at once">
            ${runsAtOnceOptions.map(option => `<option value="${option.value}" ${runsAtOnce === option.value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
          </orc-select>
        </div>
        <p class="settings-hint">With a limit, this project’s other runs wait in a queue and start when a run stops for you or reaches Ship. Use it when the agent’s account would hit its usage limit or the Mac slows down with many builds at once. Queue mode also caps total runs across all projects. Saved on this computer only: your other computers keep their own limit.</p>
      </div>
    </fieldset></div>
    <div class="settings-card"><fieldset class="settings-fieldset proj-verify" id="proj-verify" aria-describedby="hint-proj-verify">
      <legend class="settings-label">Verification</legend>
      <p class="proj-verify-state" id="proj-verify-state" role="status" aria-live="polite"></p>
      <div class="proj-verify-steps" id="proj-verify-steps" data-code-box hidden>
        <pre class="proj-verify-text" id="proj-verify-text" translate="no" data-folded="true"></pre>
        <div class="proj-verify-tools">
          <orc-icon-button id="proj-verify-maximise" variant="ghost" size="compact" label="Maximise steps">${MAXIMISE_ICON}</orc-icon-button>
          ${copyButtonHtml('Copy steps')}
        </div>
        <button type="button" class="proj-verify-more" id="proj-verify-more" aria-controls="proj-verify-text" aria-expanded="false" hidden></button>
      </div>
      <div class="proj-verify-change" id="proj-verify-change" hidden>
        <div class="settings-field">
          <label class="settings-label" for="proj-verify-request">What should change?</label>
          <textarea id="proj-verify-request" rows="3" data-settings-unsaved aria-describedby="proj-verify-request-error"
                    placeholder="Also check the iOS build, and stop using the orc-park world"></textarea>
          <p class="settings-note error" id="proj-verify-request-error" hidden>Say what should change first.</p>
        </div>
        <div class="proj-verify-actions">
          <orc-button id="proj-verify-update" size="compact">Update steps</orc-button>
          <orc-button id="proj-verify-redo" variant="ghost" size="compact">Set up again</orc-button>
        </div>
      </div>
      <div id="proj-verify-offer" hidden><orc-button id="proj-verify-setup" variant="ghost" size="compact">Set up verification</orc-button></div>
      <p class="settings-hint" id="hint-proj-verify">Pick a model, then start a run that looks at how this project is tested and run, asks what you care about checking, and writes a <em>Verifying changes</em> section in its <code translate="no">AGENTS.md</code>. Every later run follows it to check its work.</p>
    </fieldset></div>
    <div class="settings-card"><fieldset class="settings-fieldset cp-danger">
      <legend class="settings-label">Delete project</legend>
      <p class="settings-hint">Permanently remove Orc-managed data for this project. Git branches and repository files are always preserved.</p>
      <div><orc-button id="project-delete-open" class="danger" variant="ghost" size="compact">Delete project…</orc-button></div>
      <div id="project-delete-preview" role="status" aria-live="polite" aria-atomic="true"></div>
    </fieldset></div>
    </div>
  </div>
  ${settingsStatusBarHtml()}`;
}

// The Live dev server switch and its fields, inside Runs & workspace. A dev
// server only runs inside a worktree, so the block hides while worktrees are
// Off. Field values stay in the page when the switch goes off, so turning it
// straight back on restores them.
export function projectDevServerHtml(entry, worktreeOff = false) {
  const server = projectWorktreeServer(entry) || {};
  const on = Boolean(projectWorktreeServer(entry));
  return `<div class="settings-subblock proj-dev-server" data-proj-dev-server ${worktreeOff ? 'hidden' : ''}>
        <orc-switch class="settings-check" id="proj-dev-server" name="proj-dev-server" data-proj-dev-server-on label="Live dev server" aria-describedby="hint-proj-dev-server" ${on ? 'checked' : ''}></orc-switch>
        <p class="settings-hint proj-dev-server-hint" id="hint-proj-dev-server">Serve each run’s branch from its worktree, on localhost.</p>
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
      const field = $('proj-deploy-command');
      field.value = suggestion.command;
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
  '': 'Runs start from the repository’s default branch and merge back into it. A run can pick another branch from its Ship menu.',
  fixed: 'Runs start from this branch, merge back into it and open their PRs against it. Merge and push and Yeet it push it to origin. Picking another on a run’s Ship menu merges that run there.',
  ask: 'The Ship button opens a branch picker on the last branch picked, and that pick becomes this branch. Merge and push and Yeet it push it to origin.',
};
export function projectMergeBranchFieldHtml(entry, merges) {
  const branch = projectMergeBranch(entry);
  const recent = projectMergeBranchRecent(entry);
  const into = projectMergeInto(entry);
  const chip = name => `<button type="button" class="proj-merge-chip" data-merge-branch-chip="${esc(name)}" aria-pressed="${name === branch}" translate="no">${esc(name)}</button>`;
  return `<div class="settings-field proj-merge-branch" data-merge-into-field ${merges ? '' : 'hidden'}>
        <p class="settings-label" id="proj-merge-into-label" aria-hidden="true">Merge into</p>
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
        <p class="settings-hint" id="hint-proj-merge-branch">${MERGE_INTO_HINTS[into]}</p>
      </div>`;
}

function renderProjectSettingsForm(projectKey) {
  const project = settingsProjectForPath(projectKey, settingsData.projects);
  const body = project
    ? projectDetailControlsHtml(project, settingsData.config.repos || {}, defaultShipAction(settingsData.config), settingsData.defaultPrBodyInstructions)
    : `<section aria-labelledby="project-settings-title"><h3 id="project-settings-title" tabindex="-1">Project not found</h3><p class="settings-note error" role="alert">This project is no longer available.</p><a class="settings-btn-inline" href="#settings/projects">Return to Settings</a></section>`;
  const fromRun = settingsCameFrom?.endsWith(`/${CONTROL_KEY}`)
    && projectSettingsTargetHash(settingsCameFrom, runs, '', settingsData.projects) === projectSettingsHash(project?.key || projectKey).slice(1);
  const back = fromRun ? { backHref: `#${settingsCameFrom}`, backLabel: 'Back to run settings' } : null;
  $('settings-view').innerHTML = settingsSkeletonHtml(body, projectKey, back);
  if (project) wireProjectSettingsEvents(project);
  const title = $('project-settings-title');
  title?.focus();
  announce(project ? `Settings, ${project.path}` : 'Settings, project not found');
}

// Agents always run headlessly, so this card only appears when no CLI is installed.
function sessionBackendCardHtml(ui, headlessAvailable) {
  if (headlessAvailable !== false) return '';
  return `<div class="settings-card">
    <fieldset class="settings-fieldset"><legend class="settings-label">Agent sessions</legend>
    <p class="settings-note warn">Install the Claude or Codex CLI to start a run.</p>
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
function qaChatModelOptionsHtml(picked, saved) {
  const catalog = (globalThis.ORC_DISCOVERED_MODELS?.claude || []).filter(row => typeof row?.id === 'string' && row.id);
  const kept = id => id === saved || id === picked;
  const listed = catalog.filter(row => kept(row.id) || !modelIsHidden('claude', row.id));
  const missing = [QA_CHAT_DEFAULT.model, saved, picked].filter((id, index, ids) =>
    id && ids.indexOf(id) === index && !listed.some(row => row.id === id)
    && (kept(id) || !modelIsHidden('claude', id)));
  return [...missing.map(id => ({ id })), ...listed].map(row =>
    `<option value="${esc(row.id)}" ${row.id === picked ? 'selected' : ''}>${esc(qaChatModelName(row.id, row.label))}</option>`).join('');
}

// A catalogue that lands after the form drew redraws the list and keeps an
// unsaved pick.
function syncQaChatModelOptions() {
  const select = $('set-qa-chat-model');
  if (!select) return;
  const html = qaChatModelOptionsHtml(select.value, qaChatChoice(settingsData.config?.ui).model);
  if (html === select.innerHTML) return;
  select.innerHTML = html;
  select.syncCustomSelect?.();
}

function settingsChoiceHtml(id, label, value, options, noteHtml) {
  return `<div class="settings-field settings-choice">
    <p class="settings-subblock-title" aria-hidden="true">${esc(label)}</p>
    <orc-segmented id="set-${id}" label="${esc(label)}" aria-describedby="hint-${id}" value="${esc(value)}">
      ${options.map(option => `<button type="button" value="${esc(option.value)}">${esc(option.label)}</button>`).join('')}
    </orc-segmented>
    <div class="settings-hint" id="hint-${id}">
      <ul class="settings-choice-hints" role="list">
        ${options.map(option => `<li><span class="sr-only">${esc(option.label)}:</span> ${esc(option.hint)}</li>`).join('')}
      </ul>
      <p class="settings-hint">${noteHtml}</p>
    </div>
  </div>`;
}

function qaChatCardHtml(ui) {
  const chosen = qaChatChoice(ui);
  return `<div class="settings-card" data-settings-anchor="qa-window">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">QA window</legend>
      <div class="settings-field">
        <orc-select id="set-qa-chat-model" name="set-qa-chat-model" label="Chat model" aria-describedby="hint-qa-chat">
          ${qaChatModelOptionsHtml(chosen.model, chosen.model)}
        </orc-select>
      </div>
      <div class="settings-field">
        <orc-segmented id="set-qa-chat-effort" label="Chat effort" aria-describedby="hint-qa-chat" value="${chosen.effort}">${QA_CHAT_EFFORTS.map(([value, label]) => `<button type="button" value="${value}">${label}</button>`).join('')}</orc-segmented>
      </div>
      <p class="settings-hint" id="hint-qa-chat">The model Greg answers on when you chat in a QA window. You can pick another for one window from the chat itself.</p>
      ${qaOpensInPlaceByDefault() ? `<orc-switch class="settings-check" id="set-qa-own-window" label="Open QA in its own window" aria-describedby="hint-qa-own-window" ${qaOwnWindow() ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-qa-own-window">On this device QA opens in this tab, with Back to Orc at the top of its steps. Saved on this device only.</p>` : ''}
    </fieldset>
    <fieldset class="settings-fieldset" id="qa-recording">
      <legend class="settings-label">Auto-QA</legend>
      <div data-recording-fields></div>
      <p class="settings-hint" role="status">Loading recording settings…</p>
    </fieldset>
    </div>`;
}

const RUN_ALERTS = [
  ['attention', 'Input is needed'], ['plan', 'Plan is ready'], ['answered', 'Question answered'],
  ['ship', 'Ready to merge'], ['finished', 'Run finished'], ['merged', 'Merged'],
];

// Vault alerts start on, so Settings saves them only when switched off.
const VAULT_ALERTS = [['vaultReady', 'Vault is ready'], ['vaultProposal', 'Vault proposal waiting']];

function notificationsHtml(choices) {
  const toggle = (key, label, on = choices?.[key] === true) => `<orc-switch class="settings-check" name="set-alert-${key}" id="set-alert-${key}"
    data-alert="${key}"${on === 'default' ? ' data-alert-default="on"' : ''} label="${esc(label)}" ${on === true || (on === 'default' && choices?.[key] !== false) ? 'checked' : ''}></orc-switch>`;
  return `<fieldset class="settings-fieldset" data-settings-anchor="notifications" id="event-alerts">
    <legend class="settings-label">Notifications</legend>
    <p class="settings-hint">Choose when a pop-up appears in Orc. You can mute sounds separately.</p>
    <div class="settings-alerts">${RUN_ALERTS.map(([key, label]) => toggle(key, label)).join('')}${VAULT_ALERTS.map(([key, label]) => toggle(key, label, 'default')).join('')}</div>
    <div class="settings-automute">
      ${toggle('phone', 'Also send run and vault alerts to signed-in iPhones')}
      <p class="settings-hint">Choose which automation alerts each vault sends in its Automations settings.</p>
    </div>
  </fieldset>`;
}

function eventSoundRowsHtml(choices) {
  return SOUND_EVENTS.map(event => eventSoundRowHtml(event, choices)).join('');
}

function eventSoundRowHtml(event, choices) {
  const chosen = eventSound(event.id, choices);
  const following = event.follows && !Object.hasOwn(Object(choices), event.id) ? event.follows : '';
  const options = [[NO_SOUND, 'No sound'], ...allSounds().map(sound => [sound.id, sound.label]), [ADD_SOUND, 'Your own sound…']];
  return `<div class="settings-event-sound">
        <div class="settings-field">
          <orc-select id="set-sound-${event.id}" name="set-sound-${event.id}" label="${esc(event.label)}" aria-describedby="hint-sound-${event.id}"${following ? ` data-sound-following="${esc(following)}"` : ''}>
            ${options.map(([value, label]) => `<option value="${value}" ${chosen === value ? 'selected' : ''}>${esc(label)}${value === defaultEventSound(event.id, choices) ? ' (default)' : ''}</option>`).join('')}
          </orc-select>
        </div>
        <button type="button" id="sound-play-${event.id}" class="settings-btn-inline" aria-label="Play the ${esc(event.label)} sound" ${chosen === NO_SOUND ? 'disabled' : ''}>Play</button>
        <p class="settings-hint" id="hint-sound-${event.id}">${esc(event.hint)}</p>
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
      <p class="settings-hint" id="hint-sound-add">MP3, WAV, M4A, OGG, FLAC or AIFF, up to 5 MB. Orc keeps a copy in ~/.orc/sounds on the Mac it runs on, and every event above can play it.</p>`;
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
globalThis.document?.addEventListener?.('orc:quiet', renderSoundQuietNote);
globalThis.window?.addEventListener?.('orc-plugins-changed', renderSoundQuietNote);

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
  const tab = settingsTabFromHash() || 'general';
  $('settings-view').innerHTML = settingsSkeletonHtml('');
  const { config, projects } = settingsData;
  const orderedProjects = sortSettingsProjects(projects);
  const busiest = busiestProjectRuns(orderedProjects);
  const now = Date.now();
  const ui = config.ui || {};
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
    ${settingsPanelHtml('general', tab, `
    <div class="settings-card" data-settings-anchor="composer">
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
      ${fastModeSettingsHtml(ui, settingsData)}
      <div class="settings-subblock" data-settings-anchor="fix-red-main">
        <orc-switch class="settings-check" id="set-fix-red-main" name="set-fix-red-main" label="Fix red main by itself" aria-describedby="hint-fix-red-main" ${ui.fixRedMain !== false ? 'checked' : ''}></orc-switch>
        <p class="settings-hint" id="hint-fix-red-main">When a run finds a test failing on Orc’s own main, Orc reruns it there. If it still fails, Orc starts one run to fix it for every run that hit it. That run stops at Ship for you.</p>
      </div>
      <p class="settings-hint">Saved on this computer only: your other computers keep their own answer.</p>
    </fieldset>
    </div>
    <div class="settings-card" data-settings-anchor="performance">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Performance &amp; storage</legend>
      <div class="settings-group" data-settings-anchor="run-mode">
        ${settingsChoiceHtml('power-mode', RUN_MODE_LABEL, powerModeOf(ui), POWER_MODES,
          'Queue mode follows sidebar priority order and caps test and build workers.')}
        <div class="settings-queue-builds" id="queue-builds" ${powerModeOf(ui) === 'low' ? '' : 'hidden'}>
          <div class="settings-field">
            <orc-select id="set-queue-runs-at-once" name="set-queue-runs-at-once" label="Runs working at once">
              ${queueRunsAtOnceOptions.map(option => `<option value="${option.value}" ${queueRunsAtOnce === option.value ? 'selected' : ''}>${esc(option.label)}</option>`).join('')}
            </orc-select>
          </div>
          <orc-switch class="settings-check" id="set-queue-builds" name="set-queue-builds" label="Only queue build runs" aria-describedby="hint-queue-builds" ${queueBuildsOnlyOf(ui) ? 'checked' : ''}></orc-switch>
          <p class="settings-hint" id="hint-queue-builds">Plans, questions, reviews and flashcards start straight away. Builds take open slots in priority order, and each keeps its place until Ship.</p>
        </div>
        <p class="settings-hint">Every mode runs only the tests a change touches. A change reaches each run from its next message. Saved on this computer only: your other computers keep their own mode.</p>
      </div>
      <div class="settings-subblock storage-usage" data-settings-anchor="storage-usage">
        <div id="storage-usage" class="storage-usage" aria-live="polite">${storageUsageHtml({ folders: [] })}</div>
        <p class="settings-hint">Measured once a day and when you open Settings. Orc warns you once each time the total passes the limit. It deletes nothing itself: Clean up moves old Orc versions nothing is using to the Bin.</p>
        <div class="settings-field">
          <orc-select id="set-storage-limit" name="set-storage-limit" label="Warn when Orc’s files pass">
            ${storageLimitOptionsHtml(ui.storageWarnGb)}
          </orc-select>
        </div>
      </div>
      <div class="settings-subblock" data-settings-anchor="storage">
        <div class="settings-field">
          <orc-select id="set-archive-assets" name="set-archive-assets" label="${window.ORC_INSTANCE?.windows ? 'Archive settled runs’ files' : 'Move settled runs’ files to the Bin'}" aria-describedby="hint-archive-assets">
            ${archiveAssetOptionsHtml(ui.archiveSettledAssetsDays)}
          </orc-select>
        </div>
        <p class="settings-hint" id="hint-archive-assets">Screenshots stay at lower quality while their full-size copies, recordings and other large files move to ${window.ORC_INSTANCE?.windows ? '<code>~/.orc/archived-assets</code> in Ubuntu' : 'the Bin'}. Plans, PR bodies, decisions and chat history stay.</p>
        <div><orc-button id="proj-export-btn" variant="ghost" size="compact">Export data…</orc-button></div>
        <p class="settings-hint">Download a zip archive of run history and artifacts for the projects you choose.</p>
      </div>
    </fieldset>
    </div>
    <div class="settings-card" data-settings-anchor="updates">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Updates</legend>
      <orc-switch class="settings-check" id="set-auto-update" name="set-auto-update" label="Automatic updates" aria-describedby="hint-auto-update" ${ui.autoUpdate === true ? 'checked' : ''}></orc-switch>
      <p class="settings-hint" id="hint-auto-update">Orc installs each new release by itself while no run is working, then tells you what changed. Copies unpacked from a download can’t update themselves. Saved on this computer only.</p>
    </fieldset>
    </div>
    ${t3codeImportCardHtml()}
    ${sessionBackendCardHtml(ui, settingsData.headlessAvailable)}
    ${qaChatCardHtml(ui)}
    ${costCurrencyCardHtml(ui)}
    ${shortcutSettingsHtml({ tipsOn: ui.shortcutTips !== false })}
    ${fileActionsSettingsHtml()}`)}
    ${settingsPanelHtml('projects', tab, `
    <div class="settings-card" data-settings-anchor="projects">
    <fieldset class="settings-fieldset" id="settings-projects">
      <legend class="settings-label">Projects</legend>
      <p class="settings-hint" id="projects-hint">Open a project to change how it ships, its worktree and tickets, or to delete it.</p>
      <div id="proj-toolbar">
        ${orderedProjects.length ? `<div id="proj-search-box">
          <svg class="proj-search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" id="proj-search" name="proj-search" placeholder="Search projects…" aria-label="Search projects" aria-controls="settings-projects-list" autocomplete="off" spellcheck="false">
        </div>` : ''}
      </div>
      ${orderedProjects.length ? '<p id="proj-search-status" class="settings-note" role="status" aria-live="polite"></p>' : ''}
      <ol id="settings-projects-list" role="list">${orderedProjects.length ? orderedProjects.map(project => projectIndexRowHtml(project, now, busiest)).join('') : '<li id="settings-projects-empty" class="settings-note">No projects yet. Add a repository path below.</li>'}</ol>
      <div id="proj-add">
        <orc-input type="text" id="proj-add-path" placeholder="~/Projects/my-repo" aria-label="Repo path to add"></orc-input>
        <orc-button id="proj-add-btn" variant="ghost" size="compact">Add repo</orc-button>
        <span id="proj-add-status" class="settings-note" role="status" aria-live="polite"></span>
      </div>
    </fieldset>
    </div>
    ${shipDefaultCardHtml(config, orderedProjects)}`, 'settings-projects')}
    ${settingsPanelHtml('appearance', tab, `
    ${motionVisualsCardHtml()}
    ${themeGalleryCardHtml()}`, 'settings-panel-single settings-panel-wide')}
    ${settingsPanelHtml('sounds', tab, `
    <div class="settings-card" data-settings-anchor="sound-effects">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Sound effects</legend>
      <orc-switch class="settings-check cp-power" id="set-sounds" name="set-sounds" label="Sound effects" description="Every sound Orc makes: the ones chosen here for each event, and the spoken lines of themes and delivery scenes. Runs still show their usual tag." ${sounds ? 'checked' : ''}></orc-switch>
      <div class="settings-volume">
        <label for="sound-volume">Volume</label>
        <input type="range" id="sound-volume" min="0" max="100" step="5" value="${volume}" style="--cp-level: ${volume / 100}" tabindex="0" aria-describedby="hint-sound-volume">
        <output id="sound-volume-value" for="sound-volume">${volume}%</output>
      </div>
      <p class="settings-hint" id="hint-sound-volume">Saved in this browser only. Other browsers and the desktop app keep their own volume.</p>
      <div class="settings-automute">
        <orc-switch class="settings-check" id="set-automute" label="Automute during meetings" aria-describedby="hint-automute"></orc-switch>
        <p class="settings-hint" id="hint-automute"></p>
        <p class="settings-note" id="sound-quiet-note" hidden></p>
      </div>
    </fieldset>
    </div>
    <div class="settings-card settings-event-options">
    <fieldset class="settings-fieldset" data-settings-anchor="event-sounds">
      <legend class="settings-label">Event sounds</legend>
      <p class="settings-hint">The sound each event plays when a run reaches it. Choosing one plays it.</p>
      <div id="event-sound-rows">${eventSoundRowsHtml(ui.eventSounds)}</div>
      <div id="custom-sounds" class="settings-custom-sounds">${customSoundsHtml()}</div>
      <input type="file" id="sound-file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aif,.aiff" hidden>
      <span id="sound-test-status" class="settings-note" role="status" aria-live="polite"></span>
    </fieldset>
    ${notificationsHtml(ui.eventAlerts)}
    </div>`, 'settings-sounds')}
    ${settingsPanelHtml('account', tab, `
    ${accountLoginsHtml(ui.showUsage !== false)}
    <div class="settings-account-side">
    ${githubSettingsHtml()}
    <div class="settings-plugin-accounts" data-plugin-accounts></div>
    ${secretSettingsHtml()}
    </div>
    <div class="settings-account-devices">
    ${devicesSettingsHtml()}
    ${linkSettingsHtml()}
    </div>`, 'settings-account')}
    ${settingsPanelHtml('orchestrate', tab, orchestratePanelHtml(), 'settings-panel-single settings-panel-wide settings-orchestrate')}
    ${settingsPanelHtml('integrations', tab, integrationsPanelHtml(config), 'settings-panel-single settings-panel-wide settings-integrations')}
    ${settingsPanelHtml('instructions', tab, instructionsPanelHtml(), 'settings-instructions')}
    ${settingsPanelHtml('plugins', tab, pluginSettingsHtml(), 'settings-panel-single settings-panel-wide')}
    ${settingsStatusBarHtml()}
  `;
  $('settings-body').insertAdjacentHTML('afterend', settingsTabViewPanelsHtml(tab));
  const actions = $('settings-actions');
  if (actions) actions.hidden = SETTINGS_TABS_SAVING_THEMSELVES.has(tab);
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
  mountThemeGallery();
  mountPluginSettings(focusPlugin);
  mountShortcutSettings({ onChange: () => scheduleSettingsSave() });
  mountFileActionsSettings();
  mountAccountLogins();
  mountGithubSettings();
  document.querySelectorAll('[data-plugin-accounts]').forEach(mountPluginAccounts);
  mountSecretSettings();
  mountDevicesSettings();
  mountSettingsMasonry($('settings-panel-account'));
  syncSettingsTabView();
  mountInstructionsSettings(tab === 'instructions');
  if (tab === 'orchestrate') activateOrchestrate();
  if (tab === 'integrations') activateIntegrations();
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
    if (el.closest('.settings-volume') || el.closest('#proj-add') || el.closest('#proj-search-box') || (el.closest('#account-logins') && el.id !== 'set-show-usage') || el.closest('#link-card') || el.closest('#secrets-card') || el.closest('#file-actions-card') || el.closest('#theme-settings') || el.closest('#theme-gallery') || el.closest('#pair-custom') || el.closest('#event-sound-rows') || el.closest('#custom-sounds') || el.closest('#settings-panel-instructions') || el.closest('#settings-panel-orchestrate') || el.id === 'sound-file') return;
    // A switch with no name acts at once, as Tailscale's and a plugin's do.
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
  mountRecordingSettings($('qa-recording'));
  mountFastModeSettings(settingsData);
  $('set-permission-default')?.addEventListener('change', markDirty);
  $('set-started-run')?.addEventListener('change', markDirty);
  $('set-cost-currency')?.addEventListener('change', markDirty);
  $('set-qa-chat-effort')?.addEventListener('change', markDirty);
  $('set-qa-own-window')?.addEventListener('change', event => setQaOwnWindow(event.target.checked));

  const addBtn = $('proj-add-btn');
  const addInput = $('proj-add-path');
  const addStatus = $('proj-add-status');
  const addRepo = async () => {
    const raw = addInput.value.trim();
    if (!raw) { addInput.focus(); return; }
    addBtn.disabled = true;
    addStatus.className = 'settings-note';
    addStatus.textContent = 'Checking…';
    try {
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
    $('event-sound-rows').innerHTML = eventSoundRowsHtml(choices);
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
      button.disabled = select.value === NO_SOUND;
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

// TESTABLE: what project Settings says about a project's verification steps
// `state` is what /api/project-verification reported
// (ui/project_verification.py). The note is HTML: the steps' place in code.
export function projectVerificationNote(state) {
  const code = text => `<code translate="no">${esc(text)}</code>`;
  if (state?.state === 'repo') return `Runs follow the <em>${esc(state.heading || 'Verifying changes')}</em> section in ${code(state.file)}.`;
  if (state?.state === 'private') return `Runs follow your private verification guide in ${code(state.path)}. It stays out of the repository.`;
  if (state?.state === 'plugin') return `Runs follow the ${esc(state.plugin)} plugin’s verification guide. It comes with the plugin, so it changes there.`;
  if (['dismissed', 'missing', 'skipped'].includes(state?.state)) return 'Runs have no verification steps for this project yet.';
  return '';
}

// Steps longer than this fold, with a button to show them all.
export const PROJECT_VERIFICATION_FOLDED_LINES = 6;

// What the card offers: the steps (repo, private and plugin), Update steps
// and Set up again (repo and private, which a run may change), or Set up
// verification (no steps yet, Not now included, or a lookup that failed).
const PROJECT_VERIFICATION_STEPS_STATES = ['repo', 'private', 'plugin'];
export function projectVerificationParts(state) {
  const steps = typeof state?.steps === 'string' ? state.steps.replace(/\s+$/, '') : '';
  const lines = steps ? steps.split('\n').length : 0;
  const changeable = state?.state === 'repo' || state?.state === 'private';
  return {
    steps, lines, folds: lines > PROJECT_VERIFICATION_FOLDED_LINES,
    change: changeable, setup: !PROJECT_VERIFICATION_STEPS_STATES.includes(state?.state),
    hint: changeable
      ? '<b>Update steps</b> starts a run that changes the steps as you describe and tries them once. <b>Set up again</b> studies the project from scratch and rewrites them. Both pick a model first, like setup does.'
      : state?.state === 'plugin' ? ''
        : 'Pick a model, then start a run that looks at how this project is tested and run, asks what you care about checking, and writes a <em>Verifying changes</em> section in its <code translate="no">AGENTS.md</code>. Every later run follows it to check its work.',
  };
}
// END TESTABLE: what project Settings says about a project's verification steps

// Every button here opens the project home's Set up verification card on its
// choice of model, the way a first setup starts; nothing launches from
// Settings itself.
async function wireProjectVerification(project) {
  const card = $('proj-verify');
  if (!card) return;
  let state = null;
  const offer = request => {
    ncSwitchProject(project.path);
    route();
    offerProjectVerification(project.path, request);
  };
  const request = $('proj-verify-request');
  const requestError = $('proj-verify-request-error');
  request.addEventListener('input', () => {
    requestError.hidden = true;
    request.removeAttribute('aria-invalid');
  });
  $('proj-verify-setup').onclick = () => offer({ mode: 'setup' });
  $('proj-verify-redo').onclick = () => offer({ mode: 'redo', state });
  $('proj-verify-update').onclick = () => {
    const change = request.value.trim();
    if (!change) {
      requestError.hidden = false;
      request.setAttribute('aria-invalid', 'true');
      request.focus();
      return;
    }
    offer({ mode: 'update', state, change });
  };
  const text = $('proj-verify-text');
  const more = $('proj-verify-more');
  const paintFold = lines => {
    const folded = text.dataset.folded === 'true';
    more.textContent = folded ? `Show all ${lines} lines` : 'Show fewer lines';
    more.setAttribute('aria-expanded', String(!folded));
  };
  try {
    const response = await fetch(`/api/project-verification?${new URLSearchParams({ project: project.path })}`);
    state = response.ok ? await response.json() : null;
  } catch {
    state = null;
  }
  if (!card.isConnected) return;
  const parts = projectVerificationParts(state);
  $('proj-verify-state').innerHTML = (parts.steps ? '<span class="proj-verify-tick" aria-hidden="true">✓</span>' : '')
    + projectVerificationNote(state);
  $('proj-verify-steps').hidden = !parts.steps;
  text.textContent = parts.steps;
  text.dataset.folded = String(parts.folds);
  more.hidden = !parts.folds;
  if (parts.folds) paintFold(parts.lines);
  more.onclick = () => {
    text.dataset.folded = String(text.dataset.folded !== 'true');
    paintFold(parts.lines);
  };
  const maximise = $('proj-verify-maximise');
  maximise.onclick = () => openTextStage({ title: 'Verification steps', text: parts.steps, copyLabel: 'Copy steps', from: maximise });
  $('proj-verify-change').hidden = !parts.change;
  $('proj-verify-offer').hidden = !parts.setup;
  $('hint-proj-verify').innerHTML = parts.hint;
  $('hint-proj-verify').hidden = !parts.hint;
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

function wireProjectSettingsEvents(project) {
  const body = $('settings-body');
  wireProjectVerification(project);
  body.onsubmit = event => { event.preventDefault(); flushSettingsSave(); };
  $('settings-retry-save').onclick = saveSettings;
  const markDirty = event => scheduleSettingsSave({ debounce: settingsControlNeedsDebounce(event.currentTarget) });
  // [data-settings-unsaved] fields feed a button instead of the config.
  body.querySelectorAll(':is(input, select, orc-select, orc-checkbox, orc-switch, orc-input, textarea):not([data-settings-unsaved])').forEach(control =>
    control.addEventListener(settingsControlNeedsDebounce(control) ? 'input' : 'change', markDirty));
  wireProjectMergeBranch(markDirty);
  const genRulesList = $('proj-gen-rules');
  const genAddBtn = $('proj-gen-add');
  if (genAddBtn && genRulesList) {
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
      if (hadContent || settingsDirty) scheduleSettingsSave();
      genAddBtn.focus();
    });
  }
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
  const cfg = JSON.parse(JSON.stringify(settingsData.config));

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
  for (const [id, key, fallback] of [['set-sounds', 'sounds', true], ['set-offer-fast', 'offerFastMode', true], ['set-offer-permissions', 'offerPermissionSwitch', false], ['set-show-usage', 'showUsage', true], ['set-queue-builds', 'queueBuildsOnly', true], ['set-auto-update', 'autoUpdate', false], ['set-fix-red-main', 'fixRedMain', true], ['set-shortcut-tips', 'shortcutTips', true]]) {
    const control = $(id);
    if (!control) continue;
    if (control.checked === fallback) delete cfg.ui[key];
    else cfg.ui[key] = control.checked;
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
  if ($('set-offer-ship-when-done')) writeOfferShipWhenDone(cfg, $('set-offer-ship-when-done').checked);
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
  const offerRetry = () => {
    setSettingsDirty(true);
    const retry = $('settings-retry-save');
    if (retry) retry.hidden = false;
  };
  if ($('settings-retry-save')) $('settings-retry-save').hidden = true;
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
      offerRetry();
    }
  } catch (e) {
    paintSettingsStatus('Failed to save: ' + e.message + ' — change remains unsaved', 'error');
    offerRetry();
  } finally {
    setSettingsSaving(false);
    if (settingsSaveQueued) {
      setSettingsSaveQueued(false);
      saveSettings();
    }
  }
}

bindSettingsForm({ buildConfigFromForm, loadSettings, renderSettingsForm, saveSettings, unmountPluginSettingsDetail, unmountFileActionsSettings });
