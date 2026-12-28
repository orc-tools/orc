// "Did you know" tips: when the mouse does something that has a keyboard
// shortcut, Orc now and then names the shortcut in a notification. What keeps
// them quiet:
// - a tip waits for TIP_USES mouse uses of its control in one session;
// - none in the first TIP_GRACE_MS after Orc opens, none while another
//   notification is on screen, and at most one per TIP_GAP_MS;
// - a shortcut already pressed, or picked from Orc.app's menu or the command
//   palette (both show its keys), never gets a tip;
// - a tip that has closed, however it closed, never comes back;
// - Settings → Keyboard shortcuts → Show "Did you know" tips (ui.shortcutTips)
//   turns them all off.
// What has closed and what is known lives in ui.shortcutTipsSeen in
// ~/.orc/config.json, so it holds across Orc.app, the browser and restarts.
import { $ } from './core.js';
import { toast } from './toast.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';
import { fetchConfigData, saveUiConfig } from './config-data.js';
import { syncSettingsUi } from './settings-state.js';

export const TIP_USES = 3;
export const TIP_GRACE_MS = 3 * 60 * 1000;
export const TIP_GAP_MS = 24 * 60 * 60 * 1000;
const TIP_TOAST_MS = 15000;
// Opening the model picker and then picking a model is one use, not two.
const TIP_USE_DEBOUNCE_MS = 1500;

const pressKey = (what) => ([key]) => ['Press ', { key }, ` ${what}`];

// `target` is the control the mouse uses; `commands` the shortcuts that do the
// same, whose keys `text` names. The first match counts, so what sits in the model
// picker comes before the picker.
export const SHORTCUT_TIPS = [
  {
    id: 'effort', target: '#nc-effort, #nc-whole-effort', commands: ['effort-down', 'effort-up'],
    text: ([down, up]) => ['You can change the effort without the mouse: ', { key: down }, ' lowers it, ', { key: up }, ' raises it.'],
  },
  { id: 'fast', target: '#nc-fast, #nc-whole-fast', commands: ['fast-mode'], text: pressKey('in the composer to turn Fast mode on or off.') },
  { id: 'model', target: '#nc-model, #nc-whole-model', commands: ['model-picker'], text: pressKey('to choose a model from anywhere in Orc.') },
  { id: 'build-mode', target: '#nc-start [data-start-choice]', commands: ['build-mode'], text: pressKey('in the composer to open the Build menu.') },
  { id: 'settings', target: '#settings-btn', commands: ['settings'], text: pressKey('to open or close Settings.') },
  { id: 'terminal', target: '#links .terminal-chip', commands: ['terminal'], text: pressKey('to show or hide the terminal.') },
  { id: 'search', target: '#search-open, #search-box', commands: ['search'], text: pressKey('to search your runs.') },
];

