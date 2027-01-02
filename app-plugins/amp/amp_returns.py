"""Confirmed chat launches and their return path. The launch receipt owns identity."""
import contextlib
import copy
import fcntl
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import time

import linked_pr

from . import amp_headless, amp_threads

INTERVAL = 120
READS = 48
POLL_READS = READS - 8  # Keep room for membership, mapping, fresh export and sync.
BATCH = 4  # One shared list and four exports normally take 7½ minutes of budget.
WORKING = "Amp is working"
LIMITED = "Amp refresh delayed by the hourly limit."
THROTTLED = "Amp throttled this account. Retrying in an hour."
DELAYS = (LIMITED, THROTTLED)
MERGED = "Merged"
CLOSED = "Closed without merging"
ARCHIVED = "Archived in Amp"
UNLISTED = "Not listed in Amp"
PR_OPEN = "PR open on GitHub"
PR_DELAYED = "GitHub check delayed"
PENDING = (UNLISTED, PR_OPEN, PR_DELAYED)
OUTCOMES = {MERGED: "merged", CLOSED: "closed", ARCHIVED: "archived"}
# GitHub's index can lag a merge. Each empty search after archive moves
# to the next delay, without another Amp read or a new finished event.
GITHUB_RECHECKS = {
    "github": (INTERVAL, "index-5m"),
    "index-5m": (300, "index-1h"),
    "index-1h": (3600, "index-1d"),
    "index-1d": (86400, None),
    "closed": (3600, "closed"),  # A closed PR can reopen.
}


@contextlib.contextmanager
def store(root):
    with contextlib.closing(sqlite3.connect(Path(root) / "amp-returns.db", timeout=5)) as db, db:
        db.row_factory = sqlite3.Row
        db.execute("""CREATE TABLE IF NOT EXISTS launches (
            request TEXT PRIMARY KEY, digest TEXT, project TEXT, opener TEXT, account TEXT,
            origin TEXT, projectId TEXT, batch TEXT, position INTEGER,
            checked REAL DEFAULT 0, state TEXT DEFAULT 'Amp is working', event TEXT, child TEXT)""")
        db.execute("CREATE TABLE IF NOT EXISTS reads (account TEXT, at REAL)")
        db.execute("""CREATE TABLE IF NOT EXISTS observations (
            request TEXT PRIMARY KEY, external INTEGER, pull INTEGER, retry TEXT,
            branch TEXT, head TEXT, archiveOffset INTEGER)""")
        yield db


def reserve(root, request, digest, project, owner):
    try:
        with store(root) as db:
            db.execute("""INSERT OR IGNORE INTO launches
                (request,digest,project,opener,account,origin,projectId,batch,position)
                VALUES (?,?,?,?,?,?,?,?,?)""",
                       (request, digest, project, *(owner[k] for k in
                        ("opener", "account", "origin", "projectId", "batch", "position"))))
    except sqlite3.Error as error:
        raise ValueError("Could not save the Amp chat link. Check the launch before retrying.") from error


def records(root):
    if not (Path(root) / "amp-returns.db").exists():
        return {}
    with store(root) as db:
        rows = db.execute("""SELECT launches.*, external, pull, retry, branch, head, archiveOffset FROM launches
                             LEFT JOIN observations USING (request) ORDER BY launches.rowid""").fetchall()
    result = {}
    for row in rows:
        try:
            receipt = Path(root) / "amp-launches" / row["request"]
            digest, thread, repo = receipt.read_text().splitlines()
            if (digest == row["digest"] and json.loads(repo) == row["project"]
                    and amp_headless.AMP_THREAD_ID.fullmatch(thread)):
                result[thread] = dict(row, sentAt=receipt.stat().st_mtime) if thread not in result else None
        except (OSError, ValueError):
            continue
    return {key: value for key, value in result.items() if value is not None}


