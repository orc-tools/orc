// Notes on Plan and Pull request. On Plan the reader clicks any text
// and writes a note on it, or types in the chat box along the foot of the
// plan, and Revise plan sends both together. A click on a picture opens it
// in the picture viewer (ui/js/palette.js), which steps through every picture
// on the plan and, with its own Annotate switch on, takes a note on the spot
// clicked (planPictureNotes below). The plan run revises the plan and answers
// each one (skills/_shared/artifact-feedback.md). Notes are kept by the server
// as artifact feedback on the planning page, so they survive a reload and
// reach the run's session as one batch.
import { CARD_CHEVRON, CARD_FOLD_TIMING } from './chat-card.js';
import { attachmentLine, chatTabAvailable, uncertainReply } from './chat-timeline.js';
import { bindChatSkills } from './chat-skills.js';
import { CHAT_KEY, announce, esc, showToast, submitChord, submitKey, touchKeyboard } from './core.js';
import { uncoverChat } from './panel-navigation.js';
import { harnessMark, modelAgent } from './agent-marks.js';
import { sessionModelBadge, sessionModelPillHtml } from './launch-options.js';
import { PHONE_MEDIA } from './layout-media.js';
import { planBuildDraftKey, planDraftJoin, planDraftKey } from './plan-model.js';
import { documentNoteDraft, planNotesUndo, postPlanNote } from './plan-revise.js';
import { expirePlanRevision, syncPlanRevision } from './plan-starts.js';
import { reducedMotion } from './motion.js';
import { forgetUndoGroup, offerUndo, refusedForGood } from './undo-history.js';
import { ATTACH_ICON, ATTACH_LABEL, autoGrow, bindPromptComposer, composerText, limitTrayImages, promptComposerHtml, trayImages } from './prompt-composer.js';
import { bindDictation, cancelDictation, canFinishDictation, finishDictation } from './secondary-screens.js';
import { readSessionDraft, saveSessionDraft } from './session-draft.js';
import {
  NOTE_IMAGES_MAX, QUOTE_LIMIT,
  feedbackBatchModel, feedbackBatchPreview, noteImages, openNoteImages,
  planBoxAction, planNoteAnchor, planNoteBodyHtml, planNoteImagePath,
  planNoteImageUrl, planNoteImagesCount, planNoteLabel, planNoteQuote,
  planNotesChatHash, planNotesCount, planNotesElapsed, planNotesModel,
  planNotesOutcomes, planNotesTurn, planPictureNotes, planSavedSummary,
  planNoteAttachmentsLabel, planPlainText, planSavedNotes, planRevisionTime, planStateHtml, sentNotesHtml,
} from './plan-notes-model.js';
export {
  NOTE_IMAGES_MAX, feedbackBatchModel, feedbackBatchPreview, noteImages,
  openNoteImages, planNoteAnchor, planNoteImagePath, planNoteImageUrl,
  planNoteImagesCount, planNoteQuote, planNotesChatHash, planNotesCount,
  planNotesElapsed, planNotesModel, planNotesOutcomes, planNotesTurn,
  planPictureNotes, planRevisionTime,
  sentNotesHtml,
};

// The parts of a plan a note can name. A list item or cell holds its own
// paragraphs, so the innermost one clicked is the part.
const NOTE_BLOCKS = 'p, li, blockquote, pre, td, th, h2, h3, h4';
const NOTE_REGIONS = '.plan-lede, .plan-doc, .design-brief';
const NOT_A_PART = 'a, button, orc-button, orc-copy-button, [data-plan-live], summary, [slot="summary"], input, textarea, select, .plan-note-form, .plan-note-mark, .plan-note-pin, .plan-section-notes-badge';
const OPEN_TIP = 'Click to open · ← → between pictures';
const OPEN_NOTE_TIP = 'Click to open, then turn on Annotate to leave a note on a spot';

// ---------- the page ----------

// A small picture of a note's first image and how many it has; a click
// opens them all in the picture viewer.

const FOLD_ICON = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const CHAT_ICON = '<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 3h4.5v4.5M9 3L3.5 8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// The fold arrow at the end of the box's first row, drawn as the cards above
// Chat's message box draw theirs (ui/js/chat-card.js). It folds the whole box
// to one row of its own, and opens it again as it was.
function collapseHtml(minimized) {
  return `<button type="button" class="plan-notes-collapse" data-plan-notes-collapse aria-expanded="${!minimized}" aria-label="${minimized ? 'Show notes' : 'Minimize notes'}">${CARD_CHEVRON}</button>`;
}

const chatLink = (runId, sent) =>
  `<a class="plan-notes-chat" href="${esc(planNotesChatHash(runId, sent.chatBatchId || sent.id))}">Open in Chat ${CHAT_ICON}</a>`;

// The count and outcomes a folded set of answers shows on its heading line.
const outcomesHtml = items => `${planNotesCount(items.length)} · ${
  planNotesOutcomes(items).map(({ status, label }) => planStateHtml(status, label)).join(', ')}`;

// Every revision before the current one, folded to one line under Earlier
// revisions until the reader opens it. Each opens to its notes and Orc's
// answers, laid out as the current answers are.
function earlierHtml(runId, earlier, open, opened, end = '') {
  if (!earlier.length) return '';
  const rows = open ? `<ol class="plan-notes-revisions" aria-label="Earlier revisions">${earlier.map(revision => {
    const shown = opened.has(revision.chatBatchId);
    const time = planRevisionTime(revision.doneAt || revision.sentAt);
    return `<li>
      <div class="plan-notes-answers-head plan-notes-revision-head">
        <button type="button" class="plan-notes-fold" data-plan-notes-revision="${esc(revision.chatBatchId)}" aria-expanded="${shown}"><span class="plan-notes-fold-icon" aria-hidden="true">${FOLD_ICON}</span><span class="plan-notes-subtitle">Revision ${revision.n}</span><span class="plan-notes-fold-meta"> · ${outcomesHtml(revision.items)}${time ? ` · ${esc(time)}` : ''}</span></button>
        ${chatLink(runId, revision)}
      </div>${shown ? sentNotesHtml(runId, revision.items) : ''}
    </li>`;
  }).join('')}</ol>` : '';
  return `<section class="plan-notes-earlier">
      <div class="plan-notes-answers-head plan-notes-earlier-head">
        <button type="button" class="plan-notes-fold" data-plan-notes-earlier aria-expanded="${open}"><span class="plan-notes-fold-icon" aria-hidden="true">${FOLD_ICON}</span><span class="plan-notes-subtitle">Earlier revisions</span><span class="plan-notes-fold-meta"> · ${earlier.length}</span></button>${end}
      </div>${rows}
    </section>`;
}

// Orc's answers to the last batch. A click anywhere on their heading row folds
// them to one line, the count and outcomes, so they stop covering the plan;
// Open in Chat goes to the turn where Orc took the notes.
function answersHtml(runId, sent, folded, end = '') {
  const summary = folded ? `<span class="plan-notes-fold-meta"> · ${outcomesHtml(sent.items)}</span>` : '';
  return `<div class="plan-notes-answers-head" data-plan-notes-current>
      <button type="button" class="plan-notes-fold" data-plan-notes-fold aria-expanded="${!folded}"><span class="plan-notes-fold-icon" aria-hidden="true">${FOLD_ICON}</span><span class="plan-notes-subtitle">Orc's answers</span>${summary}</button>
      ${chatLink(runId, sent)}${end}
    </div>${folded ? '' : `
    ${sentNotesHtml(runId, sent.items)}`}`;
}

// The tray glides between the heights it had before and after the answers
// fold, at the pace the run chat's cards fold (ui/js/chat-card.js). Folding,
// the answers that went (`gone`) stay in place, out of reach and hidden from
// screen readers, shrinking and fading; opening, the new answers grow and fade
// in. Each starts from the height its list stood at (`listFrom`), so a click
// mid-motion turns back from there. Whatever sits below them in the tray slides
// with them. The tray holds data-folding while it moves. Returns what stops the
// motion at once, leaving the tray as paint() drew it.
function animateAnswersFold(tray, { from, listFrom, gone }) {
  const head = tray.querySelector('[data-plan-notes-current]');
  const to = tray.getBoundingClientRect().height;
  if (!head || !tray.animate || from === to) return () => {};
  const gap = parseFloat(getComputedStyle(tray).rowGap) || 0;
  const timing = { ...CARD_FOLD_TIMING, fill: 'both' };
  const list = gone || head.nextElementSibling;
  if (gone) {
    gone.inert = true;
    gone.setAttribute('aria-hidden', 'true');
    head.after(gone);
  }
  // A list of no height still has the tray's gap after it: the margin takes it back.
  const shut = { height: '0px', opacity: 0, marginBottom: `${-gap}px` };
  const start = listFrom ? { height: `${listFrom}px`, opacity: gone ? 1 : 0, marginBottom: '0px' } : shut;
  const end = gone ? shut : { height: `${list?.getBoundingClientRect().height ?? 0}px`, opacity: 1, marginBottom: '0px' };
  tray.toggleAttribute('data-folding', true);
  const motions = [
    tray.animate({ height: [`${from}px`, `${to}px`] }, timing),
    list?.animate([start, end], timing),
    head.querySelector('.plan-notes-fold-icon svg')?.animate(
      { transform: gone ? ['rotate(0deg)', 'rotate(180deg)'] : ['rotate(180deg)', 'rotate(0deg)'] }, timing),
    gone && head.querySelector('.plan-notes-fold-meta')?.animate({ opacity: [0, 1] }, timing),
  ].filter(Boolean);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    motions.forEach(motion => motion.cancel());
    gone?.remove();
    tray.removeAttribute('data-folding');
  };
  motions[0].finished.then(stop, stop);
  return stop;
}

// What the minimized box says it holds besides the notes waiting to go: Orc's
// answers to the last batch and the earlier revisions.
export function planNotesMinimizedParts({ sent = null, earlier = [] }) {
  return [
    sent?.stage === 'answered' && `Orc answered ${planNotesCount(sent.items.length)}`,
    earlier.length && `${earlier.length} earlier revision${earlier.length === 1 ? '' : 's'}`,
  ].filter(Boolean);
}

// The part whose row the fold arrow ends: the box's first, whichever that is.
// A build's Plan tab lays revisions out at full length in the page, so it
// has no arrow.
export function planNotesArrowPart({ model, enabled }) {
  const { drafts = [], sent = null, earlier = [] } = model;
  if (!enabled) return '';
  if (earlier.length) return 'earlier';
  if (sent?.stage === 'answered') return 'answers';
  if (sent?.stage === 'revising' || sent?.stage === 'unsent') return 'status';
  return drafts.length ? 'review' : 'failure';
}

// A box with something gone wrong stays open, so the reader sees the error
// and Send again: the minimized row has no room for either.
export const planNotesNeedsOpen = ({ model, error }) =>
  Boolean(error || model.sent?.retry || model.sent?.stage === 'unsent');

