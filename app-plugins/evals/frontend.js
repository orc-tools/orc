// The Evals page: every eval this computer has run, the report of each one, and
// a chat that explains it and changes the page. eval_report.py reads the runs,
// page-html.js draws them, and this file owns the state and the events.
import { $, labelMenuTrigger, runs, setSidebarOpen, showToast, toast } from '/js/core.js';
import { makeEvalsSite, siteRunLinks } from '/js/evals-state.js';
import { announce } from '/js/dom-text.js';
import { loadStyle } from '/js/lazy-css.js';
import { bindModelIcons } from '/js/agent-marks.js';
import { cachedConfigData, fetchConfigData } from '/js/config-data.js';
import { EVALS_ICON } from '/js/filters.js';
import { browserLaunchStorage } from '/js/launch-options.js';
import { currentLaunchPreset, launchPreset } from '/js/launch-presets.js';
import { createLaunchSelection, DRAFT_OPTIONS_KEY, EVALS_MAX_CANDIDATES, evalsStartBlocker, knownLaunchModel, launchModels } from '/js/launch-selection.js';
import { PHONE_MEDIA } from '/js/layout-media.js';
import { modelIsHidden, modelIsNew, refreshModelCatalog, subscribeModelCatalog } from '/js/model-catalog.js';
import { reducedMotion } from '/js/motion.js';
import { modelRacks } from '/js/orchestrate-catalogue.js';
import { routePhrase } from '/js/orchestrate-routes.js';
import { orcRegisterOverlayCloser } from '/js/panel-navigation.js';
import { ensureLaunchControls } from '/js/secondary-screens.js';
import {
  askIdeas, chatLogHtml, emptyHtml, esc, filterMenuHtml, ICONS, LIST_FILTERS, LIST_GROUPS, LIST_SORTS, listHtml,
  offerHtml, onlyHtml, Opens, overviewHeadHtml, overviewHtml, reportFootHtml, reportHeadHtml, sectionHtml, sectionsOf,
  summaryText,
} from './page-html.js';

const API = '/api/evals';
const RULES = '/api/orchestrate/rules';
// The list's own page, beside the one each eval has.
const EVERY = 'all';
const CHAT_KEY = 'orc.evals.chat';
const DECLINED_KEY = 'orc.evals.declined';
const LIST_FILTER_KEY = 'orc.evals.listFilter';
const DEFAULT_LIST_VIEW = { filter: 'all', groupBy: 'none', sortBy: 'newest' };
const VALID_LIST_FILTERS = new Set(LIST_FILTERS.map(([key]) => key));
const VALID_LIST_GROUPS = new Set(LIST_GROUPS.map(([key]) => key));
const VALID_LIST_SORTS = new Set(LIST_SORTS.map(([key]) => key));
// Wide enough for the list, a report and the chat side by side.
const ROOMY = '(min-width: 1280px)';
const BUSY_MS = 5000, IDLE_MS = 30000;
const REPORTS_KEPT = 12, LIT_MS = 2400, ENTER_MS = 900;
const FRESH_UI = { screen: '', side: 'src', open: '', lit: '', saving: '' };

let active = false;
let openId = '';
let query = '';
let listView = { ...DEFAULT_LIST_VIEW };
let listing = null;
const reports = new Map();
const gone = new Set();
let failed = '';
let ui = { ...FRESH_UI };
let opens = new Opens();
// Each page's conversation while it is open: {asking, undoing, draft, failed}.
const chats = new Map();
// Beside the report the chat stays as it was left. Where it has to cover the
// report, it opens only on the page it was asked for.
let chatOpen = false, chatOver = false, chatCovering = false;
let loads = 0;
// Counts changes to a page, so a read that began before one cannot undo it.
let pageChanges = 0;
let pollTimer = 0, litTimer = 0, enterTimer = 0;
let benchmark = null;
let syncIcons = () => {};
let sideEl = null;
let written = new WeakMap();

const view = () => $('evals-view');
const scope = () => openId || EVERY;
const report = () => reports.get(openId) || null;
const pageOf = (name = scope()) => (name === EVERY ? listing?.page : reports.get(name)?.page) || null;
const chatOf = (name = scope()) => {
  if (!chats.has(name)) chats.set(name, { asking: '', undoing: false, draft: '', failed: '' });
  return chats.get(name);
};

