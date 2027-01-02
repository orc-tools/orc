import { modelIsHidden, modelIsPinned, syncModelCatalog } from './model-catalog.js';
import { agentMarkHtml, modelGlyph } from './agent-marks.js';
import { announce, esc, showToast } from './core.js';
import { loadStyle } from './lazy-css.js';
import { ensureLaunchControls } from './secondary-screens.js';
import { deleteEvalsLineup, evalsLineupCount, evalsLineupSkipNotice, evalsLineupSummary, planEvalsLineup, readEvalsLineups, rememberLastEvalsLineup, renameEvalsLineup, saveEvalsLineup } from './evals-lineups.js';
import { cliCompatLaunchNotice, cliCompatStatus } from './cli-compat.js';
import { withLaunchHost, defaultsToFast, discoveredModels, claudeSignedIn, cloudHarness, codexSignedIn, enabledHarnesses, harnessEffortLevels, harnessFixedEffort, harnessFor, harnessRunsIn, knownHarness, localLaunch } from './harnesses.js';
import { currentLaunchPreset, launchPreset, launchPresetDetails, launchPresets, pickLaunchPreset, subscribeLaunchPresets } from './launch-presets.js';
import { accountChoices, ncAgentOptions, browserLaunchStorage, effortLabel, fastLabel, isFastChoice, launchEffortLevels, launchFastChoice, launchPermissionMode, launchTakesEffort, launchTakesFast, launchTakesPermissions, ncAgents, NC_DEFAULT_EFFORT, NC_EFFORT_OPTIONS, ncSavedAgent, ncSavedAgentAccount, ncSupportsUltra, normalizeAgentAccounts, permissionDefaultSkips, rememberAgentAccount, rememberLaunchAgent, parseTimeLimit, PERSISTENT_TIME_LIMITS, rememberTimeLimit, savedTimeLimit, timeLimitApplies, timeLimitName } from './launch-options.js';
import { DESIGN_DEFAULT_VARIATION, DESIGN_MAX_VARIANTS, DESIGN_MIN_VARIANTS, DESIGN_OFFERS, validDesignVariation } from './design-state.js';

