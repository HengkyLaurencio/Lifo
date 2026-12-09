import { randomBytes } from "node:crypto"
import { beforeAll, describe, expect, it } from "vitest"
import { decryptKey, encryptKey } from "./crypto"

const A = "0190a0b0-0000-7000-8000-00000000000a"
const B = "0190a0b0-0000-7000-8000-00000000000b"
const KEY = "AQ.Ab8RN6Example-key_1234.x"

beforeAll(() => {
  process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("base64")
})

describe("Gemini key encryption", () => {
  it("round-trips and uses a new IV every time", () => {
    const a = encryptKey(A, KEY)
    const b = encryptKey(A, KEY)
    expect(a.iv).not.toBe(b.iv)
    expect(a.ciphertext).not.toContain("AQ.")
    expect(decryptKey(A, a.ciphertext, a.iv)).toBe(KEY)
  })

  it("is bound to the user: another user's key can't open it", () => {
    const a = encryptKey(A, KEY)
    expect(() => decryptKey(B, a.ciphertext, a.iv)).toThrow()
  })

  it("rejects a tampered ciphertext", () => {
    const a = encryptKey(A, KEY)
    const bad = Buffer.from(a.ciphertext, "base64")
    bad[0] ^= 1
    expect(() => decryptKey(A, bad.toString("base64"), a.iv)).toThrow()
  })
})
