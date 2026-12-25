# Lifo product docs

Markdown copy of the "Lifo — PRD & ERD" document (original source: https://claude.ai/artifact/HsFWQgbV4axZiKKYwZDpJR, exported Dec 8, 2026; translated to English). Updated Dec 9, 2026 with the improvement round, and Dec 11, 2026 with release v1.3 "Organize & speed" from prototype v2 (https://claude.ai/artifact/EnbepaFEMss3KpWKmKGSTL): Finance as its own space, detail first, row actions, Today redesign, smart quick add, linked items (see "Change log" in the PRD). Updated Dec 19, 2026 with the Horizon design (mockups: https://claude.ai/artifact/Dca1JjzgmYhcgAFFqooQ4d, page "Horizon combined"), which replaces prototype v2 as the visual reference.

- [00-PRD.md](00-PRD.md) — product summary, goals, personas, module map, cross-module requirements, metrics, release plan
- Per-module specs:
  - [01 Today](modules/01-today.md)
  - [02 Todo](modules/02-todo.md)
  - [03 Agenda](modules/03-agenda.md)
  - [04 Finance](modules/04-finance.md) — includes Bills & Subscriptions (the former 05 module)
  - [06 Notes](modules/06-notes.md)
  - [07 Account & Settings](modules/07-account-settings.md)
  - [08 Assistant](modules/08-assistant.md) — AI chat
  - [09 New tab extension](modules/09-new-tab.md) — browser extension: install, sync rules
  - [10 Habits](modules/10-habits.md) — habits ticked off on Today
- [plans/new-tab-extension.md](plans/new-tab-extension.md) — implementation plan for the Lifo New Tab browser extension
- [plans/next-round.md](plans/next-round.md) — planned, not built: clearer money, restore, saving from the browser; one session with parallel agents
- Plans built on Dec 24, 2026 (decisions and what was left out):
  - [plans/google-calendar.md](plans/google-calendar.md) — read and write Google Calendar; the setup in Google Cloud
  - [plans/time-blocking.md](plans/time-blocking.md) — reserve time for a task in Agenda
  - [plans/weekly-review.md](plans/weekly-review.md) — close the week and prepare the next one
  - [plans/habit-tracker.md](plans/habit-tracker.md) — habits ticked off on Today
- [ERD.md](ERD.md) — PostgreSQL tables, indexes, integrity rules, scheduled jobs, planned tables

Feature IDs: TY (Today), TD (Todo), AG (Agenda), FN (Finance), SB (Bills & Subscriptions, inside Finance), NT (Notes), AC (Account & Settings), AI (Assistant), XT (New tab extension), HB (Habits), CX (cross-module).
