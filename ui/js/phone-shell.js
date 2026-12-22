import { PHONE_MEDIA } from './layout-media.js';

const phone = matchMedia(PHONE_MEDIA);
const viewport = window.visualViewport;
const root = document.documentElement;

// A software keyboard can shrink and pan the visual viewport without resizing
// the layout viewport. Leave pinch zoom and the standalone 100lvh fix alone.
function fitKeyboard() {
  const covered = phone.matches && viewport?.scale === 1 && innerHeight - viewport.height > 80;
  if (covered) {
    root.style.setProperty('--phone-height', viewport.height + 'px');
    root.style.setProperty('--phone-top', viewport.offsetTop + 'px');
  } else {
    root.style.removeProperty('--phone-height');
    root.style.removeProperty('--phone-top');
  }
  root.toggleAttribute('data-phone-keyboard', covered);
}
viewport?.addEventListener('resize', fitKeyboard);
viewport?.addEventListener('scroll', fitKeyboard);
window.addEventListener('resize', fitKeyboard);
fitKeyboard();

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
  if (document.querySelector('#run-diff:not([hidden], [data-holding])')) {
    return () => document.getElementById('run-diff-close').click();
  }
}

// One same-URL entry protects the page beneath any number of layers. After
// Back, arm it again only if another layer is still visible.
let guardedURL;
let lastURL = location.href;
function syncBack() {
  if (phone.matches && frontLayer()) {
    if (!history.state?.orcLayer) history.pushState({ orcLayer: true }, '');
    guardedURL = location.href;
  } else if (guardedURL) {
    // A drawer link navigates after its click handlers have closed the drawer.
    // Let the browser follow it before deciding whether this entry is unused.
    const previous = guardedURL;
    setTimeout(() => {
      if (!guardedURL && previous === location.href && history.state?.orcLayer) history.back();
    }, 0);
    guardedURL = null;
  }
}
const layers = new MutationObserver(records => {
  if (records.some(({ target }) => target.matches('orc-menu, orc-dialog, #st-inbox, #run-diff, #diff-jump-panel, #lightbox, #settings-sections, .settings-jump-menu, .cc-jump-button, [role="menu"][popover], #sidebar-toggle'))) syncBack();
});
function watchLayers() {
  layers.disconnect();
  if (phone.matches) layers.observe(document.body, {
    subtree: true, attributeFilter: ['open', 'hidden', 'aria-expanded', 'data-holding'],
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
  const samePage = lastURL === location.href;
  lastURL = location.href;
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
