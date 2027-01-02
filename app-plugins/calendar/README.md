# Calendar

Calendar shows your meetings in Orc from up to ten **iCal addresses**: Google
Calendar's secret address in iCal format, an Outlook ICS link, a published
iCloud calendar, or any other calendar that publishes one. Orc reads them and
never changes them, so events are created, edited and answered in the calendar
they belong to.

It opens on **Day**: the day in order, with how long each gap is, the next
meeting and its flashcard, and the run that has waited longest for you. A
small picture of the week sits beside it. Week and Month show the grids.

## Automute during meetings

While a meeting is on, Orc makes no sound, and the orc in the top left of the
sidebar dozes until it ends. Point at it, click it or tab to it for **Unmute
until then**, which brings sounds back for the rest of that meeting. The
switch is **Automute during meetings** in Settings → Sounds; it is on by
default, kept in each browser, and greyed out until a calendar is connected.

A meeting is an event with a start and an end time that lasts less than a
day, on a calendar you show. All-day events, events you declined and events
set to show as free do not count. Orc checks every five minutes, so a meeting
added or moved less than ten minutes before it starts can begin with a sound.

## What stays on this Mac

Connecting and disconnecting an address happen only in Orc on the Mac that
runs it. A paired device reads the meetings and gets no controls to manage
them, and an agent that reaches Orc over MCP cannot manage them either.

Each address is a secret in the macOS Keychain (`ORC_CALENDAR_ICS_URL`, then
`ORC_CALENDAR_ICS_URL_2` to `_10`) and never appears in a response, a log or
the browser.

## Who is in a meeting

Orc uses the names of a meeting's guests only for its own work on this Mac: a
vault page that preps for the meeting, an automation that filters by guest, and
a Meetings block that lists today's. The Calendar view gets how many there are.

## Google sign-in is gone

Calendar 2.0 removed Google sign-in and editing events from Orc. On its first
start it deletes any Google sign-in an earlier version kept: the
`ORC_CALENDAR_GOOGLE_REFRESH_1` to `_5` and `ORC_CALENDAR_GOOGLE_CLIENT_SECRET`
Keychain items and `calendar.google` in `~/.orc/config.json`. It does not
revoke the access at Google; remove Orc from
[your Google account's connections](https://myaccount.google.com/connections)
to do that. To keep a Google calendar in Orc, connect its secret iCal address.
