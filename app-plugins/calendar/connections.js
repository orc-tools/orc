import { esc } from '/js/core.js';
import { quietDuringMeetings, setQuietDuringMeetings } from './meeting-quiet.js';

export const CALENDAR_GLYPH = '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>';
const FEED_MARK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CALENDAR_GLYPH}</svg>`;

function sourceHead(status, hint) {
  return `<div class="cal-source-head">
    <span class="cal-source-mark">${FEED_MARK}</span>
    <div class="cal-source-text">${status}<p class="settings-hint">${hint}</p></div>
  </div>`;
}

// Each calendar's own mark on a white tile, so it reads as the service it names.
const GOOGLE_MARK = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
const OUTLOOK_MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="#0364B8" d="M12 4h15a2 2 0 0 1 2 2v4H10V6a2 2 0 0 1 2-2z"/><path fill="#0078D4" d="M10 10h9.5v7H10z"/><path fill="#28A8EA" d="M19.5 10H29v7h-9.5z"/><path fill="#1490DF" d="M10 17h19v9a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2z"/><path fill="#50D9FF" d="m10 17 9.5 5.5L29 17v1.6l-9.5 5.5-9.5-5.5z" opacity=".5"/><rect x="3" y="9" width="14" height="14" rx="2" fill="#0F6CBD"/><ellipse cx="10" cy="16" rx="3.3" ry="4" fill="none" stroke="#fff" stroke-width="2"/></svg>';
const ICLOUD_MARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#3693F3" d="M6.6 18.5a4.2 4.2 0 0 1-.55-8.37 5.7 5.7 0 0 1 10.85-1.1 4.75 4.75 0 0 1 .55 9.47z"/></svg>';

const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
const PROVIDERS = [
  { id: 'google', name: 'Google Calendar', mark: GOOGLE_MARK, steps: [
    `${link('https://calendar.google.com/calendar/u/0/r/settings', 'Open Google Calendar settings')}.`,
    'Pick your calendar under <strong>Settings for my calendars</strong>.',
    'Open <strong>Integrate calendar</strong> and copy <strong>Secret address in iCal format</strong>.',
  ] },
  { id: 'outlook', name: 'Outlook', mark: OUTLOOK_MARK, steps: [
    `${link('https://outlook.live.com/calendar/0/options/calendar/SharedCalendars', 'Open Outlook settings')}. For work or school, use your organisation’s Outlook.`,
    'Choose <strong>Calendar → Shared calendars → Publish a calendar</strong>, if your account permits it.',
    ['Choose the details you want to share and copy the <strong>ICS</strong> link, not the HTML link.',
      'Publishing shares those details with anyone who has the link. It is not a private account login.'],
  ] },
  { id: 'icloud', name: 'iCloud', mark: ICLOUD_MARK, steps: [
    'In Mac Calendar, right-click the iCloud calendar and choose <strong>Share Calendar…</strong>',
    ['Tick <strong>Public Calendar</strong> and copy the <code>webcal://</code> link.',
      'Anyone who has the link can read a public calendar. Do not publish one you need to keep private.'],
  ] },
  { id: 'other', name: 'Other', mark: FEED_MARK, glyph: true, steps: [
    'In your calendar’s sharing settings, copy its iCal address. Some calendars call it an <strong>ICS</strong> or <strong>webcal</strong> link.',
  ] },
];

// Pick a calendar, follow its numbered steps, then paste. The radios sit before
// the choices and the list so CSS alone shows the chosen calendar's steps: the
// guide works wherever it is rendered, with no listener to wire up. `paste` is
// the last step's content, the address form, when this place can connect.
export function connectSteps({ prefix = 'calendar', paste = '' } = {}) {
  const pick = `${prefix}-pick`;
  const radios = PROVIDERS.map((provider, index) =>
    `<input class="cal-pick" type="radio" name="${pick}" id="${pick}-${provider.id}" value="${provider.id}"${index ? '' : ' checked'}>`).join('');
  const choices = PROVIDERS.map(provider => `<label class="cal-provider" for="${pick}-${provider.id}" data-provider="${provider.id}">
      <span class="cal-mark${provider.glyph ? ' is-glyph' : ''}">${provider.mark}</span>${esc(provider.name)}</label>`).join('');
  const steps = PROVIDERS.flatMap(provider => provider.steps.map((step, index) => {
    const [text, note] = Array.isArray(step) ? step : [step];
    const last = !paste && index === provider.steps.length - 1;
    return `<li data-for="${provider.id}"${last ? ' class="is-last"' : ''}>${text}${note ? `<p class="cal-note">${note}</p>` : ''}</li>`;
  })).join('');
  return `<div class="cal-guide">${radios}
    <p class="cal-pick-label" id="${pick}-label">Where is your calendar?</p>
    <div class="cal-providers" role="group" aria-labelledby="${pick}-label">${choices}</div>
    <ol class="cal-flow">${steps}${paste ? `<li class="cal-paste">${paste}</li>` : ''}</ol>
  </div>`;
}

export function connectForm(submitLabel, { prefix = 'calendar', embedded = false, label = 'Calendar address' } = {}) {
  const tag = embedded ? 'div' : 'form';
  return `<${tag} id="${prefix}-connect-form" class="cal-connect-form" ${embedded ? 'role="group" aria-label="Connect a calendar"' : 'novalidate'}>
    <label for="${prefix}-url">${esc(label)}</label>
    <div class="cal-connect-row">
      <input id="${prefix}-url" type="url" inputmode="url" autocomplete="off" spellcheck="false" autocapitalize="off" required placeholder="https://… or webcal://…" aria-describedby="${prefix}-url-hint ${prefix}-connect-error">
      <button type="${embedded ? 'button' : 'submit'}" id="${prefix}-connect" class="cal-primary" data-label="${esc(submitLabel)}">${esc(submitLabel)}</button>
    </div>
    <p id="${prefix}-url-hint" class="cal-note">Orc keeps the address in the macOS Keychain and only reads it on this Mac. Treat it like a password.</p>
    <p id="${prefix}-connect-error" class="cal-error" role="alert"></p>
  </${tag}>`;
}

export function mountConnections(card, pluginSignal, changed) {
  const controller = new AbortController();
  const { signal } = controller;
  const cleanup = () => { controller.abort(); input.value = ''; };
  pluginSignal.addEventListener('abort', cleanup, { once: true, signal });
  card.innerHTML = `<fieldset class="settings-fieldset cal-account" data-calendar-feeds>
    <legend class="settings-label">iCal calendars</legend>
    ${sourceHead('<p class="cal-source-status" role="status" data-calendar-status>Checking calendars…</p>',
      'Read-only meetings from iCal addresses, for Google Calendar, Outlook, iCloud and any other calendar. Orc never changes these.')}
    <div data-calendar-list></div>
    <div data-calendar-form hidden>${connectForm('Connect', { prefix: 'calendar-settings', embedded: true })}</div>
    <p class="settings-note" data-calendar-remote hidden>Add the calendar address in Orc on the Mac that runs it. Network viewers can read meetings but cannot manage connections.</p>
    <a href="#calendar" class="cal-settings-link">Open Calendar</a>
    <orc-accordion class="cal-provider-help" label="Find your iCal address · Google, Outlook, iCloud or another calendar"><div class="cal-help-body">${connectSteps({ prefix: 'calendar-settings-help' })}</div></orc-accordion>
  </fieldset>
  <fieldset class="settings-fieldset cal-account" data-calendar-quiet hidden>
    <legend class="settings-label">Meetings</legend>
    <orc-checkbox class="settings-check" label="Quiet during meetings" aria-describedby="calendar-quiet-hint"${quietDuringMeetings() ? ' checked' : ''}></orc-checkbox>
    <p class="settings-hint" id="calendar-quiet-hint">Orc makes no sound while a meeting is on. A meeting is an event with a start and an end time that lasts less than a day, on a calendar you show. Events you declined and events set to show as free do not count. This choice is kept in this browser.</p>
  </fieldset>`;
  const feeds = card.querySelector('[data-calendar-feeds]');
  const find = selector => feeds.querySelector(selector);
  const status = find('[data-calendar-status]');
  const list = find('[data-calendar-list]');
  const form = find('.cal-connect-form');
  const button = find('#calendar-settings-connect');
  const input = find('input');
  const error = find('[role="alert"]');
  let local = false;
  let busy = false;
  const load = async () => {
    const start = new Date();
    const end = new Date(start.getTime() + 86400000);
    try {
      const response = await fetch(`/api/calendar?from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`, { signal, cache: 'no-store' });
      const data = await response.json();
      if (signal.aborted) return;
      if (!response.ok) throw new Error(data.error || 'Could not check calendars. Reopen Calendar settings to try again.');
      local = data.canConnect === true;
      const calendars = data.calendars || [];
      status.textContent = calendars.length ? `${calendars.length} calendar${calendars.length === 1 ? '' : 's'} connected` : 'No calendars connected';
      list.innerHTML = calendars.map(calendar => `<div class="cal-account-row">
        <div><strong>${esc(calendar.name)}</strong><p class="settings-hint">${esc(calendar.error || (calendar.fetchedAt ? `Updated ${new Date(calendar.fetchedAt).toLocaleString()}` : 'Waiting for the first download'))}</p></div>
        ${local ? `<button type="button" class="settings-btn-inline" data-disconnect="${esc(calendar.id)}" aria-label="Disconnect ${esc(calendar.name)}">Disconnect</button>` : ''}
      </div>`).join('');
      find('[data-calendar-form]').hidden = !local;
      find('[data-calendar-remote]').hidden = local;
      card.querySelector('[data-calendar-quiet]').hidden = data.connected !== true;
    } catch (failure) {
      if (!signal.aborted) status.textContent = failure.message;
    }
  };
  const mutate = async (action, body) => {
    const response = await fetch(`/api/calendar/${action}`, {
      signal, method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not update calendars. Try again.');
    if (!signal.aborted) changed();
  };
  card.querySelector('[data-calendar-quiet] orc-checkbox').addEventListener('change', event => {
    setQuietDuringMeetings(event.detail?.checked ?? event.target.checked);
  }, { signal });
  // Settings already owns a form. Keep Enter local and never submit its secret field.
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    button.click();
  }, { signal });
  button.addEventListener('click', async event => {
    event.preventDefault();
    if (!local || busy) return;
    error.textContent = '';
    input.removeAttribute('aria-invalid');
    if (!/^(https|webcal):\/\/\S+$/i.test(input.value.trim())) {
      error.textContent = 'Paste the calendar address. It starts with https:// or webcal://.';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    busy = true;
    form.setAttribute('aria-busy', 'true');
    input.readOnly = true;
    button.disabled = true;
    status.textContent = 'Connecting…';
    try {
      await mutate('connect', { url: input.value.trim() });
      if (signal.aborted) return;
      input.value = '';
      await load();
    } catch (failure) {
      if (signal.aborted) return;
      status.textContent = 'Calendar was not connected.';
      error.textContent = failure.message;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
    } finally {
      busy = false;
      input.readOnly = false;
      button.disabled = false;
      form.setAttribute('aria-busy', 'false');
    }
  }, { signal });
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-disconnect]');
    if (!button || !local || busy || !confirm('Disconnect this calendar? Orc removes its address from the Keychain.')) return;
    busy = true;
    button.disabled = true;
    status.textContent = 'Disconnecting…';
    try {
      await mutate('disconnect', { id: button.dataset.disconnect });
      await load();
      if (!signal.aborted) input.focus();
    } catch (failure) {
      if (!signal.aborted) status.textContent = failure.message;
    } finally {
      busy = false;
      button.disabled = false;
    }
  }, { signal });
  load();
  return cleanup;
}
