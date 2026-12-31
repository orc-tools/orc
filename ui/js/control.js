// orc-ui: Run Control: the run gear surface and its sections.

import { prefillNewConversation, refresh, openRun } from './panel-navigation.js';
import { readScroll } from './artifact-load.js';
import { $, DECISION_FILES, LINK_TYPE_INVERSE_LABELS, LINK_TYPE_LABELS, announce, applyStatusPatch, esc, externalAppHref, externalizeLinks, fileUrl, isDone, isLocalReviewClosed, isMergedToParent, isQuestionRun, isReadOnlyRun, keepRecent, runState, runs, stateWantHtml, statusSetLocked, strandedQuestionKeys, CONTROL_KEY } from './core.js';
import { changeRunPause, deleteRun, openCancel, patchRun, postLinkAction, postProjectScript, resumeId } from './dialogs.js';
import { focusControl, renderList, runProjectPath } from './filters.js';
import { cachedConfigData } from './config-data.js';
import { projectName, projectSettingsHref, settingsData } from './settings-state.js';
import { markdownHtml } from './markdown-render.js';
import { waitForPaneClosed } from './session-close.js';
import { bindControlTasks, controlTasksSummary } from './control-tasks.js';
import { reducedMotion } from './motion.js';
import { MENTION_PAD, runMentionsIn } from './run-refs.js';
import { canCancelRun, modelLabel, runPauseActions, runPauseDetail, tasksRunning } from './run-presentation.js';
import { canRescueRun, failedFirstLaunch, rescueFailed } from './run-rescue-state.js';
import { setSettingsFoldValue, settingsFoldHtml } from './settings-sections.js';
import { holdInView, isHeld, showSpotlight } from './spotlight.js';
import { loadStyles } from './lazy-css.js';
import { readWaterfall } from './waterfall-model.js';

const WATERFALL_GRACE_MS = 400;
let controlWaterfall = null;
let controlRenderGen = 0;
function waterfallSectionHtml(run) {
  return `<section class="control-group" id="control-group-waterfall" aria-labelledby="control-waterfall-title">
  <fieldset class="settings-fieldset control-section wf" data-waterfall-run="${esc(run.id)}">
    <legend class="settings-label"><h4 id="control-waterfall-title" tabindex="-1">Waterfall</h4></legend>
    <p class="wf-totals" data-wf-totals></p>
    <p class="control-status-line" data-wf-status role="status"><span class="status-spinner" aria-hidden="true"></span>Reading the run’s steps…</p>
    <div data-wf-body aria-busy="true"></div>
    ${settingsFoldHtml(`control-crew:${run.id}`, 'Who did the work', '', '<div data-wf-crew-body></div>', { attrs: ' data-wf-crew-fold heading-level="5" hidden' })}
  </fieldset>
  </section>`;
}
export const STATUS_VALUES = ['running', 'escalated', 'complete', 'merged', 'cancelled'];
const CONTROL_DECISIONS_MAX = 40;
const controlSessionWarnings = new Map();
const controlDecisionsCache = new Map();
let controlScrollWatch = null;
// The section a menu key was clicked for, kept across the page's redraws.
let controlJump = null;
// The run whose folded menu has its drop-down open. A poll redraws the page,
// and the list stays open through it.
let controlMenuOpen = null;
let controlJumpSettle = 0;
// A section another page asked for, opened by the next draw of that run.
let controlRequest = null;
export const requestControlSection = (runId, section) => { controlRequest = { run: runId, section }; };
// The rows opened and closed on a run's page, kept across its redraws. `asked`
// says the run itself wanted the row open, as a failure does: a new one opens
// the row again, the same one leaves it as the reader put it.
const controlFolds = new Map();
const CONTROL_FOLDS_MAX = 40;
function controlFoldState(runId, key, asked = false) {
  const folds = controlFolds.get(runId) || {};
  const saved = folds[key];
  const state = { open: asked && !saved?.asked ? true : Boolean(saved?.open), asked };
  keepRecent(controlFolds, runId, { ...folds, [key]: state }, CONTROL_FOLDS_MAX);
  return state;
}
const controlFoldId = (runId, key) => `control-${key}:${runId}`;
function controlFoldHtml(runId, key, label, value, body, { asked = false, hint = '', className = '' } = {}) {
  return settingsFoldHtml(controlFoldId(runId, key), label, value, body, {
    open: controlFoldState(runId, key, asked).open, hint, className,
    attrs: ` id="control-group-${key}" data-control-fold="${key}" heading-level="5"`,
  });
}

// TESTABLE: control-center state helpers
export function parentAgent(meta) {
  meta = meta || {};
  const harness = String(meta.harness || '').toLowerCase();
  if (harness.includes('codex')) return 'codex';
  if (harness.includes('claude')) return 'claude';
  if (harness) return '';
  if (meta.cursorSessionId) return '';
  if (meta.codexThreadId) return 'codex';
  return 'claude';
}
export function agentLabel(agent) {
  return { claude: 'Claude Code', codex: 'Codex' }[agent] || 'Unknown agent';
}
// The command that resumes the run's conversation in its own agent's terminal.
export function terminalResumeCommand(meta) {
  const id = resumeId(meta);
  if (!id) return '';
  return parentAgent(meta) === 'codex' ? `codex resume ${id}` : `claude --resume ${id}`;
}
// The composer draft a fork starts from: the run named by `@` and its title,
// as a pick from the `@` menu writes it, which the composer sends as the run's
// id. A run with no title, or one an `@` of its title would not reach (a newer
// run shares it), goes in as its bare id, which the composer pills as well.
export function forkDraft(run) {
  const title = run?.meta?.title;
  const mention = title ? `${MENTION_PAD}@${title}${MENTION_PAD} ` : '';
  return mention && runMentionsIn(mention)[0]?.run.id === run.id ? mention : `${run.id} `;
}
// Start/stop drops the probe cache, so started supplies health until the next probe.
// A generic stop clears the URL; started === false still distinguishes down from unknown.
export function worktreeAppHealth(wt) {
  if (wt.appHealth !== undefined) return wt.appHealth;
  if (wt.started === true) return 'up';
  return wt.started === false ? 'down' : undefined;
}

