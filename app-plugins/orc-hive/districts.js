// Orc's runs as Townlet's places. Every run that is under way is a district of
// its own, and whoever works on it is its crew. No DOM, so tests load it as it is.
import {
  isLocalReviewRun, isMerged, isOrchestrationWorker, isPlanningRun, modelLabel, pairedBuildOf, RUN_WORK_LABELS, runState,
} from '/js/run-presentation.js';
import { costTokens } from '/js/waterfall-model.js';

const QUIET = { shows: ['hall'], crew: 'rest', color: 'clearing', urgency: 0 };

/** What each state is called and what stands on its plot. The rest comes from Townlet's own rule of that name, or from the one it is like. */
export const RULES = {
  // A stuck run brings a storm over its computer's island, and the island's name says how many there are.
  waiting: { label: 'Needs you', storm: count => `${count} ${count === 1 ? 'needs' : 'need'} you` },
  ready: { label: 'Ready to ship' },
  planned: { like: 'ready', label: 'Plan ready' },
  reviewed: { like: 'ready', label: 'Review ready' },
  merging: { like: 'ready', label: 'Merging', shows: ['hall', 'works'], crew: 'build' },
  // Only a thread of Amp says that it deploys, or that someone stopped it.
  deploying: { like: 'ready', label: 'Deploying', shows: ['hall', 'works'], crew: 'build' },
  reviewing: { label: 'In review' },
  working: { label: 'Building' },
  // At work on something other than a branch, such as an answer.
  busy: { like: 'working', label: 'Working', shows: ['hall'], crew: 'inspect' },
  planning: { label: 'Planning' },
  // The middle of town counts these, and is about today.
  done: { label: 'Merged today' },
  finished: { like: 'done', label: 'Done', keeps: false },
  failed: { label: 'Failed', storm: count => `${count} failed` },
  started: { like: 'working', label: 'Started', ...QUIET },
  resting: { like: 'working', label: 'Your turn', ...QUIET },
  queued: { like: 'planning', label: 'Queued', ...QUIET, shows: ['site'] },
  paused: { like: 'working', label: 'Paused', ...QUIET },
  stopped: { like: 'working', label: 'Stopped', ...QUIET },
  gone: { label: 'Clearing the site' },
};
const ORDER = Object.keys(RULES);

/** A run that is over stays this long before the clearing crew comes, in milliseconds. */
const LINGERS = 15 * 60000;
/** A hall gets its next floor when its run has used this many tokens. */
const FLOORS = [2e6, 8e6, 25e6, 75e6];
/** This many of a crew have a home of their own. */
const HOMES = 6;

const midnight = now => new Date(now).setHours(0, 0, 0, 0);

// Orc's owner-qualified links double as plot IDs. Qualify relationships too:
// a review, worker or plan can only belong to a run on its own computer.
export function together(here, others) {
  if (!others.length) return here;
  const runs = [];
  // Hive syncs the usage history between computers. Count that history once,
  // but take each run's crew, spending and merge from its own computer.
  const feed = { usage: here.feed.usage, crews: {}, used: {}, settled: [], merged: [] };
  const computers = [];
  for (const { owner, target, computer, appearance, runs: rows, feed: data } of [here, ...others]) {
    // A linked computer with no runs still has a place on the map.
    computers.push({ owner, target, computer, appearance, usage: data.localUsage });
    const key = id => owner ? `@${owner}:${id}` : id;
    for (const row of rows) {
      const meta = { ...row.meta };
      for (const field of ['parentRunId', 'planRunId', 'planBuildRunId']) {
        if (meta[field]) meta[field] = key(meta[field]);
      }
      const worker = meta.orchestrationWorker;
      if (worker?.parentRunId) meta.orchestrationWorker = { ...worker, parentRunId: key(worker.parentRunId) };
      const id = key(row.id);
      runs.push({ ...row, id, meta, computer });
      if (data.crews?.[row.id]) feed.crews[id] = data.crews[row.id];
      if (data.used?.[row.id]) feed.used[id] = data.used[row.id];
    }
    for (const id of data.settled || []) feed.settled.push(key(id));
    for (const merge of data.merged || []) feed.merged.push({ ...merge, id: key(merge.id) });
  }
  return { runs, feed, computers };
}

/**
 * Every run that merged today, oldest first. The feed looks once a minute and
 * the run list knows at once, so this goes by both.
 * @param {any[]} runs @param {{ id: string, name: string, at: number }[]} merged from the feed, `at` in seconds
 */
export function mergedToday(runs, merged = [], now = Date.now()) {
  const byId = new Map(merged.map(run => [run.id, run]));
  for (const { id, meta } of runs) if (isMerged(meta) && meta.mergedAt) byId.set(id, { id, name: nameOf(id, meta), at: Date.parse(meta.mergedAt) / 1000 });
  return [...byId.values()].filter(({ at }) => at * 1000 >= midnight(now)).sort((a, b) => a.at - b.at);
}
const nameOf = (id, meta) => meta.title || meta.sourceRef || id;

/** What a run looks like, or null when it is not in town. @param {any} run @param {any[]} reviews @param {boolean} settled */
function stateOf({ meta, files, mtime }, reviews, settled, now) {
  const state = runState(meta, files, now);
  const name = (() => {
    switch (state.key) {
      case 'working':
        if (state.merging) return 'merging';
        if (isLocalReviewRun(meta)) return 'reviewing';
        if (isPlanningRun(meta)) return 'planning';
        return meta.branch ? 'working' : 'busy';
      case 'blocked': return state.label === 'Failed' ? 'failed' : 'waiting';
      case 'ready': return isPlanningRun(meta) ? 'planned' : isLocalReviewRun(meta) ? 'reviewed' : 'ready';
      case 'done': return isMerged(meta) && Date.parse(meta.mergedAt) >= midnight(now) ? 'done' : 'finished';
      case 'idle': return 'resting';
      case 'started': case 'queued': case 'paused': return state.key;
      default: return null;
    }
  })();
  if (!name || (settled && state.key !== 'working')) return null;
  if (state.key === 'done' && now - (Date.parse(meta.mergedAt) || mtime * 1000) > LINGERS) return null;
  if (name !== 'waiting' && name !== 'failed' && reviews.some(review => runState(review.meta, review.files, now).key === 'working')) return { name: 'reviewing', state };
  return { name, state };
}

