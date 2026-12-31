// The Agents side panel shares one run-scoped snapshot across all three tabs.
import { esc } from './core.js';
import { countedRing } from './counted-ring.js';
import { swarmCounts, swarmMemberState } from './swarm-summary.js';
import { mountSwarmGraph, swarmBee } from './swarm-graph.js';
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

const STATE_LABEL = { working: 'Working', waiting: 'Waiting', done: 'Done', stopped: 'Stopped', failed: 'Failed' };
const THREAD_STATE_LABEL = {
  failed: 'Failed',
  blocked: 'Blocked',
  waiting: 'Waiting',
  review: 'Review',
  working: 'Working',
  done: 'Done',
};
const ATTENTION_LABEL = {
  stalled: 'Stalled',
  failed: 'Failed',
  blocked: 'Blocked',
  waiting: 'Waiting',
  review: 'Review',
};
const MISSING_PICTURE = '<span class="swarm-reel-placeholder">Picture unavailable</span>';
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

export function formatWorkerSummary(counts) {
  return Object.keys(STATE_LABEL)
    .filter(state => Number(counts[state]))
    .map(state => `${counts[state]} ${state}`).join(' · ') || 'None yet';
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

export function swarmPosts(posts) {
  return posts.map((post, index) => {
    const mentions = Array.isArray(post.mentions) ? post.mentions
      : Array.from(String(post.text || '').matchAll(MENTION_RE), match => match[2]);
    const recipients = new Set(mentions.map(name => String(name).toLowerCase()).filter(name => /^[a-z][\w-]{0,23}$/.test(name)));
    return {
      ...post, author: String(post.author || 'coordinator'), mentions: [...recipients],
      seq: Number.isSafeInteger(post.seq) && post.seq > 0 ? post.seq : index + 1,
      id: String(post.id || `${post.createdAt || ''}:${post.author || ''}:${index}`),
    };
  });
}

export function filterSwarmPosts(posts, query, from, to) {
  const needle = query.trim().toLowerCase();
  return posts.filter(post => (!from || from === post.author) && (!to || post.mentions.includes(to))
    && (!needle || `#${post.seq} @${post.author} ${post.mentions.map(m => '@' + m).join(' ')} ${post.text}`.toLowerCase().includes(needle)));
}

export function swarmMembers(members, crew) {
  const seen = new Set(members.flatMap(m => [m.id, m.taskId, m.runId]).filter(Boolean));
  const all = members.map(m => ({ ...m, state: swarmMemberState(m) }));
  for (const agent of crew) {
    if (seen.has(agent.id) || seen.has(agent.runId) || seen.has(agent.id?.replace(/^task:/, ''))) continue;
    all.push(agent);
    if (agent.runId) seen.add(agent.runId);
    seen.add(agent.id);
  }
  const order = Object.keys(STATE_LABEL);
  const rank = m => m.isCoordinator ? -1 : order.indexOf(m.state);
  return all.sort((a, b) => rank(a) - rank(b));
}

function renderPostHtml(post, open = false, preview = false) {
  const key = post.id;
  const who = post.author === 'user' ? 'You' : `@${post.author}`;
  const recipients = post.mentions.length ? `<span class="swarm-recipients">→ ${post.mentions.map(name => '@' + esc(name)).join(' ')}</span>` : '';
  const kindClass = post.kind === 'blocker' ? ' is-blocker' : post.kind === 'handoff' ? ' is-handoff' : '';
  const kindPill = post.kind === 'handoff'
    ? '<span class="swarm-post-kind">Handoff</span>'
    : post.kind === 'blocker'
      ? '<span class="swarm-post-kind">Blocked</span>'
      : '';
  const stamp = formatTime(post.createdAt);
  const isLong = String(post.text || '').length > LONG_POST;
  const body = preview ? `<p class="swarm-post-body">${esc(String(post.text || '').slice(0, 360))}${isLong ? '…' : ''}</p>`
    : formatSwarmPostBody(post.text);
  return `<article class="swarm-post${kindClass}" ${preview ? '' : `tabindex="-1" data-swarm-post-id="${esc(key)}"`}>
    <span class="swarm-bee" aria-hidden="true">${swarmBee(post.author)}</span>
    <div>
      <div class="swarm-post-head"><strong>${esc(who)}</strong>${recipients}${kindPill}<time>#${post.seq}${stamp ? ' · ' + esc(stamp) : ''}</time></div>
      <div class="swarm-post-text"${isLong && !open && !preview ? ' data-clamped' : ''}>${body}</div>
      ${preview ? `<button type="button" class="swarm-link" data-reveal>Show post #${post.seq} on Board</button>`
        : isLong || post.workerRunId ? `<div class="swarm-post-foot">
        ${isLong ? `<button type="button" class="swarm-link" data-swarm-expand="${esc(key)}" aria-expanded="${open}">${open ? 'Show less' : 'Show all'}</button>` : ''}
        ${post.workerRunId ? `<a class="swarm-link" href="#${encodeURIComponent(post.workerRunId)}">Open chat</a>` : ''}
      </div>` : ''}
    </div>
  </article>`;
}

function isNearBottom(el) {
  return el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_BOTTOM_PX;
}

export function resolveSwarmOverview(board, members = [], fallbackTitle = '') {
  const raw = board?.overview;
  if (raw && typeof raw === 'object') {
    const frames = Array.isArray(raw.reel?.frames) ? raw.reel.frames : [];
    return {
      hasPlan: Boolean(raw.hasPlan),
      goal: raw.goal || { title: fallbackTitle || 'Swarm', line: '' },
      phase: raw.phase || 'Active',
      stalled: Boolean(raw.stalled),
      threads: Array.isArray(raw.threads) ? raw.threads : [],
      attention: Array.isArray(raw.attention) ? raw.attention : [],
      reel: { frames },
    };
  }
  const workers = (members || []).filter(m => !m.isCoordinator);
  const posts = Array.isArray(board?.posts) ? board.posts : [];
  const blockers = Array.isArray(board?.blockers) ? board.blockers : [];
  const blockerByHandle = new Map(blockers.map(b => [b.handle, b]));
  const threads = workers.map(w => {
    const ownedPosts = posts.filter(p => p.author === w.handle || (p.mentions || []).includes(w.handle));
    const latest = ownedPosts.at(-1);
    const blocked = blockerByHandle.has(w.handle);
    const state = w.state === 'failed' ? 'failed'
      : blocked ? 'blocked'
      : w.state === 'done' ? 'done'
      : w.state === 'waiting' ? 'waiting'
      : w.role === 'review' ? 'review'
      : 'working';
    return {
      id: `t-${w.handle}`,
      title: w.title || `@${w.handle}`,
      goal: '',
      now: blocked ? blockerByHandle.get(w.handle).reason : (latest?.text || w.task || ''),
      state,
      owners: [w.handle],
      postCount: ownedPosts.length,
      latestSeq: latest?.seq || null,
      stepsDone: w.state === 'done' ? 1 : 0,
      stepsTotal: 1,
    };
  });
  const attention = blockers.map(b => {
    const latest = [...posts].reverse().find(p => p.author === b.handle || (p.mentions || []).includes(b.handle));
    return {
      id: `att-wait-${b.handle}`,
      kind: 'waiting',
      severity: 'med',
      title: b.reason || `@${b.handle} is waiting`,
      detail: '',
      handle: b.handle,
      seq: latest?.seq || null,
    };
  });
  const done = workers.filter(w => w.state === 'done').length;
  const working = workers.filter(w => w.state === 'working').length;
  const line = !workers.length
    ? 'Waiting for the Orchestrator to assign work.'
    : done === workers.length
      ? `All ${done} worker${done === 1 ? '' : 's'} finished.`
      : `${done} of ${workers.length} done; ${working} active.`;
  return {
    hasPlan: false,
    goal: { title: fallbackTitle || 'Swarm', line },
    phase: working ? 'In progress' : (workers.length && done === workers.length ? 'Complete' : 'Active'),
    stalled: false,
    threads,
    attention,
    reel: { frames: [] },
  };
}

export function renderOverviewHtml(overview, { selectedFrame = -1 } = {}) {
  const goalTitle = overview?.goal?.title || '';
  const goalLine = overview?.goal?.line || goalTitle || 'Waiting for the Orchestrator to assign work.';
  const threads = overview?.threads || [];
  const attention = overview?.attention || [];
  const frames = overview?.reel?.frames || [];
  const phaseMeta = [
    overview?.phase || '',
    threads.length ? `${threads.length} thread${threads.length === 1 ? '' : 's'}` : '',
  ].filter(Boolean).join(' · ');

  const goalHtml = `<section class="swarm-ov-section">
    <div class="swarm-ov-head">
      <h3>Goal</h3>
      ${phaseMeta ? `<span class="swarm-ov-meta">${esc(phaseMeta)}</span>` : ''}
    </div>
    <p class="swarm-ov-goal">${esc(goalLine)}</p>
  </section>`;

  const attentionHtml = attention.length ? `<section class="swarm-ov-section">
    <div class="swarm-ov-head">
      <h3>Needs attention</h3>
      <span class="swarm-ov-meta">${attention.length} item${attention.length === 1 ? '' : 's'}</span>
    </div>
    <div class="swarm-ov-attention-list">
      ${attention.map(item => {
        const kind = item.kind || 'review';
        const tag = ATTENTION_LABEL[kind] || 'Note';
        const text = item.detail ? `${item.title} — ${item.detail}` : item.title;
        return `<div class="swarm-ov-attention" data-kind="${esc(kind)}">
          <div class="swarm-ov-attention-copy">
            <span class="swarm-ov-tag" data-kind="${esc(kind)}">${esc(tag)}</span>
            <span>${linkMentions(text)}</span>
          </div>
          <div class="swarm-ov-attention-actions">
            ${item.canNudge ? '<button type="button" class="swarm-ov-action" data-swarm-nudge>Nudge</button>' : ''}
            ${item.seq ? `<button type="button" class="swarm-ov-jump" data-swarm-jump-seq="${esc(String(item.seq))}">Post #${esc(String(item.seq))} →</button>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
  </section>` : '';

  const threadsHtml = `<section class="swarm-ov-section">
    <div class="swarm-ov-head">
      <h3>Outcome threads</h3>
      <span class="swarm-ov-meta">${threads.length ? 'Grouped by outcome' : 'None yet'}</span>
    </div>
    ${threads.length ? `<div class="swarm-ov-threads">
      ${threads.map(thread => {
        const state = thread.state || 'working';
        const stateText = THREAD_STATE_LABEL[state] || 'Active';
        const hasSteps = Number.isInteger(thread.stepsTotal) && thread.stepsTotal > 0;
        const done = hasSteps ? Math.min(thread.stepsTotal, Math.max(0, Number(thread.stepsDone) || 0)) : 0;
        const ratio = hasSteps ? `${done}/${thread.stepsTotal}` : '';
        const pct = hasSteps ? Math.round((done / thread.stepsTotal) * 100) : (state === 'done' ? 100 : state === 'working' ? 50 : 25);
        const owners = (thread.owners || []).map(h =>
          `<button type="button" class="swarm-mention" data-swarm-mention="${esc(h)}">@${esc(h)}</button>`).join(' ');
        const postsLink = thread.latestSeq
          ? `<button type="button" class="swarm-ov-jump" data-swarm-jump-seq="${esc(String(thread.latestSeq))}">${thread.postCount || 1} post${(thread.postCount || 1) === 1 ? '' : 's'} →</button>`
          : '';
        return `<article class="swarm-ov-thread" data-state="${esc(state)}">
          <div class="swarm-ov-thread-top">
            <strong>${esc(thread.title)}</strong>
            <span class="swarm-ov-state" data-state="${esc(state)}">${esc(ratio ? `${stateText} · ${ratio}` : stateText)}</span>
          </div>
          <div class="swarm-ov-bar" aria-hidden="true"><span data-state="${esc(state)}" style="width:${pct}%"></span></div>
          ${thread.now ? `<p class="swarm-ov-now">${esc(thread.now)}</p>` : ''}
          ${(owners || postsLink) ? `<div class="swarm-ov-thread-foot">
            <span class="swarm-ov-owners">${owners}</span>
            ${postsLink}
          </div>` : ''}
        </article>`;
      }).join('')}
    </div>` : '<p class="swarm-ov-empty">No outcome threads yet. Workers will appear here once assigned.</p>'}
  </section>`;

  let reelHtml = '';
  if (frames.length) {
    const activeIdx = selectedFrame >= 0 && selectedFrame < frames.length ? selectedFrame : frames.length - 1;
    const active = frames[activeIdx];
    const activeLabel = active.seq ? `#${active.seq} · ${active.caption}` : active.caption;
    reelHtml = `<section class="swarm-ov-section">
      <div class="swarm-ov-head">
        <h3>Progress reel</h3>
        <span class="swarm-ov-meta">Frame ${activeIdx + 1} of ${frames.length}</span>
      </div>
      <div class="swarm-reel-strip" role="list">
        ${frames.map((frame, index) => {
          const pressed = index === activeIdx;
          const thumb = frame.url
            ? `<img src="${esc(frame.url)}" alt="${esc(frame.caption || '')}" loading="lazy">`
            : MISSING_PICTURE;
          return `<button type="button" class="swarm-reel-shot" data-swarm-reel-frame="${index}" aria-pressed="${pressed}">
            <span class="swarm-reel-thumb">${thumb}</span>
            <span class="swarm-reel-meta">
              <span class="swarm-reel-name">${esc(frame.caption || 'Shot')}</span>
              ${frame.seq ? `<span class="swarm-reel-seq">#${esc(String(frame.seq))}</span>` : ''}
            </span>
          </button>`;
        }).join('')}
      </div>
      <div class="swarm-reel-caption">
        <span>${esc(activeLabel)}</span>
        ${active.seq ? `<button type="button" class="swarm-ov-jump" data-swarm-jump-seq="${esc(String(active.seq))}">Post #${esc(String(active.seq))} →</button>` : ''}
      </div>
    </section>`;
  }

  return `${goalHtml}${attentionHtml}${threadsHtml}${reelHtml}`;
}

export function mountSwarmPanel(host, { runId, title, onSelectMember, onToggleExpand, signal }) {
  let tab = 'board';
  let userPickedTab = false;
  let selectedReelFrame = -1;
  let adding = false;
  let expanded = false;
  let board = { profile: 'Automatic', progress: { working: 0, waiting: 0, done: 0, failed: 0 }, members: [], posts: [], blockers: [], handoffs: [] };
  let fallbackMembers = [];
  let posting = false;
  let pollTimer = 0;

  let followBottom = true;
  let stale = false;
  let filtersOpen = false;
  let members = [];
  let reveal = null;
  let filterPosition = null;
  let boardTop = 0;
  let scrollTarget = null;
  let renderedMembersSig = '';
  let renderedOverviewSig = '';
  let renderedSummarySig = '';
  let renderedBlockersSig = '';
  let boardLoaded = false;
  const openPosts = new Set();
  const unread = new Set();
  const readKey = `orcSwarmRead:${runId}`;
  let lastHead;
  let divider;

  host.innerHTML = `
    <div class="swarm-panel" data-swarm-panel>
      <div class="swarm-panel-bar">
        <div class="swarm-heading">
          <strong data-swarm-title></strong>
          <span class="swarm-connection" role="status" data-swarm-connection></span>
        </div>
        <div class="swarm-panel-tabs" role="tablist" aria-label="Swarm panel">
          <button type="button" role="tab" class="swarm-panel-tab" data-swarm-tab="overview" aria-selected="false">Overview</button>
          <button type="button" role="tab" class="swarm-panel-tab" data-swarm-tab="board" aria-selected="true">Board <span data-post-count></span></button>
          <button type="button" role="tab" class="swarm-panel-tab" data-swarm-tab="members" aria-selected="false">Members <span data-swarm-count>1</span></button>
          <button type="button" role="tab" class="swarm-panel-tab" data-swarm-tab="graph" aria-selected="false">Graph</button>
        </div>
        <button type="button" class="swarm-add-btn" data-swarm-add-toggle aria-label="Add worker" title="Add worker" aria-expanded="false">${PLUS}<span>Add worker</span></button>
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
          <orc-button data-swarm-submit variant="primary" size="compact">Start worker</orc-button>
          <orc-button type="button" variant="ghost" size="compact" data-swarm-add-cancel>Cancel</orc-button>
        </div>
      </form>
      <div class="swarm-board-pane" data-swarm-pane="board">
        <div class="swarm-board-top">
          <div class="swarm-tools">
            <label class="swarm-search">
              <svg width="15" height="15" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-width="1.6" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.6"/><path d="m10 10 4 4"/></svg>
              <input type="search" placeholder="Search" aria-label="Search board">
            </label>
            <button type="button" data-filters aria-label="Filters" title="Filters" aria-expanded="false">
              <svg width="16" height="16" viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2 4h12M4 8h8M6 12h4"/></svg>
            </button>
          </div>
          <div class="swarm-filters" hidden>
            <orc-select data-from aria-label="From"></orc-select>
            <orc-select data-to aria-label="To"></orc-select>
            <label><input type="checkbox" data-follow checked> Follow</label>
            <button type="button" data-clear class="swarm-link">Clear</button>
          </div>
          <button type="button" data-back class="swarm-link" hidden>Return to replay</button>
          <div class="swarm-status" data-swarm-status-bar>
            <div class="swarm-summary">
              <span class="swarm-summary-text" data-swarm-summary><strong>Workers</strong> None yet</span>
              <button type="button" class="swarm-expand-btn" data-swarm-expand-toggle aria-pressed="false">Expand board</button>
            </div>
            <div class="swarm-blockers" data-swarm-blockers hidden></div>
          </div>
        </div>
        <div class="swarm-log-wrap">
          <div class="swarm-log" data-swarm-log role="log" aria-live="polite"></div>
          <button type="button" class="swarm-jump-btn" data-swarm-jump hidden>${DOWN}<span data-swarm-jump-label>New messages</span></button>
        </div>
        <form class="swarm-compose" data-swarm-compose>
          <textarea rows="1" placeholder="Message or @mention…" aria-label="Message the Swarm board" data-swarm-input></textarea>
          <orc-button data-swarm-submit variant="primary" size="compact" class="swarm-post-btn" data-swarm-post>Post</orc-button>
        </form>
      </div>
      <div class="swarm-overview-pane" data-swarm-pane="overview" hidden>
        <div class="swarm-overview-body" data-swarm-overview></div>
      </div>
      <div class="swarm-graph-pane" data-swarm-pane="graph" hidden></div>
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
  const overviewEl = host.querySelector('[data-swarm-overview]');
  // Image errors do not bubble, so listen on the way down.
  overviewEl.addEventListener('error', event => {
    if (event.target.matches?.('.swarm-reel-thumb img')) event.target.outerHTML = MISSING_PICTURE;
  }, true);
  const countEl = host.querySelector('[data-swarm-count]');
  const statusEl = host.querySelector('[data-swarm-status]');
  const addBtn = host.querySelector('[data-swarm-add-toggle]');
  const addForm = host.querySelector('[data-swarm-add-form]');
  const inputEl = host.querySelector('[data-swarm-input]');
  const overviewPane = host.querySelector('[data-swarm-pane="overview"]');
  const boardPane = host.querySelector('[data-swarm-pane="board"]');
  const membersPane = host.querySelector('[data-swarm-pane="members"]');

  function setStatus(text, isError = false) {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-error', isError);
    statusEl.hidden = !text;
  }

  const search = host.querySelector('.swarm-search input');
  const from = host.querySelector('[data-from]');
  const to = host.querySelector('[data-to]');
  const follow = host.querySelector('[data-follow]');
  const filters = host.querySelector('.swarm-filters');
  const toggle = host.querySelector('[data-filters]');
  const back = host.querySelector('[data-back]');
  const graphPane = host.querySelector('[data-swarm-pane="graph"]');
  const connection = host.querySelector('[data-swarm-connection]');
  const graph = mountSwarmGraph(graphPane, {
    signal, caption: post => renderPostHtml(post, false, true),
    onReveal(id) {
      revealBoardPost(id, 'graph');
    },
  });

  const filtering = () => Boolean(search.value.trim() || from.value || to.value);
  function setTop(top) {
    logEl.scrollTop = top;
    scrollTarget = logEl.scrollTop;
  }

  function updateJumpButton() {
    const count = unread.size;
    jumpBtn.hidden = !count || Boolean(reveal) || filtering();
    jumpLabel.textContent = count === 1 ? '1 new message' : `${count} new messages`;
    follow.checked = followBottom;
  }

  // Keep holes in the read history. A filter, replay or a hidden tab can
  // skip any number of posts without reading them on the user's behalf.
  function saveRead() {
    try { localStorage.setItem(readKey, JSON.stringify({ head: lastHead, unread: [...unread] })); } catch {}
  }

  function receive(posts) {
    if (lastHead === undefined) {
      try {
        const saved = JSON.parse(localStorage.getItem(readKey));
        if (Array.isArray(saved?.unread)) {
          lastHead = saved.head;
          for (const id of saved.unread) unread.add(id);
        }
      } catch {}
    }
    const start = lastHead === undefined ? posts.length : posts.findIndex(p => p.id === lastHead) + 1;
    const retained = new Set(posts.map(p => p.id));
    for (const id of unread) if (!retained.has(id)) unread.delete(id);
    for (const id of openPosts) if (!retained.has(id)) openPosts.delete(id);
    for (const post of posts.slice(start)) if (post.author !== 'user') unread.add(post.id);
    divider = unread.values().next().value;
    lastHead = posts.at(-1)?.id ?? null;
    saveRead();
  }

  const visibility = new IntersectionObserver(entries => {
    if (tab !== 'board' || reveal || filtering() || document.hidden || !followBottom) return;
    let changed = false;
    for (const entry of entries) {
      if (entry.isIntersecting && logEl.contains(entry.target) && unread.delete(entry.target.dataset.swarmPostId)) {
        visibility.unobserve(entry.target);
        changed = true;
      }
    }
    if (changed) {
      saveRead();
      updateJumpButton();
    }
  }, { root: logEl });

  // A hidden window can receive an intersection without the user seeing it.
  function watchUnread() {
    for (const id of unread) {
      const el = rows.get(id)?.el;
      if (el) {
        visibility.unobserve(el);
        visibility.observe(el);
      }
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) watchUnread();
  }, { signal });

  function scrollToBottom() {
    if (tab === 'board' && !reveal && !filtering()) setTop(logEl.scrollHeight);
  }

  function syncExpandButton() {
    expandBtn.textContent = expanded ? 'Show map' : 'Expand board';
    expandBtn.setAttribute('aria-pressed', String(expanded));
  }

  function syncComposerHeight() {
    autoGrow(inputEl, { maxHeight: Math.min(COMPOSE_MAX_PX, boardPane.clientHeight / 3) });
  }

  let choicesKey = '';
  function syncFilters() {
    const names = new Set(board.posts.flatMap(post => [post.author, ...post.mentions]));
    const key = JSON.stringify([...names]);
    if (key !== choicesKey) {
      choicesKey = key;
      for (const [select, label] of [[from, 'From anyone'], [to, 'To anyone']]) {
        const current = select.value || '';
        const choices = new Set(names);
        if (current) choices.add(current);
        select.replaceChildren(new Option(label, ''), ...[...choices].sort().map(name => new Option('@' + name, name)));
        select.value = current;
        select.syncCustomSelect?.();
      }
    }
    toggle.setAttribute('aria-expanded', String(filtersOpen));
    toggle.classList.toggle('is-active', Boolean(from.value || to.value || !followBottom));
    filters.hidden = !filtersOpen || Boolean(reveal);
    search.closest('.swarm-tools').hidden = Boolean(reveal);
    back.hidden = !reveal;
  }

  // Reconcile by id so polling, appending and rolling the 500-post window
  // leave existing nodes, focus and expanded results alone.
  const rows = new Map();
  function updatePosts() {
    syncFilters();
    const posts = reveal ? board.posts : filterSwarmPosts(board.posts, search.value, from.value, to.value);
    const targetGone = reveal && !posts.some(p => p.id === reveal.id);
    const returnLabel = reveal?.source === 'overview' ? 'Back to Overview' : 'Return to replay';
    back.textContent = targetGone ? `Post no longer saved · ${returnLabel}` : returnLabel;
    const keys = new Set(posts.map(p => p.id));
    for (const [key, row] of rows) {
      if (keys.has(key)) continue;
      visibility.unobserve(row.el);
      row.el.remove();
      rows.delete(key);
    }
    if (!posts.length) {
      const empty = !boardLoaded ? (stale ? 'Could not load the board. Retrying…' : 'Loading board…')
        : filtering() ? 'No matching posts. <button type="button" class="swarm-link" data-clear>Clear filters</button>'
        : 'No board messages yet. Post a note with <code>@name</code> to steer a worker.';
      if (logEl.dataset.empty !== empty) {
        logEl.dataset.empty = empty;
        logEl.innerHTML = `<p class="swarm-empty">${boardLoaded ? SWARM_ICON : '<span class="status-spinner"></span>'}<span>${empty}</span></p>`;
      }
    } else if (logEl.dataset.empty) {
      logEl.replaceChildren();
      delete logEl.dataset.empty;
    }
    let previous = null;
    for (const post of posts) {
      const key = post.id;
      const opened = openPosts.has(key) || key === reveal?.id;
      const isNew = !reveal && !filtering() && key === divider;
      const signature = JSON.stringify([post.text, post.author, post.kind, post.createdAt, post.workerRunId, post.seq, post.mentions, opened, isNew]);
      let row = rows.get(key);
      if (row?.signature !== signature) {
        const template = document.createElement('template');
        template.innerHTML = renderPostHtml(post, opened);
        const el = template.content.firstElementChild;
        if (isNew) el.insertAdjacentHTML('afterbegin', '<span class="swarm-new">New</span>');
        const focus = row?.el.contains(document.activeElement) ? document.activeElement : null;
        if (row) {
          visibility.unobserve(row.el);
          row.el.replaceWith(el);
        } else {
          logEl.insertBefore(el, previous ? previous.nextSibling : logEl.firstChild);
        }
        if (focus) {
          const selector = focus.dataset.swarmMention ? `[data-swarm-mention="${CSS.escape(focus.dataset.swarmMention)}"]`
            : focus.matches('a') ? 'a' : '[data-swarm-expand]';
          el.querySelector(selector)?.focus({ preventScroll: true });
        }
        row = { el, signature };
        rows.set(key, row);
      }
      previous = row.el;
      row.el.classList.toggle('is-revealed', reveal?.id === key);
      if (unread.has(key)) visibility.observe(row.el);
    }
    if (followBottom) scrollToBottom();
    updateJumpButton();
  }

  function changeFilter() {
    if (filtering() && filterPosition === null) filterPosition = logEl.scrollTop;
    updatePosts();
    if (filtering()) setTop(0);
    else if (filterPosition !== null) {
      if (!followBottom) setTop(filterPosition);
      filterPosition = null;
    }
  }

  function setFollow(enabled) {
    followBottom = enabled;
    if (enabled) {
      scrollToBottom();
      watchUnread();
    }
    updateJumpButton();
    syncFilters();
  }

  function updateMembers(members) {
    const latest = new Map(board.posts.map(p => [p.author, p]));
    const sig = JSON.stringify(members.map(m => [m, latest.get(m.handle)?.id]));
    if (sig === renderedMembersSig) return;
    renderedMembersSig = sig;

    const active = membersEl.contains(document.activeElement) ? document.activeElement : null;
    const focusSelect = active?.dataset?.swarmSelect || '';
    const focusStop = active?.dataset?.swarmStop || '';
    const focusLink = active?.matches?.('a.swarm-link')
      ? active.closest('[data-swarm-member]')?.dataset.swarmMember || ''
      : '';

    membersEl.innerHTML = members.map((member, index) => {
      const label = STATE_LABEL[member.state] || 'Waiting';
      const canStop = !member.isCoordinator && (member.state === 'working' || member.state === 'waiting') && member.taskId;
      const post = latest.get(member.handle);
      const task = member.title || member.task;
      const group = !member.isCoordinator && (members[index - 1]?.isCoordinator || members[index - 1]?.state !== member.state);
      return `${group ? `<li class="swarm-group">${label}</li>` : ''}<li class="swarm-member" data-swarm-member="${esc(member.handle)}">
        <button type="button" class="swarm-member-pick" data-swarm-select="${esc(member.handle)}">
          <span class="swarm-bee" aria-hidden="true">${swarmBee(member.handle)}</span>
          <span class="swarm-member-main">
            <strong>${esc(member.isCoordinator ? 'Orchestrator' : `@${member.handle}`)}</strong>
            <small>${esc([member.isCoordinator ? `@${member.handle}` : member.role, member.model, member.effort].filter(Boolean).join(' · '))}</small>
            ${task ? `<span class="swarm-task">${esc(task)}</span>` : ''}
            ${post ? `<small title="${esc(post.text)}">#${post.seq} · ${esc(post.text)}</small>` : ''}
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

  function updateOverview() {
    const overview = resolveSwarmOverview(board, members, title || board.title || '');
    const frames = overview.reel?.frames || [];
    if (selectedReelFrame >= frames.length) selectedReelFrame = -1;
    const sig = JSON.stringify([overview, selectedReelFrame]);
    if (sig === renderedOverviewSig) return;
    renderedOverviewSig = sig;
    overviewEl.innerHTML = renderOverviewHtml(overview, { selectedFrame: selectedReelFrame });
  }

  function revealBoardPost(postId, source = 'graph') {
    reveal = { id: postId, source };
    back.textContent = source === 'overview' ? '← Back to Overview' : 'Return to replay';
    switchTab('board');
    const target = logEl.querySelector(`[data-swarm-post-id="${CSS.escape(postId)}"]`);
    if (!target) return back.focus();
    target.focus({ preventScroll: true });
    setTop(logEl.scrollTop + target.getBoundingClientRect().top - logEl.getBoundingClientRect().top - 12);
  }

  function render(updateFeed = true) {
    host.querySelectorAll('[data-swarm-tab]').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.swarmTab === tab));
    });
    overviewPane.hidden = tab !== 'overview';
    graphPane.hidden = tab !== 'graph';
    host.querySelector('[data-post-count]').textContent = boardLoaded ? String(board.posts.length) : '';
    const coordinator = board.members?.find(m => m.isCoordinator);
    host.querySelector('[data-swarm-title]').textContent = title || board.title || coordinator?.task || 'Swarm';
    const ended = coordinator?.state === 'done' && !board.members.some(m => ['working', 'waiting'].includes(m.state));
    const state = stale ? 'Retrying' : !boardLoaded ? 'Loading' : ended ? 'Finished' : 'Live';
    if (connection.textContent !== state) {
      connection.textContent = state;
      connection.dataset.state = state;
    }
    boardPane.hidden = tab !== 'board';
    membersPane.hidden = tab !== 'members';
    addBtn.hidden = Boolean(board.nativeSwarm);
    addForm.hidden = !adding || Boolean(board.nativeSwarm);
    addBtn.setAttribute('aria-expanded', String(adding));
    syncExpandButton();

    members = swarmMembers(board.members || [], fallbackMembers);
    countEl.textContent = String(members.length);
    const counts = swarmCounts(board);
    const summaryText = formatWorkerSummary(counts);
    if (summaryText !== renderedSummarySig) {
      renderedSummarySig = summaryText;
      summaryEl.innerHTML = `${countedRing(state => Number(counts[state]) || 0)}<span class="sr-only">Workers </span>${esc(summaryText)}`;
    }

    const blockers = board.blockers || [];
    const blockersSig = JSON.stringify(blockers.map(b => [b.handle, b.reason]));
    if (blockersSig !== renderedBlockersSig) {
      renderedBlockersSig = blockersSig;
      blockersEl.hidden = !blockers.length;
      blockersEl.innerHTML = blockers.map(b =>
        `<p class="swarm-blocker-line">${formatBlockerHtml(b)}</p>`).join('');
    }

    if (tab === 'overview') updateOverview();
    if (tab === 'board' && updateFeed) updatePosts();
    if (tab === 'members') updateMembers(members);
    if (tab === 'graph') graph.update(board.posts, members, boardLoaded);
  }

  function switchTab(next) {
    if (tab === next && !adding) return;
    // On a phone the form replaces the active pane. Reveal it before
    // reading scrollTop, which is zero while the board is hidden.
    adding = false;
    addForm.hidden = true;
    if (tab === 'graph') graph.pause();
    if (tab === 'board') {
      if (!reveal) boardTop = logEl.scrollTop;
      reveal = null;
    }
    tab = next;
    // Keep the map toggle reachable on every tab, including when expanded.
    if (tab === 'board') summaryEl.after(expandBtn);
    else connection.after(expandBtn);
    render();
    if (tab === 'board' && !reveal) {
      if (!followBottom || filtering()) setTop(boardTop);
      watchUnread();
    }
  }

  let reading = false;
  let queued = false;
  async function refresh() {
    if (signal?.aborted) return;
    if (reading) {
      queued = true;
      return;
    }
    reading = true;
    let updateFeed = !boardLoaded;
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/board`, { cache: 'no-store', signal });
      if (!res.ok) throw new Error('Board unavailable');
      const next = await res.json();
      if (signal?.aborted) return;
      const posts = swarmPosts(next.posts || []);
      // Appends and trimming change the endpoints. Receipts do not change a post's contents.
      updateFeed ||= board.posts.length !== posts.length || board.posts.at(-1)?.id !== posts.at(-1)?.id;
      board = { ...next, posts };
      const firstLoad = !boardLoaded;
      boardLoaded = true;
      stale = false;
      if (firstLoad && !userPickedTab && board.overview?.hasPlan) tab = 'overview';
      if (updateFeed) receive(board.posts);
    } catch {
      stale = true;
    } finally {
      reading = false;
    }
    if (signal?.aborted) return;
    render(updateFeed);
    if (!stale) host.dispatchEvent(new CustomEvent('swarm-board-updated', { detail: board, bubbles: true }));
    if (queued) {
      queued = false;
      refresh();
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    if (!boardPane.clientHeight) return;
    syncComposerHeight();
    if (followBottom) scrollToBottom();
  });
  resizeObserver.observe(boardPane);
  resizeObserver.observe(logEl);

  logEl.addEventListener('scroll', () => {
    if (reveal || filtering() || boardPane.hidden || scrollTarget === logEl.scrollTop) return;
    scrollTarget = null;
    setFollow(isNearBottom(logEl));
  }, { signal });

  // Keep the short keyboard layout through blur. WebKit blurs the field
  // before it delivers the tap on Filters, Clear or Post.
  host.addEventListener('focusin', ({ target }) => {
    if (target === search) boardPane.dataset.editor = 'search';
    else if (target === inputEl) boardPane.dataset.editor = 'message';
    else if (!boardPane.contains(target)) delete boardPane.dataset.editor;
  }, { signal });
  search.addEventListener('input', changeFilter, { signal });
  for (const select of [from, to]) select.addEventListener('change', changeFilter, { signal });
  follow.addEventListener('change', () => setFollow(follow.checked), { signal });
  host.querySelector('[role="tablist"]').addEventListener('keydown', event => {
    const tabs = [...host.querySelectorAll('[data-swarm-tab]')];
    const i = tabs.indexOf(event.target);
    const index = { Home: 0, End: tabs.length - 1, ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length }[event.key];
    if (index === undefined) return;
    event.preventDefault();
    tabs[index].focus();
    switchTab(tabs[index].dataset.swarmTab);
  }, { signal });

  inputEl.addEventListener('input', syncComposerHeight, { signal });

  // WebKit can report a tap as a mouse click. Remember the actual press;
  // keyboard clicks have zero detail even after a touch.
  let touchPress = false;
  boardPane.addEventListener('pointerdown', event => {
    touchPress = event.pointerType === 'touch';
  }, { signal });

  host.addEventListener('click', async event => {
    // orc-button does not submit an enclosing form on its own.
    const submit = event.target.closest('[data-swarm-submit]');
    if (submit) {
      submit.closest('form').requestSubmit();
      return;
    }
    const tabBtn = event.target.closest('[data-swarm-tab]');
    if (tabBtn) {
      userPickedTab = true;
      switchTab(tabBtn.dataset.swarmTab);
      return;
    }
    if (event.target.closest('[data-back]')) {
      if (reveal?.source === 'overview') {
        userPickedTab = true;
        switchTab('overview');
        return;
      }
      switchTab('graph');
      graphPane.querySelector('[data-reveal]')?.focus();
      return;
    }
    const jumpSeqBtn = event.target.closest('[data-swarm-jump-seq]');
    if (jumpSeqBtn) {
      const seq = Number(jumpSeqBtn.dataset.swarmJumpSeq);
      const found = board.posts.find(p => Number(p.seq) === seq);
      userPickedTab = true;
      if (found) revealBoardPost(found.id, 'overview');
      else switchTab('board');
      return;
    }
    const reelBtn = event.target.closest('[data-swarm-reel-frame]');
    if (reelBtn) {
      event.stopPropagation();
      selectedReelFrame = Number(reelBtn.dataset.swarmReelFrame);
      updateOverview();
      return;
    }
    const nudgeBtn = event.target.closest('[data-swarm-nudge]');
    if (nudgeBtn) {
      nudgeBtn.disabled = true;
      setStatus('Nudging the Orchestrator…');
      try {
        const res = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/nudge`, { method: 'POST' });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || 'Could not nudge the Orchestrator.');
        setStatus('Nudged the Orchestrator.');
        await refresh();
      } catch (err) {
        nudgeBtn.disabled = false;
        setStatus(err.message || 'Could not nudge the Orchestrator.', true);
      }
      return;
    }
    if (event.target.closest('[data-filters]')) {
      filtersOpen = !filtersOpen;
      syncFilters();
      return;
    }
    if (event.target.closest('[data-clear]')) {
      search.value = from.value = to.value = '';
      changeFilter();
      // Don't open the software keyboard over the results after a tap.
      if (event.pointerType === 'touch' || (event.detail && touchPress)) toggle.focus();
      else search.focus();
      return;
    }
    if (event.target.closest('[data-swarm-expand-toggle]')) {
      expanded = !expanded;
      syncExpandButton();
      onToggleExpand?.(expanded);
      syncComposerHeight();
      if (followBottom) scrollToBottom();
      return;
    }
    if (event.target.closest('[data-swarm-jump]')) {
      setFollow(true);
      return;
    }
    if (event.target.closest('[data-swarm-add-toggle]')) {
      adding = !adding;
      if (adding && tab === 'graph') graph.pause();
      render();
      if (adding) addForm.querySelector('input[name="handle"]')?.focus();
      return;
    }
    if (event.target.closest('[data-swarm-add-cancel]')) {
      adding = false;
      render();
      addBtn.focus();
      return;
    }
    const mentionBtn = event.target.closest('[data-swarm-mention]');
    if (mentionBtn) {
      const handle = mentionBtn.dataset.swarmMention;
      onSelectMember?.(handle, members.find(m => m.handle === handle));
      if (tab !== 'board') {
        userPickedTab = true;
        switchTab('board');
      }
      if (inputEl) {
        boardPane.dataset.editor = 'message';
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
      const top = logEl.scrollTop;
      if (!openPosts.delete(id)) openPosts.add(id);
      updatePosts();
      // Expanding the latest post should reveal its next lines, not skip
      // straight to the end of a long message just because Follow was on.
      if (openPosts.has(id) && followBottom && !filtering() && !reveal) {
        setTop(top);
        setFollow(isNearBottom(logEl));
      }
      return;
    }
    const selectBtn = event.target.closest('[data-swarm-select]');
    if (selectBtn) {
      const handle = selectBtn.dataset.swarmSelect;
      onSelectMember?.(handle, members.find(m => m.handle === handle));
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
          body: JSON.stringify({ taskId, reason: 'Stopped from Agents tab' }),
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
    const draft = inputEl.value;
    const text = draft.trim();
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
      if (inputEl.value === draft) {
        inputEl.value = '';
        syncComposerHeight();
      }
      setFollow(true);
      setStatus('');
      await refresh();
      if (event.target.contains(document.activeElement)) inputEl.focus();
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
    const start = addForm.querySelector('[data-swarm-submit]');
    if (start.hasAttribute('disabled')) return;
    const form = new FormData(addForm);
    const task = String(form.get('task') || '').trim();
    const role = roleSelect?.value || 'research';
    const handle = String(form.get('handle') || '').trim();
    const rawFiles = String(form.get('files') || '').trim();
    const files = rawFiles ? rawFiles.split(',').map(s => s.trim()).filter(Boolean) : [];
    if (!task) return;
    start.setAttribute('disabled', '');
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
    } finally {
      start.removeAttribute('disabled');
    }
  }, { signal });

  render();
  refresh();
  pollTimer = setInterval(refresh, 4000);
  function destroy() {
    clearInterval(pollTimer);
    visibility.disconnect();
    resizeObserver.disconnect();
    graph.pause();
  }
  signal?.addEventListener('abort', destroy, { once: true });

  return {
    refresh,
    setExpanded(next) {
      expanded = Boolean(next);
      syncExpandButton();
      onToggleExpand?.(expanded);
      syncComposerHeight();
      if (followBottom) scrollToBottom();
    },
    setCrewMembers(agents = []) {
      fallbackMembers = agents.map(agent => ({
        id: agent.id,
        handle: String(agent.handle || agent.name || agent.title || agent.id).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').slice(0, 24) || 'worker',
        role: agent.role || 'subagent',
        model: agent.model || '',
        effort: agent.effort || '',
        task: agent.name || agent.title || '',
        state: agent.state === 'done' || agent.state === 'ready'
          ? 'done'
          : agent.state === 'working' || agent.state === 'running'
            ? 'working'
            : ['failed', 'stopped'].includes(agent.state)
              ? agent.state
              : 'waiting',
        runId: agent.runId || null,
        isCoordinator: false,
      }));
      render(false);
    },
    getBoard: () => board,
    destroy,
  };
}
