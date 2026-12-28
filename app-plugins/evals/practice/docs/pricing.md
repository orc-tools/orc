# What a basket costs

`shop.pricing.price(basket, *, member=False, code=None, today)` gives a `Quote`: `subtotal`, `discount`, `delivery` and `total`, in whole pence.

A basket is a list of lines, each `{"sku", "unit_pence", "quantity", "category"}`.

1. The subtotal is every line's unit price times its quantity, before any discount. A quantity below 1 raises `ValueError`.
2. Three for two: every third item on a line is free. Three on one line makes one free, and six makes two.
3. Members get 10% off what is left after three for two.
4. The code `SPRING15` takes 15% off what is left after three for two. It works from 1 March to 31 May, both days included.
5. Member and `SPRING15` never add up. The customer gets the larger one.
6. The code `WELCOME5` takes £5 off when the goods still come to £30 or more after three for two and the member discount.
7. A code the shop does not know, or `SPRING15` outside its dates, raises `CodeError`.
8. A percentage that lands on half a penny rounds up.
9. Gift cards (category `gift-card`) are paid in full. No discount touches them, and they count towards neither the £30 nor the £50 below.
10. Delivery is £3.95. It is free once the goods come to £50 or more after every discount. A basket with nothing but gift cards, or nothing at all, has no delivery charge.
