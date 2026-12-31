import '/js/model-picker.js';
import { mountPlanBuilds } from '/js/plan-builds.js';
import { launchPresets, subscribeLaunchPresets } from '/js/launch-presets.js';
import { knownLaunchModel } from '/js/launch-selection.js';
import { effortLabel } from '/js/launch-options.js';
import { LAPTOP_ICON, launchLaptops, openLaptop } from '/js/linked-runs.js';
import { launchCatalogState, refreshLaunchCatalogs } from '/js/launch-picker.js';
import { clock, escapeHtml as esc, recordingTitle, since } from './clock.js';

const SELF_COMPUTER = 'self';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const isUnclearItem = it => Boolean(it?.unclear && !it.selected && !it.withdrawn);
const isItemLocked = (it, groups) => !isUnclearItem(it) && Boolean(groups.get(it.groupKey)?.locked);
const caret = open => `<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="${open ? 'M4 6l4 4 4-4' : 'M6 4l4 4-4 4'}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
const button = (attrs, label, primary = false, disabled = false) =>
  `<orc-button size="compact" variant="${primary ? 'primary' : 'secondary'}" ${attrs}${disabled ? ' disabled' : ''}>${label}</orc-button>`;

const DONE_STATUSES = new Set(['complete', 'completed', 'merged', 'done', 'shipped']);
const FAIL_STATUSES = new Set(['failed', 'cancelled', 'error']);
const SHIP_PHASES = new Set(['ship', 'ship-review']);
const STATUS_LABELS = { done: 'Finished', ship: 'At Ship', running: 'Running', failed: 'Failed', planning: 'Planning', 'plan-ready': 'Plan ready' };
const chipCheck = '<svg class="fr-status-icon" width="12" height="12" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const cross = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const rowCheck = '<span class="fr-acc-check" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.75" stroke-width="1.2"/><path d="M5 8.2l2 2 4-4.2" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span>';

function launchKind(row) {
  if (!row || row.state === 'failed' || row.state === 'waiting' || row.state === 'launching') return null;
  if (row.isPlan && Array.isArray(row.builds) && row.builds.length) {
    if (row.builds.every(b => FAIL_STATUSES.has(b.status))) return 'failed';
    if (row.builds.every(b => DONE_STATUSES.has(b.status))) return 'done';
    if (row.builds.some(b => SHIP_PHASES.has(b.phase))) return 'ship';
    return 'running';
  }
  if (FAIL_STATUSES.has(row.runStatus)) return 'failed';
  if (row.isPlan) return row.planReady ? 'plan-ready' : 'planning';
  if (DONE_STATUSES.has(row.runStatus)) return 'done';
  if (SHIP_PHASES.has(row.runPhase)) return 'ship';
  return 'running';
}

function normalizeComputerId(id) {
  return typeof id === 'string' && id && id !== SELF_COMPUTER ? id : SELF_COMPUTER;
}

function availableComputers(fallback = []) {
  const fallbackList = (fallback || []).map(item => ({
    id: item.current ? SELF_COMPUTER : item.id,
    rawId: item.id,
    name: item.name || (item.current ? 'This computer' : item.id),
    current: Boolean(item.current),
    asleep: item.online === false,
  }));
  // In a switched peer window, /api/link reflects the viewer laptop while
  // /api/feedback-recording/options reflects the recording's own computer.
  if (window.ORC_LINK_VIEW) return fallbackList;
  if (launchLaptops.length) {
    return launchLaptops.map(item => ({
      id: item.current ? SELF_COMPUTER : item.id,
      rawId: item.id,
      name: item.name || (item.current ? 'This computer' : item.id),
      current: Boolean(item.current),
      asleep: Boolean(item.asleep),
    }));
  }
  return fallbackList;
}

function computerDisplayName(id, computers, fallbackName = '') {
  const norm = normalizeComputerId(id);
  const match = computers.find(c => (norm === SELF_COMPUTER ? c.current || c.id === SELF_COMPUTER : c.id === norm));
  return match?.name || fallbackName || (norm === SELF_COMPUTER ? 'This computer' : norm);
}

function showComputerPicker(review, computers) {
  if (computers.length >= 2) return true;
  if (normalizeComputerId(review?.defaultComputer) !== SELF_COMPUTER) return true;
  return Boolean((review?.items || []).some(it => normalizeComputerId(it.computer) !== SELF_COMPUTER));
}

function computerProjectWarning(computerId, review, projects, computers) {
  const norm = normalizeComputerId(computerId);
  if (norm === SELF_COMPUTER) return '';
  const computer = computers.find(c => c.id === norm);
  if (!computer) return 'This computer is no longer linked. Choose another computer.';
  if (computer.asleep) return `${computer.name} is asleep. Runs can’t start there until it wakes up.`;
  const project = (projects || []).find(p => p.path === review?.project);
  if (!project || !project.launchKey) return '';
  const catalog = launchCatalogState(computer.rawId || computer.id);
  if (!catalog?.rows || catalog.offline) return '';
  const matches = catalog.rows.filter(row => (typeof row === 'string' ? row === project.launchKey : row?.launchKey === project.launchKey));
  if (!matches.length) return `${project.name} isn’t configured on ${computer.name}.`;
  return matches.length > 1 ? `${computer.name} has multiple checkouts of ${project.name}.` : '';
}

function computerOptionsHtml(selectedId, computers) {
  const selected = normalizeComputerId(selectedId);
  const current = computers.find(c => c.current || c.id === SELF_COMPUTER);
  const peers = computers.filter(c => !c.current && c.id !== SELF_COMPUTER);
  const options = [
    `<option value="${SELF_COMPUTER}"${selected === SELF_COMPUTER ? ' selected' : ''}>${esc(current?.name || 'This computer')}</option>`,
    ...peers.map(peer => {
      const suffix = peer.asleep ? ' · Asleep' : '';
      return `<option value="${esc(peer.id)}"${selected === peer.id ? ' selected' : ''}>${esc(peer.name + suffix)}</option>`;
    }),
  ];
  if (selected !== SELF_COMPUTER && !peers.some(peer => peer.id === selected)) {
    options.push(`<option value="${esc(selected)}" selected>Unavailable computer</option>`);
  }
  return options.join('');
}

function defaultStartMode(review) {
  return review?.defaultStartMode === 'plan' ? 'plan' : 'build';
}

function queueModeOn(review) {
  return defaultStartMode(review) === 'plan' && review?.queueMode === true;
}

function eligibleQueuePlans(groups) {
  return [...groups.values()].filter(group => group.count > 0 && !group.locked && group.startMode === 'plan');
}

function presetFor(choice) {
  const id = choice?.orchestrationPreset;
  if (!id || id === 'automatic') return null;
  return launchPresets().find(p => p.id === id && !p.sleeping) || null;
}

function modelTitle(agent, model) {
  return knownLaunchModel(agent, model)?.[1] || model || '';
}

function plannerFor(choice) {
  const planner = presetFor(choice)?.planner;
  if (!planner?.model) return null;
  return planner.name || modelTitle(planner.agent, planner.model);
}

function launchNameText(choice) {
  const { agent, model, effort } = choice;
  return [modelTitle(agent, model), effort && effortLabel(effort)].filter(Boolean).join(' ');
}

function startButtonText(group, computers = []) {
  const verb = group.after ? 'Queue' : 'Start';
  const onComputer = group.computer && group.computer !== SELF_COMPUTER
    ? ` on ${computerDisplayName(group.computer, computers)}`
    : '';
  if (group.startMode === 'plan') {
    const planner = plannerFor(group.choice);
    const who = planner || launchNameText(group.choice);
    return `${verb} plan with ${who}${onComputer}`;
  }
  return `${verb} with ${launchNameText(group.choice)}${onComputer}`;
}

function roleSummary(choice, mode) {
  const builder = modelTitle(choice?.agent, choice?.model);
  if (!builder) return '';
  if (mode === 'plan') {
    const planner = plannerFor(choice);
    if (planner) return `${planner} plans. ${builder} builds after Start work.`;
    return `${builder} plans, then builds after Start work.`;
  }
  return `${builder} builds directly, skipping planning.`;
}

function startModeControlHtml(value, key = '') {
  const label = key ? 'Start this run with' : 'Start with';
  return `<span class="fr-launch-label">Start with</span>
    <orc-segmented class="fr-start-mode" data-start-mode="${esc(key)}" label="${label}" value="${esc(value)}">
      <button type="button" value="plan">Plan</button>
      <button type="button" value="build">Build</button>
    </orc-segmented>`;
}

function status(group, computers) {
  const row = group.row;
  if (!row) return '';
  const computer = normalizeComputerId(row.computer);
  const remote = computer !== SELF_COMPUTER;
  const cname = remote ? computerDisplayName(computer, computers, row.computerName) : '';
  if (row.state === 'failed') return `<span class="feedback-error">Failed · ${esc(row.error)}</span>`;
  if (row.state === 'queued') {
    const pos = Number.isInteger(row.queuePosition) && row.queuePosition > 0 ? ` · #${row.queuePosition}` : '';
    const waitDetail = row.waitingReason
      ? ` · ${esc(row.waitingReason)}`
      : row.dependNames?.length
        ? ` · waiting on ${esc(row.dependNames.join(', '))} to reach Ship`
        : '';
    const computerChip = remote
      ? ` <span class="fr-run-computer">${LAPTOP_ICON}<span translate="no">${esc(cname)}</span></span>`
      : '';
    return `<strong class="fr-status fr-status-queued"><span class="fr-status-dot" aria-hidden="true"></span>Queued${pos}</strong>${waitDetail}${computerChip}`;
  }
  if (row.state === 'waiting') {
    if (row.waitingReason) return esc(row.waitingReason);
    return `Waiting on ${esc(row.dependNames.join(', '))} to reach Ship${remote ? ` · on ${esc(cname)}` : ''}`;
  }
  if (row.state === 'launching') return remote ? `Starting on ${esc(cname)}…` : 'Starting…';
  const kind = group.launchKind;
  const count = group.includedIds.size;
  const label = row.computerOffline
    ? `${cname} · Asleep`
    : (count > 1 ? `${STATUS_LABELS[kind]} · ${count} changes` : STATUS_LABELS[kind]);
  const glyph = kind === 'done' && !row.computerOffline ? chipCheck : '<span class="fr-status-dot" aria-hidden="true"></span>';
  const computerChip = remote && !row.computerOffline
    ? ` <span class="fr-run-computer">${LAPTOP_ICON}<span translate="no">${esc(cname)}</span></span>`
    : '';
  const openLink = remote
    ? `<a href="#${esc(row.runId)}" data-open-remote-run="${esc(row.runId)}" data-remote-computer="${esc(computer)}">Open run</a>`
    : `<a href="#${esc(row.runId)}">Open run</a>`;
  const buildLink = !remote && row.isPlan && Array.isArray(row.builds) && row.builds.length === 1
    ? ` <a href="#${esc(row.builds[0].runId)}">Open build</a>`
    : '';
  return `<strong class="fr-status fr-status-${kind}">${glyph}${esc(label)}</strong>${computerChip} ${openLink}${buildLink}`;
}

