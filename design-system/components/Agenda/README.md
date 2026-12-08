# Agenda

A seven-day week strip plus an event timeline, for the desktop rail and the mobile Agenda screen.

- Week strip: `.hr-week` holds 7 `button.hr-day`; the selected day has `aria-current="date"` (`action` fill), days with events get `has-event` (a `brand-ink` dot).
- Timeline: `.hr-timeline` > `.hr-event` (time, dot, title, meta). The dot color comes from `--dot` by source module: `brand-ink` for normal events, `peach-ink` for work/tasks, `brand-ink` for finance, `peach-ink` for personal.
- The event in progress: `is-now` (filled dot). Time format `9:00 AM`, durations "45 min" / "2 hr".
