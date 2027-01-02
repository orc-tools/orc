import { $, CHAT_KEY, announce, esc, externalizeLinks, fileUrl, runById, runState, runs, runsLoaded, stateWantText } from '/js/core.js';
import { runProject, runProjectPath } from '/js/filters.js';
import { loadingSceneHtml } from '/js/loading-scene.js';
import { stripFrontMatter } from '/js/markdown-render.js';
import { outsideMarkdownHtml } from '/js/user-markdown.js';
import { CALENDAR_GLYPH, connectForm, connectSteps, mountConnections } from './connections.js';
import {
  addDays, dayDiff, dayKey, fmt, longDayFmt, minutesOf, minutesText, parseLocalDate, sameDay, startOfDay, timeFmt, timeRange,
} from './dates.js';
import { aheadHtml, DAYS_AHEAD, daySkeleton, drawRows, leadHtml, orderRows, weekHtml } from './day-view.js';
import { allDayOn, dayOrder, layoutColumns, segmentsOn, timedOn } from './layout.js';
import { meetingsChanged, watchMeetings } from './meeting-quiet.js';
import { secretStoreName } from '/js/platform.js';

const HOUR_PX = 48;
const MIN_EVENT_PX = 20;
const MIN_EVENT_MINUTES = (MIN_EVENT_PX * 60) / HOUR_PX;
const SHORT_EVENT_MINUTES = 45;
const POLL_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 20000;
const MONTH_CELL_EVENTS = 3;
const CACHE_LIMIT = 8;
// Named anew when Day became the first view, so a Week kept from before does not hide it.
const VIEW_KEY = 'orc.calendar.opens';
const HIDDEN_KEY = 'orc.calendar.hidden';
// One colour per slot, matching the .cal-tone-N rules in calendar.css.
const TONES = 6;
const VIEWS = ['day', 'week', 'month'];
const VIEW_LABELS = { day: 'Day', week: 'Week', month: 'Month' };
const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const RESPONSE_LABELS = { accepted: 'Accepted', tentative: 'Tentative', 'needs-action': 'Not answered', declined: 'Declined' };
const MARKERS = { tentative: 'Tentative', 'needs-action': 'Not answered', declined: 'Declined' };
const DESC_PREVIEW_LINES = 6;
const DESC_PREVIEW_CHARS = 360;
// Half the server's meeting_prep.TEXT_LIMITS; the start of an invite is enough to search with.
const PREP_DESCRIPTION_CHARS = 4000;
const RUN_STAMP = /-(\d{8})-(\d{4,6})(?:-(\d+))?$/;
const RULE_LINE = /^[\s\-_=~*·•─━—–]*$/;
const JOIN_HOSTS = [
  [/(^|\.)meet\.google\.com$/, 'Google Meet'],
  [/(^|\.)zoom\.us$/, 'Zoom'],
  [/(^|\.)teams\.(microsoft|live)\.com$/, 'Microsoft Teams'],
  [/(^|\.)webex\.com$/, 'Webex'],
  [/(^|\.)whereby\.com$/, 'Whereby'],
];

const ICON = 'width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const PREV_ICON = `<svg ${ICON}><path d="m14.5 6-6 6 6 6"/></svg>`;
const NEXT_ICON = `<svg ${ICON}><path d="m9.5 6 6 6-6 6"/></svg>`;
const MORE_ICON = `<svg ${ICON}><circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/></svg>`;
const CLOSE_ICON = `<svg ${ICON}><path d="M6 6l12 12M18 6 6 18"/></svg>`;
const CLOCK_ICON = `<svg ${ICON}><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>`;
const PIN_ICON = `<svg ${ICON}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/></svg>`;
const PERSON_ICON = `<svg ${ICON}><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`;
const PEOPLE_ICON = `<svg ${ICON}><circle cx="9" cy="9" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><path d="M15.5 6.2a3 3 0 0 1 0 5.6M17 14.2a5.5 5.5 0 0 1 3.5 4.8"/></svg>`;
const CHECK_ICON = `<svg ${ICON}><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`;
const NOTE_ICON = `<svg ${ICON}><path d="M5 6h14M5 10h14M5 14h9M5 18h6"/></svg>`;
const VIDEO_ICON = `<svg ${ICON}><rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 10.5 5-3v9l-5-3"/></svg>`;
const CARD_ICON = `<svg ${ICON}><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M7.5 9.5h9M7.5 13h6"/></svg>`;

let active = false;
let view = null;
let anchor = null;
let snapshot = null;
let latestEvents = [];
let fetchError = '';
let request = null;
let pollTimer = 0;
let nowTimer = 0;
let scrollPending = true;
let styleReady = false;
let renderedDay = '';
// The date `anchor` was today on, so it can move on overnight; empty on any other day.
let followedDay = '';
let openerKey = '';
let shownEvent = null;
// The Day view's solid block: the meeting on now or the next one.
let nextEvent = null;
let shownSignature = '';
let menuSignature = '';
let pluginSignal;
const cache = new Map();
const eventsById = new Map();
const tones = new Map();
// Prep launches this page sent, by meeting key, until the run list has the run.
const launches = new Map();
// A meeting to open once the range on screen has loaded (Show in Calendar).
let pendingMeeting = '';
// Each Join + Granola press under way or refused, by event id: { busy, error }.
const joins = new Map();
// How each flashcard on screen was last seen, by meeting key, so only a change is announced.
const prepPhases = new Map();
// waiting-runs.js, once the Day view has asked for it.
let waitingRows = null;
// Rendered flashcards by run and answer version, so a refresh does not refetch them.
const cards = new Map();
const hiddenCalendars = loadHidden();

function loadHidden() {
  try {
    const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY) || '[]');
    return new Set(Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function saveHidden() {
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenCalendars])); } catch { /* private mode: keep it for this session only */ }
}

const calendarsOf = () => (snapshot?.connected && Array.isArray(snapshot.calendars) ? snapshot.calendars : []);

const hourFmt = fmt({ hour: 'numeric', minute: '2-digit' });
const dowFmt = fmt({ weekday: 'short' });
const monthTitleFmt = fmt({ month: 'long', year: 'numeric' });
const dayTitleFmt = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const sameYear = day => day.getFullYear() === new Date().getFullYear();
const shortMonthFmt = fmt({ day: 'numeric', month: 'short' });
const rangeFmt = fmt({ day: 'numeric', month: 'short', year: 'numeric' });

function weekStartDay() {
  try {
    const locale = new Intl.Locale(navigator.language);
    const info = locale.getWeekInfo?.() || locale.weekInfo;
    if (info?.firstDay) return info.firstDay % 7;
  } catch { /* weekInfo is missing from older engines */ }
  return 1;
}

function startOfWeek(d) {
  return addDays(d, -((d.getDay() - weekStartDay() + 7) % 7));
}

