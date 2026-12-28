// What the MCP client screen says about a throwaway environment, as markup:
// its name and its row in the list, its header's buttons and facts, the
// servers it can pick, and what closing it deletes. An environment is {id,
// key, name, title, folder, servers, pasted, chats, expiresAt} as backend.py
// lists it, `pasted` being how many of its servers live only in it.
// client-view.js owns the state and the clicks.
import { esc } from '/js/core.js';
import { environmentRowsHtml } from './places.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const count = (number, noun) => `${number} ${noun}${number === 1 ? '' : 's'}`;

// An environment nobody named is called after its first server.
export const environmentLabel = environment => environment.name || environment.title || 'New environment';

// The home folder reads as ~ so the path fits the header.
function folderText(folder) {
  return String(folder || '').replace(/^\/(?:Users|home)\/[^/]+(?=\/)/, '~');
}

// The day Orc deletes the environment if nobody uses it before then, or ''.
function expiryDay(environment) {
  const at = new Date(Number(environment.expiresAt) * 1000);
  return environment.expiresAt && !Number.isNaN(at.getTime()) ? `${at.getDate()} ${MONTHS[at.getMonth()]}` : '';
}

function expiryText(environment) {
  const day = expiryDay(environment);
  return day ? `Closing it deletes it. Unused, it is deleted on ${day}.` : 'Closing it deletes it.';
}

// The environments' part of the list, under the box that tries a URL.
// `draw` is what places.js draws every row with.
export function environmentsHtml(environments, { canManage = false } = {}, draw = {}) {
  return environmentRowsHtml((environments || []).map(environment => ({
    key: environment.key, name: environmentLabel(environment), servers: (environment.servers || []).length })), { canManage }, draw);
}

// The header's second line: when it goes, and where its folder is.
export function environmentFactsHtml(environment) {
  return `<span class="mcpc-env-expiry">${esc(expiryText(environment))}</span>
    <code class="mcpc-env-folder" title="${esc(environment.folder || '')}">${esc(folderText(environment.folder))}</code>
    <button type="button" class="mcpc-link" data-mcpc="copy-folder">Copy path</button>`;
}

export const environmentActionsHtml = () => `<orc-button variant="ghost" size="compact" data-mcpc="add">Add server</orc-button>
  <orc-button variant="ghost" size="compact" data-mcpc="pick-servers">Pick from projects</orc-button>
  <orc-button variant="ghost" size="compact" class="danger" data-mcpc="close-environment">Close environment</orc-button>`;

// The projects' servers that the environment does not have yet.
// `candidates` is null while Orc looks for them.
export function pickerHtml(label, candidates, error = '') {
  const rows = (candidates || []).map(server => `<li><button type="button" data-mcpc-pick="${esc(server.id)}" data-project="${esc(server.project)}">
      <span class="mcpc-project-name">${esc(server.name)}</span>
      <span class="mcpc-project-where">${esc(server.url)}</span>
      <span class="mcpc-project-count">${esc([server.projectName, ...(server.agents || [])].join(' · '))}</span>
    </button></li>`).join('');
  const body = candidates === null ? '<p class="mcpc-note">Looking for servers…</p>'
    : rows ? `<ul class="mcpc-candidates" aria-label="Servers to pick">${rows}</ul>`
      : '<p class="mcpc-note">Every server with a URL in Global and your projects is already here. Paste a URL with Add server to try another.</p>';
  return `<form method="dialog" class="mcpc-editor" novalidate>
    <h2 id="mcpc-picker-title">Pick servers for ${esc(label)}</h2>
    <p class="mcpc-hint">A picked server stays in its project. The chat's agent gets it with the headers its agent has and Orc's sign-in for it.</p>
    ${body}
    <p class="mcpc-field-error" data-mcpc-error="picker"${error ? '' : ' hidden'}>${esc(error)}</p>
    <div class="mcpc-editor-actions">
      <orc-button size="compact" data-mcpc="cancel">Done</orc-button>
    </div>
  </form>`;
}

// What closing deletes besides the folder, or '' when the environment holds
// nothing anyone could miss and closes without asking. A server picked from
// a project stays in the project, so only the pasted ones count.
export function closingLoses(environment) {
  const pasted = Number(environment.pasted) || 0;
  const chats = (environment.chats || []).length;
  return [
    pasted ? `${count(pasted, 'pasted server')} and Orc's sign-in for ${pasted === 1 ? 'it' : 'them'}` : '',
    chats ? count(chats, 'chat') : '',
  ].filter(Boolean).join(', and ');
}

export function closeDialogHtml(label, loses) {
  return `<form method="dialog" class="mcpc-editor" novalidate>
    <h2 id="mcpc-close-title">Close ${esc(label)}?</h2>
    <p class="mcpc-hint">This deletes its folder, ${esc(loses)}. It cannot be undone.</p>
    <p class="mcpc-field-error" data-mcpc-error="close" hidden></p>
    <div class="mcpc-editor-actions">
      <orc-button variant="ghost" size="compact" data-mcpc="cancel">Cancel</orc-button>
      <orc-button variant="ghost" size="compact" class="danger" data-mcpc="confirm-close">Close and delete</orc-button>
    </div>
  </form>`;
}
