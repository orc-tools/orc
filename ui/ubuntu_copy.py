"""Copy a checkout without ever asking Git to change the original."""
from dataclasses import dataclass
import hashlib
import os
from pathlib import Path
import shutil
import stat
import subprocess
import tempfile

from project_setup import git_env
from ubuntu_disk import StorageError


def git(path, *args, optional=False, env=None):
    result = subprocess.run(["git", "-c", "core.fsmonitor=false", "-c", "core.hooksPath=/dev/null",
                             "-C", path, *args], capture_output=True, timeout=300,
                            env={**git_env(), "GIT_OPTIONAL_LOCKS": "0", **(env or {})})
    if result.returncode:
        if optional:
            return ""
        raise StorageError(f"Git could not verify {args[0]} in {path}. Check the checkout and retry.")
    return os.fsdecode(result.stdout).rstrip("\n")


def same_orc_history(windows, ubuntu):
    # Only the specific companion clone created for Orc is eligible. Two
    # unrelated forks can have the very same origin.
    origin = git(windows, "remote", "get-url", "origin", optional=True)
    if not origin or origin != git(ubuntu, "remote", "get-url", "origin", optional=True):
        return False
    other = git(ubuntu, "rev-parse", "--verify", "HEAD")
    return bool(git(windows, "merge-base", "HEAD", other, optional=True,
                    env={"GIT_ALTERNATE_OBJECT_DIRECTORIES": str(ubuntu / ".git/objects")}))


def recoverable_tree(source, entry, path):
    """Recognize a partially removed Orc tree by its owned path and index.
    Only create the missing reverse link inside the verified new copy."""
    expected = source.parent / (source.name + "-worktrees") / entry.name
    if (path != expected or not path.is_dir() or os.path.lexists(path / ".git")
            or not (entry / "index").is_file() or git(path, "rev-parse", "--git-dir", optional=True)):
        return False
    rows = git(source, "--git-dir=" + str(entry), "ls-files", "-sz")
    matches = 0
    for row in rows.split("\0"):
        if not row:
            continue
        fields, relative = row.split("\t", 1)
        mode, blob, stage = fields.split()
        candidate = path / relative
        if (mode.startswith("100") and stage == "0" and candidate.is_relative_to(path)
                and candidate.resolve() == candidate and candidate.is_file() and candidate.stat().st_size
                and git(source, "hash-object", "--no-filters", "--", str(candidate)) == blob):
            matches += 1
            if matches >= 2:
                return True
    return False


def checkouts(source):
    """Map worktree administration names to their actual folders."""
    admin = source / ".git"
    result = {"": source}
    if not os.path.lexists(admin):
        return result
    if not admin.is_dir() or admin.is_symlink() or (admin / "objects/info/alternates").exists():
        raise StorageError(f"{source} uses an external Git database. Make it independent before moving it.")
    if git(source, "config", "--get", "core.worktree", optional=True):
        raise StorageError(f"{source} uses a fixed Git working folder. Check core.worktree.")
    folder = admin / "worktrees"
    if folder.is_dir():
        for entry in folder.iterdir():
            link = entry / "gitdir"
            if link.resolve() != link or not link.is_file():
                raise StorageError(f"Check the Git worktree link at {link}.")
            raw = entry / link.read_text().rstrip("\n")
            target = raw.resolve()
            path = target.parent
            if (target.name != ".git" or raw.is_symlink() or path in result.values()
                    or path.is_relative_to(source) or source.is_relative_to(path)):
                raise StorageError(f"Check the Git worktree link at {link}.")
            if target.is_file():
                if Path(git(path, "rev-parse", "--absolute-git-dir")).resolve() != entry:
                    raise StorageError(f"Git worktree {path} belongs to a different repository.")
            elif not recoverable_tree(source, entry, path):
                raise StorageError(f"Reconnect or repair the linked worktree at {path}.")
            result[entry.name] = path
    return result


def signature(path, *, content):
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode):
        return ("link", os.readlink(path))
    if stat.S_ISDIR(info.st_mode):
        return ("directory",)
    if not stat.S_ISREG(info.st_mode):
        raise StorageError(f"Close the program using {path} and retry. Orc cannot copy this file type.")
    if not content:
        return ("file", info.st_size, info.st_mtime_ns, info.st_ctime_ns, info.st_mode)
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return ("file", info.st_size, stat.S_IMODE(info.st_mode), digest.digest())


def snapshot(root, *, content=False):
    result = {}
    stack = [root]
    while stack:
        for path in stack.pop().iterdir():
            relative = path.relative_to(root)
            if ".git" in relative.parts and path.name.endswith(".lock"):
                raise StorageError(f"Git is busy at {path}. Close the Git operation and retry.")
            value = signature(path, content=content)
            if value[0] == "directory":
                stack.append(path)
            if value[0] == "link" and ".git" in relative.parts:
                raise StorageError(f"Git uses a symbolic link at {path}. Check it before moving.")
            result[relative] = value
    return result


def size(source):
    paths = checkouts(source).values()
    if not Path("/proc/self/mountinfo").exists():
        return sum(p.lstat().st_size for tree in paths for p in tree.rglob("*"))
    result = subprocess.run(["du", "-sb", "--", *paths], capture_output=True, timeout=300)
    if result.returncode:
        raise StorageError(f"Could not measure {source}. Check access to its files and worktrees.")
    return sum(int(line.split(b"\t", 1)[0]) for line in result.stdout.splitlines())


def changed(before, after, root):
    if before != after:
        entry = next(key for key in before.keys() | after.keys() if before.get(key) != after.get(key))
        raise StorageError(f"{root / entry} changed during the copy. Close editors or builds and retry.")