// Start and Stop reach only these adapters' apps (worktree_app_action in
// ui/serve.py). Any other tree's app, if it has one, is run by hand. A generic
// tree whose project saved no dev server still offers Start: its config is not
// in the run, and the start that finds none says so.
const WORKTREE_APP_ADAPTERS = new Set(['generic', 'devd']);
export function worktreeAppState(wt, health) {
  wt = wt || {};
  if (!wt.enabled) return { label: 'No worktree.', start: false, stop: false };
  const startable = WORKTREE_APP_ADAPTERS.has(wt.adapter);
  if (health === 'up') return { label: 'Running.', start: false, stop: startable };
  if (health === 'error') return { label: 'Returning errors.', start: false, stop: startable };
  if (health === 'down') return { label: 'Stopped.', start: startable, stop: false };
  return startable ? { label: 'Not running.', start: true, stop: false }
    : { label: 'No app for this worktree.', start: false, stop: false };
}
// A path is shown as its folder over its last part, which says which tree it
// is: the folder gives way from the left when the column is narrow, and the
// last part is never cut. The home folder reads as ~. Anything else is null.
export function controlPathParts(value) {
  const text = String(value ?? '');
  if (!/^~?\//.test(text)) return null;
  const shown = text.replace(/^\/(?:Users|home)\/(?!Shared(?:\/|$))[^/]+(?=\/|$)/, '~');
  const trimmed = shown.length > 1 ? shown.replace(/\/+$/, '') : shown;
  const cut = trimmed.lastIndexOf('/') + 1;
  return cut && cut < trimmed.length ? { dir: trimmed.slice(0, cut), name: trimmed.slice(cut) } : { dir: '', name: trimmed };
}
// END TESTABLE: control-center state helpers

// The menu's keys, in the order what they name sits on the page. Waterfall,
// This run and Cancel or delete are cards; the rest are rows of Details.
const CONTROL_ICON_ATTRS = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const CONTROL_SECTIONS = [
  ['waterfall', 'Waterfall', '<path d="M8 6h10"/><path d="M6 12h9"/><path d="M11 18h7"/>'],
  ['run', 'This run', '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>'],
  ['branch', 'Branch & folders', '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>'],
  ['history', 'Delivery history', '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>'],
  ['links', 'Linked runs', '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'],
  ['models', 'Models & tasks', '<circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9"/><path d="M12 12v3"/>'],
  ['decisions', 'Decisions', '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>'],
  ['advanced', 'Advanced', '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>'],
  ['danger', 'Cancel or delete', '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>'],
];
// A key's icon and name: a link in the menu's list, and the drop-down's button
// naming the section on screen when the menu is folded into one line.
const controlSectionKey = ([, label, icon]) => `<svg ${CONTROL_ICON_ATTRS}>${icon}</svg><span>${esc(label)}</span>`;

function controlCopyRow(label, value) {
  const present = value !== undefined && value !== null && String(value).trim();
  const display = present ? String(value) : 'Unavailable';
  const path = present ? controlPathParts(display) : null;
  // The shortened path is drawn for the eye; a screen reader and the tooltip
  // get the exact value, as Copy does.
  const shown = path
    ? `<span class="control-path" aria-hidden="true">${path.dir ? `<span class="control-path-dir"><bdi dir="ltr">${esc(path.dir)}</bdi></span>` : ''}<span class="control-path-name">${esc(path.name)}</span></span><span class="sr-only">${esc(display)}</span>`
    : esc(display).replace(/([/._-])/g, '$1<wbr>');
  return `<div class="control-copy-row"><dt>${esc(label)}</dt><dd translate="no"${path ? ` title="${esc(display)}"` : ''}>${shown}</dd>`
    + (present ? `<orc-copy-button variant="ghost" size="compact" value="${esc(String(value))}" aria-label="Copy ${esc(label)}">Copy</orc-copy-button>` : '<span></span>')
    + '</div>';
}

// TESTABLE: provenance models
// An unrecorded model is an empty string, so the header can leave it out
// and the Models table can say Unrecorded.
function parentModel(meta) {
  const orchestrators = Object.values(meta.subagentModels || {}).flatMap(entries => Array.isArray(entries) ? entries : [entries])
    .filter(entry => entry?.role === 'orchestrator');
  const recorded = orchestrators[orchestrators.length - 1];
  const model = String(meta.orchestratorModel || meta.model || recorded?.model || '');
  return { model, source: meta.modelSource || recorded?.source || (model ? 'run metadata' : 'not recorded') };
}

// Keep the full model id in the tooltip when the cell truncates it.
const controlIdHtml = id => `<span class="control-table-id" title="${esc(id)}" translate="no">${esc(id)}</span>`;
const controlModelRowHtml = (role, model, source) => `<tr><th scope="row" class="control-table-role">${esc(role)}</th>`
  + `<td class="control-table-cell">${model ? controlIdHtml(model) : '<span class="control-table-id">Unrecorded</span>'}`
  + `<span class="control-table-sub">${esc(source)}</span></td></tr>`;
// A phase is a label over its rows, not a column.
const controlModelGroupHtml = (label, rows) =>
  `<tbody><tr class="control-table-phase"><th scope="rowgroup" colspan="2">${esc(label)}</th></tr>${rows}</tbody>`;

export function controlModelsHtml(meta) {
  const { model, source } = parentModel(meta);
  const groups = [controlModelGroupHtml('Parent agent', controlModelRowHtml(agentLabel(parentAgent(meta)), model, source))];
  Object.entries(meta.subagentModels || {}).forEach(([phase, entries]) => {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
    groups.push(controlModelGroupHtml(phase, list.map(entry =>
      controlModelRowHtml(entry.role || 'subagent', entry.model, entry.source || 'unknown source')).join('')));
  });
  return '<table class="control-table"><thead><tr><th scope="col">Role</th><th scope="col">Model</th></tr></thead>'
    + `${groups.join('')}</table>`;
}
// END TESTABLE: provenance models

const operationBusy = operation => ['requested', 'running'].includes(operation?.state);
// Said while the work is under way or has failed. The page itself shows what a
// finished one did.
function controlOperationText(operation, noun) {
  if (!operation?.state || !(operationBusy(operation) || operation.error)) return '';
  return `${noun}: ${String(operation.state).replace(/-/g, ' ')}${operation.error ? `. ${operation.error}` : ''}`;
}

// A row of a card: what it does on the left, its buttons on the right, and
// under them anything it has to report.
function controlRowHtml(name, hint, actions, { hintId = '', foot = '' } = {}) {
  return `<div class="control-row">
      <div class="control-row-text">${name ? `<p class="control-row-name">${esc(name)}</p>` : ''}<p class="control-help"${hintId ? ` id="${hintId}"` : ''}>${esc(hint)}</p></div>
      ${actions ? `<div class="control-actions">${actions}</div>` : ''}
      ${foot}
    </div>`;
}
// The row is the button, so what looks like one inside it is only drawn.
const controlFoldButton = label => `<span class="control-fold-button">${label}</span>`;

const PAUSE_CHOICES = { pause: 'Until I resume it', 'pause-until-idle': 'Until other runs are idle' };
function controlPauseHtml(run) {
  const meta = run.meta || {}, actions = runPauseActions(meta);
  if (!actions.length) return '';
  const buttons = actions.map(({ key, label }) =>
    `<orc-button data-run-pause="${key}" variant="ghost" size="compact">${meta.runPause ? label : PAUSE_CHOICES[key]}</orc-button>`).join('');
  if (meta.runPause) return controlRowHtml(meta.runPause === 'queued' ? 'Queued' : 'Paused', runPauseDetail(meta.runPause), buttons);
  return controlFoldHtml(run.id, 'pause', 'Pause', controlFoldButton('Pause…'), `<div class="control-actions">${buttons}</div>`,
    { hint: 'Until you resume it, or until your other runs are idle.', className: 'control-act' });
}

// The run's app with the project's own scripts under it. A run with neither
// has no row, unless its worktree could not be made: that is said here.
function controlAppHtml(run, health, readOnly, busy) {
  const wt = run.meta?.worktree || {}, scripts = scriptsRowHtml(run.meta || {}, readOnly);
  const app = worktreeAppState(wt, health);
  const about = wt.operation?.action === 'cleanup' ? null : wt.operation;
  const report = controlOperationText(about, wt.enabled ? 'App' : 'Worktree');
  if (!wt.enabled && !scripts && !report) return '';
  const name = wt.enabled ? 'App' : report ? 'Worktree' : 'Project scripts';
  return controlRowHtml(name, wt.enabled || report ? app.label : 'Each runs in a new terminal tab.', [
    wt.url ? `<a class="control-action-link" href="${esc(externalAppHref(wt.url, run.id) || wt.url)}" target="_blank" rel="noopener">View app ↗</a>` : '',
    app.start ? `<orc-button data-worktree-action="start" ${readOnly || busy ? 'disabled' : ''} variant="ghost" size="compact">Start app</orc-button>` : '',
    app.stop ? `<orc-button data-worktree-action="stop" ${readOnly || busy ? 'disabled' : ''} variant="ghost" size="compact">Stop app</orc-button>` : '',
  ].join(''), {
    foot: `<p id="control-worktree-status" class="control-status-line${about?.error ? ' control-error' : ''}" aria-live="polite">${esc(report)}</p>${scripts}`,
  });
}

// The state's name and its detail, which often starts with the name.
const stateWords = ({ label, detail }) => (!detail ? label : detail.startsWith(label) ? detail : `${label}: ${detail}`).replace(/\.$/, '');

const modelsValueHtml = run => esc([modelLabel(parentModel(run.meta || {}).model).replace(/^Claude /, '') || 'Unrecorded', controlTasksSummary(run.id)].filter(Boolean).join(', '));

function advancedValueHtml(meta, sessionFailed, cleanupFailed) {
  if (sessionFailed || cleanupFailed) return `<span class="control-error">${sessionFailed ? 'The session failed' : 'The clean-up failed'}</span>`;
  const holds = [resumeId(meta) && 'resume by hand', 'set the status', meta.worktree?.enabled && 'clean up'].filter(Boolean).join(', ');
  return holds[0].toUpperCase() + holds.slice(1);
}

// One row for an outgoing (removable) or incoming/derived (read-only) link.
// Deleted target -> inert muted label, matching the header badge's fallback;
// the Control tab list must not break on a dangling link either.
function controlLinkRowHtml(link, labelMap, removable, locked) {
  const label = labelMap[link.type] || link.type;
  const target = runs.find(r => r.id === link.runId);
  const title = target ? ((target.meta || {}).title || target.id) : 'Deleted run';
  const targetHtml = target
    ? `<a href="#${encodeURIComponent(link.runId)}">${esc(title)}</a>`
    : `<span class="control-link-missing" title="This run is no longer available.">${esc(title)}</span>`;
  const removeHtml = removable
    ? `<button type="button" class="danger" data-link-remove data-link-type="${esc(link.type)}" data-link-target="${esc(link.runId)}" aria-label="Remove ${esc(label)} link to ${esc(title)}" ${locked ? 'disabled' : ''}>Remove</button>`
    : '';
  return `<li class="control-link-row"><span class="control-link-type">${esc(label)}</span>${targetHtml}${removeHtml}</li>`;
}
const controlLinks = links => (Array.isArray(links) ? links : []).filter(link => link && link.runId && link.type);
function controlLinksHtml(run) {
  const outgoing = controlLinks(run.meta?.links), incoming = controlLinks(run.meta?.linkedBy);
  return (outgoing.length ? `<ul class="control-link-list">${outgoing.map(l => controlLinkRowHtml(l, LINK_TYPE_LABELS, true, false)).join('')}</ul>` : '')
    + (incoming.length ? `<p class="control-help">Linked from other runs. Remove these from the other run.</p><ul class="control-link-list">${incoming.map(l => controlLinkRowHtml(l, LINK_TYPE_INVERSE_LABELS, false, false)).join('')}</ul>` : '')
    + '<div class="control-actions"><orc-button data-control-link-add variant="ghost" size="compact">Link a run…</orc-button></div>';
}
// TESTABLE: a run's tickets on the Control tab.
// Which tickets a run is on lives in the ticket store, not the polled run
// payload, so this is the one thing on the tab that has to be filled in after
// the render. A run on no ticket says nothing extra rather than carrying an
// empty row.
const controlTicketName = ticket => String(ticket.id || '').toUpperCase();
const controlRunTickets = (runId, all) => (all || []).filter(ticket => (ticket.runIds || []).includes(runId));
// What the closed row says: the run's tickets and how many runs it links to.
export function controlLinksValue(tickets, count) {
  return [...tickets.map(controlTicketName), count ? `${count} run${count === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') || 'None';
}
export function controlTicketsHtml(runId, all) {
  const own = controlRunTickets(runId, all);
  if (!own.length) return '';
  return `${own.length === 1 ? 'On ticket' : 'On tickets'}: ` + own.map(ticket => {
    const href = '#tickets/' + encodeURIComponent(ticket.id);
    // A ticket is named by its identifier: `orc-1` written down, ORC-1 read.
    return `<a href="${href}">${esc(controlTicketName(ticket))}</a>`;
  }).join(', ');
}
// END TESTABLE: a run's tickets on the Control tab.
// The tickets last read for each run, so a redraw keeps the row's words.
const controlTickets = new Map();
const linksValueHtml = run => esc(controlLinksValue(controlRunTickets(run.id, controlTickets.get(run.id)),
  controlLinks(run.meta?.links).length + controlLinks(run.meta?.linkedBy).length));
async function fillControlTickets(run) {
  try {
    const response = await fetch('/api/tickets');
    if (!response.ok) return;
    keepRecent(controlTickets, run.id, (await response.json()).tickets, CONTROL_FOLDS_MAX);
  } catch {
    // The links are still usable, so a run whose tickets cannot be read is
    // drawn as a run on none.
    return;
  }
  const line = $('control-ticket-line');
  if (!line) return;
  line.innerHTML = controlTicketsHtml(run.id, controlTickets.get(run.id));
  line.hidden = !line.innerHTML;
  setSettingsFoldValue(controlFoldId(run.id, 'links'), linksValueHtml(run));
}

const DELIVERY_HISTORY_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// TESTABLE: delivery history table on Run Control
const deliveryRounds = meta => (Array.isArray(meta?.deliveryHistory) ? meta.deliveryHistory.filter(e => e && typeof e === 'object') : []);
export function controlDeliveryHistoryHtml(meta) {
  const entries = deliveryRounds(meta);
  if (!entries.length) return '';
  const rows = entries.map((entry, index) => {
    const round = Number.isInteger(entry.round) && entry.round > 0 ? entry.round : index + 1;
    const branch = typeof entry.branch === 'string' && entry.branch.trim() ? entry.branch.trim() : '';
    const commit = typeof entry.mergeCommit === 'string' && entry.mergeCommit.trim() ? entry.mergeCommit.trim() : '';
    const prUrl = typeof entry.prUrl === 'string' && /^https?:\/\//i.test(entry.prUrl.trim()) ? entry.prUrl.trim() : '';
    const prNum = prUrl ? (prUrl.match(/github\.com\/[^/]+\/[^/]+\/pull\/(\d+)/) || [])[1] : null;
    const mergedDate = typeof entry.mergedAt === 'string' && entry.mergedAt ? new Date(entry.mergedAt) : null;
    const mergedText = mergedDate && !Number.isNaN(mergedDate.getTime()) ? DELIVERY_HISTORY_TIME.format(mergedDate) : '';
    const primaryParts = [];
    if (commit) primaryParts.push(`<code title="${esc(commit)}" translate="no">${esc(commit.slice(0, 7))}</code>`);
    if (prUrl) primaryParts.push(`<a href="${esc(prUrl)}" target="_blank" rel="noopener">${esc(prNum ? `PR #${prNum}` : 'PR')} ↗</a>`);
    if (!primaryParts.length) primaryParts.push('<span>Merged</span>');
    return `<tr><th scope="row" class="control-table-role">Round ${round}${branch ? `<span class="control-table-sub" translate="no">${esc(branch)}</span>` : ''}</th>`
      + `<td class="control-table-cell"><span class="control-history-links">${primaryParts.join(' · ')}</span>${mergedText ? `<span class="control-table-sub">${esc(mergedText)}</span>` : ''}</td></tr>`;
  }).join('');
  return `<table class="control-table"><thead><tr><th scope="col">Round</th><th scope="col">Merge / PR</th></tr></thead>`
    + `<tbody>${rows}</tbody></table>`;
}

export function renderControlCenter(run, scrollTop = readScroll(run.id + '/' + CONTROL_KEY)) {
  const c = $('content'), meta = run.meta || {}, wt = meta.worktree || {};
  const readOnly = isReadOnlyRun(meta);
  const answered = isQuestionRun(run);
  const strandedKeys = strandedQuestionKeys(run);
  const readOnlyReason = isMergedToParent(meta) ? 'This child was merged into its parent and is now a read-only historical record.'
    : meta.continuation || meta.continuationImport || meta.continuationStart ? 'This copy is read-only. See Chat for the linked build.'
    : isLocalReviewClosed(meta) ? 'This closed review is a read-only record.'
    : answered ? 'This answered run is read-only. You can only open its verified live session.'
    : strandedKeys.length ? `This answered run is read-only because its metadata still carries ${strandedKeys.join(', ')}, which a published answer never keeps. Repair it with bin/orc-publish-question --run-dir <run-dir> --repair, then reload.`
    : Object.prototype.hasOwnProperty.call(meta, 'outcome') ? 'This answered run is read-only because its artifacts do not match the answer shape. Check it against the question-run contract.'
    : '';
  const sessionOperation = meta.sessionOperation;
  const sessionBusy = operationBusy(sessionOperation);
  const sessionWarning = controlSessionWarnings.get(run.id) || '';
  const sessionFailed = !!(sessionWarning || sessionOperation?.error);
  const parent = parentAgent(meta);
  const worktreeBusy = operationBusy(wt.operation);
  const statusLocked = readOnly || meta.status === 'cancelled' || statusSetLocked(meta);
  const cleaning = wt.operation?.action === 'cleanup';
  const cleanupFailed = cleaning && !!wt.operation.error;

  // A run poll replaces the cards but keeps the chart, its focus and any
  // read already in progress. Only a fresh visit needs to start a first read.
  const previous = c.querySelector('[data-waterfall-run]');
  const waterfallShown = previous?.dataset.waterfallRun === run.id;
  const focused = waterfallShown && previous.contains(document.activeElement) ? document.activeElement : null;
  const state = runState(meta, run.files || [], Date.now(), { pending: !!run.pending });
  const model = modelLabel(parentModel(meta).model);
  const worktreeHealth = worktreeAppHealth(wt);
  const runLamp = canRescueRun(meta) && rescueFailed(meta) ? 'error' : worktreeHealth === 'error' ? 'warn' : worktreeHealth === 'up' ? 'on' : '';
  const detailsLamp = sessionFailed || cleanupFailed ? 'error' : tasksRunning(meta) ? 'on' : '';
  const sections = CONTROL_SECTIONS.filter(([key]) => key !== 'history' || deliveryRounds(meta).length);
  const link = `#${encodeURIComponent(run.id)}/${CONTROL_KEY}`;
  const projectPath = runProjectPath(run);
  const projectHref = projectSettingsHref(projectPath, (settingsData || cachedConfigData())?.projects);
  const menuOpen = controlMenuOpen === run.id;
  const renderGen = ++controlRenderGen;
  const row = (key, label, value, body, options) => controlFoldHtml(run.id, key, label, value, body, options);
  const oldPage = waterfallShown ? c.querySelector('.cc-page') : null;
  // A poll replaces the node the section link was holding in view.
  const heldSection = oldPage && controlJump && isHeld($(`control-group-${controlJump.section}`)) ? controlJump.section : null;
  c.innerHTML = `<article class="control-center" aria-labelledby="control-title" data-run-state="${esc(state.key)}" style="--cp-state: ${esc(state.color)}"${waterfallShown ? '' : ' data-fresh'}>
    <div class="cc-frame">
    <nav class="cc-menu" aria-label="Run settings sections">
      <div class="cc-menu-left">
        <div class="cc-menu-head"><span class="cp-beacon" aria-hidden="true"></span><h3 id="control-title" class="cc-menu-title" tabindex="-1">Run settings</h3></div>
        <p class="cc-menu-facts"><span class="cc-menu-state state-${esc(state.key)}"${state.detail ? ` title="${esc(state.detail)}"` : ''}>${esc(state.label)}${stateWantHtml(state)}${state.detail ? `<span class="sr-only">: ${esc(state.detail)}</span>` : ''}</span><span class="cc-menu-agent"><span>${esc(agentLabel(parent))}</span>${model ? `<span class="cc-menu-dot" aria-hidden="true"> · </span><span>${esc(model)}</span>` : ''}</span></p>
      </div>
      ${projectHref === '#settings/projects'
        ? '<a class="cc-project" href="#settings/projects">Browse projects</a>'
        : `<a class="cc-project" href="${esc(projectHref)}" aria-label="Project settings for ${esc(projectName(projectPath))}">Project settings</a>`}
      <div class="cc-jump"${menuOpen ? ' data-open' : ''}>
        <button type="button" class="cc-jump-button" aria-expanded="${menuOpen}" aria-controls="control-section-list"><span class="cc-jump-current">${controlSectionKey(CONTROL_SECTIONS[0])}</span><svg class="cc-jump-caret" ${CONTROL_ICON_ATTRS}><path d="m6 9 6 6 6-6"/></svg></button>
        <ul class="cc-list" id="control-section-list">${sections.map((entry, index) =>
          `<li><a class="cp-key" href="${link}" data-control-section-link="${entry[0]}"${index ? '' : ' aria-current="location"'}>${controlSectionKey(entry)}</a></li>`).join('')}</ul>
      </div>
    </nav>
    <div class="cc-page">
    ${readOnlyReason ? `<p class="control-readonly" role="status">${esc(readOnlyReason)}</p>` : ''}
    ${waterfallSectionHtml(run)}
    <div class="control-groups">
    <section class="control-group" id="control-group-run" aria-labelledby="control-run-title">
    <fieldset class="settings-fieldset control-section control-rows"${runLamp ? ` data-lamp="${runLamp}"` : ''}>
      <legend class="settings-label"><h4 id="control-run-title" tabindex="-1">This run</h4></legend>
      ${canRescueRun(meta) ? row('switch', 'Switch model or account', controlFoldButton('Switch…'), '<div data-run-rescue-slot></div>', {
        asked: failedFirstLaunch(meta) || rescueFailed(meta), className: 'control-act',
        hint: failedFirstLaunch(meta) ? 'This run never started. Start it on another agent or account.' : 'Out of usage or stuck? Carry on in a fresh session.',
      }) : ''}
      ${controlPauseHtml(run)}
      ${controlRowHtml('Fork', 'Start a new run whose agent can read this one.',
        '<orc-button data-control-fork variant="ghost" size="compact" aria-describedby="control-fork-help">Fork…</orc-button>', { hintId: 'control-fork-help' })}
      ${controlAppHtml(run, worktreeHealth, readOnly, worktreeBusy)}
    </fieldset>
    </section>
    <fieldset class="settings-fieldset control-section control-rows control-details"${detailsLamp ? ` data-lamp="${detailsLamp}"` : ''}>
      <legend class="settings-label"><h4 id="control-details-title">Details</h4></legend>
      ${row('branch', 'Branch & folders', meta.branch ? `<span class="control-fold-code" translate="no">${esc(meta.branch)}</span>` : 'No branch', `<dl class="control-copy-list">
        ${controlCopyRow('Branch', meta.branch)}
        ${controlCopyRow('Working folder', meta.repoPath)}
        ${controlCopyRow('Main repository', meta.mainRepoPath || meta.repoPath)}
        ${controlCopyRow('Run ID', run.id)}
        ${wt.enabled && wt.path && wt.path !== meta.repoPath ? controlCopyRow('Worktree', wt.path) : ''}
        ${wt.enabled ? controlCopyRow('Worktree adapter', wt.adapter || 'unknown') : ''}
      </dl>`)}
      ${deliveryRounds(meta).length ? row('history', 'Delivery history', `${deliveryRounds(meta).length} round${deliveryRounds(meta).length === 1 ? '' : 's'}`, controlDeliveryHistoryHtml(meta)) : ''}
      ${row('links', 'Linked runs', linksValueHtml(run), `<p class="control-help">A link is for finding a related run. It never changes this one.</p>
        <p id="control-ticket-line" class="control-help" hidden></p>
        ${controlLinksHtml(run)}
        <p id="control-links-status" class="control-status-line" aria-live="polite"></p>`)}
      ${row('models', 'Models & tasks', modelsValueHtml(run), `${controlModelsHtml(meta)}<div data-control-tasks></div>`)}
      ${row('decisions', 'Decisions', decisionsValue(run), `<p class="control-help">Every choice this run makes without stopping to ask shows here.</p>
        <p id="control-decisions-status" class="control-status-line" aria-live="polite">${controlDecisionsStatus(run)}</p>
        <div id="control-decisions-result">${controlDecisionsHtml(run)}</div>`)}
      ${row('advanced', 'Advanced', advancedValueHtml(meta, sessionFailed, cleanupFailed), `
        ${resumeId(meta) ? `${controlRowHtml('Resume by hand', 'Messages reach the agent on their own.', `
          ${!answered ? `<orc-button data-session-action="reopen" ${readOnly || sessionBusy ? 'disabled' : ''} variant="ghost" size="compact">Resume headlessly</orc-button>` : ''}
          <orc-copy-button variant="ghost" size="compact" value="${esc(terminalResumeCommand(meta))}" aria-label="Copy the command that resumes this conversation in ${esc(agentLabel(parent))}">Copy command</orc-copy-button>`, {
          foot: `<p id="control-session-status" class="control-status-line${sessionFailed ? ' control-error' : ''}" aria-live="polite">${esc(sessionWarning || controlOperationText(sessionOperation, 'Session'))}</p>`,
        })}<dl class="control-copy-list">${controlCopyRow('Resume ID', resumeId(meta))}</dl>` : ''}
        <fieldset class="control-row control-status" ${statusLocked ? 'disabled' : ''}>
          <div class="control-row-text"><p class="control-row-name" id="control-status-title">Set the status</p><p class="control-help">Orc shows this run as ${esc(stateWords(state))}.</p></div>
          <div class="control-status-options" role="radiogroup" aria-labelledby="control-status-title">${STATUS_VALUES.map(status => `<label><input type="radio" name="run-status" value="${status}"${meta.status === status ? ' checked' : ''}> ${status[0].toUpperCase() + status.slice(1)}</label>`).join('')}</div>
          <p id="control-status-result" class="control-status-line" aria-live="polite">${meta.status === 'cancelled' ? 'Cancelled runs cannot change status.' : statusLocked && !readOnly ? 'Status is managed by the run while its session is working.' : ''}</p>
        </fieldset>
        ${wt.enabled ? controlRowHtml('Clean up the worktree', wt.managedByOrc ? 'Removes the folder and keeps the branch.' : 'Orc did not make this worktree, so it leaves it alone.',
          `<orc-button data-worktree-action="cleanup" ${readOnly || worktreeBusy || statusSetLocked(meta) || !wt.managedByOrc ? 'disabled' : ''} class="danger" variant="ghost" size="compact">Clean up…</orc-button>`,
          { foot: `<p id="control-cleanup-status" class="control-status-line${cleanupFailed ? ' control-error' : ''}" aria-live="polite">${cleaning ? esc(controlOperationText(wt.operation, 'Clean-up')) : ''}</p>` }) : ''}`,
        { asked: sessionFailed || cleanupFailed })}
    </fieldset>
    <section class="control-group" id="control-group-danger" aria-labelledby="control-danger-title">
    <fieldset class="settings-fieldset control-section control-rows cp-danger">
      <legend class="settings-label"><h4 id="control-danger-title" tabindex="-1">Cancel or delete</h4></legend>
      ${controlRowHtml('', 'Both ask you to confirm first.', `
        <orc-button data-control-cancel ${!canCancelRun(meta) ? 'disabled' : ''} class="danger" variant="ghost" size="compact">Cancel run…</orc-button>
        <orc-button data-control-delete ${readOnly ? 'disabled' : ''} class="danger" variant="ghost" size="compact">Delete run…</orc-button>`)}
    </fieldset>
    </section>
    </div>
    </div>
    </div>
  </article>`;
  const page = c.querySelector('.cc-page');
  page.querySelector('.control-groups').hidden = !oldPage || oldPage.querySelector('.control-groups').hidden;
  if (oldPage) {
    page.querySelector('[data-waterfall-run]').replaceWith(previous);
    page.style.minHeight = oldPage.style.minHeight;
    focused?.focus({ preventScroll: true });
  } else {
    controlWaterfall = { showBy: performance.now() + WATERFALL_GRACE_MS };
  }
  // Restore before binding: a requested section must win over saved scroll.
  c.scrollTop = scrollTop;
  const waterfall = controlWaterfall;
  waterfall.update = bindControlCenter(run, renderGen, scrollTop, heldSection);
  if (waterfallShown) return waterfall.refresh?.();

  const root = page.querySelector('[data-waterfall-run]');
  const firstRead = readWaterfall(run.id);
  Promise.all([import('./waterfall.js'), loadStyles(['/waterfall.css'], { retryOnError: true })]).then(([mod]) => {
    if (!root.isConnected) return;
    // The shared loader also resolves on error, and even a failed link can
    // have a sheet. Check that the chart's own rules reached this fieldset.
    if (!getComputedStyle(root).getPropertyValue('--wf-line')) throw new Error('Missing waterfall styles');
    waterfall.refresh = mod.mountWaterfall(run, root, { firstRead, update: draw => waterfall.update(draw) });
  }).catch(() => {
    if (!root.isConnected) return;
    waterfall.update(() => {
      const status = root.querySelector('[data-wf-status]');
      status.textContent = 'The waterfall could not load. Reload to try again.';
      status.classList.add('control-error');
      root.querySelector('[data-wf-body]').setAttribute('aria-busy', 'false');
    });
  });
}

export function setControlStatus(id, message, tone = '') {
  const el = $(id);
  if (!el) return;
  el.className = `control-status-line${tone ? ` control-${tone}` : ''}`;
  el.textContent = message;
}

// ---- worktree app actions (start / stop / cleanup) ----
const wtCleanupDialog = $('wt-cleanup-dialog');
let wtCleanupTarget = null;

function openWorktreeCleanup(id) {
  const run = runs.find(r => r.id === id);
  const wt = (run && run.meta && run.meta.worktree) || {};
  wtCleanupTarget = id;
  $('wt-cleanup-path').textContent = wt.path || '';
  $('wt-cleanup-branch').textContent = (run && run.meta && run.meta.branch) || '';
  wtCleanupDialog.show();
}
$('wt-cleanup-dismiss').onclick = () => wtCleanupDialog.close();
$('wt-cleanup-confirm').onclick = async () => {
  const id = wtCleanupTarget;
  if (!id) return;
  wtCleanupDialog.close();
  postWorktreeAction(id, 'cleanup', 'Cleaning up worktree…');
};

// Asks the server to start, stop or clean up the run's worktree app. The work
// runs on the server; the run's worktree.operation says how it went.
export async function requestWorktreeApp(id, action, serverId) {
  let res;
  try {
    res = await fetch(`/runs/${encodeURIComponent(id)}/worktree-app`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, serverId })
    });
  } catch { res = null; }
  if (res?.ok) return { ok: true };
  const msg = res ? ((await res.json().catch(() => ({}))).error) : null;
  return { ok: false, error: msg || `Failed to ${action} worktree app.` };
}

