// Conversations a package's agent keeps outside Orc, such as Amp threads no
// run started. A plugin can offer its own list in the computer menu.
import { esc } from './core.js';
import { confirmChange } from './confirm-change.js';
import { loadStyles } from './lazy-css.js';

const lists = new Map();

// A launch may outlive the thread list, the account, or the plugin itself.
// Never use a URL supplied in a task description or a conversation.
export const ampThreadUrl = id => /^T-[a-zA-Z0-9-]{8,64}$/.test(id) ? 'https://ampcode.com/threads/' + id : '';
export function ampThreadLink(id, { opened = false, external = false } = {}) {
  const url = ampThreadUrl(id);
  if (!url) return '';
  const source = lists.get('amp');
  const attrs = opened ? `class="opened-button is-quiet" data-focus-key="thread-${id}"` : '';
  if (opened && !external && !source?.error && source?.rows.some(row => row.id === id && row.thread.href)) {
    return `<a ${attrs} href="#amp-thread/${id}">Open thread</a>`;
  }
  return `<a ${attrs} href="${url}" target="_blank" rel="noopener noreferrer" title="Open in Amp in a new tab">Open in Amp
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></a>`;
}

export function competingAmpPr(meta) {
  const amp = meta?.ampThread;
  return Boolean(meta?.openedByRun && amp?.remote?.state === 'open' && !amp.prHead);
}

// The run and its opening chat must describe the same choice. This link
// opens the PR manager, where the usual review and confirmation still apply.
export function ampReturnHtml(meta, local = false) {
  const amp = meta.ampThread;
  if (!meta.openedByRun || !amp?.head) return '';
  const { branchHead, prHead, url, state } = amp.remote || {};
  const pr = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/([1-9]\d*)$/.exec(url || '');
  const commit = sha => '<code>' + esc(sha.slice(0, 8)) + '</code>';
  const lines = [];
  if (amp.unlisted) lines.push('Amp no longer lists this thread. Orc couldn’t check later work.');
  if (amp.unlisted || pr || (branchHead && branchHead !== amp.head)) lines.push('Last verified in Amp ' + commit(amp.head) + '.');
  if (branchHead && branchHead !== amp.head && branchHead !== prHead) lines.push('Remote branch ' + commit(branchHead) + '.');
  if (pr && prHead) {
    const link = '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">PR #' + pr[2] + '</a>';
    lines.push(link + ' at ' + commit(prHead) + (state === 'merged' ? ' merged. Orc retired the local copy.'
      : state === 'unconfirmed' ? ' merged, but Orc couldn’t confirm it belongs to this task. Compare the changes before shipping.'
        : state === 'closed' ? ' is closed.' : ' is open.'));
    if (state === 'closed' && meta.status === 'awaiting-gate') lines.push('Use Re-verify if Ship asks you to refresh.');
    if (competingAmpPr(meta)) {
      lines.push('<a href="#prs/' + pr[1] + '/' + pr[2] + '">Review in Orc</a>.');
      if (local && !amp.blocked && meta.phase === 'ship-review' && meta.status === 'awaiting-gate' && meta.gateDigest) {
        lines.push('<orc-button variant="ghost" size="compact" data-use-local>Use local run</orc-button><span role="status"></span>');
      } else lines.push('To use the local copy, open the run at Ship.');
    }
  }
  if (!amp.blocked && amp.unlisted && meta.status === 'escalated') lines.push('Ask this run to reopen Ship review.');
  if (amp.blocked && state !== 'merged') lines.push(esc(amp.blocked));
  return lines.join(' ');
}

