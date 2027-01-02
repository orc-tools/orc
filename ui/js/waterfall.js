// orc-ui: Run settings' waterfall, the first thing on the page: what the run
// did, turn by turn and step by step, on one axis of working time, over a row
// that opens on who did it: the run's agent by model, its subagents and its
// Orchestrate workers. Pointing at a row sets it apart from the rest and
// opens its time, tokens and estimated cost. The figures come from
// waterfall-model.js; this file draws.

import { $, announce, esc, keepRecent } from './core.js';
import { modelLabel } from './run-presentation.js';
import { ACTIVITIES, costTokens, costUsd, crewRows, helpersText, isWorker, layout, openTurns, readWaterfall, rowDetail, rowInCrew, rowSeconds, rows, shareText, spanText, tokenTotal, workerTotals } from './waterfall-model.js';

// A working run's last step grows as it goes.
const LIVE_REFRESH_MS = 5000;
// The server reads a long transcript over several requests.
const MORE_REFRESH_MS = 200;
// A bar narrower than this is a hairline nobody can point at.
const MIN_BAR_PERCENT = 0.35;

// Per run: what was last read and how the reader left the chart, so the
// page's redraw on every poll puts both back.
const WATERFALL_CACHE_MAX = 24;
const cache = new Map();
let view = null;

const STARTED = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const startedLabel = stamp => {
  const at = Date.parse(stamp);
  return Number.isFinite(at) ? STARTED.format(new Date(at)) : '';
};
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const percent = share => `${(share * 100).toFixed(3)}%`;
const modelName = model => modelLabel(model) || model || '';
// Beside a row's label there is room for the model's own name only.
const modelTag = model => modelName(model).replace(/^Claude /, '');
const OPEN_ICON = '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M4.5 2.5h5v5M9.5 2.5 3 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function statusText(entry) {
  const data = entry.data;
  if (entry.failed) return data?.turns?.length
    ? 'The waterfall could not be refreshed. These steps may be out of date.'
    : 'The waterfall could not be read. Orc keeps trying.';
  if (data.unavailable) return data.unavailable;
  if (!data.turns.length) return 'Nothing to chart yet. The first turn will appear here.';
  return '';
}

// The run in one line: how long its agent worked, what that cost and in how
// many turns. The rest of the totals are under Who did the work.
function totalsHtml(data) {
  return [[spanText(data.seconds), 'working'], [costUsd(data.cost, data.unpriced?.length), 'estimated'],
    [String(data.turns.length), data.turns.length === 1 ? 'turn' : 'turns']]
    .map(([figure, word]) => `<span><b>${esc(figure)}</b> ${word}</span>`).join(' ');
}

const withEffort = (model, effort) => [model, effort ? `${effort} effort` : ''].filter(Boolean).join(' · ');

// Who did the work. With more than one entry each is a button that keeps only
// its rows of the chart lit.
function crewHtml(data, entry, crew) {
  const pick = crew.length > 1;
  const body = crew.map(member => {
    const who = `<span class="wf-crew-name">${esc(member.title)}</span><span class="wf-crew-model">${esc(withEffort(modelName(member.model), member.effort) || 'Model not recorded')}</span>`;
    return `<div class="wf-row wf-crew-row" role="row" data-kind="${member.kind}"${pick ? ` data-wf-crew="${esc(member.key)}"` : ''}>
      <span class="wf-label" role="cell"><span class="wf-crew-mark" data-kind="${member.kind}" aria-hidden="true"></span>${pick
        ? `<button type="button" class="wf-crew-who" aria-pressed="${entry.crew === member.key}">${who}</button>`
        : `<span class="wf-crew-who">${who}</span>`}</span>
      <span class="wf-num" role="cell">${member.seconds > 0 ? esc(spanText(member.seconds)) : '—'}</span>
      <span class="wf-num" role="cell">${esc(costTokens(member.tokens))}</span>
      <span class="wf-num" role="cell">${esc(costUsd(member.cost, member.unpriced.length))}</span>
    </div>`;
  }).join('');
  return `<div class="wf-crew" role="table" aria-label="Who did this run’s work, with the model, time, tokens and estimated cost of each">
    <div class="wf-row wf-header" role="row">
      <span role="columnheader">Agent</span>
      <span class="wf-num" role="columnheader">Time</span>
      <span class="wf-num" role="columnheader">Tokens</span>
      <span class="wf-num" role="columnheader">Est. cost</span>
    </div>
    <div role="rowgroup">${body}</div>
  </div>
  ${totalsNotes(data).map(note => `<p class="control-help">${esc(note)}</p>`).join('')}`;
}

