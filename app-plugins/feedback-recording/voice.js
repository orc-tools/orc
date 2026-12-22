// A voice session recorded in the browser, such as Orc on a phone: the
// microphone only, no screen. The audio goes to Orc when it stops; finished
// transcript lines go as they arrive, from the browser's own speech
// recognition where it has one, so a closed tab still leaves its words.

const API = '/api/feedback-recording';
const MIME_TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
const FLUSH_MS = 5000;

export const canRecordVoice = () => Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.MediaRecorder);
const Recognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition || null;

async function post(path, body, headers = { 'Content-Type': 'application/json' }) {
  const response = await fetch(API + path, { method: 'POST', headers, body });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

const MIC_ERRORS = {
  NotAllowedError: 'The browser blocked the microphone. Allow it for this site, then try again.',
  NotFoundError: 'No microphone found.',
  NotReadableError: 'Something else is using the microphone.',
};

// Starts recording. `onChange` hears every change to the live state:
// {session, startedAt, lines: [{id, start, text, final}], error, transcribing}.
export async function startVoice({ label = '', onChange = () => {} } = {}) {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    throw new Error(MIC_ERRORS[error?.name] || `The microphone didn’t start: ${error?.message || error}`);
  }
  let session, recorder, mimeType;
  const chunks = [];
  try {
    mimeType = MIME_TYPES.find(type => MediaRecorder.isTypeSupported?.(type)) || '';
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    recorder.addEventListener('dataavailable', event => { if (event.data?.size) chunks.push(event.data); });
    session = await post('/voice', JSON.stringify({ app: label }));
    recorder.start(1000);
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    throw error;
  }
  const startedAt = Date.now();
  const elapsed = () => (Date.now() - startedAt) / 1000;
  const state = { session, startedAt: new Date(startedAt).toISOString(), lines: [], error: '', transcribing: false };
  const unsent = [];
  let running = true;
  let lineStart = null;
  let counter = 0;
  const changed = () => onChange({ ...state, lines: state.lines.slice() });

  const flush = async () => {
    if (!unsent.length) return;
    const batch = unsent.splice(0, unsent.length);
    try {
      await post(`/sessions/${session.id}/voice/lines`, JSON.stringify({ lines: batch }));
    } catch {
      unsent.unshift(...batch);
    }
  };
  const timer = setInterval(flush, FLUSH_MS);

  let recognition = null;
  const SpeechRecognition = Recognition();
  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || 'en-US';
    recognition.onresult = event => {
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        const text = result[0]?.transcript?.trim() || '';
        if (lineStart === null) lineStart = Math.max(0, elapsed() - 1);
        const growing = state.lines.at(-1);
        if (growing && !growing.final) growing.text = text;
        else state.lines.push({ id: `v${++counter}`, start: lineStart, text, final: false });
        if (result.isFinal) {
          const line = state.lines.at(-1);
          line.final = true;
          if (line.text) unsent.push({ id: line.id, start: line.start, end: elapsed(), text: line.text });
          else state.lines.pop();
          lineStart = null;
        }
      }
      changed();
    };
    recognition.onerror = event => {
      if (event.error === 'no-speech' || event.error === 'aborted') return;
      state.transcribing = false;
      state.error = 'The browser stopped transcribing. Orc keeps recording your voice.';
      recognition = null;
      changed();
    };
    // Recognition ends after a pause in Chrome and Safari; start it again.
    recognition.onend = () => {
      if (running && recognition) {
        try { recognition.start(); } catch { /* already restarting */ }
      }
    };
    try {
      recognition.start();
      state.transcribing = true;
    } catch {
      recognition = null;
    }
  }
  changed();

  async function stop() {
    if (!running) return null;
    running = false;
    clearInterval(timer);
    const current = recognition;
    recognition = null;
    try { current?.stop(); } catch { /* ended */ }
    try {
      if (recorder.state !== 'inactive') {
        const stopped = new Promise(resolve => recorder.addEventListener('stop', resolve, { once: true }));
        recorder.stop();
        await stopped;
      }
    } finally {
      stream.getTracks().forEach(track => track.stop());
    }
    const growing = state.lines.at(-1);
    if (growing && !growing.final && growing.text) {
      growing.final = true;
      unsent.push({ id: growing.id, start: growing.start, end: elapsed(), text: growing.text });
    }
    await flush();
    let failed = '';
    const type = (recorder.mimeType || mimeType || 'audio/webm').split(';')[0];
    if (chunks.length) {
      try {
        await post(`/sessions/${session.id}/voice/audio`, new Blob(chunks, { type }), { 'Content-Type': type });
      } catch (error) {
        failed = error.message;
      }
    }
    const saved = await post(`/sessions/${session.id}/voice/finish`, JSON.stringify({ error: failed || null }));
    if (failed) throw Object.assign(new Error(`Orc saved the transcript but not the audio: ${failed}`), { session: saved });
    return saved;
  }

  return { state, stop, transcribes: Boolean(recognition) };
}
