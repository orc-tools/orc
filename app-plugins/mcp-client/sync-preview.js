// Dry-run Sync Plan Preview & Approval modal + Undo for #mcp-client's Global tab,
// backed by Orc's /api/mcps (ui/mcp_store.py).
import { announce, esc } from '/js/core.js';
import { toast } from '/js/toast.js';

function actionMeta(action) {
  switch (action) {
    case 'add': return { label: 'Add', tone: 'ok' };
    case 'update': return { label: 'Update', tone: 'warn' };
    case 'remove': return { label: 'Remove', tone: 'bad' };
    case 'conflict': return { label: 'Conflict', tone: 'bad' };
    case 'skip': return { label: 'Skip', tone: 'muted' };
    default: return { label: 'No change', tone: 'muted' };
  }
}

async function postJson(url, body) {
  let response = null;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
  } catch {}
  const data = response ? await response.json().catch(() => ({})) : {};
  return { ok: Boolean(response?.ok), data: data && typeof data === 'object' ? data : {} };
}

async function getJson(url) {
  let response = null;
  try {
    response = await fetch(url, { cache: 'no-store' });
  } catch {}
  const data = response ? await response.json().catch(() => ({})) : {};
  return { ok: Boolean(response?.ok), data: data && typeof data === 'object' ? data : {} };
}

function dialogHtml(state) {
  const { plan, targets, prefer, loading, applying, error } = state;
  const actions = plan?.actions || [];
  const summary = plan?.summary || {};
  const hasConflicts = (summary.conflict || 0) > 0;
  const writable = (summary.add || 0) + (summary.update || 0) + (plan?.adoptedIntoStore?.length || 0);
  const bits = [];
  if (summary.add) bits.push(`${summary.add} add`);
  if (summary.update) bits.push(`${summary.update} update`);
  if (summary.conflict) bits.push(`${summary.conflict} conflict`);
  if (summary.skip) bits.push(`${summary.skip} skip`);
  if (summary.noop) bits.push(`${summary.noop} unchanged`);
  const disabled = loading || applying ? 'disabled' : '';
  const applyDisabled = loading || applying || !plan || writable === 0 ? 'disabled' : '';

  return `<div class="mcpc-sync-preview">
    <div class="mcpc-sync-head">
      <h2 id="mcpc-sync-preview-title">Preview sync across harnesses</h2>
      <p class="mcpc-hint">Review every config file change across Gemini/Antigravity, Claude, and Codex before applying. Every applied sync can be undone.</p>
    </div>
    ${hasConflicts || prefer ? `<label class="mcpc-sync-control">
      <span>Conflict resolution</span>
      <orc-select data-sync-prefer aria-label="Conflict resolution" ${disabled}>
        <option value=""${!prefer ? ' selected' : ''}>Leave conflicts untouched</option>
        <option value="store"${prefer === 'store' ? ' selected' : ''}>Prefer Orc store (overwrite local differences)</option>
        ${targets.map(t => `<option value="${esc(t.id)}"${prefer === t.id ? ' selected' : ''}>Prefer ${esc(t.label)}</option>`).join('')}
      </orc-select>
    </label>` : ''}
    ${error ? `<p class="mcpc-field-error" role="status">${esc(error)}</p>` : ''}
    ${loading ? '<p class="mcpc-note" role="status">Computing sync plan…</p>' : `
      ${bits.length ? `<p class="mcpc-sync-summary">${esc(bits.join(' · '))}</p>` : ''}
      <ul class="mcpc-sync-rows">
        ${actions.length ? actions.map(item => {
          const meta = actionMeta(item.action);
          return `<li class="mcpc-sync-row">
            <div class="mcpc-sync-row-head">
              <strong>${esc(item.server)}</strong>
              <span class="mcpc-sync-sep">·</span>
              <span>${esc(item.label || item.targetId)}</span>
              <span class="mcpc-sync-badge is-${esc(meta.tone)}">${esc(meta.label)}</span>
            </div>
            <p class="mcpc-sync-path">${esc(item.displayPath || '')}</p>
            ${item.reason ? `<p class="mcpc-sync-reason">${esc(item.reason)}</p>` : ''}
          </li>`;
        }).join('') : '<li class="mcpc-sync-row"><p class="mcpc-note">All registered MCP servers are already in sync.</p></li>'}
      </ul>
    `}
    <div class="mcpc-sync-foot">
      <orc-button variant="ghost" size="compact" data-sync-act="cancel"${applying ? ' disabled' : ''}>Cancel</orc-button>
      <orc-button size="compact" data-sync-act="apply"${applyDisabled ? ' disabled' : ''}>${applying ? 'Applying…' : 'Approve & apply sync'}</orc-button>
    </div>
  </div>`;
}

export async function openSyncPreview(dialog, { onApplied } = {}) {
  if (!dialog) return;
  const state = {
    plan: null,
    targets: [],
    prefer: '',
    loading: true,
    applying: false,
    error: '',
  };
  let req = 0;

  const paint = () => {
    dialog.innerHTML = dialogHtml(state);
    if (!dialog.open) dialog.showModal();
  };

  const loadPlan = async (prefer = '') => {
    const id = ++req;
    state.prefer = prefer;
    state.loading = true;
    state.error = '';
    paint();
    const [snapRes, planRes] = await Promise.all([
      state.targets.length ? Promise.resolve(null) : getJson('/api/mcps'),
      postJson('/api/mcps/sync/plan', prefer ? { prefer } : {}),
    ]);
    if (id !== req || !dialog.open) return;
    if (snapRes?.ok && Array.isArray(snapRes.data.targets)) state.targets = snapRes.data.targets;
    state.loading = false;
    if (!planRes.ok) {
      state.error = planRes.data.error || 'Could not compute sync plan.';
      paint();
      return;
    }
    state.plan = planRes.data;
    paint();
  };

  const undo = async token => {
    const res = await postJson('/api/mcps/undo', { token });
    if (!res.ok) {
      toast(res.data.error || 'Could not undo that sync.', { tone: 'error' });
      return;
    }
    const count = (res.data.restoredFiles || []).length;
    toast(count ? `Undid sync and restored ${count} config ${count === 1 ? 'file' : 'files'}.` : 'Undid sync.', { tone: 'info' });
    onApplied?.();
  };

  const apply = async () => {
    if (state.loading || state.applying) return;
    state.applying = true;
    state.error = '';
    paint();
    const res = await postJson('/api/mcps/sync/apply', state.prefer ? { prefer: state.prefer } : {});
    if (!dialog.open) return;
    if (!res.ok) {
      state.applying = false;
      state.error = res.data.error || 'Could not apply sync.';
      paint();
      return;
    }
    dialog.close();
    const changed = (res.data.changedTargets || []).length;
    const msg = changed ? `Synced MCP servers across ${changed} ${changed === 1 ? 'target' : 'targets'}.` : 'No config files needed changes.';
    const token = res.data.undoToken || null;
    toast(msg, {
      tone: 'info',
      actions: token ? [{ label: 'Undo', onClick: () => undo(token) }] : [],
    });
    announce(msg);
    onApplied?.();
  };

  dialog.onclick = event => {
    const btn = event.target.closest('[data-sync-act]');
    if (!btn) return;
    if (btn.dataset.syncAct === 'cancel') dialog.close();
    else if (btn.dataset.syncAct === 'apply') apply();
  };
  dialog.onchange = event => {
    if (event.target.matches('[data-sync-prefer]')) loadPlan(event.target.value || '');
  };

  await loadPlan('');
}
