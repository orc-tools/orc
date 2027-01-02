// The Day view's words and markup: the day as a running order with its gaps, a
// small picture of its week, and the days that follow. frontend.js keeps the
// state and gives each function what a meeting needs from it as `ctx`.
import { esc } from '/js/core.js';
import { addDays, dayDiff, dayKey, fmt, longDayFmt, minutesOf, minutesText, sameDay, startOfDay, timeFmt } from './dates.js';
import { allDayOn, layoutColumns, minutesBetween, segmentsOn, timedOn } from './layout.js';

export const DAYS_AHEAD = 3;
const AHEAD_EVENTS = 5;
// The hours the small week always shows; an earlier or later meeting widens it.
const FIRST_HOUR = 8;
const LAST_HOUR = 22;
const SMALLEST_BAR = 20;
const GAP_PX_PER_MINUTE = .47;
const GAP_PX = [36, 220];
const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

const weekdayFmt = fmt({ weekday: 'long' });
const dowFmt = fmt({ weekday: 'short' });
const weekFmt = fmt({ day: 'numeric', month: 'long' });

const clock = date => esc(timeFmt.format(date));
const meetings = count => `${count} meeting${count === 1 ? '' : 's'}`;
const inWords = minutes => (minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'}` : minutesText(minutes));

export function daySkeleton() {
  // A 12-hour clock needs more room beside the line.
  const wide = timeFmt.resolvedOptions().hour12 ? ' is-12h' : '';
  return `<div class="cal-day${wide}">
    <section class="cal-order-part" aria-labelledby="calendar-lead">
      <header id="calendar-lead-part" class="cal-lead"></header>
      <ol id="calendar-order" class="cal-order" role="list"></ol>
    </section>
    <section id="calendar-week-part" class="cal-week-part" aria-labelledby="calendar-week-title"></section>
    <section class="cal-ahead" aria-label="The days after">
      <div id="calendar-ahead"></div>
      <div id="calendar-ahead-foot" class="cal-ahead-foot"></div>
    </section></div>`;
}

function todayWords(order, events, now) {
  const { on, coming, current, next, busy } = order;
  if (current) {
    const until = new Date(Math.max(...on.map(event => event.end)));
    return [`In a meeting until ${timeFmt.format(until)}`,
      `${current.title}, ${minutesText(minutesBetween(now, current.end))} left. ${next ? `${next.title} is next, at ${timeFmt.format(next.start)}.` : 'Nothing after it.'}`];
  }
  if (next) {
    const after = coming.length - 1;
    return [`Free until ${timeFmt.format(next.start)}`,
      `${next.title} is next, in ${inWords(minutesBetween(now, next.start))}. ${after ? `${COUNTS[after] || after} more after it.` : 'Nothing after it.'}`];
  }
  const tomorrow = timedOn(events, addDays(startOfDay(now), 1)).find(event => event.response !== 'declined');
  return [busy.length ? 'Nothing left today' : 'No meetings today',
    tomorrow ? `Tomorrow starts at ${timeFmt.format(tomorrow.start)} with ${tomorrow.title}.` : ''];
}

function otherDayWords({ busy, rows, last }) {
  if (!busy.length) return ['No meetings', ''];
  const longest = rows.filter(row => row.kind === 'gap').sort((a, b) => b.minutes - a.minutes)[0];
  return [`${meetings(busy.length)}, ${timeFmt.format(busy[0].start)} to ${timeFmt.format(last.end)}`,
    longest ? `The longest gap is ${minutesText(longest.minutes)}, from ${timeFmt.format(longest.from)}.` : ''];
}

// `order` is null until the day's meetings are known: an unread day is never
// called a free one.
export function leadHtml(order, events, day, now, ctx) {
  const [title, sub] = !order ? [ctx.failed ? 'Could not load this day' : 'Loading this day…', '']
    : order.today ? todayWords(order, events, now) : otherDayWords(order);
  const allDay = !order ? '' : allDayOn(events, day).map(event => {
    const id = esc(event.id);
    return `<li><button type="button" class="cal-day-chip ${ctx.classes(event, now)}" data-event-id="${id}" data-focus-key="event:${id}|allday" aria-label="${esc(ctx.label(event))}"><span class="cal-swatch" aria-hidden="true"></span><span>${esc(event.title)}, all day</span></button></li>`;
  }).join('');
  return `<div><h3 id="calendar-lead">${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
    ${allDay ? `<ul class="cal-day-chips" role="list" aria-label="All-day events">${allDay}</ul>` : ''}`;
}

// When it is, where or who with, and what it still needs from you.
function meetingLine({ event, overlaps }, now, ctx) {
  const place = /^https?:/i.test(event.location) ? '' : event.location;
  const guests = event.attendees ? `${event.attendees} guest${event.attendees === 1 ? '' : 's'}` : '';
  const who = place || event.organizer || guests;
  const marker = ctx.marker(event);
  return [
    `${clock(event.start)} to ${clock(event.end)}${who ? `, ${esc(who)}` : ''}`,
    event.start <= now && event.end > now ? `<b>On now, ${esc(minutesText(minutesBetween(now, event.end)))} left</b>` : '',
    marker ? `<b>${esc(marker)}</b>` : '',
    overlaps ? `Overlaps ${esc(overlaps.title)}` : '',
  ].filter(Boolean).join('. ');
}

function waitWords(minutes) {
  if (minutes < 1) return 'less than a minute';
  const days = Math.floor(minutes / 1440);
  return days ? `${days} day${days === 1 ? '' : 's'}` : minutesText(minutes);
}

function offerHtml({ title, label, want, tone, minutes, project, only, href, button }) {
  const wait = `Waiting ${waitWords(minutes)}${project ? ` in ${esc(project)}` : ''}${only ? '' : ', longer than any other run'}.`;
  return `<div class="cal-offer"><div><h4>${esc(title)}</h4>
    <p><b data-tone="${esc(tone)}">${esc(label)}</b>${esc(want)}. ${wait}</p></div>
    <a class="cal-btn" href="${esc(href)}" data-focus-key="offer" data-track="Open waiting run from Calendar">${esc(button)}</a></div>`;
}

function meetingRow(row, day, now, ctx) {
  const { event, state } = row;
  const id = esc(event.id);
  const open = `<button type="button" class="cal-open-event ${ctx.classes(event, now)}" data-event-id="${id}" data-focus-key="event:${id}|${dayKey(day)}" aria-label="${esc(ctx.label(event))}">${esc(event.title)}</button>`;
  const drawn = { key: `event:${event.id}`, cls: `is-${state} ${ctx.classes(event, now)}`, at: event.start < day ? '…' : clock(event.start), dot: true };
  if (state === 'done' || state === 'declined') {
    const said = state === 'declined' ? 'Declined' : `${esc(minutesText(minutesBetween(event.start, event.end)))}, done`;
    return { ...drawn, body: `<p class="cal-past">${open}<span>${said}</span></p>` };
  }
  const action = state === 'lead' ? ctx.join(event) : state === 'later' ? ctx.flashcardAction(event) : '';
  return { ...drawn, body: `<div class="cal-box"><div><h4>${open}</h4><p>${meetingLine(row, now, ctx)}</p></div>${action}</div>` };
}

// Each row of the order as { key, cls, style, html }, for drawRows.
export function orderRows(order, day, now, ctx) {
  return order.rows.flatMap(row => {
    if (row.kind === 'meeting') {
      const drawn = [meetingRow(row, day, now, ctx)];
      // Its flashcard, already open. frontend.js fills the section in.
      if (row.state === 'lead' && ctx.showsFlashcard(row.event, now)) {
        drawn.push({ key: `card:${row.event.id}`, cls: 'is-card', body: '<section id="calendar-next-prep" class="cal-next-prep" aria-labelledby="calendar-next-prep-title"></section>' });
      }
      return drawn;
    }
    if (row.kind === 'gap') {
      const [least, most] = GAP_PX;
      return { key: `gap:${row.from.getTime()}`, cls: 'is-gap', body: `<p><b>${esc(minutesText(row.minutes))}</b> free</p>`,
        style: `min-height:${Math.round(Math.min(most, Math.max(least, row.minutes * GAP_PX_PER_MINUTE)))}px` };
    }
    if (row.kind === 'now') {
      const free = row.until ? `<p class="cal-now-free"><b>${esc(minutesText(minutesBetween(now, row.until)))}</b> free</p>` : '';
      return { key: 'now', cls: 'is-gap is-now', at: clock(now), dot: true, body: `<div><div class="cal-now-line"></div>${ctx.offer ? offerHtml(ctx.offer) : free}</div>` };
    }
    return { key: 'end', cls: 'is-gap is-end', at: clock(row.at), body: '<p>Nothing after this</p>' };
  }).map(({ key, cls, style = '', at = '', dot = false, body }, index, rows) => ({
    key, cls: `cal-row ${cls}${rows[index + 1]?.key === 'now' ? ' is-before-now' : ''}`, style,
    html: `<span class="cal-at">${at}</span><span class="cal-rail" aria-hidden="true">${dot ? '<i></i>' : ''}</span>${body}`,
  }));
}

// Redraws only the rows whose words changed, so a card being read, a selection
// or a pressed button in the others stays as it is.
export function drawRows(list, rows) {
  const kept = new Map([...list.children].map(item => [item.dataset.key, item]));
  let place = list.firstElementChild;
  for (const row of rows) {
    let item = kept.get(row.key);
    if (!item) {
      item = document.createElement('li');
      item.dataset.key = row.key;
    }
    kept.delete(row.key);
    if (item.drawnHtml !== row.html) item.innerHTML = item.drawnHtml = row.html;
    item.className = row.cls;
    item.style.cssText = row.style;
    if (item === place) place = place.nextElementSibling;
    else list.insertBefore(item, place);
  }
  for (const item of kept.values()) item.remove();
}

function weekHours(days, events) {
  const segments = days.flatMap(day => segmentsOn(events, day));
  return [Math.min(FIRST_HOUR * 60, ...segments.map(({ startMin }) => Math.floor(startMin / 60) * 60)),
    Math.max(LAST_HOUR * 60, ...segments.map(({ endMin }) => Math.ceil(endMin / 60) * 60))];
}

export function weekHtml(days, events, day, now, ctx) {
  const today = startOfDay(now);
  const kept = events.filter(event => event.response !== 'declined');
  const [first, last] = weekHours(days, kept);
  const share = minutes => `${(minutes / (last - first)) * 100}%`;
  const columns = days.map(date => {
    const isToday = sameDay(date, today);
    const picked = sameDay(date, day);
    const segments = layoutColumns(segmentsOn(kept, date), SMALLEST_BAR);
    const bars = segments.map(({ event, startMin, endMin, col, cols }) => `<i class="${ctx.classes(event, now)}${event.id === ctx.leadId ? ' is-lead' : ''}" style="top:${share(startMin - first)};height:${share(endMin - startMin)};left:${(col / cols) * 100}%;width:${100 / cols}%"></i>`).join('');
    const line = isToday ? `<u style="top:${share(Math.min(last, Math.max(first, minutesOf(now))) - first)}"></u>` : '';
    const cls = [picked ? 'is-picked' : '', isToday ? 'is-today' : '', date < today ? 'is-gone' : ''].filter(Boolean).join(' ');
    const count = ctx.known ? `, ${segments.length ? meetings(segments.length) : 'no meetings'}` : '';
    return `<button type="button" class="${cls}" data-goto-day="${dayKey(date)}" data-focus-key="mini:${date.getDay()}" aria-pressed="${picked}" aria-label="${esc(`${longDayFmt.format(date)}${isToday ? ', today' : ''}${count}`)}"${isToday ? ' aria-current="date"' : ''}>
      <span class="cal-mini-dow">${esc(dowFmt.format(date))}</span><span class="cal-mini-dom">${date.getDate()}</span><span class="cal-mini-hours" aria-hidden="true"><span>${bars}</span>${line}</span></button>`;
  }).join('');
  const end = days[days.length - 1];
  // Orc has no room for a year here, which formatRange adds across New Year.
  const start = days[0].getMonth() === end.getMonth() ? days[0].getDate() : weekFmt.format(days[0]);
  const title = `${start} – ${weekFmt.format(end)}`;
  return `<h3 id="calendar-week-title">${esc(title)}</h3><div class="cal-mini">${columns}</div>`;
}

export function aheadHtml(events, day, now, ctx) {
  if (!ctx.known) return '';
  return Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(day, i + 1)).map(date => {
    const away = dayDiff(now, date);
    const name = `${away === 0 ? 'Today, ' : away === 1 ? 'Tomorrow, ' : ''}${weekdayFmt.format(date)} ${date.getDate()}`;
    const all = [...allDayOn(events, date), ...timedOn(events, date)].filter(event => event.response !== 'declined');
    const shown = all.length > AHEAD_EVENTS + 1 ? all.slice(0, AHEAD_EVENTS) : all;
    const more = all.length - shown.length;
    const rows = shown.map(event => {
      const marker = ctx.marker(event);
      const at = event.allDay ? 'All day' : event.start < date ? '…' : clock(event.start);
      return `<li><button type="button" class="${ctx.classes(event, now)}" data-event-id="${esc(event.id)}" data-focus-key="ahead:${esc(event.id)}|${dayKey(date)}" aria-label="${esc(ctx.label(event))}"><i aria-hidden="true"></i><span class="cal-ahead-at">${at}</span><span>${esc(event.title)}${marker ? `<em>${esc(marker)}</em>` : ''}</span></button></li>`;
    }).join('');
    return `<h3>${esc(name)}</h3>${rows ? `<ul role="list">${rows}</ul>` : '<p>No meetings</p>'}${more
      ? `<button type="button" class="cal-link" data-goto-day="${dayKey(date)}" data-focus-key="ahead-more:${dayKey(date)}" aria-label="${more} more on ${esc(longDayFmt.format(date))}, open day view">${more} more</button>` : ''}`;
  }).join('');
}
