// Feedback recording: setup, call audio consent & cutoff dialogs, the global
// shortcut handed to Orc.app, Settings → Plugins, Recordings screen (#recordings),
// local speaker labels & voice profiles, editable feedback review list, and Ask Orc.
import { $, announce, openSignIn, showToast, toast, watchSignIn } from '/js/core.js';
import { bindContextMenu, hideContextMenu, placeContextMenu } from '/js/context-menu.js';
import { fileManagerName, revealInFileManagerLabel } from '/js/finder.js';
import { globalShortcutCode, parseShortcut, shortcutKeyLabel, shortcutKeys, shortcutRecordingActive } from '/js/shortcuts.js';
import { projectLocked, reviewHtml, reviewState, suggestionCount, wireReview } from './review.js';
import { activeSeconds, clock, escapeHtml as esc, formatGB, recordingTitle, since, sourcesLabel, speakerDisplayName } from './clock.js';
import { attachAudioMix, audioMixHtml, clearMix } from './playback.js';
import { openReplayDialog, replayCommands, replayPaneHtml, replayStamp, selectedFrame, wireReplay } from './replay.js';
import { canRecordVoice, startVoice } from './voice.js';

const API = '/api/feedback-recording';
const SHORTCUT_ID = 'feedback-recording';
const SHORTCUT_HREF = '#settings/general/shortcut-feedback-recording';
const VIEW_HASH = 'recordings';
// #recordings/all lists every recording; /yours or /wispr narrows it.
const ALL_ROUTE = 'all';
const ALL_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'yours', label: 'Yours' },
  { id: 'wispr', label: 'Wispr Flow' },
];
// Each section of the list shows this many newest recordings.
const TOP_COUNT = 5;
const FEEDBACK_ICON = '<svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M216,48H40A16,16,0,0,0,24,64V224a15.85,15.85,0,0,0,9.24,14.5A16.13,16.13,0,0,0,40,240a15.89,15.89,0,0,0,10.25-3.78l.09-.07L83,208H216a16,16,0,0,0,16-16V64A16,16,0,0,0,216,48Zm0,144H80a8,8,0,0,0-5.23,1.95L40,224V64H216ZM88,112a8,8,0,0,1,8-8h64a8,8,0,0,1,0,16H96A8,8,0,0,1,88,112Zm0,32a8,8,0,0,1,8-8h64a8,8,0,1,1,0,16H96A8,8,0,0,1,88,144Z"/></svg>';
const WISPR_MARK_SVG = '<svg class="feedback-wispr-mark" width="14" height="14" viewBox="0 0 126 125" fill="none" aria-hidden="true"><path d="M8.98429 0C4.02176 0 0 4.01378 0 8.96647V115.286C0 120.239 4.02176 124.252 8.98429 124.252C13.9468 124.252 17.9686 120.239 17.9686 115.286V8.96647C17.9686 4.01378 13.9468 0 8.98429 0Z" fill="currentColor"/><path d="M35.976 56.9092C31.0135 56.9092 26.9917 60.923 26.9917 65.8756V102.832C26.9917 107.785 31.0135 111.799 35.976 111.799C40.9385 111.799 44.9603 107.785 44.9603 102.832V65.8756C44.9603 60.923 40.9385 56.9092 35.976 56.9092Z" fill="currentColor"/><path d="M62.9645 20.3242C58.002 20.3242 53.9802 24.338 53.9802 29.2907V94.1185C53.9802 99.0712 58.002 103.085 62.9645 103.085C67.9271 103.085 71.9488 99.0712 71.9488 94.1185V29.2907C71.9488 24.338 67.9271 20.3242 62.9645 20.3242Z" fill="currentColor"/><path d="M89.9546 56.9092C84.9921 56.9092 80.9703 60.923 80.9703 65.8756V102.832C80.9703 107.785 84.9921 111.799 89.9546 111.799C94.9172 111.799 98.9389 107.785 98.9389 102.832V65.8756C98.9389 60.923 94.9172 56.9092 89.9546 56.9092Z" fill="currentColor"/><path d="M116.943 0C111.981 0 107.959 4.01378 107.959 8.96647V115.286C107.959 120.239 111.981 124.252 116.943 124.252C121.906 124.252 125.928 120.239 125.928 115.286V8.96647C125.928 4.01378 121.906 0 116.943 0Z" fill="currentColor"/></svg>';
const icon = body => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const WINDOW_ICON = icon('<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M3 9h18"/>');
const REPLAY_ICON = icon('<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/><path d="m10 8 6 4-6 4z"/>');
const CALL_ICON = icon('<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="13" width="4" height="6" rx="1.5"/><rect x="17" y="13" width="4" height="6" rx="1.5"/>');
const MIC_ICON = icon('<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>');
const MORE_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
const isWisprItem = item => Boolean(item && (item.origin === 'wispr' || item.kind === 'wispr-meeting' || item.kind === 'wispr-note'));
const isComputerLine = line => Boolean(line && (line.channel === 'app' || line.speaker === 'computer'));
const isWindowRecording = item => Boolean(item && !isWisprItem(item) && item.kind !== 'call' && item.kind !== 'voice' && item.origin !== 'browser');
const isAnalyzableRecording = item => Boolean(item && !isWisprItem(item) && item.kind !== 'call');
const isActiveRecording = item => Boolean(item && (item.state === 'recording' || item.state === 'call-stopped' || item.state === 'paused'));
const usableSpeechLines = item => (item?.transcript || []).filter(line => !isComputerLine(line) && String(line.text || '').trim());
const ANALYSIS_EFFORTS = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['xhigh', 'Extra high'],
  ['max', 'Max'],
];
const DEFAULT_ANALYSIS_CHOICE = { agent: 'claude', model: 'claude-sonnet-5-5', effort: 'medium' };
const WISPR_MATCH_TIMEOUT_MS = 8000;
const isSplitSourceWindow = item => {
  if (!isWindowRecording(item)) return false;
  if (item.sources?.appAudio && item.sources?.mic) return true;
  return (item.transcript || []).some(line => isComputerLine(line) || line.speaker === 'unclear');
};
const wisprKindLabel = item => (item?.kind === 'wispr-note' ? 'Wispr note' : 'Wispr meeting');
const SOURCE_ROWS = [
  ['video', 'Window video', 'Capture one window for clips and screenshots.', 'Orc won’t capture clips or screenshots.'],
  ['appAudio', 'App audio', 'Sound from the recorded app only.', 'Orc leaves out the app’s audio track.'],
  ['mic', 'Microphone', window.orcWindowsFeedback ? 'Orc transcribes your voice live on this device.' : 'Apple Speech transcribes your voice live on this device.', 'Without the mic, Orc saves recordings with no transcript.'],
];
const NATIVE_MODIFIERS = [['ctrl', 'control'], ['alt', 'option'], ['shift', 'shift'], ['meta', 'command']];
const FALLBACK_ASK_MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', agent: 'claude' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5', agent: 'claude' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5', agent: 'claude' },
  { id: 'gpt-6.2-sol', label: 'Sol 6.2', agent: 'codex' },
  { id: 'gpt-6.3-astra', label: 'Astra 6.3', agent: 'codex' },
];
const bridge = () => window.orcWindowsFeedback || window.webkit?.messageHandlers?.orcFeedback || window.__orcFeedbackFakeBridge || null;
const post = message => { try { bridge()?.postMessage(message); } catch { /* the app went away */ } };

// The shortcut Orc.app registers: the first key the registry holds, as a
// KeyboardEvent.code. A key Orc.app cannot register leaves none.
export function nativeShortcut(text) {
  const combo = parseShortcut(text || '');
  if (!combo) return null;
  const key = combo.key;
  const code = globalShortcutCode(key);
  if (!code) return null;
  return { code, key: key.length === 1 ? key.toUpperCase() : key, modifiers: NATIVE_MODIFIERS.filter(([flag]) => combo[flag]).map(([, name]) => name) };
}

const shortcutText = () => shortcutKeys(SHORTCUT_ID)[0] || '';
const replayKeys = () => shortcutKeys('feedback-replay')[0] || '';
const KEY_NAMES = [['ctrl', 'Control', 'Ctrl'], ['alt', 'Option', 'Alt'], ['shift', 'Shift', 'Shift'], ['meta', 'Command', 'Win']];
const onMac = /mac/i.test(navigator.userAgentData?.platform || navigator.platform || '');
function keysHtml(text) {
  const combo = parseShortcut(text || '');
  if (!combo) return '<span class="feedback-none">No shortcut</span>';
  const names = KEY_NAMES.filter(([flag]) => combo[flag]).map(([, mac, other]) => (onMac ? mac : other));
  return [...names, shortcutKeyLabel(combo.key)].map(part => `<kbd>${esc(part)}</kbd>`).join('');
}

let settings = null;
let callSettings = null;
let callCapabilities = { callAudioSupported: null, fluidAudioAvailable: false };
let voices = [];
let options = { projects: [], askModels: FALLBACK_ASK_MODELS };
let native = { state: 'idle', session: null, pause: null, error: '', shortcutError: '' };
let replay = null;
let devices = [];
let sessions = null;
let cards = new Set();
let viewActive = false;
let viewSession = null;
let allMode = false;
let allFilter = 'all';
let allQuery = '';
let editingSpeakerKey = null;
let editingLineId = null;
let tick = null;
let voice = null;
let voiceLive = null;
let voiceTick = null;
let voiceBusy = false;

// Per-session UI state for Review feedback & Ask Orc.
const detailModes = new Map(); // sessionId -> 'review' | 'transcript'
const reviewStates = new Map();
const analysisChoices = new Map(); // sessionId -> { agent, model, effort }
const wisprMatches = new Map(); // sessionId -> { status, meeting?, count? }
const wisprMatchControllers = new Map(); // sessionId -> AbortController
let analysisSettings = null;
let disconnectReview;
let disconnectAudioMix;
const askThreads = new Map(); // sessionId -> [{question, answer, modelLabel}]
const askDrafts = new Map(); // sessionId -> string
const replayDrafts = new Map(); // sessionId -> { text, frame, mode }
let summarizingId = null;

let asking = false;
let askError = '';
let sessionMenu = null;
let sessionMenuTargetId = null;
let sessionMenuSignal = null;
let renameGeneration = 0;
let wispr = {
  connected: false, signedInAt: null, lastSyncAt: null, syncing: false,
  notice: null, error: null, hiddenCount: 0, canManage: true, allowNetwork: true,
};
let wisprBusy = false;
let wisprError = '';
let wisprMenu = null;
let wisprWatchToken = 0;
let wisprAuthGeneration = 0;
let wisprAutoRefreshPromise = null;
let wisprAutoRefreshFailed = false;
let loadingSessionId = null;
let loadingSessionError = '';
let optionsPromise = null;
let analysisSettingsPromise = null;
let settingsLoaded = false;
let settingsPromise = null;
let voicesPromise = null;
let sessionsGeneration = 0;
let sessionsPromise = null;
let detailGeneration = 0;
let detailAbort = null;
let inFlightDetailId = null;
let inFlightDetailPromise = null;
const autoSummarizedIds = new Set();

async function request(path, optionsArg = {}) {
  const response = await fetch(API + path, { cache: 'no-store', ...optionsArg });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || `Request failed (${response.status})`);
  return body;
}

function ensureSettings() {
  if (settingsPromise) return settingsPromise;
  const promise = request('/settings').then(body => {
    settings = body?.settings ?? null;
    settingsLoaded = true;
    return settings;
  }).catch(() => {
    settingsLoaded = true;
    return settings;
  }).finally(() => {
    if (settingsPromise === promise) settingsPromise = null;
  });
  settingsPromise = promise;
  return promise;
}

function ensureOptions() {
  if (optionsPromise) return optionsPromise;
  const promise = request('/options').then(body => {
    options = {
      projects: Array.isArray(body.projects) ? body.projects : [],
      askModels: Array.isArray(body.askModels) && body.askModels.length ? body.askModels : FALLBACK_ASK_MODELS,
      computers: Array.isArray(body.computers) ? body.computers : [],
    };
    if (viewActive) patchOptionsInDetail();
  }).catch(() => {
    /* keep defaults */
  }).finally(() => {
    if (optionsPromise === promise) optionsPromise = null;
  });
  optionsPromise = promise;
  return promise;
}

function ensureAnalysisSettings() {
  if (analysisSettingsPromise) return analysisSettingsPromise;
  const promise = request('/analysis-settings').then(body => {
    if (body?.analysisSettings) analysisSettings = body.analysisSettings;
    if (viewActive) patchAnalysisSettingsInDetail();
  }).catch(() => {
    /* keep defaults */
  }).finally(() => {
    if (analysisSettingsPromise === promise) analysisSettingsPromise = null;
  });
  analysisSettingsPromise = promise;
  return promise;
}

function analysisEffortOptionsHtml(chosen) {
  const selected = ANALYSIS_EFFORTS.some(([value]) => value === chosen) ? chosen : DEFAULT_ANALYSIS_CHOICE.effort;
  return ANALYSIS_EFFORTS.map(([value, label]) => `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`).join('');
}

function analysisModelRows() {
  return options.askModels.length ? options.askModels : FALLBACK_ASK_MODELS;
}

function analysisChoiceFor(item) {
  const rows = analysisModelRows();
  const saved = (item?.id && analysisChoices.get(item.id))
    || item?.review?.analysisLaunch
    || analysisSettings
    || DEFAULT_ANALYSIS_CHOICE;
  const matched = rows.find(row => row.id === saved.model) || rows[0];
  const model = matched ? matched.id : DEFAULT_ANALYSIS_CHOICE.model;
  const agent = matched?.agent || (saved.agent === 'codex' ? 'codex' : 'claude');
  const effort = ANALYSIS_EFFORTS.some(([value]) => value === saved.effort) ? saved.effort : DEFAULT_ANALYSIS_CHOICE.effort;
  return { agent, model, effort };
}

function saveAnalysisChoice(sessionId, choice) {
  if (sessionId) analysisChoices.set(sessionId, choice);
  analysisSettings = { ...choice };
  request('/analysis-settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(choice),
  }).then(body => {
    if (body?.analysisSettings) analysisSettings = body.analysisSettings;
  }).catch(() => { /* keep local choice for retries */ });
}

function canCheckWisprMatch(item) {
  return Boolean(item && item.kind !== 'replay' && isAnalyzableRecording(item) && !isActiveRecording(item) && item.sources?.mic && usableSpeechLines(item).length);
}

function wisprMatchStatusHtml(item) {
  if (!canCheckWisprMatch(item)) return 'Not checked';
  const match = wisprMatches.get(item.id);
  if (!match || match.status === 'checking') {
    return '<span class="pending-status feedback-analyze-pending">Checking Wispr Flow…</span>';
  }
  if (match.status === 'matched') {
    const title = match.meeting?.title || '';
    return `<span${title ? ` title="${esc(title)}"` : ''}>Found one matching meeting</span>`;
  }
  if (match.status === 'disconnected') {
    return '<span>Not connected</span><button type="button" class="feedback-link" data-feedback-wispr-connect>Connect</button>';
  }
  if (match.status === 'ambiguous') return 'Multiple matches — using local transcript';
  if (match.status === 'unavailable') return 'Unavailable — using local transcript';
  return 'No matching meeting found';
}

function analyzeDisclosureText(item, hasSpeech, active) {
  if (item.kind === 'replay') return hasSpeech
    ? 'Orc sends your comments and up to six frames at those times to the model. Review the suggestions before starting a run.'
    : 'Add a comment in Replay about what you want to fix. You can also ask about a frame there without starting a run.';
  if (active) return 'Stop the recording first. Analysis reads your local transcript once recording ends.';
  if (!hasSpeech) {
    if (!item.sources?.mic) {
      return 'The microphone was off, so there is no local transcript to analyze. Open Transcript to review any saved video or app audio.';
    }
    if ((item.transcript || []).length) {
      return 'Only app audio was captured. Analysis needs your spoken feedback from the microphone.';
    }
    return 'Nothing was transcribed from the microphone. Analysis needs spoken feedback to suggest runs.';
  }
  const match = wisprMatches.get(item.id);
  const parts = ['transcript excerpts'];
  if (match?.status === 'matched') parts.push('matching Wispr passages');
  else if (match?.status === 'checking') parts.push('any matching Wispr passages');
  if (item.hasVideo) parts.push('selected frames');
  const joined = parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
    : parts[0];
  return `Orc sends ${joined} to the model. Review the suggested runs before starting them.`;
}

function patchWisprMatchDom(sessionId) {
  if (viewSession?.id !== sessionId) return;
  const host = $('recordings-view')?.querySelector('[data-feedback-analyze]');
  if (!host) return;
  const matchEl = host.querySelector('[data-feedback-wispr-match]');
  if (matchEl) {
    matchEl.innerHTML = wisprMatchStatusHtml(viewSession);
    matchEl.querySelector('[data-feedback-wispr-connect]')?.addEventListener('click', () => connectWispr());
  }
  const noteEl = host.querySelector('[data-feedback-analyze-note]');
  if (noteEl) {
    const active = isActiveRecording(viewSession);
    noteEl.textContent = analyzeDisclosureText(viewSession, usableSpeechLines(viewSession).length > 0, active);
  }
}

async function checkWisprMatch(sessionId, { force = false } = {}) {
  const item = viewSession?.id === sessionId ? viewSession : null;
  if (!item || !canCheckWisprMatch(item)) return;
  const existing = wisprMatches.get(sessionId);
  if (!force && existing && existing.status !== 'unavailable') return;
  wisprMatchControllers.get(sessionId)?.abort();
  const controller = new AbortController();
  wisprMatchControllers.set(sessionId, controller);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, WISPR_MATCH_TIMEOUT_MS);
  wisprMatches.set(sessionId, { status: 'checking' });
  patchWisprMatchDom(sessionId);
  try {
    const body = await request(`/sessions/${encodeURIComponent(sessionId)}/wispr-match`, { signal: controller.signal });
    if (wisprMatchControllers.get(sessionId) !== controller) return;
    const status = typeof body?.status === 'string' ? body.status : 'unavailable';
    wisprMatches.set(sessionId, {
      status,
      ...(body?.meeting ? { meeting: body.meeting } : {}),
      ...(typeof body?.count === 'number' ? { count: body.count } : {}),
    });
  } catch {
    if (wisprMatchControllers.get(sessionId) !== controller) return;
    if (controller.signal.aborted && !timedOut) return;
    wisprMatches.set(sessionId, { status: 'unavailable' });
  } finally {
    clearTimeout(timer);
    if (wisprMatchControllers.get(sessionId) === controller) {
      wisprMatchControllers.delete(sessionId);
    }
    patchWisprMatchDom(sessionId);
  }
}

