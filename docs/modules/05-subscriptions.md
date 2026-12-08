# Subscriptions module

Subscriptions tracks every recurring bill (Spotify, Netflix, Google One, Canva, rent, internet) and reminds the user before it is charged. Opened from the Finance tab on mobile and from the sidebar on desktop.

## Purpose

- No more bills that slip by unnoticed.
- Know the total subscription cost per month and per year.
- Turn every bill into a transaction without retyping it.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| SB-01 | Add subscription | Name, amount, cycle (weekly/monthly/yearly, every x), next billing date, paying account, category | P0 |
| SB-02 | Subscription list | Ordered by nearest billing date; initial logo in a teal/peach tone; "Today", "in x days" chips | P0 |
| SB-03 | Total | Peach card: total per month (yearly ÷ 12, weekly × 52 ÷ 12) + estimate per year | P0 |
| SB-04 | Reminders | Notification x days before (default 1 day before) and on the day at 8:00 AM | P0 |
| SB-05 | Confirm bill | On the day: "Paid" → a transaction is created and the billing date moves forward one cycle; "Skip" → moves forward with no transaction | P0 |
| SB-06 | Pause & cancel | Pause (no reminders, not counted in the total) or cancel with an end date | P0 |
| SB-07 | Billing history | List of charges per subscription: date, amount, status (paid/skipped/pending) | P1 |
| SB-08 | Free trial | Trial end date + a reminder before the trial becomes paid | P1 |
| SB-09 | Price change | Change the amount from the next bill on; old history stays | P1 |
| SB-10 | Subscription suggestions | Detect similar recurring transactions and offer to turn them into a subscription | P2 |

## Main flows

1. Add subscription → fill in name, amount, cycle, next date → Save → it shows in the list and in the Due soon card if ≤ 7 days away.
2. 1 day before, 8:00 AM: "Spotify Premium IDR 54,990 is billed tomorrow".
3. On the day: notification + in-app toast → "Paid" → an IDR 54,990 Subscriptions-category transaction in the paying account; next date Jan 10.

## Business rules

- Each billing date becomes one `subscription_charges` row with status `pending`, created when it enters the reminder window.
- The next date is computed from the billing date, not the confirmation date; a bill on the 31st falls on the last day of shorter months.
- A `pending` charge more than 3 days past is marked "Overdue" (red chip) and can still be confirmed.
- Paused or cancelled subscriptions are not in the total and create no new charges.
- A transaction from a charge is linked to that charge; deleting the transaction returns the charge to `pending`.

## Acceptance criteria

- [ ] The monthly total is correct for a mix of weekly, monthly and yearly cycles.
- [ ] Confirming creates exactly one transaction and moves the date forward exactly one cycle.
- [ ] Reminders 1 day before and on the day are sent for every active subscription.
- [ ] A subscription on the 31st is billed on Feb 28/29.

## Data

Tables `subscriptions`, `subscription_charges`, linked to `transactions`, `wallets`, `categories` (see the ERD).
