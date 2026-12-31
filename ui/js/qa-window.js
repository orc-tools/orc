import { escapeHtml, inlineMarkdown } from './qa-step-text.js';
import { createAccess } from './qa-access.js';
import { reproductionView } from './qa-reproduction.js';
import { createApiClient } from './qa-api-tab.js';
import { autoQa } from './qa-director.js';
import { createLive } from './qa-live.js';
import { ORC_WORDS, orcResult, stepOutcome, testerButton, testerWords, testing, tried } from './qa-tester.js';
import { createToolTabs } from './qa-tool-tabs.js';
import { capturePage as captureImage, copyPageImage } from './qa-browser-capture.js';
// The QA window (ui/qa.html, served at /qa/<run-id>): a run's QA steps beside
// the app they test. Built on GET /api/runs/<id>/qa and POST /runs/<id>/qa.
//
// The rail is redrawn from the payload each time, but two things survive a
// redraw: a note being typed (its editor node is moved into the new rail) and
// the browser area (built once, then only shown, hidden or pointed elsewhere),
// so polling never loses a draft or the page the tester is on.

import { compactSetupNotice, createServerSetup, openServerSetup, queueAgentDevServerSetup } from './qa-dev-server.js';
import { watchOverBrowser } from './over-browser.js';
import './zoom-badge.js';
import { mountGreg } from './qa-greg.js';
import { createInspector } from './qa-inspector.js';
import { buttonsFor, loadPageScripts, qaBrowserPlugins, qaWindowPlugins } from './qa-plugins.js';
import { createQaFixTerminal, getQaTerminal, resetQaTerminal } from './qa-terminal.js';
import { installTextStageLinks } from './text-stage.js';
import { localPreviews, openSamePage } from './qa-same-page.js';
import { createQaSwitcher } from './qa-switcher.js';
import { QA_TOOL_KINDS } from './qa-tools.js';
import { onDownload, showDownloadToast } from './download-notice.js';
import { fileManagerName, showInFileManagerLabel } from './platform.js';
import { QA_ROOM_MEDIA } from './layout-media.js';

// What covers the page, or needs all of it, so Orc.app's browser is put away.
const COVERS = 'dialog[open], orc-dialog[open], #lightbox.open, #pair-viewer:not([hidden]), #assets-video-modal:not([hidden]), #feedback-point .fp-box:not([hidden])';

