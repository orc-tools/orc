import { esc } from './dom-text.js';
import { claudeSignedIn, codexSignedIn, enabledHarnesses, harnessEffortLevels, harnessTakesEffort, harnessTakesFast, knownHarness } from './harnesses.js';
import { modelLabel } from './run-presentation.js';

const CORE_AGENT_OPTIONS = [
  ['claude', 'Claude Code'],
  ['codex', 'Codex'],
];
// Core's agents (each only while signed in), then each enabled harness package's.
export const ncAgentOptions = () => [
  ...CORE_AGENT_OPTIONS.filter(([id]) => (id !== 'claude' || claudeSignedIn()) && (id !== 'codex' || codexSignedIn())),
  ...enabledHarnesses().map(harness => [harness.id, harness.label]),
];
export const ncAgents = () => ncAgentOptions().map(([value]) => value);
export const ncDefaultAgent = () => ncAgents()[0] || null;
// Display label for any core, built-in or package agent, offered now or not,
// so old runs, switch dividers and preset captions keep naming signed-out agents.
export const knownAgentLabel = agent => CORE_AGENT_OPTIONS.find(([id]) => id === agent)?.[1]
  || knownHarness(agent)?.label
  || agent
  || '';
// Shared launch choices. Composer restoration is owned by launch-selection.js.
export const NC_EFFORT_OPTIONS = [
  ['low', 'Low effort'],
  ['medium', 'Medium effort'],
  ['high', 'High effort'],
  ['xhigh', 'Extra high effort'],
  ['max', 'Max effort'],
  ['ultra', 'Ultra effort'],
  ['persistent', 'Persistent effort'],
];
// An effort level's short name, such as "Extra high" for xhigh. A session can
// report levels no launch offers.
export const effortLabel = level => NC_EFFORT_OPTIONS.find(([key]) => key === level)?.[1].replace(' effort', '')
  || (level === 'none' ? 'None' : level === 'minimal' ? 'Minimal' : '');
// A run's model and effort as each part of a plan and its build names them,
// such as "Opus 5.5 · Medium". `fallback` stands in for a launch that named
// no model.
export function runModelLabel(meta, fallback = '') {
  const model = modelLabel(meta?.launchModel).replace(/^Claude (?=\S)/, '') || fallback;
  return [model, effortLabel(meta?.launchEffort)].filter(Boolean).join(' · ');
}
export const NC_DEFAULT_EFFORT = 'medium';

// Codex's Persistent effort works for a day at a time unless the prompt
// names a limit, so the composer offers one (0 is No limit, the default) and
// the launch adds a deadline line to the prompt. Saved per model.
export const PERSISTENT_TIME_LIMITS = [0, 1, 4, 8, 24];
export const timeLimitApplies = state => state?.agent === 'codex' && state?.effort === 'persistent' && !state?.evals;
// Storage and run metadata use hours. Only accept values that round-trip to whole minutes.
export function validTimeLimit(hours) {
  return hours >= 0 && hours <= 24 && Math.round(hours * 60) / 60 === hours;
}

export function parseTimeLimit(text) {
  const value = text.trim().toLowerCase();
  const hours = /^(\d+)\s*(?:hours?|hrs?|h)(?=\s|\d|$)/.exec(value);
  const rest = hours ? value.slice(hours[0].length).trim().replace(/^and\s+/, '') : value;
  const mins = /^(\d+)\s*(?:minutes?|mins?|m)$/.exec(rest);
  const bare = /^\d+$/.test(value);
  if (!bare && rest && !mins) return null;
  const minutes = bare ? Number(value) : Number(hours?.[1] || 0) * 60 + Number(mins?.[1] || 0);
  return minutes > 0 && minutes <= 1440 ? minutes / 60 : null;
}

