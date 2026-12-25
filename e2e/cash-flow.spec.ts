// Safe to spend on Today and Finance (FN-27) and the next 30 days on Finance (FN-29).
import type { Page } from "@playwright/test"
import { and, eq, inArray } from "drizzle-orm"
import { withUser } from "@/db"
import { categories, subscriptions, userSettings, wallets } from "@/db/schema"
import { dayLabel } from "@/lib/cash-flow"
import { addDays, todayIn } from "@/lib/dates"
import { expect as base, test } from "./fixtures"

// the first visit of a page compiles it on the dev server
const expect = base.configure({ timeout: 15_000 })
/** A page takes no presses during a view transition. */
const settled = (page: Page) => page.waitForFunction(() => !document.documentElement.matches(":active-view-transition"))

// Other specs leave accounts, bills and income on the shared user: a bill tomorrow that dwarfs them, and as much
// income the day after, make tomorrow the lowest day whatever else is there.
const BIG = 900_000_000_000
const SHORT = /Short by IDR [89]\d\d,\d{3},\d{3},\d{3}/

let made: { userId: string; walletId: string; items: string[] } | null = null
let tomorrow = ""

test.beforeEach(async ({ userId }, info) => {
  await withUser(userId, async (tx) => {
    const [s] = await tx.select().from(userSettings).where(eq(userSettings.userId, userId))
    tomorrow = addDays(todayIn(s.timezone), 1)
    const [w] = await tx.insert(wallets).values({ userId, name: `Flow ${info.project.name}`, type: "bank", openingBalance: 1_000_000 }).returning()
    const cats = await tx.select().from(categories).where(and(eq(categories.name, "Other"), eq(categories.isSystem, true)))
    const items = await tx
      .insert(subscriptions)
      .values(
        (["expense", "income"] as const).map((kind, i) => {
          const nextBillingDate = addDays(tomorrow, i)
          return {
            userId, kind, name: `${kind === "expense" ? "House" : "Bonus"} ${info.project.name}`, amount: BIG, cycleUnit: "year" as const,
            nextBillingDate, billingAnchorDay: Number(nextBillingDate.slice(8)), walletId: w.id, categoryId: cats.find((c) => c.kind === kind)!.id,
          }
        }),
      )
      .returning()
    made = { userId, walletId: w.id, items: items.map((x) => x.id) }
  })
})

test.afterEach(async () => {
  if (!made) return
  const { userId, walletId, items } = made
  made = null
  await withUser(userId, async (tx) => {
    await tx.delete(subscriptions).where(inArray(subscriptions.id, items))
    await tx.delete(wallets).where(eq(wallets.id, walletId))
    await tx.update(userSettings).set({ hideBalance: false }).where(eq(userSettings.userId, userId))
  })
})

test("Today shows what is safe to spend and how it is made up", async ({ page }, info) => {
  await page.goto("/")
  const row = page.getByRole("region", { name: "Money" }).getByRole("button", { name: /Safe to spend until/ })
  await expect(row).toContainText(SHORT)
  await settled(page)
  await row.click()
  const dialog = page.getByRole("dialog", { name: "Safe to spend" })
  await expect(dialog.getByRole("listitem")).toHaveCount(5)
  await expect(dialog.getByRole("link", { name: /Bills until/ })).toContainText("−IDR 900,")
  await expect(dialog).toContainText(SHORT)
  await page.screenshot({ path: info.outputPath("safe-to-spend.png") })
  await dialog.getByRole("link", { name: /Bills until/ }).click()
  await expect(page).toHaveURL(/\/finance\/subscriptions$/)
  await expect(dialog).toBeHidden()
})

test("the eye and the Hide balance setting mask the row and its dialog", async ({ page, userId }) => {
  await page.goto("/")
  const money = page.getByRole("region", { name: "Money" })
  const row = money.getByRole("button", { name: /Safe to spend until/ })
  const dialog = page.getByRole("dialog", { name: "Safe to spend" })
  const masked = async () => {
    await expect(row).toContainText("••••")
    await expect(row).not.toContainText(/IDR|Short/)
    await settled(page)
    await row.click()
    await expect(dialog.getByRole("link", { name: /Money in your accounts/ })).toContainText("••••")
    await expect(dialog).not.toContainText(/IDR|Short|Not enough/)
    await page.keyboard.press("Escape")
    await expect(dialog).toBeHidden()
  }
  await expect(row).toContainText(SHORT)
  await settled(page)
  await money.getByRole("button", { name: "Hide balance" }).click()
  await masked()

  await withUser(userId, (tx) => tx.update(userSettings).set({ hideBalance: true }).where(eq(userSettings.userId, userId)))
  await page.reload()
  await masked()
})

test("Finance shows the lowest day of the next 30 days", async ({ page }, info) => {
  await page.goto("/finance")
  await expect(page.getByRole("region", { name: "Total balance" }).getByRole("button", { name: /Safe to spend until/ })).toContainText(SHORT)
  const flow = page.getByRole("region", { name: "Next 30 days" })
  await expect(flow.getByText(/^Lowest: −IDR/)).toContainText(`on ${dayLabel(tomorrow)}, below zero`)
  const all = flow.getByRole("button", { name: /Show all/ })
  await settled(page)
  if (await all.isVisible()) await all.click()
  await expect(flow.getByRole("listitem").filter({ hasText: `House ${info.project.name}` })).toContainText("−IDR 900,000,000,000")
  await page.screenshot({ path: info.outputPath("cash-flow.png"), fullPage: true })
})
