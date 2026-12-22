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
import time
from datetime import datetime, timezone

import zerohands_review
from iso_time import iso_epoch
from keychain_secrets import _locked, _write_json
from run_pull_request import key_for_url

UPDATES_FILE = "pr-updates.json"
LOCK_FILE = ".pr-updates.lock"
ITEMS_MAX = 50
REVIEW_RANK = {"waiting": 0, "picked-up": 1, "approved": 2}
# A GitHub login's picture, without a call: GitHub redirects it to the avatar.
GITHUB_PICTURE = "https://github.com/%s.png?size=64"
# How long a review may run, or a request wait for one, before the run stops
# reading as with the review bot (ASKED_WATCH_MS in ui/js/pr-status.js).
REVIEW_WAIT_SECONDS = 2 * 60 * 60
# The reviewer's workflow run states that mean it still has the PR.
REVIEWER_LIVE = ("queued", "reviewing")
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


def _https(url):
    return url if isinstance(url, str) and url.startswith("https://") else None


def slack_pictures(slack):
    """Each Slack reactor's picture by name, as the Pull requests plugin found it."""
    people = (slack or {}).get("people") or []
    return {person["name"]: _https(person.get("avatarUrl")) for person in people
            if isinstance(person, dict) and isinstance(person.get("name"), str) and _https(person.get("avatarUrl"))}


