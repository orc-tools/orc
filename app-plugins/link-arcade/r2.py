"""The small subset of R2's S3 API used by one private library."""
from contextlib import closing, contextmanager
from datetime import datetime, timezone
import hashlib
import hmac
import http.client
import io
import os
from pathlib import Path
import re
import stat
from urllib.parse import quote
from xml.etree import ElementTree

from .library import ArcadeError


INDEX = 'link-arcade.json'
MAX_INDEX = 32 * 1024**2
MAX_FILE = 200 * 1024**2
CHUNK = 256 * 1024
EMPTY_HASH = hashlib.sha256(b'').hexdigest()


class Stale(ArcadeError):
    """A conditional write lost a race. Read the index again before retrying."""


def account_id(value):
    return isinstance(value, str) and bool(re.fullmatch('[a-f0-9]{32}', value))


def destination(account, bucket):
    if not account_id(account) or not isinstance(bucket, str) or not re.fullmatch(
            '[a-z0-9][a-z0-9-]{1,61}[a-z0-9]', bucket):
        raise ArcadeError(400, 'Check the Cloudflare account and R2 bucket name.')


def validate(account, bucket, access, secret):
    destination(account, bucket)
    if not account_id(access) or not isinstance(secret, str) or not re.fullmatch('[a-f0-9]{64}', secret):
        raise ArcadeError(400, 'Check the R2 access key ID and secret access key.')


def _media_key(key):
    if not isinstance(key, str) or not re.fullmatch('media/[a-f0-9]{32}/[a-f0-9]{64}', key):
        raise ArcadeError(400, 'Invalid library file reference.')
    return key.rsplit('/', 1)[1]


def _media(key, path, sha256, size):
    if (_media_key(key) != sha256 or type(size) is not int or not 0 <= size <= MAX_FILE
            or (size == 0 and sha256 != EMPTY_HASH)):
        raise ArcadeError(400, 'Invalid library file reference or size.')
    if not isinstance(path, Path) or '..' in path.parts:
        raise ArcadeError(400, 'Invalid local file path.')


def _regular(name, flags):
    return os.open(name, flags | os.O_NOFOLLOW | os.O_NONBLOCK)


def _etag(value):
    if not isinstance(value, str) or not re.fullmatch('"[a-zA-Z0-9._-]{1,128}"', value):
        raise ArcadeError(502, 'R2 did not supply a valid library version.')
    return value


def _sign(method, path, query, headers, access, secret):
    # All paths use only unreserved characters and slashes. The one query is
    # already in lexical order. Sign the conditions as well as the payload.
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    headers['x-amz-date'] = stamp
    names = sorted(headers)
    signed = ';'.join(names)
    canonical = '\n'.join([method, path, query, ''.join(f'{k}:{headers[k]}\n' for k in names),
                           signed, headers['x-amz-content-sha256']])
    scope = [stamp[:8], 'auto', 's3', 'aws4_request']
    key = ('AWS4' + secret).encode()
    for part in scope:
        key = hmac.digest(key, part.encode(), 'sha256')
    to_sign = '\n'.join(['AWS4-HMAC-SHA256', stamp, '/'.join(scope),
                         hashlib.sha256(canonical.encode()).hexdigest()])
    signature = hmac.digest(key, to_sign.encode(), 'sha256').hex()
    headers['authorization'] = (f"AWS4-HMAC-SHA256 Credential={access}/{'/'.join(scope)}, "
                                f"SignedHeaders={signed}, Signature={signature}")


def _xml(data, root):
    # R2 returns UTF-8. Reject declarations of entities before parsing.
    try:
        text = data.decode('utf-8')
        if '<!' not in text and '\x00' not in text:
            result = ElementTree.fromstring(text)
            if result.tag in (root, '{http://s3.amazonaws.com/doc/2006-03-01/}' + root):
                return result
    except (ElementTree.ParseError, UnicodeError):
        pass
    raise ArcadeError(502, 'R2 returned an invalid response.')


