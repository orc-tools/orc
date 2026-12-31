// orc-ui: Activity's Breakdown and Verification tabs. activity-page.js owns
// the page, its filters and its events; this module draws the two tabs from
// what the page hands it.

import { esc } from './core.js';
import { breakdownRows, durationAxis, durationScale, formatDuration, formatShortDuration, formatTotal, sliceWords, sparkPaths, spokenDuration } from './activity-model.js';
import { SLOWER_BY, SLOWER_MIN_RUNS, SLOWER_WINDOW_DAYS, checkHistory, checkName } from './activity-checks-model.js';

export const BREAKDOWN_GROUPS = [
  { key: 'project', label: 'Project' },
  { key: 'model', label: 'Model' },
  { key: 'effort', label: 'Effort' },
];
const LABEL_ROOM = 150;
const LABEL_GAP = 15;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const f = value => value.toFixed(1);
const percent = share => `${Math.round(share * 100)}%`;

// A slowdown reads red and a speed-up green, with the arrow carrying the
// direction as well as the colour.
function changeHtml(change) {
  if (change === null || change === undefined) return '<span class="act-muted">—</span>';
  if (!change) return '<span class="act-delta">Level</span>';
  const up = change > 0;
  return `<span class="act-delta ${up ? 'bad' : 'good'}"><span class="act-delta-arrow" aria-hidden="true">${up ? '▲' : '▼'}</span><span class="sr-only">${up ? 'Up' : 'Down'} </span>${Math.abs(change)}%</span>`;
}

// A row's typical run across the range: a curve over the slices with a
// figure, the last slice marked, on the same width as every other row. Where
// the range starts before its first figure or ends after its last, a faint
// dashed line holds the curve level to the edge, and the shade spans the
// whole width. It is red when the last slice runs a tenth or more longer
// than the first, green when a tenth or more shorter, so the colour says
// what the curve shows. It is drawn for its shape, so its floor sits a
// little under its lowest slice.
const SPARK_W = 216, SPARK_H = 32, SPARK_PAD = 4;
function trendSpark(row, on) {
  const values = row.trend.map(slice => (slice ? slice.median : null));
  const known = values.filter(value => value !== null);
  if (!known.length) return '<span class="act-muted">—</span>';
  const drift = known.length > 1 ? known.at(-1) / known[0] : 1;
  const tone = drift >= 1.1 ? ' is-up' : drift <= 1 / 1.1 ? ' is-down' : '';
  const width = SPARK_W - SPARK_PAD * 2;
  const low = Math.min(...known), high = Math.max(...known);
  const paths = sparkPaths(values, width, SPARK_H, Math.max(0, low - (high - low || low) * 0.35));
  const mid = SPARK_H / 2;
  const first = paths ? [paths.firstX, paths.firstY] : [values.findIndex(value => value !== null) / Math.max(1, values.length - 1) * width, mid];
  const last = paths ? [paths.lastX, paths.lastY] : first;
  const curve = paths ? paths.line.slice(paths.line.indexOf('C')) : '';
  const area = `M0 ${SPARK_H}L0 ${f(first[1])}L${f(first[0])} ${f(first[1])}${curve}L${f(width)} ${f(last[1])}L${f(width)} ${SPARK_H}Z`;
  const held = [first[0] > 0.5 ? `M0 ${f(first[1])}H${f(first[0])}` : '', last[0] < width - 0.5 ? `M${f(last[0])} ${f(last[1])}H${f(width)}` : ''].join('');
  const said = `<span class="sr-only">${known.length > 1 ? `From ${spokenDuration(known[0])} to ${spokenDuration(known.at(-1))}` : spokenDuration(known[0])}</span>`;
  return `<svg class="act-row-spark${tone}${on ? ' is-on' : ''}" width="${SPARK_W}" height="${SPARK_H}" viewBox="${-SPARK_PAD} 0 ${SPARK_W} ${SPARK_H}" aria-hidden="true">`
    + `<path class="act-spark-area" d="${area}"/>${held ? `<path class="act-spark-held" d="${held}"/>` : ''}`
    + `${paths ? `<path class="act-spark-line" d="${paths.line}"/>` : ''}<circle cx="${f(last[0])}" cy="${f(last[1])}" r="3"/></svg>${said}`;
}

