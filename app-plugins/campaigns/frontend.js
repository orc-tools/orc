import { $, announce, toast } from '/js/core.js';
import { extendProjectComposer, ncSwitchProject } from '/js/activity.js';
import { activateMemory, readMemory } from './memory.js';
import { chooseView, wholeDate } from './features.js';
import { projectHomeFeatures } from './home.js';
import { renderMermaidInto } from './diagram.js';
import { icon, repoLabel } from './library.js';
import { memories, renderCampaignsScreen } from './views.js';

const SIBLING_VIEWS = [
  'empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view',
  'changelog-view', 'new-view', 'stats-view', 'gallery-view', 'servers-view',
  'bots-view', 'welcome-view', 'run-times',
];
const VALID_TABS = new Set(['overview', 'context', 'diagram', 'automations', 'runs']);
const IDLE_POLL_MS = 12000;
const BUSY_POLL_MS = 1600;

export async function activate({ signal, base, commands, settings, view: registerView }) {
  const memory = await activateMemory({ base, settings }, () => refreshMemory());
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'campaigns.css';
  document.head.append(style);

  const section = document.createElement('section');
  section.id = 'campaigns-view';
  section.setAttribute('aria-label', 'Projects');
  section.hidden = true;
  if ($('servers-view')) $('servers-view').after(section);
  else $('settings-view')?.before(section);

  const button = document.createElement('orc-icon-button');
  button.id = 'campaigns-btn';
  button.setAttribute('href', '#campaigns');
  button.setAttribute('label', 'Projects');
  button.setAttribute('data-caption', 'Projects');
  button.setAttribute('size', 'compact');
  button.innerHTML = icon('folder');
  const footer = $('sidebar-footer');
  // Regroup after plugins load or the rail grows. Reacting to button moves
  // can loop on short windows: grouping Projects adds a divider that pushes
  // it into More, then losing the divider lets it back out.
  const TOOLS = ['vaults-btn', 'servers-btn', 'prs-btn', 'postgres-btn', 'calendar-btn'];
  const ordered = () => { try { return Boolean(localStorage.getItem('orcSidebarFooterOrder')); } catch { return true; } };
  const joinTools = () => {
    if (ordered() || 'overflowed' in button.dataset || document.documentElement.hasAttribute('data-footer-dragging')) return;
    let before = button.previousElementSibling;
    while (before?.classList.contains('rail-group-sep')) before = before.previousElementSibling;
    if (TOOLS.includes(before?.id)) return;
    $(TOOLS.find(id => $(id)))?.after(button);
  };
  if ($('sidebar-more')) $('sidebar-more').before(button);
  else footer?.append(button);
  joinTools();
  window.addEventListener('orc-plugins-changed', joinTools, { signal });
  window.addEventListener('orc-model-places-updated', () => {
    state.chatModel = '';
    if (state.selectedSlug) loadDetail(state.selectedSlug);
  }, { signal });
  const railSize = new ResizeObserver(joinTools);
  if (footer) railSize.observe(footer);
  signal.addEventListener('abort', () => railSize.disconnect(), { once: true });

  let active = false;
  let listData = null;
  let detail = null;
  let pollTimer = 0;
  let listReq = 0;
  let detailReq = 0;

  let memoryRequest = 0;
  let libraryScroll = 0;
  let preferences = {};
  try { preferences = JSON.parse(localStorage.getItem('orc.projects.library')) || {}; } catch {}
  const state = {
    sort: ['name', 'deadline'].includes(preferences.sort) ? preferences.sort : 'recent',
    showHidden: true,
    memoryRepo: '', memory: null, history: false,
    selectedSlug: '',
    tab: 'overview',
    error: '',
    chatDraft: '',
    chatModel: '',
    chatEffort: '',
    editingContext: false,
    contextDraft: null,
    addingDecision: false,
    diagramName: 'flow.mmd',
    editingDiagram: false,
    diagramDraft: null,
    copiedDiagram: false,
    addingAutomation: false,
    launchingRun: false,
    newRunPrompt: '',
    importOpen: false,
    importMode: 'blank',
    importSearch: '',
    blankName: '',
    blankBrief: '',
    blankDue: '',
    importRepo: null,
    seedContext: true,
    enablePresets: true,
    linearProjects: [],
    linearLoading: false,
    linearError: '',
    selectedLinearIds: new Set(),
    openDraftId: '',
    draftBody: null,
    draftFeedback: '',
  };

  function saveLibrary() {
    try { localStorage.setItem('orc.projects.library', JSON.stringify({ sort: state.sort })); } catch {}
  }

  async function refreshMemory() {
    const seq = ++memoryRequest;
    const repos = detail?.campaign.repos || [];
    const repo = repos.includes(state.memoryRepo) ? state.memoryRepo : repos[0] || '';
    if (state.memoryRepo !== repo) state.memory = null;
    state.memoryRepo = repo;
    if (!repo || state.tab !== 'overview') return;
    const data = await readMemory(repo, signal, 'summary');
    if (!active || seq !== memoryRequest || !detail) return;
    state.memory = data;
    const block = section.querySelector('.pj-memory');
    if (block) {
      const focused = block.contains(document.activeElement);
      block.innerHTML = memories(detail.campaign, repo, data);
      if (focused) block.querySelector('button')?.focus({ preventScroll: true });
    }
  }

  async function showRunMemory() {
    const select = section.querySelector('#cmp-run-repo, #cmp-import-repo');
    const note = section.querySelector('.pj-recall');
    if (!note || !select) return;
    const repo = select.value;
    if (!repo) {
      note.textContent = 'Choose a project to use its memory.';
      return;
    }
    note.textContent = '';
    const info = await readMemory(repo, signal, 'summary');
    if (!note.isConnected || select.value !== repo) return;
    const pinned = Number(info.pinned) || 0;
    const pinnedText = pinned === 1
      ? '1 pinned memory always goes to the agent'
      : `${pinned} pinned memories always go to the agent`;
    note.textContent = info.error ? 'Memory status unavailable.' :
      info.off ? 'Memory is off for every project.' :
      !info.enabled ? 'Memory is off for this project.' :
      !info.recall ? 'Memory is paused for new runs in this project.' :
      pinned && info.total > pinned ? `${pinnedText}, plus up to three relevant ones.` :
      pinned ? `${pinnedText}.` :
      info.total ? 'Up to three relevant memories from this project go to the agent.' :
      'No memories saved for this project yet.';
  }

  async function api(path = '', body = null) {
    const opts = {
      signal,
      cache: 'no-store',
      ...(body ? {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      } : {}),
    };
    const res = await fetch('/api/campaigns' + path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
    return data;
  }

  function renderDiagrams() {
    if (!active || !detail) return;
    section.querySelectorAll('[data-mermaid-diagram]').forEach(stage => {
      const name = stage.dataset.mermaidDiagram;
      const diag = (detail.diagrams || []).find(d => d.name === name) || detail.diagrams?.[0];
      if (diag) renderMermaidInto(stage, diag.content);
    });
  }

  function render({ preserveScroll = true } = {}) {
    if (!active) return;
    const chatStream = section.querySelector('#cmp-chat-stream');
    const prevScroll = preserveScroll && chatStream ? chatStream.scrollTop : null;
    const atBottom = chatStream
      ? (chatStream.scrollHeight - chatStream.scrollTop - chatStream.clientHeight) < 36
      : true;

    const scroll = section.querySelector('.pj-scroll')?.scrollTop || 0;
    const drawerScroll = section.querySelector('.cmp-drawer-body')?.scrollTop || 0;
    const focus = document.activeElement;
    const key = section.contains(focus) && (focus.id ? '#' + CSS.escape(focus.id) :
      ['action', 'openProject', 'showProject', 'selectLinear'].map(k => {
        if (focus.dataset[k] == null) return '';
        const attr = k.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase());
        return `[data-${attr}="${CSS.escape(focus.dataset[k])}"]`;
      }).find(Boolean));
    section.innerHTML = renderCampaignsScreen(listData, detail, state);
    section.querySelector('.pj-scroll').scrollTop = preserveScroll ? scroll : (state.selectedSlug ? 0 : libraryScroll);
    const drawer = section.querySelector('.cmp-drawer-body');
    if (drawer) drawer.scrollTop = drawerScroll;
    if (key && section.querySelector(key) && !section.querySelector(key).closest('[inert]')) {
      section.querySelector(key).focus({ preventScroll: true });
    } else if (drawer) {
      drawer.querySelector('input, textarea, button')?.focus({ preventScroll: true });
    }
    renderDiagrams();
    showRunMemory();

    const nextStream = section.querySelector('#cmp-chat-stream');
    if (nextStream) {
      if (atBottom) nextStream.scrollTop = nextStream.scrollHeight;
      else if (prevScroll !== null) nextStream.scrollTop = prevScroll;
    }
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (!active || document.hidden) return;
    const ms = detail?.chatState?.running ? BUSY_POLL_MS : IDLE_POLL_MS;
    pollTimer = setTimeout(() => refresh(true), ms);
  }

  async function loadLinearProjects() {
    state.linearLoading = true;
    state.linearError = '';
    render();
    try {
      const res = await api('/linear/projects');
      state.linearProjects = res.projects || [];
    } catch (err) {
      state.linearError = err.message;
    } finally {
      state.linearLoading = false;
      render();
    }
  }

  async function loadDetail(slug, { quiet = false } = {}) {
    if (!slug) {
      detail = null;
      render();
      return;
    }
    const id = ++detailReq;
    try {
      const next = await api('/' + encodeURIComponent(slug));
      if (!active || id !== detailReq) return;
      const chatChanged = next.chatState?.running !== detail?.chatState?.running ||
        JSON.stringify(next.chat) !== JSON.stringify(detail?.chat);
      if (quiet && !chatChanged && (JSON.stringify(next) === JSON.stringify(detail) ||
          section.querySelector('.cmp-drawer, .cmp-auto-form, #cmp-dec-title') ||
          section.contains(document.activeElement))) {
        refreshMemory();
        schedulePoll();
        return;
      }
      detail = next;
      refreshMemory();
      state.error = '';
      if (!state.chatModel) state.chatModel = next.campaign.defaultModel || '';
      if (!state.chatEffort) state.chatEffort = next.campaign.defaultEffort || '';
      render();
      schedulePoll();
    } catch (err) {
      if (!active || id !== detailReq) return;
      if (!quiet) {
        state.error = err.message;
        detail = null;
        memoryRequest++;
        render();
      }
    }
  }

  async function loadList({ quiet = false } = {}) {
    const id = ++listReq;
    try {
      const next = await api('');
      if (!active || id !== listReq) return;
      const changed = JSON.stringify([next.campaigns, next.overview]) !== JSON.stringify([listData?.campaigns, listData?.overview]);
      listData = next;
      state.error = '';
      if (!state.selectedSlug && (!quiet || (changed && !state.importOpen && !section.querySelector('orc-menu[open]')))) render();
      schedulePoll();
    } catch (err) {
      if (!active || id !== listReq) return;
      if (!quiet) {
        state.error = err.message;
        render();
      }
    }
  }

  async function refresh(quiet = true) {
    if (state.selectedSlug) await loadDetail(state.selectedSlug, { quiet });
    else await loadList({ quiet });
  }

  function applyDetail(next) {
    if (!active || next.campaign.slug !== state.selectedSlug) return;
    detailReq++;
    detail = next;
    refreshMemory();
    state.error = '';
    if (listData?.campaigns) {
      const idx = listData.campaigns.findIndex(c => c.slug === next.campaign.slug);
      const summary = {
        ...next.campaign,
        readyDrafts: (next.drafts || []).filter(d => d.status === 'ready').length,
      };
      if (idx >= 0) listData.campaigns[idx] = summary;
      else listData.campaigns.unshift(summary);
    }
    render();
    schedulePoll();
  }

  function setHash(slug, tab = 'overview') {
    const target = slug
      ? (tab && tab !== 'overview' ? `#campaigns/${encodeURIComponent(slug)}/${tab}` : `#campaigns/${encodeURIComponent(slug)}`)
      : '#campaigns';
    if (location.hash !== target) location.hash = target;
  }

  function parseHash(hash) {
    const raw = String(hash || location.hash || '').replace(/^#/, '');
    const parts = raw.split('/').filter(Boolean);
    const slug = parts[1] ? decodeURIComponent(parts[1]) : '';
    const tab = parts[2] && VALID_TABS.has(parts[2]) ? parts[2] : 'overview';
    return { slug, tab };
  }

  function show(hash) {
    window.orcCloseContentFind?.();
    document.querySelectorAll('.run.active').forEach(el => el.classList.remove('active'));
    for (const id of SIBLING_VIEWS) {
      const el = $(id);
      if (el) el.hidden = true;
    }
    section.hidden = false;
    active = true;
    const { slug, tab } = parseHash(hash);
    clearTimeout(pollTimer);
    listReq++;
    detailReq++;
    memoryRequest++;
    if (slug !== state.selectedSlug) {
      if (!state.selectedSlug) libraryScroll = section.querySelector('.pj-scroll')?.scrollTop || 0;
      Object.assign(state, { memory: null, memoryRepo: '', history: false, launchingRun: false,
        chatDraft: '', newRunPrompt: '', chatModel: '', chatEffort: '', addingAutomation: false, error: '' });
      if (slug) state.importOpen = false;
      state.selectedSlug = slug;
      detail = null;
      state.editingContext = false;
      state.contextDraft = null;
      state.addingDecision = false;
      state.editingDiagram = false;
      state.diagramDraft = null;
      state.openDraftId = '';
      state.draftBody = null;
    }
    state.tab = tab;
    render({ preserveScroll: false });
    refresh(false);
    if (state.importOpen && state.importMode !== 'blank' && !state.linearProjects.length && !state.linearLoading) {
      loadLinearProjects();
    }
  }

  // Open the drawer that makes a feature, from the Projects screen or project home.
  function newFeature(mode, project = null) {
    Object.assign(state, { importOpen: true, importMode: mode, importSearch: '', selectedLinearIds: new Set() });
    if (project !== null) state.importRepo = Object.keys(listData?.projects || {}).find(real =>
      (listData.overview || []).some(row => row.path === project && row.real === real)) ?? project;
    if (location.hash !== '#campaigns') location.hash = 'campaigns';
    else if (active) render();
    if (mode !== 'blank' && !state.linearProjects.length && !state.linearLoading) loadLinearProjects();
  }

  async function setHidden(project, hidden) {
    listData = { ...listData, ...await api('/projects/hide', { project, hidden }) };
    if (hidden) state.showHidden = true;
    render();
    announce(hidden ? 'Project hidden. It stays in the Hidden list below.' : 'Project shown again.');
    // The switcher on project home reads the same list.
    window.dispatchEvent(new CustomEvent('orc:projects-hidden'));
  }

  function hide() {
    active = false;
    memoryRequest++;
    memory.close();
    clearTimeout(pollTimer);
    section.hidden = true;
    section.replaceChildren();
  }

  async function submitChat() {
    const input = section.querySelector('#cmp-chat-input');
    const prompt = (input?.value ?? state.chatDraft ?? '').trim();
    if (!prompt || !state.selectedSlug) return;
    const model = section.querySelector('#cmp-chat-model')?.value || state.chatModel;
    const effort = section.querySelector('#cmp-chat-effort')?.value || state.chatEffort;
    state.chatDraft = '';
    state.history = true;
    try {
      const next = await api(`/${encodeURIComponent(state.selectedSlug)}/chat`, { prompt, model, effort });
      applyDetail(next);
    } catch (err) {
      toast(err.message, { kind: 'error' });
    }
  }

  section.addEventListener('click', async event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const view = target.closest('.pf-view [data-view]');
    if (view) {
      chooseView(view.dataset.view);
      render();
      section.querySelector(`.pf-view [data-view="${view.dataset.view}"]`)?.focus();
      return;
    }
    const row = target.closest('[data-open-project], [data-hide-project], [data-show-project], [data-project-memory]');
    if (row) {
      const { openProject, hideProject, showProject, projectMemory, projectName } = row.dataset;
      try {
        if (openProject) ncSwitchProject(openProject, null, { explicit: true });
        else if (projectMemory) memory.open(projectMemory, projectName);
        else await setHidden(hideProject || showProject, Boolean(hideProject));
      } catch (err) {
        toast(err.message, { kind: 'error' });
      }
      return;
    }

    const tabBtn = target.closest('[data-tab]');
    if (tabBtn) {
      const nextTab = tabBtn.dataset.tab;
      if (VALID_TABS.has(nextTab)) {
        state.tab = nextTab;
        setHash(state.selectedSlug, nextTab);
        render();
      }
      return;
    }

    const modeBtn = target.closest('[data-import-mode]');
    if (modeBtn) {
      newFeature(modeBtn.dataset.importMode);
      return;
    }

    const linearBtn = target.closest('[data-select-linear]');
    if (linearBtn) {
      const id = linearBtn.dataset.selectLinear;
      if (!state.selectedLinearIds.delete(id)) state.selectedLinearIds.add(id);
      render();
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const slug = state.selectedSlug;

    try {
      if (action === 'retry') return refresh(false);
      if (action === 'history') {
        state.history = !state.history;
        render();
      } else if (action === 'add-project') {
        window.orcOpenAddProject?.();
      } else if (action === 'set-done') {
        applyDetail(await api(`/${encodeURIComponent(slug)}/done`, { done: actionEl.dataset.done === 'true' }));
        announce(detail.campaign.done ? 'Feature marked done.' : 'Feature brought back.');
      } else if (action === 'rename-feature') {
        const name = window.prompt('Feature name', detail.campaign.name)?.trim();
        if (name && name !== detail.campaign.name) applyDetail(await api(`/${encodeURIComponent(slug)}/rename`, { name }));
      } else if (action === 'unlink-linear') {
        applyDetail(await api(`/${encodeURIComponent(slug)}/linear`, { op: 'remove', projectId: actionEl.dataset.projectId }));
      } else if (action === 'open-link-linear') {
        Object.assign(state, { importOpen: true, importMode: 'link', importSearch: '', selectedLinearIds: new Set() });
        render();
        if (!state.linearProjects.length) loadLinearProjects();
      } else if (action === 'link-linear') {
        const chosen = state.linearProjects.filter(p => state.selectedLinearIds.has(p.projectId));
        let next;
        for (const linear of chosen) next = await api(`/${encodeURIComponent(slug)}/linear`, { op: 'add', linear });
        state.importOpen = false;
        if (next) applyDetail(next);
        else render();
      } else if (action === 'memories') {
        memory.open(state.memoryRepo, repoLabel(detail.campaign, state.memoryRepo));
      } else if (action === 'link-repository') {
        const repo = section.querySelector('#pj-link-repo').value;
        const next = await api(`/${encodeURIComponent(slug)}/repository`, { repo });
        if (slug !== state.selectedSlug) return;
        state.memoryRepo = repo;
        state.memory = null;
        applyDetail(next);
        setHash(slug);
      } else if (action === 'close-import') {
        state.importOpen = false;
        render();
      } else if (action === 'create-campaign') {
        if (state.creating) return;
        const repoEl = section.querySelector('#cmp-import-repo');
        const repo = repoEl ? repoEl.value : (state.importRepo || '');
        const seedContext = Boolean(section.querySelector('#cmp-seed-context')?.checked ?? state.seedContext);
        const enablePresets = Boolean(section.querySelector('#cmp-enable-presets')?.checked ?? state.enablePresets);
        const payload = { repos: repo ? [repo] : [], seedContext, enablePresets };
        if (state.importMode === 'linear') {
          const chosen = state.linearProjects.filter(p => state.selectedLinearIds.has(p.projectId));
          if (!chosen.length) throw new Error('Select a Linear project or switch to New.');
          payload.name = chosen[0].projectName;
          payload.linearProjects = chosen;
        } else {
          const name = (section.querySelector('#cmp-blank-name')?.value ?? state.blankName ?? '').trim();
          if (!name) throw new Error('Enter a feature name.');
          const brief = (section.querySelector('#cmp-blank-brief')?.value ?? state.blankBrief ?? '').trim();
          payload.name = name;
          if (brief) payload.brief = brief;
          if (state.blankDue) payload.dueDate = state.blankDue;
        }
        state.creating = true;
        actionEl.disabled = true;
        const created = await api('', payload).finally(() => {
          state.creating = false;
          actionEl.disabled = false;
        });
        if (!active || !state.importOpen) return;
        state.importOpen = false;
        Object.assign(state, { blankName: '', blankBrief: '', blankDue: '', selectedLinearIds: new Set() });
        setHash(created.campaign.slug, 'overview');
        listData = null;
        announce(`Created feature ${created.campaign.name}`);
      } else if (action === 'sync-linear') {
        const next = await api(`/${encodeURIComponent(slug)}/sync-linear`, {});
        applyDetail(next);
        toast('Synced with Linear');
      } else if (action === 'send-chat') {
        await submitChat();
      } else if (action === 'stop-chat') {
        const next = await api(`/${encodeURIComponent(slug)}/chat/stop`, {});
        applyDetail(next);
      } else if (action === 'edit-context') {
        state.editingContext = true;
        state.contextDraft = detail?.context || '';
        render();
      } else if (action === 'cancel-context') {
        state.editingContext = false;
        state.contextDraft = null;
        render();
      } else if (action === 'save-context') {
        const text = section.querySelector('#cmp-context-editor')?.value ?? '';
        const next = await api(`/${encodeURIComponent(slug)}/context`, { text });
        state.editingContext = false;
        state.contextDraft = null;
        applyDetail(next);
        toast('Saved context.md');
      } else if (action === 'refresh-context') {
        const next = await api(`/${encodeURIComponent(slug)}/context`, { op: 'refresh' });
        applyDetail(next);
        toast('Refreshed context.md from linked runs');
      } else if (action === 'add-decision') {
        state.addingDecision = true;
        render();
      } else if (action === 'cancel-decision') {
        state.addingDecision = false;
        render();
      } else if (action === 'save-decision') {
        const kind = section.querySelector('#cmp-dec-kind')?.value || 'decided';
        const title = section.querySelector('#cmp-dec-title')?.value?.trim() || '';
        const rationale = section.querySelector('#cmp-dec-rationale')?.value?.trim() || '';
        const ref = section.querySelector('#cmp-dec-ref')?.value?.trim() || '';
        const next = await api(`/${encodeURIComponent(slug)}/decisions`, { op: 'add', kind, title, rationale, ref });
        state.addingDecision = false;
        applyDetail(next);
      } else if (action === 'delete-decision') {
        const id = actionEl.dataset.decisionId;
        const next = await api(`/${encodeURIComponent(slug)}/decisions`, { op: 'delete', id });
        applyDetail(next);
      } else if (action === 'copy-mermaid') {
        const name = actionEl.dataset.diagramName || 'flow.mmd';
        const diag = (detail?.diagrams || []).find(d => d.name === name) || detail?.diagrams?.[0];
        if (diag?.content) {
          await navigator.clipboard?.writeText(diag.content).catch(() => {});
          state.copiedDiagram = true;
          render();
          setTimeout(() => { state.copiedDiagram = false; if (active) render(); }, 1500);
        }
      } else if (action === 'toggle-diagram-source') {
        state.editingDiagram = !state.editingDiagram;
        const diag = (detail?.diagrams || []).find(d => d.name === state.diagramName) || detail?.diagrams?.[0];
        state.diagramDraft = diag?.content || '';
        render();
      } else if (action === 'save-diagram') {
        const name = actionEl.dataset.diagramName || state.diagramName || 'flow.mmd';
        const content = section.querySelector('#cmp-diagram-source')?.value ?? '';
        const next = await api(`/${encodeURIComponent(slug)}/diagrams`, { op: 'save', name, content });
        state.diagramDraft = null;
        applyDetail(next);
        toast(`Saved diagrams/${name}`);
      } else if (action === 'refresh-diagram') {
        const name = actionEl.dataset.diagramName || state.diagramName || 'flow.mmd';
        const next = await api(`/${encodeURIComponent(slug)}/diagrams`, { op: 'refresh', name });
        state.diagramDraft = null;
        applyDetail(next);
        toast(`Refreshed diagrams/${name}`);
      } else if (action === 'enable-preset') {
        const presetId = actionEl.dataset.presetId;
        const next = await api(`/${encodeURIComponent(slug)}/automations`, { op: 'enable_preset', presetId });
        applyDetail(next);
      } else if (action === 'add-automation') {
        state.addingAutomation = true;
        render();
      } else if (action === 'cancel-automation') {
        state.addingAutomation = false;
        render();
      } else if (action === 'save-automation') {
        const title = section.querySelector('#cmp-auto-title')?.value?.trim() || '';
        const trigType = section.querySelector('#cmp-auto-trigger')?.value || 'days';
        const actionType = section.querySelector('#cmp-auto-action')?.value || 'remind';
        const model = section.querySelector('#cmp-auto-model')?.value || '';
        const prompt = section.querySelector('#cmp-auto-prompt')?.value?.trim() || title;
        let trigger;
        if (trigType === 'days') trigger = { type: 'days', days: ['mon'], times: ['10:00'], everyWeeks: 1 };
        else if (trigType === 'once') {
          const dt = new Date(Date.now() + 24 * 3600 * 1000);
          trigger = { type: 'once', at: `${dt.toISOString().slice(0, 10)}T09:30` };
        } else {
          trigger = { type: trigType };
        }
        const next = await api(`/${encodeURIComponent(slug)}/automations`, {
          op: 'create', title, trigger, action: actionType, model, prompt, notify: true,
        });
        state.addingAutomation = false;
        applyDetail(next);
      } else if (action === 'run-automation') {
        const id = actionEl.dataset.automationId;
        const next = await api(`/${encodeURIComponent(slug)}/automations`, { op: 'run', id });
        applyDetail(next);
        toast('Automation ran');
      } else if (action === 'delete-automation') {
        const id = actionEl.dataset.automationId;
        const next = await api(`/${encodeURIComponent(slug)}/automations`, { op: 'delete', id });
        applyDetail(next);
      } else if (action === 'draft-linear' || action === 'draft-notion') {
        const kind = action === 'draft-linear' ? 'linear_update' : 'notion_doc';
        const next = await api(`/${encodeURIComponent(slug)}/drafts`, { op: 'create', kind });
        state.openDraftId = next.draft?.id || '';
        state.draftBody = next.draft?.body ?? null;
        state.draftFeedback = '';
        applyDetail(next);
      } else if (action === 'open-draft') {
        const id = actionEl.dataset.draftId;
        const draft = (detail?.drafts || []).find(d => d.id === id);
        state.openDraftId = id;
        state.draftBody = draft?.body ?? '';
        state.draftFeedback = '';
        render();
      } else if (action === 'close-draft') {
        state.openDraftId = '';
        state.draftBody = null;
        state.draftFeedback = '';
        render();
      } else if (action === 'copy-draft') {
        const text = section.querySelector('#cmp-draft-body')?.value ?? state.draftBody ?? '';
        await navigator.clipboard?.writeText(text).catch(() => {});
        state.draftFeedback = 'Copied Markdown to clipboard.';
        render();
      } else if (action === 'save-draft') {
        const id = actionEl.dataset.draftId;
        const bodyText = section.querySelector('#cmp-draft-body')?.value ?? '';
        const next = await api(`/${encodeURIComponent(slug)}/drafts`, { op: 'save', id, body: bodyText });
        state.draftBody = bodyText;
        state.draftFeedback = 'Draft saved.';
        applyDetail(next);
      } else if (action === 'post-linear') {
        const id = actionEl.dataset.draftId;
        const bodyText = section.querySelector('#cmp-draft-body')?.value ?? '';
        const next = await api(`/${encodeURIComponent(slug)}/drafts`, { op: 'post_linear', id, body: bodyText });
        state.draftFeedback = 'Posted update to Linear.';
        applyDetail(next);
      } else if (action === 'export-notion') {
        const id = actionEl.dataset.draftId;
        const bodyText = section.querySelector('#cmp-draft-body')?.value ?? '';
        const parentPageId = section.querySelector('#cmp-notion-parent')?.value?.trim() || '';
        const next = await api(`/${encodeURIComponent(slug)}/drafts`, { op: 'export_notion', id, body: bodyText, parentPageId });
        state.draftFeedback = next.exported?.url ? `Exported to Notion: ${next.exported.url}` : 'Notion Markdown ready (copied or ready to paste).';
        if (!parentPageId) await navigator.clipboard?.writeText(next.markdown || bodyText).catch(() => {});
        applyDetail(next);
      } else if (action === 'open-new-run') {
        state.tab = 'runs';
        state.launchingRun = true;
        setHash(slug, 'runs');
        render();
      } else if (action === 'cancel-new-run') {
        state.launchingRun = false;
        state.newRunPrompt = '';
        render();
      } else if (action === 'start-issue-run') {
        const key = actionEl.dataset.issueKey;
        const title = actionEl.dataset.issueTitle;
        state.launchingRun = true;
        state.newRunPrompt = `${key}: ${title}`;
        render();
      } else if (action === 'launch-new-run') {
        const repo = section.querySelector('#cmp-run-repo')?.value || '';
        const mode = section.querySelector('#cmp-run-mode')?.value || 'orc-plan';
        const prompt = section.querySelector('#cmp-run-prompt')?.value?.trim() || '';
        const next = await api(`/${encodeURIComponent(slug)}/runs/new`, { repo, mode, prompt });
        state.launchingRun = false;
        state.newRunPrompt = '';
        applyDetail(next);
        toast(`Started run ${next.runId}`);
      } else if (action === 'link-existing-run') {
        const runId = section.querySelector('#cmp-link-run-select')?.value || '';
        if (!runId) return;
        const next = await api(`/${encodeURIComponent(slug)}/runs/link`, { runId, link: true });
        applyDetail(next);
      } else if (action === 'unlink-run') {
        const runId = actionEl.dataset.runId;
        const next = await api(`/${encodeURIComponent(slug)}/runs/link`, { runId, link: false });
        applyDetail(next);
      }
    } catch (err) {
      toast(err.message, { kind: 'error' });
    }
  });

  section.addEventListener('change', async event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.id === 'pj-sort') {
      state.sort = target.value;
      saveLibrary();
      render();
      return;
    }
    if (target.id === 'pf-due') {
      if (target.value && !wholeDate(target.value)) return;
      try {
        applyDetail(await api(`/${encodeURIComponent(state.selectedSlug)}/deadline`, { date: target.value || null }));
      } catch (err) {
        toast(err.message, { kind: 'error' });
      }
      return;
    }
    if (target.id === 'cmp-blank-due') state.blankDue = target.value;
    if (target.id === 'pj-repository') {
      state.memoryRepo = target.value;
      state.memory = null;
      refreshMemory();
      render();
      return;
    }
    if (target.id === 'cmp-chat-model') state.chatModel = target.value;
    if (target.id === 'cmp-chat-effort') state.chatEffort = target.value;
    if (target.id === 'cmp-diagram-select') {
      state.diagramName = target.value;
      state.diagramDraft = null;
      render();
      return;
    }
    if (target.id === 'cmp-run-repo' || target.id === 'cmp-import-repo') showRunMemory();
    if (target.id === 'cmp-import-repo') state.importRepo = target.value;
    if (target.id === 'cmp-seed-context') state.seedContext = target.checked;
    if (target.id === 'cmp-enable-presets') state.enablePresets = target.checked;

    if (target.matches('[data-toggle-automation]')) {
      const id = target.dataset.toggleAutomation;
      try {
        const next = await api(`/${encodeURIComponent(state.selectedSlug)}/automations`, {
          op: 'toggle', id, enabled: target.checked,
        });
        applyDetail(next);
      } catch (err) {
        toast(err.message, { kind: 'error' });
        render();
      }
    }
  });

  section.addEventListener('input', event => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.id === 'cmp-chat-input') state.chatDraft = target.value;
    else if (target.id === 'cmp-context-editor') state.contextDraft = target.value;
    else if (target.id === 'cmp-diagram-source') state.diagramDraft = target.value;
    else if (target.id === 'cmp-draft-body') state.draftBody = target.value;
    else if (target.id === 'cmp-blank-name') state.blankName = target.value;
    else if (target.id === 'cmp-blank-brief') state.blankBrief = target.value;
    else if (target.id === 'cmp-run-prompt') state.newRunPrompt = target.value;
    else if (target.id === 'cmp-import-search') {
      state.importSearch = target.value;
      const list = section.querySelector('.cmp-import-list');
      if (list) {
        const prevCaret = target.selectionStart;
        render();
        const nextInput = section.querySelector('#cmp-import-search');
        if (nextInput) {
          nextInput.focus({ preventScroll: true });
          if (typeof prevCaret === 'number') nextInput.setSelectionRange(prevCaret, prevCaret);
        }
      }
    }
  });

  section.addEventListener('toggle', event => {
    if (event.target.matches?.('.pf-hidden')) state.showHidden = event.target.open;
  }, true);

  section.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (state.openDraftId) {
        state.openDraftId = '';
        render();
      } else if (state.importOpen) {
        state.importOpen = false;
        render();
      }
      return;
    }
    if (event.target?.id === 'cmp-chat-input' && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submitChat();
    }
  });

  commands(() => [
    { label: 'Open Projects', sub: 'Every repository with its features, deadlines and runs', action: () => { location.hash = 'campaigns'; } },
    { label: 'New feature', sub: 'A named piece of work inside a project', action: () => newFeature('blank') },
    { label: 'Import feature from Linear', sub: 'Make a feature from one or more Linear projects', action: () => newFeature('linear') },
  ]);
  const disposeHome = extendProjectComposer(projectHomeFeatures({ api, newFeature }));

  registerView({ hash: 'campaigns', subroutes: true, show, hide });

  document.addEventListener('visibilitychange', () => {
    if (!active || document.hidden) return;
    refresh(true);
  }, { signal });

  const modeObserver = new MutationObserver(() => {
    if (!active) return;
    section.querySelectorAll('[data-mermaid-diagram]').forEach(stage => {
      delete stage.dataset.renderedMode;
    });
    renderDiagrams();
  });
  modeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  signal.addEventListener('abort', () => modeObserver.disconnect(), { once: true });

  return () => {
    hide();
    modeObserver.disconnect();
    section.remove();
    button.remove();
    memory.dispose();
    disposeHome();
    style.remove();
    if (location.hash === '#campaigns' || location.hash.startsWith('#campaigns/')) {
      location.hash = 'new';
    }
  };
}