export const capital = text => text && text[0].toUpperCase() + text.slice(1);
export const clockOf = at => at && new Date(at).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const member = ({ id, name, role, model, working }, as = role) => ({
  id, name: name || capital(role) || 'Helper', role: as || undefined, state: working ? 'working' : 'resting', note: modelLabel(model) || undefined,
});

/** Whoever works on a run: its own agent, its helpers, and the runs that review it. */
function crewOf(run, state, reviews, crews, now) {
  const of = ({ id, meta }) => crews[id] ?? { model: meta.orchestratorModel ?? meta.model ?? meta.launchModel, helpers: [] };
  const own = of(run);
  const lead = {
    id: 'lead', name: modelLabel(own.model) || 'Agent', role: isLocalReviewRun(run.meta) ? 'reviewer' : 'lead',
    state: state.key === 'working' ? 'working' : 'resting',
  };
  const reviewers = reviews.flatMap(review => {
    const crew = of(review);
    const working = runState(review.meta, review.files, now).key === 'working';
    return working ? [member({ id: review.id, name: 'Reviewer', model: crew.model, working }, 'reviewer'),
      ...crew.helpers.filter(helper => helper.working).map(helper => member({ ...helper, id: `${review.id}/${helper.id}` }, 'reviewer'))] : [];
  });
  return [lead, ...own.helpers.map(helper => member(helper)), ...reviewers];
}

/**
 * Gives everyone a home and lets them keep it. Whoever is at work gets one first.
 * The ones who finished stay for as long as nobody needs theirs.
 * @template {{ id: string, state: string }} T
 * @param {string[]} before who lived where @param {T[]} crew @returns {T[]}
 */
export function seat(before, crew) {
  const byId = new Map(crew.map(one => [one.id, one]));
  const homes = before.map(id => byId.get(id));
  const seated = new Set(before);
  for (const one of crew) {
    if (seated.has(one.id)) continue;
    let free = homes.findIndex(old => !old);
    if (free < 0 && homes.length < HOMES) free = homes.length;
    if (one.state !== 'working' && free < 0) continue;
    if (free < 0) free = homes.findIndex(old => old.state !== 'working' && old.id !== 'lead');
    homes[free < 0 ? homes.length : free] = one;
  }
  return homes.filter(Boolean);
}

/**
 * The districts of a town.
 * @param {any[]} runs rows of GET /api/runs
 * @param {any} feed what GET /api/orc-hive/feed says about them
 * @param {{ now?: number, homes?: Map<string, string[]>, money?: (dollars: number) => string }} [town] `homes` remembers who lives where from one call to the next
 * @returns {any[]} places for Townlet, the most urgent first
 */
export function districts(runs, { settled = [], crews = {}, used = {} }, { now = Date.now(), homes = new Map(), money = dollars => `$${dollars.toFixed(2)}` } = {}) {
  const ids = new Set(runs.map(({ id }) => id));
  const under = new Map();
  const places = [];
  for (const run of runs) {
    const { meta } = run;
    const parent = isOrchestrationWorker(meta) ? meta.orchestrationWorker?.parentRunId : isLocalReviewRun(meta) ? meta.parentRunId : null;
    if (parent && ids.has(parent)) under.set(parent, [...(under.get(parent) ?? []), run]);
    // A plan and the build that came of it are one run to look at.
    else if (!isOrchestrationWorker(meta) && !pairedBuildOf(run, runs)) places.push(run);
  }
  const shown = places.flatMap(run => {
    const { id, meta } = run;
    const children = under.get(id) ?? [];
    const reviews = children.filter(child => isLocalReviewRun(child.meta));
    const found = stateOf(run, reviews, settled.includes(id), now);
    if (!found) return [];
    const { name, state } = found;
    const crew = seat(homes.get(id) ?? [], crewOf(run, state, reviews, crews, now));
    homes.set(id, crew.map(one => one.id));
    const total = key => [run, ...children].reduce((sum, { id }) => sum + (used[id]?.[key] ?? 0), 0);
    const [tokens, cost] = [total('tokens'), total('cost')];
    const lead = crew.find(one => one.id === 'lead');
    const doing = state.key === 'working' && RUN_WORK_LABELS[crews[id]?.doing];
    const note = capital(doing || (['working', 'started'].includes(state.key) ? state.detail : state.want || state.detail)) || '';
    return [{
      id, state: name, crew,
      name: nameOf(id, meta),
      progress: tokens ? FLOORS.filter(floor => tokens >= floor).length / FLOORS.length : null,
      // What is ready or done says so already.
      note: ['ready', 'done'].includes(state.key) || note === RULES[name].label ? '' : note,
      link: `/#${id}`,
      facts: Object.fromEntries(Object.entries({
        Computer: run.computer,
        Project: meta.mainRepoPath?.split('/').pop(), Started: clockOf(meta.launchedAt), Model: lead.name, Effort: capital(crews[id]?.effort),
        Tokens: tokens && costTokens(tokens), Cost: cost && money(cost),
      }).filter(([, value]) => value)),
    }];
  });
  for (const id of homes.keys()) if (!shown.some(place => place.id === id)) homes.delete(id);
  return shown.sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
}