// ---- breakdown ----

// The picked row, or the busiest when none is picked.
export function breakdownFocus(data, facet, filters) {
  return data.rows.find(row => row.key === filters[facet] && !row.folded) || data.rows[0] || null;
}

export function breakdownData(ctx) {
  const facet = ctx.breakdownGroup;
  const rows = ctx.state.scoped.filter(row => ctx.matches(row, ctx.filters, [facet]));
  const earlier = ctx.state.earlierAll ? ctx.state.earlierAll.filter(row => ctx.matches(row, ctx.filters, [facet])) : null;
  return breakdownRows(rows, earlier, ctx.state.span, facet);
}

export function breakdownHtml(ctx) {
  const facet = ctx.breakdownGroup;
  const data = ctx.breakdown;
  const picked = ctx.filters[facet];
  const focus = breakdownFocus(data, facet, ctx.filters);
  const group = BREAKDOWN_GROUPS.find(item => item.key === facet);
  const before = ctx.filters.range === 'all' ? '' : `<span class="act-num">vs the ${esc(ctx.rangeLabel)} before</span>`;
  const head = `<div class="act-row act-row-head" role="row"><span role="columnheader">${group.label}</span><span class="act-num" role="columnheader">Runs</span>
    <span class="act-num act-c-wide" role="columnheader">Finished</span><span class="act-num act-c-wide" role="columnheader">Agent time</span><span class="act-num act-c-wide" role="columnheader">Cost</span>
    <span class="act-num" role="columnheader">Typical run</span><span class="act-c-trend" role="columnheader">Over time</span>${before ? before.replace('<span class="act-num">', '<span class="act-num" role="columnheader">') : ''}</div>`;
  const rows = data.rows.map(row => {
    const isPicked = picked === row.key;
    const off = picked && !isPicked;
    const attrs = row.folded ? '' : ` data-pick="${facet}" data-value="${esc(row.key)}" data-focus="brow:${esc(row.key)}" role="row" tabindex="0" aria-selected="${isPicked}"`;
    return `<div class="act-row act-brow${isPicked ? ' is-picked' : ''}${off ? ' is-off' : ''}${row.folded ? ' is-folded' : ''}"${attrs || ' role="row"'}>
      <span class="act-row-name" role="gridcell">${esc(row.label)}</span>
      <span class="act-num act-runs" role="gridcell">${row.runs}</span>
      <span class="act-num act-c-wide" role="gridcell">${percent(row.finishedShare)}</span>
      <span class="act-num act-c-wide" role="gridcell">${row.timed ? formatTotal(row.agentSeconds) : '—'}</span>
      <span class="act-num act-c-wide" role="gridcell">${row.priced ? esc(ctx.costText(row.cost)) : '—'}</span>
      <span class="act-num act-strong" role="gridcell">${row.timed ? formatDuration(row.median) : '—'}</span>
      <span class="act-c-trend" role="gridcell">${trendSpark(row, focus === row)}</span>
      ${before ? `<span class="act-num" role="gridcell">${changeHtml(row.change)}</span>` : ''}</div>`;
  }).join('');
  const slices = sliceWords(data.slices).by;
  return `<section class="act-panel act-breakdown" aria-labelledby="act-by-title">
      <div class="act-panel-head"><div><h3 id="act-by-title">By ${group.label.toLowerCase()}</h3>
        <p class="act-hint">Every ${group.label.toLowerCase()} with runs in view, busiest first. Pick a row to filter the page to it.</p></div>
        <orc-segmented id="act-bgroup" label="Break down by" value="${facet}">${BREAKDOWN_GROUPS.map(item => `<button type="button" value="${item.key}">${item.label}</button>`).join('')}</orc-segmented></div>
      <p id="act-status" class="act-status" role="status">${ctx.statusHtml()}</p>
      <div class="act-table act-btable${before ? '' : ' no-change'}" role="grid" aria-label="Runs by ${group.label.toLowerCase()}">${head}${rows}</div>
    </section>
    <section class="act-panel act-trend" aria-labelledby="act-trend-title">
      <div class="act-panel-head"><div><h3 id="act-trend-title">Typical run, ${slices}</h3>
        <p class="act-hint">The median working time of each ${group.label.toLowerCase()}'s finished runs. ${picked ? 'The picked row' : 'The busiest row'} is in blue, with the middle half of its runs behind it.</p></div></div>
      <div class="act-plot" id="act-trendplot" data-plot="trend"></div>
    </section>`;
}

