from contextlib import contextmanager
import base64
import binascii
import hashlib
import hmac
import html
from ipaddress import ip_address
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import stat
import time
import zlib
from urllib.parse import parse_qs, parse_qsl, quote, unquote_plus, urlencode, urlsplit

from mcp.server.auth.handlers.authorize import AuthorizationHandler
from mcp.server.auth.handlers.metadata import MetadataHandler
from mcp.server.auth.handlers.token import TokenHandler
from mcp.server.auth.handlers.revoke import RevocationHandler
from mcp.server.auth.middleware.client_auth import AuthenticationError, ClientAuthenticator
from mcp.server.auth.routes import build_metadata, cors_middleware, create_auth_routes
from mcp.server.auth.settings import ClientRegistrationOptions, RevocationOptions
from mcp.server.transport_security import RequestBodyLimitMiddleware, DEFAULT_MAX_REQUEST_BODY_SIZE
from mcp.server.auth.provider import (
    AccessToken, AuthorizationCode, AuthorizationParams, AuthorizeError,
    RefreshToken, RegistrationError, TokenError, construct_redirect_uri,
)
from mcp.shared.auth import InvalidRedirectUriError, OAuthClientInformationFull, OAuthToken
from pydantic import AnyHttpUrl
from starlette.middleware.cors import CORSMiddleware
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse
from starlette.routing import Route, request_response


