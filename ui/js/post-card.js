// Something an automation has written for other people to see and has not sent.
// Its pop-up, the bell and the automation's own page draw the same words and
// the same two buttons. Nothing goes out until the first one is pressed, and
// the words shown there are the words that go.
import { LINEAR_MARK_SVG, NOTION_MARK_SVG, SLACK_MARK_SVG } from './agent-marks.js';
import { boxMarkdown, markdownLink, slackEditorBeforeInput, slackEditorKeydown, slackEditorPaste } from './chat-slack-ask.js';
import { esc } from './core.js';
import { askAutomations, go, noticeStyle, safeLink } from './laid-out-notice.js';
import { toast } from './toast.js';
import { outsideMarkdownHtml } from './user-markdown.js';

const strokeMark = shapes => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes}</svg>`;
// The marks of a run, of a vault's page, and of a tool that a server in MCP client has.
export const RUN_SHAPES = '<path d="M7 4.5v15L19 12 7 4.5Z"/>';
export const VAULT_SHAPES = '<rect x="3.5" y="4" width="17" height="15" rx="2"/><circle cx="12" cy="11.5" r="3.5"/><path d="M12 8v1.2M12 13.8V15M8.5 11.5h1.2M14.3 11.5h1.2M7 19v1.5M17 19v1.5"/>';
export const PLUG_SHAPES = '<path d="M9 3v4m6-4v4M6 7h12v4a6 6 0 0 1-12 0zM12 17v4"/>';
// Orc and its vaults are among them: an agent that reads other people's words asks here before it starts.
const SERVICES = {
  slack: { mark: SLACK_MARK_SVG, opens: 'Open in Slack' },
  linear: { mark: LINEAR_MARK_SVG, opens: 'Open in Linear' },
  notion: { mark: NOTION_MARK_SVG, opens: 'Open in Notion' },
  mcp: { mark: strokeMark(PLUG_SHAPES), opens: 'Open it' },
  orc: { mark: strokeMark(RUN_SHAPES), opens: 'Open the run' },
  vault: { mark: strokeMark(VAULT_SHAPES), opens: 'Open the vault' },
};
// What a post is called while it waits, in the words of notices.py.
const ASKS = {
  post: { title: 'Ready to post to {}', note: 'Posts as you.', button: 'Post', busy: 'Posting…' },
  reply: { title: 'Ready to reply in {}', note: 'Replies in the thread as you.', button: 'Reply', busy: 'Replying…' },
  run: { title: 'Ready to start an Orc run in {}', note: 'It writes a plan first.', button: 'Start run', busy: 'Starting…' },
  build: { title: 'Ready to update {}', note: 'An agent updates the page.', button: 'Update page', busy: 'Starting…' },
  create: { title: 'Ready to create an issue in {}', note: 'Created as you, with the first line as its title.', button: 'Create issue', busy: 'Creating…' },
  comment: { title: 'Ready to comment on {}', note: 'Comments as you.', button: 'Comment', busy: 'Commenting…' },
  status: { title: 'Ready to move {} to {}', note: 'Moves it as you.', button: 'Move it', busy: 'Moving…' },
  update: { title: 'Ready to post an update on {}', note: 'Posts as you.', button: 'Post update', busy: 'Posting…' },
  page: { title: 'Ready to create a page in {}', note: 'Creates it as you.', button: 'Create page', busy: 'Creating…' },
  act: { title: 'Ready to run {} in {}', note: 'Runs as you.', button: 'Run it', busy: 'Running…' },
};
export const askWords = post => {
  const { title, ...words } = ASKS[post.does], about = post.does === 'act' ? [post.tool, post.at] : [post.at, post.status];
  return { ...words, title: title.replace(/{}/g, () => about.shift()) };
};
export const serviceMark = service => SERVICES[service].mark;
export const openIn = service => SERVICES[service].opens;
export const postKey = ({ event = '', step }) => `${event}/${step}`;

const isText = value => typeof value === 'string';
export const validPost = ({ post, from, rule, event }) => Boolean(SERVICES[post.service] && ASKS[post.does]) && [post.at, from].every(isText)
  && [rule, event, post.status, post.tool].every(value => value === undefined || isText(value)) && Array.isArray(post.parts)
  && (post.data === undefined || Array.isArray(post.data) && post.data.every(row => isText(row?.name) && isText(row.text)))
  && post.parts.every(part => part?.type === 'link' ? isText(part.label) && safeLink(part.url) : ['head', 'text', 'quote'].includes(part?.type) && isText(part.text));

// A line that starts a list, a quote, a heading or a table.
const STARTS_BLOCK = /^\s*(?:[-*+]\s|[>|]|#{1,6}\s|\d+[.)]\s)/;

// The words as they are sent, which is notices.py's markdown(). Two links side by side share a line.
export function postMarkdown(parts) {
  let said = '', before = '', apart = false;
  for (const { type, text, label, url } of parts) {
    const words = type === 'head' ? `**${text}**` : type === 'quote' ? text.split('\n').map(line => '> ' + line).join('\n')
      : type === 'link' ? markdownLink(label, url) : text;
    const [first, last] = [words.split('\n')[0], words.split('\n').at(-1)].map(line => STARTS_BLOCK.test(line));
    said += (!said ? '' : type === 'link' && before === 'link' ? ' · ' : apart || first ? '\n\n' : '\n') + words;
    [before, apart] = [type, last];
  }
  return said.trim();
}

const wordsIn = text => text.match(/[\p{L}\p{N}]+/gu) || [];
// Without its tags and its `&…;` signs, which show as one character.
const untagged = html => html.replace(/<[^>]*>|&#?\w+;/g, ' ');
// Whether `html` leaves out a word of the Markdown it was drawn from. A list numbers and ticks its own
// lines, and a link's address shows when it is pointed at, as long as the link has words to point at.
function hides(words, html) {
  const shown = html.replace(/<a [^>]*?href="([^"]*)"[^>]*>(.*?)<\/a>/gs, (link, href, label) => wordsIn(untagged(label)).length ? `${label} ${href}` : '')
    .replace(/<pre data-lang="([^"]*)">/g, ' $1 ');
  const seen = new Map();
  for (const word of wordsIn(untagged(shown))) seen.set(word, (seen.get(word) || 0) + 1);
  return wordsIn(words.replace(/^((?:[ \t>]|[-*+][ \t])*)(?:\d{1,9}[.)]|[-*+] \[[ x]\])(?=\s)/gim, '$1')).some(word => {
    const left = seen.get(word) || 0;
    seen.set(word, left - 1);
    return left < 1;
  });
}

// Drawn from the words that are sent, so what they turn into is what shows here. Markdown can also hide some and send
// them all the same, such as a link's title, a cell too many in a table or `&euro;`: then all of it shows as it was typed.
function drawn(words) {
  const html = outsideMarkdownHtml(words, { breaks: true, newTab: true, refs: false })?.replace(/>\s*\n\s*</g, '><')
    .replace(/<pre><code class="language-([^"]*)">/g, '<pre data-lang="$1"><code>').trim();
  return html === undefined || hides(words, html) ? `<p>${esc(words).replace(/\n/g, '<br>')}</p>` : html;
}
export const messageHtml = parts => parts.length ? `<div class="post-words">${drawn(postMarkdown(parts))}</div>` : '';
const messageWords = parts => parts.filter(part => part.type !== 'link').map(part => part.text).join('\n');

// The words to send, to change right where they are. Without a `key` they only show. A change of status and a tool have none.
const WORDLESS = new Set(['status', 'act']);
export const boxHtml = (post, key = '') => WORDLESS.has(post.does) ? '' : `<div class="toast-message chat-pr-ask-editor post-words" ${key ? `contenteditable="true" role="textbox" aria-multiline="true"
  aria-label="What will be sent" spellcheck="true" data-post-box="${esc(key)}" data-was="${esc(postMarkdown(post.parts))}"` : ''}>${drawn(postMarkdown(post.parts))}</div>`;

// What goes with a post besides the words in its box, which nobody changes here: what
// other people wrote that an agent will read, what goes into a tool, or what else a
// change in Linear sets. The first two can be long, so they scroll under these words.
const READS = ['It will read', 'What the agent will read'];
const LEADS = { run: READS, build: READS, act: ['It sends', 'What goes into the tool'] };
export const dataHtml = ({ does, data }) => {
  if (!data?.length) return '';
  const rows = `<dl>${data.map(({ name, text }) => `<div><dt>${esc(name)}</dt><dd>${esc(text)}</dd></div>`).join('')}</dl>`, [lead, label] = LEADS[does] || [];
  return lead ? `<div class="post-reads" role="group" aria-label="${label}" tabindex="0"><small>${lead}</small>${rows}</div>` : `<div class="post-sets">${rows}</div>`;
};
const dataWords = ({ does, data }) => data?.length ? (LEADS[does] === READS ? READS[0] + '\n' : '') + data.map(({ name, text }) => `${name}: ${text}`).join('\n') : '';
// A post's words alone, as a phone shows them: notices.py's said(). One without any says what it sets.
export const spokenWords = post => messageWords(post.parts) || dataWords(post);

// The two buttons under a box on a page, with room for why the last press sent nothing.
export function answersHtml(post) {
  const { button, busy, note } = askWords(post);
  return `<p class="line bad" role="alert" hidden></p><div class="toast-actions"><button type="button" class="toast-action" data-answer="send" data-says="${esc(button)}" data-busy="${esc(busy)}">${esc(button)}</button>
    <button type="button" class="toast-action" data-answer="skip" data-says="Skip" title="Nothing is sent">Skip</button><small>${esc(note)}</small></div>`;
}

// What this window knows about the posts that wait, by their keys: words typed
// over one, the press it is busy with, and why the last press sent nothing.
const edits = new Map(), pressing = new Map(), problems = new Map(), popUps = new Map();

// Shows all of that everywhere a post is drawn, so two boxes for one post never differ.
export function syncPosts() {
  document.querySelectorAll('[data-post-box]').forEach(box => {
    const edit = edits.get(box.dataset.postBox), open = String(!pressing.has(box.dataset.postBox));
    if (edit && box.innerHTML !== edit.html) box.innerHTML = edit.html;
    if (box.contentEditable !== open) box.contentEditable = open;
  });
  document.querySelectorAll('[data-waits]').forEach(card => {
    const key = card.dataset.waits, doing = pressing.get(key), problem = card.querySelector('[role=alert]'), why = problems.get(key) || '';
    card.querySelectorAll('[data-answer]').forEach(button => {
      button.textContent = doing === button.dataset.answer && button.dataset.busy || button.dataset.says;
      if (doing) button.setAttribute('aria-disabled', 'true');
      else button.removeAttribute('aria-disabled');
    });
    if (problem.textContent !== why) problem.textContent = why;
    problem.hidden = !why;
  });
}

function keepEdit(box) {
  const words = boxMarkdown(box), was = document.createElement('div');
  was.innerHTML = drawn(box.dataset.was);
  edits.set(box.dataset.postBox, { html: box.innerHTML, shown: box.innerText.trim(), ...(words === boxMarkdown(was) ? {} : { words }) });
  syncPosts();
}

export function watchBoxes(root, options) {
  for (const [type, act] of [['keydown', slackEditorKeydown], ['paste', slackEditorPaste], ['beforeinput', slackEditorBeforeInput], ['input', (event, box) => keepEdit(box)]]) {
    root.addEventListener(type, event => {
      const box = event.target.closest?.('[data-post-box]');
      if (box) act(event, box);
    }, options);
  }
}

// A post's words on their own, as the bell shows them: what it says, then what a run would read.
export const wordsNow = item => [edits.get(postKey(item))?.shown ?? messageWords(item.post.parts), dataWords(item.post)].filter(Boolean);
export const pressOn = item => pressing.get(postKey(item));

// Presses Post or Skip. Resolves once it is answered, and rejects with why
// nothing was sent, in which case the post still waits.
export async function answerPost(item, action) {
  const key = postKey(item), text = action === 'send' ? edits.get(key)?.words : undefined;
  pressing.set(key, action);
  problems.delete(key);
  syncPosts();
  try {
    const done = await askAutomations(action, { id: item.rule, event: item.event, step: item.step, ...(text === undefined ? {} : { text }) });
    edits.delete(key);
    return done;
  } catch (error) {
    problems.set(key, error.message);
    throw error;
  } finally {
    pressing.delete(key);
    syncPosts();
  }
}

// Says where it went, or what an earlier press did. A Skip needs no answer: the post is
// gone, unless an earlier press may have sent it.
export function sayAnswered(item, action, { said, url, unsure, again }) {
  if (action === 'skip' && !again && !unsure) return;
  const label = openIn(item.post.service), opens = url?.startsWith('#') ? { label, onClick: () => go(url) } : { label, href: url };
  toast(said, { tone: unsure ? 'error' : 'success', actions: url ? [opens] : [], ...(unsure ? { duration: Infinity } : {}) });
}

// The pop-up. It stays until one of its buttons has done its work or it is
// closed, and closing it leaves the post waiting in the bell and on its page.
export async function popUpPost(item) {
  await noticeStyle();
  const key = item.test ? 'test' : postKey(item), words = askWords(item.post);
  popUps.get(key)?.dismiss();
  const host = document.createElement('div'), mark = document.createElement('span');
  host.innerHTML = boxHtml(item.post, key) + dataHtml(item.post);
  mark.innerHTML = serviceMark(item.post.service);
  watchBoxes(host);
  let shown = null;
  const buttons = (doing = '') => [
    { label: doing === 'send' ? words.busy : words.button, disabled: Boolean(doing), dismiss: false, onClick: () => press('send') },
    { label: 'Skip', title: 'Nothing is sent', disabled: Boolean(doing), dismiss: false, onClick: () => press('skip') },
  ];
  async function press(action) {
    if (item.test) {
      shown.dismiss();
      toast('That was a test, so nothing was sent');
      return;
    }
    if (pressOn(item)) return;
    shown.update({ actions: buttons(action), detail: words.note, tone: 'info' });
    try {
      const done = await answerPost(item, action);
      shown.dismiss();
      sayAnswered(item, action, done);
    } catch (error) {
      shown.update({ actions: buttons(), detail: error.message, tone: 'error' });
    }
  }
  shown = toast(words.title, { kind: 'prose', icon: mark.firstElementChild, description: item.from, content: host, detail: words.note,
    duration: Infinity, actions: buttons(), onDismiss: () => { edits.delete('test'); if (popUps.get(key) === shown) popUps.delete(key); } });
  popUps.set(key, shown);
  syncPosts();
}

// The posts that wait now, in any window. A pop-up whose post was answered
// somewhere else closes, and what this window kept about it goes.
export function closeAnswered(items) {
  const waits = new Set(['test', ...items.map(postKey), ...pressing.keys()]);
  for (const [key, shown] of [...popUps]) if (!waits.has(key)) shown.dismiss();
  for (const kept of [edits, problems]) for (const key of [...kept.keys()]) if (!waits.has(key)) kept.delete(key);
}
