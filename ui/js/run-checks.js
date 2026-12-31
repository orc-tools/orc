// The checks a run's agent ran on its own work, reported with `orc-check`
// (ui/run_checks.py). The Pull request panel lists them under
// Checks, at every stage of the run. Chat shows a card above the
// chat box only once the run reaches Ship (and after delivery), never during
// Build, Verify, or a Ship hold while the agent may still solve the failure
// itself. From then on both places offer the same fixes. The card keeps failures
// linked to another run in its header, with the original reports under the fold.
// Only untracked failures offer Fix it.
// Only a check a plugin asks of every push holds Ship (project_gaps in
// ui/run_checks.py). In Orc's own checkout, a failure on main too is rerun on
// main. While the agent works again, leave those warnings in the panel.
// The Fix it menu offers this run, a new conversation, or Orc's shared run
// for failures on main. A tracked fix links to its run until and after merge.
// Each row in Chat's card can be hidden, remembered in this browser for that
// run; the card then counts only the rows still showing, and a hidden check
// comes back once the agent reports it again.
// The panel also lists the automatic review Orc ran before Ship. The files that
// review did not read fold under its row and count in a pill of their own.
import { CARD_CHEVRON, animateCardFold, cardPreference, flipCardPreference, selectingTextIn, wireCardHead } from './chat-card.js';
import { EXTERNAL_ICON, announce, esc, fileUrl, focusControl, keepRecent } from './core.js';
import { formatBytes } from './download-notice.js';
import { checkDetailsHtml as figmaDetails } from './figma.js';
import { sentLink } from './portable-runs.js';

// Each status and how a count of it reads: one word, or one for one check and
// another for more.
const CHECK_WORDS = [['pass', 'passed'], ['fixed', 'fixed'], ['answered', 'answered'], ['fail', 'failed'], ['main', ['fails on main', 'fail on main']],
  ['ignored', 'ignored'], ['manual', 'manually passed'],
  ['accepted', 'failed, accepted'], ['fixing', 'being fixed'], ['skip', 'skipped'], ['running', 'running'], ['unfinished', 'not finished']];
const CHECK_NAMES = { pass: 'Passed', fixed: 'Fixed', answered: 'Answered', fail: 'Failed', main: 'Fails on main too', accepted: 'Failed, accepted', fixing: 'Being fixed',
  ignored: 'Ignored', manual: 'Manually passed',
  skip: 'Skipped', running: 'Running', unfinished: 'Not finished' };
const counted = (status, count, named = false) => {
  const word = CHECK_WORDS.find(([key]) => key === status)[1];
  return `${count}${named ? (count === 1 ? ' check' : ' checks') : ''} ${Array.isArray(word) ? word[count === 1 ? 0 : 1] : word}`;
};
const countByStatus = checks => {
  const counts = Object.fromEntries(CHECK_WORDS.map(([status]) => [status, 0]));
  for (const check of checks) counts[check.status] += 1;
  return counts;
};

// A check still marked running once the agent has stopped never finished, so
// it reads as that instead of spinning for good. A failure that happens on
// main too gets its own status, `main`, and one the agent gave a reason to
// leave gets `accepted`. A failure with a run started to fix
// it is `fixing` while that run works, `fixed` once it merged, and `answered`
// once it ended as an answer instead (serve.py's check_fix_run), so a check a
// run already looked into does not offer Fix it again. Only the statuses Orc
// reports come in: `main`, `accepted`, `fixing`, `fixed`, `answered` and
// `unfinished` are its own words for them.
function settledChecks(checks, working) {
  return (checks || []).filter(check => check && !check.deploymentOnly && (
    ['pass', 'fail', 'skip', 'running'].includes(check.status) || (check.status === 'unfinished' && Array.isArray(check.unread))))
    .map(check => {
      if (check.status === 'running' && !working) return { ...check, status: 'unfinished' };
      if (check.status !== 'fail') return check;
      if (check.decision?.action === 'ignore') return { ...check, status: 'ignored' };
      if (check.decision?.action === 'force-pass') return { ...check, status: 'manual' };
      if (check.fix && typeof check.fix.id === 'string') {
        const status = { merged: 'fixed', answered: 'answered' }[check.fix.state] || 'fixing';
        return { ...check, status };
      }
      if (check.onMain === true) {
        const { relatedFix, ...rest } = check;
        return relatedFix && typeof relatedFix.id === 'string'
          ? { ...rest, status: 'main', relatedFix } : { ...rest, status: 'main' };
      }
      if (typeof check.accepted === 'string' && check.accepted) return { ...check, status: 'accepted' };
      return check;
    });
}

// The checks that need the reader: failed, here or on main too, with no run
// started to fix them. Chat shows them only once the run reaches Ship.
const needsFix = check => check.status === 'fail' || check.status === 'main';
const failedChecks = view => view.filter(needsFix);
// Failures on Orc's own main that one press hands to one run. `mainFix` says
// how many tests are red there and which open run has some of them already.
const sharedMain = check => check.status === 'main' && !!check.mainFix;
const tracked = check => ['fixing', 'fixed', 'answered'].includes(check.status);
const originalReport = check => tracked(check) ? { ...check, status: check.onMain ? 'main' : 'fail' } : check;
function chatChecks(checks, working, { show = true } = {}) {
  if (!show) return [];
  return settledChecks(checks, working).filter(check =>
    check.status === 'fail' || (check.status === 'main' && !working) || tracked(check));
}

// What the list adds up to.
function checksSummary(checks) {
  const counts = countByStatus(checks);
  const statuses = CHECK_WORDS.map(([status]) => status).filter(status => counts[status]);
  const first = ['running', 'fail', 'unfinished', 'main', 'fixing', 'pass', 'fixed', 'answered', 'accepted', 'manual', 'ignored']
    .find(status => counts[status]) || 'skip';
  const ordered = [first, ...statuses.filter(status => status !== first)];
  const pills = ordered.map((status, index) => ({ status, text: counted(status, counts[status], index === 0) }));
  const rest = pills.slice(1).map(part => part.text);
  const title = pills[0].text;
  const count = rest.join(' · ');
  if (counts.running) return { state: 'running', title: 'Verifying',
    count: statuses.map(status => counted(status, counts[status])).join(' · '), pills };
  if (counts.fail) return { state: 'failed', title, count, pills };
  if (counts.unfinished) return { state: 'unfinished', title, count, pills };
  if (counts.main) return { state: 'main', title: `${counts.main} check${counts.main === 1 ? ' already fails' : 's already fail'} on main`, count, pills };
  if (counts.fixing) return { state: 'fixing', title, count, pills };
  return { state: 'done', title: [title, ...rest].join(' · '), count: '', pills };
}

