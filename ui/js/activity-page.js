import { machinePicker, missingMachines, readReport, reportMachines } from './activity-machines.js';
import { linkedId } from './linked-runs.js';
import { normPath } from './config-data.js';
import { $, announce, esc, isConflictResolutionPending, isQuestionRun, runs } from './core.js';
import { failureText } from './dom-text.js';
import { costCurrency, exchangeRate, formatCostNow, formatWholeCostNow } from './currency.js';
import { runProject, runProjectPath } from './filters.js';
import { effortLabel } from './launch-options.js';
import { loadingSceneHtml } from './loading-scene.js';
import { modelLabel, recordedModel } from './run-presentation.js';
import { prefillNewConversation } from './panel-navigation.js';
import { checkFigures, checkRows, checkSamples, checkSpend, slowerChecks } from './activity-checks-model.js';
import { readActivityCache, writeActivityCache } from './activity-cache.js';
import { askPrompt, breakdownData, breakdownHtml, historySvg, speedUpPrompt, stripAxis, stripSvg, trendSvg, verificationHtml } from './activity-tabs.js';
import { GROUPS, OTHER_KEY, OUTCOMES, RANGES, clockLabel, costFigures, dayLabel, dayStartHour, figures, flowLayout, formatDuration, formatTotal, inSpan, jitter, joinRows, longDayLabel, matches, nearestPoint, paceLayout, placeRows, previousSpan, rangeSpan, rhythmLayout, ribbonPath, runStartMs, sparkPaths, spokenDuration, trendSlices } from './activity-model.js';

const REQUEST_TIMEOUT_MS = 30000;
const CACHE_HYDRATE_TIMEOUT_MS = 50;
// The server reads transcripts for about two seconds a request, so the next
// request can follow at once.
const PENDING_POLL_MS = 150;
// A finished run's cost never changes and a live one's grows slowly, so the
// runs poll asks for costs again only this often.
const COSTS_EVERY_MS = 60000;
const LINKED_EVERY_MS = 15000;
const HOVER_REACH_PX = 26;
// The charts' own heights. On a wide page the two rows share what the window
// has left, so Overview fits a laptop window without a scroll. In a shorter
// window When you worked gives up height first: at its usual height the lower
// row still has room for the run counts under six names.
const PLOT_HEIGHTS = { rhythm: { usual: 320, least: 236, most: 440 }, lower: { usual: 236, least: 190, most: 320 } };
const PHONE_WIDTH = 620;
// The costs column sits beside When you worked only while the chart keeps its
// legend on one line; in a narrower page it drops below.
const BESIDE_WIDTH = 1040;
// Below this the headline figures stand two to a row.
const FIGURES_WIDTH = 760;
const DAY_BARS = 26;
const HOUR_BARS = 44;
const NODE = 8;
const DIAMOND = 5;

