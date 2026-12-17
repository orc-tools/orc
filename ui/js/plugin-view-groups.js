// Coordinates multiple plugin screens that share one sidebar footer button
// and show a top tab bar only while two or more tabs are active.
import { $, esc } from './core.js';

const groups = new Map();
const LAST_TAB_PREFIX = 'orcViewGroupTab:';

function cleanHash(hash) {
  return String(hash || '').replace(/^#/, '');
}

function matchesTab(tab, hash) {
  const clean = cleanHash(hash);
  return tab.hash === clean || Boolean(tab.subroutes && clean.startsWith(`${tab.hash}/`));
}

function orderedTabs(group) {
  return [...group.tabs.values()].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

function insertFooterButton(button) {
  if ($('servers-btn')) $('servers-btn').after(button);
  else if ($('sidebar-more')) $('sidebar-more').before(button);
  else $('sidebar-footer')?.append(button);
}

function wireTabList(list) {
  list.addEventListener('click', event => {
    const link = event.target.closest('a[role="tab"]');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    if (location.hash === href) event.preventDefault();
  });
  list.addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const tabs = [...list.querySelectorAll('a[role="tab"]')];
    const current = event.target.closest('a[role="tab"]');
    const index = tabs.indexOf(current);
    if (index < 0 || !tabs.length) return;
    let next = null;
    if (event.key === 'ArrowRight') next = tabs[(index + 1) % tabs.length];
    else if (event.key === 'ArrowLeft') next = tabs[(index - 1 + tabs.length) % tabs.length];
    else if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs.at(-1);
    if (!next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    const href = next.getAttribute('href');
    if (href && location.hash !== href) location.hash = href;
  });
}

function syncButton(group, visibleTabs) {
  if (!visibleTabs.length) {
    group.button?.remove();
    group.button = null;
    return;
  }
  if (!group.button || !group.button.isConnected) {
    const button = document.createElement('orc-icon-button');
    button.id = group.buttonId;
    button.dataset.caption = group.caption;
    button.setAttribute('size', 'compact');
    const badgeMarkup = group.badgeId
      ? `<span id="${esc(group.badgeId)}" class="footer-badge ${esc(group.badgeId)}" aria-hidden="true" hidden></span>`
      : '';
    button.innerHTML = `${group.icon}${badgeMarkup}`;
    insertFooterButton(button);
    group.button = button;
  }
  const targetTab = visibleTabs.length === 1
    ? visibleTabs[0]
    : (visibleTabs.find(tab => tab.id === group.lastTabId) || visibleTabs[0]);
  const href = `#${targetTab.hash}`;
  if (group.button.getAttribute('href') !== href) group.button.setAttribute('href', href);

  const keep = visibleTabs.some(tab => tab.keep);
  if (keep) {
    if (!('keep' in group.button.dataset)) group.button.dataset.keep = '';
  } else if ('keep' in group.button.dataset) {
    delete group.button.dataset.keep;
  }

  const badge = visibleTabs.reduce((sum, tab) => sum + (tab.badge > 0 ? tab.badge : 0), 0);
  const countEl = group.badgeId ? group.button.querySelector(`#${CSS.escape(group.badgeId)}`) : null;
  if (countEl) {
    const text = badge > 9 ? '9+' : String(badge);
    if (countEl.textContent !== text) countEl.textContent = text;
    countEl.hidden = !badge;
  }
  const label = badge ? `${group.caption}, ${badge} new` : group.caption;
  if (group.button.getAttribute('label') !== label) group.button.setAttribute('label', label);
}

function ensureBar(group) {
  if (group.bar && group.bar.isConnected) return group.bar;
  const bar = document.createElement('div');
  bar.className = 'plugin-group-tabbar';
  bar.dataset.viewGroup = group.id;
  bar.hidden = true;
  const list = document.createElement('div');
  list.className = 'plugin-group-tabs';
  list.setAttribute('role', 'tablist');
  list.setAttribute('aria-label', group.ariaLabel);
  wireTabList(list);
  bar.append(list);
  if ($('run-terminal')) $('run-terminal').after(bar);
  else $('settings-view')?.before(bar);
  group.bar = bar;
  return bar;
}

function syncBar(group, visibleTabs, activeTab) {
  if (visibleTabs.length < 2 || !activeTab) {
    if (group.bar) {
      if (visibleTabs.length < 2) {
        group.bar.remove();
        group.bar = null;
      } else {
        group.bar.hidden = true;
      }
    }
    return;
  }

  const bar = ensureBar(group);
  const list = bar.firstElementChild;
  const existing = new Map([...list.children].map(node => [node.dataset.tabId, node]));
  const kept = new Set();

  visibleTabs.forEach((tab, index) => {
    let link = existing.get(tab.id);
    if (!link) {
      link = document.createElement('a');
      link.className = 'plugin-group-tab';
      link.setAttribute('role', 'tab');
      link.dataset.tabId = tab.id;
    }
    kept.add(link);
    const href = `#${tab.hash}`;
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    const selected = tab === activeTab;
    link.setAttribute('aria-selected', String(selected));
    link.tabIndex = selected ? 0 : -1;
    if (tab.sectionId) link.setAttribute('aria-controls', tab.sectionId);
    else link.removeAttribute('aria-controls');

    const badge = tab.badge > 0 ? tab.badge : 0;
    const renderKey = `${tab.label}\0${badge}`;
    if (link.dataset.renderedKey !== renderKey) {
      link.dataset.renderedKey = renderKey;
      const countText = badge > 9 ? '9+' : String(badge);
      if (badge) link.setAttribute('aria-label', `${tab.label}, ${badge} new`);
      else link.removeAttribute('aria-label');
      link.innerHTML = badge
        ? `${esc(tab.label)}<span class="plugin-group-badge" aria-hidden="true">${esc(countText)}</span>`
        : esc(tab.label);
    }

    const atIndex = list.children[index];
    if (atIndex !== link) {
      if (atIndex) atIndex.before(link);
      else list.append(link);
    }
  });

  for (const child of [...list.children]) {
    if (!kept.has(child)) child.remove();
  }
  bar.hidden = false;
}

function syncGroup(group) {
  const visibleTabs = orderedTabs(group).filter(tab => tab.visible !== false);
  const currentHash = group.activeHash || (typeof location === 'object' ? cleanHash(location.hash) : '');
  const activeTab = visibleTabs.find(tab => matchesTab(tab, currentHash)) || null;
  if (activeTab) {
    group.lastTabId = activeTab.id;
    try { localStorage.setItem(`${LAST_TAB_PREFIX}${group.id}`, activeTab.id); } catch {}
  }
  syncButton(group, visibleTabs);
  syncBar(group, visibleTabs, activeTab);
}

/**
 * Registers a plugin screen inside a shared sidebar view group.
 */
export function registerViewGroup(pluginId, spec, signal) {
  if (!spec || typeof spec !== 'object' || !spec.id || !spec.buttonId || !spec.caption || !spec.tab?.id || !spec.tab?.hash || !spec.tab?.label) {
    throw new Error('Invalid view group specification');
  }
  if (signal?.aborted) return { update() {} };

  let group = groups.get(spec.id);
  if (!group) {
    let lastTabId = '';
    try { lastTabId = localStorage.getItem(`${LAST_TAB_PREFIX}${spec.id}`) || ''; } catch {}
    group = {
      id: spec.id,
      buttonId: spec.buttonId,
      badgeId: spec.badgeId || '',
      caption: spec.caption,
      ariaLabel: spec.ariaLabel || spec.caption,
      icon: spec.icon || '',
      tabs: new Map(),
      button: null,
      bar: null,
      activeHash: typeof location === 'object' ? cleanHash(location.hash) : '',
      lastTabId,
    };
    groups.set(spec.id, group);
  }

  const tab = {
    pluginId,
    id: spec.tab.id,
    label: spec.tab.label,
    hash: cleanHash(spec.tab.hash),
    subroutes: Boolean(spec.tab.subroutes),
    order: Number(spec.tab.order) || 0,
    sectionId: spec.tab.sectionId || '',
    visible: spec.tab.visible !== false,
    keep: Boolean(spec.tab.keep),
    badge: Math.max(0, Number(spec.tab.badge) || 0),
  };
  group.tabs.set(tab.id, tab);
  syncGroup(group);

  signal?.addEventListener('abort', () => {
    if (group.tabs.get(tab.id) !== tab) return;
    group.tabs.delete(tab.id);
    if (!group.tabs.size) {
      group.button?.remove();
      group.bar?.remove();
      groups.delete(group.id);
    } else {
      syncGroup(group);
    }
  }, { once: true });

  return {
    update(patch = {}) {
      if (signal?.aborted || group.tabs.get(tab.id) !== tab) return;
      if ('visible' in patch) tab.visible = Boolean(patch.visible);
      if ('keep' in patch) tab.keep = Boolean(patch.keep);
      if ('badge' in patch) tab.badge = Math.max(0, Number(patch.badge) || 0);
      if ('label' in patch && typeof patch.label === 'string' && patch.label.trim()) tab.label = patch.label.trim();
      syncGroup(group);
    },
  };
}

/**
 * Updates every view group's tab bar and active-tab memory for the routed hash.
 */
export function syncPluginViewGroups(hash) {
  const clean = cleanHash(hash);
  for (const group of groups.values()) {
    group.activeHash = clean;
    syncGroup(group);
  }
}

/**
 * Returns a shared view-group family name when the hash belongs to a group.
 */
export function viewGroupFamily(hash) {
  for (const group of groups.values()) {
    for (const tab of group.tabs.values()) {
      if (matchesTab(tab, hash)) return `group:${group.id}`;
    }
  }
  return null;
}

/**
 * Removes all rendered view-group controls and clears registered state.
 */
export function clearPluginViewGroups() {
  for (const group of groups.values()) {
    group.button?.remove();
    group.bar?.remove();
  }
  groups.clear();
}
