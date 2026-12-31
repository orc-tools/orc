// The preset tabs above the route board in Orchestrate's settings: which
// preset the board is showing, and adding, renaming, reordering and deleting
// them. The first preset is the one a launch gets when it picks none.
import { agentMarkHtml } from './agent-marks.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from './context-menu.js';
import { announce, esc } from './core.js';
import { cloudAccountStatus, loadCloud, syncSwarmProfiles } from './connect-status.js';
import { knownAgentLabel, ncAgentOptions } from './launch-options.js';
import { glideAll, glideFrom, placesOf } from './motion.js';
import { trackUsage } from './usage-tracking.js';
import { MAX_ICON, NAME_LENGTH, presetAvailability, presetDefaultAgent, presetIcon, savedIcon, sharedPreset, shareText, unusedName } from './orchestrate-routes.js';

const PLUS = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const MORE = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="3" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none"/><circle cx="13" cy="8" r="1.2" fill="currentColor" stroke="none"/></svg>';

const REORDER_HINT = 'Drag to reorder. Alt+Left or Alt+Right to move with the keyboard.';

const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 8);
// An uploaded icon is drawn to this square and saved as a PNG.
const ICON_SIZE = 64;
const ICON_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
// The Presets glyph, for a preset with neither Planner nor Orchestrator routed.
const TREE = '<svg class="orch-preset-tree" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v6M5 16v-6h14v6"/><circle cx="12" cy="3" r="2"/><circle cx="5" cy="19" r="3"/><circle cx="19" cy="19" r="3"/></svg>';
// Crescent moon for a sleeping preset whose required model/agent is unavailable here.
const MOON = '<svg class="orch-sleep-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

const agentName = knownAgentLabel;

// A preset's icon as a small picture, or '' when it has none.
export function iconHtml(icon) {
  if (icon?.image) return `<img class="orch-preset-image" src="${esc(icon.image)}" alt="">`;
  if (icon?.agent) return agentMarkHtml(icon.agent).replace('class="mark"', 'class="mark orch-preset-mark"');
  return '';
}

// A picked image file as a PNG data URL, cover-fit to ICON_SIZE square.
async function iconFromFile(file) {
  if (!ICON_TYPES.includes(file.type)) throw new Error('Pick a PNG, JPEG or WebP image');
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error('That image could not be read'); });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ICON_SIZE;
  const scale = Math.max(ICON_SIZE / bitmap.width, ICON_SIZE / bitmap.height);
  const width = bitmap.width * scale, height = bitmap.height * scale;
  canvas.getContext('2d').drawImage(bitmap, (ICON_SIZE - width) / 2, (ICON_SIZE - height) / 2, width, height);
  bitmap.close?.();
  const image = canvas.toDataURL('image/png');
  if (image.length > MAX_ICON) throw new Error('That image is too large to save as an icon');
  return image;
}

// "Preset 2", or the next number no preset already has.
export function freshName(presets) {
  const taken = new Set(presets.map(preset => preset.name.toLowerCase()));
  let number = presets.length + 1;
  while (taken.has(`profile ${number}`)) number += 1;
  return `Profile ${number}`;
}