async function postWorktreeAction(id, action, busyMsg) {
  const line = action === 'cleanup' ? 'control-cleanup-status' : 'control-worktree-status';
  announce(busyMsg);
  setControlStatus(line, busyMsg);
  const result = await requestWorktreeApp(id, action);
  if (!result.ok) {
    const detail = result.error;
    announce(detail);
    setControlStatus(line, `${detail} Check the worktree state and try again.`, 'error');
    return;
  }
  setControlStatus(line, `${action === 'cleanup' ? 'Cleanup' : action === 'start' ? 'Start' : 'Stop'} requested.`, 'ok');
  await controlRefresh(id);
}

// #new/<run-id> presets the composer to the run's agent and project. `task`
// follows the run's mention, as the new run's prompt. `followUp` names the
// step or failed checks of that run the new run is started for.
export function forkIntoComposer(id, task = '', followUp = null) {
  const run = runs.find(r => r.id === id);
  if (!run) return;
  prefillNewConversation(forkDraft(run) + task, followUp);
  location.hash = `new/${encodeURIComponent(id)}`;
}

export async function controlRefresh(id, focusId = '') {
  await refresh({ force: true });
  if (decodeURIComponent(location.hash.slice(1).split('/')[0] || '') === id) {
    openRun(id, CONTROL_KEY);
    if (focusId) focusControl($(focusId));
  }
}

