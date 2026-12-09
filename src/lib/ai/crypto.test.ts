import { randomBytes } from "node:crypto"
import { beforeAll, describe, expect, it } from "vitest"
import { decryptKey, encryptKey } from "./crypto"

beforeAll(() => {
  process.env.AI_KEY_SECRET = randomBytes(32).toString("base64")
})

describe("Gemini key encryption", () => {
  it("round-trips and uses a new IV every time", () => {
    const a = encryptKey("AQ.Ab8RN6Example-key_1234.x")
    const b = encryptKey("AQ.Ab8RN6Example-key_1234.x")
    expect(a.iv).not.toBe(b.iv)
    expect(a.ciphertext).not.toContain("AQ.")
    expect(decryptKey(a.ciphertext, a.iv)).toBe("AQ.Ab8RN6Example-key_1234.x")
  })

  it("refuses tampered data", () => {
    const a = encryptKey("secret")
    const bad = Buffer.from(a.ciphertext, "base64")
    bad[0] ^= 1
    expect(() => decryptKey(bad.toString("base64"), a.iv)).toThrow()
  })
})
