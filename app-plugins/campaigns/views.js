import { cover, icon, library, repoLabel, repoOptions } from './library.js';
import { dayLabel, dueHtml, plural } from './features.js';
import { esc } from '/js/core.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';

const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = {
  flag: `<svg ${ICON_ATTRS}><path d="M5 3v18"/><path d="M5 4h11l-2.2 4L16 12H5"/></svg>`,
  plus: `<svg ${ICON_ATTRS}><path d="M12 5v14M5 12h14"/></svg>`,
  close: `<svg ${ICON_ATTRS}><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  search: `<svg ${ICON_ATTRS}><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`,
  copy: `<svg ${ICON_ATTRS}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>`,
  check: `<svg ${ICON_ATTRS}><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`,
  refresh: `<svg ${ICON_ATTRS}><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/></svg>`,
  bell: `<svg ${ICON_ATTRS}><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M10.3 20a2 2 0 0 0 3.4 0"/></svg>`,
  trash: `<svg ${ICON_ATTRS}><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/></svg>`,
  play: `<svg ${ICON_ATTRS}><path d="M7 5l12 7-12 7z"/></svg>`,
};

export function relTime(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (!Number.isFinite(dt.getTime())) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - dt.getTime()) / 60000));
  if (minutes < 60) return minutes ? minutes + 'm' : 'now';
  if (minutes < 1440) return Math.floor(minutes / 60) + 'h';
  return Math.floor(minutes / 1440) + 'd';
}

export function renderMd(text) {
  const html = outsideMarkdownHtml(text || '', { newTab: true });
  if (html !== null) return html;
  return `<pre class="cmp-pre-plain">${esc(text || '')}</pre>`;
}

function modelLabel(models, modelId, effort) {
  const found = (models || []).find(m => m.id === modelId);
  const base = found ? found.label : (modelId || 'Default model');
  return effort ? `${base} ${effort.charAt(0).toUpperCase() + effort.slice(1)}` : base;
}

function renderProgressBar(pct, label) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  return `<div class="cmp-progress-track" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${clamped}" aria-valuemin="0" aria-valuemax="100"><div class="cmp-progress-fill" style="width:${clamped}%"></div></div>`;
}

function renderCardPill(card) {
  const tone = card.tone || 'accent';
  const clickable = card.draftId ? `data-action="open-draft" data-draft-id="${esc(card.draftId)}"` : '';
  const tag = clickable ? 'button type="button"' : 'div';
  const endTag = clickable ? 'button' : 'div';
  return `<${tag} class="cmp-chat-pill is-${esc(tone)}" ${clickable}>
    <i class="cmp-dot cmp-dot-${esc(tone)}"></i>
    <span class="cmp-chat-pill-label">${esc(card.label)}</span>
    ${card.detail ? `<span class="cmp-chat-pill-detail">${esc(card.detail)}</span>` : ''}
  </${endTag}>`;
}

function composer(detail, state) {
  const c = detail.campaign;
  const turns = detail.chat || [];
  const chatRunning = detail.chatState?.running;
  const models = detail.models || [];
  const selectedModel = state.chatModel || c.defaultModel || models[0]?.id;
  const selectedEffort = state.chatEffort || c.defaultEffort || 'high';

  const chatMessages = turns.length
    ? turns.map(t => {
      if (t.role === 'user') {
        return `<div class="cmp-msg cmp-msg-user"><div class="cmp-msg-bubble">${esc(t.text)}</div></div>`;
      }
      const cardsHtml = (t.cards || []).length
        ? `<div class="cmp-msg-cards">${t.cards.map(renderCardPill).join('')}</div>`
        : '';
      const bodyHtml = t.pending
        ? `<div class="pending-status">Reading the feature's context…</div>`
        : t.error
          ? `<p class="cmp-error-text">${esc(t.error)}</p>`
          : `<div class="cmp-md">${renderMd(t.text)}</div>`;
      return `<div class="cmp-msg cmp-msg-assistant"><div class="cmp-msg-bubble">${bodyHtml}${cardsHtml}</div></div>`;
    }).join('')
    : '<p class="cmp-muted">Ask a question or schedule a reminder to start a conversation.</p>';

  const modelOptions = models.map(m =>
    `<option value="${esc(m.id)}"${m.id === selectedModel ? ' selected' : ''}>${esc(m.label || m.id)}</option>`
  ).join('');
  const effortOptions = ['low', 'medium', 'high', 'xhigh', 'max'].map(eff =>
    `<option value="${eff}"${eff === selectedEffort ? ' selected' : ''}>${eff.charAt(0).toUpperCase() + eff.slice(1)}</option>`
  ).join('');

  const composer = `<div class="cmp-composer">
    <textarea id="cmp-chat-input" rows="2" placeholder="Ask about this feature or set a reminder…" aria-label="Feature chat prompt">${esc(state.chatDraft || '')}</textarea>
    <div class="cmp-composer-foot">
      <div class="cmp-composer-pickers">
        <orc-select id="cmp-chat-model" size="compact" aria-label="Chat model">${modelOptions}</orc-select>
        <orc-select id="cmp-chat-effort" size="compact" aria-label="Chat effort">${effortOptions}</orc-select>
      </div>
      <div class="cmp-composer-btns">
        <button class="pj-link pj-history" data-action="history" aria-label="Chat history" aria-expanded="${!!state.history}">${icon('chat')}<span>Chat history</span></button>
        ${chatRunning ? `<button type="button" class="cmp-btn cmp-btn-compact" data-action="stop-chat">Stop</button>` : ''}
        <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" aria-label="Send" data-action="send-chat" ${chatRunning ? 'disabled' : ''}>${icon('up')}</button>
      </div>
    </div>
  </div>`;

  return `${state.history ? `<div class="cmp-chat-stream" id="cmp-chat-stream" aria-live="polite">${chatMessages}</div>` : ''}${composer}`;
}