let active = false;
let view = null;
let machines = [];
let machineId = '';
const sources = new Map();
let times, costs, checkTimes;
let filters = { range: '7d', project: '', outcome: '', model: '', effort: '', day: null };
let group = 'model';
let breakdownGroup = 'project';
let checkRaw = [];
let pickedCheck = '';
// The tab is a convenience for this browser alone, so storage that fails
// only means Activity opens on Overview.
const TAB_KEY = 'orcActivityTab';
const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'breakdown', label: 'Breakdown' },
  { key: 'verification', label: 'Verification' },
];
let tab = (() => {
  try { return TABS.some(item => item.key === localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'overview'; } catch { return 'overview'; }
})();
let state = null;
let painted = '';
let plots = { rhythm: null, flow: null, pace: null, strips: null };
let hot = null;
let lastPointerType = 'mouse';
let byKeys = false;
let resizeWatch = null;
// A fresh range or filter sweeps the charts in; a poll repaint does not.
let sweep = true;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const outcomeClass = outcome => `o-${outcome.replace(/\s+/g, '')}`;
const rangeOf = () => RANGES.find(range => range.key === filters.range);
const f = value => value.toFixed(1);

const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const startedLabel = row => `${longDayLabel(row.at)}, ${CLOCK.format(new Date(row.at))}`;

function modelOf(model) {
  const key = typeof model === 'string' ? model.trim().replace(/^(?:anthropic|openai)\//, '') : '';
  if (!key || key === 'unknown') return { key: 'unknown', label: 'Model not recorded' };
  return { key, label: modelLabel(key) || key };
}

function effortOf(effort) {
  const key = typeof effort === 'string' ? effort.trim().toLowerCase() : '';
  const label = effortLabel(key);
  if (!label) return { key: 'unknown', label: 'Effort not recorded' };
  return { key, label };
}

function outcomeOf(run) {
  const meta = run.meta || {};
  const status = meta.status || meta.phase || '';
  if (isQuestionRun(run)) return 'Answered';
  if (status === 'merged' || status === 'merged-to-parent') return 'Merged';
  if (status === 'complete' || status === 'done') return 'Completed';
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'failed') return 'Failed';
  if (status === 'escalated') return isConflictResolutionPending(meta) ? 'In progress' : 'Escalated';
  return 'In progress';
}

// A worker's work is inside its parent's run, as /api/timings counts it.
function listedRow(run) {
  const meta = run.meta || {};
  if (meta.route === 'orchestration-worker' || meta.orchestrationWorker) return null;
  const at = runStartMs(run.id);
  if (at === null) return null;
  return {
    id: run.id, title: meta.title || run.id, at, project: { ...runProject(run), path: runProjectPath(run) }, outcome: outcomeOf(run),
    model: modelOf(recordedModel(meta)), effort: effortOf(meta.launchEffort), seconds: null, turns: null, longestStepSeconds: null,
  };
}

// A project as the runs list names it, from its path.
function projectOf(value) {
  const path = String(value || '').trim();
  return path ? { key: normPath(path).toLowerCase(), label: path.split('/').filter(Boolean).pop() || path, path } : { key: 'other', label: 'Other projects', path: '' };
}

// A timing brings the model and effort that wrote most of the run. A finished
// run the list no longer carries comes in whole from its timing.
function adoptTiming(timing, row) {
  if (row) {
    const model = timing.model ? modelOf(timing.model) : row.model;
    const effort = timing.effort ? effortOf(timing.effort) : row.effort;
    return model === row.model && effort === row.effort ? row : { ...row, model, effort };
  }
  const at = runStartMs(timing.id) ?? Date.parse(timing.startedAt);
  if (!Number.isFinite(at)) return null;
  const path = String(timing.project || '').trim();
  return {
    id: timing.id, title: timing.title || timing.id, at,
    project: projectOf(path),
    outcome: timing.status === 'complete' ? 'Completed' : 'Merged',
    model: modelOf(timing.model), effort: effortOf(timing.effort),
  };
}

function reportRows() {
  const listed = [], timed = [], prices = new Map();
  checkRaw = [];
  for (const { machine, list, times, costs, checks } of selectedSources()) {
    if (list && (!list.loaded || list.failure)) continue;
    const key = id => machine.current ? id : linkedId(machine.peerId || machine.id, id);
    for (const run of machine.current ? runs : list.rows) {
      const row = listedRow(run);
      if (row) listed.push({ ...row, id: key(row.id) });
    }
    for (const row of times.rows) timed.push({ ...row, id: key(row.id) });
    for (const [id, price] of Object.entries(costs.rows)) prices.set(key(id), price);
    if (tab === 'verification') {
      for (const row of checks.rows) checkRaw.push({ ...row, runId: key(row.runId) });
    }
  }
  return joinRows(listed, timed, adoptTiming).map(row => {
    const cost = prices.get(row.id);
    return cost ? { ...row, cost: cost.cost, costModels: cost.models } : row;
  });
}

function compute() {
  const now = new Date();
  const joined = reportRows();
  const startHour = dayStartHour(joined);
  const placed = placeRows(joined, startHour);
  const span = rangeSpan(filters.range, placed, now, startHour);
  const scoped = inSpan(placed, span);
  const lit = scoped.filter(row => matches(row, filters));
  const before = filters.day === null ? previousSpan(filters.range, span) : null;
  const earlier = before ? inSpan(placed, before).filter(row => matches(row, filters)) : null;
  // One picked day has no daily average to give.
  const spend = costFigures(lit, earlier, filters.day === null ? span.days : 1, span);
  const earlierAll = before ? inSpan(placed, before) : null;
  const next = { any: placed.length > 0, startHour, span, scoped, lit, earlierAll, figures: figures(lit, earlier, span), spend };
  if (tab === 'verification') next.checks = computeChecks(placed, next, before);
  if (tab === 'breakdown') next.breakdown = breakdownData({ state: next, filters, matches, breakdownGroup });
  return next;
}

const UNKNOWN = { key: 'unknown', label: '' };

// Verification's figures. A check takes its run's model, effort and outcome
// for the page's filters, and its own finish time for the day it counts on.
function computeChecks(placed, next, before) {
  const runsById = new Map(placed.map(row => [row.id, row]));
  const asRow = sample => {
    const run = runsById.get(sample.runId);
    return { project: sample.project, outcome: run?.outcome ?? '', model: run?.model ?? UNKNOWN, effort: run?.effort ?? UNKNOWN, day: sample.day };
  };
  const samples = placeRows(checkSamples(checkRaw, projectOf), next.startHour);
  const history = samples.filter(sample => matches(asRow(sample), filters, ['day']));
  const inView = inSpan(samples, next.span).filter(sample => matches(asRow(sample), filters));
  const earlier = before ? inSpan(samples, before).filter(sample => matches(asRow(sample), filters)) : null;
  const now = Date.now();
  const table = checkRows(inView, history, now);
  const slower = slowerChecks(history, now);
  const picked = table.rows.find(row => row.key === pickedCheck)
    || table.rows.find(row => slower.some(item => item.key === row.key && row.timed))
    || table.rows.find(row => row.timed) || null;
  return { figures: checkFigures(inView, earlier, next.figures.agentTime.value), table, slower, spend: checkSpend(inView), picked, count: samples.length };
}

// What a repaint would draw, so a poll that changed nothing leaves the page
// alone under the reader's pointer.
function signature(next) {
  let hash = 0;
  const add = text => { for (let index = 0; index < text.length; index++) hash = (Math.imul(hash, 31) + text.charCodeAt(index)) | 0; };
  // The figures print the period before too, so a change there also repaints.
  for (const row of [...next.scoped, ...(next.earlierAll || [])]) add(`${row.id}${row.outcome}${row.seconds ?? ''}${row.model.key}${row.cost ?? ''}`);
  if (next.checks) for (const item of checkRaw) add(`${item.runId}${item.id}${item.status}${item.at}${item.seconds ?? ''}`);
  return JSON.stringify([machines, machineId, machineStatus(), filters, group, tab, breakdownGroup, pickedCheck, next.checks ? [next.checks.count, next.checks.figures.time.value, next.checks.picked?.key ?? null] : null, next.span, next.startHour, next.scoped.length, hash,
    ...[times, costs, checkTimes].flatMap(feed => [feed.pending, feed.failure, feedReady(feed)]), costCurrency(), exchangeRate()?.usdToGbp ?? null]);
}

// ---- headline figures ----

// Past ten times over, the percentage is noise: 4 runs to 297 is "up from 4",
// not "7325%".
const NOISY_CHANGE = 1000;

// A figure's change and the value it changed from. The heading says once
// which period that was.
function deltaHtml(change, from, { goodWhen = '', unit = '%' } = {}) {
  if (change === null) return '';
  if (!change) return `<span class="act-delta">Level</span> with ${esc(from)}`;
  const up = change > 0;
  const tone = goodWhen ? (goodWhen === (up ? 'up' : 'down') ? ' good' : ' bad') : '';
  const word = up ? 'Up' : 'Down';
  const amount = Math.abs(change) >= NOISY_CHANGE ? word : `<span class="sr-only">${word} </span>${Math.abs(change)}${unit}`;
  return `<span class="act-delta${tone}"><span class="act-delta-arrow" aria-hidden="true">${up ? '▲' : '▼'}</span>${amount}</span> from ${esc(from)}`;
}

function sparkHtml(values) {
  const paths = sparkPaths(values, 84, 26);
  if (!paths) return '';
  // A dot no length long stays round however far the trend is squeezed.
  const end = `M${f(paths.lastX)} ${f(paths.lastY)}h.01`;
  return `<svg class="act-spark" viewBox="0 0 84 26" preserveAspectRatio="none" aria-hidden="true"><path class="act-spark-area" d="${paths.area}"/><path class="act-spark-line" d="${paths.line}"/><path class="act-spark-ring" d="${end}"/><path class="act-spark-end" d="${end}"/></svg>`;
}

function figureHtml(label, value, aside, foot, trend) {
  return `<div class="act-figure"><div class="act-figure-label">${label}</div>
    <div class="act-figure-line"><div class="act-figure-value">${esc(value)}${aside ? `<small>${esc(aside)}</small>` : ''}</div>${sparkHtml(trend)}</div>
    <div class="act-figure-foot">${foot}</div></div>`;
}

const percent = share => `${Math.round(share * 100)}%`;

// What a figure says under its number: its read is going on, or failed with nothing to count, or `foot`.
const feedFoot = (feed, what, counted, foot) => !feedReady(feed) ? `Reading ${what} times…` : feed.failure && !counted ? 'Could not be read' : foot;

function figuresHtml(data, spend) {
  const costFoot = spend.priced ? 'At API prices' : costs.failure ? 'Could not be read'
    : !feedReady(costs) || costs.pending ? 'Reading run costs…' : 'None recorded';
  return `<section class="act-figures" aria-label="Headline figures">
    ${figureHtml('Runs', String(data.runs.value), '', deltaHtml(data.runs.change, String(data.runs.before)) || `Across ${plural(new Set(state.lit.map(row => row.project.key)).size, 'project')}`, data.runs.trend)}
    ${figureHtml('Finished', String(data.finished.value), data.runs.value ? percent(data.finished.share) : '',
      deltaHtml(data.finished.change, percent(data.finished.before), { goodWhen: 'up', unit: Math.abs(data.finished.change) === 1 ? ' pt' : ' pts' }) || 'Merged or completed', data.finished.trend)}
    ${figureHtml('Agent time', data.agentTime.timed ? formatTotal(data.agentTime.value) : '—', '',
      deltaHtml(data.agentTime.change, formatTotal(data.agentTime.before)) || feedFoot(times, 'run', data.agentTime.timed, `Across ${plural(data.agentTime.timed, 'timed run')}`), data.agentTime.trend)}
    ${figureHtml('Typical run', data.typical.timed ? formatDuration(data.typical.value) : '—', '',
      deltaHtml(data.typical.change, formatDuration(data.typical.before), { goodWhen: 'down' }) || feedFoot(times, 'run', data.typical.timed, 'Median working time'), data.typical.trend)}
    ${figureHtml('Cost', spend.priced ? costText(spend.total) : '—', '',
      (spend.priced ? deltaHtml(spend.change, costText(spend.before), { goodWhen: 'down' }) : '') || costFoot, spend.trend)}
  </section>`;
}

// ---- page ----

const FILTER_NAMES = { project: 'Project', outcome: 'Outcome', model: 'Model', effort: 'Effort', day: 'Day' };

function filterLabel(facet) {
  const value = filters[facet];
  if (facet === 'day') return longDayLabel(value);
  if (facet === 'outcome') return value;
  return state.scoped.find(row => row[facet].key === value)?.[facet].label || value;
}

function chipsHtml() {
  const set = Object.keys(FILTER_NAMES).filter(facet => filters[facet] !== '' && filters[facet] !== null);
  if (!set.length) return '';
  const chips = set.map(facet => `<button type="button" class="act-chip" data-clear="${facet}" data-focus="chip:${facet}" aria-label="Remove the ${FILTER_NAMES[facet].toLowerCase()} filter: ${esc(filterLabel(facet))}"><span class="act-chip-facet">${FILTER_NAMES[facet]}</span> ${esc(filterLabel(facet))}<span class="act-chip-x" aria-hidden="true">✕</span></button>`).join('');
  return `${chips}${set.length > 1 ? '<button type="button" class="linkish" data-clear="all" data-focus="chip:all">Clear all</button>' : ''}`;
}

function summaryText() {
  const { span, lit } = state;
  const projects = new Set(lit.map(row => row.project.key)).size;
  const dates = `${dayLabel(span.start)} to ${dayLabel(span.end - 1)}`;
  return `${plural(lit.length, 'run')} across ${plural(projects, 'project')}, ${dates}`;
}

// The period every change on the page is measured against.
function againstText() {
  if (filters.range === 'all' || filters.day !== null || !state.earlierAll?.length) return '';
  const { label } = rangeOf();
  return `, compared with the ${label === '1 year' ? 'year' : label} before`;
}

function legendHtml() {
  const counts = {};
  for (const row of state.scoped.filter(item => matches(item, filters, ['outcome']))) counts[row.outcome] = (counts[row.outcome] || 0) + 1;
  return `<ul class="act-legend" aria-label="Outcomes. Pick one to show only its runs.">${OUTCOMES.filter(outcome => counts[outcome]).map(outcome =>
    `<li><button type="button" class="act-key ${outcomeClass(outcome)}" data-pick="outcome" data-value="${outcome}" data-focus="key:${outcome}" aria-pressed="${filters.outcome === outcome}"><i aria-hidden="true"></i>${outcome} <b>${counts[outcome]}</b></button></li>`).join('')}</ul>`;
}

// A failed read with its way back, or how much of the read is still to come.
function feedStatusHtml(feed, name, more) {
  if (feed.failure) return `<span data-error="true"><span aria-hidden="true">⚠</span> ${esc(feed.failure)}</span> <button type="button" class="settings-btn-inline" data-retry="${name}" data-focus="retry:${name}">Try again</button>`;
  if (feed.loaded && feed.pending) return `Reading ${plural(feed.pending, more)}…`;
  return '';
}

// Before the first run there is nothing to range over, so the page says what
// it will chart and where to start one.
function firstRunHtml() {
  return `<section class="act-empty act-first" aria-labelledby="act-first-title">
      <div><h3 id="act-first-title">No runs yet</h3>
        <p>Activity charts every run: when you worked, where your runs ended up and how long they took. It fills in from your first one.</p></div>
      <a class="settings-btn-inline act-first-start" href="#new" data-focus="first-run">New run</a>
    </section>`;
}

// What stands where a chart would: its read is going on, or failed, or found `none`.
function emptyPlotHtml(feed, what, none, more = '') {
  const reading = !feedReady(feed);
  const text = reading ? `Reading ${what.toLowerCase()} times…` : feed.failure ? `${what} times show here once they can be read.` : none;
  return `<p class="act-plot-empty${more}${reading ? ' is-waiting' : ''}">${text}</p>`;
}

const statusHtml = () => feedStatusHtml(times, 'times', 'more run time');

// ---- what it cost ----

// A total in the thousands drops its pence, as Year in review writes one.
const costText = cost => cost >= 1000 ? formatWholeCostNow(cost) : formatCostNow(cost);

function costStatusHtml(data) {
  const status = feedStatusHtml(costs, 'costs', 'more run cost');
  if (status || !feedReady(costs) || !data.priced || !data.missing) return status;
  return `${plural(data.missing, 'run')} left out: no cost recorded.`;
}

function costsHtml(data) {
  const status = `<p id="act-cost-status" class="act-status" role="status">${costStatusHtml(data)}</p>`;
  const head = `<div><h3 id="act-costs-title">What it cost</h3><p class="act-hint">Estimated from tokens at API prices.</p></div>`;
  const open = '<section class="act-panel act-costs" aria-labelledby="act-costs-title">';
  if (!data.priced) {
    const empty = !feedReady(costs) ? 'Reading run costs…' : costs.pending || costs.failure ? '' : 'No cost is recorded for these runs.';
    return `${open}${head}${status}${empty ? `<p class="act-plot-empty">${empty}</p>` : ''}</section>`;
  }
  const models = data.models.map(item => `<li><span>${esc(modelOf(item.key).label)}</span><b>${costText(item.cost)}</b><div class="act-cost-bar" aria-hidden="true"><i style="width:${f(item.share * 100)}%"></i></div></li>`).join('');
  const more = data.otherModels ? `<li><span>${plural(data.otherModels, 'other model')}</span><b>${costText(data.otherCost)}</b></li>` : '';
  return `${open}${head}
    <ul class="act-cost-list" aria-label="Cost by model">${models}${more}</ul>
    ${status}
    <div class="act-cost-notes"><ul class="act-cost-list" aria-label="Cost by run">
      <li><span>A typical run</span><b>${costText(data.typical)}</b></li>
      ${data.perDay === null ? '' : `<li><span>A day, on average</span><b>${costText(data.perDay)}</b></li>`}
      <li class="act-cost-top"><span>Most expensive run</span><b>${costText(data.top.cost)}</b>
        <a href="${esc(runHref(data.top))}" data-focus="cost:top">${esc(data.top.title)}</a></li></ul></div>
  </section>`;
}

function emptyHtml() {
  const widen = filters.range !== 'all' ? '<button type="button" class="settings-btn-inline" data-range="all" data-focus="widen">Show all time</button>' : '';
  return `<p class="act-empty">No runs in ${filters.range === 'all' ? 'this selection' : `the last ${rangeOf().label}`}. ${widen}</p>`;
}

function tabsHtml() {
  return `<div class="act-tabs" role="tablist" aria-label="Activity views">${TABS.map(item =>
    `<button type="button" role="tab" id="act-tab-${item.key}" class="act-tab" data-tab="${item.key}" data-focus="tab:${item.key}" aria-selected="${tab === item.key}" aria-controls="act-tabpanel" tabindex="${tab === item.key ? 0 : -1}">${item.label}</button>`).join('')}</div>`;
}

function overviewHtml() {
  const dayNote = state.startHour ? ` Days run from ${clockLabel(state.startHour)}, so a late night stays with the day it began.` : '';
  return `${figuresHtml(state.figures, state.spend)}
    <div class="act-lead">
    <section class="act-panel act-rhythm" aria-labelledby="act-rhythm-title">
      <div class="act-panel-head"><h3 id="act-rhythm-title">When you worked</h3>${legendHtml()}</div>
      <p class="act-hint act-hint-wide">Each dot is a run: a bigger one worked longer, and a ring is a question.${dayNote}</p>
      <div class="act-plot" id="act-rhythm" data-plot="rhythm" data-focus="plot:rhythm" tabindex="0" role="group" aria-label="${esc(`${plural(state.lit.length, 'run')} by day and time of day. Left and right arrows step through the runs, Enter opens one.`)}"></div>
    </section>
    ${costsHtml(state.spend)}
    </div>
    <div class="act-split">
      <section class="act-panel act-flow" aria-labelledby="act-flow-title">
        <div class="act-panel-head"><div><h3 id="act-flow-title">Where runs ended up</h3>
          <p class="act-hint">Projects on the left, outcomes on the right. Pick either to filter the page.</p></div></div>
        <div class="act-plot" id="act-flow" data-plot="flow"></div>
      </section>
      <section class="act-panel act-pace" aria-labelledby="act-pace-title">
        <div class="act-panel-head"><div><h3 id="act-pace-title">How long runs took</h3>
          <p class="act-hint">Each finished run, with its row's median and middle half.</p></div>
          <orc-segmented id="act-group" label="Group run times by" value="${group}">${GROUPS.map(item => `<button type="button" value="${item.key}">${item.label}</button>`).join('')}</orc-segmented></div>
        <p id="act-status" class="act-status" role="status">${statusHtml()}</p>
        <div class="act-plot" id="act-pace" data-plot="pace" data-focus="plot:pace" tabindex="0" role="group" aria-label="Working time of finished runs. Left and right arrows step through the runs, Enter opens one."></div>
      </section>
    </div>`;
}

// What the two new tabs draw from: the page's state and the helpers they share with Overview.
function tabContext() {
  return {
    state, filters, matches, breakdownGroup, pickedCheck, sweep, checks: state.checks,
    breakdown: state.breakdown,
    rangeLabel: rangeOf().label, noTimesHtml: none => emptyPlotHtml(times, 'Run', none),
    noChecksHtml: (none, more) => emptyPlotHtml(checkTimes, 'Check', none, more),
    checksRead: feedReady(checkTimes) && !checkTimes.failure, checksFoot: (counted, foot) => feedFoot(checkTimes, 'check', counted, foot),
    slices: trendSlices(state.span), dayLabel, clip, costText, deltaHtml, figureHtml,
    statusHtml, checkStatusHtml: () => feedStatusHtml(checkTimes, 'checks', 'more run'),
  };
}

function runOwner(row) {
  return machines.find(item => item.current ? !row.id.startsWith('@') : row.id.startsWith(linkedId(item.peerId || item.id, '')));
}

function runHref(row) {
  const machine = runOwner(row);
  // A Connect host without a local link certificate has no peer route.
  if (machine?.connect && !machine.current && !/^[0-9a-f]{16}$/.test(machine.peerId)) {
    return new URL('#' + encodeURIComponent(row.id.slice(row.id.indexOf(':') + 1)), machine.href).href;
  }
  return '#' + encodeURIComponent(row.id);
}

function machineStatus() {
  const selected = machines.filter(item => !machineId || item.id === machineId);
  const missing = selected.filter(item => item.unavailable || sources.get(item.id)?.list?.failure);
  if (missing.length) return missingMachines(missing);
  return selected.some(item => !item.current && !sources.get(item.id)?.list.loaded) ? 'Reading runs…' : '';
}

function pageHtml() {
  const status = machineStatus();
  const retry = selectedSources().some(source => source.list?.failure)
    ? '<button type="button" class="settings-btn-inline" data-retry="machines" data-focus="retry:machines">Try again</button>' : '';
  const title = `<h2 tabindex="-1" data-focus="heading">Activity</h2>${machinePicker('act-machine', machines, machineId)}
    ${status ? `<span class="settings-hint" role="status">${esc(status)} ${retry}</span>` : ''}`;
  if (!state.any) {
    return `<div class="act"><header class="act-head">${title}</header>${status ? (retry ? '' : loadingSceneHtml('activity', 'Loading your activity…')) : firstRunHtml()}</div>`;
  }
  const rangeControl = `<orc-segmented id="act-range" label="Date range" value="${filters.range}">${
    RANGES.map(range => `<button type="button" value="${range.key}">${range.label}</button>`).join('')}</orc-segmented>`;
  const ask = state.scoped.length ? '<button type="button" class="settings-btn-inline act-ask" data-ask data-focus="ask">Ask about these numbers</button>' : '';
  const head = `<header class="act-head">${title}
      <p class="act-sub"><span><span id="act-summary">${state.scoped.length ? esc(summaryText()) : ''}</span>${state.scoped.length ? againstText() : ''}</span>${chipsHtml()}</p></header>
    <div class="act-bar">${tabsHtml()}<div class="act-controls">${rangeControl}${ask}</div></div>`;
  if (!state.scoped.length) return `<div class="act">${head}<div id="act-tabpanel" role="tabpanel" aria-labelledby="act-tab-${tab}">${emptyHtml()}</div></div>`;
  const body = tab === 'breakdown' ? breakdownHtml(tabContext()) : tab === 'verification' ? verificationHtml(tabContext()) : overviewHtml();
  return `<div class="act">${head}
    <div id="act-tabpanel" role="tabpanel" aria-labelledby="act-tab-${tab}">${body}</div>
    <div id="act-tip" class="act-tip" hidden></div>
  </div>`;
}

// ---- when you worked ----

function rhythmSvg(width, height) {
  const phone = width < PHONE_WIDTH;
  const box = { left: 42, right: width - (phone ? 6 : HOUR_BARS + 16), top: DAY_BARS + 12, bottom: height - 22 };
  const layout = rhythmLayout(state.scoped, state.span, state.startHour, box, row => matches(row, filters));
  const gap = layout.column > 7 ? 2 : layout.column > 3 ? 1 : 0;
  const weekends = state.span.days <= 120 ? layout.days.filter(day => day.weekend).map(day =>
    `<rect class="act-weekend" x="${f(day.x)}" y="${box.top}" width="${f(day.width)}" height="${box.bottom - box.top}"/>`).join('') : '';
  const marginY = box.top - 16;
  const marginLabels = `<text class="act-margin-label" x="${box.left - 8}" y="${marginY}" text-anchor="end">Daily</text>${
    phone ? '' : `<text class="act-margin-label" x="${box.right + 10}" y="${marginY}" text-anchor="start">Hourly</text>`}`;
  const grid = layout.clockTicks.map(tick => `<line class="act-grid" x1="${box.left}" x2="${box.right}" y1="${f(tick.y)}" y2="${f(tick.y)}"/><text class="act-tick" x="${box.left - 8}" y="${f(tick.y)}" dy="0.32em" text-anchor="end">${tick.label}</text>`).join('');
  const frame = `<line class="act-grid" x1="${box.left}" x2="${box.right}" y1="${box.bottom}" y2="${box.bottom}"/>`;
  const barWidth = Math.min(24, Math.max(1, layout.column - gap));
  const dayBars = layout.days.map(day => {
    const tall = day.count / layout.busiestDay * DAY_BARS;
    return day.count ? `<rect class="act-daybar${filters.day === day.day ? ' is-picked' : ''}" data-day="${day.index}" x="${f(day.x + (day.width - barWidth) / 2)}" y="${f(box.top - 8 - tall)}" width="${f(barWidth)}" height="${f(Math.max(1.5, tall))}" rx="${Math.min(2, barWidth / 4)}"/>` : '';
  }).join('');
  const hourBars = phone ? '' : layout.hours.map(hour => hour.count
    ? `<rect class="act-hourbar" data-hour="${hour.index}" x="${box.right + 10}" y="${f(hour.y + 1)}" width="${f(Math.max(1.5, hour.count / layout.busiestHour * HOUR_BARS))}" height="${f(Math.max(1, hour.height - 2))}" rx="2"/>` : '').join('');
  const dates = layout.dateTicks.map(tick => tick.x + tick.label.length * 3.2 <= width - 2
    ? `<text class="act-tick" x="${f(tick.x)}" y="${box.bottom + 16}" text-anchor="middle">${tick.label}</text>` : '').join('');
  // Biggest first, so a short run is never hidden under a long one.
  const points = layout.points.sort((a, b) => b.r - a.r);
  const dots = points.map((point, index) =>
    `<circle class="act-dot ${outcomeClass(point.row.outcome)}${point.on ? '' : ' is-off'}" cx="${f(point.x)}" cy="${f(point.y)}" r="${f(point.r)}" data-point="${index}"/>`).join('');
  const picked = layout.days.find(day => day.day === filters.day);
  const pickedBand = picked ? `<rect class="act-band is-picked" x="${f(picked.x)}" y="${box.top}" width="${f(picked.width)}" height="${box.bottom - box.top}"/>` : '';
  const order = points.map((point, index) => index).filter(index => points[index].on).sort((a, b) => points[a].row.at - points[b].row.at);
  plots.rhythm = { points, order, layout, box, phone };
  return `<svg class="act-chart${sweep ? ' act-sweep' : ''}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
    ${weekends}${pickedBand}<rect class="act-band" id="act-band" y="${box.top}" height="${box.bottom - box.top}"/>
    ${marginLabels}${grid}${frame}<line class="act-crosshair" id="act-hourline" x1="${box.left}" x2="${box.right}"/>
    <g class="act-marks">${dayBars}${hourBars}<g>${dots}</g></g>${dates}
    <circle class="act-ring" id="act-ring"/>
  </svg>`;
}

// ---- where runs ended up ----

let ruler = null;
function textWidth(text, size = 12) {
  ruler ||= document.createElement('canvas').getContext('2d');
  ruler.font = `${size}px Inter, sans-serif`;
  return ruler.measureText(text).width;
}

// A label too long for its room is cut to fit, never clipped by its mark.
function clip(label, room) {
  if (textWidth(label) <= room) return label;
  let cut = label;
  while (cut.length > 1 && textWidth(`${cut}…`) > room) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function flowSvg(width, height) {
  const rows = state.scoped.filter(row => matches(row, filters, ['project', 'outcome']));
  if (!rows.length) {
    plots.flow = null;
    return '<p class="act-plot-empty">No runs match these filters.</p>';
  }
  const layout = flowLayout(rows, height - 8, { gap: 6, least: 9 });
  const leftRoom = Math.min(180, Math.max(92, width * 0.3)), rightRoom = 118;
  const x0 = leftRoom + NODE, x1 = width - rightRoom - NODE;
  const top = 4;
  const picked = (facet, key) => filters[facet] === key;
  const dimmed = ribbon => (filters.project && filters.project !== ribbon.project) || (filters.outcome && filters.outcome !== ribbon.outcome);
  const gradients = layout.right.map(node => `<linearGradient id="act-fade-${outcomeClass(node.key)}" class="${outcomeClass(node.key)}"><stop class="act-fade-from" offset="0"/><stop class="act-fade-to" offset="1"/></linearGradient>`).join('');
  const ribbons = layout.ribbons.map((ribbon, index) =>
    `<path class="act-ribbon${dimmed(ribbon) ? ' is-off' : ''}" data-ribbon="${index}" fill="url(#act-fade-${outcomeClass(ribbon.outcome)})" d="${ribbonPath({ ...ribbon, y0: ribbon.y0 + top, y1: ribbon.y1 + top }, x0 + 1, x1 - 1)}"/>`).join('');
  const node = (item, side) => {
    const facet = side === 'left' ? 'project' : 'outcome';
    const y = item.y + top, middle = y + item.height / 2;
    const off = filters[facet] && !picked(facet, item.key);
    const text = side === 'left'
      ? `<text class="act-node-label" x="${f(leftRoom - 8)}" y="${f(middle)}" dy="0.32em" text-anchor="end">${esc(clip(item.label, leftRoom - 16 - textWidth(String(item.count), 11)))} <tspan class="act-node-count">${item.count}</tspan></text>`
      : `<text class="act-node-label" x="${f(x1 + NODE + 8)}" y="${f(middle)}" dy="0.32em">${esc(item.label)} <tspan class="act-node-count">${item.count}</tspan></text>`;
    const bar = `<rect class="act-node-bar" x="${f(side === 'left' ? leftRoom : x1)}" y="${f(y)}" width="${NODE}" height="${f(item.height)}" rx="3"/>`;
    const hit = `<rect class="act-node-hit" x="${side === 'left' ? 0 : f(x1)}" y="${f(y - 3)}" width="${f(side === 'left' ? leftRoom + NODE : rightRoom + NODE)}" height="${f(item.height + 6)}"/>`;
    const classes = `act-node ${side === 'right' ? outcomeClass(item.key) : ''}${off ? ' is-off' : ''}${picked(facet, item.key) ? ' is-picked' : ''}`;
    if (item.folded) return `<g class="${classes} is-folded" data-node="${side}:${esc(item.key)}">${hit}${bar}${text}</g>`;
    return `<g class="${classes}" data-node="${side}:${esc(item.key)}" data-pick="${facet}" data-value="${esc(item.key)}" data-focus="node:${facet}:${esc(item.key)}" role="button" tabindex="0" aria-pressed="${picked(facet, item.key)}" aria-label="${esc(`${item.label}: ${plural(item.count, 'run')}, ${Math.round(item.share * 100)}% of those shown`)}">${hit}${bar}${text}</g>`;
  };
  plots.flow = { layout };
  return `<svg class="act-chart act-flow-chart${sweep ? ' act-sweep' : ''}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="group" aria-label="Runs from each project to each outcome">
    <defs>${gradients}</defs><g class="act-marks">${ribbons}</g>
    ${layout.left.map(item => node(item, 'left')).join('')}${layout.right.map(item => node(item, 'right')).join('')}
  </svg>`;
}

// ---- how long runs took ----

function paceSvg(width, height) {
  const facet = group;
  const rows = state.scoped.filter(row => matches(row, filters, [facet]));
  const timed = rows.filter(row => row.seconds > 0);
  if (!timed.length) {
    plots.pace = null;
    return emptyPlotHtml(times, 'Run', 'No finished runs with a working time here yet. A run is timed once it is merged or completed.');
  }
  const lanesCount = Math.min(6, new Set(timed.map(row => row[facet].key)).size);
  const rowHeight = Math.max(27, Math.min(height > PLOT_HEIGHTS.lower.usual ? 64 : 46, Math.floor((height - 28) / lanesCount)));
  const labelRoom = Math.min(160, Math.max(96, width * 0.3));
  const box = { left: labelRoom + 12, right: width - 62, top: 2 };
  const layout = paceLayout(rows, facet, box, rowHeight);
  const bottom = layout.height;
  const grid = layout.ticks.map(tick => `<line class="act-grid" x1="${f(tick.x)}" x2="${f(tick.x)}" y1="${box.top}" y2="${bottom}"/><text class="act-tick" x="${f(tick.x)}" y="${bottom + 16}" text-anchor="middle">${tick.label}</text>`).join('');
  const twoLines = rowHeight >= 34;
  // Drawn over the dots: in a busy row the median is the mark to find first.
  const medians = [];
  const lanes = layout.lanes.map(lane => {
    const pickedLane = filters[facet] === lane.key;
    const off = filters[facet] && !pickedLane;
    const label = `<text class="act-node-label" x="${f(labelRoom)}" y="${f(lane.middle - (twoLines ? 7 : 0))}" dy="0.32em" text-anchor="end">${esc(clip(lane.label, labelRoom - 6))}</text>${
      twoLines ? `<text class="act-lane-count" x="${f(labelRoom)}" y="${f(lane.middle + 8)}" dy="0.32em" text-anchor="end">${plural(lane.count, 'run')}</text>` : ''}`;
    const value = `<text class="act-lane-value" x="${width}" y="${f(lane.middle)}" dy="0.32em" text-anchor="end">${formatDuration(lane.median)}</text>`;
    const band = `<rect class="act-lane-band" x="${f(lane.lowerX)}" y="${f(lane.middle - 8)}" width="${f(Math.max(2, lane.upperX - lane.lowerX))}" height="16" rx="8"/>`;
    const median = ['act-lane-median-halo', 'act-lane-median'].map(name => `<line class="${name}" x1="${f(lane.medianX)}" x2="${f(lane.medianX)}" y1="${f(lane.middle - 12)}" y2="${f(lane.middle + 12)}"/>`).join('');
    const hit = `<rect class="act-lane-wash" x="0" y="${f(lane.y + 1)}" width="${width}" height="${rowHeight - 2}" rx="6"/><rect class="act-node-hit" x="0" y="${f(lane.y)}" width="${f(labelRoom + 6)}" height="${rowHeight}"/>`;
    const classes = `act-lane${off ? ' is-off' : ''}${pickedLane ? ' is-picked' : ''}`;
    const attrs = lane.folded ? '' : ` data-pick="${facet}" data-value="${esc(lane.key)}" data-focus="lane:${esc(lane.key)}" role="button" tabindex="0" aria-pressed="${pickedLane}" aria-label="${esc(`${lane.label}: ${plural(lane.count, 'run')}, median ${spokenDuration(lane.median)}`)}"`;
    medians.push(`<g class="act-lane-marks${off ? ' is-off' : ''}">${median}</g>`);
    return `<g class="${classes}" data-lane="${esc(lane.key)}"${attrs}>${hit}${band}${label}${value}</g>`;
  }).join('');
  const dots = layout.points.map((point, index) => {
    const off = filters[facet] && filters[facet] !== layout.lanes[point.lane].key ? ' is-off' : '';
    if (point.outlier) {
      const x = point.x, y = point.y;
      return `<path class="act-outlier${off}" data-point="${index}" d="M${f(x)} ${f(y - DIAMOND)} ${f(x + DIAMOND)} ${f(y)} ${f(x)} ${f(y + DIAMOND)} ${f(x - DIAMOND)} ${f(y)}Z"/>`;
    }
    return `<circle class="act-pace-dot${off}" cx="${f(point.x)}" cy="${f(point.y)}" r="${f(point.r)}" data-point="${index}"/>`;
  }).join('');
  const points = layout.points.map(point => ({ ...point, on: !(filters[facet] && filters[facet] !== layout.lanes[point.lane].key) }));
  const order = points.map((point, index) => index).filter(index => points[index].on)
    .sort((a, b) => points[a].lane - points[b].lane || points[a].row.seconds - points[b].row.seconds);
  plots.pace = { points, order, layout, facet };
  const depth = bottom + 22;
  return `<svg class="act-chart act-pace-chart${sweep ? ' act-sweep' : ''}" width="${width}" height="${depth}" viewBox="0 0 ${width} ${depth}" role="group" aria-label="Working time by ${facet}">
    ${grid}<text class="act-tick" x="${width}" y="${bottom + 16}" text-anchor="end">median</text>${lanes}<g class="act-marks">${dots}</g>${medians.join('')}<circle class="act-ring" id="act-pace-ring"/>
  </svg>`;
}

function drawStrips() {
  const cells = [...view.querySelectorAll('.act-strip[data-strip]')];
  const rows = state.checks?.table.rows || [];
  if (!cells.length) return;
  const axis = stripAxis(rows);
  const width = Math.max(120, Math.floor(cells[0].clientWidth));
  for (const cell of cells) {
    const row = cell.dataset.strip === 'axis' ? null : rows[+cell.dataset.strip];
    cell.innerHTML = stripSvg(row, axis, width, jitter);
  }
}

// Overview's chart heights, measured with the plots empty: what is left of the
// window once the header, the figures and each panel's own words are counted.
function plotHeights() {
  const { rhythm, lower } = PLOT_HEIGHTS;
  const root = view.querySelector('.act');
  const [when, where, pace] = ['act-rhythm', 'act-flow', 'act-pace'].map($);
  if (!root.classList.contains('act-wide')) return { rhythm: when.clientWidth < PHONE_WIDTH ? 250 : rhythm.usual, flow: lower.usual, pace: lower.usual };
  for (const plot of [when, where, pace]) plot.replaceChildren();
  // What a panel holds besides its plot: the words above it and the padding below.
  const words = plot => {
    const panel = plot.closest('.act-panel');
    return plot.getBoundingClientRect().top - panel.getBoundingClientRect().top + parseFloat(getComputedStyle(panel).paddingBottom) + 1;
  };
  const row = plot => plot.closest('.act-panel').offsetHeight;
  const inset = getComputedStyle(view);
  const room = view.clientHeight - parseFloat(inset.paddingTop) - parseFloat(inset.paddingBottom);
  const deepest = Math.max(words(where), words(pace));
  const free = Math.floor(room - (root.offsetHeight - row(when) - row(where)) - words(when) - deepest);
  // Never shorter than the costs column beside it, which would leave a gap under the chart.
  const least = Math.max(rhythm.least, Math.ceil(row(when) - words(when)));
  const spare = free - rhythm.usual - lower.usual;
  const tall = spare < 0 ? Math.max(least, rhythm.usual + spare) : Math.max(least, Math.min(rhythm.most, rhythm.usual + Math.round(spare * 0.6)));
  const shared = Math.max(lower.least, Math.min(lower.most, free - tall));
  // The panel with fewer words above its chart draws a taller one, so the row ends level.
  const own = plot => Math.floor(shared + deepest - words(plot));
  return { rhythm: tall, flow: own(where), pace: own(pace) };
}

function markWidth(root) {
  root.classList.toggle('act-wide', root.clientWidth >= BESIDE_WIDTH);
  root.classList.toggle('act-narrow', root.clientWidth < FIGURES_WIDTH);
}

function drawPlots() {
  if (!view || !state?.scoped.length) return;
  if (tab !== 'overview') {
    const context = tabContext();
    for (const [id, svg] of [['act-trendplot', trendSvg], ['act-historyplot', historySvg]]) {
      const plot = $(id);
      if (plot) plot.innerHTML = svg(context, Math.max(280, Math.floor(plot.clientWidth)));
    }
    drawStrips();
    return;
  }
  // Measuring empties the plots, which would send a scrolled page to its top.
  const top = view.scrollTop;
  const heights = plotHeights();
  for (const [name, svg, height] of [['rhythm', rhythmSvg, heights.rhythm], ['flow', flowSvg, heights.flow], ['pace', paceSvg, heights.pace]]) {
    const plot = $(`act-${name}`);
    if (!plot) continue;
    const width = Math.max(280, Math.floor(plot.clientWidth));
    plot.dataset.width = String(width);
    plot.innerHTML = svg(width, height);
  }
  view.scrollTop = top;
}

function focusKey() {
  const focused = document.activeElement;
  if (!view?.contains(focused)) return '';
  return focused.closest('[data-focus]')?.dataset.focus || (focused.closest('orc-segmented')?.id ?? '');
}

function restoreFocus(key) {
  if (!key) return;
  const target = [...view.querySelectorAll('[data-focus]')].find(element => element.dataset.focus === key);
  if (target) { target.focus(); return; }
  const segmented = key.startsWith('act-') ? $(key) : null;
  // <orc-segmented> keeps its radios in a shadow root, so the host cannot take focus.
  if (segmented) segmented.shadowRoot?.querySelector('[role="radio"][aria-checked="true"]')?.focus();
  else view.querySelector('h2')?.focus();
}

function render({ force = false } = {}) {
  if (!active || !view) return;
  times = combinedFeed('times');
  costs = combinedFeed('costs');
  checkTimes = combinedFeed('checks');
  const next = compute();
  const sign = signature(next);
  if (!force && sign === painted) return;
  const key = focusKey();
  const top = view.scrollTop;
  painted = sign;
  state = next;
  hideTip();
  view.innerHTML = pageHtml();
  const root = view.querySelector('.act');
  if (root) markWidth(root);
  drawPlots();
  sweep = false;
  view.scrollTop = top;
  restoreFocus(key);
  resizeWatch?.disconnect();
  if (root && 'ResizeObserver' in window) {
    let width = root.clientWidth, height = view.clientHeight;
    resizeWatch = new ResizeObserver(() => {
      if (root.clientWidth === width && view.clientHeight === height) return;
      width = root.clientWidth;
      height = view.clientHeight;
      markWidth(root);
      hideTip();
      drawPlots();
    });
    resizeWatch.observe(root);
    resizeWatch.observe(view);
  }
}

function change(next, said) {
  filters = { ...filters, ...next };
  sweep = 'range' in next;
  render();
  announce(said || `${plural(state.lit.length, 'run')} shown`);
}

function pick(facet, value) {
  const cleared = filters[facet] === value;
  change({ [facet]: cleared ? (facet === 'day' ? null : '') : value },
    cleared ? `${FILTER_NAMES[facet]} filter cleared` : '');
}

// ---- tooltip and hover ----

function tipLine(className, text) {
  const line = document.createElement('div');
  line.className = className;
  line.textContent = text;
  return line;
}

function outcomeLine(outcome) {
  const line = tipLine(`act-tip-outcome ${outcomeClass(outcome)}`, outcome);
  line.prepend(document.createElement('i'));
  return line;
}

function placeTip(x, y) {
  const tip = $('act-tip');
  if (!tip || tip.hidden) return;
  const bounds = view.getBoundingClientRect();
  const left = x + 14 + tip.offsetWidth > bounds.right - 8 ? x - 14 - tip.offsetWidth : x + 14;
  tip.style.left = `${Math.max(bounds.left + 4, left)}px`;
  tip.style.top = `${Math.max(bounds.top + 4, Math.min(y - tip.offsetHeight / 2, innerHeight - tip.offsetHeight - 8))}px`;
}

function showTip(lines, x, y) {
  const tip = $('act-tip');
  if (!tip) return;
  tip.replaceChildren(...lines);
  tip.hidden = false;
  placeTip(x, y);
}

function runLines(row, flag) {
  return [
    tipLine('act-tip-value', row.seconds > 0 ? `${formatDuration(row.seconds)} working` : row.outcome),
    tipLine('act-tip-title', row.title),
    ...(row.seconds > 0 ? [outcomeLine(row.outcome)] : []),
    tipLine('act-tip-line', [machines.length > 1 && runOwner(row)?.name, row.project.label, row.model.key === 'unknown' ? '' : row.model.label, row.effort.key === 'unknown' ? '' : `${row.effort.label} effort`].filter(Boolean).join(' · ')),
    tipLine('act-tip-line', `Started ${startedLabel(row)}${row.turns ? ` · ${plural(row.turns, 'turn')}` : ''}`),
    ...(row.longestStepSeconds ? [tipLine('act-tip-line', `Longest single step ${formatDuration(row.longestStepSeconds)}`)] : []),
    ...(flag ? [tipLine('act-tip-flag', flag)] : []),
  ];
}

function clearHot() {
  if (!hot) return;
  hot = null;
  for (const id of ['act-ring', 'act-pace-ring', 'act-band', 'act-hourline']) $(id)?.removeAttribute('data-on');
  view?.querySelectorAll('.is-hot').forEach(element => element.classList.remove('is-hot'));
  view?.querySelectorAll('[data-hot]').forEach(element => element.removeAttribute('data-hot'));
  for (const name of ['rhythm', 'pace']) $(`act-${name}`)?.removeAttribute('data-pointing');
}

function hideTip() {
  clearHot();
  const tip = $('act-tip');
  if (tip) tip.hidden = true;
}

function screenPoint(plot, x, y) {
  const bounds = plot.querySelector('svg').getBoundingClientRect();
  return [bounds.left + x, bounds.top + y];
}

function ring(id, point, radius) {
  const mark = $(id);
  if (!mark) return;
  mark.setAttribute('cx', f(point.x));
  mark.setAttribute('cy', f(point.y));
  mark.setAttribute('r', f(radius));
  mark.dataset.on = 'true';
}

function lightDay(index) {
  const { layout } = plots.rhythm;
  const day = layout.days[index], band = $('act-band');
  if (!day || !band) return;
  band.setAttribute('x', f(day.x));
  band.setAttribute('width', f(day.width));
  band.dataset.on = 'true';
  $('act-rhythm').querySelector(`.act-daybar[data-day="${index}"]`)?.classList.add('is-hot');
}

function lightHour(index) {
  const { layout } = plots.rhythm;
  const hour = layout.hours[index];
  $('act-rhythm').querySelector(`.act-hourbar[data-hour="${index}"]`)?.classList.add('is-hot');
  return hour;
}

function showRhythmPoint(index) {
  const plot = $('act-rhythm'), point = plots.rhythm?.points[index];
  if (!point) return;
  clearHot();
  hot = { plot: 'rhythm', kind: 'point', index, keyed: byKeys };
  ring('act-ring', point, point.r + 3);
  lightDay(point.dayIndex);
  lightHour(Math.min(23, Math.floor(point.row.minute / 60)));
  const line = $('act-hourline');
  line.setAttribute('y1', f(point.y));
  line.setAttribute('y2', f(point.y));
  line.dataset.on = 'true';
  plot.dataset.pointing = 'true';
  showTip(runLines(point.row), ...screenPoint(plot, point.x + point.r, point.y));
}

function showDay(index) {
  const plot = $('act-rhythm'), day = plots.rhythm?.layout.days[index];
  if (!day) return;
  clearHot();
  hot = { plot: 'rhythm', kind: 'day', index };
  lightDay(index);
  plot.dataset.pointing = 'true';
  const mix = OUTCOMES.filter(outcome => day.outcomes[outcome]).map(outcome => {
    const line = outcomeLine(outcome);
    line.append(` ${day.outcomes[outcome]}`);
    return line;
  });
  showTip([tipLine('act-tip-value', plural(day.count, 'run')), tipLine('act-tip-title', longDayLabel(day.day)), ...mix,
    tipLine('act-tip-line', filters.day === day.day ? 'Click to show every day again' : 'Click to show only this day')],
  ...screenPoint(plot, day.x + day.width, plots.rhythm.box.top - 12));
}

function showHour(index) {
  const plot = $('act-rhythm');
  clearHot();
  hot = { plot: 'rhythm', kind: 'hour', index };
  const hour = lightHour(index);
  const share = state.lit.length ? Math.round(hour.count / state.lit.length * 100) : 0;
  showTip([tipLine('act-tip-value', plural(hour.count, 'run')), tipLine('act-tip-title', `${clockLabel(hour.hour)} to ${clockLabel(hour.hour + 1)}`),
    tipLine('act-tip-line', `${share}% of the runs shown started in this hour`)],
  ...screenPoint(plot, plots.rhythm.box.right + 10, hour.y + hour.height / 2));
}

function showPacePoint(index) {
  const plot = $('act-pace'), point = plots.pace?.points[index];
  if (!point) return;
  clearHot();
  hot = { plot: 'pace', kind: 'point', index, keyed: byKeys };
  ring('act-pace-ring', point, point.outlier ? DIAMOND + 4 : point.r + 3);
  plot.dataset.pointing = 'true';
  showTip(runLines(point.row, point.outlier ? `Outlier: slower than ${formatDuration(plots.pace.layout.fence)}` : ''), ...screenPoint(plot, point.x + 6, point.y));
}

function showFlow(target, event) {
  const plot = $('act-flow'), { layout } = plots.flow;
  const ribbonAt = target.dataset.ribbon;
  const hotKey = ribbonAt !== undefined ? `ribbon:${ribbonAt}` : `node:${target.dataset.node}`;
  if (hot?.plot === 'flow' && hot.key === hotKey) {
    // The tooltip follows the pointer along a ribbon.
    if (event) placeTip(event.clientX, event.clientY);
    return;
  }
  clearHot();
  hot = { plot: 'flow', key: hotKey };
  plot.dataset.hot = 'true';
  const light = test => plot.querySelectorAll('.act-ribbon').forEach((path, index) => { if (test(layout.ribbons[index])) path.classList.add('is-hot'); });
  const at = event ? [event.clientX, event.clientY] : (() => { const bounds = target.getBoundingClientRect(); return [bounds.right, bounds.top + bounds.height / 2]; })();
  if (ribbonAt !== undefined) {
    const ribbon = layout.ribbons[+ribbonAt];
    light(item => item === ribbon);
    plot.querySelectorAll('.act-node').forEach(node => {
      if (node.dataset.node === `left:${ribbon.project}` || node.dataset.node === `right:${ribbon.outcome}`) node.classList.add('is-hot');
    });
    showTip([tipLine('act-tip-value', plural(ribbon.count, 'run')), tipLine('act-tip-title', ribbon.projectLabel), outcomeLine(ribbon.outcome),
      tipLine('act-tip-line', `${Math.round(ribbon.ofProject * 100)}% of this project's runs`),
      ...(ribbon.project === OTHER_KEY ? [] : [tipLine('act-tip-line', 'Click to show only these runs')])], ...at);
    return;
  }
  const [side, key] = [target.dataset.node.slice(0, target.dataset.node.indexOf(':')), target.dataset.node.slice(target.dataset.node.indexOf(':') + 1)];
  const node = (side === 'left' ? layout.left : layout.right).find(item => item.key === key);
  light(item => (side === 'left' ? item.project : item.outcome) === key);
  target.classList.add('is-hot');
  const parts = layout.ribbons.filter(item => (side === 'left' ? item.project : item.outcome) === key)
    .sort((a, b) => b.count - a.count).slice(0, 4)
    .map(item => {
      if (side === 'right') return tipLine('act-tip-line', `${item.projectLabel} ${item.count}`);
      const line = outcomeLine(item.outcome);
      line.append(` ${item.count}`);
      return line;
    });
  showTip([tipLine('act-tip-value', plural(node.count, 'run')), tipLine('act-tip-title', node.label),
    tipLine('act-tip-line', `${Math.round(node.share * 100)}% of the runs shown`), ...parts], ...at);
}

// What the pointer is over in the rhythm plot: a day's bar, an hour's bar or
// the nearest run.
function rhythmAt(event) {
  const plot = $('act-rhythm'), svg = plot?.querySelector('svg');
  if (!svg || !plots.rhythm) return null;
  const bounds = svg.getBoundingClientRect();
  const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
  const { box, layout, points, phone } = plots.rhythm;
  if (y < box.top - 4 && x >= box.left && x <= box.right) {
    const index = Math.min(layout.days.length - 1, Math.floor((x - box.left) / layout.column));
    return layout.days[index].count ? { kind: 'day', index } : null;
  }
  if (!phone && x > box.right + 6 && y >= box.top && y <= box.bottom) {
    const index = Math.min(23, Math.floor((y - box.top) / (box.bottom - box.top) * 24));
    return layout.hours[index].count ? { kind: 'hour', index } : null;
  }
  const index = nearestPoint(points, x, y, HOVER_REACH_PX);
  return index < 0 ? null : { kind: 'point', index };
}

function paceAt(event) {
  const svg = $('act-pace')?.querySelector('svg');
  if (!svg || !plots.pace) return -1;
  const bounds = svg.getBoundingClientRect();
  return nearestPoint(plots.pace.points, event.clientX - bounds.left, event.clientY - bounds.top, HOVER_REACH_PX);
}

const sameHot = (plot, kind, index) => hot?.plot === plot && hot.kind === kind && hot.index === index;

// A tooltip opened from the keyboard follows its run as the page scrolls;
// one under the pointer has lost its run and goes.
function onScroll() {
  if (!hot?.keyed) { hideTip(); return; }
  byKeys = true;
  if (hot.plot === 'rhythm') showRhythmPoint(hot.index); else showPacePoint(hot.index);
}

function onPointerMove(event) {
  lastPointerType = event.pointerType || 'mouse';
  byKeys = false;
  // A repaint puts focus back by script, which would ring a control the
  // reader picked with the pointer.
  if (event.type === 'pointerdown') view.dataset.pointer = 'true';
  const target = event.target;
  if (target.closest?.('#act-rhythm')) {
    const at = rhythmAt(event);
    if (!at) { hideTip(); return; }
    if (sameHot('rhythm', at.kind, at.index)) return;
    if (at.kind === 'point') showRhythmPoint(at.index);
    else if (at.kind === 'day') showDay(at.index);
    else showHour(at.index);
    return;
  }
  if (target.closest?.('#act-pace')) {
    const lane = target.closest('.act-lane');
    const index = lane ? -1 : paceAt(event);
    if (index < 0) { hideTip(); return; }
    if (!sameHot('pace', 'point', index)) showPacePoint(index);
    return;
  }
  const flowMark = target.closest?.('#act-flow [data-ribbon], #act-flow [data-node]');
  if (flowMark) { showFlow(flowMark, event); return; }
  hideTip();
}

function openRun(row) { location.assign(runHref(row)); }

function showTab(next, { focus = false } = {}) {
  if (next === tab || !TABS.some(item => item.key === next)) return;
  tab = next;
  try { localStorage.setItem(TAB_KEY, tab); } catch { /* a convenience only */ }
  sweep = true;
  render({ force: true });
  if (tab === 'verification') refreshSources();
  if (focus) $(`act-tab-${tab}`)?.focus();
  announce(`${TABS.find(item => item.key === tab).label} shown`);
}

// A new conversation, in the composer, that starts from what the page shows.
function startConversation(text, project = '') {
  prefillNewConversation(text, null, null, project);
  location.hash = 'new';
}

function askAboutNumbers() {
  const set = Object.keys(FILTER_NAMES).filter(facet => filters[facet] !== '' && filters[facet] !== null);
  const project = filters.project ? state.scoped.find(row => row.project.key === filters.project)?.project.path || '' : '';
  const owner = machines.find(item => item.id === machineId);
  const summary = owner ? `${summaryText()} on ${owner.name}` : summaryText();
  startConversation(askPrompt({ ...tabContext(), tab, summary,
    filterText: set.map(facet => `${FILTER_NAMES[facet].toLowerCase()} ${filterLabel(facet)}`).join(', ') }), project);
}

function pickCheck(index) {
  const row = state.checks?.table.rows[index];
  if (!row) return;
  pickedCheck = row.key;
  render();
  announce(`${row.label} in ${row.project.label} charted below`);
}

function onClick(event) {
  const target = event.target;
  const tabButton = target.closest('[data-tab]');
  if (tabButton) { showTab(tabButton.dataset.tab); return; }
  if (target.closest('[data-ask]')) { askAboutNumbers(); return; }
  const speedUp = target.closest('[data-speedup]');
  if (speedUp) {
    const item = state.checks?.slower[+speedUp.dataset.speedup];
    if (item) startConversation(speedUpPrompt(item), item.project.path);
    return;
  }
  const checkRow = target.closest('[data-check]');
  if (checkRow) { pickCheck(+checkRow.dataset.check); return; }
  const clear = target.closest('[data-clear]');
  if (clear) {
    const facet = clear.dataset.clear;
    if (facet === 'all') change({ project: '', outcome: '', model: '', effort: '', day: null }, 'Filters cleared');
    else change({ [facet]: facet === 'day' ? null : '' }, `${FILTER_NAMES[facet]} filter cleared`);
    return;
  }
  if (target.closest('[data-range]')) { change({ range: target.closest('[data-range]').dataset.range }); return; }
  const retry = target.closest('[data-retry]');
  if (retry?.dataset.retry === 'machines') { refreshSources(true); return; }
  if (retry) { ({ costs, checks: checkTimes }[retry.dataset.retry] || times).load(); return; }
  if (target.closest('#act-rhythm')) {
    const at = rhythmAt(event);
    if (!at) return;
    if (at.kind === 'day') { pick('day', plots.rhythm.layout.days[at.index].day); return; }
    if (at.kind !== 'point') return;
    // A finger has no hover: the first tap on a run shows it and the second opens it.
    if (lastPointerType === 'touch' && !sameHot('rhythm', 'point', at.index)) { showRhythmPoint(at.index); return; }
    openRun(plots.rhythm.points[at.index].row);
    return;
  }
  const picker = target.closest('[data-pick]');
  if (picker) { pick(picker.dataset.pick, picker.dataset.value); return; }
  const ribbon = target.closest('#act-flow [data-ribbon]');
  if (ribbon) {
    const { project, outcome } = plots.flow.layout.ribbons[+ribbon.dataset.ribbon];
    if (project === OTHER_KEY) return;
    const same = filters.project === project && filters.outcome === outcome;
    change(same ? { project: '', outcome: '' } : { project, outcome }, same ? 'Filters cleared' : '');
    return;
  }
  if (target.closest('#act-pace')) {
    const index = paceAt(event);
    if (index < 0) return;
    if (lastPointerType === 'touch' && !sameHot('pace', 'point', index)) { showPacePoint(index); return; }
    openRun(plots.pace.points[index].row);
  }
}

// Arrow keys walk a plot's runs in reading order, so every dot is reachable
// without a pointer.
function onKeyDown(event) {
  const target = event.target;
  delete view.dataset.pointer;
  if (target.matches?.('[role="tab"]')) {
    const at = TABS.findIndex(item => item.key === target.dataset.tab);
    const next = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 0, End: TABS.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    showTab(TABS[(next + TABS.length) % TABS.length].key, { focus: true });
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && target.matches?.('g[data-pick], .act-row[data-pick]')) {
    event.preventDefault();
    pick(target.dataset.pick, target.dataset.value);
    return;
  }
  if ((event.key === 'Enter' || event.key === ' ') && target.matches?.('.act-row[data-check]')) {
    event.preventDefault();
    pickCheck(+target.dataset.check);
    return;
  }
  const name = target.dataset?.plot;
  const plot = name === 'rhythm' || name === 'pace' ? plots[name] : null;
  if (!plot || target !== event.currentTarget.querySelector(`#act-${name}`)) return;
  const at = hot?.plot === name && hot.kind === 'point' ? plot.order.indexOf(hot.index) : -1;
  if (event.key === 'Enter' && at >= 0) { openRun(plot.points[hot.index].row); return; }
  if (event.key === 'Escape') { hideTip(); return; }
  const next = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at < 0 ? plot.order.length - 1 : at - 1, ArrowUp: at < 0 ? plot.order.length - 1 : at - 1, Home: 0, End: plot.order.length - 1 }[event.key];
  if (next === undefined || !plot.order.length) return;
  event.preventDefault();
  byKeys = true;
  const index = plot.order[Math.max(0, Math.min(plot.order.length - 1, next))];
  if (name === 'rhythm') showRhythmPoint(index); else showPacePoint(index);
  const { row } = plot.points[index];
  announce(`${row.title}. ${row.outcome}${row.seconds > 0 ? `, ${spokenDuration(row.seconds)} working` : ''}. ${row.project.label}, started ${startedLabel(row)}.`);
}

function onFocusIn(event) {
  const node = event.target.closest?.('#act-flow g[data-node]');
  if (node) showFlow(node);
}

function onFocusOut(event) {
  if (event.target.closest?.('.act-plot') && !event.relatedTarget?.closest?.('.act-plot')) hideTip();
}

function onChange(event) {
  if (event.target.id === 'act-machine') {
    machineId = event.target.value;
    pickedCheck = '';
    refreshSources();
    change({ day: null });
  }
  if (event.target.id === 'act-range') change({ range: event.detail.value });
  if (event.target.id === 'act-bgroup') {
    breakdownGroup = event.detail.value;
    sweep = true;
    render();
    return;
  }
  if (event.target.id === 'act-group') {
    group = event.detail.value;
    // A row picked under the old grouping has no row to show it under the new one.
    filters = { ...filters, model: '', effort: '' };
    sweep = false;
    render();
  }
}

const feedReady = feed => feed.loaded || feed.hydrated;

// One read the server gives in batches: each answer says how many runs are
// still to read, and the next request follows at once. Complete snapshots are
// kept in IndexedDB so reopening Activity paints at once and sends If-None-Match.
function makeFeed(machine, part, what, cacheKey, field) {
  const take = body => {
    const rows = field ? body[field] : body;
    if (part === 'costs' ? !rows || typeof rows !== 'object' : !Array.isArray(rows)) throw new Error('Invalid report.');
    if (part === 'timings' && !feedReady(feed)) sweep = true;
    feed.rows = rows;
  };
  const feed = { rows: [], request: null, timer: 0, pending: 0, failure: '', loaded: false, hydrated: false, etag: '', at: 0, cacheReady: false };
  feed.stop = () => {
    clearTimeout(feed.timer);
    feed.request?.abort();
    feed.request = null;
  };
  const hydrate = async controller => {
    if (!cacheKey || feed.cacheReady || feed.loaded) return;
    let timer = 0;
    const cached = await Promise.race([
      readActivityCache(cacheKey),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), CACHE_HYDRATE_TIMEOUT_MS); }),
    ]);
    clearTimeout(timer);
    feed.cacheReady = true;
    if (!cached || feed.request !== controller || !active || feed.loaded) return;
    take(cached.data);
    feed.etag = typeof cached.etag === 'string' ? cached.etag : '';
    feed.hydrated = true;
    if (!hot) render();
  };
  feed.load = async () => {
    if (!active) return;
    feed.stop();
    const controller = new AbortController();
    feed.request = controller;
    let timedOut = false;
    const deadline = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);
    if (part !== 'activity') feed.failure = '';
    try {
      await hydrate(controller);
      if (feed.request !== controller || !active) return;
      const headers = feed.etag ? { 'If-None-Match': feed.etag } : undefined;
      const response = await readReport(machine, part, { headers, signal: controller.signal });
      if (feed.request !== controller || !active) return;
      if (response.status === 304 && feedReady(feed)) {
        feed.pending = 0;
        feed.loaded = true;
        feed.hydrated = false;
        feed.at = Date.now();
        feed.request = null;
        if (!hot) render();
        return;
      }
      if (!response.ok) throw new Error(`Orc answered ${response.status}.`);
      const body = await response.json();
      if (feed.request !== controller || !active) return;
      take(body);
      feed.failure = '';
      feed.pending = Number(body.pending) || 0;
      const nextEtag = response.headers.get('ETag') || '';
      feed.etag = feed.pending ? '' : nextEtag;
      feed.hydrated = false;
      if (feed.pending) feed.timer = setTimeout(feed.load, PENDING_POLL_MS);
      else if (cacheKey) writeActivityCache(cacheKey, { etag: nextEtag, data: body, savedAt: Date.now() });
    } catch (error) {
      // A newer request, or leaving the page, aborted this one.
      if (feed.request !== controller || !active || (controller.signal.aborted && !timedOut)) return;
      if (!machine.current || (feed.hydrated && !feed.loaded)) {
        feed.rows = [];
        feed.hydrated = false;
        feed.etag = '';
      }
      feed.pending = 0;
      feed.failure = `${machine.current ? '' : machine.name + ': '}${what} could not be read. ${timedOut ? 'Orc took too long to answer.' : failureText(error.message) || 'The request failed.'}`;
    } finally {
      clearTimeout(deadline);
    }
    feed.loaded = true;
    feed.at = Date.now();
    feed.request = null;
    // Figures arriving in batches must not pull a chart from under the pointer.
    if (!hot) render();
  };
  return feed;
}