function configure(enabled = true) {
  post({
    type: 'configure', enabled,
    shortcut: shortcutRecordingActive() ? null : nativeShortcut(shortcutText()),
    replayShortcut: shortcutRecordingActive() ? null : nativeShortcut(replayKeys()),
    sources: settings?.sources || { video: true, appAudio: true, mic: true },
    micDeviceId: settings?.micDeviceId || null,
  });
}

function openReplay() {
  if (!replay) return;
  const dialog = ensureDialog('feedback-replay-dialog', 'Instant replay');
  if (!dialog.open) openReplayDialog(dialog, replay, keysHtml(replayKeys()), post);
}

function statusLine() {
  if (!bridge()) return 'Record windows and calls in the Orc desktop app for Windows or Mac.';
  if (native.state === 'call-stopped') return 'Call audio is off. Finish locally or start microphone only.';
  if (native.state === 'paused') {
    const reason = native.pause?.reason === 'size-limit'
      ? `Reached ${formatGB(native.pause?.limitBytes ?? 20_000_000_000)}`
      : 'Low disk space';
    return `Paused · ${reason}. Use the floating recorder to resume or finish and save.`;
  }
  if (native.state === 'recording' && native.session) {
    return `Recording ${native.session.app} · ${clock(activeSeconds(native.session))} · ${sourcesLabel(native.session.sources)}`;
  }
  if (native.state === 'starting') return 'Starting the recording…';
  if (native.state === 'stopping') return 'Saving the recording…';
  if (replay?.enabled) return `Instant replay is on for ${replay.apps.map(app => app.name).join(', ')}.`;
  return 'The plugin is on. Nothing is recording.';
}

function renderCards() {
  for (const card of cards) {
    const line = card.querySelector('[data-feedback-status]');
    if (line) line.textContent = statusLine();
    card.querySelector('[data-feedback-replay]').hidden = !replay;
    const message = native.error || native.shortcutError || replay?.error || replay?.shortcutError || '';
    const error = card.querySelector('[data-feedback-error]');
    if (error) { error.textContent = message; error.hidden = !message; }
    const keys = card.querySelector('[data-feedback-keys]');
    if (keys) keys.innerHTML = keysHtml(shortcutText());
  }
}

function mountCard(card) {
  card.classList.add('feedback-card');
  card.innerHTML = `
    <p class="feedback-status" role="status" data-feedback-status></p>
    <p class="feedback-error" role="alert" data-feedback-error hidden></p>
    <p class="settings-hint">Start and stop from any app with <span class="feedback-keys" data-feedback-keys></span>. <a href="${SHORTCUT_HREF}">Change shortcut</a></p>
    <div class="feedback-card-actions">
      <button type="button" class="settings-btn-inline" data-feedback-card-call>Record call audio</button>
      <a class="settings-btn-inline" href="#${VIEW_HASH}">Recordings</a>
      <button type="button" class="settings-btn-inline" data-feedback-replay hidden>Instant replay</button>
      <orc-button variant="secondary" size="compact" data-feedback-setup>Set up recording</orc-button>
    </div>`;
  card.querySelector('[data-feedback-card-call]').onclick = () => openCallAudioFlow();
  card.querySelector('[data-feedback-replay]').onclick = openReplay;
  card.querySelector('[data-feedback-setup]').onclick = () => openSetup();
  cards.add(card);
  renderCards();
  return () => cards.delete(card);
}

function askModelOptionsHtml(chosen) {
  const rows = options.askModels.length ? options.askModels : FALLBACK_ASK_MODELS;
  const selected = rows.some(row => row.id === chosen) ? chosen : rows[0].id;
  return rows.map(row => `<option value="${esc(row.id)}"${row.id === selected ? ' selected' : ''}>${esc(row.label)}</option>`).join('');
}

// The setup dialog. Saving needs at least one source.
function microphoneOptions(chosen) {
  const optionsList = [{ id: '', name: 'Default microphone' }, ...devices];
  if (chosen && !devices.some(device => device.id === chosen)) optionsList.push({ id: chosen, name: 'Saved microphone' });
  return optionsList.map(device => `<option value="${esc(device.id)}"${chosen === device.id ? ' selected' : ''}>${esc(device.name)}</option>`).join('');
}

function setupHtml() {
  const current = settings || {
    sources: { video: true, appAudio: true, mic: true },
    micDeviceId: null,
    suggestOnStop: false,
    askModel: 'claude-sonnet-5-5',
  };
  const micOptions = microphoneOptions(current.micDeviceId || '');
  return `
    <form class="feedback-setup" data-feedback-form novalidate>
      <div class="feedback-shortcut">
        <span class="feedback-label">Global shortcut</span>
        <span class="feedback-keys">${keysHtml(shortcutText())}</span>
        <a href="${SHORTCUT_HREF}" data-feedback-change>Change</a>
      </div>
      <p class="settings-hint">Start and stop recording from any app. Change your shortcut in Settings → Keyboard shortcuts.</p>
      <fieldset class="feedback-sources">
        <legend class="feedback-label">What to record</legend>
        ${SOURCE_ROWS.map(([name, label, on, off]) => `
          <label class="feedback-source">
            <input type="checkbox" name="${name}" ${current.sources[name] ? 'checked' : ''} aria-describedby="feedback-${name}-detail">
            <span><span class="feedback-source-name">${label}</span>
              <span class="feedback-source-detail" id="feedback-${name}-detail" data-on="${esc(on)}" data-off="${esc(off)}">${esc(current.sources[name] ? on : off)}</span></span>
          </label>`).join('')}
        <orc-select name="micDeviceId" aria-label="Input device" class="feedback-mic" data-feedback-mic>${micOptions}</orc-select>
        <p class="settings-hint">For calls, use <strong>Record call audio</strong> and confirm everyone agrees.</p>
        <p class="feedback-warning" role="alert" data-feedback-warning hidden>Choose at least one source to save your settings.</p>
      </fieldset>
      <label class="feedback-source">
        <input type="checkbox" name="suggestOnStop" ${current.suggestOnStop ? 'checked' : ''} aria-describedby="feedback-suggest-detail">
        <span><span class="feedback-source-name">Suggest runs when I stop</span>
          <span class="feedback-source-detail" id="feedback-suggest-detail">When a recording stops, Orc sends transcript excerpts and selected frames to propose runs. Recordings stay on this computer.</span></span>
      </label>
      <div class="feedback-ask-setting">
        <div class="feedback-ask-setting-row">
          <label class="feedback-label" for="feedback-setup-ask-model">Default model for Ask Orc</label>
          <orc-select id="feedback-setup-ask-model" name="askModel" size="compact" aria-label="Default model for Ask Orc" aria-describedby="feedback-ask-model-detail">${askModelOptionsHtml(current.askModel)}</orc-select>
        </div>
        <p class="feedback-source-detail" id="feedback-ask-model-detail">Used for read-only questions on a recording.</p>
      </div>
      <p class="settings-hint">Recordings stay on this computer. Ask Orc and run suggestions share excerpts.</p>
      <p class="feedback-error" role="alert" data-feedback-save-error hidden></p>
    </form>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button variant="ghost" data-feedback-cancel>Cancel</orc-button>
      <orc-button variant="primary" data-feedback-save>Save settings</orc-button>
    </div>`;
}

function readForm(form) {
  return {
    sources: Object.fromEntries(SOURCE_ROWS.map(([name]) => [name, form.elements[name].checked])),
    micDeviceId: form.querySelector('[name="micDeviceId"]')?.value || null,
    suggestOnStop: form.elements.suggestOnStop.checked,
    askModel: form.querySelector('[name="askModel"]')?.value || settings?.askModel || 'claude-sonnet-5-5',
  };
}

function syncForm(dialog) {
  const form = dialog.querySelector('[data-feedback-form]');
  const value = readForm(form);
  const none = !Object.values(value.sources).some(Boolean);
  dialog.querySelector('[data-feedback-warning]').hidden = !none;
  const save = dialog.querySelector('[data-feedback-save]');
  if (none) save.setAttribute('disabled', ''); else save.removeAttribute('disabled');
  for (const [name] of SOURCE_ROWS) {
    const detail = form.querySelector(`#feedback-${name}-detail`);
    detail.textContent = value.sources[name] ? detail.dataset.on : detail.dataset.off;
  }
  form.querySelector('[data-feedback-mic]').hidden = !value.sources.mic;
}

function ensureDialog(id, heading) {
  let dialog = document.getElementById(id);
  if (!dialog) {
    dialog = document.createElement('orc-dialog');
    dialog.id = id;
    dialog.className = 'feedback-dialog';
    document.body.append(dialog);
  }
  dialog.setAttribute('heading', heading);
  return dialog;
}

export async function openSetup() {
  // Saving posts the whole form, so it starts from what is saved now: a model
  // update or another tab may have changed it since this page loaded.
  await Promise.all([ensureOptions(), ensureSettings()]);
  const dialog = ensureDialog('feedback-setup-dialog', 'Set up feedback recording');
  dialog.innerHTML = setupHtml();
  const form = dialog.querySelector('[data-feedback-form]');
  form.addEventListener('change', () => syncForm(dialog));
  form.addEventListener('submit', event => event.preventDefault());
  dialog.querySelector('[data-feedback-change]').onclick = () => dialog.close();
  dialog.querySelector('[data-feedback-cancel]').onclick = () => dialog.close();
  const save = dialog.querySelector('[data-feedback-save]');
  save.onclick = async () => {
    if (save.hasAttribute('disabled')) return;
    const error = dialog.querySelector('[data-feedback-save-error]');
    save.setAttribute('loading', '');
    try {
      settings = (await request('/settings', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(readForm(form)),
      })).settings;
      configure();
      dialog.close();
      announce('Feedback recording settings saved');
      if (viewActive) renderView();
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      save.removeAttribute('loading');
    }
  };
  syncForm(dialog);
  post({ type: 'devices' });
  dialog.show();
}

function refreshDevicesInSetup() {
  const select = document.querySelector('#feedback-setup-dialog [data-feedback-mic]');
  if (!select) return;
  select.innerHTML = microphoneOptions(select.value);
}

// Call audio flows: macOS 14.2+ guard, one-time acknowledgment, per-call
// recording/sharing consent, and immediate Stop call audio cutoff.
async function openCallAudioFlow() {
  if (!bridge() || callCapabilities.callAudioSupported === false) {
    const dialog = ensureDialog('feedback-call-unsupported-dialog', 'Record call audio');
    dialog.innerHTML = `
      <div class="feedback-cutoff-body">
        <p>${bridge()
          ? 'Call audio capture requires Orc.app on macOS 14.2 or later to isolate Zoom or Slack audio cleanly. Orc will not fall back to recording all system audio.'
          : 'Call audio capture requires Orc for Windows or macOS 14.2 or later. Browser sessions can record your microphone only.'}</p>
      </div>
      <div slot="footer" class="feedback-dialog-actions">
        <orc-button variant="primary" data-feedback-unsupported-ok>Close</orc-button>
      </div>`;
    dialog.querySelector('[data-feedback-unsupported-ok]').onclick = () => dialog.close();
    dialog.show();
    return;
  }
  if (!callSettings) {
    try {
      callSettings = (await request('/call-settings')).callSettings;
    } catch {
      callSettings = { acknowledged: false };
    }
  }
  if (!callSettings.acknowledged) {
    openCallAckDialog();
  } else {
    openCallConsentDialog();
  }
}

function openCallAckDialog() {
  const dialog = ensureDialog('feedback-call-ack-dialog', 'Before you record a call');
  dialog.innerHTML = `
    <div class="feedback-call-form">
      <p>Tell everyone what Orc will record and who will see the transcript. Ask separately before saving anyone’s voice profile. Orc won’t notify other people.</p>
      <p>If someone asks you to stop, click <strong>Stop call audio</strong> on the badge. Orc cuts the call feed and turns off its microphone immediately.</p>
      <label class="feedback-source feedback-divider">
        <input type="checkbox" data-call-ack-check>
        <span>
          <span class="feedback-source-name">I’ll ask everyone before recording or sharing and stop if anyone objects.</span>
          <span class="feedback-source-detail">Accept this once. You’ll confirm agreement for each call.</span>
        </span>
      </label>
      <p class="feedback-error" role="alert" data-call-ack-error hidden></p>
    </div>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button variant="ghost" data-call-ack-later>Maybe later</orc-button>
      <orc-button variant="primary" disabled data-call-ack-continue>Continue</orc-button>
    </div>`;
  const check = dialog.querySelector('[data-call-ack-check]');
  const cont = dialog.querySelector('[data-call-ack-continue]');
  const err = dialog.querySelector('[data-call-ack-error]');
  check.onchange = () => {
    if (check.checked) cont.removeAttribute('disabled');
    else cont.setAttribute('disabled', '');
  };
  dialog.querySelector('[data-call-ack-later]').onclick = () => dialog.close();
  cont.onclick = async () => {
    if (!check.checked) return;
    cont.setAttribute('loading', '');
    try {
      callSettings = (await request('/call-settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acknowledged: true }),
      })).callSettings;
      dialog.close();
      openCallConsentDialog();
    } catch (failure) {
      err.textContent = failure.message;
      err.hidden = false;
    } finally {
      cont.removeAttribute('loading');
    }
  };
  dialog.show();
}

function openCallConsentDialog() {
  const dialog = ensureDialog('feedback-call-dialog', 'Record call audio');
  dialog.innerHTML = `
    <form class="feedback-call-form" data-call-form novalidate>
      <div class="feedback-call-apps" role="radiogroup" aria-label="Call app">
        <label class="feedback-call-radio"><input type="radio" name="callApp" value="zoom" checked> Zoom</label>
        <label class="feedback-call-radio"><input type="radio" name="callApp" value="slack"> Slack huddle</label>
      </div>
      <p class="feedback-source-detail" data-call-isolation-note></p>
      <label class="feedback-source feedback-divider">
        <input type="checkbox" name="includeMic">
        <span>
          <span class="feedback-source-name">Include my microphone</span>
          <span class="feedback-source-detail" data-call-mic-note></span>
        </span>
      </label>
      <label class="feedback-source">
        <input type="checkbox" name="suggestOnStop">
        <span>
          <span class="feedback-source-name">Suggest runs when I stop</span>
          <span class="feedback-source-detail" data-call-suggest-note></span>
        </span>
      </label>
      <label class="feedback-source feedback-divider">
        <input type="checkbox" name="consent">
        <span>
          <span class="feedback-source-name" data-call-consent-label></span>
          <span class="feedback-source-detail">Ask again if someone joins. Use Stop call audio if anyone objects.</span>
        </span>
      </label>
      <p class="feedback-error" role="alert" data-call-start-error hidden></p>
    </form>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button variant="ghost" data-call-cancel>Cancel</orc-button>
      <orc-button variant="primary" disabled data-call-record>Record audio</orc-button>
    </div>`;

  const form = dialog.querySelector('[data-call-form]');
  const recordBtn = dialog.querySelector('[data-call-record]');
  const sync = () => {
    const app = form.elements.callApp.value === 'slack' ? 'slack' : 'zoom';
    const appName = app === 'slack' ? 'Slack' : 'Zoom';
    const sharing = form.elements.suggestOnStop.checked;
    const agreed = form.elements.consent.checked;
    dialog.querySelector('[data-call-isolation-note]').innerHTML =
      `Orc captures audio from <strong>${appName}</strong>, including its notification sounds. Your screen and other apps stay out of the recording.`;
    dialog.querySelector('[data-call-mic-note]').textContent =
      `Muting yourself in ${appName} won’t mute Orc.`;
    dialog.querySelector('[data-call-suggest-note]').textContent = sharing
      ? 'Finish shares excerpts without speaker labels. Ask requires separate agreement. Audio and voice profiles stay local.'
      : 'Audio stays on this computer. Ask requires separate agreement to share lines during the call.';
    dialog.querySelector('[data-call-consent-label]').textContent = app === 'slack'
      ? (sharing ? 'Everyone in this huddle agrees to recording and sharing excerpts with my agent.' : 'Everyone in this huddle agrees to recording.')
      : (sharing ? 'Everyone on this Zoom call agrees to recording and sharing excerpts with my agent.' : 'Everyone on this Zoom call agrees to recording.');
    if (agreed) recordBtn.removeAttribute('disabled');
    else recordBtn.setAttribute('disabled', '');
  };

  form.addEventListener('change', sync);
  form.addEventListener('submit', event => event.preventDefault());
  dialog.querySelector('[data-call-cancel]').onclick = () => dialog.close();
  recordBtn.onclick = () => {
    if (!form.elements.consent.checked) return;
    const callApp = form.elements.callApp.value === 'slack' ? 'slack' : 'zoom';
    const includeMic = form.elements.includeMic.checked;
    const suggestOnStop = form.elements.suggestOnStop.checked;
    post({
      type: 'startCall',
      callApp,
      includeMic,
      suggestOnStop,
      recordingAgreed: true,
      sharingAgreed: suggestOnStop,
    });
    dialog.close();
  };
  sync();
  dialog.show();
}

function openCallCutoffDialog(session) {
  const appName = session?.callApp === 'slack' ? 'Slack' : 'Zoom';
  const dialog = ensureDialog('feedback-call-cutoff-dialog', 'Call audio off');
  dialog.innerHTML = `
    <div class="feedback-cutoff-body">
      <p>Orc has stopped capturing ${esc(appName)} audio. Your microphone is off. Orc won’t send anything else. Stopping cannot recall excerpts already shared through Ask.</p>
      <p>To keep talking, put on headphones first. Your mic can pick up voices from your speakers. Muting yourself in ${esc(appName)} won’t mute Orc.</p>
      <p>Call audio stays off for the rest of this session. Recording another call requires fresh agreement.</p>
    </div>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button variant="ghost" data-call-mic-only>Start mic only</orc-button>
      <orc-button variant="primary" data-call-finish-local>Finish locally</orc-button>
    </div>`;
  dialog.querySelector('[data-call-mic-only]').onclick = () => {
    post({ type: 'startMicOnly' });
    dialog.close();
  };
  dialog.querySelector('[data-call-finish-local]').onclick = () => {
    post({ type: 'finishCallLocally' });
    dialog.close();
  };
  dialog.show();
}