export function bindAmpChoice(host, runId, meta) {
  const button = host.querySelector('[data-use-local]');
  if (!button) return;
  const { id, remote: { url, prHead: head } } = meta.ampThread;
  const digest = meta.gateDigest, number = url.split('/').pop();
  button.onclick = async () => {
    if (button.disabled) return;
    const confirmed = await confirmChange({ heading: 'Close PR #' + number + ' to use the local run?',
      text: url + ' at ' + head.slice(0, 8) + ' will close without merging. The branch stays on GitHub. Re-verify this run before shipping.',
      ok: 'Close PR #' + number });
    if (!confirmed || !button.isConnected || button.disabled) return;
    button.disabled = true;
    const status = button.nextElementSibling;
    try {
      const response = await fetch('/api/amp-threads/' + encodeURIComponent(id) + '/close-pr', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId, digest, url, head, confirm: 'close-pr' }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw Error(result.error || 'Check the PR and refresh Ship.');
      status.textContent = 'PR closed. Re-verify this run before shipping.';
      button.remove();
    } catch (error) {
      status.textContent = ' ' + (error instanceof TypeError ? 'Check the PR and refresh Ship before retrying.' : error.message);
      button.disabled = false;
    }
  };
}

export function ampThreadNotice(id, message = 'This thread is unavailable in Orc.') {
  loadStyles(['/plugin-threads.css']);
  const notice = document.createElement('div');
  notice.className = 'thread-unavailable';
  notice.setAttribute('role', 'status');
  notice.innerHTML = `<span></span>${ampThreadLink(id)}`;
  notice.firstElementChild.textContent = message;
  return notice;
}

const seconds = stamp => Date.parse(stamp) / 1000;
const labels = { working: 'Running', merging: 'Merging', deploying: 'Deploying', waiting: 'Needs you',
  approval: 'Needs you', ready: 'Ready', replied: 'Replied', idle: 'Idle', error: 'Failed', stopped: 'Stopped' };
export const threadStateLabel = state => Object.hasOwn(labels, state) ? labels[state] : '';
export const threadRunning = state => ['working', 'merging', 'deploying'].includes(state);

// `meta` holds what the list's search, filters and groups read of a run.
// A thread can take another message even when its executor has stopped.
const listRow = (agent, thread, view) => ({
  id: thread.id,
  thread: { href: view ? `#${encodeURIComponent(view)}/${encodeURIComponent(thread.id)}` : '', url: thread.url, place: thread.place || '', messages: thread.messages || 0, state: thread.state || '',
    ...(thread.galleryImage ? { galleryImage: thread.galleryImage, source: agent === 'amp' ? 'Amp' : agent } : {}),
    archiveKey: thread.archiveKey, needsReply: !!thread.attention, started: seconds(thread.startedAt) || seconds(thread.updatedAt) || 0 },
  mtime: seconds(thread.updatedAt),
  meta: { title: thread.title, sourceRef: agent, harness: agent, projectContext: thread.project || '',
    sessionAlive: true, sessionActivity: threadRunning(thread.state) ? 'running' : 'idle' },
});

let selected = null;
export const threadSources = () => [...lists.values()].filter(list => list.label);
export const activeThreadSource = () => lists.get(selected);
export function selectThreadSource(plugin) {
  if (selected === plugin || (plugin && !lists.get(plugin)?.label)) return;
  selected = plugin;
  document.dispatchEvent(new CustomEvent('orc:thread-source'));
}

export function setPluginThreads(plugin, agent, threads, view = '', source = {}) {
  const signature = threads.length || source.label ? JSON.stringify([agent, threads, view, source]) : undefined;
  if (lists.get(plugin)?.signature === signature) return;
  if (signature) lists.set(plugin, { ...source, plugin, agent, signature, rows: threads.map(thread => listRow(agent, thread, view)) });
  else lists.delete(plugin);
  if (selected === plugin && !source.label) selectThreadSource(null);
  loadStyles(signature ? ['/plugin-threads.css'] : [])
    .then(() => document.dispatchEvent(new CustomEvent('orc:plugin-threads')));
}

// The page is going away and may be drawn a moment longer, so nothing redraws.
export const clearPluginThreads = () => lists.clear();

export const pluginThreads = ({ sharedOnly = false } = {}) =>
  [...lists.values()].flatMap(list => sharedOnly && list.label ? [] : list.rows);
