import { openHomeActionEditor } from './home-action-editor.js';
import { announce, esc } from './core.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { homeIcon } from './run-pictures.js';

const STORAGE_KEY = 'orcHomeActions';

export const HOME_ACTION_ICONS = [
  { id: 'dice', label: 'Dice', path: 'M9 3l10 2q3 .5 2.5 3.5l-2 10q-.5 3-3.5 2.5L5 19q-3-.5-2.5-3.5l2-10Q5 2 9 3Zm-.5 5h.1m3.4 4h.1m3.4 4h.1' },
  { id: 'history', label: 'History', path: 'M3 5v6h6M3.5 10a9 9 0 1 1 1.6 7M12 7v5l3 2' },
  { id: 'shuffle', label: 'Shuffle', path: 'M3 6h2c6 0 8 12 14 12h2m-4-4 4 4-4 4M3 18h2q3 0 5-4m4-5q2-3 5-3h2m-4-4 4 4-4 4' },
  { id: 'bulb', label: 'Lightbulb', path: 'M9 18h6m-5 3h4M9 14c-2-1.2-3-3.2-3-5.5a6 6 0 1 1 12 0c0 2.3-1 4.3-3 5.5-.6.4-1 1.1-1 1.8V16h-4v-.2c0-.7-.4-1.4-1-1.8Z' },
  { id: 'sparkles', label: 'Sparkles', path: 'M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8ZM5 15l.6 1.4L7 17l-1.4.6L5 19l-.6-1.4L3 17l1.4-.6Z' },
  { id: 'bug', label: 'Bug', path: 'M8 8h8v7a4 4 0 0 1-8 0Zm1.5-2.5a2.5 2.5 0 0 1 5 0V8h-5ZM3 11h5m8 0h5M4.5 6.5 8 9m11.5-2.5L16 9M4.5 17.5 8 15m11.5 2.5L16 15' },
  { id: 'wrench', label: 'Wrench', path: 'M14.7 6.3a4.5 4.5 0 0 0-5.8 5.8L4 17a2.1 2.1 0 1 0 3 3l4.9-4.9a4.5 4.5 0 0 0 5.8-5.8l-2.6 2.6-2.8-.7-.7-2.8Z' },
  { id: 'search', label: 'Search', path: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35' },
  { id: 'code', label: 'Code', path: 'm8 7-5 5 5 5m8-10 5 5-5 5m-2-12-4 14' },
  { id: 'terminal', label: 'Terminal', path: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm4 5 3 2.5L8 15m5 0h3' },
  { id: 'check', label: 'Checklist', path: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2' },
  { id: 'bolt', label: 'Bolt', path: 'M13 2 4 14h7l-1 8 9-12h-7Z' },
  { id: 'branch', label: 'Branch', path: 'M6 3v12m0 3a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Zm0 0c0 5-4 7-12 7' },
  { id: 'book', label: 'Docs', path: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 1 4 17.5Zm0 12A2.5 2.5 0 0 1 6.5 15H20' },
  { id: 'compass', label: 'Explore', path: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.8-12.8-2.2 5.4-5.4 2.2 2.2-5.4Z' },
  { id: 'rocket', label: 'Rocket', path: 'M5 19c1.5-1.5 2.5-1 3.5-2l7.5-7.5c2.5-2.5 3.5-5.5 3.5-6.5-1 0-4 1-6.5 3.5L5.5 14c-1 1-.5 2-2 3.5ZM14 7l3 3M9.5 10.5 6 10l-2 2 3.5 1.5M13.5 14.5l.5 3.5-2 2-1.5-3.5' },
];

const ICON_BY_ID = new Map(HOME_ACTION_ICONS.map(icon => [icon.id, icon]));

export function homeActionIcon(id, size = 16) {
  const icon = ICON_BY_ID.get(id) || HOME_ACTION_ICONS[0];
  return homeIcon(icon.path, size);
}

export const DEFAULT_HOME_ACTIONS = [
  {
    id: 'idea',
    attr: 'data-idea',
    icon: 'dice',
    label: 'Give me an idea',
    prompt: 'Give me one idea for what to build next in this project. Suggest an idea only. Don’t make changes.',
    builtIn: null,
  },
  {
    id: 'history',
    attr: 'data-history',
    icon: 'history',
    label: 'Find patterns in chats',
    prompt: 'Suggest one idea based on my past requests. Give me ideas only. Don’t make changes.',
    builtIn: 'history',
  },
  {
    id: 'similar',
    attr: 'data-similar',
    icon: 'shuffle',
    label: 'More like this',
    prompt: 'Suggest one new idea inspired by the references I added. Give me ideas only. Don’t make changes.',
    builtIn: 'similar',
  },
];

const SUGGESTIONS = [
  {
    icon: 'bolt', label: 'Improve performance',
    prompt: 'Find a slow part of an everyday workflow in this project. Measure it, fix the biggest bottleneck you can confirm, and compare the same workflow before and after.',
  },
  {
    icon: 'wrench', label: 'Simplify a feature',
    prompt: 'Find a feature that takes too many steps. Make the common task simpler without losing any options. Show how the steps changed.',
  },
  {
    icon: 'bug', label: 'Try to break the UI',
    prompt: 'Use disposable data to try rapid clicks, interrupted actions and unexpected input in a common workflow. Reproduce a bug, add a regression test and fix it. If nothing breaks, tell me what you tried.',
  },
  {
    icon: 'compass', label: 'Check the mobile layout',
    prompt: 'Try a core workflow at phone width in portrait and landscape. Check for clipped content, hard-to-tap controls and fields hidden by the keyboard. Fix the biggest issue you can reproduce and show both orientations.',
  },
  {
    icon: 'sparkles', label: 'Polish a screen',
    prompt: 'Pick a frequently used screen and compare it with the rest of the app. Fix the most distracting inconsistencies in spacing, alignment or contrast. Show me before and after screenshots.',
  },
  {
    icon: 'terminal', label: 'Check keyboard access',
    prompt: 'Complete a common task using only the keyboard. Fix any unreachable controls, lost focus or keyboard traps you encounter, then repeat the task to verify the fix.',
  },
  {
    icon: 'rocket', label: 'Speed up tests',
    prompt: 'Time the tests people run most often. Find and remove wasted work without skipping checks or reducing coverage. Compare timings for the same tests before and after.',
  },
  {
    icon: 'search', label: 'Look for regressions',
    prompt: 'Review recent merges for changes that could break existing workflows. Try to reproduce the most likely regression, fix it if confirmed and add a test that catches it.',
  },
];

const [idea, history, similar] = DEFAULT_HOME_ACTIONS;
const starters = [idea, { ...SUGGESTIONS[1], id: 'simplify' }, { ...SUGGESTIONS[4], id: 'polish' }];
const templates = [...starters, history, similar, ...SUGGESTIONS.filter(item =>
  !starters.some(starter => starter.prompt === item.prompt)).map(item => ({ ...item, id: item.icon }))];
const byId = new Map(templates.map(item => [item.id, item]));
const unavailable = 'Could not save on this device. Check local storage and try again.';
const conflict = 'These buttons changed in another window. Reopen the editor to see the latest version.';

function readActions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const stored = JSON.parse(raw ?? '{}');
    if (stored?.version === 2 && Array.isArray(stored.items)) {
      const ids = new Set();
      for (const item of stored.items) {
        if (!item || typeof item.id !== 'string' || ids.has(item.id)
            || (!item.external && (typeof item.label !== 'string' || typeof item.prompt !== 'string'))) {
          throw new Error('Invalid saved action');
        }
        ids.add(item.id);
      }
      return { raw, items: stored.items };
    }
    if (!stored || typeof stored !== 'object' || Array.isArray(stored) || stored.version) throw new Error();
    // A legacy edit belongs to its slot, including cosmetic edits to project actions.
    const items = DEFAULT_HOME_ACTIONS.map((def, index) => {
      const edit = stored[def.id];
      if (!edit) return starters[index];
      return { ...def, label: edit.label?.trim() || def.label, prompt: edit.prompt?.trim() || def.prompt,
        icon: ICON_BY_ID.has(edit.icon) ? edit.icon : def.icon };
    });
    return { raw, items };
  } catch {
    return { items: starters };
  }
}

function resolve(item) {
  const def = byId.get(item.id);
  const builtIn = def?.prompt === item.prompt ? def?.builtIn : null;
  const hint = builtIn === 'history' ? 'Scans past chats first. Change the text to insert it directly.'
    : builtIn === 'similar' ? 'Uses selected merge references first. Change the text to insert it directly.' : '';
  return { ...item, builtIn, hint };
}

// Let the browser do the wrapping, including fractional font widths and zoom.
// A binary search keeps large libraries from forcing a layout per hidden item.
function fitRows(buttons, more, add) {
  const fit = count => {
    buttons.forEach((button, index) => { button.hidden = index >= count; });
    more.hidden = count === buttons.length;
    more.textContent = 'More (' + (buttons.length - count) + ')';
    if (!count) return true;
    const first = buttons[0].getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(add.parentElement).rowGap);
    return add.getBoundingClientRect().top <= first.top + first.height + gap + 1;
  };
  if (fit(buttons.length)) return [];
  let lo = 0, hi = buttons.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fit(mid)) lo = mid;
    else hi = mid;
  }
  fit(lo);
  return buttons.slice(lo);
}

