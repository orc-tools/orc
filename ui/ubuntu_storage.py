"""Local WSL storage policy and restartable per-project migration."""
from collections import Counter
from contextlib import contextmanager
import fcntl
import os
from pathlib import Path
import shutil
import subprocess
import threading
import time
import uuid

import ubuntu_copy
import ubuntu_disk
from ubuntu_disk import StorageError
import windows_host

KEY = "ubuntuStorage"
ERRORS = (OSError, StorageError, ValueError, subprocess.SubprocessError, shutil.Error)
RESERVE = 1024 ** 3


def state(config):
    return config.get(KEY, {}) if windows_host.WSL else {}


def active(config, key):
    return state(config).get("aliases", {}).get(key, key)


def blocked(config, key):
    saved = state(config)
    for job in saved.get("jobs", []):
        if key in job["sources"] and not job.get("destination"):
            return f"{job['name']} is waiting for migration. Check Settings > Projects."
    if saved.get("disk") and (any(key == job.get("destination") for job in saved["jobs"])
                              or Path(os.path.expanduser(key)).is_relative_to(ubuntu_disk.mountpoint(saved["disk"]))):
        try:
            ubuntu_disk.root(saved)
        except StorageError as error:
            return str(error)
    return None


def waiting(count):
    return f"Waiting for {count} run" + ("s" if count != 1 else "")


def register_move(config, sources, destination, canonical):
    """Commit identity, settings, order and the retry receipt in one write."""
    repos = config.setdefault("repos", {})
    saved = config.setdefault(KEY, {})
    keys = [key for key in repos if canonical(key) in sources]
    if any(canonical(key) == destination for key in repos):
        raise StorageError("The new project folder is already registered.")
    backup = saved.setdefault("originalSettings", {})
    merged = {}
    for key in sorted(keys, key=lambda k: sources.index(canonical(k)), reverse=True):
        backup[key] = repos[key]
        merged.update(repos[key])
    result = {}
    for key, value in repos.items():
        if key in keys:
            result.setdefault(destination, merged)
        else:
            result[key] = value
    result.setdefault(destination, merged)
    config["repos"] = result
    aliases = saved.setdefault("aliases", {})
    for old in [*aliases, *sources]:
        if aliases.get(old, old) in sources:
            aliases[old] = destination
    ui = config.get("ui", {})
    for name in ("projectOrder", "hiddenServerProjects", "pinnedServerProjects"):
        if isinstance(ui.get(name), list):
            ui[name] = list(dict.fromkeys(destination if canonical(k) in sources else k for k in ui[name]))
    legacy = config.get("worktree", {}).get("repos", {})
    for key in list(legacy):
        if canonical(key) in sources:
            legacy.setdefault(destination, legacy.pop(key))


