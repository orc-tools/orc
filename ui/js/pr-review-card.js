import { refresh, reflectRunChange } from './panel-navigation.js';
import { EDIT_ICON, EXTERNAL_ICON, esc, focusControl, runs, setRuns, submitChord, toast } from './core.js';
import { ATTACH_ICON } from './prompt-composer.js';
import { offerUndo } from './undo-history.js';
import { emojiReady, emojifyHtml, loadGithubEmoji, wireEmojiSuggest } from './github-emoji.js';
import { fillPrAbout, prAboutHtml } from './pr-about.js';
import { DRAFT_FILE, cards, postedReviews, rememberReviewCard, reviewDay, reviewedAgainIn, withPostedReview, reviewTabHref } from './pr-review-state.js';
export { REVIEW_KEY, roundCards, rememberReviewCard, holdPostedReviews, prDraftFile, prReviewState, prReviewCardPending, reviewTabAvailable, reviewTabHref } from './pr-review-state.js';

// Your review of a colleague's PR, in Chat (ui/pr_review_draft.py). Once Answer
// mode has walked the drafted comments, this card holds one line for the note
// (its pencil writes the note in place) and one for each comment (its pencil
// opens that comment's box in the tab), the review's one GitHub write (its three post
// buttons) and Open review, which goes to the run's Your review tab
// (pr-review-tab.js), where each comment sits under its code to edit. The card
// is three parts: the heading with Open review, the rows, and a foot that says
// what posts beside the buttons that post it. The card
// shares the chat's #answer-card slot with Answer mode's invitation, which
// shows while the draft is still drafting. The tab and the card share one
// model per run, so a post from either shows on both.

const EVENTS = [['REQUEST_CHANGES', 'Request changes'], ['COMMENT', 'Comment'], ['APPROVE', 'Approve']];
const POSTED = { REQUEST_CHANGES: 'Changes requested', COMMENT: 'Commented', APPROVE: 'Approved' };
// GitHub's upload endpoint takes these (GITHUB_IMAGE_TYPES in ui/pr_review_draft.py).
const IMAGE_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp';
export const MAX_IMAGES = 10;

function showPostedInSidebar(runId, posted) {
  postedReviews.set(runId, posted);
  setRuns(runs.map(item => item.id === runId ? withPostedReview(item, posted) : item));
  reflectRunChange(runId);
  refresh({ force: true });
}

function fileKey(run) {
  const file = (run.files || []).find(item => item.path === DRAFT_FILE);
  return JSON.stringify([run.id, file?.size ?? null, file?.mtime ?? null]);
}

