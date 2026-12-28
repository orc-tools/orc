"""Whole pence, and the one way the shop rounds a percentage."""


def percent(amount, rate):
    """``rate`` percent of ``amount`` pence, half a penny rounded up."""
    return (amount * rate + 50) // 100


def pounds(amount):
    """1234 as "£12.34"."""
    return "£%d.%02d" % divmod(amount, 100)
