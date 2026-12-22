// orc-ui: notes on a plan (ui/js/plan-page.js). The reader clicks any text
// and writes a note on it, or types in the chat box along the foot of the
// plan, and Revise plan sends both together. A click on a picture opens it
// in the picture viewer (ui/js/palette.js), which steps through every picture
// on the plan and, with its own Annotate switch on, takes a note on the spot
// clicked (planPictureNotes below). The plan run revises the plan and answers
// each one (skills/_shared/artifact-feedback.md). Notes are kept by the server
// as artifact feedback on the planning page, so they survive a reload and
// reach the run's session as one batch.
import { CARD_CHEVRON, CARD_FOLD_TIMING } from './chat-card.js';
import { chatTabAvailable } from './chat-timeline.js';
import { bindChatSkills } from './chat-skills.js';
import { CHAT_KEY, announce, esc, showToast, submitChord } from './core.js';
import { harnessMark, modelAgent } from './agent-marks.js';
import { sessionModelBadge, sessionModelPillHtml } from './launch-options.js';
import { expirePlanRevision, syncPlanRevision } from './plan-starts.js';
import { reducedMotion } from './motion.js';
import { ATTACH_ACCEPT, ATTACH_ICON, ATTACH_LABEL, composerText, limitTrayImages, promptComposerHtml, trayImages } from './prompt-composer.js';
import { readSessionDraft, saveSessionDraft } from './session-draft.js';
import {
  NOTES_ARTIFACT, NOTES_SOURCE, NOTE_IMAGES_MAX, QUOTE_LIMIT,
  feedbackBatchModel, feedbackBatchPreview, noteImages, openNoteImages,
  planNoteAnchor, planNoteBodyHtml, planNoteImagePath,
  planNoteImageUrl, planNoteImagesCount, planNoteLabel, planNoteQuote,
  planNotesChatHash, planNotesCount, planNotesElapsed, planNotesModel,
  planNotesOutcomes, planNotesTurn, planPictureNotes, planSavedSummary,
  planNoteAttachmentsLabel, planSavedNotes, planRevisionTime, planStateHtml, sentNotesHtml,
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
const NOT_A_PART = 'a, button, orc-button, orc-copy-button, summary, input, textarea, select, .plan-note-form, .plan-note-mark, .plan-note-pin, .plan-section-notes-badge';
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
function minimizedHtml({ model }) {
  const { drafts, sent } = model;
  const end = collapseHtml(true);
  if (sent?.stage === 'revising') {
    const since = planNotesElapsed(sent.sentAt) ? sent.sentAt : '';
    return `<div class="plan-notes-min">
      <span class="status-spinner" aria-hidden="true"></span>
      <span class="plan-notes-min-title" role="status">Revising the plan</span>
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

function trayHtml(notes) {
  const { model, enabled, busy, error, runId } = notes;
  const { drafts, sent, earlier = [] } = model;
  const adding = enabled && sent?.stage !== 'revising';
  const first = planNotesArrowPart(notes);
  const endFor = part => (part === first ? collapseHtml(false) : '');
  // A part with no row of its own to end takes the arrow beside it.
  const lead = (part, html) => (endFor(part) ? `<div class="plan-notes-lead">${html}${endFor(part)}</div>` : html);
  const quote = (anchor, id) => (anchor?.spot || anchor?.exact
    ? `<button type="button" class="plan-notes-quote" data-plan-note-jump="${esc(id)}">${esc(planNoteQuote(notes.comparing && anchor.spot ? anchor.exact : planNoteLabel(anchor)))}</button>`
    : `<p class="plan-notes-quote">${esc(planNoteLabel(anchor))}</p>`);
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
    ? `<p class="plan-notes-status is-error" role="status">Your ${planNotesCount(sent.retry.count)} did not reach the plan's session.</p>
       <orc-button variant="ghost" size="compact" data-plan-notes-retry${busy ? ' disabled' : ''}>Send again</orc-button>` : '';
  const status = sent?.stage === 'revising'
    ? `${lead('status', `<div class="plan-notes-revising">
        <div class="plan-notes-revising-row">
          <p class="plan-notes-revising-title" role="status"><span class="status-spinner" aria-hidden="true"></span>Revising the plan</p>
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
      ? lead('status', `<p class="plan-notes-status is-error" role="status">Your ${planNotesCount(sent.items.length)} did not reach the plan's session.</p>
         <orc-button variant="ghost" size="compact" data-plan-notes-retry${busy ? ' disabled' : ''}>Send again</orc-button>`) : '';
  const answers = sent?.stage === 'answered' ? answersHtml(runId, sent, notes.folded, endFor('answers')) : '';
  const failure = error ? lead('failure', `<p class="plan-notes-status is-error" role="alert">${esc(error)}</p>`) : '';
  if (!reviewBar && !list && !status && !answers && !failure) return '';
  if (enabled && notes.minimized) return minimizedHtml(notes);
  // Earlier revisions head the box only while something of the current one shows.
  return `${earlierHtml(runId, earlier, notes.earlierOpen, notes.openedRevisions, endFor('earlier'))}${answers}${status}${reviewBar}${list}${failure}`;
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
    <input type="file" accept="${ATTACH_ACCEPT}" multiple hidden data-plan-note-file>
    <span class="plan-note-form-hint">Paste or drop media · Enter to add · Esc to cancel</span>
  </div>`;

const COMPOSE_PLACEHOLDER = 'What should change? Click any text or picture to leave a note on it';
const REVISING_PLACEHOLDER = 'What else should change?';

// The chat box along the foot of the plan, laid out as the run chat's is
// (ui/js/chat.js). Its message is a note on the whole plan. The model button
// opens that session's settings in Chat, separate from the build choices.
const composerHtml = () => promptComposerHtml({ id: 'plan-chat-text', label: 'Message about the plan', rows: 2,
  placeholder: COMPOSE_PLACEHOLDER, footer: `
    <span class="chat-composer-info"><button type="button" class="chat-session-settings plan-chat-model" data-plan-chat-model aria-haspopup="dialog" hidden></button></span>
    <span class="chat-actions">
      <orc-icon-button label="${ATTACH_LABEL}" size="compact" data-plan-note-attach>${ATTACH_ICON}</orc-icon-button>
      <input type="file" accept="${ATTACH_ACCEPT}" multiple hidden data-plan-note-file>
      <span class="plan-revision-summary" hidden></span>
      <orc-button variant="primary" size="compact" data-plan-chat-send disabled>Revise plan</orc-button>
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

// Words that can no longer go where they were written join the chat box's
// message, after what is there.
export const planDraftJoin = (...parts) => parts.map(part => String(part || '').trim()).filter(Boolean).join('\n\n');

// The shared image tray (ATTACHMENTS_JS) keeps a textarea's images under its
// id, and every plan page makes a box with the same id. Each box gets its own
// name, so one box never reads or clears the images of a box made earlier.
let boxes = 0;

// The server's answer when a note names a staged image that is gone
// (store_staged_images in ui/serve.py), and the image's file name.
const missingImage = (failure, images) => (/not an attached (?:image|file)|not on this machine/.test(failure)
  ? images.find(reference => failure.includes(reference.split('/').pop())) : null);

// Wires a note box's images: up to NOTE_IMAGES_MAX, pasted, dropped or
// picked with its paperclip. `sending()` is true while a note carrying them
// is on its way, when the server still has to copy them.
function noteImageBox(box, field, picker, sending) {
  field.dataset.orcAttachmentKey = `plan-note:${++boxes}`;
  const attached = () => trayImages(field);
  const limit = limitTrayImages(box, { max: NOTE_IMAGES_MAX, fieldFor: () => field, holder: 'A note' });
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
      if (attached().length > NOTE_IMAGES_MAX) { announce(`A note holds at most ${NOTE_IMAGES_MAX} attachments`); return false; }
      return true;
    },
  };
}

// `root` is the plan page and `dock` the element along its foot that holds
// the notes and the chat box. `source()` is the plan as written, and
// `changed()` tells the page that what can start may have changed.
export function mountPlanNotes({ root, dock, runId, meta, source, changed }) {
  const notes = { model: { drafts: [], sent: null, earlier: [] }, enabled: false, canMutate: false, busy: false, error: '', runId };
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
  const minimizedKey = `orc-plan-notes:${runId}`;
  let minimizedSaved = null;
  try { minimizedSaved = JSON.parse(localStorage.getItem(minimizedKey)); } catch {}
  // Stops the answers' fold motion, leaving the tray as last drawn.
  let stopFold = () => {};
  const form = document.createElement('form');
  form.className = 'plan-note-form';
  form.innerHTML = FORM_HTML;
  const field = form.querySelector('textarea');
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
  dock.innerHTML = `<div class="plan-chat-lane"><div class="plan-notes" hidden></div>${composerHtml()}</div>`;
  const tray = dock.querySelector('.plan-notes');
  const composer = dock.querySelector('.newconv-prompt');
  const message = composer.querySelector('textarea');
  const sendButton = composer.querySelector('[data-plan-chat-send]');
  const summary = composer.querySelector('.plan-revision-summary');
  const modelBadge = composer.querySelector('[data-plan-chat-model]');
  modelBadge.addEventListener('click', () => {
    location.hash = `${encodeURIComponent(runId)}/${CHAT_KEY}?settings=model`;
  });
  const messageImages = noteImageBox(composer, message, composer.querySelector('[data-plan-note-file]'), () => sending);
  const messageRuns = bindChatSkills(message, null, { skills: false, ownRun: runId });
  submitChord(message, () => sendButton, true);

  // Unsent words come back after a reload (planDraft above). The chat box
  // takes its message and images at once. A note box waits for the plan and
  // its notes to be drawn, then opens on its part again (placeSavedNote).
  const draftKey = `orcPlanDraft:${runId}`;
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
    message.value = planDraftJoin(saved.message, saved.picture);
    giveImages(message, Array.isArray(saved.images) ? saved.images : []);
    if (saved.picture) saveDraft();
  }
  function saveDraft() {
    if (!alive || !draftRestored) return;
    const note = pending ? { anchor: pending.anchor, text: field.value, images: imagesIn(formImages, field) } : savedNote;
    saveSessionDraft(draftKey, planDraft({ message: message.value, images: imagesIn(messageImages, message), note, picture }));
  }
  const regions = () => [...root.querySelectorAll(NOTE_REGIONS)];
  const regionOf = node => regions().find(region => region.contains(node));
  // A part's place in the text of every region before it and its own.
  function offsetOf(node) {
    let before = 0;
    for (const region of regions()) {
      if (!region.contains(node)) { before += region.textContent.length; continue; }
      const range = document.createRange();
      range.selectNodeContents(region);
      range.setEndBefore(node);
      return before + range.toString().length;
    }
    return 0;
  }
  const fullText = () => regions().map(region => region.textContent).join('');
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
  // The plan's own pictures, not ones pasted into a note being written.
  const pictures = () => regions().flatMap(region => [...region.querySelectorAll('img')]).filter(image => !image.closest('.plan-note-form'));
  const pictureAt = path => pictures().find(image => planNoteImagePath(image.getAttribute('src'), runId) === path);

  // Also tidies a form a redrawn plan has already taken off the page.
  function closeForm({ refocus = false, kept = false } = {}) {
    if (!form.isConnected && !pending) return;
    const from = pending?.from;
    formImages.drop({ kept });
    form.remove();
    pending = null;
    field.value = '';
    waiting.delete(field);
    saveDraft();
    if (refocus) from?.focus?.({ preventScroll: true });
  }

  function openForm(anchor, place, { from = null } = {}) {
    closeForm();
    pending = { anchor, from };
    form.querySelector('label').textContent = `Note on ${planNoteQuote(planNoteLabel(anchor), 60)}`;
    place(form);
    field.focus({ preventScroll: true });
    form.scrollIntoView({ block: 'nearest' });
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
      openForm(note.anchor, placeAt(block));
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
    if (!exact) return null;
    return blocks.find(candidate => offsetOf(candidate) === anchor.start && candidate.textContent.startsWith(exact))
      || blocks.find(candidate => candidate.textContent.slice(0, QUOTE_LIMIT) === exact) || null;
  }
  // A note's box sits under the part it is on, inside a list item or cell.
  const placeAt = block => node => (block.matches('li, td, th') ? block.append(node) : (block.closest('.design-option-head') || block).after(node));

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
    root.querySelectorAll('.plan-note-mark, .plan-note-pin, .plan-section-notes-badge').forEach(node => node.remove());
    root.querySelectorAll('.plan-noted').forEach(node => node.classList.remove('plan-noted'));
    root.toggleAttribute('data-plan-notes', takes());
    const images = pictures();
    // A picture click opens the viewer, and the pointer says so.
    images.forEach(image => {
      if (image.title && !('planOpenTip' in image.dataset)) return;
      image.title = takes() ? OPEN_NOTE_TIP : OPEN_TIP;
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
      if (anchor.spot) {
        const image = pictureAt(anchor.spot.image);
        if (!historical) recordSection(image?.closest('.plan-section, .design-brief'), anchor);
        if (!image) return;
        const pin = Object.assign(pinHtml(anchor.spot, String(n)), { id: `plan-note-${draft.id}` });
        pin.classList.toggle('is-working', working);
        if (historical) pin.title = draft.body || '';
        frame(image).append(pin);
        return;
      }
      // A note on the whole plan quotes nothing, so it marks no part.
      const block = blockFor(anchor, blocks);
      if (!historical && anchor.exact) recordSection(block?.closest('.plan-section, .design-brief'), anchor);
      if (!block) return;
      block.classList.add('plan-noted');
      const mark = document.createElement('span');
      mark.className = `plan-note-mark${working ? ' is-working' : ''}`;
      mark.id = `plan-note-${draft.id}`;
      mark.dataset.n = String(n);
      mark.setAttribute('aria-hidden', 'true');
      block.prepend(mark);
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
    hint.hidden = !startSummary;
    for (const action of root.querySelectorAll('[data-plan-start], [data-plan-start-each]')) describeAction(action, hint);
  }

  // The chat box stays active while Orc revises the plan so follow-up notes
  // can steer or queue behind the running revision.
  function paintComposer() {
    const open = canCompose();
    const revising = notes.model.sent?.stage === 'revising';
    composer.hidden = !open;
    // Once a step has started the tray shows history only, but subsequent
    // Starts still receive the plan's saved notes.
    const drafts = revising ? 0 : open ? notes.model.drafts.length : planSavedNotes(feedback).length;
    const { revision, start } = planNoteSummaries(drafts, open && Boolean(message.value.trim()),
      open ? imagesIn(messageImages, message) : []);
    const handoff = revising ? '' : start;
    if (handoff !== startSummary) {
      startSummary = handoff;
      paintStart();
    }
    message.disabled = !open || notes.busy;
    message.placeholder = revising ? REVISING_PLACEHOLDER : drafts ? 'Add a message for the revision (optional)' : COMPOSE_PLACEHOLDER;
    const current = meta();
    const badge = sessionModelBadge(current);
    const badgeHtml = sessionModelPillHtml(current, {}, {
      markFor: (model, agent) => harnessMark(modelAgent(model, agent))?.[1] || '',
    });
    if (modelBadge.dataset.html !== badgeHtml) {
      modelBadge.innerHTML = badgeHtml;
      modelBadge.dataset.html = badgeHtml;
    }
    modelBadge.disabled = !chatTabAvailable({ meta: current }) || notes.busy;
    const action = modelBadge.disabled ? '' : 'Change the plan model and effort in Chat';
    modelBadge.title = [badge.text, action, badge.title].filter(Boolean).join('. ');
    modelBadge.setAttribute('aria-label', [badge.text, badge.speedName, action].filter(Boolean).join(', '));
    modelBadge.hidden = !badge.text;
    if (summary.textContent !== revision) {
      summary.textContent = revision;
      summary.hidden = !revision;
      describeAction(sendButton, summary);
    }
    const label = revising ? 'Send follow-up' : 'Revise plan';
    if (sendButton.textContent !== label) sendButton.textContent = label;
    sendButton.toggleAttribute('disabled', !open || notes.busy || !revision);
  }

  function paint() {
    if (!alive) return;
    const editable = canCompose();
    if (editable) restoreDraft();
    if (!notes.model.drafts.length) draftsFolded = false;
    dock.classList.toggle('plan-history', !editable && notes.model.sent?.stage === 'answered');
    const folded = Boolean(foldedBatch) && foldedBatch === notes.model.sent?.id;
    const comparing = !!root.querySelector('.design-compare');
    const stays = editable && planNotesStayMinimized(minimizedSaved, notes.model.sent);
    if (editable && minimizedSaved?.minimized && !stays) saveMinimized(false);
    // An error opens the box without forgetting that the reader minimized it.
    const minimized = stays && !planNotesNeedsOpen(notes);
    const html = trayHtml({ ...notes, comparing, enabled: editable, error: editable ? notes.error : '', folded, earlierOpen, openedRevisions, draftsFolded, minimized });
    if (tray.dataset.painted !== html) {
      const held = tray.contains(document.activeElement) ? document.activeElement : null;
      const key = held?.dataset.planNoteJump || held?.dataset.planNoteDelete;
      const revision = held?.dataset.planNotesRevision;
      stopFold();
      tray.dataset.painted = html;
      tray.innerHTML = html;
      tray.hidden = !html;
      tray.toggleAttribute('data-minimized', Boolean(html) && minimized);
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
    placeSavedNote();
    // When the plan stops taking notes, as at Start work, the box fades out
    // before it gives its room back.
    if (tray.hidden && !canCompose() && !dock.hidden && !leaving && dock.isConnected && !reducedMotion()) {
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
      dock.hidden = tray.hidden && composer.hidden;
    }
    // A plan drawn again takes the open form with it.
    if (pending && !form.isConnected) closeForm();
    if (!takes()) closeForm();
    paintMarks();
    tickTimer();
    viewer.onchange?.();
  }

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
        notes.model = planNotesModel(feedback, { historyOnly: !canCompose() });
        loadedAt = Date.now();
        paint();
        const active = notes.model.sent?.stage === 'revising';
        if (canCompose()) syncPlanRevision(runId, active);
        if (revising !== active) changed();
      } catch { /* The notes stay as they were; the next run update asks again. */ }
      finally { loading = null; }
    })();
    return loading;
  }

  async function post(action, body) {
    notes.busy = true;
    notes.error = '';
    paint();
    let reply = null;
    let failure = '';
    try {
      const response = await fetch(`/runs/${encodeURIComponent(runId)}/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      reply = await response.json().catch(() => null);
      if (!response.ok) failure = reply?.error || `the server answered ${response.status}`;
    } catch { failure = 'Orc could not be reached'; }
    notes.busy = false;
    if (!alive) return null;
    if (failure) {
      notes.error = failure;
      paint();
      return null;
    }
    return reply || {};
  }

  async function digest() {
    try {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source()));
      return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');
    } catch { return '0'.repeat(64); }   // The server reads the plan and works out its own.
  }

  // Keeps one note with the server, or answers null and leaves why in notes.error.
  const create = async (anchor, body, images = []) => post('artifact-feedback-draft', { action: 'create', draft: {
    kind: 'artifact', body, anchor, ...(images.length ? { images } : {}),
    artifact: { key: NOTES_ARTIFACT, label: 'Plan', sourcePath: NOTES_SOURCE, viewPath: NOTES_ARTIFACT,
      digest: await digest(), version: 'latest', phaseOwner: 'planning', sourcePaths: [NOTES_SOURCE] },
  } });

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
    draft(text) {
      picture = String(text || '');
      saveDraft();
    },
  };
  planPictureNotes.set(root, viewer);

  async function add() {
    const body = fieldRuns.mentions(field.value).trim();
    const images = formImages.attached();
    if ((!body && !images.length) || !pending || notes.busy || !formImages.ready()) return;
    if (!await keep(pending.anchor, body, form, images, field)) return;
    closeForm({ kept: true });
    announce('Note added');
    await load({ force: true });
    message.focus({ preventScroll: true });
  }

  async function send(body, count, { followUp = false } = {}) {
    const reply = await post('artifact-feedback-submit', body);
    if (!reply) {
      await load({ force: true });
      return announce(`Notes not sent: ${notes.error}`);
    }
    announce(reply.delivery === 'send'
      ? followUp
        ? (reply.steered ? 'Note sent to the active revision.' : 'Note queued for this revision.')
        : `${planNotesCount(count)} sent. Orc is revising the plan.`
      : 'The notes are saved, but the plan\'s session could not be reached.');
    await load({ force: true });
    changed();
  }

  // The composer message becomes a note on the whole plan and
  // goes with every note waiting, as one batch (or immediately as a follow-up
  // batch while Orc is already revising).
  async function sendMessage() {
    if (!canCompose() || notes.busy || !messageImages.ready()) return;
    const wasRevising = notes.model.sent?.stage === 'revising';
    const refocus = document.activeElement === message;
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

  async function clearDrafts() {
    if (!takes() || notes.busy || !notes.model.drafts.length) return;
    const count = notes.model.drafts.length;
    const reply = await post('artifact-feedback-draft', { action: 'clear', artifactKey: NOTES_ARTIFACT });
    if (!reply) return;
    draftsFolded = false;
    announce(`Cleared ${planNotesCount(count)}`);
    await load({ force: true });
    if (alive && canCompose() && !message.disabled) message.focus({ preventScroll: true });
  }

  const onFormKey = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeForm({ refocus: true });
    } else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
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
    else if (event.target.closest('[data-plan-chat-send]:not([disabled])')) sendMessage();
  });
  // The shared image tray fires input when a box's images change, too.
  message.addEventListener('input', () => {
    paintComposer();
    saveDraft();
  });
  field.addEventListener('input', saveDraft);

  // A click on a part of the plan starts a note on it. A drag selects text
  // as it always did, a link or button keeps its own click, and a picture
  // opens in the viewer, which takes the notes on it.
  const onClick = event => {
    if (!takes() || event.defaultPrevented || event.button !== 0
        || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const badge = target.closest('.plan-section-notes-badge');
    if (badge) {
      event.stopPropagation();
      const section = badge.closest('.plan-section, .design-brief');
      section?.querySelector('.plan-noted, .plan-note-pin')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (target.tagName === 'IMG' || target.closest(NOT_A_PART) || !regionOf(target)) return;
    if (!getSelection().isCollapsed) return;
    // An open form sits in the plan, and its words are not the plan's.
    closeForm();
    const block = target.closest(NOTE_BLOCKS);
    if (!block || !regionOf(block)) return;
    event.stopPropagation();
    const text = block.textContent.trim();
    if (!text) return;
    const start = offsetOf(block) + (block.textContent.length - block.textContent.trimStart().length);
    openForm(planNoteAnchor(fullText(), start, text, headingPath(block)), placeAt(block));
  };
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
      // Animations off in Settings → Visuals, or reduce motion, keeps the snap.
      if (!reducedMotion()) stopFold = animateAnswersFold(tray, { from, listFrom, gone });
      return;
    }
    const removed = target.closest('[data-plan-note-delete]');
    if (removed && !removed.disabled) {
      return void post('artifact-feedback-draft', { action: 'delete', draftId: removed.dataset.planNoteDelete })
        .then(reply => { if (reply) { announce('Note deleted'); return load({ force: true }); } return null; });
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
      const shot = mark?.closest('.plan-note-shot');
      (mark?.closest('.plan-noted') || shot || mark)?.scrollIntoView({ block: 'center', behavior: shot ? 'auto' : 'smooth' });
      // A note on a picture reopens the picture, where its pin and words are.
      shot?.querySelector('img')?.click();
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
    async chooseDesign(round, option) {
      if (!takes() || notes.busy || !/^\d+$/.test(round) || !/^[A-F]$/.test(option)) return;
      if (message.value.trim() || messageImages.attached().length || notes.model.drafts.length || pending) {
        showToast('Send or clear your notes before choosing a layout.');
        message.focus();
        return;
      }
      message.value = `Use ${option} from design round ${round} for the visual plan.`;
      await sendMessage();
    },
    paint, paintStart,
    // `enabled` is whether this plan still takes notes; `key` changes when the
    // plan or its run's state does, which is when the server may hold more.
    update({ enabled, key }) {
      const turned = notes.enabled !== enabled;
      notes.enabled = enabled;
      if (turned) notes.model = planNotesModel(feedback, { historyOnly: !canCompose() });
      if (turned || key !== loadedKey) {
        loadedKey = key;
        load({ force: true });
      } else if (notes.model.sent?.stage === 'revising') load();
      if (turned) paint();
    },
    destroy() {
      // Leaving the plan puts an unsent note away, as Cancel does. A message
      // typed in the chat box stays with its images for when the plan opens
      // again, as the run chat's does.
      closeForm();
      window.orcClearAttachments?.(message);
      stopFold();
      fieldRuns.dispose();
      messageRuns.dispose();
      alive = false;
      expirePlanRevision(runId);
      clearInterval(timer);
      root.removeEventListener('click', onClick);
      planPictureNotes.delete(root);
    },
  };
}