// The run's tokens and its time on the clock, then what the estimate counts.
function totalsNotes(data) {
  const tokens = data.tokens || {};
  const cached = (tokens.cacheRead || 0) + (tokens.cache5m || 0) + (tokens.cache1h || 0);
  const elapsed = (Date.parse(data.endedAt) - Date.parse(data.startedAt)) / 1000;
  const steps = plural(data.turns.reduce((count, turn) => count + turn.steps.length, 0), 'step');
  const workers = workerTotals(data);
  // A worker is a run of its own, so its cost is named beside the run's.
  return [
    `${costTokens(tokenTotal(tokens))} tokens: ${costTokens(tokens.input)} in, ${costTokens(tokens.output)} out, ${costTokens(cached)} from cache. ${steps}${elapsed > 0 ? ` over ${spanText(elapsed)} from start to ${data.live ? 'now' : 'finish'}` : ''}.`,
    [data.unpriced?.length ? `No price for ${data.unpriced.join(', ')}.` : 'Costs are at API rates; plans do not bill per token.',
      workers.cost > 0 ? `${plural(workers.count, 'worker')} cost ${costUsd(workers.cost)} more, ${workers.count === 1 ? 'in its own run' : 'each in its own run'}.` : ''].filter(Boolean).join(' '),
  ];
}

// The row under the chart is in the page already, so what it holds and
// whether it is open outlast a redraw; only its words change.
function paintCrew(data, entry) {
  const fold = view.root.querySelector('[data-wf-crew-fold]');
  const crew = data ? crewRows(data) : [];
  fold.hidden = !crew.length;
  if (!crew.length) return;
  if (!crew.some(member => member.key === entry.crew)) entry.crew = null;
  const [main] = crew;
  fold.querySelector('.settings-fold-value').textContent = helpersText(data) || withEffort(modelName(main.model), main.effort) || main.title;
  fold.querySelector('[data-wf-crew-body]').innerHTML = crewHtml(data, entry, crew);
}

// The old Servers floor's 30° diamonds. Each stack sits on the same pad;
// cropping the SVG just above its roof puts the label there at any width.
function stackHtml(key, fraction) {
  // Keep six units for the lamp, even on a fraction of a second.
  const h = 6 + Math.round(52 * fraction);
  const roof = key === 'agent' ? 'fill="url(#wf-hatch)"' : 'class="wf-roof"';
  return `<svg class="wf-stack" viewBox="0 ${62 - h} 100 ${54 + h}" aria-hidden="true" focusable="false">
    <path class="wf-pad" d="M3 86l47-27 47 27-47 27Z"/>
    <g class="wf-block">
      <path class="wf-left" d="M12 86l38 22v-${h}l-38-22Z"/>
      <path class="wf-right" d="M50 108l38-22v-${h}l-38 22Z"/>
      <path ${roof} d="M12 86l38-22 38 22-38 22Z" transform="translate(0 -${h})"/>
      <circle class="wf-lamp" cx="58" cy="${103.5 - h / 2}" r="2.5"/>
    </g>
  </svg>`;
}

