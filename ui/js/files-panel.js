import { $, afterFirstPaint, announce } from './core.js';
import { reportChunkLoadError } from './chunk-load.js';
import { loadStyles } from './lazy-css.js';
import { settingsFoldHtml } from './settings-sections.js';

let pending = null;
let wantedRun = null;
let started = false;
let value = { actions: [], defaultAction: '', presets: [] };
let browser = null;
let browserPromise = null;

const actions = () => [...value.actions].sort((a, b) => Number(b.id === value.defaultAction) - Number(a.id === value.defaultAction));

async function execute(runId, path, action) {
  const name = value.actions.find(item => item.id === action)?.name || 'file action';
  announce(`Opening ${path || 'the checkout'} with ${name}…`);
  const response = await fetch(`/runs/${encodeURIComponent(runId)}/open-in`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, path }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Could not run ${name}.`);
  if (data.terminalTab || data.herdrTab) document.dispatchEvent(new CustomEvent('orc-open-terminal-tab', {
    detail: { runId, index: data.terminalTab, herdrTab: data.herdrTab, warning: data.warning },
  }));
  announce(`Opened with ${name}.`);
  return data;
}

function ensureBrowser() {
  if (browser) return Promise.resolve(browser);
  return (browserPromise ??= Promise.all([
    import('./files-browser.js'),
    import('./files-browser-panel.js'),
    loadStyles(['/files-browser.css', '/diff-panel.css']),
  ]).then(([{ mountBrowser }, { panelHtml }]) => {
    const view = $('run-panel-files');
    if (view && !view.querySelector('#run-files-tree')) view.innerHTML = panelHtml;
    browser = mountBrowser({ signal: new AbortController().signal, actions, execute, stylesReady: Promise.resolve() });
    return browser;
  }, err => {
    browserPromise = null;
    throw err;
  }));
}

export const filesPanelAvailable = () => started;
export const fileActions = () => actions();
export const fileActionPresets = () => value.presets;
export function showFilesPanel(run) {
  wantedRun = run;
  if (browser) { browser.show(run); return; }
  if (!started) return;
  ensureBrowser().then(mod => {
    if (wantedRun?.id === run?.id) mod.show(wantedRun);
  }).catch(error => reportChunkLoadError(error, { label: 'Files' }));
}
export function hideFilesPanel() {
  wantedRun = null;
  browser?.hide();
}
export function openRunFile(runId, path, lines = null) {
  pending = { runId, path, lines };
  if (browser) { browser.open(runId, path, lines); return; }
  if (!started) { announce('Files browser is still starting.'); return; }
  ensureBrowser().then(mod => {
    if (pending) {
      const next = pending;
      pending = null;
      mod.open(next.runId, next.path, next.lines);
    }
  }).catch(error => reportChunkLoadError(error, { label: 'Files' }));
}
export async function runFileAction(runId, path, action) {
  if (!started) throw new Error('Files browser is still starting.');
  return execute(runId, path, action);
}

export async function requestFileActions(options = {}) {
  const response = await fetch('/api/files-browser/actions', { ...options, cache: 'no-store' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load file actions. Reopen Settings to retry.');
  if (options.signal?.aborted) return value;
  const changed = JSON.stringify(value) !== JSON.stringify(data);
  value = data;
  if (browser && changed) {
    $('run-files-action').value = '';
    browser.paintActions();
  }
  // Chat can have a file menu open before the Files panel has ever mounted.
  if (changed) window.dispatchEvent(new Event('orc-files-actions-changed'));
  return { actions: structuredClone(value.actions), defaultAction: value.defaultAction };
}

export function fileActionsSettingsHtml() {
  return settingsFoldHtml('file-actions', 'File actions', 'Loading…', '<div id="file-actions-card"></div>');
}

export function startFilesBrowser() {
  if (started) return;
  const view = $('run-panel-files');
  if (!view) return;
  started = true;
  window.dispatchEvent(new Event('orc-files-provider-changed'));
  const loadActions = () => requestFileActions().catch(error => { announce(error.message); });
  if (typeof afterFirstPaint === 'function') afterFirstPaint(loadActions);
  else loadActions();
  window.addEventListener('focus', () => requestFileActions().catch(() => {}));
}

export function fileReferencePath(value) {
  if (typeof value !== 'string' || /[\s<>"'`?]/.test(value) || /^(?:[a-z][a-z0-9+.-]*:(?!\d+(?::\d+)?$)|\/\/)/i.test(value)) return null;
  const path = value.replace(/(?::\d+(?::\d+)?|#L\d+(?:-L?\d+)?)$/, '');
  if (path.split('/').some(part => part === '..' || part === '.git')) return null;
  if (!/^[\w./~-]+$/.test(path)) return null;
  return /\.(?:mdx?|markdown|txt|[cm]?[jt]sx?|json|ya?ml|toml|py|rb|go|rs|swift|css|scss|sh|sql|vue|svelte)$/i.test(path) ? path : null;
}
// The lines a reference names: `path:12`, `path:12:3`, `path#L12`, `path#L12-L20`.
export function fileReferenceLines(value) {
  const match = /(?::(\d+)(?::\d+)?|#L(\d+)(?:-L?(\d+))?)$/.exec(typeof value === 'string' ? value : '');
  if (!match) return null;
  const start = Number(match[1] || match[2]);
  const end = Math.max(start, Number(match[3] || start));
  return start > 0 ? { start, end } : null;
}
