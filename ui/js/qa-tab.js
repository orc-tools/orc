// The run's QA tab first asks how to test the run: a tool, or its QA steps beside
// the live app. Anything else goes to Greg, in the box under it. The saved evidence
// is a guide behind that question, and all there is until the run can be tested
// live. Only a press here opens the app.
import { announce, CHAT_KEY, submitKey, versionedFileUrl } from './core.js';
import { chatTabAvailable } from './chat-timeline.js';
import { extraPictures, guidePosition, keepQaSummary, lastQaSummary, mediaSource, openQaWindow, outdated, qaAvailable, qaInPlace, qaTabView, walkthroughButtonHtml, walkthroughKey, walkthroughSlides } from './qa-launch.js';
import { hasDescription } from './run-results.js';
import { autoGrow } from './prompt-composer.js';
import { createGregChat } from './qa-greg-chat.js';
import { isQaRun } from './run-presentation.js';
import { apiJson, mediaUrl } from './qa-director-player.js';
import { ORC_WORDS, orcResult } from './qa-tester.js';
import { escapeHtml as esc, inlineMarkdown as md } from './qa-step-text.js';
import { qaToolsHtml } from './qa-tools.js';

const LOADING_WORDS_MS = 400;
const status = { pass: 'Passed', fail: 'Failed', skip: 'Skipped', running: 'Running' };
const tone = value => value === 'pass' ? 'yes' : value === 'fail' ? 'no' : 'muted';
const dot = '<i aria-hidden="true"></i>';
const path = step => step.path || step.api?.path || step.mcp?.tool || (step.kind === 'command' ? 'Command' : '');
const verdict = step => {
  const orc = orcResult(step);
  return orc ? `<span class="${{ passed: 'yes', failed: 'no', left: 'muted' }[orc.state]}">${ORC_WORDS[orc.state]}</span>`
    : `<span class="${tone(step.result.verdict)}">${status[step.result.verdict] || 'Untested'}</span>`;
};
const row = (name, html) => html ? `<dt>${name}</dt><dd>${html}</dd>` : '';
export const linked = (step, check) => step.checks?.includes(check.id) || check.parts?.some(part => step.checks?.includes(part.id));

export function checkDetails(run, check, related = false) {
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
  return `<div class="progress"><h2>Walkthrough</h2><span>${steps.length - count(null)} of ${steps.length} reviewed</span></div>
    <div class="counts">${jump('pass', 'passed')}${dot}${jump('fail', 'failed')}${dot}${jump(null, 'untested')}</div>`;
}

function checksList(run, checks) {
  return checks.length ? `<section class="checks"><h2>Build checks</h2>
    ${checks.map(c => checkDetails(run, c)).join('')}</section>` : '';
}

const BACK_TO_START = '<button class="back-to-start" data-start>‹  QA options</button>';
const liveHere = run => qaInPlace()?.session()?.runId === run.id;

function startHtml(run, { steps, source }) {
  const count = value => steps.filter(s => s.result.verdict === value).length;
  const tally = [[steps.length, steps.length === 1 ? 'step' : 'steps'], [count('pass'), 'passed'], [count('fail'), 'failed']]
    .filter(([n]) => n).map(([n, word]) => `${n} ${word}`).join(' · ');
  const load = liveHere(run) && qaInPlace().session().stepsOpened ? 'Resume QA steps' : source === 'pr-body' ? 'Load QA steps from PR' : 'Load QA steps';
  return `<h2 tabindex="-1">How do you want to QA this?</h2>
    <div class="qa-home-box">${qaToolsHtml({ attr: 'data-launch' })}
      ${steps.length ? `<div class="qa-home-note"><p>${tally}</p><orc-button class="qa-home-go" size="compact" data-launch="steps">${load}</orc-button></div>`
        : `<p class="qa-home-note">${isQaRun(run.meta) && run.meta.status === 'running' ? 'Orc is still writing the QA steps.' : 'This run has no QA steps.'} Open a tool to test it yourself.</p>`}</div>
    <div role="status"></div>`;
}

