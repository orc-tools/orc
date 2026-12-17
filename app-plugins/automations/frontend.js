import { $, announce } from '/js/core.js';
import { e, icon, back, checked, template, relative, dateText, when, scope, github, runEvents } from './rules.js';
import { editor, history } from './editor.js';
import { decisions } from './decisions.js';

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

function latest(rule) {
  const row = rule.history.find(h => h.needs && !h.stale) || rule.history[0];
  if (!row) return 'Waiting for first run';
  const pr = row.checks || row.classification;
  const action = row.checks ? 'Re-review' : row.verified ? 'Review fix for' : 'Investigate';
  const label = pr && row.needs ? `${action} #${row.event.number}` : row.result;
  const detail = row.verified ? 'Verified locally · ' : row.checks ? row.result + ' · ' : '';
  return `<a class="${row.needs ? 'notice' : row.result === 'Checks passed' ? 'good' : 'to-result'}"
    href="#automations/${pr ? 'decisions/' + e(row.id) : e(rule.id)}">
    ${row.needs ? '<i class="dot"></i>' : ''}${e(String(label).slice(0,70))}</a>
    <small>${e(detail)}${e(relative(row.at))}</small>`;
}

function overview(data, filter, search) {
  const needs = r => r.history.some(h => h.needs && !h.stale);
  const filters = {All: () => true, 'Needs you': needs, Paused: r => !r.enabled};
  const rows = data.rules.filter(filters[filter]).filter(r =>
    [r.title, scope(r,data), when(r)].join(' ').toLowerCase().includes(search.toLowerCase()));
  return `<div class="stage overview"><header class="top"><h1>Automations</h1>
    <a href="#automations/new" class="primary">${icon('plus')}New automation</a></header>
    <div class="tools"><nav aria-label="Filter automations">${Object.entries(filters).map(([name,f]) =>
      `<button data-filter="${name}" aria-pressed="${filter === name}">${name} ${name === 'All' ? '' : `<span class="${name === 'Paused' ? '' : 'notice'}">${data.rules.filter(f).length}</span>`}</button>`).join('')}</nav>
    <label class="search">${icon('search')}<input type="search" aria-label="Search automations" placeholder="Search automations" value="${e(search)}"></label></div>
    <div class="list" role="table" aria-label="Automations"><div class="line labels" role="row">${['Automation','When it runs','Latest result','On'].map(l => `<span role="columnheader">${l}</span>`).join('')}</div>
    ${rows.map(r => {
      const t = r.trigger.type;
      const subtitle = r.enabled ? dateText(r.nextEvent?.at || r.next) || ({ci:'On open or push',review:'After I leave feedback',
        feedback:'Zerohands or a person',main:'Only my changes'})[t] : 'Paused';
      return `<div role="row" class="line row ${r.enabled ? '' : 'off'}">
        <div class="title" role="cell">${icon(t in github || t === 'meeting' ? t : r.actions[0].type)}
          <div><a class="name" href="#automations/${e(r.id)}">${e(r.title)}</a><small>${e(scope(r,data))}</small></div></div>
        <div class="timing" role="cell">${e(when(r))}${subtitle ? `<small>${e(subtitle)}</small>` : ''}</div>
        <div class="result" role="cell">${latest(r)}</div>
        <label class="switch" role="cell"><input aria-label="${e(r.title)}" type="checkbox" role="switch" data-toggle="${e(r.id)}" ${checked(r.enabled)}></label></div>`;
    }).join('') || (data.rules.length ? '<p class="empty">No matching automations.</p>' :
      `<div class="empty"><strong>What should Orc do for you?</strong>Start with
      <a class="link" href="#automations/new/prep">1:1 prep</a>, <a class="link" href="#automations/new/linear">Linear updates</a>
      or <a class="link" href="#automations/new/ci">CI recovery</a>.</div>`)}</div>
    <footer>Schedules use this machine’s local time.${data.rules.some(r => r.history.some(h => h.needs && (h.checks || h.classification))) ?
      '<a class="link" href="#automations/decisions">PR decisions</a>' : ''}<a class="link" href="#automations/history">Run history</a></footer></div>`;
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
  link.innerHTML = icon('ci').replace('<svg ', '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" ');
  if ($('servers-btn')) $('servers-btn').after(link);
  else $('sidebar-footer')?.append(link);
  commands(() => [{label:'Open Automations', sub:'Schedules and triggers', action: () => { location.hash = 'automations'; }},
    {label:'New automation', sub:'Start with instructions or a template', action: () => { location.hash = 'automations/new'; }}]);

  let data, draft, page, templateId, filter = 'All', search = '', requestId = 0, timer, busy = false, dirty = false;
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
  function draw(open) {
    let inner;
    if (page === 'decisions') inner = decisions(data, templateId);
    else if (page === 'history') {
      const rows = data.rules.flatMap(r => r.history.map(h => ({...h, rule:r.id, name:r.title}))).sort((a,b) => b.at.localeCompare(a.at));
      inner = `<div class="stage editor">${back}<h1>Run history</h1><div class="events">${rows.map(h =>
        `<a class="event-head" href="#automations/${e(h.rule)}"><strong>${e(h.name)}</strong>${e(h.status)}<small>${e(dateText(h.at))} · ${e(h.result)}</small></a>`).join('') || '<p class="empty">No triggers yet.</p>'}</div></div>`;
    } else if (page) inner = draft ? editor(draft,data,templateId,open) : `<div class="stage">${back}Automation unavailable.</div>`;
    else inner = overview(data,filter,search);
    root.innerHTML = `<div class="message" role="status">${e(data.errors.join(' '))}</div>${inner}`;
    const secret = find('input[type=password]');
    if (secret) secret.value = draft.actions[0].secret || '';
  }
  async function load(refresh = false) {
    const id = ++requestId;
    clearTimeout(timer);
    try {
      const next = await api();
      if (id !== requestId || root.hidden) return;
      if (refresh && (busy || root.contains(document.activeElement) || find('video, .preview[open]'))) return;
      if (refresh && JSON.stringify(next) === JSON.stringify(data)) return;
      data = next;
      const saved = data.rules.find(r => r.id === page);
      if (refresh && draft) {
        if (saved) {
          draft.history = saved.history;
          const panel = find('.history');
          if (panel) {
            const selected = panel.querySelector('input:checked')?.id;
            const expanded = [...panel.querySelectorAll('[data-event][open]')].map(d => d.dataset.event);
            panel.outerHTML = history(draft);
            if (selected) $(selected).checked = true;
            root.querySelectorAll('[data-event]').forEach(d => {d.open = expanded.includes(d.dataset.event);});
          }
        }
        return;
      }
      draft = page === 'new' ? template(templateId,data) : saved && JSON.parse(JSON.stringify(saved));
      draw(page === 'new' ? ['trigger','actions.0'] : undefined);
    } catch (err) {
      if (id === requestId) message(err.message);
    } finally {
      if (id === requestId && !root.hidden && page !== 'new') timer = setTimeout(() => load(true), 9000);
    }
  }
  function show(hash) {
    window.orcCloseContentFind?.();
    document.querySelectorAll('.run.active').forEach(el => el.classList.remove('active'));
    for (const name of siblings) if ($(name)) $(name).hidden = true;
    root.hidden = false;
    root.scrollTop = 0;
    [,page,templateId] = String(hash || location.hash).split('/');
    if (page?.startsWith('webhook:')) page = decodeURIComponent(page);
    templateId ||= page === 'new' ? 'blank' : '';
    dirty = false;
    draft = null;
    root.innerHTML = '<p class="message" role="status">Loading automations…</p>';
    load();
  }
  function hide() {
    ++requestId;
    clearTimeout(timer);
    root.hidden = true;
    root.replaceChildren();
    draft = null;
  }
  view({hash:'automations',subroutes:true,show,hide});
  const opened = () => [...root.querySelectorAll('[data-step][open], .fixed-step')].map(el => el.dataset.step);
  const ruleData = () => {
    const {history: ignored, ...rule} = draft;
    return {id:draft.id,rule};
  };
  let revision = 0;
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
      root.querySelectorAll('[data-step=trigger] .step-copy small, .scheduled').forEach(node => node.textContent = when(draft));
      return;
    }
    dirty = true;
    if (el.dataset.day) {
      draft.trigger.days = [...root.querySelectorAll('[data-day]:checked')].map(d => d.dataset.day);
      return;
    }
    const parts = el.dataset.field.split('.');
    const key = parts.pop(), obj = parts.reduce((o,k) => o[k], draft);
    const previous = obj[key];
    obj[key] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? Number(el.value) :
      key === 'repos' ? el.value.split(',').map(v => v.trim()).filter(Boolean) :
      key === 'times' ? el.value.split(',').map(v => v.trim()) : el.value;
    if (el.dataset.field === 'trigger.type') {
      const type = el.value;
      if (type === 'lifecycle' && draft.actions.some(a => a.type === 'run')) {
        draft.actions = draft.actions.map(a => a.type === 'run' ? {type:'prompt', text:a.text} : a);
      }
      if (previous === 'lifecycle' && draft.actions[0].type === 'webhook') draft.actions[0] = {type:'prompt',text:''};
      draft.trigger = type === 'lifecycle' ? {type, events:Object.keys(runEvents), repos:[]} : type === 'days' ? {type,days:['mon'],times:['09:00']} : {type,minutes:15};
      draft.filters = [];
      if (type in github || previous in github) draft.actions[0] = {type:type in github ? type : 'prompt',text:''};
    } else if (key === 'type') {
      const step = {type:el.value,text:obj.text || '',vault:['page','proposal'].includes(el.value) ? obj.vault || '' : undefined};
      if (el.value === 'webhook') Object.assign(step,{auth:'none',url:'',text:''});
      if (el.value === 'linear') Object.assign(step,{scope:'team',value:''});
      draft.actions[Number(parts[1])] = step;
    }
    if (el.tagName === 'ORC-SELECT') {
      if (key === 'auth') { delete obj.secret; delete obj.header; }
      draw(opened());
    }
  };
  root.addEventListener('input', ({target:el}) => {
    if (el.type === 'search') {
      search = el.value;
      const temp = document.createElement('div');
      temp.innerHTML = overview(data,filter,search);
      find('.list').replaceWith(temp.querySelector('.list'));
    }
    edit(el);
  }, {signal});
  root.addEventListener('change', async ({target:el}) => {
    if (el.matches('orc-select[data-field]')) edit(el);
    else if (el.hasAttribute('data-template')) {
      templateId = el.value;
      draft = template(templateId,data);
      draw(['trigger','actions.0']);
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
    const {act, filter:choice, preview, path, rule, event:id, commit, index} = el.dataset;
    if (choice) { filter = choice; draw(); return; }
    if (act === 'insert') { insertField(find('[data-field="actions.0.payload"]'), el.dataset.key); return; }
    if (act === 'rename') { find('[data-name]').hidden = false; find('[data-field=title]').focus(); return; }
    if (['remove','add','filter'].includes(act)) {
      dirty = true;
      const open = opened();
      if (act === 'remove') {
        const [group,i] = path.split('.');
        draft[group].splice(Number(i),1);
      } else if (act === 'add') {
        open.push('actions.' + draft.actions.length);
        draft.actions.push({type:'prompt',text:''});
      } else {
        open.push('filters.' + draft.filters.length);
        draft.filters.push({field:'title',value:''});
      }
      draw(open);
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
        const saved = draft.builtin ? await api('toggle',{id:draft.id,enabled:draft.enabled}) : await api('save',ruleData());
        dirty = false;
        if (page === 'new') location.hash = 'automations/' + saved.id;
        else { await load(); message('Changes saved.'); }
      } else if (act === 'dismiss') {
        await api('dismiss',{id:draft.id,event:id});
        await load();
      } else if (act === 'delete') {
        await api('delete',{id:draft.id});
        location.hash = 'automations';
      } else if (act === 'run') {
        if (dirty) { message('Save your changes before running.'); return; }
        await api('run',{id:draft.id});
        await load();
        message('Checking for matching events…');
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
  return () => { hide(); style.remove(); root.remove(); link.remove(); };
}
