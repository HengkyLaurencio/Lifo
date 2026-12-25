# Lifo — PRD & ERD

Dec 8, 2026 · updated Dec 11, 2026 · @Hengky Laurencio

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
2. Capture tasks, events, transactions and notes as fast as opening a chat app — or by just telling the Assistant.
3. No more missed subscription bills: reminders the day before and on the day.
4. The user knows the remaining monthly budget per category at all times.

**Non-goals (not in the first version)**

- Collaboration or sharing with others (teams, family).
- Automatic sync with bank accounts or e-wallets.
- Focus (Pomodoro) and Mood journal — out of scope to keep the product light.
- Investments, taxes and formal accounting reports.

## Users and daily scenarios

The main persona is one person managing their own life; there are no admin or team-member roles.

| Persona | Context | Main needs |
| --- | --- | --- |
| Rina, final-year student with an internship | Thesis, internship, allowance + internship pay, 5 subscriptions | Task deadlines, class/meeting schedule, money left this month |
| Dimas, new employee | Monthly salary, installments, many meetings | Budget per category, recurring bills, meeting notes |
| Freelancer | Irregular income, many clients | Cash flow, project deadlines, notes per client |

**A day with Lifo**

1. **7:00 AM** — Open **Today**: greeting with a summary line (tasks left, events, bills due), what needs attention, the day's schedule, money, this week's goal.
2. **7:05 AM** — Notification: "Spotify Premium IDR 54,990 is billed today" → confirm it as a transaction with one tap.
3. **12:30 PM** — + button → type "25k lunch" → the preview shows Food · IDR 25,000 → `Enter`.
4. **1:00 PM** — Reminder for the event "Internship team meeting" 15 minutes before; write meeting notes from that event.
5. **9:00 PM** — Check off finished tasks, move unfinished ones to tomorrow, look at the budget left this week.

## Module map

Lifo has 7 feature modules and 1 base module (account, settings, notifications, search). The **Today** module stores no data of its own: it reads from the other modules. **Finance** is a main page with its own menu of sections. The **Assistant** stores no domain data either: it reads and writes through the other modules' actions. Full specs are in each module file; table design is in the ERD.

| Module | Purpose | Main data | Core features (P0) | Spec |
| --- | --- | --- | --- | --- |
| Today | Daily summary on one screen, the app's entry point | (reads other modules) | Greeting + summary line, Needs attention, Schedule, Tasks, Money card, this week's goal, Coming up, + button | 1. Today |
| Todo | Capture and finish tasks | Tasks, subtasks, projects/lists, labels | Quick add with chips, deadline + time, priority, check off, Today/Upcoming filters | 2. Todo |
| Agenda | Class, meeting and event schedule | Events, calendars, recurrence | Week view + day timeline, recurring events, reminders | 3. Agenda |
| Finance | Money in/out, budgets, recurring bills and income, goals, debts | Accounts/wallets, transactions, categories, budgets, recurring items, goals, debts | Log transaction, balance per account, monthly budget per category, Bills & Subscriptions with reminders; its own menu of sections | 4. Finance |
| Notes | Ideas, meeting notes, class notes | Notes, labels | Quick writing, pin, labels, search, link to event | 6. Notes |
| Account & Settings | Identity, preferences, notifications, data | User, preferences, notifications, devices | Sign in with Google, app PIN + biometrics, themes (Auto, Light, Dark, System), time zone & currency, notification center, data export | 7. Account & Settings |
| Assistant | AI chat that reads and changes data in every module | AI action log, usage | Chat, create/edit/delete through confirmation cards, answers about the user's data | 8. Assistant |
| New tab extension | Today's tasks and a note on the browser's new tab | Reads and writes Todo and Notes, and today's events and habits when allowed; its settings stay in the browser | Connection code, sync, Todo and Note widgets, layout | [9. New tab](modules/09-new-tab.md) |
| Habits | Small things on fixed days | Habits, days done | Tick on Today, week, streak | [10. Habits](modules/10-habits.md) |

