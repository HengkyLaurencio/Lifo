/** Jam (0–23) di zona waktu pengguna. */
export function hourIn(date: Date, timeZone: string) {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone }).format(date))
}

/** HI-01: pagi 04–11, siang 11–15, sore 15–18, malam 18–04. */
export function greeting(hour: number) {
  if (hour >= 4 && hour < 11) return "Selamat pagi"
  if (hour >= 11 && hour < 15) return "Selamat siang"
  if (hour >= 15 && hour < 18) return "Selamat sore"
  return "Selamat malam"
}

/** "Senin, 8 Des 2026" */
export function formatLongDate(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone }).format(date)
}

/** Inisial dua huruf kapital untuk avatar. */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts.at(-1)![0] : (parts[0]?.[1] ?? ""))).toUpperCase()
}
