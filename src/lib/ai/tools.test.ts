// Assistant tools without a database: name resolution, and what a write that stops half-way leaves behind.
import { beforeEach, describe, expect, it, vi } from "vitest"

const db = vi.hoisted(() => ({ tx: {} as unknown }))
const act = vi.hoisted(() => ({ setTaskDeleted: vi.fn(), setNoteDeleted: vi.fn(), saveNote: vi.fn(), updateEvent: vi.fn(), updateTransaction: vi.fn(), saveSubscription: vi.fn() }))
vi.mock("next/cache", () => ({ refresh: () => {} }))
vi.mock("@/db", () => ({ withUser: (_u: string, fn: (tx: unknown) => unknown) => fn(db.tx) }))
vi.mock("@/lib/session", () => ({ requireUnlocked: async () => ({ userId: "u" }) }))
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ timezone: "Asia/Jakarta" }) }))
vi.mock("@/lib/usage", () => ({ recordUsage: async () => {} }))
vi.mock("@/lib/agenda-db", () => ({ occurrencesBetween: async () => [], syncEventReminders: async () => {}, googleStep: async () => {}, occurrenceState: () => "cancelled" }))
vi.mock("@/app/(app)/agenda/actions", () => ({ updateEvent: act.updateEvent }))
vi.mock("@/app/(app)/finance/actions", () => ({ updateTransaction: act.updateTransaction }))
vi.mock("@/app/(app)/finance/debts/actions", () => ({}))
vi.mock("@/app/(app)/finance/goals/actions", () => ({}))
vi.mock("@/app/(app)/finance/subscriptions/actions", () => ({ saveSubscription: act.saveSubscription }))
vi.mock("@/app/(app)/notes/actions", () => ({ setNoteDeleted: act.setNoteDeleted, saveNote: act.saveNote }))
vi.mock("@/app/(app)/todo/actions", () => ({ setTaskDeleted: act.setTaskDeleted }))

const { runTool, TOOLS } = await import("./tools")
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
    expect(act.setTaskDeleted.mock.calls).toEqual([["a", false, undefined], ["b", false, undefined]])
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

/** A transaction whose queries answer with these rows, in order; `log` keeps the inserts and deletes. */
function rowsTx(...answers: unknown[][]) {
  const log: string[] = []
  const query = (): unknown =>
    new Proxy({}, { get: (_t, k) => (k === "then" ? (ok: (r: unknown) => void) => ok(answers.shift() ?? []) : () => query()) })
  const write = (name: string) => () => (log.push(name), query())
  db.tx = { select: query, update: write("update"), insert: write("insert"), delete: write("delete") }
  return log
}
const propose = async (tool: string, args: unknown) => {
  const r = (await run(tool, args, db.tx)) as { error?: string; proposal?: { summary: string; lines: string[]; input: Record<string, unknown> } }
  // as it comes back from the database
  return r.proposal ? { ...r.proposal, input: JSON.parse(JSON.stringify(r.proposal.input)) } : { error: r.error!, lines: [], input: {} }
}
const confirm = (tool: string, input: unknown) => (TOOLS[tool] as unknown as { execute: (i: unknown) => Promise<never> }).execute(input)
const undo = (tool: string, affected: unknown, input: unknown) => (TOOLS[tool] as unknown as { undo: (a: unknown, i: unknown) => Promise<void> }).undo(affected, input)
const ok = { ok: true }

