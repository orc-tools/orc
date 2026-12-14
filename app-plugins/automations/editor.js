import { e, back, checked, days, icon, fold, triggers, actions, templates, status, github, special,
  input, select, when, dateText, options } from './rules.js';

const check = (name, key, value) => `<label class="check"><input type="checkbox" data-field="${key}" ${checked(value)}>${e(name)}</label>`;
const button = (label, action, extra = '') => `<button class="link" data-act="${action}" ${extra}>${e(label)}</button>`;
const timing = t => {
  if (t.type === 'once') return input('Run at', 'trigger.at', t.at, 'datetime-local');
  if (['every', 'meeting'].includes(t.type)) return input(t.type === 'every' ? 'Every (minutes)' : 'Minutes before start', 'trigger.minutes', t.minutes, 'number');
  if (t.type !== 'days') return '';
  return `<div class="days">${days.map(d => `<label class="check"><input type="checkbox" data-day="${d}" ${checked(t.days.includes(d))}>${d[0].toUpperCase() + d.slice(1)}</label>`).join('')}</div>
    ${input('Local times, separated by commas', 'trigger.times', t.times.join(', '))}
    ${input('Repeat every (weeks)', 'trigger.everyWeeks', t.everyWeeks || 1, 'number')}`;
};

function step(key, label, symbol, title, subtitle, fields, open) {
  return `<details class="step" data-step="${key}" ${open.includes(key) ? 'open' : ''}>
    <summary class="step-head"><span class="source">${icon(symbol)}</span><span class="step-copy">
    <strong>${e(title)}</strong><small>${e(subtitle)}</small></span><span class="step-label">${label}</span>${fold}</summary>
    <div class="fields">${fields}</div></details>`;
}

function workflow(r, data, open) {
  const t = r.trigger, gh = t.type in github, meeting = t.type === 'meeting';
  const vault = r.id?.startsWith('vault:');
  const project = select('Project', 'project', {'': 'Choose a project', ...Object.fromEntries(Object.keys(data.projects)
    .filter(path => !gh || data.projects[path]).map(path => [path, data.projects[path] || path]))}, r.project);
  const result = [step('trigger', 'Trigger', meeting ? 'meeting' : gh ? t.type : 'clock',
    triggers[t.type], meeting ? `${t.minutes} minutes before the start` : gh ? data.projects[r.project] : when(r),
    select('When', 'trigger.type', triggers, t.type) + timing(t)
      + (gh ? project + '<small>Only this project. Orc reads GitHub through Pull requests. Pushes and replies need your permission.</small>' : ''), open)];
  const fields = meeting ? {title: 'Meeting title', guest: 'Guest', calendar: 'Calendar'} : {title: 'Title', author: 'Author', branch: 'Branch'};
  r.filters.forEach((f, i) => {
    const path = 'filters.' + i;
    result.push(step(path, 'Filter', 'filter', f.value === '1:1' && !f.exclude ? 'Only for 1:1s' : fields[f.field],
      `${fields[f.field]} ${f.exclude ? 'excludes' : 'contains'} “${f.value}”`,
      `<div class="pair">${select('Match', path + '.field', fields, f.field)}${input('Text', path + '.value', f.value)}</div>
       ${check('Exclude matches', path + '.exclude', f.exclude)}${button('Remove filter', 'remove', `data-path="${path}"`)}`, open));
  });
  r.actions.forEach((a, i) => {
    const path = 'actions.' + i, kind = a.type, locked = !i && (gh || vault);
    const choose = select('Action', path + '.type', kind in special ? special : actions, kind, locked);
    const target = a.vault !== undefined || ['page', 'proposal'].includes(kind)
      ? select('Vault', path + '.vault', {'': 'Choose a vault', ...data.vaults}, a.vault, vault && !i) : '';
    const text = !['linear','release','models'].includes(kind);
    const linear = kind === 'linear' ? `<div class="pair">${select('Filter by', path + '.scope', {team:'Team', project:'Project'}, a.scope)}
      ${input(a.scope === 'project' ? 'Project name' : 'Team key', path + '.value', a.value)}</div>
      <small>Reads changes since the last successful update, starting with seven days. Save LINEAR_API_KEY in Orc’s Secrets. Updates stay local.</small>` : '';
    const prompt = text ? `<label>${kind in special ? 'Additional instructions' : 'What should Orc do?'}<textarea rows="4" data-field="${path}.text">${e(a.text)}</textarea></label>` : '';
    const more = i ? '' : `<details class="more"><summary>${fold}More options</summary>
      ${!vault ? `<div class="pair">${input('Draft model (Claude)', 'model', r.model)}
        ${select('Tool access', 'tools', {default: 'Use existing permissions', none: 'No tools'}, r.tools)}</div>` : ''}
      ${check('Notify me on success', 'notify', r.notify)}
      ${vault ? input('Alert condition', 'alert.condition', r.alert?.condition) + input('Alert message', 'alert.message', r.alert?.message) : ''}
      ${target ? '<small>Page updates use the vault’s model and permissions. Saved notes need your approval.</small>' : ''}</details>`;
    result.push(step(path, 'Action', kind === 'proposal' ? 'page' : kind, special[kind] || actions[kind],
      data.vaults[a.vault] || a.value || a.text?.slice(0, 60) || '',
      (target ? `<div class="pair">${choose}${target}</div>` : choose) + (kind === 'run' && !gh ? project : '') +
      linear + prompt + more + (r.actions.length > 1 && !locked ? button('Remove action', 'remove', `data-path="${path}"`) : ''), open));
  });
  result.push(`<div class="add-actions"><button data-act="add">${icon('plus')} Add step</button>
    ${meeting || gh ? button('Add filter', 'filter') : ''}${button('Preview', 'preview')}</div>`);
  return result.join('<div class="connector"></div>');
}

