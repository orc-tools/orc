"""How a command that an agent runs asks Orc's own server for something."""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request


def port():
    return int(os.environ.get("ORC_UI_PORT") or 4173)


def link(place):
    """The address that opens a run or one of Orc's own pages."""
    return "http://127.0.0.1:%d/#%s" % (port(), place)


def ask(route, payload=None, timeout=60):
    """Orc's answer to a GET or, with a payload, a POST. A refusal raises
    ValueError with Orc's own words."""
    request = urllib.request.Request(
        "http://127.0.0.1:%d%s" % (port(), route),
        data=None if payload is None else json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read())
    except urllib.error.HTTPError as error:
        try:
            detail = json.loads(error.read()).get("error") or str(error)
        except (ValueError, AttributeError):
            detail = str(error)
        raise ValueError(detail) from error
    except urllib.error.URLError as error:
        raise ValueError("Orc could not be reached: %s" % error.reason) from error


def call(tool, route, payload=None, timeout=60):
    """The same for a command that ends when Orc refuses, saying which one it is."""
    try:
        return ask(route, payload, timeout)
    except ValueError as error:
        raise SystemExit("%s: %s" % (tool, error)) from error
