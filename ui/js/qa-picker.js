// Choosing what to QA: the runs and projects Orc lists, how a search or a
// pasted pull request link reads, and the listbox both choosers draw. The QA
// page (qa-page.js) has it in its switcher; a QA window of its own, which has
// no sidebar or page, opens it as a dialog (openQaPicker, Open another).
//
// A pick is one of:
//   { kind: 'main' }                             the project's main checkout (QA page only)
//   { kind: 'run', runId }                       that run's QA
//   { kind: 'session', runId }                   a session still open (QA page only)
//   { kind: 'fresh', runId }                     a fresh session Orc just made
//   { kind: 'review', hash }                     Review in Orc's setup page
//
// Built on GET /api/qa/browser and POST /api/qa/fresh (ui/qa_browser.py).

import { desktopWindowBridge } from './shortcuts.js';

const PULL_URL = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/i;
const PROJECT_KEY = 'orcQaFreshProject';
export const savedQaProject = () => stored(PROJECT_KEY);
export const saveQaProject = path => store(PROJECT_KEY, path);
const RECENT = 6;
const MATCHES = 40;
export const BROWSER_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><path d="M6 6.5h.01M8.5 6.5h.01"/></svg>';

const TOOLS = [
  ['browser', 'Browser', () => 'The app on main, in a browser tab'],
  ['terminal', 'Terminal', () => 'A sandboxed shell in the main checkout'],
  ['mcp', 'MCP', name => `Call ${name}’s MCP tools`],
  ['api', 'API', () => 'Send requests from its OpenAPI file'],
];

const escapeText = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function stored(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function store(key, value) {
  try { localStorage.setItem(key, value); } catch { /* this browser only */ }
}

// Where a run's QA opens. Orc.app and a local browser open QA inside Orc.
// A phone or browser that reaches Orc from another machine, and a linked
// laptop's window (whose QA page is the other laptop's, which Orc.app's own
// QA pane can't load), open it in this tab instead: a popup on a phone added
// to the Home Screen leaves the app for Safari. Each such device can choose
// a window of its own, and remembers that choice. The desktop app cannot: it
// would send that window to the person's browser.
const OWN_WINDOW_KEY = 'orcQaOwnWindow';
export const qaOpensInPlaceByDefault = () => Boolean(window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW);
export const qaCanChooseOwnWindow = () => qaOpensInPlaceByDefault() && !desktopWindowBridge();
export const qaOwnWindow = () => !qaOpensInPlaceByDefault() || (qaCanChooseOwnWindow() && stored(OWN_WINDOW_KEY) === '1');
export const setQaOwnWindow = on => store(OWN_WINDOW_KEY, on ? '1' : '0');

export function pullRequestKey(text) {
  const match = PULL_URL.exec(String(text || '').trim());
  return match ? { owner: match[1], repo: match[2], number: match[3], key: `${match[1]}/${match[2]}#${match[3]}`.toLowerCase() } : null;
}

// The word a run's state reads as in the list, close to the sidebar's.
export function statusWord(run) {
  if (run.kind === 'qa' && run.status === 'complete') return 'QA finished';
  return {
    running: 'Working', 'awaiting-gate': 'Needs you', 'needs-input': 'Needs you', merging: 'Merging',
    'merging-to-parent': 'Merging', complete: 'Done', merged: 'Merged', failed: 'Failed', paused: 'Paused',
  }[run.status] || '';
}

export const stepsWord = steps => (steps ? `${steps} step${steps === 1 ? '' : 's'}` : 'No steps yet');

function highlight(text, query) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return escapeText(text);
  return escapeText(text.slice(0, at)) + '<mark>' + escapeText(text.slice(at, at + query.length)) + '</mark>' + escapeText(text.slice(at + query.length));
}

function runMeta(run) {
  return [run.project, stepsWord(run.steps), statusWord(run)].filter(Boolean).map(escapeText).join(' · ');
}

