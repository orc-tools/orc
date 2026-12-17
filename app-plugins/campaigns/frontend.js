import { $, announce, toast } from '/js/core.js';
import { renderMermaidInto } from './diagram.js';
import { ICONS, renderCampaignsScreen } from './views.js';

const SIBLING_VIEWS = [
  'empty', 'head', 'tabs', 'version-banner', 'content', 'settings-view',
  'changelog-view', 'new-view', 'stats-view', 'gallery-view', 'servers-view',
  'bots-view', 'welcome-view', 'run-times',
];
const VALID_TABS = new Set(['overview', 'context', 'diagram', 'automations', 'runs']);
const IDLE_POLL_MS = 12000;
const BUSY_POLL_MS = 1600;

export async function activate({ signal, base, commands, view: registerView }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'campaigns.css';
  document.head.append(style);

  const section = document.createElement('section');
  section.id = 'campaigns-view';
  section.setAttribute('aria-label', 'Campaigns');
  section.hidden = true;
  if ($('servers-view')) $('servers-view').after(section);
  else $('settings-view')?.before(section);

  const button = document.createElement('orc-icon-button');
  button.id = 'campaigns-btn';
  button.setAttribute('href', '#campaigns');
  button.setAttribute('label', 'Campaigns');
  button.setAttribute('data-caption', 'Campaigns');
  button.setAttribute('size', 'compact');
  button.innerHTML = ICONS.flag;
  const footer = $('sidebar-footer');
  if ($('vaults-btn')) $('vaults-btn').after(button);
  else if ($('servers-btn')) $('servers-btn').after(button);
  else if ($('sidebar-more')) $('sidebar-more').before(button);
  else footer?.append(button);

  let active = false;
  let listData = null;
  let detail = null;
  let pollTimer = 0;
  let listReq = 0;
  let detailReq = 0;

  const state = {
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
    importRepo: null,
    seedContext: true,
    enablePresets: true,
    linearProjects: [],
    linearLoading: false,
    linearError: '',
    selectedLinearId: '',
    openDraftId: '',
    draftBody: null,
    draftFeedback: '',
  };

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

    section.innerHTML = renderCampaignsScreen(listData, detail, state);
    renderDiagrams();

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
      if (!state.selectedLinearId && state.linearProjects.length) {
        state.selectedLinearId = state.linearProjects[0].projectId;
      }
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
      if (quiet && section.contains(document.activeElement) && document.activeElement.matches('input, textarea, orc-select')) {
        // Defer full re-render while user is actively typing/picking; only update if chat finished
        if (JSON.stringify(next.chat) === JSON.stringify(detail?.chat) && next.chatState?.running === detail?.chatState?.running) {
          detail = next;
          schedulePoll();
          return;
        }
      }
      detail = next;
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
        render();
      }
    }
  }

  async function loadList({ quiet = false } = {}) {
    const id = ++listReq;
    try {
      const next = await api('');
      if (!active || id !== listReq) return;
      listData = next;
      if (!state.selectedSlug && next.campaigns?.length) {
        state.selectedSlug = next.campaigns[0].slug;
        await loadDetail(state.selectedSlug, { quiet });
        return;
      }
      if (!quiet || !section.contains(document.activeElement)) {
        render();
      }
    } catch (err) {
      if (!active || id !== listReq) return;
      if (!quiet) {
        state.error = err.message;
        render();
      }
    }
  }

  async function refresh(quiet = true) {
    await loadList({ quiet });
    if (state.selectedSlug) await loadDetail(state.selectedSlug, { quiet });
  }

  function applyDetail(next) {
    detail = next;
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
    if (slug && slug !== state.selectedSlug) {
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
    render();
    loadList();
    if (state.selectedSlug) loadDetail(state.selectedSlug);
    if (state.importOpen && state.importMode === 'linear' && !state.linearProjects.length && !state.linearLoading) {
      loadLinearProjects();
    }
  }

  function hide() {
    active = false;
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

    const selectCamp = target.closest('[data-select-campaign]');
    if (selectCamp) {
      const slug = selectCamp.dataset.selectCampaign;
      state.selectedSlug = slug;
      state.tab = 'overview';
      state.openDraftId = '';
      setHash(slug, 'overview');
      loadDetail(slug);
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
      state.importMode = modeBtn.dataset.importMode;
      render();
      if (state.importMode === 'linear' && !state.linearProjects.length && !state.linearLoading) {
        loadLinearProjects();
      }
      return;
    }

    const linearBtn = target.closest('[data-select-linear]');
    if (linearBtn) {
      state.selectedLinearId = linearBtn.dataset.selectLinear;
      render();
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    const slug = state.selectedSlug;

    try {
      if (action === 'open-import') {
        actionEl.closest('orc-split-button')?.close?.();
        state.importOpen = true;
        state.importMode = 'linear';
        render();
        if (!state.linearProjects.length) loadLinearProjects();
      } else if (action === 'open-blank') {
        actionEl.closest('orc-split-button')?.close?.();
        state.importOpen = true;
        state.importMode = 'blank';
        render();
      } else if (action === 'close-import') {
        state.importOpen = false;
        render();
      } else if (action === 'create-campaign') {
        const repoEl = section.querySelector('#cmp-import-repo');
        const repo = repoEl ? repoEl.value : (state.importRepo || '');
        const seedContext = Boolean(section.querySelector('#cmp-seed-context')?.checked ?? state.seedContext);
        const enablePresets = Boolean(section.querySelector('#cmp-enable-presets')?.checked ?? state.enablePresets);
        const payload = { repos: repo ? [repo] : [], seedContext, enablePresets };
        if (state.importMode === 'linear') {
          const proj = state.linearProjects.find(p => p.projectId === state.selectedLinearId) || state.linearProjects[0];
          if (!proj) throw new Error('Select a Linear project or switch to New.');
          payload.name = proj.projectName;
          payload.linear = proj;
        } else {
          const name = (section.querySelector('#cmp-blank-name')?.value ?? state.blankName ?? '').trim();
          if (!name) throw new Error('Enter a campaign name.');
          const brief = (section.querySelector('#cmp-blank-brief')?.value ?? state.blankBrief ?? '').trim();
          payload.name = name;
          if (brief) payload.brief = brief;
        }
        const created = await api('', payload);
        state.importOpen = false;
        state.blankName = '';
        state.blankBrief = '';
        state.selectedSlug = created.campaign.slug;
        state.tab = 'overview';
        setHash(created.campaign.slug, 'overview');
        await loadList({ quiet: true });
        applyDetail(created);
        announce(`Created campaign ${created.campaign.name}`);
      } else if (action === 'sync-linear') {
        const next = await api(`/${encodeURIComponent(slug)}/sync-linear`, {});
        applyDetail(next);
        toast('Synced Linear project issues');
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
        const model = section.querySelector('#cmp-auto-model')?.value || 'claude-sonnet-5-5';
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
    if (target.id === 'cmp-chat-model') state.chatModel = target.value;
    if (target.id === 'cmp-chat-effort') state.chatEffort = target.value;
    if (target.id === 'cmp-diagram-select') {
      state.diagramName = target.value;
      state.diagramDraft = null;
      render();
      return;
    }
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
    { label: 'Open Campaigns', sub: 'Context.md, decisions, diagrams, automations & Linear projects', action: () => { location.hash = 'campaigns'; } },
    {
      label: 'New Campaign',
      sub: 'Create a standalone campaign or import from Linear',
      action: () => {
        state.importOpen = true;
        state.importMode = 'blank';
        location.hash = 'campaigns';
        if (active) render();
      },
    },
    {
      label: 'New Campaign from Linear',
      sub: 'Import a Linear project into a campaign',
      action: () => {
        state.importOpen = true;
        state.importMode = 'linear';
        location.hash = 'campaigns';
        if (active) {
          render();
          if (!state.linearProjects.length) loadLinearProjects();
        }
      },
    },
  ]);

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
    style.remove();
    if (location.hash === '#campaigns' || location.hash.startsWith('#campaigns/')) {
      location.hash = 'new';
    }
  };
}
