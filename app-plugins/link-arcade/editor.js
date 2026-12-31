import { esc } from '/js/core.js';
import { agentMarkHtml } from '/js/agent-marks.js';
import { ncAgents } from '/js/launch-options.js';
import { knownLaunchModel, launchModelFor, launchModels } from '/js/launch-selection.js';
import { subscribeModelCatalog } from '/js/model-catalog.js';
import { autoGrow, bindPromptComposer } from '/js/prompt-composer.js';
import { ensureLaunchControls } from '/js/secondary-screens.js';
import { icons, markdown, thumb } from './cards.js';

const MODEL = 'link-arcade:model';
const modelName = ({ agent, model }) => knownLaunchModel(agent, model)?.[1] || model;

// The model this browser last chose here while its agent still lists it, else
// the one chat starts on. An agent that is signed out or cannot chat gives way
// to the first one that can.
function currentModel({ agents, default: start }) {
  const offered = ncAgents().filter(agent => agents[agent]);
  let saved;
  try { saved = JSON.parse(localStorage.getItem(MODEL)); } catch { /* Start on the default. */ }
  if (offered.includes(saved?.agent)) {
    const model = launchModelFor(saved.agent, saved.model);
    if (model) return { agent: saved.agent, model };
  }
  if (offered.includes(start.agent)) return { ...start, model: launchModelFor(start.agent, start.model) || start.model };
  const models = offered.length ? launchModels()[offered[0]] : null;
  return models?.length ? { agent: offered[0], model: models[0][0] } : start;
}

function suggestion(proposal, items, board) {
  return `<section class="la-proposal"><h3>${esc(proposal.name)}</h3><ol>
    ${proposal.frames.map(({ id, caption }) => {
      const item = items.get(id);
      return `<li><span class="la-thumb">${thumb(item)}</span><div><strong>${esc(item.title)}</strong>${esc(caption)}</div></li>`;
    }).join('')}</ol>
    <orc-button size="compact" variant="primary" data-la="apply">${board ? 'Apply sequence' : 'Create board'}</orc-button>
    ${board ? '<p>Replaces these frames and captions. You can undo it.</p>' : ''}</section>`;
}

function starter(board, count) {
  if (!count) return `<div class="la-starter"><h3>What are you making?</h3>
    <p>Describe your idea and ask what to collect. Once you add references, ask for patterns or a sequence.</p></div>`;
  const offers = board ? ['What’s missing between these shots?', 'Reorder the frames to build tension.']
    : ['What ties these references together?', 'Storyboard a 15-second trailer from these saves.'];
  return `<div class="la-starter"><h3>${board ? 'Try another cut' : 'Find a thread'}</h3>
    <p>${board ? 'Give feedback on this board. Review the next sequence before you apply it.' : 'Choose a few saves or start with the latest. Ask for a sequence, then refine it here.'}</p>
    ${offers.map(text => `<button type="button" data-la="suggest">${text}${icons.go}</button>`).join('')}</div>`;
}

