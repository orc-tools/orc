// What a vault's Runs, Notes and Automations say of its repos, runs, decisions
// and Linear projects, and the drawers over them.
import { projectIconHtml } from '/js/filters.js';
import { dayLabel, dueHtml, plural, sameFolder, vaultHref } from './features.js';
import { icon, repoOptions, searchBox } from './parts.js';
import { esc } from '/js/core.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';

const ICONS_SHOWN = 3;
const ICON_ATTRS = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';

export const ICONS = {
  plus: `<svg ${ICON_ATTRS}><path d="M12 5v14M5 12h14"/></svg>`,
  close: `<svg ${ICON_ATTRS}><path d="M6 6l12 12M18 6 6 18"/></svg>`,
  copy: `<svg ${ICON_ATTRS}><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>`,
  check: `<svg ${ICON_ATTRS}><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`,
  refresh: `<svg ${ICON_ATTRS}><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4.5V11h-6.5"/></svg>`,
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
    : '<p class="pj-fine">Link one to follow its issues and take its target date as the deadline.</p>'}
    <div class="pj-linear-acts"><button class="pj-link" data-action="open-link-linear">${rows ? 'Link another Linear project' : 'Link a Linear project'}</button>
    ${rows ? '<button class="pj-link" data-action="sync-linear">Sync now</button><button class="pj-link" data-action="draft-linear">Draft an update</button>' : ''}</div>
  </section>`;
}

// Linear owns the deadline of a project it is linked to; any other keeps its own.
function facts(p) {
  const deadline = p.done ? '<span class="pf-tag pf-ok">Done</span>'
    : p.linearProjects?.length ? dueHtml(p.deadline)
      : `${p.deadline ? dueHtml(p.deadline) : ''}<label>Deadline <input type="date" id="pf-due" value="${esc(p.deadline?.date || '')}"></label>`;
  return `<div class="pj-facts">${deadline}
    ${p.linear ? `<span class="pf-num">${p.linear.issuesDone || 0} of ${plural(p.linear.issuesTotal || 0, 'issue')} done</span>` : ''}
    ${p.runCounts?.total ? `<span class="pf-num">${p.runCounts.merged || 0} of ${plural(p.runCounts.total, 'run')} merged</span>` : ''}</div>`;
}

function renderContextTab(detail, state) {
  const c = detail.campaign;
  const decisions = detail.decisions || [];
  const diagrams = detail.diagrams || [];
  // A vault with no repos and no runs has nobody to read any of this.
  if (!c.repos?.length && !detail.runs?.length && !decisions.length && !(detail.context || '').trim()) return '';
  const primaryDiag = diagrams[0] || { name: 'flow.mmd', kind: 'mermaid', content: '' };

  const contextCard = state.editingContext
    ? `<div class="cmp-card">
        <div class="cmp-card-head">
          <div>
            <h2>Context</h2>
            <span class="cmp-pill cmp-pill-muted">Every run of this vault reads it</span>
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
            <h2>Context</h2>
            <span class="cmp-pill cmp-pill-muted">Every run of this vault reads it</span>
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
      <h2>Decisions</h2>
      <button type="button" class="cmp-btn cmp-btn-compact" data-action="add-decision">${ICONS.plus}<span>Add</span></button>
    </div>
    ${addDecisionForm}
    ${decisions.length
      ? `<ul class="cmp-decision-list">${decisionRows}</ul>`
      : '<p class="cmp-muted cmp-small">No decisions noted yet.</p>'}
  </div>`;

  const diagramCard = `<div class="cmp-card cmp-diagram-card">
    <div class="cmp-card-head">
      <div>
        <h2>Diagram</h2>
        <span class="cmp-pill is-green">Synced with main · ${esc(relTime(c.diagramSyncedAt) || 'just now')}</span>
      </div>
      <div class="cmp-btn-row">
        <button type="button" class="cmp-btn cmp-btn-compact" data-action="copy-mermaid" data-diagram-name="${esc(primaryDiag.name)}">${state.copiedDiagram ? ICONS.check : ICONS.copy}<span>${state.copiedDiagram ? 'Copied' : 'Copy Mermaid'}</span></button>
        <a class="cmp-btn cmp-btn-compact" href="${vaultHref(state.vault, 'diagram')}">Open</a>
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

  return `<div class="cmp-diagram-full"><a class="pj-link" href="${vaultHref(state.vault, 'notes')}">${icon('back')} Notes</a>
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
    <button type="button" class="cmp-btn cmp-btn-compact" data-action="enable-preset" data-preset-id="${esc(p.id)}">${ICONS.plus}<span>Turn on</span></button>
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
      <h2>Reminders and updates</h2>
      <button type="button" class="cmp-btn cmp-btn-compact" data-action="add-automation">${ICONS.plus}<span>New automation</span></button>
    </div>
    ${createForm}
    ${standaloneDraftCards}
    <div class="cmp-auto-list">
      ${itemCards || '<p class="cmp-muted">Nothing scheduled yet. Ask the chat for one, or turn on one below.</p>'}
    </div>
    ${presets.length ? `<div class="cmp-section-head cmp-section-spaced">
      <h2>Ready to turn on</h2>
    </div>
    <div class="cmp-preset-list">${presetRows}</div>` : ''}
  </div>`;
}