function legendHtml(data, entry) {
  const activities = ACTIVITIES.filter(({ key }) => data.spent?.[key] > 0);
  if (activities.length < 2 || !activities.some(({ key }) => key === entry.activity)) entry.activity = null;
  if (!activities.length) return '';
  const longest = Math.max(...activities.map(({ key }) => data.spent[key]));
  const stacks = activities.map(({ key, label }) => {
    const seconds = data.spent[key];
    const time = esc(spanText(seconds)), share = esc(shareText(seconds, data.seconds));
    return `<button type="button" class="wf-legend-item" data-wf-activity="${key}" style="--wf-color:var(--wf-${key})"
        aria-label="${label}, ${time}, ${share} of working time" ${activities.length === 1 ? 'disabled' : `aria-pressed="${entry.activity === key}"`}>
      <span class="wf-tag">${label}<small><span class="wf-duration">${time} · </span>${share}</small></span>
      ${stackHtml(key, seconds / longest)}
    </button>`;
  }).join('');
  return `<div class="wf-legend" role="group" aria-label="Working time by activity">
    <svg class="wf-floor" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="wf-tiles" width="92" height="53" patternUnits="userSpaceOnUse"><path d="M0 26.5 46 0 92 26.5 46 53Z"/></pattern>
        <pattern id="wf-hatch" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="var(--panel)"/><path d="M0 8 8 0"/></pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#wf-tiles)"/>
    </svg>${stacks}
  </div>`;
}

function barHtml(row, scale) {
  const item = row.item;
  const from = scale.position(item.start), to = scale.position(item.end, 'end');
  const width = Math.max((to - from) * 100, MIN_BAR_PERCENT);
  const style = `left:${percent(Math.min(from, 1 - width / 100))};width:${width.toFixed(3)}%`;
  if (row.kind === 'agent') return `<span class="wf-bar wf-bar-agent" data-status="${esc(item.status)}" style="${style}"></span>`;
  const span = Math.max(item.end - item.start, 0.001);
  const segments = row.segments.map(([start, end, activity]) =>
    `<span class="wf-seg" data-a="${activity}" style="left:${percent((start - item.start) / span)};width:${percent((end - start) / span)}"></span>`).join('');
  return `<span class="wf-bar" style="${style}">${segments}</span>`;
}

function rowHtml(row, index, scale, entry, data) {
  const item = row.item;
  const label = row.kind === 'agent' ? item.name : item.label;
  const worker = row.kind === 'agent' && isWorker(item);
  const kindWord = worker ? 'Worker' : item.kind === 'swarm' ? 'Swarm worker' : item.kind === 'workflow' ? 'Workflow' : 'Subagent';
  const lead = row.kind === 'turn'
    ? `<span class="wf-chevron" aria-hidden="true">${row.expandable ? '<svg viewBox="0 0 12 12" width="12" height="12"><path d="M4.5 2.5 8 6l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</span><span class="wf-index" aria-hidden="true">${row.turn.index}</span><span class="sr-only">Turn ${row.turn.index}: </span>`
    : row.kind === 'agent' ? `<span class="wf-crew-mark" data-kind="${worker ? 'worker' : 'subagent'}" aria-hidden="true"></span><span class="sr-only">${kindWord}: </span>` : '';
  const live = data.live && row.turn.index === data.turns.length && (row.kind === 'turn' || item === row.turn.steps.at(-1));
  const failed = item.failed ? `<span class="wf-failed">${item.failed} failed</span>` : worker && item.status === 'error' ? '<span class="wf-failed">Failed</span>' : '';
  const model = row.model ? `<span class="wf-model" title="${esc(modelName(row.model))}"><span class="sr-only">, on </span>${esc(modelTag(row.model))}</span>` : '';
  const open = worker && item.runId ? `<a class="wf-open" href="#${encodeURIComponent(item.runId)}/__control__" title="Open this worker’s run" aria-label="Open the run of worker ${esc(label)}">${OPEN_ICON}</a>` : '';
  const attrs = [
    `class="wf-row wf-${row.kind}"`, 'role="row"', `aria-level="${row.kind === 'turn' ? 1 : 2}"`, `data-key="${row.key}"`, `tabindex="${entry.focusKey === row.key ? 0 : -1}"`, `style="--i:${index}"`,
    row.expandable ? `aria-expanded="${row.open}"` : '', live ? 'data-live' : '', entry.pinned === row.key ? 'data-pinned' : '',
    entry.crew && !rowInCrew(row, entry.crew) ? 'data-out' : '',
  ].filter(Boolean).join(' ');
  return `<div ${attrs}>
    <span class="wf-label" role="gridcell">${lead}<span class="wf-text" title="${esc(label)}">${esc(label)}</span>${failed}${model}${open}</span>
    <span class="wf-track" role="gridcell">${barHtml(row, scale)}</span>
    <span class="wf-num" role="gridcell">${esc(spanText(rowSeconds(row)))}</span>
    <span class="wf-num" role="gridcell">${esc(costUsd(item.cost, item.unpriced?.length))}</span>
  </div>`;
}