// The way to the saved guide, under everything else.
function guideLink({ steps, checks, pictures }) {
  const saved = [(pictures.length || steps.some(s => s.result.shots?.length || s.recordings?.length)) && 'pictures', checks.length && 'build checks']
    .filter(Boolean).join(' and ');
  return saved || steps.length ? `<button data-guide>${saved ? `See saved ${saved}` : 'Read the steps without the app'}</button>` : '';
}

function rail(run, { steps, checks, pictures }, current) {
  if (!steps.length) return '';
  const other = extraPictures({ steps, pictures });
  const evidence = step => {
    const pairs = pictures.filter(p => step.shots?.includes(p.label));
    if (pairs.some(p => outdated(run, p))) return 'Outdated';
    if (pairs.some(p => p.before && p.after)) return 'Before and after';
    if (pairs.some(p => p.after || p.before) || step.result.shots?.length || step.result.orc?.shot) return 'Screenshot';
    if (step.recordings?.length) return 'Recording';
    return step.kind === 'page' ? 'No screenshot' : path(step);
  };
  const item = step => `<button class="step" data-step="${step.id}" aria-current="${step === current}">
    <span class="num ${tone(step.result.verdict)}">${step.number}</span>
    <span><span class="step-title">${esc(step.title)}</span>
      <span class="status">${verdict(step)}${evidence(step) ? dot + esc(evidence(step)) : ''}</span>
    </span></button>`;
  const edge = steps.filter(s => s.group === 'edge');
  return `<section class="rail" aria-label="QA journey">
    ${qaAvailable(run) ? BACK_TO_START : ''}
    ${progress(steps, current)}
    ${steps.filter(s => s.group !== 'edge').map(item).join('')}
    ${edge.length ? '<h3>Edge cases</h3>' + edge.map(item).join('') : ''}
    ${other.length ? `<h3>Also in this run</h3>${other.map(p => {
      const file = p.after || p.before;
      return `<button class="step" data-pictures="${esc(p.label)}">
        ${file ? `<img src="${esc(mediaSource(run, file))}" alt="">` : ''}<span>${esc(p.title || p.label)}
        ${!file || outdated(run, p) ? `<span class="status">${file ? 'Outdated' : 'Unavailable'}</span>` : ''}</span></button>`;
    }).join('')}` : ''}
    ${checksList(run, checks)}
  </section>`;
}

export function picture(run, file, caption, description = '') {
  const url = esc(mediaSource(run, file));
  return `<figure><a href="${url}" aria-label="Enlarge ${esc(caption)}"><img src="${url}" alt="${esc(caption)}"></a>
    <figcaption><strong>${esc(caption)}</strong> ${esc(description)}</figcaption></figure>`;
}

function comparison(run, shot, unlink = false) {
  const { before, after } = shot;
  const pair = before && after;
  const warning = outdated(run, shot);
  const missing = !before && !after ? 'Neither screenshot is available.' : !after ? 'After screenshot missing.'
    : shot.missingBefore ? 'Before screenshot missing.' : shot.new ? 'New screen. No before screenshot.' : 'No before screenshot was saved.';
  return `<section class="compare" data-mode="both" data-shot="${esc(shot.label)}">
    <div class="compare-head"><h3>${esc(shot.title || shot.label)}</h3>
      ${unlink ? `<button data-unlink="${esc(shot.label)}">Unlink from step</button>` : ''}
      ${pair ? `<div class="switches" role="group" aria-label="Compare screenshots">
        <button data-mode="before" aria-pressed="false">Before</button><button data-mode="both" aria-pressed="true">Side by side</button>
        <button data-mode="after" aria-pressed="false">After</button>
      </div>` : ''}</div>
    ${warning ? '<p class="no">Outdated capture. The code has changed since this screenshot.</p>' : ''}
    ${pair ? '' : `<p class="muted">${missing}</p>`}
    <div class="pairing">${before ? picture(run, before, 'Before', shot.beforeCaption) : ''}${after ? picture(run, after, 'After', shot.afterCaption) : ''}</div>
  </section>`;
}

