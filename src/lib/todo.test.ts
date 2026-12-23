import { describe, expect, it } from "vitest"
import { addDays, formatDue, isOverdue, todayIn, zonedToUtc } from "./dates"
import { parseQuickAdd, withoutToken } from "./quick-add"
import type { Weekday } from "./agenda"
import { buildTaskRule, copySubtasks, moveItem, nextDue, parseTaskRule, type Repeat, repeatLabel } from "./todo"

const today = "2026-12-08" // a Tuesday

describe("parseQuickAdd", () => {
  it.each([
    ["meeting tomorrow 2pm #work", { title: "meeting", dueDate: "2026-12-09", dueTime: "14:00", listName: "work", priority: null }],
    ["Revise chapter 3 !3", { title: "Revise chapter 3", dueDate: null, dueTime: null, listName: null, priority: 3 }],
    ["call mom 19:30", { title: "call mom", dueDate: today, dueTime: "19:30", listName: null, priority: null }],
    ["pay rent friday", { title: "pay rent", dueDate: "2026-12-11", dueTime: null, listName: null, priority: null }],
    ["gym tuesday 7am", { title: "gym", dueDate: today, dueTime: "07:00", listName: null, priority: null }],
    ["standup at 9:15 am today", { title: "standup", dueDate: today, dueTime: "09:15", listName: null, priority: null }],
    ["exam dec 20", { title: "exam", dueDate: "2026-12-20", dueTime: null, listName: null, priority: null }],
    ["renew passport 3 jan", { title: "renew passport", dueDate: "2027-01-03", dueTime: null, listName: null, priority: null }],
    ["groceries", { title: "groceries", dueDate: null, dueTime: null, listName: null, priority: null }],
  ])("%s", (input, expected) => expect(parseQuickAdd(input, today)).toMatchObject(expected))

  it.each([
    ["read next week", "2026-12-14"], // Tuesday → next Monday
    ["pay tax end of month", "2026-12-31"],
    ["call bank in 3 days", "2026-12-11"],
    ["visa in 2 weeks", "2026-12-22"],
  ])("%s", (input, date) => expect(parseQuickAdd(input, today)).toMatchObject({ dueDate: date }))

  it("repeats", () => {
    expect(parseQuickAdd("gym every monday 7am", today)).toMatchObject({
      title: "gym",
      dueDate: "2026-12-14",
      dueTime: "07:00",
      repeat: { repeat: "weekly", days: ["MO"] },
    })
    expect(parseQuickAdd("water plants every 3 days", today)).toMatchObject({ dueDate: today, repeat: { repeat: "days", interval: 3 } })
    expect(parseQuickAdd("rent every month", today).repeat?.repeat).toBe("monthly")
  })

  it("labels and token positions", () => {
    const input = "draft intro @thesis tomorrow 2pm #work"
    const p = parseQuickAdd(input, today)
    expect(p).toMatchObject({ title: "draft intro", labels: ["thesis"], listName: "work" })
    expect(p.tokens.map((t) => [t.kind, input.slice(t.start, t.end)])).toEqual([
      ["label", "@thesis"],
      ["date", "tomorrow"],
      ["time", "2pm"],
      ["list", "#work"],
    ])
    expect(withoutToken(input, p.tokens[1])).toBe("draft intro @thesis 2pm #work")
  })

  it("leaves impossible dates and times in the title", () => {
    expect(parseQuickAdd("party feb 31 13pm", today)).toMatchObject({ title: "party feb 31 13pm", dueDate: null, dueTime: null })
  })

  it("12am and 12pm", () => {
    expect(parseQuickAdd("a 12am", today).dueTime).toBe("00:00")
    expect(parseQuickAdd("a 12pm", today).dueTime).toBe("12:00")
  })
})

describe("dates", () => {
  it("todayIn uses the time zone", () => {
    const t = new Date("2026-12-08T18:30:00Z") // 01:30 next day in Jakarta
    expect(todayIn("Asia/Jakarta", t)).toBe("2026-12-09")
    expect(todayIn("America/New_York", t)).toBe("2026-12-08")
  })
  it("addDays crosses months and years", () => expect(addDays("2026-12-31", 1)).toBe("2027-01-01"))
  it("zonedToUtc", () => {
    expect(zonedToUtc("2026-12-08", "14:00", "Asia/Jakarta").toISOString()).toBe("2026-12-08T07:00:00.000Z")
    expect(zonedToUtc("2026-07-01", "09:00", "America/New_York").toISOString()).toBe("2026-07-01T13:00:00.000Z")
  })
  it("formatDue", () => {
    expect(formatDue(today, "14:00:00", today)).toBe("Today, 2:00 PM")
    expect(formatDue("2026-12-09", null, today)).toBe("Tomorrow")
    expect(formatDue("2026-12-07", null, today)).toBe("Yesterday")
    expect(formatDue("2026-12-20", "09:05", today)).toBe("Dec 20, 9:05 AM")
    expect(formatDue("2027-01-03", null, today)).toBe("Jan 3, 2027")
  })
  it("isOverdue", () => {
    expect(isOverdue("2026-12-07", null, today, "08:00")).toBe(true)
    expect(isOverdue(today, null, today, "23:00")).toBe(false)
    expect(isOverdue(today, "09:00:00", today, "09:30")).toBe(true)
    expect(isOverdue(today, "10:00:00", today, "09:30")).toBe(false)
    expect(isOverdue(null, null, today, "09:30")).toBe(false)
  })
})

