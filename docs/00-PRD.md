# Lifo — PRD & ERD

Dec 8, 2026 · @Hengky Laurencio

## Product summary

Lifo is an "all in one" personal dashboard that brings tasks, agenda, money, subscriptions and notes together on a single **Today** screen. One user, one account, private data; used on the web (desktop) and on mobile (PWA).

- **Who it's for:** students and young professionals juggling classes/work, monthly finances and many digital subscriptions at once.
- **Core value:** open one app in the morning and immediately know what to do, where to go, how much money is left, and which bills are due soon.
- **Product principles:** quick to capture (≤ 3 taps to add a task or transaction), calm to look at (follows the Lifo Design System), and the data belongs to the user (exportable at any time).
- **This document contains:** the general PRD (this file), per-module feature specs in **modules/**, and the database design in **ERD.md**.

## Problem, goals and non-goals

Today, daily needs are spread over 4–6 apps (to-do, calendar, a finance spreadsheet, notes, bill reminders), so bills get missed, spending goes unnoticed, and the day's plan is never visible as a whole.

**Goals**

1. One daily summary screen that answers "what do I need to do today" in ≤ 5 seconds.
2. Capture tasks, events, transactions and notes as fast as opening a chat app.
3. No more missed subscription bills: reminders the day before and on the day.
4. The user knows the remaining monthly budget per category at all times.

**Non-goals (not in the first version)**

- Collaboration or sharing with others (teams, family).
- Automatic sync with bank accounts or e-wallets.
- Focus (Pomodoro), Habits (habit tracker) and Mood journal — removed on purpose to keep the product light.
- Investments, taxes and formal accounting reports.

## Users and daily scenarios

The main persona is one person managing their own life; there are no admin or team-member roles.

| Persona | Context | Main needs |
| --- | --- | --- |
| Rina, final-year student with an internship | Thesis, internship, allowance + internship pay, 5 subscriptions | Task deadlines, class/meeting schedule, money left this month |
| Dimas, new employee | Monthly salary, installments, many meetings | Budget per category, recurring bills, meeting notes |
| Freelancer | Irregular income, many clients | Cash flow, project deadlines, notes per client |

**A day with Lifo**

1. **7:00 AM** — Open **Today**: greeting, 4 quick numbers (tasks, spending, events, upcoming bills), this week's goal, balance.
2. **7:05 AM** — Notification: "Spotify Premium IDR 54,990 is billed today" → confirm it as a transaction with one tap.
3. **12:30 PM** — + button → "Log transaction" → lunch IDR 25,000, category Food.
4. **1:00 PM** — Reminder for the event "Internship team meeting" 15 minutes before; write meeting notes from that event.
5. **9:00 PM** — Check off finished tasks, move unfinished ones to tomorrow, look at the budget left this week.

## Module map

Lifo has 6 feature modules and 1 base module (account, settings, notifications, search). The **Today** module stores no data of its own: it reads from the other 5 modules. Full specs are in each module file; table design is in the ERD.

| Module | Purpose | Main data | Core features (P0) | Spec |
| --- | --- | --- | --- | --- |
| Today | Daily summary on one screen, the app's entry point | (reads other modules) | Greeting, 4 stat tiles, this week's goal, balance, agenda, due soon, + button | 1. Today |
| Todo | Capture and finish tasks | Tasks, subtasks, projects/lists, labels | Quick add, deadline + time, priority, check off, Today/Upcoming filters | 2. Todo |
| Agenda | Class, meeting and event schedule | Events, calendars, recurrence | Week view + day timeline, recurring events, reminders | 3. Agenda |
| Finance | Log money in/out and stay on budget | Accounts/wallets, transactions, categories, budgets | Log transaction, balance per account, monthly budget per category, monthly chart | 4. Finance |
| Subscriptions | Remember recurring bills so none are missed | Subscriptions, billing history | Subscription list, monthly total, reminders the day before and on the day, confirm as transaction | 5. Subscriptions |
| Notes | Ideas, meeting notes, class notes | Notes, labels | Quick writing, pin, labels, search, link to event | 6. Notes |
| Account & Settings | Identity, preferences, notifications, data | User, preferences, notifications, devices | Sign in with Google, app PIN + biometrics, light/dark theme, time zone & currency, notification center, data export | 7. Account & Settings |

## Cross-module requirements

The rules below apply to every module; module files only list their exceptions.

| Area | Requirement |
| --- | --- |
| Platform | Responsive web (desktop ≥ 1024px with a sidebar, mobile < 768px with a bottom nav) and a PWA installable on phones. Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. |
| Appearance | Follows the Lifo Design System: light, dark and "system" themes; English UI; `en-US` formatting (IDR 4,560,000, 6:00 PM, Dec 8, 2026). Currency is IDR. |
| Quick add | The + button (FAB) is on every screen: Add task, Log transaction, Add event, Write note. Short form in a sheet, ≤ 3 required fields. |
| Notifications | One notification center; push (PWA) and in-app channels; configurable quiet hours. Details in Account & Settings. |
| Global search | One search field in the header: tasks, events, transactions, subscriptions, notes; results grouped by module, < 300 ms for 10,000 records. |
| Offline | Read the latest data without internet; added tasks/transactions/notes are stored locally and synced when online (conflicts: last write wins). |
| Security & privacy | All data belongs to one user (`user_id` on every table, row-level security). Sign-in with Google only. Every time the app opens: a 6-digit PIN (argon2id hash, locked for 5 minutes after 5 wrong attempts) or fingerprint/face via WebAuthn (passkey). HTTPS, 30-day sessions, deleting the account deletes all data within 30 days. |
| Performance | The Today screen renders in < 1.5 seconds on 4G; add/check actions feel instant (optimistic updates). |
| Accessibility | WCAG AA contrast in both themes, touch targets ≥ 40px, usable with a keyboard and a screen reader. |
| Data | Soft delete (`deleted_at`) for tasks, transactions and notes with a 5-second "Undo" and a 30-day Trash. CSV/JSON export at any time. |

## Success metrics

Targets are measured 8 weeks after the MVP release.

| Metric | Definition | Target |
| --- | --- | --- |
| Daily / monthly active users | DAU ÷ MAU | ≥ 40% |
| Morning habit | Users who open Today before 10:00 AM, ≥ 4 days a week | ≥ 30% of active users |
| Capture speed | Median time from tapping + to saved (task/transaction) | ≤ 8 seconds |
| Finance logging | Active users who log ≥ 1 transaction per day | ≥ 50% |
| Missed bills | Subscription bills that pass without being confirmed or snoozed | < 5% |
| Tasks done | Tasks with a deadline finished before the deadline | ≥ 60% |
| Retention | Users still active in week 4 | ≥ 35% |

## Phased release plan

The MVP focuses on the core daily flow; convenience features follow once there is usage data.

| Release | Contents | Gate to continue |
| --- | --- | --- |
| MVP | All P0 features: Today, Todo, Agenda, Finance (1–3 accounts, budget per category), Subscriptions with reminders, text Notes, sign in with Google + PIN/biometrics, light/dark theme, PWA | 20 test users use it for ≥ 2 weeks with no critical bugs |
| v1.1 | P1 features: subtasks, recurring tasks, transfers between accounts, monthly report, receipt photo attachments, month view in Agenda, checklists in Notes, full offline | Week-4 retention ≥ 35% |
| v2 | P2 features: Google Calendar sync, bank statement CSV import, home-screen widget, weekly summary assistant, list sharing | Decided from v1.1 user feedback |

## Assumptions and open questions

- Sign-in with a Google account only (no email + password, no Apple ID), and the app is always opened with a 6-digit PIN or fingerprint/face (optional; the PIN stays as a backup).
- One currency per user (IDR by default); multiple currencies are not supported yet.
- One user per account; no shared workspaces.

* [ ] Subscription reminders: is the transaction created automatically, or does it always wait for the user's confirmation? (Currently: waits for confirmation.)
* [ ] This week's goal on Today: counted from finished tasks only, or configurable by the user (e.g. a savings goal)?
* [ ] Is Lifo completely free, or is there a paid plan (e.g. calendar sync and attachments in v2)?
