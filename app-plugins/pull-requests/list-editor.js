// What the board's tabs and the Layout step share for editing a list: the
// dialog that names a list and picks its filters, the filter chips a list
// shows in the Layout step, dragging to reorder, and a long press on a phone.

import { esc } from '/js/core.js';
import { DESCRIPTION_MAX, GROUP_OPTIONS, LIST_ICONS, NAME_MAX, SORT_OPTIONS } from './board-lists.js';
import {
  ADVANCED_FIELDS, CHANNEL_NAME_RE, MENU_GROUPS, REPO_NAME_RE, channelName, chips, hasTag, inChannel, menuOptions, normalizeFilters, repoInScope,
} from './pr-filters.js';

const LONG_PRESS_MS = 500;
const DRAG_START_PX = 6;
const REPO_RESULTS = 6;
const REPO_SEARCH_MS = 200;

// A list's filters as quiet chips: what it shows, with nothing to remove.
export function filterChipsHtml(filters, viewer = '') {
  return chips(normalizeFilters(filters), viewer)
    .map(chip => `<span class="prs-chip prs-chip-quiet"><em>${esc(chip.group)}</em>${esc(chip.label)}</span>`).join('');
}

// Tick boxes are named `pick-<group>`: the Repository and Author text fields
// already use `repo` and `author`.
function optionHtml(name, option, type = 'checkbox') {
  const count = option.count === undefined ? '' : `<small>${option.count}</small>`;
  return `<label class="prs-list-option"><input type="${type}" name="pick-${name}" value="${esc(option.value)}"${option.on ? ' checked' : ''}>
    <span>${esc(option.label)}</span>${count}</label>`;
}

// The Repository group: the chips, then a field that searches GitHub for a
// repository with no pull requests on the board yet.
function repoGroupHtml(options) {
  return `<fieldset class="prs-list-group"><legend>Repository</legend><div class="prs-list-typed">
    <div class="prs-list-options" data-repo-options>${options.map(option => optionHtml('repo', option)).join('')}</div>
    <div class="prs-repo-search">
      <input type="text" name="repo-search" role="combobox" aria-label="Add a repository" aria-autocomplete="list" aria-expanded="false"
        aria-controls="prs-repo-results" placeholder="Add a repository: search GitHub or type owner/repo" autocomplete="off" spellcheck="false">
      <div class="prs-repo-results" id="prs-repo-results" role="listbox" aria-label="Repositories" hidden></div>
    </div>
    <p class="prs-list-hint">Only ticked repositories filter the list. Unticked ones are suggestions from pull requests on the board now. Untick one you added to remove it.</p>
  </div></fieldset>`;
}

// The Slack groups take a name typed in their field as well as the ones on
// the board, so a list can follow a tag or channel before anything is posted.
const TYPED_GROUPS = {
  tag: { label: 'Add a Slack tag', placeholder: 'Add a tag, such as Payments' },
  channel: { label: 'Add a Slack channel', placeholder: 'Add a channel, such as #team-reviews' },
};

function typedGroupHtml(id, label, options) {
  const { label: field, placeholder } = TYPED_GROUPS[id];
  return `<fieldset class="prs-list-group"><legend>${label}</legend><div class="prs-list-typed">
    <div class="prs-list-options" data-typed-options="${id}">${options.map(option => optionHtml(id, option)).join('')}</div>
    <input type="text" name="typed-${id}" aria-label="${field}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false" enterkeyhint="done">
    <p class="prs-list-hint" data-typed-note="${id}" role="status"></p>
  </div></fieldset>`;
}

// How a list of your own shows its rows: groups, order and the mark on its tab.
function arrangeHtml(entry) {
  const select = (name, label, options, value) => `<label class="prs-advanced-field"><span>${label}</span>
    <orc-select name="${name}" aria-label="${label}">${options.map(option => `<option value="${option.id}"${option.id === (value || '') ? ' selected' : ''}>${esc(option.label)}</option>`).join('')}</orc-select></label>`;
  const icon = entry.icon || 'funnel';
  const marks = Object.entries(LIST_ICONS).map(([id, look]) => optionHtml('icon', { value: id, label: look.label, on: id === icon }, 'radio')).join('');
  return `${select('group', 'Groups', GROUP_OPTIONS, entry.group)}${select('sort', 'Order', SORT_OPTIONS, entry.sort)}
    <fieldset class="prs-list-group"><legend>Tab mark</legend><div class="prs-list-options">${marks}</div></fieldset>`;
}

