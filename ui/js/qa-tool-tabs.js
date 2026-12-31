import { createApiClient } from './qa-api-tab.js';
import { createShellTab } from './qa-shell-tab.js';

function mcpFrame(runId) {
  const frame = document.createElement('iframe');
  frame.title = 'MCP inspector';
  frame.className = 'qa-tool-frame';
  frame.dataset.run = runId;
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <link rel="stylesheet" href="/app-plugin-themes.css"><link rel="stylesheet" href="/orc-aliases.css">
    <link rel="stylesheet" href="/qa-window.css"><link rel="stylesheet" href="/mcp-tab.css">
    <script type="module" src="/vendor/orc-ds.min.js"></script>
    <script type="module" src="/js/qa-mcp-frame.js"></script></head>
    <body><main id="content" class="qa-tool-content"></main><span id="announcer" role="status" class="qa-visually-hidden"></span></body></html>`;
  return { element: frame };
}

export function createToolTabs({ pane, peek, runId, data, onSelect, onClose, updateCutouts, isActive = () => true, oneRow = () => false, appButton = null }) {
  const ac = new AbortController();
  const { signal } = ac;
  const qa = { id: 'qa', label: 'QA step' };
  const items = new Map([[qa.id, qa]]);
  const counts = new Map();
  let active = qa;
  const strip = document.createElement('div');
  strip.className = 'qa-tool-strip';
  strip.hidden = true;
  const list = document.createElement('div');
  list.className = 'qa-tool-list';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', 'Inspector tabs');
  strip.append(list);
  pane.prepend(strip);
  const picker = document.createElement('div');
  picker.className = 'qa-tool-picker';
  picker.innerHTML = `<button type="button" class="qa-btn qa-glyph" aria-label="New tab" title="New tab" aria-expanded="false">+</button>
    <div class="qa-tool-choices" data-qa-cutout hidden>${['Browser','API','MCP','Terminal'].map(type => `<button type="button">${type}</button>`).join('')}</div>`;
  const trigger = picker.firstElementChild;
  const choices = picker.lastElementChild;

  function toggle(open) {
    choices.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) {
      const rect = picker.getBoundingClientRect();
      const spaceBelow = innerHeight - rect.bottom - 10;
      const spaceAbove = rect.top - 10;
      choices.dataset.side = choices.offsetHeight > spaceBelow && spaceAbove > spaceBelow ? 'above' : 'below';
      choices.style.left = Math.min(0, innerWidth - rect.left - choices.offsetWidth - 5) + 'px';
      choices.firstElementChild.focus();
    } else {
      delete choices.dataset.side;
    }
    updateCutouts();
  }

  function select(item) {
    if (item === active) return;
    const previous = active;
    active = item;
    if (previous.element) previous.element.hidden = true;
    if (item.element) item.element.hidden = false;
    for (const tab of items.values()) tab.button?.setAttribute('aria-selected', String(tab === item));
    onSelect(item, previous);
  }

  function addButton(item) {
    const group = document.createElement('span');
    const button = document.createElement('button');
    button.textContent = item.label;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-selected', String(item === active));
    button.onclick = () => select(item);
    group.append(button);
    list.append(group);
    item.button = button;
    button.onkeydown = event => {
      const ordered = [...items.values()].filter(tab => !tab.button.parentNode.hidden);
      const index = ordered.indexOf(item);
      const next = { ArrowRight: (index + 1) % ordered.length, ArrowLeft: (index + ordered.length - 1) % ordered.length,
        Home: 0, End: ordered.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select(ordered[next]);
      ordered[next].button.focus();
    };
    if (item === qa) return;
    const closeBtn = document.createElement('button');
    closeBtn.setAttribute('aria-label', 'Close ' + item.label);
    closeBtn.textContent = '×';
    // Preview labels include branch names. Keep them out of usage events.
    if (item.preview) {
      button.dataset.track = 'Switch preview tab';
      closeBtn.dataset.track = 'Close preview tab';
    }
    group.append(closeBtn);
    item._group = group;
    const closeTab = ({ focus = true } = {}) => {
      if (!items.has(item.id)) return;
      items.delete(item.id);
      if (active === item) {
        const remaining = [...items.values()].find(tab => !tab.button.parentNode.hidden);
        select(qaHidden ? remaining || qa : qa);
      }
      item.dispose?.();
      item.element?.remove();
      onClose(item);
      group.remove();
      place(lastToolbar);
      if (!focus) return;
      const alone = items.size === 1;
      if (alone && data()?.reproduction) document.querySelector('[data-copy="watch"], [data-copy="comparison"]')?.focus();
      else (alone ? trigger : active.button).focus();
    };
    closeBtn.onclick = () => closeTab();
    item._close = closeTab;
  }

  let lastToolbar;
  // A run with no steps has no QA step tab; its pane offers the tools instead.
  let qaHidden = false;
  function hideQa(hidden) {
    if (hidden === qaHidden) return;
    qaHidden = hidden;
    qa.button.parentNode.hidden = hidden;
  }

  // One row holds the steps button, the tabs and the app's state beside the
  // address. A tool with no toolbar of its own gets the strip for them.
  function placeInRow(toolbar) {
    const row = toolbar || strip;
    const address = toolbar?.querySelector('.qa-url');
    const focused = document.activeElement;
    strip.hidden = Boolean(toolbar);
    list.hidden = items.size === 1;
    if (peek.parentNode !== row) row.prepend(peek);
    if (list.parentNode !== row || picker.parentNode !== row) {
      row.insertBefore(list, address || null);
      row.insertBefore(picker, address || null);
    }
    const appPlace = address || row;
    if (appButton.parentNode !== appPlace) {
      if (address) address.prepend(appButton);
      else row.append(appButton);
    }
    // Moving a control drops the keyboard from it.
    if (focused !== document.activeElement && row.contains(focused)) focused.focus({ preventScroll: true });
  }

  function place(toolbar) {
    lastToolbar = toolbar;
    if (oneRow()) return placeInRow(toolbar || active.toolbar);
    if (list.parentNode !== strip) strip.prepend(list);
    list.hidden = false;
    appButton?.remove();
    strip.hidden = items.size === 1;
    if (data()?.reproduction) return;
    const parent = strip.hidden ? toolbar : strip;
    if (!parent) return;
    if (peek && peek.parentNode !== parent) parent.prepend(peek);
    if (picker.parentNode !== parent) parent.insertBefore(picker, parent.querySelector('[data-act="open-external"]'));
  }
  addButton(qa);
  trigger.onclick = () => toggle(choices.hidden);
  // WebKit blurs the current choice on mousedown, before it clicks the new one.
  choices.onmousedown = event => {
    if (event.button === 0) event.preventDefault();
  };
  // `focus: false` leaves the keyboard where it is, as when Greg opens a tab
  // while his chat is open. `path` is the page of the app a Browser tab starts on.
  function open(kind, { focus = true, path = null, preview = null } = {}) {
    const id = crypto.randomUUID();
    const count = (counts.get(kind) || 0) + 1;
    if (!preview) counts.set(kind, count);
    const tab = { id, kind, path, preview, label: preview || (count === 1 ? kind : kind + ' ' + count) };
    if (kind === 'MCP') Object.assign(tab, mcpFrame(runId));
    if (kind === 'API') Object.assign(tab, createApiClient({ runId }));
    if (kind === 'Terminal') Object.assign(tab, createShellTab({ runId, tabId: id, data: data() }));
    if (tab.element) pane.append(tab.element);
    items.set(id, tab);
    addButton(tab);
    select(tab);
    if (focus) {
      tab.button.focus();
      tab.focus?.();
    }
    return tab;
  }
  // Inactive tabs retain their last page. An exact match can also be the
  // original QA step, so a round trip never needs to reload it.
  function pageAt(url) {
    return [...items.values()].find(item => item !== active && !(item === qa && qaHidden)
      && (item.browser?.nativeState?.url || item.browser?.pageTarget?.url) === url);
  }
  function reveal(kind, options) {
    const existing = options?.path ? pageAt(options.path) : [...items.values()].find(item => item.kind === kind);
    if (!existing) return open(kind, options);
    select(existing);
    existing.button.focus();
    existing.focus?.();
    return existing;
  }
  // `takeFocus: false` brings the tab to the front and leaves the keyboard alone.
  function openCustom({ id, label, element, dispose, focus, selectTab = true, takeFocus = true } = {}) {
    if (!id || !element) return null;
    const existing = items.get(id);
    if (existing) {
      if (label && existing.button) existing.button.textContent = label;
      if (selectTab) {
        select(existing);
        existing.focus?.();
      }
      return existing;
    }
    const tab = { id, kind: 'Custom', label: label || id, element, dispose, focus };
    pane.append(element);
    items.set(id, tab);
    addButton(tab);
    if (selectTab) {
      select(tab);
      if (takeFocus) {
        tab.button?.focus();
        tab.focus?.();
      }
    } else {
      element.hidden = true;
      place(lastToolbar);
    }
    return tab;
  }
  function closeTabById(id, options) {
    items.get(id)?._close?.(options);
  }
  choices.onclick = event => {
    const kind = event.target.closest('button')?.textContent;
    if (!kind) return;
    toggle(false);
    open(kind);
  };
  picker.onkeydown = event => {
    if (event.key === 'Escape') { toggle(false); trigger.focus(); }
    if (!choices.hidden && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const options = [...choices.children];
      const next = options.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1);
      options[(next + options.length) % options.length].focus();
    }
    event.stopPropagation();
  };
  document.addEventListener('pointerdown', e => { if (isActive() && !choices.hidden && !picker.contains(e.target)) toggle(false); }, { signal });
  picker.addEventListener('focusout', e => { if (!choices.hidden && !picker.contains(e.relatedTarget)) toggle(false); });
  const dispose = () => {
    ac.abort();
    for (const item of items.values()) item.dispose?.();
    items.clear();
  };
  window.addEventListener('pagehide', event => {
    if (!event.persisted) dispose();
  }, { signal });
  return { place, open, reveal, pageAt, openCustom, close: closeTabById, get: id => items.get(id) || null, get active() { return active; }, qa, hideQa, selectQa: () => select(qa), dispose };
}
