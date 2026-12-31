import { EDIT_ICON, esc } from './core.js';
import { clock } from './pr-status.js';
import { shortcutKeyLabel } from './shortcuts.js';

// Ask for review on a run's PR card (chat-pr-card.js): a Slack row under the
// card's rows, and the form that posts a review ask as you.
//
// The row shows the PR's Slack post as the Pull requests plugin read it
// (meta.slackReviewPosts): where and when it went, then who picked it up or
// approved it. With no post yet it offers Ask for review, which opens a form
// with the channel last posted to already filled in and a message box that
// formats like Slack's own: ⌘B bolds, ⌘I italicises, ⌘⇧X strikes through,
// ⌘⇧U links, and pasting a link over selected text links it. Typing @ and the
// start of a name lists Slack people to pick; a picked person is a mention
// that pings them. Nothing goes to Slack until Post, and Post turns the box
// into Slack's formatting.
//
// What the form offers comes from the Pull requests plugin
// (GET /api/prs/ask-review): `ready` with the review channels, the last
// channel and the team label, `sign-in` when Orc's Slack sign-in is missing
// or can't post yet, or `off` (no row). Chat redraws a card's whole row when
// its HTML changes, so the channel field and the message box carry
// data-keep-live: chat.js moves the live nodes into the redrawn row, keeping
// what you typed, the caret and focus.

const OFFER_TTL_MS = 5 * 60_000;
const offers = new Map();
const drafts = new Map();

const urlOk = url => /^https:\/\/github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(url || '');

// The offer for `url`, or null while it loads; `repaint` runs once it has.
export function slackOffer(url, repaint) {
  if (!urlOk(url)) return null;
  const known = offers.get(url);
  if (known?.loading) return known.previous || null;
  if (known && Date.now() - known.at < OFFER_TTL_MS) return known;
  offers.set(url, { loading: true, previous: known });
  fetch(`/api/prs/ask-review?${new URLSearchParams({ url })}`, { cache: 'no-store' })
    .then(response => (response.ok ? response.json() : { state: 'off' }))
    .catch(() => ({ state: 'off' }))
    .then(offer => {
      offers.set(url, { ...offer, at: Date.now() });
      repaint?.();
    });
  return known || null;
}

// Ask again next time, still showing the last answer until the new one comes.
function forgetSlackOffer(url) {
  const known = offers.get(url);
  if (known && !known.loading) offers.set(url, { ...known, at: 0 });
}

export const slackDraft = url => drafts.get(url) || null;

// A post made from here shows on the card at once, before the run list's
// next poll brings it in meta.slackReviewPosts.
const posted = new Map();
export function rememberSlackPost(url, post) {
  if (post) posted.set(url, { ...post, prUrl: url });
}
export function slackPostFor(url, posts) {
  return (posts || []).find(post => post.prUrl === url) || posted.get(url) || null;
}

// Posts `text` to #`channel` as you, for the PR at `url`, and shows the post on
// its card at once. Only a press of Post or Ask for review comes here. Returns
// `error`, in words, when nothing was posted.
export async function postReviewAsk(url, channel, text, ask, head, override) {
  const request = { url, channel, text: ask ? askMessage(ask, text) : text };
  // An empty choice means Slack only. A missing override uses the team's label.
  const label = override ?? ask?.githubLabel;
  if (label && ask?.githubLabel) {
    request.githubLabel = label;
    request.head = head;
    if (label !== ask.githubLabel) request.channelLabel = ask.githubLabel;
  }
  const { status, error = '', post } = await writeSlack('ask-review', request);
  // A sign-in that turned out unable to post brings the row's sign-in link.
  if (!error || status === 409) forgetSlackOffer(url);
  if (!error) rememberSlackPost(url, post);
  return { error };
}

// Posts the nudge in the thread of the PR's own review post. Only a press of
// Nudge comes here.
export const postNudge = url => writeSlack('nudge', { url });

