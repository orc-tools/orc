import { esc } from './dom-text.js';
import { canAddFeedback } from './image-feedback.js';
import { captureFrame, timestamp } from './video-feedback.js';

const labels = {
  beforeImage: 'Before', afterImage: 'After', diffCropImage: 'Diff crop',
  contactSheet: 'Contact sheet', image: 'Image', video: 'Frame',
};

function metrics(entries) {
  const fields = entries.filter(([, value]) => Number.isFinite(value) || (typeof value === 'string' && value))
    .map(([name, value, unit = '']) => `<div><dt>${esc(name)}</dt><dd>${esc(String(value))}${unit}</dd></div>`);
  return fields.length ? `<dl class="assets-metrics">${fields.join('')}</dl>` : '';
}

function visualHtml(visual, canPin) {
  const pair = visual.beforeImage && visual.afterImage;
  const image = source => visual[source]
    ? `<button type="button" data-pin-source="${source}" ${canPin
      ? `aria-label="Pin ${labels[source]} image" title="Pin ${labels[source]} image"` : 'disabled'}>
        <img src="${esc(visual[source])}" alt="${labels[source]}"><span>${labels[source]}</span>
      </button>` : '';
  const compare = pair ? `<div class="diff-tool-group" role="group" aria-label="Comparison mode">
    <button type="button" class="diff-tool" data-swipe="false" aria-pressed="true">Side by side</button>
    <button type="button" class="diff-tool" data-swipe="true" aria-pressed="false">Swipe</button>
  </div>` : '';
  const diff = visual.diffCropImage
    ? '<button type="button" class="assets-fullscreen" data-diff-crop aria-pressed="false">Diff crop</button>' : '';
  const values = metrics([['SSIM', visual.ssim], ['Changed', visual.changedPercent, '%'], ...Object.entries(visual.metrics || {})]);
  const pictures = image('beforeImage') + image('afterImage');
  const sheet = image('contactSheet');
  if (!pictures && !diff && !sheet && !values) return '';
  return `<section class="assets-visual" aria-label="Visual comparison">
    <div class="assets-review-tools">${compare}${diff && pictures ? diff : ''}${values}</div>
    <div class="assets-compare">${pictures}</div>
    ${pair ? '<input type="range" aria-label="Compare before and after" min="0" max="100" value="50" hidden>' : ''}
    <div class="assets-crop"${pictures ? ' hidden' : ''}>${image('diffCropImage')}</div>
    ${sheet}
  </section>`;
}

function wireComparison(section) {
  const pair = section.querySelector('.assets-compare');
  const slider = section.querySelector('input');
  const modes = section.querySelectorAll('[data-swipe]');
  const diff = section.querySelector('[data-diff-crop]');
  const crop = section.querySelector('.assets-crop');
  function show(swipe, cropped) {
    pair.classList.toggle('is-swipe', swipe);
    pair.hidden = cropped;
    crop.hidden = !cropped;
    if (slider) slider.hidden = !swipe || cropped;
    for (const button of modes) button.setAttribute('aria-pressed', !cropped && button.dataset.swipe === String(swipe));
    diff?.setAttribute('aria-pressed', cropped);
  }
  for (const button of modes) button.onclick = () => show(button.dataset.swipe === 'true', false);
  if (diff) diff.onclick = () => show(pair.classList.contains('is-swipe'), crop.hidden);
  if (slider) {
    slider.oninput = () => {
      pair.style.setProperty('--split', slider.value + '%');
      slider.setAttribute('aria-valuetext', `${slider.value}% before, ${100 - slider.value}% after`);
    };
    slider.oninput();
  }
}

