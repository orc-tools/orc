// Settings → Appearance: the theme in use, shown by its own two pictures,
// and a list for switching themes on and off. Picking one happens on the
// Themes page (ui/js/theme-page.js).

import { $, esc, setThemeMode, themeMode } from './core.js';
import { canSwitchPlugin, isPrivatePlugin, mutateTheme, pluginOn, refreshAppPlugins, switchAction } from './app-plugins.js';
import {
  basicsAccents, customAccentHex, isCustomAccent, paintedFunMode, savedBasicsAccent, savedCustomAccent,
  savedFunMode, setBasicsAccent,
} from './fun-modes.js';
import { checkoutPlugins, downloadPrivatePlugin } from './finder.js';
import { animationsOff, onReducedMotionChange, reducedMotion, setAnimationsOff } from './motion.js';
import { onSendOffsChange, playYeet, sendOffsEnabled, setSendOffsEnabled } from './send-offs.js';
import {
  ACTION_ICONS, HUB_ICONS, canExportPlugin, countPluginGroups, exportButtonHtml, iconButtonHtml, pluginGroupHtml, pluginIconHtml, pluginSwitchHtml,
  pluginTileHtml, trustChipHtml,
} from './plugin-settings.js';
import { revealSettingsAnchor } from './settings.js';
import { settingsRowHtml } from './settings-sections.js';
import {
  baseTheme, isThemePlugin, mountThemePreviews, themeDescription, themeFrameHtml, themeName, themePictures, themeReady,
} from './theme-preview.js';

const galleryMounts = new WeakMap();
const themeGroup = plugin => (isPrivatePlugin(plugin) ? 'private' : 'public');

// What a row is built from. Whether the theme is installed is left out, so
// switching one on keeps its row and the focus in it.
const cardKey = (plugin, state, exportable) => JSON.stringify([
  themeName(plugin), plugin.description, plugin.digest, plugin.private, plugin.bundled, plugin.required, state.canManage, state.canSwitch,
  plugin.trust, plugin.linked, plugin.message, plugin.error, plugin.state === 'stopping', exportable,
]);

function themeRowHtml(plugin, state, exportable) {
  const id = esc(plugin.id);
  const nameId = `theme-card-name-${id}`;
  // On lists the theme on the Themes page, installing it first; off keeps its files.
  const toggle = canSwitchPlugin(plugin, state) ? pluginSwitchHtml(plugin, `Show ${themeName(plugin)} on the Themes page`) : '';
  // As in the plugin hub, only a package installed by hand can really be deleted; Orc keeps its own.
  const remove = toggle && state.canManage && plugin.installed && !plugin.bundled
    ? iconButtonHtml('remove', 'Remove', nameId, 'settings-btn-inline app-plugin-remove') : '';
  const retry = state.canManage && ['stopping', 'error'].includes(plugin.state) ? iconButtonHtml('apply', 'Apply again', nameId) : '';
  const notes = [
    plugin.linked ? `<p class="settings-note theme-card-linked">Orc reads <code>${esc(plugin.linked)}</code> directly, so saved edits show within a few seconds.</p>` : '',
    plugin.message ? `<p class="settings-note">${esc(plugin.message)}</p>` : '',
    plugin.error ? `<orc-accordion label="Error details"><pre>${esc(plugin.error)}</pre></orc-accordion>` : '',
  ].join('');
  return `<article class="theme-row" data-theme-card="${id}" data-theme-id="${esc(plugin.contributes.theme.id)}">
    ${pluginIconHtml(plugin)}
    <span class="theme-row-words"><span class="theme-row-name" id="${nameId}">${esc(themeName(plugin))}</span><span class="theme-row-desc">${esc(plugin.description)}</span></span>
    <span class="theme-row-end">${trustChipHtml(plugin)}${retry}${remove}${exportable ? exportButtonHtml(plugin, themeName(plugin)) : ''}${toggle || '<span class="settings-hint">Always on</span>'}</span>
    ${notes}
  </article>`;
}

