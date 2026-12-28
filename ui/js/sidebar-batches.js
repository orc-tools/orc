import { loadStyle } from './lazy-css.js';
import { questionsPending } from './answer-mode-state.js';
import { landingTab } from './plan-reveal.js';
import { $, CHAT_KEY, CLARIFICATION_PAGE, MORE_ICON, announce, collapsedGroups, esc, runCreated, searchControl, showToast } from './core.js';
import { newRequestId } from './request-id.js';
import { rememberUndo } from './undo-history.js';
import { batchStatus, independentRun, indexBatches, memberId, relatedIds } from './run-batches.js';

const STORAGE_KEY = 'orcSidebarRunBatches';
const foldPrefix = key => 'batch:' + key + ':';

// A bare run link carries Swarm over from the previous tab. Decisions need
// an explicit destination, including Answer mode for a clarification round.
function decisionPage(run) {
  if (run.meta.phase === 'clarification' || (run.files && questionsPending(run))) return CLARIFICATION_PAGE;
  return landingTab(run) || CHAT_KEY;
}

const heads = new Map();
let byRun = new Map();
let editor;
let nextLink = '';

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved?.members && saved?.titles && typeof saved.members === 'object' && typeof saved.titles === 'object') return saved;
  } catch {}
  return { members: {}, titles: {} };
}

function writePreferences(saved) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return true;
  } catch {
    return false;
  }
}
const SAVE_ERROR = 'Could not save groups. Enable browser storage and try again.';

// Saves an edit of the groups and records it. Undo and redo touch only the
// members and names the edit did, while they are still as it left them.
let edits = 0;
function saveGroups(saved, words) {
  const before = readPreferences();
  if (!writePreferences(saved)) return false;
  const touched = ['members', 'titles'].flatMap(part => [...new Set([...Object.keys(before[part]), ...Object.keys(saved[part])])]
    .filter(id => before[part][id] !== saved[part][id])
    .map(id => ({ part, id, was: before[part][id], now: saved[part][id] })));
  if (!touched.length) return true;
  const holds = side => () => {
    const current = readPreferences();
    return touched.every(change => current[change.part][change.id] === change[side]);
  };
  const put = (side, said) => () => {
    const current = readPreferences();
    for (const change of touched) {
      if (change[side] === undefined) delete current[change.part][change.id];
      else current[change.part][change.id] = change[side];
    }
    if (!writePreferences(current)) {
      showToast(SAVE_ERROR);
      return false;
    }
    editor.redraw();
    announce(said);
    return true;
  };
  rememberUndo({ key: `groups:${++edits}`, stands: holds('now'), undo: put('was', `Undone: ${words}`),
    canRedo: holds('was'), redo: put('now', words) });
  return true;
}

function updateGroup(key, title, previous, selected, redraw, words) {
  if ([...selected].some(id => !independentRun(editor.rows.get(id)))) {
    showToast('The run list changed. Reopen the group and try again.');
    return false;
  }
  const saved = readPreferences();
  for (const run of previous) {
    if (!selected.has(run.id)) saved.members[memberId(run)] = null;
  }
  if (selected.size) {
    saved.titles[key] = title;
    for (const id of selected) saved.members[memberId(editor.rows.get(id))] = key;
  } else delete saved.titles[key];
  if (!saveGroups(saved, words)) {
    showToast(SAVE_ERROR);
    return false;
  }
  redraw();
  announce(words);
  return true;
}

export const hasRunBatch = id => byRun.has(id);

// A group's runs that are not settled, including any a filter or another
// project's heading leaves out of the header that was pressed.
export function batchByKey(key) {
  const group = [...byRun.values()].find(group => group.key === key);
  return group && { ...group, runs: group.runs.filter(run => !editor.settledIds.has(run.id)) };
}

export function renameBatch(key, title) {
  const saved = readPreferences();
  saved.titles[key] = title;
  const words = `Renamed group to ${title}`;
  if (!saveGroups(saved, words)) return { ok: false, error: SAVE_ERROR };
  editor.redraw();
  announce(words);
  return { ok: true };
}

// Deleted runs leave their group, and a group with none left leaves its name.
export function forgetBatchRuns(ids) {
  const saved = readPreferences();
  const gone = ids.map(id => (editor?.rows.has(id) ? memberId(editor.rows.get(id)) : id))
    .filter(id => Object.hasOwn(saved.members, id));
  if (!gone.length) return;
  for (const id of gone) delete saved.members[id];
  const used = new Set(Object.values(saved.members));
  for (const key of Object.keys(saved.titles)) if (!used.has(key)) delete saved.titles[key];
  writePreferences(saved);
}

