// QLT-01: the same error on the same day is one row with a count. `pnpm test:db`.
import { eq } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"
import { db } from "@/db"
import { errorLog } from "@/db/schema"
import { logError, recentErrors } from "./error-log"

const route = `/test-${crypto.randomUUID()}`
afterAll(() => db.delete(errorLog).where(eq(errorLog.route, route)))

it("counts repeats and keeps no message", async () => {
  await logError("action", route, new Error("my secret note"))
  await logError("action", route, new Error("another secret"))
  await logError("render", route, new TypeError("x"))
  const mine = (await recentErrors()).filter((e) => e.route === route)
  expect(mine.map((e) => [e.kind, e.name, e.count]).sort()).toEqual([["action", "Error", 2], ["render", "TypeError", 1]])
  expect(JSON.stringify(await db.select().from(errorLog).where(eq(errorLog.route, route)))).not.toContain("secret")
})
