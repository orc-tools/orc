// The run's QA tab reads saved evidence. Only an explicit handoff opens the app.
import { versionedFileUrl } from './core.js';
import { openQaWindow, qaAvailable } from './qa-launch.js';
import { mediaUrl } from './qa-director-player.js';
import { escapeHtml as esc, inlineMarkdown as md } from './qa-step-text.js';

const status = { pass: 'Passed', fail: 'Failed', skip: 'Skipped', running: 'Running' };
const tone = value => value === 'pass' ? 'yes' : value === 'fail' ? 'no' : 'muted';
const dot = '<i aria-hidden="true"></i>';
const path = step => step.path || step.api?.path || step.mcp?.tool || (step.kind === 'command' ? 'Command' : '');
const verdict = step => `<span class="${tone(step.result.verdict)}">${status[step.result.verdict] || 'Untested'}</span>`;
const row = (name, html) => html ? `<dt>${name}</dt><dd>${html}</dd>` : '';
const linked = (step, check) => step.checks?.includes(check.id) || check.parts?.some(part => step.checks?.includes(part.id));

function checkDetails(run, check, related = false) {
  const state = check.status;
  const result = state === 'pass' && /^\d+ passed$/i.test(check.detail) ? check.detail : status[state] || state;
  const parts = (check.parts || []).map(part => `
    ${part.command ? `<code>${esc(part.command)}</code>` : ''}
    ${part.log ? `<a data-text-stage data-text-title="${esc(check.label)}" data-text-path="${esc(part.log)}" href="${esc(versionedFileUrl(run.id, part.log))}">Open output</a>` : ''}`).join('');
  return `<details class="${related ? 'related' : 'check'}" data-check="${related ? 'step' : 'run'}-${esc(check.id)}">
    <summary>${related ? '' : `<span aria-hidden="true" class="${tone(state)}">${state === 'pass' ? '✓' : state === 'fail' ? '×' : '·'}</span>`}
      <span>${esc(check.label)}</span><span class="result ${tone(state)}">${esc(result)}</span><span aria-hidden="true" class="chev">›</span></summary>
    <div>${parts}${esc(check.detail || (parts.trim() ? '' : 'No output saved.'))}</div></details>`;
}

// Skip the current step when possible, then wrap so earlier gaps remain reachable.
function nextMatch(steps, current, value) {
  const start = steps.indexOf(current) + 1;
  return [...steps.slice(start), ...steps.slice(0, start)].find(step => step.result.verdict === value);
}

function progress(steps, current) {
  const count = value => steps.filter(s => s.result.verdict === value).length;
  const jump = (value, label) => {
    const target = nextMatch(steps, current, value);
    const n = count(value);
    if (!target) return `<span>0 ${label}</span>`;
    const hint = `Go to ${label} step ${target.number}: ${target.title}`;
    return `<button class="${tone(value)}" data-step="${target.id}" title="${esc(hint)}"
      aria-label="${n} ${label}. ${esc(hint)}">${n} ${label}</button>`;
  };
  return `<div class="progress"><h2>QA steps</h2><span>${steps.length - count(null)} of ${steps.length} reviewed</span></div>
    <div class="counts">${jump('pass', 'passed')}${dot}${jump('fail', 'failed')}${dot}${jump(null, 'untested')}</div>`;
}

function checksList(run, checks) {
  return checks.length ? `<section class="checks"><h2>Build checks</h2>
    ${checks.map(c => checkDetails(run, c)).join('')}</section>` : '';
}

function rail(run, { steps, checks }, current) {
  if (!steps.length) return '';
  const item = step => `<button class="step" data-step="${step.id}" aria-current="${step === current}">
    <span class="num ${tone(step.result.verdict)}">${step.number}</span>
    <span><span class="step-title">${esc(step.title)}</span>
      <span class="status">${verdict(step)}${path(step) ? dot + '<code>' + esc(path(step)) + '</code>' : ''}</span>
    </span></button>`;
  const edge = steps.filter(s => s.group === 'edge');
  return `<section class="rail" aria-label="QA journey">
    ${progress(steps, current)}
    ${steps.filter(s => s.group !== 'edge').map(item).join('')}
    ${edge.length ? '<h3>Edge cases</h3>' + edge.map(item).join('') : ''}
    ${checksList(run, checks)}
  </section>`;
}

