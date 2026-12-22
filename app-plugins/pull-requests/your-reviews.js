// Your reviews on the Pull requests board: what a row says about the pull
// request's newest Orc review, the order those rows come in, and how a group
// offers to review them all. No DOM here, so tests import this file on its own.

// The most reviews one press starts, as REVIEW_BATCH_MAX in backend.py.
export const REVIEW_BATCH_MAX = 20;

const MINUTE_MS = 60000;
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

function minutesBetween(from, to) {
  const ms = Date.parse(to || '') - Date.parse(from || '');
  return Number.isNaN(ms) || ms < 0 ? null : Math.max(1, Math.round(ms / MINUTE_MS));
}

const soFar = (startedAt, now) => {
  const minutes = minutesBetween(startedAt, new Date(now).toISOString());
  if (minutes === null) return '';
  return minutes < 60 ? `${minutes} min so far` : `${Math.floor(minutes / 60)} h ${minutes % 60} min so far`;
};

// The review read the pull request at an older commit than its newest one.
const outdated = (run, row) => !!run.commit && !!row.headOid && run.commit !== row.headOid;

// Where a finished review opens: its drafted comments while they still need
// checking, which the run's own page asks about, else its Your review tab.
export const reviewHref = run => `#${encodeURIComponent(run.runId)}${run.state === 'comments' ? '' : '/__review__'}`;
export const runHref = run => `#${encodeURIComponent(run.runId)}`;

const open = (run, lead = false) => ({ act: 'open', label: 'Open review', href: reviewHref(run), lead });
const openRun = (run, lead = false) => (run.runId ? [{ act: 'run', label: 'Open run', href: runHref(run), lead }] : []);

const NOT_POSTED = 'Nothing is posted until you do';

// What a review's row says and offers. `press` is what your last press on the
// row came to: `approving`, `approved`, `starting`, or an `error` to show.
// Approve only goes with a review of the newest commit that has nothing to
// post, since the row shows all there is to approve.
export function reviewView(run, row, now = Date.now(), press = null) {
  const view = shownReview(run, row, now);
  if (press?.state === 'approved') return { ...view, id: 'approved', tone: 'ok', text: 'Approved', detail: 'just now', error: '', buttons: openRun(run) };
  const busy = { approving: ['approve', 'Approving…'], starting: ['retry', 'Starting…'] }[press?.state];
  return {
    ...view,
    // New commits are why an approval was refused, and the row now says so itself.
    error: (view.id !== 'outdated' && press?.error) || view.error || '',
    buttons: view.buttons.map(button => (busy?.[0] === button.act ? { ...button, label: busy[1], busy: true } : button)),
  };
}

function shownReview(run, row, now) {
  const stale = outdated(run, row);
  switch (run.state) {
    case 'queued': return { id: 'queued', tone: 'neutral', text: 'Waiting to start', detail: '', buttons: [] };
    case 'starting': return { id: 'starting', tone: 'active', text: 'Starting', detail: 'Checking out the pull request', buttons: [] };
    case 'reviewing': return { id: 'reviewing', tone: 'active', text: 'Reviewing', detail: soFar(run.startedAt, now), buttons: openRun(run) };
    case 'asking': return { id: 'asking', tone: 'gate', text: 'Has a question', detail: 'The review waits for your answer', buttons: openRun(run, true) };
    case 'failed': return {
      id: 'failed', tone: 'fail', text: 'Failed', detail: '', error: run.error || '',
      buttons: [{ act: 'retry', label: 'Try again', lead: true }, ...openRun(run)],
    };
    case 'approve': {
      if (stale) {
        return { id: 'outdated', tone: 'warn', text: 'New commits', detail: 'since this review found nothing to post',
          buttons: [{ act: 'again', label: 'Review again', lead: true }, open(run)] };
      }
      const took = minutesBetween(run.startedAt, run.finishedAt);
      return { id: 'approve', tone: 'ok', text: 'Looks good', detail: `Nothing to post.${took === null ? '' : ` Reviewed in ${took} min`}`,
        buttons: [{ act: 'approve', label: 'Approve', lead: true }, open(run)] };
    }
    default: {
      const text = !run.comments ? 'Needs your call' : `${plural(run.comments, 'comment')} to ${run.state === 'comments' ? 'check' : 'post'}`;
      return { id: 'comments', tone: 'gate', text, detail: stale ? 'New commits since this review' : NOT_POSTED, buttons: [open(run, true)] };
    }
  }
}

// Finished reviews lead, those one press ends first, then the ones under way,
// then those that never got there.
const ORDER = ['approve', 'comments', 'ready', 'asking', 'reviewing', 'starting', 'queued', 'failed'];

// `rows` split into your reviews, in that order, and the rest as they came.
export function splitReviews(rows, runOf) {
  const rank = row => ORDER.indexOf(runOf(row).state);
  return {
    yours: rows.filter(runOf).sort((a, b) => rank(a) - rank(b)),
    rest: rows.filter(row => !runOf(row)),
  };
}

// A review that waits on you rather than on its agent.
export const waitsOnYou = run => !!run && !['queued', 'starting', 'reviewing'].includes(run.state);

// How a group's heading offers all its reviews at once, or '' for a group
// with none or one, whose row has the button already.
export function reviewAllLabel(count) {
  if (count < 2) return '';
  if (count === 2) return 'Review both';
  return count > REVIEW_BATCH_MAX ? `Review first ${REVIEW_BATCH_MAX}` : `Review all ${count}`;
}
