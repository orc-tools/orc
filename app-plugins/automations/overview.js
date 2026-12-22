import { GITHUB_MARK_SVG } from '/js/dialogs.js';
import { back, checked, dateText, e, github, icon, relative, scope, status, when } from './rules.js';
import { diffHtml } from './decisions.js';
import { sentNotice } from './output.js';

function art(id, fallback) {
  const plugin = globalThis.ORC_APP_PLUGINS?.plugins?.find(p => p.id === id);
  return plugin?.base && plugin.icon ? `<img class="art" src="${e(plugin.base + plugin.icon)}" alt="">` : icon(fallback);
}

function header(actions) {
  return `<header class="top"><div class="cluster">${art('automations', 'ci')}<h1>Automations</h1></div>
    <div class="links">${actions}</div></header>`;
}

const examples = [
  {id:'prep', mark:'meeting', title:'Prepare my 1:1', timing:'15 minutes before a 1:1', needs:'Calendar and a vault',
    description:'Orc uses open actions and recent pull requests to draft three talking points in your vault.',
    sample:() => `<div class="timing">
      <div class="cluster"><img class="art" src="/pwa/icon-180.png" alt=""><div><time>13:45</time><small>Orc starts prep</small></div></div>
      <div class="cluster">${art('calendar','meeting')}<div><time>14:00</time><small>1:1 with Gideon</small></div></div>
    </div>
    <div class="ruler" aria-hidden="true">${'<i></i>'.repeat(16)}</div><small class="gap">15 minutes</small>
    <div class="note"><div class="cluster">${art('vaults','page')}<h3>Talking points for Gideon</h3></div>
    <ul><li>Confirm who owns the relay handover.</li><li>Walk through the transfer limit fix in PR #506.</li>
    <li>Decide whether to move the rollout to Friday.</li></ul></div>`},
  {id:'ci', mark:'ci', title:'Recover failing CI', timing:'When a GitHub Actions check fails', needs:'a GitHub project',
    description:'Orc investigates the failure and checks a proposed fix locally. You decide whether to push it.',
    sample:() => `<h3>Transfer limits #512</h3><small>E Corp · GitHub Actions</small>
      <p>Older accounts have no transfer limit. Using the plan limit as a fallback fixes the type error and both failing tests.</p>
      ${diffHtml('- account.daily_limit_cents\n+ account.daily_limit_cents || account.plan.daily_limit_cents')}`},
  {id:'linear', mark:'linear', title:'Draft a Linear update', timing:'Mondays at 09:00', needs:'a Linear API key',
    description:'Orc turns the latest changes from a team or project into a local draft with links to the issues.',
    sample:() => `<h3>Payments this week</h3><ul><li><strong>Shipped</strong> · Transfer receipts now show the exchange rate (PAY-72).</li>
      <li><strong>Blocked</strong> · Retry testing needs a new sandbox account (PAY-80).</li>
      <li><strong>Next</strong> · Roll out the transfer limit fix (PAY-84).</li></ul>`},
  {id:'goals', mark:'page', title:'Collect evidence for goals', timing:'Fridays at 10:00', needs:'a vault',
    description:'Orc connects shipped work to your goals and proposes a note for you to review.',
    sample:() => `<div class="cluster">${art('vaults','page')}<h3>Make transfers reliable</h3></div>
      <p>Two changes this week support this goal.</p><ul><li>Preserved the amount when retrying a transfer in #487.</li>
      <li>Added coverage for older accounts in #512.</li></ul>`},
  {id:'review', mark:'review', title:'Verify my comments', timing:'When a PR author pushes changes', needs:'a GitHub project',
    description:'Orc checks whether new commits address your review comments and shows what still needs a look.',
    sample:() => `<h3>Retry transfers #487</h3><small>E Corp · 5 of 7 comments verified fixed</small>
      <ul><li>Pressing Back after a failed transfer still clears the amount.</li>
      <li>Does the new warning explain when a transfer can be retried?</li></ul>`},
  {id:'webhook', mark:'webhook', title:'Send a webhook', timing:'When a plan or run changes', needs:'a webhook URL',
    description:'Send selected events to an endpoint you choose. You can edit the request body before saving.',
    sample:() => `<h3>Sample request</h3><small>A plan is ready for review.</small><pre>{
  "event": "plan",
  "title": "Retry transfers",
  "repo": "E Corp"
}</pre>`},
];

// Place the single preview immediately after its row in reading order, including on phones.
function split(rows, selected, render, preview) {
  return `<div class="list" style="--rows:${rows.length}">${rows.map(row =>
    render(row, row === selected) + (row === selected ? `<div class="detail">${preview}</div>` : '')).join('')}</div>`;
}