// Keep skipped rows in their original group position so skipping never hides Undo skip.
function proposal(review) {
  const groups = new Map(), unclear = [], withdrawn = [];
  const rows = new Map(review.launches.map(row => [row.groupKey, row]));
  const plans = new Map((review.groups || []).map(group => [group.key, group]));
  for (const item of review.items) {
    if (item.withdrawn) withdrawn.push(item);
    else if (item.unclear && !item.selected) unclear.push(item);
    else {
      const key = item.groupKey;
      if (!groups.has(key)) {
        const row = rows.get(key);
        const locked = Boolean(row && row.state !== 'failed');
        const plan = plans.get(key);
        groups.set(key, { key, title: item.group, items: [], row, locked,
          after: (locked ? row.dependNames : plan?.dependNames)?.join(', ') || '' });
      }
      groups.get(key).items.push(item);
    }
  }
  const defaultComputer = normalizeComputerId(review.defaultComputer);
  const fallbackMode = defaultStartMode(review);
  for (const group of groups.values()) {
    group.count = group.items.filter(it => it.selected).length;
    group.override = group.items.find(it => it.selected && it.launch)?.launch || group.items.find(it => it.launch)?.launch;
    group.modeOverride = group.items.find(it => it.selected && it.startMode)?.startMode || group.items.find(it => it.startMode)?.startMode || null;
    group.computerOverride = group.items.find(it => it.selected && it.computer)?.computer || group.items.find(it => it.computer)?.computer || null;
    group.hasOverride = Boolean(group.override || group.modeOverride || group.computerOverride);
    group.choice = (group.locked && group.row.launch) || plans.get(group.key)?.launch || group.override || review.defaultLaunch;
    group.computer = normalizeComputerId((group.locked && group.row?.computer) || plans.get(group.key)?.computer || group.computerOverride || defaultComputer);
    group.startMode = (group.locked && group.row.startMode) || plans.get(group.key)?.startMode || group.modeOverride || fallbackMode;
    group.launchKind = launchKind(group.row);
    group.includedIds = Array.isArray(group.row?.itemIds) && group.row.itemIds.length
      ? new Set(group.row.itemIds)
      : new Set(group.items.filter(it => it.selected).map(it => it.id));
  }
  const selected = [...groups.values()].filter(g => g.count);
  const editable = review.items.filter(it => !it.withdrawn && !isItemLocked(it, groups));
  return { groups, selected, editable, unclear, withdrawn };
}