def listing(root):
    cards = []
    for thread, row in records(root).items():
        # Older Orc knew only that the thread left its active list. Retire
        # the restore prompt even while waiting for this account's next read.
        state = UNLISTED if row["state"].startswith("Thread unavailable.") else row["state"]
        cards.append(dict(kind="amp", runId=thread, threadId=thread, url=amp_threads.thread_url(thread),
                          title="Amp task %d" % (row["position"] + 1), project=row["project"], sentAt=row["sentAt"],
                          stage=state, refreshDelayed=state in DELAYS, outcome=OUTCOMES.get(state),
                          pending=state in PENDING, external=bool(row["external"]) or state == UNLISTED,
                          opener=row["opener"], child=row["child"], batch=row["batch"], position=row["position"]))
    return cards


@contextlib.contextmanager
def claim(root, thread):
    """Serialise prepare and recovery across server restarts and manual requests."""
    if not amp_headless.AMP_THREAD_ID.fullmatch(thread):
        raise ValueError("Invalid Amp thread.")
    folder = Path(root) / "amp-launches"
    folder.mkdir(mode=0o700, exist_ok=True)
    with (folder / (thread + ".lock")).open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def hold(ctx, row, reason, *, sending=None, verified=None, unverified=False, observed=None):
    """A send invalidates the old offer even if its acknowledgement is lost."""
    child = row and row["child"]
    if not child:
        return

    def mark(meta):
        held = meta.get("ampThread")
        if not held or meta.get("openedByRun") != row["opener"]:
            raise ValueError("The Amp run no longer belongs to this chat.")
        if verified and held != observed:
            raise ValueError("Amp changed during the check. Wait for the next refresh.")
        if sending is not None:
            if meta.get("status") in ("merging", "merged", "cancelled", "failed", "complete"):
                raise ValueError("The returned run is no longer available for updates.")
            held["sentTurn"] = sending
        if reason:
            held["blocked"] = reason
            if unverified:
                held["unverified"] = True
                held.pop("unlisted", None)
        elif verified and verified["turn"] > held.get("sentTurn", -1) and held["head"] == verified["report"]["head"]:
            held.pop("blocked", None)
            held.pop("sentTurn", None)
            held.pop("unlisted", None)
            held.pop("unverified", None)
        else:
            raise ValueError("Waiting for a later Amp turn. Check the thread before continuing.")

    with ctx["return_mutation"](child):
        if not ctx["return_active"](row["opener"], child):
            raise ValueError("The Amp run is no longer linked to its chat.")
        if sending is not None and ctx["return_queued"](child):
            raise ValueError("This run is queued to merge. Remove it from the queue before asking Amp for a fix.")
        meta = ctx["run_meta"](child) or {}
        current = meta.get("ampThread") or {}
        if sending is not None or unverified or current.get("blocked") != reason or (verified and current.get("unlisted")):
            ctx["update_run_meta"](child, mark)


def bind(context, row, run_id):
    if row:
        with store(context["config_dir"]()) as db:
            if not db.execute("UPDATE launches SET child=? WHERE request=? AND (child IS NULL OR child=?)",
                              (run_id, row["request"], run_id)).rowcount:
                raise ValueError("Another run already holds this Amp thread.")
            context["watch_return"](row["opener"], run_id, row["project"])


def recent_reads(root, account):
    with store(root) as db:
        return [row[0] for row in db.execute("SELECT at FROM reads WHERE account=? AND at>? ORDER BY at DESC",
                                             (account, time.time() - 3600))]


class Delayed(amp_threads.ThreadsError):
    pass


def charge(root, account, now, pause=False, limit=READS):
    with store(root) as db:
        db.execute("DELETE FROM reads WHERE at<=?", (now - 3600,))
        count = db.execute("SELECT count(*) FROM reads WHERE account=?", (account,)).fetchone()[0]
        if count >= limit and not pause:
            raise Delayed(LIMITED)
        db.executemany("INSERT INTO reads VALUES (?,?)", [(account, now)] * (READS if pause else 1))


def metered(service, root, account, limit=READS):
    """Charge actual reads, including pagination and the final copy."""
    def wrap(fn):
        def call(argv, **kwargs):
            if argv[1] == "account":
                return fn(argv, **kwargs)
            charge(root, account, time.time(), limit=limit)
            try:
                result = fn(argv, **kwargs)
            except amp_threads.Throttled:
                charge(root, account, time.time(), pause=True)
                raise Delayed(THROTTLED) from None
            if getattr(result, "returncode", 0):
                error = str(getattr(result, "stderr", "")).lower()
                if any(word in error for word in ("429", "rate limit", "per hour")):
                    charge(root, account, time.time(), pause=True)
                    raise Delayed(THROTTLED)
            return result
        return call
    worker = copy.copy(service)
    worker.run, worker.command = wrap(service.run), wrap(service.command)
    return worker