// decisions.jsonl rows -> the same table the markdown runs render. recordedAt is a full
// local-offset timestamp and the When column has always shown HH:MM, so only
// the clock face is kept. A line that will not parse is shown rather than
// dropped: this is an audit trail, so a corrupt row has to stay visible.
function decisionsJsonlMarkdown(text) {
  const cell = value => esc(String(value)).replace(/\|/g, '\\|');
  const rows = text.split('\n').filter(line => line.trim()).map(line => {
    let row = null;
    try { row = JSON.parse(line); } catch {}
    if (!row || typeof row !== 'object') return ['—', '—', line, 'unreadable row'];
    const at = String(row.recordedAt || '').match(/T(\d{2}:\d{2})/);
    return [at ? at[1] : '—', row.phase || '', row.decision || '', row.why || ''];
  });
  return '| When | Phase | Decision | Why |\n|---|---|---|---|\n' +
    rows.map(r => `| ${r.map(cell).join(' | ')} |`).join('\n');
}

// legacy runs: pipe-delimited decisions.log -> the same table decisions.md renders
function decisionsLogMarkdown(text) {
  const rows = text.trim().split('\n').filter(Boolean)
    .map(l => l.split('|').map(s => esc(s.trim())));
  return '| Phase | Decision | Why |\n|---|---|---|\n' +
    rows.map(r => `| ${r[0] || ''} | ${r[1] || ''} | ${r.slice(2).join(' \\| ')} |`).join('\n');
}

