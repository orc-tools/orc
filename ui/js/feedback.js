// Give Orc feedback (Cmd+K, or its own shortcut): a message, the screenshots
// pasted or dropped into its box and an optional reply address, sent through
// Orc's own server to the feedback service (ui/feedback_api.py). Pointing at
// part of Orc borrows the form's fields for its note box (js/feedback-note.js).
// Any failure says why in the form and keeps the draft, screenshots included,
// so nothing typed is lost.
import { startedFeedbackNote } from './app-plugins.js';
import { $, announce, toast } from './core.js';
import { loadStyle } from './lazy-css.js';
import { reportChunkLoadError } from './chunk-load.js';
import { PHONE_MEDIA } from './layout-media.js';
import { canFinishDictation, finishDictation } from './secondary-screens.js';

const dialog = () => $('feedback-dialog');
const message = () => $('feedback-message');
const MAX_FILES = 10; // ui/feedback_api.py counts attachments and pictures together.
let sending = false;
let finishingDictation = false;
let wired = false;
// The note box that has the form's fields while you point, or null.
let noteBox = null;

// `box` is { close(), about() }: about() gives the line and the pictures
// that go with the message. Returns what takes the fields back.
export function lendForm(box) {
  wire();
  noteBox = box;
  if (!sending) setStatus('');
  return () => { noteBox = null; };
}

function setStatus(text, error = false) {
  const status = $('feedback-status');
  status.textContent = text || '';
  status.toggleAttribute('data-error', Boolean(error && text));
}

function setSending(value) {
  sending = value;
  // A send clears the box when it lands, so nothing is typed into it meanwhile.
  message().readOnly = value;
  for (const row of $('feedback-form').querySelectorAll('.feedback-picture, .feedback-picture-choices')) row.inert = value;
  const send = $('feedback-send');
  send.disabled = value;
  send.textContent = value ? 'Sending…' : 'Send feedback';
}

// What to say for a refusal: the service's own sentence when it gave one.
export function failureText(status, body) {
  if (body && typeof body.error === 'string' && body.error) return body.error;
  if (status === 429) return 'You’ve sent a lot of feedback. Try again later.';
  if (status === 0) return 'Orc is not answering. Try again in a moment.';
  return 'The feedback could not be sent. Try again in a few minutes.';
}

async function send() {
  if (sending || finishingDictation) return;
  const box = message();
  if (canFinishDictation(box)) {
    finishingDictation = true;
    const heard = await finishDictation(box).catch(() => false);
    finishingDictation = false;
    if (!heard) return;
  }
  const text = box.value.trim();
  if (!text) {
    setStatus('Write a message first.', true);
    box.focus();
    return;
  }
  // A draft from the form can be longer than the note box takes.
  if (text.length > box.maxLength) {
    setStatus(`Keep the note under ${box.maxLength.toLocaleString()} characters.`, true);
    box.focus();
    return;
  }
  const about = noteBox?.about();
  if (about?.pending || window.orcTextareaUploading?.(box)) {
    setStatus('Wait for the screenshots to finish attaching.', true);
    return;
  }
  const attachments = window.orcTextareaAttachments?.(box) || [];
  if (attachments.length + (about?.pictures.length || 0) > MAX_FILES) {
    const choose = about?.pictures.length && attachments.length <= MAX_FILES;
    setStatus(`Attach up to ${MAX_FILES} files. ${choose ? 'Uncheck pictures or remove attachments.' : 'Remove some attachments.'}`, true);
    if (choose) noteBox.choosePictures();
    return;
  }
  setSending(true);
  setStatus('');
  let response = null;
  let body = null;
  let reason = '';
  for (const picture of about?.pictures || []) {
    try {
      attachments.push((await window.orcUploadAttachment(picture, 'image/png', 'pointed-at.png')).reference);
    } catch {
      reason = 'The picture could not be added. Remove it or try again.';
      break;
    }
  }
  if (!reason) try {
    response = await fetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: about ? `${text}\n\n${about.line}` : text, email: $('feedback-email').value.trim(), attachments,
      }),
    });
    body = await response.json().catch(() => null);
  } catch {
    response = null;
  }
  setSending(false);
  if (!response || !response.ok) {
    reason ||= failureText(response ? response.status : 0, body);
    setStatus(reason, true);
    if (noteBox || dialog().open) announce(reason);
    else toast('Feedback not sent', { tone: 'error', description: `${reason} Give Orc feedback still has your note.` });
    if (body?.code === 'email') $('feedback-email').focus();
    return;
  }
  box.value = '';
  window.orcClearAttachments?.(box);
  noteBox?.close();
  dialog().close();
  toast('Feedback sent', { tone: 'success', description: 'Thank you. It went to Orc’s creator.' });
}

function wire() {
  if (wired) return;
  wired = true;
  $('feedback-send').addEventListener('click', send);
  $('feedback-cancel').addEventListener('click', () => dialog().close());
  $('feedback-form').addEventListener('submit', event => { event.preventDefault(); send(); });
  // Cmd/Ctrl+Enter sends from the message box, as in Chat.
  message().addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); }
  });
  $('feedback-email').addEventListener('keydown', event => {
    if (event.key === 'Enter') { event.preventDefault(); send(); }
  });
  const input = $('feedback-attach-input');
  $('feedback-attach').addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const files = Array.from(input.files || []);
    input.value = '';
    message().focus();
    window.orcAttachFiles?.(message(), files);
  });
}

// Points at part of Orc (js/feedback-point.js, loaded on the first press), with
// a package's note box or the one everyone gets. A press while the first still
// loads, or while pointing, starts nothing that could open after you leave.
let pointer = null;
let starting = false;
async function pointAtOrc() {
  if (starting || pointer?.backToPointing()) return;
  starting = true;
  // The note box takes the form's fields, and the draft in them.
  dialog().close();
  try {
    const [mod, box] = await Promise.all([
      import('./feedback-point.js'), startedFeedbackNote().then(own => own || import('./feedback-note.js').then(({ everyonesNote }) => everyonesNote)),
    ]);
    pointer = mod;
    await mod.startPointing(box);
  } catch (error) {
    reportChunkLoadError(error, { label: 'feedback' });
  } finally {
    starting = false;
  }
}

// Opens the form with the last draft still in it.
export async function openFeedback() {
  // Phones open the form directly, without the pointing layer that loads its styles.
  await loadStyle('/feedback-point.css');
  noteBox?.close();
  wire();
  if (!sending) setStatus('');
  dialog().show();
  message().focus();
  // Cmd+K hands focus back as it closes; take it once that has happened.
  requestAnimationFrame(() => { if (dialog().open) message().focus(); });
}

// A phone has no pointer to aim, so it goes straight to the form.
export const feedbackPoints = () => !matchMedia(PHONE_MEDIA).matches;

// Give Orc feedback, from the command palette and its keyboard shortcut.
export function giveFeedback() {
  if (feedbackPoints()) pointAtOrc();
  else openFeedback();
}

window.orcOpenFeedback = openFeedback;
