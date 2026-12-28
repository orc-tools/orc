// The QA page (#qa, #qa/<run-id>): what to test, beside the runs list. The
// address holds the target, a project's main checkout or one run. The page is
// a mode of project home's #new-view (`data-qa`), so every theme's scene and
// every view that hides home work on it as they are; ui/qa-page.css hides the
// composer, whose draft stays.
//
// The four tools open the target's QA with that tab. Below them the main
// checkout lists the runs ready to test, and a run lists its QA steps
// (GET /api/runs/<id>/qa/summary, which does not start its app).

import { $, esc, runById, setSidebarOpen, toast } from './core.js';
import { CLOSE_ICON } from './toast.js';
import { openQaWindow, reserveQaWindow } from './qa-launch.js';
import {
  BROWSER_ICON, fetchQaBrowser, mountPickerList, pickerFieldHtml, readyToTest, savedQaProject, saveQaProject,
  SEARCH_LABEL, startFresh, statusWord, stepsWord, switcherGroups,
} from './qa-picker.js';

const icon = (paths, size = 18, width = 1.6) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const SCREEN = '<rect x="3" y="4" width="18" height="16" rx="2"/>';
const SEARCH_ICON = icon('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>', 15, 1.8);
const CHEVRON = icon('<path d="m6 9 6 6 6-6"/>', 12, 2);

// Each tool, and its line on the main checkout and on a run.
const TOOL_CARDS = [
  ['browser', 'Browser', 'The app, in a tab', 'This run’s app', icon(`${SCREEN}<path d="M3 9h18"/><path d="M6 6.5h.01M8.5 6.5h.01"/>`)],
  ['terminal', 'Terminal', 'A sandboxed shell', 'A shell in its worktree', icon(`${SCREEN}<path d="m7 9 3 3-3 3"/><path d="M13 15h4"/>`)],
  ['mcp', 'MCP', 'Call its tools', 'Call its tools', icon('<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>')],
  ['api', 'API', 'Send it requests', 'Send it requests', icon('<path d="M4 8h15l-3.5-3.5"/><path d="M20 16H5l3.5 3.5"/>')],
];

const page = {
  home: null, shown: false, target: null,
  data: null, loadError: '',
  // The target the newest list of runs was fetched for, so a run the last
  // list lacked is looked up before the page says Orc can't test it.
  listedFor: undefined,
  steps: null, stepsError: '', stepsFor: null,
  // The tool a fresh session is starting with, on the main checkout.
  busy: '', error: '',
  // The control a session was opened from, which has the focus on return.
  opener: null,
};
let loads = 0;
let panel = null;

const liveSession = () => window.orcQaHost?.session?.() || null;
const covered = () => document.documentElement.hasAttribute('data-qa-open');
const targetRun = () => page.data?.runs.find(run => run.id === page.target) || null;

// The project whose main checkout the page offers: a run's own, else the one
// chosen last, else the first.
function mainProject() {
  const projects = page.data?.projects || [];
  const own = targetRun()?.projectPath;
  return projects.find(item => item.path === own) || projects.find(item => item.path === savedQaProject()) || projects[0] || null;
}

const verdictOf = step => step.result?.verdict;

// The step the primary button goes to: where a session still open is, else
// the first without a verdict.
function nextStep() {
  const steps = page.steps || [];
  const session = liveSession();
  const open = session?.runId === page.target && steps.find(step => step.id === session.stepId);
  return (open && !verdictOf(open) && open) || steps.find(step => !verdictOf(step)) || null;
}

// ---- Drawing ----

function titleHtml() {
  const project = mainProject();
  const name = targetRun()?.project || project?.name;
  if (!name) return page.data ? 'What should we test?' : '';
  return `What should we test in ${page.data.projects.length > 1
    ? `<button type="button" class="nc-project-switch" data-qa-open="project" title="Switch project" aria-haspopup="dialog" aria-expanded="false" translate="no"><span>${esc(name)}</span></button>`
    : `<span translate="no">${esc(name)}</span>`}?`;
}

function toolsHtml() {
  const run = page.target !== null;
  const busy = run ? '' : page.busy;
  const off = busy || !page.data || (run ? !targetRun() : !mainProject());
  return `<div class="qa-home-tools" role="group" aria-label="Open">${TOOL_CARDS.map(([tool, name, onMain, onRun, svg]) =>
    `<button type="button" class="qa-home-tool" data-qa-tool="${tool}"${off ? ' disabled' : ''}>${svg}<b>${name}</b><small>${busy === tool ? 'Opening…' : run ? onRun : onMain}</small></button>`).join('')}</div>`;
}