def rebuild(path, recovery):
    # Never run a project's install scripts as a side effect of adding it.
    modules = path / "node_modules"
    manifest = path / "package.json"
    locks = {"pnpm-lock.yaml": ["pnpm", "install", "--frozen-lockfile", "--ignore-scripts"],
             "package-lock.json": ["npm", "ci", "--ignore-scripts", "--no-fund", "--no-audit"]}
    lock = next((key for key in locks if (path / key).is_file()), None)
    if not manifest.is_file() or not lock:
        if os.path.lexists(modules):
            raise StorageError(f"Orc needs an npm or pnpm lockfile in {path.name} to rebuild node_modules.")
        return
    if (path / ".git").exists() and git(path, "ls-files", "--", "node_modules"):
        raise StorageError(f"{path.name} tracks node_modules in Git. Orc left those files alone.")
    build = recovery / "install"
    build.mkdir(parents=True)
    files = [manifest, path / lock]
    if lock == "pnpm-lock.yaml" and (path / "pnpm-workspace.yaml").is_file():
        files.append(path / "pnpm-workspace.yaml")
    for file in files:
        if file.is_symlink():
            raise StorageError(f"Check the linked dependency file at {file}.")
        shutil.copy2(file, build)
    try:
        result = subprocess.run(locks[lock], cwd=build, env={**git_env(), "CI": "true"},
                                timeout=600, capture_output=True)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise StorageError(f"Could not run {locks[lock][0]} in Ubuntu for {path.name}. Check the installation.") from error
    if result.returncode:
        raise StorageError(f"{locks[lock][0]} could not install {path.name} in Ubuntu. Check the lockfile and network.")
    if os.path.lexists(modules):
        modules.rename(recovery / "node_modules")
    if (build / "node_modules").is_dir():
        (build / "node_modules").rename(modules)
    if modules.is_dir():
        for link in modules.rglob("*"):
            if link.is_symlink() and not link.resolve().is_relative_to(modules):
                raise StorageError(f"A dependency in {path.name} points outside its Ubuntu installation.")


@dataclass
class Copy:
    source: Path
    destination: Path
    trees: dict
    originals: dict

    def verify_sources(self):
        if checkouts(self.source) != self.trees:
            raise StorageError(f"The worktrees in {self.source} changed. Retry the copy.")
        for path, before in self.originals.items():
            changed(before, snapshot(path), path)


def copy_checkout(source, parent):
    trees = checkouts(source)
    main = parent / source.name
    if parent.is_relative_to(source):
        raise StorageError("The destination is inside the project.")
    originals = {}
    destinations = {}
    for key, path in trees.items():
        if parent.is_relative_to(path):
            raise StorageError("The destination is inside a worktree.")
        dest = main if not key else parent / (source.name + "-worktrees") / key
        destinations[key] = dest
        originals[path] = snapshot(path)
        shutil.copytree(path, dest, symlinks=True)
        changed(snapshot(path, content=True), snapshot(dest, content=True), path)
        if key:
            admin = main / ".git/worktrees" / key
            (dest / ".git").write_text(f"gitdir: {admin}\n")
            (admin / "gitdir").write_text(f"{dest}/.git\n")
            (admin / "commondir").write_text("../..\n")
    for key, dest in destinations.items():
        if (dest / ".git").exists():
            common = git(dest, "rev-parse", "--path-format=absolute", "--git-common-dir")
            if Path(common).resolve() != main / ".git":
                raise StorageError(f"Git still points outside {main}.")
            if git(dest, "rev-parse", "--show-toplevel") != str(dest):
                raise StorageError(f"Git could not confirm the working folder {dest}.")
        recovery = parent / "original-dependencies" / ("trees/" + key if key else "checkout")
        modules = dest / "node_modules"
        if (key and modules.is_symlink() and (trees[key] / "node_modules").resolve() == source / "node_modules"
                and (main / "node_modules").is_dir()):
            recovery.mkdir(parents=True)
            modules.rename(recovery / "node_modules")
            modules.symlink_to(main / "node_modules")
        else:
            rebuild(dest, recovery)
    if (main / ".git").is_dir():
        git(main, "fsck", "--connectivity-only", "--no-dangling")
    return Copy(source, main, trees, originals)


def prepare(sources, root):
    """Use a private new parent even after a crash. No existing path is reused."""
    if any(root.is_relative_to(p) for p in sources):
        raise StorageError("Choose a folder outside the Ubuntu projects directory.")
    parent = Path(tempfile.mkdtemp(prefix="import-", dir=root))
    copies = [copy_checkout(sources[0], parent)]
    if len(sources) == 2:
        first, second = sources
        if not same_orc_history(first, second):
            raise StorageError("The two Orc checkouts no longer share an origin and history. Check both before retrying.")
        companion = copy_checkout(second, parent / "companion")
        copies.append(companion)
        primary = copies[0].destination
        # Keep the full independent checkout too, including its index, stash
        # reflog and worktrees. Ref names can collide even with a shared base.
        prefix = "refs/orc-ubuntu/"
        if git(primary, "for-each-ref", prefix):
            raise StorageError("The orc-ubuntu reference names are already in use.")
        git(primary, "fetch", "--no-tags", "--no-write-fetch-head", "--no-auto-maintenance",
            str(companion.destination), f"refs/*:{prefix}*", f"HEAD:{prefix}HEAD")
        git(primary, "fsck", "--connectivity-only", "--no-dangling")
    for copy in copies:
        copy.verify_sources()
    return copies


def discard(destination):
    """Remove a copy that prepare made and no project uses. The original stays."""
    shutil.rmtree(destination.parent, ignore_errors=True)
