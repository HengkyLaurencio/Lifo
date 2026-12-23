// Create flows (PRD "Quality"): task with chips, transaction with a calculation, event, note.
import type { Page } from "@playwright/test"
import { ilike } from "drizzle-orm"
import { withUser } from "@/db"
import { events } from "@/db/schema"
import { expect, test } from "./fixtures"

/** "+": in the top nav on desktop, in the bottom nav on phones. */
const add = (page: Page) => page.getByRole("button", { name: "Add", exact: true }).filter({ visible: true })

test("adds a task from text and chips", async ({ page }, info) => {
  await page.goto("/todo?view=upcoming")
  const input = page.getByRole("textbox", { name: "New task" })
  const title = `Draft intro ${info.project.name}`
  await input.fill(`${title} @thesis tomorrow 2pm !3`)
  // recognized parts show as removable chips
  await expect(page.getByRole("button", { name: "Remove “tomorrow”" })).toBeVisible()
  await expect(page.getByRole("button", { name: /Important/ })).toBeVisible()
  await page.screenshot({ path: info.outputPath("composer.png"), fullPage: true })
  await input.press("Enter")
  await expect(page.getByText(title)).toBeVisible()
  // the form stays open and empty for the next task
  await expect(input).toHaveValue("")
  await expect(input).toBeFocused()
})

test("logs a transaction straight from the + sheet, then one with a calculation", async ({ page }, info) => {
  await page.goto("/finance")
  // the test user starts without an account: the page shows the first-account form
  const name = page.getByPlaceholder("e.g. BCA, GoPay, Cash")
  // isVisible() does not wait: let the page stream in first
  await expect(name.or(page.getByRole("heading", { name: "Recent transactions" })).first()).toBeVisible()
  if (await name.isVisible()) {
    await name.fill("Cash")
    await page.getByRole("button", { name: "Add account" }).click()
    await expect(name).toBeHidden()
  }
  // CX-06: the preview shows what Enter will save
  await page.goto("/")
  await add(page).click()
  const input = page.getByRole("textbox", { name: "Type anything" })
  await input.fill("lunch 25k+12.5k")
  await expect(page.getByRole("button", { name: "Money", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect(page.getByText("Expense · IDR 37,500")).toBeVisible()
  await page.screenshot({ path: info.outputPath("quick-add-preview.png"), fullPage: true })
  await input.press("Enter")
  await expect(page.getByText("Expense logged · IDR 37,500")).toBeVisible()
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible()

  // the full form keeps the keypad calculation
  await add(page).click()
  await page.getByRole("button", { name: "Log transaction" }).click()
  const amount = page.getByRole("textbox", { name: /Amount/ })
  await amount.fill("30k+2×5k")
  await expect(page.getByText("= IDR 40,000")).toBeVisible()
  await page.getByRole("button", { name: "Food" }).click()
  await page.screenshot({ path: info.outputPath("transaction.png"), fullPage: true })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Transaction logged")).toBeVisible()
})

test("adds an event from the universal input", async ({ page }) => {
  await page.goto("/agenda")
  await add(page).click()
  const input = page.getByRole("textbox", { name: "Type anything" })
  await input.fill("Team meeting friday 2pm")
  await expect(page.getByRole("button", { name: "Event", exact: true })).toHaveAttribute("aria-pressed", "true")
  await input.press("Enter")
  await expect(page.getByText("Event added · Fri 2:00 PM")).toBeVisible()
})

test("adds a task from the universal input", async ({ page }) => {
  await page.goto("/todo")
  await add(page).click()
  await page.getByRole("textbox", { name: "Type anything" }).fill("water the plants tomorrow")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Task added for tomorrow")).toBeVisible()
})

test("writes a note from a template", async ({ page }) => {
  await page.goto("/notes/new")
  await page.getByRole("button", { name: "meeting" }).click()
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/\*\*Agenda\*\*/)
})

test("keeps a save when the page is closed right after it", async ({ page, userId }) => {
  await page.goto("/")
  await add(page).click()
  const input = page.getByRole("textbox", { name: "Type anything" })
  await input.fill("meeting close the window friday 2pm")
  const sent = page.waitForRequest((r) => !!r.headers()["next-action"] && (r.postData() ?? "").includes("close the window"))
  await input.press("Enter")
  await sent
  await page.goto("about:blank")
  const saved = () => withUser(userId, (tx) => tx.select({ id: events.id }).from(events).where(ilike(events.title, "%close the window%")))
  await expect.poll(async () => (await saved()).length).toBe(1)
})
