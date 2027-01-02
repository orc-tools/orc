// An open vault: its bar, its page with the chat over it, and its board. Its
// Runs, Notes, Automations and Settings are drawn in the pane beside them, by
// page.js (what the vault keeps) and work.js (its repos, runs and decisions).
import { esc, toast } from '/js/core.js';
import { onLiveEvent } from '/js/live-events.js';
import { wireTabList } from '/js/plugin-view-groups.js';
import { NEW_CONV_HANDOFF_KEY } from '/js/qa-dev-server.js';
import { openBoard } from './board.js';
import { flightStrip } from './create.js';
import { openDock } from './dock.js';
import { vaultHref } from './features.js';
import { vaultIcon } from './icons.js';
import { openPage, request, vaultUrl } from './page.js';
import { icon, moreMenu } from './parts.js';
import { openPages } from './pages.js';
import { issuePrompt, keepSprintView, sprintHtml, sprintProblem } from './sprint.js';
import { openWork } from './work.js';

const POLL_MS = 12000;
// The run list changes far more often than what a board says of it.
const RUNS_MS = 3000;
// A build this fresh is one the user just started, so the trip opens with a jump.
const JUST_STARTED_MS = 5000;
// The tabs that show the vault's page or its board. The rest share the pane.
const STAGED = ['overview', 'board'];
// The tabs a vault has without a record of its own, as in a preview of Orc.
const ALONE = ['overview', 'notes', 'automations', 'settings'];
const LABELS = { overview: 'Overview', board: 'Board', runs: 'Runs', notes: 'Notes', sprint: 'Sprint', automations: 'Automations', settings: 'Settings', diagram: 'Diagram' };

function part(className) {
  const node = document.createElement('div');
  node.className = className;
  return node;
}

/** Opens New conversation in the repo at `path`, with `prompt` for the user to send. */
export function composeIn(path, prompt) {
  const id = `vault-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    localStorage.setItem(NEW_CONV_HANDOFF_KEY, JSON.stringify({ id, project: path || '', prompt }));
  } catch {
    return 'Orc could not hand this to New run. Try again.';
  }
  location.hash = `#new?handoff=${encodeURIComponent(id)}`;
  return '';
}

/**
 * `ask(path, body)` talks to the records' addresses, `data()` is /api/vaults as
 * last read, `act(name, vault)` does what the bar asks of the whole vault and
 * `changed()` hears that a list of vaults would now say something else.
 */
