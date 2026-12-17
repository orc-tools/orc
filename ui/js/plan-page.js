// orc-ui: the plan page, which a finished planning session opens on
// (#<run>/planning/planning.html), and the same plan in the Plan tab of a
// run it started. The document reads down one column: destination, the work,
// then the record behind it. The plan's steps sit beside it with each step's
// run, or Start for a step that has none. Everything shown is read from
// planning/planning.mdx. A planning session's plan
// (skills/_shared/planning-session.md) lists its runs under `## Work`; a plan
// run's (skills/orc-plan/SKILL.md) says what will change, shows a mockup,
// and names what Orc assumed and left out. A plan with no `## Work` is one step.
import { bindPlanNavigation, refresh } from './panel-navigation.js';
import { harnessMark } from './agent-marks.js';
import { CHAT_KEY, PLANNING_PAGE, announce, dotHtml, esc, externalizeLinks, fileUrl, markMockupLinks, mediaSignature, queueMode, resolveRelativeUrls, runById, runs, startWorkLabel } from './core.js';
import { newRequestId } from './request-id.js';
import { revealInFinder } from './finder.js';
import { markdownHtml, stripFrontMatter } from './markdown-render.js';
import { mountPlanBuilds } from './plan-builds.js';
import { designHtml, designRound, showDesignRound } from './design-plan.js';
import { mountPlanNotes } from './plan-notes.js';
import { readSessionDraft, saveSessionDraft } from './session-draft.js';
import { syncStack } from './stack-health.js';
import { planPageShows } from './plan-page-state.js';
export { planPageShows };
import { paintShareArtifact, planShareMenu, refreshShareArtifact, sharePlan } from './plan-share.js';
import { runModelLabel } from './launch-options.js';
import { holdPlanStart, planStartAccepted, planStartFailed } from './plan-starts.js';
import { loadShipWhenDone, saveShipWhenDone, shipWhenDoneAction, shipWhenDoneOffered } from './ship-when-done.js';
import { compactAge, groupedPlanBuild, projectMonogramHtml } from './filters.js';
import { groupWaitLabel, isPlanBuiltInRun, isPlanningClosed, isPlanningComplete, pairedBuildOf, planOf, presentRun, stateText } from './run-presentation.js';

import { extendPlanTools, onPlanToolsChanged, planToolExtensions } from './app-plugins.js';
export { extendPlanTools };

export const PLAN_SOURCE = 'planning/planning.mdx';

// Plugins add controls to the page and update the actions they handle.
// A renderer runs after every paint with the plan run, the layout, the
// `.plan-actions` row at the top right beside the plan's title, the
// `.plan-tools` row of links at the foot of the steps (null when it has none)
// and the `.plan-work` card; it owns what it adds, marking each node
// `data-plan-extension="<id>"` with the id it registered under, so
// unregistering removes its nodes and nobody else's.
const planViews = new Set();
onPlanToolsChanged(() => {
  for (const view of planViews) if (view.model) planRunExtensions(view, view.planRun);
});

function planRunExtensions(view, planRun) {
  const actions = view.root.querySelector('.plan-actions');
  const tools = view.root.querySelector('.plan-tools');
  const work = view.root.querySelector('.plan-work');
  if (!actions || !work) return;
  for (const render of planToolExtensions()) {
    try {
      render({ runId: planRun.id, meta: planRun.meta || {}, layout: view.layout, own: view.viewerId === planRun.id, actions, tools, work });
    } catch (error) {
      console.error('plan tools extension', error);
    }
  }
}

const PLAN_SECTION_KEYS = {
  destination: 'destination', work: 'work', 'decisions so far': 'decisions', decisions: 'decisions',
  'not yet specified': 'open', 'out of scope': 'out', findings: 'findings', glossary: 'glossary',
  'decisions worth recording': 'recorded',
  // The four parts of a plan run's plan (ui/plan_check.py names the same).
  'what will change': 'change', mockup: 'mockup', mockups: 'mockup',
  'what orc assumed': 'assumed', assumptions: 'assumed', 'left out': 'out', 'what it leaves out': 'out',
};
// What a reader with ten seconds needs comes first: the work, anything still
// open, the trade-offs, what is left out. The record follows.
const PLAN_READING_ORDER = ['change', 'mockup', 'work', 'open', 'recorded', 'assumed', 'out', 'decisions', 'findings', 'other', 'glossary'];
const PLAN_CHECK_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>';

// ---------- pure helpers (tests/test-plan-page.js runs them) ----------

export function planOutline(source) {
  const outline = { title: '', sections: [] };
  let section = { key: 'intro', title: '', rows: [] };
  let fence = '';
  const seen = new Set();
  for (const row of String(source || '').replace(/\r\n?/g, '\n').split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(row)?.[1][0] || '';
    if (mark && (!fence || fence === mark)) fence = fence ? '' : mark;
    else if (!fence) {
      const top = /^#\s+(.+?)\s*#*\s*$/.exec(row);
      if (top && !outline.title && section.key === 'intro' && !section.rows.some(text => text.trim())) {
        outline.title = planPlain(top[1]);
        continue;
      }
      const heading = /^##\s+(.+?)\s*#*\s*$/.exec(row);
      if (heading) {
        outline.sections.push(section);
        const known = PLAN_SECTION_KEYS[heading[1].trim().toLowerCase()];
        section = { key: known && !seen.has(known) ? known : 'other', title: heading[1].trim(), rows: [] };
        seen.add(section.key);
        continue;
      }
    }
    section.rows.push(row);
  }
  outline.sections.push(section);
  outline.sections = outline.sections
    .map(({ key, title, rows }) => ({ key, title, body: rows.join('\n').trim() }))
    .filter(entry => entry.key !== 'intro' || entry.body);
  return outline;
}

// Nothing written, or only a word that says so.
export const planSectionEmpty = body => /^\s*(?:none|nothing)?\.?\s*$/i.test(String(body || '').replace(/[_*]/g, ''));

