import { z } from "zod"

/** 6 digit, bukan angka sama semua (111111), bukan berurutan naik/turun (123456, 987654). */
export const pinSchema = z
  .string()
  .regex(/^\d{6}$/, "PIN harus 6 angka")
  .refine((p) => !/^(\d)\1{5}$/.test(p), "PIN tidak boleh 6 angka sama")
  .refine((p) => !isSequence(p, 1) && !isSequence(p, -1), "PIN tidak boleh angka berurutan")

function isSequence(p: string, step: 1 | -1) {
  for (let i = 1; i < p.length; i++) if (+p[i] - +p[i - 1] !== step) return false
  return true
}

export const PIN_LOCK_AFTER = 5
export const PIN_LOCK_MINUTES = 5
export const PIN_SIGNOUT_AFTER = 10
/** Sesi terkunci lagi bila tidak ada aktivitas selama ini (latar belakang/ditutup). */
export const IDLE_LOCK_MS = 60_000
/** Biometrik ditolak bila PIN terakhir diketik lebih lama dari ini. */
export const PIN_REQUIRED_EVERY_MS = 7 * 24 * 60 * 60_000

/**
 * Percobaan ke-`attempt` (dihitung sebelum PIN diperiksa) gagal: apa akibatnya.
 * Kunci 5 menit dipasang saat percobaan ke-5 dipesan, jadi percobaan paralel tertahan.
 */
export function pinFailureOutcome(attempt: number) {
  if (attempt >= PIN_SIGNOUT_AFTER) return { endSession: true, message: "10 kali salah. Masuk lagi dengan Google." }
  if (attempt === PIN_LOCK_AFTER) return { endSession: false, message: "5 kali salah. Coba lagi dalam 5 menit." }
  return { endSession: false, message: `PIN salah. ${PIN_SIGNOUT_AFTER - attempt} percobaan lagi sebelum keluar.` }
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