function editorHtml({ entry, rows, viewer, lead, nameLabel, arrange }) {
  const filters = normalizeFilters(entry.filters);
  const options = menuOptions(rows, filters, viewer);
  const group = (id, label, items, type) => (items.length
    ? `<fieldset class="prs-list-group"><legend>${label}</legend><div class="prs-list-options">${items.map(option => optionHtml(id, option, type)).join('')}</div></fieldset>`
    : '');
  const text = ({ id, label, placeholder }) => `<label class="prs-advanced-field"><span>${label}</span>
      <input type="text" name="${id}" value="${esc(filters.advanced[id])}" placeholder="${esc(placeholder)}" autocomplete="off" spellcheck="false"></label>`;
  return `<form class="prs-advanced prs-list-form" novalidate>
    ${lead ? `<p class="prs-advanced-lead">${esc(lead)}</p>` : ''}
    <label class="prs-advanced-field"><span>${esc(nameLabel)}</span><input type="text" name="name" value="${esc(entry.name || '')}" maxlength="${NAME_MAX}" autocomplete="off"></label>
    <label class="prs-advanced-field"><span>Description</span><input type="text" name="description" value="${esc(entry.description || '')}" maxlength="${DESCRIPTION_MAX}" placeholder="Optional, shown under the tabs" autocomplete="off"></label>
    ${arrange ? arrangeHtml(entry) : ''}
    <div class="prs-list-filters" data-list-filters>
      ${MENU_GROUPS.map(({ id, label }) => (id === 'repo' ? repoGroupHtml(options.repo)
    : TYPED_GROUPS[id] ? typedGroupHtml(id, label, options[id]) : group(id, label, options[id]))).join('')}
      ${group('updated', 'Last updated', options.updated, 'radio')}
      ${ADVANCED_FIELDS.map(text).join('')}
      <div class="prs-advanced-field" role="group" aria-labelledby="prs-list-dates"><span id="prs-list-dates">Updated between</span>
        <span class="prs-advanced-range"><input type="date" name="from" value="${esc(filters.advanced.from)}" aria-label="Updated on or after">to<input type="date" name="to" value="${esc(filters.advanced.to)}" aria-label="Updated on or before"></span></div>
    </div>
    <p class="prs-list-error" role="alert" data-list-error></p>
    <button type="submit" hidden></button>
  </form>
  <div slot="footer" class="prs-advanced-foot"><span class="prs-advanced-count" data-list-count role="status"></span>
    <orc-button variant="secondary" data-list-cancel>Cancel</orc-button><orc-button variant="primary" data-list-save>Save</orc-button></div>`;
}

function formDraft(form) {
  const ticked = name => [...form.querySelectorAll(`input[name="pick-${name}"]:checked`)].map(input => input.value);
  const advanced = {};
  for (const id of [...ADVANCED_FIELDS.map(field => field.id), 'from', 'to']) advanced[id] = form.elements[id].value;
  return {
    name: form.elements.name.value,
    description: form.elements.description.value,
    filters: normalizeFilters({ repo: ticked('repo'), author: ticked('author'), status: ticked('status'), tag: ticked('tag'), channel: ticked('channel'), updated: ticked('updated')[0], advanced }),
    group: form.elements.group?.value || '',
    sort: form.elements.sort?.value || '',
    icon: ticked('icon')[0] || '',
  };
}

