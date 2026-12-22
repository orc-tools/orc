import { syncModelCatalog } from './model-catalog.js';
import { modelGlyph } from './agent-marks.js';
import { announce } from './core.js';
import { ensureLaunchControls } from './secondary-screens.js';
import { deleteEvalsLineup, evalsLineupCount, evalsLineupSkipNotice, evalsLineupSummary, planEvalsLineup, readEvalsLineups, rememberLastEvalsLineup, renameEvalsLineup, saveEvalsLineup } from './evals-lineups.js';
import { cliCompatLaunchNotice, cliCompatStatus } from './cli-compat.js';
import { withLaunchHost, discoveredModels, claudeSignedIn, cloudHarness, codexSignedIn, enabledHarnesses, harnessEffortLevels, harnessFixedEffort, harnessFor, harnessRunsIn, knownHarness } from './harnesses.js';
import { currentLaunchPreset, launchPreset, launchPresetDetails, launchPresets, pickLaunchPreset, subscribeLaunchPresets } from './launch-presets.js';
import { ncAgentOptions, browserLaunchStorage, effortLabel, fastLabel, isFastChoice, launchEffortLevels, launchFastChoice, launchPermissionMode, launchTakesEffort, launchTakesFast, launchTakesPermissions, ncAgents, NC_DEFAULT_EFFORT, NC_EFFORT_OPTIONS, ncSavedAgent, ncSavedAgentAccount, ncSupportsUltra, normalizeAgentAccounts, permissionDefaultSkips, rememberAgentAccount, rememberLaunchAgent, parseTimeLimit, PERSISTENT_TIME_LIMITS, rememberTimeLimit, savedTimeLimit, timeLimitApplies, timeLimitName } from './launch-options.js';
import { DESIGN_DEFAULT_VARIATION, DESIGN_MAX_VARIANTS, DESIGN_MIN_VARIANTS, validDesignVariation } from './design-state.js';

const CODEX_DEFAULT = 'gpt-6.3-astra';
const LOCAL_MODELS = {
  claude: [
    ['claude-opus-5-5', 'Opus 5.5', 'Complex reasoning', 'opus'],
    ['claude-sonnet-5-5', 'Sonnet 5.5', 'Everyday coding', 'sonnet'],
    ['claude-fable-5-2', 'Fable 5.2', 'Long-running work', 'fable'],
    ['claude-haiku-5-5', 'Haiku 5.5', 'Quick tasks'],
  ],
  codex: [
    ['gpt-6.2-sol', 'Sol 6.2', 'Everyday coding', 'sun'],
    [CODEX_DEFAULT, 'Astra 6.3', 'Complex reasoning', 'star'],
    ['gpt-6.2-astra', 'Astra 6.2', 'Previous complex reasoning', 'star'],
    // Codex still lists the versions 6.2 replaced, and some harnesses offer only
    // these, so saved pins and modes on them keep their name and icon.
    ['gpt-6.1-sol', 'Sol 6.1', 'Previous everyday coding', 'sun'],
    ['gpt-6-astra', 'Astra 6', 'Previous complex reasoning', 'star'],
    ['gpt-6-luna', 'Luna 6', 'Quick tasks', 'moon'],
    ['gpt-6.1-terra', 'Terra 6.1', 'Coding', 'book'],
  ],
};

const LOCAL_MODEL_BY_ID = new Map(Object.values(LOCAL_MODELS).flat().map(entry => [entry[0], entry]));
// Gemini modes keep mode.agent === 'gemini' on Claude models, so
// LOCAL_MODELS[mode.agent] misses their shared caption and icon.
const harnessRows = harness => harness.modes.map(mode => {
  const local = LOCAL_MODELS[mode.agent]?.find(([id]) => id === mode.model);
  if (local) return [mode.id, ...local.slice(1)];
  const shared = LOCAL_MODEL_BY_ID.get(mode.model);
  return shared ? [mode.id, mode.label, ...shared.slice(2)] : [mode.id, mode.label];
});
export const launchModels = () => {
  const models = {
    ...claudeSignedIn() && { claude: LOCAL_MODELS.claude },
    ...codexSignedIn() && { codex: LOCAL_MODELS.codex },
    ...Object.fromEntries(enabledHarnesses().map(harness => [harness.id, harnessRows(harness)])),
  };
  for (const [agent, rows] of Object.entries(discoveredModels())) {
    if (!models[agent] || !Array.isArray(rows) || !rows.length) continue;
    const aliases = new Set((knownHarness(agent)?.modes || []).flatMap(mode => mode.aliases || []));
    models[agent] = rows.filter(row => !aliases.has(row.id)).map(row => {
      const known = models[agent].find(([id]) => id === row.id);
      return [row.id, known?.[1] || row.label || row.id, row.description || known?.[2], known?.[3] || modelGlyph(row.id) || undefined];
    });
  }
  return models;
};

// Known model catalog entry for any agent (offered now or signed out), so
// cloud-harness execution, saved lineups and old-run labels still name it.
export function knownLaunchModel(agent, model) {
  const offered = launchModels()[agent]?.find(([id]) => id === model);
  if (offered) return offered;
  const local = LOCAL_MODELS[agent]?.find(([id]) => id === model);
  if (local) return local;
  const harness = knownHarness(agent);
  return harness ? harnessRows(harness).find(([id]) => id === model) : undefined;
}

// Tickets and running sessions retain their wire format; only the
// shared selection boundary translates harness modes into independent controls.
const CLAUDE_FAMILIES = ['opus', 'sonnet', 'fable', 'haiku'];
// Claude Code runs a family name on the family's newest model, so an alias
// reads as the newest one listed.
function claudeModelId(name) {
  if (!CLAUDE_FAMILIES.includes(name)) return name;
  const release = id => id.match(/\d+/g).slice(0, 2).map(Number);
  return (launchModels().claude || LOCAL_MODELS.claude).map(([id]) => id)
    .filter(id => new RegExp(`^claude-${name}-\\d{1,2}(?:-\\d{1,2})?$`).test(id))
    .sort((a, b) => { const [x, y] = [release(a), release(b)]; return y[0] - x[0] || (y[1] || 0) - (x[1] || 0); })[0] || name;
}
// The model the picker lists for what a run recorded, such as its launch
// model or an alias a session reported, or null when it lists none.
export function launchModelFor(agent, rawModel) {
  if (typeof rawModel !== 'string' || !rawModel.trim() || rawModel === 'unknown') return null;
  const trimmed = rawModel.trim();
  const candidate = agent === 'claude' ? claudeModelId(trimmed).replace(/-\d{8}$/, '') : trimmed;
  const models = launchModels()[agent] || [];
  if (models.some(([id]) => id === candidate)) return candidate;
  if (models.some(([id]) => id === trimmed)) return trimmed;
  return null;
}

export function launchModelSelection({ agent, model }) {
  const harness = knownHarness(agent);
  if (!harness?.cloud) return { agent, model, cloud: false };
  const mode = harness.modes.find(entry => entry.id === (model || harness.modes[0].id));
  return mode ? { agent: mode.agent, model: mode.model, cloud: true } : { agent, model, cloud: true };
}

export function launchExecution({ agent, model, cloud = false }) {
  const harness = cloud && !harnessFor(agent) && cloudHarness();
  if (!harness) return { agent, model };
  const mode = harness.modes.find(entry => entry.agent === agent && entry.model === model);
  return mode ? { agent: harness.id, model: mode.id } : { agent, model };
}


const modelDefaults = {
  'gpt-6.2-sol': 'low', [CODEX_DEFAULT]: 'max', 'gpt-6.2-astra': 'max', 'gpt-6.1-sol': 'low', 'gpt-6-astra': 'max', 'gpt-6-luna': 'low', 'gpt-6.1-terra': 'low',
  'claude-opus-5-6': 'medium', 'claude-opus-5-5': 'medium', 'claude-haiku-5-5': 'low',
};

export const DRAFT_OPTIONS_KEY = 'orcComposerDraftOptions';
// Whether the composer launches on a preset: 'on' or 'off'. Which preset is
// Orchestrate's own to remember (orchestrate.js). An older version also saved
// 'own-model' (Orchestrate on with a hand-picked model), which reads as off now
// that a hand-picked model always launches without Orchestrate.
const ORCHESTRATE_KEY = 'orcComposerOrchestrate';
// The composer's overrides of the selected preset's lead defaults.
const LEAD_EFFORT_KEY = 'orcComposerLeadEffort';
const LEAD_FAST_KEY = 'orcComposerLeadFast';
const encodeFast = speed => speed === 'ultrafast' ? speed : speed ? 'on' : 'off';
const decodeFast = saved => saved === 'ultrafast' ? saved : saved === 'on';

function resolveHarnessModel(agent, model) {
  const harness = knownHarness(agent);
  if (!harness || typeof model !== 'string' || (harness.modes || []).some(mode => mode.id === model)) return null;
  for (const mode of harness.modes || []) {
    const aliases = mode.aliases || [];
    if (aliases.includes(model)) return { model: mode.id };
    if (!(harness.effortModes || []).includes(mode.id)) continue;
    for (const effort of harnessEffortLevels(agent, mode.id) || []) {
      if ([mode.id, ...aliases].some(base => model === `${base}-${effort}`)) return { model: mode.id, effort };
    }
  }
  return null;
}

const normProjectPath = value => {
  const text = String(value || '');
  return text === '~' || text.startsWith('~/') ? text : text.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
};
const projectBaseName = value => String(value || '').replace(/\/+$/, '').split('/').pop() || String(value || '');

// Hides a cloud harness outside its picked projects, and marks it unavailable
// when its GitHub app cannot reach the repo. Toggle-less surfaces omit the
// "Turn off ..." suffix from the reason.
export function projectCloudAvailability(config, projects, projectRef, { toggle = true } = {}) {
  const cloud = cloudHarness();
  if (!cloud) return { hidden: [], unavailable: {} };
  const list = Array.isArray(projects) ? projects : [];
  const ref = String(projectRef || '');
  const isPath = ref.includes('/') || ref.startsWith('~');
  const project = list.find(entry => isPath
    ? entry?.path === ref || normProjectPath(entry?.key || entry?.path) === normProjectPath(ref)
    : projectBaseName(entry?.path || entry?.key) === ref);
  const repoKeys = Object.keys(config?.repos || {});
  const path = project?.path || project?.key || (isPath ? ref : repoKeys.find(key => projectBaseName(key) === ref) || '');
  const offered = harnessRunsIn(cloud, config, project || ref, list);
  const owners = offered && cloud.cloud?.githubOwnersConfig && config?.[cloud.cloud.githubOwnersConfig];
  let reason = '';
  if (Array.isArray(owners) && project) {
    const name = projectBaseName(path || ref);
    const owner = project.githubOwner;
    if (!owner) {
      reason = toggle
        ? `${name} has no GitHub remote, so ${cloud.label} can’t reach it. Turn off ${cloud.cloud.label}.`
        : `${name} has no GitHub remote, so ${cloud.label} can’t reach it.`;
    } else if (!owners.some(allowed => String(allowed).toLowerCase() === String(owner).toLowerCase())) {
      reason = toggle
        ? `The ${cloud.label} GitHub app isn’t installed on ${owner}. Turn off ${cloud.cloud.label} for ${name}.`
        : `The ${cloud.label} GitHub app isn’t installed on ${owner}.`;
    }
  }
  return { hidden: offered ? [] : [cloud.id], unavailable: reason ? { [cloud.id]: reason } : {} };
}

