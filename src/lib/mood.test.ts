import { afterEach, expect, test, vi } from "vitest"
import { AUTO_KEY, MOOD_SCRIPT, moodAt, moodIn, resolveTheme, TZ_KEY } from "./mood"

afterEach(() => vi.useRealTimers())

test("the mood changes at 06:00, 17:00 and 20:00", () => {
  expect([0, 5, 6, 16, 17, 19, 20, 23].map(moodAt)).toEqual(["night", "night", "day", "day", "dusk", "dusk", "night", "night"])
})

test("the mood follows the time zone from Settings", () => {
  const now = new Date("2026-12-19T10:30:00Z")
  expect(["Asia/Jakarta", "Europe/London", "Asia/Tokyo", "America/New_York"].map((tz) => moodIn(now, tz))).toEqual(["dusk", "day", "dusk", "night"])
})

test("only Auto follows the sky", () => {
  expect((["day", "dusk", "night"] as const).map((m) => resolveTheme("auto", m))).toEqual(["light", "dark", "dark"])
  expect(["light", "dark", "system"].map((t) => resolveTheme(t, "night"))).toEqual(["light", "dark", "system"])
})

/** Runs the inline script the way a browser would. */
function run(store: Record<string, string>) {
  let mood = ""
  const localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) }
  const document = { documentElement: { setAttribute: (_: string, v: string) => void (mood = v) } }
  new Function("localStorage", "document", MOOD_SCRIPT)(localStorage, document)
  return { mood, theme: store.theme }
}

test("the script before first paint agrees with moodIn and resolveTheme at every hour", () => {
  vi.useFakeTimers()
  for (const tz of ["Asia/Jakarta", "America/New_York", "Asia/Kolkata"])
    for (let h = 0; h < 24; h++) {
      const now = new Date(Date.UTC(2026, 11, 19, h, 59))
      vi.setSystemTime(now)
      const mood = moodIn(now, tz)
      expect(run({ [TZ_KEY]: tz, [AUTO_KEY]: "1", theme: "light" })).toEqual({ mood, theme: resolveTheme("auto", mood) })
      expect(run({ [TZ_KEY]: tz, theme: "system" })).toEqual({ mood, theme: "system" })
    }
})

test("the script survives a bad time zone and blocked storage", () => {
  expect(run({ [TZ_KEY]: "Nowhere/Land" }).mood).toMatch(/day|dusk|night/)
  let mood = ""
  const document = { documentElement: { setAttribute: (_: string, v: string) => void (mood = v) } }
  new Function("localStorage", "document", MOOD_SCRIPT)(undefined, document)
  expect(mood).toMatch(/day|dusk|night/)
})
