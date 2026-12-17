"""What changed on the pull requests a run opened.

orc-ui's watch loop reads your open PRs from the Pull requests plugin and
compares each one with what the run last saw: a reviewer picking it up,
approving it, asking for changes or commenting, and its Slack post gaining a
reaction. Each change becomes a card in the run's Chat and marks the run as
needing attention until you open it. Kept in the run's ``pr-updates.json``.
"""
from __future__ import annotations

import json
import os
import re
import secrets
from datetime import datetime, timezone

from keychain_secrets import _locked, _write_json

UPDATES_FILE = "pr-updates.json"
LOCK_FILE = ".pr-updates.lock"
ITEMS_MAX = 50
REVIEW_RANK = {"waiting": 0, "picked-up": 1, "approved": 2}
# A run that takes no more work on its PR; its saved review state no longer applies.
CLOSED_STATUSES = ("cancelled", "merged", "merged-to-parent")
# The cards that bring review comments a round can address.
FEEDBACK_KINDS = ("comment", "changes")
# The cards a reviewer's own act on GitHub earns; Chat shows each reviewer's newest.
REVIEWER_KINDS = ("picked-up", "comment", "changes", "approved")
# The cards a review round's own push leaves in Chat: it pushed (and maybe
# posted replies and asked the review bot), posted replies alone, or failed.
PUSH_KINDS = ("pushed", "replies-posted", "push-failed")
# What a push card keeps: the short commit, how many replies posted, whether
# the click left replies for Push comments, whether the review bot was asked
# (``reviewer`` names it) or why not, and why a failed push failed.
PUSH_FIELDS = ("commit", "replies", "repliesLeft", "already", "reviewer", "reviewError", "error")


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _read(run_dir):
    try:
        with open(os.path.join(run_dir, UPDATES_FILE)) as handle:
            data = json.load(handle)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def _people(logins):
    """Requested reviewers who are people. A team is asked by CODEOWNERS, so
    its request says nothing about someone picking the PR up."""
    return [login for login in logins or [] if isinstance(login, str) and not login.startswith("team:")]


def review_state(row):
    """How far one PR's review has got. Changes requested on GitHub win over a
    tick in Slack; an approval in either place counts."""
    slack = (row.get("slack") or {}).get("state")
    if row.get("reviewStatus") == "changes_requested":
        return "changes_requested"
    if row.get("reviewStatus") == "approved" or slack == "approved":
        return "approved"
    if _people(row.get("requestedReviewers")) or slack == "picked-up":
        return "picked-up"
    return "waiting"


def facts(row):
    """What a later read is compared against."""
    return {
        "url": row.get("url"),
        "number": row.get("number"),
        "requested": sorted(_people(row.get("requestedReviewers"))),
        "approvedBy": sorted(row.get("approvedBy") or []),
        "changesBy": sorted(row.get("changesRequestedBy") or []),
        "feedback": {item["login"]: item["at"] for item in row.get("feedback") or []},
        "slack": (row.get("slack") or {}).get("state"),
        "slackBy": list((row.get("slack") or {}).get("by") or []),
        "review": review_state(row),
    }


def changes(previous, row, channel=None):
    """The cards one PR earns since ``previous``, oldest first. A reviewer who
    acts twice in one read gets the card for the stronger act."""
    current = facts(row)
    bots = {item["login"] for item in row.get("feedback") or [] if item.get("bot")}
    slack = row.get("slack") or {}
    found, spoken = [], set()

    def add(kind, who=None, at=None, url=None):
        found.append({"kind": kind, "who": who, "bot": who in bots, "at": at,
                      "prUrl": current["url"], "number": current["number"],
                      "url": url or current["url"]})
        spoken.add(who)

    for login in current["approvedBy"]:
        if login not in previous.get("approvedBy", []):
            add("approved", login)
    for login in current["changesBy"]:
        if login not in previous.get("changesBy", []):
            add("changes", login)
    for login, at in current["feedback"].items():
        if login not in spoken and at > previous.get("feedback", {}).get(login, ""):
            add("comment", login, at)
    known = set(previous.get("reviewers", []))
    for login in current["requested"]:
        if login not in known and login not in spoken:
            add("picked-up", login)
    # A Slack reaction's card is only worth showing when GitHub has not
    # already said the same thing.
    before = REVIEW_RANK.get(previous.get("review"), 0)
    rank = REVIEW_RANK.get(current["slack"], 0)
    if rank > REVIEW_RANK.get(previous.get("slack"), 0) and rank > before and not found:
        add("slack-approved" if current["slack"] == "approved" else "slack-picked-up",
            ", ".join(current["slackBy"]) or None, url=slack.get("permalink"))
        found[-1]["channel"] = channel
    current["reviewers"] = sorted(known | set(current["requested"]) | set(current["approvedBy"])
                                  | set(current["changesBy"]) | set(current["feedback"]))
    return current, found


