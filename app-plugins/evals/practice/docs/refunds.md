# Refunds

`shop.refunds.refund(order, request, payments, ledger, now)` pays money back to a customer, records it, and returns the pence it paid. `now` is the time in the shop, with its time zone.

1. A customer can ask for a refund up to 30 days after the order was delivered, the thirtieth day included.
2. A request names some lines and how many of each. Nobody can get back more of a line than they bought, counting what they already had refunded.
3. A line pays back its share of what the customer paid for it, rounded down to the penny. The refund that returns the last of a line pays whatever is left of it, so all of a line's refunds together come to exactly what was paid.
4. The delivery charge comes back only when a single request returns the whole order.
5. A refund over £100 needs a name in `approved_by`, which the till lets only managers fill in. It cannot be the person who asked for the refund.
6. The same request can arrive twice, when a till loses its connection. It has the same `id`, and it never pays twice.
7. When the payment company refuses, nothing is recorded and the error reaches the caller.
8. The ledger keeps times in UTC. Its daily total is for the shop's own day in London.
9. Each till keeps a ledger, and merging takes in the other till's entries. An entry both of them have is kept once.
10. The statement has a line for each entry, with its amount as `£12.34` for money in and `-£12.34` for money out.
