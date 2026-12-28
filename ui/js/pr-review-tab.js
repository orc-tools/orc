import { EDIT_ICON, focusControl } from './core.js';
import { announce, esc } from './dom-text.js';
import { emojiReady, emojifyHtml } from './github-emoji.js';
import { askAboutInReview, mountReviewChat, unmountReviewChat, updateReviewChat } from './review-chat.js';
import { commentWhyHtml } from './review-comment.js';
import { MAX_IMAGES, entryFor, prNumberHtml, footHtml, imagesHtml, imagesWord, loadPrReview, replyEditorHtml, repaintWithEmoji, saveReviewBody, sendReviewChange, shortWhere, wirePostButtons, wireReplyEditor } from './pr-review-card.js';

// orc-ui: the Your review tab (#<run>/__review__) of a review of a colleague's
// PR, beside Chat once the drafted comments are walked. Each kept comment sits
// under its file and the diff lines it is on, in a box styled as the pending
// comment GitHub will show, with Edit and Drop; the note sits above them,
// dropped comments below with Put back, and the review's post buttons at the
// foot, under a chat box for talking the review over with Orc (review-chat.js).
// The note has a line in the post bar too, so it can be written beside the
// buttons that post it.
// Chat's card (pr-review-card.js) is the short view of the same model.

let prtView = null;
let prtNextEdit = 0;

// TESTABLE: review tab hunk rows
// The lines a comment is on, numbered on the new side as GitHub numbers them:
// from the hunk's own @@ header when it kept one, otherwise counting back
// from the commented line, which the drafted hunk ends on. Removed lines have
// no new-side number. The commented line is marked.
export function prtHunkRows(hunk, line) {
  const raw = String(hunk || '').replace(/\n+$/, '');
  if (!raw) return [];
  const rows = raw.split('\n').map(text => {
    if (text.startsWith('@@') || text.startsWith('\\')) return { kind: 'meta', sign: '', text, num: null, on: false };
    const sign = text[0];
    const kind = sign === '+' ? 'add' : sign === '-' ? 'del' : 'ctx';
    return { kind, sign: kind === 'ctx' ? ' ' : sign, text: [' ', '+', '-'].includes(sign) ? text.slice(1) : text, num: null, on: false };
  });
  const header = rows.findLastIndex(row => row.kind === 'meta' && row.text.startsWith('@@'));
  const start = header === -1 ? null : Number((rows[header].text.match(/\+(\d+)/) || [])[1]);
  if (start) {
    let next = start;
    for (const row of rows.slice(header + 1)) {
      if (row.kind === 'add' || row.kind === 'ctx') row.num = next++;
    }
  } else if (Number.isInteger(line) && line > 0) {
    let next = line;
    for (const row of [...rows].reverse()) {
      if (row.kind === 'meta') break;
      if (row.kind !== 'del') row.num = next--;
    }
  }
  const marked = rows.find(row => line && row.num === line) || [...rows].reverse().find(row => row.kind !== 'meta');
  if (marked && line) marked.on = true;
  return rows;
}
// END TESTABLE: review tab hunk rows

function prtHunkHtml(comment) {
  const rows = prtHunkRows(comment.diffHunk, comment.line);
  if (!rows.length) return '';
  return `<div class="prt-hunk" role="group" aria-label="The code the comment is on">${rows.map(row =>
    `<div class="prt-hunk-row is-${row.kind}${row.on ? ' is-on' : ''}"><span class="prt-num" aria-hidden="true">${row.num ?? ''}</span><span class="prt-sign" aria-hidden="true">${row.sign}</span><span class="prt-code">${esc(row.text)}</span></div>`).join('')}</div>`;
}

function prtEditButton(target, filled, aria) {
  return `<button type="button" class="prr-link" data-prr-edit="${esc(target)}">${filled ? 'Edit' : 'Add'}<span class="sr-only"> ${esc(aria)}</span></button>`;
}