export function recording(run, clip) {
  const range = Number.isFinite(clip.startMs) && clip.endMs > clip.startMs ? `#t=${clip.startMs / 1000},${clip.endMs / 1000}` : '';
  // Give markup a place over the video without reparenting it mid-playback.
  return `<figure><div><video preload="metadata" controls playsinline src="${esc(mediaUrl(run.id, clip.path) + range)}"></video></div>
    <figcaption>${esc(clip.label)}</figcaption></figure>`;
}

function navigation(run, steps, step) {
  const index = steps.indexOf(step);
  const previous = steps[index - 1];
  const next = steps[index + 1];
  return `<div class="step-nav">
    ${previous ? `<button data-step="${previous.id}" title="${esc(previous.title)}">‹  Previous</button>` : ''}
    ${next ? `<button class="go" data-step="${next.id}" title="${esc(next.title)}">Next step  ›</button>`
      : chatTabAvailable(run) ? '<button class="go" data-done>Done</button>' : '<button class="go" data-list-all>All steps</button>'}
  </div>`;
}

function actions(run, steps, step) {
  const choice = (value, label) => `<button class="toggle-opt ${tone(value)}" data-verdict="${value}" aria-pressed="${(step.result.verdict || '') === value}">${label}</button>`;
  return `<div class="actions">
    <div class="verdict" role="group" aria-label="Your verdict"><span>Your verdict</span>
      ${choice('pass', '✓  Pass')}${choice('fail', '×  Fail')}
      ${step.result.verdict ? '<button data-verdict="" title="Mark this step untested">Clear</button>' : ''}
      <button data-note>${step.result.note ? 'Edit' : 'Add'} note</button></div>
    ${navigation(run, steps, step)}
  </div>
  <form class="note-form" hidden><textarea aria-label="Step note" rows="3" maxlength="2000">${esc(step.result.note)}</textarea>
    <button class="go">Save note</button> <button type="button" data-cancel>Cancel</button></form>`;
}

function terminal(step, pair) {
  const before = pair?.main?.tail?.split('\n') || [];
  const after = pair?.branch?.tail?.split('\n') || [];
  let first = 0;
  while (first < before.length && before[first] === after[first]) first++;
  const changed = first < Math.max(before.length, after.length);
  const lines = result => (result.tail || 'No output').split('\n').map((line, index) =>
    changed && index === first ? `<mark>${esc(line)}</mark>` : esc(line)).join('\n');
  const pane = (name, result) => `<figure><figcaption><strong>${esc(name)}</strong> · ${result.exitCode == null
    ? esc(result.state) : `Exit ${esc(result.exitCode)}`}${result.truncated ? ' · Last 16 KB' : ''}</figcaption>
    <pre>${lines(result)}</pre></figure>`;
  const difference = changed ? `The first difference in the displayed output is on line ${first + 1}.`
    : pair?.main?.exitCode !== pair?.branch?.exitCode ? 'Only the exit code changed.' : 'The displayed output and exit codes match.';
  const output = pair?.main ? `<p>${difference}</p>
    <div class="pairing">${pane(pair.base, pair.main)}${pane('This branch', pair.branch)}</div>`
    : step.result.command ? pane('Saved output', step.result.command) : '';
  return `${output}
    <button class="go" data-run-both ${pair?.pending ? 'disabled' : ''}>${pair?.pending ? 'Running in both checkouts…' : 'Run on main and this branch'}</button>
    ${pair?.error ? `<p role="alert">${esc(pair.error)}</p>` : ''}`;
}

