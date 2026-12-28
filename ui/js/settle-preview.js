import { esc } from './dom-text.js';
import {
  groupStepOf, isLocalReviewRun, isOrchestrationWorker, isSeparateFollowUp, presentRun,
} from './run-presentation.js';

// Use the same pre-order for the preview and the sequential settlement writes.
// Reviews inherit their shelf position without a separate write. A worker owns
// its entire subtree, even when nested under an optional child.
export function settleScope(run, runs, marks) {
  const workers = [], offered = [], independent = [];
  const parent = runs.find(r => r.id === run.meta?.parentRunId);
  if (!parent || groupStepOf(run.meta, run.id) !== null || isSeparateFollowUp(parent, run)) {
    const children = new Map();
    for (const child of runs) {
      const id = child.meta?.parentRunId;
      if (!id) continue;
      if (!children.has(id)) children.set(id, []);
      children.get(id).push(child);
    }
    const seen = new Set([run.id]);
    function visit(owner, group) {
      for (const child of children.get(owner.id) || []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        let next = group;
        if (group === offered) {
          if (isSeparateFollowUp(owner, child)) next = independent;
          else if (isOrchestrationWorker(child.meta)) next = workers;
        }
        if (!(child.id in marks) && !isLocalReviewRun(child.meta)) next.push(child);
        visit(child, next);
      }
    }
    visit(run, offered);
  }
  return { run, workers, offered, independent };
}

// The host accepts 100 extra runs per request and checks their paired plans.
// A failed batch must still warn even if the other batches were idle.
export async function checkTerminals({ run, workers, offered }) {
  const result = { busy: new Set(), unknown: false, plans: new Map() };
  if (run.meta?.remote) return result;
  const ids = [...workers, ...offered].filter(r => !r.meta?.remote).map(r => r.id);
  for (let i = 0; i < Math.max(1, ids.length); i += 100) {
    const batch = ids.slice(i, i + 100);
    const query = batch.length ? '?also=' + encodeURIComponent(batch.join(',')) : '';
    try {
      const response = await fetch('/api/runs/' + encodeURIComponent(run.id) + '/active-terminals' + query,
        { cache: 'no-store', signal: AbortSignal.timeout(8000) });
      const data = response.ok && await response.json();
      if (typeof data?.busy !== 'boolean') {
        result.unknown = true;
        break;
      }
      if (data.planId) result.plans.set(run.id, data.planId);
      for (const [id, planId] of Object.entries(data.childPlans || {})) {
        if (batch.includes(id)) result.plans.set(id, planId);
      }
      if (data.unknown || (data.busy && (!Array.isArray(data.runIds) || !data.runIds.length))) result.unknown = true;
      if (data.busy && Array.isArray(data.runIds)) {
        for (const id of data.runIds) {
          if (id === run.id || [...result.plans.values()].includes(id) || batch.includes(id)) result.busy.add(id);
          else result.unknown = true;
        }
      }
    } catch {
      result.unknown = true;
      break;
    }
  }
  return result;
}

const plural = count => count === 1 ? 'run' : 'runs';
const title = r => r.meta?.title || r.meta?.sourceRef || r.id;
const tones = {
  working: 'accent-text', done: 'purple-text', superseded: 'purple-text', cancelled: 'red-text',
  idle: 'yellow-text', blocked: 'gate', ready: 'green-text', started: 'gate',
};

function row(run, role, busy, closing) {
  const { state, unfinished } = presentRun(run);
  const terminal = !busy ? '' : closing ? '<span class="settle-terminal">Active terminal</span>'
    : '<span>Active terminal stays open</span>';
  return {
    fold: !unfinished && state.key === 'done' && !busy,
    html: `<li data-run-id="${esc(run.id)}">
      <div class="settle-title"><span>${esc(title(run))}</span>
        <span class="settle-state" style="--tone:var(--${tones[state.key] || 'muted-strong'})">${esc(state.label)}</span>
      </div>${role || terminal ? `<div class="settle-meta">${role}${terminal}</div>` : ''}</li>`,
  };
}

function group(heading, rows, unknown) {
  if (!rows.length) return '';
  const title = heading ? `<h3>${heading} <span>(${rows.length})</span></h3>` : '';
  const fold = !unknown && rows.length > 5 ? rows.filter(r => r.fold) : [];
  const visible = fold.length ? rows.filter(r => !r.fold) : rows;
  const list = items => items.length ? '<ul>' + items.map(r => r.html).join('') + '</ul>' : '';
  return `<section>${title}${list(visible)}
    ${fold.length ? `<details><summary>${fold.length} completed child ${plural(fold.length)}</summary>${list(fold)}</details>` : ''}</section>`;
}

const COPY = {
  one: { heading: 'Settle run?', ok: 'Settle run', undo: 'returns the run to the list.',
    moves: 'Settling moves the run to the shelf and closes its local session and terminals. Orc may stop its dev servers and remove its worktree. You keep the branch, PR and history.' },
  many: { heading: 'Settle runs?', undo: 'returns runs to the list.',
    moves: 'Settling moves runs to the shelf and closes local sessions and terminals. Orc may stop dev servers and remove managed worktrees. You keep branches, PRs and history.' },
};

