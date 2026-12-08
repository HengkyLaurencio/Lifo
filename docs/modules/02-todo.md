# Todo module

Todo holds all of the user's tasks: from ones due at a specific time to small ideas with no date. Tasks are grouped into lists (School, Work, Personal) and can have labels and a priority.

## Purpose

- Capture a task in one line, then forget it until it's time.
- See what must be done today, what is overdue and what is coming up.
- Measure weekly progress (used by the goal card on Today).

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| TD-01 | Quick add | One title field; date, time and list are recognized from the text ("meeting tomorrow 2pm #work") or picked with chips | P0 |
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

## Main flows

1. + button → Add task → type a title → pick the Today / Tomorrow / date chip → Save. The task shows on Today if it is due today.
2. In a list, tap the check circle → the task is done, `completed_at` is set, weekly progress goes up.
3. Tap a task → detail sheet: title, notes, deadline, priority, list, labels, subtasks, recurrence.

## Business rules

- Task status: `open` or `done`; "overdue" is computed, not stored (open and deadline < now).
- A task without a time is due at 11:59 PM that day.
- This week's goal = tasks done Monday–Sunday ÷ tasks due that week, compared with the goal in Settings.
- Deleting a list moves its tasks to Inbox; they are not deleted with it.
- Recurring tasks: finishing one occurrence creates a new task with the next deadline; history is kept.

## Acceptance criteria

- [ ] A new task can be created in ≤ 3 taps and ≤ 8 seconds.
- [ ] Undo restores the task's status exactly as before.
- [ ] The Overdue view only contains open tasks whose deadline has passed.
- [ ] Tasks created offline appear on other devices once online.

## Data

Tables `task_lists`, `tasks`, `labels`, `task_labels` (see the ERD).