class Store:
    def __init__(self, account, bucket, access, secret, guard):
        validate(account, bucket, access, secret)
        self._host = account + '.r2.cloudflarestorage.com'
        self._bucket = bucket
        self._access = access
        self._secret = secret
        self._guard = guard

    def _chunks(self, source, limit, expected=None):
        digest = hashlib.sha256()
        remaining = limit
        while True:
            self._guard()
            chunk = source.read(min(CHUNK, remaining + 1))
            remaining -= len(chunk)
            if remaining < 0:
                raise ArcadeError(413, 'The transfer exceeds the expected size.')
            if expected is not None:
                digest.update(chunk)
                # Withhold the last upload chunk until the hash agrees.
                if not remaining and digest.hexdigest() != expected:
                    raise ArcadeError(502, 'The library file failed its integrity check.')
            if not chunk:
                if remaining and expected is not None:
                    raise ArcadeError(502, 'The library file is incomplete.')
                return
            yield chunk

    def _body(self, response, limit):
        length = response.getheader('Content-Length')
        if length is not None and (not re.fullmatch('[0-9]{1,12}', length) or int(length) > limit):
            raise ArcadeError(413, 'R2 returned an unexpected transfer size.')
        data = b''.join(self._chunks(response, limit))
        if length is not None and len(data) != int(length):
            raise ArcadeError(502, 'R2 returned an incomplete response.')
        return data

    @contextmanager
    def _request(self, method, key='', *, query='', body=None, size=0, digest=EMPTY_HASH, etag=None):
        path = '/' + self._bucket + ('/' + key if key else '')
        headers = {'host': self._host, 'x-amz-content-sha256': digest}
        if method == 'PUT':
            headers['content-length'] = str(size)
            if etag is None:
                headers['if-none-match'] = '*'
            else:
                headers['if-match'] = _etag(etag)
        _sign(method, path, query, headers, self._access, self._secret)
        self._guard()
        try:
            # Direct TLS to the selected account. No proxies or redirect handler.
            with closing(http.client.HTTPSConnection(self._host, timeout=30)) as connection:
                connection.request(method, path + ('?' + query if query else ''), body, headers)
                with closing(connection.getresponse()) as response:
                    status = response.status
                    if status == 404 and (method == 'DELETE' or method == 'GET' and key == INDEX):
                        error = _xml(self._body(response, 16384), 'Error')
                        if [c.text for c in error.findall('{*}Code')] == ['NoSuchKey']:
                            yield None
                            return
                    if status == 412 and method == 'PUT' and key != INDEX:
                        yield None  # Immutable media already exists. Verify it before reuse.
                        return
                    if status in (409, 412):
                        raise Stale(409, 'The remote library changed. Read it again before retrying.')
                    if status in (401, 403):
                        raise ArcadeError(403, 'Check R2 read and write access for this bucket.')
                    if status == 429:
                        raise ArcadeError(429, 'R2 is busy. Retry in a moment.')
                    if status == 404:
                        raise ArcadeError(404, 'The R2 bucket or a required library file is missing.')
                    if status != (204 if method == 'DELETE' else 200):
                        raise ArcadeError(502, 'R2 could not complete the request.')
                    yield response
        except (http.client.HTTPException, OSError, ValueError, OverflowError):
            raise ArcadeError(503, 'The R2 transfer was interrupted. Check your connection.') from None

    def read(self):
        with self._request('GET', INDEX) as response:
            if response is None:
                return None, None
            etag = _etag(response.getheader('ETag'))
            data = self._body(response, MAX_INDEX)
            if not data:
                raise ArcadeError(502, 'The remote library index is empty.')
            return data, etag

    def empty(self):
        return self.contains_only(set())

    def contains_only(self, allowed):
        """After an interrupted first upload, only journaled files may exist."""
        remaining = set(allowed)
        cursor = ''
        while True:
            query = cursor + 'list-type=2&max-keys=' + str(min(1000, len(remaining) + 1))
            with self._request('GET', query=query) as response:
                page = _xml(self._body(response, 1024**2 if allowed else 65536), 'ListBucketResult')
            rows = page.findall('{*}Contents')
            if page.findall('{*}CommonPrefixes'):
                return False
            for row in rows:
                name = row.findtext('{*}Key')
                if name not in remaining:
                    return False
                remaining.remove(name)
            for field, value in [('Name', self._bucket), ('KeyCount', str(len(rows)))]:
                if [c.text for c in page.findall('{*}' + field)] != [value]:
                    raise ArcadeError(502, 'Could not verify the contents of the bucket.')
            last = [c.text for c in page.findall('{*}IsTruncated')]
            if last == ['false']:
                return True
            token = page.findtext('{*}NextContinuationToken')
            if last != ['true'] or not rows or not token or len(token) > 4096:
                raise ArcadeError(502, 'Could not verify the rest of the bucket.')
            if not remaining:
                return False
            cursor = 'continuation-token=' + quote(token, safe='') + '&'

    def publish(self, data, etag):
        if not isinstance(data, bytes) or not data or len(data) > MAX_INDEX:
            raise ArcadeError(413, 'The library index must be nonempty and at most 32 MiB.')
        with self._request('PUT', INDEX, body=self._chunks(io.BytesIO(data), len(data)),
                           size=len(data), digest=hashlib.sha256(data).hexdigest(), etag=etag):
            pass

    def upload(self, key, path, sha256, size):
        _media(key, path, sha256, size)
        try:
            if path.parent.is_symlink():
                raise ArcadeError(400, 'Choose a regular library file.')
            with open(path, 'rb', opener=_regular) as source:
                info = os.fstat(source.fileno())
                if not stat.S_ISREG(info.st_mode) or info.st_size != size:
                    raise ArcadeError(409, 'The local library file changed. Try again.')
                with self._request('PUT', key, body=self._chunks(source, size, sha256),
                                   size=size, digest=sha256) as response:
                    if response is not None:
                        return
        except (OSError, ValueError):
            raise ArcadeError(409, 'Could not read the local library file.') from None
        # A previous PUT may have succeeded just before a timeout.
        self._fetch(key, sha256, size, None)

    def _fetch(self, key, sha256, size, target):
        with self._request('GET', key) as response:
            if response.getheader('Content-Length') not in (None, str(size)):
                raise ArcadeError(502, 'The remote library file has the wrong size.')
            for chunk in self._chunks(response, size, sha256):
                if target is not None:
                    try:
                        target.write(chunk)
                    except OSError:
                        raise ArcadeError(507, 'Could not save the file. Check available disk space.') from None

    def download(self, key, path, sha256, size):
        _media(key, path, sha256, size)
        try:
            if path.parent.is_symlink():
                raise ArcadeError(400, 'Choose a private staging folder.')
            target = open(path, 'xb', opener=lambda name, flags: os.open(name, flags, 0o600))
            try:
                with target:
                    self._fetch(key, sha256, size, target)
            except BaseException:
                path.unlink(missing_ok=True)
                raise
        except (OSError, ValueError):
            raise ArcadeError(409, 'Could not stage the library file safely.') from None

    def remove(self, key):
        _media_key(key)
        with self._request('DELETE', key):
            pass