function stage(run, { steps, pictures, checks }, step, pair) {
  const live = qaInPlace();
  const resume = liveHere(run) && live.session().stepId === (step?.id || null);
  const launch = qaAvailable(run) ? `<button class="go" data-launch="steps">${resume ? 'Resume live' : 'Try it live'}${live ? '' : '  ↗'}</button>` : '';
  if (!step) {
    const gallery = pictures.map(p => comparison(run, p)).join('');
    const hint = checks.length || gallery
      ? 'This run has no QA steps yet. You can review the saved evidence below.'
      : 'This run has no QA steps, build checks or screenshots yet.';
    return `${qaAvailable(run) ? BACK_TO_START : ''}<div class="topline"><h2>QA</h2>${launch}</div><p class="muted">${hint}</p>${checksList(run, checks)}${gallery}`;
  }
  const { result } = step;
  const tests = checks.filter(c => linked(step, c));
  const shots = pictures.filter(p => step.shots?.includes(p.label));
  const missing = (step.shots || []).filter(label => !shots.some(p => p.label === label));
  const unlinked = !shots.length && !missing.length && !result.shots.length && !result.orc?.shot && step.kind === 'page';
  const picker = pictures.length ? `<button data-pictures="">Run pictures (${pictures.length})</button>` : '';
  const outcome = result.mcp?.differences ? result.mcp.differences.map(diff => esc(diff.label)).join('<br>') || 'No differences.' : '';
  return `<div class="topline">
      <button data-list>‹  All steps</button>
      <div class="step-heading"><h2 tabindex="-1">${esc(step.title)}</h2>
        <div class="route">Step ${step.number} of ${steps.length}${step.group === 'edge' ? dot + 'Edge case' : ''}${path(step) ? dot + '<code>' + esc(path(step)) + '</code>' : ''}${dot}${verdict(step)}</div></div>
      ${!unlinked ? picker : ''}${launch}
    </div>
    <dl class="spec">
      ${row('Why it matters', md(step.why))}${row('Setup', md(step.setup))}
      ${row('Do this', md(step.do))}
      ${row('Command', step.command && `<code>${esc(step.command)}</code>`)}
      ${row('Request', step.api && `<code>${esc(step.api.method)} ${esc(step.api.path)}</code>`)}
      ${row('Tool', step.mcp && `<code>${esc(JSON.stringify(step.mcp.request))}</code>`)}
      ${row('Expected', md(step.expect))}
      ${row('Observed', md(step.observed) || outcome)}
      ${row('What Orc saw', esc(orcResult(step)?.note))}
      ${row('Note', esc(result.note))}
      ${row(tests.length === 1 ? 'Build check' : 'Build checks', tests.map(c => checkDetails(run, c, true)).join(''))}
    </dl>
    ${step.command ? `<div class="qa-command">${terminal(step, pair)}</div>` : ''}
    ${unlinked ? `<p class="missing muted">${picker ? `No screenshot linked to this step. ${picker}` : 'No screenshot was saved for this step.'}</p>` : ''}
    ${missing.map(label => `<p class="missing muted">Screenshot unavailable: ${esc(label)}
      ${step.linkedShots?.includes(label) ? `<button data-unlink="${esc(label)}">Unlink from step</button>` : ''}</p>`).join('')}
    ${shots.map(p => comparison(run, p, step.linkedShots?.includes(p.label))).join('')}
    ${result.orc?.shot ? picture(run, result.orc.shot.path, 'What Orc saw') : ''}
    ${result.shots.map(s => picture(run, s.path, 'Your capture')).join('')}
    ${(step.recordings || []).map(clip => recording(run, clip)).join('')}
    ${actions(run, steps, step)}`;
}

