"""Repo-agnostic live cutscene and playthrough streaming for the Assets tab.

A project exposes streamable targets by providing an executable stream
provider (`repos[path].streamProvider`, `.orc-stream-provider`,
`scripts/orc-stream-provider`, or `.orc/stream-provider`). Orc discovers the
catalog on demand, starts one minimised host capture at a time in a dot
directory under the run folder (`.streams/<session>/`) so live segments stay
out of `run.files`, and serves the CMAF HLS playlist/segments over HTTP and the
laptop link until the provider saves a seekable MP4 into the run folder.

stdlib-only, like the rest of ui/.
"""

import atexit
import base64
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import threading
import time
from urllib.parse import quote

import run_files
import windows_host

PROVIDER_CANDIDATES = (
    ".orc-stream-provider",
    "scripts/orc-stream-provider",
    ".orc/stream-provider",
)
CATALOG_TTL = 10.0
CATALOG_TIMEOUT = 15
REVIEW_TIMEOUTS = {"inspect": 120, "frame": 30}
MAX_INSPECT_BYTES = 256 * 1024
START_SYNC_WAIT = 1.0
STOP_GRACE_SECONDS = 4.0
MAX_TARGET_LEN = 200
MAX_STDERR_CHARS = 1200

SESSION_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")
LIVE_FILE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
HEX_OID_RE = re.compile(r"^[0-9a-fA-F]{40}$")
LIVE_MIME_TYPES = {
    ".m3u8": "application/vnd.apple.mpegurl",
    ".m4s": "video/iso.segment",
    ".mp4": "video/mp4",
    ".ts": "video/mp2t",
    ".webm": "video/webm",
}
DEFAULT_FPS = 30
DEFAULT_RESOLUTION = "1080p"


class StreamError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def stream_checkout_dir(meta: dict | None, *, is_dir=None) -> str | None:
    """Checkout directory for a run's stream provider.

    Never falls back to `mainRepoPath` when an unmerged run's worktree is
    missing on disk, matching `run_assets` safety rules.
    """
    if not isinstance(meta, dict):
        return None
    if is_dir is None:
        is_dir = os.path.isdir
    wt = meta.get("worktree")
    if isinstance(wt, dict) and wt.get("enabled"):
        path = wt.get("path")
        if isinstance(path, str) and path and is_dir(path):
            return path
        if meta.get("status") in ("merged", "merged-to-parent"):
            main_repo = meta.get("mainRepoPath")
            if isinstance(main_repo, str) and main_repo and is_dir(main_repo):
                return main_repo
        return None
    for key in ("repoPath", "mainRepoPath"):
        path = meta.get(key)
        if isinstance(path, str) and path and is_dir(path):
            return path
    return None


def _windows_provider(path: str) -> bool:
    return (windows_host.WSL or os.name == "nt") and path.lower().endswith((".exe", ".ps1"))


def _is_executable_file(path: str | None) -> bool:
    if not path or not os.path.isfile(path):
        return False
    return _windows_provider(path) or (os.name != "nt" and os.access(path, os.X_OK))


def find_provider(checkout: str | None, repo_config: dict | None = None) -> str | None:
    """Resolve an executable stream provider for `checkout`, or None."""
    if not checkout or not os.path.isdir(checkout):
        return None
    if isinstance(repo_config, dict):
        configured = repo_config.get("streamProvider")
        if isinstance(configured, str) and configured.strip():
            raw = configured.strip()
            if os.path.isabs(raw) or raw.startswith("~/"):
                candidate = os.path.realpath(os.path.expanduser(raw))
            else:
                try:
                    candidate = run_files.resolve(checkout, raw)
                except run_files.FilesError:
                    candidate = None
            if _is_executable_file(candidate):
                return candidate
    suffixes = ("", ".exe", ".ps1") if windows_host.WSL or os.name == "nt" else ("",)
    for rel in PROVIDER_CANDIDATES:
        candidate = os.path.join(checkout, rel)
        for suffix in suffixes:
            if _is_executable_file(candidate + suffix):
                return candidate + suffix
    return None


def _git_stdout(checkout: str, args: list[str]) -> str | None:
    try:
        done = subprocess.run(
            ["git", "-C", checkout, *args],
            capture_output=True, text=True, timeout=3, check=False,
        )
        if done.returncode == 0:
            return done.stdout.strip() or None
    except (OSError, subprocess.SubprocessError):
        pass
    return None


def _checkout_head(checkout: str) -> str | None:
    return _git_stdout(checkout, ["rev-parse", "HEAD"])


def _base_branch_name(meta: dict | None) -> str:
    if not isinstance(meta, dict):
        return ""
    for key in ("baseBranch", "parentBranch"):
        value = meta.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _resolve_base_commit(checkout: str, meta: dict | None, *, head: str | None = None) -> str | None:
    candidates = []
    if isinstance(meta, dict):
        direct = meta.get("buildBaseCommit")
        if isinstance(direct, str):
            candidates.append(direct)
        repos = meta.get("repositories")
        if isinstance(repos, list):
            for entry in repos:
                if isinstance(entry, dict) and entry.get("primary"):
                    cand = entry.get("buildBaseCommit")
                    if isinstance(cand, str):
                        candidates.append(cand)
        base_commit = meta.get("baseCommit")
        if isinstance(base_commit, str):
            candidates.append(base_commit)

    for cand in candidates:
        if not HEX_OID_RE.fullmatch(cand):
            continue
        if head is None:
            return cand.lower()
        verified = _git_stdout(checkout, ["rev-parse", "--verify", f"{cand}^{{commit}}"])
        if verified:
            return verified

    if head is not None:
        refs = []
        base_branch = _base_branch_name(meta)
        if base_branch:
            refs.extend([
                f"refs/heads/{base_branch}",
                f"refs/remotes/origin/{base_branch}",
                base_branch,
            ])
        refs.extend([
            "refs/remotes/origin/HEAD",
            "refs/heads/main",
            "refs/heads/master",
            "refs/remotes/origin/main",
            "refs/remotes/origin/master",
        ])
        for ref in refs:
            if not _git_stdout(checkout, ["rev-parse", "--verify", f"{ref}^{{commit}}"]):
                continue
            merged = _git_stdout(checkout, ["merge-base", "HEAD", ref])
            if merged:
                return merged
    return None


