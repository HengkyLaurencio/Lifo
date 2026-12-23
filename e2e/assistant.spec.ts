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

test("a tap on a button near the bottom counts, although the bottom nav comes back when typing ends", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "only phones have the bottom nav")
  await page.goto("/settings")
  const save = page.getByRole("button", { name: "Agree & save" })
  await expect(async () => {
    await page.getByLabel("Gemini API key").fill("not-a-key")
    await expect(save).toBeEnabled({ timeout: 1000 })
  }).toPass({ timeout: 20_000 })
  await page.evaluate(() => document.documentElement.style.setProperty("scroll-behavior", "auto"))
  await save.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight + 24))
  const box = (await save.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByText("That doesn't look like a Gemini API key")).toBeVisible()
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
  await box.press("Enter")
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

test("phones open the Assistant from the + sheet, with no button over the page (UX-01)", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile", "the top nav has the button on larger screens")
  await page.goto("/finance")
  const ask = page.getByRole("button", { name: "Ask AI" })
  await expect(async () => {
    if (!(await ask.isVisible())) await page.getByRole("button", { name: "Add", exact: true }).filter({ visible: true }).click()
    await expect(ask).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  await ask.click()
  await expect(page.getByRole("dialog", { name: "Ask AI" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toBeHidden()
  await expect(page.getByRole("button", { name: "Open Assistant" })).toBeHidden()
})

test("the Assistant button in the top nav opens the chat in a panel, not a new page", async ({ page }) => {
  test.skip(test.info().project.name === "mobile", "phones have Ask AI in the + sheet")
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
