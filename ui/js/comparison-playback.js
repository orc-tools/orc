import { frameSeconds } from './clip-player.js';

// Use presentation timestamps, not wall time or the user's capture setting.
// Average across frames because WebM timestamps can round to milliseconds.
function measureRate(track, signal) {
  const { video } = track;
  if (track.fps || !video.requestVideoFrameCallback) return;
  let first, handle;
  video.addEventListener('seeking', () => { first = null; }, { signal });
  function sample(_, frame) {
    if (track.fps || signal.aborted) return;
    first ??= frame;
    const frames = frame.presentedFrames - first.presentedFrames;
    if (frames >= 8) {
      const rate = frames / (frame.mediaTime - first.mediaTime);
      const nearest = [12, 15, 23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 90, 120]
        .sort((a, b) => Math.abs(a - rate) - Math.abs(b - rate))[0];
      if (Math.abs(rate - nearest) < 0.01 * nearest) {
        track.estimated = nearest;
        return;
      }
      first = frame;
    }
    handle = video.requestVideoFrameCallback(sample);
  }
  handle = video.requestVideoFrameCallback(sample);
  signal.addEventListener('abort', () => video.cancelVideoFrameCallback(handle));
}

function frameTarget(track, time, delta) {
  const fps = track.fps || track.estimated;
  // Derive each WebM timestamp from the frame index so rounding to the
  // container's millisecond clock doesn't accumulate error at 60 fps.
  return fps && /\.webm$/i.test(track.path)
    ? Math.round(1000 * frameSeconds(Math.round(time * fps) + delta, fps)) / 1000
    : time + frameSeconds(delta, fps);
}

export function comparisonPlayback(element, tracks, session, render, signal) {
  let locked = session.locked ?? true;
  let selected = tracks.find(t => t.side === session.side) || tracks.at(-1);
  let visible = false;
  let animation;
  const duration = track => Number.isFinite(track.video.duration) ? track.video.duration : 0;
  const available = () => tracks.filter(t => !t.failed);
  const longest = () => available().reduce((a, b) => duration(a) >= duration(b) ? a : b, selected);
  const clock = () => locked ? longest() : selected;
  const position = track => track.position ?? track.video.currentTime;
  const group = track => locked ? available() : [track];
  const playing = track => group(track).some(t => t.running);
  const atEnd = track => duration(track) && track.video.currentTime >= duration(track);
  const state = () => ({ locked, selected, playing: playing(selected), time: position(clock()),
    duration: duration(clock()), total: duration(longest()), rate: selected.video.playbackRate });

  function stop(list) {
    for (const track of list) {
      track.running = track.waiting = false;
      track.video.pause();
    }
  }

  function tick() {
    animation = null;
    if (signal.aborted) return;
    if (locked && playing(selected)) {
      // Elapsed seconds on the longest clip also cover the shorter clip's tail.
      const lead = longest();
      for (const track of available()) {
        if (track === lead || track.video.seeking || lead.video.seeking || track.waiting || lead.waiting) continue;
        const target = Math.min(duration(track), lead.video.currentTime);
        if (Math.abs(track.video.currentTime - target) > 0.075) {
          lead.video.pause();
          track.video.currentTime = target;
        }
      }
    }
    render(state());
    if (visible && !document.hidden && tracks.some(t => t.running)) animation = requestAnimationFrame(tick);
  }

  // Keep intent separate from the browser's paused flag. Buffering, hiding
  // Changes and a user pause all stop the decoder, but only the last cancels Play.
  function sync() {
    if (signal.aborted) return;
    const aligning = locked && available().some(t => t.running && t.video.seeking);
    const waiting = locked && available().some(t => t.waiting && t.running && !atEnd(t));
    for (const track of available()) {
      const video = track.video;
      if (!visible || document.hidden || !track.running || aligning || atEnd(track) || (waiting && !track.waiting)) {
        if (!video.paused) video.pause();
      } else if (video.paused) {
        const request = track.request = video.play();
        request.catch(error => {
          if (signal.aborted || track.request !== request || error.name === 'AbortError' || video.error) return;
          stop(group(track));
          sync();
        });
      }
    }
    cancelAnimationFrame(animation);
    tick();
  }

  function move(track, time) {
    if (!duration(track)) {
      track.pending = time;
      return;
    }
    const target = Math.min(duration(track), Math.max(0, time));
    track.position = track.running ? null : target;
    track.corrected = false;
    track.video.currentTime = target;
  }
  function seek(track, time) {
    selected = track;
    stop(group(track));
    for (const item of group(track)) move(item, time);
    sync();
  }
  function toggle(track = selected) {
    selected = track;
    if (playing(track)) stop(group(track));
    else {
      if (atEnd(clock())) seek(track, 0);
      for (const item of group(track)) {
        item.position = null;
        item.running = true;
      }
    }
    sync();
  }
  function lock(value) {
    if (value === locked) return;
    locked = value;
    if (locked) {
      for (const track of available()) {
        track.video.playbackRate = selected.video.playbackRate;
        track.running = selected.running;
        if (track !== selected) move(track, position(selected));
      }
    } else {
      for (const track of available()) if (atEnd(track)) track.running = false;
    }
    sync();
  }
  function speed(rate) {
    for (const track of group(selected)) track.video.playbackRate = rate;
    sync();
  }

  for (const track of tracks) {
    const video = track.video;
    const saved = session[track.side];
    track.running = saved?.running ?? true;
    track.pending = saved?.time;
    video.muted = saved?.muted ?? true;
    video.volume = saved?.volume ?? 1;
    video.playbackRate = saved?.rate ?? 1;
    measureRate(track, signal);
    video.addEventListener('loadedmetadata', () => {
      if (track.pending != null) move(track, track.pending);
      track.pending = null;
      sync();
    }, { signal });
    video.addEventListener('waiting', () => {
      track.waiting = track.running && !video.seeking;
      sync();
    }, { signal });
    for (const event of ['canplay', 'seeked', 'playing']) video.addEventListener(event, () => {
      track.waiting = false;
      // WebKit can finish a pending Play just after a paused seek. Restore
      // the requested frame once the decoder settles, without a seek loop.
      if (track.position != null && !track.corrected && !video.seeking
        && Math.abs(video.currentTime - track.position) > frameSeconds(0.5, track.fps)) {
        track.corrected = true;
        video.pause();
        video.currentTime = track.position;
      }
      sync();
    }, { signal });
    video.addEventListener('ended', () => {
      if (!locked || track === longest()) stop(group(track));
      sync();
    }, { signal });
    video.addEventListener('error', () => {
      track.failed = true;
      stop([track]);
      if (selected === track) selected = available()[0] || track;
      sync();
    }, { signal });
    video.src = track.url;
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  });
  observer.observe(element);
  document.addEventListener('visibilitychange', sync, { signal });
  signal.addEventListener('abort', () => {
    observer.disconnect();
    cancelAnimationFrame(animation);
    Object.assign(session, { side: selected.side, locked });
    for (const { side, video, running, pending, position } of tracks) {
      session[side] = { time: pending ?? position ?? video.currentTime, running, muted: video.muted, volume: video.volume, rate: video.playbackRate };
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  });

  return { state, toggle, seek, speed, lock,
    refresh() { render(state()); },
    step(delta) {
      seek(selected, frameTarget(selected, state().time, delta));
    },
    pause(track) { selected = track; stop(group(track)); sync(); },
    retry(track) {
      track.failed = false;
      track.video.load();
      if (locked) {
        track.running = selected.running;
        track.pending = position(selected);
        track.video.playbackRate = selected.video.playbackRate;
      }
      sync();
    },
  };
}
