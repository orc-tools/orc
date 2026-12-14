// The same live report appears above a plan's steps and in a parent build's Chat.
import { esc } from './dom-text.js';
import { runs } from './core.js';

const views = new WeakMap();
const time = value => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const code = value => `<code>${esc(value || 'Unavailable')}</code>`;
const inline = value => esc(value).replace(/\x60([^\x60\n]+)\x60/g, '<code>$1</code>');
const details = (key, label, body) => `<details data-stack-fold="${esc(key)}"><summary>${label}</summary><div class="stack-details">${body}</div></details>`;

function commits(report, current, options) {
  const rows = report.children;
  const title = rows.slice(0, 2).map(child =>
    `${esc(child.label)} ${code(child.head?.slice(0, 7))}`).join(' <span>·</span> ') + (rows.length > 2 ? ` +${rows.length - 2}` : '');
  const bases = report.bases.map(row => `<p>${row.project ? esc(row.project) + ' · ' : ''}Base on ${esc(row.branch || 'unknown')} ${code(row.head)}</p>`).join('');
  const entries = rows.map(row => {
    const latest = current.children.find(c => c.id === row.id);
    const dependencies = row.depends.map(id => rows.find(c => c.id === id)?.label || id);
    const extra = [row.paths?.join('\n'), latest?.summary || row.summary, latest?.decisions || row.decisions].filter(Boolean).join('\n');
    return `<div><a href="#${encodeURIComponent(row.id)}">${row.step ? row.step + '. ' : ''}${esc(row.title)}</a>
      · ${esc(row.project)} · ${esc(latest?.phase || row.phase || row.status || 'Waiting')}${code(row.head)}
      ${latest && latest.head !== row.head ? 'Now ' + code(latest.head) : ''}
      ${dependencies.length ? `<p>Depends on ${esc(dependencies.join(', '))}</p>` : ''}
      ${extra ? details(row.id, 'Changes and decisions', `<pre>${esc(extra)}</pre>`) : ''}</div>`;
  }).join('');
  const waiting = report.pending.map(n => `<p>Step ${n} has no build yet.</p>`).join('');
  return details('commits', title || 'Checked commits', bases + entries + waiting + options);
}

function tests(report) {
  return report.tests.map(t => `<div><strong>${esc(t.name)}</strong> · ${t.project ? esc(t.project) + ' · ' : ''}${esc(t.kind)} · ${t.unavailable ? 'Unavailable' : t.code ? 'Failed' : 'Passed'}
    ${code(t.command)}${t.individual?.length ? esc(t.individual.join(' · ')) : ''}${t.detail ? `<pre>${esc(t.detail)}</pre>` : ''}</div>`).join('');
}

function finding(item, report, inactive) {
  const target = report.children.find(child => child.id === item.target);
  const affected = report.children.filter(c => item.children.includes(c.id)).map(c => c.label).join(', ');
  const who = target?.step ? `step ${target.step}` : target?.title;
  const proof = `<p>${esc(affected)}</p>${item.proof ? `<pre>${esc(item.proof)}</pre>` : ''}`;
  const send = item.sent ? '<p role="status">Sent to ' + esc(who) + '</p>' : !target
    ? '<p>No open child can receive this finding.</p>'
    : inactive ? '<p>Check the latest changes before sending.</p>'
    : `<details data-stack-fold="send-${esc(item.id)}">
        <summary class="stack-preview">Send to ${esc(who)}…</summary>
        <div class="stack-details"><strong>To ${esc(target.label)}${target.step ? ' · ' + esc(target.title) : ''}</strong>
          <p>${inline(item.fix)}</p>
          ${item.note ? details('note-' + item.id, 'Full message', `<pre>${esc(item.note)}</pre>`) : '<p>The note includes the commits, evidence and a link to this finding.</p>'}
          <div><orc-button variant="ghost" size="compact" data-stack-send="${esc(item.id)}">Send finding</orc-button></div>
        </div></details>`;
  return `<section class="stack-issue" data-finding="${esc(item.id)}"><h3>${esc(item.title)}</h3><p>${inline(item.detail)}</p>
    ${!target || inactive ? `<p>${inline(item.fix)}</p>` : ''}
    <div class="stack-actions">${send}${details('proof-' + item.id, item.kind === 'test' ? 'Test details' : 'Evidence',
      proof + (item.kind === 'test' ? tests(report) : ''))}</div></section>`;
}

