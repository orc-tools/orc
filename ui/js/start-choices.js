// What starting a run can do: the rows of the Start menu in the new-run
// composer and in Give Orc feedback's note box.
import { esc } from './core.js';

// What the Start button is called for each.
export const START_LABELS = { build: 'Build', autoMerge: 'Build & ship' };

// In the order the menu lists them. Review shows only while the draft holds a
// PR link Start would review, and Build then says it takes the link as a
// reference.
export const START_CHOICES = [
  { key: 'review', name: 'Review', line: 'Pasted a PR link, so Orc reviews it', pastedPr: true },
  { key: 'build', name: 'Build', line: 'Plans first if you need to choose', prLine: 'Uses the link as a reference, no review' },
  { key: 'ship', name: 'Build & ship', line: 'Skips the plan, then ships' },
];

// The choices enabled packages add after Build & ship (`startChoice` in their
// manifest). The page carries the manifests from its first paint, so a saved
// pick holds while the package's own code is still loading.
export const pluginStartChoices = () => (globalThis.ORC_APP_PLUGINS?.plugins || [])
  .filter(plugin => plugin.contributes?.startChoice && plugin.enabled && plugin.state === 'enabled' && !plugin.error)
  .map(plugin => ({ ...plugin.contributes.startChoice, key: `plugin:${plugin.id}`, plugin: plugin.id }));

export const startChoiceHtml = choice => `<button type="button" slot="menu" role="menuitemradio" aria-checked="false" class="nc-start-choice" data-start-choice="${esc(choice.key)}"${choice.pastedPr ? ' hidden' : ''}><svg class="nc-start-tick" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg><span class="nc-start-choice-text"><span class="nc-start-choice-name">${esc(choice.name)}</span><span class="nc-start-choice-line">${esc(choice.line)}</span></span></button>`;
