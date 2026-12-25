# Finance module

Finance logs money in and out of several accounts (cash, bank, e-wallet, credit card) and keeps a monthly budget per category. It also holds every recurring bill and income (formerly the separate Subscriptions module), savings goals and debts, so it works like a complete money-management app. Logging is manual; it is not connected to any bank.

> **Dec 9, 2026:** the Subscriptions module is merged into Finance as the **Bills & Subscriptions** section. Its feature IDs (SB-xx) are kept so existing code comments stay valid.
>
> **Dec 11, 2026 (v1.3):** Finance becomes its own space. It has no entry in the main nav; the section dropdown (FN-13) is replaced by a Finance menu. **Dec 21, 2026:** Finance is back in the main nav, with its sections in a side menu (phones: a tab row).

## Purpose

- Know the total balance, the balance per account and the net worth right now.
- Know how much budget is left per category before the month ends.
- No more bills that slip by unnoticed; know the total recurring cost per month and per year.
- See the spending trend over any period, and progress toward savings goals and debts.

## Navigation

Finance is a main page (Today, Todo, Agenda, Notes, Finance), also reached with `Ctrl/⌘+K`. Each section keeps its own URL.

- **Finance menu (desktop and tablet):** a side menu left of the page with every section, in the order of the table below. It stays in view while the page scrolls.
- **Phones:** the same sections are a scrolling tab row under the page title, which stays in view with the header and starts with the active tab visible. The bottom nav does not change: Today, Todo, +, Finance, More (Agenda, Notes).
- **On the page:** a month switcher (Budgets and the Transactions calendar) and a primary "New transaction" button.

| Section | Route | Contents |
| --- | --- | --- |
| Overview | `/finance` | Total balance with safe to spend (FN-27); the next 30 days (FN-29); cards for this month in/out, net worth, budgets, bills due within 7 days and goals, each linking to its section; charts, recent transactions, accounts |
| Transactions | `/finance/transactions` | History (list or calendar view), filters, search, bulk actions |
| Budgets | `/finance/budgets` | Monthly budget per category |
| Bills & Subscriptions | `/finance/subscriptions` | Recurring bills, recurring income and recurring transfers |
| Goals | `/finance/goals` | Savings goals |
| Accounts | `/finance/accounts` | Accounts/wallets, balances, credit card statement and due dates |
| Debts | `/finance/debts` | Money owed by and to the user |
| Report | `/finance/report` | Statistics per period, CSV export |
| Categories | `/finance/categories` | Default + custom categories |

The old `/subscriptions` route redirects to `/finance/subscriptions`.

## Features

