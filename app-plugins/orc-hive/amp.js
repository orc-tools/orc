// The threads of Amp that Orc did not start, as Townlet's places. Amp has an
// island of its own beside the computers. No DOM, so tests load it as it is.
import { capital, clockOf, RULES } from './districts.js';

/** Who owns the island, where a linked computer has its ID. */
export const AMP = 'amp';

/** What each state of the list is called here. */
const LOOKS = {
  working: 'busy', merging: 'merging', deploying: 'deploying', waiting: 'waiting', approval: 'waiting', ready: 'ready',
  replied: 'resting', idle: 'resting', stopped: 'stopped', error: 'failed',
};
const RUNNING = new Set(['working', 'merging', 'deploying']);
/** Whoever has one of these can wait, so it goes after a day. The sidebar keeps it. */
const RESTS = new Set(['resting', 'stopped', 'failed']);
const DAY = 86_400_000;
/** As many as the largest cloud has berths. With more nobody could read a name. */
const MOST = 18;
/** A craft is one size larger from each of these numbers of messages on. */
const MESSAGES = [8, 20, 45, 90];

/** Puts Amp's island on the map. Without it a computer on its own has none. @param {any} orc what together() made @param {{ threads: any[] } | null} amp */
export function withAmp(orc, amp) {
  if (!amp) return orc;
  const computers = orc.computers ?? [{ computer: orc.computer || 'This computer', appearance: orc.appearance, usage: orc.feed.localUsage }];
  return { ...orc, ...amp, computers: [...computers, { owner: AMP, computer: 'Amp' }] };
}

/**
 * @param {any[]} threads rows of GET /api/amp-threads
 * @param {any[]} runs every run that Hive knows. A thread that belongs to one is told by that run
 * @param {{ now?: number, homes?: Map<string, string[]> }} [town]
 * @returns {any[]} places for Townlet
 */
export function ampRuns(threads, runs, { now = Date.now(), homes = new Map() } = {}) {
  const told = new Set(runs.map(({ meta }) => meta.threadLink?.url || (!['cancelled', 'failed'].includes(meta.status) && meta.ampThread?.url)));
  const order = Object.keys(RULES);
  const age = ({ updatedAt }) => now - (Date.parse(updatedAt) || 0);
  return threads
    .map(thread => ({ ...thread, look: LOOKS[thread.state] ?? 'resting' }))
    .filter(thread => !told.has(thread.url) && !(RESTS.has(thread.look) && age(thread) > DAY))
    .sort((a, b) => order.indexOf(a.look) - order.indexOf(b.look) || age(a) - age(b))
    .slice(0, MOST)
    .map(({ look, ...thread }) => {
      const id = `@${AMP}:${thread.id}`;
      homes.set(id, ['lead']);
      const project = thread.project?.split('/').filter(Boolean).pop();
      return {
        id, state: look, name: thread.title,
        crew: [{ id: 'lead', name: 'Amp', role: 'lead', state: RUNNING.has(thread.state) ? 'working' : 'resting' }],
        progress: thread.messages ? MESSAGES.filter(count => thread.messages >= count).length / MESSAGES.length : null,
        note: thread.state === 'approval' ? 'Approval required in Amp' : capital(thread.attention?.question || thread.news) || '',
        link: `/#amp-thread/${encodeURIComponent(thread.id)}`,
        facts: Object.fromEntries(Object.entries({
          Project: project, Place: thread.place !== project && thread.place, Started: clockOf(thread.startedAt), Messages: thread.messages,
          Commits: thread.done?.commits, Tests: thread.done?.tests,
          // An old question can have its answer by now.
          Checked: thread.stale && clockOf(thread.observedAt / 1000),
        }).filter(([, value]) => value)),
      };
    });
}
