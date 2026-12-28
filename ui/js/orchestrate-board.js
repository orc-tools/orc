// Settings → Swarm profile editor: clean dropdown rows for Planner,
// Coordinator, Implementer, and expandable Worker models. Replaces the cable patchboard
// while keeping the exact same saved routes shape and effort ranges.
import { agentMarkHtml } from './agent-marks.js';
import { cachedConfigData, fetchConfigData } from './config-data.js';
import { esc } from './core.js';
import { modelRacks } from './orchestrate-catalogue.js';
import {
  EFFORT_NAMES, EFFORTS, JOBS, landing, leadRoute, PICTURE_MODELS, PICTURE_TOOLS,
  PLANNER, LEAD, IMPLEMENTER, hasTaskRoutes, routeSpeed, routeTo, spanWithin, WORKER_JOBS,
} from './orchestrate-routes.js';
import { trackUsage } from './usage-tracking.js';
import './model-select.js';
import './fast-toggle.js';

const CHEVRON = '<svg class="orch-workers-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
const TOP_JOBS = JOBS.filter(job => job.single);
const DEFAULT_LEAD_EFFORT = 'medium';
const pickKey = (rack, model) => `${rack.agent}:${model.id}`;

function leadEffort(route, levels) {
  if (!levels.length) return null;
  const kept = route?.effort?.[1];
  if (levels.includes(kept)) return kept;
  return levels.includes(DEFAULT_LEAD_EFFORT) ? DEFAULT_LEAD_EFFORT : levels[0];
}

function optionMap(racks, job) {
  const map = new Map();
  if (job.draws) {
    for (const rack of racks) {
      if (!Object.hasOwn(PICTURE_TOOLS, rack.agent)) continue;
      const model = rack.models.find(item => PICTURE_MODELS[rack.agent]?.test(item.id)) || rack.models[0];
      if (model) map.set(`tool:${rack.agent}`, { rack, model, label: PICTURE_TOOLS[rack.agent] });
    }
    return map;
  }
  for (const rack of racks) {
    for (const model of rack.models) {
      map.set(pickKey(rack, model), { rack, model, label: model.name });
    }
  }
  return map;
}

function modelControlHtml(job) {
  if (job.draws) {
    return `<orc-select class="orch-model-select" data-orch-pick="${job.id}" aria-label="${esc(job.name)} model"></orc-select>`;
  }
  return `<orc-model-select class="orch-model-select" data-orch-pick="${job.id}" aria-label="${esc(job.name)} model"></orc-model-select>`;
}

function roleRowHtml(job) {
  const effortHtml = job.draws
    ? `<span class="orch-effort-none" aria-hidden="true">—</span>`
    : job.single
      ? `<orc-select class="orch-effort-select" data-orch-effort="${job.id}" aria-label="${esc(job.name)} effort"></orc-select>`
      : `<div class="orch-effort-range">
           <orc-select class="orch-effort-select" data-orch-low="${job.id}" aria-label="${esc(job.name)} minimum effort"></orc-select>
           <span class="orch-effort-dash" aria-hidden="true">–</span>
           <orc-select class="orch-effort-select" data-orch-high="${job.id}" aria-label="${esc(job.name)} maximum effort"></orc-select>
         </div>`;
  return `
    <div class="orch-role-row" data-orch-row="${job.id}">
      <div class="orch-role-identity">
        <strong class="orch-role-name">${esc(job.name)}</strong>
        <span class="orch-role-does" data-orch-does="${job.id}">${esc(job.does)}</span>
      </div>
      <div class="orch-role-model">
        <span class="orch-field-label" aria-hidden="true">Model</span>
        ${modelControlHtml(job)}
        ${job.draws ? '' : `<orc-fast-toggle class="orch-role-fast" data-orch-fast="${job.id}" hidden></orc-fast-toggle>`}
      </div>
      <div class="orch-role-effort">
        <span class="orch-field-label" aria-hidden="true">Effort</span>
        ${effortHtml}
      </div>
    </div>`;
}

