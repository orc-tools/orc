// The usage resets a user counts by hand on a Claude login's card, for a login
// Orc cannot check: how many, when they expire, a reminder before that, and
// the button that opens /limit-reset in Claude Code. provider-usage.js draws
// the card and passes in how to find a login's row and redraw.
import { announce, esc } from './core.js';

const COUNT_MAX = 99;
const NONE = { count: 0, expiresOn: null, remindDays: null };
// Matches REMIND_DAYS in ui/manual_resets.py.
const LEADS = [[7, 'A week before'], [3, '3 days before'], [1, 'A day before'], [0, 'On the day']];

let host = null;
let remindersOn = false;
let revision = 0;
// What each login is being changed to, shown until the server has it.
const wanted = new Map();
const saving = new Set();
const editing = new Map();
const messages = new Map();
const opening = new Set();

export function bindManualResets(options) { host = options; }
export function setRemindersOn(on) { remindersOn = on === true; }
// Moves with every save, so a usage check that began before one can be told apart.
export const manualResetsRevision = () => revision;

export const manualResets = (key, row) => wanted.get(key) || row?.manualResets || NONE;

const expired = day => new Date(`${day}T23:59:59`).getTime() < Date.now();

export function manualExpiryText({ expiresOn }, formatDay) {
  if (!expiresOn) return '';
  return `${expired(expiresOn) ? 'expired' : 'expires'} ${formatDay(`${expiresOn}T12:00`)}`;
}

function localToday() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, '0')).join('-');
}

function editorHtml(key, name) {
  const draft = editing.get(key);
  const id = `usage-resets-${key.replace(/[^\w-]/g, '')}`;
  const busy = saving.has(key) ? 'disabled' : '';
  const options = LEADS.map(([days, label]) =>
    `<option value="${days}"${draft.remindDays === days ? ' selected' : ''}>${label}</option>`).join('');
  const remind = remindersOn ? `<span class="usage-resets-field"><label for="${id}-remind">Remind me</label>
      <orc-select id="${id}-remind" size="compact" aria-label="${esc(name)} usage reset reminder" data-usage-resets-remind>
        <option value=""${draft.remindDays === null ? ' selected' : ''}>Never</option>${options}</orc-select></span>` : '';
  return `<div class="usage-resets-editor">
      <span class="usage-resets-field"><label for="${id}-date">Expires</label>
      <input id="${id}-date" type="date" min="${localToday()}" value="${esc(draft.expiresOn || '')}" aria-label="${esc(name)} usage reset expiry date" data-usage-resets-date></span>
      ${remind}
      <span class="usage-resets-field"><button type="button" class="settings-btn-inline" data-usage-resets-save ${busy}>Save</button>
      <button type="button" class="settings-btn-inline" data-usage-resets-cancel ${busy}>Cancel</button></span>
    </div>`;
}

function stepHtml(by, label, sign, end) {
  return `<button type="button" class="usage-resets-step" data-usage-resets-step="${by}" aria-disabled="${end}" aria-label="${esc(label)}">${sign}</button>`;
}

function expiryHtml(state, name, formatDay) {
  const { expiresOn, remindDays } = state;
  const lead = LEADS.find(([days]) => days === remindDays)?.[1].toLowerCase();
  const reminder = lead && expiresOn && !expired(expiresOn) ? `, reminder ${lead}` : '';
  const text = manualExpiryText(state, formatDay) + reminder;
  return `<span class="usage-resets-expiry">${text ? `<span>${esc(text.charAt(0).toUpperCase() + text.slice(1))}</span>` : ''}
    <button type="button" class="login-link" data-usage-resets-edit aria-label="${esc(`${expiresOn ? 'Change' : 'Set'} ${name} usage reset expiry`)}">${expiresOn ? 'Change' : 'Set expiry'}</button></span>`;
}

export function manualResetsHtml(key, row, name, formatDay) {
  const state = manualResets(key, row);
  const { count } = state;
  const message = messages.get(key);
  const open = window.ORC_INSTANCE?.remote ? ''
    : `<button type="button" class="settings-btn-inline usage-resets-open" data-usage-resets-open title="Opens Claude Code in Orc’s terminal. It asks before it uses a reset." ${opening.has(key) ? 'disabled' : ''}>Open /limit-reset</button>`;
  const editor = count > 0 && editing.has(key);
  return `<div class="usage-resets" role="group" aria-label="${esc(name)} usage resets you added" data-usage-resets="${esc(key)}">
    <span class="usage-resets-count"><span>Your resets</span>${stepHtml(-1, `Remove a ${name} usage reset`, '−', count <= 0)}<output>${count}</output>${stepHtml(1, `Add a ${name} usage reset`, '+', count >= COUNT_MAX)}</span>
    ${count && !editor ? expiryHtml(state, name, formatDay) : ''}
    ${open}
    ${editor ? editorHtml(key, name) : ''}
    <span class="settings-note${message ? ' error' : ''}" role="status">${esc(message || '')}</span></div>`;
}

