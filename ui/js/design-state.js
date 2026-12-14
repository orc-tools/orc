export const DESIGN_MIN_VARIANTS = 2;
export const DESIGN_MAX_VARIANTS = 6;
export const DESIGN_DEFAULT_VARIATION = 'balanced';
export const DESIGN_LETTERS = 'ABCDEF';

export const DESIGN_VARIATIONS = [
  {
    id: 'subtle',
    label: 'Subtle',
    hint: 'Small tweaks to spacing, type, and polish. Same layout and look.',
    detail: 'polish spacing and hierarchy; keep layout and tokens.',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'Different layouts, same colours and style. Override any row below.',
    detail: 'within identity: keep DESIGN.md colours and type, vary layouts.',
  },
  {
    id: 'bold',
    label: 'Bold',
    hint: 'Bigger visual swings, still feels like your app.',
    detail: 'push scale, colour commitment and structure harder.',
  },
  {
    id: 'wild',
    label: 'Wild',
    hint: 'Anything goes — ignore the current style and try fresh looks.',
    detail: 'departure / overdrive: break conventions for fresh looks.',
  },
];

const VARIATION_MAP = new Map(DESIGN_VARIATIONS.map(entry => [entry.id, entry]));

export function validDesignVariation(value) {
  return typeof value === 'string' && VARIATION_MAP.has(value) ? value : DESIGN_DEFAULT_VARIATION;
}

export function designVariationInfo(value) {
  return VARIATION_MAP.get(validDesignVariation(value));
}

export function designVariationLabel(value) {
  return typeof value === 'string' && VARIATION_MAP.has(value) ? VARIATION_MAP.get(value).label : '';
}

export function designSummaryLine(config) {
  const variants = Array.isArray(config?.variants) ? config.variants : [];
  if (!variants.length) return 'compare mockups, then plan';
  const fallback = validDesignVariation(config?.variation);
  const levels = [];
  for (const variant of variants) {
    const label = designVariationInfo(variant.variation || fallback).label;
    if (!levels.includes(label)) levels.push(label);
  }
  return `${variants.length} variant${variants.length === 1 ? '' : 's'} · ${levels.join(', ')} · compare mockups, then plan`;
}

export const designPanelHtml = `
  <section id="nc-design-panel" class="nc-design" aria-labelledby="nc-design-title" hidden>
    <header class="nc-design-head">
      <h3 id="nc-design-title">Design</h3>
      <p class="nc-design-hint">Same model draws all variants in one run. Pick different models to compare them side by side.</p>
      <span class="nc-design-count" role="status"></span>
    </header>
    <div class="nc-design-variance">
      <span class="nc-design-variance-label" id="nc-design-variance-label">How different?</span>
      <div class="nc-design-segmented" role="radiogroup" aria-labelledby="nc-design-variance-label">
        ${DESIGN_VARIATIONS.map(entry => `<button type="button" role="radio" class="nc-design-seg" data-design-variation="${entry.id}" aria-checked="false">${entry.label}</button>`).join('')}
      </div>
      <span class="nc-design-info-wrap">
        <button type="button" class="nc-design-info" aria-label="How Impeccable variation works" aria-expanded="false" aria-controls="nc-design-info-popover">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 7.3v3.5M8 4.9h.01"/></svg>
        </button>
        <div id="nc-design-info-popover" class="nc-design-popover" role="region" aria-label="Under the hood: Impeccable" hidden>
          <p class="nc-design-popover-title">Under the hood: Impeccable</p>
          <p class="nc-design-popover-intro">Each stop maps to Impeccable's criteria and checks mockups against its craft floor:</p>
          <ul class="nc-design-popover-list">
            ${DESIGN_VARIATIONS.map(entry => `<li><strong>${entry.label}</strong> — ${entry.detail}</li>`).join('')}
          </ul>
        </div>
      </span>
      <p class="nc-design-variance-note"></p>
    </div>
    <ol class="nc-design-rows" aria-label="Design variants"></ol>
    <button type="button" class="nc-design-add"><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 2v8M2 6h8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>Add variant</button>
  </section>`;
