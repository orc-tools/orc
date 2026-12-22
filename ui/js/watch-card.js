// A watch this run set (Automations, `orc-watch`): its card in Chat, where it
// was set. It says what is watched, what happens then and how the last check
// went, and turns the watch off or on. Turning on a command watch here
// approves its command, as on the Automations page.

// Imports nothing that needs a browser, so tests load it in Node.
import { esc } from './dom-text.js';

const STEPS = { run: 'Start a plan run', note: 'Leave a note', remind: 'Notify you' };

// A notification someone laid out has a header, lines and buttons in place of
// `text`. A field such as {{What it saw}} has no words until the watch ends.
function says(step) {
  if (!step.parts) return step.text || '';
  const words = [step.title, ...step.parts.filter(part => part.type !== 'button').map(part => part.text)];
  const buttons = step.parts.filter(part => part.type === 'button').map(part => part.label);
  return [...words, buttons.length && `Buttons: ${buttons.join(', ')}`].filter(Boolean).join('\n')
    .replace(/{{\s*([^{}]+?)\s*}}/g, '[$1]');
}

function target(check = {}) {
  if (check.type === 'command') return 'the command';
  return check.repo ? `${check.repo}#${check.number}` : 'the pull request';
}

const every = minutes => minutes % 1440 === 0 ? (minutes === 1440 ? 'day' : `${minutes / 1440} days`)
  : minutes % 60 === 0 ? (minutes === 60 ? 'hour' : `${minutes / 60} hours`) : `${minutes} minutes`;

function clock(at) {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return '';
  const day = date.toDateString() === new Date().toDateString() ? ''
    : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ', ';
  return day + date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function steps(list, project) {
  return list.map(step => {
    const text = says(step), where = step.type === 'run' && project ? ` in ${project.split('/').pop()}` : '';
    return `<span class="chat-watch-step"><strong>${esc((STEPS[step.type] || step.type) + where)}</strong>`
      + `${text ? `<span class="chat-watch-text">${esc(text)}</span>` : ''}</span>`;
  }).join('');
}

// tone and title: running while it checks, deployed once it happened,
// queued while paused, waiting for approval or ended without it happening.
function state(watch) {
  const check = watch.trigger.check || {};
  const name = target(check);
  if (watch.finished?.state === 'met') return { tone: 'deployed', title: watch.finished.result || `${name} happened` };
  if (watch.finished) return { tone: 'queued', title: `Stopped watching ${name}` };
  if (!watch.enabled && check.type === 'command' && !check.approved) {
    return { tone: 'queued', title: 'Watch waiting for your approval', approve: true };
  }
  if (!watch.enabled) return { tone: 'queued', title: `Watch on ${name} paused` };
  return { tone: 'running', title: `Watching ${name}` };
}

export function watchRowHtml(watch) {
  const t = watch.trigger;
  const check = t.check || {};
  const { tone, title, approve } = state(watch);
  const at = new Date(watch.at);
  // Chat rewords data-stamp times ("2 minutes ago") as they age.
  const meta = Number.isNaN(at.getTime()) ? []
    : [`<time class="chat-deploy-when" datetime="${at.toISOString()}" data-stamp>${esc(clock(watch.at))}</time>`];
  const schedule = [`Every ${every(t.minutes)} until ${check.type === 'command' ? 'the command succeeds' : `${target(check)} merges`}`,
    watch.enabled && watch.next && `next check ${clock(watch.next)}`,
    !watch.finished && t.until && `stops ${clock(t.until)}`].filter(Boolean).join(' · ');
  const last = watch.last && !(watch.finished && watch.last.status === 'ran')
    ? `<p class="chat-deploy-note">${watch.last.status === 'failed' ? 'Last check failed' : 'Last check'} ${esc(clock(watch.last.at))}: ${esc(watch.last.result || '')}</p>` : '';
  const ended = watch.finished && watch.finished.state !== 'met' ? `<p class="chat-deploy-note">${esc(watch.finished.result || '')}</p>` : '';
  const toggle = watch.finished ? '' : `<button type="button" class="chat-action${approve ? ' is-primary' : ''}" data-chat-action="watch-toggle" data-watch="${esc(watch.id)}" data-enabled="${watch.enabled ? 'false' : 'true'}" data-focus-key="watch:${esc(watch.id)}">${approve ? 'Approve and turn on' : watch.enabled ? 'Pause' : 'Turn on'}</button>`;
  const run = watch.run ? `<a class="chat-action" href="#${esc(encodeURIComponent(watch.run))}">Open run</a>` : '';
  const otherwise = watch.otherwise?.length ? watch.otherwise
    : [{ type: 'note', text: 'Says the watch ended, and starts nothing.' }];
  const approval = approve ? `<p class="chat-deploy-note">Orc runs this command on its own every ${esc(every(t.minutes))} once you approve it.</p>` : '';
  return `<div class="chat-row chat-row-deploy chat-row-watch is-${tone}" data-watch-card="${esc(watch.id)}">
    <div class="chat-deploy-head"><span class="chat-deploy-dot" aria-hidden="true"></span><span class="chat-deploy-title">${esc(title)}</span>${meta.length ? `<span class="chat-deploy-meta">${meta.join(' · ')}</span>` : ''}</div>
    <div class="chat-deploy-cmd">${esc(watch.title)} · ${esc(schedule)}</div>
    ${check.type === 'command' ? `<div class="chat-deploy-cmd chat-mono" translate="no">${esc(check.command)}</div>` : ''}
    <dl class="chat-watch-steps">
      <dt>${check.type === 'command' ? 'When it succeeds' : 'When it merges'}</dt><dd>${steps(watch.actions, watch.project)}</dd>
      <dt>${check.type === 'command' ? 'If it runs out' : 'If it closes or runs out'}</dt><dd>${steps(otherwise, '')}</dd>
    </dl>
    ${approval}${last}${ended}
    <div class="chat-deploy-actions">${toggle}${run}<a class="chat-deploy-link" href="#automations/${esc(encodeURIComponent(watch.id))}">Open in Automations</a></div>
  </div>`;
}

// Turn a watch off or on from its card. The Automations page's own route,
// so the page's origin approves a command the same way.
export async function toggleWatch(id, enabled) {
  const response = await fetch('/api/automations/toggle', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, enabled }) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Orc could not change the watch.');
}
