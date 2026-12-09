import { describe, expect, it } from "vitest"
import { detectKind } from "./universal-input"

const today = "2026-12-08"

describe("detectKind (CX-06)", () => {
  it.each([
    ["25k lunch", "transaction", { amount: 25000, rest: "lunch" }],
    ["lunch 25000", "transaction", { amount: 25000, rest: "lunch" }],
    ["groceries 150k+45k", "transaction", { amount: 195000, rest: "groceries" }],
    ["rp 50.000 parking", "transaction", { amount: 50000, rest: "parking" }],
    ["meeting friday 2pm", "event", { date: "2026-12-11", time: "14:00", rest: "meeting" }],
    ["revise chapter 3 tomorrow", "task", {}],
    ["call mom 7pm", "task", {}],
    ["note: idea for the app", "note", { rest: "idea for the app" }],
  ] as const)("%s", (text, kind, extra) => expect(detectKind(text, today)).toMatchObject({ kind, ...extra }))
})
