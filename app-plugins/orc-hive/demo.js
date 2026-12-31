// Made-up runs, for making and checking a world without waiting for real ones.
// They come as the run list and Hive's feed would send them, so everything
// after that is the real thing. No imports, so the showcase reads it as well.

// What a run is called, what it is for, where it is at, how many million tokens it has used and how many help.
const RUNS = `
Faster cold start | barrel | working | 31 | 3
Which map tiles should we use? | ferry | waiting | 6 | 1
Ferry timetable | ferry | working | 12 | 2
Search that forgives typos | lantern | reviewing | 44 | 2
Swallowed errors | barrel | ready | 27 | 0
Redraw the empty states | lantern | working | 4 | 1
Two-step sign-in | barrel | planning | 1 | 2
Invoices in the right currency | mill | working | 82 | 4
Move the jobs to a queue | mill | reviewing | 58 | 1
Offline maps | ferry | planned | 3 | 0
Dark mode for the reports | mill | done | 36 | 0
Export everything as CSV | lantern | merging | 19 | 0
Drop the old upload path | barrel | working | 9 | 0
Why is the nightly build slow? | mill | busy | 2 | 1
Keyboard shortcuts | lantern | resting | 15 | 0
Rename the settings pages | lantern | queued | 0 | 0
Photo thumbnails | ferry | working | 22 | 2
Upgrade the database driver | mill | failed | 7 | 0
Tidy the release notes | barrel | ready | 11 | 0
Spoken directions | ferry | planning | 2 | 1
Quieter notifications | lantern | working | 14 | 1
Cache the price rules | mill | working | 29 | 3
Refunds in one step | mill | waiting | 40 | 0
Check links before they ship | barrel | reviewing | 16 | 1
Weather on the crossing page | ferry | working | 5 | 0
Shorter welcome mail | lantern | paused | 1 | 0
Retry failed payments | mill | working | 63 | 2
Trim the bundle | barrel | working | 8 | 1
Boarding passes | ferry | planned | 4 | 0
Comments on a page | lantern | working | 33 | 2
Audit log | mill | ready | 26 | 0
One place for feature flags | barrel | working | 18 | 1
Harbour cameras | ferry | working | 10 | 1
Undo for deleted pages | lantern | reviewing | 21 | 2
Rate limits | mill | started | 6 | 0
Warn before a cable expires | ferry | working | 3 | 0
Better error pages | barrel | working | 12 | 1
Share a page by link | lantern | resting | 28 | 0
Gift vouchers | mill | planning | 1 | 1
Group bookings | ferry | working | 24 | 2
`.trim().split('\n').map(line => {
  const [name, project, at, millions, helpers] = line.split('|').map(part => part.trim());
  return { id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/-$/, ''), name, project, at, tokens: millions * 1e6, helpers: Number(helpers) };
});
/**
 * Three runs at every level a hall has, and three that are still a plan. A
 * world picks the kind of hall by lot (`kit.pick`), the lot comes from the id,
 * and these ids draw the first, the second and the third of three kinds.
 */
const HALLS = [
  ['Level 1', 1, 10, 8, 2], ['Level 2', 4, 11, 7, 5], ['Level 3', 15, 3, 7, 1], ['Level 4', 50, 7, 3, 5], ['Level 5', 90, 2, 1, 3], ['Plan', 1, 5, 1, 2],
].flatMap(([name, millions, ...lots]) => lots.map(lot => (
  { id: `${name.toLowerCase().replace(' ', '-')}-${lot}`, name, project: 'mill', at: name === 'Plan' ? 'planning' : 'busy', tokens: millions * 1e6, helpers: 0 })));

