import { defineConfig, devices } from "@playwright/test"
import { loadTestEnv } from "./test/env"

const env = loadTestEnv(true)
process.env.E2E = "1" // e2e/db.ts refuses to create test users outside this config

// `pnpm e2e`: signs in as a seeded test user (e2e/setup.ts) against its own dev server and the database in .env.test.local.
export default defineConfig({
  testDir: "e2e",
  outputDir: `test-results/${process.env.E2E_RUN ?? "all"}`,
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  globalSetup: "./e2e/setup.ts",
  globalTeardown: "./e2e/teardown.ts",
  use: { baseURL: "http://localhost:3000", storageState: process.env.E2E_RUN ? `e2e/.auth-${process.env.E2E_RUN}.json` : "e2e/.auth.json", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: { command: "pnpm dev", url: "http://localhost:3000/sign-in", env, reuseExistingServer: !!process.env.E2E_RUN, timeout: 180_000 },
})