// The days drawn. The Day view shows its whole week beside the day.
function visibleDays() {
  if (view !== 'month') {
    const start = startOfWeek(anchor);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const last = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  const start = startOfWeek(first);
  const weeks = Math.ceil((dayDiff(start, last) + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(start, i));
}

// The days read. Day lists the days after its own, which can be next week's, and
// Week reads the same so switching between them never waits.
function readRange() {
  const days = visibleDays();
  return { start: days[0], end: addDays(days[days.length - 1], view === 'month' ? 1 : 1 + DAYS_AHEAD) };
}

function safeUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

function normalise(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let start;
  let end;
  if (raw.allDay) {
    start = parseLocalDate(raw.start);
    end = parseLocalDate(raw.end);
    if (!start) return null;
    if (!end || end <= start) end = addDays(start, 1);
  } else {
    start = new Date(raw.start);
    end = raw.end ? new Date(raw.end) : start;
    if (Number.isNaN(start.getTime())) return null;
    if (Number.isNaN(end.getTime()) || end < start) end = start;
  }
  return {
    id: String(raw.id ?? `${raw.title}-${raw.start}`),
    uid: raw.uid ? String(raw.uid) : '',
    calendarId: raw.calendarId ? String(raw.calendarId) : '',
    title: String(raw.title || '').trim() || '(No title)',
    rawTitle: String(raw.title || '').trim(),
    allDay: !!raw.allDay,
    start,
    end,
    location: raw.location ? String(raw.location) : '',
    join: safeUrl(raw.join),
    description: raw.description ? String(raw.description) : '',
    organizer: raw.organizer ? String(raw.organizer) : '',
    response: RESPONSE_LABELS[raw.response] ? raw.response : null,
    attendees: Number.isFinite(raw.attendees) ? raw.attendees : null,
    url: safeUrl(raw.url),
  };
}

function rangeKey() {
  const { start, end } = readRange();
  return `${start.toISOString()}|${end.toISOString()}`;
}

function eventsToShow() {
  const events = cache.get(rangeKey()) || latestEvents;
  return hiddenCalendars.size ? events.filter(event => !hiddenCalendars.has(event.calendarId)) : events;
}

function spokenWhen(event) {
  if (event.allDay) {
    const last = addDays(event.end, -1);
    return sameDay(event.start, last)
      ? `all day, ${longDayFmt.format(event.start)}`
      : `all day, ${longDayFmt.format(event.start)} to ${longDayFmt.format(last)}`;
  }
  const days = sameDay(event.start, event.end) ? longDayFmt.format(event.start)
    : `${longDayFmt.format(event.start)} to ${longDayFmt.format(event.end)}`;
  return `${timeFmt.format(event.start)} to ${timeFmt.format(event.end)}, ${days}`;
}

function eventLabel(event) {
  const marker = MARKERS[event.response];
  return `${event.title}, ${spokenWhen(event)}${marker ? `, ${marker}` : ''}`;
}

const toneClass = calendarId => `cal-tone-${tones.get(calendarId) ?? 0}`;

function eventClasses(event, now) {
  return [
    toneClass(event.calendarId),
    event.response === 'tentative' ? 'is-tentative' : '',
    event.response === 'needs-action' ? 'is-unanswered' : '',
    event.response === 'declined' ? 'is-declined' : '',
    event.end <= now ? 'is-past' : '',
    event.id === shownEvent?.id ? 'is-selected' : '',
  ].filter(Boolean).join(' ');
}

function timedBlock(segment, day, now) {
  const { event, startMin, endMin, col, cols } = segment;
  const top = (startMin * HOUR_PX) / 60;
  const height = Math.max(((endMin - startMin) * HOUR_PX) / 60, MIN_EVENT_PX);
  const short = endMin - startMin < SHORT_EVENT_MINUTES;
  const key = `${event.id}|${dayKey(day)}`;
  const style = `top:${top}px;height:${height}px;left:calc(${(col / cols) * 100}% + 1px);width:calc(${100 / cols}% - 3px)`;
  return `<button type="button" class="cal-event ${short ? 'is-short ' : ''}${eventClasses(event, now)}" style="${style}" data-event-id="${esc(event.id)}" data-focus-key="event:${esc(key)}" aria-label="${esc(eventLabel(event))}">
    <span class="cal-event-title">${esc(event.title)}</span><span class="cal-event-time">${esc(timeRange(event.start, event.end))}</span></button>`;
}

function allDayChip(event, days, now) {
  const first = Math.max(0, dayDiff(days[0], event.start));
  const last = Math.min(days.length, dayDiff(days[0], event.end));
  return `<button type="button" class="cal-chip ${eventClasses(event, now)}" style="grid-column:${first + 1} / ${last + 1}" data-event-id="${esc(event.id)}" data-focus-key="event:${esc(event.id)}|allday" aria-label="${esc(eventLabel(event))}">${esc(event.title)}</button>`;
}

function timeZoneName(day) {
  try {
    return fmt({ timeZoneName: 'short' }).formatToParts(day).find(part => part.type === 'timeZoneName')?.value || '';
  } catch {
    return '';
  }
}

function timeGrid(days, events, now) {
  const today = startOfDay(now);
  const start = days[0];
  const end = addDays(days[days.length - 1], 1);
  const allDay = events.filter(event => event.allDay && event.start < end && event.end > start)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const heads = days.map(day => {
    const isToday = sameDay(day, today);
    const inner = `<span class="cal-dow">${esc(dowFmt.format(day))}</span><span class="cal-dom">${day.getDate()}</span>`;
    const label = `${longDayFmt.format(day)}${isToday ? ', today' : ''}`;
    return `<div class="cal-dayhead${isToday ? ' is-today' : ''}${day < today ? ' is-past' : ''}" data-date="${dayKey(day)}">
      <button type="button" class="cal-dayhead-btn" data-goto-day="${dayKey(day)}" data-focus-key="head:${dayKey(day)}" aria-label="${esc(label)}, open day view"${isToday ? ' aria-current="date"' : ''}>${inner}</button></div>`;
  }).join('');
  const hours = Array.from({ length: 24 }, (_, hour) => hour
    ? `<span class="cal-hour" style="top:${hour * HOUR_PX}px">${esc(hourFmt.format(new Date(2000, 0, 1, hour)))}</span>` : '').join('');
  const columns = days.map(day => {
    const isToday = sameDay(day, today);
    const blocks = layoutColumns(segmentsOn(events, day), MIN_EVENT_MINUTES).map(segment => timedBlock(segment, day, now)).join('');
    const nowLine = isToday ? `<div class="cal-now" style="top:${(minutesOf(now) * HOUR_PX) / 60}px" aria-hidden="true"></div>` : '';
    return `<div class="cal-col${isToday ? ' is-today' : ''}" data-date="${dayKey(day)}" role="group" aria-label="${esc(longDayFmt.format(day))}">${blocks}${nowLine}</div>`;
  }).join('');
  return `<div class="cal-scroll" id="calendar-scroll">
    <div class="cal-timegrid" style="--days:${days.length};--hour:${HOUR_PX}px">
      <div class="cal-head">
        <div class="cal-headrow"><div class="cal-gutter-head">${esc(timeZoneName(days[0]))}</div>${heads}</div>
        <div class="cal-alldayrow"><div class="cal-gutter-head cal-allday-label">All day</div>
          <div class="cal-allday" role="group" aria-label="All-day events">${allDay.map(event => allDayChip(event, days, now)).join('')}</div></div>
      </div>
      <div class="cal-body"><div class="cal-gutter" aria-hidden="true">${hours}</div>${columns}</div>
    </div></div>`;
}

function monthGrid(days, events, now) {
  const today = startOfDay(now);
  const month = anchor.getMonth();
  const weekdays = days.slice(0, 7).map(day => `<div class="cal-mhead" role="columnheader"><span aria-hidden="true">${esc(dowFmt.format(day))}</span><span class="sr-only">${esc(fmt({ weekday: 'long' }).format(day))}</span></div>`).join('');
  const cells = days.map(day => {
    const key = dayKey(day);
    const isToday = sameDay(day, today);
    const outside = day.getMonth() !== month;
    const dayEvents = [...allDayOn(events, day), ...timedOn(events, day)];
    const shown = dayEvents.slice(0, dayEvents.length > MONTH_CELL_EVENTS + 1 ? MONTH_CELL_EVENTS : MONTH_CELL_EVENTS + 1);
    const hidden = dayEvents.length - shown.length;
    const label = `${longDayFmt.format(day)}${isToday ? ', today' : ''}, ${dayEvents.length ? `${dayEvents.length} event${dayEvents.length === 1 ? '' : 's'}` : 'no events'}`;
    const number = day.getDate() === 1 ? shortMonthFmt.format(day) : String(day.getDate());
    const items = shown.map(event => event.allDay
      ? `<li><button type="button" class="cal-mevent is-allday ${eventClasses(event, now)}" data-event-id="${esc(event.id)}" data-focus-key="m:${esc(event.id)}|${key}" aria-label="${esc(eventLabel(event))}">${esc(event.title)}</button></li>`
      : `<li><button type="button" class="cal-mevent ${eventClasses(event, now)}" data-event-id="${esc(event.id)}" data-focus-key="m:${esc(event.id)}|${key}" aria-label="${esc(eventLabel(event))}"><span class="cal-mdot" aria-hidden="true"></span><span class="cal-mtime">${esc(event.start < day ? '…' : timeFmt.format(event.start))}</span> <span class="cal-mtitle">${esc(event.title)}</span></button></li>`).join('');
    const more = hidden ? `<li><button type="button" class="cal-more" data-goto-day="${key}" data-focus-key="more:${key}" aria-label="${hidden} more on ${esc(longDayFmt.format(day))}, open day view">+${hidden} more</button></li>` : '';
    const dots = dayEvents.length ? `<span class="cal-mcount" aria-hidden="true">${'<i></i>'.repeat(Math.min(dayEvents.length, 3))}${dayEvents.length > 3 ? `<b>${dayEvents.length}</b>` : ''}</span>` : '';
    return `<div class="cal-mcell${outside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}" role="cell" data-date="${key}">
      <button type="button" class="cal-mday" data-goto-day="${key}" data-focus-key="day:${key}" aria-label="${esc(label)}, open day view"${isToday ? ' aria-current="date"' : ''}>${esc(number)}</button>
      ${dots}<ul class="cal-mlist">${items}${more}</ul></div>`;
  });
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(`<div class="cal-mrow" role="row">${cells.slice(i, i + 7).join('')}</div>`);
  return `<div class="cal-month" role="table" aria-label="${esc(monthTitleFmt.format(anchor))}" style="--weeks:${rows.length}"><div class="cal-mrow cal-mheadrow" role="row">${weekdays}</div>${rows.join('')}</div>`;
}

function title() {
  if (!snapshot?.connected) return 'Calendar';
  const days = visibleDays();
  if (view === 'month') return monthTitleFmt.format(anchor);
  if (view === 'day') return (sameYear(anchor) ? longDayFmt : dayTitleFmt).format(anchor);
  const last = days[days.length - 1];
  try {
    return rangeFmt.formatRange(days[0], last);
  } catch {
    return `${shortMonthFmt.format(days[0])} – ${rangeFmt.format(last)}`;
  }
}

function connectPanel(canConnect) {
  if (!canConnect) {
    return `<div class="cal-connect"><div class="cal-connect-card">
      <h3 id="calendar-connect-title" tabindex="-1">Connect your calendar</h3>
      <orc-callout variant="yellow" heading="Connect from the computer">This device is viewing Orc over the network. Add a calendar address in Orc on the computer that runs it, then this page shows your meetings too.</orc-callout>
      ${connectSteps()}</div></div>`;
  }
  return `<div class="cal-connect"><div class="cal-connect-card">
    <h3 id="calendar-connect-title" tabindex="-1">Connect your calendar</h3>
    <p>Orc reads your calendar from its iCal address. It shows when your meetings are and never changes the calendar.</p>
    ${connectSteps({ paste: connectForm('Connect', { label: 'Paste the address here' }) })}</div></div>`;
}

function renderHeader() {
  const connected = !!snapshot?.connected;
  $('calendar-title').textContent = title();
  for (const id of ['calendar-today', 'calendar-step', 'calendar-views']) $(id).hidden = !connected;
  $('calendar-tools').hidden = false;
  renderMenu(calendarsOf());
  if (!connected) return;
  const unit = VIEW_LABELS[view].toLowerCase();
  $('calendar-prev').setAttribute('aria-label', `Previous ${unit}`);
  $('calendar-prev').title = `Previous ${unit} (K or ←)`;
  $('calendar-next').setAttribute('aria-label', `Next ${unit}`);
  $('calendar-next').title = `Next ${unit} (J or →)`;
  const views = $('calendar-views');
  if (views.value !== view) views.value = view;
  renderLegend(calendarsOf());
}

function renderLegend(calendars) {
  const legend = $('calendar-legend');
  legend.hidden = calendars.length < 2;
  if (legend.hidden) {
    legend.innerHTML = '';
    return;
  }
  const focused = legend.contains(document.activeElement) ? document.activeElement.dataset.calendarToggle : null;
  legend.innerHTML = calendars.map(calendar => {
    const shown = !hiddenCalendars.has(calendar.id);
    return `<button type="button" class="cal-legend-item ${toneClass(calendar.id)}" data-calendar-toggle="${esc(calendar.id)}" aria-pressed="${shown}" title="${shown ? 'Hide' : 'Show'} ${esc(calendar.name)}"><span class="cal-swatch" aria-hidden="true"></span><span class="cal-legend-name">${esc(calendar.name)}</span></button>`;
  }).join('');
  if (focused) [...legend.querySelectorAll('[data-calendar-toggle]')].find(el => el.dataset.calendarToggle === focused)?.focus();
}

function renderMenu(calendars) {
  drawMenu(calendars);
  // The oldest copy, so "Updated" never claims more than every calendar shows.
  const fetched = calendars.map(calendar => new Date(calendar.fetchedAt || NaN).getTime()).filter(Number.isFinite);
  $('calendar-meta').textContent = [
    calendars.length === 1 ? calendars[0].name : `${calendars.length} calendars`,
    fetched.length ? `Updated ${timeFmt.format(new Date(Math.min(...fetched)))}` : '',
  ].filter(Boolean).join(' · ');
}

function drawMenu(calendars) {
  const canConnect = snapshot?.canConnect === true;
  const signature = JSON.stringify([canConnect, calendars.length, calendars.map(calendar => [calendar.id, calendar.name])]);
  if (signature === menuSignature) return;
  menuSignature = signature;
  const single = calendars.length === 1;
  const menu = $('calendar-menu');
  // Items must stay direct children: the menu styles and counts only what its default slot holds.
  for (const item of menu.querySelectorAll(':scope > :not([slot="trigger"])')) item.remove();
  menu.insertAdjacentHTML('beforeend', `<p id="calendar-meta" class="cal-menu-name" role="presentation"></p>
    <button type="button" role="menuitem" data-calendar-action="refresh">Refresh now</button>
    <button type="button" role="menuitem" data-calendar-action="settings">Calendar settings</button>
    ${canConnect ? `<button type="button" role="menuitem" data-calendar-action="add">Add calendar…</button>
    ${calendars.map(calendar => `<button type="button" role="menuitem" data-calendar-action="disconnect" data-calendar-id="${esc(calendar.id)}">${single ? 'Disconnect calendar…' : `Disconnect ${esc(calendar.name)}…`}</button>`).join('')}` : ''}`);
}

function renderStatus() {
  const callout = $('calendar-error');
  const message = fetchError || calendarsOf().map(calendar => calendar.error).filter(Boolean).join(' ');
  callout.hidden = !message;
  callout.textContent = message;
  if (!message) return;
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'cal-link';
  again.textContent = 'Try again';
  again.addEventListener('click', fetchCalendar);
  callout.append(' ', again);
}

function scrollTarget(days, now) {
  const today = startOfDay(now);
  const showsToday = days.some(day => sameDay(day, today));
  return showsToday ? Math.max(0, ((minutesOf(now) - 60) * HOUR_PX) / 60) : 8 * HOUR_PX;
}

function renderBody() {
  const body = $('calendar-body');
  if (!snapshot) return;
  if (!snapshot.connected) {
    closePanel({ restoreFocus: false });
    const canConnect = snapshot.canConnect !== false;
    const mode = `connect:${canConnect}`;
    if (body.dataset.mode !== mode) {
      placeLegend(false);
      body.innerHTML = connectPanel(canConnect);
      body.dataset.mode = mode;
      $('calendar-connect-form')?.addEventListener('submit', onConnect);
    }
    return;
  }
  if (movedToToday()) return;
  const focused = body.contains(document.activeElement) ? document.activeElement.closest('[data-focus-key]')?.dataset.focusKey : '';
  const scroll = $('calendar-scroll');
  const keepScroll = scroll && !scrollPending ? scroll.scrollTop : null;
  const keepPage = !scrollPending ? body.scrollTop : 0;
  const now = new Date();
  const days = visibleDays();
  const events = eventsToShow();
  eventsById.clear();
  for (const event of events) eventsById.set(event.id, event);
  if (view === 'day') renderDay(days, events, now);
  else {
    placeLegend(false);
    body.innerHTML = view === 'month' ? monthGrid(days, events, now) : timeGrid(days, events, now);
  }
  body.dataset.mode = view;
  renderedDay = dayKey(now);
  const nextScroll = $('calendar-scroll');
  if (nextScroll) {
    // Keyboard focus scrolls an event into view; this keeps it clear of the sticky headers.
    nextScroll.style.scrollPaddingTop = `${nextScroll.querySelector('.cal-head').offsetHeight + 8}px`;
    nextScroll.scrollTop = keepScroll ?? scrollTarget(days, now);
  }
  body.scrollTop = keepPage;
  if (styleReady) scrollPending = false;
  if (focused) {
    const target = [...body.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === focused);
    if (target && target !== document.activeElement) target.focus({ preventScroll: true });
  }
  if (pendingMeeting) {
    const wanted = events.find(event => prepKey(event) === pendingMeeting);
    if (wanted) {
      pendingMeeting = '';
      openEvent(wanted.id);
      return;
    }
  }
  if (shownEvent) {
    // A meeting moved out of the range on screen keeps the details it had.
    shownEvent = eventsById.get(shownEvent.id) || shownEvent;
    renderPanel();
  } else renderPrep();
}

// The calendars' toggles are a row of their own, and end the Day view's side.
function placeLegend(inDay) {
  const legend = $('calendar-legend');
  // Moving it drops keyboard focus from the toggle just pressed, so only when it is elsewhere.
  if (inDay === !!legend.closest('#calendar-ahead-foot')) return;
  if (inDay) $('calendar-ahead-foot').append(legend);
  else $('calendar-error').before(legend);
}

function draw(element, html) {
  if (element.drawnHtml !== html) element.innerHTML = element.drawnHtml = html;
}

function renderDay(days, events, now) {
  const body = $('calendar-body');
  if (body.dataset.mode !== 'day') {
    body.innerHTML = daySkeleton();
    placeLegend(true);
  }
  const known = cache.has(rangeKey());
  const order = known ? dayOrder(events, anchor, now) : null;
  nextEvent = order?.lead || null;
  const ctx = {
    known, failed: !!fetchError, leadId: nextEvent?.id, offer: order?.today ? waitingOffer(now) : null,
    classes: eventClasses, label: eventLabel, marker: event => MARKERS[event.response] || '',
    join: joinNow, flashcardAction, showsFlashcard: (event, at) => event.start > at || prepView(prepKey(event)).state !== 'idle',
  };
  draw($('calendar-lead-part'), leadHtml(order, events, anchor, now, ctx));
  drawRows($('calendar-order'), order ? orderRows(order, anchor, now, ctx) : []);
  draw($('calendar-week-part'), weekHtml(days, known ? events : [], anchor, now, ctx));
  draw($('calendar-ahead'), aheadHtml(events, anchor, now, ctx));
}

// The run that has waited longest for you, for the gap you are in.
function waitingOffer(now) {
  if (!waitingRows) {
    import('/js/waiting-runs.js').then(module => {
      waitingRows = module.waitingRows;
      if (active) renderBody();
    }, () => { /* The day reads the same without it. */ });
    return null;
  }
  if (!runsLoaded) return null;
  const waiting = [...waitingRows().values()].sort((a, b) => a.since - b.since);
  const [row] = waiting;
  if (!row) return null;
  const { meta, files } = runById(row.id);
  const state = runState(meta, files);
  const page = row.action?.page;
  return {
    title: row.title, label: state.label, want: stateWantText(state), tone: state.key, only: waiting.length === 1,
    minutes: Math.max(0, Math.floor((now - row.since) / 60000)), project: runProjectPath(meta) && runProject(meta).label,
    href: `#${encodeURIComponent(row.id)}${page ? `/${page}` : ''}`, button: row.action?.label || 'Open run',
  };
}

function renderAll() {
  renderHeader();
  renderStatus();
  renderBody();
}

function remember(events) {
  const key = rangeKey();
  cache.delete(key);
  cache.set(key, events);
  while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
}

function schedulePoll() {
  clearTimeout(pollTimer);
  if (active && !document.hidden) pollTimer = setTimeout(fetchCalendar, POLL_MS);
}

async function fetchCalendar() {
  if (!active || movedToToday()) return;
  clearTimeout(pollTimer);
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const { start, end } = readRange();
  const body = $('calendar-body');
  body.setAttribute('aria-busy', 'true');
  const deadline = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const query = `from=${encodeURIComponent(start.toISOString())}&to=${encodeURIComponent(end.toISOString())}`;
    const response = await fetch(`/api/calendar?${query}`, { signal: controller.signal, cache: 'no-store' });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error || 'Calendar request failed');
    if (request !== controller || !active) return;
    const wasConnected = snapshot?.connected;
    snapshot = data;
    fetchError = '';
    tones.clear();
    for (const calendar of calendarsOf()) tones.set(calendar.id, ((Number(calendar.slot) || 1) - 1) % TONES);
    if (data.connected) {
      latestEvents = (Array.isArray(data.events) ? data.events : []).map(normalise).filter(Boolean);
      remember(latestEvents);
    } else {
      latestEvents = [];
      cache.clear();
    }
    if (wasConnected === false && data.connected) scrollPending = true;
    renderAll();
    if (pendingMeeting && data.connected) {
      pendingMeeting = '';
      announce('That meeting is no longer in your calendar.');
    }
  } catch {
    if (request !== controller || !active) return;
    fetchError = snapshot
      ? 'Could not refresh your calendar. What you see is from the last update.'
      : 'Could not load your calendar.';
    if (!snapshot) {
      placeLegend(false);
      delete body.dataset.mode;
      body.innerHTML = '';
    } else renderBody();
    renderStatus();
  } finally {
    clearTimeout(deadline);
    if (request === controller) {
      request = null;
      body.setAttribute('aria-busy', 'false');
      schedulePoll();
    }
  }
}

