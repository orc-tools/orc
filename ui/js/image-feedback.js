// Only a draft thumbnail owns a replaceable reference. A picture from a
// comparison or a sent message always starts a new attachment.
import { runById, isReadOnlyRun } from './core.js';
import { reportChunkLoadError } from './chunk-load.js';
import { chatTabAvailable } from './chat-timeline.js';
import { chatDraftPrompt, draftRunId, readChatDraft } from './chat.js';
import { closeSidePanelSheet } from './panel-navigation.js';

// The new prompt is shared across windows. Each Chat belongs to its own
// window. Save the editable geometry in the same scope as the draft, never
// in the image reference that goes to the agent.
const fallback = new Map();
// Chat's box and the one under a pull request hold one draft.
const DRAFT_BOXES = '#nc-prompt, #chat-prompt, #changes-chat-text';
const isChatBox = field => field.matches('#chat-prompt, #changes-chat-text');
// Either box can mark up a picture again, or take it out, for both.
const revisionKey = field => 'orcImageMarkup:' + (isChatBox(field) ? 'chat:' + draftRunId(field) : field.dataset.orcAttachmentKey);
const storage = field => field.id === 'nc-prompt' ? localStorage : sessionStorage;
function revisionsFor(field) {
  const key = revisionKey(field);
  if (fallback.has(key)) return fallback.get(key);
  try { return new Map(JSON.parse(storage(field).getItem(key) || '[]')); }
  catch { return new Map(); }
}

function remember(field, revisions) {
  const key = revisionKey(field);
  try {
    if (revisions.size) storage(field).setItem(key, JSON.stringify([...revisions]));
    else storage(field).removeItem(key);
    fallback.delete(key);
  } catch { fallback.set(key, revisions); }
}

document.addEventListener('orc:attachments-cleared', event => {
  const field = event.target;
  if (!field.matches(DRAFT_BOXES)) return;
  // A box is also cleared to take on what the other one saved. Those pictures stay.
  const kept = isChatBox(field) ? readChatDraft(draftRunId(field)).attachments : [];
  remember(field, new Map([...revisionsFor(field)].filter(([reference]) => kept.includes(reference))));
});

export function feedbackRunId() {
  try { return decodeURIComponent(location.hash.slice(1).split('/')[0]); }
  catch { return ''; }
}

function acceptsFeedback(run) {
  return run && chatTabAvailable(run) && !isReadOnlyRun(run.meta)
    && !['qa', 'external'].includes(run.meta.route);
}

// Whether the run's Chat would take a marked-up picture, once it is open.
export const takesMarkup = runId => Boolean(window.orcUploadAttachment && acceptsFeedback(runById(runId)));

export function canAddFeedback(runId) {
  return runId === feedbackRunId() && takesMarkup(runId);
}

function pictureTitle(item, url) {
  const path = decodeURIComponent(url.pathname);
  const shot = path.match(/\/(shots\/(before|after|mockup)\/.+)$/i);
  const side = item.label || (shot && shot[2][0].toUpperCase() + shot[2].slice(1));
  const name = (item.alt || path.split('/').pop()).replace(/\s+/g, ' ').trim();
  const stem = side && name.toLowerCase().endsWith(' ' + side.toLowerCase()) ? name.slice(0, -side.length - 1) : name;
  const title = side && !stem.toLowerCase().startsWith(side.toLowerCase()) ? `${side} · ${stem}` : stem;
  return { title, source: shot ? `${title} (${shot[1]})` : title };
}

export function markupTarget(item, origin) {
  if (!origin || !window.orcUploadAttachment) return null;
  const { field, reference, runId } = origin;
  if (field ? field.disabled || field.readOnly || field.hasAttribute('data-private-report')
    : !canAddFeedback(runId)) return null;
  try {
    const url = new URL(item.src, location.href);
    if (url.origin !== location.origin) return null;
    const saved = field && revisionsFor(field).get(reference);
    const title = item.alt.replace(/-[a-f0-9]{16}-[a-f0-9]{10}(?=\.[^.]+$)/, '');
    const name = field ? { title, source: title } : pictureTitle(item, url);
    return { original: url.pathname + url.search, originalRef: reference, ...name, ...saved, ...origin };
  } catch { return null; }
}

function captionFor(target, marks) {
  const notes = marks.flatMap(({ text }, i) => text.trim() ? [`Mark ${i + 1} — ${text.trim()}`] : []);
  return [`Marked up: ${target.source}`, ...notes].join('\n');
}

// A matching line the user typed elsewhere does not belong to the attachment.
// Follow a video block when edits above it move the timestamps, but only if
// the whole block is intact and unambiguous. Never overwrite hand edits.
function captionOffset(text, previous) {
  if (previous?.offset == null) return -1;
  const { offset, caption } = previous;
  const end = offset + caption.length;
  if (text.slice(offset, end) === caption && (end === text.length || text[end] === '\n')) return offset;
  if (!previous.frames) return -1;
  const draft = `\n${text}\n`, block = `\n${caption}\n`;
  const found = draft.indexOf(block);
  return found === draft.lastIndexOf(block) ? found : -1;
}

