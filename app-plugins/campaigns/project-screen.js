// A project's own screen: its bar, its page with the trip that builds it, and
// its team's sprint. The Features tab is the Projects screen's (project.js).
import { announce, esc, toast } from '/js/core.js';
import { onLiveEvent } from '/js/live-events.js';
import { reducedMotion } from '/js/motion.js';
import { wireTabList } from '/js/plugin-view-groups.js';
import { NEW_CONV_HANDOFF_KEY } from '/js/qa-dev-server.js';
import { projectHref } from './features.js';
import { icon, logoHtml } from './library.js';
import { pageBridge } from './page-bridge.js';
import { editor, flight, wizard } from './project-console.js';
import { leadHtml, tailHtml } from './project-nav.js';
import { issuePrompt, keepSprintView, sprintHtml, sprintProblem } from './sprint.js';

const BUSY_POLL_MS = 1500;
const IDLE_POLL_MS = 12000;
// A page that never says it has loaded still takes its place.
const FRAME_SWAP_MS = 4000;
const SETTLE_MS = 700;
// The place ahead sits above the middle while the wizard needs the lower half.
const RISE = .27;

const orcMode = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
const wait = ms => new Promise(done => { setTimeout(done, ms); });
const painted = () => new Promise(done => { requestAnimationFrame(() => setTimeout(done)); });

