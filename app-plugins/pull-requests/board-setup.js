import { $, esc } from '/js/core.js';
import { SLACK_MARK_SVG } from '/js/agent-marks.js';
import {
  DEFAULT_LISTS, NAME_MAX, addBackDefault, addList, boardLists, deleteList, deletedDefaults, describeList, filterList,
  isDefault, listName, placeBefore, renameList, stepList,
} from './board-lists.js';
import { bindDragReorder, filterChipsHtml, openListEditor } from './list-editor.js';

const GRIP_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="6" cy="4" r="1.2"/><circle cx="10" cy="4" r="1.2"/><circle cx="6" cy="8" r="1.2"/><circle cx="10" cy="8" r="1.2"/><circle cx="6" cy="12" r="1.2"/><circle cx="10" cy="12" r="1.2"/></g></svg>';
const PLUS_SVG = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/></svg>';
const COLUMNS = { repo: 'Repository', author: 'Author', size: 'Change size', ticket: 'Ticket', checks: 'Checks' };
const STEPS = [
  { name: 'Repositories', title: 'Which repositories do you follow?', hint: 'Choose where Orc looks for pull requests and review requests.' },
  { name: 'Slack', title: 'Include reviews from Slack?', hint: 'Orc reads the channels you choose with its own Slack sign-in, set up in Settings, Integrations.' },
  { name: 'Layout', title: 'What belongs on your board?', hint: 'Drag the lists into your order, rename them, and choose what each one shows.' },
];
const ORG = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const CHANNEL = /^[a-z0-9][a-z0-9._-]{0,79}$/;
export const SLACK_SIGN_IN = "Orc isn't signed in to Slack, so Slack is hidden on this page. Sign in from Settings, Integrations, Slack.";