def _default_label(category_id: str) -> str:
    if not category_id:
        return "Other"
    return category_id.replace("-", " ").replace("_", " ").strip().capitalize()


def _clean_int(value, fallback: int | None = None, *, minimum: int = 1, maximum: int = 100000) -> int | None:
    if isinstance(value, bool):
        return fallback
    if isinstance(value, (int, float)) and minimum - 1 <= value <= maximum + 1:
        num = int(round(value))
        if minimum <= num <= maximum:
            return num
    return fallback


def _clean_float(value) -> float | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)) and 0 <= value <= 1e308:
        return float(value)
    return None


def _normalize_catalog(raw: dict, run_id: str, host: str | None) -> dict:
    if not isinstance(raw, dict):
        raise ValueError("catalog output must be a JSON object")

    raw_defaults = raw.get("defaults") if isinstance(raw.get("defaults"), dict) else {}
    default_fps = _clean_int(raw_defaults.get("fps"), DEFAULT_FPS, minimum=1, maximum=120)
    raw_fps_opts = raw_defaults.get("fpsOptions")
    fps_options = []
    if isinstance(raw_fps_opts, list):
        for item in raw_fps_opts:
            val = _clean_int(item, None, minimum=1, maximum=120)
            if val is not None and val not in fps_options:
                fps_options.append(val)
    if default_fps not in fps_options:
        fps_options.insert(0, default_fps)
    resolution = raw_defaults.get("resolution")
    if not isinstance(resolution, str) or not resolution.strip():
        resolution = DEFAULT_RESOLUTION
    else:
        resolution = resolution.strip()

    raw_targets = raw.get("targets") or []
    explicit_scoped = raw.get("branchScoped") if isinstance(raw.get("branchScoped"), bool) else None
    any_marked = any(
        isinstance(entry, dict) and isinstance(entry.get("changed"), bool)
        for entry in raw_targets
    )
    branch_scoped = explicit_scoped if explicit_scoped is not None else any_marked

    targets = []
    seen_ids = set()
    for entry in raw_targets:
        if not isinstance(entry, dict):
            continue
        tid = entry.get("id")
        if not isinstance(tid, str):
            continue
        tid = tid.strip()
        if not tid or len(tid) > MAX_TARGET_LEN or "\0" in tid or tid in seen_ids:
            continue
        seen_ids.add(tid)
        title = entry.get("title")
        title = title.strip() if isinstance(title, str) and title.strip() else tid
        category = entry.get("category")
        category = category.strip() if isinstance(category, str) and category.strip() else "cutscenes"
        kind_label = entry.get("kindLabel")
        kind_label = kind_label.strip() if isinstance(kind_label, str) and kind_label.strip() else _default_label(category)
        cached_path = entry.get("cachedPath")
        cached_path = cached_path.strip() if isinstance(cached_path, str) and cached_path.strip() else None
        target_res = entry.get("resolution")
        target_res = target_res.strip() if isinstance(target_res, str) and target_res.strip() else resolution
        tags = [str(tag).strip() for tag in (entry.get("tags") or []) if isinstance(tag, str) and tag.strip()][:20]
        target = {
            "id": tid,
            "liveBot": entry.get("liveBot") is True,
            "title": title,
            "category": category,
            "kindLabel": kind_label,
            "estimatedSeconds": _clean_float(entry.get("estimatedSeconds")),
            "cached": bool(entry.get("cached")),
            "cachedPath": cached_path,
            "fps": _clean_int(entry.get("fps"), default_fps, minimum=1, maximum=120),
            "resolution": target_res,
            "audio": bool(entry.get("audio", True)),
            "tags": tags,
        }
        if branch_scoped or isinstance(entry.get("changed"), bool):
            target["changed"] = entry.get("changed") is True
        for key in ("changeReason", "launchId"):
            value = entry.get(key)
            if isinstance(value, str) and value.strip():
                target[key] = value.strip()
        files = entry.get("changedFiles")
        if isinstance(files, list):
            target["changedFiles"] = [f.strip() for f in files if isinstance(f, str) and f.strip()]
        targets.append(target)

    categories = []
    seen_cats = set()
    for cat in raw.get("categories") or []:
        if not isinstance(cat, dict):
            continue
        cid = cat.get("id")
        if not isinstance(cid, str) or not cid.strip():
            continue
        cid = cid.strip()
        if cid in seen_cats:
            continue
        seen_cats.add(cid)
        label = cat.get("label")
        label = label.strip() if isinstance(label, str) and label.strip() else _default_label(cid)
        categories.append({"id": cid, "label": label})
    if not categories:
        for target in targets:
            cid = target["category"]
            if cid not in seen_cats:
                seen_cats.add(cid)
                categories.append({"id": cid, "label": _default_label(cid)})

    capabilities = raw.get("capabilities")
    optional = {}
    if type(raw.get("version")) is int and raw["version"] in (1, 2):
        optional["version"] = raw["version"]
    if isinstance(capabilities, dict):
        optional["capabilities"] = {
            key: capabilities[key] for key in ("compare", "audioCritique", "framePin")
            if isinstance(capabilities.get(key), bool)
        }
    return {
        **optional,
        "available": True,
        "branchScoped": branch_scoped,
        "host": host,
        "defaults": {
            "fps": default_fps,
            "fpsOptions": fps_options,
            "resolution": resolution,
        },
        "categories": categories,
        "targets": targets,
        "active": MANAGER.active_for_run(run_id),
        "error": None,
    }


