import { $, esc } from './core.js';

// Past two, the rest are in the Run on menu, so the line stays one line.
const INLINE_CHOICES = 2;

export const launchFallbackHtml = `<div id="nc-fallback" hidden>
          <span id="nc-fallback-reason" role="status"></span>
          <span id="nc-fallback-choices"></span>
          <button type="button" class="nc-setup-link nc-quiet" data-fallback="retry" hidden>Try again</button>
          <a class="nc-setup-link nc-quiet" id="nc-fallback-settings" href="#settings/projects">Change default</a>
        </div>`;

const pickHtml = ({ computer }) => `<button type="button" class="nc-setup-link nc-pick" data-fallback="pick" data-target="${esc(computer.id)}"
  aria-label="${esc(`Run on ${computer.name}`)}" title="${esc(computer.name)}" translate="no">${esc(computer.name)}</button>`;

function choicesHtml({ copies, projectName, clone, cloneTo }) {
  if (!copies.length) {
    const none = `No other available computer has <span translate="no">${esc(projectName)}</span>.`;
    return clone ? `${none} <button type="button" class="nc-setup-link nc-pick" data-fallback="clone">Clone to ${esc(cloneTo)}</button>` : none;
  }
  const picks = copies.slice(0, INLINE_CHOICES).map(pickHtml);
  if (copies.length > INLINE_CHOICES) picks.push('<button type="button" class="nc-setup-link nc-pick" data-fallback="more">another</button>');
  const last = picks.pop();
  return `Run on ${picks.length ? `${picks.join(', ')} or ` : ''}${last} instead?`;
}

const buttons = () => [...$('nc-fallback-choices').querySelectorAll('button')];

// The computers poll, so an unchanged question keeps its nodes and its focus.
export function paintLaunchFallback(question) {
  const root = $('nc-fallback');
  if (!root) return;
  root.hidden = !question;
  const reason = $('nc-fallback-reason');
  const text = question?.reason || '';
  if (reason.textContent !== text) {
    reason.textContent = text;
    reason.title = text;
  }
  const choices = $('nc-fallback-choices');
  const html = question ? choicesHtml(question) : '';
  if (root.dataset.painted !== html) {
    const focused = choices.contains(document.activeElement) && document.activeElement.dataset;
    choices.innerHTML = html;
    root.dataset.painted = html;
    if (focused) {
      const same = buttons().find(button => button.dataset.fallback === focused.fallback && button.dataset.target === focused.target);
      (same || buttons()[0])?.focus();
    }
  }
  if (!question) return;
  root.querySelector('[data-fallback="retry"]').hidden = !question.retry;
  $('nc-fallback-settings').setAttribute('href', question.settingsHash);
}

export function focusLaunchFallback() {
  buttons()[0]?.focus({ focusVisible: true });
}

export function wireLaunchFallback({ pick, more, clone, retry }) {
  const actions = { pick: button => pick(button.dataset.target), more, clone, retry };
  $('nc-fallback').addEventListener('click', event => {
    const button = event.target.closest('[data-fallback]');
    if (!button) return;
    // "another" opens a menu that closes on any click outside itself.
    event.stopPropagation();
    actions[button.dataset.fallback](button);
  });
}
