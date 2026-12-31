// The vault's chat, floating over its page and its board. Each chat is one of
// Orc's own runs, shown with the Chat every other run has. A new one starts
// with its first message.
import { focusChatComposer, chatMounted, closeChat, draftInChat, mountChat, saveChatDraft, updateChatRun } from '/js/chat.js';
import { attachmentKind, attachmentName, attachmentUrl, splitAttachments } from '/js/chat-timeline.js';
import { esc, runById, toast } from '/js/core.js';
import { launchAttempts } from '/js/launch-attempts.js';
import { createLaunchSelection, launchSetup } from '/js/launch-selection.js';
import { ATTACH_ICON, ATTACH_LABEL, promptComposerHtml } from '/js/prompt-composer.js';
import { ensureLaunchControls } from '/js/secondary-screens.js';
import { icon } from './parts.js';

const LOOKS_KEY = 'orc.projects.chat';
const PROMPT = 'project-chat-prompt';

function readLooks() {
  try { return JSON.parse(localStorage.getItem(LOOKS_KEY)) || {}; } catch { return {}; }
}
const refreshRuns = then => document.dispatchEvent(new CustomEvent('orc:runs-stale', { detail: { then } }));

// Orc's own model picker. It starts where New conversation would, and what is
// picked here stays here.
async function mountPicker(slot) {
  const kept = new Map();
  await ensureLaunchControls();
  const selection = createLaunchSelection({ storage: {
    getItem: key => kept.get(key) ?? localStorage.getItem(key), setItem: (key, value) => kept.set(key, String(value)), removeItem: key => kept.set(key, '') } });
  selection.open();
  slot.innerHTML = '<orc-model-picker floating aria-label="Model for this chat"><div slot="foot"><orc-effort-slider orc></orc-effort-slider></div></orc-model-picker>';
  const picker = slot.firstElementChild, slider = picker.querySelector('orc-effort-slider');
  const draw = () => {
    const state = selection.snapshot();
    slider.parentElement.hidden = !state.takesEffort && !state.fixedEffort;
    slider.selection = picker.selection = state;
    picker.setup = launchSetup(state);
  };
  picker.addEventListener('change', event => {
    if (event.target !== picker) return;
    selection.restore(picker.choice);
    draw();
  });
  slider.addEventListener('change', () => {
    selection.choose({ effort: slider.value });
    draw();
  });
  draw();
  return () => {
    const { agent, model, effort = '' } = selection.value;
    return { agent, model, effort };
  };
}

/**
 * Builds the chat in `host`. `start(id, message)` starts a chat of the record
 * `id` with its first message, {prompt, agent, model, effort}, and resolves to
 * its run's id. `notices` is what the page's builder says, which shows in the
 * chat, or over the page while the chat is folded away. Over a page with its
 * own box, the button the chat folds into goes in `bar`, clear of that box.
 */