SCOPES = ['orc:read', 'orc:write', 'orc:deliver', 'orc:admin']
PENDING_TTL = 300
INVALID_REQUEST = 'Consent request is invalid or expired.'
EXPIRED_REQUEST = 'This connection request has expired or was already used. Start connecting again from your app.'
WRONG_OWNER_CODE = 'That owner code did not work. It may be mistyped, already used, or expired. Get a new code and try again.'
CODE_TTL = 60
ACCESS_TTL = 900
REFRESH_TTL = 90 * 24 * 60 * 60
REFRESH_RETRY_TTL = 30
# Network access exposes authorize to connected clients; cap pending requests.
MAX_PENDING = 100
CLIENT_PREFIX = 'oc1.'
SECURITY_HEADERS = {
    'Cache-Control': 'no-store',
    'Pragma': 'no-cache',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
}
SCOPE_LABELS = {
    'orc:read': 'Read runs, conversations and project information',
    'orc:write': 'Start runs, send messages and manage work',
    'orc:deliver': 'Perform delivery actions with current run authority',
    'orc:admin': 'Change settings and run project commands',
}
CONSENT_STYLE = '''
:root {
  color-scheme: light dark;
  --bg: #e3e5e4; --panel: #eceeec; --border: #a8b0aa;
  --text: #38423c; --heading: #202722; --muted: #6e7971;
  --accent: #2d6983; --accent-soft: #cbd1cc; --chip: #cbd1cc; --code: #d4d8d5;
  --green: #53743a; --yellow: #8a6a2f; --red: #b83f50;
  --purple: #76518f; --cyan: #256f72; --orange: #9a5a25;
  --muted-strong: color-mix(in srgb, var(--muted) 45%, var(--heading));
  --control-border: color-mix(in srgb, var(--border) 65%, var(--heading));
  --green-text: color-mix(in srgb, var(--green) 70%, var(--heading));
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #1a1c20; --panel: #16181b; --border: #3b4540;
    --text: #c7cfca; --heading: #e0e5e2; --muted: #707a73;
    --accent: #78a9c2; --accent-soft: #29312c; --chip: #29312c; --code: #1f2422;
    --green: #9dc76b; --yellow: #d5b05c; --red: #e87878;
    --purple: #b497d6; --cyan: #77b8b1; --orange: #e69257;
    --green-text: var(--green);
  }
}
@property --beam-angle { syntax: "<angle>"; inherits: false; initial-value: 24deg; }
* { box-sizing: border-box; }
body {
  margin: 0; min-height: 100vh; padding: 48px 20px; isolation: isolate;
  font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: var(--text);
  background: radial-gradient(ellipse 90% 55% at 50% -12%, color-mix(in srgb, var(--green) 24%, transparent), transparent 70%) var(--bg);
}
.fireflies, .mist { position: fixed; inset: 0; z-index: -1; overflow: hidden; pointer-events: none; }
.fireflies::before, .fireflies::after { content: ""; position: absolute; inset: 0; opacity: .8; }
.fireflies::before {
  filter: drop-shadow(0 0 5px color-mix(in srgb, var(--yellow) 65%, transparent));
  background:
    radial-gradient(circle 3px at 8% 70%, var(--yellow), transparent 70%),
    radial-gradient(circle 2.5px at 14% 32%, var(--green), transparent 70%),
    radial-gradient(circle 3px at 88% 62%, var(--yellow), transparent 70%),
    radial-gradient(circle 2.5px at 93% 28%, var(--green), transparent 70%),
    radial-gradient(circle 2.5px at 22% 90%, var(--yellow), transparent 70%);
}
.fireflies::after {
  filter: drop-shadow(0 0 4px color-mix(in srgb, var(--green) 60%, transparent));
  background:
    radial-gradient(circle 2px at 5% 48%, var(--green), transparent 70%),
    radial-gradient(circle 2.5px at 80% 84%, var(--yellow), transparent 70%),
    radial-gradient(circle 2px at 96% 46%, var(--green), transparent 70%),
    radial-gradient(circle 2.5px at 12% 12%, var(--yellow), transparent 70%);
}
.mist::before {
  content: ""; position: absolute; left: -20%; bottom: -10px; width: 140%; height: 110px;
  filter: blur(22px); opacity: .18;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--green) 45%, transparent), transparent);
}
main {
  max-width: 620px; margin: 0 auto; padding: 32px;
  border: 1px solid var(--border); border-radius: 20px; background: var(--panel);
  box-shadow: 0 30px 60px -36px color-mix(in srgb, var(--green) 60%, transparent);
}
.crest { display: flex; align-items: center; gap: 14px; margin-bottom: 24px; }
.mark { flex: none; border-radius: 13px; filter: drop-shadow(0 8px 14px color-mix(in srgb, var(--green) 35%, transparent)); }
.wordmark { margin: 0; color: var(--heading); font: 700 26px/1 ui-monospace, SFMono-Regular, Menlo, monospace; }
.wordmark span { color: var(--green-text); }
.tag, .eyebrow { margin: 6px 0 0; color: var(--muted-strong); font-size: 12px; font-weight: 650; letter-spacing: .08em; text-transform: uppercase; }
h1 { margin: 0 0 8px; color: var(--heading); font-size: 30px; line-height: 1.15; letter-spacing: -.02em; }
h2 { margin: 28px 0 10px; color: var(--heading); font-size: 16px; }
p { margin: 8px 0; }
.lede { margin: 0; font-size: 17px; }
.visitor { margin-top: 22px; padding: 18px; border: 1px solid var(--border); border-radius: 14px; background: var(--bg); }
.visitor .eyebrow { margin: 0; }
.client { margin: 2px 0 4px; color: var(--heading); font-size: 21px; font-weight: 650; overflow-wrap: anywhere; }
.muted { color: var(--muted-strong); font-size: 14px; }
.error { color: var(--red); font-weight: 650; }
dl { margin: 14px 0 0; padding-top: 12px; border-top: 1px dashed var(--border); font-size: 13px; }
dt { margin-top: 10px; color: var(--muted-strong); } dt:first-child { margin-top: 0; }
dd { margin: 2px 0 0; overflow-wrap: anywhere; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .9em; }
dd code { color: var(--heading); }
ul { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
li {
  --tone: var(--green); position: relative; padding: 10px 14px 10px 36px; color: var(--heading);
  border: 1px solid color-mix(in srgb, var(--tone) 40%, transparent); border-radius: 12px;
  background: color-mix(in srgb, var(--tone) 12%, transparent);
}
li::before { content: ""; position: absolute; top: 18px; left: 15px; width: 10px; height: 10px; border-radius: 50%; background: var(--tone); }
li code { display: block; color: var(--muted-strong); }
.scope-read { --tone: var(--cyan); } .scope-deliver { --tone: var(--purple); } .scope-admin { --tone: var(--orange); }
label { display: block; margin: 28px 0 8px; color: var(--heading); font-weight: 650; }
.beam { position: relative; border: 1px solid var(--control-border); border-radius: 12px; background: var(--bg); }
.beam::before {
  content: ""; position: absolute; inset: -1px; padding: 2px; border-radius: inherit; pointer-events: none;
  background: conic-gradient(from var(--beam-angle), transparent 0 58%,
    color-mix(in srgb, var(--green) 32%, transparent) 66%, var(--green) 73%,
    color-mix(in srgb, var(--yellow) 76%, var(--green)) 78%,
    color-mix(in srgb, var(--green) 34%, transparent) 85%, transparent 92% 100%);
  -webkit-mask: linear-gradient(var(--heading) 0 0) content-box, linear-gradient(var(--heading) 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(var(--heading) 0 0) content-box, linear-gradient(var(--heading) 0 0);
  mask-composite: exclude;
}
input[type=password] {
  display: block; width: 100%; padding: 13px 14px; border: 0; border-radius: inherit; background: transparent;
  color: var(--heading); font: 600 18px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .2em;
}
input[type=password]:focus-visible { outline: none; }
.beam:focus-within { outline: 3px solid var(--green); outline-offset: 3px; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 26px; }
button {
  min-height: 44px; padding: 10px 20px; border: 1px solid var(--control-border); border-radius: 10px;
  background: transparent; color: var(--heading); font: inherit; font-weight: 650; cursor: pointer;
}
button:hover { background: var(--chip); }
button[value=allow] { border-color: var(--green); background: var(--green); color: var(--panel); }
button[value=allow]:hover {
  border-color: color-mix(in srgb, var(--green) 86%, var(--heading));
  background: color-mix(in srgb, var(--green) 86%, var(--heading));
}
:focus-visible { outline: 3px solid var(--green); outline-offset: 3px; }
.fireflies::before { animation: firefly-a 9s ease-in-out infinite; }
.fireflies::after { animation: firefly-b 6.5s ease-in-out infinite; }
.mist::before { animation: mist 40s ease-in-out infinite alternate; }
.beam::before { animation: beam 7s linear infinite; }
.beam:focus-within::before { animation-duration: 3s; }
@keyframes beam { to { --beam-angle: 384deg; } }
@keyframes firefly-a { 0%, 100% { transform: translateY(0); opacity: .35; } 50% { transform: translateY(-24px); opacity: 1; } }
@keyframes firefly-b { 0%, 100% { transform: translateY(0); opacity: .9; } 50% { transform: translateY(-15px); opacity: .2; } }
@keyframes mist { from { transform: translateX(-8%); } to { transform: translateX(8%); } }
@media (forced-colors: active) { .fireflies, .mist, .beam::before { display: none; } }
@media (max-width: 520px) {
  body { padding: 20px 12px; } main { padding: 24px 18px; } h1 { font-size: 26px; }
  .actions { flex-direction: column; }
}
'''
# Orc's 3D icon, inlined because this server serves no static files.
def _orc_mark():
    try:
        icon = (Path(__file__).resolve().parents[2] / 'ui' / 'pwa' / 'icon-192.png').read_bytes()
    except OSError:
        return ''
    return (f'<img class="mark" src="data:image/png;base64,{base64.b64encode(icon).decode()}"'
            ' width="56" height="56" alt="">')


ORC_MARK = _orc_mark()


def _hash(value):
    return hashlib.sha256(value.encode()).hexdigest()


def _client_key(db):
    row = db.execute("SELECT value FROM settings WHERE key = 'client_key'").fetchone()
    if row:
        return bytes.fromhex(row['value'])
    key = secrets.token_bytes(32)
    db.execute("INSERT INTO settings VALUES ('client_key', ?)", (key.hex(),))
    return key


def _mac(key, kind, value):
    return base64.urlsafe_b64encode(hmac.digest(key, kind + value.encode(), 'sha256')).decode().rstrip('=')