// Whether the box stays minimized, from what the reader saved for this plan.
// Notes added since keep it so; Orc's answers to a batch the reader has not
// seen open it by themselves. `saved.answered` is the batch whose answers
// showed when the reader minimized it.
export function planNotesStayMinimized(saved, sent) {
  return saved?.minimized === true && !(sent?.stage === 'answered' && sent.id !== saved.answered);
}

// Minimizing the list leaves the composer and its revision action in place.
function minimizedHtml({ model, workingLabel }) {
  const { drafts, sent } = model;
  const end = collapseHtml(true);
  if (sent?.stage === 'revising') {
    const since = planNotesElapsed(sent.sentAt) ? sent.sentAt : '';
    return `<div class="plan-notes-min">
      <span class="status-spinner" aria-hidden="true"></span>
      <span class="plan-notes-min-title" role="status">${workingLabel}</span>
      <span class="plan-notes-min-meta">· From your ${planNotesCount(sent.items.length)}${since
        ? ` · <span class="plan-notes-timer" data-plan-notes-since="${esc(since)}"></span>` : ''}</span>
      <span class="plan-notes-min-actions">${end}</span>
    </div>`;
  }
  const parts = planNotesMinimizedParts(model);
  const saved = drafts.length
    ? `<span class="plan-review-dot" aria-hidden="true"></span><span class="plan-notes-min-title">${esc(planSavedSummary(drafts.length))}</span>` : '';
  const meta = parts.length ? `<span class="plan-notes-min-meta">${saved ? '· ' : ''}${esc(parts.join(' · '))}</span>` : '';
  return `<div class="plan-notes-min">${saved || meta ? `${saved}${meta}` : '<span class="plan-notes-min-title">Notes</span>'}
      <span class="plan-notes-min-actions">${end}</span>
    </div>`;
}

function revealPlanNote(mark, changes) {
  changes?.openRow(mark);
  const before = mark?.closest('.changes-sides > details');
  if (before) before.open = true;
  const toggle = mark?.closest('.ba-pane')?.querySelector('.plan-today');
  if (toggle && toggle.getClientRects().length) toggle.setAttribute('aria-expanded', 'true');
}

// The message last sent from Pull request, which Chat shows with its answer.
function saidHtml(said) {
  if (!said) return '';
  return `<div class="plan-notes-min" data-said>
      ${said.busy ? '<span class="status-spinner" aria-hidden="true"></span>' : ''}
      <span class="plan-notes-min-title" role="status">${esc(said.state)}</span>
      <span class="plan-notes-min-meta">${esc(said.text)}</span>
      <a class="plan-notes-chat" href="${esc(said.href)}">Open in Chat ${CHAT_ICON}</a>
    </div>`;
}

function trayHtml(notes) {
  const { model, enabled, busy, error, runId, workingLabel, sessionLabel, wholeLabel } = notes;
  const { drafts, sent, earlier = [] } = model;
  const adding = enabled && sent?.stage !== 'revising';
  const first = planNotesArrowPart(notes);
  const endFor = part => (part === first ? collapseHtml(false) : '');
  // A part with no row of its own to end takes the arrow beside it.
  const lead = (part, html) => (endFor(part) ? `<div class="plan-notes-lead">${html}${endFor(part)}</div>` : html);
  const quote = (anchor, id) => (anchor?.spot || anchor?.exact
    ? `<button type="button" class="plan-notes-quote" data-plan-note-jump="${esc(id)}">${esc(planNoteQuote(notes.pictureLabel?.(anchor) || (notes.comparing && anchor.spot ? anchor.exact : planNoteLabel(anchor))))}</button>`
    : `<p class="plan-notes-quote">${esc(planNoteLabel(anchor, wholeLabel))}</p>`);
  const reviewBar = adding && drafts.length ? `<div class="plan-review-bar" data-plan-review-bar>
      <button type="button" class="plan-review-summary" data-plan-notes-toggle aria-expanded="${!notes.draftsFolded}">
        <span class="plan-review-dot" aria-hidden="true"></span>
        <span class="plan-review-count">${esc(planSavedSummary(drafts.length))}</span>
        <span class="plan-review-cue">${notes.draftsFolded ? 'Show' : 'Hide'}</span>
      </button>
      <div class="plan-review-actions">
        <orc-button variant="ghost" size="compact" data-plan-notes-clear${busy ? ' disabled' : ''}>Clear<span class="plan-clear-noun"> notes</span></orc-button>${endFor('review')}
      </div>
    </div>` : '';
  const showDrafts = drafts.length && !(adding && notes.draftsFolded);
  const list = showDrafts ? `<ol class="plan-notes-list" aria-label="Notes to send">${drafts.map((draft, index) => `<li>
      <span class="plan-note-number" aria-hidden="true">${index + 1}</span>
      <div class="plan-notes-item">${quote(draft.anchor, draft.id)}${planNoteBodyHtml(runId, draft)}</div>
      <button type="button" class="plan-notes-delete" data-plan-note-delete="${esc(draft.id)}" aria-label="Delete note ${index + 1}"${busy ? ' disabled' : ''}>
        <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button>
    </li>`).join('')}</ol>` : '';
  // While Orc revises, the whole box opens Chat at the turn working on the
  // notes: its Open in Chat link stretches over it (ui/plan-page.css).
  // The timer's text is set apart from this markup (tickTimer), so a tick
  // neither repaints the tray nor reads out as a status change.
  const since = sent?.stage === 'revising' && planNotesElapsed(sent.sentAt) ? sent.sentAt : '';
  const retry = sent?.stage === 'revising' && sent.retry
    ? `<p class="plan-notes-status is-error" role="status">Your ${planNotesCount(sent.retry.count)} did not reach ${sessionLabel}.</p>
       <orc-button variant="ghost" size="compact" data-plan-notes-retry${busy ? ' disabled' : ''}>Send again</orc-button>` : '';
  const status = sent?.stage === 'revising'
    ? `${lead('status', `<div class="plan-notes-revising">
        <div class="plan-notes-revising-row">
          <p class="plan-notes-revising-title" role="status"><span class="status-spinner" aria-hidden="true"></span>${workingLabel}</p>
          <p class="plan-notes-revising-meta">From your ${planNotesCount(sent.items.length)}${since
            ? ` · <span class="plan-notes-timer" data-plan-notes-since="${esc(since)}"></span>` : ''}</p>
          ${chatLink(runId, sent)}
        </div>
        <span class="plan-notes-revising-bar" aria-hidden="true"></span>
      </div>`)}
      <ol class="plan-notes-list is-working" aria-label="Notes Orc is working on">${sent.items.map((item, index) => `<li>
        <span class="plan-note-number" aria-hidden="true">${index + 1}</span>
        <div class="plan-notes-item">${quote(item.anchor, item.id)}${planNoteBodyHtml(runId, item)}${item.queued
          ? '<span class="plan-notes-queued">Queued for this revision</span>' : ''}</div>
      </li>`).join('')}</ol>${retry}`
    : sent?.stage === 'unsent'
      ? lead('status', `<p class="plan-notes-status is-error" role="status">Your ${planNotesCount(sent.items.length)} did not reach ${sessionLabel}.</p>
         <orc-button variant="ghost" size="compact" data-plan-notes-retry${busy ? ' disabled' : ''}>Send again</orc-button>`) : '';
  const answers = sent?.stage === 'answered' ? answersHtml(runId, sent, notes.folded, endFor('answers')) : '';
  const failure = error ? lead('failure', `<p class="plan-notes-status is-error" role="alert">${esc(error)}</p>`) : '';
  const said = saidHtml(notes.said);
  if (!reviewBar && !list && !status && !answers && !failure) return said;
  if (enabled && notes.minimized) return minimizedHtml(notes);
  // Earlier revisions head the box only while something of the current one shows.
  return `${earlierHtml(runId, earlier, notes.earlierOpen, notes.openedRevisions, endFor('earlier'))}${answers}${status}${reviewBar}${list}${failure}${said}`;
}

// The box takes images the way the chat box does (ATTACHMENTS_JS in
// ui/serve.py lists #plan-note-text): paste, drop, or the paperclip.
// The field holds the box's run pills, which sit under its transparent text.
const FORM_HTML = `<label class="sr-only" for="plan-note-text"></label>
  <div class="plan-note-field"><textarea id="plan-note-text" rows="2" placeholder="What should change here?"></textarea></div>
  <div class="plan-note-form-actions">
    <orc-button variant="primary" size="compact" data-plan-note-add>Add note</orc-button>
    <orc-button variant="ghost" size="compact" data-plan-note-cancel>Cancel</orc-button>
    <orc-icon-button label="${ATTACH_LABEL}" size="compact" data-plan-note-attach>${ATTACH_ICON}</orc-icon-button>
    <input type="file" multiple hidden data-plan-note-file>
    <span class="plan-note-form-hint">Paste or drop files · Enter to add · Esc to cancel</span>
  </div>`;

const COMPOSE_PLACEHOLDER = 'What should change? Click any text or picture to leave a note on it';
const REVISING_PLACEHOLDER = 'What else should change?';
const BUILD_PLACEHOLDER = 'Message the build';
// How soon after Start appears a second press still counts as the last one's.
// Messages to a build that are on their way or were not taken, by draft, kept
// past the page that sent them.
const buildMessages = new Map();
const BUILD_MESSAGE = 'orc:plan-build-message';
const SECOND_PRESS_MS = 600;

// The chat box along the foot of the page, laid out as the run chat's is
// (ui/js/chat.js). Under a pull request it is that chat's box in another place,
// and its words come from there. On a plan its message is a note on the whole plan.
// The model button opens that session's settings in Chat, separate from the
// build choices. The plan's own box also starts the work and follows the run
// building it: the plan page fills the `plan-box-` parts and says what it
// offers (setLaunch).
const composerHtml = changes => promptComposerHtml({
  id: changes ? 'changes-chat-text' : 'plan-chat-text',
  label: changes ? 'Message' : 'Message about the plan', rows: 2,
  placeholder: changes ? '' : COMPOSE_PLACEHOLDER, footer: `
    <span class="chat-composer-info"><button type="button" class="chat-session-settings plan-chat-model" data-plan-chat-model aria-haspopup="dialog" hidden></button>${changes ? ''
    : '<span class="plan-box-builds" hidden></span><span class="plan-box-state" hidden></span><span class="plan-box-ship" hidden></span>'}</span>
    <span class="chat-actions">
      <orc-icon-button label="${ATTACH_LABEL}" size="compact" data-plan-note-attach>${ATTACH_ICON}</orc-icon-button>
      <input type="file" multiple hidden data-plan-note-file>
      <span class="plan-revision-summary" hidden></span>
      ${changes ? '' : '<span class="plan-box-go" role="group" aria-label="Start work" tabindex="-1" hidden></span>'}
      <orc-button variant="primary" size="compact" data-plan-chat-send disabled>${changes ? 'Send' : 'Revise plan'}</orc-button>
    </span>` });

