"""Start one settled plan on a linked computer. Only its build inputs travel."""
import base64
import contextlib
import hashlib
import json
from pathlib import Path
import re
import uuid

import continuation_git
import git_identity
from keyed_locks import KeyedLocks
import peer_link
import peer_view
import plan_check
import run_relationships


TRANSFERS = KeyedLocks()
LIMIT = 9 * 1024 * 1024
FILE = re.compile(r"planning/(?:planning\.mdx|build-brief\.md|notes\.md|mockups/[\w-]+\.html)"
                  r"|(?:shots/(?:after|before)|attachments)/[\w.-]+\.(?:png|jpg|jpeg|gif|webp)", re.I)
UNCERTAIN = "The computer did not confirm the build. Retry on this plan to check the same request."


def require(condition, message, status=409):
    if not condition:
        raise peer_link.LinkError(status, message)


def snapshot(app, run_id, digest):
    root = Path(app["RUNS"], run_id).resolve()
    files = {}
    remaining = LIMIT

    def add(name, content=None):
        nonlocal remaining
        path = root / name
        require(FILE.fullmatch(name) and path.resolve() == path, "Check the plan’s file links before sending.")
        if content is None:
            require(path.is_file() and path.stat().st_size <= remaining, "Check the plan’s files and their size.")
            content = path.read_bytes()
        remaining -= len(content)
        require(remaining >= 0, "This plan is too large to send. Start it here.")
        if name.endswith((".md", ".mdx", ".html")):
            require(not continuation_git.sensitive(content.decode()), "Remove possible credentials before sending the plan.")
        files[name] = base64.b64encode(content).decode()
        return content

    source = add(app["PLANNING_SOURCE"])
    require(source.strip() and hashlib.sha256(source).hexdigest() == digest, "Review the latest plan first.")
    if (root / app["PLANNING_BRIEF"]).exists():
        add(app["PLANNING_BRIEF"])
    for row in plan_check.mockups(source.decode(), str(root)):
        for key in ("picture", "html", "today"):
            if row.get(key):
                add(Path(row[key]).relative_to(root).as_posix())

    def pictures(images):
        lines = []
        for image in images:
            name = Path(image).relative_to(root).as_posix()
            require(name.startswith("attachments/"), "Check the images in your notes.")
            add(name)
            lines.append("\nPicture: " + name)
        return "".join(lines)

    notes = app["plan_notes_for_build"](run_id, image_lines=pictures)
    if notes:
        add("planning/notes.md", notes.encode())
    return files


def choices_for(app, data):
    choices = data.get("choices")
    require(isinstance(choices, dict) and isinstance(choices.get("agent"), str)
            and not choices.keys() - set(app["PLAN_BUILD_CHOICES"]) - {"evals"}, "Check the build settings.", 400)
    if "evals" in choices:
        require(isinstance(choices["evals"], dict) and not data.get("autoMerge")
                and choices.get("orchestration") is False and choices.get("model")
                and not choices.keys() - {"agent", "model", "account", "claudeAccount", "permissionMode",
                                          "orchestration", "evals"},
                "Choose a judge and review the comparison before shipping.", 400)
    return choices


def ship_choice(app, handler, data, preview):
    enabled = data.get("autoMerge", False)
    require(type(enabled) is bool, "Ship when done must be on or off.", 400)
    if enabled:
        refusal = app["plan_start_auto_merge_refusal"](handler)
        if refusal:
            raise peer_link.LinkError(*refusal)
        require(isinstance(preview, dict) and preview.get("action") and not preview.get("blocker")
                and data.get("shipPreview") == preview,
                "Ship settings changed. Choose the computer again to check where this build will ship.")
    return enabled


def build_prompt(folder):
    return (f"Build the settled plan from the linked computer. Read {folder}/planning/planning.mdx. "
            "Follow its decisions and any build-brief.md in that folder. Read notes.md there if present. "
            "Its notes take precedence. Resolve mockups relative to the plan and note pictures "
            f"relative to {folder}. Use this computer’s project and follow its Ship gate.")