const CODEX_DEFAULT = 'gpt-6.3-astra';
const LOCAL_MODELS = {
  claude: [
    ['claude-opus-5-6', 'Opus 5.6', 'Complex reasoning', 'opus'],
    ['claude-opus-5-5', 'Opus 5.5', 'Previous complex reasoning', 'opus'],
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
// The lead route those overrides were set over. They end when it changes, also
// when it changed while this page was closed.
const LEAD_ROUTE_KEY = 'orcComposerLeadRoute';
const leadRouteKey = lead => JSON.stringify([lead.agent, lead.model, lead.routeEffort, lead.routeFast]);
const encodeFast = speed => speed === 'ultrafast' ? speed : speed ? 'on' : 'off';
const decodeFast = saved => saved === 'ultrafast' ? saved : saved === 'on' ? true : saved === 'off' ? false : undefined;
const agentFastKey = agent => `orcNewConvFast:${agent}`;
const frontFastKey = route => `orcComposerFrontFast:${route}`;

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

// Whether the cloud harness takes this project's runs: `offered` when it is one
// of its picked projects, and `reason` when its GitHub app cannot reach the repo.
export function projectCloudAvailability(config, projects, projectRef) {
  const cloud = cloudHarness();
  if (!cloud) return { offered: false, reason: '' };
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
      reason = `${name} has no GitHub remote, so ${cloud.label} can’t reach it.`;
    } else if (!owners.some(allowed => String(allowed).toLowerCase() === String(owner).toLowerCase())) {
      reason = `The ${cloud.label} GitHub app isn’t installed on ${owner}.`;
    }
  }
  return { offered, reason };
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

export const EVALS_MIN_CANDIDATES = 2;
export const EVALS_MAX_CANDIDATES = 6;

// A Swarm profile and its lead model are separate choices, even on the same agent.
export const sameEvalsPick = (a, b) => a.preset || b.preset
  ? a.preset === b.preset : a.agent === b.agent && a.model === b.model;
export const matchesTrial = (row, pick) => sameEvalsPick(row, pick) && (!pick.effort || row.effort === pick.effort);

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
  const missing = EVALS_MIN_CANDIDATES - state.evalsCandidates.length;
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
  const instead = 'or pick a model to launch without Swarm.';
  if (!preset) return `${who}Swarm profiles have not loaded. Wait for them, ${instead}`;
  if (!route) return `${who}The ${preset.name} profile has no Orchestrator. Choose one in Swarm settings, ${instead}`;
  if (!usable) return `${who}The ${preset.name} profile’s Orchestrator cannot run here. Choose another in Swarm settings, ${instead}`;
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
export function createLaunchSelection({ storage = browserLaunchStorage, capabilities = {}, presetAgent, accounts = [], externalRuns = false, ownPreset = false, followProfile = false, presets = null } = {}) {
  const availablePresets = () => presets ?? launchPresets();
  const resolvePreset = id => launchPreset(id, availablePresets());
  const profileById = id => availablePresets().find(profile => profile.id === id);
  // The preset picked in this selection, when it keeps its own.
  let pickedHere = null;
  let restoredPreset = null;
  let pendingProfile = null;
  let followsDefault = false;
  // Leave the speed unset until this launch overrides the computer or browser preference.
  let agent, model, fast, orchestration = false;
  // Keep the chosen rows apart from the subset this project can show.
  // A launch clears task text from both panels, even the one out of view.
  let savedCandidates = [];
  let evals = false, candidates = [], candidateKeys = 0, synthesis = null;
  // Design draws 2..6 variants, and a package's start choice 1..6. `savedPicks`
  // holds how many each model draws, as the user left it; it is empty until
  // they choose, and then the composer's model draws them all. `designSolo` is
  // on without a project, where every variant needs the same model.
  let design = false, designLeast = DESIGN_MIN_VARIANTS, designSolo = false, designVariation = DESIGN_DEFAULT_VARIATION, savedPicks = [];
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
  // The leadRouteKey() the overrides belong to, or '' for an older saved one.
  let overriddenRoute = '';
  // `effortKept` marks an effort that came along from another start mode. It
  // lasts for this prompt only, here and in `frontOverrides`.
  const overrideLead = (key, value, remember, kept = false) => {
    if (led) overriddenRoute = leadRouteKey(led.want);
    leadOverrides = { ...leadOverrides, [key]: value, ...key === 'effort' && { effortKept: kept } };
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
  const read = key => { try { return storage?.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { storage?.setItem(key, value); } catch {} };
  // Keep a page copy when browser storage is unavailable.
  const unsavedSpeeds = new Map();
  const rememberFast = (key, speed) => {
    write(key, encodeFast(speed));
    if (decodeFast(read(key)) === speed) unsavedSpeeds.delete(key);
    else unsavedSpeeds.set(key, speed);
  };
  const readFast = key => unsavedSpeeds.get(key) ?? decodeFast(read(key));
  const savedFast = (target = agent) => defaultsToFast(target) || (readFast(agentFastKey(target)) ?? false);
  const selectedFast = () => launchFastChoice({ agent, model, fast: fast ?? savedFast() });
  const levelsFor = (agent, model) => launchEffortLevels(capabilities, agent, model);
  const ultraAvailable = () => ncSupportsUltra(capabilities, agent, model);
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
    if (pick) pick = { ...pick, ...localLaunch(pick) };
    if (!pick || !ncAgents(externalRuns).includes(pick.agent)) return null;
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
      fast: launchFastChoice({ agent: pick.agent, model: pickModel, fast: pick.fast ?? defaultsToFast(pick.agent) }),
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
    return base && { agent: base.agent, model: base.model, ...base.effort && { effort: base.effort }, fast: base.fast };
  };
  // The model that leads a Design run: the profile's design route when it has
  // one, else the composer's, at the effort and speed the composer shows for it.
  const composerDesignVariant = () => {
    const preset = presetActive() && composerPreset();
    const route = preset?.design || preset?.planner;
    const front = planMode === 'design' ? frontControlState() : route && { ...route, effort: route.effort || effort };
    return front && normalizeDesignVariant(front) || { ...current(), fast: selectedFast() };
  };
  const countDesigns = picks => picks.reduce((total, pick) => total + pick.count, 0);
  // One pick per model from a list of variants, each counted by its rows.
  // Rows an older Orc added to reach the least were never chosen.
  const picksFromVariants = rows => {
    const picks = [];
    for (const row of Array.isArray(rows) ? rows : []) {
      const variant = row?.filler !== true && normalizeDesignVariant(row);
      if (!variant) continue;
      const known = picks.find(pick => sameModel(pick, variant));
      if (known) known.count += 1;
      else picks.push({ agent: variant.agent, model: variant.model, count: 1 });
    }
    return picks;
  };
  const savedPicksFrom = draft => Array.isArray(draft.designPicks)
    ? draft.designPicks.filter(pick => Number.isInteger(pick?.count) && pick.count > 0 && normalizeDesignVariant(pick))
      .map(({ agent, model, count }) => ({ agent, model, count: Math.min(count, DESIGN_MAX_VARIANTS) }))
    : picksFromVariants(draft.designVariants);
  // Whether a pick can draw here: without a project, only the lead model can.
  const drawable = (pick, first = composerDesignVariant()) => Boolean(normalizeDesignVariant(pick)) && (!designSolo || sameModel(pick, first));
  // What this project can draw of the saved picks, within the least and most.
  const designPicks = () => {
    const first = composerDesignVariant();
    if (!first.agent) return [];
    let picks = savedPicks.filter(pick => drawable(pick, first));
    if (!picks.length) picks = [{ agent: first.agent, model: first.model, count: 0 }];
    const short = Math.max(0, designLeast - countDesigns(picks));
    let left = DESIGN_MAX_VARIANTS;
    return picks.map((pick, index) => {
      const count = Math.min(pick.count + (index ? 0 : short), left);
      left -= count;
      return { ...pick, count };
    }).filter(pick => pick.count);
  };
  const designModelName = ({ agent, model }) => knownLaunchModel(agent, model)?.[1] || model || harnessFor(agent)?.label || agent;
  const designMixedModels = () => {
    if (!design || evals) return false;
    const first = composerDesignVariant();
    return designPicks().some(pick => !sameModel(pick, first));
  };
  // The models the step shows: the picks, then the composer's, the starred
  // ones, one from each other agent, and the rest of the composer's agent.
  const designOffers = () => {
    const first = composerDesignVariant();
    const picks = designPicks();
    const offers = picks.map(({ agent, model }) => ({ agent, model }));
    const models = launchModels();
    const agents = ncAgents(false);
    const offer = (agent, model) => {
      if (offers.length >= DESIGN_OFFERS || offers.some(entry => sameModel(entry, { agent, model }))) return;
      if (modelIsHidden(agent, model) || !normalizeDesignVariant({ agent, model })) return;
      offers.push({ agent, model });
    };
    offer(first.agent, first.model);
    for (const agent of agents) for (const [model] of models[agent] || []) if (modelIsPinned(agent, model)) offer(agent, model);
    for (const agent of agents) {
      if (offers.some(entry => entry.agent === agent)) continue;
      const saved = read(`orcNewConvModel:${agent}`);
      offer(agent, (models[agent] || []).some(([model]) => model === saved) ? saved : models[agent]?.[0]?.[0]);
    }
    for (const [model] of models[first.agent] || []) offer(first.agent, model);
    return offers.map(entry => ({ ...entry, label: designModelName(entry),
      count: picks.find(pick => sameModel(pick, entry))?.count || 0 }));
  };
  // A lone pick that was the composer's model follows it to the next one.
  const followComposerDesign = (previous, next) => {
    if (previous && next.agent && savedPicks.length === 1 && sameModel(savedPicks[0], previous) && !sameModel(previous, next)) {
      savedPicks = [{ agent: next.agent, model: next.model, count: savedPicks[0].count }];
    }
  };
  // A lineup row's model as the picker names it, or as it read when kept.
  const lineupRowName = row => knownLaunchModel(row.agent, row.model)?.[1]
    || row.name || row.model || harnessFor(row.agent)?.label || row.agent;
  // A lineup row as a candidate, or null when this project does not offer it:
  // an agent not offered here, or a model no longer in the catalog. Its
  // effort and speed are clamped to what the model takes now.
  const lineupCandidate = row => {
    // normalizeCandidate reads only the fields a row has, so the kept name stays behind.
    const candidate = normalizeCandidate(row);
    return candidate && clampCandidateEffort(candidate);
  };
  // What the last lineup load said, for the box to show.
  let lineupLoad = null;
  const composerCandidate = () => ({ ...current(), fast: selectedFast(), orchestration: orchestrates(),
    ...presetActive() && composerPreset() && { preset: composerPreset().id } });
  // A profile without a usable lead keeps the row's model. The blocker says what it needs.
  const profileCandidate = (preset, fallback) => {
    const lead = leadSetup(resolvePreset(preset)?.lead);
    return { ...fallback, preset, orchestration: true,
      ...lead && { agent: lead.agent, model: lead.model, fast: lead.routeFast, ...lead.effort && { effort: lead.effort } } };
  };
  const candidateSetup = pick => {
    const composer = composerCandidate();
    if (sameEvalsPick(composer, pick)) return composer;
    return pick.preset ? profileCandidate(pick.preset, current()) : { ...pick, fast: savedFast(pick.agent) };
  };
  // Own prompts belong to the original row, even when its settings are repeated.
  const repeatCandidate = row => newCandidate({ ...row, prompt: undefined });
  // A row draws its controls from the same fields the composer's state has.
  const builderControls = candidate => {
    const takesEffort = launchTakesEffort(candidate);
    const fixed = takesEffort ? null : harnessFixedEffort(candidate.agent, candidate.model);
    return {
      ...candidate, takesEffort, fixedEffort: fixed?.effort || null,
      takesFast: launchTakesFast(candidate),
      takesOrchestration: harnessFor(candidate.agent)?.orchestration !== false,
      effortLevels: fixed ? fixed.effortLevels : levelsFor(candidate.agent, candidate.model),
      ultraAvailable: ncSupportsUltra(capabilities, candidate.agent, candidate.model),
    };
  };
  // A combined build follows the strongest original unless the user picks a
  // model. Neither choice inherits an own prompt or a Swarm profile.
  const synthesisPick = pick => {
    if (pick === 'best') return pick;
    const row = pick && normalizeCandidate({ agent: pick.agent, model: pick.model, effort: pick.effort, fast: false });
    return row ? { agent: row.agent, model: row.model, ...row.effort && { effort: row.effort } } : null;
  };
  const candidateRows = () => {
    const resolved = candidates.map(candidate => {
      const resolvedPreset = candidate.preset ? resolvePreset(candidate.preset) : null;
      const rowOrchestrates = Boolean(candidate.preset && harnessFor(candidate.agent)?.orchestration !== false
        && presetOrchestrates(resolvedPreset));
      return { ...candidate, fast: launchFastChoice(candidate), orchestration: rowOrchestrates, preset: candidate.preset ? resolvedPreset?.id || null : null };
    });
    return evalsCandidateLabels(resolved).map((label, index) => ({ ...builderControls(resolved[index]), label }));
  };
  // The lead route `preset` launches on, as a check for the blocker.
  const presetCheck = (preset, who) => presetBlocker(preset, preset?.lead, Boolean(preset?.lead && leadSetup(preset.lead)), who);
  const blocker = () => {
    if (!evals) {
      if (pendingProfile && !availablePresets().length) return presetCheck(null);
      if (!orchestration || !takesOrchestration()) return '';
      if (composerPreset()?.sleeping) return '';
      if (restoredPreset && availablePresets().length) return '';
      return presetCheck(composerPreset());
    }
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
    const sameFast = (route.fast ?? defaultsToFast(route.agent)) === (leadRoute?.fast ?? defaultsToFast(agent));
    if (sameTarget && sameEffort && sameFast) return null;
    const key = `${preset.id}:${planMode}:${route.agent}:${route.model}:${route.effort || ''}:${route.fast ?? ''}`;
    return { ...route, key };
  };
  const frontControlState = () => {
    const route = frontRoute();
    if (!route) return null;
    const override = frontOverrides.get(route.key) || {};
    const takesEffort = launchTakesEffort({ agent: route.agent, model: route.model });
    const fixed = takesEffort ? null : harnessFixedEffort(route.agent, route.model);
    const effortLevels = fixed ? fixed.effortLevels : levelsFor(route.agent, route.model);
    const ultra = ncSupportsUltra(capabilities, route.agent, route.model);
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
    const speed = override.fast ?? (defaultsToFast(route.agent)
      ? route.fast ?? true : readFast(frontFastKey(route.key)) ?? route.fast);
    const shownFast = launchFastChoice({ ...route, fast: speed });
    return {
      agent: route.agent,
      model: route.model,
      frontRoute: true,
      frontKey: route.key,
      defaultEffort,
      effort: shownEffort,
      effortKept: Boolean(override.effortKept),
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
  // The lead route as a setup this composer can launch, or null.
  const leadSetup = route => {
    if (!route || typeof route !== 'object') return null;
    const pick = normalizeCandidate({ agent: route.agent, model: route.model, effort: route.effort });
    if (!pick || harnessFor(pick.agent)?.orchestration === false) return null;
    return { ...pick, effort: route.effort ? pick.effort : undefined, routeEffort: route.effort || null,
      routeFast: launchFastChoice({ ...pick, fast: route.fast ?? defaultsToFast(pick.agent) }) };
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
    if (pendingProfile && availablePresets().length) {
      const profile = profileById(pendingProfile.preset);
      if (profile && !profile.sleeping) return selection.restore(pendingProfile);
      if (!profile) pendingProfile = null;
    }
    if (followProfile && orchestration && pickedHere) {
      const profile = profileById(pickedHere);
      if (!profile || profile.sleeping) {
        if (profile || !availablePresets().length) {
          pendingProfile = { ...setup(), fast: selectedFast(), account: accountFor(), preset: pickedHere };
        }
        led = null;
        orchestration = false;
      }
    }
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
    if (overriddenRoute !== leadRouteKey(want)) leadOverrides = ownLeadOverrides = {};
    const from = setup();
    if (want.agent !== agent) {
      agent = want.agent;
      fast = undefined;
    }
    model = want.model;
    const defaultFast = !followProfile && route.fast === undefined ? fast ?? savedFast() : want.routeFast;
    if (defaultsToFast(agent)) {
      delete ownLeadOverrides.fast;
      delete leadOverrides.fast;
    }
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
      agent, model, effort, effortKept: isLed() && Boolean(leadOverrides.effortKept), ultraAvailable: ultraAvailable(),
      effortLevels: fixed ? fixed.effortLevels : levelsFor(agent, model),
      takesEffort,
      fixedEffort: fixed?.effort || null,
      takesFast: launchTakesFast({ agent }),
      effortNotice: takesEffort ? '' : harnessFor(agent)?.effortNotice || '',
      blocker: blocker(),
      fast: !evals && selectedFast(),
      orchestration: orchestrates(), evals,
      design: Boolean(design && !evals),
      designLeast,
      designSolo,
      designVariation,
      designOffers: design && !evals ? designOffers() : [],
      designTotal: design && !evals ? countDesigns(designPicks()) : 0,
      // The preset the model picker shows as chosen, while Orchestrate is on.
      preset: selection.selectedPreset,
      led: isLed(),
      leadRoute: isLed() ? leadRouteKey(led.want) : null,
      evalsCandidates: candidateRows(),
      synthesis: synthesis && synthesis !== 'best' ? builderControls(synthesis) : synthesis,
      account: accountFor(agent),
      accounts: [...accountsFor(agent)],
      claudeAccount: agent === 'claude' ? accountFor('claude') : accountFor('claude'),
      claudeAccounts: [...accountsFor('claude')],
    };
  };
  // An agent that signed out or was turned off hands over to the saved one.
  function settle() {
    if (ncAgents(externalRuns).includes(agent)) return;
    led = null;
    restoredPreset = null;
    restoreAgent(ncSavedAgent(storage, externalRuns), true);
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
    if (!followsDefault || !agent || led) return false;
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
      fast = undefined;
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
      fast = undefined;
      restoreEffort(legacy?.effort ?? savedEffort);
    } else if (force) restoreEffort();
  }
  const restoredCandidates = () => savedCandidates.map(newCandidate).filter(Boolean);
  const restoreRows = () => { candidates = evals ? restoredCandidates() : []; };
  const withoutKeys = rows => rows.map(({ key, ...row }) => row);
  const saveDraft = () => {
    if (!draftRestored) return;
    const orchestrate = ownOrchestration ? 'on' : 'off';
    if (orchestrate !== (read(ORCHESTRATE_KEY) || 'off')) write(ORCHESTRATE_KEY, orchestrate);
    const ownEffort = (ownOrchestration && ownLeadOverrides.effort) || '';
    if (ownEffort !== (read(LEAD_EFFORT_KEY) || '')) write(LEAD_EFFORT_KEY, ownEffort);
    const ownFast = ownOrchestration && isFastChoice(ownLeadOverrides.fast) ? encodeFast(ownLeadOverrides.fast) : '';
    if (ownFast !== (read(LEAD_FAST_KEY) || '')) write(LEAD_FAST_KEY, ownFast);
    const ownRoute = ownEffort || ownFast ? overriddenRoute : '';
    if (ownRoute !== (read(LEAD_ROUTE_KEY) || '')) write(LEAD_ROUTE_KEY, ownRoute);
    const draft = {
      ...evals && { evals: true },
      ...synthesis && { synthesis },
      ...savedCandidates.length && { candidates: savedCandidates },
      ...(savedPicks.length || designVariation !== DESIGN_DEFAULT_VARIATION) && { designVariation },
      ...savedPicks.length && { designPicks: savedPicks },
    };
    const next = Object.keys(draft).length ? JSON.stringify(draft) : '';
    if (next !== (read(DRAFT_OPTIONS_KEY) || '')) write(DRAFT_OPTIONS_KEY, next);
  };
  const restoreDraft = () => {
    let draft = null;
    try { draft = JSON.parse(read(DRAFT_OPTIONS_KEY)); } catch {}
    if (draft && typeof draft === 'object') {
      evals = draft.evals === true;
      synthesis = synthesisPick(draft.synthesis);
      designVariation = validDesignVariation(draft.designVariation);
      if (Array.isArray(draft.candidates)) {
        savedCandidates = draft.candidates.map(normalizeCandidate).filter(Boolean).slice(0, EVALS_MAX_CANDIDATES);
      }
      savedPicks = savedPicksFrom(draft);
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
      const savedSpeed = decodeFast(read(LEAD_FAST_KEY));
      if (isFastChoice(savedSpeed)) overrideLead('fast', savedSpeed, true);
      overriddenRoute = read(LEAD_ROUTE_KEY) || '';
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
    // Forget the draft's temporary account and route, including a choice
    // made on the same agent. Picks made by hand are already in storage.
    reset() {
      selectedAccounts = {};
      frontOverrides.clear();
      led = restoredPreset = pendingProfile = null;
      leadOverrides = ownLeadOverrides;
      orchestration = ownOrchestration;
      restoreAgent(null);
      return selection.open();
    },
    accepted() {
      // The run started on an effort kept from another mode, so an older one
      // saved for the lead is over too: the next prompt starts at the route's.
      if (leadOverrides.effortKept) ownLeadOverrides = { ...ownLeadOverrides, effort: null };
      for (const override of frontOverrides.values()) {
        if (override.effortKept) delete override.effort;
        delete override.effortKept;
        delete override.fast;
      }
      leadOverrides = ownLeadOverrides;
      if (isLed()) {
        effort = effortControlState(leadOverrides.effort || led.effort, ultraAvailable(), levelsFor(agent, model)).value;
        fast = leadOverrides.fast ?? led.fast;
      } else fast = undefined;
      // Use last lineup tracks launches independently of subsequent edits.
      if (evals && candidates.length) rememberLastEvalsLineup(storage, candidates, lineupRowName, synthesis);
      synthesis = null;
      evals = false;
      savedCandidates = savedCandidates.map(({ prompt, ...row }) =>
        defaultsToFast(row.agent) ? { ...row, fast: true } : row);
      restoreRows();
      saveDraft();
      return snapshot();
    },
    setDesign(active, { least = DESIGN_MIN_VARIANTS, solo = false } = {}) {
      design = Boolean(active);
      designLeast = least;
      designSolo = solo;
      return snapshot();
    },
    setDesignVariation(level) {
      designVariation = validDesignVariation(level);
      return snapshot();
    },
    // How many designs one model draws. The total stays within the least and
    // most, and picks this project cannot show are kept for the next one.
    setDesignCount(pick, count) {
      const variant = normalizeDesignVariant(pick);
      if (!variant || !drawable(variant)) return snapshot();
      const shown = designPicks();
      const known = shown.some(entry => sameModel(entry, variant));
      const others = countDesigns(shown.filter(entry => !sameModel(entry, variant)));
      const next = Math.max(designLeast - others, 0, Math.min(count, DESIGN_MAX_VARIANTS - others));
      const away = savedPicks.filter(entry => !drawable(entry));
      const edited = known ? shown : [...shown, { agent: variant.agent, model: variant.model, count: 0 }];
      savedPicks = [...edited.map(entry => sameModel(entry, variant) ? { ...entry, count: next } : entry).filter(entry => entry.count), ...away];
      return snapshot();
    },
    // Preview the same defaults and supported levels as the candidate editor.
    trialEfforts(pick) {
      const candidate = normalizeCandidate(candidateSetup(pick));
      if (!candidate || !launchTakesEffort(candidate)) return null;
      const { effort, ultraAvailable, effortLevels } = builderControls(candidate);
      return effortControlState(effort, ultraAvailable, effortLevels);
    },
    // Apply the picker in one edit. Keep each surviving row's key, prompt and
    // settings, including repeats that the user has tuned separately.
    setCandidates(picks) {
      if (picks.length < EVALS_MIN_CANDIDATES || picks.length > EVALS_MAX_CANDIDATES) return;
      const remaining = [...candidates], rows = [];
      for (const pick of picks) {
        // A vanished profile must not silently become the default profile.
        if (pick.preset && !availablePresets().some(profile => profile.id === pick.preset && !profile.sleeping)) return;
        const matches = row => matchesTrial(row, pick);
        const at = remaining.findIndex(matches);
        if (at >= 0) {
          rows.push(...remaining.splice(at, 1));
          continue;
        }
        const previous = rows.findLast(matches);
        const next = previous ? repeatCandidate(previous)
          : newCandidate({ ...candidateSetup(pick), ...pick.effort && { effort: pick.effort } });
        if (!next || !matchesTrial(next, pick)) return;
        rows.push(next);
      }
      candidates = rows;
      evals = true;
    },
    // A new row copies the last one, so the next step is changing what differs.
    addCandidate() {
      if (candidates.length >= EVALS_MAX_CANDIDATES) return snapshot();
      const next = candidates.length ? repeatCandidate(candidates.at(-1)) : newCandidate(composerCandidate());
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
      let edited = { ...candidate, ...rest };
      if (change.agent && change.agent !== candidate.agent && !isFastChoice(change.fast)) {
        edited.fast = defaultsToFast(change.agent);
      }
      if (typeof presetId === 'string') {
        edited = profileCandidate(presetId, edited);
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
    setSynthesis(pick) {
      synthesis = synthesisPick(pick);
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
      synthesis = synthesisPick(lineup.synthesis);
      if (lineup.synthesis && !synthesis) {
        lineupLoad.notice = [lineupLoad.notice, 'The combined model is unavailable. Choose another to combine ideas.'].filter(Boolean).join(' ');
      }
      evals = true;
      return snapshot();
    },
    // The Lineups menu: the last lineup and the saved ones, each with the
    // summary and count it shows, and whether these rows can be saved.
    get lineups() {
      const { last, saved } = readEvalsLineups(storage);
      const describe = ({ candidates: rows, synthesis }) => ({
        summary: evalsLineupSummary(rows, lineupRowName, effortLabel),
        count: evalsLineupCount(rows) + (synthesis ? ' + combined' : ''),
      });
      return {
        last: last && describe(last),
        saved: saved.map(entry => ({ id: entry.id, name: entry.name, ...describe(entry) })),
        canSave: evals && candidates.length >= 2,
      };
    },
    get lineupLoad() { return lineupLoad; },
    saveLineup(name) {
      return evals && candidates.length >= 2 ? saveEvalsLineup(storage, name, candidates, lineupRowName, synthesis) : null;
    },
    renameLineup: (id, name) => renameEvalsLineup(storage, id, name),
    deleteLineup: id => deleteEvalsLineup(storage, id),
    removeCandidate(index) {
      candidates = candidates.filter((_, at) => at !== index);
      if (!candidates.length) return selection.choose({ evals: false });
      return snapshot();
    },
    restore(options = {}) {
      // The settings are the lead's. In Plan or Design mode choose() would set
      // the planner's or designer's controls instead.
      const shownMode = planMode;
      planMode = '';
      if (options.agent) options = { ...options, ...localLaunch(options) };
      let pending = null;
      if (followProfile && options.preset) {
        // A new run must launch on the current lead. Never substitute the
        // first available profile for a missing one.
        const profile = profileById(options.preset);
        if (profile && !profile.sleeping) {
          selection.choose({ preset: profile.id }, { remember: false });
          const savedAccount = agent === 'claude' ? options.claudeAccount || options.account : options.account;
          const account = options.agent === agent ? savedAccount : null;
          options = sameModel(options, setup()) ? {
            ...options.effort && { effort: options.effort }, fast: options.fast, account,
          } : { account };
        } else {
          if (profile || !availablePresets().length) pending = options;
          options = { ...options, preset: undefined, orchestration: false };
        }
      }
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
        const picks = picksFromVariants(options.design.variants);
        savedPicks = [...picks, ...savedPicks.filter(entry => !drawable(entry) && !picks.some(pick => sameModel(pick, entry)))];
      }
      pendingProfile = pending;
      planMode = shownMode;
      return snapshot();
    },
    // Reads the preset's lead route again, when the presets or the composer
    // change under a launch that has Orchestrate on.
    lead() {
      syncLead();
      return snapshot();
    },
    choose(choice, { remember = true, kept = false } = {}) {
      if (pendingProfile) {
        if (choice.agent || choice.model || choice.preset || 'orchestration' in choice) pendingProfile = null;
        else pendingProfile = { ...pendingProfile, ...choice, ...choice.account && { claudeAccount: undefined } };
      }
      // A preset from the model picker: Orchestrate on, on that preset's lead.
      // The lead's own agent is the one that orchestrates, so the model the
      // composer had does not decide whether it can.
      if (typeof choice.preset === 'string') {
        if (evals) return snapshot();
        const samePreset = isLed() && composerPreset()?.id === choice.preset;
        restoredPreset = null;
        frontOverrides.clear();
        if (ownPreset || presets) pickedHere = choice.preset;
        else pickLaunchPreset(choice.preset);
        orchestration = true;
        if (remember) ownOrchestration = true;
        if (!samePreset) leadOverrides = ownLeadOverrides = {};
        syncLead();
        return snapshot();
      }
      if (typeof choice.evals === 'boolean') {
        // Leaving Evals hands back the saved Fast choice it was hiding.
        if (evals && !choice.evals) {
          fast = isLed() ? leadOverrides.fast ?? led.fast : undefined;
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
          if (defaultsToFast(front.agent)) remember = false;
          if (remember) rememberFast(frontFastKey(front.frontKey), nextFast);
          frontOverrides.set(front.frontKey, { ...frontOverrides.get(front.frontKey), fast: remember ? undefined : nextFast });
          return snapshot();
        }
        if (!launchTakesFast({ agent })) return snapshot();
        fast = launchFastChoice({ agent, model, fast: choice.fast });
        if (defaultsToFast(agent)) remember = false;
        if (isLed()) overrideLead('fast', fast === led.fast ? null : fast, remember);
        else if (remember) {
          rememberFast(agentFastKey(agent), fast);
          fast = undefined;
        }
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
        frontOverrides.set(front.frontKey, { ...frontOverrides.get(front.frontKey), effort: choice.effort, effortKept: kept });
      } else if (launchTakesEffort({ agent, model }) && effortControlState(effort, ultraAvailable(), levelsFor(agent, model)).options.some(([key]) => key === choice.effort)) {
        // The slider moves the lead's effort for this preset, or the model's own.
        // Restoring a failed launch at the effort shown keeps its mark.
        const stillKept = !remember && effort === choice.effort && leadOverrides.effortKept;
        effort = choice.effort;
        if (isLed()) {
          overrideLead('effort', effort === led.effort ? null : effort, remember, kept || stillKept);
        } else if (remember) write(`orcNewConvEffort:${agent}:${model}`, effort);
      }
      return snapshot();
    },
    snapshot,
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
      if (evals) {
        candidates = candidates.filter(candidate => offered.has(candidate.agent));
        if (!candidates.length) evals = false;
      }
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
      return snapshot();
    },
    get value() {
      return { ...current(), fast: !evals && selectedFast() };
    },
    // `keepEffort` is for a mode the user picked: the effort on screen stays
    // while the model does. Other changes show each mode's own effort.
    setPlanMode(mode, { keepEffort = false } = {}) {
      const next = mode === 'design' || mode === 'plan' ? mode : '';
      if (next === planMode) return snapshot();
      const before = selection.controlState;
      planMode = next;
      const now = selection.controlState;
      if (keepEffort && !evals && before.takesEffort && sameModel(before, now) && before.effort !== now.effort) {
        return selection.choose({ effort: before.effort }, { remember: false, kept: true });
      }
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
    get blocker() { return blocker(); },
    // The composer's choices in the shape restore() takes back.
    get settings() {
      return {
        agent, model, ...launchTakesEffort({ agent, model }) && { effort }, fast: selectedFast(),
        orchestration: orchestrates(), ...presetActive() && selection.selectedPreset && { preset: selection.selectedPreset },
      };
    },
    get orchestration() { return orchestrates(); },
    get pendingPreset() { return pendingProfile?.preset; },
    get selectedPreset() { return presetActive() ? composerPreset()?.id || null : null; },
    // The preset a launch names, or null for the package's first. Only a
    // choice of presets is named, as a launch naming none gets the first.
    get orchestrationPreset() {
      return orchestrates() && (presets || availablePresets().length > 1) ? selection.selectedPreset : null;
    },
    get evals() { return evals; },
    get design() { return Boolean(design && !evals); },
    get designVariation() { return designVariation; },
    get designTotal() { return countDesigns(designPicks()); },
    get designMixedModels() { return designMixedModels(); },
    get designConfig() {
      if (!design || evals) return null;
      const first = composerDesignVariant();
      return {
        variation: designVariation,
        // The composer's own model keeps its speed. Any other runs at the
        // effort last used with it.
        variants: designPicks().flatMap(({ count, ...pick }) => {
          const variant = sameModel(pick, first) ? first
            : normalizeDesignVariant({ ...pick, fast: sameModel(pick, setup()) ? selectedFast() : defaultsToFast(pick.agent) });
          return Array.from({ length: count }, () => ({ ...variant, variation: designVariation, label: designModelName(pick) }));
        }),
      };
    },
    get evalsSetup() {
      const builder = synthesis && synthesis !== 'best' ? { ...synthesis, label: launchSettingsLabel({ ...synthesis, fast: false }) } : synthesis;
      return { candidates: selection.evalsCandidates, ...builder && { synthesis: builder } };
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
  for (const name of ['open', 'reset', 'restore', 'choose', 'lead', 'setCandidates', 'addCandidate', 'updateCandidate', 'removeCandidate', 'setSynthesis', 'loadLineup', 'setDesign', 'setDesignVariation', 'setDesignCount']) {
    const run = selection[name];
    selection[name] = (...args) => {
      const previousCandidates = candidates;
      depth += 1;
      try { run(...args); } finally { depth -= 1; }
      if (!depth) {
        settle();
        const designRoute = composerDesignVariant();
        if (['choose', 'lead'].includes(name)) followComposerDesign(lastDesignRoute, designRoute);
        lastDesignRoute = designRoute;
        // Showing a panel or filtering rows for a project is not an edit.
        if (previousCandidates !== candidates && (name !== 'choose' || !savedCandidates.length)) {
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

// What a prompt box's launch controls are set to, for the model picker's pill
// to name. `controls` is the state those controls draw.
export function launchSetup(controls, { evals = false, skipsPermissions = false, timeLimit = 0, cloud = '', names = {} } = {}) {
  const account = controls.accounts?.length > 1 ? controls.account || controls.accounts[0] : '';
  return {
    effort: (controls.takesEffort ? controls.effort : controls.fixedEffort) || '',
    fast: Boolean(controls.takesFast && !evals) && controls.fast,
    skipsPermissions,
    timeLimit: timeLimitApplies({ ...controls, evals }) ? timeLimit : 0,
    cloud,
    account: account && (names[account] || account),
  };
}

// Another computer's launch options (loadDestination in linked-launch.js) as the
// globals the launch helpers read, with its presets.
export const launchHostOf = options => ({
  ...options.globals, presets: [...(options.presets || [])],
  ORC_CLAUDE_SIGNED_IN: options.agents.includes('claude'),
  ORC_CODEX_SIGNED_IN: options.agents.includes('codex'),
});

// A launch selection whose every read and edit happens on `host`, so no setting
// or sign-in of this window changes.
export function selectionOnHost(host, options) {
  const onHost = read => withLaunchHost(host, read);
  return new Proxy(onHost(() => createLaunchSelection({ ...options, presets: host.presets })), {
    get(target, key) {
      const value = onHost(() => target[key]);
      return typeof value === 'function' ? (...args) => onHost(() => value.apply(target, args)) : value;
    },
  });
}

// What the model picker lists for `host`. Call it inside withLaunchHost.
export const hostCatalogue = host => ({ options: ncAgentOptions(), models: launchModels(), presets: host.presets });

// `host`'s preset as a launch there sends it, or null.
export function hostPresetSnapshot(host, id) {
  const preset = host.presets.find(entry => entry.id === id);
  if (!preset?.routes) return null;
  return { id: preset.id, name: preset.name, ...(preset.icon ? { icon: structuredClone(preset.icon) } : {}), routes: structuredClone(preset.routes) };
}

export function mountLaunchSelection(root, { capabilities = {}, presetAgent, accounts = [], accountNames = {}, loadEvalsCandidates = () => import('./evals-candidates.js'), loadDesignStep = () => import('./design-step.js') } = {}) {
  let namesByAgent = accountNames && typeof accountNames === 'object' ? accountNames : {};
  const local = createLaunchSelection({ capabilities, presetAgent, accounts, externalRuns: true });
  let selection = local;
  let destination;
  let destinationReview = [];
  // Keep the requested level separate from a destination's temporary fallback.
  // A planner or designer can share a model with the lead but has its own slider.
  const carriedEfforts = new Map();
  let restoredEffort = false;
  function effortKey(controls) {
    // An effort set over one lead route does not follow the preset to another.
    return controls.frontKey || JSON.stringify([controls.agent, controls.model, controls.preset, controls.leadRoute]);
  }
  function captureEffort(edited = false) {
    const controls = selection.controlState;
    const key = effortKey(controls);
    if (controls.takesEffort && (edited || !carriedEfforts.has(key))) carriedEfforts.set(key, { effort: controls.effort, kept: controls.effortKept });
  }
  function applyEffort(state, review = false, onUnavailable) {
    if (!carriedEfforts.size) return state;
    const controls = selection.controlState;
    const { effort: requested, kept } = carriedEfforts.get(effortKey(controls)) || {};
    if (!requested || !controls.takesEffort) return state;
    const { value } = effortControlState(requested, controls.ultraAvailable, controls.effortLevels);
    if (value !== requested) {
      if (review) destinationReview.push('effort');
      onUnavailable?.();
    }
    if (review && !controls.frontRoute && value === requested) restoredEffort = true;
    return value === controls.effort ? state : selection.choose({ effort: value }, { remember: false, kept });
  }
  let storage = browserLaunchStorage;
  let localPermissions;
  const onHost = read => destination ? withLaunchHost(destination, read) : read();
  const picker = root.querySelector('#nc-model');
  picker.trialEfforts = pick => selection.trialEfforts(pick);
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
  const evalsPanel = root.querySelector('#nc-evals-panel');
  const composerBox = root.querySelector('.newconv-prompt');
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
    combine: pick => editCandidates(selection.setSynthesis(pick)),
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
  let designStep = null, designStepLoading = null;
  function ensureDesignStep() {
    if (!composerBox || designStep) return Promise.resolve(designStep);
    return (designStepLoading ??= Promise.all([
      loadDesignStep(), ensureLaunchControls(), loadStyle('/design-step.css'),
    ]).then(([mod]) => {
      designStep = mod.mountDesignStep(composerBox, {
        setVariation: level => editCandidates(selection.setDesignVariation(level)),
        setCount: (pick, count) => editCandidates(selection.setDesignCount(pick, count)),
        startFocus: () => root.querySelector('#nc-send').focus(),
      });
      if (latestState) designStep.render(latestState);
      return designStep;
    }).catch(error => {
      designStepLoading = null;
      throw error;
    }));
  }
  function renderDesign(state) {
    if (designStep) designStep.render(state);
    else if (state.design) ensureDesignStep().catch(() => {});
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
    if (destination) state = { ...state, catalogue: hostCatalogue(destination) };
    picker.selection = { ...state, externalRuns: !destination };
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
    cloudToggle.hidden = cloudToggle.closest('.newconv-field').hidden = !external?.cloudLabel;
    if (external) {
      syncExternalCloud(external);
      cloudToggle.checked = takesExternalCloud(harness);
      cloudToggle.unavailable = '';
    }
    effortNotice.textContent = controls.effortNotice;
    effortNotice.hidden = !controls.effortNotice;
    renderCliNotice(controls);
    renderEvals(state);
    renderDesign(state);
    accountToggle.agent = controls.agent;
    accountToggle.names = namesByAgent?.[controls.agent] || {};
    accountToggle.accounts = controls.accounts;
    accountToggle.value = controls.account;
    accountToggle.closest('.newconv-field').hidden = controls.accounts.length < 2;
    renderTimeLimit({ ...controls, evals: state.evals });
    syncSetup();
    return state;
  }
  function syncSetup() {
    onHost(() => {
      const controls = selection.controlState, { agent } = selection.value;
      const cloudLabel = !destination && harnessFor(agent)?.externalRun?.cloudLabel;
      picker.setup = launchSetup(controls, {
        evals: selection.evals,
        skipsPermissions: launchTakesPermissions(agent, destination) && skipPermissions,
        timeLimit: savedTimeLimit(controls.model, storage),
        cloud: cloudLabel && cloudToggle.checked ? cloudLabel : '',
        names: namesByAgent?.[controls.agent],
      });
    });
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
  function setEvals(active) {
    editCandidates(selection.choose({ evals: active }));
    pendingEvalsFocus = active && !evalsRows;
    if (active && evalsRows) evalsRows.focusAdd();
  }
  picker.addEventListener('change', event => {
    // The controls in the picker's foot say their own changes through it.
    if (event.target !== picker) return;
    const { agent, model, preset, candidates, editRows } = picker.choice;
    if (editRows) return setEvals(true);
    if (candidates) {
      const state = selection.setCandidates(candidates);
      if (state.evalsCandidates.length !== candidates.length || !state.evalsCandidates.every((row, i) => matchesTrial(row, candidates[i]))) {
        showToast('A model, profile or effort is no longer available. Choose the candidates again.');
        return;
      }
      render(state);
      evalsRows?.clearNote();
      announce(`Evals set up with ${candidates.length} candidates. The composer model is the judge.`);
      return;
    }
    carriedEfforts.clear();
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
    render(selection.choose({ agent }));
    if (model) render(selection.choose({ model }));
  });
  syncModelCatalog().then(() => {
    const updated = selection.catalogReady();
    if (updated) render(updated);
  });
  cloudToggle.addEventListener('change', () => {
    externalCloud.set(externalCloudKey(selection.value.agent), cloudToggle.checked);
    syncSetup();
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
  permissionToggle?.addEventListener('change', () => { skipPermissions = permissionToggle.checked; syncSetup(); });
  accountToggle.addEventListener('change', () => render(selection.choose({ account: accountToggle.value })));
  if (timeLimitMenu) {
    bindTimeLimitMenu(timeLimitMenu, {
      hours: () => savedTimeLimit(selection.controlState.model, storage),
      choose: hours => {
        if (!rememberTimeLimit(selection.controlState.model, hours, storage)) return false;
        renderTimeLimit({ ...selection.controlState, evals: selection.evals });
        syncSetup();
        return true;
      },
    });
  }
  // Native range input updates the live value during a drag; change saves it.
  function editEffort(remember) {
    const state = selection.choose({ effort: slider.value }, { remember });
    if (carriedEfforts.size || destination) captureEffort(true);
    render(state);
  }
  slider.addEventListener('input', () => editEffort(false));
  slider.addEventListener('change', () => editEffort(true));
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
        // Keep an inherited speed unset, as on the local route. Materialising
        // the host default changes the planner key and loses its effort.
        ...(route.fast !== undefined && { fast: launchFastChoice({ agent: route.provider, model: route.model, fast: route.fast }) }),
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
    const reviewerChoice = toChoice(honoredRoutes.review);
    const workers = DESTINATION_TASK_JOBS.filter(job => job !== 'implementation' && job !== 'review' && honoredRoutes[job]).length;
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
        ...(reviewerChoice ? { reviewer: reviewerChoice } : {}),
        orchestrates: workers > 0 || Boolean(implementerChoice || reviewerChoice),
        workers,
        routes: honoredRoutes,
        carried: true,
      },
    };
  };
  return {
    setDestination(data, choice, carriedPreset = null) {
      if (!destination && !data) return;
      restoredEffort = false;
      // A reloaded draft asks for its own effort, not the one shown until now.
      const savedEffort = data && choice.effort !== selection.value.effort ? choice.effort : null;
      captureEffort();
      const activePlanMode = selection.planMode;
      destinationReview = [];
      let draft;
      try { draft = data && storage.getItem(DRAFT_OPTIONS_KEY); } catch {}
      if (!destination) localPermissions = skipPermissions;
      destination = data ? launchHostOf(data) : undefined;
      selection = local;
      storage = browserLaunchStorage;
      skipPermissions = localPermissions;
      if (!data) {
        // Preset changes went to the destination's selection until now.
        local.lead();
        return render(applyEffort(local.setPlanMode(activePlanMode), true));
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
      selection = selectionOnHost(destination, { storage, capabilities, accounts: data.agentAccounts });
      if (choice.timeLimitHours) rememberTimeLimit(choice.model, choice.timeLimitHours, storage);
      const compatible = carried?.leadOffered
        ? carried.preset
        : destination.presets.find(preset => preset.id === choice.preset
          && preset.lead?.agent === choice.agent && preset.lead.model === choice.model);
      if (compatible && !carried?.leadOffered && compatible.routes) {
        const evaluated = onHost(() => buildDestinationPreset({ id: compatible.id, name: compatible.name, routes: compatible.routes }, data));
        if (evaluated) destinationReview = evaluated.unsupported;
      }
      const restored = selection.restore({ ...choice, fast: choice.fast || onHost(() => defaultsToFast(choice.agent)),
        preset: compatible?.id, orchestration: Boolean(compatible) });
      if (savedEffort) carriedEfforts.set(effortKey(restored), { effort: savedEffort });
      // Restore the lead's effort and speed before switching into Plan or Design
      // mode so lead settings never overwrite the planner/design route's controls.
      return render(applyEffort(activePlanMode ? selection.setPlanMode(activePlanMode) : restored, true));
    },
    get destinationReview() { return [...destinationReview]; },
    get restoredEffort() { return restoredEffort; },
    // Use the destination's signed-in agents and catalogue, just like the
    // picker. A spoken choice must never opt into an external action.
    get offeredModels() {
      return onHost(() => {
        const models = launchModels();
        return ncAgentOptions().flatMap(([agent, provider]) => (models[agent] || [])
          .filter(([model]) => !modelIsHidden(agent, model))
          .map(([model, label]) => ({ agent, provider, model, label })));
      });
    },
    chooseForDraft(choice) {
      if (choice.agent) {
        carriedEfforts.clear();
        selection.choose({ agent: choice.agent }, { remember: false });
      }
      const state = selection.choose(choice.model ? { model: choice.model } : choice, { remember: false });
      if (choice.effort && destination) captureEffort(true);
      return render(state);
    },
    clearDraftChoices() {
      carriedEfforts.clear();
      return render(selection.reset());
    },
    get presetSnapshot() {
      const id = selection.selectedPreset;
      if (!id) return null;
      return destination ? hostPresetSnapshot(destination, id) : launchPresetDetails(id);
    },
    open: presetAgent => {
      skipPermissions = permissionDefaultSkips(destination);
      selection.open(presetAgent);
      return render(applyEffort(selection.lead()));
    },
    accepted: () => {
      for (const [key, { kept }] of carriedEfforts) if (kept) carriedEfforts.delete(key);
      return render(applyEffort(selection.accepted()));
    },
    upgrade: ({ model, effort }) => {
      carriedEfforts.clear();
      selection.choose({ model });
      if (effort) selection.choose({ effort });
      render(selection.snapshot());
    },
    restore: options => {
      carriedEfforts.clear();
      return render(selection.restore(options));
    },
    get settings() { return selection.settings; },
    get orchestration() { return selection.orchestration; },
    get selectedPreset() { return selection.selectedPreset; },
    // The picked preset, or null for the package's first.
    get orchestrationPreset() { return selection.orchestrationPreset; },
    get evals() { return selection.evals; },
    setEvals,
    get evalsCandidates() { return selection.evalsCandidates; },
    get evalsSetup() { return selection.evalsSetup; },
    get design() { return selection.design; },
    get designVariation() { return selection.designVariation; },
    get designTotal() { return selection.designTotal; },
    get designMixedModels() { return selection.designMixedModels; },
    get designConfig() { return selection.designConfig; },
    setDesign: (active, options) => {
      const before = selection.snapshot();
      const next = selection.setDesign(active, options);
      if (before.design !== next.design || before.designLeast !== next.designLeast || before.designSolo !== next.designSolo) render(next);
      return next;
    },
    // The step that takes the text box's place and asks what to compare.
    get designOpen() { return Boolean(designStep?.asking); },
    loadDesignStep: ensureDesignStep,
    setDesignBrief: brief => designStep.setBrief(brief),
    openDesignStep: (brief, back) => {
      designStep.open(brief, back);
      root.toggleAttribute('data-design', true);
      render(selection.snapshot());
    },
    closeDesignStep: () => {
      designStep?.close();
      root.toggleAttribute('data-design', false);
    },
    setPlanMode: (mode, onUnavailable, { keepEffort = false } = {}) => {
      const before = selection.planMode;
      const carries = Boolean(destination || carriedEfforts.size);
      if (before !== mode && carries) captureEffort();
      const next = selection.setPlanMode(mode, { keepEffort });
      if (before === selection.planMode) return next;
      // The effort just kept replaces the one this mode carried before.
      if (carries && selection.controlState.effortKept) captureEffort(true);
      return render(applyEffort(next, false, onUnavailable));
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
    // The start menu sets the cloud switch for each action, and the pill follows.
    setCloud(on, unavailable) {
      cloudToggle.checked = on;
      cloudToggle.unavailable = unavailable;
      syncSetup();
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

// The effort slider beside a prompt box's model picker.
export const effortFieldHtml = (id = '') => `<div class="newconv-field nc-startbar-effort"><orc-effort-slider orc${id && ` id="${id}"`}></orc-effort-slider></div>`;

// The account a run is paid from, as a menu that names every account.
export const accountMenuHtml = () => `<orc-menu class="nc-account-menu" data-flag="account" label="Account" size="compact">
  <span slot="trigger" class="nc-account-mark" aria-hidden="true"></span>
  <span slot="trigger" class="nc-account-label"></span>
</orc-menu>`;

export function drawAccountMenu(menu, { agent, accounts, account, names }) {
  const choices = accountChoices(accounts, names, agent);
  // Redrawing the rows of an open menu would drop its focus.
  const drawn = JSON.stringify([agent, account, choices]);
  if (menu.dataset.drawn === drawn) return;
  menu.dataset.drawn = drawn;
  const current = choices.find(choice => choice.account === account) || choices[0];
  menu.querySelector('.nc-account-mark').innerHTML = agentMarkHtml(agent);
  menu.querySelector('.nc-account-label').textContent = current.name || current.label;
  menu.setAttribute('trigger-label', `Account: ${current.label}`);
  menu.querySelectorAll('[data-account-choice]').forEach(item => item.remove());
  menu.insertAdjacentHTML('beforeend', choices.map(choice =>
    `<button type="button" role="menuitemradio" aria-checked="${choice === current}" data-account-choice="${esc(choice.account)}">${esc(choice.label)}</button>`).join(''));
}

export function bindAccountMenu(menu, choose) {
  menu.addEventListener('click', event => {
    const item = event.target.closest?.('[data-account-choice]');
    if (!item) return;
    choose(item.dataset.accountChoice);
    announce(item.textContent);
  });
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
