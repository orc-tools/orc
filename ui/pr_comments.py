"""What people said on a pull request that nobody has answered.

This is read from the PR as it stands, never worked out from its events, so an
approval that brings a comment, or a comment from before Orc first looked,
counts like any other. A comment waits until you reply, its thread is resolved
or a review round takes it. Review bots are left out: their reviews have cards
and verdicts of their own (ui/zerohands_review.py).

``candidates`` reads the ids alone, which the list of open PRs carries on every
read (ui/github/pr_manager.py). When they move, ``read`` asks GitHub for the
words, once, and pr_updates keeps them with the run.
"""
from __future__ import annotations

import contextlib
import json
import os
import re
from typing import Any, Callable, Iterable

import zerohands_review
from run_pull_request import key_for_url

REPLIES_FILE = "pr-replies.json"
QUESTIONS_FILE = "pr-review-questions.json"
LEDGER_FILE = "pr-comments.mdx"
# The lines of a diff hunk nearest the comment, as GitHub shows above it.
HUNK_LINES = 4
SHOWN_MAX = 50
ASKING_STATES = ("COMMENTED", "CHANGES_REQUESTED")
LINKED_ID = re.compile(r"#(?:discussion_r|pullrequestreview-|issuecomment-)(\d+)")

QUERY = """query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    author { login }
    recentComments: comments(last: 50) { nodes { databaseId url createdAt body author { login __typename } } }
    reviews(last: 100) { nodes { databaseId url submittedAt state body author { login __typename } } }
    reviewThreads(last: 100) { nodes { isResolved path line originalLine
      comments(last: 20) { nodes { databaseId url state createdAt body diffHunk author { login __typename }
        pullRequestReview { submittedAt } } } } }
  } }
}"""


def _nodes(connection: Any) -> list[dict[str, Any]]:
    return [node for node in (connection or {}).get("nodes") or [] if isinstance(node, dict)]


def _login(entry: dict[str, Any]) -> str:
    return (entry.get("author") or {}).get("login") or ""


def _person(entry: dict[str, Any], me: str) -> bool:
    """Someone other than you, and not a bot."""
    login, author = _login(entry), entry.get("author") or {}
    return bool(login and login.lower() != me and author.get("__typename") != "Bot"
                and not login.endswith("[bot]") and not zerohands_review.is_reviewer(login))


def _said(node: dict[str, Any], author_login: str) -> tuple[list[dict[str, Any]], str]:
    """Every comment of a person's that could still wait, and when you last
    wrote on the PR itself. A thread's comments count from your last one in it;
    a draft of yours is not a reply yet. A light read has no ``body``."""
    me, found = author_login.lower(), []
    for thread in _nodes(node.get("reviewThreads")):
        if thread.get("isResolved"):
            continue
        said = [entry for entry in _nodes(thread.get("comments")) if entry.get("state") != "PENDING"]
        mine = max((index for index, entry in enumerate(said) if _login(entry).lower() == me), default=-1)
        for entry in said[mine + 1:]:
            if _person(entry, me):
                # A comment drafted before a push reaches you with its review.
                at = (entry.get("pullRequestReview") or {}).get("submittedAt") or entry.get("createdAt")
                found.append({**entry, "id": "c%s" % entry.get("databaseId"), "at": at, "thread": thread})
    found += [{**entry, "id": "review-%s" % entry.get("databaseId"), "at": entry.get("submittedAt")}
              for entry in _nodes(node.get("reviews"))
              if entry.get("state") in ASKING_STATES and _person(entry, me)]
    replied = ""
    for entry in _nodes(node.get("recentComments")):
        if _person(entry, me):
            found.append({**entry, "id": "comment-%s" % entry.get("databaseId"), "at": entry.get("createdAt")})
        elif _login(entry).lower() == me and not (entry.get("body") or "").lstrip().startswith("/"):
            # A command to a bot, such as `/zerohands review`, answers no one.
            replied = max(replied, entry.get("createdAt") or "")
    return [entry for entry in found if entry.get("databaseId")], replied


def _cut_short(node: dict[str, Any]) -> bool:
    """Whether GitHub has more threads or comments than this read asked for."""
    threads = node.get("reviewThreads")
    return any((part or {}).get("totalCount", 0) > len(_nodes(part)) for part in (
        threads, node.get("recentComments"), *(thread.get("comments") for thread in _nodes(threads))))


