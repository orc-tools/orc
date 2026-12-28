"""QA window, step actions, terminal and per-window chat routes."""
import contextlib
import datetime
import json
import os
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit

import api_client
import keychain_secrets
import local_review
import project_settings
import mcp_inspect
import qa_access
import qa_chat
import qa_copies
import qa_recordings
import qa_reproduction
import qa_greg_actions
import qa_hub
import qa_linked
import qa_sandbox
import qa_sessions
import qa_setup_fix
import qa_steps
import qa_tester
import run_diff
import run_mcp
import run_terminal


QA_ROUTE = "qa"
QA_PHASE = "qa-hub"
QA_BRIEF = "inputs/qa.json"
QA_REVIEW = "qa/review.json"


def is_qa_run(meta):
    return isinstance(meta, dict) and meta.get("route") == QA_ROUTE


REVIEWED_PR_URL = re.compile(r"https://github\.com/([\w.-]+/[\w.-]+)/pull/(\d+)/?")


def is_reproduction(meta):
    return is_qa_run(meta) and meta.get("source") == "reproduction"


FRESH_SOURCE = "fresh"


def is_fresh_session(meta):
    """A QA session Open QA browser started on a project's main checkout:
    no agent, no worktree, steps only if the person adds them."""
    return is_qa_run(meta) and meta.get("source") == FRESH_SOURCE


def fresh_tool(meta):
    fresh = (meta.get("qa") or {}).get("fresh") if isinstance(meta.get("qa"), dict) else None
    return fresh.get("tool") if isinstance(fresh, dict) else None


def reviewed_pull_request(meta):
    """The pull request a code review run (/orc-review on a PR) reviews, or
    None. Its review writes QA steps too, so its QA window walks that PR."""
    if not isinstance(meta, dict) or meta.get("route") != local_review.ROUTE:
        return None
    review = meta.get("review") if isinstance(meta.get("review"), dict) else {}
    url = review.get("prUrl")
    match = REVIEWED_PR_URL.fullmatch(url) if isinstance(url, str) else None
    if not match:
        return None
    return {"url": url, "repo": match.group(1), "number": int(match.group(2)),
            "author": review.get("prAuthor") if isinstance(review.get("prAuthor"), str) else None,
            "title": review.get("prTitle") if isinstance(review.get("prTitle"), str) else None}


def qa_pull_request(meta):
    """The pull request a run's QA walks: a QA run's own, or the one a code
    review run reviews. None for any other run."""
    if is_qa_run(meta):
        pr = (meta.get("qa") or {}).get("pr") if isinstance(meta.get("qa"), dict) else None
        return pr if isinstance(pr, dict) else None
    return reviewed_pull_request(meta)


