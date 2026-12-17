// Archived pull requests on the Pull requests board. An archived pull request
// stays off every list until something newer than what you saw happens on it:
// a GitHub update (comment, review, push) or a later Slack post. No DOM here:
// the board draws from these, and tests import this file on its own.

// The Archived tab's id. It is no saved list, so it never clashes with one.
export const ARCHIVED_TAB = 'archived';

// The server's key for a pull request: pr_key in run_pull_request.py.
export const prKey = row => `${String(row.repo || '').toLowerCase()}#${row.number}`;

const time = value => {
  const ms = Date.parse(value || '');
  return Number.isNaN(ms) ? null : ms;
};

// The newest thing that happened on a pull request, as the server sent it.
export function activityAt(row) {
  return [row.updatedAt, row.slack?.lastPostedAt, row.slack?.postedAt]
    .filter(value => time(value) !== null)
    .reduce((newest, value) => (newest === null || time(value) > time(newest) ? value : newest), null);
}

// The saved entry while the pull request is still archived, else null: a
// pull request with newer activity than you saw is back on its list.
export function archivedEntry(row, archived) {
  const entry = archived?.[prKey(row)];
  if (!entry) return null;
  const latest = time(activityAt(row));
  const seen = time(entry.seen) ?? time(entry.at);
  return latest === null || seen === null || latest <= seen ? entry : null;
}

// The archive with changes not yet confirmed laid over it: an entry, or null
// for a pull request being put back.
export function withPending(archived, pending) {
  const next = { ...(archived || {}) };
  for (const [key, entry] of pending) {
    if (entry) next[key] = entry;
    else delete next[key];
  }
  return next;
}

// What the page saves when you archive a row from the list `from`.
export function archiveEntry(row, from, now = new Date()) {
  return { at: now.toISOString().replace(/\.\d+Z$/, 'Z'), seen: activityAt(row) || '', from };
}

// Every archived pull request among `rows`, the one archived last first.
export function archivedRows(rows, archived) {
  return rows.map(row => ({ row, entry: archivedEntry(row, archived) }))
    .filter(item => item.entry)
    .sort((a, b) => String(b.entry.at).localeCompare(String(a.entry.at)));
}
