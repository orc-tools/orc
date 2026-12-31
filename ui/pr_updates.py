"""What changed on the pull requests a run opened.

orc-ui's watch loop reads your open PRs from the Pull requests plugin and
compares each one with what the run last saw: a reviewer picking it up,
approving it, asking for changes or commenting, and its Slack post gaining a
reaction. Each change becomes a card in the run's Chat and marks the run as
needing attention until you open it. A person's comment also brings a settled
run back to the list, once (``hear``). Kept in the run's ``pr-updates.json``.

The people's comments no one has answered are kept beside the cards, as the PR
stands and not as events (ui/pr_comments.py). They make one card a PR, which
offers Address feedback for them all; a reviewer's own card then only tells.
"""
from __future__ import annotations

from contextlib import contextmanager
from copy import deepcopy
import json
import os
import re
import secrets
import time
from datetime import datetime, timezone

import pr_comments
import stat_cache
import zerohands_review
from iso_time import iso_epoch
from keychain_secrets import _locked, _write_json
from run_pull_request import key_for_url

UPDATES_FILE = "pr-updates.json"
LOCK_FILE = ".pr-updates.lock"
# What a review round asks, one question per comment, with who wrote it.
QUESTIONS_FILE = "pr-review-questions.json"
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
# The card that holds a PR's unanswered comments. Its id lists theirs.
OPEN_COMMENTS = "open-comments"
OPEN_ID = "open:"
# Resolving a thread can leave a PR's updatedAt alone, so comments that wait
# are read again this often without any other sign of news.
COMMENTS_STALE_SECONDS = 5 * 60
# The cards a reviewer's own act on GitHub earns; Chat shows each reviewer's newest.
REVIEWER_KINDS = ("picked-up", "comment", "changes", "approved")
# The cards a review round's own push leaves in Chat: it pushed (and maybe
# posted replies and asked the review bot), posted replies alone, or failed.
PUSH_KINDS = ("pushed", "replies-posted", "push-failed")
# What a push card keeps: the short commit, how many replies posted, whether
# the click left replies for Push comments, whether the review bot was asked
# (``reviewer`` names it) or why not, and why a failed push failed.
PUSH_FIELDS = ("commit", "replies", "repliesLeft", "already", "reviewer", "reviewError", "error", "merged")


def _now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _load(path):
    data = stat_cache.read_json(path)
    return data if isinstance(data, dict) else {}


_UPDATES = stat_cache.FileCache(_load, limit=128)


def _read(run_dir):
    """Shared by Chat, the sidebar and the PR watcher. Copy any records handed out."""
    return _UPDATES.get(os.path.join(run_dir, UPDATES_FILE), {})


@contextmanager
def _editing(run_dir):
    with _locked(run_dir, LOCK_FILE):
        try:
            data = _load(os.path.join(run_dir, UPDATES_FILE))
        except (OSError, ValueError):
            data = {}
        yield data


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
        "head": row.get("headOid"),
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
    with _editing(run_dir) as data:
        saved = data.get("prs") if isinstance(data.get("prs"), dict) else {}
        items = _items(data)
        _heard(data)  # before this read replaces what it starts from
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


def _heard(data):
    """The newest comment handled from each person on each PR. A run from
    before Orc kept this starts from the feedback it had already read, so old
    comments bring nothing back."""
    if not isinstance(data.get("heard"), dict):
        data["heard"] = {
            _heard_key(pr["url"], login): {"at": at}
            for pr in (data.get("prs") or {}).values() if isinstance(pr, dict) and pr.get("url")
            for login, at in (pr.get("feedback") or {}).items()}
    return data["heard"]


def _heard_key(pr_url, who):
    return "%s %s" % (key_for_url(pr_url), who.casefold())


def known_prs(run_dir):
    """The URLs of the PRs an earlier read already saved."""
    return {pr.get("url") for pr in (_read(run_dir).get("prs") or {}).values() if isinstance(pr, dict)}


def hear(run_dir, pr_url, who, at, settled):
    """Note a person's comment, which two readers each report in their own
    time. Returns (bring_back, opens_run): whether this first word of it finds
    the run settled, and whether its pop-up should open the run, as for the
    comment that brought it back and any more before you open its Chat. Listed
    runs are noted too, or the slower reader would bring back a run settled
    in between."""
    with _editing(run_dir) as data:
        heard, key = _heard(data), _heard_key(pr_url, who)
        known = heard.get(key)
        if known and at <= known["at"]:
            return False, bool(known.get("opensRun"))
        opens_run = settled or bool(data.get("broughtBack"))
        heard[key] = {"at": at, **({"opensRun": True} if opens_run else {})}
        if settled:
            data["broughtBack"] = True
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return settled, opens_run


