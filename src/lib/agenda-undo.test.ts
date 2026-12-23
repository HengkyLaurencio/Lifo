import { beforeAll, describe, expect, it } from "vitest"
import { type EventUndo, readUndo, signUndo } from "./agenda-undo"

const me = "0190a0b0-0000-7000-8000-000000000001"
const at = new Date("2026-12-08T02:00:00.000Z")
const undo: EventUndo = {
  kind: "following",
  eventId: "0190a0b0-0000-7000-8000-000000000002",
  cut: "2026-12-07",
  until: null,
  exceptions: [
    {
      id: "0190a0b0-0000-7000-8000-000000000003",
      userId: me,
      eventId: "0190a0b0-0000-7000-8000-000000000002",
      originalStart: at,
      isCancelled: false,
      newStartsAt: at,
      newEndsAt: null,
      newTitle: "2026-12-08T02:00:00.000Z", // looks like a time, is a title
      newLocation: "Café “Ruang”",
      createdAt: at,
      updatedAt: at,
    },
  ],
}

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = "s3cret"
})

describe("undo of a deleted event (AGD-05)", () => {
  it("comes back as it left, times included", () => expect(readUndo(me, signUndo(me, undo))).toEqual(undo))

  it("refuses anything the server didn't write for this user", () => {
    const token = signUndo(me, undo)
    const [body, sig] = token.split(".")
    const forged = Buffer.from(JSON.stringify({ ...undo, until: "2030-01-01" })).toString("base64url")
    expect(readUndo("0190a0b0-0000-7000-8000-000000000009", token)).toBeNull()
    expect(readUndo(me, `${forged}.${sig}`)).toBeNull()
    expect(readUndo(me, `${body}.x`)).toBeNull()
    expect(readUndo(me, body)).toBeNull()
    expect(readUndo(me, "")).toBeNull()
    expect(readUndo(me, { kind: "all" })).toBeNull()
  })
})