export function reviewState() {
  return { expanded: null, message: '', chatError: '', withdrawn: false, editor: null, pending: '', error: '',
    saving: Promise.resolve() };
}

// A project can't change once one of the chosen runs has started.
export function projectLocked(review) {
  return proposal(review).selected.some(group => group.locked);
}

function noteFormHtml(editor, placement, error = '') {
  const editing = editor.index != null;
  const heading = editing
    ? `Editing note ${editor.index + 1} on ${editor.label}`
    : `Note on ${editor.label}`;
  const cls = placement === 'tray' ? 'fr-inline-note fr-inline-note-tray' : 'fr-inline-note';
  return `<form class="${cls}" data-note-form data-note-anchor="${esc(editor.anchor)}">
    <label for="fr-note">${esc(heading)}</label>
    <textarea id="fr-note" required maxlength="4000" rows="2" placeholder="Write a note…">${esc(editor.text)}</textarea>
    ${placement !== 'tray' && error ? `<p role="alert" class="feedback-error">${esc(error)}</p>` : ''}
    <div class="fr-inline-note-actions">
      ${editing ? '<button type="button" class="fr-inline-remove" data-remove-editing>Remove</button>' : ''}
      <button type="button" class="fr-inline-cancel" data-cancel>Cancel</button>
      ${button('data-save', 'Save note', true)}
    </div>
  </form>`;
}

function runsBar(review, groups, selected, withdrawn, { computers, projects, showComputers, disable }) {
  const started = selected.filter(group => group.row?.runId).length;
  const queued = selected.filter(group => group.row?.state === 'queued').length;
  const total = new Set([...groups.keys(), ...withdrawn.map(item => item.groupKey)]).size;
  const skipped = total - selected.length;
  const counts = [
    selected.length ? `${started} of ${plural(selected.length, 'run')} started` : 'No runs chosen',
    queued ? `${queued} queued` : '',
    skipped ? `${skipped} skipped` : '',
  ].filter(Boolean).join(' · ');
  const mode = defaultStartMode(review);
  const queueMode = mode === 'plan' && review.queueMode === true;
  const queuePlans = queueMode ? eligibleQueuePlans(groups) : [];
  const summary = roleSummary(review.defaultLaunch, mode);
  const defaultComputer = normalizeComputerId(review.defaultComputer);
  const warning = showComputers ? computerProjectWarning(defaultComputer, review, projects, computers) : '';
  const queueControls = mode === 'plan'
    ? `<label class="fr-queue-toggle"><input type="checkbox" data-queue-mode${queueMode ? ' checked' : ''}><span>Queue mode</span></label>${queueMode
        ? button('class="fr-queue-add" data-queue-all', `Add to queue (${queuePlans.length})`, true, disable || !queuePlans.length)
        : ''}`
    : '';
  return `<div class="fr-runs-bar">
    <div class="fr-runs-head">
      <p class="fr-counts" role="status">${counts}</p>
      <p class="fr-launch-caption" data-role-summary="">${esc(summary)}</p>
    </div>
    <div class="fr-launch">
      <span class="sr-only" id="fr-default-heading">Start runs with</span>
      ${startModeControlHtml(mode)}
      <div data-picker=""></div>
      ${queueControls}
    </div>
    ${warning ? `<p class="fr-computer-note" role="status">${esc(warning)}</p>` : ''}
  </div>`;
}

function chatReply(entry, items) {
  const links = new Map();
  for (const id of entry.changed || []) {
    const item = items.get(id);
    if (item && !links.has(item.groupKey)) links.set(item.groupKey, item);
  }
  const buttonFor = item => `<button type="button" data-jump="item-${esc(item.id)}">${esc(item.group)}</button>`;
  let start = 0, html = '';
  const missing = [];
  const ordered = [...links.values()].sort((a, b) => entry.reply.indexOf(a.group) - entry.reply.indexOf(b.group));
  for (const item of ordered) {
    const index = entry.reply.indexOf(item.group, start);
    if (index < 0) missing.push(buttonFor(item));
    else {
      html += esc(entry.reply.slice(start, index)) + buttonFor(item);
      start = index + item.group.length;
    }
  }
  return html + esc(entry.reply.slice(start)) + (missing.length ? '<br>' + missing.join(' · ') : '');
}

// Plan chat and each revision of the notes, oldest first. Older chat entries
// carry no time, so they keep their place before the first timed entry.
function timeline(review) {
  const entries = [
    ...(review.chat || []).map(entry => ({ at: entry.at || '', chat: entry })),
    ...(review.revisions || []).map(rev => ({ at: rev.at || '', revision: rev })),
  ];
  return entries.map((entry, i) => [entry, i])
    .sort(([a, i], [b, j]) => (a.at && b.at ? a.at.localeCompare(b.at) : 0) || i - j)
    .map(([entry]) => entry);
}

function noteLabel(note, review) {
  if (note.label) return note.label;
  const [kind, key] = [note.target.slice(0, note.target.indexOf(':')), note.target.slice(note.target.indexOf(':') + 1)];
  if (kind === 'group') return review.items.find(it => it.groupKey === key)?.group || 'Group';
  if (kind === 'item') return review.items.find(it => it.id === key)?.title || 'Request';
  return 'Whole recording';
}