export function chooser(id, saved) {
  const example = examples.find(item => item.id === id) || examples[0];
  const pick = (item, active) => `<button class="pick" data-example="${item.id}" aria-pressed="${active}">
    <span class="source">${icon(item.mark)}</span><span><strong>${item.title}</strong><small>${item.timing}</small></span>${icon('down')}</button>`;
  const preview = `<section class="paper" aria-label="Template example" aria-live="polite">
    <div class="lead"><div class="space"><h2>${example.title}</h2><span class="tag">Example</span></div><p>${example.description}</p></div>
    <div class="sample">${example.sample()}</div>
    <footer><small>Requires ${example.needs}.</small><a class="primary" href="#automations/new/${example.id}">Use template</a></footer></section>`;
  return `<div class="stage overview chooser">${saved ? back : ''}
    ${header(`<a class="secondary" href="#automations/new">Start from scratch</a><a class="primary" href="#automations/describe">${icon('plus')}New automation</a>`)}
    ${split(examples,example,(item,active) => (item === examples[0] ?
      '<div class="intro"><h2>What should Orc do for you?</h2><p>Pick a template to see an example.</p></div>' : '') + pick(item,active),preview)}</div>`;
}

const pending = h => h.needs && !h.stale;
const needs = r => r.history.some(pending);
const decision = h => h.checks || h.classification;
const filters = {All: () => true, 'Needs you': needs, Paused: r => !r.enabled};
const clock = at => new Date(at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const next = r => r.nextEvent?.at || r.next;
const mark = r => r.trigger.type in github || ['meeting', 'watch'].includes(r.trigger.type) ? r.trigger.type :
  r.actions[0].type === 'proposal' ? 'page' : r.actions[0].type;

function day(at) {
  const today = new Date(), date = new Date(at);
  if (date.toDateString() === today.toDateString()) return 'Today';
  today.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return 'Tomorrow';
  return date.toLocaleDateString('en-GB',{day:'numeric',month:'short'});
}

function age(at) {
  const days = Math.floor((Date.now() - Date.parse(at)) / 86400000);
  return days >= 1 && days < 7 ? days === 1 ? '1 day ago' : days + ' days ago' : relative(at);
}

function agenda(rows) {
  const now = Date.now();
  const upcoming = rows.filter(r => r.enabled && Date.parse(next(r)) > now)
    .sort((a,b) => Date.parse(next(a)) - Date.parse(next(b))).slice(0,3);
  if (!upcoming.length) return '';
  return `<section class="upcoming"><div class="space"><h3>Up next</h3><small>This machine’s local time</small></div>
    ${upcoming.map(r => {
      const at = next(r), meeting = r.trigger.type === 'meeting' && r.nextEvent?.start;
      const detail = meeting ? r.nextEvent.title + ' at ' + clock(meeting) : r.trigger.type === 'once' && r.actions[0].type === 'remind' ? 'One-time reminder' : when(r);
      return `<button class="item" data-upcoming="${e(r.id)}">
        <span class="slot"><time datetime="${e(at)}">${clock(at)}</time><small>${day(at)}</small></span>
        ${meeting ? art('calendar','meeting') : `<span class="source">${icon(mark(r))}</span>`}
        <span><strong>${e(r.title)}</strong><small>${e(detail)}</small></span>${icon('down')}</button>`;
    }).join('')}</section>`;
}

function outcome(r) {
  const h = r.history.find(pending) || r.history[0];
  const edit = '#automations/' + e(r.id);
  if (!h) return {edit, label:r.enabled ? 'Waiting for first run' : r.trigger.type === 'watch' ? 'Paused until you turn it on' : 'Paused'};
  const review = decision(h) && pending(h);
  const action = h.checks ? 'Re-review' : h.verified ? 'Review fix for' : 'Investigate';
  return {edit, h, url:decision(h) ? '#automations/decisions/' + e(h.id) : h.id ? edit + '/' + e(encodeURIComponent(h.id)) : edit,
    label:review ? `${action} #${h.event.number}` : h.result || status[h.status]};
}

function entry(r, active, data) {
  const {h, url, label} = outcome(r);
  const timing = r.trigger.type === 'once' && next(r) ? dateText(next(r)) : when(r);
  const signal = h && pending(h) ? '<i class="dot"></i>' : h ? icon(h.status) : '';
  return `<div class="row ${active ? 'selected' : ''} ${r.enabled ? '' : 'off'}">
    <span class="title source">${icon(mark(r))}</span><div class="copy">
    <button class="name" data-select="${e(r.id)}" aria-pressed="${active}">${e(r.title)}</button>
    <small>${e([scope(r,data),timing].filter(Boolean).join(' · '))}</small>
    <div class="result ${h && pending(h) ? 'needs' : e(h?.status)}">
    ${h ? `<a href="${url}">${signal}<span>${e(label)}</span></a><time title="${e(dateText(h.at))}">${e(age(h.at))}</time>` : label}</div></div>
    <label class="switch"><input aria-label="${e(r.title)}" type="checkbox" role="switch" data-toggle="${e(r.id)}" ${checked(r.enabled)}></label></div>`;
}

function preview(r, data) {
  const {h, edit, url, label} = outcome(r);
  const event = h?.event || {};
  const pr = h && decision(h), sent = [...h?.steps || []].reverse().find(step => step.sent)?.sent;
  const title = [event.title || (h ? status[h.status] : label), event.number && '#' + event.number].filter(Boolean).join(' ');
  const info = h ? [event.author, h.classification ? 'CI failed ' + relative(event.jobs?.[0]?.at || h.at) : relative(h.at),
    h.classification && event.sha?.slice(0,7)].filter(Boolean).join(' · ') : dateText(next(r));
  const concerns = h?.checks?.filter(c => c.status !== 'fixed') || [];
  const proof = h?.verified && !h.stale ? `<span class="good">${icon('ran')} Verified locally</span>` :
    `<small>${e(h?.stale ? 'Checks changed' : h ? status[h.status] : scope(r,data))}</small>`;
  return `<section class="paper" aria-label="Automation details" aria-live="polite">
    <div class="lead"><div class="space"><h2>${e(r.title)}</h2><a href="${edit}">Edit automation</a></div>
    <p>${e([when(r),scope(r,data),!r.enabled && (r.finished ? 'Finished' : 'Paused')].filter(Boolean).join(' · '))}</p></div>
    <div class="evidence"><div class="space"><div class="cluster">
      ${pr ? GITHUB_MARK_SVG : r.actions[0].vault ? art('vaults','page') : ''}
      <div><h3>${e(title)}</h3><small>${e(info)}</small></div></div>
      ${h && pending(h) ? '<span class="tag needs"><i class="dot"></i>Needs you</span>' : ''}</div>
      ${sent ? `<div class="sent">${sentNotice(sent)}</div>` : ''}
      ${h?.result && !(sent && h.status === 'ran') ? `<p>${e(h.result)}</p>` : ''}
      ${h?.output && !sent ? `<div class="output-text">${e(h.output)}</div>` : ''}
      ${concerns.length ? `<ul>${concerns.map(c => `<li><strong>${c.status === 'reproduced' ? 'Still reproducible' : 'Needs judgement'}</strong> · ${e(c.comment?.text)}</li>`).join('')}</ul>` : ''}
      ${h?.diff ? `<div class="space patch-title"><strong>${h.pushed ? 'Pushed fix' : h.stale ? 'Previous fix' : 'Proposed fix'}</strong><code>${e(h.commit?.slice(0,7))}</code></div>${diffHtml(h.diff)}` : ''}
    </div><footer>${proof}<a class="primary" href="${url || edit}">${pr ? pending(h) ? e(label) : 'Inspect evidence' : h ? 'View this run' : 'View automation'}</a></footer>
    </section>`;
}

export function savedList(data, state) {
  const query = state.search.toLowerCase();
  const waiting = [], others = [];
  for (const rule of data.rules.filter(filters[state.filter])) {
    if (query && ![rule.title, scope(rule,data), when(rule)].join(' ').toLowerCase().includes(query)) continue;
    (needs(rule) ? waiting : others).push(rule);
  }
  const rows = waiting.concat(others);
  if (!rows.length) return '<div class="list"><p class="empty">No matching automations.</p></div>';
  const selected = rows.find(r => r.id === state.selected) || rows[0];
  return split(rows,selected,(r,active) => entry(r,active,data),preview(selected,data) + agenda(rows));
}

export function overview(data, state) {
  const links = (data.rules.some(r => r.history.some(h => pending(h) && decision(h))) ?
    '<a href="#automations/decisions">PR decisions</a>' : '') + '<a href="#automations/history">Run history</a>';
  return `<div class="stage overview">
    ${header(links + `<a href="#automations/describe" class="primary">${icon('plus')}New automation</a>`)}
    <div class="space tools"><nav aria-label="Filter automations">${Object.entries(filters).map(([name,f]) =>
      `<button data-filter="${name}" aria-pressed="${state.filter === name}">${name} <span>${data.rules.filter(f).length}</span></button>`).join('')}</nav>
    <label class="search">${icon('search')}<input type="search" aria-label="Search automations" placeholder="Search automations" value="${e(state.search)}"></label></div>
    ${savedList(data,state)}<div class="mobile-links">${links}</div></div>`;
}
