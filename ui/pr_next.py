"""The one press each of a run's open pull requests is waiting for.

- ``ask``: Zerohands passed the commit it is at, and nobody has been asked to
  review it yet.
- ``nudge``: it was posted to a review channel, and a working day has gone by
  with no reaction or review.
- ``merge``: it is approved, its checks are green and GitHub can merge it.

Pure rules over what orc-ui's watch loop has already read; note_next_presses in
ui/serve.py saves the answers in the run's ``pr-updates.json`` and the run list
carries them as ``prReview.next``. Nothing here posts or merges.
"""
from __future__ import annotations

from collections.abc import Callable, Iterable
from datetime import datetime, time as clock_time, timedelta
from typing import Any

import pr_updates
from iso_time import iso_epoch
from run_pull_request import key_for_url

# A working day, in this computer's local time, Monday to Friday.
OPENS, CLOSES = clock_time(9), clock_time(18)
WORKING_DAY_SECONDS = 9 * 60 * 60
# How long after its run ends Zerohands' review can still turn up.
REVIEW_LATE_SECONDS = 10 * 60
# A read of a review channel older than this, as when the computer has just
# woken, may have missed a post, or the reaction a nudge would chase.
SLACK_FRESH_SECONDS = 15 * 60

Row = dict[str, Any]


def worked_seconds(since: float, until: float) -> float:
    """Working time between two epoch times, no more than a working day of it."""
    start, end = datetime.fromtimestamp(since), datetime.fromtimestamp(until)
    total, day = 0.0, start.date()
    while day <= end.date() and total < WORKING_DAY_SECONDS:
        if day.weekday() < 5:
            opens, closes = datetime.combine(day, OPENS), datetime.combine(day, CLOSES)
            total += max(0.0, (min(end, closes) - max(start, opens)).total_seconds())
        day += timedelta(days=1)
    return total


def nudge_due(since: str | None, now: float) -> bool:
    """Whether a working day has passed since `since`, an ISO time."""
    posted = iso_epoch(since)
    return posted is not None and worked_seconds(posted, now) >= WORKING_DAY_SECONDS


def approvers(row: Row) -> list[str]:
    """Whose approval the PR has: the people who approved it, else Zerohands
    when its approval is for the last push."""
    people = list(row.get("approvedBy") or [])
    return people or (["Zerohands"] if _zerohands_approved(row) else [])


def _zerohands_approved(row: Row) -> bool:
    verdict = row.get("zerohands") or {}
    return bool(verdict.get("approved") and (verdict.get("reviewedAt") or "") >= (row.get("lastCommitAt") or ""))


def _approved(row: Row) -> bool:
    """Approved as far as GitHub is concerned. A repository whose rules want
    more than Zerohands says so in `reviewDecision`; one without rules says
    nothing. A saved row from before Orc read that field cannot tell."""
    return bool(approvers(row)) and "reviewDecision" in row and row["reviewDecision"] in (None, "", "APPROVED")


def _approved_before_last_commit(row: Row) -> bool:
    """Whether the people who approved it have not seen its last commit. GitHub
    still counts them where a repository keeps stale approvals."""
    return bool(row.get("approvedBy") and row.get("approvedAt") and row["approvedAt"] < (row.get("lastCommitAt") or ""))


def merge_hold(row: Row) -> str | None:
    """What stops an open PR merging, in the words that follow its number, or
    None when it can merge now."""
    if row.get("isDraft"):
        return "is a draft"
    if row.get("changesRequestedBy"):
        return "has changes requested"
    if not _approved(row):
        return "isn't approved yet"
    if row.get("checkStatus") == "failure":
        return "has failing checks"
    if row.get("checkStatus") == "pending":
        return "still has checks running"
    if row.get("mergeable") == "CONFLICTING":
        return "conflicts with %s" % (row.get("baseRef") or "its base")
    if row.get("mergeable") != "MERGEABLE":
        return "can't merge yet"
    return None


def _related(row: Row, mine: dict[str, Row]) -> list[dict[str, Any]]:
    """The stacked and linked PRs that are not ready to merge with this one."""
    refs = [("stacked", row.get("stackedOn"))] + [("linked", ref) for ref in row.get("linkedWith") or ()]
    found = []
    for how, ref in refs:
        other = mine.get((ref or {}).get("url"))
        why = merge_hold(other) if other else None
        if other and why:
            found.append({"how": how, "repo": other["repo"], "number": other["number"], "url": other["url"], "why": why})
    return found


def passed(row: Row, verdict: dict[str, Any] | None) -> bool:
    """Whether Zerohands passed the commit the PR is at: its approval label,
    or the review Orc read (`verdict`, from pr_updates.verdicts)."""
    judged = verdict or {}
    return _zerohands_approved(row) or (
        judged.get("state") in ("passed", "clear") and bool(row.get("headOid")) and judged.get("head") == row["headOid"])


def awaits_ask(row: Row, post: Any) -> bool:
    """Whether the PR could still be put to a person for review: not a draft,
    no post, and no person's verdict on it."""
    return (not post and not row.get("isDraft") and not row.get("approvedBy") and not row.get("changesRequestedBy")
            and not _approved(row))