// Tick lines and the waits between turns, painted behind every row's track
// as one background so they line up without measuring anything.
function trackBackground(scale) {
  // The first line sits at 0. A stop below zero makes WebKit tint the whole
  // track, so a line's start never goes under it.
  const line = position => {
    const from = `max(0px, ${percent(position)} - .5px)`, to = `calc(${percent(position)} + .5px)`;
    return `linear-gradient(to right, transparent ${from}, var(--wf-line) ${from}, var(--wf-line) ${to}, transparent ${to})`;
  };
  const wait = ({ from, to }) => `linear-gradient(to right, transparent ${percent(from)}, var(--wf-wait) ${percent(from)}, var(--wf-wait) ${percent(to)}, transparent ${percent(to)})`;
  return [...scale.waits.map(wait), ...scale.ticks.map(tick => line(tick.position))].join(', ') || 'none';
}

function chartHtml(data, entry, list) {
  const scale = layout(data);
  if (!list.some(row => row.key === entry.focusKey)) entry.focusKey = list[0]?.key;
  const body = list.map((row, index) => rowHtml(row, index, scale, entry, data)).join('');
  const ticks = scale.ticks.map(tick => `<span class="wf-tick" style="left:${percent(tick.position)}">${esc(tick.label)}</span>`).join('');
  return `<div class="wf-chart" role="treegrid" aria-label="This run’s turns and steps, with the time and estimated cost of each"${entry.activity ? ` data-activity="${entry.activity}"` : ''} style="--wf-track:${trackBackground(scale)}">
    <div class="wf-row wf-header" role="row">
      <span role="columnheader">Turn</span>
      <span class="wf-axis" role="columnheader"><span class="sr-only">Timeline</span><span aria-hidden="true">${ticks}</span></span>
      <span class="wf-num" role="columnheader">Time</span>
      <span class="wf-num" role="columnheader">Est. cost</span>
    </div>
    <div class="wf-rows" role="rowgroup">${body}</div>
    <div class="wf-card" id="wf-card" hidden></div>
  </div>`;
}

function line(className, text) {
  const node = document.createElement('div');
  node.className = className;
  node.textContent = text;
  return node;
}

function figure(label, value, foot) {
  const node = document.createElement('div');
  node.className = 'wf-figure';
  node.append(line('wf-figure-label', label), line('wf-figure-value', value), line('wf-figure-foot', foot));
  return node;
}

function cardNodes(detail) {
  const nodes = [line('wf-card-kicker', [detail.kicker, startedLabel(detail.startedAt)].filter(Boolean).join(' · ')), line('wf-card-title', detail.title)];
  const figures = document.createElement('div');
  figures.className = 'wf-figures';
  figures.append(
    figure('Time', spanText(detail.seconds), detail.timeShare ? `${detail.timeShare} of the run` : detail.status === 'running' ? 'Still running' : 'Alongside the run'),
    figure('Tokens', costTokens(detail.tokens), detail.tokens ? `in ${costTokens(detail.input)} · out ${costTokens(detail.output)}` : 'None recorded'),
    figure('Estimated cost', costUsd(detail.cost, detail.unpriced.length), detail.unpriced.length ? `No price for ${detail.unpriced.join(', ')}` : detail.costShare ? `${detail.costShare} of the run` : 'At API rates'),
  );
  nodes.push(figures);
  if (detail.idleBefore) nodes.push(line('wf-card-cache', `Started after ${spanText(detail.idleBefore)} idle`));
  if (detail.cacheRead || detail.cacheWrite) nodes.push(line('wf-card-cache', `Cache: ${costTokens(detail.cacheRead)} read · ${costTokens(detail.cacheWrite)} written`));
  if (detail.spent.length) {
    const split = document.createElement('div');
    split.className = 'wf-split';
    const bar = document.createElement('div');
    bar.className = 'wf-split-bar';
    const list = document.createElement('ul');
    list.className = 'wf-split-list';
    for (const activity of detail.spent) {
      const part = document.createElement('span');
      part.dataset.a = activity.key;
      part.style.flexGrow = String(activity.seconds);
      bar.append(part);
      const item = document.createElement('li');
      const key = document.createElement('span');
      key.className = 'wf-key';
      key.dataset.a = activity.key;
      item.append(key, `${activity.label} ${spanText(activity.seconds)}`);
      list.append(item);
    }
    split.append(bar, list);
    nodes.push(split);
  }
  if (detail.failed) nodes.push(line('wf-card-failed', `${plural(detail.failed, 'tool call')} failed`));
  if (detail.error) nodes.push(line('wf-card-failed', detail.error));
  if (detail.highlights.length) {
    const list = document.createElement('ul');
    list.className = 'wf-highlights';
    for (const text of detail.highlights) list.append(Object.assign(document.createElement('li'), { textContent: text }));
    nodes.push(list);
  }
  if (detail.models.length) nodes.push(line('wf-card-model', [detail.models.map(modelName).join(', '), detail.effort ? `${detail.effort} effort` : ''].filter(Boolean).join(' · ')));
  return nodes;
}

