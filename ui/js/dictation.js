import { iconButtonTooltip } from './control-tooltip.js';
import { applySpellings, finishSpelling } from './dictation-spellings.js';
import { placeDictationProgress } from './prompt-composer.js';
import { shortcutHint, shortcutMatches } from './shortcuts.js';

const dictationBindings = new WeakMap();
let activeDictation = null;

const DICTATION_MICROPHONE_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>';

function dictationBridge() {
  return window.orcAndroidDictation || window.orcWindowsDictation || window.webkit?.messageHandlers?.orcDictation;
}

function browserSpeechRecognition() {
  return window.SpeechRecognition || window.webkitSpeechRecognition;
}

// How long a stopped browser recognition gets to hand over its last words.
// Mobile Safari sometimes never ends at all, which would leave Send waiting.
export const BROWSER_STOP_GRACE_MS = 4000;

const BROWSER_ERROR_MESSAGES = {
  'not-allowed': 'The browser blocked the microphone or speech recognition. Allow both for this site in the browser’s site settings, then try again.',
  // Safari reports this when dictation is off, and in Home Screen apps and other iOS browsers, which expose but refuse the API.
  'service-not-allowed': 'This browser won’t run speech recognition here. Turn on dictation in your device settings, or open Orc in a Safari, Chrome or Edge tab rather than a Home Screen app.',
  'audio-capture': 'No microphone found. Connect one, or let the browser use it in your system’s privacy settings, then try again.',
  'no-speech': 'No speech detected. Try again.',
  network: 'The browser couldn’t reach its speech service. Check your connection, then try again.',
  // A call, Siri or another app took the microphone.
  aborted: 'Dictation stopped because something else took the microphone. Try again.',
  'language-not-supported': 'This browser can’t recognise speech in your language.',
};

// Reads one result list into words. Android Chrome repeats the whole text so
// far in each new result, so a result that starts with the one before it
// replaces it rather than following it.
function resultWords(results) {
  const words = [];
  for (const text of results) {
    if (!text) continue;
    const last = words.at(-1);
    if (last && (text === last || text.startsWith(last + ' '))) words[words.length - 1] = text;
    else words.push(text);
  }
  return words.join(' ');
}

export function browserTranscriber() {
  // Safari can start a fresh result list after a pause, dropping the finished
  // phrases from it; those are kept here so earlier words stay in the draft.
  let kept = '';
  let finals = [];
  return results => {
    const list = Array.from(results, result => ({ text: (result[0]?.transcript || '').trim(), final: Boolean(result.isFinal) }));
    if (finals.some((text, index) => text !== undefined && list[index]?.text !== text)) {
      kept = resultWords([kept, ...finals]);
    }
    finals = list.map(result => (result.final ? result.text : undefined));
    return resultWords([kept, ...list.map(result => result.text)]);
  };
}

function browserDictationBridge() {
  let recognition, heard = '', final = false, done = false, stopping = false, graceTimer;
  let emit = () => {};
  // Hands the words heard so far to the draft exactly once, whichever comes
  // first: the browser ending, an error, the grace period, or a second press.
  const finish = (endedByBrowser = false) => {
    if (done) return;
    done = true;
    clearTimeout(graceTimer);
    emit('transcribing');
    emit('complete', { text: heard, unconfirmed: !final, ...(endedByBrowser && heard && { endedByBrowser: true }) });
  };
  return { browser: true, postMessage({ action, id, locale }) {
    if (action === 'cancel') {
      done = true;
      clearTimeout(graceTimer);
      return recognition?.abort();
    }
    if (action === 'stop') {
      if (stopping) {
        recognition?.abort();
        return finish();
      }
      stopping = true;
      graceTimer = setTimeout(() => { recognition?.abort(); finish(); }, BROWSER_STOP_GRACE_MS);
      return recognition?.stop();
    }
    const Recognition = browserSpeechRecognition();
    recognition = new Recognition();
    recognition.lang = locale;
    recognition.continuous = true;
    recognition.interimResults = true;
    const transcribe = browserTranscriber();
    emit = (state, extra = {}) => receiveDictationEvent({ id, state, ...extra });
    recognition.onstart = () => { if (!done) emit('recording'); };
    recognition.onspeechstart = () => { if (!done) emit('level', { level: 0.7 }); };
    recognition.onspeechend = () => { if (!done) emit('level', { level: 0 }); };
    recognition.onresult = event => {
      if (done) return;
      heard = transcribe(event.results);
      final = Array.from(event.results).every(result => result.isFinal);
      emit('partial', { text: heard });
    };
    recognition.onerror = event => {
      if (done) return;
      // Words already heard stay in the draft; an error after them only ends the recording.
      if (heard && event.error === 'no-speech') return finish(!stopping);
      done = true;
      clearTimeout(graceTimer);
      emit('error', { message: BROWSER_ERROR_MESSAGES[event.error] || 'Browser dictation failed. Check your connection and microphone, then try again.' });
    };
    // Keep the words already on screen when the browser ends before finalizing them.
    recognition.onend = () => finish(!stopping);
    recognition.start();
  } };
}

