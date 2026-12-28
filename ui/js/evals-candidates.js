import { esc } from './dom-text.js';
import { harnessFor } from './harnesses.js';
import { evalsPanelHtml } from './evals-state.js';
export { evalsPanelHtml };

// The Evals builder under the composer: one row per candidate, each with the
// launch controls the composer has for a single run, and its own prompt when
// it needs one. launch-selection.js owns the candidates; this draws them and
// reports each edit back.

const OWN_PROMPT_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const REMOVE_ICON = '<svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const FAST_UNAVAILABLE = 'Fast mode is unavailable for this agent';

function candidateRow(key) {
  const row = document.createElement('li');
  row.className = 'nc-evals-row';
  row.dataset.key = key;
  row.innerHTML = `
    <div class="nc-evals-setup" role="group">
      <span class="nc-evals-number" aria-hidden="true"></span>
      <orc-model-picker class="nc-evals-model" floating presets></orc-model-picker>
      <div class="nc-evals-effort">
        <orc-effort-slider></orc-effort-slider>
        <span class="nc-evals-note" hidden></span>
      </div>
      <span class="nc-evals-flags">
        <orc-fast-toggle data-flag="fast"></orc-fast-toggle>
      </span>
      <button type="button" class="nc-evals-own" aria-pressed="false" aria-expanded="false">${OWN_PROMPT_ICON}<span>Own prompt</span></button>
      <button type="button" class="nc-evals-remove" title="Remove">${REMOVE_ICON}</button>
    </div>
    <textarea class="nc-evals-prompt" rows="3" spellcheck="true" placeholder="What this candidate is asked instead. Left empty, it gets the prompt above." hidden></textarea>`;
  return row;
}

function paintCandidateRow(row, candidate, index, state) {
  const painted = JSON.stringify([index, candidate, state.catalogue]);
  if (row.dataset.painted === painted) return;
  row.dataset.painted = painted;
  const number = index + 1;
  row.querySelector('.nc-evals-setup').setAttribute('aria-label', `Candidate ${number}: ${candidate.label}`);
  row.querySelector('.nc-evals-number').textContent = number;
  row.querySelector('orc-model-picker').selection = {
    agent: candidate.agent, model: candidate.model, effort: candidate.effort, fast: candidate.fast,
    orchestration: candidate.orchestration, preset: candidate.preset,
    catalogue: state.catalogue,
  };
  const slider = row.querySelector('orc-effort-slider');
  const showEffort = candidate.takesEffort || Boolean(candidate.fixedEffort);
  slider.hidden = !showEffort;
  if (showEffort) slider.selection = candidate;
  const note = row.querySelector('.nc-evals-note');
  note.textContent = candidate.takesEffort ? '' : harnessFor(candidate.agent)?.effortNotice || '';
  note.hidden = !note.textContent;
  const flag = name => row.querySelector(`[data-flag="${name}"]`);
  flag('fast').selection = candidate;
  flag('fast').unavailable = candidate.takesFast ? '' : FAST_UNAVAILABLE;
  const own = typeof candidate.prompt === 'string';
  const toggle = row.querySelector('.nc-evals-own');
  const textarea = row.querySelector('.nc-evals-prompt');
  textarea.id = `nc-evals-prompt-${row.dataset.key}`;
  toggle.setAttribute('aria-controls', textarea.id);
  toggle.setAttribute('aria-pressed', String(own));
  toggle.setAttribute('aria-expanded', String(own));
  toggle.title = own ? 'Use the prompt above again' : 'Give this candidate its own prompt';
  textarea.hidden = !own;
  textarea.setAttribute('aria-label', `Prompt for candidate ${number}`);
  if (own && textarea.value !== candidate.prompt) textarea.value = candidate.prompt;
  row.querySelector('.nc-evals-remove').setAttribute('aria-label', `Remove candidate ${number}: ${candidate.label}`);
}

// One Lineups menu row: its name, the count on the right, and the models under it.
function lineupItem(attrs, name, { summary = '', count = '' } = {}) {
  return `<button type="button" role="menuitem" class="nc-lineup-item" ${attrs}><span class="nc-lineup-name">${esc(name)}</span>`
    + `${count ? `<span class="nc-lineup-count">${esc(count)}</span>` : ''}`
    + `${summary ? `<span class="nc-lineup-summary">${esc(summary)}</span>` : ''}</button>`;
}

