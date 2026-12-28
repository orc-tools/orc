# Practice shop

The back end of a small corner shop: prices, delivery slots and refunds, and the one page a customer sees while an order is on its way.

- `shop/` is the code. It needs Python 3.11 or later and nothing else.
- `docs/` holds the rules the code follows. Where the code and a rule differ, the rule is right.
- `web/` is the customer's page, plain HTML and CSS with its font in `web/fonts`.
- `design/` holds pictures of screens to build.

Run the tests from the top folder:

```sh
python3 -m unittest discover -s tests -t .
```

Money is whole pence everywhere. Dates and times are the shop's own local time unless a rule says otherwise.