async function writeSlack(action, request) {
  const response = await fetch(`/api/prs/${action}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request),
  }).catch(() => null);
  const body = response ? await response.json().catch(() => ({})) : {};
  return response?.ok ? body : { status: response?.status, error: body.error || 'Orc could not reach Slack. Try again.' };
}

export function openSlackAsk(url, offer) {
  // Keep the choice and commit the author saw, even if the offer refreshes.
  const routes = offer?.routes;
  const route = routes?.find(item => item.team === offer.team);
  const channel = routes ? route?.channel || '' : offer?.channel || offer?.channels?.[0] || '';
  drafts.set(url, { channel, routes, route, head: offer?.head, error: '', sending: false, linking: null });
}

export function closeSlackAsk(url) {
  drafts.delete(url);
}

const channelName = value => String(value || '').trim().replace(/^#/, '').toLowerCase();
export const SLACK_CHANNEL_RE = /^[a-z0-9][a-z0-9._-]{0,79}$/;

const PEOPLE_MARK = { 'picked-up': ['picked it up', '👀'], approved: ['approved it', '✅'] };

function whoHtml(post) {
  const [did, mark] = PEOPLE_MARK[post.state] || [];
  const people = (post.by || []).filter(Boolean);
  if (!did || !people.length) return '';
  const names = people.length === 1 ? people[0] : people.length === 2 ? `${people[0]} and ${people[1]}`
    : `${people[0]} and ${people.length - 1} others`;
  const avatars = people.slice(0, 3).map(name => `<span class="chat-pr-avatar" aria-hidden="true">${esc([...name][0]?.toUpperCase() || '?')}</span>`).join('');
  return `<span class="chat-pr-who">${avatars}<span class="chat-pr-state">${esc(names)} ${esc(did)}</span></span> <span aria-hidden="true">${mark}</span>`;
}

// The Slack row: the post when there is one, else Ask for review (or the
// sign-in it needs). '' when there is nothing to show or offer, as for a
// merged or closed PR whose ask is no longer kept.
export function slackRowHtml(status, { post, offer, open, canAsk }) {
  const key = status.key;
  let tone = 'quiet';
  let now = '';
  let action = '';
  if (post) {
    const when = clock(post.postedAt);
    const who = whoHtml(post);
    tone = post.state === 'approved' && who ? 'ok' : post.state === 'picked-up' && who ? 'picked' : 'waiting';
    now = who
      ? `${who}<span class="chat-pr-detail"> · #${esc(post.channel)}</span>`
      : `<span class="chat-pr-state">Posted in #${esc(post.channel)}</span><span class="chat-pr-detail">${when ? ` · ${esc(when)}` : ''} · no reaction yet</span>`;
    action = /^https:\/\//.test(post.permalink || '')
      ? `<a class="chat-pr-link" href="${esc(post.permalink)}" target="_blank" rel="noopener" data-focus-key="pr:${esc(key)}:slack:link">Open in Slack</a>` : '';
  } else if (status.state === 'merged' || status.state === 'closed') {
    return '';
  } else if (offer?.state === 'ready' || offer?.state === 'sign-in') {
    now = '<span class="chat-pr-state">Not posted yet</span>';
    if (offer.state === 'sign-in') {
      action = `<a class="chat-pr-link" href="#settings/plugin/slack" title="${esc(offer.reason || '')}" data-focus-key="pr:${esc(key)}:slack:sign-in">Sign in to Slack</a>`;
    } else if (canAsk && !open) {
      action = `<button type="button" class="chat-pr-address" data-chat-action="slack-ask" data-pr-url="${esc(status.url)}" data-focus-key="pr:${esc(key)}:slack:ask">Ask for review</button>`;
    }
  } else {
    return '';
  }
  return `<div class="chat-pr-facet" data-facet="slack" data-tone="${tone}">
      <dt>Slack</dt>
      <dd class="chat-pr-now"><span class="chat-pr-dot" aria-hidden="true"></span><span role="status">${now}</span></dd>
      <dd class="chat-pr-actions">${action}</dd>
    </div>`;
}

// The message the box starts with: the team label in bold, then the PR's
// title linked to it, as Pull requests reads review posts.
function startHtml(status, offer) {
  const title = offer.title || (status.repo && status.number ? `${status.repo}#${status.number}` : status.url);
  const link = `<a href="${esc(status.url)}">${esc(title)}</a>`;
  return offer.team && !offer.routes ? `<b>${esc(offer.team)}:</b> ${link}` : link;
}

