# Today module

Today is the first screen after sign-in: one page that summarizes today's tasks, money, schedule and bills, then takes the user to the right module with one tap. This module only reads data; all writes happen in the source module.

## Purpose

- Answer "what do I need to do today" in ≤ 5 seconds without opening another module.
- Be the entry point for quick add (the + button) for every kind of data.
- Give a light nudge through this week's goal and a greeting that follows the time of day.
- Surface what needs a decision now (overdue tasks, bills due, over-budget categories, debts due) with one-tap actions.

> **Dec 11, 2026 (v1.3):** Today is redesigned. TY-02 (4 tiles) becomes a summary line; TY-04, TY-07 and TY-08 merge into the Money card (kept under TY-04); new TY-16 Needs attention and TY-17 Coming up. The Money card also opens Finance (in the main nav since Dec 21, 2026).

> **Dec 19, 2026 (Horizon):** New look. The greeting sits in a mountain landscape whose sky follows the time of day, and the sun's path is today's timeline (TY-18). The cards start at the foot of the mountains in up to three columns.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| TY-01 | Greeting | "Good morning/afternoon/evening, {name}" by local time (04–12, 12–18, 18–04) and today's date | P0 |
| TY-02 | Summary line | One line under the greeting: "4 tasks left, 3 events, 1 bill due"; events count down during the day ("1 event to go", "all events done"); each part opens its module (replaces the 4 stat tiles) | P0 |
| TY-03 | This week's goal | "This week" card: percent, progress bar, an encouraging line and what is left ("18 of 25 tasks done, 2 more to your 80% goal"); the whole card opens the source page | P0 |
| TY-04 | Money card | Total balance of all accounts with the hide (eye) toggle; safe to spend until the next income (FN-27), with its parts in a dialog; spent this month with a budget bar and the top 3 categories; the next bill with its "Today" / "in x days" chip. Merges the former Balance card, Due soon (TY-07) and Spending this month (TY-08) | P0 |
| TY-05 | Tasks | Tasks due today with no time, plus overdue ones; check off right here. "x of y done" in the card title, the first 6 tasks plus "Show all", and an inline "Add a task" row. Timed tasks are on the Schedule (TY-06) | P0 |
| TY-06 | Schedule | Week strip + one timeline for today: events, timed tasks and bills due today; the item in progress is marked | P0 |
| TY-07 | Due soon | Merged into the Money card (TY-04) in v1.3 | — |
| TY-08 | Spending this month | Merged into the Money card (TY-04) in v1.3 | — |
| TY-09 | Global + button | Sheet with a universal input (CX-06) and the choices Add task, Log transaction, Add event, Write note, Ask AI | P0 |
| TY-10 | Arrange cards | The user hides or reorders the cards (one list). Default on desktop: Needs attention, Tasks, Money; This week, Coming up (2 columns wide); Schedule (full width). Phones use a fixed order: Needs attention, Money, Tasks, Schedule, This week, Coming up | P1 |
| TY-11 | Evening summary | 9:00 PM notification: unfinished tasks + total spending today, option to move them to tomorrow. On the last day of the week it asks for the weekly review instead (TY-19) | P1 |
| TY-12 | Weekly summary | A card with the week's tasks and money against the week before, and a link to the review (TY-19). It shows from the last day of the week until the review is finished, at most through the second day of the next week | P2 |
| TY-13 | Focus mode | Shows only Needs attention, Schedule and Tasks; toggled below the cards | P2 |
| TY-14 | Flexible weekly goal | The goal card tracks one of: tasks done (default), staying within the monthly budget, or a savings goal (Finance FN-22); chosen in Settings | P2 |
| TY-15 | Getting started | For new users: optional sample data (removable with one tap) and a checklist card (add an account, a task, an event, a bill; turn on notifications) that disappears when done | P2 |
| TY-16 | Needs attention | Overdue tasks (Done), bills due today (Paid), over-budget categories (View), debts due within 7 days (View); Tomorrow, Skip and Hide for today are in each row's "⋮" menu, with Undo. At most 3 rows plus "Show all"; when empty it says "All clear" | P0 |
| TY-17 | Coming up | The next 7 days of events, bills, tasks and debts, nearest first, 8 items plus "Show all"; tap an item → its detail (CX-07) | P1 |
| TY-19 | Weekly review | `/review`: tasks, money and habits of the week, the tasks left over (move, change or delete them), the next week per day, and a few optional words saved as a note with the label "review". Opened from the card, the notification or the command palette. "Finish review" closes the week | P2 |
| TY-18 | Horizon scenery | Full-width landscape at the top: the sky is day (06:00–17:00), dusk (17:00–20:00) or night (moon and stars) by the Settings time zone, whatever the theme. The arc is today from 06:00 to 20:00, linear in time: the sun is now, the solid part is past, the dotted part is ahead, events are dots. See the rules below | P0 |

