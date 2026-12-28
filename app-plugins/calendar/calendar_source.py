"""The calendar view's feeds: private iCal addresses kept in the Keychain.

Each address is a secret (anyone holding it can read the calendar), so it is
stored as a Keychain generic password and never appears in a response, an
error message or a log line. The first calendar is ORC_CALENDAR_ICS_URL and
later ones ORC_CALENDAR_ICS_URL_2 to _10; a calendar's slot number also picks
its colour, so removing one leaves the others' colours alone.
"""
from __future__ import annotations

import gzip
import hashlib
import json
import os
import re
import tempfile
import threading
import time
import urllib.error
import urllib.request
import zlib
import subprocess

from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urlencode, urlsplit

import orc_crypto
import windows_host

from . import calendar_feed

CACHE_DOMAIN = "calendar:cache"

SECRET_NAME = "ORC_CALENDAR_ICS_URL"
MAX_CALENDARS = 10
SLOT_NAME = re.compile(r"ORC_CALENDAR_ICS_URL(?:_([2-9]|10))?")
# A calendar rarely changes minute to minute, and Google feeds run to megabytes.
CACHE_SECONDS = 5 * 60
FETCH_TIMEOUT = 15
MAX_FEED_BYTES = 25 * 1024 * 1024
MAX_URL_LENGTH = 2048
MAX_RANGE = timedelta(days=63)
# Quiet during meetings asks again every few minutes; a day ahead keeps it
# right through a restart or an hour offline.
MEETINGS_AHEAD = timedelta(hours=24)
MEETING_MAX = timedelta(hours=24)
# Google keeps a window of events under its exact bounds, so the window moves
# in steps and every page that asks within one step shares it.
MEETINGS_STEP = 5 * 60
GRANOLA_APPS = ("/Applications/Granola.app", "~/Applications/Granola.app")


class CalendarError(ValueError):
    pass


def slot_name(slot):
    return SECRET_NAME if slot == 1 else "%s_%d" % (SECRET_NAME, slot)


def slot_of(name):
    match = SLOT_NAME.fullmatch(name) if isinstance(name, str) else None
    return int(match.group(1) or 1) if match else None


def normalize_url(url):
    if not isinstance(url, str) or not url.strip():
        raise CalendarError("Paste your calendar's iCal address.")
    url = url.strip()
    if len(url) > MAX_URL_LENGTH or any(ord(ch) < 0x21 or ord(ch) > 0x7e for ch in url):
        raise CalendarError("That address is not a valid link.")
    if url.lower().startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    try:
        parts = urlsplit(url)
        parts.port
    except ValueError:
        raise CalendarError('That address is not a valid link.') from None
    if parts.scheme.lower() != "https" or not parts.hostname:
        raise CalendarError("Use the https:// or webcal:// address of your calendar.")
    return url


def parse_instant(value):
    if not isinstance(value, str) or not value:
        raise CalendarError("from and to are required.")
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise CalendarError("from and to must be ISO 8601 times.") from None
    if moment.tzinfo is None:
        raise CalendarError("from and to need a time zone.")
    return moment.astimezone(timezone.utc)


def granola_installed(paths=GRANOLA_APPS):
    if windows_host.WSL and paths is GRANOLA_APPS:
        try:
            return subprocess.run(["reg.exe", "query", r"HKCR\granola\shell\open\command"],
                                  stdin=subprocess.DEVNULL, capture_output=True, timeout=3).returncode == 0
        except (OSError, subprocess.TimeoutExpired):
            return False
    return any(os.path.isdir(os.path.expanduser(path)) for path in paths)


def _meeting_instant(value):
    if not isinstance(value, str) or "T" not in value:
        raise CalendarError("Open both needs the meeting's start and end times.")
    try:
        return parse_instant(value).strftime("%Y-%m-%dT%H:%M:%SZ")
    except CalendarError:
        raise CalendarError("Open both needs the meeting's start and end times.") from None


