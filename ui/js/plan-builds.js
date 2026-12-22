// The launch choices for one run started outside the composer: the build a
// plan starts, and plugins that reuse this row.
import { ORCHESTRATE_MARK_PATHS } from './agent-marks.js';
import { cachedConfigData, fetchConfigData } from './config-data.js';
import { agentAccountsMap, isFastChoice, launchEffortLevels, launchPermissionMode, launchTakesEffort, launchTakesPermissions, ncAgents, ncDefaultAgent, ncSupportsUltra, normalizeAgentAccounts, permissionDefaultSkips, savedTimeLimit, timeLimitApplies, validTimeLimit } from './launch-options.js';
import { fitLaunchBar } from './launch-bar-fit.js';
import { launchPresets, subscribeLaunchPresets } from './launch-presets.js';
import { syncModelCatalog } from './model-catalog.js';
import { ensureLaunchControls } from './secondary-screens.js';
import { bindTimeLimitMenu, createLaunchSelection, drawTimeLimitMenu, effortControlState, launchModelFor, launchModelSelection, timeLimitMenuHtml } from './launch-selection.js';

// The saved default effort for `presetId`'s lead route when `(agent, model)`
// accepts it, else null (presets not loaded, preset deleted, lead saves no
// effort, or level unavailable here).
function validPresetLeadEffort(presetId, agent, model, capabilities = {}) {
  if (!presetId) return null;
  const found = launchPresets().find(preset => preset.id === presetId);
  const effort = found?.lead?.effort;
  if (!effort || !launchTakesEffort({ agent, model })) return null;
  const selected = launchModelSelection({ agent, model });
  const ultra = ncSupportsUltra(capabilities, selected.agent, selected.model);
  const { options } = effortControlState(effort, ultra, launchEffortLevels(capabilities, agent, model));
  return options.some(([key]) => key === effort) ? effort : null;
}

// The launch settings a run records, as the choices a launch selection takes.
// A plan written on its preset's Planner builds on the Lead it recorded; a plan
// under an Orchestrate preset starts at the preset lead's default effort.
export function planRunChoices(meta, accounts = [], { capabilities = {}, presetLeadEffort = true } = {}) {
  const lead = meta?.planBuildLead && typeof meta.planBuildLead === 'object' ? meta.planBuildLead : null;
  const recorded = lead ? { harness: lead.agent, launchModel: lead.model, launchEffort: lead.effort,
    launchFast: lead.fast, agentAccount: lead.account || lead.claudeAccount, claudeAccount: lead.claudeAccount } : meta;
  const agent = ncAgents().includes(recorded?.harness) ? recorded.harness : ncDefaultAgent();
  const model = launchModelFor(agent, recorded?.launchModel ?? (recorded?.orchestratorModel || recorded?.model));
  const agentAccounts = normalizeAgentAccounts(accounts)[agent] || [];
  const recordedAccount = recorded?.agentAccount || recorded?.claudeAccount;
  const account = agentAccounts.includes(recordedAccount) ? recordedAccount : null;
  const preset = meta?.orchestrationPreset || meta?.orchestrationProfile;
  const leadEffort = presetLeadEffort ? validPresetLeadEffort(preset, agent, model, capabilities) : null;
  const effort = leadEffort || recorded?.launchEffort;
  // A Persistent limit the plan was launched with, for its build to keep.
  const limit = lead ? lead.timeLimitHours : meta?.launchTimeLimit?.hours;
  return {
    agent, ...model && { model }, ...effort && { effort },
    ...isFastChoice(recorded?.launchFast) && { fast: recorded.launchFast },
    ...account && (agent === 'claude' ? { claudeAccount: account } : { account }),
    ...limit > 0 && validTimeLimit(limit) && { timeLimitHours: limit },
    preset,
  };
}

// What Start work sends for a row in `state`: every choice the row shows,
// with `timeLimitHours` while Codex works at Persistent effort. Automatic
// builds as a Swarm with no profile; a named profile builds as a Swarm only
// when it routes workers, as it does from the composer.
export function planBuildChoices(state, permissionMode, timeLimitHours = 0) {
  const { agent, model } = state;
  const account = agent === 'claude' ? state.claudeAccount : state.account;
  const preset = state.preset && state.preset !== 'automatic' ? state.preset : 'automatic';
  const orchestration = preset === 'automatic' || state.orchestration !== false;
  return {
    agent, ...model && { model }, ...state.takesEffort && state.effort && { effort: state.effort },
    fast: state.takesFast ? state.fast : false,
    ...account && (agent === 'claude' ? { claudeAccount: account } : { account }),
    orchestration, ...orchestration && { orchestrationPreset: preset },
    ...permissionMode && { permissionMode },
    ...timeLimitApplies(state) && timeLimitHours > 0 && { timeLimitHours },
  };
}

