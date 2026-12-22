import { $, announce } from '/js/core.js';
import { noticeStyle, pressNotice } from '/js/laid-out-notice.js';
import { glideFrom } from '/js/motion.js';
import { playChoice } from '/js/sound.js';
import { e, back, template, dateText, when, github, runEvents, runKey, watchActions, watchTrigger } from './rules.js';
import { history, startWith, trace } from './editor.js';
import { chooser, overview, savedList } from './overview.js';
import { decisions } from './decisions.js';
import { bindBlocks } from './blocks.js';
import { MOST_BLOCKS, MOST_PARTS, addBlock, builder, isFixed, lastWords, lead, lostWhy, moveBlock, newNotice, pinned, result, setTo, shownRow, stage, strip } from './builder.js';
import { fields, ink, missing, named, output } from './output.js';
import { claudePicker, mountChat } from './describe.js';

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

const siblings = ['empty','head','tabs','version-banner','content','settings-view','changelog-view','new-view',
  'stats-view','gallery-view','servers-view','bots-view','welcome-view','run-times'];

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
  if ($('servers-btn')) $('servers-btn').after(link);
  else $('sidebar-footer')?.append(link);
  commands(() => [{label:'Open Automations', sub:'Schedules and triggers', action: () => { location.hash = 'automations'; }},
    {label:'New automation', sub:'Start with instructions or a template', action: () => { location.hash = 'automations/describe'; }}]);

  noticeStyle();
  const list = {filter:'All', search:'', selected:'', example:'prep'};
  let data, draft, page, templateId, requestId = 0, timer, busy = false, dirty = false, described = null;
  // When Run now was last pressed, and whether the next load keeps the open block.
  let started = 0, stay = false;
  // The page's own width in tokens, for its styles: under WebKit's zoom a container query measures the wrong one.
  const widths = new ResizeObserver(() => {
    root.dataset.under = [1080, 930, 900, 800, 760, 660, 600].filter(width => root.clientWidth <= width).join(' ');
  });
  widths.observe(root);
  // Which block is open, which run fills the blocks, and how the notification is shown.
  const state = {at:'trigger', show:'', view:'popup'};
  let lastFill = '';
  const find = selector => root.querySelector(selector);
  const message = text => {
    const target = find('.message');
    if (target) target.textContent = text;
    if (text) announce(text);
  };
  async function api(action, body) {
    const response = await fetch('/api/automations' + (action ? '/' + action : ''), {
      signal, cache:'no-store', ...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {}),
    });
    const value = await response.json();
    if (!response.ok) throw new Error(value.error || 'Could not load automations.');
    return value;
  }
  function draw() {
    let inner;
    const more = find('.more')?.open;
    if (page === 'templates' || (!page && !data.rules.length)) inner = chooser(list.example, data.rules.length);
    else if (page === 'decisions') inner = decisions(data, templateId);
    else if (page === 'history') {
      const rows = data.rules.flatMap(r => r.history.map(h => ({...h, rule:r.id, name:r.title}))).sort((a,b) => b.at.localeCompare(a.at));
      inner = `<div class="stage editor">${back}<h1>Run history</h1><div class="events">${rows.map(h =>
        `<a class="event-head" href="#automations/${e(h.rule)}${h.id ? '/' + e(h.id) : ''}"><strong>${e(h.name)}</strong>${e(h.status)}<small>${e(dateText(h.at))} · ${e(h.result)}</small></a>`).join('') || '<p class="empty">No triggers yet.</p>'}</div></div>`;
    } else if (page) inner = draft ? builder(draft,data,state,page === 'new' ? startWith(templateId) : '') : `<div class="stage">${back}Automation unavailable.</div>`;
    else inner = overview(data,list);
    root.innerHTML = `<div class="message" role="status">${e(data.errors.join(' '))}</div>${inner}`;
    if (more && find('.more')) find('.more').open = true;
    claudePicker(find('orc-model-picker[data-model]'), draft?.model);
    const secret = find('input[type=password]');
    if (secret) secret.value = draft.actions[0].secret || '';
  }
  // `refresh` is a poll: it changes what the page shows, never what is being edited or where you are.
  async function load(refresh = false) {
    const id = ++requestId;
    clearTimeout(timer);
    try {
      const next = await api();
      if (id !== requestId || root.hidden) return;
      const focused = root.contains(document.activeElement) && document.activeElement;
      const keep = focused && focused.closest('.overview') && focused.matches('[data-filter], [data-select], [data-example]');
      if (refresh && (busy || 'dragging' in root.dataset || (focused && !keep && !draft) || find('video, .preview[open]'))) return;
      if (refresh && JSON.stringify(next) === JSON.stringify(data)) return;
      const before = data?.rules.find(r => r.id === page);
      data = next;
      const saved = data.rules.find(r => r.id === page);
      if (refresh && draft) {
        if (saved) follow(saved,before);
        return;
      }
      draft = page !== 'new' ? saved && JSON.parse(JSON.stringify(saved))
        : templateId === 'described' && described ? JSON.parse(JSON.stringify(described)) : template(templateId,data);
      const at = state.at;
      if (draft) ready();
      if (draft && page !== 'new' && templateId) await openRun(templateId);
      // Saved, so the block that was open still is.
      else if (stay && find(`[data-pick="${at}"]`)) state.at = at;
      if (id !== requestId || root.hidden) return;
      draw();
      if (draft && templateId && page !== 'new') find('.event[open]')?.scrollIntoView({block:'nearest'});
      stay = false;
      if (keep) {
        const selector = focused.dataset.filter ? '[data-filter][aria-pressed=true]' : '.list [aria-pressed=true]';
        find(selector)?.focus({preventScroll:true});
      }
    } catch (err) {
      if (id === requestId) message(err.message);
    } finally {
      if (id === requestId && !root.hidden && page !== 'new') timer = setTimeout(() => load(true), going() ? 2000 : 9000);
    }
  }
  // While a run is going, or was just asked for, the page keeps up with it.
  const going = () => Date.now() < started + 30000 || Boolean(draft?.history?.some(row => row.status === 'running'));
  // Opens All runs at the run a notification came from.
  async function openRun(id) {
    state.at = 'runs';
    state.show = id;
    try { await fetchWhole(id); } catch (err) { data.errors = [...data.errors, err.message]; }
  }
  function show(hash) {
    window.orcCloseContentFind?.();
    document.querySelectorAll('.run.active').forEach(el => el.classList.remove('active'));
    for (const name of siblings) if ($(name)) $(name).hidden = true;
    root.hidden = false;
    root.scrollTop = 0;
    [,page,templateId] = String(hash || location.hash).split('/');
    const describe = page === 'describe';
    if (describe) page = '';
    if (page === 'selected') {
      list.selected = templateId;
      page = '';
    }
    if (page?.startsWith('webhook:')) page = decodeURIComponent(page);
    templateId = templateId ? decodeURIComponent(templateId) : page === 'new' ? 'blank' : '';
    dirty = stay = false;
    started = 0;
    state.show = '';
    draft = null;
    root.innerHTML = '<p class="message" role="status">Loading automations…</p>';
    load();
    if (describe) talk.open();
  }
  function hide() {
    ++requestId;
    clearTimeout(timer);
    root.hidden = true;
    root.replaceChildren();
    draft = null;
    talk.close();
  }
  const talk = mountChat({after:root, api, signal, data:() => data, edit:rule => {
    described = rule;
    location.hash = 'automations/new/described';
  }});
  view({hash:'automations',subroutes:true,show,hide});
  // Redraws with every block gliding from where it was, so a move reads as a move.
  function redraw(change, focus, dropped) {
    const at = new Map([...root.querySelectorAll('.block')].map(el => [el.dataset.name, el.getBoundingClientRect()]));
    const block = change();
    draw();
    if (dropped && block?.name) at.set(block.name, dropped);
    root.querySelectorAll('.block').forEach(el => glideFrom(el, at.get(el.dataset.name)));
    if (focus) find(focus)?.focus({preventScroll:true});
  }
  // Names the blocks and gives an older notification its parts. An automation
  // that said how it went by itself, or a watch, says so in a notification of its own.
  function ready() {
    draft.actions = named(draft.actions);
    if (isFixed(draft)) { state.at = 'actions.0'; return; }
    draft.actions.forEach((a,i) => { if (a.type === 'remind' && !a.parts) Object.assign(a, newNotice(a.text || lastWords(draft,i))); });
    const watches = draft.trigger.type === 'watch', vault = draft.id?.startsWith('vault:'), said = () => draft.actions.some(a => a.type === 'remind');
    const ends = () => draft.actions.at(-1).type === 'remind';
    if ((watches && !said() || draft.notify && !watches && !vault && !ends()) && draft.actions.length < MOST_BLOCKS) addBlock(draft,state,'remind');
    if (!vault && (watches || ends())) draft.notify = watches;
    const last = draft.actions.findLastIndex(a => a.type === 'remind');
    state.at = 'actions.' + (last < 0 ? draft.actions.length - 1 : last);
  }
  const openAction = () => state.at.startsWith('actions.') ? Number(state.at.split('.')[1]) : -1;
  const change = () => { dirty = true; revision++; };

  // The list sends what each block made for one run only. The others are asked for once they are opened.
  const whole = new Map();
  const rowOf = id => draft?.history?.find(row => runKey(row) === id);
  function withWhole(rows) {
    const all = rows.map(row => row.brief && whole.has(row.id) ? {...row, brief:false, steps:whole.get(row.id).steps} : row);
    // A notification can link to a run older than the list goes back.
    const linked = whole.get(state.show);
    return linked?.rule === draft.id && !all.some(row => row.id === linked.id) ? [...all, linked] : all;
  }
  async function fetchWhole(id) {
    if (!whole.has(id) && !(rowOf(id) && !rowOf(id).brief)) whole.set(id, await api('events/' + id));
    if (draft?.history) draft.history = withWhole(draft.history);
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
      const runs = find('.runs'), at = [...runs.children].indexOf(document.activeElement);
      put(runs, strip(draft,state));
      if (at >= 0) runs.children[at]?.focus({preventScroll:true});
      if (find('[data-result]')) put(find('[data-result]'), result(draft,index,row));
    }
    put(find('[data-stage]'), index >= 0 && draft.actions[index].type === 'remind' ? stage(draft,index,state,row) : '');
    root.querySelectorAll('.block').forEach(el => {
      const at = el.querySelector('.made').dataset.made, line = el.querySelector('.lost-line');
      el.querySelector('.block-copy small').textContent = setTo(draft,data,el.dataset.block);
      if (at === '') return;
      if (!el.classList.contains('picked') || draft.actions[at].type !== 'remind') put(el.querySelector('.made'), output(draft,Number(at),row));
      const lost = lostWhy(draft,Number(at));
      line.hidden = !lost;
      line.innerHTML = lost;
    });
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
    const panel = find('.history');
    if (!panel || panel.contains(document.activeElement) && document.activeElement.matches('summary, .trace *')) return;
    const selected = panel.querySelector('input:checked')?.id, focused = panel.contains(document.activeElement);
    const expanded = [...panel.querySelectorAll('[data-event][open]')].map(d => d.dataset.event);
    panel.outerHTML = history(draft,state.show);
    if (selected) $(selected).checked = true;
    if (focused) $(selected)?.focus({preventScroll:true});
    root.querySelectorAll('[data-event]').forEach(d => {d.open = expanded.includes(d.dataset.event);});
  }
  function changeParts(edit, focus) {
    change();
    redraw(() => { edit(draft.actions[openAction()].parts); }, focus);
  }
  function newPart(type, at) {
    if (draft.actions[openAction()].parts.length >= MOST_PARTS) return;
    const part = type === 'button' ? {type, label:'Button', does:'result'} : {type, text:''};
    changeParts(parts => parts.splice(at,0,part), `[data-field="actions.${openAction()}.parts.${at}.${type === 'button' ? 'label' : 'text'}"]`);
  }
  function insertToken(key) {
    const area = find(`[data-field="${lastFill}"]`) || find('.parts .part:not(.first) [data-fill]') || find('[data-fill]');
    if (!area) return;
    area.focus({preventScroll:true});
    const joined = /\S$/.test(area.value.slice(0, area.selectionStart));
    area.setRangeText((joined ? ' ' : '') + '{{' + key + '}}', area.selectionStart, area.selectionEnd, 'end');
    area.dispatchEvent(new Event('input', {bubbles:true}));
  }
  // A button of a notification in All runs, doing what it did in the pop-up.
  function pressSent(el, id, step, at) {
    const label = el.textContent, sent = rowOf(id).steps[step].sent;
    if (el.getAttribute('aria-disabled')) return;
    pressNotice({design:{...sent, rule:draft.id, event:id, step:Number(step)}, url:`#automations/${draft.id}/${id}`}, Number(at), words => {
      el.textContent = words || label;
      if (words) el.setAttribute('aria-disabled', 'true');
      else el.removeAttribute('aria-disabled');
    });
  }
  // A press inside the builder. True when it was one of the builder's own.
  function press(el) {
    const {pick, show:run, view:kind, new:type, newPart:part, partOff, token, pressPart} = el.dataset;
    if (pick) redraw(() => { state.at = pick; }, `[data-pick="${pick}"]`);
    else if (run) { redraw(() => { state.show = run; }, '.runs [aria-pressed=true]'); pickRun(); }
    else if (kind) redraw(() => { state.view = kind; }, '.views [aria-pressed=true]');
    else if (type) { change(); redraw(() => addBlock(draft,state,type), '.block.picked .pick-block'); }
    else if (part) newPart(part, draft.actions[openAction()].parts.length);
    else if (partOff) changeParts(parts => parts.splice(Number(partOff),1), '[data-new-part]');
    else if (token) insertToken(token);
    else if (pressPart) pressSent(el, ...pressPart.split('/'));
    else return false;
    return true;
  }
  bindBlocks(root, {list:'.flow', item:'.block:not(.last)', grip:'.block-head', tray:'[data-new]:not(:disabled)', scroller:root, signal,
    fixed:() => lead(draft) + pinned(draft),
    drop:({from, add, to, rect}) => {
      change();
      const at = to - lead(draft);
      redraw(() => add ? addBlock(draft,state,add.dataset.new,at) : moveBlock(draft,state,from - lead(draft),at), null, rect);
    }});
  bindBlocks(root, {list:'.parts', item:'.part', grip:'.part-row', tray:'[data-new-part]', scroller:root, signal, fixed:() => 1,
    drop:({from, add, to}) => add ? newPart(add.dataset.newPart, to - 1)
      : changeParts(parts => parts.splice(to - 1, 0, ...parts.splice(from - 1, 1)))});
  // Pressing the header, a line or a button in the preview opens its words.
  root.addEventListener('click', event => {
    const at = event.target.closest('.stage-view [data-part-at]')?.dataset.partAt;
    if (at === undefined) return;
    const part = draft.actions[openAction()].parts[at], path = 'actions.' + openAction();
    find(`[data-field="${at === 'title' ? path + '.title' : `${path}.parts.${at}.${part.type === 'button' ? 'label' : 'text'}`}"]`)?.focus();
  }, {signal});
  root.addEventListener('focusin', ({target:el}) => { if (el.matches('[data-fill]')) lastFill = el.dataset.field; }, {signal});
  // Pressing a field to insert must leave the caret where it is.
  root.addEventListener('mousedown', event => { if (event.target.closest('[data-token]')) event.preventDefault(); }, {signal});
  root.addEventListener('keydown', event => {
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
      : type === 'watch' ? watchTrigger() : {type,minutes:15};
    draft.filters = [];
    if (type === 'watch') draft.otherwise = [];
    else delete draft.otherwise;
    ready();
    state.at = 'trigger';
  }
  const edit = el => {
    if (!el.dataset.field && !el.dataset.day && !el.dataset.runEvent) return;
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
    if (key === 'title' && parts.length === 0 && page !== 'new') find('h1').textContent = el.value;
    if (key === 'sound' && el.value) playChoice(el.value);
    if (key === 'does') Object.assign(obj, {run:{text:'', project:draft.project || ''}, link:{url:''}, automation:{automation:''}, later:{wait:'1h'},
      copy:{text:lastWords(draft,openAction())}}[el.value]);
    if (el.tagName === 'ORC-SELECT') {
      if (key === 'auth') { delete obj.secret; delete obj.header; }
      draw();
    }
  };
  root.addEventListener('input', ({target:el}) => {
    if (el.type === 'search') {
      list.search = el.value;
      const temp = document.createElement('div');
      temp.innerHTML = savedList(data,list);
      find('.list').replaceWith(temp.querySelector('.list'));
    }
    edit(el);
    if (find('.builder')) fillIn(el);
  }, {signal});
  root.addEventListener('change', async ({target:el}) => {
    if (el.matches('orc-select[data-field]')) edit(el);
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
    if (!el || busy) return;
    if (find('.builder') && press(el)) return;
    const {act, filter:choice, preview, path, rule, event:id, commit, index} = el.dataset;
    const {example, select, upcoming} = el.dataset;
    if (choice || example || select || upcoming) {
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
    if (act === 'insert') { insertField(find('[data-field="actions.0.payload"]'), el.dataset.key); return; }
    if (act === 'rename') { find('.rename').hidden = false; find('[data-field=title]').select(); return; }
    if (act === 'remove' || act === 'filter') {
      change();
      if (act === 'remove') {
        const [group,i] = path.split('.');
        draft[group].splice(Number(i),1);
        state.at = group === 'actions' ? 'actions.' + Math.max(0,Number(i) - 1) : 'trigger';
      } else {
        state.at = 'filters.' + draft.filters.length;
        draft.filters.push({field:'title',value:''});
      }
      draw();
      find('.block.picked .pick-block')?.focus({preventScroll:true});
      return;
    }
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
          : [p.reason, p.event?.title, dateText(p.event?.at), p.steps.join(' → '), 'No actions ran.'].filter(Boolean).join(' · ');
        if (p.payload) {
          const body = document.createElement('pre');
          body.textContent = JSON.stringify(p.payload, null, 2);
          target.append(body);
        }
        if (!preview) target.scrollIntoView({block:'nearest'});
      } else if (act === 'save') {
        const saved = await api('save',ruleData());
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
      } else if (act === 'send-test') {
        const row = shownRow(draft,state);
        await api('test',{...ruleData(), index:openAction(), event:row?.id || ''});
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
    const row = el.open && el.matches('[data-event]') && rowOf(el.dataset.event);
    if (!row?.brief) return;
    try {
      await fetchWhole(row.id);
      if (el.isConnected) el.querySelector('.trace').outerHTML = trace(rowOf(row.id),draft);
    } catch (err) { message(err.message); }
  }, {signal, capture:true});
  // An open automation would save its old model back over the updated one.
  window.addEventListener('orc-model-places-updated', () => { if (!root.hidden && !busy && !dirty && page !== 'new') load(); }, {signal});
  return () => { hide(); widths.disconnect(); style.remove(); root.remove(); talk.el.remove(); link.remove(); };
}
