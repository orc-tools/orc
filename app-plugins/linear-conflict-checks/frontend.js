// Linear conflict checks settings: the Linear workspace ticket links open in.
//
// Everything else this plugin switches on lives in Orc and only asks whether
// the plugin is on (ui/linear_review.py): the Build review and its "Linear
// conflicts" row, and the Linear ticket badges on runs and pull requests.
import { esc } from '/js/core.js';

const ROUTE = '/api/linear-conflict-checks/settings';

function mount(card, signal, rememberPreference) {
  card.innerHTML = `
    <label class="settings-field"><span>Linear workspace</span>
      <orc-input data-linear-workspace placeholder="acme" autocomplete="off" spellcheck="false" aria-label="Linear workspace"
        aria-describedby="linear-workspace-hint"></orc-input>
    </label>
    <p class="settings-hint" id="linear-workspace-hint">The name after linear.app/ in your ticket links. Orc links a ticket that a branch or title names to it. Left empty, Orc uses the workspace of a run started from a Linear link.</p>
    <button type="button" class="settings-btn-inline" data-linear-save>Save workspace</button>
    <p class="settings-note" data-linear-status role="status"></p>
    <div data-linear-remember></div>`;
  const remember = rememberPreference?.(card.querySelector('[data-linear-remember]'), 'linearWorkspace', signal);
  const input = card.querySelector('[data-linear-workspace]');
  const status = card.querySelector('[data-linear-status]');
  const show = (text, error = false) => {
    status.innerHTML = esc(text);
    status.classList.toggle('is-error', error);
  };
  const call = async (init) => {
    const res = await fetch(ROUTE, { cache: 'no-store', signal, ...init });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || body.message || 'Could not reach Orc.');
    return body;
  };
  call().then(body => { input.value = body.workspace || ''; remember?.(input.value); })
    .catch(error => { if (!signal.aborted) show(error.message, true); });
  const save = () => {
    show('Saving…');
    call({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ workspace: input.value }) })
      .then(body => {
        input.value = body.workspace || '';
        remember?.(input.value, true);
        show(body.workspace ? `Saved. Ticket links open in linear.app/${body.workspace}.` : 'Saved. No workspace is set.');
      })
      .catch(error => { if (!signal.aborted) show(error.message, true); });
  };
  card.querySelector('[data-linear-save]').addEventListener('click', save, { signal });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      save();
    }
  }, { signal });
}

export function activate({ signal, settings, rememberPreference }) {
  settings(card => {
    const own = new AbortController();
    signal.addEventListener('abort', () => own.abort(), { once: true });
    mount(card, own.signal, rememberPreference);
    return () => {
      own.abort();
      card.replaceChildren();
    };
  });
  return () => {};
}