def _save_updates(run_dir, data, items, cards, now):
    """A label, or Orc's own read of the review, can arrive after its card.
    Retire covered bot cards without clearing a person's unread feedback or
    losing the saved history."""
    passes = {pr["url"]: _pass(pr, _saved(data, "verdicts").get(key_for_url(pr["url"])))
              for pr in (data.get("prs") or {}).values() if isinstance(pr, dict) and pr.get("url")}
    unread = set(data.get("unreadIds", ()))
    if data.get("attentionAt") and "unreadIds" not in data:
        unread.update(item["id"] for item in items if item.get("id") and item.get("kind") not in PUSH_KINDS + ("body-updated",))
    unread.update(card["id"] for card in cards)
    data["items"] = (items + cards)[-ITEMS_MAX:]
    for item in data["items"]:
        if item.get("bot") and zerohands_review.covered_by_approval(
                passes.get(item.get("prUrl"), {}), item.get("who"), item.get("at")):
            item["superseded"] = True
            item.setdefault("addressedAt", now)
    data["unreadIds"] = [item["id"] for item in data["items"]
                         if not item.get("superseded") and item.get("id") in unread]
    if data["unreadIds"]:
        data["attentionAt"] = now if cards else data.get("attentionAt", now)
    else:
        data.pop("attentionAt", None)
    _write_json(os.path.join(run_dir, UPDATES_FILE), data)


def _saved(data, field):
    """What the file keeps by PR under ``field``, {} when it is damaged."""
    value = data.get(field)
    return value if isinstance(value, dict) else {}


def _pass(pr, verdict):
    """The PR's approval label, or the pass Orc read when Zerohands left the
    approval to a person and asked for nothing (covered_by_approval)."""
    label = pr.get("zerohands") or {}
    if not label.get("approved") and isinstance(verdict, dict) and verdict.get("state") in ("passed", "clear") \
            and not verdict.get("otherComments"):
        return {"approved": True, "reviewedAt": verdict.get("reviewedAt")}
    return label


def note(run_dir, kind, url=None, now=None, push=None):
    """Add a card for something Orc did to the PR itself, such as updating its
    body or pushing a review round (``push`` holds what the push did, see
    PUSH_FIELDS). It is your own click, so it never raises Needs attention.
    Replies posted one at a time for the same commit count up on one card."""
    with _editing(run_dir) as data:
        items = _items(data)
        number = re.search(r"/pull/(\d+)", url or "")
        card = {"kind": kind, "who": None, "bot": False, "at": now or _now(), "url": url,
                "number": int(number[1]) if number else None, "id": secrets.token_hex(4)}
        if push:
            card["push"] = {key: push[key] for key in PUSH_FIELDS if push.get(key) not in (None, "", False, 0)}
        last = items[-1] if items else {}
        if kind == last.get("kind") == "replies-posted" and card.get("push") and last.get("push") \
                and last.get("url") == url and last["push"].get("commit") == card["push"].get("commit"):
            count = last["push"].get("replies", 0) + card["push"].get("replies", 0)
            card.update(id=last["id"], push={**card["push"], "replies": count} if count else card["push"])
            items = items[:-1]
        data["items"] = (items + [card])[-ITEMS_MAX:]
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return card


def note_round(run_dir, url, commit, action, *, unposted_before, unposted, post_replies=False,
               already=False, reviewer=None, review_error=None):
    """Add the card for a review round that reached the PR, from the round's
    button (ui/serve.py) or from chat (bin/orc-pr): its commit, the replies it
    posted, those still waiting, and whether the review bot was asked."""
    push = {"commit": str(commit or "")[:7], "already": already,
            "replies": max(0, unposted_before - unposted) if post_replies else 0,
            "repliesLeft": unposted if action != "pr-replies" else 0,
            "reviewer": reviewer, "reviewError": review_error}
    return note(run_dir, "replies-posted" if action == "pr-replies" else "pushed", url, push=push)


