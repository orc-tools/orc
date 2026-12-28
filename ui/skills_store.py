"""Canonical store, cross-harness discovery, drift repair and upstream updates for Skills."""
from __future__ import annotations

import contextlib
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
import fcntl
import functools
import hashlib
import io
import ipaddress
import json
import os
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath
import re
import secrets
import shlex
import shutil
import socket
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

_UI_DIR = Path(__file__).resolve().parents[2] / "ui"
if _UI_DIR.is_dir() and str(_UI_DIR) not in sys.path:
    sys.path.insert(0, str(_UI_DIR))

try:
    import agent_accounts
    import claude_accounts
    import codex_accounts
    ACCOUNT_NAMES_FILE = agent_accounts.NAMES_FILE
    available_claude_accounts = claude_accounts.available
    available_codex_accounts = codex_accounts.available
    default_account_label = agent_accounts.label
except ImportError:
    ACCOUNT_NAMES_FILE = "agent-account-names.json"
    _NUMBER_WORDS = {
        "two": 2, "three": 3, "four": 4, "five": 5,
        "six": 6, "seven": 7, "eight": 8, "nine": 9,
    }

    def available_claude_accounts(home=None):
        root = Path(home) if home else Path.home()
        try:
            extra = sorted(
                entry.name for entry in root.glob(".claude-*")
                if (entry / ".claude.json").is_file()
                and not (entry / ".orc-forgotten").exists()
                and not (entry / ".orc-removed").exists()
            )
        except OSError:
            extra = []
        return [".claude", *extra]

    def available_codex_accounts(home=None):
        root = Path(home) if home else Path.home()
        try:
            extra = sorted(
                entry.name for entry in root.glob(".codex-*")
                if entry.is_dir() and not entry.is_symlink()
                and ((entry / "auth.json").is_file() or (entry / ".orc-account").is_file())
                and not (entry / ".orc-forgotten").exists()
                and not (entry / ".orc-removed").exists()
            )
        except OSError:
            extra = []
        return [".codex", *extra]

    def default_account_label(provider, account):
        if provider == "codex":
            if not account or account == ".codex":
                return "Codex"
            suffix = account[len(".codex-"):] if account.startswith(".codex-") else account
            return "Codex %s" % _NUMBER_WORDS.get(suffix.lower(), suffix)
            return "Codex"
        if account == ".claude":
            return "Claude"
        suffix = account[len(".claude-"):]
        return f"Claude {_NUMBER_WORDS.get(suffix.lower(), suffix)}"

REMOVAL_TOKEN_RE = re.compile(r"\d{8}T\d{6}Z-[a-z0-9._-]+-removed-[0-9a-f]{8}")
TIDY_TOKEN_RE = re.compile(r"\d{8}T\d{6}Z-tidy-[0-9a-f]{8}")
TIDY_KINDS = ("keep-newest", "remove-duplicate", "link", "update")
ANSWERS = ("copy", "update", "keep")
SLUG_RE = re.compile(r"[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?\Z")
SHORTHAND_RE = re.compile(r"([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+)(?:/([A-Za-z0-9_./-]+))?(?:@([A-Za-z0-9_.-]+))?\Z")
SCP_GIT_RE = re.compile(r"[\w.-]+@[\w.-]+:[\w./-]+\Z")

SKILL_MD_MAX_BYTES = 256 * 1024
SKILL_FILE_MAX_BYTES = 2 * 1024 * 1024
SKILL_TOTAL_MAX_BYTES = 8 * 1024 * 1024
SKILL_MAX_FILES = 200
GIT_TIMEOUT_SECONDS = 30
HTTP_TIMEOUT_SECONDS = 15
UPDATE_PROBES_AT_ONCE = 6

INTERVAL_SECONDS = {
    "6h": 6 * 3600,
    "daily": 24 * 3600,
    "weekly": 7 * 24 * 3600,
    "manual": None,
}

IGNORED_NAMES = frozenset({".DS_Store", "__pycache__", ".git", ".svn", ".hg"})


class SkillsError(ValueError):
    def __init__(self, message: str, status: int = 400, code: str = "invalid_request", **extra):
        super().__init__(message)
        self.status = status
        self.code = code
        self.extra = extra

    def payload(self) -> dict:
        return {"error": str(self), "code": self.code, **self.extra}


def invalid(message: str, **extra) -> SkillsError:
    return SkillsError(message, 400, "invalid_request", **extra)


def not_found(message: str) -> SkillsError:
    return SkillsError(message, 404, "not_found")


def conflict(message: str, **extra) -> SkillsError:
    return SkillsError(message, 409, "conflict", **extra)


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def parse_iso(value: str | None) -> float | None:
    if not isinstance(value, str) or not value.strip():
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None


def slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9._-]+", "-", (value or "").strip().lower()).strip("._-")
    cleaned = re.sub(r"-{2,}", "-", cleaned)[:64].strip("._-")
    if not cleaned or not SLUG_RE.fullmatch(cleaned):
        raise invalid("Name the skill with letters or numbers.")
    return cleaned


def validate_slug(value: str) -> str:
    if not isinstance(value, str) or not SLUG_RE.fullmatch(value) or ".." in value:
        raise invalid("Invalid skill id.")
    return value


def safe_rel_path(value: str) -> PurePosixPath:
    if not isinstance(value, str) or not value.strip() or "\\" in value or "\x00" in value:
        raise invalid("Use a relative file path inside the skill.")
    rel = PurePosixPath(value.strip().strip("/"))
    if rel.is_absolute() or not rel.parts or any(part in ("", ".", "..") for part in rel.parts):
        raise invalid("File path cannot escape the skill folder.")
    if any(part in IGNORED_NAMES for part in rel.parts):
        raise invalid("Hidden VCS and cache files are not part of a skill.")
    return rel


def parse_frontmatter(text: str) -> tuple[dict[str, str], str]:
    match = re.match(r"\A---\r?\n(.*?)\r?\n---(?:\r?\n|$)", text or "", re.S)
    if not match:
        return {}, text or ""
    fields: dict[str, str] = {}
    body = (text or "")[match.end():]
    key = None
    block_mode = None
    block_lines: list[str] = []

    def flush():
        nonlocal key, block_mode, block_lines
        if key and block_mode:
            joiner = "\n" if block_mode.startswith("|") else " "
            fields[key] = joiner.join(block_lines).strip()
        key = None
        block_mode = None
        block_lines = []

    for line in match.group(1).splitlines():
        field = re.match(r"^([\w-]+):\s*(.*)$", line)
        if field and not line.startswith((" ", "\t")):
            flush()
            key, raw = field.groups()
            raw = raw.strip()
            if raw in (">", "|", ">-", "|-", ">+", "|+"):
                block_mode = raw
                fields[key] = ""
            else:
                fields[key] = raw.strip("\"'")
        elif key and (line.startswith((" ", "\t")) or (block_mode and not line.strip())):
            if block_mode:
                block_lines.append(line.strip() if not block_mode.startswith("|") else line.lstrip(" ")[:2000])
            else:
                fields[key] = (fields[key] + " " + line.strip()).strip()
    flush()
    return fields, body


def ensure_skill_markdown(text: str, fallback_slug: str, fallback_description: str = "") -> str:
    if len(text.encode("utf-8")) > SKILL_MD_MAX_BYTES:
        raise invalid("SKILL.md exceeds the 256 KB limit.")
    fields, body = parse_frontmatter(text)
    if fields.get("name") and fields.get("description") is not None:
        return text if text.endswith("\n") else text + "\n"
    heading_match = re.search(r"^#\s+(.+)$", body, re.M)
    name = fields.get("name") or fallback_slug
    description = fields.get("description") or fallback_description
    if not description:
        for line in body.splitlines():
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and not stripped.startswith("```"):
                description = stripped[:240]
                break
    if not description:
        description = (heading_match.group(1).strip() if heading_match else f"Instructions for {name}.")
    escaped_desc = description.replace('"', '\\"')
    if not body.strip():
        title = name.replace("-", " ").title()
        body = f"# {title}\n\nDescribe when and how agents should apply this skill.\n"
    return f'---\nname: {name}\ndescription: "{escaped_desc}"\n---\n\n{body.lstrip()}'


def atomic_write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            json.dump(data, handle, indent=2)
            handle.write("\n")
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def atomic_write_bytes(path: Path, payload: bytes, mode: int = 0o644) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(payload)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(tmp, mode)
        os.replace(tmp, path)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def atomic_symlink(target: Path | str, link_path: Path) -> None:
    link_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = link_path.parent / f".orc-skill-link-{secrets.token_hex(6)}"
    try:
        os.symlink(str(target), str(tmp))
        os.replace(str(tmp), str(link_path))
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(str(tmp))
        raise


def iter_skill_files(root: Path) -> list[tuple[str, Path, os.stat_result]]:
    root = root.resolve()
    entries: list[tuple[str, Path, os.stat_result]] = []
    if not root.is_dir():
        return entries
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        dirnames[:] = sorted(
            name for name in dirnames
            if name not in IGNORED_NAMES and not name.startswith(".") and not (Path(dirpath) / name).is_symlink()
        )
        for filename in sorted(filenames):
            if filename in IGNORED_NAMES or filename == ".DS_Store":
                continue
            full = Path(dirpath) / filename
            try:
                st = full.lstat()
            except OSError:
                continue
            if not stat.S_ISREG(st.st_mode):
                continue
            rel = full.relative_to(root).as_posix()
            entries.append((rel, full, st))
    entries.sort(key=lambda item: item[0])
    return entries


def inspect_skill_dir(path: Path) -> dict | None:
    try:
        resolved = path.resolve()
    except OSError:
        return None
    skill_md = resolved / "SKILL.md"
    if not resolved.is_dir() or not skill_md.is_file() or skill_md.is_symlink():
        return None
    hasher = hashlib.sha256()
    total_bytes = 0
    latest_mtime = 0.0
    files = []
    for rel, full, st in iter_skill_files(resolved):
        try:
            data = full.read_bytes()
        except OSError:
            continue
        exec_bit = 1 if (st.st_mode & 0o111) else 0
        hasher.update(f"{rel}\0{exec_bit}\0".encode("utf-8"))
        hasher.update(data)
        hasher.update(b"\0")
        total_bytes += len(data)
        latest_mtime = max(latest_mtime, st.st_mtime)
        files.append({"path": rel, "size": len(data), "executable": bool(exec_bit), "mtime": st.st_mtime})
    try:
        raw_md = skill_md.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    fields, _body = parse_frontmatter(raw_md)
    return {
        "digest": hasher.hexdigest(),
        "totalBytes": total_bytes,
        "fileCount": len(files),
        "files": files,
        "mtime": latest_mtime,
        "name": (fields.get("name") or path.name).strip(),
        "description": (fields.get("description") or "").strip(),
        "argumentHint": (fields.get("argument-hint") or "").strip() or None,
        "userInvocable": fields.get("user-invocable", "true").lower() != "false",
    }


def copy_skill_tree(source: Path, dest: Path) -> None:
    source = source.resolve()
    if not (source / "SKILL.md").is_file():
        raise invalid("Skill folder is missing SKILL.md.")
    entries = iter_skill_files(source)
    if len(entries) > SKILL_MAX_FILES:
        raise invalid(f"Skill has too many files ({len(entries)} > {SKILL_MAX_FILES}).")
    total = 0
    dest.mkdir(parents=True, exist_ok=True)
    for rel, full, st in entries:
        if st.st_size > SKILL_FILE_MAX_BYTES:
            raise invalid(f"{rel} exceeds the 2 MB per-file limit.")
        total += st.st_size
        if total > SKILL_TOTAL_MAX_BYTES:
            raise invalid("Skill exceeds the 8 MB package size limit.")
        target = dest / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        data = full.read_bytes()
        target.write_bytes(data)
        target.chmod(0o755 if (st.st_mode & 0o111) else 0o644)


def failure_reason(error: Exception) -> str:
    """Why a fix failed, in words for the person who asked for it."""
    if isinstance(error, OSError) and error.strerror:
        return f"{error.strerror}: {error.filename}" if error.filename else error.strerror
    return str(error)


def has_upstream(source: dict) -> bool:
    """Whether a skill's source names somewhere its updates come from."""
    return bool(source.get("gitUrl") or source.get("rawUrl") or source.get("localPath"))


def reachable(source: dict, allow_network: bool) -> bool:
    """Whether an update can be fetched: a repository or folder on this computer needs no network."""
    if allow_network:
        return True
    if source.get("gitUrl"):
        return source["gitUrl"].startswith("file://")
    return not source.get("rawUrl")


def _git_object_id(kind: bytes, body: bytes) -> bytes:
    return hashlib.sha1(b"%s %d\0" % (kind, len(body)) + body, usedforsecurity=False).digest()


def git_tree_id(files: dict[str, tuple[bytes, bool]]) -> str:
    """The id git gives a folder holding these files, each a path with its contents and executable bit."""
    root: dict = {}
    for path, (data, executable) in files.items():
        *folders, name = path.split("/")
        node = root
        for folder in folders:
            node = node.setdefault(folder, {})
        node[name] = (b"100755" if executable else b"100644", _git_object_id(b"blob", data))

    def tree(node: dict) -> bytes:
        rows = []
        for name, item in node.items():
            raw = name.encode("utf-8")
            if isinstance(item, dict):
                rows.append((raw + b"/", b"40000 " + raw + b"\0" + tree(item)))
            else:
                rows.append((raw, item[0] + b" " + raw + b"\0" + item[1]))
        return _git_object_id(b"tree", b"".join(row for _name, row in sorted(rows)))

    return tree(root).hex()


def matches_cli_hash(folder: Path, recorded) -> bool:
    """Whether a folder still holds exactly what the `skills` CLI installed.

    The CLI records git's own tree id for a repository's skill, and a sha256 over names and contents
    for a local one. Orc ends SKILL.md with a newline, so a copy that arrived without one still counts.
    """
    if not isinstance(recorded, str) or len(recorded) not in (40, 64):
        return False
    files = {rel: (full.read_bytes(), bool(st.st_mode & 0o111)) for rel, full, st in iter_skill_files(folder)}
    text, executable = files.get("SKILL.md", (b"", False))
    for body in {text, text.removesuffix(b"\n")}:
        files["SKILL.md"] = (body, executable)
        if len(recorded) == 40:
            found = git_tree_id(files)
        else:
            hasher = hashlib.sha256()
            for rel in sorted(files, key=lambda path: (path.lower(), path)):
                hasher.update(rel.encode("utf-8") + files[rel][0])
            found = hasher.hexdigest()
        if found == recorded:
            return True
    return False


def detect_local_git(path: Path) -> dict:
    """Record git remote/commit when adopting a skill that already lives in a git checkout."""
    try:
        resolved = path.resolve()
    except OSError:
        return {}
    if not shutil.which("git"):
        return {}
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(GIT_TERMINAL_PROMPT="0", GIT_CONFIG_NOSYSTEM="1")
    try:
        top = subprocess.run(
            ["git", "-C", str(resolved), "rev-parse", "--show-toplevel"],
            env=env, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        )
        if top.returncode != 0:
            return {}
        repo_root = Path(top.stdout.strip()).resolve()
        subdir = resolved.relative_to(repo_root).as_posix() if resolved != repo_root else ""
        head = subprocess.run(
            ["git", "-C", str(repo_root), "rev-parse", "HEAD"],
            env=env, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        )
        remote = subprocess.run(
            ["git", "-C", str(repo_root), "config", "--get", "remote.origin.url"],
            env=env, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        )
        branch = subprocess.run(
            ["git", "-C", str(repo_root), "symbolic-ref", "--short", "HEAD"],
            env=env, capture_output=True, text=True, timeout=5, stdin=subprocess.DEVNULL,
        )
        out: dict = {"localPath": str(resolved)}
        if head.returncode == 0 and head.stdout.strip():
            out["installedCommit"] = head.stdout.strip()
        if remote.returncode == 0 and remote.stdout.strip():
            out["gitUrl"] = remote.stdout.strip()
            out["subdir"] = subdir
            out["ref"] = branch.stdout.strip() if branch.returncode == 0 and branch.stdout.strip() else "HEAD"
        return out
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}


def parse_source_input(raw_input: str, home: Path | None = None) -> dict:
    """Parse pasted links, CLI install commands, repo shorthands, git URLs or local paths."""
    if not isinstance(raw_input, str):
        raise invalid("Paste a skill link, repository shorthand, or local path.")
    cleaned = raw_input.strip().strip("`").strip()
    if not cleaned or "\n" in cleaned or "\r" in cleaned or "\x00" in cleaned:
        raise invalid("Paste a single skill link, repository, or local folder path.")

    skill_hint = None
    # Strip common CLI wrappers people copy from skill directories (`npx skills add ...`, `git clone ...`).
    if re.match(r"^(?:npx|pnpx|bunx|yarn\s+dlx)\s+(?:-y\s+)?skills(?:@[^\s]+)?\s+(?:add|install|i)\s+", cleaned):
        try:
            tokens = shlex.split(cleaned)
        except ValueError as exc:
            raise invalid(f"Could not parse pasted command: {exc}") from exc
        idx = next((i for i, tok in enumerate(tokens) if tok in ("add", "install", "i")), -1)
        rest = tokens[idx + 1:] if idx >= 0 else []
        source_tok = None
        i = 0
        while i < len(rest):
            tok = rest[i]
            if tok in ("-s", "--skill") and i + 1 < len(rest):
                skill_hint = rest[i + 1]
                i += 2
                continue
            if tok.startswith("--skill="):
                skill_hint = tok.split("=", 1)[1]
                i += 1
                continue
            if tok.startswith("-"):
                i += 1
                continue
            if source_tok is None:
                source_tok = tok
            i += 1
        if not source_tok:
            raise invalid("Could not find a repository or URL in that command.")
        cleaned = source_tok
    elif cleaned.startswith("git clone "):
        try:
            tokens = [tok for tok in shlex.split(cleaned)[2:] if not tok.startswith("-")]
        except ValueError as exc:
            raise invalid(f"Could not parse git clone command: {exc}") from exc
        if not tokens:
            raise invalid("Could not find a Git URL in that command.")
        cleaned = tokens[0]

    cleaned = cleaned.strip("\"'")
    if not cleaned or cleaned.startswith("-"):
        raise invalid("Invalid skill link or path.")

    home_dir = (home or Path.home()).resolve()
    if cleaned.startswith("~/") or cleaned.startswith("/"):
        expanded = (home_dir / cleaned[2:]) if cleaned.startswith("~/") else Path(cleaned)
        return {"kind": "local", "input": raw_input.strip(), "localPath": str(expanded), "skillHint": skill_hint}

    if SCP_GIT_RE.fullmatch(cleaned):
        return {
            "kind": "git",
            "input": raw_input.strip(),
            "gitUrl": cleaned,
            "ref": "HEAD",
            "subdir": "",
            "skillHint": skill_hint,
        }

    parsed = urllib.parse.urlsplit(cleaned)
    if parsed.scheme:
        if parsed.username or parsed.password:
            raise invalid("Credential-bearing URLs are not accepted; use your Git credential helper.")
        if parsed.scheme == "file":
            file_path = urllib.parse.unquote(parsed.path or "")
            if not file_path.startswith("/"):
                raise invalid("file:// URLs must use an absolute path.")
            return {
                "kind": "git",
                "input": raw_input.strip(),
                "gitUrl": f"file://{file_path}",
                "ref": "HEAD",
                "subdir": "",
                "skillHint": skill_hint,
            }
        if parsed.scheme not in ("https", "ssh"):
            raise invalid("Use an https:// link, SSH Git URL, owner/repo shorthand, or local path.")
        host = (parsed.hostname or "").lower()
        path_parts = [urllib.parse.unquote(part) for part in parsed.path.split("/") if part]

        if host in ("skills.sh", "www.skills.sh") and len(path_parts) >= 2:
            owner, repo = path_parts[0], path_parts[1]
            hint = path_parts[2] if len(path_parts) >= 3 else skill_hint
            return {
                "kind": "github",
                "input": raw_input.strip(),
                "gitUrl": f"https://github.com/{owner}/{repo}.git",
                "owner": owner,
                "repo": repo,
                "ref": "HEAD",
                "subdir": "",
                "skillHint": hint,
            }

        if host == "raw.githubusercontent.com" or (
            parsed.scheme == "https"
            and host not in ("github.com", "www.github.com")
            and parsed.path.lower().endswith(".md")
        ):
            clean_url = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, parsed.query, ""))
            return {
                "kind": "url",
                "input": raw_input.strip(),
                "rawUrl": clean_url,
                "skillHint": skill_hint,
            }

        if host in ("github.com", "www.github.com") and len(path_parts) >= 2:
            owner = path_parts[0]
            repo = path_parts[1].removesuffix(".git")
            git_url = f"https://github.com/{owner}/{repo}.git"
            if len(path_parts) == 2:
                return {
                    "kind": "github",
                    "input": raw_input.strip(),
                    "gitUrl": git_url,
                    "owner": owner,
                    "repo": repo,
                    "ref": "HEAD",
                    "subdir": "",
                    "skillHint": skill_hint,
                }
            if len(path_parts) >= 4 and path_parts[2] in ("tree", "blob"):
                mode = path_parts[2]
                tail = path_parts[3:]
                return {
                    "kind": "github",
                    "input": raw_input.strip(),
                    "gitUrl": git_url,
                    "owner": owner,
                    "repo": repo,
                    "ref": tail[0],
                    "subdir": "/".join(tail[1:]),
                    "refAndPath": tail,
                    "githubMode": mode,
                    "skillHint": skill_hint,
                }

        clean_git = urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, parsed.path, "", ""))
        return {
            "kind": "git",
            "input": raw_input.strip(),
            "gitUrl": clean_git,
            "ref": "HEAD",
            "subdir": "",
            "skillHint": skill_hint,
        }

    shorthand = SHORTHAND_RE.fullmatch(cleaned)
    if shorthand:
        owner, repo, subpath, at_skill = shorthand.groups()
        repo = repo.removesuffix(".git")
        return {
            "kind": "github",
            "input": raw_input.strip(),
            "gitUrl": f"https://github.com/{owner}/{repo}.git",
            "owner": owner,
            "repo": repo,
            "ref": "HEAD",
            "subdir": (subpath or "").strip("/"),
            "skillHint": at_skill or skill_hint,
        }

    raise invalid("Paste a GitHub URL, raw SKILL.md URL, owner/repo shorthand, or local folder path.")


