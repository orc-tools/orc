// orc-ui: the plan page, which a finished planning session opens on
// (#<run>/planning/planning.html), and the same plan in the Plan tab of a
// run it started. The document reads down one column: destination, the work,
// then the record behind it, with each step's run, or its Start, on the step.
// The text box at its foot starts the work, revises the plan and follows the
// run that builds it (plan-notes.js). A design plan keeps a panel of its own
// beside the picture (planWorkPanel). Everything shown is read from
// planning/planning.mdx. A planning session's plan
// (skills/_shared/planning-session.md) lists its runs under `## Work`; a plan
// run's (skills/orc-plan/SKILL.md) says what will change, shows a mockup,
// and names what Orc assumed and left out. A plan with no `## Work` is one step.
import './plan-ship-preview.js';
import {
  PLAN_SOURCE, planBuildsDraftKey, planModel, planProjectName, planProjectPath, planProjects, planRepoUnits, planRunsByRepo, planShipOn,
} from './plan-model.js';
import { clearPlanStart, sendPlanStart } from './plan-launch.js';
import { bindPlanNavigation, refresh } from './panel-navigation.js';
import { harnessMark } from './agent-marks.js';
import { CHAT_KEY, PLANNING_PAGE, announce, artifactUrl, dotHtml, esc, externalizeLinks, fileUrl, markMockupLinks, mediaSignature, queueMode, resolveRelativeUrls, runById, runs, startWorkLabel } from './core.js';
import { chatTabAvailable } from './chat-timeline.js';
import { PHONE_MEDIA } from './layout-media.js';
import { newRequestId } from './request-id.js';
import { revealInFinder } from './finder.js';
import { loadingSceneHtml } from './loading-scene.js';
import { markdownHtml, stripFrontMatter } from './markdown-render.js';
import { linkedBuildHtml, planComputer, startLinkedPlan } from './plan-computer.js';
import { mountPlanBuilds } from './plan-builds.js';
import { designHtml, designRound, showDesignRound, typedDesignChoice } from './design-plan.js';
import { mountDocumentNotes } from './plan-notes.js';
import { readSessionDraft, saveSessionDraft } from './session-draft.js';
import { choiceItemHtml } from './push-split.js';
import { syncStack } from './stack-health.js';
import { planPageShows } from './plan-page-state.js';
export { PLAN_SOURCE, planPageShows };
import { mountPlanShare, paintShareArtifact, planShareMenu, refreshShareArtifact } from './plan-share.js';
import { effortLabel, runModelLabel } from './launch-options.js';
import { holdPlanStart } from './plan-starts.js';
import {
  describeShipPreview, loadShipWhenDone, savePlansShip, saveShipWhenDone, formatShipPreviewParts, shipWhenDoneProjectName,
  chooseDestination, destinationNeeded, destinationSentence, shipChoiceChanged,
} from './ship-when-done.js';
import { EVALS_REPORT } from './evals-state.js';
import { EVALS_MAX_CANDIDATES, evalsStartBlocker, knownLaunchModel } from './launch-selection.js';
import { compactAge, groupedPlanBuild, projectMonogramHtml } from './filters.js';
import { isPlanBuiltInRun, isPlanningClosed, isPlanningComplete, isReadOnlyRun, orderWarning, pairedBuildOf, planOf, planStepWaitLabel, presentRun, stateText } from './run-presentation.js';

import { extendPlanTools, onPlanToolsChanged, planToolExtensions } from './app-plugins.js';
export { extendPlanTools };

// The build brief beside the plan (ui/plan_check.py's BRIEF).
export const PLAN_BRIEF = 'planning/build-brief.md';

// Plugins add controls to the page and update the actions they handle.
// A renderer runs after every paint or plugin summary change with the
// plan run, the layout, the `.plan-actions` row beside the plan's title,
// `.plan-intro` above the document (null for a design), the
// `.plan-tools` row of links beside the title (null when it has none) and
// `.plan-work`, a strip under the intro that takes no room while it is empty
// (a design's panel); it owns what it adds, marking each node
// `data-plan-extension="<id>"` with the id it registered under, so
// unregistering removes its nodes and nobody else's.
const planViews = new Set();
onPlanToolsChanged(() => {
  for (const view of planViews) if (view.model) planRunExtensions(view, view.planRun);
});

function planRunExtensions(view, planRun) {
  const actions = view.root.querySelector('.plan-actions');
  const intro = view.root.querySelector('.plan-intro');
  const tools = view.root.querySelector('.plan-tools');
  const work = view.root.querySelector('.plan-work');
  if (!actions || !work) return;
  view.pluginData = JSON.stringify(planRun.meta?.planning?.pluginData);
  for (const render of planToolExtensions()) {
    try {
      render({ runId: planRun.id, meta: planRun.meta || {}, layout: view.layout, own: view.viewerId === planRun.id, actions, intro, tools, work });
    } catch (error) {
      console.error('plan tools extension', error);
    }
  }
}

const PLAN_CHECK_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>';

// ---------- pure helpers (tests/test-plan-page.js runs them) ----------

// A step no run has taken, which the reader can start.
const planStepOpen = step => step.state === 'todo' || step.state === 'failed';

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
      heldOn: Array.isArray(row.heldOn) ? row.heldOn : [], skip: row.skip || null,
      // A stacked step builds on the branch of the steps it waits on.
      stackedOn: Array.isArray(row.stackedOn) ? row.stackedOn : [] };
    const number = Number.isInteger(row.planStep) ? row.planStep : states.length === 1 ? 1 : 0;
    // A run for one repository's steps stands for each of them.
    const covers = Array.isArray(row.planCovers) ? row.planCovers.filter(at => at >= 1 && at <= states.length) : [];
    // A whole-plan launch that failed is told once, above the steps.
    if (row.planWhole === true && row.state === 'failed') wholeError = row.error || ' ';
    else if (row.planWhole === true) {
      wholeLaunching ||= row.state === 'launching';
      states.forEach(step => step.runs.push(entry));
    }
    else if (covers.length) covers.forEach(at => states[at - 1].runs.push(entry));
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
    else if (last?.skip) { step.state = 'skipped'; step.skip = last.skip; }
    // A step that waits on another starts by itself once that run reaches Ship.
    else if (last?.launch === 'waiting') { step.state = 'waiting'; step.waitsOn = last.waitsOn; step.heldOn = last.heldOn; }
    else if (last?.launch === 'failed') { step.state = 'failed'; step.error = last.error; }
    step.cancelled = step.runs.findLast(entry => entry.run?.meta?.status === 'cancelled') || null;
    // Only runs that still stand for the step are listed under it.
    step.runs = live.filter(entry => entry.run);
  }
  // A waiting step holds while a step it waits on has no run.
  for (const number of states.flatMap(step => step.heldOn || [])) if (states[number - 1]) states[number - 1].held = true;
  // Until one step starts, the whole plan is the next thing to start.
  const fresh = states.length > 1 && states.every(planStepOpen);
  const next = !fresh && states.find(planStepOpen);
  if (next) next.next = true;
  // A run for the whole plan on its way shows once, where its Start was.
  const wholeStarting = wholeLaunching && states.every(step => step.state === 'starting');
  return { steps: states, loose, whole: fresh, wholeError: fresh ? wholeError : '', wholeStarting };
}

export function planProgress(steps, units = null) {
  const counted = steps.filter(step => step.state !== 'skipped');
  const total = counted.length;
  const skippedOf = list => list.filter(step => step.state === 'skipped').length;
  // A plan that opened runs across repositories counts runs, as its group
  // does: one per step, or one per repository when its steps share runs.
  if (steps.length > 1 && steps.some(step => step.repo)) {
    const leads = units ? units.map(unit => steps[unit[0] - 1]) : steps;
    const skipped = skippedOf(leads);
    const count = key => leads.filter(step => step.state === key).length;
    const [working, waiting, done] = [count('active'), count('waiting'), count('done')];
    if (working || waiting || done) {
      return [`${working} of ${leads.length - skipped} runs working`, done && `${done} done`, waiting && `${waiting} waiting`,
        skipped && `${skipped} skipped`].filter(Boolean).join(' · ');
    }
  }
  const skipped = skippedOf(steps);
  if (!total) return `All ${skipped} steps skipped`;
  const started = counted.filter(step => !planStepOpen(step)).length;
  const done = counted.filter(step => step.state === 'done').length;
  const all = total === 1 ? '1 step' : `All ${total} steps`;
  // Until a first run is listed, starting is all that is happening.
  const progress = started && counted.every(step => planStepOpen(step) || step.state === 'starting') ? 'Starting work'
    : steps.length === 1 ? (done ? 'Work done' : started ? 'Work started' : 'Ready to start')
    : !started ? (total === 1 ? '1 step, not started' : `${total} steps, none started`)
    : done === total ? `${all} done`
    : started === total ? `${all} started`
    : `${started} of ${total} steps started`;
  return skipped ? `${progress} · ${skipped} skipped` : progress;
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
  if (here) return '<div class="plan-step-here">This run</div>';
  const shown = presentRun(entry.run).state;
  const title = entry.run.meta?.title || entry.id;
  const call = planChatCall(shown);
  const merge = view && call?.merge ? planMergeHtml(entry, view, steps) : '';
  // Until then, a stacked step says whose branch it builds on.
  const below = !merge && planMergeHold(entry, steps);
  const stacked = below ? `<div class="plan-step-hold">Builds on step ${below}'s branch</div>` : '';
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
    return `<orc-button variant="primary" size="compact" disabled>Merge<span class="sr-only"> ${name}</span></orc-button><div class="plan-step-hold">Merges once step ${held} merges</div>`;
  }
  if (state?.pending) return `<orc-button variant="primary" size="compact" disabled data-plan-merging><span class="status-spinner" aria-hidden="true"></span>Merging…</orc-button>`;
  return `<orc-button variant="primary" size="compact" data-plan-merge="${esc(entry.id)}">Merge<span class="sr-only"> ${name}</span></orc-button>${state?.error ? `<div class="plan-step-error" role="alert">Could not merge${esc(planFailure(state.error))}</div>` : ''}`;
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
  return `<div class="plan-step-talk">${verb} ${esc(note.peerLabel)}: <q>${esc(note.text || '')}</q>${status ? ` · <span class="plan-step-talk-state">${esc(status)}</span>` : ''}</div>`;
}

// The PR a step gets when the plan is split, and the PR a step that waits
// stacks on: Split draws the PRs you will get on the steps themselves.
const PLAN_PR_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="4" cy="3.5" r="1.6"/><circle cx="4" cy="12.5" r="1.6"/><circle cx="12" cy="12.5" r="1.6"/><path d="M4 5.1v5.8M12 10.9V7a3 3 0 0 0-3-3H7"/></svg>';
// In a plan across repositories the PRs follow its runs: one per step, or
// with One per repo one per repository, its steps sharing it. A wait in the
// same repository stacks on that PR; across repositories it waits its turn.
export function planStepPrHtml(step, units = null, steps = []) {
  const prOf = number => (units ? units.findIndex(unit => unit.includes(number)) + 1 : number);
  const own = prOf(step.number);
  const across = units || steps.some(other => other.repo);
  const sameRepo = number => (steps[number - 1]?.repo || '') === (step.repo || '');
  const waits = [...new Set((step.waitsOn || []).map(prOf))].filter(pr => pr && pr !== own);
  const stacked = waits.filter(pr => !across || sameRepo(units ? units[pr - 1][0] : pr));
  const after = waits.filter(pr => !stacked.includes(pr));
  const on = [stacked.length && `on PR ${stacked.join(', ')}`, after.length && `after PR ${after.join(', ')}`]
    .filter(Boolean).map(text => ` <small>${text}</small>`).join('');
  return `<span class="plan-step-pr">${PLAN_PR_ICON}<b>PR ${own}</b>${on}</span>`;
}