def note_plain_push(run_dir, url, commit):
    """Clear the PR's failed pushes after a push with no review round. A push
    with none to clear leaves no card, as before."""
    if any(card["kind"] == "push-failed" and key_for_url(card["url"]) == key_for_url(url) for card in view(run_dir)):
        note(run_dir, "pushed", url, push={"commit": commit[:7]})


def github_alert(run_dir, pr_url, kind, message, url, key, event_at=None, bot=None, risk=None):
    """Return whether this delivery added a new card, even across retries."""
    with _editing(run_dir) as data:
        items = data.get("items") or []
        if any(item.get("id") == key for item in items):
            return False
        now = _now()
        card = {"id": key, "kind": kind, "message": message, "prUrl": pr_url, "url": url,
                "at": event_at or now, "number": int(pr_url.rsplit("/", 1)[1])}
        if bot:
            card.update(who=bot, bot=True, risk=risk)
        _save_updates(run_dir, data, items, [card], now)
        return True


def acknowledge(run_dir):
    """The user has seen the run's cards. Returns whether anything was waiting."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _editing(run_dir) as data:
        data.pop("unreadIds", None)
        data.pop("broughtBack", None)
        if not data.pop("attentionAt", None):
            return False
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def record_reviewer_runs(run_dir, runs):
    """Save where the review bot's workflow run stands on each PR, keyed by PR
    URL (zerohands_review.progress). A None, which is gh not answering, keeps
    what was saved. Returns whether anything moved."""
    with _editing(run_dir) as data:
        if not _keep(data, "reviewerRuns", runs):
            return False
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def comments_due(run_dir, row, now):
    """Whether to read the words of the comments waiting on ``row``'s PR: who
    has said what has moved since the last read, or some still wait and that
    read is old."""
    ids = row.get("commentIds")
    if ids is None:
        return False
    known = _saved(_read(run_dir), "comments").get(key_for_url(row["url"])) or {}
    return known.get("seen") != ids or bool(known.get("open") and now - known.get("readAt", 0) >= COMMENTS_STALE_SECONDS)


def record_comments(run_dir, row, comments, now):
    """Save the comments just read for ``row``'s PR. Returns whether what
    waits changed."""
    key = key_for_url(row["url"])
    with _editing(run_dir) as data:
        before = _saved(data, "comments").get(key)
        entry = {"seen": row["commentIds"], "readAt": now, "open": comments}
        data["comments"] = {**_saved(data, "comments"), key: entry}
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return before is None or before.get("open") != comments or before.get("seen") != entry["seen"]


def _open_cards(run_dir, data, meta):
    """One card for each open PR with comments no one has answered: not by you,
    by a round, or by a press of Address feedback."""
    meta = meta or {}
    if meta.get("status") in CLOSED_STATUSES or meta.get("prState") in ("closed", "merged"):
        return []
    saved = _saved(data, "comments")
    prs = {key_for_url(pr.get("url")): pr for pr in (data.get("prs") or {}).values() if isinstance(pr, dict)}
    if not any((saved.get(key) or {}).get("open") for key in prs):
        return []
    taken, marked = pr_comments.taken_ids(run_dir, meta), _saved(data, "taken")
    cards = []
    for key, pr in prs.items():
        comments = [comment for comment in (saved.get(key) or {}).get("open") or []
                    if comment["id"] not in marked and pr_comments.number_of(comment["id"]) not in taken]
        if not comments:
            continue
        people = list(dict.fromkeys(comment["author"] for comment in comments))
        cards.append({"id": OPEN_ID + ",".join(comment["id"] for comment in comments), "kind": OPEN_COMMENTS,
                      "who": people[0] if len(people) == 1 else "%s and %s" % (", ".join(people[:-1]), people[-1]),
                      "at": max(comment["at"] or "" for comment in comments), "prUrl": pr["url"], "url": pr["url"],
                      "number": pr.get("number"), "comments": comments})
    return cards


def release_presses(run_dir, meta):
    """Let comments wait again when the turn their press of Address feedback
    started has ended and no round names them: it failed, or was called off.
    ``meta`` carries the session's ``sessionIdleAt``."""
    ended = iso_epoch(meta.get("sessionIdleAt"))
    if ended is None or meta.get("status") == "running" or not _saved(_read(run_dir), "taken"):
        return
    with _editing(run_dir) as data:
        marked, taken = _saved(data, "taken"), pr_comments.taken_ids(run_dir, meta)
        kept = {comment: pressed for comment, pressed in marked.items()
                if (iso_epoch(pressed) or ended) >= ended or pr_comments.number_of(comment) in taken}
        if kept != marked:
            data["taken"] = kept
            _write_json(os.path.join(run_dir, UPDATES_FILE), data)


