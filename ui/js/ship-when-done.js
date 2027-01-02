// Ship when done: Build & ship in the new-run composer's start menu, and the
// button in each run's Chat. On, a run takes its project's Ship action the
// moment it reaches its Ship stop; the server's watch loop does that, so the
// page can close.
import { announce, dateStamp, showToast } from './core.js';
import { cachedConfigData, normPath } from './config-data.js';
import { SHIP_PATHS, extendChatComposer } from './chat.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { projectShipAction } from './settings-state.js';
import { onLiveEvent } from './live-events.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { isLocalReviewRun, isPlanningRun, isShipReady, planStopReason } from './run-presentation.js';

const SHIP_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SHIP_PATHS}</svg>`;

// What each Ship action does, as the end of a sentence that starts "Orc".
const ACTIONS = {
  pr: 'opens a pull request',
  'merge-and-push': 'merges to main and pushes',
  yeet: 'merges to main, pushes and settles',
  merge: 'merges to main',
};

const KNOWN_SHIP_ACTIONS = new Set(['pr', 'merge', 'merge-and-push', 'yeet']);

const prLabelFromUrl = url => {
  const match = /\/pull\/(\d+)/.exec(String(url || ''));
  return match ? `PR #${match[1]}` : 'the linked PR';
};

// `destination` is the server's list of the projects a run ships that have no
// remote yet, with what the person chose for each. One whose `repository` is
// set got it before a build could ship there, so only the rest can change.
export const destinationNeeded = destination => Boolean(destination?.needed);
export const listNames = names => (names.length < 2 ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** What a saved choice does, as the line under the switch says it. */
export function destinationSentence(destination) {
  const projects = destination?.projects || [];
  if (!projects.length) return '';
  const github = projects.filter(project => project.chosen?.github);
  if (!github.length) return 'Merges to main on this device.';
  const names = made => listNames(github.filter(project => !!project.repository === made).map(project => project.chosen.github));
  const creates = names(false) && `Creates ${names(false)} on GitHub`;
  const pushes = names(true) && `Pushes to ${names(true)} on GitHub`;
  const text = creates && pushes ? `${creates}. ${pushes}` : creates || pushes;
  if (github.some(project => project.chosen.cloudflare)) return `${text}, then deploys to Cloudflare.`;
  return pushes ? `${text}.` : `${text} and pushes there.`;
}

export async function destinationRequest(query, options = { cache: 'no-store' }) {
  const response = await fetch(`/api/ship-when-done/destination${query}`, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Orc did not answer. Try again.');
  return body;
}

const newRepository = destination => Boolean(destination?.projects?.some(project => project.chosen?.github));

// The outcome sentence of Chat's tooltip.
// Explains what Orc does after checks pass and whether/when it queues a Deploy
// after merge (including any matching plugin).
export function shipWhenDoneOutcome({
  action = '', target = null, noRemote = false, prUrl = null,
  deploy = '', loading = false, blocker = '', destination = null,
} = {}) {
  if (blocker) return `${blocker}.`;
  if (destinationNeeded(destination)) return 'You choose where this project goes when you turn it on.';
  if (newRepository(destination)) return `After checks pass, Orc ships automatically. ${destinationSentence(destination)}`;
  if (loading) return 'Checking this project’s Ship action, target branch and deploy status.';

  const cleanTarget = typeof target === 'string' && target.trim() ? target.trim() : '';
  const hasPr = action === 'pr' && Boolean(prUrl);
  const prLabel = hasPr ? prLabelFromUrl(prUrl) : '';
  const knownBranch = Boolean(cleanTarget || hasPr);

  if (!KNOWN_SHIP_ACTIONS.has(action)) {
    return 'Ship action is unknown. Target branch and deploy timing could not be verified.';
  }

  if (action === 'merge') {
    const noOriginNote = noRemote ? ' (no origin remote)' : '';
    const step = cleanTarget
      ? `After checks pass, Orc merges locally into ${cleanTarget} automatically${noOriginNote}.`
      : `After checks pass, Orc merges locally automatically (target branch unknown${noRemote ? '; no origin remote' : ''}).`;
    return `${step} Local only. No push or deploy.`;
  }

  const deploySentence = whenQueued => {
    if (deploy === 'configured') return whenQueued;
    if (deploy === 'none') return knownBranch ? 'No Orc deploy configured for this branch.' : 'No Orc deploy configured.';
    return 'Deploy status is unknown.';
  };

  if (action === 'pr') {
    const step = hasPr
      ? `After checks pass, Orc pushes to ${prLabel} automatically.`
      : cleanTarget
        ? `After checks pass, Orc opens a PR into ${cleanTarget} automatically.`
        : 'After checks pass, Orc opens a PR automatically (target branch unknown).';
    return `${step} ${deploySentence('Orc queues a deploy only once the PR merges.')}`;
  }

  if (action === 'yeet') {
    const step = cleanTarget
      ? `After checks pass, Orc merges into ${cleanTarget}, pushes and settles automatically.`
      : 'After checks pass, Orc merges, pushes and settles automatically (target branch unknown).';
    return `${step} ${deploySentence('A successful push queues a deploy.')}`;
  }

  const step = cleanTarget
    ? `After checks pass, Orc merges into ${cleanTarget} and pushes automatically.`
    : 'After checks pass, Orc merges and pushes automatically (target branch unknown).';
  return `${step} ${deploySentence('A successful push queues a deploy.')}`;
}

// Orc holds Ship when done per project (ui/ship_when_done.py), so turning it on
// for one project leaves the others off and every window and device agrees. The
// builds a prompt box starts and the project's plans each have their own choice;
// this part of the file is the prompt box's, and savePlansShip the plans'.
// This browser keeps a copy to draw with before Orc answers. A choice only an
// older Orc's copy holds is handed up once. The older browser-wide
// `orcComposerAutoMerge` key is ignored so it cannot turn on automatic shipping
// for unrelated projects.
const PROJECT_PREFS_KEY = 'orcShipWhenDoneByProject';
const PROJECT_URL = '/api/ship-when-done/project';

export const shipWhenDoneProjectKey = project => {
  const raw = String(project || '').trim();
  if (!raw) return '';
  return normPath(raw.replace(/\/+$/, '') || raw).toLowerCase();
};

const readProjectChoices = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(PROJECT_PREFS_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch (_) {
    return {};
  }
};

// What this page knows, which outlasts a browser that cannot store it.
const knownChoices = new Map();
// Order reads and presses together. A late reply from Chat or the composer
// must not undo a newer answer for the same project.
let choiceVersion = 0;
let choiceSaves = Promise.resolve();

// The project whose last choice Orc could not save.
let lastComposerSaveFailed = '';

const browserChoice = key => knownChoices.get(key)?.on ?? readProjectChoices()[key];
const staleChoice = (key, version) => version < (knownChoices.get(key)?.version ?? 0);

export const savedShipWhenDoneForProject = project => {
  const key = shipWhenDoneProjectKey(project);
  return Boolean(key && browserChoice(key) === true);
};

const keepProjectChoice = (key, on, version) => {
  if (!key || staleChoice(key, version)) return;
  knownChoices.set(key, { on, version });
  try {
    localStorage.setItem(PROJECT_PREFS_KEY, JSON.stringify({ ...readProjectChoices(), [key]: on }));
  } catch (_) { /* The page still knows it, and Orc holds it. */ }
};

async function postProjectChoice(body) {
  try {
    const response = await fetch(PROJECT_URL, {
      method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return response.ok ? (await response.json()).projectChoices || [] : null;
  } catch (_) {
    return null;
  }
}

// Where a choice was made, and on what (PLACES and _device in ui/ship_when_done.py).
const PLACES = { composer: ' in the new-run box', plan: ' on a plan page', popup: ' in a Plan ready pop-up', copy: ' from an older choice kept' };
const DEVICES = { app: 'in the Orc app', browser: 'in a browser', iPhone: 'on an iPhone', iPad: 'on an iPad', Android: 'on Android' };

/**
 * "Last changed 24 Dec at 16:32 in the new-run box, in the Orc app." for the
 * latest of the projects' `choices`, or '' when none says what the switch does.
 */
export function shipChoiceChanged(choices, on) {
  const [last] = (choices || []).filter(row => row.saved === on && Date.parse(row.changed?.at))
    .map(row => row.changed).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  if (!last) return '';
  const place = PLACES[last.place] || '';
  const device = DEVICES[last.device] ? `${place && last.place !== 'copy' ? ',' : ''} ${DEVICES[last.device]}` : '';
  return `Last changed ${dateStamp(new Date(last.at), { withYear: false })}${place}${device}.`;
}

// Saves go one at a time, so the last press is the one that stays. Resolves
// false when Orc could not save it.
function queueChoice(body) {
  const save = choiceSaves.then(() => postProjectChoice(body));
  choiceSaves = save;
  return save.then(Boolean);
}

/** Save what builds a prompt box starts in `project` do, made at `place`. The page shows it at once. */
export function saveProjectShip(project, on, place) {
  const key = shipWhenDoneProjectKey(project);
  if (!key) return Promise.resolve(false);
  keepProjectChoice(key, on, ++choiceVersion);
  return queueChoice({ repo: project, enabled: on, place });
}

/** Save what the plans of every project the plan `run` builds in do, made at `place`. */
export const savePlansShip = (run, on, place) => queueChoice({ run, enabled: on, place });

// True when a choice only this browser held went up, making the rest
// of the answer out of date.
async function followProjectChoices(choices, version) {
  if (!Array.isArray(choices)) return false;
  let sent = false;
  for (const { project, saved } of choices) {
    // One Orc could not save stays on screen, beside the words that say so.
    const key = shipWhenDoneProjectKey(project);
    if (!key || key === lastComposerSaveFailed || staleChoice(key, version)) continue;
    if (typeof saved === 'boolean') {
      keepProjectChoice(key, saved, version);
      continue;
    }
    const own = browserChoice(key);
    if (typeof own !== 'boolean') continue;
    const held = await postProjectChoice({ repo: project, enabled: own, ifUnset: true });
    if (held?.length) keepProjectChoice(key, held[0].saved, version);
    sent ||= Boolean(held);
  }
  return sent;
}

/** Hand up a choice only this browser holds, before a build starts on it. */
export async function shareShipWhenDoneForProject(project) {
  const version = ++choiceVersion;
  await choiceSaves;
  await followProjectChoices([{ project, saved: null }], version);
}

// Structured `{ before, code, after }` text for an outcome preview so callers
// can render code-formatted branch names safely via DOM nodes.
const part = (before, code = '', after = '') => ({ before, code, after });

export const formatShipPreviewParts = parts => (parts
  ? `${parts.before || ''}${parts.code || ''}${parts.after || ''}`
  : '');

export const shipWhenDoneProjectName = project =>
  String(project || '').replace(/\/+$/, '').split('/').pop() || String(project || '');

// Describe the exact server Ship action and target for both the plan page
// disclosure and the composer's Build & ship tray. Never fabricates `main` when target
// is missing or unknown.
export function describeShipPreview({
  action = '', target = null, noRemote = false, prUrl = null,
  loading = false, error = '', blocker = '', destination = null,
} = {}) {
  const cleanTarget = typeof target === 'string' && target.trim() ? target.trim() : '';
  const hasPr = action === 'pr' && Boolean(prUrl);
  const prLabel = hasPr ? prLabelFromUrl(prUrl) : '';
  const known = KNOWN_SHIP_ACTIONS.has(action);

  if (blocker) {
    return {
      known: false, blocked: true, unknownTarget: false, noRemote: Boolean(noRemote),
      planOn: part('Manual Ship only'),
      compareOn: part(`${blocker}.`),
      composerOn: part('Manual Ship only'),
      composerMoreOn: part(`${blocker}.`),
    };
  }

  if (newRepository(destination) || destinationNeeded(destination)) {
    const sentence = destinationNeeded(destination)
      ? 'You choose where this project goes when you turn it on.' : destinationSentence(destination);
    return {
      known: true, blocked: false, unknownTarget: false, noRemote: false,
      planOn: part(sentence), compareOn: part(sentence),
      composerOn: part(sentence.replace(/\.$/, '')),
      composerMoreOn: part('Nothing is created until checks pass.'),
    };
  }

  if (loading && !action) {
    return {
      known: false, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Checking Ship target…'),
      compareOn: part('Checking this project’s Ship action and target.'),
      composerOn: part('Checking Ship target…'),
      composerMoreOn: part('Checking this project’s Ship action and target.'),
    };
  }

  if (!known) {
    return {
      known: false, blocked: false, unknownTarget: true, noRemote: Boolean(noRemote),
      planOn: part(error ? 'Ship action unavailable' : 'Action unknown'),
      compareOn: part(error
        ? 'Could not load this project’s Ship action. Check the destination at Ship.'
        : 'Could not verify this project’s Ship action. Check the destination at Ship.'),
      composerOn: part('Ship action unavailable'),
      composerMoreOn: part('Could not verify this project’s Ship action. Check the destination at Ship.'),
    };
  }

  if (action === 'pr') {
    if (hasPr) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part(`Push to ${prLabel}`),
        compareOn: part(`Push to ${prLabel} after checks, with no stop at Ship.`),
        composerOn: part(`Pushes to ${prLabel}`),
        composerMoreOn: part(`If checks pass, Orc pushes to ${prLabel} automatically.`),
      };
    }
    if (cleanTarget) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part('Open a PR into ', cleanTarget),
        compareOn: part('Open a PR into ', cleanTarget, ' after checks, with no stop at Ship.'),
        composerOn: part('Opens a PR into ', cleanTarget),
        composerMoreOn: part('If checks pass, Orc opens the PR automatically.'),
      };
    }
    return {
      known: true, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Open a PR (target unknown)'),
      compareOn: part('Open a PR after checks, with no stop at Ship. Target branch could not be checked.'),
      composerOn: part('Opens a PR (target unknown)'),
      composerMoreOn: part('If checks pass, Orc opens a PR automatically. Target branch could not be checked.'),
    };
  }

  if (action === 'merge-and-push') {
    if (cleanTarget) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part('Merge & push to ', cleanTarget),
        compareOn: part('Merge into ', cleanTarget, ' and push after checks, with no stop at Ship.'),
        composerOn: part('Merges & pushes to ', cleanTarget),
        composerMoreOn: part('If checks pass, Orc merges into ', cleanTarget, ' and pushes automatically.'),
      };
    }
    return {
      known: true, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Merge & push (target unknown)'),
      compareOn: part('Merge and push after checks, with no stop at Ship. Target branch could not be checked.'),
      composerOn: part('Merges & pushes (target unknown)'),
      composerMoreOn: part('If checks pass, Orc merges and pushes automatically. Target branch could not be checked.'),
    };
  }

  if (action === 'yeet') {
    if (cleanTarget) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part('Merge, push & settle to ', cleanTarget),
        compareOn: part('Merge into ', cleanTarget, ', push and settle after checks, with no stop at Ship.'),
        composerOn: part('Merges, pushes & settles to ', cleanTarget),
        composerMoreOn: part('If checks pass, Orc merges into ', cleanTarget, ', pushes and settles automatically.'),
      };
    }
    return {
      known: true, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Merge, push & settle (target unknown)'),
      compareOn: part('Merge, push and settle after checks, with no stop at Ship. Target branch could not be checked.'),
      composerOn: part('Merges, pushes & settles (target unknown)'),
      composerMoreOn: part('If checks pass, Orc merges, pushes and settles automatically. Target branch could not be checked.'),
    };
  }

  // Local merge (`merge`), distinguishing projects with no `origin` remote.
  const noOriginSuffix = noRemote ? ' (no origin)' : '';
  const noOriginLong = noRemote ? ' (no origin remote)' : '';
  if (cleanTarget) {
    return {
      known: true, blocked: false, unknownTarget: false, noRemote: Boolean(noRemote),
      planOn: part('Merge locally to ', cleanTarget, noOriginSuffix),
      compareOn: part('Merge locally into ', cleanTarget, `${noOriginLong} after checks, with no stop at Ship.`),
      composerOn: part('Merges locally to ', cleanTarget, noOriginSuffix),
      composerMoreOn: part('If checks pass, Orc merges locally into ', cleanTarget, `${noRemote ? ' because there is no origin remote' : ''} without pushing.`),
    };
  }
  return {
    known: true, blocked: false, unknownTarget: true, noRemote: Boolean(noRemote),
    planOn: part(`Merge locally (target unknown)${noOriginSuffix}`),
    compareOn: part(`Merge locally${noOriginLong} after checks, with no stop at Ship. Target branch could not be checked.`),
    composerOn: part(`Merges locally (target unknown)${noOriginSuffix}`),
    composerMoreOn: part(`If checks pass, Orc merges locally${noOriginLong} without pushing. Target branch could not be checked.`),
  };
}