// The theme in use, large: its two pictures, or its live model when its
// package has none. All of it opens the Themes page.
function themeNowHtml(plugin, mode) {
  const pictures = themePictures(plugin, mode);
  const screens = pictures.map(src => `<img src="${esc(src)}" alt="">`).join('')
    || `<span class="theme-card-screen" data-theme-screen>${themeFrameHtml()}</span>`;
  return `<button type="button" class="theme-now-screens${pictures.length ? '' : ' theme-now-model'}" data-theme-open aria-label="${esc(themeName(plugin))}, open Themes">${screens}</button>
    <div class="theme-now-line"><span class="theme-row-words"><span class="theme-row-name">${esc(themeName(plugin))}</span><span class="theme-row-desc">${esc(themeDescription(plugin))}</span></span>
      <button type="button" class="settings-btn-inline" data-theme-open>Change theme</button></div>`;
}

const CUSTOM_ACCENT_HINT = 'Paste any colour. Orc picks a lighter shade for dark mode.';
const accentChoiceHtml = (value, label, checked, extra = '') => `<label${extra}>
              <input type="radio" name="basics-accent" value="${value}"${checked ? ' checked' : ''}>
              <span>${label}</span>
            </label>`;
function basicsAccentOptionsHtml() {
  const saved = savedBasicsAccent();
  const custom = savedCustomAccent();
  return `<fieldset class="basics-accent-options">
            <legend>Basics accent</legend>
            <div class="basics-accent-choices">${basicsAccents.map(id => accentChoiceHtml(id, id[0].toUpperCase() + id.slice(1), id === saved, ` style="--swatch:var(--basics-${id})"`)).join('')}
              ${accentChoiceHtml('custom', 'Custom', isCustomAccent(saved), ` class="basics-accent-custom" style="--custom-swatch:${custom}"`)}</div>
            <div class="basics-accent-hex"${isCustomAccent(saved) ? '' : ' hidden'}>
              <label for="basics-accent-hex">Hex</label>
              <span class="basics-accent-hex-field" style="--custom-swatch:${custom}"><input type="text" id="basics-accent-hex" data-settings-anchor="basics-accent-hex" value="${custom.toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off" autocapitalize="off" aria-describedby="hint-basics-accent-hex"></span>
              <span class="settings-hint" id="hint-basics-accent-hex">${CUSTOM_ACCENT_HINT}</span>
            </div>
          </fieldset>`;
}

const COLOR_SCHEME_HINT = 'Follow your operating system or pick Light or Dark.';
const MOTION_HINT = 'Reduces character animations and background effects such as moving emojis and fireflies. Settle animations still play, and send-offs stay off. Saved in this browser only; until you choose here, it follows the Animations answer from the installer.';
// Send-offs are full-screen motion, so Reduce animations or the system's
// reduced motion greys out their switch, shows it off and says why.
const sendOffsHeldText = () => (animationsOff()
  ? 'Off while Reduce animations is on, since send-offs are full-screen motion.'
  : 'Off while your system reduces motion, since send-offs are full-screen motion.');
// Basics has no characters: its send-off is type and a line in the accent.
const sendOffsHint = (theme = paintedFunMode()) => `Plays a full-screen scene ${theme === 'basics' ? 'in your accent colour' : "from your theme's characters"} when you choose a merge or Open PR on the Ship page. Turning it on previews a send-off. Saved in this browser only.`;

export const motionVisualsCardHtml = () => `<div class="settings-card" id="theme-settings" data-settings-anchor="motion" data-section-icon="motion">
    <fieldset class="settings-fieldset">
      <legend class="settings-label">Motion &amp; visuals</legend>
      <div class="settings-group" data-settings-anchor="appearance">
        ${settingsRowHtml('Colour scheme', `<orc-segmented id="set-theme-mode" label="Colour scheme" aria-describedby="hint-theme-mode" value="${esc(themeMode || 'system')}"><button type="button" value="system">System</button><button type="button" value="light">Light</button><button type="button" value="dark">Dark</button></orc-segmented>`,
          { hint: COLOR_SCHEME_HINT, hintId: 'hint-theme-mode', controlClass: 'theme-scheme' })}
        ${basicsAccentOptionsHtml()}
      </div>
      <div class="theme-option-item">
        <orc-switch class="settings-check" id="set-animations-off" name="set-animations-off" label="Reduce animations" description="${MOTION_HINT}"${animationsOff() ? ' checked' : ''}></orc-switch>
        <p class="settings-hint" id="hint-animations-off">${MOTION_HINT}</p>
      </div>
      <div class="theme-option-item" id="send-offs-option"${reducedMotion() ? ' data-motion-held' : ''}>
        <orc-switch class="settings-check" id="set-send-offs" name="set-send-offs" label="Send-offs" description="${sendOffsHint()}"${sendOffsEnabled() && !reducedMotion() ? ' checked' : ''}${reducedMotion() ? ' disabled' : ''}></orc-switch>
        <p class="settings-hint" id="hint-send-offs">${sendOffsHint()}</p>
        <p class="settings-note theme-option-held" id="send-offs-held"${reducedMotion() ? '' : ' hidden'}>${HUB_ICONS.lock}<span data-send-offs-held>${sendOffsHeldText()}</span></p>
      </div>
    </fieldset>
  </div>`;