/** Which runs each scene has, how many of them, and whether time does something to them. */
const SCENES = {
  // One of everything a run can look like.
  states: { cast: ['planning', 'working', 'reviewing', 'waiting', 'ready', 'done', 'failed'].map(at => RUNS.find(run => run.at === at)) },
  halls: { cast: HALLS },
  empty: { size: 0 },
  quiet: { size: 4 },
  busy: { size: 20 },
  full: {},
  // Three of them are over the moment you look. The one that merged leaves something in Old Town.
  clearing: { size: 20, over: ['dark-mode-for-the-reports', 'faster-cold-start', 'ferry-timetable'] },
  // A day that goes by about thirty times too fast.
  day: { size: 14, lives: true },
  // A merge from each shore, with time for Sheila to greet each one.
  forge: {
    threads: 4,
    peers: [
      { owner: '2222222222222222', computer: 'Studio', appearance: { theme: 'bricks', mode: 'light' } },
      { owner: '3333333333333333', computer: 'Mini', appearance: { theme: 'jellyfish', mode: 'dark' } },
    ],
    cast: [
      { ...RUNS[2], id: '@3333333333333333:timetable', at: 'merging', mergeAt: 2 },
      { ...RUNS[4], id: '@2222222222222222:errors', at: 'merging', mergeAt: 10 },
      { ...RUNS[0], at: 'merging', mergeAt: 18 },
      { ...RUNS[3], at: 'merging', mergeAt: 26, ampThread: { url: 'https://ampcode.com/threads/T-demo-linked' } },
      { ...RUNS[1], id: '@2222222222222222:tiles' },
      { ...RUNS[5], id: '@3333333333333333:redraw' },
    ],
  },
  // Four runs of this computer, and Amp's island with a thread in every state.
  amp: { size: 4, threads: 6 },
  'amp-busy': { size: 12, threads: 11 },
  // As many as Hive shows of both.
  'amp-full': { threads: 18 },
};
// What a thread of Amp is called, how it stands, how many messages it has and what it says.
const THREADS = `
Rename the staging buckets | working | 34 | Checking who still writes to the old names
Why is the nightly export slow? | waiting | 12 | Should I split the export into four parts?
Sign in with a security key | ready | 61 | Both sign-in pages accept a security key now
Tidy the release notes | replied | 6 | The notes read the same way from top to bottom
Publish the staging dashboard | deploying | 120 | Deploying the dashboard to staging
Retry interrupted exports | error | 18 |
Compare the two search engines | working | 9 | Timing both on last week's queries
Plan the move to the new map tiles | working | 22 | Reading how the ferry pages draw their maps
Translate the welcome mail | merging | 47 | Merging the Dutch and the French mail
Explain the ferry prices | replied | 4 | Three rules decide what a crossing costs
Warn before a password is reused | waiting | 26 | Which list of leaked passwords may I use?
Lighter icons for the timetable | working | 71 | Drawing the last four icons again
Clean up the old upload path | stopped | 3 |
Find the slowest page | working | 15 | Opening each page ten times
Shorter links in the invoices | ready | 52 | Every link fits on one line
Test the backup of the price list | working | 95 | Putting last night's backup on staging
Sort the photos by crossing | idle | 11 |
Count the boats in each harbour | working | 40 | Counting from the camera pictures of May
`.trim().split('\n').map(line => line.split('|').map(part => part.trim()));
const EARLIER = ['Smaller avatars', 'Sort by last opened', 'Tide tables', 'Safer deletes', 'Print the invoice', 'Fix the flaky sign-in test', 'Faster page search'];
const HELPERS = [
  ['Read the queue code', 'Explore', 'claude-haiku-5-5', 'read'], ['Find every caller', 'Explore', 'claude-haiku-5-5', 'search'],
  ['Write the tests', 'worker', 'gpt-6-astra', 'edit'], ['Compare both designs', 'critic', 'claude-sonnet-5-5', 'think'], ['Measure it again', 'worker', 'gpt-6-astra', 'command'],
];
const MODELS = ['claude-opus-5-6', 'claude-opus-5-6', 'gpt-6-astra', 'claude-sonnet-5-5'];
const DOING = ['edit', 'command', 'think', 'read', 'search'];
const ASKS = ['Two designs work. Which one should I build?', 'This needs an API key. Can you add it?', 'Is it fine to drop support for the old format?'];

