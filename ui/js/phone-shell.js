import { PHONE_MEDIA } from './layout-media.js';
import { restoreTabIndicator, revealRailKey } from './core.js';
import { autoGrow } from './prompt-composer.js';
import { shortcutTypingTarget } from './shortcuts.js';

const phone = matchMedia(PHONE_MEDIA);
const portrait = matchMedia('(max-width: 540px) and (orientation: portrait)');
const viewport = window.visualViewport;
const root = document.documentElement;
const ios = CSS.supports('-webkit-touch-callout', 'none');
// An iPad keeps the desktop rail but pans for the same keyboard as an iPhone.
const fitsKeyboard = () => phone.matches || ios || root.classList.contains('orc-ios-app');

// Turns, Share and the side panel can all take room after the tabs paint.
// Reveal just the focused or selected button, without moving the page or
// pulling a manually scrolled strip back on an unchanged poll.
const tabs = document.getElementById('tabs');
let selectedTab;
function revealTab(resized) {
  if (!tabs.clientWidth) return;
  const active = tabs.querySelector('button.active');
  if (resized) restoreTabIndicator(true);
  if (resized || active?.dataset.key !== selectedTab) revealRailKey(tabs.querySelector('button:focus-visible') || active);
  selectedTab = active?.dataset.key;
}
tabs.addEventListener('focusin', event => {
  if (event.target.matches('button:focus-visible')) revealRailKey(event.target);
});
new ResizeObserver(() => revealTab(true)).observe(tabs);
new MutationObserver(() => revealTab(false)).observe(tabs, { childList: true });

// Keep scrolling local to the composer. scrollIntoView can also pan the
// document in WebKit, moving the whole shell while the keyboard slides in.
let promptFrame;
const promptLayout = new ResizeObserver(revealPrompt);
const promptSelector = '#nc-prompt, #chat-prompt';
function watchPrompt(event) {
  // Moving between fields can leave the keyboard open at the same height.
  if (!phone.matches && root.hasAttribute('data-phone-keyboard') && shortcutTypingTarget(event)) fitKeyboard();
  if (!fitsKeyboard() || !event.target.matches(promptSelector)) return;
  // A progress card can arrive above the reply after the keyboard settles.
  promptLayout.observe(event.target.closest('.nc-startbar, .chat-composer'));
  revealPrompt();
}
function revealPrompt() {
  if (promptFrame || !root.hasAttribute('data-phone-keyboard')) return;
  promptFrame = requestAnimationFrame(() => {
    promptFrame = null;
    const prompt = document.activeElement;
    if (!root.hasAttribute('data-phone-keyboard') || !prompt?.matches(promptSelector)) return;
    const scroller = prompt.closest('.nc-scroll, .chat');
    const bounds = scroller.getBoundingClientRect();
    // Leave room for the actual controls, including files, wrapped actions
    // and notices. Keep one writable line even if the rest must scroll.
    const surface = prompt.closest('.newconv-prompt');
    // On an upright phone count the Swarm above the box too, and leave
    // two lines of conversation and their spacing above the composer.
    const chat = portrait.matches && prompt.closest('.chat-composer');
    const controls = (chat || surface).offsetHeight - prompt.offsetHeight;
    prompt.style.setProperty('--prompt-room', `${bounds.height - controls - (chat ? 64 : 4)}px`);
    const composer = surface.getBoundingClientRect();
    const box = composer.height <= bounds.height ? composer : prompt.getBoundingClientRect();
    const gap = Math.min(8, (bounds.height - box.height) / 2);
    if (box.top < bounds.top + gap) scroller.scrollTop += box.top - bounds.top - gap;
    else if (box.bottom > bounds.bottom - gap) scroller.scrollTop += box.bottom - bounds.bottom + gap;
    if (prompt.selectionStart === prompt.value.length) prompt.scrollTop = prompt.scrollHeight;
  });
}

// WebKit can leave the field behind the footer when the keyboard opens or
// changes height. Scroll only the dialog body, on focus and resize, never
// on a pan: the user still needs to scroll away to the other fields.
const dialogLayout = new ResizeObserver(([{ target: body }]) => {
  if (!root.hasAttribute('data-phone-keyboard')) return;
  const box = document.activeElement.getBoundingClientRect();
  const bounds = body.getBoundingClientRect();
  const gap = Math.min(6, Math.max(0, (bounds.height - box.height) / 2));
  const top = box.top - bounds.top - gap;
  const bottom = box.bottom - bounds.bottom + gap;
  if (top < 0) body.scrollTop += top;
  else if (bottom > 0) body.scrollTop += Math.min(top, bottom);
});
document.addEventListener('focusin', ({ target }) => {
  if (!phone.matches || !target.matches('input:read-write, textarea:read-write, orc-input, orc-textarea')) return;
  // Only ordinary forms have a heading, a scrolling body and footer actions.
  // Keep the layout through blur so a button doesn't move under the tap.
  const dialog = target.closest('orc-dialog[heading][open]');
  if (!dialog?.querySelector(':scope > [slot="footer"]') || dialog.querySelector(':scope > [slot="description"]')) return;
  dialogLayout.observe(dialog.shadowRoot.querySelector('[part="body"]'));
  if (!dialog.hasAttribute('data-phone-form')) {
    dialog.setAttribute('data-phone-form', '');
    dialog.addEventListener('close', () => dialog.removeAttribute('data-phone-form'), { once: true });
  }
});
document.addEventListener('focusout', () => dialogLayout.disconnect());

