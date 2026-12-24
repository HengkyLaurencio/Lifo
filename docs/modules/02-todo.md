# Todo module

Todo holds all of the user's tasks: from ones due at a specific time to small ideas with no date. Tasks are grouped into lists (School, Work, Personal) and can have labels and a priority.

## Purpose

- Capture a task in one line, then forget it until it's time.
- See what must be done today, what is overdue and what is coming up.
- Measure weekly progress (used by the goal card on Today).

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| TD-01 | Quick add | One title field; date, time, list and priority are recognized from the text ("meeting tomorrow 2pm #work !3") and every recognized part is highlighted live and turned into a removable chip | P0 |
| TD-02 | Deadline | Date only or date + time; past-due tasks are marked "Overdue" (red) | P0 |
| TD-03 | Priority | None, Low, Medium, Important; Important shows as a peach chip | P0 |
| TD-04 | Lists | Create, rename, reorder and archive lists; default list "Inbox" | P0 |
| TD-05 | Done & undo | Check = done + 5-second Undo toast; done tasks show struck through at the bottom | P0 |
| TD-06 | Quick views | Today, Upcoming (7 days), Overdue, No date, Done | P0 |
| TD-07 | Edit & delete | Change every field; deleting moves to Trash for 30 days | P0 |
| TD-08 | Reminders | Notification at the deadline time or x minutes before | P0 |
| TD-09 | Labels | Free labels (#thesis) shared with the Notes module; filter by label | P1 |
| TD-10 | Subtasks | One level of subtasks with x/y progress on the parent task | P1 |
| TD-11 | Recurring tasks | Daily, weekly (pick days), monthly, every x days; the next task is created when the current one is done | P1 |
| TD-12 | Move to tomorrow | One action for all of today's unfinished tasks | P1 |
| TD-13 | Manual order | Drag to reorder within a list | P1 |
| TD-14 | Tasks from events | Create a prep task from an Agenda event (linked) | P2 |
| TD-15 | Chip row | Always-visible chips under the title: Date (Today / Tomorrow / Next week / Pick…), Time, Priority, List, Labels, Reminder, Repeat; the text syntax is optional, never the only way | P0 |
| TD-16 | More details | "More" expands description and subtasks in the same form, so nothing needs a save-then-edit round trip | P1 |
| TD-17 | More phrases | The parser also understands "next week", "in 3 days", "every monday", "end of month", labels as `@label` | P1 |
| TD-18 | Keep adding | `Enter` saves and keeps the form open and focused for the next task; `Esc` closes | P1 |
| TD-19 | Context defaults | Opened from a list or view, the form starts with that list and day (Upcoming → tomorrow, a list → that list) | P1 |
| TD-20 | Bulk actions | Select several tasks → move to a date, change list/priority/labels, mark done, delete (with Undo) | P2 |
| TD-21 | Task detail | Tapping a task opens a read-only detail (CX-07): title, notes, deadline, priority, list, labels, subtasks, recurrence and linked items (CX-09), with Done, Edit and Delete | P0 |
| TD-22 | Row actions | Done / Tomorrow / Delete on hover or focus (desktop) or by swiping left (phones), each with Undo (CX-08) | P1 |
| TD-23 | Duration | Optional estimate per task: 30 min, 1 hour, 1.5 hours or 2 hours; a repeating task passes it on. Used as the length of a block | P1 |
| TD-24 | Block time | In the task's detail: opens the event form with the task's title, its duration and the next free hour (see AG-16). The detail lists the blocks still to come | P1 |

## Main flows

1. + button → Add task → type "Revise chapter 3 tomorrow 2pm #thesis" → "tomorrow 2pm" and "#thesis" become chips as you type → optionally set Priority/Reminder with a chip → `Enter`. The form stays open for the next task; the task shows on Today if it is due today.
2. In a list, tap the check circle → the task is done, `completed_at` is set, weekly progress goes up.
3. Tap a task → read-only detail (CX-07): title, notes, deadline, priority, list, labels, subtasks, recurrence, linked items → Edit swaps the sheet into the form → Save returns to the detail with a toast.
4. Swipe a task left (phone) or hover it (desktop) → Tomorrow → the deadline moves to tomorrow, toast with Undo.

## Business rules

- Task status: `open` or `done`; "overdue" is computed, not stored (open and deadline < now).
- A task without a time is due at 11:59 PM that day.
- This week's goal = tasks done Monday–Sunday ÷ tasks due that week, compared with the goal in Settings.
- Deleting a list moves its tasks to Inbox; they are not deleted with it.
- Blocks never change the deadline, and a block that has passed doesn't finish the task. Deleting a task deletes its blocks still to come; Undo brings them back.
- Recurring tasks: finishing one occurrence creates a new task with the next deadline; history is kept. A task finished late skips the dates it missed: the next deadline is the first one after today (every x days still counts from the old deadline). Its subtasks are copied, all not done.

## Acceptance criteria

- [ ] A new task can be created in ≤ 3 taps and ≤ 8 seconds.
- [ ] Every field of "Edit task" can be set while creating, without the text syntax.
- [ ] Removing a chip puts nothing back into the title; the saved title never contains the recognized tokens.
- [ ] Undo restores the task's status exactly as before.
- [ ] Tapping a task never opens the form directly; Cancel in Edit returns to the unchanged detail.
- [ ] Every row action (Done, Tomorrow, Delete) can be undone from its toast.
- [ ] The Overdue view only contains open tasks whose deadline has passed.
- [ ] Tasks created offline appear on other devices once online.

## Data

Tables `task_lists`, `tasks`, `labels`, `task_labels` (see the ERD).
