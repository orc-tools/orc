"""Who works on each run, and on what.

Reading a crew means reading a transcript, which can take a second while the
computer is busy. So each request brings only a few crews up to date, the ones
read longest ago first, and answers with what is known about the others.
"""
import threading
import time

# How long one request may read for, in seconds. It always finishes the crew it is on.
BUDGET = 0.15
# A crew at work is read again after this many seconds, and one at rest after this many.
WORKING, RESTING = 6, 300
# Finished helpers a run keeps besides the ones at work.
FINISHED = 12


def crew_of(factory, waterfall):
    """The parts of GET /api/runs/<id>/factory and /waterfall that show in town.
    A run at rest has no ``waterfall``."""
    # A subagent that was cut off says for good that it is running, and at rest nobody is.
    helpers = [{'id': agent.get('id'), 'name': agent.get('name'), 'role': agent.get('role'), 'model': agent.get('model'),
                'tokens': agent.get('tokens'), 'working': waterfall is not None and agent.get('status') == 'running'}
               for agent in factory.get('subagents') or ()]
    helpers += [{'id': task.get('taskId'), 'name': task.get('title'), 'role': task.get('role'), 'model': task.get('model'),
                 'tokens': task.get('tokens'), 'working': task.get('state') in ('launching', 'running')}
                for task in factory.get('tasks') or ()]
    finished = [helper for helper in helpers if not helper['working']][-FINISHED:]
    now = ((waterfall or {}).get('work') or {}).get('now') or {}
    return {'model': factory.get('model'), 'effort': (factory.get('effort') or {}).get('level'), 'doing': now.get('kind'),
            'helpers': [helper for helper in helpers if helper['working'] or helper in finished]}


class Crews:
    def __init__(self, read_factory, read_waterfall, clock=time.monotonic):
        self.read_factory, self.read_waterfall, self.clock = read_factory, read_waterfall, clock
        self.lock = threading.Lock()
        self.known = {}  # run id: (when it was read, whether it was working then, its crew)

    def read(self, runs, working):
        """({run id: crew}, how many of ``runs`` are still unknown). The ones in
        ``working`` are read more often, and only they are asked what they are doing."""
        # Another window that is reading right now reads for this one too.
        if self.lock.acquire(blocking=False):
            try:
                self._refresh(runs, working)
            finally:
                self.lock.release()
        known = self.known
        crews = {run: known[run][2] for run in runs if run in known}
        return crews, len(runs) - len(crews)

    def _refresh(self, runs, working):
        start = self.clock()
        known = {run: entry for run, entry in self.known.items() if run in runs}

        def due(run):
            if run not in known:
                return float('-inf')
            when, worked, _ = known[run]
            # One that has just stopped still shows helpers at work.
            return when + (WORKING if worked or run in working else RESTING)

        for run in sorted(runs, key=due):
            if due(run) > start or self.clock() - start > BUDGET:
                break
            busy = run in working
            try:
                crew = crew_of(self.read_factory(run), self.read_waterfall(run) if busy else None)
            except Exception:  # A run can be deleted while it is read, and the next request asks again.
                crew = known[run][2] if run in known else crew_of({}, None)
            known[run] = (self.clock(), busy, crew)
        self.known = known