def candidates(node: dict[str, Any], author_login: str) -> list[str]:
    """The ids that could wait, and when you last wrote on the PR: what moves
    whenever the answer could. [] when no person has said anything. A PR with
    more than the light read shows moves with every update instead."""
    said, replied = _said(node, author_login)
    return sorted({entry["id"] for entry in said}) + ([replied] if replied and said else []) \
        + (["more:%s" % node.get("updatedAt")] if _cut_short(node) else [])


def waiting(node: dict[str, Any], author_login: str) -> list[dict[str, Any]]:
    """The unanswered comments of a full read, oldest first, each the `comment`
    of a question in pr-review-questions.json plus its ``id`` and when it came."""
    said, replied = _said(node, author_login)
    found = []
    for entry in said:
        thread = entry.get("thread")
        if not (entry.get("body") or "").strip() or (thread is None and (entry["at"] or "") <= replied):
            continue
        comment = {"id": entry["id"], "author": _login(entry), "body": entry["body"].strip(),
                   "url": entry.get("url") or "", "bot": False, "at": entry["at"]}
        if thread is not None:
            hunk = "\n".join((entry.get("diffHunk") or "").splitlines()[-HUNK_LINES:])
            place = {"path": thread.get("path"), "line": thread.get("line") or thread.get("originalLine"), "diffHunk": hunk}
            comment.update({key: value for key, value in place.items() if value})
        found.append(comment)
    return sorted(found, key=lambda comment: comment["at"] or "")[-SHOWN_MAX:]


def read(url: str, graphql: Callable[..., tuple[dict[str, Any], Any]]) -> list[dict[str, Any]] | None:
    """What waits on the PR now, or None when GitHub did not say."""
    key = key_for_url(url)
    if not key:
        return None
    repo, number = key.split("#")
    owner, name = repo.split("/")
    data, _errors = graphql(QUERY, {"owner": owner, "name": name, "number": int(number)}, job="run-prs")
    pull = ((data or {}).get("repository") or {}).get("pullRequest")
    author = ((pull or {}).get("author") or {}).get("login")
    return waiting(pull, author) if author else None


def _json(run_dir: str, name: str) -> dict[str, Any]:
    try:
        with open(os.path.join(run_dir, name)) as handle:
            value = json.load(handle)
    except (OSError, ValueError):
        return {}
    return value if isinstance(value, dict) else {}


def _dicts(values: Any) -> Iterable[dict[str, Any]]:
    return (value for value in values or [] if isinstance(value, dict))


def handled_ids(run_dir: str) -> set[str]:
    """The numbers of the comments an earlier round already answered: its
    replies, and the round ledger's comment ids."""
    done: set[str] = set()
    replies = _json(run_dir, REPLIES_FILE)
    for reply in _dicts(replies.get("replies")):
        if reply.get("commentId") not in (None, ""):
            done.add(str(reply["commentId"]))
    for thread in _dicts(replies.get("threads")):
        done.update(LINKED_ID.findall(str(thread.get("url") or "")))
    with contextlib.suppress(OSError):
        with open(os.path.join(run_dir, LEDGER_FILE), encoding="utf-8", errors="replace") as handle:
            done.update(re.findall(
                r"\b(?:c|review-|comment-|discussion_r|pullrequestreview-|issuecomment-)(\d{5,})\b", handle.read()))
    return done


def taken_ids(run_dir: str, meta: dict[str, Any]) -> set[str]:
    """``handled_ids``, and the comments a round is asking you about or working
    on. A round called off leaves its questions behind, which take nothing."""
    feedback = meta.get("prFeedback")
    if meta.get("status") != "running" and (feedback if isinstance(feedback, dict) else {}).get("state") != "awaiting-answers":
        return handled_ids(run_dir)
    asked = set()
    for question in _dicts(_json(run_dir, QUESTIONS_FILE).get("questions")):
        asked.add(number_of(str(question.get("id") or "")))
        asked.update(LINKED_ID.findall(str((question.get("comment") or {}).get("url") or "")))
    return handled_ids(run_dir) | (asked - {""})


def number_of(comment_id: str) -> str:
    """GitHub's number in one of these ids: "c5030081768" is 5030081768."""
    match = re.fullmatch(r"(?:c|review-|comment-)(\d+)", comment_id)
    return match[1] if match else ""
