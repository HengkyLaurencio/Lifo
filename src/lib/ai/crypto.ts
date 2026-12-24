import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto"

// AI-12, AG-11: the user's Gemini key and Google Calendar tokens at rest. AES-256-GCM with a per-user key derived (HKDF, salt = user id) from the
// app's BETTER_AUTH_SECRET, so no extra env var; each purpose has its own; a new 12-byte IV per save. Rotating that secret means users
// paste their key again (decrypt fails → treated as no key).

type Purpose = "gemini-api-key" | "google-calendar"

function userKey(userId: string, purpose: Purpose) {
  const root = process.env.BETTER_AUTH_SECRET
  if (!root) throw new Error("BETTER_AUTH_SECRET is not set")
  return Buffer.from(hkdfSync("sha256", root, userId, `lifo:${purpose}`, 32))
}

export function encryptKey(userId: string, plain: string, purpose: Purpose = "gemini-api-key") {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", userKey(userId, purpose), iv)
  const body = Buffer.concat([c.update(plain, "utf8"), c.final(), c.getAuthTag()])
  return { ciphertext: body.toString("base64"), iv: iv.toString("base64") }
}

export function decryptKey(userId: string, ciphertext: string, iv: string, purpose: Purpose = "gemini-api-key") {
  const body = Buffer.from(ciphertext, "base64")
  const d = createDecipheriv("aes-256-gcm", userKey(userId, purpose), Buffer.from(iv, "base64"))
  d.setAuthTag(body.subarray(body.length - 16))
  return Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]).toString("utf8")
}
