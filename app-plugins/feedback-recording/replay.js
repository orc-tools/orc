// The desktop host owns the choices and the buffer. Only a saved MP4 ever
// reaches the recording service. Opening the picker doesn't opt anything in.
import { clock, escapeHtml as esc } from './clock.js';

const lengthLabel = seconds => seconds < 60 ? `${seconds} seconds` : `${seconds / 60} min`;
const mib = bytes => `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
const stateLabels = { waiting: 'Waiting for a visible window', starting: 'Starting…', off: 'Off' };

export function replayCommands(state, open, post) {
  if (!state) return [];
  const items = [{ label: 'Set up instant replay', sub: 'Choose apps, replay length and shortcut',
    keywords: ['feedback', 'clip', 'record', 'capture'], action: open }];
  if (!state.enabled) return items;
  for (const app of state.apps) {
    if (state.saving || app.state !== 'buffering') continue;
    items.push({ label: `Save replay of ${app.name}`, sub: `Last ${clock(app.seconds)} · Video only`,
      keywords: ['instant', 'record', 'feedback', 'clip', 'capture', 'last'], action: () => post({ type: 'saveReplay', id: app.id }) });
  }
  items.push({ label: 'Turn off instant replay', sub: 'Clear chosen apps and unsaved video on this computer', keywords: ['stop', 'feedback', 'clear'],
    action: () => post({ type: 'setReplay', enabled: false, seconds: state.seconds, apps: [] }) });
  return items;
}

export function openReplayDialog(dialog, state, keys, post) {
  const selected = [...state.apps];
  let available = [];
  let pending = null;
  dialog.innerHTML = `
    <div class="feedback-setup feedback-replay-setup">
      <p>Choose up to three apps. Orc keeps video in memory even when another app is in front. No audio. Nothing is saved or shared automatically.</p>
      <div>
        <div class="feedback-ask-setting-row">
          <span class="feedback-label">Apps on this computer</span>
          <button type="button" class="feedback-link" data-replay-refresh>Refresh list</button>
        </div>
        <ul class="feedback-replay-apps" data-replay-apps></ul>
        <orc-select size="compact" aria-label="Add an open app" data-replay-add></orc-select>
        <p class="settings-hint" role="status" data-replay-pending hidden></p>
      </div>
      <div class="feedback-ask-setting-row">
        <label class="feedback-label" for="feedback-replay-length">Replay length</label>
        <orc-select id="feedback-replay-length" aria-label="Replay length" size="compact" data-replay-length>
          ${[15, 30, 60, 120, 300].map(n => `<option value="${n}"${n === state.seconds ? ' selected' : ''}>${lengthLabel(n)}</option>`).join('')}
        </orc-select>
      </div>
      <p class="settings-hint" data-replay-limit></p>
      <div class="feedback-shortcut">
        <span class="feedback-label">Save front window</span>
        <span class="feedback-keys">${keys}</span>
        <a href="#settings/general/shortcut-feedback-replay">Change shortcut</a>
      </div>
      <p class="settings-hint">Only choose apps you’re allowed to record. Replay resumes when Orc opens and follows each app’s front window, including private tabs. Switching windows within an app clears its history.</p>
      <p class="feedback-error" role="alert" data-replay-error hidden></p>
    </div>
    <div slot="footer" class="feedback-dialog-actions feedback-replay-actions">
      <orc-button variant="ghost" data-replay-off${state.enabled ? '' : ' hidden'}>Turn off and clear</orc-button>
      <orc-button variant="ghost" data-replay-cancel>Cancel</orc-button>
      <orc-button variant="primary" data-replay-apply>${state.enabled ? 'Apply changes' : 'Turn on replay'}</orc-button>
    </div>`;
  const list = dialog.querySelector('[data-replay-apps]');
  const picker = dialog.querySelector('[data-replay-add]');
  const length = dialog.querySelector('[data-replay-length]');
  const apply = dialog.querySelector('[data-replay-apply]');
  const off = dialog.querySelector('[data-replay-off]');
  const notice = dialog.querySelector('[data-replay-pending]');
  const error = dialog.querySelector('[data-replay-error]');
  const choose = enabled => {
    // A stale picker entry must never prevent turning off capture.
    pending = { type: 'setReplay', enabled, seconds: enabled ? Number(length.value) : state.seconds,
      apps: enabled ? selected.map(app => app.id) : [] };
    post(pending);
  };
  const updateStatus = () => {
    error.textContent = state.error || state.shortcutError || '';
    error.hidden = !error.textContent;
    off.hidden = !state.enabled && !state.apps.length;
    off.textContent = state.enabled ? 'Turn off and clear' : 'Clear app list';
    apply.textContent = state.enabled ? 'Apply changes' : 'Turn on replay';
    apply.toggleAttribute('disabled', !selected.length);
    const removed = state.apps.filter(app => !selected.some(entry => entry.id === app.id));
    const message = state.enabled && removed.length
      ? `Replay is still on for ${removed.map(app => app.name).join(', ')}. ${selected.length ? 'Apply changes' : 'Choose Turn off and clear'} to stop it.`
      : state.saving ? 'Saving replay…' : '';
    if (notice.textContent !== message) notice.textContent = message;
    notice.hidden = !message;
    for (const [i, row] of [...list.children].entries()) {
      const app = state.apps.find(entry => entry.id === selected[i].id);
      const canSave = app?.state === 'buffering';
      row.querySelector('[data-replay-status]').textContent = !app ? 'Not active yet' : canSave
        ? `${clock(app.seconds)} in memory · ${mib(app.bytes)}` : app.error || stateLabels[app.state] || 'Unavailable';
      const save = row.querySelector('[data-replay-save]');
      save.hidden = !canSave;
      save.toggleAttribute('disabled', Boolean(state.saving));
    }
  };
  const updateLimit = () => {
    const seconds = Number(length.value || state.seconds);
    const cap = seconds * 2;
    const hint = state.enabled && seconds !== state.seconds ? 'Changing the length clears unsaved video.' : 'Busy scenes may shorten the replay.';
    dialog.querySelector('[data-replay-limit]').textContent = `Up to ${cap} MiB of compressed video per app${selected.length > 1 ? ` (${cap * selected.length} MiB total)` : ''}, plus the encoder. ${hint}`;
  };
  const updateList = () => {
    list.innerHTML = selected.map(app => `<li>
      <div><span class="feedback-label" title="${esc(app.id)}">${esc(app.name)}</span>
        <span class="settings-hint" data-replay-status></span></div>
      <orc-button size="compact" variant="secondary" data-replay-save hidden>Save replay</orc-button>
      <button type="button" class="feedback-link" data-replay-remove aria-label="Remove ${esc(app.name)}">Remove</button>
    </li>`).join('');
    const choices = available.filter(app => !selected.some(entry => entry.id === app.id));
    picker.hidden = selected.length >= 3;
    picker.innerHTML = `<option value="">${choices.length ? 'Add an open app…' : 'Open an app and refresh the list'}</option>`
      + choices.map(app => `<option value="${esc(app.id)}">${esc(app.name)}${choices.some(other => other.name === app.name && other.id !== app.id) ? ` (${esc(app.id)})` : ''}</option>`).join('');
    picker.value = '';
    picker.toggleAttribute('disabled', !choices.length);
    updateStatus();
    updateLimit();
  };
  picker.addEventListener('change', () => {
    const app = available.find(entry => entry.id === picker.value);
    if (!app || selected.length >= 3 || selected.some(row => row.id === app.id)) return;
    selected.push(app);
    updateList();
    if (picker.hidden) length.focus();
  });
  list.addEventListener('click', event => {
    const index = [...list.children].indexOf(event.target.closest('li'));
    if (index < 0) return;
    if (event.target.closest('[data-replay-save]')) post({ type: 'saveReplay', id: selected[index].id });
    if (event.target.closest('[data-replay-remove]')) {
      selected.splice(index, 1);
      updateList();
      picker.focus();
    }
  });
  length.addEventListener('change', updateLimit);
  dialog.querySelector('a').onclick = () => dialog.close();
  dialog.querySelector('[data-replay-cancel]').onclick = () => dialog.close();
  dialog.querySelector('[data-replay-refresh]').onclick = () => post({ type: 'replayList' });
  off.onclick = () => choose(false);
  apply.onclick = () => choose(true);
  // The 1 Hz status must never replace a focused button or an unsaved choice.
  const receive = event => {
    const detail = event.detail;
    if (detail?.type === 'replay-apps') {
      available = detail.apps.sort((a, b) => a.name.localeCompare(b.name));
      updateList();
    } else if (detail?.type === 'replay-state') {
      state = detail;
      updateStatus();
      if (state.error || state.shortcutError) pending = null;
      if (pending && state.enabled === pending.enabled && state.seconds === pending.seconds
          && state.apps.length === pending.apps.length && state.apps.every(app => pending.apps.includes(app.id))) dialog.close();
    } else if (detail?.type === 'saved') dialog.close();
  };
  window.addEventListener('orc-feedback', receive);
  dialog.addEventListener('close', () => {
    window.removeEventListener('orc-feedback', receive);
    dialog.replaceChildren();
  }, { once: true });
  updateList();
  dialog.show();
  post({ type: 'replayList' });
}

export const replayStamp = time => `${clock(time)}.${String(Math.round(time * 100) % 100).padStart(2, '0')}`;
const stepIcon = next => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path ${next ? '' : 'transform="translate(24 0) scale(-1 1)"'} d="M5 4l12 8-12 8zM20 4v16"/></svg>`;