export const themeGalleryCardHtml = () => `<section class="settings-card app-plugin-hub theme-gallery" id="theme-gallery" data-settings-anchor="themes" data-section-icon="palette" aria-labelledby="theme-gallery-title">
    <h3 id="theme-gallery-title" class="settings-label">Themes</h3><p role="status">Loading themes…</p>
  </section>`;

export function mountThemeGallery() {
  const card = $('theme-gallery');
  if (!card) return;
  galleryMounts.get(card)?.abort();
  const controller = new AbortController();
  galleryMounts.set(card, controller);
  const { signal } = controller;
  let state;
  let checkout = [];
  let busy = false;
  const themePlugins = () => state.plugins.filter(isThemePlugin);
  const pluginOf = node => state?.plugins.find(plugin => plugin.id === node?.closest('[data-theme-card]')?.dataset.themeCard);
  const say = (text, failed = false) => {
    const note = card.querySelector('[data-theme-message]');
    if (!note) return;
    note.classList.toggle('error', failed);
    note.textContent = text;
  };

  const previews = mountThemePreviews(card, signal);

  const markStates = () => {
    for (const item of card.querySelectorAll('[data-theme-card]')) {
      const toggle = item.querySelector('[data-plugin-switch]');
      if (toggle) toggle.checked = pluginOn(pluginOf(item));
    }
  };

  // Drawn again only when the theme, its files or light and dark change.
  const showNow = () => {
    const now = card.querySelector('[data-theme-now]');
    const plugin = themePlugins().find(item => item.contributes.theme.id === savedFunMode()) || baseTheme(state.plugins);
    const mode = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const key = JSON.stringify([plugin?.id, plugin?.digest, mode]);
    if (!now || !plugin || now.dataset.key === key) return;
    now.dataset.key = key;
    now.innerHTML = themeNowHtml(plugin, mode);
    if (now.querySelector('[data-theme-screen]')) { previews.show(now, plugin, baseTheme(state.plugins)); previews.fit(); }
  };

  const sync = () => {
    const wanted = new Set();
    const next = new Map([...card.querySelectorAll('[data-theme-grid]')].map(grid => [grid, grid.firstElementChild]));
    for (const plugin of themePlugins()) {
      wanted.add(plugin.id);
      const grid = card.querySelector(`[data-theme-grid="${themeGroup(plugin)}"]`);
      let before = next.get(grid);
      const exportable = canExportPlugin(plugin, state, checkout);
      const key = cardKey(plugin, state, exportable);
      let item = card.querySelector(`[data-theme-card="${CSS.escape(plugin.id)}"]`);
      if (item?.dataset.cardKey !== key) {
        const holder = document.createElement('template');
        holder.innerHTML = themeRowHtml(plugin, state, exportable);
        const fresh = holder.content.firstElementChild;
        fresh.dataset.cardKey = key;
        if (item) {
          if (item === before) before = item.nextElementSibling;
          item.remove();
        }
        grid.insertBefore(fresh, before);
        item = fresh;
      } else if (item !== before) {
        grid.insertBefore(item, before);
      }
      next.set(grid, item.nextElementSibling);
    }
    for (const item of card.querySelectorAll('[data-theme-card]')) {
      if (!wanted.has(item.dataset.themeCard)) item.remove();
    }
    const on = themePlugins().filter(pluginOn).length;
    card.querySelector('[data-theme-list]').setAttribute('label', `Switch themes on and off (${on} of ${wanted.size} on)`);
    countPluginGroups(card, '[data-theme-card]');
    // With no private themes there is one list, so it needs no headings.
    card.querySelector('[data-theme-groups]').classList.toggle('theme-groups-single',
      !card.querySelector('[data-plugin-group="private"] [data-theme-card]'));
    markStates();
    showNow();
  };

  const render = () => {
    if (!card.querySelector('[data-theme-grid]')) {
      card.innerHTML = `<fieldset class="settings-fieldset"><legend id="theme-gallery-title" class="settings-label">Themes</legend>
        <div class="theme-now" data-theme-now></div>
        <p class="settings-note theme-message" role="status" data-theme-message></p>
        <orc-accordion data-theme-list label="Switch themes on and off"><p class="settings-hint theme-list-hint">A theme switched off leaves the Themes page and the command palette. Its files stay.</p>
          <div class="app-plugin-sections" id="theme-gallery-groups" data-theme-groups>
            ${pluginGroupHtml('private', 'theme-group-private', 'themes', '<div class="theme-rows" data-theme-grid="private"></div>')}
            ${pluginGroupHtml('public', 'theme-group-public', 'themes', '<div class="theme-rows" data-theme-grid="public"></div>')}
          </div>
          <div class="app-plugin-foot"><button type="button" class="settings-btn-inline app-plugin-refresh-btn" data-action="refresh">${ACTION_ICONS.apply}<span>Refresh themes</span></button></div></orc-accordion>
        <orc-accordion class="settings-hint" label="Make your own theme"><p><button type="button" id="theme-generate-open" class="settings-btn-inline">Describe one and have a run build it</button></p><p><code>orc-app-plugin check /path/to/theme</code> finds missing colours, weak contrast and anything Orc does not promise themes. <code>orc-app-plugin link /path/to/theme</code> shows each saved edit here within a few seconds. <code>app-plugins/THEMING.md</code> in Orc lists every promised token and hook. A theme from outside Orc is marked No code or Runs code; code has your permissions.</p></orc-accordion></fieldset>`;
    }
    sync();
  };
  const renderLoadError = message => {
    card.innerHTML = `<fieldset class="settings-fieldset"><legend id="theme-gallery-title" class="settings-label">Themes</legend>
      <p class="settings-note error" role="status" data-theme-message>${esc(message)}</p>
      <div><button type="button" class="settings-btn-inline app-plugin-refresh-btn" data-action="refresh">${ACTION_ICONS.apply}<span>Refresh themes</span></button></div></fieldset>`;
  };

  const setBusy = on => {
    busy = on;
    card.querySelector('[data-theme-groups]')?.toggleAttribute('aria-busy', on);
    for (const toggle of card.querySelectorAll('[data-plugin-switch]')) toggle.toggleAttribute('disabled', on);
  };

  const perform = async (action, plugin, { focusSwitch = false } = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      state = action === 'refresh' ? await refreshAppPlugins() : await mutateTheme(state, action, plugin.id);
      if (signal.aborted) return;
      render();
      // A disabled switch cannot take focus, so the gallery frees its controls first.
      setBusy(false);
      const fresh = state.plugins.find(candidate => candidate.id === plugin?.id);
      if (['add', 'enable'].includes(action) && !(fresh && themeReady(fresh))) {
        throw new Error(fresh?.error || `${themeName(plugin)} did not install.`);
      }
      say(action === 'refresh' ? 'Themes are up to date.'
        : action === 'remove' ? `${themeName(plugin)} removed.`
        : action === 'disable' ? `${themeName(plugin)} is off the Themes page.`
        : ['add', 'enable'].includes(action) ? `${themeName(plugin)} is on the Themes page.` : 'Theme state applied.');
      if (action !== 'refresh') {
        const item = card.querySelector(`[data-theme-card="${CSS.escape(plugin.id)}"]`);
        const target = focusSwitch && item?.querySelector('[data-plugin-switch]');
        (target || card.querySelector('.theme-now-line [data-theme-open]'))?.focus({ preventScroll: true });
      }
    } catch (error) {
      if (signal.aborted) return;
      if (state) render(); else renderLoadError(error.message);
      say(`${error.message} Refresh themes before retrying.`, true);
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  };

  card.addEventListener('click', event => {
    const action = event.target.closest('button[data-action]');
    if (action) {
      event.stopPropagation();
      perform(action.dataset.action, pluginOf(action));
      return;
    }
    const zip = event.target.closest('button[data-private-zip]');
    if (zip) {
      const plugin = pluginOf(zip);
      downloadPrivatePlugin({ id: plugin.id, name: themeName(plugin) });
      return;
    }
    if (event.target.closest('[data-theme-open]')) location.hash = 'themes';
  }, { signal });
  // The theme is a per-browser choice, not config, so nothing here reaches Settings' autosave.
  card.addEventListener('change', event => {
    event.stopPropagation();
    if (!event.target.matches?.('[data-plugin-switch]')) return;
    const plugin = pluginOf(event.target);
    if (!plugin || busy) { markStates(); return; }
    perform(switchAction(plugin, event.target.checked), plugin, { focusSwitch: true });
  }, { signal });
  card.addEventListener('error', event => {
    if (!event.target.matches?.('img.app-plugin-icon')) return;
    const plugin = pluginOf(event.target);
    if (plugin) event.target.outerHTML = pluginTileHtml(plugin);
  }, { capture: true, signal });

  const follow = () => {
    if (!card.isConnected) { controller.abort(); return; }
    if (card.querySelector('[data-theme-grid]')) { markStates(); showNow(); }
  };
  window.addEventListener('orc-plugins-changed', () => {
    if (!card.isConnected) { controller.abort(); return; }
    state = window.ORC_APP_PLUGINS;
    render();
  }, { signal });
  // A pick made elsewhere paints the page before it saves, so the saved theme
  // is read once that pick has finished.
  window.addEventListener('orc-theme-painted', () => queueMicrotask(follow), { signal });
  window.addEventListener('storage', follow, { signal });
  window.addEventListener('orc:theme-mode', () => queueMicrotask(follow), { signal });

  mountThemeOptions(signal);
  checkoutPlugins(signal).then(found => {
    checkout = found;
    if (checkout.length && state && card.isConnected) render();
  });
  const show = fresh => {
    const first = !state;
    state = fresh;
    render();
    if (first && !card.closest('[hidden]')) revealSettingsAnchor();
  };
  // The page already holds the plugin state, so the cards paint at once. Cards
  // are keyed, so the refresh below keeps every model that did not change.
  if (window.ORC_APP_PLUGINS?.plugins) show(window.ORC_APP_PLUGINS);
  refreshAppPlugins().then(fresh => {
    if (signal.aborted || !card.isConnected) return;
    show(fresh);
  }, error => {
    if (signal.aborted) return;
    if (state) say(`${error.message} Refresh themes before retrying.`, true); else renderLoadError(error.message);
  });
}

