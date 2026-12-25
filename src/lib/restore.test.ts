import { getTableConfig, type PgTable } from "drizzle-orm/pg-core"
import { describe, expect, it } from "vitest"
import { EXPORT_TABLES } from "./export-tables"
import { NOT_RESTORED, photoInput, PLAN, readBackup, RESTORED } from "./restore"

const id = "0190f3c1-0000-7000-8000-000000000001"
const file = (more: object = {}) => ({ exportedAt: "2026-12-25T00:00:00.000Z", todo: {}, finance: {}, ...more })
const now = "2026-12-25T00:00:00.000Z"
const task = { id, userId: "someone-else", listId: id, title: "Call mom", dueDate: "2026-12-26", dueTime: "09:00:00", priority: 0, status: "open", position: 0, createdAt: now, updatedAt: now }

it("restores every exported table, or says why not (AC-29)", () => {
  const exported = Object.values(EXPORT_TABLES).flatMap((m) => Object.keys(m))
  expect([...RESTORED, ...Object.keys(NOT_RESTORED)].sort()).toEqual(exported.sort())
  for (const why of Object.values(NOT_RESTORED)) expect(why).not.toBe("")
})

it("checks the owner of every reference: foreign keys ignore row-level security", () => {
  const tables = Object.assign({}, ...Object.values(EXPORT_TABLES)) as Record<string, PgTable>
  for (const [name, plan] of Object.entries(PLAN)) {
    const checked = [...Object.keys(plan.refs?.({ aKind: "task", bKind: "task" }) ?? {}), ...(plan.later ?? [])]
    const props = Object.entries(tables[name]).filter(([, c]) => c?.name)
    const keys = getTableConfig(tables[name]).foreignKeys.flatMap((f) => f.reference().columns.map((c) => props.find(([, p]) => p.name === c.name)![0]))
    for (const key of keys) if (key !== "userId") expect(checked, `${name}.${key}`).toContain(key)
  }
})

describe("readBackup", () => {
  it("reads a file without a version as version 1, and refuses a newer one", () => {
    expect(readBackup(file()).rows.tasks).toEqual([])
    expect(readBackup(file({ version: 1 })).rows.tasks).toEqual([])
    expect(() => readBackup(file({ version: 2 }))).toThrow("newer version")
  })
  it("refuses what isn't a Lifo export", () => {
    for (const other of [null, 1, "x", [], {}, { todo: [] }, { version: "1" }]) expect(() => readBackup(other)).toThrow("isn't a Lifo export")
  })
  it("drops the user id and columns it doesn't know", () => {
    const [t] = readBackup(file({ todo: { tasks: [{ ...task, id: id.toUpperCase(), extra: 1 }] } })).rows.tasks
    expect(t).not.toHaveProperty("userId")
    expect(t).not.toHaveProperty("extra")
    expect(t).toMatchObject({ id, title: "Call mom", createdAt: new Date(now) })
  })
  it("refuses a row of the wrong shape, naming the table only", () => {
    for (const bad of [{ id: "x" }, { title: 5 }, { title: "a\0b" }, { dueDate: "tomorrow" }, { createdAt: "2026" }, { position: 1.5 }, { listId: null }])
      expect(() => readBackup(file({ todo: { tasks: [{ ...task, ...bad }] } }))).toThrow("(tasks). Nothing was added.")
    expect(() => readBackup(file({ todo: { task_lists: {} } }))).toThrow("(task lists)")
  })
})

it("takes photos like the ones added by hand", () => {
  const photo = { kind: "receipt", id }
  const ok = (dataUrl: string) => photoInput.safeParse({ photo, dataUrl }).success
  expect(ok("data:image/jpeg;base64,aGk=")).toBe(true)
  expect(ok("data:image/svg+xml;base64,aGk=")).toBe(false)
  expect(ok("https://example.test/a.jpg")).toBe(false)
  expect(ok(`data:image/png;base64,${"a".repeat(700_000)}`)).toBe(false)
  expect(photoInput.safeParse({ photo: { kind: "note", id }, dataUrl: "data:image/jpeg;base64,aGk=" }).success).toBe(false)
})