// One scope for a run settled on its own, or one for each run of a group. A
// plan is part of the run it settles with, so it is never listed or counted;
// a command in its terminal is one that run's settling stops.
function render(scopes, include, changed) {
  const unknown = scopes.some(scope => scope.terminals.unknown);
  const closing = [], open = [], atRisk = [];
  const listed = new Set();
  const alone = scopes.length === 1 && !['workers', 'offered', 'independent'].some(key => scopes[0][key].length);
  function add({ plans, terminals: { busy } }, r, role, settles, optional = false) {
    if (listed.has(r.id)) return;
    listed.add(r.id);
    const active = busy.has(r.id) || busy.has(plans.get(r.id)?.id);
    if (settles && active) atRisk.push(r);
    const item = row(r, role, active, settles);
    item.fold &&= optional;
    (settles ? closing : open).push(item);
  }
  for (const scope of scopes) {
    add(scope, scope.run, alone ? '' : scopes.length > 1 ? 'In this group' : 'This run', true);
    for (const r of scope.workers) add(scope, r, isOrchestrationWorker(r.meta) ? 'Worker · Settles with this run' : 'Worker’s child · Settles with this run', true);
    for (const r of scope.offered) add(scope, r, 'Child run', include, true);
    for (const r of scope.independent) add(scope, r, 'Independent follow-up · Always stays open', false);
  }

  const count = closing.length;
  const list = document.getElementById('settle-confirm-list');
  list.innerHTML = group(alone ? '' : 'Will settle', closing, unknown) + group('Will stay open', open, unknown);
  list.scrollTop = 0;
  const warning = document.getElementById('settle-confirm-risk');
  warning.hidden = !unknown && !atRisk.length;
  warning.classList.toggle('unknown', unknown && !atRisk.length);
  const stop = scopes.length === 1 && atRisk.length === 1 && atRisk[0] === scopes[0].run ? 'Settling stops the command in this run’s terminal.'
    : `Settling stops terminal commands in ${atRisk.length} ${plural(atRisk.length)}.`;
  warning.textContent = atRisk.length ? stop : '';
  if (unknown) warning.textContent += atRisk.length ? ' Other commands may also stop.'
    : 'Orc couldn’t check the terminals. Settling may stop running commands.';
  const notice = document.getElementById('settle-confirm-change');
  notice.hidden = !changed;
  notice.textContent = alone ? 'This run changed. Check it before settling.' : 'These runs changed. Review the list before settling.';
  const copy = COPY[count === 1 ? 'one' : 'many'];
  document.getElementById('settle-confirm-dialog').setAttribute('heading', copy.heading);
  document.getElementById('settle-confirm-moves').textContent = copy.moves;
  document.getElementById('settle-confirm-undo').textContent = copy.undo;
  const ok = document.getElementById('settle-confirm-ok');
  ok.textContent = copy.ok || `Settle ${count} runs`;
  ok.classList.toggle('danger', !warning.hidden);
  document.getElementById('settle-confirm-desc').textContent =
    `${changed ? notice.textContent : ''} ${scopes.length > 1 ? `${scopes.length} runs in this group` : title(scopes[0].run)}. ${alone ? '' : `${count} will settle. ${open.length} will stay open. `}${warning.textContent}`;
}

export function confirmSettle(settlement, recheck, changed = false) {
  const dialog = document.getElementById('settle-confirm-dialog');
  const include = document.getElementById('settle-confirm-include');
  const cancel = document.getElementById('settle-confirm-cancel');
  const ok = document.getElementById('settle-confirm-ok');
  const list = document.getElementById('settle-confirm-list');
  const effect = document.getElementById('settle-confirm-effect');
  const observer = new ResizeObserver(() => {
    for (const region of [list, effect]) {
      if (region.scrollHeight > region.clientHeight) region.tabIndex = 0;
      else region.removeAttribute('tabindex');
    }
  });
  function show(changed) {
    const n = settlement.scopes.reduce((total, scope) => total + scope.offered.length, 0);
    include.hidden = !n;
    include.checked = false;
    include.setAttribute('label', `Include ${n} child ${plural(n)}`);
    include.onchange = () => render(settlement.scopes, include.checked, changed);
    render(settlement.scopes, false, changed);
    cancel.focus();
  }
  return new Promise(resolve => {
    let selection = null;
    let closed = false;
    dialog.onkeydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dialog.close();
      } else if (event.key === 'Tab') {
        const order = [dialog.closeButton, list, ...list.querySelectorAll('summary'), effect, include, cancel, ok]
          .filter(el => !el.hidden && !el.disabled && ((el !== list && el !== effect) || el.tabIndex === 0));
        const index = order.findIndex(el => event.composedPath().includes(el));
        event.preventDefault();
        const next = order[(index + (event.shiftKey ? -1 : 1) + order.length) % order.length];
        (next === include ? include.input : next).focus();
      }
    };
    cancel.onclick = () => dialog.close();
    ok.onclick = async () => {
      if (ok.disabled) return;
      ok.disabled = include.disabled = true;
      const next = await recheck(settlement);
      if (closed || !dialog.dialogEl.open) return;
      ok.disabled = include.disabled = false;
      if (next && next.changed) {
        settlement = next;
        show(true);
        return;
      }
      if (next) selection = { ...next, include: include.checked };
      dialog.close();
    };
    dialog.addEventListener('close', () => {
      closed = true;
      observer.disconnect();
      dialog.onkeydown = ok.onclick = cancel.onclick = include.onchange = null;
      ok.disabled = include.disabled = false;
      resolve(selection);
    }, { once: true });
    show(changed);
    dialog.show();
    cancel.focus();
    observer.observe(list);
    observer.observe(effect);
  });
}
