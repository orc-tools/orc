"""Outbound run notifications. A receiver's HTTP status leaves the transport, and the
start of what it said when it refused one, without the secret it was sent."""
import contextlib
import hmac
import http.client
import json
import os
import re
import time
import uuid
from datetime import datetime, timezone
from urllib.parse import urlsplit

EVENTS = ("plan", "completed", "failed", "merged", "attention")
TIMEOUT = 10
# The most of a refusal that is kept, which is enough to say which field was wrong.
ANSWER = 2000
RESERVED = {"host", "connection", "content-type", "content-length", "transfer-encoding",
            "idempotency-key", "x-orc-event", "upgrade", "trailer", "expect", "proxy-authorization"}


def entries(config):
    hooks = config.get("webhooks")
    return [h for h in hooks if isinstance(h, dict)] if isinstance(hooks, list) else []


def public(config):
    if "webhooks" not in config:
        return config
    hooks = [{**{k: v for k, v in h.items() if k != "secret"}, "hasSecret": bool(h.get("secret"))}
             for h in entries(config)]
    return {**config, "webhooks": hooks}


def mode(hook):
    return hook.get("auth", "hmac" if hook.get("secret") else "none")


def validate_filters(events, repos):
    if not isinstance(events, list) or not events or any(e not in EVENTS for e in events):
        raise ValueError("Choose at least one run event.")
    if not isinstance(repos, list) or any(not isinstance(r, str) or not r.strip() for r in repos):
        raise ValueError("Enter repository names or paths.")


def validate(hook):
    if not isinstance(hook, dict) or not isinstance(hook.get("id"), str) or not re.fullmatch(
            r"[a-zA-Z0-9_.-]+", hook["id"]):
        raise ValueError("Give each webhook a unique ID.")
    if not isinstance(hook.get("enabled", True), bool) or not isinstance(hook.get("name", ""), str):
        raise ValueError("Check the webhook name and enabled flag.")
    url = hook.get("url")
    try:
        parsed = urlsplit(url) if isinstance(url, str) and re.fullmatch(r"[!-~]+", url) else None
        if (not parsed or parsed.scheme not in ("http", "https") or not parsed.hostname
                or parsed.username is not None or parsed.fragment or parsed.port == 0 or "\\" in url):
            raise ValueError
    except ValueError:
        raise ValueError("Enter an HTTP or HTTPS URL without credentials or fragments.") from None
    validate_filters(hook.get("events", list(EVENTS)), hook.get("repos", []))
    render(hook, {})
    auth = mode(hook)
    if auth not in ("none", "hmac", "bearer", "header"):
        raise ValueError("Choose a webhook authentication method.")
    secret = hook.get("secret")
    if auth != "none" and (not isinstance(secret, str) or not secret):
        raise ValueError("Enter a secret for this destination and authentication method.")
    if auth in ("header", "bearer") and not re.fullmatch(r"[ -~]+", secret):
        raise ValueError("Use printable ASCII for an HTTP header value.")
    header = hook.get("header") or ("X-Orc-Signature" if auth == "hmac" else "")
    if auth in ("hmac", "header") and (not isinstance(header, str) or not re.fullmatch(
            r"[A-Za-z0-9_-]+", header) or header.lower() in RESERVED):
        raise ValueError("Choose a valid, unused HTTP header name.")


def resolve(hooks, current):
    """Never forward a saved signing key to another URL or convert it to a plaintext token."""
    if not isinstance(hooks, list):
        raise ValueError("Expected a list of webhooks.")
    saved = {h["id"]: h for h in entries(current) if isinstance(h.get("id"), str)}
    result = {}
    for item in hooks:
        if not isinstance(item, dict):
            raise ValueError("Expected a webhook object.")
        hook = item.copy()
        keep = hook.pop("hasSecret", False)
        old = saved.get(hook["id"]) if isinstance(hook.get("id"), str) else None
        if keep and not hook.get("secret") and hook.get("auth") != "none":
            # A redacted entry from config.get: put the saved secret back, or
            # say why not rather than saving the webhook unsigned.
            if not (old and old.get("secret")):
                raise ValueError("Webhook %s has no saved secret to keep: enter the secret, "
                                 "or set auth to \"none\"." % json.dumps(hook.get("id")))
            if old.get("url") != hook.get("url") or hook.get("auth", mode(old)) != mode(old):
                raise ValueError("Re-enter the secret after changing the URL or authentication method.")
            hook["secret"] = old["secret"]
        if mode(hook) == "none":
            hook.pop("secret", None)
        validate(hook)
        if hook["id"] in result:
            raise ValueError("Give each webhook a unique ID.")
        result[hook["id"]] = hook
    return list(result.values())


FIELDS = {"event", "runId", "repo", "title", "status", "phase", "timestamp", "summary", "error", "prUrl"}