// The row the reader is on: under the pointer, else focused by keyboard,
// else the one they clicked to keep.
const activeKey = () => view && (view.hovered || view.focused || view.entry.pinned);

function paintActive() {
  if (!view) return;
  const chart = view.root.querySelector('.wf-chart'), card = view.root.querySelector('.wf-card');
  if (!chart || !card) return;
  const key = activeKey();
  const row = key && view.rows.find(candidate => candidate.key === key);
  chart.querySelectorAll('.wf-row[data-on]').forEach(node => node.removeAttribute('data-on'));
  chart.querySelectorAll('.wf-row[aria-describedby]').forEach(node => node.removeAttribute('aria-describedby'));
  const node = row && chart.querySelector(`.wf-row[data-key="${row.key}"]`);
  if (!node) {
    chart.removeAttribute('data-active');
    card.hidden = true;
    return;
  }
  // A turn brings its steps with it; a step stands alone.
  const group = row.kind === 'turn' ? view.rows.filter(candidate => candidate.turn === row.turn) : [row];
  for (const member of group) chart.querySelector(`.wf-row[data-key="${member.key}"]`)?.setAttribute('data-on', '');
  const bar = node.querySelector('.wf-bar');
  chart.style.setProperty('--wf-from', bar.style.left);
  chart.style.setProperty('--wf-span', bar.style.width);
  chart.setAttribute('data-active', '');
  node.setAttribute('aria-describedby', 'wf-card');
  card.replaceChildren(...cardNodes(rowDetail(row, view.entry.data)));
  card.hidden = false;
  const track = node.querySelector('.wf-track');
  const left = track.offsetLeft + bar.offsetLeft;
  card.style.left = `${Math.max(0, Math.min(left, chart.clientWidth - card.offsetWidth))}px`;
  const below = node.offsetTop + node.offsetHeight + 6;
  const scroller = $('content');
  const room = scroller.getBoundingClientRect().bottom - node.getBoundingClientRect().bottom;
  const above = node.offsetTop - card.offsetHeight - 6;
  card.style.top = `${room < card.offsetHeight + 12 && above >= 0 ? above : below}px`;
}

// The chart's rows as they stand: the newest turn of a working run is open,
// and so is each one the reader opened.
const visibleRows = ({ data, picked }) => rows(data, openTurns(data.turns, data.live, picked));

