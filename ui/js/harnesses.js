// Shared launch helpers read the window's catalogue unless a linked composer
// is computing a selection. Keep the scope synchronous, including nested reads.
let host = globalThis;
export function withLaunchHost(source, read) {
  const previous = host;
  host = source || globalThis;
  try { return read(); }
  finally { host = previous; }
}

export const discoveredModels = () => host.ORC_DISCOVERED_MODELS || {};

// Agents beside Claude and Codex: Orc's built-in ones (Gemini), served in
// window.ORC_BUILTIN_HARNESSES with whether each CLI is signed in, then the
// ones application packages add, read from the plugin state the page was
// served with (window.ORC_APP_PLUGINS). A signed-in or enabled harness is
// offered; any other is only named, so its old runs still read as its own. One
// that declares `cloud` takes whole runs from Run on and is never offered here.
const plugins = () => host.ORC_APP_PLUGINS?.plugins || [];
export const builtinHarnesses = () => host.ORC_BUILTIN_HARNESSES || [];
const builtinIds = () => new Set(builtinHarnesses().map(harness => harness.id));
const packageHarnesses = () => plugins()
  .filter(plugin => plugin.contributes?.harness && !builtinIds().has(plugin.contributes.harness.id));

export function knownHarnesses() {
  return [...builtinHarnesses(), ...packageHarnesses().map(plugin => plugin.contributes.harness)];
}

export const pluginEnabled = id => plugins().some(
  plugin => plugin.id === id && plugin.enabled && plugin.state === 'enabled' && !plugin.error);

const enabledPackages = () => packageHarnesses().filter(plugin => pluginEnabled(plugin.id)).map(plugin => plugin.contributes.harness);
export const enabledHarnesses = () => [...builtinHarnesses().filter(harness => harness.signedIn),
  ...enabledPackages().filter(harness => !harness.cloud)];

// Settings' Agents card checks sign-in again; a built-in agent that signed in
// or out there is offered or withdrawn everywhere without a reload.
export function setBuiltinSignedIn(id, signedIn) {
  const harness = builtinHarnesses().find(entry => entry.id === id);
  if (typeof signedIn !== 'boolean' || !harness || harness.signedIn === signedIn) return;
  globalThis.ORC_BUILTIN_HARNESSES = builtinHarnesses().map(entry => entry.id === id ? { ...entry, signedIn } : entry);
  globalThis.dispatchEvent?.(new Event('orc-plugins-changed'));
}

// Claude Code and Codex are core agents, offered only while signed in.
// Served in window.ORC_CLAUDE_SIGNED_IN / window.ORC_CODEX_SIGNED_IN and
// refreshed by /api/app-plugins and /api/agent-accounts; undefined defaults to
// offered for isolated test contexts.
export const claudeSignedIn = () => host.ORC_CLAUDE_SIGNED_IN !== false;

export function setClaudeSignedIn(signedIn) {
  if (typeof signedIn !== 'boolean') return;
  const was = claudeSignedIn();
  globalThis.ORC_CLAUDE_SIGNED_IN = signedIn;
  if (was !== signedIn) globalThis.dispatchEvent?.(new Event('orc-plugins-changed'));
}

export const codexSignedIn = () => host.ORC_CODEX_SIGNED_IN !== false;

export function setCodexSignedIn(signedIn) {
  if (typeof signedIn !== 'boolean') return;
  const was = codexSignedIn();
  globalThis.ORC_CODEX_SIGNED_IN = signedIn;
  if (was !== signedIn) globalThis.dispatchEvent?.(new Event('orc-plugins-changed'));
}

