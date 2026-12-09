# Today module

Today is the first screen after sign-in: one page that summarizes today's tasks, money, schedule and bills, then takes the user to the right module with one tap. This module only reads data; all writes happen in the source module.

## Purpose

- Answer "what do I need to do today" in ≤ 5 seconds without opening another module.
- Be the entry point for quick add (the + button) for every kind of data.
- Give a light nudge through this week's goal and a greeting that follows the time of day.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| TY-01 | Greeting | "Good morning/afternoon/evening, {name}" by local time (04–12, 12–18, 18–04) and today's date | P0 |
| TY-02 | 4 stat tiles | Tasks done (x/y today), spending today, number of events today, bills due ≤ 7 days; each tile opens its module | P0 |
| TY-03 | This week's goal | Teal card: progress of tasks done this week vs the goal (default 80%), with an encouraging line | P0 |
| TY-04 | Balance card | Total balance of all accounts + change vs last month; can be hidden with the eye icon | P0 |
| TY-05 | Today's tasks | Up to 5 tasks: overdue first, then due today by time; check off right here | P0 |
| TY-06 | Agenda preview | 7-day strip + timeline of today's events; the event in progress is marked | P0 |
| TY-07 | Due soon | 2–3 nearest subscriptions (≤ 7 days) with a "Today" / "in x days" chip | P0 |
| TY-08 | Spending this month | 4-segment donut by category + percent of budget used | P0 |
| TY-09 | Global + button | Sheet with a universal input (CX-06) and the choices Add task, Log transaction, Add event, Write note, Ask AI | P0 |
| TY-10 | Arrange cards | The user hides or reorders cards | P1 |
| TY-11 | Evening summary | 9:00 PM notification: unfinished tasks + total spending today, option to move them to tomorrow | P1 |
| TY-12 | Weekly summary | A card every Monday: last week vs this week (tasks, money) | P2 |
| TY-13 | Focus mode | A "Next up" view: only the next task and the next event, with Done/Open buttons; toggled from the Today header | P2 |
| TY-14 | Flexible weekly goal | The goal card tracks one of: tasks done (default), staying within the monthly budget, or a savings goal (Finance FN-22); chosen in Settings | P2 |
| TY-15 | Getting started | For new users: optional sample data (removable with one tap) and a checklist card (add an account, a task, an event, a bill; turn on notifications) that disappears when done | P2 |

## Main flows

1. The user opens the app → Today loads the summary from cache, then refreshes from the server.
2. The user checks a task in the Tasks card → the "Tasks done" tile and this week's goal go up, toast "Task marked done · Undo".
3. The user taps a tile or card → goes to the related module with the matching filter (e.g. Finance → Today).

## Business rules

- "Today" follows the time zone in Settings; the day changes at 12:00 AM local time.
- Spending today = sum of expense transactions dated today, excluding transfers between accounts.
- Bills due soon = active subscriptions whose next billing date is ≤ 7 days away; paused ones are not counted.
- Empty data shows an empty state with one call to action ("No tasks for today. Add one small task.").

## Acceptance criteria

- [ ] The screen renders in < 1.5 seconds on 4G with 500 tasks and 2,000 transactions.
- [ ] Checking a task updates the tile, goal and list without reloading the page.
- [ ] Every number matches the number in its source module.
- [ ] Desktop and mobile views match the DashboardDesktop and DashboardMobile mockups.

## Data used

No tables of its own. Reads `tasks`, `events`, `transactions`, `wallets`, `budgets`, `subscriptions` and `user_settings` (see the ERD).
