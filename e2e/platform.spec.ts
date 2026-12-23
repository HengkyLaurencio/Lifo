// Phase 4: bulk tasks + combined Trash, Today focus mode / goal kinds / sample data, app-icon shortcuts, share page, calendar import.
import { withUser } from "@/db"
import { userSettings } from "@/db/schema"
import { expect, test } from "./fixtures"

test("bulk-deletes a task, then restores it from Trash", async ({ page }, info) => {
  const title = `Bulk ${info.project.name} ${Date.now() % 100000}`
  await page.goto("/todo?view=today")
  const input = page.getByRole("textbox", { name: "New task" })
  await input.fill(`${title} today`)
  await input.press("Enter")
  await expect(page.getByText(title)).toBeVisible()
  const bar = page.getByRole("toolbar", { name: "Bulk actions" })
  await expect(async () => {
    if (!(await bar.isVisible())) await page.getByRole("button", { name: "Select" }).click()
    await expect(bar).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15_000 })
  await page.getByRole("checkbox", { name: new RegExp(`^${title}`) }).check()
  await bar.getByRole("button", { name: "Delete" }).click()
  await expect(page.getByText("1 deleted")).toBeVisible()
  await page.goto("/trash")
  const row = page.getByRole("listitem").filter({ hasText: title })
  await expect(row).toBeVisible()
  await page.screenshot({ path: info.outputPath("trash.png"), fullPage: true })
  await row.getByRole("button", { name: "Restore" }).click()
  await expect(page.getByText("Restored")).toBeVisible()
  await expect(row).toBeHidden()
})

test("Today: focus mode, a budget goal, and sample data in one tap", async ({ page }, info) => {
  test.slow() // several server round trips on the dev server
  await page.goto("/settings")
  const today = page.locator("section").filter({ has: page.getByRole("heading", { name: "Today", exact: true }) })
  await today.getByLabel("Weekly goal").selectOption("budget")
  await today.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Today settings saved")).toBeVisible()

  await page.goto("/")
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "This week" }) }).getByText(/budget, E2E|On budget|Careful|Over budget/)).toBeVisible()
  await expect(page.getByRole("heading", { name: "Getting started" })).toBeVisible()
  await page.getByRole("button", { name: "Try with sample data" }).click()
  await expect(page.getByText("Sample data added")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Buy groceries").first()).toBeVisible()
  await page.screenshot({ path: info.outputPath("today-sample.png"), fullPage: true })
  await page.getByRole("button", { name: "Remove sample data" }).click()
  await expect(page.getByText("Sample data removed")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText("Buy groceries")).toHaveCount(0, { timeout: 20_000 })

  await page.getByRole("link", { name: "Focus", exact: true }).click()
  await expect(page).toHaveURL(/focus=1/, { timeout: 20_000 })
  // TY-13: only Needs attention, Schedule and Tasks
  await expect(page.getByRole("heading", { name: "Needs attention" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Schedule" })).toBeVisible()
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeHidden()
  await page.getByRole("link", { name: "Show everything" }).click()
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible()

  // back to the default goal for the other tests
  await page.goto("/settings")
  await today.getByLabel("Weekly goal").selectOption("tasks")
  await today.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Today settings saved")).toBeVisible()
})

test("an app-icon shortcut opens the Add task form; /share without a share explains itself", async ({ page }) => {
  await page.goto("/?add=task")
  await expect(page.getByRole("textbox", { name: "New task" })).toBeVisible({ timeout: 15_000 })
  await expect(page).not.toHaveURL(/add=task/)
  await page.goto("/share")
  await expect(page.getByRole("heading", { name: "Nothing shared yet" })).toBeVisible()
})

test("calendar import accepts only Google's secret iCal address", async ({ page }) => {
  await page.goto("/agenda")
  await page.getByRole("button", { name: "Import from Google Calendar" }).click()
  await page.getByLabel("Secret iCal address").fill("https://example.com/calendar.ics")
  await page.getByRole("button", { name: "Import", exact: true }).click()
  await expect(page.getByText("Paste the secret address in iCal format")).toBeVisible()
})

test("Today: the X hides Getting started and Undo brings it back", async ({ page, userId }, info) => {
  await page.goto("/")
  const start = page.getByRole("heading", { name: "Getting started" })
  await expect(start).toBeVisible()
  await page.screenshot({ path: info.outputPath("today-header.png") })
  await page.getByRole("button", { name: "Hide Getting started" }).click()
  await expect(start).toBeHidden()
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(start).toBeVisible()
  // the layout saves are fire-and-forget: wait for the one from Undo
  const hidden = () => withUser(userId, async (tx) => (await tx.select({ l: userSettings.todayLayout }).from(userSettings))[0].l?.hidden)
  await expect.poll(hidden).toEqual([])
  await page.reload()
  await expect(start).toBeVisible()
})
