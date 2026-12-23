/** CX-08: what a finished touch on a row means; a mostly vertical one is scrolling. */
export function swipeOf(dx: number, dy: number): "open" | "close" | null {
  if (Math.abs(dx) <= 40 || Math.abs(dy) >= Math.abs(dx)) return null
  return dx < 0 ? "open" : "close"
}
