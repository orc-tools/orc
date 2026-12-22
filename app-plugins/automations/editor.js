import { e, back, checked, days, icon, fold, triggers, actions, templates, status, github, special,
  input, select, runEvents, when, dateText, options, watchActions, watchChecks, languages, access } from './rules.js';

const check = (name, key, value) => `<label class="check"><input type="checkbox" data-field="${key}" ${checked(value)}>${e(name)}</label>`;
const button = (label, action, extra = '') => `<button class="link" data-act="${action}" ${extra}>${e(label)}</button>`;
const timing = t => {
  if (t.type === 'lifecycle') return `<fieldset class="run-events"><legend>Run on</legend>
    ${Object.entries(runEvents).map(([key, name]) =>
      `<label class="check"><input type="checkbox" data-run-event="${key}" ${checked(t.events.includes(key))}>${name}</label>`).join('')}
    </fieldset>
    <label>Repositories (optional)<input type="text" data-field="trigger.repos" placeholder="All repositories"
      value="${e(t.repos.join(', '))}" aria-describedby="repo-hint"></label>
    <small id="repo-hint">Separate names or paths with commas.</small>`;
  if (t.type === 'once') return input('Run at', 'trigger.at', t.at, 'datetime-local');
  if (t.type === 'watch') {
    const c = t.check;
    return input('Check every (minutes)', 'trigger.minutes', t.minutes, 'number')
      + select('Until', 'trigger.check.type', watchChecks, c.type)
      + (c.type === 'command'
        ? input('Command', 'trigger.check.command', c.command)
          + '<small>Exit 0 when it has happened and 1 when not yet. Orc runs it on its own, so saving it here approves it.</small>'
        : input('Pull request link', 'trigger.check.url', c.url, 'url')
          + '<small>If it closes without merging, Orc leaves a note and starts nothing.</small>')
      + `<small>${t.until ? `Stops watching ${e(dateText(t.until))}. ` : ''}Then it turns itself off. A watch starts a plan run, leaves a note or reminds you. It never ships, pushes or merges.</small>`;
  }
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

function webhookBody(a, path) {
  const fields = ['repo','title','event','runId','status','phase','timestamp','summary','error','prUrl'];
  return `<label>JSON payload (optional)<textarea rows="5" spellcheck="false" data-field="${path}.payload"
    aria-describedby="payload-hint" placeholder='{"text": "{{repo}} · {{title}} · {{event}}"}'>${e(a.payload)}</textarea></label>
    <small id="payload-hint">Leave blank to send all run details.</small>
    <div class="insert-fields" role="group" aria-label="Insert a field">
      <small>Insert field</small>${fields.map(key => `<button data-act="insert" data-key="${key}">${key}</button>`).join('')}
    </div>`;
}

const testWebhook = `<div class="send-test"><button data-act="test-webhook">Send test webhook</button>
  <small role="status" data-test-result></small></div>`;

function webhookPanel(a) {
  return `<section class="body-panel step">
    <div class="step-head"><h2>Request body</h2><code>application/json</code></div>
    <div class="fields">${webhookBody(a, 'actions.0')}</div>
    <div class="fields sample">
      <div class="top"><h3>Sample request</h3><button data-act="preview">Preview</button></div>
      <div class="preview-result" role="status"></div>
      <small class="preview-hint">Preview uses a sample run without contacting your endpoint.</small>
      ${testWebhook}
    </div>
  </section>`;
}

function webhookFields(a, path, separateBody) {
  const methods = {none: 'None', hmac: 'HMAC-SHA256', bearer: 'Bearer token', header: 'Custom header'};
  return `<label>Endpoint URL<span class="endpoint"><code>POST</code><input type="url" aria-label="Endpoint URL"
      data-field="${path}.url" placeholder="https://example.com/webhook" value="${e(a.url)}"></span></label>
    ${select('Authentication', path + '.auth', methods, a.auth)}
    ${['header', 'hmac'].includes(a.auth) ? input(a.auth === 'hmac' ? 'Signature header (default X-Orc-Signature)' : 'Header name', path + '.header', a.header) : ''}
    ${a.auth !== 'none' ? `<label>Secret<input type="password" autocomplete="new-password" data-field="${path}.secret" placeholder="${a.hasSecret ? '••••••••' : ''}"></label>
    <small>Stored in config.json on this computer. Use HTTPS for remote endpoints.${a.hasSecret ? ' Leave blank to keep it. Re-enter it if you change the URL or authentication.' : ''}</small>` : ''}
    ${separateBody ? '' : webhookBody(a, path) + testWebhook}`;
}

function fixedStep(key, symbol, selector, fields) {
  return `<section class="step fixed-step" data-step="${key}">
    <div class="step-head">${icon(symbol)}${selector}</div>
    <div class="fields">${fields}</div></section>`;
}

function scriptFields(a, path, project) {
  const full = a.access === 'full';
  return `<div class="pair">${select('Language', path + '.language', languages, a.language)}${select('Access', path + '.access', access, a.access)}</div>
    <label>Script<textarea rows="6" class="script" spellcheck="false" data-field="${path}.text">${e(a.text)}</textarea></label>
    ${full ? '' : input('Sites it can reach (optional)', path + '.sites', a.sites.join(', '))}
    <small>${full ? 'Runs as you and can change your files.' : `Can read ${project ? 'this project' : 'your home folder'} but not change it.`} Saving here approves the script.</small>`;
}

// The first line that does something, for the step's one-line summary.
const codeLine = text => text.split('\n').find(line => line.trim() && !line.trim().startsWith('#')) || '';

function workflow(r, data, open, compose) {
  const t = r.trigger, gh = t.type in github, meeting = t.type === 'meeting', watch = t.type === 'watch';
  const vault = r.id?.startsWith('vault:');
  const lifecycle = t.type === 'lifecycle', savedHook = r.id?.startsWith('webhook:');
  const projects = Object.fromEntries(Object.keys(data.projects)
    .filter(path => !gh || data.projects[path]).map(path => [path, data.projects[path] || path]));
  const project = select('Project', 'project', {'': 'Choose a project', ...projects}, r.project);
  const whenField = select('When', 'trigger.type', triggers, t.type, savedHook);
  const result = [compose ? fixedStep('trigger', 'review', whenField, timing(t)) : step('trigger', 'Trigger', meeting ? 'meeting' : lifecycle ? 'review' : gh || watch ? t.type : 'clock',
    triggers[t.type], meeting ? `${t.minutes} minutes before the start` : gh ? data.projects[r.project] : when(r),
    whenField + timing(t)
      + (gh ? project + '<small>Only this project. Orc reads GitHub through Pull requests. Pushes and replies need your permission.</small>' : ''), open)];
  const fields = lifecycle ? {title: 'Run title', repo: 'Repository', phase: 'Phase'} : meeting ? {title: 'Meeting title', guest: 'Guest', calendar: 'Calendar'} : {title: 'Title', author: 'Author', branch: 'Branch'};
  r.filters.forEach((f, i) => {
    const path = 'filters.' + i;
    result.push(step(path, 'Filter', 'filter', f.value === '1:1' && !f.exclude ? 'Only for 1:1s' : fields[f.field],
      `${fields[f.field]} ${f.exclude ? 'excludes' : 'contains'} “${f.value}”`,
      `<div class="pair">${select('Match', path + '.field', fields, f.field)}${input('Text', path + '.value', f.value)}</div>
       ${check('Exclude matches', path + '.exclude', f.exclude)}${button('Remove filter', 'remove', `data-path="${path}"`)}`, open));
  });
  r.actions.forEach((a, i) => {
    const path = 'actions.' + i, kind = a.type, locked = !i && (gh || vault || savedHook);
    const choices = watch ? Object.fromEntries(watchActions.map(key => [key, actions[key]])) : {...actions};
    if (lifecycle) {
      delete choices.run;
      if (!i && (!r.id || savedHook)) choices.webhook = 'Send a webhook';
    }
    const choose = select('Action', path + '.type', kind in special ? special : choices, kind, locked);
    const target = a.vault !== undefined || ['page', 'proposal'].includes(kind)
      ? select('Vault', path + '.vault', {'': 'Choose a vault', ...data.vaults}, a.vault, vault && !i)
      : kind === 'script' ? select('Run in', 'project', {'': 'Home folder', ...projects}, r.project, gh) : '';
    const text = !['webhook','linear','release','models'].includes(kind);
    const linear = kind === 'linear' ? `<div class="pair">${select('Filter by', path + '.scope', {team:'Team', project:'Project'}, a.scope)}
      ${input(a.scope === 'project' ? 'Project name' : 'Team key', path + '.value', a.value)}</div>
      <small>Reads changes since the last successful update, starting with seven days. Save LINEAR_API_KEY in Orc’s Secrets. Updates stay local.</small>` : '';
    const prompt = text ? `<label>${kind in special ? 'Additional instructions' : 'What should Orc do?'}<textarea rows="4" data-field="${path}.text">${e(a.text)}</textarea></label>` : '';
    const more = i ? '' : `<details class="more"><summary>${fold}More options</summary>
      ${!vault && kind !== 'webhook' ? `<div class="pair"><label><span id="automation-model-label">Draft model</span><orc-model-picker data-model floating aria-labelledby="automation-model-label"></orc-model-picker></label>
        ${select('Tool access', 'tools', {default: 'Use existing permissions', none: 'No tools'}, r.tools)}</div>` : ''}
      ${check('Notify me on success', 'notify', r.notify)}
      ${vault ? input('Alert condition', 'alert.condition', r.alert?.condition) + input('Alert message', 'alert.message', r.alert?.message) : ''}
      ${target && kind !== 'script' ? '<small>Page updates use the vault’s model and permissions. Saved notes need your approval.</small>' : ''}</details>`;
    const details = (kind === 'webhook' ? webhookFields(a, path, compose) : kind === 'script' ? scriptFields(a, path, r.project) : linear + prompt) + more +
      (r.actions.length > 1 && !locked ? button('Remove action', 'remove', `data-path="${path}"`) : '');
    if (compose && !i) {
      result.push(fixedStep(path, kind, choose, details));
      return;
    }
    result.push(step(path, 'Action', kind === 'proposal' ? 'page' : kind, special[kind] || choices[kind],
      a.url || data.vaults[a.vault] || a.value || (kind === 'script' ? codeLine(a.text) : a.text)?.slice(0, 60) || '',
      (target ? `<div class="pair">${choose}${target}</div>` : choose) + (kind === 'run' && !gh ? project : '') +
      details, open));
  });
  if (watch && r.otherwise?.length) {
    result.push(step('otherwise', 'If it ends', 'note', 'Leave a note', r.otherwise[0].text.slice(0, 60),
      `<p>If ${t.check.type === 'pr' ? 'the pull request closes without merging, ' : ''}or the watch runs out, Orc leaves this note:</p>
      <div class="output-text">${e(r.otherwise.map(s => s.text).join('\n\n'))}</div>`, open));
  }
  result.push(`<div class="add-actions"><button data-act="add">${icon('plus')} Add step</button>
    ${meeting || gh || lifecycle ? button('Add filter', 'filter') : ''}${!r.id && lifecycle ? '' : button('Preview', 'preview')}</div>`);
  return result.join('<div class="connector"></div>');
}

function trace(row, r) {
  const ev = row.event;
  const links = (row.links || []).filter(url => /^https:\/\/github\.com\//.test(url))
    .map(url => `<a href="${e(url)}" target="_blank" rel="noopener">${e(url.split('/').pop())}</a>`).join(' ');
  const output = row.output ? `<details class="output" open><summary>${fold}View output</summary><div class="output-text">${e(row.output)}</div></details>` : '';
  return `<div class="trace"><dl><dt>Trigger</dt><dd>${e(ev.event ? runEvents[ev.event] + ' · ' + ev.repo : ev.calendar || ev.repo || when(r))} ${e(dateText(ev.start))}</dd>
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
  const controls = `<div class="buttons">${toggle}${isNew || r.builtin || r.trigger.type === 'lifecycle' ? '' : '<button data-act="run">Run now</button>'}
      <button class="primary" data-act="save">${isNew ? 'Create automation' : 'Save changes'}</button></div>`;
  const choices = templateId === 'described' ? {described: 'Your description', ...templates} : templates;
  const start = `<label>Start with <orc-select aria-label="Start with" data-template>${options(choices, templateId)}</orc-select></label>`;
  if (isNew && r.actions[0].type === 'webhook') {
    return `<div class="stage editor compose">${back}
      <header class="top"><h1>New automation</h1>${controls}</header>
      <div class="fields identity">${start}${input('Name', 'title', r.title)}</div>
      <div class="workspace">
        <section class="flow" aria-label="Workflow">${workflow(r,data,open,true)}</section>
        ${webhookPanel(r.actions[0])}
      </div></div>`;
  }
  const next = r.nextEvent;
  const timing = next ? `${r.trigger.type === 'watch' ? 'Next check' : 'Next run'} <strong>${e(dateText(next.at))}</strong>${next.start ? ` for <strong>${e(next.title)}</strong>` : ''}` : e(when(r));
  return `<div class="stage editor">${back}<header><div class="top"><h1>${isNew ? 'New automation' : e(r.title)}</h1>
    ${isNew ? start : controls}</div>
    <p class="next">${icon('clock')}<span class="scheduled">${timing}</span><span class="pause-text">Paused</span></p></header>
    <div class="workspace"><section><div class="bar top"><h2>Workflow</h2>${!isNew && !r.builtin ? button('Rename', 'rename') : ''}</div>
    <div class="fields" data-name ${isNew ? '' : 'hidden'}>${input('Name', 'title', r.title)}</div>
    ${r.builtin ? `<p>${e(r.actions[0].text)}</p>` : `<div class="flow">${workflow(r,data,open)}</div>`}
    ${!isNew && !r.builtin ? `<details class="manage"><summary>Manage automation</summary>
      <p>Remove this automation and its trigger history?</p>${button('Delete automation', 'delete')}</details>` : ''}</section>
    ${isNew ? `<section><div class="top bar"><h2>Preview</h2></div><p>${r.trigger.type === 'lifecycle' ? 'Preview with a sample run. No actions will run.' : 'Check the next match without running any actions.'}</p>
      ${r.trigger.type === 'lifecycle' ? '<button data-act="preview">Preview</button>' : ''}
      <div class="preview-result" role="status"></div>${controls}</section>` : history(r)}</div>
    ${isNew ? '' : '<div class="preview-result" role="status"></div>'}</div>`;
}