function checkDetail(check) {
  // Automatic review describes its own coverage, including a partial result.
  if (Array.isArray(check.unread) && check.detail) return check.detail;
  if (check.status === 'unfinished') return check.incomplete && check.detail ? `Not finished: ${check.detail}` : 'Not finished';
  const detail = check.detail || '';
  if (check.status !== 'skip') return detail;
  return !detail ? 'Skipped' : /^skipped\b/i.test(detail) ? detail : `Skipped: ${detail}`;
}

const CHECK_RING = '<circle cx="8" cy="8" r="7.25" fill="none" stroke="currentColor" stroke-width="1.5"/>';
const CHECK_MARK = body => `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const TICK = CHECK_MARK(`${CHECK_RING}<path d="M4.7 8.3l2.2 2.2 4.4-4.8"/>`);
const EXCLAMATION = CHECK_MARK(`${CHECK_RING}<path d="M8 4.6v4.1"/><circle cx="8" cy="11.2" r=".55" fill="currentColor"/>`);
const SPINNER = '<span class="status-spinner" aria-hidden="true"></span>';
const CHECK_MARKS = {
  pass: TICK,
  fixed: TICK,
  manual: TICK,
  ignored: CHECK_MARK(`${CHECK_RING}<path d="M5 8h6"/>`),
  // A run answered it rather than changing anything: two lines of text.
  answered: CHECK_MARK(`${CHECK_RING}<path d="M5.2 6.8h5.6M5.2 9.4h3.6"/>`),
  fail: CHECK_MARK(`${CHECK_RING}<path d="M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8"/>`),
  main: EXCLAMATION,
  accepted: EXCLAMATION,
  fixing: SPINNER,
  skip: CHECK_MARK(`${CHECK_RING}<path d="M5 8h6"/>`),
  running: SPINNER,
  unfinished: CHECK_MARK('<circle cx="8" cy="8" r="7.25" stroke-width="1.5" stroke-dasharray="2.6 2.4"/>'),
};

// Backticks in a detail mark a command, as they do in the agent's messages.
const inlineCode = text => text.split(/(`[^`]+`)/).map(part => (/^`[^`]+`$/.test(part)
  ? `<code translate="no">${esc(part.slice(1, -1))}</code>` : esc(part))).join('');

// The lightbox items for a check's pictures (ui/run_checks.py lists them).
function checkPictures(runId, check) {
  const pictures = Array.isArray(check.pictures) ? check.pictures.filter(picture => picture && typeof picture.path === 'string') : [];
  return pictures.map((picture, index) => {
    const label = typeof picture.label === 'string' ? picture.label : '';
    const name = label || picture.path.split('/').pop();
    return { src: fileUrl(runId, picture.path), label, set: -1,
      alt: pictures.length > 1 ? `${check.label}, picture ${index + 1} of ${pictures.length}: ${name}` : `${check.label}: ${name}` };
  });
}

// A plain click on a check's Open link shows its pictures in Orc's lightbox,
// in Chat and in the Pull request panel alike; a modified click still opens
// the file itself.
document.addEventListener('click', event => {
  const link = event.target.closest?.('a.run-check-open[data-pictures]');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  let items;
  try { items = JSON.parse(link.dataset.pictures); } catch { return; }
  if (!Array.isArray(items) || !items.length) return;
  event.preventDefault();
  window.postMessage({ type: 'orc-lightbox', items, i: 0 }, location.origin);
});

// A crossed-out eye: hides a row from Chat's card.
const HIDE_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.7 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-2.2 3.2M6.6 6.6C4.1 8 2.6 10.3 2 12c1 2.5 5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';

const checkKey = check => check.id || check.label;

const fixLink = check => `<a href="#${encodeURIComponent(check.fix.id)}" data-focus-key="fix-run:${esc(check.id)}">${esc(check.fix.title || check.fix.id)}</a>`;

function trackedLine(check) {
  return `<span class="chat-check-tracked"><strong>${esc(check.label)}</strong> <span>${CHECK_NAMES[check.status]} in</span> ${fixLink(check)}</span>`;
}

// Plugins draw more under a check they report (app-plugins/README.md): a
// row whose `details` name the plugin gets what its `render({runId, check})`
// returns, as markup the plugin has escaped. Only the Pull request panel's
// Checks section draws it; Chat's card stays one line a check.
const rowExtensions = new Map();

export function extendCheckRows(plugin, render) {
  rowExtensions.set(plugin, render);
  return () => { if (rowExtensions.get(plugin) === render) rowExtensions.delete(plugin); };
}

extendCheckRows('figma', ({ runId, check }) => figmaDetails(runId, check.details));

// The files a review did not read in full (groups in ui/review_text.py), one
// closed fold for each kind. The Review tab lists a PR review's files the same way.
const FILE_CHANGES = { added: 'Added', changed: 'Changed', deleted: 'Deleted', renamed: 'Renamed' };
export const unreadCount = groups => groups.reduce((count, group) => count + group.files.length + group.more, 0);

export function unreadFilesHtml(id, groups) {
  return groups.map(({ kind, label, note, files, more }) => `<details class="review-unread" data-rollout="${esc(id)}-${esc(kind)}" data-start-open="false">
      <summary>${CARD_CHEVRON}${esc(label)}</summary>
      ${note ? `<p>${esc(note)}</p>` : ''}
      <ul>${files.map(file => `<li><code translate="no">${esc(file.path)}</code><small>${FILE_CHANGES[file.change] || ''}</small><small>${formatBytes(file.bytes)}</small></li>`).join('')}</ul>
      ${more ? `<p>And ${more} more.</p>` : ''}
    </details>`).join('');
}

function checkExtraHtml(runId, check) {
  if (check.unread?.length) return `<div class="run-check-extra">${unreadFilesHtml(check.id, check.unread)}</div>`;
  const render = check.details && rowExtensions.get(check.details.plugin);
  if (!render) return '';
  try {
    const html = render({ runId, check });
    return html ? `<div class="run-check-extra">${html}</div>` : '';
  } catch (error) {
    console.error(error);
    return '';
  }
}

function checkResponseHtml(check, review) {
  const decided = check.status === 'ignored' || check.status === 'manual';
  const editable = review && check.reviewToken && (needsFix(check) || check.status === 'accepted' || decided);
  if (!editable && !decided) return '';
  const reply = review?.replies.get(check.reviewToken);
  const disabled = reply?.busy ? 'disabled' : '';
  const prompt = check.reasonRequired ? 'Add a reason to ignore or force pass this required check…'
    : review?.canSend ? 'Tell the agent what to change or explain why this is OK…' : 'Explain why this is OK…';
  const action = (id, label, title) => `<button type="button" class="chat-checks-link" data-check-action="${id}" data-focus-key="${id}:${esc(check.id)}" title="${title}" ${disabled}>${label}</button>`;
  const controls = decided
    ? `<div class="check-response-actions"><span class="check-decision">${CHECK_NAMES[check.status]}${check.decision.comment ? `: ${esc(check.decision.comment)}` : ''}</span>
        ${editable ? action('undo', 'Undo', 'Restore the failed check') : ''}</div>`
    : `<textarea rows="2" maxlength="1000" data-focus-key="comment:${esc(check.id)}" aria-label="Comment on ${esc(check.label)}" ${disabled} placeholder="${prompt}"></textarea>
       <div class="check-response-actions">
         ${action('ignore', 'Ignore', 'Set this failure aside with your comment')}
         ${action('force-pass', 'Force pass', 'Mark this check as manually passed with your comment')}
         ${review.canSend ? `<button type="button" class="chat-action is-primary" data-check-action="send" data-focus-key="send:${esc(check.id)}" disabled>Send to agent</button>` : ''}
       </div>`;
  return `<div class="check-response" role="group" aria-label="Review ${esc(check.label)}" data-check-token="${esc(check.reviewToken)}">
    ${controls}${reply?.note ? `<p class="chat-checks-note" ${reply.error ? 'data-error role="alert"' : 'role="status"'}>${esc(reply.note)}</p>` : ''}
  </div>`;
}

function checkRowHtml(runId, check, { hideable = false, extras = false, review } = {}) {
  const detail = checkDetail(check);
  const label = check.kind === 'command' ? `<code translate="no">${esc(check.label)}</code>` : esc(check.label);
  const pictures = checkPictures(runId, check);
  const isLog = !pictures.length && typeof check.artifact === 'string' && check.artifact.endsWith('.log');
  const open = check.artifact
    ? `<a class="run-check-open" href="${esc(fileUrl(runId, check.artifact))}" target="_blank" rel="noopener" data-focus-key="open:${esc(check.id)}"${pictures.length ? ` data-pictures="${esc(JSON.stringify(pictures))}"` : ` data-text-stage data-text-title="${esc(check.label)}" data-text-path="${esc(check.artifact)}" data-copy-label="${isLog ? 'Copy log' : 'Copy file'}"`} aria-label="${pictures.length ? 'View the pictures' : isLog ? 'Open the log' : 'Open the file'} for: ${esc(check.label)}">${isLog ? 'View log' : 'Open'}</a>` : '';
  // A failure on main too says so first, in the card's amber; one a run is
  // fixing names that run first, linked. When another build in the same repo
  // looks like it is already fixing an on-main failure, flag it beside the mark.
  // An accepted one gives the reason it stands, then what failed.
  const onMain = check.status === 'main' ? CHECK_NAMES.main : '';
  const accepted = check.status === 'accepted' ? `Accepted: ${check.accepted}` : '';
  const fixing = tracked(check);
  const fixVerb = CHECK_NAMES[check.status];
  const fixedIn = fixing ? `${fixVerb} in ${check.fix.title || check.fix.id}` : '';
  const related = check.status === 'main' && check.relatedFix ? check.relatedFix : null;
  const relatedVerb = related ? (related.state === 'merged' ? 'Possibly fixed' : 'Possibly being fixed') : '';
  const relatedIn = related ? `${relatedVerb} in ${related.title || related.id}` : '';
  const lead = onMain ? `<span class="run-check-on-main">${onMain}</span>`
    : accepted ? `<span class="run-check-accepted">${inlineCode(accepted)}</span>`
    : fixing ? `<span class="run-check-fix">${fixVerb} in ${fixLink(check)}</span>` : '';
  const relatedLead = related
    ? `<span class="run-check-related-fix"${related.state === 'merged' ? ' data-state="merged"' : ''}>${relatedVerb} in <a href="#${encodeURIComponent(related.id)}" data-focus-key="related-fix:${esc(check.id)}">${esc(related.title || related.id)}</a></span>` : '';
  const said = [onMain || accepted || fixedIn, relatedIn, detail].filter(Boolean);
  const sent = check.sentTo && sentLink(check.sentTo);
  const textParts = [lead, sent && `Sent to ${sent}`, relatedLead, detail && inlineCode(detail)].filter(Boolean);
  const detailHtml = open
    ? (textParts.length
      ? `<span class="run-check-detail-text">${textParts.join(' · ')}</span><span class="run-check-detail-sep"> · </span>${open}`
      : open)
    : textParts.join(' · ');
  const hide = hideable
    ? `<button type="button" class="run-check-hide" data-check-hide title="Hide this check" aria-label="Hide: ${esc(check.label)}" data-focus-key="hide:${esc(checkKey(check))}">${HIDE_ICON}</button>` : '';
  return `<li class="run-check" data-status="${check.status}" data-check-id="${esc(checkKey(check))}">
      <span class="run-check-mark">${CHECK_MARKS[check.status]}<span class="sr-only">${['main', 'accepted', 'fixing'].includes(check.status) ? 'Failed' : CHECK_NAMES[check.status]}:</span></span>
      <span class="run-check-label">${label}</span>
      ${detailHtml ? `<span class="run-check-detail"${said.length ? ` title="${esc(said.join(' · '))}"` : ''}>${detailHtml}</span>` : ''}${hide}${extras ? checkExtraHtml(runId, check) : ''}
      ${extras ? checkResponseHtml(check, review) : ''}
    </li>`;
}

export const checkRowsHtml = (runId, checks, options) => checks.map(check => checkRowHtml(runId, check, options)).join('');

// The rows hidden from Chat's card, by run, kept in this browser like the
// card's fold. Each hidden check keeps the report it was hidden at, so a new
// report of it (its own time, or a new result) brings it back.
const HIDDEN_RUNS_MAX = 128;
const hiddenKey = runId => `orc-checks-hidden:${runId}`;
const hiddenRuns = new Map();
const reportOf = check => JSON.stringify([originalReport(check).status, check.detail || '', check.updatedAt || '']);

function hiddenChecks(runId) {
  let entry = hiddenRuns.get(runId);
  if (!entry) {
    let saved;
    try { saved = JSON.parse(localStorage.getItem(hiddenKey(runId))); } catch {}
    entry = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  }
  return keepRecent(hiddenRuns, runId, entry, HIDDEN_RUNS_MAX);
}

function saveHiddenChecks(runId, hidden) {
  keepRecent(hiddenRuns, runId, hidden, HIDDEN_RUNS_MAX);
  try {
    if (Object.keys(hidden).length) localStorage.setItem(hiddenKey(runId), JSON.stringify(hidden));
    else localStorage.removeItem(hiddenKey(runId));
  } catch {}
}

// Splits the card's checks into the rows that show and the ones hidden, and
// forgets a hidden check once it comes in with a new report. One that is not
// listed now (before Ship, or passing for a while) stays remembered.
function splitHidden(runId, view) {
  const hidden = hiddenChecks(runId);
  const kept = { ...hidden };
  const shown = [];
  let hiddenCount = 0;
  for (const check of view) {
    const key = checkKey(check);
    if (!(key in hidden)) shown.push(check);
    else if (hidden[key] === reportOf(check)) hiddenCount += 1;
    else { delete kept[key]; shown.push(check); }
  }
  if (Object.keys(kept).length !== Object.keys(hidden).length) saveHiddenChecks(runId, kept);
  return { shown, hiddenCount };
}

// The rows the reader opened in Chat's card, by run, for as long as Orc is open.
const OPEN_ROWS_MAX = 64;
const openRows = new Map();

// On a wide card each row is cut to one line. A row whose name or result is cut
// short can be opened to read in full (and closed again); one that fits stays
// plain, with no pointer and nothing to focus.
function markCheckRows(list, runId) {
  const opened = openRows.get(runId);
  // chat.css sets this flag only where rows sit on one line; a narrow card
  // already shows every row in full.
  const oneLine = getComputedStyle(list).getPropertyValue('--run-check-one-line').trim() === '1';
  for (const row of list.querySelectorAll('.run-check')) {
    const open = !!opened?.has(row.dataset.checkId);
    const name = row.querySelector('.run-check-label');
    row.toggleAttribute('data-open', open);
    const cut = oneLine && (open || [...row.querySelectorAll('.run-check-label, .run-check-detail, .run-check-detail-text')]
      .some(part => part.scrollWidth > part.clientWidth));
    row.toggleAttribute('data-expandable', cut);
    if (cut) {
      name.tabIndex = 0;
      name.setAttribute('role', 'button');
      name.setAttribute('aria-expanded', String(open));
      name.dataset.focusKey = `row:${row.dataset.checkId}`;
    } else {
      for (const attribute of ['role', 'tabindex', 'aria-expanded', 'data-focus-key']) name.removeAttribute(attribute);
    }
  }
}

function toggleCheckRow(row, runId) {
  if (!row?.hasAttribute('data-expandable')) return;
  const open = !row.hasAttribute('data-open');
  const opened = keepRecent(openRows, runId, openRows.get(runId) || new Set(), OPEN_ROWS_MAX);
  opened[open ? 'add' : 'delete'](row.dataset.checkId);
  row.toggleAttribute('data-open', open);
  row.querySelector('.run-check-label').setAttribute('aria-expanded', String(open));
}

// Opening and closing rows, by pointer or from the keyboard. The Open link
// keeps its own job, and selecting a row's text does not toggle it.
function wireCheckRows(list, runId) {
  list.onclick = event => {
    const row = event.target.closest('.run-check');
    if (!row || event.target.closest('a, button')) return;
    if (!selectingTextIn(row)) toggleCheckRow(row, runId);
  };
  list.onkeydown = event => {
    if ((event.key !== 'Enter' && event.key !== ' ') || !event.target.matches('.run-check-label[role="button"]')) return;
    event.preventDefault();
    toggleCheckRow(event.target.closest('.run-check'), runId);
  };
}

// Which rows are cut short changes with the card's width, so it is measured again.
const rowObservers = new WeakMap();
function watchCheckRows(host, runId) {
  rowObservers.get(host)?.disconnect();
  if (typeof ResizeObserver !== 'function') return;
  let width = host.clientWidth;
  const observer = new ResizeObserver(() => {
    if (host.clientWidth === width) return;
    width = host.clientWidth;
    const list = host.querySelector('.chat-card:not(.chat-card-ghost) .run-checks');
    if (list && !list.hidden) markCheckRows(list, runId);
  });
  observer.observe(host);
  rowObservers.set(host, observer);
}

// What the card asks: in this run's Chat, only the run's own red failures so the
// agent fixes and re-reports them here, or those on main when it has none of its
// own (Fix in this run); a new run gets every failed check.
function fixRequest(view, { inRun = false } = {}) {
  const own = view.filter(check => check.status === 'fail');
  const targets = inRun && own.length ? own : failedChecks(view);
  const lines = targets.map(check => {
    const log = typeof check.artifact === 'string' && check.artifact.endsWith('.log') ? ` (log: ${check.artifact})` : '';
    return `- ${check.label}${check.detail ? `: ${check.detail}` : ''}${check.status === 'main' ? ' (fails on main too)' : ''}${log}`;
  });
  const again = 'then run them again and report each one with orc-check:';
  const lead = !inRun ? 'Fix the checks that failed in this run:'
    : own.length ? `Fix the checks that failed, ${again}`
      : `These checks fail on main too. Fix them in this run anyway, ${again}`;
  return [lead, ...lines].join('\n');
}

// Build the labels and their actions together. A shared fix takes all the
// tests failing on main, so leave those rows out of the new conversation.
function checkFixes(failed, { onFixInRun, onFixInNewRun, onFix, onFixMain, onLinkFixRun, mainPress, working }) {
  const fixNew = onFixInNewRun || onFix;
  const shared = onFixMain && failed.find(sharedMain)?.mainFix;
  const other = shared ? failed.filter(check => !sharedMain(check)) : failed;
  const related = failed.filter(check => check.relatedFix);
  const own = failed.some(check => check.status === 'fail');
  const actions = [];
  let note = '';
  if (!failed.length) return { actions, note };
  if (!own) note = failed.length === 1 ? "This failure doesn't block shipping." : "These failures don't block shipping.";
  else if (working && onFixInRun) note = 'This run can start the fix when the current turn ends.';
  else if (onFixInRun && failed.some(check => check.status === 'main')) note = 'This run will only fix its own failures.';

  if (onFixInRun) actions.push({
    label: 'Fix in this run',
    run: () => onFixInRun(fixRequest(failed, { inRun: true })),
  });
  if (other.length && fixNew) actions.push({
    label: !shared ? 'Fix in a new run' : other.length === 1
      ? `Fix “${other[0].label}” in a new run` : `Fix the other ${other.length} checks in a new run`,
    run: () => fixNew(fixRequest(other), other.map(check => check.id)),
  });
  if (shared) {
    const tests = shared.tests === 1 ? '1 test' : `${shared.tests} tests`;
    if (mainPress?.starting) note = shared.runId ? 'Adding checks to the run fixing main.' : `Starting a run for ${tests} on main.`;
    actions.push({
      label: shared.runId ? 'Add to the run fixing main' : `Fix ${tests} on main in a new run`,
      run: onFixMain,
    });
  }
  if (related.length && onLinkFixRun) {
    const runs = new Set(related.map(check => check.relatedFix.id)).size === 1 ? 'that run' : 'those runs';
    const merged = related.every(check => check.relatedFix.state === 'merged');
    actions.push({
      label: merged ? `Mark as fixed by ${runs}` : `Track ${runs} as the fix`,
      run: () => onLinkFixRun(related.map(check => ({ checkId: check.id, fixRunId: check.relatedFix.id }))),
    });
  }
  const error = shared && mainPress?.error;
  return { actions, starting: shared && mainPress?.starting, note: error ? `Could not start the fix. ${error}` : note, error };
}

// What the Pull request panel offers: the fixes Chat's card would, for the
// same failures, whatever rows the reader hid there.
export function panelFixes(checks, options) {
  return checkFixes(failedChecks(chatChecks(checks, options.working)), options);
}

function checksFootHtml({ actions, note, starting, error }, hiddenCount, listed) {
  const showHidden = hiddenCount
    ? `<button type="button" class="chat-checks-link" data-checks-show-hidden data-focus-key="show-hidden">Show ${hiddenCount} hidden</button>` : '';
  let fix = '';
  if (actions.length === 1) {
    fix = `<orc-button variant="ghost" size="compact" data-focus-key="fix" ${starting ? 'disabled' : 'data-fix-index="0"'}>${starting ? 'Starting…' : esc(actions[0].label)}</orc-button>`;
  } else if (actions.length) {
    const trigger = starting ? 'Starting…' : 'Fix it';
    fix = `<orc-menu size="compact" label="Fix checks" trigger-label="${trigger}" data-focus-key="fix" ${starting ? 'disabled' : ''}>
        <span slot="trigger">${trigger}</span>
        ${actions.map(({ label }, index) => `<button type="button" role="menuitem" data-fix-index="${index}">${esc(label)}</button>`).join('')}
      </orc-menu>`;
  }
  if (!fix && !showHidden && !note) return '';
  return `<div class="chat-checks-foot" ${listed ? '' : 'hidden'}>
      ${note ? `<p class="chat-checks-note"${error ? ' data-error role="alert"' : ''}>${esc(note)}</p>` : ''}
      <div class="chat-checks-actions">${showHidden}${fix}</div>
    </div>`;
}

const checksFoldKey = runId => `orc-checks:${runId}`;
// The control to focus once a hide or show repaints the card.
const pendingFocus = new WeakMap();

// `onFixInRun(text)` sends the request in this run's Chat while the run is open,
// `onFixInNewRun(text, checkIds)` (or legacy `onFix`) opens a new conversation
// noted on those checks, and
// `onLinkFixRun(links)` records a flagged related build as the check's fix run.
// `onFixMain()` gives everything red on Orc's own main to one run, with
// `mainPress` ({ starting } or { error }) saying how the last press went.
// Only failed checks show, so a run with none has no card. `onToggle` repaints
// whatever shares the card's place once the reader folds or opens it, and
// `onHid(check, step)` offers a hidden row's undo and redo. Returns
// whether the card stands open, and `fold()` to fold it for a card that takes
// its place.
export function renderChecksCard(host, options) {
  const { runId, checks, working, show = true, onToggle, onAfterFold, onHid } = options;
  const repaint = () => (onToggle ? onToggle() : renderChecksCard(host, options));
  const reports = chatChecks(checks, working, { show });
  // Rows the reader hid leave the card; with none left the card goes, as if none failed.
  const { shown: view, hiddenCount } = splitHidden(runId, reports);
  if (!view.length) {
    pendingFocus.delete(host);
    host.hidden = true;
    for (const name of ['signature', 'folded', 'listed']) delete host.dataset[name];
    // Kept once Chat has drawn, so a check failing later is announced.
    host.dataset.state = 'none';
    host.replaceChildren();
    return { open: false, fold() {} };
  }
  const failed = failedChecks(view);
  const linked = view.filter(tracked);
  const onlyLinked = !failed.length;
  const summary = checksSummary(onlyLinked ? linked : failed);
  const key = checksFoldKey(runId);
  const preference = cardPreference(key);
  // Once queued, keep main's failures out of the way. Opening them here
  // must not change whether a new failure in this run opens for review.
  const field = onlyLinked ? 'shownWhenDone'
    : options.mergeQueued && summary.state === 'main' ? 'shownAtShip' : 'minimized';
  const listed = field === 'minimized' ? !preference.minimized : preference[field];
  const flip = () => flipCardPreference(key, field);
  // A header with links keeps the full lane even with its details closed.
  const compact = !listed && !linked.length;
  const mainFix = onlyLinked && linked.some(check => check.onMain && check.status === 'fixing');
  const fixes = checkFixes(failed, options);
  const result = { open: listed, fold() { if (listed) flip(); } };
  const signature = JSON.stringify([runId, view, hiddenCount, summary.state, field, preference, fixes]);
  if (host.dataset.signature === signature) return result;
  const paint = () => {
    host.dataset.signature = signature;
    host.dataset.listed = String(listed);
    host.hidden = false;
    host.toggleAttribute('data-folded', compact);
    const focusKey = pendingFocus.get(host) || (host.contains(document.activeElement)
      ? document.activeElement.closest('[data-focus-key]')?.dataset.focusKey : null);
    pendingFocus.delete(host);
    host.innerHTML = `<section class="chat-card chat-checks-card" data-state="${summary.state}" ${linked.length ? 'data-tracked' : ''} ${mainFix ? 'data-main' : ''} ${compact ? 'data-folded' : ''} aria-labelledby="chat-checks-title">
      <div class="chat-card-head">
        <span class="chat-card-dot" aria-hidden="true"></span>
        <div class="chat-check-heading">
          <h2 id="chat-checks-title" class="${onlyLinked ? 'sr-only' : ''}">${esc(summary.title)}</h2>
          ${linked.map(trackedLine).join('')}
        </div>
        ${onlyLinked ? '' : `<span class="chat-card-count">${esc(summary.count)}</span>`}
        <button type="button" class="chat-card-toggle chat-card-fold chat-steps-toggle" aria-expanded="${listed}" aria-controls="chat-checks-list" aria-label="${listed ? 'Minimize checks' : 'Show checks'}" data-focus-key="toggle">${CARD_CHEVRON}</button>
      </div>
      <ul id="chat-checks-list" class="chat-card-body chat-card-list run-checks" ${listed ? '' : 'hidden'}>${checkRowsHtml(runId, view.map(originalReport), { hideable: true })}</ul>
      ${checksFootHtml(fixes, hiddenCount, listed)}
    </section>`;
    for (const button of host.querySelectorAll('[data-fix-index]')) {
      button.onclick = fixes.actions[button.dataset.fixIndex].run;
    }
    const showHidden = host.querySelector('[data-checks-show-hidden]');
    if (showHidden) {
      showHidden.onclick = () => {
        saveHiddenChecks(runId, {});
        announce(`Showing ${hiddenCount} hidden check${hiddenCount === 1 ? '' : 's'}.`);
        repaint();
      };
    }
    const list = host.querySelector('#chat-checks-list');
    for (const button of list.querySelectorAll('[data-check-hide]')) {
      button.onclick = () => {
        const row = button.closest('.run-check');
        const check = view.find(item => checkKey(item) === row.dataset.checkId);
        if (!check) return;
        const key = checkKey(check);
        const report = reportOf(check);
        const hide = () => saveHiddenChecks(runId, { ...hiddenChecks(runId), [key]: report });
        const isHidden = () => hiddenChecks(runId)[key] === report;
        hide();
        // Focus moves to the next row's hide button, or the one before, or Show hidden.
        const next = row.nextElementSibling || row.previousElementSibling;
        pendingFocus.set(host, next ? `hide:${next.dataset.checkId}` : 'show-hidden');
        onHid?.(check, { again: hide, stands: isHidden, canRedo: () => !(key in hiddenChecks(runId)),
          restore: () => {
            const hidden = { ...hiddenChecks(runId) };
            delete hidden[key];
            saveHiddenChecks(runId, hidden);
          } });
        repaint();
      };
    }
    if (listed) markCheckRows(list, runId);
    wireCheckRows(list, runId);
    watchCheckRows(host, runId);
    const toggle = host.querySelector('.chat-card-toggle');
    toggle.onclick = () => {
      flip();
      repaint();
    };
    wireCardHead(host.querySelector('.chat-card-head'), toggle);
    if (focusKey) {
      const target = host.querySelector(`[data-focus-key="${CSS.escape(focusKey)}"]`);
      focusControl(target && !target.closest('[hidden], [disabled]') ? target : toggle, { preventScroll: true });
    }
  };
  // A card already on screen travels to its folded row, or back.
  const moved = host.querySelector('.chat-card') && !linked.length && host.dataset.listed !== String(listed);
  if (moved) animateCardFold(host, paint, 'chat-checks-ghost', onAfterFold);
  else paint();
  // A card that comes or changes while Chat is open says so; one there when Chat opens does not.
  const said = host.dataset.state;
  host.dataset.state = summary.state;
  if (said && said !== summary.state) announce(`Verification: ${summary.title}.`);
  return result;
}

const LINEAR_TITLES = new Map([
  ['overlap', 'Risk of duplicate work'], ['conflict', 'Conflicting requirement'],
  ['regression', 'Risk of regression'], ['possible-fix', 'This change may fix another bug'],
]);
const LINEAR_WARNING = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path fill-rule="evenodd" d="M10.1 3.6a2.2 2.2 0 0 1 3.8 0l9 15.1a2.2 2.2 0 0 1-1.9 3.3H3a2.2 2.2 0 0 1-1.9-3.3ZM11 9a1 1 0 1 1 2 0v5a1 1 0 1 1-2 0Zm-.25 9a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 1 0-2.5 0Z"/></svg>';

export function linearFindingsHtml(checks) {
  const review = checks?.find(check => check?.id === 'linear-review' && check.status === 'pass');
  if (!Array.isArray(review?.linearFindings)) return '';
  const seen = new Set();
  return review.linearFindings.map(item => {
    const heading = LINEAR_TITLES.get(item?.kind);
    if (!heading || seen.has(item.id)
        || !['url', 'id', 'title', 'assignee', 'status', 'summary', 'action', 'expected', 'actual']
          .every(key => typeof item[key] === 'string' && item[key].trim())
        || !/^https:\/\/linear\.app\/[\w-]+\/issue\/[A-Z][A-Z0-9]*-\d+$/.test(item.url)
        || item.url.split('/').pop() !== item.id) return '';
    seen.add(item.id);
    const link = `href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"`;
    const note = item.kind === 'possible-fix';
    return `<article class="linear-finding" data-ticket="${esc(item.id)}" data-kind="${item.kind}" aria-label="${heading} · ${esc(item.id)}">
      <h2>${note ? '' : LINEAR_WARNING}${heading}</h2>
      <h3><a class="linear-ticket" ${link}>${esc(item.id)}</a> ${esc(item.title)}</h3>
      <div class="linear-owner">${esc(item.assignee || 'Unassigned')} · ${esc(item.status)}</div>
      <p>${esc(item.summary)}</p>
      <p class="linear-action">${esc(item.action)}</p>
      <div class="linear-actions">
        <a class="linear-link chat-action is-primary" ${link} aria-label="Open ${esc(item.id)} in Linear">Open in Linear ${EXTERNAL_ICON}</a>
        <details class="linear-comparison">
          <summary>${CARD_CHEVRON}Compare details</summary>
          <dl>
            <dt>Ticket acceptance criteria</dt><dd>${esc(item.expected)}</dd>
            <dt>This build</dt><dd>${esc(item.actual)}</dd>
          </dl>
        </details>
      </div>
    </article>`;
  }).join('');
}

