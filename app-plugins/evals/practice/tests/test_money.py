import unittest

from shop.money import percent, pounds


class MoneyTest(unittest.TestCase):
    def test_half_a_penny_rounds_up(self):
        self.assertEqual(percent(5, 10), 1)
        self.assertEqual(percent(4, 10), 0)

    def test_pounds(self):
        self.assertEqual(pounds(1205), "£12.05")


if __name__ == "__main__":
    unittest.main()
