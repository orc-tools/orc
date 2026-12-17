import { esc, relativeStamp } from '/js/core.js';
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
  return relativeStamp(dt).replace(/^./, c => c.toLowerCase());
}

export function renderMd(text) {
  const html = outsideMarkdownHtml(text || '', { newTab: true });
  if (html !== null) return html;
  return `<pre class="cmp-pre-plain">${esc(text || '')}</pre>`;
}

function modelLabel(models, modelId, effort) {
  const found = (models || []).find(m => m.id === modelId);
  const base = found ? found.label : (modelId || 'Sonnet 5.5');
  return effort ? `${base} ${effort.charAt(0).toUpperCase() + effort.slice(1)}` : base;
}

function renderProgressBar(pct, label) {
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  return `<div class="cmp-progress-track" role="progressbar" aria-label="${esc(label)}" aria-valuenow="${clamped}" aria-valuemin="0" aria-valuemax="100"><div class="cmp-progress-fill" style="width:${clamped}%"></div></div>`;
}

function renderRail(campaigns, activeSlug) {
  const rows = campaigns.map(c => {
    const counts = c.runCounts || {};
    const linearKey = c.linear?.key || (c.linear?.projectName ? 'Linear' : '');
    const repoLabel = (c.repos || []).map(r => c.repoLabels?.[r] || r.split('/').pop()).slice(0, 1).join('');
    const subParts = [repoLabel, linearKey ? `Linear ${linearKey}` : ''].filter(Boolean);
    const active = c.slug === activeSlug;
    return `<button type="button" class="cmp-rail-item${active ? ' is-active' : ''}" data-select-campaign="${esc(c.slug)}" aria-current="${active ? 'page' : 'false'}">
      <div class="cmp-rail-row">
        <span class="cmp-rail-name">${esc(c.name)}</span>
        ${c.readyDrafts > 0 ? '<span class="cmp-dot cmp-dot-accent" title="Draft ready for review"></span>' : ''}
      </div>
      ${subParts.length ? `<div class="cmp-rail-sub">${esc(subParts.join(' · '))}</div>` : ''}
      <div class="cmp-rail-stats">
        <span><i class="cmp-dot cmp-dot-green"></i>${counts.merged || 0}/${counts.total || 0} merged</span>
        ${counts.running > 0 ? `<span><i class="cmp-dot cmp-dot-accent"></i>${counts.running} working</span>` : ''}
        ${counts.ship > 0 ? `<span><i class="cmp-dot cmp-dot-orange"></i>${counts.ship} at Ship</span>` : ''}
      </div>
    </button>`;
  }).join('');

  return `<aside class="cmp-rail" aria-label="Campaigns list">
    <div class="cmp-rail-head">
      <h2>Campaigns</h2>
      <orc-split-button class="cmp-new-split" variant="ghost" size="compact" label="New campaign" menu-label="More ways to create a campaign">
        <button type="button" class="cmp-btn cmp-btn-compact cmp-new-split-main" data-action="open-blank">New</button>
        <button type="button" slot="menu" role="menuitem" class="cmp-split-item" data-action="open-import">New from Linear</button>
      </orc-split-button>
    </div>
    <div class="cmp-rail-list">
      ${rows || `<div class="cmp-rail-empty">
        <p>No campaigns yet.</p>
        <p class="cmp-muted">Create a new campaign or import one from Linear to share living context across Orc runs.</p>
      </div>`}
    </div>
  </aside>`;
}

