// What a chat added to Automations because the user asked for it there
// (`orc-automation`): the words of its receipt in that Chat. It follows the
// automations from then on, so it says which are on, what each one that is off
// waits for and, after Undo, what stayed.

// Imports nothing that needs a browser, so tests load it in Node.
import { clock, when } from './automation-words.js';
import { esc } from './dom-text.js';

const link = (page, id, label) => `<a href="#${page}/${esc(encodeURIComponent(id))}">${esc(label)}</a>`;

function stateHtml(row) {
  if (row.gone) return 'Removed';
  if (row.on) return esc(row.until ? `On until ${clock(row.until)}` : `On · ${row.trigger.type === 'once' ? clock(row.trigger.at) : when(row)}`);
  if (row.ran) return esc(`Done · ${clock(row.ran)}`);
  if (row.approve) return `Off until you ${link('automations', row.id, 'approve its script')}`;
  return esc(row.button ? `Off until you start it from ${row.from}` : 'Off');
}

const line = (page, id, name, gone, state) => `<dt>${gone ? esc(name) : link(page, id, name)}</dt><dd>${state}</dd>`;

// The words and what goes under them, both as HTML.
export function addedReceipt({ title, automations, vaults, undoneAt }) {
  const [first, ...more] = automations, alone = !more.length && !vaults.length;
  const name = alone && !first.gone ? link('automations', first.id, first.title) : esc(title);
  const detail = undoneAt
    ? vaults.filter(vault => vault.stays && !vault.gone).map(vault => `<span>The vault ${link('vaults', vault.slug, vault.name)} is still there, because ${esc(vault.stays)}.</span>`).join('')
    : alone ? `<span>${stateHtml(first)}</span>`
      : `<dl class="chat-added">${automations.map(row => line('automations', row.id, row.title, row.gone, stateHtml(row))).join('')}${
        vaults.map(vault => line('vaults', vault.slug, vault.name, vault.gone, vault.gone ? 'Removed' : 'New vault')).join('')}</dl>`;
  return { text: `Added ${name} to Automations`, detail };
}
