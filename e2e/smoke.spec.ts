import { expect, test } from "./fixtures"

test("opens Today when signed in and unlocked", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})

test("the privacy policy opens without signing in", async ({ page }) => {
  await page.context().clearCookies()
  await page.goto("/privacy")
  await expect(page.getByRole("heading", { name: "Privacy policy" })).toBeVisible()
  await expect(page).toHaveURL(/\/privacy$/)
})
