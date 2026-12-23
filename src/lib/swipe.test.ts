import { expect, it } from "vitest"
import { swipeOf } from "./swipe"

it("opens on a left swipe, closes on a right one, and ignores scrolling (UX-02)", () => {
  expect(swipeOf(-60, 10)).toBe("open")
  expect(swipeOf(60, -10)).toBe("close")
  expect(swipeOf(-20, 0)).toBeNull()
  expect(swipeOf(-60, 80)).toBeNull()
  expect(swipeOf(60, -200)).toBeNull()
})
