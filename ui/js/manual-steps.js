// A run's agent leaves steps only the user can do with `orc-manual-step add`:
// a deploy, a migration, a database to start. Chat lists them here with the
// command to paste, and the run cannot be settled until each one is ticked, or
// skipped when it no longer applies. A skipped step stays listed, not done.
// A done run's PR body follow-ups join the list as steps that start a run,
// tick themselves once that run starts, and link to the runs started for them.
import { CARD_CHEVRON, animateCardFold, cardPreference, flipCardPreference, selectingTextIn, wireCardHead } from './chat-card.js';
import { announce, dotHtml, esc, keepRecent, linkedText, presentRun, runs, stateText } from './core.js';
import { trackUsage } from './usage-tracking.js';
import {
  LATEST_STEPS_MAX,
  applyManualStepsCount,
  effectiveOpenSteps,
  effectiveSteps,
  manualStepErrors,
  flushManualSteps,
  holdManualSteps,
  inFlight,
  isOpen,
  isSkipped,
  latestSteps,
  manualStepSaving,
  manualStepsCard,
  noteFollowUpStarted,
  openSteps,
  releaseManualStepsHold,
  stepCardOpen,
  stepPrefField,
  stepsFoldKey,
} from './manual-steps-state.js';
export { applyManualStepsCount, effectiveOpenSteps, effectiveSteps, flushManualSteps, holdManualSteps, manualStepsCard, noteFollowUpStarted, openSteps, releaseManualStepsHold };

const plural = count => `${count} step${count === 1 ? '' : 's'}`;

// A long one-line command reads one part per line: it breaks after each `&&`,
// `||`, `;` and `|` outside quotes and brackets, and the parts after the first
// are indented. Only the shown text changes; Copy copies the command as written.
const COMMAND_LINE = 60;
export function commandParts(command) {
  const text = String(command || '');
  if (text.length <= COMMAND_LINE || text.includes('\n')) return [{ text, op: '' }];
  const parts = [];
  let quote = '';
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\' && quote !== "'") { i++; continue; }
    if (quote) { if (ch === quote) quote = ''; continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '(' || ch === '{') { depth++; continue; }
    if ((ch === ')' || ch === '}') && depth) { depth--; continue; }
    if (depth) continue;
    const pair = text.slice(i, i + 2);
    const op = pair === '&&' || pair === '||' ? pair
      : ch === ';' || (ch === '|' && text[i + 1] !== '&') ? ch : '';
    if (!op) continue;
    parts.push({ text: text.slice(start, i).trim(), op });
    i += op.length - 1;
    start = i + 1;
  }
  parts.push({ text: text.slice(start).trim(), op: '' });
  const kept = parts.filter(part => part.text);
  return kept.length > 1 && kept.length === parts.length ? kept : [{ text, op: '' }];
}

// Each part is a line of its own, its operator held to its last word, so a
// part too long for the box wraps with a hanging indent and never strands it.
// A hidden newline between parts keeps the text a shell command when read.
function commandHtml(command) {
  const parts = commandParts(command);
  if (parts.length === 1) return esc(parts[0].text);
  return parts.map(part => `<span class="chat-step-part">${esc(part.text)}${part.op
    ? `<span class="chat-step-op"> ${esc(part.op)}</span>` : ''}</span>`).join('<span class="chat-step-break">\n</span>');
}
const isFollowUp = step => step.kind === 'follow-up';

// The runs that still stand for a follow-up. The host lists only those, and
// the run list adds each one's state; a run it already knows was cancelled,
// or whose launch failed, gives the step back its Start run before the host
// catches up. The run list may not hold an old settled run, so one it lacks
// is still listed, by the title the host sent.
const startedRuns = step => (isFollowUp(step) ? [...(step.runs || []),
  ...(step.doneBy === 'run' && step.run && !(step.runs || []).some(entry => entry.id === step.run) ? [{ id: step.run, title: '' }] : [])] : [])
  .map(entry => ({ ...entry, run: runs.find(run => run.id === entry.id) || null }))
  .filter(({ run }) => !run || (run.meta?.status !== 'cancelled' && !run.meta?.launchFailure));

const waitingRuns = step => (isFollowUp(step) && Array.isArray(step.waiting) ? step.waiting : []);

function startedRunHtml({ id, title, run }) {
  const name = run?.meta?.title || title || id;
  const state = run ? `${dotHtml(run.meta || {})}<span class="chat-step-run-state">${esc(stateText(presentRun(run).state))}</span>` : '';
  return `<li><a class="chat-step-run" href="#${encodeURIComponent(id)}" data-step-run="${esc(id)}">${state}<span class="chat-step-run-title" title="${esc(name)}">${esc(name)}</span></a></li>`;
}

