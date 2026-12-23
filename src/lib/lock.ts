/** The session locks again after this long without activity (backgrounded or closed); public/sw.js has the same number. */
export const IDLE_LOCK_MS = 60_000

/**
 * What the open page does after a heartbeat. `state` is the server's answer, null when it could not be reached:
 * offline nobody can check the PIN, so a minute away covers the page, and shorter use goes on.
 */
export function guardStep(state: string | null, awayMs: number) {
  if (state === null) return awayMs >= IDLE_LOCK_MS ? ("cover" as const) : ("stay" as const)
  if (state === "unlocked") return "stay" as const
  if (state === "signed-out") return "sign-in" as const
  return state === "no-pin" ? ("create-pin" as const) : ("unlock" as const)
}