async function fetchModel(runId) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/pr-review`, { cache: 'no-store' });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Could not load your review.');
  return body;
}

// A review on GitHub stays there, so a model read before the post landed
// (the run list noticed the draft change first) never takes the card back to
// ready to post.
// The Your review tab shows once the model says the review is ready, so a
// change of state tells the run view to draw its tabs again.
function load(entry, runId) {
  const before = entry.model?.state || 'none';
  const version = ++entry.version;
  return fetchModel(runId).then(model => {
    if (version !== entry.version) return;
    if (entry.model?.state === 'posted' && model.state !== 'posted' && entry.model.round === model.round) return;
    entry.model = model;
    entry.error = '';
  }, error => {
    if (version !== entry.version) return;
    if (!entry.model) entry.error = error.message;
  }).then(() => {
    if (version !== entry.version) return;
    if ((entry.model?.state || 'none') !== before) reflectRunChange(runId);
  });
}

export function entryFor(runId) {
  let entry = cards.get(runId);
  if (!entry) {
    // `editing` is the tab's open box; `cardEditing` is the card's note box.
    entry = { runId, key: null, version: 0, loading: null, model: null, error: '', editing: null, editImages: [], saving: false, saveError: '', cardEditing: false, cardSaveError: '', posting: null, postError: '' };
  }
  rememberReviewCard(cards, runId, entry);
  return entry;
}

// Fetches the model again, such as after Answer mode saved its answers.
export function reloadPrReview(runId) {
  return load(entryFor(runId), runId);
}

// Makes sure the model for this version of the draft is loading or loaded. The
// entry lives on across versions, so an edit or a post under way survives the
// file changing under it. Chat's card and the side panel's Review tab both
// read it, so everyone who asks while it loads hears when it arrives.
export function loadPrReview(run, onLoad) {
  const key = fileKey(run);
  const entry = entryFor(run.id);
  if (entry.key !== key) {
    entry.key = key;
    const loading = load(entry, run.id).finally(() => { if (entry.loading === loading) entry.loading = null; });
    entry.loading = loading;
  }
  entry.loading?.then(onLoad);
  return entry;
}

export function syncPrReviewCard(host, run, isCurrent) {
  const entry = loadPrReview(run, () => {});
  entry.isCardCurrent = isCurrent;
  paint(host, run, entry);
}

const imageUrl = (runId, image) =>
  `/runs/${encodeURIComponent(runId)}/attachments/${encodeURIComponent(image.slice('attachments/'.length))}`;

// A note's or comment's saved images. In the editor each has Remove.
export function imagesHtml(runId, images, removable) {
  if (!images?.length) return '';
  return `<ul class="prr-images" aria-label="Images">${images.map((image, index) => `<li>
      <a href="${esc(imageUrl(runId, image))}" target="_blank" rel="noopener"><img src="${esc(imageUrl(runId, image))}" alt="Image ${index + 1}" loading="lazy"></a>
      ${removable ? `<button type="button" class="prr-link" data-prr-remove-image="${esc(image)}">Remove<span class="sr-only"> image ${index + 1}</span></button>` : ''}
    </li>`).join('')}</ul>`;
}

// The editor both PR cards use for a note, a comment or a reply. Its buttons
// are the same compact design-system buttons as the card's footer, so every
// theme colours them. <orc-button> is not a form control, so wireReplyEditor
// has Save submit the form itself. `images` (the review card only) gives it
// the shared image tray (ATTACHMENTS_JS in ui/serve.py lists
// #prr-edit[data-prr-images]): paste, drop or the paperclip, with the images
// already saved listed under the box, where they post. `id` sets apart the
// boxes of a card that can have several open.
export function replyEditorHtml(target, label, text, entry, saveLabel, images = null, id = 'prr-edit') {
  const pictures = images ? imagesHtml(entry.runId, images, true) : '';
  const attach = images ? `<orc-icon-button label="Attach images" size="compact" data-prr-attach>${ATTACH_ICON}</orc-icon-button>
      <input type="file" accept="${IMAGE_ACCEPT}" multiple hidden data-prr-file>
      <span class="prr-reply-hint">Paste or drop an image. It uploads to GitHub when you post the review.</span>` : '';
  return `<form class="prr-reply is-editing" data-prr-save="${esc(target)}">
      <label class="prr-reply-label" for="${esc(id)}">${label}</label>
      <textarea id="${esc(id)}" rows="3" maxlength="65536"${images ? ' data-prr-images' : ''}>${esc(text)}</textarea>
      ${pictures}
      <p class="prr-save-error" role="alert">${esc(entry.saveError)}</p>
      <span class="prr-reply-actions">${attach}<orc-button variant="secondary" size="compact" data-prr-cancel>Cancel</orc-button><orc-button variant="primary" size="compact" data-prr-submit${entry.saving ? ' disabled' : ''}>${entry.saving ? 'Saving…' : saveLabel}</orc-button></span>
    </form>`;
}

export function wireReplyEditor(host, save) {
  const form = host.querySelector('[data-prr-save]');
  if (!form) return;
  form.onsubmit = event => { event.preventDefault(); save(form); };
  const submit = form.querySelector('[data-prr-submit]');
  submit.onclick = () => form.requestSubmit();
  submitChord(form.querySelector('textarea'), () => submit);
  wireEmojiSuggest(form.querySelector('textarea'));
}

// Paints the card again once GitHub's emoji list arrives, so saved text shows
// its emoji. Both PR cards use it; `paint` checks the card is still showing.
// Their signatures leave the list out while a box is open, so it arriving
// never swaps the box (and its caret) under you; closing it repaints.
export function repaintWithEmoji(paint) {
  if (!emojiReady()) loadGithubEmoji(paint);
}

// GitHub takes a Comment or Request changes review only with words in it
// (post_payload in ui/pr_review_draft.py); Approve can go bare.
export const canPost = (event, model) => event === 'APPROVE' || reviewHasWords(model);

const keptWithWords = model => (model.comments || []).filter(comment => comment.kept && (comment.body || comment.images?.length));
export const reviewHasWords = model => !!(model.note || model.noteImages?.length || keptWithWords(model).length);

// A file named by its last part and the line, as on the card's rows.
export function shortWhere(comment) {
  if (!comment.path) return '';
  const name = comment.path.split('/').pop();
  return `<code class="prr-at" title="${esc(comment.path)}">${esc(name)}${comment.line ? `:${comment.line}` : ''}</code>`;
}

export const imagesWord = count => count === 1 ? '1 image' : `${count} images`;

function noteRowHtml(model, entry) {
  if (entry.cardEditing) {
    const box = { runId: entry.runId, saving: entry.saving, saveError: entry.cardSaveError };
    return `<li class="prr-row is-editing" data-comment="note">${replyEditorHtml('note', 'Your note', model.note || '', box, 'Save')}</li>`;
  }
  const noteImages = model.noteImages?.length || 0;
  const locked = model.state === 'posted' || !!entry.posting;
  const what = '<span class="prr-row-what">Your note</span>';
  // With no note, the row is the button that adds one; the pencil sits
  // straight after a note that is there.
  if (!model.note && !noteImages) {
    const add = locked ? '<span class="prr-row-text prr-empty">None</span>'
      : `<button type="button" class="prr-add-note" data-prr-card-edit>${EDIT_ICON}<span>Add a note</span></button>`;
    return `<li class="prr-row" data-comment="note">${what}${add}</li>`;
  }
  const note = `<span class="prr-row-text">${model.note ? emojifyHtml(model.note) : imagesWord(noteImages)}</span>`;
  const pencil = locked ? ''
    : `<orc-icon-button class="prr-row-edit" label="Edit your note" size="compact" data-prr-card-edit>${EDIT_ICON}</orc-icon-button>`;
  return `<li class="prr-row" data-comment="note">${what}${note}${pencil}</li>`;
}

function rowsHtml(model, entry) {
  const rows = [noteRowHtml(model, entry)];
  const sep = '<span class="prr-sep" aria-hidden="true"> · </span>';
  const locked = model.state === 'posted' || !!entry.posting;
  for (const comment of model.comments || []) {
    const images = comment.images?.length || 0;
    const words = comment.body ? `${sep}${emojifyHtml(comment.body)}` : images ? `${sep}${imagesWord(images)}` : '';
    // A kept comment's pencil, at the row's right end, opens its box in the tab.
    const pencil = locked ? ''
      : `<orc-icon-button class="prr-row-edit prr-row-jump" label="Edit comment: ${esc(comment.header)}" size="compact" data-prr-edit-comment="${esc(comment.id)}">${EDIT_ICON}</orc-icon-button>`;
    rows.push(comment.kept
      ? `<li class="prr-row" data-comment="${esc(comment.id)}"><span class="prr-row-what">Comment</span><span class="prr-row-text"><strong>${esc(comment.header)}</strong>${words}</span>${shortWhere(comment)}${pencil}</li>`
      : `<li class="prr-row is-dropped" data-comment="${esc(comment.id)}"><span class="prr-row-what">Dropped</span><span class="prr-row-text">${esc(comment.header)}</span>${shortWhere(comment)}</li>`);
  }
  const slack = model.state === 'posted' ? slackDoneHtml(model, entry) : '';
  if (slack) rows.push(`<li class="prr-row is-slack"><span class="prr-row-what">Slack</span>${slack}</li>`);
  return `<ul class="prr-rows" aria-label="What the review holds">${rows.join('')}</ul>`;
}

// What the post buttons send, naming only what is there: the sentence says
// the words go too, so the buttons keep GitHub's short names.
export function postDetail(model) {
  const kept = keptWithWords(model);
  const images = (model.noteImages?.length || 0) + kept.reduce((sum, comment) => sum + (comment.images?.length || 0), 0);
  const parts = [];
  if (model.note || model.noteImages?.length) parts.push('your note');
  if (kept.length) parts.push(kept.length === 1 ? '1 comment' : `${kept.length} comments`);
  if (images) parts.push(imagesWord(images));
  if (!parts.length) return 'Approve posts on its own, as you, then settles this run. Add a note to comment or request changes.';
  return `Posts ${parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]}, as you, then settles this run`;
}

// The verdict GitHub holds, linking to the review there. It keeps the colour of
// the words around it: a theme's link colour can be red, which reads as a fail.
function verdictHtml(posted, words) {
  if (!posted.url) return words;
  return `<a class="prr-verdict-link" href="${esc(posted.url)}" target="_blank" rel="noopener" title="Open your review on GitHub">${words}${EXTERNAL_ICON}</a>`;
}

// The review's three post buttons and what they post. The card puts the
// sentence first and the buttons together at the right; the tab's bar keeps
// the buttons first. Once posted the tab's bar says where it went; the card
// says so in its heading and rows instead, so it has no foot.
export function footHtml(model, entry, { card = false } = {}) {
  if (model.state === 'posted') {
    if (card) return '';
    const posted = model.posted || {};
    return `<div class="prr-foot"><span class="prr-posted">Your review is on GitHub: ${verdictHtml(posted, POSTED[posted.event] || 'Posted')}</span>${slackDoneHtml(model, entry)}</div>`;
  }
  const posting = !!entry.posting;
  const buttons = EVENTS.map(([event, name]) => {
    const primary = event === model.recommended;
    const off = posting || !canPost(event, model);
    return `<orc-button variant="${primary ? 'primary' : 'secondary'}" size="compact" data-prr-post="${event}"${off ? ' disabled' : ''}>${entry.posting === event ? 'Posting…' : name}</orc-button>`;
  }).join('');
  const error = entry.postError || model.lastError?.message || '';
  const detail = `<span class="prr-detail">${postDetail(model)}</span>`;
  return `${error ? `<p class="prr-post-error" role="alert">${esc(error)}</p>` : ''}
    <div class="prr-foot">${card ? `${detail}<span class="prr-post">${buttons}</span>` : `${buttons}${detail}`}</div>`;
}

// Once you approve, the PR's Slack post that has your picked-up reaction
// (model.slack, from pr_manager.done_offer): a button that adds your done
// reaction in place of the picked-up one, or a line saying it is there. Orc adds
// nothing to Slack until you click, unless you turned on "Add Done for me" in
// Slack settings.
const slackOf = model => (model?.posted?.event === 'APPROVE' && model.slack) || null;
export function slackDoneHtml(model, entry) {
  const slack = slackOf(model);
  if (!slack) return '';
  const where = `its post in #${esc(slack.channel)}`;
  if (slack.added) return `<span class="prr-slack">${esc(slack.done)} added in #${esc(slack.channel)}</span>`;
  if (entry.slackDismissed || slackDismissed(model)) return '';
  const error = entry.slackError || slack.error || '';
  const adding = !!entry.slackAdding;
  return `<span class="prr-slack">${error ? `<span class="prr-slack-error" role="alert">${esc(error)}</span>` : `Your ${esc(slack.pickedUp)} is on ${where}.`}</span>
    <span class="prr-post"><orc-button variant="ghost" size="compact" data-prr-slack="dismiss"${adding ? ' disabled' : ''}>Not now</orc-button><orc-button variant="secondary" size="compact" data-prr-slack="done"${adding ? ' disabled' : ''}>${adding ? 'Adding…' : `Add ${esc(slack.done)} in Slack`}</orc-button></span>`;
}