function waitingRunHtml({ planId, step, title, label }) {
  const name = title || `Step ${step}`;
  const state = `<span class="dot" data-state="waiting" aria-hidden="true"></span><span class="chat-step-run-state">${esc(label || 'Waiting')}</span>`;
  const href = planId ? `#${encodeURIComponent(planId)}/planning/planning.html` : '#';
  return `<li><a class="chat-step-run" href="${href}" data-step-waiting="${esc(String(step))}">${state}<span class="chat-step-run-title" title="${esc(name)}">${esc(name)}</span></a></li>`;
}

function formatStepList(numbers) {
  if (numbers.length === 1) return `step ${numbers[0]}`;
  if (numbers.length === 2) return `steps ${numbers[0]} and ${numbers[1]}`;
  return `steps ${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`;
}

function existingRunNote(startedList, waitingList) {
  if (startedList.length && !waitingList.length) {
    return startedList.length === 1 ? 'Linked to its existing run.' : 'Linked to existing runs.';
  }
  if (waitingList.length && !startedList.length) {
    if (waitingList.length === 1 && waitingList[0].waitsOn?.length) {
      return `Queued in this plan (starts after ${formatStepList(waitingList[0].waitsOn)}).`;
    }
    return 'Queued in this plan.';
  }
  return 'Linked to existing and queued plan runs.';
}

