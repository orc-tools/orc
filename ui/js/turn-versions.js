// A historical diff is immutable. Its draft and retry ID stay tied to that
// exact version, independent of the source run's composer and review.
import { $, esc } from './core.js';
import { refresh } from './panel-navigation.js';
import { newRequestId } from './request-id.js';

const drafts = new Map();

export async function showVersion(run, id, edit, diff, signal) {
  const runId = encodeURIComponent(run.id);
  const url = `/api/runs/${runId}/diff?scope=version&version=${encodeURIComponent(id)}`;
  const response = await fetch(url, { signal });
  const version = await response.json();
  if (!response.ok || version.id !== id || !version.patch) {
    throw new Error(version.error || 'Orc could not verify the saved changes.');
  }
  const api = await diff.loadDiffsModule().catch(() => null);
  if (signal.aborted) return;
  const body = $('run-diff-body');
  const key = runId + ':' + id;
  const draft = drafts.get(key) || { text: version.task, requestId: null };
  const time = new Date(version.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  $('run-diff-summary').textContent = time;
  $('run-diff-tools').innerHTML = `<a class="turn-download" href="${esc(url)}&amp;download=1" download>Download patch</a>`;
  body.innerHTML = `<section class="turn-start" aria-label="Starting point">
    <div class="turn-start-head">
      <div><strong>After turn ${esc(String(version.turn))}</strong>
      <span>Files <code>${esc(version.tree.slice(0, 10))}</code>${version.local ? ' · Includes local edits' : ''}</span></div>
      <orc-button data-try-here size="compact" variant="ghost">Try from here</orc-button>
    </div>
    <div class="turn-task" hidden>
      <p>A new worktree starts with the code and conversation through this reply. This run stays intact. Review starts at <code>${esc(version.base.slice(0, 10))}</code>.</p>
      <label for="turn-prompt">Task for the new build</label>
      <textarea id="turn-prompt" rows="3" maxlength="16000" autocomplete="off"></textarea>
      <p class="turn-error" role="alert"></p>
      <div class="turn-buttons">
        <orc-button data-cancel-try size="compact" variant="ghost">Cancel</orc-button>
        <orc-button data-start-try size="compact" variant="primary">Start build</orc-button>
      </div>
    </div>
    </section><div class="turn-patch"></div>`;
  body.scrollTop = 0;
  const task = body.querySelector('.turn-task');
  const prompt = task.querySelector('textarea');
  const error = task.querySelector('.turn-error');
  const begin = body.querySelector('[data-try-here]');
  const cancel = task.querySelector('[data-cancel-try]');
  const start = task.querySelector('[data-start-try]');
  const setOpen = open => {
    task.hidden = !open;
    begin.hidden = open;
    if (open) {
      prompt.value = draft.text;
      start.disabled = !prompt.value.trim() || prompt.value.length > prompt.maxLength;
      prompt.focus({ preventScroll: true });
      prompt.select();
    } else begin.focus();
  };
  begin.addEventListener('click', () => setOpen(true));
  cancel.addEventListener('click', () => {
    drafts.delete(key);
    draft.text = version.task;
    draft.requestId = null;
    error.replaceChildren();
    start.hidden = false;
    start.textContent = 'Start build';
    setOpen(false);
  });
  prompt.addEventListener('input', () => {
    draft.text = prompt.value;
    draft.requestId = null;
    drafts.set(key, draft);
    if (drafts.size > 20) drafts.delete(drafts.keys().next().value);
    error.replaceChildren();
    start.hidden = false;
    start.textContent = 'Start build';
    start.disabled = !prompt.value.trim();
  });
  start.addEventListener('click', async () => {
    if (start.disabled || draft.busy || !prompt.value.trim()) return;
    draft.busy = true;
    draft.requestId ??= newRequestId().replaceAll('-', '');
    drafts.set(key, draft);
    start.disabled = cancel.disabled = prompt.disabled = true;
    start.textContent = 'Starting…';
    error.replaceChildren();
    try {
      const result = await fetch(`/runs/${runId}/fork`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: prompt.value.trim(), version: id, requestId: draft.requestId }),
      });
      const data = await result.json();
      if (!result.ok || !data.childRunId) {
        error.textContent = data.error || 'Orc could not start this build.';
        if (data.childRunId) {
          const link = document.createElement('a');
          link.href = '#' + encodeURIComponent(data.childRunId);
          link.textContent = 'Open the new run';
          error.append(' ', link);
          // A confirmed setup failure never ran an agent. A retry may
          // reserve a fresh checkout. An uncertain launch keeps its ID.
          if (data.retryable) draft.requestId = null;
          else start.hidden = true;
        }
        return;
      }
      await refresh({ force: true });
      drafts.delete(key);
      if (task.isConnected) location.hash = encodeURIComponent(data.childRunId);
    } catch {
      error.textContent = 'Orc could not confirm the start. Retry to check the same request.';
    } finally {
      draft.busy = false;
      start.disabled = cancel.disabled = prompt.disabled = false;
      start.textContent = 'Retry';
    }
  });
  diff.renderTurnPatch(body.querySelector('.turn-patch'), api, version.patch);
  if (edit || drafts.has(key)) setOpen(true);
}
