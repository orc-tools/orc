"""One private D1 database per connected Cloudflare account, accessed only
through Cloudflare's authenticated API. No public Worker or shared token.
The sync engine uses the same revisions and conflict replies as a personal Worker.
"""
import base64
import re

import cloud_worker
import cloudflare_builds
from cloudflare_account import cloudflare_link

from . import vault_store

NAME = 'orc-vaults'
UUID = re.compile(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}')
SCHEMA = '''CREATE TABLE IF NOT EXISTS orc_vaults_v1 (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, path TEXT NOT NULL,
    name TEXT, body TEXT, deleted INTEGER NOT NULL, UNIQUE(slug, path))'''
PURGE = '''CREATE TRIGGER IF NOT EXISTS orc_vaults_delete AFTER INSERT ON orc_vaults_v1
    WHEN NEW.path = '' AND NEW.deleted = 1 BEGIN
    DELETE FROM orc_vaults_v1 WHERE slug = NEW.slug AND path <> ''; END'''
# Each replacement takes a fresh sequence number. A stale copy cannot overwrite
# a newer one, or add a file to a vault another computer has deleted.
SAVE = '''INSERT OR REPLACE INTO orc_vaults_v1 (slug, path, name, body, deleted)
    SELECT ?1, ?2, ?3, ?4, ?5
    WHERE COALESCE((SELECT seq FROM orc_vaults_v1 WHERE slug=?1 AND path=?2), 0) = CAST(?6 AS INTEGER)
    AND (?2 = '' OR EXISTS (SELECT 1 FROM orc_vaults_v1 WHERE slug=?1 AND path='' AND deleted=0))
    RETURNING seq'''
# Keep each response below api_json's 2 MB cap, even for a full-size binary file.
CHANGES = '''WITH page AS (SELECT seq, length(body) AS bytes FROM orc_vaults_v1
    WHERE seq > ? ORDER BY seq LIMIT 100),
    sizes AS (SELECT seq, sum(coalesce(bytes,0)) OVER (ORDER BY seq) AS total FROM page)
    SELECT * FROM orc_vaults_v1 WHERE seq IN (SELECT seq FROM sizes WHERE total <= 1500000) ORDER BY seq'''


def _change(row):
    item = {'revision': row['seq'], 'seq': row['seq'], 'deleted': bool(row['deleted'])}
    if not row['path']:
        return dict(item, kind='vault', slug=row['slug'], name=row['name'])
    return dict(item, kind='file', vault=row['slug'], path=row['path'], encoding='base64', body=row['body'])