function recentRuns(detail) {
  const rows = (detail.runs || []).slice(0, 5);
  const count = detail.campaign.runCounts?.total || rows.length;
  const list = rows.map(run => {
    const mark = { merged: 'merge', ship: 'ship', running: 'run' }[run.bucket] || 'file';
    return `<a class="pj-item pj-run" href="#${encodeURIComponent(run.id)}">
      <span>${esc(run.title || run.id)}</span><code>${esc(run.linearRef || '')}</code>
      <span class="pj-${esc(run.bucket)}">${icon(mark)} ${esc(run.stateLabel)}</span>
      <small>${esc(relTime(run.updatedAt))}</small></a>`;
  }).join('');
  return `<section class="pj-recent">
    <header class="pj-row"><h2>${rows.length ? 'Recent runs' : 'No runs yet'}</h2>
      <div class="pj-actions"><button class="pj-link" data-tab="runs">${icon('link')} Link run</button>
        ${count ? `<button class="pj-link" data-tab="runs">View all ${count} ${icon('arrow')}</button>` : ''}
      </div>
    </header>
    ${list || '<p>Your first run will use this feature’s brief and context.</p>'}
  </section>`;
}

function schedules(detail) {
  const jobs = detail.automations || [];
  const drafts = (detail.drafts || []).filter(d => d.status === 'ready');
  const review = drafts.map(d => `<button class="pj-item" data-action="open-draft" data-draft-id="${esc(d.id)}">
    <span>${icon('edit')} ${esc(d.title || 'Update')}</span><span class="pj-ship">Review draft</span>${icon('right')}</button>`);
  const rows = jobs.filter(a => !drafts.some(d => d.automationId === a.id)).map(a =>
    `<button class="pj-item" data-tab="automations"><span>${icon('calendar')} ${esc(a.title)}</span>
      <small>${a.enabled ? esc(a.whenLabel || 'Scheduled') : 'Paused'}</small>${icon('right')}</button>`);
  return `<section class="pj-autos">
    <header class="pj-row"><h2>Automations</h2><button class="pj-link" data-tab="automations">
      ${jobs.length ? 'View all ' + jobs.length : 'Set up'} ${icon('arrow')}</button></header>
    ${[...review, ...rows].slice(0, 2).join('') || '<p>Schedule an update or a reminder in chat.</p>'}
  </section>`;
}

export function memories(project, repo, data) {
  const rows = data?.memories?.filter(m => !m.archived) || [];
  const count = data?.total ?? rows.length;
  const pinned = data?.pinned ?? rows.filter(m => m.pinned).length;
  const button = !repo ? '<button class="pj-link" data-tab="runs">Choose a project</button>' :
    `<button class="pj-link" data-action="memories">${count ? 'View all ' + count : 'Manage'} ${icon('arrow')}</button>`;
  const label = esc(repoLabel(project, repo));
  const note = !repo ? 'Put this feature under a project to use its memories.' : !data ? 'Loading memories…' :
    data.error ? esc(data.error) : data.off ? 'Memory is off for every project' : !data.enabled ? `Memory is off for ${label}` :
    (rows.length ? `Kept for ${label} and shared by all its features` : `No memories yet for ${label}`)
      + (pinned ? ` · ${pinned} pinned` : '') + (data.recall ? '' : ' · Paused');
  return `<header class="pj-row"><h2>Memories</h2>${button}</header><small>${note}</small>
    ${rows.slice(0, 2).map(m => `<p${m.pinned ? ' class="pj-memory-pinned"' : ''}>${icon(m.pinned ? 'pin' : 'bookmark')}<span>${esc(m.text)}</span>${m.pinned ? '<span class="pj-memory-tag">Pinned</span>' : ''}</p>`).join('')}`;
}

function linearProjects(p) {
  const rows = (p.linearProjects || []).map(project => {
    const name = esc(project.projectName);
    const when = project.completedAt ? `<span class="pf-tag pf-ok">Completed ${esc(dayLabel(project.completedAt))}</span>`
      : project.targetDate ? `<span class="pf-num">Target ${esc(dayLabel(project.targetDate))}</span>`
        : '<span class="pf-quiet">No target date</span>';
    return `<li><span>${project.url ? `<a href="${esc(project.url)}" target="_blank" rel="noopener">${name}</a>` : name}</span>
      <span class="pf-num pf-quiet">${project.issuesDone || 0} of ${plural(project.issuesTotal || 0, 'issue')}</span>${when}
      <button class="pj-link" data-action="unlink-linear" data-project-id="${esc(project.projectId)}" aria-label="Unlink ${name}">Unlink</button></li>`;
  }).join('');
  return `<section class="pj-linear"><h2>Linear projects</h2>
    ${rows ? `<ul role="list">${rows}</ul>
      <p class="pj-fine">The deadline is the latest target date in Linear. Change it there.</p>`
    : '<p class="pj-fine">Link a Linear project to follow its issues and take its target date as the deadline.</p>'}
    <div class="pj-linear-acts"><button class="pj-link" data-action="open-link-linear">${rows ? 'Link another Linear project' : 'Link a Linear project'}</button>
    ${rows ? '<button class="pj-link" data-action="sync-linear">Sync now</button>' : ''}</div>
  </section>`;
}

