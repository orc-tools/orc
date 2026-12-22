// A model list that reads like <orc-select> but searches and groups: the
// options outside any group (a default such as "Coordinator’s choice") stay at
// the top, then one band per provider, each with its logo, and each model with
// its own icon. Typing filters every group at once.
//
//   <orc-model-select aria-label="Model for Research">
//     <option value="">Coordinator’s choice</option>
//     <optgroup label="Claude" data-agent="claude">
//       <option value="0:1" data-model="claude-opus-5-5" selected>Opus 5.5</option>
//     </optgroup>
//   </orc-model-select>
//
// Like a native select, it has `value`, `options` and `selectedOptions`, and fires a
// bubbling `change` when a pick changes the value. The list opens fixed to the
// viewport from the trigger's measured box: no popover or anchor positioning,
// which the oldest WebKit Orc runs on lacks.
import { agentMarkHtml, bindModelIcons, modelGlyph, modelIconHtml } from './agent-marks.js';
import { esc } from './core.js';

const CHEVRON = '<svg class="chevron" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SEARCH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
const CHECK = '<svg class="check" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>';
const MENU_MAX_HEIGHT = 420;
const MENU_MIN_WIDTH = 260;
const GAP = 4;
const EDGE = 8;

let ids = 0;

// "Codex and Gemini", "Claude, Codex and Gemini".
const listWords = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

function markMatch(text, query) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return esc(text);
  return `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + query.length))}</mark>${esc(text.slice(at + query.length))}`;
}