function sessionById(id) {
  if (!id) return null;
  return sessions?.find(item => item.id === id) || (viewSession?.id === id ? viewSession : null);
}

// The detail's More button when it opened the menu, otherwise the list row.
let sessionMenuOpener = null;
function menuOpener(id) {
  return sessionMenuOpener?.isConnected && sessionMenuOpener.dataset.sessionId === id ? sessionMenuOpener : sessionRowLink(id);
}

// The row in whichever list is showing: the All page keeps the main list's
// stale links hidden behind it.
function sessionRowLink(id) {
  if (!id) return null;
  const list = $('recordings-view')?.querySelector(allMode ? '[data-feedback-all-list]' : '[data-feedback-list]');
  return list?.querySelector(`.feedback-session-link[data-session-id="${CSS.escape(id)}"]`) || null;
}

function windowSourceLabel(line) {
  if (isComputerLine(line)) return line.speakerLabel || 'Computer';
  return line.speaker === 'unclear' ? 'Unclear' : 'You';
}

function formatTranscriptText(session) {
  const lines = session?.transcript || [];
  if (!lines.length) return '';
  const isCall = session.kind === 'call';
  const splitSources = isSplitSourceWindow(session);
  const speakers = session.speakers || {};
  return lines.map(line => {
    const label = isCall
      ? speakerDisplayName(line.speaker, speakers, line.speakerLabel)
      : splitSources ? windowSourceLabel(line) : '';
    const prefix = label ? `${label}: ` : '';
    return `${clock(line.start)} ${prefix}${line.text}`;
  }).join('\n');
}

function sessionMenuItems(item) {
  const isActive = item.state === 'recording' || item.state === 'call-stopped' || item.state === 'paused';
  const isLocal = !(window.ORC_INSTANCE?.remote || window.ORC_LINK_VIEW);
  const isWispr = isWisprItem(item);
  const hasMedia = !isWispr && Boolean(item.hasVideo || item.hasVoice || item.hasAudio);
  const hasTranscript = typeof item.hasTranscript === 'boolean'
    ? item.hasTranscript
    : Boolean(viewSession?.id === item.id ? viewSession.transcript?.length : true);
  const reviewStateVal = item.reviewState ?? (viewSession?.id === item.id ? viewSession.review?.state : null);
  const hasReviewWork = Boolean(
    item.hasReviewWork
    || (viewSession?.id === item.id && (viewSession.review?.launches?.length || viewSession.review?.notes?.length || viewSession.review?.revisions?.length))
  );
  const isBusy = summarizingId === item.id;
  const suggestLabel = isBusy ? 'Summarizing…' : reviewStateVal === 'ready' ? 'Re-summarize' : 'Suggest runs';
  if (isWispr) {
    return [
      {
        key: 'summarize',
        label: suggestLabel,
        disabled: isBusy || hasReviewWork || !hasTranscript,
        sub: !hasTranscript ? 'No transcript' : hasReviewWork ? 'Runs already started' : '',
      },
      { key: 'copy-transcript', label: 'Copy transcript', disabled: !hasTranscript, sub: !hasTranscript ? 'No transcript' : '' },
      { separator: true },
      { key: 'hide', label: 'Hide from list', sub: 'Keeps Wispr Flow unchanged' },
    ];
  }
  return [
    { key: 'rename', label: 'Rename…', disabled: isActive, sub: isActive ? 'Recording in progress' : '' },
    {
      key: 'summarize',
      label: suggestLabel,
      disabled: isActive || isBusy || hasReviewWork || !hasTranscript,
      sub: isActive ? 'Recording in progress' : hasReviewWork ? 'Runs already started'
        : item.kind === 'replay' ? (hasTranscript ? 'Share comments and up to six frames' : 'Add a comment first')
          : !hasTranscript ? 'No transcript' : '',
    },
    { separator: true },
    ...(isLocal ? [
      { key: 'open', label: 'Open in default app', disabled: isActive || !hasMedia, sub: isActive ? 'Recording in progress' : !hasMedia ? 'No video or audio' : '' },
      { key: 'reveal', label: revealInFileManagerLabel() },
    ] : []),
    { key: 'copy-transcript', label: item.kind === 'replay' ? 'Copy comments' : 'Copy transcript', disabled: !hasTranscript,
      sub: !hasTranscript ? (item.kind === 'replay' ? 'No comments' : 'No transcript') : '' },
    { separator: true },
    { key: 'delete', label: 'Delete…', danger: true, disabled: isActive, sub: isActive ? 'Recording in progress' : '' },
  ];
}

function closeSessionMenu({ refocus = false } = {}) {
  if (!sessionMenu || sessionMenu.hidden) return;
  const targetId = sessionMenuTargetId;
  hideContextMenu(sessionMenu);
  if (refocus && targetId) menuOpener(targetId)?.focus();
  sessionMenuTargetId = null;
}

function ensureSessionMenu() {
  if (sessionMenu) return sessionMenu;
  sessionMenu = document.createElement('div');
  sessionMenu.id = 'feedback-session-menu';
  sessionMenu.className = 'orc-menu';
  sessionMenu.setAttribute('role', 'menu');
  sessionMenu.setAttribute('popover', 'manual');
  sessionMenu.hidden = true;
  document.body.append(sessionMenu);
  sessionMenu.addEventListener('click', event => {
    const button = event.target.closest('[data-key]');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    const item = sessionById(sessionMenuTargetId);
    const key = button.dataset.key;
    if (!item) {
      closeSessionMenu();
      return;
    }
    if (key === 'copy-transcript') {
      const cached = viewSession?.id === item.id && Array.isArray(viewSession.transcript) ? viewSession : null;
      let copyPromise;
      if (cached) {
        const text = formatTranscriptText(cached);
        if (!text) {
          closeSessionMenu({ refocus: true });
          showToast('No transcript to copy.');
          return;
        }
        copyPromise = navigator.clipboard.writeText(text);
      } else if (typeof ClipboardItem === 'function' && navigator.clipboard?.write) {
        const blobPromise = request(`/sessions/${encodeURIComponent(item.id)}`).then(session => {
          const text = formatTranscriptText(session);
          if (!text) throw new Error('EMPTY_TRANSCRIPT');
          return new Blob([text], { type: 'text/plain' });
        });
        copyPromise = navigator.clipboard.write([new ClipboardItem({ 'text/plain': blobPromise })]);
      } else {
        copyPromise = request(`/sessions/${encodeURIComponent(item.id)}`).then(session => {
          const text = formatTranscriptText(session);
          if (!text) throw new Error('EMPTY_TRANSCRIPT');
          return navigator.clipboard.writeText(text);
        });
      }
      closeSessionMenu({ refocus: true });
      copyPromise.then(
        () => {
          toast('Copied transcript', { tone: 'success', description: recordingTitle(item) });
          announce('Transcript copied');
        },
        error => {
          if (error?.message === 'EMPTY_TRANSCRIPT') showToast('No transcript to copy.');
          else toast('Copy failed', { tone: 'error' });
        },
      );
      return;
    }
    const opener = menuOpener(item.id);
    closeSessionMenu({ refocus: key !== 'rename' && key !== 'delete' });
    if (key === 'rename') openRenameDialog(item, opener);
    else if (key === 'summarize') summarizeFromMenu(item);
    else if (key === 'open') openRecordingInDefaultApp(item);
    else if (key === 'reveal') revealRecordingInFinder(item);
    else if (key === 'hide') hideWisprItem(item);
    else if (key === 'delete') openDeleteDialog(item, opener);
  });
  bindContextMenu(sessionMenu, closeSessionMenu, { signal: sessionMenuSignal || undefined });
  return sessionMenu;
}

function openSessionMenu(link, x, y) {
  const item = sessionById(link.dataset.sessionId);
  if (!item) return;
  const menu = ensureSessionMenu();
  sessionMenuTargetId = item.id;
  sessionMenuOpener = link;
  menu.setAttribute('aria-label', `Actions for ${recordingTitle(item)}`);
  menu.innerHTML = sessionMenuItems(item).map(entry => (entry.separator
    ? '<div role="separator"></div>'
    : `<button type="button" role="menuitem" data-key="${entry.key}" tabindex="-1"${entry.danger ? ' class="is-danger"' : ''}${entry.disabled ? ' aria-disabled="true"' : ''}>
        <span class="run-menu-label">${esc(entry.label)}</span>${entry.sub ? `<span class="run-menu-sub">${esc(entry.sub)}</span>` : ''}
      </button>`)).join('');
  placeContextMenu(menu, link, x, y);
}

async function summarizeFromMenu(item) {
  if (!item?.id) return;
  if (viewSession?.id !== item.id && viewSession?.wisprKey !== item.id) {
    try {
      const loaded = await request(`/sessions/${encodeURIComponent(item.id)}`);
      applyLoadedSession(item.id, loaded);
    } catch (failure) {
      showToast(failure.message);
      return;
    }
    const target = `${VIEW_HASH}/${encodeURIComponent(viewSession.id)}`;
    if (location.hash !== `#${target}`) location.hash = target;
  }
  await summarizeSession(viewSession.id);
}

async function openRecordingInDefaultApp(item) {
  try {
    await request(`/sessions/${encodeURIComponent(item.id)}/open`, { method: 'POST' });
  } catch (failure) {
    toast('Could not open recording', { tone: 'error', description: failure.message });
  }
}

async function revealRecordingInFinder(item) {
  try {
    await request(`/sessions/${encodeURIComponent(item.id)}/reveal`, { method: 'POST' });
  } catch (failure) {
    toast(`Could not show it in ${fileManagerName()}`, { tone: 'error', description: failure.message });
  }
}

function openRenameDialog(item, opener = null) {
  if (!item || item.state === 'recording' || item.state === 'call-stopped' || item.state === 'paused') return;
  const dialog = ensureDialog('feedback-rename-dialog', 'Rename recording');
  renameGeneration++;
  let savedSession = null;
  dialog.innerHTML = `
    <form class="feedback-rename-form" data-feedback-rename-form>
      <input type="text" class="feedback-text-input" data-feedback-rename-input maxlength="80" autocomplete="off" aria-label="Recording name" value="${esc(item.title || item.app)}" placeholder="${esc(item.app)}">
      <p class="settings-hint">Leave blank to use ${esc(item.app)}.</p>
      <p class="feedback-error" role="alert" data-feedback-rename-error hidden></p>
    </form>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button variant="ghost" size="compact" data-feedback-rename-cancel>Cancel</orc-button>
      <orc-button variant="primary" size="compact" data-feedback-rename-save>Save</orc-button>
    </div>`;
  const form = dialog.querySelector('[data-feedback-rename-form]');
  const input = dialog.querySelector('[data-feedback-rename-input]');
  const errorLine = dialog.querySelector('[data-feedback-rename-error]');
  const save = dialog.querySelector('[data-feedback-rename-save]');
  const cancel = dialog.querySelector('[data-feedback-rename-cancel]');
  const onClose = () => {
    renameGeneration++;
    const target = (opener?.isConnected && opener) || sessionRowLink(item.id) || $(allMode ? 'recordings-all-title' : 'recordings-title');
    target?.focus();
    if (savedSession) announce(savedSession.title ? `Renamed recording to ${savedSession.title}` : `Reset recording name to ${savedSession.app}`);
  };
  dialog.addEventListener('close', onClose, { once: true });
  cancel.onclick = () => dialog.close();
  save.onclick = () => form.requestSubmit();
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.hasAttribute('disabled')) return;
    const attempt = renameGeneration;
    errorLine.hidden = true;
    input.disabled = true;
    save.setAttribute('disabled', '');
    save.setAttribute('loading', '');
    try {
      const body = await request(`/sessions/${encodeURIComponent(item.id)}/rename`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: input.value.trim() }),
      });
      if (attempt !== renameGeneration) return;
      savedSession = body.session;
      sessionsGeneration++;
      if (Array.isArray(sessions)) {
        sessions = sessions.map(entry => (entry.id === item.id ? body.session : entry));
      }
      if (viewSession?.id === item.id) {
        viewSession = { ...viewSession, ...body.session };
        updateDetailTitleInPlace(viewSession);
      }
      renderListPane();
      dialog.close();
    } catch (failure) {
      if (attempt !== renameGeneration) return;
      input.disabled = false;
      save.removeAttribute('disabled');
      save.removeAttribute('loading');
      errorLine.textContent = failure.message;
      errorLine.hidden = false;
      input.focus();
    }
  };
  dialog.show();
  input.focus();
  input.select();
  requestAnimationFrame(() => {
    if (dialog.open) {
      input.focus();
      input.select();
    }
  });
}

function openDeleteDialog(item, opener = null) {
  if (!item || item.state === 'recording' || item.state === 'call-stopped' || item.state === 'paused') return;
  const dialog = ensureDialog('feedback-delete-dialog', 'Delete recording?');
  const deletingCurrent = viewSession?.id === item.id;
  let deleted = false;
  dialog.innerHTML = `
    <p class="settings-hint"><strong>${esc(recordingTitle(item))}</strong> will be deleted permanently. This can’t be undone.</p>
    <p class="feedback-error" role="alert" data-feedback-delete-error hidden></p>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button class="danger" variant="ghost" size="compact" data-feedback-delete-confirm>Delete</orc-button>
      <orc-button variant="ghost" size="compact" autofocus data-feedback-delete-cancel>Cancel</orc-button>
    </div>`;
  const confirmBtn = dialog.querySelector('[data-feedback-delete-confirm]');
  const cancelBtn = dialog.querySelector('[data-feedback-delete-cancel]');
  const errorLine = dialog.querySelector('[data-feedback-delete-error]');
  dialog.addEventListener('close', () => {
    if (deleted) {
      if (deletingCurrent) {
        $('recordings-title')?.focus();
      } else if (allMode) {
        $('recordings-all-title')?.focus();
      } else {
        sessionRowLink(viewSession?.id)?.focus();
      }
      return;
    }
    const target = (opener?.isConnected && opener) || sessionRowLink(item.id);
    target?.focus();
  }, { once: true });
  cancelBtn.onclick = () => dialog.close();
  confirmBtn.onclick = async () => {
    if (confirmBtn.hasAttribute('disabled')) return;
    errorLine.hidden = true;
    confirmBtn.setAttribute('disabled', '');
    confirmBtn.setAttribute('loading', '');
    try {
      await request(`/sessions/${encodeURIComponent(item.id)}/delete`, { method: 'POST' });
      deleted = true;
      sessionsGeneration++;
      if (Array.isArray(sessions)) {
        sessions = sessions.filter(entry => entry.id !== item.id);
      }
      detailModes.delete(item.id);
      reviewStates.delete(item.id);
      askDrafts.delete(item.id);
      askThreads.delete(item.id);
      replayDrafts.delete(item.id);
      autoSummarizedIds.delete(item.id);
      clearMix(item.id);
      if (deletingCurrent) {
        viewSession = null;
        if (location.hash !== `#${VIEW_HASH}`) location.hash = VIEW_HASH;
        renderView();
      } else {
        renderListPane();
        renderEmptyDetailHintIfNeeded();
      }
      dialog.close();
      announce('Recording deleted');
      await loadSessions();
    } catch (failure) {
      confirmBtn.removeAttribute('disabled');
      confirmBtn.removeAttribute('loading');
      errorLine.textContent = failure.message;
      errorLine.hidden = false;
    }
  };
  dialog.show();
}

// Recordings list, call speaker labels & voice profiles, Review feedback, and Ask Orc.
function reconcileSessionsWithView(nextSessions) {
  if (!Array.isArray(nextSessions)) return nextSessions;
  if (!viewSession?.id) return nextSessions;
  const vKey = viewSession.wisprKey;
  const hasCanonical = nextSessions.some(entry => entry.id === viewSession.id);
  return nextSessions.map(entry => {
    if (entry.id === viewSession.id) {
      return {
        ...entry,
        ...(isWisprItem(viewSession) ? { wisprFetched: true } : {}),
      };
    }
    if (!hasCanonical && vKey && entry.wisprKey === vKey) {
      return {
        ...entry,
        id: viewSession.id,
        title: viewSession.title ?? entry.title,
        startedAt: viewSession.startedAt ?? entry.startedAt,
        endedAt: viewSession.endedAt ?? entry.endedAt,
        wisprKey: vKey,
        wisprFetched: true,
      };
    }
    return entry;
  });
}

function updateDetailTitleInPlace(item) {
  const detail = $('recordings-view')?.querySelector('[data-feedback-detail]');
  if (!detail || !item) return;
  const titleEl = detail.querySelector('#feedback-detail-title');
  if (titleEl) {
    const subtitle = isWisprItem(item) ? '' : (item.windowTitle || '');
    titleEl.innerHTML = `${esc(recordingTitle(item))}${subtitle ? ` <span class="feedback-window">${esc(subtitle)}</span>` : ''}`;
  }
  const moreBtn = detail.querySelector('[data-feedback-more]');
  if (moreBtn) {
    moreBtn.setAttribute('label', `More actions for ${recordingTitle(item)}`);
    moreBtn.dataset.sessionId = item.id;
  }
}

function applyLoadedSession(requestedId, loaded) {
  viewSession = loaded;
  if (!loaded || !Array.isArray(sessions)) return;
  const key = loaded.wisprKey || requestedId;
  let replaced = false;
  sessions = sessions.map(entry => {
    if (entry.id === requestedId || entry.id === loaded.id || (key && entry.wisprKey === key)) {
      replaced = true;
      return { ...entry, ...loaded, wisprFetched: isWisprItem(loaded) ? true : entry.wisprFetched };
    }
    return entry;
  });
  if (!replaced && loaded.id) {
    sessions = [loaded, ...sessions];
  }
}