function picture(run, file, caption, description = '') {
  const url = esc(versionedFileUrl(run.id, file));
  return `<figure><a href="${url}" aria-label="Enlarge ${esc(caption)}"><img src="${url}" alt="${esc(caption)}"></a>
    <figcaption><strong>${esc(caption)}</strong> ${esc(description)}</figcaption></figure>`;
}

function comparison(run, shot, title = shot.label) {
  const { before, after } = shot;
  const pair = before && after;
  const warning = shot.stale || (!shot.head && run.meta.shotsStale);
  const missing = !before && !after ? 'Neither screenshot is available.' : !after ? 'After screenshot missing.' : shot.new ? 'New screen. No before screenshot.' : 'Before screenshot missing.';
  return `<section class="compare" data-mode="both" data-shot="${esc(shot.label)}">
    <div class="compare-head"><h3>${esc(title)}</h3>
      ${pair ? `<div class="switches" role="group" aria-label="Compare screenshots">
        <button data-mode="both" aria-pressed="true">Side by side</button>
        <button data-mode="before" aria-pressed="false">Before</button><button data-mode="after" aria-pressed="false">After</button>
      </div>` : ''}</div>
    ${warning ? '<p class="no">Outdated capture. The code has changed since this screenshot.</p>' : ''}
    ${pair ? '' : `<p class="muted">${missing}</p>`}
    <div class="pairing">${before ? picture(run, before, 'Before', shot.beforeCaption) : ''}${after ? picture(run, after, 'After', shot.afterCaption) : ''}</div>
  </section>`;
}

function recording(run, clip) {
  const range = Number.isFinite(clip.startMs) && clip.endMs > clip.startMs ? `#t=${clip.startMs / 1000},${clip.endMs / 1000}` : '';
  return `<figure><video preload="metadata" controls playsinline src="${esc(mediaUrl(run.id, clip.path) + range)}"></video>
    <figcaption>${esc(clip.label)}</figcaption></figure>`;
}

function navigation(steps, step) {
  const index = steps.indexOf(step);
  const previous = steps[index - 1];
  const next = steps[index + 1];
  const remaining = nextMatch(steps, step, null);
  const failed = nextMatch(steps, step, 'fail');
  const jump = (target, label) => target && target !== step
    ? `<button data-step="${target.id}" title="${esc(target.title)}">${label}</button>` : '';
  const forward = jump(next, 'Next step  ›') || jump(remaining, 'Next untested  ›') || jump(failed, 'Review failure  ›');
  return `<div class="step-nav">${jump(previous, '‹  Previous')}${forward}</div>`;
}

function actions(steps, step) {
  const choice = (value, label) => `<button class="toggle-opt ${tone(value)}" data-verdict="${value}" aria-pressed="${(step.result.verdict || '') === value}">${label}</button>`;
  return `<div class="actions">
    <div class="verdict" role="group" aria-label="Your verdict"><span>Your verdict</span>
      ${choice('pass', '✓  Pass')}${choice('fail', '×  Fail')}
      ${step.result.verdict ? '<button data-verdict="" title="Mark this step untested">Clear</button>' : ''}
      <button data-note>${step.result.note ? 'Edit' : 'Add'} note</button></div>
    ${navigation(steps, step)}
  </div>
  <form hidden><textarea aria-label="Step note" rows="3" maxlength="2000">${esc(step.result.note)}</textarea>
    <button class="go">Save note</button> <button type="button" data-cancel>Cancel</button></form>`;
}