def _notify(ctx, row, thread, state, event):
    # Store the result before sending. If the acknowledgement is lost,
    # watch_note recognises the same event even across a server restart.
    try:
        ctx["return_news"](row["opener"], thread, state, event)
    except (OSError, ValueError):
        return
    with store(ctx["config_dir"]()) as db:
        db.execute("UPDATE launches SET event=? WHERE request=? AND state=? AND event IS NULL",
                   (event, row["request"], state))


def _event(row, state, key=""):
    identity = [row["request"], "finished"] if state in OUTCOMES else [row["request"], state, key]
    return "amp:" + hashlib.sha256(json.dumps(identity).encode()).hexdigest()


def report(service, row, thread, state, key="", *, external=False, pull=None, retry=None, revision=None,
           archive_offset=0, quiet=False):
    ctx = service.context
    if state in DELAYS:
        # No observation: keep a real question, its notification and the
        # thread's place in the rotation until we can read it again.
        if row["state"] == WORKING:
            with store(ctx["config_dir"]()) as db:
                db.execute("UPDATE launches SET state=? WHERE request=? AND state=?", (state, row["request"], WORKING))
            ctx["invalidate_runs"]()
        return
    # A reopened PR is still the same launch. Keep its one finished notice.
    event = _event(row, CLOSED if retry == "closed" else state, key)
    notify = not quiet and event != row["event"] and state not in (WORKING, *PENDING)
    if not ctx["return_active"](row["opener"], row["child"]):
        return
    with store(ctx["config_dir"]()) as db:
        # A late poll cannot overwrite newer evidence or finish a task that
        # has since acquired a local Ship run.
        if not db.execute("""UPDATE launches SET checked=?, state=?, event=?
                             WHERE request=? AND checked=? AND state=? AND (child IS NULL OR ?=0)""",
                          (time.time(), state, None if notify else event, row["request"], row["checked"],
                           row["state"], state in OUTCOMES)).rowcount:
            return
        db.execute("INSERT OR REPLACE INTO observations VALUES (?,?,?,?,?,?,?)",
                   (row["request"], external, pull or row["pull"], retry, (revision or {}).get("branch"),
                    (revision or {}).get("head"), archive_offset))
    if state != row["state"] or external != bool(row["external"]):
        ctx["invalidate_runs"]()
    if notify:
        _notify(ctx, row, thread, state, event)


def _github_status(ctx, row, thread, number, revision):
    """Return the verified state and number, or distinguish an outage from no match."""
    from . import amp_handover

    project = row["project"]
    try:
        if (not linked_pr.github_repo(row["origin"]) or ctx["configured_project"](project) != project
                or ctx["project_deleting"](project)):
            return None, number
        if ctx["github_poll_allowed"]():
            outcome = linked_pr.amp_outcome(project, row["origin"], amp_handover.target_branch(ctx, project),
                                            amp_threads.thread_url(thread), number=number, report=revision,
                                            synced=amp_handover.synced_head(project, thread))
            return outcome or ("unmatched", number)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return "delayed", number