Subscriptions (formerly module 5) is now the **Bills & Subscriptions** section of Finance; its SB-xx feature IDs are kept.

## Cross-module requirements

The rules below apply to every module; module files only list their exceptions.

| Area | Requirement |
| --- | --- |
| Platform | Responsive web (≥ 768px with a top nav, phones < 768px with a bottom nav) and a PWA installable on phones. Stack: Next.js + Tailwind + shadcn/ui, PostgreSQL. |
| Navigation | The main nav is Today, Todo, Agenda, Notes, Finance (a top nav on desktop and tablet, with search, Assistant, notifications, "+ Add" and the profile). On phones the bottom nav is Today, Todo, +, Finance, More (Agenda, Notes, Habits), the same on every page. Finance has its own menu of sections (see 4. Finance → Navigation). |
| Appearance | "Horizon" design: Figtree, deep green and slate neutrals, hairlines, one orange accent (tokens in `src/app/tokens.css`). Themes: Auto (time of day), Light, Dark, System (AC-07). Today has the landscape (TY-18); other pages share the style without it; English UI; `en-US` formatting (IDR 4,560,000, 6:00 PM, Dec 8, 2026). Currency is IDR. |
| Quick add | The + button ("+ Add" in the top nav, the orange + in the bottom nav) is on every screen: Add task, Log transaction, Add event, Write note, Ask AI. Short form in a sheet, ≤ 3 required fields. |
| Create forms | See "Create form standard" below. |
| Notifications | One notification center; push (PWA) and in-app channels; configurable quiet hours; push notifications carry action buttons where an action exists (Done, Paid, Snooze). Details in Account & Settings. |
| Global search | A search button on every page opens the command palette (`Ctrl/⌘+K`), with the groups Create / Search / Jump to. Search covers tasks, events, transactions, recurring items and notes; results grouped by module, < 300 ms for 10,000 records. |
| Keyboard | Shortcuts on desktop: `N` new task, `T` log transaction, `E` new event, `W` write note, `/` search, `Ctrl/⌘+K` command palette, `?` shortcut list. Never active while typing in a field. |
| Offline | Read the latest data without internet; added tasks/transactions/notes are stored locally and synced when online (a note changed on two devices keeps both versions). The Assistant needs a connection. |
| Security & privacy | All data belongs to one user (`user_id` on every table, row-level security). Sign-in with Google only. Every time the app opens: a 6-digit PIN (argon2id hash, locked for 5 minutes after 5 wrong attempts) or fingerprint/face via WebAuthn (passkey). One exception: a browser the user connected with the PIN shows Todo and Notes on its new tab without it (XT-01), and today's events and habits if the user also allowed that (XT-13). HTTPS, 30-day sessions, deleting the account deletes all data within 30 days. Data leaves Lifo for an AI provider only when the user has turned the Assistant on (see 8. Assistant). |
| Performance | The Today screen renders in < 1.5 seconds on 4G; add/check actions feel instant (optimistic updates). Server response < 400 ms: the functions run in the same region as the database (Vercel `sin1` next to Neon `ap-southeast-1`), and a page's database reads are batched instead of run one by one. |
| Accessibility | WCAG AA contrast in both themes and over all three skies, touch targets ≥ 44px, respects reduced motion, usable with a keyboard and a screen reader. |
| Data | Soft delete (`deleted_at`) for tasks, transactions and notes with a 5-second "Undo" and a 30-day Trash (one combined Trash page). Bulk actions (select several → move, change, delete) in Todo and Transactions. CSV/JSON export at any time. |
| Quality | End-to-end tests (Playwright) cover the create flows (task, transaction, event, note, recurring item) and unlock; server errors are reported to error monitoring without user content. |
| Measurement | Minimal first-party usage events (no third-party analytics) to measure the success metrics below; see 7. Account & Settings (AC-24). |

### Create form standard (CX)

Every create/edit form in every module follows the same pattern.