class Database:
    def __init__(self, config_dir, root, allowed):
        self.allowed = allowed
        self.link = cloudflare_link.Link(config_dir)
        self.path = root / vault_store.STATE / 'cloudflare.json'

    def saved(self):
        if not self.path.exists():
            return {}
        return vault_store._read_json(self.path) or {'broken': True}

    def status(self):
        state = self.link.state()
        account = self.link.account(state) or {}
        saved = self.saved()
        login = state.get('signIn') or {}
        permitted = cloudflare_link.VAULT_SCOPE in str(login.get('scope')).split()
        return {'account': account.get('id'), 'name': account.get('name'), 'permitted': permitted,
                'signedInAt': login.get('at'), 'accountsChecked': 'accounts' in state or bool(state.get('error')),
                'signedIn': self.link.signed_in(state), 'paused': self.link.paused(state),
                'notice': state.get('notice'), 'configured': bool(saved.get('ready')),
                'mismatch': bool(saved and saved.get('account') != account.get('id'))}

    def _api(self, account, suffix, payload=None):
        if not self.allowed():
            raise cloud_worker.WorkerError('Cloud vaults are unavailable here.')
        if not isinstance(account, str) or not re.fullmatch('[0-9a-f]{32}', account) or (self.link.account() or {}).get('id') != account:
            raise cloud_worker.WorkerError('Reconnect the Cloudflare account you chose for vaults.')
        try:
            token = self.link.token()
            if (self.link.account() or {}).get('id') != account:
                raise cloud_worker.WorkerError('The Cloudflare account changed. Check the account and try again.')
            url = f'{cloudflare_builds.CF_API}/accounts/{account}/d1/database{suffix}'
            reply = cloudflare_builds.api_json(url, token, opener=self.link.opener, payload=payload)
        except cloudflare_link.CloudflareError as exc:
            raise cloud_worker.WorkerError(str(exc)) from None
        except cloudflare_builds.ApiError as exc:
            if exc.status in (401, 403):
                raise cloud_worker.WorkerError('Reconnect Cloudflare and allow D1 Write for vaults.') from None
            raise cloud_worker.WorkerError('Cloudflare could not reach the vault database. Check D1 and try again.') from None
        if not isinstance(reply, dict) or reply.get('success') is not True or reply.get('result') is None:
            raise cloud_worker.WorkerError('Cloudflare did not confirm the vault request. Try again.')
        return reply['result']

    def _query(self, db, sql, *params):
        identifier = db.get('id')
        if not isinstance(identifier, str) or not UUID.fullmatch(identifier):
            raise cloud_worker.WorkerError('Check the orc-vaults database in Cloudflare.')
        rows = self._api(db['account'], f'/{identifier}/query', {'sql': sql, 'params': list(params)})
        if (not isinstance(rows, list) or not rows or not isinstance(rows[0], dict)
                or not rows[0].get('success') or not isinstance(rows[0].get('results'), list)):
            raise cloud_worker.WorkerError('Cloudflare did not confirm the vault query. Try again.')
        return rows[0]['results']

    def setup(self, account):
        status = self.status()
        if not account or status['mismatch'] or status['account'] != account or not status['permitted']:
            raise cloud_worker.WorkerError('Check the connected Cloudflare account and allow D1 Write.')
        db = self.saved()
        if not db:
            found = self._api(account, '?name=' + NAME)
            if not isinstance(found, list) or not all(isinstance(row, dict) for row in found):
                raise cloud_worker.WorkerError('Cloudflare did not return the list of databases. Try again.')
            match = next((row for row in found if row.get('name') == NAME), None)
            if match is None:
                created = self._api(account, '', {'name': NAME})
                if not isinstance(created, dict) or created.get('name') != NAME or not UUID.fullmatch(created.get('uuid') or ''):
                    raise cloud_worker.WorkerError('Check whether Cloudflare created orc-vaults before trying again.')
                db = {'account': account, 'id': created['uuid'], 'ready': False}
                # Only finish a partial setup on the database this computer created.
                cloud_worker.write_json(self.path, db)
            else:
                db = {'account': account, 'id': match.get('uuid')}
        if db.get('ready') is False:
            self._query(db, SCHEMA)
            self._query(db, PURGE)
        # A name alone is never permission to alter an existing database.
        schema = self._query(db, "SELECT name FROM sqlite_master WHERE name IN ('orc_vaults_v1','orc_vaults_delete')")
        if len(schema) != 2:
            raise cloud_worker.WorkerError('orc-vaults already exists but is not ready. Finish setup on the first computer.')
        self.listed(db)
        cloud_worker.write_json(self.path, dict(db, ready=True))

    def listed(self, db):
        # Reserve deleted ids so an offline machine can never merge old files
        # into a new vault with the same display name.
        return self._query(db, "SELECT slug, name, deleted FROM orc_vaults_v1 WHERE path=''")

    def changes(self, db, after):
        rows = self._query(db, CHANGES, str(after))
        return {'changes': [_change(row) for row in rows], 'more': bool(rows)}

    def push(self, db, changes):
        answers = []
        for change in changes:
            slug, path = change.get('slug') or change.get('vault'), change.get('path', '')
            body = change.get('body')
            if change.get('encoding') == 'utf8':
                body = base64.b64encode(body.encode()).decode('ascii')
            name = '' if change['deleted'] else change.get('name') or ''
            rows = self._query(db, SAVE, slug, path, name, body or '',
                               str(int(change['deleted'])), str(change['base']))
            if rows:
                answers.append({'status': 'applied', 'revision': rows[0]['seq']})
            else:
                rows = self._query(db, 'SELECT * FROM orc_vaults_v1 WHERE slug=? AND path=?', slug, path)
                if not rows and path:
                    answers.append({'status': 'gone'})
                else:
                    answers.append({'status': 'conflict', 'current': _change(rows[0]) if rows else None})
                if not path:
                    break  # Resolve a vault collision before sending any of its files.
        return {'results': answers}