// Lines that would sit on one another move apart, keeping their order.
function spread(labels, top, bottom) {
  labels.sort((a, b) => a.y - b.y);
  for (let index = 1; index < labels.length; index++) labels[index].y = Math.max(labels[index].y, labels[index - 1].y + LABEL_GAP);
  const over = labels.length ? labels.at(-1).y - bottom : 0;
  if (over > 0) for (const label of labels) label.y = Math.max(top, label.y - over);
  return labels;
}

function linePath(points) {
  let path = '', open = false;
  for (const point of points) {
    if (!point) { open = false; continue; }
    path += `${open ? 'L' : 'M'}${f(point[0])} ${f(point[1])}`;
    open = true;
  }
  return path;
}

export function trendSvg(ctx, width) {
  const data = ctx.breakdown;
  const timed = data.rows.filter(row => row.timed);
  if (!timed.length) return `<p class="act-plot-empty${ctx.timesLoaded ? '' : ' is-waiting'}">${ctx.timesLoaded ? 'No finished runs with a working time here yet.' : 'Reading run times…'}</p>`;
  const facet = ctx.breakdownGroup;
  const focus = breakdownFocus(data, facet, ctx.filters);
  const phone = width < 620;
  const height = phone ? 200 : 240;
  const box = { left: 44, right: width - (phone ? 8 : LABEL_ROOM), top: 10, bottom: height - 24 };
  const values = timed.flatMap(row => row.trend.filter(Boolean).flatMap(slice => (row === focus ? [slice.lower, slice.upper, slice.median] : [slice.median])));
  const scale = durationScale(values, box.top, box.bottom);
  const slices = data.slices;
  const x = index => box.left + (slices.count > 1 ? index / (slices.count - 1) : 0.5) * (box.right - box.left);
  const grid = scale.ticks.map(tick => `<line class="act-grid" x1="${box.left}" x2="${box.right}" y1="${f(tick.y)}" y2="${f(tick.y)}"/><text class="act-tick" x="${box.left - 8}" y="${f(tick.y)}" dy="0.32em" text-anchor="end">${tick.label}</text>`).join('');
  const every = Math.max(1, Math.ceil(slices.count / Math.max(2, Math.floor((box.right - box.left) / 84))));
  const dates = slices.starts.map((start, index) => (index % every ? '' : `<text class="act-tick" x="${f(x(index))}" y="${box.bottom + 17}" text-anchor="middle">${esc(ctx.dayLabel(start))}</text>`)).join('');
  const band = focus ? (() => {
    const kept = focus.trend.map((slice, index) => (slice ? index : -1)).filter(index => index >= 0);
    if (kept.length < 2) return '';
    const upper = kept.map(index => `${f(x(index))} ${f(scale.at(focus.trend[index].upper))}`);
    const lower = kept.reverse().map(index => `${f(x(index))} ${f(scale.at(focus.trend[index].lower))}`);
    return `<path class="act-trend-band" d="M${upper.join('L')}L${lower.join('L')}Z"/>`;
  })() : '';
  const order = timed.filter(row => row !== focus).concat(focus && focus.timed ? [focus] : []);
  const lines = order.map(row => {
    const points = row.trend.map((slice, index) => (slice ? [x(index), scale.at(slice.median)] : null));
    const last = points.filter(Boolean).at(-1);
    const on = row === focus;
    return `<path class="act-trend-line${on ? ' is-on' : ''}" d="${linePath(points)}"/>${on && last ? `<circle class="act-trend-end" cx="${f(last[0])}" cy="${f(last[1])}" r="3.5"/>` : ''}`;
  }).join('');
  const labels = phone ? [] : spread(order.slice(-6).map(row => {
    const last = row.trend.map((slice, index) => (slice ? [index, slice.median] : null)).filter(Boolean).at(-1);
    return last ? { row, y: scale.at(last[1]) } : null;
  }).filter(Boolean), box.top + 4, box.bottom);
  const text = labels.map(label => `<text class="act-trend-label${label.row === focus ? ' is-on' : ''}" x="${box.right + 10}" y="${f(label.y)}" dy="0.32em">${esc(ctx.clip(label.row.label, LABEL_ROOM - 16))}</text>`).join('');
  const summary = focus ? `${focus.label}: typical run ${spokenDuration(focus.median)} across the range.` : '';
  return `<svg class="act-chart${ctx.sweep ? ' act-sweep' : ''}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`Typical run by ${facet} over time. ${summary}`)}">
    ${grid}${dates}<g class="act-marks">${band}${lines}</g>${text}</svg>`;
}

