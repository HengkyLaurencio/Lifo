// Calendar dates are "YYYY-MM-DD" strings in the user's time zone (Postgres `date`), times "HH:MM[:SS]".

/** Today's date in a time zone. */
export function todayIn(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now)
}

/** Current "HH:MM" in a time zone. */
export function timeIn(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now)
}

export function addDays(date: string, days: number) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86_400_000).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000)
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(date: string) {
  return new Date(date + "T00:00:00Z").getUTCDay()
}

/** Wall-clock date + time in a time zone → the UTC instant. */
export function zonedToUtc(date: string, time: string, timeZone: string) {
  const [y, m, d] = date.split("-").map(Number)
  const [h, mi] = time.split(":").map(Number)
  const wall = Date.UTC(y, m - 1, d, h, mi)
  const offset = (t: number) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
      })
        .formatToParts(t)
        .map((x) => [x.type, x.value]),
    )
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - t
  }
  // second pass fixes the guess near DST changes
  return new Date(wall - offset(wall - offset(wall)))
}

/** "14:00:00" → "2:00 PM" */
export function formatTime(time: string) {
  const [h, m] = time.split(":").map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`
}

/** "Today", "Tomorrow", "Yesterday", "Dec 10", "Jan 3, 2028"; plus ", 2:00 PM" when there is a time. */
export function formatDue(date: string, time: string | null, today: string) {
  const diff = daysBetween(today, date)
  const day =
    diff === 0
      ? "Today"
      : diff === 1
        ? "Tomorrow"
        : diff === -1
          ? "Yesterday"
          : new Intl.DateTimeFormat("en-US", {
              month: "short",
              day: "numeric",
              year: date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
              timeZone: "UTC",
            }).format(new Date(date + "T00:00:00Z"))
  return time ? `${day}, ${formatTime(time)}` : day
}

/** TD-02: open and past its deadline; a task without a time is due at the end of its day. */
export function isOverdue(dueDate: string | null, dueTime: string | null, today: string, now: string) {
  if (!dueDate) return false
  return dueDate < today || (dueDate === today && !!dueTime && dueTime.slice(0, 5) < now)
}

/** "45 min", "2 hr", "1 hr 30 min" */
export function formatDuration(ms: number) {
  const min = Math.round(ms / 60_000)
  const h = Math.floor(min / 60)
  const m = min % 60
  return [h && `${h} hr`, m && `${m} min`].filter(Boolean).join(" ") || "0 min"
}
