import "server-only"
import { eq, sql } from "drizzle-orm"
import { withUser } from "@/db"
import { aiUsage, userAiKeys } from "@/db/schema"
import { decryptKey } from "./crypto"

/** The stored key, decrypted in memory for this request only (never returned to the browser or logged). */
export async function apiKey(userId: string) {
  const [k] = await withUser(userId, (tx) => tx.select().from(userAiKeys).where(eq(userAiKeys.userId, userId)))
  if (!k) return null
  try {
    return decryptKey(userId, k.ciphertext, k.iv)
  } catch (e) {
    // the server secret changed: the stored key can't be read, the user saves it again
    console.error("AI key decrypt failed", e instanceof Error ? e.message : "")
    return null
  }
}

/** One more Gemini request today, shown in Settings. */
export function countRequest(userId: string, day: string) {
  return withUser(userId, (tx) =>
    tx
      .insert(aiUsage)
      .values({ userId, day, requests: 1 })
      .onConflictDoUpdate({ target: [aiUsage.userId, aiUsage.day], set: { requests: sql`${aiUsage.requests} + 1` } }),
  )
}
