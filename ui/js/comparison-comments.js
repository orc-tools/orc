import { keepRecent, toast } from './core.js';
import { appendVideoFeedback, canAddFeedback } from './image-feedback.js';
import { captureFrame, timestamp } from './video-feedback.js';
import { videoVersion } from './video-sections.js';
import { ICON_FRAME_BACK } from './assets-stream-player.js';

// Closing the panel removes the comparison. Keep the other side's unfinished comment
// with the same recording revision when the reader comes back.
const unfinished = new Map();

function decodedFrame(video, signal) {
  if (!video.seeking && video.readyState >= 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const wait = new AbortController();
    function finish(error) {
      clearTimeout(timeout);
      wait.abort();
      if (error) reject(error);
      else resolve();
    }
    const failed = () => finish(new Error('That frame isn’t ready. Try again.'));
    const timeout = setTimeout(failed, 5000);
    for (const event of ['seeked', 'loadeddata']) video.addEventListener(event, () => {
      if (!video.seeking && video.readyState >= 2) finish();
    }, { signal: wait.signal });
    video.addEventListener('error', failed, { signal: wait.signal });
    signal.addEventListener('abort', failed, { signal: wait.signal });
  });
}

// A draft owns its captured pixels. Moving the playhead, folding Comments
// or reading the other side never changes the frame underneath the text.
export function comparisonComments(panel, runId, name, tracks, player, session, signal) {
  const pane = panel.querySelector('.cv-comments');
  const status = panel.querySelector('[role=status]');
  pane.innerHTML = `<div class="cv-row"><strong>Comments</strong>
      <button class="diff-tool cv-close" aria-label="Close comments" type="button">
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m6 6 12 12M18 6 6 18"/></svg>
      </button></div>
    <div class="cv-frame" role="img"></div>
    <div class="cv-row cv-place"><strong></strong><button class="diff-tool cv-jump" type="button">${ICON_FRAME_BACK}<time></time></button></div>
    <textarea rows="2" placeholder="What happens here?"></textarea>
    <div class="cv-actions"><button type="button" class="diff-tool cv-cancel">Cancel</button>
      <button type="button" class="cv-add">Add to Chat</button></div>`;
  const field = pane.querySelector('textarea');
  const thumb = pane.querySelector('.cv-frame');
  const add = pane.querySelector('.cv-add');
  const jump = pane.querySelector('.cv-jump');
  const drafts = {};
  let url, current, pending, openingChat;

  function busy(value) {
    for (const button of pane.querySelectorAll('button, textarea')) button.disabled = value;
    for (const track of tracks) track.comment.disabled = value || track.failed;
    add.disabled = value || !field.value.trim();
  }
  function close(discard) {
    if (discard) {
      unfinished.delete(current.draftKey);
      delete drafts[current.side];
    }
    session.open = null;
    pane.hidden = true;
    URL.revokeObjectURL(url);
    current.comment.setAttribute('aria-expanded', 'false');
    current.comment.focus({ preventScroll: true });
    status.textContent = '';
  }
  function show(track, focus) {
    const { stamp, file, text } = drafts[track.side];
    current = track;
    session.open = track.side;
    for (const item of tracks) item.comment.setAttribute('aria-expanded', String(item === track));
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    thumb.style.backgroundImage = `url("${url}")`;
    thumb.setAttribute('aria-label', `${track.label} frame at ${stamp}`);
    pane.querySelector('.cv-place strong').textContent = track.label;
    jump.querySelector('time').textContent = stamp;
    jump.setAttribute('aria-label', `Return to ${track.label} at ${stamp}`);
    field.setAttribute('aria-label', `Comment on ${track.label} at ${stamp}`);
    field.value = text;
    pane.hidden = false;
    busy(false);
    if (focus) field.focus();
  }
  for (const track of tracks) {
    track.comment.hidden = !canAddFeedback(runId);
    const revision = videoVersion(track.video, {
      signal,
      onRate: track.fps ? null : rate => { track.fps = rate; player.refresh(); },
    }).then(version => {
      if (signal.aborted) return;
      track.draftKey = JSON.stringify([runId, name, track.side, track.url, version]);
      const draft = unfinished.get(track.draftKey);
      if (draft) {
        drafts[track.side] = draft;
        if (session.open === track.side && !track.comment.hidden) show(track, false);
      }
      return version;
    });
    track.comment.onclick = async () => {
      if (pending || !canAddFeedback(runId)) return;
      player.pause(track);
      status.textContent = '';
      if (drafts[track.side]) return show(track, true);
      const { video, side } = track;
      const time = video.currentTime;
      const stamp = timestamp(time);
      const job = pending = new AbortController();
      busy(true);
      try {
        const version = await revision;
        if (job.signal.aborted) return;
        if (drafts[side]) return show(track, true);
        await decodedFrame(video, job.signal);
        if (job.signal.aborted) return;
        if (video.currentTime !== time || !video.paused) throw new Error('The frame changed. Pause and try again.');
        const blob = await captureFrame(video);
        if (job.signal.aborted) return;
        const file = new File([blob], `${side}-${stamp.replace(/:/g, '-')}.png`, { type: blob.type });
        drafts[side] = { time, stamp, version, file, text: '' };
        keepRecent(unfinished, track.draftKey, drafts[side], 16);
        show(track, true);
      } catch (error) {
        if (!job.signal.aborted) status.textContent = error.message;
      } finally {
        pending = null;
        busy(false);
      }
    };
  }
  pane.querySelector('.cv-cancel').onclick = () => close(true);
  pane.querySelector('.cv-close').onclick = () => close(!field.value.trim());
  field.oninput = () => {
    drafts[current.side].text = field.value;
    add.disabled = !field.value.trim();
  };
  jump.onclick = () => player.seek(current, drafts[current.side].time);
  add.onclick = async () => {
    if (pending || !canAddFeedback(runId)) return;
    const { side, label, owner, path, runFolder } = current;
    const { text, stamp, version, file } = drafts[side];
    const caption = [
      `${name} · ${label} [${stamp}]`,
      `${owner} · ${runFolder ? 'run folder' : 'checkout'} · ${path}${version ? ' · version ' + version : ''}`,
      text.trim(),
    ].join('\n');
    const job = pending = new AbortController();
    status.textContent = '';
    busy(true);
    add.textContent = 'Adding…';
    try {
      const focus = await appendVideoFeedback(runId, caption, [file], job.signal, () => { openingChat = true; });
      if (!focus || job.signal.aborted) return;
      close(true);
      panel.closest('dialog')?.close();
      focus();
    } catch (error) {
      if (job.signal.aborted) return;
      if (signal.aborted) toast('Couldn’t add your comment. Reopen Comments in Pull request to try again.');
      else status.textContent = error.message || 'Couldn’t add this comment. Try again.';
    } finally {
      openingChat = false;
      pending = null;
      add.textContent = 'Add to Chat';
      busy(false);
    }
  };
  signal.addEventListener('abort', () => {
    if (!openingChat) pending?.abort();
    if (url) URL.revokeObjectURL(url);
  });
}