| ID | Rule | Priority |
| --- | --- | --- |
| CX-01 | Same layout: title, fields, a Save button pinned to the bottom of the sheet/modal; `Enter` saves single-line forms, `Ctrl/⌘+Enter` saves any form | P0 |
| CX-02 | Errors show under the field they belong to, not only as a toast | P0 |
| CX-03 | "Save & add another" keeps the form open with the same defaults (task, transaction, event) | P1 |
| CX-04 | Closing a new form with unsaved input keeps it as a draft (toast "Draft kept" with a Discard action); reopening the form restores it | P1 |
| CX-05 | Defaults follow context and history: the list/view/day/calendar the form was opened from, the last account and calendar used | P1 |
| CX-06 | Smart quick add: one universal input at the top of the + sheet ("Type anything…"): "25k lunch" → transaction, "meeting fri 2pm" → event, other text → task. A live preview card shows what will be saved while typing, and the type can be switched. A `+` prefix means income (`+5jt gaji`); the category is guessed from words (`25k kopi` → Food). `Enter` saves directly with an Undo toast; a transaction without an amount opens the full form instead. Rule-based first, Assistant-backed when it is on | P1 |
| CX-07 | Detail first: tapping any task, transaction, event, bill, goal, debt, account or note opens a read-only detail with its primary action (e.g. Done, Paid, Add money), Edit and Delete. Edit swaps the same sheet into the form; Save returns to the detail with a toast, Cancel returns to it unchanged | P0 |
| CX-08 | Inline row actions: shown on hover or focus on desktop and by swiping left on phones; each has an Undo toast. Task: Done / Tomorrow / Delete. Transaction: Duplicate / Delete. Bill: Paid / Skip | P1 |
| CX-09 | Linked items: any record can be linked to any other (task, event, note, transaction, bill, goal, debt, account), both ways. Links show in the detail view (CX-07) and are added with a "Link item" search dialog | P1 |

## Success metrics

Targets are measured 8 weeks after the MVP release, from the usage events in AC-24.

| Metric | Definition | Target |
| --- | --- | --- |
| Daily / monthly active users | DAU ÷ MAU | ≥ 40% |
| Morning habit | Users who open Today before 10:00 AM, ≥ 4 days a week | ≥ 30% of active users |
| Capture speed | Median time from tapping + to saved (task/transaction) | ≤ 8 seconds |
| Finance logging | Active users who log ≥ 1 transaction per day | ≥ 50% |
| Missed bills | Recurring bills that pass without being confirmed or snoozed | < 5% |
| Tasks done | Tasks with a deadline finished before the deadline | ≥ 60% |
| Retention | Users still active in week 4 | ≥ 35% |
| Assistant success | Assistant actions confirmed and not undone ÷ actions proposed | ≥ 80% |

## Phased release plan

The MVP focuses on the core daily flow; convenience features follow once there is usage data.

| Release | Contents | Gate to continue |
| --- | --- | --- |
| MVP | All P0 features: Today, Todo, Agenda, Finance (1–3 accounts, budget per category, Bills & Subscriptions with reminders), text Notes, sign in with Google + PIN/biometrics, light/dark theme, PWA | 20 test users use it for ≥ 2 weeks with no critical bugs |
| v1.1 | P1 features: subtasks, recurring tasks, transfers between accounts, monthly report, receipt photo attachments, month view in Agenda, checklists in Notes, full offline | Week-4 retention ≥ 35% |
| v1.2 — Capture & Finance | Improvement round of Dec 9, 2026, in this order: (1) new Add task form, create form standard, E2E tests; (2) Finance merge + section dropdown, credit cards, goals, debts, payees, templates, calculator keypad, calendar view, statistics, net worth; (3) Assistant + command palette; (4) shortcuts, PWA shortcuts/share target, actionable push, combined Trash, Google Calendar sync, the rest | Capture speed ≤ 8 s; no regression in E2E create flows |
| v1.3 — Organize & speed | Redesign of Dec 11, 2026 (prototype v2), in this order: (1) speed: same-region functions and batched reads; (2) Finance space and navigation: Finance menu, header palette field, new bottom nav; (3) detail first (CX-07) and row actions (CX-08); (4) Today redesign (summary line, Needs attention, Schedule, Money card, Coming up); (5) smart quick add (CX-06); (6) linked items (CX-09) | Server response < 400 ms; capture speed ≤ 8 s; no regression in E2E create flows |
| v2 | P2 features: bank statement CSV import, home-screen widget, list sharing, split transactions, receipt scan | Decided from v1.2 user feedback |

