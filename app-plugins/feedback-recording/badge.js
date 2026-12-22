// The floating badge Orc.app shows over the recorded app: idle right-click
// launcher for Record call audio, active window/call status, Stop call audio
// immediate cutoff, live transcript with inline speaker labeling & opt-in
// voice matching, Ask Orc, Remembered on this computer with Forget, and Stop.
import { activeSeconds, clock, formatGB, speakerDisplayName } from './clock.js';

const API = '/api/feedback-recording';
const $ = id => document.getElementById(id);
const post = message => { try { (window.orcWindowsFeedback || window.webkit?.messageHandlers?.orcFeedback)?.postMessage(message); } catch { /* panel closing */ } };
const MAX_LINES = 40;
const FALLBACK_MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', agent: 'claude' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', agent: 'claude' },
  { id: 'gpt-6.2-sol', label: 'Sol 6.2', agent: 'codex' },
];

let session = null;
let state = 'idle';
let pauseInfo = null;
let open = false;
let menuOpen = false;
let voices = [];
let editingLineId = null;
let editingSpeakerKey = null;
let editingLineSpeaker = null;
let settings = null;
let askModels = FALLBACK_MODELS;
let askModel = 'claude-sonnet-5-5';
let asking = false;
const lines = new Map();

async function request(path, options = {}) {
  const response = await fetch(API + path, { cache: 'no-store', ...options });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

function reportSize() {
  const box = document.querySelector('.badge-stack').getBoundingClientRect();
  post({ type: 'resize', width: Math.ceil(box.width), height: Math.ceil(box.height) });
}

function renderClock() {
  $('badge-time').textContent = clock(session ? activeSeconds({ ...session, state }) : 0);
}

function isCall() {
  return session?.kind === 'call';
}

function renderPauseCard() {
  const card = $('badge-pause');
  const show = state === 'paused' && Boolean(pauseInfo);
  card.hidden = !show;
  if (!show) return;
  const reason = pauseInfo.reason === 'size-limit' ? 'size-limit' : 'low-disk';
  const freeBytes = typeof pauseInfo.freeBytes === 'number' && Number.isFinite(pauseInfo.freeBytes) ? pauseInfo.freeBytes : null;
  const requiredBytes = typeof pauseInfo.requiredFreeBytes === 'number' ? pauseInfo.requiredFreeBytes : 2_000_000_000;
  const recordedBytes = typeof pauseInfo.recordedBytes === 'number' ? pauseInfo.recordedBytes : 0;
  const limitBytes = typeof pauseInfo.limitBytes === 'number' ? pauseInfo.limitBytes : 20_000_000_000;
  const nextLimitBytes = typeof pauseInfo.nextLimitBytes === 'number' ? pauseInfo.nextLimitBytes : 40_000_000_000;
  const canResume = pauseInfo.canResume === true;
  const callCutAndNoMic = isCall() && Boolean(session?.callAudioOff) && !session?.sources?.mic;

  $('badge-pause-title').textContent = reason === 'size-limit'
    ? `Recording paused · Reached ${formatGB(limitBytes)}`
    : 'Recording paused · Low disk space';

  let body;
  if (callCutAndNoMic) {
    body = freeBytes !== null && freeBytes < requiredBytes
      ? `Only ${formatGB(freeBytes)} free and call audio is off. Finish and save your recording now.`
      : `${freeBytes !== null ? `${formatGB(freeBytes)} free. ` : ''}Call audio is off. Finish and save your recording now.`;
  } else if (reason === 'low-disk') {
    body = canResume && freeBytes !== null
      ? `${formatGB(freeBytes)} free. You can resume recording, or finish and save now.`
      : `Only ${formatGB(freeBytes ?? 0)} free. Resume when you have ${formatGB(requiredBytes)} free, or finish and save your recording now.`;
  } else {
    body = freeBytes !== null
      ? `Recorded ${formatGB(recordedBytes)} with ${formatGB(freeBytes)} free. Resume to continue to ${formatGB(nextLimitBytes)}, or finish and save now.`
      : `Recorded ${formatGB(recordedBytes)}. Resume to continue to ${formatGB(nextLimitBytes)}, or finish and save now.`;
  }
  $('badge-pause-body').textContent = body;
}

function renderBadgeControls() {
  const idle = state === 'idle';
  const paused = state === 'paused';
  const call = isCall();
  const callActive = call && (state === 'recording' || paused) && !session?.callAudioOff;
  const callStopped = call && state === 'call-stopped';

  $('badge-idle-start').hidden = !idle;
  $('badge-wave').hidden = idle || callStopped || paused;
  $('badge-app').hidden = idle;
  $('badge-time').hidden = idle;
  $('badge-transcript').hidden = idle || paused;
  $('badge-stop-call').hidden = !callActive;
  $('badge-resume').hidden = !paused;
  $('badge-resume').disabled = !paused || pauseInfo?.canResume !== true;
  $('badge-stop').hidden = idle;
  $('menu-hide').hidden = !idle;

  if (paused) $('live').hidden = true;
  else if (open) $('live').hidden = false;

  if (!idle) {
    let appLabel = session?.app || 'Ready';
    if (call && session?.callAudioOff && (state === 'recording' || paused)) appLabel = 'Mic only';
    else if (callStopped) appLabel = 'Call audio off';
    $('badge-app').textContent = appLabel;
    $('live-app').textContent = session?.app || '';
    $('badge-stop').disabled = state !== 'recording' && state !== 'call-stopped' && !paused;
    const stopText = state === 'stopping'
      ? 'Saving…'
      : paused ? 'Finish and save'
      : callStopped ? 'Finish locally'
      : call ? 'Finish'
      : 'Stop';
    $('badge-stop').lastElementChild.textContent = stopText;
    $('badge-stop-square').hidden = call || paused;
  }
  renderPauseCard();
}

function renderVoices() {
  const drawer = $('voices-drawer');
  const list = $('voices-list');
  const show = isCall() && voices.length > 0;
  drawer.hidden = !show;
  $('live-match-hint').hidden = !(isCall() && voices.length > 0);
  if (!show) {
    list.replaceChildren();
    return;
  }
  list.replaceChildren(...voices.map(voice => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = voice.label;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'live-link';
    btn.textContent = `Forget ${voice.label}`;
    btn.onclick = async () => {
      try {
        await request(`/voices/${encodeURIComponent(voice.id)}/forget`, { method: 'POST' });
        voices = voices.filter(v => v.id !== voice.id);
        renderVoices();
        requestAnimationFrame(reportSize);
      } catch (err) {
        showError(err.message);
      }
    };
    li.append(name, btn);
    return li;
  }));
}

