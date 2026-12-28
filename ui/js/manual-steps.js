// A run's agent leaves steps only the user can do with `orc-manual-step add`:
// a deploy, a migration, a database to start. Chat lists them here with the
// command to paste. Ticking, skipping or closing a step clears it for Settle.
// Skip keeps the step on the card so the user can reopen it. Close hides it.
// A step that asks for a key ticks itself once Secrets has it, and one that asks
// for a sign-in once Orc is signed in.
// A done run's PR body follow-ups join the list as steps that start a run,
// tick themselves once that run starts, and link to the runs started for them.
// Fix here sends one to this run's own agent instead, and ticks it once sent.
// Do these for me hands the agent every other step it can take on, and the agent
// ticks each as it gets it done.
import { animateCardFold, flipCardPreference, selectingTextIn, wireCardHead } from './chat-card.js';
import { announce, dotHtml, esc, keepRecent, linkedText, presentRun, runs, stateText } from './core.js';
import { PHONE_MEDIA } from './layout-media.js';
import { runReminders } from './run-presentation.js';
import { runButtonHtml } from './shell-lines.js';
import { CLOSE_ICON } from './toast.js';
import { trackUsage } from './usage-tracking.js';
import { sentLink } from './portable-runs.js';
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
  stepsForAgent,
  stepsFoldKey,
} from './manual-steps-state.js';
export { applyManualStepsCount, effectiveOpenSteps, effectiveSteps, flushManualSteps, holdManualSteps, manualStepsCard, noteFollowUpStarted, openSteps, releaseManualStepsHold };

// What is on its way to this run's agent: a follow-up by `run:step`, or
// `run:all` for Do these for me.
const sendingToAgent = new Set();
const ALL_STEPS = 'all';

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

// An open step that wants a key Orc's Secrets lacks: the saved keys that could
// stand in, each one press to copy to the name it wants, and the way to add one.
function secretOfferHtml(step, index) {
  if (!step.secret || step.secretSaved || step.saving || !isOpen(step)) return '';
  const similar = step.secretSimilar || [];
  const names = similar.map(name => `<code translate="no">${esc(name)}</code>`).join(', ');
  return `${similar.length ? `<p class="chat-step-detail">Not saved under this name. Secrets has ${names}.</p>` : ''}
    <div class="chat-step-secret">${similar.map(name => `<button type="button" class="chat-step-button chat-step-use" data-use="${index}" data-secret="${esc(name)}" data-focus-key="use:${esc(step.id)}:${esc(name)}">Use ${esc(name)}</button>`).join('')}
      <a href="#settings/account/secrets" data-focus-key="add-key:${esc(step.id)}">${similar.length ? 'Add a different key' : `Add ${esc(step.secret)}`}</a></div>`;
}

function skipButtonHtml(step, index) {
  if (step.state === 'done') return '';
  const action = isSkipped(step) ? 'Reopen' : 'Skip';
  return `<button type="button" class="chat-step-button chat-step-skip" data-skip="${index}" data-focus-key="skip:${esc(step.id)}" aria-label="${action}: ${esc(step.title)}" title="${isSkipped(step) ? 'Put this step back on your list' : 'Skip this step but keep it here'}"${step.saving ? ' aria-disabled="true"' : ''}>${action}</button>`;
}

// A follow-up's two ways on: a run of its own, or this run's agent.
function followUpActionsHtml(step, index, { runId, onStartRun, onFixHere }) {
  const sending = sendingToAgent.has(`${runId}:${step.id}`);
  const start = onStartRun ? `<button type="button" class="chat-step-button" data-start="${index}" data-focus-key="start:${esc(step.id)}" aria-label="Start a run for: ${esc(step.title)}" title="Ticks this step once the run starts">Start run</button>` : '';
  const fix = onFixHere ? `<button type="button" class="chat-step-button" data-fix="${index}" data-focus-key="fix:${esc(step.id)}" aria-label="Fix here: ${esc(step.title)}" title="Ticks this step once this run’s agent has it"${sending ? ' aria-disabled="true"' : ''}>${sending ? 'Sending…' : 'Fix here'}</button>` : '';
  return start || fix ? `<div class="chat-step-actions">${start}${fix}</div>` : '';
}

