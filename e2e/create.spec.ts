// Create flows (PRD "Quality"): task with chips, transaction with a calculation, event, note.
import { expect, test } from "./fixtures"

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

test("logs a transaction with a calculation from the + sheet", async ({ page }, info) => {
  await page.goto("/finance")
  // the test user starts without an account: the page shows the first-account form
  const name = page.getByPlaceholder("e.g. BCA, GoPay, Cash")
  if (await name.isVisible().catch(() => false)) {
    await name.fill("Cash")
    await page.getByRole("button", { name: "Add account" }).click()
    await expect(name).toBeHidden()
  }
  await page.getByRole("button", { name: "Add" }).last().click()
  await page.getByRole("textbox", { name: "Type anything" }).fill("lunch 25k+12.5k")
  await expect(page.getByRole("button", { name: "Money", exact: true })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Continue" }).click()
  const amount = page.getByRole("textbox", { name: /Amount/ })
  await expect(amount).toHaveValue("37,500")
  await amount.fill("30k+2×5k")
  await expect(page.getByText("= IDR 40,000")).toBeVisible()
  await page.getByRole("button", { name: "Food" }).click()
  await page.screenshot({ path: info.outputPath("transaction.png"), fullPage: true })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Transaction logged")).toBeVisible()
})

test("adds an event from the universal input", async ({ page }, info) => {
  await page.goto("/agenda")
  await page.getByRole("button", { name: "Add" }).last().click()
  await page.getByRole("textbox", { name: "Type anything" }).fill("Team meeting friday 2pm")
  await expect(page.getByRole("button", { name: "Event", exact: true })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("textbox").first()).toHaveValue("Team meeting")
  await page.getByRole("button", { name: "2 hours" }).click()
  await page.screenshot({ path: info.outputPath("event.png"), fullPage: true })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Event added")).toBeVisible()
})

test("writes a note from a template", async ({ page }) => {
  await page.goto("/notes/new")
  await page.getByRole("button", { name: "meeting" }).click()
  await expect(page.getByRole("textbox", { name: "Note" })).toHaveValue(/\*\*Agenda\*\*/)
})