async function post(path, body, fallback) {
  const response = await fetch(`/api/provider-usage/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(typeof data?.error === 'string' ? data.error : fallback);
  return data;
}

// One save at a time for each login. Presses made meanwhile change what is
// wanted, and the newest of them is sent next.
async function save(key, next) {
  wanted.set(key, next);
  messages.delete(key);
  if (saving.has(key)) {
    host.render();
    return true;
  }
  saving.add(key);
  host.render();
  try {
    let sent;
    do {
      sent = wanted.get(key);
      const { manualResets: saved } = await post('manual-resets', { account: key, ...sent }, 'Could not save your resets.');
      const row = host.find(key);
      if (row) row.manualResets = saved;
    } while (wanted.get(key) !== sent);
    return true;
  } catch (error) {
    messages.set(key, error.message);
    return false;
  } finally {
    revision += 1;
    wanted.delete(key);
    saving.delete(key);
    host.render();
  }
}

async function openLimitReset(key) {
  if (opening.has(key)) return;
  opening.add(key);
  messages.delete(key);
  host.render();
  try {
    const project = window.orcCurrentProject?.() || '';
    const tab = await post('open-limit-reset', { account: key, project }, 'Could not open Claude Code.');
    document.dispatchEvent(new CustomEvent('orc-open-terminal-tab', {
      detail: { runId: null, index: tab.terminalTab, herdrTab: tab.herdrTab, warning: tab.warning, launchTitle: '/limit-reset' },
    }));
  } catch (error) {
    messages.set(key, error.message);
  } finally {
    opening.delete(key);
    host.render();
  }
}

const groupFor = (root, key) => [...root.querySelectorAll('[data-usage-resets]')].find(node => node.dataset.usageResets === key);

function focus(root, key, selector) {
  groupFor(root, key)?.querySelector(selector)?.focus({ preventScroll: true });
}

function closeEditor(root, key) {
  editing.delete(key);
  messages.delete(key);
  host.render();
  focus(root, key, '[data-usage-resets-edit]');
}

async function saveEditor(root, key) {
  const draft = editing.get(key);
  if (!draft || saving.has(key)) return;
  // A half-typed date reads as empty, which would clear the saved one.
  if (groupFor(root, key)?.querySelector('[data-usage-resets-date]')?.validity.badInput) {
    messages.set(key, 'Enter the whole date.');
    host.render();
    return;
  }
  const { count, expiresOn: savedDay } = manualResets(key, host.find(key));
  const { expiresOn } = draft;
  // With the Reminders plugin off, a new date can't bring the old reminder along.
  const reminded = expiresOn && (remindersOn || expiresOn === savedDay);
  if (await save(key, { count, expiresOn, remindDays: reminded ? draft.remindDays : null })) {
    closeEditor(root, key);
    announce('Expiry saved.');
  }
}

export function manualResetsClick(root, event) {
  const group = event.target.closest('[data-usage-resets]');
  if (!group) return;
  const key = group.dataset.usageResets;
  const state = manualResets(key, host.find(key));
  const step = event.target.closest('[data-usage-resets-step]');
  if (step) {
    const count = state.count + Number(step.dataset.usageResetsStep);
    if (count < 0 || count > COUNT_MAX) return;
    if (!count) editing.delete(key);
    save(key, count ? { ...state, count } : NONE);
  } else if (event.target.closest('[data-usage-resets-edit]')) {
    const newDate = remindersOn ? 7 : null;
    editing.set(key, { expiresOn: state.expiresOn, remindDays: state.expiresOn ? state.remindDays : newDate });
    messages.delete(key);
    host.render();
    focus(root, key, '[data-usage-resets-date]');
  } else if (event.target.closest('[data-usage-resets-save]')) saveEditor(root, key);
  else if (event.target.closest('[data-usage-resets-cancel]')) closeEditor(root, key);
  else if (event.target.closest('[data-usage-resets-open]')) openLimitReset(key);
}

export function manualResetsInput(event) {
  const draft = editing.get(event.target.closest?.('[data-usage-resets]')?.dataset.usageResets);
  if (!draft) return;
  const { value } = event.target;
  if (event.target.matches('[data-usage-resets-date]')) draft.expiresOn = value || null;
  else if (event.target.matches('[data-usage-resets-remind]')) draft.remindDays = value === '' ? null : Number(value);
}

export function manualResetsKey(root, event) {
  const key = event.target.closest?.('[data-usage-resets]')?.dataset.usageResets;
  if (!editing.has(key) || event.isComposing || event.defaultPrevented) return;
  if (event.key === 'Enter' && event.target.matches('[data-usage-resets-date]')) {
    event.preventDefault();
    saveEditor(root, key);
  } else if (event.key === 'Escape' && !saving.has(key)) {
    event.preventDefault();
    closeEditor(root, key);
  }
}