export function mountHomeActions(container, { root, prompt, available, onTrigger, onHistoryRemoved, message }) {
  let state = readActions(), library, editor, target, overflow = [], actions = [];
  const buttons = new Map();
  const createButton = (label, attr) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute(attr, '');
    if (label) button.setAttribute('aria-label', label);
    container.append(button);
    return button;
  };
  const more = createButton('', 'data-more-prompts');
  more.setAttribute('aria-haspopup', 'menu');
  const add = createButton('New snippet', 'data-add-prompt');
  add.title = 'New snippet';
  add.innerHTML = homeIcon('M5 12h14M12 5v14', 18);

  const menu = document.createElement('div');
  menu.className = 'orc-menu home-action-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('popover', 'manual');
  menu.hidden = true;
  document.body.append(menu);

  function focus(id) {
    const button = buttons.get(id);
    (button?.hidden ? more : button || add).focus({ preventScroll: true });
  }
  function closeMenu({ refocus = false } = {}) {
    if (menu.hidden) return;
    hideContextMenu(menu);
    more.setAttribute('aria-expanded', 'false');
    if (refocus) target ? focus(target.id) : more.focus({ preventScroll: true });
    target = null;
  }
  bindContextMenu(menu, closeMenu);
  window.addEventListener('hashchange', () => closeMenu());
  document.addEventListener('wheel', event => {
    if (!menu.contains(event.target)) closeMenu();
  }, { passive: true });

  function layout() {
    if (!container.clientWidth) return;
    const focused = document.activeElement;
    overflow = fitRows([...buttons.values()], more, add);
    if (focused === more && more.hidden) add.focus({ preventScroll: true });
    else if (container.contains(focused) && focused !== document.activeElement) {
      // Measuring shorter rows can temporarily hide the focused button.
      (focused.hidden ? more : focused).focus({ preventScroll: true });
    }
  }
  function paint() {
    const focusedId = container.contains(document.activeElement) && document.activeElement.dataset.homeAction;
    closeMenu();
    const saved = new Map(library?.list().map(item => [item.id, item]));
    const hadHistory = actions.some(item => item.builtIn === 'history');
    actions = state.items.map(item => item.external
      ? saved.has(item.id) && { ...item, ...saved.get(item.id) } : resolve(item))
      .filter(item => item && available(item.builtIn));
    if (hadHistory && !actions.some(item => item.builtIn === 'history')) onHistoryRemoved();
    for (const button of buttons.values()) button.remove();
    buttons.clear();
    for (const action of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.homeAction = action.id;
      const attr = byId.get(action.id)?.attr;
      if (attr) button.setAttribute(attr, '');
      button.innerHTML = homeActionIcon(action.icon) + '<span>' + esc(action.label) + '</span>';
      button.title = action.label;
      container.insertBefore(button, more);
      buttons.set(action.id, button);
    }
    layout();
    if (focusedId) focus(focusedId);
  }
  new ResizeObserver(layout).observe(container);
  document.fonts?.ready.then(layout);
  document.fonts?.addEventListener('loadingdone', layout);
  paint();

  function save(items, expected = state, repaint = true) {
    if (expected.raw === undefined) throw new Error(unavailable);
    const raw = JSON.stringify({ version: 2, items });
    try {
      if (localStorage.getItem(STORAGE_KEY) !== expected.raw) throw new Error(conflict);
      localStorage.setItem(STORAGE_KEY, raw);
    } catch (error) {
      throw new Error(error.message === conflict ? conflict : unavailable);
    }
    state = { items, raw };
    if (repaint) paint();
  }

  function recordUse(id) {
    const action = actions.find(item => item.id === id);
    if (!action) return;
    try {
      const stats = { uses: (action.uses || 0) + 1, lastUsed: Date.now() };
      save(state.items.map(item => item.id === action.id ? { ...item, ...stats } : item), state, false);
      Object.assign(action, stats);
    } catch (error) { message(error.message); }
  }

  function choices() {
    const pinned = new Set(state.items.map(item => item.id));
    const options = templates.map(resolve).filter(item => available(item.builtIn)
      && !actions.some(other => other.prompt === item.prompt || other.label.toLowerCase() === item.label.toLowerCase()));
    return [...(library?.list() || []), ...options].filter(item => !pinned.has(item.id));
  }

  function remove(action, expected) {
    save(expected.items.filter(item => item.id !== action.id), expected);
    announce((action.external ? 'Removed from Home: ' : 'Deleted ') + action.label);
  }

  function edit(action = null) {
    if (editor) return;
    const expected = state;
    const options = action ? [] : choices().map(item => ({ icon: 'book', ...item }));
    let returnId = action?.id;
    editor = openHomeActionEditor({
      action, choices: options, icons: HOME_ACTION_ICONS, renderIcon: homeActionIcon,
      idea: prompt.hasAttribute('data-private-report') ? '' : prompt.value,
      onSave(fields, chosenId) {
        const source = action || options.find(item => item.id === chosenId);
        const id = source?.id || 'user-' + crypto.getRandomValues(new Uint32Array(3)).join('-');
        if (actions.some(item => item.id !== id && item.label.toLowerCase() === fields.label.toLowerCase())) {
          throw new Error('Choose a different button name.');
        }
        let update;
        if (source?.external) {
          if (!library || expected !== state || localStorage.getItem(STORAGE_KEY) !== expected.raw) throw new Error(conflict);
          update = library.update(source, fields);
        }
        const item = update ? { id: update.id, external: true, icon: fields.icon } : { id, ...fields };
        const items = action ? expected.items.map(old => old.id === id ? { ...old, ...item } : old)
          : [...expected.items, item];
        try {
          save(items, expected);
        } catch (error) {
          update?.rollback?.();
          throw error;
        }
        returnId = item.id;
        announce('Saved ' + fields.label + (buttons.get(returnId)?.hidden ? ' in More' : ''));
      },
      onDelete() { remove(action, expected); },
      onClose() {
        editor = null;
        if (root.hidden) return;
        focus(returnId);
        // WebKit can keep Home inert through close. Retry only if the
        // reader hasn't focused something else or opened another editor.
        requestAnimationFrame(() => {
          if (!root.hidden && !editor && document.activeElement === document.body) focus(returnId);
        });
      },
    });
  }

  function openMenu(action, x, y) {
    const anchor = buttons.get(action.id);
    const def = byId.get(action.id);
    const changed = def && ['icon', 'label', 'prompt'].some(key => action[key] !== def[key]);
    // Only replace text the user can recover from the built-in choices.
    const replaceable = def && templates.some(item => item.prompt === action.prompt);
    const replacements = replaceable ? choices().filter(item => !item.external && !item.builtIn) : [];
    const item = (act, label) => '<button type="button" role="menuitem" tabindex="-1" data-act="' + act + '">' + label + '</button>';
    target = action;
    menu.setAttribute('aria-label', 'Options for ' + action.label);
    menu.innerHTML = item('edit', 'Edit…') + (changed ? item('reset', 'Reset to default') : '')
      + item('delete', action.external ? 'Remove from Home' : 'Delete')
      + (replacements.length ? '<div role="separator"></div><div role="group" aria-label="Replace with">'
        + '<div aria-hidden="true">Replace with</div>' + replacements.map(option =>
          item(option.id, '<span>' + homeActionIcon(option.icon) + esc(option.label) + '</span>')).join('') + '</div>' : '');
    placeContextMenu(menu, anchor.hidden ? more : anchor, x, y);
  }

  menu.addEventListener('click', event => {
    const button = event.target.closest('[data-act]');
    const action = target;
    if (!button || !action) return;
    const act = button.dataset.act;
    if (act === 'delete' && !action.external) {
      button.dataset.act = 'confirm';
      button.textContent = 'Confirm deletion';
      button.focus();
      return;
    }
    closeMenu();
    if (act === 'edit') return edit(action);
    try {
      if (act === 'delete' || act === 'confirm') remove(action, state);
      else {
        const { label, prompt, icon } = byId.get(act === 'reset' ? action.id : act);
        const base = action.prompt === prompt ? { uses: action.uses, lastUsed: action.lastUsed } : {};
        const replacement = { id: action.id, label, prompt, icon, ...base };
        save(state.items.map(item => item.id === action.id ? replacement : item));
        announce('Saved ' + label);
      }
    } catch (error) { message(error.message); }
    focus(action.id);
  });

  more.addEventListener('click', () => {
    target = null;
    menu.setAttribute('aria-label', 'More quick prompts');
    more.setAttribute('aria-expanded', 'true');
    menu.replaceChildren(...overflow.map(button => {
      const row = button.cloneNode(true);
      row.hidden = false;
      row.setAttribute('role', 'menuitem');
      row.tabIndex = -1;
      row.dataset.overflowId = row.dataset.homeAction;
      row.removeAttribute('data-home-action');
      return row;
    }));
    placeContextMenu(menu, more);
  });
  add.addEventListener('click', () => edit());

  for (const surface of [container, menu]) {
    const hit = event => {
      const button = event.target.closest('[data-home-action],[data-overflow-id]');
      return button && actions.find(item => item.id === (button.dataset.homeAction || button.dataset.overflowId));
    };
    let held = false;
    surface.addEventListener('pointerdown', event => {
      held = false;
      const action = hit(event);
      if (!action || event.pointerType !== 'touch' || !event.isPrimary) return;
      const hold = setTimeout(() => {
        held = true;
        openMenu(action);
      }, 500);
      const stop = () => {
        clearTimeout(hold);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        window.removeEventListener('pointercancel', stop);
      };
      const move = e => {
        if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > 10) stop();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
      window.addEventListener('pointercancel', stop);
    });
    surface.addEventListener('contextmenu', event => {
      const action = hit(event);
      if (!action) return;
      event.preventDefault();
      if (event.pointerType === 'touch') held = true;
      openMenu(action, event.clientX, event.clientY);
    });
    surface.addEventListener('keydown', event => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      const action = hit(event);
      if (!action) return;
      event.preventDefault();
      openMenu(action);
    });
    surface.addEventListener('click', event => {
      const action = hit(event);
      if (!action || (held && event.detail)) return;
      closeMenu();
      onTrigger(action, buttons.get(action.id), () => recordUse(action.id));
    });
  }

  window.addEventListener('storage', event => {
    if (event.key !== STORAGE_KEY && event.key !== null && !library?.changed(event.key)) return;
    state = readActions();
    paint();
  });

  return {
    refresh: paint,
    registerLibrary(adapter) {
      library = adapter;
      paint();
      return {
        refresh: paint,
        dispose() {
          if (library === adapter) {
            editor?.close();
            library = null;
            paint();
          }
        },
      };
    },
    closeOverlays() {
      closeMenu();
      editor?.close();
    },
  };
}