function kept(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function keep(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function readListView() {
  const saved = kept(LIST_FILTER_KEY, null);
  return {
    filter: VALID_LIST_FILTERS.has(saved?.filter) ? saved.filter : DEFAULT_LIST_VIEW.filter,
    groupBy: VALID_LIST_GROUPS.has(saved?.groupBy) ? saved.groupBy : DEFAULT_LIST_VIEW.groupBy,
    sortBy: VALID_LIST_SORTS.has(saved?.sortBy) ? saved.sortBy : DEFAULT_LIST_VIEW.sortBy,
  };
}

function updateFilterMenuTrigger() {
  const menu = sideEl?.querySelector('#evals-filter-menu');
  if (!menu) return;
  const parts = [];
  if (listView.filter !== 'all') {
    const label = LIST_FILTERS.find(([key]) => key === listView.filter)?.[1];
    if (label) parts.push(label);
  }
  if (listView.groupBy !== 'none') {
    const label = LIST_GROUPS.find(([key]) => key === listView.groupBy)?.[1];
    if (label) parts.push(`Grouped by ${label}`);
  }
  if (listView.sortBy !== 'newest') {
    const label = LIST_SORTS.find(([key]) => key === listView.sortBy)?.[1];
    if (label) parts.push(label);
  }
  const activeFilter = parts.length > 0;
  menu.classList.toggle('active', activeFilter);
  const dot = menu.querySelector('.filter-dot');
  if (dot) dot.hidden = !activeFilter;
  labelMenuTrigger(menu, activeFilter ? `Filter: ${parts.join(', ')}` : 'Filter, group, and sort evals');
}

function fitPhoneFilterMenu(menu) {
  if (!menu) return;
  if (!window.matchMedia(PHONE_MEDIA).matches) {
    menu.style.removeProperty('--orc-menu-max-height');
    return;
  }
  const viewport = window.visualViewport;
  const bottom = (viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight);
  const safeBottom = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
  const available = bottom - menu.getBoundingClientRect().bottom - safeBottom - 12;
  menu.style.setProperty('--orc-menu-max-height', `${Math.max(44, available)}px`);
}

function renderFilterMenu() {
  const menu = sideEl?.querySelector('#evals-filter-menu');
  const items = sideEl?.querySelector('#evals-filter-menu-items');
  if (!menu || !items) return;
  items.innerHTML = filterMenuHtml(listView);
  menu.syncItems?.();
  menu.floatingLayer?.update();
}

function renderSideList() {
  if (listing && sideEl) put(sideEl.querySelector('#evals-list'), listHtml(listing.evals, openId, query, listView));
}

function updateListView(patch) {
  listView = { ...listView, ...patch };
  keep(LIST_FILTER_KEY, listView);
  updateFilterMenuTrigger();
  renderSideList();
}

async function send(url, body) {
  try {
    const response = await fetch(url, body === undefined ? { cache: 'no-store' } : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data) return { ok: true, status: response.status, data };
    return { ok: false, status: response.status, error: data?.error || `Orc answered ${response.status}. Try again.` };
  } catch {
    return { ok: false, status: 0, error: 'Orc could not be reached. Try again.' };
  }
}
const request = (path, body) => send(API + path, body);
const pathOf = name => encodeURIComponent(name);

function setPage(name, { open, ...page }) {
  pageChanges += 1;
  const owner = name === EVERY ? listing : reports.get(name);
  if (owner) owner.page = page;
}

// ---------- Reading ----------

async function load() {
  clearTimeout(pollTimer);
  const turn = ++loads;
  const id = openId;
  const changes = pageChanges;
  const [list, one] = await Promise.all([
    request(''), id ? request(`/${pathOf(id)}`) : null, loadStyle('/evals-panel.css'),
  ]);
  if (turn !== loads || !active) return;
  const newest = (was, now) => {
    if (was && changes !== pageChanges) now.page = was.page;
    return now;
  };
  failed = list.ok ? '' : list.error;
  if (list.ok) listing = newest(listing, list.data);
  if (one?.ok) {
    const was = reports.get(id);
    reports.delete(id);
    reports.set(id, newest(was, one.data));
    gone.delete(id);
    if (reports.size > REPORTS_KEPT) reports.delete(reports.keys().next().value);
  } else if (one?.status === 404) {
    reports.delete(id);
    gone.add(id);
  } else if (one) failed = one.error;
  render();
  poll();
}

function poll() {
  clearTimeout(pollTimer);
  if (!active || document.hidden) return;
  const waiting = listing?.evals.some(row => row.state !== 'done') || pageOf()?.busy;
  pollTimer = setTimeout(load, waiting ? BUSY_MS : IDLE_MS);
}

// ---------- Drawing ----------

const SHELL = `<div class="ev-page">
  <div class="ev-main" id="evals-main">
    <div class="ev-offer" id="evals-offer" hidden></div>
    <header class="ev-head" id="evals-head"></header>
    <p class="ev-only" id="evals-only" hidden></p>
    <div class="ev-body" id="evals-body"></div>
    <footer class="ev-foot" id="evals-foot" hidden></footer>
  </div>
  <section class="ev-chat" id="evals-chat" aria-labelledby="evals-chat-title" hidden>
    <header><h3 id="evals-chat-title"></h3><button type="button" class="ev-icon" data-ev-chat-close aria-label="Close the chat" title="Close">${ICONS.close}</button></header>
    <ol class="ev-log" id="evals-log" aria-label="Conversation" tabindex="0"></ol>
    <div class="ev-ideas" id="evals-ideas" role="group" aria-label="Things to ask"></div>
    <form class="ev-box" id="evals-ask-form">
      <textarea id="evals-ask" rows="2" maxlength="2000"></textarea>
      <div class="ev-box-row"><span class="ev-dim">It can change this page, never a score.</span>
        <button type="submit" class="ev-send" id="evals-send" aria-label="Send">${ICONS.send}</button></div>
    </form>
    <p class="ev-failed" id="evals-chat-failed" role="status"></p>
  </section>
</div>`;

// What finds a control again after the markup around it is redrawn.
const FOCUSED = ['data-ev-why', 'data-ev-sort', 'data-ev-measure', 'data-ev-screen', 'data-ev-seg', 'data-ev-zoom', 'data-ev-open',
  'data-ev-ops', 'data-ev-only', 'data-ev-ask', 'data-ev-versus', 'href', 'name'];
function focusFinder(el) {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const attr = FOCUSED.find(name => el.hasAttribute(name));
  return attr ? `${el.localName}[${attr}="${CSS.escape(el.getAttribute(attr))}"]` : '';
}
// <orc-segmented> keeps its options in a shadow root, and takes no focus itself.
const focusOn = el => (el?.shadowRoot?.querySelector('[aria-checked="true"]') || el)?.focus({ preventScroll: true });

// Every page is laid out as wide as a desktop and shrunk to its frame, so two of them compare.
const PAGE_WIDTH = 1280;
const pageFit = new ResizeObserver(entries => {
  for (const { target, contentRect } of entries) target.style.setProperty('--fit', contentRect.width / PAGE_WIDTH);
});

// A clip rests on a frame from past its middle, since many fade in from
// nothing, and plays while the pointer or the keyboard is on it.
const rest = clip => { if (Number.isFinite(clip.duration)) clip.currentTime = clip.duration * 0.6; };
function peek(event) {
  const tile = event.target.closest?.('.is-clip');
  if (!tile || tile.contains(event.relatedTarget)) return;
  const clip = tile.querySelector('video');
  if (event.type === 'pointerout' || event.type === 'focusout') {
    clip.pause();
    rest(clip);
  } else if (clip.paused && !reducedMotion()) {
    clip.currentTime = 0;
    clip.play().catch(() => {});
  }
}

// Writes markup only when it changed, so a refresh that found nothing new
// leaves a playing clip, a loaded page and the reader's place alone.
function put(el, html) {
  if (written.get(el) === html) return false;
  const finder = el.contains(document.activeElement) ? focusFinder(document.activeElement) : '';
  el.innerHTML = html;
  written.set(el, html);
  syncIcons(el);
  for (const page of el.querySelectorAll('.is-page')) pageFit.observe(page);
  if (finder) focusOn(el.querySelector(finder));
  return true;
}

function drawSections(body, sections) {
  const old = new Map([...body.children].map(el => [el.dataset.evSection, el]));
  sections.forEach((section, at) => {
    const el = old.get(section.key) || document.createElement('section');
    old.delete(section.key);
    el.dataset.evSection = section.key;
    el.className = `ev-section${section.note ? ' is-note' : ''}`;
    el.setAttribute('aria-label', section.title);
    // Moving a section in place keeps the pages inside it from loading again.
    if (body.children[at] !== el) body[el.isConnected && body.moveBefore ? 'moveBefore' : 'insertBefore'](el, body.children[at] || null);
    // Opening a score replaces the table. Keep the same candidates in view.
    const left = section.key === 'scores' && el.querySelector('.ev-scroll')?.scrollLeft;
    if (put(el, section.bare ? section.html : sectionHtml(section)) && left) el.querySelector('.ev-scroll').scrollLeft = left;
  });
  for (const el of old.values()) el.remove();
}

const racks = () => modelRacks(cachedConfigData()?.launchEffort, () => true);
const routeName = route => (route ? routePhrase(racks(), route) : 'The Orchestrator');

function render() {
  const root = view();
  if (!root || !active) return;
  if (!root.firstElementChild) {
    root.innerHTML = SHELL;
    written = new WeakMap();
  }
  const found = report();
  const page = pageOf();
  const none = Boolean(listing) && !listing.evals.length;
  const lost = openId && gone.has(openId);
  root.firstElementChild.classList.toggle('is-report', Boolean(openId));
  renderSideList();

  opens = new Opens();
  let head = '<h2 id="evals-title" tabindex="-1">Evals</h2>';
  let sections = [];
  // Lay out the tools on the first paint. The list already knows a report's title and facts.
  if (openId) {
    const row = found?.eval || (!lost && listing?.evals.find(item => item.id === openId));
    head = row ? reportHeadHtml(row, siteRunLinks(openId, runs, 'ev-btn'))
      : `<a class="ev-back" href="#evals">${ICONS.back}All evals</a><h2 id="evals-title" tabindex="-1">${lost ? 'This eval is gone' : 'Eval'}</h2>`;
    if (found) {
      found.opens = opens;
      sections = sectionsOf(found, page.view, { ...ui, routeName });
    }
    if (lost) sections = [{ key: 'gone', title: 'Gone', bare: true, html: '<p class="ev-none">Its run was deleted, and its report went with it.</p>' }];
  } else {
    if (!none && (listing || !failed)) head = overviewHeadHtml(listing);
    if (listing) sections = [{ key: 'every', title: 'Every eval', bare: true, html: none ? emptyHtml() : overviewHtml(listing, opens) }];
  }
  if (!sections.length) {
    sections = [{ key: 'waiting', title: 'Loading', bare: true, html: failed
      ? `<p class="ev-failed">${esc(failed)}</p><p><button type="button" class="ev-btn" data-ev-retry>Try again</button></p>`
      : '<p class="pending-status" role="status">Reading your evals…</p>' }];
  }
  put($('evals-head'), head);
  $('evals-head').querySelector('.ev-tools')?.toggleAttribute('inert', !page);
  drawSections($('evals-body'), sections);
  drawIn('evals-only', openId && found ? onlyHtml(found, page.view) : '');
  drawIn('evals-foot', openId && found ? reportFootHtml(found, page.view) : '');
  drawOffer();
  drawChat();
}

function drawIn(id, html) {
  put($(id), html);
  $(id).hidden = !html;
}

function drawOffer() {
  const found = !openId && listing?.evals.length ? newModel() : null;
  drawIn('evals-offer', found ? offerHtml(modelName(found), rivalsFor(found).map(modelName), found) : '');
}

// ---------- The chat ----------

// The chat covers the report where there is no room beside it.
const chatCovers = () => getComputedStyle($('evals-chat')).position !== 'static';
const chatShown = () => !$('evals-chat').hidden;

// The room changes while the page is up: the Runs list is still sliding away
// as it opens, and windows are resized.
const chatRoom = new ResizeObserver(() => {
  if (!active || chatCovers() === chatCovering) return;
  // A chat someone opened over the report stays open beside it, and one they are typing in stays over it.
  if (chatCovering) chatOpen ||= chatOver;
  else chatOver = $('evals-chat').contains(document.activeElement);
  drawChat();
});

function drawChat() {
  const page = pageOf();
  const chat = chatOf();
  const can = Boolean(page) && !(listing && !listing.evals.length);
  chatCovering = chatCovers();
  const shown = can && (chatCovering ? chatOver : chatOpen);
  const busy = Boolean(chat.asking) || Boolean(page?.busy);
  const reserve = !page && !failed && !gone.has(openId) && !chatCovering && chatOpen;
  view().firstElementChild.classList.toggle('is-asking', shown || reserve);
  $('evals-ask-open')?.setAttribute('aria-expanded', String(shown));
  $('evals-chat').hidden = !shown;
  if (!shown) return;
  const about = openId ? 'Ask why one won or what a score means. You can also change the page: compare two of them, put the pictures first, or add a chart to show someone.'
    : 'Ask about everything you have tested, such as which model to use for a job. It can also find evals, or open one.';
  const label = openId ? 'Ask about this eval' : 'Ask about your evals';
  $('evals-chat-title').textContent = label;
  const log = $('evals-log');
  if (put(log, chatLogHtml(page, chat.asking, chat.undoing, about))) log.scrollTop = log.scrollHeight;
  put($('evals-ideas'), askIdeas(report()?.eval && report()).map(text =>
    `<button type="button" data-ev-ask="${esc(text)}"${busy ? ' disabled' : ''}>${esc(text)}</button>`).join(''));
  const box = $('evals-ask');
  if (box.dataset.scope !== scope()) {
    box.dataset.scope = scope();
    box.value = chat.draft;
  }
  box.placeholder = `${label}…`;
  box.setAttribute('aria-label', label);
  $('evals-send').disabled = busy;
  $('evals-chat-failed').textContent = chat.failed;
}

function openChat(open) {
  if (chatCovers()) chatOver = open;
  else keep(CHAT_KEY, chatOpen = open);
  drawChat();
  (open ? $('evals-ask') : $('evals-ask-open'))?.focus({ preventScroll: true });
}

async function ask(text) {
  const name = scope();
  const chat = chatOf(name);
  const message = String(text || '').trim();
  if (chat.asking || pageOf(name)?.busy) return;
  if (!message) return void $('evals-ask').focus();
  Object.assign(chat, { asking: message, failed: '', draft: '' });
  $('evals-ask').value = '';
  const notes = new Set((pageOf(name)?.view.notes || []).map(note => note.id));
  render();
  const answer = await request(`/.chat/${pathOf(name)}`, { message });
  chat.asking = '';
  if (answer.ok) {
    setPage(name, answer.data);
    announce(answer.data.history.at(-1)?.reply || 'The chat answered.');
  } else {
    chat.failed = answer.error;
    // What was asked goes back in the box, unless something was typed since.
    if (!chat.draft) chat.draft = message;
    if (scope() === name && $('evals-ask')) $('evals-ask').value = chat.draft;
    announce(answer.error);
  }
  if (!active || scope() !== name) return;
  if (answer.data?.open) {
    location.hash = `evals/${pathOf(answer.data.open)}`;
    return;
  }
  render();
  poll();
  // A note it added is what was asked for, so it comes into view.
  const added = (answer.data?.view.notes || []).find(note => !notes.has(note.id));
  if (added && !chatCovers()) reveal(sectionOf(added.id));
}

async function undo() {
  const name = scope();
  const chat = chatOf(name);
  if (chat.undoing) return;
  chat.undoing = true;
  render();
  const answer = await request(`/.undo/${pathOf(name)}`, {});
  Object.assign(chat, { undoing: false, failed: answer.ok ? '' : answer.error });
  if (answer.ok) {
    setPage(name, answer.data);
    announce('Put the page back as it was.');
  }
  render();
  if (scope() === name) $('evals-ask')?.focus({ preventScroll: true });
}

// ---------- Changing the page by hand ----------

const sectionOf = key => $('evals-body')?.querySelector(`[data-ev-section="${CSS.escape(key)}"]`);
const reveal = (el, block = 'start') => el?.scrollIntoView({ block, behavior: reducedMotion() ? 'auto' : 'smooth' });

async function changePage(ops) {
  const name = scope();
  const answer = await request(`/.page/${pathOf(name)}`, { ops });
  if (!answer.ok) return void showToast(answer.error);
  setPage(name, answer.data);
  if (!active || scope() !== name) return;
  const held = view().contains(document.activeElement);
  render();
  // The control that was used can go with what it hid.
  if (held && !view().contains(document.activeElement)) $('evals-title')?.focus({ preventScroll: true });
}

// A measure's row in Scores, put back on the page first when it was taken off.
async function showMeasure(key, who) {
  if (chatCovers() && chatShown()) openChat(false);
  const { view: now } = pageOf();
  const ops = {
    ...(now.hidden.includes('scores') ? { show: ['scores'] } : {}),
    ...(now.measures && !now.measures.includes(key) ? { measures: [...now.measures, key] } : {}),
  };
  if (Object.keys(ops).length) await changePage(ops);
  Object.assign(ui, { lit: key, open: who === undefined ? ui.open : `${key}:${who}` });
  render();
  const row = $('evals-body').querySelector(`[data-ev-row="${CSS.escape(key)}"]`);
  reveal(row, 'center');
  row?.querySelector('button')?.focus({ preventScroll: true });
  clearTimeout(litTimer);
  litTimer = setTimeout(() => { ui.lit = ''; render(); }, LIT_MS);
}

function zoom(value, button) {
  const at = value.lastIndexOf('|');
  const items = opens.pictures.get(value.slice(0, at));
  if (!items) return;
  // WebKit leaves a pressed button unfocused, and the viewer gives focus back to what had it.
  button.focus({ preventScroll: true });
  window.postMessage({ type: 'orc-lightbox', items, i: Number(value.slice(at + 1)) }, location.origin);
}

function openMade(src) {
  const made = opens.made.get(src);
  if (!made) return;
  const dialog = document.createElement('orc-dialog');
  dialog.className = 'ev-made';
  dialog.setAttribute('heading', made.label);
  dialog.innerHTML = made.kind === 'page' ? `<iframe src="${esc(src)}" sandbox="allow-scripts" title="${esc(made.label)}"></iframe>`
    : `<video src="${esc(src)}" controls autoplay muted loop playsinline aria-label="${esc(made.label)}"></video>`;
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.show();
}

function copySummary() {
  // WebKit takes a clipboard write only from inside the click.
  navigator.clipboard.writeText(summaryText(report())).then(
    () => toast('Summary copied', { tone: 'success', kind: 'prose', description: 'Paste it anywhere that takes Markdown.' }),
    () => showToast('The summary could not be copied. Try again.'));
}

// ---------- Swarm profiles ----------

// Saves the ticked changes over the profile as it is now, not as the page last read it.
async function changeProfile(form) {
  const state = ui;
  const profile = report().advice.find(entry => entry.id === form.dataset.evProfile);
  const roles = new Set([...form.querySelectorAll('input:checked')].map(input => input.name));
  const changes = profile.changes.filter(change => roles.has(change.role));
  if (!changes.length) return void showToast('Tick a change first.');
  if (state.saving) return;
  state.saving = profile.id;
  render();
  const now = await send(RULES);
  const preset = now.data?.presets?.find(entry => entry.id === profile.id);
  const saved = preset ? await send(RULES, { preset: preset.id,
    routes: { ...preset.routes, ...Object.fromEntries(changes.map(change => [change.role, change.route])) } })
    : { ok: false, error: now.ok ? `${profile.name} was deleted.` : now.error };
  state.saving = '';
  if (saved.ok) {
    // The composer and an open Settings hold the routes this moved.
    window.dispatchEvent(new CustomEvent('orc-model-routes-updated', { detail: saved.data }));
    refreshModelCatalog();
    toast(`${profile.name} changed`, { tone: 'success', kind: 'prose', description: `${changes.map(change => `${change.roleName}: ${change.label}`).join('; ')}.`,
      actions: [{ label: 'Open the profile', href: '#settings/swarm' }] });
  } else showToast(saved.error);
  render();
  load();
}

// ---------- The benchmark ----------

const sameModel = (a, b) => a.agent === b.agent && a.model === b.model;
const offered = pick => Boolean(launchModels()[pick.agent]?.some(([id]) => id === pick.model)) && !modelIsHidden(pick.agent, pick.model);
const modelName = pick => knownLaunchModel(pick.agent, pick.model)?.[1] || pick.model;

// A model that arrived this week, was in no eval yet and was not turned down.
function newModel() {
  const known = [...(listing?.tested || []), ...kept(DECLINED_KEY, [])];
  for (const [agent, models] of Object.entries(launchModels())) {
    for (const [model] of models) {
      if (modelIsNew(agent, model) && offered({ agent, model }) && !known.some(([a, m]) => a === agent && m === model)) return { agent, model };
    }
  }
  return null;
}

// What to test a model against: what has won most, then what the Swarm
// profile in use runs on.
function rivalsFor(pick, most = 2) {
  const preset = launchPreset(currentLaunchPreset());
  const found = [];
  for (const rival of [...(listing?.standings || []).filter(entry => !entry.orchestration), preset?.lead, preset?.implementer]) {
    if (!rival || !offered(rival) || (pick && sameModel(rival, pick)) || found.some(other => sameModel(other, rival))) continue;
    found.push({ agent: rival.agent, model: rival.model, effort: rival.effort, fast: rival.fast });
  }
  return found.slice(0, most);
}

function decline() {
  const found = newModel();
  if (found) keep(DECLINED_KEY, [...kept(DECLINED_KEY, []), [found.agent, found.model]]);
  render();
  $('evals-title')?.focus({ preventScroll: true });
}

async function openBenchmark(wanted) {
  if (benchmark) return;
  const dialog = document.createElement('orc-dialog');
  benchmark = dialog;
  let parts, config;
  try {
    [parts, config] = await Promise.all([import('/js/evals-candidates.js'), cachedConfigData() || fetchConfigData().catch(() => null), ensureLaunchControls()]);
  } catch {
    benchmark = null;
    return void showToast('The benchmark could not be opened. Reload Orc and try again.');
  }
  // It starts from the composer's own choices and leaves them, and its draft, as they are.
  const selection = createLaunchSelection({ ownPreset: true, capabilities: config?.launchEffort, storage: {
    getItem: key => (key === DRAFT_OPTIONS_KEY ? null : browserLaunchStorage.getItem(key)), setItem() {} } });
  const { agent, model, effort } = selection.value;
  const latest = newModel();
  const picks = (wanted || [latest, ...rivalsFor(latest, latest ? 2 : 3)]).filter(pick => pick && offered(pick)).slice(0, EVALS_MAX_CANDIDATES);
  let state = selection.choose({ evals: true });
  picks.forEach((pick, at) => {
    if (at >= state.evalsCandidates.length) selection.addCandidate();
    state = selection.updateCandidate(at, { agent: pick.agent, model: pick.model, effort: pick.effort, fast: pick.fast });
  });

  dialog.className = 'ev-bench';
  dialog.setAttribute('heading', 'Run the benchmark');
  dialog.innerHTML = `<p slot="description">Each model does the same four jobs in a small practice shop: build a feature, write its tests, find ten planted bugs and match a design. Orc scores all four against an answer key.</p>
    ${parts.evalsPanelHtml}
    <div slot="footer" class="nc-lineup-actions"><span class="ev-dim">Each one is a run of its own, on your usual account.</span>
      <orc-button variant="ghost" data-cancel>Cancel</orc-button><orc-button variant="primary" data-start></orc-button></div>`;
  const panel = dialog.querySelector('.nc-evals');
  panel.removeAttribute('id');
  panel.removeAttribute('aria-labelledby');
  panel.setAttribute('aria-label', 'Models to test');
  panel.querySelector('.nc-evals-head').remove();
  const note = panel.querySelector('.nc-evals-lineup-note');
  const more = document.createElement('div');
  more.className = 'ev-bench-more';
  more.append(panel.querySelector('.nc-evals-add'), Object.assign(document.createElement('span'), { className: 'nc-evals-count' }));
  more.firstElementChild.lastChild.textContent = 'Add model';
  panel.append(more, note);
  const start = dialog.querySelector('[data-start]');
  const say = text => { note.textContent = text; note.hidden = !text; };
  const draw = next => {
    if (!next.evals) return dialog.close();
    state = next;
    rows.render(state);
    const blocked = evalsStartBlocker(state) || selection.blocker;
    start.toggleAttribute('disabled', Boolean(blocked));
    start.textContent = `Test ${state.evalsCandidates.length} models`;
    say(blocked);
  };
  const rows = parts.mountEvalsCandidates(panel, {
    max: EVALS_MAX_CANDIDATES,
    add: () => draw(selection.addCandidate()),
    change: (index, choice) => draw(selection.updateCandidate(index, choice)),
    remove: index => draw(selection.removeCandidate(index)),
  });
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  start.onclick = async () => {
    if (start.hasAttribute('disabled')) return;
    start.setAttribute('disabled', '');
    start.textContent = 'Starting…';
    const answer = await request('/.benchmark', { candidates: selection.evalsCandidates, agent, model, ...(effort ? { effort } : {}) });
    if (!answer.ok) {
      draw(state);
      return say(answer.error);
    }
    dialog.close();
    announce('The benchmark has started.');
    location.hash = `evals/${pathOf(answer.data.id)}`;
  };
  dialog.addEventListener('close', () => {
    dialog.remove();
    benchmark = null;
  }, { once: true });
  document.body.append(dialog);
  draw(state);
  dialog.show();
}

// A new model's own notice offers this, from whichever page is open. `old` is
// the model it would replace.
async function testModel(pick, old) {
  if (!listing) {
    const list = await request('');
    if (list.ok) listing = list.data;
  }
  const rivals = rivalsFor(pick).filter(rival => !old || !sameModel(rival, old));
  openBenchmark([pick, ...(old ? [old] : []), ...rivals].slice(0, 3));
}

// What a Swarm profile might change to, against what it runs that job on now.
function testChange(value) {
  const [id, role] = value.split(' ');
  const { route, against } = report().advice.find(profile => profile.id === id).changes.find(change => change.role === role);
  openBenchmark([route, against].map(({ provider, model, effort, fast }) => ({ agent: provider, model, effort: effort?.[1], fast })));
}

function testAgain() {
  const { candidates } = report().eval;
  openBenchmark([...candidates].sort((a, b) => a.index - b.index));
}

// ---------- Events ----------

const ACTIONS = {
  evOps: value => changePage(JSON.parse(value)),
  evOnly: value => changePage({ show: 'gallery', only: value.split(' ') }),
  evOpen: openMade,
  evZoom: zoom,
  evMeasure: (value, button) => showMeasure(value, button.dataset.evWho),
  evBest: () => {
    const section = sectionOf('best');
    reveal(section);
    section?.querySelector('.ev-best')?.focus({ preventScroll: true });
  },
  evScreen: value => { ui.screen = value; render(); },
  evWhy: value => {
    ui.open = ui.open === value ? '' : value;
    render();
    reveal($('ev-why')?.querySelector('div'), 'nearest');
  },
  evSort: value => changePage({ sort: pageOf().view.sort === value ? null : value }),
  evCopy: copySummary,
  evSite: (_, button) => makeEvalsSite(openId, button),
  evAgain: testAgain,
  evBenchmark: () => openBenchmark(),
  evVersus: testChange,
  evOffer: () => { const found = newModel(); if (found) testModel(found); },
  evOfferNo: decline,
  evAsk: value => {
    ask(value);
    // The suggestion is switched off while the chat works, and would drop the focus it had.
    $(matchMedia('(pointer: coarse)').matches ? 'evals-log' : 'evals-ask').focus({ preventScroll: true });
  },
  evUndo: undo,
  evChat: () => openChat(!chatShown()),
  evChatClose: () => openChat(false),
  evRetry: () => { failed = ''; render(); load(); },
};

function onClick(event) {
  const button = event.target.closest?.('button');
  const name = button && Object.keys(ACTIONS).find(key => key in button.dataset);
  if (name) ACTIONS[name](button.dataset[name], button);
}

function onChange(event) {
  const name = event.target.dataset?.evSeg;
  if (!name) return;
  const { value } = event.target;
  if (name !== 'side') return void changePage({ [name]: value });
  ui.side = value;
  render();
}

function onInput(event) {
  if (event.target.id === 'evals-ask') chatOf().draft = event.target.value;
  else if (event.target.id === 'evals-search') {
    query = event.target.value;
    renderSideList();
  }
}

function onSubmit(event) {
  event.preventDefault();
  if (event.target.id === 'evals-ask-form') ask($('evals-ask').value);
  else if (event.target.dataset.evProfile) changeProfile(event.target);
}

function onKeydown(event) {
  if (event.target.id === 'evals-ask' && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    ask(event.target.value);
  } else if (event.key === 'Escape' && event.target.closest?.('#evals-chat') && chatCovers()) {
    event.stopPropagation();
    openChat(false);
  }
}

// ---------- Showing it ----------

export function showEvals(hash = '#evals') {
  const path = String(hash).replace(/^#/, '');
  let next = path.startsWith('evals/') ? path.slice('evals/'.length) : '';
  try { next = decodeURIComponent(next); } catch {}
  const root = view();
  if (!root) return;
  const moved = !active || next !== openId;
  active = true;
  openId = next;
  root.hidden = false;
  if (moved) {
    ui = { ...FRESH_UI };
    failed = '';
    chatOver = false;
  }
  render();
  if (moved) {
    $('evals-main').scrollTop = 0;
    root.classList.add('is-entering');
    clearTimeout(enterTimer);
    enterTimer = setTimeout(() => root.classList.remove('is-entering'), ENTER_MS);
    $('evals-title')?.focus({ preventScroll: true });
    sideEl?.querySelector('.ev-row[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }
  load();
}

export function hideEvals() {
  active = false;
  loads += 1;
  clearTimeout(pollTimer);
  const root = view();
  if (!root) return;
  root.hidden = true;
  // A hidden page would go on running its scripts, and a hidden clip playing.
  $('evals-body')?.replaceChildren();
}

const isEvals = hash => hash === '#evals' || hash.startsWith('#evals/');

export async function activate({ signal, base, commands, view: registerView }) {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = `${base}evals.css`;
  await new Promise(resolve => {
    for (const event of ['load', 'error']) style.addEventListener(event, resolve, { once: true });
    signal.addEventListener('abort', resolve, { once: true });
    document.head.append(style);
  });
  if (signal.aborted) return void style.remove();

  chatOpen = kept(CHAT_KEY, window.matchMedia(ROOMY).matches);
  listView = readListView();
  const side = document.createElement('nav');
  side.className = 'ev-side';
  side.setAttribute('aria-label', 'Every eval');
  side.innerHTML = `<div class="ev-side-head"><orc-input id="evals-search" type="search" size="compact" label="Search evals" label-hidden placeholder="Search evals…"></orc-input>
      <orc-menu id="evals-filter-menu" label="Filter evals" trigger-label="Filter, group, and sort evals" size="compact" no-chevron>${ICONS.filter}<span slot="trigger" class="filter-dot" hidden></span><div id="evals-filter-menu-items"></div></orc-menu>
      <button type="button" class="ev-icon" data-ev-benchmark aria-label="Run the benchmark" title="Run the benchmark">${ICONS.compose}</button></div>
    <ol class="ev-list" id="evals-list"></ol>`;
  sideEl = side;
  const filterMenu = side.querySelector('#evals-filter-menu');
  updateFilterMenuTrigger();
  filterMenu.addEventListener('open', () => {
    fitPhoneFilterMenu(filterMenu);
    renderFilterMenu();
  });
  const onFilterResize = () => { if (filterMenu.open) fitPhoneFilterMenu(filterMenu); };
  window.addEventListener('resize', onFilterResize, { signal });
  window.visualViewport?.addEventListener('resize', onFilterResize, { signal });
  filterMenu.addEventListener('click', event => {
    const btn = event.target.closest?.('button');
    if (!btn) return;
    if (btn.dataset.evListFilter) {
      updateListView({ filter: btn.dataset.evListFilter });
      const label = LIST_FILTERS.find(([key]) => key === listView.filter)?.[1] || 'All';
      announce(`Filter: ${label}`);
    } else if (btn.dataset.evListGroup) {
      updateListView({ groupBy: btn.dataset.evListGroup });
      const label = LIST_GROUPS.find(([key]) => key === listView.groupBy)?.[1] || 'None';
      announce(`Group by: ${label}`);
    } else if (btn.dataset.evListSort) {
      updateListView({ sortBy: btn.dataset.evListSort });
      const label = LIST_SORTS.find(([key]) => key === listView.sortBy)?.[1] || 'Newest';
      announce(`Sort by: ${label}`);
    }
  });
  orcRegisterOverlayCloser('evals-filter-menu', () => filterMenu.close?.('programmatic', false));
  const section = document.createElement('section');
  section.id = 'evals-view';
  section.setAttribute('aria-labelledby', 'evals-title');
  section.hidden = true;
  if ($('servers-view')) $('servers-view').after(section);
  else $('settings-view').before(section);
  syncIcons = bindModelIcons(section, { signal });
  bindModelIcons(side, { signal });
  chatRoom.observe(section);
  side.addEventListener('click', event => {
    if (!event.defaultPrevented && !event.button && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
      && event.target.closest?.('.ev-row')) {
      setSidebarOpen(false);
    }
    onClick(event);
  });
  side.addEventListener('input', onInput);
  section.addEventListener('click', onClick);
  section.addEventListener('change', onChange);
  section.addEventListener('input', onInput);
  section.addEventListener('submit', onSubmit);
  section.addEventListener('keydown', onKeydown);
  // Tab can land on a score behind the sticky measure, especially going backwards.
  section.addEventListener('focusin', ({ target }) => {
    if (target.matches('.ev-cell:focus-visible, .ev-previews td button:focus-visible')) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
  for (const name of ['pointerover', 'pointerout', 'focusin', 'focusout']) section.addEventListener(name, peek);
  // This one does not bubble.
  section.addEventListener('loadedmetadata', event => rest(event.target), true);

  const button = document.createElement('orc-icon-button');
  button.id = 'evals-btn';
  button.setAttribute('href', '#evals');
  button.setAttribute('label', 'Evals');
  button.setAttribute('size', 'compact');
  button.innerHTML = EVALS_ICON.replace('width="12" height="12"', 'width="16" height="16"').replace('stroke-width="2"', 'stroke-width="1.8"');
  if ($('stats-btn')) $('stats-btn').after(button);
  else $('sidebar-footer')?.append(button);

  commands(() => [
    { label: 'Open evals', sub: 'Every eval you have run, its scores and who won', keywords: ['benchmark', 'compare', 'models'],
      action: () => { location.hash = 'evals'; } },
    { label: 'Run the benchmark', sub: 'Test models on four small jobs, scored against an answer key', keywords: ['evals', 'compare', 'models'],
      action: () => openBenchmark() },
  ]);
  registerView({
    hash: 'evals', subroutes: true,
    sidebar: { id: 'evals', title: 'Evals', element: side, closeLabel: 'Close evals' },
    show: showEvals, hide: hideEvals,
  });

  window.orcTestModel = testModel;
  const stopCatalog = subscribeModelCatalog(() => { if (active) render(); });
  document.addEventListener('visibilitychange', () => { if (active && !document.hidden) load(); }, { signal });

  return () => {
    stopCatalog();
    pageFit.disconnect();
    chatRoom.disconnect();
    delete window.orcTestModel;
    window.orcOverlayClosers?.delete('evals-filter-menu');
    filterMenu.close?.('programmatic', false);
    hideEvals();
    benchmark?.close();
    for (const timer of [litTimer, enterTimer]) clearTimeout(timer);
    for (const el of [section, side, button, style]) el.remove();
    sideEl = null;
    listing = null;
    reports.clear();
    chats.clear();
    if (isEvals(location.hash)) location.hash = 'new';
  };
}
