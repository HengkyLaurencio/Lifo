// FN-28 balance check and FN-12 statement import that remembers its columns.
import type { Page } from "@playwright/test"
import { and, eq, inArray } from "drizzle-orm"
import { withUser } from "@/db"
import { categories, payees, transactions, wallets } from "@/db/schema"
import { expect as base, test } from "./fixtures"

// the first save compiles it on the dev server
const expect = base.configure({ timeout: 15_000 })

let made: string[] = []

async function account(userId: string, name: string, openingBalance = 0) {
  const [w] = await withUser(userId, (tx) => tx.insert(wallets).values({ userId, name, type: "bank", openingBalance, position: 90 }).returning({ id: wallets.id }))
  made.push(w.id)
}

test.afterEach(async ({ userId }) => {
  if (made.length)
    await withUser(userId, async (tx) => {
      await tx.delete(transactions).where(inArray(transactions.walletId, made))
      await tx.delete(wallets).where(inArray(wallets.id, made))
    })
  made = []
})

test("checks a balance, sees it change, and undoes it", async ({ page, userId }, info) => {
  const name = `Check ${info.project.name}`
  await account(userId, name, 500_000)
  await page.goto("/finance/accounts")
  const row = page.getByRole("region", { name: "Accounts", exact: true }).getByRole("listitem").filter({ hasText: name })
  await expect(row).toContainText("IDR 500,000")
  await row.getByRole("button", { name: new RegExp(`^${name}.*Bank`) }).click()
  await page.getByRole("button", { name: "Check balance" }).click()
  const field = page.getByRole("textbox", { name: /How much is in it now/ })
  await field.fill("500000")
  await expect(page.getByText("The same as Lifo has")).toBeVisible()
  await field.fill("455000")
  await expect(page.getByText("IDR 45,000 less than Lifo has")).toBeVisible()
  await page.screenshot({ path: info.outputPath("check-balance.png") })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("IDR 45,000 expense added")).toBeVisible()
  await expect(row).toContainText("IDR 455,000")
  await page.getByRole("button", { name: "Undo" }).click()
  await expect(row).toContainText("IDR 500,000")
})

async function openImport(page: Page, accountName: string, csv: string) {
  await page.goto("/finance/transactions")
  await page.getByRole("button", { name: "Import CSV" }).click()
  await page.getByRole("combobox", { name: "Into account" }).selectOption({ label: accountName })
  await page.getByLabel("CSV file").setInputFiles({ name: "statement.csv", mimeType: "text/csv", buffer: Buffer.from(csv) })
}

test("an import guesses categories and remembers the columns per account", async ({ page, userId }, info) => {
  const first = `Import ${info.project.name}`
  const second = `Import B ${info.project.name}`
  const payee = `Zygoride ${info.project.name}`
  await account(userId, first)
  await account(userId, second)
  await withUser(userId, async (tx) => {
    const [c] = await tx.select({ id: categories.id }).from(categories).where(and(eq(categories.name, "Transport"), eq(categories.kind, "expense")))
    await tx.insert(payees).values({ userId, name: payee, defaultCategoryId: c.id })
  })
  const picked = (note: string) => page.getByRole("combobox", { name: `Category for ${note}` }).locator("option:checked")
  try {
    await openImport(page, first, `Tanggal,Keterangan,Jumlah\n25/11/2026,${payee} 81,-20000\n26/11/2026,Kiosk 12,-5000\n27/11/2026,Kiosk 13,-6000`)
    await expect(page.getByText("3 rows ready")).toBeVisible()
    await expect(picked(`${payee} 81`)).toHaveText("Transport")
    // one choice covers the rows with the same description
    await page.getByRole("combobox", { name: "Category for Kiosk 12" }).selectOption({ label: "Food" })
    await expect(picked("Kiosk 13")).toHaveText("Food")
    await page.screenshot({ path: info.outputPath("import.png") })
    await page.getByRole("button", { name: "Import 3 rows" }).click()
    await expect(page.getByText("3 transactions imported")).toBeVisible()

    // another order of columns: the saved headers find them, and the last category is remembered
    await openImport(page, first, "Jumlah,Tanggal,Keterangan\n-7000,28/11/2026,Kiosk 14")
    await expect(page.getByText("Same columns as last time")).toBeVisible()
    await expect(picked("Kiosk 14")).toHaveText("Food")
    // an account that never imported has no saved columns
    await page.getByRole("combobox", { name: "Into account" }).selectOption({ label: second })
    await expect(page.getByText("Same columns as last time")).toBeHidden()
    await page.getByRole("combobox", { name: "Into account" }).selectOption({ label: first })
    await page.getByRole("button", { name: "Change columns" }).click()
    await expect(page.getByRole("combobox", { name: "Date", exact: true })).toBeFocused()
  } finally {
    await withUser(userId, (tx) => tx.delete(payees).where(eq(payees.name, payee)))
  }
})