// The same offer on the notice that says the review settled (finish-notice.js).
export function slackOffer(runId) {
  const entry = cards.get(runId);
  const slack = slackOf(entry?.model);
  if (!slack || slack.added || entry.slackDismissed || slackDismissed(entry.model)) return null;
  return { label: `Add ${slack.done} in Slack`, title: `Your ${slack.pickedUp} is on its post in #${slack.channel}`,
    press: async () => {
      await addDoneInSlack(entry, () => reflectRunChange(runId));
      if (entry.slackError) toast(entry.slackError, { tone: 'error' });
      else toast(`${slack.done} added in #${slack.channel}`, { tone: 'success' });
    } };
}

// Not now hides the offer for that pull request on this browser.
const SLACK_DISMISSED = 'orc.prr-slack-dismissed';
function slackDismissed(model) {
  try { return (JSON.parse(localStorage.getItem(SLACK_DISMISSED) || '[]') || []).includes(model.pr); } catch { return false; }
}
function dismissSlack(model, dismissed) {
  try {
    const kept = (JSON.parse(localStorage.getItem(SLACK_DISMISSED) || '[]') || []).filter(pr => pr !== model.pr).slice(-49);
    localStorage.setItem(SLACK_DISMISSED, JSON.stringify(dismissed ? [...kept, model.pr] : kept));
  } catch { /* private mode: the offer only stays hidden until a reload */ }
}