// The run's decisions file, if it wrote one — jsonl first, then the two
// formats runs used to write.
const decisionsPath = run => DECISION_FILES.find(p => (run.files || []).some(f => f.path === p));

// Status and table are separate: only the short status line is a live region,
// so a screen reader announces "Loading decisions…" instead of re-reading the
// whole audit table every time the section renders. A run already read keeps
// its table while the file is read again.
function controlDecisionsStatus(run) {
  if (!decisionsPath(run)) return '';
  const entry = controlDecisionsCache.get(run.id);
  if (entry?.text !== undefined) return '';
  return entry?.state === 'unavailable' ? 'Decisions unavailable for this run.' : 'Loading decisions…';
}

function controlDecisionsHtml(run) {
  const text = controlDecisionsCache.get(run.id)?.text;
  return text !== undefined && decisionsPath(run) ? decisionsMarkupFor(run, text) : '';
}

// What the closed row says. A markdown table spends two lines on its head.
function decisionsValue(run) {
  const path = decisionsPath(run);
  if (!path) return 'None';
  const entry = controlDecisionsCache.get(run.id);
  if (entry?.text === undefined) return entry?.state === 'unavailable' ? 'Unavailable' : 'Loading…';
  const lines = entry.text.split('\n').filter(line => line.trim());
  const count = path === 'decisions.md' ? Math.max(lines.filter(line => line.trimStart().startsWith('|')).length - 2, 0) : lines.length;
  return count ? String(count) : 'None';
}