export function batchActions(run) {
  if (!independentRun(run) || run.owner) return [];
  return byRun.has(run.id) ? [
    { key: 'group-runs', label: 'Edit run group…' },
    { key: 'release-run', label: 'Remove from group' },
  ] : [{ key: 'group-runs', label: 'Group runs…' }];
}

export function releaseRun(id, redraw) {
  const group = byRun.get(id);
  if (!group) return;
  const remaining = new Set(group.runs.map(run => run.id));
  remaining.delete(id);
  updateGroup(group.key, group.title, group.runs, remaining, redraw, 'Removed from ' + group.title);
}

// The run menu, group menu and filter menu share one editor. Related links
// suggest rows here, but only explicit choices create groups.
export async function editBatch(id = null) {
  if (!editor) return;
  await loadStyle('/sidebar-batches.css');
  const { rows, settledIds, titleOf, redraw, flat } = editor;
  $('batch-hint').textContent = flat
    ? 'Groups appear on this device outside search, in Newest or Oldest order.'
    : 'Choose independent runs to keep together on this device.';
  const group = byRun.get(id);
  const selected = new Set(group ? group.runs.map(run => run.id) : id ? [id] : []);
  const related = relatedIds(rows.get(id)?.meta || {});
  const choices = [...rows.values()].filter(run => !run.owner && independentRun(run)
    && (selected.has(run.id) || (!byRun.has(run.id) && !settledIds.has(run.id))));
  const rank = run => selected.has(run.id) ? 0 : related.has(run.id) ? 1 : 2;
  choices.sort((a, b) => rank(a) - rank(b));
  const dialog = $('batch-dialog');
  const name = $('batch-name');
  const search = $('batch-search');
  const list = $('batch-choices');
  const status = $('batch-status');
  const save = $('batch-save');
  dialog.setAttribute('heading', group ? 'Edit run group' : 'Group runs');
  name.value = group?.title || '';
  name.required = $('batch-optional').hidden = !!group;
  save.textContent = group ? 'Save' : 'Group runs';
  search.value = '';
  list.innerHTML = choices.map(run => `<label title="${esc(run.id)}">
    <input type="checkbox" value="${esc(run.id)}"${selected.has(run.id) ? ' checked' : ''}>
    <span>${esc(titleOf(run))}</span>${related.has(run.id) ? '<small>Related</small>' : ''}
  </label>`).join('');
  $('batch-empty').hidden = choices.length > 0;
  search.oninput = () => {
    const term = search.value.trim().toLowerCase();
    for (const label of list.children) {
      label.hidden = !label.title.toLowerCase().includes(term) && !label.querySelector('span').textContent.toLowerCase().includes(term);
    }
    $('batch-empty').hidden = !!list.querySelector('label:not([hidden])');
  };
  const update = () => {
    const first = rows.get(selected.values().next().value);
    const suggested = !group && first ? titleOf(first).trim().slice(0, name.maxLength) : '';
    name.placeholder = suggested || (group ? '' : 'First selected run’s title');
    const title = name.value.trim() || suggested;
    status.textContent = selected.size < 2 ? 'Select at least two runs.' : `${selected.size} runs selected`;
    save.disabled = selected.size < 2 || !title;
    return title;
  };
  update();
  name.oninput = update;
  list.onchange = ({ target }) => {
    if (target.checked) selected.add(target.value);
    else selected.delete(target.value);
    update();
  };
  const finish = (key, title, ids) => {
    if (!updateGroup(key, title, group?.runs || [], ids, redraw,
      ids.size ? `Grouped ${ids.size} runs in ${title}` : 'Ungrouped ' + title)) return;
    dialog.close();
    const row = $('list').querySelector(`.run[data-id="${CSS.escape(id || [...ids][0])}"] .run-link`);
    const toggle = $('list').querySelector(`[data-batch-toggle^="${CSS.escape(foldPrefix(key))}"]`);
    (toggle || row || searchControl()).focus({ preventScroll: true });
  };
  $('batch-release').hidden = !group;
  $('batch-release').onclick = () => finish(group.key, group.title, new Set());
  $('batch-cancel').onclick = () => dialog.close();
  save.onclick = () => $('batch-form').requestSubmit();
  $('batch-form').onsubmit = event => {
    event.preventDefault();
    const title = update();
    if (!save.disabled) finish(group?.key || 'manual:' + newRequestId(), title, selected);
  };
  dialog.show();
  search.focus();
}

