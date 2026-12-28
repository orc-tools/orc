import { assetUrl } from './assets-state.js';
import { appendVideoFeedback, canAddFeedback } from './image-feedback.js';
import { setupVideoSections, videoVersion } from './video-sections.js';
import { sectionLabel, timestamp } from './video-timeline.js';
export { timestamp };

export function canAnnotateVideo(runId, asset) {
  return asset?.media === 'video' && !asset.isLiveStream && canAddFeedback(runId);
}

// Draw synchronously so playback, a seek or a change of target during encoding
// can't change the pixels associated with the note's timestamp.
export async function captureFrame(media, { type = 'image/png', maxSide = Infinity, quality } = {}) {
  const width = media?.videoWidth || media?.naturalWidth;
  const height = media?.videoHeight || media?.naturalHeight;
  if (!width || !height || media.seeking || media.readyState < 2) {
    throw new Error('Wait for the frame to load, then try again.');
  }
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, maxSide / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  canvas.getContext('2d').drawImage(media, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, type, quality));
  if (blob?.type !== type) throw new Error('Could not capture this frame. Try another position.');
  return blob;
}

export function setupVideoFeedback(modal, { pause, seek, close, frameStep }) {
  const toggle = modal.querySelector('.assets-annotate');
  const panel = modal.querySelector('#video-feedback');
  panel.innerHTML = `
    <div class="video-notes">
      <div class="video-sections" hidden></div>
      <label>Whole video<textarea rows="2" placeholder="What works or needs changing?"></textarea></label>
      <div class="video-frames"></div>
    </div>
    <div class="video-actions">
      <p role="alert" hidden></p>
      <button type="button" class="assets-fs-btn video-capture"></button>
      <button type="button" class="assets-fs-btn video-draft">Add to Chat</button>
    </div>`;
  const overall = panel.querySelector('textarea');
  const list = panel.querySelector('.video-frames');
  const capture = panel.querySelector('.video-capture');
  const submit = panel.querySelector('.video-draft');
  const error = panel.querySelector('[role=alert]');
  const sectionPanel = panel.querySelector('.video-sections');
  const strip = modal.querySelector('.video-timeline');
  const sections = setupVideoSections(modal, { pause, seek, frameStep, update, apply });
  // Keep unfinished notes through Close, but never restore them into another run or video.
  const drafts = new Map();
  let target = null;
  let draft = null;
  let pending = null;
  let openingChat = false;

  function updateCaptureLabel(time) {
    const stamp = timestamp(time);
    const editing = draft?.frames.some(frame => frame.stamp === stamp);
    capture.textContent = (editing ? 'Edit note at ' : 'Add frame at ') + stamp;
  }

  function update() {
    const hasNotes = Boolean(draft?.overall.trim() || draft?.frames.length || draft?.sections.length || draft?.edited.trim());
    toggle.textContent = hasNotes && panel.hidden ? 'Resume notes' : 'Annotate';
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
    submit.disabled = !hasNotes || Boolean(pending);
    capture.disabled = Boolean(pending);
    if (target) updateCaptureLabel(modal.querySelector('.assets-fs-stage video')?.currentTime || 0);
    if (hasNotes || draft?.selection) drafts.set(target.key, draft);
    else if (target?.key) drafts.delete(target.key);
  }

  function hide() {
    if (!openingChat) pending?.abort();
    pending = null;
    panel.hidden = true;
    if (!sectionPanel.hidden) {
      if (draft) sections.flush();
      sections.close();
      sectionPanel.hidden = true;
    }
    strip.removeAttribute('inert');
    for (const field of panel.querySelectorAll(':disabled')) field.disabled = false;
    error.hidden = true;
    for (const img of list.querySelectorAll('img')) URL.revokeObjectURL(img.src);
    list.replaceChildren();
    overall.value = '';
    overall.disabled = false;
    submit.textContent = 'Add to Chat';
    update();
  }

  function renderFrame(frame) {
    const row = document.createElement('div');
    row.className = 'video-frame';
    row.innerHTML = `
      <button type="button" class="video-jump" aria-label="Go to ${frame.stamp}"><img alt="">${frame.stamp}</button>
      <button type="button" class="video-remove" aria-label="Remove frame at ${frame.stamp}">Remove</button>
      <textarea rows="2" aria-label="Note at ${frame.stamp}" placeholder="What happens here?"></textarea>`;
    const img = row.querySelector('img');
    img.src = URL.createObjectURL(frame.file);
    const note = row.querySelector('textarea');
    note.value = frame.text;
    note.oninput = () => { frame.text = note.value; };
    row.querySelector('.video-jump').onclick = () => {
      pause();
      seek(frame.time);
    };
    row.querySelector('.video-remove').onclick = () => {
      draft.frames.splice(draft.frames.indexOf(frame), 1);
      URL.revokeObjectURL(img.src);
      row.remove();
      update();
      capture.focus();
    };
    list.append(row);
    return note;
  }

  function showTimeline() {
    if (panel.hidden || !draft || !target.duration || !target.version) return;
    if (sectionPanel.hidden) {
      sectionPanel.hidden = false;
      sections.open(target, draft, target.duration, target.time);
    } else sections.sync(target.time);
  }

  function openNotes(keepPlaying = false) {
    if (!target || !panel.hidden) return;
    if (!keepPlaying) pause();
    if (!draft) {
      target.requested = true;
      return;
    }
    panel.hidden = false;
    overall.value = draft.overall;
    draft.frames.forEach(renderFrame);
    if (!target.version) {
      error.textContent = 'Could not verify the video version. Reopen it to mark sections.';
      error.hidden = false;
    }
    showTimeline();
    update();
    if (!keepPlaying) capture.focus();
  }

  toggle.onclick = () => panel.hidden ? openNotes() : hide();
  overall.oninput = () => {
    draft.overall = overall.value;
    update();
  };

  async function apply(action) {
    if (pending) return;
    pause();
    const controller = new AbortController();
    pending = controller;
    strip.setAttribute('inert', '');
    error.hidden = true;
    update();
    try {
      await action(controller.signal);
    } catch (err) {
      if (!controller.signal.aborted) {
        error.textContent = err.message;
        error.hidden = false;
      }
    } finally {
      openingChat = false;
      if (pending === controller) {
        pending = null;
        strip.removeAttribute('inert');
        for (const field of panel.querySelectorAll('textarea, button')) field.disabled = false;
        if (!sectionPanel.hidden) sections.buttons();
        submit.textContent = 'Add to Chat';
        update();
      }
    }
  }

  capture.onclick = () => apply(async signal => {
    const video = modal.querySelector('.assets-fs-stage video');
    const time = video?.currentTime ?? 0;
    const stamp = timestamp(time);
    const existing = draft.frames.findIndex(frame => frame.stamp === stamp);
    if (existing >= 0) {
      list.children[existing].querySelector('textarea').focus();
      return;
    }
    const blob = await captureFrame(video, { type: 'image/jpeg', maxSide: 1920, quality: 0.92 });
    const file = new File([blob], 'frame-' + stamp.replace(/:/g, '-') + '.jpg', { type: blob.type });
    if (signal.aborted) return;
    const frame = { time, stamp, file, text: '' };
    draft.frames.push(frame);
    renderFrame(frame).focus();
  });

  submit.onclick = () => apply(async signal => {
    if (!sectionPanel.hidden) sections.flush();
    for (const field of panel.querySelectorAll('textarea, button')) field.disabled = true;
    submit.textContent = 'Adding…';
    const frames = [...draft.frames].sort((a, b) => a.time - b.time);
    const { asset, version } = target;
    const owner = asset.sourceMediaRun || asset.sourceRun || asset.planRun || target.runId;
    const place = asset.runFolder || asset.sourceRun || asset.planRun ? 'run folder' : 'checkout';
    const entries = [...frames, ...draft.sections.map(section => ({
      time: section.start, stamp: sectionLabel(section), text: section.text,
    }))].sort((a, b) => a.time - b.time);
    const caption = [
      'Video feedback · ' + target.path,
      draft.sections.length && `Source · ${owner} · ${place} · ${asset.blob ? 'git blob' : 'version'} ${version}`,
      draft.overall.trim(),
      ...entries.map(entry => ['[' + entry.stamp + ']', entry.text.trim()].filter(Boolean).join(' ')),
    ].filter(Boolean).join('\n');
    const { key, runId } = target;
    const focus = await appendVideoFeedback(runId, caption, frames.map(frame => frame.file), signal, () => {
      openingChat = true;
    });
    if (!focus || signal.aborted) return;
    drafts.delete(key);
    if (target?.key === key) {
      draft = null;
      close();
    }
    focus();
  });

  function sync(runId, asset, time, duration) {
    const url = canAnnotateVideo(runId, asset) ? assetUrl(runId, asset) : null;
    const id = url && runId + ':' + url;
    if (id !== (target?.id ?? null)) {
      hide();
      draft = null;
      target = id && { id, url, runId, asset, path: asset.path };
      if (target) {
        const source = target;
        videoVersion(modal.querySelector('.assets-fs-stage video')).then(version => {
          if (target !== source) return;
          source.version = version;
          source.key = id + ':' + version;
          draft = drafts.get(source.key) || { overall: '', frames: [], sections: [], edited: '', selection: null };
          update();
          if (source.requested) openNotes();
        });
      }
    }
    toggle.hidden = !id;
    if (target) {
      target.time = time;
      target.duration = Number.isFinite(duration) && duration > 0 ? duration : null;
      updateCaptureLabel(time);
      showTimeline();
    }
  }

  function key(event) {
    if (pending || !draft || !target.duration) return false;
    if (panel.hidden && /^[io]$/i.test(event.key)) openNotes(true);
    return !strip.hidden && sections.key(event);
  }

  return { sync, key, open: openNotes, reset: () => sync(null, null, 0) };
}