// Searches GitHub as you type in the Repository group's field and adds the
// repository you pick as a ticked chip. Search offers only repositories the
// board loads pull requests from (`scope`), and Enter on a whole owner/repo
// adds it even when search found nothing.
function bindRepoSearch(form, { rows, scope, changed }) {
  const field = form.elements['repo-search'];
  const list = form.querySelector('#prs-repo-results');
  const chips = form.querySelector('[data-repo-options]');
  let results = [];
  let active = -1;
  let timer = 0;
  let request = null;
  const lowered = text => String(text || '').toLowerCase();
  const chip = repo => [...chips.querySelectorAll('input[name="pick-repo"]')].find(input => lowered(input.value) === lowered(repo));
  const show = html => {
    list.innerHTML = html;
    list.hidden = !html;
    field.setAttribute('aria-expanded', String(!list.hidden && results.length > 0));
  };
  const close = () => {
    clearTimeout(timer);
    request?.abort();
    request = null;
    results = [];
    active = -1;
    field.removeAttribute('aria-activedescendant');
    show('');
  };
  const highlight = index => {
    active = index;
    list.querySelectorAll('[role="option"]').forEach((option, at) => option.setAttribute('aria-selected', String(at === index)));
    if (index >= 0) field.setAttribute('aria-activedescendant', `prs-repo-result-${index}`);
    else field.removeAttribute('aria-activedescendant');
  };
  const typed = () => {
    const name = field.value.trim();
    if (!REPO_NAME_RE.test(name)) return '';
    return repoInScope(scope, name) ? name : null;
  };
  const note = text => `<p class="prs-repo-note">${esc(text)}</p>`;
  const render = (error = '') => {
    const name = typed();
    const options = results.map((repo, at) => `<div class="prs-repo-result" role="option" id="prs-repo-result-${at}" data-repo="${esc(repo)}" aria-selected="false">${esc(repo)}</div>`).join('');
    let foot = error ? note(error) : '';
    if (!results.length && !error) {
      if (name) foot = note(`No match on GitHub. Press Enter to add ${name}.`);
      else if (name === null) foot = note(`${field.value.trim()} isn't on this board. Add it in the board's repository settings first.`);
      else foot = note('No repositories match.');
    }
    show(options + foot);
    highlight(results.length ? 0 : -1);
  };
  const pick = repo => {
    const ticked = chip(repo);
    if (ticked) ticked.checked = true;
    else {
      const count = rows.filter(row => lowered(row.repo) === lowered(repo)).length;
      chips.insertAdjacentHTML('beforeend', optionHtml('repo', { value: repo, label: repo, count, on: true }));
    }
    field.value = '';
    close();
    changed();
  };
  const search = async query => {
    request?.abort();
    const controller = new AbortController();
    request = controller;
    try {
      const res = await fetch(`/api/prs/repos?${new URLSearchParams({ q: query })}`, { signal: controller.signal, cache: 'no-store' });
      const data = await res.json();
      if (controller !== request) return;
      if (!res.ok) throw new Error(data.error || 'Could not search GitHub.');
      const needle = lowered(query);
      results = (data.repos || [])
        .filter(repo => lowered(repo).includes(needle) && repoInScope(scope, repo) && !chip(repo)?.checked)
        .slice(0, REPO_RESULTS);
      render(results.length ? '' : data.error || '');
    } catch (error) {
      if (controller.signal.aborted) return;
      results = [];
      render(error.message || 'Could not reach GitHub.');
    } finally {
      if (request === controller) request = null;
    }
  };
  field.addEventListener('input', event => {
    // Typing here filters nothing yet, so the count stays as it is.
    event.stopPropagation();
    clearTimeout(timer);
    const query = field.value.trim();
    if (query.length < 2) {
      close();
      return;
    }
    timer = setTimeout(() => search(query), REPO_SEARCH_MS);
  });
  field.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!results.length) return;
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      highlight((active + step + results.length) % results.length);
    } else if (event.key === 'Enter') {
      // Enter here picks a repository; it never saves the list.
      event.preventDefault();
      if (active >= 0 && results[active]) pick(results[active]);
      else if (typed()) pick(typed());
      else if (field.value.trim().length >= 2) render();
    } else if (event.key === 'Escape' && !list.hidden) {
      // Escape closes the results first, and the dialog on a second press.
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  });
  field.addEventListener('blur', close);
  // Pressing a result keeps focus in the field, so its blur does not close the list first.
  list.addEventListener('mousedown', event => event.preventDefault());
  list.addEventListener('click', event => {
    const option = event.target.closest('[data-repo]');
    if (option) pick(option.dataset.repo);
  });
}