// Quiet read-only profile line under the unified Build with picker while
// a saved Swarm profile is active: "<Profile> profile · <N> workers", or
// "<Profile> profile" with no worker suffix when zero workers are routed.
export function planLeadCaption(preset, state) {
  if (!preset || !preset.lead || !preset.name || !state?.agent) return '';
  const workers = typeof preset.workers === 'number' && preset.workers > 0 ? preset.workers : 0;
  return [`${preset.name} profile`, preset.implementer?.name && `${preset.implementer.name} writes code`,
    workers && `${workers} ${workers === 1 ? 'worker' : 'workers'}`].filter(Boolean).join(' · ');
}

const ROW_HTML = `
  <h3 class="plan-builds-label{labelClass}" id="{id}">{label}</h3>
  <div class="plan-builds-row" role="group" aria-labelledby="{id}">
    <span class="plan-builds-field" id="{id}-swarm-label">Swarm profile</span>
    <orc-select class="plan-builds-swarm" aria-label="Swarm profile"></orc-select>
    <span class="plan-builds-field" id="{id}-model-label">Coordinator</span>
    <orc-model-picker class="plan-builds-model" aria-labelledby="{id}-model-label" floating></orc-model-picker>
    <span class="plan-builds-field" id="{id}-effort-label" data-plan-effort-label>Effort</span>
    <div class="plan-builds-effort-row" data-plan-effort-row>
      <orc-select class="plan-builds-effort" aria-label="Effort"></orc-select>
      <span class="plan-builds-limit" hidden>{limit}</span>
      <span class="plan-builds-flags">
        <orc-fast-toggle data-flag="fast"></orc-fast-toggle>
        <orc-permission-toggle data-flag="permission"></orc-permission-toggle>
        <orc-account-toggle data-flag="account"></orc-account-toggle>
      </span>
    </div>
  </div>
  <p class="plan-builds-note" role="status" hidden></p>`;

const UNIFIED_ROW_HTML = `
  <h3 class="plan-builds-label{labelClass}" id="{id}">{label}</h3>
  <div class="plan-builds-row" role="group" aria-labelledby="{id}">
    <span class="plan-builds-field" id="{id}-model-label" data-plan-model-label>Build with</span>
    <div class="plan-builds-picker">
      <orc-model-picker class="plan-builds-model" aria-labelledby="{id}-model-label" floating profile-caption></orc-model-picker>
      <p class="plan-builds-lead" data-plan-builds-lead hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{swarmIcon}</svg><span data-plan-builds-lead-text></span></p>
    </div>
    <span class="plan-builds-field" id="{id}-effort-label" data-plan-effort-label>Effort</span>
    <div class="plan-builds-effort-row" data-plan-effort-row>
      <orc-effort-slider class="plan-builds-effort"></orc-effort-slider>
      <span class="plan-builds-limit" hidden>{limit}</span>
      <span class="plan-builds-flags">
        <orc-fast-toggle data-flag="fast"></orc-fast-toggle>
        <orc-permission-toggle data-flag="permission"></orc-permission-toggle>
        <orc-account-toggle data-flag="account"></orc-account-toggle>
      </span>
    </div>
  </div>
  <p class="plan-builds-note" role="status" hidden></p>`;

// The same choices along the foot of a prompt box, as the new-run composer
// draws them (.nc-startbar-config in project-home.css).
const BAR_HTML = `
  <div class="nc-startbar-config" role="group" aria-label="{label}">
    <div class="newconv-field nc-startbar-model"><orc-model-picker aria-label="Model" floating></orc-model-picker></div>
    <div class="newconv-field nc-startbar-effort"><orc-effort-slider></orc-effort-slider></div>
    <div class="newconv-field nc-startbar-time-limit plan-builds-limit" hidden>{limit}</div>
    <div class="newconv-field nc-startbar-fast"><orc-fast-toggle data-flag="fast" named></orc-fast-toggle></div>
    <div class="newconv-field nc-startbar-permission"><orc-permission-toggle data-flag="permission"></orc-permission-toggle></div>
    <div class="newconv-field nc-startbar-account"><orc-account-toggle data-flag="account"></orc-account-toggle></div>
  </div>
  <p class="plan-builds-note" role="status" hidden></p>`;

