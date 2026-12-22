// Swarm tab side panel: Board (durable messages with @name wakeup) and
// Members (coordinator + workers, add/stop workers, jump to child chat).
import { esc } from './core.js';
import { autoGrow } from './prompt-composer.js';

const PLUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
const DOWN = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.2v9.4M4.2 9.2 8 13l3.8-3.8"/></svg>';
const SWARM_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 12h4a4 4 0 0 0 4-4V5h2M11 12a4 4 0 0 1 4 4v3h2"/></svg>';
const ROLES = [
  ['implementation', 'Implementation'],
  ['research', 'Research'],
  ['test', 'Test'],
  ['review', 'Review'],
  ['design', 'Design'],
  ['general', 'General'],
];

const STATE_LABEL = { working: 'Working', waiting: 'Waiting', done: 'Done', failed: 'Failed' };
const NEAR_BOTTOM_PX = 36;
const COMPOSE_MAX_PX = 160;
const MENTION_RE = /(^|[^\w.@])@([a-z][a-z0-9_-]{0,23})/gi;
const UL_ITEM_RE = /^\s*[-*]\s+(.+)$/;
const OL_ITEM_RE = /^\s*\d+[.)]\s+(.+)$/;
// A post longer than this shows its first lines and a Show all button.
const LONG_POST = 360;
const INDENTED_RE = /^\s{2,}(.+)$/;

function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

// Workers write markdown: show its **bold** and `code` instead of the marks.
function formatInline(text) {
  return linkMentions(text)
    .replace(/`([^`\n]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
}

export function linkMentions(text) {
  const source = String(text || '');
  let out = '';
  let last = 0;
  for (const match of source.matchAll(MENTION_RE)) {
    const start = match.index ?? 0;
    const pre = match[1];
    const handle = match[2];
    out += esc(source.slice(last, start + pre.length));
    out += `<button type="button" class="swarm-mention" data-swarm-mention="${esc(handle.toLowerCase())}">@${esc(handle)}</button>`;
    last = start + match[0].length;
  }
  out += esc(source.slice(last));
  return out;
}

export function formatSwarmPostBody(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let para = [];
  let list = null;

  const flushPara = () => {
    if (!para.length) return;
    blocks.push(`<p class="swarm-post-body">${para.map(line => formatInline(line)).join('<br>')}</p>`);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const items = list.items.map(parts => `<li>${parts.map(line => formatInline(line)).join('<br>')}</li>`).join('');
    blocks.push(`<${list.tag} class="swarm-post-list">${items}</${list.tag}>`);
    list = null;
  };

  for (const raw of lines) {
    if (!raw.trim()) {
      flushPara();
      flushList();
      continue;
    }
    const ul = UL_ITEM_RE.exec(raw);
    if (ul) {
      flushPara();
      if (list?.tag !== 'ul') {
        flushList();
        list = { tag: 'ul', items: [] };
      }
      list.items.push([ul[1]]);
      continue;
    }
    const ol = OL_ITEM_RE.exec(raw);
    if (ol) {
      flushPara();
      if (list?.tag !== 'ol') {
        flushList();
        list = { tag: 'ol', items: [] };
      }
      list.items.push([ol[1]]);
      continue;
    }
    const indented = list && INDENTED_RE.exec(raw);
    if (indented) {
      list.items.at(-1).push(indented[1]);
      continue;
    }
    flushList();
    para.push(raw);
  }
  flushPara();
  flushList();
  return blocks.join('');
}

export function formatWorkerSummary(progress = {}, fallbackMembers = []) {
  const counts = {
    working: Number(progress?.working) || 0,
    waiting: Number(progress?.waiting) || 0,
    done: Number(progress?.done) || 0,
    failed: Number(progress?.failed) || 0,
  };
  const total = counts.working + counts.waiting + counts.done + counts.failed;
  if (!total && fallbackMembers.length) {
    for (const member of fallbackMembers) {
      if (member.state === 'working') counts.working += 1;
      else if (member.state === 'done') counts.done += 1;
      else if (member.state === 'failed') counts.failed += 1;
      else counts.waiting += 1;
    }
  }
  const parts = [];
  if (counts.working) parts.push(`${counts.working} working`);
  if (counts.waiting) parts.push(`${counts.waiting} waiting`);
  if (counts.done) parts.push(`${counts.done} done`);
  if (counts.failed) parts.push(`${counts.failed} failed`);
  return parts.length ? parts.join(' · ') : 'None yet';
}