def meeting_links(meeting):
    """What Open both hands to macOS: a Granola note for the event, then the meeting itself.

    Granola's put-document link reuses the note already tied to that calendar
    event, or starts one, and begins transcribing either way.
    """
    meeting = meeting if isinstance(meeting, dict) else {}
    join = meeting.get("join")
    if not isinstance(join, str) or len(join) > MAX_URL_LENGTH \
            or urlsplit(join).scheme.lower() not in ("https", "http") or not urlsplit(join).hostname:
        raise CalendarError("This meeting has no web link to join.")
    uid = meeting.get("uid")
    if not isinstance(uid, str) or not uid.strip() or len(uid) > 1024:
        raise CalendarError("This meeting has no calendar id for Granola.")
    title = meeting.get("title") if isinstance(meeting.get("title"), str) else ""
    event = {"iCalUID": uid.strip(), "summary": title[:500],
             "start": {"dateTime": _meeting_instant(meeting.get("start"))},
             "end": {"dateTime": _meeting_instant(meeting.get("end"))}}
    query = urlencode({"event": json.dumps(event, separators=(",", ":")), "creation_source": "orc_calendar"})
    return ["granola://put-document?" + query, join]


def meetings(events):
    """When meetings start and end, and on which calendar.

    A meeting has a start and an end time less than a day apart and keeps you
    busy. All-day events, a conference entered as three days with times,
    events shown as free and ones you declined are not meetings. Quiet during
    meetings goes further and keeps only the ones you said yes to: an invite
    you haven't answered or answered Maybe leaves Orc's sounds on. An event
    with no reply to read, such as a block you put in your own calendar, counts
    as yes. Quiet needs no more than the times, so titles and guests stay out
    of a reply every open page asks for.
    """
    return [{"start": event["start"], "end": event["end"], "calendarId": event["calendarId"]}
            for event in events if is_meeting(event) and event.get("response") in (None, "accepted")]


def is_meeting(event):
    return (not event["allDay"] and not event.get("free") and event.get("response") != "declined"
            and timedelta(0) < parse_instant(event["end"]) - parse_instant(event["start"]) < MEETING_MAX)


def upcoming(events, calendars):
    """The same meetings with what a prep card needs: the title, place,
    organizer, guests and description. ``calendars`` is ``{id: name}``.
    These stay on this Mac, where ``meetings`` goes to every open page."""
    found = []
    for event in events:
        if not is_meeting(event):
            continue
        guests = [guest.get("name") or guest.get("email") for guest in event.get("guests") or []
                  if isinstance(guest, dict)]
        found.append({key: value for key, value in {
            "id": event["id"], "title": event.get("title"), "start": event["start"], "end": event["end"],
            "calendar": calendars.get(event["calendarId"]), "location": event.get("location"),
            "organizer": event.get("organizer"), "attendees": event.get("attendees"),
            "guests": [guest for guest in guests if guest], "join": event.get("join"),
            "description": event.get("description"), "url": event.get("url"),
        }.items() if value not in (None, "", [])})
    return sorted(found, key=lambda item: (item["start"], item["id"]))


def download(url):
    request = urllib.request.Request(url, headers={
        "Accept": "text/calendar, text/plain;q=0.5, */*;q=0.1",
        "User-Agent": "Orc calendar"})
    with urllib.request.urlopen(request, timeout=FETCH_TIMEOUT) as response:
        body = response.read(MAX_FEED_BYTES + 1)
    if len(body) > MAX_FEED_BYTES:
        raise CalendarError("the calendar is too large to read")
    return body.decode("utf-8", "replace")


def describe_failure(exc):
    """Why a download failed, without the address."""
    if isinstance(exc, urllib.error.HTTPError):
        if exc.code in (401, 403, 404):
            return "the address was refused (HTTP %d). It may have been reset" % exc.code
        return "the calendar server answered HTTP %d" % exc.code
    if isinstance(exc, calendar_feed.FeedError):
        return "the address did not return an iCal calendar"
    if isinstance(exc, CalendarError):
        return str(exc)
    if isinstance(exc, TimeoutError) or "timed out" in str(exc):
        return "the calendar took too long to answer"
    return "could not reach the calendar"


