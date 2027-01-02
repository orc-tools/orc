import { confirmChange } from '/js/confirm-change.js';
import { $, announce } from '/js/core.js';
import { failureText } from '/js/dom-text.js';
import { askAutomations, noticeStyle, pressNotice } from '/js/laid-out-notice.js';
import { loadingSceneHtml } from '/js/loading-scene.js';
import { glideFrom } from '/js/motion.js';
import { answerPost, syncPosts, watchBoxes } from '/js/post-card.js';
import { playChoice } from '/js/sound.js';
import { toast } from '/js/toast.js';
import { DAY, HEADER_LINE, HEARD, POSTS, e, back, template, dateText, when, github, isFixed, isVault, runEvents, runKey, stateOf, status, watchActions, watchTrigger } from './rules.js';
import { NO_LISTS, picked, relist } from './linear.js';
import { fitInputs, pickedTool, relistTools, toolNote } from './tools.js';
import { history, startWith, trace } from './editor.js';
import { chooser, overview, savedList, shareable, unread } from './overview.js';
import { decisions } from './decisions.js';
import { bindBlocks } from './blocks.js';
import { addBlock, builder, checkedFile, inStack, lastWords, lostWhy, matches, moveBlock, newNotice, pinned, result, setTo, shownRow, stage, strip, toolInputs } from './builder.js';
import { NAMES, fields, ink, missing, named } from './output.js';
import { MOST_PARTS, lineAt } from './parts.js';
import { MOST_BLOCKS, stepList } from './steps.js';
import { claudePicker, mountChat } from './describe.js';
import { followWaiting } from './waiting.js';
import { followBanners } from './banner.js';
import { repairs } from './repair.js';
import { followHeaders } from './slack-header.js';
import { openOffer } from './offer.js';
import { openShare } from './share.js';

const SIDEBAR_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 2.5 5 13.5h6.5L10.5 21.5 19 10.5h-6.5L13 2.5Z"/></svg>';

function insertField(area, key) {
  const token = '{{' + key + '}}';
  const prefix = area.value.slice(0, area.selectionStart);
  const inString = prefix.replace(/\\./g, '').split('"').length % 2 === 0;
  if (inString || area.selectionStart !== area.selectionEnd || /:\s*$/.test(prefix)) {
    area.setRangeText(inString ? token : JSON.stringify(token), area.selectionStart, area.selectionEnd, 'end');
  } else {
    let body;
    try { body = JSON.parse(area.value.trim() || '{}'); } catch { body = null; }
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      let name = key;
      for (let i = 2; Object.hasOwn(body, name); i++) name = key + i;
      const end = area.value.lastIndexOf('}');
      const property = JSON.stringify(name) + ': ' + JSON.stringify(token);
      area.value = (end < 0 ? '{' : area.value.slice(0,end).trimEnd()) +
        (Object.keys(body).length ? ',' : '') + '\n  ' + property + '\n}';
    } else {
      area.setRangeText(JSON.stringify(token), area.selectionStart, area.selectionEnd, 'end');
    }
  }
  area.focus();
  area.dispatchEvent(new Event('input', {bubbles:true}));
}


