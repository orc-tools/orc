// The banner joined to the top of Chat's reply box: what the run is waiting
// for, and how its Swarm is getting on. Each part shows only when it applies.
import { esc } from './core.js';
import { formatElapsed } from './chat-timeline.js';
import { loadStyle } from './lazy-css.js';
import { tasksRunning, tasksWaitingText, waitingOnBackgroundTasks } from './run-presentation.js';
import { isSwarmRun } from './swarm-summary.js';
import { costTokens, costUsd, runTally } from './waterfall-model.js';

const SWARM_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 12h4a4 4 0 0 0 4-4V5h2M11 12a4 4 0 0 1 4 4v3h2"/></svg>';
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
const BAR_STATES = ['done', 'working', 'waiting', 'stopped', 'failed'];
const STATE_LABELS = { failed: 'Failed', working: 'Working', waiting: 'Waiting', stopped: 'Stopped' };
const isLive = state => state === 'working' || state === 'waiting';

// The board files a worker that someone stopped under failed.
const workerState = member => (['cancelled', 'interrupted'].includes(member.rawState) ? 'stopped' : member.state);

// The board as the banner reads it. A board without members has only counts.
function swarmView(board) {
  const blockers = new Map((board?.blockers || []).map(blocker => [blocker.handle, blocker]));
  const workers = (board?.members || []).filter(member => !member.isCoordinator).map(member => {
    const blocker = blockers.get(member.handle);
    const state = workerState(member);
    return { ...member, state, waitsFor: state === 'waiting' ? blocker?.files?.[0] || blocker?.blockedBy?.[0] || '' : '' };
  });
  const groups = STATES.map(state => {
    const members = workers.filter(worker => worker.state === state);
    return { state, count: workers.length ? members.length : Number(board?.progress?.[state]) || 0,
      names: members.map(worker => worker.handle + (worker.waitsFor ? ` for ${worker.waitsFor}` : '')).join(', ') };
  }).filter(group => group.count);
  const count = state => groups.find(group => group.state === state)?.count || 0;
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  return { board, workers, groups, count, total,
    settled: total > 0 && count('done') + count('stopped') === total,
    active: !board || groups.some(group => isLive(group.state)) };
}

const groupHtml = ({ state, count, names }, prefix = '') => `<span class="chat-swarm-group is-${state}"><span class="chat-swarm-count">${prefix}${count} ${state}</span>${names ? ` <span class="chat-swarm-names">${esc(names)}</span>` : ''}</span>`;

function swarmHeadHtml({ groups, total, count }, folded) {
  const allDone = total > 1 && count('done') === total;
  // Finished workers are named only when no other state needs the room.
  const counts = folded ? groups.map(group => groupHtml(
    group.state === 'done' && groups.length > 1 ? { ...group, names: '' } : group, allDone ? 'All ' : '')).join(' ')
    : total ? `<span class="run-banner-count">${allDone ? `All ${total}` : `${count('done')} of ${total}`} done</span>` : '';
  return `${SWARM_ICON}<strong>Swarm</strong> <span class="chat-swarm-groups">${counts}</span>`;
}