function changeCaption(text, previous, caption) {
  const offset = captionOffset(text, previous);
  if (offset >= 0) {
    const end = offset + previous.caption.length;
    const start = !caption && previous.separator && text[offset - 1] === '\n' ? offset - 1 : offset;
    return { text: text.slice(0, start) + caption + text.slice(end), offset, separator: previous.separator };
  }
  if (!caption) return { text };
  const separator = Boolean(text && !text.endsWith('\n'));
  if (separator) text += '\n';
  return { text: text + caption, offset: text.length, separator };
}

document.addEventListener('orc:attachment-removed', event => {
  const field = event.target;
  if (!field.matches(DRAFT_BOXES)) return;
  const revisions = revisionsFor(field);
  const saved = revisions.get(event.detail);
  if (!saved) return;
  field.value = changeCaption(field.value, saved, '').text;
  revisions.delete(event.detail);
  remember(field, revisions);
});

// Keep comments with the exact attachment, even when two recordings have the
// same filename. The video is already in the draft, so only its caption changes.
document.addEventListener('orc:preview-video', async event => {
  const field = event.target;
  if (!field.matches(DRAFT_BOXES)) return;
  const { reference, name, video, signal } = event.detail;
  const current = () => field.isConnected && !field.disabled && !field.readOnly
    && window.orcTextareaAttachments(field).includes(reference);
  if (!current()) return;
  try {
    const { frameComments } = await import('./video-comments.js');
    if (signal.aborted || !current()) return;
    const revisions = revisionsFor(field);
    let saved = revisions.get(reference);
    if (captionOffset(field.value, saved) < 0) saved = null;
    frameComments(video, signal, saved?.frames || [], frames => {
      if (!current()) return;
      const caption = frames.length ? [`Video feedback · ${name}`,
        ...frames.map(frame => `[${frame.stamp}] ${frame.text}`)].join('\n') : '';
      const { text, offset, separator } = changeCaption(field.value, saved, caption);
      finishFeedback(field, text);
      saved = { frames, caption, offset, separator };
      if (caption && !field.hasAttribute('data-private-report')) revisions.set(reference, saved);
      else revisions.delete(reference);
      remember(field, revisions);
    });
  } catch (error) {
    if (!signal.aborted) reportChunkLoadError(error, { label: 'video comments' });
  }
});

async function feedbackField({ runId, field }, signal, files) {
  const changed = 'This draft changed. Reopen the viewer to try again.';
  if (!field) {
    const run = runById(runId);
    if (feedbackRunId() !== runId || !acceptsFeedback(run)) throw new Error(changed);
    field = chatDraftPrompt(run);
    // A newly opened Chat restores its tray in a mutation microtask.
    await Promise.resolve();
    if (signal.aborted) return;
    if (field?.dataset.orcAttachmentKey !== 'chat:' + runId) throw new Error(changed);
  }
  if (!field?.isConnected || field.disabled || field.readOnly || !field.dataset.orcAttachments
    || field.hasAttribute('data-private-report') || (isChatBox(field)
      && draftRunId(field) !== feedbackRunId())) throw new Error(changed);
  if (files.length && !field.dispatchEvent(new CustomEvent('orc:before-attach', { cancelable: true, detail: files }))) {
    throw new Error('This draft cannot take pictures.');
  }
  return field;
}

function finishFeedback(field, text) {
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
  return () => {
    if (isChatBox(field)) closeSidePanelSheet({ includeMaximized: true });
    field.focus();
    field.setSelectionRange(text.length, text.length);
  };
}

export async function appendVideoFeedback(runId, caption, files, signal, onUploaded) {
  const refs = [];
  for (const file of files) {
    const upload = await window.orcUploadAttachment(file, file.type, file.name, signal);
    if (signal.aborted) return;
    refs.push(upload.reference);
  }
  // Moving to Chat closes the video player. The uploads are complete by then.
  onUploaded();
  const field = await feedbackField({ runId }, signal, files);
  if (signal.aborted) return;
  window.orcRestoreAttachments(field, refs);
  return finishFeedback(field, changeCaption(field.value, null, caption).text);
}

export async function putInDraft(target, marks, blob, signal) {
  const { reference, title, source, original, originalRef } = target;
  const filename = 'marked-' + title + (blob?.type === 'image/jpeg' ? '.jpg' : '.png');
  const nextRef = blob ? (await window.orcUploadAttachment(blob, blob.type, filename, signal)).reference : originalRef;
  if (signal.aborted) return;
  const files = blob ? [new File([blob], filename, { type: blob.type })] : [];
  const field = await feedbackField(target, signal, files);
  if (signal.aborted) return;
  const refs = window.orcTextareaAttachments(field);
  if (reference && !refs.includes(reference)) throw new Error('This draft changed. Reopen the picture to try again.');
  const revisions = revisionsFor(field);
  const caption = blob ? captionFor(target, marks) : '';
  const { text, offset, separator } = changeCaption(field.value, target, caption);
  const updated = reference ? refs.map(ref => ref === reference ? nextRef : ref).filter(Boolean) : [...refs, nextRef];
  // Clear detaches thumbnails without deleting any upload, including a
  // referenced original. Notify the composer only once both parts are ready.
  window.orcClearAttachments(field);
  window.orcRestoreAttachments(field, updated);
  revisions.delete(reference);
  if (blob) revisions.set(nextRef, { original, originalRef, title, source, marks, caption, offset, separator });
  remember(field, revisions);
  return finishFeedback(field, text);
}
