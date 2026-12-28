import { confirmChange } from './confirm-change.js';
import { esc, stampInSentence } from './core.js';
import { knownAgentLabel } from './launch-options.js';
import { loadStyle } from './lazy-css.js';
import './model-select.js';
import { homeIcon } from './run-pictures.js';

function usage(action) {
  if (!action?.uses) return 'Never used';
  const last = action.lastUsed ? ` · Last used ${stampInSentence(new Date(action.lastUsed))}` : '';
  return `Used ${action.uses} ${action.uses === 1 ? 'time' : 'times'}${last}`;
}

function iconPicker(dialog, icons, renderIcon) {
  const trigger = dialog.querySelector('[data-pick-icon]');
  const grid = dialog.querySelector('.home-action-icons');
  const buttons = [...grid.querySelectorAll('[data-icon-id]')];
  const name = dialog.querySelector('[data-icon-name]');
  function select(id) {
    const icon = icons.find(item => item.id === id) || icons[0];
    name.textContent = icon.label;
    trigger.title = icon.label;
    trigger.innerHTML = renderIcon(icon.id, 18) + homeIcon('m5 9 7 7 7-7', 13);
    for (const button of buttons) {
      const checked = button.dataset.iconId === icon.id;
      button.setAttribute('aria-checked', String(checked));
      button.tabIndex = checked ? 0 : -1;
    }
  }
  function toggle(open) {
    grid.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) grid.querySelector('[aria-checked="true"]').focus();
  }
  trigger.onclick = () => toggle(grid.hidden);
  grid.onclick = event => {
    const button = event.target.closest('[data-icon-id]');
    if (!button) return;
    select(button.dataset.iconId);
    toggle(false);
    trigger.focus();
  };
  // Escape and the phone's Back gesture both cancel the topmost layer.
  dialog.addEventListener('cancel', event => {
    if (grid.hidden) return;
    event.preventDefault();
    toggle(false);
    trigger.focus();
  });
  grid.onkeydown = event => {
    const cols = buttons.filter(button => button.offsetTop === buttons[0].offsetTop).length;
    const index = buttons.indexOf(event.target);
    const next = {
      ArrowRight: index + 1, ArrowLeft: index - 1, ArrowDown: index + cols,
      ArrowUp: index - cols, Home: 0, End: buttons.length - 1,
    }[event.key];
    if (next == null) return;
    event.preventDefault();
    const button = buttons[(next + buttons.length) % buttons.length];
    select(button.dataset.iconId);
    button.focus();
  };
  function dismiss(event) {
    if (!grid.hidden && !trigger.contains(event.target) && !grid.contains(event.target)) toggle(false);
  }
  dialog.addEventListener('pointerdown', dismiss);
  dialog.addEventListener('focusin', dismiss);
  return { select, value: () => grid.querySelector('[aria-checked="true"]').dataset.iconId };
}