const LAUNCH_AGENT_NAMES = { claude: 'Claude', codex: 'Codex' };

export function launchSettingsLabel(launch) {
  if (!launch || !ncAgents().includes(launch.agent)) return '';
  const harness = harnessFor(launch.agent);
  const model = launch.model
    ? launchModels()[launch.agent].find(([id]) => id === launch.model)?.[1] || launch.model
    : harness?.label || LAUNCH_AGENT_NAMES[launch.agent];
  return [model, launch.model && harness?.label, launchTakesEffort(launch) && effortLabel(launch.effort), fastLabel(launchFastChoice(launch)),
    launch.orchestration && 'Orchestrate'].filter(Boolean).join(' · ');
}

export const EVALS_MAX_CANDIDATES = 6;

// Each candidate reads like the composer's own controls; a repeat of an
// earlier candidate is a repeat trial, numbered from its second occurrence.
export function evalsCandidateLabels(candidates) {
  const seen = new Map();
  return candidates.map(candidate => {
    const base = [launchSettingsLabel(candidate), candidate.prompt?.trim() && 'Own prompt'].filter(Boolean).join(' · ');
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return count > 1 ? `${base} #${count}` : base;
  });
}

// Why Start must wait, or '' when an evals launch can go.
export function evalsStartBlocker(state) {
  if (!state.evals) return '';
  const missing = 2 - state.evalsCandidates.length;
  if (missing <= 0) return '';
  return missing === 1 ? 'Evals needs one more candidate to compare' : 'Evals needs at least two candidates to compare';
}

// Also used by the standalone ticket slider. A capability change clamps Ultra
// without changing a saved preference or imposing composer model defaults.
export function effortControlState(value = NC_DEFAULT_EFFORT, ultraAvailable = false, allowedLevels = null) {
  const options = NC_EFFORT_OPTIONS.filter(([key]) =>
    (key !== 'persistent' || allowedLevels) && (key !== 'ultra' || ultraAvailable) && (!allowedLevels || allowedLevels.includes(key)));
  // Ultra, where this model or cloud harness offers no such level, becomes Max.
  const requested = value === 'ultra' && !options.some(([key]) => key === 'ultra') && options.some(([key]) => key === 'max') ? 'max' : value;
  const fallback = options.some(([key]) => key === NC_DEFAULT_EFFORT) ? NC_DEFAULT_EFFORT : options[0]?.[0] || NC_DEFAULT_EFFORT;
  return { options, value: options.some(([key]) => key === requested) ? requested : fallback };
}

// Storage has only getItem/setItem: browser storage in production, a Map adapter
// in tests. Reads and writes may fail independently without preventing a launch.
// Why a launch on a preset must wait, or '' when it can go. `who` names an
// Evals candidate.
function presetBlocker(preset, route, usable, who = '') {
  const instead = 'or pick a model to launch without Orchestrate.';
  if (!preset) return `${who}Orchestrate’s presets have not loaded. Wait for them, ${instead}`;
  if (!route) return `${who}The ${preset.name} preset has no lead. Give it one in Orchestrate’s settings, ${instead}`;
  if (!usable) return `${who}The ${preset.name} preset’s lead cannot run here. Pick another in Orchestrate’s settings, ${instead}`;
  return '';
}

// A selection that starts on `choice` and is never remembered as the composer's
// usual model, for a picker that saves its own setting or none.
export async function createStandaloneSelection(choice) {
  // A newer model is known only once the catalog is in; restoring it before
  // then would quietly fall back to the first model on the list.
  if (!launchModelFor(choice.agent, choice.model)) await syncModelCatalog();
  const kept = new Map();
  const selection = createLaunchSelection({ storage: { getItem: key => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)) } });
  selection.restore(choice);
  return selection;
}

