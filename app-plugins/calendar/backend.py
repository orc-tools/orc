"""Calendar routes exist only while the application plugin is enabled.

Calendars are read from iCal addresses only, and Orc never changes them.
Connecting one happens only in Orc on this Mac. Paired devices read the
meetings.
"""
import json
import subprocess
import time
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
# How long the Vaults page reuses a calendar read.
BOARD_READ_SECONDS = 30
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
        # What the Vaults page last read, by window: its list is asked every
        # few seconds during a build, and each read asks the Keychain.
        self._board_reads = {}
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
            saved = self.source._saved()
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
            self._board_reads.clear()

        return connect_files.sync_json_doc(
            client, 'feeds.json',
            read_local=read_local,
            write_local=write_local,
            merge_fn=_merge_slots,
            state=state,
        )

    def save(self, name, value):
        self._board_reads.clear()
        keychain_secrets.save(name, value)
        keychain_secrets.remember(self.config, name)

    def delete(self, name):
        self._board_reads.clear()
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

    # --- the Vaults page ----------------------------------------------------

    # None reads "today" in this Mac's own time zone; a test sets a ZoneInfo.
    zone = None

    def _readable(self):
        return self.context['is_enabled']() and self.context.get('allow_network', False)

    def _runs(self):
        """Every run's stored meta, [{"id", "meta"}], to find prep runs in."""
        run_metas = self.context.get('run_metas')
        return run_metas() if run_metas else []

    def _found(self, start, end):
        """The calendars' events from ``start`` to ``end``, read at most once
        every BOARD_READ_SECONDS, or None while no calendar can be read."""
        now = time.monotonic()
        kept = self._board_reads.get((start, end))
        if kept and now - kept[0] < BOARD_READ_SECONDS:
            return kept[1]
        found = self._read(start, end)
        self._board_reads = {(start, end): (now, found), **{key: value for key, value in self._board_reads.items()
                                                            if now - value[0] < BOARD_READ_SECONDS}}
        return found

    def _read(self, start, end):
        try:
            found = self.source.events(start, end)
        except (calendar_source.CalendarError, keychain_secrets.SecretError, OSError, subprocess.SubprocessError):
            return None
        return found if found['connected'] else None

    def vault_widgets(self):
        """What Calendar offers the Vaults page: Today's meetings, with a
        Prep button on each one left. Nothing while no calendar can be read."""
        if not self._readable():
            return []
        now = self.source.now()
        found = self._found(*calendar_source.local_day(now, self.zone))
        if found is None:
            return []
        return [calendar_source.today_widget(found, now, self.zone, self._runs(),
                                             calendar_source.local_zone_name(self.zone))]

    def next_one_to_one(self):
        """The next 1:1 from today through the week ahead, with where its
        flashcard stands, for the Vaults page's 1:1 prep. None while no
        calendar can be read, or when there is no 1:1 coming."""
        if not self._readable():
            return None
        now = self.source.now()
        start = calendar_source.local_day(now, self.zone)[0]
        found = self._found(start, start + calendar_source.ONE_TO_ONE_AHEAD)
        if found is None:
            return None
        return calendar_source.next_one_to_one(found, now, self._runs(), calendar_source.local_zone_name(self.zone))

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