// "step 2", or "steps 1 and 3" for a run that builds one repository's steps.
const planUnitName = unit => (unit.length > 1
  ? `steps ${unit.slice(0, -1).join(', ')} and ${unit.at(-1)}` : `step ${unit[0]}`);

// A step's small Start, at the end of its name's line. It names itself from
// its own text, so the step rides along for a reader who cannot see which
// row it sits in. With One per repo it starts its repository's steps.
const planStepStartHtml = (step, name, off, unit = null) => (unit && unit.length > 1
  ? `<orc-button variant="ghost" size="compact" data-plan-start="${step.number}" data-plan-group${off ? ' disabled' : ''}>Start<span class="sr-only"> ${planUnitName(unit)}</span></orc-button>`
  : `<orc-button variant="ghost" size="compact" data-plan-start="${step.number}"${unit ? ' data-plan-group' : ''}${off ? ' disabled' : ''}>Start<span class="sr-only"> step ${step.number}: ${esc(name)}</span></orc-button>`);

// Skip on a step that has not opened, and Undo in its place once skipped. A
// run that builds several steps is skipped whole.
function planStepSkipHtml(step, name, unit) {
  const [key, label] = step.state === 'skipped' ? ['unskip', 'Undo'] : ['skip', 'Skip'];
  const shared = unit?.length > 1;
  const what = shared ? planUnitName(unit) : `step ${step.number}: ${name}`;
  return `<orc-button variant="ghost" size="compact" data-plan-${key}="${step.number}"${shared ? ' data-plan-group' : ''}>${label}<span class="sr-only"> ${key === 'unskip' ? 'skipping ' : ''}${esc(what)}</span></orc-button>`;
}

// What follows "Waiting on step 2": that it starts by itself, or why it
// cannot while a step it waits on has no run.
function planWaitNote(step, steps) {
  const held = step.heldOn || [];
  if (!held.length) return 'starts by itself';
  if (held.length > 1) return `${planUnitName(held)} have no run`;
  const ahead = steps[held[0] - 1];
  return `${step.waitsOn.length > 1 ? planUnitName(held) : 'which'} ${ahead?.state === 'failed' ? 'could not start'
    : ahead?.cancelled ? 'was cancelled' : 'has no run'}`;
}

// Every part of one step that follows its run: its state, the PR and the
// buttons beside its name (`pr`, `aside`), the lines under it (`lines`), and
// its Start when it is the one the page's primary button starts (`primary`).
function planStepParts(step, view, { count, whole, wholeStarting, steps, split, opening, units, grouped, size = '' }) {
  const single = count === 1;
  const name = step.title || 'this plan';
  // While Orc revises the plan its Starts stay in place, greyed out.
  const busy = view.posting !== null || view.revising;
  const open = planStepOpen(step);
  // With One per repo a repository's steps share a run, started from the
  // first of them; the others carry no Start of their own.
  const unit = grouped ? units.find(entry => entry.includes(step.number)) : null;
  const lead = !unit || unit[0] === step.number;
  // While the whole plan is what starts, its one button is the only Start.
  const startable = (view.canStart || view.revising) && !whole && open && lead;
  const label = single ? startWorkLabel() : unit ? `Start ${planUnitName(unit)}` : `Start step ${step.number}`;
  // Split, and One per repo before anything starts, give each run a Start on
  // its row, so any one can go first, built from main.
  const rows = split || (grouped && (whole || opening || wholeStarting));
  // Once a step has started on its own, the next step's Start is the page's
  // one primary button, and a later step keeps a small Start for work that can
  // run alongside.
  const primary = startable && step.next && !single && !rows
    ? `<orc-button variant="primary"${size} data-plan-start="${step.number}"${unit ? ' data-plan-group' : ''}${busy ? ' disabled' : ''}>${label}</orc-button>` : '';
  // While runs open, the other Starts fade out, and the step pressed reads
  // Starting… where its Start was until its run is listed.
  const rowStarting = rows && step.state === 'starting' && !wholeStarting;
  const skippable = view.canSkip && lead
    && (step.state === 'waiting' || (step.held && open) || (step.state === 'skipped' && step.skip.undo));
  const starter = rowStarting ? (lead ? planStartingButton('variant="ghost" size="compact"') : '')
    : rows ? ((open || wholeStarting) && lead ? planStepStartHtml(step, name, busy || opening || wholeStarting, unit) : '')
    : startable && !step.next ? planStepStartHtml(step, name, busy, unit) : '';
  const repo = step.repo ? `<span class="plan-step-repo" title="${esc(step.repo)}">${projectMonogramHtml(step.repo)}<span class="plan-step-repo-name"><span class="sr-only">in </span>${esc(step.repo)}</span></span>` : '';
  // A step that waits starts by itself once the run it waits on reaches Ship.
  const waiting = step.state === 'waiting' && lead
    ? `<div class="plan-step-run plan-step-waiting"><span class="dot" data-state="waiting" aria-hidden="true"></span><span class="plan-step-run-state">${esc(planStepWaitLabel(step))}</span><span class="plan-step-run-title">${esc(planWaitNote(step, steps))}</span></div>` : '';
  const skipped = step.state === 'skipped'
    ? `<div class="plan-step-run"><span class="plan-step-run-state">Skipped</span><span class="plan-step-run-title">${lead ? 'opens no run' : `with step ${unit[0]}`}</span></div>` : '';
  // The run whose cancelling holds the steps behind it: Restore is there.
  // Start builds from main, so the line names no branch it builds on.
  const cancelled = lead && open && step.held && step.cancelled
    ? planRunLine({ ...step.cancelled, stackedOn: [] }, step.cancelled.id === view.viewerId) : '';
  // A step its repository's run builds alongside the first names that run
  // once, rather than listing it again.
  const shared = !lead && !open && !skipped
    ? `<div class="plan-step-shared">In step ${unit[0]}'s run and PR</div>` : '';
  const listed = lead ? step.runs : [];
  const runLines = listed.map(entry => planRunLine(entry, entry.id === view.viewerId, view, steps)).join('');
  const talk = listed.map(entry => planNoteHtml(entry.run?.meta?.runNote)).join('');
  const failure = !single ? planStepFailure(step, view) : '';
  const skipFailure = view.skipFailures.has(step.number)
    ? `<div class="plan-step-error" role="alert">${esc(view.skipFailures.get(step.number))}</div>` : '';
  return {
    name, repo, primary,
    state: step.state === 'todo' && step.next && !rows ? 'next' : step.state,
    pr: split || grouped ? planStepPrHtml(step, grouped ? units : null, steps) : '',
    aside: `${starter}${skippable ? planStepSkipHtml(step, name, unit) : ''}`,
    lines: `${runLines}${shared}${talk}${cancelled}${waiting}${skipped}`,
    // A plan of one step says so where its Start was instead (planWorkNow).
    opening: step.state === 'starting' && !wholeStarting && !single && !rows && lead,
    failure, skipFailure,
  };
}

// A step in a design's panel, under its own name.
function planStepHtml(step, view, drawn) {
  const parts = planStepParts(step, view, drawn);
  // With a PR and a Start on the name's line, the repository takes the line below.
  const head = step.implied ? ''
    : `<div class="plan-step-head"><button type="button" class="plan-step-name" data-plan-jump="${view.prefix}-step-${step.number}">${esc(parts.name)}</button>${parts.pr || parts.repo}${parts.aside}</div>${parts.pr ? parts.repo : ''}`;
  return `<li class="plan-step" data-state="${parts.state}" data-plan-step="${step.number}">
    <span class="plan-step-mark" aria-hidden="true">${step.state === 'done' ? PLAN_CHECK_ICON : step.number}</span>
    <div class="plan-step-body">
      ${head}${parts.lines}${parts.opening ? planStartingButton('variant="ghost" size="compact"') : ''}${parts.failure}${parts.skipFailure}${parts.primary}
    </div>
  </li>`;
}

const planStepFailure = (step, view) => (step.state === 'failed' || view.failures.has(step.number)
  ? `<div class="plan-step-error" role="alert">Could not start a run${esc(planFailure(view.failures.get(step.number) || step.error))}</div>` : '');

// What Start's menu offers, the choice a plan opens on first. In Queue mode
// every build waits for its turn unless you start it now; otherwise it starts
// at once unless you queue it behind its project's builds.
const planStartChoices = many => (queueMode()
  ? [{ value: 'queue', label: many ? 'Queue runs' : 'Queue run', line: many ? 'Wait their turn in the queue' : 'Waits its turn in the queue' },
    { value: 'start', label: 'Start now', line: many ? 'Skip the queue' : 'Skips the queue' }]
  : [{ value: 'start', label: many ? 'Start runs' : 'Start run', line: many ? 'Start now, beside other runs' : 'Starts now, beside other runs' },
    { value: 'queue', label: many ? 'Queue runs' : 'Queue run', line: many ? 'Go one at a time in each project' : 'Waits for this project’s builds' }]);

// The choice Start sends. A pick lasts until the page closes or the mode changes.
const planStartPick = view => view.startPick || planStartChoices()[0].value;

// The field planning-start takes for the pick, or '' for what the mode does.
const planStartTiming = view => {
  const pick = planStartPick(view);
  return pick === planStartChoices()[0].value ? '' : pick === 'queue' ? 'queue' : 'now';
};

// Start as a split button: a pick in its menu renames the main half, which
// starts or queues on the next press (push-split.js works the same way). It is
// a plain button where there is nothing to choose: Split's runs always queue
// in Queue mode, and a plan with no project has no builds to wait for.
function planStartHtml(view, attrs, { count = 1, each = false, disabled = false } = {}) {
  const size = view.design ? '' : ' size="compact"';
  if (view.destination) {
    const label = view.posting !== null ? 'Starting…' : startWorkLabel(1, !!view.destination.options?.queueMode);
    return `<orc-button variant="primary"${size} ${attrs}${disabled || view.computer.blocked ? ' disabled' : ''}>${label}</orc-button>`;
  }
  const off = disabled ? ' disabled' : '';
  const plain = queueMode() ? each : !!view.planRun.meta?.noProject;
  const pick = plain ? planStartChoices()[0].value : planStartPick(view);
  const label = pick === 'start' && queueMode() && count === 1 ? 'Start now' : startWorkLabel(count, pick === 'queue');
  const button = `<orc-button${plain ? ' class="plan-start-all"' : ''} variant="primary"${size} ${attrs}${off}>${label}</orc-button>`;
  if (plain) return button;
  const items = planStartChoices(count > 1).map(choice => choiceItemHtml({ ...choice, dataKey: 'plan-start-pick', checked: choice.value === pick }));
  return `<orc-split-button class="plan-start-all plan-start-split" label="When to start" menu-label="Choose when to start"${off}>${button}${items.join('')}</orc-split-button>`;
}

