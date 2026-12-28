// Settings' Migrate from t3code row. serve.py reads t3code's own database
// read-only (ui/t3code_import.py) and answers how many conversations it holds
// by project; Import makes each one not yet in Orc a settled run. The row
// stays hidden on a machine without t3code.

import { $, esc, toast } from './core.js';
import { setSettingsFoldValue, settingsFoldHtml } from './settings-sections.js';

// Projects listed by name before the rest fold into "and N more projects".
const LISTED_PROJECTS = 3;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const t3codeImportFoldHtml = () => settingsFoldHtml('t3code-import', 'Migrate from t3code', '',
  '<div id="t3code-import" class="t3code-import" aria-live="polite"></div>', { attrs: ' id="t3code-import-card" hidden' });

// What the closed row says.
function valueText(state) {
  if (state.error) return 'Couldn’t be read';
  return state.new ? plural(state.new, 'conversation') : 'All imported';
}

function projectsHtml(projects) {
  const listed = projects.slice(0, LISTED_PROJECTS);
  const rest = projects.slice(LISTED_PROJECTS);
  const restCount = rest.reduce((sum, project) => sum + project.count, 0);
  return `<ul class="t3code-import-list">${listed.map(project =>
    `<li><span class="t3code-import-name" title="${esc(project.path)}">${esc(project.name)}</span><span class="t3code-import-count">${project.count}</span></li>`).join('')}${rest.length
    ? `<li class="t3code-import-more"><span>and ${plural(rest.length, 'more project')}</span><span class="t3code-import-count">${restCount}</span></li>` : ''}</ul>`;
}

export function t3codeImportHtml(state) {
  if (state.error) return `<p class="settings-hint">Couldn’t read t3code’s conversations: ${esc(state.error)}</p>`;
  if (!state.new) {
    return `<p class="t3code-import-heading">All ${plural(state.total, 'conversation')} from t3code are in Orc</p>
      <p class="settings-hint">Import again after using t3code to bring in what is new.</p>`;
  }
  return `<p class="t3code-import-heading">${plural(state.new, 'conversation')} found in t3code</p>
      <p class="settings-hint">Each one becomes a finished run in its project, with its title, dates and chat history. Orc only reads t3code; nothing there changes.</p>
      ${projectsHtml(state.projects || [])}
      <div><orc-button id="t3code-import-go" variant="primary" size="compact"${state.importing ? ' disabled' : ''}>${state.importing ? 'Importing…' : `Import ${plural(state.new, 'conversation')}`}</orc-button></div>
      <p class="settings-hint">${state.imported ? `${state.imported} already imported are skipped` : 'Already imported conversations are skipped'}, so you can run it again after using t3code.</p>`;
}

let shown = null;

function paint(state) {
  const host = $('t3code-import');
  const card = $('t3code-import-card');
  if (!host || !card) return;
  shown = state;
  card.hidden = !state?.available;
  if (!state?.available) return;
  host.innerHTML = t3codeImportHtml(state);
  setSettingsFoldValue('t3code-import', valueText(state));
}

async function runImport() {
  if (!shown || shown.importing) return;
  paint({ ...shown, importing: true });
  try {
    const response = await fetch('/api/t3code-import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dryRun: false }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
    const failed = body.failed?.length || 0;
    toast(`Imported ${plural(body.imported, 'conversation')} from t3code`, {
      tone: failed ? 'error' : 'success',
      description: failed ? `${failed} could not be imported.` : 'They are in the sidebar’s Settled list.',
    });
    paint(body.summary || { ...shown, importing: false });
  } catch (error) {
    toast('Could not import from t3code', { tone: 'error', description: error.message });
    paint({ ...shown, importing: false });
  }
}

// Settings calls this once its General tab is on the page.
export function mountT3codeImport() {
  const host = $('t3code-import');
  if (!host) return;
  host.addEventListener('click', event => {
    const button = event.target.closest('#t3code-import-go');
    if (button && !button.hasAttribute('disabled')) runImport();
  });
  if (shown) paint(shown);
  fetch('/api/t3code-import', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
    .then(state => { if (state) paint(state); }).catch(() => {});
}