// What Build & ship does, as its line in the start menu says it.
export function shipMenuLine({ blocker = '', destination = null, action = '', target = null, prUrl = null } = {}) {
  if (blocker) return `${blocker.charAt(0).toUpperCase()}${blocker.slice(1)}.`;
  const ships = destinationNeeded(destination) ? 'ships where you choose'
    : newRepository(destination) ? 'publishes to GitHub'
    : action === 'pr' && prUrl ? `pushes to ${prLabelFromUrl(prUrl)}`
    : { pr: 'opens a PR', 'merge-and-push': 'merges and pushes', yeet: 'merges, pushes and settles', merge: target ? `merges to ${target}` : 'merges locally' }[action] || 'ships';
  return `Skips the plan, then ${ships}`;
}

function selectedComposerAction(configOverride, projectOverride = null) {
  const project = projectOverride ?? document.getElementById('nc-project')?.value ?? '';
  if (!project) return '';
  const config = configOverride || cachedConfigData()?.config;
  return config ? projectShipAction(config, project) : '';
}

// Cached server preview per project, for Build & ship and the line under the composer.
const projectPreviewCache = new Map();
const projectPreviewErrors = new Map();
const projectPreviewReqs = new Map();

export async function loadProjectShipPreview(project, { force = false } = {}) {
  const key = shipWhenDoneProjectKey(project);
  if (!key) return null;
  if (!force && projectPreviewCache.has(key)) return projectPreviewCache.get(key);
  const pending = projectPreviewReqs.get(key);
  if (!force && pending?.loading) return pending.result;
  const request = { version: ++choiceVersion, loading: true };
  projectPreviewReqs.set(key, request);
  request.result = fetchProjectShipPreview(project, key, request);
  return request.result;
}

