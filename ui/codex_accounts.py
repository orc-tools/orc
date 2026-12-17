"""Codex accounts a run can launch under.

Each Codex login keeps its own home directory: ``~/.codex`` by default, or the
directory ``CODEX_HOME`` names. An extra login folder such as ``~/.codex-two``
holds ``auth.json`` (written by ``codex login`` under ``cli_auth_credentials_store = "file"``)
or ``.orc-account`` (kept once added/signed in so Disconnect does not hide it),
telling it apart from backups or unrelated folders. The default ``~/.codex``
login is always offered.
"""
from pathlib import Path

DEFAULT = ".codex"
REMOVED = ".orc-removed"
FORGOTTEN = ".orc-forgotten"
ACCOUNT_MARKER = ".orc-account"


def _folders(home, keep):
    try:
        extra = sorted(
            entry.name for entry in home.glob(".codex-*")
            if entry.is_dir() and not entry.is_symlink()
            and ((entry / "auth.json").is_file() or (entry / ACCOUNT_MARKER).is_file())
            and keep(entry)
        )
    except OSError:
        extra = []
    return [DEFAULT, *extra]


def available(home=None, include_removed=False):
    """Account directory names under home, the default first. A forgotten
    account is never offered, removed or not."""
    home = Path(home) if home else Path.home()
    return _folders(
        home,
        lambda entry: not (entry / FORGOTTEN).exists()
        and (include_removed or not (entry / REMOVED).exists()),
    )


def launch_env(name, home=None):
    """Pane/turn environment that starts Codex under the named account.

    The default sets nothing unless ``CODEX_HOME`` is not set, leaving the
    standard ``~/.codex`` home intact.
    """
    if not name or name == DEFAULT or name not in available(home):
        return {}
    root = Path(home) if home else Path.home()
    return {"CODEX_HOME": str(root / name)}


def home_dirs(home=None, include_removed=True):
    """Every Codex home directory on disk (including removed/forgotten for
    historical rollout lookup)."""
    root = Path(home) if home else Path.home()
    return [root / name for name in _folders(root, lambda _entry: True)]


def session_roots(home=None):
    """Every account's ``sessions`` folder for rollout lookup."""
    return [folder / "sessions" for folder in home_dirs(home)]