// orc-segmented builds its radios from plain text. Decorate those same
// buttons so their names, focus and key handling stay with the control.
function mountSchemePicker(control, signal) {
  if (!control?.shadowRoot) return;
  // After a click WebKit can move focus with the arrow keys without
  // matching :focus-visible. Keep the ring until a click or focus leaves.
  control.addEventListener('keydown', event => {
    if (event.key.startsWith('Arrow') || event.key === 'Home' || event.key === 'End') control.dataset.keyboard = '';
  }, { signal });
  const clearKeyboard = () => { delete control.dataset.keyboard; };
  control.addEventListener('pointerdown', clearKeyboard, { signal });
  control.addEventListener('blur', clearKeyboard, { signal });

  const pane = (paper, ink, width = 48) => `<svg width="${width}" height="30" overflow="hidden" fill="${ink}">
    <rect width="48" height="30" fill="${paper}"/>
    <rect width="15" height="30" opacity=".12"/>
    <rect x="3" y="5" width="9" height="4" rx="2" fill="var(--accent)"/>
    <rect x="3" y="13" width="9" height="2" rx="1" opacity=".42"/>
    <rect x="3" y="19" width="6" height="2" rx="1" opacity=".42"/>
    <rect x="19" y="6" width="17.5" height="2" rx="1" opacity=".78"/>
    <rect x="19" y="11" width="25" height="2" rx="1" opacity=".38"/>
    <rect x="19" y="18" width="25" height="8" rx="4" opacity=".13"/>
    <circle cx="40" cy="22" r="2" fill="var(--accent)"/>
  </svg>`;
  const light = 'var(--scheme-light)';
  const dark = 'var(--scheme-dark)';
  const night = pane(dark, light);
  const previews = {
    system: night + pane(light, dark, 24),
    light: pane(light, dark),
    dark: night,
  };
  for (const option of control.shadowRoot.querySelectorAll('[part~="option"]')) {
    if (option.querySelector('[part~="preview"]')) continue;
    option.insertAdjacentHTML('afterbegin', `<svg part="preview" aria-hidden="true" width="48" height="30" viewBox="0 0 48 30">
      ${previews[option.value]}
      <rect x=".5" y=".5" width="47" height="29" rx="3.5" fill="none" stroke="var(--heading)" opacity=".38"/>
    </svg>`);
  }
}

