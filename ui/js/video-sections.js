import { sourceRate, headerEnd } from './video-rate.js';
import { assetsMenuAvailable, exportVideoClip } from './assets-menu.js';
import { previewClipSections } from './clip-player.js';
import { sameSection, sectionLabel, setupTimeline } from './video-timeline.js';

// Record the revision when the video is mounted, before a later render can
// replace the file at the same URL. Run files support Range but not HEAD.
const versions = new WeakMap();
export function videoVersion(video, { onRate, signal } = {}) {
  if (!video?.src) return Promise.resolve(null);
  if (!versions.has(video)) {
    const url = new URL(video.src);
    const blob = url.searchParams.get('blob');
    const revision = blob && !onRate ? Promise.resolve(blob)
      : fetch(url, { headers: { Range: 'bytes=0-' + (onRate ? headerEnd : 0) }, cache: 'no-store', signal }).then(response => {
        if (onRate && response.ok) {
          sourceRate(response, url, signal).then(rate => {
            if (!signal?.aborted && rate > 0 && rate <= 1000) onRate(rate);
          }).catch(() => {}); // A partial header may lack the timing table.
        } else response.body?.cancel();
        return blob || (response.ok ? response.headers.get('X-Orc-Video-Version') : null);
      }).catch(() => blob || null);
    versions.set(video, revision);
  }
  return versions.get(video);
}

function loadClips(key, duration) {
  try {
    const clips = JSON.parse(localStorage.getItem(key) || '[]');
    return clips.filter(c => Number.isFinite(c?.start) && Number.isFinite(c.end)
      && c.start >= 0 && c.end > c.start && c.end <= duration + 0.001);
  } catch { return []; }
}

