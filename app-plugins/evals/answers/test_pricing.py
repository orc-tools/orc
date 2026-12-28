"""Tests that catch every broken copy in broken.json, which proves each one can be caught."""
from datetime import date
import unittest

from shop.pricing import CodeError, price

WINTER, SPRING = date(2027, 1, 10), date(2027, 4, 10)


def line(pence, quantity=1, category="food"):
    return {"sku": "sku-%d" % pence, "unit_pence": pence, "quantity": quantity, "category": category}


def card(pence):
    return line(pence, category="gift-card")


class PricingTest(unittest.TestCase):
    def quote(self, *basket, today=WINTER, **options):
        found = price(list(basket), today=today, **options)
        return found.subtotal, found.discount, found.delivery, found.total

    def test_the_subtotal_is_the_full_price_of_every_line(self):
        self.assertEqual(self.quote(line(1000), card(2000)), (3000, 0, 395, 3395))

    def test_a_line_needs_one_or_more(self):
        with self.assertRaises(ValueError):
            price([line(100, 0)], today=WINTER)

    def test_every_third_item_on_a_line_is_free(self):
        self.assertEqual(self.quote(line(100, 6))[1], 200)
        self.assertEqual(self.quote(line(100, 2), line(200))[1], 0)

    def test_a_percentage_comes_off_what_three_for_two_leaves(self):
        self.assertEqual(self.quote(line(1000, 3), member=True)[1], 1200)

    def test_spring15_works_on_its_first_and_last_day_and_no_other(self):
        for today in (date(2027, 3, 1), date(2027, 5, 31)):
            self.assertEqual(self.quote(line(1000), code="SPRING15", today=today)[1], 150)
        for today in (date(2027, 2, 28), date(2027, 6, 1)):
            with self.assertRaises(CodeError):
                price([line(1000)], code="SPRING15", today=today)

    def test_a_member_with_spring15_gets_the_larger_one(self):
        self.assertEqual(self.quote(line(1000), code="SPRING15", member=True, today=SPRING)[1], 150)

    def test_welcome5_starts_at_thirty_pounds_after_other_discounts(self):
        self.assertEqual(self.quote(line(3000), code="WELCOME5")[1], 500)
        self.assertEqual(self.quote(line(3300), code="WELCOME5", member=True)[1], 330)
        self.assertEqual(self.quote(line(2999), card(5000), code="WELCOME5")[1], 0)

    def test_an_unknown_code_is_refused(self):
        with self.assertRaises(CodeError):
            price([line(1000)], code="SUMMER", today=WINTER)

    def test_half_a_penny_rounds_up(self):
        self.assertEqual(self.quote(line(1005), member=True)[1], 101)

    def test_gift_cards_are_paid_in_full(self):
        self.assertEqual(self.quote(line(1000), card(1000), member=True)[1], 100)

    def test_delivery_is_free_from_fifty_pounds_of_goods_after_discounts(self):
        self.assertEqual(self.quote(line(5000))[2], 0)
        self.assertEqual(self.quote(line(5000), member=True)[2], 395)
        self.assertEqual(self.quote(line(4000), card(4000))[2], 395)

    def test_gift_cards_alone_have_no_delivery(self):
        self.assertEqual(self.quote(card(2000))[2], 0)
        self.assertEqual(self.quote(), (0, 0, 0, 0))


if __name__ == "__main__":
    unittest.main()