export function mountQaWindow({
  runId,
  root,
  rail,
  pane,
  live,
  head = null,
  embedded = false,
  backLabel = 'Back to run',
  initialStep = null,
  initialTool = null,
  initialPage = null,
  initialRail = null,
  beside = null,
  onBack = null,
  onClose = null,
  onOpenRun = null,
  onSwap = null,
  onStateChange = null,
  onTitleChange = null,
  onStepsInList = null,
} = {}) {
  const ac = new AbortController();
  const { signal } = ac;
  let active = true;
  let disposed = false;
  let noticeTimer = null;
  let statusOpen = false;
  const isActive = () => active && !disposed;
  const inGuide = () => root.parentElement?.hasAttribute('data-in-guide');
  // In a wide QA tab the session has one row of controls and no header of its
  // own, and its steps sit in the run list's place. A bug's comparison keeps
  // its own layout.
  const roomy = matchMedia(QA_ROOM_MEDIA);
  const oneRow = () => Boolean(inGuide() && roomy.matches && !state.missing && !state.data?.reproduction);
  const railId = rail.id || `qa-rail-${runId}`;
  if (!rail.id) rail.id = railId;
  // Orc.app tells this window when a video it asked for lands in Downloads.
  if (!embedded) onDownload(showDownloadToast);
  // Orc.app's QA window. A linked laptop's window is Orc.app too, but it shows
  // the other laptop's Orc, whose messages Orc.app does not take: there this
  // page works as it does in a browser.
  const nativeBridge = () => (window.ORC_LINK_VIEW ? null : window.webkit?.messageHandlers?.orcQa || null);
  // Opened in Orc's own tab, as another machine and a linked laptop's window
  // open QA by default, not a window of its own: Back to Orc and a run's links
  // go back in this tab.
  const inPlace = () => !embedded && Boolean(window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW) && !nativeBridge() && !window.opener;
  const STORE_KEY = 'orc-qa-current:' + runId;
  const stacked = matchMedia('(max-width: 899px)');
  let choosingStep = false;
  let commandPreview = null;
  roomy.addEventListener('change', () => { if (isActive()) render(); }, { signal });
  stacked.addEventListener('change', () => {
    choosingStep = false;
    render();
  }, { signal });

  const state = {
    data: null,
    missing: false,
    loadError: null,
    current: null,
    editing: null,       // { stepId | accessId, node } while a note editor is open
    errors: {},          // where → text, shown beside the control that failed
    comparing: null,     // step id of an MCP compare in flight
    busy: new Set(),     // controls waiting on a POST
    nativeState: null,   // last {type: "state"} from the native browser
    pluginOpen: new Set(), // "plugin/button" whose panel is open in the page
    linkPicking: false,  // Link a run's picker is open
    linkedStarted: null, // linked run id this window started, once per open
  };

  let seq = 0;
  let applied = 0;
  let pollTimer = null;

  // ---------- helpers ----------

  const access = createAccess({ root, state, act, render, syncViewport, escapeHtml, inlineMarkdown });

  function splitUrl(url) {
    try {
      const parsed = new URL(url);
      return { host: parsed.host, path: parsed.pathname + parsed.search + parsed.hash };
    } catch {
      return { host: '', path: url || '' };
    }
  }

  const hostOf = url => (url ? splitUrl(url).host : '');
  const seconds = ms => (ms == null ? '' : `${Math.max(0, Math.round(ms / 1000))} s`);
  const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

  function copyFix(control) {
    const command = control.dataset.command || '';
    const done = () => { control.textContent = 'Copied'; announce('Command copied.'); };
    try {
      navigator.clipboard.writeText(command).then(done, () => announce('Select the command and copy it.'));
    } catch {
      announce('Select the command and copy it.');
    }
  }

  function announce(text) {
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = text; });
  }

  function post(message) {
    try {
      const bridge = nativeBridge();
      if (!bridge) return;
      bridge.postMessage(embedded ? { ...message, embedded: true, runId } : message);
    } catch {}
  }

  const steps = () => state.data?.steps || [];
  const stepById = id => steps().find(step => step.id === id) || null;
  const currentStep = () => stepById(state.current);
  const isChecked = step => ['passed', 'failed'].includes(stepOutcome(step)?.state);
  const isReview = () => state.data?.run?.kind !== 'run';
  // A session started from the QA browser on a project's main checkout.
  const FINDINGS = '@session';
  const PICTURE_HINT = 'Drop or paste screenshots here.';
  const isTemporary = () => Boolean(state.data?.run?.temporary);
  const sessionNotes = () => ({ id: FINDINGS, result: state.data.findings });
  const isFresh = () => Boolean(state.data?.run?.fresh);
  const anyRunning = () => steps().some(step => step.result?.command?.state === 'running');
  // Steps seeded from the pull request's QA section that the review is still
  // turning into pages, commands and MCP calls.
  const typing = () => Boolean(state.data?.seeded && state.data.review?.state === 'reviewing');

  function remember() {
    try { sessionStorage.setItem(STORE_KEY, state.current || ''); } catch {}
  }

  function recall() {
    try { return sessionStorage.getItem(STORE_KEY); } catch { return null; }
  }

  function setCurrent(id, { focus = false, keepTab = false } = {}) {
    if (!stepById(id)) return;
    choosingStep = false;
    commandPreview = null;
    state.current = id;
    if (!keepTab) tabs.selectQa();
    remember();
    render();
    if (focus) rail.querySelector('.qa-current-title')?.focus({ preventScroll: true });
  }

  function moveStep(direction, focus) {
    const list = steps();
    const next = list[list.indexOf(currentStep()) + direction];
    if (next) setCurrent(next.id, { focus, keepTab: tabs.active.id === 'guided' });
  }

  const jumpKey = 'orc-qa-jump:' + runId;
  function nativeJump() {
    if (!nativeBridge()) return null;
    try {
      const jump = JSON.parse(localStorage.getItem(jumpKey));
      localStorage.removeItem(jumpKey);
      if (jump && Date.now() - jump.at < 30000) return jump;
    } catch {}
    return null;
  }

  const search = new URLSearchParams(embedded ? '' : location.search);
  const jump = embedded ? null : nativeJump();
  let requestedStep = initialStep || search.get('step') || jump?.step || null;
  // The tool the QA page asked for, opened once the session has its data. It
  // leaves the address, or a reload would open it again.
  let requestedTool = initialTool || search.get('tool') || jump?.tool || null;
  // The page of the app that tool opens at. Anyone can write the address, so it
  // has to stay on the app.
  let requestedPage = null;
  const requestPage = path => {
    requestedPage = null;
    try { if (path?.startsWith('/') && new URL(path, 'http://app').origin === 'http://app') requestedPage = path; } catch { /* not a path */ }
  };
  requestPage(initialPage || search.get('page') || jump?.page);
  // A step or a tool opened from the run's QA tab goes back to that tab.
  const fromTab = search.has('step') || search.has('tool');
  if (search.has('tool')) {
    const kept = new URLSearchParams(search);
    kept.delete('tool');
    kept.delete('page');
    history.replaceState(history.state, '', location.pathname + (kept.size ? `?${kept}` : ''));
  }
  window.addEventListener('storage', event => {
    if (!isActive() || event.key !== jumpKey || !event.newValue) return;
    const next = nativeJump();
    if (next?.tool) { requestedTool = next.tool; requestPage(next.page); }
    if (next?.step) requestedStep = next.step;
    if (next) {
      lastJson = null;
      load();
    }
  }, { signal });

  function pickCurrent() {
    const list = steps();
    if (!list.length) { state.current = null; return; }
    if (requestedStep && stepById(requestedStep)) {
      choosingStep = false;
      state.current = requestedStep;
      requestedStep = null;
      visited.delete(state.current);
      pageTarget = null;
      tabs.selectQa();
      remember();
      return;
    }
    if (stepById(state.current)) return;
    const stored = recall();
    if (stored && stepById(stored)) { state.current = stored; return; }
    state.current = (list.find(step => !isChecked(step)) || list[list.length - 1]).id;
  }

  function nextUnchecked(afterId) {
    const list = steps();
    const start = list.findIndex(step => step.id === afterId);
    const ordered = [...list.slice(start + 1), ...list.slice(0, Math.max(0, start))];
    return ordered.find(step => !isChecked(step)) || null;
  }

  // ---------- network ----------

  async function load() {
    if (disposed) return;
    const mine = ++seq;
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/qa`, { cache: 'no-store' });
      if (mine < applied) return;
      if (response.status === 404) {
        applied = mine;
        state.missing = true;
        state.data = null;
        render();
        return;
      }
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const data = await response.json();
      if (mine < applied) return;
      applied = mine;
      apply(data);
    } catch (error) {
      if (mine < applied) return;
      applied = mine;
      const message = state.data ? 'Updates interrupted. Showing the last checklist. Retrying…' : 'Could not load the QA steps. Trying again.';
      if (state.loadError !== message) {
        state.loadError = message;
        render();
      }
    } finally {
      schedulePoll();
    }
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (disposed || state.missing) return;
    if (!active) {
      pollTimer = setTimeout(load, 15000);
      return;
    }
    const data = state.data;
    const fast = !data || data.writing || typing() || anyRunning() || testing(data.tester)
      || data.app?.state === 'starting' || data.main?.state === 'starting' || data.linked?.state === 'starting'
      || (data.linkedApps || []).some(app => app.state === 'starting');
    pollTimer = setTimeout(load, data?.access?.busy ? 750 : fast ? 2000 : 10000);
  }

  async function qaPost(body) {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/qa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    let payload = null;
    try { payload = await response.json(); } catch {}
    if (!response.ok) {
      // The steps changed under the window: show what they say now.
      if (response.status === 409 || response.status === 404) load();
      throw new Error(payload?.error || `That did not work (HTTP ${response.status}).`);
    }
    return payload;
  }

  // An action on a step says which words of it were on screen (`hash`), so the
  // server refuses one whose step was rewritten since: Run only ever starts the
  // command you read.
  async function act(body, where) {
    if (body.step && body.action !== 'stop') body = { ...body, hash: stepById(body.step)?.hash };
    state.busy.add(where);
    delete state.errors[where];
    render();
    try {
      const payload = await qaPost(body);
      applied = ++seq;
      apply(payload);
      return payload;
    } catch (error) {
      state.errors[where] = error instanceof TypeError ? 'Orc did not answer. Is it still running?' : error.message;
      return null;
    } finally {
      state.busy.delete(where);
      render();
      schedulePoll();
    }
  }

  let setupProject = null;
  let setupWidget = null;

  function syncSetupProject(data) {
    const project = data.app?.blocked?.fix?.setupProject || data.main?.blocked?.fix?.setupProject || null;
    setupProject = project;
    if (setupWidget && setupWidget.project !== project) setupWidget = null;
  }

  function askAgentForDevServer(project) {
    queueAgentDevServerSetup(project, { runId: isTemporary() ? '' : runId, openRun });
  }

  function serverSetupNode(project) {
    if (setupWidget?.project === project) return setupWidget.node;
    const node = createServerSetup(project, escapeHtml, {
      onSaved: () => {
        setupWidget = null;
        load();
      },
      onAskAgent: () => askAgentForDevServer(project),
    });
    setupWidget = { project, node };
    return node;
  }

  root.addEventListener('click', event => {
    const control = event.target.closest('[data-act="setup-server"]');
    if (!control) return;
    const project = control.dataset.setupProject || setupProject;
    if (!project) return;
    if (!pageView.hidden && !pageEmpty.hidden && setupWidget?.project === project && pageEmpty.contains(setupWidget.node)) {
      setupWidget.node.querySelector('[data-proj-dev="command"]')?.focus();
      return;
    }
    openServerSetup(project, escapeHtml, {
      onClose: () => {
        syncViewport();
        load();
      },
      onAskAgent: () => askAgentForDevServer(project),
    });
    syncViewport();
  }, { signal });

  // Opening QA starts the linked run's server, once per run per window; the
  // server waits for this branch's app to have an address.
  function startLinked(data) {
    const linked = data.linked;
    if (!linked || state.linkedStarted === linked.runId) return;
    state.linkedStarted = linked.runId;
    if (linked.state === 'stopped' && linked.canStart) act({ action: 'linked', do: 'start' }, 'linked');
  }

  function leaveQa(body) {
    navigator.sendBeacon?.(`/runs/${encodeURIComponent(runId)}/qa`,
      new Blob([JSON.stringify(body)], { type: 'application/json' }));
  }

  let released = false;
  function releaseResources() {
    if (released) return;
    released = true;
    const revision = state.data?.access?.revision;
    if (revision && !state.data.finishedAt) leaveQa({ action: 'access', do: 'close', revision });
    if (!state.linkedStarted || !state.data?.linked) return;
    if (!['running', 'starting'].includes(state.data.linked.state)) return;
    leaveQa({ action: 'linked', do: 'stop' });
  }

  // Closing QA releases disposable teams and the linked server it started.
  window.addEventListener('pagehide', event => {
    leaveReproduction();
    if (event.persisted) return;
    releaseResources();
  }, { signal });

  let lastJson = null;
  function apply(data) {
    // A poll started before Create run can return after it.
    if (state.data?.findings && !isTemporary() && data.run?.temporary) return;
    const json = JSON.stringify(data);
    if (json === lastJson && !state.missing && !state.loadError) return;
    lastJson = json;
    const before = state.data;
    state.data = data;
    syncSetupProject(data);
    state.missing = false;
    state.loadError = null;
    if (before) announceChanges(before, data);
    startLinked(data);
    pickCurrent();
    access.sync(before?.access);
    followTest();
    render();
  }

  function announceChanges(before, after) {
    for (const step of after.steps || []) {
      const old = (before.steps || []).find(entry => entry.id === step.id);
      const was = old?.result?.command?.state;
      const now = step.result?.command;
      const fresh = now && now.state !== 'running' && now.startedAt !== old?.result?.command?.startedAt;
      if (now && now.state !== 'running' && (was === 'running' || fresh)) {
        const end = now.state === 'done' ? `Exit ${now.exitCode}.` : now.state === 'stopped' ? 'Stopped.' : 'It could not start.';
        announce(`Step ${step.number} finished. ${end}`);
      }
    }
  }

  // ---------- actions ----------

  // The app page the browser shows for a page step, as a path in the app, so a
  // failure says where it failed. Nothing when the browser is elsewhere.
  function failedPage(step) {
    if (step.kind !== 'page' || paneStep()?.id !== step.id) return null;
    const shown = shownPage(step);
    const app = state.data?.app?.url;
    if (!shown || !app || !sameApp(shown, app)) return null;
    try {
      const url = new URL(shown);
      const path = url.pathname + url.search + url.hash;
      return path.length <= 2000 ? path : null;
    } catch {
      return null;
    }
  }

  async function setVerdict(step, verdict) {
    if (director.active()) return director.verdict(verdict);
    if (state.busy.has('verdict:' + step.id)) return;
    const next = step.result?.verdict === verdict ? null : verdict;
    const page = next === 'fail' ? failedPage(step) : null;
    const done = await act({ action: 'verdict', step: step.id, verdict: next, ...(page ? { page } : {}) }, 'verdict:' + step.id);
    if (!done) return;
    announce(next === 'pass' ? `Step ${step.number} passed.` : next === 'fail' ? `Step ${step.number} failed.` : `Step ${step.number} cleared.`);
    if (next && state.current === step.id && tabs.active === tabs.qa && !state.editing) {
      const following = nextUnchecked(step.id);
      if (following) setCurrent(following.id);
    }
  }

  // Failed steps not sent anywhere yet, which the footer's button sends: to
  // your review of a pull request, or to your own run's agent. The server picks
  // which (data.failures.target) and refuses any step whose words changed.
  // Notes on elements go with their step, whatever its verdict.
  const unsentFailure = step => stepOutcome(step)?.state === 'failed' && !step.result?.sent;
  const unsentFailures = () => steps().filter(unsentFailure);
  const unsentNotes = step => (step.result?.elementNotes || []).filter(note => !note.sent);
  const toSend = () => steps().filter(step => unsentFailure(step) || unsentNotes(step).length);

  // "1 failure and 2 notes", "3 notes", for what the footer sends.
  function sendingWords(list) {
    const failures = list.filter(unsentFailure).length;
    const notes = list.reduce((sum, step) => sum + unsentNotes(step).length, 0);
    return [failures && plural(failures, 'failure'), notes && plural(notes, 'note')].filter(Boolean).join(' and ');
  }

  async function sendFailures() {
    const list = toSend();
    if (!list.length) return;
    const review = state.data?.failures?.target === 'review';
    const words = sendingWords(list);
    const done = await act({ action: 'send-failures', steps: list.map(step => {
      const notes = unsentNotes(step).map(note => note.id);
      return notes.length ? { id: step.id, hash: step.hash, notes } : { id: step.id, hash: step.hash };
    }) }, 'send');
    if (!done) return;
    announce(review ? `${words} added to your review.` : `${words} sent to the agent.`);
  }

  // A note pinned to an element of the page, from the inspector's Annotate.
  async function addElementNote(note) {
    const step = currentStep();
    if (!step) return 'Pick a step first: a note belongs to a step.';
    const where = 'enote:' + step.id;
    const done = await act({ action: 'element-note', step: step.id, ...note }, where);
    return done ? null : state.errors[where] || 'The note was not added.';
  }

  async function retest(step) {
    const done = await act({ action: 'retest', step: step.id }, 'retest:' + step.id);
    if (!done) return;
    setCurrent(step.id);
    announce(`Step ${step.number} is ready to test again.`);
  }

  // Switching steps must neither post a half-written note nor throw it away.
  const stepDrafts = new Map();
  const editingListNote = () => state.editing?.accessId || state.editing?.stepId === FINDINGS;

  function dirtyNote() {
    const input = state.editing?.node.querySelector('textarea');
    return input && input.value !== input.defaultValue;
  }

  function syncStepNote() {
    if (editingListNote()) {
      choosingStep = stacked.matches;
      return;
    }
    const editor = state.editing;
    if (editor?.stepId === state.current) return;
    if (dirtyNote() && stepById(editor.stepId)) stepDrafts.set(editor.stepId, editor);
    state.editing = stepDrafts.get(state.current) || null;
    stepDrafts.delete(state.current);
  }

  function openNote(step, automatic = false) {
    const node = document.createElement('div');
    node.className = 'qa-note-editor';
    node.innerHTML = `<label class="qa-visually-hidden" for="qa-note-input">${step.id === FINDINGS ? 'Session notes' : 'Note for ' + (automatic ? escapeHtml(step.title) : 'step ' + step.number)}</label>
      <textarea id="qa-note-input" rows="3" placeholder="What did you see?"></textarea>
      <div class="qa-note-actions"><button type="button" class="qa-btn primary" data-act="note-save">Save</button>
      <button type="button" class="qa-btn quiet" data-act="note-cancel">Cancel</button></div>`;
    node.querySelector('textarea').defaultValue = (automatic ? step.note : step.result?.note) || '';
    state.editing = automatic ? { accessId: step.id, node } : { stepId: step.id, node };
    render();
    node.querySelector('textarea').focus();
  }

  async function saveNote(step) {
    const editor = state.editing;
    if (editor?.stepId === FINDINGS) step = sessionNotes();
    if (!editor) return;
    if (editor.accessId ? state.busy.has('access') : editor.stepId !== step?.id || state.busy.has('note:' + step.id)) return;
    const input = editor.node.querySelector('textarea');
    const text = input.value.trim();
    const done = await (editor.accessId ? access.send('note', { id: editor.accessId, note: text })
      : act({ action: 'note', step: step.id, note: text }, 'note:' + step.id));
    if (done && input.value.trim() === text) {
      if (state.editing === editor) state.editing = null;
      if (stepDrafts.get(editor.stepId) === editor) stepDrafts.delete(editor.stepId);
      announce(text ? 'Note saved.' : 'Note removed.');
      render();
    }
  }

  function openRun(hash) {
    if (!hash) return;
    if (onOpenRun) return onOpenRun(hash);
    if (nativeBridge()) post({ action: 'open-run', hash });
    else if (inPlace()) location.assign('/#' + hash);
    else window.open('/#' + hash, 'orc-main');
  }

  // The app under test runs on the Mac Orc runs on. A phone or browser on
  // another machine reaches it through Orc Connect's private localhost
  // forwarding, and a linked laptop through the link's tunnel to that app's
  // port: each answers {url} with the address this device can load. The
  // address bar and every check on the app keep its own localhost address.
  const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\]|[a-z0-9.-]+\.localhost)$/i;

  function reachPath(url) {
    let host;
    try { host = new URL(url).hostname; } catch { return null; }
    if (!LOOPBACK.test(host)) return null;
    if (window.ORC_LINK_VIEW) return `/runs/${encodeURIComponent(runId)}/qa-app?url=${encodeURIComponent(url)}`;
    if (window.ORC_INSTANCE?.remote) return `/connect/open?format=json&url=${encodeURIComponent(url)}`;
    return null;
  }

  // What a failed forward says, and the setting that fixes it.
  function reachProblem(body) {
    const fix = {
      forwards: 'Turn on Localhost previews in Orc’s Account & devices settings on the computer it runs on.',
      phone: 'Confirm the computer it runs on in Orc’s Account & devices settings.',
    }[body?.setting];
    const said = body?.error || 'Orc couldn’t reach the app from this device.';
    return `${said}${fix ? ' ' + fix : ''} The API, MCP and Terminal tabs still work.`;
  }

  async function reachable(url) {
    const path = reachPath(url);
    if (!path) return url;
    const response = await fetch(path, { cache: 'no-store' }).catch(() => null);
    const body = (await response?.json().catch(() => null)) || {};
    if (response?.ok && typeof body.url === 'string') return body.url;
    throw new Error(reachProblem(body));
  }

  function openExternal(url) {
    if (!url) return;
    if (nativeBridge()) return post({ action: 'open-external', url });
    if (!reachPath(url)) return window.open(url, '_blank', 'noopener');
    // The tab opens before the wait, or the browser blocks it.
    const opened = window.open('about:blank', '_blank');
    reachable(url).then(found => opened?.location.replace(found), failure => {
      opened?.close();
      announce(failure.message);
    });
  }

  function captureNotice(text, failed = false) {
    const notice = pageView.querySelector('.qa-capture-notice');
    clearTimeout(noticeTimer);
    notice.textContent = text;
    notice.hidden = !text;
    greg?.syncCutouts();
    if (text) noticeTimer = setTimeout(() => captureNotice(''), failed ? 7000 : 2200);
  }

  function nativeImage() {
    return new Promise((resolve, reject) => {
      const requestId = crypto.randomUUID?.() || `session-${Date.now()}`;
      const timer = setTimeout(() => finish({ error: 'The screenshot timed out. Try again.' }), 10000);
      function finish(detail) {
        clearTimeout(timer);
        window.removeEventListener('orc-qa-browser', receive);
        if (detail.dataUrl) resolve(detail.dataUrl);
        else reject(new Error(detail.error || 'Could not capture the page.'));
      }
      function receive({ detail }) {
        if (detail?.type === 'snapshot' && detail.requestId === requestId) finish(detail);
      }
      window.addEventListener('orc-qa-browser', receive);
      post({ action: 'snapshot', requestId });
    });
  }

  function imageUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read this screenshot.'));
      reader.readAsDataURL(file);
    });
  }

  // Upload one at a time so a slower response cannot replace a newer thumbnail.
  const pendingPictures = [];
  async function addPictures(files, step = null) {
    pendingPictures.push(...files);
    if (state.busy.has('capture')) return;
    state.busy.add('capture');
    delete state.errors.capture;
    render();
    try {
      while (pendingPictures.length) {
        const file = pendingPictures.shift();
        if (file && !['image/png', 'image/jpeg'].includes(file.type)) {
          state.errors.capture = 'Choose PNG or JPEG screenshots.';
          continue;
        }
        if (file?.size > 8 * 1024 * 1024) {
          state.errors.capture = 'Choose screenshots up to 8 MB each.';
          continue;
        }
        const image = file ? await imageUrl(file)
          : nativeBridge() ? await nativeImage() : await imageUrl(await captureImage(viewport));
        // The page or even its instructions can change while permission
        // to capture is pending. Never attach that frame to another step.
        if (step && (!isActive() || !inGuide() || step.id !== currentStep()?.id || step.hash !== currentStep()?.hash)) {
          throw new Error('The step changed. Capture it again.');
        }
        const target = step?.id || FINDINGS;
        if (!await act({ action: 'screenshot', step: target, image }, 'shot:' + target)) break;
        const where = step ? `step ${step.number}` : 'session notes';
        announce(`Screenshot added to ${where}.`);
        if (!file) captureNotice(`Added to ${where}`);
      }
    } catch (error) {
      state.errors.capture = error.message;
      if (!files[0]) captureNotice(error.message, true);
    } finally {
      pendingPictures.length = 0;
      state.busy.delete('capture');
      render();
    }
  }

  async function capturePage() {
    if (state.data?.findings) return addPictures([null]);
    if (inGuide() && currentStep()) return addPictures([null], currentStep());
    if (nativeBridge()) return post({ action: 'copy-screenshot' });
    try {
      await copyPageImage(viewport);
      captureNotice('Copied to clipboard');
    } catch (error) {
      captureNotice(error.message || 'Could not copy the screenshot.', true);
    }
  }

  window.addEventListener('orc-qa-browser', event => {
    const detail = event.detail || {};
    if (disposed) return;
    if (detail.runId && detail.runId !== runId) return;
    if (detail.tabId && detail.tabId !== tabs.active.id) return;
    if (detail.type === 'state') {
      // A new page starts with every plugin panel closed.
      if (detail.loading || detail.url !== state.nativeState?.url) state.pluginOpen.clear();
      if (detail.loading && !state.nativeState?.loading) inspector.navigating();
      state.nativeState = detail;
      // The page a step or Browser tab is left on, so coming back to it finds it there.
      const step = paneStep();
      if (step && !detail.loading && detail.url && pageTarget?.stepId === step.id
          && (step.browserTab || keptPage(step)?.custom || (step.url && sameApp(detail.url, step.url)) || sameApp(detail.url, pageTarget.url))) {
        keepPage(step, detail.url);
      }
      updatePageToolbar();
    } else if (detail.type === 'plugin-button') {
      const key = `${detail.plugin}/${detail.button}`;
      if (detail.open) state.pluginOpen.add(key);
      else state.pluginOpen.delete(key);
      updatePageToolbar();
    } else if (detail.type === 'copy-screenshot') {
      captureNotice(detail.error || 'Copied to clipboard', Boolean(detail.error));
    }
  }, { signal });

  // ---------- rail ----------

  // Why Orc can't start an app and what to do about it: the reason, the fix in
  // words, and the command to run when the fix is one, with a Copy button.
  function blockedNote(blocked, compact = false) {
    if (!blocked) return '';
    const fix = blocked.fix || {};
    if (fix.setupProject) {
      if (compact) return compactSetupNotice(fix.setupProject, escapeHtml);
      return `<div data-setup-slot="${escapeHtml(fix.setupProject)}"></div>`;
    }
    return `<div class="qa-blocked">
        <p class="qa-blocked-reason">${escapeHtml(blocked.reason)}</p>
        ${fix.text ? `<p class="qa-blocked-fix">${escapeHtml(fix.text)}</p>` : ''}
        ${fix.command ? `<div class="qa-cmdline mono"><span>${escapeHtml(fix.command)}</span><button type="button" class="qa-btn" data-act="copy-fix" data-command="${escapeHtml(fix.command)}">Copy</button></div>` : ''}
      </div>`;
  }

  // What the app's own processes reported when they stopped on an error, such
  // as orc-devd's hmr, so a failure never only lives in a log.
  function problemLines(app) {
    return (app.problems || []).map(problem => `<div class="qa-error">${escapeHtml(problem.detail)}${problem.log ? ` <span class="mono qa-log">${escapeHtml(problem.log)}</span>` : ''}</div>`).join('');
  }

  // Why a process stopped, for the page pane: the reason (a plugin's words when
  // one of its known failures matches the log, else the process's own last
  // line), the fix with Run it, the terminal it runs in, and the log lines
  // behind it. The process the card is about is the first one a fix matches.
  function stoppedProblem(app) {
    const problems = app.problems || [];
    return problems.find(problem => problem.fix) || problems[0] || null;
  }

  let fixLogOpen = true;
  let fixTerminal = null;   // { token, handle } of the setup fix's terminal

  function fixLogHtml(problem) {
    const lines = problem.lines || [];
    if (!lines.length && !problem.log) return '';
    const [first, last] = problem.fix?.lines || [-1, -1];
    const shown = lines.map((line, index) => index >= first && index <= last
      ? `<span class="qa-fix-err">${escapeHtml(line)}</span>` : escapeHtml(line)).join('\n');
    return `<details class="qa-fix-log"${fixLogOpen ? ' open' : ''}>
        <summary>Why ${problem.process === 'setup' ? 'setup' : escapeHtml(problem.process)} stopped (from its log)</summary>
        ${lines.length ? `<pre class="qa-fix-lines mono">${shown}</pre>` : ''}
        ${problem.log ? `<div class="qa-fix-path"><span class="mono">${escapeHtml(problem.log)}</span><button type="button" class="qa-link" data-act="reveal-log" data-path="${escapeHtml(problem.log)}">${showInFileManagerLabel()}</button>${problem.toolLog ? `<button type="button" class="qa-link" data-act="reveal-log" data-path="${escapeHtml(problem.toolLog)}">${/[\\/]\.npm[\\/]/.test(problem.toolLog) ? "Show npm's full log" : 'Show its full log'}</button>` : ''}</div>` : ''}
      </details>`;
  }

  // What stopped, as a heading word: setup, an orc-devd process, the install or
  // the dev server.
  function stoppedLabel(problem) {
    const name = problem.process || 'setup';
    return `${name[0].toUpperCase()}${name.slice(1)} stopped`;
  }

  // The rail's one line for a stopped app: the fix's reason, else the cause.
  function stoppedSummary(problem) {
    return problem.fix?.reason || problem.detail;
  }

  function fixRunNote(run) {
    if (!run) return '';
    if (run.id === 'terminal') {
      return run.state === 'running' ? '<p class="qa-fix-after">This terminal runs in the worktree, outside the QA sandbox. When you are done, close it and start the app again.</p>' : '';
    }
    if (run.state === 'running') return '<p class="qa-fix-after">When this finishes, Orc runs setup again and opens the app.</p>';
    if (run.state === 'failed') return `<p class="qa-error">The command stopped with exit code ${escapeHtml(run.exitCode)}. Read the terminal above, then run it again.</p>`;
    return run.error ? `<p class="qa-error">${escapeHtml(run.error)}</p>`
      : '<p class="qa-fix-after">Done. Orc is running setup again.</p>';
  }

  function setupStoppedHtml(app, problem, startButton = '') {
    const fix = problem.fix;
    const run = app.setupFix && (app.setupFix.id === 'terminal' || app.setupFix.id === fix?.id) ? app.setupFix : null;
    const busy = state.busy.has('fix');
    const others = (app.problems || []).filter(other => other !== problem);
    const terminalOpen = run?.id === 'terminal' && run.state === 'running';
    return `<div class="qa-fix">
        <span class="qa-fix-tag">${escapeHtml(stoppedLabel(problem))}</span>
        <h2>${escapeHtml(fix ? fix.reason : problem.detail)}</h2>
        ${fix ? `<p>${escapeHtml(fix.explain)}</p>
          <div class="qa-cmdline qa-fix-cmd mono"><span>${escapeHtml(fix.command)}</span>
            <button type="button" class="qa-btn primary" data-act="setup-fix" data-fix="${escapeHtml(fix.id)}"${busy || run?.state === 'running' ? ' disabled' : ''}>${run?.id === fix.id && run.state !== 'running' ? 'Run it again' : 'Run it'}</button></div>` : ''}
        ${run ? '<div data-fix-term-slot></div>' : ''}
        ${fixRunNote(run)}
        ${state.errors.fix ? `<p class="qa-error">${escapeHtml(state.errors.fix)}</p>` : ''}
        ${fixLogHtml(problem)}
        ${others.map(other => `<p class="qa-error">${escapeHtml(other.detail)}</p>`).join('')}
        <div class="qa-fix-actions">
          <button type="button" class="qa-btn" data-act="fix-terminal"${busy || terminalOpen ? ' disabled' : ''}>Open a terminal here</button>
          <button type="button" class="qa-btn quiet" data-act="open-run" data-hash="${escapeHtml(`servers/logs/run/${encodeURIComponent(runId)}`)}">View server logs</button>
          ${startButton}
        </div>
      </div>`;
  }

  // The fix's terminal outlives redraws, and a new Run it gets a new one.
  function placeFixTerminal(app) {
    const run = app.setupFix;
    const slot = pageEmpty.querySelector('[data-fix-term-slot]');
    if (!run || !slot) {
      if (fixTerminal && (!run || fixTerminal.token !== run.token)) closeFixTerminal();
      return;
    }
    if (fixTerminal?.token !== run.token) {
      closeFixTerminal();
      fixTerminal = { token: run.token, handle: createQaFixTerminal({
        terminalPath: `/api/runs/${encodeURIComponent(runId)}/qa/terminal?fix=1`,
        onClose: () => act({ action: 'setup-fix', do: 'close' }, 'fix').then(closeFixTerminal),
      }) };
      requestAnimationFrame(() => fixTerminal?.handle.focus());
    }
    slot.replaceWith(fixTerminal.handle.element);
    requestAnimationFrame(() => fixTerminal?.handle.fit());
  }

  function closeFixTerminal() {
    fixTerminal?.handle.dispose();
    fixTerminal = null;
  }

  function revealLog(path) {
    fetch('/api/finder/reveal', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }),
    }).then(async response => {
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `${fileManagerName()} did not open.`);
    }).catch(error => announce(error.message));
  }

  // What the app's button says: Set up checks a PR review's PR out into its
  // own worktree first, Recreate rebuilds a removed worktree from its branch.
  function startLabel(app, restart = false) {
    if (app.startAction === 'setup') return 'Set up';
    if (app.startAction === 'recreate') return 'Recreate';
    return restart ? 'Restart' : 'Start';
  }

  // One app's row. With linked pull requests' apps beside it, each row leads
  // with its app's name (`name`) and the state moves into the value column.
  // `target` is what its Start and Restart act on: `pr`, or a linked app's id.
  function appRow(app, { target = 'pr', name, compact } = {}) {
    if (!app) return '';
    const where = 'app:' + target;
    const busy = state.busy.has(where);
    const host = hostOf(app.url);
    const button = (doing, text) => `<button type="button" class="qa-link" data-act="app" data-target="${escapeHtml(target)}" data-do="${doing}"${name ? ` aria-label="${escapeHtml(`${text} ${name}`)}"` : ''}${busy ? ' disabled' : ''}>${text}</button>`;
    let dot = 'muted';
    let label = { recreate: 'Worktree removed', setup: 'Not checked out' }[app.startAction] || 'Stopped';
    let link = app.canStart ? button('start', startLabel(app)) : '';
    if (app.state === 'none' && !app.canStart) {
      const whose = name ? `${escapeHtml(name)}'s` : isFresh() ? 'the' : `this ${isReview() ? "PR's" : "run's"}`;
      return `<div class="qa-status qa-status-wide"><span class="qa-dot muted"></span><b>Orc can't start ${whose} app</b></div>
        ${blockedNote(app.blocked, true)}`;
    }
    if (app.state === 'running') {
      dot = 'green'; label = 'Running';
      link = button('restart', 'Restart');
    } else if (app.state === 'starting') {
      dot = 'orange'; label = 'Starting…'; link = '';
    } else if (app.state === 'error') {
      dot = 'red'; label = 'Failed';
      if (app.canStart) link = button('restart', startLabel(app, true));
    }
    // A stopped app's card in the pane has the whole story; the rail keeps one line.
    const stopped = app.state !== 'running' ? stoppedProblem(app) : null;
    if (stopped) { dot = 'red'; label = 'Setup stopped'; }
    const error = state.errors[where] || (stopped ? stoppedSummary(stopped) : app.state === 'error' ? app.error : null);
    const value = name ? [label, host].filter(Boolean).join(' · ') : host;
    const detail = value ? `<span class="qa-val${name ? '' : ' mono'}" title="${escapeHtml(value)}">${escapeHtml(value)}</span>` : '';
    if (compact) {
      const open = rail.querySelector('.qa-app-details')?.open;
      return `<details class="qa-app-details"${open ? ' open' : ''}>
        <summary data-act="app-details"><span class="qa-dot green"></span>App running</summary>
        <div class="qa-app-info">${detail}${link}</div>
      </details>`;
    }
    const lead = name ? (app.pr ? `<a href="${escapeHtml(app.pr)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(app.title || '')}">${escapeHtml(name)}</a>` : escapeHtml(name)) : label;
    return `<div class="qa-status"><span class="qa-dot ${dot}"></span><b>${lead}</b>${detail}${link}</div>
      ${error ? `<div class="qa-error">${escapeHtml(error)}</div>` : ''}${stopped ? '' : problemLines(app)}`;
  }

  // Only a healthy, standalone app shares its line with the review.
  function appRows(data) {
    const { app, linkedApps } = data;
    const review = reviewRow(data.review);
    if (linkedApps?.length) {
      return appRow(app, { name: app?.label || 'This PR' }) +
        linkedApps.map(item => appRow(item, { target: item.id, name: item.label })).join('') + review;
    }
    if (app?.state === 'running' && !app.problems?.length && !state.errors['app:pr']) {
      return `<div class="qa-summary">${appRow(app, { compact: true })}${review}</div>`;
    }
    return appRow(app) + review;
  }

  // The run this QA tests with, such as the local MCP server that reads this
  // branch's app: its name as a picker of the plan's other runs, its server's
  // row, and the variable that points it at this branch. With no run linked,
  // Link a run opens the same picker over the open runs.
  function linkedName(item) {
    const name = item.part ? `${item.title}, part ${item.part}` : item.title;
    const pr = item.pr ? `${item.pr.repo}#${item.pr.number}` : item.project;
    return `<span class="qa-linked-name">${escapeHtml(name)}</span>${pr ? `<span class="qa-linked-pr mono">${escapeHtml(pr)}</span>` : ''}`;
  }

  function linkedOptionText(item) {
    if (item.part) return `Part ${item.part}${item.pr ? ` · #${item.pr.number}` : ''}${item.top ? ' · top of stack, has all' : ''}`;
    return `${item.title}${item.project ? ` · ${item.project}` : ''}`;
  }

  function linkedPicker(options, linked) {
    const busy = state.busy.has('linked');
    const choices = options.map(item => `<option value="${escapeHtml(item.runId)}"${item.runId === linked?.runId ? ' selected' : ''}>${escapeHtml(linkedOptionText(item))}</option>`).join('');
    const placeholder = linked ? '' : '<option value="" selected disabled>Pick a run…</option>';
    return `<label class="qa-linked-pick${busy ? ' busy' : ''}">${linked ? linkedName(linked) : '<span class="qa-linked-name">Pick a run to test with</span>'}<span class="qa-linked-chev" aria-hidden="true">▾</span>
        <select data-linked-pick aria-label="${linked ? 'Run this QA tests with' : 'Run to test with'}"${busy ? ' disabled' : ''}>${placeholder}${choices}</select></label>`;
  }

  function linkedRow(data) {
    const linked = data.linked;
    const options = data.linkOptions || [];
    const error = state.errors.linked;
    if (!linked && !options.length) return '';
    if (!linked && !state.linkPicking) {
      return `<div class="qa-linked"><div class="qa-linked-cap"><span>Tested with</span><button type="button" class="qa-link" data-act="link-open">Link a run</button></div>
        ${error ? `<div class="qa-error">${escapeHtml(error)}</div>` : ''}</div>`;
    }
    if (!linked) {
      return `<div class="qa-linked"><div class="qa-linked-cap"><span>Tested with</span><button type="button" class="qa-link" data-act="link-cancel">Cancel</button></div>
        ${linkedPicker(options, null)}${error ? `<div class="qa-error">${escapeHtml(error)}</div>` : ''}</div>`;
    }
    const busy = state.busy.has('linked');
    const host = hostOf(linked.url);
    let dot = 'muted', label = 'Stopped', link = '';
    const button = (what, text) => `<button type="button" class="qa-link" data-act="linked" data-do="${what}"${busy ? ' disabled' : ''}>${text}</button>`;
    if (linked.state === 'running') { dot = 'green'; label = 'Running'; link = button('restart', 'Restart'); }
    else if (linked.state === 'starting') { dot = 'orange'; label = 'Starting…'; }
    else if (linked.state === 'error') { dot = 'red'; label = 'Failed'; if (linked.canStart) link = button('restart', 'Restart'); }
    else if (linked.canStart) link = button('start', 'Start');
    const wire = linked.command || linked.env
      ? `<div class="qa-linked-wire">${linked.command ? `<span class="mono">${escapeHtml(linked.command)}</span>` : ''}${linked.command && linked.env ? ' · ' : ''}${linked.env ? `<b class="mono">${escapeHtml(linked.env)}</b> → this branch` : ''}</div>`
      : '';
    const shown = error || (linked.state === 'error' ? linked.error : null);
    return `<div class="qa-linked">
        <div class="qa-linked-cap"><span>Tested with</span>${button('unlink', 'Unlink')}</div>
        ${linkedPicker(options, linked)}
        <div class="qa-statuses"><div class="qa-status"><span class="qa-dot ${dot}"></span><b>${label}</b>${host ? `<span class="qa-val mono" title="${escapeHtml(host)}">${escapeHtml(host)}</span>` : ''}${link}</div></div>
        ${wire}${shown ? `<div class="qa-error">${escapeHtml(shown)}</div>` : ''}${blockedNote(linked.blocked, true)}
      </div>`;
  }

  // On the linked run's own QA window: the run that tested with it and what
  // that QA found when it finished.
  function testedWithRow(tested) {
    if (!tested) return '';
    const counts = `${tested.passed} passed, ${tested.failed} failed`;
    return `<div class="qa-status"><span class="qa-dot ${tested.failed ? 'red' : 'green'}"></span><b>Tested with</b><span class="qa-val" title="${escapeHtml(tested.title)}">${escapeHtml(tested.title)} · ${escapeHtml(counts)}</span><button type="button" class="qa-link" data-act="open-qa" data-run="${escapeHtml(tested.runId)}">Open QA</button></div>`;
  }

  function reviewRow(review) {
    if (!review) return '';
    const dot = review.blocking > 0 ? 'orange' : review.state === 'done' ? 'green' : 'muted';
    const body = `<span class="qa-dot ${dot}"></span><b>Code review</b> <span>${escapeHtml(review.summary || '')}</span>`;
    return review.hash
      ? `<button type="button" class="qa-review" data-act="open-run" data-hash="${escapeHtml(review.hash)}" title="Open review">${body}</button>`
      : `<div class="qa-review">${body}</div>`;
  }

  function outputTail(command, lines = 3) {
    const text = String(command.tail || '').replace(/\s+$/, '');
    if (!text) return '';
    const rows = text.split('\n').slice(-lines);
    const last = rows.pop();
    const tone = command.state === 'done' ? (command.exitCode === 0 ? 'g' : 'r') : command.state === 'failed' ? 'r' : '';
    return `<div class="qa-outtail mono">${rows.map(row => escapeHtml(row) + '\n').join('')}<span class="${tone}">${escapeHtml(last)}</span></div>`;
  }

  function commandMeta(step) {
    const command = step.result?.command;
    if (!command) return '';
    if (command.state === 'running') return `<div class="qa-meta"><span class="run">Running…</span></div>`;
    if (command.state === 'failed') return `<div class="qa-meta"><span class="bad">Could not start</span></div>`;
    if (command.state === 'stopped') return `<div class="qa-meta"><span class="bad">Stopped</span>${command.durationMs != null ? ' · ' + seconds(command.durationMs) : ''}</div>`;
    const ok = command.exitCode === 0;
    const where = ok ? ` · ran in the ${isReview() ? "PR's" : "run's"} worktree` : '';
    return `<div class="qa-meta"><span class="${ok ? 'ok' : 'bad'}">Exit ${escapeHtml(command.exitCode)}</span>${command.durationMs != null ? ' · ' + seconds(command.durationMs) : ''}${where}</div>`;
  }

  function cmdLine(step) {
    const running = step.result?.command?.state === 'running';
    const busy = state.busy.has('cmd:' + step.id);
    const button = running
      ? `<button type="button" class="qa-btn" data-act="stop" data-step="${escapeHtml(step.id)}"${busy ? ' disabled' : ''}>■ Stop</button>`
      : `<button type="button" class="qa-btn" data-act="run" data-step="${escapeHtml(step.id)}"${busy ? ' disabled' : ''}>▶ Run</button>`;
    return `<div class="qa-cmdline mono"><span>${escapeHtml(step.command || '')}</span>${button}</div>`;
  }

  function stepMeta(step) {
    const { verdict, shots, command, mcp, note } = step.result || {};
    let meta = orcLine(step);
    if (!meta && step.kind === 'command') {
      meta = commandMeta(step);
      if (command?.state === 'running' || (!command && commandPreview === step.id)) meta += cmdLine(step);
      else if (command && commandPreview === step.id) meta += outputTail(command);
    }
    if (!meta) {
      const details = [];
      if (verdict === 'fail') details.push(verdictWord(verdict));
      if (shots?.length) details.push(plural(shots.length, 'screenshot'));
      if (mcp?.differences) details.push(mcp.differences.length ? plural(mcp.differences.length, 'difference') : 'No differences');
      if (!verdict && step.group === 'edge' && state.data?.access?.rows?.length && step.kind === 'mcp') details.push('Manual · Compare the two responses.');
      if (step.kind === 'api' && !verdict && director.active() && !director.current(step)) details.push('Not started');
      if (details.length) meta = `<div class="qa-meta">${details.join(' · ')}</div>`;
    }
    if (stepDrafts.has(step.id)) meta += '<div class="qa-meta">Unsaved note</div>';
    else if (note) meta += `<div class="qa-meta qa-note">${escapeHtml(note)}</div>`;
    return meta + previousHtml(step, false) + sentLine(step);
  }

  const ORC_TONES = { passed: 'ok', failed: 'bad', left: 'run' };
  function orcLine(step) {
    const orc = orcResult(step);
    if (!orc) return '';
    const shot = orc.shot && orc.state !== 'left'
      ? `<a class="qa-orc-shot" href="${escapeHtml(orc.shot.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(orc.shot.url)}" alt="What Orc saw on step ${escapeHtml(step.number)}"></a>` : '';
    return `<div class="qa-meta"><span class="${ORC_TONES[orc.state]}">${ORC_WORDS[orc.state]}</span> · ${escapeHtml(orc.note)}</div>${shot}`;
  }

  const verdictWord = verdict => (verdict === 'pass' ? '<span class="ok">Passed</span>' : '<span class="bad">Failed</span>');

  // Where a failure went. One sent to the agent offers Retest once the run has
  // a new commit; Retest keeps the old result beside the step.
  function sentLine(step) {
    const sent = step.result?.sent;
    if (!sent) return '';
    const busy = state.busy.has('retest:' + step.id);
    const button = sent.retest ? ` · <button type="button" class="qa-inline-link" data-act="retest"${busy ? ' disabled' : ''}>Retest<span class="qa-visually-hidden"> step ${escapeHtml(step.number)}</span></button>` : '';
    return `<div class="qa-meta qa-sent">${sent.to === 'review' ? 'Added to your review' : 'Sent to the agent'}${button}</div>`;
  }

  // The result a Retest set aside: short in the list, in full on the open step.
  function previousHtml(step, full) {
    const previous = step.result?.previous;
    if (!previous) return '';
    if (!full) return step.result?.verdict ? '' : `<div class="qa-meta">${verdictWord(previous.verdict)} last time · testing again</div>`;
    const shots = previous.shots || [];
    return `<div class="qa-label">Last time</div><div class="qa-say">${verdictWord(previous.verdict)}${previous.note ? ` · <span class="qa-note">${escapeHtml(previous.note)}</span>` : ''}</div>
      ${shots.length ? `<div class="qa-shots">${shots.map(shot => `<span class="qa-shot"><a href="${escapeHtml(shot.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(shot.url)}" alt="Earlier screenshot ${escapeHtml(shot.path)}"></a></span>`).join('')}</div>` : ''}`;
  }
  // The notes pinned to elements of the page while testing this step, numbered
  // as their pins are.
  function elementNotesHtml(step) {
    const notes = step.result?.elementNotes || [];
    if (!notes.length) return '';
    const busy = state.busy.has('enote-remove:' + step.id);
    return `<div class="qa-label">Notes on elements</div><ol class="qa-enotes">${notes.map(note => `<li class="qa-enote" data-element-note="${escapeHtml(note.id)}">
        <span class="qa-enote-n" aria-hidden="true">${note.n}</span>
        <div class="qa-enote-body"><span class="qa-enote-what"><code>${escapeHtml(note.selector)}</code>${note.label ? ` · ${escapeHtml(note.label)}` : ''}${note.page ? ` · ${escapeHtml(note.page)}` : ''}</span>
          <span class="qa-enote-text">${escapeHtml(note.note)}</span>${note.sent ? ' <span class="qa-enote-sent">· Sent</span>' : ''}
          ${note.shot ? `<a href="${escapeHtml(note.shot.url)}" target="_blank" rel="noopener"><img class="qa-enote-shot" src="${escapeHtml(note.shot.url)}" alt="The element note ${note.n} is on"></a>` : ''}</div>
        <button type="button" class="qa-enote-remove" data-act="remove-element-note" data-note="${escapeHtml(note.id)}" aria-label="Remove note ${note.n}"${busy ? ' disabled' : ''}>×</button>
      </li>`).join('')}</ol>`;
  }

  const KIND = { page: ['page', 'Page'], command: ['cmd', 'Command'], mcp: ['mcp', 'MCP'], api: ['api', 'API'] };

  function screenshotsHtml(shots) {
    return shots.length ? `<div class="qa-shots">${shots.map(shot => `<span class="qa-shot"><a href="${escapeHtml(shot.url)}" target="_blank" rel="noopener"><img src="${escapeHtml(shot.url)}" alt="Screenshot ${escapeHtml(shot.path)}"></a><button type="button" class="qa-shot-remove" data-act="remove-shot" data-path="${escapeHtml(shot.path)}" aria-label="Remove this screenshot">×</button></span>`).join('')}</div>` : '';
  }

  function findingsHtml({ note, shots }) {
    const editing = state.editing?.stepId === FINDINGS;
    const error = state.errors['note:' + FINDINGS] || state.errors['shot:' + FINDINGS] || state.errors.capture;
    return `<section class="qa-writing" data-findings aria-label="Session notes">
      ${steps().length ? '<div class="qa-progress"><h2>Session notes</h2></div>' : ''}
      ${editing ? '<div data-note-slot></div>' : note ? `<div class="qa-say qa-note">${escapeHtml(note)}</div>` : ''}
      ${screenshotsHtml(shots)}
      <div class="qa-actions">
        ${state.editing ? '' : `<button type="button" class="qa-btn" data-act="session-note">${note ? 'Edit note' : 'Add a note'}</button>`}
        <button type="button" class="qa-btn quiet" data-act="attach"${state.busy.has('capture') ? ' disabled' : ''}>Attach screenshot</button>
        <input type="file" accept="image/png,image/jpeg" multiple hidden data-picture>
      </div>
      <small class="qa-quiet" data-picture-hint>${PICTURE_HINT}</small>
      ${error ? `<div class="qa-error" role="alert">${escapeHtml(error)}</div>` : ''}
    </section>`;
  }

  async function createRun() {
    if (state.editing) await saveNote(currentStep());
    if (state.editing || state.busy.size) return;
    if (await act({ action: 'create-run' }, 'create')) {
      announce('QA run created.');
      rail.querySelector('[data-act="finish"]')?.focus({ preventScroll: true });
    }
  }

  function currentHtml(step) {
    const result = step.result || {};
    const editing = state.editing?.stepId === step.id;
    const guided = director.current(step);
    const canJudge = !director.active() || (guided && director.waiting);
    const busy = state.busy.has('verdict:' + step.id) || director.busy;
    const shots = result.shots || [];
    const error = state.errors['verdict:' + step.id] || state.errors['note:' + step.id] || state.errors['shot:' + step.id] || state.errors['cmd:' + step.id] || state.errors['retest:' + step.id] || state.errors['enote-remove:' + step.id];
    const list = steps();
    const [kindClass, kindLabel] = KIND[step.kind] || ['page', step.kind];
    const position = `Step ${escapeHtml(step.number)} of ${list.length}`;
    return `<section class="qa-current${state.data.seeded ? ' seeded' : ''}" data-current-step="${escapeHtml(step.id)}" aria-labelledby="${railId}-current">
      <div class="qa-step-nav">
        <strong>${position}</strong>
        ${state.data.seeded ? '' : `<span class="qa-kind ${kindClass}">${escapeHtml(kindLabel)}</span>`}
        ${director.marker(step)}
        ${list.length > 1 ? `<button class="qa-icon-btn" type="button" data-act="previous-step" aria-label="Previous step" title="Previous step (↑)" aria-keyshortcuts="ArrowUp k"${step === list[0] ? ' disabled' : ''}>${CHEVRON_DOWN}</button>
        <button class="qa-icon-btn" type="button" data-act="next-step" aria-label="Next step" title="Next step (↓)" aria-keyshortcuts="ArrowDown j"${step === list.at(-1) ? ' disabled' : ''}>${CHEVRON_DOWN}</button>` : ''}
        ${embedded ? switcher.foldButton() : ''}
      </div>
      <div class="qa-body">
        <h2 class="qa-current-title" id="${railId}-current" tabindex="-1">${escapeHtml(step.title)}</h2>
        ${step.why ? `<div class="qa-label">Why check this</div><div class="qa-say">${inlineMarkdown(step.why)}</div>` : ''}
        ${step.kind === 'command' ? `<div class="qa-fullcmd mono">${escapeHtml(step.command || '')}</div>` : ''}
        ${step.kind === 'api' && step.api ? `<div class="qa-fullcmd mono">${escapeHtml(`${step.api.method} ${step.api.path}`)}</div>` : ''}
        ${step.setup ? `<div class="qa-label">Setup</div><div class="qa-say">${inlineMarkdown(step.setup)}</div>` : ''}
        ${step.do ? `${step.setup || step.why ? '<div class="qa-label">Do this</div>' : ''}<div class="qa-say">${inlineMarkdown(step.do)}</div>` : ''}
        ${step.expect ? `<div class="qa-label">Expected result</div><div class="qa-say">${inlineMarkdown(step.expect)}</div>` : ''}
        ${orcLine(step)}
        ${result.note && !editing ? `<div class="qa-label">Note</div><div class="qa-say qa-note">${escapeHtml(result.note)}</div>` : ''}
        ${screenshotsHtml(shots)}
        ${elementNotesHtml(step)}
        ${previousHtml(step, true)}
        ${sentLine(step)}
        ${director.warning(step)}
      </div>
      ${error ? `<div class="qa-error" role="alert">${escapeHtml(error)}</div>` : ''}
      ${editing ? '<div data-note-slot></div>' : `<div class="qa-actions${guided ? ' guided' : ''}">
        ${canJudge ? `<button type="button" class="qa-btn primary${result.verdict === 'pass' && !guided ? ' on' : ''}" data-act="pass" aria-keyshortcuts="p"${guided ? '' : ` aria-pressed="${result.verdict === 'pass'}"`}${busy ? ' disabled' : ''}>✓ ${guided ? 'Pass and continue' : 'Pass<kbd aria-hidden="true">P</kbd>'}</button>
        <button type="button" class="qa-btn fail${result.verdict === 'fail' ? ' on' : ''}" data-act="fail" aria-keyshortcuts="f" aria-pressed="${result.verdict === 'fail'}"${busy ? ' disabled' : ''}>✕ Fail${guided ? '' : '<kbd aria-hidden="true">F</kbd>'}</button>` : ''}
        <button type="button" class="qa-btn quiet" data-act="note"${state.editing ? ' disabled' : ''}>${result.note ? 'Edit note' : 'Add a note'}</button></div>`}
    </section>`;
  }

  // The row resumes the last page visited. Its shortcut always opens the
  // step's original page, even when that step isn't selected.
  const NAVIGATE_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>';

  function stepShortcut(step) {
    if (state.data.seeded) return '';
    if (step.kind === 'page' && step.url && !director.current(step)) {
      if (step.id === state.current) return `<button type="button" class="qa-icon-btn qa-back" data-act="step-page" aria-label="Go to this step's page" title="Go to this step's page"${awayFromStepPage(step) ? '' : ' hidden'}>${NAVIGATE_ICON}</button>`;
      if (step.path) return `<button type="button" class="qa-icon-btn qa-path-link" data-act="step-page" aria-label="Open ${escapeHtml(step.path)}" title="Open ${escapeHtml(step.path)}">${NAVIGATE_ICON}</button>`;
    }
    if (step.kind === 'command' && step.id !== state.current && !orcResult(step)) {
      const command = step.result?.command;
      if (command ? command.state !== 'running' && command.tail : !isChecked(step)) {
        return `<button type="button" class="qa-command-preview" data-act="command-preview" aria-expanded="${commandPreview === step.id}">${command ? 'Output' : 'Command'}${CHEVRON_DOWN}</button>`;
      }
    }
    return step.kind !== 'page' && KIND[step.kind] ? `<span class="qa-quiet">${KIND[step.kind][1]}</span>` : '';
  }

  function stepHtml(step) {
    const now = step.id === state.current;
    const outcome = stepOutcome(step);
    const settled = ['passed', 'failed'].includes(outcome?.state) ? outcome.state : null;
    const byOrc = Boolean(settled) && outcome.by === 'orc';
    const cls = settled === 'passed' ? 'done' : settled === 'failed' ? 'failed' : 'todo';
    const num = settled === 'passed' ? '✓' : settled === 'failed' ? '✕' : step.number;
    const numLabel = settled ? `Step ${step.number}, ${settled}${byOrc ? ' by Orc' : ''}` : `Step ${step.number}`;
    return `<li class="qa-step ${cls}${now ? ' now' : ''}${byOrc ? ' by-orc' : ''}" data-step="${escapeHtml(step.id)}"${now ? ' aria-current="step"' : ''}>
      <div class="qa-num" aria-hidden="true">${num}</div>
      <div class="qa-body">
        <div class="qa-title-row">
          <span class="qa-step-title" role="button" tabindex="0" data-act="select" aria-label="${escapeHtml(`${numLabel}: ${step.title}`)}">${escapeHtml(step.title)}</span>
          ${now ? '' : director.marker(step)}${stepShortcut(step)}
        </div>
        ${now ? '' : stepMeta(step)}
      </div></li>`;
  }

  // The pull request's address came from GitHub through the server; anything
  // that is not a web address is shown as text, never as a link.
  function prLink(pr) {
    const name = `${escapeHtml(pr.repo)}#${escapeHtml(pr.number)}`;
    return /^https:\/\//.test(pr.url || '')
      ? `<a class="mono" href="${escapeHtml(pr.url)}" target="_blank" rel="noopener">${name}</a>`
      : `<span class="mono">${name}</span>`;
  }

  // The QA steps, then the edge cases Orc found under their own heading. Their
  // numbers run on from the QA steps, so the second list starts where the first
  // stopped.
  function stepLists(list) {
    const qa = list.filter(step => step.group !== 'edge');
    const edge = list.filter(step => step.group === 'edge');
    const automatic = access.rows(edge.length);
    let html = `<ol class="qa-step-list">${qa.map(stepHtml).join('')}</ol>`;
    if (edge.length || automatic) {
      const count = automatic?.count ?? `${edge.filter(isChecked).length} of ${edge.length} checked`;
      const source = automatic?.source ?? `<p class="qa-source">Orc found these in the change. They are not in the ${isReview() ? 'pull request’s' : 'run’s'} QA section.</p>`;
      html += `<section class="qa-edge${automatic ? ' qa-access' : ''}" aria-labelledby="qa-edge-head">
        <h2 id="qa-edge-head" class="qa-edge-head"><span>Edge cases to test</span><span class="qa-edge-count">${count}</span></h2>
        ${source}
        ${automatic?.html ? `<ul class="qa-step-list">${automatic.html}</ul>` : ''}
        ${edge.length ? `<ol class="qa-step-list" start="${qa.length + 1}">${edge.map(stepHtml).join('')}</ol>` : ''}
      </section>`;
    }
    return html;
  }

  // "your note and screenshot", "your notes", or nothing, for what the
  // failures being sent actually carry.
  function carried(list) {
    const many = list.length > 1;
    const parts = [];
    if (list.some(step => step.result?.note)) parts.push(many ? 'notes' : 'note');
    if (list.some(step => step.result?.shots?.length)) parts.push(many ? 'screenshots' : 'screenshot');
    return parts.length ? ` with your ${parts.join(' and ')}` : '';
  }

  // What the footer says notes on elements become, beside any failures.
  function notesWords(count, review) {
    if (!count) return '';
    if (review) return count === 1 ? ' Your note on an element becomes a comment on its step.' : ' Your notes on elements become comments on their steps.';
    return count === 1 ? ' Your note on an element goes with its step.' : ' Your notes on elements go with their steps.';
  }

  // The footer's part in sending failed steps on: the button while they can
  // go, else why they cannot.
  function failureFoot(data) {
    const failures = data.failures;
    const all = toSend();
    if (!failures || !all.length) return { button: '', text: '' };
    const list = unsentFailures();
    const notes = all.reduce((sum, step) => sum + unsentNotes(step).length, 0);
    const what = list.length ? 'failures' : 'notes';
    const review = failures.target === 'review';
    if (failures.state === 'posted') return { button: '', text: `Your review is already on GitHub, so ${what} stay here.` };
    if (failures.state !== 'open') {
      return { button: '', text: review ? `${list.length ? 'Failures' : 'Notes'} can go into your review once it has a draft.` : `This run has finished, so ${what} can’t go to its agent.` };
    }
    const count = list.length;
    const words = sendingWords(all);
    const label = review ? `Add ${words} to your review` : `Send ${words} to the agent`;
    const with_ = carried(list);
    let text;
    if (!count) {
      text = review
        ? (notes === 1 ? 'The note becomes a comment on its step.' : 'The notes become comments on their steps.') + ' Nothing posts until you send the review.'
        : notes === 1 ? 'The note goes to the agent as a Chat message.' : 'The notes go to the agent as one Chat message.';
    } else {
      text = review
        ? (count === 1 ? `The failure becomes a comment${with_}.` : `The failures become comments${with_}.`) + notesWords(notes, true) + ' Nothing posts until you send the review.'
        : (count === 1 ? `The failure goes to the agent as a Chat message${with_}.` : `The failures go to the agent as one Chat message${with_}.`) + notesWords(notes, false);
    }
    const busy = state.busy.has('send');
    return { button: `<button type="button" class="qa-btn primary" data-act="send-failures"${busy ? ' disabled' : ''}>${busy ? (review ? 'Adding…' : 'Sending…') : escapeHtml(label)}</button>`, text };
  }

  const QA_TAG = '<span class="qa-tag">QA</span> ';
  const BACK_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';
  // Back to the run or the QA page in Orc, when QA took Orc's own tab.
  const backHash = () => {
    const from = search.get('from') || '';
    if (/^qa(\/|$)/.test(from)) return from;
    return isTemporary() ? '' : encodeURIComponent(runId) + (fromTab ? '/__qa__' : '');
  };
  const backHtml = () => (inPlace() ? `<a class="qa-icon-btn qa-home-btn" href="/#${escapeHtml(backHash())}" aria-label="Back to Orc" title="Back to Orc">${BACK_ICON}</a>` : '');

  function testButton(data) {
    if (data.finishedAt || data.writing) return '';
    return testerButton(data.tester, steps(), action => `data-act="${action}"${state.busy.has('test') ? ' disabled' : ''}`);
  }

  function renderRail() {
    const data = state.data;
    const oldList = rail.querySelector('.qa-steps');
    const keepScroll = oldList?.scrollTop || 0;
    const sameStep = oldList?.querySelector('[aria-current="step"]')?.dataset.step === state.current;
    const detailScroll = sameStep && rail.querySelector('.qa-current .qa-body')?.scrollTop;
    if (state.missing) {
      rail.innerHTML = `${embedded ? '' : `<div class="qa-rail-head"><div class="qa-title-bar">${backHtml()}${QA_TAG}</div></div>`}
        <div class="qa-empty-rail"><p>This run is not on this computer.</p></div>`;
      return;
    }
    if (!data) {
      rail.innerHTML = `${embedded ? '' : `<div class="qa-rail-head"><div class="qa-title-bar">${backHtml()}${QA_TAG}</div></div>`}
        <div class="qa-empty-rail"><p>${escapeHtml(state.loadError || 'Loading…')}</p></div>`;
      return;
    }
    const { run, progress = {} } = data;
    const pr = isReview() && run.pr ? run.pr : null;
    const total = progress.total ?? steps().length;
    const byOrc = testing(data.tester) || tried(steps());
    const passed = steps().filter(step => stepOutcome(step)?.state === 'passed').length;
    const failed = steps().filter(step => stepOutcome(step)?.state === 'failed').length;
    const checked = passed + failed;
    const complete = total > 0 && checked === total;
    const finished = Boolean(data.finishedAt);
    let list;
    if (data.writing) list = '<p class="qa-quiet qa-writing">Writing your QA steps…</p>';
    else if (!steps().length) {
      list = `<p class="qa-quiet qa-writing">${isFresh()
        ? 'Test freely in the tabs. Ask Greg to turn what you tried into steps you can rerun.'
        : 'No QA steps yet. Test in a tab, or ask Greg to write steps from the run’s change.'}</p>`;
    }
    else list = '';
    if (data.findings) list = findingsHtml(data.findings) + (total ? list : '');
    list += stepLists(steps());
    const heading = data.findings && !total ? 'Session notes' : 'QA steps';
    const count = total && byOrc ? testerWords(data.tester, steps()) : total ? `${checked} of ${total} checked` : isTemporary() ? 'Temporary' : data.findings ? 'Saved' : 'None yet';
    const testProblem = state.errors.test || data.tester?.error || data.tester?.unavailable;
    const footError = (isTemporary() && state.errors.create) || state.errors.finish || state.errors.send;
    const foot = isTemporary() ? {} : failureFoot(data);
    const results = `${passed} passed, ${failed} failed`;
    const summary = finished ? `Finished · ${results}`
      : isTemporary() ? 'Close to discard this session or create a run to keep it'
      : isFresh() ? 'This session keeps your notes and screenshots'
      : complete ? results : `Results stay with this ${isReview() ? 'review' : 'run'}`;
    const railHeadHtml = embedded ? `
        ${state.loadError ? `<p class="qa-source qa-error" role="status">${escapeHtml(state.loadError)}</p>` : ''}` : `<div class="qa-rail-head qa-run-head">
        <div class="qa-title-bar">${backHtml()}<h1 class="qa-title">${escapeHtml(run.title || run.id)}</h1>${switcher.foldButton()}</div>
        <div class="qa-context">
          ${pr ? `<div class="qa-crumb">${prLink(pr)}${pr.author ? `<span>by ${escapeHtml(pr.author)}</span>` : ''}</div>` : ''}
          ${switcher.button()}
        </div>
        <div class="qa-statuses">${appRows(data)}${testedWithRow(data.testedWith)}${linkedRow(data)}</div>
        ${state.loadError ? `<p class="qa-error" role="status">${escapeHtml(state.loadError)}</p>` : ''}
      </div>`;
    const current = currentStep();
    const compact = current && stacked.matches;
    const title = compact ? `<button type="button" data-act="toggle-steps" aria-controls="${railId}-list" aria-expanded="${choosingStep}"${editingListNote() ? ' disabled' : ''}>${heading}${CHEVRON_DOWN}</button>` : heading;
    const progressHtml = `<div class="qa-steps-head"><div class="qa-progress"><h2>${title}</h2><span${byOrc ? ' role="status"' : ''}>${escapeHtml(count)}</span></div>
        ${embedded && !current ? switcher.foldButton() : ''}
        ${testing(data.tester) && tabs.active.id !== 'live-test' ? '<button type="button" class="qa-link" data-act="watch-test">Watch</button>' : ''}
        ${director.progress(current, testButton(data))}
        ${total ? `<span class="qa-bar" role="progressbar" aria-label="Steps checked" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${checked}" aria-valuetext="${results}, ${total - checked} left">
          <i style="width:${100 * passed / total}%"></i><i class="qa-bar-failed" style="width:${100 * failed / total}%"></i></span>` : ''}</div>
      ${testProblem ? `<p class="qa-source qa-error" role="alert">${escapeHtml(testProblem)}</p>` : ''}
      ${director.error ? `<p class="qa-source qa-error" role="alert">${escapeHtml(director.error)}</p>` : ''}
      ${data.source === 'diff' && !data.writing ? '<p class="qa-source">No QA section in this pull request. Orc wrote these steps from the diff.</p>' : ''}
      ${data.seeded ? `<p class="qa-source">From the pull request’s QA section.${typing() ? ' Orc is adding pages, commands and edge cases as it reviews.' : ''}</p>` : ''}`;
    const detail = current && !choosingStep ? currentHtml(current) : '';
    rail.innerHTML = `${railHeadHtml}
      ${compact ? progressHtml + detail : detail + progressHtml}
      <div class="qa-steps" id="${railId}-list"${compact && !choosingStep ? ' hidden' : ''}>${list}</div>
      <div class="qa-rail-foot">
        ${foot.button || ''}
        ${isTemporary() ? `<button type="button" class="qa-btn primary" data-act="create-run"${state.busy.size ? ' disabled' : ''}>${state.busy.has('create') ? 'Creating…' : 'Create run'}</button>`
          : `<button type="button" class="qa-btn${complete && !finished && !foot.button ? ' primary' : ''}" data-act="${finished ? 'reopen' : 'finish'}"${state.busy.has('finish') || director.active() ? ' disabled' : ''}>${finished ? 'Reopen QA' : 'Finish QA'}</button>`}
        <span${foot.button ? ' class="qa-foot-full"' : ''}>${escapeHtml(summary)}.${foot.text ? ' ' + escapeHtml(foot.text) : ''}</span>
        ${footError ? `<div class="qa-error">${escapeHtml(footError)}</div>` : ''}
      </div>`;
    const slot = rail.querySelector('[data-note-slot]');
    if (slot && state.editing) slot.replaceWith(state.editing.node);
    const index = rail.querySelector('.qa-steps');
    if (detailScroll && detail) rail.querySelector('.qa-current .qa-body').scrollTop = detailScroll;
    index.scrollTop = keepScroll;
    if (!index.hidden && (!sameStep || oldList?.hidden)) index.querySelector('[aria-current="step"]')?.scrollIntoView({ block: 'nearest' });
  }

  // Letting go of a drag-select or a double-click in a step is a click on it
  // too. Picking the step redraws the list and would drop the selection before
  // Cmd+C could copy it. WebKit keeps an old selection through a plain click
  // inside it, so a press that did not move still counts as a click.
  let pressedAt = null;
  rail.addEventListener('pointerdown', event => { pressedAt = [event.clientX, event.clientY]; });

  function selectingText(event) {
    const selection = getSelection();
    if (!event.detail || !selection || selection.isCollapsed || !rail.contains(selection.anchorNode)) return false;
    const moved = pressedAt && Math.hypot(event.clientX - pressedAt[0], event.clientY - pressedAt[1]) > 3;
    return moved || event.detail > 1;
  }

  // The open step needs no redraw, so clicking it keeps what is selected in it.
  function pickStep(id, focus) {
    if (id !== state.current || choosingStep) return setCurrent(id, { focus });
    tabs.selectQa();
    if (focus) rail.querySelector(`[data-step="${CSS.escape(id)}"] .qa-step-title`)?.focus();
  }

  rail.addEventListener('click', event => {
    if (state.data?.reproduction) return;
    if (event.target.closest('[data-guide], .qag-menu')) return;
    const control = event.target.closest('[data-act]');
    const row = event.target.closest('.qa-step');
    if (row?.dataset.accessId) {
      const id = row.dataset.accessId;
      const action = control?.dataset.act;
      if (action === 'access-open' || action === 'access-retry') return access.send(action.slice(7), { id });
      if (action === 'access-note') return openNote(state.data.access.rows.find(item => item.id === id), true);
      if (!event.target.closest('.qa-note-editor') && !selectingText(event)) return access.toggle(id);
    }
    const step = row ? stepById(row.dataset.step) : currentStep();
    if (!control) {
      if (row && !event.target.closest('a, textarea, input') && !selectingText(event)) pickStep(row.dataset.step, false);
      return;
    }
    const act_ = control.dataset.act;
    if (act_ === 'toggle-steps') {
      choosingStep = !choosingStep;
      render();
      return;
    }
    if (act_ === 'command-preview') {
      commandPreview = commandPreview === step.id ? null : step.id;
      render();
      return;
    }
    if (act_ === 'previous-step' || act_ === 'next-step') return moveStep(act_ === 'next-step' ? 1 : -1, false);
    if (act_ === 'select') { if (step && !selectingText(event)) pickStep(step.id, true); return; }
    if (act_ === 'step-page') return goToStepPage(step);
    if (act_ === 'pass' || act_ === 'fail') return setVerdict(step, act_);
    if (act_ === 'retest') return retest(step);
    if (act_ === 'send-failures') return sendFailures();
    if (act_ === 'test' || act_ === 'stop-test') return act({ action: act_ }, 'test');
    if (act_ === 'watch-test') return watchTest();
    if (act_ === 'create-run') return createRun();
    if (act_ === 'session-note') return openNote(sessionNotes());
    if (act_ === 'attach') return rail.querySelector('[data-picture]').click();
    if (act_ === 'note') return openNote(step);
    if (act_ === 'note-save') return saveNote(currentStep());
    if (act_ === 'note-cancel') { state.editing = null; render(); return; }
    if (act_ === 'remove-shot') {
      const id = control.closest('[data-findings]') ? FINDINGS : step.id;
      return act({ action: 'remove-screenshot', step: id, path: control.dataset.path }, 'shot:' + id);
    }
    if (act_ === 'remove-element-note') return act({ action: 'remove-element-note', step: step.id, id: control.dataset.note }, 'enote-remove:' + step.id);
    if (act_ === 'run' || act_ === 'stop') {
      if (control.dataset.step !== state.current) setCurrent(control.dataset.step);
      return act({ action: act_, step: control.dataset.step }, 'cmd:' + control.dataset.step);
    }
    if (act_ === 'app') return act({ action: 'app', target: control.dataset.target, do: control.dataset.do }, 'app:' + control.dataset.target);
    if (act_ === 'linked') return act({ action: 'linked', do: control.dataset.do }, 'linked');
    if (act_ === 'link-open' || act_ === 'link-cancel') {
      state.linkPicking = act_ === 'link-open';
      render();
      if (state.linkPicking) rail.querySelector('[data-linked-pick]')?.focus();
      return;
    }
    if (act_ === 'open-qa') {
      if (onSwap) onSwap(control.dataset.run);
      else location.assign('/qa/' + encodeURIComponent(control.dataset.run));
      return;
    }
    if (act_ === 'copy-fix') return copyFix(control);
    if (act_ === 'open-run') return openRun(control.dataset.hash);
    if (act_ === 'finish' || act_ === 'reopen') {
      return act({ action: act_ }, 'finish').then(done => {
        if (done) announce(act_ === 'finish' ? 'QA finished.' : 'QA reopened.');
      });
    }
  });

  function inSessionNotes(target) {
    return target.closest(steps().length ? '[data-findings]' : '.qa-steps, .qa-steps-head');
  }

  document.addEventListener('paste', event => {
    if (!isActive() || event.defaultPrevented || !event.clipboardData?.files.length) return;
    if (!rail.querySelector('[data-findings]')?.getClientRects().length) return;
    if (event.target !== document.body && !inSessionNotes(event.target)) return;
    const files = [...event.clipboardData.files].filter(file => file.type.startsWith('image/'));
    if (!files.length) return;
    event.preventDefault();
    addPictures(files);
  }, { signal });

  function dragHint(active) {
    const hint = rail.querySelector('[data-picture-hint]');
    const text = active ? 'Release to attach screenshots.' : PICTURE_HINT;
    if (hint && hint.textContent !== text) hint.textContent = text;
  }

  rail.addEventListener('dragover', event => {
    if (!state.data?.findings || !event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    const active = Boolean(inSessionNotes(event.target));
    event.dataTransfer.dropEffect = active ? 'copy' : 'none';
    dragHint(active);
  });
  rail.addEventListener('dragleave', event => {
    if (!rail.contains(event.relatedTarget)) dragHint(false);
  });
  rail.addEventListener('drop', event => {
    dragHint(false);
    if (!state.data?.findings || !event.dataTransfer?.files.length) return;
    event.preventDefault();
    if (inSessionNotes(event.target)) addPictures(event.dataTransfer.files);
  });

  // Picking a run links it, or swaps the linked run for it: QA stops the old
  // one's server and starts the new one's on its branch.
  rail.addEventListener('change', event => {
    if (event.target.matches('[data-picture]') && event.target.files.length) return addPictures(event.target.files);
    const select = event.target.closest?.('[data-linked-pick]');
    if (!select || !select.value || select.value === state.data?.linked?.runId) return;
    act({ action: 'linked', do: 'link', run: select.value }, 'linked').then(done => {
      if (!done) return;
      state.linkPicking = false;
      announce('Testing with ' + (done.linked?.title || 'the linked run') + '.');
    });
  });

  rail.addEventListener('keydown', event => {
    if (event.target.matches?.('.qa-step-title') && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      event.target.click();
      return;
    }
    if (event.target.id === 'qa-note-input' && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      saveNote(currentStep());
    } else if (event.target.id === 'qa-note-input' && event.key === 'Escape') {
      state.editing = null;
      render();
    }
  });

  document.addEventListener('keydown', event => {
    if (!isActive() || (tabs.active !== tabs.qa && tabs.active.id !== 'guided') || state.editing) return;
    if (inGuide() && !root.contains(event.target)) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || event.target.closest?.('dialog[open], .qa-switch-menu')) return;
    if (event.target.closest?.('input, textarea, select, pre, [contenteditable=""], [contenteditable="true"], .qa-term-host, .xterm')) return;
    const step = currentStep();
    if (!step) return;
    const key = event.key;
    if (key === 'ArrowDown' || key === 'j' || key === 'ArrowUp' || key === 'k') {
      event.preventDefault();
      moveStep(key === 'ArrowDown' || key === 'j' ? 1 : -1, true);
    } else if (!choosingStep && (key === 'p' || key === 'f')) {
      event.preventDefault();
      setVerdict(step, key === 'p' ? 'pass' : 'fail');
    }
  }, { signal });

  // ---------- pane ----------

  // The page view is built once and kept: hiding it keeps the iframe's page.
  const pageView = document.createElement('section');
  pageView.className = 'qa-view qa-page-view';
  const PEEK_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M9 4v16"/></svg>';
  const RETURN_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6v5a4 4 0 0 1-4 4H4m5-5-5 5 5 5"/></svg>';
  const BACK_CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 5l-7 7 7 7"/></svg>';
  const CLOSE_X = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>';
  const CHEVRON_DOWN = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  pageView.innerHTML = `<div class="qa-toolbar">
      ${embedded ? `<button type="button" class="qa-peek" data-qa-fold aria-label="Show steps" aria-controls="${railId}" aria-expanded="false" hidden>${PEEK_ICON}<span class="qa-peek-count"></span><strong class="qa-peek-title"></strong></button>` : ''}
      <button type="button" class="qa-nav" data-act="back" aria-label="Back" title="Back">${BACK_CHEVRON}</button>
      <button type="button" class="qa-nav" data-act="forward" aria-label="Forward" title="Forward">${BACK_CHEVRON}</button>
      <button type="button" class="qa-nav" data-act="reload" aria-label="Reload" title="Reload"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v6h-6m6 0a8 8 0 1 0-1 5"/></svg></button>
      <button type="button" class="qa-btn qa-return-step" data-act="step-page" aria-label="Go to current step" title="Go to current step">${RETURN_ICON}<span class="qa-wide-label">Go to current step</span></button>
      <label class="qa-url mono" for="${railId}-address"><span class="qa-host"></span><input class="qa-path" id="${railId}-address" aria-label="Address" spellcheck="false" autocomplete="off" autocapitalize="off">
        <span class="same-page-toggle" title="Open this page on another branch" hidden>${CHEVRON_DOWN}</span></label>
      <button type="button" class="qa-btn qa-glyph" data-act="test-as" aria-label="Test as another user" aria-haspopup="dialog" hidden><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.5" cy="8" r="3.7"/><path d="M3 20c0-3.7 2.8-6 6.5-6 1.5 0 2.8.4 3.9 1M14 18.5h7m-3-3 3 3-3 3"/></svg></button>
      <span class="qa-plugin-buttons"></span>
      <span class="qa-capture"><button type="button" class="qa-btn qa-glyph" data-act="screenshot" aria-label="Capture screenshot" title="Capture screenshot"><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 6.5h4l1.7-2.8h6.6L17 6.5h4v13H3z"/><circle cx="12" cy="13" r="3.7"/></svg></button><span class="qa-capture-notice" role="status" data-qa-cutout hidden></span></span>
      <button type="button" class="qa-btn qa-glyph" data-act="devtools" aria-label="Open developer tools" title="Developer tools: console, network and elements, in their own window" hidden><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 10l3 2.5L7 15M12.5 15h4"/></svg></button>
      <button type="button" class="qa-btn quiet" data-act="open-external" aria-label="Open in browser" title="Open in browser"><span class="qa-wide-label">Open in browser</span><span aria-hidden="true">↗</span></button>
    </div>
    <div class="qa-page-error qa-error" hidden></div>
    <div class="qa-page-empty" hidden></div>
    <div class="qa-beside-edge" hidden></div>
    <div id="qa-browser-viewport" class="qa-viewport"></div>`;
  const peek = pageView.querySelector('.qa-peek');
  const viewport = pageView.querySelector('#qa-browser-viewport');
  const pageEmpty = pageView.querySelector('.qa-page-empty');
  const addressInput = pageView.querySelector('input.qa-path');
  const previewToggle = pageView.querySelector('.same-page-toggle');
  const pluginButtons = pageView.querySelector('.qa-plugin-buttons');
  let frame = null;

  // The element inspector (js/qa-inspector.js): Inspect and Annotate in the
  // toolbar, the Elements panel under the page, and notes pinned to elements,
  // which belong to the current step.
  const inspector = createInspector({
    pageView, viewport, frame: () => frame, native: () => Boolean(nativeBridge()), post, announce,
    toolbar: { bar: pageView.querySelector('.qa-toolbar'), devtools: pageView.querySelector('[data-act="devtools"]') },
    step: currentStep, tabId: () => tabs.active.id,
    notes: () => currentStep()?.result?.elementNotes || [],
    addNote: addElementNote,
    syncCutouts: () => greg?.syncCutouts(),
    onDesign: message => dock?.onDesign?.(message),
    isActive,
  });

  // A pin on the page points at its note in the rail.
  document.addEventListener('orc-qa-element-note', event => {
    if (!isActive()) return;
    const row = rail.querySelector(`[data-element-note="${CSS.escape(event.detail?.id || '')}"]`);
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    row.classList.add('is-pointed');
    setTimeout(() => row.classList.remove('is-pointed'), 1600);
  }, { signal });
  let pageTarget = null;     // { stepId, url } the browser was last pointed at
  // stepId → { from, url, custom }: the page a step or Browser tab was left on.
  // Browser tabs keep their navigated URL across app start/stop; QA steps keep
  // it while their own URL (`from`) is unchanged or while on a custom URL.
  const visited = new Map();

  function keptPage(step) {
    const kept = visited.get(step.id);
    if (!kept) return null;
    return step.browserTab || kept.custom || kept.from === step.url ? kept : null;
  }

  function stepTarget(step) {
    return keptPage(step)?.url || step.url;
  }

  function keepPage(step, url, { custom } = {}) {
    const prev = visited.get(step.id);
    visited.set(step.id, {
      from: step.url,
      url,
      custom: custom !== undefined ? Boolean(custom) : Boolean(prev?.custom),
    });
    pageTarget = { stepId: step.id, url };
  }

  // The app's own pages: its host or any subdomain of it (admin.<host>), on the
  // same scheme and port. Other sites open in the normal browser instead.
  function sameApp(url, appUrl) {
    let page, app;
    try { page = new URL(url); app = new URL(appUrl); } catch { return false; }
    return page.protocol === app.protocol && page.port === app.port
      && (page.hostname === app.hostname || page.hostname.endsWith('.' + app.hostname));
  }

  // The address the browser area shows for a step: where the native browser
  // has gone, else the page the step was pointed at.
  const shownPage = step => (nativeBridge() && paneStep()?.id === step.id && state.nativeState?.url ? state.nativeState.url : stepTarget(step));

  const sameAddress = (a, b) => {
    try { return new URL(a).href === new URL(b).href; } catch { return a === b; }
  };

  // Whether the browser shows something other than the step's own page.
  function awayFromStepPage(step) {
    if (!step || step.kind !== 'page' || !step.url || !state.data || pageEmptyState(step)) return false;
    return !sameAddress(shownPage(step), step.url);
  }

  // Back to a step's own page, forgetting where it had wandered to. A step that
  // is not selected yet is selected first.
  function goToStepPage(step) {
    if (!step || step.kind !== 'page' || !step.url) return;
    tabs.selectQa();
    visited.delete(step.id);
    pageTarget = null;
    setCurrent(step.id);
    announce(`Back to step ${step.number}'s page.`);
  }

  function isLocalHost(hostname) {
    const lower = String(hostname || '').toLowerCase();
    return lower === 'localhost' || lower === '127.0.0.1' || lower === '[::1]' || lower === '::1'
      || /\.(localhost|test|local)$/.test(lower);
  }

  function defaultScheme(hostname, appUrl) {
    if (appUrl) {
      try {
        const app = new URL(appUrl);
        const lower = hostname.toLowerCase();
        if (lower === app.hostname.toLowerCase() || lower.endsWith('.' + app.hostname.toLowerCase())) {
          return app.protocol;
        }
      } catch {}
    }
    return isLocalHost(hostname) ? 'http:' : 'https:';
  }

  // What the tester typed, as an http/https address: a full URL, a bare host
  // (local hosts default to http://, others to https://), or a relative path
  // against the running app (or current page for a leading slash).
  function typedAddress(text, appUrl, currentUrl = null) {
    const value = String(text || '').trim();
    if (!value) return null;
    let raw = value;
    let base = appUrl || null;
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
      // Explicit hierarchical scheme; validated below.
    } else if (/^[a-z][a-z0-9+.-]*:(?!\d+(?:[/?#]|$))/i.test(raw)) {
      // Non-web scheme such as javascript:, data:, mailto:.
      return null;
    } else {
      const hostMatch = /^(\[::1\](?::\d+)?|localhost(?::\d+)?|[a-z0-9-]+(?:\.[a-z0-9-]+)*:\d+|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:[/?#]|$)/i.exec(raw);
      if (hostMatch) {
        const hostPart = hostMatch[1].replace(/:\d+$/, '');
        raw = `${defaultScheme(hostPart, appUrl)}//${raw}`;
        base = null;
      } else if (appUrl) {
        raw = raw.startsWith('/') ? raw : '/' + raw;
      } else if (raw.startsWith('/') && currentUrl) {
        base = currentUrl;
      } else {
        return null;
      }
    }
    let url;
    try { url = base ? new URL(raw, base) : new URL(raw); } catch { return null; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return { url: url.href, inApp: Boolean(appUrl && sameApp(url.href, appUrl)) };
  }

  // The plugins' page scripts reach the app before its first navigation, so
  // the first page already runs them.
  const qaPlugins = qaBrowserPlugins();
  let pageScriptsSent = null;
  function sendPageScripts() {
    pageScriptsSent ??= loadPageScripts(qaPlugins).then(scripts => {
      if (scripts.length) post({ action: 'page-scripts', scripts });
    });
    return pageScriptsSent;
  }

  function pointBrowser(url) {
    if (nativeBridge()) {
      state.nativeState = null;
      state.pluginOpen.clear();
      if (!qaPlugins.length) return post({ action: 'navigate', url });
      const tab = tabs.active;
      sendPageScripts().then(() => { if (tab === tabs.active && pageTarget?.url === url) post({ action: 'navigate', url }); });
      return;
    }
    if (!frame) {
      frame = document.createElement('iframe');
      frame.title = 'The app under test';
      viewport.prepend(frame);
      layOutPage();
    }
    const ask = ++reachAsk;
    reachable(url).then(found => {
      if (ask !== reachAsk) return;
      frame.src = found;
      showReachProblem(null);
    }, failure => {
      if (ask !== reachAsk) return;
      frame.removeAttribute('src');
      showReachProblem(failure.message);
    });
  }

  // Only the latest page asked for lands in the frame.
  let reachAsk = 0;
  function showReachProblem(text) {
    if ((state.errors.reach || null) === text) return;
    if (text) state.errors.reach = text;
    else delete state.errors.reach;
    renderPane();
  }

  const otherView = document.createElement('section');
  otherView.className = 'qa-view qa-other-view';

  function pageEmptyState(step) {
    if (keptPage(step)?.custom) return null;
    const app = state.data.app || {};
    if (app.state === 'none' && !app.canStart) {
      const setup = app.blocked?.fix?.setupProject || null;
      return { text: setup ? null : "Orc can't start this app.", blocked: app.blocked, setupProject: setup };
    }
    if (app.state === 'starting') {
      return { text: { recreate: 'Recreating the worktree and starting its app…', setup: 'Checking out the PR and starting its app…' }[app.startAction] || 'Starting the app…' };
    }
    if (app.state !== 'running') {
      const action = app.startAction;
      return {
        text: action === 'recreate' ? "This run's worktree was removed. Orc can make it again from its branch."
          : action === 'setup' ? "This review has no checkout of the PR yet. Orc can check it out into its own worktree and start its app."
            : 'The app is not running.',
        detail: app.state === 'error' ? app.error : null,
        button: app.canStart ? ({ recreate: 'Recreate and start', setup: 'Set up' }[action] || 'Start the app') : null,
      };
    }
    if (!step.url) return { text: 'This step has no page to open. Follow it in your own browser.' };
    return null;
  }

  // The address bar's host and path: the page the browser shows, else the app's
  // host and the step's path.
  function toolbarAddress(step) {
    const shown = shownPage(step);
    return shown ? splitUrl(shown) : { host: hostOf(state.data.app?.url), path: step.path || '' };
  }

  function updatePageToolbar() {
    const step = paneStep();
    if (!step || step.kind !== 'page') return;
    const native = nativeBridge();
    const shown = shownPage(step);
    const { host, path } = toolbarAddress(step);
    pageView.querySelector('.qa-host').textContent = host;
    if (document.activeElement !== addressInput) addressInput.value = path;
    const previews = Boolean(localPreviews() && state.data.app?.state === 'running' && state.data.app.url && host);
    if (previewToggle.hidden === previews) {
      previewToggle.hidden = !previews;
      if (previews) {
        addressInput.setAttribute('role', 'combobox');
        addressInput.setAttribute('aria-autocomplete', 'list');
        addressInput.setAttribute('aria-expanded', 'false');
      } else {
        addressInput.blur();
        for (const attr of ['role', 'aria-autocomplete', 'aria-expanded']) addressInput.removeAttribute(attr);
      }
    }
    addressInput.placeholder = host || path ? '' : 'Enter a web address';
    const empty = Boolean(pageEmptyState(step));
    addressInput.disabled = false;
    pageView.querySelector('[data-act="back"]').disabled = !native || empty || !state.nativeState?.canGoBack;
    pageView.querySelector('[data-act="forward"]').disabled = !native || empty || !state.nativeState?.canGoForward;
    pageView.querySelector('[data-act="reload"]').disabled = empty;
    const away = awayFromStepPage(step);
    const returnBtn = pageView.querySelector('[data-act="step-page"]');
    const returnLabel = embedded && step.number ? `Return to step ${step.number}` : 'Go to current step';
    returnBtn.disabled = !away;
    returnBtn.setAttribute('aria-label', returnLabel);
    returnBtn.title = embedded && step.path ? `Open ${step.path}` : returnLabel;
    const labelSpan = returnBtn.querySelector('.qa-wide-label');
    if (labelSpan) labelSpan.textContent = returnLabel;
    const icon = rail.querySelector('.qa-step.now .qa-back');
    if (icon && tabs.active === tabs.qa) icon.hidden = !away;
    returnBtn.hidden = tabs.active !== tabs.qa || !away;
    const shot = pageView.querySelector('[data-act="screenshot"]');
    shot.disabled = empty || state.busy.has('capture');
    const shotTitle = state.data?.findings ? 'Add screenshot to session notes'
      : inGuide() && currentStep() ? `Save screenshot to step ${currentStep().number}` : 'Capture screenshot';
    shot.title = shotTitle;
    shot.setAttribute('aria-label', shotTitle);
    pageView.querySelector('[data-act="open-external"]').disabled = !shown;
    // Only the app's own browser has Web Inspector; a plain browser tab
    // already has its own developer tools.
    const devtools = pageView.querySelector('[data-act="devtools"]');
    devtools.hidden = !native;
    devtools.disabled = empty || !shown;
    const testAs = pageView.querySelector('[data-act="test-as"]');
    testAs.hidden = !state.data.access?.profiles?.length;
    testAs.disabled = empty || !shown || access.busy() || !sameApp(shown, appAddress());
    testAs.title = !empty && access.busy() ? 'Test as another user, once Orc finishes checking access' : 'Test as another user';
    updatePluginButtons(native && !empty && shown ? buttonsFor(qaPlugins, shown) : []);
    inspector.sync({ available: !empty && Boolean(shown) && !pageView.hidden });
    pageView.querySelector('.qa-url').setAttribute('aria-busy', String(Boolean(native && state.nativeState?.loading)));
  }

  // Plugin buttons run code in the page, which only the native browser can do,
  // so the iframe a plain browser tab shows never gets them.
  function updatePluginButtons(buttons) {
    const key = buttons.map(button => `${button.plugin}/${button.id}:${button.label}`).join('|');
    if (pluginButtons.dataset.key !== key) {
      pluginButtons.dataset.key = key;
      pluginButtons.innerHTML = buttons.map(button => `<button type="button" class="qa-btn qa-plugin-btn" data-act="plugin-button"
        data-plugin="${escapeHtml(button.plugin)}" data-button="${escapeHtml(button.id)}"><span class="qa-plugin-dot" aria-hidden="true"></span>${escapeHtml(button.label)}</button>`).join('');
    }
    for (const control of pluginButtons.querySelectorAll('[data-act="plugin-button"]')) {
      const open = state.pluginOpen.has(`${control.dataset.plugin}/${control.dataset.button}`);
      control.classList.toggle('on', open);
      control.setAttribute('aria-pressed', String(open));
    }
  }

  function pressPluginButton(control) {
    const box = control.getBoundingClientRect();
    const page = viewport.getBoundingClientRect();
    post({
      action: 'plugin-button', plugin: control.dataset.plugin, button: control.dataset.button,
      center: Math.round(box.left + box.width / 2 - page.left),
    });
  }

  let pageEmptyHtml = null;

  function renderPageView(step) {
    const empty = pageEmptyState(step);
    if (empty) {
      const app = state.data.app || {};
      const problem = app.state !== 'running' && !empty.setupProject ? stoppedProblem(app) : null;
      if (problem) {
        // Redrawn only when it changes, so a poll never steals the terminal's
        // focus or closes the log the person opened.
        const again = problem.process === 'install' && app.startAction === 'start' ? 'Try the install again' : empty.button;
        const html = `${setupStoppedHtml(app, problem, again ? `<button type="button" class="qa-btn" data-act="start-app"${state.busy.has('app:pr') ? ' disabled' : ''}>${again}</button>` : '')}
          ${state.errors['app:pr'] ? `<p class="qa-error">${escapeHtml(state.errors['app:pr'])}</p>` : ''}`;
        if (html !== pageEmptyHtml || pageEmpty.querySelector('[data-fix-term-slot]')) {
          pageEmptyHtml = html;
          pageEmpty.innerHTML = html;
        }
        placeFixTerminal(app);
      } else if (empty.setupProject) {
        pageEmptyHtml = null;
        closeFixTerminal();
        const node = serverSetupNode(empty.setupProject);
        const appError = state.errors['app:pr'] || '';
        const shownError = pageEmpty.querySelector('.qa-setup-app-error')?.textContent || '';
        if (!pageEmpty.contains(node) || shownError !== appError) {
          pageEmpty.innerHTML = `<div data-setup-slot></div>${appError ? `<p class="qa-error qa-setup-app-error">${escapeHtml(appError)}</p>` : ''}`;
          pageEmpty.querySelector('[data-setup-slot]').replaceWith(node);
        }
      } else {
        pageEmptyHtml = null;
        closeFixTerminal();
        pageEmpty.innerHTML = `${empty.text ? `<p class="qa-empty-text">${escapeHtml(empty.text)}</p>` : ''}
          ${blockedNote(empty.blocked)}
          ${empty.detail ? `<p class="qa-error">${escapeHtml(empty.detail)}</p>` : ''}
          ${problemLines(state.data.app || {})}
          ${empty.button ? `<button type="button" class="qa-btn primary" data-act="start-app"${state.busy.has('app:pr') ? ' disabled' : ''}>${empty.button}</button>` : ''}
          ${state.errors['app:pr'] ? `<p class="qa-error">${escapeHtml(state.errors['app:pr'])}</p>` : ''}`;
      }
    }
    if (!empty) {
      pageEmptyHtml = null;
      closeFixTerminal();
    }
    pageEmpty.hidden = !empty;
    // An app this device can't reach leaves only the reason, not a blank frame.
    viewport.hidden = Boolean(empty || state.errors.reach);
    const pageError = state.errors['shot:' + step.id] || state.errors.reach;
    const errorBox = pageView.querySelector('.qa-page-error');
    errorBox.hidden = !pageError;
    errorBox.textContent = pageError || '';
    if (!empty) {
      const target = stepTarget(step);
      if (!pageTarget || pageTarget.stepId !== step.id || pageTarget.url !== target) {
        pageTarget = { stepId: step.id, url: target };
        pointBrowser(target);
      }
    } else {
      pageTarget = null;
    }
    updatePageToolbar();
  }

  pageView.addEventListener('click', event => {
    const control = event.target.closest('[data-act]');
    const step = paneStep();
    if (!control || !step) return;
    const what = control.dataset.act;
    if (what === 'back' || what === 'forward') post({ action: what });
    else if (what === 'reload') {
      const target = stepTarget(step);
      if (nativeBridge()) post({ action: 'reload' });
      else if (frame && target) pointBrowser(target);
    } else if (what === 'step-page') goToStepPage(step);
    else if (what === 'screenshot') capturePage();
    else if (what === 'devtools') post({ action: 'devtools' });
    else if (what === 'test-as') access.testAs(toolbarAddress(step).path);
    else if (what === 'plugin-button') pressPluginButton(control);
    else if (what === 'open-external') openExternal(shownPage(step));
    else if (what === 'start-app') act({ action: 'app', target: 'pr', do: 'start' }, 'app:pr');
    else if (what === 'copy-fix') copyFix(control);
    else if (what === 'setup-fix') act({ action: 'setup-fix', do: 'run', fix: control.dataset.fix }, 'fix');
    else if (what === 'fix-terminal') act({ action: 'setup-fix', do: 'terminal' }, 'fix');
    else if (what === 'reveal-log') revealLog(control.dataset.path);
    else if (what === 'open-run') openRun(control.dataset.hash);
  });
  pageView.addEventListener('toggle', event => {
    if (event.target.matches?.('.qa-fix-log')) fixLogOpen = event.target.open;
  }, true);

  function editableAddress(step) {
    const shown = shownPage(step);
    if (!shown) {
      const { host, path } = toolbarAddress(step);
      return host + path;
    }
    try {
      const parsed = new URL(shown);
      const appUrl = state.data?.app?.url || step.url || null;
      if (parsed.protocol !== defaultScheme(parsed.hostname, appUrl)) return parsed.href;
      return parsed.host + parsed.pathname + parsed.search + parsed.hash;
    } catch {
      return shown;
    }
  }

  // The address bar: click to edit the whole address, host included; Enter goes
  // there, Esc puts back the current address.
  previewToggle.onmousedown = event => event.preventDefault();
  previewToggle.onclick = event => {
    event.preventDefault();
    if (document.activeElement === addressInput) addressInput.blur();
    else addressInput.focus();
  };
  // WebKit would move the caret after focus selects the address. Keep the
  // selection for paste on the first click and let the next place the caret.
  addressInput.addEventListener('mousedown', event => {
    if (event.button !== 0 || document.activeElement === addressInput) return;
    event.preventDefault();
    addressInput.focus();
  });
  addressInput.addEventListener('focus', () => {
    addressInput.closest('.qa-url').classList.add('editing');
    const step = paneStep();
    if (step) addressInput.value = editableAddress(step);
    addressInput.select();
    if (step && !previewToggle.hidden) {
      const shown = shownPage(step) || state.data.app.url;
      const { host, origin } = new URL(shown);
      openSamePage({ input: addressInput, pane, tabs, runId, shown, host, origin,
        appOrigin: new URL(state.data.app.url).origin, updateCutouts: () => greg?.syncCutouts() });
    }
  });
  addressInput.addEventListener('blur', () => {
    addressInput.closest('.qa-url').classList.remove('editing');
    updatePageToolbar();
  });
  addressInput.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      addressInput.blur();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const step = paneStep();
      if (!step) return;
      const appUrl = state.data?.app?.url || (step.browserTab ? null : step.url) || null;
      const address = typedAddress(addressInput.value, appUrl, shownPage(step));
      if (!address) {
        return announce(appUrl
          ? 'Type a web address, or a path such as /settings.'
          : 'Type a web address such as https://example.com or localhost:3000.');
      }
      const custom = !address.inApp || Boolean(pageEmptyState(step));
      delete state.errors.reach;
      keepPage(step, address.url, { custom });
      pointBrowser(address.url);
      renderPane();
      syncViewport();
      addressInput.blur();
    }
  });

  function renderCommandView(step) {
    const command = step.result?.command;
    const running = command?.state === 'running';
    const busy = state.busy.has('cmd:' + step.id);
    const button = running
      ? `<button type="button" class="qa-btn" data-act="stop"${busy ? ' disabled' : ''}>■ Stop</button>`
      : `<button type="button" class="qa-btn${command ? '' : ' primary'}" data-act="run"${busy ? ' disabled' : ''}>${command ? '↻ Run again' : '▶ Run'}</button>`;
    let status = '';
    if (command?.state === 'done') {
      const ok = command.exitCode === 0;
      status = `<span class="${ok ? 'ok' : 'bad'}">Exit ${escapeHtml(command.exitCode)}</span>${command.durationMs != null ? ' · ' + seconds(command.durationMs) : ''}`;
    } else if (command?.state === 'stopped') status = `<span class="bad">Stopped</span>${command.durationMs != null ? ' · ' + seconds(command.durationMs) : ''}`;
    else if (command?.state === 'failed') status = '<span class="bad">It could not start.</span>';
    else if (running) status = '<span class="run">Running…</span>';
    const log = command && !running && command.logUrl ? `<a href="${escapeHtml(command.logUrl)}" target="_blank" rel="noopener" data-text-stage data-text-title="${escapeHtml(step.title || step.command || 'Command log')}" data-text-path="${escapeHtml(command.logUrl.replace(/^\/runs\/[^/]+\//, ''))}" data-copy-label="Copy log">Open the full log</a>` : '';
    const output = otherView.querySelector('.qa-output');
    const stick = !output || running || output.scrollTop + output.clientHeight >= output.scrollHeight - 8;
    const keep = output?.scrollTop || 0;
    const cmdScroll = otherView.querySelector('.qa-cmd')?.scrollTop || 0;
    const sandbox = step.sandbox;
    const sandboxBadge = sandbox
      ? `<span class="qa-sandbox-pill${sandbox.available === false ? ' warn' : ''}" title="${escapeHtml(`${sandbox.engine || 'sandbox-runtime'} · ${sandbox.network || 'localhost'} · ${sandbox.writes || 'scratch-only'}`)}">${sandbox.available === false ? 'Sandbox unavailable' : 'Sandboxed'}</span>`
      : '';
    const cmdHint = sandbox
      ? 'sandboxed · localhost only · read-only checkout'
      : 'the whole of what Run starts';
    const termError = state.errors['term:' + step.id];
    otherView.innerHTML = `<div class="qa-toolbar">
        <span class="qa-kind cmd">Command</span>
        <div class="qa-url mono"><span class="qa-cmdtext">${escapeHtml(step.command || '')}</span></div>
        ${sandboxBadge}
        ${button}
      </div>
      <div class="qa-cmd">
        <div class="qa-sec">Command <em>${cmdHint}</em></div>
        <pre class="mono qa-fullcmd">${escapeHtml(step.command || '')}</pre>
        ${state.errors['cmd:' + step.id] ? `<p class="qa-error">${escapeHtml(state.errors['cmd:' + step.id])}</p>` : ''}
        ${command ? `<div class="qa-cmd-status">${status}${log ? ' · ' + log : ''}</div>
          <pre class="qa-output mono" tabindex="0" aria-label="Output">${escapeHtml(command.tail || '')}</pre>`
          : `<p class="qa-quiet">Runs in the ${isReview() ? "pull request's" : "run's"} checkout on this computer when you press Run.</p>`}
        ${termError ? `<p class="qa-error">${escapeHtml(termError)}</p>` : ''}
        ${sandbox ? '<div data-qa-term-slot></div>' : ''}
      </div>`;
    const slot = otherView.querySelector('[data-qa-term-slot]');
    if (slot) {
      const qaTerm = getQaTerminal({
        step,
        busy: state.busy.has('term:' + step.id),
        onRunInTerminal: target => {
          act({ action: 'terminal-run', step: target.id }, 'term:' + target.id).then(done => {
            if (done) {
              announce(`Sent step ${target.number} to the sandboxed terminal.`);
              qaTerm.focus();
            }
          });
        },
        onReset: target => {
          act({ action: 'terminal-reset', step: target.id }, 'term:' + target.id).then(done => {
            if (done) {
              resetQaTerminal(target.id);
              announce('Sandboxed terminal reset.');
              render();
            }
          });
        },
      });
      slot.replaceWith(qaTerm.element);
      requestAnimationFrame(() => qaTerm.fit());
    }
    const freshCmd = otherView.querySelector('.qa-cmd');
    if (freshCmd) freshCmd.scrollTop = cmdScroll;
    const fresh = otherView.querySelector('.qa-output');
    if (fresh) fresh.scrollTop = stick ? fresh.scrollHeight : keep;
  }

  // The request as the mockup sets it: scalars on the first line, each object
  // key after it on its own line, every value written inline.
  function inlineJson(value) {
    if (Array.isArray(value)) return value.length ? `[ ${value.map(inlineJson).join(', ')} ]` : '[]';
    if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      return entries.length ? `{ ${entries.map(([k, v]) => `${JSON.stringify(k)}: ${inlineJson(v)}`).join(', ')} }` : '{}';
    }
    return JSON.stringify(value);
  }

  function requestJson(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request)) return inlineJson(request);
    const entries = Object.entries(request);
    const flat = entries.filter(([, v]) => !v || typeof v !== 'object');
    const nested = entries.filter(([, v]) => v && typeof v === 'object');
    const lines = [];
    if (flat.length) lines.push(flat.map(([k, v]) => `${JSON.stringify(k)}: ${inlineJson(v)}`).join(', '));
    for (const [k, v] of nested) lines.push(`${JSON.stringify(k)}: ${inlineJson(v)}`);
    return '{ ' + lines.map((line, i) => (i ? '  ' : '') + line + (i < lines.length - 1 ? ',' : '')).join('\n') + ' }';
  }

  function diffColumn(side, key, rows) {
    const head = side
      ? `<div class="qa-colhead"><b>${escapeHtml(side.label)}</b><span class="mono">${escapeHtml(hostOf(side.url))}</span>${side.ok
        ? `<span class="ok">${escapeHtml(side.status)} · ${escapeHtml(side.ms)} ms</span>`
        : `<span class="bad">${escapeHtml(side.error || 'No answer')}</span>`}</div>`
      : '';
    const lines = rows.map(row => {
      const text = row[key];
      if (text == null) return '<span class="qa-line gap"> </span>';
      const tint = row.kind === 'changed' ? (key === 'main' ? 'del' : 'add')
        : row.kind === 'removed' && key === 'main' ? 'del'
          : row.kind === 'added' && key === 'pr' ? 'add' : '';
      return `<span class="qa-line${tint ? ' ' + tint : ''}">${escapeHtml(text) || ' '}</span>`;
    }).join('');
    return `<div class="qa-col" data-side="${key}">${head}<pre class="mono">${lines}</pre></div>`;
  }

  function renderMcpView(step) {
    const mcp = step.mcp || {};
    const result = step.result?.mcp;
    const comparing = state.comparing === step.id;
    const data = state.data;
    const button = `<button type="button" class="qa-btn${result ? '' : ' primary'}" data-act="compare"${comparing ? ' disabled' : ''}>${comparing ? 'Running on both…' : result ? '↻ Run again' : '▶ Run on both'}</button>`;
    const down = [['main', data.main, "main's app is not running.", "Start main's app"], ['pr', data.app, `${isReview() ? "This PR's" : "This run's"} app is not running.`, `Start ${isReview() ? "this PR's" : "this run's"} app`]]
      .filter(([, app]) => app && app.state !== 'running')
      .map(([target, app, text, label]) => `<div class="qa-notice"><span>${app.state === 'starting' ? escapeHtml(text.replace('is not running.', 'is starting…')) : escapeHtml(text)}</span>${app.canStart && app.state !== 'starting'
        ? `<button type="button" class="qa-btn" data-act="start" data-target="${target}"${state.busy.has('app:' + target) ? ' disabled' : ''}>${app.startAction === 'setup' ? 'Set up' : app.startAction === 'recreate' ? label.replace('Start', 'Recreate') : label}</button>` : ''}
        ${app.state === 'none' && !app.canStart ? blockedNote(app.blocked, true) : ''}
        ${state.errors['app:' + target] ? `<span class="qa-error">${escapeHtml(state.errors['app:' + target])}</span>` : ''}</div>`).join('');
    let body = '';
    if (comparing) body = '<p class="qa-quiet qa-working">Sending the call to both servers. This can take a few minutes.</p>';
    else if (result) {
      const diffs = result.differences || [];
      const rows = result.rows || [];
      body = `<div class="qa-diffsum">${diffs.length ? `<b>${plural(diffs.length, 'difference')}</b>${diffs.map(d => `<span class="qa-pill mono">${escapeHtml(d.label)}</span>`).join('')}` : '<b>No differences</b>'}<span class="qa-diff-note">Only changed lines are tinted</span></div>
        <div class="qa-cols">${diffColumn(result.sides?.main, 'main', rows)}${diffColumn(result.sides?.pr, 'pr', rows)}</div>`;
    }
    const openHash = mcp.openHash;
    const previous = otherView.querySelector('.qa-cmp');
    const keepTop = previous && otherView.dataset.step === step.id ? previous.scrollTop : 0;
    otherView.innerHTML = `<div class="qa-toolbar">
        <span class="qa-kind mcp">MCP</span>
        <div class="qa-url mono">${escapeHtml(mcp.server || '')}<span class="qa-path">· ${escapeHtml(mcp.method || '')} ·</span>${escapeHtml(mcp.tool || '')}</div>
        ${button}
        ${openHash ? `<button type="button" class="qa-btn quiet" data-act="open-run" data-hash="${escapeHtml(openHash)}">Open in MCP client ↗</button>` : ''}
      </div>
      <div class="qa-cmp">
        ${down}
        <div class="qa-sec">Request body <em>the same POST goes to both servers</em></div>
        <pre class="mono qa-request">${escapeHtml(requestJson(result?.request || mcp.request))}</pre>
        ${state.errors['compare:' + step.id] ? `<p class="qa-error">${escapeHtml(state.errors['compare:' + step.id])}</p>` : ''}
        ${body}
      </div>`;
    otherView.querySelector('.qa-cmp').scrollTop = keepTop;
  }

  otherView.addEventListener('click', event => {
    const control = event.target.closest('[data-act]');
    const step = currentStep();
    if (!control || !step) return;
    const what = control.dataset.act;
    if (what === 'run' || what === 'stop') act({ action: what, step: step.id }, 'cmd:' + step.id);
    else if (what === 'start') act({ action: 'app', target: control.dataset.target, do: 'start' }, 'app:' + control.dataset.target);
    else if (what === 'copy-fix') copyFix(control);
    else if (what === 'open-run') openRun(control.dataset.hash);
    else if (what === 'compare') {
      state.comparing = step.id;
      act({ action: 'compare', step: step.id }, 'compare:' + step.id).then(done => {
        state.comparing = null;
        if (done) {
          const diffs = stepById(step.id)?.result?.mcp?.differences || [];
          announce(`Compare finished. ${diffs.length ? plural(diffs.length, 'difference') : 'No differences'}.`);
        }
        render();
      });
    }
  });

  const appButton = document.createElement('button');
  appButton.type = 'button';
  appButton.className = 'qa-app-button';
  appButton.dataset.act = 'shell-status';
  appButton.setAttribute('aria-haspopup', 'true');
  appButton.setAttribute('aria-expanded', 'false');
  const tabs = createToolTabs({
    pane, peek, oneRow, appButton, runId, data: () => state.data, updateCutouts: () => greg?.syncCutouts(), isActive,
    onSelect(tab, previous) {
      addressInput.blur();
      if (state.data?.reproduction) {
        previous.leave?.();
        tabs.place(null);
        return;
      }
      inspector.leaveTab();
      previous.browser = { frame, pageTarget, nativeState: state.nativeState, pluginOpen: state.pluginOpen };
      if (frame) frame.hidden = true;
      frame = tab.browser?.frame || null;
      if (frame) frame.hidden = false;
      pageTarget = tab.browser?.pageTarget || null;
      state.nativeState = tab.browser?.nativeState || null;
      state.pluginOpen = tab.browser?.pluginOpen || new Set();
      captureNotice('');
      if (tab === tabs.qa || tab.kind === 'Browser') post({ action: 'select-browser-tab', tabId: tab.id });
      lastViewport = null;
      render();
      if (!pageView.hidden) inspector.enterTab();
    },
    onClose(tab) {
      if (tab.kind !== 'Browser') return;
      tab.browser?.frame?.remove();
      visited.delete(tab.id);
      post({ action: 'close-browser-tab', tabId: tab.id });
    },
  });

  const appAddress = () => state.data?.app?.url || steps().find(row => row.url)?.url;

  // Opens one of the app's own pages in a new Browser tab, where its plugins
  // run. False when the app is not up to show it.
  function openAppPage(url, { focus = true } = {}) {
    const appUrl = appAddress();
    if (!appUrl || !sameApp(url, appUrl) || pageEmptyState({ kind: 'page', url: appUrl })) return false;
    tabs.open('Browser', { focus });
    keepPage(paneStep(), url);
    pointBrowser(url);
    updatePageToolbar();
    return true;
  }

  // A page another tab asks for, such as an MCP server's sign-in: the app's own
  // pages open in a new Browser tab, and any other site in the normal browser.
  window.addEventListener('orc-qa-open-page', event => {
    if (!isActive()) return;
    const url = event.detail?.url;
    if (typeof url !== 'string') return;
    if (openAppPage(url)) return announce('The sign-in opened in a new Browser tab.');
    openExternal(url);
    announce('The sign-in opens in your browser.');
  }, { signal });

  // What Greg's window cards do (js/qa-greg.js): open a page of the app, go to
  // a step, or open a tool tab. Returns a line to show when it could not.
  function gregPerform(action) {
    if (action.kind === 'page') {
      const appUrl = appAddress();
      if (!appUrl) return 'The app is not running yet. Start it, then press Open again.';
      if (!openAppPage(new URL(action.path, appUrl).href, { focus: false })) return 'The app is not ready to show pages yet.';
      return null;
    }
    if (action.kind === 'step') {
      if (!stepById(action.step)) return 'That step is not in the list any more.';
      pickStep(action.step, false);
      return null;
    }
    if (action.kind === 'tab') {
      tabs.open(action.tab, { focus: false });
      return null;
    }
    return null;
  }

  function paneStep() {
    const tab = tabs.active;
    if (tab === tabs.qa) return currentStep();
    if (tab.kind !== 'Browser') return null;
    const url = appAddress();
    return { id: tab.id, kind: 'page', browserTab: true, url: url && tab.path ? new URL(tab.path, url).href : url };
  }

  // One API client serves every API step, so what the tester changed on a step
  // stays while they look at another tab.
  let apiStep = null;

  const toolKind = tool => QA_TOOL_KINDS.find(kind => kind.toLowerCase() === tool);
  pane.addEventListener('click', event => {
    const kind = event.target.closest?.('[data-open-tool]')?.dataset.openTool;
    if (kind) tabs.open(kind);
  });

  // A fresh session opens the tool it was started with, once: reopening the
  // window later leaves the tabs to the tester.
  function openFreshTool() {
    const kind = toolKind(state.data?.run?.fresh?.tool);
    const key = 'orc-qa-fresh-opened:' + runId;
    if (!kind || steps().length) return;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch { /* opens each time this window loads */ }
    tabs.open(kind, { focus: false });
  }

  // Test it for me shows itself as it happens, in a tab that opens with each
  // test and closes with it. One the person closed stays closed until Watch.
  let liveTest = null;
  let followed = false;
  function watchTest(options) {
    if (!liveTest) {
      const mine = liveTest = createLive({ runId, announce, changed: load });
      mine.close = () => {
        mine.dispose();
        if (liveTest === mine) liveTest = null;
      };
    }
    tabs.openCustom({ id: 'live-test', label: 'Live test', element: liveTest.element, dispose: liveTest.close, ...options });
  }
  function followTest() {
    const now = testing(state.data.tester);
    if (now === followed) return;
    followed = now;
    if (now) return watchTest({ takeFocus: false, selectTab: !state.editing && !pane.contains(document.activeElement) });
    if (liveTest) tabs.close('live-test', { focus: liveTest.element.contains(document.activeElement) });
  }
  const syncLiveTest = () => liveTest?.sync(isActive() && tabs.active.id === 'live-test' && document.visibilityState === 'visible', state.data?.tester);

  function openRequestedTool() {
    const kind = toolKind(requestedTool);
    const path = requestedPage;
    requestedTool = requestedPage = null;
    if (kind === 'Browser' && path) tabs.open(kind, { path });
    else if (kind) tabs.reveal(kind);
  }

  function renderPane() {
    const step = state.data && !state.missing ? paneStep() : null;
    if (!pageView.isConnected) pane.append(pageView, otherView);
    if (apiStep) apiStep.element.hidden = true;
    if (tabs.active.element) {
      pageView.hidden = otherView.hidden = true;
      tabs.place(null);
      return;
    }
    if (!step) {
      pageView.hidden = true;
      otherView.hidden = false;
      const noSteps = state.data && !state.data.writing && !steps().length;
      otherView.innerHTML = state.missing
        ? '<div class="qa-pane-empty"><p>This run is not on this computer.</p></div>'
        : noSteps
          ? `<div class="qa-pane-empty"><p class="qa-empty-text">Open a tab to start testing.</p><div class="qa-empty-tools">${QA_TOOL_KINDS.map(kind => `<button type="button" class="qa-btn" data-open-tool="${kind}">${kind}</button>`).join('')}</div></div>`
          : `<div class="qa-pane-empty"><p>${state.data?.writing ? 'Writing your QA steps…' : state.data ? 'Pick a step to start.' : ''}</p></div>`;
      if (state.data && !state.missing) {
        const toolbar = document.createElement('div');
        toolbar.className = 'qa-toolbar';
        otherView.prepend(toolbar);
        tabs.place(toolbar);
      }
      return;
    }
    pane.dataset.kind = step.kind;
    const sameStep = otherView.dataset.step === step.id;
    if (step.kind === 'api') {
      pageView.hidden = otherView.hidden = true;
      if (!apiStep) {
        apiStep = createApiClient({ runId, chip: true });
        pane.append(apiStep.element);
      }
      apiStep.element.hidden = false;
      apiStep.show(step);
      tabs.place(apiStep.toolbar);
      return;
    }
    if (step.kind === 'page') {
      pageView.hidden = false;
      otherView.hidden = true;
      renderPageView(step);
    } else {
      pageView.hidden = true;
      otherView.hidden = false;
      if (!sameStep) otherView.innerHTML = '';
      if (step.kind === 'command') renderCommandView(step);
      else renderMcpView(step);
      otherView.dataset.step = step.id;
    }
    tabs.place((pageView.hidden ? otherView : pageView).querySelector('.qa-toolbar'));
  }

  // ---------- native viewport ----------

  // A page beside something else is laid out at a width of its own, however
  // wide the pane is. The frame is scaled here and the native pane by the app.
  const layoutWidth = () => (dock && tabs.active === dock.tab ? dock.width : 0);
  function layOutPage() {
    const width = layoutWidth();
    const scale = width ? viewport.clientWidth / width : 1;
    viewport.style.setProperty('--qa-page-scale', scale || 1);
    if (!frame) return;
    Object.assign(frame.style, width && scale
      ? { width: `${width}px`, height: `${viewport.clientHeight / scale}px`, transform: `scale(${scale})`, transformOrigin: '0 0' }
      : { width: '', height: '', transform: '', transformOrigin: '' });
  }

  let lastViewport = null;
  function syncViewport() {
    layOutPage();
    dock?.changed();
    if (!nativeBridge() || disposed) return;
    if (!active) {
      if (lastViewport !== '{"action":"viewport","visible":false}') {
        lastViewport = '{"action":"viewport","visible":false}';
        post({ action: 'viewport', visible: false });
      }
      return;
    }
    const step = paneStep();
    const visible = Boolean(
      step && step.kind === 'page' && !pageView.hidden && !viewport.hidden
      && !document.querySelector(COVERS)
      && document.visibilityState === 'visible'
    );
    let message = { action: 'viewport', visible: false };
    if (visible) {
      const rect = viewport.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        message = { action: 'viewport', visible: true, x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          ...(layoutWidth() && { layoutWidth: layoutWidth() }) };
      }
    }
    const key = JSON.stringify(message);
    if (key === lastViewport) return;
    lastViewport = key;
    post(message);
  }

  // ---------- beside something else ----------

  // One page of the app beside something else, such as its Figma design:
  // `mount` draws that in the steps' place, and the page opens in a tab of its
  // own, laid out `width` px wide. `app` is how what is mounted follows the page.
  let dock = null;   // { key, tab, width, ac, slot, changed, onDesign }
  function setBeside(next) {
    const key = next && `${next.path}\n${next.width}`;
    const old = dock;
    old?.ac.abort();
    old?.slot.remove();
    dock = null;
    inspector.setDesign(null);
    const edge = pageView.querySelector('.qa-beside-edge');
    edge.replaceChildren();
    edge.hidden = true;
    if (old && old.key !== key) tabs.close(old.tab.id);
    root.toggleAttribute('data-beside', Boolean(next));
    if (!next) return;
    const slot = document.createElement('section');
    slot.className = 'qa-beside';
    pane.before(slot);
    const mine = dock = { key, tab: null, width: next.width, ac: new AbortController(), slot, changed: () => {}, onDesign: null };
    mine.tab = old?.key === key ? old.tab : tabs.open('Browser', { focus: false, path: next.path });
    const app = {
      // The strips along the page's top and left, for rulers, in the page's scale.
      edge,
      size: () => ({ width: viewport.clientWidth, height: viewport.clientHeight, scale: viewport.clientWidth / mine.width }),
      showing: () => !viewport.hidden && !pageView.hidden,
      measurable: () => inspector.available,
      setDesign: design => inspector.setDesign(design),
      tell: cmd => inspector.tellDesign(cmd),
    };
    Promise.resolve(next.mount({ slot, signal: mine.ac.signal, app })).then(view => {
      if (dock !== mine) return;
      mine.changed = () => {
        edge.hidden = !app.showing() || !app.measurable();
        view?.changed?.();
      };
      // The page can first be measured when it first says something.
      mine.onDesign = message => {
        view?.onDesign?.(message);
        mine.changed();
      };
      syncViewport();
    }).catch(error => {
      if (dock !== mine) return;
      console.warn('Could not open what this page sits beside', error);
      slot.innerHTML = '<p class="qa-error" role="alert">This side could not be opened. Go back and try again.</p>';
    });
    render();
  }

  const viewportResizeObserver = window.ResizeObserver ? new ResizeObserver(() => { if (isActive()) syncViewport(); }) : null;
  viewportResizeObserver?.observe(viewport);
  viewportResizeObserver?.observe(rail);
  for (const type of ['resize', 'orc:feedback-note']) window.addEventListener(type, () => { if (isActive()) syncViewport(); }, { signal });
  window.addEventListener('scroll', () => { if (isActive()) syncViewport(); }, { capture: true, signal });
  const covers = new MutationObserver(() => { if (isActive()) syncViewport(); });
  covers.observe(document.body, { subtree: true, attributeFilter: ['open'] });
  signal.addEventListener('abort', () => covers.disconnect());
  watchOverBrowser(() => { if (isActive()) { syncViewport(); greg?.syncCutouts(); } }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (!isActive()) return;
    syncViewport();
    syncLiveTest();
    if (document.visibilityState === 'visible') load();
  }, { signal });
  window.addEventListener('pagehide', () => { lastViewport = null; post({ action: 'viewport', visible: false }); }, { signal });
  window.addEventListener('focus', () => { if (isActive()) load(); }, { signal });

  // ---------- Greg ----------

  // The chat about what is being tested (js/qa-greg.js). It is told the step
  // and the page that are showing when a message is sent.
  let greg = null;
  function gregWhere() {
    const ready = Boolean(state.data) && !state.missing;
    const step = ready ? currentStep() : null;
    const visible = ready ? paneStep() : null;
    const onPage = visible?.kind === 'page' && Boolean(shownPage(visible)) && !pageEmptyState(visible);
    return {
      ready, review: isReview(), pr: state.data?.run?.pr || null, steps: steps().length, step,
      page: onPage ? shownPage(visible) : null,
    };
  }

  // ---------- render ----------

  const qaWindowRenderHooks = new Set();
  const onQaWindowRender = fn => {
    if (typeof fn !== 'function') return () => {};
    qaWindowRenderHooks.add(fn);
    return () => qaWindowRenderHooks.delete(fn);
  };

  let renderReproduction, director;
  const leaveReproduction = () => renderReproduction?.leave();

  function render() {
    root.dataset.state = state.missing ? 'missing' : state.data ? 'ready' : 'loading';
    const run = state.data?.run;
    const nextTitle = run ? `QA · ${run.pr ? `${run.pr.repo}#${run.pr.number}` : run.title || run.id}` : 'QA · Orc';
    if (!embedded) document.title = nextTitle;
    else if (isActive() && onTitleChange) onTitleChange(nextTitle);
    root.toggleAttribute('data-one-row', oneRow());
    if (embedded) renderShellHead();
    syncStepNote();
    notifyState();
    if (state.data?.reproduction) {
      renderReproduction ??= reproductionView({
        rail, pane, act, announce, esc: escapeHtml, markdown: inlineMarkdown, tag: QA_TAG, tabs, qaPost,
      });
      renderReproduction(state.data.reproduction, state.errors.reproduction || state.loadError);
      return;
    }
    renderReproduction?.leave();
    // Auto-QA polls and updates the same rail. Start it only for a regular checklist.
    if (runId && state.data) {
      director ??= autoQa({
        runId, rail, tabs, getData: () => state.data, getStep: currentStep, reload: load, announce, redraw: render,
        selectStep: (id, { manual } = {}) => setCurrent(id, { keepTab: !manual }),
        isActive,
      });
    }
    // A focused control inside the rail is put back after the redraw.
    const focused = document.activeElement;
    const focusKey = focused && rail.contains(focused) && !state.editing?.node.contains(focused)
      ? [focused.closest('[data-step]')?.dataset.step, focused.dataset.act, focused.closest('[data-access-id]')?.dataset.accessId] : null;
    // With no steps there is no QA step tab: the tester works in tool tabs.
    const noSteps = Boolean(state.data) && !state.data.writing && !steps().length;
    tabs.hideQa(noSteps);
    // The run list keeps its place from a run that opens with no steps to show.
    if (openingSteps && state.data) {
      openingSteps = false;
      if (oneRow() && noSteps && !state.data.findings) switcher.showRail(false);
    }
    renderRail();
    switcher.place();
    director?.renderIntegration();
    renderPane();
    syncToolbarPeek();
    if (pageView.hidden) inspector.sync({ available: false });
    if (state.data && !state.missing) { openFreshTool(); openRequestedTool(); }
    // Mounted after the pane's own views, so he comes after them in tab order.
    if (runId && state.data) {
      greg ??= mountGreg({
        runId, root, pane, where: gregWhere, native: () => Boolean(nativeBridge()), post, announce,
        perform: gregPerform, stepsChanged: load, isActive, embedded,
      });
      greg.sync();
    }
    if (state.editing?.node.contains(focused) && rail.contains(focused) && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
    } else if (focusKey && !rail.contains(focused)) {
      const selector = (focusKey[2] ? `[data-access-id="${CSS.escape(focusKey[2])}"] ` : '') + (focusKey[0] ? `[data-step="${CSS.escape(focusKey[0])}"] ` : '') + (focusKey[1] ? `[data-act="${focusKey[1]}"]` : '');
      if (selector.trim()) rail.querySelector(selector)?.focus({ preventScroll: true });
    }
    syncViewport();
    syncLiveTest();
    for (const fn of qaWindowRenderHooks) {
      try { fn({ runId, root, rail, pane, tabs, data: state.data, step: currentStep() }); } catch {}
    }
  }

  installTextStageLinks(embedded ? root : document, { onOpen: syncViewport, onClose: syncViewport });

  const switcher = createQaSwitcher({
    root, pane, runId, escapeHtml, post, openRun, native: () => Boolean(nativeBridge()),
    savesFold: () => !oneRow(),
    onLayout: () => { syncToolbarPeek(); syncViewport(); greg?.syncCutouts(); },
    onSwap, isActive, embedded, railId,
  });
  switcher.current(() => (state.data ? {
    title: state.data.run?.title, project: state.data.run?.project, url: state.data.app?.url || null,
    steps: steps().length || null, fresh: isFresh(),
  } : null));

  let openingSteps = initialRail === 'shown';
  if (initialRail) switcher.showRail(openingSteps);

  if (runId) {
    for (const plugin of qaWindowPlugins()) {
      import(plugin.module).then(mod => {
        if (typeof mod?.activateQaWindow === 'function') {
          mod.activateQaWindow({
            runId, root, rail, pane, tabs, base: plugin.base,
            getData: () => state.data, getStep: currentStep,
            selectStep: id => setCurrent(id), reload: load,
            announce, onRender: onQaWindowRender,
            updateCutouts: () => greg?.syncCutouts(),
          });
          render();
        }
      }).catch(() => {});
    }
  }

  let lastStateKey = '';
  function sessionSummary() {
    const step = currentStep();
    const list = steps();
    const total = state.data?.progress?.total ?? list.length;
    return {
      runId,
      title: state.data?.run?.title || runId,
      stepId: step?.id || null,
      stepNumber: step?.number || null,
      total,
      finished: Boolean(state.data?.finishedAt),
      temporary: isTemporary(),
      hasTemporaryWork: hasTemporaryWork(),
    };
  }

  function notifyState() {
    if (!onStateChange) return;
    const info = sessionSummary();
    const key = JSON.stringify(info);
    if (key === lastStateKey) return;
    lastStateKey = key;
    onStateChange(info);
  }

  function hasTemporaryWork() {
    const temporaryUnsaved = Boolean(isTemporary() && !state.data?.finishedAt);
    return stepDrafts.size > 0 || dirtyNote() || temporaryUnsaved;
  }

  function syncToolbarPeek() {
    if (!peek) return;
    const folded = switcher.folded;
    const total = state.data?.progress?.total ?? steps().length;
    const step = currentStep();
    const label = step ? `Step ${step.number} of ${total}` : 'QA steps';
    const title = step?.title || state.data?.run?.title || '';
    peek.hidden = !folded;
    if (isActive()) onStepsInList?.(oneRow() && !folded);
    peek.setAttribute('aria-expanded', String(!folded));
    peek.setAttribute('aria-label', title ? `Show steps, ${label.toLowerCase()}: ${title}` : 'Show steps');
    peek.querySelector('.qa-peek-count').textContent = label;
    peek.querySelector('.qa-peek-title').textContent = title;
  }

  let statusPop = null;
  // The app's state is a button in the header, or in the one row of controls.
  const statusButton = () => (oneRow() ? appButton : head?.querySelector('[data-act="shell-status"]'));
  const statusHtml = data => `<div class="qa-statuses">${appRows(data)}${testedWithRow(data.testedWith)}${linkedRow(data)}</div>
    ${oneRow() ? '<div class="qa-shell-status-foot"><button type="button" class="qa-btn" data-act="shell-close">Close QA session</button></div>' : ''}`;
  function closeStatusPopover() {
    statusOpen = false;
    if (statusPop) { statusPop.remove(); statusPop = null; }
    statusButton()?.setAttribute('aria-expanded', 'false');
    syncViewport();
    greg?.syncCutouts();
  }

  function toggleStatusPopover() {
    if (!head || !state.data) return;
    if (statusOpen) return closeStatusPopover();
    statusOpen = true;
    const trigger = statusButton();
    trigger?.setAttribute('aria-expanded', 'true');
    statusPop = document.createElement('div');
    statusPop.className = 'qa-shell-status-pop';
    statusPop.dataset.qaCutout = '';
    statusPop.setAttribute('role', 'region');
    statusPop.setAttribute('aria-label', 'App status');
    statusPop.innerHTML = statusHtml(state.data);
    root.append(statusPop);
    if (trigger) {
      const r = trigger.getBoundingClientRect();
      const rootR = root.getBoundingClientRect();
      statusPop.style.top = `${Math.max(8, r.bottom - rootR.top + 6)}px`;
      if (oneRow()) statusPop.style.left = `${Math.max(8, Math.min(r.left - rootR.left, rootR.width - statusPop.offsetWidth - 8))}px`;
      else statusPop.style.right = `${Math.max(8, rootR.right - r.right)}px`;
    }
    syncViewport();
    greg?.syncCutouts();
  }

  function shellAppLabel(data) {
    const app = data?.app;
    if (!app) return { dot: 'muted', text: 'No app' };
    if (app.state === 'running') return { dot: 'green', text: 'App running' };
    if (app.state === 'starting') return { dot: 'orange', text: 'Starting…' };
    if (app.state === 'error') return { dot: 'red', text: 'App failed' };
    return { dot: 'muted', text: app.startAction === 'setup' ? 'Not set up' : 'App stopped' };
  }

  function renderShellHead() {
    if (!head) return;
    const data = state.data;
    const run = data?.run;
    const pr = isReview() && run?.pr ? run.pr : null;
    const title = state.missing ? 'Run not found' : run?.title || run?.id || (state.loadError ? 'QA unavailable' : 'Loading QA…');
    const review = data?.review;
    const reviewDot = review?.blocking > 0 ? 'orange' : review?.state === 'done' ? 'green' : 'muted';
    const appStatus = data ? shellAppLabel(data) : null;
    const prHtml = pr ? `<span class="qa-shell-pr">${prLink(pr)}${pr.author ? `<span class="qa-shell-by">by ${escapeHtml(pr.author)}</span>` : ''}</span>` : '';
    const reviewHtml = review ? `<button type="button" class="qa-shell-review" data-act="open-run" data-hash="${escapeHtml(review.hash || '')}" title="Open review"><span class="qa-dot ${reviewDot}"></span><b>Code review</b><span>${escapeHtml(review.summary || '')}</span></button>` : '';
    const statusHtml = appStatus ? `<button type="button" class="qa-shell-state" data-act="shell-status" aria-haspopup="true" aria-expanded="${statusOpen}"><span class="qa-dot ${appStatus.dot}"></span><span>${escapeHtml(appStatus.text)}</span>${CHEVRON_DOWN}</button>` : '';
    const switchHtml = data && !state.missing ? `<span class="qa-shell-rule" aria-hidden="true"></span>${switcher.button()}` : '';
    head.innerHTML = `<button type="button" class="qa-shell-back" data-act="shell-back" aria-label="${escapeHtml(backLabel)}">${BACK_CHEVRON}<span>${escapeHtml(backLabel)}</span></button>
      <span class="qa-shell-rule" aria-hidden="true"></span>
      <div class="qa-shell-context"><h1 class="qa-shell-title">${escapeHtml(title)}</h1>${prHtml}</div>
      <div class="qa-shell-tools">${reviewHtml}${statusHtml}${switchHtml}</div>
      <button type="button" class="qa-shell-dismiss" data-act="shell-close" aria-label="Close QA session" title="Close QA session">${CLOSE_X}</button>`;
    appButton.hidden = !appStatus;
    if (appStatus) {
      appButton.title = appStatus.text;
      appButton.innerHTML = `<span class="qa-dot ${appStatus.dot}"></span><span class="qa-app-text">${escapeHtml(appStatus.text)}</span>${CHEVRON_DOWN}`;
    }
    if (statusPop && data) statusPop.innerHTML = statusHtml(data);
  }

  if (head) {
    head.addEventListener('click', event => {
      const control = event.target.closest('[data-act]');
      if (!control) return;
      const what = control.dataset.act;
      if (what === 'shell-back') onBack?.();
      else if (what === 'shell-close') onClose?.();
      else if (what === 'shell-status') toggleStatusPopover();
      else if (what === 'open-run') openRun(control.dataset.hash);
    }, { signal });
    appButton.addEventListener('click', toggleStatusPopover, { signal });
    root.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !statusOpen || event.defaultPrevented) return;
      event.preventDefault();
      closeStatusPopover();
      statusButton()?.focus();
    }, { signal });
    document.addEventListener('click', event => {
      if (!isActive() || !statusOpen) return;
      if (statusPop && !statusPop.contains(event.target) && !event.target.closest?.('[data-act="shell-status"]')) {
        closeStatusPopover();
      }
    }, { signal });
    root.addEventListener('click', event => {
      if (!statusPop?.contains(event.target)) return;
      const control = event.target.closest('[data-act]');
      if (!control) return;
      const what = control.dataset.act;
      if (what === 'shell-close') onClose?.();
      else if (what === 'app') act({ action: 'app', target: control.dataset.target, do: control.dataset.do }, 'app:' + control.dataset.target);
      else if (what === 'linked') act({ action: 'linked', do: control.dataset.do }, 'linked');
      else if (what === 'link-open' || what === 'link-cancel') { state.linkPicking = what === 'link-open'; render(); }
      else if (what === 'open-qa') { if (onSwap) onSwap(control.dataset.run); else location.assign('/qa/' + encodeURIComponent(control.dataset.run)); }
    }, { signal });
  }

  if (!runId) {
    state.missing = true;
    render();
  } else {
    render();
    if (beside) setBeside(beside);
    load();
  }

  // `beside` left out keeps what the page sits beside; null takes it away.
  function show({ step = null, tool = null, page = null, rail: nextRail = null, backLabel: nextBackLabel, beside: nextBeside } = {}) {
    if (disposed) return;
    active = true;
    if (nextBeside !== undefined && (nextBeside || dock)) setBeside(nextBeside);
    if (tool) { requestedTool = tool; requestPage(page); }
    if (nextRail) switcher.showRail(openingSteps = nextRail === 'shown');
    // The steps come with their own tab, not the tool that was left open.
    if (nextRail === 'shown') tabs.selectQa();
    if (typeof nextBackLabel === 'string' && nextBackLabel) backLabel = nextBackLabel;
    if (step) {
      requestedStep = step;
      lastJson = null;
      if (requestedStep && state.data && stepById(step)) pickCurrent();
    }
    lastViewport = null;
    render();
    load();
    requestAnimationFrame(() => { if (isActive()) { syncViewport(); greg?.syncCutouts(); switcher.place(); } });
  }

  function hide() {
    if (disposed) return;
    addressInput.blur();
    leaveReproduction();
    active = false;
    syncLiveTest();
    closeStatusPopover();
    switcher.closeMenu();
    lastViewport = null;
    post({ action: 'viewport', visible: false });
  }

  function selectStep(stepId) {
    if (disposed || !stepId) return;
    requestedStep = stepId;
    if (state.data && stepById(stepId)) {
      pickCurrent();
      render();
    } else {
      lastJson = null;
      load();
    }
  }

  function dispose() {
    if (disposed) return;
    addressInput.blur();
    disposed = true;
    active = false;
    dock?.ac.abort();
    clearTimeout(pollTimer);
    clearTimeout(noticeTimer);
    closeStatusPopover();
    releaseResources();
    if (embedded && nativeBridge()) {
      lastViewport = null;
      post({ action: 'viewport', visible: false });
      post({ action: 'embed-close' });
    }
    greg?.dispose();
    director?.dispose();
    inspector?.dispose();
    switcher?.dispose();
    tabs?.dispose();
    closeFixTerminal();
    viewportResizeObserver?.disconnect();
    ac.abort();
  }

  return {
    runId,
    show,
    hide,
    selectStep,
    dispose,
    hasTemporaryWork,
    hideSteps: () => switcher.showRail(false),
    summary: sessionSummary,
    setBackLabel(label) { backLabel = label; if (embedded) renderShellHead(); },
    syncViewport: () => { lastViewport = null; syncViewport(); },
  };
}

// Standalone /qa/<run-id> page bootstrap (ui/qa.html).
const standaloneRoot = document.getElementById('qa-root');
if (standaloneRoot && (standaloneRoot.dataset.qaStandalone === '1' || /^\/qa\//.test(location.pathname))) {
  const standaloneRunId = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
  mountQaWindow({
    runId: standaloneRunId,
    root: standaloneRoot,
    rail: document.getElementById('qa-rail'),
    pane: document.getElementById('qa-pane'),
    live: document.getElementById('qa-live'),
    embedded: false,
  });
}
