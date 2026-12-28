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

const open = run => ({ act: 'open', label: 'Open review', href: reviewHref(run) });
const openRun = run => (run.runId ? [{ act: 'run', label: 'Open run', href: runHref(run) }] : []);

const NOT_POSTED = 'Nothing is posted until you do';

// What a review's row says and offers: its first button is the row's own, and
// any other waits with the row's links. `press` is what your last press on the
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
    case 'asking': return { id: 'asking', tone: 'gate', text: 'Has a question', detail: 'The review waits for your answer', buttons: openRun(run) };
    case 'failed': return {
      id: 'failed', tone: 'fail', text: 'Failed', detail: '', error: run.error || '',
      buttons: [{ act: 'retry', label: 'Try again' }, ...openRun(run)],
    };
    case 'approve': {
      if (stale) {
        return { id: 'outdated', tone: 'warn', text: 'New commits', detail: 'since this review found nothing to post',
          buttons: [{ act: 'again', label: 'Review again' }, open(run)] };
      }
      const took = minutesBetween(run.startedAt, run.finishedAt);
      return { id: 'approve', tone: 'ok', text: 'Looks good', detail: `Nothing to post.${took === null ? '' : ` Reviewed in ${took} min`}`,
        buttons: [{ act: 'approve', label: 'Approve' }, open(run)] };
    }
    default: {
      const text = !run.comments ? 'Needs your call' : `${plural(run.comments, 'comment')} to ${run.state === 'comments' ? 'check' : 'post'}`;
      return { id: 'comments', tone: 'gate', text, detail: stale ? 'New commits since this review' : NOT_POSTED, buttons: [open(run)] };
    }
  }
}

// "20 min ago", "3h ago", "2 days ago".
export function agoText(iso, now = Date.now()) {
  const ms = now - Date.parse(iso || '');
  if (Number.isNaN(ms)) return '';
  const minutes = Math.max(1, Math.floor(ms / MINUTE_MS));
  if (minutes < 60) return `${minutes} min ago`;
  return minutes < 1440 ? `${Math.floor(minutes / 60)}h ago` : `${plural(Math.floor(minutes / 1440), 'day')} ago`;
}

const has = (logins, viewer) => (logins || []).some(login => String(login).toLowerCase() === viewer);
const after = (iso, than) => !!iso && !(Date.parse(iso) <= Date.parse(than || ''));

// What a pull request you reviewed says and offers while no Orc review of it
// is under way. `last` is your last Orc review of it (snapshot.lastReviews):
// one posted since GitHub was read (`readAt`) counts, so whatever the author
// did before it is answered. `canReview` says Orc can start another.
export function reviewedView(row, { last = null, readAt = '', viewer = '', canReview = false, now = Date.now(), press = null } = {}) {
  const seen = row.reviewActivity || {};
  const postedAt = last?.event ? last.at : '';
  const newest = after(postedAt, seen.reviewedAt) && after(postedAt, readAt);
  const at = newest ? postedAt : seen.reviewedAt || postedAt;
  const me = viewer.toLowerCase();
  const verdict = newest ? last.event : has(row.approvedBy, me) ? 'APPROVE' : has(row.changesRequestedBy, me) ? 'REQUEST_CHANGES' : 'COMMENT';
  const ago = agoText(at, now);
  const did = { APPROVE: 'approved', REQUEST_CHANGES: 'asked for changes' }[verdict] || 'commented';
  const you = ago ? `, you ${did} ${ago}` : '';
  const author = row.author || 'the author';
  const news = key => (newest && !after(seen[key], postedAt) ? '' : seen[key]);
  const [asked, replied, pushed] = ['reRequestedAt', 'repliedAt', 'pushedAt'].map(news);
  const back = (id, text, detail) => ({ id, tone: 'gate', text, detail });
  const view = asked ? back('rereview', 'Re-review requested', `by ${author}`)
    : replied ? back('replied', 'Author replied', pushed ? `${author} pushed new commits` : `${author}, ${agoText(replied, now)}`)
      : pushed ? back('pushed', 'New commits', `by ${author}, ${agoText(pushed, now)}`)
        : verdict === 'APPROVE' ? { id: 'you-approved', tone: 'ok', text: 'You approved', detail: ago }
          : { id: 'author', tone: 'neutral', text: 'Waiting on author', detail: `${author}${you}` };
  const starting = press?.state === 'starting';
  return { ...view, error: press?.error || '', buttons: [
    ...(canReview ? [{ act: 'rereview', label: starting ? 'Starting…' : 'Re-review', busy: starting }] : []),
    ...(last ? [{ act: 'last', label: 'Last review', href: `#${encodeURIComponent(last.runId)}` }] : []),
  ] };
}

// Your reviews' two groups: what needs you, finished Orc reviews first, then
// what is under way or waits on its author, the ones you approved last.
// `viewOf` is reviewedView for a row with no Orc review under way.
export function groupReviews(rows, runOf, viewOf) {
  const needs = row => (runOf(row) ? waitsOnYou(runOf(row)) : viewOf(row).tone === 'gate');
  const inOrder = list => {
    const { yours, rest } = splitReviews(list, runOf);
    const approved = row => viewOf(row).id === 'you-approved';
    return [...yours, ...rest.filter(row => !approved(row)), ...rest.filter(approved)];
  };
  return { needs: inOrder(rows.filter(needs)), rest: inOrder(rows.filter(row => !needs(row))) };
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