### Accounts, transactions, budgets

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| FN-01 | Accounts / wallets | Cash, Bank, E-wallet, Credit card, Other; opening balance; archive old accounts | P0 |
| FN-02 | Log transaction | Amount, expense/income, category, account, date (default today), note; large number keypad | P0 |
| FN-03 | Categories | Default categories (Food, Transport, Shopping, Bills, Entertainment, Subscriptions, Salary, Other) + custom categories with an icon | P0 |
| FN-04 | Balance | Balance per account = opening balance + income − expenses ± transfers; total of all accounts on the balance card | P0 |
| FN-05 | Transaction history | Grouped by date; filter by account, category, payee, type, date range; text search | P0 |
| FN-06 | Monthly budget | Amount per category per month; orange progress, red when > 100%; copy from last month | P0 |
| FN-07 | Charts | Spending donut by category (max 4 segments) and bars for the last 6 months | P0 |
| FN-08 | Transfers between accounts | One transfer transaction with source and destination accounts; not counted as spending | P1 |
| FN-09 | Receipt photo | Attach 1 photo per transaction | P1 |
| FN-10 | Monthly report | Summary of income, spending, difference, biggest categories; CSV export | P1 |
| FN-11 | Budget alerts | Notification when a category reaches 80% and 100%, whatever added the spending (form, split part, bill, import, debt repayment, bulk change) | P1 |
| FN-12 | Statement import | Import a bank statement CSV into an account. The account remembers the columns by header name ("Same columns as last time · Change"). Each row gets a category: from a payee named in the description, else the last transaction with the same description apart from its numbers, else the chosen default. The preview shows the first 50 rows; changing a category also changes the rows with the same description. Rows the account already has are skipped, equal rows are counted | P2 |
| FN-13 | Finance menu | Finance's sections in a side menu on desktop and a scrolling tab row on phones; month switcher + "New transaction" on the page (see Navigation). Replaces the section dropdown (v1.2) | P0 |
| FN-14 | Calculator keypad | The amount field accepts `25000+12000`, `25k`, `1.5m`, `1.5jt`; the result is shown before saving | P1 |
| FN-15 | Templates | Save a transaction as a template ("Lunch · 25,000 · Food · Cash"); one tap logs it with today's date | P1 |
| FN-16 | Smart defaults | The form remembers the last account; the 5 most-used categories are on top | P1 |
| FN-17 | Payees | Optional payee/merchant per transaction with autocomplete; picking a payee suggests its last category. The Categories page lists them to rename (a name that exists merges the two) or delete | P1 |
| FN-18 | Credit card accounts | Credit card type with statement day and due day; "Statement balance" and a reminder before the due day | P1 |
| FN-19 | Calendar view | Month grid of Transactions with the daily total in/out; tap a day → that day's transactions | P1 |
| FN-20 | Statistics per period | Report for week, month, year or a custom range: income vs spending, by category, by payee, by account | P1 |
| FN-21 | Net worth | Total of all accounts minus what is left of the debts you owe, with a monthly trend. Money owed to you is shown next to it but not counted | P1 |
| FN-22 | Savings goals | Name, target amount, optional target date, linked account; progress from transfers/contributions to the goal | P1 |
| FN-23 | Debts & loans | "I owe" / "Owed to me": person, amount, due date; partial or full repayments are transactions linked to the debt | P1 |
| FN-24 | Split transaction | One transaction split across several categories (e.g. a supermarket receipt); budgets count each part | P2 |
| FN-25 | Bulk actions | Select several transactions → change category (not split ones), account (not transfers) or date, or delete (with Undo) | P2 |
| FN-26 | Receipt scan (AI) | From a receipt photo, the assistant fills amount, date and payee; the user reviews before saving (see 08 Assistant) | P2 |
| FN-27 | Safe to spend | Balances of active accounts without credit cards, minus bills until the next recurring income (at most 31 days ahead, otherwise the end of the month), card debt, "I owe" debts due by then and money saved toward goals. A row on Today's Money card and on the overview; a tap shows the parts, each linking to its section. Below zero: "Short by IDR …" | P1 |
| FN-28 | Balance check | "Check balance" in an account's detail: enter the real balance (for a credit card, what you owe) and the difference is saved as an ordinary expense or income in "Other" with the note "Balance adjustment", dated today, with Undo. The opening balance never changes. Not offered for archived accounts | P1 |
| FN-29 | Cash flow | "Next 30 days" on the overview: the balance per day from recurring items, debts due and card payments, the lowest day marked, and the list of movements. Before everyday spending | P1 |

### Bills & Subscriptions (recurring)

Every recurring money movement: bills (Spotify, Netflix, rent, internet), recurring income (salary) and recurring transfers (monthly savings).

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| SB-01 | Add recurring item | Name, kind (expense / income / transfer), amount, cycle (weekly/monthly/yearly, every x), next date, account (and destination account for transfers), category | P0 |
| SB-02 | List | Ordered by nearest date; initial logo in a green or peach tone; "Today", "in x days" chips; filter by kind | P0 |
| SB-03 | Total | Dark green card: total bills per month (yearly ÷ 12, weekly × 52 ÷ 12) + estimate per year; recurring income shown separately | P0 |
| SB-04 | Reminders | Notification x days before (default 1 day before) and on the day at 8:00 AM | P0 |
| SB-05 | Confirm | On the day: "Paid" / "Received" → a transaction is created and the date moves forward one cycle; "Skip" → moves forward with no transaction. A bill left unpaid doesn't hold back the next one: each waits as its own charge, the oldest shown first. Resuming a paused item skips the bills of that time. Also available as a button on the push notification | P0 |
| SB-06 | Pause & cancel | Pause (no reminders, not counted in the total) or cancel with an end date | P0 |
| SB-07 | History | List of charges per item: date, amount, status (paid/skipped/pending) | P1 |
| SB-08 | Free trial | Trial end date + a reminder before the trial becomes paid | P1 |
| SB-09 | Price change | Change the amount from the next charge on; old history stays | P1 |
| SB-10 | Suggestions | Detect similar recurring transactions and offer to turn them into a recurring item | P2 |

## Main flows

