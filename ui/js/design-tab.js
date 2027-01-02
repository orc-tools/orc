// The Design tab: Figma and the build side by side over the whole window
// (design-window.js), to point at and compare (design-bench.js). Its header says
// how close the build is and opens the list beside them, where each thing that is
// off or asked about is a line you settle with the run's agent. Whose turn a line
// is and what a press sends are design-talk.js's. What Orc cannot match by itself
// Claude can, from a button. Opening the tab, a frame or a line reads the run's
// own files and sends the run nothing; every message is a press.
import { focusControl, relativeStamp } from './core.js';
import { signInWords } from './figma-sign-in.js';
import { agentName } from './harnesses.js';
import { reducedMotion } from './motion.js';
import { qaInPlace } from './qa-launch.js';
import { agentWorking } from './run-presentation.js';
import { createBench } from './design-bench.js';
import { mountDesignDock, realAppHtml } from './design-dock.js';
import { coverRun, leaveDesign } from './design-window.js';
import { answersFor, factsOf, frameSays, headline, ignoredOf, isOffLine, isSettled, letDecide, messageFor, placesOf, recordFor, rowSays, tally, titleOf } from './design-talk.js';
import { ANSWERS, askRun, postFigma, safe, sayOnDesign } from './figma-actions.js';

const COMPACT = 730;
// A run changes many times a minute while it works.
const FRESH_MS = 4000;
const WAITING_MS = 3000;
// How often the run's files are read while the agent has a line.
const ON_IT_MS = 2500;
// How often they are read while Claude works out what goes with what.
const ASKING_MS = 1500;
// How long asking the run to read a frame holds off asking again.
const ASKED_MS = 2 * 60 * 1000;
// The run says it is working a moment after a press.
const PRESSED_MS = 20_000;
// How long a line that has just settled stays where it was.
const LINGER_MS = 1500;
const FIELD = { low: 34, high: 132 };
// The most lines one press answers, as figma_design.py takes them.
const SAYS_MAX = 200;
// Fewer than this are as quick to answer one by one.
const DECIDE_MIN = 3;
const FINISHED = ['merged', 'cancelled'];

const pending = new Set(['waiting', 'terminal']);
const icon = body => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const UP = icon('<path d="M8 13V3.5"/><path d="M4 7.5l4-4 4 4"/>');
const DOWN = icon('<path d="M4.5 6.5L8 10l3.5-3.5"/>');
const BACK = icon('<path d="M9.5 3.5L5 8l4.5 4.5"/>');
const TICK = icon('<path d="M3.5 8.5l3 3 6-7"/>');
const AGAIN = icon('<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/>');
const SPINNER = '<i class="status-spinner" aria-hidden="true"></i>';

const stamp = at => (at ? relativeStamp(new Date(at)).replace(/^Just now$/, 'just now') : '');

// What is open here on every run and after a reload: the list, which starts
// closed, and the sizes you can ignore in it.
const fold = (key, open) => {
  try { open = (localStorage.getItem(key) || (open ? 'open' : 'closed')) === 'open'; } catch {}
  return { get open() { return open; }, set open(now) {
    open = now;
    try { localStorage.setItem(key, now ? 'open' : 'closed'); } catch {}
  } };
};
const list = fold('orc-design-list', false), ignoredSizes = fold('orc-design-ignored', true);

// What you have open, typed and sent on each run, kept while Orc is open, so
// leaving the tab loses nothing and a send that fails still finds its words.
const remembered = new Map();
function memoryOf(runId) {
  if (!remembered.has(runId)) {
    remembered.set(runId, {
      open: new Map(),      // each frame's open line; null once you closed it
      place: 0,             // which of the open line's places is on show
      drafts: new Map(),    // what is typed on a line and not sent
      fresh: new Map(),     // parts you pressed that the run has no line for yet
      sending: new Map(),   // what is on its way, by line
      pressed: new Map(),   // when you last sent something on a line
      errors: new Map(),
      matching: new Map(),  // each frame Claude was asked about: {step, problem}
      settledOpen: false,
      queue: Promise.resolve(),
      changed: () => {},
    });
  }
  return remembered.get(runId);
}

// ---------- the list beside the canvases ----------
const said = (who, text) => `<p><b>${safe(who)}</b> ${safe(text)}</p>`;

const stateHtml = ({ tone, says, busy }) => `<span class="fd-state ${tone}">${busy ? SPINNER : ''}${says}</span>`;

function factsHtml(line) {
  const { figma, built, says } = factsOf(line);
  const numbers = figma == null ? '' : `${safe(figma)} in Figma, <em${isSettled(line) ? ' class="quiet"' : ''}>${safe(built)}</em> built.`;
  return `<span class="fd-facts">${[numbers, says].filter(Boolean).join(' ')}</span>`;
}

// Who a comment is from and its words. One of yours, or a question of the
// agent's about a part, reads as whoever spoke first.
function noteOf(line, agent) {
  if (line.kind === 'comment') return { by: line.author, text: line.label };
  const [first] = line.talk;
  return first ? { by: first.by === 'you' ? 'You' : agent, text: first.text } : { by: 'You', text: `on ${line.label}` };
}