// A software keyboard can shrink and pan the visual viewport without resizing
// the layout viewport. Leave pinch zoom and the standalone 100lvh fix alone.
function fitKeyboard() {
  const covered = fitsKeyboard() && viewport && Math.abs(viewport.scale - 1) < 0.01
    && Math.max(innerHeight, root.clientHeight) - viewport.height > 80;
  const closing = !covered && root.hasAttribute('data-phone-keyboard');
  if (covered) {
    root.style.setProperty('--phone-height', viewport.height + 'px');
    root.style.setProperty('--phone-top', viewport.offsetTop + 'px');
  } else {
    root.style.removeProperty('--phone-height');
    root.style.removeProperty('--phone-top');
  }
  root.toggleAttribute('data-phone-keyboard', covered);
  // In landscape the iPad mini leaves 316px for the whole page. Keep the
  // writing layout through blur so a tap still lands on Send or Build.
  root.toggleAttribute('data-pad-draft', covered && !phone.matches && viewport.height < 480
    && document.activeElement?.matches(promptSelector));
  // Require room for the row too. WebKit briefly reports a tiny viewport
  // in both dimensions as the portrait keyboard slides in.
  root.toggleAttribute('data-short-keyboard', covered && viewport.height < 200 && viewport.width >= 500);
  if (covered) revealPrompt();
  // The attachment field saves its capped height inline on each edit.
  if (closing && portrait.matches) {
    const prompt = document.getElementById('chat-prompt');
    if (prompt?.value) autoGrow(prompt);
  }
}
document.addEventListener('focusin', watchPrompt);
document.addEventListener('focusout', () => promptLayout.disconnect());
document.addEventListener('input', revealPrompt);
viewport?.addEventListener('resize', fitKeyboard);
viewport?.addEventListener('scroll', fitKeyboard);
window.addEventListener('resize', fitKeyboard);
fitKeyboard();

// A press outside the reply moves focus on mousedown. Wait for mouseup's
// hit test before unfolding the header or the button moves out from under
// the finger. This also covers the mouse events WebKit sends for a tap.
let heldPrompt;
function releaseHeader() {
  heldPrompt?.removeAttribute('data-hold-header');
  heldPrompt = null;
}
document.addEventListener('mousedown', event => {
  releaseHeader();
  if (!phone.matches || event.button !== 0) return;
  heldPrompt = document.querySelector('.newconv-prompt:focus-within #chat-prompt');
  heldPrompt?.setAttribute('data-hold-header', '');
}, true);
window.addEventListener('mouseup', releaseHeader, true);
window.addEventListener('dragstart', releaseHeader, true);
window.addEventListener('blur', releaseHeader);

// An iPhone can zoom in on the field you tap, and fitKeyboard leaves a zoomed
// page unfitted. A maximum scale stops that zoom, but it also stops a pinch in
// Orc's iPhone app, so it holds only while you type. It goes on at the press:
// WebKit can read the scale before the field's focus event.
let holdZoom;
if (ios) {
  const meta = document.querySelector('meta[name="viewport"]');
  const pinchable = meta.content;
  let typing = false;
  holdZoom = hold => {
    const content = phone.matches && hold ? pinchable + ', maximum-scale=1' : pinchable;
    if (meta.content !== content) meta.content = content;
  };
  phone.addEventListener('change', () => holdZoom(typing));
  document.addEventListener('pointerdown', event => holdZoom(typing || shortcutTypingTarget(event)), true);
  document.addEventListener('focusin', event => {
    typing = shortcutTypingTarget(event);
    holdZoom(typing);
  });
  document.addEventListener('focusout', event => {
    // Focus moving on to another element reaches focusin, which decides.
    if (event.relatedTarget) return;
    typing = false;
    holdZoom(false);
  });
}

// A tap on a button that opens the editor never presses the field itself.
export function focusPhonePrompt(prompt) {
  holdZoom?.(true);
  prompt.focus();
  if (document.activeElement !== prompt) holdZoom?.(false);
}

