"""A reviewer controls at most one generation of a pair per QA run."""
from contextlib import ExitStack
from pathlib import Path
import threading
import time
import uuid

import qa_recordings as films
import qa_reproduction as repro
import qa_steps

EXPIRED = "These copies were closed. Take over the recording again."
FIELDS = {
    "start": {"id"}, "demo": {"id"}, "test": {"branch"},
    "play": {"session", "delay", "actionId"},
    **{op: {"session"} for op in ("reset", "close", "save-demo", "save-test")},
}


class Generation:
    def __init__(self, info, launch):
        self.launch = launch
        self.info = info
        self.token = uuid.uuid4().hex
        self.touched = time.monotonic()
        self.stack = ExitStack()
        self.io = threading.RLock()
        self.action = self.delay = None
        self.done = False

    def close(self):
        with self.io:
            self.stack.close()

    def start(self, provider, project, recipe):
        self.spec = repro.takeover(provider, recipe)
        if (not self.spec or self.info["provider"] != films.digest(self.spec)
                or films.visible(self.spec, self.info["id"]) != self.info["control"]):
            raise repro.Blocked(repro.INVALID)
        self.driver = self.stack.enter_context(repro.prepare_pair(provider, project, self.info["commits"], recipe))
        if films.checkpoint(self.driver) != self.info["state"]:
            raise repro.Blocked("The starting state changed since the recording. Compare again in QA.")
        return self.response(self.driver.ready, ("image", "box"))

    def response(self, result, fields):
        sides = [{**{k: side[k] for k in fields if k in side}, "commit": commit}
                 for side, commit in zip(result["sides"], self.info["commits"])]
        return {"session": self.token, "sides": sides}

    def play(self, delay):
        films.regression(self.spec, self.info["recipe"], delay)
        try:
            result = films.observe(self.driver, delay)
            fields = ("image", "hit", "moved", "menu", "attempts", "passed", "status", "observed")
            response = self.response(result, fields)
        finally:
            self.close()
        self.delay = delay
        self.info["observations"] = films.trace(result, delay, self.spec["clickMs"])
        return {**response, "delay": delay, "explanation": result["explanation"],
                "firstDifference": result["firstDifference"]}


class Pairs:
    def __init__(self, runtime):
        self.runtime = runtime
        self.active = {}
        self.lock = threading.Lock()

    def discard(self, predicate):
        with self.lock:
            keys = [key for key, item in self.active.items() if predicate(key[0], item.touched)]
            removed = [self.active.pop(key) for key in keys]
        for pair in removed:
            pair.close()

    def command(self, run_id, owner, project, data):
        op = data.get("op")
        if not isinstance(op, str) or op not in FIELDS or not project:
            raise repro.Blocked(repro.INVALID)
        fields = FIELDS[op]
        if "launchId" in data:
            if op in ("start", "reset", "demo"):
                fields = fields | {"launchId"}
            elif op == "close":
                fields = {"launchId"}
        if (data.keys() != fields | {"action", "op"}
                or not all(isinstance(data[name], str) and 0 < len(data[name]) <= 1024
                           for name in fields - {"delay"})):
            raise repro.Blocked(repro.INVALID)
        run = Path(self.runtime["RUNS"]) / run_id
        if op == "test":
            return self.test(run, project, data["branch"])

        # Replace the generation before waiting on driver I/O. An in-flight
        # click can finish, but can never publish to a replacement session.
        key = (run_id, owner)
        with self.lock:
            previous = self.active.get(key)
            if "session" in data and (not previous or previous.token != data["session"]):
                raise repro.Blocked(EXPIRED)
            if op == "close":
                # A page can disappear while the driver is still starting,
                # before it knows the server-issued session token.
                if "launchId" in data and (not previous or previous.launch != data["launchId"]):
                    return {}
                del self.active[key]
            elif op in ("start", "reset", "demo"):
                info = previous.info if op == "reset" else films.resolve(
                    run, project, films.DEMO if op == "demo" else films.CHECKPOINT, data["id"])
                if info["project"] != films.identity(project):
                    raise repro.Blocked(films.STALE)
                pair = self.active[key] = Generation(info, data.get("launchId"))
                if op == "demo":
                    pair.action = "demo"
            elif op == "play":
                pair = previous
                if pair.action or not hasattr(pair, "driver"):
                    raise repro.Blocked("That action was already sent. Reset both copies to try again.")
                films.regression(pair.spec, pair.info["recipe"], data["delay"])
                pair.action = data["actionId"]
            else:
                if not previous.done:
                    raise repro.Blocked("Play both copies before saving.")
                case = films.regression(previous.spec, previous.info["recipe"], previous.delay)
                if op == "save-demo":
                    qa_steps.write_json(run / films.DEMO, {**previous.info, "delay": previous.delay})
                else:
                    qa_steps.write_json(run / films.CASE, case)
                previous.touched = time.monotonic()
                return films.saved(run)

        if op == "close":
            previous.close()
            return {}
        try:
            if previous and previous is not pair:
                previous.close()
            with pair.io:
                with self.lock:
                    if self.active.get(key) is not pair:
                        raise repro.Blocked(EXPIRED)
                if op != "play":
                    provider = repro.installed(self.runtime["APP_PLUGINS"], project)
                    recipe = repro.validate_recipe(provider, pair.info["recipe"])
                    response = pair.start(provider, project, recipe)
                if op in ("demo", "play"):
                    response = pair.play(pair.info["delay"] if op == "demo" else data["delay"])
                with self.lock:
                    if self.active.get(key) is not pair:
                        raise repro.Blocked(EXPIRED)
                    pair.done = op in ("play", "demo")
                    pair.touched = time.monotonic()
                return response
        except Exception as error:
            with self.lock:
                if self.active.get(key) is pair:
                    del self.active[key]
            pair.close()
            if isinstance(error, repro.Blocked):
                raise
            if type(error) is ValueError:
                raise repro.Blocked(str(error)) from None
            raise repro.Blocked(repro.NO_COPY) from None

    def test(self, run, project, branch):
        provider = repro.installed(self.runtime["APP_PLUGINS"], project)
        recipe = repro.validate_recipe(provider, films.read(run / repro.RECIPE))
        case = films.read(run / films.CASE)
        spec = repro.takeover(provider, recipe)
        if not spec or films.digest(case) != films.digest(films.regression(spec, recipe, case.get("delay"))):
            raise repro.Blocked(repro.INVALID)
        commit = repro.local_heads(project).get(branch)
        if not commit:
            raise repro.Blocked("Choose an available local branch.")
        # No historical pins in the case. Two fresh copies must agree.
        with repro.prepare_pair(provider, project, [commit, commit], recipe) as driver:
            films.checkpoint(driver)
            result = films.observe(driver, case["delay"])
            first, second = result["sides"]
            if result["firstDifference"] or first["passed"] != second["passed"]:
                raise repro.Blocked("The two test copies disagreed. Run the test again.")
            return {"passed": first["passed"], "commit": commit, "observed": first["observed"]}