// Enter in a Slack group's field ticks that tag or channel, adding it when
// the board has none. `channels` are the channels Orc reads, or null when
// unknown: a ticked channel outside them gets a note, since it matches
// nothing until it is added in the Slack step.
function bindTypedGroups(form, { rows, channels, changed }) {
  const lowered = text => String(text || '').toLowerCase();
  const reads = channels ? new Set(channels.map(channelName)) : null;
  const note = (id, text) => {
    const line = form.querySelector(`[data-typed-note="${id}"]`);
    if (line) line.textContent = text;
  };
  const noteUnread = () => {
    if (!reads) return note('channel', '');
    const unread = [...form.querySelectorAll('input[name="pick-channel"]:checked')].map(input => input.value).filter(name => !reads.has(name));
    note('channel', unread.length
      ? `${unread.map(name => `#${name}`).join(', ')} ${unread.length === 1 ? "isn't one of your review channels, so it matches" : "aren't among your review channels, so they match"} nothing until you add ${unread.length === 1 ? 'it' : 'them'} in Board settings, Slack.`
      : '');
  };
  const add = (id, text) => {
    const name = id === 'channel' ? channelName(text) : text.trim().replace(/^all$/i, 'All');
    if (!name) return false;
    if (id === 'channel' && !CHANNEL_NAME_RE.test(name)) {
      note(id, 'A channel name uses lower-case letters, numbers, dots, dashes or underscores.');
      return false;
    }
    const box = form.querySelector(`[data-typed-options="${id}"]`);
    const ticked = [...box.querySelectorAll(`input[name="pick-${id}"]`)].find(input => lowered(input.value) === lowered(name));
    if (ticked) ticked.checked = true;
    else {
      const count = rows.filter(row => (id === 'channel' ? inChannel(row, name) : hasTag(row, name))).length;
      box.insertAdjacentHTML('beforeend', optionHtml(id, { value: name, label: id === 'channel' ? `#${name}` : name, count, on: true }));
    }
    note(id, '');
    return true;
  };
  for (const id of Object.keys(TYPED_GROUPS)) {
    const field = form.elements[`typed-${id}`];
    if (!field) continue;
    // Typing here filters nothing yet, so the count stays as it is.
    field.addEventListener('input', event => {
      event.stopPropagation();
      if (id === 'channel') noteUnread();
      else note(id, '');
    });
    field.addEventListener('keydown', event => {
      if (event.key !== 'Enter') return;
      // Enter here adds the name; it never saves the list.
      event.preventDefault();
      if (!add(id, field.value)) return;
      field.value = '';
      noteUnread();
      changed();
    });
  }
  form.addEventListener('change', event => {
    if (event.target.name === 'pick-channel') noteUnread();
  });
  noteUnread();
}

let dialog = null;

// Opens the list dialog. `count(filters)` says how many pull requests the
// draft would show, and `scope` is the board's repository scope, which limits
// the repositories search offers, and `arrange` offers groups, order and a tab
// mark (lists of your own); `save(draft)` gets { name, description, filters,
// group, sort, icon } and
// returns an error message to keep the dialog open, or nothing to close it.
// `channels` are the Slack channels Orc reads, so a typed one it does not
// read can say so.
// Focus goes to the name, the description or the first filter, and `closed()`
// says where it goes after.
export function openListEditor({ heading, lead = '', entry = {}, rows = [], viewer = '', scope = null, channels = null, nameLabel = 'Name', focus = 'name', arrange = false, count, save, closed }) {
  dialog?.remove();
  dialog = document.createElement('orc-dialog');
  dialog.id = 'prs-list-dialog';
  dialog.className = 'prs-advanced-dialog prs-list-dialog';
  dialog.setAttribute('heading', heading);
  dialog.innerHTML = editorHtml({ entry, rows, viewer, lead, nameLabel, arrange });
  document.body.append(dialog);
  const form = dialog.querySelector('form');
  const error = dialog.querySelector('[data-list-error]');
  const recount = () => {
    if (!count) return;
    const matches = count(formDraft(form).filters);
    dialog.querySelector('[data-list-count]').textContent = `${matches} pull request${matches === 1 ? '' : 's'} ${matches === 1 ? 'matches' : 'match'}`;
  };
  const submit = () => {
    const problem = save(formDraft(form));
    if (problem) {
      error.textContent = problem;
      form.elements.name.focus();
      return;
    }
    dialog.close();
  };
  dialog.addEventListener('input', () => {
    error.textContent = '';
    recount();
  });
  dialog.addEventListener('change', recount);
  bindRepoSearch(form, { rows, scope, changed: recount });
  bindTypedGroups(form, { rows, channels, changed: recount });
  form.addEventListener('submit', event => {
    event.preventDefault();
    submit();
  });
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-list-save]')) submit();
    else if (event.target.closest('[data-list-cancel]')) dialog.close();
  });
  const mine = dialog;
  // Focus is handed on once the dialog has finished closing, which puts
  // focus back where it opened from first.
  dialog.addEventListener('close', () => {
    Promise.resolve(mine.updateComplete).then(() => requestAnimationFrame(() => {
      mine.remove();
      if (dialog === mine) dialog = null;
      closed?.();
    }));
  });
  recount();
  dialog.show();
  // The dialog draws its frame after show(), so focus waits for it.
  Promise.resolve(dialog.updateComplete).then(() => requestAnimationFrame(() => {
    if (!mine.isConnected) return;
    const target = focus === 'filters' ? mine.querySelector('[data-list-filters] input') : form.elements[focus];
    target?.focus();
    if (target?.select && focus !== 'filters') target.select();
  }));
}

