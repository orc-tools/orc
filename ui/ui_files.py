"""Which changed files count as visible UI.

The Design check scans these, and a run's screenshots go stale when a commit
touches one after they were taken (shots_freshness), so both read one rule.
"""
from __future__ import annotations

import re
from pathlib import PurePosixPath

UI_SUFFIXES = {
    ".html", ".htm", ".css", ".scss", ".sass", ".less", ".js", ".mjs", ".jsx",
    ".ts", ".tsx", ".vue", ".svelte", ".astro",
}
# Server-rendered markup changes what a screen shows too, but impeccable's
# detector does not read it, so only screenshot freshness counts it.
TEMPLATE_SUFFIXES = {".erb", ".haml", ".slim"}
SKIP_PARTS = {"tests", "node_modules", "vendor", "dist", "build", ".impeccable"}
# Test files sit beside the components they test: Foo.test.tsx, Foo.jest.tsx.
TEST_NAME = re.compile(r"\.(?:test|spec|jest|stories)\.[^.]+$", re.IGNORECASE)


def is_ui(path: str, *, templates: bool = False) -> bool:
    p = PurePosixPath(path)
    suffix = p.suffix.lower()
    return ((suffix in UI_SUFFIXES or (templates and suffix in TEMPLATE_SUFFIXES))
            and not p.name.endswith(".min.js") and not TEST_NAME.search(p.name)
            and not SKIP_PARTS.intersection(p.parts))