// Draws the row into `host`. `choices()` is what Start sends, or {} until the
// row has loaded, which starts from the settings `meta` recorded. With
// `labelHidden` the label names the row for a screen reader only, where the
// row's place already says what it is for. `bar` draws it as a prompt box's
// foot instead; the model picker lists the presets. Both draw effort as the
// slider, except the default row, which keeps its drop-down.
export function mountPlanBuilds(host, { meta, draft, onPick, labelId, label = 'Builds with', labelHidden = false, presetLeadEffort = true, unifiedSwarm = false, bar = false }) {
  unifiedSwarm ||= bar;
  let alive = true;
  let selection = null;
  let skipPermissions = null;
  let capabilities = {};
  let userPickedEffort = false;
  // The row's own time limit, or null for the one the composer saved for
  // the model. It stays on this row: a pick here changes no composer default.
  let limit = null;
  const presetId = meta?.orchestrationPreset || meta?.orchestrationProfile;
  const permissionFor = agent => {
    if (skipPermissions !== null && launchTakesPermissions(agent)) return launchPermissionMode(agent, skipPermissions);
    const lead = meta?.planBuildLead;
    if (lead?.permissionMode && agent === lead.agent) return lead.permissionMode;
    if (!lead && agent === meta?.harness && meta.launchPermissionMode) return meta.launchPermissionMode;
    return launchTakesPermissions(agent) ? launchPermissionMode(agent, permissionDefaultSkips()) : null;
  };
  let efforts = '';
  host.innerHTML = (bar ? BAR_HTML : unifiedSwarm ? UNIFIED_ROW_HTML : ROW_HTML).replaceAll('{id}', labelId).replace('{label}', label)
    .replace('{labelClass}', labelHidden ? ' sr-only' : '').replace('{limit}', timeLimitMenuHtml(labelId))
    .replace('{swarmIcon}', ORCHESTRATE_MARK_PATHS);
  host.hidden = true;
  const picker = host.querySelector('orc-model-picker');
  const swarmSelect = host.querySelector('.plan-builds-swarm');
  const modelLabel = host.querySelector('[data-plan-model-label]');
  const leadCaption = host.querySelector('[data-plan-builds-lead]');
  const leadCaptionText = host.querySelector('[data-plan-builds-lead-text]');
  const effortLabel = host.querySelector('[data-plan-effort-label]');
  const effortRow = host.querySelector('[data-plan-effort-row]');
  const slider = host.querySelector('orc-effort-slider');
  const effort = slider || host.querySelector('.plan-builds-effort');
  const flags = host.querySelector(bar ? '.nc-startbar-config' : '.plan-builds-flags');
  const note = host.querySelector('.plan-builds-note');
  const limitField = host.querySelector('.plan-builds-limit');
  const limitMenu = limitField.querySelector('orc-menu');
  const limitHours = () => limit ?? savedTimeLimit(selection?.value.model);
  const keptLimit = hours => (typeof hours === 'number' && validTimeLimit(hours) ? hours : null);
  const flag = name => flags.querySelector(`[data-flag="${name}"]`);
  let swarmKey = '';
  let pickedSwarm = presetId || 'automatic';
  const effectiveSwarm = () => {
    const all = launchPresets();
    if (!all.length) return pickedSwarm;
    const awake = all.filter(p => !p.sleeping);
    return awake.some(p => p.id === pickedSwarm) ? pickedSwarm : 'automatic';
  };

  function render() {
    if (!selection) return;
    const state = selection.snapshot();
    const profiles = launchPresets().filter(p => !p.sleeping);
    // Keep the saved profile id while presets are still loading; fall back when loaded without it.
    const shownSwarm = effectiveSwarm();
    if (unifiedSwarm) {
      const hasProfiles = profiles.some(p => Boolean(p.lead));
      const activeProfile = shownSwarm !== 'automatic' ? profiles.find(p => p.id === shownSwarm) || null : null;
      picker.toggleAttribute('presets', hasProfiles);
      picker.menuNotice = '';
      picker.selection = { ...state, preset: activeProfile?.id || null };
      const caption = planLeadCaption(activeProfile, state);
      if (leadCaption) {
        if (leadCaptionText) leadCaptionText.textContent = caption;
        else leadCaption.textContent = caption;
        leadCaption.title = caption;
        leadCaption.hidden = !caption;
      }
      if (modelLabel) modelLabel.classList.toggle('is-top', Boolean(caption));
    } else {
      picker.selection = state;
      const swarmOpts = [
        ...profiles.map(p => [p.id, p.name]),
        ['automatic', 'Automatic'],
      ];
      const nextSwarmKey = JSON.stringify([swarmOpts, shownSwarm]);
      if (swarmSelect && nextSwarmKey !== swarmKey) {
        swarmKey = nextSwarmKey;
        swarmSelect.replaceChildren(...swarmOpts.map(([id, name]) =>
          new Option(name, id, id === shownSwarm, id === shownSwarm)));
        swarmSelect.syncCustomSelect?.();
      }
      picker.menuNotice = shownSwarm !== 'automatic'
        ? 'Picking a model switches Swarm profile to Automatic.'
        : '';
    }
    const showEffort = state.takesEffort || Boolean(state.fixedEffort);
    const shownEffort = state.takesEffort ? state.effort : state.fixedEffort;
    const levels = effortControlState(shownEffort, state.takesEffort && state.ultraAvailable, state.effortLevels);
    // An orc-select reads its value from the option marked selected.
    const drawn = JSON.stringify([levels.options, levels.value]);
    if (slider) slider.selection = state;
    else if (drawn !== efforts) {
      efforts = drawn;
      effort.replaceChildren(...levels.options.map(([key, label]) =>
        new Option(label.replace(' effort', ''), key, key === levels.value, key === levels.value)));
      effort.syncCustomSelect?.();
    }
    effort.hidden = !showEffort;
    if (!slider) effort.disabled = !state.takesEffort && Boolean(state.fixedEffort);
    limitField.hidden = !timeLimitApplies(selection.value);
    if (!limitField.hidden) drawTimeLimitMenu(limitMenu, limitHours());
    flag('fast').selection = state;
    flag('fast').hidden = !state.takesFast;
    const { agent } = selection.value;
    flag('permission').checked = permissionFor(agent) === 'bypass';
    flag('permission').hidden = !launchTakesPermissions(agent);
    const account = flag('account');
    const accounts = state.accounts.length > 1;
    account.hidden = !accounts;
    if (accounts) {
      account.agent = agent;
      if (JSON.stringify(account.accounts) !== JSON.stringify(state.accounts)) account.accounts = state.accounts;
      account.value = state.account || state.accounts[0];
    }
    if (bar) for (const control of [effort, ...flags.querySelectorAll('[data-flag]')]) control.closest('.newconv-field').hidden = control.hidden;
    const anyFlag = [...flags.querySelectorAll('[data-flag]')].some(el => !el.hidden);
    if (!bar) flags.hidden = !anyFlag;
    const showExtras = !limitField.hidden || anyFlag;
    if (effortLabel) effortLabel.hidden = !showEffort;
    if (effortRow) {
      effortRow.hidden = !showEffort && !showExtras;
      effortRow.toggleAttribute('data-no-effort', !showEffort);
    }
    const missingAgent = !selection.value.agent ? 'Connect an agent in Settings to start this build.' : '';
    const said = state.blocker || missingAgent || state.effortNotice || '';
    note.textContent = said;
    note.hidden = !said;
    note.classList.toggle('is-error', Boolean(state.blocker || missingAgent));
  }

  async function open(config) {
    if (!alive || selection) return;
    capabilities = config?.launchEffort || {};
    const accounts = agentAccountsMap(config);
    let started = planRunChoices(meta, accounts, { capabilities, presetLeadEffort });
    if (!started.model && (meta?.launchModel || meta?.orchestratorModel || meta?.model)) {
      await syncModelCatalog();
      if (!alive || selection) return;
      started = planRunChoices(meta, accounts, { capabilities, presetLeadEffort });
    }
    selection = createLaunchSelection({
      storage: null, capabilities, presetAgent: started.agent, accounts, ownPreset: true });
    const model = draft && ncAgents().includes(draft.agent) && launchModelFor(draft.agent, draft.model);
    if (model) {
      userPickedEffort = true;
      const { agent, effort, fast, preset } = draft;
      pickedSwarm = typeof preset === 'string'
        ? preset
        : (draft.orchestration === false ? 'automatic' : (presetId || 'automatic'));
      const restorePreset = pickedSwarm && pickedSwarm !== 'automatic' ? pickedSwarm : undefined;
      selection.restore({ agent, model, effort, fast, preset: restorePreset, account: draft.account || started.account,
        claudeAccount: (agent === 'claude' && draft.account) || started.claudeAccount });
      limit = keptLimit(draft.timeLimitHours);
      if (typeof draft.skipPermissions === 'boolean') skipPermissions = draft.skipPermissions;
    } else {
      pickedSwarm = presetId || 'automatic';
      const restorePreset = pickedSwarm && pickedSwarm !== 'automatic' ? pickedSwarm : undefined;
      selection.restore({ ...started, preset: restorePreset });
      limit = keptLimit(started.timeLimitHours);
    }
    host.hidden = false;
    render();
    if (bar) fitLaunchBar(flags);
    host.dispatchEvent(new CustomEvent('plan-builds-ready', { bubbles: true }));
  }

  const save = () => onPick?.({ ...selection.settings, preset: effectiveSwarm(), account: selection.snapshot().account, ...limit !== null && { timeLimitHours: limit },
    ...skipPermissions !== null && { skipPermissions } });
  const pick = choice => {
    if (!selection) return;
    selection.choose(choice, { remember: false });
    save();
    render();
  };
  bindTimeLimitMenu(limitMenu, {
    hours: limitHours,
    choose: hours => {
      if (!selection || !validTimeLimit(hours)) return false;
      limit = hours;
      save();
      render();
      return true;
    },
  });
  const applyPresetLeadEffort = () => {
    if (!selection || !presetLeadEffort || !presetId || userPickedEffort) return;
    const { agent, model } = selection.value;
    const defaultEffort = validPresetLeadEffort(presetId, agent, model, capabilities);
    if (!defaultEffort || selection.value.effort === defaultEffort) return;
    selection.choose({ effort: defaultEffort }, { remember: false });
  };
  swarmSelect?.addEventListener('change', () => {
    pickedSwarm = swarmSelect.value || 'automatic';
    if (pickedSwarm === 'automatic') {
      pick({ orchestration: false });
      return;
    }
    userPickedEffort = true;
    pick({ preset: pickedSwarm });
  });
  picker.addEventListener('change', () => {
    userPickedEffort = true;
    const { agent, model, preset } = picker.choice;
    // Choosing a Swarm profile sets the coordinator; picking a model keeps Automatic.
    if (preset) { pickedSwarm = preset; return pick({ preset }); }
    pickedSwarm = 'automatic';
    if (agent && model) {
      if (agent !== selection.value.agent || selection.snapshot().led) selection.choose({ agent }, { remember: false });
      pick({ model });
    } else if (model) {
      pick({ model });
    } else if (agent) {
      pick({ agent });
    }
  });
  effort.addEventListener('change', () => {
    userPickedEffort = true;
    pick({ effort: effort.value });
  });
  flags.addEventListener('change', event => {
    const name = event.target.dataset?.flag;
    if (name === 'fast') pick({ fast: event.target.speed });
    else if (name === 'permission') { skipPermissions = event.target.checked; save(); }
    else if (name === 'account') pick({ account: event.target.value });
  });
  // A package switched on or off brings or takes its toggle, and presets
  // that load or change set what a preset's lead builds on.
  const onPlugins = () => {
    if (selection) selection.refresh(capabilities);
    render();
  };
  window.addEventListener('orc-plugins-changed', onPlugins);
  const stopPresets = subscribeLaunchPresets(() => {
    if (!selection) return;
    selection.lead();
    applyPresetLeadEffort();
    render();
  });

  if (slider) ensureLaunchControls().catch(() => {});   // The slider loads with the composer's controls.
  if (cachedConfigData()) open(cachedConfigData());
  else fetchConfigData().then(open).catch(() => {});

  return {
    evalSelection() {
      const copy = createLaunchSelection({ storage: null, capabilities, presetAgent: selection.value.agent, ownPreset: true });
      copy.restore(selection.settings);
      copy.choose({ evals: true });
      return copy;
    },
    get ready() { return Boolean(selection); },
    get blocker() { return selection?.blocker || (selection && !selection.value.agent ? 'Connect an agent in Settings to start this build.' : ''); },
    choices: () => (selection
      ? planBuildChoices({ ...selection.snapshot(), ...selection.value, preset: effectiveSwarm() }, permissionFor(selection.value.agent), limitHours())
      : {}),
    destroy() {
      alive = false;
      window.removeEventListener('orc-plugins-changed', onPlugins);
      stopPresets();
    },
  };
}
