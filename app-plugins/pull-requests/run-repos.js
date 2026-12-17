// What the Repositories step's Find from my runs says. No DOM here, so tests
// import this file on its own.

const DAY_MS = 86400000;

// "48 runs, the last one today", for a repository Find from my runs found.
export function runsHint({ runs, lastRunAt }, now = Date.now()) {
  const count = `${runs} ${runs === 1 ? 'run' : 'runs'}`;
  const at = Date.parse(lastRunAt || '');
  if (!Number.isFinite(at)) return count;
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const days = Math.max(0, Math.ceil((today.getTime() - at) / DAY_MS));
  const when = days === 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? `${days} days ago`
    : days < 14 ? 'last week' : days < 60 ? `${Math.floor(days / 7)} weeks ago` : `${Math.floor(days / 30)} months ago`;
  return `${count}, the ${runs === 1 ? 'only' : 'last'} one ${when}`;
}

// The line under Find from my runs: how many it ticked and how many older
// ones it listed unticked.
export function findNote(found, ticked, older) {
  if (!found) return 'None of your runs worked in a GitHub repository yet.';
  const first = ticked ? `Ticked the ${ticked === 1 ? 'repository' : `${ticked} repositories`} your runs worked in lately.`
    : 'Your runs worked in no other repository lately.';
  const rest = older ? ` ${older === 1 ? 'One older one is' : `${older} older ones are`} listed unticked.` : '';
  return `${first}${rest} Untick any you do not follow.`;
}
