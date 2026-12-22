"""The QA window's API tab: the requests a project's API answers, sent to the
run's app or main's, and drafted from a sentence.

The list comes from the API description files in the run's checkout and in
one more folder the project can name (api_collections). Send goes from Orc's
server, never the page, and only to the two addresses the QA window already
knows: the app the client names is a key, not a URL. A sign-in header names a
secret in Orc's Secrets (keychain_secrets) and the value is read here, so it
never reaches the page. Draft hands a fast model the list and the person's
words, never a header, a key or an answer, and gets back which request to
open and what to fill in; it sends nothing.
"""
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request

import api_collections
import keychain_secrets
import quick_claude

TARGETS = ("pr", "main")
METHODS = ("GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS")
# The models Draft offers, fastest first; the first is the default. Claude Code
# runs a family name on that family's newest model, so these never go stale:
# the pick is Haiku or Sonnet, never one release, so there is nothing to ask.
DRAFT_MODELS = (("haiku", "Haiku"), ("sonnet", "Sonnet"))
FOLDER_KEY = "apiCollections"
TIMEOUT = 30
DRAFT_TIMEOUT = 90
MAX_BODY_BYTES = 1024 * 1024
MAX_ANSWER_BYTES = 2 * 1024 * 1024
MAX_SHOWN_BYTES = 512 * 1024
MAX_HEADERS = 40
MAX_QUERY = 60
MAX_TEXT = 2000
MAX_CATALOG_CHARS = 60_000
HEADER_NAME = re.compile(r"[A-Za-z0-9!#$%&'*+.^_`|~-]{1,128}")
# Hop-by-hop headers and ones urllib sets itself: a typed one would be wrong
# or would change where the request goes.
SKIPPED_HEADERS = {"host", "content-length", "connection", "transfer-encoding", "keep-alive", "upgrade"}
SECRET_SLOT = "{{secret}}"


class ApiError(Exception):
    """A request the tab cannot make, as (HTTP status, message)."""

    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


# ---------- the list ----------

def extra_folder(project):
    """The folder a project named for more collections, or None."""
    value = project.get(FOLDER_KEY) if isinstance(project, dict) else None
    if not isinstance(value, str) or not value.strip():
        return None
    return os.path.expanduser(value.strip())


def catalog(checkout, project, saved_secrets):
    """What the tab lists: every request found, where it came from, and the
    secrets it can fill a sign-in header from (names only)."""
    roots = [root for root in (checkout, extra_folder(project)) if root and os.path.isdir(root)]
    found = api_collections.discover(roots) if roots else {"sources": [], "groups": [], "envFiles": [], "errors": []}
    folder = extra_folder(project)
    return {
        "sources": found.get("sources", []), "groups": found.get("groups", []),
        "envFiles": found.get("envFiles", []), "errors": found.get("errors", []),
        "folder": {"path": folder, "missing": bool(folder) and not os.path.isdir(folder)} if folder else None,
        "secrets": sorted({entry["name"] for entry in saved_secrets if isinstance(entry, dict) and entry.get("name")}),
        "models": [{"id": model, "label": label} for model, label in DRAFT_MODELS],
    }


def requests_by_id(found):
    return {request["id"]: request for group in found.get("groups", []) for request in group.get("requests", [])}


def set_folder(path, home=None):
    """The folder as it is saved: `~` for the home folder, or '' to clear."""
    if path is None or (isinstance(path, str) and not path.strip()):
        return ""
    if not isinstance(path, str) or len(path) > 1024 or "\0" in path:
        raise ApiError(400, "Name a folder on this computer.")
    expanded = os.path.realpath(os.path.expanduser(path.strip()))
    if not os.path.isdir(expanded):
        raise ApiError(400, "There is no folder at %s." % path.strip())
    home = os.path.realpath(home or os.path.expanduser("~"))
    return "~" + expanded[len(home):] if expanded == home or expanded.startswith(home + os.sep) else expanded


# ---------- Send ----------