// The saved state, read from a config's `ui`.
export function readTipState(ui) {
  const seen = ui?.shortcutTipsSeen && typeof ui.shortcutTipsSeen === 'object' ? ui.shortcutTipsSeen : {};
  const list = value => (Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
  return {
    on: ui?.shortcutTips !== false,
    retired: new Set(list(seen.retired)),
    known: new Set(list(seen.known)),
    lastShownAt: Number.isFinite(seen.lastShownAt) ? seen.lastShownAt : 0,
  };
}

export function tipStateForConfig(state) {
  return { retired: [...state.retired].sort(), known: [...state.known].sort(), lastShownAt: state.lastShownAt };
}

// The keys a tip names, or null when one of its shortcuts has been removed.
export function tipKeys(tip, hint = shortcutHint) {
  const keys = tip.commands.map(id => hint(id));
  return keys.every(Boolean) ? keys : null;
}

// Whether `tip` may show now. `uses` is how often the mouse used its control
// this session, `sinceOpen` how long ago Orc opened, `busy` whether another
// notification is on screen.
export function tipDue(tip, { state, uses, now, sinceOpen, busy, keys }) {
  return Boolean(state.on && keys && !busy
    && uses >= TIP_USES && sinceOpen >= TIP_GRACE_MS
    && !state.retired.has(tip.id) && !state.known.has(tip.id)
    && now - state.lastShownAt >= TIP_GAP_MS);
}

// What is known before the config has been read is kept and saved once it
// has, so a shortcut pressed straight after opening Orc still counts.
let tipState = readTipState({});
let tipLoaded = false;
const tipUses = new Map();    // tip id -> mouse uses this session
const tipLastUse = new Map(); // tip id -> time of the last counted use
let tipShowing = false;

function tipSave() {
  if (!tipLoaded) return;
  const seen = tipStateForConfig(tipState);
  saveUiConfig({ shortcutTipsSeen: seen })
    .then(saved => syncSettingsUi({ shortcutTipsSeen: seen }, saved))
    .catch(() => {});
}

// A config read later (another window, Settings) keeps what this page learnt.
export function tipAdopt(ui) {
  const next = readTipState(ui);
  const learnt = [...tipState.retired].some(id => !next.retired.has(id))
    || [...tipState.known].some(id => !next.known.has(id));
  for (const id of tipState.retired) next.retired.add(id);
  for (const id of tipState.known) next.known.add(id);
  next.lastShownAt = Math.max(next.lastShownAt, tipState.lastShownAt);
  tipState = next;
  tipLoaded = true;
  if (learnt) tipSave();
}

function tipMarkKnown(tips) {
  const fresh = tips.filter(tip => !tipState.known.has(tip.id));
  if (!fresh.length) return;
  for (const tip of fresh) tipState.known.add(tip.id);
  tipSave();
}

// A shortcut run from Orc.app's menu or the command palette, which never
// reach the page as a key press.
export function noteShortcutUsed(commandId) {
  tipMarkKnown(SHORTCUT_TIPS.filter(tip => tip.commands.includes(commandId)));
}

// The window bridges Orc.app's menu (and the command palette) call for a
// shortcut. Running one counts as knowing its keys, which the menu and the
// palette both show. orcProjectOrTerminalShortcut is the name an older
// Orc.app calls for ⌘J.
const TIP_BRIDGES = {
  orcOpenModelPicker: 'model-picker', orcRunFastModeShortcut: 'fast-mode', orcOpenSettings: 'settings',
  orcToggleTerminal: 'terminal', orcProjectOrTerminalShortcut: 'terminal',
};

// Each bridge is wrapped whenever its module sets it, before or after this.
export function wrapTipBridges(host) {
  for (const [name, commandId] of Object.entries(TIP_BRIDGES)) {
    let wrapped;
    const store = run => {
      wrapped = typeof run === 'function'
        ? (...args) => { noteShortcutUsed(commandId); return run(...args); }
        : run;
    };
    store(host[name]);
    Object.defineProperty(host, name, { configurable: true, enumerable: true, get: () => wrapped, set: store });
  }
}

async function turnTipsOff() {
  tipState.on = false;
  const control = $('set-shortcut-tips');
  if (control) control.checked = false;
  try {
    syncSettingsUi({ shortcutTips: false }, await saveUiConfig({ shortcutTips: false }));
  } catch {}
}

function showTip(tip, keys) {
  tipShowing = true;
  tipState.lastShownAt = Date.now();
  tipSave();
  toast('Did you know?', {
    kind: 'tip',
    description: tip.text(keys),
    duration: TIP_TOAST_MS,
    actions: [{ label: 'Got it' }, { label: 'Turn off tips', onClick: () => { turnTipsOff(); } }],
    onDismiss: () => {
      tipShowing = false;
      tipState.retired.add(tip.id);
      tipSave();
    },
  });
}

function noteMouseUse(tip) {
  const now = Date.now();
  if (now - (tipLastUse.get(tip.id) || 0) < TIP_USE_DEBOUNCE_MS) return;
  tipLastUse.set(tip.id, now);
  const uses = (tipUses.get(tip.id) || 0) + 1;
  tipUses.set(tip.id, uses);
  if (!tipLoaded || tipShowing) return;
  const keys = tipKeys(tip);
  const busy = Boolean(document.querySelector('#toast-region .toast:not([data-removed])'));
  if (tipDue(tip, { state: tipState, uses, now, sinceOpen: performance.now(), busy, keys })) showTip(tip, keys);
}

function tipForEvent(event) {
  const path = event.composedPath?.() || [event.target];
  return SHORTCUT_TIPS.find(tip => path.some(el => el?.matches?.(tip.target))) || null;
}

let tipsStarted = false;

export function startShortcutTips() {
  if (tipsStarted) return;
  tipsStarted = true;
  fetchConfigData().then(data => tipAdopt(data?.config?.ui)).catch(() => {});
  wrapTipBridges(window);
  window.addEventListener('orc-config-changed', event => tipAdopt(event.detail?.config?.ui));
  // A touch has no keyboard to suggest.
  document.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' || event.button > 0) return;
    const tip = tipForEvent(event);
    if (tip) noteMouseUse(tip);
  }, true);
  document.addEventListener('keydown', event => {
    if (event.repeat) return;
    tipMarkKnown(SHORTCUT_TIPS.filter(tip => tip.commands.some(id => shortcutMatches(id, event))));
  }, true);
}