def _rotated_pair(previous, nonce):
    # A retry needs the presented secret and the latest rotation's random nonce.
    # This lets separate processes return the same pair without storing bearer tokens.
    return _mac(nonce, b'access:', previous), _mac(nonce, b'refresh:', previous)


def _signed_client(db, client_info):
    # Registration is open to the internet, so the client's metadata lives in its signed ID, not in storage.
    fields = client_info.model_dump(mode='json', exclude={'client_id', 'client_secret'}, exclude_none=True)
    fields['orc_nonce'] = secrets.token_urlsafe(12)
    packed = base64.urlsafe_b64encode(zlib.compress(json.dumps(fields, separators=(',', ':')).encode(), 9))
    payload = CLIENT_PREFIX + packed.decode().rstrip('=')
    key = _client_key(db)
    client_id = payload + '.' + _mac(key, b'id:', payload)
    secret = _mac(key, b'secret:', client_id) if client_info.client_secret else None
    return client_id, secret


def _load_client(db, client_id, model):
    row = db.execute('SELECT data FROM clients WHERE id = ?', (client_id,)).fetchone()
    if row:
        return model.model_validate_json(row['data'])
    payload, _, mac = client_id.rpartition('.')
    if not payload.startswith(CLIENT_PREFIX) or len(client_id) > 4096:
        return None
    key = _client_key(db)
    if not hmac.compare_digest(mac, _mac(key, b'id:', payload)):
        return None
    try:
        packed = payload[len(CLIENT_PREFIX):]
        fields = json.loads(zlib.decompress(base64.urlsafe_b64decode(packed + '=' * (-len(packed) % 4))))
    except (ValueError, zlib.error):
        return None
    fields.pop('orc_nonce', None)
    fields['client_id'] = client_id
    if fields.get('token_endpoint_auth_method') != 'none':
        fields['client_secret'] = _mac(key, b'secret:', client_id)
    return model.model_validate(fields)


def _private_file(path):
    path = Path(os.path.abspath(path))
    directory = os.open('/', os.O_RDONLY | os.O_DIRECTORY)
    try:
        for part in path.parent.parts[1:]:
            try:
                os.mkdir(part, 0o700, dir_fd=directory)
            except FileExistsError:
                pass
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=directory)
            os.close(directory)
            directory = child
        info = os.fstat(directory)
        if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError('OAuth state directory must be owned by this user with mode 0700')
        fd = os.open(path.name, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600, dir_fd=directory)
        try:
            info = os.fstat(fd)
            if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                    or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600):
                raise ValueError('OAuth state must be a private regular file with mode 0600')
        finally:
            os.close(fd)
        for suffix in ('-journal', '-wal', '-shm'):
            try:
                info = os.stat(path.name + suffix, dir_fd=directory, follow_symlinks=False)
            except FileNotFoundError:
                continue
            if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                    or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600):
                raise ValueError('Unsafe OAuth database sidecar')
    finally:
        os.close(directory)
    return path


