"""Read a Cloudflare account's Workers and their Git builds.

Matches a local project to its Worker, and follows the build of one commit.
Shared by the Cloudflare account and any other deploy tracker; the caller
supplies the token, and nothing here stores one.
"""

from __future__ import annotations

from collections import deque
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import sys
import threading
import time
import tomllib
import urllib.error
import urllib.parse
import urllib.request

import deploy_branches
import live_check
import repo_state

CF_API = "https://api.cloudflare.com/client/v4"
CACHE_TTL_SECONDS = 24 * 60 * 60
ERROR_TTL_SECONDS = 15 * 60
ACCOUNT_CACHE_SECONDS = 10 * 60
REQUEST_TIMEOUT = 15
MAX_RESPONSE_BYTES = 2 * 1024 * 1024
WRANGLER_FILES = ("wrangler.toml", "wrangler.jsonc", "wrangler.json")
SKIP_SUBDIRS = frozenset({
    "node_modules", "dist", "build", "target", "vendor", "coverage", "__pycache__",
})
_LOCK = threading.Lock()
_CACHE_LOCK = threading.Lock()
_ACCOUNT_CACHE: dict[tuple, tuple[float, object]] = {}
_KEY_LOCKS: dict[tuple, threading.Lock] = {}


class ApiError(Exception):
    def __init__(self, message: str, status: int | None = None):
        super().__init__(message)
        self.status = status


def clear_caches() -> None:
    """Drop in-memory account discovery caches (for tests)."""
    with _LOCK:
        _ACCOUNT_CACHE.clear()


def token_hash(value: str | None) -> str:
    if not isinstance(value, str) or not value:
        return ""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:16]


def clean_env() -> dict[str, str]:
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0")
    for key in list(env):
        if key.startswith("GIT_"):
            env.pop(key, None)
    return env


def parse_github_slug(remote_url: str | None) -> str | None:
    if not isinstance(remote_url, str):
        return None
    raw = remote_url.strip()
    if not raw:
        return None
    patterns = (
        r"^git@github\.com:([\w.-]+/[\w.-]+?)(?:\.git)?/?$",
        r"^(?:https?|ssh)://(?:[^@/\s]+@)?github\.com/([\w.-]+/[\w.-]+?)(?:\.git)?/?$",
    )
    for pattern in patterns:
        match = re.match(pattern, raw, re.IGNORECASE)
        if match:
            return match.group(1)
    return None


def github_slug(repo: str | Path) -> str | None:
    return parse_github_slug(repo_state.origin_url(repo))