function rowHtml({ attrs, number = '', title, meta, next = false }) {
  return `<li><button type="button" class="qa-home-row${next ? ' is-next' : ''}" ${attrs}>${number && `<span class="qa-home-number">${esc(number)}</span>`}<span class="qa-home-row-title">${esc(title)}</span><span class="qa-home-row-meta">${meta}</span></button></li>`;
}

const listHtml = (heading, rows) => `<div class="qa-home-under"><header><h3>${heading}</h3></header><ul>${rows.join('')}</ul></div>`;
const noteHtml = (text, action, attr, alert = false) => `<div class="qa-home-note"${alert ? ' role="alert"' : ''}><p>${esc(text)}</p><orc-button class="qa-home-go" size="compact" ${attr}>${action}</orc-button></div>`;

function mainHtml() {
  const session = liveSession();
  const ready = readyToTest(page.data.runs);
  const open = session ? listHtml('Open now', [rowHtml({
    attrs: `data-qa-session="${esc(session.runId)}"`, title: session.title || session.runId,
    meta: session.temporary ? 'Fresh session' : session.stepNumber && session.total ? `Step ${esc(String(session.stepNumber))} of ${esc(String(session.total))}` : 'QA session',
  })]) : '';
  if (!page.data.projects.length) return `${open}<p class="qa-home-note">Add a project in <a href="#settings/projects">Settings</a> to test its main checkout.</p>`;
  if (!ready.length) return open;
  return open + listHtml('Ready to test', ready.map(run => {
    const word = statusWord(run);
    return rowHtml({
      attrs: `data-qa-run="${esc(run.id)}"`, title: run.title,
      meta: [esc(run.project), stepsWord(run.steps), word === 'Needs you' ? `<span class="is-gate">${word}</span>` : word].filter(Boolean).join(' · '),
    });
  }));
}

function runHtml() {
  if (!targetRun()) {
    return noteHtml('Orc can’t test this run here. It may be a plan, a question or a cancelled run, or its project is not on this computer.', 'Test the main checkout', 'data-qa-main');
  }
  if (page.stepsError) return noteHtml(page.stepsError, 'Try again', 'data-qa-retry', true);
  if (!page.steps) return null;
  if (!page.steps.length) return '<p class="qa-home-note">This run has no QA steps. Open a tool to test it yourself.</p>';
  const count = verdict => page.steps.filter(step => verdictOf(step) === verdict).length;
  const passed = count('pass');
  const failed = count('fail');
  const next = nextStep();
  const started = passed + failed > 0 || liveSession()?.runId === page.target;
  const go = !next ? 'Open QA' : started ? `Continue at step ${esc(String(next.number))}` : 'Start QA';
  const tally = [passed && `${passed} passed`, failed && `${failed} failed`].filter(Boolean).map(text => ` · ${text}`).join('');
  const words = { pass: '<span class="is-pass">Passed</span>', fail: '<span class="is-fail">Failed</span>' };
  return `<div class="qa-home-under"><header><h3>${page.steps.length} QA step${page.steps.length === 1 ? '' : 's'}</h3><span>${tally}</span>
    <orc-button class="qa-home-go" size="compact" data-qa-go>${go}</orc-button></header>
    <ul>${page.steps.map(step => rowHtml({
      attrs: `data-qa-step="${esc(step.id)}"`, number: String(step.number), title: step.title, next: step === next,
      meta: words[verdictOf(step)] || (step === next ? 'Next' : ''),
    })).join('')}</ul></div>`;
}

const needsList = () => !page.data || (page.target !== null && !targetRun() && page.listedFor !== page.target);

// null means still loading. An empty list on main is a settled result ('').
function bodyHtml() {
  if (needsList()) return page.loadError ? noteHtml(page.loadError, 'Try again', 'data-qa-retry', true) : null;
  return page.target === null ? mainHtml() : runHtml();
}

// Drawing again keeps the focus on the control it was on.
function focusSelector(node) {
  const attribute = [...node.attributes].find(({ name }) => name.startsWith('data-qa-'));
  return attribute ? `[${attribute.name}="${CSS.escape(attribute.value)}"]` : null;
}