function paint({ animate = false } = {}) {
  if (!view) return;
  const { root, entry } = view;
  const data = entry.data;
  const ready = data && !data.unavailable && data.turns.length;
  const status = root.querySelector('[data-wf-status]');
  status.textContent = statusText(entry);
  status.classList.toggle('control-error', entry.failed);
  root.querySelector('[data-wf-totals]').innerHTML = ready ? totalsHtml(data) : '';
  // A working run redraws every few seconds; whatever is being read keeps
  // focus: an activity, a row, a worker row's link or one of the crew.
  const held = root.contains(document.activeElement) ? document.activeElement : null;
  const focused = held && { activity: held.dataset.wfActivity, key: held.closest('.wf-row[data-key]')?.dataset.key, link: held.matches('a'), crew: held.closest('[data-wf-crew]')?.dataset.wfCrew };
  paintCrew(ready ? data : null, entry);
  const body = root.querySelector('[data-wf-body]');
  body.setAttribute('aria-busy', 'false');
  if (!ready) {
    view.rows = [];
    body.innerHTML = '';
    return;
  }
  view.rows = visibleRows(entry);
  if (!view.rows.some(row => row.key === entry.focusKey)) entry.focusKey = view.rows[0].key;
  body.innerHTML = legendHtml(data, entry) + chartHtml(data, entry, view.rows);
  body.querySelector('.wf-chart').toggleAttribute('data-enter', animate);
  if (focused?.activity) body.querySelector(`[data-wf-activity="${focused.activity}"]`)?.focus({ preventScroll: true });
  else if (focused?.crew) [...root.querySelectorAll('[data-wf-crew]')].find(node => node.dataset.wfCrew === focused.crew)?.querySelector('button').focus({ preventScroll: true });
  else if (focused?.key) {
    // A step whose turn has since folded hands its focus to the turn.
    const row = body.querySelector(`.wf-row[data-key="${focused.key}"]`) || body.querySelector(`.wf-row[data-key="${focused.key.replace(/[sa]\d+$/, '')}"]`);
    ((focused.link && row?.querySelector('.wf-open')) || row)?.focus({ preventScroll: true });
  }
  paintActive();
}

function focusRow(key) {
  view.entry.focusKey = key;
  view.root.querySelectorAll('.wf-row[data-key]').forEach(node => { node.tabIndex = node.dataset.key === key ? 0 : -1; });
  view.root.querySelector(`.wf-row[data-key="${key}"]`)?.focus();
}

function toggleTurn(row, open = !row.open) {
  if (!row.expandable || row.open === open) return;
  const { entry } = view;
  entry.picked.set(row.turn.index, open);
  if (entry.pinned && !visibleRows(entry).some(candidate => candidate.key === entry.pinned)) entry.pinned = null;
  paint();
  focusRow(row.key);
  announce(`Turn ${row.turn.index} ${open ? 'expanded' : 'collapsed'}`);
}

function activate(row) {
  if (row.kind === 'turn' && row.expandable) return toggleTurn(row);
  view.entry.pinned = view.entry.pinned === row.key ? null : row.key;
  view.root.querySelectorAll('.wf-row[data-pinned]').forEach(node => node.removeAttribute('data-pinned'));
  if (view.entry.pinned) view.root.querySelector(`.wf-row[data-key="${row.key}"]`)?.setAttribute('data-pinned', '');
  paintActive();
}

const rowAt = target => {
  const key = target.closest?.('.wf-row[data-key]')?.dataset.key;
  return key ? view.rows.find(row => row.key === key) : null;
};

function onKeydown(event) {
  // A worker row's link to its run keeps its own keys.
  const row = event.target.closest?.('a') ? null : rowAt(event.target);
  if (!row) return;
  const index = view.rows.indexOf(row);
  const move = to => { event.preventDefault(); focusRow(view.rows[Math.max(0, Math.min(to, view.rows.length - 1))].key); };
  if (event.key === 'ArrowDown') move(index + 1);
  else if (event.key === 'ArrowUp') move(index - 1);
  else if (event.key === 'Home') move(0);
  else if (event.key === 'End') move(view.rows.length - 1);
  else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); activate(row); }
  else if (event.key === 'ArrowRight' && row.kind === 'turn') { event.preventDefault(); toggleTurn(row, true); }
  else if (event.key === 'ArrowLeft') {
    event.preventDefault();
    if (row.kind === 'turn') toggleTurn(row, false); else focusRow(`t${row.turn.index}`);
  } else if (event.key === 'Escape' && view.entry.pinned) {
    event.preventDefault();
    view.entry.pinned = null;
    view.root.querySelectorAll('.wf-row[data-pinned]').forEach(node => node.removeAttribute('data-pinned'));
    paintActive();
  }
}