@contextmanager
def _transaction(path):
    connection = sqlite3.connect(_private_file(path), timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        connection.execute('PRAGMA secure_delete = ON')
        connection.execute('BEGIN IMMEDIATE')
        connection.execute('CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS pairing (hash TEXT PRIMARY KEY, expires REAL NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS pending (hash TEXT PRIMARY KEY, data TEXT NOT NULL, expires REAL NOT NULL, csrf TEXT)')
        connection.execute('CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, data TEXT NOT NULL, expires REAL NOT NULL, family TEXT)')
        connection.execute('CREATE TABLE IF NOT EXISTS families (id TEXT PRIMARY KEY, client TEXT NOT NULL, resource TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)')
        connection.execute('CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, family TEXT NOT NULL, scopes TEXT NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)')
        connection.execute('CREATE INDEX IF NOT EXISTS active_tokens ON tokens(family) WHERE used = 0')
        connection.execute('CREATE TABLE IF NOT EXISTS refresh_retries (family TEXT PRIMARY KEY, previous TEXT NOT NULL, nonce BLOB NOT NULL, issued INTEGER NOT NULL)')
        connection.execute('CREATE TABLE IF NOT EXISTS static_tokens (name TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, scopes TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER, revoked INTEGER NOT NULL DEFAULT 0, last_used INTEGER)')
        yield connection
        connection.commit()
    except BaseException:
        connection.rollback()
        raise
    finally:
        connection.close()


def _valid_url(value):
    url = urlsplit(value)
    secure = url.scheme == 'https'
    local = url.scheme == 'http' and url.hostname in ('localhost', '127.0.0.1', '::1')
    return (secure or local) and bool(url.hostname) and not url.username and not url.password and not url.fragment


def create_pairing_code(state_path):
    code = secrets.token_urlsafe(32)
    with _transaction(state_path) as db:
        db.execute('DELETE FROM pairing')
        db.execute('INSERT INTO pairing VALUES (?, ?)', (_hash(code), time.time() + PENDING_TTL))
    return code


STATIC_TOKEN_NAME = re.compile(r'[A-Za-z0-9_-]{1,40}')


def create_static_token(state_path, name, scopes, expires=None):
    if not STATIC_TOKEN_NAME.fullmatch(name or ''):
        raise ValueError('Token names use 1 to 40 letters, digits, hyphens or underscores')
    if not scopes or not set(scopes).issubset(SCOPES):
        raise ValueError('Choose scopes from ' + ', '.join(SCOPES))
    token = secrets.token_urlsafe(32)
    with _transaction(state_path) as db:
        old = db.execute('SELECT revoked FROM static_tokens WHERE name = ?', (name,)).fetchone()
        if old and not old['revoked']:
            raise ValueError(f'A token named {name} already exists; revoke it first')
        db.execute('DELETE FROM static_tokens WHERE name = ?', (name,))
        db.execute('INSERT INTO static_tokens VALUES (?, ?, ?, ?, ?, 0, NULL)',
                   (name, _hash(token), json.dumps(list(dict.fromkeys(scopes))), int(time.time()), expires))
    return token


def list_static_tokens(state_path):
    with _transaction(state_path) as db:
        return [dict(row, scopes=json.loads(row['scopes'])) for row in db.execute(
            'SELECT name, scopes, created, expires, revoked, last_used FROM static_tokens ORDER BY created')]


def revoke_static_token(state_path, name):
    with _transaction(state_path) as db:
        return db.execute('UPDATE static_tokens SET revoked = 1 WHERE name = ? AND revoked = 0', (name,)).rowcount > 0


def _static_token_row(db, token):
    row = db.execute('SELECT * FROM static_tokens WHERE hash = ?', (_hash(token),)).fetchone()
    if row and not row['revoked'] and (row['expires'] is None or row['expires'] > time.time()):
        return row
    return None


def revoke_all(state_path):
    with _transaction(state_path) as db:
        db.execute('UPDATE families SET revoked = 1')
        db.execute('UPDATE static_tokens SET revoked = 1')
        for table in ('pairing', 'pending', 'codes'):
            db.execute(f'DELETE FROM {table}')


class OAuthResourceMiddleware:
    # SDK 2.3.0 parses resource but does not pass it to code/refresh exchange hooks.
    # RFC 8707 requires this check before the SDK can consume either grant.
    def __init__(self, app, resource_url, token_path='/token'):
        self.app = app
        self.resource_url = str(resource_url)
        self.token_path = token_path

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        path = scope['path']
        root = scope.get('root_path', '')
        if root and path.startswith(root + '/'):
            path = path[len(root):]
        if scope['method'] != 'POST' or path != self.token_path:
            return await self.app(scope, receive, send)
        request = Request(scope, receive)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > 16384:
                return await JSONResponse({'error': 'invalid_request'}, 413, headers=SECURITY_HEADERS)(scope, receive, send)
        try:
            form = parse_qs(body.decode('utf-8'), keep_blank_values=True, max_num_fields=32)
        except (UnicodeDecodeError, ValueError):
            form = {}
        if 'resource' not in form:
            # RFC 8707 makes resource optional on token requests, and codes and refresh tokens are already bound to it.
            form['resource'] = [self.resource_url]
            body.extend(('&' if body else '').encode() + urlencode({'resource': self.resource_url}).encode())
        if form.get('resource') != [self.resource_url]:
            return await JSONResponse({'error': 'invalid_target'}, 400, headers=SECURITY_HEADERS)(scope, receive, send)
        if (request.headers.get('content-type', '').split(';')[0] != 'application/x-www-form-urlencoded'
                or any(len(values) != 1 for values in form.values())):
            return await JSONResponse({'error': 'invalid_request'}, 400, headers=SECURITY_HEADERS)(scope, receive, send)

        verifier = form.get('code_verifier', [''])[0]
        if form.get('grant_type') == ['authorization_code'] and not re.fullmatch(r'[A-Za-z0-9._~-]{43,128}', verifier):
            return await JSONResponse({'error': 'invalid_request'}, 400, headers=SECURITY_HEADERS)(scope, receive, send)

        async def replay():
            return {'type': 'http.request', 'body': bytes(body), 'more_body': False}

        await self.app(scope, replay, send)


def _issuer_redirect(location, issuer):
    parsed = urlsplit(location)
    query = [(key, value) for key, value in parse_qsl(parsed.query, keep_blank_values=True) if key != 'iss']
    return parsed._replace(query=urlencode(query + [('iss', issuer)])).geturl()


class OAuthAuthorizationHandler(AuthorizationHandler):
    def __init__(self, provider, issuer):
        super().__init__(provider)
        self.issuer = issuer

    async def handle(self, request):
        params = request.query_params if request.method == 'GET' else await request.form()
        if any(len(params.getlist(key)) != 1 for key in params):
            return JSONResponse({'error': 'invalid_request'}, 400, headers=SECURITY_HEADERS)
        client_id, redirect = params.get('client_id'), params.get('redirect_uri')
        if isinstance(client_id, str) and isinstance(redirect, str):
            client = await self.provider.get_client(client_id)
            if client:
                try:
                    # SDK URL parsing removes dot segments before its redirect comparison.
                    client.validate_redirect_uri(redirect)
                except InvalidRedirectUriError:
                    return JSONResponse({'error': 'invalid_request'}, 400, headers=SECURITY_HEADERS)
        response = await super().handle(request)
        location = response.headers.get('location')
        # RFC 9207 requires iss on error redirects too; SDK 2.3 only builds OAuth 2.0 errors.
        if location and 'error' in parse_qs(urlsplit(location).query):
            response.headers['location'] = _issuer_redirect(location, self.issuer)
        return response


def _form_request(request, form, authorization=None):
    body = urlencode(form).encode()
    headers = [(key, value) for key, value in request.scope['headers']
               if key.lower() not in (b'content-length', b'transfer-encoding')
               and (authorization is None or key.lower() != b'authorization')]
    headers.append((b'content-length', str(len(body)).encode()))
    if authorization is not None:
        headers.append((b'authorization', authorization.encode('ascii')))

    async def receive():
        return {'type': 'http.request', 'body': body, 'more_body': False}

    return Request(dict(request.scope, headers=headers), receive)


class OAuthClientAuthenticator(ClientAuthenticator):
    async def authenticate_request(self, request):
        client = await super().authenticate_request(request)
        if request.headers.get('authorization') and client.token_endpoint_auth_method != 'client_secret_basic':
            raise AuthenticationError('Client is not registered for Basic authentication')
        return client


def client_authenticated_handler(handler, *, revocation=False):
    async def handle(request):
        authorization = request.headers.getlist('authorization')
        if authorization:
            try:
                if len(authorization) != 1:
                    raise ValueError('Multiple authentication headers')
                scheme, encoded = authorization[0].split(' ', 1)
                if scheme.lower() != 'basic':
                    raise ValueError('Unsupported authentication method')
                credentials = base64.b64decode(encoded, validate=True).decode('utf-8')
                client_id, secret = [unquote_plus(part) for part in credentials.split(':', 1)]
                form = await request.form()
                if (not client_id or 'client_secret' in form
                        or any(len(form.getlist(key)) != 1 for key in form)
                        or ('client_id' in form and form['client_id'] != client_id)):
                    raise ValueError('Conflicting client credentials')
                # SDK 2.3 requires a body client_id even for RFC 6749 section 2.3.1 Basic auth.
                # Its decoder uses unquote, so encode spaces as %20 after form decoding.
                normalized = base64.b64encode(
                    f'{quote(client_id, safe="")}:{quote(secret, safe="")}'.encode()).decode()
                request = _form_request(request, dict(form, client_id=client_id), 'Basic ' + normalized)
            except (ValueError, UnicodeError, binascii.Error):
                return JSONResponse({'error': 'invalid_client'}, 401, headers={
                    **SECURITY_HEADERS, 'WWW-Authenticate': 'Basic realm="Orc", charset="UTF-8"'})
        if revocation:
            form = await request.form()
            # SDK 2.3's revocation schema requires this nullable field to be present.
            if 'client_secret' not in form:
                request = _form_request(request, dict(form, client_secret=''))
        response = await handler.handle(request)
        if authorization and response.status_code == 401:
            response.headers['WWW-Authenticate'] = 'Basic realm="Orc", charset="UTF-8"'
        return response
    return handle


class TokenRedirectProvider:
    def __init__(self, provider, redirect):
        self.provider = provider
        self.redirect = redirect

    def __getattr__(self, name):
        return getattr(self.provider, name)

    async def load_authorization_code(self, client, code):
        authorization = await self.provider.load_authorization_code(client, code)
        if authorization is None or (self.redirect is not None and self.redirect != str(authorization.redirect_uri)):
            return None
        # OAuth 2.1 section 10.2 omits redirect_uri at the token endpoint. Adapt the
        # SDK 2.3 OAuth 2.0 comparison per request; supplied URIs still match the stored URI.
        return authorization.model_copy(update={'redirect_uri_provided_explicitly': self.redirect is not None})


class OAuthTokenHandler(TokenHandler):
    async def handle(self, request):
        form = await request.form()
        provider = TokenRedirectProvider(self.provider, form.get('redirect_uri'))
        return await TokenHandler(provider, self.client_authenticator).handle(request)


def create_oauth_routes(provider, issuer_url, *, client_registration_options=None, revocation_options=None):
    issuer = AnyHttpUrl(str(issuer_url).rstrip('/'))
    if getattr(provider, 'issuer_url', str(issuer)) != str(issuer):
        raise ValueError('OAuth provider and discovery issuer must match')
    registration = client_registration_options or ClientRegistrationOptions()
    revocation = revocation_options or RevocationOptions()
    routes = create_auth_routes(provider, issuer, client_registration_options=registration,
                                revocation_options=revocation)
    metadata = build_metadata(issuer, None, registration, revocation)
    metadata.authorization_response_iss_parameter_supported = True
    authenticator = OAuthClientAuthenticator(provider)
    replacements = {
        '/.well-known/oauth-authorization-server': Route(
            '/.well-known/oauth-authorization-server',
            cors_middleware(MetadataHandler(metadata).handle, ['GET', 'OPTIONS']), methods=['GET', 'OPTIONS']),
        '/authorize': Route('/authorize', RequestBodyLimitMiddleware(
            request_response(OAuthAuthorizationHandler(provider, str(issuer)).handle),
            DEFAULT_MAX_REQUEST_BODY_SIZE), methods=['GET', 'POST']),
    }
    for path, handler in [('/token', OAuthTokenHandler(provider, authenticator)),
                          ('/revoke', RevocationHandler(provider, authenticator))]:
        endpoint = RequestBodyLimitMiddleware(
            request_response(client_authenticated_handler(handler, revocation=path == '/revoke')),
            DEFAULT_MAX_REQUEST_BODY_SIZE)
        replacements[path] = Route(path, CORSMiddleware(
            endpoint, allow_origins=['*'], allow_methods=['POST', 'OPTIONS'],
            allow_headers=['MCP-Protocol-Version', 'Authorization']), methods=['POST', 'OPTIONS'])
    return [replacements.get(route.path, route) for route in routes]


class OrcOAuthClient(OAuthClientInformationFull):
    def validate_redirect_uri(self, redirect_uri):
        if redirect_uri is None:
            return super().validate_redirect_uri(None)
        if str(redirect_uri) in [str(uri) for uri in self.redirect_uris or []]:
            return redirect_uri
        if self.application_type == 'native':
            try:
                target = urlsplit(str(redirect_uri))
                loopback = ip_address(target.hostname).is_loopback
            except ValueError:
                loopback = False
            if (loopback and target.scheme == 'http' and not target.username
                    and not target.password and not target.fragment):
                for registered in self.redirect_uris or []:
                    original = urlsplit(str(registered))
                    candidate = str(redirect_uri).replace('://' + target.netloc, '://' + target.hostname, 1)
                    expected = str(registered).replace('://' + original.netloc, '://' + original.hostname, 1)
                    if candidate == expected:
                        return redirect_uri
        raise InvalidRedirectUriError('Redirect URI is not registered for client')


class OrcOAuthProvider:
    def __init__(self, state_path, issuer_url, resource_url, owner_code_command='orc-mcp auth code'):
        self.state_path = Path(state_path)
        self.owner_code_command = owner_code_command
        self.issuer_url = str(AnyHttpUrl(str(issuer_url).rstrip('/')))
        self.resource_url = str(resource_url)
        if not _valid_url(self.issuer_url) or urlsplit(self.issuer_url).query or not _valid_url(self.resource_url):
            raise ValueError('OAuth URLs must be HTTPS or loopback HTTP without fragments')
        parsed = urlsplit(self.issuer_url)
        self.origin = f'{parsed.scheme}://{parsed.netloc}'
        self.consent_url = self.issuer_url.rstrip('/') + '/consent'
        with _transaction(self.state_path) as db:
            for key, value in [('issuer', self.issuer_url), ('resource', self.resource_url)]:
                old = db.execute('SELECT value FROM settings WHERE key = ?', (key,)).fetchone()
                if old and key == 'issuer' and old['value'] == value.rstrip('/'):
                    db.execute('UPDATE settings SET value = ? WHERE key = ?', (value, key))
                elif old and old['value'] != value:
                    raise ValueError('OAuth state belongs to a different issuer or resource')
                db.execute('INSERT OR IGNORE INTO settings VALUES (?, ?)', (key, value))

    async def register_client(self, client_info):
        if not client_info.client_id or not client_info.redirect_uris or any(
                not _valid_url(str(uri)) for uri in client_info.redirect_uris):
            raise RegistrationError('invalid_redirect_uri', 'Use HTTPS or loopback HTTP redirect URIs without fragments')
        if (not set((client_info.scope or '').split()).issubset(SCOPES)
                or client_info.token_endpoint_auth_method not in ('none', 'client_secret_post', 'client_secret_basic')
                or not set(client_info.grant_types).issubset({'authorization_code', 'refresh_token'})
                or client_info.response_types != ['code']):
            raise RegistrationError('invalid_client_metadata', 'Unsupported client metadata')
        with _transaction(self.state_path) as db:
            client_info.client_id, client_info.client_secret = _signed_client(db, client_info)

    async def get_client(self, client_id):
        with _transaction(self.state_path) as db:
            return _load_client(db, client_id, OrcOAuthClient)

    async def authorize(self, client, params):
        stored = await self.get_client(client.client_id)
        if not stored:
            raise AuthorizeError('unauthorized_client', 'Unknown client')
        if params.resource != self.resource_url:
            raise AuthorizeError('invalid_target', 'Invalid resource')
        try:
            stored.validate_redirect_uri(params.redirect_uri)
        except InvalidRedirectUriError:
            raise AuthorizeError('invalid_request', 'Invalid redirect URI') from None
        scopes = params.scopes if params.scopes is not None else ['orc:read']
        if not set(scopes).issubset(SCOPES) or not set(scopes).issubset((stored.scope or '').split()):
            raise AuthorizeError('invalid_scope', 'Invalid scopes')
        if not re.fullmatch(r'[A-Za-z0-9_-]{43}', params.code_challenge):
            raise AuthorizeError('invalid_request', 'Invalid S256 challenge')
        pending = secrets.token_urlsafe(32)
        data = {'client_id': stored.client_id, 'params': params.model_dump(mode='json')}
        data['params']['scopes'] = list(dict.fromkeys(scopes))
        with _transaction(self.state_path) as db:
            db.execute('DELETE FROM pending WHERE expires <= ?', (time.time(),))
            db.execute('DELETE FROM pending WHERE rowid NOT IN '
                       '(SELECT rowid FROM pending ORDER BY expires DESC LIMIT ?)', (MAX_PENDING - 1,))
            db.execute('INSERT INTO pending VALUES (?, ?, ?, NULL)',
                       (_hash(pending), json.dumps(data), time.time() + PENDING_TTL))
        return self.consent_url + '?' + urlencode({'pending': pending})

    async def load_authorization_code(self, client, authorization_code):
        with _transaction(self.state_path) as db:
            row = db.execute('SELECT * FROM codes WHERE hash = ?', (_hash(authorization_code),)).fetchone()
            if not row:
                return None
            data = json.loads(row['data'])
            if data['client_id'] != client.client_id:
                return None
            if row['family']:
                db.execute('UPDATE families SET revoked = 1 WHERE id = ?', (row['family'],))
                return None
            if row['expires'] <= time.time() or data['params']['resource'] != self.resource_url:
                return None
            params = data['params']
            return AuthorizationCode(code=authorization_code, client_id=client.client_id,
                                     expires_at=row['expires'], subject='owner',
                                     **{key: value for key, value in params.items() if key != 'state'})

    def _issue_tokens(self, db, family, scopes, now, access, refresh):
        access_expires = now + ACCESS_TTL
        expires = now + REFRESH_TTL
        for value, kind, deadline in [(access, 'access', access_expires), (refresh, 'refresh', expires)]:
            db.execute('INSERT INTO tokens VALUES (?, ?, ?, ?, ?, 0)',
                       (_hash(value), kind, family, json.dumps(scopes), deadline))
        return OAuthToken(access_token=access, refresh_token=refresh,
                          expires_in=access_expires - now, scope=' '.join(scopes))

    async def exchange_authorization_code(self, client, authorization_code):
        tokens = None
        with _transaction(self.state_path) as db:
            row = db.execute('SELECT * FROM codes WHERE hash = ?', (_hash(authorization_code.code),)).fetchone()
            data = json.loads(row['data']) if row else None
            if data and data['client_id'] == client.client_id:
                if row['family']:
                    db.execute('UPDATE families SET revoked = 1 WHERE id = ?', (row['family'],))
                elif row['expires'] > time.time() and data['params']['resource'] == self.resource_url:
                    family = secrets.token_urlsafe(32)
                    now = int(time.time())
                    db.execute('INSERT INTO families VALUES (?, ?, ?, ?, 0)',
                               (family, client.client_id, self.resource_url, now + REFRESH_TTL))
                    db.execute('UPDATE codes SET family = ? WHERE hash = ?', (family, row['hash']))
                    tokens = self._issue_tokens(db, family, data['params']['scopes'], now,
                                                secrets.token_urlsafe(32), secrets.token_urlsafe(32))
        if tokens is None:
            raise TokenError('invalid_grant', 'Invalid authorization code')
        return tokens

    def _token_row(self, db, token, kind):
        return db.execute(
            'SELECT t.*, f.client, f.resource, f.expires AS family_expires, f.revoked '
            'FROM tokens t JOIN families f ON f.id = t.family WHERE t.hash = ? AND t.kind = ?',
            (_hash(token), kind),
        ).fetchone()

    def _active(self, row):
        return (row and not row['used'] and not row['revoked']
                and row['expires'] > time.time() and row['family_expires'] > time.time()
                and row['resource'] == self.resource_url)

    def static_token_name(self, token):
        with _transaction(self.state_path) as db:
            row = _static_token_row(db, token)
        return row['name'] if row else None

    async def load_access_token(self, token):
        with _transaction(self.state_path) as db:
            row = self._token_row(db, token, 'access')
            if not self._active(row):
                static = _static_token_row(db, token)
                if not static:
                    return None
                db.execute('UPDATE static_tokens SET last_used = ? WHERE name = ?', (int(time.time()), static['name']))
                return AccessToken(token=token, client_id='static:' + static['name'],
                                   scopes=json.loads(static['scopes']), expires_at=static['expires'],
                                   resource=self.resource_url, subject='owner', claims={'iss': self.issuer_url})
            return AccessToken(token=token, client_id=row['client'], scopes=json.loads(row['scopes']),
                               expires_at=row['expires'], resource=row['resource'], subject='owner',
                               claims={'iss': self.issuer_url})

    def _refresh_grant(self, db, client, token, now):
        row = self._token_row(db, token, 'refresh')
        if not row or row['client'] != client.client_id or row['resource'] != self.resource_url or row['revoked']:
            return None, None
        if not row['used']:
            return (row, None) if self._active(row) else (None, None)

        # Only the direct predecessor can recover a lost response. Never move
        # the retry deadline on reuse, even when two requests loaded it together.
        retry = db.execute('SELECT nonce, issued FROM refresh_retries WHERE family = ? AND previous = ?',
                           (row['family'], row['hash'])).fetchone()
        if retry and 0 <= now - retry['issued'] < REFRESH_RETRY_TTL:
            access, refresh = _rotated_pair(token, retry['nonce'])
            current = self._token_row(db, refresh, 'refresh')
            if self._active(current) and current['family'] == row['family']:
                return current, OAuthToken(access_token=access, refresh_token=refresh,
                                           expires_in=retry['issued'] + ACCESS_TTL - now,
                                           scope=' '.join(json.loads(current['scopes'])))
        db.execute('UPDATE families SET revoked = 1 WHERE id = ?', (row['family'],))
        return None, None

    async def load_refresh_token(self, client, refresh_token):
        with _transaction(self.state_path) as db:
            row, _ = self._refresh_grant(db, client, refresh_token, int(time.time()))
            if not row:
                return None
            return RefreshToken(token=refresh_token, client_id=row['client'], scopes=json.loads(row['scopes']),
                                expires_at=row['expires'], resource=row['resource'], subject='owner')

    async def exchange_refresh_token(self, client, refresh_token, scopes):
        error = 'invalid_grant'
        with _transaction(self.state_path) as db:
            now = int(time.time())
            row, retry = self._refresh_grant(db, client, refresh_token.token, now)
            if row:
                granted = set(json.loads(row['scopes']))
                if not set(scopes).issubset(granted) or (retry and set(scopes) != granted):
                    error = 'invalid_scope'
                elif retry:
                    return retry
                else:
                    family = row['family']
                    nonce = secrets.token_bytes(32)
                    db.execute('UPDATE families SET expires = ? WHERE id = ?', (now + REFRESH_TTL, family))
                    db.execute('UPDATE tokens SET used = 1 WHERE family = ? AND used = 0', (family,))
                    db.execute('INSERT OR REPLACE INTO refresh_retries VALUES (?, ?, ?, ?)',
                               (family, row['hash'], nonce, now))
                    return self._issue_tokens(db, family, list(dict.fromkeys(scopes)), now,
                                              *_rotated_pair(refresh_token.token, nonce))
        # Commit any replay revocation before reporting the failed exchange.
        raise TokenError(error, 'Invalid refresh grant')

    async def verify_token(self, token):
        return await self.load_access_token(token)

    async def exchange_identity_assertion(self, client, params):
        raise TokenError('unsupported_grant_type', 'Identity assertions are not supported')

    async def revoke_token(self, token):
        with _transaction(self.state_path) as db:
            row = db.execute('SELECT family FROM tokens WHERE hash = ?', (_hash(token.token),)).fetchone()
            if row:
                db.execute('UPDATE families SET revoked = 1 WHERE id = ?', (row['family'],))

    def routes(self):
        return [Route('/consent', self.consent, methods=['GET', 'POST'])]

    def _client(self, db, data):
        return _load_client(db, data['client_id'], OAuthClientInformationFull)

    def _consent_page(self, client, data, pending, csrf, error=None, status=200):
        escape = html.escape
        scopes = ''.join(f'<li class="scope-{escape(scope.partition(":")[2], quote=True)}">{escape(SCOPE_LABELS[scope])}<code>{escape(scope)}</code></li>'
                         for scope in data['params']['scopes'])
        source = (f'run <code>{escape(self.owner_code_command)}</code>' if self.owner_code_command
                  else 'press ⌘K (Ctrl+K) and choose Show owner code, or open MCP server in Settings')
        alert = f'<p id="code-error" class="error" role="alert">{escape(error)}</p>\n' if error else ''
        described = 'code-error code-help' if error else 'code-help'
        invalid = ' aria-invalid="true"' if error else ''
        page = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Authorize Orc access</title><style>{CONSENT_STYLE}</style></head>
<body><div class="fireflies" aria-hidden="true"></div><div class="mist" aria-hidden="true"></div>
<main><header class="crest">{ORC_MARK}<div><p class="wordmark"><span>/</span>orc</p><p class="tag">MCP access</p></div></header>
<h1>A visitor at the gate</h1>
<p class="lede">An app wants to join your warband. Let it in only if you started this connection yourself.</p>
<div class="visitor"><p class="eyebrow">Visitor</p>
<p class="client">{escape(client.client_name or 'Unnamed client')}</p><p class="muted">This name is supplied by the client. Check its identity before allowing access.</p>
<dl><dt>Client ID</dt><dd><code>{escape(client.client_id)}</code></dd>
<dt>Return address</dt><dd><code>{escape(data['params']['redirect_uri'])}</code></dd>
<dt>Resource</dt><dd><code>{escape(self.resource_url)}</code></dd></dl></div>
<h2>Requested permissions</h2><ul>{scopes}</ul>
<form method="post" action="{escape(self.consent_url, quote=True)}">
<input type="hidden" name="pending" value="{escape(pending, quote=True)}">
<input type="hidden" name="csrf" value="{escape(csrf, quote=True)}">
<label for="owner-code">One-time owner code</label>
{alert}<div class="beam"><input id="owner-code" name="owner_code" type="password" autocomplete="off" spellcheck="false" aria-describedby="{described}"{invalid}></div>
<p id="code-help" class="muted">On the computer running Orc, {source}, then paste the code here. The code expires after five minutes.</p>
<div class="actions"><button name="decision" value="allow" type="submit">Allow requested access</button>
<button name="decision" value="deny" type="submit">Deny</button></div></form></main></body></html>"""
        # CSP form-action also checks redirected form navigations in Chromium, including the
        # callback's own redirects (www.cursor.com 308s to cursor.com), so any HTTPS hop is allowed:
        # https://www.w3.org/TR/CSP/#directive-form-action
        callback = urlsplit(data['params']['redirect_uri'])
        callback_origin = quote(f'{callback.scheme}://{callback.netloc}', safe=':/[]')
        headers = dict(SECURITY_HEADERS)
        # Fetch serializes a form POST's Origin as null under no-referrer.
        # https://fetch.spec.whatwg.org/#append-a-request-origin-header
        headers['Referrer-Policy'] = 'same-origin'
        headers['Content-Security-Policy'] = headers['Content-Security-Policy'].replace(
            "form-action 'self';", f"form-action 'self' https: {callback_origin};")
        style_hash = base64.b64encode(hashlib.sha256(CONSENT_STYLE.encode()).digest()).decode()
        headers['Content-Security-Policy'] += f"; style-src 'sha256-{style_hash}'; img-src data:"
        return HTMLResponse(page, status_code=status, headers=headers)

    async def consent(self, request):
        def failure(status=400, message=INVALID_REQUEST):
            return HTMLResponse(message, status_code=status, headers=SECURITY_HEADERS)

        if f'{request.url.scheme}://{request.url.netloc}' != self.origin:
            return failure(403)
        if request.method == 'GET':
            pending = request.query_params.get('pending', '')
            with _transaction(self.state_path) as db:
                # Every load of one request gets the same token, so a reload, second tab or link preview keeps earlier forms valid.
                csrf = _mac(_client_key(db), b'csrf:', pending)
                row = db.execute('SELECT data FROM pending WHERE hash = ? AND expires > ?',
                                 (_hash(pending), time.time())).fetchone()
                if not row:
                    return failure(message=EXPIRED_REQUEST)
                data = json.loads(row['data'])
                client = self._client(db, data)
                if not client:
                    return failure()
                db.execute('UPDATE pending SET csrf = ? WHERE hash = ?', (_hash(csrf), _hash(pending)))
            response = self._consent_page(client, data, pending, csrf)
            response.set_cookie('orc_mcp_consent', csrf, max_age=PENDING_TTL,
                                path=urlsplit(self.consent_url).path, httponly=True,
                                secure=self.origin.startswith('https:'), samesite='strict')
            return response
        if request.headers.get('origin') != self.origin or request.headers.get('sec-fetch-site', 'same-origin') != 'same-origin':
            return failure(403)
        body = bytearray()
        async for chunk in request.stream():
            body.extend(chunk)
            if len(body) > 8192:
                return failure(413)
        if request.headers.get('content-type', '').split(';')[0] != 'application/x-www-form-urlencoded':
            return failure()
        try:
            form = parse_qs(body.decode('utf-8'), keep_blank_values=True, max_num_fields=4)
        except (ValueError, UnicodeDecodeError):
            return failure()
        if set(form) != {'pending', 'csrf', 'owner_code', 'decision'} or any(len(v) != 1 for v in form.values()):
            return failure()
        form = {k: v[0] for k, v in form.items()}
        if form['decision'] not in ('allow', 'deny'):
            return failure()
        csrf = form['csrf']
        if not csrf or not secrets.compare_digest(_hash(csrf), _hash(request.cookies.get('orc_mcp_consent', ''))):
            return failure(403)
        with _transaction(self.state_path) as db:
            row = db.execute('SELECT data, csrf FROM pending WHERE hash = ? AND expires > ?',
                             (_hash(form['pending']), time.time())).fetchone()
            if not row:
                return failure(403, EXPIRED_REQUEST)
            if not row['csrf'] or not secrets.compare_digest(row['csrf'], _hash(csrf)):
                return failure(403)
            data = json.loads(row['data'])
            params = AuthorizationParams.model_validate(data['params'])
            if form['decision'] == 'allow':
                owner = db.execute('SELECT hash FROM pairing WHERE hash = ? AND expires > ?',
                                   (_hash(form['owner_code']), time.time())).fetchone()
                if not owner:
                    client = self._client(db, data)
                    if not client:
                        return failure(403)
                    return self._consent_page(client, data, form['pending'], csrf, WRONG_OWNER_CODE, 403)
                db.execute('DELETE FROM pairing WHERE hash = ?', (owner['hash'],))
                code = secrets.token_urlsafe(32)
                db.execute('INSERT INTO codes VALUES (?, ?, ?, NULL)',
                           (_hash(code), json.dumps(data), time.time() + CODE_TTL))
                target = construct_redirect_uri(str(params.redirect_uri), code=code, state=params.state)
            else:
                target = construct_redirect_uri(str(params.redirect_uri), error='access_denied', state=params.state)
            db.execute('DELETE FROM pending WHERE hash = ?', (_hash(form['pending']),))
        response = RedirectResponse(_issuer_redirect(target, self.issuer_url), status_code=303, headers=SECURITY_HEADERS)
        response.delete_cookie('orc_mcp_consent', path=urlsplit(self.consent_url).path)
        return response
