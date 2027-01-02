"""Calendar routes exist only while the application plugin is enabled.

Calendars are read from iCal addresses only, and Orc never changes them.
Connecting one happens only in Orc on this Mac. Paired devices read the
meetings.
"""
import json
import subprocess
from urllib.parse import parse_qs, urlsplit

import connect_files
import keychain_secrets
import windows_host
from . import calendar_source


def _merge_slots(base, local, remote):
    base_s = (base or {}).get('slots') or {}
    local_s = (local or {}).get('slots') or {}
    remote_s = (remote or {}).get('slots') or {}
    merged = {}
    for slot in sorted({*local_s, *remote_s}, key=lambda s: int(s)):
        lv, rv, bv = local_s.get(slot), remote_s.get(slot), base_s.get(slot)
        if lv == rv:
            val = lv
        elif lv == bv:
            val = rv
        elif rv == bv:
            val = lv
        else:
            val = lv or rv
        if val:
            merged[slot] = val
    return {'slots': merged}

MEETINGS = '/api/calendar/meetings'
POSTS = frozenset(('/api/calendar/connect', '/api/calendar/disconnect', '/api/calendar/open-both'))
# What Google sign-in left behind before Calendar became read-only: a refresh
# token per account slot, the person's own sign-in app's secret, and config.json's
# calendar.google section.
OLD_GOOGLE_SECRETS = tuple('ORC_CALENDAR_GOOGLE_REFRESH_%d' % slot for slot in range(1, 6)) + (
    'ORC_CALENDAR_GOOGLE_CLIENT_SECRET',)


def forget_google(context):
    """Remove a past Google sign-in from the Keychain and config.json, once.

    config.json's calendar.google marks that one happened; the section goes
    last, so an unavailable Keychain leaves it for the next start to retry.
    """
    read, update = context.get('read_config'), context.get('update_config')
    if not (read and update):
        return False
    config = read()[0]
    section = config.get('calendar') if isinstance(config, dict) else None
    if not (isinstance(section, dict) and 'google' in section):
        return False
    delete = context.get('delete_secret', keychain_secrets.delete)
    try:
        for name in OLD_GOOGLE_SECRETS:
            delete(name)
    except (keychain_secrets.SecretError, OSError, subprocess.SubprocessError):
        return False

    def change(config):
        calendar = dict(config['calendar']) if isinstance(config.get('calendar'), dict) else {}
        calendar.pop('google', None)
        if calendar:
            config['calendar'] = calendar
        else:
            config.pop('calendar', None)
        return config
    update(change)
    return True