function lineupMenuHtml({ last, saved, canSave }) {
  const useLast = last
    ? lineupItem('data-lineup="last"', 'Use last lineup', last)
    : lineupItem('data-lineup="last" disabled', 'Use last lineup', { summary: 'Launch an eval and its rows wait here' });
  const savedRows = saved.length
    ? saved.map(entry => lineupItem(`data-lineup="${esc(entry.id)}"`, entry.name, entry)).join('')
    : '<p class="nc-lineup-empty">None saved yet</p>';
  return `${useLast}<div class="nc-lineup-sep" role="separator"></div>`
    + `<div role="group" aria-labelledby="nc-lineup-saved-label"><div class="nc-lineup-label" id="nc-lineup-saved-label">Saved lineups</div>${savedRows}</div>`
    + '<div class="nc-lineup-sep" role="separator"></div>'
    + lineupItem(`data-lineup-action="save"${canSave ? '' : ' disabled title="A lineup needs at least two candidates"'}`, 'Save this lineup…')
    + lineupItem(`data-lineup-action="manage"${saved.length ? '' : ' disabled title="No saved lineups yet"'}`, 'Manage lineups…');
}

// <orc-button> keeps its real button in its shadow root, and the host takes no focus.
const focusLineupControl = el => (el?.shadowRoot?.querySelector('button') || el)?.focus();

function lineupDialog(className, heading, body) {
  const dialog = document.createElement('orc-dialog');
  dialog.className = `nc-lineup-dialog ${className}`;
  dialog.setAttribute('heading', heading);
  dialog.innerHTML = body;
  document.body.append(dialog);
  return dialog;
}