// `ownPreset` gives the selection a preset of its own: picking one there
// leaves the composer's alone. The plan page's Builds with row asks for it.
export function createLaunchSelection({ storage = browserLaunchStorage, capabilities = {}, presetAgent, accounts = [], externalRuns = false, ownPreset = false, presets = null } = {}) {
  const availablePresets = () => presets ?? launchPresets();
  const resolvePreset = id => launchPreset(id, availablePresets());
  // The preset picked in this selection, when it keeps its own.
  let pickedHere = null;
  let restoredPreset = null;
  let followsDefault = false;
  let agent, model, fast = false, orchestration = false;
  // Keep the chosen rows apart from the subset this project can show.
  // A launch clears task text from both panels, even the one out of view.
  let savedCandidates = [], savedVariants = [];
  let evals = false, candidates = [], candidateKeys = 0;
  // Design mode keeps 2..6 variant rows plus a round-level variation default.
  // Each row inherits the default unless it sets its own variation stop.
  let design = false, designVariation = DESIGN_DEFAULT_VARIATION, designVariants = [], designKeys = 0;
  // Orchestrate and the effort set over its lead are remembered: they stay as
  // the user left them across launches and reloads.
  // Releasing a ticket's settings returns Orchestrate to the user's own choice.
  let ownOrchestration = false;
  // Orchestrate is on while the model picker's choice is a preset, and that
  // preset's lead route sets the model and default effort. `led` holds what
  // the lead replaced, so leaving Orchestrate hands the old setup back. The
  // slider can set another effort for the lead until the route changes.
  // Picking any model by hand turns Orchestrate off.
  let leadOverrides = {}, ownLeadOverrides = {}, led = null;
  const overrideLead = (key, value, remember) => {
    leadOverrides = { ...leadOverrides, [key]: value };
    if (remember) ownLeadOverrides = { ...ownLeadOverrides, [key]: value };
  };
  // False until the saved draft is read, so the opening calls cannot erase it.
  let draftRestored = false;
  let effort = NC_DEFAULT_EFFORT;
  // Plan or Design mode on a preset with a separate planner/design route shows
  // that route's effort, speed and account controls without disturbing the lead.
  let planMode = '';
  const frontOverrides = new Map();
  let accountsByAgent = normalizeAgentAccounts(accounts);
  let selectedAccounts = {};
  const accountsFor = (target = agent) => accountsByAgent[target] || [];
  const accountFor = (target = agent) => {
    const list = accountsFor(target);
    if (!list.length) return null;
    if (!list.includes(selectedAccounts[target])) {
      selectedAccounts[target] = ncSavedAgentAccount(target, list, storage);
    }
    return selectedAccounts[target];
  };
  let unavailable = {};
  // Agents this project does not offer, and the harness selection one of them
  // displaced, which returns with the agent unless something else was picked.
  let hidden = new Set();
  let displaced = null;
  const read = key => { try { return storage?.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { storage?.setItem(key, value); } catch {} };
  const savedFast = () => decodeFast(read(`orcNewConvFast:${agent}`));
  const rememberFast = () => write(`orcNewConvFast:${agent}`, encodeFast(fast));
  const selectedFast = () => launchFastChoice({ agent, model, fast });
  const levelsFor = (agent, model) => launchEffortLevels(capabilities, agent, model);
  const ultraAvailable = () => {
    const selected = launchModelSelection({ agent, model });
    return ncSupportsUltra(capabilities, selected.agent, selected.model);
  };
  const current = () => ({ agent, model, ...launchTakesEffort({ agent, model }) && { effort } });
  // A model that has no picked effort yet starts at the effort the composer
  // would restore for it.
  const effortFor = (pickAgent, pickModel) => {
    if (pickAgent === agent && pickModel === model) return effort;
    const available = effortControlState(NC_DEFAULT_EFFORT, ncSupportsUltra(capabilities, pickAgent, pickModel), levelsFor(pickAgent, pickModel));
    const saved = read(`orcNewConvEffort:${pickAgent}:${pickModel}`);
    return available.options.some(([key]) => key === saved) ? saved : modelDefaults[pickModel] || available.value;
  };
  const presetOrchestrates = preset => preset?.orchestrates !== false;
  const normalizeCandidate = pick => {
    // An agent that cannot run here stays editable: its row is marked, and the
    // launch waits on it (blocker()), so its prompt and toggles are not lost.
    if (!pick || !ncAgents(externalRuns).includes(pick.agent) || hidden.has(pick.agent)) return null;
    let pickModel = pick.model;
    let pickEffort = pick.effort;
    const legacy = resolveHarnessModel(pick.agent, pickModel);
    if (legacy) {
      pickModel = legacy.model;
      pickEffort = legacy.effort ?? pickEffort;
    }
    if (!launchModels()[pick.agent].some(([id]) => id === pickModel)) return null;
    // A row runs under the preset its picker chose (and orchestrates when that
    // preset routes task roles). One saved when rows had an Orchestrate switch
    // names no preset, so its model runs without Orchestrate.
    const hasPreset = typeof pick.preset === 'string' && harnessFor(pick.agent)?.orchestration !== false;
    const orchestrates = hasPreset && presetOrchestrates(resolvePreset(pick.preset));
    const toggles = {
      fast: launchFastChoice({ agent: pick.agent, model: pickModel, fast: pick.fast }),
      orchestration: orchestrates,
      ...hasPreset && { preset: pick.preset },
      ...typeof pick.prompt === 'string' && { prompt: pick.prompt },
    };
    if (!launchTakesEffort({ agent: pick.agent, model: pickModel })) return { agent: pick.agent, model: pickModel, ...toggles };
    const efforts = effortControlState(NC_DEFAULT_EFFORT, ncSupportsUltra(capabilities, pick.agent, pickModel), levelsFor(pick.agent, pickModel)).options;
    const chosen = efforts.some(([key]) => key === pickEffort) ? pickEffort : effortFor(pick.agent, pickModel);
    return { agent: pick.agent, model: pickModel, effort: chosen, ...toggles };
  };
  const newCandidate = pick => {
    const candidate = normalizeCandidate(pick);
    return candidate && { key: ++candidateKeys, ...candidate };
  };
  const clampCandidateEffort = candidate => !launchTakesEffort(candidate) ? candidate : {
    ...candidate,
    effort: effortControlState(candidate.effort, ncSupportsUltra(capabilities, candidate.agent, candidate.model), levelsFor(candidate.agent, candidate.model)).value,
  };
  const normalizeDesignVariant = pick => {
    const base = normalizeCandidate({ agent: pick?.agent, model: pick?.model, effort: pick?.effort, fast: pick?.fast });
    if (!base) return null;
    const clean = {
      agent: base.agent,
      model: base.model,
      ...base.effort && { effort: base.effort },
      fast: base.fast,
    };
    const variation = pick?.variation && validDesignVariation(pick.variation) === pick.variation ? pick.variation : null;
    return {
      ...clean,
      ...variation && { variation },
      ...typeof pick?.note === 'string' && { note: pick.note },
    };
  };
  const newDesignVariant = pick => {
    const variant = normalizeDesignVariant(pick);
    return variant && { key: ++designKeys, ...variant };
  };
  const composerDesignVariant = () => {
    const preset = presetActive() && composerPreset();
    const route = preset?.design || preset?.planner;
    return route && normalizeDesignVariant({ ...route, effort: route.effort || effort })
      || { ...current(), fast: selectedFast() };
  };
  const ensureDesignVariants = () => {
    while (designVariants.length < DESIGN_MIN_VARIANTS) {
      const next = newDesignVariant(composerDesignVariant());
      if (!next) break;
      designVariants = [...designVariants, next];
    }
  };
  const designMixedModels = () => {
    if (!design || evals) return false;
    const first = composerDesignVariant();
    return designVariants.some(variant => !sameModel(variant, first));
  };
  const designVariantRows = () => designVariants.map(variant => {
    const takesEffort = launchTakesEffort(variant);
    const fixed = takesEffort ? null : harnessFixedEffort(variant.agent, variant.model);
    const modelName = knownLaunchModel(variant.agent, variant.model)?.[1] || variant.model || harnessFor(variant.agent)?.label || variant.agent;
    return {
      ...variant,
      label: modelName,
      takesEffort,
      fixedEffort: fixed?.effort || null,
      takesFast: launchTakesFast(variant),
      effortLevels: fixed ? fixed.effortLevels : levelsFor(variant.agent, variant.model),
      ultraAvailable: ncSupportsUltra(capabilities, variant.agent, variant.model),
    };
  });
  // While every Design row still matches the composer's previous model, keep
  // single-model Design runs in sync when the composer switches model/effort/fast.
  const syncSingleModelDesign = prev => {
    if (!prev || !designVariants.length) return;
    if (!designVariants.every(variant => variant.agent === prev.agent && variant.model === prev.model)) return;
    const base = composerDesignVariant();
    if (sameModel(base, prev) && base.effort === prev.effort && base.fast === prev.fast) return;
    designVariants = designVariants.map(variant => {
      const updated = normalizeDesignVariant({ ...base, variation: variant.variation, note: variant.note });
      return updated ? { key: variant.key, ...updated } : variant;
    });
  };
  // A lineup row's model as the picker names it, or as it read when kept.
  const lineupRowName = row => knownLaunchModel(row.agent, row.model)?.[1]
    || row.name || row.model || harnessFor(row.agent)?.label || row.agent;
  // A lineup row as a candidate, or null when this project does not offer it:
  // a hidden or unavailable agent, or a model no longer in the catalog. Its
  // effort and speed are clamped to what the model takes now.
  const lineupCandidate = row => {
    if (unavailable[row.agent]) return null;
    // normalizeCandidate reads only the fields a row has, so the kept name stays behind.
    const candidate = normalizeCandidate(row);
    return candidate && clampCandidateEffort(candidate);
  };
  // What the last lineup load said, for the box to show.
  let lineupLoad = null;
  const composerCandidate = () => ({ ...current(), fast: selectedFast(), orchestration: orchestrates(),
    ...presetActive() && composerPreset() && { preset: composerPreset().id } });
  // A row draws its controls from the same fields the composer's state has.
  const candidateRows = () => {
    const resolved = candidates.map(candidate => {
      const resolvedPreset = candidate.preset ? resolvePreset(candidate.preset) : null;
      const rowOrchestrates = Boolean(candidate.preset && harnessFor(candidate.agent)?.orchestration !== false
        && presetOrchestrates(resolvedPreset));
      return { ...candidate, orchestration: rowOrchestrates, preset: candidate.preset ? resolvedPreset?.id || null : null };
    });
    return evalsCandidateLabels(resolved).map((label, index) => {
      const candidate = resolved[index];
      const takesEffort = launchTakesEffort(candidate);
      const fixed = takesEffort ? null : harnessFixedEffort(candidate.agent, candidate.model);
      return {
        ...candidate, label,
        takesEffort,
        fixedEffort: fixed?.effort || null,
        takesFast: launchTakesFast(candidate),
        takesOrchestration: harnessFor(candidate.agent)?.orchestration !== false,
        effortLevels: fixed ? fixed.effortLevels : levelsFor(candidate.agent, candidate.model),
        ultraAvailable: ncSupportsUltra(capabilities, candidate.agent, candidate.model),
      };
    });
  };
  // The lead route `preset` launches on, as a check for the blocker.
  const presetCheck = (preset, who) => presetBlocker(preset, preset?.lead, Boolean(preset?.lead && leadSetup(preset.lead)), who);
  const blocker = () => {
    if (unavailable[agent]) return unavailable[agent];
    if (!evals) {
      if (design) {
        const variant = designVariants.find(entry => unavailable[entry.agent]);
        if (variant) return `A design variant cannot run here. ${unavailable[variant.agent]}`;
      }
      if (!orchestration || !takesOrchestration()) return '';
      if (composerPreset()?.sleeping) return '';
      if (restoredPreset && availablePresets().length) return '';
      return presetCheck(composerPreset());
    }
    const candidate = candidates.find(candidate => unavailable[candidate.agent]);
    if (candidate) return `An eval candidate cannot run here. ${unavailable[candidate.agent]}`;
    return candidates.map((candidate, index) => candidate.preset
      ? presetCheck(resolvePreset(candidate.preset), `Candidate ${index + 1}: `) : '').find(Boolean) || '';
  };
  const takesOrchestration = () => !harnessFor(agent)?.externalRun && harnessFor(agent)?.orchestration !== false;
  const setup = () => ({ agent, model, effort, fast });
  const sameModel = (one, other) => one.agent === other.agent && one.model === other.model;
  const isLed = () => Boolean(led && sameModel(setup(), led.to));
  // The preset the composer launches on while a preset is active.
  const composerPreset = () => restoredPreset
    ? availablePresets().find(preset => preset.id === restoredPreset) || null
    : resolvePreset(pickedHere ?? (presets ? null : currentLaunchPreset()));
  const presetActive = () => orchestration && takesOrchestration()
    && !composerPreset()?.sleeping
    && (!restoredPreset || Boolean(composerPreset()));
  const orchestrates = () => presetActive() && presetOrchestrates(composerPreset());
  const frontRoute = () => {
    if (evals || !presetActive() || !planMode) return null;
    const preset = composerPreset();
    const route = planMode === 'design' ? (preset?.design || preset?.planner || null)
      : planMode === 'plan' ? (preset?.planner || null)
      : null;
    if (!route) return null;
    const leadRoute = preset?.lead || null;
    const sameTarget = route.agent === agent && route.model === model;
    const sameEffort = (route.effort || null) === (leadRoute?.effort || null);
    const sameFast = Boolean(route.fast) === Boolean(leadRoute?.fast);
    if (sameTarget && sameEffort && sameFast) return null;
    const key = `${preset.id}:${planMode}:${route.agent}:${route.model}:${route.effort || ''}:${route.fast || ''}`;
    return { ...route, key };
  };
  const frontControlState = () => {
    const route = frontRoute();
    if (!route) return null;
    const override = frontOverrides.get(route.key) || {};
    const selected = launchModelSelection({ agent: route.agent, model: route.model });
    const takesEffort = launchTakesEffort({ agent: route.agent, model: route.model });
    const fixed = takesEffort ? null : harnessFixedEffort(route.agent, route.model);
    const effortLevels = fixed ? fixed.effortLevels : levelsFor(route.agent, route.model);
    const ultra = ncSupportsUltra(capabilities, selected.agent, selected.model);
    const available = effortControlState(NC_DEFAULT_EFFORT, ultra, effortLevels);
    const defaultEffort = route.effort && available.options.some(([key]) => key === route.effort)
      ? route.effort
      : available.options.some(([key]) => key === effort)
        ? effort
        : modelDefaults[route.model] || available.value;
    const shownEffort = effortControlState(override.effort ?? defaultEffort, ultra, effortLevels).value;
    const routeAccount = accountFor(route.agent);
    const claudeAcc = route.agent === 'claude' ? routeAccount : accountFor('claude');
    const takesFast = launchTakesFast(route);
    const shownFast = launchFastChoice({ agent: route.agent, model: route.model, fast: override.fast ?? Boolean(route.fast) });
    return {
      ...selected,
      frontRoute: true,
      frontKey: route.key,
      defaultEffort,
      effort: shownEffort,
      ultraAvailable: ultra,
      effortLevels,
      takesEffort,
      fixedEffort: fixed?.effort || null,
      takesFast,
      fast: shownFast,
      effortNotice: takesEffort ? '' : harnessFor(route.agent)?.effortNotice || '',
      account: routeAccount,
      accounts: [...accountsFor(route.agent)],
      claudeAccount: claudeAcc,
      claudeAccounts: [...accountsFor('claude')],
    };
  };
  // The lead route as a setup this composer can launch, or null. A harness
  // this project does not offer runs as the same model on this machine.
  const leadSetup = route => {
    if (!route || typeof route !== 'object') return null;
    const place = hidden.has(route.agent) ? launchModelSelection(route) : route;
    const pick = normalizeCandidate({ agent: place.agent, model: place.model, effort: route.effort });
    if (!pick || unavailable[pick.agent] || harnessFor(pick.agent)?.orchestration === false) return null;
    return { ...pick, effort: route.effort ? pick.effort : undefined, routeEffort: route.effort || null,
      routeFast: launchFastChoice({ ...pick, fast: route.fast }) };
  };
  const sameLead = (one, other) => sameModel(one, other) && one.routeEffort === other.routeEffort
    && one.routeFast === other.routeFast;
  // A model picked by hand launches without Orchestrate. The Evals judge is
  // the exception: it is picked while the presets are out of reach, and
  // leaving Evals hands the composer back to the lead.
  const takeOver = remember => {
    // The pick applies to what the composer had before the lead, so the lead
    // route's speed and effort do not carry over to a model of your own.
    if (!evals && isLed()) ({ agent, model, effort, fast } = led.from);
    leadOverrides = {};
    led = null;
    restoredPreset = null;
    if (remember) ownLeadOverrides = {};
    if (evals) return;
    orchestration = false;
    if (remember) ownOrchestration = false;
  };
  const syncLead = () => {
    if (restoredPreset) return;
    const active = composerPreset();
    const route = active && !active.sleeping ? active.lead || null : null;
    const want = orchestration ? leadSetup(route) : null;
    if (led && !(want && sameLead(want, led.want))) {
      if (sameModel(setup(), led.to)) ({ agent, model, effort, fast } = led.from);
      led = null;
      if (orchestration) leadOverrides = ownLeadOverrides = {};
    }
    if (!want || led) {
      if (led && !leadOverrides.effort) effort = led.effort;
      return;
    }
    const from = setup();
    if (want.agent !== agent) {
      agent = want.agent;
      fast = savedFast();
    }
    model = want.model;
    const defaultFast = want.routeFast || fast;
    fast = leadOverrides.fast ?? defaultFast;
    if (want.effort) effort = want.effort;
    else restoreEffort();
    const defaultEffort = effort;
    if (leadOverrides.effort) {
      effort = effortControlState(leadOverrides.effort, ultraAvailable(), levelsFor(agent, model)).value;
    }
    led = { from, want, to: { agent, model }, effort: defaultEffort, fast: defaultFast, route };
  };
  const snapshot = () => {
    const takesEffort = launchTakesEffort({ agent, model });
    const fixed = takesEffort ? null : harnessFixedEffort(agent, model);
    return {
      ...launchModelSelection({ agent, model }), effort, ultraAvailable: ultraAvailable(),
      effortLevels: fixed ? fixed.effortLevels : levelsFor(agent, model),
      takesEffort,
      fixedEffort: fixed?.effort || null,
      takesFast: launchTakesFast({ agent }),
      effortNotice: takesEffort ? '' : harnessFor(agent)?.effortNotice || '',
      blocker: blocker(),
      fast: !evals && selectedFast(),
      orchestration: orchestrates(), evals,
      design: Boolean(design && !evals),
      designVariation,
      designVariants: designVariantRows(),
      designMixedModels: designMixedModels(),
      // The preset the model picker shows as chosen, while Orchestrate is on.
      preset: selection.selectedPreset,
      led: isLed(),
      evalsCandidates: candidateRows(),
      account: accountFor(agent),
      accounts: [...accountsFor(agent)],
      claudeAccount: agent === 'claude' ? accountFor('claude') : accountFor('claude'),
      claudeAccounts: [...accountsFor('claude')],
      unavailable: { ...unavailable },
      hidden: [...hidden],
    };
  };
  // A hidden harness cannot be turned off by hand, so its mode runs as the
  // same model on this machine. Nothing is saved: the preference still holds
  // wherever the harness is offered.
  function settle() {
    if (!ncAgents(externalRuns).includes(agent)) {
      led = null;
      restoredPreset = null;
      displaced = null;
      const saved = ncSavedAgent(storage, externalRuns);
      const fallback = saved && !hidden.has(saved) ? saved : (ncAgents(externalRuns).find(id => !hidden.has(id)) || null);
      restoreAgent(fallback, true);
      return;
    }
    if (!hidden.has(agent)) return;
    const from = { agent, model };
    const local = launchModelSelection(from);
    if (local.agent === agent) return;
    const tookEffort = launchTakesEffort(from);
    ({ agent, model } = local);
    if (!tookEffort) restoreEffort();
    displaced = { from, to: { agent, model } };
    if (!ncAgents(externalRuns).includes(agent)) restoreAgent(ncAgents(externalRuns).find(id => !hidden.has(id)) || null, true);
  }
  function restoreEffort(defaultEffort = null) {
    if (!agent) { effort = NC_DEFAULT_EFFORT; return; }
    const available = effortControlState(effort, ultraAvailable(), levelsFor(agent, model));
    const saved = read(`orcNewConvEffort:${agent}:${model}`);
    effort = available.options.some(([key]) => key === saved) ? saved
      : (defaultEffort && available.options.some(([key]) => key === defaultEffort) ? defaultEffort
        : modelDefaults[model] || available.value);
  }
  function preferredModel(saved) {
    const models = launchModels()[agent] || [];
    const offered = id => models.some(([value]) => value === id);
    const hasSaved = offered(saved);
    followsDefault = !hasSaved;
    if (hasSaved) return saved;
    // The server knows the newer default the user may have accepted.
    const own = capabilities?.[agent]?.defaultModel || (agent === 'codex' ? CODEX_DEFAULT : null);
    return offered(own) ? own : models[0]?.[0];
  }
  // Until someone picks, the model is Orc's default, which the catalog and the
  // config each settle when they arrive.
  function followDefault() {
    if (!followsDefault || !agent || led || displaced) return false;
    const next = preferredModel(read(`orcNewConvModel:${agent}`));
    if (!next || next === model) return false;
    model = next;
    restoreEffort();
    return true;
  }
  function restoreAgent(nextAgent, force = false) {
    if (!nextAgent) {
      agent = null;
      model = null;
      fast = false;
      effort = NC_DEFAULT_EFFORT;
      return;
    }
    if (nextAgent !== agent) {
      agent = nextAgent;
      let saved = read(`orcNewConvModel:${agent}`);
      if (agent === 'claude') saved = claudeModelId(saved);
      const savedEffort = read(`orcNewConvEffort:${agent}:${saved}`);
      const legacy = resolveHarnessModel(agent, saved);
      if (legacy) saved = legacy.model;
      model = preferredModel(saved);
      fast = savedFast();
      restoreEffort(legacy?.effort ?? savedEffort);
    } else if (force) restoreEffort();
  }
  const restoredCandidates = () => savedCandidates.map(newCandidate).filter(Boolean);
  const restoreRows = () => {
    candidates = evals ? restoredCandidates() : [];
    designVariants = savedVariants.map(newDesignVariant).filter(Boolean);
    if (design) ensureDesignVariants();
  };
  const withoutKeys = rows => rows.map(({ key, ...row }) => row);
  const saveDraft = () => {
    if (!draftRestored) return;
    const orchestrate = ownOrchestration ? 'on' : 'off';
    if (orchestrate !== (read(ORCHESTRATE_KEY) || 'off')) write(ORCHESTRATE_KEY, orchestrate);
    const ownEffort = (ownOrchestration && ownLeadOverrides.effort) || '';
    if (ownEffort !== (read(LEAD_EFFORT_KEY) || '')) write(LEAD_EFFORT_KEY, ownEffort);
    const ownFast = ownOrchestration && isFastChoice(ownLeadOverrides.fast) ? encodeFast(ownLeadOverrides.fast) : '';
    if (ownFast !== (read(LEAD_FAST_KEY) || '')) write(LEAD_FAST_KEY, ownFast);
    const draft = {
      ...evals && { evals: true },
      ...savedCandidates.length && { candidates: savedCandidates },
      ...savedVariants.length && { designVariation, designVariants: savedVariants },
    };
    const next = Object.keys(draft).length ? JSON.stringify(draft) : '';
    if (next !== (read(DRAFT_OPTIONS_KEY) || '')) write(DRAFT_OPTIONS_KEY, next);
  };
  const restoreDraft = () => {
    let draft = null;
    try { draft = JSON.parse(read(DRAFT_OPTIONS_KEY)); } catch {}
    if (draft && typeof draft === 'object') {
      evals = draft.evals === true;
      designVariation = validDesignVariation(draft.designVariation);
      if (Array.isArray(draft.candidates)) {
        savedCandidates = draft.candidates.map(normalizeCandidate).filter(Boolean).slice(0, EVALS_MAX_CANDIDATES);
      }
      if (Array.isArray(draft.designVariants)) {
        savedVariants = draft.designVariants.map(normalizeDesignVariant).filter(Boolean).slice(0, DESIGN_MAX_VARIANTS);
      }
      restoreRows();
    }
    // A draft saved before Orchestrate became a preference carries it. One
    // that led on a hand-picked model ('own-model', or lead: false) is off.
    const orchestrate = read(ORCHESTRATE_KEY) || (draft?.orchestration === true && draft.lead !== false ? 'on' : 'off');
    // Set unclamped, as the getters clamp: an agent or package that cannot take
    // Orchestrate right now must not erase the saved choice.
    if (orchestrate === 'on') {
      orchestration = ownOrchestration = true;
      // A draft saved before the lead effort became a preference carries it.
      const savedEffort = read(LEAD_EFFORT_KEY) || draft?.leadEffort;
      if (NC_EFFORT_OPTIONS.some(([key]) => key === savedEffort)) {
        overrideLead('effort', savedEffort, true);
      }
      const savedSpeed = read(LEAD_FAST_KEY);
      if (['off', 'on', 'ultrafast'].includes(savedSpeed)) overrideLead('fast', decodeFast(savedSpeed), true);
    }
    draftRestored = true;
  };
  const selection = {
    // A run preset is temporary. Opening the bare composer restores the saved
    // agent without treating either open as a user preference change.
    open(presetAgent) {
      const before = agent;
      restoreAgent(ncAgents(externalRuns).includes(presetAgent) ? presetAgent : ncSavedAgent(storage, externalRuns));
      if (agent !== before) led = null;
      syncLead();
      return snapshot();
    },
    accepted() {
      leadOverrides = ownLeadOverrides;
      if (isLed()) {
        effort = effortControlState(leadOverrides.effort || led.effort, ultraAvailable(), levelsFor(agent, model)).value;
        fast = leadOverrides.fast ?? led.fast;
      } else if (evals) fast = savedFast();
      // Use last lineup tracks launches independently of subsequent edits.
      if (evals && candidates.length) rememberLastEvalsLineup(storage, candidates, lineupRowName);
      evals = false;
      savedCandidates = savedCandidates.map(({ prompt, ...row }) => row);
      savedVariants = savedVariants.map(({ note, ...row }) => row);
      restoreRows();
      saveDraft();
      return snapshot();
    },
    setDesign(active) {
      const next = Boolean(active);
      if (next === design && (!next || designVariants.length >= DESIGN_MIN_VARIANTS)) return snapshot();
      design = next;
      if (design) ensureDesignVariants();
      return snapshot();
    },
    setDesignVariation(level) {
      designVariation = validDesignVariation(level);
      designVariants = designVariants.map(variant => {
        if (variant.variation !== designVariation) return variant;
        const copy = { ...variant };
        delete copy.variation;
        return copy;
      });
      return snapshot();
    },
    addDesignVariant() {
      if (designVariants.length >= DESIGN_MAX_VARIANTS) return snapshot();
      let base = composerDesignVariant();
      if (designVariants.length) {
        const last = designVariants.at(-1);
        base = { agent: last.agent, model: last.model, ...last.effort && { effort: last.effort }, fast: last.fast };
      }
      const next = newDesignVariant(base) || newDesignVariant(composerDesignVariant());
      if (!next) return snapshot();
      designVariants = [...designVariants, next];
      design = true;
      return snapshot();
    },
    updateDesignVariant(index, change = {}) {
      const { key, ...variant } = designVariants[index] || {};
      if (!key) return snapshot();
      const edited = { ...variant, ...change };
      if (change.agent && !change.model) edited.model = launchModels()[change.agent]?.[0][0];
      if (change.note === null) delete edited.note;
      if (change.variation === null || change.variation === designVariation) delete edited.variation;
      const next = normalizeDesignVariant(edited);
      if (next) designVariants = designVariants.map((entry, at) => at === index ? { key, ...next } : entry);
      return snapshot();
    },
    removeDesignVariant(index) {
      if (designVariants.length <= DESIGN_MIN_VARIANTS) return snapshot();
      designVariants = designVariants.filter((_, at) => at !== index);
      return snapshot();
    },
    // A new row copies the last one, so the next step is changing what differs.
    // Its prompt stays behind: an own prompt belongs to the row it was written for.
    addCandidate() {
      if (candidates.length >= EVALS_MAX_CANDIDATES) return snapshot();
      const last = { ...(candidates.at(-1) || {}) };
      delete last.prompt;
      const next = (candidates.length && newCandidate(last)) || newCandidate(composerCandidate());
      if (!next) return snapshot();
      candidates = [...candidates, next];
      evals = true;
      return snapshot();
    },
    // `change` is one edit to a row: a model from its picker, an
    // effort, a toggle, or its own prompt (null hands it back the shared one).
    updateCandidate(index, change = {}) {
      const { key, ...candidate } = candidates[index] || {};
      if (!key) return snapshot();
      const { preset: presetId, ...rest } = change;
      const edited = { ...candidate, ...rest };
      if (typeof presetId === 'string') {
        // A preset from its picker: Orchestrate on, on that preset's lead. A
        // preset with no usable lead keeps the row's model, and the blocker
        // says what it needs.
        const lead = leadSetup(resolvePreset(presetId)?.lead);
        Object.assign(edited, { orchestration: true, preset: presetId },
          lead && { agent: lead.agent, model: lead.model, fast: lead.routeFast, ...lead.effort && { effort: lead.effort } });
      } else if (change.agent || change.model) {
        // A model picked by hand runs without Orchestrate.
        edited.orchestration = false;
        delete edited.preset;
      }
      if (change.agent && !change.model) edited.model = launchModels()[change.agent]?.[0][0];
      if (change.prompt === null) delete edited.prompt;
      const next = normalizeCandidate(edited);
      if (next) candidates = candidates.map((entry, at) => at === index ? { key, ...next } : entry);
      return snapshot();
    },
    // Replaces the rows with a lineup's, turning Evals on. `which` is 'last' or
    // a saved lineup's id. Rows this project cannot offer are skipped, and when
    // none is left the rows stay as they were. lineupLoad says what happened.
    loadLineup(which) {
      const { last, saved } = readEvalsLineups(storage);
      const lineup = which === 'last' ? last : saved.find(entry => entry.id === which);
      if (!lineup) {
        lineupLoad = null;
        return snapshot();
      }
      const { picks, skipped } = planEvalsLineup(lineup.candidates, lineupCandidate, EVALS_MAX_CANDIDATES);
      const name = lineup.name || 'the last lineup';
      const notice = evalsLineupSkipNotice(skipped, lineupRowName, EVALS_MAX_CANDIDATES);
      lineupLoad = { name, loaded: picks.length, skipped: skipped.length,
        notice: picks.length ? notice : `Nothing in ${name} is offered here, so the rows stay as they were.` };
      if (!picks.length) return snapshot();
      candidates = picks.map(pick => ({ key: ++candidateKeys, ...pick }));
      evals = true;
      return snapshot();
    },
    // The Lineups menu: the last lineup and the saved ones, each with the
    // summary and count it shows, and whether these rows can be saved.
    get lineups() {
      const { last, saved } = readEvalsLineups(storage);
      const describe = rows => ({ summary: evalsLineupSummary(rows, lineupRowName, effortLabel), count: evalsLineupCount(rows) });
      return {
        last: last && describe(last.candidates),
        saved: saved.map(entry => ({ id: entry.id, name: entry.name, ...describe(entry.candidates) })),
        canSave: evals && candidates.length >= 2,
      };
    },
    get lineupLoad() { return lineupLoad; },
    saveLineup(name) {
      return evals && candidates.length >= 2 ? saveEvalsLineup(storage, name, candidates, lineupRowName) : null;
    },
    renameLineup: (id, name) => renameEvalsLineup(storage, id, name),
    deleteLineup: id => deleteEvalsLineup(storage, id),
    removeCandidate(index) {
      candidates = candidates.filter((_, at) => at !== index);
      if (!candidates.length) return selection.choose({ evals: false });
      return snapshot();
    },
    restore(options = {}) {
      // Restore the preset before applying the attempt's effort and speed so
      // recovering a launch preserves the underlying hand-picked settings.
      const onPreset = (options.orchestration === true || (!ownPreset && typeof options.preset === 'string'))
        && Boolean(leadSetup((typeof options.preset === 'string' ? resolvePreset(options.preset) : composerPreset())?.lead));
      if (onPreset && !ownPreset && typeof options.preset === 'string') {
        if (composerPreset()?.id === options.preset) selection.choose({ orchestration: true }, { remember: false });
        else selection.choose({ preset: options.preset }, { remember: false });
      }
      const keys = onPreset
        ? [...(!ownPreset && typeof options.preset === 'string' ? [] : ['orchestration']), 'effort', 'fast', 'account', 'claudeAccount']
        : ['agent', 'model', 'effort', 'fast', 'orchestration', 'account', 'claudeAccount'];
      for (const key of keys) {
        if (!Object.hasOwn(options, key)) continue;
        const value = key === 'effort'
          ? effortControlState(options.effort, ultraAvailable(), levelsFor(agent, model)).value : options[key];
        selection.choose({ [key]: value }, { remember: false });
      }
      if (ownPreset && typeof options.preset === 'string') {
        // A plan keeps the launch's model and speed even if its preset's lead changes;
        // plan-builds.js reverts effort to the preset lead's default when set.
        restoredPreset = options.preset;
        orchestration = true;
      }
      if (Object.hasOwn(options, 'agent') || Object.hasOwn(options, 'model')) syncLead();
      if (options.design && typeof options.design === 'object') {
        design = true;
        designVariation = validDesignVariation(options.design.variation);
        const restored = (Array.isArray(options.design.variants) ? options.design.variants : [])
          .map(row => newDesignVariant(row?.variation === designVariation ? { ...row, variation: null } : row))
          .filter(Boolean).slice(0, DESIGN_MAX_VARIANTS);
        designVariants = restored;
        ensureDesignVariants();
      }
      return snapshot();
    },
    // Reads the preset's lead route again, when the presets or the composer
    // change under a launch that has Orchestrate on.
    lead() {
      syncLead();
      return snapshot();
    },
    choose(choice, { remember = true } = {}) {
      // A preset from the model picker: Orchestrate on, on that preset's lead.
      // The lead's own agent is the one that orchestrates, so the model the
      // composer had does not decide whether it can.
      if (typeof choice.preset === 'string') {
        if (evals) return snapshot();
        restoredPreset = null;
        frontOverrides.clear();
        if (ownPreset || presets) pickedHere = choice.preset;
        else pickLaunchPreset(choice.preset);
        orchestration = true;
        if (remember) ownOrchestration = true;
        leadOverrides = ownLeadOverrides = {};
        syncLead();
        return snapshot();
      }
      if (typeof choice.cloud === 'boolean') {
        if (!agent) return snapshot();
        const selected = launchModelSelection({ agent, model });
        if (choice.cloud === selected.cloud) return snapshot();
        takeOver(remember);
        frontOverrides.clear();
        followsDefault = false;
        ({ agent, model } = launchExecution({ ...selected, cloud: choice.cloud }));
        effort = effortControlState(effort, ultraAvailable(), levelsFor(agent, model)).value;
        if (remember) {
          rememberLaunchAgent(agent, storage, externalRuns);
          write(`orcNewConvModel:${agent}`, model);
          rememberFast();
          write(`orcNewConvEffort:${agent}:${model}`, effort);
        }
        return snapshot();
      }
      if (typeof choice.evals === 'boolean') {
        // Leaving Evals hands back the saved Fast choice it was hiding.
        if (evals && !choice.evals) {
          fast = savedFast();
          candidates = [];
        } else if (!evals && choice.evals && !candidates.length) {
          candidates = restoredCandidates();
          if (!candidates.length) {
            const initial = newCandidate(composerCandidate());
            if (initial) candidates = [initial];
          }
        }
        evals = choice.evals;
        // A judge picked by hand gives the model back to a lead that holds it.
        if (!evals) syncLead();
        return snapshot();
      }
      if (typeof choice.orchestration === 'boolean') {
        orchestration = choice.orchestration && takesOrchestration();
        if (!orchestration) frontOverrides.clear();
        if (remember) {
          ownOrchestration = orchestration;
          leadOverrides = ownLeadOverrides = {};
        }
        syncLead();
        return snapshot();
      }
      const front = frontControlState();
      if (typeof choice.account === 'string' && (front?.agent || agent)) {
        const target = front?.agent || agent;
        const list = accountsFor(target);
        if (list.includes(choice.account)) {
          selectedAccounts[target] = choice.account;
          if (remember) rememberAgentAccount(target, choice.account, list, storage);
        }
        return snapshot();
      }
      if (typeof choice.claudeAccount === 'string') {
        const list = accountsFor('claude');
        if (list.includes(choice.claudeAccount)) {
          selectedAccounts.claude = choice.claudeAccount;
          if (remember) rememberAgentAccount('claude', choice.claudeAccount, list, storage);
        }
        return snapshot();
      }
      if (isFastChoice(choice.fast)) {
        if (front) {
          if (!launchTakesFast(front)) return snapshot();
          const nextFast = launchFastChoice({ agent: front.agent, model: front.model, fast: choice.fast });
          frontOverrides.set(front.frontKey, { ...frontOverrides.get(front.frontKey), fast: nextFast });
          return snapshot();
        }
        if (!launchTakesFast({ agent })) return snapshot();
        fast = launchFastChoice({ agent, model, fast: choice.fast });
        if (isLed()) overrideLead('fast', fast === led.fast ? null : fast, remember);
        else if (remember) rememberFast();
        return snapshot();
      }
      const legacyModel = choice.model ? resolveHarnessModel(agent, choice.model) : null;
      const pickedModel = legacyModel ? legacyModel.model : choice.model;
      if (ncAgents(externalRuns).includes(choice.agent)) {
        takeOver(remember);
        frontOverrides.clear();
        if (remember) rememberLaunchAgent(choice.agent, storage, externalRuns);
        restoreAgent(choice.agent, true);
      } else if ((launchModels()[agent] || []).some(([id]) => id === pickedModel)) {
        takeOver(remember);
        frontOverrides.clear();
        followsDefault = false;
        if (remember) write(`orcNewConvModel:${agent}`, pickedModel);
        if (pickedModel !== model) {
          model = pickedModel;
          restoreEffort(legacyModel?.effort);
        } else if (legacyModel?.effort) {
          effort = legacyModel.effort;
          if (remember) write(`orcNewConvEffort:${agent}:${model}`, effort);
        }
      } else if (front && front.takesEffort && effortControlState(front.effort, front.ultraAvailable, front.effortLevels).options.some(([key]) => key === choice.effort)) {
        frontOverrides.set(front.frontKey, { ...frontOverrides.get(front.frontKey), effort: choice.effort });
      } else if (launchTakesEffort({ agent, model }) && effortControlState(effort, ultraAvailable(), levelsFor(agent, model)).options.some(([key]) => key === choice.effort)) {
        // The slider moves the lead's effort for this preset, or the model's own.
        effort = choice.effort;
        if (isLed()) {
          overrideLead('effort', effort === led.effort ? null : effort, remember);
        } else if (remember) write(`orcNewConvEffort:${agent}:${model}`, effort);
      }
      return snapshot();
    },
    snapshot,
    setUnavailable(next = {}) {
      unavailable = { ...next };
      return snapshot();
    },
    setHidden(next = []) {
      // Another project can offer other agents, so the lead route is read
      // again there: hand the composer back before it is.
      if (isLed()) ({ agent, model, effort, fast } = led.from);
      led = null;
      const changed = next.length !== hidden.size || next.some(id => !hidden.has(id));
      hidden = new Set(next);
      if (displaced && !hidden.has(displaced.from.agent)) {
        if (agent === displaced.to.agent && model === displaced.to.model) ({ agent, model } = displaced.from);
        displaced = null;
      }
      if (changed) restoreRows();
      return snapshot();
    },
    catalogReady: () => (followDefault() ? snapshot() : null),
    refresh(nextCapabilities, nextAccounts) {
      capabilities = nextCapabilities || {};
      if (Array.isArray(nextAccounts)) {
        accountsByAgent = { ...accountsByAgent, claude: [...nextAccounts] };
      } else if (nextAccounts && typeof nextAccounts === 'object') {
        accountsByAgent = normalizeAgentAccounts(nextAccounts);
      }
      for (const [target, list] of Object.entries(accountsByAgent)) {
        if (!list.includes(selectedAccounts[target])) {
          selectedAccounts[target] = ncSavedAgentAccount(target, list, storage);
        }
      }
      const offered = new Set(ncAgents(externalRuns));
      if (displaced && !offered.has(displaced.from.agent)) displaced = null;
      if (evals) {
        candidates = candidates.filter(candidate => offered.has(candidate.agent));
        if (!candidates.length) evals = false;
      }
      designVariants = designVariants.filter(variant => offered.has(variant.agent));
      if (design) ensureDesignVariants();
      syncLead();
      settle();
      followDefault();
      // Config can arrive after a user selection. It changes availability, not
      // preferences. In particular, losing Ultra clamps to Max without saving it.
      if (isLed()) {
        const updated = leadSetup(led.route);
        if (updated?.effort) led.effort = updated.effort;
        effort = effortControlState(leadOverrides.effort || led.effort, ultraAvailable(), levelsFor(agent, model)).value;
      } else {
        effort = effortControlState(effort, ultraAvailable(), levelsFor(agent, model)).value;
      }
      candidates = candidates.map(clampCandidateEffort);
      designVariants = designVariants.map(clampCandidateEffort);
      return snapshot();
    },
    get value() {
      return { ...current(), fast: !evals && selectedFast() };
    },
    setPlanMode(mode) {
      const next = mode === 'design' || mode === 'plan' ? mode : '';
      if (next !== planMode) planMode = next;
      return snapshot();
    },
    get planMode() { return planMode; },
    get controlState() { return frontControlState() || snapshot(); },
    get plannerLaunch() {
      const front = frontControlState();
      if (!front) return null;
      const limit = timeLimitApplies({ ...front, evals: false }) ? savedTimeLimit(front.model, storage) : 0;
      return {
        agent: front.agent,
        model: front.model,
        ...(front.takesEffort && { effort: front.effort }),
        fast: front.fast,
        ...(front.agent === 'claude'
          ? (front.account ? { claudeAccount: front.account } : {})
          : (front.account ? { account: front.account } : {})),
        ...(limit ? { timeLimitHours: limit } : {}),
      };
    },
    get cloud() { return Boolean(harnessFor(agent)?.cloud); },
    get blocker() { return blocker(); },
    // The composer's choices in the shape restore() takes back.
    get settings() {
      return {
        agent, model, ...launchTakesEffort({ agent, model }) && { effort }, fast: selectedFast(),
        orchestration: orchestrates(), ...presetActive() && selection.selectedPreset && { preset: selection.selectedPreset },
      };
    },
    get orchestration() { return orchestrates(); },
    get selectedPreset() { return presetActive() ? composerPreset()?.id || null : null; },
    // The preset a launch names, or null for the package's first. Only a
    // choice of presets is named, as a launch naming none gets the first.
    get orchestrationPreset() {
      return orchestrates() && (presets || availablePresets().length > 1) ? selection.selectedPreset : null;
    },
    get evals() { return evals; },
    get design() { return Boolean(design && !evals); },
    get designVariation() { return designVariation; },
    get designVariants() { return designVariantRows(); },
    get designMixedModels() { return designMixedModels(); },
    get designConfig() {
      if (!design || evals) return null;
      ensureDesignVariants();
      return {
        variation: designVariation,
        variants: designVariantRows().map(({ agent: vAgent, model: vModel, effort: vEffort, fast: vFast, variation, note, label }) => ({
          agent: vAgent,
          model: vModel,
          ...vEffort && { effort: vEffort },
          fast: vFast,
          variation: validDesignVariation(variation || designVariation),
          ...note?.trim() && { note: note.trim() },
          label,
        })),
      };
    },
    // What the server needs to launch one child each, named as its row is.
    // A row's own prompt is its typed text; the composer adds what every
    // candidate shares.
    get evalsCandidates() {
      const named = availablePresets().length > 1;
      return candidateRows().map(({ agent, model, effort, fast, orchestration, preset, prompt, label }) => ({
        agent, model, ...effort && { effort }, fast, orchestration, ...named && orchestration && preset && { orchestrationPreset: preset },
        ...prompt?.trim() && { prompt: prompt.trim() }, label,
      }));
    },
    // Kept out of `value`: an account is who pays for the run, not part of its
    // setup.
    get account() {
      return accountFor(agent);
    },
    get claudeAccount() {
      return agent === 'claude' ? accountFor('claude') : null;
    },
  };
  // restore() picks an agent and then its model, so only the
  // outermost call settles.
  let depth = 0;
  let lastDesignRoute;
  for (const name of ['open', 'reset', 'restore', 'choose', 'lead', 'addCandidate', 'updateCandidate', 'removeCandidate', 'loadLineup', 'setDesign', 'setDesignVariation', 'addDesignVariant', 'updateDesignVariant', 'removeDesignVariant', 'setHidden']) {
    const run = selection[name];
    selection[name] = (...args) => {
      const previousCandidates = candidates, previousVariants = designVariants;
      depth += 1;
      try { run(...args); } finally { depth -= 1; }
      if (!depth) {
        settle();
        if (['choose', 'lead', 'setHidden'].includes(name)) syncSingleModelDesign(lastDesignRoute);
        lastDesignRoute = composerDesignVariant();
        // Showing a panel or filtering rows for a project is not an edit.
        if (previousVariants !== designVariants && name !== 'setHidden' && (name !== 'setDesign' || !savedVariants.length)) {
          savedVariants = withoutKeys(designVariants);
        }
        if (previousCandidates !== candidates && name !== 'setHidden' && (name !== 'choose' || !savedCandidates.length)) {
          savedCandidates = withoutKeys(candidates);
        }
        saveDraft();
      }
      return snapshot();
    };
  }
  selection.open(presetAgent);
  restoreDraft();
  return selection;
}

export function mountLaunchSelection(root, { capabilities = {}, presetAgent, accounts = [], accountNames = {}, loadEvalsCandidates = () => import('./evals-candidates.js'), loadDesignVariants = () => import('./design-variants.js') } = {}) {
  let namesByAgent = accountNames && typeof accountNames === 'object' ? accountNames : {};
  const local = createLaunchSelection({ capabilities, presetAgent, accounts, externalRuns: true });
  let selection = local;
  let destination;
  let destinationReview = [];
  let storage = browserLaunchStorage;
  let localPermissions;
  const onHost = read => destination ? withLaunchHost(destination, read) : read();
  const picker = root.querySelector('#nc-model');
  const slider = root.querySelector('#nc-effort');
  const fastToggle = root.querySelector('#nc-fast');
  const permissionToggle = root.querySelector('#nc-permission');
  // Not saved with the draft: each composer opens on the Settings default.
  let skipPermissions = permissionDefaultSkips();
  const cloudToggle = root.querySelector('#nc-cloud');
  // Where each action of an external agent runs, as last switched on this page.
  const externalCloud = new Map();
  let externalAction = null;
  const externalCloudKey = agent => JSON.stringify([agent, externalAction?.id]);
  const takesExternalCloud = agent => externalCloud.get(externalCloudKey(agent.id))
    ?? externalAction?.defaultCloud ?? agent.externalRun.defaultCloud ?? false;
  const syncExternalCloud = external => {
    const hint = ['Turn off to run on this computer.', externalAction?.cloudHint].filter(Boolean).join(' ');
    cloudToggle.harness = { cloud: { label: external.cloudLabel, hint } };
  };
  const effortNotice = root.querySelector('#nc-effort-notice');
  const cliNotice = root.querySelector('#nc-cli-notice');
  // The Auto merge package keeps its own choice; the composer only hides it while Evals is on.
  const autoMergeSlot = root.querySelector('.nc-startbar-auto-merge');
  const evalsPanel = root.querySelector('#nc-evals-panel');
  const designPanel = root.querySelector('#nc-design-panel');
  const accountToggle = root.querySelector('#nc-account');
  const timeLimitMenu = root.querySelector('#nc-time-limit');
  // Start waits on the candidates too, so each edit to them is a change.
  const editCandidates = state => {
    render(state);
    root.dispatchEvent(new Event('change', { bubbles: true }));
    return state;
  };
  if (typeof ensureLaunchControls === 'function') ensureLaunchControls();
  const mountRowsWith = mountFn => mountFn(evalsPanel, {
    max: EVALS_MAX_CANDIDATES,
    sharedPrompt: () => root.querySelector('#nc-prompt')?.value.trim() || '',
    add: () => editCandidates(selection.addCandidate()),
    change: (index, change) => editCandidates(selection.updateCandidate(index, change)),
    remove: index => {
      // Removing the last row leaves Evals, and takes the panel's focus with it.
      if (!editCandidates(selection.removeCandidate(index)).evals) root.querySelector('#nc-start').menu.focus();
    },
    lineups: () => selection.lineups,
    // Each returns what the box shows next to its rows; screen readers hear it too.
    loadLineup: which => {
      editCandidates(selection.loadLineup(which));
      const load = selection.lineupLoad;
      if (!load) return '';
      if (load.loaded) announce([`Loaded ${load.name}: ${load.loaded} candidate${load.loaded === 1 ? '' : 's'}.`, load.notice].filter(Boolean).join(' '));
      else announce(load.notice);
      return load.notice;
    },
    saveLineup: name => {
      const saved = selection.saveLineup(name);
      if (saved) announce(`Saved lineup ${saved.name}`);
      return saved;
    },
    renameLineup: (id, name) => {
      const renamed = selection.renameLineup(id, name);
      if (renamed) announce(`Renamed lineup to ${renamed.name}`);
      return renamed;
    },
    deleteLineup: id => {
      const removed = selection.deleteLineup(id);
      if (removed) announce(`Deleted lineup ${removed.name}`);
      return removed;
    },
  });
  let evalsRows = typeof globalThis.mountEvalsCandidates === 'function' ? mountRowsWith(globalThis.mountEvalsCandidates) : null;
  let evalsRowsLoading = null;
  let pendingEvalsFocus = false;
  let latestState = null;
  const mountDesignWith = mountFn => designPanel ? mountFn(designPanel, {
    max: DESIGN_MAX_VARIANTS,
    setVariation: level => editCandidates(selection.setDesignVariation(level)),
    add: () => editCandidates(selection.addDesignVariant()),
    change: (index, change) => editCandidates(selection.updateDesignVariant(index, change)),
    remove: index => editCandidates(selection.removeDesignVariant(index)),
  }) : null;
  let designRows = typeof globalThis.mountDesignVariants === 'function' ? mountDesignWith(globalThis.mountDesignVariants) : null;
  let designRowsLoading = null;
  function ensureDesignRows() {
    if (!designPanel) return Promise.resolve(null);
    if (designRows) return Promise.resolve(designRows);
    return (designRowsLoading ??= Promise.all([
      loadDesignVariants(),
      typeof ensureLaunchControls === 'function' ? ensureLaunchControls() : Promise.resolve(),
    ]).then(([mod]) => {
      designRows = mountDesignWith(mod.mountDesignVariants);
      if (latestState && designRows) designRows.render(latestState);
      return designRows;
    }, err => {
      designRowsLoading = null;
      throw err;
    }));
  }
  function renderDesign(state) {
    const active = Boolean(state.design && !state.evals);
    root.toggleAttribute?.('data-design', active);
    if (designRows) {
      designRows.render(state);
    } else if (active && designPanel) {
      ensureDesignRows().catch(() => {});
    } else if (designPanel) {
      designPanel.hidden = true;
    }
  }
  function ensureEvalsRows() {
    if (evalsRows) return Promise.resolve(evalsRows);
    return (evalsRowsLoading ??= Promise.all([
      loadEvalsCandidates(),
      typeof ensureLaunchControls === 'function' ? ensureLaunchControls() : Promise.resolve(),
    ]).then(([mod]) => {
      evalsRows = mountRowsWith(mod.mountEvalsCandidates);
      if (latestState) evalsRows.render(latestState);
      if (pendingEvalsFocus && selection.evals) {
        pendingEvalsFocus = false;
        evalsRows.focusAdd();
      }
      return evalsRows;
    }, err => {
      evalsRowsLoading = null;
      throw err;
    }));
  }
  function renderEvals(state) {
    latestState = state;
    // The rows take the board's place, and their toggles the composer's own.
    root.toggleAttribute?.('data-evals', state.evals);
    if (evalsRows) {
      evalsRows.render(state);
    } else if (state.evals) {
      ensureEvalsRows().catch(() => {});
    } else if (evalsPanel) {
      evalsPanel.hidden = true;
    }
  }
  function render(state) {
    return onHost(() => renderControls(state));
  }
  function renderControls(state) {
    const controls = selection.controlState || state;
    if (destination) state = { ...state, catalogue: {
      options: ncAgentOptions().filter(([agent]) => !harnessFor(agent)?.cloud),
      models: launchModels(), presets: destination.presets,
    } };
    picker.selection = { ...state, externalRuns: !destination, designLead: Boolean(state.design && !state.evals && state.designMixedModels) };
    const showEffort = controls.takesEffort || Boolean(controls.fixedEffort);
    slider.closest('.newconv-field').hidden = !showEffort;
    if (showEffort) slider.selection = controls;
    fastToggle.selection = controls;
    fastToggle.hidden = fastToggle.closest('.newconv-field').hidden = !controls.takesFast || state.evals;
    if (permissionToggle) {
      permissionToggle.checked = skipPermissions;
      permissionToggle.hidden = permissionToggle.closest('.newconv-field').hidden = !launchTakesPermissions(state.agent, destination);
    }
    const harness = harnessFor(state.agent);
    const external = harness?.externalRun;
    if (external) {
      cloudToggle.hidden = cloudToggle.closest('.newconv-field').hidden = !external.cloudLabel;
      syncExternalCloud(external);
      cloudToggle.checked = takesExternalCloud(harness);
      cloudToggle.unavailable = '';
    } else {
      const cloud = cloudHarness();
      cloudToggle.hidden = cloudToggle.closest('.newconv-field').hidden = !cloud || state.hidden.includes(cloud.id) || Boolean(harness && !harness.cloud);
      cloudToggle.harness = cloud;
      cloudToggle.checked = state.cloud;
      const cloudModel = cloud?.modes.some(mode => mode.agent === state.agent && mode.model === state.model);
      cloudToggle.unavailable = cloud ? state.unavailable[cloud.id] || (!state.cloud && !cloudModel ? `This model is unavailable through ${cloud.cloud?.label || cloud.label || 'this cloud runner'}.` : '') : '';
    }
    effortNotice.textContent = controls.effortNotice;
    effortNotice.hidden = !controls.effortNotice;
    renderCliNotice(controls);
    renderEvals(state);
    renderDesign(state);
    syncPackageToggles(state);
    accountToggle.agent = controls.agent;
    accountToggle.names = namesByAgent?.[controls.agent] || {};
    accountToggle.accounts = controls.accounts;
    accountToggle.value = controls.account;
    accountToggle.closest('.newconv-field').hidden = (!controls.frontRoute && state.cloud) || controls.accounts.length < 2;
    renderTimeLimit({ ...controls, evals: state.evals });
    return state;
  }
  function renderTimeLimit(state) {
    if (!timeLimitMenu) return;
    const applies = timeLimitApplies(state);
    timeLimitMenu.closest('.newconv-field').hidden = !applies;
    if (applies) drawTimeLimitMenu(timeLimitMenu, savedTimeLimit(state.model, storage));
  }
  function renderCliNotice(state) {
    if (!cliNotice) return;
    const notice = destination ? '' : cliCompatLaunchNotice(cliCompatStatus(), state.agent);
    cliNotice.textContent = notice;
    cliNotice.hidden = !notice;
  }
  function syncPackageToggles(state) {
    if (autoMergeSlot) autoMergeSlot.hidden = !autoMergeSlot.querySelector('#nc-auto-merge') || state.evals;
  }
  picker.addEventListener('change', () => {
    const { agent, model, preset } = picker.choice;
    // A preset turns Orchestrate on, on its lead. Says what the lead route
    // chose, since the model and effort change under the pointer.
    if (preset) {
      const state = render(selection.choose({ preset }));
      if (state.preset) {
        const name = (destination?.presets || launchPresets()).find(entry => entry.id === preset)?.name || 'Orchestrate';
        if (state.orchestration) {
          announce(state.led ? `${name}: Orchestrate on. Its lead is ${launchSettingsLabel(selection.value)}.` : `${name}: Orchestrate on. ${state.blocker}`);
        } else {
          announce(state.led ? `${name}: ${launchSettingsLabel(selection.value)}, without Orchestrate.` : `${name}. ${state.blocker}`);
        }
      }
      return;
    }
    if (harnessFor(agent)?.externalRun && selection.evals) selection.choose({ evals: false });
    const execution = onHost(() => launchExecution({ agent, model: model || launchModels()[agent]?.[0][0], cloud: selection.cloud }));
    render(selection.choose({ agent: execution.agent }));
    if (model || selection.cloud) render(selection.choose({ model: execution.model }));
  });
  syncModelCatalog().then(() => {
    const updated = selection.catalogReady();
    if (updated) render(updated);
  });
  cloudToggle.addEventListener('change', () => {
    const agent = selection.value.agent;
    if (harnessFor(agent)?.externalRun) externalCloud.set(externalCloudKey(agent), cloudToggle.checked);
    else render(selection.choose({ cloud: cloudToggle.checked }));
  });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onPluginsChanged = () => {
      if (picker.isConnected === false) {
        window.removeEventListener('orc-plugins-changed', onPluginsChanged);
        return;
      }
      render(selection.refresh(capabilities));
    };
    window.addEventListener('orc-plugins-changed', onPluginsChanged);
    const onConfigChanged = () => {
      if (picker.isConnected === false) {
        window.removeEventListener('orc-config-changed', onConfigChanged);
        return;
      }
      syncPackageToggles(selection.value);
    };
    window.addEventListener('orc-config-changed', onConfigChanged);
    const stopPresets = subscribeLaunchPresets(() => {
      if (picker.isConnected === false) {
        stopPresets();
        return;
      }
      render(selection.lead());
    });
    const onCliCompat = () => {
      if (picker.isConnected === false) {
        window.removeEventListener('orc-cli-compat', onCliCompat);
        return;
      }
      renderCliNotice(selection.value);
    };
    window.addEventListener('orc-cli-compat', onCliCompat);
  }
  fastToggle.addEventListener('change', () => render(selection.choose({ fast: fastToggle.speed })));
  permissionToggle?.addEventListener('change', () => { skipPermissions = permissionToggle.checked; });
  accountToggle.addEventListener('change', () => render(selection.choose({ account: accountToggle.value })));
  if (timeLimitMenu) {
    bindTimeLimitMenu(timeLimitMenu, {
      hours: () => savedTimeLimit(selection.controlState.model, storage),
      choose: hours => {
        if (!rememberTimeLimit(selection.controlState.model, hours, storage)) return false;
        renderTimeLimit({ ...selection.controlState, evals: selection.evals });
        return true;
      },
    });
  }
  // Native range input updates the live value during a drag; change saves it.
  slider.addEventListener('input', () => render(selection.choose({ effort: slider.value }, { remember: false })));
  slider.addEventListener('change', () => render(selection.choose({ effort: slider.value })));
  selection.refresh(capabilities);
  render(selection.lead());
  const DESTINATION_TASK_JOBS = ['implementation', 'research', 'review', 'design', 'images', 'test', 'general'];
  const buildDestinationPreset = (snapshot, data) => {
    if (!snapshot || typeof snapshot !== 'object' || !snapshot.id || !snapshot.name || !snapshot.routes) return null;
    const offeredAgents = new Set(data.agents || []);
    const models = launchModels();
    const routeOffered = route => Boolean(
      route && offeredAgents.has(route.provider)
      && (models[route.provider] || []).some(([id]) => id === route.model),
    );
    const toChoice = route => {
      if (!routeOffered(route)) return null;
      const matched = (models[route.provider] || []).find(([id]) => id === route.model);
      return {
        agent: route.provider,
        model: route.model,
        ...(matched?.[1] ? { name: matched[1] } : {}),
        ...(route.effort ? { effort: Array.isArray(route.effort) ? route.effort[route.effort.length - 1] : route.effort } : {}),
        fast: launchFastChoice({ agent: route.provider, model: route.model, fast: route.fast || false }),
      };
    };
    const routes = snapshot.routes || {};
    const leadRoute = routes.lead || routes.planner || null;
    const leadOffered = routeOffered(leadRoute);
    const plannerRoute = routes.planner || null;
    const plannerChoice = toChoice(plannerRoute);
    const designChoice = toChoice(routes.design);
    const unsupported = [];
    const honoredRoutes = {};
    if (plannerRoute) {
      if (plannerChoice) honoredRoutes.planner = plannerRoute;
      else unsupported.push('planner');
    }
    if (routes.lead && leadOffered) honoredRoutes.lead = routes.lead;
    for (const job of DESTINATION_TASK_JOBS) {
      const route = routes[job];
      if (!route) continue;
      if (routeOffered(route)) honoredRoutes[job] = route;
      else unsupported.push(job);
    }
    const implementerChoice = toChoice(honoredRoutes.implementation);
    const workers = DESTINATION_TASK_JOBS.filter(job => job !== 'implementation' && Boolean(honoredRoutes[job])).length;
    return {
      leadOffered,
      unsupported,
      preset: {
        id: snapshot.id,
        name: snapshot.name,
        ...(snapshot.icon ? { icon: snapshot.icon } : {}),
        lead: toChoice(leadRoute),
        ...(plannerChoice ? { planner: plannerChoice } : {}),
        ...(designChoice ? { design: designChoice } : {}),
        ...(implementerChoice ? { implementer: implementerChoice } : {}),
        orchestrates: workers > 0 || Boolean(implementerChoice),
        workers,
        routes: honoredRoutes,
        carried: true,
      },
    };
  };
  return {
    setDestination(data, choice, carriedPreset = null) {
      if (!destination && !data) return;
      const activePlanMode = selection.planMode;
      destinationReview = [];
      let draft;
      try { draft = data && storage.getItem(DRAFT_OPTIONS_KEY); } catch {}
      if (!destination) localPermissions = skipPermissions;
      destination = data ? {
        ...data.globals, presets: [...(data.presets || [])],
        ORC_CLAUDE_SIGNED_IN: data.agents.includes('claude'),
        ORC_CODEX_SIGNED_IN: data.agents.includes('codex'),
      } : undefined;
      selection = local;
      storage = browserLaunchStorage;
      skipPermissions = localPermissions;
      if (!data) {
        if (local.planMode !== activePlanMode) local.setPlanMode(activePlanMode);
        return;
      }
      capabilities = data.launchEffort || {};
      namesByAgent = data.agentAccountNames || {};
      skipPermissions = choice.permission && launchTakesPermissions(choice.agent, destination)
        ? choice.permission === 'bypass' : permissionDefaultSkips(destination);
      const prefs = new Map();
      if (draft) prefs.set(DRAFT_OPTIONS_KEY, draft);
      storage = { getItem: key => prefs.get(key) ?? null, setItem: (key, value) => prefs.set(key, value) };
      const carried = carriedPreset && onHost(() => buildDestinationPreset(carriedPreset, data));
      if (carried?.leadOffered) {
        const rest = destination.presets.filter(preset => preset.id !== carried.preset.id);
        destination.presets = [carried.preset, ...rest];
        destinationReview = carried.unsupported;
      }
      // Bind all selection reads and edits to the destination. No settings or
      // sign-in globals in the rest of this window change.
      const remote = onHost(() => createLaunchSelection({ storage, capabilities, accounts: data.agentAccounts, presets: destination.presets }));
      selection = new Proxy(remote, {
        get(target, key) {
          const value = onHost(() => target[key]);
          return typeof value === 'function' ? (...args) => onHost(() => value.apply(target, args)) : value;
        },
      });
      if (choice.timeLimitHours) rememberTimeLimit(choice.model, choice.timeLimitHours, storage);
      const compatible = carried?.leadOffered
        ? carried.preset
        : destination.presets.find(preset => preset.id === choice.preset
          && preset.lead?.agent === choice.agent && preset.lead.model === choice.model);
      if (compatible && !carried?.leadOffered && compatible.routes) {
        const evaluated = onHost(() => buildDestinationPreset({ id: compatible.id, name: compatible.name, routes: compatible.routes }, data));
        if (evaluated) destinationReview = evaluated.unsupported;
      }
      const restored = selection.restore({ ...choice, preset: compatible?.id, orchestration: Boolean(compatible) });
      // Restore the lead's effort and speed before switching into Plan or Design
      // mode so lead settings never overwrite the planner/design route's controls.
      return render(activePlanMode ? selection.setPlanMode(activePlanMode) : restored);
    },
    get destinationReview() { return [...destinationReview]; },
    get presetSnapshot() {
      const id = selection.selectedPreset;
      if (!id) return null;
      if (destination) {
        const preset = destination.presets.find(entry => entry.id === id);
        if (!preset?.routes) return null;
        return { id: preset.id, name: preset.name, ...(preset.icon ? { icon: structuredClone(preset.icon) } : {}), routes: structuredClone(preset.routes) };
      }
      return launchPresetDetails(id);
    },
    open: presetAgent => {
      skipPermissions = permissionDefaultSkips(destination);
      selection.open(presetAgent);
      return render(selection.lead());
    },
    accepted: () => render(selection.accepted()),
    upgrade: ({ model, effort }) => {
      selection.choose({ model });
      if (effort) selection.choose({ effort });
      render(selection.snapshot());
    },
    restore: options => render(selection.restore(options)),
    get settings() { return selection.settings; },
    get orchestration() { return selection.orchestration; },
    get selectedPreset() { return selection.selectedPreset; },
    // The picked preset, or null for the package's first.
    get orchestrationPreset() { return selection.orchestrationPreset; },
    get cloud() { return selection.cloud; },
    // A project's default machine, not a choice to remember.
    setCloud: active => render(selection.choose({ cloud: active }, { remember: false })),
    get evals() { return selection.evals; },
    setEvals(active) {
      editCandidates(selection.choose({ evals: active }));
      pendingEvalsFocus = active && !evalsRows;
      if (active && evalsRows) evalsRows.focusAdd();
    },
    get evalsCandidates() { return selection.evalsCandidates; },
    get design() { return selection.design; },
    get designVariation() { return selection.designVariation; },
    get designVariants() { return selection.designVariants; },
    get designMixedModels() { return selection.designMixedModels; },
    get designConfig() { return selection.designConfig; },
    setDesign: active => {
      const before = selection.design;
      const next = selection.setDesign(active);
      if (before !== next.design || (next.design && !designRows)) render(next);
      return next;
    },
    setPlanMode: mode => {
      const before = selection.planMode;
      const next = selection.setPlanMode(mode);
      if (before !== selection.planMode) render(next);
      return next;
    },
    get plannerLaunch() { return selection.plannerLaunch; },
    get controlState() { return selection.controlState; },
    get blocker() { return selection.blocker; },
    get evalsBlocker() {
      return evalsStartBlocker({ evals: selection.evals, evalsCandidates: selection.evalsCandidates });
    },
    refresh: (nextCapabilities, nextAccounts, nextNames) => {
      capabilities = nextCapabilities || {};
      if (nextNames && typeof nextNames === 'object') namesByAgent = nextNames;
      return render(selection.refresh(capabilities, nextAccounts));
    },
    setUnavailable: next => {
      selection.setUnavailable(next);
      return render(selection.lead());
    },
    setHidden: next => {
      selection.setHidden(next);
      return render(selection.lead());
    },
    get value() { return selection.value; },
    get externalAgent() {
      const agent = !destination && harnessFor(selection.value.agent);
      return agent?.externalRun ? agent : null;
    },
    get externalCloud() {
      const agent = this.externalAgent;
      return agent && takesExternalCloud(agent);
    },
    // What Start does with the external agent, which the start menu decides.
    set externalAction(action) {
      if (externalAction === action) return;
      externalAction = action;
      if (this.externalAgent) syncExternalCloud(this.externalAgent.externalRun);
    },
    get account() { return selection.account; },
    get claudeAccount() { return selection.claudeAccount; },
    // The hours Codex's Persistent effort is asked to finish within, or 0.
    get timeLimitHours() {
      const state = { ...selection.value, evals: selection.evals };
      return timeLimitApplies(state) ? savedTimeLimit(state.model, storage) : 0;
    },
    // Undefined while the switch is hidden, so the server picks the Settings default.
    get permissionMode() {
      const { agent } = selection.value;
      return launchTakesPermissions(agent, destination) ? launchPermissionMode(agent, skipPermissions) : undefined;
    },
  };
}

