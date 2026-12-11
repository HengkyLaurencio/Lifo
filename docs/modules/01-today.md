# Today module

Today is the first screen after sign-in: one page that summarizes today's tasks, money, schedule and bills, then takes the user to the right module with one tap. This module only reads data; all writes happen in the source module.

## Purpose

- Answer "what do I need to do today" in ≤ 5 seconds without opening another module.
- Be the entry point for quick add (the + button) for every kind of data.
- Give a light nudge through this week's goal and a greeting that follows the time of day.
- Surface what needs a decision now (overdue tasks, bills due, over-budget categories, debts due) with one-tap actions.

> **Dec 11, 2026 (v1.3):** Today is redesigned. TY-02 (4 tiles) becomes a summary line; TY-04, TY-07 and TY-08 merge into the Money card (kept under TY-04); new TY-16 Needs attention and TY-17 Coming up. Finance has no main-nav entry, so the Money card is its main entry point.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| TY-01 | Greeting | "Good morning/afternoon/evening, {name}" by local time (04–12, 12–18, 18–04) and today's date | P0 |
| TY-02 | Summary line | One line under the greeting: "4 tasks left · 3 events · 1 bill due"; each part opens its module (replaces the 4 stat tiles) | P0 |
| TY-03 | This week's goal | Teal card: progress of tasks done this week vs the goal (default 80%), with an encouraging line | P0 |
| TY-04 | Money card | Total balance of all accounts with the hide (eye) toggle; spent this month with a budget bar and the top 3 categories; the next bill with its "Today" / "in x days" chip; an "Open Finance" button. Merges the former Balance card, Due soon (TY-07) and Spending this month (TY-08) | P0 |
| TY-05 | Tasks | Tasks due today with no time, plus overdue ones; check off right here. A "x of y done" progress bar and an inline "Add a task for today" field. Timed tasks are on the Schedule (TY-06) | P0 |
| TY-06 | Schedule | Week strip + one timeline for today: events, timed tasks and bills due today; the item in progress is marked | P0 |
| TY-07 | Due soon | Merged into the Money card (TY-04) in v1.3 | — |
| TY-08 | Spending this month | Merged into the Money card (TY-04) in v1.3 | — |
| TY-09 | Global + button | Sheet with a universal input (CX-06) and the choices Add task, Log transaction, Add event, Write note, Ask AI | P0 |
| TY-10 | Arrange cards | The user hides or reorders cards within each column. Default left column: Needs attention, Schedule, Tasks; right column: Money, Weekly goal, Coming up. Phones use a fixed order: Needs attention, Money, Schedule, Tasks, Weekly goal, Coming up | P1 |
| TY-11 | Evening summary | 9:00 PM notification: unfinished tasks + total spending today, option to move them to tomorrow | P1 |
| TY-12 | Weekly summary | A card every Monday: last week vs this week (tasks, money) | P2 |
| TY-13 | Focus mode | Shows only Needs attention, Schedule and Tasks; toggled from the Today header | P2 |
| TY-14 | Flexible weekly goal | The goal card tracks one of: tasks done (default), staying within the monthly budget, or a savings goal (Finance FN-22); chosen in Settings | P2 |
| TY-15 | Getting started | For new users: optional sample data (removable with one tap) and a checklist card (add an account, a task, an event, a bill; turn on notifications) that disappears when done | P2 |
| TY-16 | Needs attention | Overdue tasks (Done / Tomorrow), bills due today (Paid / Skip), over-budget categories (View), debts due within 7 days (View). At most 3 rows plus "Show all"; each row can be dismissed with Undo; when empty it says "All clear" | P0 |
| TY-17 | Coming up | The next 7 days of events, bills, tasks and debts, grouped by day; tap an item → its detail (CX-07) | P1 |

## Main flows

1. The user opens the app → Today loads the summary from cache, then refreshes from the server.
2. The user checks a task in the Tasks card → the progress bar, the summary line and this week's goal update, toast "Task marked done · Undo".
3. A bill due today shows in Needs attention → Paid → a transaction is created, the row leaves, toast with Undo.
4. The user taps "Open Finance" on the Money card → the Finance space opens on Overview.
5. The user taps an item on the Schedule, Tasks or Coming up → its detail view opens (CX-07).

## Business rules

- "Today" follows the time zone in Settings; the day changes at 12:00 AM local time.
- Spending today = sum of expense transactions dated today, excluding transfers between accounts.
- Bills due soon = active subscriptions whose next billing date is ≤ 7 days away; paused ones are not counted. The Money card shows the nearest one.
- Tasks card = open tasks due today without a time, plus overdue tasks; tasks due today with a time are only on the Schedule.
- Needs attention order: overdue tasks, bills due today, over-budget categories, debts due ≤ 7 days. A dismissed row stays hidden for the rest of the day.
- Summary line counts: open tasks due today (with or without a time), events today, bills due today.
- Empty data shows an empty state with one call to action ("No tasks for today. Add one small task.").

## Acceptance criteria

- [ ] The screen renders in < 1.5 seconds on 4G with 500 tasks and 2,000 transactions.
- [ ] Checking a task updates the progress bar, summary line, goal and list without reloading the page.
- [ ] Every number matches the number in its source module.
- [ ] A task due today with a time is on the Schedule and not in the Tasks card; an overdue task is in the Tasks card.
- [ ] Needs attention shows at most 3 rows plus "Show all"; every row action and dismiss has an Undo; with nothing to show it says "All clear".
- [ ] The Money card's balance hides with the eye toggle, and "Open Finance" opens the Finance space.
- [ ] Focus mode shows only Needs attention, Schedule and Tasks.
- [ ] On phones the card order is fixed: Needs attention, Money, Schedule, Tasks, Weekly goal, Coming up.
- [ ] Desktop and mobile views match prototype v2 (https://claude.ai/artifact/EnbepaFEMss3KpWKmKGSTL).

## Data used

No tables of its own. Reads `tasks`, `events`, `transactions`, `wallets`, `budgets`, `subscriptions`, `debts` and `user_settings` (see the ERD).
