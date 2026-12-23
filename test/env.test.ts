import { describe, expect, it } from "vitest"
import { testEnv } from "./env"

describe("testEnv (SEC-06)", () => {
  const app = { DATABASE_URL: "app-db", DATABASE_URL_OWNER: "app-owner", KV_REST_API_URL: "app-kv", KV_REST_API_TOKEN: "app-token", BETTER_AUTH_SECRET: "s" }
  it("never hands the app's database or Redis to a test", () => {
    const env = testEnv(app, {}, false)
    expect(env.BETTER_AUTH_SECRET).toBe("s")
    expect(Object.values(env).filter((v) => v.startsWith("app-"))).toEqual([])
  })
  it("uses the database named for tests", () => expect(testEnv(app, { DATABASE_URL: "test-db" }, true).DATABASE_URL).toBe("test-db"))
  it("refuses tests that need a database when none is named", () => expect(() => testEnv(app, {}, true)).toThrow(".env.test.local"))
})