// The Lineups menu in the box's header: bring back the last eval's rows or a
// saved lineup, save these rows under a name, and rename or delete saved ones.
// launch-selection.js keeps the lineups; this draws the menu and its dialogs.
function mountLineups(panel, { lineups, loadLineup, saveLineup, renameLineup, deleteLineup }) {
  const menu = panel.querySelector('.nc-evals-lineups');
  const items = panel.querySelector('.nc-evals-lineup-items');
  const note = panel.querySelector('.nc-evals-lineup-note');
  const showNote = text => {
    note.textContent = text || '';
    note.hidden = !note.textContent;
  };
  // Save and Manage open a dialog once the menu has closed and handed focus
  // back to its trigger, so the dialog keeps the focus it takes.
  let pending = null;
  let nameDialog = null, manageDialog = null;
  // Focus goes back to `returnTo` (or what it finds) when it is still there,
  // else to the Lineups button.
  const refocus = returnTo => requestAnimationFrame(() => {
    const target = typeof returnTo === 'function' ? returnTo() : returnTo;
    if (target?.isConnected) focusLineupControl(target);
    else menu.focus();
  });

  // Asks for a name. `warn(name)` gives a `block` that refuses it or a `hint`
  // about it; `done(name)` returns false when the name could not be used.
  function askName({ heading, action, value = '', warn, done, returnTo }) {
    if (!nameDialog) {
      nameDialog = lineupDialog('nc-lineup-name-dialog', '', `
        <orc-input class="nc-lineup-name-input" aria-label="Lineup name" placeholder="e.g. Three-model shootout"></orc-input>
        <p class="nc-lineup-warn" role="status" hidden></p>
        <div class="nc-lineup-actions" slot="footer">
          <orc-button variant="ghost" size="compact" data-name-act="cancel">Cancel</orc-button>
          <orc-button variant="primary" size="compact" data-name-act="ok"></orc-button>
        </div>`);
    }
    const input = nameDialog.querySelector('orc-input');
    const warning = nameDialog.querySelector('.nc-lineup-warn');
    const ok = nameDialog.querySelector('[data-name-act="ok"]');
    nameDialog.setAttribute('heading', heading);
    ok.textContent = action;
    input.value = value;
    const check = () => {
      const { block = '', hint = '' } = warn(input.value.trim()) || {};
      warning.textContent = block || hint;
      warning.hidden = !warning.textContent;
      ok.toggleAttribute('disabled', Boolean(block) || !input.value.trim());
    };
    const submit = () => {
      check();
      if (ok.hasAttribute('disabled')) return;
      if (done(input.value.trim()) !== false) nameDialog.close();
    };
    const controller = new AbortController();
    const { signal } = controller;
    input.addEventListener('input', check, { signal });
    input.addEventListener('keydown', event => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      submit();
    }, { signal });
    nameDialog.addEventListener('click', event => {
      const act = event.target.closest('[data-name-act]')?.dataset.nameAct;
      if (act === 'ok') submit();
      else if (act === 'cancel') nameDialog.close();
    }, { signal });
    nameDialog.addEventListener('close', () => {
      controller.abort();
      refocus(returnTo);
    }, { signal, once: true });
    check();
    nameDialog.show();
    requestAnimationFrame(() => input.focus());
  }

  const sameName = (a, b) => a.toLowerCase() === b.toLowerCase();
  function openSave() {
    askName({
      heading: 'Save this lineup', action: 'Save',
      warn: name => {
        const taken = name && lineups().saved.find(entry => sameName(entry.name, name));
        return taken ? { hint: `Saving replaces the lineup called ${taken.name}.` } : {};
      },
      done: name => Boolean(saveLineup(name)),
    });
  }

  function renderManage() {
    const { saved } = lineups();
    const list = manageDialog.querySelector('.nc-lineup-manage');
    list.innerHTML = saved.map(entry => `<li class="nc-lineup-manage-row" data-id="${esc(entry.id)}">
        <span class="nc-lineup-name">${esc(entry.name)}</span>
        <span class="nc-lineup-summary">${esc(entry.summary)} · ${esc(entry.count)}</span>
        <span class="nc-lineup-manage-acts">
          <orc-button variant="ghost" size="compact" data-manage="rename">Rename<span class="sr-only"> ${esc(entry.name)}</span></orc-button>
          <orc-button variant="ghost" size="compact" class="danger" data-manage="delete">Delete<span class="sr-only"> ${esc(entry.name)}</span></orc-button>
        </span></li>`).join('');
    manageDialog.querySelector('.nc-lineup-empty').hidden = saved.length > 0;
  }
  function openManage() {
    if (!manageDialog) {
      manageDialog = lineupDialog('nc-lineup-manage-dialog', 'Manage lineups', `
        <p slot="description">Lineups are kept in this browser.</p>
        <ul class="nc-lineup-manage"></ul>
        <p class="nc-lineup-empty" hidden>No saved lineups left.</p>
        <div class="nc-lineup-actions" slot="footer">
          <orc-button variant="ghost" size="compact" data-manage="done">Done</orc-button>
        </div>`);
      manageDialog.addEventListener('click', event => {
        const button = event.target.closest('[data-manage]');
        if (!button) return;
        const act = button.dataset.manage;
        if (act === 'done') return manageDialog.close();
        const id = button.closest('[data-id]')?.dataset.id;
        const entry = lineups().saved.find(lineup => lineup.id === id);
        if (!entry) return;
        if (act === 'rename') {
          askName({
            heading: 'Rename lineup', action: 'Rename', value: entry.name,
            warn: name => name && !sameName(name, entry.name) && lineups().saved.some(other => other.id !== id && sameName(other.name, name))
              ? { block: 'Another lineup is called that.' } : {},
            done: name => {
              const renamed = renameLineup(id, name);
              if (renamed) renderManage();
              return Boolean(renamed);
            },
            returnTo: () => manageDialog.querySelector(`[data-id="${CSS.escape(id)}"] [data-manage="rename"]`),
          });
        } else if (act === 'delete') {
          const rows = [...manageDialog.querySelectorAll('[data-id]')];
          const at = rows.findIndex(row => row.dataset.id === id);
          deleteLineup(id);
          renderManage();
          const next = manageDialog.querySelectorAll('[data-id]');
          focusLineupControl(next[Math.min(at, next.length - 1)]?.querySelector('[data-manage="delete"]')
            || manageDialog.querySelector('[data-manage="done"]'));
        }
      });
      manageDialog.addEventListener('close', () => refocus(null));
    }
    renderManage();
    manageDialog.show();
  }
  menu.addEventListener('open', () => {
    items.innerHTML = lineupMenuHtml(lineups());
    // <orc-menu> counts its items on slotchange, which filling this div does not fire.
    menu.syncItems?.();
    menu.floatingLayer?.update();
  });
  items.addEventListener('click', event => {
    const item = event.target.closest('.nc-lineup-item');
    if (!item || item.disabled) return;
    if (item.dataset.lineup) showNote(loadLineup(item.dataset.lineup));
    else pending = item.dataset.lineupAction;
  });
  menu.addEventListener('close', () => {
    const next = pending;
    pending = null;
    if (next === 'save') openSave();
    else if (next === 'manage') openManage();
  });
  return {
    clearNote: () => showNote(''),
    close: () => {
      if (menu.open) menu.close('programmatic', false);
    },
  };
}