function audioHtml(audio) {
  const levels = metrics([['Loudness', audio.lufs, ' LUFS'], ['True peak', audio.truePeakDb, ' dB'],
    ['Clipping', audio.clippingCount]]);
  const bands = metrics(Object.entries(audio.bandBalance || {}));
  const spans = (audio.silenceSpans || []).map(({ start, end }) => `${timestamp(start)}–${timestamp(end)}`);
  const flags = (audio.flags || []).map(esc).join(' · ');
  const tracks = [['Before', audio.beforeAudio], ['After', audio.afterAudio]].filter(([, url]) => url)
    .map(([name, url]) => `<label>${name}<audio controls preload="metadata" aria-label="${name} audio" src="${esc(url)}"></audio></label>`).join('');
  if (!levels && !bands && !flags && !spans.length && !tracks && !audio.timelineImage) return '';
  return `<section class="assets-audio" aria-label="Audio critique">
    <h4>Audio</h4>${levels}
    ${flags ? `<p>Flags · ${flags}</p>` : ''}
    ${audio.timelineImage ? `<img alt="Audio timeline" src="${esc(audio.timelineImage)}">` : ''}
    ${spans.length ? `<p>Silence · ${spans.join(', ')}</p>` : ''}
    ${bands ? `<div class="assets-review-tools">Band balance ${bands}</div>` : ''}
    ${tracks ? `<div class="assets-tracks">${tracks}</div>` : ''}
  </section>`;
}

async function request(runId, path, signal, body) {
  const response = await fetch(`/api/runs/${encodeURIComponent(runId)}/streams/${path}`, {
    signal, cache: 'no-store',
    ...body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
  });
  // An older Orc host can still serve the v1 player.
  if (response.status === 404 && path === 'pins' && !body) return { pins: [] };
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Could not load the review. Try again.');
  return data;
}

