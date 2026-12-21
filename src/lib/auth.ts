import "server-only"
import { passkey } from "@better-auth/passkey"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api"
import { nextCookies } from "better-auth/next-js"
import { and, eq, gt, isNull, ne } from "drizzle-orm"
import { db, withUser } from "@/db"
import * as schema from "@/db/schema"
import { lockState } from "@/lib/pin"
import { seedUser } from "@/lib/seed"
import { markActive } from "@/lib/send-gate"

const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000"
export const rpID = new URL(baseURL).hostname
export const origin = new URL(baseURL).origin

/** Endpoints usable before the PIN unlock. Everything else needs an unlocked session. */
/** The sign-in page shows a notice for ?error=NOT_ALLOWED (the OAuth callback redirects with the code). */
const notAllowed = () => new APIError("FORBIDDEN", { code: "NOT_ALLOWED", message: "This Google account isn't allowed to use Lifo." })

async function isAllowed(email: string | undefined) {
  if (!email) return false
  const [row] = await db
    .select({ email: schema.allowedEmails.email })
    .from(schema.allowedEmails)
    .where(eq(schema.allowedEmails.email, email.toLowerCase()))
  return !!row
}

/** XT-01: the marker moves, so a new tab reaches the database on its next sync and is refused. */
async function dropExtensions(userId: string) {
  await db.delete(schema.extensionTokens).where(eq(schema.extensionTokens.userId, userId))
  await markActive()
}

const OPEN_PATHS =["/sign-in/social", "/callback/", "/get-session", "/sign-out", "/error", "/ok"]

export const auth = betterAuth({
  baseURL,
  database: drizzleAdapter(db, { provider: "pg", usePlural: true, schema }),
  advanced: { database: { generateId: false } }, // uuidv7() from PostgreSQL
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      prompt: "select_account",
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // extended while in use
    // Freshness for sensitive actions comes from the PIN/biometrics, not session age.
    freshAge: 0,
    // skip the session lookup on most requests; revocation still applies because
    // getAuthState() re-reads the session row for the lock state
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  // AC-01: Google only. Passkey sign-in is disabled: passkeys only unlock.
  disabledPaths: [
    "/sign-in/email",
    "/sign-up/email",
    "/change-email",
    "/change-password",
    "/request-password-reset",
    "/reset-password",
    "/verify-password",
    "/send-verification-email",
    "/verify-email",
    "/link-social",
    "/unlink-account",
    "/update-user",
    "/update-session",
    "/delete-user",
    "/passkey/generate-authenticate-options",
    "/passkey/verify-authentication",
  ],
  plugins: [
    passkey({
      rpID,
      rpName: "Lifo",
      origin,
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
    }),
    nextCookies(),
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (OPEN_PATHS.some((p) => ctx.path.startsWith(p))) return
      const s = await getSessionFromCtx(ctx)
      if (!s) throw new APIError("UNAUTHORIZED")
      const [row] = await db
        .select({ unlockedAt: schema.sessions.unlockedAt, lastSeenAt: schema.sessions.lastSeenAt })
        .from(schema.sessions)
        .where(eq(schema.sessions.id, s.session.id))
      const state = lockState({ hasPin: true, now: new Date(), ...row })
      if (state !== "unlocked") throw new APIError("FORBIDDEN", { message: "App is locked" })
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/passkey/verify-registration") return
      const s = ctx.context.session
      if (!s) return
      // AC-18: one passkey per device (session). Bind the new passkey to this session, replace the old one.
      const [created] = await db
        .update(schema.passkeys)
        .set({ sessionId: s.session.id })
        .where(and(eq(schema.passkeys.userId, s.user.id), isNull(schema.passkeys.sessionId)))
        .returning({ id: schema.passkeys.id })
      if (created)
        await db
          .delete(schema.passkeys)
          .where(and(eq(schema.passkeys.sessionId, s.session.id), ne(schema.passkeys.id, created.id)))
    }),
  },
  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          if (!(await isAllowed(user.email))) throw notAllowed()
        },
        after: (user) => seedUser(user.id),
      },
    },
    session: {
      create: {
        // Whitelist on every sign-in, so removing an email also stops existing users.
        before: async (session) => {
          const [u] = await db.select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, session.userId))
          if (!(await isAllowed(u?.email))) throw notAllowed()
        },
        // AC-03 Forgot PIN: a Google sign-in ≤ 10 minutes after requesting a reset revokes the old
        // PIN, other sessions and all biometrics; the user is sent to create a new PIN.
        after: async (session) => {
          const tenMinAgo = new Date(Date.now() - 10 * 60_000)
          // AC-15: a Google sign-in ≤ 10 minutes after confirming deletion with the PIN deletes the
          // account: locked (restorable for 30 days, then purged), every device signed out.
          const [deleted] = await db
            .update(schema.users)
            .set({ deletedAt: new Date(), deleteRequestedAt: null })
            .where(and(eq(schema.users.id, session.userId), gt(schema.users.deleteRequestedAt, tenMinAgo)))
            .returning({ id: schema.users.id })
          if (deleted) {
            await withUser(session.userId, (tx) => tx.delete(schema.pushDevices))
            await db.delete(schema.passkeys).where(eq(schema.passkeys.userId, session.userId))
            await db.delete(schema.sessions).where(eq(schema.sessions.userId, session.userId))
            await dropExtensions(session.userId)
            return
          }
          const [reset] = await db
            .update(schema.users)
            .set({ pinHash: null, pinResetRequestedAt: null, pinFailedCount: 0, pinLockedUntil: null })
            .where(and(eq(schema.users.id, session.userId), gt(schema.users.pinResetRequestedAt, tenMinAgo)))
            .returning({ id: schema.users.id })
          if (!reset) return
          await db.delete(schema.passkeys).where(eq(schema.passkeys.userId, session.userId))
          await db
            .delete(schema.sessions)
            .where(and(eq(schema.sessions.userId, session.userId), ne(schema.sessions.id, session.id)))
          await dropExtensions(session.userId)
        },
      },
    },
  },
})
