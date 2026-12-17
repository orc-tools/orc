"""Generic per-agent account discovery, launch environment, and preparation."""
import contextlib

import claude_accounts
import codex_accounts
import harnesses


def default_account(agent):
    """The default account identifier for ``agent``, or None."""
    if agent == "claude":
        return claude_accounts.DEFAULT
    if agent == "codex":
        return codex_accounts.DEFAULT
    module = harnesses.get(agent)
    fn = getattr(module, "default_account", None) if module is not None else None
    return fn() if callable(fn) else None


def available(agent, home=None, include_removed=False):
    """Available account identifiers for ``agent``."""
    if agent == "claude":
        return claude_accounts.available(home, include_removed=include_removed)
    if agent == "codex":
        return codex_accounts.available(home, include_removed=include_removed)
    module = harnesses.get(agent)
    fn = getattr(module, "available_accounts", None) if module is not None else None
    return list(fn()) if callable(fn) else []


def available_by_agent(home=None):
    """Mapping of ``agent -> [account, ...]`` for core and enabled harness agents."""
    result = {
        "claude": claude_accounts.available(home),
        "codex": codex_accounts.available(home),
    }
    for agent, module in harnesses.enabled().items():
        fn = getattr(module, "available_accounts", None)
        if callable(fn):
            accounts = list(fn())
            if accounts:
                result[agent] = accounts
    return result


def launch_env(agent, account):
    """Environment overrides to run ``agent`` under ``account``."""
    if not account:
        return {}
    if agent == "claude":
        return claude_accounts.launch_env(account)
    if agent == "codex":
        return codex_accounts.launch_env(account)
    module = harnesses.get(agent)
    fn = getattr(module, "account_launch_env", None) if module is not None else None
    return dict(fn(account)) if callable(fn) else {}


@contextlib.contextmanager
def prepare_launch(agent, account):
    """Prepare shared CLI state around spawn."""
    module = harnesses.get(agent) if account else None
    fn = getattr(module, "prepare_account_launch", None) if module is not None else None
    if callable(fn):
        with fn(account):
            yield
    else:
        yield


def account_from_data(data, agent=None):
    """Read an account choice from a request payload, keeping ``claudeAccount`` compatible."""
    if not isinstance(data, dict):
        return None
    account = data.get("account")
    if isinstance(account, str) and account:
        return account
    legacy = data.get("claudeAccount")
    if isinstance(legacy, str) and legacy and (agent is None or agent == "claude"):
        return legacy
    return None


def account_from_meta(meta):
    """Read the recorded account identifier from run metadata."""
    if not isinstance(meta, dict):
        return None
    account = meta.get("agentAccount")
    if isinstance(account, str) and account:
        return account
    legacy = meta.get("claudeAccount")
    if isinstance(legacy, str) and legacy and meta.get("harness") in (None, "claude"):
        return legacy
    return None


def account_from_launch(launch):
    """Read the recorded account identifier from ``.headless/launch.json``."""
    if not isinstance(launch, dict):
        return None
    account = launch.get("agentAccount")
    if isinstance(account, str) and account:
        return account
    legacy = launch.get("claudeAccount")
    if isinstance(legacy, str) and legacy and (launch.get("agent") or launch.get("harness")) in (None, "claude"):
        return legacy
    return None