// ---- verification ----

function slowerHtml(ctx) {
  const items = ctx.checks.slower;
  const head = `<div class="act-panel-head"><div><h3 id="act-slower-title">Getting slower</h3>
    <p class="act-hint">Checks whose typical time over the last ${SLOWER_WINDOW_DAYS} days is at least ${SLOWER_BY}% longer than the ${SLOWER_WINDOW_DAYS} days before, with ${SLOWER_MIN_RUNS} or more timed runs on each side.</p></div></div>`;
  const body = items.length
    ? `<ul class="act-flags">${items.map((item, index) => `<li><p><b>${esc(item.label)}</b> in ${esc(item.project.label)} now typically takes <b>${formatShortDuration(item.recent)}</b>, up from ${formatShortDuration(item.before)}. ${changeHtml(item.change)} slower</p>
        ${index === 0 ? '<img src="/assets/persona/pip.webp" alt="" width="112" height="72">' : ''}
        <button type="button" class="settings-btn-inline" data-speedup="${index}" data-focus="speedup:${esc(item.key)}">Start a run to speed it up</button></li>`).join('')}</ul>`
    : `<p class="act-plot-empty act-flags-none${ctx.checksLoaded ? '' : ' is-waiting'}">${ctx.checksLoaded ? 'No check has slowed down. Checks show here once they run a quarter longer than the month before.' : 'Reading check times…'}</p>`;
  return `<section class="act-panel act-slower" aria-labelledby="act-slower-title">${head}${body}</section>`;
}

function checkRowsHtml(ctx) {
  const { rows, more } = ctx.checks.table;
  if (!rows.length) return `<p class="act-plot-empty${ctx.checksLoaded ? '' : ' is-waiting'}">${ctx.checksLoaded ? 'No checks ran in this selection.' : 'Reading check times…'}</p>`;
  const head = '<div class="act-row act-row-head" role="row"><span role="columnheader">Check</span><span role="columnheader"><span class="sr-only">Each time it ran</span></span><span class="act-num" role="columnheader">Typical</span><span class="act-num" role="columnheader">Last 30 days</span></div>';
  const body = rows.map((row, index) => {
    const picked = ctx.checks.picked?.key === row.key;
    const label = `${checkName(row)}: ${plural(row.count, 'run')}${row.timed ? `, typically ${spokenDuration(row.median)}` : ', no times recorded'}`;
    return `<div class="act-row act-crow${picked ? ' is-picked' : ''}" role="row" tabindex="0" data-check="${index}" data-focus="check:${esc(row.key)}" aria-selected="${picked}" aria-label="${esc(label)}">
      <span class="act-row-name" role="gridcell">${esc(row.label)}<small>${esc(row.project.label)} · ${plural(row.count, 'run')}</small></span>
      <span class="act-strip" role="gridcell" data-strip="${index}"></span>
      <span class="act-num act-strong" role="gridcell">${row.timed ? formatShortDuration(row.median) : '—'}</span>
      <span class="act-num" role="gridcell">${row.trend.enough ? changeHtml(row.trend.change) : '<span class="act-muted">Too few</span>'}</span></div>`;
  }).join('');
  const foot = `<div class="act-row act-axis" aria-hidden="true"><span></span><span class="act-strip" data-strip="axis"></span><span></span><span></span></div>`;
  return `<div class="act-table act-ctable" role="grid" aria-label="How long each check took">${head}${body}${foot}</div>${more ? `<p class="act-status">${plural(more, 'more check')} not shown.</p>` : ''}`;
}