export function replayPaneHtml(item, src, ask) {
  if (!item.hasVideo) return '<p class="feedback-warning">This replay’s video file is missing.</p>';
  return `<div class="feedback-player feedback-replay-player">
      <video class="feedback-video" controls playsinline preload="auto" src="${src}" aria-label="Saved replay"></video>
      <div class="feedback-replay-transport">
        <orc-icon-button size="compact" variant="secondary" label="Previous frame" data-step="-1">${stepIcon(false)}</orc-icon-button>
        <orc-icon-button size="compact" variant="secondary" label="Next frame" data-step="1">${stepIcon(true)}</orc-icon-button>
        <span class="feedback-time" data-replay-position></span>
        <a class="feedback-link" href="${src}" download="replay-${esc(item.id)}.mp4">Export MP4</a>
      </div>
      <p class="feedback-warning" data-replay-unavailable hidden>Can’t play this file here. Export the MP4 to open it in another player.</p>
    </div>
    <div class="feedback-replay-compose">
      <div class="feedback-replay-modes" role="group" aria-label="Respond to this frame">
        <button class="feedback-link" data-replay-mode="comment" aria-pressed="true">Comment</button>
        <button class="feedback-link" data-replay-mode="ask" aria-pressed="false">Ask Orc</button>
      </div>
      <form class="feedback-composer" data-replay-comment>
        <textarea name="comment" rows="1" placeholder="What happened here?" maxlength="4000" aria-label="Comment on this frame" required></textarea>
        <div class="feedback-composer-foot">
          <span class="feedback-composer-hint">Comments stay on this computer until you share them.</span>
          <orc-button variant="secondary" size="compact" type="submit" data-replay-post>Add comment</orc-button>
        </div>
      </form>
      <div data-replay-ask hidden>${ask}</div>
    </div>
    <ol class="feedback-replay-comments" data-replay-comments aria-label="Comments"></ol>`;
}