function boardHtml() {
  return `
    <div class="orch-swarm-editor" data-track-area="Swarm profile editor">
      <div class="orch-role-columns" aria-hidden="true">
        <span>Role</span>
        <span>Model</span>
        <span>Effort</span>
      </div>
      <div class="orch-lead-rows">
        ${TOP_JOBS.map(roleRowHtml).join('')}
      </div>
      <details class="orch-workers" data-orch-workers>
        <summary class="orch-workers-summary">
          <div class="orch-role-identity">
            <strong class="orch-role-name">Worker models</strong>
            <span class="orch-role-does" data-orch-workers-does></span>
          </div>
          <div class="orch-workers-preview" data-orch-preview></div>
          ${CHEVRON}
        </summary>
        <div class="orch-role-columns orch-workers-columns" aria-hidden="true">
          <span>Role</span>
          <span>Model</span>
          <span>Effort</span>
        </div>
        <div class="orch-worker-rows">
          ${WORKER_JOBS.map(roleRowHtml).join('')}
        </div>
      </details>
      <p class="settings-note orch-board-status" data-orch-status role="status" aria-live="polite" hidden></p>
    </div>`;
}

export function mountBoard(slot, { signal, saved, loadRules, saveRules, changed }) {
  slot.innerHTML = boardHtml();
  // Cancelling a touch pointerdown suppresses WebKit's click. Keep the search
  // field focused by cancelling the subsequent mousedown instead.
  for (const pick of slot.querySelectorAll('orc-model-select')) {
    pick.listbox.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch') event.stopPropagation();
    }, { signal });
    pick.listbox.addEventListener('mousedown', event => event.preventDefault(), { signal });
  }
  const statusEl = slot.querySelector('[data-orch-status]');
  const previewEl = slot.querySelector('[data-orch-preview]');
  let working = saved.routes || {};
  const pending = new Map();
  let saving = Promise.resolve();
  let saveSeq = 0;

  const isSaved = (agent, model) => Object.values(working).some(r => r && r.provider === agent && r.model === model);
  const currentRacks = () => modelRacks(cachedConfigData()?.launchEffort, isSaved);

  function setStatus(text, { error = false } = {}) {
    statusEl.textContent = text;
    statusEl.classList.toggle('error', error);
    statusEl.hidden = !text;
  }

  function populateModelControl(job, racks, route) {
    const control = slot.querySelector(`[data-orch-pick="${job.id}"]`);
    if (!control) return;
    const found = route ? landing(racks, route) : null;
    const emptyLabel = job.id === PLANNER || job.id === IMPLEMENTER ? 'Same as Coordinator' : job.id === LEAD ? 'Your chosen model' : 'Coordinator’s choice';
    const currentValue = found && job.draws && Object.hasOwn(PICTURE_TOOLS, found.rack.agent)
      ? `tool:${found.rack.agent}`
      : found
        ? pickKey(found.rack, found.model)
        : (route ? `${route.provider}:${route.model}` : '');
    if (job.draws) {
      const nodes = [new Option(emptyLabel, '', currentValue === '', currentValue === '')];
      for (const rack of racks) {
        if (!Object.hasOwn(PICTURE_TOOLS, rack.agent)) continue;
        const val = `tool:${rack.agent}`;
        nodes.push(new Option(PICTURE_TOOLS[rack.agent], val, currentValue === val, currentValue === val));
      }
      control.replaceChildren(...nodes);
      control.value = currentValue;
      control.syncCustomSelect?.();
      return;
    }
    const nodes = [new Option(emptyLabel, '', currentValue === '', currentValue === '')];
    for (const rack of racks) {
      if (!rack.models.length) continue;
      const group = document.createElement('optgroup');
      group.label = rack.label;
      group.dataset.agent = rack.agent;
      for (const model of rack.models) {
        const val = pickKey(rack, model);
        const opt = new Option(model.name, val, currentValue === val, currentValue === val);
        opt.dataset.model = model.id;
        group.append(opt);
      }
      nodes.push(group);
    }
    if (route && !found) {
      const group = document.createElement('optgroup');
      group.label = 'Unavailable';
      const opt = new Option(`${route.model} (${route.provider})`, currentValue, true, true);
      opt.disabled = true;
      group.append(opt);
      nodes.push(group);
    }
    control.replaceChildren(...nodes);
    control.value = currentValue;
    control.syncCustomSelect?.();
  }

  function populateEffortControl(job, racks, route) {
    if (job.draws) return;
    const found = route ? landing(racks, route) : null;
    const levels = found ? EFFORTS.filter(level => found.levels.includes(level)) : [];
    const span = found ? spanWithin(found.levels, route.effort) : null;
    const values = levels.length ? levels : [''];
    function setEffort(select, value) {
      select.disabled = !levels.length;
      // Replacing an open list's options drops keyboard focus when a save comes back.
      const options = select.options;
      if (options.length !== values.length || values.some((level, index) => options[index].value !== level)) {
        select.replaceChildren(...values.map(level => new Option(EFFORT_NAMES[level] || '—', level)));
        select.syncCustomSelect();
      }
      select.value = value;
    }

    if (job.single) {
      // An Implementer saved with no effort runs at the default, not its model's highest.
      const chosen = !span ? '' : job.id === IMPLEMENTER && !route.effort ? leadEffort(route, levels) : span[1];
      setEffort(slot.querySelector(`[data-orch-effort="${job.id}"]`), chosen);
      return;
    }

    setEffort(slot.querySelector(`[data-orch-low="${job.id}"]`), span?.[0] || '');
    setEffort(slot.querySelector(`[data-orch-high="${job.id}"]`), span?.[1] || '');
  }

  function populateFastControl(job, racks, route) {
    const fast = slot.querySelector(`[data-orch-fast="${job.id}"]`);
    if (!fast) return;
    const found = route ? landing(racks, route) : null;
    const available = Boolean(found && found.rack.fast);
    fast.hidden = !available;
    if (!available) return;
    const tier = routeSpeed(found.rack, found.model, route.fast);
    fast.selection = {
      agent: found.rack.agent,
      model: found.model.id,
      fast: tier || false,
      context: job.name,
    };
  }

  // An empty Implementer row says who writes the code meanwhile, and a profile
  // that hands nothing out says that it runs without Swarm.
  function paintWords() {
    slot.querySelector(`[data-orch-does="${IMPLEMENTER}"]`).textContent = working[IMPLEMENTER]
      ? JOBS.find(job => job.id === IMPLEMENTER).does
      : 'The Coordinator writes the code until you pick a model.';
    slot.querySelector('[data-orch-workers-does]').textContent = hasTaskRoutes(working)
      ? 'The coordinator picks models for unassigned roles.'
      : 'Swarm is off for this profile. Set an Implementer or a worker to turn it on.';
  }

  function paintPreview(racks) {
    const assigned = WORKER_JOBS.filter(job => Boolean(working[job.id]));
    if (!assigned.length) {
      previewEl.innerHTML = `<span class="orch-workers-empty">${hasTaskRoutes(working) ? 'Automatic' : 'Swarm off'}</span>`;
      return;
    }
    previewEl.innerHTML = assigned.map(job => {
      const route = working[job.id];
      const found = landing(racks, route);
      const mark = agentMarkHtml(found?.rack.agent || route.provider);
      return `<span class="orch-worker-chip" title="${esc(job.name)}: ${esc(found?.model.name || route.model)}">${mark}<span>${esc(job.name)}</span></span>`;
    }).join('');
  }

  function paint() {
    const racks = currentRacks();
    for (const job of JOBS) {
      const route = working[job.id] || null;
      populateModelControl(job, racks, route);
      populateEffortControl(job, racks, route);
      populateFastControl(job, racks, route);
    }
    paintWords();
    paintPreview(racks);
  }

  function commit(nextRoutes, reason) {
    working = nextRoutes;
    paint();
    saveSeq += 1;
    const seq = saveSeq;
    const preset = saved.preset;
    pending.set(preset, nextRoutes);
    setStatus('Saving…');
    trackUsage('orchestrate.route', `Swarm profile › ${reason}`);
    const run = saving.then(async () => {
      try {
        await saveRules({ routes: nextRoutes, preset });
        if (seq === saveSeq) setStatus('');
      } catch (error) {
        if (seq === saveSeq) setStatus(`${error.message}.`, { error: true });
        return;
      } finally {
        if (pending.get(preset) === nextRoutes) pending.delete(preset);
      }
      if (saved.preset === preset) syncFromSaved();
    });
    saving = run.catch(() => {});
    return run;
  }

  slot.addEventListener('change', event => {
    const pickEl = event.target.closest('[data-orch-pick]');
    if (pickEl) {
      const job = JOBS.find(item => item.id === pickEl.dataset.orchPick);
      if (!job) return;
      const racks = currentRacks();
      const val = pickEl.value;
      const next = { ...working };
      if (!val) {
        delete next[job.id];
        commit(next, `Clear ${job.name}`);
        return;
      }
      const picked = optionMap(racks, job).get(val);
      if (!picked) return;
      const prior = working[job.id];
      next[job.id] = job.single
        ? leadRoute(picked.rack, picked.model, { effort: leadEffort(prior, picked.model.levels), fast: prior?.fast })
        : routeTo(picked.rack, picked.model, prior?.effort || null, prior?.fast);
      commit(next, `Set ${job.name}`);
      return;
    }

    const effortEl = event.target.closest('[data-orch-effort]');
    if (effortEl) {
      const job = JOBS.find(item => item.id === effortEl.dataset.orchEffort);
      const route = job && working[job.id];
      const found = route ? landing(currentRacks(), route) : null;
      if (!found || !effortEl.value) return;
      const next = { ...working, [job.id]: leadRoute(found.rack, found.model, { effort: effortEl.value, fast: route.fast }) };
      commit(next, `Effort ${job.name}`);
      return;
    }

    const rangeEl = event.target.closest('[data-orch-low], [data-orch-high]');
    if (rangeEl) {
      const jobId = rangeEl.dataset.orchLow || rangeEl.dataset.orchHigh;
      const job = JOBS.find(item => item.id === jobId);
      const route = job && working[job.id];
      const found = route ? landing(currentRacks(), route) : null;
      if (!found) return;
      const lowVal = slot.querySelector(`[data-orch-low="${job.id}"]`)?.value || rangeEl.value;
      const highVal = slot.querySelector(`[data-orch-high="${job.id}"]`)?.value || rangeEl.value;
      const next = { ...working, [job.id]: routeTo(found.rack, found.model, [lowVal, highVal], route.fast) };
      commit(next, `Effort ${job.name}`);
      return;
    }

    const fastEl = event.target.closest('[data-orch-fast]');
    if (fastEl) {
      const job = JOBS.find(item => item.id === fastEl.dataset.orchFast);
      const route = job && working[job.id];
      const found = route ? landing(currentRacks(), route) : null;
      if (!found) return;
      const next = {
        ...working,
        [job.id]: job.single
          ? leadRoute(found.rack, found.model, { effort: route.effort?.[1] || null, fast: fastEl.speed })
          : routeTo(found.rack, found.model, route.effort || null, fastEl.speed),
      };
      commit(next, `Speed ${job.name}`);
    }
  }, { signal });

  function syncFromSaved() {
    // The user can change effort or switch profiles before a model save returns.
    const unsaved = pending.get(saved.preset);
    if (unsaved === working) return;
    working = unsaved || saved.routes || {};
    paint();
  }

  window.addEventListener(changed, syncFromSaved, { signal });
  window.addEventListener('orc-plugins-changed', paint, { signal });
  if (!saved.loaded) loadRules().then(syncFromSaved).catch(err => setStatus(String(err?.message || err), { error: true }));
  if (!cachedConfigData()) fetchConfigData().then(paint).catch(() => {});
  paint();
}