// decisions.md opens with its own "# Decisions" heading and the same standing
// intro line on every run — the section head already carries both, so render
// from the table down. No table yet (heading only) keeps the file as written.
function decisionsTableMarkdown(text) {
  const lines = text.split('\n');
  const start = lines.findIndex(line => line.trimStart().startsWith('|'));
  return start > 0 ? lines.slice(start).join('\n') : text;
}

function decisionsMarkupFor(run, text) {
  const path = decisionsPath(run);
  const md = path === 'decisions.jsonl' ? decisionsJsonlMarkdown(text)
    : path === 'decisions.log' ? decisionsLogMarkdown(text)
    : decisionsTableMarkdown(text);
  return `<div class="md">${markdownHtml(md)}</div>`;
}

async function loadControlDecisions(run) {
  const path = decisionsPath(run);
  if (!path) return;
  const before = controlDecisionsCache.get(run.id);
  keepRecent(controlDecisionsCache, run.id, { ...before, state: 'loading' }, CONTROL_DECISIONS_MAX);
  let res = null;
  try { res = await fetch(fileUrl(run.id, path), { cache: 'no-store' }); } catch {}
  const entry = res?.ok ? { state: 'loaded', text: await res.text() } : { state: 'unavailable' };
  keepRecent(controlDecisionsCache, run.id, entry, CONTROL_DECISIONS_MAX);
  if (decodeURIComponent(location.hash.slice(1).split('/')[0] || '') !== run.id || !location.hash.endsWith('/' + CONTROL_KEY)) return;
  const status = $('control-decisions-status');
  if (status) status.textContent = controlDecisionsStatus(run);
  setSettingsFoldValue(controlFoldId(run.id, 'decisions'), decisionsValue(run));
  const current = $('control-decisions-result');
  if (current && !(entry.text !== undefined && entry.text === before?.text)) {
    current.innerHTML = controlDecisionsHtml(run);
    externalizeLinks(current);
    // A long table grows below the row. Its top hasn't moved, but a jump
    // that stopped at the foot of the page now has room to finish.
    const row = $('control-group-decisions');
    if (isHeld(row)) row.scrollIntoView({ block: 'start' });
  }
}

async function postSessionAction(id, action, button) {
  const status = button.dataset.sessionStatus || 'control-session-status';
  button.disabled = true;
  setControlStatus(status, `${action === 'reopen' ? 'Resuming' : action === 'open' ? 'Opening' : 'Stopping'}…`);
  const endpoint = action === 'open' ? 'open-session' : action === 'reopen' ? 'reopen-session' : 'session';
  const options = action === 'close'
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }
    : { method: 'POST' };
  let res = null;
  try { res = await fetch(`/runs/${encodeURIComponent(id)}/${endpoint}`, options); } catch {}
  if (!res?.ok) {
    const body = res ? await res.json().catch(() => ({})) : {};
    const message = body.error || `Could not ${action === 'reopen' ? 'resume' : action} the run. Try again.`;
    if (action === 'open') {
      controlSessionWarnings.set(id, message);
      setControlStatus(status, message, 'error');
      await controlRefresh(id, 'control-group-advanced');
      return;
    }
    button.disabled = false;
    return setControlStatus(status, message, 'error');
  }
  controlSessionWarnings.delete(id);
  if (action === 'close' && !await waitForPaneClosed(id)) {
    setControlStatus(status, 'Stop requested. The agent has not stopped yet.');
    return;
  }
  setControlStatus(status, action === 'close' ? 'Stopped.' : action === 'reopen' ? 'Resumed.' : 'Opened.', 'ok');
  if (action !== 'open') await controlRefresh(id, 'control-group-advanced');
}