function liveDraft(session) {
  const { draftText, start, end, inserted } = session;
  return draftText.slice(0, start) + (inserted ?? draftText.slice(start, end)) + draftText.slice(end);
}

// Orc tidies the address in place (#run to #run/chat) without a hashchange,
// so the draft's owner, not the address, decides whether the draft moved.
function ownsDictationDraft(session) {
  const { area, owner, visible, project } = session.binding;
  return area.isConnected && !area.disabled && !area.readOnly && visible()
    && owner() === session.owner && project?.().key === session.project?.key && area.value === liveDraft(session);
}

// Preserve a typing session, but don't summon a software keyboard for a mic tap.
function focusForDictation(area) {
  if (!matchMedia('(pointer: coarse)').matches) area.focus();
}

function writeDictation(session, text) {
  const { draftText, start, end } = session;
  const before = draftText.slice(0, start), after = draftText.slice(end), selected = draftText.slice(start, end);
  const leading = /\S$/.test(before) && !/^[,.;:!?)]/.test(text) ? ' ' : '';
  const trailing = /^\S/.test(after) && !/^[,.;:!?)]/.test(after) ? ' ' : '';
  const inserted = text ? leading + text + trailing : null;
  if (inserted === session.inserted) return;
  const { area } = session.binding;
  area.setRangeText(inserted ?? selected, start, start + (session.inserted ?? selected).length, 'end');
  session.inserted = inserted;
  area.dispatchEvent(new Event('input', { bubbles: true }));
  // An unfocused textarea doesn't follow the insertion point on its own.
  if (area !== document.activeElement && area.selectionEnd === area.value.length) area.scrollTop = area.scrollHeight;
}

function releaseDictation(session, message = '', result = null, onDraft) {
  if (activeDictation !== session) return;
  activeDictation = null;
  session.observer.disconnect();
  session.binding.paint('idle', message, result, Boolean(session.finishPromise), onDraft);
  session.resolveFinish?.(Boolean(result));
}

export function cancelDictation(area, message = '') {
  finishSpelling(area);
  const session = activeDictation;
  if (!session || (area && session.binding.area !== area)) return;
  releaseDictation(session, message);
  try { session.bridge.postMessage({ action: 'cancel', id: session.id }); } catch (_) {}
}

export function canFinishDictation(area) {
  return activeDictation?.binding.area === area
    && ['recording', 'transcribing'].includes(activeDictation.phase);
}

export function finishDictation(area) {
  if (!canFinishDictation(area)) return Promise.resolve(false);
  const session = activeDictation;
  if (!session.finishPromise) {
    session.finishPromise = new Promise(resolve => { session.resolveFinish = resolve; });
  }
  stopDictation(session);
  return session.finishPromise;
}

// In a browser, a press while dictation is still starting (Safari may be
// asking for permission) cancels it, and a second press while it finishes takes
// the words heard so far. On the Mac those presses wait for the speech model.
function stopDictation(session) {
  if (session.bridge.browser && session.phase === 'preparing') return cancelDictation(session.binding.area);
  if (session.bridge.browser && session.phase === 'transcribing') {
    try { session.bridge.postMessage({ action: 'stop', id: session.id }); } catch (_) {}
    return;
  }
  if (session.phase !== 'recording') return;
  session.phase = 'transcribing';
  session.binding.paint('transcribing', session.transcribingMessage);
  try { session.bridge.postMessage({ action: 'stop', id: session.id }); }
  catch (_) { cancelDictation(session.binding.area, 'Dictation is unavailable. Reload Orc and try again.'); }
}