function renderHeader(detail, activeTab) {
  const c = detail.campaign;
  const linear = c.linear || {};
  const counts = c.runCounts || {};
  const repoChips = (c.repos || []).map(r => `<span class="cmp-chip">${esc(c.repoLabels?.[r] || r.split('/').pop())}</span>`).join('');
  const linearChip = linear.projectName
    ? `<span class="cmp-chip">${esc(`Linear · ${linear.teamName || linear.projectName}`)}</span>`
    : '';
  const pctChip = `<span class="cmp-chip">${c.progressPercent || 0}% complete</span>`;
  const autoCount = (detail.automations || []).filter(a => a.enabled).length;
  const runCount = counts.total || 0;
  const readyDrafts = (detail.drafts || []).filter(d => d.status === 'ready').length;

  const tabs = [
    ['overview', 'Overview & Chat'],
    ['context', 'Context & Decisions'],
    ['diagram', 'Diagram'],
    ['automations', `Automations (${autoCount})`],
    ['runs', `Runs (${runCount})`],
  ];

  return `<header class="cmp-head">
    <div class="cmp-head-top">
      <div class="cmp-head-title-wrap">
        <h1 id="campaigns-title">${esc(c.name)}</h1>
        <div class="cmp-head-chips">${linearChip}${repoChips}${pctChip}</div>
      </div>
      <div class="cmp-head-actions">
        ${readyDrafts > 0 ? `<button type="button" class="cmp-btn cmp-btn-compact cmp-btn-notice" data-tab="automations">${ICONS.bell}<span>${readyDrafts} draft ready</span></button>` : ''}
        ${linear.projectId ? `<button type="button" class="cmp-btn cmp-btn-compact" data-action="sync-linear" title="Sync Linear project issues">${ICONS.refresh}<span>Sync Linear</span></button>` : ''}
      </div>
    </div>
    <nav class="cmp-tabs" role="tablist" aria-label="Campaign sections">
      ${tabs.map(([id, label]) => `<button type="button" role="tab" class="cmp-tab${activeTab === id ? ' is-active' : ''}" data-tab="${id}" aria-selected="${activeTab === id ? 'true' : 'false'}">${esc(label)}</button>`).join('')}
    </nav>
  </header>`;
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

function renderOverviewTab(detail, state) {
  const c = detail.campaign;
  const counts = c.runCounts || {};
  const linear = c.linear || {};
  const dc = detail.decisionCounts || {};
  const turns = detail.chat || [];
  const chatRunning = detail.chatState?.running;
  const models = detail.models || [];
  const selectedModel = state.chatModel || c.defaultModel || 'claude-opus-5-5';
  const selectedEffort = state.chatEffort || c.defaultEffort || 'high';

  const summaryStrip = `<div class="cmp-summary-strip">
    <div class="cmp-summary-runs">
      <div class="cmp-summary-heading">${counts.total || 0} Linked Runs</div>
      <div class="cmp-summary-dots">
        <span><i class="cmp-dot cmp-dot-green"></i>${counts.merged || 0} merged</span>
        <span><i class="cmp-dot cmp-dot-accent"></i>${counts.running || 0} running</span>
        <span><i class="cmp-dot cmp-dot-orange"></i>${counts.ship || 0} at Ship</span>
      </div>
    </div>
    <div class="cmp-summary-linear">
      <div class="cmp-summary-linear-row">
        <span>${linear.issuesTotal ? `Linear Progress: ${linear.issuesDone}/${linear.issuesTotal} issues done` : `Campaign Progress: ${c.progressPercent || 0}%`}</span>
      </div>
      ${renderProgressBar(c.progressPercent || 0, 'Campaign progress')}
    </div>
  </div>`;

  const chatMessages = turns.length
    ? turns.map(t => {
      if (t.role === 'user') {
        return `<div class="cmp-msg cmp-msg-user"><div class="cmp-msg-bubble">${esc(t.text)}</div></div>`;
      }
      const cardsHtml = (t.cards || []).length
        ? `<div class="cmp-msg-cards">${t.cards.map(renderCardPill).join('')}</div>`
        : '';
      const bodyHtml = t.pending
        ? `<div class="pending-status">Reading campaign context…</div>`
        : t.error
          ? `<p class="cmp-error-text">${esc(t.error)}</p>`
          : `<div class="cmp-md">${renderMd(t.text)}</div>`;
      return `<div class="cmp-msg cmp-msg-assistant"><div class="cmp-msg-bubble">${bodyHtml}${cardsHtml}</div></div>`;
    }).join('')
    : `<div class="cmp-chat-empty">
      <p class="cmp-chat-empty-title">Grounded Campaign Chat</p>
      <p class="cmp-muted">Ask questions grounded in <code>context.md</code>, <code>decisions.md</code>, Linear issues, and linked runs — or schedule reminders and automations naturally (for example: <em>"Every Monday at 10am draft me a Linear update in Sonnet 5.5 medium, and remind me to check in next Wednesday"</em>).</p>
    </div>`;

  const modelOptions = models.map(m =>
    `<option value="${esc(m.id)}"${m.id === selectedModel ? ' selected' : ''}>${esc(m.label || m.id)}</option>`
  ).join('');
  const effortOptions = ['low', 'medium', 'high', 'xhigh', 'max'].map(eff =>
    `<option value="${eff}"${eff === selectedEffort ? ' selected' : ''}>${eff.charAt(0).toUpperCase() + eff.slice(1)}</option>`
  ).join('');

  const composer = `<div class="cmp-composer">
    <textarea id="cmp-chat-input" rows="2" placeholder="Ask with full campaign context, update context.md, or spin up a run…" aria-label="Campaign chat prompt">${esc(state.chatDraft || '')}</textarea>
    <div class="cmp-composer-foot">
      <div class="cmp-composer-pickers">
        <orc-select id="cmp-chat-model" size="compact" aria-label="Chat model">${modelOptions}</orc-select>
        <orc-select id="cmp-chat-effort" size="compact" aria-label="Chat effort">${effortOptions}</orc-select>
      </div>
      <div class="cmp-composer-btns">
        ${chatRunning ? `<button type="button" class="cmp-btn cmp-btn-compact" data-action="stop-chat">Stop</button>` : ''}
        <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="send-chat" ${chatRunning ? 'disabled' : ''}>Send</button>
      </div>
    </div>
  </div>`;

  const upcomingRows = (detail.upcoming || []).slice(0, 4).map(u =>
    `<div class="cmp-upcoming-row"><span class="cmp-upcoming-when">${esc(u.whenLabel)}</span><span class="cmp-upcoming-title">${esc(u.title)}</span></div>`
  ).join('');

  const rightRail = `<aside class="cmp-right-rail" aria-label="Campaign quick overview">
    <button type="button" class="cmp-card cmp-card-link" data-tab="context">
      <div class="cmp-card-title">Cached Context</div>
      <div class="cmp-card-meta"><code>context.md</code> · Updated ${esc(relTime(c.contextUpdatedAt) || 'just now')}</div>
      <div class="cmp-card-sub">Inherited by ${counts.total || 0} run${counts.total === 1 ? '' : 's'}</div>
    </button>
    <button type="button" class="cmp-card cmp-card-link" data-tab="context">
      <div class="cmp-card-title">Decisions</div>
      <div class="cmp-card-meta">${dc.included || 0} included · ${dc.excluded || 0} excluded${dc.decided ? ` · ${dc.decided} decided` : ''}</div>
    </button>
    <div class="cmp-card">
      <div class="cmp-card-title">Upcoming</div>
      ${upcomingRows || '<p class="cmp-muted cmp-small">No scheduled reminders or runs yet.</p>'}
    </div>
    <div class="cmp-card cmp-quick-actions">
      ${linear.projectId ? `<button type="button" class="cmp-btn" data-action="draft-linear">Draft Linear update</button>` : ''}
      <button type="button" class="cmp-btn" data-action="draft-notion">Export Notion doc</button>
      <button type="button" class="cmp-btn" data-action="open-new-run">New run</button>
    </div>
  </aside>`;

  return `<div class="cmp-overview-grid">
    <div class="cmp-overview-main">
      ${summaryStrip}
      <div class="cmp-chat-stream" id="cmp-chat-stream">${chatMessages}</div>
      ${composer}
    </div>
    ${rightRail}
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
    `<option value="${esc(m.id)}"${m.id === 'claude-sonnet-5-5' ? ' selected' : ''}>${esc(m.label || m.id)}</option>`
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

  const repoOpts = repos.map((r, idx) =>
    `<option value="${esc(r)}"${idx === 0 ? ' selected' : ''}>${esc(c.repoLabels?.[r] || r)}</option>`
  ).join('');

  const newRunForm = state.launchingRun
    ? `<div class="cmp-card cmp-auto-form">
        <div class="cmp-card-head"><h3>New Campaign Run</h3></div>
        <div class="cmp-form-grid">
          <label>Repository
            <orc-select id="cmp-run-repo" size="compact" aria-label="Target repository">${repoOpts || '<option value="" selected>No repo linked</option>'}</orc-select>
          </label>
          <label>Mode
            <orc-select id="cmp-run-mode" size="compact" aria-label="Launch mode">
              <option value="orc-plan" selected>Plan (/orc:plan)</option>
              <option value="orc">Build (/orc:run)</option>
            </orc-select>
          </label>
        </div>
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
      <h2>Linked Orc Runs</h2>
      <div class="cmp-btn-row">
        ${linkPicker}
        <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="open-new-run">${ICONS.plus}<span>New run</span></button>
      </div>
    </div>
    ${newRunForm}
    <div class="cmp-runs-list">
      ${runRows || '<p class="cmp-muted">No linked runs yet. Start a run above and it will inherit this campaign’s context.md and decisions.md.</p>'}
    </div>
    ${issues.length ? `<div class="cmp-section-head cmp-section-spaced"><h2>Linear Project Issues</h2></div>
    <div class="cmp-issues-list">${issueRows}</div>` : ''}
  </div>`;
}

function renderImportDrawer(state, listData) {
  if (!state.importOpen) return '';
  const mode = state.importMode || 'blank';
  const linearProjects = state.linearProjects || [];
  const query = (state.importSearch || '').trim().toLowerCase();
  const filtered = query
    ? linearProjects.filter(p => `${p.projectName} ${p.teamName} ${p.key}`.toLowerCase().includes(query))
    : linearProjects;
  const selectedId = state.selectedLinearId || filtered[0]?.projectId || '';
  const repos = Object.entries(listData?.projects || {});
  const selectedRepo = state.importRepo ?? (repos[0]?.[0] || '');

  const projectCards = filtered.map(p => {
    const selected = p.projectId === selectedId;
    const pct = p.issuesTotal ? Math.round((p.issuesDone / p.issuesTotal) * 100) : 0;
    return `<button type="button" class="cmp-import-proj${selected ? ' is-selected' : ''}" data-select-linear="${esc(p.projectId)}">
      <div class="cmp-import-proj-head">
        <span class="cmp-import-check">${selected ? ICONS.check : ''}</span>
        <span class="cmp-import-proj-name">${esc(p.projectName)}</span>
      </div>
      <div class="cmp-import-proj-meta">${p.issuesTotal || 0} issues · ${esc(p.teamName || 'Linear')}</div>
      ${renderProgressBar(pct, p.projectName)}
    </button>`;
  }).join('');

  const repoOpts = [
    `<option value=""${!selectedRepo ? ' selected' : ''}>Choose repository…</option>`,
    ...repos.map(([path, slug]) =>
      `<option value="${esc(path)}"${path === selectedRepo ? ' selected' : ''}>${esc(slug || path.split('/').pop())}</option>`
    ),
  ].join('');

  const linearBody = state.linearError
    ? `<div class="cmp-notice-inline">
        <p>${esc(state.linearError)}</p>
        <p class="cmp-muted cmp-small">Save <code>LINEAR_API_KEY</code> in <a class="cmp-link" href="#settings/secrets">Settings → Secrets</a>, or switch to New.</p>
      </div>`
    : state.linearLoading
      ? '<div class="pending-status">Loading Linear projects…</div>'
      : `<div class="cmp-import-list">${projectCards || '<p class="cmp-muted cmp-small">No matching Linear projects found.</p>'}</div>`;

  const heading = mode === 'linear' ? 'New Campaign from Linear' : 'New Campaign';

  return `<aside class="cmp-drawer" role="dialog" aria-label="${heading}">
    <div class="cmp-drawer-head">
      <h2>${heading}</h2>
      <button type="button" class="cmp-icon-btn" data-action="close-import" aria-label="Close drawer">${ICONS.close}</button>
    </div>
    <div class="cmp-drawer-mode">
      <button type="button" class="cmp-seg-btn${mode === 'blank' ? ' is-active' : ''}" data-import-mode="blank">New</button>
      <button type="button" class="cmp-seg-btn${mode === 'linear' ? ' is-active' : ''}" data-import-mode="linear">From Linear</button>
    </div>
    <div class="cmp-drawer-body">
      ${mode === 'linear'
        ? `<label class="cmp-search-box">${ICONS.search}<input id="cmp-import-search" type="search" value="${esc(state.importSearch || '')}" placeholder="Search Linear projects…" aria-label="Search Linear projects"></label>${linearBody}`
        : `<label class="cmp-field-label">Campaign name<input id="cmp-blank-name" type="text" value="${esc(state.blankName || '')}" placeholder="e.g. Anonymous Subdomains"></label>
           <label class="cmp-field-label">Brief / goal<textarea id="cmp-blank-brief" rows="3" placeholder="What is this campaign trying to ship? (optional — seeds context.md)">${esc(state.blankBrief || '')}</textarea></label>`}
      <label class="cmp-field-label">Repository
        <orc-select id="cmp-import-repo" aria-label="Target repository">${repoOpts}</orc-select>
      </label>
      ${mode === 'linear' ? `<label class="cmp-check-row"><input id="cmp-seed-context" type="checkbox" ${state.seedContext !== false ? 'checked' : ''}><span>Seed <code>context.md</code> from brief</span></label>` : ''}
      <label class="cmp-check-row"><input id="cmp-enable-presets" type="checkbox" ${state.enablePresets !== false ? 'checked' : ''}><span>Enable recommended automations</span></label>
    </div>
    <div class="cmp-drawer-foot">
      <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-full" data-action="create-campaign">Create Campaign</button>
    </div>
  </aside>`;
}

function renderDraftDrawer(detail, state) {
  if (!state.openDraftId) return '';
  const draft = (detail?.drafts || []).find(d => d.id === state.openDraftId);
  if (!draft) return '';
  const isLinear = draft.kind === 'linear_update';
  return `<aside class="cmp-drawer cmp-drawer-wide" role="dialog" aria-label="${esc(draft.title)}">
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
  </aside>`;
}

export function renderCampaignsScreen(listData, detail, state) {
  const campaigns = listData?.campaigns || [];
  const activeSlug = detail?.campaign?.slug || state.selectedSlug || '';
  const tab = state.tab || 'overview';
  const rail = renderRail(campaigns, activeSlug);

  let mainHtml = '';
  if (state.error) {
    mainHtml = `<div class="cmp-empty-stage"><p class="cmp-error-text">${esc(state.error)}</p></div>`;
  } else if (!detail) {
    mainHtml = `<div class="cmp-empty-stage">
      <div class="cmp-empty-card">
        <div class="cmp-empty-icon">${ICONS.flag}</div>
        <h1>Coordinate multi-run features in Campaigns</h1>
        <p class="cmp-muted">Create a campaign or import a Linear project. Campaigns keep cached living context (<code>context.md</code>), explicit <code>INCLUDED</code>/<code>EXCLUDED</code> decisions, living Mermaid diagrams, linked Orc runs, and scheduled drafts in one place.</p>
        <div class="cmp-btn-row">
          <orc-split-button class="cmp-new-split cmp-new-split-primary" size="compact" label="New campaign" menu-label="More ways to create a campaign">
            <button type="button" class="cmp-btn cmp-btn-primary cmp-new-split-main" data-action="open-blank">New</button>
            <button type="button" slot="menu" role="menuitem" class="cmp-split-item" data-action="open-import">New from Linear</button>
          </orc-split-button>
        </div>
      </div>
    </div>`;
  } else {
    let tabBody = '';
    if (tab === 'overview') tabBody = renderOverviewTab(detail, state);
    else if (tab === 'context') tabBody = renderContextTab(detail, state);
    else if (tab === 'diagram') tabBody = renderDiagramTab(detail, state);
    else if (tab === 'automations') tabBody = renderAutomationsTab(detail, state);
    else if (tab === 'runs') tabBody = renderRunsTab(detail, state);
    mainHtml = `${renderHeader(detail, tab)}<div class="cmp-stage-body">${tabBody}</div>`;
  }

  return `<div class="cmp-shell">
    ${rail}
    <div class="cmp-workspace">${mainHtml}</div>
    ${renderImportDrawer(state, listData)}
    ${renderDraftDrawer(detail, state)}
  </div>`;
}