function chatHtml(review, state) {
  const items = new Map(review.items.map(it => [it.id, it]));
  const notes = review.notes || [];
  const { editor, pending } = state;
  const sending = pending === 'plan-chat' || pending === 'revise';
  const bubbles = timeline(review).map(({ chat, revision }) => (chat
    ? `<div class="fr-thread"><p class="fr-msg-you">${esc(chat.message)}</p>
        <p class="fr-msg-orc">${chatReply(chat, items)}</p></div>`
    : `<div class="fr-thread"><div class="fr-msg-you">${revision.notes.map(n =>
        `<p><strong>Note on ${esc(n.label || 'the plan')}</strong> ${esc(n.text)}</p>`).join('')}</div>
        <div class="fr-msg-orc">${revision.notes.map(n => `<p>${esc(n.reply)}</p>`).join('')}</div></div>`)).join('');
  const attached = notes.map((n, i) => (editor?.anchor === 'tray' && editor.index === i
    ? noteFormHtml(editor, 'tray')
    : `<div class="fr-attached" id="fr-draft-${i}">
      <button type="button" class="fr-attached-text" data-edit="${i}" aria-label="Edit note ${i + 1}"><strong>Note on ${esc(noteLabel(n, review))}</strong> ${esc(n.text)}</button>
      <button type="button" class="fr-attached-remove" data-remove="${i}" ${editor || pending ? 'disabled' : ''} aria-label="Remove note ${i + 1}">${cross}</button>
    </div>`)).join('');
  const label = sending ? 'Sending…' : notes.length ? `Send with ${plural(notes.length, 'note')}` : 'Send';
  const hint = notes.length
    ? (notes.length === 1 ? 'Your note goes with the next message.' : 'Your notes go with the next message.')
    : 'Ask a question, or describe a change to the runs.';
  return `<section class="fr-chat" id="fr-notes" aria-label="Plan chat">
    ${bubbles ? `<div class="fr-messages" role="log" aria-label="Plan chat messages">${bubbles}</div>` : ''}
    <div class="feedback-composer fr-composer" role="group" aria-label="Message Orc" data-plan-chat>
      ${attached}
      <textarea aria-label="Message Orc about this plan" rows="1" maxlength="4000"
        placeholder="Ask a question or describe a change…">${esc(state.message)}</textarea>
      ${state.chatError ? `<p class="feedback-error" role="alert">${esc(state.chatError)}</p>` : ''}
      ${state.error && editor?.anchor === 'tray' ? `<p role="alert" class="feedback-error">${esc(state.error)}</p>` : ''}
      <div class="fr-composer-foot">
        <span class="fr-composer-hint">${hint}</span>
        ${button('data-send', label, true, !!pending || !!editor)}
      </div>
    </div>
  </section>`;
}

function buildItemBodyHtml(it, { group, locked, hasMedia, hasVideo, mediaHtml, busy, disable, editor, error, computers, projects, showComputers, review }) {
  const id = esc(it.id);
  const target = 'item:' + it.id;
  const excerpts = it.excerpts || [];
  const firstTime = excerpts[0]?.start;
  const isUnclear = Boolean(it.unclear && !it.selected);
  const clipBlock = hasMedia ? `<div class="fr-part">
    <div class="fr-part-head">
      <span class="fr-part-label">Clip</span>
      ${hasVideo && firstTime != null ? `<button type="button" data-still="${firstTime}">Screenshot</button>` : ''}
    </div>
    <div class="fr-clip-slot">${mediaHtml ? `<div class="feedback-player">${mediaHtml}</div>` : ''}</div>
  </div>` : '';
  const textBlock = excerpts.length ? `<div class="fr-part">
    <span class="fr-part-label">Text</span>
    <div class="fr-text-box">
      ${excerpts.map(ex => `<div class="fr-quote">
        ${hasMedia ? `<button type="button" data-clip="${ex.start}" data-end="${ex.end}" aria-label="Play clip at ${clock(ex.start)}">${clock(ex.start)}</button>` : `<time>${clock(ex.start)}</time>`}
        <span>“${esc(ex.text)}”</span>
        ${hasVideo && excerpts.length > 1 ? `<button type="button" data-still="${ex.start}">Screenshot</button>` : ''}
      </div>`).join('')}
    </div>
  </div>` : '';
  const requestBlock = `<label class="feedback-field-block fr-part">
    <span class="fr-part-label">Request</span>
    <textarea data-feedback-edit-prompt="${id}" rows="3" maxlength="4000" ${locked ? 'readonly' : ''}>${esc(it.prompt)}</textarea>
  </label>`;
  const groupWarning = !locked && showComputers && group && group.items.includes(it) && it.selected
    && group.computer !== normalizeComputerId(review?.defaultComputer)
    ? computerProjectWarning(group.computer, review, projects, computers)
    : '';
  const footer = locked ? '' : `<div class="fr-item-foot">
    <div class="fr-foot-left">
      ${group && group.items.includes(it) && it.selected ? `<div class="fr-group-override">
        ${startModeControlHtml(group.startMode, group.key)}
        <div data-picker="${esc(group.key)}"></div>
        <div class="fr-group-override-meta">
          <p class="fr-launch-caption" data-role-summary="${esc(group.key)}">${esc(roleSummary(group.choice, group.startMode))}</p>
          ${group.hasOverride ? `<button type="button" class="fr-use-default" data-feedback-use-default="${esc(group.key)}">Use default</button>` : ''}
        </div>
      </div>` : ''}
    </div>
    <div class="fr-foot-right">
      <button type="button" data-add="${esc(target)}">+ Note</button>
      ${isUnclear
        ? `${button(`data-skip="${id}"`, 'Skip it', false, busy)}${button(`data-include="${id}"`, 'Include in runs', true, disable)}`
        : it.selected
          ? button(`data-skip="${id}"`, 'Skip it', false, busy)
          : button(`data-unskip="${id}"`, 'Undo skip', false, busy)}
    </div>
  </div>${groupWarning ? `<p class="fr-computer-note" role="status">${esc(groupWarning)}</p>` : ''}`;
  const inlineNote = editor?.anchor === 'item-foot' && editor.target === target
    ? noteFormHtml(editor, 'item-foot', error)
    : '';
  return `${isUnclear ? `<div class="fr-unclear">Unclear — ${esc(it.unclearReason || 'check before starting')}</div>` : ''}
    ${clipBlock}${textBlock}${requestBlock}${footer}${inlineNote}`;
}