function stage(run, { steps, pictures, checks }, step) {
  const other = pictures.filter(p => !steps.some(s => s.shots?.includes(p.label)));
  const gallery = other.map(p => comparison(run, p)).join('');
  if (!step) {
    const hint = checks.length || gallery
      ? 'This run has no QA steps yet. You can review the saved evidence below.'
      : 'This run has no QA steps, build checks or screenshots yet.';
    return `<h2>QA</h2><p class="muted">${hint}</p>${checksList(run, checks)}${gallery}`;
  }
  const { result } = step;
  const tests = checks.filter(c => linked(step, c));
  const shots = pictures.filter(p => step.shots?.includes(p.label));
  const command = result.command;
  const outcome = command ? `<pre>${esc(command.tail)}\n${command.exitCode != null ? 'Exit ' + esc(command.exitCode) : esc(command.state)}</pre>`
    : result.mcp?.differences ? result.mcp.differences.map(diff => esc(diff.label)).join('<br>') || 'No differences.' : '';
  return `<div class="topline">
      <button data-list>‹  All steps</button>
      <div class="step-heading"><h2 tabindex="-1">${esc(step.title)}</h2>
        <div class="route">Step ${step.number} of ${steps.length}${step.group === 'edge' ? dot + 'Edge case' : ''}${path(step) ? dot + '<code>' + esc(path(step)) + '</code>' : ''}${dot}${verdict(step)}</div></div>
      ${qaAvailable(run) ? `<button class="go" data-launch>${(!window.ORC_INSTANCE?.remote && !window.ORC_LINK_VIEW && window.orcQaHost) ? 'Open in QA browser' : 'Open in QA browser\u00a0 ↗'}</button>` : ''}
    </div>
    <dl class="spec">
      ${row('Why it matters', md(step.why))}${row('Setup', md(step.setup))}
      ${row('Do this', md(step.do))}
      ${row('Command', step.command && `<code>${esc(step.command)}</code>`)}
      ${row('Request', step.api && `<code>${esc(step.api.method)} ${esc(step.api.path)}</code>`)}
      ${row('Tool', step.mcp && `<code>${esc(JSON.stringify(step.mcp.request))}</code>`)}
      ${row('Expected', md(step.expect))}
      ${row('Observed', md(step.observed) || outcome)}
      ${row('Note', esc(result.note))}
      ${row(tests.length === 1 ? 'Build check' : 'Build checks', tests.map(c => checkDetails(run, c, true)).join(''))}
    </dl>
    ${shots.map(p => comparison(run, p, shots.length === 1 ? 'Screenshots' : p.label)).join('')
      || (step.kind === 'page' ? '<p class="muted">No before and after screenshots for this step.</p>' : '')}
    ${result.shots.map(s => picture(run, s.path, 'QA screenshot')).join('')}
    ${(step.recordings || []).map(clip => recording(run, clip)).join('')}
    ${actions(steps, step)}
    ${gallery ? `<details class="gallery" data-check="gallery"><summary>Other screenshots (${other.length})</summary>${gallery}</details>` : ''}`;
}

