// A run that failed: what went wrong in words, what somebody can do about it, and doing it.
import { announce } from '/js/core.js';
import { diffHtml } from './decisions.js';
import { dateText, e, fold, icon, isFixed, runEvents } from './rules.js';

export const pending = h => h.needs && !h.stale;
export const failed = h => Boolean(h.id) && h.status === 'failed' && pending(h);
export const trying = h => h?.status === 'running' && Boolean(h.retryOf);
// fixes.py counts two failures as alike the same way.
const cause = h => h.result + '\n' + (h.steps?.at(-1)?.name || '');
const alike = (r, h) => r.history.filter(row => failed(row) && cause(row) === cause(h));
// What Orc suggested for one failure answers a newer one with the same cause too.
export const fixFor = (fix, r, h) => fix && alike(r, h).some(row => row.id === fix.event) ? fix : null;

function webhookTrouble(result, {url, auth}) {
  let host = 'The service';
  try { host = new URL(url).host; } catch { /* It says “The service”. */ }
  const code = Number(result.match(/^HTTP (\d+)$/)?.[1]), said = `${host} answered HTTP ${code}`;
  if (code === 401 || code === 403) return {what:'The webhook’s key was refused', act:'edit', label:'Check the secret',
    why:auth === 'none' ? `${said}. It may want a secret, and this webhook sends none.` : `${said}, so it didn’t accept the secret Orc sent.`};
  if (code === 404 || code === 410 || code >= 300 && code < 400) return {what:'The webhook’s address didn’t work', act:'edit', label:'Check the address',
    why:`${said}, so it takes no webhooks at this address.`};
  if (code === 429) return {what:'The webhook was sent too often', act:'retry', why:`${said}, which means it wants Orc to wait before the next one.`};
  if (code >= 500) return {what:'The service had a problem', act:'retry', why:`${said}. The problem is on its side, so another try later may work.`};
  if (code) return {what:'The webhook was refused', act:'fix', why:`${said}, which usually means the message isn’t in the shape it expects.`};
  if (['Connection failed', 'Request timed out'].includes(result)) return {what:'The service couldn’t be reached', act:'retry',
    why:`${host} ${result === 'Connection failed' ? 'refused the connection or is offline' : 'took too long to answer'}. Check the address if another try fails too.`};
  return null;
}

// `act` is what helps most: `fix` a change Orc works out, `retry` another try, `edit` something only the person knows.
export function trouble(h, r) {
  const step = h.steps?.at(-1), {result} = h;
  const known = step?.type === 'webhook' && webhookTrouble(result, r.actions[0]);
  if (known) return known;
  if (/^Orc stopped during this run/.test(result)) return {what:'Orc stopped partway through', act:'retry', why:result};
  if (!step) return {what:'Orc couldn’t check', act:'edit', label:'Check what it watches', why:result};
  if (isFixed(r) || step.name === 'If it ends') return {what:`${step.name} failed`, act:'retry', why:result};
  return {what:step.name ? `${step.name} failed` : 'A step failed', act:'fix', why:result};
}

// Off because it is done, not because somebody paused it.
const over = r => r.finished || r.trigger.type === 'once';
const button = (label, act, r, h, look = 'secondary', extra = '') =>
  `<button class="${look}" data-act="${act}" data-rule="${e(r.id)}" data-event="${e(h.id)}" ${extra}>${e(label)}</button>`;
const waiting = words => `<button class="primary" data-at-work aria-disabled="true"><span class="status-spinner" aria-hidden="true"></span>${words}</button>`;
export const dismissButton = (r, h, count = 1) => button(count > 1 ? `Dismiss all ${count}` : 'Dismiss', 'dismiss-alike', r, h, 'link');

const FIELDS = {payload:'What Orc sends', text:'Instructions', sites:'Sites it can reach', parts:'Words and buttons', title:'Title'};
const fieldName = (field, step) => field === 'text' && step.type === 'script' ? 'Script' : FIELDS[field] || field[0].toUpperCase() + field.slice(1);

function suggestion(fix) {
  if (!fix?.reply) return fix?.error ? `<p class="failed">${e(fix.error)}</p>` : '';
  return `<div class="suggestion"><h4>${fix.changes.length ? 'Suggested change' : 'What to check'}</h4><p>${e(fix.reply)}</p>
    ${fix.changes.map(({field, diff}) => `<h5>${e(fieldName(field, fix.step))}</h5>${diffHtml(diff)}`).join('')}
    ${fix.step?.type === 'script' ? '<small>Saving approves this script to run on its own.</small>' : ''}</div>`;
}

// What started the run. An automation on a timer has only its own name to give.
const about = (h, r) => [h.event.event ? `${runEvents[h.event.event]}: ${h.event.title}` : h.event.title !== r.title && h.event.title, dateText(h.at)].filter(Boolean).join(' · ');