// The card's one press for a reader who would rather do none of it. It stands in
// the header, so it stays in view while a long list scrolls.
function doStepsHtml(open, forAgent, { runId, agent, onDoSteps, doing }) {
  // It takes the button's focus, so a second Enter does nothing else.
  if (doing) return `<p class="chat-steps-doing chat-card-fades" role="status" tabindex="-1" data-focus-key="do-steps">${esc(agent)} is doing these</p>`;
  if (!onDoSteps || !forAgent.length) return '';
  const sending = sendingToAgent.has(`${runId}:${ALL_STEPS}`);
  const label = forAgent.length < open ? `Do ${forAgent.length} of these for me`
    : open === 1 ? 'Do this for me' : 'Do these for me';
  return `<button type="button" class="chat-action is-primary chat-steps-do chat-card-fades" data-focus-key="do-steps"${sending ? ' aria-disabled="true"' : ''}>${sending ? 'Sending…' : label}</button>`;
}

// `onDoSteps` sends the steps given to it to the run's agent, and is null when
// that agent takes no message; `doing` says it is already at work on them.
// `covered` says another card stands open in the steps' place, so they wait
// as one line; `onUncover` folds that card when the reader opens the steps.
// `onToggle` repaints whatever shares the card's place once the reader folds
// or opens it. `onClosed` offers a closed step's undo and redo, and returns a
// way to withdraw the offer, for a close the host could not save.
export function renderManualSteps(host, { runId, agent, steps, beforeDelivery = false, onChanged, onClosed, onStartRun, onFixHere = null, onDoSteps = null, doing = false, covered = false, onUncover, onToggle }) {
  keepRecent(latestSteps, runId, steps, LATEST_STEPS_MAX);
  const { view, preference, count: open, listed, html } = manualStepsCard(runId, steps, { beforeDelivery, covered });
  const started = view.map(startedRuns);
  const waiting = view.map(waitingRuns);
  const signature = JSON.stringify([runId, agent, view, beforeDelivery, manualStepErrors.get(runId) || '', preference, covered,
    started.map(list => list.map(({ id, run }) => run && [id, run.meta?.title, stateText(presentRun(run).state)])),
    waiting, !!onFixHere, !!onDoSteps, doing, [ALL_STEPS, ...view.map(step => step.id)].map(id => sendingToAgent.has(`${runId}:${id}`))]);
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature;
  const focusKey = host.contains(document.activeElement) ? document.activeElement.dataset.focusKey : null;
  // Both a tick and its save rebuild the list. The folded copy has no
  // scroll position, so keep the last open one until the reader returns.
  const previous = host.querySelector('#chat-steps-list');
  if (previous && !previous.hidden) host.stepsScrollTop = previous.scrollTop;
  host.hidden = !view.length;
  if (!view.length) {
    delete host.dataset.folded;
    delete host.stepsScrollTop;
    host.replaceChildren();
    // Not on a touch screen, where it would raise the keyboard.
    if (focusKey && !matchMedia('(pointer: coarse)').matches) document.getElementById('chat-prompt')?.focus({ preventScroll: true });
    return;
  }
  const forAgent = stepsForAgent(view);
  host.toggleAttribute('data-folded', !listed);
  const action = listed && open ? doStepsHtml(open, forAgent, { runId, agent, onDoSteps, doing }) : '';
  const body = `<ol id="chat-steps-list" class="chat-card-body chat-card-list chat-steps-list" ${listed ? '' : 'hidden'}>${view.map((step, index) => `
      <li class="chat-step" data-state="${isOpen(step) ? 'open' : step.state}">
        <div class="chat-step-row">
          <label class="chat-step-check">
            <input type="checkbox" data-step="${index}" data-focus-key="check:${esc(step.id)}" ${step.state === 'done' ? 'checked' : ''}${isSkipped(step) ? ` aria-describedby="chat-step-skipped-${index}"` : ''}>
            <span class="chat-step-title">${isFollowUp(step) ? '<span class="chat-step-kind">Follow-up</span> ' : ''}${esc(step.title)}</span>
          </label>
          ${step.deferred ? `<button type="button" class="chat-step-button chat-step-restore" data-restore="${index}" data-focus-key="restore:${esc(step.id)}" aria-label="Restore: ${esc(step.title)}">Restore</button>` : ''}
          ${skipButtonHtml(step, index)}
          ${isOpen(step) ? `<button type="button" class="chat-close" data-close="${index}" data-focus-key="close:${esc(step.id)}" aria-label="Close: ${esc(step.title)}" title="Close and hide this step">${CLOSE_ICON}</button>` : ''}
        </div>
        ${step.deferred ? '<p class="chat-step-by">Saved for later</p>' : ''}
        ${step.sentTo && sentLink(step.sentTo) ? `<p class="chat-step-by">Sent to ${sentLink(step.sentTo)}</p>` : ''}
        ${isSkipped(step) ? `<p class="chat-step-by" id="chat-step-skipped-${index}">Skipped</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'agent' ? `<p class="chat-step-by">${esc(agent)} ran this for you.</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'run' && step.run ? `<p class="chat-step-by">${started[index].some(entry => entry.id === step.run)
          ? 'Ticked when you started its run.' : `Ticked when you started <a href="#${encodeURIComponent(step.run)}">its run</a>.`}</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'fix-here' ? '<p class="chat-step-by">Ticked when you chose to fix it here.</p>' : ''}
        ${step.state === 'done' && step.doneBy === 'existing-run' ? `<p class="chat-step-by">${esc(existingRunNote(started[index], waiting[index]))}</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'secret' ? `<p class="chat-step-by">Ticked because ${esc(step.secret)} is saved in Secrets.</p>` : ''}
        ${step.state === 'done' && step.doneBy === 'connection' ? `<p class="chat-step-by">Ticked because Orc is signed in to ${esc(step.connectionName)}.</p>` : ''}
        ${step.detail ? `<p class="chat-step-detail">${linkedText(step.detail)}</p>` : ''}
        ${secretOfferHtml(step, index)}
        ${step.command ? `<div class="chat-step-command">
          <pre tabindex="0" data-focus-key="command:${esc(step.id)}" aria-label="Command for: ${esc(step.title)}"><code translate="no">${commandHtml(step.command)}</code></pre>
          <div class="chat-step-tools">
            ${runButtonHtml(step.command, `terminal:${step.id}`)}
            <button type="button" class="chat-step-button chat-step-copy" data-copy="${index}" data-focus-key="copy:${esc(step.id)}" aria-label="Copy the command for: ${esc(step.title)}">Copy</button>
          </div>
        </div>` : ''}
        ${started[index].length + waiting[index].length ? `<ul class="chat-step-runs" aria-label="${started[index].length + waiting[index].length === 1 ? 'Run' : 'Runs'} started for: ${esc(step.title)}">${[...started[index].map(startedRunHtml), ...waiting[index].map(waitingRunHtml)].join('')}</ul>`
          : isFollowUp(step) && isOpen(step) ? followUpActionsHtml(step, index, { runId, onStartRun, onFixHere }) : ''}
      </li>`).join('')}
    </ol>
    <p class="chat-card-more" aria-hidden="true" hidden>More below ↓</p>
    <p class="chat-steps-error" role="alert">${esc(manualStepErrors.get(runId) || '')}</p>`;
  host.innerHTML = html({ action, body });
  const repaint = () => renderManualSteps(host, { runId, agent, steps: latestSteps.get(runId) || steps, beforeDelivery, onChanged, onClosed, onStartRun, onFixHere, onDoSteps, doing, covered, onUncover, onToggle });
  const toggle = host.querySelector('.chat-steps-toggle');
  toggle.onclick = () => {
    // Once Show has been pressed, let the keyboard go. Otherwise the phone
    // shell scrolls the newly opened list away to keep the draft in view.
    if (!listed && document.activeElement?.id === 'chat-prompt' && matchMedia(PHONE_MEDIA).matches) {
      toggle.focus({ preventScroll: true });
    }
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
  const card = host.querySelector('.chat-steps-card');
  // Blurring the draft brings the phone tabs back between press and click,
  // moving the target under the reader's finger. Tab still moves focus.
  card.onmousedown = event => {
    if (event.button === 0 && document.activeElement?.id === 'chat-prompt' && matchMedia(PHONE_MEDIA).matches
        && event.target.closest('button, a, .chat-step-check, .chat-steps-head')) event.preventDefault();
  };
  card.onkeydown = event => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    if (listed) toggle.click();
    document.getElementById('chat-prompt')?.focus();
  };
  // A step's title is its box's label, so selecting the title must not tick the box.
  host.querySelectorAll('.chat-step-check').forEach(label => {
    label.onclick = event => {
      if (event.target !== label.control && selectingTextIn(label)) event.preventDefault();
    };
  });
  host.querySelectorAll('[data-step]').forEach(box => {
    const step = view[Number(box.dataset.step)];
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
  host.querySelectorAll('[data-restore]').forEach(button => {
    const step = view[Number(button.dataset.restore)];
    button.onclick = () => runReminders?.restoreStep(runId, step.id);
  });
  host.querySelectorAll('[data-skip]').forEach(button => {
    const step = view[Number(button.dataset.skip)];
    button.onclick = () => {
      if (step.saving) return;
      if (isOpen(step)) trackUsage('chat.skip-step', 'Chat › Skip a step');
      tick(runId, step, isSkipped(step) ? 'open' : 'skipped', { repaint, onChanged, keepVisible: true });
    };
  });
  host.querySelectorAll('[data-close]').forEach(button => {
    button.onclick = () => closeStep(runId, view[Number(button.dataset.close)], { repaint, onChanged, onClosed });
  });
  host.querySelectorAll('[data-use]').forEach(button => {
    button.onclick = () => {
      const step = view[Number(button.dataset.use)];
      if (step.saving) return;
      trackUsage('chat.use-saved-key', 'Chat › Use a saved key for a step');
      tick(runId, step, 'done', { repaint, onChanged, secret: button.dataset.secret });
    };
  });
  host.querySelectorAll('[data-start]').forEach(button => {
    button.onclick = () => onStartRun(view[Number(button.dataset.start)]);
  });
  host.querySelectorAll('[data-fix]').forEach(button => {
    button.onclick = () => fixHere(runId, view[Number(button.dataset.fix)], { repaint, onChanged, onFixHere });
  });
  const doButton = host.querySelector('.chat-steps-do');
  if (doButton) doButton.onclick = () => sendToAgent(runId, ALL_STEPS, () => onDoSteps(forAgent), repaint);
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
  // Ticking the last step folds the list away, so focus moves to the control that
  // shows it again. A closed step hands it to the one that took its place.
  if (focusKey) {
    const [action, stepId] = focusKey.split(':');
    // A one-use button hands focus back to the step's box.
    const target = host.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`)
      || (['use', 'fix', 'restore'].includes(action) && host.querySelector(`[data-focus-key="${CSS.escape(`check:${stepId}`)}"]`))
      || (action === 'close' && stepAfter(host, steps, view, stepId));
    (target && !target.closest('[hidden]') ? target : toggle).focus({ preventScroll: true });
  }
}

function stepAfter(host, steps, view, stepId) {
  const at = steps.findIndex(step => step.id === stepId);
  const next = view.find(step => steps.findIndex(other => other.id === step.id) > at) || view.at(-1);
  return host.querySelector(`[data-focus-key="${CSS.escape(`check:${next.id}`)}"]`);
}

// WebKit hides scroll bars until a scroll starts, so a list taller than the
// card fades out at its foot with "More below" until the reader reaches the end.
function watchMoreBelow(host) {
  host.moreObserver?.disconnect();
  const list = host.querySelector('.chat-steps-list');
  const more = host.querySelector('.chat-card-more');
  if (!list || !more) return;
  if (!list.hidden && host.stepsScrollTop) list.scrollTop = host.stepsScrollTop;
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

const announcement = (state, step, left, keepVisible) => {
  const remaining = `${left} step${left === 1 ? '' : 's'} left.`;
  const rest = left ? remaining : 'No steps are left, so this run can be settled.';
  if (state === 'done') return `Ticked: ${step.title}. ${rest}`;
  if (state === 'skipped') return `${keepVisible ? 'Skipped' : 'Closed'}: ${step.title}. ${rest}`;
  return `${step.state === 'skipped' ? 'Brought back' : 'Unticked'}: ${step.title}. ${remaining}`;
};

// Sends what `send` holds to this run's agent, once at a time for each `id`.
// `send` answers why it was not accepted, which the card then says. Returns
// whether it was.
async function sendToAgent(runId, id, send, repaint) {
  const key = `${runId}:${id}`;
  if (sendingToAgent.has(key)) return false;
  sendingToAgent.add(key);
  manualStepErrors.delete(runId);
  repaint();
  let error;
  try {
    error = await send();
  } catch {
    error = 'Message not sent. Try again.';
  } finally {
    sendingToAgent.delete(key);
  }
  if (error) manualStepErrors.set(runId, error);
  repaint();
  return !error;
}

// Ticks a follow-up once this run's agent has accepted it.
async function fixHere(runId, step, { repaint, onChanged, onFixHere }) {
  if (step.saving) return;
  if (await sendToAgent(runId, step.id, () => onFixHere(step), repaint)) {
    await tick(runId, step, 'done', { repaint, onChanged, by: 'fix-here' });
  }
}

// Closes a step the user does not want to do. Taking it back waits for the
// close to be saved, so the two cannot reach the host out of order.
async function closeStep(runId, step, { repaint, onChanged, onClosed }) {
  if (step.saving) return;
  trackUsage('chat.close-step', 'Chat › Close a step');
  const closing = tick(runId, step, 'skipped', { repaint, onChanged });
  const offer = onClosed?.(step, {
    reopen: async () => {
      await closing;
      return tick(runId, { ...step, state: 'skipped' }, 'open', { repaint, onChanged, quiet: true });
    },
    close: () => tick(runId, step, 'skipped', { repaint, onChanged, quiet: true }),
    isOpen: () => (latestSteps.get(runId) || []).some(other => other.id === step.id && isOpen(other)),
  });
  if (await closing) offer?.withdraw();
}

// `state` is where the step goes: open, done or skipped. `secret` names a saved
// key to copy to the one the step wants, which is what ticks it. `by` says what
// ticked it when that was not its box. Answers null once saved, or why it was
// not: `gone` when the run no longer holds the step. The card says it too,
// unless the caller does (`quiet`).
async function tick(runId, step, state, { repaint, onChanged, secret, by, quiet = false, keepVisible = false }) {
  const key = `${runId}:${step.id}`;
  const change = { state, ...(state === 'skipped' && keepVisible ? { keepVisible } : {}) };
  manualStepSaving.set(key, change);
  manualStepErrors.delete(runId);
  applyManualStepsCount(runId, effectiveOpenSteps(runId, latestSteps.get(runId)));
  repaint();
  onChanged({});
  let body = {};
  const request = (async () => {
    const response = await fetch(`/runs/${encodeURIComponent(runId)}/manual-step${secret ? '-secret' : ''}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(secret ? { id: step.id, from: secret } : { id: step.id, ...change, ...(by ? { by } : {}) }),
    });
    body = await response.json().catch(() => ({}));
    if (!response.ok) throw Object.assign(new Error(body.error || 'try again'), { gone: response.status === 409 });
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
    const message = `Not saved: ${failure.message}`;
    if (!quiet) manualStepErrors.set(runId, message);
    const token = applyManualStepsCount(runId, effectiveOpenSteps(runId, latestSteps.get(runId)));
    repaint();
    onChanged({ token: inFlight.has(runId) ? null : token });
    return { message, gone: failure.gone === true };
  }
  active.delete(request);
  if (!active.size) inFlight.delete(runId);
  manualStepSaving.delete(key);
  keepRecent(latestSteps, runId, body.steps, LATEST_STEPS_MAX);
  const left = effectiveOpenSteps(runId, body.steps);
  const token = applyManualStepsCount(runId, left);
  announce(announcement(state, step, left, keepVisible));
  onChanged({ steps: body.steps, token: inFlight.has(runId) ? null : token });
  return null;
}
