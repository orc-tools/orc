// Shared settings state and pure helpers used across the shell without pulling
// in the full Settings screen.

import { normPath } from './config-data.js';
import { runProjectPath } from './filters.js';
import { knownPrPushAction } from './run-presentation.js';

export function projectName(project) {
  if (project?.displayName) return project.displayName;
  const text = typeof project === 'string' ? project : project?.path || project?.key || '';
  return text.split('/').filter(Boolean).pop() || text;
}
export function projectOrderFromConfigPayload(data) {
  const discovered = Array.isArray(data && data.projects) ? data.projects : [];
  const configured = (((data || {}).config || {}).ui || {}).projectOrder;
  const paths = discovered.length
    ? discovered.map(project => project.key || project.path)
    : (Array.isArray(configured) ? configured : []);
  return [...new Set(paths.filter(path => typeof path === 'string' && path)
    .map(normPath).map(path => path.toLowerCase()))];
}
export function projectSettingsHash(projectKey) {
  return `#settings/project/${encodeURIComponent(projectKey)}`;
}
// TESTABLE: which Settings page ⇧⌘, opens
// The project in view is the run's own, or the one the composer has picked on
// a project's home page. A configured project opens its page; one Settings no
// longer lists opens Projects rather than "Project not found"; no project in
// view (Home, Activity, a run under Other projects) opens Settings itself.
// `configured` is null while the config has not loaded: the page is tried.
export function projectSettingsTargetHash(hash, runList, composerProject, configured) {
  const base = String(hash || '').split('?')[0];
  let path = '';
  if (base === 'new' || base.startsWith('new/')) {
    path = String(composerProject || '').trim();
  } else {
    let id = '';
    try { id = decodeURIComponent(base.split('/')[0] || ''); } catch { id = ''; }
    const run = id ? (runList || []).find(candidate => candidate && candidate.id === id) : null;
    path = run ? runProjectPath(run) : '';
  }
  if (!path) return 'settings';
  return projectSettingsHref(path, configured).slice(1);
}

export function projectSettingsHref(path, configured) {
  if (!path) return '#settings/projects';
  if (!Array.isArray(configured)) return projectSettingsHash(normPath(path));
  const project = settingsProjectForPath(path, configured);
  return project ? projectSettingsHash(project.key || project.path) : '#settings/projects';
}

export function settingsProjectForPath(path, configured) {
  const key = normPath(path);
  const folded = key.toLowerCase();
  let fallback;
  for (const project of configured) {
    for (const alias of [project.key, project.path, project.checkoutPath, project.configKey]) {
      if (typeof alias !== 'string' || !alias) continue;
      const value = normPath(alias);
      if (value === key) return project;
      if (value.toLowerCase() === folded) fallback ??= project;
    }
  }
  return fallback;
}
// END TESTABLE: which Settings page ⇧⌘, opens

export function mergedRepoEntry(repos, projectKey) {
  if (!repos) return {};
  const target = normPath(projectKey);
  return Object.assign({}, ...Object.keys(repos)
    .filter(k => normPath(k) === target)
    .map(k => repos[k] || {}));
}

export const SHIP_ACTIONS = [
  { value: 'pr', label: 'Open PR' },
  { value: 'merge-and-push', label: 'Merge and push' },
  { value: 'yeet', label: 'Yeet it (merge, push and settle)' },
  { value: 'merge', label: 'Merge to main' },
];
// A project's own menu says how a run ships; where it merges is its own
// choice below it (Merge into), so Merge reads without "to main" there.
export const PROJECT_SHIP_ACTIONS = [
  { value: 'pr', label: 'Open PR' },
  { value: 'merge', label: 'Merge' },
  { value: 'merge-and-push', label: 'Merge and push' },
  { value: 'yeet', label: 'Yeet it (merge, push and settle)' },
];
// Merge into: the repository's default branch (''), one branch the project
// sets ("fixed"), or a branch picked on each run ("ask"). A branch belongs to
// one repository, so it is never the default for every project. It saves as
// `mergeBranchMode` beside the Ship action (merge_target.py).
export const MERGE_BRANCH_MODES = ['fixed', 'ask'];
export const MERGE_INTO_CHOICES = [
  { value: '', label: 'Default branch' },
  { value: 'fixed', label: 'A set branch' },
  { value: 'ask', label: 'Ask each run' },
];
export const DEFAULT_SHIP_ACTION = 'pr';
export const knownShipAction = value => SHIP_ACTIONS.some(known => known.value === value) ? value : '';
export const shipActionLabel = value => SHIP_ACTIONS.find(action => action.value === value)?.label || value;
// Mirrors merge_target.mode: "fixed" or "ask" for a project that merges
// into a branch of its own. Open PR has no merge to aim.
export const projectMergeBranchMode = entry =>
  entry?.shipAction !== 'pr' && MERGE_BRANCH_MODES.includes(entry?.mergeBranchMode) ? entry.mergeBranchMode : '';