// What a pop-up's button posts: its own message, with what the box holds where
// the pull request's link goes ({pr}).
export const askMessage = (ask, words) => ask.message.replaceAll('{pr}', () => words);

// The message on its own, to edit and post from a pop-up (review-prompts.js),
// with the form's formatting keys and link pasting. `ask` has the PR's url and title.
export function slackMessageBox(ask) {
  const box = document.createElement('div');
  box.className = 'toast-message chat-pr-ask-editor';
  box.contentEditable = 'true';
  box.spellcheck = true;
  box.dataset.slackEditor = ask.url;
  box.setAttribute('role', 'textbox');
  box.setAttribute('aria-multiline', 'true');
  box.setAttribute('aria-label', 'Message');
  box.innerHTML = startHtml(ask, ask);
  box.addEventListener('keydown', event => slackEditorKeydown(event, box));
  box.addEventListener('paste', event => slackEditorPaste(event, box));
  box.addEventListener('beforeinput', event => slackEditorBeforeInput(event, box));
  return box;
}

const FORMATS = [
  ['bold', 'Bold', shortcutKeyLabel('Mod+B'), '<b>B</b>'],
  ['italic', 'Italic', shortcutKeyLabel('Mod+I'), '<i>I</i>'],
  ['strike', 'Strikethrough', shortcutKeyLabel('Mod+Shift+X'), '<s>S</s>'],
  ['link', 'Link', shortcutKeyLabel('Mod+Shift+U'), '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1 1"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1-1"/></svg>'],
  ['code', 'Code', shortcutKeyLabel('Mod+Shift+C'), '<span class="chat-pr-ask-code-mark">&lt;/&gt;</span>'],
];