// One pending comment as GitHub draws it: who, what it is, Pending, and its
// words, or the editor while you change them.
function prtBoxHtml(entry, { target, label, what, text, images, empty, open, aria, lead = '', extra = '' }) {
  if (prtEditingAt(entry, target, 'page')) {
    return `<div class="prt-box is-editing">${replyEditorHtml(target, label, text, entry, 'Save', entry.editImages)}</div>`;
  }
  const filled = text || images.length;
  const words = text ? `<p>${emojifyHtml(text)}</p>` : images.length ? '' : `<p class="prr-empty">${esc(empty)}</p>`;
  const actions = open || lead ? `<span class="prt-acts">${lead}${open ? prtEditButton(target, filled, aria) + extra : ''}</span>` : '';
  return `<div class="prt-box">
    <div class="prt-box-head"><strong>You</strong><span class="prt-what">${esc(what)}</span><span class="prt-pending">${entry.model.state === 'posted' ? 'Posted' : 'Pending'}</span>${actions}</div>
    <div class="prt-box-body">${words}${imagesHtml(entry.runId, images, false)}</div>
  </div>`;
}

// The note's box opens where its Add or Edit was pressed: the page's box or
// the post bar's note line. Comments only open on the page.
const prtEditingAt = (entry, target, at) => entry.editing === target && (entry.editAt || 'page') === at;

// The note's line in the post bar: Add a note (with Orc's suggestion beside
// it) while there is none, the note and a pencil once there is, and the note's
// box while it is written there. A posted review shows the note it posted.
function prtNoteLineHtml(model, entry, open) {
  if (open && prtEditingAt(entry, 'note', 'bar')) {
    return `<div class="prt-note-line is-editing">${replyEditorHtml('note', 'Your note', model.note || '', entry, 'Save', entry.editImages)}</div>`;
  }
  const images = model.noteImages?.length || 0;
  const what = '<span class="prr-row-what">Your note</span>';
  if (!model.note && !images) {
    if (!open) return '';
    const suggest = model.suggestedNote && entry.editing !== 'note'
      ? `<span class="prt-note-suggest">or use <q>${emojifyHtml(model.suggestedNote)}</q></span><button type="button" class="prr-link" data-prr-use-note data-prt-at="bar" aria-label="Use the suggested note"${entry.saving ? ' disabled' : ''}>Use it</button>`
      : '';
    return `<div class="prt-note-line">${what}<button type="button" class="prr-add-note" data-prr-edit="note" data-prt-at="bar">${EDIT_ICON}<span>Add a note</span></button>${suggest}</div>`;
  }
  const text = `<span class="prr-row-text">${model.note ? emojifyHtml(model.note) : imagesWord(images)}</span>`;
  const pencil = open ? `<orc-icon-button class="prr-row-edit" label="Edit note" size="compact" data-prr-edit="note" data-prt-at="bar">${EDIT_ICON}</orc-icon-button>` : '';
  return `<div class="prt-note-line">${what}${text}${pencil}</div>`;
}

// The Add or Edit button that opened a box, to give focus back to it.
function prtOpener(host, target, at) {
  const where = at === 'bar' ? '[data-prt-at="bar"]' : ':not([data-prt-at])';
  return host.querySelector(`[data-prr-edit="${CSS.escape(target)}"]${where}`);
}

// Orc's drafted note waits under an empty note as a suggestion: the review
// posts with no note unless you add one or take this.
function prtSuggestionHtml(model, entry, open) {
  if (!open || model.note || model.noteImages?.length || !model.suggestedNote || entry.editing === 'note') return '';
  return `<p class="prr-suggest"><span>Suggested: <q>${emojifyHtml(model.suggestedNote)}</q></span><button type="button" class="prr-link" data-prr-use-note${entry.saving ? ' disabled' : ''}>${entry.saving ? 'Saving…' : 'Use it'}<span class="sr-only"> as your note</span></button></p>
    ${entry.saveError && entry.editing !== 'note' ? `<p class="prr-save-error prr-suggest" role="alert">${esc(entry.saveError)}</p>` : ''}`;
}

function prtCommentHtml(comment, entry, open) {
  // Ask is there once the review is posted too: the comment can still be talked over.
  const ask = `<button type="button" class="prr-link prt-ask" data-prt-ask="${esc(comment.id)}">Ask<span class="sr-only"> Orc about ${esc(comment.header)}</span></button>`;
  const drop = open ? `<button type="button" class="prr-link" data-prr-keep="${esc(comment.id)}" data-kept="false">Drop<span class="sr-only"> ${esc(comment.header)}</span></button>` : '';
  const box = prtBoxHtml(entry, {
    target: comment.id, label: 'Your comment', what: comment.header, text: comment.body, images: comment.images || [],
    empty: '', open, aria: `your comment on ${comment.header}`, lead: ask, extra: drop,
  });
  const found = commentWhyHtml(comment.finding, comment) || (comment.finding ? `<p class="prt-found">Orc found: ${esc(comment.finding)}</p>` : '');
  const head = comment.path
    ? `<code title="${esc(comment.path)}">${esc(comment.path)}</code>${comment.line ? `<span class="prt-line">line ${comment.line}</span>` : ''}`
    : '<span class="prt-line">Review comment</span>';
  return `<article class="prt-file" data-comment="${esc(comment.id)}" aria-label="${esc(comment.header)}">
    <div class="prt-file-head">${head}</div>
    ${prtHunkHtml(comment)}
    <div class="prt-thread">${box}${found}</div>
  </article>`;
}