function openSpeakerEditor(line) {
  editingLineId = line.id;
  editingSpeakerKey = line.speaker || 'speaker-1';
  editingLineSpeaker = editingSpeakerKey;
  const speakers = session?.speakers || {};
  const current = speakers[editingSpeakerKey];
  const currentLabel = speakerDisplayName(editingSpeakerKey, speakers, line.speakerLabel);
  const numberedLabel = /^speaker-(\d+)$/.test(editingSpeakerKey)
    ? `Speaker ${editingSpeakerKey.match(/^speaker-(\d+)$/)[1]}`
    : (editingSpeakerKey === 'you' ? 'You' : editingSpeakerKey);
  const isCustom = Boolean(current && current.source === 'manual') || currentLabel !== numberedLabel;

  $('speaker-drawer-title').textContent = `Label ${numberedLabel} for this call`;
  $('speaker-mode-numbered').setAttribute('aria-pressed', String(!isCustom));
  $('speaker-mode-named').setAttribute('aria-pressed', String(isCustom));
  $('speaker-name-row').hidden = !isCustom;
  $('speaker-name-input').value = isCustom ? currentLabel : '';
  const consentLabel = isCustom ? currentLabel : numberedLabel;
  $('speaker-consent-label').textContent = consentLabel;
  $('speaker-consent-hint').textContent = `Optional. Orc can then recognise ${consentLabel} on future calls.`;
  $('speaker-voice-consent').checked = Boolean(current?.voiceConsent);
  $('speaker-consent-row').hidden = editingSpeakerKey === 'you';

  $('line-edit-text').value = line.text || '';
  renderLineSpeakerChips();
  $('speaker-drawer').hidden = false;
  requestAnimationFrame(reportSize);
}

function renderLineSpeakerChips() {
  const box = $('line-edit-speakers');
  const speakers = session?.speakers || {};
  const keys = new Set(['speaker-1', 'speaker-2', ...Object.keys(speakers), 'you', 'unclear']);
  if (editingLineSpeaker) keys.add(editingLineSpeaker);
  box.replaceChildren(...[...keys].map(key => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'line-speaker-chip';
    btn.setAttribute('aria-pressed', String(editingLineSpeaker === key));
    btn.textContent = speakerDisplayName(key, speakers);
    btn.onclick = () => {
      editingLineSpeaker = key;
      renderLineSpeakerChips();
    };
    return btn;
  }));
}

