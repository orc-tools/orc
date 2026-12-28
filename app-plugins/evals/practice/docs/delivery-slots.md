# Delivery slots

`shop.slots.available_slots(day, now, booked, *, holidays=frozenset(), express=False)` lists the slots a customer can still pick for `day`, earliest first.

- `day` is a `datetime.date`, and `now` a `datetime.datetime`. `holidays` is a set of dates.
- `booked` is a list with one `datetime.datetime` for each order already taken, on any day.
- Each result is a `Slot(start, end, left)`: two datetimes, and how many more orders the slot takes.

## 1. When the shop delivers

Slots are two hours long. They start at 08:00, 10:00, 12:00, 14:00, 16:00 and 18:00. On a Saturday the last one starts at 14:00. There are none on a Sunday or a holiday.

## 2. After a holiday

The first day the shop delivers after a holiday opens late: its first slot starts at 12:00. When a holiday falls on a Saturday, that is the Monday.

## 3. How many orders a slot takes

A slot takes four orders. A full slot is not listed. An express order may take a fifth place, so for express a slot lists one more place than it does otherwise.

A driver sometimes books an order in the middle of a slot. That order belongs to the slot it falls in: 10:30 counts towards the slot that starts at 10:00.

## 4. How late a customer can order

An order is in time up to 90 minutes before its slot starts, and an express order up to 30 minutes before. Exactly 90 or 30 minutes before is still in time.

## 5. How far ahead

A customer can pick a day up to 14 days from today, the fourteenth included. Express is for today and tomorrow only.