function render() {
  const { home } = page;
  const active = document.activeElement;
  const held = home.contains(active) ? focusSelector(active) : null;
  const run = page.target === null ? null : targetRun();
  const name = page.target === null ? 'Main checkout' : run?.title || runById(page.target)?.meta?.title || page.target;
  home.querySelector('.qa-home-target').innerHTML = `<button type="button" class="qa-home-pill" data-qa-open="target" aria-haspopup="dialog" aria-expanded="false">${BROWSER_ICON} Testing <strong>${esc(name)}</strong>${CHEVRON}</button>`;
  home.querySelector('.nc-title').innerHTML = titleHtml();
  // The hint belongs below the results, never below a temporary loading note.
  const body = bodyHtml();
  home.querySelector('.qa-home-hint').hidden = body === null;
  const loading = page.data ? `<p class="qa-home-note">${run ? 'Loading the QA steps…' : 'Loading this run…'}</p>` : '';
  const box = home.querySelector('.qa-home-box');
  box.setAttribute('aria-busy', String(Boolean(page.busy) && page.target === null));
  box.innerHTML = `${toolsHtml()}${page.error ? `<p class="qa-home-error" role="alert">${esc(page.error)}</p>` : ''}${body ?? loading}`;
  if (panel) triggerOf(panel.kind)?.setAttribute('aria-expanded', 'true');
  if (held) home.querySelector(held)?.focus({ preventScroll: true });
}

// ---- Data ----

async function loadSteps(mine, focusSteps) {
  const id = page.target;
  if (id === null || !targetRun()) return;
  try {
    const response = await fetch(`/api/runs/${encodeURIComponent(id)}/qa/summary`, { cache: 'no-store' });
    const body = await response.json().catch(() => ({}));
    if (mine !== loads) return;
    if (!response.ok) throw new Error(body.error || 'Orc couldn’t load this run’s QA steps.');
    Object.assign(page, { steps: body.steps || [], stepsError: '' });
  } catch (failure) {
    if (mine !== loads) return;
    // Steps already on the page are better than an error in their place.
    if (!page.steps) page.stepsError = failure.message;
  }
  render();
  // After choosing a run, reach Start or Continue even below the fold. Don't
  // pull focus back from someone already using a tool or another search.
  if (focusSteps && document.activeElement === triggerOf('target')) page.home.querySelector('[data-qa-go]')?.focus();
}

// Only the newest load paints: a slow answer for a run left behind is dropped.
async function load(focusSteps = false) {
  const mine = ++loads;
  if (page.stepsFor !== page.target) Object.assign(page, { loadError: '', steps: null, stepsError: '', stepsFor: page.target });
  render();
  const known = targetRun();
  if (known) loadSteps(mine, focusSteps);
  try {
    const data = await fetchQaBrowser();
    if (mine !== loads) return;
    Object.assign(page, { data, loadError: '', listedFor: page.target });
  } catch (failure) {
    if (mine !== loads) return;
    if (needsList()) page.loadError = failure.message;
  }
  render();
  panel?.render();
  if (!known) loadSteps(mine, focusSteps);
}

// ---- Opening ----

function go(hash) {
  closePanel({ refocus: true });
  if (location.hash.slice(1) !== hash) location.hash = hash;
  else load();
}
const runHash = id => `qa/${encodeURIComponent(id)}`;

async function openTool(tool) {
  if (page.target !== null) {
    openQaWindow(page.target, null, null, tool);
    return;
  }
  if (page.busy) return;
  const project = mainProject();
  const reserved = reserveQaWindow();
  Object.assign(page, { busy: tool, error: '' });
  render();
  try {
    const runId = await startFresh(project.path, tool);
    if (reserved || (page.shown && page.target === null)) openQaWindow(runId, reserved);
    // Someone who went elsewhere meanwhile is offered the session, not pulled into it.
    else toast(`The fresh session on ${project.name} is ready.`, { actions: [{ label: 'Open', onClick: () => openQaWindow(runId) }] });
  } catch (failure) {
    reserved?.close();
    page.error = failure.message;
  }
  page.busy = '';
  render();
  // The button pressed was disabled while it worked, which dropped the focus.
  if (page.error && page.shown && document.activeElement === document.body) {
    page.home.querySelector(`[data-qa-tool="${tool}"]`)?.focus({ preventScroll: true });
  }
}

function openRunQa() {
  const next = nextStep();
  // A session still open resumes where it was left.
  const resume = liveSession()?.runId === page.target;
  openQaWindow(page.target, null, resume || !page.steps.some(verdictOf) ? null : next?.id || null);
}