export function failure(r, h, {edit, view, fix}) {
  const {what, why, act, label} = trouble(h, r), same = alike(r, h).length, ready = fix?.changes?.length;
  // A script's own output, or what a service said when it refused. The run's own output can be an earlier step's.
  const {type, output} = h.steps?.at(-1) || {}, said = type === 'webhook' ? 'What it answered' : 'What it printed';
  const context = [same > 1 && `${same} runs failed this way.`, !r.enabled && !over(r) && 'It’s paused, so it won’t run by itself.'].filter(Boolean).join(' ');
  const change = `<a class="${act === 'edit' || fix?.reply && !ready ? 'primary' : 'secondary'}" href="${edit}">${e(ready ? 'Edit it myself' : act === 'edit' ? label : 'Edit automation')}</a>`;
  const again = look => button('Try again', 'retry', r, h, look);
  const buttons = fix?.busy ? waiting(fix.busy)
    : ready ? change + button('Save and try again', 'apply-fix', r, h, 'primary')
    : fix?.reply || act === 'edit' ? again() + change
    : act === 'retry' ? again('primary')
    : again() + button('Fix it', 'fix', r, h, 'primary');
  const hint = fix?.busy || fix?.reply ? '' : act === 'fix' ? 'Fix it has Claude work out a change to this step. You see it before anything is saved.'
    : act === 'edit' ? 'Save your change, then come back here and try again.' : '';
  return `<div class="evidence trouble"><div class="space"><div><h3>${e(what)}</h3><small>${e(about(h, r))}</small></div>
      <span class="tag needs"><i class="dot"></i>Needs you</span></div>
      <p>${e(why)}</p>${context ? `<p>${context}</p>` : ''}
      ${output ? `<details data-said="${e(h.id)}"><summary>${fold}${said}</summary><pre>${e(output)}</pre></details>` : ''}
      ${suggestion(fix)}${hint ? `<p class="hint">${hint}</p>` : ''}</div>
    <footer><div class="asides">${ready ? button('Not now', 'drop-fix', r, h, 'link') : dismissButton(r, h, same)}<a href="${view}">View this run</a></div>
      <div class="acts">${buttons}</div></footer>`;
}

export const tryingAgain = (r, h, view) => `<div class="evidence trouble"><h3>Trying it again</h3><small>${e(about(h, r))}</small></div>
  <footer><div class="asides"><a href="${view}">View this run</a></div><div class="acts">${waiting('Trying…')}</div></footer>`;

export const worked = (r, h, view) => `<div class="evidence trouble"><h3><span class="good">${icon('ran')}</span> It worked this time</h3><small>${e(about(h, r))}</small>
    <p>${e(h.result)}${r.enabled || over(r) ? '' : '. It’s still paused, so turn it on when you’re ready.'}</p></div>
  <footer><div class="asides"><a href="${view}">View this run</a></div>
    ${r.enabled || over(r) ? '' : `<div class="acts">${button('Turn on', 'turn-on', r, h, 'primary')}</div>`}</footer>`;

// Does what those buttons say. `fixes` holds what Orc suggested for each automation until it is saved or put away.
// `stay` keeps the automation in view, so how it went shows where the button was.
export function repairs({api, load, draw, message, data, fixes, stay}) {
  const tried = new Map();
  const show = (id, fix) => { if (fix) fixes.set(id, fix); else fixes.delete(id); draw(); };
  const retry = async (id, event) => {
    const {event:run} = await api('retry', {id, event});
    tried.set(run, id);
  };
  const acts = {
    async fix(id, event) {
      const asked = {event, busy:'Working out a fix…'};
      show(id, asked);
      const answer = await api('fix', {id, event}).catch(err => ({error:err.message}));
      if (fixes.get(id) !== asked) return;
      show(id, {event, ...answer});
      announce(answer.error || answer.reply);
    },
    async 'apply-fix'(id, event) {
      const fix = fixes.get(id), {history:ignored, ...rule} = data().rules.find(row => row.id === id);
      if (JSON.stringify(rule.actions[fix.index]) !== JSON.stringify(fix.was)) {
        show(id, {event, error:'This automation has changed since. Press Fix it again.'});
        return;
      }
      show(id, {...fix, busy:'Saving…'});
      try { await api('save', {id, rule:{...rule, actions:rule.actions.map((step, i) => i === fix.index ? fix.step : step)}}); } catch (err) {
        show(id, fix);
        throw err;
      }
      fixes.delete(id);
      try { await retry(id, event); } finally { await load(); }
    },
    async retry(id, event) { fixes.delete(id); await retry(id, event); await load(); },
    async 'dismiss-alike'(id, event) { fixes.delete(id); await api('dismiss', {id, event, alike:true}); await load(); },
    async 'turn-on'(id) { await api('toggle', {id, enabled:true}); await load(); announce('Turned on'); },
    'drop-fix': id => show(id),
  };
  const busy = new Map();
  return {
    // True when the press was one of these.
    press(el) {
      const {act, rule, event} = el.dataset;
      if (!Object.hasOwn(acts, act)) return false;
      // A failure can be dismissed while its fix is still being worked out.
      if (busy.has(rule) && !(busy.get(rule).act === 'fix' && act === 'dismiss-alike')) return true;
      stay(rule);
      const pressed = {act};
      busy.set(rule, pressed);
      Promise.resolve(acts[act](rule, event)).catch(err => message(err.message)).finally(() => { if (busy.get(rule) === pressed) busy.delete(rule); });
      return true;
    },
    // Says how another try went, once it has ended.
    heard() {
      for (const [run, id] of tried) {
        const rule = data().rules.find(row => row.id === id), h = rule?.history.find(row => row.id === run);
        if (h?.status === 'running') continue;
        tried.delete(run);
        if (h) announce(h.status === 'failed' ? `It failed again. ${trouble(h, rule).what}` : h.status === 'ran' ? 'It worked this time' : h.result);
      }
    },
    going: () => tried.size > 0,
    // Whether a button leads on to what takes its place: it was just pressed, or shows that a press is still at work.
    // After a dismissal nothing does, as what comes up next is another failure.
    follows: ({dataset:{act, rule, atWork}}) => atWork !== undefined || Boolean(act) && act !== 'dismiss-alike' && busy.get(rule)?.act === act,
  };
}