function renderWisprHeader() {
  const section = $('recordings-view');
  if (!section) return;
  const slot = section.querySelector('[data-feedback-wispr-slot]');
  if (slot) {
    if (wispr.connected) {
      slot.innerHTML = `<span class="feedback-source-name">${WISPR_MARK_SVG}Wispr Flow<span class="feedback-wispr-dot" aria-hidden="true"></span><span class="sr-only">connected</span></span>
        <orc-icon-button variant="ghost" size="compact" label="Wispr Flow options" data-feedback-wispr="menu" aria-haspopup="menu" aria-expanded="false">${MORE_ICON}</orc-icon-button>`;
      const menuBtn = slot.querySelector('[data-feedback-wispr="menu"]');
      menuBtn.onpointerdown = () => { menuBtn.dataset.wasOpen = wisprMenu && !wisprMenu.hidden ? '1' : ''; };
      menuBtn.onclick = event => {
        const trigger = event.currentTarget;
        if (trigger.dataset.wasOpen) { trigger.dataset.wasOpen = ''; return; }
        openWisprMenu(trigger);
      };
    } else {
      const blocked = !wispr.canManage || !wispr.allowNetwork;
      const reason = !wispr.canManage
        ? 'Connect Wispr Flow from Orc on this computer.'
        : !wispr.allowNetwork ? 'Wispr Flow is unavailable in this preview.' : '';
      slot.innerHTML = `<span class="feedback-source-name">${WISPR_MARK_SVG}Wispr Flow</span>
        <button type="button" class="feedback-link" data-feedback-wispr="connect" aria-label="Connect Wispr Flow"${blocked || wisprBusy ? ' disabled' : ''}${reason ? ` title="${esc(reason)}"` : ''}>${wisprBusy ? 'Connecting…' : 'Connect'}</button>`;
      slot.querySelector('[data-feedback-wispr="connect"]').onclick = () => connectWispr();
    }
  }
  const hiddenBtn = section.querySelector('[data-feedback-show-hidden]');
  if (hiddenBtn) {
    const count = Number(wispr.hiddenCount || 0);
    hiddenBtn.hidden = count <= 0;
    hiddenBtn.textContent = `Show hidden (${count})`;
  }
  const noticeLine = section.querySelector('[data-feedback-wispr-error]');
  if (noticeLine) {
    const message = wisprError || (wispr.notice && !wispr.notice.ok ? wispr.notice.text : '') || wispr.error || '';
    noticeLine.textContent = message;
    noticeLine.hidden = !message;
  }
}

// The head says how recording starts here: the window shortcut and Record a
// call need the desktop app, and a voice note needs a microphone.
function renderHead() {
  const section = $('recordings-view');
  if (!section) return;
  const hint = section.querySelector('[data-feedback-shortcut-hint]');
  if (hint && replay?.saving) {
    hint.textContent = 'Saving replay…';
  } else if (hint && replay?.enabled) {
    hint.innerHTML = replayKeys() && !replay.shortcutError
      ? `<span class="feedback-keys">${keysHtml(replayKeys())}</span> saves a replay in a chosen app.`
      : 'Use the command palette to save a replay of a chosen app.';
  } else if (hint) {
    const keys = shortcutText();
    hint.innerHTML = bridge()
      ? keys
        ? `<span class="feedback-keys">${keysHtml(keys)}</span> in the app you are testing records its window.`
        : 'Set a shortcut in Set up to record the window of the app you are testing.'
      : canRecordVoice()
        ? 'Talk through what you are testing. Window and call recording need Orc for Windows or Mac.'
        : 'Window and call recording need Orc for Windows or Mac.';
  }
  const call = section.querySelector('[data-feedback-call]');
  if (call) call.hidden = !bridge();
  const replayButton = section.querySelector('[data-feedback-view-replay]');
  replayButton.hidden = !replay;
  replayButton.querySelector('span').textContent = replay?.enabled ? 'Replay on' : 'Instant replay';
  replayButton.title = replay?.enabled ? `Instant replay: ${replay.apps.map(app => app.name).join(', ')}` : '';
  const voiceButton = section.querySelector('[data-feedback-voice-new]');
  if (voiceButton) {
    voiceButton.hidden = !canRecordVoice();
    voiceButton.toggleAttribute('disabled', Boolean(voice || voiceBusy));
  }
}

async function connectWispr() {
  if (wisprBusy || wispr.connected) return;
  wisprBusy = true;
  wisprError = '';
  renderWisprHeader();
  const token = ++wisprWatchToken;
  try {
    const body = await request('/wispr/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (body?.wispr) wispr = { ...wispr, ...body.wispr };
    announce('Finish signing in to Wispr Flow in your browser.');
    if (typeof body?.url === 'string') openSignIn(body.url);
    watchSignIn(async () => {
      try {
        const res = await request('/wispr');
        if (res?.wispr) wispr = { ...wispr, ...res.wispr };
        if (wispr.connected) {
          wisprAuthGeneration++;
          wisprAutoRefreshFailed = false;
          wisprError = '';
          announce('Connected to Wispr Flow.');
          if (viewSession && isAnalyzableRecording(viewSession)) {
            checkWisprMatch(viewSession.id, { force: true });
          }
          await loadSessions();
          return true;
        }
        if (wispr.notice && !wispr.notice.ok) {
          renderWisprHeader();
          return true;
        }
      } catch { /* keep polling */ }
      return false;
    }, () => wisprWatchToken === token && !wispr.connected);
  } catch (failure) {
    wisprError = failure.message;
    showToast(failure.message);
  } finally {
    wisprBusy = false;
    renderWisprHeader();
  }
}

function maybeAutoRefreshWispr(wisprState) {
  if (!viewActive) return;
  if (!wisprState?.syncDue || !wisprState.connected || !wisprState.allowNetwork) return;
  if (wisprState.syncing || wisprBusy || wisprAutoRefreshPromise || wisprAutoRefreshFailed) return;
  const authGen = wisprAuthGeneration;
  const startSessionsGen = sessionsGeneration;
  wispr = { ...wispr, syncing: true };
  renderWisprHeader();
  const promise = request('/wispr/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ force: false }),
  }).then(body => {
    if (authGen !== wisprAuthGeneration) return;
    if (body?.wispr) {
      wispr = { ...wispr, ...body.wispr };
    } else {
      wispr = { ...wispr, syncing: false };
    }
    if (body?.wispr?.error) {
      wisprAutoRefreshFailed = true;
    } else {
      wisprAutoRefreshFailed = false;
    }
    if (viewActive && startSessionsGen === sessionsGeneration && Array.isArray(body?.sessions)) {
      sessions = reconcileSessionsWithView(body.sessions);
      renderListPane();
      renderEmptyDetailHintIfNeeded();
    } else if (viewActive) {
      renderWisprHeader();
    }
  }).catch(failure => {
    if (authGen !== wisprAuthGeneration) return;
    wisprAutoRefreshFailed = true;
    wispr = { ...wispr, syncing: false };
    wisprError = failure.message;
    if (viewActive) renderWisprHeader();
  }).finally(() => {
    if (wisprAutoRefreshPromise === promise) wisprAutoRefreshPromise = null;
  });
  wisprAutoRefreshPromise = promise;
}

async function refreshWisprNow() {
  if (wisprBusy || !wispr.connected) return;
  wisprBusy = true;
  wisprError = '';
  renderWisprHeader();
  const authGen = wisprAuthGeneration;
  try {
    const body = await request('/wispr/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (authGen !== wisprAuthGeneration) return;
    sessionsGeneration++;
    wisprAutoRefreshFailed = false;
    if (body?.wispr) wispr = { ...wispr, ...body.wispr };
    if (Array.isArray(body?.sessions)) sessions = reconcileSessionsWithView(body.sessions);
    announce('Wispr Flow synced');
    renderListPane();
    renderEmptyDetailHintIfNeeded();
  } catch (failure) {
    if (authGen !== wisprAuthGeneration) return;
    wisprError = failure.message;
    showToast(failure.message);
    renderWisprHeader();
  } finally {
    wisprBusy = false;
    renderWisprHeader();
  }
}

async function disconnectWispr() {
  if (wisprBusy || !wispr.connected) return;
  wisprBusy = true;
  wisprError = '';
  renderWisprHeader();
  try {
    const body = await request('/wispr/disconnect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    wisprAuthGeneration++;
    sessionsGeneration++;
    wisprAutoRefreshPromise = null;
    wisprAutoRefreshFailed = false;
    if (body?.wispr) wispr = { ...wispr, ...body.wispr };
    if (Array.isArray(body?.sessions)) sessions = reconcileSessionsWithView(body.sessions);
    const closingCurrent = isWisprItem(viewSession);
    if (closingCurrent) {
      viewSession = null;
      if (location.hash.startsWith(`#${VIEW_HASH}/`)) location.hash = VIEW_HASH;
    }
    announce('Disconnected from Wispr Flow');
    if (closingCurrent) renderView();
    else {
      renderListPane();
      renderEmptyDetailHintIfNeeded();
    }
  } catch (failure) {
    showToast(failure.message);
  } finally {
    wisprBusy = false;
    renderWisprHeader();
  }
}

async function hideWisprItem(item) {
  const key = item?.wisprKey || item?.id;
  if (!key) return;
  try {
    const body = await request('/wispr/hide', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, hidden: true }),
    });
    sessionsGeneration++;
    if (body?.wispr) wispr = { ...wispr, ...body.wispr };
    if (Array.isArray(body?.sessions)) sessions = reconcileSessionsWithView(body.sessions);
    const closingCurrent = Boolean(viewSession && (viewSession.id === item.id || viewSession.wisprKey === key));
    if (closingCurrent) {
      viewSession = null;
      if (location.hash !== `#${VIEW_HASH}`) location.hash = VIEW_HASH;
    }
    announce(`Hidden ${recordingTitle(item)}`);
    if (closingCurrent) renderView();
    else {
      renderListPane();
      renderEmptyDetailHintIfNeeded();
    }
  } catch (failure) {
    showToast(failure.message);
  }
}

async function openHiddenWisprDialog(opener = null) {
  const dialog = ensureDialog('feedback-hidden-dialog', 'Hidden Wispr Flow items');
  let items = [];
  let errorText = '';
  const paint = () => {
    dialog.innerHTML = `
      <p class="settings-hint">Hidden items stay in Wispr Flow and only leave your Recordings list.</p>
      ${errorText ? `<p class="feedback-error" role="alert">${esc(errorText)}</p>` : ''}
      ${items.length ? `<ul class="feedback-hidden-list">${items.map(row => {
        const started = Date.parse(row.startedAt || '');
        const when = Number.isFinite(started) ? new Date(started).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
        const kind = row.kind === 'note' ? 'Wispr note' : 'Wispr meeting';
        return `<li class="feedback-hidden-row">
          <div class="feedback-hidden-meta">
            <span class="feedback-hidden-title">${esc(row.title || 'Wispr Flow item')}</span>
            <span class="feedback-session-meta">${esc([when, kind].filter(Boolean).join(' · '))}</span>
          </div>
          <orc-button variant="secondary" size="compact" data-wispr-restore="${esc(row.key)}">Restore</orc-button>
        </li>`;
      }).join('')}</ul>` : '<p class="settings-hint">No hidden Wispr Flow items.</p>'}
      <div slot="footer" class="feedback-dialog-actions">
        ${items.length ? '<orc-button variant="ghost" size="compact" data-wispr-restore-all>Restore all</orc-button>' : ''}
        <orc-button variant="primary" size="compact" data-wispr-hidden-close>Done</orc-button>
      </div>`;
    dialog.querySelector('[data-wispr-hidden-close]').onclick = () => dialog.close();
    dialog.querySelector('[data-wispr-restore-all]')?.addEventListener('click', async () => {
      try {
        const body = await request('/wispr/hide', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ restoreAll: true }),
        });
        sessionsGeneration++;
        if (body?.wispr) wispr = { ...wispr, ...body.wispr };
        if (Array.isArray(body?.sessions)) sessions = reconcileSessionsWithView(body.sessions);
        items = body?.hiddenItems || [];
        announce('Restored all hidden Wispr Flow items');
        renderListPane();
        renderEmptyDetailHintIfNeeded();
        dialog.close();
      } catch (failure) {
        errorText = failure.message;
        paint();
      }
    });
    dialog.querySelectorAll('[data-wispr-restore]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const key = btn.dataset.wisprRestore;
        try {
          const body = await request('/wispr/hide', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, hidden: false }),
          });
          sessionsGeneration++;
          if (body?.wispr) wispr = { ...wispr, ...body.wispr };
          if (Array.isArray(body?.sessions)) sessions = reconcileSessionsWithView(body.sessions);
          items = body?.hiddenItems || items.filter(row => row.key !== key);
          announce('Item restored');
          renderListPane();
          renderEmptyDetailHintIfNeeded();
          paint();
        } catch (failure) {
          errorText = failure.message;
          paint();
        }
      });
    });
  };
  dialog.addEventListener('close', () => {
    if (opener?.isConnected) opener.focus();
  }, { once: true });
  paint();
  dialog.show();
  try {
    const res = await request('/wispr/hidden');
    if (res?.wispr) wispr = { ...wispr, ...res.wispr };
    items = Array.isArray(res?.items) ? res.items : [];
  } catch (failure) {
    errorText = failure.message;
  }
  if (dialog.open) paint();
}

function closeWisprMenu({ refocus = false } = {}) {
  if (!wisprMenu || wisprMenu.hidden) return;
  hideContextMenu(wisprMenu);
  const trigger = $('recordings-view')?.querySelector('[data-feedback-wispr="menu"]');
  trigger?.setAttribute('aria-expanded', 'false');
  if (refocus) trigger?.focus();
}

function ensureWisprMenu() {
  if (wisprMenu) return wisprMenu;
  wisprMenu = document.createElement('div');
  wisprMenu.id = 'feedback-wispr-menu';
  wisprMenu.className = 'orc-menu';
  wisprMenu.setAttribute('role', 'menu');
  wisprMenu.setAttribute('popover', 'manual');
  wisprMenu.hidden = true;
  document.body.append(wisprMenu);
  wisprMenu.addEventListener('click', event => {
    const button = event.target.closest('[data-key]');
    if (!button || button.getAttribute('aria-disabled') === 'true') return;
    const key = button.dataset.key;
    const trigger = $('recordings-view')?.querySelector('[data-feedback-wispr="menu"]');
    closeWisprMenu({ refocus: key !== 'hidden' });
    if (key === 'refresh') refreshWisprNow();
    else if (key === 'hidden') openHiddenWisprDialog(trigger);
    else if (key === 'disconnect') disconnectWispr();
  });
  bindContextMenu(wisprMenu, closeWisprMenu, { signal: sessionMenuSignal || undefined });
  return wisprMenu;
}