function summary(data, options) {
  const { report, stale, running, current } = data;
  const status = running ? 'Checking stack…' : data.pending ? 'Check scheduled' : '';
  if (!report) return `<div class="stack-result"><p role="status">${status || 'No checks yet.'}</p>
    <p>Checks run selected tests in a sandbox. Claude reviews the plan and changes for unresolved risks.</p></div>`;
  const passed = report.tests.filter(t => !t.code).length;
  const failed = report.tests.filter(t => t.code && !t.unavailable).length;
  const label = stale ? 'Stale' : failed ? `${failed} failed` : report.blocked.length ? 'Incomplete'
    : report.findings.length ? `${report.findings.length} at risk` : 'Passed';
  const tone = stale || (!failed && (report.blocked.length || report.findings.length)) ? 'warn' : failed ? 'fail' : 'pass';
  const showTests = report.tests.length && !report.findings.some(item => item.kind === 'test');
  return `<div class="stack-result">
    <div class="stack-row" role="status"><span class="stack-state" data-tone="${tone}">${label}</span>
      <span>${report.tests.length ? passed + ' passed · ' : ''}Checked at <time title="${esc(new Date(report.at).toLocaleString())}">${time(report.at)}</time></span></div>
    ${stale ? `<p class="stack-warning">Stale since ${esc(new Date(stale.since).toLocaleString())}. ${esc(stale.reason)}</p>` : ''}
    ${status ? `<p role="status">${status}</p>` : ''}
    ${commits(report, current, report.blocked.length ? '' : options)}
    ${showTests ? details('tests', 'Test details', tests(report)) : ''}
    ${report.blocked.map(message => `<p class="stack-warning">${esc(message)}</p>`).join('')}
    </div>${report.findings.map(item => finding(item, report, running || stale || data.error)).join('')}`;
}

function controls(data) {
  const toggle = (key, label) => `<orc-switch data-stack-option="${key}" label="${label}" ${data[key] ? 'checked' : ''}></orc-switch>`;
  const available = data.options || [];
  const choose = available.map(t => `<div><orc-switch data-stack-option="approve" data-test-key="${esc(t.id)}"
      label="${esc(t.repo + ' · ' + t.kind)}" ${t.approved ? 'checked' : ''} ${t.configured ? 'disabled' : ''}></orc-switch>
      ${code(t.command)}</div>`).join('');
  const setup = !available.length ? '<p>Record a test with orc-check or add project scripts named Stack tests and Stack e2e.</p>' : '';
  const options = !data.report || choose || data.report.blocked.length
    ? details('options', 'Test commands', '<p>Enable only trusted commands for this parent. Named stack scripts come from the project.</p>' + choose + setup) : '';
  return `<div class="stack-heading stack-row"><h2>Stack health</h2>
    <orc-button size="compact" variant="ghost" data-stack-check ${data.running || !data.eligible ? 'disabled' : ''}>${data.running ? 'Checking…' : 'Check stack now'}</orc-button></div>
    <div class="stack-row stack-options">${toggle('automatic', 'Automatic checks')}${toggle('alerts', 'Alerts')}</div>
    ${data.eligible ? summary(data, options) : '<p>Waiting for two child builds.</p>'}${!data.report || data.report.blocked.length ? options : ''}`;
}

