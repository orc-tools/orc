// Says that a run your press finished has settled (settle_pressed_run in
// ui/serve.py), with Undo and the next run that needs you. Runs that finish
// while it is up join it. After a review it also carries what its Chat still
// offers: the next PR in the stack and your done reaction in Slack.
import { toast } from './core.js';
import { nextInStackHash, nextInStackText } from './chat.js';
import { rememberSettle, syncSettledRuns, undoSettle } from './filters.js';
import { onLiveEvent } from './live-events.js';
import { nextForYou, waitWords } from './next-for-you.js';
import { slackOffer } from './pr-review-card.js';

const REVIEWED = { APPROVE: 'Approved and settled', REQUEST_CHANGES: 'Changes requested and settled' };
const TITLES_NAMED = 3;
let finished = [];
// The runs the notice on the page names.
let told = [];
let shown = null;

export function finishTitle(rows) {
  if (rows.length > 1) return `${rows.length} runs finished and settled`;
  const [{ reason, live, verdict }] = rows;
  if (reason === 'reviewed') return REVIEWED[verdict] || 'Review posted and settled';
  return live ? 'Merged, live and settled' : 'Merged and settled';
}

function names(rows) {
  const named = rows.slice(0, TITLES_NAMED).map(row => row.title).join(', ');
  return named + (rows.length > TITLES_NAMED ? ` and ${rows.length - TITLES_NAMED} more` : '');
}

async function nextInStack(row) {
  if (row.reason !== 'reviewed') return null;
  const response = await fetch(`/api/runs/${encodeURIComponent(row.runId)}/next-in-stack`).catch(() => null);
  const { next } = response?.ok ? await response.json().catch(() => ({})) : {};
  const text = nextInStackText(next);
  return text && { words: `Next in this stack, ${text.pr}.`, hash: nextInStackHash(next) };
}

function nextRun() {
  const run = nextForYou('');
  return run && { words: `Next, “${run.meta.title || run.id}” ${waitWords(run)}.`, hash: `#${encodeURIComponent(run.id)}` };
}

export async function noticeFinished(event) {
  finished = [event, ...finished.filter(row => row.runId !== event.runId)];
  await syncSettledRuns();
  const next = await nextInStack(event) || nextRun();
  // Another finished meanwhile, and its own turn draws them both.
  if (finished[0] !== event) return;
  const rows = finished;
  for (const row of rows) rememberSettle(row.runId);
  const offers = rows.map(row => slackOffer(row.runId)).filter(Boolean);
  const actions = [
    next && { label: 'Open next', onClick: () => { location.hash = next.hash; } },
    ...offers.map(({ label, title, press }) => ({ label, title, onClick: press })),
    { label: 'Undo', title: rows.length > 1 ? 'Put these runs back in the list' : 'Put this run back in the list',
      onClick: () => undoSettle(rows[0].runId, rows.slice(1).map(row => ({ id: row.runId }))) },
  ].filter(Boolean);
  const content = { title: finishTitle(rows), kind: 'prose', tone: 'success', description: names(rows), actions,
    detail: `Nothing left for you here. ${next?.words || 'No other run needs you.'}`,
    // Your reaction in Slack is the one thing here that is still yours to do.
    duration: offers.length ? Infinity : undefined };
  told = rows;
  if (shown) shown.update(content);
  // A run that finishes as this closes is not in it yet, and gets its own.
  else shown = toast(content.title, { ...content, onDismiss: () => { shown = null; finished = finished.filter(row => !told.includes(row)); } });
}

export function startFinishNotices() {
  onLiveEvent('run-finished', noticeFinished);
}
