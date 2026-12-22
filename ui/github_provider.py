"""Compatibility imports for callers of the built-in GitHub service."""
from importlib import import_module


def component(name):
    return import_module("github." + name)


def enabled(home=None):
    """Older plugins can still check whether the GitHub service is installed."""
    return True
