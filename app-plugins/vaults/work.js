// What a vault's record says: the runs and repos linked to it, its context and
// decisions, its reminders and the Linear projects it follows. Drawn under what
// the vault keeps itself, on the same tabs.
import { announce, toast } from '/js/core.js';
import { vaultHref, wholeDate } from './features.js';
import { renderMermaidInto } from './diagram.js';
import { drawerHtml, tabHtml } from './views.js';

// The tabs with something of the record's on them.
const TABS = new Set(['runs', 'notes', 'automations', 'diagram']);
const POLL_MS = 12000;

/**
 * Draws in `host`, inside the scrolling `pane`; what slides over it goes in
 * `drawers`. `ask(path, body)` talks to the records' addresses, `repos()` lists
 * every repo Orc works in and `changed()` hears that the record was changed here.
 */
export function openWork({ host, drawers, pane, signal, ask, repos, changed }) {
  const over = document.createElement('div');
  over.className = 'vault-drawers';
  drawers.append(over);

  let active = false, detail = null, pollTimer = 0, detailReq = 0;
  // What belongs to the vault on screen, and goes when another one is opened.
  const ofVault = () => ({ runRepo: '', launchingRun: false, newRunPrompt: '', editingContext: false, contextDraft: null, addingDecision: false,
    diagramName: 'flow.mmd', editingDiagram: false, diagramDraft: null, copiedDiagram: false, addingAutomation: false, openDraftId: '', draftBody: null, draftFeedback: '', error: '',
    linking: false, linearSearch: '', selectedLinearIds: new Set() });
  // `id` is the record's, and `vault` the vault's address.
  const state = { ...ofVault(), id: '', vault: '', tab: '', repos: [], linearProjects: [], linearLoading: false, linearError: '' };
  const failed = error => { if (error.name !== 'AbortError') toast(error.message, { tone: 'error' }); };
  const post = (action, body) => ask(`${state.id}/${action}`, body);
  const field = id => host.querySelector(id) || over.querySelector(id);
  // The presses still being answered. A second one of the same waits for the first.
  const pending = new Set();
  const keyOf = button => `${state.id} ${JSON.stringify(button.dataset)}`;
  const markPending = () => {
    for (const node of [host, over]) node.querySelectorAll('button').forEach(button => button.ariaDisabled = pending.has(keyOf(button)) || null);
  };

  // ---- Drawing ----

  function renderDiagrams() {
    if (!active || !detail) return;
    host.querySelectorAll('[data-mermaid-diagram]').forEach(stage => {
      const diag = detail.diagrams.find(d => d.name === stage.dataset.mermaidDiagram) || detail.diagrams[0];
      if (diag) renderMermaidInto(stage, diag.content);
    });
  }
  // How to find the control in use again, once it is drawn afresh.
  function focusKey(node) {
    if (!host.contains(node) && !over.contains(node)) return '';
    if (node.id) return '#' + CSS.escape(node.id);
    const { action, selectLinear } = node.dataset;
    return action ? `[data-action="${CSS.escape(action)}"]` : selectLinear ? `[data-select-linear="${CSS.escape(selectLinear)}"]` : '';
  }
  function render() {
    if (!active) return;
    state.repos = repos();
    const { scrollTop } = pane, drawerScroll = over.querySelector('.cmp-drawer-body')?.scrollTop || 0;
    const key = focusKey(document.activeElement);
    host.innerHTML = tabHtml(detail, state);
    over.innerHTML = drawerHtml(detail, state);
    pane.inert = Boolean(over.childElementCount);
    pane.scrollTop = scrollTop;
    const drawer = over.querySelector('.cmp-drawer-body');
    if (drawer) drawer.scrollTop = drawerScroll;
    const back = key && field(key);
    if (back && !back.closest('[inert]')) back.focus({ preventScroll: true });
    else drawer?.querySelector('input, textarea, button')?.focus({ preventScroll: true });
    markPending();
    renderDiagrams();
  }

  // ---- Reading ----

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (active && !document.hidden) pollTimer = setTimeout(() => load({ quiet: true }), POLL_MS);
  }
  // The user is part way through something that a fresh drawing would lose.
  const busyHere = () => Boolean(over.childElementCount || host.querySelector('.cmp-auto-form, #cmp-dec-title, orc-menu[open]') || host.contains(document.activeElement));

  async function load({ quiet = false } = {}) {
    const turn = ++detailReq;
    try {
      const next = await ask(state.id);
      if (!active || turn !== detailReq) return;
      if (!quiet || (!busyHere() && JSON.stringify(next) !== JSON.stringify(detail))) {
        detail = next;
        state.error = '';
        render();
      }
      schedulePoll();
    } catch (error) {
      if (!active || turn !== detailReq) return;
      if (quiet) return schedulePoll();
      state.error = error.message;
      detail = null;
      render();
    }
  }
  async function loadLinearProjects() {
    state.linearLoading = true;
    state.linearError = '';
    render();
    try {
      state.linearProjects = (await ask('linear/projects')).projects || [];
    } catch (error) {
      state.linearError = error.message;
    } finally {
      state.linearLoading = false;
      render();
    }
  }
  function applyDetail(next) {
    if (!active || next.campaign.slug !== state.id) return;
    detailReq++;
    detail = next;
    state.error = '';
    render();
    schedulePoll();
    changed();
  }

  // ---- What each button does ----

  const diagram = name => detail.diagrams.find(each => each.name === name) || detail.diagrams[0];
  const set = values => {
    Object.assign(state, values);
    render();
  };
  const automation = async body => applyDetail(await post('automations', body));
  const draft = async (body, feedback) => {
    const next = await post('drafts', body);
    state.draftFeedback = typeof feedback === 'function' ? feedback(next) : feedback;
    applyDetail(next);
    return next;
  };
  const draftText = () => field('#cmp-draft-body')?.value ?? '';
  async function startDraft(kind) {
    const next = await post('drafts', { op: 'create', kind });
    Object.assign(state, { openDraftId: next.draft?.id || '', draftBody: next.draft?.body ?? null, draftFeedback: '' });
    applyDetail(next);
  }

  // Each is called with the pressed button's data.
  const actions = {
    retry: () => load(),
    'add-repo': () => window.orcOpenAddProject?.(),
    'unlink-linear': async ({ projectId }) => applyDetail(await post('linear', { op: 'remove', projectId })),
    'open-link-linear'() {
      set({ linking: true, linearSearch: '', selectedLinearIds: new Set() });
      if (!state.linearProjects.length) loadLinearProjects();
    },
    'close-linear': () => set({ linking: false }),
    async 'link-linear'() {
      const { id } = state;
      let next;
      for (const linear of state.linearProjects.filter(project => state.selectedLinearIds.has(project.projectId))) next = await ask(`${id}/linear`, { op: 'add', linear });
      if (state.id !== id) return;
      state.linking = false;
      applyDetail(next);
    },
    async 'sync-linear'() {
      applyDetail(await post('sync-linear', {}));
      toast('Synced with Linear');
    },
    'edit-context': () => set({ editingContext: true, contextDraft: detail.context || '' }),
    'cancel-context': () => set({ editingContext: false, contextDraft: null }),
    async 'save-context'() {
      const next = await post('context', { text: field('#cmp-context-editor').value });
      Object.assign(state, { editingContext: false, contextDraft: null });
      applyDetail(next);
    },
    async 'refresh-context'() {
      applyDetail(await post('context', { op: 'refresh' }));
      toast('Added what its runs found out');
    },
    'add-decision': () => set({ addingDecision: true }),
    'cancel-decision': () => set({ addingDecision: false }),
    async 'save-decision'() {
      const read = name => field(`#cmp-dec-${name}`).value.trim();
      const next = await post('decisions', { op: 'add', kind: read('kind'), title: read('title'), rationale: read('rationale'), ref: read('ref') });
      state.addingDecision = false;
      applyDetail(next);
    },
    'delete-decision': async ({ decisionId: id }) => applyDetail(await post('decisions', { op: 'delete', id })),
    async 'copy-mermaid'({ diagramName }) {
      await navigator.clipboard.writeText(diagram(diagramName)?.content || '');
      set({ copiedDiagram: true });
      setTimeout(() => set({ copiedDiagram: false }), 1500);
    },
    'toggle-diagram-source': () => set({ editingDiagram: !state.editingDiagram, diagramDraft: diagram(state.diagramName)?.content || '' }),
    async 'save-diagram'({ diagramName: name }) {
      const next = await post('diagrams', { op: 'save', name, content: field('#cmp-diagram-source').value });
      state.diagramDraft = null;
      applyDetail(next);
      toast('Diagram saved');
    },
    async 'refresh-diagram'({ diagramName: name }) {
      const next = await post('diagrams', { op: 'refresh', name });
      state.diagramDraft = null;
      applyDetail(next);
      toast('Diagram brought up to date');
    },
    'enable-preset': ({ presetId }) => automation({ op: 'enable_preset', presetId }),
    'add-automation': () => set({ addingAutomation: true }),
    'cancel-automation': () => set({ addingAutomation: false }),
    async 'save-automation'() {
      const read = name => field(`#cmp-auto-${name}`).value.trim();
      const title = read('title'), type = read('trigger'), tomorrow = new Date(Date.now() + 24 * 3600 * 1000);
      const trigger = { days: { type, days: ['mon'], times: ['10:00'], everyWeeks: 1 }, once: { type, at: `${tomorrow.toISOString().slice(0, 10)}T09:30` } }[type] || { type };
      const next = await post('automations', { op: 'create', title, trigger, action: read('action'), model: read('model'), prompt: read('prompt') || title, notify: true });
      state.addingAutomation = false;
      applyDetail(next);
    },
    async 'run-automation'({ automationId: id }) {
      await automation({ op: 'run', id });
      toast('Automation ran');
    },
    'delete-automation': ({ automationId: id }) => automation({ op: 'delete', id }),
    'draft-linear': () => startDraft('linear_update'),
    'draft-notion': () => startDraft('notion_doc'),
    'open-draft': ({ draftId }) => set({ openDraftId: draftId, draftBody: detail.drafts.find(each => each.id === draftId)?.body ?? '', draftFeedback: '' }),
    'close-draft': () => set({ openDraftId: '', draftBody: null, draftFeedback: '' }),
    async 'copy-draft'() {
      await navigator.clipboard.writeText(draftText());
      set({ draftFeedback: 'Copied.' });
    },
    'save-draft': ({ draftId: id }) => {
      state.draftBody = draftText();
      return draft({ op: 'save', id, body: state.draftBody }, 'Draft saved.');
    },
    'post-linear': ({ draftId: id }) => draft({ op: 'post_linear', id, body: draftText() }, 'Posted to Linear.'),
    async 'export-notion'({ draftId: id }) {
      const body = draftText(), parentPageId = field('#cmp-notion-parent')?.value.trim() || '';
      const next = await draft({ op: 'export_notion', id, body, parentPageId }, reply => (reply.exported?.url ? `In Notion: ${reply.exported.url}` : 'Copied as Markdown, ready to paste into Notion.'));
      if (!parentPageId) await navigator.clipboard.writeText(next.markdown || body);
    },
    'cancel-new-run': () => set({ launchingRun: false, newRunPrompt: '' }),
    'start-issue-run': ({ issueKey, issueTitle }) => set({ launchingRun: true, newRunPrompt: `${issueKey}: ${issueTitle}` }),
    async 'launch-new-run'() {
      const next = await post('runs/new', { repo: field('#cmp-run-repo').value, mode: field('#cmp-run-mode').value, prompt: field('#cmp-run-prompt').value.trim() });
      Object.assign(state, { launchingRun: false, newRunPrompt: '' });
      applyDetail(next);
      toast('Run started', { tone: 'success', actions: [{ label: 'Open run', onClick: () => { location.hash = encodeURIComponent(next.runId); } }] });
    },
    async 'link-existing-run'() {
      const runId = field('#cmp-link-run-select').value;
      if (runId) applyDetail(await post('runs/link', { runId, link: true }));
    },
    'unlink-run': async ({ runId }) => applyDetail(await post('runs/link', { runId, link: false })),
  };
  function newRun() {
    state.launchingRun = true;
    if (state.tab === 'runs') {
      render();
      field('#cmp-run-prompt')?.focus();
    } else location.hash = vaultHref(state.vault, 'runs');
  }
  async function linkRepo(repo, linked) {
    applyDetail(await post('repository', { repo, linked }));
    announce(linked ? 'Repo linked.' : 'Repo unlinked.');
  }

  async function onClick(event) {
    const pressed = event.target.closest('button');
    if (!pressed || pressed.disabled) return;
    const { action, linkRepo: repo, selectLinear } = pressed.dataset, key = keyOf(pressed);
    if (pending.has(key)) return;
    pending.add(key);
    markPending();
    try {
      if (repo) await linkRepo(repo, pressed.getAttribute('aria-checked') !== 'true');
      else if (selectLinear) {
        if (!state.selectedLinearIds.delete(selectLinear)) state.selectedLinearIds.add(selectLinear);
        render();
      } else await actions[action]?.({ ...pressed.dataset });
    } catch (error) { failed(error); } finally {
      pending.delete(key);
      markPending();
    }
  }
  const changes = {
    'pf-due': async target => {
      if (!target.value || wholeDate(target.value)) applyDetail(await post('deadline', { date: target.value || null }));
    },
    'cmp-diagram-select': target => set({ diagramName: target.value, diagramDraft: null }),
    'cmp-run-repo': target => { state.runRepo = target.value; },
  };
  async function onChange({ target }) {
    const { toggleAutomation } = target.dataset;
    try {
      if (toggleAutomation) await automation({ op: 'toggle', id: toggleAutomation, enabled: target.checked });
      else await changes[target.id]?.(target);
    } catch (error) {
      failed(error);
      if (toggleAutomation) render();
    }
  }
  const DRAFTS = { 'cmp-context-editor': 'contextDraft', 'cmp-diagram-source': 'diagramDraft', 'cmp-draft-body': 'draftBody', 'cmp-run-prompt': 'newRunPrompt' };
  function onInput({ target }) {
    if (DRAFTS[target.id]) state[DRAFTS[target.id]] = target.value;
    else if (target.id === 'cmp-import-search') {
      state.linearSearch = target.value;
      const caret = target.selectionStart;
      render();
      field('#cmp-import-search').setSelectionRange(caret, caret);
    }
  }
  for (const node of [host, over]) {
    node.addEventListener('click', onClick);
    node.addEventListener('change', onChange);
    node.addEventListener('input', onInput);
  }
  over.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.isComposing) set({ openDraftId: '', linking: false });
  });

  document.addEventListener('visibilitychange', () => { if (active && !document.hidden) load({ quiet: true }); }, { signal });
  const modeWatch = new MutationObserver(() => {
    host.querySelectorAll('[data-mermaid-diagram]').forEach(stage => { delete stage.dataset.renderedMode; });
    renderDiagrams();
  });
  modeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  signal.addEventListener('abort', () => modeWatch.disconnect(), { once: true });

  function hide() {
    active = pane.inert = false;
    detailReq++;
    clearTimeout(pollTimer);
    host.replaceChildren();
    over.replaceChildren();
  }

  return {
    /** Shows what the record of `vault`, a row of /api/vaults, has for `tab`. */
    show(vault, tab) {
      if (vault.work.id !== state.id) {
        Object.assign(state, ofVault(), { id: vault.work.id });
        detail = null;
      }
      Object.assign(state, { vault: vault.slug, tab });
      if (!TABS.has(tab)) return hide();
      active = true;
      render();
      const toPrompt = () => {
        const prompt = active && state.tab === 'runs' && state.launchingRun && field('#cmp-run-prompt');
        if (prompt && !host.contains(document.activeElement)) prompt.focus();
        return Boolean(prompt);
      };
      const there = toPrompt(), read = load({ quiet: Boolean(detail) });
      return there ? read : read.then(toPrompt);
    },
    hide,
    newRun,
  };
}