function mount(host, id) {
  const requests = [];
  let state, timer, loading = false, stopped = false, previous = '', error = '';
  let reveal = new URLSearchParams(location.hash.split('?')[1]).get('stackFinding');
  const url = '/api/runs/' + encodeURIComponent(id) + '/stack-health';
  function paint() {
    if (stopped) return;
    const html = (state?.available ? controls(state) : '') + (error || state?.error
      ? `<p role="alert">${esc(error || state.error)} <button type="button" data-stack-retry>Retry</button></p>` : '');
    if (previous === html) return;
    const active = document.activeElement;
    const focusKey = element => element?.dataset.testKey || element?.dataset.stackOption || element?.dataset.stackSend
      || element?.closest('[data-stack-fold]')?.dataset.stackFold || element?.tagName;
    const focused = host.contains(active) ? focusKey(active) : null;
    const open = new Set([...host.querySelectorAll('details[open]')].map(d => d.dataset.stackFold));
    previous = html;
    host.innerHTML = html;
    host.hidden = !html;
    host.querySelectorAll('details').forEach(d => { d.open = open.has(d.dataset.stackFold); });
    if (focused) {
      const controls = [...host.querySelectorAll('orc-button, orc-switch, summary, button')];
      (controls.find(c => focusKey(c) === focused) || controls[0])?.focus({ preventScroll: true });
    }
    const line = host.parentElement?.querySelector('[data-stack-summary]');
    if (line) {
      line.parentElement.hidden = !html;
      line.textContent = 'Stack health · ' + (state?.running ? 'Checking…' : host.querySelector('.stack-state')?.textContent || (error ? 'Unavailable' : 'Check stack now'));
    }
    if (reveal && html) {
      if (line) line.parentElement.open = true;
      const selected = [...host.querySelectorAll('[data-finding]')].find(el => el.dataset.finding === reveal);
      (selected || host).scrollIntoView({ block: 'nearest' });
      reveal = null;
    }
  }
  async function load(action) {
    if (stopped) return;
    if (loading) {
      if (action) requests.push(action);
      return;
    }
    clearTimeout(timer);
    loading = true;
    try {
      const response = await fetch(url, { cache: 'no-store', ...(action ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action),
      } : {}) });
      if (!action && (response.status === 403 || response.status === 404)) {
        state = null;
        stopped = true;
        return;
      }
      const next = await response.json();
      if (!response.ok) throw new Error(next.error || 'Could not update the stack.');
      state = next;
      error = '';
    } catch (failure) {
      error = failure.message;
      previous = '';
    } finally {
      loading = false;
      paint();
      if (requests.length) load(requests.shift());
      else if (!stopped) timer = setTimeout(() => {
        if (host.isConnected) load();
        else stop();
      }, state?.running || state?.pending ? 1500 : 6000);
    }
  }
  function onChange(event) {
    const el = event.target.closest('[data-stack-option]');
    if (el) load({ action: el.dataset.stackOption, enabled: el.checked, id: el.dataset.testKey });
  }
  function onClick(event) {
    const el = event.target.closest('[data-stack-check], [data-stack-send], [data-stack-retry]');
    if (!el) return;
    if (el.hasAttribute('data-stack-retry')) { error = ''; load(state?.error ? { action: 'check' } : null); }
    else load(el.dataset.stackSend ? { action: 'send', key: state.report.key, id: el.dataset.stackSend } : { action: 'check' });
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
    host.removeEventListener('change', onChange);
    host.removeEventListener('click', onClick);
    views.delete(host);
  }
  host.addEventListener('click', onClick);
  host.addEventListener('change', onChange);
  load();
  return { stop };
}

export function syncStack(host, run) {
  if (!host) return;
  const children = new Set((run.meta?.relationshipChildren || []).map(row => row.childRunId).filter(Boolean));
  if (children.size < 2) {
    for (const row of runs) {
      if (row.meta?.openedByRun === run.id) children.add(row.id);
      if (children.size >= 2) break;
    }
  }
  if (run.meta?.remote || children.size < 2) {
    views.get(host)?.stop();
    host.hidden = true;
    const summary = host.parentElement?.querySelector('[data-stack-summary]');
    if (summary) summary.parentElement.hidden = true;
  } else if (!views.has(host)) views.set(host, mount(host, run.id));
}
