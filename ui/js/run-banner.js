// The banner joined to the top of Chat's reply box: what the run should follow,
// what it is waiting for, and how its Swarm is getting on. Each part shows only when it applies.
import { esc } from './core.js';
import { countedRing } from './counted-ring.js';
import { PHONE_MEDIA } from './layout-media.js';
import { formatElapsed } from './chat-timeline.js';
import { isStyleLoaded, loadStyle } from './lazy-css.js';
import { isOrchestrationWorker, orderWarning, tasksRunning, tasksWaitingText, waitingOnBackgroundTasks } from './run-presentation.js';
import { isSwarmRun, swarmCounts, swarmMemberState } from './swarm-summary.js';
import { costTokens, costUsd, runTally } from './waterfall-model.js';

const chevron = (path, size, name = '') => `<svg class="${name}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true"><path d="${path}"/></svg>`;

const ROWS_SHOWN = 4;
const TASKS_SHOWN = 3;
const FOLDED_KEY = 'orcSwarmFolded';
const WORKING_POLL_MS = 4000;
const SETTLED_POLL_MS = 30000;

const instant = value => { const at = Date.parse(value); return Number.isNaN(at) ? null : at; };

// A time since `from` that Chat's ticker moves on each second, or the span to
// `until`. Nothing when the start is unknown.
function elapsedHtml(from, until = null) {
  const start = instant(from);
  if (start === null) return '';
  if (until !== null) return esc(formatElapsed(until - start));
  return `<span class="chat-working-time" data-since="${esc(from)}">${esc(formatElapsed(Date.now() - start))}</span>`;
}

// ---------- what Claude is waiting for ----------

const KINDS = { command: 'a command', helper: 'a helper', task: 'a background task' };

// Turns recorded before Orc kept each task's kind and start have only its name.
function backgroundTasks(turn) {
  if (turn?.state !== 'running' || !turn.backgroundTasks?.length) return [];
  return turn.backgroundTaskDetails?.length ? turn.backgroundTaskDetails
    : turn.backgroundTasks.map(description => ({ kind: 'task', description, startedAt: null }));
}

// Orc can't tell which task runs which check, so each check goes by its own name.
function checkProgress(checks) {
  return checks.filter(check => check.status === 'running').slice(0, 2).map(({ label, parts }) => (parts
    ? `${label.replace(/ \(\d+ parts\)$/, '')}: ${parts.passed} of ${parts.total} parts passed`
    : `${label}: running`));
}

// The waiting part, or null when Claude left nothing running behind its reply.
// `title` is announced, so it carries no ticking time.
export function backgroundPart({ meta, agent, checks = [], waitingOnYou = false }) {
  const turn = meta.headlessTurn;
  const tasks = backgroundTasks(turn);
  if (!tasks.length) return null;
  const leftover = Boolean(turn.replied);
  const only = tasks.length === 1 ? tasks[0] : null;
  const subject = only ? KINDS[only.kind] || KINDS.task : `${tasks.length} tasks`;
  const title = leftover
    ? `${agent} has finished. ${subject[0].toUpperCase()}${subject.slice(1)} ${only ? 'is' : 'are'} still running.`
    : `${agent} is waiting for ${subject} to finish`;
  const time = only ? elapsedHtml(only.startedAt) : '';
  const progress = leftover ? [] : checkProgress(checks).map(esc);
  const lines = tasks.slice(0, TASKS_SHOWN).map(task => {
    const own = only ? '' : elapsedHtml(task.startedAt);
    return `<li><code title="${esc(task.description)}">${esc(task.description)}</code>${own ? `<span class="run-banner-figures">${own}</span>` : ''}${only ? progress.map(text => `<span>${text}</span>`).join('') : ''}</li>`;
  });
  if (tasks.length > TASKS_SHOWN) lines.push(`<li>and ${tasks.length - TASKS_SHOWN} more</li>`);
  const settleAt = leftover ? instant(turn.settleAt) : null;
  const notes = only ? [] : progress;
  if (!waitingOnYou && waitingOnBackgroundTasks(meta)) {
    notes.push(`Nothing for you to do. ${esc(agent)} carries on by itself when ${only ? 'it finishes' : 'they finish'}.`);
  }
  if (settleAt !== null) {
    notes.push(`Orc stops ${only ? 'it' : 'them'} at ${esc(new Date(settleAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}.`);
  }
  return {
    title,
    leftover,
    time: time && `Running for ${time}`,
    html: `<ul class="run-banner-tasks">${lines.join('')}</ul>${notes.map(note => `<p>${note}</p>`).join('')}`,
    stop: leftover ? `Stop ${only ? 'it' : 'them'} now` : '',
  };
}