// The split button places its menu from its arrow. This one starts at the
// button's own left edge, so it stays over the card.
function planStartMenuAlign(split) {
  split.style.removeProperty('--plan-start-menu-shift');
  const menu = split.menu?.shadowRoot?.querySelector('[part~="menu"]');
  if (!menu) return;
  const shift = split.getBoundingClientRect().left - menu.offsetLeft;
  if (shift < 0) split.style.setProperty('--plan-start-menu-shift', `${shift}px`);
}

// Where Start was pressed, until the run it launched is listed.
const planStartingButton = (attrs = 'variant="primary"', queueing = false) =>
  `<orc-button ${attrs} disabled data-plan-starting><span class="status-spinner" aria-hidden="true"></span>${queueing ? 'Queueing…' : 'Starting…'}</orc-button>`;

// Start's row: Start on the left, Ship when done on the
// right. The switch keeps its place from Start through Starting… to the
// build's Open Chat, so nothing moves when it is flipped or Start is pressed.
const planStartRow = (view, buttons, starting = false) =>
  `<div class="plan-start-row">${buttons}${planShipHtml(view, starting)}</div>`;

// The switch's name: before Start it says when the choice covers every run
// Start opens; otherwise it stays Ship when done.
const planShipLabel = view => (!view.ship.live && view.startRuns > 1
  ? 'Ship each run when done' : 'Ship when done');


function planShipHtml(view, held = false) {
  const { ship, destination } = view;
  if (destination) held ||= view.computer.blocked || view.posting !== null;
  if (!ship.view || ship.view.available === false) return '';
  const label = planShipLabel(view);
  const project = planShipProjects(view).map(shipWhenDoneProjectName).filter(Boolean).join(' and ') || 'this project';
  const scope = ship.live ? 'Changes affect only this run. Your saved choice stays the same.'
    : ['Orc saves your choice for every plan in ' + project + '.', shipChoiceChanged(ship.view.projectChoices, ship.on)].filter(Boolean).join(' ');
  // The plan owns the saved switch, but the selected checkout decides what ships.
  const preview = destination ? destination.options?.shipPreview || { loading: true } : ship.view;
  const outcome = formatShipPreviewParts(describeShipPreview(preview).compareOn);
  const many = !ship.live && view.startRuns > 1;
  const detail = (ship.on ? '' : many ? 'Each run waits at Ship. If enabled: ' : 'Wait at Ship. If enabled: ') + outcome
    + (many ? ` This applies to each of the ${view.startRuns} runs.` : '')
    + (ship.on ? ' Turn off to decide at Ship.' : '') + ' ' + scope;
  return `<orc-plan-ship-preview class="plan-ship" data-detail="${esc(detail)}"><orc-switch data-plan-ship label="${esc(label)}" description="${esc(detail)}"${ship.on ? ' checked' : ''}${held ? ' disabled' : ''}></orc-switch><button type="button" data-plan-ship-help aria-label="Shipping details" aria-description="${esc(detail)}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.4 2.3-2.4 3.8"/><path d="M12 17h.01"/></svg></button></orc-plan-ship-preview>`;
}

function planShipAfterHtml(view) {
  const { ship } = view;
  if (!ship.view || ship.view.available === false) return '';
  const errorText = ship.error
    ? `Could not change ${planShipLabel(view)}${planFailure(ship.error)}`
    : ship.on && ship.view.error
      ? `Ship when done stopped${planFailure(ship.view.error)}`
      : ship.saveFailed
        ? 'Orc could not save this choice for the project’s next plans.'
        : '';
  const goes = ship.on && !view.destination ? destinationSentence(ship.view.destination) : '';
  return (goes ? `<p class="plan-ship-goes">${esc(goes)} <button type="button" data-plan-ship-change aria-label="Change where this ships">Change</button></p>` : '')
    + (errorText ? `<p class="plan-ship-error" role="alert">${esc(errorText)}</p>` : '');
}

const planShipProjects = view => planProjects(view.ship.view, view.planRun.meta);

const planStartWithPreview = (view, buttons, starting = false) =>
  `${planStartRow(view, buttons, starting)}${planShipAfterHtml(view)}`;

const planShipMetaSig = (planRun, build) => {
  const m = (build || planRun)?.meta || {};
  return `${m.mainRepoPath || ''}|${m.mergeBranch || ''}|${m.prUrl || ''}|${m.baseBranch || ''}|${m.defaultBranch || ''}|${m.phase || ''}|${m.status || ''}`;
};

// Point the switch at `runId`: the plan before Start, the build after.
// `live` says the build is listed, so a flip is saved at once.
function planShipBind(view, runId, live, metaSig = '') {
  const ship = view.ship;
  const key = `${runId}:${live}`;
  if (ship.key === key) {
    if (ship.metaSig !== metaSig && ship.view) {
      ship.metaSig = metaSig;
      planShipReload(view);
    }
    return;
  }
  clearTimeout(ship.retry);
  Object.assign(ship, { key, runId, live, metaSig, view: null, error: '', saveFailed: false });
  planShipLoad(view);
}

const PLAN_SHIP_RETRY_MS = [1000, 2000, 5000, 10000];

// Read what Orc holds and set the switch from it. The switch shows only once
// Orc has answered, so a failed read is tried again until it does.
function planShipLoad(view, attempt = 0) {
  const ship = view.ship;
  const asked = ++ship.loads;
  loadShipWhenDone(ship.runId).then(found => {
    if (!view.alive || ship.loads !== asked) return;
    if (!found) {
      if (ship.view) return;
      ship.retry = setTimeout(() => {
        if (view.alive && ship.loads === asked) planShipLoad(view, attempt + 1);
      }, PLAN_SHIP_RETRY_MS[Math.min(attempt, PLAN_SHIP_RETRY_MS.length - 1)]);
      return;
    }
    const state = () => JSON.stringify([ship.view, ship.on]);
    const shown = state();
    ship.view = found;
    // A flip Orc could not save still goes with this page's Start.
    if (!ship.saveFailed) ship.on = planShipOn({ live: ship.live, found });
    if (state() !== shown) view.repaint();
  });
}

function planShipReload(view) {
  if (view.ship.runId && !view.ship.saving) planShipLoad(view);
}

// Ask where the plan's new projects go. False when the person cancels or Orc
// could not ask.
async function planShipAsk(view, change = false) {
  const ship = view.ship;
  const { runId } = ship;
  try {
    const answer = await chooseDestination({ run: runId }, { change });
    if (!answer || !view.alive || ship.runId !== runId) return false;
    ship.view = { ...ship.view, destination: answer };
    return true;
  } catch (error) {
    ship.error = error.message;
    return false;
  }
}

async function planShipFlip(view, on) {
  const ship = view.ship;
  if (!ship.view || ship.saving || on === ship.on) return;
  if (on && !view.destination && destinationNeeded(ship.view.destination)) {
    ship.error = '';
    ship.saving = true;
    // The press moved the switch; it waits off until the window is answered.
    const control = view.root.querySelector('[data-plan-ship]');
    if (control) control.checked = false;
    const answered = await planShipAsk(view);
    ship.saving = false;
    if (!view.alive) return;
    if (!answered) return view.repaint();
  }
  ship.on = on;
  ship.error = '';
  if (!ship.live) {
    ship.saveFailed = false;
    // An answer already on its way was read before this flip.
    ship.loads += 1;
    const saving = savePlansShip(ship.runId, on, 'plan');
    view.repaint();
    const saved = await saving;
    const builds = view.startRuns > 1 ? 'these builds' : 'this build';
    announce(saved
      ? `${planShipLabel(view)} ${on ? 'on' : 'off'} for ${builds} and the project’s other plans.`
      : 'Orc could not save Ship when done for the project’s next plans.');
    if (!view.alive || ship.live || ship.on !== on) return;
    if (saved) return planShipReload(view);
    ship.saveFailed = true;
    return view.repaint();
  }
  ship.saving = true;
  view.repaint();
  const { error, view: saved } = await saveShipWhenDone(ship.runId, on);
  ship.saving = false;
  if (!view.alive) return;
  if (error) {
    ship.on = !on;
    ship.error = error;
    announce(`Could not change ${planShipLabel(view)}${planFailure(error)}`);
  } else {
    ship.view = saved;
    ship.on = !!saved.enabled;
    announce(on ? 'Ship when done on.' : 'Ship when done off.');
  }
  view.repaint();
}

// What Start work sends for the switch: nothing before it has loaded, so Orc
// uses the choice it holds.
const planShipChoice = ({ ship }) => (ship.live || !ship.view || ship.view.available === false ? {} : { autoMerge: ship.on });

const planFailure = reason => (reason ? `: ${String(reason).replace(/[.\s]+$/, '')}.` : '.');

// Once the build paired with the plan starts, its state and model take the
// place of the launch settings, with Open Chat where Start was. Once the build
// is done or waiting on you, its Open Chat becomes the call to go there.
const agentOf = meta => harnessMark(meta.harness)?.[0] || 'Claude';
function planBuilding(build) {
  const meta = build.meta || {};
  if (meta.route === 'evals') return {
    title: 'Comparing builds', call: null, takes: false,
    state: '<span class="plan-building-label">Comparing builds</span>',
    go: `<a href="#${encodeURIComponent(build.id)}/${EVALS_REPORT}">Open comparison</a>`,
  };
  const shown = presentRun(build).state;
  const call = planChatCall(shown);
  return {
    title: call ? call.title : shown.key === 'queued' ? 'Queued' : 'Building', call,
    // A question is answered in Chat, and a run that has ended takes no more.
    takes: ['working', 'idle', 'paused'].includes(shown.key) && !call && !isReadOnlyRun(meta) && chatTabAvailable(build),
    state: `${dotHtml(meta)}<span class="plan-building-label state-${esc(shown.key)}"${call ? ` data-tone="${call.tone}"` : ''}>${esc(call?.label || stateText(shown))}</span><span class="plan-building-model">· ${esc(runModelLabel(meta, agentOf(meta)))}</span>`,
    go: size => (call ? planChatButtonHtml(call, build.id, size)
      : `<orc-button variant="ghost"${size} data-plan-open-chat="${esc(build.id)}">Open Chat</orc-button>`),
  };
}

// The same, stacked in a design's panel.
const planBuildingHtml = (building, view) => (typeof building.go === 'string' ? building.go
  : `<div class="plan-building"${building.call ? ` data-tone="${building.call.tone}"` : ''}>
    <p class="plan-building-state">${building.state}</p>
    ${building.call ? `<p class="plan-building-call">${esc(building.call.text)}</p>` : ''}${planStartWithPreview(view, building.go(''))}
  </div>`);

