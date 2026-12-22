"""Adds an ElevenLabs row to Subscription usage through the backend
``usage(refresh)`` hook."""
import time

from . import access, credits


class Service:
    def __init__(self, context):
        self.owner = context.get('codex_session_owner', lambda: None)
        self.read_secret = context['read_secret'] if context['allow_network'] else None

    def handle(self, handler, method, path):
        return False

    def usage(self, refresh):
        if not self.read_secret:
            return []
        row = credits.read(self.read_secret, refresh)
        verified = access.verified_at(self.owner(), time.time())
        if not row and not verified:
            return []
        if not row:
            row = {'provider': 'elevenlabs', 'label': 'ElevenLabs', 'windows': [],
                   'status': 'unavailable', 'creditAction': 'connect',
                   'message': 'Connect an API key to see credits.'}
        return [{**row, 'mcpVerifiedAt': verified, 'creditSetup': {
            'secret': credits.SECRET, 'url': 'https://elevenlabs.io/app/developers/api-keys',
            'permission': 'User read'}}]

    def deactivate(self):
        return True


def activate(context):
    return Service(context)
