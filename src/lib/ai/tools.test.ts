// Assistant tools without a database: name resolution, and what a write that stops half-way leaves behind.
import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ tx: {} as unknown }))
const act = vi.hoisted(() => ({ setTaskDeleted: vi.fn(), setNoteDeleted: vi.fn() }))
vi.mock("next/cache", () => ({ refresh: () => {} }))
vi.mock("@/db", () => ({ withUser: (_u: string, fn: (tx: unknown) => unknown) => fn(db.tx) }))
vi.mock("@/lib/session", () => ({ requireUnlocked: async () => ({ userId: "u" }) }))
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ timezone: "Asia/Jakarta" }) }))
vi.mock("@/lib/usage", () => ({ recordUsage: async () => {} }))
vi.mock("@/app/(app)/agenda/actions", () => ({}))
vi.mock("@/app/(app)/finance/actions", () => ({}))
vi.mock("@/app/(app)/finance/debts/actions", () => ({}))
vi.mock("@/app/(app)/finance/goals/actions", () => ({}))
vi.mock("@/app/(app)/finance/subscriptions/actions", () => ({}))
vi.mock("@/app/(app)/notes/actions", () => ({ setNoteDeleted: act.setNoteDeleted }))
vi.mock("@/app/(app)/todo/actions", () => ({ setTaskDeleted: act.setTaskDeleted }))

const { runTool } = await import("./tools")
const { confirmAiAction, undoAiAction } = await import("@/app/(app)/assistant/actions")

const ctx = { userId: "u", tz: "Asia/Jakarta", today: "2026-12-09" }
const names = {
  accounts: [{ id: "w1", name: "BCA" }, { id: "w2", name: "GoPay" }],
  categories: [{ id: "c1", name: "Food", kind: "expense" as const }, { id: "c2", name: "Subscriptions", kind: "expense" as const }],
  lists: [{ id: "l1", name: "Work", isInbox: false }],
  calendars: [{ id: "k1", name: "Personal" }, { id: "k2", name: "Campus" }],
}
const run = (name: string, args: unknown, tx: unknown = {}) => runTool(tx as never, name, args, ctx, names)

beforeEach(() => vi.resetAllMocks())

/** The one ai_actions row, as confirm and undo read and write it. */
function actionRow(row: Record<string, unknown>) {
  db.tx = {
    update: () => ({
      set: (v: object) => {
        Object.assign(row, v)
        return { where: () => ({ returning: async () => [{ ...row }] }) }
      },
    }),
  }
  return row
}
const ID = "00000000-0000-4000-8000-000000000000"

describe("a write over several items that fails half-way (AI-1)", () => {
  const missing = { ok: false, error: "Task not found" }
  it("says how much was done and undoes only that part", async () => {
    const row = actionRow({ tool: "delete_tasks", input: { taskIds: ["a", "b", "c", "d"] }, status: "proposed" })
    act.setTaskDeleted.mockImplementation(async (id: string, deleted: boolean) => (id === "c" && deleted ? missing : { ok: true }))
    expect(await confirmAiAction(ID)).toEqual({ ok: true, partial: "Only the first 2 of 4 were done, then it stopped: Task not found. Undo takes back those 2." })
    expect(row).toMatchObject({ status: "confirmed", affected: [{ id: "a" }, { id: "b" }] })
    act.setTaskDeleted.mockClear()
    expect(await undoAiAction(ID)).toEqual({ ok: true })
    expect(act.setTaskDeleted.mock.calls).toEqual([["a", false], ["b", false]])
  })
  it("changes nothing and says so when the first one fails", async () => {
    const row = actionRow({ tool: "delete_notes", input: { noteIds: ["a", "b"] }, status: "proposed" })
    act.setNoteDeleted.mockResolvedValue({ ok: false, error: "Note not found" })
    expect(await confirmAiAction(ID)).toEqual({ ok: false, error: "Nothing was changed: Note not found" })
    expect(row).toMatchObject({ status: "proposed" })
  })
  it("an Undo that stops half-way can go on with the rest", async () => {
    const row = actionRow({ tool: "delete_tasks", input: {}, status: "confirmed", affected: [{ table: "tasks", id: "a" }, { table: "tasks", id: "b" }] })
    act.setTaskDeleted.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error("connection lost"))
    expect(await undoAiAction(ID)).toEqual({ ok: false, error: "Took back 1 of 2, then it stopped: Something went wrong. Tap Undo again for the rest." })
    expect(row).toMatchObject({ status: "confirmed", affected: [{ id: "b" }] })
  })
})

describe("names the user didn't give (AI-2)", () => {
  const spend = { type: "expense", amount: 25_000, account: "GoPay", category: "Food" }
  it.each([
    ["account", "create_transaction", { ...spend, account: "" }],
    ["account", "create_transaction", { ...spend, account: undefined }],
    ["account", "create_transaction", { type: "transfer", amount: 1000, account: "BCA" }],
    ["expense category", "create_transaction", { ...spend, category: " " }],
    ["expense category", "create_transaction", { ...spend, category: undefined }],
    ["expense category", "set_budget", { category: "", amount: 1000 }],
    ["account", "create_goal", { name: "Bike", targetAmount: 1000 }],
    ["list", "create_task", { title: "Read", list: "" }],
    ["calendar", "create_event", { title: "Class", date: "2026-12-10", calendar: "" }],
  ])("a missing %s in %s becomes a question", async (what, tool, args) => {
    expect(await run(tool, args)).toEqual({ error: expect.stringMatching(new RegExp(`^Which ${what}\\? Ask the user`)) })
  })
  it("keeps the documented defaults", async () => {
    expect(await run("create_task", { title: "Read" })).toMatchObject({ proposal: { input: { listId: null } } })
    expect(await run("create_event", { title: "Class", date: "2026-12-10" })).toMatchObject({ proposal: { input: { calendarId: "k1" } } })
    expect(await run("create_recurring", { kind: "expense", name: "Netflix", amount: 1000, every: "month", nextDate: "2026-12-10", account: "BCA" })).toMatchObject({
      proposal: { input: { categoryId: "c2" } },
    })
  })
})