def verdict_wanted(row: Row, post: Any, run: dict[str, Any] | None, known: dict[str, Any] | None, now: float,
                   carded: bool = False) -> bool:
    """Whether to read what Zerohands' finished `run` said: only an answer
    could make the PR ask for review, or say that the card its review left
    (`carded`) asks for nothing, and `known`, the saved one, is about another
    run or commit. A run that ended with no review yet is read again for a few
    minutes, since GitHub can be slow to show one."""
    if not run or run.get("state") != "finished" or _zerohands_approved(row) or not (carded or awaits_ask(row, post)):
        return False
    judged = known or {}
    if (judged.get("startedAt"), judged.get("head")) != (run.get("startedAt"), row.get("headOid")):
        return True
    return judged.get("state") == "done" and now - (iso_epoch(run.get("finishedAt")) or 0) < REVIEW_LATE_SECONDS


def read_lately(channels: Iterable[str | None], read_at: dict[str, str | None], now: float) -> bool:
    """Whether Orc's last read of each of these Slack channels is recent, going
    by `read_at`, when it last read each one it watches. A channel it does not
    watch has no read to wait for."""
    return all(now - (iso_epoch(read_at[name]) or 0) < SLACK_FRESH_SECONDS for name in channels if name in read_at)


def nudge(row: Row, post: dict[str, Any], nudged_at: str | None, now: float) -> dict[str, Any] | None:
    """The nudge an open PR of yours waits for, or None. A channel Pull
    requests does not read (`asked`) can't show a reaction, so nobody is
    chased there."""
    if post.get("asked") or post.get("state") != "waiting" or pr_updates.review_state(row) != "waiting" \
            or row.get("isDraft") or row.get("hasCommentReviews") \
            or any(not item.get("bot") for item in row.get("feedback") or ()):
        return None
    since = max(post.get("lastPostedAt") or post.get("postedAt") or "", nudged_at or "")
    if not nudge_due(since, now):
        return None
    return {"kind": "nudge", "since": since, "channel": post.get("channel"), "postedAt": post.get("postedAt"),
            "permalink": post.get("permalink"), "nudgedAt": nudged_at}


def ask(row: Row, offer: Callable[[str], dict[str, Any]], read_at: dict[str, str | None],
        now: float) -> dict[str, Any] | None:
    """The ask an open PR waits for, with a button for each place it can be
    posted, or None when Orc can't post one now. `offer` is
    Manager.ask_review_offer."""
    terms = offer(row["url"])
    asks = terms.get("asks")
    # A read that failed may have missed a post made by hand.
    if terms.get("state") != "ready" or not asks or not read_lately((item["channel"] for item in asks), read_at, now):
        return None
    return {"kind": "ask", "asks": asks}


def about(row: Row, press: dict[str, Any]) -> dict[str, Any]:
    """`press`, with the PR it is for and the commit that was at."""
    return {**press, "url": row["url"], "number": row["number"], "title": row.get("title") or "", "head": row.get("headOid")}


def presses(rows: Iterable[Row], snapshot: dict[str, Any], verdicts: dict[str, Any],
            offer: Callable[[str], dict[str, Any]], now: float,
            unready: Callable[[Row], bool] = lambda row: False) -> list[dict[str, Any]]:
    """The press waiting on each of `rows`, a run's open PRs: at most one a PR,
    merges first. `snapshot` is Manager.watched(): every open PR of yours, for
    the ones these are stacked on or linked with, and the Slack posts, nudges
    and reads. `verdicts` is pr_updates.verdicts, and `offer` says whether
    Orc can post an ask (Manager.ask_review_offer), asked only for a PR that
    would use it. `unready` says whether the run still has something to do on a
    PR GitHub would merge, such as a comment to answer or a fix to push."""
    by_url = {row["url"]: row for row in snapshot.get("mine") or ()}
    asks = snapshot.get("asks") or {}
    posts, nudges = asks.get("posts") or {}, asks.get("nudges") or {}
    read_at = asks.get("readAt") or {}
    found = []
    for row in rows:
        key = key_for_url(row["url"])
        post, press = posts.get(key), None
        if not merge_hold(row):
            if unready(row):
                continue
            press = {"kind": "merge", "by": approvers(row), "base": row.get("baseRef"), "notReady": _related(row, by_url)}
            if _approved_before_last_commit(row):
                press["beforeLastCommit"] = True
        elif post:
            press = nudge(row, post, (nudges.get(key) or {}).get("postedAt"), now)
            if press and read_lately(post.get("channels") or [post.get("channel")], read_at, now):
                press["text"] = asks.get("nudgeText")
            else:
                press = None
        elif awaits_ask(row, post) and passed(row, verdicts.get(key)):
            press = ask(row, offer, read_at, now)
        if press:
            found.append(about(row, press))
    order = ("merge", "ask", "nudge")
    return sorted(found, key=lambda press: order.index(press["kind"]))