// Start reads only the saved plan drafts (plan_notes_for_build). The composer
// adds one whole-plan note on revision, even with both text and attachments.
export function planNoteSummaries(count, hasText, images) {
  const media = planNoteAttachmentsLabel(images);
  const revision = [count && planNotesCount(count), hasText && 'message', media].filter(Boolean).join(' + ');
  const omitted = [hasText && 'message', media.replace(/^\d+ /, '')].filter(Boolean).join(' and ');
  const saved = count ? `The builder gets this plan and <strong>${planSavedSummary(count)}</strong>. If they conflict, ${count === 1 ? 'the note wins' : 'the notes win'}.` : '';
  const skipped = omitted ? `<span>Your unsent ${omitted} won’t be included.</span>` : '';
  return { revision, start: [saved, skipped].filter(Boolean).join(' ') };
}

// The native button lives in a shadow root, outside the summary's ID scope.
// Give it the same description directly, keeping its accessible name short.
function describeAction(action, summary) {
  const button = action.button;
  if (!button) return;
  if (summary.hidden) button.removeAttribute('aria-description');
  else button.setAttribute('aria-description', summary.textContent);
}

// What a plan keeps unsent across a reload (ui/js/session-draft.js), as the
// run chat does (ui/js/chat.js): the chat box's message and images, the note
// box open on a part with its words and images, and the words of a note being
// written in the picture viewer. Null when there is nothing to keep.
export function planDraft({ message = '', images = [], note = null, picture = '' } = {}) {
  const kept = {
    ...(message ? { message } : {}),
    ...(images.length ? { images } : {}),
    ...(note?.anchor ? { note: { anchor: note.anchor, text: note.text || '', images: note.images || [] } } : {}),
    ...(picture.trim() ? { picture } : {}),
  };
  return Object.keys(kept).length ? kept : null;
}

// The shared image tray (ATTACHMENTS_JS) keeps a textarea's images under its
// id, and every plan page makes a box with the same id. Each box gets its own
// name, so one box never reads or clears the images of a box made earlier.
let boxes = 0;

// The server's answer when a note names a staged image that is gone
// (store_staged_images in ui/serve.py), and the image's file name.
const missingImage = (failure, images) => (/not an attached (?:image|file)|not on this machine/.test(failure)
  ? images.find(reference => failure.includes(reference.split('/').pop())) : null);

// Wires a note box's images: up to `max`, pasted, dropped or picked with its
// paperclip. `key` names the box when its images are another box's too.
// `sending()` is true while a note carrying them is on its way, when the
// server still has to copy them.
function noteImageBox(box, field, picker, sending, { key = `plan-note:${++boxes}`, max = NOTE_IMAGES_MAX } = {}) {
  field.dataset.orcAttachmentKey = key;
  const attached = () => trayImages(field);
  const limit = limitTrayImages(box, { max, fieldFor: () => (field.disabled ? null : field), holder: 'A note' });
  picker.addEventListener('change', () => {
    limit.attach(field, picker.files || []);
    picker.value = '';
    field.focus({ preventScroll: true });
  });
  return {
    attached,
    // Images in a box put away without a note are thrown away; `kept` is true
    // once a note has taken copies of them.
    drop({ kept = false } = {}) {
      if (!kept && !sending()) {
        attached().forEach(reference => {
          const name = reference.split('/').pop();
          fetch(`/api/attachments/${encodeURIComponent(name)}`, { method: 'DELETE' }).catch(() => {});
        });
      }
      window.orcClearAttachments?.(field);
    },
    // Whether the box's images can go with a note now; says why not.
    ready() {
      // An attachment still uploading has no reference yet, and would be left out.
      if (window.orcTextareaUploading?.(field)) { announce('Wait for the attachment to finish adding'); return false; }
      if (attached().length > max) { announce(`A note holds at most ${max} attachments`); return false; }
      return true;
    },
  };
}

// What reads a run's notes again on the page that shows them now.
const noteReaders = new Map();