def record(run_dir, rows, channel=None, now=None):
    """Save what the run's open PRs look like now. Returns (changed, cards):
    whether the saved state moved at all, and the new cards. The first read of
    a PR only sets the baseline, so a PR that was already reviewed when Orc
    first saw it does not flood the Chat."""
    now = now or _now()
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        saved = data.get("prs") if isinstance(data.get("prs"), dict) else {}
        items = [item for item in data.get("items") or [] if isinstance(item, dict)]
        prs, cards = {}, []
        for row in rows:
            key = "%s#%s" % (row.get("repo"), row.get("number"))
            previous = saved.get(key)
            current, found = changes(previous if isinstance(previous, dict) else {}, row, channel)
            prs[key] = current
            if isinstance(previous, dict):
                cards += found
        for card in cards:
            card.update(id=secrets.token_hex(4), at=card["at"] or now)
        cards.sort(key=lambda card: card["at"])
        if prs == saved and not cards:
            return False, []
        result = {"prs": prs, "items": (items + cards)[-ITEMS_MAX:]}
        if cards or data.get("attentionAt"):
            result["attentionAt"] = now if cards else data["attentionAt"]
        _write_json(os.path.join(run_dir, UPDATES_FILE), result)
        return True, cards


def note(run_dir, kind, url=None, now=None, push=None):
    """Add a card for something Orc did to the PR itself, such as updating its
    body or pushing a review round (``push`` holds what the push did, see
    PUSH_FIELDS). It is your own click, so it never raises Needs attention."""
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        items = [item for item in data.get("items") or [] if isinstance(item, dict)]
        number = re.search(r"/pull/(\d+)", url or "")
        card = {"kind": kind, "who": None, "bot": False, "at": now or _now(), "url": url,
                "number": int(number[1]) if number else None, "id": secrets.token_hex(4)}
        if push:
            card["push"] = {key: push[key] for key in PUSH_FIELDS if push.get(key) not in (None, "", False, 0)}
        data["items"] = (items + [card])[-ITEMS_MAX:]
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return card


def github_alert(run_dir, pr_url, kind, message, url, key, event_at=None):
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        items = data.get("items") or []
        if any(item.get("id") == key for item in items):
            return
        now = _now()
        card = {"id": key, "kind": kind, "message": message, "prUrl": pr_url, "url": url,
                "at": event_at or now, "number": int(pr_url.rsplit("/", 1)[1])}
        data.update(items=(items + [card])[-ITEMS_MAX:], attentionAt=now)
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)


def acknowledge(run_dir):
    """The user has seen the run's cards. Returns whether anything was waiting."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        if not data.pop("attentionAt", None):
            return False
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def summary(run_dir, meta):
    """The review state of the run's open PRs for the run list, or None. A
    run with several PRs is approved only when every one is."""
    if meta.get("status") in CLOSED_STATUSES or meta.get("prState") == "closed":
        return None
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return None
    data = _read(run_dir)
    prs = [pr for pr in (data.get("prs") or {}).values() if isinstance(pr, dict)]
    states = [pr.get("review") for pr in prs]
    if not states:
        return None
    if "changes_requested" in states:
        state = "changes_requested"
    elif all(value == "approved" for value in states):
        state = "approved"
    elif any(value in ("picked-up", "approved") for value in states):
        state = "picked-up"
    else:
        state = "waiting"
    # Who got it there: the approvers once approved, else whoever reacted in Slack.
    by = []
    for pr in prs:
        if state == "approved":
            by += pr.get("approvedBy") or []
        if pr.get("slack") == state:
            by += pr.get("slackBy") or []
    result = {"state": state, "attention": bool(data.get("attentionAt"))}
    if by and state in ("picked-up", "approved"):
        result["by"] = list(dict.fromkeys(by))
    return result


def _name(card):
    who = card.get("who") or ""
    return who[:-5] if who.endswith("[bot]") else who


def text(card):
    if card.get("kind") in ("github-discussion", "github-check"):
        return card.get("message") or "Pull request update"
    who, channel = _name(card), card.get("channel")
    place = "#%s" % channel if channel else "Slack"
    return {
        "approved": "%s has approved this" % who,
        "changes": "%s has requested changes" % who,
        "comment": "%s left a %s" % (who, "review" if card.get("bot") else "comment"),
        "picked-up": "%s has picked this up" % who,
        "slack-picked-up": "%s has picked this up in %s" % (who or "Someone", place),
        "slack-approved": "%s has approved this in %s" % (who or "Someone", place),
        "body-updated": "PR body updated",
        "pushed": "Review fixes pushed",
        "replies-posted": "Replies posted",
        "push-failed": "Push failed",
    }.get(card.get("kind"), "The pull request changed")


def _reviewer_key(card):
    """Whose act on which PR a card reports, or None for a card no reviewer
    made: a Slack reaction, or Orc's own push or PR body update."""
    if card.get("kind") in REVIEWER_KINDS and card.get("who"):
        return card.get("number"), card.get("who")
    return None