export function activate({signal,base,commands,view}) {
  const style = document.createElement('link');
  style.href = base + 'automations.css';
  style.rel = 'stylesheet';
  document.head.append(style);
  const root = document.createElement('section');
  root.id = 'automations-view';
  root.hidden = true;
  root.setAttribute('aria-label','Automations');
  $('settings-view').before(root);
  const link = document.createElement('orc-icon-button');
  link.id = 'automations-btn';
  link.setAttribute('href','#automations');
  link.setAttribute('label','Automations');
  link.setAttribute('size','compact');
  link.innerHTML = SIDEBAR_ICON;
  if ($('sidebar-more')) $('sidebar-more').before(link);
  else $('sidebar-footer')?.append(link);
  commands(() => [{label:'Open Automations', sub:'Schedules and triggers', action: () => { location.hash = 'automations'; }},
    {label:'New automation', sub:'Start with instructions or a template', action: () => { location.hash = 'automations/describe'; }}]);

  noticeStyle();
  const list = {filter:'All', search:'', selected:'', kept:'', example:'prep', fixes:new Map()};
  let data, draft, page, templateId, requestId = 0, timer, busy = false, dirty = false, described = null;
  // When Run now was last pressed, whether the next load keeps the open block, and what the page says of a refresh that failed.
  let started = 0, stay = false, missed = '';
  // The page's own width in tokens, for its styles: under WebKit's zoom a container query measures the wrong one.
  const widths = new ResizeObserver(() => {
    root.dataset.under = [930, 760, 600].filter(width => root.clientWidth <= width).join(' ');
    talk.el.style.setProperty('--automations-width', root.clientWidth + 'px');
    // The keyboard can shorten the page after focus. Scroll only this page, never the shell.
    const field = root.querySelector('.builder :is(input, textarea):focus');
    if (!field || !(root.style.maxHeight || document.documentElement.hasAttribute('data-phone-keyboard'))) return;
    const frame = root.getBoundingClientRect(), box = field.getBoundingClientRect();
    if (box.top < frame.top) root.scrollTop += box.top - frame.top - 8;
    else if (box.bottom > frame.bottom) root.scrollTop += box.bottom - frame.bottom + 8;
  });
  // Which block is open and which was before All runs, which run fills the blocks, where a notification is shown,
  // who posts, what Linear and MCP client have to pick from, where a step is being added, and which lines are open.
  const state = {at:'trigger', before:null, show:'', view:'', me:'', lists:NO_LISTS, tools:{}, adding:null, open:new Set()};
  // Set while the list of runs is open and so was not brought up to date.
  let behind = false;
  const find = selector => root.querySelector(selector);
  const message = text => {
    const target = find('.message');
    if (target) target.textContent = text;
    if (text) announce(text);
  };
  async function api(action, body) {
    const response = await fetch('/api/automations' + (action ? '/' + action : ''), {
      signal, cache:'no-store', ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {}),
    }).catch(err => { throw signal.aborted ? err : new Error(failureText(err.message)); });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Could not load automations.');
    return value;
  }
  function draw() {
    let inner;
    const more = find('.more')?.open, said = find('[data-said][open]')?.dataset.said, block = toolBlock();
    if (block) fitInputs(block, state.tools);
    if (page === 'templates' || (!page && !data.rules.length)) inner = chooser(list.example, data.rules.length, data.templates);
    else if (page === 'decisions') inner = decisions(data, templateId);
    else if (page === 'history') {
      const rows = data.rules.flatMap(r => r.history.map(h => ({...h, rule:r.id, name:r.title}))).sort((a,b) => b.at.localeCompare(a.at));
      inner = `<div class="stage editor">${back}<h1>Run history</h1><div class="events">${rows.map(h =>
        `<a class="event-head" href="#automations/${e(h.rule)}${h.id ? '/' + e(h.id) : ''}"><strong>${e(h.name)}</strong>${e(status[stateOf(h)] || h.status)}<small>${e(dateText(h.at))} · ${e(h.result)}</small></a>`).join('') || '<p class="empty">No triggers yet.</p>'}</div></div>`;
    } else if (page) inner = draft ? builder(draft,data,state,page === 'new' ? startWith(templateId) : '') : `<div class="stage">${back}Automation unavailable.</div>`;
    else inner = overview(data,list);
    root.innerHTML = `<div class="message" role="status">${e(missed || data.errors.join(' '))}</div>${inner}`;
    if (more && find('.more')) find('.more').open = true;
    if (said && find('[data-said]')?.dataset.said === said) find('[data-said]').open = true;
    claudePicker(find('orc-model-picker[data-model]'), draft?.model);
    const secret = find('input[type=password]');
    if (secret) secret.value = draft.actions[0].secret || '';
    // Noted as drawn, so the next poll leaves what has not changed, and a box being typed in, alone.
    if (find('.builder')) fillIn();
    syncPosts();
    listLinear();
    listTools();
  }
  // What is being typed in or was just picked keeps its focus and its caret while the page around it is drawn again.
  function keepPlace(redrawn) {
    const el = root.contains(document.activeElement) && document.activeElement, field = el && el.dataset.field;
    const {selectionStart:from, selectionEnd:to} = el || {};
    redrawn();
    const again = field && !el.isConnected && find(`[data-field="${field}"]`);
    if (!again) return;
    again.focus({preventScroll:true});
    if (from >= 0) again.setSelectionRange?.(from, to);
  }
  // `refresh` is a poll: it changes what the page shows, never what is being edited or where you are.
  async function load(refresh = false, focus) {
    const id = ++requestId;
    clearTimeout(timer);
    try {
      const next = await api();
      if (id !== requestId || root.hidden) return;
      // What a failed refresh said goes with the first one that works, changed or not.
      if (missed && find('.message')?.textContent === missed) message(data.errors.join(' '));
      missed = '';
      // With nothing on the page yet there is nothing to keep, so this read draws it even when it matches the last visit's.
      if (find('.loading-scene, .unread')) refresh = false;
      const focused = root.contains(document.activeElement) && document.activeElement;
      const keep = focused && focused.closest('.overview') && focused.matches('[data-filter], [data-select], [data-example], .paper footer *');
      if (refresh && (busy || 'dragging' in root.dataset || (focused && !keep && !draft) || find('video, .preview[open]'))) return;
      if (refresh && JSON.stringify(next) === JSON.stringify(data)) {
        if (draft && behind) fillIn();
        return;
      }
      const before = data?.rules.find(r => r.id === page);
      data = next;
      repair.heard();
      state.me = data.slack?.me;
      const saved = data.rules.find(r => r.id === page);
      if (refresh && draft) {
        if (saved) follow(saved,before);
        return;
      }
      // Saving gives new steps in place of the old, so what was open is found again by where it is.
      const lines = stay ? [...root.querySelectorAll('[data-opens][open]')].map(el => el.dataset.opens) : [], from = stay ? draft.actions.indexOf(state.before) : -1;
      draft = page !== 'new' ? saved && JSON.parse(JSON.stringify(saved))
        : templateId === 'described' && described ? JSON.parse(JSON.stringify(described)) : template(templateId,data);
      const at = state.at;
      if (draft) ready();
      if (draft && page !== 'new' && templateId) await openRun(templateId);
      // Saved, so the block that was open still is.
      else if (stay && (at === 'runs' || find(`[data-pick="${at}"]`))) state.at = at;
      if (stay && draft) {
        state.open = new Set(lines.map(partAt));
        state.before = draft.actions[from] || state.before;
      }
      if (id !== requestId || root.hidden) return;
      const place = footerPlace();
      // What somebody is about to press stays the one that is shown, whatever moved up the list.
      if (place?.shown) list.selected = place.shown;
      draw();
      if (focus && document.activeElement === document.body) find(focus)?.focus();
      if (draft && templateId && page !== 'new') (find('.event[open]') || find('.block.picked'))?.scrollIntoView({block:root.clientWidth <= 760 && !find('.history') ? 'start' : 'nearest'});
      stay = false;
      if (keep) {
        if (place) returnTo(place);
        else find(focused.dataset.filter ? '[data-filter][aria-pressed=true]' : '.list [aria-pressed=true]')?.focus({preventScroll:true});
      }
    } catch (err) {
      if (id !== requestId) return;
      if (find('.loading-scene')) root.innerHTML = unread(err.message);
      else if (!missed && !find('.unread')) message(missed = 'Could not refresh your automations. What you see is from the last update.');
    } finally {
      if (id === requestId && !root.hidden && (page !== 'new' || find('.unread'))) timer = setTimeout(() => load(true), going() ? 2000 : 9000);
    }
  }
  // While a run is going, or was just asked for, the page keeps up with it.
  const going = () => repair.going() || Date.now() < started + 30000 || Boolean(draft?.history?.some(row => row.status === 'running'));
  // Where the keyboard is among the panel's buttons, to put it back once they are drawn again.
  function footerPlace() {
    const el = document.activeElement;
    if (!root.contains(el) || !el.matches('.paper footer *')) return null;
    const {act, event} = el.dataset;
    return {act, event, href:el.getAttribute('href'), shown:el.closest('.paper').dataset.shown, follows:repair.follows(el)};
  }
  // The same button or link again. One that was pressed goes once it has done its job, so the keyboard moves to what comes
  // next. Anywhere else it goes to the list, never to a button that would do something nobody chose.
  function returnTo({act, event, href, shown, follows}) {
    const paper = find('.paper'), controls = paper?.dataset.shown === shown ? [...paper.querySelectorAll('footer :is(a, button)')] : [];
    const same = controls.find(el => href ? el.getAttribute('href') === href : act && el.dataset.act === act && el.dataset.event === event);
    (same || follows && controls.find(el => el.matches('.primary')) || find('.list [aria-pressed=true]'))?.focus({preventScroll:true});
  }
  const repair = repairs({api, load, message, data:() => data, fixes:list.fixes, stay:id => { list.selected = list.kept = id; }, draw:() => {
    if (page || !find('.overview')) return;
    const place = footerPlace();
    draw();
    if (place) returnTo(place);
  }});
  // Opens the run a notification came from: at the block that waits for a press, or in All runs.
  async function openRun(id) {
    state.show = id;
    try { await fetchWhole(id); } catch (err) { data.errors = [...data.errors, err.message]; }
    state.at = waitsAt(rowOf(id)) || 'runs';
  }
  // Where a post of `row` waits: in its own block, or in All runs once that block has gone.
  function waitsAt(row) {
    const step = row?.steps?.find(item => item.held), at = step && draft.actions.findIndex(a => a.name === step.name);
    if (at < 0) state.show = row.id;
    return !step ? '' : at < 0 ? 'runs' : 'actions.' + at;
  }
  // Changing “Start with” in the editor doesn't change which link opened it.
  let opener;
  function show(hash) {
    // Keep the launching link in place while the chat floats over the overview.
    if (hash === 'automations/describe' && !page && find('.overview')) {
      talk.open();
      return;
    }
    root.hidden = false;
    root.scrollTop = 0;
    [,page,templateId] = String(hash || location.hash).split('/');
    const describe = page === 'describe';
    if (!describe && !talk.el.hidden) {
      talk.close();
      opener = '.links .primary';
    }
    if (describe) page = '';
    if (page === 'selected') {
      list.selected = templateId;
      page = '';
    }
    if (page?.startsWith('webhook:')) page = decodeURIComponent(page);
    templateId = templateId ? decodeURIComponent(templateId) : page === 'new' ? 'blank' : '';
    dirty = stay = false;
    listing = null;
    state.tools = {};
    asking.clear();
    started = 0;
    state.show = '';
    state.before = null;
    behind = false;
    state.open.clear();
    draft = null;
    let focus;
    if (page === 'new' && find('.overview')) {
      opener = templateId === 'blank' ? '.starts .secondary' : '.chooser footer .primary';
      if (templateId === 'described') opener = '.links .primary';
      focus = '[data-template]';
    } else {
      if (!describe && (!page || page === 'templates')) focus = opener;
      opener = null;
    }
    root.innerHTML = loadingSceneHtml('automations', 'Loading automations…');
    load(false, focus);
    if (describe) talk.open();
  }
  function hide() {
    ++requestId;
    clearTimeout(timer);
    root.hidden = true;
    root.replaceChildren();
    draft = null;
    opener = null;
    talk.close();
  }
  const talk = mountChat({after:root, api, signal, data:() => data, edit:rule => {
    described = rule;
    location.hash = 'automations/new/described';
  }});
  widths.observe(root);
  // The phone shell fits the whole window to the keyboard. On a tablet keep the
  // sidebar in place and fit just the editor and its floating chat.
  const tablet = matchMedia('(min-width: 701px) and (min-height: 501px) and (pointer: coarse)');
  const viewport = window.visualViewport;
  function fitTablet() {
    const covered = tablet.matches && viewport && Math.abs(viewport.scale - 1) < .01 && innerHeight - viewport.height > 80;
    if (!covered && !root.style.maxHeight) return;
    root.style.top = covered ? viewport.offsetTop + 'px' : '';
    root.style.maxHeight = covered ? viewport.height + 'px' : '';
    talk.el.style.bottom = covered ? (innerHeight - viewport.height - viewport.offsetTop + 8) + 'px' : '';
    talk.el.style.maxHeight = covered ? Math.min(640, viewport.height - 16) + 'px' : '';
  }
  viewport?.addEventListener('resize', fitTablet, {signal});
  viewport?.addEventListener('scroll', fitTablet, {signal});
  tablet.addEventListener('change', fitTablet, {signal});
  fitTablet();
  view({hash:'automations',subroutes:true,show,hide});
  // Redraws with every block gliding from where it was, so a move reads as a move.
  function redraw(change, focus) {
    const at = new Map([...root.querySelectorAll('.block')].map(el => [el.dataset.name, el.getBoundingClientRect()]));
    change();
    draw();
    root.querySelectorAll('.block').forEach(el => glideFrom(el, at.get(el.dataset.name)));
    if (focus) find(focus)?.focus({preventScroll:true});
  }
  // Names the blocks and gives an older notification its parts. An automation
  // that said how it went by itself, or a watch, says so in a notification of its own.
  function ready() {
    state.adding = null;
    draft.actions = named(draft.actions);
    if (isFixed(draft)) { state.at = 'actions.0'; return; }
    draft.actions.forEach((a,i) => { if (a.type === 'remind' && !a.parts) Object.assign(a, newNotice(a.text || lastWords(draft,i))); });
    const watches = draft.trigger.type === 'watch', vault = isVault(draft), said = () => draft.actions.some(a => a.type === 'remind');
    const ends = () => draft.actions.at(-1).type === 'remind';
    if ((watches && !said() || draft.notify && !watches && !vault && !ends()) && draft.actions.length < MOST_BLOCKS) addBlock(draft,state,'remind');
    if (!vault && (watches || ends())) draft.notify = watches;
    state.at = waitsAt(shownRow(draft,state)) || mainBlock();
  }
  // The block to open first: the last notification, or the last block.
  function mainBlock() {
    const last = draft.actions.findLastIndex(a => a.type === 'remind');
    return 'actions.' + (last < 0 ? draft.actions.length - 1 : last);
  }
  const partAt = path => path.split('.').reduce((at,key) => at?.[key], draft);
  const openAction = () => state.at.startsWith('actions.') ? Number(state.at.split('.')[1]) : -1;
  // The open block, when it uses a tool of a server in MCP client.
  const toolBlock = () => { const block = draft?.actions[openAction()]; return block && 'server' in block ? block : null; };
  const change = () => { dirty = true; revision++; };

  // The list sends what each block made for one run only. The others are asked for once they are opened.
  const whole = new Map();
  const rowOf = id => draft?.history?.find(row => runKey(row) === id);
  function withWhole(rows) {
    // One that has moved on since, such as a post that was sent, is asked for again.
    const same = row => row.brief && ['status', 'result'].every(key => whole.get(row.id)?.[key] === row[key]);
    const all = rows.map(row => same(row) ? {...row, brief:false, steps:whole.get(row.id).steps} : row);
    // A notification can link to a run older than the list goes back.
    const linked = whole.get(state.show);
    return linked?.rule === draft.id && !all.some(row => row.id === linked.id) ? [...all, linked] : all;
  }
  async function fetchWhole(id) {
    if (!rowOf(id) || rowOf(id).brief) whole.set(id, await api('events/' + id));
    if (draft?.history) draft.history = withWhole(draft.history);
  }
  // Shows a run in the blocks, or all of them where the open block's settings were.
  function showRun(key) {
    redraw(() => {
      if (key === 'runs') {
        if (state.at !== 'runs') state.before = draft.actions[openAction()] || state.at;
        state.at = 'runs';
        return;
      }
      if (state.at === 'runs') {
        const {before} = state, index = draft.actions.indexOf(before);
        state.at = index >= 0 ? 'actions.' + index : typeof before === 'string' && find(`[data-pick="${before}"]`) ? before : mainBlock();
      }
      state.show = key;
    }, '.runs :is(orc-select, button)');
    pickRun();
  }
  async function pickRun() {
    const row = shownRow(draft,state), open = draft;
    if (!row?.brief) return;
    try { await fetchWhole(row.id); } catch (err) { message(err.message); return; }
    if (draft === open) fillIn();
  }

  // Redraws only the pictures, so a caret, a press or an open list stays where it is.
  const drawn = new WeakMap();
  function put(node, html) {
    if (!node || drawn.get(node) === html) return;
    drawn.set(node, html);
    node.innerHTML = html;
  }
  function fillIn(typed) {
    const row = shownRow(draft,state), index = openAction();
    if (typed?.matches('[data-fill]')) typed.previousElementSibling.innerHTML = ink(typed.value, fields(draft,index,row), missing(draft,index));
    if (!typed) {
      const runs = find('.runs'), held = runs?.contains(document.activeElement);
      // An open list of runs stays as it is until it closes.
      behind = Boolean(runs?.querySelector('orc-select')?.layer?.isOpen);
      if (runs && !behind) {
        put(runs, strip(draft,state));
        if (held) runs.querySelector('orc-select, button')?.focus({preventScroll:true});
      }
      if (find('[data-result]')) put(find('[data-result]'), result(draft,index,row));
    }
    if (find('[data-stage]')) put(find('[data-stage]'), stage(draft,index,state,row));
    root.querySelectorAll('[data-opens]').forEach(el => put(el.querySelector('.said'), lineAt(draft,data,el.dataset.opens,row)));
    root.querySelectorAll('.block').forEach(el => {
      const at = el.querySelector('.made').dataset.made, line = el.querySelector('.lost-line');
      el.querySelector('.block-copy small').textContent = setTo(draft,data,el.dataset.block);
      if (at === '') return;
      put(el.querySelector('.made'), inStack(draft,Number(at),state,row));
      const lost = lostWhy(draft,Number(at));
      line.hidden = !lost;
      line.innerHTML = lost;
    });
    syncPosts();
  }
  // A poll's news about the automation that is open: its runs, never what is being edited.
  function follow(saved, before) {
    draft.history = withWhole(saved.history);
    // A watch or a one-off turns itself off, and saving a page left open must not turn it on again.
    if (before && draft.enabled === before.enabled && saved.enabled !== draft.enabled) {
      draft.enabled = saved.enabled;
      find('.on input').checked = saved.enabled;
    }
    draft.nextEvent = saved.nextEvent;
    fillIn();
    pickRun();
    const panel = find('.history');
    if (!panel || panel.contains(document.activeElement) && document.activeElement.matches('summary, .trace *')) return;
    const selected = panel.querySelector('input:checked')?.id, focused = panel.contains(document.activeElement);
    const expanded = [...panel.querySelectorAll('[data-event][open]')].map(d => d.dataset.event);
    panel.outerHTML = history(draft,state.show);
    if (selected) $(selected).checked = true;
    if (focused) $(selected)?.focus({preventScroll:true});
    root.querySelectorAll('[data-event]').forEach(d => {d.open = expanded.includes(d.dataset.event);});
    syncPosts();
  }
  function changeParts(edit, focus) {
    change();
    redraw(() => { edit(draft.actions[openAction()].parts); }, focus);
  }
  function newPart(type, at) {
    const block = draft.actions[openAction()];
    if (block.parts.length >= MOST_PARTS) return;
    const part = type !== 'button' ? {type, text:''} : POSTS.has(block.type) ? {type, label:'', url:''} : {type, label:'Button', does:'result'};
    if (type === 'button') state.open.add(part);
    changeParts(parts => parts.splice(at,0,part), `[data-field="actions.${openAction()}.parts.${at}.${type === 'button' ? 'label' : 'text'}"]`);
  }
  // The fields to insert show under the box being typed in. They move once the pointer is up, so a press on
  // something below them lands where it was aimed.
  let pointerDown = false;
  function moveInserts(at) {
    const give = find('[data-insert]');
    if (pointerDown || !give || give.contains(at)) return;
    const box = at?.matches?.('[data-takes]') && at.closest('.fill');
    give.hidden = !box;
    if (box) box.after(give);
  }
  function insertToken(key) {
    const area = find('[data-insert]').previousElementSibling.querySelector('textarea');
    area.focus({preventScroll:true});
    const joined = /\S$/.test(area.value.slice(0, area.selectionStart));
    area.setRangeText((joined ? ' ' : '') + '{{' + key + '}}', area.selectionStart, area.selectionEnd, 'end');
    area.dispatchEvent(new Event('input', {bubbles:true}));
  }
  // Opens the list of steps for the place `at`, or closes it there.
  function openSteps(at) {
    const shut = state.adding?.at === at;
    redraw(() => { state.adding = shut ? null : {at, group:'', search:''}; }, `[data-add="${at}"]`);
    if (shut) return;
    // A phone's keyboard would cover the list.
    if (!matchMedia('(pointer: coarse)').matches) find('[data-search]').focus({preventScroll:true});
    find('.shelf').scrollIntoView({block:'nearest'});
  }
  function drawSteps(focus) {
    find('[data-steps]').innerHTML = stepList(draft,state.adding);
    if (focus) find(focus)?.focus({preventScroll:true});
  }
  // The automation a run on the page belongs to: the open one, or one in the list.
  const ruleOf = id => draft || data.rules.find(rule => rule.history.some(row => row.id === id));
  // A button of a notification in All runs or the list, doing what it did in the pop-up.
  async function pressSent(el, id, step, at) {
    const label = el.textContent, rule = ruleOf(id), {sent} = rule.history.find(row => row.id === id).steps[step];
    if (el.getAttribute('aria-disabled')) return;
    const done = await pressNotice({design:{...sent, rule:rule.id, event:id, step:Number(step)}, url:`#automations/${rule.id}/${id}`}, Number(at), words => {
      el.textContent = words || label;
      if (words) el.setAttribute('aria-disabled', 'true');
      else el.removeAttribute('aria-disabled');
    });
    // The runs it started show at once.
    if (!done || sent.parts[at].does !== 'left' || root.hidden) return;
    started = Date.now();
    load(Boolean(draft));
  }
  // Post or Skip, wherever the page shows what waits: its block, All runs or the list.
  async function answer(el) {
    if (el.getAttribute('aria-disabled')) return;
    const [event, step] = el.closest('[data-waits]').dataset.waits.split('/'), open = page;
    const rule = ruleOf(event);
    let done;
    // When nothing was sent, the card says why and its buttons work again.
    try { done = await answerPost({rule:rule.id, event, step:Number(step)}, el.dataset.answer); } catch { return; }
    announce(done.said);
    if (root.hidden || page !== open) return;
    if (!draft) list.selected = rule.id;
    else try { whole.set(event, await api('events/' + event)); } catch { /* The next poll has it. */ }
    // The buttons go, so the keyboard moves to what the press made.
    const held = document.activeElement === el;
    if (held) el.blur();
    // The blocks below this one run now.
    started = Date.now();
    await load(Boolean(draft));
    if (held) (find('.post-card .line a') || find('.block.picked .pick-block, .event[open] summary, .list [aria-pressed=true]'))?.focus({preventScroll:true});
  }
  // A button says what it is doing until that is done, and takes no other press meanwhile.
  async function during(el, words, call) {
    if (el.getAttribute('aria-disabled')) return;
    const label = el.textContent;
    el.setAttribute('aria-disabled', 'true');
    el.textContent = words;
    await call();
    el.textContent = label;
    el.removeAttribute('aria-disabled');
  }
  // A test of the open block: its pop-up here, or a message in Slack to you alone.
  const sendTest = el => during(el, 'Sending…', async () => {
    const {view:where} = find('.views [aria-pressed=true]').dataset;
    try {
      const {said} = await api('test',{...ruleData(), index:openAction(), event:shownRow(draft,state)?.id || '', to:where === 'there' ? 'service' : where});
      if (said) toast(said, {tone:'success'});
    } catch (err) { toast(err.message, {tone:'error'}); }
  });
  // Whether Claude can read the Figma file of the open block. An answer about another link than the one there now says nothing.
  const checkFile = el => during(el, 'Checking…', async () => {
    const block = draft.actions[openAction()], {file} = block, result = find('.preview-result');
    result.replaceChildren();
    const answer = await api('comments',{file}).catch(err => ({why:err.message}));
    if (block.file !== file) return;
    result.toggleAttribute('data-error', !answer.said);
    result.innerHTML = checkedFile(answer);
    result.scrollIntoView({block:'nearest'});
  });
  // What is typed in a channel picker is looked up in Slack, which has more channels than this page was sent.
  let looking = 0, lookTimer;
  function findChannels(el, typed) {
    const turn = ++looking, text = typed.trim().replace(/^#/, '');
    clearTimeout(lookTimer);
    el.setCustomSelectStatus(text.length > 1 ? 'Looking in Slack…' : '', text.length > 1);
    if (text.length > 1) lookTimer = setTimeout(async () => {
      let why = '';
      try {
        const {found} = await api('find',{text});
        if (turn !== looking) return;
        const known = new Set(el.options.map(option => option.value));
        el.append(...found.filter(name => !known.has(name)).map(name => new Option('#' + name, name)));
        data.slack.channels = [...new Set([...data.slack.channels, ...found])];
      } catch (err) { why = err.message; }
      if (turn === looking) el.setCustomSelectStatus(why);
    }, 250);
  }
  // What Linear has to pick from, asked for once a visit when a picker first needs it. What it had before shows until then.
  let listing = null;
  async function listLinear() {
    const pickers = [...root.querySelectorAll('[data-linear]')], say = (words = '', busy = false) => pickers.forEach(el => el.setCustomSelectStatus?.(words, busy));
    if (!pickers.length || data.linear?.missing) return;
    const asked = listing ||= api('choices',{});
    say('Looking in Linear…', true);
    try {
      state.lists = await asked;
      pickers.filter(el => el.isConnected).forEach(el => relist(el, el.dataset.field.split('.').slice(0,-1).reduce((row,key) => row[key], draft), state.lists));
      say();
    } catch (err) {
      if (listing === asked) listing = null;
      say(err.message);
    }
  }
  // The servers in MCP client and the tools of the one picked, each asked for once a visit when a block first needs them.
  // A server that refused is asked again, since signing in to it or its coming back changes that.
  const asking = new Set();
  function listTools() {
    const block = toolBlock(), kept = state.tools;
    if (!block || data.mcp?.missing) return;
    root.querySelectorAll('[data-tools]').forEach(el => relistTools(el, block, kept));
    for (const server of new Set(['', block.server])) {
      if (asking.has(server) || kept[server] && !kept[server].why) continue;
      asking.add(server);
      api('tools',{server}).catch(error => ({why:error.message})).then(answer => {
        // The page was opened again since, and has asked for itself.
        if (kept !== state.tools) return;
        asking.delete(server);
        kept[server] = answer;
        showTools();
      });
    }
  }
  // Puts an answer in place, so a list that is open and a box being typed in stay as they are.
  function showTools() {
    const block = toolBlock(), index = openAction();
    if (!block || !find('[data-tools]')) return;
    fitInputs(block, state.tools);
    root.querySelectorAll('[data-tools]').forEach(el => relistTools(el, block, state.tools));
    keepPlace(() => {
      put(find('[data-tool-note]'), toolNote(block, state.tools));
      put(find('[data-inputs]'), toolInputs(draft,index,state,shownRow(draft,state)));
    });
    fillIn();
  }
  // A press inside the builder. True when it was one of the builder's own.
  function press(el) {
    const {pick, view:kind, new:type, newPart:part, partOff, token, add, group} = el.dataset;
    if (pick) redraw(() => { state.at = pick; }, `[data-pick="${pick}"]`);
    else if (kind) redraw(() => { state.view = kind; }, '.views [aria-pressed=true]');
    else if (type) { change(); redraw(() => addBlock(draft,state,type,state.adding.at < 0 ? undefined : state.adding.at), '.block.picked .pick-block'); }
    else if (add) openSteps(Number(add));
    else if (group) { state.adding.group = state.adding.group === group ? '' : group; drawSteps(`[data-group="${group}"]`); }
    else if (part) newPart(part, draft.actions[openAction()].parts.length);
    else if (partOff) changeParts(parts => parts.splice(Number(partOff),1), 'orc-menu.add-part');
    else if (token) insertToken(token);
    else return false;
    return true;
  }
  bindBlocks(root, {list:'.flow', item:'.block.movable', handle:'.block-head', tray:'[data-new]:not(:disabled)', signal,
    drop:({from, add, to}) => {
      change();
      const offset = pinned(draft);
      redraw(() => add ? addBlock(draft,state,add.dataset.new,to + offset) : moveBlock(draft,state,from + offset,to + offset));
    }});
  bindBlocks(root, {list:'.parts:not(.set)', item:'.part:not(.first)', handle:'.part-row', tray:'[data-new-part]', signal,
    drop:({from, add, to}) => add ? newPart(add.dataset.newPart, to)
      : changeParts(parts => parts.splice(to, 0, ...parts.splice(from, 1)))});
  // Pressing the header, a line or a button in the preview opens its words.
  root.addEventListener('click', event => {
    const at = event.target.closest('.stage-view [data-part-at]')?.dataset.partAt;
    if (at === undefined) return;
    const part = draft.actions[openAction()].parts[at], path = 'actions.' + openAction();
    const words = find(`[data-field="${at === 'title' ? path + '.title' : `${path}.parts.${at}.${part.type === 'button' ? 'label' : 'text'}`}"]`), line = words?.closest('[data-opens]');
    if (line) line.open = true;
    words?.focus();
  }, {signal});
  root.addEventListener('focusin', event => moveInserts(event.target), {signal});
  root.addEventListener('focusout', event => {
    moveInserts(event.relatedTarget);
    if (event.target.matches('.rename')) endRename(event.target);
  }, {signal});
  root.addEventListener('pointerdown', () => { pointerDown = true; }, {signal, capture:true});
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => {
    if (pointerDown) setTimeout(() => { pointerDown = false; moveInserts(document.activeElement); }, 0);
  }, {signal, capture:true});
  // The name turns into a box while it is changed, and back once the keyboard leaves it.
  let unsaved = false;
  function startRename() {
    unsaved = dirty;
    const box = find('.rename');
    find('h1').hidden = true;
    box.hidden = false;
    box.dataset.was = box.value;
    box.select();
  }
  function endRename(box, name = box.value) {
    if (box.hidden || !box.isConnected) return;
    // An automation keeps a name to press.
    name = name.trim() || box.dataset.was;
    if (name !== box.value) {
      box.value = name;
      box.dispatchEvent(new Event('input', {bubbles:true}));
    }
    if (name === box.dataset.was) dirty = unsaved;
    box.hidden = true;
    find('h1').hidden = false;
  }
  // Pressing a field to insert must leave the caret where it is.
  root.addEventListener('mousedown', event => { if (event.target.closest('[data-token]')) event.preventDefault(); }, {signal});
  root.addEventListener('keydown', event => {
    const {key:pressed, target:el} = event;
    if (el.matches('.rename') && ['Enter', 'Escape'].includes(pressed)) {
      event.preventDefault();
      event.stopPropagation();
      endRename(el, pressed === 'Escape' ? el.dataset.was : el.value);
      find('h1 button').focus({preventScroll:true});
      return;
    }
    if (pressed === 'Escape' && el.closest('.shelf')) {
      event.preventDefault();
      event.stopPropagation();
      openSteps(state.adding.at);
      return;
    }
    if (pressed === 'Enter' && el.matches('[data-search]')) {
      event.preventDefault();
      if (el.value.trim()) find('.shelf [data-new]')?.click();
      return;
    }
    const key = event.target.closest('.pick-block')?.dataset.pick;
    if (!event.altKey || !['ArrowUp','ArrowDown'].includes(event.key) || !key?.startsWith('actions.')) return;
    event.preventDefault();
    const from = Number(key.split('.')[1]), to = from + (event.key === 'ArrowUp' ? -1 : 1);
    if (from < pinned(draft) || to < pinned(draft) || to >= draft.actions.length) return;
    change();
    redraw(() => moveBlock(draft,state,from,to), `[data-pick="actions.${to}"]`);
    announce(`Moved to step ${to + 1} of ${draft.actions.length}`);
  }, {signal});
  const ruleData = () => {
    const {history: ignored, ...rule} = draft;
    return {id:draft.id,rule};
  };
  let revision = 0;
  // Another trigger takes other blocks: one of GitHub's comes with a first block
  // of its own, a watch only starts runs, leaves notes and notifies.
  function changeTrigger(type, previous) {
    let rows = draft.actions;
    if (previous in github || rows[0].type === 'webhook') rows = rows.slice(1);
    if (type === 'lifecycle') rows = rows.map(a => a.type === 'run' ? {type:'prompt', text:a.text} : a);
    if (type === 'watch') rows = rows.some(a => watchActions.includes(a.type)) ? rows.filter(a => watchActions.includes(a.type)) : [{type:'run', text:rows[0]?.text || ''}];
    if (type in github) rows = [{type, text:''}, ...rows.filter((a,i) => i || a.type !== 'prompt' || a.text).slice(0, MOST_BLOCKS - 1)];
    draft.actions = rows.length ? rows : [{type:'prompt', text:''}];
    draft.trigger = type === 'lifecycle' ? {type, events:Object.keys(runEvents), repos:[]} : type === 'days' ? {type,days:['mon'],times:['09:00']}
      : type === 'watch' ? watchTrigger() : type === 'slack' ? {type,channel:'',apps:true} : type === 'mention' ? {type,channel:''} : type === 'issue' ? {type,team:'',teamName:'',events:['created','status']} : {type,minutes:15};
    // Only a message in Slack has a thread to reply in.
    if (!HEARD.has(type)) draft.actions.forEach(a => { delete a.goes; });
    draft.filters = [];
    if (type === 'watch') draft.otherwise = [];
    else delete draft.otherwise;
    ready();
    state.at = 'trigger';
  }
  const edit = el => {
    const {field, day, runEvent, picks} = el.dataset, hours = 'hours' in el.dataset;
    if (!field && !day && !runEvent && !picks && !hours) return;
    revision++;
    if (draft?.trigger.type === 'lifecycle') {
      find('.preview-result')?.replaceChildren();
      find('[data-test-result]')?.replaceChildren();
    }
    if (el.dataset.runEvent) {
      dirty = true;
      draft.trigger.events = [...root.querySelectorAll('[data-run-event]:checked')].map(c => c.dataset.runEvent);
      find('.scheduled').textContent = when(draft);
      return;
    }
    dirty = true;
    if (hours) {
      if (el.checked) Object.assign(draft.trigger, {days:['mon','tue','wed','thu','fri'], ...DAY});
      else for (const key of ['days', 'from', 'to']) delete draft.trigger[key];
      draw();
      find('[data-hours]').focus({preventScroll:true});
      return;
    }
    if (picks) {
      const path = picks.split('.'), last = path.pop();
      path.reduce((o,k) => o[k], draft)[last] = [...root.querySelectorAll(`[data-picks="${picks}"]:checked`)].map(box => box.value);
      return;
    }
    if (el.dataset.day) {
      draft.trigger.days = [...root.querySelectorAll('[data-day]:checked')].map(d => d.dataset.day);
      return;
    }
    const parts = el.dataset.field.split('.');
    // A vault's alert is optional, so there may be none yet.
    if (parts[0] === 'alert') draft.alert ||= {};
    const key = parts.pop(), obj = parts.reduce((o,k) => o[k], draft);
    const previous = obj[key];
    obj[key] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) :
      ['repos', 'sites'].includes(key) ? el.value.split(',').map(v => v.trim()).filter(Boolean) :
      key === 'times' ? el.value.split(',').map(v => v.trim()) : el.value;
    if (el.dataset.field === 'trigger.type') changeTrigger(el.value, previous);
    else if (el.dataset.field === 'trigger.check.type') {
      draft.trigger.check = el.value === 'command' ? {type:'command', command:''} : {type:'pr', url:''};
    }
    if (key === 'title' && parts.length === 0 && page !== 'new') find('h1 button').textContent = el.value;
    if (key === 'file') find('.preview-result').replaceChildren();
    if (key === 'sound' && el.value) playChoice(el.value);
    if (el.dataset.linear) picked(el, obj, state.lists);
    if (el.dataset.tools) pickedTool(el, obj);
    // An issue's number says whose statuses it can have.
    if (key === 'issue' && find('[data-linear=status]')) relist(find('[data-linear=status]'), obj, state.lists);
    // A team's key names no project.
    if (key === 'scope') Object.assign(obj, {value:'', valueName:''});
    if (key === 'does' && obj.type === 'change') obj.parts ||= [{type:'text', text:''}];
    else if (key === 'does') Object.assign(obj, {run:{text:'', project:draft.project || ''}, compose:{text:'', project:draft.project || ''}, on:{automations:[], until:DAY.to}, header:{channel:'', pattern:HEADER_LINE}, link:{url:''}, automation:{automation:''}, later:{wait:'1h'}, terminal:{command:''},
      copy:{text:lastWords(draft,openAction())}}[el.value]);
    if (el.tagName === 'ORC-SELECT') {
      if (key === 'auth') { delete obj.secret; delete obj.header; }
      keepPlace(draw);
    }
  };
  watchBoxes(root, {signal});
  root.addEventListener('input', event => {
    const el = event.target;
    // A picker's own search field is inside it, so what is typed there arrives as the picker's.
    if (el.tagName === 'ORC-SELECT') {
      if (el.matches('[data-channels]')) findChannels(el, event.composedPath()[0].value);
      return;
    }
    if (el.matches('[data-search]')) {
      state.adding.search = el.value;
      drawSteps();
      return;
    }
    if (el.type === 'search') {
      list.search = el.value;
      const temp = document.createElement('div');
      temp.innerHTML = savedList(data,list);
      find('.list').replaceWith(temp.querySelector('.list'));
      syncPosts();
    }
    edit(el);
    if (find('.builder')) fillIn(el);
  }, {signal});
  root.addEventListener('change', async ({target:el}) => {
    if (el.matches('orc-select[data-field]')) edit(el);
    else if (el.matches('orc-select[data-show]')) showRun(el.value);
    else if (el.matches('orc-model-picker[data-model]')) {
      const {agent, model} = el.choice;
      if (agent && agent !== 'claude') message('Automations draft with Claude, so pick a Claude model.');
      else if (model) { draft.model = model; dirty = true; revision++; }
      claudePicker(el, draft.model);
    }
    else if (el.hasAttribute('data-template')) {
      templateId = el.value;
      draft = templateId === 'described' && described ? JSON.parse(JSON.stringify(described)) : template(templateId,data);
      ready();
      draw();
      find('[data-template]').focus({preventScroll:true});
    } else if (el.dataset.toggle) {
      try {
        el.disabled = true;
        await api('toggle',{id:el.dataset.toggle,enabled:el.checked});
        await load();
      } catch (err) { el.checked = !el.checked; el.disabled = false; message(err.message); }
    }
  }, {signal});
  root.addEventListener('click', async event => {
    const el = event.target.closest('button, [data-preview]');
    if (el?.dataset.answer) { answer(el); return; }
    if (!el || busy) return;
    if (el.dataset.pressPart) { pressSent(el, ...el.dataset.pressPart.split('/')); return; }
    if (find('.builder') && press(el)) return;
    const {act, filter:choice, preview, path, rule, event:id, commit, index} = el.dataset;
    const {example, select, upcoming} = el.dataset;
    if (choice || example || select || upcoming) {
      list.kept = '';
      if (choice) list.filter = choice;
      if (example) list.example = example;
      if (select || upcoming) {
        list.selected = select || upcoming;
        window.history.replaceState(window.history.state, '', '#automations/selected/' + list.selected);
      }
      draw();
      const target = find(choice ? '[data-filter][aria-pressed=true]' : '.list [aria-pressed=true]');
      target.focus({preventScroll:true});
      if (!choice) target.scrollIntoView({block:'nearest'});
      return;
    }
    if (repair.press(el)) return;
    if (act === 'reload') {
      el.textContent = 'Trying…';
      // Long enough to see that it tried, however fast it fails.
      await Promise.all([load(false, el === document.activeElement && 'a, button'), new Promise(done => setTimeout(done, 500))]);
      el.textContent = 'Try again';
      return;
    }
    if (act === 'send-test') { sendTest(el); return; }
    if (act === 'export') {
      const rules = data.rules.filter(shareable);
      openShare(rules, [(draft || rules.find(row => row.id === list.selected) || rules[0]).id], signal);
      return;
    }
    if (act === 'offer') {
      askAutomations('offer', {name:el.dataset.offer}).then(offer => openOffer(offer, signal), err => message(err.message));
      return;
    }
    if (act === 'import') { pickZip(); return; }
    if (act === 'check-file') { checkFile(el); return; }
    if (act === 'insert') { insertField(find('[data-field="actions.0.payload"]'), el.dataset.key); return; }
    if (act === 'rename') { startRename(); return; }
    if (act === 'all-runs') { showRun('runs'); return; }
    if (act === 'remove' || act === 'filter') {
      change();
      if (act === 'remove') {
        const [group,i] = path.split('.');
        state.adding = null;
        draft[group].splice(Number(i),1);
        state.at = group === 'actions' ? 'actions.' + Math.max(0,Number(i) - 1) : 'trigger';
      } else {
        state.at = 'filters.' + draft.filters.length;
        draft.filters.push({field:Object.keys(matches(draft))[0],value:''});
      }
      draw();
      find('.block.picked .pick-block')?.focus({preventScroll:true});
      return;
    }
    if (act === 'delete' && !await confirmChange({heading:`Delete “${draft.title}”?`, text:'This removes the automation and its runs.', ok:'Delete automation'})) return;
    const version = revision;
    busy = true;
    try {
      if (act === 'test-webhook') {
        const result = find('[data-test-result]');
        result.textContent = 'Sending a sample run…';
        const response = await fetch('/api/webhooks/test', {
          method:'POST', headers:{'Content-Type':'application/json'}, signal,
          body:JSON.stringify({webhook:{...draft.actions[0], id:draft.id?.replace(/^webhook:/, '') || 'draft'}}),
        });
        const body = await response.json();
        if (version !== revision) return;
        result.textContent = response.ok && body.ok ? 'Test webhook delivered.' : body.error || 'Test failed.';
      } else if (act === 'preview' || preview) {
        const target = preview ? el.nextElementSibling : find('.preview-result');
        let p;
        try {
          p = await api('preview',{...ruleData(),event:preview});
        } catch (error) {
          if (version !== revision) return;
          target.setAttribute('data-error','');
          target.textContent = error.message;
          target.scrollIntoView({block:'nearest'});
          return;
        }
        if (version !== revision) return;
        target.removeAttribute('data-error');
        target.textContent = p.payload && target.closest('.sample')
          ? (runEvents[p.event?.event] || 'Sample run') + ' · Nothing sent'
          : [p.reason, p.event?.title, dateText(p.event?.at), p.steps.map(type => NAMES[type] || type).join(' → '), 'No actions ran.'].filter(Boolean).join(' · ');
        if (p.payload) {
          const body = document.createElement('pre');
          body.textContent = JSON.stringify(p.payload, null, 2);
          target.append(body);
        }
        if (!preview) target.scrollIntoView({block:'nearest'});
      } else if (act === 'save') {
        const open = draft, saved = await api('save',ruleData());
        // Another page was opened while it saved, and that page loads itself.
        if (draft !== open) return;
        dirty = false;
        if (page === 'new') location.hash = 'automations/' + saved.id;
        else { stay = true; await load(); message('Changes saved.'); }
      } else if (act === 'dismiss') {
        await api('dismiss',{id:draft.id,event:id});
        await load();
      } else if (act === 'delete') {
        await api('delete',{id:draft.id});
        location.hash = 'automations';
      } else if (act === 'run') {
        if (dirty) { message('Save your changes before running.'); return; }
        await api('run',{id:draft.id});
        started = Date.now();
        state.show = '';
        clearTimeout(timer);
        timer = setTimeout(() => load(true), 400);
        message(draft.trigger.type in github ? 'Checking for matching events…' : 'Running it now…');
      } else if (act === 'qa') {
        const checkout = await api('qa',{id:rule,event:id});
        const res = await fetch('/api/finder/reveal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:checkout.path})});
        if (!res.ok) throw new Error((await res.json()).error);
      } else if (act === 'regression' || act === 'push') {
        el.disabled = true;
        const result = await api(act,{id:rule,event:id,commit,approve:act === 'push',index:Number(index)});
        if (result.run) location.hash = result.run;
        else { await load(); message('Fix pushed. Watching CI.'); }
      }
    } catch (err) {
      el.disabled = false;
      if (act === 'test-webhook') {
        if (version === revision && el.isConnected) find('[data-test-result]').textContent = 'Test failed. Check the connection and try again.';
      } else {
        message(err.message);
        find('.message')?.scrollIntoView({block:'nearest'});
      }
    }
    finally { busy = false; }
  }, {signal});
  // A run in the list is sent in short, so opening it asks for the rest.
  root.addEventListener('toggle', async ({target:el}) => {
    if (el.dataset.opens && el.isConnected) {
      const about = partAt(el.dataset.opens);
      if (el.open) state.open.add(about);
      else state.open.delete(about);
      return;
    }
    const row = el.open && el.matches('[data-event]') && rowOf(el.dataset.event);
    if (!row?.brief) return;
    try {
      await fetchWhole(row.id);
      if (el.isConnected) el.querySelector('.trace').outerHTML = trace(rowOf(row.id),draft);
      syncPosts();
    } catch (err) { message(err.message); }
  }, {signal, capture:true});
  // An open automation would save its old model back over the updated one.
  window.addEventListener('orc-model-places-updated', () => { if (!root.hidden && !busy && !dirty && page !== 'new') load(); }, {signal});
  // The same check as a zip dropped anywhere on Orc, which hands what it finds back here.
  function pickZip() {
    const input = Object.assign(document.createElement('input'), {type:'file', accept:'.zip,application/zip'});
    input.onchange = () => { if (input.files[0]) import('/js/plugin-zip.js').then(mod => mod.checkPluginZip(input.files[0])); };
    input.click();
  }
  document.addEventListener('orc:automations-offer', event => openOffer(event.detail, signal), {signal});
  followBanners(signal);
  followHeaders(signal);
  followWaiting(signal, () => { if (!root.hidden && page !== 'new') load(true); });
  return () => { hide(); widths.disconnect(); style.remove(); root.remove(); talk.el.remove(); link.remove(); };
}