// `covered` says another card stands open in the steps' place, so they wait
// as one line; `onUncover` folds that card when the reader opens the steps.
// `onToggle` repaints whatever shares the card's place once the reader folds
// or opens it.
export function renderManualSteps(host, { runId, agent, steps, beforeDelivery = false, onChanged, onStartRun, covered = false, onUncover, onToggle }) {
  keepRecent(latestSteps, runId, steps, LATEST_STEPS_MAX);
  const view = effectiveSteps(runId, steps);
  const preference = cardPreference(stepsFoldKey(runId));
  const started = view.map(startedRuns);
  const waiting = view.map(waitingRuns);
  const signature = JSON.stringify([runId, agent, view, beforeDelivery, manualStepErrors.get(runId) || '', preference, covered,
    started.map(list => list.map(({ id, run }) => run && [id, run.meta?.title, stateText(presentRun(run).state)])),
    waiting]);
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;
  host.hidden = !view.length;
  if (!view.length) { delete host.dataset.folded; host.replaceChildren(); return; }
  const focusKey = host.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  const open = openSteps(view);
  const listed = !covered && stepCardOpen(open, beforeDelivery, preference);
  host.toggleAttribute('data-folded', !listed);
  const skipped = view.filter(isSkipped).length;
  const done = view.length - open - skipped;
  const closed = skipped ? (done ? 'done or skipped' : 'skipped') : 'done';
  const heading = open
    ? `${plural(open)} ${beforeDelivery ? 'after shipping' : 'left for you'}`
    : `${view.length === 1 ? 'Your step is' : `All ${view.length} steps are`} ${closed}`;
  const count = skipped ? `${done} done, ${skipped} skipped of ${view.length}` : `${done} of ${view.length} done`;
  const followUpHint = view.some(step => isFollowUp(step) && isOpen(step))
    ? '. A follow-up ticks itself when you start its run, so skip one to drop it' : '';
  const why = beforeDelivery
    ? `Not needed to ship. Tick ${open === 1 ? 'it' : 'each'} once done, or skip ${open === 1 ? 'it if it' : 'one that'} no longer applies${followUpHint}.`
    : `Tick ${open === 1 ? 'the' : 'each'} step when you have done it, or skip ${open === 1 ? 'it' : 'one'} if it no longer applies${followUpHint}. This run cannot be settled until then.`;
  host.innerHTML = `<section class="chat-card chat-steps-card" data-state="${open ? 'open' : 'done'}" ${listed ? '' : 'data-folded'} aria-labelledby="chat-steps-title">
    <div class="chat-card-head chat-steps-head">
      <span class="chat-card-dot" aria-hidden="true"></span>
      <h2 id="chat-steps-title">${heading}</h2>
      ${open ? `<span class="chat-card-count">${count}</span>
        <button type="button" class="chat-card-toggle chat-card-fold chat-steps-toggle" aria-expanded="${listed}" aria-controls="chat-steps-list" aria-label="${listed ? 'Minimize steps' : 'Show steps'}" data-focus-key="toggle">${CARD_CHEVRON}</button>`
        : `<button type="button" class="chat-card-toggle chat-steps-toggle" aria-expanded="${listed}" aria-controls="chat-steps-list" data-focus-key="toggle">${listed ? 'Hide' : 'Show'}</button>`}
    </div>
    ${open && listed ? `<p class="chat-card-body chat-steps-why">${why}</p>` : ''}
    <ol id="chat-steps-list" class="chat-card-body chat-card-list chat-steps-list" ${listed ? '' : 'hidden'}>${view.map((step, index) => `
      <li class="chat-step" data-state="${isOpen(step) ? 'open' : isSkipped(step) ? 'skipped' : 'done'}">
        <div class="chat-step-row">
          <label class="chat-step-check">
            <input type="checkbox" data-step="${index}" data-focus-key="check:${esc(step.id)}" ${isOpen(step) || isSkipped(step) ? '' : 'checked'}${isSkipped(step) ? ' aria-describedby="chat-step-skipped-' + index + '"' : ''}>
            <span class="chat-step-title">${isFollowUp(step) ? '<span class="chat-step-kind">Follow-up</span> ' : ''}${esc(step.title)}</span>
          </label>
          ${isOpen(step) ? `<button type="button" class="chat-step-skip" data-skip="${index}" data-focus-key="skip:${esc(step.id)}" aria-label="Skip: ${esc(step.title)}">Skip</button>` : ''}
        </div>
        ${isSkipped(step) ? `<p class="chat-step-by" id="chat-step-skipped-${index}">Skipped, not done. <button type="button" class="chat-step-undo" data-undo="${index}" data-focus-key="skip:${esc(step.id)}" aria-label="Undo the skip: ${esc(step.title)}">Undo</button></p>` : ''}
        ${step.state === 'done' && step.doneBy === 'agent' ? `<p class="chat-step-by">${esc(agent)} ran this for you.</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'run' && step.run ? `<p class="chat-step-by">${started[index].some(entry => entry.id === step.run)
          ? 'Ticked when you started its run.' : `Ticked when you started <a href="#${encodeURIComponent(step.run)}">its run</a>.`}</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'existing-run' ? `<p class="chat-step-by">${esc(existingRunNote(started[index], waiting[index]))}</p>` : ''}
        ${step.detail ? `<p class="chat-step-detail">${linkedText(step.detail)}</p>` : ''}
        ${step.command ? `<div class="chat-step-command">
          <pre tabindex="0" aria-label="Command for: ${esc(step.title)}"><code translate="no">${commandHtml(step.command)}</code></pre>
          <button type="button" class="chat-step-copy" data-copy="${index}" data-focus-key="copy:${esc(step.id)}" aria-label="Copy the command for: ${esc(step.title)}">Copy</button>
        </div>` : ''}
        ${started[index].length + waiting[index].length ? `<ul class="chat-step-runs" aria-label="${started[index].length + waiting[index].length === 1 ? 'Run' : 'Runs'} started for: ${esc(step.title)}">${[...started[index].map(startedRunHtml), ...waiting[index].map(waitingRunHtml)].join('')}</ul>`
          : isFollowUp(step) && isOpen(step) && onStartRun ? `<button type="button" class="chat-step-start" data-start="${index}" data-focus-key="start:${esc(step.id)}" aria-label="Start a run for: ${esc(step.title)}">Start run</button>` : ''}
      </li>`).join('')}
    </ol>
    <p class="chat-card-more" aria-hidden="true" hidden>More below ↓</p>
    <p class="chat-steps-error" role="alert">${esc(manualStepErrors.get(runId) || '')}</p>
  </section>`;
  const repaint = () => renderManualSteps(host, { runId, agent, steps: latestSteps.get(runId) || steps, beforeDelivery, onChanged, onStartRun, covered, onUncover, onToggle });
  const toggle = host.querySelector('.chat-steps-toggle');
  toggle.onclick = () => {
    const field = stepPrefField(open, beforeDelivery);
    const currentlyOpen = stepCardOpen(open, beforeDelivery, preference);
    // Opening the steps from under another card: only a preference that keeps them folded changes.
    if (!covered || !currentlyOpen) flipCardPreference(stepsFoldKey(runId), field);
    animateCardFold(host, () => {
      if (covered) onUncover();
      (onToggle || repaint)();
    }, 'chat-steps-ghost');
  };
  wireCardHead(host.querySelector('.chat-steps-head'), toggle);
  // A step's title is its box's label, so selecting the title must not tick the box.
  host.querySelectorAll('.chat-step-check').forEach(label => {
    label.onclick = event => {
      if (event.target !== label.control && selectingTextIn(label)) event.preventDefault();
    };
  });
  host.querySelectorAll('[data-step]').forEach(box => {
    const step = view[Number(box.dataset.step)];
    // A skipped step's box shows a dash. Ticking it marks the step done.
    box.indeterminate = isSkipped(step);
    box.onchange = () => {
      // A disabled box would drop keyboard focus, so a tick still being saved is held instead.
      if (step.saving) {
        box.checked = step.state === 'done';
        box.indeterminate = isSkipped(step);
        return;
      }
      tick(runId, step, box.checked ? 'done' : 'open', { repaint, onChanged });
    };
  });
  host.querySelectorAll('[data-skip], [data-undo]').forEach(button => {
    button.onclick = () => {
      const step = view[Number(button.dataset.skip ?? button.dataset.undo)];
      if (step.saving) return;
      if (button.dataset.skip !== undefined) trackUsage('chat.skip-step', 'Chat › Skip a step');
      tick(runId, step, button.dataset.skip !== undefined ? 'skipped' : 'open', { repaint, onChanged });
    };
  });
  host.querySelectorAll('[data-start]').forEach(button => {
    button.onclick = () => onStartRun(view[Number(button.dataset.start)]);
  });
  host.querySelectorAll('[data-step-run], [data-step-waiting]').forEach(link => {
    link.onclick = () => trackUsage('chat.open-follow-up-run', 'Chat › Open a follow-up’s run');
  });
  host.querySelectorAll('[data-copy]').forEach(button => {
    button.onclick = async () => {
      const step = view[Number(button.dataset.copy)];
      try {
        await navigator.clipboard.writeText(step.command);
        button.textContent = 'Copied';
        announce(`Copied the command for: ${step.title}`);
      } catch {
        button.textContent = 'Copy failed';
        announce('Copy failed. Select the command and copy it by hand.');
      }
      setTimeout(() => { if (button.isConnected) button.textContent = 'Copy'; }, 2000);
    };
  });
  watchMoreBelow(host);
  // Ticking the last step folds the list away, so focus moves to the control that shows it again.
  if (focusKey) {
    const target = host.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
    (target && !target.closest('[hidden]') ? target : toggle)?.focus({ preventScroll: true });
  }
}

