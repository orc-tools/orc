"""Claude Code accounts a run can launch under.

Each Claude Code login keeps its own config directory: ``~/.claude`` by
default, or the directory CLAUDE_CONFIG_DIR names. A directory used that way
holds its own ``.claude.json``, which is what tells a second login such as
``~/.claude-two`` apart from a backup or cache folder beside it. The default
login keeps that file at ``~/.claude.json`` instead, so it is always offered.
"""
from pathlib import Path

DEFAULT = ".claude"
REMOVED = ".orc-removed"
FORGOTTEN = ".orc-forgotten"


def _folders(home, keep):
    try:
        extra = sorted(entry.name for entry in home.glob(".claude-*")
                       if (entry / ".claude.json").is_file() and keep(entry))
    except OSError:
        extra = []
    return [DEFAULT, *extra]


def available(home=None, include_removed=False):
    """Account directory names under home, the default first. A forgotten
    account is never offered, removed or not."""
    home = Path(home) if home else Path.home()
    return _folders(home, lambda entry: not (entry / FORGOTTEN).exists()
                    and (include_removed or not (entry / REMOVED).exists()))


def launch_env(name):
    """Pane environment that starts Claude Code under the named account.

    The default sets nothing. CLAUDE_CONFIG_DIR=~/.claude would make Claude
    Code look for ``~/.claude/.claude.json`` rather than ``~/.claude.json``
    and treat the default login as a fresh install."""
    if name == DEFAULT or name not in available():
        return {}
    return {"CLAUDE_CONFIG_DIR": str(Path.home() / name)}


def transcript_roots():
    """Every account's transcript folder. Session ids are UUIDs, so one is
    found under whichever account ran it."""
    home = Path.home()
    return [home / name / "projects" for name in _folders(home, lambda entry: True)]