function trace(row, r) {
  const ev = row.event;
  const links = (row.links || []).filter(url => /^https:\/\/github\.com\//.test(url))
    .map(url => `<a href="${e(url)}" target="_blank" rel="noopener">${e(url.split('/').pop())}</a>`).join(' ');
  const output = row.output ? `<details class="output" open><summary>${fold}View output</summary><div class="output-text">${e(row.output)}</div></details>` : '';
  return `<div class="trace"><dl><dt>Trigger</dt><dd>${e(ev.calendar || ev.repo || when(r))} ${e(dateText(ev.start))}</dd>
    ${row.reason ? `<dt>Filter</dt><dd>${e(row.reason)}</dd>` : ''}
    <dt>Result</dt><dd>${e(row.result)}</dd>${(row.steps || []).length > 1 ? row.steps.map(s => `<dt>${e(actions[s.type] || special[s.type])}</dt><dd>${e(s.result)}</dd>`).join('') : ''}</dl>
    ${links} ${output}
    ${row.needs && row.id ? button('Dismiss', 'dismiss', `data-event="${e(row.id)}"`) : ''}
    ${row.run ? `<a href="#${e(row.run)}">Open run</a>` : ''}
    ${row.vault ? `<a href="#vaults/${e(row.vault)}">Open vault</a>` : ''}
    ${row.checks || row.classification ? `<a href="#automations/decisions/${e(row.id)}">Inspect evidence</a>` : ''}
    ${row.id && !r.builtin ? `<details class="preview"><summary data-preview="${e(row.id)}">${fold}Preview with this event</summary><p role="status"></p></details>` : ''}</div>`;
}

export function history(r) {
  const rows = r.history || [];
  return `<section class="history" aria-label="Trigger history"><div class="top bar"><h2>Trigger history</h2>
    <fieldset class="filters" aria-label="Filter trigger history">${['all','ran','skipped','failed'].map(key =>
      `<label><input type="radio" name="show" id="automation-${key}" ${checked(key === 'all')}><span>${status[key] || 'All'}</span></label>`).join('')}</fieldset></div>
    <div class="events">${rows.map((row, i) => `<details class="event ${e(row.status)}" data-event="${e(row.id)}" ${i === 0 ? 'open' : ''}>
      <summary class="event-head"><strong>${e(row.event.title || r.title)}</strong><span class="result">${icon(row.status)}${e(status[row.status])}</span>${fold}
      <small>${e(dateText(row.at))} · ${e(row.seconds && row.status === 'ran' ? `Completed in ${row.seconds}s` : row.result)}</small></summary>
      ${trace(row,r)}</details>`).join('') || '<p class="empty">No triggers yet.</p>'}</div></section>`;
}

export function editor(r, data, templateId, open = ['actions.0']) {
  const isNew = !r.id;
  const toggle = `<label class="on"><input type="checkbox" role="switch" data-field="enabled" aria-label="Enabled" ${checked(r.enabled)}><span class="active">On</span><span class="paused">Paused</span></label>`;
  const controls = `<div class="buttons">${toggle}${isNew || r.builtin ? '' : '<button data-act="run">Run now</button>'}
      <button class="primary" data-act="save">${isNew ? 'Create automation' : 'Save changes'}</button></div>`;
  const next = r.nextEvent;
  const timing = next ? `Next run <strong>${e(dateText(next.at))}</strong>${next.start ? ` for <strong>${e(next.title)}</strong>` : ''}` : e(when(r));
  return `<div class="stage editor">${back}<header><div class="top"><h1>${isNew ? 'New automation' : e(r.title)}</h1>
    ${isNew ? `<label>Start with <orc-select aria-label="Start with" data-template>${options(templates, templateId)}</orc-select></label>` : controls}</div>
    <p class="next">${icon('clock')}<span class="scheduled">${timing}</span><span class="pause-text">Paused</span></p></header>
    <div class="workspace"><section><div class="bar top"><h2>Workflow</h2>${!isNew && !r.builtin ? button('Rename', 'rename') : ''}</div>
    <div class="fields" data-name ${isNew ? '' : 'hidden'}>${input('Name', 'title', r.title)}</div>
    ${r.builtin ? `<p>${e(r.actions[0].text)}</p>` : `<div class="flow">${workflow(r,data,open)}</div>`}
    ${!isNew && !r.builtin ? `<details class="manage"><summary>Manage automation</summary>
      <p>Remove this automation and its trigger history?</p>${button('Delete automation', 'delete')}</details>` : ''}</section>
    ${isNew ? `<section><div class="top bar"><h2>Preview</h2></div><p>Check the next match without running any actions.</p>
      <p class="preview-result" role="status"></p>${controls}</section>` : history(r)}</div>
    ${isNew ? '' : '<p class="preview-result" role="status"></p>'}</div>`;
}
