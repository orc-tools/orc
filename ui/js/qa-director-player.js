// Walkthrough tab player mounted inside Orc's QA window (/qa/<run-id>).

export const esc = text => String(text ?? '').replace(/[&<>"']/g, ch => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
));

export function formatTime(ms) {
  const secs = Math.max(0, Math.round(Number(ms || 0) / 1000));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function mediaUrl(runId, relPath) {
  const encoded = String(relPath || '').split('/').map(encodeURIComponent).join('/');
  return `/api/qa-director/runs/${encodeURIComponent(runId)}/media/${encoded}`;
}

function videoDownload(runId, relPath, fileName) {
  return relPath
    ? `<a class="qad-btn" href="${mediaUrl(runId, relPath)}" download="${esc(fileName)}">Download .mp4</a>`
    : '';
}

export async function apiJson(path, options = {}) {
  const resp = await fetch(path, {
    cache: 'no-store',
    headers: options.body ? { 'Content-Type': 'application/json' } : undefined,
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
  return data;
}

export function selectedFilm(detail, selection) {
  if (!selection.email) return detail?.manifest;
  return detail?.recordings?.find(f => f.email === selection.email)
    || { email: selection.email, label: selection.email };
}

export function filmSummary(film) {
  const s = film.summary;
  if (s) return [`${s.passed || 0} pass`, s.warned && `${s.warned} warn`,
    s.blocked && `${s.blocked} blocked`, s.failed && `${s.failed} fail`].filter(Boolean).join(', ');
  return ['Loaded', 'Blocked', 'Failed'].map(v => {
    const count = film.chapters?.filter(c => c.verdict === v).length;
    return count && `${count} ${v.toLowerCase()}`;
  }).filter(Boolean).join(', ');
}

export function mountDirectorStage(container, { runId, selection = {}, guided, getQaData, onStepSelect, onStepVerdictsApplied, onChanged } = {}) {
  const state = {
    runId,
    detail: null,
    loading: true,
    error: '',
    notice: '',
    subtab: 'actions',
    dualMode: false,
    playbackRate: 1,
    activeChapterId: null,
    pendingSeekMs: null,
    applyingVerdicts: false,
    liveTick: 0,
    destroyed: false,
  };

  let pollTimer = null;

  function schedulePoll() {
    clearTimeout(pollTimer);
    if (state.destroyed || !state.runId) return;
    const isRecording = Boolean(state.detail?.recording || state.detail?.queued);
    pollTimer = setTimeout(() => load({ quiet: true }), isRecording ? 750 : 6000);
  }

  async function load({ quiet = false } = {}) {
    if (state.destroyed || !state.runId) return;
    if (!quiet) {
      state.loading = true;
      render();
    }
    try {
      const detail = await apiJson(`/api/qa-director/runs/${encodeURIComponent(state.runId)}`);
      if (state.destroyed) return;
      if (quiet && !state.loading && !state.error && !state.notice && !detail.recording &&
          JSON.stringify(detail) === JSON.stringify(state.detail)) return schedulePoll();
      state.detail = detail;
      state.error = '';
      state.loading = false;
      state.liveTick = Date.now();
      render();
      onChanged?.(detail);
      schedulePoll();
    } catch (err) {
      if (state.destroyed) return;
      state.loading = false;
      state.error = err.message;
      render();
      schedulePoll();
    }
  }

  async function trigger(endpoint, body = {}) {
    state.error = '';
    state.notice = '';
    render();
    try {
      const res = await apiJson(`/api/qa-director/runs/${encodeURIComponent(state.runId)}/${endpoint}`, {
        method: 'POST',
        body,
      });
      if (res.brief) {
        state.notice = `Saved failure brief to ${res.briefPath}.`;
      } else if (res.media) {
        state.notice = `Attached ${res.media} to pr-body.md.`;
      }
      await load({ quiet: true });
    } catch (err) {
      state.error = err.message;
      render();
    }
  }

  async function sendControl(action, payload = {}) {
    try {
      await apiJson(`/api/qa-director/runs/${encodeURIComponent(state.runId)}/control`, {
        method: 'POST',
        body: { action, payload },
      });
      await load({ quiet: true });
    } catch (err) {
      state.error = err.message;
      render();
    }
  }

  function applySeek(ms) {
    const vid = container.querySelector('.qad-video-main');
    if (vid) {
      vid.currentTime = Math.max(0, Number(ms || 0) / 1000);
      vid.play().catch(() => {});
      state.pendingSeekMs = null;
    } else {
      state.pendingSeekMs = ms;
    }
  }

  function pendingVerdictChapters() {
    if (guided?.()) return [];
    const qaSteps = getQaData?.()?.steps || [];
    const byId = new Map(qaSteps.map(s => [s.id, s]));
    return (state.detail?.manifest?.chapters || []).filter(ch => {
      if (ch.verdict !== 'pass' && ch.verdict !== 'fail') return false;
      const step = byId.get(ch.stepId);
      return Boolean(step && !step.result?.verdict && step.hash);
    });
  }

  async function acceptVerdicts() {
    const qaSteps = getQaData?.()?.steps || [];
    const byId = new Map(qaSteps.map(s => [s.id, s]));
    const candidates = pendingVerdictChapters();
    if (!candidates.length || state.applyingVerdicts) return;
    state.applyingVerdicts = true;
    state.error = '';
    render();
    let applied = 0;
    try {
      for (const ch of candidates) {
        if (guided?.()) break;
        const step = byId.get(ch.stepId);
        if (!step) continue;
        const resp = await fetch(`/runs/${encodeURIComponent(state.runId)}/qa`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verdict',
            step: step.id,
            verdict: ch.verdict,
            hash: step.hash,
          }),
        });
        if (!resp.ok) {
          const err = await resp.json().catch(() => ({}));
          throw new Error(err.error || `HTTP ${resp.status}`);
        }
        applied++;
      }
      state.notice = `Applied ${applied} Auto-QA verdict${applied === 1 ? '' : 's'} to the QA checklist.`;
      await onStepVerdictsApplied?.();
    } catch (err) {
      state.error = err.message;
    } finally {
      state.applyingVerdicts = false;
      render();
    }
  }

  function renderSubtabContent(detail) {
    const manifest = detail.manifest || {};
    if (state.subtab === 'console') {
      const ce = detail.consoleErrors || [];
      const ne = detail.networkErrors || [];
      if (!ce.length && !ne.length) {
        return '<div class="qad-notice">Zero console errors or failed HTTP responses recorded.</div>';
      }
      return `<div class="qad-panel-list">
        ${ce.map(err => `<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${err.offsetMs}">${formatTime(err.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">${esc(err.level)}</span>
          <span>${esc(err.text)}</span>
        </div>`).join('')}
        ${ne.map(err => `<div class="qad-event-row">
          <button type="button" class="qad-time-btn" data-seek="${err.offsetMs}">${formatTime(err.offsetMs)}</button>
          <span class="qad-badge qad-badge-fail">HTTP ${esc(err.status || 'ERR')}</span>
          <span>${esc(err.method)} ${esc(err.url)}</span>
        </div>`).join('')}
      </div>`;
    }

    if (state.subtab === 'before-after') {
      const ba = manifest.beforeAfter;
      if (!ba || ba.state !== 'ready') {
        const canCompare = Boolean(manifest.video && detail.main?.url);
        return `<div class="qad-empty">
          <p>${manifest.video
            ? (detail.main?.url
              ? 'Replay the recorded walkthrough trace against Main and render a synchronized side-by-side video diff.'
              : 'Start the Main app server in the QA rail first to generate a synchronized Before / After video diff.')
            : 'Record a walkthrough first to generate a Before / After diff.'}</p>
          <button type="button" class="qad-btn" data-act="before-after" ${canCompare ? '' : 'disabled'}>Record Before / After diff</button>
        </div>`;
      }
      return `<div class="qad-stage">
        <div class="qad-actions">
          <button type="button" class="qad-chip-btn ${!state.dualMode ? 'is-active' : ''}" data-act="ba-mode" data-dual="0">Composite side-by-side MP4</button>
          <button type="button" class="qad-chip-btn ${state.dualMode ? 'is-active' : ''}" data-act="ba-mode" data-dual="1">Dual lockstep players</button>
          ${videoDownload(state.runId, ba.video, 'before-after.mp4')}
        </div>
        ${state.dualMode ? `<div class="qad-dual-grid">
          <div class="qad-dual-pane">
            <h3>Before (main)</h3>
            <video class="qad-video qad-dual-before" controls playsinline preload="metadata" src="${mediaUrl(state.runId, ba.beforeVideo)}"></video>
          </div>
          <div class="qad-dual-pane">
            <h3>After (branch)</h3>
            <video class="qad-video qad-dual-after" controls playsinline preload="metadata" src="${mediaUrl(state.runId, ba.afterVideo)}"></video>
          </div>
        </div>` : `<div class="qad-video-wrap">
          <video class="qad-video" controls playsinline preload="metadata" src="${mediaUrl(state.runId, ba.video)}"></video>
        </div>`}
      </div>`;
    }

    if (state.subtab === 'break-it') {
      const bi = manifest.breakIt;
      if (!bi || bi.state !== 'ready') {
        return `<div class="qad-empty">
          <p>Run the exploratory Break-It pass (phone reflow, keyboard traversal, double-click, and reload checks) against this worktree.</p>
          <button type="button" class="qad-btn" data-act="break-it">Run Break-It pass</button>
        </div>`;
      }
      const findings = bi.findings || [];
      if (!findings.length) {
        return `<div class="qad-notice">All Break-It probes passed cleanly (${formatTime(bi.durationMs)}): no phone overflow, runtime errors, double-click crashes, or reload failures found.</div>`;
      }
      return `<div class="qad-panel-list">
        ${findings.map(f => `<div class="qad-finding">
          <div class="qad-finding-head">
            <div>
              <strong>${esc(f.title)}</strong>
              <div class="qad-finding-sub">${esc(f.probe)} · ${esc(f.route)} · ${formatTime(f.startMs)}</div>
            </div>
            <div class="qad-actions">
              <span class="qad-badge qad-badge-fail">${esc(f.severity)}</span>
              ${f.spec ? `<button type="button" class="qad-btn" data-copy-spec="${esc(f.spec)}">Copy Playwright spec</button>` : ''}
              ${videoDownload(state.runId, f.clip, `break-it-${f.id}.mp4`)}
              ${!detail.isReview ? `<button type="button" class="qad-btn" data-send-failure="${esc(f.id)}">Send to Build</button>` : ''}
            </div>
          </div>
          <div class="qad-finding-detail">${esc(f.detail)}</div>
          ${f.clip ? `<video class="qad-video" controls playsinline preload="metadata" src="${mediaUrl(state.runId, f.clip)}"></video>` : ''}
        </div>`).join('')}
      </div>`;
    }

    const actions = detail.actions || [];
    if (!actions.length) {
      return '<div class="qad-notice">No browser actions recorded yet.</div>';
    }
    return `<div class="qad-panel-list">
      ${actions.map(act => `<div class="qad-event-row">
        <button type="button" class="qad-time-btn" data-seek="${act.offsetMs}">${formatTime(act.offsetMs)}</button>
        <span class="qad-badge">${esc(act.kind)}</span>
        <span>${esc(act.detail)}</span>
      </div>`).join('')}
    </div>`;
  }

  const triggerRecord = () => selection.email
    ? trigger('record-accounts', { email: selection.email })
    : trigger('record');

  function render() {
    if (state.destroyed) return;
    if (state.loading && !state.detail) {
      container.innerHTML = '<div class="qad-notice">Loading Walkthrough…</div>';
      return;
    }
    const d = state.detail;
    if (!d) {
      container.innerHTML = `<div class="qad-notice qad-notice-error">${esc(state.error || 'Could not load the walkthrough.')}</div>`;
      return;
    }
    const manifest = selectedFilm(d, selection) || {};
    const signed = Boolean(selection.email);
    const films = [...(d.recordings || [])];
    if (signed && !films.includes(manifest)) films.push(manifest);
    const errors = films.filter(f => f.error && f.email !== selection.email);
    const hasVideo = (signed || manifest.state === 'ready') && Boolean(manifest.video);
    const live = d.live;
    const isRecording = Boolean(d.recording || d.queued);
    const isPaused = Boolean(live?.paused);
    const chapters = manifest.chapters || [];
    const canRecord = signed ? d.canUseAccounts && d.pageCount : Boolean(d.app?.url || (d.steps || []).some(s => s.url));
    const canAttach = hasVideo && Boolean(d.hasPrBody);
    const biCount = (manifest.breakIt?.findings || []).length;
    const pendingVerdicts = pendingVerdictChapters();

    container.innerHTML = `<div class="qad-stage">
      <div class="qad-bar">
        <div class="qad-bar-meta">
          <strong>Auto-QA Walkthrough</strong>
          ${films.length ? `<select class="qad-btn" aria-label="Walkthrough account">
            <option value="">Signed out</option>
            ${films.map(f => `<option value="${esc(f.email)}" ${selection.email === f.email ? 'selected' : ''}>${esc(f.label === f.email ? f.email : f.label + ' · ' + f.email)}${f.error ? ' · Retry' : ''}</option>`).join('')}
          </select>` : ''}
          ${hasVideo ? ` · ${formatTime(manifest.durationMs)} · ${filmSummary(manifest)}` : ''}
        </div>
        <div class="qad-actions">
          <button type="button" class="qad-btn qad-btn-primary" data-act="record" ${isRecording || !canRecord ? 'disabled' : ''}>
            ${isRecording ? (d.queued ? 'Queued…' : 'Recording…') : (signed && manifest.error ? 'Retry' : hasVideo ? 'Re-film' : 'Run Auto-QA')}
          </button>
          ${signed ? '' : `${pendingVerdicts.length ? `<button type="button" class="qad-btn" data-act="accept-verdicts" ${state.applyingVerdicts ? 'disabled' : ''}>Accept ${pendingVerdicts.length} verdict${pendingVerdicts.length === 1 ? '' : 's'}</button>` : ''}
          <button type="button" class="qad-btn" data-act="before-after" ${isRecording || !hasVideo || !d.main?.url ? 'disabled' : ''}>Before / After</button>
          <button type="button" class="qad-btn" data-act="break-it" ${isRecording || !canRecord ? 'disabled' : ''}>Break it</button>
          <button type="button" class="qad-btn" data-act="attach-pr" ${!canAttach ? 'disabled' : ''}>Attach to PR</button>`}
        </div>
      </div>

      ${state.error ? `<div class="qad-notice qad-notice-error" role="status">${esc(state.error)}</div>` : ''}
      ${state.notice ? `<div class="qad-notice" role="status">${esc(state.notice)}</div>` : ''}
      ${manifest.error && !state.error ? `<div class="qad-notice qad-notice-error">${esc(manifest.error)}${signed && hasVideo ? ' Showing the previous video.' : ''}</div>` : ''}

      ${!isRecording && errors.length ? `<div class="qad-notice" role="status">
        Recording failed for ${errors.map(f => esc(f.label)).join(', ')}. Choose the account above to retry.
      </div>` : ''}
      ${d.accountJob ? `<div role="status" class="qad-notice">Recording ${esc(d.accountJob.label)} · ${d.accountJob.number} of ${d.accountJob.total}</div>` : ''}
      ${isRecording && !d.accountJob && !signed ? `<section class="qad-live-box" aria-label="Live QA browser stream">
        <div class="qad-live-head">
          <span class="qad-live-status">
            <span class="qad-dot ${isPaused ? 'is-paused' : ''}"></span>
            ${isPaused ? 'Paused for manual takeover' : (d.queued ? 'Waiting in queue…' : `Recording · ${esc(live?.currentStepTitle || live?.mode || 'Starting…')}`)}
            ${live?.elapsedMs ? ` · ${formatTime(live.elapsedMs)}` : ''}
          </span>
          <div class="qad-actions">
            ${d.recording ? (isPaused
              ? '<button type="button" class="qad-btn qad-btn-primary" data-ctrl="resume">Resume Auto-QA</button>'
              : '<button type="button" class="qad-btn" data-ctrl="pause">Pause & take over</button>') : ''}
            ${d.recording ? '<button type="button" class="qad-btn qad-btn-danger" data-ctrl="stop">Stop</button>' : ''}
          </div>
        </div>
        <img class="qad-live-frame ${isPaused ? 'is-paused' : ''}" alt="Live QA browser view" src="${mediaUrl(state.runId, 'live-frame.jpg')}?t=${state.liveTick}" />
        ${isPaused ? `<div class="qad-takeover-bar">
          <input class="qad-input" type="text" data-takeover-text placeholder="Type into focused element and press Enter…" />
          <button type="button" class="qad-btn" data-ctrl-type="1">Send text</button>
          <button type="button" class="qad-btn" data-ctrl-press="Enter">Enter</button>
          <button type="button" class="qad-btn" data-ctrl-press="Tab">Tab</button>
          <button type="button" class="qad-btn" data-ctrl-press="Escape">Esc</button>
        </div>` : ''}
      </section>` : ''}

      ${hasVideo ? `<section class="qad-video-wrap" aria-label="Recorded walkthrough">
        <video class="qad-video qad-video-main" controls playsinline preload="metadata" src="${mediaUrl(state.runId, manifest.video)}"></video>
        <div class="qad-video-bar">
          <span>Speed:
            ${[0.5, 1, 1.5, 2].map(r => `<button type="button" class="qad-chip-btn ${state.playbackRate === r ? 'is-active' : ''}" data-rate="${r}">${r}×</button>`).join(' ')}
          </span>
          <span>
            ${videoDownload(state.runId, manifest.video, 'qa-walkthrough.mp4')}
          </span>
        </div>
        ${chapters.length ? `<div class="qad-scrub-strip" aria-label="Walkthrough chapters">
          ${chapters.map((ch, idx) => {
            const tone = ['pass', 'Loaded'].includes(ch.verdict) ? 'qad-badge-pass' : ['fail', 'Failed'].includes(ch.verdict) ? 'qad-badge-fail' : 'qad-badge-warn';
            const active = state.activeChapterId === ch.stepId ? 'is-active' : '';
            return `<button type="button" class="qad-scrub-pill ${active}" data-chapter="${esc(ch.stepId)}" data-start="${ch.startMs}" title="${esc(ch.reason)}">
              <span>${idx + 1}. ${esc(ch.title)}</span>
              <span class="qad-badge ${tone}">${formatTime(ch.startMs)} · ${esc(ch.verdict)}</span>
            </button>`;
          }).join('')}
        </div>` : ''}
      </section>` : (!signed && !isRecording ? `<div class="qad-empty">
        <p>${canRecord
          ? 'No walkthrough video recorded yet. Click Run Auto-QA to drive the steps on the left and film a chaptered video.'
          : 'Start the app server in the QA rail first, then click Run Auto-QA.'}</p>
      </div>` : '')}

      ${signed ? '' : `<nav class="qad-subtabs" role="tablist" aria-label="Walkthrough inspector">
        <button type="button" class="qad-subtab ${state.subtab === 'actions' ? 'is-active' : ''}" data-subtab="actions">Actions (${(d.actions || []).length})</button>
        <button type="button" class="qad-subtab ${state.subtab === 'console' ? 'is-active' : ''}" data-subtab="console">Console & Network (${(d.consoleErrors || []).length + (d.networkErrors || []).length})</button>
        <button type="button" class="qad-subtab ${state.subtab === 'before-after' ? 'is-active' : ''}" data-subtab="before-after">Before / After</button>
        <button type="button" class="qad-subtab ${state.subtab === 'break-it' ? 'is-active' : ''}" data-subtab="break-it">Break-It (${biCount})</button>
      </nav>

      <div class="qad-subpanel">${renderSubtabContent(d)}</div>`}
    </div>`;

    container.querySelector('select')?.addEventListener('change', event => {
      selection.email = event.target.value;
      state.activeChapterId = state.pendingSeekMs = null;
      state.notice = state.error = '';
      render();
      onChanged?.(d);
      container.querySelector('select')?.focus();
    });
    const mainVideo = container.querySelector('.qad-video-main');
    if (mainVideo) {
      mainVideo.playbackRate = state.playbackRate;
      if (state.pendingSeekMs != null) {
        applySeek(state.pendingSeekMs);
      }
      mainVideo.ontimeupdate = () => {
        const ms = mainVideo.currentTime * 1000;
        const hit = chapters.find(c => ms >= c.startMs && ms <= c.endMs) || null;
        if (hit && hit.stepId !== state.activeChapterId) {
          state.activeChapterId = hit.stepId;
          container.querySelectorAll('.qad-scrub-pill').forEach(el => {
            el.classList.toggle('is-active', el.dataset.chapter === hit.stepId);
          });
        }
      };
    }

    if (state.dualMode) {
      const bVid = container.querySelector('.qad-dual-before');
      const aVid = container.querySelector('.qad-dual-after');
      if (bVid && aVid) {
        let syncing = false;
        const mirror = (src, dst) => {
          src.onplay = () => { if (!syncing) { syncing = true; dst.play().catch(() => {}); syncing = false; } };
          src.onpause = () => { if (!syncing) { syncing = true; dst.pause(); syncing = false; } };
          src.onseeked = () => {
            if (!syncing && Math.abs(dst.currentTime - src.currentTime) > 0.15) {
              syncing = true;
              dst.currentTime = src.currentTime;
              syncing = false;
            }
          };
        };
        mirror(bVid, aVid);
        mirror(aVid, bVid);
      }
    }
  }

  container.addEventListener('click', async event => {
    const failBtn = event.target.closest('[data-send-failure]');
    if (failBtn) {
      event.stopPropagation();
      return trigger('send-failure', { targetId: failBtn.dataset.sendFailure });
    }
    const copyBtn = event.target.closest('[data-copy-spec]');
    if (copyBtn) {
      try {
        const text = await fetch(mediaUrl(state.runId, copyBtn.dataset.copySpec)).then(r => r.text());
        await navigator.clipboard.writeText(text);
        state.notice = `Copied ${copyBtn.dataset.copySpec} to clipboard.`;
        render();
      } catch {
        state.error = 'Could not copy spec.';
        render();
      }
      return;
    }
    const actBtn = event.target.closest('[data-act]');
    if (actBtn) {
      const act = actBtn.dataset.act;
      if (act === 'record') return triggerRecord();
      if (act === 'accept-verdicts') return acceptVerdicts();
      if (act === 'before-after') {
        state.subtab = 'before-after';
        return trigger('before-after', {});
      }
      if (act === 'break-it') {
        state.subtab = 'break-it';
        return trigger('break-it', {});
      }
      if (act === 'attach-pr') return trigger('attach-pr', {});
      if (act === 'ba-mode') {
        state.dualMode = actBtn.dataset.dual === '1';
        render();
      }
      return;
    }
    const ctrlBtn = event.target.closest('[data-ctrl]');
    if (ctrlBtn) return sendControl(ctrlBtn.dataset.ctrl);

    const pressBtn = event.target.closest('[data-ctrl-press]');
    if (pressBtn) return sendControl('press', { key: pressBtn.dataset.ctrlPress });

    const typeBtn = event.target.closest('[data-ctrl-type]');
    if (typeBtn) {
      const input = container.querySelector('[data-takeover-text]');
      if (input?.value) {
        await sendControl('type', { text: input.value });
        input.value = '';
      }
      return;
    }

    const liveImg = event.target.closest('.qad-live-frame.is-paused');
    if (liveImg) {
      const rect = liveImg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const xNorm = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        const yNorm = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
        await sendControl('click', { xNorm, yNorm });
      }
      return;
    }

    const chapterBtn = event.target.closest('[data-chapter]');
    if (chapterBtn) {
      const id = chapterBtn.dataset.chapter;
      applySeek(Number(chapterBtn.dataset.start || 0));
      if (!selection.email) onStepSelect?.(id);
      return;
    }

    const seekBtn = event.target.closest('[data-seek]');
    if (seekBtn) {
      applySeek(Number(seekBtn.dataset.seek || 0));
      return;
    }

    const rateBtn = event.target.closest('[data-rate]');
    if (rateBtn) {
      state.playbackRate = Number(rateBtn.dataset.rate || 1);
      container.querySelector('.qad-video-main').playbackRate = state.playbackRate;
      container.querySelectorAll('[data-rate]').forEach(el => el.classList.toggle('is-active', el === rateBtn));
      return;
    }

    const subtabBtn = event.target.closest('[data-subtab]');
    if (subtabBtn) {
      state.subtab = subtabBtn.dataset.subtab;
      render();
    }
  });

  container.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.matches('[data-takeover-text]')) {
      event.preventDefault();
      const val = event.target.value;
      if (val) {
        sendControl('type', { text: val }).then(() => sendControl('press', { key: 'Enter' }));
        event.target.value = '';
      }
    }
  });

  if (runId) load(); else render();

  return {
    reload: () => load({ quiet: true }),
    seekTo(ms) {
      state.activeChapterId = null;
      applySeek(ms);
    },
    openSubtab(name) {
      state.subtab = name;
      render();
    },
    triggerRecord,
    triggerBreakIt: () => {
      state.subtab = 'break-it';
      return trigger('break-it', {});
    },
    dispose() {
      state.destroyed = true;
      clearTimeout(pollTimer);
    },
  };
}
