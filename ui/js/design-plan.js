import { esc, fileUrl, showToast } from './core.js';
import { DESIGN_MAX_VARIANTS, DESIGN_MIN_VARIANTS, designVariationLabel } from './design-state.js';

const VALID_VARIATIONS = new Set(['subtle', 'balanced', 'bold', 'wild']);

function validVariation(value) {
  return value === undefined || value === null || (typeof value === 'string' && VALID_VARIATIONS.has(value));
}

// The plan and its picture captions travel together, including through the plan cache.
function validRound(data) {
  if (!Number.isSafeInteger(data?.round) || data.round <= 0 || data.round > 1000
      || typeof data.title !== 'string' || typeof data.brief !== 'string'
      || !['preview', 'compare', 'plan'].includes(data.stage) || !Array.isArray(data.options)
      || !validVariation(data.variation)) {
    return false;
  }
  const count = data.options.length;
  if (data.stage === 'compare' && (count < DESIGN_MIN_VARIANTS || count > DESIGN_MAX_VARIANTS)) return false;
  if (data.stage === 'preview' && (count < 1 || count >= DESIGN_MAX_VARIANTS)) return false;
  if (data.stage === 'plan' && count !== 1) return false;
  if (data.expectedCount !== undefined && (!Number.isSafeInteger(data.expectedCount)
      || data.expectedCount < Math.max(DESIGN_MIN_VARIANTS, count + 1)
      || data.expectedCount > DESIGN_MAX_VARIANTS)) {
    return false;
  }
  if (data.comparisonCount !== undefined && (!Number.isSafeInteger(data.comparisonCount)
      || data.comparisonCount < DESIGN_MIN_VARIANTS || data.comparisonCount > DESIGN_MAX_VARIANTS)) {
    return false;
  }
  return data.options.every(option => typeof option?.title === 'string' && typeof option.caption === 'string'
    && typeof option.asset === 'string' && /^design-[1-9]\d*-[a-f]$/.test(option?.asset)
    && validVariation(option.variation)
    && (option.model === undefined || typeof option.model === 'string')
    && Array.isArray(option.decisions) && option.decisions.every(line => typeof line === 'string'));
}

export function designRound(source) {
  const header = /^---\r?\ndesign: (.+)\r?\n---\r?\n/.exec(source);
  if (!header) return null;
  try {
    const data = JSON.parse(header[1]);
    return validRound(data) ? data : null;
  } catch { return null; }
}

function roundPicker(latest, current, variantCount) {
  const suffix = variantCount > 2 ? ` · ${variantCount} variants` : '';
  if (latest === 1) return `<span class="design-round">Round 1${suffix}</span>`;
  const options = Array.from({ length: latest }, (_, i) => {
    const n = i + 1;
    return `<option value="${n}"${n === current ? ' selected' : ''}>Round ${n}</option>`;
  });
  return `<orc-select class="design-round" size="compact" data-design-round aria-label="Design round">${options.join('')}</orc-select>${suffix ? `<span class="design-round">${esc(suffix.slice(3))}</span>` : ''}`;
}

const zoom = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/></svg>';

function roundMetaSummary(current) {
  const options = current.options || [];
  const variations = options.map(opt => opt.variation || current.variation || '');
  const uniqueVariations = [...new Set(variations.filter(Boolean))];
  const models = options.map(opt => (opt.model || '').trim());
  const uniqueModels = [...new Set(models.filter(Boolean))];
  const mixedVariations = uniqueVariations.length > 1;
  const mixedModels = uniqueModels.length > 1 || (uniqueModels.length === 1 && models.some(m => !m));
  return {
    sharedVariation: !mixedVariations && uniqueVariations.length === 1 ? uniqueVariations[0] : '',
    showCardVariation: mixedVariations,
    showCardModel: mixedModels || uniqueModels.length > 0 && options.some(opt => Boolean(opt.model?.trim())),
  };
}

// A selected option keeps the asset name, round and letter of the original comparison.
function optionOrigin(option) {
  const [, number, key] = option.asset.split('-');
  return { round: Number(number), letter: key.toUpperCase() };
}

export function comparisonRound(record, history = null) {
  // A historical card's selection always belongs to the visible asset.
  if (history) return optionOrigin(history.options[0]).round;
  if (record?.stage === 'compare') return record.round;
  if (record?.stage !== 'plan') return null;
  const round = record.comparisonRound ?? optionOrigin(record.options[0]).round;
  return Number.isInteger(round) && round > 0 && round < record.round ? round : null;
}

function comparisonChoices(record, history = null) {
  if (history) {
    const origins = history.options.map(optionOrigin);
    return { round: origins[0].round, letters: new Set(origins.map(item => item.letter)) };
  }
  if (record?.stage === 'compare') {
    return { round: record.round, letters: new Set(record.options.map(option => optionOrigin(option).letter)) };
  }
  const round = comparisonRound(record);
  if (!round) return null;
  const count = record.comparisonCount || DESIGN_MAX_VARIANTS;
  return { round, letters: new Set(Array.from({ length: count }, (_, i) => String.fromCharCode(65 + i))) };
}

function designSelectLabel(letter) {
  return `Select ${letter}`;
}

// The same comparison owns a bare choice while its other cards are hidden.
export function typedDesignChoice(record, history, text) {
  const letter = /^(?:select|use)\s+([a-f])[.!]?$/i.exec(text.trim())?.[1].toUpperCase();
  if (!letter) return null;
  const choices = comparisonChoices(record, history);
  if (!choices?.letters.has(letter)) return null;
  return { key: `${choices.round}:${letter}`, label: designSelectLabel(letter) };
}

