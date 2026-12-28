"""What a basket costs. The rules are in docs/pricing.md."""
from dataclasses import dataclass
from datetime import date

from shop.money import percent

DELIVERY = 395
FREE_DELIVERY_FROM = 5000
MEMBER_PERCENT = 10
SPRING_PERCENT = 15
WELCOME_OFF = 500
WELCOME_FROM = 3000
GIFT_CARD = "gift-card"


class CodeError(ValueError):
    """A code the shop does not know, or one that has not started or has ended."""


@dataclass(frozen=True)
class Quote:
    subtotal: int
    discount: int
    delivery: int

    @property
    def total(self):
        return self.subtotal - self.discount + self.delivery


def in_spring(today):
    return date(today.year, 3, 1) <= today <= date(today.year, 5, 31)


def check_code(code, today):
    if code not in (None, "WELCOME5", "SPRING15"):
        raise CodeError("The shop has no code %s." % code)
    if code == "SPRING15" and not in_spring(today):
        raise CodeError("SPRING15 works from 1 March to 31 May.")


def price(basket, *, member=False, code=None, today):
    for line in basket:
        if line["quantity"] < 1:
            raise ValueError("A line needs a quantity of 1 or more.")
    check_code(code, today)
    subtotal = sum(line["unit_pence"] * line["quantity"] for line in basket)
    goods = [line for line in basket if line["category"] != GIFT_CARD]
    full = sum(line["unit_pence"] * line["quantity"] for line in goods)
    discount = sum(line["unit_pence"] * (line["quantity"] // 3) for line in goods)
    rate = MEMBER_PERCENT if member else 0
    if code == "SPRING15":
        rate = max(rate, SPRING_PERCENT)
    discount += percent(full - discount, rate)
    if code == "WELCOME5" and full - discount >= WELCOME_FROM:
        discount += WELCOME_OFF
    delivery = 0 if not goods or full - discount >= FREE_DELIVERY_FROM else DELIVERY
    return Quote(subtotal, discount, delivery)