def _live_url(run_id: str, session_id: str, filename: str) -> str:
    return f"/api/runs/{quote(run_id)}/streams/{quote(session_id)}/live/{quote(filename)}"


def _run_file_url(run_id: str, rel_path: str) -> str:
    return f"/runs/{quote(run_id)}/{quote(rel_path, safe='/')}"


def _valid_live_basename(name) -> str | None:
    if not isinstance(name, str):
        return None
    name = name.strip()
    if not LIVE_FILE_RE.fullmatch(name):
        return None
    ext = os.path.splitext(name)[1].lower()
    return name if ext in LIVE_MIME_TYPES else None


def _validated_saved_media(run_dir: str, raw_path) -> str | None:
    if not isinstance(raw_path, str) or not raw_path.strip() or "\0" in raw_path:
        return None
    rel = raw_path.strip().replace("\\", "/")
    if rel.startswith("./"):
        rel = rel[2:]
    try:
        full = run_files.resolve(run_dir, rel)
    except run_files.FilesError:
        return None
    if os.path.splitext(full)[1].lower() not in run_files.MEDIA_TYPES:
        return None
    if not os.path.isfile(full):
        return None
    return os.path.relpath(full, os.path.realpath(run_dir)).replace(os.sep, "/")


def _provider_env(
    run_id: str,
    run_dir: str,
    checkout: str,
    host: str | None,
    *,
    base_commit: str | None = None,
    base_branch: str | None = None,
    branch: str | None = None,
    scope: str = "run",
    live_only: bool = False,
) -> dict[str, str]:
    return {
        **os.environ,
        "ORC_STREAM_LIVE_ONLY": "1" if live_only else "0",
        "ORC_RUN_ID": run_id,
        "ORC_RUN_DIR": run_dir,
        "ORC_CHECKOUT": checkout,
        "ORC_HOST": host or "",
        "ORC_STREAM_SCOPE": scope or "run",
        "ORC_BASE_COMMIT": base_commit or "",
        "ORC_BASE_BRANCH": base_branch or "",
        "ORC_BRANCH": branch or "",
    }


# The Windows host owns the job handle. Joining before running project code also
# covers children started immediately by the game or encoder. EOF on the live
# control pipe works across WSL interop, where a Linux PID is not a Windows PID.
_WINDOWS_RUNNER = r"""
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$request = [Console]::In.ReadLine() | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
public static class CaptureJob {
    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits {
        public long processTime, jobTime;
        public uint flags;
        public UIntPtr minWorkingSet, maxWorkingSet;
        public uint activeProcesses;
        public UIntPtr affinity;
        public uint priority, schedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits {
        public BasicLimits basic;
        public ulong readOps, writeOps, otherOps, readBytes, writeBytes, otherBytes;
        public UIntPtr processMemory, jobMemory, peakProcessMemory, peakJobMemory;
    }
    [DllImport("kernel32", SetLastError=true)]
    static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32", SetLastError=true)]
    static extern bool SetInformationJobObject(IntPtr job, int type, ref ExtendedLimits limits, int size);
    [DllImport("kernel32", SetLastError=true)]
    static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

    public static void Start(int timeoutMs) {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        var limits = new ExtendedLimits();
        limits.basic.flags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if (job == IntPtr.Zero ||
            !SetInformationJobObject(job, 9, ref limits, Marshal.SizeOf(limits)) ||
            !AssignProcessToJobObject(job, Process.GetCurrentProcess().Handle))
            throw new Win32Exception(Marshal.GetLastWin32Error());
        var monitor = new Thread(delegate() {
            if (timeoutMs > 0) Thread.Sleep(timeoutMs);
            else Console.In.Read();
            Process.GetCurrentProcess().Kill();
        });
        monitor.IsBackground = true;
        monitor.Start();
    }
}
'@
[CaptureJob]::Start($request.timeoutMs)
foreach ($entry in $request.env.psobject.Properties) {
    [Environment]::SetEnvironmentVariable($entry.Name, [string]$entry.Value)
}
Set-Location -LiteralPath $request.cwd
[Environment]::CurrentDirectory = $request.cwd
if ($request.provider -like '*.ps1') {
    $providerArgs = [string[]]$request.args
    & $request.provider @providerArgs
    exit $LASTEXITCODE
}
$info = New-Object Diagnostics.ProcessStartInfo
$info.UseShellExecute = $false
$info.FileName = $request.provider
$info.Arguments = $request.commandLine
$info.WorkingDirectory = $request.cwd
$info.RedirectStandardInput = $true
$child = [Diagnostics.Process]::Start($info)
$child.StandardInput.Close()
$child.WaitForExit()
exit $child.ExitCode
"""


def _provider_invocation(cmd, env):
    if not _windows_provider(cmd[0]):
        return cmd, None
    paths = {}

    def native(path):
        if path not in paths:
            paths[path] = windows_host.windows_path(path) if windows_host.WSL else path
        return paths[path]

    args = list(cmd[1:])
    for index in range(1, len(args), 2):
        if args[index] in ("--checkout", "--run-dir", "--session-dir", "--output-dir", "--out-dir", "--out"):
            args[index + 1] = native(args[index + 1])
    context = {key: env[key] for key in (
        "ORC_RUN_ID", "ORC_RUN_DIR", "ORC_CHECKOUT", "ORC_HOST", "ORC_STREAM_SCOPE",
        "ORC_BASE_COMMIT", "ORC_BASE_BRANCH", "ORC_BRANCH", "ORC_STREAM_LIVE_ONLY",
    )}
    for key in ("ORC_RUN_DIR", "ORC_CHECKOUT"):
        context[key] = native(context[key])
    request = dict(provider=native(cmd[0]), args=args, env=context, cwd=context["ORC_CHECKOUT"],
                   commandLine=subprocess.list2cmdline(args),
                   timeoutMs=1000 * (CATALOG_TIMEOUT if args[0] == "catalog" else REVIEW_TIMEOUTS.get(args[0], 0)))
    runner = base64.b64encode(_WINDOWS_RUNNER.encode("utf-16le")).decode("ascii")
    binary = windows_host.powershell_command("")[0]
    return [binary, "-NoLogo", "-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", runner], json.dumps(request) + "\n"