def _text(value, name, limit=MAX_TEXT):
    if value is None:
        return ""
    if not isinstance(value, str) or len(value) > limit or re.search(r"[\r\n\x00]", value):
        raise ApiError(400, "%s must be one line of text." % name)
    return value


def _path(value):
    if not isinstance(value, str) or not value.startswith("/") or value.startswith("//") \
            or len(value) > 4000 or re.search(r"[\s\\\x00-\x1f\x7f]", value):
        raise ApiError(400, "The path must start with one / and have no spaces.")
    return value


def fill_path(path, values):
    """`path` with each {name} replaced by its value, encoded for a URL. A
    path param left empty is an error the person can fix, not a request to
    a literal `{id}`."""
    def one(match):
        value = values.get(match.group(1))
        if value in (None, ""):
            raise ApiError(400, "Fill in %s first." % match.group(1))
        return urllib.parse.quote(str(value), safe="")
    return re.sub(r"\{([^{}/]+)\}", one, path)


def _headers(rows, read_secret):
    """The headers to send, with each secret read from the Keychain. Answers
    (headers, the names of secrets it used)."""
    if not isinstance(rows, list) or len(rows) > MAX_HEADERS:
        raise ApiError(400, "Send at most %d headers." % MAX_HEADERS)
    headers, used = {}, []
    for row in rows:
        if not isinstance(row, dict) or row.get("enabled") is False:
            continue
        name = _text(row.get("name"), "A header's name", 128).strip()
        if not name:
            continue
        if not HEADER_NAME.fullmatch(name):
            raise ApiError(400, "%s is not a header name." % name)
        if name.lower() in SKIPPED_HEADERS:
            continue
        value = _text(row.get("value"), name)
        secret = row.get("secret")
        if secret:
            try:
                keychain_secrets.validate_name(secret)
            except keychain_secrets.SecretError:
                raise ApiError(400, "%s is not a secret's name." % secret) from None
            try:
                stored = read_secret(secret)
            except (keychain_secrets.SecretError, OSError):
                raise ApiError(409, "Orc could not read %s from your Secrets. Unlock the Keychain, then send again." % secret) from None
            if stored is None:
                raise ApiError(409, "%s is not in your Secrets yet. Add it, then send again." % secret)
            # A value with a line break would make the request fail with the
            # value in the error, so it is refused here by name only.
            if re.search(r"[\r\n\x00]", stored):
                raise ApiError(409, "%s in your Secrets is more than one line. Save it again as one line." % secret)
            value = value.replace(SECRET_SLOT, stored) if SECRET_SLOT in value else stored
            used.append(secret)
        headers[name] = value
    return headers, used


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is the answer to show, not a request to some other host."""

    def redirect_request(self, *args, **kwargs):
        return None


def _opener():
    # No proxy: the request is for an app on this computer.
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())


def send(data, bases, read_secret=keychain_secrets.read, opener=None, clock=time.monotonic):
    """One request from the tab, sent to `bases[target]` (the app's root URL,
    or None when it is not running). Answers what came back."""
    if not isinstance(data, dict):
        raise ApiError(400, "expected a request")
    target = data.get("target", "pr")
    if target not in TARGETS:
        raise ApiError(400, "Send to this run's app or main's.")
    base = bases.get(target)
    if not base:
        raise ApiError(409, "main's app is not running." if target == "main" else "The app is not running.")
    method = str(data.get("method") or "GET").upper()
    if method not in METHODS:
        raise ApiError(400, "%s is not a method the tab sends." % method)
    values = data.get("pathParams") if isinstance(data.get("pathParams"), dict) else {}
    path = fill_path(_path(data.get("path")), values)
    query = data.get("query") or []
    if not isinstance(query, list) or len(query) > MAX_QUERY:
        raise ApiError(400, "Send at most %d query params." % MAX_QUERY)
    pairs = []
    for row in query:
        if isinstance(row, dict) and row.get("enabled") is not False:
            name = _text(row.get("name"), "A query param's name").strip()
            if name:
                pairs.append((name, _text(row.get("value"), name)))
    headers, used = _headers(data.get("headers") or [], read_secret)
    body = data.get("body")
    payload = None
    if body is not None and method not in ("GET", "HEAD"):
        if not isinstance(body, dict) or not isinstance(body.get("text", ""), str):
            raise ApiError(400, "The body must be text.")
        payload = body.get("text", "").encode("utf-8")
        if len(payload) > MAX_BODY_BYTES:
            raise ApiError(400, "The body is larger than 1 MB.")
        content_type = _text(body.get("contentType") or "application/json", "Content-Type", 200)
        if payload and not any(name.lower() == "content-type" for name in headers):
            headers["Content-Type"] = content_type
    url = base.rstrip("/") + path + (("&" if "?" in path else "?") + urllib.parse.urlencode(pairs) if pairs else "")
    request = urllib.request.Request(url, data=payload, method=method, headers=headers)
    started = clock()
    try:
        answer = (opener or _opener()).open(request, timeout=TIMEOUT)
    except urllib.error.HTTPError as error:
        answer = error
    except (urllib.error.URLError, OSError) as error:
        reason = getattr(error, "reason", error)
        raise ApiError(502, "The app did not answer: %s" % reason) from None
    except ValueError:
        # http.client names the bad header value, which may be a secret.
        raise ApiError(400, "A header holds a character a request cannot carry.") from None
    with answer:
        raw = answer.read(MAX_ANSWER_BYTES + 1)
        status = answer.status if hasattr(answer, "status") else answer.code
        reason = getattr(answer, "reason", "") or ""
        answer_headers = list(answer.headers.items())[:MAX_HEADERS]
    elapsed = int(round((clock() - started) * 1000))
    content_type = next((value for name, value in answer_headers if name.lower() == "content-type"), "")
    shown = raw[:MAX_SHOWN_BYTES]
    text = shown.decode("utf-8", "replace")
    pretty = None
    if "json" in content_type.lower() or text.lstrip()[:1] in ("{", "["):
        try:
            pretty = json.dumps(json.loads(text), indent=2, ensure_ascii=False)
        except ValueError:
            pretty = None
    return {"target": target, "method": method, "url": url, "status": status, "reason": reason,
            "ms": elapsed, "bytes": min(len(raw), MAX_ANSWER_BYTES), "truncated": len(raw) > MAX_SHOWN_BYTES,
            "contentType": content_type, "headers": answer_headers, "body": pretty if pretty is not None else text,
            "json": pretty is not None, "secrets": used}


# ---------- Draft ----------

RULES = """\
You set up one HTTP request in an API client from what a tester asked for.
Below is every request the API has, one per line: id | METHOD path | group > name | params | body fields.
Pick the request that does what they asked. Reply with one JSON object and nothing else, no code fence:
{"request": "<id>" or null, "candidates": ["<id>", ...], "params": {"<param>": "<value>"}, "body": {"<field>": <value>} or null}
- "request": the one request that fits best, or null when none fits or several fit equally.
- "candidates": up to 6 ids that could fit, best first. Always fill it, even when "request" is set.
- "params": only params the chosen request lists, with values taken from what they asked. Leave out what they did not say.
- "body": only for a request with body fields, using those field names. Leave out what they did not say.
- Never make up passwords, tokens, API keys or ids they did not give.
"""


def catalog_lines(found):
    """The list as the model reads it, cut to fit."""
    lines, size = [], 0
    for group in found.get("groups", []):
        for request in group.get("requests", []):
            params = ", ".join(param["name"] for param in request.get("params", []))
            fields = ", ".join(field["name"] for field in (request.get("body") or {}).get("fields", []))
            line = "%s | %s %s | %s > %s | %s | %s" % (request["id"], request["method"], request["path"],
                                                       group.get("name", ""), request.get("name", ""), params, fields)
            if size + len(line) > MAX_CATALOG_CHARS:
                return lines
            lines.append(line)
            size += len(line) + 1
    return lines


def _reply_object(text):
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-z]*\s*|\s*```$", "", text)
    start, end = text.find("{"), text.rfind("}")
    if start < 0 or end < start:
        raise ApiError(502, "Draft did not answer with a request. Try other words.")
    try:
        value = json.loads(text[start:end + 1])
    except ValueError:
        raise ApiError(502, "Draft did not answer with a request. Try other words.") from None
    if not isinstance(value, dict):
        raise ApiError(502, "Draft did not answer with a request. Try other words.")
    return value


def _scalar(value):
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float, str)):
        return str(value)[:MAX_TEXT]
    return None


def draft(data, found, ask=quick_claude.ask):
    """Which request fits the person's words, and what to fill in."""
    text = data.get("text") if isinstance(data, dict) else None
    if not isinstance(text, str) or not text.strip():
        raise ApiError(400, "Say what you want to send.")
    if len(text) > MAX_TEXT:
        raise ApiError(400, "Say it in fewer than %d characters." % MAX_TEXT)
    model = data.get("model") or DRAFT_MODELS[0][0]
    if isinstance(model, str):  # A page open since before families sends a release.
        model = re.sub(r"^claude-([a-z]+)-.*$", r"\1", model)
    if not isinstance(model, str) or model not in dict(DRAFT_MODELS):
        raise ApiError(400, "Draft runs on %s." % " or ".join(label for _, label in DRAFT_MODELS))
    known = requests_by_id(found)
    if not known:
        raise ApiError(409, "This project has no API requests to draft from.")
    prompt = "%s\nRequests:\n%s\n\nWhat they asked for:\n%s\n" % (RULES, "\n".join(catalog_lines(found)), text.strip())
    try:
        reply = ask(prompt, noun="draft", consequence="so Draft cannot pick a request", timeout=DRAFT_TIMEOUT, model=model)
    except quick_claude.QuickError as error:
        raise ApiError(502, str(error)) from None
    value = _reply_object(reply)
    chosen = value.get("request") if isinstance(value.get("request"), str) and value["request"] in known else None
    candidates = [item for item in value.get("candidates") or [] if isinstance(item, str) and item in known]
    candidates = list(dict.fromkeys(([chosen] if chosen else []) + candidates))[:6]
    params, body = {}, None
    if chosen:
        names = {param["name"] for param in known[chosen].get("params", [])}
        params = {name: _scalar(raw) for name, raw in (value.get("params") or {}).items()
                  if name in names and _scalar(raw) is not None} if isinstance(value.get("params"), dict) else {}
        fields = {field["name"] for field in (known[chosen].get("body") or {}).get("fields", [])}
        if fields and isinstance(value.get("body"), dict):
            body = {name: raw for name, raw in value["body"].items() if name in fields}
    if not candidates:
        raise ApiError(404, "No request matches that. Try other words, or search the list.")
    return {"request": chosen, "candidates": candidates, "params": params, "body": body, "model": model}


# ---------- a key from a collection's .env ----------

def env_value(path, name):
    """`name`'s value in the .env file at `path`, or None."""
    try:
        with open(path, encoding="utf-8") as handle:
            for line in handle:
                key, sep, value = line.strip().partition("=")
                if sep and key.strip().removeprefix("export ").strip() == name:
                    value = value.strip()
                    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
                        value = value[1:-1]
                    return value or None
    except (OSError, UnicodeError):
        return None
    return None


def import_env(data, found, save):
    """Copies one value from a collection's .env into Orc's Secrets. Only a
    file the list found and a name it holds: the page names neither freely."""
    path, name = (data or {}).get("path"), (data or {}).get("name")
    env = next((entry for entry in found.get("envFiles", []) if entry.get("path") == path), None)
    if env is None or name not in env.get("names", []):
        raise ApiError(404, "That value is not in the collection's .env.")
    value = env_value(path, name)
    if value is None:
        raise ApiError(409, "%s is empty in %s." % (name, os.path.basename(path)))
    try:
        save(name, value)
    except keychain_secrets.SecretError as error:
        raise ApiError(400, str(error)) from None
    return {"ok": True, "name": name}