const deploymentStates = { reproduced: 'fail', verified: 'pass', untested: 'main', running: 'running' };
function trialHtml(events, control) {
  if (!Array.isArray(events) || !events.length) return '';
  const route = control ? 'Control · both on the baseline' : 'Rollout · A baseline, B candidate';
  return `<strong>${route}</strong><ol>${events.map(event => {
    const facts = Object.entries(event.values || {}).map(([key, value]) => `${key} ${value}`).join(' · ');
    return `<li>${esc(event.role)} · ${esc(event.action)}${event.ok ? '' : ' · failed'}${facts ? `<br><code>${esc(facts)}</code>` : ''}</li>`;
  }).join('')}</ol>`;
}

function databaseFindingHtml(item, canApply, sent) {
  const q = item.queries;
  const counts = q && ['estimated', 'measured'].includes(q.kind) ? `<table class="database-counts">
    <caption>${q.kind === 'measured' ? 'Measured' : 'Estimated'} queries</caption>
    <thead><tr><th>Current PR</th><th>Proposed fix</th></tr></thead>
    <tbody><tr><td>${esc(String(q.current))}</td><td>${esc(String(q.proposed))}</td></tr></tbody></table>` : '';
  const diff = (text, sign) => text.split('\n').map(line => `<span>${sign} ${esc(line)}</span>`).join('');
  const preview = item.before && item.after && /^[0-9a-f]{64}$/.test(item.token);
  const fix = `<p>${esc(item.fix)}</p>${counts}<p>${esc(item.tradeoff)}</p>`;
  const submission = sent?.get(item.token);
  return `<details class="deployment-row database-risk" open data-result="main" data-rollout="risk-${esc(item.token)}">
    <summary>${CHECK_MARKS.main}<span>${esc(item.title)}</span>${CARD_CHEVRON}</summary>
    <div><p>${esc(item.reason)}</p><p><code>${esc(item.path).replaceAll('/', '/<wbr>')}:${esc(String(item.line))}</code></p>
    <p>${esc(item.evidence)}</p>
    ${preview ? `<details class="database-preview" data-rollout="fix-${esc(item.token)}">
      <summary>${CARD_CHEVRON}View proposed fix</summary>
      <pre aria-label="Proposed change"><code class="removed">${diff(item.before, '−')}</code><code class="added">${diff(item.after, '+')}</code></pre>
      ${fix}
      ${canApply ? `<button class="chat-action is-primary" data-database-fix="${esc(item.token)}" ${submission?.disabled ? 'disabled' : ''}>Apply fix and reverify</button>
      <p role="status">${esc(submission?.text || 'This run will apply the change and return to Ship for review.')}</p>` : ''}
    </details>` : fix}</div></details>`;
}

