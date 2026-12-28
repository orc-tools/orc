// Settings the builder borrows for one block, and an automation's past runs.
import { e, checked, days, icon, fold, actions, templates, status, special, input, select, runEvents, runKey, stateOf, when, dateText, options,
  watchChecks, languages, access } from './rules.js';
import { postCard, sentNotice } from './output.js';

const button = (label, action, extra = '') => `<button class="link" data-act="${action}" ${extra}>${e(label)}</button>`;
export const timing = t => {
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
  if (t.type === 'meeting') return input('Minutes before start', 'trigger.minutes', t.minutes, 'number');
  const chosen = `<div class="days">${days.map(d => `<label class="check"><input type="checkbox" data-day="${d}" ${checked(t.days?.includes(d))}>${d[0].toUpperCase() + d.slice(1)}</label>`).join('')}</div>`;
  if (t.type === 'every') return input('Every (minutes)', 'trigger.minutes', t.minutes, 'number')
    + `<label class="check"><input type="checkbox" data-hours ${checked(t.from)}>Only on some days, between two times</label>${t.from ? `${chosen}
      <div class="pair">${input('From', 'trigger.from', t.from, 'time')}${input('Until', 'trigger.to', t.to, 'time')}</div>` : ''}`;
  if (t.type !== 'days') return '';
  return `${chosen}
    ${input('Local times, separated by commas', 'trigger.times', t.times.join(', '))}
    ${input('Repeat every (weeks)', 'trigger.everyWeeks', t.everyWeeks || 1, 'number')}`;
};

// A webhook is one block: where it goes, what it says and a try of each.
export function webhookFields(a, path) {
  const methods = {none: 'None', hmac: 'HMAC-SHA256', bearer: 'Bearer token', header: 'Custom header'};
  const keys = ['repo','title','event','runId','status','phase','timestamp','summary','error','prUrl'];
  return `<label>Endpoint URL<span class="endpoint"><code>POST</code><input type="url" aria-label="Endpoint URL"
      data-field="${path}.url" placeholder="https://example.com/webhook" value="${e(a.url)}"></span></label>
    ${select('Authentication', path + '.auth', methods, a.auth)}
    ${['header', 'hmac'].includes(a.auth) ? input(a.auth === 'hmac' ? 'Signature header (default X-Orc-Signature)' : 'Header name', path + '.header', a.header) : ''}
    ${a.auth !== 'none' ? `<label>Secret<input type="password" autocomplete="new-password" data-field="${path}.secret" placeholder="${a.hasSecret ? '••••••••' : ''}"></label>
    <small>Stored in config.json on this computer. Use HTTPS for remote endpoints.${a.hasSecret ? ' Leave blank to keep it. Re-enter it if you change the URL or authentication.' : ''}</small>` : ''}
    <label>JSON payload (optional)<textarea rows="5" class="payload" spellcheck="false" data-field="${path}.payload"
      aria-describedby="payload-hint" placeholder='{"text": "{{repo}} · {{title}} · {{event}}"}'>${e(a.payload)}</textarea></label>
    <small id="payload-hint">Leave blank to send all run details.</small>
    <div class="give" role="group" aria-label="Insert a field"><small>Insert</small>${keys.map(key => `<button data-act="insert" data-key="${key}">${key}</button>`).join('')}</div>
    <div class="try sample"><button data-act="preview">Preview</button><button data-act="test-webhook">Send test webhook</button>
      <small role="status" data-test-result></small>
      <div class="preview-result" role="status"></div>
      <small class="preview-hint">Preview uses a sample run without contacting your endpoint.</small></div>`;
}

export function scriptFields(a, path, project) {
  const full = a.access === 'full';
  return `<div class="pair">${select('Language', path + '.language', languages, a.language)}${select('Access', path + '.access', access, a.access)}</div>
    <label>Script<textarea rows="6" class="script" spellcheck="false" data-field="${path}.text">${e(a.text)}</textarea></label>
    ${full ? '' : input('Sites it can reach (optional)', path + '.sites', a.sites.join(', '))}
    <small>${full ? 'Runs as you and can change your files.' : `Can read ${project ? 'this project' : 'your home folder'} but not change it.`} Saving here approves the script.</small>`;
}

