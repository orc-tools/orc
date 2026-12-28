"""Action bars built ahead of the page that shows them.

Building a run's Ship bar runs Git and the delivery-authority check, which
takes a second or two. This keeps the last build for each run, so the page
draws the bar at once and checks it afterwards.

Each build is kept under a stamp: the caller's cheap fingerprint of what the
run itself can change about its bar. A kept bar is drawn only while that
stamp still holds, so a bar never redraws the state its own click just left.
What the stamp cannot see (Git state, other runs) is caught by the page,
which asks for a fresh build's version after it draws and reloads the bar
when that differs.
"""
import hashlib
import threading
from dataclasses import dataclass
from typing import NamedTuple, Optional


class Bar(NamedTuple):
    stamp: object
    body: Optional[bytes]   # None when the build offered no bar
    version: str            # "" when the build offered no bar


def version_of(body):
    return hashlib.sha256(body).hexdigest()[:16] if body else ""


class Pending(NamedTuple):
    stamp: object
    done: threading.Event


@dataclass(eq=False)
class RunState:
    """A new instance for each build, retaining the last bar until it finishes."""
    bar: Optional[Bar] = None
    pending: Optional[Pending] = None

    def kept(self, stamp):
        if stamp is not None and self.bar is not None and self.bar.stamp == stamp:
            return self.bar
        return None


class PrebuiltBars:
    def __init__(self):
        self._lock = threading.Lock()
        self._runs = {}

    def built(self, run_id, stamp):
        """Whether a build already ran under this stamp, bar or no bar."""
        with self._lock:
            state = self._runs.get(run_id)
            return state is not None and state.kept(stamp) is not None

    def building(self, run_id):
        """Whether the latest build of this run is still running."""
        with self._lock:
            state = self._runs.get(run_id)
            return state is not None and state.pending is not None

    def _load(self, run_id, stamp_of, build, *, refresh):
        with self._lock:
            first = state = self._runs.setdefault(run_id, RunState())
        waited = False
        while state is not None:
            # Reading the queue can take time. If a newer build started during
            # that read, sample again before deciding which build to replace.
            stamp = stamp_of()
            with self._lock:
                latest = self._runs.get(run_id)
                if latest is not state:
                    state = latest
                    continue
                current = state.pending
                # A completed build started after this call is fresh enough
                # even for a version check. Never use its unfinished result.
                if not refresh or (state is not first and current is None):
                    bar = state.kept(stamp)
                    if bar is not None and bar.body:
                        return bar, None if waited and current is None else bar.version
                if current is not None and current.stamp == stamp:
                    pending = None
                else:
                    # A queued merge can draw without waiting for an old check.
                    pending = Pending(stamp, threading.Event())
                    self._runs[run_id] = RunState(state.bar, pending)
                    if current is not None:
                        current.done.set()
            if pending is None:
                current.done.wait()
            else:
                bar = self._build(run_id, pending, build)
                if bar is not None:
                    return bar, None
            waited = True
            with self._lock:
                state = self._runs.get(run_id)
        # The watcher dropped this run while it was being read or built.
        return Bar(None, None, ""), None

    def _build(self, run_id, pending, build):
        """Return a bar only if this build still owns the run when it finishes."""
        # A failed build still counts as tried for the watcher.
        bar = Bar(pending.stamp, None, "")
        try:
            body = build() or None
            bar = Bar(pending.stamp, body, version_of(body))
        finally:
            with self._lock:
                state = self._runs.get(run_id)
                owner = state is not None and state.pending is pending
                if owner:
                    state.pending = None
                    state.bar = bar if pending.stamp is not None else None
                pending.done.set()
        return bar if owner else None

    def shown(self, run_id, stamp_of, build):
        """Only a previously built bar needs a version check after drawing."""
        bar, version = self._load(run_id, stamp_of, build, refresh=False)
        return bar.body, version

    def fresh(self, run_id, stamp_of, build):
        """Use a check that started after this call, even if one just finished."""
        bar, _ = self._load(run_id, stamp_of, build, refresh=True)
        return bar.version

    def keep_only(self, run_ids):
        """Forget every run not named, such as one that left the gate."""
        wanted = set(run_ids)
        with self._lock:
            for run_id in set(self._runs) - wanted:
                state = self._runs.pop(run_id)
                if state.pending is not None:
                    state.pending.done.set()
