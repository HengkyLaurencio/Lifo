// Bukti isolasi data per pengguna lewat RLS (role lifo_app). Butuh .env.local → `pnpm test:db`.
import { eq, inArray, sql } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { db, withUser } from "@/db"
import { taskLists, tasks, users } from "@/db/schema"

let a = ""
let b = ""

beforeAll(async () => {
  const stamp = Date.now()
  const rows = await db
    .insert(users)
    .values([
      { name: "Uji A", email: `rls-a-${stamp}@test.invalid` },
      { name: "Uji B", email: `rls-b-${stamp}@test.invalid` },
    ])
    .returning({ id: users.id })
  ;[a, b] = rows.map((r) => r.id)
  await withUser(a, async (tx) => {
    const [list] = await tx.insert(taskLists).values({ userId: a, name: "Kotak masuk", isInbox: true, position: 0 }).returning()
    await tx.insert(tasks).values({ userId: a, listId: list.id, title: "Rahasia A", position: 0 })
  })
})

afterAll(async () => {
  // FK cascade dari users menghapus data uji (aksi FK tidak tunduk RLS)
  if (a && b) await db.delete(users).where(inArray(users.id, [a, b]))
})

describe("RLS", () => {
  it("pemilik melihat datanya", async () => {
    const rows = await withUser(a, (tx) => tx.select().from(tasks))
    expect(rows.map((r) => r.title)).toEqual(["Rahasia A"])
  })

  it("pengguna lain tidak melihat apa pun", async () => {
    expect(await withUser(b, (tx) => tx.select().from(tasks))).toEqual([])
    expect(await withUser(b, (tx) => tx.select().from(taskLists))).toEqual([])
  })

  it("tanpa withUser = 0 baris, bukan bocor", async () => {
    expect(await db.select().from(tasks).where(eq(tasks.userId, a))).toEqual([])
  })

  it("tidak bisa menulis baris atas nama pengguna lain", async () => {
    await expect(
      withUser(b, (tx) => tx.insert(taskLists).values({ userId: a, name: "Susupan", position: 1 })),
    ).rejects.toThrow()
  })

  it("lifo_app tidak bisa mematikan RLS", async () => {
    await expect(db.execute(sql`alter table tasks disable row level security`)).rejects.toThrow()
  })
})