def _in_background(work):
    threading.Thread(target=work, name="calendar-refresh", daemon=True).start()


def _iso(stamp):
    if not stamp:
        return None
    return (datetime.fromtimestamp(stamp, timezone.utc)
            .isoformat(timespec="seconds").replace("+00:00", "Z"))


class SavedCopies:
    """The last download of each calendar, kept on disk because orc-ui restarts
    on every update and a feed takes seconds to download again. A feed holds
    private meeting details, so files are mode 0600, and each is filed under
    its address's digest, never the address."""

    _FILE = re.compile(r"(\d+)\.json\.gz")

    def __init__(self, folder, *, encryption_key=lambda: None):
        self._folder = folder
        self._encryption_key = encryption_key

    def _path(self, slot):
        return os.path.join(self._folder, "%d.json.gz" % slot)

    @staticmethod
    def _digest(url):
        return hashlib.sha256(url.encode()).hexdigest()

    def load(self, slot, url):
        """(ics text, fetched at) for this address, or None."""
        try:
            key = self._encryption_key() if callable(self._encryption_key) else None
            raw, _ = orc_crypto.read_maybe_encrypted_bytes(self._path(slot), CACHE_DOMAIN, key)
            saved = json.loads(gzip.decompress(raw))
            if saved["addressSha256"] == self._digest(url) and isinstance(saved["ics"], str):
                return saved["ics"], float(saved["fetchedAt"])
        except (OSError, EOFError, zlib.error, ValueError, KeyError, TypeError, orc_crypto.CryptoError):
            pass
        return None

    def save(self, slot, url, text, fetched_at):
        blob = gzip.compress(json.dumps(
            {"addressSha256": self._digest(url), "fetchedAt": fetched_at, "ics": text}).encode(), compresslevel=6)
        key = self._encryption_key() if callable(self._encryption_key) else None
        if key is not None:
            blob = orc_crypto.encrypt_bytes(blob, key, CACHE_DOMAIN)
        temp = None
        try:
            os.makedirs(self._folder, mode=0o700, exist_ok=True)
            handle, temp = tempfile.mkstemp(dir=self._folder, prefix=".saving-")
            with os.fdopen(handle, "wb") as out:
                out.write(blob)
            os.replace(temp, self._path(slot))
        except OSError:
            if temp:
                self._remove(temp)

    def forget(self, slot):
        self._remove(self._path(slot))

    def keep_only(self, slots):
        try:
            names = os.listdir(self._folder)
        except OSError:
            return
        for name in names:
            match = self._FILE.fullmatch(name)
            if match and int(match.group(1)) not in slots:
                self._remove(os.path.join(self._folder, name))

    @staticmethod
    def _remove(path):
        try:
            os.remove(path)
        except OSError:
            pass


class _Feed:
    def __init__(self, slot, url):
        self.slot = slot
        self.url = url
        self.calendar = None
        self.fetched_at = None
        self.checked_at = None
        self.error = None
        self.refreshing = None
        self.refreshed = threading.Event()

    @property
    def name(self):
        named = getattr(self.calendar, "name", None)
        return named or ("Calendar" if self.slot == 1 else "Calendar %d" % self.slot)