function frameNumber(video, item) {
  const last = Math.max(0, Math.round(item.elapsedSeconds * item.fps) - 1);
  return Math.min(last, Math.floor(video.currentTime * item.fps + 0.0001));
}

export function selectedFrame(video, item) {
  video.pause();
  if (video.seeking || video.readyState < 2 || !video.videoWidth) throw new Error('Wait for the frame to load, then try again.');
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(1280, video.videoWidth);
  canvas.height = Math.round(video.videoHeight * canvas.width / video.videoWidth);
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
  const frame = canvas.toDataURL('image/jpeg', 0.84).split(',')[1];
  return { frame, at: frameNumber(video, item) / item.fps, sessionId: item.id, shareReplay: true };
}

export function wireReplay(detail, item, { save, error, thread, draft }) {
  const video = detail.querySelector('video');
  const form = detail.querySelector('[data-replay-comment]');
  const comments = detail.querySelector('[data-replay-comments]');
  const ask = detail.querySelector('[data-replay-ask]');
  const input = form.elements.comment;
  input.value = draft.text || '';
  input.addEventListener('input', () => { draft.text = input.value; });
  const last = Math.max(0, Math.round(item.elapsedSeconds * item.fps) - 1);
  const position = () => frameNumber(video, item);
  const update = () => {
    const index = position();
    if (video.readyState && video.isConnected) draft.frame = index;
    detail.querySelector('[data-replay-position]').textContent = `${replayStamp(index / item.fps)} · Frame ${index + 1} of ${last + 1}`;
    for (const button of detail.querySelectorAll('[data-step]')) {
      button.toggleAttribute('disabled', video.readyState < 1 || (button.dataset.step === '1' ? index >= last : index === 0));
    }
  };
  const seek = index => {
    video.pause();
    // Seek inside the desired frame, not onto a rounded container boundary.
    video.currentTime = (Math.min(last, Math.max(0, index)) + 0.25) / item.fps;
    update();
  };
  for (const button of detail.querySelectorAll('[data-step]')) {
    button.addEventListener('click', () => seek(position() + Number(button.dataset.step)));
  }
  const restore = draft.frame;
  if (restore) video.addEventListener('loadedmetadata', () => seek(restore), { once: true });
  for (const name of ['timeupdate', 'loadedmetadata', 'seeked', 'pause']) video.addEventListener(name, update);
  video.addEventListener('error', () => { detail.querySelector('[data-replay-unavailable]').hidden = false; });
  update();
  const mode = (name, focus = true) => {
    draft.mode = name;
    form.hidden = name !== 'comment';
    ask.hidden = name !== 'ask';
    for (const button of detail.querySelectorAll('[data-replay-mode]')) {
      button.setAttribute('aria-pressed', String(name === button.dataset.replayMode));
    }
    if (focus) (form.hidden ? ask.querySelector('textarea') : input).focus();
  };
  if (draft.mode) mode(draft.mode, false);
  for (const button of detail.querySelectorAll('[data-replay-mode]')) {
    button.addEventListener('click', () => mode(button.dataset.replayMode));
  }
  detail.addEventListener('focusin', event => {
    if (event.target.matches('textarea')) video.pause();
  });
  ask.addEventListener('click', event => {
    const use = event.target.closest('[data-replay-use]');
    if (!use) return;
    const entry = thread()[Number(use.dataset.replayUse)];
    seek(Math.round(entry.at * item.fps));
    draft.text = input.value = [input.value, entry.answer].filter(Boolean).join('\n').slice(0, 4000);
    mode('comment');
  });
  const renderComments = () => {
    comments.innerHTML = item.transcript.map(line => `<li>
      <button class="feedback-link feedback-time" data-replay-seek="${Number(line.start)}">${replayStamp(line.start)}</button>
      <span>${esc(line.text)}</span>
      <button class="feedback-link" data-replay-remove-comment="${esc(line.id)}" aria-label="Remove comment at ${replayStamp(line.start)}">Remove</button>
    </li>`).join('');
  };
  renderComments();
  let busy = false;
  const write = async body => {
    if (busy) return;
    busy = true;
    try {
      await save(body);
      if (!body.remove && draft.text?.trim() === body.text) draft.text = input.value = '';
      renderComments();
    } catch (failure) { error(failure.message); }
    finally { busy = false; }
  };
  comments.onclick = event => {
    const button = event.target.closest('button');
    if (button?.hasAttribute('data-replay-seek')) seek(Math.round(Number(button.dataset.replaySeek) * item.fps));
    if (button?.dataset.replayRemoveComment) write({ remove: true, id: button.dataset.replayRemoveComment });
  };
  form.querySelector('[data-replay-post]').onclick = () => form.requestSubmit();
  form.onsubmit = event => {
    event.preventDefault();
    video.pause();
    const text = input.value.trim();
    if (text) write({ text, start: position() / item.fps });
  };
}