// Who wrote a design, under the panel's heading.
function planPlannedHtml(meta) {
  const raw = meta?.launchModel || meta?.orchestratorModel || meta?.model;
  if (!raw) return '';
  const entry = knownLaunchModel(meta?.harness, raw);
  const label = entry?.[1]
    ? [entry[1], effortLabel(meta?.launchEffort)].filter(Boolean).join(' · ')
    : runModelLabel({ launchModel: raw, launchEffort: meta?.launchEffort }, '');
  return label ? `<p class="plan-work-planned" data-plan-planned>Planned by ${esc(label)}</p>` : '';
}

// What a design was made with, and where notes on it go, once its build has
// started. A plan its own run builds was planned on the model that builds it.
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

// Everything the plan's work says and offers now, for the text box and the
// document's steps (planPageWork) or a design's panel (planPanelWork).
function planWorkNow(view, planRun) {
  const meta = planRun.meta || {};
  const { steps, loose, whole, wholeError, wholeStarting } = planStepStates(view.model.steps, planLaunches(planRun),
    id => (id === planRun.id ? planRun : runs.find(candidate => candidate.id === id)));
  const agent = agentOf(meta);
  const project = planProjectName(meta);
  const offered = (view.canStart || view.revising) && steps.some(planStepOpen);
  // From Start until the build is listed everything stays where it was: the
  // model and One PR / Split stay, greyed, and only Start changes.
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
  planShipBind(view, build ? build.id : planRun.id, !!build, planShipMetaSig(planRun, build));
  view.buildsHost.hidden = !chosen || buildOnly;
  view.buildsHost.inert = launching || view.posting !== null;
  // A plan across repositories builds each repository's steps in one run
  // (One per repo) or each step in its own (Split).
  const { units, canGroup } = planRunsByRepo(steps, planProjectPath(meta));
  const perRepo = !!units;
  // Only a run that still stands for its steps fixes how the rest start.
  const startedByRepo = planLaunches(planRun).some(row => row?.planByRepo === true
    && (row.state === 'launching' || row.state === 'waiting' || row.skip
      || steps.some(step => step.runs.some(entry => entry.id && entry.id === row.childRunId))));
  const opened = perRepo && steps.some(step => !planStepOpen(step) && step.state !== 'skipped');
  // Until a step has a run, a plan asks how it is built: One PR (One per
  // repo across repositories), one run for every step or repository, or
  // Split, one run and PR per step, drawn as a PR on each step. The one
  // button below says what it opens.
  const held = view.posting !== null || view.revising ? ' disabled' : '';
  const offerWhole = whole && (view.canStart || view.revising) && !wholeStarting;
  // The choice stays drawn while row Starts open runs, from the press until
  // the first run is listed, so the panel holds still and nothing starts twice.
  const opening = (view.split || perRepo) && steps.length > 1 && steps.some(step => step.state === 'starting')
    && steps.every(step => planStepOpen(step) || step.state === 'starting');
  const deciding = offerWhole || opening || wholeStarting;
  const choice = deciding && (!perRepo || canGroup);
  const split = choice ? view.split : perRepo && deciding;
  // Once a run is open the choice is made: the steps left keep their Starts.
  const grouped = canGroup && (choice ? !view.split : startedByRepo);
  // How many runs Start opens, which its label and Ship when done's both say.
  view.startRuns = grouped ? units.length : split ? steps.length : 1;
  const follows = offered && orderWarning(meta);
  const order = follows ? `<p class="plan-start-note plan-start-order">${esc(follows)}.</p>` : '';
  const ended = meta.status === 'cancelled' ? '<p class="plan-start-note">This plan was cancelled, so it starts no more work.</p>'
    : opened ? `<p class="plan-start-note">The plan opened one run per ${grouped ? 'repository' : 'step'}. Each opens its own PR.</p>` : '';
  const toggle = choice && !view.destination
    ? `<orc-segmented class="plan-start-choice" label="How the plan is built" value="${split ? 'split' : 'one'}"${opening || wholeStarting ? ' inert' : ''}><button type="button" value="one">${canGroup ? `One per repo · ${units.length} PRs` : 'One PR'}</button><button type="button" value="split">Split · ${steps.length} PRs</button></orc-segmented>` : '';
  const size = view.design ? '' : ' size="compact"';
  const starting = attrs => ({ html: planStartingButton(`${attrs}variant="primary"${size}`, view.queueing), held: true });
  // The one Start for the whole plan, and whether Ship when done waits with it.
  // A plan of one step has no choice to make: its Start stands in for the step.
  const only = steps.length === 1 ? steps[0] : null;
  const start = wholeStarting ? starting('class="plan-start-all" ')
    : only ? (only.state === 'starting' ? starting('')
      : (view.canStart || view.revising) && planStepOpen(only)
        ? { html: planStartHtml(view, `data-plan-start="${only.number}"`, { disabled: !!held }), held: false } : null)
    : split && choice
      // Each step's own Start starts just its PR (planStepParts).
      ? { html: planStartHtml(view, 'data-plan-start-each', { count: view.startRuns, each: true, disabled: !!held || opening }), held: opening }
      // Across repositories the whole plan opens a run per repository, which
      // is a run per step when no two steps share one.
      : offerWhole || ((grouped || split) && opening)
        ? { html: planStartHtml(view, 'data-plan-start="0"', { count: view.startRuns, disabled: !!held || opening }), held: opening } : null;
  const failure = only ? planStepFailure(only, view)
    : whole && (view.failures.has(0) || wholeError)
      ? `<div class="plan-step-error" role="alert">Could not start a run${esc(planFailure((view.failures.get(0) || wholeError).trim()))}</div>` : '';
  const others = loose.length
    ? `<div class="plan-loose"><h3>Also started from this plan</h3>${loose.map(entry => planRunLine(entry, entry.id === view.viewerId)).join('')}</div>` : '';
  const canEval = !buildOnly && chosen && view.canStart && !view.revising && !launching && !perRepo && !split
    && !meta.noProject && !view.historyRound && (steps.length === 1 || whole);
  view.computer?.offer(!meta.planning?.prototype && !meta.noProject && !perRepo && !split
    && (steps.length === 1 || whole) && !view.historyRound);
  planOfferEval(view, Boolean(canEval) && (!view.destination || !view.computer.blocked), !buildOnly && launching);
  return {
    planRun, meta, steps, agent, project, offered, launching, chosen, build, buildOnly, perRepo, grouped, opened,
    order, ended, toggle, start, failure, others,
    building: build ? planBuilding(build) : null,
    progress: planProgress(steps, grouped ? units : null),
    // Keep one shared description beside Start, or by the remaining steps
    // once their individual Start buttons are the only way to launch.
    handoff: offered ? '<p class="plan-start-note plan-start-notes" hidden></p>' : '',
    drawn: { count: steps.length, whole, wholeStarting, steps, split, opening, units, grouped, size },
  };
}

// Add model to compare, while a comparison can start. `hold` keeps it where it
// is until the build replaces the row.
function planOfferEval(view, canEval, hold) {
  view.canEval = canEval;
  if (canEval && !view.compareButton.parentNode) view.comparePlace.append(view.compareButton);
  else if (!canEval && !hold) view.compareButton.remove();
  if (!canEval) view.evalDialog?.close();
  else view.refreshJudge?.();
}

// A design's panel: the steps, the build settings, then Start, or the build's
// state in its place.
function planPanelWork(view, planRun) {
  if (view.receipt) {
    view.buildsHost.hidden = true;
    return { steps: '', go: linkedBuildHtml(view), foot: '' };
  }
  const work = planWorkNow(view, planRun);
  const { steps, start, building } = work;
  const foot = building ? planBuildingFoot(planRun) : '';
  const heading = text => `<h2 class="plan-work-title" tabindex="-1">${esc(text)}</h2>`;
  if (work.buildOnly) return { steps: heading(building.title), go: planBuildingHtml(building, view), foot };
  const planned = planPlannedHtml(work.meta);
  const head = planned ? `<div class="plan-work-head">${heading(work.progress)}${planned}</div>` : heading(work.progress);
  // Until the settings load, a line names the agent Start builds on.
  const note = (work.offered || work.launching) && !work.chosen && !work.opened
    ? (work.perRepo ? `<p class="plan-start-note">Start opens one run per ${work.grouped ? 'repository' : 'step'} on ${esc(work.agent)}, each with its own PR. A step that waits starts by itself.</p>`
      : `<p class="plan-start-note">Start opens a change run${work.project ? ` in ${esc(work.project)}` : ''} on ${esc(work.agent)}, with this plan as its settled brief.</p>`)
    : work.ended;
  const bySteps = steps.length > 1 && !start;
  return {
    steps: steps.length < 2 && !steps[0]?.runs?.length ? '' : `${head}${work.toggle}${bySteps ? work.handoff : ''}
    <ol class="plan-steps" data-count="${steps.length}" aria-label="Steps">${steps.map(step => planStepHtml(step, view, work.drawn)).join('')}</ol>`,
    go: `${building ? planBuildingHtml(building, view) : ''}${bySteps ? '' : work.handoff}${work.order}${start ? planStartWithPreview(view, start.html, start.held) : ''}${work.failure}${note}${work.others}`,
    foot,
  };
}

// The page: what goes on each step and beside the Work heading, in the strip
// under the intro, and in the text box, with what the box can do (`launch`).
function planPageWork(view, planRun) {
  if (view.receipt) {
    view.buildsHost.hidden = true;
    return { strip: '', head: '', steps: view.model.steps.map(() => ({ state: 'active', aside: '', lines: '' })),
      box: { state: '', ship: '', go: linkedBuildHtml(view), note: '' }, launch: { go: true } };
  }
  const work = planWorkNow(view, planRun);
  const { steps, start, building, build } = work;
  const parts = steps.map(step => planStepParts(step, view, work.drawn));
  // A plan with no Work section has no step to write on.
  const written = !steps[0]?.implied;
  const opening = parts.some(part => part.opening);
  const next = opening ? planStartingButton('variant="primary" size="compact"', view.queueing)
    : parts.map(part => part.primary).join('');
  // The box holds the next step's Start, so what stopped it is said there.
  const boxed = parts.findIndex(part => part.primary);
  const failure = work.failure || parts[boxed]?.failure || '';
  // You pick what ships from a comparison, so it has no Ship when done.
  const ships = building ? build.meta?.route !== 'evals' : Boolean(start);
  const go = `${building ? (typeof building.go === 'string' ? building.go : building.go(' size="compact"')) : ''}${
    start ? start.html : next}`;
  return {
    strip: `${written || work.buildOnly ? '' : parts[0]?.lines || ''}${work.order}${work.ended}${work.others}`,
    head: steps.length > 1 ? work.toggle || `<span class="plan-work-progress">${esc(work.progress)}</span>` : '',
    steps: written ? parts.map((part, at) => ({
      state: part.state,
      aside: `${steps[at].state === 'done' ? `<span class="plan-step-mark" aria-hidden="true">${PLAN_CHECK_ICON}</span>` : ''}${part.pr}${part.aside}`,
      lines: `${part.repo}${work.buildOnly ? '' : part.lines}${part.opening
        ? `<div class="plan-step-run"><span class="plan-step-run-state">${view.queueing ? 'Queueing…' : 'Starting…'}</span></div>` : ''}${at === boxed ? '' : part.failure}${part.skipFailure}`,
    })) : [],
    box: {
      state: building?.state || '',
      ship: ships ? planShipHtml(view, Boolean(start?.held)) : '',
      go,
      note: `${work.handoff}${ships ? planShipAfterHtml(view) : ''}${failure}`,
    },
    launch: {
      go: Boolean(go), starting: work.launching, builds: work.chosen && !work.buildOnly,
      rows: parts.some(part => part.aside.includes('data-plan-start=')),
      build: build ? { id: build.id, takes: building.takes } : null,
    },
  };
}

