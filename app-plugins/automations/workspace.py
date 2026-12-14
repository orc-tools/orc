"""Detached revisions and disposable check environments. No untrusted commands on the host."""
from __future__ import annotations

import contextlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import uuid

from .engine import require
from .github import SHA

SYSTEM = ["/usr", "/System", "/bin", "/sbin", "/lib", "/lib64", "/opt/homebrew", "/Library/Developer"]
SECRET = re.compile(r"(?i)(?:\b(?:bearer|token|password|secret|api[_-]?key)[ :=]+[^\s]+|gh[pousr]_\w+|github_pat_\w+)")
PROTECTED = re.compile(r"(^|[/_.-])(tests?|specs?|fixtures?|snapshots?|mocks?|__tests__|ci|coverage|config|"
                       r"tests?\w*|spec\w*|sorbet|workflows?)([/_.-]|$)|(?:tests?|specs?)(?=\.)", re.I)
SOURCE = {".py", ".rb", ".js", ".jsx", ".ts", ".tsx", ".go", ".rs", ".java", ".kt", ".swift", ".css",
          ".html", ".erb", ".php", ".vue", ".cs", ".cpp", ".c", ".h", ".ex", ".exs", ".mjs"}


def redact(text):
    return SECRET.sub("[redacted]", text)


def git(cwd, *args):
    result = subprocess.run(["git", "-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", *args],
                            cwd=cwd, env={**{k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
                                          "GIT_TERMINAL_PROMPT": "0"}, capture_output=True, timeout=120)
    require(result.returncode == 0, "Git could not " + args[0] + ". " + redact(result.stderr.decode(errors="replace"))[-400:])
    return result.stdout.decode(errors="replace").strip()


def ensure(repo, sha):
    require(SHA.fullmatch(sha or ""), "No exact revision was available.")
    try:
        git(repo, "cat-file", "-e", sha + "^{commit}")
    except ValueError:
        git(repo, "fetch", "--no-tags", "--no-write-fetch-head", "origin", sha)
    require(git(repo, "rev-parse", sha + "^{commit}") == sha, "The revision changed.")


@contextlib.contextmanager
def checkout(repo, sha, keep=False):
    ensure(repo, sha)
    with tempfile.TemporaryDirectory(prefix="orc-repro-") if not keep else contextlib.nullcontext(
            tempfile.mkdtemp(prefix="orc-review-")) as root:
        path = Path(root).resolve() / "source"
        git(repo, "worktree", "add", "--detach", str(path), sha)
        try:
            yield path
        finally:
            if not keep:
                git(repo, "worktree", "remove", "--force", str(path))


def source_path(root, name):
    require(isinstance(name, str) and 0 < len(name) <= 512 and not name.startswith(("/", "-"))
            and not any(p.startswith(".") or not p for p in name.split("/")), "Invalid source path.")
    path = root / name
    require(path.resolve() == path and path.is_relative_to(root) and path.is_file()
            and path.suffix in SOURCE and path.stat().st_size < 500_000, "Only existing source files can change.")
    return path


def patch(root, edits):
    require(isinstance(edits, list) and 0 < len(edits) <= 30, "No bounded source fix was proposed.")
    changed = set()
    for edit in edits:
        name, before, after = edit["file"], edit["before"], edit["after"]
        path = source_path(root, name)
        require(not PROTECTED.search(name) and not re.search(
            r"(?i)@ts-ignore|@ts-nocheck|noqa|type:\s*ignore|typed:\s*(?:ignore|false)|"
            r"pytest\.skip|\.skip\(|\b(?:xit|xdescribe|T\.unsafe|xfail)\b|eslint-disable|istanbul ignore", after),
            "Changes to tests, checks or suppressions are not eligible.")
        text = path.read_text()
        require(before.strip() and before != after and text.count(before) == 1, "The proposed change is ambiguous.")
        path.write_text(text.replace(before, after, 1))
        changed.add(name)
    git(root, "add", "--", *sorted(changed))
    git(root, "diff", "--cached", "--check")
    return git(root, "diff", "--cached", "--no-ext-diff", "--no-textconv")


def sandbox(root, argv):
    require(isinstance(argv, list) and 0 < len(argv) < 128 and all(isinstance(a, str) for a in argv),
            "No executable check.")
    if sys.platform == "darwin" and Path("/usr/bin/sandbox-exec").exists():
        allowed = " ".join("(subpath " + json.dumps(p) + ")" for p in SYSTEM + [str(root), "/private/etc", "/dev"])
        policy = ('(version 1)(deny default)(import "system.sb")(allow process-exec process-fork sysctl-read)'
                  '(allow file-read-metadata)(allow file-read* file-map-executable ' + allowed + ')'
                  '(allow file-write* (subpath ' + json.dumps(str(root)) + ') (literal "/dev/null"))')
        return ["/usr/bin/sandbox-exec", "-p", policy, *argv]
    if sys.platform == "linux" and shutil.which("bwrap"):
        mounts = [arg for folder in SYSTEM if os.path.exists(folder) for arg in ("--ro-bind", folder, folder)]
        return ["bwrap", "--die-with-parent", "--unshare-all", *mounts, "--dev", "/dev", "--proc", "/proc",
                "--bind", str(root), str(root), "--chdir", str(root / "source"), "--", *argv]
    raise ValueError("No isolated check environment is available. No project code ran.")


def run(tree, check, media=None):
    with tempfile.TemporaryDirectory(prefix="orc-check-") as tmp:
        root = Path(tmp).resolve()
        cwd = root / "source"
        shutil.copytree(tree, cwd, symlinks=True, ignore=shutil.ignore_patterns(
            ".git", ".env*", ".npmrc", ".netrc", "*.pem", "*.key", "*.p12", "credentials*", "secrets.*"))
        if check.get("file"):
            file = check["file"]
            require(re.fullmatch(r"orc_check\.[a-z]{1,8}", file) and not (cwd / file).is_symlink()
                    and not (cwd / file).exists(), "Invalid temporary check name.")
            (cwd / file).write_text(check["code"])
        video = root / "evidence.webm"
        env = {"PATH": "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin", "HOME": str(root), "TMPDIR": str(root),
               "LANG": "en_US.UTF-8", "CI": "1", "ORC_VIDEO": str(video)}
        with tempfile.TemporaryFile() as out:
            proc = subprocess.Popen(sandbox(root, check["argv"]), cwd=cwd, env=env,
                                    stdout=out, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, start_new_session=True)
            try:
                proc.wait(timeout=180)
            finally:
                with contextlib.suppress(ProcessLookupError):
                    os.killpg(proc.pid, signal.SIGKILL)
            out.seek(max(0, out.tell() - 24000))
            output = redact(out.read().decode(errors="replace"))
        evidence = None
        if media and not video.is_symlink() and video.is_file() and 0 < video.stat().st_size < 25_000_000:
            with video.open("rb") as stream:
                if stream.read(4) == b"\x1a\x45\xdf\xa3":
                    media.mkdir(exist_ok=True)
                    evidence = uuid.uuid4().hex + ".webm"
                    shutil.copyfile(video, media / evidence)
        return {"exit": proc.returncode, "output": output, "video": evidence}