## Main flows

1. The user opens the app → Today loads the summary from cache, then refreshes from the server.
2. The user checks a task in the Tasks card → the count, the summary line and this week's goal update, toast "Task marked done · Undo".
3. A bill due today shows in Needs attention → Paid → a transaction is created, the row leaves, toast with Undo.
4. The user taps an item on the Schedule, Tasks or Coming up → its detail view opens (CX-07).

## Business rules

- "Today" follows the time zone in Settings; the day changes at 12:00 AM local time.
- Spending today = sum of expense transactions dated today, excluding transfers between accounts.
- Bills due soon = active subscriptions whose next billing date is ≤ 7 days away; paused ones are not counted. The Money card shows the nearest one.
- Tasks card = open tasks due today without a time, plus overdue tasks; tasks due today with a time are only on the Schedule.
- Needs attention order: overdue tasks, bills due today, over-budget categories, debts due ≤ 7 days. A dismissed row stays hidden for the rest of the day.
- Summary line counts: open tasks due today (with or without a time), events today, bills due today.
- Sun path (TY-18): at most 3 labels, chosen in this order: now, next, then past; events too close for their own label are counted on a neighbor ("Standup +2"); all events are also read out to screen readers. Times outside 06:00–20:00 sit at the ends of the arc with their real time. An event that began yesterday shows "Until 10:00 AM". All-day events get a line under the summary. At night the moon has a fixed place and only events still to come are labelled.
- Text over the scenery follows the sky, not the theme, and keeps ≥ 4.5:1 contrast (checked in `src/app/tokens.test.ts`).
- The week to review is the one that ends today, otherwise the one before; it follows the start of the week in Settings. Its numbers are counted when the page opens, not stored. One note per week at most, and none without text.
- A block of time for a task (AG-16) shows on the Schedule with the task's check: ticking it finishes the task.
- The Habits card (HB-02) is hidden on days without a planned habit.
- Empty data shows an empty state with one call to action ("No tasks for today. Add one small task.").

## Acceptance criteria

- [ ] The screen renders in < 1.5 seconds on 4G with 500 tasks and 2,000 transactions.
- [ ] Checking a task updates the count, summary line, goal and list without reloading the page.
- [ ] Every number matches the number in its source module.
- [ ] A task due today with a time is on the Schedule and not in the Tasks card; an overdue task is in the Tasks card.
- [ ] Needs attention shows at most 3 rows plus "Show all"; every row action and "Hide for today" has an Undo; with nothing to show it says "All clear".
- [ ] The Money card's balance and safe to spend, also in its dialog, hide with the eye toggle and with Hide balance.
- [ ] Focus mode shows only Needs attention, Schedule and Tasks.
- [ ] On phones the card order is fixed: Needs attention, Money, Tasks, Schedule, This week, Coming up.
- [ ] The sky changes at 06:00, 17:00 and 20:00 in the Settings time zone without a flash on load.
- [ ] Desktop and mobile views match the "Horizon combined" mockups (https://claude.ai/artifact/Dca1JjzgmYhcgAFFqooQ4d).

## Data used

No tables of its own (`user_settings.reviewed_week` marks the last week reviewed). Reads `tasks`, `events`, `transactions`, `wallets`, `budgets`, `subscriptions`, `subscription_charges`, `debts`, `goals`, `habits` and `user_settings` (see the ERD).
