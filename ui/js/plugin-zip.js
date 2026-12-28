import { esc, toast } from './core.js';
import { applyAppPlugins, loadAppTheme, notePluginChange, refreshAppPlugins, themeOnlyPlugin } from './app-plugins.js';
import { formatBytes } from './download-notice.js';
import { chooseFunMode, paintedFunMode } from './fun-modes.js';
import { loadStyle } from './lazy-css.js';
import { baseTheme, mountThemePreviews, themeFrameHtml, themeReady } from './theme-preview.js';

const ZIP_MAX_BYTES = 50 * 1024 * 1024;
const ZIP_TOO_BIG = "This zip can't be installed: the zip is over 50 MB.";

async function sendPluginZip(action, file, revision) {
  const query = new URLSearchParams({ action, name: file.name });
  if (revision !== undefined) query.set('revision', String(revision));
  const response = await fetch(`/api/app-plugins/zip?${query}`, {
    method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: file,
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Orc could not ${action} the zip (${response.status}).`);
  return body;
}

// The confirm screen's body for one checked zip. A refused zip shows what
// could be read of it, then why it can't be installed.
function pluginZipPreviewHtml(preview) {
  const name = preview.name || preview.filename;
  const versions = preview.previousVersion && preview.version && preview.previousVersion !== preview.version
    ? `v${esc(preview.previousVersion)} → v${esc(preview.version)}` : preview.version ? `v${esc(preview.version)}` : '';
  const icon = preview.icon
    ? `<img class="plugin-zip-icon" src="${esc(preview.icon)}" alt="" width="48" height="48">`
    : `<span class="plugin-zip-icon plugin-zip-letter" aria-hidden="true">${esc((name || '?').charAt(0).toUpperCase())}</span>`;
  const origin = [preview.id ? `<code>${esc(preview.id)}</code>` : '', `from ${esc(preview.filename)}`, formatBytes(preview.size)]
    .filter(Boolean).join(' · ');
  const adds = (preview.adds || []).map(row => `<li>${esc(row.text)}${row.code?.length
    ? ` ${row.code.map(item => `<code>${esc(item)}</code>`).join(', ')}` : ''}</li>`).join('');
  const needs = (preview.requires || []).map(need => `<li>${esc(need.name)} <span class="${need.on ? 'plugin-zip-on' : 'plugin-zip-off'}">· ${
    need.on ? 'on' : need.installed ? 'off' : 'not added'}</span></li>`).join('');
  const ready = Boolean(preview.canInstall);
  return `<div class="plugin-zip-who">${icon}<div class="plugin-zip-ident">
      <p class="plugin-zip-name"><span data-plugin-zip-name>${esc(name)}</span>${versions ? ` <span class="plugin-zip-version">${versions}</span>` : ''}</p>
      <p class="plugin-zip-origin">${origin}</p></div></div>
    ${preview.description ? `<p class="plugin-zip-desc">${esc(preview.description)}</p>` : ''}
    ${ready && preview.themeOnly && Object.keys(preview.colours || {}).length
      ? `<div class="plugin-zip-theme" data-theme-card><div class="theme-card-screen" data-theme-screen>${themeFrameHtml()}</div></div>` : ''}
    ${ready && !preview.themeOnly && adds ? `<h4 class="plugin-zip-heading">What it adds</h4><ul class="plugin-zip-list">${adds}</ul>` : ''}
    ${ready && needs ? `<h4 class="plugin-zip-heading">Needs</h4><ul class="plugin-zip-list">${needs}</ul>` : ''}
    ${ready && preview.trust === 'runs-code' ? '<p class="plugin-zip-warn">This plugin runs its own code with your permissions on this computer. Install it only if you trust where the zip came from.</p>' : ''}
    <p class="plugin-zip-error" role="alert" data-plugin-zip-error${preview.error ? '' : ' hidden'}>${esc(preview.error || '')}</p>`;
}

// Settings and the rest of the window share a single review. A late check
// for a dismissed file must never replace the file being confirmed.
let reviewing = false;
export async function checkPluginZip(file, onPlugin) {
  if (reviewing || !window.ORC_APP_PLUGINS?.canManage) return;
  reviewing = true;
  const dialog = document.createElement('orc-dialog');
  dialog.id = 'plugin-zip-dialog';
  dialog.className = 'plugin-zip-dialog';
  dialog.setAttribute('heading', 'Install a plugin');
  const controller = new AbortController();
  dialog.addEventListener('close', () => {
    controller.abort();
    dialog.remove();
    reviewing = false;
  }, { once: true });
  const closeOnly = '<orc-button variant="secondary" data-plugin-zip-close autofocus>Close</orc-button>';
  const fill = (body, footer) => {
    dialog.innerHTML = `<div class="plugin-zip">${body}</div><div slot="footer" class="plugin-zip-actions">${footer}</div>`;
    dialog.querySelector('[data-plugin-zip-close]').onclick = () => dialog.close();
  };
  try {
    await loadStyle('/settings.css');
  } catch (error) {
    reviewing = false;
    toast('Could not open the plugin preview', { tone: 'error', description: error.message });
    return;
  }
  document.body.append(dialog);
  fill(`<p class="settings-note" role="status">Checking ${esc(file.name)}…</p>`, closeOnly);
  dialog.show();
  let preview;
  try {
    if (file.size > ZIP_MAX_BYTES) throw new Error(ZIP_TOO_BIG);
    preview = await sendPluginZip('check', file);
  } catch (error) {
    preview = { filename: file.name, size: file.size, error: error.message };
  }
  if (!dialog.open) return;
  // Automations travel as a zip too. Their own page asks what they need before adding them.
  if (preview.automations) {
    dialog.close();
    document.dispatchEvent(new CustomEvent('orc:automations-offer', { detail: preview.automations }));
    return;
  }
  const update = preview.previousVersion && preview.previousVersion !== preview.version;
  const action = update ? 'Update' : 'Install';
  if (preview.themeOnly) dialog.setAttribute('heading', `${action} this theme?`);
  fill(pluginZipPreviewHtml(preview), preview.canInstall
    ? `<orc-button variant="secondary" data-plugin-zip-close>Cancel</orc-button><orc-button variant="primary" data-plugin-zip-install>${action} and ${preview.themeOnly ? 'apply' : 'turn on'}</orc-button>`
    : closeOnly);
  const base = baseTheme(window.ORC_APP_PLUGINS.plugins);
  const card = dialog.querySelector('[data-theme-card]');
  if (card && base) {
    const models = mountThemePreviews(dialog, controller.signal);
    models.show(card, base, base, preview);
    models.fit();
  } else card?.remove();
  dialog.querySelector('[data-plugin-zip-close]').focus();
  const button = dialog.querySelector('[data-plugin-zip-install]');
  if (!button) return;
  button.onclick = async () => {
    if (button.hasAttribute('disabled')) return;
    const previous = window.ORC_APP_PLUGINS;
    if (!previous.canManage) return;
    button.toggleAttribute('disabled', true);
    button.textContent = 'Installing…';
    dialog.querySelector('[data-plugin-zip-close]').textContent = 'Close';
    let result;
    try {
      notePluginChange();
      result = await sendPluginZip('install', file, preview.revision ?? previous.revision);
      await applyAppPlugins(result);
      const installed = result.plugins.find(plugin => plugin.id === result.installedId);
      if (preview.themeOnly && themeOnlyPlugin(installed)) {
        if (!themeReady(installed)) throw new Error(installed.error || 'The theme is not ready.');
        const id = installed.contributes.theme.id;
        await loadAppTheme(id);
        await chooseFunMode(id, paintedFunMode());
        dialog.close();
        toast(`${installed.name} installed`, { tone: 'success' });
        return;
      }
      dialog.close();
      const firstInstall = !previous.plugins.some(plugin => plugin.id === result.installedId && plugin.installed);
      if (onPlugin) onPlugin(result, installed, firstInstall);
      else toast(result.message || `Installed ${installed?.name || preview.name}.`, { tone: 'success' });
    } catch (failure) {
      const error = dialog.querySelector('[data-plugin-zip-error]');
      error.textContent = result ? `Installed, but could not activate. ${failure.message}` : failure.message;
      error.hidden = false;
      if (!dialog.open) toast(error.textContent, { tone: 'error' });
      button.remove();
      if (!result) {
        error.textContent += ' Drop the zip again to check it.';
        await refreshAppPlugins().catch(() => {});
      }
    }
  };
}
