// No page scrolls sideways on a phone (320 px, the smallest supported width) or on the mobile project.
import { expect, test } from "./fixtures"

const PAGES = [
  "/",
  "/?focus=1",
  "/todo",
  "/agenda",
  "/agenda?view=month",
  "/agenda?view=day",
  "/finance",
  "/finance/accounts",
  "/finance/budgets",
  "/finance/categories",
  "/finance/debts",
  "/finance/goals",
  "/finance/report",
  "/finance/subscriptions",
  "/finance/transactions",
  "/finance/transactions?view=calendar",
  "/habits",
  "/notes",
  "/notes/new",
  "/notifications",
  "/review",
  "/search?q=a",
  "/settings",
  "/share",
  "/trash",
  "/assistant",
]

test("no page scrolls horizontally at 320 px", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile", "phone widths only")
  test.slow()
  await page.setViewportSize({ width: 320, height: 700 })
  const wide: string[] = []
  for (const url of PAGES) {
    await page.goto(url)
    await page.waitForLoadState("networkidle")
    const w = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    if (w > 0) wide.push(`${url} (+${w}px)`)
  }
  expect(wide).toEqual([])
})

test("Today fits every width from 360 to 1440 px", async ({ page }, info) => {
  test.skip(info.project.name === "mobile", "sets its own widths")
  await page.goto("/")
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width}px`).toBe(0)
  }
})