const html = () => `
  <div class="orch-presets" data-track-area="Swarm profiles">
    <div class="orch-presets-bar">
      <div class="orch-presets-list" role="group" aria-label="Swarm profiles" data-orch-presets-list></div>
      <div class="orch-presets-actions">
        <button type="button" class="orch-presets-add" data-orch-presets-add>${PLUS}<span>New profile</span></button>
        <button type="button" class="orch-presets-more" data-orch-presets-more aria-label="Profile actions" title="Profile actions" aria-haspopup="menu" aria-controls="orch-preset-menu" aria-expanded="false">${MORE}</button>
      </div>
      <div class="orch-presets-side" hidden>
        <p class="settings-note" data-orch-presets-status role="status" aria-live="polite"></p>
        <button type="button" class="orch-presets-act" data-orch-presets-undo hidden>Undo</button>
      </div>
    </div>
    <div class="orch-profile-sync" data-orch-presets-sync hidden>
      <p class="settings-hint" id="orch-profile-sync-scope" data-orch-presets-sync-hint></p>
      <button type="button" class="settings-btn-inline" data-orch-presets-sync-btn aria-describedby="orch-profile-sync-scope" hidden></button>
    </div>
    <div id="orch-preset-menu" class="orc-menu" role="menu" popover="manual" hidden></div>
    <div class="orch-presets-share" data-orch-presets-share hidden>
      <label class="orch-presets-share-label" for="orch-presets-share-text" data-orch-presets-share-label></label>
      <textarea id="orch-presets-share-text" rows="3" autocomplete="off" spellcheck="false" data-orch-presets-share-text></textarea>
      <div class="orch-presets-share-actions">
        <button type="button" class="orch-presets-act" data-orch-presets-share-add>Add profile</button>
        <button type="button" class="orch-presets-act" data-orch-presets-share-close>Close</button>
      </div>
    </div>
    <div class="orch-preset-sleep-banner" data-orch-presets-sleep role="status" hidden>
      <span class="orch-preset-sleep-mark" aria-hidden="true">${MOON}</span>
      <div class="orch-preset-sleep-copy">
        <p class="orch-preset-sleep-title" data-orch-presets-sleep-title></p>
        <p class="orch-preset-sleep-detail" data-orch-presets-sleep-detail></p>
      </div>
      <button type="button" class="orch-preset-sleep-delete" data-orch-presets-sleep-delete hidden></button>
    </div>
    <fieldset class="orch-preset-icons" data-orch-presets-icons hidden>
      <legend class="orch-preset-icons-legend">Icon</legend>
      <div class="orch-preset-icons-list" data-orch-presets-icon-list></div>
      <label class="orch-preset-icon orch-preset-upload" title="A PNG, JPEG or WebP image, cropped to a square">
        <input type="file" accept="${ICON_TYPES.join(',')}" data-orch-presets-upload>
        <span>Upload…</span>
      </label>
    </fieldset>
    <p class="settings-hint orch-presets-hint" data-orch-presets-hint hidden></p>
  </div>`;