class OrcModelSelect extends HTMLElement {
  constructor() {
    super();
    this.uid = `orc-model-select-${++ids}`;
    this.query = '';
    this.active = -1;
    this.attachShadow({ mode: 'open' }).innerHTML = `
      <style>
        :host { display: inline-block; max-inline-size: 100%; font-family: var(--orc-font-sans, Inter, ui-sans-serif, system-ui, sans-serif); }
        .trigger { font: inherit; font-size: var(--orc-font-size-sm, 13px); padding: 6px 10px; width: 100%; min-width: 0; min-height: 30px;
          background: var(--orc-panel, #16181b); color: var(--orc-text, #c7cfca);
          border: var(--orc-border-width, 1px) solid var(--orc-control-border, #757d79); border-radius: var(--orc-radius-md, 8px);
          cursor: var(--orc-cursor-pointer, pointer); display: flex; align-items: center; justify-content: space-between; gap: var(--orc-space-2, 8px); text-align: left; }
        .trigger:hover, .trigger[aria-expanded="true"] { border-color: var(--orc-green, #9dc76b); }
        .trigger:focus-visible { outline: var(--orc-focus-ring, 1px solid #9dc76b); outline-offset: 1px; }
        .value { position: relative; top: var(--orc-font-sans-nudge, 0px); flex: 1; min-width: 0; min-block-size: 1lh; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .chevron { flex-shrink: 0; color: var(--orc-muted-strong, #aeb5b0); transition: transform var(--orc-duration-normal, 160ms) var(--orc-ease-out, cubic-bezier(0, 0, 0.2, 1)); }
        .trigger[aria-expanded="true"] .chevron { transform: rotate(180deg); }

        .menu { display: none; position: fixed; z-index: var(--orc-z-dropdown, 30); box-sizing: border-box; flex-direction: column;
          max-width: calc(100vw - ${EDGE * 2}px); padding: 0 0 var(--orc-space-1, 4px);
          background: var(--orc-panel, #16181b); color: var(--orc-text, #c7cfca);
          border: var(--orc-border-width, 1px) solid var(--orc-border, #3b4540); border-radius: var(--orc-radius-md, 8px);
          box-shadow: var(--float-shadow); overflow: hidden; }
        .menu.open { display: flex; animation: orc-model-select-in var(--orc-duration-fast, 120ms) var(--orc-ease-out, cubic-bezier(0, 0, 0.2, 1)); }
        @keyframes orc-model-select-in { from { transform: translateY(-4px); } }

        .search { flex: none; display: flex; align-items: center; gap: 8px; margin: 8px 10px 4px; padding: 0 2px 7px;
          border-bottom: 1px solid var(--orc-border, #3b4540); color: var(--orc-muted-strong, #aeb5b0); }
        .search:focus-within { border-bottom-color: var(--orc-accent, #78a9c2); }
        .search svg { width: 15px; height: 15px; flex: none; }
        .search input { flex: 1; min-width: 0; padding: 3px 0; border: 0; background: transparent; color: var(--orc-heading, #e0e5e2);
          font: inherit; font-size: var(--orc-font-size-sm, 13px); outline: none; }
        .search input::placeholder { color: var(--placeholder, var(--orc-muted-strong, #aeb5b0)); opacity: 1; }
        .search input::-webkit-search-cancel-button { display: none; }

        .listbox { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 4px; }
        .group { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; gap: 8px; margin: 6px -4px 2px; padding: 7px 14px 6px;
          border-block: 1px solid var(--orc-border, #3b4540);
          background: color-mix(in srgb, var(--orc-heading, #e0e5e2) 4%, var(--orc-panel, #16181b));
          color: var(--orc-heading, #e0e5e2); font-size: var(--orc-font-size-xs, 12px); font-weight: var(--orc-font-weight-semibold, 600); }
        .agent:first-child .group { margin-top: 0; border-top-color: transparent; }
        .group .count { margin-left: auto; color: var(--orc-muted-strong, #aeb5b0); font-weight: 400; font-variant-numeric: tabular-nums; }
        .mark { display: inline-flex; flex: none; width: 14px; height: 14px; color: var(--orc-heading, #e0e5e2); }
        .mark svg { width: 100%; height: 100%; }

        .option { display: flex; align-items: center; gap: 9px; padding: 5px 9px; border-radius: var(--orc-radius-sm, 4px);
          cursor: var(--orc-cursor-pointer, pointer); font-size: var(--orc-font-size-sm, 13px); color: var(--orc-text, #c7cfca); white-space: nowrap; }
        .option .label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
        .option .icon { display: inline-flex; flex: none; width: 16px; height: 16px; align-items: center; justify-content: center; }
        .option .icon .mark { width: 13px; height: 13px; }
        .model-icon { position: relative; display: inline-flex; width: 16px; height: 16px; }
        .model-icon img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; opacity: 0; }
        .model-icon.loaded img { opacity: 1; }
        .model-icon.loaded .mark { visibility: hidden; }
        .option mark { background: none; color: var(--orc-heading, #e0e5e2); font-weight: var(--orc-font-weight-semibold, 600);
          text-decoration: underline; text-decoration-color: var(--orc-accent, #78a9c2); text-underline-offset: 3px; }
        .option.is-active { background: var(--orc-chip, #29312c); color: var(--orc-heading, #e0e5e2); }
        .option[aria-selected="true"] { color: var(--orc-accent-text, var(--orc-accent, #78a9c2)); font-weight: var(--orc-font-weight-semibold, 600); }
        .option .check { display: none; width: 13px; height: 13px; flex: none; }
        .option[aria-selected="true"] .check { display: block; }
        .option[aria-disabled="true"] { opacity: var(--orc-opacity-disabled, 0.55); cursor: default; }
        .rule { height: 1px; margin: 4px 6px; background: var(--orc-border, #3b4540); }
        .empty:empty { display: none; }
        .empty { flex: none; margin: 0; padding: 6px 13px 4px; color: var(--orc-muted-strong, #aeb5b0); font-size: var(--orc-font-size-xs, 12px); }
        @media (pointer: coarse) {
          .search input { font-size: 16px; }
          .option { min-height: 40px; }
        }
        @media (forced-colors: active) {
          .trigger:focus-visible, .option.is-active { outline: 1px solid Highlight; }
        }
        @media (prefers-reduced-motion: reduce) {
          .menu.open { animation: none; }
          .chevron { transition: none; }
        }
      </style>
      <button type="button" class="trigger" part="trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="menu">
        <span class="value" part="value"></span>${CHEVRON}
      </button>
      <div class="menu" part="menu" id="menu">
        <label class="search" part="search">${SEARCH}<input type="search" part="input" placeholder="Search models…" aria-label="Search models"
          autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="listbox"></label>
        <div class="listbox" part="listbox" id="listbox" role="listbox"></div>
        <p class="empty" part="empty" role="status" aria-live="polite"></p>
      </div>`;
    this.trigger = this.shadowRoot.querySelector('.trigger');
    this.menu = this.shadowRoot.querySelector('.menu');
    this.input = this.shadowRoot.querySelector('input');
    this.listbox = this.shadowRoot.querySelector('.listbox');
    this.status = this.shadowRoot.querySelector('.empty');
    this.syncIcons = bindModelIcons(this.listbox);

    this.trigger.addEventListener('click', () => (this.listShown ? this.close(true) : this.open()));
    this.trigger.addEventListener('keydown', event => this.onTriggerKey(event));
    this.input.addEventListener('input', () => { this.query = this.input.value.trim().toLowerCase(); this.renderList(); });
    this.input.addEventListener('keydown', event => this.onSearchKey(event));
    // A press anywhere in the list but the search box keeps focus in the search
    // box, or a click on a heading would leave the keys with nowhere to go.
    this.menu.addEventListener('pointerdown', event => { if (event.composedPath()[0] !== this.input) event.preventDefault(); });
    // Focus leaving the list closes it; switching windows does not.
    this.shadowRoot.addEventListener('focusout', event => {
      const next = event.relatedTarget;
      if (!this.listShown || next === this || (next && this.shadowRoot.contains(next)) || !document.hasFocus()) return;
      this.close(false);
    });
    this.listbox.addEventListener('click', event => {
      const row = event.target.closest('.option');
      if (row && row.getAttribute('aria-disabled') !== 'true') this.pick(Number(row.dataset.index));
    });
    this.listbox.addEventListener('pointermove', event => {
      const row = event.target.closest('.option');
      if (row && row.getAttribute('aria-disabled') !== 'true') this.setActive(Number(row.dataset.index), false);
    });
    // The board redraws its options while a list may be open: keep the row in
    // hand and the scroll where they were.
    this.observer = new MutationObserver(() => {
      this.renderValue();
      if (this.listShown) this.renderList({ keep: true });
    });
  }

