"""Per-project path helper under Orc's own data directory.

Private verification guides were removed; ``private_guide_path`` stays so
deployment simulation recipes (``ui/deployment.py``) keep their per-repo
``~/.orc/verification/<folder>-<hash>.deployment.json`` location.
"""

from __future__ import annotations

import hashlib
import os
from pathlib import Path
import re

PRIVATE_GUIDES_DIR = "verification"


def orc_home():
    return Path(os.environ.get("ORC_HOME", "~/.orc")).expanduser()


def private_guide_path(main_repo, home=None):
    """Per-checkout path prefix under ``~/.orc/verification``: named after the
    folder with a hash of its real path so two checkouts of the same name
    never collide."""
    real = os.path.realpath(os.path.expanduser(str(main_repo)))
    name = re.sub(r"[^A-Za-z0-9._-]+", "-", os.path.basename(real)).strip("-.") or "project"
    digest = hashlib.sha256(real.encode("utf-8")).hexdigest()[:12]
    return Path(home or orc_home()) / PRIVATE_GUIDES_DIR / ("%s-%s.md" % (name, digest))