function optionHtml(option, current, canChoose, metaFlags) {
  const { round, letter } = optionOrigin(option);
  const label = `${letter} · ${esc(option.title)}`;
  const metaParts = [];
  if (metaFlags.showCardVariation) {
    const vLabel = designVariationLabel(option.variation || current.variation);
    if (vLabel) metaParts.push(vLabel);
  }
  if (metaFlags.showCardModel && option.model?.trim()) {
    metaParts.push(option.model.trim());
  }
  const metaTag = metaParts.length ? `<span class="design-option-meta">${esc(metaParts.join(' · '))}</span>` : '';
  const metaRow = metaTag ? `<div class="design-option-sub">${metaTag}</div>` : '';
  const select = canChoose
    ? `<orc-button variant="ghost" size="compact" data-design-use="${round}:${letter}">${designSelectLabel(letter)}</orc-button>` : '';
  const image = `<img src="../shots/after/${option.asset}.png" alt="${esc(option.title)}">`;
  const enlarge = `<button type="button" class="design-zoom" data-design-zoom aria-label="Enlarge ${letter}">${zoom}</button>`;
  return `<figure class="design-option">
    <div class="design-option-head"><h2><span class="design-option-title">${label}</span></h2>${enlarge}${select}</div>
    ${metaRow}${image}<figcaption>${esc(option.caption)}</figcaption>
  </figure>`;
}

export function designHtml(view, panelFor, details = '') {
  const current = view.historyRound || view.design;
  const settled = current.stage === 'plan' && !view.historyRound;
  const metaFlags = roundMetaSummary(current);
  const chosen = view.design.stage === 'plan' && view.design.options[0];
  const from = chosen && comparisonRound(view.design);
  const switcher = from
    ? `<orc-button variant="ghost" size="compact" data-design-show="${settled ? from : view.design.round}">${settled ? 'Show all designs' : 'Back to selection'}</orc-button>` : '';
  const expectedCount = current.stage === 'preview'
    ? Math.max(DESIGN_MIN_VARIANTS, current.expectedCount || current.options.length + 1)
    : current.options.length;
  const gridCount = settled ? 1 : Math.min(DESIGN_MAX_VARIANTS, expectedCount);
  const canChoose = !settled && current.stage !== 'preview' && (view.canStart || view.revising);
  const hint = canChoose
    ? '<p class="design-select-hint">Select a design for a closer look. You can give feedback before starting the run.</p>' : '';
  const body = settled
    ? `<button type="button" class="design-selected" aria-label="Enlarge selected design" data-design-zoom><img src="../shots/after/${current.options[0].asset}.png" alt="${esc(current.options[0].title)}"></button>`
    : current.options.map(option => optionHtml(option, current, canChoose, metaFlags)).join('');
  const remaining = Math.max(1, expectedCount - current.options.length);
  const waitText = remaining === 1 && current.options.length === 1
    ? 'Preparing the second layout…'
    : remaining === 1 ? 'Preparing the final layout…' : `Preparing ${remaining} more layouts…`;
  const loading = current.stage === 'preview' ? `<p role="status" class="design-wait">${esc(waitText)}</p>` : '';
  const sharedLabel = !settled && metaFlags.sharedVariation ? designVariationLabel(metaFlags.sharedVariation) : '';
  const headPill = sharedLabel ? `<span class="design-variance-pill">${esc(sharedLabel)}</span>` : '';
  const panel = settled ? panelFor(`<div class="design-brief"><h2 class="plan-work-title">${from ? `Selected ${optionOrigin(chosen).letter} · ${esc(chosen.title)}` : 'What to build'}</h2><p>${esc(current.brief)}</p>
    <ul>${current.options[0].decisions.map(line => `<li>${esc(line)}</li>`).join('')}</ul></div>`) : '';
  return `<div class="plan-layout design-layout ${settled ? 'design-final' : 'design-compare'}" data-count="${gridCount}">
    <header class="plan-head"><h1 class="plan-title">${esc(current.title)}</h1>
      <div class="design-head-meta">${headPill}${switcher}${roundPicker(view.design.round, current.round, settled ? 1 : expectedCount)}</div>
      ${hint}</header>
    <article class="plan-doc design-options" data-count="${gridCount}" aria-label="Design round ${current.round}">${body}${loading}${details}</article>
    ${panel}<div data-plan-notes-slot></div>
  </div>`;
}

export async function showDesignRound(view, picker, redraw) {
  const number = Number(picker.dataset.designShow || picker.value);
  const latest = view.design;
  if (!Number.isInteger(number) || number < 1 || number > latest.round) return;
  picker.disabled = true;
  try {
    let record = null;
    if (number !== latest.round) {
      const response = await fetch(fileUrl(view.planId, `planning/mockups/round-${number}.json`));
      record = response.ok && await response.json();
      if (!validRound(record) || record.round !== number) throw new Error();
    }
    if (!view.alive || latest !== view.design || !picker.isConnected) return;
    view.historyRound = record;
    redraw();
    view.root.querySelector(picker.dataset.designShow ? '[data-design-show]' : '[data-design-round]')?.focus({ preventScroll: true });
  } catch {
    picker.value = String(view.historyRound?.round || latest.round);
    showToast('Could not open that design round. Try again.');
  } finally { picker.disabled = false; }
}
