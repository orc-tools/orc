// Open QA browser: lives in the left navigation rail when the rail is shown,
// and in the sidebar header in Focus mode or on phones. Also registers the ⌘K Open QA browser command.
import { $, isOtherComputerWindow } from '/js/core.js';
import { PHONE_MEDIA } from '/js/layout-media.js';
import { openQaBrowser } from '/js/qa-launch.js';
import { onNavPrefsChange } from '/js/sidebar-nav-prefs.js';
import { mountQaSettings } from './settings.js';

const BUTTON_HTML = '<button type="button" id="qa-browser-btn" data-part="qa-browser-button" aria-label="Open QA browser" data-caption="QA browser"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M6 6.5h.01M8.5 6.5h.01"/></svg></button>';

function leftRailActive() {
  if (window.matchMedia(PHONE_MEDIA).matches) return false;
  const root = document.documentElement;
  if (root.hasAttribute('data-focus-mode')) return false;
  return true;
}

function placeButton(button) {
  const inRail = leftRailActive();
  const focused = document.activeElement === button;
  if (inRail) {
    const footer = $('sidebar-footer');
    if (!footer) return;
    button.removeAttribute('title');
    if (button.parentElement !== footer) {
      const runsBtn = $('runs-btn');
      if (runsBtn && runsBtn.parentElement === footer) runsBtn.after(button);
      else footer.prepend(button);
    }
  } else {
    const head = $('sidebar-head');
    if (!head) return;
    button.title = 'Open QA browser';
    delete button.dataset.overflowed;
    delete button.dataset.navHidden;
    button.querySelector(':scope > .footer-caption')?.remove();
    const anchor = $('sidebar-close');
    if (anchor && (button.parentElement !== head || button.nextElementSibling !== anchor)) {
      anchor.before(button);
    }
  }
  if (focused && document.activeElement !== button) button.focus({ preventScroll: true });
}

export function activate({ signal, commands, settings }) {
  $('qa-browser-btn')?.remove();
  const tpl = document.createElement('template');
  tpl.innerHTML = BUTTON_HTML;
  const button = tpl.content.firstElementChild;
  button.addEventListener('click', openQaBrowser, { signal });

  placeButton(button);
  if (document.documentElement.hasAttribute('data-qa-open')) {
    button.setAttribute('data-nav-active', '');
    button.setAttribute('aria-current', 'page');
  }

  const sync = () => placeButton(button);
  onNavPrefsChange(sync, { signal });
  const phoneQuery = window.matchMedia(PHONE_MEDIA);
  phoneQuery.addEventListener('change', sync, { signal });

  const observer = new MutationObserver(sync);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-focus-mode'],
  });
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });

  settings?.(mountQaSettings, { paired: true });
  commands?.(() => [{
    label: 'Open QA browser',
    sub: 'Test a run, a pull request or a project’s main checkout',
    keywords: ['qa', 'test', 'browser', 'pull request', 'review'],
    action: () => openQaBrowser(),
  }, ...(isOtherComputerWindow() ? [] : [{
    label: 'Open same page…',
    sub: 'Try a bug link on a running branch',
    keywords: ['QA', 'preview', 'worktree', 'server', 'bug link'],
    action: async () => (await import('/js/qa-same-page.js')).openSamePage(),
  }])]);

  return () => {
    observer.disconnect();
    button.remove();
  };
}