const awake = { sessionBackend: 'headless', sessionAlive: true, sessionActivity: 'running' };
const PLAN = { route: 'planning-session' };
/** What the run list says about a run that is at each of these. */
const AT = {
  queued: { status: 'running', focusQueue: { paused: true } },
  planning: { ...PLAN, status: 'running', ...awake },
  planned: { ...PLAN, status: 'awaiting-gate', planning: { state: 'complete' } },
  started: { ...PLAN, status: 'awaiting-gate', planning: { state: 'complete' }, relationshipChildren: [{ state: 'launched', childRunId: 'elsewhere' }] },
  busy: { status: 'running', phase: 'build', ...awake },
  working: { status: 'running', phase: 'build', branch: 'feat/it', ...awake },
  reviewing: { lifecycleVersion: 4, status: 'awaiting-gate', phase: 'ship', branch: 'feat/it' },
  waiting: { status: 'escalated', branch: 'feat/it' },
  resting: { status: 'running', branch: 'feat/it', sessionBackend: 'headless', sessionActivity: 'idle' },
  paused: { status: 'running', runPause: 'manual', branch: 'feat/it' },
  ready: { lifecycleVersion: 4, status: 'awaiting-gate', phase: 'ship', branch: 'feat/it' },
  merging: { status: 'merging', branch: 'feat/it' },
  done: { status: 'merged', branch: 'feat/it' },
  failed: { route: 'external', externalRun: { status: 'failed' } },
};
/** How many seconds a run stays at each in the day that goes by too fast, and what comes after. Twice in the list is twice as likely. */
const LIFE = {
  queued: [9, 'working', 'planning'], planning: [24, 'planned', 'planned', 'waiting'], planned: [14, 'working'], started: [30, 'over'],
  busy: [30, 'over'], working: [55, 'reviewing', 'reviewing', 'reviewing', 'ready', 'waiting', 'resting'], reviewing: [32, 'ready', 'ready', 'working'],
  waiting: [30, 'working'], resting: [26, 'working', 'over'], paused: [24, 'working'], ready: [18, 'merging'], merging: [9, 'done'], done: [26, 'over'], failed: [30, 'over'],
};
const AWAKE = new Set(['planning', 'busy', 'working', 'reviewing']);