function receiveDictationEvent(detail) {
  const session = activeDictation;
  if (!session || detail?.id !== session.id) return;
  if (!ownsDictationDraft(session)) return cancelDictation(null, 'Dictation cancelled because the draft changed.');
  const { binding } = session;
  if (detail.state === 'level') {
    if (session.phase === 'recording') binding.speech?.(detail);
  } else if (detail.state === 'partial') {
    if (!['recording', 'transcribing'].includes(session.phase)) return;
    writeDictation(session, typeof detail.text === 'string' ? detail.text.trim() : '');
    if (session.phase === 'recording') binding.speech?.(detail);
  } else if (detail.state === 'complete') {
    if (session.phase !== 'transcribing') return;
    const text = typeof detail.text === 'string' ? detail.text.trim() : '';
    writeDictation(session, text);
    if (!text) return releaseDictation(session, 'No speech detected. Try again.');
    // Send and the phone's spoken commands consume the original result. Only
    // adjust confirmed words that are still in the editor after those hooks.
    releaseDictation(session, detail.endedByBrowser
      ? 'The browser stopped listening. Press the microphone to keep dictating.' : '', detail, () => {
      if (!session.finishPromise && !detail.unconfirmed && session.project?.key && session.project.key !== 'other'
          && ownsDictationDraft(session) && !binding.area.hasAttribute('data-private-report')) {
        applySpellings(binding, session.project.key, session.start + session.inserted.indexOf(text), text);
      }
    });
    focusForDictation(binding.area);
  } else if (detail.state === 'cancelled') {
    releaseDictation(session);
  } else if (detail.state === 'error') {
    releaseDictation(session, detail.message || 'Dictation failed. Try again.');
  } else if (['preparing', 'downloading', 'recording', 'transcribing'].includes(detail.state)) {
    if (session.phase === 'transcribing' && detail.state !== 'transcribing') return;
    session.phase = detail.state;
    const messages = {
      preparing: 'Preparing dictation…', downloading: 'Downloading the speech model for first use…',
      recording: '', transcribing: session.transcribingMessage,
    };
    binding.paint(detail.state, messages[detail.state]);
  }
}

window.addEventListener('orc-dictation', event => receiveDictationEvent(event.detail));
window.addEventListener('hashchange', () => cancelDictation(null, 'Dictation cancelled.'));
window.addEventListener('pagehide', () => cancelDictation());

// ⌘D finishes the recording in progress, else dictates into the focused composer, else the one on screen.
function shortcutBinding() {
  if (activeDictation?.binding.visible()) return activeDictation.binding;
  const focused = dictationBindings.get(document.activeElement);
  if (focused) return focused;
  for (const area of document.querySelectorAll('textarea')) {
    const binding = dictationBindings.get(area);
    if (binding?.visible() && !area.disabled && !area.readOnly) return binding;
  }
  return null;
}

// Orc.app's ⌘D menu item calls this when the menu sees the key before the page does.
window.orcToggleDictation = () => {
  const binding = shortcutBinding();
  binding?.toggle();
  return Boolean(binding);
};

window.addEventListener('keydown', event => {
  if (event.isComposing || !shortcutMatches('dictation', event)) return;
  const binding = shortcutBinding();
  if (!binding) return;
  event.preventDefault();
  event.stopPropagation();
  if (!event.repeat) binding.toggle();
}, true);

// Browsers block the microphone on plain-HTTP pages such as http://<local-ip>/, and Safari also hides speech recognition there.
function needsHttps() {
  return !dictationBridge() && !window.isSecureContext;
}

export function toggleDictationArea(area) {
  dictationBindings.get(area)?.toggle();
}