export function reviewHtml(session, state, { media, projects = [], computers: fallbackComputers = [] }) {
  const review = session.review;
  const computers = availableComputers(fallbackComputers);
  const showComputers = showComputerPicker(review, computers);
  const { groups, selected, unclear, withdrawn } = proposal(review);
  const busy = !!state.pending;
  const disable = busy || !review.project || !!state.editor;
  const notes = review.notes || [];
  const hasMedia = Boolean(media);
  const markers = target => {
    const first = notes.findIndex(note => note.target === target);
    if (first < 0) return '';
    const count = notes.filter(note => note.target === target).length;
    return `<button type="button" class="fr-note-count" data-marker="${first}" aria-label="Edit ${plural(count, 'note')} in the message box">${plural(count, 'note')}</button>`;
  };
  const noteButton = target => `<button type="button" data-add="${esc(target)}">+ Note</button>`;
  const startBlocked = group => {
    const preset = presetFor(group.choice);
    return Boolean(preset && !preset.lead);
  };
  const isQueueAction = group => queueModeOn(review) && group.startMode === 'plan';
  const start = group => {
    if (!group?.count || group.locked) return '';
    if (isQueueAction(group)) {
      const label = group.row?.state === 'failed' && group.row?.queueRequested ? 'Retry queue' : 'Queue plan';
      return button(`data-queue-group="${esc(group.key)}"`, label, true, disable || startBlocked(group));
    }
    return button(`data-start="${esc(group.key)}"`, esc(startButtonText(group, computers)), !group.after, disable || startBlocked(group));
  };
  const openItem = review.items.find(it => !it.withdrawn && it.id === state.expanded);
  const itemHtml = it => {
    const group = groups.get(it.groupKey);
    const open = state.expanded === it.id;
    const id = esc(it.id), title = esc(it.title);
    const time = it.excerpts[0]?.start;
    const locked = isItemLocked(it, groups);
    const target = 'item:' + it.id;
    const isUnclear = Boolean(it.unclear && !it.selected);
    const skipped = !it.selected && !isUnclear;
    const done = Boolean(group?.launchKind === 'done' && group.includedIds.has(it.id));
    const body = open ? buildItemBodyHtml(it, {
      group, locked, hasMedia, hasVideo: session.hasVideo,
      mediaHtml: hasMedia ? media : '', busy, disable,
      editor: state.editor, error: state.error,
      computers, projects, showComputers, review,
    }) : '';
    const headNote = state.editor?.anchor === 'item-head' && state.editor.target === target
      ? `<div class="fr-inline-note-slot">${noteFormHtml(state.editor, 'item-head', state.error)}</div>`
      : '';
    return `<div class="feedback-change-row fr-acc-item${open ? ' is-open' : ''}${skipped ? ' is-skipped' : ''}${done ? ' is-done' : ''}" id="fr-item-${id}" data-item-id="${id}">
      <div class="fr-acc-head">
        ${done ? rowCheck : ''}
        <button type="button" class="fr-acc-trigger" data-expand="${id}" aria-expanded="${open}" aria-controls="fr-body-${id}">${title}${done ? '<span class="sr-only"> (Done)</span>' : ''}</button>
        ${skipped ? '<span class="fr-pill fr-pill-skipped">Skipped</span>' : ''}
        ${isUnclear ? '<span class="fr-pill fr-pill-unclear">Unclear</span>' : ''}
        ${markers(target)}
        <span class="fr-acc-meta">
          ${skipped && !locked ? `<button type="button" class="fr-undo-skip" data-unskip="${id}">Undo skip</button>` : ''}
          ${time == null ? '' : `<span class="fr-acc-time">${clock(time)}</span>`}
          <span class="fr-acc-caret" aria-hidden="true">${caret(open)}</span>
        </span>
      </div>
      ${headNote}
      <div class="fr-acc-body" id="fr-body-${id}"${open ? '' : ' hidden'}>${body}</div>
    </div>`;
  };
  const groupHtml = group => {
    const target = 'group:' + group.key;
    const groupSkipped = !group.locked && !group.count;
    const isDone = group.launchKind === 'done';
    return `<section id="fr-group-${esc(group.key)}" class="fr-group${isDone ? ' fr-group-done' : ''}">
      <div class="fr-heading"><h3>${esc(group.title)}${markers(target)}</h3>
        ${status(group, computers)}
        ${group.locked ? '' : `${group.after ? `<span>After ${esc(group.after)}</span>` : ''}
          ${noteButton(target)}${groupSkipped ? '<span class="fr-group-skipped">Skipped</span>' : start(group)}`}
      </div>
      ${state.editor?.anchor === 'group' && state.editor.target === target ? noteFormHtml(state.editor, 'group', state.error) : ''}
      <div class="fr-accordion">${group.items.map(itemHtml).join('')}</div>
    </section>`;
  };
  return `<div class="fr-review-body">
    ${!review.project ? '<p class="fr-project-needed" role="status">Choose a project to start runs.</p>' : ''}
    ${runsBar(review, groups, selected, withdrawn, { computers, projects, showComputers, disable })}
    ${unclear.length ? `<section id="fr-unclear" class="fr-group"><div class="fr-heading"><h3>Needs clarification</h3></div>
      <div class="fr-accordion">${unclear.map(itemHtml).join('')}</div></section>` : ''}
    ${[...groups.values()].map(groupHtml).join('')}
    ${withdrawn.length ? `<details id="fr-withdrawn" ${state.withdrawn ? 'open' : ''}><summary>${plural(withdrawn.length, 'withdrawn request')}</summary>
      ${withdrawn.map(it => `<div id="fr-item-${esc(it.id)}" class="fr-line"><span>${esc(it.title)} · ${esc(it.withdrawnReason || '')}</span>
        ${button(`data-feedback-restore="${esc(it.id)}"`, 'Restore', false, groups.get(it.groupKey)?.locked)}</div>`).join('')}</details>` : ''}
    ${!review.items.length ? '<p>No changes suggested for this recording.</p>' : ''}
    ${state.error && !state.editor ? `<p role="alert" class="feedback-error">${esc(state.error)}</p>` : ''}
    ${chatHtml(review, state)}
    <div class="fr-media-dock" hidden>${hasMedia && !openItem ? `<div class="feedback-player">${media}</div>` : ''}</div>
  </div>`;
}