function formatBlockerHtml(blocker) {
  const reason = String(blocker?.reason || '');
  const handle = String(blocker?.handle || '').trim();
  const prefix = handle ? `@${handle}` : '';
  if (prefix && (reason === prefix || reason.startsWith(`${prefix} `))) {
    return `<strong>${esc(prefix)}</strong>${esc(reason.slice(prefix.length))}`;
  }
  return esc(reason);
}

function postKey(post, index) {
  return String(post?.id || `${post?.createdAt || ''}:${post?.author || ''}:${index}`);
}

function renderPostHtml(post, key, open = false) {
  const who = post.author === 'user' ? 'You' : post.author === 'coordinator' ? 'Coordinator' : `@${post.author}`;
  const kindClass = post.kind === 'blocker' ? ' is-blocker' : post.kind === 'handoff' ? ' is-handoff' : '';
  const kindPill = post.kind === 'handoff'
    ? '<span class="swarm-post-kind">Handoff</span>'
    : post.kind === 'blocker'
      ? '<span class="swarm-post-kind">Blocked</span>'
      : '';
  const stamp = formatTime(post.createdAt);
  const isLong = String(post.text || '').length > LONG_POST;
  return `<article class="swarm-post${kindClass}" data-swarm-post-id="${esc(key)}">
    <div class="swarm-post-head"><strong>${esc(who)}</strong>${kindPill}${stamp ? `<time>${esc(stamp)}</time>` : ''}</div>
    <div class="swarm-post-text"${isLong && !open ? ' data-clamped' : ''}>${formatSwarmPostBody(post.text)}</div>
    ${isLong || post.workerRunId ? `<div class="swarm-post-foot">
      ${isLong ? `<button type="button" class="swarm-link" data-swarm-expand="${esc(key)}" aria-expanded="${open}">${open ? 'Show less' : 'Show all'}</button>` : ''}
      ${post.workerRunId ? `<a class="swarm-link" href="#${encodeURIComponent(post.workerRunId)}">Open chat</a>` : ''}
    </div>` : ''}
  </article>`;
}

function isNearBottom(el) {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
}

