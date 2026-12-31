"""Watching Test it for me (ui/qa_tester.py), and taking over from it.

`Live` sends whoever watches the page Orc is testing: a picture each time it
changes, where Orc points and what it is doing. Nothing they do there reaches
the page until they take control.

`Controls` says whose page it is. While a person has it the agent's next tool
call waits and the test's clock stands still. Once they give it back, the page
is put back where Orc left it.
"""
import base64
import contextlib
import json
import math
import threading
import time

import qa_hub

TICK = 0.25
# A test nobody touches or gives back ends, or a closed window would leave its
# agent and browser running.
HOLD_SECONDS = 30 * 60
MAX_TEXT = 4000
IDLE = "You had control for 30 minutes without using it, so Orc ended the test."
PUT_BACK = ("The person watching took control of the page and has given it back, so nothing was done for this call. Orc opened "
            "the page again where you left it: what you had typed or opened there is gone, and what they did is not something "
            "you saw. `look`, then do the step you were on again from its start.")
HANDS = {"move": ("x", "y"), "down": ("x", "y", "clicks"), "up": ("x", "y", "clicks"), "wheel": ("x", "y", "dx", "dy"),
         "key": ("key",), "text": ("text",), "choose": ("index",), "back": (), "forward": (), "reload": ()}


class ToolError(Exception):
    """Something the tester is told, so it can try another way."""


def hand_command(message):
    """One thing a person did to the page, as the browser takes it, or None."""
    fields = HANDS.get(message.get("kind")) if isinstance(message.get("kind"), str) else None
    if fields is None:
        return None
    command = {"do": "hand", "kind": message["kind"]}
    for field in fields:
        value = message.get(field)
        if field in ("key", "text"):
            if not isinstance(value, str) or not 0 < len(value) <= MAX_TEXT:
                return None
        elif isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            return None
        elif field in ("clicks", "index"):
            value = max(0, min(int(value), 3 if field == "clicks" else 10_000))
        else:
            value = max(-10_000, min(value, 10_000))
        command[field] = value
    return command


class Controls:
    """Whose page it is: Orc's (`state` is None), or the person's."""

    def __init__(self, test):
        self.test = test
        self.turn = threading.Condition()
        self.state = None       # None, pausing, yours or returning
        self.busy = False       # Orc is part way through something on the page
        self.used = False       # the person changed the page, and Orc has not heard
        self.since = self.touched = 0

    @contextlib.contextmanager
    def orcs(self, page, waiting):
        """One tool call, made once the page is Orc's. `page` is whether it
        uses the page, and `waiting` is called while it waits."""
        while True:
            with self.turn:
                if not self.test.going():
                    raise ToolError("The test has ended.")
                if self.state is None:
                    if page and self.used:
                        self.used = False
                        raise ToolError(PUT_BACK)
                    self.busy = page
                    break
                self.turn.wait(TICK)
            waiting()
        try:
            yield
        finally:
            with self.turn:
                self.busy = False
                if self.state == "pausing":
                    with contextlib.suppress(ToolError):
                        self._hold()

    def _hold(self):
        try:
            self.test.browser.ask({"do": "hold"})
            self.state = "yours"
        except ToolError:
            self.state = None
            raise
        finally:
            self.touched = time.monotonic()
            self.turn.notify_all()

    def take(self):
        """Stops Orc at its next move, or now when it is between two."""
        with self.turn:
            if not self.test.going() or not self.test.browser:
                raise ToolError("Orc is not testing this.")
            if self.state is None:
                self.since = time.monotonic()
                self.state = "pausing"
                if not self.busy:
                    self._hold()

    def give_back(self):
        with self.turn:
            if self.state != "yours":
                # Not handed over yet: Orc carries on.
                self.state = None if self.state == "pausing" else self.state
                return
            self.state = "returning"
        used = True
        try:
            used = self.test.browser.ask({"do": "resume"}).get("used", True)
        finally:
            with self.turn:
                self.used = self.used or used
                if self.used:
                    # What Orc saw before is not on the page any more.
                    self.test.seen_page = False
                self.test.deadline += time.monotonic() - self.since
                self.state = None
                self.turn.notify_all()

    def hand(self, message):
        """Passes on what the person did, while the page is theirs."""
        command = hand_command(message)
        with self.turn:
            if command is None or self.state != "yours" or not self.test.going():
                return {}
            self.touched = time.monotonic()
            return self.test.browser.ask(command)

    def idle(self):
        return self.state == "yours" and time.monotonic() - self.touched > HOLD_SECONDS


class Live:
    """What a test shows the windows that watch it."""

    def __init__(self, test):
        self.test = test
        self.changed = threading.Condition()
        self.browser = None
        self.viewers = 0
        self._clear()

    def _clear(self):
        self.frame = self.size = self.cursor = self.page = None

    def attach(self, browser):
        with self.changed:
            self.browser = browser
            if self.viewers:
                browser.tell({"do": "watch", "on": True})

    def _count(self, change):
        with self.changed:
            before, self.viewers = self.viewers, self.viewers + change
            if bool(before) != bool(self.viewers):
                if not self.viewers:
                    self._clear()
                if self.browser:
                    self.browser.tell({"do": "watch", "on": bool(self.viewers)})

    def heard(self, event):
        """Something the browser said on its own."""
        with self.changed:
            if event["event"] == "frame":
                self.frame = base64.b64decode(event["image"])
                self.size = [event["width"], event["height"]]
            elif event["event"] == "cursor":
                presses = (self.cursor or {}).get("presses", 0) + bool(event.get("press"))
                self.cursor = {"x": event["x"], "y": event["y"], "presses": presses}
            elif event["event"] == "page":
                self.page = event["path"]
            self.changed.notify_all()

    def show(self, ws):
        """Serves one window until it closes or the test ends."""
        self._count(1)
        sender = threading.Thread(target=self._send, args=(ws,), daemon=True, name="orc-qa-live")
        sender.start()
        try:
            while (message := ws.recv()) is not None:
                try:
                    data = json.loads(message[1])
                except ValueError:
                    continue
                if isinstance(data, dict):
                    self._told(ws, data)
        finally:
            ws.close()
            sender.join()
            self._count(-1)

    def _told(self, ws, data):
        controls = self.test.controls
        try:
            if data.get("type") == "take":
                controls.take()
            elif data.get("type") == "resume":
                controls.give_back()
            elif data.get("type") == "hand":
                select = controls.hand(data).get("select")
                if select:
                    ws.send_json({"type": "select", **select})
        except ToolError as error:
            ws.send_json({"type": "problem", "text": qa_hub.sentence(str(error))})

    def _send(self, ws):
        """The newest state and picture. A slow window misses the ones between."""
        said = shown = None
        while not ws.closed:
            with self.changed:
                if self.frame is shown:
                    self.changed.wait(TICK)
                frame = self.frame
                state = json.dumps({"type": "state", "tester": self.test.view(), "page": self.page,
                                    "size": self.size, "cursor": self.cursor})
            if state != said:
                ws.send(0x1, state.encode())
                said = state
            if frame is not shown:
                if frame:
                    ws.send(0x2, frame)
                shown = frame
            if self.test.state == "done":
                return ws.close()