function deploymentSections(checks, canApply, sent) {
  const remaining = new Map();
  for (const check of checks) {
    const review = check?.database;
    if (Array.isArray(review?.findings) && review.findings.length) remaining.set(review.participant, check);
  }
  const sections = [];
  for (const check of checks) {
    if (!check?.deployment) continue;
    const pid = check.deployment.identity?.participant;
    sections.push(deploymentHtml(check, remaining.get(pid)?.database, canApply, sent));
    remaining.delete(pid);
  }
  for (const check of remaining.values()) sections.push(deploymentHtml(check, check.database, canApply, sent));
  return sections.join('');
}

function deploymentHtml(check, database, canApply, sent) {
  const report = check.deployment || { rows: [] };
  const risks = database?.findings || [];
  const riskPill = risks.length ? `<span class="pr-verification-pill" data-status="main">${risks.length} database risk${risks.length > 1 ? 's' : ''}</span>` : '';
  if (!Array.isArray(report?.rows)) return '';
  const rows = report.rows.filter(r => Object.hasOwn(deploymentStates, r.status));
  const pills = Object.entries(deploymentStates).map(([name, status]) => {
    const count = rows.filter(r => r.status === name).length;
    return count ? `<span class="pr-verification-pill" data-status="${status}">${count} ${name}</span>` : '';
  }).join('');
  const info = report.identity;
  const versions = info ? `<p>${esc(info.source)} · ${esc(info.baseline || '?')} → ${esc(info.head || '?')}<br>
    ${esc(info.runtime)}${info.seed == null ? '' : ` · seed ${esc(String(info.seed))}`}</p>` : '';
  const line = (key, mark, title, state, label, content) =>
    `<details data-rollout="${esc(check.id)}-${esc(String(key))}" class="deployment-row" data-result="${state}">
      <summary>${mark}<span>${esc(title)}</span><small>${label}</small>${CARD_CHEVRON}</summary>
      <div>${content}</div></details>`;
  const sequence = Array.isArray(report.sequence) ? line('plan',
    CHECK_MARK(`${CHECK_RING}<path d="M8 4v4l3 1.5"/>`), 'Deployment sequence and rollback', 'plan', '2 steps',
    report.sequence.map(text => `<p>${esc(text)}</p>`).join('')) : '';
  const pid = info?.participant || database?.participant;
  const participant = pid && pid !== 'primary' ? ` · ${esc(pid)}` : '';
  // Folded to its pills unless something failed or the database review found a risk.
  const open = check.status === 'fail' || risks.length > 0 || rows.some(row => row.status === 'reproduced');
  return `<details class="pr-verification deployment" data-rollout="${esc(check.id)}" data-start-open="${open}"${open ? ' open' : ''}>
    <summary class="deployment-head"><span class="pr-verification-title">Deployment safety${participant}</span>
      <span class="pr-verification-count" role="status">${riskPill}${pills}</span>${CARD_CHEVRON}</summary>
    <div data-section-body="deployment">
      ${report.headline ? `<p class="deployment-advice" data-result="${check.status}"><strong>${esc(report.headline)}</strong> ${esc(report.message)}</p>` : ''}
      ${risks.map(item => databaseFindingHtml(item, canApply, sent)).join('')}
      ${rows.map((row, i) => line(row.key || i, CHECK_MARKS[row.status === 'untested' ? 'skip' : deploymentStates[row.status]],
        row.name, deploymentStates[row.status], row.status[0].toUpperCase() + row.status.slice(1),
        `${row.trigger ? `<p>${esc(row.trigger)}</p>` : ''}<p>${esc(row.reason)}</p>
          ${row.fix ? `<p><strong>Smallest fix</strong> · ${esc(row.fix)}</p>` : ''}
          ${trialHtml(row.events, false)}${trialHtml(row.control, true)}${versions}`)).join('')}
      ${sequence}
    </div></details>`;
}

