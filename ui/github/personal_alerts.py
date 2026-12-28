"""Personal alerts for the signed-in viewer's open pull requests."""
import re
from typing import NamedTuple
from urllib.parse import urlsplit

from github_provider import component

pr_manager = component("pr_manager")


class Snapshot(NamedTuple):
    viewer: str
    hints: dict
    records: dict
    checks: dict | None = None


class Event(NamedTuple):
    key: str
    at: str
    pr: str
    kind: str
    message: str
    url: str
    category: str
    actor: str = ""
    snippet: str = ""
    bot: bool = False
    approval: bool = False
    commit: str = ""  # the one a review is of


BURST_SECONDS = 120
SNIPPET_CHARS = 140
# Markdown images, HTML tags and comments say nothing a notification can show.
NOISE = re.compile(r"<!--.*?-->|!\[[^\]]*\]\([^)]*\)|<[^>]+>", re.S)
# Zerohands posts this when a review starts, then edits the same comment if the
# review fails. Skip it before it counts as seen, so the edited note still alerts.
REVIEW_STARTED = re.compile(r"[^\w>]*Advisory review in progress\b")
FAILURES = {"FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"}


def snippet(text):
    """The start of a comment as one line: quoted reply lines, images and tags
    dropped, whitespace collapsed, cut at a word with an ellipsis."""
    if not isinstance(text, str):
        return ""
    lines = (line for line in NOISE.sub(" ", text).splitlines() if not line.lstrip().startswith(">"))
    flat = " ".join(" ".join(lines).split())
    if len(flat) <= SNIPPET_CHARS:
        return flat
    cut = flat[:SNIPPET_CHARS - 1]
    return (cut.rsplit(" ", 1)[0] if " " in cut[SNIPPET_CHARS // 2:] else cut).rstrip(" ,.;:") + "\u2026"


def review_started(text, bot):
    return bot and isinstance(text, str) and bool(REVIEW_STARTED.match(text))


def nodes(connection):
    return (connection or {}).get("nodes") or []


COMMENT_FIELDS = "id url createdAt bodyText author {login __typename}"
THREAD_FIELDS = "id comments(last:10) {pageInfo {hasPreviousPage startCursor} nodes {" + COMMENT_FIELDS + "}}"
CHECK_FIELDS = ("... on CheckRun {id databaseId name status conclusion completedAt detailsUrl url checkSuite {app {slug}}} "
                "... on StatusContext {id context state createdAt targetUrl description}")


# Check every head, including PRs whose discussion timestamp did not move.
INDEX = """query($cursor:String) {
  viewer { login pullRequests(first:49, after:$cursor, states:OPEN, orderBy:{field:CREATED_AT,direction:DESC}) {
    pageInfo { hasNextPage endCursor } nodes {
      id url headRefOid number repository { nameWithOwner isArchived } mergeable
      updatedAt totalCommentsCount reviews(last:1) { totalCount nodes { id submittedAt state } }
      commits(last:1) { nodes { commit { oid committedDate statusCheckRollup { id state
        contexts(first:100) { pageInfo { hasNextPage endCursor } nodes { %s } }
      } } } }
    }
  } }
}""" % CHECK_FIELDS
REVIEW_FIELDS = "id url submittedAt state bodyText commit {oid} author {login __typename}"
DETAILS = """query($ids:[ID!]!) {
  viewer { login }
  nodes(ids:$ids) { ... on PullRequest {
    id %s
    comments(last:30) { totalCount pageInfo { hasPreviousPage startCursor } nodes { %s } }
    reviews(last:100) { pageInfo { hasPreviousPage startCursor } nodes { %s } }
    reviewThreads(last:30) { pageInfo { hasPreviousPage startCursor } nodes { %s } }
  } }
}""" % (pr_manager.PR_METADATA + pr_manager.LABEL_EVENTS, COMMENT_FIELDS, REVIEW_FIELDS, THREAD_FIELDS)


def request(query, *, job="pr-alerts", **variables):
    try:
        data, errors = pr_manager.graphql(query, variables, job=job)
    except pr_manager.SourceError as exc:
        raise ValueError(str(exc)) from exc
    if errors or not data:
        raise ValueError("GitHub could not finish reading the pull requests. Orc will retry.")
    return data


def all_nodes(parent, typename, field, fields, *, forward=False, job="pr-alerts"):
    page = parent.get(field) or {}
    while True:
        yield from nodes(page)
        info = page.get("pageInfo") or {}
        more, cursor = ("hasNextPage", "endCursor") if forward else ("hasPreviousPage", "startCursor")
        if not info.get(more):
            return
        args = "first:100,after:$cursor" if forward else "last:100,before:$cursor"
        query = ("query($id:ID!,$cursor:String!){node(id:$id){... on " + typename + "{" + field
                 + "(" + args + "){nodes{" + fields + "} pageInfo{" + more + " " + cursor + "}}}}}")
        data = request(query, job=job, id=parent["id"], cursor=info[cursor])
        if not data.get("node"):
            raise ValueError("The pull request changed. Orc will retry.")
        page = data["node"][field]


def github_url(value, fallback):
    if not isinstance(value, str):
        return fallback
    parts = urlsplit(value)
    return value if parts.scheme == "https" and parts.netloc == "github.com" else fallback


def discussion_events(pull, viewer):
    pr = pull["url"]
    discussions = list(all_nodes(pull, "PullRequest", "comments", COMMENT_FIELDS))
    discussions.extend(all_nodes(pull, "PullRequest", "reviews", REVIEW_FIELDS))
    for thread in all_nodes(pull, "PullRequest", "reviewThreads", THREAD_FIELDS):
        discussions.extend(all_nodes(thread, "PullRequestReviewThread", "comments", COMMENT_FIELDS))
    for item in discussions:
        login = (item.get("author") or {}).get("login")
        when = item.get("submittedAt") or item.get("createdAt")
        if not login or login.casefold() == viewer.casefold() or not when or item.get("state") == "PENDING":
            continue
        bot = pr_manager.is_bot(item.get("author"))
        if review_started(item.get("bodyText"), bot):
            continue
        verb = "reviewed your PR" if item.get("submittedAt") else "commented on your PR"
        yield Event(item["id"], when, pr, "github-discussion", f"{login} {verb}", github_url(item.get("url"), pr),
                    "reviews" if item.get("submittedAt") else "comments", login, snippet(item.get("bodyText")), bot,
                    item.get("state") == "APPROVED", (item.get("commit") or {}).get("oid") or "")


def check_contexts(rollup, job):
    return list(all_nodes(rollup, "StatusCheckRollup", "contexts", CHECK_FIELDS, forward=True, job=job))


def check_events(pull, checks=None):
    pr = pull["url"]
    for commit in nodes(pull.get("commits")):
        if commit["commit"]["oid"] != pull["headRefOid"]:
            raise ValueError("The pull request head changed. Orc will retry.")
        rollup = commit["commit"].get("statusCheckRollup") or {}
        contexts = check_contexts(rollup, "pr-alerts")
        if checks is not None:
            checks[pull["repository"]["nameWithOwner"].casefold(), pull["headRefOid"]] = contexts
        for job in contexts:
            if (job.get("conclusion") or job.get("state")) not in FAILURES:
                continue
            when = job.get("completedAt") or job.get("createdAt")
            if when:
                checks = pr + "/checks"
                if job.get("databaseId"):
                    checks += "?check_run_id=" + str(job["databaseId"])
                yield Event(pull["headRefOid"] + ":" + job["id"], when, pr, "github-check",
                            (job.get("name") or job.get("context") or "Check") + " failed",
                            github_url(job.get("detailsUrl") or job.get("targetUrl"), checks), "checks")


def delivery_event(event, payload):
    """Keep the fields needed to match a signed delivery to an open PR."""
    repo = (payload.get("repository") or {}).get("full_name")
    if not isinstance(repo, str):
        return None
    action = payload.get("action")
    if event in ("issue_comment", "pull_request_review_comment", "pull_request_review"):
        review = event == "pull_request_review"
        if action != ("submitted" if review else "created"):
            return None
        pull = payload.get("pull_request") or payload.get("issue") or {}
        if event == "issue_comment" and not pull.get("pull_request"):
            return None
        item = payload.get("review" if review else "comment") or {}
        login = (item.get("user") or {}).get("login")
        if not isinstance(login, str) or not item.get("node_id"):
            return None
        bot = item["user"].get("type") == "Bot" or login.endswith("[bot]")
        if review_started(item.get("body"), bot):
            return None
        return {"repo": repo, "number": pull.get("number"), "actor": login, "key": item["node_id"],
                "category": "reviews" if review else "comments",
                "at": item.get("submitted_at") or item.get("created_at"), "kind": "github-discussion",
                "message": login + (" reviewed your PR" if review else " commented on your PR"), "url": item.get("html_url"),
                "snippet": snippet(item.get("body")), "bot": bot,
                "approval": review and str(item.get("state")).casefold() == "approved",
                "commit": review and item.get("commit_id") or ""}
    if event == "check_run" and action == "completed":
        job = payload.get("check_run") or {}
        if (job.get("conclusion") or "").upper() in FAILURES and job.get("node_id"):
            return {"repo": repo, "sha": job.get("head_sha"), "key": job["node_id"], "at": job.get("completed_at"),
                    "kind": "github-check", "message": (job.get("name") or "Check") + " failed",
                    "url": job.get("html_url") or job.get("details_url")}
    if event == "workflow_run" and action == "completed":
        run = payload.get("workflow_run") or {}
        if (run.get("conclusion") or "").upper() in FAILURES and run.get("id"):
            return {"repo": repo, "sha": run.get("head_sha"), "key": f"workflow:{run['id']}:{run.get('run_attempt', 1)}",
                    "at": run.get("updated_at"), "kind": "github-check", "message": (run.get("name") or "Workflow") + " failed",
                    "url": run.get("html_url"), "workflow": True}
    if event == "status" and (payload.get("state") or "").upper() in FAILURES and payload.get("node_id"):
        return {"repo": repo, "sha": payload.get("sha"), "key": payload["node_id"], "at": payload.get("updated_at"),
                "kind": "github-check", "message": (payload.get("context") or "Check") + " failed",
                "url": payload.get("target_url")}
    return None


def matched_delivery(item, pull, viewer):
    if item["repo"].casefold() != pull["repository"]["nameWithOwner"].casefold() or not item.get("at"):
        return None
    if item["kind"] == "github-check":
        if item.get("sha") != pull["headRefOid"]:
            return None
        key = pull["headRefOid"] + ":" + item["key"]
    else:
        if item.get("number") != pull["number"] or item["actor"].casefold() == viewer.casefold():
            return None
        key = item["key"]
    pr = pull["url"]
    return Event(key, item["at"], pr, item["kind"], item["message"], github_url(item.get("url"), pr),
                 item.get("category", "checks"), item.get("actor") or "", item.get("snippet") or "", item.get("bot", False),
                 item.get("approval", False), item.get("commit") or "")


def bursts(events, window=BURST_SECONDS):
    """Group (event, stamp, ...) tuples into one alert per person per PR per burst.

    A review and the comments sent with it land within seconds of each other,
    so a person's discussion events on one PR within `window` of the burst's
    first one become one group. Other events stay on their own."""
    groups, open_burst = [], {}
    for item in sorted(events, key=lambda item: item[1]):
        event, stamp = item[0], item[1]
        if event.kind != "github-discussion" or not event.actor:
            groups.append([item])
            continue
        who = (event.pr, event.actor.casefold())
        burst = open_burst.get(who)
        if burst and stamp - burst[0][1] <= window:
            burst.append(item)
        else:
            open_burst[who] = burst = [item]
            groups.append(burst)
    return groups


def comment(events):
    """``(who, newest time)`` when one person's burst says something, else None.
    A bot's words, a failed check and an approval with nothing written do not
    count. Comments drafted in a review are dated when written, so the review
    that published them, a bare approval too, can give the time."""
    said = [event for event in events if event.kind == "github-discussion" and event.actor and not event.bot]
    if not any(event.snippet or not event.approval for event in said):
        return None
    return said[0].actor, max(event.at for event in said)


def feedback(events):
    """Whether one person's burst brings comments a review round can answer,
    by pr_manager.feedback_since's rule: an approval brings none, and a bot's
    count only when it reviews."""
    said = [event for event in events if event.kind == "github-discussion"]
    return (not any(event.approval for event in said)
            and any(not event.bot or event.category == "reviews" for event in said))


def combined(events):
    """One alert for a burst: the review leads, and its wording names both parts.
    It quotes the review's text, or the first comment's when the review has none."""
    lead = next((event for event in events if event.category == "reviews"), events[0])
    if len(events) == 1:
        return lead
    if not lead.snippet:
        lead = lead._replace(snippet=next((event.snippet for event in events if event.snippet), ""))
    categories = {event.category for event in events}
    if categories == {"reviews", "comments"}:
        return lead._replace(message=f"{lead.actor} reviewed and commented on your PR")
    return lead


def scan(deliveries=(), previous=None):
    """Publish a new snapshot only after all pages and detail batches succeed."""
    cursor = viewer = None
    pulls, hints, records, contexts = {}, {}, {}, {}
    events, changed = [], []
    while True:
        account = request(INDEX, cursor=cursor)["viewer"]
        if viewer and viewer != account["login"]:
            raise ValueError("The GitHub account changed. Orc will retry.")
        viewer = account["login"]
        page = account["pullRequests"]
        for pull in page["nodes"]:
            key = pull["id"]
            pulls[key] = pull
            hints[key] = (pull["headRefOid"], pull["updatedAt"], pull["totalCommentsCount"], pull["reviews"])
            checks = list(check_events(pull, contexts))
            for item in deliveries:
                if item.get("workflow") and any(e.url.startswith((item.get("url") or "") + "/job/") for e in checks):
                    continue
                matched = matched_delivery(item, pull, viewer)
                if matched:
                    events.append(matched)
            events.extend(checks)
            if not previous or viewer != previous.viewer or hints[key] != previous.hints.get(key):
                changed.append(key)
            else:
                rollup = pr_manager._rollup(pull)
                records[key] = dict(previous.records[key], mergeable=pull["mergeable"],
                                    checkStatus=pr_manager.check_status(rollup.get("state") if rollup else None))
        if not page["pageInfo"]["hasNextPage"]:
            break
        cursor = page["pageInfo"]["endCursor"]

    for start in range(0, len(changed), 12):
        ids = changed[start:start + 12]
        data = request(DETAILS, ids=ids)
        if data["viewer"]["login"] != viewer or len(data["nodes"]) != len(ids):
            raise ValueError("The GitHub account or its pull requests changed. Orc will retry.")
        for key, detail in zip(ids, data["nodes"]):
            pull = pulls[key]
            if (not detail or detail["id"] != key or detail["state"] != "OPEN"
                    or detail["headRefOid"] != pull["headRefOid"]):
                raise ValueError("The pull request changed during the scan. Orc will retry.")
            events.extend(discussion_events(detail, viewer))
            records[key] = pr_manager.normalize_pr(dict(detail, commits=pull["commits"], recentComments=detail["comments"]))

    board = [records[key] for key, pull in pulls.items() if not pull["repository"]["isArchived"]]
    return Snapshot(viewer, hints, records, contexts), board, events
