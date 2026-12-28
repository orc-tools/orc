// The window behind a Set Slack header button: the channel's header now, what
// it would be after, and the one press that changes it. Opening it only reads.
import { esc } from '/js/core.js';
import { emojifyHtml, emojiReady, loadGithubEmoji } from '/js/github-emoji.js';
import { askAutomations, safeLink } from '/js/laid-out-notice.js';
import { toast } from '/js/toast.js';

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const plain = text => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// Slack writes a person, a channel and a link inside <>, and keeps every other < as &lt;.
const pieces = text => text.split(/<([^<>]+)>/).map((piece, at) => {
  if (at % 2 === 0) return { text: plain(piece) };
  const [to, label] = piece.split('|').map(plain);
  return /^[@#!]/.test(to) ? { who: to.slice(1), label, sign: to[0] } : { url: to, text: label || to.replace(/^(?:https?:\/\/|mailto:)/, '') };
});
const named = ({ who, label, sign }, people) => sign === '@' ? '@' + (people[who] || label || who) : sign === '#' ? '#' + (label || who) : label || '@' + who.replace(/^subteam\^/, '');

export const headerWords = (text, people) => pieces(text).map(piece => piece.who ? named(piece, people) : piece.text).join('');
const lineHtml = (text, people) => pieces(text).map(piece => piece.who ? `<span class="who">${esc(named(piece, people))}</span>`
  : !piece.url ? emojifyHtml(piece.text) : safeLink(piece.url) ? `<a href="${esc(piece.url)}" target="_blank" rel="noopener noreferrer">${esc(piece.text)}</a>` : esc(piece.text)).join('');
const boxHtml = (name, lines, people, mark = '', says = '') => `<div class="slack-header-box"><h3>${name}</h3><div class="slack-header-lines">${lines.map((line, at) =>
  `<p${at || !mark ? '' : ` class="${mark}"`}>${at || !says ? '' : `<span class="hide">${says}: </span>`}${lineHtml(line, people) || '&nbsp;'}</p>`).join('')}</div></div>`;

export const headerLine = ({ line }, from, to) => line.replace(/{(from|to)}/g, (_, end) => ({ from, to })[end]);
export const headerAfter = (seen, line) => [line, ...seen.split('\n').slice(1)];

const today = () => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const rotaHtml = ({ who, rota }) => !who ? '' : `<p>The rota has <strong>${esc(who)}</strong> today, ${today()}.${
  safeLink(rota) ? ` <a href="${esc(rota)}" target="_blank" rel="noopener noreferrer">Check the rota</a>` : ''}</p>`;
const HAND = '<orc-button variant="secondary" data-header="copy">Copy header</orc-button><orc-button variant="primary" data-header="slack">Open in Slack</orc-button>';
const CLOSE = '<orc-button variant="secondary" data-header="close">Close</orc-button>';

let open = null;
async function openHeader(where, signal) {
  open?.close();
  const dialog = open = document.createElement('orc-dialog'), turn = new AbortController();
  dialog.className = 'slack-header-dialog';
  dialog.setAttribute('heading', 'Set the Slack header');
  dialog.innerHTML = '<div class="slack-header" data-body></div><p class="slack-header-note" role="alert" data-note hidden></p><div slot="footer" class="slack-header-actions" data-foot></div>';
  const [body, note, foot] = ['body', 'note', 'foot'].map(part => dialog.querySelector(`[data-${part}]`));
  let look = null, copied = '', busy = false;
  const stop = () => dialog.close();
  signal.addEventListener('abort', stop, { signal: turn.signal });
  dialog.addEventListener('close', () => {
    turn.abort();
    dialog.remove();
    if (open === dialog) open = null;
  }, { once: true });
  const say = words => { note.textContent = words; note.hidden = !words; };
  const hours = () => [...body.querySelectorAll('input')].map(input => input.value.trim());

  // The two boxes, for the hours in the fields.
  function compare() {
    const place = body.querySelector('[data-compare]'), [from, to] = hours(), wrong = [from, to].map(at => !CLOCK.test(at));
    body.querySelectorAll('input').forEach((input, at) => input.setAttribute('aria-invalid', String(wrong[at])));
    const line = headerLine(look, from, to), seen = look.before ?? '', after = headerAfter(seen, line), people = look.people;
    const long = [...after.join('\n')].length, same = look.before !== undefined && after.join('\n') === seen;
    copied = headerWords(after.join('\n'), people);
    if (!wrong.includes(true)) {
      place.innerHTML = look.before === undefined ? boxHtml('First line', [line], people, 'new')
        : boxHtml('Now', seen.split('\n'), people, 'gone', 'Changes') + boxHtml('After', after, people, 'new', 'New');
    }
    say(wrong.includes(true) ? 'Write the hours as 09:00 and 18:00.' : long > look.limit ? `This header has ${long} characters. Slack keeps ${look.limit}, so shorten it in Slack first.`
      : same ? 'The header already says this.' : '');
    foot.querySelector('[data-header=set]')?.toggleAttribute('disabled', wrong.includes(true) || long > look.limit || same);
  }
  function draw() {
    const lacks = look.scope;
    dialog.setAttribute('heading', `Set the header in #${look.channel}`);
    body.innerHTML = `${rotaHtml(look)}<div class="slack-header-hours"><label>From <input inputmode="numeric" maxlength="5" value="${esc(look.from)}"></label><label>to <input inputmode="numeric" maxlength="5" value="${esc(look.to)}"></label></div>
      <div class="slack-header-compare" data-compare></div>
      ${lacks ? `<p>Orc can’t set it for you yet. Add the user token ${lacks.includes(' ') ? 'scopes' : 'scope'} ${lacks.split(' ').map(scope => `<code translate="no">${esc(scope)}</code>`).join(' and ')} to your Slack app under OAuth &amp; Permissions, then sign in again from <a href="#settings/plugin/slack">Slack in Settings</a>. Until then, copy it and paste it in Slack.</p>`
        : '<p class="slack-header-small">Only the first line changes. Slack shows it as set by you.</p>'}`;
    foot.innerHTML = lacks ? HAND : '<orc-button variant="ghost" data-header="close">Cancel</orc-button><orc-button variant="primary" data-header="set">Set header</orc-button>';
    compare();
  }
  async function read() {
    say('');
    body.innerHTML = '<p role="status">Reading the header in Slack…</p>';
    foot.innerHTML = CLOSE;
    try {
      const found = await askAutomations('header', where);
      if (!dialog.open) return;
      look = found;
      draw();
      // Its emoji come a moment later the first time.
      if (!emojiReady()) loadGithubEmoji(() => { if (dialog.open && body.querySelector('[data-compare]')) compare(); });
    } catch (error) {
      body.replaceChildren();
      say(error.message);
      foot.innerHTML = CLOSE + '<orc-button variant="ghost" data-header="again">Try again</orc-button>';
    }
  }
  async function set() {
    const button = foot.querySelector('[data-header=set]'), [from, to] = hours();
    busy = true;
    say('');
    button.toggleAttribute('disabled', true);
    button.textContent = 'Setting…';
    try {
      const done = await askAutomations('header', { ...where, set: true, seen: look.before, from, to });
      const link = { label: 'Open in Slack', onClick: () => window.open(done.url, '_blank', 'noopener,noreferrer') };
      if (done.kept === undefined || !dialog.open) {
        toast(done.said, { tone: done.kept === undefined ? 'success' : 'info', actions: [link] });
        dialog.close();
        return;
      }
      // Slack kept something else. Orc doesn't write twice: another try could lose more of it.
      copied = headerWords(done.wanted, done.people);
      dialog.setAttribute('heading', `Slack changed part of it`);
      body.innerHTML = `<p>The header is set, but Slack didn’t keep it as it was sent. Copy the one you wanted and paste it in Slack to put it right.</p>${
        boxHtml('What you wanted', done.wanted.split('\n'), done.people, 'new')}${boxHtml('What Slack has', done.kept.split('\n'), done.people, 'gone')}`;
      foot.innerHTML = HAND;
    } catch (error) {
      if (!dialog.open) { toast(error.message, { tone: 'error' }); return; }
      say(error.message);
      foot.innerHTML = CLOSE + '<orc-button variant="ghost" data-header="again">Look again</orc-button>';
    } finally { busy = false; }
  }
  body.addEventListener('input', compare);
  body.addEventListener('keydown', event => { if (event.key === 'Enter' && event.target.matches('input')) event.preventDefault(); });
  foot.addEventListener('click', async event => {
    const act = event.target.closest('[data-header]');
    if (!act || act.hasAttribute('disabled') || busy) return;
    if (act.dataset.header === 'close') dialog.close();
    else if (act.dataset.header === 'again') read();
    else if (act.dataset.header === 'set') set();
    else if (act.dataset.header === 'slack') window.open(look.url, '_blank', 'noopener,noreferrer');
    else act.textContent = await navigator.clipboard.writeText(copied).then(() => 'Copied', () => 'Could not copy that');
  });
  document.body.append(dialog);
  dialog.show();
  await read();
}

export function followHeaders(signal) {
  document.addEventListener('orc:slack-header', event => {
    event.preventDefault();
    openHeader(event.detail, signal);
  }, { signal });
}
