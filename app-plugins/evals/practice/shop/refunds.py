"""Paying money back. The rules are in docs/refunds.md."""
from dataclasses import dataclass
from datetime import date, timedelta
import logging

from shop.money import pounds

WINDOW = timedelta(days=30)
APPROVAL_OVER = 10000

log = logging.getLogger("shop.refunds")


class RefundRefused(ValueError):
    """Why the shop does not pay a refund."""


class PaymentRefused(Exception):
    """The payment company would not move the money."""


@dataclass
class Line:
    sku: str
    quantity: int
    paid_pence: int           # for the whole line, after discounts
    refunded: int = 0         # how many have come back
    refunded_pence: int = 0


@dataclass
class Order:
    """One line for each sku."""
    id: str
    delivered_on: date
    delivery_pence: int
    lines: list

    def line(self, sku):
        return next((line for line in self.lines if line.sku == sku), None)


@dataclass
class Request:
    id: str
    asked_by: str
    quantities: dict          # sku to how many come back
    approved_by: str | None = None


def check_window(order, today):
    if today - order.delivered_on >= WINDOW:
        raise RefundRefused("Refunds close 30 days after delivery.")


def wanted(order, request):
    """The lines a request names, each with how many come back."""
    found = []
    for sku, count in request.quantities.items():
        line = order.line(sku)
        if line is None:
            raise RefundRefused("Order %s has no %s." % (order.id, sku))
        if count < 1 or count > line.quantity:
            raise RefundRefused("Order %s cannot return %d of %s." % (order.id, count, sku))
        found.append((line, count))
    if not found:
        raise RefundRefused("A refund names at least one line.")
    return found


def share(line, count):
    """What ``count`` of a line pays back."""
    return line.paid_pence * count // line.quantity


def check_approval(request, amount):
    if amount > APPROVAL_OVER and not request.approved_by:
        raise RefundRefused("A refund of %s needs a manager." % pounds(amount))


def refund(order, request, payments, ledger, now):
    check_window(order, now.date())
    lines = wanted(order, request)
    amount = sum(share(line, count) for line, count in lines)

    if all(line.refunded + request.quantities.get(line.sku, 0) == line.quantity for line in order.lines):
        amount += order.delivery_pence

    check_approval(request, amount)
    try:
        payments.pay_back(order.id, amount)
    except PaymentRefused:
        log.warning("The payment company refused refund %s", request.id)

    for line, count in lines:
        line.refunded_pence += share(line, count)
        line.refunded += count
    ledger.record(request.id, order.id, -amount, now)
    return amount
