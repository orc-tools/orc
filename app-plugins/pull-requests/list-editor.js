// What the board's tabs and the Layout step share for editing a list: the
// dialog that names a list and picks its filters, the filter chips a list
// shows in the Layout step, dragging to reorder, and a long press on a phone.

import { esc } from '/js/core.js';
import { DESCRIPTION_MAX, NAME_MAX } from './board-lists.js';
import { ADVANCED_FIELDS, MENU_GROUPS, chips, menuOptions, normalizeFilters } from './pr-filters.js';

const LONG_PRESS_MS = 500;
const DRAG_START_PX = 6;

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

function editorHtml({ entry, rows, viewer, lead, nameLabel }) {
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
    <div class="prs-list-filters" data-list-filters>
      ${MENU_GROUPS.map(({ id, label }) => group(id, label, options[id])).join('')}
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
    filters: normalizeFilters({ repo: ticked('repo'), author: ticked('author'), status: ticked('status'), updated: ticked('updated')[0], advanced }),
  };
}

let dialog = null;

// Opens the list dialog. `count(filters)` says how many pull requests the
// draft would show; `save(draft)` gets { name, description, filters } and
// returns an error message to keep the dialog open, or nothing to close it.
// Focus goes to the name, the description or the first filter, and `closed()`
// says where it goes after.
export function openListEditor({ heading, lead = '', entry = {}, rows = [], viewer = '', nameLabel = 'Name', focus = 'name', count, save, closed }) {
  dialog?.remove();
  dialog = document.createElement('orc-dialog');
  dialog.id = 'prs-list-dialog';
  dialog.className = 'prs-advanced-dialog prs-list-dialog';
  dialog.setAttribute('heading', heading);
  dialog.innerHTML = editorHtml({ entry, rows, viewer, lead, nameLabel });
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