function makeSource(machine) {
  const cache = key => machine.current ? key : null;
  const feeds = {
    list: machine.current ? null : makeFeed(machine, 'activity', 'Runs'),
    times: makeFeed(machine, 'timings', 'Run times', cache('timings'), 'runs'),
    costs: makeFeed(machine, 'costs', 'Run costs', cache('costs'), 'runs'),
    checks: makeFeed(machine, 'check-timings', 'Check times', cache('checks'), 'checks'),
  };
  return { machine, ...feeds, stop: () => Object.values(feeds).forEach(feed => feed?.stop()) };
}

function selectedSources() {
  return [...sources.values()].filter(source => !machineId || machineId === source.machine.id);
}

function combinedFeed(name) {
  const feeds = selectedSources().map(source => source[name]);
  return {
    loaded: feeds.every(feed => feed.loaded),
    hydrated: feeds.every(feedReady),
    failure: feeds.map(feed => feed.failure).filter(Boolean).join(' '),
    pending: feeds.reduce((sum, feed) => sum + feed.pending, 0),
    load: () => feeds.forEach(feed => feed.load()),
  };
}

function syncMachines() {
  const next = reportMachines();
  if (JSON.stringify(next) === JSON.stringify(machines)) return;
  machines = next;
  if (!machines.some(item => item.id === machineId)) machineId = '';
  for (const [id, source] of sources) {
    const item = machines.find(machine => machine.id === id);
    if (!item || JSON.stringify(item) !== JSON.stringify(source.machine)) {
      source.stop();
      sources.delete(id);
    }
  }
  for (const machine of machines) {
    if (!machine.unavailable && !sources.has(machine.id)) sources.set(machine.id, makeSource(machine));
  }
  refreshSources();
  render();
}