// The form under the card's rows, while Ask for review is open.
export function slackAskHtml(status, offer, draft) {
  const key = status.key;
  const channel = channelName(draft.channel);
  const channels = offer.channels || [];
  const picks = draft.routes ? draft.routes.map(route => `<button type="button" class="chat-pr-ask-pick" data-chat-action="slack-ask-pick" data-pr-url="${esc(status.url)}" data-channel="${esc(route.channel)}" data-team="${esc(route.team)}" aria-pressed="${draft.route === route}" data-focus-key="pr:${esc(key)}:ask:${esc(route.team)}"${draft.sending ? ' disabled' : ''}>${esc(route.team)}</button>`).join('')
    : channels.filter(name => name !== channel).map(name => `<button type="button" class="chat-pr-ask-pick" data-chat-action="slack-ask-pick" data-pr-url="${esc(status.url)}" data-channel="${esc(name)}">#${esc(name)}</button>`).join('');
  const hint = draft.route ? `Posts as you with “${esc(draft.route.team)}:”`
    : draft.routes ? 'Slack only. Pick a team to add a GitHub label.' : 'Posts as you, with your Slack sign-in';
  const chosen = draft.override ?? draft.route?.githubLabel;
  let github = '';
  if (draft.route) {
    const { githubLabel, team, reason } = draft.route;
    const why = reason || `You selected ${team} for the Slack request.`;
    const disabled = draft.sending ? ' disabled' : '';
    const options = draft.editLabel ? [...draft.routes.map(route => route.githubLabel), ''].map(name =>
      `<button type="button" class="chat-pr-ask-pick" data-chat-action="slack-ask-label" data-pr-url="${esc(status.url)}" data-label="${esc(name)}" aria-pressed="${chosen === name}" data-focus-key="pr:${esc(key)}:label:${esc(name)}"${disabled}>${esc(name || 'No label')}</button>`).join('') : '';
    github = `<div class="chat-pr-ask-field">
      <div class="chat-pr-ask-channels">
        <span class="chat-pr-ask-label">GitHub label</span>
        ${chosen ? `<span class="chat-system-badge${chosen === 'all' ? '' : ' is-on'}" aria-live="polite"><svg viewBox="0 0 16 16" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 2.5a1 1 0 0 1 1-1H8l6.5 6.6a1 1 0 0 1 0 1.4l-5 5a1 1 0 0 1-1.4 0L1.5 8Z"/><circle cx="5" cy="5" r="1"/></svg>${esc(chosen)}</span>` : '<span aria-live="polite">No label</span>'}
        <button type="button" class="chat-pr-ask-tool" data-chat-action="slack-ask-edit-label" data-pr-url="${esc(status.url)}" data-focus-key="pr:${esc(key)}:edit-label" aria-label="Edit GitHub label" title="See why and edit the GitHub label" aria-expanded="${!!draft.editLabel}"${disabled}>${EDIT_ICON}</button>
        <span class="chat-pr-ask-hint">${!chosen ? 'Existing labels stay unchanged' : chosen === githubLabel ? 'Added when you post' : 'Your choice for this PR'}</span>
      </div>
      ${options ? `<div class="chat-pr-ask-hint">${esc(why)} Suggested label: ${esc(githubLabel)}.</div>
        <div class="chat-pr-ask-channels" role="group" aria-label="GitHub labels">${options}<span class="chat-pr-ask-hint">Changes only the GitHub label.</span></div>` : ''}
    </div>`;
  }
  const last = channel && offer.lastUsed && channel === offer.channel ? '<span class="chat-pr-ask-hint">last used</span>' : '';
  const unwatched = channel && SLACK_CHANNEL_RE.test(channel) && !channels.includes(channel)
    ? `<p class="chat-pr-ask-note" data-slack-unwatched>Pull requests doesn’t read #${esc(channel)}, so this card can’t show 👀 or ✅ for it.</p>` : '';
  const tools = FORMATS.map(([format, label, keys, mark]) => `<button type="button" class="chat-pr-ask-tool" data-slack-format="${format}" aria-label="${esc(label)}" title="${esc(`${label} ${keys}`)}">${mark}</button>`).join('');
  const linking = draft.linking ? `<div class="chat-pr-ask-linkbar"><input class="chat-pr-ask-url" type="url" placeholder="https://" aria-label="Link address" data-keep-live="ask-url:${esc(key)}" data-slack-link-url="${esc(status.url)}" data-focus-key="pr:${esc(key)}:ask:url" value="${esc(draft.linking.url || '')}"><button type="button" class="chat-pr-address" data-chat-action="slack-ask-link" data-pr-url="${esc(status.url)}">Link</button></div>` : '';
  const error = draft.error ? `<p class="chat-pr-error" role="alert">${esc(draft.error)}</p>` : '';
  const label = draft.sending ? 'Posting…' : chosen ? `Label and post to #${channel}` : channel ? `Post to #${channel}` : 'Post';
  return `
    <section class="chat-pr-ask" aria-label="Ask for review in Slack" data-slack-ask="${esc(status.url)}">
      <div class="chat-pr-ask-field">
        <label class="chat-pr-ask-label" for="slack-ask-channel-${esc(key)}">Channel</label>
        <div class="chat-pr-ask-channels"><input id="slack-ask-channel-${esc(key)}" class="chat-pr-ask-channel" value="#${esc(channel)}" autocomplete="off" spellcheck="false" data-keep-live="ask-channel:${esc(key)}" data-slack-channel="${esc(status.url)}" data-focus-key="pr:${esc(key)}:ask:channel">${last}${picks}</div>
        ${unwatched}
      </div>
      ${github}
      <div class="chat-pr-ask-field">
        <span class="chat-pr-ask-label" id="slack-ask-label-${esc(key)}">Message</span>
        <div class="chat-pr-ask-box">
          <div class="chat-pr-ask-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="slack-ask-label-${esc(key)}" spellcheck="true" data-keep-live="ask-editor:${esc(key)}" data-slack-editor="${esc(status.url)}" data-focus-key="pr:${esc(key)}:ask:editor">${draft.html ?? startHtml(status, offer)}</div>
          ${mentionListHtml(status, draft.mention)}
          <div class="chat-pr-ask-tools" role="toolbar" aria-label="Formatting">${tools}<span class="chat-pr-ask-hint chat-pr-ask-keys">${shortcutKeyLabel('Mod+B')} bold · @ to mention someone · paste a link over text to link it</span></div>
        </div>
        ${linking}
      </div>
      ${error}
      <div class="chat-pr-ask-foot"><span class="chat-pr-ask-hint" aria-live="polite">${hint}</span><span class="chat-pr-ask-buttons"><orc-button variant="ghost" size="compact" data-chat-action="slack-ask-cancel" data-pr-url="${esc(status.url)}" data-focus-key="pr:${esc(key)}:ask:cancel">Cancel</orc-button><orc-button variant="primary" size="compact" data-chat-action="slack-ask-post" data-pr-url="${esc(status.url)}" data-focus-key="pr:${esc(key)}:ask:post"${draft.sending ? ' disabled' : ''}>${esc(label)}</orc-button></span></div>
    </section>`;
}

// ---------------------------------------------------------------- the box

const BLOCKS = new Set(['DIV', 'P', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE']);
const escapeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Slack's markers only take hold against a word: `*bold *` stays as typed,
// so spaces at either end move outside the marker.
function wrap(inner, mark) {
  const match = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
  return match[2] ? `${match[1]}${mark}${match[2]}${mark}${match[3]}` : inner;
}

function styled(node, name) {
  const style = node.style || {};
  if (name === 'bold') return /^(B|STRONG)$/.test(node.nodeName) || /^(bold|[6-9]00)$/.test(style.fontWeight || '');
  if (name === 'italic') return /^(I|EM)$/.test(node.nodeName) || style.fontStyle === 'italic';
  if (name === 'strike') return /^(S|STRIKE|DEL)$/.test(node.nodeName) || /line-through/.test(style.textDecoration || style.textDecorationLine || '');
  return false;
}

// How each kind of post writes what a box holds: Slack's own formatting
// (mrkdwn), and the standard Markdown its server and other services take.
const SLACK = { bold: '*', italic: '_', strike: '~', text: escapeText, person: id => `<@${id}>`,
  link(href, text) {
    const target = href.replace(/&/g, '&amp;');
    return !text || text === href ? `<${target}>` : `<${target}|${escapeText(text).replace(/\|/g, '¦')}>`;
  } };
const MARKDOWN = { bold: '**', italic: '_', strike: '~~', text: text => text,
  link: (href, text) => !text || text === href ? href : markdownLink(text, href) };

export const markdownLink = (text, url) => `[${text.replace(/\[/g, '(').replace(/\]/g, ')')}](${
  url.replace(/[ \t\r\n()<>]/g, char => '%' + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))})`;

// What a piece of a line holds. `inner` reads what is inside it.
function inline(node, how, inner) {
  if (node.nodeType === 3) return how.text(node.nodeValue.replace(/\u00a0/g, ' '));
  if (node.nodeType !== 1) return '';
  if (node.nodeName === 'BR') return '\n';
  const user = node.dataset?.slackUser;
  if (user) return how.person && SLACK_USER_ID.test(user) ? how.person(user) : how.text(node.textContent);
  if (node.nodeName === 'CODE') return wrap(how.text(node.textContent), '`');
  if (node.nodeName === 'A') {
    const href = node.getAttribute('href') || '';
    return !/^(https?:|mailto:)/i.test(href) || /[\s<>|]/.test(href) ? how.text(node.textContent) : how.link(href, node.textContent.trim());
  }
  let text = inner(node);
  if (styled(node, 'bold')) text = wrap(text, how.bold);
  if (styled(node, 'italic')) text = wrap(text, how.italic);
  if (styled(node, 'strike')) text = wrap(text, how.strike);
  return text;
}

// Slack's own formatting for what the box holds.
export function slackMarkdown(root) {
  const walk = node => {
    const inner = inline(node, SLACK, children);
    // Enter makes each line a block (<div>line</div>, <div><br></div> when
    // empty): a block starts a new line and holds one.
    return BLOCKS.has(node.nodeName) ? `\n${inner === '\n' ? '' : inner.replace(/^\n/, '')}` : inner;
  };
  // Text after a block goes on the line below it.
  const children = node => [...node.childNodes].reduce((out, child) => {
    const text = walk(child);
    const afterBlock = out.block && text && !text.startsWith('\n');
    return { text: out.text + (afterBlock ? '\n' : '') + text, block: BLOCKS.has(child.nodeName) };
  }, { text: '', block: false }).text;
  return children(root).replace(/\n{3,}/g, '\n\n').trim();
}

const cells = row => `| ${[...row.children].map(cell => lines(cell).replace(/\n/g, ' ').replace(/\|/g, '\\|')).join(' | ')} |`;
// What stands apart from the lines around it, with a blank line on each side.
const APART = {
  P: lines, BLOCKQUOTE: node => lines(node).split('\n').map(line => line ? '> ' + line : '>').join('\n'), HR: () => '---',
  PRE: node => '```' + (node.dataset.lang || '') + '\n' + node.textContent.replace(/\n$/, '') + '\n```',
  UL: list, OL: list,
  TABLE(node) {
    const [head, ...rows] = node.querySelectorAll('tr');
    return head ? [cells(head), `|${' --- |'.repeat(head.children.length)}`, ...rows.map(cells)].join('\n') : '';
  },
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map(size => ['H' + size, node => `${'#'.repeat(size)} ${lines(node)}`])),
};
function list(node) {
  const start = Number(node.getAttribute('start')) || 1;
  return [...node.children].map((item, at) => {
    const mark = node.nodeName === 'OL' ? `${start + at}. ` : '- ';
    return mark + lines(item, '\n').replace(/\n(?=.)/g, '\n' + ' '.repeat(mark.length));
  }).join('\n');
}
function lines(root, gap = '\n\n') {
  let text = '', apart = false, below = false;
  for (const node of root.childNodes) {
    const block = APART[node.nodeName], line = node.nodeName === 'DIV';
    const said = block ? block(node) : line ? lines(node, gap).replace(/^\n$/, '') : node.nodeName === 'INPUT' ? `[${node.checked ? 'x' : ' '}] `
      : inline(node, MARKDOWN, inner => lines(inner, gap));
    // The line breaks between the tags themselves are not words.
    if (!line && (!said || apart && !said.trim())) continue;
    if (text && (block || apart)) text = text.replace(/\n+$/, '') + gap;
    else if (text && (line || below)) text += '\n';
    text += said;
    apart = Boolean(block);
    below = line;
  }
  return text;
}

// Standard Markdown for what the box holds: its lists, quotes and tables too.
export const boxMarkdown = root => lines(root).replace(/\n{3,}/g, '\n\n').trim();

const PASTED_LINK = /^(https?:\/\/|mailto:)[^\s<>|]+$/i;

function inEditor(editor) {
  const selection = document.getSelection();
  return selection?.rangeCount && editor.contains(selection.anchorNode) ? selection : null;
}

function wrapCode(editor) {
  const selection = inEditor(editor);
  if (!selection || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const code = document.createElement('code');
  code.textContent = range.toString();
  range.deleteContents();
  range.insertNode(code);
  selection.removeAllRanges();
  const after = document.createRange();
  after.setStartAfter(code);
  selection.addRange(after);
}

export function linkSelection(editor, url) {
  if (!PASTED_LINK.test(url || '')) return false;
  editor.focus({ preventScroll: true });
  document.execCommand('createLink', false, url);
  return true;
}

// Apply one of the toolbar's formats to the box's selection. A link needs an
// address, so it returns 'link' for the caller to ask for one.
export function applyFormat(editor, format) {
  editor.focus({ preventScroll: true });
  if (format === 'bold') document.execCommand('bold');
  else if (format === 'italic') document.execCommand('italic');
  else if (format === 'strike') document.execCommand('strikeThrough');
  else if (format === 'code') wrapCode(editor);
  else if (format === 'link') return inEditor(editor) && !document.getSelection().isCollapsed ? 'link' : null;
  return null;
}

const KEYS = { b: 'bold', i: 'italic', 'shift+x': 'strike', 'shift+u': 'link', 'shift+c': 'code' };

// The box's keys and paste, delegated from Chat's root (chat.js), so they
// hold for an editor node however many redraws it has moved through.
export function slackEditorKeydown(event, editor) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return null;
  const format = KEYS[`${event.shiftKey ? 'shift+' : ''}${event.key.toLowerCase()}`];
  if (!format) return null;
  // ⌘B is also Orc's side-panel key: the box keeps it while it has focus.
  event.preventDefault();
  event.stopPropagation();
  // Orc.app's ⌘B menu item may still fire after this: it reads the stamp and
  // leaves the bold alone (boldInMessageBox in diff-panel-state.js).
  if (format === 'bold') editor.dataset.boldKeyAt = String(Date.now());
  return applyFormat(editor, format);
}

// Writing over the whole message starts plain. A browser would otherwise carry
// the team label's bold, or the link, into every new word.
function startPlain(editor) {
  const bare = text => text.replace(/\s/g, '');
  const selected = bare(String(inEditor(editor) || ''));
  if (!selected || selected !== bare(editor.textContent)) return;
  document.execCommand('unlink');
  document.execCommand('removeFormat');
}

export function slackEditorBeforeInput(event, editor) {
  if (event.inputType === 'insertText' && !event.isComposing) startPlain(editor);
}

export function slackEditorPaste(event, editor) {
  const text = event.clipboardData?.getData('text/plain') || '';
  event.preventDefault();
  const selection = inEditor(editor);
  if (selection && !selection.isCollapsed && PASTED_LINK.test(text.trim())) {
    linkSelection(editor, text.trim());
    return;
  }
  startPlain(editor);
  // Plain text only: rich pastes bring styles Slack can't show.
  document.execCommand('insertText', false, text);
}

// The selection a link should land on, kept while the link field has focus.
export function saveSelection(editor) {
  const selection = inEditor(editor);
  return selection ? selection.getRangeAt(0).cloneRange() : null;
}

export function restoreSelection(editor, range) {
  if (!range) return;
  editor.focus({ preventScroll: true });
  const selection = document.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

export const channelOf = value => channelName(value);

// ---------------------------------------------------------------- mentions

const SLACK_USER_ID = /^[UW][A-Z0-9]+$/;
// The start of a name after @, as Slack's people search takes it: no spaces.
const MENTION_TERM = /(?:^|[\s(])@([\p{L}\p{N}][\p{L}\p{N}._'-]{1,39})$/u;
const peopleCache = new Map();
// As long as Pull requests keeps a search's answer.
const PEOPLE_TTL_MS = 2 * 60_000;

// The @term the caret sits at the end of, as {term, node, start, end} in the
// text node, or null. Never inside a link, code or another mention.
export function mentionQuery(editor) {
  const selection = inEditor(editor);
  if (!selection?.isCollapsed) return null;
  const node = selection.anchorNode;
  if (node.nodeType !== 3 || node.parentElement?.closest('a, code, [data-slack-user]')) return null;
  const end = selection.anchorOffset;
  const match = MENTION_TERM.exec(node.nodeValue.slice(0, end).replace(/\u00a0/g, ' '));
  return match ? { term: match[1], node, start: end - match[1].length - 1, end } : null;
}

// Where the list goes: under the query's @, inside the box, kept on its width.
// While the box has scrolled the @ out of sight, the list waits at the edge
// of the box's text it went past.
export function mentionPlace(editor, query, width = 290) {
  const box = editor.closest('.chat-pr-ask-box') || editor;
  const range = document.createRange();
  range.setStart(query.node, query.start);
  range.setEnd(query.node, query.start + 1);
  const text = editor.getBoundingClientRect();
  const at = range.getClientRects()[0] || text;
  const frame = box.getBoundingClientRect();
  const bottom = Math.min(Math.max(at.bottom, text.top), text.bottom);
  return { left: Math.round(Math.max(0, Math.min(at.left - frame.left, frame.width - width))),
    top: Math.round(bottom - frame.top + 4) };
}

// Slack people whose name starts with `term`, from Pull requests' search
// (GET /api/prs/slack-people): {people} or {people: [], error}.
export async function slackPeople(url, term) {
  const key = term.toLowerCase();
  const known = peopleCache.get(key);
  if (known && Date.now() - known.at < PEOPLE_TTL_MS) return known.found;
  const response = await fetch(`/api/prs/slack-people?${new URLSearchParams({ url, q: term })}`, { cache: 'no-store' })
    .catch(() => null);
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (!Array.isArray(body?.people)) return { people: [], error: 'Couldn’t search Slack' };
  const found = { people: body.people.filter(person => SLACK_USER_ID.test(person?.id || '')),
    error: body.error ? 'Couldn’t search Slack' : '' };
  if (!found.error) peopleCache.set(key, { found, at: Date.now() });
  return found;
}

const mentionListId = status => `slack-ask-people-${status.key}`;
const mentionOptionId = (status, index) => `${mentionListId(status)}-${index}`;

function personHtml(status, person, index, active) {
  const picture = /^https:\/\//.test(person.picture || '')
    ? `<img class="chat-pr-ask-face" src="${esc(person.picture)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<span class="chat-pr-ask-face" aria-hidden="true">${esc([...person.name][0]?.toUpperCase() || '?')}</span>`;
  const title = person.title ? `<span class="chat-pr-ask-person-title">${esc(person.title)}</span>` : '';
  return `<li role="option" id="${esc(mentionOptionId(status, index))}" aria-selected="${index === active}"><button type="button" class="chat-pr-ask-person" tabindex="-1" data-chat-action="slack-ask-mention" data-pr-url="${esc(status.url)}" data-index="${index}">${picture}<span class="chat-pr-ask-person-name">${esc(person.name)}</span>${title}</button></li>`;
}

// The @ list under the query while one is open: the people found, or why
// there are none.
function mentionListHtml(status, mention) {
  if (!mention) return '';
  const people = mention.people || [];
  const empty = mention.error ? `<p class="chat-pr-ask-people-note" role="status">${esc(mention.error)}</p>`
    : !people.length ? `<p class="chat-pr-ask-people-note" role="status">${mention.loading ? 'Searching Slack…' : `No one in Slack matches @${esc(mention.term)}`}</p>` : '';
  const list = people.length ? `<ul class="chat-pr-ask-people-list" role="listbox" id="${esc(mentionListId(status))}" aria-label="Slack people">${people.map((person, index) => personHtml(status, person, index, mention.active)).join('')}</ul>` : '';
  return `<div class="chat-pr-ask-people" data-slack-people style="left: ${Number(mention.left) || 0}px; top: ${Number(mention.top) || 0}px">${list}${empty}<p class="chat-pr-ask-people-foot">${people.length ? 'Enter picks · Esc keeps it as text' : 'Esc keeps it as text'}</p></div>`;
}

// Put `person` in place of the @term at the caret: a mention Post turns into
// <@ID>, then a space, with the caret after it. False when the caret has
// moved off the @term.
export function insertMention(editor, person) {
  const query = mentionQuery(editor);
  if (!query || !SLACK_USER_ID.test(person?.id || '')) return false;
  const range = document.createRange();
  range.setStart(query.node, query.start);
  range.setEnd(query.node, query.end);
  range.deleteContents();
  const mention = document.createElement('span');
  mention.className = 'chat-pr-ask-mention';
  mention.contentEditable = 'false';
  mention.dataset.slackUser = person.id;
  mention.textContent = `@${person.name}`;
  const space = document.createTextNode(' ');
  range.insertNode(space);
  range.insertNode(mention);
  const selection = document.getSelection();
  const after = document.createRange();
  after.setStart(space, 1);
  selection.removeAllRanges();
  selection.addRange(after);
  return true;
}

// The mention right before a collapsed caret, which Backspace takes whole.
export function mentionBefore(editor) {
  const selection = inEditor(editor);
  if (!selection?.isCollapsed) return null;
  const { anchorNode: node, anchorOffset: at } = selection;
  const before = node.nodeType === 3 ? (at === 0 ? node.previousSibling : null) : node.childNodes[at - 1];
  return before?.nodeType === 1 && before.dataset.slackUser ? before : null;
}
