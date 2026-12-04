// Give feedback (Cmd+K): a message, the screenshots pasted or dropped into its
// box and an optional reply address, sent through Orc's own server to the
// feedback service (ui/feedback_api.py). Any failure says why in the form and
// keeps the draft, screenshots included, so nothing typed is lost.
import { $, announce, toast } from './core.js';

const dialog = () => $('feedback-dialog');
const message = () => $('feedback-message');
let sending = false;
let wired = false;

function setStatus(text, error = false) {
  const status = $('feedback-status');
  status.textContent = text || '';
  status.toggleAttribute('data-error', Boolean(error && text));
}

function setSending(value) {
  sending = value;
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
  if (sending) return;
  const box = message();
  const text = box.value.trim();
  if (!text) {
    setStatus('Write a message first.', true);
    box.focus();
    return;
  }
  if (window.orcTextareaUploading?.(box)) {
    setStatus('Wait for the screenshots to finish attaching.', true);
    return;
  }
  setSending(true);
  setStatus('');
  let response = null;
  let body = null;
  try {
    response = await fetch('/api/feedback', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text, email: $('feedback-email').value.trim(),
        attachments: window.orcTextareaAttachments?.(box) || [],
      }),
    });
    body = await response.json().catch(() => null);
  } catch {
    response = null;
  }
  setSending(false);
  if (!response || !response.ok) {
    const reason = failureText(response ? response.status : 0, body);
    setStatus(reason, true);
    announce(reason);
    if (body?.code === 'email') $('feedback-email').focus();
    return;
  }
  box.value = '';
  window.orcClearAttachments?.(box);
  dialog().close();
  toast('Feedback sent', { tone: 'success', description: 'Thank you. It went to Orc’s maker.' });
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

// Opens the form with the last draft still in it.
export function openFeedback() {
  wire();
  setStatus('');
  setSending(false);
  dialog().show();
  message().focus();
  // Cmd+K hands focus back as it closes; take it once that has happened.
  requestAnimationFrame(() => { if (dialog().open) message().focus(); });
}

window.orcOpenFeedback = openFeedback;