def _shown(cards):
    """The cards Chat shows: each reviewer's newest card on each PR replaces
    their earlier ones, so a pick-up, a comment and an approval read as the
    approval alone. A Slack pick-up goes once GitHub has a later card for that
    PR, and a Slack approval once GitHub has a later approval. The hidden cards
    stay saved."""
    newest = {}
    for index, card in enumerate(cards):
        key = _reviewer_key(card)
        if key:
            newest[key] = index
    shown = []
    for index, card in enumerate(cards):
        key = _reviewer_key(card)
        if key:
            if newest[key] != index:
                continue
        elif card.get("kind") in ("slack-picked-up", "slack-approved"):
            later = [other.get("kind") for other in cards[index + 1:]
                     if _reviewer_key(other) and other.get("number") == card.get("number")]
            if later and (card["kind"] == "slack-picked-up" or "approved" in later):
                continue
        shown.append(card)
    return shown


def _addressable(cards, meta):
    """The ids of the shown cards that offer Address feedback: those that
    bring comments no round has started from. A closed or merged PR offers
    none."""
    meta = meta or {}
    if meta.get("status") in CLOSED_STATUSES or meta.get("prState") in ("closed", "merged"):
        return set()
    return {card.get("id") for card in cards
            if card.get("kind") in FEEDBACK_KINDS and not card.get("addressedAt")}


def _failure_key(card):
    push = card.get("push") or {}
    return card.get("number"), push.get("commit"), push.get("error")


def _push_failures(cards):
    """Fold the failed pushes Chat shows: each is a (card, ids) pair, where
    ``ids`` are the failed pushes it stands for, oldest first. The same failure
    again on the same PR folds into one card; a later push that worked clears
    the PR's failures; a dismissed failure is gone. Other cards pass through
    as (card, [its id])."""
    shown, last = [], {}
    for card in cards:
        kind, number = card.get("kind"), card.get("number")
        if kind == "push-failed":
            if card.get("dismissedAt"):
                last.pop(number, None)
                continue
            ids = [card.get("id")]
            before = last.get(number)
            if before and _failure_key(before[0]) == _failure_key(card):
                shown.remove(before)
                ids = before[1] + ids
            last[number] = (card, ids)
            shown.append(last[number])
            continue
        if kind == "pushed":
            shown = [entry for entry in shown
                     if not (entry[0].get("kind") == "push-failed" and entry[0].get("number") == number)]
        if kind in PUSH_KINDS:
            last.pop(number, None)
        shown.append((card, [card.get("id")]))
    return shown


def view(run_dir, meta=None):
    """The run's cards as Chat shows them (see ``_shown`` and
    ``_push_failures``), oldest first."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return []
    entries = _push_failures(_shown([card for card in _read(run_dir).get("items") or [] if isinstance(card, dict)]))
    cards = [card for card, _ids in entries]
    addressable = _addressable(cards, meta)
    result = []
    for card, ids in entries:
        item = {"id": card.get("id"), "kind": card.get("kind"), "at": card.get("at"),
                "text": text(card), "url": card.get("url"), "number": card.get("number"),
                "source": "slack" if str(card.get("kind")).startswith("slack-") else "github"}
        if card.get("prUrl"):
            item["prUrl"] = card["prUrl"]
        if card.get("who"):
            item["who"] = _name(card)
            if card.get("bot"):
                item["bot"] = True
        elif card.get("kind") == "github-discussion":
            author = re.fullmatch(r"(\S+) (?:reviewed|commented on) your PR", item["text"])
            if author:
                item["who"] = author[1]
        if card.get("id") in addressable:
            item["address"] = True
        if card.get("kind") in PUSH_KINDS and isinstance(card.get("push"), dict):
            item["push"] = {key: value for key, value in card["push"].items() if key in PUSH_FIELDS}
        if card.get("kind") == "push-failed":
            item["dismiss"] = True
            if len(ids) > 1:
                item["tries"] = len(ids)
        result.append(item)
    return result


def mark_addressed(run_dir, card_id, now=None):
    """A round was started from this card, so it stops offering Address
    feedback. Returns whether the card was found."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        items = data.get("items") or []
        card = next((item for item in items if isinstance(item, dict) and item.get("id") == card_id), None)
        if card is None or card.get("kind") not in FEEDBACK_KINDS:
            return False
        card["addressedAt"] = now or _now()
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def dismiss(run_dir, card_id, now=None):
    """Hide a failed push from Chat, with the repeats folded into it. The cards
    stay saved. Returns whether a shown failed push had that id."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        items = [item for item in data.get("items") or [] if isinstance(item, dict)]
        ids = next((ids for card, ids in _push_failures(items)
                    if card.get("kind") == "push-failed" and card.get("id") == card_id), None)
        if not ids:
            return False
        at = now or _now()
        for item in items:
            if item.get("id") in ids:
                item["dismissedAt"] = at
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True