1. + button (or "New transaction" in the Finance header) → Log transaction → type the amount (or pick a template) → pick a category (most used on top) → Save. Balance, budget and Today update immediately. Or type "25k kopi" in the universal input → preview Food · IDR 25,000 → `Enter` (CX-06).
2. Tap a transaction, bill, goal, debt or account → read-only detail (CX-07) with its primary action (bill: Paid / Skip; goal: Add money; debt: Record payment), Edit and Delete (goals and accounts: Archive). Goals and debts list their money movements there, an account links to its transactions. Row actions (CX-08): transaction Duplicate / Delete, bill Paid / Skip.
3. Start of the month: banner "Set December budget" → copy from November → adjust as needed.
4. A bill is confirmed (in the app or from the notification) → a transaction in its category is created in the chosen account.
5. Salary arrives → "Received" on the recurring income → an income transaction; the next date moves one month.
6. Goals → "Add money" → a transfer from an account to the goal's account, progress goes up.
7. Debts → "Record payment" → a transaction linked to the debt; the remaining amount goes down, and at 0 the debt is marked settled.

## Business rules

- Amounts are stored as whole rupiah integers (`bigint`), always positive; the direction comes from `type` (`income`, `expense`, `transfer`).
- Expenses are shown with a − sign in the normal text color; red is only for an exceeded budget and negative balances.
- Budgets are computed from `expense` transactions (or split parts) with the same category in the same calendar month; transfers are not counted.
- A category that has been used (by a transaction, split part, budget or recurring item) cannot be deleted, only archived.
- An account balance may be negative (e.g. a credit card), shown in red.
- Credit card: the statement balance = expenses − payments between the last two statement days (the statement day closes its period); paying the card is a transfer from another account.
- Recurring items: each date becomes one `subscription_charges` row with status `pending`, created when it enters the reminder window. The next date is computed from the charge date, not the confirmation date; a charge on the 31st falls on the last day of shorter months. A `pending` charge more than 3 days past is "Overdue" (red chip) and can still be confirmed. Paused or cancelled items are not in the total and create no new charges. A transaction from a charge is linked to it; deleting the transaction returns the charge to `pending`.
- Goals: progress = sum of contributions (transfers linked to the goal) − withdrawals; reaching the target shows "Goal reached" but does not close the goal automatically. The account of a goal with contributions cannot be changed.
- Debts: remaining = amount − linked repayments. A debt settles when it is fully repaid and reopens when a repayment is deleted or edited, or its amount changes, so that it no longer is; one marked settled by hand with money still open stays settled; net worth subtracts open "I owe" debts and adds open "Owed to me" debts.
- Upcoming money (FN-27, FN-29): every unpaid charge of an active item with its own amount (overdue counts today), then every billing date without a charge; a paid or skipped date is not counted again.
- Safe to spend subtracts bills charged to a card too, and leaves out recurring transfers, expected income and "I owe" debts without a due date. Income that is late or due today does not set the date.
- Cash flow: a card's current debt leaves on its due day; a card without one is named as not included. Bills charged to a card are not subtracted, transfers between spendable accounts change nothing, and money owed to you is left out.
- Split transaction: the parts must add up exactly to the transaction amount. The category filter finds a transaction by any of its parts, and the CSV has one line per part.

## Acceptance criteria

- [ ] An account balance equals its opening balance + the sum of its transactions, including after edits and deletes.
- [ ] A transfer of IDR 100,000 reduces the source account and increases the destination; the total balance stays the same.
- [ ] Budget progress changes after a transaction is saved, without reloading.
- [ ] The 6-month chart shows the same numbers as the report.
- [ ] Every Finance section is reachable from the side menu on desktop and from the tab row on phones; the main nav stays the same on every page; `/subscriptions` redirects.
- [ ] Finance is in the main nav (top on desktop, bottom on phones), and also opens from the Money card on Today and from `Ctrl/⌘+K`.
- [ ] The monthly total is correct for a mix of weekly, monthly and yearly cycles.
- [ ] Confirming creates exactly one transaction and moves the date forward exactly one cycle.
- [ ] Reminders 1 day before and on the day are sent for every active recurring item.
- [ ] A recurring item on the 31st is charged on Feb 28/29.
- [ ] `25k+12.5k` in the amount field saves IDR 37,500.
- [ ] A split transaction counts each part in its own category budget.
- [ ] Net worth = total balance − open "I owe" + open "Owed to me".
- [ ] Safe to spend equals the sum of the parts in its dialog.

## Data

Tables `wallets`, `categories`, `transactions`, `budgets`, `subscriptions`, `subscription_charges`, `payees`, `transaction_splits`, `transaction_templates`, `goals` and `debts` (see the ERD).