// The repos the vault works in, ticked, then every other one in Orc.
function reposMenu(c, known) {
  const linked = (c.repos || []).map(path => ({ path, name: c.repoLabels?.[path] || path.split('/').pop() }));
  const rows = [...linked, ...known.filter(repo => !linked.some(each => sameFolder(each.path, repo.path) || sameFolder(each.path, repo.real)))];
  const label = linked.length ? plural(linked.length, 'repo') : 'Link a repo';
  return `<orc-menu class="pp-repos" size="compact" label="Repos linked to this vault" trigger-label="${label}"><span slot="trigger">${
    linked.slice(0, ICONS_SHOWN).map(repo => projectIconHtml(repo.path, repo.name)).join('')}<span>${label}</span></span>
    ${rows.map((repo, at) => `<button type="button" role="menuitemcheckbox" aria-checked="${at < linked.length}" data-link-repo="${esc(repo.path)}">${projectIconHtml(repo.path, repo.name)}<span>${esc(repo.name)}</span></button>`).join('')}
    <button type="button" role="menuitem" data-action="add-repo">${icon('plus')}Add a repo to Orc</button></orc-menu>`;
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

  // The linked repos come first, then every other one Orc works in.
  const others = Object.keys(detail.projects || {}).filter(path => !repos.some(repo => sameFolder(repo, path)));
  const known = [...repos, ...others];
  const repoOpts = repoOptions(known, known.includes(state.runRepo) ? state.runRepo : known[0],
    path => c.repoLabels?.[path] || detail.projects[path] || path.split('/').pop());

  const newRunForm = state.launchingRun
    ? `<div class="cmp-card cmp-auto-form">
        <div class="cmp-card-head"><h3>New run</h3></div>
        <div class="cmp-form-grid">
          <label>Repo
            <orc-select id="cmp-run-repo" size="compact" aria-label="Repo to run in">${repoOpts || '<option value="" selected>No repo in Orc yet</option>'}</orc-select>
          </label>
          <label>Mode
            <orc-select id="cmp-run-mode" size="compact" aria-label="Launch mode">
              <option value="orc-plan" selected>Plan (/orc:plan)</option>
              <option value="orc">Build (/orc:run)</option>
            </orc-select>
          </label>
        </div>
        <label class="cmp-form-block">What should it do? It gets this vault’s context and decisions.<textarea id="cmp-run-prompt" rows="3" placeholder="Describe the task…">${esc(state.newRunPrompt || '')}</textarea></label>
        <div class="cmp-btn-row">
          <button type="button" class="cmp-btn cmp-btn-compact" data-action="cancel-new-run">Cancel</button>
          <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-compact" data-action="launch-new-run" ${!known.length ? 'disabled' : ''}>Start run</button>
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
    ${facts(c)}
    <div class="cmp-section-head">
      <h2>Runs</h2>
      <div class="cmp-btn-row">
        ${reposMenu(c, state.repos)}
        ${linkPicker}
      </div>
    </div>
    ${newRunForm}
    <div class="cmp-runs-list">
      ${runRows || '<p class="cmp-muted">No runs yet. One started here, or by the chat, gets this vault’s context and decisions.</p>'}
    </div>
    ${linearProjects(c)}
    ${issues.length ? `<div class="cmp-section-head cmp-section-spaced"><h2>Linear issues</h2></div>
    <div class="cmp-issues-list">${issueRows}</div>` : ''}
  </div>`;
}

// The drawer that links Linear projects to the vault.
function renderLinearDrawer(state, detail) {
  if (!state.linking) return '';
  const taken = new Set((detail.campaign.linearProjects || []).map(p => p.projectId));
  const query = state.linearSearch.trim().toLowerCase();
  const found = state.linearProjects.filter(p => !taken.has(p.projectId) && `${p.projectName} ${p.teamName} ${p.key}`.toLowerCase().includes(query));
  const cards = found.map(p => {
    const selected = state.selectedLinearIds.has(p.projectId);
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
  const body = state.linearError
    ? `<div class="cmp-notice-inline">
        <p>${esc(state.linearError)}</p>
        <p class="cmp-muted cmp-small">Save <code>LINEAR_API_KEY</code> in <a class="cmp-link" href="#settings/secrets">Settings → Secrets</a>.</p>
      </div>`
    : state.linearLoading ? '<div class="pending-status">Loading Linear projects…</div>'
      : `<div class="cmp-import-list">${cards || '<p class="cmp-muted cmp-small">No matching Linear projects found.</p>'}</div>`;
  const count = state.selectedLinearIds.size;
  return `<div class="cmp-drawer" role="dialog" aria-label="Link Linear projects">
    <div class="cmp-drawer-head">
      <h2>Link Linear projects</h2>
      <button type="button" class="cmp-icon-btn" data-action="close-linear" aria-label="Close drawer">${ICONS.close}</button>
    </div>
    <div class="cmp-drawer-body">${searchBox('cmp-import-search', 'Search Linear projects', state.linearSearch)}
      <p class="cmp-muted cmp-small">Pick the Linear projects to follow here.</p>${body}</div>
    <div class="cmp-drawer-foot">
      <button type="button" class="cmp-btn cmp-btn-primary cmp-btn-full" data-action="link-linear" ${count ? '' : 'disabled'}>Link ${count ? plural(count, 'project') : 'projects'}</button>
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

const TABS = { runs: renderRunsTab, notes: renderContextTab, automations: renderAutomationsTab, diagram: renderDiagramTab };

/** One of the vault's tabs. `detail` is its record as last read. */
export function tabHtml(detail, state) {
  if (state.error) return `<p class="pj-empty" role="alert">${esc(state.error)} <button type="button" class="pf-link" data-action="retry">Try again</button></p>`;
  return detail ? TABS[state.tab](detail, state) : '<p class="pj-empty is-waiting" role="status">Loading…</p>';
}

/** What slides over the tab, or ''. */
export const drawerHtml = (detail, state) => (detail ? renderLinearDrawer(state, detail) || renderDraftDrawer(detail, state) : '');
