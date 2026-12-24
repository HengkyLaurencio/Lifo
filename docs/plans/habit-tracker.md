# Implementation plan: habit tracker

Small things to do on fixed days, ticked off on Today. Status: built, Dec 24, 2026 (all phases).

**This changes a settled scope.** The PRD lists Habits as a non-goal "to keep the product light" and as a roadmap idea. Building this means moving it out of the non-goals first. To stay light, v1 is one card and one page.

## Why not a repeating task

A repeating task creates the next one only when the current one is done, and a missed one becomes overdue. A habit is the other way round: every day stands alone, a missed day is simply missed, and what matters is the pattern.

## Decisions

| Topic | Decision |
| --- | --- |
| Tracking | Done or not done. No amounts ("2 of 8 glasses") |
| Schedule | Chosen days of the week; all seven means every day |
| Missed days | Shown as empty. Never overdue, never in "Needs attention" |
| Progress | "4 of 5 this week" first, the streak second |
| Going back | The last 7 days can be ticked or unticked |
| Where | A card on Today and a page, `/habits`. No main-nav entry |
| Colors | The existing green and peach tones |

**Not in v1:** "3 times a week on any day", amounts and units, breaks, sharing, badges, habits on the new tab.

## Features

| ID | Feature | Phase |
| --- | --- | --- |
| HB-01 | Add, edit, reorder and archive a habit: name, days, tone | 1 |
| HB-02 | Tick today's habits on Today | 1 |
| HB-03 | Habit page: this week's grid, count and streak | 1 |
| HB-04 | Last 12 weeks per habit | 1 |
| HB-05 | Reminder at a chosen time | 2 |
| HB-06 | Assistant: "Did I exercise this week?", "Tick reading" | 3 |

## Data

**`habits`**: `id`, `user_id`, `name` (1 to 80 characters), `tone`, `days` (text array of `SU` to `SA`, as in `WeekdayPicker`; at least one), `starts_on` (date), `reminder_time` (time, null; phase 2), `position`, `archived_at`, timestamps.

**`habit_checks`**: `habit_id` (cascade), `user_id`, `day` (date). Primary key (`habit_id`, `day`). A row means done; unticking deletes it.

- `day` is a calendar date in the user's time zone, so changing the zone later doesn't move old ticks.
- Both tables get row-level security. Creating a tick also checks that the habit belongs to the user: a foreign key alone doesn't.
- Both go in `EXPORT_TABLES`; `export-tables.test.ts` fails until they do.
- Archiving keeps the history. Deleting removes it for good and asks first; habits don't go through Trash.

## Rules

- **Streak:** scheduled days in a row that were done, counted back from today. Today counts once it is done and doesn't break the streak before that.
- **Extra days:** a tick on a day that isn't scheduled is kept, but doesn't count toward the week or the streak.
- **Before the start:** days before `starts_on` are blank, not missed.
- **Changed days:** the streak uses the current schedule for the past too. This is a known limit; storing old schedules isn't worth it in v1.
- **Repeated requests:** ticking sets a state ("done on this day") instead of flipping it, so a double tap or a retry is safe.

## Phase 1: track

1. **Logic.** `src/lib/habits.ts`, pure functions: is it scheduled, the week's count, the streak.
2. **Database and actions.** `saveHabit`, `moveHabit`, `archiveHabit`, `deleteHabit`, `setHabitDone(id, day, done)`. The server allows only today and the 7 days before it.
3. **Today card.** Habits scheduled for today, with a checkbox and the week's count. No card without habits, and none on days without one.
   - `cardOrder()` puts cards it doesn't know at the end, so saved layouts keep working.
   - The habits are read in the page's existing transaction.
4. **Page.** One row per habit and seven days as buttons of at least 44px. Tapping the name opens the detail with 12 weeks, Edit and Archive. The day picker is the existing `WeekdayPicker`.
5. **Way in.** The card's title, the command palette and, on phones, the More menu. The card is hidden while there are no habits, so the palette and More are where the first one is added. Today More holds only Agenda and Notes, so the navigation rule in the PRD and `CLAUDE.md` changes with it.

Done and missed days must differ by more than color, and each button reads as "Reading, Monday, December 21, done".

**Done when:** a habit can be added and ticked on Today in one tap, the page shows the same state, and a week with a missed day shows the right count and streak.

## Phase 2: reminders

- A `habit` notification type: in `NOTIFY_TYPES`, the database check on `notifications.type`, the default preferences, the Settings list and `notificationHref()`.
- Reminders are written 30 days ahead and topped up by the daily job, as `syncEventReminders()` does.
- Ticking today removes today's unsent reminder; unticking before that time puts it back.
- Quiet hours apply as they do now.

## Phase 3: Assistant and review

Read and tick tools for the Assistant, with the usual confirmation card. The [weekly review](weekly-review.md) shows last week's count per habit.

## Tests

- **Unit:** the streak with rest days, today not done, a missed day, before `starts_on`, across a change of year; the week's count for both week starts.
- **Database:** ticking twice; a day too far back or in the future; another user's habit.
- **E2E:** add a habit, tick it on Today, see it on the page.

## Depends on

Nothing.

## Docs to update when built

A new `docs/modules/10-habits.md`, `ERD.md`, `01-today.md`, `07-account-settings.md` (phase 2), and the PRD: non-goals, module map, roadmap ideas, change log.