  connectedCallback() {
    this.observer.observe(this, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['selected', 'disabled', 'label', 'value'] });
    this.renderValue();
  }

  disconnectedCallback() {
    this.observer.disconnect();
    this.close(false);
  }

  // ---- the select-like surface -------------------------------------------

  get options() { return [...this.querySelectorAll(':scope > option, :scope > optgroup > option')]; }
  get selectedOptions() {
    const options = this.options;
    const picked = options.filter(option => option.selected);
    // Like a single native select: with none marked, the first enabled option is the value.
    if (picked.length) return [picked.at(-1)];
    const first = options.find(option => !option.disabled);
    return first ? [first] : [];
  }
  get value() { return this.selectedOptions[0]?.value ?? ''; }
  set value(value) {
    for (const option of this.options) option.selected = option.value === String(value);
    this.renderValue();
  }
  get listShown() { return this.menu.classList.contains('open'); }
  focus(options) { this.trigger.focus(options); }

  // ---- drawing -------------------------------------------------------------

  renderValue() {
    const option = this.selectedOptions[0];
    this.shadowRoot.querySelector('.value').textContent = option?.textContent.trim() || '';
    const name = this.getAttribute('aria-label');
    // The heading says which agent runs a model; a screen reader hears it here.
    const agent = option?.parentElement instanceof HTMLOptGroupElement ? `, ${option.parentElement.label}` : '';
    if (name) this.trigger.setAttribute('aria-label', `${name}: ${option ? `${option.textContent.trim()}${agent}` : 'none'}`);
    if (name) this.listbox.setAttribute('aria-label', name);
  }

  // The rows the list can show, in order: [{ option, group }], group null for
  // the ungrouped options at the top.
  entries() {
    const rows = [];
    for (const child of this.children) {
      if (child instanceof HTMLOptionElement) rows.push({ option: child, group: null });
      else if (child instanceof HTMLOptGroupElement) {
        for (const option of child.querySelectorAll(':scope > option')) rows.push({ option, group: child });
      }
    }
    return rows;
  }

  // Not `matches`: that would hide Element.matches, which the page calls on every control.
  fitsQuery(option, group) {
    if (!this.query) return true;
    const label = option.textContent.toLowerCase();
    return label.includes(this.query) || Boolean(group && group.label.toLowerCase().includes(this.query));
  }

  renderList({ keep = false } = {}) {
    const rows = this.entries();
    const chosen = this.selectedOptions[0];
    const held = keep ? this.shown?.[this.active]?.value : undefined;
    const scrolled = this.listbox.scrollTop;
    const all = this.options;
    this.shown = [];
    const parts = [];
    const missed = [];
    const optionHtml = ({ option, group }) => {
      const index = this.shown.push(option) - 1;
      const agent = group?.dataset.agent || '';
      const icon = agent ? modelIconHtml(modelGlyph(option.dataset.model), agent) : '';
      const label = this.query ? markMatch(option.textContent.trim(), this.query) : esc(option.textContent.trim());
      // Each option keeps its own id while the search narrows the list, so
      // aria-activedescendant changes when the highlighted option does.
      return `<div class="option" part="option" role="option" id="${this.uid}-${all.indexOf(option)}" data-index="${index}"
        aria-selected="${option === chosen}"${option.disabled ? ' aria-disabled="true"' : ''}>${agent ? `<span class="icon">${icon}</span>` : ''}<span class="label">${label}</span>${CHECK}</div>`;
    };
    // The ungrouped options are the defaults: they stay above the search results.
    const top = rows.filter(row => !row.group && (!this.query || this.fitsQuery(row.option, null)));
    parts.push(...top.map(optionHtml));
    const groups = [...new Set(rows.filter(row => row.group).map(row => row.group))];
    let grouped = 0;
    groups.forEach((group, number) => {
      const found = rows.filter(row => row.group === group && this.fitsQuery(row.option, group));
      if (!found.length) { missed.push(group.label); return; }
      if (!grouped++ && top.length) parts.push('<div class="rule" role="none"></div>');
      // A group names its agent for a screen reader; its band stays in view while it scrolls.
      const heading = `${this.uid}-g${number}`;
      parts.push(`<div class="agent" role="group" aria-labelledby="${heading}"><div class="group" part="group" id="${heading}">${agentMarkHtml(group.dataset.agent || '')}<span class="group-name">${esc(group.label)}</span><span class="count" aria-hidden="true">${found.length}</span></div>${found.map(optionHtml).join('')}</div>`);
    });
    this.status.textContent = !this.query ? ''
      : !grouped ? `No models match “${this.input.value.trim()}”.`
        : missed.length ? `${listWords(missed)} ${missed.length === 1 ? 'has' : 'have'} no match.` : '';
    this.listbox.innerHTML = parts.join('');
    this.syncIcons(this.listbox);
    const firstEnabled = this.shown.findIndex(option => !option.disabled);
    const kept = held === undefined ? -1 : this.shown.findIndex(option => option.value === held && !option.disabled);
    if (kept >= 0) {
      this.listbox.scrollTop = scrolled;
      return this.setActive(kept, false);
    }
    const current = this.shown.indexOf(chosen);
    // With a query the first match leads; without one the current choice does.
    const start = this.query || current < 0 || chosen.disabled ? firstEnabled : current;
    this.setActive(start, !this.query);
  }

  setActive(index, reveal = true) {
    this.active = index;
    for (const row of this.listbox.querySelectorAll('.option')) row.classList.toggle('is-active', Number(row.dataset.index) === index);
    if (index >= 0) {
      const row = this.listbox.querySelector(`[data-index="${index}"]`);
      if (row) this.input.setAttribute('aria-activedescendant', row.id);
      if (reveal && row) this.reveal(row);
    } else this.input.removeAttribute('aria-activedescendant');
  }

  // Scrolls a row into view below its sticky group band.
  reveal(row) {
    const band = this.listbox.querySelector('.group')?.offsetHeight || 0;
    const top = row.offsetTop - this.listbox.offsetTop;
    if (top - band < this.listbox.scrollTop) this.listbox.scrollTop = Math.max(0, top - band - 4);
    else if (top + row.offsetHeight > this.listbox.scrollTop + this.listbox.clientHeight) {
      this.listbox.scrollTop = top + row.offsetHeight - this.listbox.clientHeight + 4;
    }
  }

  // ---- opening, placing, closing -------------------------------------------

  open(seed = '') {
    if (this.listShown) return;
    this.query = seed.toLowerCase();
    this.input.value = seed;
    this.menu.classList.add('open');
    this.trigger.setAttribute('aria-expanded', 'true');
    this.renderList();
    this.place();
    this.input.focus({ preventScroll: true });
    this.outside = new AbortController();
    const { signal } = this.outside;
    document.addEventListener('pointerdown', event => { if (!event.composedPath().includes(this)) this.close(false); }, { capture: true, signal });
    // The page scrolling under an open list would leave it floating over other
    // content, so it closes, as <orc-select> does.
    window.addEventListener('scroll', event => { if (!event.composedPath().includes(this.listbox)) this.close(false); }, { capture: true, passive: true, signal });
    window.addEventListener('resize', () => this.place(), { signal });
  }

  place() {
    const box = this.trigger.getBoundingClientRect();
    const width = Math.min(Math.max(box.width, MENU_MIN_WIDTH), innerWidth - EDGE * 2);
    const below = innerHeight - box.bottom - GAP - EDGE;
    const above = box.top - GAP - EDGE;
    const up = below < 240 && above > below;
    const height = Math.min(MENU_MAX_HEIGHT, Math.max(120, up ? above : below));
    this.menu.style.width = `${width}px`;
    this.menu.style.maxHeight = `${height}px`;
    this.menu.style.left = `${Math.min(Math.max(EDGE, box.left), innerWidth - width - EDGE)}px`;
    this.menu.style.top = up ? '' : `${box.bottom + GAP}px`;
    this.menu.style.bottom = up ? `${innerHeight - box.top + GAP}px` : '';
  }

  close(refocus) {
    if (!this.listShown) return;
    this.outside?.abort();
    this.menu.classList.remove('open');
    this.trigger.setAttribute('aria-expanded', 'false');
    this.listbox.innerHTML = '';
    this.status.textContent = '';
    this.shown = [];
    this.query = '';
    this.input.value = '';
    if (refocus) this.trigger.focus({ preventScroll: true });
  }

  pick(index) {
    const option = this.shown?.[index];
    if (!option || option.disabled) return;
    const changed = option !== this.selectedOptions[0];
    for (const other of this.options) other.selected = other === option;
    this.renderValue();
    this.close(true);
    if (changed) {
      this.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      this.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // ---- keys ----------------------------------------------------------------

  step(by) {
    const count = this.shown?.length || 0;
    if (!count) return;
    let index = this.active;
    for (let tries = 0; tries < count; tries++) {
      index = index < 0 ? (by > 0 ? 0 : count - 1) : (index + by + count) % count;
      if (!this.shown[index].disabled) return this.setActive(index);
    }
  }

  onTriggerKey(event) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      this.open();
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.trim()) {
      // Typing on the closed list starts a search with that letter.
      event.preventDefault();
      this.open(event.key);
    }
  }

  onSearchKey(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.step(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Home' || event.key === 'End') {
      if (this.input.value) return;
      event.preventDefault();
      this.active = -1;
      this.step(event.key === 'Home' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.pick(this.active);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      // Escape clears a search first, then closes.
      if (this.input.value) {
        this.input.value = '';
        this.query = '';
        this.renderList();
      } else this.close(true);
    } else if (event.key === 'Tab') this.close(false);
  }
}

if (!customElements.get('orc-model-select')) customElements.define('orc-model-select', OrcModelSelect);