// The run's own time, tokens and estimated cost, the main agent's included.
function swarmFiguresHtml({ board, workers }) {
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

function workerRowHtml(worker) {
  const { state, handle } = worker;
  const text = (state === 'failed' && worker.error) || (worker.waitsFor && `For ${worker.waitsFor}`) || worker.title || worker.task || '';
  const tokens = Number.isFinite(worker.tokens) ? `${costTokens(worker.tokens)}<span class="sr-only"> tokens</span>` : '–';
  const ended = instant(worker.endedAt);
  const time = isLive(state) || ended !== null ? elapsedHtml(worker.startedAt, ended) : '';
  const cells = `<span class="run-banner-state is-${state}">${STATE_LABELS[state] || esc(state)}</span> <span class="run-banner-name">${esc(handle)}</span> <span class="run-banner-task" title="${esc(text)}">${esc(text)}</span> <span class="run-banner-tokens">${tokens}</span> <span class="run-banner-time">${time}</span>`;
  return `<li>${worker.runId
    ? `<a class="run-banner-row" href="#${encodeURIComponent(worker.runId)}" data-focus-key="worker:${esc(handle)}">${cells}</a>`
    : `<span class="run-banner-row">${cells}</span>`}</li>`;
}

function swarmBodyHtml({ workers, groups, count }, runId) {
  const swarm = `#${encodeURIComponent(runId)}/__factory__`;
  const unfinished = STATES.filter(state => state !== 'done').flatMap(state => workers.filter(worker => worker.state === state));
  const more = unfinished.length - ROWS_SHOWN;
  const done = groups.find(group => group.state === 'done');
  const blocks = BAR_STATES.flatMap(state => Array(count(state)).fill(`<i class="is-${state}"></i>`));
  return `<div class="run-banner-bar" aria-hidden="true">${blocks.join('')}</div>
    ${unfinished.length ? `<ul class="run-banner-rows">${unfinished.slice(0, ROWS_SHOWN).map(workerRowHtml).join('')}</ul>` : ''}
    <div class="run-banner-foot">${more > 0 ? `<a href="${swarm}" data-focus-key="more">${more} more</a>` : ''}${done ? groupHtml(done) : ''}<a class="run-banner-open" href="${swarm}" data-focus-key="open">Open Swarm${chevron('m9 5 7 7-7 7', 12)}</a></div>`;
}

// ---------- the banner on the page ----------

const PARTS_HTML = `<section class="run-banner-wait" aria-label="Background work" hidden>
    <div class="run-banner-head"><span class="status-spinner" aria-hidden="true"></span><strong role="status"></strong><span class="run-banner-figures"></span></div>
    <div class="run-banner-wait-body"></div>
    <button type="button" class="chat-action" data-chat-action="stop-background" hidden></button>
  </section>
  <section class="run-banner-swarm" aria-label="Swarm" hidden>
    <div class="run-banner-head"><button type="button" class="run-banner-fold" aria-expanded="false" aria-controls="run-banner-swarm-body"></button><span class="run-banner-figures"></span>${chevron('m5 9 7 7 7-7', 14, 'run-banner-chevron')}</div>
    <div id="run-banner-swarm-body" hidden></div>
  </section>
  <p class="run-banner-tasks-waiting" role="status" hidden></p>`;

const readFolded = () => { try { return localStorage.getItem(FOLDED_KEY) === '1'; } catch { return false; } };
const saveFolded = folded => { try { localStorage.setItem(FOLDED_KEY, folded ? '1' : '0'); } catch {} };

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
  element.innerHTML = html;
  const rows = element.querySelector('.run-banner-rows');
  if (rows && scrolled) rows.scrollTop = scrolled;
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
  const [wait, swarm, tasksLine] = slot.children;
  const fold = swarm.querySelector('.run-banner-fold');
  const body = swarm.querySelector('#run-banner-swarm-body');
  const { runId } = session;
  // A finished Swarm always starts folded; opening it lasts for this visit.
  let openedSettled = false;
  let swarmShown = false;
  let shown = false;
  let styled = false;
  let loadedFor = null;
  let timer = 0;
  let request = null;

  const drawSwarm = () => {
    const view = swarmView(session.swarmBoard);
    if (!view.settled) openedSettled = false;
    const folded = view.settled ? !openedSettled : readFolded();
    write(fold, swarmHeadHtml(view, folded));
    fold.setAttribute('aria-expanded', String(!folded));
    write(swarm.querySelector('.run-banner-figures'), swarmFiguresHtml(view));
    write(body, folded ? '' : swarmBodyHtml(view, runId), fold);
    body.hidden = folded;
    return view;
  };

  const schedule = active => {
    timer = setTimeout(() => {
      // Nobody is looking, so ask again later instead.
      if (slot.offsetParent && !document.hidden) load();
      else schedule(active);
    }, active ? WORKING_POLL_MS : SETTLED_POLL_MS);
  };

  const load = async () => {
    clearTimeout(timer);
    timer = 0;
    request?.abort();
    const mine = request = new AbortController();
    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/swarm/board?usage=1`, { cache: 'no-store', signal: mine.signal });
      if (response.ok) session.swarmBoard = await response.json();
    } catch {}
    if (request !== mine) return;
    request = null;
    if (!swarmShown) return;
    schedule(drawSwarm().active);
    onDraw();
  };

  fold.addEventListener('click', () => {
    const folding = fold.getAttribute('aria-expanded') === 'true';
    if (swarmView(session.swarmBoard).settled) openedSettled = !folding;
    else saveFolded(folding);
    drawSwarm();
    onDraw();
  });

  const show = () => {
    slot.hidden = !shown || !styled;
    if (!shown || styled) return;
    loadStyle('/run-banner.css').then(() => {
      if (styled) return;
      styled = true;
      show();
    });
  };

  return {
    // `background` is backgroundPart's. `idle` says the main agent has
    // stopped, so any workers left are what the run waits for.
    update({ meta, swarmWorkers, background, idle }) {
      const stop = wait.querySelector('[data-chat-action]');
      if (!background?.stop && stop.matches(':focus-visible')) document.getElementById('chat-prompt')?.focus({ preventScroll: true });
      wait.hidden = !background;
      if (background) {
        wait.classList.toggle('is-leftover', background.leftover);
        writeText(wait.querySelector('strong'), background.title);
        write(wait.querySelector('.run-banner-figures'), background.time);
        write(wait.querySelector('.run-banner-wait-body'), background.html);
        writeText(stop, background.stop);
        stop.hidden = !background.stop;
      }
      const tasksText = idle && tasksRunning(meta) && meta.status === 'running' && !meta.pendingQuestion ? tasksWaitingText(meta) : '';
      writeText(tasksLine, tasksText);
      tasksLine.hidden = !tasksText;
      swarmShown = isSwarmRun({ meta, swarmWorkers });
      swarm.hidden = !swarmShown;
      shown = !!background || !!tasksText || swarmShown;
      show();
      if (!swarmShown) return;
      drawSwarm();
      const counts = `${swarmWorkers}:${tasksRunning(meta)}`;
      if (loadedFor === counts && (timer || request)) return;
      loadedFor = counts;
      load();
    },
    // A time in the banner still runs, so Chat's ticker must too.
    ticking: () => !slot.hidden && !!slot.querySelector('.chat-working-time'),
    dispose() {
      swarmShown = false;
      clearTimeout(timer);
      request?.abort();
      request = null;
    },
  };
}
