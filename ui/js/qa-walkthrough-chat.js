import { submitChord } from './core.js';
import { PHONE_MEDIA } from './layout-media.js';
import { autoGrow, composerText, promptComposerHtml } from './prompt-composer.js';
import { apiJson } from './qa-director-player.js';
import { showMarks, stepPictures } from './qa-walkthrough-media.js';
import { newRequestId } from './request-id.js';
import { walkthroughTranscript } from './walkthrough-transcript.js';

function stepKey({ title, pair, file, clip }) {
  if (file?.prUrl) return `pr:${file.prUrl}`;
  if (pair) return JSON.stringify([title, pair.before, pair.after]);
  return JSON.stringify([title, file || clip.path, clip?.startMs, clip?.endMs]);
}

export function bindWalkthroughChat(dialog, runId, pointAtSide) {
  const get = selector => dialog.querySelector(selector);
  const toggle = get('[data-discuss]'), panel = get('#tour-chat');
  const proof = get('.proof');
  const url = `/api/runs/${encodeURIComponent(runId)}/walkthrough-chat`;
  panel.innerHTML = `<div class="tour-sharing"><h3></h3><span id="tour-privacy">Shared in Chat. Nothing posts to GitHub.</span></div>
    <div class="tour-log" role="log" aria-label="Picture discussion"></div>
    <div class="tour-tools"><button data-point>Point at image</button><button data-undo hidden>Undo mark</button>
      <span data-hint hidden>Tap a detail or drag a box.</span></div>
    <div class="tour-notice" aria-live="polite"><span></span><button data-retry hidden>Retry</button></div>
    ${promptComposerHtml({ id: 'tour-chat-text', label: 'Message about this picture', rows: 2,
      placeholder: 'Ask a question or leave feedback…', footer: `<orc-button variant="ghost" size="compact" data-save>Save feedback</orc-button>
        <orc-button variant="primary" size="compact" data-ask>Ask</orc-button>` })}`;
  const log = get('.tour-log'), field = get('#tour-chat-text');
  const ask = get('[data-ask]'), save = get('[data-save]'), point = get('[data-point]');
  const undo = get('[data-undo]'), retry = get('[data-retry]');
  field.maxLength = 4000;
  field.setAttribute('aria-describedby', 'tour-privacy');
  const drafts = new Map();
  let step, draft, timer;
  let rows = [], transcript;
  let posting, reading, error = '', pointing = false;

  function controls() {
    if (!step) return;
    const pending = rows.find(row => row.pending);
    const busy = posting === draft;
    const empty = !field.value.trim();
    field.readOnly = busy;
    save.disabled = !!posting || empty || pointing;
    ask.disabled = save.disabled || !!pending;
    for (const starter of log.querySelectorAll('.tour-starters button')) starter.hidden = !empty;
    point.disabled = undo.disabled = busy;
    undo.hidden = !draft.marks.length || pointing;
    point.textContent = pointing ? 'Cancel' : 'Point at image';
    point.setAttribute('aria-pressed', String(pointing));
    get('[data-hint]').hidden = !pointing;
    retry.hidden = !error;
    get('.tour-notice span').textContent = error || draft.error || (busy ? 'Sending…'
      : pending && pending.step.key !== step.key ? `Answering picture ${pending.step.number}…` : '');
    get('.tour-notice').classList.toggle('no', !!(error || draft.error));
  }

  function render() {
    if (!step || panel.hidden) return;
    const messages = rows.filter(row => row.step.key === step.key);
    const html = walkthroughTranscript(messages) || `<div class="tour-starters">
      <button>What changed here?</button><button>Does this look right?</button></div>`;
    const changed = transcript !== html;
    if (changed) log.innerHTML = transcript = html;
    field.placeholder = messages.length ? 'Ask a follow-up or leave feedback…' : 'Ask a question or leave feedback…';
    controls();
    // Read long answers from the beginning. Polls for another step keep our place.
    if (changed && messages.length) log.scrollTop = log.lastElementChild.lastElementChild.offsetTop - 8;
  }

  function receive(data) {
    rows = data.exchanges;
    error = '';
    // A later read can confirm a send whose response was lost. Don't erase
    // anything the person has typed since, even on another step.
    for (const row of rows) {
      const sent = drafts.get(row.step.key);
      if (sent?.attempt?.requestId !== row.requestId) continue;
      sent.attempt = null;
      sent.error = '';
      if (composerText(sent.text).trim() !== row.text) continue;
      sent.text = '';
      if (sent === draft) {
        field.value = '';
        autoGrow(field);
      }
    }
    clearTimeout(timer);
    if (dialog.open && !panel.hidden && rows.some(row => row.pending)) timer = setTimeout(refresh, 1300);
  }

  async function refresh() {
    if (posting || reading) return;
    const request = reading = new AbortController();
    try {
      const data = await apiJson(url, { signal: request.signal });
      if (reading === request) receive(data);
    } catch (e) {
      if (reading === request) error = e.message;
    } finally {
      if (reading === request) reading = null;
      render();
    }
  }

  async function submit(kind) {
    if (posting || (kind === 'feedback' ? save : ask).disabled) return;
    const sent = posting = draft;
    const request = { kind, step, text: composerText(field.value).trim(), evidence: proof.innerText.slice(0, 12000) };
    sent.error = error = '';
    reading?.abort();
    reading = null;
    clearTimeout(timer);
    field.focus({ preventScroll: true });
    controls();
    try {
      request.pictures = await stepPictures(proof, sent);
      // Retry a lost response with the original id, including its exact images.
      const key = JSON.stringify(request);
      if (sent.attempt?.key !== key) sent.attempt = { key, requestId: newRequestId() };
      receive(await apiJson(url, { method: 'POST', body: { ...request, requestId: sent.attempt.requestId } }));
    } catch (e) {
      sent.error = e instanceof TypeError ? 'Send unconfirmed. Try again to check.' : e.message;
      if (dialog.open && !panel.hidden) timer = setTimeout(refresh, 1300);
    } finally {
      posting = null;
      render();
    }
  }

  function marks() {
    const available = proof.querySelector('img,video');
    if (!available) pointing = false;
    point.hidden = !available;
    get('.tour-tools').hidden = !available && !draft.marks.length;
    pointAtSide(pointing);
    showMarks(proof, draft.marks, pointing, mark => {
      draft.marks.push(mark);
      draft.error = '';
      pointing = false;
      marks();
      field.focus({ preventScroll: true });
    });
    controls();
  }

  function open(visible) {
    panel.hidden = !visible;
    toggle.setAttribute('aria-expanded', String(visible));
    toggle.textContent = visible ? 'Hide chat' : 'Comment';
    pointing = false;
    clearTimeout(timer);
    if (!visible) {
      pointAtSide(false);
      showMarks(proof, [], false);
      return toggle.focus({ preventScroll: true });
    }
    marks();
    render();
    refresh();
    field.focus({ preventScroll: true });
  }

  toggle.onclick = () => open(panel.hidden);
  point.onclick = () => {
    pointing = !pointing;
    marks();
  };
  undo.onclick = () => { draft.marks.pop(); draft.error = ''; marks(); };
  for (const event of ['load', 'loadeddata', 'seeked', 'play', 'error']) {
    proof.addEventListener(event, () => { if (!panel.hidden) marks(); }, true);
  }
  log.onclick = event => {
    if (event.target.matches('.tour-starters button')) {
      field.value = draft.text = event.target.textContent;
      controls();
      field.focus();
    }
  };
  // Keep a paste here out of the main composer's document-wide upload handler.
  for (const event of ['paste', 'dragover', 'drop']) panel.addEventListener(event, e => {
    e.stopPropagation();
    if ((e.clipboardData || e.dataTransfer)?.files.length) e.preventDefault();
  });
  field.oninput = () => {
    draft.text = field.value;
    draft.error = '';
    autoGrow(field, { maxHeight: 120 });
    controls();
  };
  // Rewrapping a long draft doesn't fire input. Keep the typing line in
  // view without moving someone editing or selecting text further up.
  const mobile = matchMedia(`${PHONE_MEDIA}, (pointer: coarse)`);
  const resize = new ResizeObserver(() => {
    if (document.activeElement !== field || field.selectionStart !== field.value.length) return;
    if (mobile.matches || document.documentElement.classList.contains('orc-ios-app')) field.scrollTop = field.scrollHeight;
  });
  resize.observe(field);
  submitChord(field, () => ask, true);
  ask.onclick = () => submit('question');
  save.onclick = () => submit('feedback');
  retry.onclick = refresh;
  dialog.oncancel = e => {
    if (panel.hidden) return;
    e.preventDefault();
    if (pointing) { pointing = false; marks(); point.focus(); }
    else open(false);
  };
  dialog.addEventListener('close', () => {
    resize.disconnect();
    clearTimeout(timer);
    reading?.abort();
  });

  return (slide, number) => {
    toggle.hidden = !slide;
    if (!slide) {
      if (!panel.hidden) open(false);
      step = null;
      return;
    }
    const key = stepKey(slide);
    step = { key, number, title: slide.title.slice(0, 500) };
    if (!drafts.has(key)) drafts.set(key, { text: '', marks: [], copies: new Map() });
    if (draft !== drafts.get(key)) {
      draft = drafts.get(key);
      pointing = false;
      field.value = draft.text;
      autoGrow(field, { maxHeight: 120 });
      if (panel.hidden) toggle.textContent = 'Comment';
    }
    get('#tour-chat h3').textContent = `Picture ${number}`;
    if (!panel.hidden) { marks(); render(); }
  };
}