async function addDoneInSlack(entry, repaint) {
  if (entry.slackAdding) return;
  entry.slackAdding = true;
  entry.slackError = '';
  repaint();
  try {
    const response = await fetch('/api/prs/done', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: entry.model.pr }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Slack did not take the reaction.');
    entry.model.slack = result.done || { ...entry.model.slack, added: true, error: '' };
  } catch (error) {
    entry.slackError = error.message;
  } finally {
    entry.slackAdding = false;
    repaint();
  }
}

// The PR number in the review's heading, as a link to the PR on GitHub. A
// draft without a GitHub address keeps the number as plain text. Its name
// stays the visible number, so the heading still reads "Your review of PR #512".
const GITHUB_PR = /^https:\/\/github\.com\/[^/\s"<>]+\/[^/\s"<>]+\/pull\/\d+\/?$/;
export function prNumberHtml(model) {
  const number = `#${model.number}`;
  if (!GITHUB_PR.test(String(model.pr || ''))) return number;
  return `<a class="prr-number" href="${esc(model.pr)}" target="_blank" rel="noopener" title="Open pull request ${number} on GitHub">${number}${EXTERNAL_ICON}</a>`;
}

// The reviews of this PR before and after this one, each a run of its own.
function otherReviewsHtml(run) {
  const { previous } = run.meta?.review || {};
  const next = reviewedAgainIn(run.id, runs);
  const link = (id, text) => `<a class="prr-link" href="#${esc(encodeURIComponent(id))}">${esc(text)}</a>`;
  const day = reviewDay(previous?.at);
  const lines = [previous?.runId && `Carries on from ${link(previous.runId, day ? `your review of ${day}` : 'your last review')}`,
    next && link(next.id, 'Reviewed again')].filter(Boolean);
  return lines.length ? `<p class="prr-others">${lines.join(' · ')}</p>` : '';
}