// `shown()` is the id of the preset the board shows and `show(id)` moves it.
export function mountPresets(slot, { signal, saved, saveRules, changed, shown, show, max, consumePendingCreate, racks = () => [] }) {
  slot.innerHTML = html();
  const part = name => slot.querySelector(`[data-orch-presets-${name}]`);
  const list = part('list');
  let tabMarkup = '';
  const nameInput = () => part('name');
  let undoTo = null;
  // The id of the preset whose tab is a text field.
  let renaming = null;
  // A newly added preset while its first name is being typed, before it is saved.
  let draft = null;
  let saving = Promise.resolve();
  // A drag in progress.
  let dragging = null;
  // Swallows the click that ends a drag, so dropping a tab does not show it.
  let dropClick = false;
  let syncBusy = false;
  let cloudStatus = cloudAccountStatus();

  const listed = () => draft ? [...saved.presets, draft] : saved.presets;
  const current = () => saved.presets.find(preset => preset.id === shown()) || saved.presets[0];
  const syncLabel = count => count === 1 ? 'Sync 1 profile' : `Sync all ${count} profiles`;

  function paintSync() {
    const row = part('sync');
    const hint = part('sync-hint');
    const btn = part('sync-btn');
    if (!row || !hint || !btn) return;
    if (!cloudStatus?.signedIn || !cloudStatus.sync) {
      row.hidden = true;
      btn.hidden = true;
      return;
    }
    row.hidden = false;
    const synced = Boolean(cloudStatus.swarmProfiles?.synced);
    if (synced) {
      btn.hidden = true;
      hint.textContent = cloudStatus.swarmProfiles?.offline
        ? 'Offline — showing your last synced profiles.'
        : `Synced across computers signed in as ${cloudStatus.login}.`;
      return;
    }
    hint.textContent = 'Keep these profiles in sync across computers signed in to Orc Connect.';
    const count = saved.presets.length;
    btn.hidden = !count;
    btn.disabled = syncBusy || Boolean(draft);
    btn.textContent = syncBusy ? 'Syncing…' : syncLabel(count);
  }

  function setStatus(text, { undo = false, error = false } = {}) {
    part('status').textContent = text;
    part('status').classList.toggle('error', error);
    part('undo').hidden = !undo;
    slot.querySelector('.orch-presets-side').hidden = !text && !undo;
  }

  // A tab's badge: the preset's icon, or its place when it has none.
  const badgeHtml = (entry, index) => {
    const icon = iconHtml(presetIcon(entry));
    return icon ? `<span class="orch-preset-badge" aria-hidden="true">${icon}</span>`
      : `<span class="orch-preset-number" aria-hidden="true">${index + 1}</span>`;
  };

  // The Icon choices for the preset shown: its planning agent, every agent the composer
  // offers, and an uploaded image once there is one.
  let iconKey = null;
  function paintIcons(preset) {
    const chosen = savedIcon(preset.icon), defaultAgent = presetDefaultAgent(preset);
    const choices = [
      { value: '', label: defaultAgent ? `Automatic (${agentName(defaultAgent)})` : 'Automatic', text: 'Automatic',
        picture: defaultAgent ? iconHtml({ agent: defaultAgent }) : TREE },
      ...ncAgentOptions().map(([agent, label]) => ({ value: `agent:${agent}`, label, picture: iconHtml({ agent }) })),
      ...chosen?.image ? [{ value: 'image', label: 'Uploaded image', picture: iconHtml(chosen) }] : [],
    ];
    const checked = chosen?.image ? 'image' : chosen?.agent ? `agent:${chosen.agent}` : '';
    part('icons').querySelector('legend').textContent = `Icon for ${preset.name}`;
    const key = JSON.stringify([preset.id, checked, choices.map(choice => [choice.value, choice.label, choice.picture.length])]);
    if (key === iconKey) return;
    iconKey = key;
    const group = part('icon-list'), focused = group.contains(document.activeElement);
    group.innerHTML = choices.map(choice => `<label class="orch-preset-icon${choice.text ? ' has-text' : ''}" title="${esc(choice.label)}">
      <input type="radio" name="orch-preset-icon" value="${esc(choice.value)}" aria-label="${esc(choice.label)}"${choice.value === checked ? ' checked' : ''}>
      <span class="orch-preset-icon-picture" aria-hidden="true">${choice.picture}</span>${choice.text ? `<span aria-hidden="true">${esc(choice.text)}</span>` : ''}
    </label>`).join('');
    if (focused) group.querySelector('input:checked')?.focus();
  }

  // Saves the shown preset with icon, or without one for the planner's agent.
  // Replacing an uploaded image can be undone.
  function saveIcon(icon) {
    const preset = current();
    const rest = { ...preset };
    delete rest.icon;
    const replaced = Boolean(savedIcon(preset.icon)?.image) && icon?.image !== preset.icon.image;
    trackUsage('orchestrate.preset', 'Orchestrate presets › Icon', { kind: icon?.image ? 'image' : icon?.agent ? 'agent' : 'planner' });
    return save(saved.presets.map(entry => entry === preset ? { ...rest, ...icon && { icon } } : entry), { undo: replaced });
  }

  function tabHtml(entry, index, preset, status) {
    if (entry.id === renaming) return `<span class="orch-preset is-renaming">${badgeHtml(entry, index)}<input type="text" value="${esc(entry.name)}" maxlength="${NAME_LENGTH}" size="${Math.max(entry.name.length, 8)}" autocomplete="off" spellcheck="false" aria-label="Preset name" data-orch-presets-name></span>`;
    const reorder = saved.presets.length > 1;
    const sleeping = Boolean(status?.sleeping);
    const title = [
      sleeping && `${status.reason}. Hidden from the model picker.`,
      'Right-click for preset actions.',
      entry === preset && 'Double-click to rename.',
      reorder && REORDER_HINT,
    ].filter(Boolean).join(' ');
    const pill = sleeping ? `<span class="orch-preset-sleep">${MOON}<span>Sleeping</span></span>` : '';
    return `<button type="button" class="orch-preset${sleeping ? ' is-sleeping' : ''}"${sleeping ? ' data-sleeping' : ''} data-track="Show preset" data-preset="${esc(entry.id)}" aria-pressed="${entry === preset}" aria-haspopup="menu" aria-keyshortcuts="Shift+F10${reorder ? ' Alt+ArrowLeft Alt+ArrowRight' : ''}"${reorder ? ' data-reorder' : ''}${title ? ` title="${esc(title)}"` : ''}>${badgeHtml(entry, index)}<span class="orch-preset-name">${esc(entry.name)}</span>${pill}</button>`;
  }

  function sleepDetailText(status, several) {
    if (status.missingAgents.length) {
      const names = status.missingAgents.map(agentName);
      const agents = names.length <= 1 ? names[0]
        : names.length === 2 ? `${names[0]} and ${names[1]}`
        : `${names.slice(0, -1).join(', ')}, and ${names.at(-1)}`;
      return `${status.reason}. ${several
        ? `Sign back into ${agents}, pick another model below, or delete this preset.`
        : `Sign back into ${agents}, or pick another model below.`}`;
    }
    return `${status.reason}. ${several
      ? 'Pick another model below, or delete this preset.'
      : 'Pick another model below.'}`;
  }

  function paint() {
    const preset = current();
    if (!preset) return;
    if (dragging) return;
    const presets = listed();
    const currentRacks = racks();
    const statuses = new Map(presets.map(entry => [entry.id, presetAvailability(currentRacks, entry.routes)]));
    if (renaming && !presets.some(entry => entry.id === renaming)) renaming = null;
    const active = draft || preset;
    // A tab being typed in is left alone, so a repaint cannot take the text.
    if (!nameInput()) {
      // A refresh between pointerdown and release must not take away the pressed tab.
      const markup = presets.map((entry, index) => tabHtml(entry, index, active, statuses.get(entry.id))).join('');
      if (markup !== tabMarkup) {
        const focusedId = list.contains(document.activeElement) ? document.activeElement.closest('[data-preset]')?.dataset.preset : null;
        list.innerHTML = tabMarkup = markup;
        if (focusedId) tab(focusedId)?.focus({ preventScroll: true });
      }
    }
    paintIcons(preset);
    const several = saved.presets.length > 1;
    if (menuId && (!tab(menuId) || several !== !!menu.querySelector('.is-danger'))) closeMenu();
    const activeStatus = statuses.get(preset.id);
    const sleepBanner = part('sleep');
    sleepBanner.hidden = !activeStatus?.sleeping;
    if (activeStatus?.sleeping) {
      part('sleep-title').textContent = `${preset.name} is sleeping — hidden from the model picker.`;
      part('sleep-detail').textContent = sleepDetailText(activeStatus, several);
      const sleepDelete = part('sleep-delete');
      sleepDelete.hidden = !several;
      sleepDelete.textContent = `Delete ${preset.name}`;
    }
    part('hint').hidden = true;
    const full = presets.length >= max;
    part('add').disabled = full || Boolean(draft);
    part('add').title = full ? `Swarm keeps up to ${max} profiles` : 'Copy only the Orchestrator and Implementer';
    paintSync();
  }

  // Saves the whole list. `then` runs once it is saved, and `done` is the
  // status shown then.
  function save(presets, { undo = false, rollback = null, then = null, done = '' } = {}) {
    const before = rollback || saved.presets;
    setStatus('');
    const run = saving.then(async () => {
      try {
        await saveRules({ presets });
        undoTo = undo ? before : null;
        then?.();
        setStatus(done, { undo });
      } catch (error) {
        if (rollback) saved.presets = rollback;
        setStatus(`${error.message}.`, { error: true });
      }
      paint();
    });
    saving = run.catch(() => {});
    return run;
  }

  function rename(id) {
    renaming = id;
    list.innerHTML = tabMarkup = '';
    paint();
    nameInput().focus();
    nameInput().select();
  }

  // Ends a rename: saves a new name, and puts the tab back either way.
  function settle({ keep = true, refocus = false } = {}) {
    const input = nameInput();
    if (!input || !renaming) return;
    const name = input.value.replace(/\s+/g, ' ').trim();
    const creating = draft && draft.id === renaming ? draft : null;
    const preset = creating || saved.presets.find(entry => entry.id === renaming);
    draft = null;
    renaming = null;
    input.remove();
    if (!preset) {
      paint();
      return;
    }
    if (creating) {
      if (!keep) {
        paint();
        if (refocus) part('add').focus();
        return;
      }
      const added = { ...creating, name: name || creating.name };
      const prev = saved.presets;
      const next = [...prev, added];
      trackUsage('orchestrate.preset', 'Orchestrate presets › New preset', { presets: next.length });
      saved.presets = next;
      show(added.id);
      paint();
      if (refocus) tab(added.id)?.focus();
      save(next, { rollback: prev });
      return;
    }
    if (!keep || !name || name === preset.name) {
      paint();
      if (refocus) tab(preset.id)?.focus();
      return;
    }
    const prev = saved.presets;
    const next = prev.map(entry => entry === preset ? { ...entry, name } : entry);
    trackUsage('orchestrate.preset', 'Orchestrate presets › Rename');
    saved.presets = next;
    paint();
    if (refocus) tab(preset.id)?.focus();
    save(next, { rollback: prev });
  }

  const tab = id => list.querySelector(`[data-preset="${CSS.escape(id)}"]`);

  function reorder(ids) {
    const byId = new Map(saved.presets.map(entry => [entry.id, entry]));
    const presets = ids.map(id => byId.get(id));
    if (presets.every((entry, index) => entry === saved.presets[index])) return null;
    trackUsage('orchestrate.preset', 'Orchestrate presets › Reorder');
    // The board shows the first preset until one is picked, so the one shown
    // is named before another can become first.
    const showing = current().id;
    return save(presets, { undo: true, then: () => show(showing) });
  }

  async function movePreset(id, offset) {
    const ids = saved.presets.map(entry => entry.id);
    const from = ids.indexOf(id), to = from + offset;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    await reorder(ids);
    tab(id)?.focus();
  }

  const menu = slot.querySelector('#orch-preset-menu');
  const more = part('more');
  let menuId = null;

  function closeMenu({ refocus = false } = {}) {
    if (!menuId) return;
    const origin = more.ariaExpanded === 'true' ? more : tab(menuId);
    hideContextMenu(menu);
    more.ariaExpanded = 'false';
    if (refocus) origin?.focus({ preventScroll: true });
    menuId = null;
  }

  function openMenu(id, x, y, anchorEl = null) {
    if (dragging) return;
    settle();
    const anchor = anchorEl || tab(id);
    if (!anchor) return;
    const targetPreset = saved.presets.find(entry => entry.id === id) || current();
    if (!targetPreset) return;
    menuId = targetPreset.id;
    more.ariaExpanded = String(anchor === more);
    const full = saved.presets.length >= max;
    const iconsOpen = !part('icons').hidden && targetPreset.id === shown();
    menu.setAttribute('aria-label', 'Actions for ' + targetPreset.name);
    const index = saved.presets.indexOf(targetPreset);
    menu.innerHTML = `
      <div class="orch-menu-profile" aria-hidden="true">${esc(targetPreset.name)}</div>
      <button type="button" role="menuitem" tabindex="-1" data-action="rename">Rename</button>
      <button type="button" role="menuitem" tabindex="-1" data-action="icon">${iconsOpen ? 'Hide icon picker' : 'Change icon'}</button>
      <button type="button" role="menuitem" tabindex="-1" data-action="export">Export</button>
      <button type="button" role="menuitem" tabindex="-1" data-action="import"${full || draft ? ' disabled' : ''}>Import…</button>
      ${index > 0 ? '<button type="button" role="menuitem" tabindex="-1" data-action="earlier">Move earlier</button>' : ''}
      ${index < saved.presets.length - 1 ? '<button type="button" role="menuitem" tabindex="-1" data-action="later">Move later</button>' : ''}
      ${saved.presets.length > 1 ? `<div role="separator"></div>
        <button type="button" role="menuitem" tabindex="-1" data-action="delete" class="is-danger">Delete</button>` : ''}`;
    placeContextMenu(menu, anchor, x, y);
    // If the menu had to move up, leave the button free for a second tap.
    if (anchor === more) {
      const button = more.getBoundingClientRect(), box = menu.getBoundingClientRect();
      if (box.top < button.bottom && button.left >= box.width + 8) {
        menu.style.left = `${button.left - box.width - 4}px`;
      }
    }
  }

  bindContextMenu(menu, closeMenu, { signal });
  // The shared menu dismisses on outside pointerdown, before the button's click.
  let togglingClosed = false;
  window.addEventListener('pointerdown', event => {
    togglingClosed = more.ariaExpanded === 'true' && more.contains(event.target);
  }, { capture: true, signal });
  more.addEventListener('click', event => {
    if (togglingClosed && event.detail) return;
    const preset = current();
    if (!preset) return;
    if (!menu.hidden) { closeMenu(); return; }
    const rect = more.getBoundingClientRect();
    openMenu(preset.id, rect.right, rect.bottom + 4, more);
  }, { signal });
  list.addEventListener('contextmenu', event => {
    const anchor = event.target.closest('[data-preset]');
    if (!anchor) return;
    event.preventDefault();
    if (event.pointerType === 'touch') dropClick = true;
    if (menu.hidden) openMenu(anchor.dataset.preset, event.clientX, event.clientY);
  }, { signal });
  menu.addEventListener('click', async event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    const preset = saved.presets.find(entry => entry.id === menuId);
    closeMenu({ refocus: true });
    if (action === 'import') {
      let text = null;
      try { text = await navigator.clipboard.readText(); } catch {}
      if (typeof text !== 'string') {
        openShare();
        return;
      }
      if (addShared(text)) closeShare();
      return;
    }
    if (!preset) return;
    if (action === 'earlier' || action === 'later') movePreset(preset.id, action === 'earlier' ? -1 : 1);
    if (action === 'rename') rename(preset.id);
    if (action === 'icon') {
      const hide = !part('icons').hidden && preset.id === shown();
      if (preset.id !== shown()) show(preset.id);
      part('icons').hidden = hide;
    }
    if (action === 'export') exportPreset(preset);
    if (action === 'delete') deletePreset(preset);
  }, { signal });

  // Drag to reorder. The tab follows the pointer and takes the place of the
  // tab under it, so it works however the tabs wrap.
  list.addEventListener('pointerdown', event => {
    dropClick = false;
    const held = event.target.closest('[data-preset]');
    if (!held || event.button !== 0 || !event.isPrimary || dragging) return;
    const start = held.getBoundingClientRect();
    const drag = { tab: held, id: held.dataset.preset, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      grabX: event.clientX - start.left, grabY: event.clientY - start.top, moved: false, dx: 0, dy: 0 };

    const hold = event.pointerType === 'touch' ? setTimeout(() => {
      dropClick = true;
      if (menu.hidden) openMenu(drag.id);
    }, 500) : null;
    const cancelHold = () => clearTimeout(hold);
    if (hold) signal?.addEventListener('abort', cancelHold, { once: true });
    const place = () => {
      held.style.transform = '';
      const at = held.getBoundingClientRect();
      held.style.transform = `translate(${drag.dx - at.left}px, ${drag.dy - at.top}px) scale(1.04)`;
    };
    const move = e => {
      if (e.pointerId !== drag.pointer) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      cancelHold();
      if (!held.hasAttribute('data-reorder') || dropClick || !menu.hidden) return;
      if (!drag.moved) {
        drag.moved = true;
        dragging = drag;
        // The list holds the pointer once a drag starts: moving the tab in the
        // page would drop it, and a plain click must still reach the tab.
        list.setPointerCapture(drag.pointer);
        list.classList.add('reordering');
        held.classList.add('dragging');
      }
      drag.dx = e.clientX - drag.grabX;
      drag.dy = e.clientY - drag.grabY;
      const over = [...list.querySelectorAll('[data-preset]')].find(other => {
        if (other === held) return false;
        const box = other.getBoundingClientRect();
        return e.clientY >= box.top && e.clientY <= box.bottom && e.clientX >= box.left && e.clientX <= box.right;
      });
      if (over) {
        const box = over.getBoundingClientRect();
        const after = e.clientX > box.left + box.width / 2;
        const anchor = after ? over.nextElementSibling : over;
        if (anchor !== held && anchor !== held.nextElementSibling) {
          const before = placesOf(list.querySelectorAll('[data-preset]'));
          list.insertBefore(held, anchor);
          tabMarkup = '';
          glideAll(before, held);
        }
      }
      place();
    };
    const finish = e => {
      if (e.pointerId !== drag.pointer) return;
      cancelHold();
      signal?.removeEventListener('abort', cancelHold);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      list.removeEventListener('lostpointercapture', finish);
      if (list.hasPointerCapture(drag.pointer)) list.releasePointerCapture(drag.pointer);
      if (!drag.moved) return;
      dropClick = true;
      const from = held.getBoundingClientRect();
      held.style.transform = '';
      held.classList.remove('dragging');
      list.classList.remove('reordering');
      dragging = null;
      glideFrom(held, from);
      const ids = [...list.querySelectorAll('[data-preset]')].map(other => other.dataset.preset);
      const saving = e.type === 'pointerup' ? reorder(ids) : null;
      // Saving repaints; a cancelled drag repaints the tabs where they were.
      if (!saving) paint();
    };
    window.addEventListener('pointermove', move, { signal });
    window.addEventListener('pointerup', finish, { signal });
    window.addEventListener('pointercancel', finish, { signal });
    list.addEventListener('lostpointercapture', finish, { signal });
  }, { signal });

  list.addEventListener('click', event => {
    if (dropClick && event.detail !== 0) {
      dropClick = false;
      event.preventDefault();
      return;
    }
    const id = event.target.closest('[data-preset]')?.dataset.preset;
    if (!id || id === shown()) return;
    setStatus('');
    show(id);
    tab(id)?.focus({ preventScroll: true });
  }, { signal });
  list.addEventListener('dblclick', event => {
    const id = event.target.closest('[data-preset]')?.dataset.preset;
    if (id && id === shown()) rename(id);
  }, { signal });
  list.addEventListener('focusout', event => {
    if (event.target === nameInput()) settle();
  }, { signal });
  list.addEventListener('keydown', async event => {
    const anchor = event.target.closest('[data-preset]');
    if (anchor && (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))) {
      event.preventDefault();
      openMenu(anchor.dataset.preset);
      return;
    }
    if (anchor?.hasAttribute('data-reorder') && event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      await movePreset(anchor.dataset.preset, event.key === 'ArrowLeft' ? -1 : 1);
      return;
    }
    if (event.target !== nameInput()) return;
    if (event.key === 'Enter') settle({ refocus: true });
    else if (event.key === 'Escape') settle({ keep: false, refocus: true });
    else return;
    event.preventDefault();
  }, { signal });
  list.addEventListener('input', event => {
    if (event.target === nameInput()) event.target.size = Math.max(event.target.value.length, 8);
  }, { signal });

  part('icon-list').addEventListener('change', event => {
    const value = event.target.value;
    if (value === 'image') return;
    if (value.startsWith('agent:')) saveIcon({ agent: value.slice('agent:'.length) });
    else saveIcon(null);
  }, { signal });

  part('upload').addEventListener('change', async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const image = await iconFromFile(file);
      await saveIcon({ image });
    } catch (error) {
      setStatus(`${error.message}.`, { error: true });
    }
  }, { signal });

  function startNewPreset() {
    if (saved.presets.length >= max || draft) return;
    const from = current();
    if (!from) return;
    const { lead = from.routes.planner, implementation } = from.routes;
    const routes = { ...lead && { lead }, ...implementation && { implementation } };
    draft = { id: newId(), name: freshName(saved.presets), routes };
    setStatus('');
    rename(draft.id);
  }

  function maybeStartPendingCreate() {
    if (!saved.presets.length || slot.closest('[hidden]')) return;
    if (consumePendingCreate?.()) startNewPreset();
  }

  part('add').addEventListener('click', startNewPreset, { signal });

  // Export and Import: a preset as text on the clipboard. Where the page
  // cannot use the clipboard, such as plain http from another computer, a
  // text box below the tabs holds the text to copy or takes a paste.
  const shareBox = part('share'), shareField = part('share-text');
  let sharedId = null;
  function openShare(preset = null, text = '') {
    sharedId = preset?.id;
    const importing = !preset;
    part('share-label').textContent = importing ? 'Paste a preset someone shared with you'
      : `Copy this text to share ${preset.name}`;
    shareField.value = text;
    shareField.readOnly = !importing;
    part('share-add').hidden = !importing;
    shareBox.hidden = false;
    shareField.focus();
    if (!importing) shareField.select();
  }
  function closeShare({ refocus = null } = {}) {
    if (shareBox.hidden) return;
    shareBox.hidden = true;
    shareField.value = '';
    refocus?.focus();
  }

  // Adds the preset text holds after the others and shows it. False when the
  // text holds none, or the list is full.
  function addShared(text) {
    if (saved.presets.length >= max || draft) return false;
    let shared;
    try {
      shared = sharedPreset(text);
    } catch (error) {
      setStatus(`${error.message}.`, { error: true });
      return false;
    }
    const added = { id: newId(), ...shared, name: unusedName(shared.name, saved.presets) };
    const prev = saved.presets;
    trackUsage('orchestrate.preset', 'Orchestrate presets › Import', { presets: prev.length + 1, routes: Object.keys(added.routes).length });
    saved.presets = [...prev, added];
    show(added.id);
    save(saved.presets, { undo: true, rollback: prev, done: `Added ${added.name}.` });
    return true;
  }

  async function exportPreset(preset) {
    const text = shareText(preset);
    trackUsage('orchestrate.preset', 'Swarm profiles › Export', { routes: Object.keys(preset.routes || {}).length });
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setStatus('');
      openShare(preset, text);
      return;
    }
    closeShare();
    setStatus(`Copied ${preset.name}.`);
  }

  part('share-add').addEventListener('click', () => {
    if (addShared(shareField.value)) closeShare();
  }, { signal });
  const shareOrigin = () => sharedId ? tab(sharedId) || tab(current().id) : part('more');
  part('share-close').addEventListener('click', () => closeShare({ refocus: shareOrigin() }), { signal });
  // A paste into the empty box adds the preset straight away.
  shareField.addEventListener('paste', () => {
    if (shareField.readOnly) return;
    setTimeout(() => {
      if (!shareBox.hidden && addShared(shareField.value)) closeShare();
    });
  }, { signal });
  shareBox.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeShare({ refocus: shareOrigin() });
    } else if (event.key === 'Enter' && !event.shiftKey && event.target === shareField && !shareField.readOnly) {
      event.preventDefault();
      if (addShared(shareField.value)) closeShare();
    }
  }, { signal });

  function deletePreset(preset) {
    if (saved.presets.length < 2) return;
    trackUsage('orchestrate.preset', 'Orchestrate presets › Delete');
    const rest = saved.presets.filter(entry => entry !== preset);
    const next = preset === current() ? rest[Math.min(saved.presets.indexOf(preset), rest.length - 1)] : current();
    save(rest, {
      undo: true,
      then: () => {
        show(next.id);
        list.querySelector('[aria-pressed="true"]')?.focus();
      },
    });
  }

  part('sleep-delete').addEventListener('click', () => deletePreset(current()), { signal });

  part('sync-btn').addEventListener('click', async () => {
    if (syncBusy || !saved.presets.length) return;
    const count = saved.presets.length;
    syncBusy = true;
    setStatus('');
    paintSync();
    try {
      cloudStatus = await syncSwarmProfiles();
      const message = count === 1
        ? 'Synced 1 profile to Orc Connect.'
        : `Synced all ${count} profiles to Orc Connect.`;
      setStatus(message);
      announce(message);
    } catch (error) {
      setStatus(`${error.message}.`, { error: true });
    } finally {
      syncBusy = false;
      paint();
    }
  }, { signal });

  document.addEventListener('orc:cloud-account', event => {
    cloudStatus = event.detail || null;
    paintSync();
  }, { signal });

  part('undo').addEventListener('click', () => {
    if (undoTo) save(undoTo);
  }, { signal });

  window.addEventListener(changed, () => {
    paint();
    maybeStartPendingCreate();
  }, { signal });
  window.addEventListener('orc-plugins-changed', paint, { signal });
  window.addEventListener('hashchange', maybeStartPendingCreate, { signal });
  paint();
  maybeStartPendingCreate();
  loadCloud().catch(() => {});
}
