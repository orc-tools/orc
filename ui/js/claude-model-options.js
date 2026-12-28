// The options of a menu that picks a Claude Code model, such as Greg's on
// the QA browser's page.

import { esc } from './core.js';
import { modelLabel } from './run-presentation.js';
import { modelIsHidden } from './model-catalog.js';

// The agent then the model, as "Claude Sonnet 5.5".
function claudeModelName(id, catalogLabel) {
  const named = modelLabel(id);
  if (/^Claude\b/.test(named)) return named;
  return `Claude ${catalogLabel || id}`;
}

// The Claude Code models Orc knows, less the ones hidden in the model picker.
// The saved model, the one picked but not yet saved and the default are always
// listed, so a model the catalogue no longer names is never swapped silently.
export function claudeModelOptionsHtml(picked, saved, defaultModel) {
  const catalog = (globalThis.ORC_DISCOVERED_MODELS?.claude || []).filter(row => typeof row?.id === 'string' && row.id);
  const kept = id => id === saved || id === picked;
  const listed = catalog.filter(row => kept(row.id) || !modelIsHidden('claude', row.id));
  const missing = [defaultModel, saved, picked].filter((id, index, ids) =>
    id && ids.indexOf(id) === index && !listed.some(row => row.id === id)
    && (kept(id) || !modelIsHidden('claude', id)));
  return [...missing.map(id => ({ id })), ...listed].map(row =>
    `<option value="${esc(row.id)}" ${row.id === picked ? 'selected' : ''}>${esc(claudeModelName(row.id, row.label))}</option>`).join('');
}

// Redraws the list for a catalogue that landed after the menu, keeping its pick.
export function syncClaudeModelOptions(select, saved, defaultModel) {
  if (!select) return;
  const html = claudeModelOptionsHtml(select.value, saved, defaultModel);
  if (html === select.innerHTML) return;
  select.innerHTML = html;
  select.syncCustomSelect?.();
}
