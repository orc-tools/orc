// The Design tab beside Chat and QA: how close the build is to Figma, what is
// off, Figma's comments, and both sides on one canvas (design-bench.js). Opening
// it reads the run's own files and never Figma, and sends the run nothing;
// connecting and asking the run to read the design each need a press.
import { signInWords } from '/js/figma-sign-in.js';
import { qaInPlace } from '/js/qa-launch.js';
import { createBench } from './design-bench.js';
import { mountDesignDock, realAppHtml } from './design-dock.js';
import { ANSWERS, askRun, postFigma, safe, verdictHtml } from './figma-actions.js';

const COMPACT = 730;
// A run changes many times a minute while it works.
const FRESH_MS = 4000;
const WAITING_MS = 3000;
const NEARBY_SHOWN = 5;
// How long asking the run to read a frame holds off asking again.
const ASKED_MS = 2 * 60 * 1000;

const pending = new Set(['waiting', 'terminal']);

// ---------- the list beside the canvases ----------
function boardState(board) {
  if (!board.frame) return '<small>Not built yet</small>';
  const { status, off } = board.frame;
  if (status === 'fail') return `<small class="no">${off.length ? `${off.length} to fix` : 'Comments open'}</small>`;
  return status === 'pass' ? '<small class="yes">Matches</small>' : '<small>Not checked yet</small>';
}

function framesHtml(boards, here, all) {
  const row = board => `<button type="button" class="fd-frame" data-board="${safe(board.key)}" aria-current="${board === here}"><span>${safe(board.name)}</span>${boardState(board)}</button>`;
  const own = boards.filter(board => board.frame);
  const others = boards.filter(board => !board.frame);
  const some = all || others.length <= NEARBY_SHOWN ? others : others.slice(0, NEARBY_SHOWN);
  const more = others.length - some.length;
  return `<div class="fd-frames" role="group" aria-label="Frames">${[...own, ...some].map(row).join('')}
    ${more ? `<button type="button" class="fd-link fd-more" data-act="more">${more} more beside ${more === 1 ? 'it' : 'them'} in Figma</button>` : ''}</div>`;
}

// Each reading of the run brings its items anew.
const sameItem = (a, b) => Boolean(a && b) && a.kind === b.kind && a.label === b.label && String(a.layers) === String(b.layers);

function offHtml(board, chosen) {
  const off = board.frame?.off || [];
  if (!off.length) return '';
  return `<h3>What’s off</h3><div class="fd-off">${off.map((item, index) => {
    const value = item.kind === 'missing' ? '<span class="fd-num"><em>Missing</em></span>'
      : item.kind === 'size' ? `<span class="fd-num">${safe(item.figma)}, built <em>${safe(item.built)}</em></span>` : '';
    return `<button type="button" class="fd-row" data-off="${index}" aria-pressed="${sameItem(item, chosen)}"><span>${safe(item.label)}${item.kind === 'eye' ? '<small>Judged by eye</small>' : ''}</span>${value}</button>`;
  }).join('')}</div>`;
}

function commentsHtml(comments) {
  if (!comments.length) return '';
  return `<h3>Comments in Figma <span>${comments.length} open</span></h3><ol class="fd-notes">${comments.map((comment, index) => {
    const [tone, says] = ANSWERS[comment.answer?.state] || [];
    const replies = (comment.replies || []).map(reply => `<span class="fd-reply"><b>${safe(reply.author)}</b> ${safe(reply.message)}</span>`).join('');
    const answer = says ? `<span class="${tone}" title="${safe(comment.answer.note)}">${says}</span>` : '';
    return `<li><button type="button" class="fd-note" data-comment="${safe(comment.id)}"><i class="fd-num-pin" aria-hidden="true">${index + 1}</i><span><b>${safe(comment.author)}</b> ${safe(comment.message)}${replies}${answer}</span></button></li>`;
  }).join('')}</ol>`;
}

