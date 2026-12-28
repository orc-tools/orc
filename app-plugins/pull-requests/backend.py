"""Pull requests routes exist only while the application plugin is enabled."""
from __future__ import annotations

import json
import re
import threading
import time
import zlib
from urllib.parse import parse_qs, quote, urlsplit

import model_defaults
import model_upgrades

from . import pr_manager

GET_ROUTES = ("/api/prs", "/api/prs/pr", "/api/prs/repos", "/api/prs/run-repos", "/api/prs/ask-review",
              "/api/prs/slack-people")
POST_ROUTES = ("/api/prs/refresh", "/api/prs/review", "/api/prs/review-batch", "/api/prs/merge", "/api/prs/onboarding", "/api/prs/lists",
               "/api/prs/archive", "/api/prs/reviewer", "/api/prs/eyes", "/api/prs/done",
               "/api/prs/resolve-conflict", "/api/prs/ask-review", "/api/prs/nudge")


def _read_disk_config(config_dir):
    path = config_dir / "config.json"
    try:
        return json.loads(path.read_text()), path.stat().st_mtime, None
    except FileNotFoundError:
        return {}, None, None
    except (OSError, ValueError) as error:
        return {}, None, str(error)


# ---------- The widget it offers the Vaults page ----------

WIDGET_ID = "pull-requests"
NEEDS_YOU_SHOWN = 5
WAITING_SHOWN = 3
# Characters vault_board drops from widget text, so the text sent survives
# its check unchanged.
HIDDEN_CHARS = re.compile("[\x00-\x08\x0b-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]")
TITLE_MAX = 120
STRONG_MAX = 60
META_MAX = 160
NEVER_FETCHED = "Open Pull requests once to fill this in."


def _line(text, limit, fallback=""):
    """``text`` as one line of plain text, cut to ``limit`` characters."""
    text = " ".join(HIDDEN_CHARS.sub("", text if isinstance(text, str) else "").split()) or fallback
    return text if len(text) <= limit else text[:limit - 1].rstrip() + "\u2026"


def pr_href(row):
    """The Orc route that opens one pull request on the Pull requests screen,
    built as the screen's own prHash() builds it."""
    repo = "/".join(quote(part, safe="!*'()") for part in str(row.get("repo") or "").split("/"))
    return "#prs/%s/%s" % (repo, quote(str(row.get("number")), safe="!*'()"))