export function bindDictation(area, { owner = () => location.hash, changed = () => {}, visible = () => area.getClientRects().length, speech, project, ui = null } = {}) {
  if ((!dictationBridge() && !browserSpeechRecognition() && !needsHttps()) || dictationBindings.has(area)) return;
  const surface = area.closest('.newconv-prompt');
  const actions = surface?.querySelector('.nc-actions, .chat-actions');
  if (!actions) return;
  let button, panel, status, progress, progressText;
  if (ui) {
    ({ button, panel, status, progress, progressText } = ui);
  } else {
    button = document.createElement('orc-icon-button');
    button.setAttribute('size', 'compact');
    button.className = 'prompt-dictate';
    button.innerHTML = DICTATION_MICROPHONE_ICON;
    // Keep the caret in the draft: a pointer press would otherwise move focus to the button.
    button.addEventListener('mousedown', event => event.preventDefault());
    // Errors and notices that stay until you act on them get a row above the bar.
    panel = document.createElement('div');
    panel.className = 'prompt-dictation-panel';
    panel.hidden = true;
    panel.innerHTML = '<span role="status" aria-live="polite" aria-atomic="true"></span>';
    status = panel.querySelector('span');
    status.id = area.id + '-dictation-status';
    // Preparing, downloading and transcribing sit inside the bar, after the model
    // label (or before the microphone where the bar has none), so the composer
    // keeps its height while you dictate.
    progress = document.createElement('span');
    progress.className = 'prompt-dictation-progress';
    progress.hidden = true;
    progress.innerHTML = '<span class="status-spinner" aria-hidden="true"></span><span role="status" aria-live="polite" aria-atomic="true"></span>';
    progressText = progress.lastElementChild;
    progressText.id = area.id + '-dictation-progress';
    button.setAttribute('aria-describedby', `${progressText.id} ${status.id}`);
    surface.insertBefore(panel, surface.querySelector('footer'));
    actions.prepend(button);
    iconButtonTooltip(button, { detail: () => shortcutHint('dictation') });
    placeDictationProgress(surface, actions, progress);
  }
  const binding = { area, owner, visible, speech, project, paint(phase, message, result, requested, onDraft) {
    const recording = phase === 'recording';
    const label = phase === 'idle' ? 'Dictate prompt' : 'Finish dictation';
    button.setAttribute('label', label);
    button.disabled = area.disabled || area.readOnly;
    button.classList.toggle('is-recording', recording);
    const working = Boolean(message) && phase !== 'idle';
    progress.hidden = !working;
    progress.title = working ? message : '';
    progressText.textContent = working ? message : '';
    panel.hidden = working || !message;
    status.textContent = working ? '' : message;
    changed();
    const handled = speech?.({ state: phase, message, result, requested, onDraft });
    if (!handled) onDraft?.();
  } };
  dictationBindings.set(area, binding);
  binding.paint('idle', '');
  const availability = new MutationObserver(() => {
    if (area.disabled || area.readOnly) cancelDictation(area);
    button.disabled = area.disabled || area.readOnly;
  });
  availability.observe(area, { attributes: true, attributeFilter: ['disabled', 'readonly'] });
  const onInput = () => {
    if (activeDictation?.binding === binding && area.value !== liveDraft(activeDictation)) {
      cancelDictation(area, 'Dictation cancelled because the draft changed.');
    }
  };
  area.addEventListener('input', onInput);
  binding.toggle = () => {
    if (area.disabled || area.readOnly) return;
    focusForDictation(area);
    if (activeDictation?.binding === binding) {
      stopDictation(activeDictation);
      return;
    }
    if (needsHttps()) {
      // Browsers hide http:// in the address bar, so name the address this page is really on.
      const httpsUrl = window.ORC_INSTANCE?.httpsUrl;
      binding.paint('idle', `Dictation needs HTTPS, and this page is open at ${location.origin}. ${httpsUrl
        ? `Open ${httpsUrl} instead`
        : 'Open Orc at its https:// Orc Connect address, shown on the host in Account & devices settings'}, then try again.`);
      return;
    }
    cancelDictation(null, 'Dictation cancelled.');
    const session = {
      binding, id: crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
      owner: owner(), project: project?.(), draftText: area.value,
      start: area.selectionStart, end: area.selectionEnd, inserted: null, phase: 'preparing',
      bridge: dictationBridge() || browserDictationBridge(),
      transcribingMessage: window.orcAndroidDictation || document.documentElement.classList.contains('orc-ios-app')
        ? 'Finishing dictation…' : dictationBridge() ? 'Transcribing on this device…' : 'Transcribing in your browser…',
      observer: new MutationObserver(() => {
        if (activeDictation === session && !ownsDictationDraft(session)) cancelDictation(area, 'Dictation cancelled.');
      }),
    };
    activeDictation = session;
    session.observer.observe(document.body, { childList: true, subtree: true, attributes: true,
      attributeFilter: ['hidden', 'class', 'style', 'disabled', 'readonly'] });
    binding.paint('preparing', 'Preparing dictation…');
    const message = { action: 'start', id: session.id, locale: navigator.language };
    if (document.documentElement.classList.contains('orc-ios-app') && !session.bridge.browser && session.project?.key !== 'other') {
      const name = session.project?.label?.trim();
      if (name && name.length <= 48 && !/[/\\\r\n]/.test(name)) message.projectName = name;
    }
    try { session.bridge.postMessage(message); }
    catch (_) { cancelDictation(area, 'Dictation is unavailable. Reload Orc and try again.'); }
  };
  button.addEventListener('click', binding.toggle);
  return () => {
    cancelDictation(area);
    availability.disconnect();
    dictationBindings.delete(area);
    area.removeEventListener('input', onInput);
    button.removeEventListener('click', binding.toggle);
  };
}
