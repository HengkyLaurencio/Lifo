// AC-18: unlock with biometrics (the passkey bound to this session/device).
// A passkey cannot sign in; it only unlocks an existing Google session.
import {
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server"
import { and, eq } from "drizzle-orm"
import { db } from "@/db"
import { passkeys, sessions, users } from "@/db/schema"
import { origin, rpID } from "@/lib/auth"
import { PIN_REQUIRED_EVERY_MS } from "@/lib/pin"
import { getAuthState, markUnlocked } from "@/lib/session"

async function deviceKey() {
  const a = await getAuthState()
  if (!a || a.state === "no-pin") return null
  const [row] = await db
    .select({ key: passkeys, pinVerifiedAt: users.pinVerifiedAt, challenge: sessions.unlockChallenge })
    .from(passkeys)
    .innerJoin(users, eq(users.id, passkeys.userId))
    .innerJoin(sessions, eq(sessions.id, passkeys.sessionId))
    .where(and(eq(passkeys.sessionId, a.session.id), eq(passkeys.userId, a.user.id)))
  if (!row) return null
  // the PIN must be typed once every 7 days so it isn't forgotten
  const pinStale = !row.pinVerifiedAt || Date.now() - row.pinVerifiedAt.getTime() > PIN_REQUIRED_EVERY_MS
  return { a, ...row, pinStale }
}

/** Challenge options. 404 = no biometrics on this device → show the PIN. */
export async function GET() {
  const d = await deviceKey()
  if (!d || d.pinStale) return Response.json({ available: false }, { status: 404 })
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: [
      { id: d.key.credentialID, transports: d.key.transports?.split(",").filter(Boolean) as AuthenticatorTransportFuture[] },
    ],
  })
  await db.update(sessions).set({ unlockChallenge: options.challenge }).where(eq(sessions.id, d.a.session.id))
  return Response.json(options)
}

export async function POST(req: Request) {
  const d = await deviceKey()
  if (!d || d.pinStale || !d.challenge) return Response.json({ ok: false }, { status: 400 })
  // single-use challenge
  await db.update(sessions).set({ unlockChallenge: null }).where(eq(sessions.id, d.a.session.id))
  const response = (await req.json()) as AuthenticationResponseJSON
  if (response.id !== d.key.credentialID) return Response.json({ ok: false }, { status: 400 })
  const result = await verifyAuthenticationResponse({
    response,
    expectedChallenge: d.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
    credential: {
      id: d.key.credentialID,
      publicKey: new Uint8Array(Buffer.from(d.key.publicKey, "base64")),
      counter: d.key.counter,
    },
  }).catch(() => null)
  if (!result?.verified) return Response.json({ ok: false }, { status: 401 })
  await db
    .update(passkeys)
    .set({ counter: result.authenticationInfo.newCounter, lastUsedAt: new Date() })
    .where(eq(passkeys.id, d.key.id))
  await markUnlocked(d.a.session.id, d.a.user.id)
  return Response.json({ ok: true })
}