// The time limit menu beside Codex's Persistent effort, in the composer and
// in a plan's Builds with row (plan-builds.js). `prefix` keeps the custom
// duration's ids apart when a page draws more than one.
export function timeLimitMenuHtml(prefix) {
  const presets = PERSISTENT_TIME_LIMITS.map(hours =>
    `<button type="button" role="menuitemradio" aria-checked="false" data-time-limit="${hours}">${timeLimitName(hours)}</button>`).join('');
  return `<orc-menu id="${prefix}-time-limit" class="nc-time-limit" label="Time limit" size="compact" no-chevron>
    <svg slot="trigger" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="9" r="5.5"/><path d="M8 6v3l2 1.5M6 1.5h4"/></svg>
    <span slot="trigger" class="nc-time-limit-label"></span>
    ${presets}
    <div class="nc-duration">
      <label for="${prefix}-duration">Custom duration</label>
      <input id="${prefix}-duration" type="text" placeholder="1h 30m" autocomplete="off" aria-describedby="${prefix}-duration-error">
      <button type="button">Set</button>
      <span id="${prefix}-duration-error" class="nc-duration-error" role="alert"></span>
    </div>
  </orc-menu>`;
}

// Draws `hours` (0 is No limit) on a menu from timeLimitMenuHtml.
export function drawTimeLimitMenu(menu, hours) {
  menu.querySelector('.nc-time-limit-label').textContent = hours ? `Up to ${timeLimitName(hours, { compact: true })}` : 'No limit';
  menu.toggleAttribute('data-limited', hours > 0);
  menu.setAttribute('trigger-label', hours
    ? `Time limit: ${timeLimitName(hours)}. Codex is asked to finish within it`
    : 'Time limit: none. Persistent keeps working until the task is done');
  for (const item of menu.querySelectorAll('[data-time-limit]')) {
    item.setAttribute('aria-checked', String(Number(item.dataset.timeLimit) === hours));
  }
}