@contextmanager
def guard(directory):
    """Serialize the short launch reservation and the migration claim."""
    if not windows_host.WSL:
        yield
        return
    Path(directory).mkdir(exist_ok=True, parents=True)
    with (Path(directory) / ".ubuntu-storage.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


class Migration:
    def __init__(self, directory, read, update, runs, canonical, live):
        self.directory = directory
        self.read = read
        self.update = update
        self.runs = runs
        self.canonical = canonical
        self.live = live
        self.worker = threading.Lock()
        self.message = ""

    def busy(self, rows):
        counts = Counter()
        for row in rows:
            meta = row["meta"]
            if meta.get("status") in self.live:
                paths = [meta.get("mainRepoPath") or meta.get("repoPath")]
                paths.extend(r.get("mainRepoPath") for r in meta.get("repositories") or [] if isinstance(r, dict))
                counts.update({self.canonical(p) for p in paths if isinstance(p, str) and p})
        return counts

    def inventory(self):
        config = self.read()
        rows = self.runs()
        counts = self.busy(rows)
        keys = [*config.get("ui", {}).get("projectOrder", []), *config.get("repos", {})]
        known = {self.canonical(k) for k in config.get("repos", {})}
        for row in rows:
            path = row["meta"].get("mainRepoPath")
            if path:
                keys.append(path)
                known.add(self.canonical(path))
        projects = {}
        for key in keys:
            k = active(config, self.canonical(key))
            if k in known and k not in projects:
                path = Path(os.path.expanduser(k))
                if path.is_dir():
                    projects[k] = path
        companion = "~/Projects/orc-ubuntu"
        candidates = [k for k, path in projects.items() if path.name == "orc"
                      and path.parent.name == "Projects" and ubuntu_disk.windows_folder(path)]
        primary = candidates[0] if len(candidates) == 1 else None
        pair = primary is not None and companion in projects
        jobs = []
        for key, path in projects.items():
            if pair and key == companion:
                continue
            sources = [key, companion] if pair and key == primary else [key]
            storage = "Windows" if ubuntu_disk.windows_folder(path) else "Ubuntu"
            busy = sum(counts[k] for k in sources)
            job = {"name": path.name, "sources": sources,
                   "registered": [k for k in config.get("repos", {}) if self.canonical(k) in sources],
                   "storage": "Windows + Ubuntu" if len(sources) > 1 else storage,
                   "status": waiting(busy) if busy else "Ready"}
            try:
                if len(sources) > 1 and not ubuntu_copy.same_orc_history(path, projects[companion]):
                    raise StorageError("These Orc checkouts do not share an origin and history. Check both before retrying.")
                job["bytes"] = sum(ubuntu_copy.size(projects[k]) for k in sources)
            except ERRORS as error:
                job.update(status="Check files", detail=str(error))
            jobs.append(job)
        return jobs

    def review(self):
        saved = state(self.read())
        if saved.get("disk"):
            online = ubuntu_disk.mounted(saved["disk"])
            jobs = self.report(saved) if online else saved["jobs"]
            return {"disk": saved["disk"], "jobs": jobs, "online": online,
                    "working": self.worker.locked(), "message": self.message,
                    "complete": online and all(j.get("destination") for j in jobs)}
        volumes = ubuntu_disk.drives()
        jobs = self.inventory()
        return {"drives": volumes, "jobs": jobs, "needed": self.needed(jobs),
                "working": self.worker.locked(), "message": self.message}

    def report(self, saved):
        """Read fresh run metadata, including after restarting Orc."""
        recent = {}
        for row in sorted(self.runs(), key=lambda r: r["id"].rsplit("-", 2)[-2:]):
            meta = row["meta"]
            path = meta.get("mainRepoPath")
            if path:
                recent[self.canonical(path)] = row
        result = []
        root = ubuntu_disk.root(saved)
        for job in saved["jobs"]:
            job = dict(job)
            result.append(job)
            row = recent.get(job.get("destination"))
            if not row:
                continue
            meta = row["meta"]
            checkout = Path(meta["mainRepoPath"])
            worktree = (meta.get("worktree") or {}).get("path")
            current = Path(worktree or checkout)
            git = ubuntu_copy.git(current, "rev-parse", "--path-format=absolute", "--git-common-dir", optional=True) if current.is_dir() else ""
            deps = next((str(p.resolve()) for p in (current / "node_modules", checkout / "node_modules") if p.is_dir()), None)
            paths = {"Checkout": str(checkout), "Git": git, "Dependencies": deps, "Worktree": worktree}
            expected = bool((checkout / "node_modules").exists() or (current / "node_modules").is_symlink())
            verified = (git == str(checkout / ".git") and (deps or not expected)
                        and all(Path(p).resolve().is_relative_to(root) for p in paths.values() if p))
            job["run"] = {"id": row["id"], "paths": paths, "verified": bool(verified)}
        return result

    @staticmethod
    def needed(jobs):
        return RESERVE + 2 * sum(job.get("bytes", 0) for job in jobs if not job.get("destination"))

    def save(self, **fields):
        def patch(config):
            config.setdefault(KEY, {}).update(fields)
            return config
        self.update(patch)

    def start(self, selection=None, *, resume=False):
        if not self.worker.acquire(blocking=False):
            raise StorageError("A migration is already running.")
        try:
            saved = state(self.read())
            if selection is not None:
                if saved.get("disk"):
                    raise StorageError("Migration has already started.")
                volume = next((v for v in ubuntu_disk.drives() if v["serial"] == selection), None)
                if not volume:
                    raise StorageError("Reconnect the selected NTFS drive.")
                disk = {**volume, "id": uuid.uuid4().hex}
                jobs = self.inventory()
                if volume["free"] < self.needed(jobs):
                    raise StorageError("The drive needs more free space for a verified copy.")
                with guard(self.directory):
                    if state(self.read()).get("disk"):
                        raise StorageError("Migration has already started.")
                    self.save(disk=disk, jobs=jobs, preparing=True)
            elif not saved.get("disk"):
                raise StorageError("Choose a drive to start migration.")
            self.message = ""
            threading.Thread(target=self.run, args=(not resume,), name="ubuntu-migration", daemon=True).start()
        except BaseException:
            self.worker.release()
            raise

    def run(self, interactive):
        try:
            saved = state(self.read())
            disk = saved["disk"]
            if saved.get("preparing"):
                self.message = "Preparing the Linux virtual disk…"
                # An interrupted seed must never be overwritten. Each attempt
                # before the first mount owns a different folder.
                if not interactive:
                    raise StorageError("Disk setup was interrupted. Retry to prepare a new disk.")
                disk = {**disk, "id": uuid.uuid4().hex}
                self.save(disk=disk)
                ubuntu_disk.attach(disk, exported=lambda: self.save(preparing=False), elevate=True)
            else:
                ubuntu_disk.attach(disk, elevate=interactive)
            self.message = ""
            while self.step(retry=interactive):
                interactive = False
                time.sleep(10)
        except ERRORS as error:
            self.message = str(error)
        finally:
            self.worker.release()

    def step(self, *, retry=False):
        saved = state(self.read())
        root = ubuntu_disk.root(saved)
        waiting_for_idle = False
        for index, job in enumerate(saved["jobs"]):
            if job.get("destination") or (job["status"] == "Paused" and not retry):
                continue
            sources = job["sources"]
            try:
                counts = self.busy(self.runs())
                busy = sum(counts[k] for k in sources)
                if busy:
                    if job["status"] != waiting(busy):
                        self.status(index, waiting(busy))
                    waiting_for_idle = True
                    continue
                self.status(index, "Copying…")
                paths = [Path(os.path.expanduser(k)) for k in sources]
                amount = sum(ubuntu_copy.size(p) for p in paths)
                available = min(shutil.disk_usage(root).free, ubuntu_disk.selected_volume(saved["disk"])["free"])
                if available < RESERVE + amount * 2:
                    raise StorageError("The selected drive needs more free space for a verified copy.")
                copies = ubuntu_copy.prepare(paths, root)
                with guard(self.directory):
                    counts = self.busy(self.runs())
                    if any(counts[k] for k in sources):
                        raise StorageError("A run started during the copy. Retry when it has finished.")
                    if ubuntu_disk.root(state(self.read())) != root:
                        raise StorageError("The Ubuntu drive changed. Reconnect the selected drive.")
                    self.switch(index, sources, copies)
            except ERRORS as error:
                self.status(index, "Paused", str(error))
        return waiting_for_idle

    def status(self, index, status, detail=""):
        def patch(config):
            config[KEY]["jobs"][index].update(status=status, detail=detail)
            return config
        self.update(patch)

    def switch(self, index, sources, copies):
        target = self.canonical(str(copies[0].destination))

        def patch(config):
            job = config[KEY]["jobs"][index]
            if (job.get("destination") or job["sources"] != sources
                    or any(k not in config.get("repos", {}) for k in job["registered"])):
                raise StorageError("The project changed while copying. Check Settings.")
            register_move(config, sources, target, self.canonical)
            for companion in copies[1:]:
                config[KEY]["aliases"][self.canonical(str(companion.destination))] = target
            job.update(status="Moved", destination=target, detail="", copies=[str(c.destination) for c in copies])
            return config
        self.update(patch)