function bindControlCenter(run, renderGen, scrollTop, heldSection) {
  const c = $('content'), id = run.id, meta = run.meta || {};
  c.querySelectorAll('[data-run-pause]').forEach(button => {
    button.addEventListener('click', () => {
      if (controlFolds.get(id)?.pause) controlFolds.get(id).pause.open = false;
      changeRunPause(id, button.dataset.runPause);
    });
  });
  c.querySelectorAll('[data-control-fold]').forEach(fold => fold.addEventListener('toggle', () => {
    const state = controlFolds.get(id)?.[fold.dataset.controlFold];
    if (state) state.open = fold.open;
  }));
  // Closing a row near the foot of the page would shorten it under the reader
  // and move what is left. The page keeps the height the view needs, and gives
  // it back as they scroll up.
  const page = c.querySelector('.cc-page');
  const cards = page.querySelector('.control-groups');
  const holdHeight = () => {
    page.style.minHeight = c.scrollTop ? `${page.offsetHeight - (c.scrollHeight - c.scrollTop - c.clientHeight)}px` : '';
  };
  page.addEventListener('click', holdHeight, { capture: true });
  page.addEventListener('keydown', holdHeight, { capture: true });
  const rescueSlot = c.querySelector('[data-run-rescue-slot]');
  if (rescueSlot) {
    import('./run-rescue.js').then(mod => {
      if (renderGen !== controlRenderGen || !rescueSlot.isConnected) return;
      rescueSlot.innerHTML = mod.rescueSectionHtml(run);
      mod.bindRunRescue(run, c, () => controlRefresh(id, 'control-group-switch'));
    }).catch(() => {});
  }
  bindControlTasks(run, c.querySelector('[data-control-tasks]'), isReadOnlyRun(meta) || isDone(meta) || ['cancelled', 'merging'].includes(meta.status) || meta.route === 'local-review',
    () => setSettingsFoldValue(controlFoldId(id, 'models'), modelsValueHtml(run)));
  const sectionLinks = [...c.querySelectorAll('[data-control-section-link]')];
  const groups = sectionLinks.map(link => $(`control-group-${link.dataset.controlSectionLink}`)).filter(Boolean);
  // Folded into one line, the menu is a drop-down whose button names the
  // section on screen. A pick, Escape or a click anywhere else closes it.
  const jump = c.querySelector('.cc-jump'), jumpButton = jump?.querySelector('.cc-jump-button');
  const jumpCurrent = jump?.querySelector('.cc-jump-current');
  const setMenuOpen = open => {
    if (!jump) return;
    controlMenuOpen = open ? id : null;
    jump.toggleAttribute('data-open', open);
    jumpButton.setAttribute('aria-expanded', String(open));
  };
  const setCurrentSection = section => sectionLinks.forEach(link => {
    if (link.dataset.controlSectionLink !== section) return link.removeAttribute('aria-current');
    link.setAttribute('aria-current', 'location');
    const entry = CONTROL_SECTIONS.find(([key]) => key === section);
    if (jumpCurrent && entry && jumpCurrent.dataset.section !== section) {
      jumpCurrent.dataset.section = section;
      jumpCurrent.innerHTML = controlSectionKey(entry);
    }
  });
  // The lit key is read from where the page is, against the line a jump lands
  // a section's top on. Cards sit side by side, so several can be on the line
  // at once, and the first of them in page order keeps the key. Between them it
  // is the last one to have reached the line. The last section is too short to
  // reach it, so the end of the page lights its key instead; a page short
  // enough to show whole has no end to reach.
  const jumpLine = () => c.getBoundingClientRect().top + parseFloat(getComputedStyle(groups[0]).scrollMarginTop) + 8;
  const onLine = (group, line) => {
    const box = group?.getBoundingClientRect();
    return !!box && box.top <= line && box.bottom > line;
  };
  const sectionAtScroll = () => {
    if (cards.hidden) return groups[0];
    // Space held below the cards isn't the end the reader scrolled to.
    if (c.scrollTop > 0 && atFoot() && cards.getBoundingClientRect().bottom >= page.getBoundingClientRect().bottom - 1) return groups.at(-1);
    const line = jumpLine();
    const crossing = groups.find(group => onLine(group, line));
    if (crossing) return crossing;
    let current = groups[0], reached = -Infinity;
    for (const group of groups) {
      const top = group.getBoundingClientRect().top;
      if (top <= line && top > reached) { current = group; reached = top; }
    }
    return current;
  };
  // A clicked key outranks the page's position: its jump can end at the foot
  // of the page, or beside an earlier section that is on the line too. It
  // stays lit while the jump scrolls, and afterwards for as long as its
  // section is still on the line.
  const syncCurrentSection = () => setCurrentSection(controlJump?.run === id
    ? controlJump.section : sectionAtScroll()?.id.replace('control-group-', ''));
  const atFoot = () => c.scrollTop + c.clientHeight >= c.scrollHeight - 2;
  const jumpOnLine = () => onLine($(`control-group-${controlJump.section}`), jumpLine());
  const settleJump = () => {
    clearTimeout(controlJumpSettle);
    controlJumpSettle = setTimeout(() => {
      if (!controlJump || !sectionLinks[0]?.isConnected) return;
      controlJump.moving = false;
      // A jump ends on its section or at the foot of the page. Anywhere else,
      // the reader scrolled away before it was done.
      if (jumpOnLine() || atFoot()) return;
      // Unless what the page was still loading came in below the section, which
      // leaves it short of the line: it lands again.
      const target = $(`control-group-${controlJump.section}`);
      if (isHeld(target)) return jumpTo(controlJump.section, target, 'auto');
      controlJump = null;
      syncCurrentSection();
    }, 150);
  };
  // Let a quick read lay out the chart and its following cards together.
  // A slow read never blocks a jump or keeps the controls waiting for it.
  const showCards = () => {
    if (!cards.hidden || !page.isConnected) return;
    cards.hidden = false;
    if (!controlJump) c.scrollTop = scrollTop;
    syncCurrentSection();
  };
  if (cards.hidden) setTimeout(showCards, controlWaterfall.showBy - performance.now());
  const jumpTo = (section, target, behavior) => {
    if (section !== 'waterfall') showCards();
    controlJump = { run: id, section, moving: true };
    settleJump();
    setCurrentSection(section);
    // Don't start a smooth scroll toward a position the chart can change
    // mid-flight. Chromium can apply another frame even after a second jump.
    const waiting = page.querySelector('[data-wf-body][aria-busy="true"]');
    target.scrollIntoView({ block: 'start', behavior: waiting ? 'auto' : behavior });
  };
  // A page opened afresh starts at its top with the drop-down closed; only a
  // poll's redraw keeps the jump and the open list it had.
  if (c.querySelector('.control-center').hasAttribute('data-fresh')) {
    controlJump = null;
    if (controlMenuOpen === id) setMenuOpen(false);
  }
  sectionLinks.forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    const section = link.dataset.controlSectionLink;
    const target = openControlSection(section);
    if (!target) return;
    setMenuOpen(false);
    jumpTo(section, target, reducedMotion() ? 'auto' : 'smooth');
    (target.querySelector(':scope > fieldset > legend [tabindex="-1"]') || target).focus({ preventScroll: true });
    // A page that shows whole has nowhere to scroll, so the outline is what
    // says where the key went.
    showSpotlight(target);
  }));
  // The page is redrawn on every poll, so the listener is replaced with it.
  // #content outlives this page and scrolls for every other tab too.
  controlScrollWatch?.abort();
  controlScrollWatch = new AbortController();
  c.addEventListener('scroll', () => {
    if (!sectionLinks[0]?.isConnected) return;
    if (page.style.minHeight) holdHeight();
    if (controlJump?.moving) return settleJump();
    if (controlJump && !jumpOnLine()) controlJump = null;
    syncCurrentSection();
  }, { passive: true, signal: controlScrollWatch.signal });
  jumpButton?.addEventListener('click', () => setMenuOpen(!jump.hasAttribute('data-open')));
  document.addEventListener('keydown', event => {
    // Only while the list shows: beside a wide page the menu has no drop-down.
    if (event.key !== 'Escape' || !jump?.isConnected || !jump.hasAttribute('data-open') || !jumpButton.offsetWidth) return;
    // Escape closes only the list, not the panel or page around it.
    event.preventDefault();
    event.stopPropagation();
    setMenuOpen(false);
    jumpButton.focus();
  }, { capture: true, signal: controlScrollWatch.signal });
  document.addEventListener('pointerdown', event => {
    if (jump?.isConnected && jump.hasAttribute('data-open') && !jump.contains(event.target)) setMenuOpen(false);
  }, { signal: controlScrollWatch.signal });
  if (groups.length) syncCurrentSection();
  // Lands on the section another page asked for. The waterfall above it is
  // still loading then, so it is held in view until the page has settled.
  const asked = controlRequest?.run === id ? controlRequest.section : heldSection;
  controlRequest = null;
  const askedTarget = asked && openControlSection(asked);
  const place = node => jumpTo(asked, node, 'auto');
  if (askedTarget) {
    place(askedTarget);
    if (asked !== heldSection) showSpotlight(askedTarget);
    holdInView(askedTarget, { scroller: c, watch: [page], place });
  } else if (controlJump?.moving) settleJump();
  // the copy cells are <orc-copy-button>: clipboard write, outcome label and
  // announcement all belong to the element now.
  const cachedDecisions = controlDecisionsCache.get(run.id)?.state;
  // decisions.md keeps appending while the run works, so a loaded entry is
  // refreshed on every visit — only an in-flight load is left alone.
  if (cachedDecisions !== 'loading') loadControlDecisions(run);
  c.querySelectorAll('[data-session-action]').forEach(button => button.onclick = () => {
    postSessionAction(id, button.dataset.sessionAction, button);
  });
  c.querySelectorAll('[data-script-id]').forEach(button => button.onclick = async () => {
    const script = (meta.projectScripts || []).find(s => s.id === button.dataset.scriptId);
    if (!script) return;
    button.disabled = true;
    setControlStatus('control-scripts-status', `Running ${script.name}…`);
    const result = await postProjectScript(id, script);
    button.disabled = false;
    setControlStatus('control-scripts-status', result.ok ? `${script.name} started in a new terminal tab.` : result.error, result.ok ? 'ok' : 'error');
  });
  c.querySelectorAll('[data-worktree-action]').forEach(button => button.onclick = () => {
    const action = button.dataset.worktreeAction;
    if (action === 'cleanup') return openWorktreeCleanup(id);
    button.disabled = true;
    postWorktreeAction(id, action, `${action === 'start' ? 'Starting' : 'Stopping'} worktree app…`);
  });
  c.querySelector('[data-control-fork]')?.addEventListener('click', () => forkIntoComposer(id));
  c.querySelectorAll('input[name="run-status"]').forEach(input => input.onchange = async () => {
    setControlStatus('control-status-result', 'Updating…');
    if (await patchRun(id, { status: input.value })) {
      applyStatusPatch(meta, input.value);
      setControlStatus('control-status-result', `Status set to ${input.value}.`, 'ok'); renderList();
    } else setControlStatus('control-status-result', 'Could not update status. Try again.', 'error');
  });
  c.querySelector('[data-control-cancel]')?.addEventListener('click', () => openCancel(id));
  c.querySelector('[data-control-delete]')?.addEventListener('click', () => deleteRun(id));
  c.querySelectorAll('[data-link-remove]').forEach(button => button.onclick = () =>
    postLinkRemove(id, button.dataset.linkType, button.dataset.linkTarget, button));
  c.querySelector('[data-control-link-add]')?.addEventListener('click', () => {
    if (typeof window.orcOpenLinkRunPalette === 'function') window.orcOpenLinkRunPalette();
  });
  fillControlTickets(run);
  // A late answer or a growing live chart must not push the controls out
  // from under the reader. Use their current position, never saved scroll.
  return draw => {
    if (cards.hidden) {
      draw();
      return showCards();
    }
    const before = cards.getBoundingClientRect().top;
    const readingCards = before <= jumpLine() || cards.contains(document.activeElement);
    const hadChart = page.querySelector('.wf-chart');
    draw();
    const delta = cards.getBoundingClientRect().top - before;
    if (!delta) return;
    if (controlJump?.run === id) {
      if (controlJump.section === 'waterfall') return;
      const target = $(`control-group-${controlJump.section}`);
      if (target && (isHeld(target) || controlJump.moving || !jumpOnLine())) return jumpTo(controlJump.section, target, 'auto');
    }
    if (!readingCards && (hadChart || !page.querySelector('.wf-chart'))) return;
    // A short page may have ended inside the viewport. Keep just that
    // existing space below the cards; holdHeight gives it back on scroll.
    if (c.scrollTop + delta > c.scrollHeight - c.clientHeight) {
      page.style.minHeight = `${c.getBoundingClientRect().bottom - page.getBoundingClientRect().top + delta}px`;
    }
    c.scrollTop += delta;
  };
}