class Service:
    def __init__(self, runtime):
        self.runtime = runtime
        self.reproductions = qa_copies.Sessions(runtime)
        self.access = qa_access.Manager(runtime.get("RUNS"))
        self.tester = qa_tester.Manager(self, runtime.get("QA_TESTER_DIR") or "")

    def link_comparisons(self, run_id, screens):
        """Return local QA references only. This never creates a browser or a Ship offer."""
        run = Path(self.runtime["RUNS"]) / run_id
        if not screens or not (run.parent / ".qa-reproductions").is_dir():
            return {}
        meta = self.meta(run_id) or {}
        branch = meta.get("branch")
        if not branch or meta.get("status") == "cancelled":
            return {}
        project = self.runtime["configured_repo_cwd"](meta.get("mainRepoPath"))
        head = self.runtime["qa_run_head"](meta) if project else None
        if not head or qa_reproduction.local_heads(project).get(branch) != head:
            return {}
        matched = {}
        for screen in screens:
            if not screen.get("before") or not screen.get("after"):
                continue
            fields = {"screen": screen["name"], "before": screen["before"], "after": screen["after"]}
            link = qa_recordings.read(qa_recordings.index(run, project, branch, head, fields))
            qa_id, token = link.get("run"), link.get("id")
            if (not isinstance(qa_id, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]*", qa_id)
                    or not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{32}", token)):
                continue
            qa = run.parent / qa_id
            if qa.is_symlink() or (qa / "qa").is_symlink():
                continue
            source = self.meta(qa_id)
            if (not is_reproduction(source) or source.get("status") == "cancelled"
                    or self.runtime["configured_repo_cwd"](source.get("mainRepoPath")) != project):
                continue
            try:
                info = qa_recordings.resolve(qa, project, qa_recordings.CHECKPOINT, token)
                if (info["commits"][1] != head or info["branch"] != branch
                        or any(info[k] != v for k, v in fields.items())):
                    continue
            except (qa_reproduction.Blocked, KeyError, TypeError, IndexError, AttributeError):
                continue
            screen["takeover"] = token
            matched[token] = qa_id
        return matched

    def reproduction_action(self, handler, run_id, meta, data):
        action = data.get("action")
        try:
            if action == "finish":
                with qa_hub.run_lock(run_id):
                    self.reproductions.stop(run_id)
                    self.runtime["settle_qa_run"](run_id, True)
            elif action == "compare-branches" and meta.get("status") != "complete":
                project = self.runtime["configured_repo_cwd"](meta.get("mainRepoPath"))
                self.reproductions.compare(run_id, project, data.get("branch"))
            elif action == "takeover":
                if not handler._signed_in_device():
                    return handler.json_error(403, "Open this comparison on a signed-in device.")
                owner = (getattr(handler, "orc_device", None) or {}).get("id", "host")
                project = self.runtime["configured_repo_cwd"](meta.get("mainRepoPath"))
                try:
                    result = self.reproductions.pairs.command(run_id, owner, project, data)
                except (OSError, KeyError, TypeError, AttributeError):
                    return handler.json_error(409, qa_recordings.STALE)
                return handler.send_body(json.dumps(result).encode(), "application/json")
            elif action == "playback":
                films = qa_recordings.load(Path(self.runtime["RUNS"]) / run_id, data.get("name"), data.get("id"))
                return handler.send_body(json.dumps({"films": films}).encode(), "application/json")
            else:
                return handler.json_error(400, "Unknown reproduction action.")
        except qa_reproduction.Blocked as error:
            return handler.json_error(409, str(error))
        return handler.send_body(json.dumps(self.qa_payload(run_id)).encode(), "application/json")

    def _qa_review_state(self, run_id, meta):
        """The code review beside the QA: a code review run itself, or the review
        child of a QA run from before Review in Orc ran the review alone. Where it
        is and what it found."""
        if reviewed_pull_request(meta):
            return self._qa_review_summary(run_id, meta)
        if not is_qa_run(meta) or is_fresh_session(meta):
            return None
        try:
            with open(os.path.join(self.runtime["RUNS"], run_id, QA_REVIEW), encoding="utf-8") as handle:
                record = json.load(handle)
        except (OSError, ValueError):
            record = None
        if not isinstance(record, dict):
            return {"runId": None, "hash": None, "state": "reviewing", "findings": 0, "blocking": 0,
                    "summary": "Starting…"}
        child_id = record.get("runId")
        child = self.runtime["run_meta"](child_id) if isinstance(child_id, str) and self.runtime["_existing_run_id"](child_id) else {}
        if not child:
            return {"runId": None, "hash": None, "state": "stopped", "findings": 0, "blocking": 0,
                    "summary": record.get("error") or "The review run is no longer on this computer."}
        return self._qa_review_summary(child_id, child)

    def _qa_review_summary(self, child_id, child):
        """What the code review run `child_id` (meta `child`) has found so far."""
        try:
            with open(os.path.join(self.runtime["RUNS"], child_id, local_review.RESULT), encoding="utf-8") as handle:
                result = json.load(handle)
        except (OSError, ValueError):
            result = None
        found = [item for item in (result.get("findings") or [] if isinstance(result, dict) else [])
                 if isinstance(item, dict) and item.get("status") in ("open", "question")]
        blocking = sum(1 for item in found if item.get("blocking") is True)
        review = child.get("review") if isinstance(child.get("review"), dict) else {}
        published = isinstance(result, dict) and bool(review.get("resultDigest"))
        if published and (child.get("status") == "awaiting-gate" or child.get("status") in ("complete", "merged")):
            state = "done"
            summary = "No findings" if not found else "%d finding%s, %d blocking" % (
                len(found), "" if len(found) == 1 else "s", blocking)
        elif child.get("status") in ("cancelled", "complete", "merged"):
            state, summary = "stopped", "The review stopped before it finished."
        else:
            state, summary = "reviewing", "Reviewing…"
        return {"runId": child_id, "hash": child_id + ("/review/recap.html" if state == "done" else ""),
                "state": state, "findings": len(found), "blocking": blocking, "summary": summary}

    def _qa_run_view(self, run_id, meta):
        pr = qa_pull_request(meta)
        title = (pr or {}).get("title") or meta.get("title") or run_id
        return {"id": run_id, "title": title, "kind": "review" if pr else "run",
                "pr": {key: pr.get(key) for key in ("url", "repo", "number", "author")} if pr else None}

    @staticmethod
    def steps_writing(meta):
        """Whether an agent is writing the run's QA steps now: a QA run's agent
        writes them while it runs, and a pull request's review writes or types
        them while it reviews."""
        return meta.get("status") == "running" and (is_qa_run(meta) or bool(reviewed_pull_request(meta)))

    def directory(self, run_id):
        return qa_sessions.directory(self.runtime, run_id)

    def meta(self, run_id):
        return qa_sessions.meta(self.runtime, run_id)

    def summary(self, run_id):
        # The tab must not start the window's access checks, servers or linked apps.
        import qa_summary
        meta = self.meta(run_id) or {}
        saved = qa_summary.read(self.directory(run_id), run_id, meta, self.runtime.get("qa_run_head"))
        return {**saved, "writing": self.steps_writing(meta), "tester": self.tester_view(run_id, meta, saved)}

    # ---------- Test it for me (ui/qa_tester.py) ----------

    def tester_view(self, run_id, meta, document):
        """The button's state, or None on a session with no change to test."""
        return None if is_fresh_session(meta) or is_reproduction(meta) else self.tester.view(run_id, document)

    def tester_choice(self):
        """The model that tests, which is the QA window's own (Settings)."""
        return qa_chat.settings(self.runtime["read_config"]()[0])

    def access_providers(self, checkout):
        registry = self.runtime.get("APP_PLUGINS")
        return registry.qa_access(checkout) if registry else []

    def compare_step(self, run_id, meta, document, step, seen, main_only_reads=False):
        """An MCP step's call, sent to main and to this change. With
        `main_only_reads` main is asked only when main itself says the tool
        changes nothing."""
        def act(key, server, call):
            return mcp_inspect.act(
                key, server, call,
                client_info={"name": "orc", "title": "Orc", "version": self.runtime["orc_version"]() or "0.0.0"})
        named = qa_hub.step_named(document, step, "mcp", seen)
        servers = self.qa_mcp_servers(run_id, meta, named)
        main = servers["main"]
        if main_only_reads and not main.get("error"):
            _status, listed = act(("qa", run_id, "main"), {**main, "headers": main.get("headers") or {}}, {"action": "list", "what": "tools"})
            tool = next((item for item in listed.get("items") or [] if item.get("name") == named["mcp"]["tool"]), {})
            if (tool.get("annotations") or {}).get("readOnlyHint") is not True:
                servers["main"] = {"label": main["label"], "error": "Not called: main does not say this tool only reads."}
        qa_hub.compare(self.directory(run_id), run_id, document, step, servers, act, seen)

    def qa_payload(self, run_id, *, access_action=None):
        with qa_hub.run_lock(run_id):
            run_dir = self.directory(run_id)
            meta = self.meta(run_id)
            if meta.get("temporary") and run_dir.parent == qa_sessions.root(self.runtime):
                qa_sessions.visit(run_dir)
        if is_reproduction(meta):
            return {"run": self._qa_run_view(run_id, meta),
                    "reproduction": self.reproductions.view(run_id, meta)}
        document = qa_steps.steps_for(run_dir, meta)
        linked = self.runtime["qa_linked_view"](run_id, meta)
        mcp = self.runtime["qa_linked_mcp"](run_id, meta, linked=linked["linked"] or {})
        has_mcp_tab = bool(mcp or run_mcp.servers(run_id, meta))
        review = self._qa_review_state(run_id, meta)
        writing = self.steps_writing(meta)
        fresh = is_fresh_session(meta)
        app, main = self.qa_app_and_main(run_id, meta)
        run = self._qa_run_view(run_id, meta)
        if fresh:
            run["fresh"] = {"tool": fresh_tool(meta)}
            if meta.get("temporary"):
                run["temporary"] = True
        payload = qa_hub.payload(
            run_dir, run_id, document, run=run,
            app=app, main=main, review=review, writing=writing,
            mcp_server=mcp["name"] if mcp else self.qa_mcp_server_name(run_id, meta),
            mcp_hash="%s/%s" % (run_id, "__mcp__") if has_mcp_tab else None, meta=meta,
            delivery=self.runtime["qa_failure_delivery"](run_id, meta),
            read_head=lambda: self.runtime["qa_run_head"](meta))
        payload["tester"] = self.tester_view(run_id, meta, document)
        if fresh and qa_sessions.SESSION.fullmatch(run_id):
            payload["findings"] = qa_hub.findings(run_dir, run_id)
        if fresh and not payload["finishedAt"] and meta.get("status") == "complete":
            # A session with no steps has no results file to say when Finish
            # QA was pressed: settling the run last wrote its meta.
            payload["finishedAt"] = self._meta_written_at(run_dir)
        job = qa_access.target(self.runtime, run_id, meta, payload["app"], payload["steps"])
        access = self.access.access(run_id, job, payload["finishedAt"], access_action,
                                    lambda: self.qa_chat_diff(run_id, meta))
        if access:
            payload["access"] = access
        payload["shell"] = self.runtime["_qa_shell_status"](meta)
        payload["linked"], payload["linkOptions"] = linked["linked"], linked["options"]
        payload["linkedApps"] = self.runtime["_qa_linked_apps"](run_id, meta)
        if payload["linkedApps"]:
            # An MCP step a linked pull request answers names that app.
            raw = {step["id"]: step for step in (document or {}).get("steps", [])}
            for view in payload.get("steps") or []:
                participant = qa_linked.mcp_participant(meta, raw[view["id"]]["mcp"].get("app")) \
                    if view.get("kind") == "mcp" and view["id"] in raw else None
                if participant is not None:
                    view["mcp"]["server"] = qa_linked.project_name(participant)
        return payload

    def qa_app_and_main(self, run_id, meta):
        """(the run's own app, the project's main app) as the QA window shows
        them. A fresh session's own app is the main app it runs on."""
        main = self.runtime["_qa_main_state"](meta)
        if is_fresh_session(meta):
            return self.fresh_app(run_id, main), main
        return self.runtime["_qa_app_state"](run_id, meta), main

    def app_target(self, run_id, meta, url):
        """(scheme, port, path) of `url` when it is on one of the apps this
        run's QA window shows (its own, main's, a linked pull request's),
        else None. A linked laptop's QA window reaches only these, through
        the link's tunnel."""
        wanted = qa_access.local_origin(url)
        if not wanted:
            return None
        app, main = self.qa_app_and_main(run_id, meta)
        shown = [app.get("url"), main.get("url"),
                 *(linked.get("url") for linked in self.runtime["_qa_linked_apps"](run_id, meta))]
        if wanted not in {qa_access.local_origin(found) for found in shown if found}:
            return None
        parts = urlsplit(url)
        path = (parts.path or "/") + ("?" + parts.query if parts.query else "")
        return parts.scheme, parts.port or (443 if parts.scheme == "https" else 80), path

    @staticmethod
    def fresh_app(run_id, main):
        """A fresh session's own app: the project's main app it runs on, in the
        shape of the run's app (`_qa_app_state`), so Start starts main."""
        return {"blocked": None, **main, "label": "main",
                "startAction": "start" if main.get("canStart") else None,
                "problems": [], "setupFix": qa_setup_fix.view(run_id)}

    @staticmethod
    def _meta_written_at(run_dir):
        try:
            stamp = os.stat(os.path.join(run_dir, "meta.json")).st_mtime
        except OSError:
            return qa_hub.now_iso()
        return datetime.datetime.fromtimestamp(stamp, datetime.timezone.utc).isoformat().replace("+00:00", "Z")

    def linked_mcp_servers(self, run_id, meta):
        """The linked run's MCP server as an extra entry for the run's MCP
        tab (run_mcp.servers), while it runs."""
        server = self.runtime["qa_linked_mcp"](run_id, meta)
        return [{"id": run_mcp.LINKED_SERVER, "name": server["name"], "source": "linked", "url": server["url"],
                 "headers": {}, "auto": True}] if server else []

    def qa_chat_diff(self, run_id, meta):
        """The change Greg is asked about, as a patch: a pull request against the
        branch it targets, any other run against where its branch started. None
        when there is no diff to read."""
        patch = None
        base = (meta.get("review") or {}).get("baseRef") if isinstance(meta.get("review"), dict) else None
        if is_qa_run(meta):
            try:
                with open(self.directory(run_id) / QA_BRIEF, encoding="utf-8") as handle:
                    brief = json.load(handle)
            except (OSError, ValueError):
                brief = None
            base = brief.get("baseRef") if isinstance(brief, dict) else None
        if qa_pull_request(meta) and base:
            patch = qa_chat.pull_request_diff(self.runtime["run_checkout_dir"](meta), base)
        if patch is None:
            with contextlib.suppress(Exception):
                patch = run_diff.read_diff(self.directory(run_id), meta, scope="branch").patch
        return patch or None

    def qa_mcp_servers(self, run_id, meta, step):
        """Where an MCP step's call goes: {"main": ..., "pr": ...}, each {label,
        name, url, headers} or {label, error}. A devd project's run MCP answers
        for the run with the run's header and for main without it; any other
        project is asked at its two apps' own addresses. A linked pull request
        that is the MCP server (`qa_linked.mcp_participant`) answers first,
        then a linked run's MCP server (`qa_linked_mcp`)."""
        participant = qa_linked.mcp_participant(meta, step["mcp"].get("app"))
        if participant is not None:
            # The linked pull request is the MCP server: its app answers for
            # this change, and its project's main app for main.
            app = self.runtime["_qa_linked_app"](run_id, participant)
            main = self.runtime["_qa_main_state"]({"mainRepoPath": participant.get("mainRepoPath")})
            return self._mcp_sides(app, main, qa_linked.project_name(participant), step)
        linked = self.runtime["qa_linked_mcp"](run_id, meta, step["mcp"].get("path") or "/mcp")
        if linked is not None:
            # The linked MCP server reads this branch's app; nothing like it
            # runs against main, so the step calls this side alone.
            return {"pr": linked, "main": {"label": "main", "error": "The linked MCP server reads this branch only."}}
        app, main = self.qa_app_and_main(run_id, meta)
        found = run_mcp.run_server(run_id, meta)
        if found is not None:
            name, entry = found
            headers = dict(entry.get("headers") or {})
            return {"pr": {"label": app["label"], "name": name, "url": entry["url"], "headers": headers},
                    "main": {"label": "main", "name": name, "url": entry["url"],
                             "headers": {key: value for key, value in headers.items() if key.lower() != "x-orc-run"}}}
        return self._mcp_sides(app, main, self.qa_mcp_server_name(run_id, meta), step)

    @staticmethod
    def _mcp_sides(app, main, name, step):
        """An MCP step's two calls, at each app's own address."""
        path = step["mcp"].get("path") or "/mcp"
        sides = {}
        for key, side, missing in (("pr", app, "The app is not running."), ("main", main, "main's app is not running.")):
            sides[key] = ({"label": side["label"], "name": name, "url": side["url"].rstrip("/") + path, "headers": {}}
                          if side["url"] else {"label": side["label"], "error": side["error"] or missing})
        return sides

    def qa_mcp_server_name(self, run_id, meta):
        linked = self.runtime["qa_linked_mcp"](run_id, meta)
        if linked is not None:
            return linked["name"]
        found = run_mcp.run_server(run_id, meta)
        if found is not None:
            return found[0]
        project = meta.get("mainRepoPath") or meta.get("repoPath") or ""
        return os.path.basename(str(project).rstrip("/")) or "app"

    def qa_command_urls(self, run_id, meta):
        """Non-empty QA app URLs injected into a sandboxed command or terminal."""
        app, main = self.qa_app_and_main(run_id, meta)
        urls = {}
        for name, side in (("ORC_QA_APP_URL", app), ("ORC_QA_MAIN_URL", main)):
            if side["url"]:
                urls[name] = side["url"]
        return urls

    def serve_qa_terminal(self, handler, run_id):
        """A sandboxed PTY for a QA command step or a window-owned tab, or
        (`?fix=1`) the terminal of the setup fix the person started with Run it."""
        origin = handler.headers.get("Origin")
        if origin not in self.runtime["_page_origins"](handler.headers):
            return handler.json_error(403, "the terminal only opens from this Orc page", False)
        key = handler.headers.get("Sec-WebSocket-Key")
        if (handler.headers.get("Upgrade") or "").lower() != "websocket" or not key:
            return handler.json_error(400, "expected a WebSocket upgrade", False)
        run_dir = self.directory(run_id)
        meta = self.meta(run_id)
        if not meta:
            return handler.json_error(404, "run not found", False)
        query = parse_qs(urlsplit(handler.path).query, keep_blank_values=True)
        step_id = (query.get("step") or [""])[0]
        tabs = query.get("tab")
        tab_id = None
        fix_run = None
        if "fix" in query:
            fix_run = qa_setup_fix.get(run_id)
            if fix_run is None or "step" in query or tabs is not None:
                return handler.json_error(404, "This run has no setup fix to show.", False)
        elif tabs is not None:
            if ("step" in query or len(tabs) != 1 or not re.fullmatch(
                    r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", tabs[0])):
                return handler.json_error(400, "expected a QA terminal tab UUID", False)
            if self.runtime["_qa_shell_preview"]():
                return handler.json_error(403, "QA terminal previews do not start a shell.", False)
            tab_id = tabs[0]
        else:
            document = qa_steps.steps_for(run_dir, meta)
            try:
                qa_hub.step_named(document, step_id, "command")
            except qa_hub.ActionError as error:
                return handler.json_error(error.status, error.message, False)
        cols = run_terminal.clamp_size((query.get("cols") or [""])[0], 80, 2, 1000)
        rows = run_terminal.clamp_size((query.get("rows") or [""])[0], 24, 1, 500)
        handler.send_response(101, "Switching Protocols")
        handler.send_header("Upgrade", "websocket")
        handler.send_header("Connection", "Upgrade")
        handler.send_header("Sec-WebSocket-Accept", run_terminal.accept_key(key))
        handler.end_headers()
        handler.close_connection = True
        ws = run_terminal.WebSocket(handler.rfile, handler.wfile, handler.connection)
        if fix_run is not None:
            # Outside the sandbox on purpose: a fix signs in, so it needs the
            # network and writes to the person's own config.
            with contextlib.closing(ws):
                if ws.send_json({"type": "ready", "cwd": None}):
                    with handler._held_by_device():
                        run_terminal.bridge(ws, fix_run.shell, cols, rows, on_copy=run_terminal.copy_to_mac)
            return
        cwd = self.runtime["run_checkout_dir"](meta)
        with contextlib.ExitStack() as stack:
            stack.callback(ws.close)
            try:
                urls = self.qa_command_urls(run_id, meta)
                if tab_id is None:
                    shell = qa_sandbox.get_terminal_shell(run_id, step_id, cwd, urls=urls)
                else:
                    # A tab has the keys Greg's setups saved; a step's own
                    # terminal runs the step's command as it was written.
                    shell = stack.enter_context(qa_sandbox.terminal_tab(run_id, tab_id, cwd, urls=urls,
                                                                        extra=self.qa_saved_secrets(run_id)))
            except (qa_sandbox.SandboxError, OSError) as exc:
                ws.send_json({"type": "error", "message": str(exc)})
                return
            if ws.send_json({"type": "ready", "sandbox": qa_sandbox.availability(), "cwd": cwd}):
                with handler._held_by_device():
                    run_terminal.bridge(ws, shell, cols, rows, on_copy=run_terminal.copy_to_mac)

    def post_run_qa(self, handler, run_id):
        """One action from the QA window on one of the run's QA steps, answered
        with the window's fresh payload."""
        data = handler.read_json_object(qa_hub.MAX_SHOT_BYTES * 2)
        if data is None:
            return handler.json_error(400, "expected a JSON object")
        if qa_sessions.SESSION.fullmatch(run_id):
            # Resolve the folder under the same lock that moves it on Create run.
            with qa_hub.run_lock(run_id):
                return self._action(handler, run_id, data)
        return self._action(handler, run_id, data)

    def _action(self, handler, run_id, data):
        run_dir = self.directory(run_id)
        meta = self.meta(run_id)
        if not meta:
            return handler.json_error(404, "run not found", False)
        if is_reproduction(meta):
            if meta.get("status") == "cancelled":
                return handler.json_error(409, "This QA run was cancelled.")
            return self.reproduction_action(handler, run_id, meta, data)
        if data.get("action") == "open-takeover":
            import ship_offer
            token = data.get("id")
            if not handler._signed_in_device():
                return handler.json_error(403, "Open this comparison on a signed-in device.")
            if not isinstance(token, str) or data.keys() != {"action", "id"}:
                return handler.json_error(400, qa_reproduction.INVALID)
            target = self.link_comparisons(run_id, ship_offer.screens(run_dir)).get(token)
            if not target:
                return handler.json_error(409, qa_recordings.STALE)
            return handler.send_body(json.dumps({"runId": target, "id": token}).encode(), "application/json")
        action, step = data.get("action"), data.get("step")
        # The step as the window showed it. Run must have it: the command is
        # someone else's text, and only the text the person read may start.
        seen = data.get("hash") if isinstance(data.get("hash"), str) else None
        try:
            if action in ("link-shot", "unlink-shot"):
                import qa_summary
                try:
                    qa_summary.change_shot(run_dir, run_id, lambda: self.meta(run_id), step, seen,
                                           data.get("label"), unlink=action == "unlink-shot")
                except OSError:
                    return handler.json_error(503, "Orc could not save the screenshot links. Try again.")
                return handler.send_body(json.dumps(self.summary(run_id)).encode(), "application/json")
            document = qa_steps.steps_for(run_dir, meta)
            if meta.get("temporary") and action in ("finish", "reopen", "linked", "send-failures", "setup-fix"):
                raise qa_hub.ActionError(409, "Create a run first.")
            if action == "create-run":
                if not is_fresh_session(meta) or not qa_sessions.SESSION.fullmatch(run_id):
                    raise qa_hub.ActionError(409, "This is not a temporary QA session.")
                if meta.get("temporary"):
                    if qa_hub.has_running_command(run_id):
                        raise qa_hub.ActionError(409, "Wait for the running step to finish and try again.")
                    qa_sessions.publish(self.runtime, run_id, meta)
                return handler.send_body(json.dumps(self.qa_payload(run_id)).encode(), "application/json")
            if step == qa_hub.FINDINGS["id"] and qa_sessions.SESSION.fullmatch(run_id) and action in (
                    "note", "screenshot", "remove-screenshot"):
                document = {"steps": [qa_hub.FINDINGS]}
            if action == "access":
                payload = self.qa_payload(run_id, access_action=data)
                return handler.send_body(json.dumps(payload).encode(), "application/json")
            if action == "verdict":
                qa_hub.set_verdict(run_dir, run_id, document, step, data.get("verdict"), seen, data.get("page"))
            elif action == "send-failures":
                self.runtime["send_qa_failures"](run_id, meta, document, data.get("steps"))
            elif action == "retest":
                qa_hub.retest(run_dir, run_id, document, step, seen)
            elif action == "note":
                qa_hub.set_note(run_dir, run_id, document, step, data.get("note"), seen)
            elif action == "screenshot":
                qa_hub.add_screenshot(run_dir, run_id, document, step, data.get("image"), seen)
            elif action == "remove-screenshot":
                qa_hub.remove_screenshot(run_dir, run_id, document, step, data.get("path"))
            elif action == "element-note":
                qa_hub.add_element_note(run_dir, run_id, document, step, data, seen)
            elif action == "element-note-text":
                qa_hub.set_element_note_text(run_dir, run_id, document, step, data.get("id"), data.get("note"))
            elif action == "remove-element-note":
                qa_hub.remove_element_note(run_dir, run_id, document, step, data.get("id"))
            elif action == "compare-command":
                if not seen:
                    raise qa_hub.ActionError(400, "Read the command before comparing checkouts.")
                command = qa_hub.step_named(document, step, "command", seen)
                main = self.runtime["configured_repo_cwd"](meta.get("mainRepoPath") or meta.get("repoPath"))
                branch = self.runtime["run_checkout_dir"](meta)
                default = main and self.runtime["repo_default_branch"](main)
                if not default or self.runtime["_git_value"](main, "branch", "--show-current") != default:
                    raise qa_hub.ActionError(409, "The project checkout is not on its default branch.")
                pair = qa_hub.compare_command(command, main, branch, self.qa_command_urls(run_id, meta))
                return handler.send_body(json.dumps({**pair, "base": default}).encode(), "application/json")
            elif action == "run":
                if seen is None:
                    raise qa_hub.ActionError(400, "Run needs the step as the QA window showed it.")
                qa_hub.run_command(run_dir, run_id, document, step, self.runtime["run_checkout_dir"](meta),
                                   self.qa_command_urls(run_id, meta), seen)
            elif action == "stop":
                qa_hub.stop_command(run_dir, run_id, document, step)
            elif action == "terminal-run":
                if seen is None:
                    raise qa_hub.ActionError(400, "Run needs the step as the QA window showed it.")
                qa_hub.run_in_terminal(run_dir, run_id, document, step, self.runtime["run_checkout_dir"](meta),
                                       self.qa_command_urls(run_id, meta), seen)
            elif action == "terminal-reset":
                qa_hub.reset_terminal(run_id, document, step)
            elif action == "compare":
                self.compare_step(run_id, meta, document, step, seen)
            elif action == "test":
                if self.tester_view(run_id, meta, document) is None:
                    raise qa_hub.ActionError(409, "This run has no QA steps to test.")
                self.tester.start(run_id, document)
            elif action == "stop-test":
                self.tester.stop(run_id)
            elif action == "app":
                target = data.get("target")
                # A fresh session's own app is the project's main app.
                target = "main" if target == "pr" and is_fresh_session(meta) else target
                self.runtime["qa_app_action"](run_id, meta, target, data.get("do"))
            elif action == "linked":
                self.runtime["qa_linked_action"](run_id, meta, data.get("do"), data.get("run"))
            elif action == "setup-fix":
                self.runtime["qa_setup_fix_action"](run_id, meta, data.get("do"), data.get("fix"))
            elif action in ("finish", "reopen") and document is None and is_fresh_session(meta):
                # Nothing recorded results to finish: the session itself closes.
                self.runtime["settle_qa_run"](run_id, action == "finish")
            elif action in ("finish", "reopen"):
                if document is None:
                    raise qa_hub.ActionError(409, "This run has no QA steps yet.")
                if action == "finish" and self.tester.running(run_id):
                    self.tester.stop(run_id)
                qa_hub.set_finished(run_dir, run_id, action == "finish")
                self.runtime["settle_qa_run"](run_id, action == "finish")
                self.runtime["qa_linked_finish"](run_id, meta, document, action == "finish",
                                                 self._qa_run_view(run_id, meta)["title"])
            else:
                return handler.json_error(400, "unknown QA action")
        except qa_hub.ActionError as error:
            return handler.json_error(error.status, error.message)
        if data.get("view") == "summary" and action in ("verdict", "note", "test", "stop-test"):
            return handler.send_body(json.dumps(self.summary(run_id)).encode(), "application/json")
        return handler.send_body(json.dumps(self.qa_payload(run_id)).encode(), "application/json")

    def greg_host(self, run_id):
        """What Greg's cards act on for one run (qa_chat's host)."""
        return GregHost(self, run_id)

    def qa_greg_guides(self, meta):
        """Setup guidance enabled plugins give Greg for the change's
        repository, as ``{"plugin", "text"}``."""
        checkout = self.runtime["run_checkout_dir"](meta)
        guides = []
        with contextlib.suppress(Exception):
            for row in self.runtime["APP_PLUGINS"].qa_greg_guides(checkout):
                with contextlib.suppress(OSError, UnicodeDecodeError):
                    guides.append({"plugin": row["plugin"], "text": row["path"].read_text(encoding="utf-8")})
        return guides

    def qa_saved_secrets(self, run_id):
        """The keys Greg's setups saved for this run's QA window, read from
        Secrets, for its terminals and later setups."""
        values = {}
        for name in qa_chat.saved_secrets(self.runtime["QA_CHAT_DIR"], run_id):
            with contextlib.suppress(keychain_secrets.SecretError, OSError):
                value = keychain_secrets.read(name)
                if value:
                    values[name] = value
        return values

    def post_run_qa_chat(self, handler, run_id):
        """One action on Greg's chat from a QA window: send, stop, model,
        do, undo, leave or close. Every action but leave and close answers
        with the chat."""
        meta = self.meta(run_id)
        if not meta:
            return handler.json_error(404, "run not found", False)
        data = handler.read_json_object(64 * 1024)
        if data is None:
            return handler.json_error(400, "expected a JSON object")
        action, session = data.get("action"), data.get("session")
        if action in ("leave", "close") and qa_sessions.SESSION.fullmatch(run_id):
            with qa_hub.run_lock(run_id):
                if self.meta(run_id).get("temporary"):
                    qa_sessions.visit(self.directory(run_id), leaving=True)
        defaults = qa_chat.settings(self.runtime["read_config"]()[0])
        host = self.greg_host(run_id)
        try:
            if action == "close":
                qa_chat.close(self.runtime["QA_CHAT_DIR"], run_id, session)
                return handler.send_body(b'{"ok": true}', "application/json")
            if action == "leave":
                qa_chat.leave(self.runtime["QA_CHAT_DIR"], run_id, session)
                return handler.send_body(b'{"ok": true}', "application/json")
            if action == "send":
                chat = qa_chat.send(
                    self.runtime["QA_CHAT_DIR"], run_id, session, data.get("text"), qa=self.qa_payload(run_id),
                    where={"step": data.get("step"), "page": data.get("page")},
                    checkout=self.runtime["run_checkout_dir"](meta), defaults=defaults, diff=self.qa_chat_diff(run_id, meta),
                    host=host, guides=self.qa_greg_guides(meta))
            elif action == "stop":
                chat = qa_chat.stop(self.runtime["QA_CHAT_DIR"], run_id, session, defaults, host=host)
            elif action == "model":
                chat = qa_chat.choose(self.runtime["QA_CHAT_DIR"], run_id, session, data.get("model"), data.get("effort"),
                                      defaults, host=host)
            elif action == "do":
                chat = qa_chat.do(self.runtime["QA_CHAT_DIR"], run_id, session, data.get("message"), data.get("act"),
                                  defaults, host=host)
            elif action == "undo":
                chat = qa_chat.undo(self.runtime["QA_CHAT_DIR"], run_id, session, data.get("message"), data.get("act"),
                                    defaults, host=host)
            else:
                return handler.json_error(400, "unknown chat action")
        except qa_chat.ChatError as error:
            return handler.json_error(error.status, error.message)
        return handler.send_body(json.dumps(chat).encode(), "application/json")

    def get_run_qa_chat(self, handler, run_id):
        """GET /api/runs/<id>/qa/chat?session=<window>: Greg's chat as that QA
        window left it."""
        if not self.meta(run_id):
            return handler.json_error(404, "run not found", False)
        session = parse_qs(handler.path.partition("?")[2]).get("session", [None])[0]
        try:
            chat = qa_chat.state(self.runtime["QA_CHAT_DIR"], run_id, session, qa_chat.settings(self.runtime["read_config"]()[0]),
                                 host=self.greg_host(run_id))
        except qa_chat.ChatError as error:
            return handler.json_error(error.status, error.message)
        return handler._respond(200, json.dumps(chat).encode(), "application/json", {"Cache-Control": "no-store"})

    # ---------- the API tab (ui/api_client.py) ----------

    def _api_project(self, meta):
        return project_settings.entry(meta.get("mainRepoPath") or meta.get("repoPath"), self.runtime["CONFIG_DIR"])

    def _api_catalog(self, meta):
        try:
            saved = keychain_secrets.saved(self.runtime["CONFIG_DIR"])
        except (OSError, ValueError):
            saved = []
        return api_client.catalog(self.runtime["run_checkout_dir"](meta), self._api_project(meta), saved)

    def _api_bases(self, run_id, meta):
        app, main = self.qa_app_and_main(run_id, meta)
        return {"pr": app.get("url"), "main": main.get("url")}

    def get_run_qa_api(self, handler, run_id):
        """GET /api/runs/<id>/qa/api: every request the API tab lists."""
        meta = self.meta(run_id)
        body = dict(self._api_catalog(meta), targets=self._api_targets(run_id, meta))
        return handler._respond(200, json.dumps(body).encode(), "application/json", {"Cache-Control": "no-store"})

    def _api_targets(self, run_id, meta):
        app, main = self.qa_app_and_main(run_id, meta)
        # The address the toolbar shows: scheme and host only, never a path
        # or anything after it.
        def origin(url):
            parts = urlsplit(url or "")
            return "%s://%s" % (parts.scheme, parts.netloc) if parts.scheme and parts.netloc else None
        return {"pr": {"label": app.get("label"), "running": bool(app.get("url")), "origin": origin(app.get("url"))},
                "main": {"label": "Main", "running": bool(main.get("url")), "origin": origin(main.get("url"))}}

    def _api_save_folder(self, meta, path):
        value = api_client.set_folder(path)
        project = meta.get("mainRepoPath") or meta.get("repoPath")
        if not project:
            raise api_client.ApiError(409, "This run has no project to save a folder for.")
        key = self.runtime["canonical_path"](project)

        def transform(config):
            repos = config.setdefault("repos", {})
            target = os.path.realpath(os.path.expanduser(project))
            name = next((existing for existing in repos
                         if os.path.realpath(os.path.expanduser(existing)) == target), key)
            entry = repos.setdefault(name, {})
            if value:
                entry[api_client.FOLDER_KEY] = value
            else:
                entry.pop(api_client.FOLDER_KEY, None)
            return config
        self.runtime["write_config_saved"](transform)

    def post_run_qa_api(self, handler, run_id):
        """POST /runs/<id>/qa/api: send a request, draft one from words, name
        the project's collections folder, or copy a key from a collection's
        .env into Orc's Secrets."""
        meta = self.meta(run_id)
        if not meta:
            return handler.json_error(404, "run not found", False)
        data = handler.read_json_object(api_client.MAX_BODY_BYTES + 64 * 1024)
        if data is None:
            return handler.json_error(400, "expected a JSON object")
        action = data.get("action")
        try:
            if action == "send":
                body = api_client.send(data, self._api_bases(run_id, meta))
            elif action == "draft":
                body = api_client.draft(data, self._api_catalog(meta))
            elif action == "folder":
                self._api_save_folder(meta, data.get("path"))
                body = dict(self._api_catalog(meta), targets=self._api_targets(run_id, meta))
            elif action == "import-env":
                if not handler._secret_entry_allowed():
                    return None

                def save(name, value):
                    # Copying never replaces a key the person already saved.
                    try:
                        keychain_secrets.save(name, value, replace=False)
                    except keychain_secrets.SecretExists as error:
                        raise api_client.ApiError(409, str(error)) from error
                    self.runtime["remember_secret"](name, run_id)
                body = api_client.import_env(data, self._api_catalog(meta), save)
            else:
                return handler.json_error(400, "unknown API action")
        except api_client.ApiError as error:
            return handler.json_error(error.status, error.message, False)
        except OSError as error:
            return handler.json_error(503, str(error) or "Orc could not save that.", True)
        except (TypeError, ValueError, AttributeError, KeyError):
            # A request shaped wrongly. The message is fixed: a value in the
            # exception could be a header the server filled from Secrets.
            return handler.json_error(400, "Orc could not read that request.", False)
        return handler.send_body(json.dumps(body).encode(), "application/json")

    def get(self, handler, path):
        if not path.startswith("/api/runs/"):
            return False
        for suffix in ("/qa/summary", "/qa/chat", "/qa/terminal", "/qa/api", "/qa"):
            if path.endswith(suffix):
                run_id = path[len("/api/runs/"):-len(suffix)]
                if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", run_id):
                    handler.send_error(400)
                elif suffix == "/qa/chat":
                    self.get_run_qa_chat(handler, run_id)
                elif not os.path.isdir(self.directory(run_id)):
                    handler.send_error(404)
                elif suffix == "/qa/summary":
                    handler.send_body(json.dumps(self.summary(run_id)).encode(), "application/json")
                elif suffix == "/qa/terminal":
                    self.serve_qa_terminal(handler, run_id)
                elif suffix == "/qa/api":
                    self.get_run_qa_api(handler, run_id)
                else:
                    payload = self.qa_payload(run_id)
                    handler.send_body(json.dumps(payload).encode(), "application/json")
                return True
        return False

    def post(self, handler, path):
        chat = re.fullmatch(r"/runs/([A-Za-z0-9][A-Za-z0-9_.-]*)/qa/chat", path)
        if chat:
            self.post_run_qa_chat(handler, chat[1])
            return True
        api = re.fullmatch(r"/runs/([A-Za-z0-9][A-Za-z0-9_.-]*)/qa/api", path)
        if api:
            self.post_run_qa_api(handler, api[1])
            return True
        qa = re.fullmatch(r"/runs/([A-Za-z0-9][A-Za-z0-9_.-]*)/qa", path)
        if qa:
            self.post_run_qa(handler, qa[1])
            return True
        return False


class GregHost:
    """What Greg's cards act on (ui/qa_chat.py): the run's QA steps, its
    checkout, the QA sandbox's environment and Secrets."""

    def __init__(self, service, run_id):
        self.service, self.run_id = service, run_id

    @property
    def run_dir(self):
        return self.service.directory(self.run_id)

    def _meta(self):
        return self.service.meta(self.run_id)

    def apply_step(self, action):
        with qa_hub.run_lock(self.run_id):
            meta = self._meta()
            return qa_greg_actions.apply_step_action(self.run_dir, self.run_id, meta, action,
                                                     writing=self.service.steps_writing(meta))

    def undo_step(self, action):
        with qa_hub.run_lock(self.run_id):
            return qa_greg_actions.undo_step_action(self.run_dir, self.run_id, self._meta(), action)

    def checkout(self):
        return self.service.runtime["run_checkout_dir"](self._meta())

    def setup_env(self):
        return {**self.service.qa_saved_secrets(self.run_id), **self.service.qa_command_urls(self.run_id, self._meta())}

    def save_secret(self, name, value):
        keychain_secrets.save(name, keychain_secrets.validate_value(value))
        self.service.runtime["remember_secret"](name, self.run_id)
