// What a row on the Pull requests board says and which rows show first. Each
// row says one reason beside its stamp, and a list shows five rows until you
// ask for the rest. No DOM here, so tests import this file on its own.

// A stack, or pull requests linked by a ticket, counts as one row and never splits.
export const ROWS_SHOWN = 5;

const NAMES = new Intl.ListFormat('en', { type: 'conjunction' });
const NAMES_SHOWN = 3;
const lowerFirst = text => text.charAt(0).toLowerCase() + text.slice(1);

// "Juno and Kit", or "A, B, C and 2 more".
export function shortNames(names) {
  const extra = names.length - NAMES_SHOWN;
  return NAMES.format(extra > 0 ? [...names.slice(0, NAMES_SHOWN), `${extra} more`] : names);
}

// Who asked for changes, as GitHub names them, else as the server's reasons do.
function changesBy(row) {
  if (Array.isArray(row.changesRequestedBy)) return row.changesRequestedBy;
  return (row.actionReasons || []).filter(reason => reason.kind === 'changes').map(reason => reason.label);
}

// What stands in a pull request's way, worst first, by the stamp that already says it.
function blockers(row) {
  const names = changesBy(row);
  return [
    row.reviewStatus === 'changes_requested' && ['changes', names.length ? `${shortNames(names)} ${names.length === 1 ? 'wants' : 'want'} changes` : 'changes requested'],
    row.checkStatus === 'failure' && ['checks', 'checks failing'],
    row.mergeable === 'CONFLICTING' && ['conflict', `conflicts with ${row.baseRef || 'its base branch'}`],
  ].filter(Boolean);
}

function approvals(row) {
  if (row.reviewStatus !== 'approved') return '';
  return row.approvals > 1 ? `${row.approvals} approvals` : 'approved';
}

const pickers = slack => (slack?.state === 'waiting' ? [] : slack?.people?.map(person => person?.name) || slack?.by || []).filter(Boolean);

function slackState(slack) {
  if (slack?.state === 'approved') return 'approved in Slack';
  if (slack?.state !== 'picked-up') return '';
  if (slack.byYou) return 'picked up by you';
  const names = pickers(slack);
  return names.length ? `picked up by ${shortNames(names)}` : 'picked up in Slack';
}

function feedbackBy(row) {
  const reason = (row.actionReasons || []).find(item => item.kind === 'feedback');
  if (!reason) return '';
  if (!reason.bot) return `comments from ${reason.label}`;
  return reason.label === 'Zerohands' && row.zerohands?.approved ? 'Zerohands replied after approval' : `${reason.label} reviewed`;
}

// The rest of the sentence a stamp starts, or '' when the stamp says it all.
function completes(row, status) {
  if (status.id === 'conflict') return `with ${row.baseRef || 'its base branch'}`;
  if (status.id === 'changes') return changesBy(row).length ? `from ${shortNames(changesBy(row))}` : '';
  if (status.id === 'feedback') return feedbackBy(row);
  if (status.id === 'reviewing' && pickers(row.slack).length) return row.slack.byYou ? 'by you' : `by ${shortNames(pickers(row.slack))}`;
  return status.detail ? lowerFirst(status.detail) : '';
}

// The one reason beside your own pull request's stamp: what else is in its
// way, else how the stamp's own sentence ends, else who approved or has it.
export function ownReason(row, status) {
  const other = blockers(row).find(([id]) => id !== status.id);
  return other?.[1] || completes(row, status) || approvals(row) || slackState(row.slack);
}

// Someone else's pull request: who wrote it, and why it is on your board or
// the first thing to know before you open it.
export function reviewReason(row) {
  const author = row.author || 'unknown';
  if (row.reviewRequestedFromYou) return `${author} asked you`;
  const more = row.slack?.byYou && row.slack.state === 'picked-up' ? slackState(row.slack)
    : row.isDraft ? 'still a draft' : blockers(row)[0]?.[1] || approvals(row) || slackState(row.slack);
  return more ? `${author}, ${more}` : author;
}

// A pull request your review found nothing to say about: what still stands in
// its way, so nobody approves it without knowing. '' when nothing does.
export const approveReason = row => blockers(row)[0]?.[1] || '';

// One you reviewed before: its author and what is in its way. Changes asked
// for are left out, since the stamp and its words already cover your review.
export function reviewedReason(row) {
  const other = blockers(row).find(([id]) => id !== 'changes');
  return other ? `${row.author || 'the author'}, ${other[1]}` : '';
}

export function groupLabel(kind, rows) {
  if (kind === 'stack') return `Stack · ${rows.length} PRs`;
  const tickets = new Set(rows.map(row => row.ticket?.ref).filter(Boolean));
  const repos = new Set(rows.map(row => row.repo)).size;
  return ['Linked', tickets.size === 1 ? [...tickets][0] : '', repos > 1 ? `${repos} repos` : `${rows.length} PRs`].filter(Boolean).join(' · ');
}

// Rows as the units a list shows: one row, or a stack or linked group where
// its first row stands. A stack runs from its base up, unless the rows come
// sorted by the age of their Slack post: then a stack keeps that order too.
export function rowUnits(rows, sorted = false) {
  const members = new Map();
  for (const row of rows) if (row.group) members.set(row.group.id, [...(members.get(row.group.id) || []), row]);
  return rows.flatMap(row => {
    const together = members.get(row.group?.id) || [row];
    if (together.length < 2) return [{ rows: [row] }];
    if (together[0] !== row) return [];
    return [{ kind: row.group.kind, rows: sorted ? together : [...together].sort((a, b) => a.group.position - b.group.position) }];
  });
}

const countRows = units => units.reduce((sum, unit) => sum + unit.rows.length, 0);

// The first `limit` units across a list's sections, how many rows that
// leaves out, and what those are: "10 reviews to give, 1 to chase". A section
// says its own with `what`, a phrase or a [one, many] pair; one without any
// leaves the line empty. A unit with a `pinned` row shows, and all before it.
export function foldSections(sections, { limit = ROWS_SHOWN, pinned = () => false } = {}) {
  const units = sections.flatMap(section => section.units);
  const last = units.reduce((at, unit, index) => (unit.rows.some(pinned) ? index + 1 : at), 0);
  let left = Math.max(limit, last);
  const kinds = new Map();
  let hidden = 0;
  const shown = sections.map(section => {
    const first = section.units.slice(0, left);
    const rest = countRows(section.units.slice(first.length));
    left -= first.length;
    hidden += rest;
    if (rest) {
      const [one, many] = [section.what || ''].flat();
      const kind = kinds.get(one) || { one, many: many || one, count: 0 };
      kinds.set(one, { ...kind, count: kind.count + rest });
    }
    return { ...section, units: first };
  }).filter(section => section.units.length);
  const what = kinds.has('') ? '' : [...kinds.values()].map(({ one, many, count }) => `${count} ${count === 1 ? one : many}`).join(', ');
  return { sections: shown, hidden, what };
}
