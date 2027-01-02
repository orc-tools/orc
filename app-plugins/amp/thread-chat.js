import { messageElement } from './thread-content.js';
import { finishedText, prVerb, writePr as sendPr } from './handover.js';
import { harnessMark } from '/js/agent-marks.js';
import { createTurnNav } from '/js/chat.js';
import { TURN_OUTLINE_MIN } from '/js/chat-timeline.js';
import { ampThreadNotice, ampThreadUrl, threadRunning, threadStateLabel } from '/js/plugin-threads.js';
import { promptComposerHtml } from '/js/prompt-composer.js';
import { compactAge } from '/js/filters.js';
import { keepToastsClearOf, showToast } from '/js/toast.js';

const shipRequest = 'Use your “ship” prompt for this project to ship these changes. If you can’t load it or the target is unclear, stop and ask me. Report what was pushed or merged.';
const reportRequest = 'Prepare this change for Orc. Commit on a separate branch, run the checks and finish with the orc-amp-report from my original request. Leave pushing and merging to Orc.';

export function mount(base, refreshList, updateState, showWaiting) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'thread-chat.css';
  const styled = new Promise(resolve => { style.onload = style.onerror = resolve; });
  document.head.append(style);
  const root = document.createElement('section');
  root.id = 'amp-chat';
  root.hidden = true;
  root.setAttribute('aria-labelledby', 'amp-chat-title');
  root.innerHTML = `<button type="button" class="amp-count" hidden></button>
    <header><div><div class="amp-title"><h1 id="amp-chat-title" tabindex="-1"></h1><span class="amp-activity" aria-live="polite"></span></div>
      <div class="amp-place"></div></div>
    <button type="button" class="amp-next" hidden>Next question <span aria-hidden="true">→</span></button>
    <a target="_blank" rel="noopener noreferrer">Open in Amp
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>
    </a></header>
    <div class="amp-scroll" tabindex="0" aria-label="Conversation">
      <div class="amp-loading" hidden>
        <div aria-hidden="true"><span></span><span></span><span></span></div>
        <div class="pending-status" aria-live="polite">Loading conversation…</div>
      </div>
      <div class="chat-lane" role="log"></div>
    </div>
    <div class="chat-composer"><div class="chat-lane">
      <div class="amp-prompt" hidden>
        <p aria-live="polite"></p>
        <div class="amp-reply-hint"></div>
        <div class="amp-replies" role="group" aria-label="Suggested replies"></div>
      </div>
      <div class="amp-done" hidden><p aria-live="polite"><strong></strong> <span></span></p>
        <div class="amp-actions">
          <a>Open run</a>
          <orc-button class="amp-archive" variant="ghost" size="compact">Archive</orc-button>
          <orc-button class="amp-pr" variant="primary" size="compact"></orc-button>
          <orc-button class="amp-request" variant="primary" size="compact"></orc-button>
        </div>
      </div>
      <div role="status"></div>
      ${promptComposerHtml({ id: 'amp-reply', label: 'Message Amp', placeholder: 'Message Amp…', rows: 1,
        footer: `<span class="amp-recipient"><span class="thread-tag" aria-hidden="true">${harnessMark('amp')?.[1] || ''}</span><span></span></span>
          <orc-button variant="primary" size="compact" disabled>Send</orc-button>` })}
    </div></div>`;
  document.getElementById('settings-view').before(root);
  const get = selector => root.querySelector(selector);
  const title = get('h1');
  const activity = get('.amp-activity');
  const next = get('.amp-next');
  const countButton = get('.amp-count');
  countButton.onclick = showWaiting;
  const prompt = get('.amp-prompt');
  const hint = get('.amp-reply-hint');
  const replies = get('.amp-replies');
  const link = get('header a');
  const status = get('[role=status]');
  const loading = get('.amp-loading');
  const scroll = get('.amp-scroll');
  const log = get('[role=log]');
  const composer = get('.newconv-prompt');
  const input = get('textarea');
  input.maxLength = 16000;
  const button = get('.newconv-prompt orc-button');
  const done = get('.amp-done');
  const pr = get('.amp-pr');
  const archive = get('.amp-archive');
  const request = get('.amp-request');
  const drafts = new Map();
  function draftFor(id) {
    if (!drafts.has(id)) drafts.set(id, { text: '', pending: [] });
    return drafts.get(id);
  }
  const lifetime = new AbortController();
  let scope;
  let active;
  let timer;
  let reader;

  function place() {
    const card = active?.card;
    const project = card?.project?.split('/').filter(Boolean).pop() || card?.place;
    const updated = Date.parse(card?.updatedAt);
    const age = Number.isFinite(updated) && compactAge(new Date(updated));
    get('.amp-place').textContent = [...new Set([project, active?.executor,
      age && (age === 'now' ? age : age + ' ago')].filter(Boolean))].join('  ·  ');
  }

  function navigate(total, go, card) {
    countButton.hidden = !total;
    countButton.textContent = total === 1 ? '1 needs you' : `${total} need you`;
    next.hidden = !go;
    next.onclick = go;
    if (active) {
      active.card = card;
      place();
    }
  }

  function deliveryNote(draft) {
    if (!draft) return '';
    if (draft.posting) return 'Sending…';
    if (draft.checking) return 'Checking delivery…';
    if (draft.uncertain) return 'Delivery uncertain. Check above before retrying to avoid sending twice.';
    return draft.error || (draft.pending.length && !draft.text ? 'Sent to Amp' : '');
  }

  function controls() {
    const draft = active?.draft;
    const changed = (draft?.replyTo && draft.replyTo !== active.prompt?.id) ||
      (draft?.finishId && draft.finishId !== active.finishId);
    loading.hidden = !!draft || !!active.error;
    composer.hidden = !draft || !!active.reason;
    input.readOnly = !!draft?.posting || !!draft?.archiving;
    const blocked = !draft || input.readOnly || draft.checking || !!active.error || !!changed;
    button.disabled = blocked || !draft.text.trim();
    const note = deliveryNote(draft);
    button.textContent = draft?.posting ? note
      : draft?.uncertain && !draft.checking ? 'Retry' : active?.attention ? 'Send reply' : 'Send';
    const stale = draft?.finishId ? 'This thread changed. Clear the draft and review the latest reply.'
      : 'Amp’s question changed. Clear this draft to answer again.';
    status.textContent = active?.error || active?.reason || (changed ? stale : note);
    status.classList.toggle('sr-only', !!draft?.posting && status.textContent === button.textContent);
    const label = !active?.error && (active?.attention
      ? active.state === 'approval' ? 'Approval required in Amp' : 'Needs reply'
      : [threadStateLabel(active?.state), threadRunning(active?.state) && active.news].filter(Boolean).join(' · ')) || '';
    activity.classList.toggle('needs-reply', !!active?.attention);
    if (activity.textContent !== label) activity.textContent = label;
    prompt.hidden = !active?.prompt || !!active.error;
    const pending = draft?.uncertain || draft?.pending.at(-1);
    hint.hidden = replies.hidden = composer.hidden || !replies.childElementCount || active.prompt?.id === pending?.promptId;
    if (!prompt.hidden && !replies.hidden) {
      hint.hidden = !draft.text;
      hint.textContent = 'Clear your draft to send a suggested reply.';
      for (const option of replies.children) option.disabled = blocked || !!draft.text;
    }
    handover();
  }

  function prepare(text) {
    const draft = active.draft;
    if (draft.text || draft.posting || draft.archiving || draft.checking || draft.pending.length || draft.uncertain) return;
    draft.finishId = active.finishId;
    draft.error = '';
    input.value = draft.text = text;
    controls();
    fit();
    input.focus();
  }

  // A suggestion is a message, never a local command or an approval.
  function showPrompt(session, next) {
    if (JSON.stringify(session.prompt) === JSON.stringify(next)) return;
    session.prompt = next;
    prompt.querySelector('p').textContent = next?.question || '';
    replies.replaceChildren();
    for (const text of next?.options || []) {
      const option = document.createElement('orc-button');
      option.setAttribute('variant', next.options.length > 1 ? 'ghost' : 'primary');
      option.title = 'Send to Amp';
      option.setAttribute('size', 'compact');
      option.textContent = text;
      option.addEventListener('click', event => {
        if (option.disabled || prompt.hidden || replies.hidden || active !== session || session.prompt !== next) return;
        submit({ text, replyTo: next.id, finishId: session.finishId ?? undefined });
        if (!event.detail) input.focus({ preventScroll: true });
      });
      replies.append(option);
    }
  }

  function busyWith(draft) {
    return !!(draft.writing || draft.posting || draft.archiving || draft.checking);
  }

  function handover() {
    const work = active?.handover;
    const draft = active?.draft;
    const ready = work?.state === 'ready';
    const problem = active?.prError || work?.problem;
    const finished = active?.finishId && !active.reason && !draft.pending.length && !draft.uncertain;
    done.hidden = !!active?.error || !(ready || problem || finished);
    if (done.hidden) return;
    const busy = busyWith(draft);
    archive.hidden = !finished;
    archive.disabled = busy || !!draft.text;
    archive.textContent = draft.archiving ? 'Archiving…' : 'Archive';
    request.hidden = !finished || (work ? ready : !active.canShip);
    request.disabled = busy || !!draft.text;
    request.textContent = work ? 'Request report' : 'Ship with Amp';
    const guidance = work ? 'Ask Amp for the report Orc needs to write a PR.'
      : active.canShip ? 'Ship with Amp opens a draft. Amp may push directly.' : '';
    const summary = ready ? finishedText(work) + (work.action ? '. Review and ship in Orc.' : '.') : guidance;
    done.querySelector('strong').textContent = ready || !work ? 'Amp finished.' : 'Amp replied.';
    done.querySelector('p span').textContent = problem || summary;
    pr.hidden = !work?.action;
    pr.disabled = busy;
    pr.textContent = prVerb(work?.action)[draft.writing ? 'busy' : 'label'];
    const run = done.querySelector('a');
    run.hidden = !work?.runId;
    run.href = '#' + encodeURIComponent(work?.runId || '');
  }

  request.addEventListener('click', () => {
    if (!done.hidden && !request.hidden && !request.disabled) prepare(active.handover ? reportRequest : shipRequest);
  });

  archive.addEventListener('click', () => {
    if (!done.hidden && !archive.hidden && !archive.disabled) archiveThread(active.id, scope, active.finishId);
  });

  async function archiveThread(id, account, finishId, name) {
    const here = active?.id === id;
    const path = '/api/amp-threads/' + encodeURIComponent(id);
    if ((scope !== undefined && scope !== account) || (here && (active.error || active.finishId !== finishId))) {
      showToast('Check the latest reply before archiving this thread.');
      return;
    }
    const draft = draftFor(id);
    if (draft.archiving || draft.verifyingArchive) return;
    // Leaving during a send stops the chat reader. A finished card alone
    // cannot tell us whether Amp received the pending message.
    if (!here && draft.pending.length && !draft.text && !draft.uncertain && !busyWith(draft)) {
      draft.verifyingArchive = true;
      let data;
      try {
        const response = await fetch(path, { cache: 'no-store', signal: lifetime.signal });
        if (response.ok) data = await response.json();
      } catch { /* Keep the pending send until delivery is confirmed. */ }
      draft.verifyingArchive = false;
      if (lifetime.signal.aborted || drafts.get(id) !== draft || active?.id === id) return;
      if (data?.scope !== account || data.finishId !== finishId || !Array.isArray(data.messages)
          || draft.text || draft.uncertain || busyWith(draft)) {
        showToast('Check the latest reply before archiving this thread.');
        return;
      }
      reconcile({ draft, prompt: data.prompt }, data.messages);
    }
    if (draft.text || busyWith(draft) || draft.pending.length || draft.uncertain) {
      showToast(draft.text ? 'Send or clear the draft before archiving.' : 'Wait for Amp to finish before archiving.');
      return;
    }
    const what = name ? `“${name}”` : 'this thread';
    if (!confirm(`Archive ${what} in Amp? You can restore it in Amp.`)) return;
    scope = account;
    draft.archiving = true;
    draft.error = '';
    if (here) {
      reader?.abort();
      clearTimeout(timer);
      controls();
    }
    let result;
    try {
      const response = await fetch(path + '/archive', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, finishId }), signal: lifetime.signal,
      });
      result = await response.json();
    } catch { /* Check the list before offering another attempt. */ }
    draft.archiving = false;
    if (lifetime.signal.aborted || scope !== account) return;
    refreshList(result?.archived ? id : null);
    if (result?.archived) {
      if (active?.id === id) location.hash = 'new';
      return;
    }
    const error = result?.error || 'Archive unconfirmed. Check this thread in Amp.';
    if (active?.draft !== draft) return showToast(error);
    draft.error = error;
    controls();
    read();
  }

  async function writePr() {
    const session = active;
    if (!session?.draft || session.draft.writing || done.hidden || pr.hidden || pr.disabled) return;
    session.draft.writing = true;
    session.prError = '';
    handover();
    const result = await sendPr(session.path, scope, lifetime.signal);
    if (lifetime.signal.aborted) return;
    session.draft.writing = false;
    session.prError = result.error || '';
    // Coming straight back shows the run, not the button just pressed.
    if (result.runId) session.handover = { ...session.handover, action: '', runId: result.runId };
    if (session !== active) {
      if (active?.draft === session.draft) handover();
      return;
    }
    handover();
    if (result.runId) location.hash = encodeURIComponent(result.runId);
  }

  function fit() {
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }

  // Keep only the last visible message ID on disk. Reading a reply never
  // dismisses its question, and scrolling back cannot mark older text new.
  function remember() {
    if (!active?.seenKey || root.hidden || !scroll.clientHeight) return;
    const bottom = scroll.getBoundingClientRect().bottom;
    let last = active.seen;
    while (last + 1 < active.messages.length && log.children[last + 1].getBoundingClientRect().top < bottom) last++;
    if (last === active.seen) return;
    active.seen = last;
    try { localStorage.setItem(active.seenKey, active.messages[last].id); } catch { /* Storage unavailable. */ }
  }
  scroll.addEventListener('scroll', () => {
    remember();
    active?.turnNav?.schedule();
  }, { passive: true });

  function reconcile({ draft, prompt }, messages) {
    const last = draft.pending.at(-1);
    if (!last && !draft.uncertain) return;
    // Each new user turn can confirm only one send, even for identical replies.
    const matched = new Set();
    function confirmed(pending) {
      for (let i = pending.count; i < messages.length; i++) {
        const message = messages[i];
        if (message.role === 'user' && message.text.trim() === pending.text.trim() && !matched.has(i)) {
          matched.add(i);
          return true;
        }
      }
      pending.count = Math.max(pending.count, messages.length);
      return false;
    }
    // Amp can close a question as a tool result without a visible reply.
    draft.pending = draft.pending.filter(item => !confirmed(item) &&
      (!item.promptId || item.promptId === prompt?.id || (item === last && draft.posting)));
    if (draft.uncertain && confirmed(draft.uncertain)) {
      if (draft.text === draft.uncertain.text) {
        input.value = draft.text = '';
        draft.replyTo = draft.finishId = undefined;
      }
      draft.uncertain = null;
      refreshList();
    } else if (last && !draft.pending.includes(last)) refreshList();
    // Clearing and undoing during the read must keep the original target.
    if (draft.uncertain && draft.text !== draft.uncertain.text) draft.uncertain = null;
    if (!draft.text) draft.replyTo = draft.finishId = undefined;
    draft.checking = false;
  }

  function clearLog() {
    active?.turnNav?.dispose();
    if (active) active.turnNav = null;
    log.replaceChildren();
  }

  function revealRow(rowIndex) {
    scroll.scrollTop += log.children[rowIndex].getBoundingClientRect().top - scroll.getBoundingClientRect().top - 20;
    return true;
  }

  function renderLog(session, confirmed = session.messages.length) {
    const messages = session.draft.pending.length ? session.messages.concat(session.draft.pending) : session.messages;
    const previous = session.rows || [];
    if (messages === previous) return;
    let i = confirmed;
    while (i < messages.length && i < previous.length && messages[i].id === previous[i].id &&
        messages[i].text === previous[i].text && messages[i].role === previous[i].role &&
        JSON.stringify(messages[i].images) === JSON.stringify(previous[i].images)) i++;
    while (log.children.length > i) log.lastElementChild.remove();
    if (i < messages.length) log.append(...messages.slice(i).map(message => messageElement(message, link.href)));
    if (session.boundary >= i && session.boundary < session.messages.length) {
      log.children[session.boundary].insertAdjacentHTML('afterbegin', '<div class="amp-unread">New since your last visit</div>');
    }
    session.rows = messages;
    if (i === messages.length && i === previous.length) return;
    // Use the same rows as the log, including optimistic sends. Amp's work
    // counter includes assistant messages and isn't a prompt number.
    const turns = [];
    messages.forEach((message, rowIndex) => {
      if (message.role !== 'user') return;
      const prompt = message.text.replace(/\s+/g, ' ').trim() || 'Attachment';
      turns.push({ index: turns.length + 1, rowIndex, prompt, detail: '' });
    });
    if (!session.turnNav && turns.length >= TURN_OUTLINE_MIN) {
      session.turnNav = createTurnNav(scroll, turn => log.children[turn.rowIndex], turn => revealRow(turn.rowIndex));
      get('header').append(session.turnNav.element);
    }
    session.turnNav?.update(turns);
  }

  function render(session, data) {
    if (scope !== data.scope) {
      drafts.clear();
      scope = data.scope;
      session.draft = null;
      session.messages = [];
      session.rows = [];
      session.seenKey = '';
      clearLog();
    }
    if (!session.draft) {
      session.draft = draftFor(session.id);
      input.value = session.draft.text;
    }
    const draft = session.draft;
    // Only the server-confirmed prefix is shared. Optimistic sends stay in
    // draft.pending until the new messages or the current question settle them.
    let messages = data.messages;
    if (data.after) {
      if (data.after > session.messages.length) throw new Error('Missing Amp history');
      const prefix = data.after === session.messages.length ? session.messages : session.messages.slice(0, data.after);
      messages = messages.length ? prefix.concat(messages) : prefix;
    }
    const first = !session.seenKey;
    if (first) {
      session.seenKey = `orcAmpSeen:${scope}:${session.id}`;
      let seen;
      try { seen = localStorage.getItem(session.seenKey); } catch { /* Storage unavailable. */ }
      session.seen = messages.findIndex(m => String(m.id) === seen);
      session.boundary = session.seen < 0 ? -1 : messages.findIndex((m, i) => i > session.seen && m.role === 'assistant');
    }
    const latest = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 48;
    const width = input.clientWidth;
    title.textContent = data.title;
    session.error = '';
    session.reason = data.reason;
    session.canShip = data.orb && !data.noProject;
    session.finishId = data.finishId;
    session.state = data.state;
    session.news = data.news;
    session.attention = data.attention;
    session.executor = data.orb ? 'Amp orb' : data.remote ? 'Amp runner' : '';
    updateState(session.id, data);
    place();
    showPrompt(session, data.prompt);
    if (messages.length !== session.messages.length) session.prError = '';
    session.handover = data.handover;
    get('.amp-recipient span:last-child').textContent = session.executor;
    const before = draft.text;
    const hidden = composer.hidden;
    reconcile(session, messages);
    session.messages = messages;
    controls();
    if (!composer.hidden && (first || hidden || width !== session.width || before !== draft.text)) fit();
    session.width = width;
    renderLog(session, data.after || 0);
    session.cursor = data.cursor;
    if (first && draft.top != null) scroll.scrollTop = draft.top;
    else if (first && session.boundary >= 0) revealRow(session.boundary);
    else if (first || latest) scroll.scrollTop = scroll.scrollHeight;
    remember();
    if (!log.childElementCount && !data.prompt && !status.textContent) status.textContent = 'No messages yet.';
  }

  let notice;
  function clearNotice() {
    notice?.remove();
    notice = null;
    link.hidden = dock.hidden = false;
  }

  function unavailable(session, message) {
    session.error = message;
    session.cursor = null;
    session.messages = [];
    session.rows = [];
    clearLog();
    title.textContent = 'Amp thread';
    get('.amp-place').textContent = activity.textContent = status.textContent = '';
    loading.hidden = link.hidden = dock.hidden = true;
    if (!notice) {
      notice = ampThreadNotice(session.id, message);
      scroll.prepend(notice);
    } else if (notice.firstElementChild.textContent !== message) notice.firstElementChild.textContent = message;
  }

  async function read() {
    clearTimeout(timer);
    reader?.abort();
    const session = active;
    if (!session || document.hidden || session.draft?.posting || session.draft?.archiving) return;
    reader = new AbortController();
    const { signal } = reader;
    try {
      const headers = session.cursor ? { 'X-Orc-Amp-Messages': session.cursor } : {};
      const response = await fetch(session.path, { signal, cache: 'no-store', headers });
      const offline = response.headers.has('X-Orc-Link-Offline');
      const data = offline ? { error: 'Reconnect this computer to read the conversation.' } : await response.json();
      // A fast reply can arrive before the log is a scroll container. Measure
      // the initial position and current turn only once its styles apply.
      await styled;
      if (signal.aborted || session !== active) return;
      if (!response.ok || offline) {
        unavailable(session, data?.error || 'This thread is unavailable in Orc.');
        // For a missing thread, check again on return to the page without
        // polling the whole list while the notice is on screen.
        if (data?.code === 'not-listed') return;
      } else {
        if (!Array.isArray(data?.messages) || !data.title) throw new Error('Incomplete Amp conversation');
        clearNotice();
        render(session, data);
      }
    } catch {
      if (signal.aborted || session !== active) return;
      session.cursor = null;
      session.error = 'Could not refresh this conversation. Trying again…';
      if (!session.messages.length) unavailable(session, session.error);
      else controls();
    }
    const waiting = session.draft?.pending.length || session.draft?.uncertain || threadRunning(session.state) ||
      (!session.state && session.messages.at(-1)?.role === 'user');
    timer = setTimeout(read, waiting && !session.error ? 3000 : 15000);
  }

  function sendDraft() {
    if (active && !button.disabled) submit(active.draft);
  }

  async function submit({ text, replyTo, finishId }) {
    if (composer.hidden || !text.trim()) return;
    const { draft, path, messages } = active;
    const pending = { role: 'user', text, count: messages.length, promptId: active.prompt?.id };
    draft.pending.push(pending);
    draft.posting = true;
    draft.uncertain = null;
    draft.error = '';
    input.value = draft.text = '';
    draft.replyTo = draft.finishId = undefined;
    controls();
    fit();
    renderLog(active);
    scroll.scrollTop = scroll.scrollHeight;
    reader?.abort();
    clearTimeout(timer);
    let result;
    try {
      const response = await fetch(path + '/messages', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, scope, replyTo, finishId, requestId: crypto.randomUUID() }),
        signal: lifetime.signal,
      });
      if (response.ok || response.status === 409 || response.status === 403) result = await response.json();
    } catch { /* Even a disconnected client may have sent the message. */ }
    if (lifetime.signal.aborted) return;
    draft.posting = false;
    if (result?.accepted || !draft.pending.includes(pending)) {
      refreshList();
    } else {
      draft.text = text;
      draft.replyTo = replyTo;
      draft.finishId = finishId;
      draft.error = result?.error;
      draft.pending.pop();
      if (!result?.error) {
        draft.uncertain = pending;
        draft.checking = true;
      }
    }
    if (active?.draft === draft) {
      input.value = draft.text;
      renderLog(active);
      controls();
      fit();
      read();
    }
  }

  input.addEventListener('input', () => {
    const draft = active.draft;
    draft.text = input.value;
    if (!draft.checking) {
      if (!draft.text) draft.replyTo = draft.finishId = undefined;
      else if (active.attention) draft.replyTo ??= active.prompt?.id;
      draft.uncertain = null;
      draft.error = '';
    }
    controls();
    fit();
  });
  input.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) sendDraft();
  });
  button.addEventListener('click', sendDraft);
  pr.addEventListener('click', writePr);
  document.addEventListener('visibilitychange', read, { signal: lifetime.signal });

  // Pop-ups sit above the message box and Write PR, as they do in Chat. It
  // is measured once it shows, after the Chat that was open has let go.
  const dock = get('.chat-composer');
  const docked = new ResizeObserver(() => { if (dock.clientHeight) keepToastsClearOf(dock); });
  docked.observe(dock);
  const resized = new ResizeObserver(entries => {
    if (entries.some(entry => entry.target === scroll)) active?.turnNav?.resize();
    active?.turnNav?.schedule();
  });
  resized.observe(scroll);
  resized.observe(log);

  function hide() {
    clearTimeout(timer);
    reader?.abort();
    clearNotice();
    if (active?.draft && scroll.clientHeight) {
      active.draft.top = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 2 ? null : scroll.scrollTop;
    }
    clearLog();
    active = null;
    root.hidden = true;
    input.value = '';
    replies.replaceChildren();
  }
  function show(id, card) {
    if (active?.id === id) return;
    hide();
    if (!ampThreadUrl(id)) {
      location.hash = 'new';
      return;
    }
    active = { id, path: '/api/amp-threads/' + id, messages: [], card, state: card?.state, attention: card?.attention };
    title.textContent = card?.title || 'Amp thread';
    link.href = ampThreadUrl(id);
    root.hidden = false;
    controls();
    title.focus({ preventScroll: true });
    read();
  }
  return { show, hide, navigate, archiveThread, dispose() {
    hide();
    lifetime.abort();
    docked.disconnect();
    resized.disconnect();
    drafts.clear();
    root.remove();
    style.remove();
  } };
}