function setAnchor(day) {
  anchor = day;
  followedDay = sameDay(day, new Date()) ? dayKey(day) : '';
}

// A calendar left on today overnight moves on to the new day, before anything
// is drawn or read for the old one.
function movedToToday() {
  const now = new Date();
  if (!followedDay || followedDay === dayKey(now)) return false;
  navigate(() => setAnchor(startOfDay(now)), { announceTitle: false });
  return true;
}

function navigate(change, { announceTitle = true } = {}) {
  change();
  fetchError = '';
  scrollPending = true;
  renderAll();
  if (announceTitle) announce(view === 'month' || view === 'week' ? `${VIEW_LABELS[view]} of ${title()}` : title());
  fetchCalendar();
}

function step(direction) {
  navigate(() => {
    if (view === 'month') setAnchor(new Date(anchor.getFullYear(), anchor.getMonth() + direction, 1));
    else setAnchor(addDays(anchor, view === 'week' ? 7 * direction : direction));
  });
}

function goToday() {
  navigate(() => setAnchor(startOfDay(new Date())));
}

function setView(next, day = null) {
  if (!VIEWS.includes(next)) return;
  navigate(() => {
    view = next;
    if (day) setAnchor(day);
    try { localStorage.setItem(VIEW_KEY, next); } catch { /* private mode: keep it for this session only */ }
  });
}

