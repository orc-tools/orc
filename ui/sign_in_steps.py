"""Ticks the steps that ask the user to sign in to something, once Orc is.

Finding out whether a sign-in works can take a trip to its service, such as to
renew one that ran out. So Orc looks on a thread of its own, when Chat shows a
run (``look``) and as soon as somebody finishes signing in (``look_everywhere``).
Only an agent's command waits for the answer (``check``).
"""
from __future__ import annotations

import functools
import math
import sys
import threading
import time

import manual_steps
import sign_ins
import stat_cache

# How long a look at a run stands while its Chat stays open. Signing in from
# Orc looks at every run at once, so this only finds what changed elsewhere.
LOOK_SECONDS = 60.0
LOOKS_MAX = 256


class SignInSteps:
    def __init__(self, known, run_dir, open_runs, ticked, clock=time.monotonic):
        """``known()`` lists the sign-ins as sign_ins.py describes them,
        ``run_dir(run_id)`` is a run's folder, ``open_runs()`` lists the runs
        with a step left, and ``ticked(run_ids)`` hears where Orc ticked one."""
        self.known, self.run_dir, self.open_runs, self.ticked = known, run_dir, open_runs, ticked
        self.clock = clock
        self.lock = threading.Lock()
        # run id -> (the steps that waited at its last look, when to look again)
        self.looks = {}

    def _rows(self):
        """The sign-ins Orc knows, each asked no more than once. A plugin's
        malformed row is left out."""
        rows = []
        for row in self.known():
            try:
                rows.append({**row, "name": row["name"], "connection": sign_ins.clean(row["connection"]),
                             "signed_in": functools.cache(functools.partial(self._signed_in, row))})
            except (KeyError, TypeError, sign_ins.SignInError):
                continue
        return rows

    @staticmethod
    def _signed_in(row):
        try:
            return bool(row["signed_in"]())
        except Exception as error:  # a plugin's own; one that cannot say counts as signed out
            print("orc-ui: could not check the sign-in to %s: %s" % (row["name"], type(error).__name__), file=sys.stderr)
            return False

    def _waiting(self, run_id):
        return [step["id"] for step in manual_steps.steps(self.run_dir(run_id)) if manual_steps.waits_for_sign_in(step)]

    def look(self, run_id):
        """Chat is showing this run. Chat asks again every few seconds, so one
        look stands for a minute unless other steps wait by then."""
        waiting = self._waiting(run_id)
        with self.lock:
            if not waiting:
                self.looks.pop(run_id, None)
                return
            steps, again = self.looks.get(run_id, (None, 0.0))
            if steps == waiting and self.clock() < again:
                return
            stat_cache.keep_recent(self.looks, run_id, (waiting, math.inf), LOOKS_MAX)

        def work():
            try:
                self._tick([run_id])
            finally:
                with self.lock:
                    stat_cache.keep_recent(self.looks, run_id, (waiting, self.clock() + LOOK_SECONDS), LOOKS_MAX)
        self._start(work)

    def look_everywhere(self):
        """Somebody just signed Orc in to something."""
        self._start(lambda: self._tick(self.open_runs()))

    @staticmethod
    def _start(work):
        threading.Thread(target=work, name="sign-in-steps", daemon=True).start()

    def _tick(self, run_ids):
        waiting = [run_id for run_id in run_ids if self._waiting(run_id)]
        rows = self._rows() if waiting else []
        ticked = []
        for run_id in waiting:
            try:
                if manual_steps.tick_signed_in(self.run_dir(run_id), lambda step: sign_ins.signed_in_to(step, rows)):
                    ticked.append(run_id)
            except OSError as error:
                print("orc-ui: could not tick the sign-in step on %s: %s" % (run_id, error), file=sys.stderr)
        if ticked:
            self.ticked(ticked)

    def check(self, step):
        """What an agent hears before it leaves ``step``: the name of the
        sign-in it waits for, or None when Orc has no such one, whether Orc is
        signed in there now, and what else a step can wait for."""
        rows = self._rows()
        return {"name": sign_ins.shown_name(sign_ins.wanted(step, rows)),
                "signedIn": sign_ins.signed_in_to(step, rows) is not None,
                "known": sorted({sign_ins.host_of(row["connection"]) for row in rows})}