// Only this pane talks to the drafting endpoint. The idea belongs to the
// preview, and the model choice and conversation live only in this dialog.
function draftChat(pane, prompt, applyDraft) {
  const picker = pane.querySelector('[data-chat-model]');
  const input = pane.querySelector('[data-chat-input]');
  const send = pane.querySelector('[data-chat-send]');
  const retry = pane.querySelector('[data-retry-models]');
  const status = pane.querySelector('[role="status"]');
  const log = pane.querySelector('[role="log"]');
  const notice = pane.querySelector('[data-chat-notice]');
  const catalog = new AbortController();
  let models = [];
  let history = [];
  let pending;

  function sync() {
    picker.hidden = !models.length;
    input.disabled = !models.length;
    input.readOnly = !!pending;
    send.disabled = !models.length || !!pending || !input.value.trim();
    input.placeholder = history.length ? 'Ask for another change…' : 'What should the snippet say?';
    notice.hidden = !models.length || !!history.length;
  }

  async function loadModels() {
    retry.hidden = true;
    status.textContent = 'Loading models…';
    try {
      const response = await fetch('/api/home/draft', { signal: catalog.signal });
      const data = await response.json().catch(() => ({ error: 'Could not load models.' }));
      if (catalog.signal.aborted) return;
      if (!response.ok || !Array.isArray(data.models) || !data.models.length) {
        throw new Error(data.error || 'No drafting models available.');
      }
      const groups = new Map();
      data.models.forEach(({ agent, model, label }, index) => {
        if (!groups.has(agent)) {
          const group = document.createElement('optgroup');
          group.label = knownAgentLabel(agent);
          group.dataset.agent = agent;
          groups.set(agent, group);
        }
        const option = new Option(label, String(index));
        option.dataset.model = model;
        groups.get(agent).append(option);
      });
      picker.replaceChildren(...groups.values());
      models = data.models;
      status.textContent = '';
    } catch (error) {
      if (catalog.signal.aborted) return;
      status.textContent = `${error.message || 'Could not load models.'} You can still edit and save by hand.`;
      retry.hidden = false;
    }
    sync();
  }

  async function ask() {
    const selected = models[picker.value];
    const content = input.value.trim();
    if (pending || !selected || !content) return;
    if (content.length > 4000) {
      status.textContent = 'Shorten your message to 4,000 characters or fewer.';
      return;
    }
    if (prompt.value.length > 16000) {
      status.textContent = 'Shorten the snippet to 16,000 characters or fewer to draft with AI.';
      return;
    }
    const { agent, model } = selected;
    const messages = [...history.slice(-10), { role: 'user', content }];
    const request = pending = new AbortController();
    const question = document.createElement('div');
    question.className = 'home-action-question';
    question.textContent = content;
    log.append(question);
    log.scrollTop = log.scrollHeight;
    status.textContent = `Drafting with ${selected.label}…`;
    input.value = '';
    sync();
    try {
      const response = await fetch('/api/home/draft', {
        method: 'POST', signal: request.signal, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agent, model, text: prompt.value, messages }),
      });
      const data = await response.json().catch(() => ({ error: 'Could not read the draft.' }));
      if (request.signal.aborted) return;
      if (!response.ok || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 16000) {
        throw new Error(data.error || 'No usable draft came back.');
      }
      const reply = document.createElement('div');
      reply.className = 'home-action-reply';
      reply.innerHTML = `<h3>Suggested text</h3><p></p>
        <button type="button" data-use-draft>${homeIcon('M5 12h14m-7-7-7 7 7 7', 14)}Use draft</button>`;
      reply.querySelector('p').textContent = data.text;
      reply.querySelector('button').onclick = () => applyDraft(data.text);
      log.append(reply);
      log.scrollTop = reply.offsetTop;
      // The complete suggestion remains available even when it exceeds
      // the per-message allowance for the next turn.
      const excerpt = data.text.slice(0, 4000).replace(/[\uD800-\uDBFF]$/, '');
      history = [...messages, { role: 'assistant', content: excerpt }];
      status.textContent = '';
    } catch (error) {
      if (request.signal.aborted) return;
      question.remove();
      input.value = content;
      status.textContent = `${error.message || 'Could not draft the snippet.'} Try sending again.`;
    } finally {
      if (pending === request) {
        pending = null;
        sync();
      }
    }
  }
  input.oninput = sync;
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      ask();
    }
  };
  send.onclick = ask;
  retry.onclick = loadModels;
  sync();
  loadModels();
  return {
    reset() {
      pending?.abort();
      pending = null;
      history = [];
      log.replaceChildren();
      input.value = '';
      if (models.length) status.textContent = '';
      sync();
    },
    close() {
      catalog.abort();
      pending?.abort();
    },
  };
}