// What the list shows for `query`: groups of options, each option a label,
// a line under or beside it, and what choosing it does.
export function pickerGroups(data, query, { project, pullRequests, pullDetail } = {}) {
  const runs = data?.runs || [];
  const pull = pullRequestKey(query);
  if (pull) {
    const same = run => pullRequestKey(run.pr)?.key === pull.key;
    // A review, or the QA run Review in Orc started, is of someone's pull request.
    const mine = runs.find(run => same(run) && run.kind === 'run');
    const review = runs.find(run => same(run) && run.kind !== 'run');
    if (mine || review) {
      const run = mine || review;
      return {
        hint: '↵ open in the QA browser · esc close',
        groups: [{ label: mine ? 'Your run' : 'Your review', options: [{ row: true, label: escapeText(run.title), desc: runMeta(run), pick: { kind: 'run', runId: run.id } }],
          note: mine ? 'This pull request is yours, so Orc opens its run rather than a review.' : 'Orc opens the review you already started.' }],
      };
    }
    const name = `${pull.owner}/${pull.repo}#${pull.number}`;
    if (!pullRequests) {
      return { hint: 'esc close', groups: [{ label: 'Pull request', options: [], note: 'Turn on the Pull requests plugin in Settings to review it in Orc.' }] };
    }
    const title = pullDetail?.title ? `: ${pullDetail.title}` : '';
    const by = pullDetail?.author ? `by ${escapeText(pullDetail.author)} · ` : '';
    return {
      hint: '↵ start the review in Orc · esc close',
      groups: [
        { label: 'Pull request', options: [{ row: true, wrap: true, label: escapeText(`Review ${name}${title}`),
          desc: `${by}Checks it out, starts its app and writes the QA steps from its description`,
          pick: { kind: 'review', hash: `prs/${[pull.owner, pull.repo, pull.number].map(encodeURIComponent).join('/')}/review` } }] },
        { label: 'Runs', options: [], note: 'None of your runs has this pull request.' },
      ],
    };
  }
  const q = query.trim().toLowerCase();
  const projects = data?.projects || [];
  const chosen = projects.find(item => item.path === project) || projects[0] || null;
  const fresh = chosen
    ? TOOLS.map(([tool, label, desc]) => ({ label, desc: escapeText(desc(chosen.name)), pick: { kind: 'fresh', project: chosen.path, tool } }))
    : [];
  if (!q) {
    return {
      hint: '↑↓ navigate · ↵ open in the QA browser · esc close',
      groups: [
        { label: 'Start fresh', projects: true, options: fresh, note: chosen ? '' : 'Add a project in Settings to start a fresh session.' },
        { label: 'Recent runs', options: runs.slice(0, RECENT).map(run => ({ row: true, label: escapeText(run.title), desc: runMeta(run), pick: { kind: 'run', runId: run.id } })),
          note: runs.length ? '' : 'No runs to QA yet.' },
      ],
    };
  }
  const matches = runs.filter(run => `${run.title} ${run.project || ''}`.toLowerCase().includes(q)).slice(0, MATCHES);
  return {
    hint: '↑↓ navigate · ↵ open in the QA browser · esc close',
    groups: [
      { label: 'Runs', options: matches.map(run => ({ row: true, label: highlight(run.title, q), desc: runMeta(run), pick: { kind: 'run', runId: run.id } })),
        note: matches.length ? '' : 'No runs match.' },
      { label: 'Start fresh', options: [], note: 'Clear the search to start a fresh session.' },
    ],
  };
}