// WebKit hides scroll bars until a scroll starts, so a list taller than the
// card fades out at its foot with "More below" until the reader reaches the end.
function watchMoreBelow(host) {
  host.moreObserver?.disconnect();
  const list = host.querySelector('.chat-steps-list');
  const more = host.querySelector('.chat-card-more');
  if (!list || !more) return;
  const sync = () => {
    const below = !list.hidden && list.scrollHeight - list.scrollTop - list.clientHeight > 4;
    if (more.hidden === below) more.hidden = !below;
  };
  list.addEventListener('scroll', sync, { passive: true });
  if (typeof ResizeObserver === 'function') {
    host.moreObserver = new ResizeObserver(sync);
    host.moreObserver.observe(list);
  }
  sync();
}

const announcement = (state, step, left) => {
  const rest = left ? `${plural(left)} left.` : 'Every step is done or skipped, so this run can be settled.';
  if (state === 'done') return `Ticked: ${step.title}. ${rest}`;
  if (state === 'skipped') return `Skipped: ${step.title}. ${rest}`;
  return `${step.state === 'skipped' ? 'Skip undone' : 'Unticked'}: ${step.title}. ${plural(left)} left.`;
};

// `state` is where the step goes: open, done or skipped.
async function tick(runId, step, state, { repaint, onChanged }) {
  const key = `${runId}:${step.id}`;
  manualStepSaving.set(key, state);
  manualStepErrors.delete(runId);
  applyManualStepsCount(runId, effectiveOpenSteps(runId, latestSteps.get(runId)));
  repaint();
  onChanged({});
  let body = {};
  const request = (async () => {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/manual-step`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: step.id, state }),
    });
    body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || 'try again');
  })();
  let active = inFlight.get(runId);
  if (!active) { active = new Set(); inFlight.set(runId, active); }
  active.add(request);
  try {
    await request;
  } catch (failure) {
    active.delete(request);
    if (!active.size) inFlight.delete(runId);
    manualStepSaving.delete(key);
    manualStepErrors.set(runId, `Not saved: ${failure.message}`);
    const token = applyManualStepsCount(runId, effectiveOpenSteps(runId, latestSteps.get(runId)));
    repaint();
    onChanged({ token: inFlight.has(runId) ? null : token });
    return;
  }
  active.delete(request);
  if (!active.size) inFlight.delete(runId);
  manualStepSaving.delete(key);
  keepRecent(latestSteps, runId, body.steps, LATEST_STEPS_MAX);
  const left = effectiveOpenSteps(runId, body.steps);
  const token = applyManualStepsCount(runId, left);
  announce(announcement(state, step, left));
  onChanged({ steps: body.steps, token: inFlight.has(runId) ? null : token });
}