// What the checks found that someone has to act on: a related Linear ticket, a
// deployment's safety and a database risk.
export const checkFindingsHtml = (checks, { canApply = false, sent } = {}) =>
  linearFindingsHtml(checks) + deploymentSections(checks || [], canApply, sent);

// The Pull request panel's section. `source` is "ship" when the run reported no
// checks and the rows are what it recorded at Ship instead. It starts folded to
// its header unless a check failed, here or on main too; `open` is the reader's
// own choice once made. When a check failed, passing checks fold into one
// expandable row below the failing/other rows and `passedOpen` keeps the
// reader's choice across panel refreshes. `fixes` (panelFixes) goes under the rows.
export function checksSectionHtml(runId, { checks, source } = {}, { open = null, passedOpen = false, working = false, fixes = null, review } = {}) {
  const linear = linearFindingsHtml(checks);
  const view = settledChecks(checks, working).filter(check =>
    (!linear || check.id !== 'linear-review') && !check.database?.findings?.length);
  if (!view.length) return '';
  const summary = checksSummary(view);
  const failed = failedChecks(view);
  const shown = open ?? failed.length > 0;
  const passing = failed.length || view.some(check => check.decision) ? view.filter(check => check.status === 'pass') : [];
  let bodyHtml;
  if (passing.length > 0) {
    const ownFailed = view.filter(check => check.status === 'fail');
    const mainFailed = view.filter(check => check.status === 'main');
    const other = view.filter(check => !['fail', 'main', 'pass'].includes(check.status));
    const lead = [...ownFailed, ...mainFailed, ...other];
    const passedLabel = counted('pass', passing.length, true);
    bodyHtml = `<ul class="run-checks">${checkRowsHtml(runId, lead, { extras: true, review })}</ul>
        <details class="pr-verification-passed"${passedOpen ? ' open' : ''}>
          <summary class="pr-verification-passed-head">
            <span class="pr-verification-passed-mark">${CHECK_MARKS.pass}</span>
            <span class="pr-verification-passed-label">${esc(passedLabel)}</span>
            ${CARD_CHEVRON}
          </summary>
          <ul class="run-checks">${checkRowsHtml(runId, passing, { extras: true })}</ul>
        </details>`;
  } else {
    bodyHtml = `<ul class="run-checks">${checkRowsHtml(runId, view, { extras: true, review })}</ul>`;
  }
  const unread = unreadCount(view.flatMap(check => check.unread || []));
  const pills = [...summary.pills, ...(unread ? [{ status: 'unread', text: `${unread} file${unread === 1 ? '' : 's'} not read` }] : [])]
    .map(pill => `<span class="pr-verification-pill" data-status="${pill.status}">${esc(pill.text)}</span>`).join(' · ');
  return `<section class="pr-verification" aria-label="Checks">
      <button type="button" class="pr-verification-head" data-section="verification" aria-expanded="${shown}">
        <span class="sr-only">Checks </span>
        <span class="pr-verification-mark" data-status="${summary.pills[0].status}">${CHECK_MARKS[summary.pills[0].status]}</span>
        <span class="pr-verification-count">${pills}</span>${CARD_CHEVRON}
      </button>
      <div data-section-body="verification"${shown ? '' : ' hidden'}>
        ${source === 'ship' ? '<p class="pr-verification-note">This run reported no checks as it worked. These are the commands and flows it recorded at Ship.</p>' : ''}
        ${bodyHtml}
        ${fixes ? checksFootHtml(fixes, 0, true) : ''}
      </div>
    </section>`;
}
