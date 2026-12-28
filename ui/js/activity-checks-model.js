// orc-ui: the figures behind Activity's Verification tab, from
// GET /api/check-timings. No DOM, so tests load it as it is.

import { change, quantile, slicedTimes, summarize } from './activity-model.js';

const DAY_MS = 86400000;
// "Targeted tests 2/3" is one part of a split suite: the parts add up to one check.
const SPLIT_PART = /\s+\d+\s*\/\s*\d+$/;
const STATUSES = new Set(['pass', 'fail', 'skip']);
const WORST = { fail: 3, pass: 2, skip: 1 };
export const CHECK_ROWS = 8;
// Getting slower compares the last 30 days with the 30 before, and needs
// this many timed runs of the check on each side.
export const SLOWER_WINDOW_DAYS = 30;
export const SLOWER_MIN_RUNS = 8;
export const SLOWER_BY = 25;
const TIME_ROWS = 4;

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const secondsOf = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);

// One sample a time a check finished. A check is one label in one project.
// The parts of a split suite in one run join into one sample, timed only
// when every part was: a part run again adds its time, and ends as its last
// run did. That sample stands in for the run's unsplit reports of the check,
// which are the skip that sent it to parts and the --reuse pass that
// recorded it. `projectOf(path)` names a project as the runs do.
export function checkSamples(raw, projectOf) {
  const whole = [];
  const parts = new Map();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item.runId !== 'string' || typeof item.label !== 'string' || !STATUSES.has(item.status)) continue;
    const at = Date.parse(item.at);
    if (!Number.isFinite(at)) continue;
    const label = item.label.replace(SPLIT_PART, '').trim() || item.label.trim();
    const project = projectOf(item.project);
    const sample = { runId: item.runId, project, key: `${project.key}\u0001${label}`, label, status: item.status, at, seconds: secondsOf(item.seconds) };
    const run = `${item.runId}\u0001${sample.key}`;
    if (label === item.label.trim()) { whole.push({ run, sample }); continue; }
    const set = parts.get(run) || new Map();
    set.set(item.label.trim(), [...(set.get(item.label.trim()) || []), sample]);
    parts.set(run, set);
  }
  const samples = whole.filter(entry => !parts.has(entry.run)).map(entry => entry.sample);
  for (const set of parts.values()) {
    const list = [...set.values()].map(calls => ({
      ...calls[calls.length - 1],
      seconds: calls.every(call => call.seconds !== null) ? calls.reduce((sum, call) => sum + call.seconds, 0) : null,
    }));
    samples.push({
      ...list[0],
      status: list.reduce((worst, part) => (WORST[part.status] > WORST[worst] ? part.status : worst), list[0].status),
      at: Math.max(...list.map(part => part.at)),
      seconds: list.every(part => part.seconds !== null) ? list.reduce((sum, part) => sum + part.seconds, 0) : null,
    });
  }
  return samples.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

function tally(samples) {
  const timed = samples.filter(sample => sample.seconds !== null);
  const times = timed.map(sample => sample.seconds).sort((a, b) => a - b);
  const passed = samples.filter(sample => sample.status === 'pass').length;
  return {
    checks: samples.length, passed, passedShare: samples.length ? passed / samples.length : 0,
    seconds: times.reduce((sum, value) => sum + value, 0), timed: times.length, median: quantile(times, 0.5),
  };
}

// The four headline figures, each with its value in the period before and its
// change on that. `agentSeconds` is the working time of the runs in view, for
// the share of it spent waiting on checks.
export function checkFigures(samples, earlier, agentSeconds) {
  const now = tally(samples);
  const before = earlier ? tally(earlier) : null;
  return {
    checks: { value: now.checks, before: before?.checks ?? null, change: before ? change(now.checks, before.checks) : null },
    passed: { value: now.passed, share: now.passedShare, before: before?.passedShare ?? null, change: before && before.checks ? Math.round((now.passedShare - before.passedShare) * 100) : null },
    time: { value: now.seconds, timed: now.timed, share: agentSeconds > 0 ? now.seconds / agentSeconds : null, before: before?.seconds ?? null, change: before ? change(now.seconds, before.seconds) : null },
    typical: { value: now.median, timed: now.timed, before: before?.median ?? null, change: before && before.timed && now.timed ? change(now.median, before.median) : null },
    runs: new Set(samples.map(sample => sample.runId)).size,
    projects: new Set(samples.map(sample => sample.project.key)).size,
  };
}