def _check_pull(service, row, thread, chat):
    """A GitHub observation can settle a launch, never start an action."""
    if chat.get("archiveOffset"):
        report(service, row, thread, row["state"] if row["state"] == ARCHIVED else UNLISTED, external=True,
               archive_offset=chat["archiveOffset"], retry=row["retry"])
        return True
    work = chat.get("work", {})
    number = chat.get("number") or row["pull"]
    archived = chat.get("archived") or row["state"] == ARCHIVED
    revision = work.get("report")
    if not revision and row["branch"] and (archived or not chat):
        revision = {"branch": row["branch"], "head": row["head"]}
    # A final reply can end in a question or an error after the PR merged.
    # Keep real requests for input unless we can verify the merge.
    if not (archived or number) and work.get("state") in ("working", "merging", "deploying"):
        return False
    result, number = _github_status(service.context, row, thread, number, revision)
    delayed = result == "delayed"
    finished = archived or not chat or work.get("state") in ("ready", "replied")
    if result == "merged":
        report(service, row, thread, MERGED, external=True, pull=number)
    elif row["retry"] == "closed" or (result == "closed" and finished):
        state = {"open": PR_OPEN, "closed": CLOSED}.get(result, row["state"])
        report(service, row, thread, state, external=True, pull=number, retry="closed")
    elif archived:
        # Keep a branch only until we verify its PR number. The number
        # survives branch deletion, and every retry rechecks the evidence.
        retry = row["retry"] if row["retry"] in GITHUB_RECHECKS else "github"
        if chat.get("retryAmp") and not number:
            retry = "amp"
        elif result == "unmatched":
            retry = GITHUB_RECHECKS[retry][1]
        elif not delayed:
            retry = "github" if result == "open" else None
        report(service, row, thread, ARCHIVED, external=True, pull=number, retry=retry,
               revision=revision if retry and result != "open" else None)
    elif not chat:
        report(service, row, thread, UNLISTED, external=True, pull=number)
    elif work.get("state") == "replied" and (result == "open" or delayed and not work.get("problem")):
        report(service, row, thread, PR_DELAYED if delayed else PR_OPEN, pull=number)
    else:
        return False
    return True


def _observe(reader, row, thread):
    account = row["account"]
    try:
        offset = None if row["child"] else row["archiveOffset"] or 0
        with reader.reading(thread, account, True, archive_offset=offset) as (binary, info, _):
            if info.get("archiveOffset"):
                return info
            if info.get("archived"):
                # A deleted branch may never have reached GitHub's commit
                # index. Read only the PR evidence, never hand archived work back.
                chat = {"archived": True}
                if not (row["pull"] or row["branch"]) and linked_pr.github_repo(row["origin"]):
                    try:
                        status = amp_threads.return_status(binary, thread, reader.command, row["origin"])
                        chat = {} if status["archived"] is False else {**status, "archived": True}
                    except Delayed:
                        chat["retryAmp"] = True
                    except amp_threads.ThreadsError:
                        # An older CLI may refuse archived exports altogether.
                        chat["retryAmp"] = row["retry"] != "amp"
            else:
                chat = amp_threads.return_status(binary, thread, reader.command, row["origin"])
            reader.check_account(account)
            return chat
    except amp_threads.NotListed:
        if row["child"]:
            raise
        return {}


def check_current(service, row, thread, meta, base, github):
    reader = metered(service, service.context["config_dir"](), row["account"])
    try:
        chat = _observe(reader, row, thread)
    except amp_threads.NotListed:
        missing = True
    else:
        missing = False
        work = chat["work"]
        amp = meta["ampThread"]
        if (not chat["remote"] or work["state"] != "ready" or work["report"]["head"] != amp["head"]
                or work["report"]["branch"] != amp["branch"]):
            raise linked_pr.AmpWorkChanged(
                "Amp still lists changed or unfinished work. Check the latest turn before shipping.")
    return observe_return(row, thread, meta, base, missing=missing,
                          github=github)