function cardHtml(model, entry, run) {
  const runId = run.id;
  const posted = model.state === 'posted';
  const who = model.authorName || model.author;
  const open = `<orc-button variant="secondary" size="compact" class="prr-open" data-prr-open="${esc(reviewTabHref(runId))}">Open review</orc-button>`;
  const { event } = model.posted || {};
  const verdict = posted ? `<span class="prr-verdict"${event === 'APPROVE' ? ' data-tone="ok"' : ''}>${verdictHtml(model.posted || {}, POSTED[event] || 'Posted')}</span>` : '';
  const meta = [verdict, who ? `for ${esc(who)}` : '', posted ? '' : 'ready to post'].filter(Boolean).join(' · ');
  return `<div class="prr is-review${posted ? ' is-posted' : ''}" role="region" aria-label="Your review of PR #${model.number}">
    <div class="prr-top"><span class="prr-dot${posted ? '' : ' is-ready'}" aria-hidden="true"></span><span class="prr-head"><strong>Your review of PR ${prNumberHtml(model)}</strong>${meta ? `<span class="prr-meta">${meta}</span>` : ''}</span>${open}</div>
    ${posted ? '' : prAboutHtml(model.purpose)}
    ${otherReviewsHtml(run)}
    ${rowsHtml(model, entry)}
    ${footHtml(model, entry, { card: true })}
  </div>`;
}

function paint(host, run, entry) {
  const model = entry.model;
  const signature = JSON.stringify([!entry.cardEditing && emojiReady(), model, entry.error, entry.posting, entry.postError,
    entry.cardEditing, entry.saving, entry.cardSaveError, entry.slackAdding, entry.slackError, entry.slackDismissed, otherReviewsHtml(run)]);
  if (host.dataset.signature === signature && !host.hidden) return;
  host.dataset.signature = signature;
  const draft = host.querySelector('.prr-row.is-editing textarea')?.value;
  // The saved note comes back as a new draft and paints the card again; the
  // pencil keeps focus through it.
  const pencilFocused = !!document.activeElement?.closest?.('[data-prr-card-edit]') && host.contains(document.activeElement);
  const repaint = () => { if (cards.get(run.id) === entry && entry.isCardCurrent?.()) paint(host, run, entry); };
  repaintWithEmoji(repaint);
  const scroller = host.closest('.chat-scroll');
  const following = scroller && !scroller._chatFollowEnd && scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
  host.hidden = !model;
  host.innerHTML = model ? cardHtml(model, entry, run) : '';
  if (scroller?._chatFollowEnd) scroller._chatFollowEnd();
  else if (following) scroller.scrollTop = scroller.scrollHeight;
  if (model) fillPrAbout(host, run.id, model.pr);
  wirePostButtons(host, run, entry, repaint);
  wireCardNote(host, run, entry, repaint, draft);
  if (pencilFocused) focusControl(host.querySelector('[data-prr-card-edit]'));
  const open = host.querySelector('[data-prr-open]');
  if (open) open.onclick = () => { location.hash = open.dataset.prrOpen.slice(1); };
  // The tab opens this comment's box when it next draws (pr-review-tab.js).
  host.querySelectorAll('[data-prr-edit-comment]').forEach(pencil => {
    pencil.onclick = () => {
      entry.openEdit = pencil.dataset.prrEditComment;
      location.hash = reviewTabHref(run.id).slice(1);
    };
  });
}

