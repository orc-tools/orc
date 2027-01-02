// Where a day's events go: which ones fall on it, the columns overlapping ones
// share, and the running order the Day view reads down.
import { addDays, minutesOf, sameDay } from './dates.js';

// TESTABLE: day order
const MINUTE = 60000;
// A gap shorter than this is the walk between two meetings.
const SHORTEST_GAP = 5;
// This close to the next meeting, it takes over from the one still on.
const HANDOVER = 10;

export const allDayOn = (events, day) => events.filter(event => event.allDay && event.start <= day && event.end > day);

export function timedOn(events, day) {
  const dayStart = day.getTime();
  const dayEnd = addDays(day, 1).getTime();
  return events.filter(event => {
    if (event.allDay) return false;
    const start = event.start.getTime();
    const end = event.end.getTime();
    return start < dayEnd && (end > dayStart || (end === start && start >= dayStart));
  }).sort((a, b) => a.start - b.start || b.end - a.end);
}

export const minutesBetween = (from, to) => Math.ceil((to - from) / MINUTE);

// The day from top to bottom: `rows` of meetings, the gaps between them, now,
// and the end. A meeting you declined is listed but leaves you free.
export function dayOrder(events, day, now) {
  const meetings = timedOn(events, day);
  const busy = meetings.filter(event => event.response !== 'declined');
  const today = sameDay(day, now);
  const on = today ? busy.filter(event => event.start <= now && event.end > now) : [];
  const coming = today ? busy.filter(event => event.start > now) : [];
  const current = on[on.length - 1] || null;
  const next = coming[0] || null;
  const lead = next && (!current || minutesBetween(now, next.start) <= HANDOVER) ? next : current;
  const rows = [];
  let last = null; // The meeting that keeps you busy the longest so far.
  let until = null;
  let nowShown = !today || on.length > 0;
  const showNow = () => {
    rows.push({ kind: 'now', until: next?.start || null });
    nowShown = true;
    if (next) until = next.start;
  };
  for (const event of meetings) {
    if (!nowShown && event.start > now) showNow();
    const declined = event.response === 'declined';
    if (!declined && until && minutesBetween(until, event.start) >= SHORTEST_GAP) {
      rows.push({ kind: 'gap', from: until, minutes: minutesBetween(until, event.start) });
    }
    rows.push({
      kind: 'meeting', event,
      state: event === lead ? 'lead' : declined ? 'declined' : event.end <= now ? 'done' : event.start <= now ? 'on' : 'later',
      overlaps: !declined && last && event.start < last.end ? last : null,
    });
    if (!declined && (!last || event.end > last.end)) last = event;
    if (!declined && (!until || event.end > until)) until = event.end;
  }
  if (!nowShown) showNow();
  else if (last && last.end < addDays(day, 1)) rows.push({ kind: 'end', at: last.end });
  return { today, rows, busy, on, coming, current, next, lead, last };
}
// END TESTABLE: day order

export function segmentsOn(events, day) {
  const dayStart = day.getTime();
  const dayEnd = addDays(day, 1).getTime();
  return timedOn(events, day).map(event => {
    const startMin = event.start.getTime() > dayStart ? minutesOf(event.start) : 0;
    const endMin = event.end.getTime() < dayEnd ? minutesOf(event.end) : 24 * 60;
    return { event, startMin, endMin: Math.max(endMin, startMin), col: 0, cols: 1 };
  });
}

// `shortest` is how many minutes the smallest block drawn covers.
export function layoutColumns(segments, shortest) {
  let cluster = [];
  let columns = [];
  let clusterEnd = -1;
  const flush = () => {
    for (const segment of cluster) segment.cols = columns.length;
    cluster = [];
    columns = [];
    clusterEnd = -1;
  };
  for (const segment of segments) {
    const visualEnd = Math.max(segment.endMin, segment.startMin + shortest);
    if (cluster.length && segment.startMin >= clusterEnd) flush();
    let col = columns.findIndex(end => end <= segment.startMin);
    if (col === -1) {
      col = columns.length;
      columns.push(visualEnd);
    } else {
      columns[col] = visualEnd;
    }
    segment.col = col;
    cluster.push(segment);
    clusterEnd = Math.max(clusterEnd, visualEnd);
  }
  flush();
  return segments;
}
