import { $, esc } from '/js/core.js';
import { extendChatBanners } from '/js/chat.js';
import { prefillNewConversation } from '/js/panel-navigation.js';
import { dashboard, draft, evidence, selectedRow, setup, summary, targetFor } from './dashboard.js';

const dropdown = (form, name) => form.querySelector(`orc-select[name="${name}"]`);

export function activate({ signal, base, commands, settings, view }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'datadog.css';
  document.head.append(style);
  const logo = `<img src="${base}icon.png" alt="" width="20" height="20">`;
  const button = document.createElement('orc-icon-button');
  button.id = 'datadog-btn';
  button.setAttribute('href', '#datadog');
  button.setAttribute('label', 'Datadog');
  button.dataset.caption = 'Datadog';
  button.setAttribute('size', 'compact');
  button.innerHTML = logo;
  if ($('sidebar-more')) $('sidebar-more').before(button);
  else $('sidebar-footer')?.append(button);

  const section = document.createElement('section');
  section.id = 'datadog-view';
  section.setAttribute('aria-labelledby', 'dd-title');
  section.hidden = true;
  section.innerHTML = `<header><h1 id="dd-title" tabindex="-1">${logo} Datadog</h1></header>
    <div class="dd-content"><div id="dd-message" role="alert"></div><div id="dd-body">Loading…</div></div>`;
  $('settings-view').before(section);
  const body = $('dd-body');
  const message = $('dd-message');
  let state, selected, timer, chat;
  let revision = 0;
  let saving = false;

  function banner({ runId, slot }) {
    chat = { runId, slot };
    const row = state?.rows?.find(item => item.run?.id === runId);
    let card = slot.querySelector('.dd-banner');
    if (row) {
      if (!card) {
        card = document.createElement('a');
        card.className = 'dd-banner';
        // Chat opens every linked image in the artifact viewer.
        card.style.setProperty('--dd-icon', `url("${base}icon.png")`);
        slot.append(card);
      }
      card.href = '#datadog/' + row.id;
      const text = summary(row) + (state.error ? ' Last saved check.' : '');
      if (card.dataset.description !== text || card.dataset.resource !== row.resource) {
        card.dataset.description = text;
        card.dataset.resource = row.resource;
        card.innerHTML = `<span><strong>Datadog · ${esc(row.resource)}</strong> ${esc(text)}</span>`;
      }
    } else card?.remove();
    slot.hidden = [...slot.children].every(child => child.hidden);
  }
  const unregister = extendChatBanners(banner);

  async function api(action, payload) {
    const options = { signal, cache: 'no-store' };
    if (action) Object.assign(options, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {}) });
    const response = await fetch('/api/datadog' + (action ? '/' + action : ''), options);
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not update Datadog.');
    return result;
  }

  function render() {
    if (section.hidden || !state) return;
    body.innerHTML = selected === 'setup' || !state.config ? setup(state) : dashboard(state, selected);
    const current = body.querySelector('[aria-current]');
    if (current) {
      const nav = current.closest('nav');
      nav.scrollTop = current.offsetTop - nav.offsetTop - 42;
      nav.scrollLeft = current.offsetLeft - nav.offsetLeft - 10;
    }
  }

  async function update(action, payload) {
    if (signal.aborted || saving) return;
    const request = ++revision;
    clearTimeout(timer);
    saving = Boolean(action);
    try {
      const result = await api(action, payload);
      if (signal.aborted || request !== revision) return;
      const changed = !state || result.checked !== state.checked || result.error !== state.error
        || result.busy !== state.busy || result.notify !== state.notify || Boolean(result.config) !== Boolean(state.config);
      state = result;
      if (chat?.slot.isConnected) banner(chat);
      const total = state.rows?.filter(r => r.state === 'alert').length;
      button.setAttribute('label', total ? `Datadog · ${total} need attention` : 'Datadog');
      if (action || !$('dd-form')) message.textContent = '';
      if (action === 'save' || action === 'choose' || action === 'disconnect') {
        selected = '';
        location.hash = 'datadog';
      }
      if (action || (changed && !$('dd-form'))) render();
    } catch (error) {
      if (!signal.aborted && request === revision) {
        message.textContent = error.message;
        if (!state) body.innerHTML = '<orc-button data-dd="refresh">Try again</orc-button>';
        if ($('dd-notify')) $('dd-notify').checked = state.notify;
      }
    } finally {
      if (!signal.aborted && request === revision) {
        saving = false;
        timer = setTimeout(() => update(), state?.busy ? 1500 : 60000);
      }
    }
  }

  async function reveal(action) {
    const target = $('dd-' + action);
    if (target.childElementCount) {
      target.replaceChildren();
      return;
    }
    target.textContent = 'Reading Datadog…';
    try {
      const row = selectedRow(state, selected);
      const data = await api(action, action === 'inspect' ? { id: row.id } : { target: targetFor(state, row).id });
      if (!target.isConnected) return;
      target.innerHTML = evidence(data);
      target.scrollIntoView({ block: 'nearest' });
    } catch (error) {
      target.textContent = error.message;
    }
  }

  section.addEventListener('submit', event => {
    event.preventDefault();
    if (saving) return;
    const data = Object.fromEntries(new FormData(event.target));
    if (event.target.id === 'dd-pick') {
      if (!data.project) return dropdown(event.target, 'project').focus();
      update('choose', { id: data.serviceId, project: data.project });
      return;
    }
    data.auto = !$('dd-manual').checked;
    if (data.mcpId) data.site = state.connections.find(item => item.id === data.mcpId)?.site;
    event.target.elements.token.value = '';
    update('save', data);
  }, { signal });
  section.addEventListener('change', event => {
    const field = event.target;
    if (field.id === 'dd-notify') update('notifications', { notify: field.checked });
    if (field.id === 'dd-manual') {
      $('dd-overrides').hidden = $('dd-overrides').disabled = !field.checked;
    }
    const form = field.closest('form');
    if (field.matches('orc-select[name="mcpId"]')) {
      $('dd-access').hidden = $('dd-access').disabled = Boolean(field.value);
      $('dd-reuse').hidden = !field.value;
      form.elements.token.value = '';
    }
    if (form?.id === 'dd-pick' && field.matches('orc-select[name="serviceId"]')) {
      const option = state.suggestions.find(item => item.id === field.value);
      dropdown(form, 'project').value = option?.project || (state.projects.length === 1 ? state.projects[0] : '');
    }
  }, { signal });
  section.addEventListener('click', event => {
    const action = event.target.closest('[data-dd]')?.dataset.dd;
    if (action === 'save') $('dd-form').requestSubmit();
    if (action === 'choose') $('dd-pick').requestSubmit();
    if (action === 'disconnect') $('dd-confirm').hidden = false;
    if (action === 'remove') update('disconnect');
    if (action === 'refresh') update(state?.local ? 'refresh' : '');
    if (action === 'inspect' || action === 'activity') reveal(action);
    if (action === 'investigate') {
      const row = selectedRow(state, selected);
      const target = targetFor(state, row);
      prefillNewConversation(draft(target, row), null, null, target.project);
      location.hash = 'new';
    }
  }, { signal });

  function show(hash) {
    const next = hash.split('/')[1] || '';
    if (!section.hidden && selected === next) return;
    const changingRow = !section.hidden && document.activeElement?.closest('.dd-watch nav');
    window.orcCloseContentFind?.();
    document.querySelectorAll('.run.active').forEach(el => el.classList.remove('active'));
    for (const id of ['empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view', 'changelog-view',
      'new-view', 'stats-view', 'gallery-view', 'servers-view', 'bots-view', 'welcome-view', 'run-times']) {
      if ($(id)) $(id).hidden = true;
    }
    selected = next;
    section.hidden = false;
    render();
    section.scrollTop = 0;
    const focus = changingRow && body.querySelector('[aria-current]');
    (focus || $('dd-title')).focus({ preventScroll: true });
  }

  function hide() {
    section.hidden = true;
    body.replaceChildren();
    message.textContent = '';
  }

  settings(slot => { slot.innerHTML = '<a href="#datadog/setup">Datadog watch settings</a>'; });
  commands(() => [{ label: 'Open Datadog', sub: 'Check releases for new errors', action: () => { location.hash = 'datadog'; } }]);
  view({ hash: 'datadog', subroutes: true, show, hide });
  update();
  return () => {
    clearTimeout(timer);
    if (/^#datadog(\/|$)/.test(location.hash)) location.hash = '';
    chat?.slot.querySelector('.dd-banner')?.remove();
    unregister();
    section.remove();
    style.remove();
    button.remove();
  };
}