// Plan and Pull request share one notes tray, draft storage and delivery path.
// Pull request supplies the files and picture labels for its comparison rows.
export function mountDocumentNotes({ root, dock, runId, meta, source, changed, changes, design, designChoice, picked }) {
  const notes = { model: { drafts: [], sent: null, earlier: [] }, enabled: false, canMutate: false, busy: false, error: '', runId,
    workingLabel: changes ? 'Working on your feedback' : 'Revising the plan',
    sessionLabel: changes ? 'this run' : "the plan's session",
    wholeLabel: changes ? 'All changes' : 'The whole plan' };
  const scope = changes ? 'changes' : 'plan';
  const readerKey = `${scope}:${runId}`;
  let alive = true;
  let feedback = null;
  let loadedAt = 0;
  let loading = null;
  let loadedKey = '';
  let pending = null;   // The part the open form is about.
  let sending = false;  // A note is on its way, carrying a box's uploads.
  let leaving = null;   // The chat box fading out as the plan stops taking notes.
  // The batch whose answers the reader folded. Answers to a newer batch
  // show open, and leaving the plan forgets it.
  let foldedBatch = null;
  // Earlier revisions, and which of them, the reader opened. Both start
  // folded each time the plan opens.
  let earlierOpen = false;
  let draftsFolded = false;
  const openedRevisions = new Set();
  // Whether the reader minimized the box, kept per plan as Chat's cards keep
  // theirs per run (planNotesStayMinimized).
  const minimizedKey = `orc-${scope}-notes:${runId}`;
  let minimizedSaved = null;
  try { minimizedSaved = JSON.parse(localStorage.getItem(minimizedKey)); } catch {}
  // Stops the answers' fold motion, leaving the tray as last drawn.
  let stopFold = () => {};
  const form = document.createElement('form');
  form.className = 'plan-note-form';
  form.innerHTML = FORM_HTML;
  const field = form.querySelector('textarea');
  const pickWarning = document.createElement('span');
  pickWarning.className = 'plan-notes-status is-error';
  pickWarning.setAttribute('role', 'alert');
  pickWarning.textContent = 'Save or clear your open note before choosing a layout.';
  if (changes) {
    field.id = 'changes-note-text';
    field.dataset.orcAttach = '';
    const label = form.querySelector('label');
    label.htmlFor = field.id;
    label.className = 'plan-notes-subtitle';
  }
  // Both boxes find runs after `@` and mark a run id as its badge, as Chat's
  // box does, and send each as the run's id. Bound before their own keys, so
  // Enter and Esc go to an open run list first.
  const fieldRuns = bindChatSkills(field, null, { skills: false, ownRun: runId, surface: form.querySelector('.plan-note-field') });
  const formImages = noteImageBox(form, field, form.querySelector('[data-plan-note-file]'), () => sending);
  dock.className = 'plan-chat';
  dock.setAttribute('role', 'region');
  dock.setAttribute('aria-label', 'Notes');
  // Out of sight until the first paint says it takes notes, so a plan that
  // opens with its work started never shows the box fading out.
  dock.hidden = true;
  dock.innerHTML = `<div class="plan-chat-lane"><div class="plan-notes" hidden></div>${composerHtml(changes)}</div>`;
  const tray = dock.querySelector('.plan-notes');
  const composer = dock.querySelector('.newconv-prompt');
  const message = composer.querySelector('textarea');
  if (changes) message.dataset.orcAttach = '';
  // A pull request takes notes only while its Annotate button is on. A plan
  // always does.
  let annotating = !changes;
  // Notes sent from this page, followed here until Annotate is pressed again.
  let followed = '';
  const sendButton = composer.querySelector('[data-plan-chat-send]');
  const summary = composer.querySelector('.plan-revision-summary');
  const actions = sendButton.parentElement;
  // The parts of the plan's box its page fills, and what it said they offer:
  // null for Pull request, and for a design, which starts from its own panel.
  const box = changes ? null : Object.fromEntries(['builds', 'state', 'ship', 'go']
    .map(part => [part, composer.querySelector(`.plan-box-${part}`)]));
  if (box) {
    box.note = document.createElement('div');
    box.note.className = 'plan-box-note';
    composer.querySelector('footer').before(box.note);
  }
  let launch = null;
  let action = null;         // What the box last did (planBoxAction).
  let said = null;           // The message last sent from a pull request (saidNow).
  let settling = false;      // From sending it until the run list is read again.
  let finishing = false;     // The last dictated words are on their way.
  let revisionGoing = false; // From Revise plan until the notes are read back.
  let toBuild = { busy: false, error: '' }; // The last message to the build (buildMessages).
  // Orc's answers, once the plan takes no more notes, end the document rather
  // than float over it on the box.
  const history = document.createElement('div');
  history.className = 'plan-chat plan-history';
  history.setAttribute('role', 'region');
  history.setAttribute('aria-label', 'Notes');
  history.innerHTML = '<div class="plan-chat-lane"></div>';
  const modelBadge = composer.querySelector('[data-plan-chat-model]');
  modelBadge.addEventListener('click', () => {
    if (changes) uncoverChat();
    location.hash = `${encodeURIComponent(runId)}/${CHAT_KEY}?settings=model`;
  });
  const messageImages = noteImageBox(composer, message, composer.querySelector('[data-plan-note-file]'), () => sending,
    changes ? { key: changes.attachmentKey, max: Infinity } : {});
  const messageRuns = changes ? bindChatSkills(message, runId) : bindChatSkills(message, null, { skills: false, ownRun: runId });
  let disposeDictation = null;
  if (changes) {
    bindPromptComposer(message);
    disposeDictation = bindDictation(message, { owner: () => runId, changed: () => paintComposer(), projectName: changes.projectName });
    // The microphone joins the paperclip and Send, in Chat's order.
    composer.querySelector('[data-plan-note-attach]').before(...composer.querySelectorAll('.prompt-dictate'));
  }
  submitChord(message, () => (sendButton.hidden ? null : sendButton), true);

  // The keyboard can undock the box, or open when it's already part of the
  // document. Follow the writing row in the plan's own scroller in either
  // case. iOS blurs before the click, so wait for the keyboard to close
  // before moving the button or returning to the passage the reader left.
  let replyLayout;
  if (box) {
    const scroller = root.parentElement;
    let readingTop, frame;
    function revealReply() {
      frame = null;
      if (!alive) return;
      if (!document.documentElement.hasAttribute('data-phone-keyboard')) {
        if (composer.hasAttribute('data-plan-writing')) {
          composer.removeAttribute('data-plan-writing');
          scroller.scrollTop = readingTop;
        }
        if (document.activeElement !== message) {
          replyLayout.disconnect();
          replyLayout = null;
        }
        return;
      }
      if (document.activeElement !== message) return;
      composer.toggleAttribute('data-plan-writing', true);
      const port = scroller.getBoundingClientRect();
      const whole = composer.getBoundingClientRect();
      const row = whole.height <= port.height ? whole : message.getBoundingClientRect();
      const gap = Math.min(6, (port.height - row.height) / 2);
      if (row.top < port.top + gap) scroller.scrollTop += row.top - port.top - gap;
      else if (row.bottom > port.bottom - gap) scroller.scrollTop += row.bottom - port.bottom + gap;
      if (message.selectionStart === message.value.length) message.scrollTop = message.scrollHeight;
    }
    const follow = () => { if (replyLayout && !frame) frame = requestAnimationFrame(revealReply); };
    message.addEventListener('focus', () => {
      // An iPad keeps the desktop rail even when its keyboard undocks the box.
      if (!composer.hasAttribute('data-plan-box') || !(touchKeyboard() || matchMedia(PHONE_MEDIA).matches)) return;
      if (!replyLayout) {
        readingTop = scroller.scrollTop;
        replyLayout = new ResizeObserver(follow);
        replyLayout.observe(scroller);
        replyLayout.observe(root);
        replyLayout.observe(message);
      }
      follow();
    });
    message.addEventListener('input', follow);
    message.addEventListener('blur', follow);
  }

  // Unsent words come back after a reload (planDraft above). The chat box
  // takes its message and images at once. A note box waits for the plan and
  // its notes to be drawn, then opens on its part again (placeSavedNote).
  let draftKey = changes ? `orcChangesDraft:${runId}` : planDraftKey(runId);
  let draftRestored = false;
  let savedNote = null;
  let picture = '';   // The words in the picture viewer's note box.
  // Images handed back to a box the image tray has not taken up yet: it
  // takes a box only once it is on the page and enabled.
  const waiting = new Map();
  const imagesIn = (box, input) => ('orcAttachments' in input.dataset ? box.attached() : waiting.get(input) || []);
  const giveImages = (input, references) => {
    waiting.set(input, references);
    window.orcRestoreAttachments?.(input, references);
  };
  // A note half-written in the picture viewer, which a reload closed.
  function restoreDraft() {
    if (draftRestored) return;
    draftRestored = true;
    const saved = readSessionDraft(draftKey) || {};
    savedNote = saved.note?.anchor ? saved.note : null;
    if (changes) {
      takeChatDraft();
      // Words this box kept for itself before it shared Chat's draft.
      const images = Array.isArray(saved.images) ? saved.images : [];
      if (saved.message || images.length) {
        message.value = planDraftJoin(message.value, saved.message);
        giveImages(message, [...new Set([...imagesIn(messageImages, message), ...images])]);
        autoGrow(message);
        saveDraft();
      }
      return;
    }
    message.value = planDraftJoin(saved.message, saved.picture);
    giveImages(message, Array.isArray(saved.images) ? saved.images : []);
    if (saved.picture) saveDraft();
  }
  // Chat's unsent message is this box's too (ui/js/chat.js).
  function takeChatDraft() {
    const { text, attachments } = changes.draft.read();
    message.value = text;
    giveImages(message, attachments);
    autoGrow(message);
    message.dataset.chatDraft = runId; // Chat now puts words back here (openMessageBox).
  }
  // Chat is often beside this box, and either can be the one being typed in.
  const onChatDraft = ({ detail }) => {
    if (detail.runId !== runId || !draftRestored) return;
    waiting.set(message, detail.attachments);
    changes.draft.follow(message, detail);
    paintComposer();
  };
  if (changes) document.addEventListener('orc:chat-draft', onChatDraft);
  // The box keeps what was written for the plan apart from what was written to
  // the build, so an unsent revision never turns into a message to the build.
  // With nobody to write to, the words stay as they are.
  function pointDraft(key) {
    if (key === draftKey) return;
    saveDraft();
    draftRestored = false;
    message.value = '';
    window.orcClearAttachments?.(message);
    waiting.delete(message);
    picture = '';
    toBuild = buildMessages.get(key) || { busy: false, error: '' };
    draftKey = key;
    restoreDraft();
  }
  function saveDraft() {
    if (!alive || !draftRestored) return;
    const note = pending ? { anchor: pending.anchor, text: field.value, images: imagesIn(formImages, field) } : savedNote;
    const images = imagesIn(messageImages, message);
    if (changes) changes.draft.save(message.value, images);
    saveSessionDraft(draftKey, planDraft(changes ? { note } : { message: message.value, images, note, picture }));
  }
  const regions = changes?.regions || (() => [...root.querySelectorAll(NOTE_REGIONS)]);
  const regionOf = node => regions().find(region => region.contains(node));
  // A part's place in the text of every region before it and its own.
  const pictureOffsets = new WeakMap();
  const originalText = new WeakMap();
  function offsetOf(node) {
    if (pictureOffsets.has(node)) return pictureOffsets.get(node);
    let before = 0;
    for (const region of regions()) {
      if (!region.contains(node)) { before += planPlainText(region).length; continue; }
      const range = document.createRange();
      range.selectNodeContents(region);
      range.setEndBefore(node);
      const live = [...region.querySelectorAll('[data-plan-live]')]
        .filter(part => part.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING);
      return before + range.toString().length - live.reduce((sum, part) => sum + part.textContent.length, 0);
    }
    return 0;
  }
  const fullText = () => regions().map(region => originalText.get(region) ?? planPlainText(region)).join('');
  function indexPictures() {
    for (const region of regions()) {
      originalText.set(region, planPlainText(region));
      region.querySelectorAll('.plan-screen .ba-pane > h4').forEach(heading => pictureOffsets.set(heading, offsetOf(heading)));
    }
  }
  const headingPath = node => {
    const title = node.closest('.plan-section, .design-brief')?.querySelector(':scope > h2')?.textContent.trim();
    return title ? [title] : [];
  };
  // Whether the chat box along the foot of the plan accepts messages (stays
  // open while Orc revises so follow-up feedback can steer or queue).
  const canCompose = () => notes.enabled && notes.canMutate;
  // Whether a click on the plan's text or pictures starts an anchored note
  // (locked while revising because the plan underneath is actively changing).
  const takes = () => canCompose() && notes.model.sent?.stage !== 'revising';
  // Under a pull request the box is there only while someone is writing notes
  // or some wait to go: Chat has the conversation's own.
  const wanted = () => !changes || annotating || Boolean(pending || savedNote || notes.busy || settling || said?.sending
    || notes.model.drafts.length || (followed && notes.model.sent?.id === followed)) || planNotesNeedsOpen(notes);
  // The plan's own pictures, not ones pasted into a note being written.
  const pictures = () => regions().flatMap(region => [...region.querySelectorAll('img')]).filter(image => !image.closest('.plan-note-form'));
  const pathOf = image => changes ? changes.picturePath(image) : planNoteImagePath(image.getAttribute('src'), runId);
  const pictureAt = (path, anchor, key) => pictures().find(image => {
    if (pathOf(image) !== path) return false;
    if (!changes) return true;
    return (!key || changes.keyOf(image) === key) && changes.pictureName(image) === anchor.exact;
  });

  // Also tidies a form a redrawn plan has already taken off the page.
  function closeForm({ refocus = false, kept = false } = {}) {
    if (!form.isConnected && !pending) return;
    const from = pending?.from;
    pickWarning.remove();
    formImages.drop({ kept });
    form.remove();
    pending = null;
    if (changes) {
      composer.hidden = !canCompose();
      root.querySelector('.plan-note-pin.is-pending')?.remove();
    }
    field.value = '';
    waiting.delete(field);
    saveDraft();
    if (refocus) from?.focus?.({ preventScroll: true });
  }

  function openForm(anchor, place, { from = null } = {}) {
    closeForm();
    pending = { anchor, from };
    const label = changes && anchor.spot ? anchor.exact : planNoteLabel(anchor);
    form.querySelector('label').textContent = `Note on ${planNoteQuote(label, 60)}`;
    if (changes) {
      composer.hidden = true;
      composer.before(form);
      dock.hidden = false;
      paintMarks();
    } else place(form);
    field.focus({ preventScroll: true });
    if (!changes) form.scrollIntoView({ block: 'nearest' });
    saveDraft();
  }

  // Opens a note box a reload put away on its part again, once the plan and
  // its notes are drawn. A part the plan no longer has, or a plan taking no
  // notes on its parts while it is revised, hands the words to the chat box.
  function placeSavedNote() {
    if (!savedNote || !loadedAt || !regions().length || !canCompose()) return;
    const note = savedNote;
    const images = Array.isArray(note.images) ? note.images : [];
    savedNote = null;
    const block = takes() ? blockFor(note.anchor) : null;
    if (block) {
      if (changes) revealPlanNote(block, changes);
      openForm(note.anchor, placeAt(block));
      if (changes) (root.querySelector('.plan-note-pin.is-pending') || block).scrollIntoView({ block: 'center' });
      field.value = note.text;
      giveImages(field, images);
    } else {
      message.value = planDraftJoin(message.value, note.text);
      giveImages(message, [...new Set([...imagesIn(messageImages, message), ...images])]);
    }
    saveDraft();
  }

  // Each picture sits in a box its own size, so a pin keeps its spot when
  // the page is resized.
  function frame(image) {
    if (image.parentElement.classList.contains('plan-note-shot')) return image.parentElement;
    const box = document.createElement('span');
    box.className = 'plan-note-shot';
    image.replaceWith(box);
    box.append(image);
    return box;
  }
  // A pin and a mark carry their number as an attribute the stylesheet
  // draws, so neither adds to the plan's text, which a note is anchored in.
  const pinHtml = (spot, label) => {
    const pin = document.createElement('span');
    pin.className = 'plan-note-pin';
    pin.style.left = `${spot.x * 100}%`;
    pin.style.top = `${spot.y * 100}%`;
    pin.dataset.n = label;
    pin.setAttribute('aria-hidden', 'true');
    return pin;
  };

  // The part of the plan an anchor names, if the plan still has it.
  function blockFor(anchor, blocks = regions().flatMap(region => [...region.querySelectorAll(NOTE_BLOCKS)])) {
    const exact = String(anchor?.exact || '');
    if (anchor?.spot) return pictureAt(anchor.spot.image, anchor, anchor.artifactKey);
    if (changes && anchor?.artifactKey) blocks = blocks.filter(item => changes.keyOf(item) === anchor.artifactKey);
    if (!exact) return null;
    return blocks.find(candidate => offsetOf(candidate) === anchor.start && planPlainText(candidate).startsWith(exact))
      || blocks.find(candidate => planPlainText(candidate).slice(0, QUOTE_LIMIT) === exact) || null;
  }
  // On the plan a note sits under its part. A pull request uses the dock so a
  // note on one picture never shifts either side of the comparison.
  const placeAt = block => node => (block.matches('li, td, th') ? block.append(node) : (block.closest('.design-option-head, .plan-screen .before-after') || block).after(node));

  // A published picture keeps its pins when the reader revisits its round.
  function priorDesignPins() {
    if (!meta()?.designMode) return [];
    const { sent, earlier } = notes.model;
    const delivered = [...earlier, ...(sent?.stage === 'answered' ? [sent] : [])];
    return delivered.flatMap(batch => batch.items.filter(item => item.anchor?.spot));
  }

  // Both the picture viewer and the document use these numbers.
  function markedNotes() {
    const { drafts, sent } = notes.model;
    const working = sent?.stage === 'revising';
    const active = working ? sent.items : drafts;
    return [...active, ...priorDesignPins()].map((note, index) => ({
      note, n: index + 1, working: working && index < active.length, historical: index >= active.length,
    }));
  }

  function paintMarks() {
    root.querySelectorAll('.plan-note-mark, .plan-note-pin, span.plan-section-notes-badge').forEach(node => node.remove());
    root.querySelectorAll('.plan-noted').forEach(node => node.classList.remove('plan-noted'));
    root.toggleAttribute('data-plan-notes', takes());
    root.querySelectorAll('[data-plan-picture="note"]').forEach(button => { button.hidden = !takes(); });
    const images = pictures();
    if (changes) {
      if (!takes()) annotating = false;
      if (notes.model.sent?.stage === 'revising') followed = notes.model.sent.id;
      root.toggleAttribute('data-annotating', annotating);
      changes.onAnnotate(takes(), annotating, notes.enabled && !loadedAt);
    }
    // A picture click opens the viewer, and the pointer says so.
    images.forEach(image => {
      if (image.title && !('planOpenTip' in image.dataset)) return;
      if (changes) {
        const active = annotating;
        image.title = active ? 'Choose a spot to add a note' : 'Click to zoom';
        const button = image.closest('[data-picture]');
        if (button) {
          button.dataset.openLabel ||= button.getAttribute('aria-label');
          button.setAttribute('aria-label', active ? `Annotate ${changes.pictureName(image)}` : button.dataset.openLabel);
        }
      } else image.title = takes() ? OPEN_NOTE_TIP : OPEN_TIP;
      image.dataset.planOpenTip = '';
    });
    const blocks = regions().flatMap(region => [...region.querySelectorAll(NOTE_BLOCKS)]);
    root.toggleAttribute('data-plan-revising', notes.model.sent?.stage === 'revising');
    root.querySelectorAll('[data-design-use]').forEach(button => {
      button.toggleAttribute('disabled', !takes() || notes.busy);
    });
    const sections = [...root.querySelectorAll('.plan-section, .design-brief')];
    const sectionCounts = new Map();
    const recordSection = (section, anchor) => {
      const target = section || (anchor.headingPath?.[0]
        ? sections.find(candidate => candidate.querySelector(':scope > h2')?.textContent.trim() === anchor.headingPath[0])
        : null);
      if (target) sectionCounts.set(target, (sectionCounts.get(target) || 0) + 1);
    };
    markedNotes().forEach(({ note: draft, n, working, historical }) => {
      const anchor = draft.anchor || {};
      const key = draft.artifact?.key || draft.artifactKey;
      if (anchor.spot) {
        const image = pictureAt(anchor.spot.image, anchor, key);
        if (!historical) recordSection(image?.closest('.plan-screen, .plan-section, .design-brief'), anchor);
        if (!image) return;
        const pin = Object.assign(pinHtml(anchor.spot, String(n)), { id: `plan-note-${draft.id}` });
        pin.classList.toggle('is-working', working);
        if (historical) pin.title = draft.body || '';
        frame(image).append(pin);
        return;
      }
      // A note on the whole page quotes nothing, so it marks no part.
      const block = blockFor(anchor, changes && key ? blocks.filter(item => changes.keyOf(item) === key) : blocks);
      if (!historical && anchor.exact) recordSection(block?.closest('.plan-screen, .plan-section, .design-brief'), anchor);
      if (!block) return;
      block.classList.add('plan-noted');
      const mark = document.createElement('span');
      mark.className = `plan-note-mark${working ? ' is-working' : ''}`;
      mark.id = `plan-note-${draft.id}`;
      mark.dataset.n = String(n);
      mark.setAttribute('aria-hidden', 'true');
      block.prepend(mark);
    });
    if (changes && pending?.anchor.spot) {
      const spot = pending.anchor.spot;
      const pin = pinHtml(spot, String(notes.model.drafts.length + 1));
      pin.classList.add('is-pending');
      const image = pictureAt(spot.image, pending.anchor, pending.anchor.artifactKey);
      if (image) frame(image).append(pin);
    }
    root.querySelectorAll('.plan-screen').forEach(screen => {
      const badge = screen.querySelector('.plan-section-notes-badge');
      const count = sectionCounts.get(screen);
      badge.hidden = !count;
      if (count) {
        badge.dataset.label = planNotesCount(count);
        badge.setAttribute('aria-label', `Show first of ${planNotesCount(count)} on ${screen.getAttribute('aria-label')}`);
      }
      sectionCounts.delete(screen);
    });
    for (const [section, count] of sectionCounts) {
      const heading = section.querySelector(':scope > h2');
      if (!heading) continue;
      const badge = document.createElement('span');
      badge.className = 'plan-section-notes-badge';
      badge.dataset.count = String(count);
      badge.dataset.label = planNotesCount(count);
      badge.title = `${planNotesCount(count)} in this section`;
      badge.setAttribute('aria-hidden', 'true');
      heading.append(badge);
    }
  }

  // The revising timer ticks each second while it is on the page, and polls
  // feedback state periodically so queued follow-ups lose their Queued line
  // promptly when Orc claims them even if /api/runs returned 304.
  let timer = 0;
  function tickTimer() {
    const clock = tray.querySelector('[data-plan-notes-since]');
    if (clock) {
      clock.textContent = planNotesElapsed(clock.dataset.planNotesSince);
      if (!document.hidden && Date.now() - loadedAt >= 3000) load();
    }
    if (clock && !timer) timer = setInterval(tickTimer, 1000);
    else if (!clock && timer) { clearInterval(timer); timer = 0; }
  }

  // Refresh in place so typing never replaces Start, its launch settings or
  // the focused control. The work panel can also redraw independently.
  let startSummary = '';
  function paintStart() {
    const hint = root.querySelector('.plan-start-notes');
    if (!hint) return;
    hint.innerHTML = startSummary;
    // In the box the line shows only beside a Start it speaks for.
    hint.hidden = !startSummary || Boolean(launch && !launch.rows && !action?.go);
    for (const start of root.querySelectorAll('[data-plan-start], [data-plan-start-each]')) describeAction(start, hint);
  }

  // The chat box stays active while Orc revises the plan so follow-up notes
  // can steer or queue behind the running revision.
  function paintComposer() {
    const open = canCompose();
    const revising = notes.model.sent?.stage === 'revising';
    const attached = open || launch ? imagesIn(messageImages, message) : [];
    // Once a step has started the tray shows history only, but subsequent
    // Starts still receive the plan's saved notes.
    const drafts = revising ? 0 : open || changes ? notes.model.drafts.length : planSavedNotes(feedback).length;
    const typed = Boolean(message.value.trim());
    action = launch && planBoxAction({ launch: { ...launch, failed: Boolean(toBuild.error) }, editable: takesNotes(), revising, typed: typed || attached.length > 0,
      saved: open ? notes.model.drafts.length : 0, sending: revisionGoing });
    const toPlan = action?.to !== 'build';
    const { revision: carried, start } = planNoteSummaries(drafts, open && typed, toPlan ? attached : []);
    // Notes saved for the plan went with Start: a message carries only itself.
    const revision = toPlan ? carried : '';
    composer.hidden = action ? !action.shown : !open || Boolean(changes && pending);
    const handoff = changes || revising ? '' : start;
    if (handoff !== startSummary) {
      startSummary = handoff;
      paintStart();
    }
    message.disabled = action?.to === 'build' ? action.inert || toBuild.busy : !open || notes.busy || Boolean(action?.inert);
    const chat = changes?.box();
    message.placeholder = chat ? chat.placeholder : !toPlan ? BUILD_PLACEHOLDER : revising ? REVISING_PLACEHOLDER
      : drafts ? 'Add a message for the revision (optional)' : COMPOSE_PLACEHOLDER;
    if (chat) message.setAttribute('aria-label', chat.name);
    const current = meta();
    const badge = sessionModelBadge(current, chat?.data);
    const badgeHtml = (launch ? '<span class="plan-chat-verb">Revise with</span>' : '') + sessionModelPillHtml(current, chat?.data || {}, {
      markFor: (model, agent) => harnessMark(modelAgent(model, agent))?.[1] || '',
    });
    if (modelBadge.dataset.html !== badgeHtml) {
      modelBadge.innerHTML = badgeHtml;
      modelBadge.dataset.html = badgeHtml;
    }
    modelBadge.disabled = !chatTabAvailable({ meta: current }) || notes.busy;
    const change = modelBadge.disabled ? '' : changes ? 'Change the model and effort in Chat' : 'Change the plan model and effort in Chat';
    modelBadge.title = [badge.text, change, badge.title].filter(Boolean).join('. ');
    modelBadge.setAttribute('aria-label', [launch && 'Revise with', badge.text, badge.speedName, change].filter(Boolean).join(', '));
    modelBadge.hidden = !badge.text || Boolean(action && action.pill !== 'session');
    // Saved notes go as one batch, so what Send says about a reply is not about them.
    const reply = chat && !drafts ? chat : null;
    const pick = typedDesign();
    const label = pick?.label || action?.send
      || (chat ? reply?.label || 'Send' : revising ? 'Send follow-up' : 'Revise plan');
    if (sendButton.textContent !== label) sendButton.textContent = label;
    if (chat) sendButton.title = reply?.tip || '';
    const dictating = Boolean(changes) && canFinishDictation(message);
    sendButton.toggleAttribute('disabled', !open || notes.busy || !(revision || dictating)
      || Boolean(chat && (chat.sending || finishing || window.orcTextareaUploading?.(message))) || Boolean(reply && !reply.sends));
    if (box) paintBox(typed || attached.length > 0);
    if (summary.textContent !== revision) summary.textContent = revision;
    // The field already shows a lone message, and the tray lists the notes beside Start.
    summary.classList.toggle('sr-only', action?.go === 'quiet' || (!drafts && !attached.length));
    summary.hidden = sendButton.hidden || !revision;
    describeAction(sendButton, summary);
    if (changes && (loadedAt || !notes.enabled)) {
      changes.onFeedback(revising || (wanted() && Boolean(revision || pending || notes.busy || dictating || settling
        || window.orcTextareaUploading?.(message))));
    }
  }

  // Lays out the plan's box for what it does now. Its text field, model pickers
  // and Start stay the same elements throughout: they are shown or put away,
  // never drawn again, so nothing closes or loses its place under the reader.
  let startSwapped = 0;
  function paintBox(typed) {
    const act = action || { field: true, state: false, pill: '', ship: false, go: '', send: sendButton.textContent };
    const held = composer.contains(document.activeElement) ? document.activeElement : null;
    message.hidden = !act.field;
    message.setAttribute('aria-label', act.to === 'build' ? BUILD_PLACEHOLDER : 'Message about the plan');
    dock.setAttribute('aria-label', launch && !takesNotes() ? 'Build' : 'Notes');
    composer.toggleAttribute('data-plan-box', Boolean(action));
    composer.toggleAttribute('data-no-field', !act.field);
    const attach = composer.querySelector('[data-plan-note-attach]');
    attach.hidden = !act.field;
    // A file added while a message is on its way would be cleared with it, unsent.
    attach.toggleAttribute('disabled', message.disabled);
    box.builds.hidden = act.pill !== 'build';
    box.state.hidden = !act.state;
    box.ship.hidden = !act.ship;
    if (box.go.hidden !== !act.go) startSwapped = performance.now();
    box.go.hidden = !act.go;
    // Start steps back while saved notes make revising the likelier next step.
    for (const start of box.go.querySelectorAll('.plan-start-split, [data-plan-start], [data-plan-start-each]')) {
      start.setAttribute('variant', act.go === 'quiet' ? 'ghost' : 'primary');
    }
    sendButton.hidden = !act.send;
    if (act.to === 'build') sendButton.toggleAttribute('disabled', toBuild.busy || !typed);
    let line = box.note.querySelector('.plan-box-error');
    const error = act.to === 'build' ? toBuild.error : '';
    if (error && !line) {
      line = document.createElement('p');
      line.className = 'plan-box-error';
      line.setAttribute('role', 'alert');
      box.note.prepend(line);
    }
    if (line && line.textContent !== error) line.textContent = error;
    if (line) line.hidden = !error;
    paintStart();
    // A control that was put away hands focus to the box it belongs to.
    if (held?.closest('[hidden]') && act.field && !message.disabled) message.focus({ preventScroll: true });
  }

  // A tablet browser can snap a tap in the gap onto Send or Start, even
  // moving the click coordinates. Check what was under the finger instead.
  let pressed = 0;
  let touchHit;
  dock.addEventListener('pointerdown', event => {
    pressed = performance.now();
    touchHit = event.pointerType === 'touch' && !matchMedia(PHONE_MEDIA).matches
      ? document.elementFromPoint(event.clientX, event.clientY) : undefined;
  }, true);
  actions.addEventListener('click', event => {
    if (!event.detail || touchHit === undefined) return;
    const button = event.target.closest('[data-plan-chat-send], [data-plan-start], [data-plan-start-each]');
    if (button && !button.contains(touchHit)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // Sending empties the box, which brings Start back where Revise plan was. A
  // second press meant for the one never lands on the other.
  if (box) {
    box.go.addEventListener('click', event => {
      const since = performance.now() - startSwapped;
      if (!event.detail || since > SECOND_PRESS_MS || (event.detail === 1 && pressed >= startSwapped)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  // Whether the plan takes notes, or will once they are read: the box holds its
  // full height from the start.
  const takesNotes = () => notes.enabled && (notes.canMutate || !loadedAt);

  // Where the tray sits: on the box, or at the document's end once it only
  // holds what Orc answered.
  function placeTray(ended) {
    if (!box) return;
    const lane = (ended ? history : dock).querySelector('.plan-chat-lane');
    if (tray.parentElement !== lane) lane.prepend(tray);
    if (!ended) history.remove();
    else if (dock.isConnected && history.nextElementSibling !== dock) dock.before(history);
  }

  function paint() {
    if (!alive) return;
    const editable = canCompose();
    if (editable) restoreDraft();
    if (!notes.model.drafts.length) draftsFolded = false;
    const ended = !editable && notes.model.sent?.stage === 'answered';
    placeTray(ended && Boolean(launch));
    dock.classList.toggle('plan-history', ended && !launch);
    const folded = Boolean(foldedBatch) && foldedBatch === notes.model.sent?.id;
    const comparing = !!root.querySelector('.design-compare');
    const stays = editable && planNotesStayMinimized(minimizedSaved, notes.model.sent);
    if (editable && minimizedSaved?.minimized && !stays) saveMinimized(false);
    // An error opens the box without forgetting that the reader minimized it.
    const minimized = stays && !planNotesNeedsOpen(notes);
    const pictureLabel = anchor => {
      if (!anchor?.spot) return '';
      if (changes) return anchor.exact;
      const image = pictureAt(anchor.spot.image, anchor);
      const name = image?.closest('.plan-screen')?.getAttribute('aria-label');
      return name ? `${name} · ${image.closest('.ba-pane').querySelector('h4').textContent}` : '';
    };
    const html = trayHtml({ ...notes, said: editable ? saidNow() : null, pictureLabel, comparing, enabled: editable, error: editable ? notes.error : '', folded, earlierOpen, openedRevisions, draftsFolded, minimized });
    if (tray.dataset.painted !== html) {
      const held = tray.contains(document.activeElement) ? document.activeElement : null;
      const key = held?.dataset.planNoteJump || held?.dataset.planNoteDelete;
      const revision = held?.dataset.planNotesRevision;
      stopFold();
      tray.dataset.painted = html;
      tray.innerHTML = html;
      tray.hidden = !html;
      tray.toggleAttribute('data-minimized', Boolean(tray.querySelector('[data-plan-notes-collapse][aria-expanded="false"]')));
      // A deleted note's button is gone; the list's next control takes focus,
      // or the chat box when the list is empty.
      if (held) (key && tray.querySelector(`[data-plan-note-jump="${CSS.escape(key)}"]`)
        || (revision && tray.querySelector(`[data-plan-notes-revision="${CSS.escape(revision)}"]`))
        || ('planNotesToggle' in held.dataset && tray.querySelector('[data-plan-notes-toggle]'))
        || ('planNotesEarlier' in held.dataset && tray.querySelector('[data-plan-notes-earlier]'))
        || ('planNotesFold' in held.dataset && tray.querySelector('[data-plan-notes-fold]'))
        || ('planNotesCollapse' in held.dataset && tray.querySelector('[data-plan-notes-collapse]'))
        || tray.querySelector('button') || message)?.focus?.({ preventScroll: true });
    }
    // A new revision can replace the document while a note is open.
    // Keep the field and its attachments if the same passage still exists.
    if (pending && (!form.isConnected || !takes())) {
      const block = takes() && blockFor(pending.anchor);
      if (block) {
        placeAt(block)(form);
        if (document.activeElement === document.body) field.focus({ preventScroll: true });
      } else {
        savedNote = { anchor: pending.anchor, text: field.value, images: imagesIn(formImages, field) };
        closeForm({ kept: true });
      }
    }
    if (launch?.build?.takes) pointDraft(planBuildDraftKey(launch.build.id));
    else if (box && editable) pointDraft(planDraftKey(runId));
    placeSavedNote();
    // When the plan stops taking notes, as at Start work, the box fades out
    // before it gives its room back.
    if (tray.hidden && !canCompose() && !launch && !dock.hidden && !leaving && dock.isConnected && !reducedMotion()) {
      dock.inert = true;
      leaving = dock.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, easing: 'ease-out', fill: 'forwards' });
      leaving.finished.catch(() => {}).then(() => {
        leaving.cancel();
        leaving = null;
        dock.inert = false;
        dock.hidden = true;
        if (alive) paint();
      });
    }
    if (!leaving) {
      paintComposer();
      dock.hidden = !wanted() || ((tray.hidden || !dock.contains(tray)) && composer.hidden && !dock.contains(form));
    }
    const shortcuts = root.querySelector('.plan-shortcuts');
    if (shortcuts) {
      const { drafts, sent } = notes.model;
      const jump = shortcuts.firstElementChild;
      jump.hidden = tray.hidden || !dock.contains(tray);
      jump.firstElementChild.textContent = planNotesNeedsOpen(notes) ? 'Check notes'
        : drafts.length ? planSavedSummary(drafts.length)
          : sent?.stage === 'answered' ? 'Answers' : 'Revising';
      shortcuts.lastElementChild.hidden = composer.hidden;
    }
    paintMarks();
    tickTimer();
    viewer.onchange?.();
  }

  noteReaders.set(readerKey, load);
  async function load({ force = false } = {}) {
    // A forced read asks again after one already on its way, which may have
    // left before the change it is forced for.
    if (loading) return force ? loading.then(() => load({ force })) : loading;
    if (!force && Date.now() - loadedAt < 2000) return null;
    loading = (async () => {
      try {
        const response = await fetch(`/runs/${encodeURIComponent(runId)}/artifact-feedback`, { cache: 'no-store' });
        if (!response.ok) return;
        const state = await response.json();
        if (!alive) return;
        const revising = notes.model.sent?.stage === 'revising';
        notes.canMutate = state.canMutate === true;
        feedback = state;
        notes.model = planNotesModel(feedback, { historyOnly: !canCompose(), keep: changes?.keep });
        loadedAt = Date.now();
        paint();
        const active = notes.model.sent?.stage === 'revising';
        if (!changes && canCompose()) syncPlanRevision(runId, active);
        if (revising !== active) changed();
      } catch { /* The notes stay as they were; the next run update asks again. */ }
      finally {
        loading = null;
        if (alive && changes && !loadedAt) changes.onFeedback(false);
      }
    })();
    return loading;
  }

  async function post(action, body) {
    notes.busy = true;
    notes.error = '';
    paint();
    const { error, ...reply } = await postPlanNote(runId, action, body);
    notes.busy = false;
    if (!alive) return null;
    if (error) {
      notes.error = error;
      paint();
      return null;
    }
    return reply;
  }

  // Keeps one note with the server, or answers null and leaves why in notes.error.
  const create = async (anchor, body, images = []) => {
    const { artifactKey = changes?.keyOf(), ...position } = anchor;
    const draft = await documentNoteDraft(source(artifactKey), position, body, images, changes?.artifact(artifactKey));
    return post('artifact-feedback-draft', { action: 'create', draft });
  };

  // Keeps a note written in a box with the server, with the box's images.
  // A picture whose upload is gone can never go with it: its thumbnail goes
  // and the box says which one to add again.
  async function keep(anchor, body, box, images, input) {
    sending = true;
    let reply = null;
    try { reply = await create(anchor, body, images); } finally { sending = false; }
    if (reply) return reply;
    const missing = missingImage(notes.error, images);
    if (missing) {
      window.orcForgetAttachment?.(input, missing);
      notes.error = `The picture ${missing.split('/').pop()} is no longer attached. Add it again, or add the note without it.`;
      paint();
      input.focus({ preventScroll: true });
    }
    announce(`Note not added: ${notes.error}`);
    return null;
  }

  // Where a picture sits in the plan, with the spot on it a note is about.
  function spotAnchor(image, spot) {
    if (changes) {
      const screen = image.closest('.changes-screen');
      const name = changes.pictureName(image);
      return { ...planNoteAnchor(fullText(), offsetOf(screen || image), name, [name.slice(0, 200)]),
        spot, artifactKey: changes.keyOf(image) };
    }
    const holder = image.closest('.before-after, p, li') || image;
    const title = image.closest('.design-option')?.querySelector('h2')?.textContent;
    return { ...planNoteAnchor(fullText(), offsetOf(holder), title || image.alt || spot.image.split('/').pop(), headingPath(image)), spot };
  }

  // What the picture viewer needs to show and take notes on this plan's
  // pictures. A note is numbered by its place among all the plan's notes.
  const viewer = {
    get takes() { return takes(); },
    get error() { return notes.error; },
    get next() { return notes.model.drafts.length + 1; },
    path: src => planNoteImagePath(src, runId),
    designButton(path) {
      if (!path || !takes()) return null;
      return pictureAt(path)?.closest('.design-option')?.querySelector('[data-design-use]');
    },
    list() {
      return markedNotes()
        .filter(({ note }) => note.anchor?.spot)
        .map(({ note, n, working }) => ({ id: note.id, n, working, body: note.body || '', ...note.anchor.spot }));
    },
    // `spot` is { image, x, y }: the picture's path in the run and where on it, 0 to 1.
    async add(spot, body) {
      const image = pictureAt(spot.image);
      if (!image || !body.trim() || !takes() || notes.busy) return false;
      if (!await create(spotAnchor(image, spot), body.trim())) return false;
      announce('Note added');
      await load({ force: true });
      return true;
    },
    // Set by the viewer while it is open, and called when the notes change.
    onchange: null,
    // The words of the note the viewer is writing, kept so a reload, which
    // closes the viewer, hands them to the chat box.
    keepMessage(text) {
      message.value = planDraftJoin(message.value, text);
      message.dispatchEvent(new Event('input', { bubbles: true }));
    },
    draft(text) {
      picture = String(text || '');
      saveDraft();
    },
  };
  if (!changes) planPictureNotes.set(root, viewer);

  async function add() {
    const body = fieldRuns.mentions(field.value).trim();
    const images = formImages.attached();
    if ((!body && !images.length) || !pending || notes.busy || !formImages.ready()) return;
    if (!await keep(pending.anchor, body, form, images, field)) return;
    closeForm({ kept: true });
    announce('Note added');
    await load({ force: true });
    // On a phone stay at the passage just marked, without opening the keyboard
    // on a second field that may now be a whole document away.
    if (changes || !touchKeyboard()) message.focus({ preventScroll: true });
  }

  async function send(body, count, { followUp = false } = {}) {
    const reply = await post('artifact-feedback-submit', body);
    if (!reply) {
      await load({ force: true });
      return announce(`Notes not sent: ${notes.error}`);
    }
    // Sending ends what Undo could put back in the tray.
    forgetUndoGroup(notesUndo);
    announce(reply.delivery === 'send'
      ? followUp
        ? (reply.steered ? 'Note sent to the active revision.' : 'Note queued for this revision.')
        : `${planNotesCount(count)} sent. ${changes ? 'Orc is working on your feedback.' : 'Orc is revising the plan.'}`
      : `The notes are saved, but ${notes.sessionLabel} could not be reached.`);
    await load({ force: true });
    changed();
  }

  function hasDesignNotes() {
    return notes.model.drafts.length || imagesIn(messageImages, message).length;
  }

  function typedDesign() {
    return designChoice && takes() && !hasDesignNotes() ? designChoice(message.value) : null;
  }

  async function chooseDesign(choice) {
    if (!takes() || notes.busy || revisionGoing || !messageImages.ready()) return;
    if (pending) {
      if (!formImages.ready()) return;
      if (field.value.trim() || imagesIn(formImages, field).length) {
        form.append(pickWarning);
        form.scrollIntoView({ block: 'nearest' });
        field.focus();
        return;
      }
      closeForm();
    }
    const submitted = message.value;
    if (hasDesignNotes() || (submitted.trim() && typedDesign()?.key !== choice)) {
      showToast('Send or clear your notes before choosing a layout.');
      message.focus();
      return;
    }
    const latest = design();
    const [round, option] = choice.split(':');
    const reply = await post('planning-pick', { designRound: latest.round, round: Number(round), option });
    if (!reply) return;
    if (message.value === submitted) {
      message.value = '';
      saveDraft();
    }
    // A poll can paint the new selection before the response arrives.
    if (latest === design()) picked(reply.source);
    else {
      picked(null);
      paint();
    }
    announce(`Selected design ${option}.`);
  }

  // The composer message becomes a note on the whole plan and
  // goes with every note waiting, as one batch (or immediately as a follow-up
  // batch while Orc is already revising).
  async function sendMessage() {
    if (action?.to === 'build') return messageBuild(launch.build.id);
    if (!canCompose() || notes.busy || revisionGoing || finishing) return;
    if (changes && canFinishDictation(message)) {
      finishing = true;
      paintComposer();
      let heard = false;
      try { heard = await finishDictation(message); } finally {
        finishing = false;
        if (alive) paintComposer();
      }
      if (!heard || !alive || !canCompose() || notes.busy) return;
    }
    if (!messageImages.ready()) return;
    const pick = typedDesign();
    if (pick) return chooseDesign(pick.key);
    if (changes && (notes.model.sent?.stage === 'revising' || !notes.model.drafts.length)) return replyInChat();
    if (changes && messageImages.attached().length > NOTE_IMAGES_MAX) {
      notes.error = `Notes can go with at most ${NOTE_IMAGES_MAX} attachments. Remove some, or send the message without the notes.`;
      return paint();
    }
    if (changes) cancelDictation(message);
    revisionGoing = true;
    try { await revise(); } finally {
      revisionGoing = false;
      if (alive) paintComposer();
    }
  }

  // With no notes to carry, a message from a pull request is one in Chat. The tray
  // follows it, since its bubble and the answer are over there.
  async function replyInChat() {
    if (!message.value.trim() && !messageImages.attached().length) return;
    const text = composerText(message.value).trim();
    const refocus = [message, sendButton].includes(document.activeElement);
    const mine = said = { text: text || planNoteAttachmentsLabel(messageImages.attached()), queued: true, sending: true, worked: false };
    notes.error = '';
    settling = true;
    // The box empties at once, which brings Ship back where Send was: hold it
    // until the run list says whether the agent took the message, and past a
    // second press meant for Send.
    const pause = new Promise(resolve => { setTimeout(resolve, SECOND_PRESS_MS); });
    const sent = changes.send(message, messageRuns, {
      onSent: () => { mine.queued = false; },
      onLaunched: child => { mine.launched = true; mine.child = child; },
    });
    paint();
    const error = await sent;
    mine.sending = false;
    if (error && said === mine) {
      said = null;
      notes.error = error;
    }
    if (alive) paint();
    announce(error ? `Message not sent: ${error}` : mine.launched ? 'Started a new conversation' : mine.queued ? 'Message queued' : 'Message sent');
    if (alive && mine.child) location.hash = encodeURIComponent(mine.child);
    await Promise.all([pause, error ? null : changes.refresh()]);
    settling = false;
    if (!alive) return;
    paint();
    if (refocus && !message.disabled && [document.body, message, sendButton].includes(document.activeElement)) message.focus({ preventScroll: true });
  }

  // What the tray says of the message last sent from here.
  function saidNow() {
    if (!said) return null;
    const { agent, working } = changes.box();
    if (working && !said.sending) said.worked = true;
    const state = said.sending ? 'Sending' : said.launched ? 'Started a new conversation' : working ? `${agent} is working` : said.worked ? `${agent} replied` : said.queued ? 'Message queued' : 'Message sent';
    return { state, text: said.text, busy: said.sending || (working && !said.launched),
      href: said.child ? `#${encodeURIComponent(said.child)}` : changes.chatHash };
  }

  // A message to the run building the plan, as Chat sends one. The words leave
  // the box only once Orc says they went; nothing is sent twice by itself.
  async function messageBuild(id) {
    if (toBuild.busy || !messageImages.ready()) return;
    const words = messageRuns.mentions(composerText(message.value)).trim();
    const text = [words, ...messageImages.attached().map(attachmentLine)].filter(Boolean).join('\n');
    if (!text) return;
    const key = draftKey;
    const sent = toBuild = { busy: true, error: '' };
    buildMessages.set(key, sent);
    paintComposer();
    let response = null;
    let body = {};
    try {
      response = await fetch(`/runs/${encodeURIComponent(id)}/chat-send`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }),
      });
      body = await response.json().catch(() => ({}));
    } catch { response = null; }
    const unsure = uncertainReply(response, body);
    const went = !unsure && response.ok;
    sent.busy = false;
    if (went) {
      buildMessages.delete(key);
      saveSessionDraft(key, null);
      showToast(body.queued ? 'Message queued for the build' : 'Message sent to the build');
    } else {
      sent.error = unsure ? 'Orc could not confirm this reached the build. Look in Chat before you send it again.'
        : `Message not sent: ${String(body.error || 'try again').replace(/[.\s]+$/, '')}.`;
    }
    document.dispatchEvent(new CustomEvent(BUILD_MESSAGE, { detail: { key, went } }));
    if (alive && went && body.state === 'launched' && body.childRunId) location.hash = encodeURIComponent(body.childRunId);
  }

  // The answer reaches the box now open on that build, which is a new one when
  // the page was left and opened again meanwhile.
  function onBuildMessage({ detail }) {
    if (!alive || detail.key !== draftKey) return;
    if (detail.went) {
      message.value = '';
      messageImages.drop({ kept: true });
      waiting.delete(message);
      saveDraft();
    }
    paintComposer();
    if (!message.hidden && !message.disabled && [document.body, message, sendButton].includes(document.activeElement)) {
      message.focus({ preventScroll: true });
    }
  }
  if (box) document.addEventListener(BUILD_MESSAGE, onBuildMessage);

  async function revise() {
    const wasRevising = notes.model.sent?.stage === 'revising';
    const refocus = [message, sendButton].includes(document.activeElement);
    const body = messageRuns.mentions(composerText(message.value)).trim();
    const images = messageImages.attached();
    let createdId = null;
    if (body || images.length) {
      const reply = await keep(planNoteAnchor(fullText(), 0, '', []), body, composer, images, message);
      if (!reply) return;
      createdId = reply.draft?.id || null;
      message.value = '';
      messageImages.drop({ kept: true });
      waiting.delete(message);
      saveDraft();
    }
    const ids = wasRevising
      ? (createdId ? [createdId] : [])
      : [...new Set([...notes.model.drafts.map(draft => draft.id), ...(createdId ? [createdId] : [])])];
    if (ids.length) await send({ draftIds: ids }, ids.length, { followUp: wasRevising });
    if (refocus && alive && canCompose() && !message.disabled) message.focus({ preventScroll: true });
  }

  const notesUndo = changes ? `changes-notes:${runId}` : planNotesUndo(runId);
  function offerNotesUndo(ids, title, back) {
    const change = async bodies => {
      for (const body of bodies) {
        const { error, status } = await postPlanNote(runId, 'artifact-feedback-draft', body);
        // A note already deleted needs no deleting.
        if (!error || (status === 404 && body.action === 'delete')) continue;
        showToast(error);
        return refusedForGood(status) ? 'gone' : false;
      }
      await noteReaders.get(readerKey)?.({ force: true });
      return true;
    };
    offerUndo({ key: `${notesUndo}:${ids[0]}`, group: notesUndo, title, back, stands: () => true,
      undo: () => change([{ action: 'restore', draftIds: ids }]),
      redo: () => change(ids.map(draftId => ({ action: 'delete', draftId }))) });
  }

  async function clearDrafts() {
    if (!takes() || notes.busy || !notes.model.drafts.length) return;
    const count = notes.model.drafts.length;
    const keys = new Set(notes.model.drafts.map(note => note.artifact.key));
    const removedIds = [];
    for (const artifactKey of keys) {
      const reply = await post('artifact-feedback-draft', { action: 'clear', artifactKey });
      if (!reply) return load({ force: true });
      removedIds.push(...(reply.removedIds || []));
    }
    draftsFolded = false;
    await load({ force: true });
    if (!removedIds.length) announce(`Cleared ${planNotesCount(count)}`);
    else offerNotesUndo(removedIds, `Cleared ${planNotesCount(count)}`, `${planNotesCount(count)} back`);
    if (alive && canCompose() && !message.disabled) message.focus({ preventScroll: true });
  }

  const onFormKey = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeForm({ refocus: true });
    } else if (submitKey(event) && !event.shiftKey) {
      event.preventDefault();
      add();
    }
  };
  field.addEventListener('keydown', onFormKey);
  form.addEventListener('submit', event => { event.preventDefault(); add(); });
  form.addEventListener('click', event => {
    if (event.target.closest('[data-plan-note-attach]')) form.querySelector('[data-plan-note-file]').click();
    else if (event.target.closest('[data-plan-note-add]')) add();
    else if (event.target.closest('[data-plan-note-cancel]')) closeForm({ refocus: true });
    event.stopPropagation();
  });
  composer.addEventListener('click', event => {
    if (event.target.closest('[data-plan-note-attach]')) composer.querySelector('[data-plan-note-file]').click();
  });
  sendButton.addEventListener('click', () => {
    if (!sendButton.hasAttribute('disabled')) sendMessage();
  });
  // The shared image tray fires input when a box's images change, too.
  message.addEventListener('input', () => {
    toBuild.error = '';
    if (changes) autoGrow(message);
    paintComposer();
    saveDraft();
  });
  field.addEventListener('input', () => { pickWarning.remove(); saveDraft(); });

  // A click on a part of the plan starts a note on it. A drag selects text
  // as it always did, a link or button keeps its own click, and a picture
  // opens in the viewer, which takes the notes on it.
  const onClick = event => {
    if (event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const badge = target.closest('.plan-section-notes-badge');
    if (badge) {
      event.stopPropagation();
      const section = badge.closest('.plan-screen, .plan-section, .design-brief');
      const mark = section?.querySelector('.plan-noted, .plan-note-pin');
      revealPlanNote(mark, changes);
      mark?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
      return;
    }
    if (!takes() || !annotating || notes.busy || (changes && pending) || target.tagName === 'IMG' || target.closest(NOT_A_PART) || !regionOf(target)) return;
    if (!getSelection().isCollapsed) return;
    // An open form sits in the plan, and its words are not the plan's.
    closeForm();
    const block = target.closest(NOTE_BLOCKS);
    if (!block || !regionOf(block)) return;
    event.stopPropagation();
    const written = planPlainText(block);
    const text = written.trim();
    if (!text) return;
    const start = offsetOf(block) + (written.length - written.trimStart().length);
    const anchor = planNoteAnchor(fullText(), start, text, headingPath(block));
    if (changes) anchor.artifactKey = changes.keyOf(block);
    openForm(anchor, placeAt(block));
  };
  // Capture before the comparison and ordinary Markdown image viewers. A
  // keyboard press selects the centre of the focused picture.
  function annotatePicture(event) {
    if (!takes() || notes.busy || !annotating || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const image = event.target.closest('[data-picture]')?.querySelector('img') || event.target.closest('img');
    if (!image || !regionOf(image) || image.closest('a')) return;
    // A picture that failed keeps its own Retry.
    if (!image.naturalWidth && image.complete) return;
    event.preventDefault();
    event.stopPropagation();
    // A picture still loading has no spot to choose yet, so the note waits for it.
    if (!image.naturalWidth) {
      image.addEventListener('load', () => { if (image.isConnected) annotatePicture(event); }, { once: true });
      return;
    }
    // The zoom button includes a frame and sometimes blank space beside a
    // tall image. Only the image itself has coordinates for a pointer note.
    const rect = image.getBoundingClientRect();
    if (event.detail && (event.clientX < rect.left || event.clientX >= rect.right ||
        event.clientY < rect.top || event.clientY >= rect.bottom)) return;
    if (pending) {
      field.focus({ preventScroll: true });
      return;
    }
    const spot = { image: pathOf(image),
      x: event.detail ? (event.clientX - rect.left) / rect.width : .5,
      y: event.detail ? (event.clientY - rect.top) / rect.height : .5 };
    openForm(spotAnchor(image, spot), null, { from: image.closest('button') });
  }
  if (changes) root.addEventListener('click', annotatePicture, true);
  root.addEventListener('click', onClick);

  tray.addEventListener('click', event => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('.plan-notes-chat')) return;
    if (target.closest('[data-plan-notes-collapse]')) return void minimize(!tray.hasAttribute('data-minimized'));
    // A click anywhere on the minimized row, outside its buttons, opens the box.
    if (tray.hasAttribute('data-minimized')) {
      if (!target.closest('a, button, orc-button')) minimize(false);
      return;
    }
    if (target.closest('[data-plan-notes-toggle]')) {
      draftsFolded = !draftsFolded;
      paint();
      return;
    }
    if (target.closest('[data-plan-notes-clear]:not([disabled])')) return void clearDrafts();
    const toggle = target.closest('.plan-notes-earlier-head, .plan-notes-revision-head');
    if (toggle) {
      const revision = toggle.querySelector('[data-plan-notes-revision]')?.dataset.planNotesRevision;
      if (!revision) earlierOpen = !earlierOpen;
      else if (!openedRevisions.delete(revision)) openedRevisions.add(revision);
      stopFold();
      paint();
      return;
    }
    if (target.closest('[data-plan-notes-current]')) {
      const id = notes.model.sent?.id || null;
      // Measured before a running fold stops, so a second click turns back from where it is.
      const from = tray.getBoundingClientRect().height;
      const current = () => tray.querySelector('[data-plan-notes-current] + .plan-notes-answers');
      const listFrom = current()?.getBoundingClientRect().height || 0;
      stopFold();
      const folding = foldedBatch !== id;
      const gone = folding ? current() : null;
      foldedBatch = folding ? id : null;
      paint();
      // Animations off in Settings → Appearance, or reduce motion, keeps the snap.
      if (!reducedMotion()) stopFold = animateAnswersFold(tray, { from, listFrom, gone });
      return;
    }
    const removed = target.closest('[data-plan-note-delete]');
    if (removed && !removed.disabled) {
      const id = removed.dataset.planNoteDelete;
      return void post('artifact-feedback-draft', { action: 'delete', draftId: id }).then(async reply => {
        if (!reply) return;
        await load({ force: true });
        offerNotesUndo([id], 'Deleted a note', 'The note is back');
      });
    }
    const shown = target.closest('[data-plan-note-images]');
    if (shown) {
      const id = shown.dataset.planNoteImages;
      const note = [...notes.model.drafts, ...(notes.model.sent?.items || []),
        ...(notes.model.earlier || []).flatMap(revision => revision.items)].find(item => item.id === id);
      openNoteImages(runId, note);
      return;
    }
    const jump = target.closest('[data-plan-note-jump]');
    if (jump) {
      const mark = document.getElementById(`plan-note-${jump.dataset.planNoteJump}`);
      revealPlanNote(mark, changes);
      const shot = mark?.closest('.plan-note-shot');
      (mark?.closest('.plan-noted') || shot || mark)?.scrollIntoView({ block: 'center', behavior: shot ? 'auto' : 'smooth' });
      // A note on a picture reopens the picture, where its pin and words are.
      if (changes && shot) {
        mark.scrollIntoView({ block: 'center' });
        shot.closest('button')?.focus({ preventScroll: true });
      } else if (shot) {
        jump.focus({ preventScroll: true });
        shot.querySelector('img')?.click();
      }
      return;
    }
    if (target.closest('[data-plan-notes-retry]:not([disabled])') && notes.model.sent) {
      const retry = notes.model.sent.retry;
      send({ batchId: retry?.id || notes.model.sent.id }, retry?.count || notes.model.sent.items.length,
        { followUp: Boolean(retry) });
    }
  });

  // Saves whether the box is minimized, with the batch whose answers show now,
  // so only answers to a later batch open it again.
  function saveMinimized(on) {
    const sent = notes.model.sent;
    minimizedSaved = on ? { minimized: true, answered: sent?.stage === 'answered' ? sent.id : null } : null;
    try {
      if (on) localStorage.setItem(minimizedKey, JSON.stringify(minimizedSaved));
      else localStorage.removeItem(minimizedKey);
    } catch {}
  }

  // Folds the whole box to one row, or opens it again as the reader left it.
  function minimize(on) {
    saveMinimized(on);
    stopFold();
    paint();
    tray.scrollTop = 0;
    announce(on ? 'Notes minimized' : 'Notes shown');
  }

  return {
    // True while the plan run rewrites the plan, when nothing should start.
    get revising() { return notes.model.sent?.stage === 'revising'; },
    chooseDesign,
    paint, paintStart, indexPictures, box,
    get annotating() { return changes && annotating; },
    annotate(on) {
      annotating = on;
      followed = '';
      paint();
      changes.showPictures(on);
      announce(on ? 'Choose any text or picture to add a note' : 'Stopped annotating');
    },
    // What the plan page's box can start or follow now (planBoxAction), or null
    // for a design. The page has filled the box's parts by then; `swapped` says
    // Start itself was drawn again.
    setLaunch(next, swapped = false) {
      if (swapped) startSwapped = performance.now();
      const moved = JSON.stringify(launch) !== JSON.stringify(next);
      launch = next;
      if (moved) paint();
      else paintComposer();
    },
    // `enabled` is whether this plan still takes notes; `key` changes when the
    // plan or its run's state does, which is when the server may hold more.
    update({ enabled, key }) {
      const turned = notes.enabled !== enabled;
      notes.enabled = enabled;
      if (turned) notes.model = planNotesModel(feedback, { historyOnly: !canCompose(), keep: changes?.keep });
      if (turned || key !== loadedKey) {
        loadedKey = key;
        load({ force: true });
      } else if (notes.model.sent?.stage === 'revising') load();
      if (turned || said) paint();
    },
    destroy() {
      // Pull request also keeps a half-written inline note on a tab switch.
      // Clear the detached boxes only after saving their attachments.
      if (changes) {
        saveDraft();
        delete message.dataset.chatDraft;
        alive = false;
      }
      closeForm({ kept: Boolean(changes) });
      window.orcClearAttachments?.(message);
      stopFold();
      replyLayout?.disconnect();
      fieldRuns.dispose();
      messageRuns.dispose();
      disposeDictation?.();
      alive = false;
      if (noteReaders.get(readerKey) === load) noteReaders.delete(readerKey);
      if (!changes) expirePlanRevision(runId);
      root.removeAttribute('data-annotating');
      root.removeAttribute('data-plan-notes');
      root.removeAttribute('data-plan-revising');
      document.removeEventListener(BUILD_MESSAGE, onBuildMessage);
      document.removeEventListener('orc:chat-draft', onChatDraft);
      clearInterval(timer);
      root.removeEventListener('click', onClick);
      root.removeEventListener('click', annotatePicture, true);
      planPictureNotes.delete(root);
    },
  };
}
