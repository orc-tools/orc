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
import './zoom-badge.js';
import './phone-shell.js';
// Keep tiny shared helpers in main.js so lazy chunks do not split out <1 KB shared files.
import './session-draft.js';
import './github-cli.js';
import './theme-scenes.js';

import * as sendOffsState from './send-offs-state.js';
import { initialViewReady } from './activity.js';
import { startUsageTracking } from './usage-tracking.js';
import { startHostTheme } from './host-theme.js';
import { startChatSettings } from './chat-settings.js';
import { appThemeReady, startAppPlugins } from './app-plugins.js';
import { laptopArrival } from './linked-runs.js';

let linkMod = null;
let linkLoading = null;
let linkFailed = false;
const loadLink = () => (linkMod ? Promise.resolve(linkMod) : (linkLoading ??= import('./link.js').then(
  mod => { linkMod = mod; linkFailed = false; return mod; },
  err => { linkLoading = null; linkFailed = true; throw err; },
)));
if (window.orcLaptopArrival || laptopArrival || window.ORC_LINK_VIEW) loadLink().catch(() => {});
else afterFirstPaint(() => { loadLink().catch(() => {}); });
import { startOrchestrate } from './orchestrate.js';
import { startModelUpgrades } from './model-upgrades.js';
import { startFilesBrowser } from './files-panel.js';
import { startShipWhenDone } from './ship-when-done.js';
import { startStorageWarning } from './storage-usage.js';
import { arriveFromLaptop } from './laptop-switch.js';
import { loadCloud } from './connect-status.js';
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
if (!window.ORC_INSTANCE?.remote && !window.ORC_LINK_VIEW) {
  // Each starts once and only matters to someone signed in to Orc Connect.
  document.addEventListener('orc:cloud-account', ({ detail }) => {
    if (!detail.signedIn && (!detail.unavailable || detail.hostOnly)) return;
    import('./connect-pairing.js').then(mod => mod.startPairingPrompt());
    import('./connect-offers.js').then(mod => mod.startPluginOffers());
    if (detail.owner) import('./cloud-account.js').then(mod => mod.initConnectAlerts());
  });
  afterFirstPaint(loadCloud);
  // A preview starts nothing, so it offers no review buttons either.
  if (!window.ORC_INSTANCE?.preview) afterFirstPaint(() => { import('./review-prompts.js').then(mod => mod.startReviewPrompts()).catch(() => {}); });
}
startImageMenu();
startMeetingMute();
installTextStageLinks();
// Orchestrate's presets load beside the plugins; a model picker opened
// before they arrive moves to its Presets tab when they do.
startOrchestrate();
startModelUpgrades();
startFilesBrowser();
startShipWhenDone();
startStorageWarning();
startHostTheme();
startChatSettings();
arriveFromLaptop(() => appThemeReady() && initialViewReady() && Boolean(linkMod?.linkChecked() || linkFailed));
// Avoid top-level await in main.js: app plugins imported by startAppPlugins()
// re-import core modules via /dist/bridge/* -> /dist/main.js, which deadlocks
// ES module evaluation if main.js is still suspended at top level.
(async () => {
  await startAppPlugins();
  // After plugins, so the first usage check already knows which plugin rows to expect.
  import('./provider-usage.js').then(mod => mod.startProviderUsage()).catch(() => {});
  window.orcScenes = hostScenes;
})();