// The benchmark uses the same rows but measures independent trials only.
function mountSynthesis(panel, combine) {
  const section = panel.querySelector('.nc-evals-synthesis');
  if (!combine) {
    section.remove();
    return () => {};
  }
  const toggle = section.querySelector('orc-switch');
  const controls = section.querySelector('.nc-evals-builder');
  const picker = section.querySelector('orc-model-picker');
  const slider = section.querySelector('orc-effort-slider');
  const reset = section.querySelector('orc-button');
  toggle.addEventListener('change', () => combine(toggle.checked ? 'best' : null));
  picker.addEventListener('change', () => combine(picker.choice));
  let current;
  const changeEffort = () => combine({ ...current, effort: slider.value });
  slider.addEventListener('input', changeEffort);
  slider.addEventListener('change', changeEffort);
  reset.addEventListener('click', () => {
    combine('best');
    picker.shadowRoot?.querySelector('summary')?.focus();
  });
  return ({ synthesis, catalogue }) => {
    current = synthesis;
    section.hidden = false;
    toggle.checked = Boolean(synthesis);
    controls.hidden = !synthesis;
    if (!synthesis) return;
    const automatic = synthesis === 'best';
    controls.toggleAttribute('data-override', !automatic);
    picker.selection = automatic ? { automaticLabel: "Best original's model", catalogue } : { ...synthesis, catalogue };
    reset.hidden = automatic;
    slider.hidden = automatic || !(synthesis.takesEffort || synthesis.fixedEffort);
    if (!slider.hidden) slider.selection = synthesis;
  };
}

// `sharedPrompt` is the composer's text, which a row's own prompt starts from.
// The lineup callbacks are optional: without them the box has no Lineups menu.
export function mountEvalsCandidates(panel, { max, sharedPrompt, add, change, remove, combine, ...lineupActions }) {
  const renderSynthesis = mountSynthesis(panel, combine);
  const list = panel.querySelector('.nc-evals-rows');
  const addButton = panel.querySelector('.nc-evals-add');
  const lineupMenu = panel.querySelector('.nc-evals-lineups');
  const lineups = lineupActions.lineups ? mountLineups(panel, lineupActions) : null;
  if (!lineups) lineupMenu?.remove();
  // A note about the last lineup load lasts until the rows are edited.
  const edited = () => lineups?.clearNote();
  const rowIndex = target => [...list.children].indexOf(target.closest('.nc-evals-row'));
  const edit = event => {
    const index = rowIndex(event.target);
    if (index < 0) return;
    edited();
    const { target } = event;
    if (target.matches('orc-model-picker')) {
      if (event.type === 'change') change(index, target.choice);
    } else if (target.matches('orc-effort-slider')) change(index, { effort: target.value });
    else if (target.dataset.flag) {
      if (event.type === 'change') change(index, { [target.dataset.flag]: target.dataset.flag === 'fast' ? target.speed : target.checked });
    } else if (target.matches('.nc-evals-prompt')) change(index, { prompt: target.value });
  };
  // A range input reports each stop of a drag as input and the last as change.
  list.addEventListener('input', edit);
  list.addEventListener('change', edit);
  list.addEventListener('click', event => {
    const index = rowIndex(event.target);
    if (index < 0) return;
    if (event.target.closest('.nc-evals-remove')) {
      edited();
      remove(index);
      (list.children[Math.min(index, list.children.length - 1)]?.querySelector('.nc-evals-remove') || addButton).focus();
    } else if (event.target.closest('.nc-evals-own')) {
      const textarea = list.children[index].querySelector('.nc-evals-prompt');
      const own = !textarea.hidden;
      change(index, { prompt: own ? null : sharedPrompt() });
      if (!own) textarea.focus();
    }
  });
  addButton.addEventListener('click', () => {
    edited();
    add();
    if (addButton.disabled) list.lastElementChild?.querySelector('.nc-evals-remove')?.focus();
  });
  return {
    render(state) {
      panel.hidden = !state.evals;
      if (panel.hidden) {
        lineups?.close();
        lineups?.clearNote();
      }
      const candidates = state.evals ? state.evalsCandidates : [];
      const rows = new Map([...list.children].map(row => [row.dataset.key, row]));
      candidates.forEach((candidate, index) => {
        const key = String(candidate.key);
        const row = rows.get(key) || candidateRow(key);
        rows.delete(key);
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
        paintCandidateRow(row, candidate, index, state);
      });
      for (const row of rows.values()) row.remove();
      if (state.evals) renderSynthesis(state);
      addButton.disabled = candidates.length >= max;
      addButton.title = addButton.disabled ? `Evals compares at most ${max} candidates` : '';
      panel.querySelector('.nc-evals-count').textContent = `${candidates.length} of ${max}`;
    },
    clearNote: edited,
    focusAdd: () => addButton.focus(),
  };
}