// The QA page's switcher: the main checkout, what is open now, then recent
// runs. A search and a pull request link read as they do in the picker.
export function switcherGroups(data, query, { project, target = null, session = null, pullRequests, pullDetail } = {}) {
  const q = query.trim().toLowerCase();
  const main = project ? { label: '', options: [{ row: true, label: 'Main checkout', desc: escapeText(project.name), checked: !target, pick: { kind: 'main' } }] } : null;
  if (q) {
    const { groups } = pickerGroups(data, query, { pullRequests, pullDetail });
    if (pullRequestKey(query)) return { groups };
    return { groups: [...(main && 'main checkout'.includes(q) ? [main] : []), groups[0]] };
  }
  const open = (data?.running || []).map(item => ({
    row: true, label: escapeText(item.title), checked: item.id === target,
    desc: [item.project, item.url?.replace(/^https?:\/\//, ''), item.steps ? stepsWord(item.steps) : ''].filter(Boolean).map(escapeText).join(' · '),
    pick: { kind: 'run', runId: item.id },
  }));
  if (session?.temporary && !open.some(option => option.pick.runId === session.runId)) open.unshift({ row: true, label: escapeText(session.title || session.runId), desc: 'Fresh session', pick: { kind: 'session', runId: session.runId } });
  const shown = new Set((data?.running || []).map(item => item.id));
  const recent = (data?.runs || []).filter(run => !shown.has(run.id)).slice(0, RECENT)
    .map(run => ({ row: true, label: escapeText(run.title), desc: runMeta(run), checked: run.id === target, pick: { kind: 'run', runId: run.id } }));
  return { groups: [main, open.length && { label: 'Open now', options: open },
    { label: 'Recent runs', options: recent, note: recent.length || open.length ? '' : 'No runs to QA yet.' }].filter(Boolean) };
}

// Runs whose QA steps wait for someone: built, not merged, and not a QA run
// that has finished.
export function readyToTest(runs, limit = 5) {
  return (runs || []).filter(run => run.steps && (run.status === 'awaiting-gate' || (run.status === 'complete' && run.kind !== 'qa'))).slice(0, limit);
}

function pullRequestsOn() {
  return (window.ORC_APP_PLUGINS?.plugins || []).some(
    plugin => plugin.id === 'pull-requests' && plugin.enabled && plugin.state === 'enabled' && !plugin.error);
}

export async function startFresh(project, tool) {
  const response = await fetch('/api/qa/fresh', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project, tool }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.runId) throw new Error(result.error || 'Orc couldn’t start the QA session.');
  return result.runId;
}

// The projects, runs and running apps to choose from.
export async function fetchQaBrowser() {
  const response = await fetch('/api/qa/browser', { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Orc couldn’t list the runs.');
  return { projects: body.projects || [], runs: body.runs || [], running: body.running || [] };
}

// A search field over a listbox. `view(query, { pullRequests, pullDetail })`
// returns the groups to show, or a string to say instead while there are none.
// `head(group)` adds to a group's heading, and `onRender(view)` hears each draw.
export function mountPickerList({ input, list, view, onChoose, head = () => '', onRender = () => {} }) {
  const details = new Map();
  let options = [];
  let active = 0;

  function mark() {
    list.querySelectorAll('[role="option"]').forEach(node => {
      const on = Number(node.dataset.index) === active;
      node.setAttribute('aria-selected', String(on));
      node.classList.toggle('is-active', on);
      if (on) node.scrollIntoView({ block: 'nearest' });
    });
    if (options.length) input.setAttribute('aria-activedescendant', `${list.id}-opt-${active}`);
    else input.removeAttribute('aria-activedescendant');
  }

  function render() {
    const pull = pullRequestKey(input.value);
    const shown = view(input.value, { pullRequests: pullRequestsOn(), pullDetail: pull ? details.get(pull.key) : null });
    options = [];
    list.innerHTML = typeof shown === 'string'
      ? `<p class="qa-pick-note">${escapeText(shown)}</p>`
      : shown.groups.map((group, groupIndex) => {
        const id = `${list.id}-group-${groupIndex}`;
        const rows = group.options.map(option => {
          const index = options.push(option) - 1;
          return `<div class="qa-pick-opt${option.row ? ' is-run' : ''}${option.wrap ? ' is-wrap' : ''}" role="option" id="${list.id}-opt-${index}" data-index="${index}" aria-selected="false"${option.checked ? ' aria-current="true"' : ''}><span class="qa-pick-label">${option.label}</span><span class="qa-pick-desc">${option.desc}</span></div>`;
        }).join('');
        return `<div role="group"${group.label ? ` aria-labelledby="${id}"` : ''}>${group.label ? `<div class="qa-pick-group" id="${id}"><span>${escapeText(group.label)}</span>${head(group)}</div>` : ''}${rows}${group.note ? `<p class="qa-pick-note">${escapeText(group.note)}</p>` : ''}</div>`;
      }).join('');
    active = Math.min(active, Math.max(options.length - 1, 0));
    mark();
    onRender(shown);
    if (pull && typeof shown !== 'string' && pullRequestsOn() && !details.has(pull.key) && !shown.groups[0].label.startsWith('Your')) {
      details.set(pull.key, null);
      fetch(`/api/prs/pr?url=${encodeURIComponent(`https://github.com/${pull.owner}/${pull.repo}/pull/${pull.number}`)}`, { cache: 'no-store' })
        .then(response => (response.ok ? response.json() : null))
        .then(detail => {
          if (!detail) return;
          details.set(pull.key, { title: detail.title, author: detail.author?.login || detail.author });
          if (list.isConnected && pullRequestKey(input.value)?.key === pull.key) render();
        }).catch(() => {});
    }
  }

  input.addEventListener('input', () => { active = 0; render(); });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!options.length) return;
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      mark();
    } else if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      if (options[active]) onChoose(options[active].pick);
    }
  });
  list.addEventListener('mousemove', event => {
    const row = event.target.closest('[role="option"]');
    if (!row || Number(row.dataset.index) === active) return;
    active = Number(row.dataset.index);
    mark();
  });
  list.addEventListener('click', event => {
    const row = event.target.closest('[role="option"]');
    if (row) onChoose(options[Number(row.dataset.index)].pick);
  });
  return { render };
}

