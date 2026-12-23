// The choices of the repeat and reminder fields. Apart from lib/agenda.ts, which brings in the RRULE library.
export const FREQS = ["none", "daily", "weekly", "monthly", "yearly"] as const
export type Freq = (typeof FREQS)[number]
/** "custom": the event keeps a rule the form can't express (AGD-04). */
export type FormFreq = Freq | "custom"
export const WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const
export type Weekday = (typeof WEEKDAYS)[number]
/** AG-07: minutes before the start. */
export const REMINDER_MINUTES = [0, 5, 15, 30, 60, 1440] as const
