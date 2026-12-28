// The window that looks over automations from a zip, or a template a plugin brings, and asks for their new owner's own details before adding any.
import { esc } from '/js/core.js';
import { askAutomations } from '/js/laid-out-notice.js';
import { toast } from '/js/toast.js';
import { connect } from './builder.js';
import { fold, options, when } from './rules.js';

const NEW = 'new';
// The block whose service each thing an automation needs is reached through.
const REACHED = {Slack:'channel', Linear:'linear', Notion:'notion', Calendar:'meetings', GitHub:'pulls', 'MCP client':'lookup'};
const byName = names => Object.fromEntries([...new Set(names)].map(name => [name, name]));
// What there is to pick from for a question, or nothing when it is typed. Linear takes a name wherever it takes an ID.
const PICKS = {
  project: ({data}) => ['Choose a project', data.projects],
  vault: ({data}, {template}) => ['', {[NEW]:template ? 'Make a new Support vault' : 'Make a new vault', ...data.vaults}],
  channel: ({data}) => data.slack?.channels?.length && ['Choose a channel', Object.fromEntries(data.slack.channels.map(name => [name, '#' + name]))],
  team: ({linear}) => ['Choose a team', linear.teams],
  linear: ({linear}) => ['Choose a project', byName(Object.values(linear.projects))],
  assignee: ({linear}) => ['Nobody', {me:'Me', ...linear.people}],
  status: ({linear}) => ['Choose a status', byName(Object.values(linear.statuses).flat())],
  server: ({servers}) => ['Choose a server', Object.fromEntries(servers.map(({id, name}) => [id, name]))],
};
const FROM_LINEAR = ['team', 'linear', 'assignee', 'status'];

const some = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
export const listed = names => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');

// When one of them starts, with what is still to be answered in plain words. A zip can hold anything, so one that says nothing usable is left blank.
function starts(rule, questions) {
  try {
    return when({filters:[], ...rule}).replace(/#?%%(q\d+)(?:\.name)?%%/g, (mark, id) => {
      const row = questions.find(one => one.id === id);
      return row?.value ? (mark[0] === '#' ? '#' : '') + (row.name || row.value) : `your ${row?.kind || 'own'}`;
    });
  } catch { return ''; }
}

function questionHtml(row, from) {
  const [none, rows] = PICKS[row.kind]?.(from, row) || [], known = rows && Object.keys(rows).length;
  const kept = row.value || '', id = `offer-${row.id}`;
  const field = known ? `<orc-select id="${id}" searchable ${row.kind === 'channel' ? 'data-channels' : ''} aria-label="${esc(row.label)}" data-answer="${esc(row.id)}">${
    options({...(none ? {'':none} : {}), ...(kept && !(kept in rows) ? {[kept]:row.name || kept} : {}), ...rows}, kept || (row.kind === 'vault' ? NEW : ''))}</orc-select>`
    : `<input id="${id}" type="text" autocomplete="off" data-answer="${esc(row.id)}" value="${esc(kept)}" ${row.hint ? `aria-describedby="${id}-hint"` : ''}>`;
  return `<div class="share-question"><label for="${id}">${esc(row.label)}</label>${field}${row.hint ? `<small id="${id}-hint">${esc(row.hint)}</small>` : ''}</div>`;
}

function arrives({own, automations}) {
  const on = automations.filter(rule => rule.on).map(rule => rule.title), off = automations.filter(rule => !rule.on).map(rule => rule.title);
  if (!own) return automations.length === 1 ? 'It arrives off. Turn it on once you’ve looked it over.' : 'They arrive off. Turn each one on once you’ve looked it over.';
  return [on.length && `${listed(on)} turns on now.`, off.length && `${listed(off)} stay${off.length === 1 ? 's' : ''} off until you start ${off.length === 1 ? 'it' : 'them'}.`].filter(Boolean).join(' ');
}