describe("recurring tasks (TD-11)", () => {
  const f = (repeat: Repeat, days: Weekday[] = [], interval = 1) => ({ repeat, days, interval })
  it.each([
    [f("daily"), "2026-12-08", "FREQ=DAILY", "2026-12-09"],
    [f("days", [], 3), "2026-12-08", "FREQ=DAILY;INTERVAL=3", "2026-12-11"],
    [f("weekly", ["MO", "TH"]), "2026-12-08", "FREQ=WEEKLY;BYDAY=MO,TH", "2026-12-10"],
    [f("weekly", ["MO"]), "2026-12-07", "FREQ=WEEKLY;BYDAY=MO", "2026-12-14"],
    [f("weekly"), "2026-12-08", "FREQ=WEEKLY;BYDAY=TU", "2026-12-15"],
    [f("monthly"), "2026-01-31", "FREQ=MONTHLY;BYMONTHDAY=31", "2026-02-28"],
  ])("%o from %s", (fields, due, rule, next) => {
    expect(buildTaskRule(fields, due)).toBe(rule)
    expect(nextDue(rule, due)).toBe(next)
    expect(parseTaskRule(rule, due).repeat).toBe(fields.repeat)
  })

  it("monthly keeps its day after a short month", () => {
    expect(nextDue("FREQ=MONTHLY;BYMONTHDAY=31", "2026-02-28")).toBe("2026-03-31")
  })

  it("none has no rule", () => {
    expect(buildTaskRule(f("none"), "2026-12-08")).toBeNull()
    expect(repeatLabel(null, null)).toBeNull()
    expect(repeatLabel("FREQ=WEEKLY;BYDAY=MO,WE", "2026-12-08")).toBe("Weekly · Mon, Wed")
  })

  it("moveItem", () => {
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"])
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"])
  })
})

describe("editing a monthly task (TDO-01)", () => {
  const f = parseTaskRule("FREQ=MONTHLY;BYMONTHDAY=31", "2027-02-28")
  const prev = { rule: "FREQ=MONTHLY;BYMONTHDAY=31", dueDate: "2027-02-28" }
  it("keeps its day while the date stays", () => {
    expect(buildTaskRule(f, "2027-02-28", prev)).toBe("FREQ=MONTHLY;BYMONTHDAY=31")
    expect(buildTaskRule(f, "2027-03-10", prev)).toBe("FREQ=MONTHLY;BYMONTHDAY=10")
    expect(buildTaskRule(f, "2027-02-28", { rule: "FREQ=DAILY", dueDate: "2027-02-28" })).toBe("FREQ=MONTHLY;BYMONTHDAY=28")
  })
})

describe("subtasks of the next occurrence (TDO-03)", () => {
  it("copies them in order, as not done, after their new parent", () => {
    const sub = (title: string, status: "open" | "done") => ({ id: title, title, notes: null, priority: 0, status, completedAt: new Date() })
    const next = { id: "n", userId: "u", listId: "l", position: 7 }
    const copies = copySubtasks([sub("Trash", "done"), sub("Dishes", "open")], next)
    // no status, completedAt or id: the copy gets the defaults (open, a new id)
    expect(copies).toEqual([
      { userId: "u", listId: "l", parentTaskId: "n", title: "Trash", notes: null, priority: 0, position: 8 },
      { userId: "u", listId: "l", parentTaskId: "n", title: "Dishes", notes: null, priority: 0, position: 9 },
    ])
    expect(copySubtasks([], next)).toEqual([])
  })
})

describe("the next date of a late task (TDO-02)", () => {
  it.each([
    // [rule, due, finished on, next]
    ["FREQ=DAILY", "2026-12-01", "2026-12-11", "2026-12-12"],
    ["FREQ=DAILY;INTERVAL=3", "2026-12-01", "2026-12-11", "2026-12-13"], // keeps its rhythm: 4, 7, 10, 13
    ["FREQ=DAILY;INTERVAL=3", "2026-12-01", "2026-12-10", "2026-12-13"], // 10 is today, not after it
    ["FREQ=WEEKLY;BYDAY=MO,TH", "2026-11-05", "2026-12-08", "2026-12-10"],
    ["FREQ=MONTHLY;BYMONTHDAY=31", "2026-08-31", "2027-02-10", "2027-02-28"],
    ["FREQ=MONTHLY;BYMONTHDAY=31", "2026-08-31", "2027-02-28", "2027-03-31"],
    // on time or early: the date after its own due date
    ["FREQ=DAILY", "2026-12-08", "2026-12-08", "2026-12-09"],
    ["FREQ=WEEKLY;BYDAY=FR", "2026-12-11", "2026-12-08", "2026-12-18"],
    ["FREQ=MONTHLY;BYMONTHDAY=31", "2027-01-31", "2027-01-05", "2027-02-28"],
  ])("%s due %s, finished %s", (rule, due, finished, next) => expect(nextDue(rule, due, finished)).toBe(next))
})