export function openScreen({ section, signal, room, ask, data, act, changed }) {
  const bar = part('plugin-group-tabbar is-project');
  bar.innerHTML = '<div class="pp-lead"></div><div class="plugin-group-tabs" role="tablist" aria-label="Vault"></div><div class="pp-tail"><div></div><div></div></div>';
  const [lead, tabs, tail] = bar.children, [chatSlot, acts] = tail.children;
  wireTabList(tabs);
  const stage = part('pp-stage'), pane = part('pj-scroll vault-pane'), sprintPage = part('pj-scroll pp-sprint');
  const pageHost = part('vault-stage'), boardHost = part('vault-board'), notices = part('vault-notices');
  const panels = part('vault-kept'), workHost = part('vault-work');
  stage.append(pageHost, boardHost, notices);
  pane.append(panels, workHost);
  stage.hidden = pane.hidden = sprintPage.hidden = true;
  section.append(stage, pane, sprintPage);

  // `row` is the vault's row in /api/vaults, and `record` the id of what it
  // links and runs, which a preview of Orc has none of.
  let row = null, record = '', tab = '', active = false, detail = null, chatDefaults = null;
  let reading = 0, readAt = 0, timer = 0;
  let flight = null, wasBuilding = false;
  let unsent = []; // words for the chat, which has not loaded yet
  const queues = new Map(); // record -> its last change, which the next one waits for
  const waiting = new Map(); // record -> how many of its changes Orc has not answered
  let sprint = null, sprintError = null, sprintReading = 0;

  // ---- The page, and the trip to its first version ----

  const page = openPage({ signal, stage: pageHost, notices, panels,
    templates: () => data()?.templates || [],
    draft: draftInDock,
    changed: followPage });

  // The page was read again, or something is being asked of it.
  function followPage(next) {
    if (!active) return;
    if (!next) return drawDock();
    const building = next.build?.state === 'building', { exists } = next.vault.page;
    chatDefaults = { model: next.settings.model, effort: next.settings.effort };
    row = { ...row, ...next.vault, work: next.work || row.work };
    if (building !== wasBuilding) {
      wasBuilding = building;
      changed();
    }
    if (tab === 'overview' && building && !exists) {
      flight ||= takeOff(next.build);
      flight.update(next.build);
      if (next.build.reading) room.pass(next.build.reading);
    } else land(exists && tab === 'overview');
    drawBar();
    drawDock();
  }
  function takeOff({ startedAt }) {
    const strip = flightStrip({ stop: page.stop }), { slug } = row;
    room.enter(stage, { icon: vaultIcon(row, 72), name: row.name, line: '' });
    room.go(Date.now() - new Date(startedAt) < JUST_STARTED_MS ? 'launch' : 'cruise');
    stage.append(strip.node);
    request(`${vaultUrl(slug)}/references`).then(({ ok, data: found }) => {
      if (ok && flight && row?.slug === slug) room.lend({ words: found.words, pictures: found.pictures.map(({ id }) => `${vaultUrl(slug)}/references/${id}`) });
    });
    return strip;
  }
  function land(there) {
    if (!flight) return;
    flight.node.remove();
    flight = null;
    if (there) room.arrive();
    else room.leave();
  }

  // ---- The bar ----

  function drawBar() {
    const link = name => `<a class="plugin-group-tab" role="tab" href="${vaultHref(row.slug, name === 'overview' ? '' : name)}" aria-selected="${tab === name}" tabindex="${tab === name ? 0 : -1}">${LABELS[name]}</a>`;
    const does = name => `data-screen-act="${name}"`;
    const always = record ? ['overview', 'board', 'runs', 'notes', ...(row.work.sprint ? ['sprint'] : [])] : ['overview', 'notes'];
    // Automations and Settings open from the menu, and have a tab while they show.
    const shown = always.includes(tab) ? always : [...always, tab];
    fill(lead, `<a class="pp-back" href="#vaults" aria-label="All vaults" title="All vaults">${icon('back')}</a>
      ${vaultIcon(row, 20)}<h1 id="vaults-title" tabindex="-1">${esc(row.name)}</h1>`);
    fill(tabs, flight ? '' : shown.map(link).join(''));
    fill(acts, `${record && !flight ? `<button type="button" class="cmp-btn cmp-btn-compact" ${does('run')} aria-label="New run">${icon('plus')}<span>New run</span></button>` : ''}
      ${moreMenu(`More for ${row.name}`, [
        ...(tab === 'overview' && page.canUndo() ? [[does('undo-page'), 'Undo the last change', 'undo']] : []),
        ...(tab === 'board' ? [[does('note'), 'Add a note', 'file'], [does('list'), 'Add a list', 'list'], [does('table'), 'Add a table', 'grid'], [does('picture'), 'Add a picture…', 'picture'],
          ...(board.canUndo() ? [[does('undo'), 'Undo the last change', 'undo']] : [])] : []),
        ...(record ? [[does('look'), 'Name and icon', 'edit']] : []),
        [does('automations'), 'Automations', 'run'], [does('settings'), 'Settings', 'settings'],
        ...(record ? [[does('done'), row.work.done ? 'Bring back' : 'Mark done', 'check']] : []),
        [does('delete'), 'Delete vault', 'trash']], 'pp-more')}`);
    if (active && !bar.isConnected) section.prepend(bar);
  }
  // Redrawn only when it changed, so an open menu and the focus stay put.
  function fill(node, html) {
    if (node.drawn === html || node.querySelector('orc-menu[open]')) return;
    const from = node.contains(document.activeElement) && document.activeElement.closest('[href], [data-screen-act], orc-menu');
    const back = !from ? '' : from.localName === 'orc-menu' ? `orc-menu.${from.classList[0]}`
      : from.dataset.screenAct ? `[data-screen-act="${from.dataset.screenAct}"]` : `[href="${CSS.escape(from.getAttribute('href'))}"]`;
    node.drawn = html;
    node.innerHTML = html;
    if (back) node.querySelector(back)?.focus({ preventScroll: true });
  }

  // ---- The board and the chat ----

  const pages = openPages({ signal, compose: composeIn,
    save: (id, changes) => ask(`projects/${id}/state`, { changes }).catch(() => {}),
    undoOwn: async id => apply(await ask(`projects/${id}/undo`, {})),
    draft: draftInDock,
    changed: id => board.pageChanged(id) });
  const board = openBoard({ host: boardHost, signal, pages, change,
    keepPicture: async (id, picture) => (await ask(`${id}/pictures`, { picture })).picture,
    ask: piece => draftInDock(`Change the page “${piece.title || 'Page'}” on the board: `) });
  const dock = openDock({ host: stage, page, bar: chatSlot, signal, notices, start: async (id, message) => {
    const { runId } = await ask(`${id}/chats`, message);
    if (record === id) read();
    return runId;
  } });
  // The chat, or the button it folds into, whichever lies over the page.
  const chatParts = [...stage.querySelectorAll(':scope > :is(.dk, .dk-open)')];
  const chatSize = new ResizeObserver(() => {
    const over = chatParts.find(node => !node.hidden && node.parentElement === stage);
    page.cover(over ? Math.min(stage.clientHeight - over.offsetTop, Math.round(stage.clientHeight * .6)) : 0);
  });
  for (const node of chatParts) chatSize.observe(node);
  const dockReady = () => detail && !flight && STAGED.includes(tab);
  function drawDock() {
    const away = tab === 'overview' && Boolean(row.page?.ownsBox);
    stage.classList.toggle('has-own-box', away);
    if (!dockReady()) dock.hide();
    else {
      dock.show({ ...detail.project, chatDefaults, name: row.name, away }, detail.chats);
      sendDrafts();
    }
  }

  // Words for the chat wait for it: the page can be there before what the vault links and runs.
  function draftInDock(text) {
    unsent.push(text);
    sendDrafts();
    return '';
  }
  function sendDrafts() {
    if (dockReady() && chatDefaults) for (const text of unsent.splice(0)) dock.draft(text);
  }

  function apply(next) {
    if (next.project.slug !== record) return;
    detail = next;
    if (tab === 'board') board.draw(next);
    drawBar();
    drawDock();
  }
  // Changes go one after another, and only the last answer is drawn: the one
  // before it is a board without what the user has done since.
  function change(body, id = record) {
    const count = by => waiting.set(id, (waiting.get(id) || 0) + by).get(id);
    count(1);
    if (record === id) reading++;
    const sent = (queues.get(id) || Promise.resolve()).then(() => ask(`${id}/board`, body)).then(next => {
      if (!count(-1)) apply(next);
      return true;
    }, error => {
      toast(error.message, { tone: 'error' });
      if (!count(-1) && record === id) read();
      return false;
    });
    queues.set(id, sent);
    schedule();
    return sent;
  }
  async function read() {
    if (!record) return;
    const turn = ++reading, id = record;
    clearTimeout(timer);
    readAt = Date.now();
    try {
      const next = await ask(`${id}/board`);
      if (turn !== reading || !active) return;
      sayProblem('');
      if (!waiting.get(id)) apply(next);
    } catch (error) {
      if (turn !== reading || !active) return;
      if (!detail) sayProblem(error.message);
    }
    schedule();
  }
  function sayProblem(text) {
    stage.querySelector(':scope > .vault-problem')?.remove();
    if (text) stage.insertAdjacentHTML('beforeend', `<p class="vault-problem" role="alert">${esc(text)}</p>`);
  }
  function schedule() {
    clearTimeout(timer);
    if (active && record && !document.hidden) timer = setTimeout(read, POLL_MS);
  }

  // ---- Runs, decisions and Linear ----

  const work = openWork({ host: workHost, drawers: section, pane, signal, ask, repos: () => data()?.repos || [], changed: () => {
    read();
    changed();
  } });

  const picker = document.createElement('input');
  Object.assign(picker, { type: 'file', accept: 'image/*', multiple: true, hidden: true });
  section.append(picker);
  picker.addEventListener('change', () => {
    board.addPictures([...picker.files]);
    picker.value = '';
  });
  const open = name => { location.hash = vaultHref(row.slug, name); };
  const does = {
    run: () => work.newRun(), note: () => board.add('note'), list: () => board.add('list'), table: () => board.add('table'),
    picture: () => picker.click(), undo: () => board.undo(), 'undo-page': () => page.undo(),
    automations: () => open('automations'), settings: () => open('settings'),
  };
  section.addEventListener('click', event => {
    const name = event.target.closest('[data-screen-act]')?.dataset.screenAct;
    if (name && active) (does[name] || (() => act(name, row)))();
  });

  // ---- The sprint ----

  async function readSprint() {
    const turn = ++sprintReading;
    if (!sprint) sprintPage.innerHTML = '<p class="pj-empty is-waiting" role="status">Reading Linear…</p>';
    let found = sprint, problem = null;
    try {
      found = await ask(`${record}/sprint`);
    } catch (error) {
      problem = error;
    }
    if (turn !== sprintReading) return;
    [sprint, sprintError] = [found, problem];
    if (active && tab === 'sprint') drawSprint();
  }
  function drawSprint() {
    const { scrollTop } = sprintPage;
    sprintPage.innerHTML = sprintError ? sprintProblem(sprintError) : sprintHtml(sprint);
    sprintPage.scrollTop = scrollTop;
  }
  sprintPage.addEventListener('click', event => {
    const target = event.target.closest('[data-start-issue], [data-sprint-view], [data-sprint-retry]');
    if (!target) return;
    const { startIssue, sprintView } = target.dataset;
    if (startIssue) {
      const [home] = detail?.project.repos || [];
      const failed = composeIn(home?.key || home?.path, issuePrompt(sprint, startIssue));
      if (failed) toast(failed, { tone: 'error' });
    } else if (sprintView) {
      keepSprintView(sprintView);
      drawSprint();
      sprintPage.querySelector(`[data-sprint-view="${sprintView}"]`).focus();
    } else readSprint();
  });
  sprintPage.addEventListener('change', async event => {
    if (!event.target.matches('[data-sprint-team]')) return;
    const id = record;
    try {
      await ask(`${id}/choose`, { team: event.target.value });
      if (record === id) sprint = null;
    } catch (error) {
      toast(error.message, { tone: 'error' });
    }
    if (record === id) readSprint();
  });

  // ---- Coming and going ----

  const unhear = onLiveEvent('project-page', event => {
    if (!active || !record || (event.id && event.id !== record)) return;
    read();
    if (tab === 'sprint') readSprint();
  });
  document.addEventListener('orc:runs', () => { if (active && Date.now() - readAt > RUNS_MS) read(); }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearTimeout(timer);
    else if (active) read();
  }, { signal });
  signal.addEventListener('abort', () => {
    unhear();
    chatSize.disconnect();
    leave();
  }, { once: true });

  function leave() {
    reading++;
    sprintReading++;
    sayProblem('');
    board.settle();
    clearTimeout(timer);
    dock.hide();
    board.clear();
    sprintPage.replaceChildren();
    flight?.node.remove();
    room.leave();
    detail = chatDefaults = sprint = sprintError = flight = null;
    wasBuilding = false;
    unsent = [];
  }

  return {
    /** Shows `next`, a row of /api/vaults, on one of its tabs. `known` is its detail when it was just made. */
    show(next, name, known = null) {
      if (row && row.slug !== next.slug) leave();
      const was = tab;
      [row, record, active] = [next, next.work?.id || '', true];
      tab = record || ALONE.includes(name) ? name : 'overview';
      if (was === 'board' && tab !== 'board') board.settle();
      stage.hidden = !STAGED.includes(tab);
      pageHost.hidden = tab !== 'overview';
      boardHost.hidden = tab !== 'board';
      notices.hidden = tab !== 'overview';
      sprintPage.hidden = tab !== 'sprint';
      pane.hidden = !stage.hidden || tab === 'sprint';
      if (was !== tab) pane.scrollTop = 0;
      if (tab !== 'overview') land(false);
      if (detail) apply(detail);
      else {
        drawBar();
        drawDock();
      }
      page.show(row.slug, tab, known);
      if (record) work.show(row, tab);
      else work.hide();
      read();
      if (tab === 'sprint') readSprint();
    },
    /** The vaults were read again: the bar follows what changed. */
    refresh(next) {
      if (!active || !next) return;
      row = next;
      drawBar();
    },
    /** Leaves the screen. */
    hide() {
      if (!active) return;
      leave();
      active = false;
      page.hide();
      work.hide();
      [row, record, tab] = [null, '', ''];
      stage.hidden = pane.hidden = sprintPage.hidden = true;
      // Its title leaves with it: the next of these screens has one of its own.
      bar.remove();
    },
  };
}
