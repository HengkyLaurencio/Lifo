// Assistant tools without a database: name resolution, and what a write that stops half-way leaves behind.
import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/db", () => ({ withUser: (_u: string, fn: (tx: unknown) => unknown) => fn({}) }))
vi.mock("@/lib/session", () => ({ requireUnlocked: async () => ({ userId: "u" }) }))
vi.mock("@/app/(app)/agenda/actions", () => ({}))
vi.mock("@/app/(app)/finance/actions", () => ({}))
vi.mock("@/app/(app)/finance/debts/actions", () => ({}))
vi.mock("@/app/(app)/finance/goals/actions", () => ({}))
vi.mock("@/app/(app)/finance/subscriptions/actions", () => ({}))
vi.mock("@/app/(app)/notes/actions", () => ({}))
vi.mock("@/app/(app)/todo/actions", () => ({}))

const { runTool } = await import("./tools")

const ctx = { userId: "u", tz: "Asia/Jakarta", today: "2026-12-09" }
const names = {
  accounts: [{ id: "w1", name: "BCA" }, { id: "w2", name: "GoPay" }],
  categories: [{ id: "c1", name: "Food", kind: "expense" as const }, { id: "c2", name: "Subscriptions", kind: "expense" as const }],
  lists: [{ id: "l1", name: "Work", isInbox: false }],
  calendars: [{ id: "k1", name: "Personal" }, { id: "k2", name: "Campus" }],
}
const run = (name: string, args: unknown, tx: unknown = {}) => runTool(tx as never, name, args, ctx, names)

beforeEach(() => vi.clearAllMocks())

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
