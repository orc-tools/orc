// Top-level side effects depend on this import order.

import { afterFirstPaint } from './core.js';
import './accordion.js';
import './filters.js';
import './dialogs.js';
import './control.js';
import './artifact.js';
import './activity.js';
import './app-shell.js';
import { bindCommandPalette, bindDictationShortcut, bindDocChipMenu, bindMermaid, bindSettingsSearch, bindTerminal, bindTypingFx } from './secondary-screens.js';
import './run-menu.js';
import './project-order.js';
import './sidebar-footer.js';
import './focus-mode.js';
// Paints the sidebar logo's face. Nothing else in core imports it now the
// assistant, which also draws faces, is a plugin.
import './persona.js';
import './diff-panel-state.js';
import './swipe-nav.js';
// Keep tiny shared helpers in main.js so lazy chunks do not split out <1 KB shared files.
import './session-draft.js';
import './github-cli.js';
import './theme-scenes.js';

import * as sendOffsState from './send-offs-state.js';
import { lastRunsStr } from './activity.js';
import { startUsageTracking } from './usage-tracking.js';
import { startHostTheme } from './host-theme.js';
import { startChatSettings } from './chat-settings.js';
import { startAppPlugins } from './app-plugins.js';

let linkMod = null;
let linkLoading = null;
const loadLink = () => (linkMod ? Promise.resolve(linkMod) : (linkLoading ??= import('./link.js').then(
  mod => { linkMod = mod; return mod; },
  err => { linkLoading = null; throw err; },
)));
afterFirstPaint(() => { loadLink().catch(() => {}); });
import { startOrchestrate } from './orchestrate.js';
import { startFilesBrowser } from './files-panel.js';
import { startShipWhenDone } from './ship-when-done.js';
import { startStorageWarning } from './storage-usage.js';
import { arriveFromLaptop } from './laptop-switch.js';
import { startImageMenu } from './image-menu.js';
import { startMeetingMute } from './meeting-mute.js';
import { installTextStageLinks } from './text-stage.js';

let sendOffsMod = null;
let sendOffsLoading = null;
const loadSendOffs = () => (sendOffsMod ? Promise.resolve(sendOffsMod) : (sendOffsLoading ??= import('./send-offs.js').then(
  mod => { sendOffsMod = mod; return mod; },
  err => { sendOffsLoading = null; throw err; },
)));
function lazyScene(name, options) {
  if (sendOffsMod) return sendOffsMod[name](options);
  let cancelled = false;
  let inner = null;
  let resolveShown, resolveFinished;
  const shown = new Promise(resolve => { resolveShown = resolve; });
  const finished = new Promise(resolve => { resolveFinished = resolve; });
  loadSendOffs().then(mod => {
    if (cancelled) { resolveShown(); resolveFinished(); return; }
    inner = mod[name](options);
    inner.shown.then(resolveShown, resolveShown);
    inner.finished.then(resolveFinished, resolveFinished);
  }, () => { resolveShown(); resolveFinished(); });
  return {
    shown,
    finished,
    cancel() {
      cancelled = true;
      inner?.cancel();
      resolveShown();
      resolveFinished();
    },
  };
}

// Ship and PR actions run in iframes; expose the host scene runner before
// plugins finish starting, while keeping window.orcScenes as the startup-settled hook.
const hostScenes = {
  ...sendOffsState,
  preloadSendOffs: (theme, opts) => (sendOffsMod
    ? sendOffsMod.preloadSendOffs(theme, opts)
    : loadSendOffs().then(mod => mod.preloadSendOffs(theme, opts)).catch(() => null)),
  cancelSendOff: () => sendOffsMod?.cancelSendOff(),
  playYeet: options => lazyScene('playYeet', options),
  playPrOpened: options => lazyScene('playPrOpened', options),
  mountScene: (stage, options) => {
    if (sendOffsMod) return sendOffsMod.mountScene(stage, options);
    let cancelled = false;
    let inner = null;
    loadSendOffs().then(mod => {
      if (!cancelled) inner = mod.mountScene(stage, options);
    }).catch(() => {});
    return { cancel() { cancelled = true; inner?.cancel?.(); } };
  },
  recordScene: (...args) => loadSendOffs().then(mod => mod.recordScene(...args)),
};
window.orcSceneHost = hostScenes;
bindSettingsSearch();
bindCommandPalette();
bindTerminal();
bindDictationShortcut();
bindDocChipMenu();
bindMermaid();
bindTypingFx();
startUsageTracking();
startImageMenu();
startMeetingMute();
installTextStageLinks();
// Orchestrate's presets load beside the plugins; a model picker opened
// before they arrive moves to its Presets tab when they do.
startOrchestrate();
startFilesBrowser();
startShipWhenDone();
startStorageWarning();
startHostTheme();
startChatSettings();
// Avoid top-level await in main.js: app plugins imported by startAppPlugins()
// re-import core modules via /dist/bridge/* -> /dist/main.js, which deadlocks
// ES module evaluation if main.js is still suspended at top level.
(async () => {
  await startAppPlugins();
  // After plugins, so the first usage check already knows which plugin rows to expect.
  import('./provider-usage.js').then(mod => mod.startProviderUsage()).catch(() => {});
  for (const plugin of window.ORC_APP_PLUGINS?.plugins || []) {
    if (plugin.catalogIntro) import(plugin.base + plugin.catalogIntro).then(mod => mod.offer()).catch(() => {});
  }
  window.orcScenes = hostScenes;
  arriveFromLaptop(() => lastRunsStr !== null && Boolean(linkMod?.linkChecked()));
})();