class Service:
    def __init__(self, context):
        self.context = context
        self.config = context['home'] / '.orc'
        self.source = calendar_source.CalendarSource(
            read_secret=context.get('read_secret', keychain_secrets.read),
            save_secret=self.save, delete_secret=self.delete,
            list_names=lambda: [entry['name'] for entry in keychain_secrets.saved(self.config)],
            store=self.config / 'calendar-cache', is_enabled=context['is_enabled'],
            encryption_key=self._encryption_key)
        pf = self._plugin_files()
        if pf is not None:
            pf.register('calendar', self)

    def _encryption_key(self):
        getter = self.context.get('encryption_key')
        return getter() if callable(getter) else None

    def _plugin_files(self):
        getter = self.context.get('plugin_files')
        return getter() if callable(getter) else None

    def _notify_sync(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.notify_changed('calendar')

    def sync(self, client, state, _base_dir):
        def read_local():
            # The settings reader tolerates a broken index by returning no
            # names. Sync must never interpret that fallback as removed feeds.
            try:
                index = json.loads((self.config / keychain_secrets.INDEX_FILE).read_bytes())
            except FileNotFoundError:
                if (state.get("base") or {}).get("slots"):
                    raise
                saved = self.source._saved()
            else:
                entries = index.get("secrets") if isinstance(index, dict) else None
                if not isinstance(entries, list) or not all(
                        isinstance(e, dict) and isinstance(e.get("name"), str) for e in entries):
                    raise ValueError("Cannot read the calendar secrets index.")
                indexed = {calendar_source.slot_of(e["name"]) for e in entries} - {None}
                saved = []
                for slot in indexed | {1}:
                    url = self.source._read_secret(calendar_source.slot_name(slot))
                    if url:
                        saved.append((slot, url))
                    elif slot in indexed:
                        raise ValueError("Cannot read an indexed calendar feed.")
            if not saved:
                return {'slots': {}} if state.get('revision') else None
            return {'slots': {str(slot): url for slot, url in saved}}

        def write_local(doc):
            slots = (doc or {}).get('slots') or {}
            wanted = {}
            for raw_slot, url in slots.items():
                try:
                    slot = int(raw_slot)
                except (TypeError, ValueError):
                    continue
                if 1 <= slot <= calendar_source.MAX_CALENDARS and isinstance(url, str) and url.strip():
                    wanted[slot] = calendar_source.normalize_url(url)
            current = dict(self.source._saved())
            for slot, url in wanted.items():
                if current.get(slot) != url:
                    self.save(calendar_source.slot_name(slot), url)
            for slot in set(current) - set(wanted):
                self.delete(calendar_source.slot_name(slot))

        return connect_files.sync_json_doc(
            client, 'feeds.json',
            read_local=read_local,
            write_local=write_local,
            merge_fn=_merge_slots,
            state=state,
        )

    def save(self, name, value):
        keychain_secrets.save(name, value)
        keychain_secrets.remember(self.config, name)

    def delete(self, name):
        keychain_secrets.delete(name)
        keychain_secrets.forget(self.config, name)

    # --- routes -------------------------------------------------------------

    def handle(self, handler, method, path):
        if not ((method == 'GET' and path in ('/api/calendar', MEETINGS)) or (method == 'POST' and path in POSTS)):
            return False
        if not self.context['is_enabled']():
            handler.json_error(404, 'Calendar is disabled.', False)
            return True
        if not self.context.get('allow_network', False):
            handler.json_error(403, 'Calendar connections are unavailable in this preview.', False)
            return True
        if method == 'POST' and not handler._secret_entry_allowed():
            return True
        try:
            if path == MEETINGS:
                payload = self.meetings()
            elif method == 'GET':
                payload = self.read(handler)
            else:
                data = handler.read_json_object(32 * 1024)
                if data is None:
                    raise calendar_source.CalendarError('Expected an object.')
                payload = self.post(handler, path, data)
                if payload is None:
                    return True
        except calendar_source.CalendarError as error:
            handler.json_error(400, str(error), False)
            return True
        except (keychain_secrets.SecretError, OSError, subprocess.SubprocessError):
            handler.json_error(503, f'The {keychain_secrets.STORE} is unavailable.', True)
            return True
        handler._respond(200, json.dumps(payload).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True

    def read(self, handler):
        query = parse_qs(urlsplit(handler.path).query)
        start = calendar_source.parse_instant((query.get('from') or [''])[0])
        end = calendar_source.parse_instant((query.get('to') or [''])[0])
        payload = self.source.events(start, end)
        for event in payload['events']:
            # The view says how many were invited, not who.
            event.pop('guests', None)
        local = handler._secret_entry_local()
        payload['canConnect'] = local
        payload['granola'] = local and calendar_source.granola_installed()
        return payload

    def meetings(self):
        """The day's meetings on every calendar shown."""
        start, end = self.source.meeting_window()
        found = self.source.events(start, end)
        return {'connected': found['connected'], 'meetings': calendar_source.meetings(found['events'])}

    def upcoming(self):
        """The day's meetings with their titles, guests and descriptions, for
        Orc's own use on this Mac, such as a vault page that preps for them.
        None while no calendar can be read here. No route serves this."""
        return self._detailed(*self.source.meeting_window())

    def today(self):
        """The same for all of today, midnight to midnight, for an automation
        that writes about it. It waits for a calendar's newest copy, and
        raises why when one can't be read at all: its meetings would be missing."""
        return self._detailed(*calendar_source.local_day(self.source.now(), self.zone), fresh=True)

    def whole_days(self):
        """Today's entries that last all day, such as a turn on a rota, which
        `today` leaves out. The same newest copy, and the same error without one."""
        now = self.source.now()
        found = self._events(*calendar_source.local_day(now, self.zone), fresh=True)
        # These are dates with no time zone, and the day an entry ends on is not one of its own.
        day = now.astimezone(self.zone).date().isoformat()
        return found and [event for event in found[0] if event['allDay'] and event['start'] <= day < event['end']]

    def _detailed(self, start, end, fresh=False):
        found = self._events(start, end, fresh)
        return found and calendar_source.upcoming(*found)

    def _events(self, start, end, fresh=False):
        """(events, each calendar's name), or None while no calendar can be read."""
        if not self._readable():
            return None
        found = self.source.events(start, end, fresh=fresh)
        if not found['connected']:
            return None
        names = {}
        for calendar in found['calendars']:
            if fresh and not calendar['fetchedAt']:
                raise calendar_source.CalendarError(calendar['error'])
            names[calendar['id']] = calendar['name']
        return found['events'], names

    def connected(self):
        """Whether an automation could read a calendar. This asks the Keychain, so not on every poll."""
        return self._readable() and self.source.connected()

    # None reads "today" in this Mac's own time zone; a test sets a ZoneInfo.
    zone = None

    def _readable(self):
        return self.context['is_enabled']() and self.context.get('allow_network', False)

    def post(self, handler, path, data):
        if path.endswith('/connect'):
            result = {'ok': True, 'id': self.source.connect(data.get('url'))}
            self._notify_sync()
            return result
        if path.endswith('/disconnect'):
            self.source.disconnect(data.get('id'))
            self._notify_sync()
            return {'ok': True}
        for link in calendar_source.meeting_links(data):
            if not self.open(link):
                handler.json_error(500, 'Could not open the meeting. Try its Join link.', False)
                return None
        return {'ok': True}

    @staticmethod
    def open(link):
        try:
            opened = windows_host.open_link(link)
        except (OSError, subprocess.SubprocessError):
            return False
        return not opened.returncode

    def deactivate(self):
        pf = self._plugin_files()
        if pf is not None:
            pf.unregister('calendar')
        return self.source.stop()


def activate(context):
    forget_google(context)
    return Service(context)
