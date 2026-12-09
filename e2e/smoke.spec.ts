import { expect, test } from "./fixtures"

test("opens Today when signed in and unlocked", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page).toHaveURL(/\/$/)
})