// Opens the row a section is, with no motion so its place can be measured.
function openControlSection(section) {
  const target = $(`control-group-${section}`);
  if (target?.matches('[data-control-fold]') && !target.open) {
    target.toggleAttribute('no-motion', true);
    target.open = true;
    target.toggleAttribute('no-motion', false);
  }
  return target;
}

async function postLinkRemove(id, type, targetRunId, button) {
  button.disabled = true;
  setControlStatus('control-links-status', 'Removing link…');
  const result = await postLinkAction(id, { op: 'remove', type, targetRunId });
  if (!result.ok) {
    button.disabled = false;
    return setControlStatus('control-links-status', result.error, 'error');
  }
  announce('Link removed.');
  await controlRefresh(id, 'control-group-links');
}

const SCRIPT_ICON_PATHS = {
  play: '<path d="M231.36,116.19,87.28,28.06a14,14,0,0,0-14.18-.27A13.69,13.69,0,0,0,66,39.87V216.13a13.69,13.69,0,0,0,7.1,12.08,14,14,0,0,0,14.18-.27l144.08-88.13a13.82,13.82,0,0,0,0-23.62Zm-6.26,13.38L81,217.7a2,2,0,0,1-2.06,0,1.78,1.78,0,0,1-1-1.61V39.87a1.78,1.78,0,0,1,1-1.61A2.06,2.06,0,0,1,80,38a2,2,0,0,1,1,.31L225.1,126.43a1.82,1.82,0,0,1,0,3.14Z"/>',
  test: '<path d="M220,200.8,158,97.48V38h10a6,6,0,0,0,0-12H88a6,6,0,0,0,0,12H98V97.48L36,200.8A14,14,0,0,0,48,222H208a14,14,0,0,0,12-21.2ZM109.15,102.23a6,6,0,0,0,.85-3.09V38h36V99.14a6,6,0,0,0,.85,3.09l39.65,66.08c-12.41,3.16-30.86,3-55.79-9.66-16.94-8.58-33-12.8-47.83-12.64ZM209.72,209a2,2,0,0,1-1.74,1H48a2,2,0,0,1-1.71-3l29-48.41c14.89-2.08,31.68,1.55,49.94,10.79C144,178.8,159.67,182,172.42,182A67.89,67.89,0,0,0,192.89,179l16.8,28A2,2,0,0,1,209.72,209Z"/>',
  lint: '<path d="M222,128a6,6,0,0,1-6,6H128a6,6,0,0,1,0-12h88A6,6,0,0,1,222,128ZM128,70h88a6,6,0,0,0,0-12H128a6,6,0,0,0,0,12Zm88,116H128a6,6,0,0,0,0,12h88a6,6,0,0,0,0-12ZM83.76,43.76,56,71.51,44.24,59.76a6,6,0,0,0-8.48,8.48l16,16a6,6,0,0,0,8.48,0l32-32a6,6,0,0,0-8.48-8.48Zm0,64L56,135.51,44.24,123.76a6,6,0,1,0-8.48,8.48l16,16a6,6,0,0,0,8.48,0l32-32a6,6,0,0,0-8.48-8.48Zm0,64L56,199.51,44.24,187.76a6,6,0,0,0-8.48,8.48l16,16a6,6,0,0,0,8.48,0l32-32a6,6,0,0,0-8.48-8.48Z"/>',
  configure: '<path d="M224.91,69.75a6,6,0,0,0-9.63-2.16l-41.07,37.9L154.7,101.3l-4.19-19.51,37.9-41.07a6,6,0,0,0-2.16-9.63,70,70,0,0,0-89.77,94.39l-61.39,53c-.11.09-.21.19-.32.3A30,30,0,0,0,77.2,221.23c.11-.11.21-.21.3-.32l53-61.39a70,70,0,0,0,94.39-89.77ZM160,154a58,58,0,0,1-28-7.22,6,6,0,0,0-7.45,1.33L68.57,212.88a18,18,0,0,1-25.45-25.45l64.76-55.94A6,6,0,0,0,109.2,124a58,58,0,0,1,64-84.53L139.58,75.93a6,6,0,0,0-1.45,5.33l5.65,26.35a6,6,0,0,0,4.61,4.61l26.35,5.65a6,6,0,0,0,5.33-1.45L216.49,82.8A58.06,58.06,0,0,1,160,154Z"/>',
  build: '<path d="M249.92,113.4,182.47,45.49a94.12,94.12,0,0,0-133,.06L35.68,59.78a6,6,0,0,0,8.63,8.35L58,54A82,82,0,0,1,78.55,39l49,49L30.09,185.4a14,14,0,0,0,0,19.81L50.78,225.9a14,14,0,0,0,19.8,0L168,128.46l33.42,33.42a14,14,0,0,0,19.8,0l28.68-28.69A14,14,0,0,0,249.92,113.4ZM62.1,217.41a2,2,0,0,1-2.83,0L38.58,196.72a2,2,0,0,1,0-2.83L108,124.46,131.51,148ZM163.76,115.73,140,139.49,116.48,116l23.76-23.76a6,6,0,0,0,0-8.49L90.54,34A82.07,82.07,0,0,1,174,54l45.62,45.93L188,131.49l-15.76-15.76A6,6,0,0,0,163.76,115.73Zm77.66,9-28.69,28.7a2,2,0,0,1-2.83,0L196.49,140l31.56-31.57,13.37,13.46A2,2,0,0,1,241.42,124.7Z"/>',
  debug: '<path d="M146,92a10,10,0,1,1,10,10A10,10,0,0,1,146,92ZM100,82a10,10,0,1,0,10,10A10,10,0,0,0,100,82Zm146,46a6,6,0,0,1-6,6H214v10a85.88,85.88,0,0,1-3.45,24.08L234.4,178.5a6,6,0,0,1-4.8,11l-23.23-10.15a86,86,0,0,1-156.74,0L26.4,189.5a6,6,0,1,1-4.8-11l23.85-10.42A85.88,85.88,0,0,1,42,144V134H16a6,6,0,0,1,0-12H42V112a85.88,85.88,0,0,1,3.45-24.08L21.6,77.5a6,6,0,0,1,4.8-11L49.63,76.65a86,86,0,0,1,156.74,0L229.6,66.5a6,6,0,1,1,4.8,11L210.55,87.92A85.88,85.88,0,0,1,214,112v10h26A6,6,0,0,1,246,128ZM54,122H202V112a74,74,0,0,0-148,0Zm68,95.74V134H54v10A74.09,74.09,0,0,0,122,217.74ZM202,134H134v83.74A74.09,74.09,0,0,0,202,144Z"/>',
};

// The project's configured scripts[], or nothing for a project with none.
export function scriptsRowHtml(meta, readOnly) {
  const scripts = Array.isArray(meta.projectScripts) ? meta.projectScripts : [];
  if (!scripts.length) return '';
  const buttons = scripts.map(script => `<orc-button data-script-id="${esc(script.id)}" title="${esc(script.command)}" ${readOnly ? 'disabled' : ''} variant="ghost" size="compact"><svg class="control-script-icon" width="14" height="14" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true">${SCRIPT_ICON_PATHS[script.icon] || SCRIPT_ICON_PATHS.play}</svg>${esc(script.name)}</orc-button>`).join('');
  return `<div class="control-actions control-scripts" role="group" aria-label="Project scripts">${buttons}</div>
      <p id="control-scripts-status" class="control-status-line" aria-live="polite"></p>`;
}