function planSectionHtml(entry, index, view, planMarkdown) {
  const id = `${view.prefix}-sec-${index}`;
  let body;
  if (entry.key === 'work') {
    const { before, after, steps } = view.model.work;
    body = planMarkdown(before)
      + (steps.length ? `<ol class="plan-doc-steps">${steps.map((step, at) =>
        `<li id="${view.prefix}-step-${at + 1}" data-plan-step="${at + 1}" tabindex="-1"><div class="plan-step-aside" data-plan-live></div>${planMarkdown(step.body)}<div class="plan-step-lines" data-plan-live></div></li>`).join('')}</ol>` : '')
      + planMarkdown(after);
  } else {
    body = planMarkdown(entry.body);
  }
  return `<section class="plan-section" data-plan-section="${entry.key}" id="${id}"><h2 tabindex="-1">${esc(entry.title)}</h2>${
    entry.key === 'work' ? '<div class="plan-work-head" data-plan-live></div>' : ''}${body}</section>`;
}

// A design's panel, beside the picture: its brief, then its steps and Start.
function planWorkPanel(work, brief) {
  return `<div class="plan-work" role="complementary" aria-label="Work on this plan">
    ${brief}<div class="design-work-foot"><section class="stack-health" aria-label="Stack health" hidden></section>
    <div class="plan-work-steps">${work.steps}</div>
    <div data-plan-builds-slot></div>
    <div class="plan-work-go">${work.go}</div>
    <div class="plan-work-foot">${work.foot}</div></div>
  </div>`;
}

function planTools(view, planRun) {
  const meta = planRun.meta || {};
  const notion = typeof meta.notionUrl === 'string' && /^https?:\/\//.test(meta.notionUrl)
    ? `<a class="plan-tool-link" href="${esc(meta.notionUrl)}">Notion plan doc</a>` : '';
  // A run the plan started links to the plan's own page, except the build
  // paired with it, whose Plan tab is that page.
  const page = view.viewerId !== planRun.id && pairedBuildOf(planRun, runs)?.id !== view.viewerId
    ? `<a class="plan-tool-link" href="#${encodeURIComponent(planRun.id)}/${PLANNING_PAGE}">Open the plan</a>` : '';
  // The build brief the plan run wrote for the model that builds it, opened
  // as the plan run's own Markdown tab.
  const brief = (planRun.files || []).some(file => file.path === PLAN_BRIEF)
    ? `<a class="plan-tool-link plan-tool-brief" href="#${encodeURIComponent(planRun.id)}/${PLAN_BRIEF}" title="What the build is handed">Build brief</a>` : '';
  return page || notion || brief ? `<div class="plan-tools">${page}${brief}${notion}</div>` : '';
}

// The selected picture is already enlarged above the draft. Keep its link,
// the original screen and any other mockups in their normal reading order.
function designSections(entries, asset) {
  const selected = `../shots/after/${asset}.png`;
  return entries.flatMap(entry => {
    if (entry.key !== 'mockup') return [entry];
    const body = entry.body.replace(/!\[[^\]]*\]\(([^)\s]+)\)/g, (image, path) => path === selected ? '' : image).trim();
    return body ? [{ ...entry, body }] : [];
  });
}

