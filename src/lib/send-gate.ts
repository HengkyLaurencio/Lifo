/**
 * Lets the every-minute send job skip the database while nothing is due, so Neon can scale to zero.
 * State lives in Upstash Redis (REST); without it, or on any Redis error, the job always runs (fail-open).
 *   next    — when the next notification (or daily summary) is due
 *   checked — when the last full run started reading the database
 *   active  — last user activity, written after the response (so after the commit)
 */
const NEXT = "lifo:send:next"
const CHECKED = "lifo:send:checked"
const ACTIVE = "lifo:active"
const MIN_WAIT = 60_000
/** A missed wake-up (a write path that forgets markActive) is late by at most this much, never lost. */
const MAX_WAIT = 60 * 60_000

type Gate = { next?: number; checked?: number; active?: number }

async function redis(cmds: string[][]): Promise<unknown[] | null> {
  const url = process.env.KV_REST_API_URL
  const token = process.env.KV_REST_API_TOKEN
  if (!url || !token) return null
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(cmds),
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const out = (await res.json()) as { result?: unknown; error?: string }[]
    const failed = out.find((r) => r.error)
    if (failed) throw new Error(failed.error)
    return out.map((r) => r.result)
  } catch (e) {
    console.error("send gate: redis", (e as Error).message)
    return null
  }
}

/** Skip only when the next due time is still ahead and nobody used the app since the last check. */
export function canSkip(g: Gate, now: number) {
  if (g.next === undefined || g.checked === undefined) return false
  return now < g.next && (g.active ?? 0) <= g.checked
}

export const clampNext = (startedAt: number, nextDue: number | undefined) =>
  Math.min(Math.max(nextDue ?? Infinity, startedAt + MIN_WAIT), startedAt + MAX_WAIT)

const num = (v: unknown) => (v == null ? undefined : Number(v))

export async function gateSkips(now: number) {
  const r = await redis([["MGET", NEXT, CHECKED, ACTIVE]])
  if (!r) return false
  const [next, checked, active] = (r[0] as unknown[]).map(num)
  return canSkip({ next, checked, active }, now)
}

/** After a full run; `startedAt` is taken before reading the database. */
export async function saveCheck(startedAt: number, nextDue: number | undefined) {
  await redis([["MSET", CHECKED, String(startedAt), NEXT, String(clampNext(startedAt, nextDue))]])
}

/** Anything that may have created or moved a notification calls this. Returns the new marker; null = not stored. */
export async function markActive() {
  const at = String(Date.now())
  return (await redis([["SET", ACTIVE, at]])) ? at : null
}

/** The marker of the last activity. The new tab compares it with the one it last saw, so Neon can stay asleep. */
export async function readActive() {
  const r = await redis([["GET", ACTIVE]])
  return r?.[0] == null ? null : String(r[0])
}