function refreshSources(force = false) {
  function refresh(feed, interval) {
    if (feed && !feed.request && (force || (!feed.pending && Date.now() - feed.at >= interval))) feed.load();
  }
  for (const source of selectedSources()) {
    refresh(source.list, LINKED_EVERY_MS);
    refresh(source.times, source.machine.current ? 0 : LINKED_EVERY_MS);
    refresh(source.costs, COSTS_EVERY_MS);
    if (tab === 'verification') refresh(source.checks, COSTS_EVERY_MS);
  }
}

export function mountActivityPage(host) {
  if (!host) return;
  if (view !== host) {
    view = host;
    host.addEventListener('click', onClick);
    host.addEventListener('keydown', onKeyDown);
    host.addEventListener('change', onChange);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerdown', onPointerMove);
    host.addEventListener('pointerleave', hideTip);
    host.addEventListener('scroll', onScroll, { passive: true });
    host.addEventListener('focusin', onFocusIn);
    host.addEventListener('focusout', onFocusOut);
  }
  const wasActive = active;
  active = true;
  document.addEventListener('orc:launch-laptops', syncMachines);
  syncMachines();
  refreshSources(!wasActive);
  render({ force: !wasActive });
}

export function refreshActivityPage() {
  if (!active || hot) return;
  refreshSources();
  render();
}

export function unmountActivityPage() {
  active = false;
  hot = null;
  painted = '';
  document.removeEventListener('orc:launch-laptops', syncMachines);
  for (const source of sources.values()) source.stop();
  sources.clear();
  machines = [];
  machineId = '';
  resizeWatch?.disconnect();
  resizeWatch = null;
}