function bind(root) {
  root.addEventListener('pointerover', event => {
    if (event.pointerType === 'touch') return;
    const key = rowAt(event.target)?.key || null;
    if (key === view.hovered) return;
    view.hovered = key;
    paintActive();
  });
  root.addEventListener('pointerleave', () => {
    if (!view.hovered) return;
    view.hovered = null;
    paintActive();
  });
  root.addEventListener('focusin', event => {
    // A click focuses too; only a keyboard's focus should open the card.
    const row = event.target.matches?.('.wf-row:focus-visible') ? rowAt(event.target) : null;
    view.focused = row?.key || null;
    if (row) view.entry.focusKey = row.key;
    paintActive();
  });
  root.addEventListener('focusout', () => {
    if (!view.focused) return;
    view.focused = null;
    paintActive();
  });
  root.addEventListener('click', event => {
    const legend = event.target.closest('[data-wf-activity]:enabled');
    if (legend) {
      const { entry } = view;
      entry.activity = entry.activity === legend.dataset.wfActivity ? null : legend.dataset.wfActivity;
      legend.setAttribute('data-moved', '');
      root.querySelectorAll('[data-wf-activity]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.wfActivity === entry.activity)));
      const chart = root.querySelector('.wf-chart');
      if (entry.activity) chart?.setAttribute('data-activity', entry.activity); else chart?.removeAttribute('data-activity');
      return;
    }
    const member = event.target.closest('[data-wf-crew]');
    if (member) {
      const { entry } = view;
      entry.crew = entry.crew === member.dataset.wfCrew ? null : member.dataset.wfCrew;
      root.querySelectorAll('[data-wf-crew]').forEach(node => node.querySelector('button').setAttribute('aria-pressed', String(node.dataset.wfCrew === entry.crew)));
      for (const row of view.rows) root.querySelector(`.wf-row[data-key="${row.key}"]`)?.toggleAttribute('data-out', Boolean(entry.crew) && !rowInCrew(row, entry.crew));
      return;
    }
    if (event.target.closest('a')) return;
    const row = rowAt(event.target);
    if (row) activate(row);
  });
  root.addEventListener('keydown', onKeydown);
  root.querySelector('[data-wf-crew-fold]').addEventListener('toggle', event => { view.entry.crewOpen = event.target.open; });
}

async function load(current, request) {
  if (current.loading) return;
  clearTimeout(current.timer);
  current.loading = true;
  const data = await (request || readWaterfall(current.runId));
  current.loading = false;
  if (view !== current || !current.root.isConnected) return;
  // An empty first slice of a long transcript is still loading. Keep the
  // waiting line (or the last good chart) until there is an answer to show.
  const { entry } = current;
  if (!data?.more || data.turns?.length) {
    const first = !entry.data;
    const changed = data && JSON.stringify(data) !== JSON.stringify(entry.data);
    const failed = !data;
    if (first || changed || failed !== entry.failed) {
      if (data) entry.data = data;
      entry.failed = failed;
      current.update(() => paint({ animate: first && !failed }));
    }
  }
  // An idle run whose workers are still going is watched as a working one is,
  // and a read that failed goes again.
  const wait = data?.more ? MORE_REFRESH_MS : !data || data.live || data.watching ? LIVE_REFRESH_MS : 0;
  if (wait) current.timer = setTimeout(() => { if (view === current && current.root.isConnected) load(current); }, wait);
}

export function mountWaterfall(run, root, { firstRead, update }) {
  clearTimeout(view?.timer);
  const entry = cache.get(run.id) || { failed: false, data: null, picked: new Map(), pinned: null, activity: null, crew: null, crewOpen: false, focusKey: null };
  keepRecent(cache, run.id, entry, WATERFALL_CACHE_MAX);
  const current = { runId: run.id, root, entry, update, rows: [], hovered: null, focused: null, timer: 0 };
  view = current;
  root.querySelector('[data-wf-crew-fold]').open = entry.crewOpen;
  bind(root);
  if (entry.data) update(() => paint({ animate: true }));
  load(current, firstRead);
  return () => {
    // Reattaching the chart on a run poll must not replay its animations.
    root.querySelector('.wf-chart')?.removeAttribute('data-enter');
    root.querySelectorAll('[data-moved]').forEach(button => button.removeAttribute('data-moved'));
    load(current);
  };
}