export function setupVideoSections(modal, { seek, pause, frameStep, update, apply }) {
  const strip = modal.querySelector('.video-timeline');
  const panel = modal.querySelector('.video-sections');
  panel.innerHTML = `
    <div class="video-editor" hidden>
      <div class="video-heading"><strong>Selection</strong><span class="video-length"></span></div>
      <label>Comment on this section<textarea rows="2" placeholder="What should change here?"></textarea></label>
      <div class="video-tools">
        <button type="button" class="assets-fs-btn video-save-note">Save note</button>
        <button type="button" class="assets-fs-btn video-save-clip">Save clip</button>
      </div>
      <div class="video-heading"><strong>Preview edit</strong><span class="video-total"></span></div>
      <div class="video-tools" role="group" aria-label="Preview edit">
        <button type="button" class="assets-fs-btn" data-preview="original">Original</button>
        <button type="button" class="assets-fs-btn" data-preview="fast">2× speed</button>
        <button type="button" class="assets-fs-btn" data-preview="cut">Cut out</button>
      </div>
    </div>
    <p role="status"></p>
    <div class="video-saved" hidden>
      <div class="video-heading"><strong>Notes &amp; clips</strong>
        <button type="button" class="assets-explorer-link video-reel">Play clips</button>
      </div>
      <div class="video-entries"></div>
    </div>`;
  const editor = panel.querySelector('.video-editor');
  const comment = editor.querySelector('textarea');
  const noteButton = editor.querySelector('.video-save-note');
  const clipButton = editor.querySelector('.video-save-clip');
  const message = panel.querySelector('[role=status]');
  const saved = panel.querySelector('.video-saved');
  const entries = saved.querySelector('.video-entries');
  const reel = saved.querySelector('.video-reel');
  const previews = [...editor.querySelectorAll('[data-preview]')];
  const player = () => modal.querySelector('.assets-fs-stage video');
  const timeline = setupTimeline(strip, {
    pause, seek, change, replay, frameStep,
    positionNow: () => player()?.currentTime,
    thumbnailsReady: paintEntries,
  });
  let target, draft, duration, clips, storageKey, active;
  const match = () => draft.sections.find(note => sameSection(note, draft.selection));

  function previewLabel(button) {
    active = button;
    for (const item of [...previews, timeline.loop, reel]) {
      item.setAttribute('aria-pressed', String(button === item));
    }
    if (!draft?.selection) return;
    const length = draft.selection.end - draft.selection.start;
    const shorter = button?.dataset.preview === 'cut' ? length : button?.dataset.preview === 'fast' ? length / 2 : 0;
    editor.querySelector('.video-total').textContent = +Math.max(0, duration - shorter).toFixed(3) + ' s total';
  }

  function play(button, ranges) {
    const wasPlaying = button === active;
    pause();
    if (wasPlaying) return;
    const parts = ranges.filter(({ start, end }) => end > start);
    if (!parts.length) return;
    // Seeking first also mounts the shared player when the stage was idle.
    seek(parts[0].start);
    previewLabel(button);
    if (!previewClipSections(player(), parts, () => previewLabel(null))) previewLabel(null);
  }

  for (const button of previews) button.onclick = () => {
    const { start, end } = draft.selection;
    const kind = button.dataset.preview;
    play(button, [
      { start: Math.max(0, start - 1), end: start, rate: 1 },
      ...(kind === 'cut' ? [] : [{ start, end, rate: kind === 'fast' ? 2 : 1 }]),
      { start: end, end: Math.min(duration, end + 1), rate: 1 },
    ]);
  };
  reel.onclick = () => play(reel, clips);
  timeline.loop.onclick = () => play(timeline.loop, [draft.selection]);

  function buttons() {
    const existing = match();
    noteButton.textContent = existing ? 'Update note' : 'Save note';
    noteButton.disabled = !comment.value.trim() || existing?.text === comment.value.trim();
    const held = clips.some(item => sameSection(item, draft.selection));
    clipButton.textContent = held ? 'Clip saved' : 'Save clip';
    clipButton.disabled = !storageKey || held;
    const all = draft.selection?.start === 0 && draft.selection.end >= duration;
    panel.querySelector('[data-preview=cut]').disabled = all;
  }

  function select(range) {
    draft.selection = range && { start: range.start, end: range.end };
    timeline.select(draft.selection);
    editor.hidden = !range;
    comment.value = match()?.text || '';
    draft.edited = '';
    message.textContent = '';
    update();
    if (range) {
      editor.querySelector('.video-length').textContent = +(range.end - range.start).toFixed(3) + ' s';
      previewLabel(null);
      buttons();
    }
  }

  function flush() {
    const text = draft.edited.trim();
    if (!text || !draft.selection) return;
    const existing = match();
    if (existing) existing.text = text;
    else draft.sections.push({ ...draft.selection, text });
    draft.sections.sort((a, b) => a.start - b.start || a.end - b.end);
    draft.edited = '';
    render();
    update();
  }

  function change(range) {
    if (active) pause();
    flush();
    select(range);
  }

  function replay(entry) {
    change(entry);
    play(timeline.loop, [entry]);
  }

  function store(next) {
    try {
      if (next.length) localStorage.setItem(storageKey, JSON.stringify(next));
      else localStorage.removeItem(storageKey);
    } catch {
      message.textContent = 'Could not save clips on this device. Check browser storage.';
      return;
    }
    if (active === reel) pause();
    clips = next;
    render();
    message.textContent = clips.length ? 'Clips are saved on this device.' : '';
  }

  function row(entry, isClip) {
    const stamp = sectionLabel(entry);
    const item = document.createElement('div');
    item.className = 'video-entry';
    function action(label, title, onclick) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'assets-explorer-link';
      button.textContent = label;
      button.setAttribute('aria-label', title);
      button.onclick = onclick;
      item.append(button);
      return button;
    }
    const kind = isClip ? 'clip' : 'note';
    const loop = action(stamp, 'Loop ' + kind + ' at ' + stamp, () => replay(entry));
    const thumb = document.createElement('canvas');
    thumb.width = 160;
    thumb.height = 90;
    thumb.dataset.at = entry.start;
    thumb.setAttribute('aria-hidden', 'true');
    loop.prepend(thumb);
    if (isClip && assetsMenuAvailable() && !target.asset.blob && !target.asset.external
      && !target.asset.sourceMediaRun && !target.path.startsWith('/')) {
      action('MP4', 'Download MP4 at ' + stamp, () => apply(async signal => {
        message.textContent = 'Exporting clip…';
        try { await exportVideoClip(target.runId, target.asset, target.version, entry, signal); }
        finally { if (!signal.aborted) message.textContent = ''; }
      })).title = 'Download this clip as an MP4';
    }
    action('Remove', 'Remove ' + kind + ' at ' + stamp, () => {
      if (isClip) store(clips.filter(c => c !== entry));
      else {
        draft.sections = draft.sections.filter(note => note !== entry);
        if (sameSection(entry, draft.selection)) select(entry);
        render();
        update();
      }
      timeline.loop.focus();
    }).classList.add('video-remove');
    const text = document.createElement('div');
    text.textContent = isClip ? 'Clip ' + (clips.indexOf(entry) + 1) + ' · ' + +(entry.end - entry.start).toFixed(3) + ' s' : entry.text;
    item.append(text);
    entries.append(item);
  }

  function paintEntries() {
    for (const thumb of entries.querySelectorAll('canvas')) timeline.thumbnail(Number(thumb.dataset.at), thumb);
  }

  function render() {
    timeline.notes(draft.sections);
    saved.hidden = !(draft.sections.length || clips.length);
    reel.hidden = clips.length < 2;
    entries.replaceChildren();
    draft.sections.forEach(note => row(note, false));
    clips.forEach(clip => row(clip, true));
    paintEntries();
    buttons();
  }

  comment.onfocus = pause;
  comment.oninput = () => {
    draft.edited = comment.value;
    buttons();
    update();
  };
  noteButton.onclick = () => {
    flush();
    message.textContent = 'Section note ready to add to Chat.';
  };
  clipButton.onclick = () => store([...clips, { ...draft.selection }]);

  function open(source, notes, length, time) {
    target = source;
    draft = notes;
    duration = Math.round(length * 1000) / 1000;
    storageKey = 'orcVideoClips:' + target.key;
    clips = loadClips(storageKey, duration);
    timeline.open(target.url, duration, time);
    select(draft.selection);
    render();
  }

  function close() {
    if (!draft) return;
    if (active) pause();
    timeline.close();
    entries.replaceChildren();
    target = draft = active = null;
  }

  return { open, close, flush, buttons, sync: timeline.sync, key: timeline.key };
}