// This subtree stays mounted through player ticks and catalog redraws.
export function createAssetsReview(runId, body, seek) {
  const root = document.createElement('div');
  root.className = 'assets-review';
  root.innerHTML = `
    <form class="assets-pin" hidden>
      <div class="assets-review-tools"><strong></strong><button type="button" class="assets-fullscreen">Cancel</button></div>
      <div class="assets-pin-entry">
        <img alt="Pinned frame preview" hidden>
        <textarea aria-label="Review note" placeholder="Review note" rows="2" maxlength="2000" required></textarea>
      </div>
      <div class="assets-review-tools"><span role="alert"></span><button type="submit" class="assets-fs-btn">Send to Chat</button></div>
    </form>
    <p role="status" class="assets-pin-status"></p>
    <section class="assets-pins" aria-label="Review pins" hidden></section>
    <section class="assets-inspector" id="assets-inspector" aria-label="Inspector" hidden>
      <div class="assets-review-tools">
        <h3 tabindex="-1"></h3>
        <button type="button" class="assets-fullscreen" data-refresh hidden>Refresh</button>
        <button type="button" class="assets-fullscreen" data-close aria-label="Close inspector">Close</button>
      </div>
      <div class="assets-results"></div>
      <div class="assets-review-tools"><span role="status"></span></div>
    </section>`;
  const lifetime = new AbortController();
  const inspector = root.querySelector('.assets-inspector');
  const title = inspector.querySelector('h3');
  const results = inspector.querySelector('.assets-results');
  const status = inspector.querySelector('[role=status]');
  const retry = inspector.querySelector('[data-refresh]');
  let inspection;
  let timer;
  let target = null;

  function layout() {
    root.hidden = inspector.hidden && form.hidden && rail.hidden && !notice.textContent;
    body.classList.toggle('has-review', !root.hidden);
    for (const button of body.querySelectorAll('[data-inspect-target]')) {
      button.setAttribute('aria-expanded', button.dataset.inspectTarget === target);
    }
  }

  function closeInspector(restore = true) {
    inspection?.abort();
    clearTimeout(timer);
    results.replaceChildren();
    inspector.hidden = true;
    const opener = target && body.querySelector(`[data-inspect-target="${CSS.escape(target)}"]`);
    target = null;
    layout();
    if (restore) (opener || body.querySelector('.assets-filter-input'))?.focus();
  }
  inspector.querySelector('[data-close]').onclick = () => closeInspector();

  function inspect(item, kind, refresh = false) {
    closeInspector(false);
    target = item.id;
    inspector.hidden = false;
    title.textContent = item.title || item.id;
    title.title = item.id;
    layout();
    title.focus({ preventScroll: true });
    inspector.scrollIntoView({ block: 'nearest' });
    inspection = new AbortController();
    const { signal } = inspection;
    retry.hidden = true;
    retry.onclick = () => inspect(item, kind, true);
    status.innerHTML = '<span class="status-spinner" aria-hidden="true"></span> Inspecting…';
    const fail = message => {
      status.textContent = message;
      retry.textContent = 'Retry';
      retry.hidden = false;
    };
    async function read(id) {
      try {
        const result = id ? await request(runId, 'inspect?id=' + encodeURIComponent(id), signal)
          : await request(runId, 'inspect', signal, { target, kind, ...refresh && { refresh } });
        if (signal.aborted) return;
        if (result.target !== target || (id && result.id !== id)) throw new Error('The review target changed. Try again.');
        if (result.state === 'pending' && result.id) {
          timer = setTimeout(() => read(result.id), 1000);
          return;
        }
        if (result.state !== 'ready') throw new Error(result.error || 'Inspection failed. Try again.');
        const visual = result.visual && visualHtml(result.visual, canAddFeedback(runId));
        const audio = result.audio && audioHtml(result.audio);
        retry.textContent = 'Refresh';
        retry.hidden = false;
        status.textContent = '';
        results.innerHTML = (visual || '') + (audio || '');
        if (visual) {
          wireComparison(results.querySelector('.assets-visual'));
          for (const button of results.querySelectorAll('[data-pin-source]')) {
            button.onclick = event => {
              // Images in the Changes view would also open the page lightbox.
              event.stopPropagation();
              pin(button.querySelector('img'), { target }, button.dataset.pinSource, result.visual.seconds ?? null, button);
            };
          }
        }
        for (const track of results.querySelectorAll('audio')) {
          track.onplay = () => {
            for (const other of results.querySelectorAll('audio')) if (other !== track) other.pause();
          };
        }
        if (!visual && !audio) fail('No review data available.');
        else if (kind === 'both' && (!visual || !audio)) fail(visual ? 'Audio unavailable.' : 'Visual comparison unavailable.');
        if (document.activeElement === title) inspector.scrollIntoView({ block: 'start' });
        for (const media of results.querySelectorAll('img, audio')) {
          media.onerror = () => {
            if (!signal.aborted) fail('Some review media could not load.');
          };
        }
      } catch (error) {
        if (!signal.aborted) fail(error.message);
      }
    }
    read();
  }

  const rail = root.querySelector('.assets-pins');
  const notice = root.querySelector('.assets-pin-status');
  let pins = [];
  let generation = 0;
  let playerTarget = null;
  function renderPins() {
    rail.hidden = !pins.length;
    rail.innerHTML = pins.length ? '<h4>Review pins</h4>' + pins.map((pin, index) => {
      const timed = Number.isFinite(pin.seconds);
      const label = timed ? timestamp(pin.seconds) : (labels[pin.source] || 'Image');
      const marker = timed && pin.target === playerTarget
        ? `<button type="button" class="assets-explorer-link" data-marker="${index}" aria-label="Seek to ${label}">${label}</button>`
        : `<span>${label}</span>`;
      return `<div class="assets-marker">${marker}<span><strong>${esc(pin.title || pin.target)}</strong> · ${esc(pin.note)}</span></div>`;
    }).join('') : '';
    layout();
  }
  rail.onclick = event => {
    const marker = event.target.closest('[data-marker]');
    const pin = marker && pins[marker.dataset.marker];
    if (pin && pin.target === playerTarget) seek(pin.seconds);
  };
  async function loadPins() {
    const current = ++generation;
    try {
      const data = await request(runId, 'pins', lifetime.signal);
      if (current !== generation || lifetime.signal.aborted) return;
      pins = data.pins || [];
      renderPins();
    } catch {
      if (lifetime.signal.aborted || current !== generation) return;
      rail.hidden = false;
      rail.innerHTML = '<span role="status">Could not load review pins.</span> <button type="button" class="assets-explorer-link">Retry</button>';
      rail.querySelector('button').onclick = loadPins;
      layout();
    }
  }

  const form = root.querySelector('form');
  const preview = form.querySelector('img');
  const note = form.querySelector('textarea');
  const cancel = form.querySelector('[type=button]');
  const send = form.querySelector('[type=submit]');
  const alert = form.querySelector('[role=alert]');
  let draft;
  let opener;

  function clearDraft() {
    if (preview.src) URL.revokeObjectURL(preview.src);
    preview.removeAttribute('src');
    preview.hidden = true;
    form.hidden = true;
    note.value = '';
    alert.textContent = '';
    draft = null;
    layout();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }
  cancel.onclick = clearDraft;
  note.oninput = () => { send.disabled = !note.value.trim() || !draft.ready; };

  async function pin(media, identity, source, seconds, button, fallback = false) {
    // A failed capture may be retried without discarding the typed note.
    if (draft && !draft.ready && alert.textContent && draft.params.target === identity.target && draft.params.source === source) {
      const text = note.value;
      clearDraft();
      note.value = text;
    }
    if (draft) {
      note.focus();
      form.scrollIntoView({ block: 'nearest' });
      return;
    }
    const entry = { params: { ...identity, source, seconds }, ready: false };
    draft = entry;
    opener = button;
    notice.textContent = '';
    const label = Number.isFinite(seconds) ? `${labels[source]} at ${timestamp(seconds)}` : labels[source];
    form.querySelector('strong').textContent = `${identity.target} · ${label}`;
    form.hidden = false;
    send.disabled = true;
    layout();
    // Snapshot before focus/scroll can pause the video on a phone.
    const capture = captureFrame(media);
    note.focus();
    form.scrollIntoView({ block: 'nearest' });
    try {
      const png = await capture;
      if (draft !== entry || lifetime.signal.aborted) return;
      if (fallback && png.size > 10 * 1024 * 1024) {
        alert.textContent = 'The PNG exceeds 10 MiB. The provider will capture this timestamp when you send.';
      } else {
        entry.png = png;
      }
      preview.src = URL.createObjectURL(png);
      preview.hidden = false;
    } catch (error) {
      if (draft !== entry || lifetime.signal.aborted) return;
      if (!fallback || source !== 'video' || !Number.isFinite(seconds)) {
        alert.textContent = error.message;
        return;
      }
      alert.textContent = 'No preview. The provider will capture this timestamp when you send.';
    }
    entry.ready = true;
    note.oninput();
  }
  form.onsubmit = async event => {
    event.preventDefault();
    if (!draft?.ready || send.disabled || !note.value.trim()) return;
    const { signal } = lifetime;
    send.disabled = note.disabled = cancel.disabled = true;
    send.textContent = 'Sending…';
    alert.textContent = '';
    try {
      if (draft.png && !draft.params.reference) {
        if (!window.orcUploadAttachment) throw new Error('Image uploads are unavailable. Try again when connected.');
        const upload = await window.orcUploadAttachment(draft.png, 'image/png', 'frame.png', signal);
        if (signal.aborted) return;
        if (!upload?.reference) throw new Error('Could not attach the frame. Try again.');
        draft.params.reference = upload.reference;
      }
      const result = await request(runId, 'pins', signal, { ...draft.params, note: note.value.trim() });
      if (signal.aborted) return;
      if (!result.sent && !result.queued) throw new Error(result.error || 'Could not send the pin. Try again.');
      notice.textContent = [result.queued ? 'Queued for Chat.' : 'Sent to Chat.', result.warning].filter(Boolean).join(' ');
      notice.classList.toggle('has-warning', Boolean(result.warning));
      clearDraft();
      loadPins();
    } catch (error) {
      if (!signal.aborted) alert.textContent = error.message;
    } finally {
      send.disabled = note.disabled = cancel.disabled = false;
      send.textContent = 'Send to Chat';
    }
  };

  layout();
  loadPins();
  return {
    root, inspect, pin,
    get target() { return target; },
    sync(player) {
      if (playerTarget === player) return;
      playerTarget = player;
      if (pins.length) renderPins();
    },
    destroy() {
      lifetime.abort();
      closeInspector(false);
      if (preview.src) URL.revokeObjectURL(preview.src);
      body.classList.remove('has-review');
      root.remove();
    },
  };
}
