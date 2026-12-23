import { expect, it, vi } from "vitest"
import { refresh } from "./refresh"

const next = vi.hoisted(() => vi.fn())
vi.mock("next/cache", () => ({ refresh: next }))

it("doesn't cancel a save when the page was closed meanwhile (OFF-09)", () => {
  next.mockImplementation(() => {
    throw new Error("refresh can only be called from within a Server Action")
  })
  expect(() => refresh()).not.toThrow()
  expect(next).toHaveBeenCalledOnce()
})
