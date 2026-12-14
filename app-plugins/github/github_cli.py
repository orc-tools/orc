"""GitHub CLI (gh) sign-in and error helpers for welcome, Settings and Ship.

Uses the gh CLI directly; Orc never reads or stores GitHub tokens of its own.
Interactive sign-in launches ``gh auth login`` in Terminal on macOS or WSL,
matching Claude Code's login flow.

stdlib-only, like the rest of ui/.
"""
from __future__ import annotations

import os
import re
import sys
import threading
import time

GH_GUIDE_URL = "https://cli.github.com"
GH_MISSING_ERROR = (
    "GitHub CLI (gh) is not installed. Install it in Settings → Integrations "
    "(https://cli.github.com), then run gh auth login."
)
GH_SIGNED_OUT_ERROR = (
    "GitHub CLI is not signed in. Run gh auth login or sign in in Settings → Integrations."
)
SIGN_IN_WAIT = 5 * 60
SIGN_IN_POLL = 3

AUTH_ERROR_RE = re.compile(
    r"gh auth login"
    r"|not logged into any github hosts"
    r"|no oauth token"
    r"|to get started with github cli"
    r"|authentication failed"
    r"|requires authentication"
    r"|GH_TOKEN",
    re.I,
)


class GithubCliError(ValueError):
    pass


def gh_install(platform: str = sys.platform) -> dict[str, str]:
    """Install command and official page for the host platform."""
    if platform == "darwin":
        command = "brew install gh"
    elif platform == "win32":
        command = "winget install GitHub.cli"
    else:
        command = "sudo apt install gh"
    return {"command": command, "guide": GH_GUIDE_URL}


def is_auth_error(text: str | None) -> bool:
    """True when ``gh`` stderr/stdout reports missing GitHub authentication."""
    return isinstance(text, str) and bool(AUTH_ERROR_RE.search(text))


def auth_error_message(text: str | None = None, *, missing: bool = False) -> str | None:
    """User-facing message pointing to gh auth login and Settings → Integrations."""
    if missing:
        return GH_MISSING_ERROR
    if is_auth_error(text):
        return GH_SIGNED_OUT_ERROR
    return None


class GithubCli:
    """Interactive ``gh auth login`` launcher and sign-in state tracker."""

    def __init__(
        self,
        config_dir,
        *,
        gh_path=None,
        check_account=None,
        launch=None,
        platform: str = sys.platform,
        on_change=None,
    ):
        self.config_dir = config_dir
        if gh_path is None:
            import settings_backup
            gh_path = settings_backup.gh_path
        self.gh_path = gh_path
        if check_account is None:
            import github_repos
            check_account = lambda refresh=True: github_repos.account(refresh=refresh)
        self._check_account = check_account
        self.launch = launch
        self.platform = platform
        self.on_change = on_change
        self._lock = threading.Lock()
        self._actions = threading.RLock()
        self._signing_until = 0.0

    def signing_in(self) -> bool:
        with self._lock:
            return self._signing_until > time.time()

    def sign_in(self) -> dict[str, bool]:
        """Launch ``gh auth login`` in a Terminal window and watch until it finishes."""
        import agent_accounts
        import windows_host

        with self._actions:
            gh = self.gh_path()
            if not gh:
                raise GithubCliError("Install the GitHub CLI first.")
            with self._lock:
                if self._signing_until > time.time():
                    return {"signingIn": True}
                self._signing_until = time.time() + SIGN_IN_WAIT
            env = dict(os.environ)
            env.pop("GH_PROMPT_DISABLED", None)
            command = [gh, "auth", "login"]
            try:
                if self.launch is not None:
                    ended = self.launch(command, env)
                elif self.platform == "darwin" or windows_host.WSL:
                    ended = agent_accounts.launch_terminal_script(
                        self.config_dir,
                        "github-cli",
                        command,
                        env,
                        platform=self.platform,
                        prelude=("unset GH_PROMPT_DISABLED",),
                    )
                else:
                    raise GithubCliError("Run gh auth login in a terminal on this computer.")
            except BaseException:
                with self._lock:
                    self._signing_until = 0.0
                raise
            threading.Thread(target=self._wait, args=(ended,), daemon=True).start()
            return {"signingIn": True}

    def _wait(self, ended=None) -> None:
        while True:
            with self._lock:
                if self._signing_until <= time.time():
                    self._signing_until = 0.0
                    return
            time.sleep(SIGN_IN_POLL)
            gone = bool(ended and ended())
            try:
                login = self._check_account(refresh=True)
            except Exception:
                login = None
            if login or gone:
                with self._lock:
                    self._signing_until = 0.0
                if self.on_change:
                    try:
                        self.on_change()
                    except Exception:
                        pass
                return