// Wires a menu from timeLimitMenuHtml: `hours()` is the limit it shows, and
// `choose(hours)` applies a pick, answering false when it did not take.
export function bindTimeLimitMenu(menu, { hours, choose }) {
  const input = menu.querySelector('.nc-duration input');
  const error = menu.querySelector('.nc-duration-error');
  const set = menu.querySelector('.nc-duration button');
  const presets = menu.querySelectorAll('[data-time-limit]');
  function applyLimit(value) {
    if (choose(value)) announce(`Time limit: ${timeLimitName(value)}`);
  }
  function clearError() {
    input.removeAttribute('aria-invalid');
    error.textContent = '';
  }
  function submitDuration() {
    const value = parseTimeLimit(input.value);
    if (value === null) {
      input.setAttribute('aria-invalid', 'true');
      error.textContent = 'Use 1 to 1440 minutes, like 45m or 1h 30m.';
      input.focus();
      return;
    }
    applyLimit(value);
    menu.close('item', true);
  }
  menu.addEventListener('open', () => {
    clearError();
    const current = hours();
    input.value = current && !menu.querySelector('[aria-checked="true"]') ? timeLimitName(current, { compact: true }) : '';
  });
  for (const preset of presets) {
    preset.addEventListener('click', () => applyLimit(Number(preset.dataset.timeLimit)));
    // The shared menu dismisses on Tab. Let keyboard users reach the editor first.
    preset.addEventListener('keydown', event => {
      if (event.key !== 'Tab' || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      input.focus();
    });
  }
  input.addEventListener('input', clearError);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      submitDuration();
    } else if (event.key === 'Tab' && event.shiftKey) {
      event.preventDefault();
      (menu.querySelector('[aria-checked="true"]') || presets[0]).focus();
    }
  });
  set.addEventListener('click', submitDuration);
  set.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !event.shiftKey) menu.close('programmatic', true);
  });
}