def facts(row):
    """What a later read is compared against."""
    pictures = slack_pictures(row.get("slack"))
    result = {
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
    if pictures:
        result["slackPictures"] = pictures
    if row.get("zerohands"):
        result["zerohands"] = row["zerohands"]
    return result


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
        data["prs"] = prs
        _save_updates(run_dir, data, items, cards, now)
        return True, cards


def _save_updates(run_dir, data, items, cards, now):
    """A label can arrive after its review. Retire covered bot cards without
    clearing a person's unread feedback or losing the saved history."""
    verdicts = {pr["url"]: pr.get("zerohands", {}) for pr in (data.get("prs") or {}).values()
                if isinstance(pr, dict) and pr.get("url")}
    unread = set(data.get("unreadIds", ()))
    if data.get("attentionAt") and "unreadIds" not in data:
        unread.update(item["id"] for item in items if item.get("id") and item.get("kind") not in PUSH_KINDS + ("body-updated",))
    unread.update(card["id"] for card in cards)
    data["items"] = (items + cards)[-ITEMS_MAX:]
    for item in data["items"]:
        if item.get("bot") and zerohands_review.covered_by_approval(
                verdicts.get(item.get("prUrl"), {}), item.get("who"), item.get("at")):
            item["superseded"] = True
            item.setdefault("addressedAt", now)
    data["unreadIds"] = [item["id"] for item in data["items"]
                         if not item.get("superseded") and item.get("id") in unread]
    if data["unreadIds"]:
        data["attentionAt"] = now if cards else data.get("attentionAt", now)
    else:
        data.pop("attentionAt", None)
    _write_json(os.path.join(run_dir, UPDATES_FILE), data)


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


def github_alert(run_dir, pr_url, kind, message, url, key, event_at=None, bot=None, risk=None):
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        items = data.get("items") or []
        if any(item.get("id") == key for item in items):
            return
        now = _now()
        card = {"id": key, "kind": kind, "message": message, "prUrl": pr_url, "url": url,
                "at": event_at or now, "number": int(pr_url.rsplit("/", 1)[1])}
        if bot:
            card.update(who=bot, bot=True, risk=risk)
        _save_updates(run_dir, data, items, [card], now)


def acknowledge(run_dir):
    """The user has seen the run's cards. Returns whether anything was waiting."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        data.pop("unreadIds", None)
        if not data.pop("attentionAt", None):
            return False
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def record_reviewer_runs(run_dir, runs):
    """Save where the review bot's workflow run stands on each PR, keyed by PR
    URL (zerohands_review.progress). A None, which is gh not answering, keeps
    what was saved. Returns (changed, finished): whether anything moved, and
    whether a review ended since the last read."""
    with _locked(run_dir, LOCK_FILE):
        data = _read(run_dir)
        saved = data.get("reviewerRuns") if isinstance(data.get("reviewerRuns"), dict) else {}
        current, finished = dict(saved), False
        for url, run in runs.items():
            key = key_for_url(url)
            if not key or run is None:
                continue
            finished |= key in saved and run.get("state") == "finished" and run != saved[key]
            current[key] = run
        if current == saved:
            return False, False
        data["reviewerRuns"] = current
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True, finished


def _posted_at(data, pr, key, login):
    """When the review bot last said something on the PR, as far as the run
    has read, in epoch seconds (0 when it has not)."""
    times = [at for name, at in (pr.get("feedback") or {}).items() if zerohands_review.is_login(name, login)]
    times.append((pr.get("zerohands") or {}).get("reviewedAt"))
    times += [item.get("at") for item in data.get("items") or []
              if isinstance(item, dict) and item.get("bot") and zerohands_review.is_login(item.get("who"), login)
              and key_for_url(item.get("prUrl")) == key]
    return max((iso_epoch(at) or 0 for at in times), default=0)


def _with_reviewer(data, meta, prs, now):
    """(name, until) while the review bot has one of the run's PRs, else None.
    It has a PR while its workflow run there is queued or running, or a review
    you asked for is unanswered, and it has not posted since."""
    request = meta.get("reviewRequest") if isinstance(meta.get("reviewRequest"), dict) else {}
    asked_key = key_for_url(request.get("pr")) if isinstance(request.get("pr"), str) else None
    saved = data.get("reviewerRuns") if isinstance(data.get("reviewerRuns"), dict) else {}
    runs = {key: run for key, run in saved.items() if isinstance(run, dict)}
    if not asked_key and not any(run.get("state") in REVIEWER_LIVE for run in runs.values()):
        return None
    config = zerohands_review.reviewer()
    if not config:
        return None
    by_key = {key_for_url(pr.get("url")): pr for pr in prs}
    since = []
    # The request's own PR counts only before the first read: after it, a PR
    # that is not listed has merged or closed, and its run is no longer read.
    for key in (set(by_key) or {asked_key}) - {None}:
        run = runs.get(key) or {}
        started = iso_epoch(run.get("startedAt"))
        posted = _posted_at(data, by_key.get(key) or {}, key, config["login"])
        if run.get("state") in REVIEWER_LIVE and started and posted < started:
            since.append(started)
        asked = iso_epoch(request.get("at")) if key == asked_key else None
        # A finished run that started after the request answered it, pass or
        # fail; the minute covers the two clocks disagreeing.
        if asked and posted < asked and not (run.get("state") == "finished" and started and started >= asked - 60):
            since.append(asked)
    until = max(since, default=0) + REVIEW_WAIT_SECONDS
    return (zerohands_review.display_name(config), until) if until > now else None


def summary(run_dir, meta, now=None):
    """The review state of the run's open PRs for the run list, or None. A
    run with several PRs is approved only when every one is. ``reviewing``
    names the review bot while it has one of them."""
    if meta.get("status") in CLOSED_STATUSES or meta.get("prState") == "closed":
        return None
    saved = os.path.exists(os.path.join(run_dir, UPDATES_FILE))
    if not saved and not meta.get("reviewRequest"):
        return None
    data = _read(run_dir) if saved else {}
    prs = [pr for pr in (data.get("prs") or {}).values() if isinstance(pr, dict)]
    states = [pr.get("review") for pr in prs]
    reviewing = _with_reviewer(data, meta, prs, time.time() if now is None else now)
    if not states and not reviewing:
        return None
    if not states:
        state = "waiting"
    elif "changes_requested" in states:
        state = "changes_requested"
    elif all(value == "approved" for value in states):
        state = "approved"
    elif any(value in ("picked-up", "approved") for value in states):
        state = "picked-up"
    else:
        state = "waiting"
    # Who got it there: the approvers once approved, else the people asked
    # to review on GitHub; then whoever reacted in Slack. GitHub people show
    # their GitHub picture, Slack people the one the plugin found.
    people = {}
    for pr in prs:
        logins = pr.get("approvedBy") if state == "approved" else pr.get("requested") if state == "picked-up" else []
        for login in logins or []:
            people.setdefault(login, GITHUB_PICTURE % login)
        if pr.get("slack") == state:
            pictures = pr.get("slackPictures") or {}
            for name in pr.get("slackBy") or []:
                if not people.get(name):
                    people[name] = pictures.get(name)
    result = {"state": state, "attention": bool(data.get("attentionAt"))}
    if people and state in ("picked-up", "approved"):
        result["by"] = list(people)
        result["people"] = [{"name": name, **({"avatarUrl": url} if url else {})} for name, url in people.items()]
    if reviewing:
        result["reviewing"] = reviewing[0]
        result["reviewingUntil"] = datetime.fromtimestamp(reviewing[1], timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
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


def items(run_dir):
    """Every saved card, oldest first, as recorded."""
    return [card for card in _read(run_dir).get("items") or [] if isinstance(card, dict)]


def view(run_dir, meta=None):
    """The run's cards as Chat shows them (see ``_shown`` and
    ``_push_failures``), oldest first."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return []
    data = _read(run_dir)
    risks = {pr.get("url"): pr["zerohands"].get("risk") for pr in (data.get("prs") or {}).values()
             if isinstance(pr, dict) and pr.get("zerohands")}
    entries = _push_failures(_shown([card for card in data.get("items") or []
                                     if isinstance(card, dict) and not card.get("superseded")]))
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
                risk = risks.get(card.get("prUrl"), card.get("risk"))
                if risk and zerohands_review.is_reviewer(item["who"]):
                    item["text"] += f" · {risk} risk"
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