function rowHtml(line, { turn, open, agent }) {
  const off = isOffLine(line), { by, text } = off ? {} : noteOf(line, agent);
  const [tone, answer] = ANSWERS[line.answer?.state] || [];
  const state = rowSays(line, turn, open) || (!off && answer ? { tone, says: answer } : null);
  return `<button type="button" class="fd-row${off ? '' : ' fd-note'}" data-line="${safe(line.key)}" aria-expanded="${open}">
    <i class="fd-num-pin${line.number ? '' : ' is-done'}${off ? ' is-off' : ''}" aria-hidden="true">${line.number || TICK}</i>
    <span class="fd-words">${off ? `<b>${safe(titleOf(line))}</b>` : `<b>${safe(by)}</b> ${safe(text)}`}</span>
    ${off ? factsHtml(line) : ''}${!open && line.why ? `<span class="fd-facts">${safe(line.why)}</span>` : ''}${state ? stateHtml(state) : ''}</button>`;
}

function talkHtml(line, { turn, agent, runId, closed, more, error, place }) {
  // The agent's note on a comment, until it has said more on the line.
  const note = line.answer?.note && !line.talk.some(entry => entry.by === 'run') ? said(agent, line.answer.note) : '';
  const talk = line.kind === 'part' ? line.talk.slice(1) : line.talk;
  const picks = closed || (turn !== 'yours' && turn !== 'chat') ? [] : answersFor(line);
  const last = line.talk[line.talk.length - 1];
  const wait = turn === 'asked'
    ? `<p class="fd-wait" role="status">${SPINNER}${safe(agent)} ${last?.by === 'you' && !last.picked ? 'is answering…' : 'is on it'}${more ? '<button type="button" class="fd-link" data-act="next">Next</button>' : ''}</p>`
    : turn === 'chat' ? `<p class="fd-wait"><a href="#${encodeURIComponent(runId)}/__chat__">Answered in Chat</a></p>` : '';
  const places = placesOf(line).length;
  const step = places > 1 ? `<p class="fd-wait">Showing place ${place + 1} of ${places}<button type="button" class="fd-link" data-act="place">Show the next</button></p>` : '';
  return `<div class="fd-talk">${step}${line.isNew && line.size ? `<p class="fd-why">${safe(line.size)}</p>` : ''}
    ${(line.replies || []).map(reply => said(reply.author, reply.message)).join('')}${note}
    ${talk.map(entry => said(entry.by === 'you' ? 'You' : agent, entry.text)).join('')}
    ${picks.length ? `<div class="fd-picks">${picks.map((pick, index) => `<orc-button size="compact" variant="${index ? 'ghost' : 'primary'}" data-pick="${index}">${safe(pick.text)}</orc-button>`).join('')}</div>` : ''}
    ${wait}${error ? `<p class="fd-error" role="alert">${safe(error)}</p>` : ''}
    ${closed ? '' : `<div data-reply-slot="${safe(line.key)}"></div>`}</div>`;
}

const wordsFor = line => (isSettled(line) ? 'Changed your mind? Say so…' : line.isNew ? 'What should change here?'
  : line.talk.some(entry => entry.by === 'you') ? 'Reply…' : 'Or say something else…');

function unreadHtml(links, asked) {
  if (!links.length) return '';
  return `<h3>Not read yet</h3><div class="fd-off">${links.map(link => `<div class="fd-unread"><a href="${safe(link.url)}" target="_blank" rel="noopener">${safe(link.nodeId ? `${link.fileName || 'Figma file'}, frame ${link.nodeId}` : `${link.fileName || 'Figma file'}, the whole file`)}</a>
    <button type="button" class="fd-link" data-act="read" data-url="${safe(link.url)}"${asked(link) ? ' aria-disabled="true">Asked' : '>Read it'}</button></div>`).join('')}</div>`;
}

// ---------- before there is a design to show ----------
function startHtml(data, { asked, error }) {
  const { connection, links } = data;
  const link = links[0] || {};
  const file = link.url ? `<a href="${safe(link.url)}" target="_blank" rel="noopener">${safe(link.fileName || 'a Figma file')}</a>` : 'Figma';
  const words = signInWords(connection);
  const shell = (title, body, foot) => `<div class="fd-start"><h2>${title}</h2><p>${body}</p>${foot}
    <p class="fd-error" role="alert"${error || words.error ? '' : ' hidden'}>${safe(error || words.error || '')}</p></div>`;
  const title = 'See the design beside the build';
  if (connection.state === 'connected') {
    return asked
      ? shell(title, `The run has been asked to read ${file}. It shows here once it has.`, `<button type="button" class="fd-link" data-act="read" data-url="${safe(link.url)}">Ask again</button>`)
      : shell(title, `This run links a frame in ${file}, which it has not read yet.`, `<orc-button variant="primary" data-act="read" data-url="${safe(link.url)}">Read the design</orc-button>
        <p class="fd-small">Sends this run a message asking it to read the frame and its comments.</p>`);
  }
  if (connection.state === 'waiting') {
    return shell('Approve Orc in your browser', 'Figma opened in your browser. Approve it there and this tab carries on.', `<orc-button variant="ghost" data-act="cancel">Cancel</orc-button>
      <p class="fd-small">Not there? Cancel and connect again.</p>`);
  }
  if (connection.state === 'terminal') {
    return shell('Sign in to Figma in Terminal', 'This version of the agent signs in from its own window. Choose Figma there, then come back.', `<orc-button variant="primary" data-act="connected">Signed in, carry on</orc-button>
      <button type="button" class="fd-link" data-act="cancel">Cancel</button>`);
  }
  if (!connection.canConnect) {
    return shell(title, `This run links a frame in ${file}. ${safe(connection.login)} can read it once Figma’s server is added to it.`, `<orc-button variant="ghost" data-act="read" data-url="${safe(link.url)}">Read the design</orc-button>
      <p class="fd-small">Sends this run a message asking it to read the frame.</p>`);
  }
  return shell(title, `This run links a frame in ${file}. Connect Figma once and this tab fills in here and on every later run.`, `<orc-button variant="primary" data-act="connect">Connect Figma</orc-button>
    <p class="fd-small">Opens your browser to approve. The run carries on either way.</p>`);
}