function prtDroppedHtml(comment, open) {
  return `<li class="prt-dropped" data-comment="${esc(comment.id)}"><span class="prr-chip">Dropped</span><span class="prt-dropped-title">${esc(comment.header)}</span>${shortWhere(comment)}${open ? `<button type="button" class="prr-link" data-prr-keep="${esc(comment.id)}" data-kept="true">Put back<span class="sr-only"> ${esc(comment.header)}</span></button>` : ''}</li>`;
}

function prtSubtitle(model) {
  const kept = model.comments.filter(comment => comment.kept).length;
  const dropped = model.comments.length - kept;
  const parts = [];
  const who = model.authorName || model.author;
  if (who) parts.push(`to ${esc(who)}`);
  parts.push(kept === 1 ? '1 comment' : `${kept} comments`);
  if (dropped) parts.push(`${dropped} dropped`);
  parts.push(model.state === 'posted' ? 'posted on GitHub' : 'nothing is on GitHub yet');
  return parts.join(' · ');
}

function prtHtml(model, entry) {
  const open = model.state !== 'posted' && !entry.posting;
  const kept = model.comments.filter(comment => comment.kept);
  const dropped = model.comments.filter(comment => !comment.kept);
  const note = prtBoxHtml(entry, {
    target: 'note', label: 'Your note', what: 'review note', text: model.note, images: model.noteImages || [],
    empty: 'None. The review posts without a note.', open, aria: 'your note',
  });
  return `<div class="prt-page">
      <h1 class="prt-title" id="prt-title">Your review of PR ${prNumberHtml(model)}</h1>
      <p class="prt-sub">${prtSubtitle(model)}</p>
      <div class="prt-overall" data-comment="note">${note}${prtSuggestionHtml(model, entry, open)}</div>
      ${kept.map(comment => prtCommentHtml(comment, entry, open)).join('')}
      ${dropped.length ? `<ul class="prt-dropped-list" aria-label="Dropped comments">${dropped.map(comment => prtDroppedHtml(comment, open)).join('')}</ul>` : ''}
    </div>`;
}

export const reviewTabMounted = id => !!prtView && prtView.runId === id && prtView.root.isConnected;

export function mountReviewTab(run, container) {
  if (reviewTabMounted(run.id) && prtView.root.parentElement === container) {
    updateReviewTab(run);
    return;
  }
  unmountReviewTab();
  // The page and the post bar repaint with the draft; the chat box between
  // them is drawn once, so a repaint never takes its words or focus.
  container.innerHTML = `<section class="prt" aria-labelledby="prt-title">
    <div class="prt-content"></div>
    <div class="prt-foot" hidden><div class="review-chat"></div><div class="prt-bar"></div></div>
  </section>`;
  const root = container.firstElementChild;
  prtView = { runId: run.id, root, run, content: root.querySelector('.prt-content'), foot: root.querySelector('.prt-foot'),
    chat: root.querySelector('.review-chat'), bar: root.querySelector('.prt-bar') };
  updateReviewTab(run);
}

export function unmountReviewTab() {
  prtView = null;
  unmountReviewChat();
}

// A new version of the draft loads the model again, then draws the tab.
export function updateReviewTab(run) {
  if (!reviewTabMounted(run.id)) return;
  prtView.run = run;
  const entry = loadPrReview(run, () => prtRepaint(run.id));
  prtPaint(entry);
  updateReviewChat(run);
}

function prtRepaint(runId) {
  if (reviewTabMounted(runId)) prtPaint(entryFor(runId));
}