def receive(app, handler, data):
    key = data.get("launchKey")
    require(isinstance(key, str) and re.fullmatch("[a-f0-9]{64}", key), "Choose a shared project.")
    request_id = str(uuid.UUID(data.get("requestId", "")))
    identity = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    # An existing run still belongs to this request if the checkout moves or
    # another clone appears. Only a new launch needs today's project catalog.
    receipt = app["_composer_receipt"](request_id)
    if receipt:
        meta = app["run_meta"](receipt["runId"])
        original = meta.get("mainRepoPath")
        require(original and receipt["digest"] == app["composer_request_digest"](
            original, "orc", identity, [], None), "This request belongs to a different build.")
        reply, launch = app["composer_repeat"](receipt["digest"], request_id=request_id)
        if launch is None:
            require(reply and reply.get("runId") == receipt["runId"], UNCERTAIN, 502)
            return handler.send_composer_repeat(reply, request_id, app["not_started"](meta))

    repo = handler.link_launch_project(key)
    require(data.get("checkoutKey") == app["checkout_key"](repo, key),
            "The destination checkout changed. Choose the computer again.")
    choices = choices_for(app, data)
    preview = app["ship_preview"]({"mainRepoPath": repo}) if data.get("autoMerge") is True else None
    auto_merge = ship_choice(app, handler, data, preview)
    if git_identity.missing_fields([repo]):
        raise peer_link.LinkError(409, "Set up a Git name and email on the selected computer first.")
    files = data.get("files")
    require(isinstance(files, dict) and files.get(app["PLANNING_SOURCE"])
            and all(FILE.fullmatch(path) and isinstance(value, str) for path, value in files.items()),
            "Invalid plan files.", 400)
    content = {path: base64.b64decode(value, validate=True) for path, value in files.items()}
    require(content[app["PLANNING_SOURCE"]].decode().strip(), "The plan is empty.")

    def prepare(run_id, run_dir):
        # A reservation can be recovered after a restart. Never overwrite other files.
        root = Path(run_dir).resolve() / "inputs" / "linked-plan"
        for name, value in content.items():
            path = root / name
            if path.resolve() != path:
                raise ValueError("Check the plan input folder.")
            path.parent.mkdir(parents=True, exist_ok=True)
            if path.exists() and path.read_bytes() == value:
                continue
            with path.open("xb") as handle:
                handle.write(value)
        return repo

    comparison = "evals" in choices
    prompt = build_prompt("this run’s inputs/linked-plan")
    if not comparison:
        prompt += app["_start_work_consent"]()
    request = {**choices, "mode": "orc", "repo": repo, "launchKey": data["checkoutKey"], "explicitDestination": True,
               "prompt": prompt, "requestId": request_id, "repeatPolicy": "ask", "autoMerge": auto_merge}
    return handler.start_run(request, composer=True, linked_start=True, prepare=prepare,
                             identity_prompt=identity, plan_comparison=comparison)


def record(app, run_id, receipt):
    meta = app["run_meta"](run_id)
    if receipt:
        meta["linkedPlanBuild"] = receipt
    else:
        meta.pop("linkedPlanBuild", None)
    require(app["_write_run_meta"](run_id, meta), "Could not save the linked build. Check this plan again.")


def project_key(app, run_id, data):
    meta = app["run_meta"](run_id)
    if error := app["plan_start_error"](run_id, meta, data):
        raise peer_link.LinkError(*error[:2])
    require(meta.get("status") in ("awaiting-gate", "complete") and not run_relationships.retired_lifecycle(meta),
            "This plan is read-only.")
    require(not (app["planning_state"](meta).get("prototype") or meta.get("noProject")
                 or app["plan_names_repositories"](app["plan_step_list"](run_id))
                 or app["planning_started_steps"](run_id)), "Choose an unstarted plan in one project.")
    repo = app["configured_repo_cwd"](meta.get("mainRepoPath") or meta.get("repoPath"))
    key = repo and app["launch_project_row"](repo)["launchKey"]
    require(key, "This project needs a shared Git remote to build on another computer.")
    return key


def pending_path(app, receipt):
    return Path(app["RUNS"], ".composer-requests", "plan-" + str(uuid.UUID(receipt["requestId"])) + ".json")