function channelNames(text) {
  return text.split(',').map(part => part.trim()).filter(Boolean).map(part => part.replace(/^#/, '').toLowerCase());
}

function choice(name, value, label, hint = '', { type = 'checkbox', checked = false, disabled = false } = {}) {
  return `<label class="prs-choice" data-focus-key="${name}:${esc(value.toLowerCase())}">
    <input type="${type}" name="${name}" value="${esc(value)}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>
    <span><strong>${esc(label)}</strong>${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`;
}

function selectedNames(names = []) {
  return new Map(names.map(name => [name.toLowerCase(), name]));
}

function repoResults(catalog, draft, loading) {
  const needle = draft.query.trim();
  const low = needle.toLowerCase();
  const orgs = new Map([...draft.orgs, ...catalog.orgs]);
  const repos = new Map([...draft.repos, ...catalog.repos]);
  if (REPO.test(needle) && !repos.has(low)) repos.set(low, needle);
  if (ORG.test(needle) && !orgs.has(low)) orgs.set(low, needle);
  const groups = [];
  for (const [name, options, label] of [['prs-onboard-org', orgs, 'Organizations'], ['prs-onboard-repo', repos, 'Repositories']]) {
    const entries = [...options].filter(([key]) => key.includes(low));
    if (!entries.length) continue;
    const rows = entries.map(([key, value]) => {
      if (options === orgs) return choice(name, value, value, `Every repository in ${value}/*`, { checked: draft.orgs.has(key) });
      const owner = key.split('/')[0];
      const covered = draft.orgs.has(owner);
      return choice(name, value, value, covered ? `Included with ${draft.orgs.get(owner)}/*` : '', { checked: covered || draft.repos.has(key), disabled: covered });
    });
    groups.push(`<fieldset class="prs-repo-group"><legend>${label}</legend>${rows.join('')}</fieldset>`);
  }
  if (groups.length) return groups.join('');
  return `<p class="prs-setup-note">${loading ? 'Loading repositories…' : 'Enter an organization or owner/repo to add it directly.'}</p>`;
}

function repositoryStep(draft) {
  return `<fieldset class="prs-choices prs-scope-options"><legend class="sr-only">Repository scope</legend>
    ${choice('repo-mode', 'all', 'All repositories', 'Includes repositories you join later.', { type: 'radio', checked: draft.all })}
    ${choice('repo-mode', 'selected', 'Choose repositories', 'Follow specific organizations or repos.', { type: 'radio', checked: !draft.all })}
  </fieldset>
  <div id="prs-onboard-picker"${draft.all ? ' hidden' : ''}>
    <label class="prs-onboard-search"><span class="sr-only">Search organizations and repositories</span>
      <input id="prs-onboard-search" type="search" placeholder="Search an organization or owner/repo" autocomplete="off" spellcheck="false" value="${esc(draft.query)}"></label>
    <div id="prs-onboard-notice"></div>
    <div id="prs-onboard-results" class="prs-onboard-results"></div>
  </div>`;
}

function slackStep(draft) {
  return `<div class="prs-slack-choice">${SLACK_MARK_SVG}<div><strong>Check Slack for reviews</strong><small>Include team review requests and see who picked them up.</small></div>
    <orc-switch id="prs-onboard-slack" aria-label="Check Slack for reviews"${draft.useSlack ? ' checked' : ''}></orc-switch></div>
    <div id="prs-channel-settings"${draft.useSlack ? '' : ' hidden'}>
      <label for="prs-onboard-channel">Review channels</label>
      <div class="prs-channel-entry"><input id="prs-onboard-channel" type="text" autocomplete="off" spellcheck="false" placeholder="#team-reviews" aria-describedby="prs-channel-help" value="${esc(draft.channelInput)}">
        <button type="button" id="prs-channel-add" class="settings-btn-inline">Add</button></div>
      <p id="prs-channel-help" class="prs-setup-note">Enter a channel name, or separate several with commas.</p>
      <ul id="prs-channels" aria-label="Selected Slack channels"></ul>
      <p id="prs-onboard-slack-note" class="prs-setup-note"${draft.disconnected ? '' : ' hidden'}>${esc(SLACK_SIGN_IN)}</p>
    </div>`;
}

// The lists the board can show: a Slack list waits, kept, while Slack is off.
function availableLists(draft) {
  return draft.lists.filter(entry => draft.useSlack || !DEFAULT_LISTS[entry.id]?.slack);
}

// One list in the Layout step. Its name is a field: type to rename it. Under
// it, what it was called, its line and the filters it adds.
function layoutListHtml(entry, viewer) {
  const { id } = entry;
  const label = listName(entry);
  const own = !isDefault(id);
  const line = typeof entry.description === 'string' ? entry.description : own ? '' : DEFAULT_LISTS[id].hint;
  const parts = [!own && entry.name ? `Was “${esc(DEFAULT_LISTS[id].label)}”` : '', line ? esc(line) : '', filterChipsHtml(entry.filters, viewer)].filter(Boolean);
  return `<li class="prs-layout-list" data-list-id="${esc(id)}">
    <button type="button" class="prs-layout-grip" data-grip aria-label="Move ${esc(label)}" title="Drag to move, or use the arrow keys" data-focus-key="grip:${esc(id)}">${GRIP_SVG}</button>
    <div class="prs-layout-name"><span class="prs-layout-title"><input type="text" name="list-name" value="${esc(label)}" maxlength="${NAME_MAX}" aria-label="Name of ${esc(label)}" autocomplete="off" spellcheck="false" data-focus-key="name:${esc(id)}">${own ? '<span class="prs-yours">Your list</span>' : ''}</span>
      ${parts.length ? `<small>${parts.join(' · ')}</small>` : ''}</div>
    <div class="prs-layout-actions"><button type="button" class="settings-btn-inline" data-list-filters="${esc(id)}" data-focus-key="filters:${esc(id)}">Edit filters</button>
      <button type="button" class="prs-quiet-btn" data-list-delete="${esc(id)}" aria-label="Delete ${esc(label)}" data-focus-key="delete:${esc(id)}">Delete</button></div></li>`;
}

function layoutListsHtml(draft, viewer) {
  const gone = deletedDefaults(draft.lists).filter(id => draft.useSlack || !DEFAULT_LISTS[id].slack);
  const adds = gone.length
    ? `<span class="prs-layout-restore">Add back a default: ${gone.map(id => `<button type="button" class="prs-link-btn" data-list-restore="${id}" data-focus-key="restore:${id}">${esc(DEFAULT_LISTS[id].label)}</button>`).join(', ')}</span>`
    : '';
  return `<ol class="prs-layout-lists" aria-label="Lists">${availableLists(draft).map(entry => layoutListHtml(entry, viewer)).join('')}</ol>
    <p class="prs-layout-adds"><button type="button" class="prs-layout-new" data-list-new data-focus-key="new-list">${PLUS_SVG}New list</button>${adds}</p>`;
}

function layoutStep(draft, viewer) {
  const columns = Object.entries(COLUMNS).map(([id, label]) => choice('board-column', id, label, '', { checked: draft.columns.has(id) }));
  return `<div class="prs-layout-group" role="group" aria-labelledby="prs-layout-lists-label"><p class="prs-layout-legend" id="prs-layout-lists-label">Lists</p>
      <div id="prs-layout-lists">${layoutListsHtml(draft, viewer)}</div></div>
    <fieldset class="prs-choices prs-layout-columns"><legend>Columns</legend>${columns.join('')}</fieldset>
    <figure class="prs-board-example"><figcaption>Row preview</figcaption><div id="prs-board-preview"></div></figure>`;
}

// `rows()` gives every pull request Orc follows and `count(lists, id, filters)`
// how many a list would show, for the filters dialog.
export function mountBoardSetup(view, snapshot, { saved, cancel, preview, crest, rows = () => [], count }) {
  const scope = snapshot.repoScope;
  const editing = snapshot.onboardingComplete !== false;
  const draft = {
    all: !scope || scope.mode === 'all',
    orgs: selectedNames(scope?.orgs), repos: selectedNames(scope?.repos), query: '',
    useSlack: editing && snapshot.slack?.enabled !== false,
    channels: editing ? [...(snapshot.slack?.channels || [snapshot.slack?.channel].filter(Boolean))] : [],
    disconnected: snapshot.slack?.connected === false, channelInput: '',
    lists: boardLists(snapshot),
    columns: new Set(snapshot.columns || Object.keys(COLUMNS)),
  };
  const viewer = snapshot.viewer?.login || '';
  const catalog = { orgs: new Map(), repos: new Map() };
  const events = new AbortController();
  let step = 0;
  let visited = editing ? STEPS.length - 1 : 0;
  let saving = false;
  let repoRequest;
  let repoTimer;
  let catalogLoaded = false;
  let repoNotice = '';

  view.innerHTML = `<div id="prs-onboarding" class="prs-onboard-stage"><form class="prs-onboard-card" aria-labelledby="pr-manager-title" novalidate>
    <header class="prs-setup-head"><span class="prs-setup-brand">${crest}Pull requests</span>${editing ? '<button type="button" id="prs-onboard-cancel" class="prs-quiet-btn">Cancel</button>' : ''}</header>
    <ol class="prs-setup-steps" aria-label="Setup progress">${STEPS.map(({ name }, i) => `<li><button type="button" data-setup-step="${i}"><span aria-hidden="true">${i + 1}</span>${name}</button></li>`).join('')}</ol>
    <h2 id="pr-manager-title" tabindex="-1"></h2><p id="prs-setup-hint"></p>
    <fieldset id="prs-step-fields"><legend class="sr-only">Board settings</legend><div id="prs-step-body"></div></fieldset>
    <p id="prs-onboard-error" role="alert"></p>
    <footer class="prs-setup-footer"><p id="prs-setup-summary" role="status"></p><div>
      <button type="button" id="prs-onboard-back" class="am-btn ghost">Back</button>
      <button type="submit" id="prs-onboard-next" class="am-btn primary"></button>
    </div></footer></form></div>`;
  const form = view.querySelector('form');

  function pendingChannels() {
    return [...new Set([...draft.channels, ...channelNames(draft.channelInput)])];
  }

  function valid(index) {
    if (index === 0) return draft.all || draft.orgs.size + draft.repos.size > 0;
    if (index === 1) {
      const channels = pendingChannels();
      return !draft.useSlack || (channels.length > 0 && channels.every(name => CHANNEL.test(name)));
    }
    return availableLists(draft).length > 0;
  }

  function summary() {
    if (!step) {
      if (draft.all) return 'You can change this in Settings.';
      return [draft.orgs.size && `${draft.orgs.size} organization${draft.orgs.size === 1 ? '' : 's'}`, draft.repos.size && `${draft.repos.size} ${draft.repos.size === 1 ? 'repository' : 'repositories'}`].filter(Boolean).join(' · ') || 'Choose at least one repository or organization';
    }
    if (step === 1) {
      if (!draft.useSlack) return 'GitHub only';
      if (!valid(1)) return pendingChannels().length ? 'Use letters, numbers, dots, dashes or underscores.' : 'Add a channel to continue';
      return `${pendingChannels().length} ${pendingChannels().length === 1 ? 'channel' : 'channels'} selected`;
    }
    const lists = availableLists(draft).length;
    return lists ? `${lists} ${lists === 1 ? 'list' : 'lists'} · ${draft.columns.size} ${draft.columns.size === 1 ? 'column' : 'columns'}` : 'Keep at least one list';
  }

  function sync() {
    const last = step === STEPS.length - 1;
    $('prs-onboard-next').textContent = saving ? 'Saving…' : last ? (editing ? 'Save changes' : 'Open my board') : 'Continue';
    $('prs-onboard-next').disabled = saving || !valid(step);
    $('prs-onboard-back').hidden = step === 0;
    $('prs-onboard-back').disabled = saving;
    if (editing) $('prs-onboard-cancel').disabled = saving;
    $('prs-step-fields').disabled = saving;
    $('prs-setup-summary').textContent = summary();
    for (const button of form.querySelectorAll('[data-setup-step]')) {
      const index = Number(button.dataset.setupStep);
      button.disabled = saving || index > visited || (index > step && !valid(step));
      if (index === step) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
    }
    if (step === 1) {
      $('prs-channel-settings').hidden = !draft.useSlack;
      $('prs-channel-add').disabled = !channelNames(draft.channelInput).length || !valid(1);
      $('prs-onboard-channel').setAttribute('aria-invalid', String(!!draft.channelInput.trim() && !valid(1)));
    }
    if (last) $('prs-board-preview').innerHTML = preview([...draft.columns]);
  }

  function renderCatalog() {
    if (events.signal.aborted || step !== 0 || draft.all) return;
    const results = $('prs-onboard-results');
    const focused = results.contains(document.activeElement) ? document.activeElement.closest('label')?.dataset.focusKey : null;
    results.innerHTML = repoResults(catalog, draft, !!repoRequest);
    if (focused) [...results.querySelectorAll('label')].find(el => el.dataset.focusKey === focused)?.querySelector('input:enabled')?.focus({ preventScroll: true });
    $('prs-onboard-notice').innerHTML = repoNotice ? `<p class="prs-catalog-error">${esc(repoNotice)} <button type="button" id="prs-onboard-retry-repos" class="settings-btn-inline">Retry</button></p>` : '';
  }

  async function loadRepos(q = '', force = false) {
    repoRequest?.abort();
    const controller = new AbortController();
    repoRequest = controller;
    renderCatalog();
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (force) params.set('refresh', '1');
    try {
      const res = await fetch(`/api/prs/repos${params.size ? '?' + params : ''}`, { signal: controller.signal, cache: 'no-store' });
      const data = await res.json();
      if (controller !== repoRequest) return;
      if (!res.ok) throw new Error(data.error || 'Could not load repositories.');
      for (const { login } of data.orgs || []) catalog.orgs.set(login.toLowerCase(), login);
      for (const repo of data.repos || []) {
        catalog.repos.set(repo.toLowerCase(), repo);
        const owner = repo.split('/')[0];
        catalog.orgs.set(owner.toLowerCase(), owner);
      }
      repoNotice = data.error || '';
      if (!q) catalogLoaded = !repoNotice;
    } catch (error) {
      if (!controller.signal.aborted) repoNotice = error.message || 'Could not reach GitHub.';
    } finally {
      if (repoRequest === controller) {
        repoRequest = null;
        renderCatalog();
      }
    }
  }

  // Redraws the lists, keeping focus on the control it was on.
  function renderLayoutLists(focusKey) {
    const box = $('prs-layout-lists');
    if (!box) return;
    const key = focusKey || (box.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null);
    box.innerHTML = layoutListsHtml(draft, viewer);
    sync();
    if (key) ([...box.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === key) || box.querySelector('[data-list-new]'))?.focus({ preventScroll: true });
  }

  function setLists(next, focusKey) {
    draft.lists = next;
    $('prs-onboard-error').textContent = '';
    renderLayoutLists(focusKey);
  }

  function editFilters(id) {
    const entry = id ? draft.lists.find(item => item.id === id) : null;
    const narrows = !!entry && isDefault(id);
    let landing = '';
    openListEditor({
      heading: entry ? `Edit ${listName(entry)}` : 'New list',
      lead: narrows ? `${DEFAULT_LISTS[id].label} keeps its own rule. The filters you pick here narrow it.`
        : 'Your list shows every pull request Orc follows that matches all you pick.',
      entry: entry || {},
      rows: rows(),
      viewer,
      focus: entry ? 'filters' : 'name',
      count: count && (filters => count(entry ? filterList(draft.lists, id, filters) : [...draft.lists, { id: 'list-draft', name: 'Draft', filters }], id || 'list-draft')),
      save(made) {
        const name = made.name.trim();
        if (!name && !narrows) return 'Give the list a name.';
        if (!entry) {
          const added = addList(draft.lists, made);
          landing = `filters:${added.id}`;
          setLists(added.lists);
          return '';
        }
        let next = filterList(renameList(draft.lists, id, name), id, made.filters);
        if (typeof entry.description === 'string' || made.description.trim()) next = describeList(next, id, made.description);
        setLists(next);
        return '';
      },
      closed() {
        if (!form.isConnected) return;
        const key = landing || (id ? `filters:${id}` : 'new-list');
        ([...form.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === key) || form.querySelector('[data-list-new]'))?.focus();
      },
    });
  }

  function renderChannels() {
    $('prs-channels').innerHTML = draft.channels.map(name => `<li><span>#${esc(name)}</span><button type="button" data-remove-channel="${esc(name)}" aria-label="Remove #${esc(name)}">×</button></li>`).join('');
  }

  function show(index, focus = true) {
    step = index;
    visited = Math.max(visited, step);
    $('pr-manager-title').textContent = STEPS[step].title;
    $('prs-setup-hint').textContent = STEPS[step].hint;
    $('prs-onboard-error').textContent = '';
    $('prs-step-body').innerHTML = [repositoryStep, slackStep, layoutStep][step](draft, viewer);
    if (step === 0 && !draft.all) {
      renderCatalog();
      if (!catalogLoaded && !repoRequest) loadRepos();
    }
    if (step === 1) renderChannels();
    sync();
    if (focus) {
      $('pr-manager-title').focus({ preventScroll: true });
      view.scrollTop = 0;
    }
  }

  function addChannels() {
    if (!valid(1)) return;
    draft.channels = pendingChannels();
    draft.channelInput = '';
    $('prs-onboard-channel').value = '';
    renderChannels();
    sync();
    $('prs-onboard-channel').focus();
  }

  function go(index) {
    if (step === 1 && draft.useSlack && valid(1)) addChannels();
    show(index);
  }

  form.addEventListener('input', event => {
    if (event.target.id === 'prs-onboard-search') {
      draft.query = event.target.value;
      clearTimeout(repoTimer);
      renderCatalog();
      const q = draft.query.trim();
      if (q.length >= 2) repoTimer = setTimeout(() => loadRepos(q), 220);
    } else if (event.target.id === 'prs-onboard-channel') {
      draft.channelInput = event.target.value;
      sync();
    }
  });
  form.addEventListener('change', event => {
    const field = event.target;
    if (field.name === 'repo-mode') {
      draft.all = field.value === 'all';
      $('prs-onboard-picker').hidden = draft.all;
      if (!draft.all) {
        renderCatalog();
        if (!catalogLoaded && !repoRequest) loadRepos();
      }
    } else if (field.name === 'prs-onboard-org' || field.name === 'prs-onboard-repo') {
      const map = field.name === 'prs-onboard-org' ? draft.orgs : draft.repos;
      const key = field.value.toLowerCase();
      if (field.checked) map.set(key, field.value);
      else map.delete(key);
      if (field.checked && map === draft.orgs) {
        for (const repo of draft.repos.keys()) if (repo.startsWith(key + '/')) draft.repos.delete(repo);
      }
      renderCatalog();
    } else if (field.id === 'prs-onboard-slack') {
      draft.useSlack = event.detail.checked;
    } else if (field.name === 'list-name') {
      const id = field.closest('[data-list-id]').dataset.listId;
      const name = field.value.trim();
      const plain = isDefault(id) && name === DEFAULT_LISTS[id].label ? '' : name;
      setLists(renameList(draft.lists, id, plain));
      return;
    } else if (field.name === 'board-column') {
      if (field.checked) draft.columns.add(field.value);
      else draft.columns.delete(field.value);
    }
    $('prs-onboard-error').textContent = '';
    sync();
  });
  form.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled || saving) return;
    if (button.hasAttribute('data-setup-step')) go(Number(button.dataset.setupStep));
    else if (button.id === 'prs-onboard-cancel') cancel();
    else if (button.id === 'prs-onboard-back') go(step - 1);
    else if (button.id === 'prs-onboard-retry-repos') loadRepos(draft.query.trim(), true);
    else if (button.id === 'prs-channel-add') addChannels();
    else if (button.dataset.listFilters) editFilters(button.dataset.listFilters);
    else if (button.hasAttribute('data-list-new')) editFilters(null);
    else if (button.dataset.listRestore) setLists(addBackDefault(draft.lists, button.dataset.listRestore), `name:${button.dataset.listRestore}`);
    else if (button.dataset.listDelete) {
      const id = button.dataset.listDelete;
      const shown = availableLists(draft).map(entry => entry.id);
      const after = shown[shown.indexOf(id) + 1] || shown[shown.indexOf(id) - 1];
      setLists(deleteList(draft.lists, id), after ? `delete:${after}` : 'new-list');
    }
    else if (button.hasAttribute('data-remove-channel')) {
      draft.channels = draft.channels.filter(name => name !== button.dataset.removeChannel);
      renderChannels();
      sync();
      $('prs-onboard-channel').focus();
    }
  });
  form.addEventListener('keydown', event => {
    // A list's grip moves it with the arrow keys.
    const grip = event.target.closest?.('[data-grip]');
    const step = grip && { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (step) {
      event.preventDefault();
      const id = grip.closest('[data-list-id]').dataset.listId;
      setLists(stepList(draft.lists, id, step, availableLists(draft).map(entry => entry.id)), `grip:${id}`);
      return;
    }
    if (event.key !== 'Enter') return;
    if (event.target.name === 'list-name') {
      event.preventDefault();
      event.target.blur();
      return;
    }
    if (event.target.id === 'prs-onboard-search') event.preventDefault();
    if (event.target.id === 'prs-onboard-channel') {
      event.preventDefault();
      addChannels();
    }
  });
  bindDragReorder(form, '.prs-layout-list', {
    axis: 'y',
    handle: '[data-grip]',
    signal: events.signal,
    drop: (id, before) => setLists(placeBefore(draft.lists, id, before), `grip:${id}`),
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && editing && !saving && !document.querySelector('#prs-list-dialog[open]')) {
      event.preventDefault();
      cancel();
    }
  }, { signal: events.signal });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving || !valid(step)) return;
    if (step < STEPS.length - 1) return go(step + 1);
    const invalid = STEPS.findIndex((_, index) => !valid(index));
    if (invalid !== -1) return show(invalid);
    const payload = {
      mode: draft.all ? 'all' : 'selected', orgs: draft.all ? [] : [...draft.orgs.values()], repos: draft.all ? [] : [...draft.repos.values()],
      useSlack: draft.useSlack, slackChannels: draft.useSlack ? pendingChannels() : draft.channels,
      boardLists: draft.lists,
      columns: Object.keys(COLUMNS).filter(id => draft.columns.has(id)),
    };
    saving = true;
    $('prs-onboard-error').textContent = '';
    sync();
    try {
      const res = await fetch('/api/prs/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok || !data.onboardingComplete) throw new Error(data.error || 'Could not save your board settings.');
      if (!events.signal.aborted) saved(data);
    } catch (error) {
      if (events.signal.aborted) return;
      saving = false;
      $('prs-onboard-error').textContent = error.message || 'Could not save your board settings.';
      sync();
      $('prs-onboard-next').focus();
    }
  });

  show(0);
  return () => {
    events.abort();
    document.getElementById('prs-list-dialog')?.close?.();
    clearTimeout(repoTimer);
    repoRequest?.abort();
  };
}