function openWisprMenu(button) {
  const menu = ensureWisprMenu();
  const count = Number(wispr.hiddenCount || 0);
  const syncedAt = Date.parse(wispr.lastSyncAt || '');
  const syncSub = wisprBusy || wispr.syncing ? 'Refreshing…'
    : Number.isFinite(syncedAt) ? `Last synced ${new Date(syncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
    : 'Sync titles now';
  const entries = [
    { key: 'refresh', label: 'Refresh now', sub: syncSub, disabled: wisprBusy || !wispr.allowNetwork },
    { key: 'hidden', label: `Show hidden (${count})`, disabled: count <= 0 },
    { separator: true },
    { key: 'disconnect', label: 'Disconnect Wispr Flow', danger: true, disabled: !wispr.canManage || wisprBusy },
  ];
  menu.setAttribute('aria-label', 'Wispr Flow options');
  menu.innerHTML = entries.map(entry => (entry.separator
    ? '<div role="separator"></div>'
    : `<button type="button" role="menuitem" data-key="${entry.key}" tabindex="-1"${entry.danger ? ' class="is-danger"' : ''}${entry.disabled ? ' aria-disabled="true"' : ''}>
        <span class="run-menu-label">${esc(entry.label)}</span>${entry.sub ? `<span class="run-menu-sub">${esc(entry.sub)}</span>` : ''}
      </button>`)).join('');
  button.setAttribute('aria-expanded', 'true');
  const rect = button.getBoundingClientRect();
  placeContextMenu(menu, button, rect.left, rect.bottom + 4);
}

function kindIcon(item) {
  if (isWisprItem(item)) return WISPR_MARK_SVG;
  if (item.kind === 'replay') return REPLAY_ICON;
  if (item.kind === 'call') return CALL_ICON;
  if (item.kind === 'voice' || item.origin === 'browser') return MIC_ICON;
  return WINDOW_ICON;
}

function kindName(item) {
  if (isWisprItem(item)) return wisprKindLabel(item);
  if (item.kind === 'replay') return 'Replay';
  if (item.kind === 'call') return 'Call';
  if (item.kind === 'voice' || item.origin === 'browser') return 'Voice note';
  return 'Window';
}

function sessionRowHtml(item) {
  const started = Date.parse(item.startedAt || '');
  const when = Number.isFinite(started) ? new Date(started).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Unknown time';
  const isWispr = isWisprItem(item);
  const length = !isWispr && item.endedAt && item.startedAt ? clock(activeSeconds(item)) : '';
  const state = item.state === 'recording' ? 'Recording'
    : item.state === 'paused' ? 'Paused'
    : item.state === 'call-stopped' ? 'Call audio off'
    : item.state === 'interrupted' ? 'Cut short' : '';
  const runs = item.runs?.total
    ? [`${item.runs.started} of ${item.runs.total} run${item.runs.total === 1 ? '' : 's'} started`,
       item.runs.queued ? `${item.runs.queued} queued` : ''].filter(Boolean).join(' · ')
    : '';
  const kindTag = isWispr ? wisprKindLabel(item) : '';
  const plain = [when, kindTag || length].filter(Boolean).map(esc);
  const status = state
    ? `<span class="${state === 'Recording' ? 'feedback-live' : 'feedback-warn'}">${esc(state)}</span>`
    : runs ? esc(runs) : '';
  const title = recordingTitle(item);
  const isCurrent = isCurrentItem(item);
  return `<li><a class="feedback-session-link${isCurrent ? ' is-current' : ''}" data-session-id="${esc(item.id)}" href="#${VIEW_HASH}/${esc(item.id)}"${isCurrent ? ' aria-current="page"' : ''}>
    <span class="feedback-session-kind" title="${esc(kindName(item))}">${kindIcon(item)}<span class="sr-only">${esc(kindName(item))}: </span></span>
    <span class="feedback-session-app" title="${esc(title)}">${esc(title)}</span>
    <span class="feedback-session-meta">${[...plain, status].filter(Boolean).join(' · ')}</span>
  </a></li>`;
}

function dayLabel(time) {
  if (!Number.isFinite(time)) return 'Unknown date';
  const day = new Date(time);
  const today = new Date();
  const start = date => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((start(today) - start(day)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return day.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(day.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
}

function isCurrentItem(item) {
  return Boolean(viewSession && (viewSession.id === item.id || (item.wisprKey && viewSession.wisprKey === item.wisprKey)));
}

function dayGroupsHtml(items, { idPrefix, level }) {
  const days = [];
  for (const item of items) {
    const label = dayLabel(Date.parse(item.startedAt || ''));
    if (days.at(-1)?.label !== label) days.push({ label, items: [] });
    days.at(-1).items.push(item);
  }
  return days.map((day, i) => `<h${level} class="feedback-day" id="${idPrefix}-${i}">${esc(day.label)}</h${level}>
    <ol aria-labelledby="${idPrefix}-${i}">${day.items.map(sessionRowHtml).join('')}</ol>`).join('');
}

const allHash = filter => `#${VIEW_HASH}/${ALL_ROUTE}${filter === 'all' ? '' : `/${filter}`}`;

// One section of the list: its newest few, plus the open recording so it
// never drops out of view, and a way to the rest on the All page.
function listSectionHtml({ key, title, items, seeAll, empty }) {
  const shown = items.slice(0, TOP_COUNT);
  const current = items.find(item => !shown.includes(item) && isCurrentItem(item));
  if (current) shown.push(current);
  const more = items.length > shown.length;
  return `<section class="feedback-section" aria-labelledby="feedback-section-${key}">
    <div class="feedback-section-head"><h2 id="feedback-section-${key}">${esc(title)}</h2>${more ? `<span class="feedback-section-count">${shown.length} of ${items.length}</span>` : ''}</div>
    ${items.length ? dayGroupsHtml(shown, { idPrefix: `feedback-day-${key}`, level: 3 }) : `<p class="settings-hint feedback-list-empty">${esc(empty)}</p>`}
    ${more ? `<a class="feedback-see-all" href="${allHash(key)}">${esc(seeAll(items.length))}</a>` : ''}
  </section>`;
}

// Recordings made in Orc come first; Wispr Flow's meetings and notes after.
function sessionListHtml(list) {
  if (list === null) return '<p class="settings-hint is-waiting">Loading…</p>';
  if (!list.length) return '<p class="settings-hint feedback-list-empty">No recordings yet.</p>';
  const fromWispr = list.filter(isWisprItem);
  return listSectionHtml({
    key: 'yours', title: 'Your recordings', items: list.filter(item => !isWisprItem(item)),
    seeAll: n => `See all ${n} recordings`, empty: 'No recordings yet.',
  }) + (fromWispr.length ? listSectionHtml({
    key: 'wispr', title: 'From Wispr Flow', items: fromWispr,
    seeAll: n => `See all ${n} from Wispr Flow`, empty: '',
  }) : '');
}

function allMatches(item, filter) {
  if (filter === 'yours' && isWisprItem(item)) return false;
  if (filter === 'wispr' && !isWisprItem(item)) return false;
  const query = allQuery.trim().toLocaleLowerCase();
  return !query || recordingTitle(item).toLocaleLowerCase().includes(query);
}

// The All recordings page: its head is built once so typing in the search
// keeps focus; only the tab counts and the list change.
function renderAll() {
  const page = $('recordings-view')?.querySelector('[data-feedback-all]');
  if (!page) return;
  const list = sessions || [];
  for (const tab of page.querySelectorAll('[data-feedback-all-filter]')) {
    const id = tab.dataset.feedbackAllFilter;
    const current = id === allFilter;
    tab.classList.toggle('is-current', current);
    tab.setAttribute('aria-selected', String(current));
    tab.tabIndex = current ? 0 : -1;
    tab.querySelector('.feedback-tab-count').textContent = String(list.filter(item => allMatches(item, id)).length);
  }
  const listEl = page.querySelector('[data-feedback-all-list]');
  const prevListScroll = listEl.scrollTop;
  const section = $('recordings-view');
  const prevSectionScroll = section ? section.scrollTop : 0;
  const activeEl = document.activeElement;
  const focusedSessionId = listEl.contains(activeEl) && activeEl.classList?.contains('feedback-session-link')
    ? activeEl.dataset.sessionId
    : null;
  listEl.setAttribute('aria-labelledby', `feedback-all-tab-${allFilter}`);
  const shown = list.filter(item => allMatches(item, allFilter));
  listEl.innerHTML = sessions === null
    ? '<p class="settings-hint is-waiting">Loading…</p>'
    : shown.length ? dayGroupsHtml(shown, { idPrefix: 'feedback-all-day', level: 2 })
      : `<p class="settings-hint feedback-list-empty">${allQuery.trim() ? 'No recordings match that search.' : 'No recordings yet.'}</p>`;
  listEl.scrollTop = prevListScroll;
  if (section) section.scrollTop = prevSectionScroll;
  if (focusedSessionId) {
    listEl.querySelector(`.feedback-session-link[data-session-id="${CSS.escape(focusedSessionId)}"]`)?.focus({ preventScroll: true });
  }
}

function pickAllFilter(filter, { focus = false } = {}) {
  allFilter = ALL_FILTERS.some(entry => entry.id === filter) ? filter : 'all';
  history.replaceState(null, '', allHash(allFilter));
  renderAll();
  if (focus) $('recordings-view')?.querySelector(`[data-feedback-all-filter="${allFilter}"]`)?.focus();
}

function allPageHtml() {
  return `<div class="feedback-all-head">
      <div><a class="feedback-all-back" href="#${VIEW_HASH}">‹ Recordings</a>
        <h1 id="recordings-all-title" tabindex="-1">All recordings</h1></div>
      <div class="feedback-all-tools">
        <div class="feedback-all-tabs" role="tablist" aria-label="Show">
          ${ALL_FILTERS.map(entry => `<button type="button" role="tab" class="feedback-tab" aria-controls="feedback-all-list" data-feedback-all-filter="${entry.id}" id="feedback-all-tab-${entry.id}">${esc(entry.label)} <span class="feedback-tab-count"></span></button>`).join('')}
        </div>
        <input type="search" class="feedback-text-input feedback-all-search" placeholder="Search titles…" aria-label="Search recordings by title" data-feedback-all-search>
      </div>
    </div>
    <div class="feedback-sessions feedback-all-list" id="feedback-all-list" role="tabpanel" data-feedback-all-list></div>`;
}

function wireAllPage(page) {
  const tabs = [...page.querySelectorAll('[data-feedback-all-filter]')];
  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => pickAllFilter(tab.dataset.feedbackAllFilter));
    tab.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      pickAllFilter(tabs[(index + step + tabs.length) % tabs.length].dataset.feedbackAllFilter, { focus: true });
    });
  });
  page.querySelector('[data-feedback-all-search]').addEventListener('input', event => {
    allQuery = event.target.value;
    renderAll();
  });
}

function rememberedVoicesHtml() {
  if (!voices.length) return '';
  return `
    <section class="feedback-remembered" aria-label="Remembered voices">
      <h3>Remembered on this computer</h3>
      <ul class="feedback-remembered-list">
        ${voices.map(v => `<li><span>${esc(v.label)}</span><button type="button" class="settings-btn-inline" data-feedback-forget="${esc(v.id)}">Forget ${esc(v.label)}</button></li>`).join('')}
      </ul>
      <p class="settings-hint">Forget removes the voice profile and keeps past transcripts intact.</p>
    </section>`;
}

function speakerEditorHtml(item) {
  if (!editingSpeakerKey || item.kind !== 'call') return '';
  const speakers = item.speakers || {};
  const info = speakers[editingSpeakerKey];
  const numbered = /^speaker-(\d+)$/.test(editingSpeakerKey)
    ? `Speaker ${editingSpeakerKey.match(/^speaker-(\d+)$/)[1]}`
    : (editingSpeakerKey === 'you' ? 'You' : editingSpeakerKey);
  const label = speakerDisplayName(editingSpeakerKey, speakers);
  const isCustom = info ? info.source === 'manual' || info.label !== numbered : label !== numbered;
  return `
    <section class="feedback-speaker-panel" data-feedback-speaker-panel>
      <div class="feedback-speaker-panel-head">
        <h4>Label ${esc(numbered)} for this call</h4>
        <button type="button" class="settings-btn-inline" data-feedback-speaker-close>Done</button>
      </div>
      <div class="feedback-line-editor-row">
        <button type="button" class="settings-btn-inline" data-feedback-speaker-numbered>Use ${esc(numbered)}</button>
        <input type="text" class="feedback-text-input" data-feedback-speaker-input value="${esc(isCustom ? label : '')}" placeholder="Guest A" maxlength="80" aria-label="Speaker name">
        <orc-button variant="secondary" size="compact" data-feedback-speaker-save>Save label</orc-button>
      </div>
      ${editingSpeakerKey !== 'you' ? `
        <label class="feedback-source">
          <input type="checkbox" data-feedback-speaker-consent ${info?.voiceConsent ? 'checked' : ''}>
          <span>
            <span class="feedback-source-name">${esc(isCustom ? label : numbered)} agrees to save a voice profile on this computer.</span>
            <span class="feedback-source-detail">Optional. Orc can then recognise this voice on future calls.</span>
          </span>
        </label>` : ''}
    </section>`;
}

function lineSpeakerOptions(item, currentSpeaker) {
  const speakers = item.speakers || {};
  const keys = new Set(['speaker-1', 'speaker-2', ...Object.keys(speakers), 'you', 'unclear']);
  if (currentSpeaker) keys.add(currentSpeaker);
  return [...keys].map(key => {
    const label = speakerDisplayName(key, speakers);
    return `<option value="${esc(key)}"${key === currentSpeaker ? ' selected' : ''}>${esc(label)}</option>`;
  }).join('');
}

function currentDetailMode(item) {
  if (!item) return 'transcript';
  const explicit = detailModes.get(item.id);
  if (explicit) return explicit;
  if (item.kind === 'replay') return 'transcript';
  if (summarizingId === item.id || item.review?.state === 'ready' || item.review?.state === 'error') return 'review';
  if (isAnalyzableRecording(item) && !isActiveRecording(item)) return 'review';
  return 'transcript';
}

function mediaTagHtml(item) {
  if (item.hasVideo) {
    const mix = item.hasSeparateAudio ? audioMixHtml(item.id, API) : '';
    return `<video class="feedback-video" controls preload="metadata" playsinline src="${API}/sessions/${esc(item.id)}/recording.mov"></video>
       ${mix}
       <img class="feedback-still" alt="" hidden>`;
  }
  if (item.hasAudio) {
    return `<audio class="feedback-audio" controls preload="metadata" src="${API}/sessions/${esc(item.id)}/call-audio"></audio>`;
  }
  if (item.hasVoice) {
    return `<audio class="feedback-audio" controls preload="metadata" src="${API}/sessions/${esc(item.id)}/voice"></audio>`;
  }
  return `<p class="settings-hint">${item.origin === 'browser' ? 'This recording has no audio.' : item.kind === 'call' ? 'This call has no saved audio.' : 'This recording has no video.'}</p>`;
}

function tabsHtml(item, mode) {
  const count = suggestionCount(item.review);
  const firstLabel = isAnalyzableRecording(item) && item.review?.state !== 'ready'
    ? 'Analyze feedback'
    : 'Suggested runs';
  const tab = (id, label, extra = '') => `<button type="button" role="tab" id="feedback-tab-${id}" class="feedback-tab${mode === id ? ' is-current' : ''}"
      aria-selected="${mode === id}" aria-controls="feedback-pane" tabindex="${mode === id ? 0 : -1}" data-feedback-mode="${id}">${label}${extra}</button>`;
  const reviewTab = tab('review', firstLabel, count ? ` <span class="feedback-tab-count">${count}</span>` : '');
  return `<div class="feedback-tabs" role="tablist" aria-label="Recording view">
    ${item.kind === 'replay' ? tab('transcript', 'Replay') + reviewTab : reviewTab + tab('transcript', 'Transcript')}
  </div>`;
}

function askHtml(item, lines, hasComputerLines = false) {
  const thread = askThreads.get(item.id) || [];
  const noun = lines.length === 1 ? 'line' : 'lines';
  const lineScope = hasComputerLines ? `your ${lines.length} ${noun}` : `the ${lines.length} ${noun} shown`;
  const chosenModel = settings?.askModel || options.askModels[0]?.id || 'claude-sonnet-5-5';
  const draft = askDrafts.get(item.id) || '';
  const isCall = item.kind === 'call';
  const askAgreed = !isCall || Boolean(item.consent?.askAgreed);
  const isReplay = item.kind === 'replay';
  const disclosure = isReplay ? 'Shares this frame, your question, comments and recent chat with the model. No runs start.'
    : `Shares only your question and ${lineScope}. Answers never create tasks.`;
  return `
    <section class="feedback-chat" aria-label="Ask Orc">
      ${thread.map((entry, index) => `
        <div class="feedback-qa-thread">
          <p class="feedback-qa-q">${esc(entry.question)}</p>
          <div class="feedback-qa-a"><p>${esc(entry.answer)}</p><p class="feedback-qa-attr">Answered by ${esc(entry.modelLabel)}${isReplay
            ? ` · <button type="button" class="feedback-link" data-replay-use="${index}">Use as comment at ${replayStamp(entry.at)}</button>` : ''}</p></div>
        </div>`).join('')}
      <form class="feedback-composer feedback-ask-form" data-feedback-ask-form>
        <textarea name="question" rows="1" placeholder="${isReplay ? 'Ask about this frame…' : 'Ask about this recording…'}" aria-label="Question about this recording">${esc(draft)}</textarea>
        ${isCall ? `
          <label class="feedback-source feedback-ask-consent">
            <input type="checkbox" data-feedback-ask-consent ${askAgreed ? 'checked' : ''}>
            <span>Everyone agrees to share these lines with the selected model.</span>
          </label>` : ''}
        <p class="feedback-error" role="alert" data-feedback-ask-error${askError ? '' : ' hidden'}>${esc(askError)}</p>
        <div class="feedback-composer-foot">
          <orc-select size="compact" name="askModel" aria-label="Model for Ask Orc">${askModelOptionsHtml(chosenModel)}</orc-select>
          <span class="feedback-composer-hint">${disclosure}</span>
          <orc-button variant="primary" size="compact" type="submit" data-feedback-ask-submit${(!isReplay && !lines.length) || asking || !askAgreed ? ' disabled' : ''}>${asking ? 'Asking…' : isReplay ? 'Ask with frame' : 'Ask'}</orc-button>
        </div>
      </form>
    </section>`;
}

function transcriptPaneHtml(item) {
  const lines = item.transcript || [];
  if (item.kind === 'replay') return replayPaneHtml(item, `${API}/sessions/${esc(item.id)}/recording.mp4`, askHtml(item, lines));
  const isCall = item.kind === 'call';
  const isWispr = isWisprItem(item);
  const splitSources = isSplitSourceWindow(item);
  const askLines = lines.filter(line => !isComputerLine(line));
  const playable = !isWispr && (item.hasVideo || item.hasVoice || item.hasAudio);
  const speakers = item.speakers || {};
  return `
    ${isWispr ? '' : `<div class="feedback-player">${mediaTagHtml(item)}</div>`}
    ${speakerEditorHtml(item)}
    ${lines.length ? `<ol class="feedback-lines${splitSources ? ' is-split-sources' : ''}" aria-label="Transcript">${lines.map(line => {
      const label = speakerDisplayName(line.speaker, speakers, line.speakerLabel);
      const isComputer = splitSources && isComputerLine(line);
      const isUnclear = splitSources && !isComputer && line.speaker === 'unclear';
      const hasWisprSpeaker = isWispr && item.kind === 'wispr-meeting' && (line.speakerLabel || speakers[line.speaker]?.label);
      const tag = line.matchStatus === 'matched' ? '<span class="feedback-speaker-tag">Voice match</span>'
        : line.matchStatus === 'uncertain' ? '<span class="feedback-speaker-tag">Uncertain</span>' : '';
      const edited = line.edited ? '<span class="feedback-speaker-tag">Edited</span>' : '';
      const isEditingLine = editingLineId === line.id;
      const showActions = playable || isCall;
      const rowClasses = ['feedback-line'];
      if (splitSources) rowClasses.push('has-source');
      if (splitSources && showActions) rowClasses.push('has-actions');
      if (isComputer) rowClasses.push('is-computer');
      if (isUnclear) rowClasses.push('is-unclear');
      return `
      <li class="${rowClasses.join(' ')}" data-id="${esc(line.id)}" data-speaker="${esc(line.speaker || 'you')}"${line.channel ? ` data-channel="${esc(line.channel)}"` : ''} data-start="${line.start}" data-end="${line.end}">
        <span class="feedback-time">${clock(line.start)}</span>
        ${splitSources ? `<span class="feedback-source">${esc(windowSourceLabel(line))}</span>` : ''}
        <div class="feedback-said-wrap">
          ${isCall ? `<div class="feedback-speaker-bar">
            <button type="button" class="feedback-speaker-btn" data-feedback-speaker-pick="${esc(line.speaker || 'speaker-1')}">${esc(label)} ▾</button>
            ${tag}${edited}
          </div>` : hasWisprSpeaker ? `<div class="feedback-speaker-bar"><span class="feedback-wispr-speaker">${esc(label)}</span></div>` : ''}
          <span class="feedback-said">${esc(line.text)}</span>
          ${isEditingLine ? `
            <div class="feedback-line-editor" data-feedback-line-editor>
              <div class="feedback-line-editor-row">
                <input type="text" class="feedback-text-input" data-feedback-line-text value="${esc(line.text)}" aria-label="Edit transcript line">
                ${isCall ? `<orc-select size="compact" aria-label="Speaker" data-feedback-line-speaker>${lineSpeakerOptions(item, line.speaker)}</orc-select>` : ''}
              </div>
              <div class="feedback-line-editor-row">
                <orc-button variant="primary" size="compact" data-feedback-line-save>Save</orc-button>
                <orc-button variant="ghost" size="compact" data-feedback-line-cancel>Cancel</orc-button>
              </div>
            </div>` : ''}
        </div>
        ${showActions ? `<span class="feedback-line-actions">
          ${playable ? `<button type="button" class="settings-btn-inline" data-feedback-clip aria-label="Play the clip at ${clock(line.start)}">Clip</button>` : ''}
          ${item.hasVideo ? `<button type="button" class="settings-btn-inline" data-feedback-still aria-label="Show the screenshot at ${clock(line.start)}">Screenshot</button>` : ''}
          ${isCall ? `<button type="button" class="settings-btn-inline" data-feedback-edit-line aria-label="Edit line at ${clock(line.start)}">Edit</button>` : ''}
        </span>` : ''}
      </li>`;
    }).join('')}</ol>`
    : `<p class="settings-hint">${isWispr || item.sources?.mic || isCall ? 'Nothing was transcribed.' : 'The microphone was off, so there is no transcript.'}</p>`}
    ${isCall ? rememberedVoicesHtml() : ''}
    ${askLines.length ? askHtml(item, askLines, askLines.length < lines.length) : ''}`;
}

