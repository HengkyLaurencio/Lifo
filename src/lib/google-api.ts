import "server-only"
import { and, eq } from "drizzle-orm"
import { withUser } from "@/db"
import { googleConnections } from "@/db/schema"
import { decryptKey, encryptKey } from "./ai/crypto"

export const GOOGLE_SCOPES = ["openid", "email", "https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.calendarlist.readonly"]
export const appOrigin = () => new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin
export const redirectUri = () => `${appOrigin()}/api/google/callback`

type Kind = "reconnect" | "conflict" | "missing" | "expired" | "refused" | "unavailable"
const TEXT: Record<Kind, string> = {
  reconnect: "Google Calendar needs to be connected again. Open Settings to do that. Nothing was changed.",
  conflict: "This event changed in Google Calendar. Check it and try again.",
  missing: "This event is no longer in Google Calendar.",
  expired: "Google Calendar didn't answer. Nothing was changed.",
  refused: "Google Calendar didn't accept this change. Nothing was changed.",
  unavailable: "Google Calendar didn't answer. Nothing was changed.",
}

/** `status` is Google's, for the few callers that treat one as success. */
export class GoogleError extends Error {
  constructor(
    readonly kind: Kind,
    readonly status = 0,
  ) {
    super(TEXT[kind])
    this.name = "GoogleError"
  }
}

type Tokens = { access_token: string; expires_in: number; refresh_token?: string; id_token?: string; scope?: string }

/** Google's token endpoint: a code from the consent screen, or a refresh token. */
export async function requestTokens(params: Record<string, string>): Promise<Tokens> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...params }),
    signal: AbortSignal.timeout(10_000),
    cache: "no-store",
  }).catch(() => {
    throw new GoogleError("unavailable")
  })
  const body = await res.json().catch(() => ({}))
  if (res.ok && body.access_token) return body
  // only this one means the permission is gone; anything else can pass
  throw new GoogleError(body.error === "invalid_grant" ? "reconnect" : "unavailable", res.status)
}

export const sealed = (userId: string, token: string) => encryptKey(userId, token, "google-calendar")

export const accessColumns = (userId: string, t: Tokens) => {
  const a = sealed(userId, t.access_token)
  // a minute early, so it doesn't end on the way to Google
  return { accessToken: a.ciphertext, accessIv: a.iv, accessExpiresAt: new Date(Date.now() + (t.expires_in - 60) * 1000) }
}

export async function refreshTokenOf(userId: string) {
  const [c] = await withUser(userId, (tx) => tx.select().from(googleConnections).where(eq(googleConnections.userId, userId)))
  try {
    return c && decryptKey(userId, c.refreshToken, c.refreshIv, "google-calendar")
  } catch {
    return undefined // the server secret changed
  }
}

async function accessToken(userId: string, renew: boolean) {
  const [c] = await withUser(userId, (tx) => tx.select().from(googleConnections).where(eq(googleConnections.userId, userId)))
  if (!c || c.status === "reconnect") throw new GoogleError("reconnect")
  // the token that was refused, so a connection made meanwhile isn't marked as broken
  const lost = async () => {
    await withUser(userId, (tx) => tx.update(googleConnections).set({ status: "reconnect" }).where(and(eq(googleConnections.userId, userId), eq(googleConnections.refreshToken, c.refreshToken))))
    return new GoogleError("reconnect")
  }
  let refresh: string
  try {
    if (!renew && c.accessToken && c.accessIv && c.accessExpiresAt && c.accessExpiresAt > new Date()) return decryptKey(userId, c.accessToken, c.accessIv, "google-calendar")
    refresh = decryptKey(userId, c.refreshToken, c.refreshIv, "google-calendar")
  } catch {
    throw await lost() // the server secret changed
  }
  try {
    const t = await requestTokens({ grant_type: "refresh_token", refresh_token: refresh })
    await withUser(userId, (tx) => tx.update(googleConnections).set(accessColumns(userId, t)).where(and(eq(googleConnections.userId, userId), eq(googleConnections.refreshToken, c.refreshToken))))
    return t.access_token
  } catch (e) {
    throw e instanceof GoogleError && e.kind === "reconnect" ? await lost() : e
  }
}

type Call = { method?: "GET" | "POST" | "PATCH" | "DELETE"; query?: Record<string, string | undefined>; body?: unknown; etag?: string | null }

/** One Calendar API request. Never inside withUser(): it would hold a database connection while Google answers. */
export async function google<T>(userId: string, path: string, { method = "GET", query = {}, body, etag }: Call = {}): Promise<T> {
  const url = new URL(`https://www.googleapis.com/calendar/v3/${path}`)
  for (const [k, v] of Object.entries(query)) if (v !== undefined) url.searchParams.set(k, v)
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken(userId, attempt > 0)
    const res = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body !== undefined && { "content-type": "application/json" }), ...(etag && { "if-match": etag }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    }).catch(() => {
      throw new GoogleError("unavailable")
    })
    if (res.status === 401 && !attempt) continue
    if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T
    const reason = JSON.stringify(await res.json().catch(() => ""))
    if (res.status === 401) throw new GoogleError("reconnect", 401)
    if (res.status === 412) throw new GoogleError("conflict", 412)
    if (res.status === 404) throw new GoogleError("missing", 404)
    if (res.status === 410) throw new GoogleError("expired", 410)
    if (res.status === 429 || res.status >= 500 || /rateLimitExceeded|quotaExceeded/i.test(reason)) throw new GoogleError("unavailable", res.status)
    throw new GoogleError("refused", res.status)
  }
}

export const eventsPath = (calendarId: string, eventId?: string) => `calendars/${encodeURIComponent(calendarId)}/events${eventId ? `/${encodeURIComponent(eventId)}` : ""}`