def merge_waits(run_dir, meta, row):
    """Whether comments keep an approved PR from being put forward to merge:
    some wait for an answer, or Orc has yet to read what was said."""
    data, key = _read(run_dir), key_for_url(row["url"])
    unread = bool(row.get("commentIds")) and (_saved(data, "comments").get(key) or {}).get("seen") != row["commentIds"]
    return unread or any(key_for_url(card["url"]) == key for card in _open_cards(run_dir, data, meta))


def head(run_dir, url):
    """The commit the open PR was at when Orc last read it, or None."""
    return next((pr.get("head") for pr in (_read(run_dir).get("prs") or {}).values()
                 if isinstance(pr, dict) and key_for_url(pr.get("url")) == key_for_url(url)), None)


def commented_since(run_dir, meta, url, moment):
    """Whether a comment that came to the PR at or after ``moment`` (an ISO
    time) waits for an answer."""
    return any(key_for_url(card["url"]) == key_for_url(url) and (iso_epoch(card["at"]) or 0) >= (iso_epoch(moment) or 0)
               for card in _open_cards(run_dir, _read(run_dir), meta))


def round_open(meta):
    """A feedback round is not finished: it waits on answers, a push or its
    replies."""
    feedback = meta.get("prFeedback")
    return isinstance(feedback, dict) and (feedback.get("state") == "awaiting-answers" or carries(feedback))


def carries(feedback):
    """Whether a new pass joins this round instead of starting one: its fixes
    wait for their push, or its replies to be posted, so the one push that
    follows sends both passes."""
    return feedback.get("state") == "awaiting-push" or (
        feedback.get("state") == "pushed" and feedback.get("repliesFile") == pr_comments.REPLIES_FILE
        and not feedback.get("repliesPostedAt"))


def held(meta):
    """No review round can start now: a turn is under way, or a round waits for
    your answers. One that waits for its push takes people's comments along
    (``carries``), and nothing else."""
    feedback = meta.get("prFeedback")
    return meta.get("status") == "running" or (
        isinstance(feedback, dict) and feedback.get("state") == "awaiting-answers")


def _answered_by_open_card(data, card):
    """Whether a person's card leaves Address feedback to their PR's open
    comments, as it does once Orc has read those."""
    return (card.get("kind") in FEEDBACK_KINDS and not card.get("bot") and not zerohands_review.is_reviewer(card.get("who"))
            and key_for_url(card.get("prUrl")) in _saved(data, "comments"))


def _keep(data, field, by_url):
    """Add what is known of ``by_url`` (None is not) to the PRs kept under
    ``field``. Returns whether that changed anything."""
    known = {key_for_url(url): value for url, value in by_url.items() if key_for_url(url) and value is not None}
    current = {**_saved(data, field), **known}
    if current == data.get(field, {}):
        return False
    data[field] = current
    return True


def verdicts(run_dir):
    """What Zerohands' newest finished review of each PR said, keyed like
    key_for_url: {"state", "head", "startedAt", "reviewedAt", "risk",
    "otherComments"}. The watch loop's list of PRs does not carry it."""
    return deepcopy(_saved(_read(run_dir), "verdicts"))


def record_verdicts(run_dir, judged):
    """Save the verdicts just read, by PR URL, and retire the card of a review
    that asked for nothing. Returns whether anything moved."""
    with _editing(run_dir) as data:
        if not _keep(data, "verdicts", judged):
            return False
        items = _items(data)
        _save_updates(run_dir, data, items, [], _now())
        return True


def verdict_pending(run_dir, url):
    """Whether the review bot's newest run on the PR has left a card and Orc
    has not read yet whether it was a pass, which would retire that card."""
    key, data = key_for_url(url), _read(run_dir)
    started = (_saved(data, "reviewerRuns").get(key) or {}).get("startedAt")
    judged = (_saved(data, "verdicts").get(key) or {}).get("startedAt")
    return bool(started and started != judged
                and any((iso_epoch(card.get("at")) or 0) >= (iso_epoch(started) or 0) for card in _items(data)
                        if card.get("kind") in FEEDBACK_KINDS and zerohands_review.is_reviewer(card.get("who"))
                        and not card.get("addressedAt") and not card.get("superseded")
                        and key_for_url(card.get("prUrl")) == key))


