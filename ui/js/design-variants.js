import { harnessFor } from './harnesses.js';
import {
  DESIGN_LETTERS, DESIGN_MAX_VARIANTS, DESIGN_MIN_VARIANTS, DESIGN_VARIATIONS,
  designPanelHtml, designVariationInfo, validDesignVariation,
} from './design-state.js';

export { designPanelHtml };

const OWN_NOTE_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
const REMOVE_ICON = '<svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const FAST_UNAVAILABLE = 'Fast mode is unavailable for this agent';

function variantRow(key) {
  const row = document.createElement('li');
  row.className = 'nc-design-row';
  row.dataset.key = key;
  row.innerHTML = `
    <div class="nc-design-setup" role="group">
      <span class="nc-design-letter" aria-hidden="true"></span>
      <orc-model-picker class="nc-design-model" floating></orc-model-picker>
      <div class="nc-design-effort">
        <orc-effort-slider></orc-effort-slider>
        <span class="nc-design-note" hidden></span>
      </div>
      <span class="nc-design-flags">
        <orc-fast-toggle data-flag="fast"></orc-fast-toggle>
      </span>
      <div class="nc-design-row-seg" role="radiogroup">
        ${DESIGN_VARIATIONS.map(entry => `<button type="button" role="radio" class="nc-design-row-stop" data-row-variation="${entry.id}" aria-checked="false">${entry.label}</button>`).join('')}
      </div>
      <button type="button" class="nc-design-own" aria-pressed="false" aria-expanded="false">${OWN_NOTE_ICON}<span>Own note</span></button>
      <button type="button" class="nc-design-remove" title="Remove">${REMOVE_ICON}</button>
    </div>
    <textarea class="nc-design-prompt" rows="2" spellcheck="true" placeholder="Optional direction note for this variant (e.g. keep it compact or try a drawer)." hidden></textarea>`;
  return row;
}

function paintVariantRow(row, variant, index, total, state) {
  const roundDefault = validDesignVariation(state.designVariation);
  const effective = validDesignVariation(variant.variation || roundDefault);
  const overridden = Boolean(variant.variation && variant.variation !== roundDefault);
  const painted = JSON.stringify([index, total, variant, roundDefault, state.hidden, state.unavailable, state.catalogue]);
  if (row.dataset.painted === painted) return;
  row.dataset.painted = painted;
  const letter = DESIGN_LETTERS[index] || String(index + 1);
  row.classList.toggle('is-unavailable', Boolean(state.unavailable[variant.agent]));
  row.querySelector('.nc-design-setup').setAttribute('aria-label', `Variant ${letter}: ${variant.label}`);
  row.querySelector('.nc-design-letter').textContent = letter;
  row.querySelector('orc-model-picker').selection = {
    agent: variant.agent, model: variant.model, effort: variant.effort, fast: variant.fast,
    catalogue: state.catalogue, hidden: state.hidden, unavailable: state.unavailable,
  };
  const slider = row.querySelector('orc-effort-slider');
  const showEffort = variant.takesEffort || Boolean(variant.fixedEffort);
  slider.hidden = !showEffort;
  if (showEffort) slider.selection = variant;
  const note = row.querySelector('.nc-design-note');
  note.textContent = variant.takesEffort ? '' : harnessFor(variant.agent)?.effortNotice || '';
  note.hidden = !note.textContent;
  const fast = row.querySelector('[data-flag="fast"]');
  fast.selection = variant;
  fast.unavailable = variant.takesFast ? '' : FAST_UNAVAILABLE;
  const seg = row.querySelector('.nc-design-row-seg');
  seg.setAttribute('aria-label', `Variant ${letter} variation`);
  for (const button of seg.querySelectorAll('[data-row-variation]')) {
    const active = button.dataset.rowVariation === effective;
    button.setAttribute('aria-checked', String(active));
    button.classList.toggle('is-inherited', active && !overridden);
    button.classList.toggle('is-override', active && overridden);
  }
  const own = typeof variant.note === 'string';
  const toggle = row.querySelector('.nc-design-own');
  const textarea = row.querySelector('.nc-design-prompt');
  textarea.id = `nc-design-note-${row.dataset.key}`;
  toggle.setAttribute('aria-controls', textarea.id);
  toggle.setAttribute('aria-pressed', String(own));
  toggle.setAttribute('aria-expanded', String(own));
  toggle.title = own ? 'Clear this variant’s note' : 'Add an optional direction note for this variant';
  textarea.hidden = !own;
  textarea.setAttribute('aria-label', `Direction note for variant ${letter}`);
  if (own && textarea.value !== variant.note) textarea.value = variant.note;
  const remove = row.querySelector('.nc-design-remove');
  const minLocked = total <= DESIGN_MIN_VARIANTS;
  remove.disabled = minLocked;
  remove.title = minLocked ? `Design needs at least ${DESIGN_MIN_VARIANTS} variants` : 'Remove';
  remove.setAttribute('aria-label', `Remove variant ${letter}: ${variant.label}`);
}

