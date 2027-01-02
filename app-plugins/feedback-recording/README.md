# Feedback recording

Talk through changes while you test a game or a website, or record isolated
call audio from Zoom or a Slack huddle with speaker labels and opt-in local
voice matching. Orc records one window, its app's sound and your microphone,
transcribes your voice locally and keeps the recording for review.
Ships with Orc and stays off until you turn it on in
Settings → Plugins.

On Windows 11, rerun the updated Windows installer to get the native recorder.
Enable Feedback recording, switch to the window and press Ctrl+Shift+R.
Windows captures that window and isolates audio to its process tree.
For a call, open the Zoom or Slack desktop window first. The transcript
distinguishes your mic from the remote audio. Assign individual speakers
by editing lines. Automatic voice matching is Mac-only. If Windows speech
recognition is unavailable, recording continues without a transcript.
Windows writes recording.mp4 for video and call.m4a for audio alone.

On Mac, recording a window needs Orc.app on macOS 13 or later (Apple Speech needs
macOS 26 for the live transcript). **Record call audio** requires Orc.app on
macOS 14.2 or later (using Core Audio process taps to isolate only Zoom or
Slack audio, stopping immediately if isolation fails). Any browser with a
microphone, such as Orc on a phone, can record a voice session instead:
Record voice on the Recordings screen (#recordings) records the microphone only,
never the screen, and transcribes with the browser's own speech recognition
where it has one.

## Save what just happened

Instant replay is **off by default**, independently of ordinary recording.
In the desktop app, open **Feedback → Instant replay** or search for **Set up
instant replay** in the command palette. Open an app, add it to the list and
choose **Turn on replay**. Choose up to three apps on this computer. The
default is two minutes; you can also keep 15 seconds, 30 seconds, one minute
or five minutes. macOS requires Screen Recording access. On Windows 11 Orc
uses Windows Graphics Capture with its normal recording indicator and needs
ffmpeg in Ubuntu to save.

Only choose apps you have permission to record. **Buffering is capture.**
Orc remembers the executable paths and length on this computer and resumes
when it opens. It captures the front eligible window of each chosen app, even
behind another app. This includes private tabs and sensitive content in that
window. It never falls back to the desktop or adds audio. A change of target
window, closing the app or hiding all its windows discards that app's history.
Changing the length clears all histories. **Turn off and clear** forgets the
apps and discards unsaved video; it leaves saved recordings alone.

Press **Ctrl+Shift+8** in a chosen window, or use **⌘K** (**Ctrl+K** on
Windows) in Orc and choose **Save replay of …**. Change the global key in
**Settings → Keyboard shortcuts → Save instant replay**. Orc writes no replay
media until you save. It targets 60 fps at up to 1920 × 1080, preserving the
window’s aspect ratio. Orc encodes H.264 at a target of 12 Mb/s and keeps up
to 2 MiB of compressed video per second per app in memory (240 MiB at two
minutes), plus the encoder and capture surfaces. The picker shows current
usage. Busy scenes or slow hardware can shorten a clip.

The saved replay opens in Recordings. Play it, step a frame at a time, **Export
MP4**, or add local comments. Select a comment's time to jump back to it.
**Ask with frame** shares one still, your question, comments and up to four
recent exchanges with your chosen model. **Use as comment** puts an answer
in a draft at the original frame. **Analyze feedback** shares comments and up
to six stills at those times for suggested runs. Review the proposals and
choose which to start. Replay never uses **Suggest runs when I stop** or
checks Wispr for matching speech.

## Check feedback against Wispr Notetaker

Connect Wispr Flow in Recordings. Start Notetaker manually alongside a window
or voice recording, then stop both. When you suggest runs on this computer,
Orc checks recent meetings over MCP for one visible match by start time,
duration when available and shared wording. Orc sends matching speech to the
same analysis model alongside the local transcript and any video frames.
It keeps the original transcript and playback times. Orc never uploads audio
to Wispr or calls the metered transcription API. Notetaker handles its own
recording and cloud storage.

If the match is ambiguous, offline or still processing, Orc uses the local
transcript. Choose **Re-summarize** from the recording menu once Wispr finishes,
before adding notes or starting runs. This checks Wispr again. Calls, imported
meetings and Scratchpad notes stay separate.

## Import from Wispr Flow

Recordings lists only what you import. Connect Wispr Flow, then choose
**Import…** beside it to pick from your 25 most recent meetings and 25 most
recent Scratchpad notes. Orc reads their titles when you open the picker and
saves the full text of each one you import. Delete removes Orc's copy and
leaves the original in Wispr Flow. Disconnecting keeps what you imported.

## Files

- `frontend.js`: setup, call acknowledgment/consent/cutoff
  dialogs, Settings → Plugins card, the global shortcut rows in
  Settings → Keyboard shortcuts, the Recordings screen, the editable feedback
  review list (with `review.js`), and Ask Orc.
- `replay.js`: app picker, palette actions, player, frame sharing and timed
  comments. The native desktop host owns the choices and in-memory history.
- `backend.py`, `review.py`, `wispr.py`: `/api/feedback-recording/*`, settings in
  `config.json` under `feedbackRecording` and `feedbackRecordingCall`, local
  `voice-profiles.json`, Wispr Flow OAuth & direct Streamable HTTP MCP client
  (`wispr.json` + Keychain tokens), saved sessions, `review.json` summarization
  & concurrent/dependent run launching, and read-only Ask Orc.
- `voice.js`: the browser voice session (microphone, speech recognition and
  uploads).
- `clock.js`: times, speaker display names, and labels shared by the page and
  the badge.
- `badge.html`, `badge.js`, `badge.css`: the floating badge, right-click menu,
  live transcript (including inline speaker labeling, single-line editing,
  separate Ask consent, and `Forget` voice controls), and live Ask Orc. Orc.app
  shows them in a floating panel over other apps; the backend serves them at
  `/api/feedback-recording/badge.html`.
- `fluid-diarizer/`: optional SwiftPM helper using FluidAudio CoreML speaker
  diarization (`~/.orc/feedback/bin/orc-fluid-diarizer`); Orc falls back to its
  built-in `Accelerate` acoustic embedding matcher when absent.

## Sessions on disk

Each recording is a folder `~/.orc/feedback/<session-id>/` (under `ORC_HOME`
when set):

- `session.json`: `{id, app, title?, bundleId, windowTitle, startedAt, endedAt,
  sources: {video, appAudio, mic}, state, stopReason, bytes}` plus for call
  sessions `{kind: "call", callApp: "zoom"|"slack", callAudioOff, consent,
  speakers}`. `state` is `recording`, `paused`, `call-stopped`, `saved` or
  `interrupted`; `stopReason` is `stopped`, `size-limit`, `low-disk` or
  `error`. Paused sessions also carry `pauseReason`, `pausedAt`,
  `pausedSeconds`, and `elapsedSeconds`. Times are ISO 8601 UTC.
- `recording.mp4`: a saved replay on either platform or a Windows window
  recording. A replay's `session.json` has `kind: "replay"`, `stopReason:
  "replay"`, `elapsedSeconds` and `fps`, with no window title or executable
  path. Its `transcript.jsonl` holds comments with equal start and end times.
- `recording.mov`: H.264 video of the window (at most 1920 px wide, 30 fps),
  with the app's sound and the microphone as separate AAC tracks. Absent when
  only audio sources were on and nothing was captured.
- `call.m4a`: fragmented AAC audio for call sessions (app audio + optional
  microphone).
- `voice.m4a`, `voice.webm` or `voice.ogg`: a browser voice session's audio,
  named in `session.json` as `voice`, beside `origin: "browser"`.
- `transcript.jsonl`: one finished line per row,
  `{id, start, end, text, speaker}` (with optional `speakerLabel`,
  `matchStatus`, `edited`, and `channel` for calls) with `start`/`end` in
  seconds from the start of the recording and `speaker` `"you"` or
  `"speaker-N"`.
- `app-transcript.jsonl`: optional separate on-device transcript of a window
  recording's app audio track (`channel: "app"`, `speaker: "computer"`,
  `speakerLabel: "Computer"`), kept local to the displayed transcript and
  merged in time order while dropping clear echoes on the microphone. Ask Orc
  and run suggestions continue to read only `transcript.jsonl`.
- `rapids-dialogue.jsonl`: optional local playback events for new macOS Orc
  Rapids window recordings with both mic and app audio. At stop, Orc reads
  the game's `user://orc-voice-<pid>.jsonl` for the captured process. Each
  playback has `startMs` (Unix time), `durationMs`, `speaker` and `text`.
  Orc keeps only overlapping events with movie-relative `start` and `end`
  in seconds, `speakerLabel` and `text`. A unique speaker matching both time
  and words replaces Computer in the saved view and copied text. Ambiguous
  or missing matches keep Computer. The original transcripts are unchanged.
- `speaker-embeddings.json`: local normalized per-speaker embeddings for
  opting in to save a voice profile.
- `~/.orc/feedback/voice-profiles.json` (mode `0600`): opted-in local speaker
  profiles (`id`, `label`, `embedding`, `sampleCount`, `backend`). **Forget**
  removes a profile here without touching any saved session's transcript.
- `review.json`: `{state, project, defaultLaunch, defaultComputer, items, groups, launches, notes?, revisions?, chat?}`
  holding summarized, code-grouped proposed runs, spoken corrections/withdrawals,
  request edits, group launch/computer overrides, launch progress, draft notes and revision replies.
  Under a saved session, GET `/review` refreshes progress and POST `/review`
  saves edits. POST `/revise` sends pending notes with the editable proposals.
  POST `/plan-chat` accepts `{message}` and sends plan text, selection state and the last
  12 exchanges to the default model. It saves the conversation with this recording.
  Only an edit request can revise plans. Draft notes, queued runs and started runs stay intact.
  POST `/start-group` accepts `{groupKey}` for one group. POST `/start` starts all remaining
  selected groups. Queued groups wait for their prerequisites to reach Ship.
  Starting a group never starts a prerequisite on its own.

## Ask Orc

`POST /api/feedback-recording/ask` accepts `{question, lines, model}` (plus
`sessionId` for call sessions, where `consent.askAgreed` must be `true`). It
strips speaker labels. A replay adds `{sessionId, shareReplay: true, at, frame,
previous}` with a timestamp in seconds, a base64 JPEG and recent text only.
Ask runs with no tools or workspace access and never creates tasks or runs.

A recording pauses at each 20 GB milestone or when the disk has under 2 GB
free, keeping what has been recorded until you choose **Resume** or **Finish
and save**. Below 2 GB free, Orc keeps polling the recording drive and enables
**Resume** once at least 2 GB is free. While paused, video, audio,
transcription and the timer pause together, and resuming keeps transcript
timestamps aligned without turning call audio back on after it has been
stopped. Orc removes disposable temporary files (`*.tmp`, `*.part`,
`*.partial`) after saving and on restart while protecting recoverable
recordings. A session left in `recording`, `paused` or `call-stopped` when
Orc.app starts again was cut short: Orc.app marks it `interrupted` and keeps
what was written. Confirming deletion removes the entire recording and reports
any files that could not be deleted (keeping `session.json` last so partial
failures stay visible). A browser voice session sends its finished lines every
few seconds and its audio when it stops; one left untouched for 15 minutes
reads as `interrupted`, with its lines but no audio.

## Backend API routes

- `GET/POST /api/feedback-recording/settings`: window/mic settings.
- `GET /api/feedback-recording/sessions/<id>/recording.mp4`: byte-range
  playback and export of a saved MP4.
- `POST /api/feedback-recording/sessions/<id>/comments`: add `{start, text}`
  or remove `{remove: true, id}` on a saved replay. The replay's `/summarize`
  requires `shareReplay: true` and rejects automatic requests.
- `GET/POST /api/feedback-recording/call-settings`: one-time call recording
  acknowledgment (`feedbackRecordingCall`).
- `GET/POST /api/feedback-recording/voices`, `POST …/voices/match`,
  `POST …/voices/<id>/forget`: opt-in local voice profile storage, clear-match
  evaluation (threshold `0.78`, margin `0.08`), and `Forget`.
- `POST /api/feedback-recording/sessions/<id>/speakers`: label or reset a
  numbered speaker during or after a call, and optionally save a consented
  voice profile.
- `POST /api/feedback-recording/sessions/<id>/transcript/<line-id>`: edit a
  line's text and/or reassign its speaker.
- `POST /api/feedback-recording/sessions/<id>/consent`: record `askAgreed`
  updates or immediate `stopCallAudio` consent cutoff.
- `POST /api/feedback-recording/sessions/<id>/rename`: set or clear the
  recording's optional display `title` while keeping `app`.
- `POST /api/feedback-recording/sessions/<id>/open` and `…/reveal`: open the
  saved media file in its default app or reveal the recording in Finder.
- `GET /api/feedback-recording/sessions/<id>/excerpts?purpose=finish|ask`:
  returns consent-gated transcript excerpts with speaker labels and voice IDs
  stripped.
- `GET /api/feedback-recording/sessions/<id>/call-audio`: streams `call.m4a`
  (or `recording.mov` fallback) with byte-range support.
- `GET/POST /api/feedback-recording/wispr*`: Wispr Flow OAuth connect/callback,
  disconnect, recent items to import (`/items`), and importing one (`/import`,
  `{key}`).
- `POST /api/feedback-recording/voice` (`{app}`),
  `POST …/sessions/<id>/voice/lines`, `…/voice/audio`, and `…/voice/finish`:
  browser voice session upload flow.

## Native bridge

The page talks to Orc.app through the `orcFeedback` script message handler,
on the main window and on the badge panel:

```js
window.webkit.messageHandlers.orcFeedback.postMessage(message)
```

Messages from the page:

- `{type: 'configure', enabled, shortcut, replayShortcut, sources, micDeviceId}`:
  sent when the plugin starts and after every save. Each shortcut is
  `{code, key, modifiers}` (`code` a `KeyboardEvent.code` such as `KeyR`,
  `modifiers` a subset of `control`, `option`, `shift`, `command`) or `null`.
  `enabled: false` unregisters both keys, stops replay and hides the idle badge.
  The badge stays hidden until requested with `openRecorder` or a recording
  starts, stays visible throughout a recording, and closes when saved.
- `{type: 'replayList'}`, `{type: 'setReplay', enabled, seconds, apps}` and
  `{type: 'saveReplay', id}`: main window only. `apps` holds selected executable
  paths from the picker. Only the last command or replay shortcut saves video.
- `{type: 'openRecorder'}`: main window only; shows the idle floating Record
  button until you start recording, hide it, or disable the plugin.
- `{type: 'hideRecorder'}`: hides the idle floating Record button without
  affecting an active recording.
- `{type: 'start'}`, `{type: 'stop'}`: the same as the global shortcut.
- `{type: 'startCall', callApp, includeMic, suggestOnStop, recordingAgreed,
  sharingAgreed}`: starts an isolated Zoom or Slack call audio capture on
  macOS 14.2+ after per-call consent.
- `{type: 'stopCallAudio'}`: immediately stops the Core Audio process tap,
  microphone, and automatic sharing, entering `call-stopped` (or staying
  `paused` when invoked during a pause).
- `{type: 'resume'}`: resumes a paused recording if at least 2 GB is free and
  an active source remains (advancing the 20 GB milestone when resuming from a
  size pause).
- `{type: 'finishCallLocally'}`, `{type: 'startMicOnly'}`: finishes a stopped
  or paused call locally or continues recording microphone only.
- `{type: 'openCallDialog'}`, `{type: 'openSetup'}`: badge panel only; brings
  Orc.app forward to open the requested dialog.
- `{type: 'status'}`: answered with a `state` event.
- `{type: 'devices'}`: answered with a `devices` event.
- `{type: 'capabilities'}`: answered with `{type: 'capabilities',
  callAudioSupported, fluidAudioAvailable}`.
- `{type: 'transcript', open}`: badge panel only; grows the panel to show the
  live transcript, or shrinks it back to the badge.
- `{type: 'resize', width, height}`: badge panel only; its content size in CSS
  pixels.

Events to the page, on both web views:

```js
window.dispatchEvent(new CustomEvent('orc-feedback', {detail}))
```

- `{type: 'state', state, session, pause?, error, callAudioSupported,
  fluidAudioAvailable}`: `state` is `idle`, `starting`, `recording`, `paused`,
  `call-stopped` or `stopping`; `session` is `{id, app, windowTitle,
  startedAt, sources, kind?, callApp?, callAudioOff?, consent?, speakers?,
  pausedAt?, pausedSeconds?, pauseReason?, elapsedSeconds?, nextSizeLimit?}`
  or `null`; `pause` (when `paused`) is `{reason, freeBytes, requiredFreeBytes,
  recordedBytes, limitBytes, nextLimitBytes, canResume}`; `error` a sentence
  for the person, or absent.
- `{type: 'line', sessionId, id, start, end, text, final, speaker?,
  speakerLabel?, matchStatus?, channel?}`: a transcript line, repeated as it
  grows; `final: true` once it is written to `transcript.jsonl`.
- `{type: 'devices', devices: [{id, name}]}`: microphones.
- `{type: 'replay-apps', apps: [{id, name}]}` and `{type: 'replay-state',
  enabled, seconds, apps, saving, error?, shortcutError?}`: desktop main windows
  only. Each status row adds `state`, `seconds`, `bytes` and any capture error.
- `{type: 'capabilities', callAudioSupported, fluidAudioAvailable}`: call-audio
  and diarizer capabilities.
- `{type: 'open-call-dialog'}`, `{type: 'open-setup'}`: badge right-click
  actions forwarded to the main window.
- `{type: 'saved', sessionId, stopReason}`: the session folder is complete.
- `{type: 'notice', sessionId, message}`: something the person should know
  while it keeps recording, such as the microphone dropping out.

The ordinary start/stop shortcut requires a different app in front. Instant
replay can capture Orc's own main window if you explicitly choose Orc. Neither
mode targets the floating badge or transcript panel.