function onClick(event) {
  const button = event.target.closest('button, orc-button');
  if (!button) return;
  const { qaOpen, qaTool, qaRun, qaStep, qaSession } = button.dataset;
  page.opener = focusSelector(button);
  if (qaOpen) togglePanel(qaOpen, { touch: event.detail && matchMedia('(pointer: coarse)').matches });
  else if (qaTool) openTool(qaTool);
  else if (qaRun) go(runHash(qaRun));
  else if (qaStep) openQaWindow(page.target, null, qaStep);
  else if (qaSession) openQaWindow(qaSession);
  else if ('qaGo' in button.dataset) openRunQa();
  else if ('qaMain' in button.dataset) go('qa');
  else if ('qaRetry' in button.dataset) {
    Object.assign(page, { loadError: '', stepsError: '' });
    load();
  }
}

// ---- The switcher ----

const triggerOf = kind => page.home.querySelector(`[data-qa-open="${kind}"]`);

function projectView(query) {
  const q = query.trim().toLowerCase();
  const chosen = mainProject();
  const options = page.data.projects.filter(item => `${item.name} ${item.path}`.toLowerCase().includes(q))
    .map(item => ({ row: true, label: esc(item.name), desc: esc(item.path), checked: item === chosen, pick: { kind: 'project', path: item.path } }));
  return { groups: [{ label: '', options, note: options.length ? '' : 'No projects match.' }] };
}

function choose(pick) {
  if (pick.kind === 'run') return go(runHash(pick.runId));
  if (pick.kind === 'review') return go(pick.hash);
  if (pick.kind === 'session') {
    closePanel({ refocus: true });
    return openQaWindow(pick.runId);
  }
  saveQaProject(pick.kind === 'project' ? pick.path : mainProject().path);
  return go('qa');
}

// The panel sits on the page body, under its trigger. WebKit on older macOS
// has no anchor positioning, so it is placed from the trigger's rectangle.
function place() {
  const box = triggerOf(panel.kind)?.getBoundingClientRect();
  if (!box) return;
  // The keyboard can pan the visible area independently of resizing it.
  const { offsetTop = 0, offsetLeft = 0, height = innerHeight, width = innerWidth } = window.visualViewport || {};
  const panelWidth = Math.min(440, width - 16);
  const top = Math.max(offsetTop + 8, Math.min(box.bottom + 6, offsetTop + height - 260));
  const left = Math.max(offsetLeft + 8, Math.min(offsetLeft + width - panelWidth - 8, box.left + (box.width - panelWidth) / 2));
  Object.assign(panel.node.style, {
    width: `${panelWidth}px`, top: `${top}px`, left: `${left}px`, maxHeight: `${Math.min(480, offsetTop + height - top - 8)}px`,
  });
}

function closePanel({ refocus = false } = {}) {
  if (!panel) return;
  const { kind, node, stop, returnTo } = panel;
  panel = null;
  stop.abort();
  node.remove();
  const trigger = triggerOf(kind);
  trigger?.setAttribute('aria-expanded', 'false');
  if (refocus) ((returnTo && page.home.querySelector(returnTo)) || trigger)?.focus();
}