function projectOptionsHtml(chosen) {
  const list = options.projects || [];
  const hasChosen = Boolean(chosen) && list.some(p => p.path === chosen);
  const head = `<option value=""${!hasChosen ? ' selected' : ''}>Choose project…</option>`;
  return head + list.map(proj => `<option value="${esc(proj.path)}"${proj.path === chosen ? ' selected' : ''}>${esc(proj.name)}</option>`).join('');
}

function analyzePaneHtml(item) {
  const active = isActiveRecording(item);
  const speechLines = usableSpeechLines(item);
  const hasSpeech = speechLines.length > 0;
  const disabled = active || !hasSpeech;
  const choice = analysisChoiceFor(item);
  const transcriptStatus = active
    ? 'Waiting for recording to stop'
    : hasSpeech
      ? 'Ready on this computer'
      : !item.sources?.mic
        ? 'Unavailable — microphone was off'
        : 'No usable speech found';
  const isError = item.review?.state === 'error';
  const buttonLabel = isError ? 'Try again' : 'Analyze feedback';
  return `<div class="feedback-analyze" data-feedback-analyze>
    <dl class="feedback-analyze-status">
      ${item.kind === 'replay' ? `<dt>Replay comments</dt><dd>${speechLines.length}</dd>` : `<dt>Transcript</dt>
      <dd data-feedback-transcript-status>${esc(transcriptStatus)}</dd>
      <dt>Wispr Flow</dt>
      <dd data-feedback-wispr-match>${wisprMatchStatusHtml(item)}</dd>`}
    </dl>
    ${isError ? `<p class="feedback-error" role="alert">${esc(item.review.error || 'Could not analyze this recording.')}</p>` : ''}
    <div class="feedback-analyze-choices">
      <label class="feedback-analyze-field">
        <span>Model</span>
        <orc-select size="compact" data-feedback-analysis-model aria-label="Analysis model"${disabled ? ' disabled' : ''}>${askModelOptionsHtml(choice.model)}</orc-select>
      </label>
      <label class="feedback-analyze-field">
        <span>Effort</span>
        <orc-select size="compact" data-feedback-analysis-effort aria-label="Analysis effort"${disabled ? ' disabled' : ''}>${analysisEffortOptionsHtml(choice.effort)}</orc-select>
      </label>
      <orc-button variant="primary" size="compact" data-feedback-suggest${disabled ? ' disabled' : ''}>${buttonLabel}</orc-button>
    </div>
    <p class="feedback-analyze-note" data-feedback-analyze-note>${esc(analyzeDisclosureText(item, hasSpeech, active))}</p>
  </div>`;
}

function suggestedPaneHtml(item) {
  if (summarizingId === item.id) {
    return `<p class="pending-status">${isAnalyzableRecording(item) ? 'Analyzing feedback and suggesting runs…' : 'Reading the transcript and suggesting runs…'}</p>`;
  }
  if (item.review?.state !== 'ready' && isAnalyzableRecording(item)) {
    return analyzePaneHtml(item);
  }
  if (item.review?.state === 'error') {
    return `<div class="feedback-empty"><p class="feedback-error" role="alert">${esc(item.review.error || 'Could not summarize this recording.')}</p>
      <orc-button size="compact" data-feedback-suggest>Try again</orc-button></div>`;
  }
  if (item.review?.state !== 'ready') {
    const lines = item.transcript || [];
    const activeState = isActiveRecording(item);
    const why = activeState ? 'Finish the recording first.' : !lines.length ? 'This recording has no transcript to read.' : '';
    return `<div class="feedback-empty">
      <p>Orc reads the transcript and turns what you asked for into runs you can start.</p>
      ${why ? `<p class="settings-hint">${why}</p>` : ''}
      <orc-button variant="primary" size="compact" data-feedback-suggest${why ? ' disabled' : ''}>Suggest runs</orc-button>
    </div>`;
  }
  if (!reviewStates.has(item.id)) reviewStates.set(item.id, reviewState(item.review));
  return `<div class="fr-review">${reviewHtml(item, reviewStates.get(item.id), {
    media: item.hasVideo || item.hasVoice || item.hasAudio ? mediaTagHtml(item) : '',
    projects: options.projects,
    computers: options.computers,
  })}</div>`;
}

function connectReview(root, session, playClip, showStillAt, cueMedia) {
  const state = reviewStates.get(session.id);
  const path = `/sessions/${encodeURIComponent(session.id)}`;
  // A textarea change fires before the click on Start. Save in order without
  // replacing that button between pointerdown and click.
  function update(action, data, done, quiet = false) {
    if (state.pending) return;
    if (!quiet) {
      state.pending = action;
      state.error = '';
      if (action !== 'review') renderView();
    }
    state.saving = state.saving.then(async () => {
      try {
        if (state.unsaved && !quiet) {
          const retry = await request(path + '/review', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ items: [state.unsaved] }),
          });
          session.review = retry.review;
          state.unsaved = null;
        }
        const body = await request(path + '/' + action, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
        });
        session.review = body.review;
        if (quiet) state.unsaved = null;
        done?.(body);
        const replied = data?.message && !body.chatError;
        if (action === 'plan-chat' || (action === 'revise' && replied)) announce(body.review.chat.at(-1).reply);
        else if (action !== 'review') announce(action === 'revise' ? 'Plan revised' : 'Run progress updated');
      } catch (error) {
        const promptPatch = action === 'review' ? data?.items?.find(it => typeof it.prompt === 'string') : null;
        if (quiet || promptPatch) {
          state.unsaved = quiet ? data.items[0] : { id: promptPatch.id, prompt: promptPatch.prompt };
          const item = session.review.items.find(it => it.id === state.unsaved.id);
          if (item) item.prompt = state.unsaved.prompt;
        }
        if (action === 'plan-chat' || action === 'revise') state.chatError = error.message;
        else {
          state.error = error.message;
          showToast(error.message);
        }
      } finally {
        if (!quiet) state.pending = '';
        if (viewSession?.id === session.id && !quiet) {
          viewSession.review = session.review;
          renderView();
          if (action === 'plan-chat' || action === 'revise') document.querySelector('[data-plan-chat] > textarea')?.focus({ preventScroll: true });
        }
      }
    });
  }
  const destroy = wireReview(root, session, state, {
    render: renderView, update, playClip, showStillAt, cueMedia,
    projects: options.projects, computers: options.computers,
  });
  const poll = async () => {
    if (!root.isConnected || !viewActive || document.hidden || state.pending || state.more || state.editor
        || root.querySelector('textarea:focus')
        || [...root.querySelectorAll('video,audio')].some(el => !el.paused)) return;
    const before = session.review;
    try {
      const { review } = await request(path + '/review');
      if (root.isConnected && viewActive && before === session.review && !state.pending
          && JSON.stringify(before.launches) !== JSON.stringify(review.launches)) {
        session.review = review;
        renderView();
      }
    } catch { /* A transient read failure can wait for the next poll. */ }
  };
  const terminal = ['failed', 'cancelled', 'complete', 'merged', 'done', 'shipped'];
  const active = session.review.launches.some(row => row.state === 'waiting' || row.state === 'launching'
    || row.state === 'queued'
    || (row.isPlan && (!Array.isArray(row.builds) || row.builds.some(b => !terminal.includes(b.status))))
    || (row.runId && !terminal.includes(row.runStatus)));
  const timer = active ? setInterval(poll, 5000) : null;
  return () => { clearInterval(timer); destroy(); };
}

function detailHtml(item) {
  if (loadingSessionId && (!item || (item.id !== loadingSessionId && item.wisprKey !== loadingSessionId))) {
    return `<p class="pending-status">${loadingSessionId.startsWith('wispr-') ? 'Loading from Wispr Flow…' : 'Loading recording…'}</p>`;
  }
  if (loadingSessionError && !item) {
    return `<p class="feedback-error" role="alert">${esc(loadingSessionError)}</p>`;
  }
  if (!item) {
    const emptyHint = bridge()
      ? `Switch to the app you want to test and press ${keysHtml(shortcutText())}, record a call, or connect Wispr Flow.`
      : canRecordVoice()
        ? 'Record a voice note to talk through changes with this device’s microphone, or connect Wispr Flow to review your meetings and notes.'
        : 'Connect Wispr Flow to review meetings and notes, or record in the Orc desktop app.';
    return `<div class="feedback-empty"><p>${sessions?.length ? 'Pick a recording to review it.' : 'No recordings yet.'}</p>
      <p class="settings-hint">${emptyHint}</p></div>${rememberedVoicesHtml()}`;
  }
  const note = item.state === 'interrupted'
    ? '<p class="feedback-warning">Orc stopped before this recording finished. It keeps what was saved.</p>'
    : item.state === 'paused'
      ? `<p class="feedback-warning">${item.pauseReason === 'size-limit' ? 'Recording paused after reaching 20 GB.' : 'Recording paused because disk space is low.'} Use the floating recorder to resume or finish and save.</p>`
    : item.consent?.stoppedCallAudioAt
      ? '<p class="feedback-warning">Call audio was stopped early; automatic sharing was cancelled.</p>'
      : item.stopReason === 'size-limit' ? '<p class="feedback-warning">Stopped at 20 GB.</p>'
        : item.stopReason === 'low-disk' ? '<p class="feedback-warning">Stopped because the disk was nearly full.</p>' : '';
  const isWispr = isWisprItem(item);
  const subtitle = isWispr ? '' : (item.windowTitle || '');
  const started = Date.parse(item.startedAt || '');
  const when = Number.isFinite(started) ? new Date(started).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const length = item.endedAt && Number.isFinite(started) ? clock(activeSeconds(item)) : '';
  const source = item.kind === 'replay' ? `Instant replay · ${item.fps} fps · Video only` : isWispr ? wisprKindLabel(item) : sourcesLabel(item.sources);
  const facts = [when, length, source].filter(Boolean).map(esc);
  const project = item.review?.state === 'ready'
    ? `<span class="feedback-meta-project">Project <orc-select size="compact" aria-label="Target project" data-feedback-project${projectLocked(item.review) ? ' disabled' : ''}>${projectOptionsHtml(item.review.project)}</orc-select></span>`
    : '';
  const mode = currentDetailMode(item);
  return `
    <a class="feedback-back" href="#${VIEW_HASH}">‹ Recordings</a>
    <header class="feedback-detail-head">
      <h2 id="feedback-detail-title" tabindex="-1">${esc(recordingTitle(item))}${subtitle ? ` <span class="feedback-window">${esc(subtitle)}</span>` : ''}</h2>
      <orc-icon-button variant="secondary" size="compact" label="More actions for ${esc(recordingTitle(item))}" data-feedback-more data-session-id="${esc(item.id)}" aria-haspopup="menu">${MORE_ICON}</orc-icon-button>
    </header>
    <p class="feedback-detail-meta">${facts.join(' · ')}${project ? `${facts.length ? ' · ' : ''}${project}` : ''}</p>
    ${note}
    ${tabsHtml(item, mode)}
    <div class="feedback-pane" id="feedback-pane" role="tabpanel" aria-labelledby="feedback-tab-${mode}">
      ${mode === 'review' ? suggestedPaneHtml(item) : transcriptPaneHtml(item)}
    </div>`;
}

function renderListPane() {
  const section = $('recordings-view');
  if (!section || !viewActive) return;
  renderWisprHeader();
  if (allMode) {
    renderAll();
    return;
  }
  const listEl = section.querySelector('[data-feedback-list]');
  if (!listEl) return;
  const prevSectionScroll = section.scrollTop;
  const prevListScroll = listEl.scrollTop;
  const activeEl = document.activeElement;
  let focused = null;
  if (listEl.contains(activeEl)) {
    if (activeEl.classList?.contains('feedback-session-link') && activeEl.dataset.sessionId) {
      focused = { sessionId: activeEl.dataset.sessionId };
    } else if (activeEl.classList?.contains('feedback-see-all') && activeEl.getAttribute('href')) {
      focused = { href: activeEl.getAttribute('href') };
    }
  }
  listEl.innerHTML = sessionListHtml(sessions);
  listEl.scrollTop = prevListScroll;
  section.scrollTop = prevSectionScroll;
  if (focused?.sessionId) {
    listEl.querySelector(`.feedback-session-link[data-session-id="${CSS.escape(focused.sessionId)}"]`)?.focus({ preventScroll: true });
  } else if (focused?.href) {
    listEl.querySelector(`.feedback-see-all[href="${CSS.escape(focused.href)}"]`)?.focus({ preventScroll: true });
  }
}

function renderEmptyDetailHintIfNeeded() {
  const section = $('recordings-view');
  if (!section || !viewActive || allMode) return;
  if (viewSession || loadingSessionId || loadingSessionError) return;
  const detail = section.querySelector('[data-feedback-detail]');
  if (!detail) return;
  detail.innerHTML = detailHtml(null);
  wireForgetButtons(detail);
}

function renderDetailPane() {
  const section = $('recordings-view');
  if (!section || !viewActive || allMode) return;
  const detail = section.querySelector('[data-feedback-detail]');
  disconnectReview?.();
  disconnectReview = null;
  disconnectAudioMix?.();
  disconnectAudioMix = null;
  detail.innerHTML = detailHtml(viewSession);
  section.classList.toggle('has-detail', Boolean(viewSession || loadingSessionId || loadingSessionError));
  wireDetail(detail);
}

function patchAnalysisSettingsInDetail() {
  const section = $('recordings-view');
  if (!section || !viewActive || allMode || !viewSession) return;
  if (analysisChoices.has(viewSession.id) || viewSession.review?.analysisLaunch) return;
  const analyzeBox = section.querySelector('[data-feedback-detail] [data-feedback-analyze]');
  if (!analyzeBox) return;
  const choice = analysisChoiceFor(viewSession);
  const modelSel = analyzeBox.querySelector('[data-feedback-analysis-model]');
  const effortSel = analyzeBox.querySelector('[data-feedback-analysis-effort]');
  if (modelSel && document.activeElement !== modelSel && !modelSel.matches(':focus-within')) {
    modelSel.value = choice.model;
  }
  if (effortSel && document.activeElement !== effortSel && !effortSel.matches(':focus-within')) {
    effortSel.value = choice.effort;
  }
}

function patchOptionsInDetail() {
  const section = $('recordings-view');
  if (!section || !viewActive || allMode || !viewSession) return;
  const detail = section.querySelector('[data-feedback-detail]');
  if (!detail) return;
  const analyzeModel = detail.querySelector('[data-feedback-analysis-model]');
  if (analyzeModel && document.activeElement !== analyzeModel && !analyzeModel.matches(':focus-within')) {
    const choice = analysisChoiceFor(viewSession);
    analyzeModel.innerHTML = askModelOptionsHtml(choice.model);
  }
  const projectSel = detail.querySelector('[data-feedback-project]');
  if (projectSel && document.activeElement !== projectSel && !projectSel.matches(':focus-within')) {
    projectSel.innerHTML = projectOptionsHtml(viewSession.review?.project);
  }
  const askModel = detail.querySelector('.feedback-ask-form orc-select[name="askModel"]');
  if (askModel && document.activeElement !== askModel && !askModel.matches(':focus-within')) {
    const currentVal = askModel.value || settings?.askModel || options.askModels[0]?.id || 'claude-sonnet-5-5';
    askModel.innerHTML = askModelOptionsHtml(currentVal);
  }
  const reviewRoot = detail.querySelector('.fr-review');
  if (reviewRoot) {
    const state = reviewStates.get(viewSession.id);
    const busy = Boolean(
      state?.pending || state?.more || state?.editor
      || detail.querySelector('textarea:focus, input:focus, select:focus, orc-select:focus-within')
      || [...detail.querySelectorAll('video, audio')].some(el => !el.paused)
    );
    if (!busy) renderDetailPane();
  }
}

function patchVoicesInDetail() {
  const section = $('recordings-view');
  if (!section || !viewActive || allMode) return;
  const detail = section.querySelector('[data-feedback-detail]');
  if (!detail) return;
  const canShow = !viewSession || (viewSession.kind === 'call' && currentDetailMode(viewSession) === 'transcript');
  if (!canShow) return;
  const existing = detail.querySelector('.feedback-remembered');
  const html = rememberedVoicesHtml();
  if (!html) {
    existing?.remove();
    return;
  }
  const temp = document.createElement('div');
  temp.innerHTML = html;
  const nextEl = temp.firstElementChild;
  if (!nextEl) return;
  if (existing) existing.replaceWith(nextEl);
  else {
    const askSection = detail.querySelector('.feedback-chat');
    if (askSection) askSection.before(nextEl);
    else detail.append(nextEl);
  }
  wireForgetButtons(nextEl);
}

function wireForgetButtons(container) {
  container.querySelectorAll('[data-feedback-forget]').forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.feedbackForget;
      try {
        await request(`/voices/${encodeURIComponent(id)}/forget`, { method: 'POST' });
        voices = voices.filter(v => v.id !== id);
        announce('Voice profile removed');
        patchVoicesInDetail();
      } catch (err) {
        showToast(err.message);
      }
    };
  });
}

function renderView() {
  const section = $('recordings-view');
  if (!section || !viewActive) return;
  renderWisprHeader();
  section.classList.toggle('is-all', allMode);
  if (allMode) {
    // Nothing is open behind the All page: stop the hidden detail's media
    // and subscriptions, and leave phone layout showing the list.
    disconnectReview?.();
    disconnectReview = null;
    disconnectAudioMix?.();
    disconnectAudioMix = null;
    const detail = section.querySelector('[data-feedback-detail]');
    detail.querySelectorAll('video, audio').forEach(media => media.pause());
    detail.replaceChildren();
    section.classList.remove('has-detail');
    renderAll();
    return;
  }
  renderHead();
  renderListPane();
  renderDetailPane();
}