function spendHtml(ctx) {
  const spend = ctx.checks.spend;
  const bars = items => items.map(item => `<li><span>${esc(item.name)}</span><b>${esc(item.value)}</b><div class="act-cost-bar" aria-hidden="true"><i style="width:${f(item.share * 100)}%"></i></div></li>`).join('');
  const head = `<div><h3 id="act-spend-title">Where the time went</h3><p class="act-hint">Time agents spent waiting on checks${spend.total ? `, ${formatShortDuration(spend.perRun)} in a typical run` : ''}.</p></div>`;
  if (!spend.total) return `<section class="act-panel act-costs" aria-labelledby="act-spend-title">${head}<p class="act-plot-empty${ctx.checksLoaded ? '' : ' is-waiting'}">${ctx.checksLoaded ? 'No check times recorded here yet.' : 'Reading check times…'}</p></section>`;
  const checks = spend.checks.map(item => ({ name: `${item.label} · ${item.project.label}`, value: formatTotal(item.seconds), share: item.share }));
  const ended = spend.ended.map(item => ({ name: { pass: 'Passed', skip: 'Skipped', fail: 'Failed' }[item.status], value: item.count.toLocaleString('en-GB'), share: item.share }));
  return `<section class="act-panel act-costs" aria-labelledby="act-spend-title">${head}
    <ul class="act-cost-list" aria-label="Time by check">${bars(checks)}${spend.more ? `<li><span>${plural(spend.more, 'other check')}</span></li>` : ''}</ul>
    <p class="act-cost-group" id="act-spend-ended">How they ended</p>
    <ul class="act-cost-list" aria-labelledby="act-spend-ended">${bars(ended)}</ul>
  </section>`;
}

export function verificationHtml(ctx) {
  const data = ctx.checks.figures;
  const versus = (delta, otherwise) => ctx.deltaHtml(...delta) || otherwise;
  const points = change => (Math.abs(change) === 1 ? ' pt' : ' pts');
  const figures = `<section class="act-figures act-figures-flat" aria-label="Verification figures">
    ${ctx.figureHtml('Checks run', data.checks.value.toLocaleString('en-GB'), '', versus([data.checks.change, data.checks.before?.toLocaleString('en-GB')], `In ${plural(data.runs, 'run')}`), [])}
    ${ctx.figureHtml('Passed', data.passed.value.toLocaleString('en-GB'), data.checks.value ? percent(data.passed.share) : '', versus([data.passed.change, percent(data.passed.before), { goodWhen: 'up', unit: points(data.passed.change) }], 'Skips count as not passed'), [])}
    ${ctx.figureHtml('Time verifying', data.time.timed ? formatTotal(data.time.value) : '—', data.time.share !== null && data.time.timed ? `${percent(data.time.share)} of agent time` : '', versus([data.time.change, formatTotal(data.time.before)], `Across ${plural(data.time.timed, 'timed check')}`), [])}
    ${ctx.figureHtml('Typical check', data.typical.timed ? formatShortDuration(data.typical.value) : '—', '', versus([data.typical.change, formatShortDuration(data.typical.before), { goodWhen: 'down' }], 'Median time a check took'), [])}
  </section>`;
  const picked = ctx.checks.picked;
  const history = picked ? `<section class="act-panel act-history" aria-labelledby="act-history-title">
      <div class="act-panel-head"><div><h3 id="act-history-title">${esc(checkName(picked))}, over time</h3>
        <p class="act-hint">Every time this check ran, with its ${sliceWords(ctx.slices).each} median in blue.</p></div></div>
      <div class="act-plot" id="act-historyplot" data-plot="history"></div>
    </section>` : '';
  return `${figures}${slowerHtml(ctx)}
    <div class="act-lead">
      <section class="act-panel act-checks" aria-labelledby="act-checks-title">
        <div class="act-panel-head"><div><h3 id="act-checks-title">How long each check took</h3>
          <p class="act-hint">One dot each time a check ran, with the median and the middle half of each row. Pick a row to chart it below.</p></div></div>
        <p id="act-check-status" class="act-status" role="status">${ctx.checkStatusHtml()}</p>
        ${checkRowsHtml(ctx)}
      </section>
      ${spendHtml(ctx)}
    </div>${history}`;
}

