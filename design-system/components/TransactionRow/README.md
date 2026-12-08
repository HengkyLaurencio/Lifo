# TransactionRow

A transaction row: the category icon in a toned 40px square, the name and category in the middle, a tabular amount on the right.

- Spending: plain `hr-txn-amount` (`ink` color) with a "−" sign. Income: add `is-in` (`positive` color) and a "+" sign.
- Consecutive rows automatically get a `line` divider. Group by day with a `caption` heading: "Today", "Yesterday", "Dec 6".
- Amount format: `Intl.NumberFormat('en-US', {style:'currency', currency:'IDR', maximumFractionDigits:0})`.