export function wireReview(root, session, state, { render, update, playClip, showStillAt, cueMedia, projects = [], computers: fallbackComputers = [] }) {
  const { review } = session;
  if (state.pending) {
    for (const field of root.querySelectorAll('textarea, orc-select, orc-segmented, [data-picker], .fr-queue-toggle, [data-feedback-rename], [data-feedback-delete]')) field.inert = true;
  }
  const { groups } = proposal(review);
  const notes = review.notes || [];
  const busy = !!state.pending;
  const disable = busy || !review.project || !!state.editor;
  const hasMedia = Boolean(root.querySelector('.feedback-player'));
  const patch = data => update('review', data);
  const saveNotes = nextNotes => update('review', { notes: nextNotes }, () => { state.editor = null; });
  const computerSignature = () => {
    const list = availableComputers(fallbackComputers);
    const targeted = new Set([normalizeComputerId(review.defaultComputer)]);
    for (const group of groups.values()) targeted.add(group.computer);
    return JSON.stringify([
      list.map(c => [c.id, c.name, c.asleep]),
      [...targeted].sort().map(id => [id, computerProjectWarning(id, review, projects, list)]),
    ]);
  };
  let lastComputerSig = computerSignature();
  const onComputersChanged = () => {
    const nextSig = computerSignature();
    if (nextSig === lastComputerSig) return;
    lastComputerSig = nextSig;
    if (!state.pending && !state.editor && !root.querySelector('textarea:focus')) render();
  };
  const onLaptopsChanged = () => {
    if (!window.ORC_LINK_VIEW && launchLaptops.length >= 2) refreshLaunchCatalogs();
    onComputersChanged();
  };
  if (!window.ORC_LINK_VIEW && launchLaptops.length >= 2) refreshLaunchCatalogs();
  document.addEventListener('orc:launch-laptops', onLaptopsChanged);
  document.addEventListener('orc:launch-catalogs', onComputersChanged);
  const jump = id => {
    const el = document.getElementById('fr-' + id);
    el?.scrollIntoView({ block: 'center' });
    el?.querySelector('summary,button,textarea')?.focus({ preventScroll: true });
  };
  const navigate = id => {
    if (id.startsWith('group-')) state.expanded = groups.get(id.slice(6))?.items[0]?.id ?? null;
    if (id.startsWith('item-')) {
      state.expanded = id.slice(5);
      if (review.items.find(it => it.id === state.expanded)?.withdrawn) state.withdrawn = true;
    }
    render();
    jump(id);
  };
  const closeEditor = () => {
    state.editor = null;
    state.error = '';
    render();
  };
  const findScroller = start => {
    for (let el = start; el && el !== document.documentElement; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
    }
    return document.scrollingElement;
  };
  const revealNoteEditor = (anchor, caretAtEnd = false) => {
    const liveRoot = document.querySelector('.fr-review') || root;
    const formEl = liveRoot.querySelector('[data-note-form]');
    const field = document.getElementById('fr-note');
    if (formEl) {
      const scroller = findScroller(liveRoot);
      if (scroller) {
        const scrollerRect = scroller === document.scrollingElement
          ? { top: 0, bottom: window.innerHeight }
          : scroller.getBoundingClientRect();
        const formRect = formEl.getBoundingClientRect();
        const safeTop = scrollerRect.top + 12;
        const safeBottom = scrollerRect.bottom - 16;
        if (formRect.top < safeTop) {
          scroller.scrollTop += formRect.top - safeTop;
        } else if (formRect.bottom > safeBottom) {
          const maxShift = Math.max(0, formRect.top - safeTop);
          scroller.scrollTop += Math.min(formRect.bottom - safeBottom, maxShift);
        }
      } else {
        formEl.scrollIntoView({ block: 'nearest' });
      }
    }
    field?.focus({ preventScroll: true });
    if (field && caretAtEnd) {
      const end = field.value.length;
      field.setSelectionRange(end, end);
    }
  };
  const openEditor = (target, { index, anchor } = {}) => {
    if (state.editor?.text.trim()) {
      revealNoteEditor(state.editor.anchor);
      return;
    }
    const group = target.startsWith('group:') ? groups.get(target.slice(6)) : null;
    const item = target.startsWith('item:') ? review.items.find(it => 'item:' + it.id === target) : null;
    const resolvedAnchor = anchor || (target === 'general' ? 'tray' : target.startsWith('group:') ? 'group' : 'item-foot');
    state.editor = {
      target,
      label: item?.title || group?.title || 'Whole recording',
      index,
      text: index != null ? (notes[index]?.text || '') : '',
      anchor: resolvedAnchor,
    };
    render();
    revealNoteEditor(resolvedAnchor, index != null);
  };
  // The composer holds the note editor's form, so it is a box, not a form of its own.
  const chat = root.querySelector('[data-plan-chat]');
  let sendMessage = () => {};
  if (chat) {
    const input = chat.querySelector(':scope > textarea');
    const fit = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 200)}px`;
    };
    input.oninput = () => { state.message = input.value; fit(); };
    if (input.value) fit();
    input.onkeydown = event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        sendMessage();
      }
    };
    sendMessage = () => {
      if (state.pending || state.editor) return;
      const message = input.value.trim();
      state.chatError = '';
      if (notes.length) {
        update('revise', message ? { message } : {}, body => {
          if (body.chatError) state.chatError = body.chatError;
          else state.message = '';
        });
      } else if (message) {
        update('plan-chat', { message }, () => { state.message = ''; });
      } else {
        input.focus();
      }
    };
  }
  const form = root.querySelector('[data-note-form]');
  if (form) {
    const input = form.querySelector('textarea');
    input.oninput = () => { state.editor.text = input.value; };
    input.onkeydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeEditor();
      } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        form.requestSubmit();
      }
    };
    form.onsubmit = event => {
      event.preventDefault();
      const { target, index, text } = state.editor;
      if (!text.trim()) return input.focus();
      const next = notes.slice();
      next[index ?? next.length] = { target, text };
      saveNotes(next);
    };
  }
  const projectField = (root.closest('[data-feedback-detail]') || root).querySelector('[data-feedback-project]');
  if (projectField) projectField.onchange = event => patch({ project: event.target.value || null });
  for (const details of root.querySelectorAll('details')) {
    details.ontoggle = () => {
      if (details.isConnected) state.withdrawn = details.open;
    };
  }
  const override = (key, fields) => patch({
    items: review.items
      .filter(it => it.groupKey === key && !it.withdrawn && !isUnclearItem(it))
      .map(it => ({ id: it.id, ...fields })),
  });
  const overrideComputer = (key, computer) => {
    const normalized = normalizeComputerId(computer);
    const nextValue = normalized === normalizeComputerId(review.defaultComputer) ? null : normalized;
    override(key, { computer: nextValue });
  };
  const wireStartMode = (container, key = '') => {
    const seg = container?.querySelector(`[data-start-mode="${CSS.escape(key)}"]`);
    if (!seg) return;
    seg.addEventListener('change', event => {
      const value = event.detail?.value || seg.value;
      if (value !== 'plan' && value !== 'build') return;
      if (key) override(key, { startMode: value });
      else patch({ defaultStartMode: value });
    });
  };
  const mountPicker = host => {
    const key = host.dataset.picker;
    const currentChoice = key ? groups.get(key).choice : review.defaultLaunch;
    const control = mountPlanBuilds(host, {
      labelHidden: true, label: key ? 'Run settings' : 'Start runs with', labelId: key ? 'fr-run' : 'fr-default', presetLeadEffort: false,
      meta: {
        planBuildLead: currentChoice,
        ...(currentChoice?.orchestrationPreset ? { orchestrationPreset: currentChoice.orchestrationPreset } : {}),
      },
      onPick: () => {
        const { agent, model, effort, fast, account, claudeAccount, orchestrationPreset } = control.choices();
        const choice = {
          agent, model, effort, fast,
          ...(account ? { account } : {}),
          ...(claudeAccount ? { claudeAccount } : {}),
          ...(orchestrationPreset ? { orchestrationPreset } : {}),
        };
        if (key) override(key, { launch: choice });
        else patch({ defaultLaunch: choice });
      },
    });
    host.querySelector('orc-model-picker').removeAttribute('presets');
    host.querySelector('.plan-builds-swarm')?.setAttribute('title', 'Swarm profile');
    host.querySelector('.plan-builds-model')?.setAttribute('title', 'Orchestrator');
    host.querySelector('.plan-builds-effort')?.setAttribute('title', 'Effort');
    const computers = availableComputers(fallbackComputers);
    if (showComputerPicker(review, computers)) {
      const row = host.querySelector('.plan-builds-row');
      if (row) {
        const labelId = key ? `fr-computer-${key}` : 'fr-computer-default';
        const selectedId = key ? groups.get(key).computer : normalizeComputerId(review.defaultComputer);
        const wrap = document.createElement('span');
        wrap.className = 'fr-computer-inline';
        wrap.title = 'Run on computer';
        const icon = document.createElement('span');
        icon.className = 'fr-computer-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.innerHTML = LAPTOP_ICON;
        const label = document.createElement('span');
        label.className = 'sr-only';
        label.id = labelId;
        label.textContent = 'Run on';
        const select = document.createElement('orc-select');
        select.className = 'fr-computer-select';
        select.dataset.computerSelect = key;
        select.setAttribute('aria-labelledby', labelId);
        select.innerHTML = computerOptionsHtml(selectedId, computers);
        select.onchange = () => {
          if (key) overrideComputer(key, select.value);
          else patch({ defaultComputer: select.value || SELF_COMPUTER });
        };
        wrap.append(icon, label, select);
        row.append(wrap);
      }
    }
    return control;
  };
  const refreshRoleLabels = () => {
    const computers = availableComputers(fallbackComputers);
    const defaultCap = root.querySelector('[data-role-summary=""]');
    if (defaultCap) defaultCap.textContent = roleSummary(review.defaultLaunch, defaultStartMode(review));
    for (const group of groups.values()) {
      const groupCap = root.querySelector(`[data-role-summary="${CSS.escape(group.key)}"]`);
      if (groupCap) groupCap.textContent = roleSummary(group.choice, group.startMode);
      const startBtn = root.querySelector(`[data-start="${CSS.escape(group.key)}"]`);
      if (startBtn && group.count && !group.locked) {
        startBtn.textContent = startButtonText(group, computers);
        const preset = presetFor(group.choice);
        startBtn.disabled = disable || Boolean(preset && !preset.lead);
      }
      const queueBtn = root.querySelector(`[data-queue-group="${CSS.escape(group.key)}"]`);
      if (queueBtn && group.count && !group.locked) {
        const preset = presetFor(group.choice);
        queueBtn.disabled = disable || Boolean(preset && !preset.lead);
      }
    }
  };
  const stopPresets = subscribeLaunchPresets(refreshRoleLabels);
  const defaultPickerHost = root.querySelector('.fr-runs-bar [data-picker]');
  const defaultPicker = defaultPickerHost ? mountPicker(defaultPickerHost) : null;
  wireStartMode(root.querySelector('.fr-runs-bar'));
  const queueToggle = root.querySelector('[data-queue-mode]');
  if (queueToggle) queueToggle.onchange = () => patch({ queueMode: Boolean(queueToggle.checked) });

  let itemPicker = null;
  const mediaDock = root.querySelector('.fr-media-dock');
  const wirePromptField = container => {
    const prompt = container.querySelector('[data-feedback-edit-prompt]');
    if (!prompt || prompt.readOnly) return;
    prompt.onchange = () => {
      const id = prompt.dataset.feedbackEditPrompt;
      const old = session.review.items.find(it => it.id === id);
      const text = prompt.value.trim();
      if (text && text !== old.prompt) {
        old.prompt = text;
        update('review', { items: [{ id, prompt: text }] }, null, true);
      } else {
        prompt.value = old.prompt;
      }
    };
  };
  const parkMedia = () => {
    const player = root.querySelector('.feedback-player');
    if (!player || !mediaDock) return;
    player.querySelectorAll('video, audio').forEach(el => el.pause());
    if (player.parentElement !== mediaDock) mediaDock.append(player);
  };
  const mountOpenBody = (itemEl, item) => {
    if (!itemEl || !item) return;
    wirePromptField(itemEl);
    const pickerHost = itemEl.querySelector('[data-picker]');
    if (pickerHost) {
      itemPicker = mountPicker(pickerHost);
      wireStartMode(itemEl, pickerHost.dataset.picker || '');
    }
    if (hasMedia) {
      const slot = itemEl.querySelector('.fr-clip-slot');
      const player = root.querySelector('.feedback-player');
      if (slot && player && player.parentElement !== slot) slot.append(player);
      cueMedia?.(item.excerpts?.[0]?.start);
    }
  };
  if (state.expanded) {
    const initialEl = [...root.querySelectorAll('.fr-acc-item')].find(el => el.dataset.itemId === state.expanded);
    const initialItem = review.items.find(it => it.id === state.expanded);
    mountOpenBody(initialEl, initialItem);
  }

  const toggleAccordion = id => {
    const clickedEl = [...root.querySelectorAll('.fr-acc-item')].find(el => el.dataset.itemId === id);
    if (!clickedEl) return;
    const beforeTop = clickedEl.getBoundingClientRect().top;
    const scroller = root.closest('.recordings-view');
    const wasOpen = state.expanded === id;

    if (state.editor?.anchor === 'item-foot' && state.editor.target === 'item:' + state.expanded) {
      if (state.editor.text.trim()) {
        state.editor.anchor = 'item-head';
      } else {
        state.editor = null;
        state.error = '';
      }
      state.expanded = wasOpen ? null : id;
      render();
      return;
    }

    itemPicker?.destroy();
    itemPicker = null;
    parkMedia();

    for (const openEl of root.querySelectorAll('.fr-acc-item.is-open')) {
      openEl.classList.remove('is-open');
      const trigger = openEl.querySelector('.fr-acc-trigger');
      trigger?.setAttribute('aria-expanded', 'false');
      const caretEl = openEl.querySelector('.fr-acc-caret');
      if (caretEl) caretEl.innerHTML = caret(false);
      const body = openEl.querySelector('.fr-acc-body');
      if (body) {
        body.hidden = true;
        body.innerHTML = '';
      }
    }

    if (wasOpen) {
      state.expanded = null;
    } else {
      const it = review.items.find(row => row.id === id);
      if (!it) return;
      state.expanded = id;
      const group = groups.get(it.groupKey);
      const locked = isItemLocked(it, groups);
      clickedEl.classList.add('is-open');
      clickedEl.querySelector('.fr-acc-trigger')?.setAttribute('aria-expanded', 'true');
      const caretEl = clickedEl.querySelector('.fr-acc-caret');
      if (caretEl) caretEl.innerHTML = caret(true);
      const body = clickedEl.querySelector('.fr-acc-body');
      if (body) {
        const computers = availableComputers(fallbackComputers);
        body.innerHTML = buildItemBodyHtml(it, {
          group, locked, hasMedia, hasVideo: session.hasVideo,
          mediaHtml: '', busy, disable,
          editor: state.editor, error: state.error,
          computers, projects, showComputers: showComputerPicker(review, computers), review,
        });
        body.hidden = false;
      }
      mountOpenBody(clickedEl, it);
    }

    if (scroller) {
      const delta = clickedEl.getBoundingClientRect().top - beforeTop;
      if (Math.abs(delta) > 0.5) scroller.scrollTop += delta;
    }
  };

  root.onclick = event => {
    const remoteLink = event.target.closest('a[data-open-remote-run]');
    if (remoteLink) {
      event.preventDefault();
      const { openRemoteRun, remoteComputer } = remoteLink.dataset;
      if (openRemoteRun && remoteComputer) {
        const computers = availableComputers(fallbackComputers);
        const match = launchLaptops.find(item => item.id === remoteComputer)
          || launchLaptops.find(item => !item.current && item.name === computerDisplayName(remoteComputer, computers));
        openLaptop(match?.id || remoteComputer, '#' + encodeURIComponent(openRemoteRun), { id: openRemoteRun });
      }
      return;
    }
    const btn = event.target.closest('button,orc-button');
    if (!btn || state.pending) return;
    const d = btn.dataset;
    if ('expand' in d) {
      toggleAccordion(d.expand);
    } else if ('skip' in d) {
      const item = review.items.find(it => it.id === d.skip);
      if (state.expanded === d.skip) state.expanded = null;
      patch({ items: [{ id: d.skip, selected: false, ...(item?.unclear ? { unclear: false } : {}) }] });
    } else if ('unskip' in d) {
      patch({ items: [{ id: d.unskip, selected: true }] });
    } else if ('include' in d) {
      const id = d.include;
      const item = review.items.find(it => it.id === id);
      const beforeIds = proposal(review).unclear.map(it => it.id);
      const startIndex = beforeIds.indexOf(id);
      const field = root.querySelector(`[data-feedback-edit-prompt="${CSS.escape(id)}"]`);
      const text = field?.value.trim();
      const promptChanged = Boolean(item && text && text !== item.prompt);
      if (promptChanged) item.prompt = text;
      state.expanded = id;
      update('review', {
        items: [{ id, selected: true, unclear: false, ...(promptChanged ? { prompt: text } : {}) }],
      }, body => {
        const remaining = proposal(body.review).unclear;
        const remainingIds = new Set(remaining.map(it => it.id));
        const nextId = (startIndex >= 0
          ? [...beforeIds.slice(startIndex + 1), ...beforeIds.slice(0, startIndex)].find(key => remainingIds.has(key))
          : null) || remaining[0]?.id;
        const targetId = nextId || id;
        state.expanded = targetId;
        requestAnimationFrame(() => {
          const el = document.getElementById('fr-item-' + targetId);
          const section = el?.closest('section');
          if (el?.previousElementSibling) el.scrollIntoView({ block: 'start' });
          else (section || el)?.scrollIntoView({ block: 'start' });
          el?.querySelector('.fr-acc-trigger')?.focus({ preventScroll: true });
        });
      });
    } else if ('clip' in d) playClip(Number(d.clip), Number(d.end));
    else if ('still' in d) showStillAt(Number(d.still));
    else if ('feedbackUseDefault' in d) override(d.feedbackUseDefault || root.querySelector('.fr-item-foot [data-picker]')?.dataset.picker, { launch: null, startMode: null, computer: null });
    else if ('feedbackRestore' in d) patch({ items: [{ id: d.feedbackRestore, withdrawn: false, selected: true }] });
    else if ('start' in d) update('start-group', { groupKey: d.start });
    else if ('queueAll' in d) update('queue', {});
    else if ('queueGroup' in d) update('queue-group', { groupKey: d.queueGroup });
    else if ('jump' in d) navigate(d.jump);
    else if ('marker' in d) {
      const idx = Number(d.marker);
      const note = notes[idx];
      if (note) openEditor(note.target, { index: idx, anchor: 'tray' });
    } else if ('add' in d) {
      const anchor = d.add === 'general' ? 'tray' : d.add.startsWith('group:') ? 'group' : 'item-foot';
      openEditor(d.add, { anchor });
    } else if ('edit' in d) {
      const idx = Number(d.edit);
      if (notes[idx]) openEditor(notes[idx].target, { index: idx, anchor: 'tray' });
    } else if ('send' in d) sendMessage();
    else if ('save' in d) form.requestSubmit();
    else if ('removeEditing' in d) {
      if (state.editor?.index != null) saveNotes(notes.filter((_, i) => i !== state.editor.index));
    } else if ('cancel' in d) closeEditor();
    else if ('remove' in d && !state.editor) saveNotes(notes.filter((_, i) => i !== Number(d.remove)));
  };
  return () => {
    document.removeEventListener('orc:launch-laptops', onLaptopsChanged);
    document.removeEventListener('orc:launch-catalogs', onComputersChanged);
    stopPresets();
    defaultPicker?.destroy();
    itemPicker?.destroy();
  };
}

// The number on the Suggested runs tab: one per run and per unclear request.
export function suggestionCount(review) {
  if (review?.state !== 'ready') return 0;
  const { groups, unclear } = proposal(review);
  return groups.size + unclear.length;
}
