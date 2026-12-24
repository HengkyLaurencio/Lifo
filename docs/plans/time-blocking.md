# Implementation plan: time blocking

Give a task a duration and reserve time for it in Agenda. Status: built, Dec 24, 2026 (all phases).

## Decisions

| Topic | Decision |
| --- | --- |
| What a block is | An ordinary event that points at a task |
| Deadline | A block never changes the task's due date. "Due Friday" and "work on it Wednesday at 9" are separate |
| Several blocks | Allowed: a long task can have more than one |
| Finishing | Ticking the task finishes it. A block that passes does not |
| Calendar | The one last used for blocks, otherwise the default. It can be a Google calendar |
| Repeating blocks | No. Each block is one event |

A block being an event means Agenda, the overlap warning, reminders, Undo, Today's schedule and Google sync work without a second system.

**Not planned:** automatic scheduling by AI, timers, tracking time actually spent.

## Data

| Table | Column | Notes |
| --- | --- | --- |
| `tasks` | `estimate_minutes` integer, null | 5 to 1440 |
| `events` | `task_id` uuid, null | References `tasks`, `on delete set null`, indexed |

`tasks.event_id` already exists and means the opposite: a prep task made from an event (TD-14). The two stay separate.

## Phase 1: block from a task

**Goal:** from any open task, reserve time in two taps.

1. **Estimate (TD-23).** A Duration chip in the task form: 30 min, 1 hour, 1.5 hours, 2 hours, as in the event form. Optional. A repeating task passes it on to the next one.
2. **Block time (AG-16).** An action in the task detail. It opens the existing event sheet with the task's title, the estimate (or 1 hour) and the first free slot.
3. **Free slot.** A pure function in `src/lib/agenda.ts`: given the day's events, a duration and a time to start from, return the first gap between 08:00 and 20:00.
   - It starts at the next quarter hour today, or at 08:00 on another day.
   - All-day events don't count as busy.
   - Nothing free: the next day, up to 7 days ahead, then the event form's normal default.
4. **Saving.** `createEvent` takes an optional `taskId` and checks that the task belongs to the user, as `ownCalendar()` does for calendars.
5. **Showing.**
   - Agenda and Today: the block has the task's checkbox, using the existing `ScheduleCheck`. A finished task's block is struck through.
   - Task detail: "Planned: Wed, 9:00 – 10:00 AM", linking to the block.
   - The block's detail links back to the task.

**What happens when**

| Action | Result |
| --- | --- |
| Task finished | Blocks stay, struck through |
| Task moved to another day | Blocks stay; the user moves them |
| Task deleted | Its future blocks are deleted too; past ones stay as events. Undo in the toast brings back both |
| Task restored later from Trash | The task comes back without its blocks |
| Block deleted, in Lifo or Google | The task stays |
| Block renamed | Only the block changes |

Deleting a task happens in `setTaskDeleted()`, but `bulkUpdateTasks()` sets `deleted_at` itself and has to follow the same rule. The Assistant goes through `setTaskDeleted()`. Undo can reuse `removeEvent()` and `putBackEvent()`, which keep the whole event row, so `task_id` comes back with it.

**Done when:** a task can be blocked, moved, finished, deleted and undone from Todo, Agenda and Today; its due date never changes; on a Google calendar the block shows in Google.

## Phase 2: plan the day by dragging (optional)

**Goal:** see the day as hours and drag tasks into it.

Agenda shows a list for each day, not an hour grid, so this is a new view (AG-17) and most of the work in this plan.

- `/agenda?view=day`, next to Week and Month.
- **Desktop:** unplanned tasks (overdue, due that day, no date) on the side, hours on the right. Drag a task in, drag a block to move it, drag its edge to resize. Steps of 15 minutes.
- **Phones:** the hour grid without dragging. Tap a free slot, then pick a task.
- **Keyboard:** every drag has another way: "Block time", and the arrow keys on a selected block.
- Dragging uses pointer events, as `SortableTasks` already does. No new dependency.
- Total planned hours are shown at the top. There is no limit or warning.

Use phase 1 for two weeks first. Skip phase 2 if picking a time in the sheet is good enough.

## Tests

- **Unit:** the free slot: an empty day, overlapping events, an event across midnight, a full day, late in the evening.
- **Database:** delete and Undo of a task with past and future blocks; another user's task is refused.
- **E2E:** block a task from Todo, see it in Agenda, tick it on Today.

## Depends on

Nothing for phase 1 on Lifo calendars. Blocks in a Google calendar need [phase 2 of Google Calendar](google-calendar.md#phase-2-write-single-events). Deleting a task with blocks there also calls Google; if Google fails, the task is not deleted and the error is shown.

## Docs to update when built

`02-todo.md` (TD-23), `03-agenda.md` (AG-16, AG-17), `01-today.md` (TY-06), `ERD.md`, the PRD change log.