def age(stamp, now):
    """How long ago an iso() stamp was, in a few words, or None."""
    then = pr_manager._epoch(stamp)
    if then is None:
        return None
    seconds = max(0, now - then)
    if seconds < 60:
        return "just now"
    if seconds < 3600:
        return "%d min ago" % (seconds // 60)
    if seconds < 86400:
        return "%d h ago" % (seconds // 3600)
    if seconds < 2 * 86400:
        return "yesterday"
    return "%d days" % (seconds // 86400)


def _where(row, now, stamp):
    """"<repo> #<number> · <age>", the age left off when the stamp is missing."""
    parts = ["%s #%s" % (str(row.get("repo") or "").split("/")[-1], row.get("number"))]
    when = age(stamp, now)
    if when:
        parts.append(when)
    review = row.get("zerohands") or {}
    if review.get("approved"):
        parts.append("Zerohands approved")
    if review.get("risk"):
        parts.append("%s risk" % review["risk"])
    return " \u00b7 ".join(parts)


def _hue(login):
    return zlib.crc32(login.lower().encode()) % 360


def _reviewer(row):
    """The first reviewer asked for on a PR, a team by its slug, or None."""
    for login in row.get("requestedReviewers") or ():
        if isinstance(login, str) and login:
            return login[len("team:"):] if login.startswith("team:") else login
    return None


def sort_mine(mine):
    """Your open PRs, drafts left out, as (to fix, ready to merge, waiting)."""
    bad, ready, wait = [], [], []
    for row in mine:
        if row.get("isDraft") or row.get("state", "OPEN") != "OPEN":
            continue
        reasons = row.get("actionReasons")
        if reasons is None:
            reasons = pr_manager.action_reasons(row)
        if reasons:
            bad.append((row, reasons))
        elif row.get("reviewStatus") == "approved":
            ready.append(row)
        else:
            wait.append(row)
    return bad, ready, wait


def _bad_reason(reasons):
    first = reasons[0]
    if first["kind"] == "changes":
        return "Changes requested"
    if first["kind"] == "feedback":
        return "New feedback from %s" % first["label"]
    return first["label"]


def involving(summary):
    """Every open pull request that involves you, each with its ``mark`` (you,
    bad, ready, wait or draft) and what that ``says``: the reviews you were
    asked for, then your own, the ones to fix first. ``failing`` is set where
    its checks are. What you archived on the Pull requests screen is left out."""
    archived = summary.get("archived") or {}
    shown = lambda rows: [row for row in rows or () if not pr_manager.still_archived(row, archived)]
    mine = shown(summary.get("mine"))
    bad, ready, wait = sort_mine(mine)
    found = [(row, "you", "%s asked for your review" % _line(row.get("author"), STRONG_MAX - 25, "Someone"), False)
             for row in shown(summary.get("waiting")) if not row.get("isDraft")]
    found += [(row, "bad", _bad_reason(reasons), any(reason["kind"] == "checks" for reason in reasons)) for row, reasons in bad]
    for row in ready:
        approvers = [login for login in row.get("approvedBy") or () if isinstance(login, str) and login]
        found.append((row, "ready", "Approved by %s" % approvers[0] if approvers else "Ready to merge", False))
    for row in wait:
        reviewer = _reviewer(row)
        found.append((row, "wait", "%s to review" % reviewer if reviewer else "In review", False))
    found += [(row, "draft", "Draft", False) for row in mine if row.get("isDraft") and row.get("state", "OPEN") == "OPEN"]
    return [{"row": row, "mark": mark, "says": says, "failing": failing} for row, mark, says, failing in found]


def _title(row):
    return _line(row.get("title"), TITLE_MAX, "#%s" % row.get("number"))


def vault_widget(summary, now):
    """The Pull requests widget for the Vaults page, from what
    Manager.vault_summary() returned, in the shape vault_board.clean_offered
    checks. With nothing fetched yet it still offers itself, saying how to
    fill it in."""
    widget = {"id": WIDGET_ID, "name": "Pull requests",
              "about": "What needs you, what waits on others, and how many are open",
              "icon": "pull-request", "size": "2x2",
              "link": {"label": "Open pull requests", "href": "#prs"}}
    if summary is None:
        return {**widget, "lead": {"text": "Pull requests"}, "empty": NEVER_FETCHED}
    found = involving(summary)
    needs, waiting = [], []
    for pull in found:
        row, mark, href = pull["row"], pull["mark"], pr_href(pull["row"])
        if mark in ("you", "bad", "ready"):
            review = mark == "you"
            needs.append({"title": _title(row), "strong": _line(pull["says"], STRONG_MAX),
                          "meta": _line(_where(row, now, review and row.get("waitingSince") or row.get("updatedAt")), META_MAX),
                          "mark": mark, "href": href,
                          "action": {"label": "Review", "href": href, "primary": True} if review
                          else {"label": "See checks" if pull["failing"] else "Open", "href": href}})
        elif mark == "wait":
            reviewer = _reviewer(row)
            waiting.append({"title": _title(row),
                            "meta": _line("%s \u00b7 %s" % (pull["says"], _where(row, now, row.get("updatedAt"))), META_MAX),
                            "face": {"initial": reviewer[0].upper() if reviewer else "?",
                                     "hue": _hue(reviewer or str(row.get("author") or ""))},
                            "href": href})
    all_failing = all(pull["failing"] for pull in found if pull["mark"] == "bad")
    bar = []
    for tone, label in (("you", "%d to review"), ("bad", "%d failing" if all_failing else "%d to fix"),
                        ("ready", "%d ready to merge"), ("wait", "%d waiting on others")):
        count = sum(pull["mark"] == tone for pull in found)
        if count:
            bar.append({"tone": tone, "count": count, "label": label % count})
    count = len(needs)
    lead = {"text": "Nothing needs you"} if not count else \
        {"count": count, "text": "pull request needs you" if count == 1 else "pull requests need you"}
    lead["meta"] = "%d open" % sum(part["count"] for part in bar)
    widget["lead"] = lead
    if bar:
        widget["bar"] = bar
    groups = []
    if needs:
        groups.append({"title": None, "rows": needs[:NEEDS_YOU_SHOWN]})
    if waiting:
        groups.append({"title": "Waiting on others", "rows": waiting[:WAITING_SHOWN]})
    if groups:
        widget["groups"] = groups
    else:
        widget["empty"] = "No open pull requests."
    return widget


# What Review in Orc starts on (PR_REVIEW_DEFAULT in ui/js/launch-options.js),
# until Settings or a model upgrade saves another choice as `ui.prReview`.
REVIEW_DEFAULT = {"agent": "claude", "model": model_defaults.OPUS, "effort": "high"}


# The most reviews one press starts (REVIEW_BATCH_MAX in your-reviews.js): each is
# an agent of its own.
REVIEW_BATCH_MAX = 20


def review_choice(config):
    ui = config.get("ui") if isinstance(config, dict) else None
    saved = ui.get("prReview") if isinstance(ui, dict) else None
    # A model only means something on its own agent, so the two are read together.
    if (not isinstance(saved, dict)
            or not all(isinstance(saved.get(key), str) and saved[key].strip() for key in ("agent", "model"))):
        return dict(REVIEW_DEFAULT)
    effort = saved.get("effort")
    return {"agent": saved["agent"].strip(), "model": saved["model"].strip(),
            "effort": effort if isinstance(effort, str) and effort else REVIEW_DEFAULT["effort"]}


class Service:
    pr_manager = pr_manager

    def model_places(self, config):
        choice = review_choice(config)
        return [model_upgrades.place("pr-review", "Pull request reviews", choice["agent"], ("ui", "prReview"), choice)]

    def __init__(self, context):
        self.context = context
        self._lock = threading.Lock()
        self._manager = None

    def manager(self):
        config_dir = (str(self.context["config_dir"]()) if "config_dir" in self.context
                      else str(self.context["home"] / ".orc"))
        runs_dir = (str(self.context["runs_dir"]()) if "runs_dir" in self.context
                    else str(self.context["home"] / ".orc" / "runs"))
        read_config = (self.context["read_config_full"] if "read_config_full" in self.context
                       else lambda: _read_disk_config(self.context["home"] / ".orc"))
        with self._lock:
            if self._manager is None or (self._manager.config_dir, self._manager.runs_dir) != (config_dir, runs_dir):
                # The Slack plugin's sign-in, None while it is off.
                slack = self.context.get("slack_link") or (lambda: None)
                def authored():
                    service = self.context.get("github_alerts_source", lambda: None)()
                    return service.alerts.authored() if service else None

                self._manager = pr_manager.Manager(config_dir, runs_dir, read_config, slack=slack, authored=authored)
            return self._manager

    def _active_manager(self):
        if "pr_manager" in self.context:
            override = self.context["pr_manager"]()
            if override is not None:
                return override
        return self.manager()

    def handle(self, handler, method, path):
        if not ((method == "GET" and path in GET_ROUTES) or (method == "POST" and path in POST_ROUTES)):
            return False
        if not self.context["is_enabled"]():
            handler.json_error(404, "Pull requests is disabled.", False)
            return True
        try:
            if method == "GET":
                manager = self._active_manager()
                query = parse_qs(urlsplit(handler.path).query)
                if path == "/api/prs":
                    snapshot = manager.snapshot(query.get("refresh") == ["1"])
                    handler.send_body(json.dumps(snapshot).encode(), "application/json")
                elif path == "/api/prs/run-repos":
                    handler.send_body(json.dumps(manager.run_repositories()).encode(), "application/json")
                elif path == "/api/prs/ask-review":
                    offer = manager.ask_review_offer((query.get("url") or [""])[0])
                    handler.send_body(json.dumps(offer).encode(), "application/json")
                elif path == "/api/prs/slack-people":
                    people = manager.slack_people((query.get("url") or [""])[0], (query.get("q") or [""])[0])
                    handler.send_body(json.dumps(people).encode(), "application/json")
                elif path == "/api/prs/pr":
                    detail = manager.detail((query.get("url") or [""])[0])
                    handler.send_body(json.dumps(detail).encode(), "application/json")
                else:
                    repos = manager.repositories(
                        (query.get("q") or [""])[0],
                        force=query.get("refresh") == ["1"],
                    )
                    handler.send_body(json.dumps(repos).encode(), "application/json")
                return True

            if path == "/api/prs/refresh":
                handler.send_body(json.dumps(self._active_manager().refresh()).encode(), "application/json")
                return True

            if path == "/api/prs/onboarding":
                data = handler.read_json_object(64 * 1024)
                if data is None:
                    handler.json_error(400, "expected a JSON object")
                    return True
                snapshot = self._active_manager().save_repo_scope(data, self.context["update_config"])
                handler.send_body(json.dumps(snapshot).encode(), "application/json")
                return True

            if path == "/api/prs/lists":
                data = handler.read_json_object(64 * 1024)
                if data is None:
                    handler.json_error(400, "expected a JSON object")
                    return True
                snapshot = self._active_manager().save_board_lists(data, self.context["update_config"])
                handler.send_body(json.dumps(snapshot).encode(), "application/json")
                return True

            if path == "/api/prs/archive":
                data = handler.read_json_object(16 * 1024)
                if data is None:
                    handler.json_error(400, "expected a JSON object")
                    return True
                snapshot = self._active_manager().save_archive(data, self.context["update_config"])
                handler.send_body(json.dumps(snapshot).encode(), "application/json")
                return True

            if path == "/api/prs/merge":
                data = handler.read_json_object(16 * 1024)
                if data is None:
                    handler.json_error(400, "expected a JSON object")
                    return True
                url, head = data.get("url"), data.get("headOid")
                if not isinstance(head, str) or not head:
                    handler.json_error(400, "headOid is required")
                    return True
                method, base = data.get("method"), data.get("base")
                if not all(value is None or isinstance(value, str) for value in (method, base)):
                    handler.json_error(400, "method and base must be strings")
                    return True
                url = url if isinstance(url, str) else ""
                result = self._active_manager().merge(url, head, method, base, self.context.get("point_at_main"))
                # Runs linking the PR read it merged now, not at the next poll.
                self.context.get("pr_merged", lambda _url: None)(url)
                handler.send_body(json.dumps(result).encode(), "application/json")
                return True

            data = handler.read_json_object(16 * 1024)
            if data is None:
                handler.json_error(400, "expected a JSON object")
                return True
            if path in ("/api/prs/eyes", "/api/prs/done") and self.context.get("is_preview", lambda: False)():
                handler.json_error(409, "React in Slack from Orc itself, not from a preview.")
                return True
            if path in ("/api/prs/ask-review", "/api/prs/nudge") and self.context.get("is_preview", lambda: False)():
                handler.json_error(409, "Post to Slack from Orc itself, not from a preview.")
                return True
            if path == "/api/prs/ask-review":
                url, channel, text = (data.get(key) for key in ("url", "channel", "text"))
                result = self._active_manager().ask_review(url if isinstance(url, str) else "", channel, text,
                                                           self.context["update_config"])
                handler.send_body(json.dumps(result).encode(), "application/json")
                return True
            if path in ("/api/prs/reviewer", "/api/prs/eyes", "/api/prs/done", "/api/prs/nudge"):
                manager = self._active_manager()
                act = {"/api/prs/reviewer": manager.request_review, "/api/prs/eyes": manager.add_eyes,
                       "/api/prs/done": manager.add_done, "/api/prs/nudge": manager.nudge}[path]
                url = data.get("url")
                handler.send_body(json.dumps(act(url if isinstance(url, str) else "")).encode(), "application/json")
                return True
            agent = data.get("agent", "claude")
            if agent not in self.context["new_conv_agents"]():
                handler.json_error(400, self.context["agent_refusal"](agent))
                return True
            url = data.get("url")
            url = url if isinstance(url, str) else ""
            if path == "/api/prs/resolve-conflict":
                # The composer's own agent and model, as card launches use;
                # orchestrator_start_run checks the runner can start here.
                launch = {"agent": agent, **{key: data[key] for key in ("model", "effort")
                                             if isinstance(data.get(key), str) and data[key]}}
                result = self._active_manager().resolve_conflict(url, launch, self.context["orchestrator_start_run"])
                handler.send_body(json.dumps(result).encode(), "application/json")
                return True
            if agent not in self.context["core_agents"]():
                handler.json_error(400, "Local review does not support %s yet" % self.context["agent_label"](agent))
                return True
            orchestration_enabled = data.get("orchestration", False)
            if type(orchestration_enabled) is not bool:
                handler.json_error(400, "orchestration must be boolean")
                return True
            if orchestration_enabled and self.context["orchestration_refusal"](agent):
                handler.json_error(400, self.context["orchestration_refusal"](agent))
                return True
            if orchestration_enabled and self.context["is_preview"]():
                handler.json_error(409, "orchestrated launches are unavailable in preview")
                return True
            manager = self._active_manager()
            # start_run validates both; left out, the server's review defaults apply.
            launch = {"agent": agent, "orchestration": orchestration_enabled,
                      **{key: data[key] for key in ("model", "effort", "orchestrationPreset")
                         if data.get(key) is not None}}
            if path == "/api/prs/review-batch":
                result = self._queue_reviews(manager, data, launch)
                handler.send_body(json.dumps(result).encode(), "application/json")
                return True
            detail = self._reviewable(manager, url)
            linked = self._chosen_linked(detail, data.get("linked"))
            worktree, prompt = self._review_checkout(manager, detail)
            # Each linked pull request is checked out in its own project, so
            # its app starts beside this one's.
            linked = [{**pull, "project": pull["start"]["project"],
                       "checkout": manager.prepare_review_worktree(
                           pull["start"]["project"], pull["repo"], pull["number"], pull["baseRef"])}
                      for pull in linked]
            # Core starts the checkout's app and one review run, its QA steps
            # seeded from the pull request's QA section.
            handler.start_qa_review(detail, worktree, {**launch, "repo": detail["review"]["project"]}, prompt, linked)
            return True
        except pr_manager.PrManagerError as error:
            handler.json_error(error.status, error.message)
            return True

    @staticmethod
    def _reviewable(manager, url):
        """The pull request at `url`, refused when Orc has no project to check it out in."""
        detail = manager.detail(url)
        if not detail["review"]["available"]:
            raise pr_manager.PrManagerError(409, detail["review"]["reason"])
        return detail

    @staticmethod
    def _review_checkout(manager, detail):
        """The PR's own worktree, and the prompt its review starts with."""
        worktree = manager.prepare_review_worktree(
            detail["review"]["project"], detail["repo"], detail["number"], detail["baseRef"])
        return worktree, pr_manager.review_prompt(detail, (detail.get("viewer") or {}).get("login"))

    def _queue_reviews(self, manager, data, launch):
        """Queue one review of each PR in `urls`, all on the same `launch`,
        and answer at once: the starts carry on with the page closed. A PR
        whose review is already on its way is left to it."""
        urls = data.get("urls")
        if (not isinstance(urls, list) or not 1 <= len(urls) <= REVIEW_BATCH_MAX
                or not all(isinstance(url, str) and pr_manager.PR_URL_RE.fullmatch(url) for url in urls)):
            raise pr_manager.PrManagerError(400, "urls must be a list of 1 to %d pull request URLs" % REVIEW_BATCH_MAX)
        tasks = {task: data.get(task, False) for task in ("eyes", "reviewer")}
        if not all(type(ticked) is bool for ticked in tasks.values()):
            raise pr_manager.PrManagerError(400, "eyes and reviewer must be boolean")
        if tasks["eyes"] and self.context["is_preview"]():
            raise pr_manager.PrManagerError(409, "React in Slack from Orc itself, not from a preview.")
        current = manager.review_runs()
        queued, skipped = [], []
        for url in dict.fromkeys(urls):
            key = pr_manager.key_for_url(url)
            repo = key.split("#")[0]
            choices = {**launch, **tasks}
            added = manager.reviews.add(
                key, repo, choices, current=current.get(key),
                start=lambda url=url, choices=choices: self._start_queued_review(manager, url, launch, choices))
            (queued if added else skipped).append(url)
        return {"queued": queued, "skipped": skipped, "reviewRuns": manager.review_runs()}

    def _start_queued_review(self, manager, url, launch, choices):
        """One queued PR, in the order Start review does it: your eyes on its
        Slack post, you as its reviewer, then the review, whose app waits for
        Start in the QA window. What is already done is not done again. A tick
        that is refused comes off `choices`, which Try again sends back."""
        detail = self._reviewable(manager, url)
        # It can wait behind a long queue, and be merged by the time its turn comes.
        if detail["state"] != "OPEN":
            raise pr_manager.PrManagerError(409, "This pull request is already %s." % detail["state"].lower())
        viewer = str((detail.get("viewer") or {}).get("login") or "").lower()
        asked = [login.lower() for login in detail.get("requestedReviewers") or ()]
        slack = detail.get("slack") if detail.get("slackShown") is not False else None
        for tick, wanted, act in (
                ("eyes", slack and not slack.get("byYou"), manager.add_eyes),
                ("reviewer", viewer not in asked and viewer != detail["author"].lower(), manager.request_review)):
            if not choices[tick] or not wanted:
                continue
            try:
                act(url)
            except pr_manager.PrManagerError as error:
                choices[tick] = False
                raise pr_manager.PrManagerError(error.status, "%s. Try again starts the review without it."
                                                % error.message.rstrip(".")) from None
        worktree, prompt = self._review_checkout(manager, detail)
        reply = self.context["start_pr_review"](
            detail, worktree, {**launch, "repo": detail["review"]["project"]}, prompt)
        if not reply.get("runId"):
            raise pr_manager.PrManagerError(409, reply.get("error") or "Orc could not start the review.")

    @staticmethod
    def _chosen_linked(detail, chosen):
        """The linked pull requests Start review was ticked for, as the page
        listed them. Only ones the page offered to start can start: a link
        the page never showed, or one it said can't start, is refused."""
        if chosen is None:
            return []
        if not isinstance(chosen, list) or not all(isinstance(url, str) for url in chosen) \
                or len(chosen) > pr_manager.LINKED_SHOWN_MAX:
            raise pr_manager.PrManagerError(400, "linked must be a list of pull request URLs")
        offered = {pull["url"]: pull for pull in (detail.get("linked") or {}).get("items") or []}
        picked = []
        for url in dict.fromkeys(chosen):
            pull = offered.get(url)
            if pull is None:
                raise pr_manager.PrManagerError(409, "%s is no longer linked to this pull request. "
                                                     "Reload the page." % url)
            if not pull["start"]["available"]:
                raise pr_manager.PrManagerError(409, "%s#%s can't start: %s" % (
                    pull["repo"], pull["number"], pull["start"]["reason"]))
            picked.append(pull)
        return picked

    def vault_widgets(self, clock=time.time):
        """The one widget Pull requests offers the Vaults page, from what the
        Pull requests screen last fetched. It never asks GitHub or Slack."""
        if not self.context["is_enabled"]():
            return []
        return [vault_widget(self._active_manager().vault_summary(), clock())]

    def ready(self):
        """Whether an automation could list your pull requests. GitHub isn't asked."""
        try:
            return bool(self._active_manager().automation_options())
        except pr_manager.SourceError:
            return False

    def open_pulls(self):
        """The open pull requests that you opened or were asked to review, from a
        GitHub read that ended just now, for Orc's own use, such as an automation
        that writes a stand-up. Raises why when GitHub can't be read. No route serves this."""
        return [{"title": _title(pull["row"]), "says": _line(pull["says"], STRONG_MAX), "url": pull["row"]["url"],
                 "place": "%s #%s" % (pull["row"]["repo"].split("/")[-1], pull["row"]["number"])}
                for pull in involving(self._active_manager().automation_summary())]

    def reset_manager(self):
        with self._lock:
            self._manager = None

    def deactivate(self):
        self.reset_manager()
        return True

    def resume(self):
        return True


def activate(context):
    return Service(context)