// ---------- the Swarm ----------

// Failed first, since it is the one state that may need the reader.
const STATES = ['failed', 'working', 'waiting', 'stopped', 'done'];
const STATE_LABELS = { failed: 'Failed', working: 'Working', waiting: 'Waiting', stopped: 'Stopped' };
const isLive = state => state === 'working' || state === 'waiting';

// The board as the banner reads it. A board without members has only counts.
function swarmView(board, hasUsage) {
  const blockers = new Map((board?.blockers || []).map(blocker => [blocker.handle, blocker]));
  const workers = (board?.members || []).filter(member => !member.isCoordinator).map(member => {
    const blocker = blockers.get(member.handle);
    const state = swarmMemberState(member);
    return { ...member, state, waitsFor: state === 'waiting' ? blocker?.files?.[0] || blocker?.blockedBy?.join(' and ') || '' : '',
      stuck: state === 'waiting' && Boolean(blocker?.stuck) };
  });
  const counts = swarmCounts(board);
  const groups = STATES.map(state => {
    const members = workers.filter(worker => worker.state === state);
    return { state, count: Number(counts[state]) || 0,
      names: members.map(worker => worker.handle + (worker.waitsFor ? ` for ${worker.waitsFor}` : '')).join(', ') };
  }).filter(group => group.count);
  const count = state => groups.find(group => group.state === state)?.count || 0;
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  if (!total) return null;
  return { board, workers, groups, count, total, hasUsage,
    settled: count('done') + count('stopped') === total,
    active: !hasUsage || groups.some(group => isLive(group.state)) };
}

const groupHtml = ({ state, count, names }, prefix = '') => `<span class="chat-swarm-group is-${state}"><span class="chat-swarm-count">${prefix}${count} ${state}</span>${names ? ` <span class="chat-swarm-names">${esc(names)}</span>` : ''}</span>`;

function swarmHeadHtml({ groups, total, count }, folded) {
  const allDone = total > 1 && count('done') === total;
  // Finished workers are named only when no other state needs the room.
  const counts = folded ? groups.map(group => groupHtml(
    group.state === 'done' && groups.length > 1 ? { ...group, names: '' } : group, allDone ? 'All ' : '')).join(' ')
    : `<span class="run-banner-count">${allDone ? `All ${total}` : `${count('done')} of ${total}`} done</span>`;
  return `${countedRing(count)}<strong>Swarm</strong> <span class="chat-swarm-groups">${counts}</span>`;
}

// The run's own time, tokens and estimated cost, the main agent's included.
function swarmFiguresHtml({ board, workers, hasUsage }) {
  if (!hasUsage) return '';
  const figures = [];
  const starts = workers.map(worker => instant(worker.startedAt)).filter(at => at !== null);
  if (starts.length) {
    const ends = workers.map(worker => instant(worker.endedAt));
    figures.push(elapsedHtml(new Date(Math.min(...starts)).toISOString(), ends.includes(null) ? null : Math.max(...ends)));
  }
  const tally = runTally(board);
  if (tally) {
    figures.push(`${costTokens(tally.tokens)} tokens`);
    if (tally.cost !== null) figures.push(esc(costUsd(tally.cost)));
  }
  // Short of a worker whose usage Orc can't read, or of a model with no price.
  const partial = tally && (board.crewPartial || tally.unpriced.length);
  return figures.join(' · ') + (partial ? ' (partial)' : '');
}

function workerRowHtml(worker, hasUsage) {
  const { state, handle } = worker;
  const text = (state === 'failed' && worker.error) || (worker.stuck && `Can’t start: ${worker.waitsFor} failed`) || (worker.waitsFor && `For ${worker.waitsFor}`) || worker.title || worker.task || '';
  const tokens = !hasUsage ? '' : Number.isFinite(worker.tokens) ? `${costTokens(worker.tokens)}<span class="sr-only"> tokens</span>` : '–';
  const ended = instant(worker.endedAt);
  const time = hasUsage && (isLive(state) || ended !== null) ? elapsedHtml(worker.startedAt, ended) : '';
  const spinner = state === 'working' ? '<span class="status-spinner" aria-hidden="true"></span>' : '';
  const cells = `<span class="run-banner-state is-${state}">${spinner}${STATE_LABELS[state] || esc(state)}</span> <span class="run-banner-name">${esc(handle)}</span> <span class="run-banner-task" title="${esc(text)}">${esc(text)}</span> <span class="run-banner-tokens">${tokens}</span> <span class="run-banner-time">${time}</span>`;
  return `<li>${worker.runId
    ? `<a class="run-banner-row" href="#${encodeURIComponent(worker.runId)}" data-focus-key="worker:${esc(handle)}">${cells}</a>`
    : `<span class="run-banner-row">${cells}</span>`}</li>`;
}

