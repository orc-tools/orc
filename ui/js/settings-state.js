// Shared settings state and pure helpers used across the shell without pulling
// in the full Settings screen.

import { normPath } from './config-data.js';
import { runProjectPath } from './filters.js';
import { knownPrPushAction } from './run-presentation.js';

export function projectName(path) {
  const text = String(path || '');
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
  const key = normPath(path).toLowerCase();
  if (!Array.isArray(configured)) return projectSettingsHash(normPath(path)).slice(1);
  const project = configured.find(candidate => [candidate.key, candidate.path]
    .some(value => typeof value === 'string' && value && normPath(value).toLowerCase() === key));
  return project ? projectSettingsHash(project.key || project.path).slice(1) : 'settings/projects';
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
// Merge to branch is a project's own choice, never the default: a branch
// belongs to one repository. It saves as Merge to main plus `mergeBranchMode`
// (merge_target.py), so everything that merges reads it as `merge`.
export const MERGE_TO_BRANCH = 'merge-branch';
export const MERGE_BRANCH_MODES = ['fixed', 'ask'];
export const PROJECT_SHIP_ACTIONS = [...SHIP_ACTIONS, { value: MERGE_TO_BRANCH, label: 'Merge to branch' }];
export const DEFAULT_SHIP_ACTION = 'pr';
export const knownShipAction = value => SHIP_ACTIONS.some(known => known.value === value) ? value : '';
export const shipActionLabel = value => PROJECT_SHIP_ACTIONS.find(action => action.value === value)?.label || value;
// Mirrors merge_target.mode: "fixed" or "ask" for a Merge to branch project.
export const projectMergeBranchMode = entry =>
  entry?.shipAction === 'merge' && MERGE_BRANCH_MODES.includes(entry?.mergeBranchMode) ? entry.mergeBranchMode : '';
// The project's own choice as its Ship action menu shows it: Merge to branch
// for a Merge to main that names its branch mode, else projectShipOverride.
export const projectShipChoice = entry => projectMergeBranchMode(entry) ? MERGE_TO_BRANCH : projectShipOverride(entry);
export function defaultShipAction(config) {
  return knownShipAction(config?.shipAction) || DEFAULT_SHIP_ACTION;
}
// The project's own Ship action, or '' when it uses the default.
export function projectShipOverride(entry) {
  return knownShipAction(entry?.shipAction) || (entry?.offerMergeToMain === false ? 'pr' : '');
}
// Mirrors offer_ship_when_done in project_settings.py: on unless saved off.
export const offerShipWhenDone = config => config?.offerShipWhenDone !== false;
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
export let settingsDeferredData = null;
export const setSettingsDeferredData = value => { settingsDeferredData = value; };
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

let unsavedInstructionsCheck = () => false;
export function registerUnsavedInstructions(fn) { unsavedInstructionsCheck = fn; }
export function hasUnsavedInstructions() { return unsavedInstructionsCheck(); }