// One shared log axis for every check row, so rows compare at a glance.
export function stripAxis(rows) {
  const values = rows.flatMap(row => row.samples.map(sample => sample.seconds)).filter(value => value > 0);
  return durationAxis(values.length ? Math.min(...values) : 5, values.length ? Math.max(...values) : 900);
}

export function stripSvg(row, axis, width, jitter) {
  const height = 34, pad = 6;
  const depth = Math.log(axis.hi / axis.lo);
  const x = seconds => pad + Math.log(Math.min(Math.max(seconds, axis.lo), axis.hi) / axis.lo) / depth * (width - pad * 2);
  const grid = axis.ticks.map(tick => `<line class="act-grid" x1="${f(x(tick))}" x2="${f(x(tick))}" y1="0" y2="${height}"/>`).join('');
  if (!row) {
    return `<svg width="${width}" height="16" aria-hidden="true">${axis.ticks.map(tick => `<text class="act-tick" x="${f(x(tick))}" y="12" text-anchor="middle">${formatDuration(tick)}</text>`).join('')}</svg>`;
  }
  if (!row.timed) return `<svg width="${width}" height="${height}" aria-hidden="true">${grid}<text class="act-tick" x="${pad}" y="${height / 2}" dy="0.32em">No times recorded</text></svg>`;
  const dots = row.samples.filter(sample => sample.seconds !== null).map(sample =>
    `<circle class="act-pace-dot${sample.status === 'fail' ? ' is-failed' : ''}" cx="${f(x(sample.seconds))}" cy="${f(height / 2 + jitter(`${sample.runId}${sample.at}`) * 10)}" r="2.5"/>`).join('');
  const band = `<rect class="act-lane-band" x="${f(x(row.lower))}" y="${height / 2 - 8}" width="${f(Math.max(2, x(row.upper) - x(row.lower)))}" height="16" rx="8"/>`;
  const median = ['act-lane-median-halo', 'act-lane-median'].map(name => `<line class="${name}" x1="${f(x(row.median))}" x2="${f(x(row.median))}" y1="${height / 2 - 11}" y2="${height / 2 + 11}"/>`).join('');
  return `<svg width="${width}" height="${height}" aria-hidden="true">${grid}${band}<g>${dots}</g>${median}</svg>`;
}

export function historySvg(ctx, width) {
  const picked = ctx.checks.picked;
  const { points, trend } = checkHistory(picked.samples, ctx.slices);
  if (!points.length) return '<p class="act-plot-empty">No times recorded for this check yet.</p>';
  const height = width < 620 ? 190 : 230;
  const box = { left: 44, right: width - 70, top: 10, bottom: height - 24 };
  const scale = durationScale(points.map(point => point.seconds), box.top, box.bottom);
  const span = ctx.state.span;
  const x = at => box.left + Math.min(1, Math.max(0, (at - span.start) / (span.end - span.start))) * (box.right - box.left);
  const grid = scale.ticks.map(tick => `<line class="act-grid" x1="${box.left}" x2="${box.right}" y1="${f(tick.y)}" y2="${f(tick.y)}"/><text class="act-tick" x="${box.left - 8}" y="${f(tick.y)}" dy="0.32em" text-anchor="end">${tick.label}</text>`).join('');
  const slices = ctx.slices;
  const every = Math.max(1, Math.ceil(slices.count / Math.max(2, Math.floor((box.right - box.left) / 84))));
  const middle = index => slices.starts[index] + slices.width / 2;
  const dates = slices.starts.map((start, index) => (index % every ? '' : `<text class="act-tick" x="${f(x(middle(index)))}" y="${box.bottom + 17}" text-anchor="middle">${esc(ctx.dayLabel(start))}</text>`)).join('');
  const dots = points.map(point => `<circle class="act-pace-dot${point.status === 'fail' ? ' is-failed' : ''}" cx="${f(x(point.at))}" cy="${f(scale.at(point.seconds))}" r="2.5"/>`).join('');
  const line = trend.map((slice, index) => (slice ? [x(middle(index)), scale.at(slice.median)] : null));
  const last = line.filter(Boolean).at(-1);
  const lastSlice = trend.filter(Boolean).at(-1);
  const end = last ? `<circle class="act-trend-end" cx="${f(last[0])}" cy="${f(last[1])}" r="3.5"/><text class="act-trend-label is-on" x="${f(last[0] + 10)}" y="${f(last[1])}" dy="0.32em">${formatShortDuration(lastSlice.median)}</text>` : '';
  return `<svg class="act-chart${ctx.sweep ? ' act-sweep' : ''}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(`${checkName(picked)}: ${plural(points.length, 'timed run')} across the range, typically ${spokenDuration(picked.median)}.`)}">
    ${grid}${dates}<g class="act-marks">${dots}<path class="act-trend-line is-on" d="${linePath(line)}"/></g>${end}</svg>`;
}