export function editor(aside, send, signal) {
  aside.innerHTML = `<header><h2>Chat</h2>
    <button class="la-icon" data-la="chat" aria-label="Close chat">${icons.close}</button></header>
    <div class="la-log" role="log" aria-label="Conversation" tabindex="0"></div>
    <form class="la-compose"><p class="la-error" role="alert" hidden></p>
      <div class="newconv-prompt"><textarea rows="2" maxlength="4000" aria-label="Message" placeholder="Ask about your saves…"></textarea>
        <footer><orc-model-picker aria-label="Chat model" floating></orc-model-picker><button class="la-send" type="submit" aria-label="Send message" disabled>${icons.send}</button></footer>
      </div>
      <p class="la-context"></p>
    </form>`;
  const log = aside.querySelector('.la-log'), input = aside.querySelector('textarea');
  const status = aside.querySelector('.la-error'), submit = aside.querySelector('.la-send');
  const drafts = new Map(), busy = new Map(), errors = new Map();
  const picker = aside.querySelector('orc-model-picker');
  let current, last, pending, selection, refresh, chat, picked;
  bindPromptComposer(input);
  function update() {
    submit.disabled = !input.value.trim() || !!pending;
    drafts.set(current, input.value);
    autoGrow(input);
  }
  function showModel() {
    picked = currentModel(chat);
    picker.selection = { ...picked, hidden: ncAgents().filter(agent => !chat.agents[agent]) };
  }
  picker.addEventListener('change', () => {
    const { agent, model } = picker.choice;
    if (!agent || !model) return;
    try { localStorage.setItem(MODEL, JSON.stringify({ agent, model })); } catch { /* It lasts until the page closes. */ }
    refresh();
  });
  // A sign-in or a new list of models can change what is offered and its name.
  signal.addEventListener('abort', subscribeModelCatalog(() => refresh?.()), { once: true });
  window.addEventListener('orc-plugins-changed', () => refresh?.(), { signal });
  function show(scope, items, selected, waiting, options) {
    chat = options;
    showModel();
    const key = scope.id || '';
    const switched = current !== key;
    current = key;
    selection = key ? [] : selected;
    pending = busy.get(key) || waiting;
    const count = key ? scope.frames.length : selected.length || Math.min(items.size, 40);
    const source = key ? `${count} save${count === 1 ? '' : 's'}` : selected.length ? `${count} selected` : `${count} recent`;
    const context = aside.querySelector('.la-context');
    const { stills } = chat.agents[picked.agent] || {};
    context.textContent = count ? `${source} · ${stills ? 'text and up to 6 stills' : 'text only'}` : 'No references yet';
    context.title = stills ? 'The model sees the last eight exchanges, excerpts and stills. It can’t play video or audio.'
      : 'This model sees the last eight exchanges and excerpts. Choose a Claude or Codex model to include stills.';
    input.placeholder = !count ? 'Describe your idea…' : key ? 'Give feedback on this board…' : 'Ask about your saves…';
    if (switched) input.value = drafts.get(key) || '';
    update();
    status.textContent = errors.get(key) || '';
    status.hidden = !status.textContent;
    const history = scope.history.map(turn => `<p class="la-user">${esc(turn.asked)}</p>
      <div class="la-prose">${markdown(turn.reply)}</div>
      ${turn.model ? `<p class="la-by">${agentMarkHtml(turn.agent)}${esc(modelName(turn))}</p>` : ''}`).join('');
    const body = (history || (pending ? '' : starter(key, count)))
      + (scope.proposal ? suggestion(scope.proposal, items, key) : '')
      + (pending ? `<p class="la-user">${esc(pending)}</p><p class="la-working">Thinking…</p>` : '');
    if (switched || body !== last) {
      log.innerHTML = last = body;
      log.scrollTop = log.scrollHeight;
    }
  }
  async function ask() {
    const key = current, message = input.value.trim();
    if (!message || pending) return;
    errors.delete(key);
    busy.set(key, message);
    input.value = '';
    input.focus();
    refresh();
    try {
      await send({ board: key, message, items: selection, ...picked });
    } catch (error) {
      errors.set(key, error.message);
      const next = drafts.get(key);
      drafts.set(key, next ? `${message}\n${next}` : message);
      if (current === key) input.value = drafts.get(key);
    } finally {
      busy.delete(key);
      refresh();
    }
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.defaultPrevented) {
      event.preventDefault();
      input.form.requestSubmit();
    }
  });
  aside.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    ask();
  });
  aside.addEventListener('click', event => {
    const button = event.target.closest('[data-la=suggest]');
    if (!button) return;
    input.value += (input.value ? '\n' : '') + button.textContent;
    update();
    input.focus();
  });
  return (...view) => {
    ensureLaunchControls().catch(() => {});
    refresh = () => show(...view);
    refresh();
  };
}
