(() => {
  const byId = id => document.getElementById(id);
  const draft = byId('chat-draft');
  const send = byId('chat-send');
  const stop = byId('chat-stop');
  const history = byId('chat-history');
  const conversation = byId('conversation');
  const presets = document.querySelectorAll('[data-draft], [data-ask]');
  const bridge = window.orcVault;
  // Each save of a build loads the page afresh, so what is in the box is kept.
  const DRAFT = 'chat-draft';
  let kept = localStorage.getItem(DRAFT) || '';
  draft.value = kept;
  let state;
  let sending = false;
  let previousTurns;
  // A template names its box in its own words on <main>: data-placeholder,
  // data-chat-title and data-send-label.
  const own = document.querySelector('main').dataset;
  draft.placeholder = own.placeholder || draft.placeholder;
  if (own.chatTitle) byId('chat-title').textContent = own.chatTitle;
  if (own.sendLabel) byId('chat-send-label').textContent = own.sendLabel;

  function controls() {
    if (draft.value !== kept) {
      kept = draft.value;
      if (kept) localStorage.setItem(DRAFT, kept);
      else localStorage.removeItem(DRAFT);
    }
    send.disabled = !state || sending || !draft.value.trim();
    stop.hidden = !state?.building;
    for (const preset of presets) preset.disabled = !state || state.building;
  }

  function openConversation(open) {
    conversation.hidden = !open;
    history.setAttribute('aria-expanded', String(open));
    if (open) conversation.scrollTop = conversation.scrollHeight;
  }

  // Sent while the page builds, a message waits its turn in the conversation.
  async function submit() {
    if (send.disabled) return;
    const text = draft.value.trim();
    if (state.building) openConversation(true);
    sending = true;
    controls();
    const { ok } = await bridge.ask(text);
    sending = false;
    if (ok && draft.value.trim() === text) draft.value = '';
    controls();
  }

  // Takes a waiting message back, into the box again when `edit` is set.
  async function unqueue(turn, edit) {
    const { ok } = await bridge.unqueue(turn.id);
    if (!ok) return;
    if (edit) {
      draft.value = [turn.asked, draft.value.trim()].filter(Boolean).join('\n\n');
      controls();
    }
    draft.focus();
  }

  function queueButtons(turn) {
    const buttons = document.createElement('span');
    buttons.className = 'turn-actions';
    // A message's files cannot come back into the box, so one with files is only removed.
    for (const label of turn.attachments?.length ? ['Remove'] : ['Edit', 'Remove']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => unqueue(turn, label === 'Edit'));
      buttons.append(button);
    }
    return buttons;
  }

  function showTurns(turns) {
    const key = JSON.stringify(turns);
    if (key === previousTurns) return;
    previousTurns = key;
    const rows = turns.map(turn => {
      const row = document.createElement('li');
      const who = document.createElement('strong');
      who.textContent = turn.from || 'You';
      const ask = document.createElement('p');
      ask.textContent = turn.asked;
      const reply = document.createElement('p');
      reply.textContent = turn.reply;
      if (turn.failed) reply.className = 'failed';
      row.append(who, ask, reply);
      if (turn.queued) row.append(queueButtons(turn));
      return row;
    });
    byId('chat-turns').replaceChildren(...rows);
    byId('chat-empty').hidden = !!turns.length;
    byId('turn-count').textContent = turns.length ? '(' + turns.length + ')' : '';
    conversation.scrollTop = conversation.scrollHeight;
  }

  history.addEventListener('click', () => openConversation(conversation.hidden));
  draft.addEventListener('input', controls);
  draft.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      submit();
    }
  });
  send.addEventListener('click', submit);
  stop.addEventListener('click', () => bridge.stop());
  for (const preset of presets) {
    preset.addEventListener('click', () => {
      if (preset.dataset.ask) {
        bridge.ask(preset.dataset.ask);
        return;
      }
      if (!draft.value.trim()) draft.value = preset.dataset.draft;
      controls();
      draft.focus();
      draft.setSelectionRange(draft.value.length, draft.value.length);
    });
  }
  controls();
  if (!bridge) return;
  bridge.onState(next => {
    state = next;
    const last = state.turns.at(-1);
    showTurns(state.turns);
    const status = byId('chat-status');
    status.classList.toggle('failed', !!state.error || !!last?.failed);
    status.textContent = state.error || (state.building ? state.activity || 'Working…' : last?.reply || '');
    controls();
  });
})();
