// The Ship when done toggle in the new-run composer and in each run's Chat
// composer. On, new runs skip planning and any run takes its project's Ship
// action the moment it reaches its Ship stop; the server's watch loop does that,
// so the page can close.
import { announce } from './core.js';
import { cachedConfigData, normPath } from './config-data.js';
import { SHIP_PATHS, extendChatComposer } from './chat.js';
import { iconButtonTooltip } from './control-tooltip.js';
import { defineLaunchIconToggle } from './launch-icon-toggle.js';
import { projectShipAction } from './settings-state.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';

const SHIP_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SHIP_PATHS}</svg>`;

// What each Ship action does, as the end of a sentence that starts "Orc".
const ACTIONS = {
  pr: 'opens a pull request',
  'merge-and-push': 'merges to main and pushes',
  yeet: 'merges to main, pushes and settles',
  merge: 'merges to main',
};
const GENERIC_ACTION = 'takes the project’s Ship action';

const KNOWN_SHIP_ACTIONS = new Set(['pr', 'merge', 'merge-and-push', 'yeet']);

const prLabelFromUrl = url => {
  const match = /\/pull\/(\d+)/.exec(String(url || ''));
  return match ? `PR #${match[1]}` : 'the linked PR';
};

// Shared outcome sentence for the Build now composer and agent Chat tooltips.
// Explains what Orc does after checks pass and whether/when it queues a Deploy
// after merge (including any matching plugin).
export function shipWhenDoneOutcome({
  action = '', target = null, noRemote = false, prUrl = null,
  deploy = '', loading = false, blocker = '',
} = {}) {
  if (blocker) return `${blocker}.`;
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

export const shipWhenDoneAbout = previewOrAction => (
  typeof previewOrAction === 'object' && previewOrAction !== null
    ? shipWhenDoneOutcome(previewOrAction)
    : shipWhenDoneOutcome({ action: previewOrAction || '', deploy: 'unknown' })
);

defineLaunchIconToggle('orc-auto-merge-toggle', {
  label: 'Ship when done',
  about: shipWhenDoneAbout(''),
  icon: SHIP_PATHS,
});

// Each browser remembers Ship when done per project so turning it on for one
// project leaves the others off. The old browser-wide `orcComposerAutoMerge`
// key is ignored so it cannot turn on automatic shipping for unrelated projects.
const PROJECT_PREFS_KEY = 'orcShipWhenDoneByProject';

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

export const savedShipWhenDoneForProject = project => {
  const key = shipWhenDoneProjectKey(project);
  return Boolean(key && readProjectChoices()[key] === true);
};

export const saveShipWhenDoneForProject = (project, on) => {
  const key = shipWhenDoneProjectKey(project);
  if (!key) return false;
  try {
    const prefs = readProjectChoices();
    prefs[key] = Boolean(on);
    localStorage.setItem(PROJECT_PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch (_) {
    return false;
  }
};

const escapeHtml = text => String(text ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Structured `{ before, code, after }` text for an outcome preview so callers
// can render code-formatted branch names safely via DOM nodes or HTML escaping.
const part = (before, code = '', after = '') => ({ before, code, after });

export const formatShipPreviewParts = parts => (parts
  ? `${parts.before || ''}${parts.code || ''}${parts.after || ''}`
  : '');

export const shipPreviewPartsHtml = parts => {
  if (!parts) return '';
  return `${escapeHtml(parts.before || '')}${parts.code ? `<code>${escapeHtml(parts.code)}</code>` : ''}${escapeHtml(parts.after || '')}`;
};

export const shipWhenDoneProjectName = project =>
  String(project || '').replace(/\/+$/, '').split('/').pop() || String(project || '');

// Describe the exact server Ship action and target for both the plan page
// disclosure and Build now composer tray. Never fabricates `main` when target
// is missing or unknown.
export function describeShipPreview({
  action = '', target = null, noRemote = false, prUrl = null,
  loading = false, error = '', blocker = '',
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
      composerOffLong: part('Automatic shipping unavailable'),
      composerOffShort: part('Auto-ship unavailable'),
      composerOffTouch: part('Auto-ship unavailable'),
      composerOn: part('Manual Ship only'),
      composerMoreOn: part(`${blocker}.`),
      composerMoreOff: part(`${blocker}.`),
      summaryOff: 'Automatic shipping is unavailable for this run.',
      summaryOn: blocker,
    };
  }

  if (loading && !action) {
    return {
      known: false, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Checking Ship target…'),
      compareOn: part('Checking this project’s Ship action and target.'),
      composerOffLong: part('Checking Ship target…'),
      composerOffShort: part('Checking target…'),
      composerOffTouch: part('Checking target…'),
      composerOn: part('Checking Ship target…'),
      composerMoreOn: part('Checking this project’s Ship action and target.'),
      composerMoreOff: part('Checking this project’s Ship action and target.'),
      summaryOff: 'Checking Ship target…',
      summaryOn: 'Checking Ship target…',
    };
  }

  if (!known) {
    return {
      known: false, blocked: false, unknownTarget: true, noRemote: Boolean(noRemote),
      planOn: part(error ? 'Ship action unavailable' : 'Action unknown'),
      compareOn: part(error
        ? 'Could not load this project’s Ship action. Check the destination at Ship.'
        : 'Could not verify this project’s Ship action. Check the destination at Ship.'),
      composerOffLong: part('Ship action unavailable'),
      composerOffShort: part('Action unavailable'),
      composerOffTouch: part('Ship action unavailable'),
      composerOn: part('Ship action unavailable'),
      composerMoreOn: part('Could not verify this project’s Ship action. Check the destination at Ship.'),
      composerMoreOff: part('Could not verify this project’s Ship action. Check the destination at Ship.'),
      summaryOff: 'Ship action unavailable',
      summaryOn: 'Ship action unavailable',
    };
  }

  if (action === 'pr') {
    if (hasPr) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part(`Push to ${prLabel}`),
        compareOn: part(`Push to ${prLabel} after checks, with no stop at Ship.`),
        composerOffLong: part(`With Ship when done, push to ${prLabel}`),
        composerOffShort: part(`If on, push to ${prLabel}`),
        composerOffTouch: part(`If on, push to ${prLabel}`),
        composerOn: part(`Pushes to ${prLabel}`),
        composerMoreOn: part(`If checks pass, Orc pushes to ${prLabel} automatically.`),
        composerMoreOff: part(`Turn on Ship when done to push to ${prLabel} automatically after checks pass.`),
      };
    }
    if (cleanTarget) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part('Open a PR into ', cleanTarget),
        compareOn: part('Open a PR into ', cleanTarget, ' after checks, with no stop at Ship.'),
        composerOffLong: part('With Ship when done, open a PR into ', cleanTarget),
        composerOffShort: part('If on, PR into ', cleanTarget),
        composerOffTouch: part('If on, open a PR into ', cleanTarget),
        composerOn: part('Opens a PR into ', cleanTarget),
        composerMoreOn: part('If checks pass, Orc opens the PR automatically.'),
        composerMoreOff: part('Turn on Ship when done to open the PR automatically after checks pass.'),
      };
    }
    return {
      known: true, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Open a PR (target unknown)'),
      compareOn: part('Open a PR after checks, with no stop at Ship. Target branch could not be checked.'),
      composerOffLong: part('With Ship when done, open a PR (target unknown)'),
      composerOffShort: part('If on, PR (target unknown)'),
      composerOffTouch: part('If on, open a PR (target unknown)'),
      composerOn: part('Opens a PR (target unknown)'),
      composerMoreOn: part('If checks pass, Orc opens a PR automatically. Target branch could not be checked.'),
      composerMoreOff: part('Turn on Ship when done to open a PR automatically after checks pass. Target branch could not be checked.'),
    };
  }

  if (action === 'merge-and-push') {
    if (cleanTarget) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part('Merge & push to ', cleanTarget),
        compareOn: part('Merge into ', cleanTarget, ' and push after checks, with no stop at Ship.'),
        composerOffLong: part('With Ship when done, merge & push to ', cleanTarget),
        composerOffShort: part('If on, merge & push to ', cleanTarget),
        composerOffTouch: part('If on, merge & push to ', cleanTarget),
        composerOn: part('Merges & pushes to ', cleanTarget),
        composerMoreOn: part('If checks pass, Orc merges into ', cleanTarget, ' and pushes automatically.'),
        composerMoreOff: part('Turn on Ship when done to merge into ', cleanTarget, ' and push automatically after checks pass.'),
      };
    }
    return {
      known: true, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Merge & push (target unknown)'),
      compareOn: part('Merge and push after checks, with no stop at Ship. Target branch could not be checked.'),
      composerOffLong: part('With Ship when done, merge & push (target unknown)'),
      composerOffShort: part('If on, merge & push (target unknown)'),
      composerOffTouch: part('If on, merge & push (target unknown)'),
      composerOn: part('Merges & pushes (target unknown)'),
      composerMoreOn: part('If checks pass, Orc merges and pushes automatically. Target branch could not be checked.'),
      composerMoreOff: part('Turn on Ship when done to merge and push automatically after checks pass. Target branch could not be checked.'),
    };
  }

  if (action === 'yeet') {
    if (cleanTarget) {
      return {
        known: true, blocked: false, unknownTarget: false, noRemote: false,
        planOn: part('Merge, push & settle to ', cleanTarget),
        compareOn: part('Merge into ', cleanTarget, ', push and settle after checks, with no stop at Ship.'),
        composerOffLong: part('With Ship when done, merge, push & settle to ', cleanTarget),
        composerOffShort: part('If on, merge, push & settle to ', cleanTarget),
        composerOffTouch: part('If on, merge, push & settle to ', cleanTarget),
        composerOn: part('Merges, pushes & settles to ', cleanTarget),
        composerMoreOn: part('If checks pass, Orc merges into ', cleanTarget, ', pushes and settles automatically.'),
        composerMoreOff: part('Turn on Ship when done to merge into ', cleanTarget, ', push and settle automatically after checks pass.'),
      };
    }
    return {
      known: true, blocked: false, unknownTarget: true, noRemote: false,
      planOn: part('Merge, push & settle (target unknown)'),
      compareOn: part('Merge, push and settle after checks, with no stop at Ship. Target branch could not be checked.'),
      composerOffLong: part('With Ship when done, merge, push & settle (target unknown)'),
      composerOffShort: part('If on, merge, push & settle (target unknown)'),
      composerOffTouch: part('If on, merge, push & settle (target unknown)'),
      composerOn: part('Merges, pushes & settles (target unknown)'),
      composerMoreOn: part('If checks pass, Orc merges, pushes and settles automatically. Target branch could not be checked.'),
      composerMoreOff: part('Turn on Ship when done to merge, push and settle automatically after checks pass. Target branch could not be checked.'),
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
      composerOffLong: part('With Ship when done, merge locally to ', cleanTarget, noOriginSuffix),
      composerOffShort: part('If on, local merge to ', cleanTarget),
      composerOffTouch: part('If on, merge locally to ', cleanTarget, noOriginSuffix),
      composerOn: part('Merges locally to ', cleanTarget, noOriginSuffix),
      composerMoreOn: part('If checks pass, Orc merges locally into ', cleanTarget, `${noRemote ? ' because there is no origin remote' : ''} without pushing.`),
      composerMoreOff: part('Turn on Ship when done to merge locally into ', cleanTarget, `${noOriginLong} after checks pass.`),
    };
  }
  return {
    known: true, blocked: false, unknownTarget: true, noRemote: Boolean(noRemote),
    planOn: part(`Merge locally (target unknown)${noOriginSuffix}`),
    compareOn: part(`Merge locally${noOriginLong} after checks, with no stop at Ship. Target branch could not be checked.`),
    composerOffLong: part(`With Ship when done, merge locally (target unknown)${noOriginSuffix}`),
    composerOffShort: part('If on, local merge (target unknown)'),
    composerOffTouch: part(`If on, merge locally (target unknown)${noOriginSuffix}`),
    composerOn: part(`Merges locally (target unknown)${noOriginSuffix}`),
    composerMoreOn: part(`If checks pass, Orc merges locally${noOriginLong} without pushing. Target branch could not be checked.`),
    composerMoreOff: part(`Turn on Ship when done to merge locally${noOriginLong} after checks pass. Target branch could not be checked.`),
  };
}

