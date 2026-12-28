"""Composer agents that own execution, with no local session, checkout or delivery."""
from copy import deepcopy
import fcntl
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import harnesses
from linked_pr import PASTED_PULL_URL_RE


ROUTE = "external"
RECORD = ".external-run.json"


def check_text(manifest, text):
    from run_chat import split_attachments

    _, attachments = split_attachments(text)
    if attachments:
        name = Path(attachments[0]).name
        raise ValueError(f"{manifest['label']} can’t take {name}. {manifest['externalRun']['attachmentHint']}")


def validate(data, project):
    agent = data["agent"]
    runner = harnesses.external_runner(agent)
    if not runner:
        raise ValueError(harnesses.refusal(agent) or "This agent is unavailable.")
    manifest = harnesses.manifest(agent)
    spec = manifest["externalRun"]
    action = next((a for a in spec["actions"] if a["id"] == data.get("externalAction")), None)
    if not action or data.get("model") != manifest["modes"][0]["id"]:
        raise ValueError("Choose an available action and model for this agent.")
    cloud = data.get("cloud", action.get("defaultCloud", spec.get("defaultCloud", False)))
    if type(cloud) is not bool or (cloud and not spec.get("cloudLabel")):
        raise ValueError("Choose where to run this action.")
    prompt = data["prompt"].strip()
    check_text(manifest, prompt)
    if action.get("cloudRequiresPr") and not PASTED_PULL_URL_RE.search(prompt):
        cloud = False
    request = dict(project=project, prompt=prompt, model=data["model"], action=action["id"], cloud=cloud)
    if action.get("conversation"):
        # An Orc without conversations never sends this, so a plugin can tell.
        request["conversation"] = True
    try:
        runner("validate", request.copy())
    except ValueError:
        raise
    except Exception:
        raise ValueError(f"Could not check {manifest['label']}. Check the plugin settings.") from None
    return request


def read(directory):
    return json.loads((directory / RECORD).read_text())


def question(directory, meta):
    if meta.get("status") != "running" or meta["externalRun"]["status"] != "needs-you":
        return None
    try:
        return read(directory)["items"][-1]["text"]
    except (OSError, ValueError, KeyError, IndexError):
        return None


def timeline(directory, meta, cursor=None):
    try:
        record = read(directory)
        items = record["items"]
    except (OSError, ValueError, KeyError):
        record, items = {}, []
    # A conversation changes many times a turn, so a reader that says what it
    # has gets only what changed since.
    revision, reset = record.get("revision"), True
    if revision and isinstance(cursor, str) and cursor.isdecimal() and 0 < int(cursor) <= revision:
        seen, reset = int(cursor), False
        items = [item for item in items if record["changed"].get(item["id"], 0) > seen]
    return dict(supported=True, harness=meta["harness"], state="ready", reset=reset,
                cursor=str(revision) if revision else None,
                model=meta.get("launchModel"), items=items, queued=[])


def _add(record, kind, text):
    items = record["items"]
    if text and not (kind == "assistant" and items and items[-1]["kind"] == kind and items[-1]["text"] == text):
        items.append(dict(id=f"external-{len(items)}", kind=kind, text=text,
                          at=datetime.now(timezone.utc).isoformat()))


def _result(runner, operation, request):
    try:
        result = runner(operation, request)
    except Exception as error:
        if operation == "poll":
            return dict(status="working", message="Orc couldn’t check the agent’s progress. It will try again.")
        if isinstance(error, ValueError):
            return dict(status="failed", message=str(error))
        return dict(status="failed", message="The agent could not report its result. Check the plugin settings.")
    return checked(result, ("working", "needs-you", "ready", "failed"))


def checked(result, statuses):
    try:
        if (not isinstance(result, dict) or result.get("status") not in statuses
                or not isinstance(result.get("state", {}), dict)
                or any(not isinstance(result.get(k, ""), str) for k in ("message", "title", "url"))
                or (result["status"] == "needs-you" and not result.get("message", "").strip())):
            raise TypeError
        json.dumps(result.get("state", {}), allow_nan=False)
        url = result.get("url")
        if url:
            parts = urlsplit(url)
            if parts.scheme != "https" or not parts.hostname or parts.username or any(c.isspace() for c in url):
                raise TypeError
        return result
    except (TypeError, ValueError, RecursionError):
        return dict(status="failed", message="The agent returned an invalid update. Check the plugin settings.")


