# Implementation plan: weekly review

A page of about five minutes that closes the week and prepares the next one. Status: built, Dec 24, 2026 (all phases).

Today already shows a "Last week" card (TY-12) with tasks done and money spent, only on the first day of the week. The review builds on that card.

## Decisions

| Topic | Decision |
| --- | --- |
| Where | Its own page, `/review`. No main-nav entry: opened from the card, the notification and `Ctrl/⌘+K` |
| Shape | One scrolling page with four short sections, not a wizard |
| Writing | Optional. Saved as an ordinary note, so search, edit, export and Trash already work |
| Numbers | Counted when the page opens, not stored |
| Skipping | Fine. No streak and no overdue message |

**Not planned:** rating each day, email reports, a separate review history. Earlier reviews are the notes with the `review` label.

## Which week

- On the last day of the week: the week that is ending.
- On any other day: the week before.

The start of the week follows the user's setting (`weekStart`), using `weekOf()`.

## The page (TY-19)

| Section | Shows | Can do |
| --- | --- | --- |
| 1. Looking back | Tasks done and money spent, each next to the week before; habits, once they exist | Nothing |
| 2. Left over | Open tasks with a due date up to the end of that week | Done, Tomorrow, pick a date, Delete: the existing row actions and bulk move |
| 3. Next week | Events, tasks and bills per day | Open an item; add a task; block time, once it exists |
| 4. A few words | One text field: "What went well? What should change?" | Optional |

At the bottom: **Finish review**. It saves the note if something was typed and marks the week as reviewed. The page works the same when opened again.

Empty sections stay short: "Nothing left over."

## Data

One column: `user_settings.reviewed_week` (date, null), the first day of the last week that was reviewed.

The note is titled "Weekly review · Dec 14 – 20" and gets the label `review`. Finishing the same week twice must not create a second note, so the save checks `reviewed_week` with the settings row locked. From then on, section 4 links to Notes instead of showing the field.

## Steps

1. **Share the numbers.** The "Last week" query lives inside `src/app/(app)/page.tsx`. Move it to `src/lib/today-db.ts` with the week as an argument, for both the card and the page. Today's numbers must not change.
2. **Page and action.** `src/app/(app)/review/page.tsx` and `finishReview()`. All reads go in one `withUser()` transaction, as on Today.
3. **Card.** "Last week" gets a "Review your week" link. It shows from the last day of the week until the review is finished, at most through the second day of the next week.
4. **Notification.** On the last day of the week, the evening summary (TY-11) says "Time to review your week" and opens `/review`. It uses the `summary` type and its on/off switch.
   - `queueSummary()` sends nothing when there are no open tasks and no spending. On this day it always sends.
   - `notificationHref()` maps the source type `summary` to `/todo`; the review needs its own source type, `review`.
5. **Palette.** "Review your week" under Jump to.

Steps 1 to 3 are useful without 4 and 5.

## Privacy

Amounts follow the "Hide balance" setting (AC-17), as on Today.

## Tests

- **Unit:** which week to review, for a week starting on Monday and on Sunday, on the last day, the first day and mid-week; when the card shows.
- **Database:** finishing twice makes one note; finishing without text makes none; the summary on the last day opens the review and is sent once.
- **E2E:** move a leftover task, write a line, finish, find the note.

## Depends on

Nothing. [Habits](habit-tracker.md) and [time blocking](time-blocking.md) each add one part when they are ready.

## Docs to update when built

`01-today.md` (TY-19, TY-11, TY-12), `ERD.md`, and the PRD: change log, and remove "Weekly review" from the roadmap ideas.