function unreadHtml(links, asked) {
  if (!links.length) return '';
  return `<h3>Not read yet</h3><div class="fd-off">${links.map(link => `<div class="fd-row is-link"><a href="${safe(link.url)}" target="_blank" rel="noopener">${safe(link.nodeId ? `${link.fileName || 'Figma file'}, frame ${link.nodeId}` : `${link.fileName || 'Figma file'}, the whole file`)}</a>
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
  let data = null;
  let readAt = 0;
  let timer = null;
  let reading = null;
  let bench = null;
  let chosen = null;
  let allFrames = false;
  // When the run was asked to read each address, and the reading it had then.
  const asks = new Map();
  let error = '';

  const wide = matchMedia('(min-width: 900px)');
  wide.addEventListener('change', paintSwitch, { signal });
  const root = document.createElement('div');
  root.className = 'fd';
  slot.replaceChildren(root);
  const resize = new ResizeObserver(() => {
    const compact = root.clientWidth > 0 && root.clientWidth < COMPACT;
    root.classList.toggle('compact', compact);
    bench?.setCompact(compact);
  });
  resize.observe(root);

  // The app can sit beside the design only where QA opens in Orc itself, in a
  // window with room for both, and for a frame whose page the run has checked.
  function pageOf(board) {
    try {
      const page = new URL(board.frame.built.page);
      return /^https?:$/.test(page.protocol) ? page.pathname + page.search + page.hash : null;
    } catch { return null; }
  }
  function paintSwitch() {
    const here = bench?.active();
    if (!here) return;
    const html = qaInPlace() && pageOf(here) && wide.matches ? realAppHtml(false) : '';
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
    const waiting = asked(bench.active().from);
    button.textContent = waiting ? 'Asked the run' : 'Read again';
    if (waiting) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }

  function openRealApp() {
    const { frame } = bench.active();
    const path = pageOf(bench.active());
    const item = chosen;
    qaInPlace()?.open(run.id, { beside: { path, width: frame.built.width,
      mount: beside => mountDesignDock({ ...beside, runId: run.id, slug: frame.slug, item }) } });
  }

  function paintRail() {
    const rail = root.querySelector('.fd-rail');
    const here = bench?.active();
    if (!rail || !here) return;
    paintSwitch();
    paintAgain();
    const held = rail.contains(document.activeElement) ? document.activeElement : null;
    const attribute = held && ['data-board', 'data-off', 'data-comment', 'data-url', 'data-act'].find(name => held.hasAttribute(name));
    const again = attribute && `[${attribute}="${CSS.escape(held.getAttribute(attribute))}"]`;
    const html = `<div class="fd-top"><h2>${safe(here.name)}</h2>${verdictHtml(here)}</div>
      <div class="fd-lists">${bench.boards().length > 1 ? framesHtml(bench.boards(), here, allFrames) : ''}
      ${offHtml(here, chosen)}${commentsHtml(bench.commentsOf(here))}${unreadHtml(data.links, asked)}
      <p class="fd-error" role="alert"${error ? '' : ' hidden'}>${safe(error)}</p></div>`;
    if (rail.dataset.html === html) return;
    rail.dataset.html = html;
    rail.innerHTML = html;
    if (again) rail.querySelector(again)?.focus({ preventScroll: true });
  }

  async function paint() {
    if (!data || signal.aborted) return;
    if (!data.frames.length) {
      bench = null;
      const html = startHtml(data, { asked: asks.size > 0, error });
      if (root.dataset.html !== html) {
        root.dataset.html = html;
        root.innerHTML = html;
      }
      return;
    }
    if (!bench) {
      delete root.dataset.html;
      root.innerHTML = '<section class="fd-rail" aria-label="How close the build is"></section><section class="fd-stage"></section>';
      bench = createBench(root.querySelector('.fd-stage'), {
        runId: run.id, signal,
        onBoard: () => { chosen = null; paintRail(); },
        onSelect: next => {
          if ((next?.item || null) === chosen) return;
          chosen = next?.item || null;
          paintRail();
        },
        onComment: id => {
          bench.revealComment(id);
          root.querySelector(`.fd-note[data-comment="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
        },
      });
      bench.setCompact(root.classList.contains('compact'));
      bench.panes.figma.end.innerHTML = '<button type="button" class="fd-link" data-act="again">Read again</button>';
    }
    await bench.setFrames(data.frames);
    if (signal.aborted) return;
    paintRail();
  }

  function later(ms) {
    clearTimeout(timer);
    timer = setTimeout(load, ms);
  }

  async function load() {
    if (signal.aborted) return;
    if (reading) return reading;
    reading = fetch(`${base}/design`, { cache: 'no-store', signal }).then(async response => {
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || 'The design could not be read from this run. Try the tab again.');
      data = body;
      readAt = Date.now();
      if (pending.has(body.connection.state)) later(WAITING_MS);
      else if (asks.size) later(ASKED_MS);
      await paint();
    }).catch(failure => {
      if (failure.name === 'AbortError') return;
      if (!data) root.innerHTML = `<p class="fd-error" role="alert">${safe(failure.message)}</p>`;
    }).finally(() => { reading = null; });
    return reading;
  }

  async function act(button, action) {
    if (action === 'more') {
      allFrames = true;
      return paintRail();
    }
    if (button.getAttribute('aria-disabled') === 'true') return;
    button.setAttribute('aria-disabled', 'true');
    error = '';
    try {
      if (action === 'read' || action === 'again') {
        const from = action === 'again' ? bench.active().from : { url: button.dataset.url };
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
    const target = event.target.closest('[data-act], [data-board], [data-off], [data-built], .fd-note');
    if (!target) return;
    if (target.dataset.built) {
      if (target.dataset.built === 'app') openRealApp();
      return;
    }
    if (target.dataset.act) return void act(target, target.dataset.act);
    // On a phone the canvas is above the list that was pressed.
    if (root.classList.contains('compact')) root.querySelector('.fd-stage').scrollIntoView({ block: 'start' });
    if (target.dataset.board) bench.showBoard(target.dataset.board);
    else if (target.dataset.off) {
      chosen = bench.active().frame.off[Number(target.dataset.off)];
      bench.selectItem(chosen);
      paintRail();
    } else bench.revealComment(target.dataset.comment);
  }, { signal });
  signal.addEventListener('abort', () => {
    clearTimeout(timer);
    resize.disconnect();
  }, { once: true });
  // Times such as "3 minutes ago", and anything the run wrote meanwhile.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); }, { signal });
  load();

  return {
    update() {
      const age = Date.now() - readAt;
      if (age > FRESH_MS) load(); else later(FRESH_MS - age);
    },
  };
}