// Stops the click that follows a gesture, if one comes within `ms`.
function swallowNextClick(root, ms = 800) {
  const swallow = click => {
    click.stopPropagation();
    click.preventDefault();
    root.removeEventListener('click', swallow, { capture: true });
  };
  root.addEventListener('click', swallow, { capture: true });
  setTimeout(() => root.removeEventListener('click', swallow, { capture: true }), ms);
}

// A touch held still opens the same menu a right-click does. iOS sends no
// contextmenu event, so this times the press itself.
export function bindLongPress(root, selector, open, { signal } = {}) {
  let press = null;
  const cancel = () => {
    clearTimeout(press?.timer);
    press = null;
  };
  root.addEventListener('pointerdown', event => {
    const target = event.pointerType === 'touch' && event.target.closest(selector);
    if (!target) return;
    cancel();
    press = { x: event.clientX, y: event.clientY, timer: setTimeout(() => {
      press = null;
      // The finger's release still clicks what it held; that is not a pick.
      swallowNextClick(root);
      open(target, event.clientX, event.clientY);
    }, LONG_PRESS_MS) };
  }, { signal });
  root.addEventListener('pointermove', event => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 10) cancel();
  }, { signal });
  for (const type of ['pointerup', 'pointercancel', 'scroll']) root.addEventListener(type, cancel, { signal, passive: true });
}

// Drag `selector` items inside `root` along `axis` ('x' or 'y') to reorder
// them. A mouse or pen drags the item itself (or its `handle`); the item
// slides with the pointer and `drop(id, beforeId)` gets the item it landed
// in front of, or null at the end. A drag swallows the click that would follow it.
export function bindDragReorder(root, selector, { axis = 'x', handle = null, drop, idOf = item => item.dataset.listId, signal } = {}) {
  let drag = null;
  const pos = event => (axis === 'x' ? event.clientX : event.clientY);
  const mid = rect => (axis === 'x' ? rect.left + rect.width / 2 : rect.top + rect.height / 2);
  root.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const grip = handle ? event.target.closest(handle) : event.target;
    const item = grip?.closest(selector);
    if (!item || !root.contains(item) || (event.pointerType === 'touch' && !handle)) return;
    drag = { item, start: pos(event), pointer: event.pointerId, moving: false };
  }, { signal });
  root.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const delta = pos(event) - drag.start;
    if (!drag.moving) {
      if (Math.abs(delta) < DRAG_START_PX) return;
      drag.moving = true;
      drag.item.setPointerCapture?.(event.pointerId);
      drag.item.dataset.dragging = 'true';
      root.dataset.dragging = 'true';
    }
    event.preventDefault();
    drag.item.style.transform = axis === 'x' ? `translateX(${delta}px)` : `translateY(${delta}px)`;
  }, { signal });
  const end = event => {
    if (!drag || event.pointerId !== drag.pointer) return;
    const { item, moving } = drag;
    drag = null;
    if (!moving) return;
    item.style.transform = '';
    delete item.dataset.dragging;
    delete root.dataset.dragging;
    if (event.type === 'pointercancel') return;
    const others = [...root.querySelectorAll(selector)].filter(other => other !== item && !other.hidden);
    const at = pos(event);
    const before = others.find(other => mid(other.getBoundingClientRect()) > at);
    // The click that ends a drag is not a pick.
    swallowNextClick(root, 0);
    drop(idOf(item), before ? idOf(before) : null);
  };
  root.addEventListener('pointerup', end, { signal });
  root.addEventListener('pointercancel', end, { signal });
}