function togglePanel(kind, { text = '', touch = false } = {}) {
  const same = panel?.kind === kind;
  closePanel({ refocus: same });
  if (same) return;
  const target = kind === 'target';
  const node = document.createElement('div');
  node.className = 'qa-home-switch';
  node.tabIndex = -1;
  node.setAttribute('role', 'dialog');
  node.setAttribute('aria-label', target ? 'Choose what to test' : 'Switch project');
  node.innerHTML = pickerFieldHtml('qa-home-switch-list', target ? SEARCH_LABEL : 'Search projects', SEARCH_ICON);
  const input = node.querySelector('input');
  if (target) input.placeholder = 'Search runs or paste a link';
  input.insertAdjacentHTML('afterend', `<button type="button" class="qa-home-close" aria-label="Close">${CLOSE_ICON}</button>`);
  const close = node.querySelector('.qa-home-close');
  close.addEventListener('click', () => closePanel({ refocus: true }));
  const list = mountPickerList({
    input, list: node.querySelector('[role="listbox"]'), onChoose: choose,
    view: (query, pull) => {
      if (!page.data) return page.loadError || 'Loading runs…';
      return target
        ? switcherGroups(page.data, query, { project: mainProject(), target: page.target, session: liveSession(), ...pull })
        : projectView(query);
    },
  });
  const stop = new AbortController();
  const { signal } = stop;
  panel = { kind, node, stop, render: list.render, returnTo: text && focusSelector(document.activeElement) };
  document.body.append(node);
  triggerOf(kind)?.setAttribute('aria-expanded', 'true');
  input.value = text;
  list.render();
  place();
  // A tap can pick a recent run or project without bringing up the keyboard.
  (touch ? node : input).focus({ preventScroll: true });
  node.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePanel({ refocus: true });
    } else if (event.key === 'Tab') {
      const last = close.offsetWidth ? close : input;
      if (event.shiftKey ? event.target !== close : event.target === last) closePanel({ refocus: true });
    }
  }, { signal });
  // WebKit repeats the last tap's mousemove as the list slides under it.
  // Only a moving pointer should replace the keyboard selection.
  let mouseX, mouseY;
  node.addEventListener('mousemove', event => {
    if (event.clientX === mouseX && event.clientY === mouseY) event.stopPropagation();
    mouseX = event.clientX;
    mouseY = event.clientY;
  }, { capture: true, signal });
  const outside = event => {
    if (!node.contains(event.target) && !triggerOf(kind)?.contains(event.target)) closePanel();
  };
  document.addEventListener('pointerdown', outside, { capture: true, signal });
  document.addEventListener('focusin', outside, { signal });
  const resize = () => {
    place();
    // The keyboard can shrink the list after an arrow key has selected a row.
    if (document.activeElement === input) node.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  };
  window.addEventListener('resize', resize, { signal });
  window.visualViewport?.addEventListener('resize', resize, { signal });
  window.visualViewport?.addEventListener('scroll', place, { signal });
  page.home.parentElement.addEventListener('scroll', place, { signal, passive: true });
}

// ---- Typing on the page ----

// Typing or pasting with no field focused goes to the switcher's search.
function takesTyping(event) {
  const at = document.activeElement;
  return page.shown && !panel && !event.defaultPrevented && !covered()
    && (!at || at === document.body || page.home.contains(at))
    && !document.querySelector('dialog[open], orc-dialog[open], orc-menu[open]');
}

document.addEventListener('keydown', event => {
  if (event.key.length !== 1 || event.key === ' ' || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !takesTyping(event)) return;
  event.preventDefault();
  togglePanel('target', { text: event.key });
});
document.addEventListener('paste', event => {
  if (!takesTyping(event)) return;
  const text = event.clipboardData?.getData('text/plain').trim().split('\n')[0].slice(0, 500);
  if (!text) return;
  event.preventDefault();
  togglePanel('target', { text });
});

// A verdict given in the session, or an app started since, shows on return.
window.addEventListener('orc:qa-visibility', event => {
  if (!page.shown) return;
  if (event.detail?.open) {
    closePanel();
    return;
  }
  load();
  // Drawing replaced the control the session was opened from.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!page.shown || covered()) return;
    // The hidden session's button can still count as focused for a moment.
    const at = document.activeElement;
    if (at !== document.body && !at?.closest('#qa-shell-host')) return;
    ((page.opener && page.home.querySelector(page.opener)) || triggerOf('target')).focus();
  }));
});
window.addEventListener('focus', () => { if (page.shown && !covered()) load(); });

// ---- Showing ----

// `target` is a run id, or null for the main checkout. `focus` moves the focus
// to the page, as opening any other view does.
export function showQaPage(target, { focus = false } = {}) {
  const arriving = !page.shown;
  if (!page.home) {
    page.home = document.createElement('div');
    page.home.id = 'qa-home';
    page.home.className = 'qa-home';
    page.home.innerHTML = `<div class="qa-home-target"></div>
      <h2 class="nc-title" tabindex="-1"></h2>
      <div class="qa-home-box"></div>
      <div class="nc-tray qa-home-hint"><span><strong>Start typing</strong> to find any run, or paste a pull request link</span></div>`;
    page.home.addEventListener('click', onClick);
    $('new-view').querySelector('.nc-scroll').append(page.home);
  }
  const changed = page.target !== target;
  if (arriving || changed) page.error = '';
  Object.assign(page, { shown: true, target });
  // On a phone the runs drawer covers the page it just opened.
  if (document.body.classList.contains('sidebar-open')) setSidebarOpen(false);
  load(focus && !arriving && changed);
  const switchingProject = target === null && document.activeElement === triggerOf('project');
  if (focus && !panel && !switchingProject) {
    (arriving ? page.home.querySelector('.nc-title') : triggerOf('target')).focus();
  }
}

export function hideQaPage() {
  page.shown = false;
  loads++;
  closePanel();
}
