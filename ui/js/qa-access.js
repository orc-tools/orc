// Automatic rows live beside the manual steps. Expanding one never selects
// a walkthrough step, changes its verdict or navigates the existing tab.
const status = {
  passed: ['Passed', 'ok', 'done'], failed: ['Failed', 'bad', 'failed'],
  blocked: ['Blocked', 'blocked', 'todo'], running: ['Checking…', 'run', 'todo'], waiting: ['Waiting', '', 'todo'],
};

export function createAccess({ root, state, act, render, syncViewport, escapeHtml: esc, inlineMarkdown: md }) {
  let expanded;
  let dialog;
  let pending = false;
  let updateOptions;
  const current = () => state.data?.access;
  const busy = () => current()?.busy || state.busy.has('access');
  const send = (op, fields = {}) => act({ action: 'access', revision: current()?.revision, do: op, ...fields }, 'access');

  function sync(previous) {
    const access = current();
    if (access?.revision !== previous?.revision || access?.finished !== previous?.finished) {
      dialog?.close();
      expanded = undefined;
      if (state.editing?.accessId) state.editing = null;
    }
    if (access?.needsStart && !state.busy.has('access')) send('start');
    if (pending && !access?.busy && !access?.needsStart) {
      pending = false;
      if (access?.problem) showError(access.problem);
      else dialog?.close();
    }
  }

  function rowHtml(row, active) {
    const [label, tone, style] = status[row.status] || status.waiting;
    const editing = state.editing?.accessId === row.id;
    const mark = row.status === 'passed' ? 'm3 8 4 4 6-9' : row.status === 'failed' ? 'm4 4 8 8M12 4l-8 8' : '';
    const symbol = mark ? `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${mark}"/></svg>` : row.status === 'blocked' ? '!' : '…';
    const context = [row.plan, row.role, row.sso && 'Test SSO'].filter(Boolean).join(' · ');
    const disabled = busy() || current().needsStart ? ' disabled' : '';
    const actions = current().finished ? '' : `<div class="qa-actions">
      <button type="button" class="qa-btn primary" data-act="access-open"${disabled}>Open as ${esc(row.role.toLowerCase())}</button>
      <button type="button" class="qa-btn" data-act="access-retry"${disabled}>Run again</button>
      <button type="button" class="qa-btn quiet" data-act="access-note"${state.editing ? ' disabled' : ''}>${row.note ? 'Edit note' : 'Add a note'}</button>
    </div>`;
    const detail = (title, body) => body ? `<div class="qa-label">${title}</div><div class="qa-say">${md(body)}</div>` : '';
    return `<li class="qa-step qa-access-row ${active ? 'now' : style}" data-access-id="${esc(row.id)}">
      <div class="qa-num" aria-hidden="true">${symbol}</div>
      <div class="qa-body">
        <span class="qa-kind page">Page</span><button type="button" class="qa-step-title" data-act="access-toggle" aria-expanded="${active}">${esc(row.title)}</button>
        <div class="qa-meta"><span class="${tone}">${label}</span> · ${!active && row.actual ? md(row.actual) : esc(context)}</div>
        ${active ? detail('Why check this', row.why) + detail('Expected', row.expected) + detail('What Orc found', row.actual)
          + (editing ? '<div data-note-slot></div>' : detail('Note', row.note) + actions) : ''}
      </div></li>`;
  }

  function accessRows(manual) {
    const access = current();
    const rows = access?.rows || [];
    const errors = [...(access?.errors || []), access?.problem, state.errors.access].filter(Boolean);
    if (!rows.length && !errors.length && !access?.busy && !access?.message) return null;
    const count = [rows.length && `${rows.length} automatic`, manual && `${manual} manual`].filter(Boolean).join(' · ');
    const open = state.editing?.accessId ?? expanded ?? (rows.find(row => row.status === 'failed') || rows.find(row => row.status === 'blocked'))?.id;
    const summary = access?.busy ? 'Checking access in separate sessions…' : rows.length === 2 && rows.every(r => r.status !== 'blocked') ? 'Orc checked access in two separate sessions.'
      : rows.length ? 'Orc checks access in separate sessions.' : '';
    const source = `<div role="status">${summary || access?.message ? `<p class="qa-source">${esc(access?.message || summary)}</p>` : ''}
      ${errors.map(error => `<p class="qa-source qa-error">Blocked · ${esc(error)}</p>`).join('')}</div>`;
    return { count, source, html: rows.map(row => rowHtml(row, open === row.id)).join('') };
  }

  function toggle(id) {
    if (state.editing?.accessId) return;
    expanded = root.querySelector(`[data-access-id="${CSS.escape(id)}"] [aria-expanded="true"]`) ? '' : id;
    render();
  }

  function showError(text) {
    if (!dialog?.open) return;
    dialog.querySelector('[role="alert"]').textContent = text;
    for (const field of dialog.querySelectorAll('select, input')) field.disabled = false;
    updateOptions();
    dialog.querySelector('.primary').disabled = false;
    dialog.querySelector('.primary').textContent = dialog.dataset.submit;
  }

  function testAs(path) {
    const { profiles } = current();
    const field = (name, label) => `<label for="qa-test-${name}">${label}</label><select id="qa-test-${name}" name="${name}"></select>`;
    dialog = document.createElement('dialog');
    dialog.className = 'qa-test-as';
    dialog.setAttribute('aria-labelledby', 'qa-test-as-title');
    dialog.innerHTML = `<form>
      <h2 id="qa-test-as-title">Test as</h2>
      <p>Open this page in a separate QA session.</p>
      <div class="qa-test-fields">${profiles.length > 1 ? field('provider', 'Plugin') : ''}
        ${field('team', 'Team')}${field('plan', 'Plan')}${field('account', 'Account')}</div>
      <div class="qa-test-sso">
        <input type="checkbox" name="sso" id="qa-test-sso" aria-describedby="qa-sso-note">
        <label for="qa-test-sso">Use test SSO</label><p id="qa-sso-note"></p>
      </div>
      <div role="alert" class="qa-error"></div>
      <div class="qa-actions"><button type="button" class="qa-btn quiet">Cancel</button><button class="qa-btn primary" type="submit"></button></div>
    </form>`;
    const form = dialog.querySelector('form');
    const { provider, team, plan, account, sso } = form.elements;
    const submit = dialog.querySelector('.primary');
    const options = (items, title) => items.map(item => new Option(title(item), item.id));
    if (provider) provider.replaceChildren(...options(profiles, p => p.name));
    let profile;
    function update(reset = false) {
      if (reset) {
        profile = profiles[provider?.selectedIndex || 0];
        team.replaceChildren(new Option('New test team', ''), ...options(profile.teams, t => t.label + (t.sso ? ' · Test SSO' : '')));
        plan.replaceChildren(...options(profile.plans, p => p.label));
        account.replaceChildren(...options(profile.accounts, a => a.name + ' · ' + a.role));
        sso.checked = false;
      }
      const prepared = profile.teams.find(t => t.id === team.value);
      if (prepared) {
        plan.value = prepared.plan;
        sso.checked = prepared.sso;
      }
      plan.disabled = Boolean(prepared);
      const eligible = profile.plans[plan.selectedIndex].sso;
      if (!eligible) sso.checked = false;
      sso.disabled = Boolean(prepared) || !eligible;
      const user = profile.accounts[account.selectedIndex];
      const who = user.name.split(' ')[0];
      dialog.querySelector('#qa-sso-note').textContent = !eligible ? 'This plan does not offer SSO.'
        : prepared && !prepared.sso ? 'Choose a new test team to set up SAML.'
        : prepared ? `Orc signs ${who} in through the app’s SSO page.`
        : `Orc sets up SAML on the new team and signs ${who} in through the app’s SSO page.`;
      dialog.dataset.submit = submit.textContent = 'Open as ' + user.role.toLowerCase();
    }
    updateOptions = update;
    update(true);
    form.onchange = event => { if (!pending) update(Boolean(provider && event.target === provider)); };
    dialog.querySelector('.quiet').onclick = () => dialog.close();
    form.onsubmit = async event => {
      event.preventDefault();
      if (pending) return;
      submit.disabled = true;
      submit.textContent = 'Opening…';
      dialog.querySelector('[role="alert"]').textContent = '';
      pending = true;
      for (const field of form.querySelectorAll('select, input')) field.disabled = true;
      const result = await send('open', { path, provider: profile.id, team: team.value, plan: plan.value,
        account: account.value, sso: sso.checked });
      if (!result) { pending = false; showError(state.errors.access); }
    };
    root.append(dialog);
    dialog.onclose = event => {
      event.target.remove();
      if (dialog === event.target) { pending = false; dialog = updateOptions = null; }
      syncViewport();
    };
    dialog.showModal();
    syncViewport();
  }

  return { sync, send, rows: accessRows, toggle, testAs, busy };
}