/** The same dice every time, so a picture taken twice is the same picture. */
function dice(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {string} [scene] one of SCENES
 * @returns {{ pass: (seconds: number) => void, read: (now?: number) => { runs: any[], feed: any } }} `pass` lets time go by
 */
export function demo(scene = 'busy') {
  const { cast = RUNS, size = cast.length, over = [], lives = false, threads = 0, peers = [] } = SCENES[scene] ?? SCENES.busy;
  const roll = dice(7);
  const pick = list => list[Math.floor(roll() * list.length)];
  const here = new Map();
  const merged = EARLIER.map((name, i) => ({ id: `earlier-${i}`, name, ago: (EARLIER.length - i) * 2100 }));
  let next = 0;
  let count = 0;
  let spent = 214;
  let elapsed = 0;

  const enter = (run, at) => {
    run.at = at;
    run.left = LIFE[at][0] * (0.6 + roll() * 0.8);
    run.doing = pick(DOING);
    if (at === 'done') merged.push({ id: run.id, name: run.name, ago: here.has(run.id) ? 0 : 40 });
  };
  const start = at => {
    const known = cast[next++ % cast.length];
    const run = { ...known, id: next > cast.length ? `${known.id}-${++count}` : known.id, model: pick(MODELS), crew: [], seed: roll() };
    for (let i = 0; i < known.helpers; i++) help(run);
    enter(run, at ?? known.at);
    if (at) run.tokens = 4e5;
    here.set(run.id, run);
  };
  const help = run => {
    const [name, role, model, doing] = HELPERS[(run.crew.length + run.name.length) % HELPERS.length];
    run.crew.push({ id: `helper-${run.crew.length}`, name, role, model, doing, works: run.crew.length === 0 || roll() < 0.75 });
  };
  while (here.size < size) start();

  return {
    pass(seconds) {
      for (const id of over) here.delete(id);
      for (const entry of merged) entry.ago += seconds;
      if (scene === 'forge') {
        elapsed += seconds;
        for (const run of here.values()) if (run.at === 'merging' && run.mergeAt <= elapsed) enter(run, 'done');
      }
      if (!lives) return;
      for (const run of here.values()) {
        if (AWAKE.has(run.at)) {
          const used = seconds * (9e4 + run.crew.length * 7e4) * (0.6 + roll());
          run.tokens += used;
          spent += used * 2.1e-6;
          if (run.at === 'working' && run.crew.length < 5 && roll() < seconds / 40) help(run);
        }
        run.left -= seconds;
        if (run.left > 0) continue;
        const to = pick(LIFE[run.at].slice(1));
        if (to === 'over') here.delete(run.id);
        else enter(run, to);
      }
      if (here.size < size && roll() < seconds / 7) start(pick(['planning', 'working', 'queued']));
    },
    read(now = Date.now()) {
      const seconds = now / 1000;
      const runs = [];
      const feed = { settled: [], crews: {}, unknown: 0, used: {}, usage: usage(seconds, spent, [...here.values()]), merged: [] };
      for (const { id, name, ago } of merged) feed.merged.push({ id, name, at: seconds - ago });
      for (const run of here.values()) {
        const row = (id, meta) => ({ id, mtime: seconds - 60, files: [], meta: { title: run.name, mainRepoPath: `/home/orc/${run.project}`, launchedAt: new Date(now - run.name.length * 6e5).toISOString(), ...meta } });
        runs.push(row(run.id, {
          ...AT[run.at],
          ...(run.ampThread && { ampThread: run.ampThread }),
          ...(run.at === 'waiting' && { escalation: { reason: ASKS[run.name.length % ASKS.length] } }),
          ...(run.at === 'done' && { mergedAt: new Date(now - merged.find(({ id }) => id === run.id).ago * 1000).toISOString() }),
        }));
        const works = AWAKE.has(run.at);
        feed.crews[run.id] = { model: run.model, effort: 'high', doing: works ? run.doing : null,
          helpers: run.crew.map(({ works: busy, ...helper }) => ({ ...helper, working: works && run.at !== 'reviewing' && busy })) };
        if (run.at === 'reviewing') {
          const review = `${run.id}-review`;
          runs.push(row(review, { route: 'local-review', parentRunId: run.id, status: 'running', ...awake }));
          feed.crews[review] = { model: 'gpt-6-astra', effort: 'high', doing: 'read', helpers: [] };
        }
        if (run.tokens) feed.used[run.id] = { tokens: Math.round(run.tokens), cost: run.tokens * 1.7e-6 };
      }
      if (!threads) return { runs, feed };
      return {
        runs, feed, computers: [{ computer: 'Air', usage: feed.usage }, ...peers, { owner: 'amp', computer: 'Amp' }],
        threads: THREADS.slice(0, threads).map(([title, state, messages, says], i) => ({
          id: `T-demo-${i}`, url: `https://ampcode.com/threads/T-demo-${i}`, title, state, messages: Number(messages), place: 'Amp orb', news: says,
          startedAt: new Date(now - messages * 6e4).toISOString(), updatedAt: new Date(now - i * 9e4).toISOString(),
          ...(state === 'waiting' && { attention: { id: `ask-${i}`, question: says, canReply: true } }),
          ...(state === 'ready' && { done: { commits: 3, tests: 24, checks: 2 } }),
        })),
      };
    },
  };
}

/** Six hours of numbers that rise and fall the way a working day does. */
function usage(now, spent, runs) {
  const points = Array.from({ length: 72 }, (_, i) => (
    Math.max(0.08, 0.5 + 0.28 * Math.sin(i / 7.3) + 0.16 * Math.sin(i / 2.1 + 1) + 0.09 * Math.sin(i * 1.7) + i / 190)));
  const total = points.reduce((sum, point) => sum + point, 0);
  const busy = runs.filter(({ at }) => AWAKE.has(at)).length;
  const rate = runs.length ? Math.round(61000 * busy + 12000) : 0;
  let cost = spent * 0.32;
  const midnight = new Date(now * 1000).setHours(0, 0, 0, 0) / 1000;
  return {
    since: midnight, whole: true, from: now - 6 * 3600, tokens: Math.round(spent * 6.1e5), cost: spent,
    models: { 'claude-opus-5-6': spent * 3.3e5, 'gpt-6-astra': spent * 1.6e5, 'claude-sonnet-5-5': spent * 7e4, 'claude-haiku-5-5': spent * 5e4 },
    rate, rates: points.map(point => Math.round((point / points.at(-1)) * rate)),
    costs: points.map(point => { cost += (point / total) * spent * 0.68; return Math.round(cost * 100) / 100; }),
  };
}