export function mountQa(run, container) {
  const root = document.createElement('div');
  root.className = 'run-qa';
  root.innerHTML = '<div role="status"></div>';
  container.replaceChildren(root);
  let data, current, signature, revision = 0, writing = false, missed = 0;
  const comparisons = new Map();
  let selected;
  // A run that could not be tested live yet stays on its guide when it can.
  // The guide lasts for this visit and a reload. The next visit asks again.
  let guide = !qaAvailable(run) || qaTabView(run.id) === 'guide';
  if (guide) qaTabView(run.id, '');
  let launched = 'steps', openings = 0;
  const asking = () => !guide && qaAvailable(run);
  const get = selector => root.querySelector(selector);
  function message(text, error = false) {
    const el = get('[role=status]');
    el.textContent = text;
    el.classList.remove('is-waiting');
    el.classList.toggle('no', error);
    if (error) el.scrollIntoView({ block: 'nearest' });
    else if (text) setTimeout(() => {
      if (el.textContent === text) el.textContent = '';
    }, 2500);
  }
  // The next read follows by itself, so a missed one never scrolls the page.
  // One can be Orc restarting, so a second says so.
  function missRead(reason) {
    missed += 1;
    if (missed < 2) return;
    const el = get('[role=status]');
    const text = data ? 'Updates interrupted. Showing the last steps. Retrying…' : `${reason || 'Could not load QA.'} Orc keeps trying.`;
    if (el.textContent === text) return;
    el.textContent = text;
    el.classList.remove('is-waiting');
    el.classList.add('no');
  }
  const draft = () => get('.note-form:not([hidden]) textarea');
  const reviewing = () => root.inert || draft() || get('dialog[open]') || [...root.querySelectorAll('video')].some(v => !v.paused);
  // Evidence-only runs may have QA without a pull request description.
  const offerWalkthrough = () => !hasDescription(run) && !!walkthroughKey(run);

  // The phone shell fits the keyboard. Scroll only the QA pane, leaving room
  // for both actions and at least one writable line on a short screen.
  function revealNote({ focus = false } = {}) {
    const field = draft();
    if (!field && !focus) return;
    const target = field || get('[data-note]');
    if (focus) target.focus({ preventScroll: true });
    const pane = root.classList.contains('compact') ? root : get('.stage');
    const bounds = pane.getBoundingClientRect();
    if (field) {
      const actions = field.form.offsetHeight - field.offsetHeight;
      field.style.maxHeight = `${Math.max(44, pane.clientHeight - actions - 12)}px`;
      if (field.selectionStart === field.value.length) field.scrollTop = field.scrollHeight;
    }
    const form = field?.form.getBoundingClientRect();
    const box = form && form.height <= bounds.height ? form : target.getBoundingClientRect();
    const gap = Math.min(6, (bounds.height - box.height) / 2);
    if (box.top < bounds.top + gap) pane.scrollTop += box.top - bounds.top - gap;
    else if (box.bottom > bounds.bottom - gap) pane.scrollTop += box.bottom - bounds.bottom + gap;
  }

  // Greg answers what is typed under the question. Opening a tool or the steps
  // carries the conversation on in his card there.
  let greg = null, start = null;
  const paintGreg = () => {
    start.classList.toggle('talking', greg.talking());
    greg.paint();
  };
  const growBox = input => autoGrow(input, { maxHeight: 160 });
  function mountStart() {
    greg ??= createGregChat({
      runId: run.id, announce, inline: true, scroller: root,
      placeholder: 'Ask, or say what to test…',
      where: () => ({ screen: 'start' }),
      isActive: () => root.isConnected && asking() && !root.inert,
      perform: openCard,
      stepsChanged: () => refresh(),
      submits: submitKey,
      onInput: growBox,
      onPaint: paintGreg,
    });
    if (start) return;
    start = document.createElement('section');
    start.className = 'start';
    start.innerHTML = '<div class="choices"></div><div class="talk"></div><div class="saved"></div>';
    start.children[1].append(greg.messages, greg.form);
    paintGreg();
    greg.load();
    requestAnimationFrame(() => growBox(greg.input));
  }

  // What Greg offers to open, on its press.
  function openCard({ kind, path: page, step, tab }) {
    if (kind === 'step' && !data.steps.some(s => s.id === step)) return 'That step is not in the list any more.';
    if (kind === 'page') openLive('browser', { page });
    else if (kind === 'step') openLive('steps', { step });
    else openLive(tab.toLowerCase());
    return null;
  }

  function drawStart(next) {
    const focused = root.contains(document.activeElement) && document.activeElement.dataset.launch;
    data = next;
    current = null;
    root.classList.remove('evidence-only', 'show-list');
    root.classList.add('asking');
    mountStart();
    start.firstElementChild.innerHTML = startHtml(run, data);
    start.lastElementChild.innerHTML = guideLink(data);
    if (!start.isConnected) root.replaceChildren(start);
    if (focused) get(`[data-launch="${focused}"]`)?.focus({ preventScroll: true });
  }

  function showGuide(on) {
    guide = on;
    draw(data, on);
    if (!on) get('h2').focus({ preventScroll: true });
  }

  function draw(next, moved = false) {
    if (asking()) return drawStart(next);
    root.classList.remove('asking');
    selected ??= guidePosition(run.id, next.steps);
    const step = next.steps.find(s => s.id === selected) || next.steps[0];
    const same = !moved && step && step.hash === current?.hash;
    const scroll = get('.stage')?.scrollTop || 0;
    const railScroll = get('.rail')?.scrollTop || 0;
    const expanded = new Set([...root.querySelectorAll('details[open]')].map(el => el.dataset.check));
    const modes = new Map([...root.querySelectorAll('.compare')].map(el => [el.dataset.shot, el.dataset.mode]));
    const focused = root.contains(document.activeElement) && document.activeElement;
    data = next;
    current = step;
    selected = step?.id;
    if (selected) guidePosition(run.id, next.steps, selected);
    root.classList.toggle('evidence-only', !step);
    if (moved) root.classList.remove('show-list');
    const start = !step && offerWalkthrough() ? walkthroughButtonHtml(run.id, walkthroughSlides(data)) : '';
    root.innerHTML = rail(run, data, step) + `<section class="stage">${start}${stage(run, data, step, comparisons.get(step?.hash))}<div role="status"></div></section>`;
    for (const el of root.querySelectorAll('details')) el.open = expanded.has(el.dataset.check);
    root.querySelectorAll('.compare').forEach(el => {
      if (el.querySelector('.switches')) changeMode(el, (same && modes.get(el.dataset.shot)) || (root.clientWidth < 550 ? 'after' : 'both'));
    });
    if (!step) return;
    get('.rail').scrollTop = railScroll;
    if (same) get('.stage').scrollTop = scroll;
    if (moved) {
      get('.stage h2')?.focus({ preventScroll: true });
      if (root.classList.contains('compact')) root.scrollTop = 0;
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

  function show(next, always = false) {
    const versions = next.pictures.map(p => [p.before, p.after].filter(Boolean).map(file => versionedFileUrl(run.id, file)));
    const stamp = JSON.stringify([next, qaAvailable(run), offerWalkthrough(), run.meta.shotsStale, versions]);
    const first = !data;
    if (always || stamp !== signature) draw(next);
    if (first) returnToLive();
    signature = stamp;
  }

  async function refresh(change) {
    if (writing || (!change && reviewing())) return;
    const mine = ++revision;
    writing = Boolean(change);
    const id = encodeURIComponent(run.id);
    try {
      const response = await fetch(change ? `/runs/${id}/qa` : `/api/runs/${id}/qa/summary`, change ? {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...change, step: current.id, hash: current.hash, view: 'summary' }),
      } : { cache: 'no-store' });
      const next = await response.json().catch(() => null);
      if (mine !== revision || !root.isConnected || (!change && reviewing())) return;
      if (!response.ok || !next) throw new Error(next?.error || '');
      missed = 0;
      keepQaSummary(run, next);
      show(next, Boolean(change));
      if (change?.action === 'note') message(change.note.trim() ? 'Note saved.' : 'Note removed.');
      else if (change?.action === 'link-shot') {
        root.classList.remove('show-list');
        get(`[data-shot="${CSS.escape(change.label)}"] h3`)?.scrollIntoView({ block: 'nearest' });
        message('Screenshots linked to this step.');
      } else if (change?.action === 'unlink-shot') message('Link removed. The pictures are still in this run.');
      else if (change) message(change.verdict ? 'Verdict saved.' : 'Marked untested.');
      else if (get('[role=status]').classList.contains('no')) message('');
    } catch (error) {
      if (mine !== revision) return;
      // The browser's words for no answer ("Load failed") name nothing.
      const reason = error instanceof TypeError ? '' : error.message;
      if (change) message(reason || 'Could not save. Try again.', true);
      else missRead(reason);
    } finally {
      if (mine === revision) writing = false;
    }
  }

  // The live app covers this tab. Its steps get a rail, and a tool the whole width.
  function openLive(view, { resume = false, step = current?.id, page = null } = {}) {
    const host = qaInPlace();
    const tool = view === 'steps' ? null : view;
    if (!host) {
      const first = data.steps.find(s => !s.result.verdict) || data.steps[0];
      return openQaWindow(run.id, null, tool ? null : step || first?.id, tool, page);
    }
    launched = view;
    qaTabView(run.id, view);
    // A second press while the first still loads takes over from it.
    const mine = ++openings;
    const forget = () => { if (mine === openings) qaTabView(run.id, ''); };
    return host.open(run.id, {
      ...(!resume && { step, tool, page, rail: tool ? 'folded' : 'shown' }),
      guide: root, guideLabel: guide ? 'Back to guide' : 'Back to QA options',
    }).then(open => {
      if (!open) forget();
    }).catch(() => {
      forget();
      message('Could not open live QA. Try again.', true);
    });
  }

  // Coming back to the tab, or reloading it, returns to the live view left open.
  // Another run's session is never put away for it.
  function returnToLive() {
    const view = qaTabView(run.id);
    const session = qaInPlace()?.session();
    if (!view || !asking() || !qaInPlace() || (session && session.runId !== run.id)) return;
    openLive(view, { resume: Boolean(session) });
  }

  async function compareCommand({ id, hash }) {
    const update = result => {
      comparisons.set(hash, result);
      if (current?.hash !== hash || !root.isConnected) return;
      const focused = get('[data-run-both]') === document.activeElement;
      get('.qa-command').innerHTML = terminal(current, result);
      if (focused) get('[data-run-both]').focus({ preventScroll: true });
    };
    update({ pending: true });
    try {
      update(await apiJson(`/runs/${encodeURIComponent(run.id)}/qa`, {
        method: 'POST', body: { action: 'compare-command', step: id, hash, view: 'summary' },
      }));
    } catch (error) {
      update({ error: error.message });
    }
  }

  function showPictures(label) {
    const dialog = document.createElement('dialog');
    dialog.className = 'run-pictures';
    dialog.setAttribute('aria-label', 'Run pictures');
    // Start with the chosen thumbnail even before the other images have a height.
    const first = data.pictures.find(p => p.label === label);
    const pictures = first ? [first, ...data.pictures.filter(p => p !== first)] : data.pictures;
    dialog.innerHTML = `<header class="topline"><h2>Run pictures</h2><button data-close>Close</button></header>
      ${pictures.map(p => {
        const linked = data.steps.filter(s => s.shots?.includes(p.label));
        const where = linked.map(s => s === current ? 'This step' : `<button data-step="${s.id}">Step ${s.number}</button>`);
        return `${comparison(run, p)}<div class="picture-links">${where.join(' · ') || 'Not linked to a step'}
          ${!linked.includes(current) && p.linkable ? `<button class="go" data-link="${esc(p.label)}">Link to step ${current.number}</button>` : ''}</div>`;
      }).join('')}`;
    root.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
  }

  root.addEventListener('error', event => {
    const image = event.target;
    if (image.tagName !== 'IMG') return;
    const link = image.closest('a');
    if (link) link.replaceWith('Screenshot unavailable.');
    else image.remove();
  }, true);
  root.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
        || event.target.closest('form, dialog, video, .switches') || !current) return;
    const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    const step = direction && data.steps[data.steps.indexOf(current) + direction];
    if (!step) return;
    event.preventDefault();
    get(`.step[data-step="${CSS.escape(step.id)}"]`).click();
  });
  root.addEventListener('click', event => {
    // The shell enlarges picture links. Dismiss the modal so it doesn't cover the viewer.
    event.target.closest('.run-pictures figure a')?.closest('dialog').close();
    const button = event.target.closest('button, orc-button');
    if (!button || writing) return;
    const { step, mode, verdict } = button.dataset;
    if (mode) return changeMode(button.closest('.compare'), mode);
    if (draft() && draft().value !== draft().defaultValue && !button.matches('[data-cancel], form button, [data-note]')) {
      message('Save or cancel your note first.', true);
      return revealNote({ focus: true });
    }
    if (button.hasAttribute('data-run-both')) return compareCommand(current);
    if (button.hasAttribute('data-pictures')) {
      event.stopPropagation(); // A thumbnail opens the picker, not the shell's image viewer too.
      return showPictures(button.dataset.pictures);
    }
    button.closest('dialog')?.close();
    if (button.hasAttribute('data-link')) return refresh({ action: 'link-shot', label: button.dataset.link });
    if (button.hasAttribute('data-unlink')) return refresh({ action: 'unlink-shot', label: button.dataset.unlink });
    if (button.hasAttribute('data-done')) {
      guidePosition(run.id, data.steps, data.steps[0].id); // Next time starts over.
      location.hash = `${encodeURIComponent(run.id)}/${CHAT_KEY}`;
      return;
    }
    if (button.matches('[data-list], [data-list-all]')) {
      root.classList.add('show-list');
      root.scrollTop = 0;
      get('.step[aria-current=true]').focus();
      return;
    }
    if (button.hasAttribute('data-launch')) {
      get('.note-form')?.setAttribute('hidden', '');
      root.querySelectorAll('video').forEach(v => v.pause());
      button.focus({ preventScroll: true });
      return openLive(button.dataset.launch);
    }
    if (button.matches('[data-guide], [data-start]')) return showGuide(button.hasAttribute('data-guide'));
    if (button.hasAttribute('data-cancel')) {
      message('');
      get('.note-form').reset();
      get('.note-form').hidden = true;
      revealNote({ focus: true });
    } else if (button.hasAttribute('data-note')) {
      message('');
      get('.note-form').hidden = false;
      revealNote({ focus: true });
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
    if (!event.detail?.runId || event.detail.runId === run.id) {
      signature = null;
      refresh();
      greg?.load();
    }
  };
  root.onLiveStep = id => {
    if (!id || id === selected || !data.steps.some(s => s.id === id)) return;
    selected = id;
    guidePosition(run.id, data.steps, id);
  };
  root.onLiveClosed = () => {
    qaTabView(run.id, '');
    get(`[data-launch="${launched}"]`)?.focus({ preventScroll: true });
  };
  document.addEventListener('orc:qa-refresh', onQaRefresh);
  const keepGuide = () => {
    if (guide && root.isConnected && qaAvailable(run) && !qaTabView(run.id)) qaTabView(run.id, 'guide');
  };
  window.addEventListener('pagehide', keepGuide);
  const resize = new ResizeObserver(() => {
    root.classList.toggle('compact', root.clientWidth < 730);
    if (root.clientWidth >= 730) root.classList.remove('show-list');
    revealNote();
  });
  resize.observe(root);
  root.updateQa = next => { run = next; };
  async function poll() {
    if (!root.isConnected) {
      resize.disconnect();
      document.removeEventListener('orc:qa-refresh', onQaRefresh);
      window.removeEventListener('pagehide', keepGuide);
      greg?.dispose();
      return;
    }
    if (!document.hidden && root.getClientRects().length) await refresh();
    setTimeout(poll, 3000);
  }
  const last = lastQaSummary(run);
  if (last) show(last);
  // A quick first read never shows its words.
  else setTimeout(() => {
    const status = get('[role=status]');
    if (data || status.textContent) return;
    status.classList.add('is-waiting');
    status.textContent = 'Loading QA…';
  }, LOADING_WORDS_MS);
  poll();
}

export function changeMode(section, mode) {
  section.dataset.mode = mode;
  section.querySelectorAll('button[data-mode]').forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.mode === mode)));
}