function part(className) {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

/** Opens New conversation in the project at `path`, with `prompt` for the user to send. */
export function composeIn(path, prompt) {
  const id = `project-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    localStorage.setItem(NEW_CONV_HANDOFF_KEY, JSON.stringify({ id, project: path, prompt }));
  } catch {
    return 'Orc could not hand this to a new conversation. Try again.';
  }
  location.hash = `#new?handoff=${encodeURIComponent(id)}`;
  return '';
}

/**
 * `section` holds the screen and hears its bar's New run and menu.
 * `ask(path, body)` talks to the projects' addresses.
 */
export function openScreen({ section, signal, ask }) {
  const bar = part('plugin-group-tabbar is-project');
  bar.innerHTML = '<div class="pp-lead"></div><div class="plugin-group-tabs" role="tablist" aria-label="Project"></div><div class="pp-tail"></div>';
  const [lead, tabs, tail] = bar.children;
  wireTabList(tabs);
  const stage = part('pp-stage'), board = part('pj-scroll pp-sprint');
  stage.hidden = board.hidden = true;
  section.append(stage, board);

  let row = null, tab = '', active = false;
  let detail = null, begin = null, mode = '', problem = '', editing = false;
  let reading = 0, timer = 0, swapping = 0, told = '';
  let sky = null, skyOpening = null, ahead = null, shown = null, arriving = false;
  let sprint = null, sprintError = null, sprintReading = 0;
  const drafts = new Map();
  const draftOf = () => drafts.get(row.id) || drafts.set(row.id, {}).get(row.id);
  const at = path => `${row.id}${path ? '/' + path : ''}`;

  // ---- The bar ----

  function drawBar() {
    const building = detail?.build.state === 'building';
    const own = row.group ? row.group.tabs.map(({ label, hash }) => ({ label, href: '#' + hash })) : [];
    const link = (name, label) => ({ label, href: projectHref(row.path, name), selected: tab === name });
    const all = [...own, ...(!own.length || row.page || tab === 'page' ? [link('page', 'Page')] : []),
      ...(!own.length || tab === 'features' ? [link('features', 'Features')] : []),
      ...(row.hasSprint || tab === 'sprint' ? [link('sprint', 'Sprint')] : [])];
    const editable = tab === 'page' && mode === 'page';
    const menu = [...(row.id ? [['settings', 'Project settings']] : []), ['new-feature', 'New feature'], ...(own.length && tab !== 'features' ? [['features', 'Features']] : []),
      ...(mode === 'page' && detail?.canUndo && !building ? [['undo', 'Undo the last change']] : []),
      ...(mode === 'page' && !building ? [['clear', 'Start the page over']] : []),
      ...(mode === 'wizard' && detail?.canUndo ? [['undo', 'Bring the last page back']] : [])];
    fill(lead, leadHtml(row, `<h1 id="campaigns-title">${esc(row.name)}</h1>`));
    fill(tabs, all.map(({ label, href, selected }) =>
      `<a class="plugin-group-tab" role="tab" href="${esc(href)}" aria-selected="${Boolean(selected)}" tabindex="${selected ? 0 : -1}">${esc(label)}</a>`).join(''));
    fill(tail, `${editable ? `<button type="button" class="cmp-btn cmp-btn-compact" data-edit-page aria-expanded="${editing}">${building
      ? '<span class="status-spinner" aria-hidden="true"></span><span>Updating</span>' : `${icon('edit')}<span>Edit page</span>`}</button>` : ''}${tailHtml(row, menu)}`);
    if (active && !bar.isConnected) section.prepend(bar);
  }
  // Redrawn only when it changed, so an open menu and the focus stay put.
  function fill(node, html) {
    if (node.drawn === html) return;
    const from = document.activeElement?.closest('[href], [data-edit-page]');
    const back = node.contains(from) ? (from.matches('[data-edit-page]') ? '[data-edit-page]' : `[href="${CSS.escape(from.getAttribute('href'))}"]`) : '';
    node.drawn = html;
    node.innerHTML = html;
    if (back) node.querySelector(back)?.focus({ preventScroll: true });
  }

  // ---- The page ----

  const frames = () => [...stage.querySelectorAll('.pp-frame')];
  const bridge = pageBridge({ signal, frames, live: () => detail?.live, mode: orcMode,
    ask: async prompt => (await build({ prompt }) ? '' : problem || 'Orc could not take that. Try again.'),
    compose: async text => composeIn(row.path, text),
    save: changes => ask(at('state'), { changes }).catch(() => {}) });

  // Each version loads in a frame of its own over the one on show, which stays
  // until the new one has loaded: changing one frame's address would add every
  // save to the Back button's history.
  function showFrame() {
    const { version } = detail;
    if (frames().at(-1)?.dataset.version === version) return;
    const frame = document.createElement('iframe');
    Object.assign(frame, { className: 'pp-frame', title: `${row.name} page`, src: `/api/campaigns/projects/${at('frame')}?v=${version}&mode=${orcMode()}` });
    frame.dataset.version = version;
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('referrerpolicy', 'no-referrer');
    const old = frames();
    const settle = () => {
      clearTimeout(swapping);
      frame.classList.remove('is-loading');
      old.forEach(each => each.remove());
    };
    if (old.length) {
      frame.classList.add('is-loading');
      frame.addEventListener('load', settle, { once: true });
      clearTimeout(swapping);
      swapping = setTimeout(settle, FRAME_SWAP_MS);
    }
    stage.prepend(frame);
  }

  // ---- The trip ----

  function openTheSky() {
    return skyOpening ||= (async () => {
      const host = part('pp-sky');
      ahead = part('pp-ahead');
      ahead.style.transform = `translateY(${-RISE * 50}cqh)`;
      stage.append(host, ahead);
      drawAhead();
      // The project is there at once: making the sky holds up the window for a moment.
      const [{ openSky }] = await Promise.all([import('./travel.js'), painted()]);
      if (!host.isConnected) return;
      sky = openSky(host, { rise: RISE, named, onFrame: ({ x, y }) => { ahead.style.transform = `translate(${x}px, ${y}px)`; } });
      if (begin) lend();
    })();
  }
  function closeTheSky() {
    sky?.dispose();
    stage.querySelectorAll('.pp-sky, .pp-ahead, .pp-dawn').forEach(node => node.remove());
    stage.classList.remove('is-flying', 'is-arriving', 'has-arrived', 'has-options');
    sky = skyOpening = ahead = null;
    arriving = false;
  }
  const lend = () => sky?.setReferences({ words: begin.references.words,
    pictures: begin.references.pictures.map(({ id }) => `/api/campaigns/projects/${at(`references/${id}`)}`) });
  function named() {
    const at = ahead.getBoundingClientRect(), box = ahead.firstElementChild.getBoundingClientRect();
    return [box.width / 2, box.height / 2, box.top + box.height / 2 - at.top];
  }
  function drawAhead() {
    if (!ahead) return;
    fill(ahead, `<div><span class="pp-logo">${logoHtml(row)}</span><h2>${esc(row.name)}</h2><p></p></div>`);
    fill(ahead.querySelector('p'), esc(begin?.references.tagline || ''));
  }

  async function readStart() {
    const { id } = row;
    const facts = await ask(at('start'));
    if (row?.id !== id) return;
    begin = facts;
    drawAhead();
    if (sky) lend();
    drawConsole();
  }

  // The page takes the place of the light at the end.
  async function arrive() {
    showFrame();
    announce('The page is ready.');
    if (sky && !reducedMotion() && !document.hidden) {
      arriving = true;
      const { ARRIVE_MS } = await import('./travel.js');
      stage.append(Object.assign(part('pp-dawn'), { style: ahead.style.cssText }));
      sky.arrive();
      stage.classList.add('is-arriving');
      await wait(ARRIVE_MS);
      stage.classList.add('has-arrived');
      await wait(SETTLE_MS);
      // The screen may have been left part way, which closed the sky already.
      if (!arriving) return;
    }
    closeTheSky();
  }

  async function move(was) {
    if (mode === 'page') {
      if (was === 'flight') return arrive();
      if (!arriving) closeTheSky();
      return showFrame();
    }
    frames().forEach(frame => frame.remove());
    if (!begin) readStart().catch(error => { problem = error.message; drawConsole(); });
    await openTheSky();
    if (mode === 'page' || !stage.contains(ahead)) return undefined;
    stage.classList.toggle('is-flying', mode === 'flight');
    if (mode === 'flight') was === 'wizard' ? sky?.launch() : sky?.cruise();
    else if (was === 'flight') sky?.drift();
    return undefined;
  }

  // ---- The console ----

  function drawConsole() {
    const kind = mode === 'page' ? (editing ? 'editor' : '') : mode === 'wizard' && !begin ? '' : mode;
    if (shown?.kind !== kind) {
      const before = shown?.node;
      shown = null;
      if (before) {
        before.classList.add('is-leaving');
        before.inert = true;
        setTimeout(() => before.remove(), reducedMotion() ? 0 : 200);
      }
      if (kind) {
        const made = { selection: detail.selection, draft: draftOf(), build, stop };
        const next = kind === 'wizard' ? wizard({ ...made, begin, logo: logoHtml(row) })
          : kind === 'flight' ? flight(made) : editor({ ...made, undo: () => change('undo'), close: () => edit(false) });
        shown = { kind, ...next };
        stage.append(shown.node);
      }
    }
    shown?.update(detail, problem);
  }
  function edit(on) {
    editing = on;
    problem = '';
    drawConsole();
    drawBar();
    if (on) shown.focus();
    else tail.querySelector('[data-edit-page]')?.focus({ preventScroll: true });
  }

  // ---- Reading and changing ----

  function apply(next) {
    const was = mode, before = detail?.build;
    stage.querySelector(':scope > .pj-empty')?.remove();
    detail = next;
    const building = next.build.state === 'building';
    mode = building && next.build.first ? 'flight' : next.version ? 'page' : 'wizard';
    row.page = Boolean(next.version);
    if (mode !== was || mode === 'page') move(was);
    if (mode !== 'page') editing = false;
    if (building && sky) {
      const read = new Set(before?.reading);
      for (const file of next.build.reading.filter(name => !read.has(name)).slice(0, 3)) sky.pass('Reading', file);
    }
    if (was === 'page' && before?.state === 'building' && !building && !editing) {
      toast(next.build.error || next.build.reply || 'The page is up to date.', next.build.error ? { kind: 'error' } : undefined);
    }
    const live = JSON.stringify(next.live);
    if (live !== told) bridge.tellLive();
    told = live;
    drawConsole();
    drawBar();
  }

  async function read() {
    const turn = ++reading;
    clearTimeout(timer);
    try {
      const next = await ask(at());
      if (turn !== reading || !active) return;
      apply(next);
    } catch (error) {
      if (turn !== reading || !active) return;
      if (!detail) {
        closeTheSky();
        stage.innerHTML = `<p class="pj-empty" role="alert">${esc(error.message)}</p>`;
      }
    }
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (active && !document.hidden) timer = setTimeout(read, detail?.build.state === 'building' ? BUSY_POLL_MS : IDLE_POLL_MS);
  }

  // One change to the page or how it is built. Returns whether Orc took it.
  async function change(action, body = {}) {
    const { id } = row;
    reading++;
    problem = '';
    try {
      const next = await ask(at(action), body);
      if (row?.id === id) apply(next);
    } catch (error) {
      if (row?.id !== id) return false;
      problem = error.message;
      if (shown) drawConsole();
      else toast(problem, { kind: 'error' });
    }
    schedule();
    return !problem;
  }
  const build = request => change('build', request);
  const stop = () => change('stop');

  // ---- The sprint ----

  async function readSprint() {
    const turn = ++sprintReading;
    if (!sprint) board.innerHTML = '<p class="pj-empty" role="status">Reading Linear…</p>';
    try {
      [sprint, sprintError] = [await ask(at('sprint')), null];
    } catch (error) {
      sprintError = error;
    }
    if (turn === sprintReading && active && tab === 'sprint') drawSprint();
  }
  function drawSprint() {
    const { scrollTop } = board;
    board.innerHTML = sprintError ? sprintProblem(sprintError) : sprintHtml(sprint);
    board.scrollTop = scrollTop;
  }
  board.addEventListener('click', event => {
    const target = event.target.closest('[data-start-issue], [data-sprint-view], [data-sprint-retry]');
    if (!target) return;
    const { startIssue, sprintView } = target.dataset;
    if (startIssue) {
      const failed = composeIn(row.path, issuePrompt(sprint, startIssue));
      if (failed) toast(failed, { kind: 'error' });
    } else if (sprintView) {
      keepSprintView(sprintView);
      drawSprint();
      board.querySelector(`[data-sprint-view="${sprintView}"]`).focus();
    } else readSprint();
  });
  board.addEventListener('change', async event => {
    if (!event.target.matches('[data-sprint-team]')) return;
    try {
      await ask(at('choose'), { team: event.target.value });
      sprint = null;
    } catch (error) {
      sprintError = error;
    }
    readSprint();
  });

  tail.addEventListener('click', event => {
    if (event.target.closest('[data-edit-page]')) edit(!editing);
  });
  const unhear = onLiveEvent('project-page', event => {
    if (!active || !row.id || (event.id && event.id !== row.id)) return;
    if (tab === 'sprint') readSprint();
    else if (tab === 'page') read();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else if (active && tab === 'page') read();
  }, { signal });
  const themed = new MutationObserver(() => bridge.tellMode());
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  signal.addEventListener('abort', () => {
    unhear();
    themed.disconnect();
    leave();
  }, { once: true });

  function leave() {
    reading++;
    clearTimeout(timer);
    closeTheSky();
    stage.replaceChildren();
    board.replaceChildren();
    detail = begin = shown = sprint = sprintError = null;
    [mode, problem, told, editing] = ['', '', '', false];
  }

  return {
    /** Shows `next`, a project's row, on one of its tabs. */
    show(next, name) {
      if (row && row.path !== next.path) leave();
      [row, tab, active] = [next, name, true];
      stage.hidden = tab !== 'page';
      board.hidden = tab !== 'sprint';
      drawBar();
      if (!row.id) return;
      if (tab === 'page') {
        if (!row.page && !mode) openTheSky();
        read();
        sky?.resume();
      } else {
        clearTimeout(timer);
        sky?.pause();
      }
      if (tab === 'sprint') readSprint();
    },
    /** The projects were read again: the bar follows what changed of this one. */
    refresh(next) {
      if (!active || !next) return;
      const known = row.id;
      row = next;
      drawBar();
      drawAhead();
      if (!known) this.show(row, tab);
    },
    /** Leaves the screen. A page stays loaded, so coming back to it is instant. */
    hide() {
      if (!active) return;
      active = false;
      reading++;
      clearTimeout(timer);
      stage.hidden = board.hidden = true;
      // Its title leaves with it: the next of Projects' screens has one of its own.
      bar.remove();
      if (mode !== 'page') leave();
    },
    undo: () => change('undo'),
    clear: () => change('clear'),
  };
}
