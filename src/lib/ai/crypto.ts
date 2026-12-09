import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto"

// AI-12: the user's Gemini key at rest. AES-256-GCM with AI_KEY_SECRET (32 bytes, base64), a new 12-byte IV per save.

function secret() {
  const raw = process.env.AI_KEY_SECRET
  const key = raw ? Buffer.from(raw, "base64") : null
  if (!key || key.length !== 32) throw new Error("AI_KEY_SECRET must be 32 bytes, base64 (openssl rand -base64 32)")
  return key
}

export function encryptKey(plain: string) {
  const iv = randomBytes(12)
  const c = createCipheriv("aes-256-gcm", secret(), iv)
  const body = Buffer.concat([c.update(plain, "utf8"), c.final(), c.getAuthTag()])
  return { ciphertext: body.toString("base64"), iv: iv.toString("base64") }
}

export function decryptKey(ciphertext: string, iv: string) {
  const body = Buffer.from(ciphertext, "base64")
  const d = createDecipheriv("aes-256-gcm", secret(), Buffer.from(iv, "base64"))
  d.setAuthTag(body.subarray(body.length - 16))
  return Buffer.concat([d.update(body.subarray(0, body.length - 16)), d.final()]).toString("utf8")
}