def send(app, handler, action, data):
    run_id, target = data.get("runId"), data.get("target")
    require(run_relationships.valid_run_id(run_id) and app["_existing_run_id"](run_id)
            and isinstance(target, str) and re.fullmatch("[a-f0-9]{16}", target),
            "Choose a plan and a linked computer.", 400)
    meta = app["run_meta"](run_id)
    receipt = meta.get("linkedPlanBuild")
    if receipt:
        require(action == "plan-start" and receipt["target"] == target, "Check the existing linked build.")
        if receipt.get("runId"):
            return receipt
        require(data.get("retry") == receipt["requestId"] and set(data) == {"retry", "runId", "target"},
                "A build is awaiting confirmation. Retry the saved request on the plan page.")
    else:
        require("retry" not in data, "This request is no longer pending. Check the plan again.")
    require(meta.get("status") in ("awaiting-gate", "complete") and app["planning_complete"](meta),
            "Open a finished plan on its original computer.")
    _, name = handler.link_live_peer(target)
    if not receipt:
        key = project_key(app, run_id, data)
        # Recheck the exact checkout before sending any files. A project may have
        # moved or gained a second copy since the reader chose this computer.
        status, options = handler.link_launch_peer(target, "launch-options-here", {"launchKey": key, "plan": True})
        require(status == 200, options.get("error") or "Check the project on the selected computer.")
        checkout = options.get("checkoutKey")
        require(isinstance(checkout, str) and re.fullmatch(r"checkout:[a-f0-9]{64}", checkout),
                f"Update Orc on {name} to build this plan.")
        if action == "plan-options":
            return {**options, "launchKey": key}
        require(data.get("launchKey") == key and data.get("checkoutKey") == checkout,
                "The project changed. Choose the computer again.")
        choices = choices_for(app, data)
        auto_merge = ship_choice(app, handler, data, options.get("shipPreview"))
        # Share the local Start and note locks only for the snapshot, never
        # while waiting for another computer to answer.
        with app["run_mutation_lock"](run_id), app["plan_start_lock"](run_id):
            require(project_key(app, run_id, data) == key, "Choose the computer again.")
            files = snapshot(app, run_id, data.get("planDigest"))
            receipt = {"target": target, "name": name, "requestId": str(uuid.uuid4())}
            payload = {"files": files, "launchKey": key, "checkoutKey": checkout,
                       "choices": choices, "requestId": receipt["requestId"], "autoMerge": auto_merge}
            if auto_merge:
                payload["shipPreview"] = options["shipPreview"]
            require(len(json.dumps(payload)) <= LIMIT, "This plan is too large to send. Start it here.")
            path = pending_path(app, receipt)
            require(app["_atomic_json"](str(path), payload, immutable=True), "Cannot save this request. Nothing was sent.")
            record(app, run_id, receipt)
    else:
        path = pending_path(app, receipt)
        payload = app["_read_composer_json"](path)
        require(payload.get("requestId") == receipt["requestId"], "Check the original linked request.")
    status, reply = handler.link_launch_peer(target, "plan-here", payload)
    # A later refusal can mean the checkout or account changed after a
    # successful launch. Never release the local guard on that evidence.
    if (400 <= status < 500 and not meta.get("linkedPlanBuild")) or reply.get("state") == "failed":
        record(app, run_id, None)
        with contextlib.suppress(OSError):
            path.unlink()
        raise peer_link.LinkError(409, reply.get("error") or "Check the build settings and try again.")
    require(status == 200 and reply.get("ok") is True and not reply.get("error")
            and reply.get("state") == "started" and run_relationships.valid_run_id(reply.get("runId")),
            UNCERTAIN, 502)
    result = {"target": target, "name": name, "runId": reply["runId"], "queued": reply.get("queued") is True}
    if "evals" in payload["choices"]:
        result["comparison"] = True
    record(app, run_id, result)
    with contextlib.suppress(OSError):
        path.unlink()
    return result


def post(app, handler, action):
    remote = action == "plan-here"
    require(not app["IS_PREVIEW"] and not handler._on_lan() and app["_origin_may_mutate"](handler.headers)
            and not handler.headers.get(peer_view.VIEW_HEADER)
            and remote == bool(app["LINK"].tunnel_peer(handler.client_address))
            and (remote or not handler.headers.get(peer_view.LINKED_HEADER)),
            "Start from the original computer’s desktop.", 403)
    data = handler.read_json_object(LIMIT if remote else 16384)
    require(data, "Invalid linked plan.", 400)
    try:
        if remote:
            return receive(app, handler, data)
        require(run_relationships.valid_run_id(data.get("runId")), "Invalid plan.", 400)
        with TRANSFERS(data["runId"]):
            return handler._link_json(200, send(app, handler, action, data))
    except (ValueError, OSError, TypeError, AttributeError, KeyError, git_identity.IdentityError) as exc:
        raise peer_link.LinkError(409, "Could not verify the plan and project. Check both computers.") from exc