function swarmBodyHtml({ workers, groups, hasUsage }, runId) {
  const swarm = `#${encodeURIComponent(runId)}/__factory__`;
  const unfinished = STATES.filter(state => state !== 'done').flatMap(state => workers.filter(worker => worker.state === state));
  const more = unfinished.length - ROWS_SHOWN;
  const done = groups.find(group => group.state === 'done');
  return `${unfinished.length ? `<ul class="run-banner-rows">${unfinished.slice(0, ROWS_SHOWN).map(worker => workerRowHtml(worker, hasUsage)).join('')}</ul>` : ''}
    <div class="run-banner-foot">${more > 0 ? `<a href="${swarm}" data-focus-key="more">${more} more</a>` : ''}${done ? groupHtml(done) : ''}<a class="run-banner-open" href="${swarm}" data-focus-key="open">Open Agents${chevron('m9 5 7 7-7 7', 12)}</a></div>`;
}

// ---------- the banner on the page ----------

const PARTS_HTML = `<p class="run-banner-order" role="status" hidden></p>
  <section class="run-banner-wait" aria-label="Background work" hidden>
    <div class="run-banner-head"><span class="status-spinner" aria-hidden="true"></span><strong role="status"></strong><span class="run-banner-figures"></span></div>
    <div class="run-banner-wait-body"></div>
    <button type="button" class="chat-action" data-chat-action="stop-background" hidden></button>
  </section>
  <section class="run-banner-swarm" aria-label="Swarm" hidden>
    <div class="run-banner-head"><button type="button" class="run-banner-fold" aria-controls="run-banner-swarm-body"></button><span class="run-banner-figures"></span>${chevron('m5 9 7 7 7-7', 14, 'run-banner-chevron')}</div>
    <div class="run-banner-reading late-wait" hidden></div>
    <div id="run-banner-swarm-body" hidden></div>
  </section>
  <p class="run-banner-tasks-waiting" role="status" hidden></p>`;

let temporaryFold;
function readFolded() {
  if (temporaryFold !== undefined) return temporaryFold;
  try {
    const saved = localStorage.getItem(FOLDED_KEY);
    if (saved !== null) return saved === '1';
  } catch { /* Without storage, use the available space. */ }
  // On short phones the roster can leave only a line of conversation.
  const viewport = window.visualViewport;
  const height = viewport && Math.abs(viewport.scale - 1) < .01 ? viewport.height : innerHeight;
  return matchMedia(PHONE_MEDIA).matches && height < 700;
}
function saveFolded(folded) {
  try {
    localStorage.setItem(FOLDED_KEY, folded ? '1' : '0');
    temporaryFold = undefined;
  } catch {
    // Keep the button working for this visit when storage is unavailable.
    temporaryFold = folded;
  }
}

// Writes only a real change: the running times move on by themselves, and
// writing them would redraw every row at each poll. Focus goes back to the
// same control, or to `fallback` when that one has gone.
function write(element, html, fallback = null) {
  const key = html.replace(/(<span class="chat-working-time"[^>]*>)[^<]*/g, '$1');
  if (element._written === key) return;
  element._written = key;
  const focused = element !== document.activeElement && element.contains(document.activeElement)
    ? document.activeElement.dataset.focusKey : null;
  const scrolled = element.querySelector('.run-banner-rows')?.scrollTop || 0;
  // WebKit can lay out the empty element during replacement and clamp
  // Chat's scroll away from the latest message. Hold the old height until
  // the new rows have been laid out, only when the contents really change.
  const replacing = element.firstChild && html;
  if (replacing) {
    element.style.minHeight = `${element.offsetHeight}px`;
    void element.offsetHeight;
  }
  element.innerHTML = html;
  if (replacing) {
    void element.offsetHeight;
    element.style.minHeight = '';
  }
  const rows = element.querySelector('.run-banner-rows');
  if (rows && scrolled) rows.scrollTop = scrolled;
  // A redrawn spinner carries on from where the last one had turned to.
  for (const animation of element.getAnimations({ subtree: true })) animation.startTime = 0;
  if (focused) (element.querySelector(`[data-focus-key="${CSS.escape(focused)}"]`) || fallback)?.focus({ preventScroll: true });
}

