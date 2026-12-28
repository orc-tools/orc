// What the Evals page draws, as markup. Each function takes what the routes in
// backend.py return and hands back HTML; frontend.js owns the state and events.
import { esc as escapeText, relativeStamp, stampInSentence } from '/js/core.js';
import { evalsPodiumHtml, modelMarkHtml, ORDINALS, shortNames } from '/js/evals-podium.js';
import { compactAge, EVALS_ICON, projectIconHtml } from '/js/filters.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';

export const esc = value => escapeText(String(value ?? ''));
const svg = (body, size = 16) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  chat: svg('<path d="M5 5.500h14v10H10l-4 3.500v-3.500H5z"/>'),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V6a2 2 0 0 1 2-2h9v1"/>'),
  run: svg('<path d="M14 5h5v5M19 5l-8 8M11 6H6a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-5"/>'),
  again: svg('<path d="M20 12a8 8 0 1 1-2.400-5.700L20 8.500M20 4v4.500h-4.500"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  compose: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/></svg>',
  filter: '<svg slot="trigger" width="15" height="15" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M228.77,50.34A13.8,13.8,0,0,0,216,42H40A14,14,0,0,0,29.67,65.42l.06.07L98,138.38V216a14,14,0,0,0,21.77,11.64l32-21.33A14,14,0,0,0,158,194.66V138.38l68.33-73A13.82,13.82,0,0,0,228.77,50.34Zm-11.26,6.94L147.62,131.9A6,6,0,0,0,146,136v58.66a2,2,0,0,1-.89,1.67l-32,21.33A2,2,0,0,1,110,216V136a6,6,0,0,0-1.62-4.1L38.53,57.32A2,2,0,0,1,40,54H216a1.9,1.9,0,0,1,1.83,1.19A1.86,1.86,0,0,1,217.51,57.28Z"/></svg>',
  hide: svg('<path d="M4 4l16 16M9.900 9.900a3 3 0 0 0 4.200 4.200M6.500 6.700C4.200 8.200 3 12 3 12s3 6 9 6c1.600 0 3-.4 4.200-1M10 6.200c.6-.1 1.300-.2 2-.2 6 0 9 6 9 6s-.7 1.500-2.200 3"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  undo: svg('<path d="M9 7 5 11l4 4M5 11h9a5 5 0 0 1 0 10h-3"/>', 13),
  send: svg('<path d="M12 19V5M6 11l6-6 6 6"/>'),
  tick: svg('<path d="M5 12.500l4.500 4.500L19 7.500"/>', 14),
  cross: svg('<path d="M7 7l10 10M17 7L7 17"/>', 14),
  care: svg('<path d="M12 4 3 19.500h18zM12 10v4.500M12 17.200v.1"/>'),
  back: svg('<path d="M15 6l-6 6 6 6"/>', 14),
  arrow: svg('<path d="M5 12h14M13 6l6 6-6 6"/>', 14),
};
const STATES = { running: 'Still running', judging: 'Being judged', measuring: 'Being measured' };
const KINDS = { gif: 'GIF', video: 'Video', page: 'Page' };
export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
export const named = items => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(items);
const lower = text => text.replace(/^./, first => first.toLowerCase());
const when = stamp => new Date(stamp);
// Text a model wrote: its formatting drawn, its HTML and pictures left as words.
const prose = text => outsideMarkdownHtml(String(text || ''), { newTab: true }) ?? `<p>${esc(text)}</p>`;

export const winnerOf = row => row.candidates.find(item => item.index === row.winner) || null;
const scored = row => row.candidates.filter(item => item.score);

export function placeHtml(place) {
  if (!place) return '';
  if (place > 3) return `<span class="ev-nth">${place}<span class="sr-only">th</span></span>`;
  return `<span class="ev-medal is-${place}"><svg viewBox="0 0 28 32" aria-hidden="true"><path class="ev-ribbon" d="M7 1h6l3 11-5 2zM21 1h-6l-3 11 5 2z"/><circle class="ev-disc" cx="14" cy="20" r="10.500"/><circle class="ev-rim" cx="14" cy="20" r="7.500"/><text x="14" y="24.300" text-anchor="middle">${place}</text></svg><span class="sr-only">${ORDINALS[place]}</span></span>`;
}

export const setupHtml = item => `<span class="ev-setup">${modelMarkHtml(item)}<span class="ev-name">${esc(item.label)}</span></span>`;
// A setup in two lines where there is little room: its model, then how it ran and any other facts.
function stackHtml(item, facts = []) {
  const [model, ...how] = item.label.split(' · ');
  return `<span class="ev-setup is-stacked">${modelMarkHtml(item)}<span class="ev-name">${esc(model)}</span><span class="ev-dim">${esc([...how, ...facts].filter(Boolean).join(' · '))}</span></span>`;
}
const scoreHtml = item => (item.score ? `<span class="ev-score"><b>${esc(item.score.text)}</b> of ${item.score.of}</span>` : '');

// How an eval came out, in one line.
export function outcome(row) {
  if (row.state !== 'done') return STATES[row.state];
  const winner = winnerOf(row);
  if (winner) return `${winner.label} won`;
  return scored(row).length ? 'No clear winner' : 'Not scored';
}

// ---------- The straight list ----------

export const LIST_FILTERS = [
  ['all', 'All'],
  ['running', 'In progress'],
  ['benchmarks', 'Benchmarks'],
  ['projects', 'Projects'],
  ['winner', 'Has winner'],
];
export const LIST_GROUPS = [
  ['none', 'None'],
  ['project', 'Project'],
];
export const LIST_SORTS = [
  ['newest', 'Newest'],
  ['oldest', 'Oldest'],
];

const listRadioHtml = (attr, value, selected, label) =>
  `<button type="button" role="menuitemradio" aria-checked="${selected === value}" data-ev-list-${attr}="${value}">${label}</button>`;

export function filterMenuHtml({ filter = 'all', groupBy = 'none', sortBy = 'newest' } = {}) {
  return '<div class="menu-label" id="evals-filter-label">Filter</div>'
    + '<div role="group" aria-labelledby="evals-filter-label">'
    + LIST_FILTERS.map(([value, label]) => listRadioHtml('filter', value, filter, label)).join('')
    + '</div>'
    + '<div class="menu-sep"></div>'
    + '<div class="menu-label" id="evals-groupby-label">Group by</div>'
    + '<div role="group" aria-labelledby="evals-groupby-label">'
    + LIST_GROUPS.map(([value, label]) => listRadioHtml('group', value, groupBy, label)).join('')
    + '</div>'
    + '<div class="menu-sep"></div>'
    + '<div class="menu-label" id="evals-sortby-label">Sort by</div>'
    + '<div role="group" aria-labelledby="evals-sortby-label">'
    + LIST_SORTS.map(([value, label]) => listRadioHtml('sort', value, sortBy, label)).join('')
    + '</div>';
}

function matchesListFilter(row, filter) {
  if (filter === 'running') return row.state !== 'done';
  if (filter === 'benchmarks') return Boolean(row.benchmark);
  if (filter === 'projects') return !row.benchmark;
  if (filter === 'winner') return row.state === 'done' && Boolean(winnerOf(row));
  return true;
}

function listRowHtml(row, current, grouped) {
  const winner = row.state === 'done' && winnerOf(row);
  const where = grouped ? '' : `<span class="ev-row-where">${row.benchmark ? `<span class="ev-row-bench">${EVALS_ICON}</span>Benchmark` : `${projectIconHtml(row.projectPath, row.project)}<span class="ev-cut">${esc(row.project)}</span>`}</span>`;
  return `<li><a class="ev-row" href="#evals/${encodeURIComponent(row.id)}"${row.id === current ? ' aria-current="page"' : ''}>
      ${where}
      <span class="ev-row-title ev-cut">${esc(row.title)}</span>
      <span class="ev-row-out"><span class="ev-cut${row.state === 'done' ? '' : ' is-now'}">${esc(outcome(row))}</span><span class="ev-row-end">${compactAge(when(row.startedAt))}${winner ? modelMarkHtml(winner) : ''}</span></span>
    </a></li>`;
}

export function listHtml(rows, current, query, { filter = 'all', groupBy = 'none', sortBy = 'newest' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = rows.filter(row => {
    if (!matchesListFilter(row, filter)) return false;
    const text = [row.title, row.project, ...row.candidates.map(item => item.label)].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
  if (!found.length) return `<li class="ev-none">${rows.length ? 'No eval matches.' : 'No evals yet.'}</li>`;
  const stamp = row => Date.parse(row.startedAt || '') || 0;
  const sorted = [...found].sort((a, b) => (sortBy === 'oldest' ? stamp(a) - stamp(b) : stamp(b) - stamp(a)));
  if (groupBy !== 'project') return sorted.map(row => listRowHtml(row, current, false)).join('');
  const groups = new Map();
  for (const row of sorted) {
    const key = row.benchmark ? '__benchmark__' : (row.projectPath || row.project || 'Other');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups.values()].map(group => {
    const first = group[0];
    const head = first.benchmark
      ? `<span class="ev-row-bench">${EVALS_ICON}</span><span class="ev-cut">Benchmark</span>`
      : `${projectIconHtml(first.projectPath, first.project)}<span class="ev-cut">${esc(first.project)}</span>`;
    return `<li class="ev-side-group"><div class="ev-side-group-head">${head}<span class="ev-side-group-count">${group.length}</span></div><ol class="ev-side-group-rows">${group.map(row => listRowHtml(row, current, true)).join('')}</ol></li>`;
  }).join('');
}

// ---------- What a candidate made ----------

// Every tile opens what it shows larger: a picture in Orc's viewer at `zoom`,
// a page or a clip in a dialog of its own.
function frameHtml(media, { src = media.src, label, zoom = '', made = '' }) {
  const badge = KINDS[media.kind] ? `<span class="ev-kind">${KINDS[media.kind]}</span>` : '';
  if (media.kind === 'video') {
    return `<button type="button" class="ev-frame is-clip" data-ev-open="${esc(made)}" aria-label="Play ${esc(label)}"><video src="${esc(src)}" muted loop playsinline preload="metadata" tabindex="-1" aria-hidden="true"></video>${badge}</button>`;
  }
  if (media.kind === 'page') {
    return `<button type="button" class="ev-frame is-page" data-ev-open="${esc(made)}" aria-label="Open ${esc(label)}"><iframe src="${esc(src)}" sandbox="allow-scripts" scrolling="no" loading="lazy" tabindex="-1" title="${esc(label)}"></iframe>${badge}</button>`;
  }
  return `<button type="button" class="ev-frame" data-ev-zoom="${esc(zoom)}" aria-label="Look closer at ${esc(label)}"><img src="${esc(src)}" alt="${esc(label)}" loading="lazy" decoding="async">${badge}</button>`;
}

// What a tile's button opens, kept by name while the page it is on is shown.
export class Opens {
  constructor() { this.pictures = new Map(); this.made = new Map(); }

  // One picture among the others it can be compared with.
  picture(group, media, src, label) {
    if (!['picture', 'gif'].includes(media.kind)) return '';
    if (!this.pictures.has(group)) this.pictures.set(group, []);
    const items = this.pictures.get(group);
    items.push({ src, alt: `${label}: ${media.name}`, label, set: 0 });
    return `${group}|${items.length - 1}`;
  }

  larger(media, label) {
    if (!['page', 'video'].includes(media.kind)) return '';
    this.made.set(media.src, { ...media, label });
    return media.src;
  }
}

function mediaHtml(opens, group, media, who, src = media.src) {
  const label = who ? `${who}: ${media.name}` : media.name;
  return frameHtml(media, { src, label, zoom: opens.picture(group, media, src, who || media.name), made: opens.larger(media, label) });
}

// The screens more than one candidate made, matched by name, and what is left.
export function screensOf(candidates) {
  const screens = new Map();
  for (const item of candidates) {
    for (const media of item.media) {
      const key = media.name.toLowerCase();
      if (!screens.has(key)) screens.set(key, { key, name: media.name, design: '', shown: new Map() });
      const screen = screens.get(key);
      if (!screen.shown.has(item.index)) screen.shown.set(item.index, media);
      screen.design ||= media.design || '';
    }
  }
  const shared = [...screens.values()].filter(screen => screen.shown.size > 1 || screen.design);
  const placed = new Set(shared.flatMap(screen => [...screen.shown.values()]));
  return { shared, rest: candidates.map(item => ({ item, media: item.media.filter(media => !placed.has(media)) })).filter(entry => entry.media.length) };
}

// One thing from each candidate for the overview: the same screen for them
// all when they share one.
function firstLooks(candidates) {
  const { shared } = screensOf(candidates);
  const screen = shared.sort((a, b) => b.shown.size - a.shown.size)[0];
  return new Map(candidates.map(item => [item.index, screen?.shown.get(item.index) || item.media[0] || null]));
}

// ---------- Every eval ----------

function lookHtml(row, opens) {
  const looks = firstLooks(row.candidates);
  const pictured = [...looks.values()].some(Boolean);
  const tiles = row.candidates.map(item => {
    const media = looks.get(item.index);
    const picture = media ? mediaHtml(opens, row.id, media, item.label) : pictured ? '<div class="ev-frame is-empty">No picture</div>' : '';
    return `<li class="ev-tile${item.index === row.winner ? ' is-winner' : ''}">${picture}
      <p class="ev-tile-who">${placeHtml(item.place)}${stackHtml(item, [item.values.time, item.values.cost])}${scoreHtml(item)}</p></li>`;
  }).join('');
  return `<ol class="ev-looks${pictured ? '' : ' is-plain'}" style="--tiles:${row.candidates.length}">${tiles}</ol>`;
}

function sessionHtml(row, opens, grouped) {
  const where = [grouped ? '' : row.benchmark ? 'Benchmark' : row.project, stampInSentence(when(row.startedAt)), plural(row.candidates.length, 'setup')].filter(Boolean).join(' · ');
  return `<article class="ev-session" aria-labelledby="ev-session-${esc(row.id)}">
    <header><h4 id="ev-session-${esc(row.id)}"><a href="#evals/${encodeURIComponent(row.id)}">${esc(row.title)}</a></h4><span class="ev-dim">${esc(where)}</span></header>
    <p class="ev-session-out"><b>${esc(outcome(row))}</b>${row.reason ? `<span class="ev-dim">${esc(row.reason)}</span>` : ''}</p>
    ${lookHtml(row, opens)}
  </article>`;
}

function galleryPageHtml(rows, view, opens) {
  if (view.group !== 'project') return rows.map(row => sessionHtml(row, opens, false)).join('');
  const projects = new Map();
  for (const row of rows) {
    const key = row.benchmark ? 'benchmark' : row.projectPath;
    if (!projects.has(key)) projects.set(key, []);
    projects.get(key).push(row);
  }
  return [...projects.values()].map(group => {
    const wins = new Map();
    for (const row of group) {
      const label = winnerOf(row)?.label.replace(/\s+#\d+$/, '');
      if (label) wins.set(label, (wins.get(label) || 0) + 1);
    }
    const [lead, next] = [...wins].sort((a, b) => b[1] - a[1]);
    const said = `${plural(group.length, 'eval')}${lead?.[1] > 1 && lead[1] > (next?.[1] || 0) ? ` · ${lead[0]} won ${lead[1]} of them` : ''}`;
    return `<section class="ev-project"><h3>${group[0].benchmark ? `<span class="ev-row-bench">${EVALS_ICON}</span>Benchmark` : `${projectIconHtml(group[0].projectPath, group[0].project)}${esc(group[0].project)}`}<span class="ev-dim">${esc(said)}</span></h3>
      ${group.map(row => sessionHtml(row, opens, true)).join('')}</section>`;
  }).join('');
}

const JOB_NAMES = { build: 'Build', tests: 'Tests', review: 'Review', design: 'Design', judged: 'Judge' };
const noneHtml = '<span class="ev-dim" aria-hidden="true">–</span><span class="sr-only">not measured</span>';

function standingsHtml(standings) {
  if (!standings.length) return '<p class="ev-none">No finished eval has a score yet.</p>';
  const jobs = Object.keys(JOB_NAMES).filter(key => standings.some(entry => key in entry.jobs));
  const best = Object.fromEntries(jobs.map(key => [key, Math.max(...standings.map(entry => entry.jobs[key]?.share ?? -1))]));
  const timed = standings.some(entry => entry.firstTime);
  // It says something new only when some runs did not pass.
  const passCost = entry => (entry.costPerPass !== entry.cost ? entry.costPerPass : '');
  const body = standings.map(entry => `<tr>
      <th scope="row"><button type="button" class="ev-link" data-ev-only="${esc(entry.ids.join(' '))}" aria-label="${esc(entry.label)}: show its ${plural(entry.evals, 'eval')}">${stackHtml(entry)}</button></th>
      <td><b>${entry.wins}</b> of ${entry.runs}</td>
      ${jobs.map(key => `<td${entry.jobs[key]?.share === best[key] ? ' class="is-best"' : ''}>${key in entry.jobs ? barHtml(entry.jobs[key].share, entry.jobs[key].text) : noneHtml}</td>`).join('')}
      ${timed ? `<td>${entry.firstTime ? `<b>${entry.firstTime[0]}</b> of ${entry.firstTime[1]}` : noneHtml}</td>` : ''}
      <td>${entry.time ? esc(entry.time) : noneHtml}</td>
      <td>${entry.cost ? esc(entry.cost) : noneHtml}${passCost(entry) ? `<span class="ev-dim">${esc(passCost(entry))} a pass</span>` : ''}</td>
    </tr>`).join('');
  return `<div class="ev-scroll"><table class="ev-table ev-standings"><caption class="sr-only">How each setup has done over every finished eval</caption>
    <thead><tr><th scope="col">Setup</th><th scope="col">Won</th>${jobs.map(key => `<th scope="col">${JOB_NAMES[key]}</th>`).join('')}
      ${timed ? '<th scope="col">First time</th>' : ''}<th scope="col">Time</th><th scope="col">Cost</th></tr></thead>
    <tbody>${body}</tbody></table></div>
    <p class="ev-dim">These are averages over different tasks, so read them as a hint. ${timed ? 'First time counts the runs whose checks all passed on the first try. ' : ''}${standings.some(passCost) ? 'The cost of a pass is everything a setup cost, divided by the runs whose checks all passed. ' : ''}A dash means nobody measured it. Choose a setup to see its evals.</p>`;
}

export function overviewHtml(data, opens) {
  const { view } = data.page;
  const rows = view.only ? data.evals.filter(row => view.only.includes(row.id)) : data.evals;
  const only = view.only ? `<p class="ev-only">Showing ${rows.length} of your ${plural(data.evals.length, 'eval')}. <button type="button" class="ev-link" data-ev-ops='{"only":[]}'>Show them all</button></p>` : '';
  return only + (view.show === 'standings' ? standingsHtml(data.standings) : galleryPageHtml(rows, view, opens));
}

const askHtml = `<button type="button" class="ev-btn" id="evals-ask-open" data-ev-chat aria-controls="evals-chat">${ICONS.chat}Ask</button>`;
const choiceHtml = (name, label, value, choices) => `<orc-segmented data-ev-seg="${name}" label="${label}" value="${value}">${choices.map(([key, text]) => `<button type="button" value="${key}">${text}</button>`).join('')}</orc-segmented>`;

export function overviewHeadHtml(data) {
  const evals = data?.evals || [];
  const { show = 'gallery', group = 'eval' } = data?.page.view || {};
  const benchmarks = evals.filter(row => row.benchmark).length;
  const facts = data ? [plural(evals.length, 'eval'), benchmarks && plural(benchmarks, 'benchmark'), `latest ${stampInSentence(when(evals[0].startedAt))}`].filter(Boolean).join(' · ') : '';
  return `<div class="ev-head-text"><h2 id="evals-title" tabindex="-1">Evals</h2><p class="ev-dim">${esc(facts)}</p></div>
    <div class="ev-tools">${choiceHtml('show', 'What to show', show, [['gallery', 'Gallery'], ['standings', 'Standings']])}
      ${show === 'gallery' ? choiceHtml('group', 'Group by', group, [['eval', 'By eval'], ['project', 'By project']]) : ''}
      <div class="ev-tools"><button type="button" class="ev-btn is-main" data-ev-benchmark>Run the benchmark</button>${askHtml}</div></div>`;
}

export const emptyHtml = () => `<div class="ev-empty"><h3>No evals yet</h3>
  <p>An eval gives the same task to several models and scores what each one did. Every one you run is kept here with its pictures, its scores and who won.</p>
  <p>Start with the benchmark: four small jobs in a practice shop, each scored against an answer key. To compare models on a task of your own, start a new conversation and pick Evals from the Build button’s menu.</p>
  <p class="ev-actions"><button type="button" class="ev-btn is-main" data-ev-benchmark>Run the benchmark</button><a class="ev-btn" href="#new">New conversation</a></p></div>`;

// ---------- One eval ----------

function barHtml(share, text) {
  return `<span class="ev-bar" aria-hidden="true"><i style="width:${Math.round(share * 100)}%"></i></span><span class="ev-val">${esc(text)}</span>`;
}

const pickHtml = (row, item) => row.pick === item.index ? '<span class="ev-chip">Your pick</span>' : '';
const totalHtml = item => scoreHtml(item) || `<span class="ev-dim">${esc(item.error ? `Did not start: ${item.error}` : 'Not scored')}</span>`;

function podiumHtml(row, candidates, hasScores) {
  const winner = winnerOf(row);
  const title = winner ? `${winner.label} wins` : scored(row).length ? 'No clear winner' : 'Not scored';
  const rest = hasScores ? '' : candidates.map(item => `<li>${placeHtml(item.place)}${setupHtml(item)}${totalHtml(item)}${pickHtml(row, item)}
    <span class="ev-dim">${esc([item.values.time?.text, item.values.cost?.text].filter(Boolean).join(' · '))}</span></li>`).join('');
  return `<div class="ev-result"><div class="ev-verdict"><h3>${esc(title)}</h3>${row.reason ? `<p>${esc(row.reason)}</p>` : ''}${row.value ? `<p class="ev-value">${esc(row.value.text)}</p>` : ''}</div>
    ${evalsPodiumHtml(candidates, winner, row.candidates)}</div>
    ${rest ? `<ul class="ev-rest">${rest}</ul>` : ''}`;
}

function progressHtml(report, candidates) {
  const { eval: row } = report;
  const stopped = candidates.filter(item => item.settled).length;
  const said = { running: `${stopped} of ${candidates.length} have stopped. The scores come once they all have.`,
    judging: 'Everyone has stopped. The judge is reading their work without knowing whose it is.',
    measuring: 'Everyone has stopped. Orc is measuring their work against the answer key, which takes about a minute each.' }[row.state];
  return `<div class="ev-verdict"><h3>${STATES[row.state]}</h3><p>${said}</p></div>
    <ul class="ev-rest">${candidates.map(item => `<li>${setupHtml(item)}<span class="${item.settled ? 'ev-dim' : 'ev-now'}">${esc(item.error ? `Did not start: ${item.error}` : item.settled ? 'Stopped' : 'Working')}</span>${item.runId ? `<a href="#${encodeURIComponent(item.runId)}">Open its run</a>` : ''}</li>`).join('')}</ul>`;
}

// What was measured comes before what a judge thought, and what it took comes last.
const JUDGED = ['asked', 'correctness', 'scope', 'quality', 'ui'];
const BEST_ORDER = ['review', 'tests', 'build', 'design', 'tries', 'alarms', ...JUDGED, 'time', 'cost'];

function bestHtml(report) {
  const { eval: row, measures } = report;
  const short = shortNames(row.candidates);
  // The answer key says more than the judge about a benchmark, and a measure they all did as well at says nothing.
  const keys = BEST_ORDER.filter(key => row.best[key]?.length && !(row.benchmark && JUDGED.includes(key)));
  const cells = keys.map(key => {
    const won = row.candidates.filter(item => row.best[key].includes(item.index));
    const who = won.length > 2 ? `${won.length} level` : named(won.map(short));
    return `<li><button type="button" class="ev-best" data-ev-measure="${key}"><span class="ev-best-name">${esc(measures.find(measure => measure.key === key).name)}</span>
      <span class="ev-setup">${won.map(modelMarkHtml).join('')}<span class="ev-name">${esc(who)}</span></span><span class="ev-val">${esc(won[0].values[key].text)}</span>${ICONS.arrow}</button></li>`;
  });
  return cells.length ? `<ul class="ev-bests">${cells.join('')}</ul>` : '';
}

// The scorecard and a separately arranged gallery share a screen picker and
// one set of viewer entries. Unmatched files stay in their own strips.
function comparison(report, candidates, ui, inline) {
  const { shared, rest } = screensOf(candidates);
  const screen = shared.find(entry => entry.key === ui.screen) || shared[0];
  const shown = screen?.shown || new Map();
  if (!screen && inline) {
    for (const { item, media } of rest) shown.set(item.index, media.shift());
  }
  if (!shown.size) return { rest };
  const sides = [['src', 'Built'], ['before', 'Before'], ['difference', 'Differences']]
    .filter(([key]) => [...shown.values()].some(media => media[key]));
  const side = sides.some(([key]) => key === ui.side) ? ui.side : 'src';
  const screens = shared.length > 1 ? `<div class="ev-screens" role="group" aria-label="Screen">${shared.map(entry => `<button type="button" class="ev-screen" data-ev-screen="${esc(entry.key)}" aria-pressed="${entry === screen}">${esc(entry.name)}</button>`).join('')}</div>` : '';
  const tools = sides.length > 1 ? choiceHtml('side', 'What to show', side, sides) : '';
  const design = screen?.design ? mediaHtml(report.opens, 'screen', { kind: 'picture', name: screen.name, src: screen.design }, 'The design') : '';
  const pictures = candidates.map(item => {
    const made = shown.get(item.index);
    const src = made?.[side];
    return src ? mediaHtml(report.opens, 'screen', side === 'src' ? made : { ...made, kind: 'picture' }, item.label, src)
      : '<div class="ev-frame is-empty">No picture</div>';
  });
  const hint = side === 'difference' ? '<p class="ev-dim">Red marks every part that differs from the design.</p>' : '';
  return { design, pictures, screens, tools, hint, rest: rest.filter(entry => entry.media.length) };
}

function gallerySectionHtml(report, candidates, { rest, design, pictures, screens, tools, hint }) {
  const { opens } = report;
  let shown = '';
  if (pictures) {
    const reference = design ? `<li class="ev-shot is-design">${design}<p class="ev-tile-who"><span class="ev-name">The design</span></p></li>` : '';
    const tiles = candidates.map((item, at) => {
      const match = design && item.values.design ? `<span class="ev-score"><b>${esc(item.values.design.text)}</b> match</span>` : scoreHtml(item);
      return `<li class="ev-shot${item.index === report.eval.winner ? ' is-winner' : ''}">${pictures[at]}<p class="ev-tile-who">${placeHtml(item.place)}${stackHtml(item)}${match}</p></li>`;
    }).join('');
    shown = `${screens || tools ? `<div class="ev-gallery-tools">${screens}${tools}</div>` : ''}<ul class="ev-shots">${reference}${tiles}</ul>${hint}`;
  }
  const others = rest.map(({ item, media }) => `<div class="ev-more"><h4>${setupHtml(item)}<span class="ev-dim">${plural(media.length + item.more, 'thing')} it made${item.more ? `, ${item.more} more in its run` : ''}</span></h4>
      <ul class="ev-strip">${media.map(entry => `<li>${mediaHtml(opens, `rest-${item.index}`, entry, '')}<p class="ev-dim ev-cut">${esc(entry.name)}</p></li>`).join('')}</ul></div>`).join('');
  return shown + others;
}

// Why a candidate has the value it has: what it missed on the answer key, else
// what the judge or the checks said.
function whyHtml(item, key) {
  const job = item.jobs?.[key === 'alarms' ? 'review' : key];
  const missed = key !== 'alarms' && job?.items?.filter(entry => !entry.ok);
  if (missed?.length) {
    return `<p>It missed ${missed.length}:</p><ul>${missed.map(entry => `<li>${esc(entry.what)}</li>`).join('')}</ul>${job.wrong ? `<p>${plural(job.wrong, 'of its own test')} fail on the correct code.</p>` : ''}`;
  }
  if (key === 'alarms' && job?.alarms?.length) {
    return `<ul>${job.alarms.map(alarm => `<li><code>${esc(alarm.file)}${alarm.line ? `:${alarm.line}` : ''}</code> ${esc(alarm.problem)}</li>`).join('')}</ul>`;
  }
  return item.values[key].why ? `<p>${esc(item.values[key].why)}</p>` : '';
}

const SCORE_ORDER = ['build', 'tests', 'review', 'design', 'tries', 'alarms', 'time', 'cost', 'size'];

function scoresHtml(report, candidates, view, ui, media, hasBest) {
  const { eval: row } = report;
  const byKey = new Map(report.measures.map(m => [m.key, m]));
  const keys = view.measures || (row.benchmark ? new Set([...SCORE_ORDER, ...byKey.keys()]) : byKey.keys());
  const measures = Array.from(keys, key => byKey.get(key)).filter(m => m && candidates.some(item => m.key in item.values));
  const judgeAt = row.benchmark && !view.measures ? measures.findIndex(m => JUDGED.includes(m.key)) : -1;
  const rows = measures.map(({ key, name, about, better }) => {
    const cells = candidates.map(item => {
      const value = item.values[key];
      if (!value) return '<td><span class="ev-dim">not measured</span></td>';
      const best = report.eval.best[key]?.includes(item.index);
      const inner = `${'share' in value ? barHtml(value.share, value.text) : `<span class="ev-val">${esc(value.text)}</span>`}${best ? '<span class="sr-only">, the best</span>' : ''}`;
      const open = ui.open === `${key}:${item.index}`;
      return `<td${best ? ' class="is-best"' : ''}>${whyHtml(item, key) ? `<button type="button" class="ev-cell" data-ev-why="${key}:${item.index}" aria-expanded="${open}"${open ? ' aria-controls="ev-why"' : ''}>${inner}</button>` : `<span class="ev-cell">${inner}</span>`}</td>`;
    }).join('');
    const opened = candidates.find(item => ui.open === `${key}:${item.index}` && item.values[key]);
    return `<tr data-ev-row="${key}"${ui.lit === key ? ' class="is-lit"' : ''}><th scope="row"><button type="button" class="ev-link" data-ev-sort="${key}" aria-pressed="${view.sort === key}" title="${esc(about)}. Choose it to order by it.">${esc(name)}</button>${better === 'low' ? '<span class="sr-only">, lower is better</span>' : ''}</th>${cells}</tr>
      ${opened ? `<tr class="ev-why" id="ev-why"><td colspan="${candidates.length + 1}"><div><b>${esc(opened.label)}</b> · ${esc(name)}: ${esc(opened.values[key].text)}${whyHtml(opened, key)}</div></td></tr>` : ''}`;
  });
  const heads = candidates.map(item => `<th scope="col">${item.place ? `<span class="sr-only">${ORDINALS[item.place]} </span>` : ''}${stackHtml(item)}${pickHtml(row, item)}</th>`).join('');
  const previews = media?.pictures ? `<tr class="ev-previews"><th scope="row">${media.design || '<span class="sr-only">Previews</span>'}</th>${media.pictures.map(picture => `<td>${picture}</td>`).join('')}</tr>` : '';
  const total = `<tr class="ev-total"><th scope="row">Overall score</th>${candidates.map(item => `<td>${totalHtml(item)}</td>`).join('')}</tr>`;
  const best = hasBest ? `<button type="button" class="ev-link" data-ev-best>Best at each thing ${ICONS.arrow}</button>` : '';
  const hide = media?.pictures && !media.rest.length ? `<button type="button" class="ev-link" data-ev-ops='{"hide":["gallery"]}'>Hide pictures</button>` : '';
  const order = view.sort ? ` Ordered by ${esc(lower(report.measures.find(measure => measure.key === view.sort).name))}. <button type="button" class="ev-link" data-ev-ops='{"sort":null}'>Order by place</button>` : '';
  const guide = `<div class="ev-score-foot ev-dim"><span>${rows.length ? 'Choose a score to see why. Select a measure to sort.' : ''}${order} ${hide}</span>${best}</div>`;
  // The benchmark total comes from the answer key. Keep the judge's separate ratings below it.
  if (judgeAt > 0) rows.splice(judgeAt, 0, `<tr class="ev-judge"><td colspan="${candidates.length + 1}"><div>${guide}<h4>Judge’s scores</h4></div></td></tr>`);
  return `${media?.screens || ''}${media?.hint || ''}
    ${candidates.length > 2 ? `<p class="ev-swipe ev-dim">Scroll sideways to compare all ${candidates.length} setups</p>` : ''}
    <div class="ev-scroll" tabindex="0" role="region" aria-label="Compare setups"><table class="ev-table ev-scores" style="--cols:${candidates.length}">
      <caption class="sr-only">Every score, a row for each measure</caption>
      <thead><tr><th scope="col">${media?.design ? 'The design' : '<span class="sr-only">Measure</span>'}</th>${heads}</tr></thead>
      <tbody>${previews}${total}${rows.join('')}</tbody></table></div>
    ${judgeAt > 0 ? '' : guide}`;
}

function profileHtml(report, ui) {
  if (!report.advice.length) return '';
  return report.advice.map(profile => {
    if (!profile.changes.length) return `<div class="ev-profile"><h4>${esc(profile.name)}</h4><p class="ev-dim">Nothing here says it should change.</p></div>`;
    const busy = ui.saving === profile.id;
    return `<form class="ev-profile" data-ev-profile="${esc(profile.id)}"><h4>${esc(profile.name)}</h4>
      <ul>${profile.changes.map(change => {
        const item = report.eval.candidates.find(entry => entry.index === change.index);
        // One that was never compared with what the profile has now is left for the user to tick.
        return `<li><label><input type="checkbox" name="${esc(change.role)}"${change.tested ? ' checked' : ''}${busy ? ' disabled' : ''}>
          <span class="ev-change"><span class="ev-role">${esc(change.roleName)}</span><span class="ev-from">${esc(ui.routeName(change.now))}</span>${ICONS.arrow}<span class="sr-only">to</span>${setupHtml(item)}</span>
          <span class="ev-dim">${esc(change.why)}</span></label>${change.tested || !change.against ? '' : `<button type="button" class="ev-link" data-ev-versus="${esc(`${profile.id} ${change.role}`)}">Test the two together first</button>`}</li>`;
      }).join('')}</ul>
      <button type="submit" class="ev-btn${profile.changes.some(change => change.tested) ? ' is-main' : ''}"${busy ? ' disabled' : ''}>${busy ? 'Saving…' : `Change ${esc(profile.name)}`}</button></form>`;
  }).join('');
}

const careHtml = report => `<ul class="ev-care">${report.eval.solid.map(note => `<li class="is-${note.kind}">${note.kind === 'good' ? ICONS.tick : ICONS.care}<span>${esc(note.text)}</span></li>`).join('')}</ul>`;

const JOB_TITLES = { build: 'Build: the rules its code follows', tests: 'Tests: the broken copies its tests caught', review: 'Review: the planted bugs it found' };

function detailsHtml(report, candidates) {
  const { eval: row } = report;
  const fold = (title, body) => `<details><summary>${title}</summary><div>${body}</div></details>`;
  const measured = candidates.filter(item => item.jobs);
  const answers = Object.entries(JOB_TITLES).map(([job, title]) => {
    const items = measured.find(item => item.jobs[job]?.items)?.jobs[job].items;
    if (!items) return '';
    const body = items.map((entry, at) => `<tr><th scope="row"><span class="ev-dim">${entry.rule ? `Rule ${esc(entry.rule)}` : ''}</span> ${esc(entry.what)}</th>${measured.map(item => {
      const got = item.jobs[job]?.items?.[at];
      return `<td class="${got?.ok ? 'is-ok' : 'is-missed'}">${got?.ok ? `${ICONS.tick}<span class="sr-only">Yes</span>` : `${ICONS.cross}<span class="sr-only">No</span>`}</td>`;
    }).join('')}</tr>`).join('');
    return fold(title, `<div class="ev-scroll"><table class="ev-table ev-answers"><thead><tr><th scope="col"><span class="sr-only">What it had to get right</span></th>${measured.map(item => `<th scope="col">${stackHtml(item)}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>`);
  }).join('');
  const runs = `<ul class="ev-rest">${candidates.map(item => `<li>${setupHtml(item)}${item.checks ? `<span class="ev-dim">${item.checks.passed} of ${item.checks.ran} checks passed</span>` : ''}${item.runId ? `<a href="#${encodeURIComponent(item.runId)}">Open its run</a>` : `<span class="ev-dim">${item.error ? `Did not start: ${esc(item.error)}` : 'Its run was deleted'}</span>`}</li>`).join('')}</ul>`;
  // Until it is done, the top of the page lists the runs.
  return `${fold('The task they were given', prose(row.prompt))}${answers}${row.state === 'done' ? fold('Each one’s own run', runs) : ''}`;
}

// A note the chat put on the page. Its words are the chat's and its numbers
// the report's own.
function noteHtml(report, candidates, note) {
  const shown = note.only?.length ? candidates.filter(item => note.only.includes(item.index)) : candidates;
  const charts = note.measures.map(key => {
    const measure = report.measures.find(entry => entry.key === key);
    const known = shown.filter(item => item.values[key]);
    if (!measure || !known.length) return '';
    const top = Math.max(...known.map(item => item.values[key].v || 0)) || 1;
    return `<figure class="ev-chart"><figcaption>${esc(measure.name)}<span class="ev-dim">${measure.better === 'low' ? 'lower is better' : ''}</span></figcaption>
      <ul>${known.map(item => `<li class="${report.eval.best[key]?.includes(item.index) ? 'is-best' : ''}">${setupHtml(item)}${barHtml(item.values[key].share ?? (item.values[key].v || 0) / top, item.values[key].text)}</li>`).join('')}</ul></figure>`;
  }).join('');
  return `<div class="ev-note-text">${prose(note.text)}</div>${charts ? `<div class="ev-charts">${charts}</div>` : ''}`;
}

// The report's sections in the page's order, each {key, title, html}. One with
// nothing to show is left out.
export function sectionsOf(report, view, ui) {
  const { eval: row } = report;
  const everyone = view.only ? row.candidates.filter(item => view.only.includes(item.index)) : row.candidates;
  const worth = item => item.values[view.sort]?.v;
  const low = report.measures.find(measure => measure.key === view.sort)?.better === 'low';
  const sorted = view.sort ? [...everyone].sort((a, b) => (worth(a) == null) - (worth(b) == null) || (low ? worth(a) - worth(b) : worth(b) - worth(a))) : everyone;
  const done = row.state === 'done';
  const visible = key => !view.hidden.includes(key);
  const scores = done && visible('scores') && sorted.length > 0;
  const inline = scores && view.order.indexOf('scores') + 1 === view.order.indexOf('gallery');
  const media = visible('gallery') ? comparison(report, sorted, ui, inline) : { rest: [] };
  const best = visible('best') ? bestHtml(report) : '';
  const draw = {
    podium: () => (done ? podiumHtml(row, everyone, scores) : progressHtml(report, everyone)),
    best: () => best,
    gallery: () => gallerySectionHtml(report, sorted, inline ? { rest: media.rest } : media),
    scores: () => scores ? scoresHtml(report, sorted, view, ui, inline && media, best) : '',
    profile: () => profileHtml(report, ui), care: () => (row.solid.length ? careHtml(report) : ''), details: () => detailsHtml(report, sorted),
  };
  return view.order.filter(visible).flatMap(key => {
    const note = view.notes.find(entry => entry.id === key);
    const html = note ? noteHtml(report, sorted, note) : draw[key]?.() || '';
    return html ? [{ key, title: note?.title || report.sections[key], note: Boolean(note), tools: key === 'scores' && inline ? media.tools : '', html }] : [];
  });
}

export function sectionHtml({ key, title, note, tools, html }) {
  const head = key === 'podium' ? '' : `<header class="ev-section-head"><h3>${esc(title)}</h3><button type="button" class="ev-icon" data-ev-ops='${esc(JSON.stringify(note ? { remove: [key] } : { hide: [key] }))}' aria-label="${note ? 'Remove' : 'Hide'} ${esc(title)}" title="${note ? 'Remove' : 'Hide'}">${note ? ICONS.close : ICONS.hide}</button>${tools || ''}</header>`;
  return `${head}${html}`;
}

export function reportHeadHtml(row, siteLinks) {
  const how = row.benchmark ? 'Measured by Orc' : scored(row).length ? 'Judged blind' : '';
  const facts = [row.benchmark ? 'Benchmark' : row.project, relativeStamp(when(row.startedAt)), plural(row.candidates.length, 'setup'), how].filter(Boolean).join(' · ');
  return `<a class="ev-back" href="#evals">${ICONS.back}All evals</a>
    <div class="ev-head-text"><h2 id="evals-title" tabindex="-1">${esc(row.title)}</h2><p class="ev-dim">${esc(facts)}</p></div>
    <div class="ev-tools">${row.state === 'done' ? `<button type="button" class="ev-btn" data-ev-copy>${ICONS.copy}Copy summary</button>
      <button type="button" class="ev-btn" data-ev-site data-evals-site="${esc(row.id)}">Make a site</button>${siteLinks}` : ''}
      ${row.benchmark ? `<button type="button" class="ev-btn" data-ev-again>${ICONS.again}Test again</button>` : ''}
      <a class="ev-btn" href="#${encodeURIComponent(row.id)}">${ICONS.run}Open the run</a>${askHtml}</div>`;
}

export function reportFootHtml(report, view) {
  const hidden = view.hidden.filter(key => report.sections[key] || view.notes.some(note => note.id === key));
  const changed = hidden.length || view.notes.length || view.measures || view.only || view.sort
    || view.order.join() !== Object.keys(report.sections).join();
  if (!changed) return '';
  return `${hidden.map(key => `<button type="button" class="ev-link" data-ev-ops='${esc(JSON.stringify({ show: [key] }))}'>Show ${esc(report.sections[key] || view.notes.find(note => note.id === key).title)}</button>`).join('')}
    <button type="button" class="ev-link" data-ev-ops='{"reset":true}'>Put the page back to how it starts</button>`;
}

export const onlyHtml = (report, view) => (view.only ? `Showing ${esc(named(report.eval.candidates.filter(item => view.only.includes(item.index)).map(item => item.label)))}. <button type="button" class="ev-link" data-ev-ops='{"only":[]}'>Show all ${report.eval.candidates.length}</button>` : '');

// The report as Markdown, to paste where someone asked for the numbers.
export function summaryText(report) {
  const { eval: row, measures } = report;
  const cell = text => String(text ?? '').replace(/\|/g, '\\|');
  const known = measures.filter(({ key }) => row.candidates.some(item => key in item.values));
  const line = cells => `| ${cells.map(cell).join(' | ')} |`;
  return [`**${row.title}** (${row.benchmark ? 'Benchmark' : row.project}, ${when(row.startedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })})`, '',
    `${outcome(row)}. ${row.reason}`.trim(), '',
    line(['', ...row.candidates.map(item => item.label)]), line(['---', ...row.candidates.map(() => '---')]),
    line(['Score', ...row.candidates.map(item => (item.score ? `${item.score.text} of ${item.score.of}` : 'not scored'))]),
    ...known.map(({ key, name }) => line([name, ...row.candidates.map(item => item.values[key]?.text || 'not measured')])), '',
    ...row.solid.map(note => `- ${note.text}`)].join('\n');
}

// ---------- The chat ----------

function exchangeHtml(item, undoable, undoing) {
  const refs = item.refs?.length ? `<p class="ev-refs">${item.refs.map(ref => (ref.eval
    ? `<a class="ev-ref" href="#evals/${encodeURIComponent(ref.eval)}">${esc(ref.label)}</a>`
    : `<button type="button" class="ev-ref" data-ev-measure="${esc(ref.measure)}"${ref.candidate !== undefined ? ` data-ev-who="${ref.candidate}"` : ''}>${esc(ref.label)}</button>`)).join('')}</p>` : '';
  const changes = item.changes?.length ? `<div class="ev-changes${item.undone ? ' is-undone' : ''}"><ul aria-label="Changes made">${item.changes.map(change => `<li>${esc(change)}</li>`).join('')}</ul>${
    undoable ? `<button type="button" class="ev-link" data-ev-undo${undoing ? ' disabled' : ''}>${ICONS.undo}Undo</button>` : item.undone ? '<span class="ev-dim">Undone</span>' : ''}</div>` : '';
  return `<li class="ev-you">${esc(item.asked)}</li><li class="ev-it"><div class="ev-reply">${prose(item.reply)}</div>${refs}${changes}</li>`;
}

export function chatLogHtml(page, asking, undoing, about) {
  const busy = asking || page.busy;
  const log = page.history.map((item, at) => exchangeHtml(item, page.canUndo && at === page.history.length - 1, undoing)).join('');
  const working = busy ? `${asking ? `<li class="ev-you">${esc(asking)}</li>` : ''}<li class="ev-it is-busy" role="status"><span class="status-spinner" aria-hidden="true"></span>Reading the numbers…</li>` : '';
  return log + working || `<li class="ev-dim">${esc(about)}</li>`;
}

export function askIdeas(report) {
  if (!report) return ['Which model should do my reviews?', 'Show me where the cheapest one won', 'What should I test next?'];
  const { eval: row } = report;
  if (row.state !== 'done') return ['What are they being asked to do?', 'How will they be scored?'];
  const winner = winnerOf(row);
  const second = row.candidates.find(item => item.place && item !== winner);
  return [winner && second ? `Why did ${winner.label.split(' · ')[0]} beat ${second.label.split(' · ')[0]}?` : 'Why is there no winner?', 'Show me what each one cost', 'Is this enough to change my Swarm profile?'];
}

// ---------- A new model ----------

export const offerHtml = (name, rivals, item) => `${modelMarkHtml(item)}<p><b>${esc(name)} is new.</b> ${rivals.length ? `Test it against ${esc(named(rivals))}?` : 'See how it does on the benchmark?'}</p>
  <button type="button" class="ev-btn is-main" data-ev-offer>Set it up</button><button type="button" class="ev-icon" data-ev-offer-no aria-label="Not now" title="Not now">${ICONS.close}</button>`;