function prtPaint(entry) {
  const view = prtView;
  const host = view.root;
  const run = view.run;
  const model = entry.model;
  const jumpTo = model ? prtTakeOpenEdit(entry) : null;
  const signature = JSON.stringify([!entry.editing && emojiReady(), model, entry.error, entry.editing, entry.editAt, entry.editImages, entry.saving, entry.saveError, entry.posting, entry.postError,
    entry.slackAdding, entry.slackError, entry.slackDismissed]);
  if (host.dataset.signature === signature) {
    prtScrollTo(host, jumpTo);
    return;
  }
  const oldEditor = host.querySelector('#prr-edit');
  const draft = oldEditor?.value;
  const draftTarget = host.querySelector('[data-prr-save]')?.dataset.prrSave;
  const focusedEditButton = document.activeElement?.closest?.('[data-prr-edit]');
  const focusedEdit = focusedEditButton && host.contains(focusedEditButton)
    ? { target: focusedEditButton.dataset.prrEdit, at: focusedEditButton.dataset.prtAt }
    : null;
  // Images pasted but not saved yet belong to the box, which this repaint
  // replaces; the new box takes them back.
  const pasted = oldEditor?.dataset.prrImages != null ? window.orcTextareaAttachments?.(oldEditor) || [] : [];
  host.dataset.signature = signature;
  repaintWithEmoji(() => prtRepaint(run.id));
  view.content.innerHTML = model ? prtHtml(model, entry) : `<p class="prt-sub">${esc(entry.error || 'Loading your review…')}</p>`;
  view.bar.innerHTML = model ? prtNoteLineHtml(model, entry, model.state !== 'posted' && !entry.posting) + footHtml(model, entry) : '';
  view.foot.hidden = !model;
  if (model) mountReviewChat(view.chat, run);
  const repaint = () => prtRepaint(run.id);
  const editor = host.querySelector('#prr-edit');
  if (editor) {
    if (editor.dataset.prrImages != null) {
      // One tray per run and target, so no other box reads these images.
      editor.dataset.orcAttachmentKey = `prr:${run.id}:${entry.editing}:${entry.editGeneration}`;
      if (pasted.length && draftTarget === entry.editing) window.orcRestoreAttachments?.(editor, pasted);
      prtWireImages(host, entry, editor, repaint);
    }
    if (draft != null && draftTarget === entry.editing) editor.value = draft;
    editor.focus({ preventScroll: true });
  }
  prtScrollTo(host, jumpTo);
  host.querySelectorAll('[data-prr-edit]').forEach(button => {
    button.onclick = () => {
      prtBeginEdit(entry, button.dataset.prrEdit, button.dataset.prtAt);
      repaint();
    };
  });
  const cancel = host.querySelector('[data-prr-cancel]');
  if (cancel) {
    cancel.onclick = () => {
      const target = entry.editing;
      const at = entry.editAt;
      prtDiscardPasted(editor);
      entry.editing = null;
      entry.saveError = '';
      repaint();
      focusControl(prtOpener(host, target, at));
    };
  }
  wireReplyEditor(host, form => prtSaveBody(host, run, entry, form.dataset.prrSave, form.querySelector('textarea').value,
    form.querySelector('textarea')));
  host.querySelectorAll('[data-prr-use-note]').forEach(button => {
    button.onclick = () => prtSaveBody(host, run, entry, 'note', entry.model.suggestedNote, null, button.dataset.prtAt || 'page');
  });
  host.querySelectorAll('[data-prt-ask]').forEach(button => {
    button.onclick = () => {
      const comment = entry.model.comments.find(item => item.id === button.dataset.prtAsk);
      if (comment) askAboutInReview(run.id, prtQuote(comment));
    };
  });
  host.querySelectorAll('[data-prr-keep]').forEach(button => {
    button.onclick = () => prtSetKept(run, entry, button.dataset.prrKeep, button.dataset.kept === 'true');
  });
  wirePostButtons(host, run, entry, repaint);
  if (!entry.editing && focusedEdit) {
    focusControl(prtOpener(host, focusedEdit.target, focusedEdit.at));
  }
}

// What Ask on a comment puts in the chat box: the comment's title and where it is.
export function prtQuote(comment) {
  const where = comment.path ? `${comment.path}${comment.line ? `:${comment.line}` : ''}` : '';
  return { kind: 'comment', id: comment.id, title: comment.header, where };
}

function prtBeginEdit(entry, target, at = 'page') {
  entry.editing = target;
  entry.editAt = at;
  entry.editGeneration = ++prtNextEdit;
  entry.editImages = [...prtSavedImages(entry.model, target)];
  entry.saveError = '';
}