function displayedLines() {
  return [...lines.values()].sort((a, b) => a.start - b.start).slice(-MAX_LINES);
}

function finishedDisplayedLines() {
  return displayedLines()
    .filter(line => line.final && typeof line.text === 'string' && line.text.trim())
    .map(line => ({ start: line.start, text: line.text.trim() }));
}

function renderAskMeta() {
  const count = finishedDisplayedLines().length;
  const noun = count === 1 ? 'line' : 'lines';
  $('live-ask-info').textContent = `Ask sends your question and ${count} finished ${noun}. Speaker labels stay on this computer.`;
  const call = isCall();
  $('ask-consent-wrap').hidden = !call;
  const agreed = !call || $('ask-consent').checked;
  $('live-ask-send').disabled = asking || count === 0 || !agreed;
  $('live-ask-send').textContent = asking ? 'Asking…' : 'Ask';
}

function renderModels() {
  const found = askModels.find(entry => entry.id === askModel) || askModels[0];
  if (found) askModel = found.id;
  $('live-model-summary').textContent = found ? found.label : askModel;
  const list = $('live-model-list');
  list.replaceChildren(...askModels.map(entry => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'live-model-opt';
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(entry.id === askModel));
    button.dataset.modelId = entry.id;
    button.textContent = entry.label;
    return button;
  }));
}

function renderLines() {
  const list = $('live-lines');
  const shown = displayedLines();
  const call = isCall();
  const speakers = session?.speakers || {};
  list.replaceChildren(...shown.map(line => {
    const row = document.createElement('li');
    row.className = line.final ? 'live-line' : 'live-line is-growing';
    const time = document.createElement('span');
    time.className = 'live-time';
    time.textContent = clock(line.start);

    const whoWrap = document.createElement('span');
    whoWrap.className = 'live-speaker-row';
    const label = speakerDisplayName(line.speaker, speakers, line.speakerLabel);

    if (call && line.final) {
      if (line.matchStatus === 'matched' || line.matchStatus === 'uncertain') {
        const who = document.createElement('span');
        who.className = 'live-who';
        who.textContent = label;
        const tag = document.createElement('span');
        tag.className = 'live-tag';
        tag.textContent = line.matchStatus === 'matched' ? 'Voice match' : 'Uncertain';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'live-speaker-btn';
        btn.textContent = line.matchStatus === 'matched' ? 'Change ▾' : 'Label ▾';
        btn.onclick = () => openSpeakerEditor(line);
        whoWrap.append(who, tag, btn);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'live-speaker-btn is-link';
        btn.textContent = `${label} ▾`;
        btn.onclick = () => openSpeakerEditor(line);
        whoWrap.append(btn);
      }
    } else {
      const who = document.createElement('span');
      who.className = 'live-who';
      who.textContent = label;
      whoWrap.append(who);
    }

    const text = document.createElement('p');
    text.className = 'live-text';
    text.textContent = line.text;
    row.append(time, whoWrap, text);
    return row;
  }));
  $('live-empty').hidden = shown.length > 0;
  list.scrollTop = list.scrollHeight;
  renderVoices();
  renderAskMeta();
}

function showError(msg) {
  const error = $('badge-error');
  error.textContent = msg || '';
  error.hidden = !msg;
  requestAnimationFrame(reportSize);
}

function setOpen(next) {
  open = next;
  $('live').hidden = !open;
  $('badge-transcript').setAttribute('aria-pressed', String(open));
  post({ type: 'transcript', open });
  if (open && isCall()) refreshVoices();
  requestAnimationFrame(reportSize);
}

function setMenuOpen(next) {
  menuOpen = next;
  $('badge-menu').hidden = !menuOpen;
  requestAnimationFrame(reportSize);
}

async function refreshVoices() {
  try {
    voices = (await request('/voices')).voices || [];
    renderVoices();
    requestAnimationFrame(reportSize);
  } catch { /* offline or server unavailable */ }
}

async function loadAskOptions() {
  try {
    const [optRes, setRes] = await Promise.all([
      fetch(`${API}/options`, { cache: 'no-store' }),
      fetch(`${API}/settings`, { cache: 'no-store' }),
    ]);
    if (optRes.ok) {
      const optBody = await optRes.json();
      if (Array.isArray(optBody.askModels) && optBody.askModels.length) askModels = optBody.askModels;
    }
    if (setRes.ok) {
      const setBody = await setRes.json();
      if (setBody.settings) {
        settings = setBody.settings;
        if (settings.askModel) askModel = settings.askModel;
      }
    }
  } catch { /* fall back to defaults */ }
  renderModels();
  renderAskMeta();
}

