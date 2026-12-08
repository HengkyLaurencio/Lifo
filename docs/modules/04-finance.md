# Finance module

Finance logs money in and out of several accounts (cash, bank, e-wallet) and keeps a monthly budget per category. Logging is manual; it is not connected to any bank.

## Purpose

- Know the total balance and the balance per account right now.
- Know how much budget is left per category before the month ends.
- See the spending trend over the last 6 months.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| FN-01 | Accounts / wallets | Cash, Bank, E-wallet, Other; opening balance; archive old accounts | P0 |
| FN-02 | Log transaction | Amount, expense/income, category, account, date (default today), note; large number keypad | P0 |
| FN-03 | Categories | Default categories (Food, Transport, Shopping, Bills, Entertainment, Subscriptions, Salary, Other) + custom categories with an icon | P0 |
| FN-04 | Balance | Balance per account = opening balance + income − expenses ± transfers; total of all accounts on the balance card | P0 |
| FN-05 | Transaction history | Grouped by date; filter by account, category, type, date range; text search | P0 |
| FN-06 | Monthly budget | Amount per category per month; teal progress, red when > 100%; copy from last month | P0 |
| FN-07 | Charts | Spending donut by category (max 4 segments) and bars for the last 6 months | P0 |
| FN-08 | Transfers between accounts | One transfer transaction with source and destination accounts; not counted as spending | P1 |
| FN-09 | Receipt photo | Attach 1 photo per transaction | P1 |
| FN-10 | Monthly report | Summary of income, spending, difference, biggest categories; CSV export | P1 |
| FN-11 | Budget alerts | Notification when a category reaches 80% and 100% | P1 |
| FN-12 | Statement import | Import a bank statement CSV with column mapping | P2 |

## Main flows

1. + button → Log transaction → type the amount → pick a category (5 most used on top) → Save. Balance, budget and Today update immediately.
2. Start of the month: banner "Set December budget" → copy from November → adjust as needed.
3. A subscription bill is confirmed → a Subscriptions-category transaction is created automatically in the chosen account.

## Business rules

- Amounts are stored as whole rupiah integers (`bigint`), always positive; the direction comes from `type` (`income`, `expense`, `transfer`).
- Expenses are shown with a − sign in the normal text color; red is only for an exceeded budget.
- Budgets are computed from `expense` transactions with the same category in the same calendar month; transfers are not counted.
- A category that has been used cannot be deleted, only archived.
- An account balance may be negative (e.g. a credit card), shown in red.

## Acceptance criteria

- [ ] An account balance equals its opening balance + the sum of its transactions, including after edits and deletes.
- [ ] A transfer of IDR 100,000 reduces the source account and increases the destination; the total balance stays the same.
- [ ] Budget progress changes after a transaction is saved, without reloading.
- [ ] The 6-month chart shows the same numbers as the monthly report.

## Data

Tables `wallets`, `categories`, `transactions`, `budgets` (see the ERD).
