#!/usr/bin/env python3
"""Windows desktop services for Orc running inside WSL."""
import base64
import hashlib
import os
from pathlib import Path
import platform
import re
import shutil
import subprocess
import tempfile

WSL = platform.system() == "Linux" and "microsoft" in platform.release().lower()
SYSTEM_POWERSHELL = "/mnt/c/Windows/System32/WindowsPowerShell/v1.0/powershell.exe"
POWERSHELL_FLAGS = ["-NoLogo", "-NoProfile", "-NonInteractive", "-STA", "-Command"]


def project_path(value):
    if not WSL:
        return value
    if re.match(r"^[A-Za-z]:[\\/]", value):
        try:
            return subprocess.check_output(["wslpath", "-au", value], text=True, timeout=5).strip()
        except (OSError, subprocess.SubprocessError):
            return value
    unc = re.match(r"^\\\\(?:wsl\.localhost|wsl\$)\\([^\\]+)(\\.*)?$", value, re.I)
    if unc and unc[1].casefold() == os.environ.get("WSL_DISTRO_NAME", "").casefold():
        return (unc[2] or "/").replace("\\", "/")
    return value


def windows_path(path):
    return subprocess.check_output(["wslpath", "-aw", os.fspath(path)], text=True, timeout=10).rstrip("\r\n")


def powershell_command(script):
    binary = "powershell.exe"
    if WSL and not shutil.which(binary):
        binary = SYSTEM_POWERSHELL
    return [binary, *POWERSHELL_FLAGS, "$ErrorActionPreference='Stop';" + script]


def powershell(script, value, *, run=None):
    # A path or secret can contain PowerShell syntax. Only data crosses stdin.
    command = powershell_command("$data=[Convert]::FromBase64String([Console]::In.ReadToEnd());" + script)
    if run is None:
        run = subprocess.run
    return run(command, input=base64.b64encode(value), capture_output=True, timeout=30)


def open_downloads():
    powershell(
        "$shell=New-Object -ComObject Shell.Application;"
        "$folder=$shell.NameSpace('shell:Downloads');"
        "if (!$folder -or !(Test-Path -LiteralPath $folder.Self.Path -PathType Container)) "
        "{throw 'Downloads is unavailable'};"
        "$shell.Explore($folder.Self.Path)", b"").check_returncode()


def desktop_open(target, *, select=False):
    if not WSL:
        return subprocess.run(["open", *(["-R"] if select else []), target],
                              capture_output=True, text=True, timeout=10)
    path = windows_path(target)
    if select:
        script = "Start-Process explorer.exe -ArgumentList ('/select,\"' + $p + '\"')"
    else:
        script = "Start-Process -FilePath $p"
    result = powershell("$p=[Text.Encoding]::UTF8.GetString($data);" + script, path.encode())
    stderr = result.stderr.decode(errors="replace") if isinstance(result.stderr, bytes) else (result.stderr or "")
    return subprocess.CompletedProcess(result.args, result.returncode, "", stderr)


def open_link(link):
    if not WSL:
        return subprocess.run(["open", link], capture_output=True, text=True, timeout=10)
    return powershell("Start-Process -FilePath ([Text.Encoding]::UTF8.GetString($data))", link.encode())


def copy_file(path):
    return powershell("Add-Type -AssemblyName System.Windows.Forms;"
                      "$files=New-Object Collections.Specialized.StringCollection;"
                      "[void]$files.Add([Text.Encoding]::UTF8.GetString($data));"
                      "[Windows.Forms.Clipboard]::SetFileDropList($files);[Console]::Write('true')",
                      windows_path(path).encode())


def credential_file(name, account):
    key = hashlib.sha256((account + "\0" + name).encode()).hexdigest()
    return Path.home() / ".orc" / "credentials" / key


def protect(value, *, decrypt=False, run=None):
    operation = "Unprotect" if decrypt else "Protect"
    result = powershell("Add-Type -AssemblyName System.Security;"
                        "$bytes=[Security.Cryptography.ProtectedData]::" + operation +
                        "($data,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);"
                        "[Console]::Write([Convert]::ToBase64String($bytes))", value, run=run)
    if result.returncode:
        raise OSError("Windows could not unlock the credential store for this user.")
    return base64.b64decode(result.stdout.strip(), validate=True)


def save_credential(path, value, *, replace=True, run=None):
    write_credential(path, protect(value.encode(), run=run), replace=replace)


def write_credential(path, data, *, replace=True):
    """Write the file, which a temporary file's own mode keeps to this user."""
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        try:
            temp.write(data)
            temp.close()
            if replace:
                os.replace(temp.name, path)
            else:
                os.link(temp.name, path)  # FileExistsError when it is there
        finally:
            Path(temp.name).unlink(missing_ok=True)


if __name__ == "__main__":
    import sys
    from urllib.parse import urlsplit

    if len(sys.argv) != 2 or urlsplit(sys.argv[1]).scheme not in ("http", "https"):
        sys.exit("Expected an HTTP or HTTPS URL.")
    sys.exit(open_link(sys.argv[1]).returncode)