// ---- ask about these numbers ----

const line = (label, value) => `- ${label}: ${value}`;

// What the page shows, as plain text a new conversation can start from.
export function askPrompt(ctx) {
  const head = `Here are my Orc Activity figures for ${ctx.summary}${ctx.filterText ? `, filtered to ${ctx.filterText}` : ''}.`;
  const tail = "Talk me through them: what stands out, where things are slowing down, and what would be worth a prompt to fix. Ask before you change anything.";
  const parts = [head, ''];
  if (ctx.tab === 'verification') {
    const data = ctx.checks.figures;
    parts.push(line('Checks run', data.checks.value), line('Passed', `${data.passed.value} (${percent(data.passed.share)})`),
      line('Time verifying', data.time.timed ? formatTotal(data.time.value) : 'not recorded'),
      line('Typical check', data.typical.timed ? formatShortDuration(data.typical.value) : 'not recorded'));
    if (ctx.checks.slower.length) {
      parts.push('', 'Getting slower:');
      for (const item of ctx.checks.slower) parts.push(`- ${checkName(item)}: ${formatShortDuration(item.recent)} now, ${formatShortDuration(item.before)} the 30 days before (+${item.change}%)`);
    }
    parts.push('', 'Checks by time spent:');
    for (const row of ctx.checks.table.rows) parts.push(`- ${checkName(row)}: ${plural(row.count, 'run')}${row.timed ? `, typically ${formatShortDuration(row.median)}` : ''}`);
  } else if (ctx.tab === 'breakdown') {
    parts.push(`By ${ctx.breakdownGroup}:`);
    for (const row of ctx.breakdown.rows) {
      const change = row.change === null ? '' : `, ${row.change > 0 ? '+' : ''}${row.change}% on the period before`;
      parts.push(`- ${row.label}: ${plural(row.runs, 'run')}, ${percent(row.finishedShare)} finished${row.timed ? `, typical run ${formatDuration(row.median)}${change}` : ''}${row.priced ? `, ${ctx.costText(row.cost)}` : ''}`);
    }
  } else {
    const data = ctx.state.figures;
    parts.push(line('Runs', data.runs.value), line('Finished', `${data.finished.value} (${percent(data.finished.share)})`),
      line('Agent time', data.agentTime.timed ? formatTotal(data.agentTime.value) : 'not recorded'),
      line('Typical run', data.typical.timed ? formatDuration(data.typical.value) : 'not recorded'));
    if (ctx.state.spend.priced) parts.push(line('Cost at API prices', ctx.costText(ctx.state.spend.total)));
  }
  parts.push('', tail);
  return parts.join('\n');
}

// A run to speed one slowed check up, in that check's project.
export function speedUpPrompt(item) {
  return `The "${item.label}" check in ${item.project.label} now typically takes ${formatShortDuration(item.recent)}, up from ${formatShortDuration(item.before)} in the ${SLOWER_WINDOW_DAYS} days before (${plural(item.recentRuns, 'timed run')} against ${item.beforeRuns}). Find out why it got slower and make it faster without checking less. Measure it before and after.`;
}