function openDay(key) {
  const day = parseLocalDate(key);
  if (!day) return;
  const stays = view === 'day' && $('calendar-week-part')?.contains(document.activeElement);
  setView('day', day);
  if (!stays) $('calendar-title').focus();
}

function linkify(text) {
  let html = '';
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    let url = match[0];
    const trailing = /[.,;:!?)\]]+$/.exec(url)?.[0] || '';
    url = url.slice(0, url.length - trailing.length);
    html += esc(text.slice(last, match.index));
    const href = safeUrl(url);
    html += href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>` : esc(url);
    last = match.index + url.length;
  }
  return html + esc(text.slice(last));
}

function joinService(url) {
  try {
    const host = new URL(url).hostname;
    return JOIN_HOSTS.find(([pattern]) => pattern.test(host))?.[1] || '';
  } catch {
    return '';
  }
}

function detailWhen(event) {
  if (event.allDay) {
    const last = addDays(event.end, -1);
    return sameDay(event.start, last) ? `${dayTitleFmt.format(event.start)} · All day`
      : `${dayTitleFmt.format(event.start)} – ${dayTitleFmt.format(last)} · All day`;
  }
  if (sameDay(event.start, event.end) || (minutesOf(event.end) === 0 && dayDiff(event.start, event.end) === 1)) {
    return `${dayTitleFmt.format(event.start)} · ${timeRange(event.start, event.end)}`;
  }
  return `${dayTitleFmt.format(event.start)}, ${timeFmt.format(event.start)} – ${dayTitleFmt.format(event.end)}, ${timeFmt.format(event.end)}`;
}

// Only near meetings get one: "in 26 h" is less useful than the date beside it.
function relativeWhen(event, now) {
  if (event.allDay) return '';
  if (event.end <= now) return 'ended';
  const toStart = Math.ceil((event.start - now) / 60000);
  if (toStart > 0) return toStart < 24 * 60 ? `in ${minutesText(toStart)}` : '';
  return `now, ${minutesText(Math.max(1, Math.ceil((event.end - now) / 60000)))} left`;
}

// Invites wrap their text in rule lines (Zoom's "──────", Teams' "____"), which say nothing on their own.
function tidyDescription(text) {
  const lines = text.split('\n');
  while (lines.length && RULE_LINE.test(lines[0])) lines.shift();
  while (lines.length && RULE_LINE.test(lines[lines.length - 1])) lines.pop();
  return lines.join('\n');
}

function descriptionBlock(text) {
  const tidy = tidyDescription(text);
  if (!tidy) return '';
  const long = tidy.split('\n').length > DESC_PREVIEW_LINES || tidy.length > DESC_PREVIEW_CHARS;
  const toggle = long ? `<button type="button" class="cal-desc-toggle" data-panel-action="description" data-panel-focus="description" aria-expanded="false" aria-controls="calendar-desc-text">Show full description</button>` : '';
  return `<div class="cal-desc${long ? ' is-clamped' : ''}">${NOTE_ICON}<div><p id="calendar-desc-text" class="cal-desc-text">${linkify(tidy)}</p>${toggle}</div></div>`;
}

function canOpenBoth(event) {
  return !!(snapshot?.granola && event.join && event.uid && !event.allDay);
}

function joinActions(event) {
  if (!event.join) return '';
  const service = joinService(event.join);
  const join = `Join${service ? ` ${esc(service)}` : ''}`;
  const link = both => `<a class="cal-join${both ? ' is-secondary' : ''}" href="${esc(event.join)}" target="_blank" rel="noopener" data-panel-focus="join">${both ? '' : VIDEO_ICON}<span>${join}</span></a>`;
  if (!canOpenBoth(event)) return `<div class="cal-actions">${link(false)}</div>`;
  return `<div class="cal-actions">${openBothButton(event, join)}
      ${link(true)}</div>
    <p id="calendar-open-error" class="cal-error" role="alert">${esc(joins.get(event.id)?.error || '')}</p>`;
}

const openBothButton = (event, join) => `<button type="button" class="cal-join" data-panel-action="open-both" data-for-event="${esc(event.id)}" data-panel-focus="open-both" data-focus-key="join" title="Join the meeting and start Granola notes for it"${joins.get(event.id)?.busy ? ' aria-disabled="true" aria-busy="true"' : ''}>${VIDEO_ICON}<span>${join} + Granola</span></button>`;

// One press on the Day view's solid block, where the panel offers both ways in.
function joinNow(event) {
  if (!event.join) return '';
  if (!canOpenBoth(event)) return `<a class="cal-join" href="${esc(event.join)}" target="_blank" rel="noopener" data-focus-key="join">${VIDEO_ICON}<span>Join<span class="sr-only"> ${esc(event.title)}</span></span></a>`;
  const error = joins.get(event.id)?.error;
  return `${openBothButton(event, 'Join')}${error ? `<p class="cal-join-error" role="alert">${esc(error)}</p>` : ''}`;
}

function fact(icon, label, value) {
  return `<div class="cal-fact">${icon}<span class="sr-only">${esc(label)}: </span><span>${value}</span></div>`;
}

function panelTopHtml(event) {
  const marker = MARKERS[event.response];
  const relative = relativeWhen(event, new Date());
  const facts = [
    fact(CLOCK_ICON, 'When', `${esc(detailWhen(event))}${relative ? ` <span class="cal-relative">· ${esc(relative)}</span>` : ''}`),
    event.location ? fact(PIN_ICON, 'Location', safeUrl(event.location) ? linkify(event.location) : esc(event.location)) : '',
    event.organizer ? fact(PERSON_ICON, 'Organizer', `Organized by ${esc(event.organizer)}`) : '',
    event.attendees ? fact(PEOPLE_ICON, 'Guests', `${event.attendees} guest${event.attendees === 1 ? '' : 's'}`) : '',
    event.response && !marker ? fact(CHECK_ICON, 'Your response', `You: ${esc(RESPONSE_LABELS[event.response])}`) : '',
  ].join('');
  return `<h3 id="calendar-panel-title" tabindex="-1" data-panel-focus="title">${esc(event.title)}</h3>
    ${marker ? `<p class="cal-flag">${esc(marker)}</p>` : ''}
    ${joinActions(event)}
    <div class="cal-facts">${facts}</div>`;
}

function panelMoreHtml(event) {
  return `${event.description ? descriptionBlock(event.description) : ''}
    ${event.url ? `<p class="cal-open"><a href="${esc(event.url)}" target="_blank" rel="noopener" data-panel-focus="open">Open in calendar</a></p>` : ''}`;
}

// innerHTML drops focus, so it goes back to the same control, or to the part's
// first control when that one is gone.
function paint(element, html) {
  const had = element.contains(document.activeElement);
  const focused = had ? document.activeElement.closest('[data-panel-focus]')?.dataset.panelFocus : '';
  element.innerHTML = element.drawnHtml = html;
  if (!had) return;
  const controls = [...element.querySelectorAll('[data-panel-focus]')];
  (controls.find(el => el.dataset.panelFocus === focused) || controls[0])?.focus({ preventScroll: true });
}

function renderPanel() {
  const event = shownEvent;
  if (!event) return;
  const top = panelTopHtml(event);
  const more = panelMoreHtml(event);
  if (top + more !== shownSignature) {
    const [topHtml, moreHtml] = shownSignature ? shownSignature.split('\u0000') : ['', ''];
    if (topHtml !== top) paint($('calendar-panel-top'), top);
    if (moreHtml !== more) paint($('calendar-panel-more'), more);
    shownSignature = `${top}\u0000${more}`;
  }
  renderPrep();
}

function markSelected() {
  for (const element of $('calendar-body').querySelectorAll('[data-event-id]')) {
    element.classList.toggle('is-selected', element.dataset.eventId === shownEvent?.id);
  }
}

function openEvent(id, opener) {
  const event = eventsById.get(id);
  if (!event) return;
  const same = shownEvent?.id === id;
  openerKey = opener?.dataset.focusKey || '';
  shownEvent = event;
  if (!same) {
    shownSignature = '';
    if (!joins.get(id)?.busy) joins.delete(id);
  }
  renderPanel();
  $('calendar-panel').hidden = false;
  $('calendar-body').classList.add('has-panel');
  markSelected();
  ($('calendar-panel-top').querySelector('.cal-actions > .cal-join') || $('calendar-panel-title')).focus();
}

// Show in Calendar from a flashcard run: go to the meeting's day and open it
// once that range has loaded.
function focusMeeting(key) {
  if (typeof key !== 'string' || !key) return;
  const when = key.slice(key.lastIndexOf('|') + 1);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(when) ? new Date(`${when}T00:00:00`) : new Date(when);
  if (Number.isNaN(start.getTime())) return;
  pendingMeeting = key;
  const day = startOfDay(start);
  if (!active) {
    setAnchor(day);
    return;
  }
  navigate(() => setAnchor(day));
}

function closePanel({ restoreFocus = true } = {}) {
  const panel = $('calendar-panel');
  if (!panel || panel.hidden) return;
  panel.hidden = true;
  $('calendar-body').classList.remove('has-panel');
  shownEvent = null;
  shownSignature = '';
  for (const id of ['calendar-panel-top', 'calendar-prep', 'calendar-panel-more']) draw($(id), '');
  markSelected();
  const body = $('calendar-body');
  const target = restoreFocus && openerKey && [...body.querySelectorAll('[data-focus-key]')].find(el => el.dataset.focusKey === openerKey);
  openerKey = '';
  if (target) target.focus();
  else if (restoreFocus && active) $('calendar-title').focus();
}

async function openBoth(event) {
  if (!event || joins.get(event.id)?.busy) return;
  const show = state => {
    if (state) joins.set(event.id, state);
    else joins.delete(event.id);
    if (active) renderBody();
  };
  show({ busy: true });
  try {
    await postJson('/api/calendar/open-both', {
      join: event.join, uid: event.uid, title: event.title,
      start: event.start.toISOString(), end: event.end.toISOString(),
    });
  } catch (failure) {
    show({ error: failure.message });
    return;
  }
  show(null);
  announce(`Opening ${joinService(event.join) || 'the meeting'} and Granola.`);
}

function toggleDescription(button) {
  const block = button.closest('.cal-desc');
  const open = button.getAttribute('aria-expanded') !== 'true';
  block.classList.toggle('is-clamped', !open);
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? 'Show less' : 'Show full description';
}

// TESTABLE: meeting prep identity
// One meeting of a series differs from the next only by its start, so the key
// pairs the iCal UID with it. The run keeps this key as its sourceRef.
function prepKey(event) {
  const when = event.allDay ? dayKey(event.start) : event.start.toISOString();
  return `${event.uid || event.id}|${when}`.slice(0, 512);
}

// Run ids end in their start time, -YYYYMMDD-HHMM with an optional -N, which
// orders two prep runs of one meeting even when both start in the same minute.
function runOrder(id) {
  const match = RUN_STAMP.exec(id || '');
  return match ? `${match[1]}${match[2].padEnd(6, '0')}${(match[3] || '0').padStart(4, '0')}` : '';
}
// END TESTABLE: meeting prep identity

function prepRun(key) {
  let latest = null;
  for (const run of runs) {
    if (run.meta?.source !== 'calendar' || run.meta.sourceRef !== key) continue;
    if (!latest || runOrder(run.id) > runOrder(latest.id)) latest = run;
  }
  return latest;
}

// A reply can rewrite the card at the same size, so its time is part of the key.
const cardKey = run => {
  const answer = (run.files || []).find(file => file.path === 'answer.md');
  return answer ? `${run.id}:${answer.size}:${answer.mtime ?? run.mtime}` : `${run.id}:${run.mtime}`;
};

function prepView(key) {
  const run = prepRun(key);
  const launch = launches.get(key);
  if (launch?.state === 'sent' && run && runOrder(run.id) >= runOrder(launch.runId)) launches.delete(key);
  else if (launch) return { ...launch, run: null };
  if (!run) return { state: 'idle' };
  const meta = run.meta || {};
  if (meta.outcome === 'question') return { state: 'ready', run, card: cards.get(cardKey(run)) };
  if (meta.status === 'cancelled') return { state: 'idle' };
  if (meta.status === 'escalated') {
    return { state: 'failed', run, error: meta.launchFailure?.error || 'The prep run stopped before it wrote a flashcard.' };
  }
  return { state: 'working', run };
}

const runLink = runId => `<a class="cal-prep-run" href="#${encodeURIComponent(runId)}/${CHAT_KEY}" data-panel-focus="run">Open its run</a>`;
const prepButton = (event, label, { busy = false, link = false, track = 'Generate flashcard' } = {}) => `<button type="button" class="${link ? 'cal-link' : 'cal-btn cal-prep-btn'}" data-panel-action="prep" data-for-event="${esc(event.id)}" data-panel-focus="prep" data-focus-key="prep:${esc(event.id)}" data-track="${track}"${busy ? ' aria-disabled="true" aria-busy="true"' : ''}>${link ? '' : CARD_ICON}<span>${label}</span></button>`;
const MAKING_CARD = '<span class="status-spinner" aria-hidden="true"></span>';

function prepHtml(event, view, titleId) {
  const runId = view.run?.id || view.runId;
  const heading = (...links) => `<div class="cal-prep-head"><h4 id="${titleId}" class="cal-prep-title">Flashcard</h4>${links.join('')}</div>`;
  const run = runId ? runLink(runId) : '';
  if (view.state === 'idle') {
    return `${heading()}<p class="cal-prep-hint">Orc searches Notion, Slack and Wispr for this meeting and writes you a short card to prep with.</p>${prepButton(event, 'Make flashcard')}`;
  }
  if (view.state === 'sending') return `${heading()}<p class="cal-prep-hint">Starting a prep run…</p>${prepButton(event, 'Make flashcard', { busy: true })}`;
  if (view.state === 'failed') {
    return `${heading(run)}<p class="cal-error">Could not make the flashcard: ${esc(view.error)}</p>${prepButton(event, 'Try again')}`;
  }
  if (view.state === 'working' || view.state === 'sent') {
    return `${heading(run)}<p class="cal-prep-status">${MAKING_CARD}Reading Notion, Slack and Wispr for this meeting…</p>`;
  }
  const card = view.card;
  const body = !card || card.state === 'loading' ? '<p class="cal-prep-status is-waiting">Loading the flashcard…</p>'
    : card.state === 'failed' ? '<p class="cal-error">Could not load the flashcard. Open its run to read it.</p>'
      : `<article class="cal-card md" aria-labelledby="${titleId}">${card.html}</article>`;
  return `${heading(run, prepButton(event, 'Make it again', { link: true, track: 'Regenerate flashcard' }))}${body}`;
}

// What a later meeting's row offers: make its flashcard, or read the one it has.
function flashcardAction(event) {
  const { state } = prepView(prepKey(event));
  if (state === 'ready') return `<button type="button" class="cal-btn cal-prep-btn" data-event-id="${esc(event.id)}" data-focus-key="prep:${esc(event.id)}">${CARD_ICON}<span>Read flashcard</span></button>`;
  if (['sending', 'sent', 'working'].includes(state)) return `<p class="cal-prep-status">${MAKING_CARD}Making its flashcard…</p>`;
  return prepButton(event, state === 'failed' ? 'Try flashcard again' : 'Make flashcard');
}

function flashcardHtml(text) {
  const template = document.createElement('template');
  template.innerHTML = outsideMarkdownHtml(stripFrontMatter(text)) ?? `<p>${esc(text)}</p>`;
  const { content } = template;
  // The meeting's title is already above the card.
  if (content.firstElementChild?.localName === 'h1') content.firstElementChild.remove();
  // Each heading keeps its own list with it, so they can sit side by side.
  const parts = document.createElement('div');
  parts.className = 'cal-card-parts';
  for (const node of [...content.childNodes]) {
    if (node.localName === 'h2') parts.append(document.createElement('section'));
    parts.lastElementChild?.append(node);
  }
  if (parts.childElementCount) content.append(parts);
  return template.innerHTML;
}

async function loadCard(run) {
  const key = cardKey(run);
  if (cards.has(key)) return;
  cards.set(key, { state: 'loading' });
  while (cards.size > CACHE_LIMIT) cards.delete(cards.keys().next().value);
  let card;
  try {
    const response = await fetch(fileUrl(run.id, 'answer.md'), { cache: 'no-store', signal: pluginSignal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    card = { state: 'ready', html: flashcardHtml(await response.text()) };
  } catch {
    if (pluginSignal?.aborted) return;
    card = { state: 'failed' };
  }
  cards.set(key, card);
  renderPrep();
}

// The meetings whose flashcard is on screen: the one in the panel, and the next
// one in the Day view.
const prepsShown = () => [
  shownEvent && { event: shownEvent, section: $('calendar-prep'), titleId: 'calendar-prep-title' },
  view === 'day' && nextEvent && { event: nextEvent, section: $('calendar-next-prep'), titleId: 'calendar-next-prep-title' },
].filter(shown => shown?.section);

function renderPrep() {
  const shown = prepsShown();
  const keys = new Set(shown.map(({ event }) => prepKey(event)));
  for (const key of prepPhases.keys()) if (!keys.has(key)) prepPhases.delete(key);
  for (const { event, section, titleId } of shown) {
    const key = prepKey(event);
    const prep = prepView(key);
    const html = prepHtml(event, prep, titleId);
    if (html !== section.drawnHtml) {
      paint(section, html);
      externalizeLinks(section);
    }
    // Only a change seen while the meeting is on screen is news.
    const waiting = ['sending', 'sent', 'working'].includes(prepPhases.get(key));
    if (waiting && prep.state === 'ready') announce(`Flashcard ready for ${event.title}.`);
    if (waiting && prep.state === 'failed') announce(`Could not make the flashcard: ${prep.error}`);
    prepPhases.set(key, prep.state);
    if (prep.state === 'ready' && !prep.card) loadCard(prep.run);
  }
}

function cleanText(value, limit) {
  return String(value || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').slice(0, limit);
}

function meetingPrep(event, key) {
  let timeZone = '';
  try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* older engines name no zone */ }
  const calendar = calendarsOf().find(item => item.id === event.calendarId)?.name;
  const fields = {
    key, title: cleanText(event.title, 300), allDay: event.allDay,
    start: event.allDay ? dayKey(event.start) : event.start.toISOString(),
    end: event.allDay ? dayKey(event.end) : event.end.toISOString(),
    organizer: cleanText(event.organizer, 300), location: cleanText(event.location, 500),
    calendar: cleanText(calendar, 200),
    description: cleanText(tidyDescription(event.description), PREP_DESCRIPTION_CHARS),
    url: event.url.length <= 2000 ? event.url : '',
    timeZone: /^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(timeZone) ? timeZone : '',
  };
  const meeting = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== ''));
  if (Number.isInteger(event.attendees) && event.attendees >= 0) meeting.attendees = event.attendees;
  return meeting;
}

// Make flashcard opens New conversation with the meeting attached, so the
// user can add a note and pick the model before Start (ui/js/activity.js).
function makeFlashcard(event) {
  if (!event || launches.get(prepKey(event))?.state === 'sending') return;
  window.orcComposeMeeting?.(meetingPrep(event, prepKey(event)));
}

// The composer says how the prep run it starts for a meeting is going: sending,
// started (runId), or refused (error).
function meetingLaunched({ detail }) {
  const key = detail?.key;
  if (typeof key !== 'string') return;
  launches.set(key, detail.error ? { state: 'failed', error: detail.error }
    : detail.runId ? { state: 'sent', runId: detail.runId } : { state: 'sending' });
  runsChanged();
  if (!prepsShown().some(({ event }) => prepKey(event) === key)) return;
  if (detail.runId) announce('Prep run started. The flashcard shows here when it is ready.');
}

// A run or a prep launch moved: the Day view's rows and offer follow it, and
// elsewhere only a flashcard can change.
function runsChanged() {
  if (!active) return;
  if (view === 'day' && snapshot?.connected) renderBody();
  else renderPrep();
}

function onAction(event) {
  const button = event.target.closest('[data-panel-action]');
  if (!button) return false;
  const action = button.dataset.panelAction;
  const meeting = shownEvent?.id === button.dataset.forEvent ? shownEvent : eventsById.get(button.dataset.forEvent);
  if (action === 'open-both') openBoth(meeting);
  if (action === 'description') toggleDescription(button);
  if (action === 'prep') makeFlashcard(meeting);
  if (action === 'close') closePanel();
  return true;
}

function onBodyClick(event) {
  if (onAction(event)) return;
  const eventButton = event.target.closest('[data-event-id]');
  if (eventButton) {
    openEvent(eventButton.dataset.eventId, eventButton);
    return;
  }
  const day = event.target.closest('[data-goto-day]');
  if (day) openDay(day.dataset.gotoDay);
}

async function postJson(url, body) {
  const response = await fetch(url, {
    signal: pluginSignal,
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok === false) throw new Error(result.error || `Request failed (HTTP ${response.status}). Try again.`);
  return result;
}

async function onConnect(event) {
  event.preventDefault();
  const signal = pluginSignal;
  const form = event.currentTarget;
  const input = $('calendar-url');
  const error = $('calendar-connect-error');
  const button = $('calendar-connect');
  const label = button.dataset.label;
  const adding = $('calendar-add-dialog').open;
  const url = input.value.trim();
  error.textContent = '';
  input.removeAttribute('aria-invalid');
  if (!/^(https|webcal):\/\/\S+$/i.test(url)) {
    error.textContent = 'Paste the calendar address. It starts with https:// or webcal://.';
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  form.setAttribute('aria-busy', 'true');
  input.readOnly = true;
  button.disabled = true;
  button.textContent = 'Connecting…';
  try {
    await postJson('/api/calendar/connect', { url });
  } catch (failure) {
    if (signal.aborted || !form.isConnected) return;
    form.setAttribute('aria-busy', 'false');
    input.readOnly = false;
    button.disabled = false;
    button.textContent = label;
    error.textContent = failure.message;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  if (signal.aborted) return;
  input.value = '';
  if (adding) $('calendar-add-dialog').close();
  announce(adding ? 'Calendar added. Loading its meetings.' : 'Calendar connected. Loading your meetings.');
  meetingsChanged({ reload: true });
  await fetchCalendar();
  if (snapshot?.connected) $('calendar-title').focus();
  else if (form.isConnected) {
    form.setAttribute('aria-busy', 'false');
    input.readOnly = false;
    button.disabled = false;
    button.textContent = label;
  }
}

function openAddCalendar() {
  const dialog = $('calendar-add-dialog');
  $('calendar-add-content').innerHTML = `<h3 id="calendar-add-title">Add a calendar</h3>
    <p class="cal-add-intro">Paste the private iCal address of another calendar. Its meetings show next to the others in their own colour.</p>
    ${connectSteps({ paste: connectForm('Add calendar', { label: 'Paste the address here' }) })}`;
  $('calendar-connect-form').addEventListener('submit', onConnect);
  if (!dialog.open) dialog.showModal();
  $('calendar-url').focus();
}

function onAddClose() {
  $('calendar-add-content').innerHTML = '';
  if (active && !document.activeElement?.closest?.('#calendar-view')) ($('calendar-menu').trigger || $('calendar-title')).focus();
}

function toggleCalendar(id) {
  const calendar = calendarsOf().find(item => item.id === id);
  if (!calendar) return;
  if (hiddenCalendars.has(id)) hiddenCalendars.delete(id);
  else hiddenCalendars.add(id);
  saveHidden();
  meetingsChanged();
  renderLegend(calendarsOf());
  renderBody();
  announce(`${calendar.name} ${hiddenCalendars.has(id) ? 'hidden' : 'shown'}.`);
}

async function disconnect(id) {
  const signal = pluginSignal;
  const calendars = calendarsOf();
  const calendar = calendars.find(item => item.id === id);
  if (!calendar) return;
  const which = calendars.length === 1 ? 'this calendar' : calendar.name;
  if (!window.confirm(`Disconnect ${which}? Orc removes its address from the ${secretStoreName()}. You can connect it again at any time.`)) return;
  try {
    await postJson('/api/calendar/disconnect', { id });
  } catch (failure) {
    if (signal.aborted) return;
    fetchError = `Could not disconnect: ${failure.message}`;
    renderStatus();
    return;
  }
  if (signal.aborted) return;
  announce(calendars.length === 1 ? 'Calendar disconnected.' : `${calendar.name} disconnected.`);
  hiddenCalendars.delete(id);
  saveHidden();
  meetingsChanged({ reload: true });
  snapshot = null;
  latestEvents = [];
  cache.clear();
  await fetchCalendar();
  ($('calendar-url') || $('calendar-title')).focus();
}

function shortcutsBlocked(event) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.defaultPrevented) return true;
  if (document.querySelector('dialog[open]')) return true;
  return event.composedPath().some(node => node instanceof Element && (
    node.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"]), dialog, orc-dialog, orc-menu, [role="dialog"], [role="menu"]')
    || (event.key.startsWith('Arrow') && node.matches('orc-segmented, [role="radiogroup"], [role="slider"]'))));
}

const SHORTCUTS = {
  t: goToday,
  d: () => setView('day'),
  w: () => setView('week'),
  m: () => setView('month'),
  j: () => step(1), n: () => step(1), ArrowRight: () => step(1),
  k: () => step(-1), p: () => step(-1), ArrowLeft: () => step(-1),
};

function onKeydown(event) {
  if (!active || $('calendar-view').hidden) return;
  if (event.key === 'Escape' && !$('calendar-panel').hidden) {
    if (event.defaultPrevented || document.querySelector('dialog[open]') || event.composedPath().some(node => node instanceof Element
      && node.matches('input, textarea, select, [contenteditable]:not([contenteditable="false"]), orc-menu, [role="menu"], [role="listbox"]'))) return;
    event.preventDefault();
    closePanel();
    return;
  }
  if (!snapshot?.connected) return;
  const action = SHORTCUTS[event.key];
  if (!action || shortcutsBlocked(event)) return;
  event.preventDefault();
  action();
}

// Fires on each minute boundary so the now line moves with the clock.
function tickNow() {
  clearTimeout(nowTimer);
  if (!active) return;
  const now = new Date();
  if (snapshot?.connected) {
    if (view === 'day' || dayKey(now) !== renderedDay) renderBody();
    else {
      const line = $('calendar-body').querySelector('.cal-now');
      if (line) line.style.top = `${(minutesOf(now) * HOUR_PX) / 60}px`;
    }
  }
  nowTimer = setTimeout(tickNow, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 50);
}

function shellHtml() {
  return `<div class="cal-wrap">
    <header class="cal-header">
      <div class="cal-nav">
        <button type="button" id="calendar-today" class="cal-btn" title="Today (T)" aria-keyshortcuts="t" hidden>Today</button>
        <div id="calendar-step" class="cal-step" hidden>
          <button type="button" id="calendar-prev" class="cal-icon-btn" aria-keyshortcuts="k p ArrowLeft">${PREV_ICON}</button>
          <button type="button" id="calendar-next" class="cal-icon-btn" aria-keyshortcuts="j n ArrowRight">${NEXT_ICON}</button>
        </div>
        <h2 id="calendar-title" tabindex="-1">Calendar</h2>
      </div>
      <div id="calendar-tools" class="cal-tools" hidden>
        <orc-segmented id="calendar-views" label="Calendar view" title="Day (D) · Week (W) · Month (M)" value="${view}">
          ${VIEWS.map(name => `<button type="button" value="${name}">${VIEW_LABELS[name]}</button>`).join('')}
        </orc-segmented>
        <orc-menu id="calendar-menu" size="compact" trigger-label="Calendar options" label="Calendar options" no-chevron>
          <span slot="trigger">${MORE_ICON}</span>
        </orc-menu>
      </div>
    </header>
    <div id="calendar-legend" class="cal-legend" role="group" aria-label="Calendars shown" hidden></div>
    <orc-callout id="calendar-error" class="cal-status" variant="yellow" live hidden></orc-callout>
    <div class="cal-stage">
      <div id="calendar-body" class="cal-main" aria-busy="true">${loadingSceneHtml('calendar', 'Loading your calendar…')}</div>
      <aside id="calendar-panel" class="cal-panel" aria-labelledby="calendar-panel-title" hidden>
        <button type="button" class="cal-icon-btn cal-panel-close" data-panel-action="close" aria-label="Close meeting details" title="Close (Esc)">${CLOSE_ICON}</button>
        <div id="calendar-panel-top"></div>
        <section id="calendar-prep" class="cal-prep" aria-labelledby="calendar-prep-title"></section>
        <div id="calendar-panel-more"></div>
      </aside>
    </div>
    <dialog id="calendar-add-dialog" class="cal-dialog cal-add-dialog" aria-labelledby="calendar-add-title">
      <div class="cal-dialog-inner">
        <button type="button" id="calendar-add-close" class="cal-icon-btn cal-dialog-close" aria-label="Close">${CLOSE_ICON}</button>
        <div id="calendar-add-content"></div>
      </div>
    </dialog>
  </div>`;
}

function wireShell() {
  $('calendar-today').addEventListener('click', goToday);
  $('calendar-prev').addEventListener('click', () => step(-1));
  $('calendar-next').addEventListener('click', () => step(1));
  $('calendar-views').addEventListener('change', event => {
    if (event.detail?.value && event.detail.value !== view) setView(event.detail.value);
  });
  $('calendar-menu').addEventListener('click', event => {
    const item = event.target.closest?.('[data-calendar-action]');
    const action = item?.dataset.calendarAction;
    if (action === 'refresh') fetchCalendar();
    if (action === 'settings') location.hash = 'settings/plugin/calendar';
    if (action === 'add') openAddCalendar();
    if (action === 'disconnect') disconnect(item.dataset.calendarId);
  });
  $('calendar-legend').addEventListener('click', event => {
    const toggle = event.target.closest('[data-calendar-toggle]');
    if (toggle) toggleCalendar(toggle.dataset.calendarToggle);
  });
  const addDialog = $('calendar-add-dialog');
  addDialog.addEventListener('close', onAddClose, { signal: pluginSignal });
  addDialog.addEventListener('click', event => { if (event.target === addDialog) addDialog.close(); });
  $('calendar-add-close').addEventListener('click', () => addDialog.close());
  $('calendar-body').addEventListener('click', onBodyClick);
  $('calendar-panel').addEventListener('click', onAction);
}

function initialView() {
  try {
    const saved = localStorage.getItem(VIEW_KEY);
    if (VIEWS.includes(saved)) return saved;
  } catch { /* storage blocked: open on the default */ }
  return 'day';
}

export function showCalendar() {
  const section = $('calendar-view');
  if (!view) view = initialView();
  if (!anchor) setAnchor(startOfDay(new Date()));
  section.hidden = false;
  if (!section.childElementCount) {
    section.innerHTML = shellHtml();
    wireShell();
  }
  if (active) return;
  active = true;
  scrollPending = true;
  if (snapshot) renderAll();
  $('calendar-title').focus();
  fetchCalendar();
  tickNow();
}

export function hideCalendar() {
  active = false;
  clearTimeout(pollTimer);
  clearTimeout(nowTimer);
  request?.abort();
  request = null;
  nextEvent = null;
  const section = $('calendar-view');
  if (!section) return;
  if ($('calendar-panel')) closePanel({ restoreFocus: false });
  if ($('calendar-add-dialog')?.open) $('calendar-add-dialog').close();
  section.hidden = true;
}

export function activate({ signal, base, commands, settings, view: registerView }) {
  pluginSignal = signal;
  styleReady = false;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = base + 'calendar.css';
  style.dataset.calendarStyle = '';
  // Before calendar.css loads, #calendar-scroll cannot scroll and .cal-head has unstyled height.
  style.addEventListener('load', () => {
    styleReady = true;
    if (active && scrollPending) renderBody();
  }, { once: true, signal });
  style.addEventListener('error', () => { styleReady = true; }, { once: true, signal });
  document.head.append(style);
  const section = document.createElement('section');
  section.id = 'calendar-view';
  section.setAttribute('aria-labelledby', 'calendar-title');
  section.hidden = true;
  $('settings-view').before(section);
  const button = document.createElement('orc-icon-button');
  button.id = 'calendar-btn';
  button.setAttribute('href', '#calendar');
  button.setAttribute('label', 'Calendar');
  button.setAttribute('size', 'compact');
  button.innerHTML = `<svg ${ICON}>${CALENDAR_GLYPH}</svg>`;
  $('stats-btn').after(button);
  commands(() => [{ label: 'Open calendar', sub: 'Your meetings from the connected calendar', action: () => { location.hash = 'calendar'; } }]);
  registerView({ hash: 'calendar', show: showCalendar, hide: hideCalendar });
  settings(card => mountConnections(card, signal, () => {
    meetingsChanged({ reload: true });
    snapshot = null;
    latestEvents = [];
    cache.clear();
    fetchCalendar();
  }));
  watchMeetings({ signal, hidden: () => hiddenCalendars });
  document.addEventListener('keydown', onKeydown, { signal });
  for (const name of ['orc:runs', 'orc:settled-changed']) document.addEventListener(name, runsChanged, { signal });
  window.addEventListener('orc:meeting-prep', meetingLaunched, { signal });
  document.addEventListener('orc:calendar-meeting', event => focusMeeting(event.detail?.key), { signal });
  // A flashcard run's meeting chip is a #calendar link that names its meeting.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-calendar-meeting]');
    if (link) focusMeeting(link.dataset.calendarMeeting);
  }, { signal, capture: true });
  document.addEventListener('visibilitychange', () => {
    clearTimeout(pollTimer);
    if (active && !document.hidden) fetchCalendar();
  }, { signal });
  window.addEventListener('pagehide', hideCalendar, { signal });
  window.addEventListener('pageshow', event => {
    if (event.persisted && location.hash === '#calendar') showCalendar();
  }, { signal });
  return () => {
    hideCalendar();
    section.remove();
    button.remove();
    style.remove();
    styleReady = false;
    snapshot = null;
    latestEvents = [];
    shownEvent = nextEvent = null;
    launches.clear();
    cards.clear();
    joins.clear();
    prepPhases.clear();
    menuSignature = '';
    fetchError = '';
    cache.clear();
    eventsById.clear();
    tones.clear();
    if (location.hash === '#calendar') location.hash = 'new';
  };
}
