// What a plan says, read from planning/planning.mdx: its title, its sections
// and the runs its Work lists. The plan page draws all of it, and the pop-up
// for a finished plan (run-prompts.js) the start of it.
import { destinationNeeded } from './ship-when-done.js';

export const PLAN_SOURCE = 'planning/planning.mdx';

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

// The pictures of a plan's Mockup section, in order, as addresses inside its
// run. `source` is the address the plan itself is read from.
export function planPictures({ sections }, source) {
  const body = sections.find(entry => entry.key === 'mockup')?.body || '';
  const run = new URL('../', source);
  return [...body.matchAll(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)/g)]
    .map(([, alt, src]) => ({ alt: planPlain(alt), url: new URL(src, source) }))
    .filter(({ url }) => url.origin === run.origin && url.pathname.startsWith(run.pathname))
    .map(({ alt, url }) => ({ alt, src: url.pathname }));
}

// The first thing a plan says will change, in as many whole sentences as a
// card has room for.
const FIRST_CHANGE_MAX = 160;
export function planFirstChange({ sections, intro }) {
  const body = sections.find(entry => entry.key === 'change')?.body || intro;
  const blocks = body.split(/\n\s*\n|\n(?=\s*(?:[-*+]|\d{1,3}[.)])\s)/)
    .map(block => block.trim()).filter(block => block && !/^(?:#|\||!\[|<|`{3})/.test(block));
  const text = planPlain((blocks[0] || '').replace(/^(?:[-*+]|\d{1,3}[.)])\s+/, ''));
  const [first = '', ...rest] = text.split(/(?<=[.!?])\s+/);
  let said = first;
  for (const sentence of rest) {
    if (said.length + sentence.length >= FIRST_CHANGE_MAX) break;
    said += ` ${sentence}`;
  }
  return said;
}

// Steps of a plan across repositories that build in the same one, in plan
// order: a step naming no repository builds in the plan's own project.
export function planRepoUnits(steps, project = '') {
  const units = new Map();
  for (const step of steps) {
    const key = String(step.repo || project || '').replace(/\/+$/, '').split('/').pop().toLowerCase();
    units.set(key, [...(units.get(key) || []), step.number]);
  }
  return [...units.values()];
}

// Whether runs by repository would wait on each other, as the server checks
// (serve.py plan_units_wait_on_each_other).
export function planUnitsWaitOnEachOther(units, steps) {
  const owner = new Map(units.flatMap((unit, at) => unit.map(number => [number, at])));
  const after = units.map(unit => new Set(unit.flatMap(number => steps[number - 1]?.waitsOn || [])
    .filter(wait => !unit.includes(wait) && owner.has(wait)).map(wait => owner.get(wait))));
  const state = units.map(() => 0);
  const loops = at => {
    state[at] = 1;
    for (const other of after[at]) if (state[other] === 1 || (state[other] === 0 && loops(other))) return true;
    state[at] = 2;
    return false;
  };
  return units.some((_, at) => state[at] === 0 && loops(at));
}

// How a plan across repositories can start: `units` groups its steps by the
// repository they build in, or is null for a plan in one project, and
// `canGroup` says whether one run per repository is a choice. Where every step
// has a repository to itself it is the same as one per step, and runs that
// would wait on each other cannot start.
export function planRunsByRepo(steps, project = '') {
  const units = steps.length > 1 && steps.some(step => step.repo) ? planRepoUnits(steps, project) : null;
  return { units, canGroup: !!units && units.length < steps.length && !planUnitsWaitOnEachOther(units, steps) };
}

export const planProjectPath = meta => String(meta?.mainRepoPath || meta?.repoPath || '');
export const planProjectName = meta => meta?.projectDisplayName || (meta?.projectContext || planProjectPath(meta)).split('/').filter(Boolean).pop() || '';

// What a plan's own Start opens before anyone changes a choice: how many runs,
// and the step it names. A plan of several steps starts whole.
export function planFirstStart({ steps }, meta) {
  const numbered = steps.map((step, at) => ({ ...step, number: at + 1 }));
  const { units, canGroup } = planRunsByRepo(numbered, planProjectPath(meta));
  return { count: !units ? 1 : canGroup ? units.length : steps.length,
    request: steps.length === 1 && !steps[0].implied ? { step: 1 } : {} };
}

// Whether a plan's Ship when done switch is on. Orc says so: a running build
// has its own choice, and one that has not started follows the latest made, in
// the plan's Chat (`enabled`) or for its projects' plans anywhere (`projectSaved`).
export function planShipOn({ live, found }) {
  // Off until the person says where a new project goes, whatever was saved.
  if (live || destinationNeeded(found?.destination)) return !!found?.enabled;
  return !!(found?.enabled || found?.projectSaved);
}

// The projects a plan's Ship when done choice is remembered for: every one it
// builds in, as Orc lists them in `found`.
export function planProjects(found, meta) {
  const choices = found?.projectChoices || [];
  return choices.length ? choices.map(choice => choice.project) : [planProjectPath(meta)];
}

// Where this window keeps what was picked for a plan's build until it starts.
export const planBuildsDraftKey = id => `orc-plan-builds:${id}`;
// Where the plan page keeps its message box's unsent words (planDraft in plan-notes.js).
export const planDraftKey = id => `orcPlanDraft:${id}`;
// And its unsent words to the run building the plan.
export const planBuildDraftKey = id => `orcPlanBuildDraft:${id}`;
// Words that can no longer go where they were written join that message, after
// what is there.
export const planDraftJoin = (...parts) => parts.map(part => String(part || '').trim()).filter(Boolean).join('\n\n');