export function defaultShipAction(config) {
  return knownShipAction(config?.shipAction) || DEFAULT_SHIP_ACTION;
}
// The project's own Ship action, or '' when it uses the default.
export function projectShipOverride(entry) {
  return knownShipAction(entry?.shipAction) || (entry?.offerMergeToMain === false ? 'pr' : '');
}
export function projectShipAction(config, projectPath) {
  if (!projectPath) return '';
  return projectShipOverride(mergedRepoEntry(config?.repos, projectPath)) || defaultShipAction(config);
}
// What a PR review round's push button does with the round's replies
// (project_settings.pr_push_action): the config's top-level `prPushAction`.
export const prPushActionOf = config => knownPrPushAction(config?.prPushAction);
export const SHIP_ACTION_SETTINGS_HASH = '#settings/projects/ship-action';

export let settingsData = null; // { config, configMtime, projects, home, configError? } from GET /api/config
export const setSettingsData = value => { settingsData = value; };
// What the form asked to save and has not saved yet.
export let settingsPendingConfig = null;
export const keepPendingConfig = value => { settingsPendingConfig = value; };
export let settingsDeferredData = null;
export const setSettingsDeferredData = value => { settingsDeferredData = value; };
// Settings keeps its own copy of the config and the file's mtime. A save made
// outside its form puts the same values in that copy and in any save still
// waiting, or Settings' next save would put the old ones back. The copy counts
// as current only when it was read from the file this save changed: a change
// made elsewhere before it is not in the copy, so the mtime stays old and the
// next save is refused and reads the file again.
export function syncSettingsUi(patch, { baseMtime, configMtime }) {
  // A refresh held back while Themes showed predates this save.
  setSettingsDeferredData(null);
  if (!settingsData) return;
  settingsData.config ||= {};
  for (const config of [settingsData.config, settingsPendingConfig].filter(Boolean)) {
    const ui = { ...config.ui };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete ui[key];
      else ui[key] = value;
    }
    config.ui = ui;
  }
  if (settingsData.configMtime === baseMtime) settingsData.configMtime = configMtime;
}
export let settingsViewActive = false;
export const setSettingsViewActive = value => { settingsViewActive = Boolean(value); };
export let settingsRenderedHash = null;
export const setSettingsRenderedHash = value => { settingsRenderedHash = value; };
export let settingsDirty = false;
export const setSettingsDirty = value => { settingsDirty = Boolean(value); };

export let pendingSpotlightKey = null;
export const setPendingSpotlightKey = value => { pendingSpotlightKey = value; };
export function requestSettingsSpotlight(key) {
  pendingSpotlightKey = key || null;
}

let pendingProjectSpotlightRequest = null;
let projectSpotlightHandler = null;
export function registerProjectSpotlightHandler(handler) {
  projectSpotlightHandler = handler;
  if (pendingProjectSpotlightRequest) {
    const request = pendingProjectSpotlightRequest;
    pendingProjectSpotlightRequest = null;
    handler(request.key, request.section);
  }
}
export function requestDevServerSetup(projectKey) {
  if (projectSpotlightHandler) projectSpotlightHandler(projectKey, 'dev-server');
  else pendingProjectSpotlightRequest = { key: projectKey, section: 'dev-server' };
}
export function requestDeployCommandEdit(projectKey) {
  if (projectSpotlightHandler) projectSpotlightHandler(projectKey, 'deploy-command');
  else pendingProjectSpotlightRequest = { key: projectKey, section: 'deploy-command' };
}
export function requestLiveDeploymentEdit(projectKey) {
  if (projectSpotlightHandler) projectSpotlightHandler(projectKey, 'live-deployment');
  else pendingProjectSpotlightRequest = { key: projectKey, section: 'live-deployment' };
}

let unsavedInstructionsCheck = () => false;
export function registerUnsavedInstructions(fn) { unsavedInstructionsCheck = fn; }
export function hasUnsavedInstructions() { return unsavedInstructionsCheck(); }

// Keep links to settings that moved out of General.
const MOVED_SETTINGS = {
  'settings/general/fast-mode': 'settings/account/fast-mode',
  'settings/general/pr-review': 'settings/plugin/pull-requests/pr-review',
  'settings/general/qa-window': 'settings/plugin/qa-browser/qa-window',
  'settings/general/auto-qa': 'settings/plugin/qa-browser/auto-qa',
};
export const movedSettingsHash = hash => MOVED_SETTINGS[hash] || null;
