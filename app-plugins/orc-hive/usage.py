"""Tokens and dollars as time passes.

Orc keeps a total for every run and no series, so once a minute this adds the
runs up and writes down what came in since the minute before. The board draws
its lines from that and says when it began.
"""
from datetime import datetime
import secrets
import threading
import time

from app_plugins import atomic_json
import orc_crypto

USAGE_DOMAIN = 'orc-hive:usage'

EVERY = 60
# What the lines on the board reach back to, and how much time each point on them stands for.
WINDOW = 6 * 3600
POINT = 300
# After a longer gap nobody can say when what came in was used, only that it was today.
GAP = 600


def day_of(when):
    return datetime.fromtimestamp(when).date().isoformat()


def midnight(when):
    return datetime.fromtimestamp(when).replace(hour=0, minute=0, second=0, microsecond=0).timestamp()


def total(rows):
    """Add the usage of several runs or several computers."""
    models = {}
    count = cost = 0
    for row in rows:
        count += row['tokens']
        cost += row['cost'] or 0
        for model, tokens in row['models'].items():
            models[model] = models.get(model, 0) + tokens
    return {'tokens': count, 'cost': cost, 'models': models}


class Usage:
    """``read_year(year)`` answers as GET /api/year-in-review/usage does."""

    def __init__(self, folder, read_year, now=time.time, *, encryption_key=lambda: None, on_save=None):
        self.path = folder / 'usage.json'
        self.read_year, self.now = read_year, now
        self.encryption_key = encryption_key
        self.on_save = on_save
        self.lock = threading.Lock()
        self.sampling = threading.Lock()
        self.asked = None
        self.runs = {}
        try:
            key = self.encryption_key()
            kept, was_enc = orc_crypto.read_maybe_encrypted_json(self.path, USAGE_DOMAIN, key)
            # Without a source, even the last reading could be another computer's.
            self.source, self.others = kept['source'], kept['others']
            self.last, self.today, self.minutes = kept['last'], kept['today'], kept['minutes']
            if key is not None and not was_enc:
                self._write_locked()
        except (OSError, ValueError, KeyError, TypeError, orc_crypto.CryptoError):
            self.source, self.others = secrets.token_hex(16), {}
            self.last, self.today, self.minutes = None, None, []

    def _write_locked(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        payload = {'source': self.source, 'others': self.others,
                   'last': self.last, 'today': self.today, 'minutes': self.minutes}
        key = self.encryption_key()
        if key is not None:
            orc_crypto.write_maybe_encrypted_json(self.path, payload, USAGE_DOMAIN, key)
        else:
            atomic_json(self.path, payload)

    def snapshot(self):
        """Share only the growth, never the lifetime counts used to measure it."""
        with self.lock:
            histories = dict(self.others)
            if self.today:
                histories[self.source] = {'at': self.last['at'], 'today': self.today, 'minutes': self.minutes}
            return histories or None

    def merge(self, _base, local, remote):
        # Each computer is the only writer of its own history. Never combine two
        # copies of it, even if both computers sampled in the same second.
        histories = dict(remote)
        if self.source in local:
            histories[self.source] = local[self.source]
        now = self.now()
        cutoff = min(midnight(now), now - WINDOW)
        return {key: row for key, row in histories.items() if row['at'] >= cutoff}

    def apply_synced(self, payload):
        with self.lock:
            # A sample may have finished while Connect was writing the snapshot.
            self.others = {key: row for key, row in payload.items() if key != self.source}
            self._write_locked()

    def tick(self):
        """Takes a sample when the last one is a minute old. The server's watch loop
        calls this, so the reading happens on a thread of its own."""
        now = self.now()
        if self.asked is not None and 0 <= now - self.asked < EVERY:
            return
        self.asked = now
        threading.Thread(target=self.sample, name='orc-hive-usage', daemon=True).start()

    def sample(self):
        # The first reading after an upgrade can take longer than a minute.
        if not self.sampling.acquire(blocking=False):
            return
        try:
            # Orc files a run under the year it started in, and one can work through New Year.
            year = datetime.fromtimestamp(self.now()).year
            runs = {**self.read_year(year - 1)['runs'], **self.read_year(year)['runs']}
            with self.lock:
                self.runs = runs
                self._add(self.now(), total(runs.values()))
                self._write_locked()
            if callable(self.on_save):
                self.on_save()
        finally:
            self.sampling.release()

    def _add(self, now, totals):
        last, self.last = self.last, {**totals, 'at': now}
        since = now - last['at'] if last else None
        steady = since is not None and 0 < since <= GAP
        if not self.today or self.today['date'] != day_of(now):
            self.today = {'date': day_of(now), 'since': midnight(now) if steady else now,
                          'tokens': 0, 'cost': 0, 'models': {}}
            if not steady:
                return
        if since is None or since <= 0:
            return
        # Totals only fall when runs are deleted, and that is not use.
        tokens, cost = (max(0, totals[key] - last[key]) for key in ('tokens', 'cost'))
        # Earlier snapshots may still be in use by Connect or the board.
        models = dict(self.today['models'])
        for model, count in totals['models'].items():
            used = count - last['models'].get(model, 0)
            if used > 0:
                models[model] = models.get(model, 0) + used
        self.today = {**self.today, 'tokens': self.today['tokens'] + tokens,
                      'cost': self.today['cost'] + cost, 'models': models}
        self.minutes = [row for row in self.minutes if row[0] > now - WINDOW] + [[now, since, tokens, cost]]

    def view(self, *, local=False):
        """Today so far, and the lines of the last hours with their oldest point first.

        ``rate`` is tokens a minute over the last few minutes, or None when nothing
        was sampled then. ``rates`` and ``costs`` have a point for every five minutes
        since ``from``: tokens a minute, and what today had cost by then."""
        now = self.now()
        histories = [row for source, row in (self.snapshot() or {}).items() if not local or source == self.source]
        date = day_of(now)
        days = [row['today'] for row in histories if row['today']['date'] == date]
        if not days:
            return None
        today = total(days)
        since = min(day['since'] for day in days)
        series = [[row for row in history['minutes'] if now - WINDOW < row[0] <= now] for history in histories]
        began = max(now - WINDOW, min((at - seconds for rows in series for at, seconds, _, _ in rows), default=now))
        first, last = int(began // POINT), int(now // POINT)
        # Add rates, not elapsed times: two computers working for a minute
        # together used one minute of wall time. Spread gaps over their duration.
        rates, recent = {}, []
        amounts = [0] * (last - first + 1)
        for minutes in series:
            window = [row for row in minutes if row[0] > now - POINT]
            if window:
                recent.append(sum(row[2] for row in window) / sum(row[1] for row in window) * 60)
            points = [[0, 0] for _ in amounts]
            for at, seconds, tokens, cost in minutes:
                for mark in range(max(first, int((at - seconds) // POINT)), int(at // POINT) + 1):
                    covered = min(at, (mark + 1) * POINT) - max(at - seconds, mark * POINT)
                    points[mark - first][0] += covered
                    points[mark - first][1] += tokens * covered / seconds
                    amounts[mark - first] += cost * covered / seconds
            for i, (seconds, tokens) in enumerate(points):
                if seconds:
                    rates[i] = rates.get(i, 0) + tokens / seconds * 60
        spent, costs = today['cost'], []
        for mark in range(last, first - 1, -1):
            if (mark + 1) * POINT <= since:
                break
            costs.append(round(max(0, spent), 2))
            spent -= amounts[mark - first]
        return {'since': since, 'whole': since == midnight(now), 'tokens': today['tokens'],
                'cost': round(today['cost'], 2), 'models': today['models'], 'from': began,
                'rate': round(sum(recent)) if recent else None,
                'rates': [round(rates[i]) for i in sorted(rates)], 'costs': costs[::-1]}