// What a build does once done with Ship when done on, for a switch's tooltip.
export const shipWhenDoneAction = action =>
  `When the build is done, Orc ${ACTIONS[action] || GENERIC_ACTION} without stopping at Ship`;

function selectedComposerAction(configOverride, projectOverride = null) {
  const project = projectOverride ?? document.getElementById('nc-project')?.value ?? '';
  if (!project) return '';
  const config = configOverride || cachedConfigData()?.config;
  return config ? projectShipAction(config, project) : '';
}

// Cached server preview per project for the Build now composer tray.
const projectPreviewCache = new Map();
const projectPreviewErrors = new Map();
let projectPreviewReq = 0;

export async function loadProjectShipPreview(project, { force = false } = {}) {
  const key = shipWhenDoneProjectKey(project);
  if (!key) return null;
  if (!force && projectPreviewCache.has(key)) return projectPreviewCache.get(key);
  const reqId = ++projectPreviewReq;
  try {
    const response = await fetch(`/api/ship-when-done/project?repo=${encodeURIComponent(project)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    projectPreviewCache.set(key, data);
    projectPreviewErrors.delete(key);
    if (reqId === projectPreviewReq) {
      window.dispatchEvent(new CustomEvent('orc-ship-preview-changed', { detail: { project, preview: data } }));
    }
    return data;
  } catch (error) {
    projectPreviewErrors.set(key, error?.message || 'Could not check Ship target');
    if (reqId === projectPreviewReq) {
      window.dispatchEvent(new CustomEvent('orc-ship-preview-changed', { detail: { project, preview: null, error: true } }));
    }
    return null;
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
    projectName: server?.project || shipWhenDoneProjectName(project),
    saveFailed: lastComposerSaveFailed === key,
  };
}

let lastComposerSaveFailed = '';

function syncLaunchToggle({ root = document, project = null, config = null, syncChoice = true, refreshPreview = false, fetchIfMissing = true } = {}) {
  const slot = root.querySelector?.('.nc-startbar-auto-merge');
  if (!slot) return;
  let toggle = slot.querySelector('#nc-auto-merge');
  if (!toggle) {
    toggle = document.createElement('orc-auto-merge-toggle');
    toggle.id = 'nc-auto-merge';
    toggle.addEventListener('click', () => {
      toggle.checked = !toggle.checked;
      const active = document.getElementById('nc-project')?.value || '';
      const saved = saveShipWhenDoneForProject(active, toggle.checked);
      const activeKey = shipWhenDoneProjectKey(active);
      lastComposerSaveFailed = saved ? '' : activeKey;
      // Usage tracking reads a launch toggle's new value from its change event.
      toggle.dispatchEvent(new Event('change', { bubbles: true }));
      if (!saved) announce('Could not save Ship when done in this browser.');
      else announce(toggle.checked ? 'Ship when done on for this project.' : 'Ship when done off for this project.');
    });
    toggle.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch') return;
      const active = document.getElementById('nc-project')?.value || '';
      if (active) loadProjectShipPreview(active, { force: true });
    });
    toggle.addEventListener('focusin', () => {
      const active = document.getElementById('nc-project')?.value || '';
      if (active) loadProjectShipPreview(active, { force: true });
    });
    slot.append(toggle);
  }
  const active = project ?? document.getElementById('nc-project')?.value ?? '';
  if (syncChoice) {
    toggle.checked = savedShipWhenDoneForProject(active);
    if (lastComposerSaveFailed && lastComposerSaveFailed !== shipWhenDoneProjectKey(active)) {
      lastComposerSaveFailed = '';
    }
  }
  const preview = projectShipPreviewState(active, { config });
  toggle.about = shipWhenDoneAbout(preview);
  slot.hidden = Boolean(slot.closest('[data-evals]'));
  if (active && (refreshPreview || (fetchIfMissing && !projectPreviewCache.has(shipWhenDoneProjectKey(active)) && !projectPreviewErrors.has(shipWhenDoneProjectKey(active))))) {
    loadProjectShipPreview(active, { force: refreshPreview });
  }
}

// The server ships on its own watch loop, so while Ship when done is on the
// page asks again now and then to learn when an attempt stopped.
const RECHECK_MS = 5000;

const stateUrl = runId => `/api/ship-when-done/runs/${encodeURIComponent(runId)}`;

// A run's Ship when done as the server holds it: `{available, enabled,
// action, error}`, or null when Orc could not say.
export async function loadShipWhenDone(runId) {
  try {
    const response = await fetch(stateUrl(runId), { cache: 'no-store' });
    return response.ok ? await response.json() : null;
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

// The Chat button's tooltip: the same outcome sentence as the Build now
// composer, keeping the planning hint and shortcut hint in Chat.
export function chatShipWhenDoneDetail({
  action = '', target = null, noRemote = false, prUrl = null,
  deploy = '', loading = false, blocker = '', planRun = false, key = '',
} = {}) {
  const outcome = shipWhenDoneOutcome({ action, target, noRemote, prUrl, deploy, loading, blocker });
  const text = planRun
    ? `Starts the build once the plan is ready. ${outcome}`
    : outcome;
  return `${text}${key ? ` · ${key}` : ''}`;
}

const shown = element => Boolean(element?.isConnected && !element.hidden && element.getClientRects().length);

// ⌘S (Settings → Keyboard shortcuts) presses whichever Ship when done button is
// on screen: the new-run composer's, else the open run's Chat. A field that
// saves on ⌘S, such as the Instructions editor, claims the key first.
function pressShownToggle(event, chatButton) {
  if (event.defaultPrevented || !shortcutMatches('auto-merge', event)) return;
  const target = [document.getElementById('nc-auto-merge'), chatButton].find(shown);
  if (!target) return;
  event.preventDefault();
  if (!event.repeat) target.click();
}

export function startShipWhenDone() {
  syncLaunchToggle();
  window.addEventListener('orc-newconv-ready', event => {
    syncLaunchToggle({ root: event?.detail?.root || document });
  });
  window.addEventListener('orc-project-changed', event => {
    syncLaunchToggle({
      project: event?.detail?.project ?? null,
      config: event?.detail?.config || null,
      refreshPreview: true,
    });
  });
  window.addEventListener('orc-config-changed', event => {
    projectPreviewCache.clear();
    syncLaunchToggle({ config: event?.detail?.config || null, syncChoice: false, refreshPreview: true });
  });
  window.addEventListener('orc-ship-preview-changed', event => {
    const project = event?.detail?.project ?? null;
    if (project && project === (document.getElementById('nc-project')?.value || '')) {
      syncLaunchToggle({ project, syncChoice: false, fetchIfMissing: false });
    }
  });

  // One button per Chat; `view` is the last state the server sent for its run.
  let button = null, buttonTooltip = null, view = null, saving = false, latest = null, loadVersion = 0;
  setInterval(() => {
    if (view?.enabled && !saving && button?.isConnected && latest) load(latest);
  }, RECHECK_MS);

  const paint = () => {
    if (!button || !latest) return;
    button.hidden = latest.mode === 'readonly' || !view || view.available === false;
    const on = !!view?.enabled;
    // Chat keeps the last answer until the server's arrives.
    if (view) latest.setPlanStart(on);
    button.classList.toggle('is-active', on);
    button.control?.setAttribute('aria-pressed', String(on));
    buttonTooltip?.refresh();
    const error = view?.error && !latest.meta?.mergeQueued && view.error !== 'run is already queued'
      ? view.error : '';
    latest.setStatus(on && error ? `Ship when done stopped: ${error}` : '', 'error');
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
    loadVersion += 1;
    const enabled = !view.enabled;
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
    else if (context.meta?.route === 'planning-session') {
      announce(`Ship when done on. Once the plan is ready, Orc starts the build and ${ACTIONS[view.action] || 'ships it'}.`);
    } else {
      announce(`Ship when done on. When the run is done, Orc ${ACTIONS[view.action] || 'ships it'}.`);
    }
  };

  const render = context => {
    if (latest?.runId !== context.runId) {
      view = null;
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
          planRun: latest?.meta?.route === 'planning-session',
          key: shortcutHint('auto-merge'),
        }),
      });
    }
    paint();
    load(context);
  };

  document.addEventListener('keydown', event => pressShownToggle(event, button));
  window.addEventListener('orc-config-changed', () => {
    if (!latest) return;
    paint();
    load(latest);
  });

  extendChatComposer(render);
}