def passed(run_dir, url):
    """Whether the review bot passed the PR and left nothing to answer."""
    key, data = key_for_url(url), _read(run_dir)
    return bool(_pass((data.get("prs") or {}).get(key) or {}, _saved(data, "verdicts").get(key)).get("approved"))


def record_next(run_dir, presses):
    """Save the press each PR waits for (pr_next.presses), each with when it
    was first found. Returns whether that changed."""
    if not presses and not next_presses(run_dir):
        return False
    with _editing(run_dir) as data:
        same = lambda press: (press.get("kind"), press.get("url"), press.get("head"))  # noqa: E731
        found = {same(press): press.get("foundAt") for press in data.get("next") or []}
        presses = [{**press, "foundAt": found.get(same(press)) or _now()} for press in presses]
        if (data.get("next") or []) == presses:
            return False
        data["next"] = presses
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def next_presses(run_dir):
    """The presses saved by record_next."""
    return deepcopy([press for press in _read(run_dir).get("next") or [] if isinstance(press, dict)])


def press_found_since(run_dir, url, moment):
    """The press to ask about or merge the PR at ``url``, when it was found at
    or after ``moment`` (an ISO time), else None: one from before is on screen
    already, or was closed."""
    return next((press for press in next_presses(run_dir)
                 if press.get("kind") != "nudge" and key_for_url(press.get("url")) == key_for_url(url)
                 and (iso_epoch(press.get("foundAt")) or 0) >= (iso_epoch(moment) or 0)), None)


def _next(data, meta):
    """The saved presses, without one for the run's own PR once Orc knows it
    merged or closed: the list of open PRs they came from is read less often."""
    over = key_for_url(meta.get("prUrl")) if meta.get("prState") in ("merged", "closed") else None
    return [press for press in data.get("next") or [] if isinstance(press, dict)
            and key_for_url(press.get("url")) not in (None, over)]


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
    runs = {key: run for key, run in _saved(data, "reviewerRuns").items() if isinstance(run, dict)}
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
    names the review bot while it has one of them, and ``next`` lists the press
    each PR waits for (ui/pr_next.py)."""
    if meta.get("status") in CLOSED_STATUSES or meta.get("prState") == "closed":
        return None
    data = _read(run_dir)
    if not data and not meta.get("reviewRequest"):
        return None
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
    if result["attention"]:
        result["attentionAt"] = data["attentionAt"]
    if people and state in ("picked-up", "approved"):
        result["by"] = list(people)
        result["people"] = [{"name": name, **({"avatarUrl": url} if url else {})} for name, url in people.items()]
    if reviewing:
        result["reviewing"] = reviewing[0]
        result["reviewingUntil"] = datetime.fromtimestamp(reviewing[1], timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    waiting = _next(data, meta)
    if waiting:
        result["next"] = deepcopy(waiting)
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


def _addressable(cards, meta, data):
    """The ids of the shown cards that offer Address feedback: those that
    bring comments no round has started from. A closed or merged PR offers
    none."""
    meta = meta or {}
    if meta.get("status") in CLOSED_STATUSES or meta.get("prState") in ("closed", "merged"):
        return set()
    return {card.get("id") for card in cards
            if card.get("kind") in FEEDBACK_KINDS and not card.get("addressedAt")
            and not _answered_by_open_card(data, card)}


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


def _items(data):
    return [card for card in data.get("items") or [] if isinstance(card, dict)]


def items(run_dir):
    """Every saved card, oldest first, as recorded."""
    return deepcopy(_items(_read(run_dir)))


def view(run_dir, meta=None):
    """The run's cards as Chat shows them (see ``_shown`` and
    ``_push_failures``), oldest first."""
    data = _read(run_dir)
    if not data:
        return []
    risks = {pr.get("url"): pr["zerohands"].get("risk") for pr in (data.get("prs") or {}).values()
             if isinstance(pr, dict) and pr.get("zerohands")}
    entries = _push_failures(_shown([card for card in _items(data) if not card.get("superseded")]))
    cards = [card for card, _ids in entries]
    addressable = _addressable(cards, meta, data)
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
            item["push"] = {key: deepcopy(value) for key, value in card["push"].items() if key in PUSH_FIELDS}
        if card.get("kind") == "push-failed":
            item["dismiss"] = True
            if len(ids) > 1:
                item["tries"] = len(ids)
        result.append(item)
    return result + [{**card, "text": "%s to answer" % _count(len(card["comments"]), "comment"), "source": "github",
                      "address": True} for card in deepcopy(_open_cards(run_dir, data, meta))]


def _count(number, noun):
    return "%d %s%s" % (number, noun, "" if number == 1 else "s")


def mark_addressed(run_dir, card_id, now=None):
    """A round was started from this card, so it stops offering Address
    feedback. Open comments are marked by the ids the pressed card listed, so
    one that came since still waits. Returns whether the card was found."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _editing(run_dir) as data:
        if card_id.startswith(OPEN_ID):
            known = {comment["id"] for entry in _saved(data, "comments").values() for comment in entry.get("open") or []}
            ids = known.intersection(card_id[len(OPEN_ID):].split(","))
            if not ids:
                return False
            data["taken"] = {**_saved(data, "taken"), **dict.fromkeys(ids, now or _now())}
            _write_json(os.path.join(run_dir, UPDATES_FILE), data)
            return True
        items = data.get("items") or []
        card = next((item for item in items if isinstance(item, dict) and item.get("id") == card_id), None)
        if card is None or card.get("kind") not in FEEDBACK_KINDS:
            return False
        card["addressedAt"] = now or _now()
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True


