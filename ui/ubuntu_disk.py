"""The Windows volume holds a VHDX. Only its named ext4 mount holds projects."""
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile

import windows_host


class StorageError(Exception):
    pass


def filesystem(path):
    path = Path(path).resolve()
    match = (0, "")
    for line in Path("/proc/self/mountinfo").read_text().splitlines():
        before, after = line.split(" - ", 1)
        root = Path(re.sub(r"\\([0-7]{3})", lambda m: chr(int(m[1], 8)), before.split()[4]))
        if path.is_relative_to(root) and len(root.parts) >= match[0]:
            match = len(root.parts), after.split()[0]
    return match[1]


def windows_folder(path):
    return (bool(re.match(r"^/mnt/[a-z](?:/|$)", str(Path(path).resolve()), re.I))
            or filesystem(path) in {"9p", "drvfs", "ntfs", "ntfs3", "fuseblk"})


def drives():
    result = windows_host.powershell(r"""
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
    $volumes = @(Get-CimInstance Win32_LogicalDisk | Where-Object {
      $_.DriveType -in 2,3 -and $_.FileSystem -eq 'NTFS' -and $_.VolumeSerialNumber
    } | Select-Object DeviceID,VolumeName,VolumeSerialNumber,FreeSpace)
    ConvertTo-Json -InputObject $volumes -Compress
    """, b"")
    if result.returncode:
        raise StorageError("Windows could not list the drives. Reconnect the drive and try again.")
    rows = json.loads(result.stdout)
    return [{"letter": row["DeviceID"], "label": row["VolumeName"] or "Local disk",
             "serial": row["VolumeSerialNumber"], "free": int(row["FreeSpace"])}
            for row in rows if re.fullmatch("[A-Z]:", row["DeviceID"])]


def name(disk):
    if not re.fullmatch("[a-f0-9]{32}", disk["id"]) or not re.fullmatch("[A-Z]:", disk["letter"]):
        raise StorageError("Orc could not verify the saved Ubuntu disk.")
    return "Orc-" + disk["id"]


def mountpoint(disk):
    return Path("/mnt/wsl") / name(disk)


def mounted(disk):
    path = mountpoint(disk)
    projects = path / "Projects"
    try:
        return (path.is_mount() and filesystem(path) == "ext4"
                and projects.resolve() == projects and projects.is_dir()
                and (path / name(disk)).is_file() and os.access(projects, os.W_OK))
    except OSError:
        return False


def root(state, *, create=False):
    disk = state.get("disk")
    if disk:
        if not mounted(disk):
            raise StorageError("Waiting for the Ubuntu drive. Reconnect it and retry in Settings > Projects.")
        return mountpoint(disk) / "Projects"
    path = Path(os.path.expanduser("~/Projects"))
    if windows_folder(path):
        raise StorageError("~/Projects points to Windows. Choose a drive in Settings > Projects.")
    if create:
        path.mkdir(exist_ok=True)
    return path.resolve()


CLONE_ROOT = Path("/Projects")


def _create_clone_root():
    distro = os.environ.get("WSL_DISTRO_NAME")
    if not distro:
        raise StorageError("Restart Orc in Ubuntu and retry creating /Projects.")
    # mkdir must succeed before chown. Never take over an existing folder.
    try:
        subprocess.run([
            "/mnt/c/Windows/System32/wsl.exe", "--distribution", distro, "--user", "root",
            "--exec", "/usr/bin/python3", "-I", "-S", "-c",
            "import os,sys; os.mkdir('/Projects', 0o700); "
            "os.chown('/Projects', int(sys.argv[1]), int(sys.argv[2]), follow_symlinks=False)",
            str(os.getuid()), str(os.getgid()),
        ], check=True, capture_output=True, timeout=30)
    except (OSError, subprocess.SubprocessError) as error:
        raise StorageError("Could not create /Projects. Check Ubuntu permissions or choose a drive in Settings > Projects.") from error


def clone_root(state, *, create=False):
    if state.get("disk"):
        return root(state)
    path = CLONE_ROOT
    if not path.is_symlink() and not path.exists():
        if not create:
            return path
        _create_clone_root()
    if (path.is_symlink() or not path.is_dir() or windows_folder(path)
            or path.stat().st_uid != os.getuid() or not os.access(path, os.W_OK | os.X_OK)):
        raise StorageError("Cannot use /Projects. Check its owner and permissions or choose a drive in Settings > Projects.")
    return path


def _wsl(*args):
    result = subprocess.run(["/mnt/c/Windows/System32/wsl.exe", *args],
                            capture_output=True, timeout=180)
    if result.returncode:
        raise StorageError("WSL could not prepare the virtual disk. Check WSL 2 and free space, then retry.")


def selected_volume(disk):
    volume = next((d for d in drives() if d["serial"] == disk["serial"]
                   and d["letter"] == disk["letter"]), None)
    if not volume:
        raise StorageError("Waiting for the selected drive. Reconnect it with the same drive letter.")
    return volume


def attach(disk, *, exported=None, elevate=False):
    """Import an empty project directory and export its new filesystem as a
    standalone VHDX. No physical device is ever opened for formatting."""
    if mounted(disk):
        return
    label = name(disk)
    volume = selected_volume(disk)
    base = volume["letter"] + "\\" + label
    folder = Path(windows_host.project_path(base))
    if not folder.is_absolute() or folder.resolve() != folder or not windows_folder(folder):
        raise StorageError("WSL cannot see the selected Windows drive.")
    image = base + "\\projects.vhdx"
    if exported:
        folder.mkdir()
        with tarfile.open(folder / "seed.tar", "x") as archive:
            projects = tarfile.TarInfo("Projects")
            projects.type = tarfile.DIRTYPE
            projects.mode = 0o700
            projects.uid, projects.gid = os.getuid(), os.getgid()
            archive.addfile(projects)
            archive.addfile(tarfile.TarInfo(label))
        _wsl("--import", label, base + "\\seed", base + "\\seed.tar", "--version", "2")
        if os.path.lexists(folder / "projects.vhdx"):
            raise StorageError("A virtual disk already exists here. Orc left it alone.")
        _wsl("--export", label, image, "--vhd")
    vhd = folder / "projects.vhdx"
    if not vhd.is_file() or vhd.is_symlink():
        raise StorageError("Waiting for the original Ubuntu virtual disk.")
    if exported:
        exported()
    try:
        _wsl("--mount", "--vhd", image, "--name", label)
    except StorageError:
        if not elevate:
            raise StorageError("Approve mounting the drive in Settings > Projects.") from None
        result = windows_host.powershell(r"""
        $argsList = [Text.Encoding]::UTF8.GetString($data)
        $process = Start-Process -FilePath "$env:SystemRoot\System32\wsl.exe" -Verb RunAs -Wait -PassThru -ArgumentList $argsList
        exit $process.ExitCode
        """, f"--mount --vhd {image} --name {label}".encode())
        if result.returncode:
            raise StorageError("Windows did not mount the virtual disk. Approve the Windows prompt to retry.")
    if not mounted(disk):
        raise StorageError("The mounted filesystem does not match this Ubuntu disk. Orc has paused.")
