"""Give Orc feedback (Cmd+K): sends a message, the pictures and videos pasted
into its box and an optional reply address to the feedback service
(``cloud/feedback``), which keeps it for Orc's creator.

Orc's own server sends it rather than the page, so the attachments are read
from the staged upload jail the paste went to and never leave this Mac until
Send. Every failure comes back as one plain sentence the form shows while it
keeps the draft.
"""
import json
import os
import re
import secrets
import urllib.error
import urllib.request

import staged_images

SERVICE = os.environ.get("ORC_FEEDBACK_URL", "https://feedback.orc.tools") + "/v1/feedback"
MAX_MESSAGE = 5000
MAX_EMAIL = 254
MAX_FILES = 10
MAX_TOTAL_BYTES = 25 * 1024 * 1024
SEND_SECONDS = 60
EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
# What the service keeps. A pasted picture of another kind is refused here,
# before anything is sent.
ALLOWED = {"image/png", "image/jpeg", "image/gif", "image/webp",
           "video/mp4", "video/quicktime", "video/webm"}
OFFLINE = "Orc could not reach the feedback service. Check your connection and try again."
TROUBLE = "The feedback service is having trouble. Try again in a few minutes."


class FeedbackError(Exception):
    def __init__(self, status, message, code=None, retry_after=None):
        super().__init__(message)
        self.status, self.code, self.retry_after = status, code, retry_after


def check(payload, config_dir):
    """``(message, email, [(name, type, path)])`` from the form's JSON, or
    FeedbackError naming what to fix."""
    if not isinstance(payload, dict):
        raise FeedbackError(400, "Write a message first.", "message")
    message = payload.get("message")
    message = message.strip() if isinstance(message, str) else ""
    if not message:
        raise FeedbackError(400, "Write a message first.", "message")
    if len(message) > MAX_MESSAGE:
        raise FeedbackError(400, "Keep the message under %d characters." % MAX_MESSAGE, "message")
    email = payload.get("email")
    email = email.strip() if isinstance(email, str) else ""
    if email and (len(email) > MAX_EMAIL or not EMAIL.fullmatch(email)):
        raise FeedbackError(400, "That email address doesn't look right.", "email")
    references = payload.get("attachments") or []
    if not isinstance(references, list) or not all(isinstance(item, str) for item in references):
        raise FeedbackError(400, "The attachments could not be read.", "attachments")
    references = list(dict.fromkeys(references))
    if len(references) > MAX_FILES:
        raise FeedbackError(400, "Attach up to %d files." % MAX_FILES, "count")
    files, total = [], 0
    for reference in references:
        kind, reason = staged_images.attachable(config_dir, reference)
        name = os.path.basename(reference)
        if kind is None:
            raise FeedbackError(400, "%s can't be sent: %s. Remove it and try again." % (name, reason), "attachments")
        if kind not in ALLOWED:
            raise FeedbackError(400, "%s can't be sent. Save it as PNG or JPEG and paste it again." % name, "type")
        total += os.path.getsize(reference)
        files.append((name, kind, reference))
    if total > MAX_TOTAL_BYTES:
        raise FeedbackError(413, "That's too much to send at once. Remove a file or two.", "size")
    return message, email, files


def multipart(fields, files):
    """``(body, content type)`` for ``fields`` and ``[(name, type, path)]``."""
    boundary = "orc-feedback-" + secrets.token_hex(12)
    parts = []
    for key, value in fields:
        parts.append(('--%s\r\nContent-Disposition: form-data; name="%s"\r\n\r\n' % (boundary, key)).encode()
                     + value.encode("utf-8") + b"\r\n")
    for name, kind, path in files:
        safe = name.replace('"', "").replace("\r", "").replace("\n", "")
        with open(path, "rb") as handle:
            body = handle.read()
        parts.append(('--%s\r\nContent-Disposition: form-data; name="files"; filename="%s"\r\n'
                      'Content-Type: %s\r\n\r\n' % (boundary, safe, kind)).encode() + body + b"\r\n")
    parts.append(("--%s--\r\n" % boundary).encode())
    return b"".join(parts), "multipart/form-data; boundary=" + boundary


def _answer(error):
    try:
        body = json.loads(error.read(4096) or b"{}")
    except (OSError, ValueError):
        body = {}
    return body if isinstance(body, dict) else {}


def send(message, email, files, version, opener=urllib.request.urlopen, url=None):
    """``{"id", "duplicate"}`` from the service, or FeedbackError with the
    sentence to show."""
    body, content_type = multipart([("message", message), ("email", email), ("version", version or "")], files)
    request = urllib.request.Request(url or SERVICE, data=body, method="POST", headers={
        "Content-Type": content_type, "Accept": "application/json",
        "User-Agent": "Orc/%s" % version if version else "Orc"})
    try:
        with opener(request, timeout=SEND_SECONDS) as response:
            raw = response.read(4096)
    except urllib.error.HTTPError as error:
        answer = _answer(error)
        said = answer.get("error") if isinstance(answer.get("error"), str) else ""
        if error.code == 429:
            retry = answer.get("retryAfter")
            raise FeedbackError(429, said or "You've sent a lot of feedback. Try again later.",
                                answer.get("code") or "busy", retry if isinstance(retry, int) else None) from None
        if 400 <= error.code < 500 and said:
            raise FeedbackError(error.code, said, answer.get("code")) from None
        raise FeedbackError(502, TROUBLE) from None
    except (OSError, ValueError):
        raise FeedbackError(502, OFFLINE) from None
    try:
        answer = json.loads(raw or b"{}")
    except ValueError:
        raise FeedbackError(502, TROUBLE) from None
    if not isinstance(answer, dict) or not isinstance(answer.get("id"), str):
        raise FeedbackError(502, TROUBLE)
    return {"id": answer["id"], "duplicate": bool(answer.get("duplicate"))}


class Service:
    def __init__(self, *, config_dir, version, allow_network, sender=send):
        self.config_dir, self.version, self.allow_network, self.sender = config_dir, version, allow_network, sender

    def post(self, handler, path):
        if path != "/api/feedback":
            return False
        if not self.allow_network():
            return handler.json_error(409, "Feedback sends only from your main Orc, not a preview.")
        payload = handler.read_json_object(64 * 1024)
        try:
            message, email, files = check(payload, self.config_dir())
            result = self.sender(message, email, files, self.version())
        except FeedbackError as error:
            body = {"error": str(error)}
            if error.code:
                body["code"] = error.code
            headers = None
            if error.retry_after is not None:
                body["retryAfter"] = error.retry_after
                headers = {"Retry-After": str(error.retry_after)}
            handler._respond(error.status, json.dumps(body).encode(), "application/json", headers)
            return True
        handler.send_body(json.dumps(result).encode(), "application/json")
        return True
