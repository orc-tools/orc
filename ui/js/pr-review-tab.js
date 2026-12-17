import { announce, esc } from './dom-text.js';
import { emojiReady, emojifyHtml } from './github-emoji.js';
import { MAX_IMAGES, entryFor, prNumberHtml, footHtml, imagesHtml, loadPrReview, replyEditorHtml, repaintWithEmoji, saveReviewBody, sendReviewChange, shortWhere, wirePostButtons, wireReplyEditor } from './pr-review-card.js';

// orc-ui: the Your review tab (#<run>/__review__) of a review of a colleague's
// PR, beside Chat once the drafted comments are walked. Each kept comment sits
// under its file and the diff lines it is on, in a box styled as the pending
// comment GitHub will show, with Edit and Drop; the note sits above them,
// dropped comments below with Put back, and the review's post buttons at the
// foot. Chat's card (pr-review-card.js) is the short view of the same model.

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
function prtBoxHtml(entry, { target, label, what, text, images, empty, open, aria, extra = '' }) {
  if (entry.editing === target) {
    return `<div class="prt-box is-editing">${replyEditorHtml(target, label, text, entry, 'Save', entry.editImages)}</div>`;
  }
  const filled = text || images.length;
  const words = text ? `<p>${emojifyHtml(text)}</p>` : images.length ? '' : `<p class="prr-empty">${esc(empty)}</p>`;
  const actions = open ? `<span class="prt-acts">${prtEditButton(target, filled, aria)}${extra}</span>` : '';
  return `<div class="prt-box">
    <div class="prt-box-head"><strong>You</strong><span class="prt-what">${esc(what)}</span><span class="prt-pending">${entry.model.state === 'posted' ? 'Posted' : 'Pending'}</span>${actions}</div>
    <div class="prt-box-body">${words}${imagesHtml(entry.runId, images, false)}</div>
  </div>`;
}

// Orc's drafted note waits under an empty note as a suggestion: the review
// posts with no note unless you add one or take this.
function prtSuggestionHtml(model, entry, open) {
  if (!open || model.note || model.noteImages?.length || !model.suggestedNote || entry.editing === 'note') return '';
  return `<p class="prr-suggest"><span>Suggested: <q>${emojifyHtml(model.suggestedNote)}</q></span><button type="button" class="prr-link" data-prr-use-note${entry.saving ? ' disabled' : ''}>${entry.saving ? 'Saving…' : 'Use it'}<span class="sr-only"> as your note</span></button></p>
    ${entry.saveError && entry.editing !== 'note' ? `<p class="prr-save-error prr-suggest" role="alert">${esc(entry.saveError)}</p>` : ''}`;
}

function prtCommentHtml(comment, entry, open) {
  const drop = open ? `<button type="button" class="prr-link" data-prr-keep="${esc(comment.id)}" data-kept="false">Drop<span class="sr-only"> ${esc(comment.header)}</span></button>` : '';
  const box = prtBoxHtml(entry, {
    target: comment.id, label: 'Your comment', what: comment.header, text: comment.body, images: comment.images || [],
    empty: '', open, aria: `your comment on ${comment.header}`, extra: drop,
  });
  const found = comment.finding ? `<p class="prt-found">Orc found: ${esc(comment.finding)}</p>` : '';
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
    </div>
    <div class="prt-bar">${footHtml(model, entry)}</div>`;
}

export const reviewTabMounted = id => !!prtView && prtView.runId === id && prtView.root.isConnected;

export function mountReviewTab(run, container) {
  if (reviewTabMounted(run.id) && prtView.root.parentElement === container) {
    updateReviewTab(run);
    return;
  }
  unmountReviewTab();
  container.innerHTML = '<section class="prt" aria-labelledby="prt-title"></section>';
  prtView = { runId: run.id, root: container.firstElementChild, run };
  updateReviewTab(run);
}

export function unmountReviewTab() {
  prtView = null;
}

// A new version of the draft loads the model again, then draws the tab.
export function updateReviewTab(run) {
  if (!reviewTabMounted(run.id)) return;
  prtView.run = run;
  const entry = loadPrReview(run, () => prtRepaint(run.id));
  prtPaint(entry);
}

function prtRepaint(runId) {
  if (reviewTabMounted(runId)) prtPaint(entryFor(runId));
}

function prtPaint(entry) {
  const view = prtView;
  const host = view.root;
  const run = view.run;
  const model = entry.model;
  const signature = JSON.stringify([!entry.editing && emojiReady(), model, entry.error, entry.editing, entry.editImages, entry.saving, entry.saveError, entry.posting, entry.postError,
    entry.slackAdding, entry.slackError, entry.slackDismissed]);
  if (host.dataset.signature === signature) return;
  const oldEditor = host.querySelector('#prr-edit');
  const draft = oldEditor?.value;
  const draftTarget = host.querySelector('[data-prr-save]')?.dataset.prrSave;
  // Images pasted but not saved yet belong to the box, which this repaint
  // replaces; the new box takes them back.
  const pasted = oldEditor?.dataset.prrImages != null ? window.orcTextareaAttachments?.(oldEditor) || [] : [];
  host.dataset.signature = signature;
  repaintWithEmoji(() => prtRepaint(run.id));
  host.innerHTML = model ? prtHtml(model, entry) : `<p class="prt-sub">${esc(entry.error || 'Loading your review…')}</p>`;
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
  host.querySelectorAll('[data-prr-edit]').forEach(button => {
    button.onclick = () => {
      const target = button.dataset.prrEdit;
      entry.editing = target;
      entry.editGeneration = ++prtNextEdit;
      entry.editImages = [...prtSavedImages(entry.model, target)];
      entry.saveError = '';
      repaint();
    };
  });
  const cancel = host.querySelector('[data-prr-cancel]');
  if (cancel) {
    cancel.onclick = () => {
      const target = entry.editing;
      prtDiscardPasted(editor);
      entry.editing = null;
      entry.saveError = '';
      repaint();
      host.querySelector(`[data-prr-edit="${CSS.escape(target)}"]`)?.focus();
    };
  }
  wireReplyEditor(host, form => prtSaveBody(host, run, entry, form.dataset.prrSave, form.querySelector('textarea').value,
    form.querySelector('textarea')));
  const useNote = host.querySelector('[data-prr-use-note]');
  if (useNote) useNote.onclick = () => prtSaveBody(host, run, entry, 'note', entry.model.suggestedNote);
  host.querySelectorAll('[data-prr-keep]').forEach(button => {
    button.onclick = () => prtSetKept(run, entry, button.dataset.prrKeep, button.dataset.kept === 'true');
  });
  wirePostButtons(host, run, entry, repaint);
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

// Saves the note or one comment, from its Edit box or from Use it. From the
// Edit box it also saves the box's images: the saved ones still listed and
// any pasted in.
async function prtSaveBody(host, run, entry, target, body, editor = null) {
  if (entry.saving) return;
  const repaint = () => prtRepaint(run.id);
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
    if (!entry.editing && reviewTabMounted(run.id)) prtView.root.querySelector(`[data-prr-edit="${CSS.escape(target)}"]`)?.focus();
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
