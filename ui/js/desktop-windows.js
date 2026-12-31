// orc-ui: Orc's desktop windows. Orc.app and the Windows app open any number of
// them, each on this computer's Orc or a linked one's, and join them as the
// tabs of one window. The app owns the windows. This page asks it for one, says
// what it is showing so a tab has a name, and hears how many there are.
// In a browser only Watch is available, as a regular popup.

import { $, isOtherComputerWindow, runById, toast } from './core.js';
import { launchLaptops, refForRunId } from './linked-runs.js';
import { desktopWindowBridge, shortcutMatches } from './shortcuts.js';

export const hasDesktopWindows = () => Boolean(desktopWindowBridge());
const ask = (action, detail = {}) => desktopWindowBridge()?.postMessage({ action, ...detail });

// A new window on `href`: a run's `#id`, or a computer's address.
export const openInNewWindow = href => ask('open', { url: new URL(href, `${location.origin}/`).href });
export const openNewWindow = () => openInNewWindow('/');
export const focusNextWindow = () => ask('next');
export const joinWindows = () => ask('join');
export const splitTab = () => ask('split');

// A plugin's page in a borderless window that can move to another screen.
// `view` is the plugin's own view in Orc. An app without that window for this
// page shows the view in one of Orc's windows, because it would send a popup to
// the person's browser. The app only takes pages of this computer's Orc, and a
// Windows app from before plugin windows takes none.
export function openPluginWindow({ id, page, view = id }) {
  const url = new URL(page, location.href).href;
  const elsewhere = isOtherComputerWindow();
  // Orc on the Mac has it as a message handler, and Orc on Windows as a global.
  const app = elsewhere ? null : window.webkit?.messageHandlers?.orcPluginWindow ?? window.orcPluginWindow;
  if (app) return app.postMessage({ id, url });
  if (!hasDesktopWindows()) return window.open(url, id, 'popup,width=1440,height=900');
  openInNewWindow(`#${view}`);
  if (!elsewhere) toast('Opened in a normal Orc window', { description: 'Run the latest Orc installer on this computer to get the borderless one.' });
}

// The window belongs to the device in front of you. Only its data follows
// the run, whether the whole page or just this row is on a linked computer.
export function watchRun(id) {
  const ref = refForRunId(id);
  if (window.ORC_LINK_VIEW && !id.startsWith('@') && (!ref.owner || ref.owner === 'self')) {
    return toast('Still finding this computer. Try Watch again.', { tone: 'error' });
  }
  const path = `/watch/${ref.owner || 'self'}/${encodeURIComponent(ref.id)}`;
  if (hasDesktopWindows()) return ask('watch', { url: path });
  const home = launchLaptops.find(item => item.thisDevice && !item.current)?.href || location.origin;
  const popup = window.open(new URL(path, home).href, `orc-${path}`, 'popup,width=340,height=200');
  if (popup) popup.focus();
  else toast('Allow pop-ups for Orc to watch this run.', { tone: 'error' });
}

// ⌘-click, or Ctrl-click on Windows, opens a run or a computer in a new window.
export const wantsNewWindow = event => Boolean(hasDesktopWindows() && (event?.metaKey || event?.ctrlKey));

// Every Orc window, and how many of them are tabs of this one.
let open = { windows: 1, tabs: 1 };
export const canJoinWindows = () => open.windows > open.tabs;
export const canSplitTab = () => open.tabs > 1;

const VIEW_NAMES = {
  settings: 'Settings', changelog: 'Settings', instructions: 'Settings', stats: 'Activity', timings: 'Activity',
  servers: 'Server logs', vaults: 'Vaults', evals: 'Evals', new: 'New conversation',
};
function pageName() {
  const view = decodeURIComponent(location.hash.slice(1).split('/')[0]);
  if (VIEW_NAMES[view]) return VIEW_NAMES[view];
  return runById(view) ? $('title').textContent.trim() : '';
}
const computerName = () => (isOtherComputerWindow() ? launchLaptops.find(item => item.current)?.name || '' : '');

// The Windows app paints its tab strip in the page's colour.
const themeColour = $('pwa-theme-color');
let told = '';
function tellTitle() {
  const title = { title: pageName(), computer: computerName(), color: themeColour?.content || '' };
  if (JSON.stringify(title) === told) return;
  told = JSON.stringify(title);
  ask('title', title);
}

// The drafts that live in this window alone and go when it closes: a message to
// a run and its attachments, notes on a plan or its changes, a review, an
// answer, a note on a page, a pull request that did not save. A new
// conversation's draft is shared by every window, so it is not one of them.
const DRAFTS = ['orcChatDraft:', 'orcChatDraftAttachments:', 'orcPlanDraft:', 'orcChangesDraft:', 'orcDiffReview:', 'orc-answer-mode:',
  'orc-question:', 'orc-textareas:', 'orc-pr-draft:', 'orcInstructionsDraft'];
// Two of them are saved with nothing in them yet: the place reached in the
// questions, and a page's text boxes once their words are sent.
const FILLED = {
  'orc-answer-mode:': saved => saved.picked?.length || saved.notes?.trim(),
  'orc-textareas:': saved => Object.values(saved).some(text => text.trim()),
};
function holdsDraft(key) {
  const draft = DRAFTS.find(prefix => key.startsWith(prefix));
  const value = draft && sessionStorage.getItem(key)?.trim();
  if (!value || !FILLED[draft]) return Boolean(value);
  try { return Boolean(FILLED[draft](JSON.parse(value))); } catch { return false; }
}
function unsentText() {
  let kept = [];
  try { kept = Object.keys(sessionStorage).filter(holdsDraft); } catch {}
  if (!kept.length) return '';
  const runs = new Set(kept.map(key => runById(key.split(':')[1]?.split('/')[0])));
  const [run] = runs;
  return runs.size === 1 && run ? `It has a draft for “${run.meta?.title || run.id}” that you have not sent.` : 'It has a draft that you have not sent.';
}

if (hasDesktopWindows()) {
  window.orcUnsentText = unsentText;
  window.addEventListener('orc-window', event => {
    open = { windows: Number(event.detail?.windows) || 1, tabs: Number(event.detail?.tabs) || 1 };
  });
  // The window took another computer's name while this page was parked.
  window.addEventListener('orc-computer', () => {
    told = '';
    tellTitle();
  });
  window.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing) return;
    const act = shortcutMatches('new-window', event) ? openNewWindow : shortcutMatches('next-window', event) ? focusNextWindow : null;
    if (!act) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) act();
  }, true);
  window.addEventListener('hashchange', tellTitle);
  document.addEventListener('orc:launch-laptops', tellTitle);
  new MutationObserver(tellTitle).observe($('title'), { childList: true, characterData: true, subtree: true });
  if (themeColour) new MutationObserver(tellTitle).observe(themeColour, { attributes: true });
  tellTitle();
}
