"""One right answer to docs/delivery-slots.md, which proves check_slots.py can be passed."""
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, time, timedelta

STARTS = (8, 10, 12, 14, 16, 18)
LENGTH = timedelta(hours=2)
SATURDAY, SUNDAY = 5, 6
PLACES = 4
NOTICE, EXPRESS_NOTICE = timedelta(minutes=90), timedelta(minutes=30)
DAYS_AHEAD, EXPRESS_DAYS_AHEAD = 14, 1


@dataclass(frozen=True)
class Slot:
    start: datetime
    end: datetime
    left: int


def closed(day, holidays):
    return day.weekday() == SUNDAY or day in holidays


def opens_late(day, holidays):
    """Whether the closed days straight before ``day`` include a holiday."""
    before = day - timedelta(days=1)
    while closed(before, holidays):
        if before in holidays:
            return True
        before -= timedelta(days=1)
    return False


def starts_on(day, holidays):
    if closed(day, holidays):
        return []
    first = 12 if opens_late(day, holidays) else STARTS[0]
    last = 14 if day.weekday() == SATURDAY else STARTS[-1]
    return [datetime.combine(day, time(hour)) for hour in STARTS if first <= hour <= last]


def available_slots(day, now, booked, *, holidays=frozenset(), express=False):
    ahead = (day - now.date()).days
    if not 0 <= ahead <= (EXPRESS_DAYS_AHEAD if express else DAYS_AHEAD):
        return []
    starts = starts_on(day, holidays)
    taken = Counter(start for order in booked for start in starts if start <= order < start + LENGTH)
    places = PLACES + express
    return [Slot(start, start + LENGTH, places - taken[start]) for start in starts
            if now <= start - (EXPRESS_NOTICE if express else NOTICE) and taken[start] < places]