const chevron = '<span class="chevron" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="m4 6 4 4 4-4"/></svg></span>';
function batchHead(group, members, status, activeId, titleOf, collapsed, cacheKey) {
  const { title } = group;
  const { summary, decisions, next } = status;
  const control = (item, short) => {
    const { run, reason } = item;
    const title = titleOf(run);
    const action = (short ? 'Next decision' : 'Open') + ' · ' + reason + ' · ' + title;
    return `<button type="button" class="batch-${short ? 'next' : 'decision'}" data-key="batch-${short ? 'next' : 'open'}-${esc(run.id)}"
      data-decision="${esc(run.id)}" data-page="${decisionPage(run)}" title="${esc(action)}" aria-label="${esc(action)}">
      ${short ? 'Next' : `<span class="batch-reason">${esc(reason)}</span><span class="batch-title">${esc(title)}</span>`}
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.5" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4"/></svg>
    </button>`;
  };
  const preview = decisions.filter(item => item.run.id !== activeId);
  const html = `<div class="batch-line">
      <button type="button" class="batch-toggle" data-key="${esc(cacheKey)}" data-batch-toggle="${esc(cacheKey)}"
        aria-expanded="${!collapsed}" title="${esc(title)}">
        ${chevron}<span class="batch-title">${esc(title)}</span><span class="batch-count">${members.length} run${members.length === 1 ? '' : 's'}</span>
      </button>
      <button type="button" class="batch-options" data-batch="${esc(group.key)}" data-key="options-${esc(cacheKey)}" aria-label="Actions for ${esc(title)}" aria-haspopup="menu" aria-controls="run-menu">${MORE_ICON}</button>
    </div>
    ${summary ? `<div class="batch-summary"><span>${esc(summary)}</span>${next ? control(next, true) : ''}</div>` : ''}
    ${collapsed ? preview.slice(0, 2).map(item => control(item, false)).join('') : ''}`;
  let head = heads.get(cacheKey);
  if (!head) {
    head = document.createElement('div');
    head.className = 'batch-head';
    heads.set(cacheKey, head);
  }
  if (head.source !== html) {
    head.innerHTML = html;
    head.source = html;
  }
  return head;
}

// The header stays in reach when the sidebar is off screen. Another member
// can finish without redrawing this run's artifact, so refresh the link too.
let nextFrom = null;
export const batchNextLink = id => id === nextFrom ? nextLink : '';

export function sidebarBatches({ rows, settledIds, trees, activeId, now, titleOf, redraw, flat, groupKey }) {
  editor = { rows, settledIds, titleOf, redraw, flat };
  byRun = indexBatches(rows, readPreferences(), runCreated);
  if (byRun.size) loadStyle('/sidebar-batches.css');
  const visible = new Map(trees.map(tree => [tree[0][0].id, tree]));
  const listed = run => visible.has(run.id) && !settledIds.has(run.id);
  nextFrom = activeId;
  const current = byRun.get(activeId);
  nextLink = '';
  if (current && !settledIds.has(activeId)) {
    const { next } = batchStatus(current.runs.filter(listed), now, activeId);
    if (next) {
      const label = 'Next decision · ' + next.reason;
      nextLink = `<a class="batch-jump" href="#${encodeURIComponent(next.run.id)}/${decisionPage(next.run)}" title="${esc(label + ' · ' + current.title + ' · ' + titleOf(next.run))}" aria-label="${esc(label + ' · ' + titleOf(next.run))}">${esc(label.length > 52 ? label.slice(0, 51) + '…' : label)}</a>`;
    }
  }
  const links = $('links');
  const previous = links.querySelector('.batch-jump');
  if ((previous?.outerHTML || '') !== nextLink) {
    previous?.remove();
    if (nextLink) links.insertAdjacentHTML('afterbegin', nextLink);
  }
  const oldHeads = new Set(heads.keys());
  const slots = (section, resolve, hidden) => {
    if (flat) return section.flat().map(resolve);
    const drawn = new Set();
    const result = [];
    for (const tree of section) {
      const root = tree[0][0];
      const group = listed(root) && byRun.get(root.id);
      if (!group) {
        result.push(...tree.map(resolve));
        continue;
      }
      if (drawn.has(group)) continue;
      drawn.add(group);
      const scope = groupKey(root);
      const members = group.runs.filter(run => listed(run) && groupKey(run) === scope);
      const cacheKey = foldPrefix(group.key) + scope;
      oldHeads.delete(cacheKey);
      const collapsed = collapsedGroups[cacheKey] !== false;
      const head = batchHead(group, members, batchStatus(members, now, activeId), activeId, titleOf,
        collapsed, cacheKey);
      result.push({ el: head, heading: true });
      for (const run of members) {
        const branch = visible.get(run.id);
        // Keep the selected tree and any visible children within reach.
        if (!collapsed || branch.length > 1 || run.id === activeId) {
          const slots = branch.map(resolve);
          slots[0].member = true;
          result.push(...slots);
        } else hidden.set(run.id, head.querySelector('.batch-toggle'));
      }
    }
    return result;
  };
  return { slots, finish: () => oldHeads.forEach(key => heads.delete(key)) };
}
