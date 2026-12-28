import { accountPicker } from './qa-director-accounts.js';
import { apiJson, esc, selectedFilm, formatTime, mountDirectorStage } from './qa-director-player.js';
import { icon, stepPlayer } from './qa-director-step.js';

const idle = { state: 'idle', clips: {} };
const executable = step => ['page', 'api'].includes(step?.kind);

export function autoQa({ runId, rail, tabs, getData, getStep, selectStep, reload, redraw, announce, isActive = () => true }) {
  const ac = new AbortController();
  const { signal } = ac;
  const base = '/api/qa-director/runs/' + encodeURIComponent(runId);
  const selection = {};
  let directorData, stageHandle, tabElement, player, panel, watching, timer;
  let guide = idle, pending = false, stopRequested = false, error = '', generation = 0, gone = false;
  const active = () => guide.state !== 'idle';
  const current = step => active() && step?.id === guide.stepId;
  const find = id => getData()?.steps?.find(step => step.id === id);
  const clip = step => {
    const item = guide.clips?.[step?.id];
    return item && item.hash === step?.hash ? item : null;
  };
  const renderAccounts = accountPicker(runId, email => {
    selection.email = email;
    ensureTab();
    stageHandle.reload();
  });

  // `test` is Test it for me (qa-tester.js), which this menu sits beside.
  function progress(step, test = '') {
    if (!step || getData()?.run?.temporary) return '';
    const available = getData()?.app?.url || step.url;
    const inFlight = directorData?.recording || directorData?.queued;
    const canRun = !active() && !inFlight && executable(step) && available && !getData()?.finishedAt;
    const film = selectedFilm(directorData, selection);
    const menu = active()
      ? `<button data-guide="return">Return to step ${find(guide.stepId)?.number || ''}</button>
         ${guide.state === 'review' ? '<button data-guide="retry">Run step again</button>' : ''}
         <button data-guide="stop">Stop Auto-QA</button>`
      : `${canRun ? `<button data-guide="start" ${pending ? 'disabled' : ''}>Record step ${step.number}</button>` : ''}
         <button data-guide="open" data-qad-open>${inFlight ? 'Watch live' : film?.video ? 'Watch walkthrough' : 'Walkthroughs'}</button>
         ${available && !inFlight ? `<button data-qad-record data-guide="record">${selection.email ? 'Record account again' : 'Record full walkthrough'}</button>
           <button data-guide="break">Break it</button>` : ''}`;
    const lead = active() ? '' : test;
    return `<div class="qag-group${lead ? ' can-run' : ''}" data-qa-cutout>
      ${lead}
      <details class="qag-menu"><summary aria-label="Auto-QA options">${lead ? '' : 'Auto-QA'}${icon('down',14)}</summary><div>${menu}</div></details>
    </div>`;
  }

  function marker(step) {
    if (current(step) && guide.state !== 'review') {
      if (guide.state === 'manual') return '<span class="qa-quiet">Manual</span>';
      const state = { opening: 'Opening…', encoding: 'Saving…', error: 'Stopped' }[guide.state];
      return `<button class="qag-live" data-guide="return">${state || (guide.live?.paused ? 'Paused' : 'Live')}</button>`;
    }
    const item = clip(step);
    if (!item) return '';
    return `<button class="qag-jump mono" data-guide="clip" aria-label="Replay step ${step.number}">${icon('play',12)}${formatTime(item.durationMs)}</button>`;
  }

  function warning(step) {
    if (!current(step)) return '';
    if (guide.state === 'manual') return '<div class="qa-meta">Check this step manually, then pass it to continue.</div>';
    if (guide.state !== 'review') return '';
    const item = clip(step);
    if (!item) return '<div class="qa-error">The checklist changed. Stop Auto-QA and read the updated steps.</div>';
    const count = (item.consoleErrors || []).length;
    const network = (item.networkErrors || []).length;
    const reason = ['fail', 'Blocked'].includes(item.verdict) ? item.reason
      : count ? `Auto-QA found ${count} console warning${count === 1 ? '' : 's'}`
      : network ? `Auto-QA found ${network} network issue${network === 1 ? '' : 's'}` : '';
    return reason ? `<button class="qag-warning" data-guide="issues">${icon('warning')}${esc(reason)}</button>` : '';
  }

  function show() {
    const step = find(watching);
    if (!step || !player) return;
    const item = current(step) && guide.state !== 'review' ? null : clip(step);
    if (item || (current(step) && guide.state !== 'manual')) {
      player.show(step, getData().steps.length, guide, item, current(step));
    }
  }

  function open(id) {
    if (id === guide.stepId && guide.state === 'manual') {
      tabs.close('guided');
      selectStep(id, { manual: true });
      return;
    }
    watching = id;
    if (!panel) {
      panel = document.createElement('section');
      panel.className = 'qag-inspector';
      player = stepPlayer(panel, runId, send, token => {
        if (token === guide.token && guide.state === 'ready' && !pending && !error) send('begin');
      });
    }
    tabs.openCustom({ id: 'guided', label: 'Auto-QA', element: panel, dispose() {
      player.pause();
      player = panel = watching = null;
      if (active() && guide.state !== 'manual') send('stop');
    } });
    show();
    if (matchMedia('(max-width:899px)').matches) panel.scrollIntoView({ block: 'nearest' });
  }

  function schedule() {
    clearTimeout(timer);
    if (gone) return;
    const fast = ['opening','ready','recording','encoding'].includes(guide.state);
    timer = setTimeout(refresh, fast ? 220 : active() || directorData?.recording || directorData?.queued ? 1800 : 12000);
  }

  async function refresh() {
    if (getData()?.run?.temporary) return schedule();
    const ticket = ++generation;
    try {
      const guided = active();
      const result = await apiJson(base + (guided ? '/guided' : ''));
      if (ticket !== generation || gone) return;
      const prior = guide;
      const controlsChanged = !guided && (!directorData || directorData.recording !== result.recording ||
        directorData.queued !== result.queued || directorData.manifest?.video !== result.manifest?.video ||
        JSON.stringify(prior.clips) !== JSON.stringify(result.guided?.clips || {}));
      if (!guided) directorData = result;
      guide = guided ? result : result.guided || idle;
      if (selection.email == null && directorData?.recordings?.length && !directorData.manifest?.video) {
        selection.email = directorData.recordings[0].email;
      }
      if (controlsChanged || prior.state !== guide.state || prior.token !== guide.token || prior.live?.paused !== guide.live?.paused) {
        redraw();
        if (guide.state === 'review') announce('Step recorded. Waiting for your verdict.');
      } else if (!guided) renderIntegration();
      show();
    } catch (err) {
      if (active() && ticket === generation) {
        error = err.message;
        redraw();
      }
    } finally {
      if (ticket === generation) schedule();
    }
  }

  async function send(action, payload) {
    if (pending) {
      if (action === 'stop') stopRequested = true;
      return;
    }
    const step = action === 'start' ? getStep() : find(guide.stepId);
    if (!step && action !== 'stop') return;
    const body = { action, token: guide.token, step: step?.id, hash: step?.hash, payload };
    ++generation;
    clearTimeout(timer);
    pending = true;
    error = '';
    try {
      const result = await apiJson(base + '/guided', { method: 'POST', body, keepalive: action === 'stop' });
      guide = result;
      if (['pass','fail'].includes(action)) {
        await reload();
        announce(`Step ${step.number} ${action === 'pass' ? 'passed' : 'failed'}.`);
      }
      if (stopRequested) return;
      if (active() && ['start','retry','pass'].includes(action)) {
        open(guide.stepId);
        if (guide.state !== 'manual') selectStep(guide.stepId);
      } else if (!active() && action === 'stop') {
        tabs.close('guided');
      } else if (!active() && action === 'pass') {
        announce('Step passed. Choose Finish QA when ready.');
      }
      show();
    } catch (err) {
      error = err.message;
      announce(error);
    } finally {
      pending = false;
      if (stopRequested && active()) {
        stopRequested = false;
        send('stop');
      } else {
        stopRequested = false;
        redraw();
        schedule();
      }
    }
  }

  rail.addEventListener('click', event => {
    const button = event.target.closest('[data-guide]');
    if (!button) return;
    const menu = button.closest('details');
    if (menu) menu.open = false;
    const action = button.dataset.guide;
    if (action === 'clip') {
      const id = button.closest('[data-step]')?.dataset.step || getStep().id;
      open(id);
      selectStep(id);
      return;
    }
    if (action === 'return' || action === 'issues') {
      error = '';
      open(guide.stepId);
      if (guide.state !== 'manual') selectStep(guide.stepId);
      if (action === 'issues') player?.openLog('issues');
      return;
    }
    if (action === 'open') return ensureTab();
    if (action === 'record' || action === 'break') {
      ensureTab();
      return action === 'record' ? stageHandle.triggerRecord() : stageHandle.triggerBreakIt();
    }
    send(action);
  });

  function collapse(event) {
    if (!isActive()) return;
    for (const menu of rail.querySelectorAll('.qag-menu[open]')) {
      if (event.type === 'keydown' && event.key === 'Escape') {
        menu.open = false;
        menu.querySelector('summary').focus();
      } else if (event.type === 'pointerdown' && !menu.contains(event.target)) menu.open = false;
    }
  }
  document.addEventListener('pointerdown', collapse, { signal });
  document.addEventListener('keydown', collapse, { signal });

  function ensureTab({ selectTab = true } = {}) {
    if (!tabElement) {
      tabElement = document.createElement('div');
      tabElement.className = 'qad-tab-host';
      stageHandle = mountDirectorStage(tabElement, {
        runId, selection, guided: active,
        getQaData: getData,
        onStepSelect: stepId => {
          if (stepId) selectStep(stepId);
        },
        onStepVerdictsApplied: () => reload(),
        onChanged: detail => {
          directorData = detail;
          redraw();
        },
      });
    }
    return tabs.openCustom({
      id: 'qa-director',
      label: 'Walkthrough',
      element: tabElement,
      selectTab,
      dispose() {
        stageHandle?.dispose();
        stageHandle = null;
        tabElement = null;
      },
    });
  }

  function renderStepAnnotations() {
    const manifest = selectedFilm(directorData, selection);
    const chapters = manifest?.video ? (manifest.chapters || []) : [];
    const byId = new Map(chapters.flatMap(c => (c.stepIds || [c.stepId]).map(id => [id, c])));

    rail.querySelectorAll('.qad-step-chip, .qad-step-hint').forEach(el => el.remove());

    for (const stepEl of rail.querySelectorAll('.qa-step[data-step]')) {
      const ch = byId.get(stepEl.dataset.step);
      if (!ch || clip(find(stepEl.dataset.step))) continue;
      const detail = stepEl.classList.contains('now') && rail.querySelector('.qa-current .qa-body');
      const body = detail || stepEl.querySelector('.qa-body');

      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = `qad-step-chip qad-tone-${esc(ch.verdict)}`;
      chip.dataset.qadStepChip = stepEl.dataset.step;
      chip.title = ch.reason || 'Open walkthrough at this step';
      chip.innerHTML = `${icon('play', 12)}<span>${formatTime(ch.startMs)} · ${esc(ch.verdict)}</span>`;
      chip.onclick = event => {
        event.stopPropagation();
        ensureTab({ selectTab: true });
        stageHandle?.seekTo(ch.startMs);
      };

      body.append(chip);
      if (detail && ch.reason) {
        const hint = document.createElement('div');
        hint.className = 'qad-step-hint';
        hint.textContent = `Auto-QA (${formatTime(ch.startMs)}): ${ch.reason}`;
        body.append(hint);
      }
    }
  }

  function renderBreakItRail() {
    const stepsContainer = rail.querySelector('.qa-steps');
    if (!stepsContainer) return;
    stepsContainer.querySelector('.qad-break-it-rail')?.remove();

    if (selection.email) return;
    const findings = directorData?.manifest?.breakIt?.findings || [];
    if (!findings.length) return;

    const section = document.createElement('section');
    section.className = 'qa-edge qad-break-it-rail';
    section.setAttribute('aria-label', 'Break-It exploratory findings');
    section.innerHTML = `
      <h2 class="qa-edge-head"><span>Break-It findings</span><span class="qa-edge-count">${findings.length} caught</span></h2>
      <p class="qa-source">Exploratory phone-reflow, keyboard, double-click, and reload checks.</p>
      <div class="qa-step-list">
        ${findings.map(f => `<button type="button" class="qad-break-it-item" data-qad-finding="${esc(f.id)}">
          <div>
            <div class="qad-break-it-title">${esc(f.title)}</div>
            <div class="qad-break-it-meta">${esc(f.probe)} · ${esc(f.route)} · ${formatTime(f.startMs)}</div>
          </div>
          <span class="qad-badge qad-badge-fail">${esc(f.severity)}</span>
        </button>`).join('')}
      </div>
    `;
    section.querySelectorAll('[data-qad-finding]').forEach(btn => {
      btn.onclick = () => {
        ensureTab({ selectTab: true });
        stageHandle?.openSubtab('break-it');
      };
    });
    stepsContainer.append(section);
  }


  function renderIntegration() {
    const statuses = rail.querySelector('.qa-statuses');
    if (!statuses || getData()?.run?.temporary) return;
    if (panel?.hidden) player.pause();
    if (!active()) {
      renderAccounts(statuses, directorData, selectedFilm(directorData, selection));
      renderStepAnnotations();
      renderBreakItRail();
    }
  }
  function dispose() {
    if (gone) return;
    gone = true;
    clearTimeout(timer);
    ac.abort();
    player?.pause();
  }
  refresh();
  window.addEventListener('pagehide', event => {
    if (!event.persisted) dispose();
  }, { signal });
  return {
    progress, marker, warning, active, current, renderIntegration, dispose,
    get error() { return error || guide.error; },
    get busy() { return pending; },
    get waiting() { return ['review','manual'].includes(guide.state); },
    verdict(value) {
      if (tabs.active.id === 'guided' && watching !== guide.stepId) return;
      if (this.waiting && current(getStep()) && guide.hash === getStep().hash) send(value);
    },
  };
}