export function openHomeActionEditor({ action, idea, choices = [], icons, renderIcon, onSave, onDelete, onClose }) {
  loadStyle('/home-action-editor.css');
  const title = action ? 'Edit snippet' : 'New snippet';
  const remove = action?.external ? 'Remove from Home' : 'Delete';
  const dialog = document.createElement('orc-dialog');
  dialog.className = 'home-action-dialog';
  // Opt into phone-shell's keyboard-aware form layout. Our own heading
  // includes the usage record, so leave the component's heading empty.
  dialog.setAttribute('heading', '');
  dialog.setAttribute('label', title);
  dialog.setAttribute('no-close', '');
  dialog.innerHTML = `
    <header>
      <h2>${title}</h2>
      <span data-usage>${renderIcon('history', 14)}${esc(usage(action))}</span>
      <button type="button" data-close aria-label="Close">${homeIcon('M6 6l12 12M6 18 18 6', 18)}</button>
    </header>
    <div class="home-action-panes">
      <section class="home-action-edit">
        <div class="home-action-row">
          <label for="home-action-name">Button name</label>
          ${!action && choices.length ? `<orc-select size="compact" data-choice aria-label="Start from">
            <option value="">Start from…</option>
            ${choices.map(item => `<option value="${esc(item.id)}">${esc(item.label)}</option>`).join('')}
          </orc-select>` : ''}
        </div>
        <div class="home-action-name">
          <button type="button" data-pick-icon aria-label="Choose icon" aria-describedby="home-action-icon-name"
            aria-expanded="false" aria-controls="home-action-icons"></button>
          <div class="home-action-icons" id="home-action-icons" role="radiogroup" aria-label="Icon" hidden>
            ${icons.map(icon => `<button type="button" role="radio" data-icon-id="${esc(icon.id)}"
              aria-label="${esc(icon.label)}" title="${esc(icon.label)}">${renderIcon(icon.id, 18)}</button>`).join('')}
            <span data-icon-name id="home-action-icon-name"></span>
          </div>
          <input id="home-action-name" name="label" autocomplete="off" required placeholder="e.g. Polish a screen">
        </div>
        <div class="home-action-row">
          <label for="home-action-text">Text before your idea</label>
          <button type="button" data-undo-draft hidden>Undo</button>
        </div>
        <textarea id="home-action-text" name="prompt" rows="3" required placeholder="What should Orc add before your idea?"></textarea>
        <p data-hint hidden></p>
        <div class="home-action-preview" role="region" aria-label="Preview" tabindex="0">
          <h3>Preview</h3>
          <p data-preview></p>
          <p data-idea-preview></p>
        </div>
      </section>
      <section class="home-action-chat">
        <div class="home-action-row">
          <h3>${homeIcon('M4 4h16v12H9l-5 4Z')}Draft with AI</h3>
          <orc-model-select data-chat-model aria-label="Choose drafting model" hidden></orc-model-select>
        </div>
        <div class="home-action-log" role="log" aria-label="Drafting conversation"></div>
        <p role="status"></p>
        <button type="button" data-retry-models hidden>Retry</button>
        <p data-chat-notice>Only the snippet text and this chat go to the selected model. Your idea stays here.</p>
        <div class="home-action-message">
          <textarea rows="1" data-chat-input aria-label="Message"></textarea>
          <button type="button" data-chat-send aria-label="Send message">${homeIcon('M12 20V4m-7 7 7-7 7 7', 18)}</button>
        </div>
      </section>
    </div>
    <div slot="footer" class="home-action-footer">
      <p data-error role="alert" hidden></p>
      ${action ? `<button type="button" data-delete>${remove}</button>` : ''}
      <button type="button" data-cancel>Cancel</button>
      <orc-button type="button" variant="primary" size="compact" data-save>Save snippet</orc-button>
    </div>`;
  document.body.append(dialog);
  const find = selector => dialog.querySelector(selector);
  const label = find('[name="label"]');
  const prompt = find('[name="prompt"]');
  const choice = find('[data-choice]');
  const hint = find('[data-hint]');
  const error = find('[data-error]');
  const undo = find('[data-undo-draft]');
  const icon = iconPicker(dialog, icons, renderIcon);
  let source;
  let previous;
  find('[data-idea-preview]').textContent = idea || 'Your idea goes here.';

  function preview() {
    find('[data-preview]').textContent = prompt.value;
    hint.hidden = !source?.hint || (!source.external && prompt.value !== source.prompt);
    error.hidden = true;
  }
  function populate(item) {
    source = item;
    label.value = item?.label || '';
    prompt.value = item?.prompt || '';
    icon.select(item?.icon);
    hint.textContent = item?.hint || '';
    undo.hidden = true;
    preview();
  }
  const chat = draftChat(find('.home-action-chat'), prompt, text => {
    if (text === prompt.value) return;
    previous = prompt.value;
    prompt.value = text;
    undo.hidden = false;
    preview();
    prompt.focus();
  });
  undo.onclick = () => {
    prompt.value = previous;
    undo.hidden = true;
    preview();
    prompt.focus();
  };
  label.oninput = () => { error.hidden = true; };
  prompt.oninput = () => {
    undo.hidden = true;
    preview();
  };
  if (choice) choice.onchange = () => {
    chat.reset();
    populate(choices.find(item => item.id === choice.value));
  };

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }
  function close() {
    chat.close();
    dialog.close();
  }
  function commit(change) {
    try {
      change();
      close();
    } catch (err) {
      showError(err.message);
    }
  }
  function save() {
    if (!label.value.trim()) {
      showError('Enter a button name.');
      return label.focus();
    }
    if (!prompt.value.trim()) {
      showError('Enter the text to put before your idea.');
      return prompt.focus();
    }
    commit(() => onSave({ icon: icon.value(), label: label.value.trim(), prompt: prompt.value }, choice?.value || null));
  }
  label.onkeydown = event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) save();
  };
  prompt.onkeydown = event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.isComposing) {
      event.preventDefault();
      save();
    }
  };
  if (action) find('[data-delete]').onclick = async () => {
    const confirmed = await confirmChange({
      heading: `${remove}?`,
      text: action.external ? `“${action.label}” will stay in your library.`
        : `Delete “${action.label}” and its usage history? This can’t be undone.`,
      ok: remove,
    });
    if (confirmed && dialog.open) commit(onDelete);
  };
  find('[data-close]').onclick = find('[data-cancel]').onclick = close;
  find('[data-save]').onclick = save;
  dialog.addEventListener('close', () => {
    chat.close();
    window.removeEventListener('hashchange', close);
    dialog.remove();
    onClose();
  }, { once: true });
  window.addEventListener('hashchange', close);
  populate(action);
  dialog.show();
  label.focus();
  label.select();
  return { close };
}
