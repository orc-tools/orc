"""Validate a linked composer request and carry its staged files to the destination."""

import contextlib
import hashlib
import json
import os
import re
import threading
import uuid
from http.client import HTTPException

import peer_link
import peer_view
import staged_images


BODY_LIMIT = 512 * 1024
ATTACHMENT_LIMIT = 20
_ATTACHMENT_LINE = re.compile(staged_images.LINE_START + r" ([^\]\r\n]+)\]")
_COPY_LOCKS = [threading.Lock() for _ in range(64)]


def browser_harness(manifest):
    """Only the fields the model picker reads, without plugin settings or code paths."""
    fields = ("id", "label", "signedIn", "fast", "reviews", "effortModes", "effortLevels")
    mode_fields = ("id", "agent", "model", "label", "aliases", "effortLevels",
                   "fixedEffort", "fixedEffortModel", "fixedEffortLevels")
    return {**{key: manifest[key] for key in fields if key in manifest},
            "modes": [{key: mode[key] for key in mode_fields if key in mode}
                      for mode in manifest.get("modes", []) if isinstance(mode, dict)]}


def selection(data):
    target, key = data.get("target"), data.get("launchKey")
    if target != "self" and not (isinstance(target, str) and re.fullmatch(r"[0-9a-f]{16}", target)):
        raise peer_link.LinkError(400, "Choose a linked computer.")
    if not isinstance(key, str) or len(key) > 128:
        raise peer_link.LinkError(400, "Choose a project or No project.")
    return target, key


def request_data(data):
    request = data.get("request")
    if not isinstance(request, dict) or "repo" in request:
        raise peer_link.LinkError(400, "Send the project as a launch key.")
    if not all(isinstance(request.get(key), str) for key in ("agent", "mode", "prompt")):
        raise peer_link.LinkError(400, "Invalid linked launch request.")
    try:
        request_id = str(uuid.UUID(request.get("requestId")))
    except (ValueError, TypeError, AttributeError) as exc:
        raise peer_link.LinkError(400, "requestId must be a UUID") from exc
    evals = request.get("evals")
    if isinstance(evals, dict) and isinstance(evals.get("candidates"), list):
        allowed = set(_ATTACHMENT_LINE.findall(request["prompt"]))
        for candidate in evals["candidates"]:
            if isinstance(candidate, dict) and isinstance(candidate.get("prompt"), str):
                if not set(_ATTACHMENT_LINE.findall(candidate["prompt"])).issubset(allowed):
                    raise peer_link.LinkError(400, "Check the attachments in each candidate prompt.")
    return {**request, "requestId": request_id, "repeatPolicy": "ask"}


def prompt_attachments(prompt):
    """The staged files `prompt` names, once each and in its order."""
    return list(dict.fromkeys(_ATTACHMENT_LINE.findall(prompt)))


def attachment_paths(data, prompt):
    files = data.get("attachments")
    if (not isinstance(files, list) or len(files) > ATTACHMENT_LIMIT
            or any(not isinstance(path, str) for path in files)):
        raise peer_link.LinkError(400, "Send a list of staged attachments.")
    if set(files) != set(_ATTACHMENT_LINE.findall(prompt if isinstance(prompt, str) else "")):
        raise peer_link.LinkError(400, "The attachments must match the prompt. Check your draft and try again.")
    return list(dict.fromkeys(files))


def without_attachments(prompt):
    return _ATTACHMENT_LINE.sub("", prompt).strip()


def rewrite_attachments(prompt, references):
    return _ATTACHMENT_LINE.sub(lambda match: staged_images.attachment_line(references[match[1]]), prompt)


def forward_with_attachments(payload, source, destination, send, receipt_path, read_receipt, write_receipt):
    """Keep a receipt before sending. A lost response may have reserved a run using these files."""
    request = payload["request"]
    files = payload["attachments"]
    request_id = request["requestId"]
    digest = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()
    with _COPY_LOCKS[int(request_id[-2:], 16) % len(_COPY_LOCKS)]:
        receipt = read_receipt(receipt_path)
        if receipt and receipt.get("digest") != digest:
            raise peer_link.LinkError(409, "This requestId belongs to a different request")
        with contextlib.ExitStack() as rollback:
            copies = receipt.get("copies") if receipt else None
            if copies is None:
                copies = peer_view.copy_attachments(source, destination, files, rollback)
                if not write_receipt(receipt_path, {"digest": digest, "copies": copies}):
                    raise peer_link.LinkError(500, "Couldn't save the attachment transfer receipt. Try again.")
            references = dict(zip(files, copies))
            forwarded = {**request, "prompt": rewrite_attachments(request["prompt"], references)}
            evals = request.get("evals")
            if isinstance(evals, dict) and isinstance(evals.get("candidates"), list):
                for candidate in evals["candidates"]:
                    if isinstance(candidate, dict) and isinstance(candidate.get("prompt"), str):
                        candidate["prompt"] = rewrite_attachments(candidate["prompt"], references)
            try:
                result = send({"launchKey": payload["launchKey"], "attachments": copies,
                               "attachmentSources": files, "request": forwarded})
            except (OSError, HTTPException, peer_link.LinkError):
                rollback.pop_all()
                raise
            status, body = result
            # After a previously ambiguous response the files may already belong
            # to a run. Only discard on a definite first rejection or repeat.
            if not receipt and (400 <= status < 500 or body.get("state") == "repeat"):
                with contextlib.suppress(FileNotFoundError):
                    os.unlink(receipt_path)
            else:
                rollback.pop_all()
            return result