async function saveDefaultModel(nextModel) {
  askModel = nextModel;
  renderModels();
  $('live-model-menu').open = false;
  if (!settings) return;
  try {
    const res = await fetch(`${API}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...settings, askModel }),
    });
    if (res.ok) settings = (await res.json()).settings;
  } catch { /* keep local choice */ }
}

async function submitAsk() {
  if (asking) return;
  const question = $('live-ask-input').value.trim();
  const payloadLines = finishedDisplayedLines();
  const err = $('live-ask-error');
  err.hidden = true;
  if (isCall() && !$('ask-consent').checked) {
    err.textContent = 'Everyone must agree before sharing lines with Ask.';
    err.hidden = false;
    requestAnimationFrame(reportSize);
    return;
  }
  if (!question) {
    err.textContent = 'Type a question first.';
    err.hidden = false;
    requestAnimationFrame(reportSize);
    return;
  }
  if (!payloadLines.length) {
    err.textContent = 'Wait for at least one finished line before asking.';
    err.hidden = false;
    requestAnimationFrame(reportSize);
    return;
  }
  asking = true;
  renderAskMeta();
  try {
    const payload = { question, lines: payloadLines, model: askModel };
    if (isCall() && session?.id) payload.sessionId = session.id;
    const res = await fetch(`${API}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
    $('live-reply-model').textContent = body.modelLabel || askModel;
    $('live-reply-text').textContent = body.answer || '';
    $('live-ask-box').hidden = true;
    $('live-reply').hidden = false;
  } catch (failure) {
    err.textContent = failure.message;
    err.hidden = false;
  } finally {
    asking = false;
    renderAskMeta();
    requestAnimationFrame(reportSize);
  }
}

function receive(detail) {
  if (!detail || typeof detail !== 'object') return;
  if (detail.type === 'state') {
    state = detail.state || 'idle';
    if (detail.session) session = detail.session;
    pauseInfo = state === 'paused' && detail.pause ? detail.pause : null;
    if (state === 'idle') {
      session = null;
      pauseInfo = null;
      lines.clear();
      $('speaker-drawer').hidden = true;
      $('ask-consent').checked = false;
      $('live-reply').hidden = true;
      $('live-ask-box').hidden = false;
      $('live-ask-error').hidden = true;
    } else if (session?.consent) {
      $('ask-consent').checked = Boolean(session.consent.askAgreed);
    } else {
      $('ask-consent').checked = false;
    }
    renderBadgeControls();
    renderLines();
    renderClock();
    showError(detail.error || '');
    if (isCall()) refreshVoices();
    requestAnimationFrame(reportSize);
  } else if (detail.type === 'notice') {
    showError(detail.message || '');
  } else if (detail.type === 'line' && (!session || detail.sessionId === session.id)) {
    lines.set(detail.id, detail);
    renderLines();
    requestAnimationFrame(reportSize);
  }
}

window.addEventListener('orc-feedback', event => receive(event.detail));
// Orc.app moves the panel when the badge is dragged; the click that ends a
// drag started on Stop or Transcript must not press it.
let dragged = false;
window.orcFeedbackDragged = () => { dragged = true; };
window.orcFeedbackDragEnded = () => { setTimeout(() => { dragged = false; }, 300); };
document.addEventListener('click', event => {
  if (dragged) {
    dragged = false;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  if (menuOpen && !event.target.closest('#badge-menu')) {
    setMenuOpen(false);
  }
}, true);

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menuOpen) setMenuOpen(false);
});

$('badge-bar').addEventListener('contextmenu', event => {
  event.preventDefault();
  setMenuOpen(!menuOpen);
});
$('menu-record-call').addEventListener('click', () => {
  setMenuOpen(false);
  post({ type: 'openCallDialog' });
});
$('menu-setup').addEventListener('click', () => {
  setMenuOpen(false);
  post({ type: 'openSetup' });
});
$('menu-hide').addEventListener('click', () => {
  setMenuOpen(false);
  post({ type: 'hideRecorder' });
});
$('badge-idle-start').addEventListener('click', () => post({ type: 'start' }));
$('badge-transcript').addEventListener('click', () => setOpen(!open));
$('live-close').addEventListener('click', () => setOpen(false));
$('badge-stop-call').addEventListener('click', () => post({ type: 'stopCallAudio' }));
$('badge-resume').addEventListener('click', () => {
  if (!$('badge-resume').disabled) post({ type: 'resume' });
});
$('badge-stop').addEventListener('click', () => {
  if (isCall()) post({ type: 'finishCallLocally' });
  else post({ type: 'stop' });
});