async function fetchProjectShipPreview(project, key, request) {
  // Wait for pending saves, then let a newer refresh answer for all callers.
  const latest = () => projectPreviewReqs.get(key);
  await choiceSaves;
  try {
    const response = await fetch(`${PROJECT_URL}?repo=${encodeURIComponent(project)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    // Orc answers with the project's real path, which a link to it does not match.
    if (latest() !== request) return latest().result;
    await followProjectChoices(data.projectChoices?.map(row => ({ ...row, project })), request.version);
    if (latest() !== request) return latest().result;
    projectPreviewCache.set(key, data);
    projectPreviewErrors.delete(key);
    window.dispatchEvent(new CustomEvent('orc-ship-preview-changed', { detail: { project, preview: data } }));
    return data;
  } catch (error) {
    if (latest() !== request) return latest().result;
    projectPreviewErrors.set(key, error?.message || 'Could not check Ship target');
    window.dispatchEvent(new CustomEvent('orc-ship-preview-changed', { detail: { project, preview: null, error: true } }));
    return null;
  } finally {
    request.loading = false;
  }
}

export function projectShipPreviewState(project, { config = null } = {}) {
  const key = shipWhenDoneProjectKey(project);
  if (!key) return { loading: false, error: '', action: '', target: null, noRemote: false, prUrl: null, deploy: 'unknown', blocker: '', saveFailed: false };
  const server = projectPreviewCache.get(key) || null;
  const error = projectPreviewErrors.get(key) || '';
  const configAction = selectedComposerAction(config, project);
  const action = configAction && server && !server.noRemote && configAction !== server.action
    ? configAction
    : (server?.action || configAction || '');
  const sameAction = !server || action === server.action;
  return {
    loading: !server && !error,
    error,
    action,
    target: sameAction ? (server?.target ?? null) : null,
    targetSource: sameAction ? (server?.targetSource ?? null) : null,
    noRemote: sameAction ? Boolean(server?.noRemote) : false,
    prUrl: sameAction ? (server?.prUrl ?? null) : null,
    deploy: server && sameAction ? (server?.deploy || 'unknown') : 'unknown',
    blocker: server?.blocker || '',
    destination: server?.destination || null,
    choices: server?.projectChoices || [],
    projectName: server?.project || shipWhenDoneProjectName(project),
    saveFailed: lastComposerSaveFailed === key,
  };
}

/**
 * Where a run's or a project's Ship when done goes, asked in a window when it
 * has not been said yet, or always with `change`. `target` is { run } or
 * { repo }, and `stopped` why the last build could not go there. Resolves with
 * the server's answer, null when the person cancels.
 */
export async function chooseDestination(target, { change = false, stopped = '', opener = null } = {}) {
  const view = await destinationRequest(`?${new URLSearchParams(target)}`);
  if (!view.projects.length || !view.needed && !change) return view;
  const { askDestination } = await import('./ship-destination-dialog.js');
  const verb = !change ? 'Turn on' : stopped ? 'Save and try again' : 'Save';
  const saved = await askDestination(document, { target, view, verb, stopped, opener });
  // The composer shows its project's own answer, whichever page asked.
  if (saved) window.dispatchEvent(new CustomEvent('orc-ship-destination-changed'));
  return saved;
}

/**
 * Whether a build a prompt box starts in `project` ships itself. A choice saved
 * before the project said where it goes would only merge here, so it waits.
 */
export function projectShips(project) {
  const preview = projectPreviewCache.get(shipWhenDoneProjectKey(project));
  return savedShipWhenDoneForProject(project) && !preview?.blocker && !destinationNeeded(preview?.destination);
}

const shipChoiceShown = project => window.dispatchEvent(new CustomEvent('orc-ship-preview-changed', { detail: { project } }));

/**
 * Take Build & ship (`on`) or Build for `project`, asking first where it
 * goes when it has not said. Resolves once the choice is taken, false when it
 * was not: cancelled, blocked, or `current()` says the person moved on. `place`
 * says where it was made (PLACES), left out for a box that has no name there.
 */
export async function chooseProjectShips(project, on, { opener = null, current = () => true, place } = {}) {
  const key = shipWhenDoneProjectKey(project);
  if (on) {
    const preview = projectPreviewCache.get(key) || await loadProjectShipPreview(project);
    if (!current()) return false;
    // A project this server does not hold has nothing to ask. Any other
    // failure could hide that it has nowhere to go yet.
    if (!preview && projectPreviewErrors.get(key) !== 'HTTP 404') {
      showToast('Orc could not check where this project ships. Try again.');
      return false;
    }
    if (preview?.blocker) {
      showToast(shipMenuLine(preview));
      return false;
    }
    if (destinationNeeded(preview?.destination)) {
      try {
        if (!await chooseDestination({ repo: project }, { opener })) return false;
      } catch (error) {
        showToast(error.message);
        return false;
      }
      if (!current()) return false;
    }
  }
  // Build, already the choice, has nothing to save.
  if (!on && projectPreviewCache.has(key) && !savedShipWhenDoneForProject(project) && lastComposerSaveFailed !== key) return true;
  lastComposerSaveFailed = '';
  const saving = saveProjectShip(project, on, place);
  shipChoiceShown(project);
  saving.then(saved => {
    if (saved || savedShipWhenDoneForProject(project) !== on) return;
    lastComposerSaveFailed = key;
    showToast('Orc could not save Ship when done. Try again.');
    shipChoiceShown(project);
  });
  return true;
}

// Read where the composer's project ships, when it is not known yet or with `refresh`.
function checkComposerProject({ project = null, refresh = false } = {}) {
  const active = project ?? document.getElementById('nc-project')?.value ?? '';
  const key = shipWhenDoneProjectKey(active);
  if (lastComposerSaveFailed !== key) lastComposerSaveFailed = '';
  if (key && (refresh || !projectPreviewCache.has(key) && !projectPreviewErrors.has(key))) {
    loadProjectShipPreview(active, { force: refresh });
  }
}

// The server ships on its own watch loop, so while Ship when done is on the
// page asks again now and then to learn when an attempt stopped.
const RECHECK_MS = 5000;

const stateUrl = runId => `/api/ship-when-done/runs/${encodeURIComponent(runId)}`;

// A run's Ship when done as the server holds it: `{available, enabled,
// action, error}`, or null when Orc could not say.
// `projectSaved` says its project's saved choice for plans ships the build it
// starts, and `projectChoices` holds that choice, never the prompt box's.
export async function loadShipWhenDone(runId) {
  const ask = async () => {
    const response = await fetch(stateUrl(runId), { cache: 'no-store' });
    return response.ok ? response.json() : null;
  };
  try {
    const version = ++choiceVersion;
    await choiceSaves;
    const found = await ask();
    const unheld = found?.projectChoices?.filter(row => typeof row.saved !== 'boolean');
    return await followProjectChoices(unheld, version) ? await ask() : found;
  } catch (_) {
    return null;
  }
}

// Turn a run's Ship when done on or off. `changeId` names the badge Chat drew
// for the flip. Answers `{view, change}` or `{error}`.
export async function saveShipWhenDone(runId, enabled, changeId) {
  try {
    const response = await fetch(stateUrl(runId), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled, ...changeId && { changeId } }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) return { error: body.error || 'Could not change Ship when done' };
    const { change, ...view } = body;
    return { view, change };
  } catch (_) {
    return { error: 'Could not reach Orc' };
  }
}

// The Chat button's tooltip: the same outcome sentence as the composer's
// Build & ship, keeping the planning hint and shortcut hint in Chat.
export function chatShipWhenDoneDetail({
  action = '', target = null, noRemote = false, prUrl = null,
  deploy = '', loading = false, blocker = '', destination = null, planRun = false, key = '',
} = {}) {
  const outcome = shipWhenDoneOutcome({ action, target, noRemote, prUrl, deploy, loading, blocker, destination });
  const text = planRun
    ? `Starts the build once the plan is ready. ${outcome}`
    : outcome;
  return `${text}${key ? ` · ${key}` : ''}`;
}

// Whether Ship when done starts the build of the plan this run writes, too.
const startsPlan = meta => isPlanningRun(meta) && !planStopReason(meta);

const shown = element => Boolean(element?.isConnected && !element.hidden && element.getClientRects().length);

// How a prompt box answers ⌘S: `builds()` says whether its Start builds now, and
// `flip()` swaps Build and Build & ship, resolving with the new choice or
// nothing when it stayed. Give Orc feedback's box sits over everything else, so
// while it is open the key never reaches what is behind it.
let composerShip = null, boxShip = null;
export const setComposerShip = handlers => { composerShip = handlers; };
export const setBoxShip = handlers => { boxShip = handlers; };

async function flipShip(form) {
  const ships = await form.flip();
  if (typeof ships === 'boolean') announce(ships ? 'Build & ship on for this project.' : 'Build: stops at Ship.');
}

// ⌘S (Settings → Keyboard shortcuts) changes whichever Ship when done is on
// screen: the prompt box's, else the open run's Chat button. A field that
// saves on ⌘S, such as the Instructions editor, claims the key first.
function pressShown(event, chatButton) {
  if (event.defaultPrevented || !shortcutMatches('auto-merge', event)) return;
  const form = boxShip || composerShip;
  const press = form?.builds() ? () => flipShip(form) : !boxShip && shown(chatButton) ? () => chatButton.click() : null;
  if (!press) return;
  event.preventDefault();
  if (!event.repeat) press();
}

export function startShipWhenDone() {
  checkComposerProject();
  window.addEventListener('orc-newconv-ready', () => checkComposerProject());
  window.addEventListener('orc-project-changed', event => {
    checkComposerProject({ project: event.detail?.project ?? null, refresh: true });
  });
  const recheck = () => {
    projectPreviewCache.clear();
    checkComposerProject({ refresh: true });
  };
  window.addEventListener('orc-config-changed', recheck);
  window.addEventListener('orc-ship-destination-changed', recheck);

  // Another window or device changed a project's choice.
  const follow = ({ reopened = false } = {}) => {
    lastComposerSaveFailed = '';
    recheck();
    window.dispatchEvent(new CustomEvent('orc-ship-choice-changed', { detail: { reopened } }));
  };
  onLiveEvent('ship-when-done', follow);
  onLiveEvent('state', ({ reopened }) => { if (reopened) follow({ reopened }); });

  // One button per Chat; `view` is the last state the server sent for its run.
  let button = null, buttonTooltip = null, view, saving = false, latest = null, loadVersion = 0;
  setInterval(() => {
    if (view?.enabled && !saving && button?.isConnected && latest) load(latest);
  }, RECHECK_MS);

  const paint = () => {
    if (!button || !latest) return;
    // Reserve the real button's width before the first answer so a tap on
    // Attach can't turn into Dictate. A failed read (null) leaves no gap.
    const { meta } = latest;
    const pending = view === undefined && latest.live && !meta.noProject && !isShipReady(meta) && !isLocalReviewRun(meta)
      && meta.route !== 'external' && !meta.continuation && !meta.continuedFrom && !meta.continuationImport;
    button.hidden = latest.mode === 'readonly' || (view ? view.available === false : !pending);
    button.style.visibility = pending ? 'hidden' : '';
    const on = !!view?.enabled;
    // Chat keeps the last answer until the server's arrives.
    const starts = on && startsPlan(latest.meta);
    if (view) latest.setPlanStart(starts, !starts && (on || Boolean(view.projectSaved)));
    button.classList.toggle('is-active', on);
    button.control?.setAttribute('aria-pressed', String(on));
    buttonTooltip?.refresh();
    const error = view?.error && !latest.meta?.mergeQueued && view.error !== 'run is already queued'
      ? view.error : '';
    const text = !on ? '' : error ? `Ship when done stopped: ${error}` : destinationSentence(view.destination);
    latest.setStatus(text, error ? 'error' : '',
      on && view.destination?.projects.length ? {
        label: error ? 'Try again' : 'Change',
        about: error ? 'Try again, or change where this ships' : 'Change where this ships', run: change,
      } : null);
  };

  const change = async () => {
    const context = latest;
    try {
      if (await chooseDestination({ run: context.runId }, { change: true, stopped: view?.error || '' }) && latest?.runId === context.runId) load(latest);
    } catch (error) {
      showToast(error.message);
    }
  };

  const load = async context => {
    const version = ++loadVersion;
    const body = await loadShipWhenDone(context.runId);
    if (version !== loadVersion || latest?.runId !== context.runId || saving) return;
    view = body;
    paint();
  };

  const toggle = async () => {
    const context = latest;
    if (!context || !view || view.available === false || saving) return;
    const enabled = !view.enabled;
    if (enabled && destinationNeeded(view.destination)) {
      saving = true;
      let failure = '';
      const picked = await chooseDestination({ run: context.runId }, { opener: button })
        .catch(error => { failure = error.message; });
      saving = false;
      if (latest?.runId !== context.runId) return;
      if (failure) context.setStatus(failure, 'error');
      if (!picked) return;
    }
    loadVersion += 1;
    const before = view;
    saving = true;
    view = { ...view, enabled, error: null };
    paint();
    const badge = context.showAutoMerge(enabled);
    const { error, view: saved, change } = await saveShipWhenDone(context.runId, enabled, badge.id);
    saving = false;
    // Another window may already have set it: nothing changed, so no badge.
    if (error || change === null) badge.takeBack();
    if (latest?.runId !== context.runId) return;
    view = error ? before : saved;
    paint();
    if (error) context.setStatus(error, 'error');
    else if (!view.enabled) announce('Ship when done off.');
    else if (newRepository(view.destination)) announce(`Ship when done on. ${destinationSentence(view.destination)}`);
    else if (startsPlan(context.meta)) {
      announce(`Ship when done on. Once the plan is ready, Orc starts the build and ${ACTIONS[view.action] || 'ships it'}.`);
    } else {
      announce(`Ship when done on. When the run is done, Orc ${ACTIONS[view.action] || 'ships it'}.`);
    }
  };

  const render = context => {
    if (latest?.runId !== context.runId) {
      view = undefined;
      loadVersion += 1;
    }
    latest = context;
    if (!button || !button.isConnected || button.parentElement !== context.slot) {
      button = document.createElement('orc-icon-button');
      button.id = 'chat-auto-merge';
      button.className = 'chat-auto-merge';
      button.setAttribute('label', 'Ship when done');
      button.setAttribute('size', 'compact');
      button.innerHTML = SHIP_ICON;
      button.hidden = true;
      // Keep the caret in the draft: a pointer press would otherwise move focus to the button.
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'touch' && !saving && latest) load(latest);
      });
      button.addEventListener('focusin', () => {
        if (!saving && latest) load(latest);
      });
      button.addEventListener('click', toggle);
      context.slot.prepend(button);
      buttonTooltip = iconButtonTooltip(button, {
        detail: () => chatShipWhenDoneDetail({
          action: view?.action,
          target: view?.target,
          noRemote: view?.noRemote,
          prUrl: view?.prUrl,
          deploy: view?.deploy,
          loading: !view,
          blocker: view?.blocker,
          destination: view?.destination,
          planRun: startsPlan(latest?.meta),
          key: shortcutHint('auto-merge'),
        }),
      });
    }
    paint();
    load(context);
  };

  document.addEventListener('keydown', event => pressShown(event, view && button));
  window.addEventListener('orc-config-changed', () => {
    if (!latest) return;
    paint();
    load(latest);
  });

  // Opening a run reopens the live stream, and `render` has just loaded that run.
  window.addEventListener('orc-ship-choice-changed', event => {
    if (latest && !event.detail?.reopened) load(latest);
  });

  extendChatComposer(render);
}
