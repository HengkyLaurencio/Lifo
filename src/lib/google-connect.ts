import "server-only"
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { eq, isNotNull } from "drizzle-orm"
import { withUser } from "@/db"
import { calendars, googleConnections } from "@/db/schema"
import { accessColumns, GOOGLE_SCOPES, redirectUri, refreshTokenOf, requestTokens, sealed } from "./google-api"
import { unpicked } from "./google-sync"
import { stopWatching } from "./google-watch"

export const STATE_COOKIE = "lifo_google_state"

const sign = (text: string) => {
  const secret = process.env.BETTER_AUTH_SECRET
  if (!secret) throw new Error("BETTER_AUTH_SECRET is not set")
  return createHmac("sha256", secret).update(`lifo-google-state:${text}`).digest("base64url")
}

/** Tied to the session that asked, so an answer started elsewhere can't connect its account here. */
export function newState(sessionId: string) {
  const nonce = randomBytes(18).toString("base64url")
  return `${nonce}.${sign(`${nonce}:${sessionId}`)}`
}

export function validState(state: string | null, cookie: string | undefined, sessionId: string) {
  if (!state || state !== cookie) return false
  const [nonce, sig = ""] = state.split(".")
  const want = Buffer.from(sign(`${nonce}:${sessionId}`))
  const got = Buffer.from(sig)
  return got.length === want.length && timingSafeEqual(got, want)
}

export function consentUrl(state: string) {
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  u.search = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    // both are needed to get a refresh token every time
    access_type: "offline",
    prompt: "consent select_account",
    state,
  }).toString()
  return u
}

export async function connectGoogle(userId: string, code: string): Promise<"connected" | "partial"> {
  const t = await requestTokens({ grant_type: "authorization_code", code, redirect_uri: redirectUri() })
  const granted = t.scope?.split(" ") ?? []
  // Google lets people untick single permissions
  if (!t.refresh_token || !GOOGLE_SCOPES.filter((s) => s.startsWith("https:")).every((s) => granted.includes(s))) return "partial"
  // straight from Google over TLS, so the signature needs no check
  const { email = "Google account" } = JSON.parse(Buffer.from(t.id_token?.split(".")[1] ?? "e30", "base64url").toString("utf8")) as { email?: string }
  const r = sealed(userId, t.refresh_token)
  const row = { email, refreshToken: r.ciphertext, refreshIv: r.iv, ...accessColumns(userId, t), status: "active" as const }
  await withUser(userId, async (tx) => {
    const [old] = await tx.select({ email: googleConnections.email }).from(googleConnections).where(eq(googleConnections.userId, userId))
    // another account can't sync the calendars of the one before
    if (old && old.email !== email) await tx.update(calendars).set(unpicked).where(eq(calendars.googleSynced, true))
    await tx.insert(googleConnections).values({ userId, ...row }).onConflictDoUpdate({ target: googleConnections.userId, set: row })
  })
  return "connected"
}

/** The events stay in Lifo as ordinary events. */
export async function disconnectGoogle(userId: string) {
  const token = await refreshTokenOf(userId)
  if (token) {
    for (const c of await withUser(userId, (tx) => tx.select().from(calendars).where(isNotNull(calendars.channelId)))) await stopWatching(userId, c)
    // best effort: without the stored token Lifo can't reach the account anyway
    await fetch("https://oauth2.googleapis.com/revoke", { method: "POST", body: new URLSearchParams({ token }), signal: AbortSignal.timeout(10_000) }).catch(() => {})
  }
  await withUser(userId, async (tx) => {
    await tx.update(calendars).set(unpicked).where(eq(calendars.googleSynced, true))
    await tx.delete(googleConnections).where(eq(googleConnections.userId, userId))
  })
}
