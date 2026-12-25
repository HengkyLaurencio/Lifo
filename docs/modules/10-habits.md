# Habits module

Habits are small things done on fixed days, such as reading ten pages every evening. A habit is not a repeating task: every day stands alone, a missed day is simply missed, and nothing becomes overdue.

To keep the product light it is one card on Today and one page.

## Purpose

- Tick off today's habits in one tap.
- See the pattern: this week, the streak and the last 12 weeks.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| HB-01 | Manage habits | Add, edit, reorder, archive and delete a habit: name, days of the week, green or peach. Deleting asks first, because the history goes too; archiving keeps it | P1 |
| HB-02 | Tick on Today | A Habits card with the habits planned for today, one tap each; hidden on days without one. Before the first habit, a card that offers to add one, with an X to hide it | P1 |
| HB-03 | Week | `/habits`: a week per habit with its count ("4 of 5 this week") and streak ("6 in a row"); earlier weeks can be opened | P1 |
| HB-04 | Last 12 weeks | In the habit's detail, one column per week | P1 |
| HB-05 | Reminder | Optional, at a chosen time on the planned days; none once the habit is done that day | P2 |
| HB-06 | Assistant | "Did I exercise this week?", "Tick reading": read and tick, with a confirmation card | P2 |

## Business rules

- "Today" follows the time zone in Settings.
- Only today and the 7 days before can be ticked or unticked, checked on the server. Ticking sets a state, so a double tap changes nothing.
- The streak counts planned days done in a row, back from today. Today breaks nothing before it is done; days that aren't planned are skipped, and a tick on one doesn't count.
- Days before the habit started are blank, not missed.
- Past days are judged by the habit's current days: changing them changes how earlier weeks look, not what was ticked.
- Done and missed never differ by color alone: a check, an empty ring, a dashed ring (still to come) or a dot (not planned).
- Reminders are written 30 days ahead and topped up by the daily job; quiet hours apply.

Not built: "3 times a week on any day", amounts and units, breaks, badges, habits on the new tab.

## Where it opens

The title of the Today card (or "Add a habit" there before the first one), the command palette, and More in the phone's bottom nav. It is not in the top nav.

## Data

Tables `habits` and `habit_checks` (see the ERD).
