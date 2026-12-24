// Horizon (TY-18, AC-07): the sky follows the clock in the account's time zone, Auto follows the sky, and nothing flashes on load.
import { eq } from "drizzle-orm"
import { withUser } from "@/db"
import { userSettings } from "@/db/schema"
import { expect, test } from "./fixtures"

/** A time zone where it is `hour` o'clock right now. */
function zoneAt(hour: number) {
  const off = ((hour - new Date().getUTCHours() + 36) % 24) - 12
  return off === 0 ? "Etc/GMT" : `Etc/GMT${off > 0 ? "-" : "+"}${Math.abs(off)}`
}
const set = (userId: string, v: { timezone?: string; theme?: string }) => withUser(userId, (tx) => tx.update(userSettings).set(v).where(eq(userSettings.userId, userId)))

test.afterEach(async ({ userId }) => void (await set(userId, { timezone: "Asia/Jakarta", theme: "system" })))

test("the sky and the Auto theme follow the time of day, from the first paint on", async ({ page, userId }) => {
  const errors: string[] = []
  page.on("console", (m) => m.type() === "error" && /hydrat|did not match|script tag/i.test(m.text()) && errors.push(m.text()))
  const html = page.locator("html")
  for (const [hour, mood, theme] of [[10, "day", "light"], [18, "dusk", "dark"], [22, "night", "dark"]] as const) {
    await set(userId, { timezone: zoneAt(hour), theme: "auto" })
    await page.goto("/")
    await expect(html).toHaveAttribute("data-mood", mood)
    await expect(html).toHaveAttribute("data-theme", theme)
    // the next load knows both before React runs
    await page.reload({ waitUntil: "commit" })
    await page.waitForFunction(() => document.querySelector("body header"))
    expect(await html.evaluate((e) => [e.dataset.mood, e.dataset.theme])).toEqual([mood, theme])
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Good (morning|evening), /)
  }
  expect(errors).toEqual([])
})

test("Settings: Auto, Light and Dark apply at once and are saved", async ({ page, userId }) => {
  await set(userId, { timezone: zoneAt(22), theme: "light" })
  await page.goto("/settings")
  const html = page.locator("html")
  await expect(html).toHaveAttribute("data-theme", "light")
  await page.getByRole("button", { name: "Auto", exact: true }).click()
  await expect(html).toHaveAttribute("data-theme", "dark")
  // a reload would cut off the save: wait until it is stored
  await expect.poll(() => withUser(userId, async (tx) => (await tx.select({ t: userSettings.theme }).from(userSettings))[0].t)).toBe("auto")
  await page.reload()
  await expect(page.getByRole("button", { name: "Auto", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(html).toHaveAttribute("data-theme", "dark")
})

test("Today's controls are at least 44 px to the touch", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible()
  const small = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("header a, header button, nav a, nav button, section button")]
      .filter((e) => e.getClientRects().length && !e.closest("nextjs-portal"))
      .flatMap((e) => {
        const after = getComputedStyle(e, "::after")
        const h = Math.max(e.getBoundingClientRect().height, after.content !== "none" && after.position === "absolute" ? parseFloat(after.height) : 0)
        return h < 43.5 ? [`${e.getAttribute("aria-label") ?? e.textContent}: ${h}`] : []
      }),
  )
  expect(small).toEqual([])
})