export function mountQa(run, container) {
  const root = document.createElement('div');
  root.className = 'run-qa';
  root.innerHTML = '<div role="status">Loading QA…</div>';
  container.replaceChildren(root);
  const key = 'orc-qa-tab:' + run.id;
  let data, current, signature, revision = 0, writing = false;
  let selected;
  try { selected = sessionStorage.getItem(key); } catch {}
  const get = selector => root.querySelector(selector);
  function message(text, error = false) {
    const el = get('[role=status]');
    el.textContent = text;
    el.classList.toggle('no', error);
    if (error) el.scrollIntoView({ block: 'nearest' });
    else if (text) setTimeout(() => {
      if (el.textContent === text) el.textContent = '';
    }, 2500);
  }
  const draft = () => get('form:not([hidden]) textarea');

  function draw(next, moved = false) {
    const step = next.steps.find(s => s.id === selected)
      || nextMatch(next.steps, null, 'fail') || nextMatch(next.steps, null, null) || next.steps[0];
    const same = !moved && step && step.hash === current?.hash;
    const scroll = get('.stage')?.scrollTop || 0;
    const railScroll = get('.rail')?.scrollTop || 0;
    const expanded = new Set([...root.querySelectorAll('details[open]')].map(el => el.dataset.check));
    const modes = new Map([...root.querySelectorAll('.compare')].map(el => [el.dataset.shot, el.dataset.mode]));
    const focused = root.contains(document.activeElement) && document.activeElement;
    data = next;
    current = step;
    selected = step?.id;
    if (selected) {
      try { sessionStorage.setItem(key, selected); } catch {}
    }
    root.classList.toggle('evidence-only', !step);
    root.innerHTML = rail(run, data, step) + `<section class="stage">${stage(run, data, step)}<div role="status"></div></section>`;
    for (const el of root.querySelectorAll('details')) el.open = expanded.has(el.dataset.check);
    if (same) root.querySelectorAll('.compare').forEach(el => {
      if (el.querySelector('.switches')) changeMode(el, modes.get(el.dataset.shot) || 'both');
    });
    if (!step) return;
    get('.rail').scrollTop = railScroll;
    if (same) get('.stage').scrollTop = scroll;
    if (moved) {
      get('.stage h2')?.focus({ preventScroll: true });
      if (root.classList.contains('compact')) root.scrollTop = get('.rail').offsetHeight;
      else get('.step[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
    } else if (focused) {
      let target;
      if (focused.closest('form')) target = get('[data-note]');
      else if (focused.dataset.verdict === '') target = get('[data-verdict=pass]');
      else if (focused.matches('summary')) target = get(`[data-check="${CSS.escape(focused.closest('details').dataset.check)}"] summary`);
      else {
        const attr = focused.getAttributeNames().find(name => name.startsWith('data-'));
        if (attr) target = get(`button[${attr}="${CSS.escape(focused.getAttribute(attr))}"]`);
      }
      target?.focus({ preventScroll: true });
    } else if (!same && !root.classList.contains('compact')) {
      get('.step[aria-current=true]').scrollIntoView({ block: 'nearest' });
    }
  }

  async function refresh(change) {
    if (writing || (!change && (draft() || [...root.querySelectorAll('video')].some(v => !v.paused)))) return;
    const mine = ++revision;
    writing = Boolean(change);
    const id = encodeURIComponent(run.id);
    try {
      const response = await fetch(change ? `/runs/${id}/qa` : `/api/runs/${id}/qa/summary`, change ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...change, step: current.id, hash: current.hash, view: 'summary' }),
      } : { cache: 'no-store' });
      const next = await response.json();
      if (mine !== revision || !root.isConnected || (!change && draft())) return;
      if (!response.ok) throw new Error(next.error || 'Could not load QA.');
      const versions = next.pictures.map(p => [p.before, p.after].filter(Boolean).map(file => versionedFileUrl(run.id, file)));
      const stamp = JSON.stringify([next, qaAvailable(run), run.meta.shotsStale, versions]);
      if (change || stamp !== signature) draw(next);
      signature = stamp;
      if (change?.action === 'note') message(change.note.trim() ? 'Note saved.' : 'Note removed.');
      else if (change) message(change.verdict ? 'Verdict saved.' : 'Marked untested.');
      else if (get('[role=status]').classList.contains('no')) message('');
    } catch (error) {
      if (mine === revision) message(error.message || 'Could not load QA.', true);
    } finally {
      if (mine === revision) writing = false;
    }
  }

  function changeMode(section, mode) {
    section.dataset.mode = mode;
    section.querySelectorAll('button').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode)));
  }

  root.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || writing) return;
    const { step, mode, verdict } = button.dataset;
    if (mode) return changeMode(button.closest('.compare'), mode);
    if (draft() && draft().value !== draft().defaultValue && !button.matches('[data-cancel], form button, [data-note]')) {
      message('Save or cancel your note first.', true);
      draft().focus();
      return;
    }
    if (button.hasAttribute('data-list')) {
      root.scrollTop = 0;
      get('.step[aria-current=true]').focus({ preventScroll: true });
      return;
    }
    if (button.hasAttribute('data-launch')) return openQaWindow(run.id, null, current.id);
    if (button.hasAttribute('data-cancel')) {
      message('');
      get('form').reset();
      get('form').hidden = true;
      get('[data-note]').focus();
    } else if (button.hasAttribute('data-note')) {
      message('');
      get('form').hidden = false;
      draft().focus();
    } else if (step || verdict != null) {
      if (step) {
        selected = step;
        draw(data, true);
      } else refresh({ action: 'verdict', verdict: verdict || null });
    }
  });
  root.addEventListener('submit', event => {
    event.preventDefault();
    refresh({ action: 'note', note: draft().value });
  });
  const onQaRefresh = event => {
    if (!root.isConnected) return document.removeEventListener('orc:qa-refresh', onQaRefresh);
    if (!event.detail?.runId || event.detail.runId === run.id) refresh();
  };
  document.addEventListener('orc:qa-refresh', onQaRefresh);
  const resize = new ResizeObserver(() => root.classList.toggle('compact', root.clientWidth < 730));
  resize.observe(root);
  root.updateQa = next => { run = next; };
  async function poll() {
    if (!root.isConnected) { resize.disconnect(); document.removeEventListener('orc:qa-refresh', onQaRefresh); return; }
    if (!document.hidden && root.getClientRects().length) await refresh();
    setTimeout(poll, 3000);
  }
  poll();
}