def choose_local(service, thread, data):
    """Only a confirmed Ship choice can close a competing PR. Delivery stays separate."""
    from . import amp_handover

    ctx = service.context
    root = ctx["config_dir"]()
    with claim(root, thread):
        row = records(root).get(thread)
        child = row and row["child"]
        if not child or data.get("runId") != child or data.get("confirm") != "close-pr":
            raise ValueError("Choose the local run and confirm the PR at Ship.")
        with ctx["return_mutation"](child):
            meta = ctx["run_meta"](child) or {}
            amp = meta.get("ampThread") or {}
            remote = amp.get("remote") or {}
            if (not ctx["return_active"](row["opener"], child) or ctx["return_queued"](child)
                    or meta.get("lifecycleVersion") != 4 or meta.get("phase") != "ship-review"
                    or meta.get("status") != "awaiting-gate" or amp.get("blocked") or amp.get("prHead")
                    or not ctx["github_poll_allowed"]() or remote.get("state") != "open" or remote.get("url") != data.get("url")
                    or remote.get("prHead") != data.get("head")):
                raise ValueError("The PR or run changed. Refresh Ship before choosing again.")
            if problem := ctx["return_review_error"](child, meta, data.get("digest")):
                raise ValueError(problem)
            base = amp_handover.target_branch(ctx, row["project"])
            try:
                current = check_current(service, row, thread, meta, base, ctx["github_poll_allowed"]())
            except linked_pr.AmpWorkChanged as error:
                def mark_changed(now, reason=str(error)):
                    if now.get("ampThread") == amp:
                        now["ampThread"].update(blocked=reason, unverified=True)
                        now["ampThread"].pop("unlisted", None)
                ctx["update_run_meta"](child, mark_changed)
                raise
            if current != amp:
                raise ValueError("Amp or the PR changed. Re-verify this run before choosing again.")
            linked_pr.close_amp_pull(row["project"], amp, base)

            def mark(now):
                if now.get("ampThread") != amp or now.get("status") != "awaiting-gate":
                    raise ValueError("The PR closed. Refresh the changed run before continuing.")
                now["ampThread"]["remote"]["state"] = "closed"

            ctx["update_run_meta"](child, mark)
            ctx["invalidate_runs"]()
            return {"ok": True}


def observe_return(row, thread, meta, base, *, missing, github=True):
    """Use the launch receipt and the imported commit, never a link in the transcript."""
    amp = meta.get("ampThread") or {}
    if (amp.get("id") != thread or meta.get("openedByRun") != row["opener"]
            or meta.get("mainRepoPath") != row["project"] or not amp.get("head")):
        raise ValueError("Check the linked run and its original Amp commit before merging.")
    if amp.get("pending") or "sentTurn" in amp or (missing and amp.get("unverified")):
        raise ValueError("Wait for Orc to verify the latest Amp turn before shipping.")
    if not github and linked_pr.github_repo(row["origin"]):
        raise ValueError("GitHub checks are paused. Restore access before shipping.")
    remote = linked_pr.amp_remote(row["project"], amp, base, row["origin"], sent_at=row["sentAt"])
    current = dict(amp, remote=remote)
    for key in ("blocked", "unverified", "unlisted"):
        current.pop(key, None)
    if missing:
        current["unlisted"] = True
    if remote.get("state") == "merged":
        current["blocked"] = "The Amp PR already merged. This local run is settled."
    return current


def _refresh_child(service, row, thread, child, *, missing):
    from . import amp_handover

    ctx = service.context
    base = amp_handover.target_branch(ctx, row["project"])
    current = observe_return(row, thread, child, base, missing=missing, github=ctx["github_poll_allowed"]())

    def mark(meta):
        if (meta.get("ampThread") != child["ampThread"] or meta.get("openedByRun") != row["opener"]
                or meta.get("status") != child.get("status")):
            raise ValueError("The returned work changed. Check the latest Amp turn.")
        linked_pr.record_amp_observation(meta, current)

    with ctx["return_mutation"](row["child"]):
        if not ctx["return_active"](row["opener"], row["child"]):
            return
        if current != child["ampThread"] or current.get("blocked"):
            ctx["update_run_meta"](row["child"], mark)
    if not missing and not current.get("blocked"):
        return False
    state = current.get("blocked") or "Amp no longer lists this thread. Review the local run at Ship."
    remote = current["remote"]
    if remote.get("url"):
        state += " " + remote["url"]
    report(service, row, thread, state, external=True)
    return True