def render(hook, data):
    template = hook.get("payload", "")
    if not template:
        return data
    if not isinstance(template, str) or len(template) > 8000:
        raise ValueError("Use up to 8,000 characters for the JSON payload.")

    def replace(match):
        field = match[1].strip()
        if field not in FIELDS:
            raise ValueError("Use a listed run field inside each placeholder.")
        return str(data.get(field) or "")

    def expand(value):
        if isinstance(value, str):
            return re.sub(r"{{([^{}]*)}}", replace, value)
        if isinstance(value, list):
            return [expand(v) for v in value]
        if isinstance(value, dict):
            return {k: expand(v) for k, v in value.items()}
        return value

    try:
        obj = json.loads(template)
        if isinstance(obj, dict):
            result = expand(obj)
            json.dumps(result, allow_nan=False, ensure_ascii=False).encode()
            return result
    except (json.JSONDecodeError, RecursionError, UnicodeError):
        pass
    raise ValueError("Enter a JSON object with placeholders inside quoted strings.")


def sample(event="test"):
    status, phase = {"plan": ("awaiting-gate", "planning"), "attention": ("awaiting-gate", "ship-review"),
                     "failed": ("failed", "done"), "merged": ("merged", "done")}.get(event, ("complete", "done"))
    return payload(event, "test", {"repo": "example", "title": "Test webhook", "status": status,
                                   "phase": phase, "summary": "Example run"})


def payload(event, run_id, meta):
    path = meta.get("mainRepoPath") or meta.get("repoPath") or meta.get("repo") or ""
    data = {"event": event, "runId": run_id, "repo": os.path.basename(path.rstrip("/")),
            "title": meta.get("title") or run_id, "status": meta.get("status"), "phase": meta.get("phase"),
            "timestamp": datetime.now(timezone.utc).isoformat()}
    optional = {"summary": meta.get("summary") or (meta.get("noDiffCompletion") or {}).get("summary"),
                "error": meta.get("error") or (meta.get("headlessTurn") or {}).get("error"),
                "prUrl": meta.get("prUrl") or meta.get("linkedPrUrl")}
    data.update({k: v for k, v in optional.items() if isinstance(v, str) and v})
    return data


def matches(hook, data, path):
    repos = hook.get("repos")
    return (hook.get("enabled", True) and data["event"] in hook.get("events", EVENTS)
            and (not repos or data["repo"] in repos or any(os.path.expanduser(r) == path for r in repos)))


def headers(hook, body, event, key):
    result = {"Content-Type": "application/json", "X-Orc-Event": event, "Idempotency-Key": key}
    auth = mode(hook)
    if auth == "hmac":
        stamp = str(int(time.time()))
        digest = hmac.digest(hook["secret"].encode(), stamp.encode() + b"." + body, "sha256")
        result[hook.get("header") or "X-Orc-Signature"] = f"t={stamp},v1={digest.hex()}"
    elif auth == "bearer":
        result["Authorization"] = "Bearer " + hook["secret"]
    elif auth == "header":
        result[hook["header"]] = hook["secret"]
    return result


def post(url, body, fields):
    """The receiver's status, and what it said unless it took the request."""
    target = urlsplit(url)
    client = http.client.HTTPSConnection if target.scheme == "https" else http.client.HTTPConnection
    connection = client(target.hostname, target.port, timeout=TIMEOUT)
    try:
        path = target.path or "/"
        connection.request("POST", path + ("?" + target.query if target.query else ""), body, fields)
        with connection.getresponse() as response:
            answer = b""
            if not 200 <= response.status < 300:
                # The status alone still says how it went when the rest never comes.
                with contextlib.suppress(OSError, http.client.HTTPException):
                    answer = response.read(ANSWER * 4)
            return response.status, answer.decode("utf-8", "replace")
    finally:
        connection.close()


def deliver(hook, data, *, retry=True):
    """Send `data`. What went wrong, or "" once it was taken, and what the receiver said about it."""
    body = json.dumps(render(hook, data), ensure_ascii=False, separators=(",", ":")).encode()
    key = uuid.uuid4().hex
    for attempt in range(2):
        answer = ""
        try:
            status, answer = post(hook["url"], body, headers(hook, body, data["event"], key))
            if 200 <= status < 300:
                return "", ""
            # Some receivers repeat the key they refused. It goes before the cut, which could leave half of it.
            answer = answer.replace(hook.get("secret") or "\0", "[secret]").strip()[:ANSWER]
            error = f"HTTP {status}"
            if status < 500 and status not in (408, 429):
                return error, answer
        except TimeoutError:
            error = "Request timed out"
        except (OSError, http.client.HTTPException):
            error = "Connection failed"
        except Exception:
            return "Could not send webhook", ""
        if attempt or not retry:
            return error, answer
        time.sleep(1)