class Provider:
    """One checkout snapshot for catalog lookup and the review it authorizes."""

    def __init__(self, checkout, provider, run_id, run_dir, meta, host, scope="run"):
        self.checkout, self.path = checkout, provider
        self.run_id, self.run_dir, self.host = run_id, run_dir, host
        try:
            mtime = os.stat(provider).st_mtime_ns
        except OSError:
            mtime = 0
        head = _checkout_head(checkout)
        self.branch = meta["branch"].strip() if isinstance(meta.get("branch"), str) else ""
        self.base = _resolve_base_commit(checkout, meta, head=head) if scope == "run" else None
        self.base_branch = _base_branch_name(meta) if scope == "run" else ""
        self.scope = scope
        self.key = (checkout, provider, run_id, mtime, head, self.base, scope, run_dir, self.branch, self.base_branch)

    def env(self):
        return _provider_env(self.run_id, self.run_dir, self.checkout, self.host, base_commit=self.base,
                             base_branch=self.base_branch, branch=self.branch, scope=self.scope)

    def inspect(self, target, directory, kind):
        args = ["--base", self.base] if self.base else []
        return self._review("inspect", target, [*args, "--out-dir", directory, "--kind", kind])

    def frame(self, target, seconds, path):
        self._review("frame", target, ["--seconds", str(seconds), "--out", path])

    def _review(self, verb, target, args):
        env = self.env()
        cmd = [self.path, verb, "--checkout", self.checkout, "--run-dir", self.run_dir, "--target", target, *args]
        cmd, request = _provider_invocation(cmd, env)
        proc = subprocess.Popen(cmd, cwd=self.checkout, env=env, start_new_session=True,
                                stdin=subprocess.PIPE if request else subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        output = bytearray()

        def stop():
            # A child can outlive the provider and keep stdout open. Native
            # providers already have the launcher's kill-on-close Job Object.
            try:
                if os.name == "posix":
                    os.killpg(proc.pid, signal.SIGKILL)
                elif proc.poll() is None:
                    proc.kill()
            except ProcessLookupError:
                pass
            proc.wait()

        def read_output():
            # Bound memory even if the provider floods stdout. Closing the pipe
            # also lets a well-behaved producer stop on a broken pipe.
            with proc.stdout:
                output.extend(proc.stdout.read(MAX_INSPECT_BYTES + 1))

        reader = threading.Thread(target=read_output, daemon=True)
        atexit.register(stop)
        try:
            reader.start()
            if request:
                with proc.stdin:
                    proc.stdin.write(request.encode())
            code = proc.wait(timeout=REVIEW_TIMEOUTS[verb])
        except subprocess.TimeoutExpired:
            raise StreamError(504, f"Stream provider {verb} timed out.") from None
        finally:
            atexit.unregister(stop)
            stop()
        reader.join(timeout=1)
        if code or reader.is_alive() or len(output) > MAX_INSPECT_BYTES:
            raise StreamError(502, f"Stream provider {verb} failed.")
        if verb == "inspect":
            return json.loads(output)


class _StreamSession:
    def __init__(
        self,
        *,
        session_id: str,
        run_id: str,
        run_dir: str,
        session_dir: str,
        target: str,
        title: str,
        category: str,
        kind_label: str,
        fps: int,
        resolution: str,
        audio: bool,
        estimated_seconds: float | None,
        host: str | None,
    ):
        self.session_id = session_id
        self.run_id = run_id
        self.run_dir = run_dir
        self.session_dir = session_dir
        self.target = target
        self.title = title
        self.category = category
        self.kind_label = kind_label
        self.fps = fps
        self.resolution = resolution
        self.audio = audio
        self.estimated_seconds = estimated_seconds
        self.host = host
        self.state = "starting"
        self.message = "Starting capture…"
        self.playlist_url: str | None = None
        self.media_url: str | None = None
        self.saved_path: str | None = None
        self.codec: str | None = None
        self.width: int | None = None
        self.height: int | None = None
        self.elapsed_seconds = 0.0
        self.duration_seconds: float | None = None
        self.cached = False
        self.error: str | None = None
        self.started_at = time.time()
        self.proc: subprocess.Popen | None = None
        self.process_lock = threading.Lock()
        self.pgid: int | None = None
        self.live_only = False
        self.temporary = False
        self.stop_requested = False
        self.ready_event = threading.Event()
        self.lock = threading.Lock()
        self.stderr_tail = ""

    def snapshot(self) -> dict:
        with self.lock:
            elapsed = self.elapsed_seconds
            if self.state == "live" and elapsed == 0.0:
                elapsed = max(0.0, time.time() - self.started_at)
            return {
                "sessionId": self.session_id,
                "runId": self.run_id,
                "target": self.target,
                "liveOnly": self.live_only,
                "title": self.title,
                "category": self.category,
                "kindLabel": self.kind_label,
                "state": self.state,
                "message": self.message,
                "playlistUrl": self.playlist_url,
                "mediaUrl": self.media_url,
                "savedPath": self.saved_path,
                "codec": self.codec,
                "width": self.width,
                "height": self.height,
                "fps": self.fps,
                "resolution": self.resolution,
                "audio": self.audio,
                "host": self.host,
                "elapsedSeconds": round(elapsed, 2),
                "durationSeconds": self.duration_seconds,
                "estimatedSeconds": self.estimated_seconds,
                "cached": self.cached,
                "error": self.error,
                "startedAt": self.started_at,
            }


class StreamManager:
    """Coordinates one active stream capture at a time across the host."""

    def __init__(self):
        self._lock = threading.Lock()
        self._sessions: dict[str, _StreamSession] = {}
        self._active_id: str | None = None
        self._start_lock = threading.Lock()
        self._catalog_lock = threading.Lock()
        self._catalog_cache: dict[tuple, tuple[float, dict]] = {}
        self._on_complete_callbacks: list = []

    def on_complete(self, callback):
        self._on_complete_callbacks.append(callback)

    def _notify_complete(self, run_id: str):
        for cb in list(self._on_complete_callbacks):
            try:
                cb(run_id)
            except Exception:
                pass

    def invalidate_catalog(self, checkout: str | None = None):
        with self._catalog_lock:
            if checkout is None:
                self._catalog_cache.clear()
            else:
                for key in [k for k in self._catalog_cache if k[0] == checkout]:
                    self._catalog_cache.pop(key, None)

    def catalog(
        self,
        run_id: str,
        run_dir: str,
        meta: dict,
        *,
        repo_config: dict | None = None,
        refresh: bool = False,
        host: str | None = None,
        scope: str = "run",
    ) -> dict:
        wt = meta.get("worktree") if isinstance(meta, dict) else None
        checkout = stream_checkout_dir(meta)
        if isinstance(wt, dict) and wt.get("enabled") and checkout is None:
            return {
                "available": True,
                "branchScoped": False,
                "host": host,
                "defaults": {"fps": DEFAULT_FPS, "fpsOptions": [DEFAULT_FPS], "resolution": DEFAULT_RESOLUTION},
                "categories": [],
                "targets": [],
                "active": self.active_for_run(run_id),
                "error": "This run's worktree is gone.",
            }
        provider = find_provider(checkout, repo_config)
        if not provider:
            return {
                "available": False,
                "branchScoped": False,
                "host": host,
                "defaults": {"fps": DEFAULT_FPS, "fpsOptions": [DEFAULT_FPS], "resolution": DEFAULT_RESOLUTION},
                "categories": [],
                "targets": [],
                "active": None,
                "error": None,
            }
        context = Provider(checkout, provider, run_id, run_dir, meta, host, scope)
        return self._provider_catalog(context, refresh)

    def review_target(self, run_id, run_dir, meta, target, *, repo_config=None, host=None):
        checkout = stream_checkout_dir(meta)
        provider = find_provider(checkout, repo_config)
        if not provider:
            raise StreamError(404, "This run has no stream provider.")
        context = Provider(checkout, provider, run_id, run_dir, meta, host)
        catalog = self._provider_catalog(context, False)
        if catalog.get("error"):
            raise StreamError(502, "Could not read the stream catalog.")
        info = next((item for item in catalog["targets"] if item["id"] == target), None)
        if not info:
            raise StreamError(404, "Unknown stream target.")
        return context, info, catalog.get("capabilities", {})

    def _provider_catalog(self, context, refresh):
        run_id, host = context.run_id, context.host
        cache_key = context.key
        now = time.monotonic()
        if not refresh:
            with self._catalog_lock:
                cached = self._catalog_cache.get(cache_key)
                if cached and now - cached[0] < CATALOG_TTL:
                    payload = dict(cached[1])
                    payload["host"] = host
                    payload["active"] = self.active_for_run(run_id)
                    return payload
        cmd = [context.path, "catalog", "--checkout", context.checkout, "--run-dir", context.run_dir]
        if context.branch:
            cmd.extend(["--branch", context.branch])
        try:
            env = context.env()
            cmd, request = _provider_invocation(cmd, env)
            done = subprocess.run(
                cmd, cwd=context.checkout, env=env, input=request,
                encoding="utf-8", errors="replace",
                capture_output=True,
                text=True,
                timeout=CATALOG_TIMEOUT,
                check=False,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return {
                "available": True,
                "branchScoped": False,
                "host": host,
                "defaults": {"fps": DEFAULT_FPS, "fpsOptions": [DEFAULT_FPS], "resolution": DEFAULT_RESOLUTION},
                "categories": [],
                "targets": [],
                "active": self.active_for_run(run_id),
                "error": f"Stream provider could not run: {exc}",
            }
        if done.returncode != 0:
            detail = (done.stderr or done.stdout or "").strip()
            msg = detail.splitlines()[-1] if detail else f"exit {done.returncode}"
            return {
                "available": True,
                "branchScoped": False,
                "host": host,
                "defaults": {"fps": DEFAULT_FPS, "fpsOptions": [DEFAULT_FPS], "resolution": DEFAULT_RESOLUTION},
                "categories": [],
                "targets": [],
                "active": self.active_for_run(run_id),
                "error": f"Stream catalog failed: {msg}",
            }
        try:
            raw = json.loads(done.stdout)
            normalized = _normalize_catalog(raw, run_id, host)
        except (ValueError, TypeError) as exc:
            return {
                "available": True,
                "branchScoped": False,
                "host": host,
                "defaults": {"fps": DEFAULT_FPS, "fpsOptions": [DEFAULT_FPS], "resolution": DEFAULT_RESOLUTION},
                "categories": [],
                "targets": [],
                "active": self.active_for_run(run_id),
                "error": f"Stream provider returned invalid catalog JSON: {exc}",
            }
        with self._catalog_lock:
            self._catalog_cache = {k: v for k, v in self._catalog_cache.items() if now - v[0] < CATALOG_TTL}
            self._catalog_cache[cache_key] = (now, normalized)
        return dict(normalized)

    def _prune_old_session_dirs(self, run_dir: str, keep_session_id: str):
        streams_root = os.path.join(run_dir, ".streams")
        if not os.path.isdir(streams_root):
            return
        with self._lock:
            active_ids = {
                s.session_id
                for s in self._sessions.values()
                if s.state in ("starting", "live")
            }
        active_ids.add(keep_session_id)
        try:
            entries = os.listdir(streams_root)
        except OSError:
            return
        for name in entries:
            if name in active_ids:
                continue
            shutil.rmtree(os.path.join(streams_root, name), ignore_errors=True)

    def active_for_run(self, run_id: str) -> dict | None:
        with self._lock:
            if self._active_id:
                active = self._sessions.get(self._active_id)
                if active and active.run_id == run_id and active.state in ("starting", "live"):
                    return active.snapshot()
        return None

    def session_for_run(self, run_id: str, session_id: str | None = None) -> dict | None:
        with self._lock:
            if session_id:
                session = self._sessions.get(session_id)
                if session and session.run_id == run_id:
                    return session.snapshot()
                return None
            if self._active_id:
                active = self._sessions.get(self._active_id)
                if active and active.run_id == run_id and active.state in ("starting", "live"):
                    return active.snapshot()
            matching = [s for s in self._sessions.values() if s.run_id == run_id]
            if not matching:
                return None
            matching.sort(key=lambda s: s.started_at, reverse=True)
            return matching[0].snapshot()

    def _terminate_process(self, session: _StreamSession):
        proc = session.proc
        with session.process_lock:
            if proc is None:
                return
            if proc.stdin is not None:
                proc.stdin.close()
                try:
                    proc.wait(timeout=STOP_GRACE_SECONDS)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
            elif session.pgid is not None:
                pgid, session.pgid = session.pgid, None
                try:
                    os.killpg(pgid, signal.SIGTERM)
                    deadline = time.monotonic() + STOP_GRACE_SECONDS
                    while time.monotonic() < deadline:
                        proc.poll()
                        os.killpg(pgid, 0)
                        time.sleep(0.05)
                    os.killpg(pgid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                except PermissionError:
                    # Darwin can report EPERM for a group whose leader is exiting.
                    proc.wait(timeout=1)
                proc.wait()

    def _reap_tree(self, session):
        # Descendants can hold stdout open after the provider exits.
        session.proc.wait()
        self._terminate_process(session)

    def _stop_session(self, session: _StreamSession):
        with session.lock:
            if session.state in ("stopped", "complete", "error") and (
                session.proc is None or session.proc.poll() is not None
            ):
                self._terminate_process(session)
                return
            session.stop_requested = True
            if session.state in ("starting", "live"):
                session.message = "Stopping stream…"
        self._terminate_process(session)
        with session.lock:
            if session.state in ("starting", "live"):
                session.state = "stopped"
                session.message = "Stream stopped."
            session.ready_event.set()
        shutil.rmtree(session.session_dir, ignore_errors=True)

    def stop(self, run_id: str, session_id: str | None = None) -> dict | None:
        with self._start_lock:
            with self._lock:
                target: _StreamSession | None = None
                if session_id:
                    candidate = self._sessions.get(session_id)
                    if candidate and candidate.run_id == run_id:
                        target = candidate
                elif self._active_id:
                    candidate = self._sessions.get(self._active_id)
                    if candidate and candidate.run_id == run_id:
                        target = candidate
                if target is None and not session_id:
                    running = [
                        s for s in self._sessions.values()
                        if s.run_id == run_id and s.state in ("starting", "live")
                    ]
                    target = running[0] if running else None
                if target and self._active_id == target.session_id:
                    self._active_id = None
            if target is None:
                return None
            self._stop_session(target)
            return target.snapshot()

    def stop_all(self):
        with self._start_lock:
            with self._lock:
                sessions = [s for s in self._sessions.values() if s.state in ("starting", "live")
                            or (s.proc and s.proc.poll() is None)]
                self._active_id = None
            for session in sessions:
                self._stop_session(session)

    def _find_target_info(self, checkout: str, provider: str, run_id: str, target_id: str) -> dict | None:
        with self._catalog_lock:
            for key, (_, payload) in self._catalog_cache.items():
                if key[:3] == (checkout, provider, run_id):
                    for item in payload.get("targets") or []:
                        if item.get("id") == target_id:
                            return item
        return None

    def release(self, owner: str, session_id: str):
        """Drop a temporary player session without touching a newer capture."""
        with self._start_lock:
            with self._lock:
                session = self._sessions.get(session_id)
                if not session or session.run_id != owner:
                    return
                del self._sessions[session_id]
                if self._active_id == session_id:
                    self._active_id = None
            self._stop_session(session)

    def start(self, run_id, run_dir, meta, target_id, **options) -> dict:
        # Serialize replacement through process registration, not the readiness wait.
        with self._start_lock:
            session = self._launch(run_id, run_dir, meta, target_id, **options)
        session.ready_event.wait(START_SYNC_WAIT)
        return session.snapshot()

    def _launch(
        self,
        run_id: str,
        run_dir: str,
        meta: dict,
        target_id: str,
        *,
        fps: int | None = None,
        repo_config: dict | None = None,
        host: str | None = None,
        temporary: bool = False,
        live_only: bool = False,
    ) -> _StreamSession:
        if not isinstance(target_id, str):
            raise StreamError(400, "Choose a cutscene or playthrough target.")
        target_id = target_id.strip()
        if not target_id or len(target_id) > MAX_TARGET_LEN or any(ord(ch) < 32 for ch in target_id):
            raise StreamError(400, "Invalid stream target.")

        wt = meta.get("worktree") if isinstance(meta, dict) else None
        checkout = stream_checkout_dir(meta)
        if isinstance(wt, dict) and wt.get("enabled") and checkout is None:
            raise StreamError(409, "This run's worktree is gone.")
        if not checkout:
            raise StreamError(404, "This run has no checkout on this host.")
        provider = find_provider(checkout, repo_config)
        if not provider:
            raise StreamError(404, "No stream provider is configured for this project.")

        if live_only:
            with self._lock:
                active = self._sessions.get(self._active_id)
                if (active and active.live_only and active.run_id == run_id and active.target == target_id
                        and active.state in ("starting", "live") and active.proc.poll() is None):
                    return active
            catalog = self.catalog(run_id, run_dir, meta, repo_config=repo_config, host=host,
                                   scope="explorer" if temporary else "run")
            if catalog.get("error"):
                raise StreamError(502, catalog["error"])
            target_info = next((item for item in catalog["targets"] if item["id"] == target_id), None)
            if not target_info or not target_info["liveBot"]:
                raise StreamError(409, "This target does not offer a live bot stream.")
        else:
            target_info = self._find_target_info(checkout, provider, run_id, target_id)
        chosen_fps = _clean_int(fps, None, minimum=1, maximum=120)
        if fps is not None and chosen_fps is None:
            raise StreamError(400, "FPS must be between 1 and 120.")
        if chosen_fps is None:
            chosen_fps = (target_info or {}).get("fps") or DEFAULT_FPS

        # Stop any active stream across the host so two captures never collide.
        with self._lock:
            previous = self._sessions.get(self._active_id) if self._active_id else None
            if temporary and previous and previous.run_id != run_id and previous.state in ("starting", "live"):
                raise StreamError(409, "A run is streaming. Stop that stream first.")
            self._active_id = None
        if previous is not None:
            self._stop_session(previous)

        session_id = f"stream-{secrets.token_hex(6)}"
        session_dir = os.path.join(run_dir, ".streams", session_id)
        os.makedirs(session_dir, mode=0o700, exist_ok=True)
        self._prune_old_session_dirs(run_dir, session_id)

        session = _StreamSession(
            session_id=session_id,
            run_id=run_id,
            run_dir=run_dir,
            session_dir=session_dir,
            target=target_id,
            title=(target_info or {}).get("title") or target_id,
            category=(target_info or {}).get("category") or "stream",
            kind_label=(target_info or {}).get("kindLabel") or "Stream",
            fps=chosen_fps,
            resolution=(target_info or {}).get("resolution") or DEFAULT_RESOLUTION,
            audio=bool((target_info or {}).get("audio", True)),
            estimated_seconds=(target_info or {}).get("estimatedSeconds"),
            host=host,
        )

        cmd = [
            provider,
            "start",
            "--checkout", checkout,
            "--run-dir", run_dir,
            "--target", target_id,
            "--session-dir", session_dir,
            "--output-dir", run_dir,
            "--fps", str(chosen_fps),
        ]
        branch = meta.get("branch").strip() if isinstance(meta, dict) and isinstance(meta.get("branch"), str) else ""
        if branch:
            cmd.extend(["--branch", branch])
        scope = "explorer" if temporary else "run"
        head = _checkout_head(checkout) if scope == "run" else None
        base_commit = _resolve_base_commit(checkout, meta, head=head) if scope == "run" else None
        base_branch = _base_branch_name(meta) if scope == "run" else ""

        popen_kwargs = {
            "cwd": checkout,
            "env": _provider_env(
                run_id,
                run_dir,
                checkout,
                host,
                base_commit=base_commit,
                base_branch=base_branch,
                branch=branch,
                scope=scope,
                live_only=live_only,
            ),
            "stdout": subprocess.PIPE,
            "stderr": subprocess.PIPE,
            "text": True,
            "bufsize": 1,
            "encoding": "utf-8",
            "errors": "replace",
        }
        if os.name != "nt":
            popen_kwargs["start_new_session"] = True

        try:
            cmd, request = _provider_invocation(cmd, popen_kwargs["env"])
            if request is not None:
                popen_kwargs["stdin"] = subprocess.PIPE
            proc = subprocess.Popen(cmd, **popen_kwargs)
            if request is not None:
                try:
                    proc.stdin.write(request)
                    proc.stdin.flush()
                except OSError:
                    proc.stdin.close()
                    proc.wait()
                    raise
        except (OSError, subprocess.SubprocessError) as exc:
            shutil.rmtree(session_dir, ignore_errors=True)
            raise StreamError(500, f"Could not start stream provider: {exc}") from None

        session.live_only = live_only
        session.temporary = temporary
        session.proc = proc
        if request is None and os.name != "nt":
            session.pgid = proc.pid

        with self._lock:
            self._sessions[session_id] = session
            self._active_id = session_id

        if session.pgid is not None:
            threading.Thread(target=self._reap_tree, args=(session,), daemon=True).start()
        threading.Thread(target=self._watch_stderr, args=(session,), daemon=True).start()
        threading.Thread(target=self._watch_playlist, args=(session,), daemon=True).start()
        threading.Thread(target=self._read_events, args=(session, checkout), daemon=True).start()

        return session

    def _watch_stderr(self, session: _StreamSession):
        stderr = session.proc.stderr if session.proc else None
        if stderr is None:
            return
        chunks = []
        total = 0
        try:
            for line in stderr:
                chunks.append(line)
                total += len(line)
                while total > MAX_STDERR_CHARS and len(chunks) > 1:
                    removed = chunks.pop(0)
                    total -= len(removed)
        except (OSError, ValueError):
            pass
        finally:
            try:
                stderr.close()
            except OSError:
                pass
        with session.lock:
            session.stderr_tail = "".join(chunks)[-MAX_STDERR_CHARS:].strip()

    def _watch_playlist(self, session: _StreamSession):
        playlist_path = os.path.join(session.session_dir, "index.m3u8")
        while True:
            with session.lock:
                if session.state != "starting" or session.stop_requested:
                    return
                proc = session.proc
            if proc is not None and proc.poll() is not None:
                return
            try:
                if os.path.isfile(playlist_path):
                    with open(playlist_path, encoding="utf-8", errors="ignore") as handle:
                        if "#EXTINF:" in handle.read():
                            with session.lock:
                                if session.state == "starting" and not session.stop_requested:
                                    session.state = "live"
                                    session.message = "Streaming live"
                                    session.playlist_url = _live_url(
                                        session.run_id, session.session_id, "index.m3u8",
                                    )
                                    session.ready_event.set()
                            return
            except OSError:
                pass
            time.sleep(0.15)

    def _apply_event(self, session: _StreamSession, payload: dict, checkout: str):
        kind = payload.get("event")
        completed = False
        with session.lock:
            if session.stop_requested and kind != "complete":
                return
            if kind == "starting":
                if isinstance(payload.get("message"), str) and payload["message"].strip():
                    session.message = payload["message"].strip()
            elif kind == "ready":
                playlist = _valid_live_basename(payload.get("playlist"))
                file_name = _valid_live_basename(payload.get("file"))
                if playlist:
                    session.playlist_url = _live_url(session.run_id, session.session_id, playlist)
                elif file_name:
                    session.media_url = _live_url(session.run_id, session.session_id, file_name)
                else:
                    return
                if isinstance(payload.get("codec"), str) and payload["codec"].strip():
                    session.codec = payload["codec"].strip()
                width = _clean_int(payload.get("width"), None, minimum=1, maximum=7680)
                height = _clean_int(payload.get("height"), None, minimum=1, maximum=4320)
                if width:
                    session.width = width
                if height:
                    session.height = height
                    session.resolution = f"{height}p"
                fps = _clean_int(payload.get("fps"), None, minimum=1, maximum=120)
                if fps:
                    session.fps = fps
                if isinstance(payload.get("audio"), bool):
                    session.audio = payload["audio"]
                dur = _clean_float(payload.get("durationSeconds"))
                if dur is not None:
                    session.duration_seconds = dur
                session.state = "live"
                session.message = "Streaming live"
                session.ready_event.set()
            elif kind == "progress":
                elapsed = _clean_float(payload.get("elapsedSeconds"))
                if elapsed is not None:
                    session.elapsed_seconds = elapsed
                dur = _clean_float(payload.get("durationSeconds"))
                if dur is not None:
                    session.duration_seconds = dur
                fps = _clean_int(payload.get("fps"), None, minimum=1, maximum=120)
                if fps:
                    session.fps = fps
                if isinstance(payload.get("message"), str) and payload["message"].strip():
                    session.message = payload["message"].strip()
            elif kind == "complete":
                if session.live_only and (payload.get("cached") or session.state != "live"):
                    session.state = "error"
                    session.error = "The provider returned a clip without a fresh live bot capture."
                    session.ready_event.set()
                    return
                rel = _validated_saved_media(session.run_dir, payload.get("path"))
                if not rel:
                    session.state = "error"
                    session.error = "Stream provider completed without a valid media file in the run folder."
                    session.ready_event.set()
                    return
                session.saved_path = rel
                session.media_url = _run_file_url(session.run_id, rel)
                session.cached = bool(payload.get("cached"))
                dur = _clean_float(payload.get("durationSeconds"))
                if dur is not None:
                    session.duration_seconds = dur
                session.state = "complete"
                session.message = "Cached take ready" if session.cached else "Saved to run"
                session.ready_event.set()
                completed = True
            elif kind == "error":
                msg = payload.get("message")
                session.state = "error"
                session.error = msg.strip() if isinstance(msg, str) and msg.strip() else "Stream failed."
                session.ready_event.set()
        if completed:
            self.invalidate_catalog(checkout)
            if not session.temporary:
                self._notify_complete(session.run_id)

    def _read_events(self, session: _StreamSession, checkout: str):
        proc = session.proc
        stdout = proc.stdout if proc else None
        if stdout is not None:
            try:
                for raw_line in stdout:
                    line = raw_line.strip()
                    if not line:
                        continue
                    try:
                        payload = json.loads(line)
                    except ValueError:
                        continue
                    if isinstance(payload, dict):
                        self._apply_event(session, payload, checkout)
            except (OSError, ValueError):
                pass
            finally:
                try:
                    stdout.close()
                except OSError:
                    pass

        code = proc.wait() if proc is not None else 0
        self._terminate_process(session)
        # Give _watch_stderr a brief moment to finish capturing tail text.
        time.sleep(0.02)
        with session.lock:
            if session.stop_requested:
                if session.state in ("starting", "live"):
                    session.state = "stopped"
                    session.message = "Stream stopped."
            elif session.state in ("starting", "live"):
                if session.saved_path:
                    session.state = "complete"
                elif code != 0:
                    detail = session.stderr_tail.splitlines()[-1] if session.stderr_tail else f"exit {code}"
                    session.state = "error"
                    session.error = f"Stream provider exited ({detail})."
                else:
                    session.state = "stopped"
                    session.message = "Stream ended."
            session.ready_event.set()
        with self._lock:
            if self._active_id == session.session_id and session.state not in ("starting", "live"):
                self._active_id = None


def resolve_live_file(run_dir: str, session_id: str, filename: str) -> tuple[str, str, bool]:
    """Validate and resolve a live playlist/segment file inside `.streams/<session>/`."""
    if not SESSION_ID_RE.fullmatch(session_id or ""):
        raise StreamError(400, "Invalid stream session.")
    clean = _valid_live_basename(filename)
    if not clean:
        raise StreamError(400, "Invalid live stream file.")
    streams_dir = os.path.realpath(os.path.join(run_dir, ".streams", session_id))
    full = os.path.realpath(os.path.join(streams_dir, clean))
    if not full.startswith(streams_dir + os.sep):
        raise StreamError(400, "Invalid live stream path.")
    if not os.path.isfile(full):
        raise StreamError(404, "Live stream file is not ready.")
    ext = os.path.splitext(full)[1].lower()
    return full, LIVE_MIME_TYPES[ext], ext == ".m3u8"


MANAGER = StreamManager()
atexit.register(MANAGER.stop_all)
