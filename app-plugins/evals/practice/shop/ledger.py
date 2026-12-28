"""The shop's record of money in and out. The rules are in docs/refunds.md."""
from dataclasses import dataclass
from datetime import datetime, timezone

from shop.money import pounds


@dataclass(frozen=True)
class Entry:
    request_id: str
    order_id: str
    pence: int                # below zero for money paid back
    at: datetime              # UTC


class Ledger:
    def __init__(self):
        self.entries = []

    def paid_for(self, request_id):
        """What a request paid back, or None when it is new."""
        for entry in self.entries:
            if entry.request_id == request_id:
                return -entry.pence
        return None

    def record(self, request_id, order_id, pence, now):
        """Keep one entry for each request."""
        if self.paid_for(request_id) is None:
            self.entries.append(Entry(request_id, order_id, pence, now.astimezone(timezone.utc)))

    def daily_total(self, day):
        """What came in on a day, less what went out."""
        return sum(entry.pence for entry in self.entries if entry.at.date() == day)

    def merge(self, other):
        """Take in another till's entries, the oldest first."""
        known = {entry.order_id for entry in self.entries}
        self.entries.extend(entry for entry in other.entries if entry.order_id not in known)
        self.entries.sort(key=lambda entry: entry.at)

    def statement(self):
        """One line for each entry."""
        return ["%s %s" % (entry.order_id, pounds(entry.pence)) for entry in self.entries]