def mark_round(run_dir, asked_at, now=None):
    """A review round opened its gate: the reviews it took stop offering
    Address feedback, however the round was started. Those are the cards from
    before ``asked_at``, when the turn that read the comments began, by a
    reviewer and on a PR the round asks about; a review that landed since
    keeps its button. A round whose questions are older than that turn was
    marked when it asked. Returns the ids marked."""
    asked = iso_epoch(asked_at)
    if not asked or not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return []
    try:
        path = os.path.join(run_dir, QUESTIONS_FILE)
        if os.path.getmtime(path) < asked:
            return []
        with open(path) as handle:
            comments = [question["comment"] for question in json.load(handle)["questions"]]
        took = {(_login(comment["author"]), key_for_url(comment["url"])) for comment in comments}
    except (OSError, ValueError, KeyError, TypeError):
        return []
    with _editing(run_dir) as data:
        marked = []
        for card in data.get("items") or []:
            if not isinstance(card, dict) or card.get("kind") not in FEEDBACK_KINDS or card.get("addressedAt"):
                continue
            key, at = key_for_url(card.get("prUrl") or card.get("url")), iso_epoch(card.get("at"))
            if not key or (_login(card.get("who")), key) not in took or at is None or at > asked:
                continue
            # A pass that also left comments to answer keeps its button: the
            # round may have taken its optional suggestions alone.
            verdict = _saved(data, "verdicts").get(key) or {}
            if zerohands_review.is_reviewer(card["who"]) and verdict.get("otherComments") \
                    and verdict.get("state") in ("passed", "clear"):
                continue
            card["addressedAt"] = now or _now()
            marked.append(card.get("id"))
        if marked:
            _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return marked


def _login(name):
    return re.sub(r"\[bot\]$", "", name or "").casefold()


def dismiss(run_dir, card_id, now=None):
    """Hide a failed push from Chat, with the repeats folded into it. The cards
    stay saved. Returns whether a shown failed push had that id."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _editing(run_dir) as data:
        items = _items(data)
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


def undismiss(run_dir, card_id):
    """Take a dismiss back: the failed push and the repeats dismissed with it
    show again. Returns whether it did, which is False once a later push worked."""
    if not os.path.exists(os.path.join(run_dir, UPDATES_FILE)):
        return False
    with _editing(run_dir) as data:
        items = _items(data)
        card = next((item for item in items if item.get("id") == card_id
                     and item.get("kind") == "push-failed" and item.get("dismissedAt")), None)
        if not card:
            return False
        at = card["dismissedAt"]
        for item in items:
            if item.get("dismissedAt") == at and _failure_key(item) == _failure_key(card):
                del item["dismissedAt"]
        if not any(card_id in ids for _card, ids in _push_failures(items)):
            return False
        _write_json(os.path.join(run_dir, UPDATES_FILE), data)
        return True
