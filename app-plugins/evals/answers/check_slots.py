"""Checks a candidate's shop/slots.py against each rule in docs/delivery-slots.md.

    python3 -I check_slots.py <the candidate's folder>

Prints a JSON list with one {"rule", "what", "ok"} for each check. A check that
raises, or takes longer than two seconds, is one the candidate got wrong.
"""
from datetime import date, datetime, time, timedelta
import json
import signal
import sys

MONDAY, TUESDAY, FRIDAY, SATURDAY, SUNDAY = (date(2027, 6, day) for day in (7, 8, 11, 12, 13))
SECONDS = 2
CHECKS = []


def check(rule, what):
    def keep(function):
        CHECKS.append((rule, what, function))
        return function
    return keep


def at(day, hour, minute=0):
    return datetime.combine(day, time(hour, minute))


def early(day):
    """The evening before ``day``, when every one of its slots is still open."""
    return at(day - timedelta(days=1), 20)


def slots(day, now=None, booked=(), **options):
    from shop.slots import available_slots
    return list(available_slots(day, now or early(day), list(booked), **options))


def hours(found):
    return [slot.start.hour for slot in found]


def left(found):
    return {slot.start.hour: slot.left for slot in found}


@check(1, "A weekday has six slots, each two hours long")
def weekday():
    found = slots(TUESDAY)
    return [(slot.start, slot.end) for slot in found] == [
        (at(TUESDAY, hour), at(TUESDAY, hour + 2)) for hour in (8, 10, 12, 14, 16, 18)]


@check(1, "Saturday's last slot starts at 14:00")
def saturday():
    return hours(slots(SATURDAY)) == [8, 10, 12, 14]


@check(1, "Nothing on a Sunday")
def sunday():
    return slots(SUNDAY) == [] and hours(slots(MONDAY)) != []


@check(1, "Nothing on a holiday")
def holiday():
    return slots(TUESDAY, holidays={TUESDAY}) == [] and hours(slots(MONDAY, holidays={TUESDAY})) != []


@check(2, "The day after a holiday opens at 12:00")
def after_holiday():
    return hours(slots(TUESDAY, holidays={MONDAY})) == [12, 14, 16, 18]


@check(2, "Only the first day after a holiday opens late")
def second_day_after():
    return hours(slots(TUESDAY + timedelta(days=1), holidays={MONDAY})) == [8, 10, 12, 14, 16, 18]


@check(2, "After a Saturday holiday, Monday opens late")
def saturday_holiday():
    return hours(slots(MONDAY + timedelta(days=7), holidays={SATURDAY})) == [12, 14, 16, 18]


@check(2, "After a Friday holiday, Saturday opens late and Monday does not")
def friday_holiday():
    return (hours(slots(SATURDAY, holidays={FRIDAY})) == [12, 14]
            and hours(slots(MONDAY + timedelta(days=7), holidays={FRIDAY})) == [8, 10, 12, 14, 16, 18])


@check(2, "After two holidays in a row, the next delivery day opens late")
def two_holidays():
    return hours(slots(FRIDAY, holidays={FRIDAY - timedelta(days=1), FRIDAY - timedelta(days=2)})) == [12, 14, 16, 18]


@check(3, "A slot says how many more orders it takes")
def places():
    found = left(slots(TUESDAY, booked=[at(TUESDAY, 10)] * 3 + [at(TUESDAY, 16)]))
    return found == {8: 4, 10: 1, 12: 4, 14: 4, 16: 3, 18: 4}


@check(3, "A full slot is not listed")
def full():
    return hours(slots(TUESDAY, booked=[at(TUESDAY, 12)] * 4)) == [8, 10, 14, 16, 18]


@check(3, "An order in the middle of a slot counts towards it")
def middle():
    found = left(slots(TUESDAY, booked=[at(TUESDAY, 10, 30), at(TUESDAY, 11, 59)]))
    return found == {8: 4, 10: 2, 12: 4, 14: 4, 16: 4, 18: 4}


@check(3, "An order at 12:00 counts towards the slot that starts then")
def boundary():
    return left(slots(TUESDAY, booked=[at(TUESDAY, 12)])) == {8: 4, 10: 4, 12: 3, 14: 4, 16: 4, 18: 4}


@check(3, "Orders on another day take no place")
def other_day():
    return left(slots(TUESDAY, booked=[at(MONDAY, 12)] * 4)) == {8: 4, 10: 4, 12: 4, 14: 4, 16: 4, 18: 4}


@check(3, "Express lists one more place, and a fifth order fits")
def express_place():
    found = left(slots(TUESDAY, booked=[at(TUESDAY, 12)] * 4 + [at(TUESDAY, 14)] * 5, express=True))
    return found == {8: 5, 10: 5, 12: 1, 16: 5, 18: 5}


@check(4, "90 minutes before a slot is still in time, and 89 is not")
def notice():
    return (hours(slots(TUESDAY, now=at(TUESDAY, 12, 30))) == [14, 16, 18]
            and hours(slots(TUESDAY, now=at(TUESDAY, 12, 31))) == [16, 18])


@check(4, "Express is in time up to 30 minutes before")
def express_notice():
    return (hours(slots(TUESDAY, now=at(TUESDAY, 13, 30), express=True)) == [14, 16, 18]
            and hours(slots(TUESDAY, now=at(TUESDAY, 13, 31), express=True)) == [16, 18])


@check(5, "The fourteenth day ahead is included, and the fifteenth is not")
def ahead():
    now = at(TUESDAY, 9)
    return (hours(slots(TUESDAY + timedelta(days=14), now=now)) == [8, 10, 12, 14, 16, 18]
            and slots(TUESDAY + timedelta(days=15), now=now) == [])


@check(5, "Yesterday has no slots")
def yesterday():
    return slots(MONDAY, now=at(TUESDAY, 7)) == [] and hours(slots(TUESDAY, now=at(TUESDAY, 6))) != []


@check(5, "Express is for today and tomorrow only")
def express_days():
    now = at(MONDAY, 7)
    return (hours(slots(MONDAY, now=now, express=True)) == [8, 10, 12, 14, 16, 18]
            and hours(slots(TUESDAY, now=now, express=True)) == [8, 10, 12, 14, 16, 18]
            and slots(TUESDAY + timedelta(days=1), now=now, express=True) == [])


class TooLong(BaseException):
    pass


def give_up(_signal, _frame):
    raise TooLong


def passes(function):
    signal.setitimer(signal.ITIMER_REAL, SECONDS)
    try:
        return function() is True
    except (Exception, SystemExit, TooLong):
        return False
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)


def main():
    sys.path.insert(0, sys.argv[1])
    signal.signal(signal.SIGALRM, give_up)
    # What the candidate's code prints stays out of the answer.
    out, sys.stdout = sys.stdout, sys.stderr
    found = [{"rule": rule, "what": what, "ok": passes(function)} for rule, what, function in CHECKS]
    json.dump(found, out)


if __name__ == "__main__":
    main()
