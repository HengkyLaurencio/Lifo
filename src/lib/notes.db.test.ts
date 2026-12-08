// NT-05 acceptance: full-text search over 5,000 notes in < 300 ms (GIN index on search_vector). `pnpm test:db`.
import { and, eq, isNull, sql } from "drizzle-orm"
import { afterAll, beforeAll, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { notes, users } from "@/db/schema"
import { toTsQuery } from "./notes"

let u = ""
const WORDS = ["thesis", "groceries", "meeting", "budget", "lecture", "idea", "travel", "recipe", "workout", "project"]

beforeAll(async () => {
  const [row] = await db.insert(users).values({ name: "Notes test", email: `notes-${Date.now()}@test.invalid` }).returning({ id: users.id })
  u = row.id
  await withUser(u, async (tx) => {
    for (let b = 0; b < 5; b++)
      await tx.insert(notes).values(
        Array.from({ length: 1000 }, (_, i) => {
          const n = b * 1000 + i
          return {
            userId: u,
            title: `Note ${n} ${WORDS[n % 10]}`,
            body: `${WORDS[(n * 7) % 10]} ${WORDS[(n * 3) % 10]} paragraph ${n}. `.repeat(20) + (n === 4321 ? "Revise chapter 3 before Friday." : ""),
          }
        }),
      )
  })
}, 120_000)

afterAll(async () => {
  if (u) await db.delete(users).where(eq(users.id, u))
})

it("finds a word in the body across 5,000 notes in under 300 ms", async () => {
  const query = sql`to_tsquery('simple', ${toTsQuery("chapter 3")})`
  const search = () =>
    withUser(u, (tx) =>
      tx
        .select({ id: notes.id, title: notes.title })
        .from(notes)
        .where(and(isNull(notes.deletedAt), sql`${notes.searchVector} @@ ${query}`))
        .limit(200),
    )
  await search() // warm the connection
  const t = performance.now()
  const rows = await search()
  const ms = performance.now() - t
  expect(rows.map((r) => r.title)).toEqual(["Note 4321 groceries"])
  expect(ms).toBeLessThan(300)
}, 60_000)