// The typical time of a check's samples over the last `days` days before
// `now`, against the same number of days before that.
export function slowdown(samples, now, days = SLOWER_WINDOW_DAYS) {
  const split = now - days * DAY_MS, start = split - days * DAY_MS;
  const timed = samples.filter(sample => sample.seconds !== null && sample.at <= now);
  const recent = summarize(timed.filter(sample => sample.at > split).map(sample => ({ seconds: sample.seconds })));
  const before = summarize(timed.filter(sample => sample.at > start && sample.at <= split).map(sample => ({ seconds: sample.seconds })));
  const enough = recent.count >= SLOWER_MIN_RUNS && before.count >= SLOWER_MIN_RUNS;
  const slower = enough && recent.median >= before.median * (1 + SLOWER_BY / 100);
  return { recent: recent.median, before: before.median, recentRuns: recent.count, beforeRuns: before.count, enough, slower, change: enough ? change(recent.median, before.median) : null };
}

const byCheck = samples => {
  const groups = new Map();
  for (const sample of samples) {
    const entry = groups.get(sample.key) || { key: sample.key, label: sample.label, project: sample.project, samples: [] };
    entry.samples.push(sample);
    groups.set(sample.key, entry);
  }
  return [...groups.values()];
};

// How long each check took: the checks with the most time spent first, each
// with its median and middle half, and its last 30 days against the 30
// before from `history` (every sample of that check, whatever the range).
export function checkRows(samples, history, now) {
  const groups = byCheck(samples).map(entry => {
    const times = summarize(entry.samples.map(sample => ({ seconds: sample.seconds })));
    const own = history.filter(sample => sample.key === entry.key);
    return { key: entry.key, label: entry.label, project: entry.project, count: entry.samples.length, timed: times.count,
      total: times.total, median: times.median, lower: times.lower, upper: times.upper,
      samples: entry.samples, trend: slowdown(own, now) };
  }).sort((a, b) => b.total - a.total || b.count - a.count || a.label.localeCompare(b.label));
  return { rows: groups.slice(0, CHECK_ROWS), more: Math.max(0, groups.length - CHECK_ROWS) };
}

// Checks whose last 30 days run at least SLOWER_BY percent longer than the 30
// before, the most slowed first.
export function slowerChecks(history, now) {
  return byCheck(history)
    .map(entry => ({ key: entry.key, label: entry.label, project: entry.project, ...slowdown(entry.samples, now) }))
    .filter(entry => entry.slower)
    .sort((a, b) => b.change - a.change || a.label.localeCompare(b.label));
}

// Where the time went: the checks that took the most, with bars measured
// against the first, and how the checks ended.
export function checkSpend(samples) {
  const groups = byCheck(samples).map(entry => ({ key: entry.key, label: entry.label, project: entry.project,
    seconds: entry.samples.reduce((sum, sample) => sum + (sample.seconds || 0), 0) }))
    .filter(entry => entry.seconds > 0).sort((a, b) => b.seconds - a.seconds);
  const top = groups[0]?.seconds || 1;
  const ended = ['pass', 'skip', 'fail'].map(status => ({ status, count: samples.filter(sample => sample.status === status).length }));
  const most = Math.max(1, ...ended.map(item => item.count));
  const runs = new Map();
  for (const sample of samples) if (sample.seconds) runs.set(sample.runId, (runs.get(sample.runId) || 0) + sample.seconds);
  return {
    total: samples.reduce((sum, sample) => sum + (sample.seconds || 0), 0),
    perRun: quantile([...runs.values()].sort((a, b) => a - b), 0.5),
    checks: groups.slice(0, TIME_ROWS).map(item => ({ ...item, share: item.seconds / top })),
    more: Math.max(0, groups.length - TIME_ROWS),
    ended: ended.map(item => ({ ...item, share: item.count / most })),
  };
}

// One check across the range: every timed sample, and the median of each slice.
export function checkHistory(samples, slices) {
  const timed = samples.filter(sample => sample.seconds !== null);
  return { points: timed, trend: slicedTimes(timed, slices, sample => sample.seconds) };
}

export const checkName = row => `${row.label} in ${row.project.label}`;
export const checkCount = count => plural(count, 'run');