export const pickerFieldHtml = (listId, label, icon = BROWSER_ICON) => `<div class="qa-pick-field">${icon}
    <input type="text" role="combobox" aria-expanded="true" aria-controls="${listId}" aria-autocomplete="list"
      aria-label="${label}" placeholder="${label}" autocomplete="off" spellcheck="false">
  </div>
  <div class="qa-pick-body" id="${listId}" role="listbox" aria-label="Choices"></div>`;

export const SEARCH_LABEL = 'Search runs, or paste a pull request link';

let openPicker = null;

// Opens the picker over a QA window of its own. `onToggle` hears each time it
// opens, changes size or closes: the window hides Orc.app's native browser,
// which would sit above it, while it is open. Returns a function that closes it.
const DESIGN_SYSTEM = '/vendor/orc-ds.min.js';

export function openQaPicker({ onPick, onToggle = () => {} } = {}) {
  if (openPicker) {
    openPicker.focus();
    return openPicker.close;
  }
  // The QA window does not load the design system's elements; the project menu needs <orc-select>.
  if (!customElements.get('orc-select')) import(DESIGN_SYSTEM);
  const dialog = document.createElement('dialog');
  dialog.className = 'qa-pick';
  dialog.setAttribute('aria-label', 'Open QA browser');
  dialog.innerHTML = `${pickerFieldHtml('qa-pick-list', SEARCH_LABEL)}
    <p class="qa-pick-error" role="alert" hidden></p>
    <div class="qa-pick-hints"></div>`;
  const input = dialog.querySelector('input');
  const list = dialog.querySelector('.qa-pick-body');
  const error = dialog.querySelector('.qa-pick-error');
  const hints = dialog.querySelector('.qa-pick-hints');
  let data = null;
  let loadError = '';
  let project = savedQaProject();
  let busy = false;

  function projectMenu(group) {
    if (!group.projects || !data.projects.length) return '';
    if (data.projects.length === 1) return `<span class="qa-pick-project-name">${escapeText(data.projects[0].name)}</span>`;
    const chosen = data.projects.find(item => item.path === project) || data.projects[0];
    return `<orc-select class="qa-pick-project" size="compact" aria-label="Project for a fresh session">${data.projects.map(item => `<option value="${escapeText(item.path)}"${item === chosen ? ' selected' : ''}>${escapeText(item.name)}</option>`).join('')}</orc-select>`;
  }

  const { render } = mountPickerList({
    input, list, head: projectMenu, onChoose: choose,
    view: (query, pull) => (data ? pickerGroups(data, query, { project, ...pull }) : loadError || 'Loading runs…'),
    onRender: view => {
      hints.textContent = view.hint || 'esc close';
      if (dialog.isConnected) onToggle(true);
    },
  });

  async function choose(pick) {
    if (busy) return;
    if (pick.kind !== 'fresh') {
      close();
      onPick(pick);
      return;
    }
    busy = true;
    error.hidden = true;
    dialog.setAttribute('aria-busy', 'true');
    try {
      const runId = await startFresh(pick.project, pick.tool);
      close();
      onPick({ kind: 'fresh', runId });
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      busy = false;
      dialog.removeAttribute('aria-busy');
    }
  }

  function close() {
    if (!dialog.isConnected) return;
    if (dialog.open) dialog.close();
    dialog.remove();
    openPicker = null;
    onToggle(false);
  }

  input.addEventListener('input', () => { error.hidden = true; });
  list.addEventListener('change', event => {
    if (!event.target.matches('.qa-pick-project')) return;
    project = event.target.value;
    saveQaProject(project);
    render();
    list.querySelector('.qa-pick-project')?.shadowRoot?.querySelector('button')?.focus({ preventScroll: true });
  });
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  // A press on the scrim, outside the panel, closes it.
  dialog.addEventListener('pointerdown', event => { if (event.target === dialog) close(); });

  document.body.append(dialog);
  dialog.showModal();
  input.focus();
  openPicker = { close, focus: () => input.focus() };
  render();
  fetchQaBrowser()
    .then(body => { data = body; })
    .catch(failure => { loadError = failure.message; })
    .finally(() => { if (dialog.isConnected) render(); });
  return close;
}