export function planPlain(text) {
  return String(text || '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`|~~)/g, '')
    .replace(/(^|[\s(])[*_](?=\S)|(?<=\S)[*_](?=[\s).,;:!?]|$)/g, '$1')
    .replace(/\s+/g, ' ').trim();
}

// Text around the Work list is kept, since the page shows every word the plan
// wrote.
export function planWork(body) {
  const before = [];
  const after = [];
  const items = [];
  const place = row => (where === 'list' ? items.at(-1).push(row.replace(/^ {1,4}/, ''))
    : (where === 'before' ? before : after).push(row));
  let where = 'before';
  let gap = false;
  let fence = '';
  for (const row of String(body || '').split('\n')) {
    const open = !!fence;
    const mark = /^\s*(`{3,}|~{3,})/.exec(row)?.[1][0] || '';
    if (mark && (!fence || fence === mark)) fence = fence ? '' : mark;
    if (open) {
      // Inside a code block nothing is a step; it stays with what it is in.
      place(row);
      gap = false;
      continue;
    }
    const item = where === 'after' ? null : /^ {0,3}\d{1,3}[.)]\s+(\S.*)$/.exec(row);
    if (item) {
      items.push([item[1]]);
      where = 'list';
      gap = false;
    } else if (where === 'before') {
      before.push(row);
    } else if (where === 'list' && !row.trim()) {
      items.at(-1).push('');
      gap = true;
    } else if (where === 'list' && (!gap || /^\s{2,}\S/.test(row))) {
      // An indented line belongs to its item; so does one that follows on
      // without a blank line.
      place(row);
      gap = false;
    } else {
      where = 'after';
      after.push(row);
    }
  }
  return {
    before: before.join('\n').trim(),
    after: after.join('\n').trim(),
    steps: items.map((rows, at) => {
      const text = rows.join('\n').trim();
      return { title: planStepTitle(text), body: text, ...planStepPlace(text, at + 1) };
    }),
  };
}

// The repository a step builds in, a code span in brackets straight after its
// bold name, as `**Export worker** (`serverless`).`, and the earlier steps it
// waits on, as `Waits on step 1.` Brackets later in the sentence, such as
// another run's id, are ordinary text. The server reads the same
// (ui/plan_steps.py).
const PLAN_STEP_REPO = /^(\s*\*\*.+?\*\*)\s*\(\s*`([^`\n]+)`\s*\)/;
const PLAN_STEP_WAITS = /\bwaits?\s+(?:on|for)\s+steps?\s+(\d{1,3}(?:(?:\s*,\s*|\s*,?\s+and\s+)\d{1,3})*)/gi;

export function planStepPlace(text, number) {
  const first = String(text || '').split('\n')[0];
  const repo = PLAN_STEP_REPO.exec(first)?.[2].trim() || '';
  const waitsOn = [];
  for (const match of planPlain(String(text || '').replace(/\n/g, ' ')).matchAll(PLAN_STEP_WAITS)) {
    for (const digits of match[1].match(/\d+/g)) {
      const wait = Number(digits);
      if (wait >= 1 && wait < number && !waitsOn.includes(wait)) waitsOn.push(wait);
    }
  }
  return { repo, waitsOn };
}

// A step is named by its leading bold run, or by its first sentence.
export function planStepTitle(text) {
  const first = String(text || '').split('\n')[0].replace(PLAN_STEP_REPO, '$1');
  const bold = /^\*\*(.+?)\*\*/.exec(first);
  if (bold) return planPlain(bold[1]).replace(/[.:,;]+$/, '');
  const plain = planPlain(first);
  const stop = plain.search(/[.:](?:\s|$)/);
  const name = stop > 0 ? plain.slice(0, stop) : plain;
  return name.length > 90 ? `${name.slice(0, 89).replace(/\s+\S*$/, '')}…` : name;
}

export function planModel(source) {
  const outline = planOutline(source);
  const find = key => outline.sections.find(entry => entry.key === key);
  const work = planWork(find('work')?.body);
  const sections = PLAN_READING_ORDER.flatMap(key => outline.sections.filter(entry => entry.key === key))
    .filter(entry => (entry.key === 'work' ? work.steps.length || work.before : !planSectionEmpty(entry.body)));
  return {
    title: outline.title,
    intro: find('intro')?.body || '',
    destination: find('destination')?.body || '',
    sections,
    work,
    // A plan with no Work list is built by one run.
    steps: work.steps.length ? work.steps : [{ title: '', body: '', implied: true }],
  };
}

// `rows` are the plan run's relationshipChildren. A row that builds the whole
// plan belongs to every step; one with no step belongs to a one-step plan's
// step, or is listed apart. A row still launching, the host's or the one
// Start work holds (plan-starts.js), keeps its step Starting.
export function planStepStates(steps, rows, findRun) {
  const launches = (Array.isArray(rows) ? rows : [])
    .filter(row => row && row.mode !== 'orc-plan-session' && (row.childRunId || row.state !== 'launched'));
  const states = steps.map((step, index) => ({ ...step, number: index + 1, runs: [], state: 'todo', error: '' }));
  const loose = [];
  let wholeError = '';
  let wholeLaunching = false;
  for (const row of launches) {
    const run = row.childRunId ? findRun(row.childRunId) : null;
    const entry = { id: row.childRunId || '', run, launch: row.state, error: row.error || '', at: row.requestedAt || '',
      waitsOn: Array.isArray(row.waitsOn) ? row.waitsOn : [],
      // A stacked step builds on the branch of the steps it waits on.
      stackedOn: Array.isArray(row.stackedOn) ? row.stackedOn : [] };
    const number = Number.isInteger(row.planStep) ? row.planStep : states.length === 1 ? 1 : 0;
    // A whole-plan launch that failed is told once, above the steps.
    if (row.planWhole === true && row.state === 'failed') wholeError = row.error || ' ';
    else if (row.planWhole === true) {
      wholeLaunching ||= row.state === 'launching';
      states.forEach(step => step.runs.push(entry));
    }
    else if (number >= 1 && number <= states.length) states[number - 1].runs.push(entry);
    else if (run) loose.push(entry);
  }
  for (const step of states) {
    step.runs.sort((a, b) => a.at.localeCompare(b.at));
    const live = step.runs.filter(entry => entry.launch === 'launching'
      || (entry.launch === 'launched' && entry.run && entry.run.meta?.status !== 'cancelled'));
    const last = step.runs.at(-1);
    if (live.some(entry => entry.launch === 'launching')) step.state = 'starting';
    else if (live.length) step.state = live.every(entry => presentRun(entry.run).state.key === 'done') ? 'done' : 'active';
    // A step that waits on another starts by itself once that run reaches Ship.
    else if (last?.launch === 'waiting') { step.state = 'waiting'; step.waitsOn = last.waitsOn; }
    else if (last?.launch === 'failed') { step.state = 'failed'; step.error = last.error; }
    // Only runs that still stand for the step are listed under it.
    step.runs = live.filter(entry => entry.run);
  }
  // Until one step starts, the whole plan is the next thing to start.
  const fresh = states.length > 1 && states.every(step => step.state === 'todo' || step.state === 'failed');
  const next = !fresh && states.find(step => step.state === 'todo' || step.state === 'failed');
  if (next) next.next = true;
  // A run for the whole plan on its way shows once, where its Start was.
  const wholeStarting = wholeLaunching && states.every(step => step.state === 'starting');
  return { steps: states, loose, whole: fresh, wholeError: fresh ? wholeError : '', wholeStarting };
}

export function planProgress(steps) {
  const total = steps.length;
  // A plan that opened one run per repository counts runs, as its group does.
  if (total > 1 && steps.some(step => step.repo)) {
    const count = key => steps.filter(step => step.state === key).length;
    const [working, waiting, done] = [count('active'), count('waiting'), count('done')];
    if (working || waiting || done) {
      return [`${working} of ${total} runs working`, done && `${done} done`, waiting && `${waiting} waiting`]
        .filter(Boolean).join(' · ');
    }
  }
  const started = steps.filter(step => !['todo', 'failed'].includes(step.state)).length;
  const done = steps.filter(step => step.state === 'done').length;
  // Until a first run is listed, starting is all that is happening.
  if (started && steps.every(step => ['todo', 'failed', 'starting'].includes(step.state))) return 'Starting work';
  if (total === 1) return done ? 'Work done' : started ? 'Work started' : 'Ready to start';
  if (!started) return `${total} steps, none started`;
  if (done === total) return `All ${total} steps done`;
  if (started === total) return `All ${total} steps started`;
  return `${started} of ${total} steps started`;
}

// ---------- rendering ----------

// Keep folder paths out of the HTML. Only a link to a directory under
// this instance's runs can ask Finder to open it.
function planFolderLink(token, folders) {
  if (token.type !== 'link') return;
  const root = window.ORC_INSTANCE?.runsDir;
  if (!root || !/^file:\/\/\/[^/?#][^?#]*\/$/i.test(token.href)) return;
  let path;
  try { path = decodeURIComponent(token.href.slice(7, -1)); } catch { return; }
  if (!path.startsWith(root + '/') || /[\\\x00-\x1f]/.test(path)) return;
  const parts = path.slice(root.length + 1).split('/');
  if (parts.length < 2 || parts.some(part => !part || part === '.' || part === '..') || parts[parts.length - 1].includes('.')) return;
  token.href = '#plan-folder-' + newRequestId();
  folders.set(token.href, path);
}

function planRunLine(entry, here, view = null, steps = []) {
  if (here) return '<p class="plan-step-here">This run</p>';
  const shown = presentRun(entry.run).state;
  const title = entry.run.meta?.title || entry.id;
  const call = planChatCall(shown);
  const merge = view && call?.merge ? planMergeHtml(entry, view, steps) : '';
  // Until then, a stacked step says whose branch it builds on.
  const below = !merge && planMergeHold(entry, steps);
  const stacked = below ? `<p class="plan-step-hold">Builds on step ${below}'s branch</p>` : '';
  return `<a class="plan-step-run" href="#${encodeURIComponent(entry.id)}">${dotHtml(entry.run.meta || {})}<span class="plan-step-run-state">${esc(stateText(shown))}</span><span class="plan-step-run-title" title="${esc(title)}">${esc(title)}</span></a>${merge || (call ? planChatButtonHtml(call, entry.id, 'size="compact"') : '')}${stacked}`;
}

const planStepMerged = step => !!step?.runs.some(entry => ['merged', 'merged-to-parent'].includes(entry.run?.meta?.status));

// A step's run at Ship merges from the plan page, in stack order: a step
// stacked on another waits until that one merges. The host's merge checks
// still decide (/api/merge-candidates), and Chat keeps the full Ship bar.
export function planMergeHold(entry, steps) {
  return (entry.stackedOn || []).find(number => !planStepMerged(steps[number - 1])) || 0;
}

function planMergeHtml(entry, view, steps) {
  const held = planMergeHold(entry, steps);
  const state = view.merging.get(entry.id);
  const name = esc(entry.run.meta?.title || entry.id);
  if (held) {
    return `<orc-button variant="primary" size="compact" disabled>Merge<span class="sr-only"> ${name}</span></orc-button><p class="plan-step-hold">Merges once step ${held} merges</p>`;
  }
  if (state?.pending) return `<orc-button variant="primary" size="compact" disabled data-plan-merging><span class="plan-start-ring" aria-hidden="true"></span>Merging…</orc-button>`;
  return `<orc-button variant="primary" size="compact" data-plan-merge="${esc(entry.id)}">Merge<span class="sr-only"> ${name}</span></orc-button>${state?.error ? `<p class="plan-step-error" role="alert">Could not merge${esc(planFailure(state.error))}</p>` : ''}`;
}

// When a run the plan started needs you, the plan page says so and points
// to Chat, where its merge, its PR and its questions live. The merge keeps
// its one home there, with its checks and its confirm. A run that is still
// working needs nothing from you, so it gets no call.
export function planChatCall(shown) {
  if (shown?.key === 'ready') {
    // A finished run reads Ready; its detail says how it delivers.
    const pr = shown.detail === 'Ready for PR';
    return {
      // Only a run that can merge now gets Merge; a queued one is on its way.
      tone: 'ready', title: 'Work done', label: shown.detail || shown.label, merge: shown.detail === 'Ready to merge',
      button: pr ? 'Go to Chat to open the PR' : 'Go to Chat to merge',
      text: pr ? 'The build is finished. Open its PR from Chat.' : 'The build is finished. Merge it from Chat.',
    };
  }
  if (shown?.key === 'blocked') {
    return {
      tone: 'ask', title: 'Building', label: stateText(shown), button: 'Go to Chat to answer',
      text: ['reply', 'question'].includes(shown.want) || /questions$/.test(shown.want || '') ? 'The build has a question for you in Chat.' : 'The build needs you in Chat.',
    };
  }
  return null;
}

const planChatButtonHtml = (call, id, attrs = '') =>
  `<orc-button variant="primary" ${attrs} class="plan-chat-call" data-tone="${call.tone}" data-plan-open-chat="${esc(id)}">${esc(call.button)}<span class="plan-chat-arrow" aria-hidden="true">→</span></orc-button>`;

// The latest note the step's run sent or took, as its group shows it:
// who it asked or answered, what, and whether the answer is in.
function planNoteHtml(note) {
  if (!note?.peerLabel) return '';
  const out = note.direction === 'out';
  const verb = note.kind === 'tell' ? (out ? 'Told' : 'Told by')
    : out ? 'Asked' : note.answered ? 'Answered' : 'Asked by';
  const at = note.answered && note.answerAt ? new Date(note.answerAt) : null;
  const status = note.kind === 'tell' ? ''
    : out ? (note.answered ? 'answered' : 'waiting for an answer')
    : note.answered && at && !Number.isNaN(at.getTime()) ? `${compactAge(at)}${compactAge(at) === 'now' ? '' : ' ago'}` : note.answered ? '' : 'to answer';
  return `<p class="plan-step-talk">${verb} ${esc(note.peerLabel)}: <q>${esc(note.text || '')}</q>${status ? ` · <span class="plan-step-talk-state">${esc(status)}</span>` : ''}</p>`;
}

// The PR a step gets when the plan is split, and the PR a step that waits
// stacks on: Split draws the PRs you will get on the steps themselves.
const PLAN_PR_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="4" cy="3.5" r="1.6"/><circle cx="4" cy="12.5" r="1.6"/><circle cx="12" cy="12.5" r="1.6"/><path d="M4 5.1v5.8M12 10.9V7a3 3 0 0 0-3-3H7"/></svg>';
export function planStepPrHtml(step) {
  const on = (step.waitsOn || []).length ? ` <small>on PR ${step.waitsOn.join(', ')}</small>` : '';
  return `<span class="plan-step-pr">${PLAN_PR_ICON}<b>PR ${step.number}</b>${on}</span>`;
}

// A step's small Start, at the end of its name's line. It names itself from
// its own text, so the step rides along for a reader who cannot see which
// row it sits in.
const planStepStartHtml = (step, name, off) =>
  `<orc-button variant="ghost" size="compact" data-plan-start="${step.number}"${off ? ' disabled' : ''}>Start<span class="sr-only"> step ${step.number}: ${esc(name)}</span></orc-button>`;

function planStepHtml(step, view, { count, whole, wholeStarting, steps, split, opening }) {
  const single = count === 1;
  const name = step.title || 'this plan';
  // While Orc revises the plan its Starts stay in place, greyed out.
  const busy = view.posting !== null || view.revising;
  const open = step.state === 'todo' || step.state === 'failed';
  // While the whole plan is what starts, its one button is the only Start.
  const startable = (view.canStart || view.revising) && !whole && open;
  const label = single ? startWorkLabel() : `Start step ${step.number}`;
  // Once a step has started on its own, the next step carries the page's one
  // primary button, under its name, and a later step keeps a small Start for
  // work that can run alongside.
  const primary = startable && step.next && !single && !split
    ? `<orc-button variant="primary" data-plan-start="${step.number}"${busy ? ' disabled' : ''}>${label}</orc-button>` : '';
  // Split gives every step its own Start, so any one can go first, built from
  // main. While runs open, the other Starts fade out, and the step pressed
  // reads Starting… where its Start was until its run is listed.
  const rowStarting = split && step.state === 'starting' && !wholeStarting;
  const aside = rowStarting ? planStartingButton('variant="ghost" size="compact"')
    : split ? (open || wholeStarting ? planStepStartHtml(step, name, busy || opening || wholeStarting) : '')
    : startable && !step.next ? planStepStartHtml(step, name, busy) : '';
  const head = step.implied ? ''
    : `<div class="plan-step-head"><button type="button" class="plan-step-name" data-plan-jump="${view.prefix}-step-${step.number}">${esc(name)}</button>${step.repo ? `<span class="plan-step-repo" title="${esc(step.repo)}">${projectMonogramHtml(step.repo)}<span class="plan-step-repo-name"><span class="sr-only">in </span>${esc(step.repo)}</span></span>` : ''}${split ? planStepPrHtml(step) : ''}${aside}</div>`;
  // A step that waits starts by itself once the run it waits on reaches Ship.
  const waiting = step.state === 'waiting'
    ? `<p class="plan-step-run plan-step-waiting"><span class="dot" data-state="waiting" aria-hidden="true"></span><span class="plan-step-run-state">${esc(groupWaitLabel(step, { steps: true }))}</span><span class="plan-step-run-title">starts by itself</span></p>` : '';
  const talk = step.runs.map(entry => planNoteHtml(entry.run?.meta?.runNote)).join('');
  // A plan of one step starts below Builds with instead (planOneStepGo).
  const wait = step.state === 'starting' && !wholeStarting && !single && !split
    ? planStartingButton('variant="ghost" size="compact"') : '';
  const failure = !single ? planStepFailure(step, view) : '';
  const state = step.state === 'todo' && step.next && !split ? 'next' : step.state;
  return `<li class="plan-step" data-state="${state}" data-plan-step="${step.number}">
    <span class="plan-step-mark" aria-hidden="true">${step.state === 'done' ? PLAN_CHECK_ICON : step.number}</span>
    <div class="plan-step-body">
      ${head}${step.runs.map(entry => planRunLine(entry, entry.id === view.viewerId, view, steps)).join('')}${talk}
      ${waiting}${wait}${failure}${primary}
    </div>
  </li>`;
}

const planStepFailure = (step, view) => (step.state === 'failed' || view.failures.has(step.number)
  ? `<p class="plan-step-error" role="alert">Could not start a run${esc(planFailure(view.failures.get(step.number) || step.error))}</p>` : '');

// A plan of one step has no choice to make: its one Start run, or Starting…
// while it launches, sits below Builds with, as a longer plan's Start does.
function planOneStepGo(step, view) {
  const busy = view.posting !== null || view.revising;
  const startable = (view.canStart || view.revising) && (step.state === 'todo' || step.state === 'failed');
  const start = step.state === 'starting' ? planStartRow(view, planStartingButton(), true)
    : startable ? planStartRow(view, `<orc-button class="plan-start-all" variant="primary" data-plan-start="${step.number}"${busy ? ' disabled' : ''}>${startWorkLabel()}</orc-button>${planStartNowHtml(step.number, busy ? ' disabled' : '')}`) : '';
  return `${start}${planStepFailure(step, view)}`;
}

// In Queue mode Start now sits beside the button that queues: the same
// build, started at once beside whatever already works instead of waiting
// its turn. Split's runs still queue.
const planStartNowHtml = (number, held) => (queueMode()
  ? `<orc-button class="plan-start-now" variant="ghost" data-plan-start="${number}" data-plan-start-now${held}>Start now</orc-button>` : '');

// Where Start was pressed, until the run it launched is listed.
const planStartingButton = (attrs = 'variant="primary"') =>
  `<orc-button ${attrs} disabled data-plan-starting><span class="plan-start-ring" aria-hidden="true"></span>Starting…</orc-button>`;

// Start's row: Start (and Start now) on the left, Ship when done on the
// right. The switch keeps its place from Start through Starting… to the
// build's Open Chat, so nothing moves when it is flipped or Start is pressed.
const planStartRow = (view, buttons, starting = false) =>
  `<div class="plan-start-row">${buttons}${planShipHtml(view, starting)}</div>`;

// Ship when done (ship-when-done.js). Until the build is listed it is the
// page's own choice, sent with Start work; then it is the build's, saved as
// its Chat button saves it. Hidden while Offer Ship when done is off, and
// for a run that cannot ship.
function planShipHtml(view, held = false) {
  const ship = view.ship;
  if (!shipWhenDoneOffered() || !ship.view || ship.view.available === false) return '';
  return `<orc-switch class="plan-ship" data-plan-ship label="Ship when done" title="${esc(shipWhenDoneAction(ship.view.action))}"${ship.on ? ' checked' : ''}${held ? ' disabled' : ''}></orc-switch>`;
}

// Point the switch at `runId`: the plan before Start, the build after.
// `live` says the build is listed, so a flip is saved at once.
function planShipBind(view, runId, live) {
  const ship = view.ship;
  const key = `${runId}:${live}`;
  if (ship.key === key) return;
  const local = live ? null : readSessionDraft(view.shipDraftKey)?.on;
  Object.assign(ship, { key, runId, live, view: null });
  const asked = ++ship.loads;
  loadShipWhenDone(runId).then(found => {
    if (!view.alive || ship.loads !== asked) return;
    ship.view = found;
    // A build picks up what Start sent; the plan starts from its Chat's choice.
    ship.on = typeof local === 'boolean' ? local : !!found?.enabled;
    view.repaint();
  });
}

async function planShipFlip(view, on) {
  const ship = view.ship;
  if (!ship.view || ship.saving || on === ship.on) return;
  ship.on = on;
  if (!ship.live) {
    saveSessionDraft(view.shipDraftKey, { on });
    announce(on ? 'Ship when done on for this build.' : 'Ship when done off for this build.');
    return view.repaint();
  }
  ship.saving = true;
  view.repaint();
  const { error, view: saved } = await saveShipWhenDone(ship.runId, on);
  ship.saving = false;
  if (!view.alive) return;
  if (error) {
    ship.on = !on;
    announce(`Could not change Ship when done${planFailure(error)}`);
  } else {
    ship.view = saved;
    ship.on = !!saved.enabled;
    announce(on ? 'Ship when done on.' : 'Ship when done off.');
  }
  view.repaint();
}

// What Start work sends for the switch: nothing when it is not shown, so the
// plan's own choice from Chat carries on.
const planShipChoice = view => (shipWhenDoneOffered() && view.ship.view && view.ship.view.available !== false
  && !view.ship.live ? { autoMerge: view.ship.on } : {});

const planFailure = reason => (reason ? `: ${String(reason).replace(/[.\s]+$/, '')}.` : '.');

// Once the build paired with the plan starts, the start panel says how it is
// going and what it runs on, in the model row's place, with Open Chat where
// Start work was, so the section links below stay where they were. Once the
// build is done or waiting on you, its Open Chat becomes the call to go there.
const agentOf = meta => harnessMark(meta.harness)?.[0] || 'Claude';
function planBuildingHtml(build, view) {
  const meta = build.meta || {};
  const shown = presentRun(build).state;
  const call = planChatCall(shown);
  return {
    title: call ? call.title : 'Building',
    html: `<div class="plan-building"${call ? ` data-tone="${call.tone}"` : ''}>
    <p class="plan-building-state">${dotHtml(meta)}<span class="plan-building-label state-${esc(shown.key)}">${esc(call?.label || stateText(shown))}</span><span class="plan-building-model">· ${esc(runModelLabel(meta, agentOf(meta)))}</span></p>
    ${call ? `<p class="plan-building-call">${esc(call.text)}</p>` : ''}${planStartRow(view, call ? planChatButtonHtml(call, build.id)
      : `<orc-button variant="ghost" data-plan-open-chat="${esc(build.id)}">Open Chat</orc-button>`)}
  </div>`,
  };
}

// What the plan was made with, and where notes go now, in one quiet line
// under the section links.
// A plan its own run builds was planned on the run's model, which now builds.
const planBuildingFoot = planRun => `<p class="plan-building-foot">${isPlanBuiltInRun(planRun.meta)
  ? '' : `Planned with ${esc(runModelLabel(planRun.meta || {}, agentOf(planRun.meta || {})))}. `}Notes on the plan now go to Chat as a message.</p>`;

// The plan's launches, and for a plan its own run builds, that run building
// the whole of it, so its steps read as started by it.
const planLaunches = planRun => {
  const rows = Array.isArray(planRun.meta?.relationshipChildren) ? planRun.meta.relationshipChildren : [];
  return isPlanBuiltInRun(planRun.meta)
    ? [...rows, { state: 'launched', mode: 'orc', planWhole: true, childRunId: planRun.id, requestedAt: planRun.meta.planBuildAt }]
    : rows;
};
// The build shown with the plan: the run it carried on into, or the one it paired with.
const planBuildOf = planRun => (isPlanBuiltInRun(planRun.meta) ? planRun : pairedBuildOf(planRun, runs));

function planWorkHtml(view, planRun) {
  const meta = planRun.meta || {};
  const { steps, loose, whole, wholeError, wholeStarting } = planStepStates(view.model.steps, planLaunches(planRun),
    id => (id === planRun.id ? planRun : runs.find(candidate => candidate.id === id)));
  const agent = agentOf(meta);
  const project = String(meta.mainRepoPath || meta.repoPath || '').split('/').filter(Boolean).pop();
  const offered = (view.canStart || view.revising) && steps.some(step => step.state === 'todo' || step.state === 'failed');
  // From Start until the build is listed the panel keeps every row it had:
  // the model row and One PR / Split stay, greyed, and only Start changes.
  const launching = wholeStarting || (steps.length === 1 && steps[0].state === 'starting');
  // The Builds with row says what Start launches on. Until it has loaded,
  // a line names the agent the plan run used, which is what Start builds on.
  const chosen = (offered || launching) && view.builds?.ready === true;
  // A one-step plan's build is the whole of its work; a longer plan keeps
  // its steps below, with Start for the ones no run has taken yet.
  // Only the build Start work launched shows how it is going; other runs
  // the plan started find themselves among its steps.
  // The plan's own page shows it too, for the moment before Orc moves the
  // page to the build (openRun), so the panel changes once.
  const paired = planBuildOf(planRun);
  const build = paired && (paired.id === view.viewerId
    || (view.viewerId === planRun.id && groupedPlanBuild(planRun)?.id === paired.id)) ? paired : null;
  const buildOnly = !!build && steps.length === 1;
  planShipBind(view, build ? build.id : planRun.id, !!build);
  if (view.buildsHost) {
    view.buildsHost.hidden = !chosen || buildOnly;
    view.buildsHost.inert = launching;
  }
  const perRepo = steps.length > 1 && steps.some(step => step.repo);
  const opened = perRepo && steps.some(step => step.state !== 'todo' && step.state !== 'failed');
  const note = (offered || launching) && !chosen && !opened
    ? (perRepo ? `<p class="plan-start-note">Start opens one run per repository on ${esc(agent)}, each with its own PR. A step that waits starts by itself.</p>`
      : `<p class="plan-start-note">Start opens a change run${project ? ` in ${esc(project)}` : ''} on ${esc(agent)}, with this plan as its settled brief.</p>`)
    : meta.status === 'cancelled' ? '<p class="plan-start-note">This plan was cancelled, so it starts no more work.</p>'
    : opened ? '<p class="plan-start-note">The plan opened one run per repository. Each opens its own PR.</p>' : '';
  // Until a step has a run, a plan in one repository asks how it is built:
  // One PR, one run for every step, or Split, one run and PR per step, drawn
  // as a PR on each step. The one button below says what it opens. A plan
  // across repositories can only split, so it keeps its one button.
  const held = view.posting !== null || view.revising ? ' disabled' : '';
  const offerWhole = whole && (view.canStart || view.revising) && !wholeStarting;
  // Split stays drawn while its Starts open runs, from the press until the
  // first run is listed, so the panel holds still and nothing starts twice.
  const opening = view.split && steps.length > 1 && steps.some(step => step.state === 'starting')
    && steps.every(step => ['todo', 'failed', 'starting'].includes(step.state));
  const choice = (offerWhole || opening || wholeStarting) && !perRepo;
  const split = choice && view.split;
  const toggle = choice
    ? `<orc-segmented class="plan-start-choice" label="How the plan is built" value="${split ? 'split' : 'one'}"${opening || wholeStarting ? ' inert' : ''}><button type="button" value="one">One PR</button><button type="button" value="split">Split · ${steps.length} PRs</button></orc-segmented>` : '';
  const start = wholeStarting ? planStartRow(view, planStartingButton('class="plan-start-all" variant="primary"'), true)
    : split
      // Each step's own Start starts just its PR (planStepHtml).
      ? planStartRow(view, `<orc-button class="plan-start-all" variant="primary" data-plan-start-each${held || (opening ? ' disabled' : '')}>${startWorkLabel(steps.length)}</orc-button>`, opening)
      : offerWhole
        ? planStartRow(view, `<orc-button class="plan-start-all" variant="primary" data-plan-start="0"${held}>${startWorkLabel(perRepo ? steps.length : 1)}</orc-button>${planStartNowHtml(0, held)}`) : '';
  const failure = whole && (view.failures.has(0) || wholeError)
    ? `<p class="plan-step-error" role="alert">Could not start a run${esc(planFailure((view.failures.get(0) || wholeError).trim()))}</p>` : '';
  const others = loose.length
    ? `<div class="plan-loose"><h3>Also started from this plan</h3>${loose.map(entry => planRunLine(entry, entry.id === view.viewerId)).join('')}</div>` : '';
  const building = build ? planBuildingHtml(build, view) : null;
  const foot = build ? planBuildingFoot(planRun) : '';
  if (buildOnly) {
    return { steps: `<h2 class="plan-work-title" tabindex="-1">${esc(building.title)}</h2>`, go: building.html, foot };
  }
  const drawn = { count: steps.length, whole, wholeStarting, steps, split, opening };
  // The steps come first and Start last, with the Builds with row between
  // them (planFinish), so the model is picked just before Start is pressed.
  // The build's state takes Start's place, under the steps.
  return {
    steps: view.design && !steps[0]?.runs?.length ? '' : `<h2 class="plan-work-title" tabindex="-1">${esc(planProgress(steps))}</h2>${toggle}
    <ol class="plan-steps" data-count="${steps.length}" aria-label="Steps">${steps.map(step => planStepHtml(step, view, drawn)).join('')}</ol>`,
    go: `${building ? building.html : ''}${steps.length === 1 ? planOneStepGo(steps[0], view) : `${start}${failure}`}${note}${others}`,
    foot,
  };
}

function planSectionHtml(entry, index, view, planMarkdown) {
  const id = `${view.prefix}-sec-${index}`;
  let body;
  if (entry.key === 'work') {
    const { before, after, steps } = view.model.work;
    body = planMarkdown(before)
      + (steps.length ? `<ol class="plan-doc-steps">${steps.map((step, at) =>
        `<li id="${view.prefix}-step-${at + 1}" tabindex="-1">${planMarkdown(step.body)}</li>`).join('')}</ol>` : '')
      + planMarkdown(after);
  } else {
    body = planMarkdown(entry.body);
  }
  return `<section class="plan-section" data-plan-section="${entry.key}" id="${id}"><h2 tabindex="-1">${esc(entry.title)}</h2>${body}</section>`;
}

function planWorkPanel(work, { brief = '', navigation = '', tools = '' } = {}) {
  const controls = `<section class="stack-health" aria-label="Stack health" hidden></section>
    <div class="plan-work-steps">${work.steps}</div>
    <div data-plan-builds-slot></div>
    <div class="plan-work-go">${work.go}</div>
    ${navigation}
    <div class="plan-work-foot">${work.foot}</div>
    ${tools}`;
  return `<div class="plan-work" role="complementary" aria-label="Work on this plan">
    ${brief ? `${brief}<div class="design-work-foot">${controls}</div>` : controls}
  </div>`;
}

function planHtml(view, planRun) {
  const { model } = view;
  const meta = planRun.meta || {};
  if (view.designSource !== view.source) {
    view.designSource = view.source;
    view.historyRound = null;
    view.design = meta.designMode ? designRound(view.source) : null;
  }
  if (view.design) {
    const work = planWorkHtml(view, planRun);
    view.workHtml = planWorkKey(work);
    return designHtml(view, brief => planWorkPanel(work, { brief }));
  }
  const title = model.title || meta.title || planRun.id;
  const folders = new Map();
  view.folderLinks = folders;
  const planMarkdown = text => text ? markdownHtml(text, { walkTokens: token => planFolderLink(token, folders) }) : '';
  const lede = [model.intro, model.destination].filter(Boolean).map(planMarkdown).join('');
  const nav = model.sections.map((entry, index) =>
    `<li><button type="button" data-plan-jump="${view.prefix}-sec-${index}">${esc(entry.title)}</button></li>`).join('');
  const notion = typeof meta.notionUrl === 'string' && /^https?:\/\//.test(meta.notionUrl)
    ? `<a class="plan-tool-link" href="${esc(meta.notionUrl)}">Notion plan doc</a>` : '';
  // A run the plan started links to the plan's own page, except the build
  // paired with it, whose Plan tab is that page.
  const page = view.viewerId !== planRun.id && pairedBuildOf(planRun, runs)?.id !== view.viewerId
    ? `<a class="plan-tool-link" href="#${encodeURIComponent(planRun.id)}/${PLANNING_PAGE}">Open the plan</a>` : '';
  const work = planWorkHtml(view, planRun);
  // Kept as written, so the next repaint can tell whether anything changed.
  view.workHtml = planWorkKey(work);
  return `<div class="plan-layout">
    <header class="plan-head"><h1 class="plan-title">${esc(title)}</h1><div class="plan-actions">${view.layout === 'page' ? planShareMenu() : ''}</div></header>
    ${lede ? `<div class="plan-lede md">${lede}</div>` : ''}
    ${planWorkPanel(work, {
      navigation: nav ? `<nav class="plan-nav" aria-label="Plan sections"><ul>${nav}</ul></nav>` : '',
      tools: page || notion ? `<div class="plan-tools">${page}${notion}</div>` : '',
    })}
    <article class="plan-doc md" aria-label="Plan">${model.sections.map((entry, index) => planSectionHtml(entry, index, view, planMarkdown)).join('')}</article>
    <div data-plan-notes-slot></div>
  </div>`;
}

// "Q12: …" at the head of a decision becomes a reference set beside it, so a
// round reads as a list of answers.
function planMarkRefs(root) {
  root.querySelectorAll('[data-plan-section="decisions"] li, [data-plan-section="out"] li').forEach(item => {
    const holder = item.firstElementChild?.tagName === 'P' ? item.firstElementChild : item;
    const text = holder.firstChild;
    if (text?.nodeType !== 3) return;
    const ref = /^\s*(Q\d+(?:\s*[–—-]\s*Q?\d+)?)\s*[:.]\s+/.exec(text.nodeValue);
    if (!ref) return;
    text.nodeValue = text.nodeValue.slice(ref[0].length);
    const label = document.createElement('span');
    label.className = 'plan-ref';
    label.textContent = ref[1].replace(/\s+/g, '');
    holder.insertBefore(label, text);
    item.classList.add('plan-answer');
  });
}

function planFinish(view, planRun) {
  const { root } = view;
  if (view.viewerId === planRun.id) syncStack(root.querySelector('.stack-health'), planRun);
  // The row keeps what was picked, so one element outlives each repaint.
  if (view.buildsHost) root.querySelector('[data-plan-builds-slot]')?.replaceWith(view.buildsHost);
  const notesSlot = root.querySelector('[data-plan-notes-slot]');
  notesSlot.replaceWith(view.notesHost);
  markMockupLinks(root.querySelectorAll('[data-plan-section="mockup"] a[href]'), 'mockups');
  root.querySelectorAll('.plan-doc, .plan-lede').forEach(node => resolveRelativeUrls(node, planRun.id, PLAN_SOURCE));
  root.querySelectorAll('.plan-doc a[href^="#plan-folder-"], .plan-lede a[href^="#plan-folder-"]').forEach(link => {
    const path = view.folderLinks?.get(link.getAttribute('href'));
    if (!path) return;
    link.href = location.hash;
    link.addEventListener('click', event => {
      event.preventDefault();
      revealInFinder(path);
    });
  });
  externalizeLinks(root);
  window.orcUpgradeCallouts?.(root);
  window.orcMountCodeCopy?.(root);
  planMarkRefs(root);
  // A plan's pair is the screen today beside a mockup of the change, not a
  // build's before and after.
  root.querySelectorAll('.plan-doc .before-after').forEach(pair => {
    const [today, mockup] = pair.querySelectorAll('.ba-pane > h4');
    if (today) today.textContent = 'Today';
    if (mockup) mockup.textContent = 'Mockup';
  });
  view.notes.paint();
  planRunExtensions(view, planRun);
  paintShareArtifact(view);
  planSpy(view);
}

// Mark the section the reader has reached in the section links. A section
// they jumped to stays marked until they scroll on, since a short one near
// the end can never reach the top of the view.
function planSpy(view) {
  const links = [...view.root.querySelectorAll('.plan-nav [data-plan-jump]')];
  if (!links.length) return;
  const line = view.scroller.getBoundingClientRect().top + 96;
  let reached = links.find(link => link.dataset.planJump === view.jumped);
  if (!reached) {
    const atEnd = view.scroller.scrollTop + view.scroller.clientHeight >= view.scroller.scrollHeight - 2;
    reached = atEnd && view.scroller.scrollTop > 0 ? links.at(-1) : links[0];
    if (!atEnd) {
      for (const link of links) {
        const target = document.getElementById(link.dataset.planJump);
        if (target && target.getBoundingClientRect().top <= line) reached = link;
      }
    }
  }
  links.forEach(link => {
    if (link === reached) link.setAttribute('aria-current', 'true');
    else link.removeAttribute('aria-current');
  });
}

function planJump(view, id) {
  const target = document.getElementById(id);
  if (!target || !view.root.contains(target)) return;
  view.jumped = id;
  planSpy(view);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
  const landed = target.matches('section') ? target.querySelector('h2') : target;
  landed.focus({ preventScroll: true });
  landed.classList.remove('plan-arrived');
  // Restart the arrival tint when the same place is picked twice.
  void landed.offsetWidth;
  clearTimeout(view.arrivalTimer);
  view.arrived?.classList.remove('plan-arrived');
  view.arrived = landed;
  if (!still) {
    landed.classList.add('plan-arrived');
    view.arrivalTimer = setTimeout(() => landed.classList.remove('plan-arrived'), 1100);
  }
}

// Which control of a step holds focus, so a repaint can hand it back.
const PLAN_FOCUS = { start: '[data-plan-start]:not([disabled])', merge: '[data-plan-merge]:not([disabled])',
  run: '.plan-step-run', name: '.plan-step-name' };
// A Start that gave way to Starting… hands focus to the panel's heading.
const PLAN_FOCUS_TITLE = '.plan-work-title';

const planWorkKey = work => `${work.steps}\n<!-- go -->\n${work.go}\n<!-- foot -->\n${work.foot}`;

function planRepaintWork(view, planRun) {
  if (view.viewerId === planRun.id) syncStack(view.root.querySelector('.stack-health'), planRun);
  const host = view.root.querySelector('.plan-work-steps');
  const go = view.root.querySelector('.plan-work-go');
  const foot = view.root.querySelector('.plan-work-foot');
  if (!host || !go) return;
  const work = planWorkHtml(view, planRun);
  const key = planWorkKey(work);
  if (view.workHtml === key) return;
  const active = document.activeElement;
  const held = host.contains(active) || go.contains(active) ? active : null;
  const wasStart = !!held?.matches('[data-plan-start], [data-plan-start-each]');
  const wasChoice = !!held?.matches('.plan-start-choice');
  const wasShip = !!held?.matches('[data-plan-ship]');
  const step = held?.closest('.plan-step')?.dataset.planStep;
  const kind = held && Object.keys(PLAN_FOCUS).find(key => held.matches(PLAN_FOCUS[key].replace(':not([disabled])', '')));
  view.workHtml = key;
  host.innerHTML = work.steps;
  go.innerHTML = work.go;
  if (foot) foot.innerHTML = work.foot;
  if (wasShip) return void go.querySelector('[data-plan-ship]')?.focus({ preventScroll: true });
  // <orc-segmented> keeps its radios in a shadow root: focus goes back to the
  // option now picked.
  if (wasChoice) {
    return void host.querySelector('.plan-start-choice')?.shadowRoot
      ?.querySelector('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
  }
  if (wasStart && !step) {
    return void (go.querySelector(PLAN_FOCUS.start) || go.querySelector('[data-plan-start-each]:not([disabled])')
      || host.querySelector(PLAN_FOCUS.start) || host.querySelector(PLAN_FOCUS_TITLE))?.focus({ preventScroll: true });
  }
  if (!step || !kind) return;
  // Start gives way to the step's run, so focus follows the step: to the
  // same control when it is still there, else to what replaced it.
  const row = host.querySelector(`.plan-step[data-plan-step="${step}"]`);
  const order = kind === 'name' ? ['name'] : kind === 'start' ? ['start', 'run', 'name']
    : kind === 'merge' ? ['merge', 'run', 'name'] : ['run', 'start', 'name'];
  (order.map(key => row?.querySelector(PLAN_FOCUS[key])).find(Boolean) || host.querySelector(PLAN_FOCUS_TITLE))
    ?.focus({ preventScroll: true });
}

async function planStart(view, number, each = false, now = false) {
  if (view.posting !== null || !view.canStart || view.historyRound
      || (view.design && view.design.stage !== 'plan')) return;
  // Step 0 is the whole plan, built in one run, or with `each` one run per step.
  const step = view.model.steps[number - 1];
  const name = each ? 'each step' : number === 0 ? 'the whole plan' : step?.title || 'this plan';
  // An agent this project cannot run would only fail at the server.
  if (view.builds?.blocker) {
    view.failures.set(number, view.builds.blocker);
    announce(`Could not start a run for ${name}${planFailure(view.builds.blocker)}`);
    return view.repaint();
  }
  view.posting = number;
  view.failures.delete(number);
  const sent = number === 0 || step?.implied ? 0 : number;
  // The plan reads Starting here and in the sidebar before the host answers.
  const hold = holdPlanStart(view.planRun, { step: sent, whole: !sent && view.model.steps.length > 1 });
  view.sync();
  announce(`Starting a run for ${name}`);
  let reply = null;
  let failure = '';
  try {
    const response = await fetch(`/runs/${encodeURIComponent(view.planId)}/planning-start`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...(sent ? { step: sent } : each ? { each: true } : {}), ...(now ? { now: true } : {}),
        ...(view.design ? { designRound: view.design.round } : {}), ...view.builds?.choices(), ...planShipChoice(view) }),
    });
    reply = await response.json().catch(() => null);
    if (!response.ok) failure = reply?.error || `the server answered ${response.status}`;
  } catch {
    failure = 'Orc could not be reached';
  }
  view.posting = null;
  // The hold outlives this page: the sidebar shows it until the run is listed.
  if (failure) planStartFailed(view.planId, hold);
  else {
    planStartAccepted(view.planId, hold, reply?.childRunId);
    refresh({ force: true });
  }
  if (!view.alive) return;
  if (failure) {
    view.failures.set(number, failure);
    announce(`Could not start a run for ${name}${planFailure(failure)}`);
  } else {
    announce(each ? 'Runs started for each step' : `Run started for ${name}`);
  }
  view.sync();
}

// Merge on a step's run: the same host checks and queue as the merge queue
// (serve.py), bound to the proof the host names for the run now.
async function planMerge(view, runId) {
  if (view.merging.get(runId)?.pending) return;
  view.merging.set(runId, { pending: true });
  view.repaint();
  let error = '';
  try {
    const found = await fetch(`/api/merge-candidates?run=${encodeURIComponent(runId)}`, { cache: 'no-store' })
      .then(response => (response.ok ? response.json() : null));
    const candidate = found?.candidates?.[0];
    if (!candidate?.eligible) error = candidate?.reason || 'Orc could not check the merge';
    else {
      const response = await fetch('/api/merge-batch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runs: [{ runId, digest: candidate.digest }] }),
      });
      const reply = await response.json().catch(() => null);
      const result = reply?.results?.[0];
      if (!response.ok || !result?.queued) error = result?.error || reply?.error || `the server answered ${response.status}`;
    }
  } catch {
    error = 'Orc could not be reached';
  }
  if (!view.alive) return;
  // A queued merge keeps Merging… until the run list shows it merging.
  view.merging.set(runId, error ? { error } : { pending: true });
  announce(error ? `Could not merge${planFailure(error)}` : 'Merge started');
  if (!error) refresh({ force: true });
  view.repaint();
}

// A run is building the plan, or about to: one that was cancelled or deleted
// leaves the plan as it was before Start. Start work's own hold is not yet
// work, so notes stay open until the host takes the launch.
const planHasWork = planRun => (planRun.meta?.relationshipChildren || []).some(row => {
  if (!row || row.mode === 'orc-plan-session' || row.held) return false;
  if (row.state === 'launching') return true;
  const child = row.state === 'launched' && row.childRunId ? runById(row.childRunId) : null;
  return Boolean(child) && child.meta?.status !== 'cancelled';
});

const planSourceKey = planRun => {
  const file = (planRun.files || []).find(entry => entry.path === PLAN_SOURCE);
  return `${planRun.id}:${planRun.meta?.planning?.designStage || ''}:${planRun.meta?.planning?.designRound || 0}:${file?.size}:${file?.mtime ?? planRun.mtime ?? ''}:${mediaSignature(planRun)}`;
};

const PLAN_CACHE_MAX = 12;
const planCache = new Map();
let activePlanPrefetch = null;

function rememberPlanCache(planId, entry) {
  planCache.delete(planId);
  planCache.set(planId, entry);
  while (planCache.size > PLAN_CACHE_MAX) planCache.delete(planCache.keys().next().value);
}

export function prefetchPlan(run) {
  const target = run && (planOf(run, runs) || run);
  if (!target?.id) return;
  const key = planSourceKey(target);
  const cached = planCache.get(target.id);
  if (cached && cached.sourceKey === key) return;
  if (activePlanPrefetch?.runId === target.id && activePlanPrefetch?.sourceKey === key) return;
  activePlanPrefetch?.controller.abort();
  const controller = new AbortController();
  const entry = { runId: target.id, sourceKey: key, controller, promise: null };
  entry.promise = (async () => {
    try {
      const response = await fetch(fileUrl(target.id, PLAN_SOURCE), { cache: 'no-store', signal: controller.signal });
      if (!response.ok) return null;
      const text = await response.text();
      if (controller.signal.aborted || !text.trim()) return null;
      const model = planModel(stripFrontMatter(text));
      const stored = { sourceKey: key, source: text, mediaSig: mediaSignature(target), model };
      rememberPlanCache(target.id, stored);
      return stored;
    } catch {
      return null;
    } finally {
      if (activePlanPrefetch === entry) activePlanPrefetch = null;
    }
  })();
  activePlanPrefetch = entry;
}

// One plan drawn into `root`. `viewer` is the run whose page or Plan tab
// this is: the plan itself, or a run the plan started.
export function planMount(root, { planRun, viewer, layout, scroller, onPainted }) {
  const view = {
    root, scroller, layout, prefix: `plan-${layout}`, planId: planRun.id, viewerId: viewer.id,
    source: '', sourceKey: '', mediaSig: '', model: null, workHtml: '', alive: true, loading: 0,
    posting: null, failures: new Map(), merging: new Map(), canStart: false, planRun, jumped: '',
    // One PR or Split: every plan opens on One PR.
    split: false,
    // Ship when done beside Start (planShipBind).
    shipDraftKey: `orc-plan-ship:${planRun.id}`,
    ship: { key: '', runId: '', live: false, view: null, on: false, saving: false, loads: 0 },
    repaint: () => planRepaintWork(view, view.planRun),
    // Repaint from the listed plan, which carries a held Start (plan-starts.js).
    sync: () => {
      view.planRun = runById(view.planId) || view.planRun;
      view.repaint();
    },
  };
  view.buildsHost = document.createElement('div');
  view.buildsHost.className = 'plan-builds';
  const buildsKey = `orc-plan-builds:${planRun.id}`;
  view.builds = mountPlanBuilds(view.buildsHost, {
    meta: planRun.meta || {}, labelId: `${view.prefix}-builds`, labelHidden: !planRun.meta?.designMode,
    draft: readSessionDraft(buildsKey), onPick: settings => saveSessionDraft(buildsKey, settings),
  });
  view.buildsHost.addEventListener('plan-builds-ready', () => { if (view.alive && view.model) view.repaint(); });
  view.notesHost = document.createElement('div');
  view.notes = mountPlanNotes({
    root, dock: view.notesHost, runId: planRun.id, meta: () => view.planRun.meta || {},
    source: () => view.source, changed: () => { if (view.alive) update(view.planRun, { id: view.viewerId }); },
  });
  // The stylesheet needs the room in view, the height of the chat box that
  // floats over the foot of the plan, and the model row's last height, which
  // the build's state keeps when it takes the row's place.
  const setSizes = () => {
    root.style.setProperty('--plan-view-h', `${scroller.clientHeight}px`);
    root.style.setProperty('--plan-chat-h', `${view.notesHost.getBoundingClientRect().height}px`);
    const row = view.buildsHost.hidden ? 0 : view.buildsHost.getBoundingClientRect().height;
    if (row) root.style.setProperty('--plan-builds-h', `${row}px`);
  };
  const sizes = new ResizeObserver(setSizes);
  sizes.observe(scroller);
  sizes.observe(view.buildsHost);
  sizes.observe(view.notesHost);
  let spyFrame = 0;
  const onScroll = () => {
    if (spyFrame) return;
    spyFrame = requestAnimationFrame(() => { spyFrame = 0; if (view.alive) planSpy(view); });
  };
  scroller.addEventListener('scroll', onScroll, { passive: true });
  // The reader's own scrolling takes the mark back from a jump.
  const onReaderScroll = () => { view.jumped = ''; };
  // Child runs can change while the plan's snapshot stays the same.
  const onRuns = () => {
    const listed = runs.find(candidate => candidate.id === view.planId);
    if (view.alive && listed) update(listed, { id: view.viewerId });
  };
  document.addEventListener('orc:runs', onRuns);
  const onPowerMode = () => { if (view.alive) update(view.planRun, { id: view.viewerId }); };
  document.addEventListener('orc:power-mode', onPowerMode);
  for (const type of ['wheel', 'touchmove', 'keydown']) scroller.addEventListener(type, onReaderScroll, { passive: true });
  root.addEventListener('change', event => {
    if (view.design && event.target.matches?.('[data-design-round]')) {
      void showDesignRound(view, event.target, () => {
        root.innerHTML = planHtml(view, view.planRun);
        planFinish(view, view.planRun);
        setSizes();
      });
    }
    if (event.target.matches?.('[data-plan-ship]')) planShipFlip(view, event.target.checked === true);
  });
  root.addEventListener('click', event => {
    const zoom = event.target.closest?.('[data-design-zoom]');
    if (zoom && event.target.tagName !== 'IMG') {
      (zoom.closest('figure') || zoom).querySelector('img')?.click();
      return;
    }
    const use = event.target.closest?.('[data-design-use]');
    if (use && view.design && view.canStart) {
      const [round, option] = use.dataset.designUse.split(':');
      return void view.notes.chooseDesign(round, option);
    }
    const share = event.target.closest?.('[data-plan-export]');
    if (share) return sharePlan(view, share);
    // An update may have finished, or started, since the page last asked.
    if (event.target.closest?.('.plan-share-menu')) refreshShareArtifact(view);
    const start = event.target.closest?.('[data-plan-start]');
    if (start && !start.hasAttribute('disabled')) {
      return void planStart(view, Number(start.dataset.planStart), false, start.hasAttribute('data-plan-start-now'));
    }
    const each = event.target.closest?.('[data-plan-start-each]');
    if (each && !each.hasAttribute('disabled')) return void planStart(view, 0, true);
    const merge = event.target.closest?.('[data-plan-merge]');
    if (merge && !merge.hasAttribute('disabled')) return void planMerge(view, merge.dataset.planMerge);
    const chat = event.target.closest?.('[data-plan-open-chat]');
    if (chat) {
      location.hash = `${encodeURIComponent(chat.dataset.planOpenChat)}/${CHAT_KEY}`;
      return;
    }
    const jump = event.target.closest?.('[data-plan-jump]');
    if (jump) return void planJump(view, jump.dataset.planJump);
    if (event.target.closest?.('[data-plan-retry]')) { emptyRetries = 0; load(view.planRun, true); }
  });
  root.addEventListener('change', event => {
    if (!event.target.matches?.('.plan-start-choice')) return;
    view.split = event.detail?.value === 'split';
    view.repaint();
  });

  const MAX_EMPTY_RETRIES = 6;
  const EMPTY_RETRY_MS = 400;
  let retryTimer = 0;
  let emptyRetries = 0;
  const clearRetry = () => {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = 0; }
  };

  async function load(run, force = false) {
    const key = planSourceKey(run);
    if (!force && key === view.sourceKey) return;
    if (!force) emptyRetries = 0;
    clearRetry();
    view.sourceKey = key;
    const nextMedia = mediaSignature(run);
    if (!force) {
      const cached = planCache.get(run.id);
      if (cached && cached.sourceKey === key && cached.mediaSig === nextMedia) {
        rememberPlanCache(run.id, cached);
        view.source = cached.source;
        view.mediaSig = cached.mediaSig;
        view.model = cached.model;
        root.innerHTML = planHtml(view, view.planRun);
        setSizes();
        planFinish(view, view.planRun);
        refreshShareArtifact(view);
        onPainted?.();
        return;
      }
    }
    const turn = ++view.loading;
    if (!view.model) root.innerHTML = '<p class="plan-loading" role="status">Loading plan…</p>';
    root.setAttribute('aria-busy', 'true');
    let text = null;
    if (!force && activePlanPrefetch?.runId === run.id && activePlanPrefetch?.sourceKey === key) {
      const prefetched = await activePlanPrefetch.promise;
      if (prefetched) text = prefetched.source;
    }
    if (text === null) {
      text = await fetch(fileUrl(run.id, PLAN_SOURCE), { cache: 'no-store' })
        .then(response => (response.ok ? response.text() : null)).catch(() => null);
    }
    if (!view.alive || turn !== view.loading) return;
    root.removeAttribute('aria-busy');
    // An empty body is either a transient mid-write read or a missing source:
    // never wipe a plan already on screen, and retry briefly so a 304 /api/runs
    // poll cannot leave the update dropped.
    if (text === null || !text.trim()) {
      view.sourceKey = '';
      if (!view.model) root.innerHTML = '<p class="plan-loading" role="status">Couldn\'t load the plan.</p><orc-button variant="ghost" size="compact" data-plan-retry>Try again</orc-button>';
      if (text !== null && emptyRetries < MAX_EMPTY_RETRIES) {
        emptyRetries += 1;
        retryTimer = setTimeout(() => { retryTimer = 0; if (view.alive) load(view.planRun, true); }, EMPTY_RETRY_MS);
      }
      return;
    }
    emptyRetries = 0;
    const latestMedia = mediaSignature(view.planRun);
    if (text === view.source && latestMedia === view.mediaSig && view.model) return;
    view.source = text;
    view.mediaSig = latestMedia;
    view.model = planModel(stripFrontMatter(text));
    rememberPlanCache(run.id, { sourceKey: key, source: text, mediaSig: latestMedia, model: view.model });
    root.innerHTML = planHtml(view, view.planRun);
    setSizes();
    planFinish(view, view.planRun);
    // A new revision may have started the saved artifact's update.
    refreshShareArtifact(view);
    onPainted?.();
  }

  function update(run, nextViewer) {
    view.planRun = run;
    view.viewerId = nextViewer.id;
    const meta = run.meta || {};
    // Nothing starts from a plan its run is rewriting.
    const open = isPlanningComplete(meta) && meta.status !== 'cancelled' && meta.remote !== true;
    view.notes.update({
      enabled: view.viewerId === run.id && open && !isPlanningClosed(meta) && !planHasWork(run),
      key: `${planSourceKey(run)}:${meta.status}:${startWorkLabel()}`,
    });
    view.revising = open && view.notes.revising;
    view.canStart = open && !view.revising;
    load(run);
    if (view.model) planRepaintWork(view, run);
  }

  update(planRun, viewer);
  planViews.add(view);
  return {
    planId: planRun.id,
    update,
    destroy() {
      view.alive = false;
      clearTimeout(view.shareExportPoll);
      view.shareDialog?.close();
      clearRetry();
      planViews.delete(view);
      view.builds.destroy();
      view.notes.destroy();
      sizes.disconnect();
      scroller.removeEventListener('scroll', onScroll);
      document.removeEventListener('orc:runs', onRuns);
      document.removeEventListener('orc:power-mode', onPowerMode);
      for (const type of ['wheel', 'touchmove', 'keydown']) scroller.removeEventListener(type, onReaderScroll);
      if (spyFrame) cancelAnimationFrame(spyFrame);
    },
  };
}

// ---------- the plan page ----------

let planPage = null;

export const planPageMounted = id => !!planPage && planPage.viewerId === id && planPage.root.isConnected;

export function mountPlanPage(run, container, scrollTop = 0) {
  unmountPlanPage();
  container.innerHTML = '<div class="plan-page" data-plan-layout="page"></div>';
  container.scrollTop = 0;
  const root = container.firstElementChild;
  planPage = planMount(root, {
    planRun: planOf(run, runs) || run, viewer: run, layout: 'page', scroller: container,
    onPainted: () => { if (scrollTop && root.isConnected) container.scrollTop = scrollTop; },
  });
  planPage.root = root;
  planPage.viewerId = run.id;
}

// The plan's own page, open when Start work's build arrives, becomes the
// build's Plan tab where it stands: Orc moves the page to the build (openRun),
// and the plan stays drawn at the reader's place instead of loading again.
export function handPlanPageOver(run) {
  const plan = planOf(run, runs);
  if (!planPage?.root.isConnected || !plan || planPage.planId !== plan.id || planPage.viewerId !== plan.id
    || pairedBuildOf(plan, runs)?.id !== run.id) return false;
  planPage.viewerId = run.id;
  planPage.update(plan, run);
  return true;
}

export function updatePlanPage(run) {
  planPage?.update(planOf(run, runs) || run, run);
}

export function unmountPlanPage() {
  planPage?.destroy();
  planPage = null;
}

if (typeof bindPlanNavigation === 'function') bindPlanNavigation({ prefetchPlan });
