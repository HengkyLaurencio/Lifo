# Agenda module

Agenda is a personal calendar: classes, meetings and events tied to a specific time. Unlike Todo, events have a start and end time and are not checked off.

## Purpose

- Know where to go and at what time, today and this week.
- Store a recurring schedule (class every Tuesday) just once.
- Get reminded before an event starts.

## Features

| ID | Feature | Description | Priority |
| --- | --- | --- | --- |
| AG-01 | Add event | Title, date, start–end time or all day, location/link, notes, calendar | P0 |
| AG-02 | Week view | 7-day strip with dots on days that have events; tap a day → that day's timeline | P0 |
| AG-03 | Day timeline | Events ordered by time; the event in progress is marked with a filled dot | P0 |
| AG-04 | Calendars (categories) | Several green/peach calendars (School, Work, Personal); show/hide per calendar | P0 |
| AG-05 | Recurring events | Daily, weekly (pick days), monthly, yearly; until a date or forever | P0 |
| AG-06 | Edit one or all | When editing/deleting a recurring event: "Only this one", "This and following" or "All events" | P0 |
| AG-07 | Reminders | 0, 5, 15, 30, 60 minutes or 1 day before; more than one allowed | P0 |
| AG-08 | Month view | Month grid with up to three event titles per day; phones show the number of events | P1 |
| AG-09 | Meeting notes | "Write note" button on an event → creates a note linked to the event | P1 |
| AG-10 | Tasks & bills on the calendar | Show task deadlines and subscription billing dates as markers (not editable here) | P1 |
| AG-11 | Google Calendar | Connect one Google account in Settings and pick its calendars: their events are read and written both ways. An iCal address can still be imported one way | P1 |
| AG-12 | Smart defaults | A new event starts at the next round hour (or the tapped slot), with duration chips 30m / 1h / 2h; the calendar defaults to the last used | P1 |
| AG-13 | Conflict warning | Saving an event that overlaps another shows "Overlaps with {title}" (saving is still allowed) | P1 |
| AG-14 | Event detail | Tapping an event opens a read-only detail (CX-07): time, location/link, calendar, recurrence, reminders, notes and linked items (CX-09), with Write note, Edit and Delete. A tapped task or bill marker opens that item's own detail | P0 |
| AG-15 | Row actions | Task and bill markers in the timeline get their row actions (CX-08: task Done / Tomorrow / Delete, bill Paid / Skip), each with Undo | P1 |
| AG-16 | Time blocks | Time reserved for a task (TD-24): an ordinary event that points at it, with the task's check in the timeline and on Today | P1 |
| AG-17 | Day view | One day by the hour. Drag a task into it, drag a block to move it or its edge to change its length; the arrow keys do the same (Shift for the length). On phones, tap a free hour to plan a task there | P2 |

## Main flows

1. + button → Add event → fill in title, time, recurrence → Save → the event shows in the week strip and on Today.
2. Reminders are sent at the chosen minutes; tapping the notification → event detail (CX-07).
3. Tap an event in the timeline → read-only detail → Edit → for a recurring event, "Only this one", "This and following" or "All events" is asked on Save.
4. Change the time of one class meeting → pick "Only this one" → an exception is created, the series stays intact.

## Business rules

- Times are stored in UTC (`timestamptz`) and shown in the user's time zone; all-day events are stored as dates. A series imported from another time zone keeps that zone and repeats on its clock.
- The end time must be after the start time; the default duration is 1 hour.
- Recurrence uses RRULE (RFC 5545); occurrences are computed on read, not stored one by one.
- An event keeps its rule as it was written while its repeat fields stay the same. A rule the form has no fields for (every 2 weeks, 5 times, the first Monday of the month) shows in words and is kept until another repeat is picked.
- Exceptions (one occurrence changed or cancelled) are stored separately and override the occurrence from the rule.
- Events imported from an iCal address are read-only in Lifo (the next import would undo a change); reminders, linked notes, prep tasks and links can be added and survive it. After "Stop syncing" they are ordinary events.
- **Google calendars:** Google is the source and Lifo keeps a copy. A change is written to Google first; if Google refuses it or can't be reached, nothing changes in Lifo and the form says so. If the event changed in Google meanwhile, the change is refused and the new version is fetched.
- Read-only in Lifo: events with guests, kinds Lifo can't write (birthdays, focus time, …) and calendars shared for viewing only. They link to Google.
- Lifo syncs when Agenda or Today opens, daily, and when Google reports a change (only on a public HTTPS address). Lifo's own reminders are not sent to Google.
- After disconnecting or stopping a calendar, its events stay in Lifo as ordinary events; nothing is deleted in Google.
- Deleting an event (one occurrence, the following ones or all) offers a 5-second Undo that also brings back its reminders, changed occurrences, and the notes, tasks and links that pointed at it.
- "All events" changes the whole series from any occurrence: a new time or title keeps the series' own first date; another date moves every event by as many days. Cancelled and changed occurrences are kept, unless the repeat itself changes. A repeat on fixed days (the first Monday) can't be moved to another day without picking another repeat.
- Deleting a calendar asks for confirmation and deletes every event in it.

## Acceptance criteria

- [ ] A weekly recurring event shows correctly for the next 52 weeks.
- [ ] Editing "Only this one" does not change other occurrences.
- [ ] Reminders are sent at most 1 minute from schedule.
- [ ] Events crossing midnight show on both days.
- [ ] Tapping an event opens its detail, not the form; Cancel in Edit returns to the unchanged detail.

## Data

Tables `calendars`, `events`, `event_exceptions`, `event_reminders`, `google_connections` (see the ERD).