export function openDock({ host, bar, signal, notices, start }) {
  const dock = document.createElement('section');
  dock.className = 'dk';
  dock.setAttribute('aria-label', 'Vault chat');
  dock.innerHTML = `<header class="dk-head"><div class="dk-chats"></div>
      <a class="dk-btn" data-dock="open" aria-label="Open this chat on its own page" title="Open on its own page">${icon('open')}</a>
      <button type="button" class="dk-btn" data-dock="tall"></button>
      <button type="button" class="dk-btn" data-dock="fold" aria-label="Fold the chat away" title="Fold away">${icon('minus')}</button></header>
    <a class="dk-asks" hidden>It has a question for you. Open it to answer.</a>
    <div class="dk-body"></div><div hidden></div>`;
  const opener = document.createElement('button');
  Object.assign(opener, { type: 'button', ariaLabel: 'Chat', innerHTML: `${icon('chat')}<span>Chat</span>` });
  host.append(dock, opener);
  function placeOpener() {
    const home = project?.away ? bar : host;
    opener.className = project?.away ? 'cmp-btn cmp-btn-compact' : 'dk-open';
    if (opener.parentElement !== home) home.append(opener);
  }
  const [head, asks, body, aside] = dock.children, [names, openLink, tall] = head.children;

  let project = null, chats = [], looks = readLooks(), shown = null;
  const chosen = new Map(); // project slug -> the chat picked, '' for a new one
  // One just started is not in its project's list until its run is written.
  const started = new Map(); // project slug -> the chats started here
  // A box keeps its files only while it is in the window, so one whose message
  // is on its way waits aside when something else shows.
  const sending = new Map(); // project slug -> that box
  const written = new Map(); // project slug -> the first message as it is being written
  const chatId = () => chosen.get(project.slug) ?? chats[0]?.id ?? '';
  // A page with a box of its own keeps the chat away until it is asked for.
  const folded = () => Boolean(project?.away ? !looks.overOwn : looks.folded);
  const fold = away => keepLooks(project.away ? { overOwn: !away } : { folded: away });

  function keepLooks(next) {
    looks = { ...looks, ...next };
    try { localStorage.setItem(LOOKS_KEY, JSON.stringify(looks)); } catch {}
    draw();
  }

  function drawHead(id) {
    const chat = chats.find(each => each.id === id);
    const html = chats.length ? `<orc-menu size="compact" label="This vault’s chats" trigger-label="${esc(chat?.title || 'New chat')}"><span slot="trigger">${esc(chat?.title || 'New chat')}</span>
      ${chats.map(each => `<button type="button" role="menuitemradio" aria-checked="${each.id === id}" data-chat="${esc(each.id)}">${esc(each.title)}</button>`).join('')}
      <button type="button" role="menuitem" data-chat="">${icon('plus')}New chat</button></orc-menu>` : `<h2>Ask about ${esc(project.name)}</h2>`;
    if (names.drawn !== html) {
      names.drawn = html;
      names.innerHTML = html;
    }
    openLink.hidden = tall.hidden = !id;
    openLink.href = `#${encodeURIComponent(id)}`;
    const label = looks.tall ? 'Make the chat smaller' : 'Make the chat taller';
    if (tall.title !== label) {
      Object.assign(tall, { title: label, innerHTML: icon(looks.tall ? 'shrink' : 'grow') });
      tall.setAttribute('aria-label', label);
    }
  }

  // ---- A new chat ----

  function clearBody() {
    for (const { form } of sending.values()) if (form.parentElement === body) aside.append(form);
    body.replaceChildren();
  }
  function composer() {
    const { slug } = project;
    const form = document.createElement('form');
    form.className = 'dk-new';
    form.innerHTML = `${promptComposerHtml({ id: PROMPT, label: 'Message', rows: 2, placeholder: 'Ask, start a run, or change this page…',
      footer: `<div class="dk-model"></div><orc-icon-button data-dock="attach" label="${ATTACH_LABEL}" size="compact">${ATTACH_ICON}</orc-icon-button>
        <input type="file" multiple hidden><orc-button variant="primary" size="compact" data-dock="send">Send</orc-button>` })}<p class="pp-error" role="alert"></p>`;
    const box = form.querySelector('textarea'), send = form.querySelector('orc-button'), files = form.querySelector('input'), error = form.querySelector('.pp-error');
    box.dataset.orcAttach = '';
    box.dataset.orcAttachmentKey = `project-chat:${slug}`;
    box.value = written.get(slug) || '';
    const composerBox = form.querySelector('.newconv-prompt');
    let picked = () => ({}), field = box;
    mountPicker(form.querySelector('.dk-model')).then(read => { picked = read; }, () => {});
    const canSend = () => field === box && (box.value.trim() || window.orcTextareaHasAttachments?.(box));
    const fit = () => {
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight}px`;
      send.toggleAttribute('disabled', !canSend());
    };
    async function submit() {
      if (!canSend()) return;
      const text = box.value.trim();
      chosen.set(slug, '');
      sending.set(slug, made);
      error.textContent = '';
      // Leave the submitted box connected for uploads and a possible retry.
      // Words typed now belong to the next message, never the first one.
      composerBox.hidden = true;
      const pending = document.createElement('div');
      pending.className = 'dk-pending';
      pending.innerHTML = `<div class="chat-scroll"><div class="chat-row chat-row-user is-outbox">
        <div class="chat-bubble-head" role="status"></div>
        <div class="chat-bubble" data-part="chat-bubble">${text ? `<div class="chat-md">${esc(text)}</div>` : ''}</div>
      </div></div><div class="chat-composer">${promptComposerHtml({ id: `${PROMPT}-next`, label: 'Message', rows: 2, placeholder: 'Write a follow-up…',
        footer: '<orc-button variant="primary" size="compact" disabled>Send</orc-button>' })}</div>`;
      form.prepend(pending);
      const status = pending.querySelector('[role=status]');
      status.textContent = window.orcTextareaUploading?.(box) ? 'Uploading attachments…' : 'Sending…';
      field = pending.querySelector('textarea');
      field.focus();
      fit();
      let id, startPrompt;
      try {
        if (await window.orcWaitForAttachments?.(box) === false) throw new Error('Check the attachments and try again.');
        status.textContent = 'Sending…';
        const prompt = window.orcAppendAttachmentReferences?.(text, box) ?? text;
        if (!prompt) throw new Error('Add a message or a file first.');
        startPrompt = splitAttachments(prompt);
        if (startPrompt.attachments.length) {
          const files = startPrompt.attachments.map(path => {
            const url = attachmentUrl(path), name = esc(attachmentName(path));
            return url && attachmentKind(path) === 'image'
              ? `<span class="chat-attachment"><img src="${esc(url)}" alt="${name}"></span>`
              : `<span class="chat-attachment chat-attachment-name"><span>${name}</span></span>`;
          });
          pending.querySelector('.chat-bubble').insertAdjacentHTML('beforeend', `<div class="chat-attachments">${files.join('')}</div>`);
        }
        id = await start(slug, { prompt, ...picked() });
        if (!id) throw new Error('Orc did not confirm this chat. Check your chats before sending again.');
      } catch (problem) {
        const focused = document.activeElement === field;
        const followUp = field.value;
        field = box;
        pending.remove();
        composerBox.hidden = false;
        if (followUp) {
          box.value = text ? `${box.value}\n\n${followUp}` : followUp;
          written.set(slug, box.value);
        }
        fit();
        if (focused) box.focus();
        error.textContent = problem.message;
        if (form.parentElement === body) sending.delete(slug);
        else toast(problem.message, { tone: 'error' });
        return;
      }
      // Chat can mount before its first transcript read. Its start prompt
      // yields to the recorded message as soon as that arrives.
      launchAttempts.observe(id, { startPrompt });
      made.runId = id;
      status.textContent = 'Sent';
      if (field.value) saveChatDraft(id, field.value);
      written.delete(slug);
      window.orcClearAttachments?.(box);
      sending.delete(slug);
      if (form.parentElement === aside) form.remove();
      started.set(slug, [{ id, title: 'New chat' }, ...(started.get(slug) || [])]);
      if (project?.slug === slug) chats = [started.get(slug)[0], ...chats.filter(chat => chat.id !== id)];
      if (!chosen.get(slug)) chosen.set(slug, id);
      refreshRuns(() => {
        if (project?.slug !== slug || chatId() !== id) return;
        draw();
        focusChatComposer();
      });
    }
    form.addEventListener('input', event => {
      if (event.target !== field) return;
      if (field === box) written.set(slug, box.value);
      else if (made.runId) saveChatDraft(made.runId, field.value);
      fit();
    });
    form.addEventListener('keydown', event => {
      if (event.target !== field || event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      submit();
    });
    form.addEventListener('submit', event => event.preventDefault());
    send.addEventListener('click', submit);
    form.querySelector('[data-dock="attach"]').addEventListener('click', () => files.click());
    files.addEventListener('change', () => {
      window.orcAttachFiles?.(box, [...files.files]);
      files.value = '';
    });
    const made = { form, fit, busy: () => field !== box, put(text) {
      field.value = [field.value.trim(), text].filter(Boolean).join('\n\n');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.focus();
      field.setSelectionRange(field.value.length, field.value.length);
    }, focus: () => field.focus() };
    return made;
  }
  function openComposer() {
    const { slug } = project, made = sending.get(slug) || composer();
    closeChat();
    clearBody();
    body.append(made.form);
    if (!made.busy()) sending.delete(slug);
    requestAnimationFrame(made.fit);
    return made;
  }

  // ---- Which one shows ----

  function draw() {
    if (!project) return;
    const id = chatId(), run = id && runById(id);
    dock.hidden = folded();
    opener.hidden = !folded();
    placeOpener();
    // Moved only when it is elsewhere: put back where it is, it would lose the focus.
    if (folded()) {
      if (notices.parentElement !== host) host.append(notices);
    } else if (notices.parentElement !== dock) head.after(notices);
    dock.classList.toggle('is-tall', Boolean(looks.tall && id));
    dock.classList.toggle('has-chat', Boolean(id));
    drawHead(id);
    asks.hidden = !run?.meta?.pendingQuestion;
    asks.href = openLink.href;
    if (folded()) {
      if (shown?.run) closeChat();
      if (shown?.run) shown = null;
      return;
    }
    const key = `${project.slug}/${id}`;
    if (!id) {
      if (shown?.key !== key || shown.composer?.runId) shown = { key, composer: openComposer() };
    } else if (!run) {
      if (shown?.composer?.runId === id) return;
      closeChat();
      shown = null;
      clearBody();
      body.innerHTML = '<p class="pc-empty is-waiting" role="status">Opening the chat…</p>';
    } else if (shown?.key === key && chatMounted(id)) updateChatRun(run);
    else {
      shown = { key, run: true };
      clearBody();
      mountChat(run, body);
    }
  }

  dock.addEventListener('click', event => {
    const chat = event.target.closest('[data-chat]'), way = event.target.closest('[data-dock]')?.dataset.dock;
    if (chat) {
      chosen.set(project.slug, chat.dataset.chat);
      draw();
      if (chat.dataset.chat) focusChatComposer();
      else shown.composer?.focus();
    } else if (way === 'fold') {
      fold(true);
      opener.focus();
    } else if (way === 'tall') keepLooks({ tall: !looks.tall });
  });
  opener.addEventListener('click', () => unfold());
  function unfold() {
    if (folded()) fold(false);
    if (shown?.composer) shown.composer.focus();
    else focusChatComposer();
  }
  // The dock's keys are words in a message, never the board's.
  dock.addEventListener('keydown', event => { if (event.target.closest('textarea, input')) event.stopPropagation(); });
  document.addEventListener('orc:runs', () => { if (project) draw(); }, { signal });

  function hide() {
    if (notices.parentElement === dock) host.append(notices);
    if (shown?.run) closeChat();
    shown = null;
    project = null;
    clearBody();
    dock.hidden = opener.hidden = true;
  }
  hide();

  return {
    /** Shows the chats of `next`, {slug, name, away}, newest first. */
    show(next, found) {
      const known = new Set(found.map(chat => chat.id));
      started.set(next.slug, (started.get(next.slug) || []).filter(chat => !known.has(chat.id)));
      chats = [...started.get(next.slug), ...found];
      project = next;
      if (chosen.get(next.slug) && !chats.some(chat => chat.id === chosen.get(next.slug))) chosen.delete(next.slug);
      draw();
    },
    /** Puts `text` in the box for the user to send, in a new chat when the open one cannot take it yet. */
    draft(text) {
      unfold();
      const run = runById(chatId());
      if (!shown?.composer && run && draftInChat(run, text)) return;
      chosen.set(project.slug, '');
      draw();
      shown.composer.put(text);
    },
    hide,
  };
}
