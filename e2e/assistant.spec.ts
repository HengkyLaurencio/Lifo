// Assistant setup (AI-11/12), command palette (AC-19) and shortcuts (AC-20). Real Gemini calls need a user key, so they are not run here.
import { expect, test } from "./fixtures"

test("without a key the Assistant asks for one, and Settings refuses a malformed key", async ({ page }, info) => {
  await page.goto("/assistant")
  await expect(page.getByRole("heading", { name: "Add your Gemini API key" })).toBeVisible()
  await page.getByRole("link", { name: "Open Settings" }).click()
  await expect(page).toHaveURL(/\/settings/, { timeout: 30_000 })
  await expect(page.getByText("What is sent to Google")).toBeVisible()
  // the page is still scrolling to #assistant: a tap in that moment can miss
  await expect(async () => {
    await page.getByLabel("Gemini API key").fill("not-a-key")
    await page.getByRole("button", { name: "Agree & save" }).click({ timeout: 1000 })
    await expect(page.getByText("That doesn't look like a Gemini API key")).toBeVisible({ timeout: 4000 })
  }).toPass({ timeout: 20_000 })
  await page.locator("#assistant").screenshot({ path: info.outputPath("assistant-settings.png") })
})

test("the command palette searches pages and runs them", async ({ page }) => {
  await page.goto("/")
  const box = page.getByRole("combobox", { name: "Search or run a command" })
  // the listener attaches after hydration: press again until the palette opens
  await expect(async () => {
    if (!(await box.isVisible())) await page.keyboard.press("Control+k")
    await expect(box).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })
  await box.fill("debts")
  await page.keyboard.press("Enter")
  await expect(page).toHaveURL(/\/finance\/debts$/, { timeout: 30_000 })
})

test("keyboard shortcuts open forms and the shortcut list", async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "shortcuts are for physical keyboards")
  await page.goto("/")
  const help = page.getByRole("heading", { name: "Keyboard shortcuts" })
  await expect(async () => {
    if (!(await help.isVisible())) await page.keyboard.press("?")
    await expect(help).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })
  await page.keyboard.press("Escape")
  await expect(page.getByRole("heading", { name: "Keyboard shortcuts" })).toBeHidden()
  await page.keyboard.press("n")
  await expect(page.getByRole("textbox", { name: "New task" })).toBeVisible()
})

test("the floating Assistant button opens the chat in a panel, not a new page", async ({ page }) => {
  await page.goto("/todo")
  await expect(async () => {
    await page.getByRole("button", { name: "Open Assistant" }).click()
    await expect(page.getByRole("dialog", { name: "Assistant" })).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  await expect(page).toHaveURL(/\/todo$/)
  // no key in the test account: the panel points to Settings
  await expect(page.getByRole("dialog").getByText("Add your Gemini API key")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toBeHidden()
})
