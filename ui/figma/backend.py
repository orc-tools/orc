"""Orc's Figma, the server half: what Chat's Figma card and a run's Design tab
show, Connect Figma, and the Figma check's measurements under
Checks.

Orc does not read a run's frames: the run's agent does, with Figma's MCP server,
and keeps what it read with ``orc-figma`` (``figma_design.py``). This only reads
those files. Automations read a file's comments by asking Claude
(``figma_comments.py``). Connecting is ``figma_login.py``'s, and opens a browser,
so only Orc on this Mac may press it.
"""
from __future__ import annotations

import json
import re
import subprocess

from pathlib import Path

import run_checks

from . import figma_comments as comments
from . import figma_design as design
from . import figma_login as login

RUN_ROUTE = re.compile(r"/api/figma/runs/([A-Za-z0-9][A-Za-z0-9._-]{0,120})(/design)?")
LOGIN_ROUTE = "/api/figma/login"
ACTIONS = ("connect", "cancel", "connected", "carry-on")
FINISHED = ("merged", "cancelled")


class Service:
    def __init__(self, context):
        self.context = context
        self.logins = login.Logins(context["config_dir"], context["home"])

    def _run(self, run_id):
        run_dir = Path(self.context["runs_dir"]()) / run_id
        meta = self.context["run_meta"](run_id) if (run_dir / "meta.json").is_file() else None
        return (run_dir, meta) if isinstance(meta, dict) else (None, None)

    def _preview(self):
        return bool(self.context.get("is_preview", lambda: False)() or self.context.get("is_demo", lambda: False)())

    def card(self, run_id):
        """GET /api/figma/runs/<id>: Chat's Figma card. ``signIn`` is set while
        the run waits for Figma, which it does only when its agent said so: a
        login that was never connected holds nothing up."""
        run_dir, meta = self._run(run_id)
        if run_dir is None:
            return None
        data = design.card(run_dir, keep=not self._preview())
        agent, account = login.run_agent(run_dir, meta)
        said = data["signIn"]
        if said and not said.get("cleared"):
            if not said.get("lapsed") and not self._preview():
                # Once per ask, so connecting again is not undone by this file.
                self.logins.lapse(agent, account)
                said = {**said, "lapsed": True}
                design.write_json(design.folder(run_dir) / design.SIGN_IN, said)
            state = self.logins.state(agent, account, meta.get("repoPath"))
            data["signIn"] = {**{key: said.get(key) for key in ("reason", "at")}, **state}
        else:
            data["signIn"] = None
            state = self.logins.state(agent, account, meta.get("repoPath"))
        data["connected"] = state["state"] in ("connected", "lapsed", "unknown")
        return data

    def design(self, run_id):
        """GET /api/figma/runs/<id>/design: the run's Design tab."""
        run_dir, meta = self._run(run_id)
        if run_dir is None:
            return None
        links = design.run_links(run_dir) if self._preview() else design.keep_links(run_dir)
        return {**design.design_payload(run_dir, links),
                "connection": self.logins.state(*login.run_agent(run_dir, meta), meta.get("repoPath"))}

    def say(self, run_id, slug, says, press=None):
        """POST /api/figma/runs/<id>/design: what the user said on lines of the
        tab, which has already sent the run the same words. Keeping a line
        settles it and writing on it opens it again, so the check hears both
        here and Ship agrees."""
        run_dir, meta = self._run(run_id)
        if run_dir is None:
            return None
        if meta.get("status") in FINISHED:
            raise design.FigmaError("This run has finished, so it can't take changes.")
        if slug not in design.frame_slugs(run_dir):
            raise design.FigmaError("This frame is no longer in the run. Open the tab again.")
        design.hear(run_dir, slug, says, press)
        design.report(run_checks, run_dir, slug)
        return self.design(run_id)

    def status(self):
        """Account & devices: each login and whether it can read Figma."""
        return {"logins": self.logins.rows()}

    def comments(self, file, since):
        """What was written on a file after ``since``, for Automations."""
        return comments.newer(self.logins, file, since)

    def carry_on(self, run_id, connected=False):
        """Stop waiting: the user signed in (``connected``) or goes on without Figma."""
        run_dir, meta = self._run(run_id)
        if run_dir is None:
            raise design.FigmaError("No such run.")
        if connected:
            self.logins.confirm(*login.run_agent(run_dir, meta))
        design.write_json(design.folder(run_dir) / design.SIGN_IN,
                          {"cleared": True, "connected": connected, "at": design.now()})
        return self.card(run_id)

    def check_details(self, run_dir, rows):
        """Differences, pictures and answers under Checks, keyed by check id."""
        found = {}
        for row in rows or []:
            check_id = str(row.get("id") or "")
            slug = check_id[len(design.CHECK_PREFIX):]
            if check_id.startswith(design.CHECK_PREFIX) and slug in design.frame_slugs(run_dir):
                found[check_id] = design.details(run_dir, slug)
        return found

    def handle(self, handler, method, path):
        match = RUN_ROUTE.fullmatch(path)
        if not match and path != LOGIN_ROUTE:
            return False
        run_id, tab = match.groups() if match else (None, None)
        if method == "GET":
            try:
                data = self.status() if not run_id else self.design(run_id) if tab else self.card(run_id)
            except (design.FigmaError, ValueError, TypeError, AttributeError, KeyError) as error:
                return self.respond(handler, 409, {"error": "This run's Figma files could not be read: %s" % error})
            return self.respond(handler, 200 if data is not None else 404, data or {"error": "No such run."})
        if method != "POST":
            handler.send_error(405)
            return True
        if tab:
            return self._handle_say(handler, run_id)
        data = handler.read_json_object(4 * 1024)
        if data is None or data.get("action") not in ACTIONS or (not run_id and data["action"] == "carry-on"):
            return self.respond(handler, 400, {"error": "action must be one of %s" % ", ".join(ACTIONS)})
        action = data["action"]
        if action != "carry-on":
            # These open a browser on this Mac, or say what happened there.
            if self._preview():
                return self.respond(handler, 409, {"error": "Connect Figma from Orc itself, not from a preview."})
            if not handler._secret_entry_local():
                return self.respond(handler, 403, {"error": "Connect Figma from Orc on this computer."})
        try:
            if run_id and action in ("connected", "carry-on"):
                return self.respond(handler, 200, self.carry_on(run_id, connected=action == "connected"))
            if run_id:
                run_dir, meta = self._run(run_id)
                if run_dir is None:
                    return self.respond(handler, 404, {"error": "No such run."})
                target = login.run_agent(run_dir, meta)
            else:
                target = (str(data.get("agent") or ""), str(data.get("account") or ""))
            if action == "connect":
                self.logins.connect(*target)
            elif action == "cancel":
                self.logins.cancel()
            else:
                self.logins.confirm(*target)
        except (design.FigmaError, OSError, subprocess.SubprocessError) as error:
            return self.respond(handler, 409, {"error": str(error)})
        return self.respond(handler, 200, self.card(run_id) if run_id else self.status())

    def _handle_say(self, handler, run_id):
        data = handler.read_json_object(64 * 1024)
        if data is None or data.get("action") != "say":
            return self.respond(handler, 400, {"error": "action must be say"})
        if self._preview():
            return self.respond(handler, 409, {"error": "Answer in Orc itself, not from a preview."})
        try:
            body = self.say(run_id, str(data.get("frame") or ""), data.get("says"), data.get("press"))
        except (design.FigmaError, run_checks.CheckError, OSError) as error:
            return self.respond(handler, 409, {"error": str(error)})
        return self.respond(handler, 200 if body is not None else 404, body or {"error": "No such run."})

    @staticmethod
    def respond(handler, status, body):
        handler._respond(status, json.dumps(body).encode(), "application/json")
        return True
