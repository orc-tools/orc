"""One window showing Orc's page from other files than the installed ones.

A window at ``/?trial=<id>`` gets its index, bundle and stylesheets from the
folder a package names for that id, under ``/trial/<id>/``. Its API, vendor
files and plugins are the installed ones, and every other window keeps the
installed page. A package takes part with ``page_files(id)``, which answers None
or ``{root, code, writes}``: a folder holding ``index.html`` and ``dist/``; a
name for its scripts, empty while they are the installed ones; and the start of
its own routes, which the window may always write to.
"""
from __future__ import annotations

import json
import os
import re
from typing import NamedTuple
from urllib.parse import parse_qs, urlsplit

PARAM = "trial"
PREFIX = "/trial/"
REFUSAL = ("This window is running a page change nobody has reviewed, so it can’t do that. "
           "Press Show before, then try again.")
GONE = "The page this window was showing is gone. Reload to go back to Orc as installed."
_ID = re.compile(r"[A-Za-z0-9_-]{16,64}")
_FILE = re.compile(r"dist/[A-Za-z0-9_-]+\.(?:js|css|json)")
# What a window with changed scripts may still write. Anything else waits, so a
# new route that ships, merges, deletes or settles is refused from the start.
# The window is known by its Referer, which stops Orc's own buttons and a
# mistaken script, not one written to get past it.
_HARMLESS = re.compile(
    r"/api/(?:presence|attachments|usage/events)"
    r"|/runs/[A-Za-z0-9][A-Za-z0-9_.-]*/(?:read|chat-send|chat-stop|attachments)")

# Outside the bundle, so it works when the bundle does not: a main script that
# will not start sends the window back to the installed page, and the button
# shows when the package put nothing in its place.
_WAY_OUT = """
<style>
#orc-trial-out { position: fixed; z-index: 2147483647; left: 50%%; top: 12px; transform: translateX(-50%%); padding: 8px 14px;
  border: 1px solid currentColor; border-radius: 8px; background: Canvas; color: CanvasText; font: 600 13px system-ui, sans-serif;
  cursor: pointer; animation: orc-trial-out 0s 5s both; }
#orc-trial-out[hidden] { display: none; }
@keyframes orc-trial-out { from { visibility: hidden; } to { visibility: visible; } }
</style>
<button id="orc-trial-out" type="button">Back to Orc as installed</button>
<script>
window.orcLeaveTrial = failed => {
  try { if (failed) sessionStorage.setItem('orcTrialFailed', %(id)s); } catch {}
  location.replace('/' + location.hash);
};
document.getElementById('orc-trial-out').onclick = () => window.orcLeaveTrial(false);
</script>
<script type="module">
import(%(main)s).catch(async () => {
  // Only a script that arrived and failed is the change's fault.
  const arrived = await fetch(%(main)s, { cache: 'no-store' }).then(answer => answer.ok, () => false);
  window.orcLeaveTrial(arrived);
});
</script>
"""


class Trial(NamedTuple):
    id: str
    root: str
    scripts: str
    writes: str

    @property
    def base(self):
        return PREFIX + self.id

    def file(self, name):
        """The path of one of its files, or None."""
        full = os.path.join(self.root, name)
        return full if _FILE.fullmatch(name) and os.path.isfile(full) else None

    def way_out(self, main):
        return ('<meta name="orc-trial-code" content="%s">' % self.scripts
                + _WAY_OUT % {"id": json.dumps(self.id), "main": json.dumps(main)})

    def may_write(self, method, path):
        return bool(self.writes and path.startswith(self.writes)) or harmless(method, path)


def harmless(method, path):
    return method == "POST" and bool(_HARMLESS.fullmatch(path))


def framed(path, referer, accept):
    """Where a page opened from a trial's window goes instead, so that what its
    own buttons write names the trial too, or None when it already does."""
    identifier = shown_by(referer)
    if not identifier or urlsplit(path).path == "/" or shown_by(path) or "text/html" not in (accept or ""):
        return None
    return "%s%s%s=%s" % (path, "&" if "?" in path else "?", PARAM, identifier)


def shown_by(url):
    """The trial id in a window's address, or None."""
    values = parse_qs(urlsplit(url or "").query).get(PARAM)
    return values[0] if values else None


def gone(runtime, identifier):
    """Whether ``identifier`` could name a trial and none is there: one closed
    from another window, or a package turned off."""
    return bool(identifier and _ID.fullmatch(identifier)) and find(runtime, identifier) is None


def find(runtime, identifier):
    """The trial a package offers under ``identifier``, or None."""
    if not identifier or not _ID.fullmatch(identifier):
        return None
    for files in runtime.collect("page_files", identifier):
        if files:
            return Trial(identifier, str(files["root"]), files["code"], files["writes"])
    return None