export function mountSwarmPanel(host, { runId, onSelectMember, onToggleExpand, signal }) {
  let tab = 'board';
  let adding = false;
  let expanded = false;
  let board = { profile: 'Automatic', progress: { working: 0, waiting: 0, done: 0, failed: 0 }, members: [], posts: [], blockers: [], handoffs: [] };
  let fallbackMembers = [];
  let posting = false;
  let pollTimer = 0;

  let followBottom = true;
  let unreadCount = 0;
  let hasOpened = false;
  let boardLoaded = false;
  let programmaticScroll = false;
  let renderedPostKeys = [];
  let renderedPostSigs = [];
  const openPosts = new Set();
  let renderedBlockersSig = '';
  let renderedSummarySig = '';
  let renderedMembersSig = '';
  let seenPostIds = new Set();

  host.innerHTML = `
    <div class="swarm-panel" data-swarm-panel>
      <div class="swarm-panel-bar">
        <div class="swarm-panel-tabs" role="tablist" aria-label="Swarm panel">
          <button type="button" role="tab" class="swarm-panel-tab" data-swarm-tab="board" aria-selected="true">Board</button>
          <button type="button" role="tab" class="swarm-panel-tab" data-swarm-tab="members" aria-selected="false">Members <span data-swarm-count>1</span></button>
        </div>
        <button type="button" class="swarm-add-btn" data-swarm-add-toggle>${PLUS}<span>Add worker</span></button>
      </div>
      <form class="swarm-add-form" data-swarm-add-form hidden>
        <label class="swarm-field">
          <span>Handle</span>
          <input type="text" name="handle" placeholder="e.g. sweep" maxlength="24" autocomplete="off" spellcheck="false">
        </label>
        <label class="swarm-field">
          <span>Role</span>
          <orc-select name="role" aria-label="Worker role" value="research"></orc-select>
        </label>
        <label class="swarm-field">
          <span>Task</span>
          <textarea name="task" rows="2" placeholder="What should this worker do?" required></textarea>
        </label>
        <label class="swarm-field">
          <span>Files (optional, comma-separated)</span>
          <input type="text" name="files" placeholder="ui/foo.js, tests/foo.test.js" autocomplete="off" spellcheck="false">
        </label>
        <div class="swarm-add-actions">
          <orc-button type="submit" variant="primary" size="compact">Start worker</orc-button>
          <orc-button type="button" variant="ghost" size="compact" data-swarm-add-cancel>Cancel</orc-button>
        </div>
      </form>
      <div class="swarm-status" data-swarm-status-bar>
        <div class="swarm-summary">
          <span class="swarm-summary-text" data-swarm-summary><strong>Workers</strong> None yet</span>
          <button type="button" class="swarm-expand-btn" data-swarm-expand-toggle aria-pressed="false">Expand board</button>
        </div>
        <div class="swarm-blockers" data-swarm-blockers hidden></div>
      </div>
      <div class="swarm-board-pane" data-swarm-pane="board">
        <div class="swarm-log-wrap">
          <div class="swarm-log" data-swarm-log role="log" aria-live="polite"></div>
          <button type="button" class="swarm-jump-btn" data-swarm-jump hidden>${DOWN}<span data-swarm-jump-label>New messages</span></button>
        </div>
        <form class="swarm-compose" data-swarm-compose>
          <textarea rows="1" placeholder="@name to mention and wake a worker…" aria-label="Message the Swarm board" data-swarm-input></textarea>
          <orc-button type="submit" variant="primary" size="compact" class="swarm-post-btn" data-swarm-post>Post</orc-button>
        </form>
      </div>
      <div class="swarm-members-pane" data-swarm-pane="members" hidden>
        <ul class="swarm-members-list" data-swarm-members></ul>
      </div>
      <p class="swarm-panel-status" data-swarm-status role="status" hidden></p>
    </div>`;

  const roleSelect = host.querySelector('orc-select[name="role"]');
  if (roleSelect) {
    roleSelect.replaceChildren(...ROLES.map(([value, label]) =>
      new Option(label, value, value === 'research', value === 'research')));
    roleSelect.value = 'research';
    roleSelect.syncCustomSelect?.();
  }

  const logEl = host.querySelector('[data-swarm-log]');
  const jumpBtn = host.querySelector('[data-swarm-jump]');
  const jumpLabel = host.querySelector('[data-swarm-jump-label]');
  const summaryEl = host.querySelector('[data-swarm-summary]');
  const expandBtn = host.querySelector('[data-swarm-expand-toggle]');
  const blockersEl = host.querySelector('[data-swarm-blockers]');
  const membersEl = host.querySelector('[data-swarm-members]');
  const countEl = host.querySelector('[data-swarm-count]');
  const statusEl = host.querySelector('[data-swarm-status]');
  const addForm = host.querySelector('[data-swarm-add-form]');
  const inputEl = host.querySelector('[data-swarm-input]');
  const boardPane = host.querySelector('[data-swarm-pane="board"]');
  const membersPane = host.querySelector('[data-swarm-pane="members"]');

  function setStatus(text, isError = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-error', isError);
    statusEl.hidden = !text;
  }

  function updateJumpButton() {
    const show = !followBottom && unreadCount > 0;
    jumpBtn.hidden = !show;
    if (show) {
      jumpLabel.textContent = unreadCount === 1 ? '1 new message' : `${unreadCount} new messages`;
    }
  }

  function scrollToBottom() {
    programmaticScroll = true;
    logEl.scrollTop = logEl.scrollHeight;
    queueMicrotask(() => { programmaticScroll = false; });
  }

  function syncExpandButton() {
    expandBtn.textContent = expanded ? 'Show map' : 'Expand board';
    expandBtn.setAttribute('aria-pressed', String(expanded));
  }

  function syncComposerHeight() {
    autoGrow(inputEl, { maxHeight: COMPOSE_MAX_PX });
  }

  function updatePosts(posts) {
    const keys = posts.map(postKey);
    const sigs = posts.map((post, i) => JSON.stringify([post.author, post.kind, post.createdAt, post.text, post.workerRunId, openPosts.has(postKey(post, i))]));
    const newCount = boardLoaded
      ? keys.reduce((count, key) => count + (seenPostIds.has(key) ? 0 : 1), 0)
      : 0;
    for (const key of keys) seenPostIds.add(key);

    if (!posts.length) {
      if (renderedPostKeys.length || !logEl.querySelector('.swarm-empty')) {
        logEl.innerHTML = `<p class="swarm-empty">${SWARM_ICON}<span>No board messages yet. Post a note with <code>@name</code> to steer a worker.</span></p>`;
      }
      renderedPostKeys = [];
      renderedPostSigs = [];
      followBottom = true;
      unreadCount = 0;
      updateJumpButton();
      return;
    }

    const hadEmpty = Boolean(logEl.querySelector('.swarm-empty'));
    const isPrefix = !hadEmpty
      && renderedPostKeys.length <= keys.length
      && renderedPostKeys.every((key, i) => key === keys[i] && renderedPostSigs[i] === sigs[i]);

    const prevTop = logEl.scrollTop;
    const activeMention = logEl.contains(document.activeElement) ? document.activeElement : null;
    const focusPostId = activeMention?.closest('[data-swarm-post-id]')?.dataset.swarmPostId || '';
    const focusMention = activeMention?.dataset?.swarmMention || '';

    if (isPrefix) {
      if (keys.length > renderedPostKeys.length) {
        const frag = document.createElement('template');
        frag.innerHTML = posts.slice(renderedPostKeys.length)
          .map((post, i) => renderPostHtml(post, keys[renderedPostKeys.length + i], openPosts.has(keys[renderedPostKeys.length + i])))
          .join('');
        logEl.appendChild(frag.content);
      }
    } else if (sigs.length !== renderedPostSigs.length || sigs.some((sig, i) => sig !== renderedPostSigs[i])) {
      logEl.innerHTML = posts.map((post, i) => renderPostHtml(post, keys[i], openPosts.has(keys[i]))).join('');
      if (focusPostId && focusMention) {
        const restored = logEl.querySelector(
          `[data-swarm-post-id="${CSS.escape(focusPostId)}"] [data-swarm-mention="${CSS.escape(focusMention)}"]`,
        );
        restored?.focus?.({ preventScroll: true });
      }
    }

    renderedPostKeys = keys;
    renderedPostSigs = sigs;

    if (!hasOpened) {
      followBottom = true;
      unreadCount = 0;
      scrollToBottom();
      if (logEl.clientHeight > 0) hasOpened = true;
    } else if (followBottom) {
      unreadCount = 0;
      scrollToBottom();
    } else {
      if (!isPrefix) logEl.scrollTop = prevTop;
      if (newCount > 0) unreadCount += newCount;
    }
    updateJumpButton();
  }

  function updateMembers(members) {
    const sig = JSON.stringify(members.map(m => [m.id, m.taskId, m.handle, m.role, m.model, m.effort, m.state, m.runId, m.isCoordinator]));
    if (sig === renderedMembersSig) return;
    renderedMembersSig = sig;

    const active = membersEl.contains(document.activeElement) ? document.activeElement : null;
    const focusSelect = active?.dataset?.swarmSelect || '';
    const focusStop = active?.dataset?.swarmStop || '';
    const focusLink = active?.matches?.('a.swarm-link')
      ? active.closest('[data-swarm-member]')?.dataset.swarmMember || ''
      : '';

    membersEl.innerHTML = members.map(member => {
      const label = STATE_LABEL[member.state] || 'Waiting';
      const canStop = !member.isCoordinator && (member.state === 'working' || member.state === 'waiting') && member.taskId;
      return `<li class="swarm-member" data-swarm-member="${esc(member.handle)}">
        <button type="button" class="swarm-member-pick" data-swarm-select="${esc(member.handle)}">
          <span class="swarm-member-main">
            <strong>${esc(member.isCoordinator ? 'Coordinator' : `@${member.handle}`)}</strong>
            <small>${esc([member.role, member.model, member.effort].filter(Boolean).join(' · '))}</small>
          </span>
          <span class="swarm-state-tag" data-state="${esc(member.state)}">${esc(label)}</span>
        </button>
        <div class="swarm-member-actions">
          ${member.runId ? `<a class="swarm-link" href="#${encodeURIComponent(member.runId)}">Open chat</a>` : ''}
          ${canStop ? `<button type="button" class="swarm-stop-btn" data-swarm-stop="${esc(member.taskId)}">Stop</button>` : ''}
        </div>
      </li>`;
    }).join('');

    if (focusSelect) {
      membersEl.querySelector(`[data-swarm-select="${CSS.escape(focusSelect)}"]`)?.focus?.({ preventScroll: true });
    } else if (focusStop) {
      membersEl.querySelector(`[data-swarm-stop="${CSS.escape(focusStop)}"]`)?.focus?.({ preventScroll: true });
    } else if (focusLink) {
      membersEl.querySelector(`[data-swarm-member="${CSS.escape(focusLink)}"] a.swarm-link`)?.focus?.({ preventScroll: true });
    }
  }

  function render() {
    host.querySelectorAll('[data-swarm-tab]').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.swarmTab === tab));
    });
    const wasBoardHidden = boardPane.hidden;
    boardPane.hidden = tab !== 'board';
    membersPane.hidden = tab !== 'members';
    addForm.hidden = !adding;
    syncExpandButton();

    const serverMembers = board.members || [];
    const seenIds = new Set(serverMembers.map(m => m.runId || m.taskId || m.id).filter(Boolean));
    const mergedMembers = [
      ...serverMembers,
      ...fallbackMembers.filter(m => !seenIds.has(m.id)),
    ];
    countEl.textContent = String(mergedMembers.length || 1);

    const summaryText = formatWorkerSummary(board.progress, fallbackMembers);
    if (summaryText !== renderedSummarySig) {
      renderedSummarySig = summaryText;
      summaryEl.innerHTML = `<strong>Workers</strong> ${esc(summaryText)}`;
    }

    const blockers = board.blockers || [];
    const blockersSig = JSON.stringify(blockers.map(b => [b.handle, b.reason]));
    if (blockersSig !== renderedBlockersSig) {
      renderedBlockersSig = blockersSig;
      blockersEl.hidden = !blockers.length;
      blockersEl.innerHTML = blockers.map(b =>
        `<p class="swarm-blocker-line">${formatBlockerHtml(b)}</p>`).join('');
    }

    updatePosts(board.posts || []);
    updateMembers(mergedMembers);

    if (wasBoardHidden && !boardPane.hidden && followBottom) {
      scrollToBottom();
    }
  }

  async function refresh() {
    if (signal?.aborted) return;
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/board`, { cache: 'no-store', signal });
      if (!res.ok) return;
      board = await res.json();
      boardLoaded = true;
      render();
      host.dispatchEvent(new CustomEvent('swarm-board-updated', { detail: board, bubbles: true }));
    } catch {}
  }

  const resizeObserver = new ResizeObserver(() => {
    if (boardPane.hidden) return;
    syncComposerHeight();
    if (followBottom && renderedPostKeys.length) {
      scrollToBottom();
      if (!hasOpened && logEl.clientHeight > 0) hasOpened = true;
    }
  });
  resizeObserver.observe(logEl);
  signal?.addEventListener('abort', () => resizeObserver.disconnect(), { once: true });

  logEl.addEventListener('scroll', () => {
    if (programmaticScroll) return;
    if (isNearBottom(logEl)) {
      followBottom = true;
      unreadCount = 0;
      updateJumpButton();
    } else {
      followBottom = false;
    }
  }, { signal });

  inputEl.addEventListener('input', syncComposerHeight, { signal });

  host.addEventListener('click', async event => {
    const tabBtn = event.target.closest('[data-swarm-tab]');
    if (tabBtn) {
      tab = tabBtn.dataset.swarmTab;
      render();
      return;
    }
    if (event.target.closest('[data-swarm-expand-toggle]')) {
      expanded = !expanded;
      syncExpandButton();
      onToggleExpand?.(expanded);
      syncComposerHeight();
      if (followBottom && renderedPostKeys.length) scrollToBottom();
      return;
    }
    if (event.target.closest('[data-swarm-jump]')) {
      followBottom = true;
      unreadCount = 0;
      updateJumpButton();
      scrollToBottom();
      return;
    }
    if (event.target.closest('[data-swarm-add-toggle]')) {
      adding = !adding;
      render();
      if (adding) addForm.querySelector('input[name="handle"]')?.focus();
      return;
    }
    if (event.target.closest('[data-swarm-add-cancel]')) {
      adding = false;
      render();
      return;
    }
    const mentionBtn = event.target.closest('[data-swarm-mention]');
    if (mentionBtn) {
      const handle = mentionBtn.dataset.swarmMention;
      onSelectMember?.(handle);
      if (inputEl) {
        const prefix = inputEl.value && !/\s$/.test(inputEl.value) ? ' ' : '';
        inputEl.value += `${prefix}@${handle} `;
        syncComposerHeight();
        inputEl.focus();
      }
      return;
    }
    const expandPost = event.target.closest('[data-swarm-expand]');
    if (expandPost) {
      const id = expandPost.dataset.swarmExpand;
      if (!openPosts.delete(id)) openPosts.add(id);
      refresh();
      return;
    }
    const selectBtn = event.target.closest('[data-swarm-select]');
    if (selectBtn) {
      onSelectMember?.(selectBtn.dataset.swarmSelect);
      return;
    }
    const stopBtn = event.target.closest('[data-swarm-stop]');
    if (stopBtn) {
      const taskId = stopBtn.dataset.swarmStop;
      stopBtn.disabled = true;
      setStatus('Stopping worker…');
      try {
        const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/workers/stop`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ taskId, reason: 'Stopped from Swarm tab' }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Could not stop worker');
        setStatus('');
        await refresh();
      } catch (err) {
        stopBtn.disabled = false;
        setStatus(err.message || 'Could not stop worker.', true);
      }
    }
  }, { signal });

  host.querySelector('[data-swarm-compose]').addEventListener('submit', async event => {
    event.preventDefault();
    if (posting) return;
    const text = inputEl.value.trim();
    if (!text) return;
    posting = true;
    setStatus('Posting…');
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/board`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, kind: 'user' }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not post message');
      inputEl.value = '';
      syncComposerHeight();
      followBottom = true;
      unreadCount = 0;
      setStatus('');
      await refresh();
      inputEl.focus();
    } catch (err) {
      setStatus(err.message || 'Could not post message.', true);
    } finally {
      posting = false;
    }
  }, { signal });

  inputEl.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      host.querySelector('[data-swarm-compose]').requestSubmit();
    }
  }, { signal });

  addForm.addEventListener('submit', async event => {
    event.preventDefault();
    const form = new FormData(addForm);
    const task = String(form.get('task') || '').trim();
    const role = roleSelect?.value || 'research';
    const handle = String(form.get('handle') || '').trim();
    const rawFiles = String(form.get('files') || '').trim();
    const files = rawFiles ? rawFiles.split(',').map(s => s.trim()).filter(Boolean) : [];
    if (!task) return;
    setStatus('Starting worker…');
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/workers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task, role, ...(handle ? { handle } : {}), files,
          isolation: 'worktree', mode: 'async',
          clientRequestId: `swarm-ui-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'Could not add worker');
      addForm.reset();
      if (roleSelect) roleSelect.value = 'research';
      adding = false;
      setStatus('');
      await refresh();
    } catch (err) {
      setStatus(err.message || 'Could not add worker.', true);
    }
  }, { signal });

  render();
  refresh();
  pollTimer = setInterval(refresh, 4000);
  signal?.addEventListener('abort', () => clearInterval(pollTimer), { once: true });

  return {
    refresh,
    setExpanded(next) {
      expanded = Boolean(next);
      syncExpandButton();
      onToggleExpand?.(expanded);
      syncComposerHeight();
      if (followBottom && renderedPostKeys.length) scrollToBottom();
    },
    setCrewMembers(agents = []) {
      fallbackMembers = agents.map(agent => ({
        id: agent.id,
        handle: String(agent.handle || agent.name || agent.title || agent.id).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 24) || 'worker',
        role: agent.role || 'subagent',
        model: agent.model || '',
        effort: agent.effort || '',
        state: agent.state === 'done'
          ? 'done'
          : agent.state === 'working' || agent.state === 'running'
            ? 'working'
            : agent.state === 'failed'
              ? 'failed'
              : 'waiting',
        runId: agent.runId || null,
        isCoordinator: false,
      }));
      render();
    },
    getBoard: () => board,
    destroy: () => {
      clearInterval(pollTimer);
      resizeObserver.disconnect();
    },
  };
}