def _check_public_https(url: str) -> None:
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname:
        raise invalid("Direct markdown downloads must use https://.")
    host = parsed.hostname
    try:
        infos = socket.getaddrinfo(host, parsed.port or 443, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise SkillsError(f"Could not resolve {host}: {exc}", 502, "network_error") from exc
    for info in infos:
        addr = ipaddress.ip_address(info[4][0])
        if addr.is_loopback or addr.is_private or addr.is_link_local or addr.is_multicast or addr.is_reserved:
            raise invalid("Direct URL downloads cannot target private or local network addresses.")


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        _check_public_https(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def default_fetch_url(url: str) -> bytes:
    _check_public_https(url)
    req = urllib.request.Request(url, headers={"User-Agent": "orc-skills-manager/1.0"})
    opener = urllib.request.build_opener(_SafeRedirectHandler)
    try:
        with opener.open(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            if resp.url:
                _check_public_https(resp.url)
            body = resp.read(SKILL_MD_MAX_BYTES + 1)
    except SkillsError:
        raise
    except urllib.error.HTTPError as exc:
        raise SkillsError(f"Download answered HTTP {exc.code}.", 502, "upstream_error") from exc
    except (urllib.error.URLError, OSError) as exc:
        raise SkillsError(f"Could not download URL: {getattr(exc, 'reason', exc)}", 502, "network_error") from exc
    if len(body) > SKILL_MD_MAX_BYTES:
        raise invalid("Downloaded SKILL.md exceeds the 256 KB limit.")
    return body


class Store:
    def __init__(
        self,
        config_dir: Path,
        home: Path | None = None,
        *,
        read_config=None,
        fetch_url=None,
    ):
        self.config_dir = Path(config_dir).resolve()
        self.home = Path(home or Path.home()).resolve()
        self.root = self.config_dir / "skills-manager"
        self.store_dir = self.root / "store"
        self.trash_dir = self.root / ".trash"
        self.registry_path = self.root / "registry.json"
        self.lock_path = self.root / ".registry.lock"
        self._read_config = read_config
        self._fetch_url = fetch_url or default_fetch_url

    def _default_state(self, targets: list[dict] | None = None) -> dict:
        target_ids = [item["id"] for item in (targets if targets is not None else self.discover_targets())]
        return {
            "schemaVersion": 1,
            "revision": 0,
            "settings": {
                "defaultTargets": target_ids,
                "knownTargets": list(target_ids),
                "autoSyncNewAccounts": True,
                "updateCheckInterval": "daily",
                "lastUpdateCheckAt": None,
                "lastUpdateCheckError": None,
            },
            "skills": {},
            "ignored": {},
        }

    def _holds_user_skill(self, skills_dir: Path, owned_links: dict[str, dict]) -> bool:
        """True when a harness folder holds a skill the user put there (not one an Orc plugin owns)."""
        try:
            children = list(skills_dir.iterdir()) if skills_dir.is_dir() else []
        except OSError:
            return False
        for entry in children:
            if entry.name.startswith(".") or not SLUG_RE.fullmatch(entry.name):
                continue
            if entry.is_symlink() or (entry.is_dir() and (entry / "SKILL.md").is_file()):
                if not self._plugin_owner_for(entry, owned_links):
                    return True
        return False

    def _apply_first_run_harnesses(self, settings: dict, targets: list[dict]) -> None:
        """Until the harness choice is saved, care only about harnesses that already hold a skill."""
        owned_links = self._plugin_owned_links()
        holders = {t["id"] for t in targets if self._holds_user_skill(Path(t["skillsDir"]), owned_links)}
        if holders:
            settings["defaultTargets"] = [tid for tid in settings.get("defaultTargets") or [] if tid in holders]
        settings["harnessesChosen"] = True

    def _read_state_unlocked(self) -> dict:
        targets = self.discover_targets()
        if not self.registry_path.exists():
            state = self._default_state(targets)
            self._apply_first_run_harnesses(state["settings"], targets)
            return state
        try:
            data = json.loads(self.registry_path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise SkillsError(f"Skills registry is unreadable: {exc}", 503, "corrupt_registry") from exc
        if not isinstance(data, dict) or not isinstance(data.get("skills"), dict):
            raise SkillsError("Skills registry has an invalid format.", 503, "corrupt_registry")
        base = self._default_state(targets)
        settings = dict(base["settings"], **(data.get("settings") or {}))
        if settings.get("updateCheckInterval") not in INTERVAL_SECONDS:
            settings["updateCheckInterval"] = "daily"
        current_ids = [t["id"] for t in targets]
        known = list(dict.fromkeys(settings.get("knownTargets") or []))
        default_targets = [tid for tid in (settings.get("defaultTargets") or []) if isinstance(tid, str)]
        if not known and not default_targets:
            default_targets = list(current_ids)
            known = list(current_ids)
        elif settings.get("autoSyncNewAccounts", True):
            for tid in current_ids:
                if tid not in known:
                    known.append(tid)
                    if tid not in default_targets:
                        default_targets.append(tid)
        settings["knownTargets"] = known
        settings["defaultTargets"] = default_targets
        if (data.get("settings") or {}).get("harnessesChosen") is not True:
            self._apply_first_run_harnesses(settings, targets)
        raw_ignored = data.get("ignored") if isinstance(data.get("ignored"), dict) else {}
        return {
            "schemaVersion": 1,
            "revision": int(data.get("revision") or 0),
            "settings": settings,
            "skills": data["skills"],
            "ignored": {k: v for k, v in raw_ignored.items() if isinstance(k, str) and isinstance(v, str)},
        }

    @contextlib.contextmanager
    def _lock(self, expected_revision: int | None = None):
        self.root.mkdir(parents=True, exist_ok=True)
        with self.lock_path.open("a+", encoding="utf-8") as handle:
            fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
            state = self._read_state_unlocked()
            if expected_revision is not None and state["revision"] != expected_revision:
                raise conflict("Skills changed in another tab or command; reload and try again.", revision=state["revision"])
            yield state

    def _save_state_unlocked(self, state: dict) -> dict:
        state["revision"] = int(state.get("revision") or 0) + 1
        atomic_write_json(self.registry_path, state)
        return state

    def _account_names(self) -> dict[str, str]:
        try:
            data = json.loads((self.config_dir / ACCOUNT_NAMES_FILE).read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return {k: v for k, v in data.items() if isinstance(k, str) and isinstance(v, str) and v.strip()}
        except (OSError, ValueError):
            pass
        return {}

    def discover_targets(self) -> list[dict]:
        names = self._account_names()
        targets = [
            {
                "id": "carbon",
                "provider": "carbon",
                "label": "Carbon (Gemini)",
                "shortLabel": "Carbon",
                "skillsDir": str(self.home / ".gemini/config/skills"),
                "displayPath": "~/.gemini/config/skills",
                "present": (self.home / ".gemini").exists() or bool(shutil.which("agy")),
                "readsShared": False,
            },
            {
                "id": "codex",
                "provider": "codex",
                "label": names.get("codex:.codex") or "Codex",
                "shortLabel": names.get("codex:.codex") or "Codex",
                "skillsDir": str(self.home / ".codex/skills"),
                "displayPath": "~/.codex/skills",
                "present": (self.home / ".codex").exists() or bool(shutil.which("codex")),
                # Codex also reads ~/.agents/skills, so a link there covers it.
                "readsShared": True,
            },
            {
                "id": "agents",
                "provider": "agents",
                "label": "Shared (.agents)",
                "shortLabel": ".agents",
                "skillsDir": str(self.home / ".agents/skills"),
                "displayPath": "~/.agents/skills",
                "present": (self.home / ".agents").exists(),
                "readsShared": False,
            },
        ]
        for folder in available_codex_accounts(self.home):
            if folder == ".codex":
                continue
            key = f"codex:{folder}"
            default_label = default_account_label("codex", folder)
            custom = names.get(key)
            targets.append({
                "id": key,
                "provider": "codex",
                "account": folder,
                "label": custom or default_label,
                "shortLabel": custom or default_label,
                "defaultLabel": default_label,
                "skillsDir": str(self.home / folder / "skills"),
                "displayPath": f"~/{folder}/skills",
                "present": (self.home / folder).exists(),
                "readsShared": True,
            })
        claude_folders = list(available_claude_accounts(self.home))
        # Only honor CLAUDE_CONFIG_DIR when running against the real home, never an isolated fixture.
        if self.home == Path.home().resolve():
            env_claude = os.environ.get("CLAUDE_CONFIG_DIR", "").strip()
            if env_claude:
                env_path = (self.home / env_claude[2:]) if env_claude.startswith("~/") else Path(env_claude)
                try:
                    if env_path.resolve().parent == self.home and env_path.name not in claude_folders:
                        claude_folders.append(env_path.name)
                except OSError:
                    pass
        for folder in claude_folders:
            key = f"claude:{folder}"
            default_label = default_account_label("claude", folder)
            custom = names.get(key)
            targets.append({
                "id": key,
                "provider": "claude",
                "account": folder,
                "label": custom or default_label,
                "shortLabel": custom or default_label,
                "defaultLabel": default_label,
                "skillsDir": str(self.home / folder / "skills"),
                "displayPath": f"~/{folder}/skills",
                "present": (self.home / folder).exists() or (folder == ".claude" and (self.home / ".claude.json").exists()),
                "readsShared": False,
            })
        deduped: list[dict] = []
        seen_dirs: set[str] = set()
        for item in targets:
            try:
                key_dir = str(Path(item["skillsDir"]).resolve())
            except OSError:
                key_dir = item["skillsDir"]
            if key_dir in seen_dirs:
                continue
            seen_dirs.add(key_dir)
            deduped.append(item)
        return deduped

    def _config_dict(self) -> dict:
        if self._read_config is not None:
            try:
                cfg, _broken = self._read_config()
                if isinstance(cfg, dict):
                    return cfg
            except Exception:
                pass
        try:
            cfg = json.loads((self.config_dir / "config.json").read_text(encoding="utf-8"))
            return cfg if isinstance(cfg, dict) else {}
        except (OSError, ValueError):
            return {}

    def discover_projects(self) -> list[dict]:
        repos = self._config_dict().get("repos")
        if not isinstance(repos, dict):
            return []
        seen: set[str] = set()
        projects: list[dict] = []
        for raw_key in sorted(repos):
            if not isinstance(raw_key, str) or not raw_key.strip():
                continue
            expanded = (self.home / raw_key[2:]) if raw_key.startswith("~/") else Path(raw_key).expanduser()
            try:
                resolved = expanded.resolve()
            except OSError:
                continue
            if str(resolved) in seen or not resolved.is_dir():
                continue
            seen.add(str(resolved))
            display = f"~/{resolved.relative_to(self.home).as_posix()}" if resolved.is_relative_to(self.home) else str(resolved)
            projects.append({
                "id": display,
                "name": resolved.name,
                "repoPath": str(resolved),
                "displayPath": display,
                "agentsSkillsDir": str(resolved / ".agents/skills"),
                "claudeSkillsDir": str(resolved / ".claude/skills"),
            })
        projects.sort(key=lambda item: item["name"].lower())
        return projects

    def _plugin_owned_links(self) -> dict[str, dict]:
        """Map symlink paths owned by Orc's application plugin registry to their plugin metadata."""
        app_state_path = self.config_dir / "app-plugins.json"
        try:
            data = json.loads(app_state_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        if not isinstance(data, dict):
            return {}
        installed = data.get("installed") if isinstance(data.get("installed"), dict) else {}
        target_to_plugin: dict[str, dict] = {}
        for pid, rec in installed.items():
            if not isinstance(rec, dict):
                continue
            manifest = rec.get("manifest") if isinstance(rec.get("manifest"), dict) else {}
            pname = manifest.get("name") or pid
            for skill_rel in (manifest.get("contributes") or {}).get("skills") or []:
                skill_slug = PurePosixPath(skill_rel).name
                target_to_plugin[skill_slug] = {"id": pid, "name": pname}
        owned_map: dict[str, dict] = {}
        owned_links = data.get("ownedLinks")
        if isinstance(owned_links, dict):
            for link_str, dest_str in owned_links.items():
                slug = Path(link_str).name
                info = target_to_plugin.get(slug) or {"id": "app-plugin", "name": "Orc plugin"}
                owned_map[str(Path(link_str))] = {**info, "target": dest_str}
        return owned_map

    def _plugin_owner_for(self, link_path: Path, owned_links: dict[str, dict]) -> dict | None:
        direct = owned_links.get(str(link_path))
        if direct:
            return direct
        if link_path.is_symlink():
            try:
                raw_link = os.readlink(link_path)
                resolved_target = str((link_path.parent / raw_link).resolve())
            except OSError:
                resolved_target = ""
            if resolved_target and "/app-plugins/" in resolved_target.replace("\\", "/"):
                parts = PurePosixPath(resolved_target).parts
                idx = parts.index("app-plugins") if "app-plugins" in parts else -1
                pid = parts[idx + 1] if idx >= 0 and idx + 1 < len(parts) else "app-plugin"
                return {"id": pid, "name": pid.replace("-", " ").title(), "target": resolved_target}
        return None

    def _scan_skills_dir(self, skills_dir: Path, owned_links: dict[str, dict]) -> dict[str, dict]:
        found: dict[str, dict] = {}
        if not skills_dir.is_dir():
            return found
        try:
            children = sorted(skills_dir.iterdir(), key=lambda p: p.name)
        except OSError:
            return found
        for entry in children:
            name = entry.name
            if name.startswith(".") or not SLUG_RE.fullmatch(name):
                continue
            is_link = entry.is_symlink()
            link_target = None
            if is_link:
                try:
                    raw_link = os.readlink(entry)
                    link_target = str((entry.parent / raw_link).resolve())
                except OSError:
                    link_target = None
                if not entry.exists():
                    found[name] = {
                        "present": False,
                        "broken": True,
                        "isSymlink": True,
                        "linkTarget": link_target,
                        "path": str(entry),
                        "pluginOwner": self._plugin_owner_for(entry, owned_links),
                    }
                    continue
            if not entry.is_dir():
                continue
            inspected = inspect_skill_dir(entry)
            if inspected is None:
                # Ignore internal folders without SKILL.md (such as Claude's synced/ bucket cache).
                continue
            plugin_owner = self._plugin_owner_for(entry, owned_links)
            found[name] = {
                "present": True,
                "broken": False,
                "isSymlink": is_link,
                "linkTarget": link_target,
                "path": str(entry),
                "pluginOwner": plugin_owner,
                **inspected,
            }
        return found

    def _desired_targets_for(self, record: dict | None, default_targets: list[str], valid_ids: set[str]) -> list[str]:
        if record is not None and record.get("enabled") is False:
            return []
        if record is not None and record.get("scope") == "project":
            return []
        if record is not None and record.get("targetMode") == "custom":
            cared = set(default_targets)
            return [tid for tid in (record.get("targets") or []) if tid in valid_ids and tid in cared]
        excluded = set((record or {}).get("excludedTargets") or [])
        return [tid for tid in default_targets if tid in valid_ids and tid not in excluded]

    def snapshot(self) -> dict:
        state = self._read_state_unlocked()
        targets = self.discover_targets()
        projects = self.discover_projects()
        owned_links = self._plugin_owned_links()
        valid_target_ids = {t["id"] for t in targets}
        default_targets = [tid for tid in state["settings"]["defaultTargets"] if tid in valid_target_ids]

        target_scans: dict[str, dict[str, dict]] = {
            t["id"]: self._scan_skills_dir(Path(t["skillsDir"]), owned_links)
            for t in targets
        }
        project_scans: dict[str, dict[str, dict[str, dict]]] = {}
        for proj in projects:
            project_scans[proj["id"]] = {
                "agents": self._scan_skills_dir(Path(proj["agentsSkillsDir"]), owned_links),
                "claude": self._scan_skills_dir(Path(proj["claudeSkillsDir"]), owned_links),
            }

        store_scans: dict[str, dict] = {}
        if self.store_dir.is_dir():
            for child in sorted(self.store_dir.iterdir(), key=lambda p: p.name):
                if child.is_dir() and not child.name.startswith(".") and SLUG_RE.fullmatch(child.name):
                    inspected = inspect_skill_dir(child)
                    if inspected is not None:
                        store_scans[child.name] = {"path": str(child), **inspected}

        all_slugs: set[str] = set(state["skills"].keys()) | set(store_scans.keys())
        for scan in target_scans.values():
            all_slugs.update(scan.keys())
        for pscan in project_scans.values():
            all_slugs.update(pscan["agents"].keys())
            all_slugs.update(pscan["claude"].keys())

        cared_ids = set(default_targets)
        cared_targets = [t for t in targets if t["id"] in cared_ids]
        ignored_map = state.get("ignored") or {}
        target_health = {
            t["id"]: {"synced": 0, "missing": 0, "diverged": 0, "broken": 0, "duplicate": 0, "totalPresent": 0}
            for t in targets
        }
        skills_out: list[dict] = []

        for slug in sorted(all_slugs):
            record = state["skills"].get(slug)
            store_info = store_scans.get(slug)
            canonical_path = (self.store_dir / slug).resolve() if store_info else None

            per_target_raw = {t["id"]: target_scans[t["id"]].get(slug) for t in targets}
            plugin_owners = [
                info["pluginOwner"]
                for info in per_target_raw.values()
                if info and info.get("pluginOwner")
            ]
            is_orc_plugin = bool(plugin_owners) and record is None and store_info is None

            # Copies in hidden harnesses never take part in comparisons.
            present_copies = [
                info for tid, info in per_target_raw.items()
                if tid in cared_ids and info and info.get("present")
            ]
            project_presence = False
            for pscan in project_scans.values():
                for sub in ("agents", "claude"):
                    if pscan[sub].get(slug):
                        project_presence = True
                    if pscan[sub].get(slug) and pscan[sub][slug].get("present"):
                        present_copies.append(pscan[sub][slug])

            reference = store_info
            if reference is None and present_copies:
                reference = max(present_copies, key=lambda item: (item.get("mtime") or 0.0, item.get("totalBytes") or 0))
            if reference is None:
                hidden_copies = [info for info in per_target_raw.values() if info and info.get("present")]
                reference = max(hidden_copies, key=lambda item: item.get("mtime") or 0.0) if hidden_copies else None
            if reference is None:
                reference = {
                    "digest": None,
                    "totalBytes": 0,
                    "fileCount": 0,
                    "files": [],
                    "mtime": 0.0,
                    "name": slug,
                    "description": "",
                    "argumentHint": None,
                    "userInvocable": True,
                }

            canonical_digest = reference["digest"]
            distinct_digests = {info["digest"] for info in present_copies if info.get("digest")}
            if store_info and store_info.get("digest"):
                distinct_digests.add(store_info["digest"])

            configured_projects = [
                pid for pid in ((record or {}).get("projects") or [])
                if any(p["id"] == pid for p in projects)
            ]
            discovered_projects: list[str] = []
            project_statuses: list[dict] = []
            for proj in projects:
                pid = proj["id"]
                a_info = project_scans[pid]["agents"].get(slug)
                c_info = project_scans[pid]["claude"].get(slug)
                wanted_in_proj = pid in configured_projects or bool(a_info or c_info)
                if not wanted_in_proj:
                    continue
                discovered_projects.append(pid)
                a_ok = bool(a_info and a_info.get("present") and (canonical_digest is None or a_info["digest"] == canonical_digest))
                c_ok = bool(c_info and c_info.get("present") and (canonical_digest is None or c_info["digest"] == canonical_digest))
                # Orc links only the projects it was given, so another one's own folder needs no second.
                own_folder = record is not None and pid not in configured_projects
                if (a_ok or not a_info) and (c_ok or not c_info) and (own_folder or (a_ok and c_ok)):
                    p_state = "synced"
                elif (a_info and a_info.get("broken")) or (c_info and c_info.get("broken")):
                    p_state = "broken"
                elif (a_info and a_info.get("present") and a_info["digest"] != canonical_digest) or (
                    c_info and c_info.get("present") and c_info["digest"] != canonical_digest
                ):
                    p_state = "diverged"
                else:
                    p_state = "missing"
                project_statuses.append({
                    "projectId": pid,
                    "name": proj["name"],
                    "displayPath": proj["displayPath"],
                    "configured": pid in configured_projects,
                    "state": p_state,
                    "agentsState": "synced" if a_ok else ("diverged" if a_info and a_info.get("present") else ("broken" if a_info and a_info.get("broken") else "missing")),
                    "claudeState": "synced" if c_ok else ("diverged" if c_info and c_info.get("present") else ("broken" if c_info and c_info.get("broken") else "missing")),
                })

            has_any_global_presence = bool(store_info or any(per_target_raw.values()) or (record and record.get("scope") != "project"))
            scope = (record or {}).get("scope") or ("global" if has_any_global_presence else "project")
            enabled = False if (record and record.get("enabled") is False) else True
            # An unmanaged skill that lives only in harnesses you hid is not yours to spread.
            hidden_only = (
                record is None
                and store_info is None
                and not project_presence
                and not any(per_target_raw[tid] for tid in cared_ids)
            )

            if is_orc_plugin:
                desired_ids = [t["id"] for t in targets if per_target_raw[t["id"]] is not None]
            elif hidden_only or (scope == "project" and not (record and record.get("targets"))):
                desired_ids = []
            else:
                desired_ids = self._desired_targets_for(record, default_targets, valid_target_ids)
            desired_set = set(desired_ids)
            shared_ids = set() if is_orc_plugin else self._shared_covered(targets, desired_set)

            instance_rows: list[dict] = []
            missing_count = 0
            diverged_count = 0
            broken_count = 0
            extra_count = 0
            synced_count = 0
            duplicate_count = 0

            for t in targets:
                tid = t["id"]
                info = per_target_raw[tid]
                wanted = tid in desired_set
                cared = tid in cared_ids
                health = target_health[tid]
                count_health = cared and not is_orc_plugin
                if cared and info and info.get("present"):
                    health["totalPresent"] += 1
                if not cared:
                    row_state = "hidden"
                elif info and info.get("broken"):
                    row_state = "broken"
                    broken_count += 1
                    if count_health:
                        health["broken"] += 1
                elif wanted and tid in shared_ids:
                    if not info:
                        row_state = "shared"
                        synced_count += 1
                        if count_health:
                            health["synced"] += 1
                    elif canonical_digest and info["digest"] != canonical_digest:
                        row_state = "diverged"
                        diverged_count += 1
                        if count_health:
                            health["diverged"] += 1
                    else:
                        row_state = "duplicate"
                        duplicate_count += 1
                        if count_health:
                            health["duplicate"] += 1
                elif wanted:
                    if not info or not info.get("present"):
                        row_state = "missing"
                        missing_count += 1
                        if count_health:
                            health["missing"] += 1
                    elif canonical_digest and info["digest"] != canonical_digest:
                        row_state = "diverged"
                        diverged_count += 1
                        if count_health:
                            health["diverged"] += 1
                    else:
                        row_state = "synced"
                        synced_count += 1
                        if count_health:
                            health["synced"] += 1
                else:
                    if info and info.get("present"):
                        row_state = "extra"
                        extra_count += 1
                    else:
                        row_state = "disabled" if not enabled else "excluded"

                points_to_store = bool(
                    canonical_path and info and info.get("isSymlink") and info.get("linkTarget") == str(canonical_path)
                )
                instance_rows.append({
                    "targetId": tid,
                    "label": t["label"],
                    "shortLabel": t["shortLabel"],
                    "provider": t["provider"],
                    "wanted": wanted,
                    "cared": cared,
                    "state": row_state,
                    "present": bool(info and info.get("present")),
                    "isSymlink": bool(info and info.get("isSymlink")),
                    "pointsToStore": points_to_store,
                    "linkTarget": info.get("linkTarget") if info else None,
                    "path": info.get("path") if info else str(Path(t["skillsDir"]) / slug),
                    "digest": info.get("digest") if info else None,
                    "totalBytes": info.get("totalBytes") if info else 0,
                    "fileCount": info.get("fileCount") if info else 0,
                    "mtime": info.get("mtime") if info else None,
                })

            proj_drift = any(p["state"] != "synced" for p in project_statuses)
            proj_diverged = any(p["state"] in ("diverged", "broken") for p in project_statuses)

            if is_orc_plugin:
                sync_status = "plugin"
            elif not enabled and extra_count == 0 and broken_count == 0:
                sync_status = "paused"
            elif broken_count > 0 or diverged_count > 0 or proj_diverged or (not store_info and len(distinct_digests) > 1):
                sync_status = "conflict"
            elif missing_count > 0 or extra_count > 0 or duplicate_count > 0 or proj_drift:
                sync_status = "drifted"
            else:
                sync_status = "synced"

            source_meta = dict((record or {}).get("source") or {})
            if not source_meta:
                first_link = next((info.get("linkTarget") for info in present_copies if info.get("isSymlink") and info.get("linkTarget")), None)
                source_meta = {
                    "kind": "orc-plugin" if is_orc_plugin else "discovered",
                    "localPath": first_link,
                    "updateAvailable": False,
                }
            locally_modified = bool(
                record is not None
                and store_info
                and source_meta.get("installedDigest")
                and has_upstream(source_meta)
                and store_info["digest"] != source_meta.get("installedDigest")
            )

            tidy = None
            if not is_orc_plugin and enabled:
                tidy = self._tidy_for(
                    slug,
                    rows=instance_rows,
                    project_statuses=project_statuses,
                    distinct_digests=distinct_digests,
                    source_meta=source_meta,
                    cared_targets=cared_targets,
                    projects=projects,
                    proj_drift=proj_drift,
                    proj_diverged=proj_diverged,
                    locally_modified=locally_modified,
                )
            is_ignored = bool(tidy and ignored_map.get(slug) == tidy["fingerprint"])

            skills_out.append({
                "slug": slug,
                "name": reference["name"] or slug,
                "description": reference["description"],
                "argumentHint": reference["argumentHint"],
                "userInvocable": reference["userInvocable"],
                "invocation": f"/{slug}",
                "kind": "orc-plugin" if is_orc_plugin else "skill",
                "pluginOwner": plugin_owners[0] if plugin_owners else None,
                "managed": bool(record is not None or store_info is not None),
                "inStore": bool(store_info is not None),
                "enabled": enabled,
                "scope": scope,
                "targetMode": (record or {}).get("targetMode") or "global",
                "desiredTargets": desired_ids,
                "excludedTargets": list((record or {}).get("excludedTargets") or []),
                "syncStatus": sync_status,
                "syncedCount": synced_count,
                "desiredCount": len(desired_ids),
                "missingCount": missing_count,
                "divergedCount": diverged_count,
                "brokenCount": broken_count,
                "extraCount": extra_count,
                "duplicateCount": duplicate_count,
                "distinctDigests": len(distinct_digests),
                "digest": canonical_digest,
                "totalBytes": reference["totalBytes"],
                "fileCount": reference["fileCount"],
                "mtime": reference["mtime"],
                "instances": instance_rows,
                "projects": project_statuses,
                "tidy": tidy,
                "ignored": is_ignored,
                "source": {
                    "kind": source_meta.get("kind") or "discovered",
                    "input": source_meta.get("input"),
                    "gitUrl": source_meta.get("gitUrl"),
                    "ref": source_meta.get("ref"),
                    "subdir": source_meta.get("subdir"),
                    "rawUrl": source_meta.get("rawUrl"),
                    "localPath": source_meta.get("localPath"),
                    "installedCommit": source_meta.get("installedCommit"),
                    "remoteCommit": source_meta.get("remoteCommit"),
                    "remoteSummary": source_meta.get("remoteSummary"),
                    "updateAvailable": bool(source_meta.get("updateAvailable")),
                    "locallyModified": locally_modified,
                    "canCheckUpdates": bool(
                        record is not None and not source_meta.get("pinnedRef") and has_upstream(source_meta)
                    ),
                    "lastCheckedAt": source_meta.get("lastCheckedAt"),
                    "lastUpdatedAt": source_meta.get("lastUpdatedAt"),
                    "checkError": source_meta.get("checkError"),
                },
                "updatedAt": (record or {}).get("updatedAt"),
            })

        priority = {"conflict": 0, "drifted": 1, "synced": 2, "paused": 3, "plugin": 4}
        skills_out.sort(key=lambda item: (
            1 if item["kind"] == "orc-plugin" else 0,
            0 if item["source"]["updateAvailable"] else 1,
            priority.get(item["syncStatus"], 5),
            item["name"].lower(),
        ))

        user_skills = [item for item in skills_out if item["kind"] != "orc-plugin"]
        to_tidy = [item for item in user_skills if item["tidy"] and not item["ignored"]]
        summary = {
            "total": len(user_skills),
            "pluginSkills": len(skills_out) - len(user_skills),
            "synced": sum(1 for item in user_skills if item["syncStatus"] == "synced"),
            "drifted": sum(1 for item in user_skills if item["syncStatus"] == "drifted"),
            "conflicts": sum(1 for item in user_skills if item["syncStatus"] == "conflict"),
            "paused": sum(1 for item in user_skills if item["syncStatus"] == "paused"),
            "needsAttention": sum(1 for item in user_skills if item["syncStatus"] in ("drifted", "conflict")),
            "updatesAvailable": sum(1 for item in user_skills if item["source"]["updateAvailable"]),
            "tidy": len(to_tidy),
            "questions": sum(1 for item in to_tidy if item["tidy"]["ask"]),
            "ignored": sum(1 for item in user_skills if item["ignored"]),
            "tidyKinds": {kind: sum(1 for item in to_tidy if kind in item["tidy"]["kinds"]) for kind in TIDY_KINDS},
            "duplicates": sum(item["duplicateCount"] for item in to_tidy),
            "newestOf": [item["slug"] for item in to_tidy if "keep-newest" in item["tidy"]["kinds"]],
        }

        enriched_targets = [
            {
                **t,
                "defaultEnabled": t["id"] in cared_ids,
                "cared": t["id"] in cared_ids,
                "health": target_health[t["id"]],
            }
            for t in targets
        ]

        return {
            "revision": state["revision"],
            "settings": {
                **state["settings"],
                "defaultTargets": default_targets,
            },
            "targets": enriched_targets,
            "projects": projects,
            "summary": summary,
            "skills": skills_out,
            "storePath": str(self.store_dir),
            "trashPath": "~/.orc/skills-manager/.trash",
        }

    @staticmethod
    def _shared_covered(targets: list[dict], desired_set: set[str]) -> set[str]:
        """Harnesses that also read ~/.agents/skills need no link of their own when .agents has one."""
        if "agents" not in desired_set:
            return set()
        return {t["id"] for t in targets if t.get("readsShared") and t["id"] in desired_set}

    def _copy_candidates(self, slug: str, targets: list[dict], projects: list[dict], *, include_store: bool) -> list[dict]:
        """Every readable copy of a skill, store first, then harnesses, then projects."""
        out: list[dict] = []
        store_path = self.store_dir / slug
        if include_store and not store_path.is_symlink():
            insp = inspect_skill_dir(store_path)
            if insp:
                out.append({"holder": "store", "label": "Orc store", "mtime": insp["mtime"], "digest": insp["digest"], "path": store_path, "rank": 2})
        for t in targets:
            path = Path(t["skillsDir"]) / slug
            insp = inspect_skill_dir(path)
            if insp:
                out.append({"holder": t["id"], "label": t["label"], "mtime": insp["mtime"], "digest": insp["digest"], "path": path, "rank": 0 if path.is_symlink() else 1})
        for proj in projects:
            for key, sub in (("agentsSkillsDir", ".agents"), ("claudeSkillsDir", ".claude")):
                path = Path(proj[key]) / slug
                insp = inspect_skill_dir(path)
                if insp:
                    out.append({"holder": proj["id"], "label": f"{proj['name']} ({sub})", "mtime": insp["mtime"], "digest": insp["digest"], "path": path, "rank": 0 if path.is_symlink() else 1})
        return out

    @staticmethod
    def _pick_newest(candidates: list[dict]) -> dict | None:
        """The newest copy wins; on a tie the store beats a real copy, and a real copy beats a link."""
        best = None
        for cand in candidates:
            if best is None or (cand["mtime"], cand["rank"]) > (best["mtime"], best["rank"]):
                best = cand
        return best

    def _tidy_for(
        self,
        slug: str,
        *,
        rows: list[dict],
        project_statuses: list[dict],
        distinct_digests: set[str],
        source_meta: dict,
        cared_targets: list[dict],
        projects: list[dict],
        proj_drift: bool,
        proj_diverged: bool,
        locally_modified: bool,
    ) -> dict | None:
        by_state: dict[str, list[str]] = {}
        for row in rows:
            by_state.setdefault(row["state"], []).append(row["targetId"])
        diverged = by_state.get("diverged", [])
        broken = by_state.get("broken", [])
        duplicates = by_state.get("duplicate", [])
        missing = by_state.get("missing", [])
        extra = by_state.get("extra", [])

        kinds: list[str] = []
        if diverged or broken or proj_diverged or len(distinct_digests) > 1:
            kinds.append("keep-newest")
        if duplicates:
            kinds.append("remove-duplicate")
        if missing or extra or proj_drift:
            kinds.append("link")
        if source_meta.get("updateAvailable"):
            kinds.append("update")
        if not kinds:
            return None

        # The two fixes that can lose something the user wrote, so only they can settle them.
        ask = None
        if len(distinct_digests) > 1:
            ask = "copies"
        elif "update" in kinds and locally_modified:
            ask = "edits"

        kind = kinds[0]
        if kind == "keep-newest":
            involved = diverged + broken
        elif kind == "remove-duplicate":
            involved = list(duplicates)
        elif kind == "link":
            involved = missing + extra
        else:
            involved = []
        fingerprint_src = json.dumps({
            "kinds": kinds,
            "states": sorted(
                [f"{r['targetId']}={r['state']}" for r in rows]
                + [f"{p['projectId']}={p['state']}" for p in project_statuses]
            ),
            "digests": sorted(distinct_digests),
            "remote": [source_meta.get("remoteCommit"), source_meta.get("remoteDigest")],
        }, sort_keys=True)
        tidy: dict = {
            "kind": kind,
            "kinds": kinds,
            "ask": ask,
            "targets": involved,
            "fingerprint": hashlib.sha256(fingerprint_src.encode("utf-8")).hexdigest()[:20],
        }
        if "link" in kinds:
            tidy["missing"] = missing
            tidy["extra"] = extra
            tidy["brokenTargets"] = broken
            tidy["projects"] = [p["projectId"] for p in project_statuses if p["state"] != "synced"]
        if "remove-duplicate" in kinds:
            tidy["duplicates"] = duplicates
        if "keep-newest" in kinds:
            newest = self._pick_newest(self._copy_candidates(slug, cared_targets, projects, include_store=True))
            tidy["newest"] = (
                {"holder": newest["holder"], "label": newest["label"], "mtime": newest["mtime"]}
                if newest else None
            )
        return tidy

    def detail(self, slug: str) -> dict:
        slug = validate_slug(slug)
        snap = self.snapshot()
        skill = next((item for item in snap["skills"] if item["slug"] == slug), None)
        if skill is None:
            raise not_found(f"There is no skill called {slug}.")

        variants = self._collect_variants(slug, skill)
        primary_dir = self._resolve_primary_dir(slug, skill)
        skill_md_text = ""
        files_meta: list[dict] = []
        if primary_dir and (primary_dir / "SKILL.md").is_file():
            skill_md_text = (primary_dir / "SKILL.md").read_text(encoding="utf-8", errors="replace")
            inspected = inspect_skill_dir(primary_dir)
            if inspected:
                files_meta = inspected["files"]

        return {
            "revision": snap["revision"],
            "skill": skill,
            "skillMd": skill_md_text,
            "files": files_meta,
            "variants": variants,
            "targets": snap["targets"],
            "projects": snap["projects"],
        }

    def _resolve_primary_dir(self, slug: str, skill: dict) -> Path | None:
        store_candidate = self.store_dir / slug
        if (store_candidate / "SKILL.md").is_file():
            return store_candidate.resolve()
        target_digest = skill.get("digest")
        fallback: Path | None = None
        for inst in skill.get("instances") or []:
            if inst.get("present") and inst.get("path"):
                candidate = Path(inst["path"])
                if (candidate / "SKILL.md").is_file():
                    resolved = candidate.resolve()
                    if target_digest and inst.get("digest") == target_digest:
                        return resolved
                    if fallback is None:
                        fallback = resolved
        for proj in self.discover_projects():
            for key in ("agentsSkillsDir", "claudeSkillsDir"):
                candidate = Path(proj[key]) / slug
                if (candidate / "SKILL.md").is_file():
                    resolved = candidate.resolve()
                    if target_digest:
                        insp = inspect_skill_dir(resolved)
                        if insp and insp["digest"] == target_digest:
                            return resolved
                    if fallback is None:
                        fallback = resolved
        return fallback

    def _skill_copies(self, slug: str, skill: dict) -> list[dict]:
        """Every copy of a skill on disk with the place it belongs to: global (the store and the
        harnesses you care about) or a project. A hidden harness's copy is never compared."""
        copies: list[dict] = []
        store_candidate = self.store_dir / slug
        if not store_candidate.is_symlink():
            insp = inspect_skill_dir(store_candidate)
            if insp:
                copies.append({"holder": {"id": "store", "label": "Orc canonical store"}, "place": "global",
                               "path": store_candidate, **insp})
        for inst in skill.get("instances") or []:
            if not inst.get("cared", True) or not inst.get("present") or not inst.get("digest"):
                continue
            path = Path(inst["path"])
            insp = inspect_skill_dir(path)
            if insp:
                copies.append({"holder": {"id": inst["targetId"], "label": inst["label"]}, "place": "global",
                               "path": path, **insp})
        for proj in self.discover_projects():
            for sub, key in (("agents", "agentsSkillsDir"), ("claude", "claudeSkillsDir")):
                path = Path(proj[key]) / slug
                insp = inspect_skill_dir(path)
                if insp:
                    copies.append({"holder": {"id": f"{proj['id']}:{sub}", "label": proj["name"]}, "place": proj["id"],
                                   "placeLabel": proj["name"], "path": path, **insp})
        return copies

    def _collect_variants(self, slug: str, skill: dict, copies: list[dict] | None = None) -> list[dict]:
        """One card per distinct copy, saying every place that holds it."""
        by_digest: dict[str, dict] = {}
        for copy in self._skill_copies(slug, skill) if copies is None else copies:
            variant = by_digest.get(copy["digest"])
            if variant is None:
                skill_md = copy["path"] / "SKILL.md"
                variant = by_digest[copy["digest"]] = {
                    "digest": copy["digest"],
                    "holders": [],
                    "places": [],
                    "totalBytes": copy["totalBytes"],
                    "fileCount": copy["fileCount"],
                    "mtime": copy["mtime"] or 0.0,
                    "newest": False,
                    "preview": skill_md.read_text(encoding="utf-8", errors="replace")[:4000],
                }
            variant["mtime"] = max(variant["mtime"], copy["mtime"] or 0.0)
            if all(h["label"] != copy["holder"]["label"] for h in variant["holders"]):
                variant["holders"].append(copy["holder"])
            if all(p["id"] != copy["place"] for p in variant["places"]):
                variant["places"].append({"id": copy["place"], "label": copy.get("placeLabel") or "Global"})
        variants = list(by_digest.values())
        for variant in variants:
            variant["places"].sort(key=lambda p: (p["id"] != "global", p["label"].lower()))
        variants.sort(key=lambda item: (any(p["id"] == "global" for p in item["places"]),
                                        any(h["id"] == "store" for h in item["holders"]), item["mtime"]), reverse=True)
        if len(variants) > 1:
            max(variants, key=lambda item: item["mtime"])["newest"] = True
        return variants

    def read_file(self, slug: str, rel_path: str) -> dict:
        slug = validate_slug(slug)
        rel = safe_rel_path(rel_path)
        snap = self.snapshot()
        skill = next((item for item in snap["skills"] if item["slug"] == slug), None)
        if skill is None:
            raise not_found(f"There is no skill called {slug}.")
        primary = self._resolve_primary_dir(slug, skill)
        if primary is None:
            raise not_found("Skill files are unavailable on disk.")
        target = (primary / rel).resolve()
        if not target.is_relative_to(primary) or not target.is_file() or target.is_symlink():
            raise not_found(f"{rel.as_posix()} does not exist in {slug}.")
        raw = target.read_bytes()
        try:
            text = raw.decode("utf-8")
            binary = False
        except UnicodeDecodeError:
            text = ""
            binary = True
        return {
            "path": rel.as_posix(),
            "size": len(raw),
            "binary": binary,
            "text": text[:SKILL_MD_MAX_BYTES] if not binary else None,
        }

    def _backup_path(self, path: Path, slug: str, label: str) -> None:
        if not path.exists() and not path.is_symlink():
            return
        if path.is_symlink():
            return
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        safe_label = re.sub(r"[^a-zA-Z0-9._-]+", "-", label).strip("-") or "backup"
        dest = self.trash_dir / f"{stamp}-{slug}-{safe_label}-{secrets.token_hex(3)}"
        dest.parent.mkdir(parents=True, exist_ok=True)
        if path.is_dir():
            shutil.copytree(path, dest, symlinks=True)
        else:
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, dest / path.name)

    def _replace_with_store_link(self, link_path: Path, canonical: Path, slug: str, label: str, owned_links: dict[str, dict]) -> None:
        if self._plugin_owner_for(link_path, owned_links):
            raise conflict(f"{link_path} is owned by an Orc application plugin.")
        parent = link_path.parent
        parent.mkdir(parents=True, exist_ok=True)
        if link_path.is_symlink():
            try:
                if link_path.resolve() == canonical.resolve():
                    return
            except OSError:
                pass
            atomic_symlink(canonical, link_path)
            return
        if link_path.exists():
            self._backup_path(link_path, slug, label)
            if link_path.is_dir():
                shutil.rmtree(link_path)
            else:
                link_path.unlink()
        atomic_symlink(canonical, link_path)

    def _remove_managed_entry(self, link_path: Path, canonical: Path | None, slug: str, label: str, owned_links: dict[str, dict], *, remove_copies: bool = False) -> None:
        if self._plugin_owner_for(link_path, owned_links):
            return
        if link_path.is_symlink():
            if canonical is None or not link_path.exists():
                link_path.unlink(missing_ok=True)
                return
            try:
                if link_path.resolve() == canonical.resolve() or remove_copies:
                    link_path.unlink(missing_ok=True)
            except OSError:
                link_path.unlink(missing_ok=True)
            return
        if remove_copies and link_path.exists():
            self._backup_path(link_path, slug, label)
            if link_path.is_dir():
                shutil.rmtree(link_path)
            else:
                link_path.unlink()

    def _stage_into_store(self, slug: str, source_dir: Path, *, backup_existing: bool = True) -> dict:
        canonical = self.store_dir / slug
        self.store_dir.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix=f".stage-{slug}-", dir=self.store_dir) as tmp:
            staged = Path(tmp) / "skill"
            copy_skill_tree(source_dir, staged)
            skill_md = staged / "SKILL.md"
            normalized = ensure_skill_markdown(skill_md.read_text(encoding="utf-8", errors="replace"), slug)
            skill_md.write_text(normalized, encoding="utf-8")
            inspected = inspect_skill_dir(staged)
            if inspected is None:
                raise invalid("Staged skill failed SKILL.md validation.")
            if canonical.exists() or canonical.is_symlink():
                if backup_existing and canonical.is_dir() and not canonical.is_symlink():
                    old_insp = inspect_skill_dir(canonical)
                    if not old_insp or old_insp["digest"] != inspected["digest"]:
                        self._backup_path(canonical, slug, "store")
                if canonical.is_symlink() or canonical.is_file():
                    canonical.unlink()
                else:
                    shutil.rmtree(canonical)
            shutil.move(str(staged), str(canonical))
        return inspect_skill_dir(canonical)

    def _skill_link_plan(
        self, slug: str, record: dict, state: dict, targets: list[dict], projects: list[dict]
    ) -> Iterator[tuple[Path, str, bool, bool]]:
        valid_ids = {t["id"] for t in targets}
        default_targets = [tid for tid in state["settings"]["defaultTargets"] if tid in valid_ids]
        cared = set(default_targets)
        desired_set = set(self._desired_targets_for(record, default_targets, valid_ids))
        shared = self._shared_covered(targets, desired_set)

        for t in targets:
            tid = t["id"]
            if tid in cared:
                yield Path(t["skillsDir"]) / slug, tid, tid in desired_set and tid not in shared, True

        wanted_projects = set(record.get("projects") or []) if record.get("enabled", True) else set()
        for proj in projects:
            for kind, key in (("agents", "agentsSkillsDir"), ("claude", "claudeSkillsDir")):
                yield Path(proj[key]) / slug, f"proj-{proj['name']}-{kind}", proj["id"] in wanted_projects, False

    def _materialize_skill_links(
        self, slug: str, record: dict, state: dict, *, remove_unwanted_copies: bool = False, harnesses_only: bool = False,
    ) -> None:
        canonical = (self.store_dir / slug).resolve()
        if not (canonical / "SKILL.md").is_file():
            raise not_found(f"Canonical store copy for {slug} is missing.")
        owned_links = self._plugin_owned_links()
        plan = self._skill_link_plan(slug, record, state, self.discover_targets(), self.discover_projects())
        for path, label, wanted, is_harness in plan:
            if harnesses_only and not is_harness:
                continue
            if wanted:
                self._replace_with_store_link(path, canonical, slug, label, owned_links)
            else:
                self._remove_managed_entry(path, canonical, slug, label, owned_links, remove_copies=remove_unwanted_copies and is_harness)

    @staticmethod
    def _adoption_contents(source: Path) -> dict:
        """Compare everything that will be moved, including dotfiles and internal symlinks."""
        root = source.resolve()
        contents = {}
        total = 0
        for path in root.rglob("*"):
            mode = path.lstat().st_mode
            if stat.S_ISLNK(mode):
                target = path.readlink()
                if target.is_absolute() or not path.resolve().is_relative_to(root):
                    raise conflict(f"Cannot move {path}: its link would leave the skill folder.")
                value = str(target)
            elif stat.S_ISDIR(mode):
                value = None
            elif stat.S_ISREG(mode):
                size = path.stat().st_size
                total += size
                if size > SKILL_FILE_MAX_BYTES or total > SKILL_TOTAL_MAX_BYTES:
                    raise invalid("This skill is too large to adopt.")
                value = hashlib.sha256(path.read_bytes()).digest()
            else:
                raise conflict(f"Cannot adopt the special file {path}.")
            contents[path.relative_to(root)] = (mode, value)
            if len(contents) > SKILL_MAX_FILES:
                raise invalid("This skill has too many entries to adopt.")
        return contents

    def _set_skill_enabled(self, slug: str, enabled: bool, state: dict) -> None:
        canonical = self.store_dir.resolve() / slug
        inspected = inspect_skill_dir(canonical)
        if canonical.is_symlink() or (canonical.exists() and not inspected):
            raise conflict(f"Cannot use the occupied canonical store path {canonical}.")

        targets = self.discover_targets()
        projects = self.discover_projects()
        owned_links = self._plugin_owned_links()
        cared = set(state["settings"]["defaultTargets"])
        hidden_paths = {Path(t["skillsDir"]).resolve() / slug for t in targets if t["id"] not in cared}
        plugin_paths = {Path(p).parent.resolve() / slug for p in owned_links if Path(p).name == slug}

        adopted = {}
        inferred_scope, inferred_projects = "global", []
        if not inspected:
            self._skill_row(slug)
            candidates = self._copy_candidates(slug, [t for t in targets if t["id"] in cared], projects, include_store=False)
            for candidate in candidates:
                path = candidate["path"]
                entry = path.parent.resolve() / slug
                if entry not in hidden_paths and entry not in plugin_paths and not self._plugin_owner_for(path, owned_links):
                    adopted.setdefault(entry, candidate)
            if not adopted:
                raise invalid(f"Cannot configure {slug} without a valid SKILL.md in a managed location.")
            primary = self._pick_newest(list(adopted.values()))
            contents = self._adoption_contents(primary["path"])
            if any(self._adoption_contents(other["path"]) != contents
                   for other in adopted.values() if other is not primary):
                raise conflict(f"{slug} has diverged copies. Sync the copy you want to keep first.", needsResolution=True, slug=slug)
            inferred_projects = [p["id"] for p in projects if any(
                Path(p[key]).resolve() / slug in adopted for key in ("agentsSkillsDir", "claudeSkillsDir")
            )]
            if not any(candidate["holder"] in cared for candidate in adopted.values()):
                inferred_scope = "project"
        elif slug not in state["skills"]:
            inferred_scope, inferred_projects = self._infer_unmanaged_scope(slug, targets, projects)

        now = utc_now()
        existing_record = state["skills"].get(slug)
        record = dict(existing_record or {
            "slug": slug,
            "scope": inferred_scope,
            "projects": inferred_projects,
            "targetMode": "global",
            "targets": [],
            "excludedTargets": [],
            "createdAt": now,
        })
        record.update(enabled=enabled, updatedAt=now)
        destinations = {}
        for path, _label, wanted, _is_harness in self._skill_link_plan(slug, record, state, targets, projects):
            entry = path.parent.resolve() / slug
            destinations[entry] = wanted or destinations.get(entry, False)

        remove = []
        link = []
        for path, wanted in destinations.items():
            if path in hidden_paths or path in plugin_paths or self._plugin_owner_for(path, owned_links):
                if wanted:
                    raise conflict(f"Cannot enable {slug} because {path} is protected.")
                continue
            if path.is_symlink() and path.resolve() == canonical:
                if not wanted:
                    remove.append(path)
            elif path in adopted:
                remove.append(path)
                if wanted:
                    link.append(path)
            elif wanted:
                if path.exists() or path.is_symlink():
                    raise conflict(f"Cannot enable {slug} because {path} is occupied. Move the entry and try again.")
                link.append(path)

        protected = (hidden_paths | plugin_paths | destinations.keys()) - set(remove)
        protected_links = [path for path in protected if path.is_symlink() and path.exists()]
        moved = []
        with contextlib.ExitStack() as rollback:
            if adopted:
                self._mkdir_for_toggle(self.trash_dir, rollback)
                backup = Path(tempfile.mkdtemp(prefix=f"{slug}-adopted-", dir=self.trash_dir))
                rollback.callback(shutil.rmtree, backup)
                for index, path in enumerate(adopted):
                    shutil.copytree(path, backup / str(index), symlinks=True)
                self._mkdir_for_toggle(self.store_dir, rollback)
                canonical.mkdir()
                rollback.callback(shutil.rmtree, canonical)
                shutil.copytree(primary["path"], canonical, symlinks=True, dirs_exist_ok=True)
                inspected = primary
            if existing_record is None:
                record["source"] = {"kind": "adopted", "installedDigest": inspected["digest"]}

            # Keep the original entry on its own filesystem so a failed registry write can restore it.
            for path in remove:
                saved = path.with_name(f".orc-skill-{secrets.token_hex(8)}")
                path.rename(saved)
                moved.append(saved)
                rollback.callback(saved.rename, path)
            for path in link:
                self._mkdir_for_toggle(path.parent, rollback)
                path.symlink_to(canonical)
                rollback.callback(path.unlink)

            for path in protected_links:
                if not path.exists():
                    raise conflict(f"Cannot change {slug} because the protected link {path} depends on it.")
            state["skills"][slug] = record
            self._save_state_unlocked(state)
            rollback.pop_all()

        for saved in moved:
            if saved.is_symlink():
                with contextlib.suppress(OSError):
                    saved.unlink()
            else:
                shutil.rmtree(saved, ignore_errors=True)

    @staticmethod
    def _mkdir_for_toggle(path: Path, rollback: contextlib.ExitStack) -> None:
        missing = []
        while not path.exists():
            missing.append(path)
            path = path.parent
        for directory in reversed(missing):
            directory.mkdir()
            rollback.callback(directory.rmdir)

    def _infer_unmanaged_scope(self, slug: str, targets: list[dict], projects: list[dict]) -> tuple[str, list[str]]:
        has_global = any(inspect_skill_dir(Path(t["skillsDir"]) / slug) is not None for t in targets)
        found_projects = [
            proj["id"]
            for proj in projects
            if inspect_skill_dir(Path(proj["agentsSkillsDir"]) / slug) is not None
            or inspect_skill_dir(Path(proj["claudeSkillsDir"]) / slug) is not None
        ]
        inferred_scope = "project" if (found_projects and not has_global) else "global"
        return inferred_scope, found_projects

    def sync_skill(
        self,
        slug: str,
        *,
        preferred_source: str | None = None,
        link_projects: bool = True,
        expected_revision: int | None = None,
    ) -> dict:
        """Make one copy the store's and link it everywhere the skill belongs.

        link_projects=False leaves a project's own folder of a global skill as it is, not a link into the store.
        """
        slug = validate_slug(slug)
        with self._lock(expected_revision) as state:
            target_list = self.discover_targets()
            project_list = self.discover_projects()
            targets = {t["id"]: t for t in target_list}
            owned_links = self._plugin_owned_links()

            for t in targets.values():
                link = Path(t["skillsDir"]) / slug
                if self._plugin_owner_for(link, owned_links) and slug not in state["skills"]:
                    raise conflict(f"{slug} is managed by an Orc application plugin in Settings → Plugins.")

            inferred_scope, inferred_projects = self._infer_unmanaged_scope(slug, target_list, project_list)
            if not link_projects and inferred_scope == "global":
                own = {
                    proj["id"] for proj in project_list for key in ("agentsSkillsDir", "claudeSkillsDir")
                    if (Path(proj[key]) / slug).is_dir() and not (Path(proj[key]) / slug).is_symlink()
                }
                inferred_projects = [pid for pid in inferred_projects if pid not in own]

            canonical = self.store_dir / slug
            chosen_dir: Path | None = None
            chosen_git: dict = {}

            if preferred_source == "store":
                if not (canonical / "SKILL.md").is_file():
                    raise invalid("Canonical store has no copy of this skill.")
                chosen_dir = canonical
            elif preferred_source and preferred_source in targets:
                candidate = Path(targets[preferred_source]["skillsDir"]) / slug
                if not (candidate / "SKILL.md").is_file():
                    raise invalid(f"{targets[preferred_source]['label']} has no valid copy of {slug}.")
                if candidate.is_symlink():
                    chosen_git = self._checkout_source(candidate, slug)
                chosen_dir = candidate
            elif preferred_source == "newest" or not (canonical / "SKILL.md").is_file():
                include_store = preferred_source == "newest"
                cared_ids = set(state["settings"].get("defaultTargets") or [])
                cared_list = [t for t in target_list if t["id"] in cared_ids]
                candidates = self._copy_candidates(slug, cared_list, project_list, include_store=include_store)
                if not candidates:
                    candidates = self._copy_candidates(slug, target_list, project_list, include_store=include_store)
                if not candidates:
                    raise not_found(f"Could not find a valid SKILL.md for {slug} to sync.")
                digests = {item["digest"] for item in candidates}
                if len(digests) > 1 and preferred_source != "newest":
                    raise conflict(
                        f"{slug} has diverged copies across instances. Pick which copy should win.",
                        needsResolution=True,
                        slug=slug,
                    )
                best = self._pick_newest(candidates)
                chosen_dir = best["path"]
                if best["holder"] != "store":
                    chosen_git = self._checkout_source(chosen_dir, slug)
            else:
                chosen_dir = canonical

            record = self._commit_store_copy(
                state, slug, chosen_dir, chosen_git, scope=inferred_scope, projects=inferred_projects,
            )
            self._materialize_skill_links(slug, record, state, remove_unwanted_copies=True)
            self._save_state_unlocked(state)
        return self.snapshot()

    def _commit_store_copy(
        self, state: dict, slug: str, chosen_dir: Path, chosen_git: dict, *, scope: str, projects: list[str],
    ) -> dict:
        """Make chosen_dir the store copy and return the registry record, made from scope and projects if new."""
        canonical = self.store_dir / slug
        replaced_store = chosen_dir.resolve() != canonical.resolve()
        if replaced_store:
            inspected = self._stage_into_store(slug, chosen_dir)
        else:
            inspected = inspect_skill_dir(canonical)

        now = utc_now()
        record = dict(state["skills"].get(slug) or {
            "slug": slug,
            "scope": scope,
            "projects": projects,
            "enabled": True,
            "targetMode": "global",
            "targets": [],
            "excludedTargets": [],
            "createdAt": now,
        })
        source_meta = dict(record.get("source") or {})
        if not source_meta:
            source_meta = {"kind": "git" if chosen_git.get("gitUrl") else "adopted", **chosen_git}
        # With an upstream, installedDigest stays the version that came from there: another copy put in
        # its place is a local edit, which an update must not quietly replace.
        if not source_meta.get("installedDigest") or (replaced_store and not has_upstream(source_meta)):
            source_meta["installedDigest"] = inspected["digest"]
        record["source"] = source_meta
        record["enabled"] = record.get("enabled", True)
        record["updatedAt"] = now
        state["skills"][slug] = record
        return record

    def sync_all(
        self,
        *,
        strategy: str = "safe",
        expected_revision: int | None = None,
        allow_network: bool = True,
    ) -> dict:
        if strategy in ("tidy", "ask"):
            return self.tidy_all(allow_network=allow_network, expected_revision=expected_revision,
                                 leave_questions=strategy == "ask")
        if strategy not in ("safe", "newest"):
            raise invalid("Sync strategy must be 'tidy', 'ask', 'safe' or 'newest'.")
        snap = self.snapshot()
        revision = snap["revision"] if expected_revision is None else expected_revision
        synced_slugs: list[str] = []
        skipped_conflicts: list[str] = []
        for item in snap["skills"]:
            if item["kind"] == "orc-plugin" or not item["enabled"] or item["syncStatus"] == "synced":
                continue
            if item["syncStatus"] == "conflict" and strategy == "safe" and not item["inStore"]:
                skipped_conflicts.append(item["slug"])
                continue
            pref = "store" if item["inStore"] else ("newest" if strategy == "newest" else None)
            try:
                self.sync_skill(item["slug"], preferred_source=pref, expected_revision=revision)
                revision += 1
                synced_slugs.append(item["slug"])
            except SkillsError as exc:
                if exc.code == "conflict" and "revision" not in exc.extra:
                    skipped_conflicts.append(item["slug"])
                else:
                    raise
        result = self.snapshot()
        result["syncReport"] = {"synced": synced_slugs, "skippedConflicts": skipped_conflicts}
        return result

    # --- Diverged copies: keep one, here only or everywhere, with one Undo ---------------

    def keep_copy(
        self,
        slug: str,
        digest: str,
        *,
        everywhere: bool = False,
        expected_revision: int | None = None,
    ) -> dict:
        """Keep one copy of a diverged skill.

        everywhere=False keeps it only in the places that hold it (global, or a project) and
        removes the skill from every other place. everywhere=True keeps every place and puts
        this copy in all of them. A project's own folder stays a real folder, never a link into
        Orc's store, and nothing is committed. Returns the snapshot and an undo token.
        """
        slug = validate_slug(slug)
        self._check_revision(expected_revision)
        plan = self._keep_plan(slug, digest, everywhere=everywhere)
        token = self._journal_begin([slug], "keep-copy")
        try:
            self._keep_copy_unlocked(slug, *plan, expected_revision)
        except SkillsError as exc:
            if "revision" in exc.extra:
                self._journal_discard(token)
                raise
            self._roll_back(token, exc)
        except Exception as exc:  # noqa: BLE001 - put everything back, whatever broke
            self._roll_back(token, exc)
        self._journal_close(token, {slug: self._files_state(slug)})
        return {**self.snapshot(), "undo": {"token": token, "slug": slug, "kind": "keep-copy"}}

    def _keep_plan(self, slug: str, digest: str, *, everywhere: bool) -> tuple:
        """What _keep_copy_unlocked needs to keep one copy, read before anything changes."""
        if not isinstance(digest, str) or not re.fullmatch(r"[0-9a-f]{8,64}", digest):
            raise invalid("Name the copy to keep by its digest.")
        copies = self._skill_copies(slug, self._skill_row(slug))
        chosen = [c for c in copies if c["digest"].startswith(digest)]
        if len({c["digest"] for c in chosen}) > 1:
            raise invalid(f"More than one copy of {slug} starts with {digest}; give more of its digest.")
        if not chosen:
            raise not_found(f"That copy of {slug} is no longer on disk. Reload and pick again.")
        digest = chosen[0]["digest"]
        places = {c["place"] for c in copies}
        kept = places if everywhere else {c["place"] for c in chosen}
        source = next((c for c in chosen if c["holder"]["id"] == "store"), chosen[0])["path"]
        projects = {p["id"]: p for p in self.discover_projects()}
        cared = set(self._read_state_unlocked()["settings"].get("defaultTargets") or [])
        return source, digest, kept, places, projects, self.discover_targets(), cared

    def _roll_back(self, token: str | None, error: Exception) -> None:
        """A fix that broke partway puts back what it changed, then says why it failed.

        No token means it broke before it changed anything.
        """
        try:
            if token:
                self.undo(token)
        except Exception:  # noqa: BLE001 - the journal stays for a manual undo
            raise conflict(f"Could not finish: {error}. Undo it with orc-skills undo {token}.",
                           undo={"token": token}) from error
        if isinstance(error, SkillsError):
            raise error
        raise conflict(f"Could not finish, so nothing changed: {error}") from error

    def _keep_copy_unlocked(
        self, slug: str, source: Path, digest: str, kept: set[str], places: set[str],
        projects: dict[str, dict], targets: list[dict], cared: set[str], expected_revision: int | None,
    ) -> None:
        with tempfile.TemporaryDirectory(prefix=f".keep-{slug}-", dir=self.trash_dir) as tmp, \
                self._lock(expected_revision) as state:
            staged = Path(tmp) / slug
            copy_skill_tree(source, staged)
            canonical = (self.store_dir / slug).resolve()
            owned_links = self._plugin_owned_links()
            keep_global = "global" in kept

            if keep_global:
                record = self._commit_store_copy(state, slug, staged, {}, scope="global", projects=[])
                record["projects"] = [pid for pid in record.get("projects") or [] if pid in kept]
                # Harnesses only: a project's folders are this method's to settle below.
                self._materialize_skill_links(slug, record, state, remove_unwanted_copies=True, harnesses_only=True)
                staged = canonical
                # The store may have added front matter, and every kept copy should match it.
                digest = inspect_skill_dir(canonical)["digest"]
            else:
                for t in targets:
                    path = Path(t["skillsDir"]) / slug
                    if t["id"] in cared:
                        self._remove_managed_entry(path, canonical, slug, t["id"], owned_links, remove_copies=True)
                    elif path.is_symlink() and path.resolve() == canonical:
                        path.unlink()  # a hidden harness's link would dangle once the store copy goes

            for pid in sorted(places - {"global"}):
                for key in ("agentsSkillsDir", "claudeSkillsDir"):
                    path = Path(projects[pid][key]) / slug
                    if not (path.exists() or path.is_symlink()):
                        continue
                    if pid in kept:
                        links_store = path.is_symlink() and path.resolve() == canonical
                        insp = inspect_skill_dir(path)
                        if insp and insp["digest"] == digest and (keep_global or not links_store):
                            continue
                    if path.is_symlink() or not path.is_dir():
                        path.unlink()
                    else:
                        shutil.rmtree(path)
                    if pid in kept:
                        copy_skill_tree(staged, path)

            if not keep_global:
                store_entry = self.store_dir / slug
                if store_entry.is_symlink() or store_entry.is_file():
                    store_entry.unlink()
                elif store_entry.exists():
                    shutil.rmtree(store_entry)
                state["skills"].pop(slug, None)

            state.setdefault("ignored", {}).pop(slug, None)
            self._save_state_unlocked(state)

    # --- Tidy: per-skill fixes and Sync all, each with one Undo -------------------------

    def _journal_paths(self, slug: str) -> list[Path]:
        paths = [self.store_dir / slug]
        paths.extend(Path(t["skillsDir"]) / slug for t in self.discover_targets())
        for proj in self.discover_projects():
            paths.append(Path(proj["agentsSkillsDir"]) / slug)
            paths.append(Path(proj["claudeSkillsDir"]) / slug)
        return list(dict.fromkeys(paths))

    def _journal_begin(self, slugs: list[str], label: str) -> str:
        """Record every path a fix may touch, and the registry entries, before anything changes."""
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        token = f"{stamp}-tidy-{secrets.token_hex(4)}"
        journal_dir = self.trash_dir / token
        journal_dir.mkdir(parents=True)
        entries: list[dict] = []
        for slug in slugs:
            try:
                for path in self._journal_paths(slug):
                    entry: dict = {"slug": slug, "path": str(path)}
                    if path.is_symlink():
                        entry.update(kind="symlink", target=os.readlink(path))
                    elif path.exists():
                        backup = f"copies/{len(entries)}"
                        dest = journal_dir / backup
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        if path.is_dir():
                            shutil.copytree(path, dest, symlinks=True)
                        else:
                            shutil.copy2(path, dest, follow_symlinks=False)
                        entry.update(kind="copy", backup=backup)
                    else:
                        entry["kind"] = "absent"
                    entries.append(entry)
            except OSError as exc:
                self._journal_discard(token)
                raise conflict(f"Could not save an Undo for {slug}, so nothing changed: {failure_reason(exc)}") from exc
        state = self._read_state_unlocked()
        atomic_write_json(journal_dir / "journal.json", {
            "version": 1,
            "label": label,
            "createdAt": utc_now(),
            "usedAt": None,
            "slugs": list(slugs),
            "skills": {slug: json.loads(json.dumps(state["skills"].get(slug))) for slug in slugs},
            "ignored": {slug: state.get("ignored", {}).get(slug) for slug in slugs},
            "entries": entries,
        })
        return token

    def _files_state(self, slug: str, paths: list[Path] | None = None) -> str:
        """What a skill's places hold now, so Undo can tell whether anyone has changed them since."""
        rows = []
        for path in self._journal_paths(slug) if paths is None else paths:
            if path.is_symlink():
                rows.append([str(path), "link", os.readlink(path)])
            else:
                found = inspect_skill_dir(path)
                rows.append([str(path), "copy" if path.exists() else "absent", found["digest"] if found else None])
        return hashlib.sha256(json.dumps(rows).encode("utf-8")).hexdigest()

    def _journal_close(self, token: str, after: dict[str, str]) -> None:
        """Keep only the skills a fix changed in its journal, each with the _files_state it left."""
        path = self.trash_dir / token / "journal.json"
        journal = json.loads(path.read_text(encoding="utf-8"))
        journal["slugs"] = [slug for slug in journal["slugs"] if slug in after]
        journal["entries"] = [entry for entry in journal["entries"] if entry["slug"] in after]
        journal["after"] = after
        atomic_write_json(path, journal)

    def _journal_discard(self, token: str) -> None:
        """Drop a journal whose fix changed nothing; it only holds copies of what is still in place."""
        journal_dir = self.trash_dir / token
        if TIDY_TOKEN_RE.fullmatch(token) and journal_dir.is_dir() and not journal_dir.is_symlink():
            shutil.rmtree(journal_dir, ignore_errors=True)

    def _load_journal(self, token) -> tuple[Path, dict]:
        if not isinstance(token, str) or not TIDY_TOKEN_RE.fullmatch(token):
            raise invalid("That undo token is not valid.")
        trash_root = self.trash_dir.resolve() if self.trash_dir.exists() else None
        journal_dir = self.trash_dir / token
        if trash_root is None or journal_dir.is_symlink() or not journal_dir.is_dir():
            raise not_found("That sync can no longer be undone.")
        if journal_dir.resolve().parent != trash_root:
            raise invalid("That undo token is not valid.")
        try:
            journal = json.loads((journal_dir / "journal.json").read_text(encoding="utf-8"))
        except FileNotFoundError:
            raise not_found("That sync can no longer be undone.") from None
        except (OSError, ValueError):
            raise invalid("That undo record is unreadable.") from None
        if not isinstance(journal, dict) or journal.get("version") != 1:
            raise invalid("That undo record is unreadable.")
        if journal.get("usedAt"):
            raise not_found("That sync can no longer be undone.")
        slugs = journal.get("slugs")
        entries = journal.get("entries")
        if not isinstance(slugs, list) or not isinstance(entries, list):
            raise invalid("That undo record is unreadable.")
        for slug in slugs:
            validate_slug(slug)
        for entry in entries:
            path = entry.get("path") if isinstance(entry, dict) else None
            if (
                not isinstance(path, str)
                or not os.path.isabs(path)
                or entry.get("slug") not in slugs
                or Path(path).name != entry["slug"]
                or ".." in Path(path).parts
            ):
                raise invalid("That undo record is unreadable.")
            kind = entry.get("kind")
            if kind == "symlink":
                if not isinstance(entry.get("target"), str) or not entry["target"]:
                    raise invalid("That undo record is unreadable.")
            elif kind == "copy":
                backup = entry.get("backup")
                if not isinstance(backup, str) or not re.fullmatch(r"copies/\d+", backup) or not (journal_dir / backup).exists():
                    raise invalid("That undo record is unreadable.")
            elif kind != "absent":
                raise invalid("That undo record is unreadable.")
        if any(not isinstance(journal.get(key, {}), dict) for key in ("skills", "ignored", "after")):
            raise invalid("That undo record is unreadable.")
        return journal_dir, journal

    def undo(self, token: str, *, expected_revision: int | None = None) -> dict:
        """Put back every path and registry entry a fix touched; what is there now moves to the trash.

        A skill whose files changed after the fix is left alone and named in undoReport.kept: putting
        the old ones back would take away what was written since.
        """
        journal_dir, journal = self._load_journal(token)
        with self._lock(expected_revision) as state:
            # Re-read under the lock so two undos of one token cannot both run.
            journal_dir, journal = self._load_journal(token)
            after = journal.get("after", {})
            kept = [
                slug for slug in journal["slugs"] if slug in after and after[slug] != self._files_state(
                    slug, [Path(entry["path"]) for entry in journal["entries"] if entry["slug"] == slug])
            ]
            restored = [slug for slug in journal["slugs"] if slug not in kept]
            report = {"undoReport": {"restored": restored, "kept": kept}}
            if kept and not restored:
                return {**self.snapshot(), **report}
            after_dir = journal_dir / "after"
            for n, entry in enumerate(journal["entries"]):
                if entry["slug"] in kept:
                    continue
                path = Path(entry["path"])
                if path.is_symlink():
                    path.unlink()
                elif path.exists():
                    after_dir.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(path), str(after_dir / str(n)))
                if entry["kind"] == "symlink":
                    atomic_symlink(entry["target"], path)
                elif entry["kind"] == "copy":
                    source = journal_dir / entry["backup"]
                    path.parent.mkdir(parents=True, exist_ok=True)
                    if source.is_dir() and not source.is_symlink():
                        shutil.copytree(source, path, symlinks=True)
                    else:
                        shutil.copy2(source, path, follow_symlinks=False)
            ignored = state.setdefault("ignored", {})
            for slug in journal["slugs"]:
                if slug in kept:
                    continue
                record = journal["skills"].get(slug)
                if isinstance(record, dict):
                    state["skills"][slug] = record
                else:
                    state["skills"].pop(slug, None)
                fingerprint = journal["ignored"].get(slug)
                if isinstance(fingerprint, str):
                    ignored[slug] = fingerprint
                else:
                    ignored.pop(slug, None)
            journal["usedAt"] = utc_now()
            atomic_write_json(journal_dir / "journal.json", journal)
            self._save_state_unlocked(state)
        return {**self.snapshot(), **report}

    def _check_revision(self, expected_revision: int | None) -> None:
        if expected_revision is None:
            return
        current = self._read_state_unlocked()["revision"]
        if current != expected_revision:
            raise conflict("Skills changed in another tab or command; reload and try again.", revision=current)

    def _apply_tidy_kind(
        self, slug: str, kind: str, *, allow_network: bool, revision: int | None = None,
        link_projects: bool = True, before_write: Callable[[], None] | None = None,
    ) -> None:
        in_store = (self.store_dir / slug / "SKILL.md").is_file()
        if kind == "keep-newest":
            self.sync_skill(slug, preferred_source="newest", link_projects=link_projects, expected_revision=revision)
        elif kind == "link" or (kind == "remove-duplicate" and not link_projects):
            self.sync_skill(slug, preferred_source="store" if in_store else "newest", link_projects=link_projects,
                            expected_revision=revision)
        elif kind == "remove-duplicate":
            # configure adopts an unmanaged skill into the store, then relinks with copies cleaned up.
            self.configure_skill(slug, expected_revision=revision)
        elif kind == "update":
            self.update_skill(slug, allow_network=allow_network, expected_revision=revision, before_write=before_write)
        else:
            raise invalid("Unknown fix.")

    def _skill_row(self, slug: str) -> dict:
        item = next((s for s in self.snapshot()["skills"] if s["slug"] == slug and s["kind"] != "orc-plugin"), None)
        if item is None:
            raise not_found(f"There is no manageable skill called {slug}.")
        return item

    def tidy_skill(
        self,
        slug: str,
        *,
        kind: str | None = None,
        allow_network: bool = True,
        expected_revision: int | None = None,
    ) -> dict:
        slug = validate_slug(slug)
        if kind is not None and kind not in TIDY_KINDS:
            raise invalid("Fix must be one of: " + ", ".join(TIDY_KINDS) + ".")
        self._check_revision(expected_revision)
        item = self._skill_row(slug)
        tidy = item["tidy"]
        if not tidy:
            raise invalid(f"{slug} has nothing to fix.")
        chosen = kind or tidy["kind"]
        if chosen not in tidy["kinds"]:
            raise invalid(f"{slug} has no '{chosen}' fix to make.")
        token = self._journal_begin([slug], chosen)
        self._apply_tidy_kind(slug, chosen, allow_network=allow_network)
        self._journal_close(token, {slug: self._files_state(slug)})
        return {**self.snapshot(), "undo": {"token": token, "slug": slug, "kind": chosen}}

    def answer_skill(
        self,
        slug: str,
        answer: str,
        *,
        digest: str | None = None,
        allow_network: bool = True,
        expected_revision: int | None = None,
    ) -> dict:
        """Carry out the user's answer to a skill's question (tidy.ask), with one Undo.

        "copy" puts the copy named by digest everywhere, "update" puts the source's version
        everywhere, and "keep" keeps local edits. After "copy" or "keep", an update that is
        still waiting is ignored until the source changes again: the user has just turned it down.
        """
        slug = validate_slug(slug)
        if answer not in ANSWERS:
            raise invalid("Answer must be one of: " + ", ".join(ANSWERS) + ".")
        # Reading a new version takes a while, and what the user saves meanwhile must stop this answer.
        revision = self._read_state_unlocked()["revision"] if expected_revision is None else expected_revision
        self._check_revision(revision)
        tidy = self._skill_row(slug)["tidy"]
        if not tidy or not tidy["ask"]:
            raise invalid(f"{slug} has nothing to ask about.")
        if answer == "update" and "update" not in tidy["kinds"]:
            raise invalid(f"{slug} has no update waiting.")
        if answer == "keep" and tidy["ask"] == "copies":
            raise invalid(f"Pick which copy of {slug} to keep.")
        plan = self._keep_plan(slug, digest, everywhere=True) if answer == "copy" else None

        token = None

        def begin() -> None:
            nonlocal token
            token = self._journal_begin([slug], "answer")

        try:
            if answer != "update":
                begin()
            if plan:
                self._keep_copy_unlocked(slug, *plan, revision)
            elif answer == "update":
                self.update_skill(slug, allow_network=allow_network, expected_revision=revision, before_write=begin)
                if tidy["ask"] == "copies":
                    updated = inspect_skill_dir(self.store_dir / slug)["digest"]
                    self._keep_copy_unlocked(slug, *self._keep_plan(slug, updated, everywhere=True), None)
            left = self._skill_row(slug)["tidy"]
            if left and left["kind"] != "update" and left["ask"] != "copies":
                self._apply_tidy_kind(slug, left["kind"], allow_network=allow_network)
                left = self._skill_row(slug)["tidy"]
            if left and "update" in left["kinds"]:
                self.set_ignored(slug, True)
        except Exception as exc:  # noqa: BLE001 - put everything back, whatever broke
            # Only the first write checks the revision, so a stale one has changed nothing.
            if token and isinstance(exc, SkillsError) and "revision" in exc.extra:
                self._journal_discard(token)
                token = None
            self._roll_back(token, exc)
        self._journal_close(token, {slug: self._files_state(slug)})
        return {**self.snapshot(), "undo": {"token": token, "slug": slug, "kind": "answer"}}

    def tidy_plan(self) -> list[dict]:
        """What Sync all would do, skill by skill."""
        return [
            {"slug": item["slug"], "kinds": item["tidy"]["kinds"], "tidy": item["tidy"],
             "locallyModified": item["source"]["locallyModified"]}
            for item in self.snapshot()["skills"]
            if item["kind"] != "orc-plugin" and item["enabled"] and item["tidy"] and not item["ignored"]
        ]

    def tidy_all(
        self, *, allow_network: bool = True, expected_revision: int | None = None, leave_questions: bool = False,
    ) -> dict:
        """Fix every skill that needs tidying, with one Undo.

        leave_questions makes only the fixes with one right answer: a skill whose copies differ
        waits for answer_skill, and a project's own folder of a global skill stays its own. It
        also takes into the store each skill the `skills` CLI put there, so the next update
        check can cover it.
        """
        snap = self.snapshot()
        revision = snap["revision"] if expected_revision is None else expected_revision
        self._check_revision(revision)
        items = [
            item for item in snap["skills"]
            if item["kind"] != "orc-plugin" and item["enabled"] and item["tidy"] and not item["ignored"]
        ]
        adopt: list[dict] = []
        if leave_questions:
            items = [item for item in items if item["tidy"]["ask"] != "copies"]
            installs = self._cli_installs()
            adopt = [
                item for item in snap["skills"]
                if item["kind"] != "orc-plugin" and not item["managed"] and not item["tidy"]
                and item["scope"] == "global" and item["desiredTargets"] and item["slug"] in installs
            ]
        report: dict = {
            "fixed": [],
            "adopted": [],
            "linked": 0,
            "duplicatesRemoved": 0,
            "updated": [],
            "keptNewest": [],
            "skipped": {},
            "errors": {},
        }
        if not items and not adopt:
            return {**self.snapshot(), "tidyReport": report, "undo": None,
                    "syncReport": {"synced": [], "skippedConflicts": []}}

        token = self._journal_begin([item["slug"] for item in items + adopt], "sync-all")
        after: dict[str, str] = {}

        def fix(slug: str, kind: str) -> None:
            nonlocal revision
            # An update reads its source first, and can fail there with nothing changed.
            writing = kind != "update"

            def begin() -> None:
                nonlocal writing
                writing = True

            try:
                if kind == "adopt":
                    self.sync_skill(slug, link_projects=False, expected_revision=revision)
                else:
                    self._apply_tidy_kind(slug, kind, allow_network=allow_network, revision=revision,
                                          link_projects=not leave_questions, before_write=begin)
                revision += 1
            except SkillsError as exc:
                writing = writing and "revision" not in exc.extra
                raise
            finally:
                if writing:
                    after[slug] = self._files_state(slug)

        adopting = {item["slug"] for item in adopt}
        for item in adopt + items:
            slug = item["slug"]
            tidy = item["tidy"]
            applied = False
            try:
                if slug in adopting:
                    fix(slug, "adopt")
                    report["adopted"].append(slug)
                    continue
                # keep-newest relinks everything with copies cleaned up, so it also settles
                # duplicates and missing links; remove-duplicate settles missing links too.
                kind = next((kind for kind in ("keep-newest", "remove-duplicate", "link") if kind in tidy["kinds"]), None)
                if kind:
                    fix(slug, kind)
                    applied = True
                    if kind == "keep-newest":
                        report["keptNewest"].append(slug)
                    report["duplicatesRemoved"] += int(item.get("duplicateCount") or 0)
                    report["linked"] += len(tidy.get("missing") or []) + sum(
                        1 for p in item.get("projects") or [] if p["state"] == "missing"
                        and (p["configured"] or item["scope"] == "project" or not leave_questions)
                    )
                if "update" in tidy["kinds"]:
                    if not reachable(item["source"], allow_network):
                        report["skipped"][slug] = "Updates need the network, which is off here."
                    # Keeping the newest copy may just have put local edits in the store, so look again.
                    elif (self._skill_row(slug) if applied else item)["source"]["locallyModified"]:
                        report["skipped"][slug] = "It has local edits, so update it on its own."
                    else:
                        fix(slug, "update")
                        applied = True
                        report["updated"].append(slug)
            except (SkillsError, OSError) as exc:
                stale = isinstance(exc, SkillsError) and "revision" in exc.extra
                if stale and not after:
                    self._journal_discard(token)
                    raise
                report["errors"][slug] = failure_reason(exc)
                if stale:
                    # Someone else is changing skills. What is done stays, with its Undo; the rest waits.
                    break
            if applied and slug not in report["errors"]:
                report["fixed"].append(slug)
        if after:
            self._journal_close(token, after)
        else:
            self._journal_discard(token)
        result = self.snapshot()
        result["tidyReport"] = report
        result["undo"] = {"token": token} if after else None
        result["syncReport"] = {"synced": list(report["fixed"]), "skippedConflicts": []}
        return result

    def set_ignored(self, slug: str, ignored: bool, *, expected_revision: int | None = None) -> dict:
        slug = validate_slug(slug)
        if not isinstance(ignored, bool):
            raise invalid("ignored must be true or false.")
        self._check_revision(expected_revision)
        fingerprint = None
        if ignored:
            tidy = self._skill_row(slug)["tidy"]
            if not tidy:
                raise invalid(f"{slug} has nothing to fix, so there is nothing to ignore.")
            fingerprint = tidy["fingerprint"]
        with self._lock(expected_revision) as state:
            ignored_map = state.setdefault("ignored", {})
            if fingerprint:
                ignored_map[slug] = fingerprint
            else:
                ignored_map.pop(slug, None)
            self._save_state_unlocked(state)
        return self.snapshot()

    def configure_skill(
        self,
        slug: str,
        *,
        enabled: bool | None = None,
        scope: str | None = None,
        target_mode: str | None = None,
        targets: list[str] | None = None,
        excluded_targets: list[str] | None = None,
        projects: list[str] | None = None,
        source_url: str | None = None,
        expected_revision: int | None = None,
    ) -> dict:
        slug = validate_slug(slug)
        if scope is not None and scope not in ("global", "project"):
            raise invalid("Scope must be 'global' or 'project'.")
        if target_mode is not None and target_mode not in ("global", "custom"):
            raise invalid("Target mode must be 'global' or 'custom'.")
        if enabled is not None and not isinstance(enabled, bool):
            raise invalid("enabled must be true or false.")
        if enabled is not None and all(value is None for value in (scope, target_mode, targets, excluded_targets, projects, source_url)):
            with self._lock(expected_revision) as state:
                self._set_skill_enabled(slug, enabled, state)
            return self.detail(slug)

        with self._lock(expected_revision) as state:
            target_list = self.discover_targets()
            project_list = self.discover_projects()
            valid_targets = {t["id"] for t in target_list}
            valid_projects = {p["id"] for p in project_list}
            inferred_scope, inferred_projects = self._infer_unmanaged_scope(slug, target_list, project_list)

            canonical = self.store_dir / slug
            if not (canonical / "SKILL.md").is_file():
                snap = self.snapshot()
                existing = next((s for s in snap["skills"] if s["slug"] == slug and s["kind"] != "orc-plugin"), None)
                if existing is None:
                    raise not_found(f"There is no manageable skill called {slug}.")
                primary = self._resolve_primary_dir(slug, existing)
                if primary is None:
                    raise invalid(f"Cannot configure {slug} without a valid SKILL.md.")
                insp = self._stage_into_store(slug, primary)
            else:
                insp = inspect_skill_dir(canonical)

            now = utc_now()
            record = dict(state["skills"].get(slug) or {
                "slug": slug,
                "scope": inferred_scope,
                "projects": inferred_projects,
                "enabled": True,
                "targetMode": "global",
                "targets": [],
                "excludedTargets": [],
                "source": {"kind": "adopted", "installedDigest": insp["digest"]},
                "createdAt": now,
            })

            if enabled is not None:
                record["enabled"] = enabled
            if scope is not None:
                record["scope"] = scope
            if target_mode is not None:
                record["targetMode"] = target_mode
            if targets is not None:
                if not isinstance(targets, list) or any(not isinstance(t, str) or t not in valid_targets for t in targets):
                    raise invalid("Unknown target instance in targets.")
                record["targets"] = list(dict.fromkeys(targets))
            if excluded_targets is not None:
                if not isinstance(excluded_targets, list) or any(not isinstance(t, str) or t not in valid_targets for t in excluded_targets):
                    raise invalid("Unknown target instance in excludedTargets.")
                record["excludedTargets"] = list(dict.fromkeys(excluded_targets))
            if projects is not None:
                if not isinstance(projects, list) or any(not isinstance(p, str) or p not in valid_projects for p in projects):
                    raise invalid("Unknown Orc project in projects.")
                record["projects"] = list(dict.fromkeys(projects))
            if source_url is not None:
                clean_src = source_url.strip()
                if not clean_src:
                    record["source"] = {"kind": "created", "installedDigest": insp["digest"]}
                else:
                    parsed = parse_source_input(clean_src, self.home)
                    record["source"] = {
                        **parsed,
                        "installedDigest": insp["digest"],
                        "updateAvailable": False,
                        "checkError": None,
                    }

            record["updatedAt"] = now
            state["skills"][slug] = record
            self._materialize_skill_links(slug, record, state, remove_unwanted_copies=True)
            self._save_state_unlocked(state)
        return self.detail(slug)

    def save_skill_markdown(
        self,
        slug: str,
        text: str,
        *,
        base_digest: str | None = None,
        expected_revision: int | None = None,
    ) -> dict:
        slug = validate_slug(slug)
        if not isinstance(text, str) or not text.strip():
            raise invalid("SKILL.md cannot be empty.")
        normalized = ensure_skill_markdown(text, slug)

        with self._lock(expected_revision) as state:
            target_list = self.discover_targets()
            project_list = self.discover_projects()
            inferred_scope, inferred_projects = self._infer_unmanaged_scope(slug, target_list, project_list)
            canonical = self.store_dir / slug
            if not (canonical / "SKILL.md").is_file():
                snap = self.snapshot()
                existing = next((s for s in snap["skills"] if s["slug"] == slug and s["kind"] != "orc-plugin"), None)
                if existing is None:
                    raise not_found(f"There is no manageable skill called {slug}.")
                primary = self._resolve_primary_dir(slug, existing)
                if primary is None:
                    raise not_found(f"{slug} has no files on disk.")
                before_raw = inspect_skill_dir(primary)
                if base_digest and before_raw and before_raw["digest"] != base_digest:
                    raise conflict("This skill changed on disk while you were editing. Reload before saving.", currentDigest=before_raw["digest"])
                staged_before = self._stage_into_store(slug, primary)
            else:
                before = inspect_skill_dir(canonical)
                if base_digest and before and before["digest"] != base_digest:
                    raise conflict("This skill changed on disk while you were editing. Reload before saving.", currentDigest=before["digest"])
                staged_before = before

            self._backup_path(canonical, slug, "edit")
            atomic_write_bytes(canonical / "SKILL.md", normalized.encode("utf-8"), 0o644)
            after = inspect_skill_dir(canonical)

            now = utc_now()
            record = dict(state["skills"].get(slug) or {
                "slug": slug,
                "scope": inferred_scope,
                "projects": inferred_projects,
                "enabled": True,
                "targetMode": "global",
                "targets": [],
                "excludedTargets": [],
                "source": {"kind": "adopted"},
                "createdAt": now,
            })
            source_meta = dict(record.get("source") or {})
            if not has_upstream(source_meta):
                source_meta["installedDigest"] = after["digest"]
            elif not source_meta.get("installedDigest") and staged_before:
                source_meta["installedDigest"] = staged_before["digest"]
            record["source"] = source_meta
            record["updatedAt"] = now
            state["skills"][slug] = record
            self._materialize_skill_links(slug, record, state, remove_unwanted_copies=False)
            self._save_state_unlocked(state)
        return self.detail(slug)

    def create_skill(
        self,
        *,
        name: str,
        description: str = "",
        body: str = "",
        scope: str = "global",
        targets: list[str] | None = None,
        projects: list[str] | None = None,
        expected_revision: int | None = None,
    ) -> dict:
        if not isinstance(name, str) or not name.strip():
            raise invalid("Give the new skill a name.")
        slug = slugify(name)
        if scope not in ("global", "project"):
            raise invalid("Scope must be 'global' or 'project'.")
        desc = (description or "").strip() or f"Workflow instructions for {name.strip()}."
        content = body.strip() if isinstance(body, str) and body.strip() else f"# {name.strip()}\n\nAdd instructions for when and how to run `{slug}`.\n"
        full_md = ensure_skill_markdown(
            f'---\nname: {slug}\ndescription: "{desc.replace(chr(34), "")}"\n---\n\n{content}\n',
            slug,
            desc,
        )

        with self._lock(expected_revision) as state:
            if slug in state["skills"] or (self.store_dir / slug).exists():
                raise conflict(f"A skill called {slug} already exists.")
            valid_targets = {t["id"] for t in self.discover_targets()}
            valid_projects = {p["id"] for p in self.discover_projects()}
            if targets is not None and any(t not in valid_targets for t in targets):
                raise invalid("Unknown target instance.")
            if projects is not None and any(p not in valid_projects for p in projects):
                raise invalid("Unknown project.")
            if scope == "project" and not projects:
                raise invalid("Pick at least one project for a project-scoped skill.")

            with tempfile.TemporaryDirectory(prefix=".new-skill-") as tmp:
                stage = Path(tmp)
                (stage / "SKILL.md").write_text(full_md, encoding="utf-8")
                insp = self._stage_into_store(slug, stage, backup_existing=False)

            now = utc_now()
            record = {
                "slug": slug,
                "scope": scope,
                "projects": list(dict.fromkeys(projects or [])),
                "enabled": True,
                "targetMode": "custom" if targets is not None else "global",
                "targets": list(dict.fromkeys(targets or [])),
                "excludedTargets": [],
                "source": {"kind": "created", "installedDigest": insp["digest"]},
                "createdAt": now,
                "updatedAt": now,
            }
            state["skills"][slug] = record
            self._materialize_skill_links(slug, record, state)
            self._save_state_unlocked(state)
        return {**self.snapshot(), "installedSlugs": [slug]}

    def delete_skill(self, slug: str, *, confirm: bool = False, expected_revision: int | None = None) -> dict:
        slug = validate_slug(slug)
        if confirm is not True:
            raise invalid("Removing a skill requires confirm: true.")
        with self._lock(expected_revision) as state:
            owned_links = self._plugin_owned_links()
            targets = self.discover_targets()
            projects = self.discover_projects()
            for t in targets:
                if self._plugin_owner_for(Path(t["skillsDir"]) / slug, owned_links) and slug not in state["skills"]:
                    raise conflict(f"{slug} comes with an Orc plugin and goes with it, so Skills cannot remove it.")

            store_entry = self.store_dir / slug
            link_paths = [Path(t["skillsDir"]) / slug for t in targets]
            for proj in projects:
                for key in ("agentsSkillsDir", "claudeSkillsDir"):
                    link_paths.append(Path(proj[key]) / slug)
            link_paths = [p for p in dict.fromkeys(link_paths) if p.exists() or p.is_symlink()]
            found_any = slug in state["skills"] or store_entry.exists() or bool(link_paths)
            if not found_any:
                raise not_found(f"There is no skill called {slug}.")

            stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
            token = f"{stamp}-{slug}-removed-{secrets.token_hex(4)}"
            removal_dir = self.trash_dir / token
            removal_dir.mkdir(parents=True)

            # Back everything up and write the manifest before removing anything.
            removable: list[Path] = []
            entries: list[dict] = []
            for link_path in link_paths:
                if self._plugin_owner_for(link_path, owned_links):
                    continue
                if link_path.is_symlink():
                    entries.append({"path": str(link_path), "kind": "symlink", "target": os.readlink(link_path)})
                else:
                    backup = f"copies/{len(entries)}"
                    dest = removal_dir / backup
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    if link_path.is_dir():
                        shutil.copytree(link_path, dest, symlinks=True)
                    else:
                        shutil.copy2(link_path, dest)
                    entries.append({"path": str(link_path), "kind": "copy", "backup": backup})
                removable.append(link_path)

            store_backed_up = store_entry.is_dir() and not store_entry.is_symlink()
            if store_backed_up:
                shutil.copytree(store_entry, removal_dir / "store", symlinks=True)
            record = state["skills"].get(slug)
            atomic_write_json(removal_dir / "removal.json", {
                "version": 1,
                "slug": slug,
                "removedAt": utc_now(),
                "record": json.loads(json.dumps(record)) if isinstance(record, dict) else None,
                "store": store_backed_up,
                "entries": entries,
            })

            for link_path in removable:
                if link_path.is_symlink() or not link_path.is_dir():
                    link_path.unlink(missing_ok=True)
                else:
                    shutil.rmtree(link_path)
            if store_entry.exists() or store_entry.is_symlink():
                if store_entry.is_symlink() or store_entry.is_file():
                    store_entry.unlink()
                else:
                    shutil.rmtree(store_entry)

            state["skills"].pop(slug, None)
            self._save_state_unlocked(state)
        return {**self.snapshot(), "removal": {"token": token, "slug": slug}}

    def restore_skill(self, slug: str, token: str, *, expected_revision: int | None = None) -> dict:
        slug = validate_slug(slug)
        if not isinstance(token, str) or not REMOVAL_TOKEN_RE.fullmatch(token):
            raise invalid("That removal token is not valid.")
        trash_root = self.trash_dir.resolve() if self.trash_dir.exists() else None
        removal_dir = self.trash_dir / token
        if trash_root is None or removal_dir.is_symlink() or not removal_dir.is_dir():
            raise not_found("That removal can no longer be undone.")
        if removal_dir.resolve().parent != trash_root:
            raise invalid("That removal token is not valid.")
        try:
            manifest = json.loads((removal_dir / "removal.json").read_text(encoding="utf-8"))
        except FileNotFoundError:
            raise not_found("That removal can no longer be undone.") from None
        except (OSError, ValueError):
            raise invalid("That removal record is unreadable.") from None
        if not isinstance(manifest, dict) or manifest.get("version") != 1:
            raise invalid("That removal record is unreadable.")
        if manifest.get("slug") != slug:
            raise invalid(f"That removal is not for {slug}.")
        record = manifest.get("record")
        if record is not None and not isinstance(record, dict):
            raise invalid("That removal record is unreadable.")
        entries = manifest.get("entries")
        if not isinstance(entries, list):
            raise invalid("That removal record is unreadable.")
        for entry in entries:
            path = entry.get("path") if isinstance(entry, dict) else None
            if not isinstance(path, str) or not os.path.isabs(path) or Path(path).name != slug:
                raise invalid("That removal record is unreadable.")
            if entry.get("kind") == "symlink":
                if not isinstance(entry.get("target"), str) or not entry["target"]:
                    raise invalid("That removal record is unreadable.")
            elif entry.get("kind") == "copy":
                backup = entry.get("backup")
                if not isinstance(backup, str) or not re.fullmatch(r"copies/\d+", backup) or not (removal_dir / backup).exists():
                    raise invalid("That removal record is unreadable.")
            else:
                raise invalid("That removal record is unreadable.")
        store_backup = removal_dir / "store"
        if manifest.get("store") and not store_backup.is_dir():
            raise invalid("That removal record is unreadable.")

        with self._lock(expected_revision) as state:
            store_entry = self.store_dir / slug
            blocked = []
            if slug in state["skills"]:
                blocked.append(f"{slug} is already managed")
            if store_entry.exists() or store_entry.is_symlink():
                blocked.append(str(store_entry))
            for entry in entries:
                path = Path(entry["path"])
                if path.exists() or path.is_symlink():
                    blocked.append(str(path))
            if blocked:
                raise conflict(f"Cannot undo removing {slug}; something is already in its place.", paths=blocked)

            if manifest.get("store"):
                store_entry.parent.mkdir(parents=True, exist_ok=True)
                shutil.copytree(store_backup, store_entry, symlinks=True)
            for entry in entries:
                path = Path(entry["path"])
                if entry["kind"] == "symlink":
                    atomic_symlink(entry["target"], path)
                    continue
                source = removal_dir / entry["backup"]
                path.parent.mkdir(parents=True, exist_ok=True)
                if source.is_dir() and not source.is_symlink():
                    shutil.copytree(source, path, symlinks=True)
                else:
                    shutil.copy2(source, path, follow_symlinks=False)
            if record is not None:
                state["skills"][slug] = record
            self._save_state_unlocked(state)
        return self.snapshot()

    def update_settings(
        self,
        *,
        default_targets: list[str] | None = None,
        auto_sync_new_accounts: bool | None = None,
        update_check_interval: str | None = None,
        apply_to_global_skills: bool = False,
        cared_targets: list[str] | None = None,
        expected_revision: int | None = None,
    ) -> dict:
        with self._lock(expected_revision) as state:
            valid_ids = {t["id"] for t in self.discover_targets()}
            if cared_targets is not None:
                # Choosing the harnesses you care about only saves the choice; it moves no links.
                if not isinstance(cared_targets, list) or any(not isinstance(t, str) or t not in valid_ids for t in cared_targets):
                    raise invalid("Unknown target instance in caredTargets.")
                state["settings"]["defaultTargets"] = list(dict.fromkeys(cared_targets))
                state["settings"]["knownTargets"] = sorted(set(state["settings"].get("knownTargets") or []) | valid_ids)
            if default_targets is not None:
                if not isinstance(default_targets, list) or any(not isinstance(t, str) or t not in valid_ids for t in default_targets):
                    raise invalid("Unknown target instance in defaultTargets.")
                state["settings"]["defaultTargets"] = list(dict.fromkeys(default_targets))
                state["settings"]["knownTargets"] = sorted(set(state["settings"].get("knownTargets") or []) | valid_ids)
            if auto_sync_new_accounts is not None:
                if not isinstance(auto_sync_new_accounts, bool):
                    raise invalid("autoSyncNewAccounts must be true or false.")
                state["settings"]["autoSyncNewAccounts"] = auto_sync_new_accounts
            if update_check_interval is not None:
                if update_check_interval not in INTERVAL_SECONDS:
                    raise invalid("Interval must be '6h', 'daily', 'weekly', or 'manual'.")
                state["settings"]["updateCheckInterval"] = update_check_interval
            state["settings"]["harnessesChosen"] = True

            if apply_to_global_skills and default_targets is not None:
                for slug, record in state["skills"].items():
                    if record.get("targetMode", "global") == "global" and (self.store_dir / slug / "SKILL.md").is_file():
                        self._materialize_skill_links(slug, record, state, remove_unwanted_copies=True)

            self._save_state_unlocked(state)
        return self.snapshot()

    def _run_git(self, *args: str) -> bytes:
        if not shutil.which("git"):
            raise SkillsError("Git is not installed on this device.", 503, "git_missing")
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env.update(GIT_TERMINAL_PROMPT="0", GIT_CONFIG_NOSYSTEM="1")
        try:
            proc = subprocess.run(
                ["git", "-c", "core.hooksPath=/dev/null", "-c", "protocol.ext.allow=never", *args],
                env=env, capture_output=True, stdin=subprocess.DEVNULL, timeout=GIT_TIMEOUT_SECONDS,
            )
        except subprocess.TimeoutExpired as exc:
            raise SkillsError("Git timed out while reading the skill repository.", 504, "git_timeout") from exc
        if proc.returncode != 0:
            err = (proc.stderr.decode("utf-8", errors="replace").strip().splitlines() or ["Git command failed"])[-1]
            raise SkillsError(f"Git could not read that source: {err[:220]}", 400, "git_error")
        return proc.stdout

    def _extract_git_archive(self, repo_dir: Path, tree_spec: str, dest: Path) -> None:
        raw_tar = self._run_git("-C", str(repo_dir), "archive", "--format=tar", tree_spec)
        dest.mkdir(parents=True, exist_ok=True)
        total = 0
        count = 0
        with tarfile.open(fileobj=io.BytesIO(raw_tar), mode="r:") as archive:
            for member in archive.getmembers():
                clean_name = member.name.rstrip("/")
                if not clean_name or clean_name == ".":
                    continue
                rel = safe_rel_path(clean_name)
                target = (dest / rel).resolve()
                if not target.is_relative_to(dest.resolve()):
                    raise invalid("Archive entry escapes destination.")
                if member.isdir():
                    target.mkdir(parents=True, exist_ok=True)
                elif member.isfile():
                    count += 1
                    if count > SKILL_MAX_FILES:
                        raise invalid(f"Repository skill exceeds {SKILL_MAX_FILES} files.")
                    if member.size > SKILL_FILE_MAX_BYTES:
                        raise invalid(f"{rel.as_posix()} exceeds 2 MB.")
                    total += member.size
                    if total > SKILL_TOTAL_MAX_BYTES:
                        raise invalid("Repository skill exceeds 8 MB.")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    extracted = archive.extractfile(member)
                    data = extracted.read() if extracted else b""
                    target.write_bytes(data)
                    target.chmod(0o755 if (member.mode & 0o111) else 0o644)
                else:
                    raise invalid("Git skill package cannot contain symlinks or special files.")

    def _checkout_source(self, path: Path, slug: str) -> dict:
        """Where a skill in the user's own git checkout gets its updates, with what is published as its baseline.

        Work that is not pushed is a local edit. Counted as the installed version, it would be
        replaced by the older published one at the next update, without a question.
        """
        source = detect_local_git(path)
        if not source.get("gitUrl"):
            return source
        # No digest looks like this, so a checkout whose published version cannot be read counts as edited.
        source["installedDigest"] = f"unpublished:{source.get('installedCommit') or 'unknown'}"
        subdir = source["subdir"]
        root = Path(source["localPath"])
        for _part in PurePosixPath(subdir).parts:
            root = root.parent
        with contextlib.suppress(SkillsError, OSError), tempfile.TemporaryDirectory(prefix="orc-skill-published-") as tmp:
            published = self._run_git("-C", str(root), "merge-base", "HEAD", f"origin/{source['ref']}").decode().strip()
            stage = Path(tmp) / "skill"
            self._extract_git_archive(root, f"{published}:{subdir}" if subdir else published, stage)
            skill_md = stage / "SKILL.md"
            skill_md.write_text(
                ensure_skill_markdown(skill_md.read_text(encoding="utf-8", errors="replace"), slug), encoding="utf-8",
            )
            source["installedDigest"] = inspect_skill_dir(stage)["digest"]
        return source

    def _discover_skills_in_tree(self, root: Path) -> list[dict]:
        """Find every directory containing SKILL.md inside a cloned/local tree."""
        candidates: list[dict] = []
        if (root / "SKILL.md").is_file() and not (root / "SKILL.md").is_symlink():
            insp = inspect_skill_dir(root)
            if insp:
                candidates.append({"subdir": "", "slug": slugify(insp["name"] or root.name), **insp})
        for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
            dirnames[:] = sorted(
                d for d in dirnames
                if d not in IGNORED_NAMES and not d.startswith(".") and not (Path(dirpath) / d).is_symlink()
            )
            current = Path(dirpath)
            if current == root:
                continue
            if "SKILL.md" in filenames and not (current / "SKILL.md").is_symlink():
                rel = current.relative_to(root).as_posix()
                insp = inspect_skill_dir(current)
                if insp:
                    candidates.append({
                        "subdir": rel,
                        "slug": slugify(current.name if current.name != "skills" else (insp["name"] or "skill")),
                        **insp,
                    })
                # A skill's own subdirectories (examples/, references/) are part of that skill, not nested skills.
                dirnames[:] = []
        return candidates

    def _resolve_github_ref_and_path(self, git_url: str, ref_and_path: list[str], github_mode: str | None) -> tuple[str, str, bool]:
        """Split a GitHub /tree/<ref>/<subdir> URL accurately even when branch names contain slashes."""
        refs_raw = self._run_git("ls-remote", "--heads", "--tags", git_url).decode("utf-8", errors="replace").splitlines()
        known_refs: set[str] = set()
        for line in refs_raw:
            parts = line.split("\t", 1)
            if len(parts) != 2:
                continue
            ref_name = parts[1].strip().removesuffix("^{}")
            for prefix in ("refs/heads/", "refs/tags/"):
                if ref_name.startswith(prefix):
                    known_refs.add(ref_name[len(prefix):])
        ordered_refs = sorted(known_refs, key=lambda item: len(item.split("/")), reverse=True)
        joined = "/".join(ref_and_path)
        chosen_ref = ref_and_path[0]
        rest = "/".join(ref_and_path[1:])
        matched_named_ref = False
        for candidate in ordered_refs:
            if joined == candidate:
                chosen_ref, rest, matched_named_ref = candidate, "", True
                break
            if joined.startswith(candidate + "/"):
                chosen_ref = candidate
                rest = joined[len(candidate) + 1:]
                matched_named_ref = True
                break
        if github_mode == "blob" and rest.lower().endswith(".md"):
            parent = PurePosixPath(rest).parent.as_posix()
            rest = "" if parent == "." else parent
        return chosen_ref, rest.strip("/"), matched_named_ref

    def install_from_input(
        self,
        raw_input: str,
        *,
        selected_subdirs: list[str] | None = None,
        slug_override: str | None = None,
        scope: str = "global",
        targets: list[str] | None = None,
        projects: list[str] | None = None,
        overwrite: bool = True,
        allow_network: bool = True,
        expected_revision: int | None = None,
    ) -> dict:
        if scope not in ("global", "project"):
            raise invalid("Scope must be 'global' or 'project'.")
        parsed = parse_source_input(raw_input, self.home)
        kind = parsed["kind"]

        if kind in ("github", "git", "url") and not allow_network and not str(parsed.get("gitUrl") or "").startswith("file://"):
            raise SkillsError("Network installs are disabled in this preview.", 403, "network_disabled")

        staged_items: list[tuple[str, Path, dict]] = []
        with tempfile.TemporaryDirectory(prefix="orc-skill-install-") as tmp_str:
            tmp = Path(tmp_str)

            if kind == "url":
                raw_url = parsed["rawUrl"]
                body = self._fetch_url(raw_url)
                text = body.decode("utf-8", errors="replace")
                fields, _ = parse_frontmatter(text)
                url_name = PurePosixPath(urllib.parse.urlsplit(raw_url).path).stem
                if url_name.upper() == "SKILL":
                    parts = [p for p in PurePosixPath(urllib.parse.urlsplit(raw_url).path).parts if p not in ("/", "")]
                    url_name = parts[-2] if len(parts) >= 2 else "downloaded-skill"
                derived_slug = slugify(slug_override or parsed.get("skillHint") or fields.get("name") or url_name)
                stage_dir = tmp / derived_slug
                stage_dir.mkdir(parents=True, exist_ok=True)
                (stage_dir / "SKILL.md").write_text(ensure_skill_markdown(text, derived_slug), encoding="utf-8")
                staged_items.append((derived_slug, stage_dir, {
                    "kind": "url",
                    "input": parsed["input"],
                    "rawUrl": raw_url,
                }))

            elif kind == "local":
                local_path = Path(parsed["localPath"]).expanduser()
                if not local_path.exists():
                    raise not_found(f"Local path does not exist: {local_path}")
                resolved = local_path.resolve()
                if resolved.is_file():
                    if resolved.suffix.lower() != ".md":
                        raise invalid("Local file must be a SKILL.md or markdown file.")
                    text = resolved.read_text(encoding="utf-8", errors="replace")
                    fields, _ = parse_frontmatter(text)
                    base_name = resolved.parent.name if resolved.name.upper() == "SKILL.MD" else resolved.stem
                    derived_slug = slugify(slug_override or parsed.get("skillHint") or fields.get("name") or base_name)
                    stage_dir = tmp / derived_slug
                    stage_dir.mkdir(parents=True, exist_ok=True)
                    (stage_dir / "SKILL.md").write_text(ensure_skill_markdown(text, derived_slug), encoding="utf-8")
                    git_meta = self._checkout_source(resolved.parent, derived_slug)
                    staged_items.append((derived_slug, stage_dir, {
                        "kind": "local",
                        "input": parsed["input"],
                        "localPath": str(resolved),
                        **git_meta,
                    }))
                else:
                    found = self._discover_skills_in_tree(resolved)
                    if not found:
                        raise invalid(f"No SKILL.md found inside {local_path}.")
                    chosen = self._select_discovered_skills(found, parsed.get("skillHint"), selected_subdirs)
                    if chosen is None:
                        return {
                            "status": "choose_skills",
                            "source": parsed["input"],
                            "availableSkills": [
                                {"slug": c["slug"], "name": c["name"], "description": c["description"], "subdir": c["subdir"]}
                                for c in found
                            ],
                        }
                    for item in chosen:
                        sub_path = (resolved / item["subdir"]).resolve() if item["subdir"] else resolved
                        derived_slug = slugify(slug_override if (slug_override and len(chosen) == 1) else item["slug"])
                        git_meta = self._checkout_source(sub_path, derived_slug)
                        staged_items.append((derived_slug, sub_path, {
                            "kind": "local",
                            "input": parsed["input"],
                            "localPath": str(sub_path),
                            **git_meta,
                        }))

            else:
                git_url = parsed["gitUrl"]
                ref = parsed.get("ref") or "HEAD"
                subdir = (parsed.get("subdir") or "").strip("/")
                matched_named_ref = ref != "HEAD"
                if parsed.get("refAndPath"):
                    ref, subdir, matched_named_ref = self._resolve_github_ref_and_path(
                        git_url, parsed["refAndPath"], parsed.get("githubMode")
                    )
                pinned_ref = bool(ref != "HEAD" and not matched_named_ref)
                picked = [s.strip("/") for s in (selected_subdirs or []) if s and s.strip("/")]
                if not subdir and len(picked) == 1 and "/" in picked[0]:
                    # One skill picked by its folder: read only that folder, so a
                    # large repository does not hit the file limit before the pick.
                    subdir = safe_rel_path(picked[0]).as_posix()

                clone_dir = tmp / "repo"
                clone_args = ["clone", "--no-checkout"]
                if not git_url.startswith("file://"):
                    clone_args.append("--filter=blob:none")
                    if ref == "HEAD" or matched_named_ref:
                        clone_args.extend(["--depth", "1"])
                if ref != "HEAD" and matched_named_ref:
                    clone_args.extend(["--branch", ref])
                clone_args.extend(["--", git_url, str(clone_dir)])
                self._run_git(*clone_args)

                commit_ref = f"origin/{ref}" if ref != "HEAD" else "HEAD"
                try:
                    commit = self._run_git("-C", str(clone_dir), "rev-parse", "--verify", f"{commit_ref}^{{commit}}").decode().strip()
                except SkillsError:
                    commit = self._run_git("-C", str(clone_dir), "rev-parse", "--verify", f"{ref}^{{commit}}").decode().strip()

                extracted_root = tmp / "extracted"
                if subdir:
                    safe_sub = safe_rel_path(subdir).as_posix()
                    self._extract_git_archive(clone_dir, f"{commit}:{safe_sub}", extracted_root)
                    if (extracted_root / "SKILL.md").is_file():
                        insp = inspect_skill_dir(extracted_root)
                        default_name = PurePosixPath(safe_sub).name
                        derived_slug = slugify(slug_override or parsed.get("skillHint") or (insp["name"] if insp else default_name) or default_name)
                        staged_items.append((derived_slug, extracted_root, {
                            "kind": kind,
                            "input": parsed["input"],
                            "gitUrl": git_url,
                            "ref": ref,
                            "pinnedRef": pinned_ref,
                            "subdir": safe_sub,
                            "installedCommit": commit,
                            "lastCheckedRepoCommit": commit,
                        }))
                    else:
                        found = self._discover_skills_in_tree(extracted_root)
                        if not found:
                            raise invalid(f"No SKILL.md found at {safe_sub} in {git_url}.")
                        chosen = self._select_discovered_skills(found, parsed.get("skillHint"), selected_subdirs)
                        if chosen is None:
                            return {
                                "status": "choose_skills",
                                "source": parsed["input"],
                                "availableSkills": [
                                    {
                                        "slug": c["slug"],
                                        "name": c["name"],
                                        "description": c["description"],
                                        "subdir": f"{safe_sub}/{c['subdir']}".strip("/"),
                                    }
                                    for c in found
                                ],
                            }
                        for item in chosen:
                            rel_from_repo = f"{safe_sub}/{item['subdir']}".strip("/")
                            sub_dir = (extracted_root / item["subdir"]) if item["subdir"] else extracted_root
                            derived_slug = slugify(slug_override if (slug_override and len(chosen) == 1) else item["slug"])
                            staged_items.append((derived_slug, sub_dir, {
                                "kind": kind,
                                "input": parsed["input"],
                                "gitUrl": git_url,
                                "ref": ref,
                                "pinnedRef": pinned_ref,
                                "subdir": rel_from_repo,
                                "installedCommit": commit,
                                "lastCheckedRepoCommit": commit,
                            }))
                else:
                    self._extract_git_archive(clone_dir, commit, extracted_root)
                    found = self._discover_skills_in_tree(extracted_root)
                    if not found:
                        raise invalid(f"No SKILL.md found in {git_url}.")
                    chosen = self._select_discovered_skills(found, parsed.get("skillHint"), selected_subdirs)
                    if chosen is None:
                        return {
                            "status": "choose_skills",
                            "source": parsed["input"],
                            "availableSkills": [
                                {"slug": c["slug"], "name": c["name"], "description": c["description"], "subdir": c["subdir"]}
                                for c in found
                            ],
                        }
                    repo_fallback = parsed.get("repo") or PurePosixPath(urllib.parse.urlsplit(git_url).path).stem or "skill"
                    for item in chosen:
                        sub_dir = (extracted_root / item["subdir"]) if item["subdir"] else extracted_root
                        fallback_slug = item["slug"] if item["subdir"] else slugify(item["name"] or repo_fallback)
                        derived_slug = slugify(slug_override if (slug_override and len(chosen) == 1) else fallback_slug)
                        staged_items.append((derived_slug, sub_dir, {
                            "kind": kind,
                            "input": parsed["input"],
                            "gitUrl": git_url,
                            "ref": ref,
                            "pinnedRef": pinned_ref,
                            "subdir": item["subdir"],
                            "installedCommit": commit,
                            "lastCheckedRepoCommit": commit,
                        }))

            with self._lock(expected_revision) as state:
                valid_targets = {t["id"] for t in self.discover_targets()}
                valid_projects = {p["id"] for p in self.discover_projects()}
                if targets is not None and any(t not in valid_targets for t in targets):
                    raise invalid("Unknown target instance.")
                if projects is not None and any(p not in valid_projects for p in projects):
                    raise invalid("Unknown project.")
                if scope == "project" and not projects:
                    raise invalid("Pick at least one project when installing a project-scoped skill.")

                owned_links = self._plugin_owned_links()
                installed_slugs: list[str] = []
                now = utc_now()

                for slug, src_dir, src_meta in staged_items:
                    for t in self.discover_targets():
                        if self._plugin_owner_for(Path(t["skillsDir"]) / slug, owned_links) and slug not in state["skills"]:
                            raise conflict(f"{slug} collides with an Orc plugin skill.")
                    if not overwrite and (slug in state["skills"] or (self.store_dir / slug).exists()):
                        raise conflict(f"Skill {slug} is already installed.")
                    insp = self._stage_into_store(slug, src_dir)
                    existing = state["skills"].get(slug) or {}
                    record = {
                        "slug": slug,
                        "scope": scope,
                        "projects": list(dict.fromkeys(projects if projects is not None else (existing.get("projects") or []))),
                        "enabled": True,
                        "targetMode": "custom" if targets is not None else (existing.get("targetMode") or "global"),
                        "targets": list(dict.fromkeys(targets if targets is not None else (existing.get("targets") or []))),
                        "excludedTargets": list(existing.get("excludedTargets") or []) if targets is None else [],
                        "source": {
                            "installedDigest": insp["digest"],
                            **src_meta,
                            "remoteCommit": src_meta.get("installedCommit"),
                            "remoteDigest": insp["digest"],
                            "remoteSummary": None,
                            "updateAvailable": False,
                            "lastCheckedAt": now,
                            "lastUpdatedAt": now,
                            "checkError": None,
                        },
                        "createdAt": existing.get("createdAt") or now,
                        "updatedAt": now,
                    }
                    state["skills"][slug] = record
                    self._materialize_skill_links(slug, record, state, remove_unwanted_copies=True)
                    installed_slugs.append(slug)

                self._save_state_unlocked(state)

        return {"status": "installed", **self.snapshot(), "installedSlugs": installed_slugs}

    @staticmethod
    def _select_discovered_skills(found: list[dict], skill_hint: str | None, selected_subdirs: list[str] | None) -> list[dict] | None:
        if selected_subdirs is not None:
            wanted = {s.strip("/") for s in selected_subdirs if isinstance(s, str)}
            picked = [item for item in found if item["subdir"].strip("/") in wanted or item["slug"] in wanted]
            if not picked:
                raise invalid("None of the selected skills matched that repository.")
            return picked
        if skill_hint:
            hint_slug = slugify(skill_hint)
            picked = [
                item for item in found
                if item["slug"] == hint_slug
                or slugify(item["name"]) == hint_slug
                or PurePosixPath(item["subdir"]).name.lower() == skill_hint.lower()
            ]
            if picked:
                return [picked[0]]
            raise not_found(f"Could not find a skill matching '{skill_hint}' in that repository.")
        if len(found) == 1:
            return found
        return None

    def update_due(self, now_ts: float | None = None) -> bool:
        state = self._read_state_unlocked()
        interval_key = state["settings"].get("updateCheckInterval") or "daily"
        seconds = INTERVAL_SECONDS.get(interval_key)
        if seconds is None:
            return False
        last_ts = parse_iso(state["settings"].get("lastUpdateCheckAt"))
        if last_ts is None:
            return True
        current = time.time() if now_ts is None else now_ts
        return (current - last_ts) >= seconds

    def _probe_single_source(
        self,
        slug: str,
        source: dict,
        baseline_digest: str | None,
        *,
        current_store_digest: str | None = None,
        allow_network: bool,
    ) -> dict:
        now = utc_now()
        updated = dict(source, lastCheckedAt=now, checkError=None)
        kind = source.get("kind")

        if source.get("gitUrl"):
            git_url = source["gitUrl"]
            if not reachable(source, allow_network):
                return source
            ref = source.get("ref") or "HEAD"
            if source.get("pinnedRef") or (ref != "HEAD" and re.fullmatch(r"[0-9a-fA-F]{40}", ref)):
                updated.update(updateAvailable=False, remoteSummary=None)
                return updated
            ls_out = self._run_git("ls-remote", git_url, ref).decode("utf-8", errors="replace").splitlines()
            if not ls_out and ref != "HEAD":
                ls_out = self._run_git("ls-remote", git_url, f"refs/heads/{ref}", f"refs/tags/{ref}").decode("utf-8", errors="replace").splitlines()
            if not ls_out:
                raise SkillsError(f"Ref {ref} was not found on {git_url}.", 400, "missing_ref")
            remote_commit = ls_out[0].split()[0].strip()
            subdir = (source.get("subdir") or "").strip("/")

            if remote_commit == source.get("installedCommit") and not source.get("updateAvailable"):
                updated.update(remoteCommit=remote_commit, lastCheckedRepoCommit=remote_commit, updateAvailable=False, remoteSummary=None)
                return updated

            if subdir and remote_commit == source.get("lastCheckedRepoCommit") and "updateAvailable" in source:
                return updated

            with tempfile.TemporaryDirectory(prefix="orc-skill-check-") as tmp_str:
                clone_dir = Path(tmp_str) / "repo"
                clone_args = ["clone", "--no-checkout"]
                if not git_url.startswith("file://"):
                    clone_args.extend(["--filter=blob:none", "--depth", "5"])
                if ref != "HEAD":
                    clone_args.extend(["--branch", ref])
                clone_args.extend(["--", git_url, str(clone_dir)])
                self._run_git(*clone_args)

                stage_dir = Path(tmp_str) / "extracted"
                tree_spec = f"{remote_commit}:{safe_rel_path(subdir).as_posix()}" if subdir else remote_commit
                self._extract_git_archive(clone_dir, tree_spec, stage_dir)
                if not (stage_dir / "SKILL.md").is_file():
                    raise SkillsError("Upstream skill no longer contains SKILL.md.", 400, "upstream_missing_skill")
                normalized = ensure_skill_markdown((stage_dir / "SKILL.md").read_text(encoding="utf-8", errors="replace"), slug)
                (stage_dir / "SKILL.md").write_text(normalized, encoding="utf-8")
                remote_insp = inspect_skill_dir(stage_dir)
                remote_digest = remote_insp["digest"] if remote_insp else None

                log_cmd = ["-C", str(clone_dir), "log", "-1", "--format=%s", remote_commit]
                if subdir:
                    log_cmd.extend(["--", subdir])
                try:
                    summary_line = self._run_git(*log_cmd).decode("utf-8", errors="replace").strip() or None
                except SkillsError:
                    summary_line = None

                has_update = bool(
                    remote_digest
                    and baseline_digest
                    and remote_digest != baseline_digest
                    and remote_digest != current_store_digest
                )
                updated.update(
                    remoteCommit=remote_commit,
                    remoteDigest=remote_digest,
                    lastCheckedRepoCommit=remote_commit,
                    updateAvailable=has_update,
                    remoteSummary=summary_line if has_update else None,
                    installedCommit=remote_commit if not has_update else source.get("installedCommit"),
                )
                return updated

        if kind == "url" and source.get("rawUrl"):
            if not allow_network:
                return source
            body = self._fetch_url(source["rawUrl"])
            normalized = ensure_skill_markdown(body.decode("utf-8", errors="replace"), slug)
            with tempfile.TemporaryDirectory(prefix="orc-skill-urlcheck-") as tmp_str:
                stage = Path(tmp_str)
                (stage / "SKILL.md").write_text(normalized, encoding="utf-8")
                insp = inspect_skill_dir(stage)
                remote_digest = insp["digest"] if insp else None
            has_update = bool(
                remote_digest
                and baseline_digest
                and remote_digest != baseline_digest
                and remote_digest != current_store_digest
            )
            updated.update(
                remoteDigest=remote_digest,
                updateAvailable=has_update,
                remoteSummary="Upstream markdown changed" if has_update else None,
            )
            return updated

        if source.get("localPath"):
            local_p = Path(source["localPath"])
            if local_p.is_file() and local_p.suffix.lower() == ".md":
                text = ensure_skill_markdown(local_p.read_text(encoding="utf-8", errors="replace"), slug)
                with tempfile.TemporaryDirectory(prefix="orc-skill-loccheck-") as tmp_str:
                    stage = Path(tmp_str)
                    (stage / "SKILL.md").write_text(text, encoding="utf-8")
                    insp = inspect_skill_dir(stage)
                    remote_digest = insp["digest"] if insp else None
            elif local_p.is_dir():
                with tempfile.TemporaryDirectory(prefix="orc-skill-loccheck-") as tmp_str:
                    stage = Path(tmp_str) / "skill"
                    copy_skill_tree(local_p, stage)
                    (stage / "SKILL.md").write_text(
                        ensure_skill_markdown((stage / "SKILL.md").read_text(encoding="utf-8", errors="replace"), slug),
                        encoding="utf-8",
                    )
                    insp = inspect_skill_dir(stage)
                    remote_digest = insp["digest"] if insp else None
            else:
                return updated
            has_update = bool(
                remote_digest
                and baseline_digest
                and remote_digest != baseline_digest
                and remote_digest != current_store_digest
            )
            updated.update(
                remoteDigest=remote_digest,
                updateAvailable=has_update,
                remoteSummary="Source folder on disk has newer edits" if has_update else None,
            )
            return updated

        return updated

    def _cli_installs(self) -> dict[str, dict]:
        """What the `skills` CLI (`npx skills add`) recorded about each skill it installed for every agent."""
        try:
            data = json.loads((self.home / ".agents/.skill-lock.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        skills = data.get("skills") if isinstance(data, dict) else None
        if not isinstance(skills, dict):
            return {}
        return {slug: entry for slug, entry in skills.items() if SLUG_RE.fullmatch(slug) and isinstance(entry, dict)}

    def _cli_source(self, slug: str, entry: dict, store_copy: dict) -> dict | None:
        """The upstream a CLI install came from, or None when its record does not name one Orc can read."""
        folder = self.store_dir / slug
        recorded = entry.get("skillFolderHash")
        try:
            parsed = parse_source_input(entry.get("sourceUrl"), self.home)
            if parsed["kind"] == "local":
                root = Path(parsed["localPath"])
                found = next((path for path in (root / slug, root / "skills" / slug) if (path / "SKILL.md").is_file()), None)
                if found is None:
                    return None
                source = {"kind": "local", "input": str(found), "localPath": str(found)}
            elif parsed.get("gitUrl"):
                path = safe_rel_path(entry.get("skillPath"))
                ref = entry.get("ref") or "HEAD"
                if path.name != "SKILL.md" or not re.fullmatch(r"\w[\w./-]*", ref):
                    return None
                subdir = "" if path.parent.as_posix() == "." else path.parent.as_posix()
                shorthand = f"{parsed['owner']}/{parsed['repo']}" if parsed["kind"] == "github" else parsed["gitUrl"]
                source = {
                    "kind": parsed["kind"],
                    "input": f"{shorthand}/{subdir}" if subdir and parsed["kind"] == "github" else shorthand,
                    "gitUrl": parsed["gitUrl"], "ref": ref, "subdir": subdir,
                }
            else:
                return None
            untouched = matches_cli_hash(folder, recorded)
        except (SkillsError, OSError, TypeError):
            return None
        # A copy that is not what the CLI installed counts as edited, so its first update asks.
        return {**source, "installedDigest": store_copy["digest"] if untouched else f"cli:{recorded or 'unknown'}"}

    def check_updates(self, *, slug: str | None = None, allow_network: bool = True) -> dict:
        if slug is not None:
            slug = validate_slug(slug)
        state = self._read_state_unlocked()
        installs = self._cli_installs()
        candidates: list[tuple[str, dict, dict, str | None]] = []
        for s_slug, record in state["skills"].items():
            if slug is not None and s_slug != slug:
                continue
            saved = dict(record.get("source") or {})
            store_insp = inspect_skill_dir(self.store_dir / s_slug)
            src = saved
            # "adopted" is a skill Orc took in without knowing its source; one the user cleared is "created".
            if saved.get("kind") == "adopted" and not has_upstream(saved) and record.get("scope") != "project" \
                    and s_slug in installs and store_insp:
                src = {**saved, **(self._cli_source(s_slug, installs[s_slug], store_insp) or {})}
            if has_upstream(src):
                candidates.append((s_slug, saved, src, store_insp["digest"] if store_insp else None))

        def probe(candidate: tuple[str, dict, dict, str | None]) -> tuple[dict, str | None]:
            s_slug, _saved, src, store_digest = candidate
            try:
                return self._probe_single_source(
                    s_slug,
                    src,
                    src.get("installedDigest") or store_digest,
                    current_store_digest=store_digest,
                    allow_network=allow_network,
                ), None
            except (SkillsError, OSError) as exc:
                return dict(src, lastCheckedAt=utc_now(), checkError=str(exc)), f"{s_slug}: {exc}"

        # Each probe waits on the network and writes nothing, so they run side by side.
        with ThreadPoolExecutor(max_workers=UPDATE_PROBES_AT_ONCE) as pool:
            probed = list(pool.map(probe, candidates))
        probed_results = {found[0]: (found[1], updated) for found, (updated, _error) in zip(candidates, probed)}
        errors = [error for _updated, error in probed if error]

        with self._lock() as locked:
            now = utc_now()
            if slug is None:
                locked["settings"]["lastUpdateCheckAt"] = now
                locked["settings"]["lastUpdateCheckError"] = "; ".join(errors)[:300] if errors else None
            for s_slug, (orig_src, updated_src) in probed_results.items():
                if s_slug not in locked["skills"]:
                    continue
                cur_src = locked["skills"][s_slug].get("source") or {}
                if cur_src.get("installedDigest") == orig_src.get("installedDigest") and cur_src.get("input") == orig_src.get("input"):
                    locked["skills"][s_slug]["source"] = updated_src
            self._save_state_unlocked(locked)

        snap = self.snapshot()
        snap["checkedCount"] = len(probed_results)
        return snap

    def _commit_updated_skill(
        self,
        slug: str,
        stage_dir: Path,
        src: dict,
        *,
        commit: str | None = None,
        expected_revision: int | None = None,
        before_write: Callable[[], None] | None = None,
    ) -> dict:
        with self._lock(expected_revision) as locked:
            if slug not in locked["skills"]:
                raise not_found(f"Skill {slug} was removed while updating.")
            if before_write:
                before_write()
            insp = self._stage_into_store(slug, stage_dir)
            now = utc_now()
            rec = locked["skills"][slug]
            base_src = dict(rec.get("source") or src)
            updated_source = {
                **base_src,
                "installedDigest": insp["digest"],
                "remoteDigest": insp["digest"],
                "remoteSummary": None,
                "updateAvailable": False,
                "lastCheckedAt": now,
                "lastUpdatedAt": now,
                "checkError": None,
            }
            if commit is not None:
                updated_source.update(
                    installedCommit=commit,
                    remoteCommit=commit,
                    lastCheckedRepoCommit=commit,
                )
            rec["source"] = updated_source
            rec["updatedAt"] = now
            self._materialize_skill_links(slug, rec, locked)
            self._save_state_unlocked(locked)
        return self.snapshot()

    def update_skill(
        self, slug: str, *, allow_network: bool = True, expected_revision: int | None = None,
        before_write: Callable[[], None] | None = None,
    ) -> dict:
        """Put the source's version in the store. before_write runs once it is read and about to replace the old one."""
        slug = validate_slug(slug)
        write = functools.partial(self._commit_updated_skill, expected_revision=expected_revision, before_write=before_write)
        state = self._read_state_unlocked()
        record = state["skills"].get(slug)
        if record is None:
            raise not_found(f"Skill {slug} is not registered for updates; sync or attach a source link first.")
        src = record.get("source") or {}

        if src.get("gitUrl"):
            git_url = src["gitUrl"]
            if not reachable(src, allow_network):
                raise SkillsError("Network updates are disabled in this preview.", 403, "network_disabled")
            ref = src.get("ref") or "HEAD"
            is_pinned = bool(src.get("pinnedRef") or (ref != "HEAD" and re.fullmatch(r"[0-9a-fA-F]{40}", ref)))
            subdir = (src.get("subdir") or "").strip("/")
            with tempfile.TemporaryDirectory(prefix="orc-skill-update-") as tmp_str:
                tmp = Path(tmp_str)
                clone_dir = tmp / "repo"
                clone_args = ["clone", "--no-checkout"]
                if not git_url.startswith("file://"):
                    clone_args.append("--filter=blob:none")
                    if not is_pinned:
                        clone_args.extend(["--depth", "1"])
                if ref != "HEAD" and not is_pinned:
                    clone_args.extend(["--branch", ref])
                clone_args.extend(["--", git_url, str(clone_dir)])
                self._run_git(*clone_args)
                commit_ref = f"origin/{ref}" if (ref != "HEAD" and not is_pinned) else ref
                try:
                    commit = self._run_git("-C", str(clone_dir), "rev-parse", "--verify", f"{commit_ref}^{{commit}}").decode().strip()
                except SkillsError:
                    commit = self._run_git("-C", str(clone_dir), "rev-parse", "--verify", f"{ref}^{{commit}}").decode().strip()
                extracted = tmp / "extracted"
                tree_spec = f"{commit}:{safe_rel_path(subdir).as_posix()}" if subdir else commit
                self._extract_git_archive(clone_dir, tree_spec, extracted)
                if not (extracted / "SKILL.md").is_file():
                    raise SkillsError("Upstream skill no longer contains SKILL.md.", 400, "upstream_missing_skill")
                return write(slug, extracted, src, commit=commit)

        if src.get("rawUrl"):
            if not allow_network:
                raise SkillsError("Network updates are disabled in this preview.", 403, "network_disabled")
            body = self._fetch_url(src["rawUrl"])
            text = body.decode("utf-8", errors="replace")
            with tempfile.TemporaryDirectory(prefix="orc-skill-urlupd-") as tmp_str:
                stage = Path(tmp_str)
                (stage / "SKILL.md").write_text(ensure_skill_markdown(text, slug), encoding="utf-8")
                return write(slug, stage, src)

        if src.get("localPath"):
            local_p = Path(src["localPath"])
            if not local_p.exists():
                raise not_found(f"Source path no longer exists: {local_p}")
            with tempfile.TemporaryDirectory(prefix="orc-skill-locupd-") as tmp_str:
                stage = Path(tmp_str) / "skill"
                if local_p.is_file():
                    stage.mkdir(parents=True, exist_ok=True)
                    text = local_p.read_text(encoding="utf-8", errors="replace")
                    (stage / "SKILL.md").write_text(ensure_skill_markdown(text, slug), encoding="utf-8")
                else:
                    copy_skill_tree(local_p, stage)
                return write(slug, stage, src)

        raise invalid(f"{slug} does not have an upstream Git or URL source to update from.")

    def update_all(self, *, allow_network: bool = True) -> dict:
        snap = self.check_updates(allow_network=allow_network)
        updated_slugs: list[str] = []
        skipped_local: list[str] = []
        errors: dict[str, str] = {}
        for item in snap["skills"]:
            if item["kind"] == "orc-plugin" or not item["source"].get("updateAvailable"):
                continue
            if item["source"].get("locallyModified"):
                skipped_local.append(item["slug"])
                continue
            try:
                self.update_skill(item["slug"], allow_network=allow_network)
                updated_slugs.append(item["slug"])
            except SkillsError as exc:
                errors[item["slug"]] = str(exc)
        out = self.snapshot()
        out["updateReport"] = {
            "updated": updated_slugs,
            "skippedLocallyModified": skipped_local,
            "errors": errors,
        }
        return out