// A feature's page. The left column says what it is, the right what is happening.
function workspace(detail, state) {
  const p = detail.campaign;
  const { repos = [], linear } = p;
  const repo = state.memoryRepo;
  const home = detail.homes?.[0];
  const brief = detail.context?.split(/^## Brief[ \t]*\r?$/m)[1]?.split(/^## /m)[0].trim() || linear?.description;
  const link = (tab, mark, name, value) => `<button class="pj-item" data-tab="${tab}">
    <span>${icon(mark)} ${name}</span><small>${esc(String(value))}</small>${icon('right')}</button>`;
  // Linear owns a linked feature's date; one with no Linear project keeps its own.
  const deadline = p.done ? '<span class="pf-tag pf-ok">Done</span>'
    : p.linearProjects?.length ? dueHtml(p.deadline)
      : `${p.deadline ? dueHtml(p.deadline) : ''}<label>Deadline <input type="date" id="pf-due" value="${esc(p.deadline?.date || '')}"></label>`;
  return `<div class="pj-work">
    <div class="pj-side">
      ${home ? `<button class="pj-back pj-link" data-open-project="${esc(home.path)}">${icon('back')} ${esc(home.name)}</button>`
        : `<a class="pj-back pj-link" href="#campaigns">${icon('back')} Projects</a>`}
      <div class="pj-art">${cover(p.slug, true)}</div>
      <header class="pj-head"><h1 id="campaigns-title">${esc(p.name)}</h1>
        <div class="pj-facts">${deadline}
          ${linear ? `<span class="pf-num">${linear.issuesDone || 0} of ${plural(linear.issuesTotal || 0, 'issue')} done</span>` : ''}
          ${p.runCounts?.total ? `<span class="pf-num">${p.runCounts.merged || 0} of ${plural(p.runCounts.total, 'run')} merged</span>` : ''}
          ${repos.length > 1 ? `<orc-select size="compact" id="pj-repository" aria-label="Project whose memories show">
            ${repoOptions(repos, repo, path => repoLabel(p, path))}</orc-select>` : ''}
          <button class="pj-link" data-action="rename-feature">Rename</button>
        </div></header>
      ${linearProjects(p)}
      <section class="pj-brief"><h2>Feature brief</h2>
        <p>${esc(brief || 'Add a brief in context notes.')}</p>
        ${link('context','file','Context notes',relTime(p.contextUpdatedAt))}
        ${link('context','decisions','Decisions',detail.decisions?.length || 'Add')}
        ${link('diagram','diagram','Diagram',detail.diagrams?.[0]?.name || 'Add')}
      </section>
      <section class="pj-memory">${memories(p, repo, state.memory)}</section>
    </div>
    <div class="pj-main">
      <div class="pj-top">
        <button class="cmp-btn" data-action="set-done" data-done="${!p.done}">${p.done ? 'Bring back' : 'Mark done'}</button>
        <button class="cmp-btn cmp-btn-primary" data-action="open-new-run">${ICONS.plus} New run</button>
      </div>
      <section class="pj-chat">${composer(detail, state)}</section>
      ${recentRuns(detail)}
      ${schedules(detail)}
    </div>
  </div>`;
}

function renderContextTab(detail, state) {
  const c = detail.campaign;
  const decisions = detail.decisions || [];
  const diagrams = detail.diagrams || [];
  const primaryDiag = diagrams[0] || { name: 'flow.mmd', kind: 'mermaid', content: '' };

  const contextCard = state.editingContext
    ? `<div class="cmp-card">
        <div class="cmp-card-head">
          <div>
            <h2>context.md</h2>
            <span class="cmp-pill cmp-pill-muted">Cached research · Auto-attached to child runs</span>
          </div>
          <div class="cmp-btn-row">
            <button type="button" class="cmp-btn cmp-btn-compact" data-action="cancel-context">Cancel</button>
            <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="save-context">Save</button>
          </div>
        </div>
        <textarea id="cmp-context-editor" class="cmp-code-editor" rows="12" aria-label="Edit context.md">${esc(state.contextDraft ?? detail.context)}</textarea>
      </div>`
    : `<div class="cmp-card">
        <div class="cmp-card-head">
          <div>
            <h2>context.md</h2>
            <span class="cmp-pill cmp-pill-muted">Cached research · Auto-attached to child runs</span>
          </div>
          <div class="cmp-btn-row">
            <button type="button" class="cmp-btn cmp-btn-compact" data-action="refresh-context">${ICONS.refresh}<span>Refresh from main</span></button>
            <button type="button" class="cmp-btn cmp-btn-compact" data-action="edit-context">Edit</button>
          </div>
        </div>
        <div class="cmp-md cmp-context-body">${renderMd(detail.context)}</div>
      </div>`;

  const addDecisionForm = state.addingDecision
    ? `<div class="cmp-inline-form">
        <div class="cmp-form-row">
          <orc-select id="cmp-dec-kind" size="compact" aria-label="Decision type">
            <option value="included" selected>INCLUDED</option>
            <option value="excluded">EXCLUDED</option>
            <option value="decided">DECIDED</option>
          </orc-select>
          <input id="cmp-dec-title" type="text" placeholder="Short scope or architecture decision" aria-label="Decision title">
        </div>
        <div class="cmp-form-row">
          <input id="cmp-dec-rationale" type="text" placeholder="Rationale (why included/excluded/decided)" aria-label="Decision rationale">
          <input id="cmp-dec-ref" type="text" placeholder="Ref (e.g. PR #1842 or Run #4)" aria-label="Decision reference">
        </div>
        <div class="cmp-btn-row">
          <button type="button" class="cmp-btn cmp-btn-compact" data-action="cancel-decision">Cancel</button>
          <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="save-decision">Add decision</button>
        </div>
      </div>`
    : '';

  const decisionRows = decisions.map(d => {
    const badgeClass = d.kind === 'included' ? 'is-green' : d.kind === 'excluded' ? 'is-orange' : 'is-accent';
    const subBits = [d.date, d.ref, d.rationale].filter(Boolean);
    return `<li class="cmp-decision-row">
      <span class="cmp-badge ${badgeClass}">${esc(d.kind.toUpperCase())}</span>
      <div class="cmp-decision-copy">
        <div class="cmp-decision-title">${esc(d.title)}</div>
        ${subBits.length ? `<div class="cmp-decision-meta">${esc(subBits.join(' · '))}</div>` : ''}
      </div>
      <button type="button" class="cmp-icon-btn" data-action="delete-decision" data-decision-id="${esc(d.id)}" title="Remove decision" aria-label="Remove decision ${esc(d.title)}">${ICONS.close}</button>
    </li>`;
  }).join('');

  const decisionsCard = `<div class="cmp-card">
    <div class="cmp-card-head">
      <h2>decisions.md — Scope &amp; Decisions</h2>
      <button type="button" class="cmp-btn cmp-btn-compact" data-action="add-decision">${ICONS.plus}<span>Add</span></button>
    </div>
    ${addDecisionForm}
    ${decisions.length
      ? `<ul class="cmp-decision-list">${decisionRows}</ul>`
      : '<p class="cmp-muted cmp-small">No explicit scope decisions logged yet.</p>'}
  </div>`;

  const diagramCard = `<div class="cmp-card cmp-diagram-card">
    <div class="cmp-card-head">
      <div>
        <h2>Living Feature Diagram</h2>
        <span class="cmp-pill is-green">Synced with main · ${esc(relTime(c.diagramSyncedAt) || 'just now')}</span>
      </div>
      <div class="cmp-btn-row">
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="copy-mermaid" data-diagram-name="${esc(primaryDiag.name)}">${state.copiedDiagram ? ICONS.check : ICONS.copy}<span>${state.copiedDiagram ? 'Copied' : 'Copy Mermaid'}</span></button>
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="draft-notion">Export to Notion</button>
      </div>
    </div>
    <div class="cmp-diagram-stage" data-mermaid-diagram="${esc(primaryDiag.name)}"></div>
  </div>`;

  return `<div class="cmp-context-grid">
    <div class="cmp-context-col">${contextCard}${decisionsCard}</div>
    <div class="cmp-diagram-col">${diagramCard}</div>
  </div>`;
}

function renderDiagramTab(detail, state) {
  const diagrams = detail.diagrams || [];
  const activeName = state.diagramName && diagrams.some(d => d.name === state.diagramName)
    ? state.diagramName
    : (diagrams[0]?.name || 'flow.mmd');
  const activeDiag = diagrams.find(d => d.name === activeName) || { name: activeName, kind: 'mermaid', content: '' };

  const diagOptions = diagrams.map(d =>
    `<option value="${esc(d.name)}"${d.name === activeName ? ' selected' : ''}>diagrams/${esc(d.name)}</option>`
  ).join('');

  return `<div class="cmp-diagram-full">
    <div class="cmp-toolbar">
      <div class="cmp-toolbar-left">
        <orc-select id="cmp-diagram-select" size="compact" aria-label="Select diagram">${diagOptions}</orc-select>
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="refresh-diagram" data-diagram-name="${esc(activeName)}">${ICONS.refresh}<span>Refresh from merges</span></button>
      </div>
      <div class="cmp-btn-row">
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="copy-mermaid" data-diagram-name="${esc(activeName)}">${state.copiedDiagram ? ICONS.check : ICONS.copy}<span>${state.copiedDiagram ? 'Copied' : 'Copy Mermaid'}</span></button>
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="draft-notion">Export to Notion</button>
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="toggle-diagram-source">${state.editingDiagram ? 'Hide source' : 'Edit source'}</button>
      </div>
    </div>
    <div class="cmp-diagram-stage cmp-diagram-stage-lg" data-mermaid-diagram="${esc(activeName)}"></div>
    ${state.editingDiagram ? `<div class="cmp-card cmp-diagram-editor-card">
      <div class="cmp-card-head">
        <h3>Source · diagrams/${esc(activeName)}</h3>
        <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="save-diagram" data-diagram-name="${esc(activeName)}">Save diagram</button>
      </div>
      <textarea id="cmp-diagram-source" class="cmp-code-editor" rows="10" aria-label="Mermaid diagram source">${esc(state.diagramDraft ?? activeDiag.content)}</textarea>
    </div>` : ''}
  </div>`;
}

function renderAutomationsTab(detail, state) {
  const items = detail.automations || [];
  const drafts = detail.drafts || [];
  const presets = detail.presets || [];
  const models = detail.models || [];

  const standaloneDrafts = drafts.filter(d => d.status === 'ready' && !items.some(i => i.id === d.automationId));

  const itemCards = items.map(item => {
    const isReminder = item.trigger?.type === 'once';
    const matchingDraft = drafts.find(d => d.automationId === item.id && d.status === 'ready');
    const modelStr = modelLabel(models, item.model, item.effort);
    const metaLine = [
      item.whenLabel,
      item.action === 'remind' ? 'Notify in bell & chat' : modelStr,
      item.target ? `Updates diagrams/${item.target}` : (item.action === 'linear_update' ? 'Draft & notify' : ''),
    ].filter(Boolean).join(' · ');

    const control = isReminder
      ? `<span class="cmp-badge is-orange">Scheduled</span>`
      : `<label class="cmp-switch" aria-label="${esc(item.title)}"><input type="checkbox" role="switch" data-toggle-automation="${esc(item.id)}" ${item.enabled ? 'checked' : ''}></label>`;

    const draftBanner = matchingDraft
      ? `<div class="cmp-draft-banner">
          <span>Ready to review: ${esc(matchingDraft.title)}</span>
          <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="open-draft" data-draft-id="${esc(matchingDraft.id)}">
            ${matchingDraft.kind === 'linear_update' ? 'Review & Post to Linear' : 'Review & Export'}
          </button>
        </div>`
      : '';

    return `<article class="cmp-auto-card">
      <div class="cmp-auto-row">
        <div class="cmp-auto-copy">
          <div class="cmp-auto-title">${esc(item.title)}</div>
          <div class="cmp-auto-meta">${esc(metaLine)}</div>
        </div>
        <div class="cmp-auto-controls">
          <button type="button" class="cmp-btn cmp-btn-compact" data-action="run-automation" data-automation-id="${esc(item.id)}" title="Run now">${ICONS.play}<span>Run</span></button>
          <button type="button" class="cmp-icon-btn" data-action="delete-automation" data-automation-id="${esc(item.id)}" title="Delete automation" aria-label="Delete ${esc(item.title)}">${ICONS.trash}</button>
          ${control}
        </div>
      </div>
      ${draftBanner}
    </article>`;
  }).join('');

  const standaloneDraftCards = standaloneDrafts.map(d => `<div class="cmp-auto-card">
    <div class="cmp-draft-banner">
      <span>Ready to review: ${esc(d.title)}</span>
      <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="open-draft" data-draft-id="${esc(d.id)}">
        ${d.kind === 'linear_update' ? 'Review & Post to Linear' : 'Review & Export'}
      </button>
    </div>
  </div>`).join('');

  const presetRows = presets.map(p => `<div class="cmp-preset-row">
    <div class="cmp-preset-copy">
      <div class="cmp-preset-title">${esc(p.title)}</div>
      <div class="cmp-preset-desc">${esc(p.description)}</div>
    </div>
    <button type="button" class="cmp-btn cmp-btn-compact" data-action="enable-preset" data-preset-id="${esc(p.id)}">${ICONS.plus}<span>Enable</span></button>
  </div>`).join('');

  const modelOpts = models.map(m =>
    `<option value="${esc(m.id)}"${m.id === detail.automationModel ? ' selected' : ''}>${esc(m.label || m.id)}</option>`
  ).join('');

  const createForm = state.addingAutomation
    ? `<div class="cmp-card cmp-auto-form">
        <div class="cmp-card-head"><h3>New automation or reminder</h3></div>
        <div class="cmp-form-grid">
          <label>Title<input id="cmp-auto-title" type="text" placeholder="e.g. Weekly Linear summary"></label>
          <label>Trigger
            <orc-select id="cmp-auto-trigger" size="compact" aria-label="Trigger type">
              <option value="days" selected>Weekly (Mon 10:00)</option>
              <option value="once">One-off reminder (tomorrow 09:30)</option>
              <option value="run_merged">On merge to main</option>
              <option value="run_finished">When linked run finishes</option>
            </orc-select>
          </label>
          <label>Action
            <orc-select id="cmp-auto-action" size="compact" aria-label="Action type">
              <option value="linear_update" selected>Draft Linear update</option>
              <option value="remind">Send reminder</option>
              <option value="refresh_diagram">Refresh diagram</option>
              <option value="notion_doc">Draft Notion doc</option>
              <option value="log_decisions">Log scope decisions</option>
            </orc-select>
          </label>
          <label>Model
            <orc-select id="cmp-auto-model" size="compact" aria-label="Model">${modelOpts}</orc-select>
          </label>
        </div>
        <label class="cmp-form-block">Instruction / Reminder text<textarea id="cmp-auto-prompt" rows="2" placeholder="Describe what to check, draft, or remind you about…"></textarea></label>
        <div class="cmp-btn-row">
          <button type="button" class="cmp-btn cmp-btn-compact" data-action="cancel-automation">Cancel</button>
          <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="save-automation">Create automation</button>
        </div>
      </div>`
    : '';

  return `<div class="cmp-automations-wrap">
    <div class="cmp-section-head">
      <h2>Active Automations &amp; Reminders</h2>
      <button type="button" class="cmp-btn cmp-btn-compact" data-action="add-automation">${ICONS.plus}<span>New automation</span></button>
    </div>
    ${createForm}
    ${standaloneDraftCards}
    <div class="cmp-auto-list">
      ${itemCards || '<p class="cmp-muted">No active automations yet. Enable a preset below or schedule one in chat.</p>'}
    </div>
    ${presets.length ? `<div class="cmp-section-head cmp-section-spaced">
      <h2>Recommended Presets</h2>
    </div>
    <div class="cmp-preset-list">${presetRows}</div>` : ''}
  </div>`;
}

function renderRunsTab(detail, state) {
  const c = detail.campaign;
  const runs = detail.runs || [];
  const available = detail.availableRuns || [];
  const issues = c.linear?.issues || [];
  const repos = c.repos || [];

  const runRows = runs.map(r => {
    const badgeClass = r.bucket === 'merged' ? 'is-green' : r.bucket === 'ship' ? 'is-orange' : r.bucket === 'running' ? 'is-accent' : 'is-muted';
    return `<div class="cmp-run-row">
      <div class="cmp-run-main">
        <a class="cmp-run-title" href="#${encodeURIComponent(r.id)}">${esc(r.title || r.id)}</a>
        <div class="cmp-run-meta">
          <span><code>${esc(r.id)}</code></span>
          ${r.linearRef ? `<span class="cmp-chip">${esc(r.linearRef)}</span>` : ''}
          ${r.prUrl ? `<a class="cmp-link" href="${esc(r.prUrl)}" target="_blank" rel="noopener">PR</a>` : ''}
        </div>
      </div>
      <div class="cmp-run-right">
        <span class="cmp-badge ${badgeClass}">${esc(r.stateLabel)}</span>
        <button type="button" class="cmp-icon-btn" data-action="unlink-run" data-run-id="${esc(r.id)}" title="Unlink run">${ICONS.close}</button>
      </div>
    </div>`;
  }).join('');

  const repoOpts = repos.map(r =>
    `<option value="${esc(r)}"${r === state.memoryRepo ? ' selected' : ''}>${esc(c.repoLabels?.[r] || r)}</option>`
  ).join('');

  const newRunForm = state.launchingRun
    ? `<div class="cmp-card cmp-auto-form">
        <div class="cmp-card-head"><h3>New run</h3></div>
        <div class="cmp-form-grid">
          <label>Project
            <orc-select id="cmp-run-repo" size="compact" aria-label="Project to run in">${repoOpts || '<option value="" selected>No project yet</option>'}</orc-select>
          </label>
          <label>Mode
            <orc-select id="cmp-run-mode" size="compact" aria-label="Launch mode">
              <option value="orc-plan" selected>Plan (/orc:plan)</option>
              <option value="orc">Build (/orc:run)</option>
            </orc-select>
          </label>
        </div>
        <p class="pj-recall cmp-muted" role="status"></p>
        <label class="cmp-form-block">Prompt (automatically inherits context.md and decisions.md)<textarea id="cmp-run-prompt" rows="3" placeholder="What should this child run implement?">${esc(state.newRunPrompt || '')}</textarea></label>
        <div class="cmp-btn-row">
          <button type="button" class="cmp-btn cmp-btn-compact" data-action="cancel-new-run">Cancel</button>
          <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="launch-new-run" ${!repos.length ? 'disabled' : ''}>Start run</button>
        </div>
      </div>`
    : '';

  const linkPicker = available.length
    ? `<div class="cmp-link-existing">
        <orc-select id="cmp-link-run-select" size="compact" aria-label="Link existing run">
          <option value="" selected>Link an existing Orc run…</option>
          ${available.map(r => `<option value="${esc(r.id)}">${esc(r.title || r.id)} (${esc(r.stateLabel)})</option>`).join('')}
        </orc-select>
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="link-existing-run">Link</button>
      </div>`
    : '';

  const issueRows = issues.map(i => `<div class="cmp-issue-row">
    <span class="cmp-chip">${esc(i.identifier)}</span>
    <span class="cmp-issue-title">${esc(i.title)}</span>
    <span class="cmp-muted cmp-small">${esc(i.state || 'Open')}${i.assignee ? ` · ${esc(i.assignee)}` : ''}</span>
    <button type="button" class="cmp-btn cmp-btn-compact" data-action="start-issue-run" data-issue-key="${esc(i.identifier)}" data-issue-title="${esc(i.title)}">Start run</button>
  </div>`).join('');

  return `<div class="cmp-runs-wrap">
    <div class="cmp-section-head">
      <h2>Linked runs</h2>
      <div class="cmp-btn-row">
        ${linkPicker}
        <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="open-new-run">${ICONS.plus}<span>New run</span></button>
      </div>
    </div>
    ${Object.keys(detail.projects || {}).some(path => !repos.includes(path)) ? `<div class="cmp-link-existing">
      <orc-select id="pj-link-repo" size="compact" aria-label="Repository to link">
        ${repoOptions(Object.keys(detail.projects).filter(path => !repos.includes(path)), '', path => detail.projects[path] || path.split('/').pop())}
      </orc-select><button class="cmp-btn" data-action="link-repository">${repos.length ? 'Show under this project too' : 'Put under this project'}</button></div>` :
      !repos.length ? '<a href="#settings/projects">Add a project in Settings</a>' : ''}
    ${newRunForm}
    <div class="cmp-runs-list">
      ${runRows || '<p class="cmp-muted">No runs yet. Start a run above and it will inherit this feature’s context.md and decisions.md.</p>'}
    </div>
    ${c.linearProjects?.length ? `<div class="cmp-btn-row"><button class="cmp-btn" data-action="sync-linear">Sync Linear</button>
      <button class="cmp-btn" data-action="draft-linear">Draft Linear update</button></div>` : ''}
    ${issues.length ? `<div class="cmp-section-head cmp-section-spaced"><h2>Linear issues</h2></div>
    <div class="cmp-issues-list">${issueRows}</div>` : ''}
  </div>`;
}

// The drawer that makes a feature: blank, or from one or more Linear projects.
// In `link` mode it adds Linear projects to the feature that is open.
function renderImportDrawer(state, listData, detail) {
  if (!state.importOpen) return '';
  const mode = state.importMode || 'blank';
  const linking = mode === 'link';
  const taken = new Set(linking ? (detail?.campaign.linearProjects || []).map(p => p.projectId) : []);
  const linearProjects = (state.linearProjects || []).filter(p => !taken.has(p.projectId));
  const query = (state.importSearch || '').trim().toLowerCase();
  const filtered = query
    ? linearProjects.filter(p => `${p.projectName} ${p.teamName} ${p.key}`.toLowerCase().includes(query))
    : linearProjects;
  const picked = state.selectedLinearIds;
  const repos = Object.entries(listData?.projects || {});
  const selectedRepo = state.importRepo ?? (repos[0]?.[0] || '');

  const projectCards = filtered.map(p => {
    const selected = picked.has(p.projectId);
    const pct = p.issuesTotal ? Math.round((p.issuesDone / p.issuesTotal) * 100) : 0;
    return `<button type="button" class="cmp-import-proj${selected ? ' is-selected' : ''}" aria-pressed="${selected}" data-select-linear="${esc(p.projectId)}">
      <div class="cmp-import-proj-head">
        <span class="cmp-import-check">${selected ? ICONS.check : ''}</span>
        <span class="cmp-import-proj-name">${esc(p.projectName)}</span>
      </div>
      <div class="cmp-import-proj-meta">${plural(p.issuesTotal || 0, 'issue')} · ${esc(p.teamName || 'Linear')}${p.targetDate ? ` · Target ${esc(dayLabel(p.targetDate))}` : ''}</div>
      ${renderProgressBar(pct, p.projectName)}
    </button>`;
  }).join('');

  const repoOpts = [
    `<option value=""${!selectedRepo ? ' selected' : ''}>Choose project…</option>`,
    ...repos.map(([path, slug]) =>
      `<option value="${esc(path)}"${path === selectedRepo ? ' selected' : ''}>${esc(slug || path.split('/').pop())}</option>`
    ),
  ].join('');

  const linearBody = state.linearError
    ? `<div class="cmp-notice-inline">
        <p>${esc(state.linearError)}</p>
        <p class="cmp-muted cmp-small">Save <code>LINEAR_API_KEY</code> in <a class="cmp-link" href="#settings/secrets">Settings → Secrets</a>${linking ? '' : ', or switch to New'}.</p>
      </div>`
    : state.linearLoading
      ? '<div class="pending-status">Loading Linear projects…</div>'
      : `<div class="cmp-import-list">${projectCards || '<p class="cmp-muted cmp-small">No matching Linear projects found.</p>'}</div>`;
  const search = `<label class="cmp-search-box">${ICONS.search}<input id="cmp-import-search" type="search" value="${esc(state.importSearch || '')}" placeholder="Search Linear projects…" aria-label="Search Linear projects"></label>
    <p class="cmp-muted cmp-small">${linking ? 'Pick the Linear projects to add to this feature.' : 'Pick one or more. Together they make one feature, named after the first.'}</p>${linearBody}`;
  const heading = linking ? 'Link Linear projects' : mode === 'linear' ? 'Import from Linear' : 'New feature';
  const count = filtered.filter(p => picked.has(p.projectId)).length;

  return `<div class="cmp-drawer" role="dialog" aria-label="${heading}">
    <div class="cmp-drawer-head">
      <h2>${heading}</h2>
      <button type="button" class="cmp-icon-btn" data-action="close-import" aria-label="Close drawer">${ICONS.close}</button>
    </div>
    ${linking ? '' : `<div class="cmp-drawer-mode">
      <button type="button" class="cmp-seg-btn${mode === 'blank' ? ' is-active' : ''}" data-import-mode="blank">New</button>
      <button type="button" class="cmp-seg-btn${mode === 'linear' ? ' is-active' : ''}" data-import-mode="linear">From Linear</button>
    </div>`}
    <div class="cmp-drawer-body">
      ${mode !== 'blank' ? search
        : `<label class="cmp-field-label">Feature name<input id="cmp-blank-name" type="text" value="${esc(state.blankName || '')}" placeholder="e.g. Anonymous access"></label>
           <label class="cmp-field-label">Brief / goal<textarea id="cmp-blank-brief" rows="3" placeholder="What is this feature trying to ship? (optional — seeds context.md)">${esc(state.blankBrief || '')}</textarea></label>
           <label class="cmp-field-label">Deadline (optional)<input id="cmp-blank-due" type="date" value="${esc(state.blankDue || '')}"></label>`}
      ${linking ? '' : `<label class="cmp-field-label">Project
        <orc-select id="cmp-import-repo" aria-label="Project this feature belongs to">${repoOpts}</orc-select>
      </label>
      <p class="pj-recall cmp-muted" role="status"></p>
      ${mode === 'linear' ? `<label class="cmp-check-row"><input id="cmp-seed-context" type="checkbox" ${state.seedContext !== false ? 'checked' : ''}><span>Seed <code>context.md</code> from brief</span></label>` : ''}
      <label class="cmp-check-row"><input id="cmp-enable-presets" type="checkbox" ${state.enablePresets !== false ? 'checked' : ''}><span>Enable recommended automations</span></label>`}
    </div>
    <div class="cmp-drawer-foot">
      <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-full" data-action="${linking ? 'link-linear' : 'create-campaign'}" ${mode !== 'blank' && !count ? 'disabled' : ''}>${linking ? `Link ${count ? plural(count, 'project') : 'projects'}` : 'Create feature'}</button>
    </div>
  </div>`;
}

function renderDraftDrawer(detail, state) {
  if (!state.openDraftId) return '';
  const draft = (detail?.drafts || []).find(d => d.id === state.openDraftId);
  if (!draft) return '';
  const isLinear = draft.kind === 'linear_update';
  return `<div class="cmp-drawer cmp-drawer-wide" role="dialog" aria-label="${esc(draft.title)}">
    <div class="cmp-drawer-head">
      <h2>${esc(draft.title)}</h2>
      <button type="button" class="cmp-icon-btn" data-action="close-draft" aria-label="Close draft">${ICONS.close}</button>
    </div>
    <div class="cmp-drawer-body">
      <textarea id="cmp-draft-body" class="cmp-code-editor" rows="16" aria-label="Draft content">${esc(state.draftBody ?? draft.body)}</textarea>
      ${!isLinear ? `<label class="cmp-field-label">Optional Notion Parent Page ID (or copy Markdown below)<input id="cmp-notion-parent" type="text" placeholder="32-char Notion page ID (optional)"></label>` : ''}
      ${state.draftFeedback ? `<p class="cmp-status-msg">${esc(state.draftFeedback)}</p>` : ''}
    </div>
    <div class="cmp-drawer-foot cmp-drawer-foot-row">
      <button type="button" class="cmp-btn" data-action="copy-draft">${ICONS.copy}<span>Copy Markdown</span></button>
      <button type="button" class="cmp-btn" data-action="save-draft" data-draft-id="${esc(draft.id)}">Save draft</button>
      ${isLinear
        ? `<button type="button" class="cmp-btn cmp-btn-primary" data-action="post-linear" data-draft-id="${esc(draft.id)}">Post to Linear</button>`
        : `<button type="button" class="cmp-btn cmp-btn-primary" data-action="export-notion" data-draft-id="${esc(draft.id)}">Export Notion</button>`}
    </div>
  </div>`;
}

export function renderCampaignsScreen(listData, detail, state) {
  let body;
  if (state.error) {
    body = `<p class="pj-empty" role="alert">${esc(state.error)} <a href="#campaigns">Projects</a>
      <button data-action="retry">Retry</button></p>`;
  } else if (!state.selectedSlug && listData) {
    body = library(listData, state);
  } else if (!detail) {
    body = '<p class="pj-empty" role="status">Loading…</p>';
  } else if (state.tab === 'overview') {
    body = workspace(detail, state);
  } else {
    const pages = { context: renderContextTab, diagram: renderDiagramTab, automations: renderAutomationsTab, runs: renderRunsTab };
    body = `<div class="pj-page"><a class="pj-link" href="#campaigns/${encodeURIComponent(state.selectedSlug)}">
      ${icon('back')} ${esc(detail.campaign.name)}</a>${pages[state.tab](detail, state)}</div>`;
  }
  const drawer = renderImportDrawer(state, listData, detail) || renderDraftDrawer(detail, state);
  return `<div class="cmp-shell"><div class="pj-scroll" ${drawer ? 'inert' : ''}>${body}</div>${drawer}</div>`;
}