let open = null;
export async function openOffer(offer, signal) {
  open?.close();
  const dialog = open = document.createElement('orc-dialog'), turn = new AbortController(), scripts = offer.automations.flatMap(rule => rule.code), {here} = offer;
  dialog.className = 'share-dialog';
  dialog.setAttribute('heading', `Add “${offer.title}”`);
  dialog.innerHTML = `<div class="share">${offer.about ? `<p>${esc(offer.about)}</p>` : ''}
    <ul class="share-rows">${offer.automations.map(rule => `<li><strong>${esc(rule.title)}</strong><small>${esc(starts(rule, offer.questions))}</small></li>`).join('')}</ul>
    <p class="share-small">${esc(arrives(offer))}</p>
    ${here.length ? `<p>You already have ${esc(listed(here.map(rule => `“${rule.title}”`)))}. Adding ${here.length === 1 ? 'it' : 'them'} again makes a second set.</p>` : ''}
    ${offer.vaults.map(vault => `<p>It brings its own vault, “${esc(vault.name)}”, which Orc makes for you.${vault.template ? '' : ' Its page came from whoever shared the zip, so open it only if you trust them.'}</p>`).join('')}
    ${scripts.length ? `<div><p>${some(scripts.length, 'script')} came with it, to run on this computer. Read ${scripts.length === 1 ? 'it' : 'them'} before you turn anything on.</p>
      <details class="share-words"><summary>${fold}Read ${scripts.length === 1 ? 'the script' : 'the scripts'}</summary>${scripts.map(text => `<pre tabindex="0">${esc(text)}</pre>`).join('')}</details></div>` : ''}
    <div class="share-needs" data-needs></div>
    <div class="share-questions" data-questions><p role="status">Looking for what you can pick from…</p></div></div>
    <p class="share-note" role="alert" data-note hidden></p>
    <div slot="footer" class="share-actions"><orc-button variant="ghost" data-offer="close">Cancel</orc-button><orc-button variant="primary" data-offer="add" disabled>${
      here.length ? 'Add another' : offer.automations.length === 1 ? 'Add automation' : 'Add automations'}</orc-button></div>`;
  const find = selector => dialog.querySelector(selector), add = find('[data-offer=add]');
  const say = words => { find('[data-note]').textContent = words; find('[data-note]').hidden = !words; };
  signal.addEventListener('abort', () => dialog.close(), {signal:turn.signal});
  dialog.addEventListener('close', () => {
    turn.abort();
    dialog.remove();
    if (open === dialog) open = null;
  }, {once:true});
  document.body.append(dialog);
  dialog.show();

  const asks = kinds => offer.questions.some(row => kinds.includes(row.kind));
  const from = {data:{projects:{}, vaults:{}}, linear:{teams:{}, projects:{}, people:{}, statuses:{}}, servers:[]};
  // A service that can't be asked leaves its question to be typed.
  const [data, linear, tools] = await Promise.all([
    fetch('/api/automations', {cache:'no-store'}).then(reply => reply.ok ? reply.json() : null).catch(() => null),
    asks(FROM_LINEAR) ? askAutomations('choices', {}).catch(() => null) : null,
    asks(['server']) ? askAutomations('tools', {server:''}).catch(() => null) : null]);
  if (!dialog.open) return;
  Object.assign(from, data && {data}, linear && {linear}, tools?.servers && {servers:tools.servers});
  find('[data-needs]').innerHTML = [...new Set(offer.needs.map(name => REACHED[name] ? connect(REACHED[name], from.data) : ''))].join('');
  find('[data-questions]').innerHTML = offer.questions.map(row => questionHtml(row, from)).join('');
  add.removeAttribute('disabled');
  // What they are about to add stays in view above the first question.
  find('[data-answer]')?.focus({preventScroll:true});

  // Slack has more channels than were sent, so what is typed is looked up there.
  let looking = 0, timer;
  dialog.addEventListener('input', event => {
    say('');
    const picker = event.target.closest('[data-channels]'), text = (event.composedPath()[0].value || '').trim().replace(/^#/, ''), turnOf = ++looking;
    clearTimeout(timer);
    if (!picker || text.length < 2) return;
    timer = setTimeout(async () => {
      const {found = []} = await askAutomations('find', {text}).catch(() => ({}));
      if (turnOf !== looking) return;
      const known = new Set([...picker.options].map(option => option.value));
      picker.append(...found.filter(name => !known.has(name)).map(name => new Option('#' + name, name)));
    }, 250);
  });
  const answers = () => Object.fromEntries([...dialog.querySelectorAll('[data-answer]')].map(field => {
    const {value} = field, kind = offer.questions.find(row => row.id === field.dataset.answer).kind;
    return [field.dataset.answer, kind === 'vault' && value === NEW ? {new:true}
      : {value, name:field.tagName === 'ORC-SELECT' && value ? field.selectedOptions[0].textContent.trim().replace(/^#/, '') : ''}];
  }));
  dialog.addEventListener('click', async event => {
    const act = event.target.closest('[data-offer]');
    if (!act || act.hasAttribute('disabled')) return;
    if (act.dataset.offer === 'close') { dialog.close(); return; }
    const label = act.textContent;
    act.toggleAttribute('disabled', true);
    act.textContent = 'Adding…';
    say('');
    try {
      const {ids, vaults, on} = await askAutomations('import', {id:offer.id, answers:answers()});
      dialog.close();
      toast(`Added ${some(ids.length, 'automation')}`, {tone:'success', description:on.length ? `${listed(on)} is on.` : 'Off until you turn them on.',
        actions:vaults.length ? [{label:'Open the vault', onClick:() => { location.hash = 'vaults/' + vaults[0]; }}] : []});
      location.hash = 'automations/' + (on.length || ids.length > 1 ? 'selected/' : '') + ids[0];
    } catch (error) {
      act.textContent = label;
      act.removeAttribute('disabled');
      say(error.message);
    }
  });
}