describe("edits (AI-3)", () => {
  const event = {
    event: { id: ID, title: "Meeting", location: null, description: null, calendarId: "k1", allDay: false, recurrenceRule: null as string | null, recurrenceUntil: null, startsAt: new Date("2026-12-10T03:00:00Z"), endsAt: new Date("2026-12-10T04:00:00Z") },
    cal: { icsUrl: null as string | null, googleSynced: false, googleWritable: false },
  }
  const at3 = { ...event, event: { ...event.event, startsAt: new Date("2026-12-10T08:00:00Z"), endsAt: new Date("2026-12-10T09:00:00Z") } }
  const weekly = { ...event, event: { ...event.event, recurrenceRule: "FREQ=WEEKLY" } }

  it("moves an event: before → after on the card, and Undo restores the old time", async () => {
    rowsTx([event], [{ m: 15 }])
    const p = await propose("update_event", { eventId: ID, startTime: "15:00" })
    expect(p.lines).toEqual(["When: 2026-12-10 10:00–11:00 → 2026-12-10 15:00–16:00"])
    expect(act.updateEvent).not.toHaveBeenCalled()

    act.updateEvent.mockResolvedValue(ok)
    rowsTx([event], [{ m: 15 }], [at3], [{ m: 15 }])
    const affected = await confirm("update_event", p.input)
    expect(act.updateEvent).toHaveBeenLastCalledWith(ID, expect.objectContaining({ startTime: "15:00", endTime: "16:00", reminders: [15] }), "all", null)

    rowsTx([at3], [{ m: 15 }], [event], [{ m: 15 }])
    await undo("update_event", affected, p.input)
    expect(act.updateEvent).toHaveBeenLastCalledWith(ID, expect.objectContaining({ startTime: "10:00", endTime: "11:00" }), "all", null)
  })

  it("Confirm and Undo leave an event alone that changed in the meantime", async () => {
    rowsTx([event], [])
    const p = await propose("update_event", { eventId: ID, title: "Standup" })
    rowsTx([at3], [])
    await expect(confirm("update_event", p.input)).rejects.toThrow("Ask again")
    rowsTx([at3], [])
    await expect(undo("update_event", [{ id: ID, before: { was: p.input.before, saved: p.input.after } }], p.input)).rejects.toThrow("lose that change")
    expect(act.updateEvent).not.toHaveBeenCalled()
  })

  it("refuses imported events, and a repeating event without its occurrence", async () => {
    rowsTx([{ event: { ...event.event, externalSource: "ics" }, cal: { ...event.cal, icsUrl: "https://calendar.google.com/x.ics" } }])
    expect((await propose("update_event", { eventId: ID, title: "X" })).error).toMatch(/Google Calendar/)
    rowsTx([weekly])
    expect((await propose("update_event", { eventId: ID, title: "X" })).error).toMatch(/repeats/)
    rowsTx([])
    expect((await propose("update_event", { eventId: ID, title: "X" })).error).toBe("Event not found")
  })

  it("changes one occurrence of a series; Undo removes its exception", async () => {
    const originalStart = "2026-12-17T03:00:00.000Z"
    rowsTx([weekly], [], [])
    const p = await propose("update_event", { eventId: ID, originalStart, startTime: "15:00" })
    expect(p.lines).toEqual(["When: 2026-12-17 10:00–11:00 → 2026-12-17 15:00–16:00", "Only this one; the other repeats stay"])
    const moved = { eventId: ID, originalStart: new Date(originalStart), isCancelled: false, newStartsAt: new Date("2026-12-17T08:00:00Z"), newEndsAt: new Date("2026-12-17T09:00:00Z"), newTitle: "Meeting", newLocation: null }
    act.updateEvent.mockResolvedValue(ok)
    rowsTx([weekly], [], [], [weekly], [moved], [])
    const affected = await confirm("update_event", p.input)
    expect(act.updateEvent).toHaveBeenLastCalledWith(ID, expect.objectContaining({ freq: "none" }), "this", originalStart)
    const log = rowsTx([weekly], [moved], [], [weekly.event])
    await undo("update_event", affected, p.input)
    expect(log).toEqual(["delete"])
    expect(act.updateEvent).toHaveBeenCalledTimes(1)
  })

  const spend = { id: ID, type: "expense", amount: 25_000, occurredOn: "2026-12-09", note: "Lunch", payee: null, splits: null, walletId: "w1", toWalletId: null, categoryId: "c1" }
  it("changes a transaction, and refuses split ones", async () => {
    rowsTx([spend])
    const p = await propose("update_transaction", { transactionId: ID, amount: 30_000, account: "gopay" })
    expect(p.lines).toEqual(["Amount: IDR 25,000 → IDR 30,000", "Account: BCA → GoPay"])
    act.updateTransaction.mockResolvedValue(ok)
    rowsTx([spend], [{ ...spend, amount: 30_000, walletId: "w2" }])
    const affected = await confirm("update_transaction", p.input)
    expect(act.updateTransaction).toHaveBeenLastCalledWith(ID, expect.objectContaining({ amount: 30_000, walletId: "w2", categoryId: "c1", note: "Lunch" }))
    rowsTx([{ ...spend, amount: 30_000, walletId: "w2" }])
    await undo("update_transaction", affected, p.input)
    expect(act.updateTransaction).toHaveBeenLastCalledWith(ID, expect.objectContaining({ amount: 25_000, walletId: "w1" }))

    rowsTx([{ ...spend, splits: [{ categoryId: "c1", amount: 1 }] }])
    expect((await propose("update_transaction", { transactionId: ID, amount: 1 })).error).toMatch(/split/)
    rowsTx([spend])
    expect((await propose("update_transaction", { transactionId: ID, amount: 25_000 })).error).toMatch(/Nothing would change/)
    rowsTx([spend])
    expect((await propose("update_transaction", { transactionId: ID, account: "" })).error).toMatch(/^Which account/)
  })

  it("changes a bill, and Undo keeps the day of the month it repeats on", async () => {
    const bill = { id: ID, kind: "expense", name: "Rent", amount: 100, cycleUnit: "month", cycleCount: 1, nextBillingDate: "2027-02-28", walletId: "w1", toWalletId: null, categoryId: "c1", reminderDaysBefore: 1, tone: "brand", trialEndsOn: null, billingAnchorDay: 31 }
    rowsTx([bill])
    const p = await propose("update_recurring", { recurringId: ID, nextDate: "2027-03-05" })
    expect(p.lines).toEqual(["Next on: 2027-02-28 → 2027-03-05"])
    act.saveSubscription.mockResolvedValue({ ok: true, id: ID })
    const later = { ...bill, nextBillingDate: "2027-03-05", billingAnchorDay: 5 }
    rowsTx([bill], [later])
    const affected = await confirm("update_recurring", p.input)
    const log = rowsTx([later])
    await undo("update_recurring", affected, p.input)
    expect(act.saveSubscription).toHaveBeenLastCalledWith(ID, expect.objectContaining({ nextBillingDate: "2027-02-28", billingAnchorDay: 31 }))
    expect(log).toEqual(["update"])
  })

  describe("a note", () => {
    const note = { title: "Shopping", body: "- eggs\n- milk\n", updatedAt: new Date("2026-12-09T01:00:00.000Z") }
    it("replaces one passage and adds text, and starts from the version it read", async () => {
      rowsTx([note])
      const p = await propose("update_note", { noteId: ID, find: "milk", replaceWith: "oat $& milk", append: "- tea" })
      expect(p.lines).toEqual(["Text: milk → oat $& milk", "Add at the end: - tea"])
      act.saveNote.mockResolvedValue({ ok: true, id: ID, savedAt: "2026-12-09T02:00:00.000Z" })
      const affected = await confirm("update_note", p.input)
      expect(act.saveNote).toHaveBeenLastCalledWith(ID, { title: "Shopping", body: "- eggs\n- oat $& milk\n- tea" }, expect.objectContaining({ base: "2026-12-09T01:00:00.000Z" }))
      await undo("update_note", affected, p.input)
      expect(act.saveNote).toHaveBeenLastCalledWith(ID, { title: "Shopping", body: note.body }, expect.objectContaining({ base: "2026-12-09T02:00:00.000Z" }))
    })
    it("leaves a newer note alone and throws the copy away", async () => {
      rowsTx([note])
      const p = await propose("update_note", { noteId: ID, title: "Groceries" })
      act.saveNote.mockResolvedValue({ ok: true, id: "copy", savedAt: "x", copied: { title: "Groceries (copy)" } })
      act.setNoteDeleted.mockResolvedValue(ok)
      await expect(confirm("update_note", p.input)).rejects.toThrow("left as it is")
      expect(act.setNoteDeleted).toHaveBeenCalledWith("copy", true)
    })
    it.each([
      [{ find: "bread", replaceWith: "x" }, /isn't in the note/],
      [{ find: "- ", replaceWith: "x" }, /more than once/],
      [{ title: "", find: note.body, replaceWith: "" }, /empty the note/],
      [{ find: "milk" }, /together/],
    ])("refuses %j", async (args, error) => {
      rowsTx([note])
      expect((await propose("update_note", { noteId: ID, ...args })).error).toMatch(error)
    })
  })
})
