"""Claude Code's and Codex's own installers, for someone who asked Orc to run one.

Orc's Welcome and Orc Installer both offer this, so what they run and how they
explain a failure live here. Each maker's script checks what it downloads and
installs into ~/.local/bin, where Orc looks for agents.

Orc Installer runs this on the Python a Mac ships, so it stays 3.9-compatible.
"""

import os
import re
import signal
import subprocess
import threading

NAMES = {"claude": "Claude Code", "codex": "Codex"}
# The address and the shell each maker's install page names.
INSTALLERS = {"claude": ("https://claude.ai/install.sh", "bash"),
              "codex": ("https://chatgpt.com/codex/install.sh", "sh")}
GUIDES = {"claude": "https://code.claude.com/docs/en/setup",
          "codex": "https://github.com/openai/codex#quickstart"}
SECONDS = 15 * 60
# Codex's script asks questions unless it is told nobody is there to answer.
ENVIRONMENT = {"CODEX_NON_INTERACTIVE": "1"}
NOT_DOWNLOADED = 70
# The script arrives whole before it runs, so a connection that drops never
# runs half of one.
SCRIPT = """
folder="$(mktemp -d)" || exit 1
trap 'rm -rf "$folder"' EXIT
curl -fsSL --connect-timeout 20 --retry 2 -o "$folder/install.sh" "$1" || exit %d
"$2" "$folder/install.sh" </dev/null
""" % NOT_DOWNLOADED
ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
# How Node, tar and curl each say that the disk is full.
NO_SPACE = re.compile(r"ENOSPC|no space left on device|fail(ed|ure) writing (body|output)", re.I)
FULL_DISK = "This computer is out of disk space. Free up about 1 GB, then try again."


def pasted(provider):
    """The line the maker's page gives people to paste into a terminal."""
    return "curl -fsSL %s | %s" % INSTALLERS[provider]


def updater(path):
    """The command that updates the Claude Code at path. Homebrew looks after
    the copies it installed, and Claude Code leaves those alone."""
    brewed = re.match(r"(.+)/Caskroom/([^/]+)/", os.path.realpath(path))
    return [brewed[1] + "/bin/brew", "upgrade", brewed[2]] if brewed else [path, "update"]


def run(provider, env, started=None, line=None, seconds=SECONDS, command=None):
    """Runs the maker's installer, or command when one is given. Returns its
    exit code, None when it ran out of time, and what it printed. started gets
    the process, for a caller that can cancel it, and line gets each line as it
    comes."""
    child = subprocess.Popen(command or ["/bin/sh", "-c", SCRIPT, "orc-agent-install", *INSTALLERS[provider]],
                             stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                             env={**env, **ENVIRONMENT}, encoding="utf-8", errors="replace",
                             start_new_session=True)
    if started:
        started(child)
    late = threading.Event()

    def stop():
        late.set()
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except OSError:
            pass

    timer = threading.Timer(seconds, stop)
    timer.daemon = True
    timer.start()
    printed = []
    try:
        with child.stdout:
            for raw in child.stdout:
                text = ANSI.sub("", raw).rstrip()
                printed.append(text)
                if line:
                    line(text)
        code = child.wait()
    finally:
        timer.cancel()
    return None if late.is_set() else code, "\n".join(printed)


def failure(provider, code, output="", updating=False):
    """Why an install that left no command behind, or an update that left the
    old one, stopped, in one sentence."""
    name = NAMES[provider]
    if NO_SPACE.search(output):
        return FULL_DISK
    if code is None:
        return "%s took too long to download. Check the internet connection, then try again." % name
    if code == NOT_DOWNLOADED:
        return "%s could not be downloaded. Check the internet connection, then try again." % name
    if code == 0 and updating:
        return "The update finished, but this %s is still too old for Orc. Try again, or follow its install guide." % name
    if code == 0:
        return "The %s installer finished, but Orc cannot find %s. Try again, or follow its install guide." % (name, name)
    # Claude Code gives its reason, then suggests --force.
    said = [text.strip() for text in output.splitlines() if text.strip() and "--force" not in text]
    return "%s did not %s%s" % (name, "update" if updating else "install", ": " + said[-1][:200] if said else ". Try again.")