// The note row's pencil opens a box for the note in the card; Save writes it
// to the draft as the tab's Edit does, and Cancel puts the line back.
function wireCardNote(host, run, entry, repaint, draft) {
  const pencil = host.querySelector('[data-prr-card-edit]');
  if (pencil) {
    pencil.onclick = () => {
      entry.cardEditing = true;
      entry.cardSaveError = '';
      repaint();
    };
  }
  const editor = host.querySelector('.prr-row.is-editing textarea');
  if (!editor) return;
  if (draft != null) editor.value = draft;
  editor.focus({ preventScroll: true });
  const close = () => {
    entry.cardEditing = false;
    entry.cardSaveError = '';
    repaint();
    focusControl(host.querySelector('[data-prr-card-edit]'));
  };
  host.querySelector('[data-prr-cancel]').onclick = close;
  wireReplyEditor(host, async form => {
    if (entry.saving) return;
    entry.saving = true;
    entry.cardSaveError = '';
    repaint();
    try {
      await saveReviewBody(run, entry, 'note', form.querySelector('textarea').value);
      entry.saving = false;
      close();
    } catch (error) {
      entry.saving = false;
      entry.cardSaveError = error.message;
      repaint();
    }
  });
}

// Saves the note or one comment's words, and its images when given, then
// puts them on the model both the card and the tab draw.
export async function saveReviewBody(run, entry, target, body, images = null) {
  const result = await sendReviewChange(run, entry, images ? { target, body, images } : { target, body });
  const saved = Array.isArray(result.images) ? result.images : images;
  // The server drops the last failed post's error with any change.
  entry.model.lastError = null;
  if (target === 'note') {
    entry.model.note = body.trim();
    if (saved) entry.model.noteImages = saved;
    return;
  }
  const comment = entry.model.comments.find(item => item.id === target);
  if (comment) {
    comment.body = body.trim();
    if (saved) comment.images = saved;
  }
}

// The three post buttons, on the card or the tab; `repaint` draws the place
// they were pressed in again.
export function wirePostButtons(host, run, entry, repaint) {
  host.querySelectorAll('[data-prr-post]').forEach(button => {
    button.addEventListener('click', () => postReview(run, entry, button.dataset.prrPost, repaint));
  });
  host.querySelectorAll('[data-prr-slack]').forEach(button => {
    button.addEventListener('click', () => {
      if (button.dataset.prrSlack === 'done') return addDoneInSlack(entry, repaint);
      const dismiss = on => {
        entry.slackDismissed = on;
        dismissSlack(entry.model, on);
        repaint();
        reflectRunChange(run.id);
      };
      const dismissed = () => entry.slackDismissed || slackDismissed(entry.model);
      dismiss(true);
      offerUndo({ key: `slack:${entry.model.pr}`, title: 'Hid the Slack reaction', back: 'The Slack reaction is back',
        stands: dismissed, undo: () => dismiss(false), canRedo: () => !dismissed(), redo: () => dismiss(true) });
    });
  });
}

export async function sendReviewChange(run, entry, payload) {
  entry.version++;
  const response = await fetch(`/runs/${encodeURIComponent(run.id)}/pr-review`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, digest: entry.model.digest }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'Could not save that change.');
  entry.version++;
  if (result.digest) entry.model.digest = result.digest;
  return result;
}

async function postReview(run, entry, event, repaint) {
  if (entry.posting) return;
  entry.posting = event;
  entry.postError = '';
  entry.editing = null;
  repaint();
  try {
    const response = await fetch(`/runs/${encodeURIComponent(run.id)}/pr-review-post`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, digest: entry.model.digest }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Could not post the review.');
    entry.version++;
    entry.model.state = 'posted';
    entry.model.posted = { event: result.event || event, url: result.url || null };
    entry.model.slack = result.slack || null;
    entry.model.lastError = null;
    showPostedInSidebar(run.id, { ...entry.model.posted, at: result.at || new Date().toISOString() });
  } catch (error) {
    entry.postError = error.message;
  } finally {
    entry.posting = null;
    repaint();
  }
}
