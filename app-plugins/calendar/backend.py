"""Calendar routes exist only while the application plugin is enabled.

Calendars are read from iCal addresses only, and Orc never changes them.
Connecting one happens only in Orc on this Mac. Paired devices read the
meetings.
"""
import json
import subprocess
from urllib.parse import parse_qs, urlsplit

import keychain_secrets
import windows_host
from . import calendar_source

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
            store=self.config / 'calendar-cache', is_enabled=context['is_enabled'])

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
            handler.json_error(503, 'The Keychain is unavailable.', True)
            return True
        handler._respond(200, json.dumps(payload).encode(), 'application/json', {'Cache-Control': 'no-store'})
        return True

    def read(self, handler):
        query = parse_qs(urlsplit(handler.path).query)
        start = calendar_source.parse_instant((query.get('from') or [''])[0])
        end = calendar_source.parse_instant((query.get('to') or [''])[0])
        payload = self.source.events(start, end)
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
        if not self.context['is_enabled']() or not self.context.get('allow_network', False):
            return None
        start, end = self.source.meeting_window()
        found = self.source.events(start, end)
        if not found['connected']:
            return None
        names = {calendar['id']: calendar['name'] for calendar in found.get('calendars', [])}
        return calendar_source.upcoming(found['events'], names)

    def post(self, handler, path, data):
        if path.endswith('/connect'):
            return {'ok': True, 'id': self.source.connect(data.get('url'))}
        if path.endswith('/disconnect'):
            self.source.disconnect(data.get('id'))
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
        return self.source.stop()


def activate(context):
    forget_google(context)
    return Service(context)