export function timeLimitName(hours, { compact = false } = {}) {
  const total = Math.round(hours * 60);
  const part = (n, unit) => compact ? n + unit[0] : `${n} ${unit}${n === 1 ? '' : 's'}`;
  return [total >= 60 && part(Math.floor(total / 60), 'hour'), total % 60 && part(total % 60, 'minute')]
    .filter(Boolean).join(' ') || 'No limit';
}
const timeLimitKey = model => `orcNewConvTimeLimit:codex:${model || ''}`;
export function savedTimeLimit(model, storage = browserLaunchStorage) {
  let saved = null;
  try { saved = Number(storage?.getItem(timeLimitKey(model))); } catch (error) {}
  return validTimeLimit(saved) ? saved : 0;
}
export function rememberTimeLimit(model, hours, storage = browserLaunchStorage) {
  if (!validTimeLimit(hours)) return false;
  try { storage?.setItem(timeLimitKey(model), String(hours)); } catch (error) {}
  return true;
}
// A run's recorded deadline as a clock time, such as "16:30", or '' for a run
// launched without one.
export function timeLimitDeadline(meta) {
  const deadline = new Date(meta?.launchTimeLimit?.deadline || NaN);
  return Number.isNaN(deadline.getTime()) ? ''
    : deadline.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

// Settings' "QA window": the Claude Code model and effort Greg answers on in
// a QA window (ui/qa_chat.py), saved as `ui.qaChat`. Missing, or a value this
// does not offer, means the default.
export const QA_CHAT_DEFAULT = { model: 'claude-sonnet-5-5', effort: NC_DEFAULT_EFFORT };
export const QA_CHAT_EFFORTS = [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']];
export function qaChatChoice(ui) {
  const saved = ui?.qaChat && typeof ui.qaChat === 'object' ? ui.qaChat : {};
  return {
    model: typeof saved.model === 'string' && saved.model.trim() ? saved.model.trim() : QA_CHAT_DEFAULT.model,
    effort: QA_CHAT_EFFORTS.some(([value]) => value === saved.effort) ? saved.effort : QA_CHAT_DEFAULT.effort,
  };
}
// A harness's own modes may pick their effort; the launch refuses one on those.
export const launchTakesEffort = launch => harnessTakesEffort(launch?.agent, launch?.model);
export const launchTakesFast = launch => harnessTakesFast(launch?.agent, launch?.claudeAccount);
export const launchTakesUltrafast = ({ agent, model }) => agent === 'codex' && model === 'gpt-6.2-sol';
export const isFastChoice = fast => typeof fast === 'boolean' || fast === 'ultrafast';
export function launchFastChoice({ agent, model, fast, claudeAccount }) {
  if (!launchTakesFast({ agent, claudeAccount }) || !isFastChoice(fast)) return false;
  return fast === 'ultrafast' && launchTakesUltrafast({ agent, model }) ? fast : Boolean(fast);
}
export const CLAUDE_ACCOUNT_FAST_UNAVAILABLE = 'Fast mode is unavailable on this account';

// Keep Fast mode in its slot as disabled while cycling Claude accounts when
// another configured account offers it, so the 1/2/3 badge does not shift.
export function launchFastControlState(state) {
  if (state?.takesFast) return { visible: true, unavailable: '' };
  const accounts = Array.isArray(state?.claudeAccounts) ? state.claudeAccounts : [];
  const otherAccountTakesFast = !state?.cloud && state?.agent === 'claude' && accounts.length > 1
    && accounts.some(claudeAccount => launchTakesFast({ agent: 'claude', claudeAccount }));
  return otherAccountTakesFast
    ? { visible: true, unavailable: CLAUDE_ACCOUNT_FAST_UNAVAILABLE }
    : { visible: false, unavailable: '' };
}
export const fastLabel = fast => fast === 'ultrafast' ? 'Ultrafast' : fast ? 'Fast' : '';
// The lightning bolt that marks Fast and Ultrafast wherever a launch shows its speed.
export const boltIcon = (attrs = '') => `<svg${attrs ? ` ${attrs}` : ''} viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 2 4.5 13.5h6.5l-1.5 8.5 9-11.5h-6.5Z"/></svg>`;

export function switchDividerLabel(item = {}) {
  const model = modelLabel(item.model);
  const effort = effortLabel(item.effort);
  const agentName = (item.harness === 'claude' ? 'Claude' : knownAgentLabel(item.harness)) || '';
  const name = [model || agentName, effort].filter(Boolean).join(' ');
  if (!name) return item.text || 'Switched model';
  const accountSuffix = item.agentAccount || item.claudeAccount;
  const account = item.accountChanged && accountSuffix
    ? ` (${accountSuffix.startsWith('.') ? `~/${accountSuffix}` : accountSuffix})`
    : '';
  return `Switched to ${name}${account}`;
}

// The model, effort and speed a run's session works at, as the chat boxes
// under Chat and under a plan name them: "Claude Opus 5.5 High", then one bolt
// for Fast or two for Ultrafast. `session` is what the live session reported
// (`model`, `effort`, `harness`), which outranks what the launch chose.
export function sessionModelBadge(meta, session = {}) {
  const effort = session.effort?.level ? session.effort : { level: meta?.launchEffort, source: 'launch' };
  const effortName = effortLabel(effort.level);
  const orchestrators = Object.values(meta?.subagentModels || {}).flat()
    .filter(entry => entry?.role === 'orchestrator');
  const activeHarness = session.harness || meta?.harness || '';
  const harnessFallback = (activeHarness === 'claude' ? 'Claude' : knownAgentLabel(activeHarness)) || '';
  const modelName = modelLabel(session.model)
    || (meta?.sessionRescue ? (modelLabel(meta?.launchModel) || harnessFallback) : '')
    || modelLabel(meta?.orchestratorModel || meta?.model)
    || modelLabel(orchestrators.at(-1)?.model)
    || modelLabel(meta?.launchModel);
  const speedName = fastLabel(launchFastChoice({
    agent: session.harness || meta?.harness || 'claude', model: session.model || meta?.launchModel, fast: meta?.launchFast,
  }));
  const title = [effortName
    ? effort.source === 'session' ? 'Latest effort reported by this session' : 'Effort selected at launch; the session has not reported its current effort'
    : 'This session has not reported its effort level',
  speedName && `${speedName} mode selected at launch`].filter(Boolean).join('. ');
  // A time limit only binds the effort it was chosen with.
  const limit = effort.level === 'persistent' ? meta?.launchTimeLimit : null;
  const limitHours = Number.isFinite(limit?.hours) && limit.hours > 0 ? limit.hours : null;
  const waitingToStart = Boolean(limitHours && (meta?.startAfter?.waiting === true || limit?.deadline == null));
  const pausedAt = !waitingToStart && limitHours && limit?.pausedAt ? Date.parse(limit.pausedAt) : NaN;
  const deadlineMs = !waitingToStart && limitHours && limit?.deadline ? Date.parse(limit.deadline) : NaN;
  const pausedRemainingMs = Number.isFinite(pausedAt) && Number.isFinite(deadlineMs)
    ? Math.min(limitHours * 3_600_000, deadlineMs - pausedAt)
    : NaN;
  let limitSuffix = '';
  let limitTitle = '';
  if (waitingToStart) {
    limitSuffix = `${timeLimitName(limitHours, { compact: true })} limit`;
    limitTitle = `. Time limit: ${timeLimitName(limitHours)}, starts when the run begins`;
  } else if (Number.isFinite(pausedRemainingMs) && pausedRemainingMs > 0) {
    const remHours = Math.max(1, Math.round(pausedRemainingMs / 60_000)) / 60;
    limitSuffix = `${timeLimitName(remHours, { compact: true })} left (paused)`;
    limitTitle = `. Time limit: ${timeLimitName(limitHours)}, paused with ${timeLimitName(remHours)} left`;
  } else {
    const deadline = effort.level === 'persistent' ? timeLimitDeadline(meta) : '';
    if (deadline) {
      limitSuffix = `until ${deadline}`;
      limitTitle = `. Time limit: ${timeLimitName(limitHours)}, until ${deadline}`;
    }
  }
  return {
    text: [[modelName, effortName].filter(Boolean).join(' '), limitSuffix].filter(Boolean).join(' · '),
    speedName,
    title: `${title}${limitTitle}`,
  };
}
// The bolts after a session's model and effort; nothing at standard speed.
export const sessionSpeedHtml = speedName => (speedName
  ? `<span class="chat-session-speed" role="img" aria-label="${speedName}">${boltIcon().repeat(speedName === 'Ultrafast' ? 2 : 1)}</span>` : '');
// The badge markup shared by Chat and plan-page composers: text in its own
// shrinking span so it ellipsizes while any speed bolts stay pinned beside it.
export const sessionModelBadgeHtml = badge => (badge?.text
  ? `<span class="chat-session-label">${esc(badge.text)}</span>` : '') + sessionSpeedHtml(badge?.speedName);

// Each core agent's auto mode. Keys only: serve.py's NEW_CONV_PERMISSION_MODES owns the flags.
const AUTO_PERMISSION_MODES = { claude: 'auto', codex: 'fullAuto' };
// Settings' Offer the permissions switch: off until someone turns it on, so a
// new user's runs all use the default. serve.py's offers_permission_switch()
// reads the same rule.
export const offersPermissionSwitch = ui => ui?.offerPermissionSwitch === true;
// The composer's permissions switch, shown for an agent with an auto mode
// once Settings offer it. Hidden, a launch names no mode and the server uses
// the Settings default.
export const launchTakesPermissions = agent => globalThis.ORC_OFFER_PERMISSIONS === true
  && Object.hasOwn(AUTO_PERMISSION_MODES, agent);
export const permissionPreference = value => value === 'bypass' ? 'bypass' : 'auto';
export const permissionDefaultSkips = () => permissionPreference(globalThis.ORC_PERMISSION_DEFAULT) === 'bypass';
export const launchPermissionMode = (agent, skip) => skip ? 'bypass' : AUTO_PERMISSION_MODES[agent];
// Ultra is Codex-only and depends on the model, so a proposal's setup offers up to Max.
export const PROPOSAL_EFFORT_OPTIONS = NC_EFFORT_OPTIONS.filter(([key]) => key !== 'ultra' && key !== 'persistent');
export const proposalEffortOptions = (agent, model = null) => {
  const levels = harnessEffortLevels(agent, model);
  return levels ? PROPOSAL_EFFORT_OPTIONS.filter(([key]) => levels.includes(key)) : PROPOSAL_EFFORT_OPTIONS;
};
export const proposalEffortFor = (agent, effort, fallback = NC_DEFAULT_EFFORT, model = null) => {
  const options = proposalEffortOptions(agent, model);
  if (options.some(([key]) => key === effort)) return effort;
  return options.some(([key]) => key === fallback) ? fallback : options[0][0];
};

export function launchEffortLevels(capabilities, agent, model) {
  const support = capabilities?.codex;
  if (agent === 'codex' && Array.isArray(support?.persistentModels)
      && support.persistentModels.includes(model || support.defaultModel)) {
    return NC_EFFORT_OPTIONS.map(([key]) => key);
  }
  return harnessEffortLevels(agent, model);
}

export function ncSupportsUltra(capabilities, agent, model) {
  const support = capabilities?.[agent];
  return Array.isArray(support?.ultraModels)
    && support.ultraModels.includes(model || support.defaultModel);
}
export const browserLaunchStorage = {
  getItem: key => localStorage.getItem(key),
  setItem: (key, value) => localStorage.setItem(key, value),
};

function savedLaunchChoice(key, choices, fallback, storage = browserLaunchStorage) {
  let saved = null;
  try { saved = storage?.getItem(key); } catch (error) {}
  return choices.includes(saved) ? saved : fallback;
}

function rememberLaunchChoice(key, choices, value, storage = browserLaunchStorage) {
  if (!choices.includes(value)) return false;
  try { storage?.setItem(key, value); } catch (error) {}
  return true;
}

export function ncSavedAgent(storage = browserLaunchStorage) {
  return savedLaunchChoice('orcNewConvAgent', ncAgents(), ncDefaultAgent(), storage);
}

export function rememberLaunchAgent(agent, storage = browserLaunchStorage) {
  return rememberLaunchChoice('orcNewConvAgent', ncAgents(), agent, storage);
}

export function agentAccountsMap(config) {
  const map = {};
  if (config?.agentAccounts && typeof config.agentAccounts === 'object') {
    for (const [agent, list] of Object.entries(config.agentAccounts)) {
      if (Array.isArray(list)) map[agent] = list;
    }
  }
  if (Array.isArray(config?.claudeAccounts)
      && (!map.claude || JSON.stringify(map.claude) !== JSON.stringify(config.claudeAccounts))) {
    map.claude = config.claudeAccounts;
  }
  return map;
}

export function agentAccountNamesMap(config) {
  const map = {};
  if (config?.agentAccountNames && typeof config.agentAccountNames === 'object') {
    for (const [agent, names] of Object.entries(config.agentAccountNames)) {
      if (names && typeof names === 'object') map[agent] = names;
    }
  }
  if (config?.claudeAccountNames && typeof config.claudeAccountNames === 'object'
      && (!map.claude || JSON.stringify(map.claude) !== JSON.stringify(config.claudeAccountNames))) {
    map.claude = config.claudeAccountNames;
  }
  return map;
}

export function normalizeAgentAccounts(accounts) {
  if (Array.isArray(accounts)) return accounts.length ? { claude: [...accounts] } : {};
  if (!accounts || typeof accounts !== 'object') return {};
  const normalized = {};
  for (const [agent, list] of Object.entries(accounts)) {
    if (Array.isArray(list)) normalized[agent] = [...list];
  }
  return normalized;
}

const agentAccountStorageKey = agent => (agent === 'claude' ? 'orcClaudeAccount' : `orcAccount:${agent}`);

export function ncSavedAgentAccount(agent, accounts, storage = browserLaunchStorage) {
  const list = Array.isArray(accounts) ? accounts : [];
  return savedLaunchChoice(agentAccountStorageKey(agent), list, list[0] ?? null, storage);
}

export function rememberAgentAccount(agent, account, accounts, storage = browserLaunchStorage) {
  const list = Array.isArray(accounts) ? accounts : [];
  return rememberLaunchChoice(agentAccountStorageKey(agent), list, account, storage);
}

// The ticket page has no account control, so its launches reuse the account
// chosen in the composer.
export function ncSavedClaudeAccount(accounts, storage = browserLaunchStorage) {
  return ncSavedAgentAccount('claude', accounts, storage);
}

export function rememberClaudeAccount(account, accounts, storage = browserLaunchStorage) {
  return rememberAgentAccount('claude', account, accounts, storage);
}

export function ncLaunchBackend(config) {
  return { backend: 'headless', available: config?.headlessAvailable === true };
}

export function ncLaunchUnavailableReason(backend) {
  return 'The agent CLI was not found';
}