async function summarizeSession(sessionId, { automatic = false } = {}) {
  if (!sessionId || summarizingId === sessionId) return;
  const targetSession = viewSession?.id === sessionId ? viewSession : null;
  const analyzable = isAnalyzableRecording(targetSession);
  const analysisLaunch = analyzable ? analysisChoiceFor(targetSession) : null;
  if (analysisLaunch) analysisChoices.set(sessionId, analysisLaunch);
  summarizingId = sessionId;
  detailModes.set(sessionId, 'review');
  renderView();
  try {
    const payload = {
      ...(automatic ? { automatic: true } : {}),
      ...(targetSession?.kind === 'replay' && !automatic ? { shareReplay: true } : {}),
      ...(analysisLaunch ? { analysisLaunch } : {}),
    };
    const body = await request(`/sessions/${encodeURIComponent(sessionId)}/summarize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (viewSession?.id === sessionId) {
      viewSession = { ...viewSession, review: body.review };
    }
    if (Array.isArray(sessions)) {
      sessionsGeneration++;
      sessions = sessions.map(entry => (entry.id === sessionId ? { ...entry, reviewState: body.review?.state || 'ready' } : entry));
    }
    reviewStates.delete(sessionId);
    announce('Suggested runs ready');
  } catch (failure) {
    if (viewSession?.id === sessionId) {
      viewSession = {
        ...viewSession,
        review: {
          ...(viewSession.review || {}),
          state: 'error',
          error: failure.message,
          ...(analysisLaunch ? { analysisLaunch } : {}),
        },
      };
    }
    showToast(failure.message);
  } finally {
    summarizingId = null;
    renderView();
  }
}

function wireDetail(detail) {
  const video = detail.querySelector('video, audio');
  const still = detail.querySelector('.feedback-still');
  const audioMix = viewSession?.hasSeparateAudio ? attachAudioMix(detail, viewSession.id) : null;
  disconnectAudioMix = audioMix ? () => audioMix.destroy() : null;
  let clipEnd = null;
  let seekAbort = null;
  video?.addEventListener('timeupdate', () => {
    if (clipEnd !== null && video.currentTime >= clipEnd) { video.pause(); clipEnd = null; }
  });
  const seek = (time, done) => {
    if (!video) return;
    seekAbort?.abort();
    seekAbort = new AbortController();
    const { signal } = seekAbort;
    const go = () => {
      video.addEventListener('seeked', done, { once: true, signal });
      video.currentTime = Math.max(0, time);
    };
    if (video.readyState >= 1) go(); else video.addEventListener('loadedmetadata', go, { once: true, signal });
  };
  const cueMedia = start => {
    if (!video) return;
    clipEnd = null;
    video.pause();
    if (still) still.hidden = true;
    video.hidden = false;
    audioMix?.setVisible(true);
    if (typeof start === 'number' && Number.isFinite(start)) {
      seek(start, () => {});
    }
  };
  const showStillAt = start => {
    if (!video || !still) return;
    video.pause();
    seek(start, () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0);
      still.src = canvas.toDataURL('image/jpeg', 0.9);
      still.alt = `The window at ${clock(start)}`;
      still.hidden = false;
      video.hidden = true;
      audioMix?.setVisible(false);
    });
  };
  const playClip = (start, end) => {
    if (!video) return;
    audioMix?.resume();
    if (still) still.hidden = true;
    video.hidden = false;
    audioMix?.setVisible(true);
    clipEnd = end + 2;
    seek(start - 2, () => video.play().catch(() => {}));
  };

  const tabs = [...detail.querySelectorAll('[data-feedback-mode]')];
  const pickTab = (button, focus = false) => {
    if (!viewSession) return;
    detailModes.set(viewSession.id, button.dataset.feedbackMode);
    renderView();
    if (focus) $('recordings-view')?.querySelector(`[data-feedback-mode="${button.dataset.feedbackMode}"]`)?.focus();
  };
  tabs.forEach((button, index) => {
    button.addEventListener('click', () => pickTab(button));
    button.addEventListener('keydown', event => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      pickTab(tabs[(index + step + tabs.length) % tabs.length], true);
    });
  });

  const more = detail.querySelector('[data-feedback-more]');
  more?.addEventListener('click', () => {
    const rect = more.getBoundingClientRect();
    openSessionMenu(more, rect.left, rect.bottom + 4);
  });

  detail.querySelector('[data-feedback-suggest]')?.addEventListener('click', () => {
    if (viewSession) summarizeSession(viewSession.id);
  });

  const analyzeBox = detail.querySelector('[data-feedback-analyze]');
  if (analyzeBox && viewSession) {
    const modelSel = analyzeBox.querySelector('[data-feedback-analysis-model]');
    const effortSel = analyzeBox.querySelector('[data-feedback-analysis-effort]');
    const onChoiceChange = () => {
      const model = modelSel?.value || analysisChoiceFor(viewSession).model;
      const effort = effortSel?.value || analysisChoiceFor(viewSession).effort;
      const agent = analysisModelRows().find(row => row.id === model)?.agent || 'claude';
      saveAnalysisChoice(viewSession.id, { agent, model, effort });
    };
    modelSel?.addEventListener('change', onChoiceChange);
    effortSel?.addEventListener('change', onChoiceChange);
    analyzeBox.querySelector('[data-feedback-wispr-connect]')?.addEventListener('click', () => connectWispr());
    if (canCheckWisprMatch(viewSession) && !wisprMatches.has(viewSession.id)) {
      checkWisprMatch(viewSession.id);
    }
  }

  detail.querySelector('.feedback-lines')?.addEventListener('click', event => {
    const row = event.target.closest('.feedback-line');
    if (!row) return;
    const speakerPick = event.target.closest('[data-feedback-speaker-pick]');
    if (speakerPick) {
      editingSpeakerKey = speakerPick.dataset.feedbackSpeakerPick;
      renderView();
      return;
    }
    if (event.target.closest('[data-feedback-edit-line]')) {
      editingLineId = row.dataset.id;
      renderView();
      return;
    }
    if (event.target.closest('[data-feedback-line-cancel]')) {
      editingLineId = null;
      renderView();
      return;
    }
    if (event.target.closest('[data-feedback-line-save]')) {
      const editor = row.querySelector('[data-feedback-line-editor]');
      const text = editor?.querySelector('[data-feedback-line-text]')?.value?.trim();
      const speaker = editor?.querySelector('[data-feedback-line-speaker]')?.value;
      if (!text || !viewSession) return;
      request(`/sessions/${encodeURIComponent(viewSession.id)}/transcript/${encodeURIComponent(row.dataset.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(speaker ? { text, speaker } : { text }),
      }).then(res => {
        viewSession.transcript = res.transcript;
        editingLineId = null;
        renderView();
      }).catch(err => showToast(err.message));
      return;
    }
    if (!video) return;
    const start = Number(row.dataset.start), end = Number(row.dataset.end);
    if (event.target.closest('[data-feedback-still]')) { showStillAt(start); return; }
    if (event.target.closest('[data-feedback-clip]')) playClip(start, end);
  });

  const speakerPanel = detail.querySelector('[data-feedback-speaker-panel]');
  if (speakerPanel && viewSession) {
    speakerPanel.querySelector('[data-feedback-speaker-close]').onclick = () => {
      editingSpeakerKey = null;
      renderView();
    };
    const saveSpeaker = async (label, saveProfile) => {
      const consent = Boolean(speakerPanel.querySelector('[data-feedback-speaker-consent]')?.checked);
      try {
        const res = await request(`/sessions/${encodeURIComponent(viewSession.id)}/speakers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            speakerKey: editingSpeakerKey,
            label,
            voiceConsent: consent,
            saveVoiceProfile: Boolean(saveProfile && consent && label),
          }),
        });
        viewSession.speakers = res.speakers;
        if (res.voice) await loadVoices();
        renderView();
      } catch (err) {
        showToast(err.message);
      }
    };
    speakerPanel.querySelector('[data-feedback-speaker-numbered]').onclick = () => saveSpeaker(null, false);
    speakerPanel.querySelector('[data-feedback-speaker-save]').onclick = () => {
      const val = speakerPanel.querySelector('[data-feedback-speaker-input]').value.trim();
      const consent = Boolean(speakerPanel.querySelector('[data-feedback-speaker-consent]')?.checked);
      saveSpeaker(val || null, consent);
    };
  }

  wireForgetButtons(detail);
  if (detail.querySelector('[data-replay-comment]')) {
    const item = viewSession;
    if (!replayDrafts.has(item.id)) replayDrafts.set(item.id, {});
    wireReplay(detail.querySelector('#feedback-pane'), item, {
      draft: replayDrafts.get(item.id),
      thread: () => askThreads.get(item.id) || [],
      error: showToast,
      save: async data => {
        const result = await request(`/sessions/${encodeURIComponent(item.id)}/comments`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
        });
        item.transcript = result.transcript;
        item.hasTranscript = Boolean(item.transcript.length);
        if (viewSession === item) applyLoadedSession(item.id, item);
        announce(data.remove ? 'Comment removed' : 'Comment saved');
      },
    });
  }
  wireAsk(detail);
  const root = detail.querySelector('.fr-review');
  if (root) disconnectReview = connectReview(root, viewSession, playClip, showStillAt, cueMedia);
  scheduleAppTranscriptPoll();
}

function wireAsk(detail) {
  const askForm = detail.querySelector('[data-feedback-ask-form]');
  if (askForm && viewSession) {
    const qBox = askForm.querySelector('textarea[name="question"]');
    const fit = () => {
      qBox.style.height = 'auto';
      qBox.style.height = `${Math.min(qBox.scrollHeight, 200)}px`;
    };
    if (qBox?.value) fit();
    qBox?.addEventListener('input', () => { askDrafts.set(viewSession.id, qBox.value); fit(); });
    qBox?.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        askForm.requestSubmit();
      }
    });
    askForm.querySelector('[data-feedback-ask-submit]')?.addEventListener('click', () => askForm.requestSubmit());
    const modelSel = askForm.querySelector('orc-select[name="askModel"]');
    modelSel?.addEventListener('change', async () => {
      if (!settings) return;
      try {
        settings = (await request('/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...settings, askModel: modelSel.value }),
        })).settings;
      } catch { /* keep local */ }
    });
    const askConsentBox = askForm.querySelector('[data-feedback-ask-consent]');
    askConsentBox?.addEventListener('change', async () => {
      const agreed = askConsentBox.checked;
      try {
        const res = await request(`/sessions/${encodeURIComponent(viewSession.id)}/consent`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ askAgreed: agreed, freshAgreement: agreed }),
        });
        viewSession.consent = res.consent;
        renderView();
      } catch (failure) {
        askConsentBox.checked = !agreed;
        showToast(failure.message);
      }
    });
    askForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (asking || !viewSession) return;
      const item = viewSession;
      const redraw = () => {
        // Keep the same video and playhead while the model answers.
        const box = detail.querySelector('[data-replay-ask]');
        if (!box) return renderView();
        box.innerHTML = askHtml(viewSession, viewSession.transcript || []);
        wireAsk(detail);
      };
      if (viewSession.kind === 'call' && !viewSession.consent?.askAgreed) {
        askError = 'Everyone on the call must agree before sharing lines with Ask.';
        renderView();
        return;
      }
      const question = qBox.value.trim();
      if (!question) { askError = 'Type a question about this recording.'; redraw(); return; }
      const payloadLines = (viewSession.transcript || [])
        .filter(line => !isComputerLine(line))
        .map(line => ({ start: line.start, text: line.text }));
      asking = true;
      askError = '';
      try {
        const payload = { question, lines: payloadLines, model: modelSel?.value || settings?.askModel };
        if (item.kind === 'call') payload.sessionId = item.id;
        if (item.kind === 'replay') {
          Object.assign(payload, selectedFrame(detail.querySelector('video'), item));
          payload.previous = (askThreads.get(item.id) || []).slice(-4).map(({ question, answer }) => ({ question, answer }));
        }
        redraw();
        const body = await request('/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const list = askThreads.get(item.id) || [];
        list.push({ question, answer: body.answer, modelLabel: body.modelLabel || body.model, at: payload.at });
        askThreads.set(item.id, list);
        if (askDrafts.get(item.id)?.trim() === question) askDrafts.delete(item.id);
      } catch (failure) {
        if (viewSession?.id === item.id) askError = failure.message;
      } finally {
        asking = false;
        redraw();
      }
    });
  }
}

let appTranscriptTimer = null;
function clearAppTranscriptPoll() {
  if (appTranscriptTimer) {
    clearTimeout(appTranscriptTimer);
    appTranscriptTimer = null;
  }
}

function scheduleAppTranscriptPoll() {
  clearAppTranscriptPoll();
  if (!viewActive || !viewSession || viewSession.appTranscriptState !== 'transcribing') return;
  const targetId = viewSession.id;
  appTranscriptTimer = setTimeout(async () => {
    appTranscriptTimer = null;
    if (!viewActive || viewSession?.id !== targetId) return;
    try {
      const loaded = await request(`/sessions/${encodeURIComponent(targetId)}`);
      if (!viewActive || viewSession?.id !== targetId) return;
      if (loaded.appTranscriptState !== 'transcribing') {
        applyLoadedSession(targetId, loaded);
        renderView();
      } else {
        scheduleAppTranscriptPoll();
      }
    } catch {
      /* leave the existing transcript visible */
    }
  }, 2000);
}

function loadVoices() {
  if (voicesPromise) return voicesPromise;
  const promise = request('/voices').then(body => {
    voices = body.voices || [];
    if (viewActive) patchVoicesInDetail();
  }).catch(() => {
    if (!voices.length) voices = [];
  }).finally(() => {
    if (voicesPromise === promise) voicesPromise = null;
  });
  voicesPromise = promise;
  return promise;
}

function loadSessions() {
  const reqGen = ++sessionsGeneration;
  const authGen = wisprAuthGeneration;
  const promise = request('/sessions').then(body => {
    if (reqGen !== sessionsGeneration) return;
    sessions = reconcileSessionsWithView(body.sessions || []);
    if (authGen === wisprAuthGeneration && body.wispr) {
      const prevLastSync = wispr.lastSyncAt;
      wispr = { ...wispr, ...body.wispr };
      if (body.wispr.lastSyncAt && body.wispr.lastSyncAt !== prevLastSync && !body.wispr.error) {
        wisprAutoRefreshFailed = false;
      }
    }
    if (viewActive) {
      renderListPane();
      renderEmptyDetailHintIfNeeded();
      if (authGen === wisprAuthGeneration) maybeAutoRefreshWispr(body.wispr);
    }
  }).catch(() => {
    if (reqGen !== sessionsGeneration) return;
    if (sessions === null) {
      sessions = [];
      if (viewActive) {
        renderListPane();
        renderEmptyDetailHintIfNeeded();
      }
    }
  }).finally(() => {
    if (sessionsPromise === promise) sessionsPromise = null;
  });
  sessionsPromise = promise;
  return promise;
}

function startDetailFetch(id) {
  if (inFlightDetailId === id && inFlightDetailPromise) return inFlightDetailPromise;
  detailAbort?.abort();
  const controller = new AbortController();
  detailAbort = controller;
  const myDetailGen = ++detailGeneration;
  inFlightDetailId = id;
  loadingSessionId = id;
  loadingSessionError = '';
  const promise = request(`/sessions/${encodeURIComponent(id)}`, { signal: controller.signal }).then(loaded => {
    if (myDetailGen !== detailGeneration) return null;
    applyLoadedSession(id, loaded);
    loadingSessionId = null;
    loadingSessionError = '';
    if (loaded?.id && loaded.id !== id) {
      const rawHash = `#${VIEW_HASH}/${id}`;
      const encHash = `#${VIEW_HASH}/${encodeURIComponent(id)}`;
      if (location.hash === rawHash || location.hash === encHash) {
        history.replaceState(null, '', `#${VIEW_HASH}/${encodeURIComponent(loaded.id)}`);
      }
    }
    if (viewActive) {
      renderDetailPane();
      renderListPane();
    }
    return loaded;
  }).catch(failure => {
    if (controller.signal.aborted || myDetailGen !== detailGeneration) return null;
    viewSession = null;
    loadingSessionId = null;
    loadingSessionError = failure.message;
    if (viewActive) renderDetailPane();
    return null;
  }).finally(() => {
    if (inFlightDetailPromise === promise) {
      inFlightDetailPromise = null;
      inFlightDetailId = null;
      detailAbort = null;
    }
  });
  inFlightDetailPromise = promise;
  return promise;
}

async function openSavedSession(id) {
  if (!id) return;
  const optionsP = ensureOptions();
  const analysisP = ensureAnalysisSettings();
  const settingsP = settingsLoaded ? Promise.resolve(settings) : ensureSettings();
  loadSessions();
  const detailP = startDetailFetch(id);
  const target = `${VIEW_HASH}/${encodeURIComponent(id)}`;
  if (location.hash !== `#${target}`) location.hash = target;
  else if (viewActive) {
    renderListPane();
    renderDetailPane();
  }
  const loaded = await detailP;
  if (!loaded || viewSession?.id !== loaded.id) return;
  const canonicalTarget = `${VIEW_HASH}/${encodeURIComponent(loaded.id)}`;
  if (location.hash !== `#${canonicalTarget}`) {
    history.replaceState(null, '', `#${canonicalTarget}`);
  }
  // Replay is always a local review first, even with Suggest runs when I stop on.
  if (loaded.kind === 'replay') return;
  if (isAnalyzableRecording(loaded) && !isActiveRecording(loaded) && detailModes.get(loaded.id) !== 'review') {
    detailModes.set(loaded.id, 'review');
    if (viewActive) {
      renderDetailPane();
      renderListPane();
    }
  }
  if (canCheckWisprMatch(loaded)) {
    checkWisprMatch(loaded.id);
  }
  const hasUsable = loaded.kind === 'call' ? loaded.transcript?.length : usableSpeechLines(loaded).length;
  if (hasUsable && !loaded.review && !autoSummarizedIds.has(loaded.id)) {
    if (loaded.kind !== 'call') await settingsP;
    if (viewSession?.id !== loaded.id || viewSession.review || autoSummarizedIds.has(loaded.id)) return;
    const wantAuto = loaded.kind === 'call'
      ? Boolean(viewSession.consent?.suggestOnStop)
      : Boolean(settings?.suggestOnStop);
    const canAutoCall = loaded.kind !== 'call'
      || (Boolean(viewSession.consent?.sharingAgreed) && !viewSession.consent?.stoppedCallAudioAt);
    if (wantAuto && canAutoCall) {
      await Promise.all([optionsP, analysisP]);
      if (viewSession?.id !== loaded.id || viewSession.review || autoSummarizedIds.has(loaded.id)) return;
      const stillAllowed = viewSession.kind !== 'call'
        || (Boolean(viewSession.consent?.suggestOnStop) && Boolean(viewSession.consent?.sharingAgreed) && !viewSession.consent?.stoppedCallAudioAt);
      if (stillAllowed) {
        autoSummarizedIds.add(loaded.id);
        await summarizeSession(loaded.id, { automatic: loaded.kind === 'call' });
      }
    }
  }
}