def strip_jsonc(text: str) -> str:
    """Remove // comments, /* */ comments, and trailing commas from JSONC text."""
    out: list[str] = []
    i = 0
    n = len(text)
    in_string = False
    escape = False
    while i < n:
        ch = text[i]
        if in_string:
            out.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue
        if ch == '"':
            in_string = True
            out.append(ch)
            i += 1
            continue
        if ch == "/" and i + 1 < n and text[i + 1] == "/":
            i += 2
            while i < n and text[i] not in ("\n", "\r"):
                i += 1
            continue
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            i += 2
            while i + 1 < n and not (text[i] == "*" and text[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1

    # Second pass: remove trailing commas before } or ] outside strings.
    cleaned = "".join(out)
    final: list[str] = []
    i = 0
    m = len(cleaned)
    in_string = False
    escape = False
    while i < m:
        ch = cleaned[i]
        if in_string:
            final.append(ch)
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
            i += 1
            continue
        if ch == '"':
            in_string = True
            final.append(ch)
            i += 1
            continue
        if ch == ",":
            j = i + 1
            while j < m and cleaned[j] in " \t\r\n":
                j += 1
            if j < m and cleaned[j] in "}]":
                i += 1
                continue
        final.append(ch)
        i += 1
    return "".join(final)


def _extract_routes(data: dict) -> list[str]:
    routes: list[str] = []
    raw_items: list[object] = []
    if "route" in data:
        raw_items.append(data["route"])
    if isinstance(data.get("routes"), list):
        raw_items.extend(data["routes"])
    for item in raw_items:
        if isinstance(item, str) and item.strip():
            routes.append(item.strip())
        elif isinstance(item, dict):
            pattern = item.get("pattern")
            if isinstance(pattern, str) and pattern.strip():
                routes.append(pattern.strip())
    return routes


def missing_databases(data):
    """Production D1 bindings need a database ID. A preview ID won't work here."""
    rows = data.get("d1_databases", [])
    if not isinstance(rows, list):
        return ["D1"]
    missing = []
    for row in rows:
        row = row if isinstance(row, dict) else {}
        value = row.get("database_id")
        if (not isinstance(value, str) or not re.fullmatch(
                r"[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}|[0-9a-fA-F]{32}", value)
                or not value.strip("0-")):
            binding = row.get("binding")
            missing.append(binding if isinstance(binding, str) and re.fullmatch(r"\w{1,64}", binding) else "D1")
    return missing


def decode_wrangler(path: Path, text: str) -> dict:
    try:
        data = tomllib.loads(text) if path.suffix == ".toml" else json.loads(strip_jsonc(text))
    except (ValueError, RecursionError):
        return {}
    return data if isinstance(data, dict) else {}


def parse_wrangler(path: Path) -> dict | None:
    try:
        stat = path.stat()
        data = decode_wrangler(path, path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    name = data.get("name")
    if not isinstance(name, str) or not name.strip():
        return None
    workers_dev = data.get("workers_dev")
    preview_urls = data.get("preview_urls")
    return {
        "name": name.strip(),
        "accountId": data["account_id"].strip() if isinstance(data.get("account_id"), str) else "",
        "routes": _extract_routes(data),
        "workersDev": True if workers_dev is None else bool(workers_dev),
        "previewUrls": bool(preview_urls),
        "buildCommand": bool(isinstance(data.get("build"), dict) and data["build"].get("command")),
        "missingDatabases": missing_databases(data),
        "path": str(path),
        "mtime": int(stat.st_mtime),
    }


def find_wrangler(repo: str | Path) -> dict | None:
    root = Path(repo)
    for filename in WRANGLER_FILES:
        candidate = root / filename
        if candidate.is_file():
            parsed = parse_wrangler(candidate)
            if parsed:
                return parsed
    nested: list[dict] = []
    try:
        children = sorted(root.iterdir(), key=lambda p: p.name)
    except OSError:
        return None
    for child in children:
        if (not child.is_dir() or child.is_symlink()
                or child.name.startswith(".")
                or child.name in SKIP_SUBDIRS
                or child.name.endswith("-worktrees")):
            continue
        for filename in WRANGLER_FILES:
            candidate = child / filename
            if candidate.is_file():
                parsed = parse_wrangler(candidate)
                if parsed:
                    nested.append(parsed)
                break
        if len(nested) > 1:
            return None
    return nested[0] if len(nested) == 1 else None


def api_json(url: str, token, opener=None, timeout: int = REQUEST_TIMEOUT, payload: dict | None = None):
    """One answer as JSON; with a payload it is a POST. ``token`` may be a
    function, asked before each request, so a long wait outlives one token."""
    open_fn = opener or urllib.request.urlopen
    headers = {
        "Authorization": f"Bearer {token() if callable(token) else token}",
        "Accept": "application/json",
        "User-Agent": "orc",
    }
    if payload is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(
        url, headers=headers, data=None if payload is None else json.dumps(payload).encode("utf-8"),
    )
    try:
        with open_fn(req, timeout=timeout) as response:
            body = response.read(MAX_RESPONSE_BYTES)
    except urllib.error.HTTPError as err:
        with err:
            raise ApiError(f"HTTP {err.code} from {urllib.parse.urlsplit(url).netloc}", status=err.code) from None
    except (urllib.error.URLError, OSError) as err:
        raise ApiError(f"Request failed for {urllib.parse.urlsplit(url).netloc}: {err}") from err
    try:
        return json.loads(body.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as err:
        raise ApiError(f"Invalid JSON from {urllib.parse.urlsplit(url).netloc}") from err


def cached_get(cache_key: tuple, ttl: float, loader, clock=time.monotonic):
    with _LOCK:
        entry = _ACCOUNT_CACHE.get(cache_key)
        if entry is not None and clock() - entry[0] < ttl:
            return entry[1]
        key_lock = _KEY_LOCKS.setdefault(cache_key, threading.Lock())
    with key_lock:
        with _LOCK:
            entry = _ACCOUNT_CACHE.get(cache_key)
            if entry is not None and clock() - entry[0] < ttl:
                return entry[1]
        value = loader()
        with _LOCK:
            now = clock()
            # A sign-in's token changes every hour or so; its old answers go.
            for key in [key for key, (at, _value) in _ACCOUNT_CACHE.items() if now - at >= CACHE_TTL_SECONDS]:
                del _ACCOUNT_CACHE[key]
            _ACCOUNT_CACHE[cache_key] = (now, value)
        return value


def cloudflare_account_id(
    token: str,
    configured_id: str | None = None,
    opener=None,
    clock=time.monotonic,
) -> str | None:
    if isinstance(configured_id, str) and configured_id.strip():
        return configured_id.strip()
    key = ("cf-account-id", token_hash(token))

    def load():
        data = api_json(f"{CF_API}/accounts?per_page=10", token, opener=opener)
        accounts = data.get("result") if isinstance(data, dict) else None
        if not isinstance(accounts, list) or not accounts:
            return None
        ids = [a.get("id") for a in accounts if isinstance(a, dict) and isinstance(a.get("id"), str) and a.get("id")]
        if not ids:
            return None
        if len(ids) == 1:
            return ids[0]
        for aid in ids[:5]:
            try:
                scripts = api_json(f"{CF_API}/accounts/{urllib.parse.quote(aid, safe='')}/workers/scripts",
                                    token, opener=opener)
                res = scripts.get("result") if isinstance(scripts, dict) else None
                if isinstance(res, list) and res:
                    return aid
            except ApiError:
                continue
        return ids[0]

    return cached_get(key, ACCOUNT_CACHE_SECONDS, load, clock=clock)


def cloudflare_account_state(
    token: str,
    account_id: str,
    opener=None,
    clock=time.monotonic,
) -> dict:
    key = ("cf-state", token_hash(token), account_id)

    def load():
        quoted_acc = urllib.parse.quote(account_id, safe="")
        scripts_data = api_json(f"{CF_API}/accounts/{quoted_acc}/workers/scripts", token, opener=opener)
        scripts = scripts_data.get("result") if isinstance(scripts_data, dict) and isinstance(scripts_data.get("result"), list) else []
        try:
            domains_data = api_json(f"{CF_API}/accounts/{quoted_acc}/workers/domains", token, opener=opener)
            domains = domains_data.get("result") if isinstance(domains_data, dict) and isinstance(domains_data.get("result"), list) else []
        except ApiError as err:
            if err.status in (403, 404):
                domains = []
            else:
                raise
        try:
            sub_data = api_json(f"{CF_API}/accounts/{quoted_acc}/workers/subdomain", token, opener=opener)
            sub_res = sub_data.get("result") if isinstance(sub_data, dict) else None
            subdomain = sub_res.get("subdomain") if isinstance(sub_res, dict) and isinstance(sub_res.get("subdomain"), str) else None
        except ApiError as err:
            if err.status in (403, 404):
                subdomain = None
            else:
                raise
        return {"scripts": scripts, "domains": domains, "subdomain": subdomain}

    return cached_get(key, ACCOUNT_CACHE_SECONDS, load, clock=clock)


def cloudflare_worker_triggers(
    token: str,
    account_id: str,
    script_id: str,
    opener=None,
    strict: bool = False,
) -> list[dict]:
    """A Worker's Git build triggers. ``strict`` raises when the token may not
    read them, rather than reading as a Worker nothing builds."""
    quoted_acc = urllib.parse.quote(account_id, safe="")
    quoted_script = urllib.parse.quote(script_id, safe="")
    try:
        data = api_json(f"{CF_API}/accounts/{quoted_acc}/builds/workers/{quoted_script}/triggers",
                         token, opener=opener)
    except ApiError as err:
        if err.status in ((400, 404) if strict else (400, 403, 404)):
            return []
        raise
    res = data.get("result") if isinstance(data, dict) else None
    return res if isinstance(res, list) else []


def cloudflare_worker_triggers_cached(
    token: str,
    account_id: str,
    script_id: str,
    opener=None,
    clock=time.monotonic,
    strict: bool = False,
) -> list[dict]:
    key = ("cf-triggers-script", token_hash(token), account_id, script_id, strict)
    return cached_get(
        key,
        ACCOUNT_CACHE_SECONDS,
        lambda: cloudflare_worker_triggers(token, account_id, script_id, opener=opener, strict=strict),
        clock=clock,
    )


def cloudflare_trigger_index(
    token: str,
    account_id: str,
    scripts: list[dict],
    opener=None,
    clock=time.monotonic,
    strict: bool = False,
) -> dict:
    key = ("cf-trigger-index", token_hash(token), account_id, strict)

    def load():
        items: list[tuple[dict, str]] = []
        seen_sids: set[str] = set()
        for script in scripts:
            if not isinstance(script, dict):
                continue
            sid = script.get("tag") or script.get("id") or script.get("name")
            if not isinstance(sid, str) or not sid or sid in seen_sids:
                continue
            seen_sids.add(sid)
            items.append((script, sid))
            if len(items) >= 50:
                break

        def fetch_one(item: tuple[dict, str]) -> tuple[dict, str, list[dict]]:
            script, sid = item
            return script, sid, cloudflare_worker_triggers_cached(
                token, account_id, sid, opener=opener, clock=clock, strict=strict,
            )

        if len(items) > 4:
            with ThreadPoolExecutor(max_workers=4) as pool:
                fetched = list(pool.map(fetch_one, items))
        else:
            fetched = [fetch_one(item) for item in items]

        by_script: dict[str, list[dict]] = {}
        by_slug: dict[str, tuple[dict, list[dict]]] = {}
        for script, sid, found in fetched:
            by_script[sid] = found
            for tr in found:
                if not enabled_trigger(tr):
                    continue
                slug_str = trigger_repo_slug(tr)
                if slug_str and slug_str.lower() not in by_slug:
                    by_slug[slug_str.lower()] = (script, found)
        return {"byScript": by_script, "bySlug": by_slug}

    return cached_get(key, ACCOUNT_CACHE_SECONDS, load, clock=clock)


def _route_url(routes: list[str]) -> str | None:
    for pattern in routes:
        if not isinstance(pattern, str):
            continue
        cleaned = pattern.strip()
        if not cleaned:
            continue
        if "://" in cleaned:
            cleaned = cleaned.split("://", 1)[1]
        host = cleaned.split("/", 1)[0].strip().lower()
        if not host or "*" in host or "." not in host:
            continue
        return f"https://{host}"
    return None


def trigger_repo_slug(trigger: dict) -> str | None:
    conn = trigger.get("repo_connection")
    if not isinstance(conn, dict):
        return None
    owner = conn.get("provider_account_name") or conn.get("owner")
    repo = conn.get("repo_name") or conn.get("repo")
    if isinstance(repo, str) and "/" in repo:
        return repo.strip()
    if isinstance(owner, str) and isinstance(repo, str) and owner.strip() and repo.strip():
        return f"{owner.strip()}/{repo.strip()}"
    return None


def enabled_trigger(trigger) -> bool:
    return isinstance(trigger, dict) and trigger.get("disabled") is not True and not trigger.get("deleted_on")


def cloudflare_branch_rules(triggers: list[dict], slug: str | None) -> list[dict]:
    if not slug:
        return []
    expected = slug.casefold()
    rules = []
    for trigger in triggers:
        if not enabled_trigger(trigger) or (trigger_repo_slug(trigger) or "").casefold() != expected:
            continue
        includes = trigger.get("branch_includes")
        rules.append({
            "include": ["*"] if includes in (None, []) else includes,
            "exclude": trigger.get("branch_excludes", []),
        })
    return deploy_branches.normalize_rules(rules)


def cloudflare_build_project(record: dict) -> dict | None:
    project = record.get("cloudflare")
    slug = record.get("slug")
    if not isinstance(project, dict) or not isinstance(slug, str) or not slug:
        return None
    build_repo = project.get("buildRepo")
    if (project.get("autoBuild") is True and isinstance(build_repo, str)
            and build_repo.casefold() == slug.casefold()):
        return project
    return None


def discover_cloudflare(
    slug: str | None,
    wrangler_info: dict | None,
    token: str,
    configured_account_id: str | None,
    opener,
    clock,
    strict: bool = False,
) -> dict | None:
    account_id = cloudflare_account_id(token, configured_account_id, opener=opener, clock=clock)
    if not account_id:
        return None
    state = cloudflare_account_state(token, account_id, opener=opener, clock=clock)
    scripts = state["scripts"]
    matched = None
    triggers: list[dict] = []

    if wrangler_info and wrangler_info.get("name"):
        target_name = wrangler_info["name"]
        matched = next(
            (s for s in scripts if isinstance(s, dict) and (s.get("id") == target_name or s.get("name") == target_name)),
            None,
        )
    if matched is None and slug:
        index = cloudflare_trigger_index(token, account_id, scripts, opener=opener, clock=clock, strict=strict)
        found = index["bySlug"].get(slug.lower())
        if found is not None:
            matched, triggers = found
    if matched is None:
        return None

    script_name = str(matched.get("id") or matched.get("name"))
    script_id = str(matched.get("tag") or script_name)
    if not triggers:
        triggers = cloudflare_worker_triggers_cached(token, account_id, script_id, opener=opener, clock=clock,
                                                     strict=strict)

    rules = cloudflare_branch_rules(triggers, slug)
    auto_build = bool(rules)
    prod_branch = next((rule["include"][0] for rule in rules
                        if len(rule["include"]) == 1 and not rule["exclude"]
                        and "*" not in rule["include"][0]), None)

    domains = state["domains"]
    custom_domain = next(
        (d.get("hostname") for d in domains
         if isinstance(d, dict) and d.get("service") == script_name and isinstance(d.get("hostname"), str) and d.get("hostname").strip()),
        None,
    )
    subdomain = state["subdomain"]
    workers_dev_allowed = True if not wrangler_info else wrangler_info.get("workersDev", True)
    live_url = None
    if custom_domain:
        live_url = f"https://{custom_domain.strip().lower()}"
    elif wrangler_info:
        live_url = _route_url(wrangler_info.get("routes", []))
    if not live_url and subdomain and workers_dev_allowed:
        live_url = f"https://{script_name}.{subdomain}.workers.dev"

    return {
        "accountId": account_id,
        "scriptName": script_name,
        "scriptId": script_id,
        "subdomain": subdomain,
        "liveUrl": live_url,
        "autoBuild": auto_build,
        "buildRepo": slug if auto_build else None,
        "branchRules": rules,
        "productionBranch": prod_branch,
        "previewUrls": bool(wrangler_info and wrangler_info.get("previewUrls")),
    }


def configured_repos(config_dir: str | Path) -> list[str]:
    cfg = Path(config_dir) / "config.json"
    try:
        data = json.loads(cfg.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    repos = data.get("repos") if isinstance(data, dict) else None
    if not isinstance(repos, dict):
        return []
    out: list[str] = []
    seen: set[str] = set()
    for raw_path in repos:
        if not isinstance(raw_path, str) or not raw_path.strip():
            continue
        resolved = os.path.realpath(os.path.expanduser(raw_path))
        if resolved in seen or not os.path.isdir(resolved):
            continue
        seen.add(resolved)
        out.append(resolved)
    return out


def match_sha(candidate: object, target: str) -> bool:
    if not isinstance(candidate, str) or not candidate.strip():
        return False
    c = candidate.strip().lower()
    t = target.strip().lower()
    return c == t or c.startswith(t) or t.startswith(c)


SHA_RE = re.compile(r"[0-9a-fA-F]{7,64}")


def normalize_url(value: str | None) -> str | None:
    if not isinstance(value, str) or not value.strip():
        return None
    raw = value.strip()
    if raw.startswith(("https://", "http://")):
        return raw
    if "://" in raw or "/" in raw:
        return None
    return f"https://{raw}"


def cloudflare_builds_url(account_id: str | None, script_name: str | None, build_id: str | None = None) -> str | None:
    """Return the Cloudflare dashboard Builds URL for a Worker or a specific build."""
    if not isinstance(account_id, str) or not account_id.strip():
        return None
    if not isinstance(script_name, str) or not script_name.strip():
        return None
    quoted_acc = urllib.parse.quote(account_id.strip(), safe="")
    quoted_name = urllib.parse.quote(script_name.strip(), safe="")
    base = f"{_dashboard_url(quoted_acc, quoted_name)}/builds"
    if isinstance(build_id, str) and build_id.strip():
        return f"{base}/{urllib.parse.quote(build_id.strip(), safe='')}"
    return base


def cloudflare_deployments_url(account_id: str, script_name: str) -> str:
    return f"{_dashboard_url(urllib.parse.quote(account_id, safe=''), urllib.parse.quote(script_name, safe=''))}/deployments"


def _dashboard_url(quoted_account: str, quoted_name: str) -> str:
    return f"https://dash.cloudflare.com/{quoted_account}/workers/services/view/{quoted_name}/production"


def build_identity(build: dict) -> str | None:
    found = build.get("build_uuid") or build.get("id")
    return found if isinstance(found, str) and found else None


def start_cloudflare_build(project: dict, slug: str, branch: str, sha: str, token, opener=None) -> None:
    """Ask Cloudflare to build ``sha`` of ``branch`` with the site's own trigger for it."""
    account = project["accountId"]
    script = project.get("scriptId") or project["scriptName"]
    trigger = next((item for item in cloudflare_worker_triggers(token, account, script, opener=opener, strict=True)
                    if deploy_branches.matches(cloudflare_branch_rules([item], slug), branch)), None)
    identity = (trigger or {}).get("trigger_uuid") or (trigger or {}).get("id")
    if not identity:
        raise ApiError(f"Cloudflare does not build {branch} for {project['scriptName']}")
    api_json(f"{CF_API}/accounts/{urllib.parse.quote(account, safe='')}/builds/triggers/"
             f"{urllib.parse.quote(str(identity), safe='')}/builds",
             token, opener=opener, payload={"branch": branch, "commit_hash": sha})


def cloudflare_builds(account_id: str, script_id: str, token: str, opener, *, strict: bool = False) -> list[dict]:
    """A site's newest builds. ``strict`` raises when Cloudflare refuses the read."""
    quoted_acc = urllib.parse.quote(account_id, safe="")
    quoted_script = urllib.parse.quote(script_id, safe="")
    try:
        data = api_json(
            f"{CF_API}/accounts/{quoted_acc}/builds/workers/{quoted_script}/builds?per_page=20",
            token,
            opener=opener,
        )
    except ApiError as err:
        if err.status in (400, 404) or (err.status == 403 and not strict):
            return []
        raise
    res = data.get("result") if isinstance(data, dict) else None
    return res if isinstance(res, list) else []


def cloudflare_versions(account_id: str, script_name: str, token: str, opener) -> list[dict]:
    quoted_acc = urllib.parse.quote(account_id, safe="")
    quoted_name = urllib.parse.quote(script_name, safe="")
    try:
        data = api_json(
            f"{CF_API}/accounts/{quoted_acc}/workers/scripts/{quoted_name}/versions?per_page=20",
            token,
            opener=opener,
        )
    except ApiError as err:
        if err.status in (400, 403, 404):
            return []
        raise
    res = data.get("result") if isinstance(data, dict) else None
    if isinstance(res, dict) and isinstance(res.get("items"), list):
        return res["items"]
    return res if isinstance(res, list) else []


def cloudflare_deployments(project: dict, token: str, opener=urllib.request.urlopen) -> list[dict]:
    account_id = project.get("accountId")
    script_id = project.get("scriptId")
    script_name = project.get("scriptName")
    if not isinstance(account_id, str) or not account_id or not isinstance(script_name, str) or not script_name:
        return []
    builds = cloudflare_builds(account_id, str(script_id or script_name), token, opener)
    if not builds:
        return []
    subdomain = project.get("subdomain")
    live_url = normalize_url(project.get("liveUrl"))
    prod_branch = project.get("productionBranch") or "main"
    version_preview_by_id: dict[str, str] = {}
    if subdomain and project.get("previewUrls"):
        for ver in cloudflare_versions(account_id, script_name, token, opener):
            vid = ver.get("id") if isinstance(ver, dict) else None
            if isinstance(vid, str) and len(vid) >= 8:
                version_preview_by_id[vid] = f"https://{vid[:8]}-{script_name}.{subdomain}.workers.dev"

    rows: list[dict] = []
    for build in builds:
        if not isinstance(build, dict):
            continue
        if build.get("status") != "stopped" or build.get("build_outcome") != "success":
            continue
        meta = build.get("build_trigger_metadata") if isinstance(build.get("build_trigger_metadata"), dict) else {}
        sha = meta.get("commit_hash") or build.get("commit_hash")
        if not isinstance(sha, str) or not SHA_RE.fullmatch(sha.strip()):
            continue
        sha = sha.strip()
        branch = meta.get("branch") or build.get("branch")
        branch = branch.strip() if isinstance(branch, str) and branch.strip() else None
        is_prod = (meta.get("is_production") is True) or (branch is not None and branch == prod_branch)
        if is_prod:
            if not live_url:
                continue
            rows.append({
                "commit": sha,
                "url": live_url,
                "label": "Cloudflare Workers",
                "production": True,
                "ref": branch,
                "verified": True,
            })
        else:
            ver_id = build.get("worker_version_id") or build.get("version_id")
            preview_url = (
                normalize_url(build.get("preview_url"))
                or normalize_url(meta.get("preview_url"))
                or (version_preview_by_id.get(str(ver_id)) if ver_id else None)
            )
            if not preview_url:
                continue
            rows.append({
                "commit": sha,
                "url": preview_url,
                "label": "Cloudflare Preview",
                "production": False,
                "ref": branch or sha,
                "verified": True,
            })
    return rows


CF_LOG_TAIL_LINES = 60
CF_LOG_MAX_PAGES = 25


def _extract_cf_log_line(entry: object) -> str | None:
    if isinstance(entry, (list, tuple)) and len(entry) >= 2 and isinstance(entry[1], str):
        return entry[1].rstrip("\r\n")
    if isinstance(entry, str):
        return entry.rstrip("\r\n")
    if isinstance(entry, dict):
        for key in ("line", "message", "text"):
            val = entry.get(key)
            if isinstance(val, str):
                return val.rstrip("\r\n")
    return None


def fetch_cloudflare_build_logs(
    account_id: str,
    build_id: str,
    token: str,
    *,
    tail_lines: int = CF_LOG_TAIL_LINES,
    max_pages: int = CF_LOG_MAX_PAGES,
    opener=urllib.request.urlopen,
) -> list[str]:
    """Fetch the trailing log lines for a Cloudflare Workers CI build."""
    quoted_acc = urllib.parse.quote(account_id, safe="")
    quoted_build = urllib.parse.quote(build_id, safe="")
    base_url = f"{CF_API}/accounts/{quoted_acc}/builds/builds/{quoted_build}/logs"
    tail: deque[str] = deque(maxlen=max(1, tail_lines))
    cursor: str | None = None
    seen_cursors: set[str] = set()

    for _ in range(max_pages):
        url = f"{base_url}?{urllib.parse.urlencode({'cursor': cursor})}" if cursor else base_url
        data = api_json(url, token, opener=opener)
        if not isinstance(data, dict):
            break
        if "result" in data:
            result = data["result"]
            if not isinstance(result, dict):
                break
        else:
            result = data
        raw_lines = result.get("lines")
        if isinstance(raw_lines, list):
            for entry in raw_lines:
                line = _extract_cf_log_line(entry)
                if line is not None:
                    tail.append(line)
        next_cursor = result.get("cursor")
        if not isinstance(next_cursor, str) or not next_cursor or next_cursor in seen_cursors:
            break
        seen_cursors.add(next_cursor)
        cursor = next_cursor
    return list(tail)


def _print_cloudflare_build_logs(
    account_id: str,
    build_id: str,
    token: str,
    *,
    opener=urllib.request.urlopen,
    stream=None,
    tail_lines: int = CF_LOG_TAIL_LINES,
) -> None:
    out_stream = stream or sys.stdout
    if not isinstance(build_id, str) or not build_id or build_id == "unknown":
        return
    try:
        lines = fetch_cloudflare_build_logs(
            account_id,
            build_id,
            token,
            tail_lines=tail_lines,
            opener=opener,
        )
    except ApiError as err:
        print(f"Could not fetch Cloudflare build logs: {err}", file=out_stream, flush=True)
        return
    if not lines:
        return
    print(f"Cloudflare build log (last {len(lines)} lines):", file=out_stream, flush=True)
    for line in lines:
        print(line, file=out_stream, flush=True)


def wait_cloudflare(
    project: dict,
    sha: str,
    token,
    *,
    branch: str | None = None,
    skip=frozenset(),
    poll: float = 5.0,
    timeout: float = 900.0,
    opener=urllib.request.urlopen,
    sleep=time.sleep,
    clock=time.monotonic,
    out=None,
) -> int:
    """Follow the build of one commit to its end: 0 once it is live. Builds in
    ``skip`` are earlier attempts that a new one replaces."""
    stream = out or sys.stdout
    account_id = project.get("accountId")
    script_id = project.get("scriptId") or project.get("scriptName")
    script_name = project.get("scriptName") or script_id
    if not isinstance(account_id, str) or not account_id or not isinstance(script_id, str) or not script_id:
        print("Cloudflare Worker metadata missing.", file=stream, flush=True)
        return 1
    short = sha[:7]
    print(f"Waiting for Cloudflare Workers {branch or 'production'} {short} ({script_name})", file=stream, flush=True)
    deadline = clock() + timeout
    last_state = None
    quoted_acc = urllib.parse.quote(account_id, safe="")
    quoted_script = urllib.parse.quote(str(script_id), safe="")
    url = f"{CF_API}/accounts/{quoted_acc}/builds/workers/{quoted_script}/builds?per_page=10"

    while True:
        try:
            data = api_json(url, token, opener=opener)
        except ApiError as err:
            print(f"Cloudflare API error: {err}", file=stream, flush=True)
            if clock() >= deadline:
                return 1
            sleep(poll)
            continue

        builds = data.get("result") if isinstance(data, dict) else None
        match = None
        if isinstance(builds, list):
            for build in builds:
                if not isinstance(build, dict) or build_identity(build) in skip:
                    continue
                meta = build.get("build_trigger_metadata") if isinstance(build.get("build_trigger_metadata"), dict) else {}
                ref = meta.get("branch") or build.get("branch")
                if branch and ref and branch != ref:
                    continue
                if match_sha(meta.get("commit_hash") or build.get("commit_hash"), sha):
                    match = build
                    break

        if match is not None:
            build_id = build_identity(match) or "unknown"
            status = str(match.get("status") or "unknown").lower()
            outcome = str(match.get("build_outcome") or "").lower()
            state_key = (status, outcome)
            if state_key != last_state:
                label = f"{status} ({outcome})" if outcome else status
                print(f"Cloudflare build {build_id}: {label}", file=stream, flush=True)
                last_state = state_key
            if status == "stopped":
                if outcome == "success":
                    live_url = project.get("liveUrl")
                    if live_url and not live_check.check_live_url(
                        "Cloudflare build succeeded", live_url, opener=opener, sleep=sleep, clock=clock, stream=stream,
                    ):
                        return 1
                    print(f"Live {live_url or script_name} ({short})", file=stream, flush=True)
                    return 0
                print(f"Cloudflare build {build_id} ended with outcome: {outcome or 'failed'}", file=stream, flush=True)
                _print_cloudflare_build_logs(
                    account_id,
                    str(build_id),
                    token,
                    opener=opener,
                    stream=stream,
                )
                return 1

        if clock() >= deadline:
            print(f"Timed out waiting for Cloudflare Workers production {short}", file=stream, flush=True)
            return 1
        sleep(poll)


def build_progress(project: dict, row: dict, old: dict, token: str, opener=urllib.request.urlopen) -> dict:
    """How the one build a watch (ui/build_progress.py) follows is doing; {} until there is one."""
    account = project["accountId"]
    script = project.get("scriptId") or project["scriptName"]
    triggers = cloudflare_worker_triggers_cached(token, account, script, opener=opener)
    rules = cloudflare_branch_rules(triggers, row["slug"])
    if not rules or not (old.get("explicit") or deploy_branches.matches(rules, row["branch"])):
        return {}
    for item in cloudflare_builds(account, script, token, opener):
        meta = item.get("build_trigger_metadata") or {}
        identity = item.get("build_uuid")
        if (not identity or meta.get("commit_hash") != row["sha"] or meta.get("branch") != row["branch"]
                or old.get("providerId", identity) != identity):
            continue
        state = {"queued": "queued", "initializing": "building", "running": "building"}.get(item.get("status"))
        if item.get("status") == "stopped":
            state = {"success": "success", "canceled": "canceled", "cancelled": "canceled"}.get(
                item.get("build_outcome"), "failed")
        if state:
            try:
                lines = fetch_cloudflare_build_logs(account, identity, token, tail_lines=2, max_pages=5, opener=opener)
            except ApiError:
                lines = old.get("lines", [])
            script_name = project.get("scriptName")
            result = {"state": state, "providerId": identity, "project": script_name,
                      "lines": [line[:500] for line in lines]}
            details = cloudflare_builds_url(account, script_name, identity)
            if details:
                result["details"] = details
            return result
    return {}
