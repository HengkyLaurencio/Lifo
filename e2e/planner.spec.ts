// Time blocking (TD-23, AG-16, AG-17), habits (HB) and the weekly review (TY-19), each from start to finish.
import type { Page, TestInfo } from "@playwright/test"
import { eq } from "drizzle-orm"
import { withUser } from "@/db"
import { events, habitChecks, habits, notes, taskLists, tasks, userSettings } from "@/db/schema"
import { addDays, todayIn } from "@/lib/dates"
import { reviewTitle, reviewWeek } from "@/lib/review"
import { expect as base, test } from "./fixtures"

// the first action of a page compiles it on the dev server
const expect = base.configure({ timeout: 15_000 })

const day = async (userId: string) => {
  const [s] = await withUser(userId, (tx) => tx.select().from(userSettings).where(eq(userSettings.userId, userId)))
  return { today: todayIn(s.timezone), weekStart: s.weekStart }
}
const addTask = (userId: string, title: string, dueDate: string) =>
  withUser(userId, async (tx) => {
    const [inbox] = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.isInbox, true))
    const [t] = await tx.insert(tasks).values({ userId, title, dueDate, listId: inbox.id, position: 0, estimateMinutes: 30 }).returning({ id: tasks.id })
    return t.id
  })
const blockOf = (userId: string, taskId: string) => withUser(userId, (tx) => tx.select().from(events).where(eq(events.taskId, taskId)))
/** A page takes no presses during a view transition: its entrance, or the refresh after a save. */
const settled = (page: Page) => page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))
/** Both themes, for a look at the layout. */
async function shots(page: Page, info: TestInfo, name: string) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme)
    await page.screenshot({ path: info.outputPath(`${name}-${theme}.png`), fullPage: true })
  }
  await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"))
}

test("blocks time for a task from Todo", async ({ page, userId }, info) => {
  const { today } = await day(userId)
  const title = `Outline ${info.project.name}`
  const id = await addTask(userId, title, addDays(today, 1))
  await page.goto(`/todo?open=${id}`)
  await page.getByRole("button", { name: "Block time" }).click()
  await expect(page.getByLabel("Title")).toHaveValue(title)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect.poll(async () => (await blockOf(userId, id)).length).toBe(1)
  const [b] = await blockOf(userId, id)
  expect(b.endsAt.getTime() - b.startsAt.getTime()).toBe(30 * 60_000)
})

test("plans a task in the day view, moves it, and ticks it off on Today", async ({ page, userId }, info) => {
  const { today } = await day(userId)
  const title = `Slides ${info.project.name}`
  await withUser(userId, (tx) => tx.delete(events).where(eq(events.title, title))) // a repeated run needs the hour free
  const id = await addTask(userId, title, today)
  await page.goto("/agenda?view=day")
  const grid = page.getByTestId("day-grid")
  const scroller = grid.locator("..")
  // the page scrolls to the working day once it is ready
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  await settled(page)
  await scroller.evaluate((el) => (el.scrollTop = 0)) // midnight on top: 64 px an hour
  const box = (await scroller.boundingBox())!
  const at = (minute: number) => box.y + (minute / 60) * 64
  if (info.project.name === "desktop") {
    const from = (await page.getByRole("button", { name: title }).boundingBox())!
    await page.mouse.move(from.x + 20, from.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + 200, at(60) + 4, { steps: 8 })
    await page.mouse.up()
  } else {
    await page.touchscreen.tap(box.x + 200, at(60) + 10)
    await page.getByRole("list", { name: "Tasks to plan" }).getByRole("button", { name: title }).tap()
  }
  await expect(page.getByText("Time blocked")).toBeVisible()
  const block = page.getByRole("button", { name: `${title}, 1:00 AM – 1:30 AM` })
  await expect(block).toBeVisible()
  await shots(page, info, "day")
  // the arrow keys move it, Shift changes its length; one save for both
  await block.focus()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Shift+ArrowDown")
  await expect(page.getByRole("button", { name: `${title}, 1:15 AM – 1:45 AM` }).or(page.getByRole("button", { name: `${title}, 1:15 AM – 2:00 AM` }))).toBeVisible()
  await expect.poll(async () => (await blockOf(userId, id)).map((b) => (b.endsAt.getTime() - b.startsAt.getTime()) / 60_000)).toEqual([45])
  if (info.project.name === "desktop") {
    await expect(page.getByText(`${title}: 1:15 AM – 2:00 AM`)).toBeVisible() // the save is back on the page
    await settled(page)
    const b = (await page.getByRole("button", { name: `${title}, 1:15 AM – 2:00 AM` }).boundingBox())!
    await page.mouse.move(b.x + 60, b.y + 20)
    await page.mouse.down()
    await page.mouse.move(b.x + 60, b.y + 20 + 64, { steps: 6 })
    await page.mouse.up()
    await expect(page.getByRole("button", { name: `${title}, 2:15 AM – 3:00 AM` })).toBeVisible()
  }
  await page.goto("/")
  await page.getByRole("checkbox", { name: new RegExp(title) }).first().click()
  await expect.poll(async () => (await withUser(userId, (tx) => tx.select({ s: tasks.status }).from(tasks).where(eq(tasks.id, id))))[0].s).toBe("done")
})

