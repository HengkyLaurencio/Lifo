import "server-only"
import { passkey } from "@better-auth/passkey"
import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api"
import { nextCookies } from "better-auth/next-js"
import { and, eq, gt, isNull, ne } from "drizzle-orm"
import { db } from "@/db"
import * as schema from "@/db/schema"
import { lockState } from "@/lib/pin"
import { seedUser } from "@/lib/seed"

const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000"
export const rpID = new URL(baseURL).hostname
export const origin = new URL(baseURL).origin

/** Endpoint yang boleh dipakai sebelum PIN dibuka. Selain ini wajib sesi terbuka. */
const OPEN_PATHS = ["/sign-in/social", "/callback/", "/get-session", "/sign-out", "/error", "/ok"]

export const auth = betterAuth({
  baseURL,
  database: drizzleAdapter(db, { provider: "pg", usePlural: true, schema }),
  advanced: { database: { generateId: false } }, // uuidv7() dari PostgreSQL
  socialProviders: {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      prompt: "select_account",
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 hari
    updateAge: 60 * 60 * 24, // diperpanjang saat dipakai
    // Kesegaran sesi untuk aksi sensitif dijamin oleh PIN/biometrik, bukan umur sesi.
    freshAge: 0,
  },
  // AK-01: hanya Google. Masuk dengan passkey dimatikan: passkey hanya membuka kunci.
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
      if (state !== "unlocked") throw new APIError("FORBIDDEN", { message: "Aplikasi terkunci" })
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/passkey/verify-registration") return
      const s = ctx.context.session
      if (!s) return
      // AK-18: satu passkey per perangkat (sesi). Ikat passkey baru ke sesi ini, ganti yang lama.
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
      create: { after: (user) => seedUser(user.id) },
    },
    session: {
      create: {
        // AK-03 Lupa PIN: login Google ≤ 10 menit setelah meminta reset → PIN lama, sesi lain,
        // dan semua biometrik dicabut; pengguna diarahkan membuat PIN baru.
        after: async (session) => {
          const tenMinAgo = new Date(Date.now() - 10 * 60_000)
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
        },
      },
    },
  },
})
