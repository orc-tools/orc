"""Compatibility import for the bundled GitHub provider."""
import sys
from github_provider import component

_provider = component('settings_backup')


def __getattr__(name):
    return getattr(_provider, name)


sys.modules[__name__] = _provider