**Roadmap ideas (not committed).** More Spaces like Finance (Health, Study, Home, People). They are ideas only, with no release or feature IDs yet.

## Assumptions and open questions

- Sign-in with a Google account only (no email + password, no Apple ID), and the app is always opened with a 6-digit PIN or fingerprint/face (optional; the PIN stays as a backup).
- One currency per user (IDR by default); multiple currencies are not supported yet.
- One user per account; no shared workspaces.
- The Assistant uses the Google Gemini API with **each user's own API key**, entered in Settings (Lifo pays nothing and has no shared key). With a free-tier key Google may use prompts and responses to improve its products and they may be read by human reviewers; this is shown before the user turns the Assistant on. Rate limits and quota are those of the user's key.

* [ ] Recurring bills: is the transaction created automatically, or does it always wait for the user's confirmation? (Currently: waits for confirmation.)
* [x] This week's goal on Today: configurable — tasks done, staying within budget, or a savings goal (TY-14).
* [ ] Is Lifo completely free, or is there a paid plan (e.g. calendar sync and attachments in v2)?

## Change log

- **Dec 25, 2026 — Next round.** Safe to spend and the next 30 days (FN-27, FN-29), balance check (FN-28) and an import that remembers (FN-12); restoring a backup and a reminder to make one (AC-29, AC-30); saving from any page, tasks from the address bar, and events and habits on the new tab (XT-11…13); Paid/Skip and full task edits in the Assistant (AI-03).
- **Dec 24, 2026 — Planning.** Google Calendar both ways (AG-11, AC-27), time blocking with a day view (TD-23, TD-24, AG-16, AG-17), the weekly review (TY-19) and Habits (module 10, HB-01…06), which leaves the non-goals.
- **Dec 21, 2026 — New tab extension.** A browser extension with the Horizon sky and widgets that syncs Todo and Notes through its own API and connection codes (module 9, XT-01…10).
- **Dec 21, 2026 — Finance in the main nav.** Finance joins the top nav, with its sections in a side menu instead of a second row. On phones the bottom nav no longer changes inside Finance (Today, Todo, +, Finance, More) and the sections are a scrolling tab row under the title (FN-13).
- **Dec 19, 2026 — Horizon.** New design across the app: mountain landscape with three skies on Today, the sun's path as today's timeline (TY-18), Auto theme (AC-07), top nav instead of the sidebar with Finance sections in a second row (FN-13), new tokens and font, 44px touch targets. Today's cards are one arrangeable list (TY-10).
- **Dec 11, 2026 — v1.3 "Organize & speed".** Finance becomes its own space (no main-nav entry; opened from Today's Money card or ⌘K; Finance menu with "← Back to Lifo"); main nav Today, Todo, Agenda, Notes; header field "Search or jump… ⌘K"; detail first (CX-07); inline row actions with Undo (CX-08); linked items between any two records (CX-09, planned `links` table); smart quick add with a live preview (CX-06); Today redesign (summary line, Needs attention, Schedule, Money card, Coming up); server response target < 400 ms. Weekly review and Habits stay roadmap ideas.
- **Dec 9, 2026 — improvement round.** Subscriptions merged into Finance (section dropdown, recurring income/transfers, credit cards, goals, debts, payees, templates, calculator keypad, calendar view, statistics, net worth, split transactions); new Assistant module (Gemini API, the user's own key) with confirmation cards; redesigned Add task form; create form standard (CX); command palette and keyboard shortcuts; PWA app shortcuts and share target; actionable push notifications; bulk actions; combined Trash; Today focus mode and configurable weekly goal; onboarding sample data and checklist; Google Calendar sync moved to P1; first-party usage events; E2E tests.