function writeText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// Draws the banner in `slot` and keeps its Swarm read while it is on screen.
// The board stays on `session`, so coming back to a Chat shows it at once.
// `onDraw` runs after a board arrives, for the ticker of its running times.
export function createRunBanner(slot, session, { onDraw = () => {} } = {}) {
  slot.innerHTML = PARTS_HTML;
  const [order, wait, swarm, tasksLine] = slot.children;
  const fold = swarm.querySelector('.run-banner-fold');
  const reading = swarm.querySelector('.run-banner-reading');
  const body = swarm.querySelector('#run-banner-swarm-body');
  const { runId } = session;
  // Once queued or finished, default to counts without changing the reader's
  // preference for watching a live Swarm. Opening lasts for this visit.
  let mergeQueued = false;
  let openedSummary = false;
  let swarmShown = false;
  let workerCount = 0;
  let pending = 0;
  let readFailed = false;
  let reload = false;
  let hasBackground = false;
  let styled = isStyleLoaded('/run-banner.css');
  let loadedFor = null;
  let timer = 0;
  let request = null;

  // Chat can draw the count at once. The board and its stylesheet load in
  // parallel, so keep that count until both are ready to replace it.
  const visibleBoard = () => styled ? session.swarmView : null;
  const useSummary = () => mergeQueued || visibleBoard()?.settled;
  const drawSwarm = () => {
    const view = visibleBoard();
    if (!useSummary()) openedSummary = false;
    const folded = !view || (useSummary() ? !openedSummary : readFolded());
    // Chat counts finished workers too. Only expect a row with work still out.
    const readingRow = !view && pending && !readFailed && !mergeQueued && !readFolded();
    swarm.querySelector('.run-banner-head').classList.toggle('late-wait', !view && !workerCount);
    swarm.querySelector('.run-banner-chevron').toggleAttribute('hidden', !view);
    if (view) {
      fold.removeAttribute('aria-disabled');
      fold.setAttribute('aria-expanded', String(!folded));
      write(fold, swarmHeadHtml(view, folded));
    } else {
      fold.setAttribute('aria-disabled', 'true');
      fold.removeAttribute('aria-expanded');
      const status = workerCount ? 'Reading progress…' : 'Waiting for Chat…';
      if (readingRow) writeText(reading, status);
      const count = workerCount ? `${workerCount} worker${workerCount === 1 ? '' : 's'}` : readingRow ? '' : status;
      const retry = readFailed ? " Can't read progress. Trying again." : '';
      // Match the count's ring even before the board stylesheet loads.
      const ring = workerCount ? countedRing(state => (state === 'waiting' ? workerCount : 0))
        : '<span class="status-spinner" style="width:20px;height:20px" aria-hidden="true"></span>';
      write(fold, `${ring}<strong>Swarm</strong> <span>${count}${retry}</span>`);
    }
    const figures = swarm.querySelector('.run-banner-figures');
    figures.hidden = mergeQueued && folded;
    write(figures, view && !figures.hidden ? swarmFiguresHtml(view) : '');
    body.classList.toggle('run-banner-single', !folded && view.workers.length === 1 && !view.count('done'));
    write(body, folded ? '' : swarmBodyHtml(view, runId), fold);
    // Keep the reading row until its replacement is visible, as in write().
    body.hidden = folded;
    reading.hidden = !readingRow;
  };

  const schedule = active => {
    timer = setTimeout(() => {
      // Nobody is looking, so ask again later instead.
      if (slot.offsetParent && !document.hidden) load();
      else schedule(active);
    }, active ? WORKING_POLL_MS : SETTLED_POLL_MS);
  };

  const boardUrl = `/api/runs/${encodeURIComponent(runId)}/swarm/board`;
  const readBoard = async (signal, usage) => {
    try {
      const response = await fetch(boardUrl + (usage ? '?usage=1' : ''), { cache: 'no-store', signal });
      const view = response.ok && swarmView(await response.json(), usage);
      if (signal.aborted) return;
      if (view) session.swarmView = view;
      readFailed = !response.ok;
    } catch (error) {
      if (signal.aborted || error.name === 'AbortError') return;
      readFailed = true;
    }
    if (swarmShown && styled) {
      drawSwarm();
      onDraw();
    }
  };

  const load = async () => {
    if (request) {
      reload = true;
      return;
    }
    clearTimeout(timer);
    timer = 0;
    reload = false;
    request = new AbortController();
    const { signal } = request;
    // Show progress before the slower read of worker transcripts.
    if (!session.swarmView) await readBoard(signal, false);
    if (!signal.aborted && swarmShown) await readBoard(signal, true);
    if (signal.aborted) return;
    request = null;
    if (!swarmShown) return;
    if (reload) load();
    else schedule(session.swarmView?.active ?? true);
  };

  function fitSwarm() {
    if (swarmShown && !useSummary() && (visibleBoard() ? body : reading).hidden !== readFolded()) drawSwarm();
  }
  window.visualViewport?.addEventListener('resize', fitSwarm);
  // Blurring a phone draft restores the tabs and can move the pressed
  // control away before the click. Leave keyboard focus changes alone.
  swarm.addEventListener('mousedown', event => {
    if (event.button === 0 && document.activeElement?.id === 'chat-prompt'
        && matchMedia(PHONE_MEDIA).matches && event.target.closest('button, a')) event.preventDefault();
  });
  fold.addEventListener('click', () => {
    const view = visibleBoard();
    if (!view) return;
    const folding = fold.getAttribute('aria-expanded') === 'true';
    if (useSummary()) openedSummary = !folding;
    else saveFolded(folding);
    drawSwarm();
    onDraw();
  });

  const show = () => {
    wait.hidden = !styled || !hasBackground;
    tasksLine.hidden = !styled || !tasksLine.textContent;
    order.hidden = !order.firstChild;
    slot.hidden = !swarmShown && order.hidden && wait.hidden && tasksLine.hidden;
    if (swarmShown) drawSwarm();
    // Start the stylesheet alongside Chat when a task is out.
    if (styled || (!swarmShown && !hasBackground && !pending)) return;
    loadStyle('/run-banner.css').then(() => {
      if (styled) return;
      styled = true;
      show();
      if (swarmShown) onDraw();
    });
  };

  return {
    // `background` is backgroundPart's. `idle` says the main agent has
    // stopped, so any workers left are what the run waits for.
    update({ meta, swarmWorkers, background, idle }) {
      const stop = wait.querySelector('[data-chat-action]');
      if (!background?.stop && stop.matches(':focus-visible')) document.getElementById('chat-prompt')?.focus({ preventScroll: true });
      const follows = orderWarning(meta, run => `<a href="#${encodeURIComponent(run.runId)}" data-focus-key="order:${esc(run.runId)}">${esc(run.title)}</a>`);
      write(order, follows && `${follows}.`);
      hasBackground = !!background;
      if (background) {
        wait.classList.toggle('is-leftover', background.leftover);
        writeText(wait.querySelector('strong'), background.title);
        write(wait.querySelector('.run-banner-figures'), background.time);
        write(wait.querySelector('.run-banner-wait-body'), background.html);
        writeText(stop, background.stop);
        stop.hidden = !background.stop;
      }
      pending = tasksRunning(meta);
      mergeQueued = !!meta.mergeQueued;
      const tasksText = idle && pending && meta.status === 'running' && !meta.pendingQuestion ? tasksWaitingText(meta) : '';
      writeText(tasksLine, tasksText);
      // A launched worker places the banner before Ship can paint. A task
      // need not have a child, so only Chat can give the total (including 0).
      const awaitingCount = swarmWorkers === undefined && meta.outcome !== 'question'
        && meta.relationshipChildren?.some(child => child?.childRunId && isOrchestrationWorker(child));
      swarmShown = awaitingCount || isSwarmRun({ meta, swarmWorkers });
      swarm.hidden = !swarmShown;
      workerCount = swarmWorkers;
      show();
      if (!swarmShown || awaitingCount) return;
      const counts = `${swarmWorkers}:${pending}`;
      if (loadedFor === counts && (timer || request)) return;
      loadedFor = counts;
      load();
    },
    // A time in the banner still runs, so Chat's ticker must too.
    ticking: () => !slot.hidden && !!slot.querySelector('.chat-working-time'),
    dispose() {
      window.visualViewport?.removeEventListener('resize', fitSwarm);
      swarmShown = false;
      clearTimeout(timer);
      request?.abort();
      request = null;
    },
  };
}