class CalendarSource:
    """Downloads and parses each feed at most once per CACHE_SECONDS. Only a
    feed's first download makes a request wait, since a feed takes seconds to
    fetch, and several first downloads run side by side; later refreshes run
    in the background while the last copy is served, except for a request that
    asks for a `fresh` read, which waits for those too. With a store, the last
    copy outlives a restart, so even the first request after one is served
    from it. A failed refresh keeps that copy and reports the failure next to
    it."""

    def __init__(self, *, read_secret, save_secret, delete_secret, list_names=None,
                 fetch=download, clock=time.time, cache_seconds=CACHE_SECONDS,
                 spawn=_in_background, store=None, is_enabled=lambda: True, encryption_key=lambda: None):
        self._read_secret = read_secret
        self._save_secret = save_secret
        self._delete_secret = delete_secret
        self._list_names = list_names or (lambda: ())
        self._fetch = fetch
        self._clock = clock
        self._cache_seconds = cache_seconds
        self._spawn = spawn
        self._store = SavedCopies(store, encryption_key=encryption_key) if store else None
        self._lock = threading.Lock()
        self._feeds = {}
        self._is_enabled = is_enabled
        self._stopped = False

    def stop(self):
        with self._lock:
            self._stopped = True
            return not any(feed.refreshing for feed in self._feeds.values())

    def _saved(self):
        """(slot, url) for each calendar with an address in the Keychain. The
        first slot is always checked, since it predates the secrets index;
        later slots only when the index names them."""
        slots = {1} | {slot_of(name) for name in self._list_names()}
        saved = []
        for slot in sorted(slot for slot in slots if slot):
            url = self._read_secret(slot_name(slot))
            if url:
                saved.append((slot, url))
        return saved

    def connected(self):
        """Whether any calendar has an address. This asks the Keychain."""
        return bool(self._saved())

    def _refresh(self, slot, url):
        """Downloads outside the lock, so readers keep the current copy."""
        try:
            if self._stopped or not self._is_enabled():
                raise CalendarError('Calendar is disabled')
            text = self._fetch(url)
            calendar, error = calendar_feed.parse(text), None
        except Exception as exc:  # noqa: BLE001 — every failure becomes a message
            calendar, error = None, describe_failure(exc)
        with self._lock:
            feed = self._feeds.get(slot)
            if feed is None or feed.refreshing != url:
                return
            feed.refreshing = None
            feed.refreshed.set()
            if url != feed.url:
                return
            feed.checked_at = self._clock()
            if calendar is not None:
                feed.calendar, feed.fetched_at, feed.error = calendar, feed.checked_at, None
                self._save(slot, url, text, feed.fetched_at)
            elif feed.calendar is not None:
                feed.error = "%s: %s. Showing the copy from earlier." % (feed.name, error)
            else:
                feed.error = "%s: %s." % (feed.name, error)

    def connect(self, url):
        url = normalize_url(url)
        saved = self._saved()
        if any(known == url for _, known in saved):
            raise CalendarError("That calendar is already connected.")
        if len(saved) >= MAX_CALENDARS:
            raise CalendarError("Orc shows at most %d calendars. Disconnect one first." % MAX_CALENDARS)
        used = {slot for slot, _ in saved}
        slot = min(set(range(1, MAX_CALENDARS + 1)) - used)
        try:
            text = self._fetch(url)
            calendar = calendar_feed.parse(text)
        except Exception as exc:  # noqa: BLE001 — every failure becomes a message
            raise CalendarError("Orc could not read that calendar: %s." % describe_failure(exc)) from None
        self._save_secret(slot_name(slot), url)
        feed = _Feed(slot, url)
        feed.calendar = calendar
        feed.fetched_at = feed.checked_at = self._clock()
        with self._lock:
            self._feeds[slot] = feed
            self._save(slot, url, text, feed.fetched_at)
        return slot_name(slot)

    def disconnect(self, calendar_id):
        slot = slot_of(calendar_id)
        if slot is None:
            raise CalendarError("That is not a connected calendar.")
        self._delete_secret(slot_name(slot))
        with self._lock:
            self._feeds.pop(slot, None)
            if self._store:
                self._store.forget(slot)

    def _save(self, slot, url, text, fetched_at):
        if self._store:
            self._store.save(slot, url, text, fetched_at)

    def _restore(self, slot, url):
        """The saved (calendar, fetched at) for this address, parsed outside the lock."""
        copy = self._store.load(slot, url) if self._store else None
        if copy is None:
            return None
        text, fetched_at = copy
        try:
            return calendar_feed.parse(text), min(fetched_at, self._clock())
        except Exception:  # noqa: BLE001 — a damaged copy is downloaded again
            return None

    def events(self, start, end, fresh=False):
        if end <= start:
            raise CalendarError("to must be after from.")
        if end - start > MAX_RANGE:
            raise CalendarError("Ask for at most 63 days at a time.")
        saved = self._saved()
        with self._lock:
            unloaded = [(slot, url) for slot, url in saved
                        if slot not in self._feeds or self._feeds[slot].url != url]
        restored = {slot: self._restore(slot, url) for slot, url in unloaded}
        loads, background, waits = [], [], []
        with self._lock:
            for slot in set(self._feeds) - {slot for slot, _ in saved}:
                del self._feeds[slot]
            if self._store:
                self._store.keep_only({slot for slot, _ in saved})
            for slot, url in saved:
                feed = self._feeds.get(slot)
                if feed is None or feed.url != url:
                    feed = self._feeds[slot] = _Feed(slot, url)
                    if restored.get(slot):
                        feed.calendar, feed.fetched_at = restored[slot]
                        feed.checked_at = feed.fetched_at
                stale = (feed.checked_at is None
                         or self._clock() - feed.checked_at >= self._cache_seconds)
                awaited = feed.checked_at is None or fresh and stale
                if stale and feed.refreshing != url:
                    feed.refreshing, feed.refreshed = url, threading.Event()
                    (loads if awaited else background).append((slot, url))
                elif awaited:
                    waits.append(feed.refreshed)
        for slot, url in background:
            self._spawn(lambda slot=slot, url=url: self._refresh(slot, url))
        helpers = [threading.Thread(target=self._refresh, args=job, name="calendar-load", daemon=True)
                   for job in loads[1:]]
        for helper in helpers:
            helper.start()
        if loads:
            self._refresh(*loads[0])
        for helper in helpers:
            helper.join(FETCH_TIMEOUT + 5)
        for refreshed in waits:
            refreshed.wait(FETCH_TIMEOUT + 5)
        if not saved:
            return {"connected": False, "events": []}
        calendars, events = [], []
        with self._lock:
            feeds = [self._feeds[slot] for slot, _ in saved if slot in self._feeds]
            for feed in feeds:
                calendar_id = slot_name(feed.slot)
                calendars.append({"id": calendar_id, "slot": feed.slot, "name": feed.name,
                                  "fetchedAt": _iso(feed.fetched_at), "error": feed.error})
                if feed.calendar is None:
                    continue
                for event in calendar_feed.events_between(feed.calendar, start, end):
                    events.append(dict(event, id="%d:%s" % (feed.slot, event["id"]),
                                       calendarId=calendar_id))
        events.sort(key=lambda item: (not item["allDay"], item["start"], item["title"], item["id"]))
        return {"connected": True, "calendars": calendars, "events": events}

    def meeting_window(self):
        """(from, to) that Quiet during meetings asks about: the day ahead of the last step."""
        start = datetime.fromtimestamp(self._clock() // MEETINGS_STEP * MEETINGS_STEP, timezone.utc)
        return start, start + MEETINGS_AHEAD

    def now(self):
        """This source's clock as an aware UTC time."""
        return datetime.fromtimestamp(self._clock(), timezone.utc)


# ---------- Today's meetings, for the Vaults page ----------

# Matches calendar/frontend.js: the start of an invite is enough to prep with.
PREP_DESCRIPTION_CHARS = 4000
# The chat a run opens on, core.js's CHAT_KEY.
CHAT_KEY = "__chat__"
DAY_FROM, DAY_TO = 9, 18
ONE_TO_ONE_AHEAD = timedelta(days=7)
_RUN_STAMP = re.compile(r"-(\d{8})-(\d{4,6})(?:-(\d+))?$")
_RULE_LINE = re.compile(r"^[\s\-_=~*·•─━—–]*$")
_CONTROL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_HIDDEN = re.compile("[\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]")
_ZONE_NAME = re.compile(r"[A-Za-z][A-Za-z0-9_+\-/]{0,63}\Z")
_ONE_TO_ONE_TITLE = re.compile(r"1:1|1-1|one-to-one", re.IGNORECASE)
_WITH = re.compile(r"\bwith\s+(.+)$", re.IGNORECASE)
_PLACES = ((re.compile(r"(^|\.)zoom\.us$"), "Zoom"), (re.compile(r"(^|\.)meet\.google\.com$"), "Meet"))


def local_day(now, zone=None):
    """(from, to) in UTC for the whole local day ``now`` falls in, midnight
    to midnight. ``zone`` None means this Mac's own time zone."""
    day = now.astimezone(zone).date()
    after = day + timedelta(days=1)
    if zone is None:
        return (datetime(day.year, day.month, day.day).astimezone().astimezone(timezone.utc),
                datetime(after.year, after.month, after.day).astimezone().astimezone(timezone.utc))
    return (datetime(day.year, day.month, day.day, tzinfo=zone).astimezone(timezone.utc),
            datetime(after.year, after.month, after.day, tzinfo=zone).astimezone(timezone.utc))


def local_zone_name(zone=None):
    """The IANA name of ``zone`` (or this Mac's zone), such as Europe/London,
    or "" when it has none."""
    name = getattr(zone, "key", None)
    if name is None and zone is None:
        name = os.environ.get("TZ", "").lstrip(":")
        if not _ZONE_NAME.fullmatch(name or ""):
            real = os.path.realpath("/etc/localtime")
            name = real.split("zoneinfo/", 1)[1] if "zoneinfo/" in real else ""
    return name if isinstance(name, str) and _ZONE_NAME.fullmatch(name) else ""


def js_instant(value):
    """A feed time as JavaScript's Date.toISOString() writes it, milliseconds
    and Z included, so keys built here match the calendar view's."""
    return parse_instant(value).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def prep_key(event):
    """The key the calendar view gives a meeting's prep run (its sourceRef):
    the iCal UID, or the event id, then the start."""
    return ("%s|%s" % (event.get("uid") or event["id"], js_instant(event["start"])))[:512]


def run_order(run_id):
    """A run id's start stamp as text that sorts in time order, or ""."""
    match = _RUN_STAMP.search(run_id or "")
    if not match:
        return ""
    return match.group(1) + match.group(2).ljust(6, "0") + (match.group(3) or "0").rjust(4, "0")


def tidy_description(text):
    """The description without the rule lines invites wrap around it."""
    lines = (text or "").replace("\r\n", "\n").replace("\r", "\n").split("\n")
    while lines and _RULE_LINE.match(lines[0]):
        lines.pop(0)
    while lines and _RULE_LINE.match(lines[-1]):
        lines.pop()
    return "\n".join(lines)


def _clean(value, limit):
    return _CONTROL.sub(" ", str(value or ""))[:limit]


def _web(url):
    if not isinstance(url, str):
        return ""
    try:
        parts = urlsplit(url)
    except ValueError:
        return ""
    return url if parts.scheme.lower() in ("http", "https") and parts.hostname else ""


def meeting_prep(event, calendar_name=None, zone_name=""):
    """What Prep hands to window.orcComposeMeeting, field for field as the
    calendar view's meetingPrep() builds it."""
    url = _web(event.get("url"))
    fields = {
        "key": prep_key(event), "title": _clean(event.get("title") or "(No title)", 300),
        "start": js_instant(event["start"]), "end": js_instant(event["end"]),
        "organizer": _clean(event.get("organizer"), 300), "location": _clean(event.get("location"), 500),
        "calendar": _clean(calendar_name, 200),
        "description": _clean(tidy_description(event.get("description")), PREP_DESCRIPTION_CHARS),
        "url": url if len(url) <= 2000 else "",
        "timeZone": zone_name if _ZONE_NAME.fullmatch(zone_name or "") else "",
    }
    meeting = {key: value for key, value in fields.items() if value != ""}
    meeting["allDay"] = bool(event.get("allDay"))
    attendees = event.get("attendees")
    if isinstance(attendees, int) and not isinstance(attendees, bool) and attendees >= 0:
        meeting["attendees"] = attendees
    return meeting


def prep_runs(runs):
    """{prep key: latest run} among calendar prep runs. ``runs`` is what
    the server's run_metas() returns: [{"id", "meta"}]."""
    latest = {}
    for run in runs or []:
        meta = run.get("meta") if isinstance(run, dict) else None
        if not isinstance(meta, dict) or meta.get("source") != "calendar" or not isinstance(meta.get("sourceRef"), str):
            continue
        key, known = meta["sourceRef"], latest.get(meta["sourceRef"])
        if known is None or run_order(run.get("id")) > run_order(known.get("id")):
            latest[key] = run
    return latest


def prep_state(event, latest, calendar_name=None, zone_name=""):
    """Where a meeting's flashcard stands: idle (with what Prep sends),
    working, or ready, as the calendar view decides it."""
    run = latest.get(prep_key(event))
    meta = (run.get("meta") or {}) if run else {}
    if run and meta.get("outcome") == "question":
        return {"state": "ready", "runId": run["id"]}
    if run and meta.get("status") not in ("cancelled", "escalated"):
        return {"state": "working", "runId": run["id"]}
    return {"state": "idle", "compose": meeting_prep(event, calendar_name, zone_name)}


def prep_action(state):
    """The row's button for a prep state."""
    if state["state"] == "ready":
        return {"label": "Open card", "href": "#%s/%s" % (quote(state["runId"], safe="-_.!~*'()"), CHAT_KEY),
                "primary": True}
    if state["state"] == "working":
        return {"busy": "Prepping"}
    return {"label": "Prep", "compose": state["compose"]}


def _fit(text, limit):
    text = " ".join(_HIDDEN.sub("", str(text or "")).split())
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "…"


def _minutes_text(minutes):
    hours, rest = divmod(max(0, minutes), 60)
    return ("%d h%s" % (hours, " %d min" % rest if rest else "")) if hours else "%d min" % rest


def _minutes(delta):
    return int(-(-delta.total_seconds() // 60))


def _place(event):
    location = (event.get("location") or "").strip()
    for text in (event.get("join"), location):
        host = ""
        if isinstance(text, str) and text.lower().startswith(("http://", "https://")):
            try:
                host = (urlsplit(text).hostname or "").lower()
            except ValueError:
                host = ""
        for pattern, name in _PLACES:
            if host and pattern.search(host):
                return name
    return "" if location.lower().startswith(("http://", "https://")) else location


def _guests(event):
    names = []
    for guest in event.get("guests") or []:
        name = guest if isinstance(guest, str) else (guest.get("name") or guest.get("email")) if isinstance(guest, dict) else None
        if isinstance(name, str) and name.strip():
            names.append(name.strip())
    return names


def face(name):
    """A guest's initial and a hue that stays the same for the same name."""
    initial = next((char for char in name if char.isalnum()), "?").upper()
    return {"initial": initial, "hue": zlib.crc32(name.lower().encode()) % 360}


def _hour(moment, day_start):
    return round(min(24.0, max(0.0, (moment - day_start).total_seconds() / 3600)), 3)


def today_widget(found, now, zone=None, runs=(), zone_name=""):
    """The Vaults page's "Today's meetings" widget, in the shape
    vault_board.clean_offered checks. ``found`` is events() over today's
    local day; ``now`` an aware time; ``runs`` run_metas()'s answer."""
    names = {calendar["id"]: calendar.get("name") for calendar in found.get("calendars", [])}
    day_start, day_end = local_day(now, zone)
    today = []
    for event in found.get("events", []):
        if not is_meeting(event):
            continue
        start, end = parse_instant(event["start"]), parse_instant(event["end"])
        if end > day_start and start < day_end:
            today.append((start, end, event))
    today.sort(key=lambda item: (item[0], item[1], item[2]["id"]))
    latest = prep_runs(runs)
    done = [item for item in today if item[1] <= now]
    left = [item for item in today if item[1] > now]

    first = min([DAY_FROM] + [int(_hour(start, day_start)) for start, _, _ in today])
    last = max([DAY_TO] + [int(-(-_hour(end, day_start) // 1)) for _, end, _ in today])
    step = max(3, -(-(last - first) // 7))
    blocks = [{"from": _hour(start, day_start), "to": _hour(end, day_start),
               "tone": "past" if end <= now else "next" if left and event is left[0][2] else "left"}
              for start, end, event in today]
    day = {"from": first, "to": last, "now": _hour(now, day_start), "blocks": blocks[:24],
           "hours": ["%02d" % hour for hour in range(first, last + 1, step)]}

    def when(start):
        return start.astimezone(zone).strftime("%H:%M")

    rows = []
    for index, (start, end, event) in enumerate(left[:8]):
        state = prep_state(event, latest, names.get(event.get("calendarId")), zone_name)
        meta = [_minutes_text(_minutes(end - start))]
        if _place(event):
            meta.append(_place(event))
        if state["state"] == "ready":
            meta.append("card ready")
        guests = _guests(event)
        row = {"time": when(start), "title": _fit(event.get("title") or "(No title)", 120),
               "meta": _fit(" · ".join(meta), 160), "action": prep_action(state)}
        if guests:
            row["faces"] = [face(name) for name in guests[:3]]
        if len(guests) > 3:
            row["more"] = "+%d" % min(len(guests) - 3, 9999)
        if index == 0:
            row["next"] = True
        rows.append(row)
    groups = [{"title": None, "rows": rows}] if rows else []
    if done:
        groups.append({"title": "Earlier today", "done": True, "rows": [
            {"time": when(start), "title": _fit(event.get("title") or "(No title)", 120),
             "meta": _minutes_text(_minutes(end - start))} for start, end, event in done[-8:]]})

    if left:
        start, _, event = left[0]
        soon = "now" if start <= now else "in " + _minutes_text(_minutes(start - now))
        lead = {"text": _fit(event.get("title") or "(No title)", 80), "soon": soon,
                "meta": "%d left today" % len(left)}
    else:
        lead = {"text": "No more meetings today"}
    widget = {"id": "today", "name": "Today’s meetings", "about": "The meetings left today, each with Prep",
              "icon": "calendar", "size": "2x2", "lead": lead, "day": day, "groups": groups,
              "link": {"label": "Open calendar", "href": "#calendar"}}
    if not today:
        widget["empty"] = "Nothing on your calendar today"
    return widget


def is_one_to_one(event):
    """A meeting of two people: exactly two attendees, or 1:1 in its title."""
    return event.get("attendees") == 2 or bool(_ONE_TO_ONE_TITLE.search(event.get("title") or ""))


def _other_person(event, me=None):
    me = (me or "").strip().lower()
    for name in _guests(event):
        if name.lower() != me:
            return name
    match = _WITH.search(event.get("title") or "")
    if match and match.group(1).strip():
        return match.group(1).strip()
    organizer = (event.get("organizer") or "").strip()
    return organizer if organizer and organizer.lower() != me else None


def next_one_to_one(found, now, runs=(), zone_name=""):
    """The next 1:1 not yet over among ``found``'s events, or None."""
    names = {calendar["id"]: calendar.get("name") for calendar in found.get("calendars", [])}
    candidates = sorted((event for event in found.get("events", [])
                         if is_meeting(event) and parse_instant(event["end"]) > now and is_one_to_one(event)),
                        key=lambda event: (parse_instant(event["start"]), event["id"]))
    if not candidates:
        return None
    event = candidates[0]
    calendar = names.get(event.get("calendarId"))
    return {"title": event.get("title") or "(No title)", "start": js_instant(event["start"]),
            "end": js_instant(event["end"]), "with": _other_person(event, calendar),
            "prep": prep_state(event, prep_runs(runs), calendar, zone_name)}
