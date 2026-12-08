const LOCALE = "en-US"

/** Hour (0–23) in the user's time zone. */
export function hourIn(date: Date, timeZone: string) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(date))
}

/** TY-01: morning 04–12, afternoon 12–18, evening 18–04. */
export function greeting(hour: number) {
  if (hour >= 4 && hour < 12) return "Good morning"
  if (hour >= 12 && hour < 18) return "Good afternoon"
  return "Good evening"
}

/** "Tuesday, Dec 8, 2026" */
export function formatLongDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone }).format(date)
}

/** "Dec 8, 6:00 PM" */
export function formatDateTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone }).format(date)
}

/** Two capital initials for avatars. */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : (parts[0]?.[1] ?? ""))).toUpperCase()
}