function escapeLayer(element) {
  return () => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

function frontLayer() {
  const active = document.activeElement;
  if (active?.localName === 'orc-select') {
    const panel = active.shadowRoot?.querySelector('[part~="menu"].open');
    if (panel) return escapeLayer(panel);
  }
  const menu = document.querySelector('[role="menu"][popover]:not([hidden]), orc-menu[open]');
  if (menu) return () => {
    if (menu.localName === 'orc-menu') menu.close('programmatic', true);
    else escapeLayer(menu)();
  };
  const model = document.querySelector('orc-model-picker[data-panel-open]');
  if (model?.panelOpen) return () => model.close(true);
  const dialog = active?.closest('orc-dialog[open]') || document.querySelector('orc-dialog[open]');
  if (dialog) return () => {
    if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  };
  const inbox = document.querySelector('#st-inbox:not([hidden])');
  if (inbox) return escapeLayer(inbox);
  if (document.querySelector('#lightbox.open')) return () => document.getElementById('lightbox-close').click();
  if (document.querySelector('#diff-jump-panel:not([hidden])')) return window.orcOverlayClosers?.get('diff-jump');
  if (document.body.classList.contains('sidebar-open')) {
    const settled = document.querySelector('#settled-head[aria-expanded="true"]');
    return () => (settled || document.getElementById('sidebar-close')).click();
  }
  const picker = document.querySelector('#settings-view:not([hidden]) :is(#settings-sections, .settings-jump-menu)[open] > summary, .cc-jump[data-open] .cc-jump-button');
  if (picker) return () => { picker.click(); picker.focus({ preventScroll: true }); };
  if (document.querySelector('#content-find:not([hidden])')) return window.orcCloseContentFind;
  if (document.querySelector('#run-diff:not([hidden], [data-holding])')) {
    return () => document.getElementById('run-diff-close').click();
  }
  const turns = document.querySelector('#chat-turns-popover:not([hidden])');
  if (turns) return escapeLayer(turns);
  const side = document.querySelector('#side-chat:not([hidden]) [data-side-close]');
  if (side) return () => side.click();
  const cancel = document.querySelector('#chat-switcher:not([hidden]) #chat-switcher-cancel');
  if (cancel) return () => cancel.click();
}

// One same-URL entry protects the page beneath any number of layers. After
// Back, arm it again only if another layer is still visible.
let guardedURL;
// Taking back an entry no layer needs is itself a Back, and lands a moment later.
let retiringURL;
let lastURL = location.href;
function syncBack() {
  if (phone.matches && frontLayer()) {
    // Back lands on the URL beneath the marker. A late first run list can
    // add the Chat tab to the marker's URL while a menu is already open.
    if (!history.state?.orcLayer) {
      lastURL = location.href;
      history.pushState({ orcLayer: true }, '');
    }
    guardedURL = lastURL;
  } else if (guardedURL) {
    // A drawer link navigates after its click handlers have closed the drawer.
    // Let the browser follow it before deciding whether this entry is unused.
    const previous = guardedURL;
    setTimeout(() => {
      if (retiringURL === previous || guardedURL || previous !== lastURL || !history.state?.orcLayer) return;
      retiringURL = previous;
      history.back();
    }, 0);
    guardedURL = null;
  }
}
const layers = new MutationObserver(records => {
  if (records.some(({ target }) => target.matches(
    'orc-menu, orc-model-picker, orc-dialog, #st-inbox, #content-find, #run-diff, #diff-jump-panel, #lightbox, '
    + '#settings-sections, .settings-jump-menu, .cc-jump-button, [role="menu"][popover], #sidebar-toggle, '
    + '#chat-turns-popover, #side-chat, #chat-switcher'
  ))) syncBack();
});
function watchLayers() {
  layers.disconnect();
  if (phone.matches) layers.observe(document.body, {
    subtree: true, attributeFilter: ['open', 'hidden', 'aria-expanded', 'data-holding', 'data-panel-open'],
  });
  if (phone.matches) layers.observe(document.getElementById('lightbox'), { attributeFilter: ['class'] });
  syncBack();
}
// A select moves focus inside its shadow root when it opens.
document.addEventListener('focusin', event => {
  if (phone.matches && event.target.localName === 'orc-select') syncBack();
});
phone.addEventListener('change', watchLayers);
window.addEventListener('popstate', () => {
  const previous = lastURL;
  const samePage = previous === location.href;
  lastURL = location.href;
  // A new hash fires popstate too. If it overtook the Back we requested,
  // follow that link again from the entry beneath the retired marker.
  if (retiringURL === location.href && !history.state?.orcLayer) {
    retiringURL = null;
    if (!samePage) location.href = previous;
    // A layer opened in the meantime still needs its own entry.
    syncBack();
    return;
  }
  // If the browser cancelled the traversal, the old marker is still there.
  if (history.state?.orcLayer || guardedURL === location.href) retiringURL = null;
  // A link followed from a drawer leaves its marker behind the destination.
  if (!guardedURL && history.state?.orcLayer) {
    if (samePage) history.forward();
    else history.back();
    return;
  }
  const dismiss = guardedURL === location.href && !history.state?.orcLayer && frontLayer();
  guardedURL = null;
  if (dismiss) {
    dismiss();
    syncBack();
  }
});
watchLayers();