function mountThemeOptions(signal) {
  const options = $('theme-settings');
  const modeControl = $('set-theme-mode');
  mountSchemePicker(modeControl, signal);
  const motionSwitch = $('set-animations-off');
  const sendOffsSwitch = $('set-send-offs');
  // Another window's switch arrives here through ui/js/motion.js and ui/js/send-offs.js.
  const sendOffsItem = $('send-offs-option');
  const sendOffsHeld = $('send-offs-held');
  const paintSendOffs = () => {
    const held = reducedMotion();
    sendOffsItem.toggleAttribute('data-motion-held', held);
    sendOffsSwitch.toggleAttribute('disabled', held);
    sendOffsSwitch.checked = sendOffsEnabled() && !held;
    sendOffsHeld.hidden = !held;
    sendOffsHeld.querySelector('[data-send-offs-held]').textContent = sendOffsHeldText();
  };
  onReducedMotionChange(() => { motionSwitch.checked = animationsOff(); paintSendOffs(); }, { signal });
  // Picking a theme on this screen changes what the hint promises. The card
  // can leave the page before its listeners do, so it keeps its own nodes.
  const sendOffsHintText = $('hint-send-offs');
  window.addEventListener('orc-theme-painted', () => {
    const hint = sendOffsHint();
    sendOffsHintText.textContent = hint;
    sendOffsSwitch.setAttribute('description', hint);
  }, { signal });
  onSendOffsChange(paintSendOffs, { signal });
  window.addEventListener('orc:theme-mode', () => {
    if (modeControl && modeControl.value !== themeMode) modeControl.value = themeMode;
  }, { signal });
  const hexRow = options.querySelector('.basics-accent-hex');
  const hexField = $('basics-accent-hex');
  const syncAccent = () => {
    const saved = savedBasicsAccent();
    const custom = savedCustomAccent();
    const selected = options.querySelector(`input[name="basics-accent"][value="${isCustomAccent(saved) ? 'custom' : saved}"]`);
    if (selected) selected.checked = true;
    hexRow.hidden = !isCustomAccent(saved);
    for (const node of options.querySelectorAll('.basics-accent-custom, .basics-accent-hex-field')) node.style.setProperty('--custom-swatch', custom);
    if (document.activeElement !== hexField) {
      hexField.value = custom.toUpperCase();
      hexField.removeAttribute('aria-invalid');
    }
  };
  // The accent follows the field once it holds a whole #rrggbb; leaving the
  // field also takes the #rgb shorthand, and marks anything else as invalid.
  const takeHex = settled => {
    const typed = hexField.value.trim().replace(/^#/, '');
    const hex = typed.length === 6 || settled ? customAccentHex(typed) : null;
    hexField.toggleAttribute('aria-invalid', settled && !hex);
    if (hex && hex !== savedBasicsAccent()) setBasicsAccent(hex);
    if (hex && settled) hexField.value = hex.toUpperCase();
  };
  window.addEventListener('orc-theme-painted', syncAccent, { signal });
  options.addEventListener('input', event => {
    event.stopPropagation();
    if (event.target === hexField) takeHex(false);
  }, { signal });
  options.addEventListener('change', event => {
    event.stopPropagation();
    if (event.target === modeControl) setThemeMode(modeControl.value);
    else if (event.target === hexField) takeHex(true);
    else if (event.target.name === 'basics-accent') {
      setBasicsAccent(event.target.value === 'custom' ? savedCustomAccent() : event.target.value);
      syncAccent();
    }
    else if (event.target === motionSwitch) setAnimationsOff(motionSwitch.checked);
    else if (event.target === sendOffsSwitch) {
      setSendOffsEnabled(sendOffsSwitch.checked);
      if (sendOffsSwitch.checked) playYeet({ word: 'Send-offs on', title: 'Send-offs on' });
    }
  }, { signal });

  $('theme-gallery').addEventListener('click', event => {
    if (event.target.closest('#theme-generate-open')) location.hash = 'new-theme';
  }, { signal });
}