export function mountDesignVariants(panel, { max = DESIGN_MAX_VARIANTS, setVariation, add, change, remove }) {
  const list = panel.querySelector('.nc-design-rows');
  const addButton = panel.querySelector('.nc-design-add');
  const defaultGroup = panel.querySelector('.nc-design-segmented');
  const defaultNote = panel.querySelector('.nc-design-variance-note');
  const infoBtn = panel.querySelector('.nc-design-info');
  const infoPopover = panel.querySelector('.nc-design-popover');
  let currentDefault = validDesignVariation();

  const setInfoOpen = open => {
    if (!infoBtn || !infoPopover) return;
    infoPopover.hidden = !open;
    infoBtn.setAttribute('aria-expanded', String(open));
  };

  infoBtn?.addEventListener('click', event => {
    event.stopPropagation();
    setInfoOpen(infoPopover.hidden);
  });
  document.addEventListener('click', event => {
    if (!infoPopover || infoPopover.hidden) return;
    if (!event.target.closest?.('.nc-design-info-wrap')) setInfoOpen(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && infoPopover && !infoPopover.hidden) {
      setInfoOpen(false);
      infoBtn?.focus();
    }
  });

  defaultGroup?.addEventListener('click', event => {
    const button = event.target.closest?.('[data-design-variation]');
    if (!button) return;
    setVariation(button.dataset.designVariation);
  });

  const rowIndex = target => [...list.children].indexOf(target.closest('.nc-design-row'));
  const edit = event => {
    const index = rowIndex(event.target);
    if (index < 0) return;
    const { target } = event;
    if (target.matches('orc-model-picker')) {
      if (event.type === 'change') change(index, target.choice);
    } else if (target.matches('orc-effort-slider')) {
      change(index, { effort: target.value });
    } else if (target.dataset.flag) {
      if (event.type === 'change') change(index, { [target.dataset.flag]: target.dataset.flag === 'fast' ? target.speed : target.checked });
    } else if (target.matches('.nc-design-prompt')) {
      change(index, { note: target.value });
    }
  };
  list.addEventListener('input', edit);
  list.addEventListener('change', edit);
  list.addEventListener('click', event => {
    const index = rowIndex(event.target);
    if (index < 0) return;
    const stop = event.target.closest('[data-row-variation]');
    if (stop) {
      const picked = stop.dataset.rowVariation;
      change(index, { variation: picked === currentDefault ? null : picked });
      return;
    }
    if (event.target.closest('.nc-design-remove')) {
      if (event.target.closest('.nc-design-remove').disabled) return;
      remove(index);
      (list.children[Math.min(index, list.children.length - 1)]?.querySelector('.nc-design-remove') || addButton).focus();
    } else if (event.target.closest('.nc-design-own')) {
      const textarea = list.children[index].querySelector('.nc-design-prompt');
      const own = !textarea.hidden;
      change(index, { note: own ? null : '' });
      if (!own) textarea.focus();
    }
  });
  addButton.addEventListener('click', () => {
    add();
    if (addButton.disabled) list.lastElementChild?.querySelector('.nc-design-remove')?.focus();
  });

  return {
    render(state) {
      const show = Boolean(state.design && !state.evals);
      panel.hidden = !show;
      if (!show) setInfoOpen(false);
      currentDefault = validDesignVariation(state.designVariation);
      const info = designVariationInfo(currentDefault);
      if (defaultNote) defaultNote.textContent = info.hint;
      for (const button of defaultGroup?.querySelectorAll('[data-design-variation]') || []) {
        const active = button.dataset.designVariation === currentDefault;
        button.setAttribute('aria-checked', String(active));
        button.classList.toggle('is-active', active);
      }
      const variants = show ? state.designVariants : [];
      const rows = new Map([...list.children].map(row => [row.dataset.key, row]));
      variants.forEach((variant, index) => {
        const key = String(variant.key);
        const row = rows.get(key) || variantRow(key);
        rows.delete(key);
        if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
        paintVariantRow(row, variant, index, variants.length, state);
      });
      for (const row of rows.values()) row.remove();
      addButton.disabled = variants.length >= max;
      addButton.title = addButton.disabled ? `Design compares at most ${max} variants` : '';
      panel.querySelector('.nc-design-count').textContent = `${variants.length} of ${max}`;
    },
    closeInfo: () => setInfoOpen(false),
  };
}
