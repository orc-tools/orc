"""Reading the ISO timestamps GitHub and Orc's own run records carry."""
from __future__ import annotations

from datetime import datetime


def iso_epoch(value):
    """``value`` in epoch seconds, or None when it is not an ISO time."""
    if not isinstance(value, str) or not value:
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return None
