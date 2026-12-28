// Coordinates multiple plugin screens that share one sidebar footer button
// and show a top tab bar only while two or more tabs are active.
import { $, esc } from './core.js';

const groups = new Map();
const LAST_TAB_PREFIX = 'orcViewGroupTab:';
// Groups shown as one of the user's projects, by id: { caption, icon, button,
// address, lead, tail, tabs }. Kept apart from `groups`, so either side can start first.
const hosts = new Map();
const PROJECTS_CHANGED = 'orc:project-groups';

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
  if ($('sidebar-more')) $('sidebar-more').before(button);
  else $('sidebar-footer')?.append(button);
}

/** Arrow keys along a bar of tabs, each a link to its screen. */
export function wireTabList(list) {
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
  const host = hosts.get(group.id);
  if (!visibleTabs.length || host?.button === false) {
    group.button?.remove();
    group.button = null;
    return;
  }
  const caption = host?.caption || group.caption;
  const icon = host?.icon || group.icon;
  const placed = group.button?.isConnected;
  if (!placed) {
    group.button = document.createElement('orc-icon-button');
    group.button.id = group.buttonId;
    group.button.setAttribute('size', 'compact');
  }
  if (!placed || group.drawnIcon !== icon) {
    const badgeMarkup = group.badgeId
      ? `<span id="${esc(group.badgeId)}" class="footer-badge ${esc(group.badgeId)}" aria-hidden="true" hidden></span>`
      : '';
    group.button.innerHTML = `${icon}${badgeMarkup}`;
    group.drawnIcon = icon;
  }
  if (group.button.dataset.caption !== caption) group.button.dataset.caption = caption;
  if (!placed) insertFooterButton(group.button);
  const targetTab = visibleTabs.length === 1
    ? visibleTabs[0]
    : (visibleTabs.find(tab => tab.id === group.lastTabId) || visibleTabs[0]);
  const href = `#${targetTab.hash}`;
  if (group.button.getAttribute('href') !== href) group.button.setAttribute('href', href);

  // A project is on the rail because the user wants it there, so it stays in view.
  for (const [mark, on] of [['data-keep', Boolean(host) || visibleTabs.some(tab => tab.keep)], ['data-project', Boolean(host)]]) {
    if (group.button.hasAttribute(mark) !== on) group.button.toggleAttribute(mark, on);
  }

  const address = host?.address || '';
  if ((group.button.dataset.address || '') !== address) group.button.dataset.address = address;

  const badge = visibleTabs.reduce((sum, tab) => sum + (tab.badge > 0 ? tab.badge : 0), 0);
  const countEl = group.badgeId ? group.button.querySelector(`#${CSS.escape(group.badgeId)}`) : null;
  if (countEl) {
    const text = badge > 9 ? '9+' : String(badge);
    if (countEl.textContent !== text) countEl.textContent = text;
    countEl.hidden = !badge;
  }
  const label = badge ? `${caption}, ${badge} new` : caption;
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
  // A project's bar also names the project, so one tab is enough to show it.
  const host = hosts.get(group.id);
  const wanted = visibleTabs.length >= (host ? 1 : 2);
  if (!wanted || !activeTab) {
    if (group.bar) {
      if (!wanted) {
        group.bar.remove();
        group.bar = null;
      } else {
        group.bar.hidden = true;
      }
    }
    return;
  }

  const bar = ensureBar(group);
  const list = bar.querySelector(':scope > .plugin-group-tabs');
  bar.classList.toggle('is-project', Boolean(host));
  for (const [end, place] of [['lead', 'prepend'], ['tail', 'append']]) {
    if (group[end] !== host?.[end]) {
      group[end]?.remove();
      group[end] = host?.[end];
    }
    if (group[end] && group[end].parentElement !== bar) bar[place](group[end]);
  }
  const shown = [...visibleTabs, ...(host?.tabs || [])];
  list.hidden = shown.length < 2;
  const existing = new Map([...list.children].map(node => [node.dataset.tabId, node]));
  const kept = new Set();

  shown.forEach((tab, index) => {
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

const announceProjects = () => window.dispatchEvent(new Event(PROJECTS_CHANGED));

// The project a group's tabs work on, from the tabs that name one.
const groupProject = group => orderedTabs(group).map(tab => tab.project).find(project => project?.folders.length) || null;

function readProject(value) {
  const folders = (Array.isArray(value?.folders) ? value.folders : []).filter(folder => typeof folder === 'string' && folder);
  return folders.length ? { folders, sprint: Boolean(value.sprint) } : null;
}

/**
 * The groups whose tabs work on one of the user's projects, as
 * {id, folders, sprint, caption, icon, hash, tabs}. `orc:project-groups` says they changed.
 */
export function projectViewGroups() {
  return [...groups.values()].flatMap(group => {
    const project = groupProject(group);
    const tabs = orderedTabs(group).filter(tab => tab.project && tab.visible);
    if (!project || !tabs.length) return [];
    const home = tabs.find(tab => tab.id === group.lastTabId) || tabs[0];
    return [{ id: group.id, ...project, caption: group.caption, icon: group.icon, hash: home.hash,
      tabs: tabs.map(({ label, hash }) => ({ label, hash })) }];
  });
}

/**
 * Shows a group as one of the user's projects: `caption` and `icon` name it,
 * `button` says whether it has a place in the sidebar, `address` is where the
 * project's other screens are, which light that button too, the elements `lead`
 * and `tail` sit at the two ends of its tab bar, and `tabs` ({id, label, hash})
 * are those of the project's other screens to list after the group's own.
 */
export function hostViewGroup(id, spec) {
  const host = { button: true, ...spec };
  const sync = () => { if (groups.has(id)) syncGroup(groups.get(id)); };
  hosts.set(id, host);
  sync();
  return {
    update(patch) {
      if (hosts.get(id) !== host || Object.entries(patch).every(([key, value]) => JSON.stringify(host[key]) === JSON.stringify(value))) return;
      Object.assign(host, patch);
      sync();
    },
    release() {
      if (hosts.get(id) !== host) return;
      hosts.delete(id);
      sync();
    },
  };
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
    project: readProject(spec.project),
  };
  group.tabs.set(tab.id, tab);
  syncGroup(group);
  if (tab.project) announceProjects();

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
    if (tab.project) announceProjects();
  }, { once: true });

  return {
    update(patch = {}) {
      if (signal?.aborted || group.tabs.get(tab.id) !== tab) return;
      const told = () => JSON.stringify(tab.project && [tab.project, tab.visible, tab.label]);
      const was = told();
      if ('keep' in patch) tab.keep = Boolean(patch.keep);
      if ('badge' in patch) tab.badge = Math.max(0, Number(patch.badge) || 0);
      if ('label' in patch && typeof patch.label === 'string' && patch.label.trim()) tab.label = patch.label.trim();
      if ('project' in patch) tab.project = readProject(patch.project);
      if ('visible' in patch) tab.visible = Boolean(patch.visible);
      syncGroup(group);
      if (told() !== was) announceProjects();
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
  hosts.clear();
}