// One past run. Its notification or post is drawn as it was sent, with its buttons still working.
export function trace(row, r) {
  const ev = row.event, steps = row.steps || [];
  const links = (row.links || []).filter(url => /^https:\/\/github\.com\//.test(url))
    .map(url => `<a href="${e(url)}" target="_blank" rel="noopener">${e(url.split('/').pop())}</a>`).join(' ');
  // The answer of an agent that was pressed is on its card.
  const output = row.output && !steps.some(step => step.post && step.output) ? `<details class="output" open><summary>${fold}View output</summary><div class="output-text">${e(row.output)}</div></details>` : '';
  const sent = steps.map((step, i) => step.post ? postCard(row, step) : step.sent ? sentNotice(step.sent, row.id + '/' + i) : '').join('');
  const dismiss = row.needs && row.id && row.status !== 'held' ? button('Dismiss', 'dismiss', `data-event="${e(row.id)}"`) : '';
  // The alert for what one look left says all there is to know.
  if (row.left) return `<div class="trace"><div class="sent">${sent}</div>${dismiss}</div>`;
  return `<div class="trace"><dl><dt>Trigger</dt><dd>${e(ev.event ? runEvents[ev.event] + ' · ' + ev.repo : ev.calendar || ev.repo || when(r))} ${e(dateText(ev.start))}</dd>
    ${row.reason ? `<dt>Filter</dt><dd>${e(row.reason)}</dd>` : ''}
    <dt>Result</dt><dd>${e(row.result)}</dd>${steps.length > 1 ? steps.map(s => `<dt>${e(s.name || actions[s.type] || special[s.type])}</dt><dd>${e(s.result)}</dd>`).join('') : ''}</dl>
    ${sent ? `<div class="sent">${sent}</div>` : ''}
    ${links} ${output}
    ${dismiss}
    ${row.run ? `<a href="#${e(row.run)}">Open run</a>` : ''}
    ${row.vault ? `<a href="#vaults/${e(row.vault)}">Open vault</a>` : ''}
    ${row.checks || row.classification ? `<a href="#automations/decisions/${e(row.id)}">Inspect evidence</a>` : ''}
    ${row.id && !r.campaign ? `<details class="preview"><summary data-preview="${e(row.id)}">${fold}Preview with this event</summary><p role="status"></p></details>` : ''}</div>`;
}

export function history(r, open) {
  const rows = r.history || [], first = rows.some(row => runKey(row) === open) ? open : runKey(rows[0]);
  return `<section class="history" aria-label="All runs"><div class="top bar"><h2>All runs</h2>
    <fieldset class="filters" aria-label="Filter runs">${['all','held','ran','skipped','failed'].map(key =>
      `<label><input type="radio" name="show" id="automation-${key}" ${checked(key === 'all')}><span>${status[key] || 'All'}</span></label>`).join('')}</fieldset></div>
    <div class="events">${rows.map(row => `<details class="event ${e(stateOf(row))}" data-event="${e(runKey(row))}" ${runKey(row) === first ? 'open' : ''}>
      <summary class="event-head"><strong>${e(row.event.title || r.title)}</strong><span class="result ${e(stateOf(row))}">${stateOf(row) === 'held' ? '<i class="dot"></i>' : icon(row.status)}${e(status[stateOf(row)])}</span>${fold}
      <small>${e([dateText(row.at), row.seconds && row.status === 'ran' ? `Completed in ${row.seconds}s` : row.result !== row.event.title && row.result].filter(Boolean).join(' · '))}</small></summary>
      ${trace(row,r)}</details>`).join('') || '<p class="empty">No runs yet.</p>'}</div></section>`;
}

export const startWith = templateId => `<label>Start with <orc-select aria-label="Start with" data-template>${options(templateId === 'described' ? {described: 'Your description', ...templates} : templates, templateId)}</orc-select></label>`;
