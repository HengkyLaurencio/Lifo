// The page animates when you go somewhere, never when a save refreshes it: during a view transition its content takes no presses.
import type { Page } from "@playwright/test"
import { eq } from "drizzle-orm"
import { withUser } from "@/db"
import { calendars, events, taskLists, tasks, userSettings } from "@/db/schema"
import { todayIn, zonedToUtc } from "@/lib/dates"
import { expect as base, test } from "./fixtures"

// the first action of a page compiles it on the dev server
const expect = base.configure({ timeout: 15_000 })

type Seen = { names: string[]; hit?: string }
/** Every view transition from now on: its keyframes, and what a press on `at` would reach meanwhile. */
const watch = (page: Page, at?: { x: number; y: number }) =>
  page.evaluate((at) => {
    const w = window as unknown as { seen: Seen[]; plain?: typeof document.startViewTransition }
    w.seen = []
    w.plain ??= document.startViewTransition.bind(document)
    document.startViewTransition = (arg) => {
      const t = w.plain!(arg)
      const entry: Seen = { names: [] }
      w.seen.push(entry)
      t.ready.then(
        () => {
          entry.names = document.getAnimations().map((a) => (a as CSSAnimation).animationName)
          if (at) entry.hit = document.elementFromPoint(at.x, at.y)?.tagName
        },
        () => {},
      )
      return t
    }
  }, at)
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: Seen[] }).seen)
const rises = (s: Seen) => s.names.includes("vt-rise")
const crossfades = (s: Seen) => !rises(s) && s.names.includes("vt-fade-out") && s.names.includes("vt-fade-in")
const settled = (page: Page) => page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
const middle = (b: { x: number; y: number; width: number; height: number }) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Runs an action and waits until its refresh is on the page: the change itself shows earlier, optimistically. */
async function save(page: Page, act: () => Promise<unknown>) {
  const response = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"])
  await act()
  await (await response).finished()
  await page.waitForTimeout(500)
}

const today = async (userId: string) => {
  const [s] = await withUser(userId, (tx) => tx.select().from(userSettings).where(eq(userSettings.userId, userId)))
  return { date: todayIn(s.timezone), timezone: s.timezone }
}

test("Todo: ticking and undoing leave the page pressable", async ({ page, userId }, info) => {
  const { date } = await today(userId)
  const [a, b] = ["First", "Second"].map((t) => `${t} ${info.project.name} ${Date.now() % 100000}`)
  await withUser(userId, async (tx) => {
    const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
    await tx.insert(tasks).values([a, b].map((title, position) => ({ userId, title, dueDate: date, listId: inbox.id, position })))
  })
  await page.goto("/todo?view=today")
  const [first, second] = [a, b].map((t) => page.getByRole("checkbox", { name: `Done: ${t}` }))
  await expect(second).toBeVisible()
  await page.waitForLoadState("networkidle")
  await settled(page)
  await watch(page, middle((await second.boundingBox())!))
  await save(page, () => first.click())
  expect(await seen(page)).toEqual([])
  await save(page, () => second.click())
  await expect(second).toBeChecked()
  await save(page, () => page.getByRole("button", { name: "Undo" }).first().click())
  await expect(page.getByRole("checkbox", { checked: false, name: new RegExp(`${a}|${b}`) })).toHaveCount(1)
  expect(await seen(page)).toEqual([])
})

test("Agenda: moving an event leaves the day pressable; going elsewhere animates", async ({ page, userId }, info) => {
  const { date, timezone } = await today(userId)
  const title = `Move ${info.project.name} ${Date.now() % 100000}`
  await withUser(userId, async (tx) => {
    const [calendar] = await tx.select({ id: calendars.id }).from(calendars).where(eq(calendars.isDefault, true))
    await tx.insert(events).values({ userId, title, calendarId: calendar.id, startsAt: zonedToUtc(date, "04:00", timezone), endsAt: zonedToUtc(date, "05:00", timezone) })
  })
  await page.goto("/agenda?view=day")
  const block = page.getByRole("button", { name: `${title}, 4:00 AM – 5:00 AM` })
  await expect(block).toBeVisible()
  await page.waitForLoadState("networkidle")
  await settled(page)
  await block.focus()
  await watch(page, middle((await block.boundingBox())!))
  await save(page, () => page.keyboard.press("ArrowDown"))
  await expect(page.getByRole("button", { name: `${title}, 4:15 AM – 5:15 AM` })).toBeVisible()
  expect(await seen(page)).toEqual([])

  // same page, other view: a crossfade; another page: its skeleton rises in, then crossfades to the page
  await page.locator('a[href*="view=month"]').first().click()
  await expect(page).toHaveURL(/view=month/)
  await expect.poll(async () => (await seen(page)).some(crossfades)).toBe(true)
  await settled(page)
  await watch(page)
  await page.locator('nav a[href="/todo"]:visible').first().click()
  await expect(page).toHaveURL(/\/todo/)
  await expect.poll(async () => (await seen(page)).some(rises)).toBe(true)
  await expect.poll(async () => (await seen(page)).some(crossfades)).toBe(true)
})
