"""The Amp CLI's saved accounts, read the same way by the Settings card, the
account switcher and the check before a turn."""
import json
import subprocess


def list_accounts(binary, *, run=subprocess.run, timeout=20, env=None):
    """The rows ``amp account list --json`` prints, none while signed out.
    Raises OSError, subprocess.SubprocessError or ValueError when the CLI did
    not say."""
    done = run([binary, "account", "list", "--json"], capture_output=True, text=True,
               timeout=timeout, stdin=subprocess.DEVNULL, **({"env": env} if env is not None else {}))
    if done.returncode != 0:
        raise ValueError((done.stderr or done.stdout or "").strip()[:200] or "amp account list failed")
    data = json.loads(done.stdout)
    accounts = data.get("accounts") if isinstance(data, dict) else None
    if not isinstance(accounts, list):
        raise ValueError("unexpected amp account list output")
    return [row for row in accounts if isinstance(row, dict)]


def active_account(rows):
    """The row Amp marks as in use, else the first."""
    return next((row for row in rows if any(row.get(key) is True for key in ("active", "selected", "current"))), rows[0])