// The card's comment pencil leaves the comment in `openEdit`; the tab opens
// its box once, as its Edit would, unless a box is open already or the
// review can no longer change. Returns the open box's comment to scroll to.
function prtTakeOpenEdit(entry) {
  const target = entry.openEdit;
  if (!target) return null;
  entry.openEdit = null;
  const open = entry.model.state !== 'posted' && !entry.posting;
  const kept = entry.model.comments.some(comment => comment.id === target && comment.kept);
  if (!open || !kept) return null;
  if (!entry.editing) prtBeginEdit(entry, target);
  // A box already open elsewhere keeps its unsaved words, and the tab shows it.
  return entry.editing;
}

function prtScrollTo(host, target) {
  if (target) host.querySelector(`[data-comment="${CSS.escape(target)}"]`)?.scrollIntoView({ block: 'center' });
}

function prtSavedImages(model, target) {
  if (target === 'note') return model.noteImages || [];
  return model.comments.find(item => item.id === target)?.images || [];
}

// The images pasted into a box that is being put away unsaved are thrown away.
function prtDiscardPasted(editor) {
  if (!editor || editor.dataset.prrImages == null) return;
  (window.orcTextareaAttachments?.(editor) || []).forEach(reference => {
    const name = reference.split('/').pop();
    fetch(`/api/attachments/${encodeURIComponent(name)}`, { method: 'DELETE' }).catch(() => {});
  });
  window.orcClearAttachments?.(editor);
}

// The editor's paperclip and the saved images' Remove buttons.
function prtWireImages(host, entry, editor, repaint) {
  const picker = host.querySelector('[data-prr-file]');
  host.querySelector('[data-prr-attach]')?.addEventListener('click', () => picker?.click());
  picker?.addEventListener('change', () => {
    const room = MAX_IMAGES - entry.editImages.length - (window.orcTextareaAttachments?.(editor) || []).length;
    const files = [...(picker.files || [])];
    picker.value = '';
    if (files.length > room) announce(`A comment holds at most ${MAX_IMAGES} images`);
    if (room > 0 && files.length) window.orcAttachFiles?.(editor, files.slice(0, room));
    editor.focus({ preventScroll: true });
  });
  host.querySelectorAll('[data-prr-remove-image]').forEach(button => {
    button.onclick = () => {
      entry.editImages = entry.editImages.filter(image => image !== button.dataset.prrRemoveImage);
      repaint();
    };
  });
}

// Saves the note or one comment, from its Edit box or from a Use it. From the
// Edit box it also saves the box's images: the saved ones still listed and
// any pasted in.
async function prtSaveBody(host, run, entry, target, body, editor = null, focusAt = null) {
  if (entry.saving) return;
  const repaint = () => prtRepaint(run.id);
  // Focus goes back to the Add or Edit in the place the words came from.
  const at = focusAt || entry.editAt || 'page';
  const withImages = editor?.dataset.prrImages != null;
  if (withImages && window.orcTextareaUploading?.(editor)) {
    entry.saveError = 'Wait for the image to finish adding.';
    repaint();
    return;
  }
  const pasted = withImages ? window.orcTextareaAttachments?.(editor) || [] : [];
  const images = withImages ? [...entry.editImages, ...pasted] : null;
  if (images && images.length > MAX_IMAGES) {
    entry.saveError = `A comment holds at most ${MAX_IMAGES} images.`;
    repaint();
    return;
  }
  entry.saving = true;
  entry.saveError = '';
  repaint();
  try {
    await saveReviewBody(run, entry, target, body, images);
    // The run keeps its own copies now; the box lets go of the uploads.
    const box = host.querySelector('#prr-edit');
    if (withImages && box) window.orcClearAttachments?.(box);
    entry.editing = null;
    entry.editImages = [];
  } catch (error) {
    entry.saveError = error.message;
  } finally {
    entry.saving = false;
    repaint();
    if (!entry.editing && reviewTabMounted(run.id)) focusControl(prtOpener(prtView.root, target, at));
  }
}

async function prtSetKept(run, entry, id, kept) {
  try {
    await sendReviewChange(run, entry, { target: id, kept });
    const comment = entry.model.comments.find(item => item.id === id);
    if (comment) comment.kept = kept;
    entry.postError = '';
  } catch (error) {
    entry.postError = error.message;
  }
  prtRepaint(run.id);
}
