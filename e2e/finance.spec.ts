// Finance merge (FN-13…25, SB-01): section menu, splits, payees, recurring income, goals, debts, calendar.
import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

/** The test user needs a Cash account and, for goals, a second one. */
async function accounts(page: Page, second: string) {
  await page.goto("/finance/accounts")
  const first = page.getByPlaceholder("e.g. BCA, GoPay, Cash")
  const list = page.getByRole("button", { name: "New account" })
  // isVisible() does not wait: on a cold dev server it can check before the page is there
  await expect(first.or(list).first()).toBeVisible()
  if (await first.isVisible()) {
    await first.fill("Cash")
    await page.getByRole("button", { name: "Add account" }).click()
    await expect(first).toBeHidden()
  }
  if (!(await page.getByText(second, { exact: true }).first().isVisible().catch(() => false))) {
    await list.click()
    await page.getByPlaceholder("e.g. BCA, GoPay, Cash").fill(second)
    await page.getByRole("button", { name: "Add account" }).click()
    await expect(page.getByText(second, { exact: true }).first()).toBeVisible()
  }
}

test("the Finance menu reaches every section; the old Subscriptions URL redirects", async ({ page }, info) => {
  await page.goto("/subscriptions")
  // the redirect runs after the layout streams, so a cold dev server compiles the target first
  await expect(page).toHaveURL(/\/finance\/subscriptions$/, { timeout: 30_000 })
  const nav = page.getByRole("navigation", { name: "Main navigation" }).filter({ visible: true })
  // Finance is a main page: its entry stays active on every section
  await expect(nav.getByRole("link", { name: "Finance" })).toHaveAttribute("aria-current", "page")
  const mobile = info.project.name === "mobile"
  // a side menu on desktop, a scrolling tab row on phones
  const menu = page.getByRole("navigation", { name: "Finance", exact: true }).filter({ visible: true })
  await page.screenshot({ path: info.outputPath("finance-menu.png") })
  const sections = ["Overview", "Transactions", "Budgets", mobile ? "Bills" : "Bills & Subscriptions", "Goals", "Accounts", "Debts", "Report", "Categories"]
  await expect(menu.getByRole("link")).toHaveText(sections)
  for (const [name, path] of [["Categories", "categories"], ["Goals", "goals"]]) {
    await menu.getByRole("link", { name, exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/finance/${path}$`))
    const active = menu.getByRole("link", { name, exact: true })
    await expect(active).toHaveAttribute("aria-current", "page")
    await expect(active).toBeInViewport({ ratio: 1 })
  }
  // the main pages stay in reach
  if (mobile) {
    await nav.getByRole("button", { name: "More" }).click()
    await expect(page.getByRole("menuitem")).toHaveText(["Agenda", "Notes", "Habits"])
    await page.getByRole("menuitem", { name: "Notes" }).click()
    await expect(page).toHaveURL(/\/notes$/)
    await expect(nav.getByRole("button", { name: "More" })).toHaveAttribute("aria-current", "page")
  } else {
    await nav.getByRole("link", { name: "Today" }).click()
    await expect(page).toHaveURL(/\/$/)
  }
  await expect(menu).toHaveCount(0)
})

test("splits an expense with a payee and finds it by payee", async ({ page }, info) => {
  const payee = `Indomaret ${info.project.name}`
  await accounts(page, `Savings ${info.project.name}`)
  await page.goto("/finance/transactions")
  await page.getByRole("button", { name: "New transaction" }).first().click()
  await page.getByRole("textbox", { name: /Amount/ }).fill("50000")
  await page.getByPlaceholder("e.g. Indomaret, Grab").fill(payee)
  await page.getByRole("button", { name: "Split" }).click()
  await page.getByRole("textbox", { name: "Part 1 amount" }).fill("30000")
  await page.getByRole("textbox", { name: "Part 2 amount" }).fill("20000")
  await expect(page.getByText("Adds up")).toBeVisible()
  await page.screenshot({ path: info.outputPath("split.png"), fullPage: true })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText("Transaction logged")).toBeVisible()
  await page.goto(`/finance/transactions?q=${encodeURIComponent(payee)}`)
  await expect(page.getByText("IDR 50,000").first()).toBeVisible()
})

test("adds a recurring income", async ({ page }, info) => {
  const name = `Salary ${info.project.name}`
  await accounts(page, `Savings ${info.project.name}`)
  await page.goto("/finance/subscriptions")
  await page.getByRole("button", { name: "Add recurring" }).click()
  await page.getByRole("button", { name: "Income", exact: true }).click()
  await page.getByPlaceholder("e.g. Salary").fill(name)
  await page.getByRole("textbox", { name: /Amount/ }).fill("10jt")
  await expect(page.getByText("= IDR 10,000,000")).toBeVisible()
  await page.screenshot({ path: info.outputPath("recurring.png"), fullPage: true })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  await expect(page.getByText(name)).toBeVisible()
  await expect(page.getByText(/Regular income/)).toBeVisible()
})

test("saves toward a goal", async ({ page }, info) => {
  const savings = `Savings ${info.project.name}`
  const goal = `Laptop ${info.project.name}`
  await accounts(page, savings)
  await page.goto("/finance/goals")
  await page.getByRole("button", { name: "New goal" }).click()
  await page.getByPlaceholder("e.g. Emergency fund, New laptop").fill(goal)
  await page.getByRole("textbox", { name: /Target/ }).fill("5jt")
  await page.getByRole("combobox", { name: "Saved in" }).selectOption({ label: savings })
  await page.getByRole("button", { name: "Save", exact: true }).click()
  const row = page.getByRole("listitem").filter({ hasText: goal })
  await row.getByRole("button", { name: "Add money" }).click()
  await page.getByRole("textbox", { name: /Amount/ }).fill("500k")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  await expect(row.getByText(/10% · IDR 4,500,000 to go/)).toBeVisible()
  await page.screenshot({ path: info.outputPath("goals.png"), fullPage: true })
})

test("records a debt and settles it by paying back", async ({ page }, info) => {
  const person = `Budi ${info.project.name}`
  await accounts(page, `Savings ${info.project.name}`)
  await page.goto("/finance/debts")
  await page.getByRole("button", { name: "Add debt" }).click()
  await page.getByPlaceholder("e.g. Budi").fill(person)
  await page.getByRole("textbox", { name: /Amount/ }).fill("100k")
  await page.getByRole("button", { name: "Save", exact: true }).click()
  const row = page.getByRole("listitem").filter({ hasText: person })
  await row.getByRole("button", { name: "Pay back" }).click()
  await page.getByRole("button", { name: "Record" }).click()
  await expect(page.getByRole("region", { name: "Settled" }).getByText(person)).toBeVisible()
  await page.screenshot({ path: info.outputPath("debts.png"), fullPage: true })
})

test("shows spending per day in the calendar view", async ({ page }, info) => {
  await page.goto("/finance/transactions?view=calendar")
  await expect(page.getByRole("region", { name: /by day/ })).toBeVisible()
  await page.screenshot({ path: info.outputPath("calendar.png"), fullPage: true })
})