// ---------- the tab ----------
export function mountDesignTab({ run, slot, signal }) {
  const base = `/api/figma/runs/${encodeURIComponent(run.id)}`;
  const memory = memoryOf(run.id);
  let data = null;
  let readAt = 0;
  let timer = null;
  let due = Infinity;
  let reading = null;
  let heard = 0;       // answers the server has kept, so an older reading is dropped
  let bench = null;
  let listed = [];     // the lines as last drawn, in the list's own order
  let over = null;
  let drawn = false;
  let composing = false;
  // Whether each line was settled when last read, and the ones that just have.
  const was = new Map();
  const lingering = new Map();
  // When the run was asked to read each address, and the reading it had then.
  const asks = new Map();
  let error = '';

  const wide = matchMedia('(min-width: 900px)');
  wide.addEventListener('change', paintSwitch, { signal });
  const root = document.createElement('div');
  root.className = 'fd';
  slot.replaceChildren(root);
  const find = selector => root.querySelector(selector);
  const isCompact = () => root.classList.contains('compact');
  // On a phone the list is under the picture, so it is never shut.
  const isQuiet = () => !list.open && !isCompact();
  const tools = document.createElement('div');
  tools.className = 'fd-tools';
  const resize = new ResizeObserver(() => {
    const compact = root.clientWidth > 0 && root.clientWidth < COMPACT, changed = compact !== isCompact();
    root.classList.toggle('compact', compact);
    root.style.setProperty('--fd-tab', `${root.clientHeight}px`);
    if (!bench || !changed) return;
    placeTools();
    bench.setCompact(compact);
    paintRail();
  });
  resize.observe(root);
  // They stay on the picture while the list scrolls under it.
  const placeTools = () => (isCompact() ? find('.fd-stage').prepend(tools) : find('.fd-head').append(tools));

  // Over the window, with the way back in it from the start.
  function openOver() {
    root.innerHTML = `<header class="fd-head"><button type="button" class="fd-back" data-act="leave">${BACK}<span>Back to run</span></button><div class="fd-name"></div>
        <button type="button" class="fd-count" data-act="list" aria-controls="fd-rail"></button><orc-button class="fd-claude" variant="ghost" size="compact" data-act="claude" hidden></orc-button></header>
      <p class="fd-note-line no" role="alert" hidden></p>
      <section class="fd-rail" id="fd-rail" aria-label="How close the build is"><div class="fd-top"></div><div class="fd-lists" tabindex="-1"></div><div class="fd-foot" hidden></div></section>
      <section class="fd-stage"></section>`;
    root.classList.toggle('is-quiet', isQuiet());
    coverRun(true);
    // The tab it was opened with is under it now.
    if (document.activeElement?.closest('#tabbar, #head')) find('.fd-back').focus({ preventScroll: true });
  }
  // The run's files say whether there is a design to show, before it is read.
  if ((run.files || []).some(({ path }) => /^figma\/[^/]+\/frame\.json$/.test(path))) openOver();

  // The box you type in is one node for as long as the tab is up. A new reading
  // moves it, and never makes another.
  const reply = document.createElement('div');
  reply.className = 'fd-reply';
  reply.innerHTML = `<textarea rows="1" maxlength="1000"></textarea><button type="button" class="fd-send" data-act="send" aria-label="Send" disabled>${UP}</button>`;
  const [field, sendButton] = reply.children;
  field.addEventListener('compositionstart', () => { composing = true; }, { signal });
  field.addEventListener('compositionend', () => { composing = false; paintRail(); }, { signal });
  field.addEventListener('input', () => {
    if (field.value.trim()) memory.drafts.set(field.dataset.key, field.value); else memory.drafts.delete(field.dataset.key);
    drawField();
  }, { signal });

  const closed = () => FINISHED.includes(run.meta?.status);
  const agent = () => agentName(run.meta);
  const here = () => bench?.active() || null;
  const scroller = () => (isCompact() ? root : find('.fd-lists'));

  // The app can sit beside the design only where QA opens in Orc itself, in a
  // window with room for both, and for a frame whose page the run has checked.
  function pageOf(board) {
    try {
      const page = new URL(board.frame.built.page);
      return /^https?:$/.test(page.protocol) ? page.pathname + page.search + page.hash : null;
    } catch { return null; }
  }
  function paintSwitch() {
    if (!here()) return;
    const html = qaInPlace() && pageOf(here()) && wide.matches ? realAppHtml(false) : '';
    const { end } = bench.panes.built;
    if ((end.dataset.html || '') === html) return;
    end.dataset.html = html;
    end.innerHTML = html;
  }

  // Whether the run has been asked to read this and has not answered yet.
  function asked({ url, readAt: had = null }) {
    const ask = asks.get(url);
    return Boolean(ask) && ask.had === had && Date.now() - ask.at < ASKED_MS;
  }
  function paintAgain() {
    const button = bench.panes.figma.end.querySelector('[data-act="again"]');
    const waiting = asked(here().from);
    button.title = waiting ? 'The run has been asked to read it again' : `Read ${stamp(here().from.readAt)}. Read it again.`;
    button.classList.toggle('is-busy', waiting);
    if (waiting) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }

  function openRealApp() {
    const { frame } = here();
    const path = pageOf(here());
    const now = openNow();
    const line = now && isOffLine(now) ? { ...now, places: placesOf(now).slice(memory.place, memory.place + 1) } : null;
    qaInPlace()?.open(run.id, { beside: { path, width: frame.built.width,
      mount: beside => mountDesignDock({ ...beside, runId: run.id, slug: frame.slug, line }) } });
  }

  // ---------- the lines ----------
  // A line with what you have just said on it, before the server has kept it.
  function withSent(line) {
    const sent = memory.sending.get(line.key);
    if (!sent) return line;
    return { ...line, isNew: false, state: sent[sent.length - 1].keep ? 'kept' : 'open', why: '',
      talk: [...line.talk, ...sent.map(({ text, picked }) => ({ by: 'you', text, picked }))] };
  }

  // The frame's lines, and the parts of it you have pressed. One you wrote
  // nothing on goes as soon as another line is open.
  function linesOf(frame) {
    const mine = [...memory.fresh.values()].filter(({ slug, key }) => slug === frame.slug && (memory.open.get(slug) === key
      || memory.drafts.has(key) || memory.sending.has(key) || memory.errors.has(key)));
    return [...frame.lines, ...mine].map(withSent);
  }

  function countOf(frame) {
    const pressed = new Set([...memory.pressed].filter(([, at]) => Date.now() - at < PRESSED_MS).map(([key]) => key));
    const lines = linesOf(frame);
    return { lines, ...tally(lines, { working: agentWorking(run.meta || {}), pressed }) };
  }

  // Lines that have settled since the last reading stay a moment, so you see
  // what happened to them, and then fold away.
  function noteSettled({ slug }, lines) {
    for (const { key, state } of lines) {
      const settled = isSettled({ state });
      if (was.get(key) === false && settled && !lingering.has(key)) {
        lingering.set(key, setTimeout(() => {
          lingering.delete(key);
          if (memory.open.get(slug) === key && !memory.drafts.has(key)) memory.open.delete(slug);
          paintRail();
        }, LINGER_MS));
      } else if (!settled && lingering.has(key)) {
        clearTimeout(lingering.get(key));
        lingering.delete(key);
      }
      was.set(key, settled);
    }
  }

  function groups(lines) {
    const settled = lines.filter(line => isSettled(line) && !lingering.has(line.key));
    const live = lines.filter(line => !settled.includes(line));
    // What is off comes first, then the comments, with one run of numbers.
    const list = [...live.filter(isOffLine), ...live.filter(line => !isOffLine(line))].map((line, index) => ({ ...line, number: index + 1 }));
    return { list, settled: [...settled.filter(isOffLine), ...settled.filter(line => !isOffLine(line))] };
  }

  // ---------- drawing the list ----------
  function paintRail() {
    // Text being put together in an input method would be lost with its box.
    if (!here() || composing || signal.aborted) return;
    const board = here(), { frame } = board, quiet = isQuiet();
    root.classList.toggle('is-quiet', quiet);
    paintSwitch();
    paintAgain();
    const count = countOf(frame);
    noteSettled(frame, count.lines);
    const { list: lines, settled } = groups(count.lines);
    listed = [...lines, ...settled];
    // With nothing open, the first line that is yours opens itself.
    let open = openKey();
    const lost = open !== null && !listed.some(line => line.key === open);
    if (lost) {
      open = listed.find(line => count.yours.some(item => item.key === line.key))?.key;
      if (open) memory.open.set(frame.slug, open); else memory.open.delete(frame.slug);
      memory.place = 0;
    }
    if (memory.place >= placesOf(listed.find(line => line.key === open) || {}).length) memory.place = 0;
    const itemHtml = line => {
      const turn = count.turns.get(line.key);
      const isOpen = line.key === open;
      return `<li class="fd-item${isOpen ? ' now' : ''}" data-key="${safe(line.key)}">${rowHtml(line, { turn, open: isOpen, agent: agent() })}${isOpen
        ? talkHtml(line, { turn, agent: agent(), runId: run.id, closed: closed(), place: memory.place, error: memory.errors.get(line.key), more: count.yours.length > 0 }) : ''}</li>`;
    };
    const foldHtml = (id, act, title, isOpen, body) => `<h3 id="${id}"><button type="button" class="fd-fold" data-act="${act}" aria-expanded="${isOpen}">${title}${DOWN}</button></h3>${isOpen ? body : ''}`;
    const ignored = ignoredOf(frame.sizes);
    const linked = bench.boards().filter(item => item.frame);
    const frameHtml = item => {
      const { tone, says } = frameSays(item.frame.status, item === board ? count : countOf(item.frame));
      return `<button type="button" class="fd-frame" data-board="${safe(item.key)}" aria-current="${item === board}"><span>${safe(item.name)}</span><small class="${tone}">${says}</small></button>`;
    };
    const top = headline(frame.status, count, { agent: agent(), when: stamp(frame.built?.checkedAt), finished: closed(), commentsIssue: frame.commentsIssue, sizes: frame.sizes });
    paintHead(board, linked, top);
    const decide = closed() || count.yours.length < DECIDE_MIN ? '' : count.begun || count.yours.length < count.left.length ? 'the rest' : `all ${count.yours.length}`;
    drawParts([
      ['.fd-top', `<p>${safe(top.under)}</p>`],
      ['.fd-lists', `${linked.length > 1 ? `<div class="fd-frames" role="group" aria-label="Frames">${linked.map(frameHtml).join('')}</div>` : ''}
        ${lines.length ? `<ul>${lines.map(itemHtml).join('')}</ul>` : ''}
        ${settled.length ? foldHtml('fd-settled', 'settled', `Settled <span>${settled.length}</span>`, memory.settledOpen, `<ul>${settled.map(itemHtml).join('')}</ul>`) : ''}
        ${ignored.length ? foldHtml('fd-ignored', 'ignored', `${ignored.reduce((sum, { count: some }) => sum + some, 0)} you can ignore`, ignoredSizes.open,
    `<ul class="fd-ignored">${ignored.map(({ count: some, says }) => `<li><b>${some}</b><span>${says}</span></li>`).join('')}</ul>`) : ''}
        ${unreadHtml(data.links, asked)}<p class="fd-error" role="alert"${error ? '' : ' hidden'}>${safe(error)}</p>`],
      ['.fd-foot', decide && `<orc-button variant="ghost" data-act="all">Let ${safe(agent())} decide ${decide}</orc-button>`],
    ]);
    bench.setLines({ open: open || null, place: memory.place, closed: closed(), quiet, fixed: listed.filter(line => line.state === 'fixed' && lingering.has(line.key)).map(line => line.key),
      lines: listed.map(line => ({ ...line, author: noteOf(line, agent()).by, asked: count.turns.get(line.key) === 'asked' })) });
    if (lost && open) bench.look(open);
    drawn = true;
    if (count.left.length > count.yours.length) later(ON_IT_MS);
  }

  // The bar over both sides: which frame this is, how close it is, which opens the
  // list, and what Claude can still work out.
  function paintHead(board, linked, top) {
    const verdict = find('.fd-count'), claude = find('.fd-claude'), about = claudeSays(board.frame);
    drawIn(find('.fd-name'), linked.length > 1 ? `<orc-select size="compact" aria-label="Frame">${linked.map(item =>
      `<option value="${safe(item.key)}"${item === board ? ' selected' : ''}>${safe(item.name)}</option>`).join('')}</orc-select>` : `<h2>${safe(board.name)}</h2>`);
    drawIn(verdict, `${top.tone === 'on' ? SPINNER : ''}<span>${safe(top.says)}</span>${DOWN}`);
    verdict.className = `fd-count ${top.tone}`;
    verdict.setAttribute('aria-expanded', String(list.open));
    claude.hidden = !about.text;
    drawIn(claude, `${about.busy ? SPINNER : ''}${safe(about.text)}`);
    if (about.busy) claude.setAttribute('aria-disabled', 'true'); else claude.removeAttribute('aria-disabled');
    const note = find('.fd-note-line');
    note.hidden = !about.problem;
    if (note.textContent !== about.problem) note.textContent = about.problem;
  }
  function drawIn(node, html) {
    if (node.drawn === html) return;
    node.drawn = html;
    node.innerHTML = html;
  }

  // Opens the list beside the two sides, or shuts it.
  function showList(open) {
    list.open = open;
    paintRail();
  }

  // ---------- what Claude works out ----------
  // What the button in the header says: what Orc could not match by itself, or the
  // fonts and colours the run never read from Figma.
  function claudeSays(frame) {
    const { step, error: failed } = frame.asking, { layers, elements } = bench.rest();
    const problem = failed || memory.matching.get(frame.slug)?.problem || '';
    if (step && !failed) return { busy: true, text: step === 'look' ? 'Claude is reading the rest in Figma' : 'Claude is matching the rest', problem: '' };
    if (!frame.built) return { problem };
    if (layers.length && elements.length) return { text: `Match ${layers.length} more with Claude`, problem };
    return { text: frame.looks.unread ? 'Read the fonts and colours from Figma' : '', problem };
  }

  async function beginStep(frame, step) {
    const kept = memory.matching.get(frame.slug);
    memory.matching.set(frame.slug, { step, problem: kept?.problem || '' });
    memory.changed(await postFigma(`${base}/design`, { action: step, frame: frame.slug, ...(step === 'match' && bench.rest()) }));
  }
  // One press reads what the run has not, which often settles it, and then matches
  // what is still alone.
  async function askClaude(frame) {
    memory.matching.delete(frame.slug);
    await beginStep(frame, frame.looks.unread ? 'look' : 'match');
  }
  function followClaude(frame) {
    const mine = memory.matching.get(frame.slug), { step, error: failed } = frame.asking;
    if (step && !failed) return void later(ASKING_MS);
    if (!mine?.step) return;
    memory.matching.set(frame.slug, { step: null, problem: failed || mine.problem });
    const { layers, elements } = bench.rest();
    if (mine.step === 'look' && layers.length && elements.length) beginStep(frame, 'match').catch(failure => claudeFailed(frame, failure));
  }
  function claudeFailed(frame, failure) {
    memory.matching.set(frame.slug, { step: null, problem: failure.message });
    paintRail();
  }

  // Draws the parts that changed, with the keyboard, the caret and the scroll
  // where they were, and lets what moved glide to its new place.
  function drawParts(parts) {
    const changed = parts.map(([selector, html]) => [find(selector), html]).filter(([node, html]) => node.drawn !== html);
    if (changed.length) {
      const held = find('.fd-rail').contains(document.activeElement) ? document.activeElement : null;
      const caret = held === field ? { key: field.dataset.key, at: [field.selectionStart, field.selectionEnd] } : null;
      const name = held && !caret && ['data-line', 'data-pick', 'data-act', 'data-board', 'data-url'].find(item => held.hasAttribute(item));
      const again = name && `.fd-rail [${name}="${CSS.escape(held.getAttribute(name))}"]`;
      const moving = () => [...root.querySelectorAll('.fd-lists [data-key], .fd-lists h3')].map(node => [node.dataset.key || node.id, node]);
      const places = new Map(moving().map(([key, node]) => [key, node.getBoundingClientRect().top]));
      const from = scroller().scrollTop;
      for (const [node, html] of changed) {
        node.drawn = html;
        node.innerHTML = html;
        if (node.matches('.fd-foot')) node.hidden = !html;
      }
      placeField();
      scroller().scrollTop = from;
      if (caret && field.isConnected && field.dataset.key === caret.key) {
        field.focus({ preventScroll: true });
        field.setSelectionRange(...caret.at);
      } else if (again) focusControl(root.querySelector(again), { preventScroll: true });
      // What had the keyboard is gone, and the list still wants its keys.
      if (held && !find('.fd-rail').contains(document.activeElement)) find('.fd-lists').focus({ preventScroll: true });
      if (drawn && !reducedMotion()) {
        const moves = moving().map(([key, node]) => [node, places.has(key) ? places.get(key) - node.getBoundingClientRect().top : null]);
        // From the next frame, so what scrolls to a line now finds it where it will be.
        requestAnimationFrame(() => {
          for (const [node, by] of moves) {
            if (by === null) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
            else if (Math.abs(by) > 1) node.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2, .8, .2, 1)' });
          }
        });
      }
    } else placeField();
    paintOver();
  }

  function placeField() {
    const at = find('[data-reply-slot]');
    if (!at) return;
    const key = at.dataset.replySlot, line = listed.find(item => item.key === key), draft = memory.drafts.get(key) || '';
    if (reply.parentNode !== at) at.append(reply);
    field.dataset.key = key;
    if (field.value !== draft && field.value.trim() !== draft.trim()) field.value = draft;
    field.placeholder = wordsFor(line);
    field.setAttribute('aria-label', `${titleOf(line)}: ${wordsFor(line).replace('…', '')}`);
    drawField();
  }

  // Once you have typed something, sending it is the one green thing.
  function drawField() {
    const typed = Boolean(field.value.trim());
    sendButton.disabled = !typed;
    find('.fd-item.now [data-pick="0"]')?.setAttribute('variant', typed ? 'ghost' : 'primary');
    // Measuring the box shuts it for a moment, which would move what scrolls it.
    const view = scroller(), top = view.scrollTop;
    field.style.height = `${FIELD.low}px`;
    field.style.height = `${Math.min(FIELD.high, Math.max(FIELD.low, field.scrollHeight + 2))}px`;
    if (view.scrollTop !== top) view.scrollTop = top;
  }

  function paintOver() {
    for (const item of root.querySelectorAll('.fd-item')) item.classList.toggle('is-over', item.dataset.key === over && !item.classList.contains('now'));
  }

  // ---------- what a press does ----------
  // The open line, which only the list shows.
  const openKey = () => (isQuiet() || !here() ? null : memory.open.get(here().frame.slug));
  const openNow = () => listed.find(line => line.key === openKey());

  function openLine(key, { type = false, stay = false, place = 0 } = {}) {
    memory.place = place;
    memory.open.set(here().frame.slug, key);
    if (listed.some(line => line.key === key && isSettled(line) && !lingering.has(key))) memory.settledOpen = true;
    paintRail();
    if (!stay) bench.look(key);
    const now = find('.fd-item.now');
    now?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' });
    if (type && field.isConnected) field.focus({ preventScroll: true });
    else now?.querySelector('[data-line]').focus({ preventScroll: true });
  }

  // Closes the open line, and leaves the keyboard on its row.
  function close(forget) {
    const { slug } = here().frame, key = memory.open.get(slug), held = find('.fd-rail').contains(document.activeElement);
    forget(slug);
    paintRail();
    bench.whole();
    if (held && key) find(`.fd-rail [data-line="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  }
  const letGo = () => close(slug => memory.open.set(slug, null));
  const openNothing = () => close(slug => memory.open.delete(slug));

  // The next line that is yours, after the one you have just answered.
  function next(after) {
    const { yours } = countOf(here().frame), from = listed.findIndex(line => line.key === after);
    const line = [...listed.slice(from + 1), ...listed.slice(0, Math.max(0, from))].find(item => yours.some(mine => mine.key === item.key));
    if (line) openLine(line.key); else openNothing();
  }

  // A part with a line of its own opens it; any other gets a comment of yours.
  function pressPart(pair) {
    if (isQuiet()) list.open = true;
    const { slug, built: page } = here().frame;
    const placeIn = line => placesOf(line).findIndex(({ layers }) => layers.length === 1 && layers[0] === pair.id);
    const own = listed.find(line => placeIn(line) >= 0 && (line.kind === 'part' || (isOffLine(line) && !isSettled(line))));
    if (own) return openLine(own.key, { type: true, place: placeIn(own) });
    const key = `new:${pair.id}`;
    const size = part => part && `${Math.round(part.box.width)} × ${Math.round(part.box.height)}`;
    const figma = size(pair.figma), built = size(pair.built);
    memory.fresh.set(key, { key, slug, kind: 'part', label: pair.name, layer: pair.id, layers: [pair.id], state: 'open', talk: [], isNew: true,
      size: !built ? (page ? 'Only in Figma.' : `${figma} in Figma.`) : figma === built ? `${figma}, the same on both sides.` : `${figma} in Figma, ${built} built.` });
    return openLine(key, { type: true, stay: true });
  }

  // What you say shows at once, goes to the run as one message, and is kept.
  function say(says) {
    const { slug } = here().frame;
    const entries = says.map(({ line, choice, text }) => ({ key: line.key, layer: line.layer, text: choice?.text || text, picked: Boolean(choice), keep: Boolean(choice?.keep) }));
    const message = messageFor(says), record = recordFor(says);
    error = '';
    for (const entry of entries) {
      memory.errors.delete(entry.key);
      if (!entry.picked) memory.drafts.delete(entry.key);
      memory.sending.set(entry.key, [...(memory.sending.get(entry.key) || []), entry]);
      memory.pressed.set(entry.key, Date.now());
    }
    const land = () => {
      for (const entry of entries) {
        const left = (memory.sending.get(entry.key) || []).filter(item => item !== entry);
        if (left.length) memory.sending.set(entry.key, left); else memory.sending.delete(entry.key);
      }
    };
    memory.queue = memory.queue.then(() => sayOnDesign(run.id, message, slug, record)).then(body => {
      land();
      for (const { key, layer } of entries) if (layer) settleKey(slug, key, layer, body);
      memory.changed(body);
    }, failure => {
      land();
      for (const { key, picked, text } of entries) {
        memory.pressed.delete(key);
        if (!picked && !failure.sent) memory.drafts.set(key, [text, memory.drafts.get(key)].filter(Boolean).join('\n'));
      }
      memory.errors.set(entries[0].key, failure.message);
      memory.open.set(slug, entries[0].key);
      memory.changed();
    });
  }

  // The run has its own line now for a part you pressed. It takes over whatever
  // you had on yours.
  function settleKey(slug, key, layer, body) {
    const line = body.frames.find(frame => frame.slug === slug)?.lines.find(item => item.kind === 'part' && item.layers[0] === layer);
    memory.fresh.delete(key);
    if (!line) return;
    for (const map of [memory.drafts, memory.sending, memory.pressed, memory.errors]) {
      if (!map.has(key)) continue;
      map.set(line.key, map.get(key));
      map.delete(key);
    }
    for (const entry of memory.sending.get(line.key) || []) entry.key = line.key;
    if (field.dataset.key === key) field.dataset.key = line.key;
    if (memory.open.get(slug) === key) memory.open.set(slug, line.key);
  }
  memory.changed = body => {
    if (signal.aborted) return;
    if (body) {
      heard += 1;
      data = body;
      readAt = Date.now();
    }
    paint();
  };

  function pick(index) {
    const line = openNow(), choice = line && answersFor(line)[index];
    if (!choice) return;
    say([{ line, choice }]);
    next(line.key);
  }
  function send() {
    const line = openNow(), text = field.value.trim();
    if (!line || !text) return;
    // Words given back by a send that failed can add up to more than the box takes.
    if (text.length > field.maxLength) {
      memory.errors.set(line.key, `Keep it to ${field.maxLength} characters. This is ${text.length}.`);
      return void paintRail();
    }
    field.value = '';
    say([{ line, text }]);
    paintRail();
    field.focus({ preventScroll: true });
    showLast();
  }
  function decideAll() {
    say(countOf(here().frame).yours.slice(0, SAYS_MAX).map(letDecide));
    openNothing();
  }

  // The newest words and the box under them, wherever the list was.
  function showLast() {
    const talk = find('.fd-item.now .fd-talk');
    talk?.querySelector('.fd-reply')?.scrollIntoView({ block: 'nearest' });
    [...talk?.querySelectorAll(':scope > p') || []].pop()?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- reading the run ----------
  async function paint() {
    if (!data || signal.aborted) return;
    if (!data.frames.length) {
      bench = null;
      coverRun(false);
      const html = startHtml(data, { asked: asks.size > 0, error });
      if (root.dataset.html !== html) {
        root.dataset.html = html;
        root.innerHTML = html;
      }
      return;
    }
    if (!bench) {
      delete root.dataset.html;
      if (!find('.fd-head')) openOver();
      bench = createBench(find('.fd-stage'), {
        runId: run.id, signal, bar: tools,
        onLine: (key, place) => openLine(key, { place, type: listed.some(line => line.key === key && !isOffLine(line)) }),
        onPart: pressPart,
        onFrame: showFrame,
        onEmpty: () => { if (!isQuiet()) letGo(); },
        onHover: key => { over = key; paintOver(); },
      });
      placeTools();
      bench.setCompact(isCompact());
      bench.panes.figma.end.innerHTML = `<button type="button" class="fd-again" data-act="again" aria-label="Read the design again">${AGAIN}</button>`;
      const lists = find('.fd-lists');
      lists.addEventListener('pointerover', event => hoverRow(event.target.closest('.fd-item')?.dataset.key || null), { signal });
      lists.addEventListener('pointerleave', () => hoverRow(null), { signal });
    }
    const before = openNow();
    await bench.setFrames(data.frames);
    if (signal.aborted) return;
    paintRail();
    followClaude(here().frame);
    const after = openNow();
    if (before && after?.key === before.key && after.talk.length > before.talk.length) showLast();
  }
  function hoverRow(key) {
    if (over === key) return;
    over = key;
    bench.setOver(key);
    paintOver();
  }
  function showFrame(key) {
    bench.showBoard(key);
    paintRail();
    followClaude(here().frame);
  }

  // Reads again after `ms`, unless something already asked for that sooner.
  function later(ms) {
    if (Date.now() + ms >= due) return;
    clearTimeout(timer);
    due = Date.now() + ms;
    timer = setTimeout(load, ms);
  }

  async function load() {
    clearTimeout(timer);
    due = Infinity;
    // Coming back to the window reads at once.
    if (signal.aborted || (data && document.hidden)) return;
    if (reading) return reading;
    const kept = heard;
    reading = fetch(`${base}/design`, { cache: 'no-store', signal }).then(async response => {
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || 'The design could not be read from this run. Try the tab again.');
      if (kept !== heard) return void later(FRESH_MS);
      data = body;
      readAt = Date.now();
      if (pending.has(body.connection.state)) later(WAITING_MS);
      else if (asks.size) later(ASKED_MS);
      await paint();
    }).catch(failure => {
      if (failure.name === 'AbortError') return;
      if (!data) {
        coverRun(false);
        root.innerHTML = `<p class="fd-error" role="alert">${safe(failure.message)}</p>`;
      }
      else later(FRESH_MS);
    }).finally(() => { reading = null; });
    return reading;
  }

  async function act(button, action) {
    if (action === 'leave') return leaveDesign();
    if (action === 'list') return isCompact() ? null : showList(!list.open);
    if (action === 'send') return send();
    if (action === 'next') return next(memory.open.get(here().frame.slug));
    if (action === 'all') return decideAll();
    if (action === 'place') {
      const { key, ...line } = openNow();
      memory.place = (memory.place + 1) % placesOf(line).length;
      paintRail();
      return bench.look(key);
    }
    if (action === 'settled') {
      memory.settledOpen = !memory.settledOpen;
      return paintRail();
    }
    if (action === 'ignored') {
      ignoredSizes.open = !ignoredSizes.open;
      return paintRail();
    }
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (action === 'claude') {
      const { frame } = here();
      return askClaude(frame).catch(failure => claudeFailed(frame, failure));
    }
    button.setAttribute('aria-disabled', 'true');
    error = '';
    try {
      if (action === 'read' || action === 'again') {
        const from = action === 'again' ? here().from : { url: button.dataset.url };
        await askRun(run.id, 'read', from.url, signal);
        asks.set(from.url, { had: from.readAt ?? null, at: Date.now() });
      } else await postFigma(base, { action }, signal);
      if (!bench || asks.size) await load();
    } catch (failure) {
      if (failure.name === 'AbortError') return;
      error = failure.message;
    }
    button.removeAttribute('aria-disabled');
    if (bench) paintRail(); else await paint();
  }

  root.addEventListener('click', event => {
    const target = event.target.closest('[data-act], [data-board], [data-built], [data-pick], .fd-rail [data-line]');
    if (!target) return;
    if (target.dataset.built) {
      if (target.dataset.built === 'app') openRealApp();
    } else if (target.dataset.act) act(target, target.dataset.act);
    else if (target.dataset.board) showFrame(target.dataset.board);
    else if (target.dataset.pick) pick(Number(target.dataset.pick));
    else if (target.getAttribute('aria-expanded') === 'true') letGo();
    else openLine(target.dataset.line);
  }, { signal });
  root.addEventListener('change', event => {
    if (event.target.closest('.fd-name')) showFrame(event.target.closest('orc-select').value);
  }, { signal });

  // The keyboard in the list. What it takes stops here: Orc has shortcuts on
  // plain letters.
  root.addEventListener('keydown', event => {
    if (!bench || isQuiet() || event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.keyCode === 229) return;
    if (event.target.closest('.fd-stage') && event.key !== 'Escape') return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === 'Escape') letGo();
    else if (event.target === field) {
      event.stopPropagation();
      if (event.key !== 'Enter' || event.shiftKey) return;
      send();
    } else if (step) {
      const shown = listed.filter(line => memory.settledOpen || !isSettled(line) || lingering.has(line.key));
      const at = shown.indexOf(openNow());
      const to = shown[at < 0 ? (step > 0 ? 0 : shown.length - 1) : at + step];
      if (to) openLine(to.key);
    } else if (/^[1-9]$/.test(event.key)) {
      focusControl(find(`.fd-item.now [data-pick="${Number(event.key) - 1}"]`), { preventScroll: true });
    } else {
      if (event.key.length !== 1 || event.key === ' ') return;
      event.stopPropagation();
      // The letter itself then lands in the box.
      if (field.isConnected) field.focus({ preventScroll: true });
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  }, { signal });
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    for (const wait of lingering.values()) clearTimeout(wait);
    resize.disconnect();
    coverRun(false);
  }, { once: true });
  // Times such as "3 minutes ago", and anything the run wrote meanwhile.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); }, { signal });
  load();

  return {
    update(now) {
      const worked = agentWorking(run.meta || {});
      run = now || run;
      const age = Date.now() - readAt;
      if (age > FRESH_MS) load(); else later(FRESH_MS - age);
      if (worked !== agentWorking(run.meta || {})) paintRail();
    },
  };
}
