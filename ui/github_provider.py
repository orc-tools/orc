"""Locate the bundled GitHub implementation for server and standalone CLI callers."""
from functools import lru_cache
from pathlib import Path

from app_plugins import Registry, cached_module


PACKAGE = "github"
ROOT = Path(__file__).resolve().parents[1] / "app-plugins" / PACKAGE


def component(name):
    return cached_module("orc_github_" + name + "_", ROOT, name + ".py")


@lru_cache(maxsize=4)
def _registry(home):
    return Registry(home)


def enabled(home=None):
    registry = _registry(Path(home or Path.home()))
    # Standalone commands may run before the application adopts new plugins.
    state = registry._state_readonly()
    if PACKAGE not in state["installed"] and PACKAGE not in state.get("catalogSeen", ()):
        return True
    return registry.enabled_root(PACKAGE) is not None
