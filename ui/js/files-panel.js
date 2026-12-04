import { $, announce } from './core.js';
import { mountBrowser } from './files-browser.js';
import { panelHtml } from './files-browser-panel.js';

let provider = null;
let pending = null;
let started = false;
let value = { actions: [], defaultAction: '', presets: [] };
let browser = null;

export const filesPanelAvailable = () => Boolean(provider);
export const fileActions = () => provider?.actions() || [];
export const fileActionPresets = () => value.presets;
export function showFilesPanel(run) { provider?.show(run); }
export function hideFilesPanel() { provider?.hide(); }
export function openRunFile(runId, path, lines = null) {
  pending = { runId, path, lines };
  if (provider) provider.open(runId, path, lines);
  else announce('Files browser is still starting.');
}
export async function runFileAction(runId, path, action) {
  if (!provider) throw new Error('Files browser is still starting.');
  return provider.execute(runId, path, action);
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
    window.dispatchEvent(new Event('orc-files-actions-changed'));
  }
  return { actions: structuredClone(value.actions), defaultAction: value.defaultAction };
}

export function fileActionsSettingsHtml() {
  return '<div class="settings-card" id="file-actions-card" data-settings-anchor="file-actions"></div>';
}

export function startFilesBrowser() {
  if (started) return;
  const view = $('run-panel-files');
  if (!view) return;
  started = true;
  view.innerHTML = panelHtml;
  const actions = () => [...value.actions].sort((a, b) => Number(b.id === value.defaultAction) - Number(a.id === value.defaultAction));
  const execute = async (runId, path, action) => {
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
  };
  browser = mountBrowser({ signal: new AbortController().signal, actions, execute, stylesReady: Promise.resolve() });
  provider = { ...browser, actions, execute };
  if (pending) provider.open(pending.runId, pending.path, pending.lines);
  window.dispatchEvent(new Event('orc-files-provider-changed'));
  requestFileActions().catch(error => { announce(error.message); });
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