function showView(hash) {
  const section = $('recordings-view');
  section.hidden = false;
  viewActive = true;
  editingSpeakerKey = null;
  editingLineId = null;
  loadingSessionError = '';
  const [, routeId = '', routeFilter = 'all'] = String(hash || '').split('/');
  allMode = routeId === ALL_ROUTE;
  ensureOptions();
  ensureAnalysisSettings();
  if (allMode) {
    detailAbort?.abort();
    detailAbort = null;
    detailGeneration++;
    inFlightDetailId = null;
    inFlightDetailPromise = null;
    loadingSessionId = null;
    allFilter = ALL_FILTERS.some(entry => entry.id === routeFilter) ? routeFilter : 'all';
    viewSession = null;
    renderView();
    loadSessions();
    section.scrollTop = 0;
    if (!document.activeElement?.closest('.plugin-group-tabbar')) $('recordings-all-title')?.focus();
    return;
  }
  const id = routeId;
  loadVoices();
  const needDetail = Boolean(id && viewSession?.id !== id && viewSession?.wisprKey !== id);
  if (!id) {
    detailAbort?.abort();
    detailAbort = null;
    detailGeneration++;
    inFlightDetailId = null;
    inFlightDetailPromise = null;
    loadingSessionId = null;
    viewSession = null;
  } else if (needDetail) {
    if (inFlightDetailId !== id) viewSession = null;
    startDetailFetch(id);
  } else {
    loadingSessionId = null;
  }
  renderView();
  if ((sessions === null && !sessionsPromise) || !id) {
    loadSessions();
  }
  section.scrollTop = 0;
  if (!document.activeElement?.closest('.plugin-group-tabbar')) {
    $(section.getAttribute('aria-labelledby'))?.focus();
  }
}

function hideView() {
  detailGeneration++;
  sessionsGeneration++;
  detailAbort?.abort();
  detailAbort = null;
  inFlightDetailId = null;
  inFlightDetailPromise = null;
  sessionsPromise = null;
  closeSessionMenu();
  closeWisprMenu();
  clearAppTranscriptPoll();
  for (const controller of wisprMatchControllers.values()) controller.abort();
  wisprMatchControllers.clear();
  disconnectReview?.();
  disconnectReview = null;
  disconnectAudioMix?.();
  disconnectAudioMix = null;
  viewActive = false;
  const section = $('recordings-view');
  if (section) {
    section.querySelectorAll('video, audio').forEach(media => media.pause());
    section.hidden = true;
  }
}

function receive(detail) {
  if (!detail || typeof detail !== 'object') return;
  if (detail.type === 'replay-state') {
    const previous = replay;
    replay = detail;
    if (detail.error && previous?.error !== detail.error) showToast(detail.error);
    if (detail.shortcutError && previous?.shortcutError !== detail.shortcutError) showToast(detail.shortcutError);
    if (detail.enabled !== previous?.enabled || detail.saving !== previous?.saving
        || detail.error !== previous?.error || detail.shortcutError !== previous?.shortcutError
        || detail.apps.map(app => app.id).join() !== previous?.apps.map(app => app.id).join()) {
      renderHead();
      renderCards();
    }
  } else if (detail.type === 'state') {
    const prevShortcutError = native.shortcutError;
    const nextShortcutError = typeof detail.shortcutError === 'string'
      ? detail.shortcutError
      : (detail.shortcutError === null ? '' : prevShortcutError);
    const transientError = detail.error || '';
    native = {
      state: detail.state || 'idle',
      session: detail.session || null,
      pause: detail.state === 'paused' && detail.pause ? detail.pause : null,
      error: transientError,
      shortcutError: nextShortcutError,
    };
    if (typeof detail.callAudioSupported === 'boolean') {
      callCapabilities.callAudioSupported = detail.callAudioSupported;
    }
    if (typeof detail.fluidAudioAvailable === 'boolean') {
      callCapabilities.fluidAudioAvailable = detail.fluidAudioAvailable;
    }
    if (transientError) showToast(transientError);
    else if (nextShortcutError && nextShortcutError !== prevShortcutError) showToast(nextShortcutError);
    clearInterval(tick);
    if (native.state === 'recording') tick = setInterval(renderCards, 1000);
    if (native.state === 'call-stopped') {
      openCallCutoffDialog(native.session);
    }
    renderCards();
  } else if (detail.type === 'capabilities') {
    callCapabilities = {
      callAudioSupported: Boolean(detail.callAudioSupported),
      fluidAudioAvailable: Boolean(detail.fluidAudioAvailable),
    };
  } else if (detail.type === 'open-call-dialog') {
    openCallAudioFlow();
  } else if (detail.type === 'open-setup') {
    openSetup();
  } else if (detail.type === 'devices') {
    devices = Array.isArray(detail.devices) ? detail.devices.filter(device => device && device.id && device.name) : [];
    refreshDevicesInSetup();
  } else if (detail.type === 'notice') {
    if (detail.message) showToast(detail.message);
  } else if (detail.type === 'saved') {
    announce('Recording saved');
    const id = typeof detail.sessionId === 'string' ? detail.sessionId : '';
    if (id) {
      openSavedSession(id);
    } else {
      loadSessions().then(() => {
        if (location.hash !== `#${VIEW_HASH}`) location.hash = VIEW_HASH;
      });
    }
  }
}

// While a voice note records, the strip under the head shows its time, Stop
// and the last lines heard.
function renderVoice() {
  const box = document.querySelector('#recordings-view [data-feedback-voice]');
  renderHead();
  if (!box) return;
  if (!voice) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  const live = voiceLive || { lines: [], startedAt: new Date().toISOString() };
  const shown = live.lines.slice(-6);
  box.innerHTML = `<div class="feedback-voice-live" role="group" aria-label="Voice recording">
      <span class="feedback-wave is-live" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></span>
      <span class="feedback-label">Recording voice</span>
      <span class="feedback-time" role="timer">${clock(since(live.startedAt))}</span>
      <orc-button variant="secondary" size="compact" data-feedback-voice-stop>Stop</orc-button>
    </div>
    ${live.error ? `<p class="feedback-warning">${esc(live.error)}</p>` : ''}
    ${shown.length ? `<ol class="feedback-lines" aria-live="polite">${shown.map(line => `<li class="feedback-line${line.final ? '' : ' is-growing'}">
      <span class="feedback-time">${clock(line.start)}</span><span class="feedback-said">${esc(line.text)}</span></li>`).join('')}</ol>` : ''}`;
  box.querySelector('[data-feedback-voice-stop]').onclick = () => stopVoice();
}

// Record a voice note asks what it is for first, so the list can name it.
function openVoiceDialog(opener = null) {
  if (voice || voiceBusy) return;
  const dialog = ensureDialog('feedback-voice-dialog', 'Record a voice note');
  const transcribes = 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window;
  dialog.innerHTML = `<form class="feedback-rename-form" data-feedback-voice-form>
      <label class="feedback-label" for="feedback-voice-label">Name</label>
      <input id="feedback-voice-label" class="feedback-text-input" name="label" type="text" maxlength="80" placeholder="What are you testing?" autocomplete="off">
      <p class="settings-hint">Records this device’s microphone, not the screen. ${transcribes ? 'The browser transcribes as you talk.' : 'This browser can’t transcribe, so Orc keeps the audio only.'}</p>
      <p class="feedback-error" role="alert" data-feedback-voice-error hidden></p>
    </form>
    <div slot="footer" class="feedback-dialog-actions">
      <orc-button variant="ghost" size="compact" data-feedback-voice-cancel>Cancel</orc-button>
      <orc-button variant="primary" size="compact" data-feedback-voice-start>Start recording</orc-button>
    </div>`;
  const form = dialog.querySelector('form');
  const start = dialog.querySelector('[data-feedback-voice-start]');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    start.setAttribute('disabled', '');
    const failure = await beginVoice(form.elements.label.value);
    if (!failure) { dialog.close(); return; }
    start.removeAttribute('disabled');
    const line = dialog.querySelector('[data-feedback-voice-error]');
    line.textContent = failure;
    line.hidden = false;
  });
  start.onclick = () => form.requestSubmit();
  dialog.querySelector('[data-feedback-voice-cancel]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    if (!voice && opener?.isConnected) opener.focus();
  }, { once: true });
  dialog.show();
  requestAnimationFrame(() => form.elements.label.focus());
}

// Resolves to an error message, or '' once recording has started.
async function beginVoice(label = '') {
  if (voice || voiceBusy) return '';
  voiceBusy = true;
  renderHead();
  try {
    voice = await startVoice({ label, onChange: live => { voiceLive = live; renderVoice(); } });
  } catch (failure) {
    voice = null;
    return failure.message || 'Could not start recording.';
  } finally {
    voiceBusy = false;
    renderHead();
  }
  voiceTick = setInterval(renderVoice, 1000);
  announce('Recording voice');
  renderVoice();
  loadSessions();
  return '';
}

async function stopVoice() {
  if (!voice || voiceBusy) return;
  voiceBusy = true;
  const running = voice;
  clearInterval(voiceTick);
  let saved = null;
  try {
    saved = await running.stop();
    if (saved) {
      announce('Voice recording saved');
    }
  } catch (failure) {
    showToast(failure.message);
  } finally {
    voiceBusy = false;
    voice = null;
    voiceLive = null;
    renderVoice();
    if (saved) {
      await openSavedSession(saved.id);
    } else {
      await loadSessions();
    }
  }
}

export function activate({ signal, base, commands, settings: registerSettings, view: registerView, viewGroup }) {
  sessionMenuSignal = signal;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'feedback.css';
  style.dataset.feedbackRecordingStyle = '';
  document.head.append(style);
  const section = document.createElement('section');
  section.id = 'recordings-view';
  section.className = 'recordings-view';
  section.setAttribute('aria-labelledby', 'recordings-title');
  section.hidden = true;
  section.innerHTML = `
    <header class="recordings-view-head">
      <div class="recordings-view-title"><h1 id="recordings-title" tabindex="-1">Feedback recordings</h1>
        <p class="recordings-view-hint" data-feedback-shortcut-hint></p></div>
      <div class="recordings-view-actions">
        <orc-button variant="secondary" size="compact" data-feedback-view-setup>Set up</orc-button>
        <orc-button variant="secondary" size="compact" data-feedback-view-replay hidden>${REPLAY_ICON}<span>Instant replay</span></orc-button>
        <orc-button variant="ghost" size="compact" data-feedback-call hidden>${CALL_ICON}Record a call</orc-button>
        <orc-button variant="primary" size="compact" data-feedback-voice-new hidden>${MIC_ICON}Record a voice note</orc-button>
      </div></header>
    <p class="feedback-error feedback-wispr-notice" role="alert" data-feedback-wispr-error hidden></p>
    <div class="feedback-voice" data-feedback-voice hidden></div>
    <div class="recordings-view-body">
      <nav class="feedback-sessions" aria-label="Recordings">
        <div class="feedback-session-days" data-feedback-list></div>
        <button type="button" class="feedback-show-hidden" data-feedback-show-hidden hidden></button>
        <div class="feedback-source-row" data-feedback-wispr-slot></div>
      </nav>
      <div class="feedback-detail" data-feedback-detail></div>
    </div>
    <div class="feedback-all" data-feedback-all>${allPageHtml()}</div>`;
  section.querySelector('[data-feedback-call]').onclick = () => openCallAudioFlow();
  section.querySelector('[data-feedback-view-setup]').onclick = () => openSetup();
  section.querySelector('[data-feedback-view-replay]').onclick = openReplay;
  section.querySelector('[data-feedback-voice-new]').onclick = event => openVoiceDialog(event.currentTarget);
  section.querySelector('[data-feedback-show-hidden]').onclick = event => openHiddenWisprDialog(event.currentTarget);
  wireAllPage(section.querySelector('[data-feedback-all]'));
  renderWisprHeader();
  for (const list of section.querySelectorAll('[data-feedback-list], [data-feedback-all-list]')) {
    list.addEventListener('contextmenu', event => {
      const link = event.target.closest('.feedback-session-link[data-session-id]');
      if (!link) return;
      event.preventDefault();
      const selection = getSelection();
      if (selection?.containsNode(link, true)) selection.removeAllRanges();
      openSessionMenu(link, event.clientX, event.clientY);
    });
  }
  section.addEventListener('scroll', () => closeSessionMenu());
  $('settings-view').before(section);
  renderVoice();

  window.addEventListener('orc-feedback', event => receive(event.detail), { signal });
  window.addEventListener('orc:shortcuts-changed', () => { configure(); renderCards(); renderHead(); }, { signal });
  window.addEventListener('orc:feedback-recording-setup', () => openSetup(), { signal });
  window.addEventListener('orc-model-places-updated', () => ensureAnalysisSettings(), { signal });
  window.addEventListener('focus', async () => {
    if (!viewActive || wispr.connected) return;
    try {
      const body = await request('/wispr');
      if (body?.wispr) wispr = { ...wispr, ...body.wispr };
      if (wispr.connected) {
        wisprAuthGeneration++;
        wisprAutoRefreshFailed = false;
        await loadSessions();
      } else renderWisprHeader();
    } catch { /* ignore */ }
  }, { signal });
  ensureOptions();
  Promise.all([
    ensureSettings(),
    request('/call-settings').catch(() => ({ callSettings: null })),
    loadVoices(),
    request('/wispr').catch(() => ({ wispr: null })),
  ]).then(([, callBody, , wisprBody]) => {
    if (signal.aborted) return;
    callSettings = callBody.callSettings;
    if (wisprBody?.wispr) wispr = { ...wispr, ...wisprBody.wispr };
    renderWisprHeader();
    configure();
    post({ type: 'status' });
    post({ type: 'capabilities' });
  });

  registerSettings(mountCard);
  registerView({ hash: VIEW_HASH, subroutes: true, show: showView, hide: hideView });
  viewGroup({
    id: 'feedback',
    buttonId: 'feedback-btn',
    badgeId: 'feedback-count',
    caption: 'Feedback',
    ariaLabel: 'Feedback',
    icon: FEEDBACK_ICON,
    tab: {
      id: 'recordings',
      label: 'Recordings',
      hash: VIEW_HASH,
      subroutes: true,
      order: 1,
      sectionId: 'recordings-view',
      visible: true,
      keep: true,
      badge: 0,
    },
  });
  commands(() => {
    const items = [
      ...replayCommands(replay, openReplay, post),
      ...(bridge() && native.state === 'idle'
        ? [{ label: 'Open feedback recorder', sub: 'Show the floating Record button', keywords: ['feedback', 'record', 'recorder', 'recording', 'floating', 'button', 'open'], action: () => post({ type: 'openRecorder' }) }]
        : []),
      { label: 'Open feedback recordings', sub: 'Review saved recordings with their transcript', keywords: ['feedback', 'recordings', 'playtest'], action: () => { location.hash = VIEW_HASH; } },
      { label: 'Set up feedback recording', searchOnly: true, sub: 'Shortcut, sources and microphone', keywords: ['feedback', 'record', 'recording', 'playtest'], action: () => openSetup() },
      { label: 'Record a call', sub: 'Zoom or Slack huddle with consent and speaker labels', keywords: ['feedback', 'call', 'zoom', 'slack', 'audio'], action: () => openCallAudioFlow() },
      wispr.connected
        ? { label: 'Refresh Wispr Flow', searchOnly: true, sub: 'Sync recent Wispr meetings and Scratchpad notes', keywords: ['wispr', 'flow', 'refresh', 'sync'], action: () => { location.hash = VIEW_HASH; refreshWisprNow(); } }
        : { label: 'Connect Wispr Flow', searchOnly: true, sub: 'Sign in with Wispr Flow in your browser', keywords: ['wispr', 'flow', 'connect', 'sign in'], action: () => { location.hash = VIEW_HASH; connectWispr(); } },
    ];
    if (canRecordVoice()) {
      items.push(voice
        ? { label: 'Stop the voice recording', sub: 'Saves what this device recorded', keywords: ['feedback', 'voice', 'stop'], action: () => stopVoice() }
        : { label: 'Record a voice note', sub: 'Talk through feedback with this device’s microphone', keywords: ['feedback', 'voice', 'record', 'mic', 'phone'],
          action: () => { location.hash = VIEW_HASH; openVoiceDialog(); } });
    }
    if (native.state === 'recording' && native.session?.kind === 'call' && !native.session?.callAudioOff) {
      items.unshift(
        { label: 'Stop call audio', sub: 'Cuts Zoom or Slack audio and mic immediately', keywords: ['feedback', 'call', 'stop', 'cutoff'], action: () => post({ type: 'stopCallAudio' }) },
        { label: 'Finish call recording', sub: 'Saves the call recording locally', keywords: ['feedback', 'call', 'finish'], action: () => post({ type: 'finishCallLocally' }) }
      );
    } else if (native.state === 'recording') {
      items.unshift({
        label: 'Stop feedback recording', sub: `Saves the ${native.session?.app || ''} recording`,
        keywords: ['feedback', 'record', 'recording', 'stop'], action: () => post({ type: 'stop' }),
      });
    }
    return items;
  });

  return () => {
    configure(false);
    $('feedback-replay-dialog')?.close();
    replay = null;
    native = { state: 'idle', session: null, pause: null, error: '', shortcutError: '' };
    clearInterval(tick);
    stopVoice();
    hideView();
    sessionMenu?.remove();
    sessionMenu = null;
    sessionMenuTargetId = null;
    wisprMenu?.remove();
    wisprMenu = null;
    wisprWatchToken++;
    sessionMenuSignal = null;
    section.remove();
    style.remove();
    cards = new Set();
    sessions = null;
    viewSession = null;
    optionsPromise = null;
    analysisSettingsPromise = null;
    settingsLoaded = false;
    settingsPromise = null;
    voicesPromise = null;
    sessionsPromise = null;
    replayDrafts.clear();
    askDrafts.clear();
    askThreads.clear();
    wisprAutoRefreshPromise = null;
    wisprAutoRefreshFailed = false;
    autoSummarizedIds.clear();
    if (location.hash.startsWith('#' + VIEW_HASH)) location.hash = 'new';
  };
}