async function saveSpeakerEdit(saveVoiceProfile = false) {
  if (!session?.id || !editingSpeakerKey) return;
  const isCustom = $('speaker-mode-named').getAttribute('aria-pressed') === 'true';
  const label = isCustom ? $('speaker-name-input').value.trim() : '';
  const voiceConsent = $('speaker-voice-consent').checked;
  try {
    const body = await request(`/sessions/${encodeURIComponent(session.id)}/speakers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        speakerKey: editingSpeakerKey,
        label: label || null,
        voiceConsent,
        saveVoiceProfile: Boolean(saveVoiceProfile && voiceConsent && label),
      }),
    });
    session.speakers = body.speakers;
    for (const row of lines.values()) {
      if (row.speaker === editingSpeakerKey) {
        row.speakerLabel = body.speaker.label;
      }
    }
    if (body.voice) {
      await refreshVoices();
    }
    renderLines();
    renderLineSpeakerChips();
  } catch (err) {
    showError(err.message);
  }
}

$('speaker-mode-numbered').addEventListener('click', async () => {
  $('speaker-mode-numbered').setAttribute('aria-pressed', 'true');
  $('speaker-mode-named').setAttribute('aria-pressed', 'false');
  $('speaker-name-row').hidden = true;
  await saveSpeakerEdit(false);
});
$('speaker-mode-named').addEventListener('click', () => {
  $('speaker-mode-numbered').setAttribute('aria-pressed', 'false');
  $('speaker-mode-named').setAttribute('aria-pressed', 'true');
  $('speaker-name-row').hidden = false;
  $('speaker-name-input').focus();
});
$('speaker-name-input').addEventListener('input', () => {
  const typed = $('speaker-name-input').value.trim();
  const fallback = /^speaker-(\d+)$/.test(editingSpeakerKey || '')
    ? `Speaker ${editingSpeakerKey.match(/^speaker-(\d+)$/)[1]}`
    : (editingSpeakerKey || 'This speaker');
  const label = typed || fallback;
  $('speaker-consent-label').textContent = label;
  $('speaker-consent-hint').textContent = `Optional. Orc can then recognise ${label} on future calls.`;
});
$('speaker-name-save').addEventListener('click', () => saveSpeakerEdit($('speaker-voice-consent').checked));
$('speaker-voice-consent').addEventListener('change', () => {
  if ($('speaker-voice-consent').checked && $('speaker-mode-named').getAttribute('aria-pressed') === 'true' && $('speaker-name-input').value.trim()) {
    saveSpeakerEdit(true);
  }
});
$('speaker-done').addEventListener('click', () => {
  $('speaker-drawer').hidden = true;
  requestAnimationFrame(reportSize);
});

$('line-edit-save').addEventListener('click', async () => {
  if (!session?.id || !editingLineId) return;
  const text = $('line-edit-text').value.trim();
  if (!text) return;
  try {
    const body = await request(`/sessions/${encodeURIComponent(session.id)}/transcript/${encodeURIComponent(editingLineId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, speaker: editingLineSpeaker }),
    });
    lines.set(editingLineId, { ...lines.get(editingLineId), ...body.line, final: true });
    renderLines();
  } catch (err) {
    showError(err.message);
  }
});

$('ask-consent').addEventListener('change', async () => {
  const agreed = $('ask-consent').checked;
  renderAskMeta();
  if (!session?.id) return;
  try {
    const body = await request(`/sessions/${encodeURIComponent(session.id)}/consent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ askAgreed: agreed, freshAgreement: agreed }),
    });
    session.consent = body.consent;
  } catch (err) {
    $('ask-consent').checked = !agreed;
    renderAskMeta();
    showError(err.message);
  }
});

$('live-ask-send').addEventListener('click', () => submitAsk());
$('live-ask-input').addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submitAsk();
  }
});
$('live-reply-back').addEventListener('click', () => {
  $('live-reply').hidden = true;
  $('live-ask-box').hidden = false;
  $('live-ask-input').focus();
  requestAnimationFrame(reportSize);
});
$('live-model-list').addEventListener('click', event => {
  const opt = event.target.closest('[data-model-id]');
  if (opt) saveDefaultModel(opt.dataset.modelId);
});
setInterval(() => { if (state === 'recording') renderClock(); }, 1000);
renderModels();
renderAskMeta();
loadAskOptions();
post({ type: 'status' });
renderBadgeControls();
requestAnimationFrame(reportSize);
