import { CHAT_KEY, presentRun, runs, stateText } from './core.js';

function describeRun(run) {
  const title = run.meta?.title || run.meta?.sourceRef || run.id;
  return run.meta?.status ? `${title} · ${stateText(presentRun(run).state)}` : title;
}

export function matchingRunDescription(runId) {
  const cached = runs.find(row => row.id === runId);
  if (cached) return { description: describeRun(cached) };
  const details = fetch('/api/runs/' + encodeURIComponent(runId), {
    cache: 'no-store', signal: AbortSignal.timeout?.(3000),
  }).then(reply => reply.ok ? reply.json() : null)
    .then(meta => meta && describeRun({ id: runId, meta })).catch(() => null);
  return { description: runId, details };
}

export function showRepeatPrompt({ box, runId, description, details, confirm, close, editLabel = 'Edit prompt' }) {
  const panel = document.createElement('section');
  panel.className = 'nc-repeat';
  panel.setAttribute('aria-label', 'Repeated prompt');
  panel.innerHTML = `<strong tabindex="-1">A run already exists for this prompt.</strong>
    <p class="nc-repeat-description"></p>
    <div class="nc-repeat-actions"><a>Open existing run</a>
      <button class="nc-repeat-edit" type="button">${editLabel}</button>
      <orc-button variant="primary" size="compact">Start a new run</orc-button></div>`;
  const notice = panel.querySelector('strong');
  const link = panel.querySelector('a');
  const edit = panel.querySelector('button');
  const start = panel.querySelector('orc-button');
  const hint = box.nextElementSibling.querySelector('.nc-repeat-hint');
  const href = '#' + encodeURIComponent(runId) + '/' + CHAT_KEY;
  link.href = href;
  const summary = panel.querySelector('p');
  summary.textContent = description;
  details?.then(text => { if (text && panel.isConnected) summary.textContent = text; });
  edit.addEventListener('click', () => close(true));
  link.addEventListener('click', () => close(false));
  let sending = false;
  const escape = event => {
    if (!sending && event.key === 'Escape' && box.offsetWidth && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  };
  start.addEventListener('click', async () => {
    if (sending) return;
    sending = true;
    start.disabled = edit.disabled = true;
    link.removeAttribute('href');
    hint.textContent = 'Starting a new run…';
    const error = await confirm();
    if (panel.isConnected && error) {
      sending = false;
      start.disabled = edit.disabled = false;
      link.href = href;
      hint.textContent = error;
      start.focus();
    }
  });
  box.append(panel);
  hint.textContent = `Esc to ${editLabel.toLowerCase()}`;
  document.addEventListener('keydown', escape, true);
  notice.focus({ preventScroll: true });
  return () => {
    document.removeEventListener('keydown', escape, true);
    panel.remove();
  };
}