function planHtml(view, planRun) {
  const { model } = view;
  const meta = planRun.meta || {};
  if (view.designSource !== view.source) {
    view.designSource = view.source;
    view.historyRound = null;
    view.design = meta.designMode ? designRound(view.source) : null;
  }
  const folders = new Map();
  view.folderLinks = folders;
  const planMarkdown = text => text ? markdownHtml(text, { walkTokens: token => planFolderLink(token, folders) }) : '';
  const lede = [model.intro, model.destination].filter(Boolean).map(planMarkdown).join('');
  const sections = entries => entries.map((entry, index) => planSectionHtml(entry, index, view, planMarkdown)).join('');
  if (view.design) {
    const work = planPanelWork(view, planRun);
    // Kept as written, so the next repaint can tell whether anything changed.
    view.workHtml = planWorkKey(work);
    view.goHtml = work.go;
    const details = view.design.includesDraft && !view.historyRound
      ? `<div class="md">${lede}${sections(designSections(model.sections, view.design.options[0].asset))}</div>` : '';
    return designHtml(view, brief => planWorkPanel(work, brief), details);
  }
  const title = model.title || meta.title || planRun.id;
  return `<div class="plan-layout plan-one">
    <header class="plan-head"><h1 class="plan-title">${esc(title)}</h1><div class="plan-actions">${planTools(view, planRun)}${view.layout === 'page' ? planShareMenu() : ''}</div></header>
    <div class="plan-intro">${lede ? `<div class="plan-lede md">${lede}</div>` : ''}</div>
    <div class="plan-work" role="complementary" aria-label="Work on this plan"><section class="stack-health" aria-label="Stack health" hidden></section><div class="plan-work-strip"></div></div>
    <article class="plan-doc md" aria-label="Plan">${sections(model.sections)}</article>
    <div class="plan-shortcuts">
      <button type="button" data-plan-jump="${view.prefix}-notes"><span>Notes</span><span aria-hidden="true">↓</span></button>
      <button type="button" data-plan-jump="${view.prefix}-actions">Plan actions<span aria-hidden="true">↓</span></button>
    </div>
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

function planScreenName(description, index) {
  return description?.trim().replace(/[.:]$/, '') || `Mockup ${index + 1}`;
}

function planCaption(alt, name) {
  const text = alt.trim().replace(/^(?:(?:today|before|after|mockup)(?:$|\s*[:·,–—-]\s*)|mockup of\s+)/i, '')
    .replace(/\s+today\.?$/i, '').trim();
  return text.replace(/\.$/, '').toLowerCase() === name.toLowerCase() ? '' : text;
}

// Like pin numbers, generated labels live in attributes. Inserting them in
// the document text would shift every later paragraph's saved note offset.
function planScreenButton(label, path, attributes) {
  return `<button type="button" class="plan-screen-action" aria-label="${esc(label)}" data-label="${esc(label)}" ${attributes}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></button>`;
}

function planScreenPane(pane, side) {
  const name = pane.closest('.plan-screen').getAttribute('aria-label');
  const image = pane.querySelector('img');
  const heading = pane.querySelector('h4');
  if (!heading || !image) return;
  pane.dataset.side = side === 0 ? 'today' : 'mockup';
  const caption = planCaption(image.alt, name);
  const label = caption ? `${heading.textContent} · ${caption}` : heading.textContent;
  if (caption) {
    // The caption sits outside the text used for note offsets. Name the
    // heading explicitly so assistive technology hears the break between them.
    heading.setAttribute('aria-label', label);
    const detail = document.createElement('span');
    detail.className = 'plan-caption';
    detail.dataset.label = caption;
    heading.append(detail);
  }
  image.tabIndex = 0;
  image.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    image.click();
  });
  if (side === 0) {
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'plan-today';
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('aria-expanded', 'false');
    toggle.addEventListener('click', () => {
      toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
    });
    heading.append(toggle);
  }
  const onLoad = () => {
    const missing = image.complete && !image.naturalWidth;
    pane.toggleAttribute('data-missing', missing);
    image.hidden = missing;
    if (missing) pane.setAttribute('aria-label', `${heading.textContent} image unavailable`);
    else pane.removeAttribute('aria-label');
  };
  image.addEventListener('load', onLoad);
  image.addEventListener('error', onLoad);
  onLoad();
}

// Move the figure, including its pins, so tab order follows the layout.
// The viewer and note offsets retain the order of the written plan.
function orderPlanPictures(view) {
  if (!view.pairs?.length) return;
  const narrow = Boolean(view.pairs[0].toggle.getClientRects().length);
  for (const { pair, today, mockup } of view.pairs) {
    const first = narrow ? mockup : today;
    if (pair.firstElementChild === first) continue;
    const held = document.activeElement;
    if (first.contains(held)) pair.append(pair.firstElementChild);
    else pair.prepend(first);
  }
}

function planScreens(view) {
  view.pairs = [];
  const layout = view.root.querySelector('.plan-layout');
  if (!layout) return;
  const screens = [...layout.querySelectorAll('[data-plan-section="mockup"] .before-after')]
    .filter(pair => pair.children.length === 2 && [...pair.children].every(pane =>
      pane.matches('.ba-pane') && pane.querySelector(':scope > h4') && pane.querySelector(':scope > img')))
    .map((pair, index) => {
      const before = pair.previousElementSibling;
      const heading = before?.matches('p') ? before.previousElementSibling : before;
      const description = heading?.matches('h3') ? heading
        : before?.matches('p') && !before.querySelector('a, img, button')
          && before.textContent.trim().length <= 100 ? before : null;
      const link = pair.nextElementSibling;
      return { pair, description, name: planScreenName(description?.textContent, index),
        link: link?.matches('p:has(> a.mockup-link:only-child)') ? link : null,
        id: `${view.prefix}-screen-${index}` };
    });
  if (!screens.length) return;
  layout.classList.add('plan-wide');

  screens.forEach(({ pair, description, name, link, id }, index) => {
    const screen = document.createElement('div');
    screen.className = 'plan-screen';
    screen.id = id;
    screen.tabIndex = -1;
    screen.setAttribute('role', 'group');
    screen.setAttribute('aria-label', name);
    // Keep inter-block whitespace with the original text for saved anchors.
    (description || pair).before(screen);
    const head = document.createElement('div');
    head.className = 'plan-screen-head';
    const title = description || document.createElement('h3');
    if (!description) {
      title.dataset.label = name;
      title.setAttribute('aria-label', name);
    }
    title.classList.add('plan-screen-name');
    head.append(title);
    head.insertAdjacentHTML('beforeend', '<button type="button" class="plan-section-notes-badge" hidden></button>');
    if (screens.length > 1) {
      const position = document.createElement('span');
      position.className = 'plan-screen-position';
      position.dataset.label = `Mockup ${index + 1} of ${screens.length}`;
      head.append(position);
    }
    head.insertAdjacentHTML('beforeend',
      planScreenButton('Enlarge', 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6', 'data-plan-picture="enlarge"')
      + planScreenButton('Add note', 'M3 3h18v14H9l-6 4zM9 10h6m-3-3v6', 'data-plan-picture="note"'));
    screen.append(head);
    while (screen.nextSibling !== pair) screen.append(screen.nextSibling);
    screen.append(pair);
    const panes = [...pair.children];
    panes.forEach(planScreenPane);
    view.pairs.push({ pair, today: panes[0], mockup: panes[1], toggle: pair.querySelector('.plan-today') });
    if (!link && screens.length === 1) return;
    const foot = document.createElement('div');
    foot.className = 'plan-screen-foot';
    if (link) {
      while (screen.nextSibling !== link) foot.append(screen.nextSibling);
      foot.append(link);
    }
    for (const next of [false, true]) {
      const target = screens[index + (next ? 1 : -1)];
      if (!target) continue;
      const label = next ? `Next · ${target.name}` : `Previous · ${target.name}`;
      foot.insertAdjacentHTML('beforeend', planScreenButton(label, next ? 'M4 12h16m-6-6 6 6-6 6' : 'M20 12H4m6 6-6-6 6-6',
        `data-plan-jump="${target.id}" data-direction="${next ? 'next' : 'previous'}"`));
    }
    screen.append(foot);
  });
}

function planFinish(view, planRun) {
  const { root } = view;
  if (view.viewerId === planRun.id) syncStack(root.querySelector('.stack-health'), planRun);
  root.querySelector('[data-plan-notes-slot]').replaceWith(view.notesHost);
  planPlaceBuilds(view);
  view.computer.paint();
  markMockupLinks(root.querySelectorAll('[data-plan-section="mockup"] a[href]'), 'mockups');
  root.querySelectorAll('.plan-doc, .plan-lede').forEach(node => resolveRelativeUrls(node, planRun.id, PLAN_SOURCE));
  root.querySelectorAll(':is(.plan-doc, .plan-lede) img:not([width])').forEach(sizePicture);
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
  planScreens(view);
  if (view.pairs.length) {
    view.root.querySelectorAll('.plan-lede img, .plan-doc img').forEach((image, index) => { image.dataset.planOrder = index; });
    view.notes.indexPictures();
    orderPlanPictures(view);
  }
  if (view.design) view.notes.setLaunch(null);
  else planPaintPage(view, planRun);
  view.notes.paint();
  view.notes.paintStart();
  planRunExtensions(view, planRun);
  mountPlanShare(view);
  paintShareArtifact(view);
}

// The build settings keep what was picked, so one element outlives each
// repaint. They sit in the text box as one pill, with Add model to compare in
// its panel, or as a row in a design's panel with that button on its heading.
function planPlaceBuilds(view) {
  const { box } = view.notes;
  const picker = view.buildsHost.querySelector('orc-model-picker');
  const held = view.compareButton.parentNode;
  view.comparePlace = view.design ? view.buildsHeader : view.compareFoot;
  if (held && held !== view.comparePlace) view.comparePlace.append(view.compareButton);
  if (view.design) {
    view.compareFoot.remove();
    view.buildsHost.append(view.buildsNote);
    view.root.querySelector('[data-plan-builds-slot]')?.replaceWith(view.buildsHost);
    for (const part of [box.state, box.ship, box.go]) planPut(part, '');
    return;
  }
  if (view.buildsHost.parentNode !== box.builds) box.builds.append(view.buildsHost);
  if (view.compareFoot.parentNode !== picker) picker.append(view.compareFoot);
  if (view.buildsNote.parentNode !== box.note) box.note.append(view.boxNote, view.buildsNote);
}

function planJump(view, id) {
  const target = document.getElementById(id);
  if (!target || !view.root.contains(target)) return;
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
  skip: '[data-plan-skip]', undo: '[data-plan-unskip]', run: 'a.plan-step-run', name: '.plan-step-name' };
// What takes focus when a control gives way: Start gives way to the step's run.
const PLAN_FOCUS_NEXT = { name: ['name'], start: ['start', 'run', 'name'], merge: ['merge', 'run', 'name'],
  skip: ['skip', 'undo', 'run', 'name'], undo: ['undo', 'skip', 'run', 'name'], run: ['run', 'start', 'name'] };
// A Start that gave way to Starting… hands focus to a design panel's heading.
const PLAN_FOCUS_TITLE = '.plan-work-title';

// Draws `html` into a part of the page unless it already says that, so a menu
// or a focused control in it is left alone. True when it was drawn.
const planDrawn = new WeakMap();
function planPut(part, html) {
  if (!part || (planDrawn.get(part) ?? '') === html) return false;
  part.innerHTML = html;
  planDrawn.set(part, html);
  return true;
}

// The page's work: each step's run and Start on the step, the choice of PRs by
// the Work heading, and the text box.
function planPaintPage(view, planRun) {
  const { root, notes: { box } } = view;
  const work = planPageWork(view, planRun);
  const active = document.activeElement;
  const held = active?.closest?.('[data-plan-live], .plan-work, .plan-box-go, .plan-box-ship, .plan-box-note') && root.contains(active) ? active : null;
  const step = held?.closest('[data-plan-step]')?.dataset.planStep;
  const kind = held && Object.keys(PLAN_FOCUS).find(key => held.matches(PLAN_FOCUS[key].replace(':not([disabled])', '')));
  planPut(root.querySelector('.plan-work-strip'), work.strip);
  planPut(root.querySelector('.plan-work-head'), work.head);
  work.steps.forEach((entry, at) => {
    const item = root.querySelector(`.plan-doc-steps > [data-plan-step="${at + 1}"]`);
    if (!item) return;
    item.dataset.state = entry.state;
    planPut(item.querySelector(':scope > .plan-step-aside'), entry.aside);
    planPut(item.querySelector(':scope > .plan-step-lines'), entry.lines);
  });
  planPut(box.state, work.box.state);
  planPut(box.ship, work.box.ship);
  planPut(view.boxNote, work.box.note);
  const swapped = planPut(box.go, work.box.go);
  view.notes.setLaunch(work.launch, swapped);
  if (!held || held.isConnected) return;
  // What was focused was drawn again or gave way: focus goes to the same
  // control, else to what took its place, else to the step or box it was in.
  const find = (part, selector) => (selector ? part?.querySelector(selector) : null);
  if (held.matches('.plan-start-choice')) {
    // <orc-segmented> keeps its radios in a shadow root.
    const picked = root.querySelector('.plan-start-choice')?.shadowRoot?.querySelector('[role="radio"][aria-checked="true"]');
    return void (picked || box.go).focus({ preventScroll: true });
  }
  if (held.matches('[data-plan-ship], [data-plan-ship-help]')) {
    return void find(box.ship, held.matches('[data-plan-ship]') ? '[data-plan-ship]' : '[data-plan-ship-help]')?.focus({ preventScroll: true });
  }
  if (!step) {
    return void (find(box.go, PLAN_FOCUS.start) || find(box.go, '[data-plan-start-each]:not([disabled])') || box.go).focus({ preventScroll: true });
  }
  const item = root.querySelector(`.plan-doc-steps > [data-plan-step="${CSS.escape(step)}"]`);
  ((PLAN_FOCUS_NEXT[kind] || []).map(key => find(item, PLAN_FOCUS[key])).find(Boolean) || item)?.focus({ preventScroll: true });
}

const planWorkKey = work => `${work.steps}\n<!-- go -->\n${work.go}\n<!-- foot -->\n${work.foot}`;

function planRepaintWork(view, planRun) {
  if (view.viewerId === planRun.id) syncStack(view.root.querySelector('.stack-health'), planRun);
  if (view.root.querySelector('.plan-one')) return planPaintPage(view, planRun);
  const host = view.root.querySelector('.plan-work-steps');
  const go = view.root.querySelector('.plan-work-go');
  const foot = view.root.querySelector('.plan-work-foot');
  if (!host || !go) return;
  const work = planPanelWork(view, planRun);
  const key = planWorkKey(work);
  if (view.workHtml === key) return;
  const active = document.activeElement;
  const held = host.contains(active) || go.contains(active) ? active : null;
  const wasStart = !!held?.matches('[data-plan-start], [data-plan-start-each], .plan-start-split, [data-plan-start-pick]');
  const wasChoice = !!held?.matches('.plan-start-choice');
  const wasShip = !!held?.matches('[data-plan-ship]');
  const wasShipHelp = !!held?.matches('[data-plan-ship-help]');
  const step = held?.closest('.plan-step')?.dataset.planStep;
  const kind = held && Object.keys(PLAN_FOCUS).find(key => held.matches(PLAN_FOCUS[key].replace(':not([disabled])', '')));
  view.workHtml = key;
  host.innerHTML = work.steps;
  // Start's own part is left alone while it says the same, so news about a
  // step never closes its open menu.
  const sameGo = view.goHtml === work.go;
  if (!sameGo) go.innerHTML = work.go;
  view.goHtml = work.go;
  view.notes.paintStart();
  if (foot) foot.innerHTML = work.foot;
  if (sameGo && go.contains(held)) return;
  if (wasShip || wasShipHelp) {
    const selector = wasShipHelp ? '[data-plan-ship-help]' : '[data-plan-ship]';
    const region = step ? host.querySelector(`[data-plan-step="${CSS.escape(step)}"]`) : go;
    region?.querySelector(selector)?.focus({ preventScroll: true });
    return;
  }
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
  (PLAN_FOCUS_NEXT[kind].map(key => row?.querySelector(PLAN_FOCUS[key])).find(Boolean) || host.querySelector(PLAN_FOCUS_TITLE))
    ?.focus({ preventScroll: true });
}

async function openPlanEval(view, draft = null) {
  const destination = view.destination;
  const { mountEvalsCandidates, evalsPanelHtml } = await import('./evals-candidates.js');
  if (!view.alive || destination !== view.destination || view.evalDialog || !view.canEval) return;
  const selection = draft || view.builds.evalSelection();
  if (!draft) selection.addCandidate();
  const dialog = document.createElement('orc-dialog');
  view.evalDialog = dialog;
  dialog.className = 'plan-eval';
  dialog.setAttribute('heading', 'Compare builds');
  dialog.innerHTML = `${evalsPanelHtml}
    <div slot="footer" class="nc-lineup-actions">
      <span class="plan-eval-delivery">You choose what ships.</span>
      <orc-button variant="ghost" data-cancel>Cancel</orc-button>
      <orc-button variant="primary" data-start>Start eval</orc-button>
    </div>`;
  const panel = dialog.querySelector('.nc-evals');
  panel.removeAttribute('id');
  panel.setAttribute('aria-label', 'Models to compare');
  panel.removeAttribute('aria-labelledby');
  const hint = panel.querySelector('.nc-evals-hint');
  panel.querySelector('h3').remove();
  view.refreshJudge = () => {
    if (destination) {
      const { agent, model } = view.builds.choices();
      const judge = view.builds.onComputer(() => knownLaunchModel(agent, model)?.[1]) || model || agent;
      hint.innerHTML = `<strong>${esc(judge)}</strong> will judge the builds on ${esc(destination.computer.name)} against this plan.`;
      return;
    }
    const meta = view.planRun.meta;
    const raw = meta.launchModel || meta.orchestratorModel || meta.model;
    const label = raw && (knownLaunchModel(meta.harness, raw)?.[1] || runModelLabel({ launchModel: raw }));
    hint.innerHTML = label
      ? `Your planner, <strong>${esc(label)}</strong>, will judge how well each build matches this plan.`
      : 'Your planning model will judge how well each build matches this plan.';
  };
  view.refreshJudge();
  const list = panel.querySelector('.nc-evals-rows');
  list.insertAdjacentHTML('beforebegin', '<div class="plan-eval-labels" aria-hidden="true"><span>Model</span><span>Effort</span><span>Fast</span></div>');
  const add = panel.querySelector('.nc-evals-add');
  add.lastChild.textContent = 'Add model';
  const more = document.createElement('div');
  more.className = 'plan-eval-more';
  more.append(add, panel.querySelector('.nc-evals-count'));
  panel.querySelector('.nc-evals-synthesis').before(more);
  const note = panel.querySelector('.nc-evals-lineup-note');
  const start = dialog.querySelector('[data-start]');
  const focusLast = () => list.lastElementChild?.querySelector('orc-model-picker')?.shadowRoot?.querySelector('summary')?.focus();
  const render = state => {
    if (!state.evals) return dialog.close();
    rows.render(view.builds.withCatalogue(state));
    const reason = evalsStartBlocker(state) || selection.blocker;
    start.toggleAttribute('disabled', Boolean(reason));
    start.textContent = `Start ${state.evalsCandidates.length + (state.synthesis ? 1 : 0)} builds`;
    note.textContent = reason;
    note.hidden = !reason;
  };
  const rows = mountEvalsCandidates(panel, {
    max: EVALS_MAX_CANDIDATES,
    add: () => { render(selection.addCandidate()); focusLast(); },
    combine: pick => render(selection.setSynthesis(pick)),
    change: (index, choice) => render(selection.updateCandidate(index, choice)),
    remove: index => render(selection.removeCandidate(index)),
  });
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
  start.onclick = async () => {
    if (start.hasAttribute('disabled') || !view.canEval) return;
    const number = view.model.steps.length === 1 ? 1 : 0;
    start.setAttribute('disabled', '');
    dialog.close();
    await planStart(view, number, false, '', selection.evalsSetup);
    if (view.alive && destination === view.destination && !view.receipt && view.canEval && view.failures.has(number)) {
      void openPlanEval(view, selection);
    }
  };
  dialog.addEventListener('close', () => {
    dialog.remove();
    view.evalDialog = null;
    view.refreshJudge = null;
  }, { once: true });
  document.body.append(dialog);
  render(selection.snapshot());
  if (draft) {
    note.textContent = view.failures.get(view.model.steps.length === 1 ? 1 : 0);
    note.hidden = false;
  }
  dialog.show();
  requestAnimationFrame(focusLast);
}

// `timing` is what Start's menu asks for: `now`, `queue` or neither.
async function planStart(view, number, each = false, timing = '', evals = null, group = false) {
  if (view.posting !== null || !view.canStart || view.historyRound
      || (view.design && view.design.stage !== 'plan')) return;
  // Step 0 is the whole plan, built in one run, or with `each` one run per step.
  const step = view.model.steps[number - 1];
  // With One per repo a step's Start builds every step of its repository.
  const covers = group && number ? planRepoUnits(view.model.steps.map((entry, at) => ({ ...entry, number: at + 1 })), planProjectPath(view.planRun.meta))
    .find(unit => unit.includes(number)) || [number] : [];
  const name = each ? 'each step' : number === 0 ? 'the whole plan'
    : covers.length > 1 ? planUnitName(covers) : step?.title || 'this plan';
  // An agent this project cannot run would only fail at the server.
  if (!evals && view.builds?.blocker) {
    view.failures.set(number, view.builds.blocker);
    announce(`Could not start a run for ${name}${planFailure(view.builds.blocker)}`);
    return view.repaint();
  }
  if (view.checkingGit || view.receipt) return;
  if (view.destination) {
    if (!each && !group && (number === 0 || view.model.steps.length === 1)) {
      return startLinkedPlan(view, number, evals ? { evals } : planShipChoice(view));
    }
    return;
  }
  const sent = evals || number === 0 || step?.implied ? 0 : number;
  const request = {
    ...(sent ? { step: sent, ...(group ? { repoGroup: true } : {}) } : each ? { each: true } : {}),
    ...(timing ? { [timing]: true } : {}), ...(view.design ? { designRound: view.design.round } : {}),
    ...(evals ? { evals, autoMerge: false } : { ...view.builds?.choices(), ...planShipChoice(view) }),
  };
  view.checkingGit = true;
  const route = location.hash;
  const current = () => view.alive && view.canStart && !view.revising && !view.historyRound && location.hash === route;
  try {
    if (!await clearPlanStart(view.planRun, request, current)) return;
  } catch (error) {
    if (current()) {
      view.failures.set(number, error.message);
      announce(error.message);
      view.repaint();
    }
    return;
  } finally {
    view.checkingGit = false;
  }
  if (evals && !view.canEval) return;
  view.posting = number;
  view.queueing = timing === 'queue';
  view.failures.delete(number);
  // The plan reads Starting here and in the sidebar before the host answers.
  const hold = holdPlanStart(view.planRun, { step: sent, whole: !sent && view.model.steps.length > 1,
    covers: sent && covers.length > 1 ? covers : null });
  view.sync();
  announce(`${view.queueing ? 'Queueing' : 'Starting'} a run for ${name}`);
  // The hold outlives this page: the sidebar shows it until the run is listed.
  const failure = await sendPlanStart(view.planRun, request, hold, () => { view.posting = null; });
  if (!view.alive) return;
  if (failure) {
    view.failures.set(number, failure);
    announce(`Could not start a run for ${name}${planFailure(failure)}`);
  } else {
    const done = view.queueing ? 'queued' : 'started';
    announce(each ? `Runs ${done} for each step` : `Run ${done} for ${name}`);
  }
  view.sync();
}

// Skip a step that has not opened, or bring it back. The row changes once
// the run list has the host's answer, so focus moves from Skip to Undo.
async function planSkip(view, number, group, undo) {
  if (view.skipping) return;
  view.skipping = true;
  let error = '';
  try {
    const response = await fetch(`/runs/${encodeURIComponent(view.planId)}/planning-skip`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: number, ...(undo ? { undo: true } : group ? { group: true } : {}) }),
    });
    const reply = await response.json().catch(() => null);
    if (!response.ok) error = reply?.error || `the server answered ${response.status}`;
  } catch {
    error = 'Orc could not be reached';
  }
  if (error) view.skipFailures.set(number, `Could not ${undo ? 'bring this step back' : 'skip this step'}${planFailure(error)}`);
  else view.skipFailures.delete(number);
  announce(view.skipFailures.get(number) || (undo ? `Step ${number} is back` : `Step ${number} skipped`));
  // A refusal means the page is behind, so the list is read again either way.
  try { await refresh({ force: true }); } finally { view.skipping = false; }
  if (view.alive) view.sync();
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

// A picture pushes the rest of the plan down when it arrives. So a plan waits a
// moment for the size of each one, then is drawn with room for it.
const PICTURES_MS = 400;
const pictureSizes = new Map();   // Address -> { width, height }
const sizePicture = image => Object.assign(image, pictureSizes.get(image.getAttribute('src')));

// Null when every size is known, so a plan opened again is drawn at once.
function measurePictures(html, planId) {
  const unknown = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('img[src]')]
    .map(image => artifactUrl(image.getAttribute('src'), planId, PLAN_SOURCE)).filter(src => !pictureSizes.has(src));
  if (!unknown.length) return null;
  const measured = unknown.map(src => {
    const picture = Object.assign(new Image(), { src });
    const keep = () => pictureSizes.set(src, picture.naturalWidth ? { width: picture.naturalWidth, height: picture.naturalHeight } : null);
    return picture.decode().then(keep, keep);
  });
  return Promise.race([Promise.all(measured), new Promise(done => setTimeout(done, PICTURES_MS))]);
}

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
    source: '', sourceKey: '', mediaSig: '', model: null, workHtml: '', goHtml: '', alive: true, loading: 0,
    posting: null, failures: new Map(), skipping: false, skipFailures: new Map(), canSkip: false, merging: new Map(), canStart: false, planRun,
    // One PR or Split: every plan opens on One PR.
    split: false,
    // What Start's menu picked, with the mode it was picked in (planStartPick).
    startPick: null,
    queueing: false,
    // Ship when done beside Start (planShipBind).
    ship: { key: '', runId: '', live: false, metaSig: '', view: null, on: false, error: '', saveFailed: false, saving: false, loads: 0 },
    repaint: () => planRepaintWork(view, view.planRun),
    // Repaint from the listed plan, which carries a held Start (plan-starts.js).
    sync: () => {
      view.planRun = runById(view.planId) || view.planRun;
      view.repaint();
    },
  };
  view.boxNote = document.createElement('div');
  view.computer = planComputer(view, mountBuilds);
  function mountBuilds(destination) {
    const previous = view.buildsHost;
    const restoreComputer = view.computer.holder.contains(document.activeElement);
    view.builds?.destroy();
    view.buildsNote?.remove();
    view.buildsHost = document.createElement('div');
    view.buildsHost.className = 'plan-builds';
    const buildsKey = planBuildsDraftKey(planRun.id) + (destination ? ':' + view.destination.computer.id : '');
    const local = planRun.meta || {};
    const lead = local.planBuildLead;
    const meta = destination ? { harness: lead?.agent || local.harness, launchModel: lead?.model || local.launchModel,
      launchEffort: lead?.effort || local.launchEffort } : local;
    view.builds = mountPlanBuilds(view.buildsHost, {
      meta, destination, labelId: `${view.prefix}-builds`, labelHidden: true,
      draft: readSessionDraft(buildsKey), onPick: settings => saveSessionDraft(buildsKey, settings),
      unifiedSwarm: true,
    });
    const row = view.buildsHost.querySelector('.plan-builds-row');
    const header = document.createElement('div');
    header.className = 'plan-builds-header';
    header.append(row.querySelector('[data-plan-model-label]'));
    header.insertAdjacentHTML('beforeend', '<button type="button" data-plan-eval aria-haspopup="dialog"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="1.5"/></svg>Add model to compare</button>');
    view.buildsHeader = header;
    view.compareButton = header.querySelector('button');
    view.compareButton.remove();
    view.compareFoot = document.createElement('div');
    view.compareFoot.slot = 'foot';
    view.compareFoot.className = 'newconv-field plan-eval-foot';
    view.comparePlace = view.compareFoot;
    row.prepend(header);
    view.buildsNote = view.buildsHost.querySelector('.plan-builds-note');
    view.buildsHost.addEventListener('plan-builds-ready', () => { if (view.alive && view.model) view.repaint(); });
    view.buildsHost.prepend(view.computer.holder);
    if (previous) {
      previous.replaceWith(view.buildsHost);
      planPlaceBuilds(view);
      if (restoreComputer) view.computer.holder.querySelector('orc-menu').focus({ preventScroll: true });
    }
  }
  mountBuilds();
  view.notesHost = document.createElement('div');
  view.notes = mountDocumentNotes({
    root, dock: view.notesHost, runId: planRun.id, meta: () => view.planRun.meta || {},
    design: () => view.design,
    designChoice: text => typedDesignChoice(view.design, view.historyRound, text),
    picked: source => {
      if (source !== null) void load(view.planRun, true, source);
      scroller.scrollTop = 0;
      if (source !== null || !document.activeElement || document.activeElement === document.body) {
        root.querySelector('.design-selected')?.focus({ preventScroll: true });
      }
      if (source !== null) void refresh({ force: true });
    },
    source: () => view.source, changed: () => { if (view.alive) update(view.planRun, { id: view.viewerId }); },
  });
  const composer = view.notesHost.querySelector('.newconv-prompt');
  view.notesHost.id = `${view.prefix}-notes`;
  composer.id = `${view.prefix}-actions`;
  view.notesHost.tabIndex = composer.tabIndex = -1;
  // Leave room for an inline note and its buttons, and for at least two
  // fifths of a taller phone's reading pane. Once the box is too tall it
  // scrolls with the plan, with jumps to both ends of a long list of notes.
  const phone = matchMedia(PHONE_MEDIA);
  const noteHeight = 180;
  const setSizes = () => {
    const height = scroller.clientHeight;
    root.style.setProperty('--plan-view-h', `${height}px`);
    const dock = view.notesHost.getBoundingClientRect().height;
    const compact = phone.matches || height < 2 * noteHeight;
    const flow = compact && !view.design && dock > 0 && !view.notesHost.classList.contains('plan-history')
      && height - dock < Math.max(noteHeight, height * .4);
    const moved = flow && !root.hasAttribute('data-plan-flow');
    root.toggleAttribute('data-plan-flow', flow);
    root.style.setProperty('--plan-chat-h', `${flow ? root.querySelector('.plan-shortcuts').offsetHeight : dock}px`);
    if (moved && composer.contains(document.activeElement)) composer.scrollIntoView({ block: 'nearest' });
  };
  // Undocking expands both the tray and the plan. Change them outside the
  // observer's own delivery so WebKit can report their new sizes.
  const sizes = new ResizeObserver(entries => requestAnimationFrame(() => {
    if (!view.alive) return;
    setSizes();
    orderPlanPictures(view);
    // Rotating the phone rewraps the passage above the active field.
    if (!view.design && entries.some(entry => entry.target === scroller)) {
      root.querySelector('.plan-note-form:focus-within')?.scrollIntoView({ block: 'nearest' });
    }
  }));
  sizes.observe(root);
  sizes.observe(scroller);
  sizes.observe(view.notesHost);
  // Child runs can change while the plan's snapshot stays the same.
  const onRuns = () => {
    const listed = runs.find(candidate => candidate.id === view.planId);
    if (view.alive && listed) update(listed, { id: view.viewerId });
  };
  document.addEventListener('orc:runs', onRuns);
  let queueing = queueMode();
  const onPowerMode = () => {
    if (queueing !== queueMode()) view.startPick = null;
    queueing = queueMode();
    if (view.alive) update(view.planRun, { id: view.viewerId });
  };
  document.addEventListener('orc:power-mode', onPowerMode);
  const onConfigChanged = () => { if (view.alive) planShipReload(view); };
  window.addEventListener('orc-config-changed', onConfigChanged);
  function switchDesign(control) {
    return showDesignRound(view, control, () => {
      root.innerHTML = planHtml(view, view.planRun);
      planFinish(view, view.planRun);
      setSizes();
    });
  }
  root.addEventListener('change', event => {
    if (view.design && event.target.matches?.('[data-design-round]')) void switchDesign(event.target);
    if (event.target.matches?.('[data-plan-ship]')) planShipFlip(view, event.target.checked === true);
  });
  root.addEventListener('open', event => {
    if (event.target.matches?.('.plan-start-split')) planStartMenuAlign(event.target);
  }, true);
  root.addEventListener('click', event => {
    if (event.target.closest?.('[data-linked-build]')) return void startLinkedPlan(view, 0);
    const zoom = event.target.closest?.('[data-design-zoom]');
    if (zoom && event.target.tagName !== 'IMG') {
      (zoom.closest('figure') || zoom).querySelector('img')?.click();
      return;
    }
    const show = event.target.closest?.('[data-design-show]');
    if (show && view.design) return void switchDesign(show);
    const use = event.target.closest?.('[data-design-use]');
    if (use && view.design && view.canStart) return void view.notes.chooseDesign(use.dataset.designUse);
    if (event.target.closest?.('[data-plan-eval]')) {
      view.buildsHost.querySelector('orc-model-picker').close?.();
      return void openPlanEval(view);
    }
    const pick = event.target.closest?.('[data-plan-start-pick]');
    if (pick) {
      view.startPick = pick.dataset.planStartPick;
      view.repaint();
      const button = root.querySelector('.plan-start-split > [data-plan-start], .plan-start-split > [data-plan-start-each]');
      button?.focus({ preventScroll: true });
      announce(`${button?.textContent} picked. Press ${button?.textContent} to go.`);
      return;
    }
    const start = event.target.closest?.('[data-plan-start]');
    // Only Start's own button follows its menu; a step's small Start does not.
    const timing = event.target.closest?.('.plan-start-split') ? planStartTiming(view) : '';
    if (start && !start.hasAttribute('disabled')) {
      return void planStart(view, Number(start.dataset.planStart), false, timing,
        null, start.hasAttribute('data-plan-group'));
    }
    const each = event.target.closest?.('[data-plan-start-each]');
    if (each && !each.hasAttribute('disabled')) return void planStart(view, 0, true, timing);
    const skip = event.target.closest?.('[data-plan-skip], [data-plan-unskip]');
    if (skip) {
      const undo = skip.hasAttribute('data-plan-unskip');
      return void planSkip(view, Number(undo ? skip.dataset.planUnskip : skip.dataset.planSkip), skip.hasAttribute('data-plan-group'), undo);
    }
    const merge = event.target.closest?.('[data-plan-merge]');
    if (merge && !merge.hasAttribute('disabled')) return void planMerge(view, merge.dataset.planMerge);
    if (event.target.closest?.('[data-plan-ship-change]')) {
      view.ship.error = '';
      return void planShipAsk(view, true).then(() => {
        if (!view.alive) return;
        view.repaint();
        root.querySelector('[data-plan-ship-change]')?.focus({ preventScroll: true });
      });
    }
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

  async function load(run, force = false, text = null) {
    const key = planSourceKey(run);
    if (!force && key === view.sourceKey) return;
    if (!force) emptyRetries = 0;
    clearRetry();
    view.sourceKey = key;
    const turn = ++view.loading;
    const waiting = () => {
      if (!view.model && !root.hasAttribute('aria-busy')) root.innerHTML = loadingSceneHtml('plan', 'Loading plan…');
      root.setAttribute('aria-busy', 'true');
    };
    const cached = force ? null : planCache.get(run.id);
    let model = null;
    if (cached?.sourceKey === key && cached.mediaSig === mediaSignature(run)) {
      ({ source: text, model } = cached);
    } else {
      waiting();
      if (!force && activePlanPrefetch?.runId === run.id && activePlanPrefetch?.sourceKey === key) {
        const prefetched = await activePlanPrefetch.promise;
        if (prefetched) text = prefetched.source;
      }
      if (text === null) {
        text = await fetch(fileUrl(run.id, PLAN_SOURCE), { cache: 'no-store' })
          .then(response => (response.ok ? response.text() : null)).catch(() => null);
      }
      if (text?.trim()) model = (text === view.source && view.model) || planModel(stripFrontMatter(text));
    }
    if (!view.alive || turn !== view.loading) return;
    const pictures = model && measurePictures(planHtml({ ...view, source: text, model }, view.planRun), run.id);
    if (pictures) {
      waiting();
      await pictures;
      if (!view.alive || turn !== view.loading) return;
    }
    root.removeAttribute('aria-busy');
    // An empty body is either a transient mid-write read or a missing source:
    // never wipe a plan already on screen, and retry briefly so a 304 /api/runs
    // poll cannot leave the update dropped.
    if (!model) {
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
    // A replacement picture alone should not rebuild the plan around an
    // open disclosure, focused control, or half-written paragraph note.
    const updateMedia = text === view.source && view.model && root.querySelector('.plan-wide');
    view.mediaSig = latestMedia;
    view.model = model;
    view.source = text;
    rememberPlanCache(run.id, { sourceKey: key, source: text, mediaSig: latestMedia, model });
    if (updateMedia) {
      root.querySelectorAll(':is(.plan-doc, .plan-lede) :is(img, video, source, a)').forEach(node => {
        if (node.closest('.plan-note-form')) return;
        const attr = node.tagName === 'A' ? 'href' : 'src';
        const url = node.getAttribute(attr);
        if (!url?.startsWith('/runs/')) return;
        const next = artifactUrl(url.replace(/\?v=[a-z0-9.-]+$/, ''), run.id, PLAN_SOURCE);
        if (next === url) return;
        node.setAttribute(attr, next);
        if (pictureSizes.get(url)) sizePicture(node);
      });
      return;
    }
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
    const actions = root.querySelector('.plan-one .plan-actions');
    if (actions && Boolean(actions.querySelector('.plan-tool-brief')) !== (run.files || []).some(file => file.path === PLAN_BRIEF)) {
      actions.querySelector('.plan-tools')?.remove();
      actions.insertAdjacentHTML('afterbegin', planTools(view, run));
      externalizeLinks(actions);
      planRunExtensions(view, run);
    }
    // Nothing starts from a plan its run is rewriting.
    view.receipt = meta.linkedPlanBuild || (view.receipt?.runId ? view.receipt : null);
    const open = !view.receipt && isPlanningComplete(meta) && meta.status !== 'cancelled' && meta.remote !== true;
    view.notes.update({
      enabled: view.viewerId === run.id && open && !isPlanningClosed(meta) && !planHasWork(run),
      key: `${planSourceKey(run)}:${meta.status}:${startWorkLabel()}`,
    });
    view.revising = open && view.notes.revising;
    view.canStart = open && !view.revising;
    // A queued step opens whatever becomes of the plan, so Skip stays.
    view.canSkip = isPlanningComplete(meta) && meta.remote !== true;
    load(run);
    // A brief-only revision can change the controls without changing the
    // document. Leave the reader's position and draft alone.
    if (view.model && meta.startChoice && view.pluginData !== JSON.stringify(meta.planning?.pluginData)) {
      planRunExtensions(view, run);
    }
    if (view.model) planRepaintWork(view, run);
  }

  update(planRun, viewer);
  planViews.add(view);
  // Another window or device changed a project's Ship when done.
  const followShip = () => planShipReload(view);
  window.addEventListener('orc-ship-choice-changed', followShip);
  return {
    planId: planRun.id,
    update,
    destroy() {
      view.alive = false;
      clearTimeout(view.ship.retry);
      view.evalDialog?.close();
      view.unmountShare?.();
      clearTimeout(view.shareExportPoll);
      view.shareDialog?.close();
      clearRetry();
      planViews.delete(view);
      window.removeEventListener('orc-ship-choice-changed', followShip);
      view.computer.destroy();
      view.builds.destroy();
      view.notes.destroy();
      sizes.disconnect();
      document.removeEventListener('orc:runs', onRuns);
      document.removeEventListener('orc:power-mode', onPowerMode);
      window.removeEventListener('orc-config-changed', onConfigChanged);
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
