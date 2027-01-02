"""Detached launches. Only Amp owns the workspace and thread."""
from concurrent.futures import ThreadPoolExecutor
import contextlib
import hashlib
import json
import re
import subprocess
import tempfile
import uuid
from pathlib import Path

import harnesses
import linked_launch
import peer_link
import staged_images

from . import amp_returns, amp_headless, amp_report, amp_threads

BODY_LIMIT = linked_launch.BODY_LIMIT
PROJECT_CHECK_SECONDS = 15
UNKNOWN = "Amp didn't confirm the send. Check your threads in Amp before sending again."
MAPPING = "Check the Git remote and matching project in Amp, then choose Amp again."
REQUIRED = {"-ox", "--orb-execute", "--mode", "--effort", "--features", "--project", "--attach", "--title", "--label"}


class SignedOut(ValueError):
    """Amp has no account to send with, which signing in fixes."""


def _probe(service, cwd, argv):
    try:
        done = service.run(argv, cwd=cwd, stdin=subprocess.DEVNULL, capture_output=True,
                           text=True, timeout=10)
        if not done.returncode:
            return done.stdout
    except (OSError, subprocess.SubprocessError, UnicodeError):
        pass
    raise ValueError(MAPPING if "projects" in argv else "Check your Amp CLI installation.")


def _project_id(raw):
    try:
        result = json.loads(raw)
    except ValueError:
        raise ValueError(MAPPING) from None
    project = result.get("project", result) if isinstance(result, dict) else None
    identifier = project.get("id") if isinstance(project, dict) else None
    if not isinstance(identifier, str) or not identifier:
        raise ValueError(MAPPING)
    return identifier


def _target(service, binary, repo, scratch, account, check):
    ctx = service.context
    config, broken = service.read_config()
    cwd = ctx["configured_project"](repo) if repo else ""
    if broken or (repo and (not cwd or ctx["project_deleting"](cwd))):
        raise ValueError("Choose an available project on this computer.")
    remote = ctx["cloud_project"]("amp", config, cwd)
    if not repo:
        return "", ""
    if not re.fullmatch(r"[\w.-]+(?::\d+)?(?:/[\w.-]+){2,}", remote) or ".." in remote.split("/"):
        raise ValueError(MAPPING)
    url = "https://" + remote
    # Changing model, effort or speed in the picker doesn't need another pair
    # of network requests. Always check both mappings again on Send.
    key = binary, account, cwd, url
    previous = service.checked_project
    if check and previous and previous[0] == key and service.clock() < previous[1]:
        return url, previous[2]
    service.checked_project = None
    # Status considers *all* Git remotes. Require the same single project for
    # origin, which is the checkout identity Orc used for routing.
    with ThreadPoolExecutor(1) as pool:
        origin = pool.submit(_probe, service, scratch, [binary, "projects", "get", url, "--json"])
        status = _project_id(_probe(service, cwd, [binary, "projects", "status", "--json"]))
    if status != _project_id(origin.result()):
        raise ValueError(MAPPING)
    service.checked_project = key, service.clock() + PROJECT_CHECK_SECONDS, status
    return url, status


def _selection(service, harness, data, cwd, check):
    repo, model, effort = (data.get(k) for k in ("repo", "model", "effort"))
    if not all(isinstance(s, str) for s in (repo, model, effort)) or "\0" in repo:
        raise ValueError("Choose a project, Amp model and effort.")
    fast = data.get("fast", False)
    harness.check_launch(model, effort, fast)
    binary = service.which("amp")
    if not binary:
        raise ValueError("Install the Amp CLI to send a run to Amp.")
    # Both probes are local. Only ask Amp about projects after sign-in.
    with ThreadPoolExecutor(1) as pool:
        sign_in = pool.submit(service._login, refresh=True)
        help_text = _probe(service, cwd, [binary, "--help"])
    offered = re.findall(r"(?<!\S)-[\w-]+", help_text)
    if not REQUIRED.issubset(offered):
        raise ValueError("Update the Amp CLI to send a whole run to Amp.")
    if fast and "--fast" not in offered:
        raise ValueError("Update the Amp CLI to use Fast, or turn Fast off.")
    login, key, account = sign_in.result()
    if not account or (not key and login["state"] != "signed-in"):
        raise (SignedOut if login["state"] == "signed-out" else ValueError)(harness.SIGNED_OUT)
    url, project = _target(service, binary, repo, cwd, account, check)
    scope = hashlib.blake2s(json.dumps([account, repo, url, project, model, effort, fast]).encode(),
                            key=amp_threads.scope_key(service.context["config_dir"]())).hexdigest()
    flags = amp_headless.amp_flags(model, effort, fast)
    return scope, [binary, "-ox", *(["--project", url] if url else []), *flags], {
        "origin": url, "projectId": project,
        "account": hashlib.blake2s(account.encode(), key=amp_threads.scope_key(service.context["config_dir"]()),
                                    digest_size=16).hexdigest()}


def _receipt(thread):
    return {"id": thread, "url": amp_threads.thread_url(thread)}


def sent(config_dir):
    """Each thread sent from Orc and its project folder, empty for No project."""
    found = {}
    for path in (Path(config_dir) / "amp-launches").glob("*"):
        try:
            lines = path.read_text().splitlines()
            project = json.loads(lines[2]) if len(lines) == 3 else None
        except (OSError, ValueError):
            continue
        if isinstance(project, str) and amp_headless.AMP_THREAD_ID.fullmatch(lines[1]):
            found[lines[1]] = project
    return found