def sweep(service):
    from . import amp_handover

    ctx = service.context
    root = ctx["config_dir"]()
    rows = records(root)
    pages = {}
    slots = {}
    for thread, row in sorted(rows.items(), key=lambda item: item[1]["checked"]):
        account = row["account"]
        if row["state"] in OUTCOMES or row["retry"] == "closed":
            if not row["event"] and ctx["return_active"](row["opener"], None):
                _notify(ctx, row, thread, row["state"], _event(row, row["state"]))
                continue
            if row["retry"] != "amp":
                recheck = GITHUB_RECHECKS.get(row["retry"])
                if (recheck and time.time() - row["checked"] >= recheck[0]
                        and ctx["return_active"](row["opener"], None)):
                    _check_pull(service, row, thread, {})
                continue
        if time.time() - row["checked"] < INTERVAL or slots.get(account) == 0:
            continue
        if not ctx["return_active"](row["opener"], row["child"]):
            continue
        worker = metered(service, root, account, POLL_READS)
        try:
            if row["child"]:
                child = ctx["run_meta"](row["child"]) or {}
                if child.get("status") in ("merged", "merged-to-parent", "cancelled", "failed", "complete"):
                    continue
            reads = recent_reads(root, account)
            if len(reads) > POLL_READS:
                hold(ctx, row, LIMITED)
                report(service, row, thread, LIMITED)
                continue
            if account not in slots:
                # Space batches by actual reads, including extra pages and
                # handovers. Each read takes 90s; idle time earns no burst.
                now = time.time()
                if any(at + i * 3600 / POLL_READS > now for i, at in enumerate(reads, 1)):
                    slots[account] = 0
                    continue
                slots[account] = BATCH
            # Allow for the list and export before starting a batch. Later
            # threads normally share that list and need only their export.
            if len(reads) + (2 if slots[account] == BATCH else 1) > POLL_READS:
                slots[account] = 0
                continue
            slots[account] -= 1
            if worker._thread_scope() != row["account"]:
                raise ValueError("Switch back to the Amp account that sent this task.")
            if row["child"]:
                ctx["watch_return"](row["opener"], row["child"], row["project"])
            # Coalesce membership pages within this sweep only. Actions below
            # always revalidate against Amp, even after a fresh observation.
            def page(argv, **kwargs):
                key = (row["account"], tuple(argv))
                if argv[1:3] != ["threads", "list"]:
                    return worker.run(argv, **kwargs)
                if key not in pages:
                    pages[key] = worker.run(argv, **kwargs)
                return pages[key]
            reader = copy.copy(worker)
            reader.run = page
            try:
                chat = _observe(reader, row, thread)
            except amp_threads.NotListed:
                _refresh_child(service, row, thread, child, missing=True)
                continue
            if not ctx["return_active"](row["opener"], row["child"]):
                continue
            if not row["child"] and _check_pull(service, row, thread, chat):
                continue
            work = chat["work"]
            key = [work.get("turn"), (work.get("prompt") or {}).get("id"), work.get("finishId")]
            state = work["state"]
            if state == "ready" and chat["remote"]:
                if row["child"] and child.get("ampThread", {}).get("head") == work["report"]["head"] and not child["ampThread"].get("pending"):
                    held = child["ampThread"]
                    if held.get("branch") != work["report"]["branch"]:
                        hold(ctx, row, "Amp changed branches. Check the latest report.", unverified=True)
                        raise ValueError("Amp changed branches. Check the latest report.")
                    if held.get("remote") and "sentTurn" not in held:
                        if _refresh_child(service, row, thread, child, missing=False):
                            continue
                    else:
                        hold(ctx, row, None, verified=work, observed=held)
                    result = {"runId": row["child"]}
                else:
                    hold(ctx, row, "Amp returned a different commit. Check the updated run.", unverified=True)
                    result = amp_handover.request(metered(service, root, account), thread, {"scope": account},
                                                  expected=work.get("finishId"))
                label = "Amp returned to run " + result["runId"] + ". Check Ship readiness there."
            else:
                label = {"approval": "Approve in Amp", "waiting": "Amp needs an answer",
                         "error": "Amp failed", "stopped": "Amp stopped",
                         "replied": work.get("problem") or "Ask Amp for a passing report.",
                         "ready": "Orc cannot import this thread. Open it in Amp."}.get(state, WORKING)
                hold(ctx, row, label, unverified=True)
            report(service, row, thread, label, key)
        except (amp_threads.ThreadsError, ValueError, OSError) as error:
            if row["state"] == ARCHIVED:
                report(service, row, thread, ARCHIVED, external=True, retry="amp", archive_offset=row["archiveOffset"])
                continue
            message = str(error) if isinstance(error, (amp_threads.ThreadsError, ValueError)) else "Could not read Amp. Check the connection."
            with contextlib.suppress(ValueError):
                hold(ctx, row, message)
            report(service, row, thread, message, external=True,
                   quiet=bool(row["child"]) and row["state"].startswith("Thread unavailable."))