def message_of(result):
    message, url = result.get("message", "").strip(), result.get("url")
    return (message + "\n\n" + url).strip() if url and url not in message else message


def unconfirmed(label, what):
    return f"Orc stopped before {label} confirmed {what}. Check {label} before trying again."


def dispatch(directory, operation, *, read_meta, write_meta, save, notify, mutation_lock, answer=None, generation=None):
    """Reserve the turn before returning to Chat or the watcher. Never replay a start or answer."""
    run_id = directory.name
    # A second server can poll the same run. Keep this lock while the plugin
    # works, without holding the project mutation lock across a network call.
    lock = (directory / ".external-run.lock").open("a")

    def publish(meta, record, status, url=None):
        external = dict(meta["externalRun"], status=status)
        if status == "needs-you":
            external["generation"] = len(record["items"])
        else:
            external.pop("generation", None)
        if url:
            external["url"] = url
        if status in ("ready", "failed"):
            meta.update(phase="done", status="complete" if status == "ready" else "failed")
        meta["externalRun"] = external
        # A call on its way out shows as working first: until the record has it,
        # the agent was told nothing. Its result is on record before it shows.
        writes = [lambda: save(directory / RECORD, record), lambda: write_meta(run_id, meta)]
        if not all(write() for write in (writes[::-1] if status == "working" else writes)):
            raise OSError("Could not save the agent’s update.")
        notify(run_id)

    def work():
        try:
            result = _result(runner, operation, request)
            with mutation_lock(run_id):
                current = read_meta(run_id)
                if current.get("status") != "running" or current.get("externalRun") != meta["externalRun"]:
                    return
                title = result.get("title", "").strip()[:120] or current.get("title")
                url = result.get("url")
                _add(record, "assistant", message_of(result))
                record.pop("inFlight", None)
                record["state"] = result.get("state", record["state"])
                if (operation == "poll" and result["status"] == "working" and title == current.get("title")
                        and not url and read(directory) == record):
                    return
                if title:
                    current["title"] = title
                publish(current, record, result["status"], url)
        finally:
            lock.close()

    started = False
    try:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return False
        meta = read_meta(run_id)
        external = meta.get("externalRun") or {}
        expected = "needs-you" if operation == "answer" else "working"
        if (meta.get("route") != ROUTE or meta.get("status") != "running"
                or external.get("status") != expected
                or operation == "answer" and (type(generation) is not int or external.get("generation") != generation)):
            return False
        runner = harnesses.external_runner(meta["harness"])
        if not runner:
            if operation == "poll":
                return False
            raise ValueError(harnesses.refusal(meta["harness"]) or "Agent unavailable.")
        prompt = (directory / "inputs" / "start-prompt.txt").read_text().strip()
        if operation == "start":
            record = dict(items=[], state={})
            _add(record, "user", prompt)
        else:
            record = read(directory)
            if record.get("inFlight"):
                what = "the start" if record["inFlight"] == "start" else "your answer"
                _add(record, "assistant", unconfirmed(harnesses.label(meta["harness"]), what))
                publish(meta, record, "failed")
                return False
        request = dict(runId=run_id, runDir=str(directory), project=meta["mainRepoPath"], prompt=prompt,
                       action=external["action"], cloud=external["cloud"], model=meta["launchModel"],
                       state=deepcopy(record["state"]))
        if operation == "answer":
            check_text(harnesses.manifest(meta["harness"]), answer)
            request["answer"] = answer
            _add(record, "user", answer)
        if operation != "poll":
            record["inFlight"] = operation
            publish(meta, record, "working")
        threading.Thread(target=work, name=f"external-{operation}-{run_id}", daemon=True).start()
        started = True
        return True
    finally:
        if not started:
            lock.close()