def _dispatch(service, data, argv, cwd, claim_guard, owner):
    config_dir = service.context["config_dir"]()
    prompt = data.get("prompt")
    if not isinstance(prompt, str) or re.search(r"[\x00\ud800-\udfff]", prompt):
        raise ValueError("Enter a prompt for Amp.")
    try:
        paths = linked_launch.attachment_paths(data, prompt)
    except peer_link.LinkError as error:
        raise ValueError(str(error)) from None
    text = linked_launch.without_attachments(prompt)
    project = service.context["configured_project"](data["repo"]) if data["repo"] else ""
    if not text or re.match(r"/|\$orc(?:[:-]|\s|$)", text):
        raise ValueError("Write a prompt for Amp without an Orc command.")
    argv += ["--title", amp_headless.thread_title(text), "--label", "orc"]
    request_id = data.get("requestId")
    if not isinstance(request_id, str) or not re.fullmatch(
            r"[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}", request_id):
        raise ValueError("Invalid send ID.")
    digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    path = Path(config_dir) / "amp-launches" / request_id
    path.parent.mkdir(mode=0o700, exist_ok=True)
    for item in paths:
        if staged_images.attachable(config_dir, item)[1] or item in text:
            raise ValueError("Remove the invalid attachment and attach it again.")
        argv += ["--attach", item]
    # Exclusive creation is the boundary after which a crash or lost reply
    # must never cause another launch. Persist no prompt or attachment names:
    # the thread and its project are all Write PR needs.
    try:
        with claim_guard, path.open("x") as claim:
            claim.write(digest + "\n")
            if owner:
                amp_returns.reserve(config_dir, request_id, digest, project, owner)
    except FileExistsError:
        lines = path.read_text().splitlines()
        if lines and lines[0] != digest:
            raise ValueError("This send ID belongs to another draft. Check Amp first.")
        if len(lines) == 3 and lines[0] == digest and amp_headless.AMP_THREAD_ID.fullmatch(lines[1]):
            if owner and lines[2] == json.dumps(project):
                amp_returns.reserve(config_dir, request_id, digest, project, owner)
            return _receipt(lines[1])
        raise ValueError(UNKNOWN)
    try:
        done = service.run(argv, cwd=cwd, input=amp_report.ask(text) if project else text, text=True, capture_output=True, timeout=60)
        url = done.stdout.strip()
        thread = url.removeprefix(amp_threads.THREAD_URL)
        if done.returncode or not amp_headless.AMP_THREAD_ID.fullmatch(thread) or url != amp_threads.thread_url(thread):
            raise ValueError(UNKNOWN)
        with path.open("a") as receipt:
            receipt.write(thread + "\n" + json.dumps(project) + "\n")
    except (OSError, subprocess.SubprocessError, UnicodeError):
        raise ValueError(UNKNOWN) from None
    return _receipt(thread)


def chat_runs(service, opener, repo, items, choices, claim_guard):
    """Check the batch once, then revalidate that same selection on every send."""
    selection = {"repo": repo, "model": choices.get("model", amp_headless.AMP_LAUNCH_MODES[0]),
                 "effort": choices.get("effort", "high"), "fast": choices.get("fast", False)}
    checked = request(service, selection, check=True)
    if not isinstance(checked, dict) or not checked.get("scope"):
        raise ValueError("Amp did not confirm the project and account.")
    results = []
    batch = str(uuid.uuid4())
    for index, task in enumerate(items):
        # Reuse the composer's durable claim across both Chat routes, even if
        # the caller lost the reply or retries just part of a batch.
        identity = json.dumps(["orc-chat", opener, repo, task])
        draft = {**selection, "prompt": task, "attachments": [], "scope": checked["scope"],
                 "requestId": str(uuid.uuid5(uuid.NAMESPACE_URL, identity))}
        try:
            result = request(service, draft, check=False, claim_guard=claim_guard(opener),
                             owner={"opener": opener, "batch": batch, "position": index})
            thread = result.get("id") if isinstance(result, dict) else None
            if (not isinstance(thread, str) or not amp_headless.AMP_THREAD_ID.fullmatch(thread)
                    or result != _receipt(thread)):
                raise ValueError(UNKNOWN)
        except ValueError as error:
            result = {"error": str(error) or UNKNOWN}
        results.append(result)
    return results


def request(service, data, *, check, claim_guard=None, owner=None):
    ctx = service.context
    harness = harnesses.reader("amp")
    if (not service.allow_network or not harness or not ctx["is_enabled"]()
            or ctx["is_demo"]() or ctx["is_preview"]()):
        raise ValueError("This copy of Orc cannot send runs to Amp.")
    fields = {"repo", "model", "effort"}
    if not check:
        fields.update(("requestId", "scope", "prompt", "attachments"))
    # A draft names Fast only when it is on.
    if not isinstance(data, dict) or set(data) - {"fast"} != fields:
        raise ValueError("Send only the draft and its attachments to Amp.")
    try:
        with harness.account_access("launch"), tempfile.TemporaryDirectory() as cwd:
            scope, argv, target = _selection(service, harness, data, cwd, check)
            if check:
                return {"scope": scope}
            if data["scope"] != scope or not ctx["is_enabled"]():
                raise ValueError("The account or project changed. Choose Amp again.")
            result = _dispatch(service, data, argv, cwd, claim_guard or contextlib.nullcontext(),
                               {**owner, **target} if owner else None)
        if owner:
            service.context.get("invalidate_runs", lambda: None)()
        service.threads_dirty.set()
        return result
    except OSError:
        raise ValueError("Orc couldn't save the send receipt. Check Amp before sending again.") from None
