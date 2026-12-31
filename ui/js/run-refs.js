// orc-ui: a run id written in a chat becomes a badge that links to the run,
// reads as its title and describes it on hover. A draft names a run as
// `@` and its title, which becomes the run's id when it is sent.

import { CHAT_KEY, connectedRunRoute, esc, inAppHash, isMergedToParent, plainRunId, presentRun, runById, runCreated, runStarted, runs, RUN_STATE_LABELS, stampInSentence, stateText } from './core.js';
import { harnessMarkHtml, projectIconHtml, projectMonogramColor, queryRank, runAgeHtml, runProject, runProjectPath } from './filters.js';
import { bindHoverCard } from './hover-card.js';
import { gallerySnapshot, isAsleep, runLinkOwner, sidebarLaptops } from './linked-runs.js';

// Run ids carry their start time (`fix-the-header-20261115-0941`), so only a
// word holding one is looked up. A path or a URL names a file, not the run.
// Never turn the tail of a computer-qualified address into a local mention.
export const RUN_REF = /(?<![\w./#@-])(?<!@[0-9a-f]{16}:)[A-Za-z0-9][\w.-]*\d{8}-\d{4}[\w.-]*(?![\w./-])/g;
const RUN_ID = /^[A-Za-z0-9][\w.-]*\d{8}-\d{4}[\w.-]*$/;
const LINKED_REF = /@[0-9a-f]{16}:[A-Za-z0-9][\w.-]{0,120}/;
const LINKED_ID = new RegExp(`^${LINKED_REF.source}$`);
const CHAT_REF = new RegExp(`(?<![\\w./#@-])${LINKED_REF.source}(?![\\w./-])|${RUN_REF.source}`, 'g');
export const knownRun = id => runs.find(run => run.id === id) || null;

// The run a RUN_REF word names. A sentence's full stop is not part of the id.
export function runRefIn(word, lookup = knownRun) {
  const id = word.replace(/[.-]+$/, '');
  const run = RUN_ID.test(id) ? lookup(id) : null;
  return run ? { id, run } : null;
}

export function runRefHtml(id, lookup = knownRun) {
  const linked = LINKED_ID.test(id);
  const run = !linked && RUN_ID.test(id) && lookup(id);
  if (!linked && !run) return null;
  return `<a class="chat-run-ref" href="#${linked ? id : encodeURIComponent(id)}" data-run-ref="${esc(id)}">${esc(run?.meta?.title || id)}</a>`;
}

// A linked address is unambiguous even before its computer's list arrives.
export function runRefsHtml(html, lookup = knownRun) {
  return html.replace(CHAT_REF, word => {
    const id = word.replace(/[.-]+$/, '');
    const link = runRefHtml(id, lookup);
    return link ? link + word.slice(id.length) : word;
  });
}

// Never search other computers to draw a badge. A click can resolve a
// destination that isn't in the sidebar, just like any other Orc link.
function runTarget(hash) {
  const linked = connectedRunRoute(hash);
  const id = plainRunId(linked?.hash || hash);
  if (!id) return {};
  const owner = linked && runLinkOwner(linked.owner);
  if (!linked || owner?.current) return { id, run: runById(id) };
  const visible = owner && !owner.connect && !owner.hidden && sidebarLaptops().some(item => item.id === owner.id);
  const run = visible && gallerySnapshot(owner.id).find(row => row.originalId === id);
  return { id, owner, run };
}

// The page of run `id` a link opens, '' for the run itself or its Chat, and
// null for a link to anywhere else, the same id on another computer included.
export function ownRunPage(href, id) {
  const hash = inAppHash(href);
  return hash && runPage(hash, id);
}
function runPage(hash, id) {
  const linked = connectedRunRoute(hash);
  if (linked && !runLinkOwner(linked.owner)?.current) return null;
  const own = linked?.hash || hash;
  if (plainRunId(own) !== id) return null;
  const page = own.split('/').slice(1).join('/');
  return page === CHAT_KEY ? '' : page;
}

// Markdown and whole transcript rows are cached. Refresh just the contents
// of the original anchor so a late sidebar reply doesn't take focus away.
// Which computer this is can arrive late too, and only then does an address
// turn out to name `reading`, the run whose Chat this is: its link goes.
export function syncRunRefs(root, reading) {
  const now = Date.now();
  for (const link of root.querySelectorAll('a.chat-run-ref[data-run-ref], a[data-run-link]')) {
    const ownPage = runPage(link.hash, reading);
    if (ownPage !== null) {
      if (!ownPage) link.replaceWith(...link.childNodes);
      continue;
    }
    const { id, run, owner } = runTarget(link.hash);
    if (!run && !owner && link._runLabel === undefined) continue;
    link._runLabel ??= link.innerHTML;
    const named = link.dataset.runLink === 'named';
    const preview = (run || owner) && link.parentElement.matches('p, li')
      && [...link.parentNode.childNodes].every(node => node === link || (node.nodeType === 3 && !node.textContent.trim()));
    const useTitle = !named || (preview && link._runLabel === 'Open run' && run?.meta?.title);
    const title = useTitle ? esc(run?.meta?.title || id) : link._runLabel;
    const asleep = isAsleep(owner);
    const computer = owner ? `<span translate="no">${esc(owner.name)}</span>${asleep ? ' · Asleep' : ''}` : '';
    let html = run || owner ? title : link._runLabel;
    if (preview) {
      const active = run && !asleep;
      const state = active && presentRun(run, { now }).state;
      let status = stateText(state);
      if (state?.label === RUN_STATE_LABELS.working && !state.resting && !state.want && state.detail) status = state.detail;
      if (state?.merged && !state.want) {
        const target = isMergedToParent(run.meta) ? 'parent' : run.meta.mergeBranch;
        if (target) status = `Merged to ${target}`;
      }
      const join = state?.key === 'working' && !state.want && !/[.!?]$/.test(status) ? 'on ' : '· ';
      const where = computer ? ` <span>${status ? join : ''}${computer}</span>` : '';
      const path = run && runProjectPath(run);
      const project = path && runProject(run).label;
      let icon;
      if (owner) {
        // A remote project path cannot supply a local favicon. Draw the link in its project colour.
        const [day, night] = projectMonogramColor(project || owner.name);
        icon = `<svg class="project-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" style="color:light-dark(${day},${night})" aria-hidden="true">
          <circle cx="12" cy="12" r="9"/><path d="M12 1v22" stroke-linecap="round"/>
          <ellipse cx="12" cy="12" rx="12" ry="4.5" transform="rotate(32 12 12)"/>
          <circle cx="12" cy="6.8" r="1.6" fill="currentColor" stroke="none"/></svg>`;
      } else icon = projectIconHtml(path, project, { ask: false });
      const end = active ? runAgeHtml(run, now) + harnessMarkHtml(run.meta || {}) : '';
      html = `${icon}<span class="chat-run-body"><span class="chat-run-title">${title}</span>`
        + `<span class="chat-run-detail">${status ? `<span>${esc(status)}</span>` : ''}${where}</span></span>${end}`;
    } else if (computer) html += `<span class="chat-run-host"> · ${computer}</span>`;
    if (html === link._runHtml) continue;
    if (named && !link.hasAttribute('aria-label')) link.setAttribute('aria-label', link.textContent);
    link.classList.toggle('chat-run-ref', !!(run || owner || link.dataset.runRef));
    link.classList.toggle('chat-run-preview', !!preview);
    link.innerHTML = link._runHtml = html;
  }
}

// The run an `@` at `text[at - 1]` names by its title. The longest title wins,
// so "Fix the header colours" is not read as "Fix the header", and among runs
// with the same title the one chosen from the menu, then the newest.
export function mentionAt(text, at, chosen = new Map()) {
  let best = null;
  for (const run of runs) {
    const title = run.meta?.title;
    if (!title || !text.startsWith(title, at) || /[\p{L}\p{N}]/u.test(text[at + title.length] || '')) continue;
    const score = chosen.get(title) === run.id ? Infinity : runCreated(run) || 0;
    if (!best || title.length > best.title.length || (title.length === best.title.length && score > best.score)) {
      best = { title, run, score };
    }
  }
  return best;
}

// A textarea cannot pad part of its text, so a chosen mention or a pasted run
// id carries a three-per-em space on each side: the inside of its pill. The
// space typed before it stays a gap.
export const MENTION_PAD = '\u2004';

export function runMentionsIn(text, chosen) {
  return [...text.matchAll(/(?<=^|\s)@/g)].flatMap(match => {
    const mention = mentionAt(text, match.index + 1, chosen);
    if (!mention) return [];
    const start = match.index - (text[match.index - 1] === MENTION_PAD ? 1 : 0);
    const after = match.index + 1 + mention.title.length;
    const end = after + (text[after] === MENTION_PAD ? 1 : 0);
    return [{ index: start, text: text.slice(start, end), run: mention.run }];
  });
}

// The runs an `@` search offers, newest first, and the newest of all before
// anything is typed. Only the text as typed matches: Enter takes the top
// match, and a loose one would turn a plain "@bob" into some run's id.
export function searchRuns(term, { exclude = '', limit = 30 } = {}) {
  const q = term.trim().toLowerCase();
  return runs.filter(run => run.id !== exclude && (!q || queryRank(run, q) === 0))
    .sort((a, b) => (runCreated(b) || 0) - (runCreated(a) || 0))
    .slice(0, limit);
}

// Pads each known run id in pasted text that is not padded already.
export function padRunRefs(text, lookup = knownRun) {
  return text.replace(RUN_REF, (word, index) => {
    const ref = runRefIn(word, lookup);
    if (!ref) return word;
    const before = text[index - 1] === MENTION_PAD ? '' : MENTION_PAD;
    const after = word.length > ref.id.length || text[index + word.length] !== MENTION_PAD ? MENTION_PAD : '';
    return before + ref.id + after + word.slice(ref.id.length);
  });
}

// What is sent: a padded run id without its padding.
const PADDED_REF = new RegExp(`${MENTION_PAD}(${RUN_REF.source})${MENTION_PAD}`, 'g');
export function unpadRunRefs(text, lookup = knownRun) {
  return text.replace(PADDED_REF, (whole, id) => (runRefIn(id, lookup)?.id === id ? id : whole));
}

// Calls `changed` for the lifetime of the bound composer.
export function onRunsChange(changed, signal) {
  document.addEventListener('orc:runs', changed, { signal });
}

// Rendered chat is cached, and what it cached goes stale when a run a message
// names appears or goes. Zero for text that names no run.
let runRefsIds = '';
let runRefsVersion = 1;
globalThis.document?.addEventListener?.('orc:runs', () => {
  const ids = runs.map(run => `${run.id}\t${run.meta?.title || ''}`).join('\n');
  if (ids !== runRefsIds) { runRefsIds = ids; runRefsVersion += 1; }
});
export function runRefsKey(text) {
  return /\d{8}-\d{4}/.test(text) ? runRefsVersion : 0;
}

export function runCardHtml(run, { compact = false } = {}) {
  const now = new Date();
  const meta = run.meta || {};
  const started = new Date(runStarted(run) * 1000);
  const facts = [runProject(run).label,
    Number.isNaN(started.getTime()) ? '' : `Started ${stampInSentence(started, now)}`].filter(Boolean).join(' · ');
  const id = meta.title ? `<span class="chat-run-card-id">${esc(run.id)}</span>` : '';
  if (compact) return esc(facts) + id;
  const state = presentRun(run, { now: now.getTime() }).state;
  return `<strong class="chat-run-card-title">${esc(meta.title || run.id)}</strong>`
    + id
    + `<div class="chat-run-card-state"><span class="chat-run-card-dot" style="background:${esc(state.color)}"></span>${esc(stateText(state))}</div>`
    + (state.detail ? `<p>${esc(state.detail)}</p>` : '')
    + `<div class="chat-hover-card-foot">${esc(facts)}</div>`;
}

// Every chat renders through the same Markdown, so one listener serves them all.
if (globalThis.document?.addEventListener) {
  bindHoverCard(document, '[data-run-ref], a.chat-run-ref[data-run-link]', ref => {
    const { run, owner } = runTarget(ref.hash);
    if (!run || isAsleep(owner)) return '';
    // Only repeat the title if the preview clipped it or used the author's link text.
    const title = ref.querySelector('.chat-run-title');
    const compact = title && title.textContent === (run.meta?.title || run.id) && title.scrollHeight <= title.clientHeight;
    return runCardHtml(run, { compact });
  });
}