test("adds a habit, ticks it on Today and sees it in its week", async ({ page, userId }, info) => {
  test.slow() // many pages and pictures
  const { today } = await day(userId)
  const name = `Stretch ${info.project.name}`
  // before the first habit, Today offers one
  await withUser(userId, (tx) => tx.delete(habits))
  await page.goto("/")
  await expect(page.getByRole("heading", { name: "Add a habit" })).toBeVisible()
  await shots(page, info, "first-habit")
  await page.getByRole("button", { name: "New habit" }).click()
  await page.getByLabel("Name").fill(name)
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Habit added")).toBeVisible()
  await expect(page.getByRole("heading", { name: "Add a habit" })).toBeHidden()
  const tick = page.getByRole("checkbox", { name: `Done today: ${name}` })
  await tick.click()
  await expect(tick).toBeChecked()
  await expect.poll(async () => (await withUser(userId, (tx) => tx.select().from(habitChecks).where(eq(habitChecks.day, today)))).length).toBeGreaterThan(0)
  await shots(page, info, "today")
  // started two weeks ago, so the page has something to show
  const [h] = await withUser(userId, (tx) => tx.update(habits).set({ startsOn: addDays(today, -13) }).where(eq(habits.name, name)).returning())
  await withUser(userId, (tx) => tx.insert(habitChecks).values([1, 2, 5, 6, 9].map((n) => ({ userId, habitId: h.id, day: addDays(today, -n) }))))
  await page.goto("/habits")
  const cell = page.getByRole("button", { name: new RegExp(`^${name}, .*, done$`) }).last()
  await expect(cell).toBeVisible()
  await shots(page, info, "habits")
  await page.getByRole("button", { name: new RegExp(`^${name}\\s*\\d`) }).click()
  await expect(page.getByText("3 in a row", { exact: true })).toBeVisible()
  await expect(page.getByRole("img", { name: "Done on 6 days in the last 12 weeks" })).toBeVisible()
  await shots(page, info, "habit")
  await page.getByRole("button", { name: "Archive" }).click()
  await expect(page.getByRole("list", { name: "Archived habits" }).getByText(name)).toBeVisible()
})

test("reviews the week: moves a leftover, writes a few words, finds the note", async ({ page, userId }, info) => {
  const { today, weekStart } = await day(userId)
  const week = reviewWeek(today, weekStart)
  const title = `Left over ${info.project.name}`
  const id = await addTask(userId, title, addDays(week, 2))
  await page.goto("/review")
  const left = page.getByRole("region", { name: "Left over" })
  await expect(left.getByText(title)).toBeVisible()
  await shots(page, info, "review")
  await left.getByRole("button", { name: "Select" }).click()
  await left.getByText(title).click()
  await page.getByLabel("Move to date").selectOption({ label: "Tomorrow" })
  await expect.poll(async () => (await withUser(userId, (tx) => tx.select({ d: tasks.dueDate }).from(tasks).where(eq(tasks.id, id))))[0].d).toBe(addDays(today, 1))
  await page.getByLabel("What went well? What should change?").fill("Slept well. Fewer meetings.")
  await page.getByRole("button", { name: "Finish review" }).click()
  await expect(page.getByText("This week is reviewed.")).toBeVisible()
  await page.getByRole("link", { name: "Your reviews in Notes" }).click()
  await expect(page.getByText(reviewTitle(week))).toBeVisible()
  expect(await withUser(userId, (tx) => tx.select().from(notes).where(eq(notes.title, reviewTitle(week))))).toHaveLength(1)
})