export const harnessFor = agent => enabledHarnesses().find(harness => harness.id === agent) || null;
export const knownHarness = agent => knownHarnesses().find(harness => harness.id === agent) || null;
// What a run's agent is called where it speaks to you: "Claude needs an answer".
export const agentName = meta => (meta?.harness === 'codex' ? 'Codex' : knownHarness(meta?.harness)?.label || 'Claude');
// The harness that takes whole runs, on Claude's and Codex's models, in its own cloud.
export const cloudHarness = () => enabledPackages().find(harness => harness.cloud) || null;
// A choice saved while a cloud harness still ran turns here, as the same model
// on its own agent. Any other choice comes back as it was.
export function localLaunch({ agent, model }) {
  const harness = knownHarness(agent);
  if (!harness?.cloud) return { agent, model };
  const mode = harness.modes.find(entry => entry.id === model || entry.aliases?.includes(model))
    || (model ? null : harness.modes[0]);
  return mode ? { agent: mode.agent, model: mode.model } : { agent, model };
}
// Every harness mode picks its own effort except the ones it names.
export const harnessTakesEffort = (agent, model) => {
  if (!agent) return false;
  const harness = knownHarness(agent);
  const discovered = discoveredModels()[agent]?.find(row => row.id === model);
  if (discovered && Array.isArray(discovered.effortLevels)) return discovered.effortLevels.length > 0;
  return !harness || (harness.effortModes || []).includes(model);
};
export const harnessEffortLevels = (agent, model = null) => {
  const discovered = discoveredModels()[agent]?.find(row => row.id === model);
  if (Array.isArray(discovered?.effortLevels)) return discovered.effortLevels;
  const harness = knownHarness(agent);
  if (!harness) return null;
  const chosen = model || harness.modes?.[0]?.id;
  const mode = chosen && (harness.modes || []).find(entry => entry.id === chosen);
  return mode?.effortLevels || harness.effortLevels || null;
};
// A model that sets its own effort may still name its lead's fixed effort and
// the model whose effort scale it sits on, so controls can show a disabled
// slider at that level instead of hiding it.
export const harnessFixedEffort = (agent, model) => {
  if (harnessTakesEffort(agent, model)) return null;
  const harness = knownHarness(agent);
  const mode = harness && (harness.modes || []).find(entry => entry.id === model);
  if (!mode?.fixedEffort) return null;
  const discovered = mode.fixedEffortModel ? harnessEffortLevels(agent, mode.fixedEffortModel) : null;
  const manifest = mode.fixedEffortModel
    ? (harness.modes || []).find(entry => entry.id === mode.fixedEffortModel)?.effortLevels
    : mode.fixedEffortLevels;
  const effortLevels = discovered?.length ? discovered : (manifest || harness.effortLevels || null);
  if (effortLevels && !effortLevels.includes(mode.fixedEffort)) return null;
  return { effort: mode.fixedEffort, effortLevels };
};
// Orc never offers Claude's Fast mode, and Settings can turn it off for every
// other agent on this computer.
export const harnessTakesFast = agent => Boolean(agent) && agent !== 'claude'
  && host.ORC_OFFER_FAST_MODE !== false && knownHarness(agent)?.fast !== false;

export const defaultsToFast = agent => agent === 'codex' && harnessTakesFast(agent) && host.ORC_DEFAULT_FAST_MODE === true;

const canonicalHarnessPath = value => {
  const text = String(value || '').replace(/\/+$/, '');
  return text === '~' || text.startsWith('~/') ? text : text.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, '~');
};
const harnessBaseName = value => String(value || '').replace(/\/+$/, '').split('/').pop() || String(value || '');
const normalizeHarnessOrgs = orgs => [...new Set((Array.isArray(orgs) ? orgs : [])
  .map(org => String(org || '').trim().replace(/^@/, '').toLowerCase())
  .filter(Boolean))];

export function harnessProjectScope(picked) {
  if (picked === 'all') return { mode: 'all', projects: [], orgs: [] };
  if (Array.isArray(picked)) {
    return { mode: 'projects', projects: [...new Set(picked.map(canonicalHarnessPath).filter(Boolean))], orgs: [] };
  }
  if (picked && typeof picked === 'object' && Array.isArray(picked.orgs)) {
    return { mode: 'orgs', projects: [], orgs: normalizeHarnessOrgs(picked.orgs) };
  }
  return { mode: 'none', projects: [], orgs: [] };
}

export function serializeHarnessProjectScope({ mode, projects = [], orgs = [] } = {}) {
  if (mode === 'all') return 'all';
  if (mode === 'projects') return [...new Set(projects.map(canonicalHarnessPath).filter(Boolean))];
  if (mode === 'orgs') return { orgs: normalizeHarnessOrgs(orgs) };
  return undefined;
}

// Older installations used an absent value for None. Only a new
// installation has an initial scope on its package record.
export function cloudProjects(harness, config) {
  const key = harness?.cloud?.projectsConfig;
  if (!key) return 'all';
  if (!config || Object.hasOwn(config, key)) return config?.[key];
  return packageHarnesses().find(plugin => plugin.contributes.harness.id === harness.id)?.initialProjects;
}

// A harness with no projectsConfig runs everywhere; one that names a key stays hidden until configured.
export function harnessRunsIn(harness, config, projectRef, projects = []) {
  const scope = harnessProjectScope(cloudProjects(harness, config));
  if (scope.mode === 'all') return true;
  if (scope.mode === 'none') return false;
  const isObject = typeof projectRef === 'object' && projectRef !== null;
  const ref = isObject ? String(projectRef.key || projectRef.path || '') : String(projectRef || '');
  if (!ref) return false;
  const list = Array.isArray(projects) ? projects : [];
  const isPath = ref.includes('/') || ref.startsWith('~');
  const found = isObject ? projectRef : list.find(entry => isPath
    ? entry?.path === ref || canonicalHarnessPath(entry?.key || entry?.path) === canonicalHarnessPath(ref)
    : harnessBaseName(entry?.path || entry?.key) === ref);
  if (scope.mode === 'projects') {
    const repoKeys = Object.keys(config?.repos || {});
    const path = found?.path || found?.key || (isPath ? ref : repoKeys.find(candidate => harnessBaseName(candidate) === ref) || '');
    return path
      ? scope.projects.includes(canonicalHarnessPath(path))
      : scope.projects.some(entry => harnessBaseName(entry) === ref);
  }
  if (scope.mode === 'orgs') {
    const owner = String(found?.githubOwner || '').trim().toLowerCase();
    return Boolean(owner) && scope.orgs.includes(owner);
  }
  return false;
}
