import { apiJson, esc } from './qa-director-player.js';

export function accountPicker(runId, recorded) {
  const root = document.createElement('div');
  root.className = 'qad-accounts';
  root.innerHTML = `<button type="button" class="qad-account-toggle" aria-expanded="false"></button>
    <div class="qad-picker" hidden>
      <input type="search" maxlength="100" aria-label="Search by label, name, email or team" placeholder="Search by label, name, email or team">
      <div class="qad-results"></div>
      <p>One video per account. No clicks or checklist changes.</p>
    </div><p role="status" hidden></p>`;
  // The host rebuilds the rail while a search or label edit can be in progress.
  let focused;
  root.onfocusin = event => { focused = event.target; };
  root.onfocusout = () => {
    if (root.isConnected) focused = null;
  };
  const toggle = root.querySelector('button');
  const panel = root.querySelector('.qad-picker');
  const input = panel.querySelector('input');
  const results = panel.querySelector('.qad-results');
  const notice = root.querySelector('[role="status"]');
  const post = (action, body) => apiJson(`/api/qa-director/runs/${encodeURIComponent(runId)}/${action}`, { method: 'POST', body });
  let rows = [], detail, selected, timer, generation = 0, busy = false;
  function say(message) {
    notice.textContent = message;
    notice.hidden = !message;
  }

  function header() {
    const count = detail.pageCount;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    toggle.innerHTML = panel.hidden
      ? `<b>Account</b><span>${esc(selected?.label || 'Signed out')}</span><span class="qa-link">Record as…</span>`
      : `<b>Record as</b><span>${count} linked page${count === 1 ? '' : 's'}</span><span class="qa-link">Cancel</span>`;
    for (const button of results.querySelectorAll('[data-record]')) {
      button.disabled = !count || busy || detail.queued || detail.recording || button.hasAttribute('data-unavailable');
    }
  }

  function group(title, items, all = false) {
    if (!items.length) return '';
    const count = items.filter(a => a.available).length;
    return `<section aria-label="${title}">
      <div class="qad-group-title"><h2>${title}</h2>
        ${all && count > 1 ? `<button class="qa-link" type="button" data-record="all" aria-label="Record all ${count} favourites">Record all ${count}</button>` : ''}
      </div><ul>${items.map(item => {
        const fav = item.label != null;
        const name = esc(item.label || item.name || item.email);
        const email = esc(item.email);
        return `<li data-index="${rows.indexOf(item)}">
          <button type="button" class="qad-star" aria-pressed="${fav}" aria-label="Favourite ${email}" title="${fav ? 'Remove from favourites' : 'Add to favourites'}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 2 3.1 6.4 7 1-5.05 4.98 1.2 7.02L12 18.08 5.75 21.4l1.2-7.02L1.9 9.4l7-1Z"/></svg>
          </button>
          <div><div class="qad-identity">${fav ? `<button type="button" data-label title="Edit label" aria-label="Edit label for ${email}">${name}</button>` : `<strong>${name}</strong>`}
            <span>${esc(item.available ? item.team : 'No team')}${item.admin ? ' · Admin' : ''}</span></div>
            <span>${email}</span></div>
          <button type="button" class="qa-btn" data-record="one" ${item.available ? '' : 'data-unavailable disabled'} aria-label="Record as ${name}, ${email}">Record</button>
        </li>`;
      }).join('')}</ul></section>`;
  }

  async function search(focusEmail) {
    const current = ++generation;
    const query = input.value.trim();
    say('Loading accounts…');
    results.replaceChildren();
    try {
      const data = await post('accounts', { query });
      if (current !== generation) return;
      rows = data.accounts;
      const others = rows.filter(a => a.label == null);
      results.innerHTML = group('Favourites', rows.filter(a => a.label != null), !query)
        + group('Recent', others.filter(a => a.recent))
        + group(query ? 'Results' : 'Quick login', others.filter(a => !a.recent));
      say(!rows.length ? 'No matching accounts.' : !detail.pageCount ? 'This checklist has no linked pages.' : '');
      header();
      if (focusEmail) {
        const i = rows.findIndex(a => a.email === focusEmail);
        (results.querySelector(`[data-index="${i}"] .qad-star`) || input).focus();
      }
    } catch (error) {
      if (current === generation) say(error.message);
    }
  }

  function close() {
    clearTimeout(timer);
    generation++;
    panel.hidden = true;
    say('');
    header();
    toggle.focus();
  }
  toggle.onclick = () => {
    if (!panel.hidden) return close();
    panel.hidden = false;
    input.value = '';
    header();
    input.focus();
    search();
  };
  input.oninput = () => {
    clearTimeout(timer);
    generation++;
    results.replaceChildren();
    timer = setTimeout(search, 180);
  };
  root.onkeydown = e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (e.target.closest('form')) search();
      else close();
    }
  };

  async function save(email, label) {
    try {
      await post('favourite', { email, label });
      await search(email);
    } catch (err) { say(err.message); }
  }

  results.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const row = button.closest('li');
    const item = row && rows[Number(row.dataset.index)];
    if (button.classList.contains('qad-star') && item.label != null) return save(item.email, null);
    if (button.matches('.qad-star, [data-label]')) {
      row.innerHTML = `<form><input aria-label="Label for ${esc(item.email)}" maxlength="60" placeholder="Optional label" value="${esc(item.label)}"><button class="qa-link" type="submit">Save</button><button class="qa-link" type="button">Cancel</button></form>`;
      const form = row.querySelector('form');
      const label = form.querySelector('input');
      label.focus();
      form.onsubmit = e => { e.preventDefault(); save(item.email, label.value); };
      form.querySelector('[type=button]').onclick = () => search(item.email);
    }
    if (!button.dataset.record) return;
    busy = true;
    header();
    try {
      const emails = item ? [item.email] : rows.filter(a => a.label != null && a.available).map(a => a.email);
      await post('record-accounts', item ? { email: item.email } : { favourites: emails });
      close();
      recorded(emails[0]);
    } catch (err) { say(err.message); }
    finally { busy = false; header(); }
  };

  return (statuses, data, film) => {
    if (!data?.canUseAccounts) { root.remove(); return; }
    detail = data;
    selected = film;
    if (root.parentElement !== statuses) {
      statuses.append(root);
      if (document.activeElement === document.body && focused && root.contains(focused)) focused.focus({ preventScroll: true });
    }
    header();
  };
}
