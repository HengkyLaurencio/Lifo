import { z } from "zod"

/** 6 digits, not all the same (111111), not a straight run up or down (123456, 987654). */
export const pinSchema = z
  .string()
  .regex(/^\d{6}$/, "PIN must be 6 digits")
  .refine((p) => !/^(\d)\1{5}$/.test(p), "PIN can't be the same digit 6 times")
  .refine((p) => !isSequence(p, 1) && !isSequence(p, -1), "PIN can't be a sequence like 123456")

function isSequence(p: string, step: 1 | -1) {
  for (let i = 1; i < p.length; i++) if (+p[i] - +p[i - 1] !== step) return false
  return true
}

export const PIN_LOCK_AFTER = 5
export const PIN_LOCK_MINUTES = 5
export const PIN_SIGNOUT_AFTER = 10
/** The session locks again after this long without activity (backgrounded or closed). */
export const IDLE_LOCK_MS = 60_000
/** Biometrics are refused when the PIN was last typed longer ago than this. */
export const PIN_REQUIRED_EVERY_MS = 7 * 24 * 60 * 60_000

/**
 * Attempt number `attempt` (counted before the PIN is checked) failed: what happens next.
 * The 5-minute lock is set when the 5th attempt is reserved, so parallel attempts are held back.
 */
export function pinFailureOutcome(attempt: number) {
  if (attempt >= PIN_SIGNOUT_AFTER) return { endSession: true, message: "10 wrong attempts. Sign in with Google again." }
  if (attempt === PIN_LOCK_AFTER) return { endSession: false, message: "5 wrong attempts. Try again in 5 minutes." }
  const left = PIN_SIGNOUT_AFTER - attempt
  return { endSession: false, message: `Wrong PIN. ${left} ${left === 1 ? "attempt" : "attempts"} left before sign-out.` }
}

export type LockState = "no-pin" | "locked" | "unlocked"

export function lockState(s: {
  hasPin: boolean
  unlockedAt: Date | null
  lastSeenAt: Date | null
  now: Date
}): LockState {
  if (!s.hasPin) return "no-pin"
  if (!s.unlockedAt || !s.lastSeenAt) return "locked"
  return s.now.getTime() - s.lastSeenAt.getTime() < IDLE_LOCK_MS ? "unlocked" : "locked"
}
