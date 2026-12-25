// Standard Better Auth tables (Drizzle adapter, usePlural) + Lifo columns.
// Extra columns are not registered with Better Auth, so they are never sent to the client.
import { sql } from "drizzle-orm"
import { bigint, boolean, check, index, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { id, timestamps } from "./_common"

const ts = () => timestamp({ withTimezone: true })

export const users = pgTable("users", {
  id: id(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  ...timestamps,
  // Lifo
  nickname: text(),
  pinHash: text(),
  pinSetAt: ts(),
  /** PIN last typed correctly; biometrics are refused after > 7 days */
  pinVerifiedAt: ts(),
  pinFailedCount: smallint().notNull().default(0),
  pinLockedUntil: ts(),
  /** "Forgot PIN" requested; valid for 10 minutes for the next Google sign-in */
  pinResetRequestedAt: ts(),
  onboardedAt: ts(),
  /** AC-15: PIN confirmed for deletion; the next Google sign-in (≤ 10 minutes) deletes the account */
  deleteRequestedAt: ts(),
  /** AC-15: deleted (locked, restorable); the purge job removes the account 30 days later */
  deletedAt: ts(),
})

/** Whitelist: only these Google emails (lowercase) may sign in. Managed by hand in SQL / Drizzle Studio. */
export const allowedEmails = pgTable(
  "allowed_emails",
  {
    email: text().primaryKey(),
    note: text(),
    createdAt: ts().notNull().defaultNow(),
  },
  // a mixed-case email would never match the lowercased lookup
  (t) => [check("allowed_emails_lowercase", sql`${t.email} = lower(${t.email})`)],
)

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    expiresAt: ts().notNull(),
    token: text().notNull().unique(),
    ...timestamps,
    ipAddress: text(),
    userAgent: text(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // Lifo: app lock
    unlockedAt: ts(),
    lastSeenAt: ts(),
    unlockChallenge: text(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
)

/**
 * XT-01: a browser extension's connection. The code opens /api/newtab (Todo and Notes) only; just its SHA-256 is stored.
 * Read before the user is known, so like sessions it has no row-level security.
 */
export const extensionTokens = pgTable(
  "extension_tokens",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text().notNull(),
    tokenHash: text().notNull().unique(),
    // XT-13: the user allowed today's events and habits too when connecting
    showsAgenda: boolean().notNull().default(false),
    lastUsedAt: ts(),
    createdAt: ts().notNull().defaultNow(),
  },
  (t) => [index("extension_tokens_user_idx").on(t.userId)],
)

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: ts(),
    refreshTokenExpiresAt: ts(),
    scope: text(),
    password: text(),
    ...timestamps,
  },
  (t) => [
    // one Google account = one Lifo user (`sub` claim)
    uniqueIndex("accounts_provider_account_uq").on(t.providerId, t.accountId),
    index("accounts_user_idx").on(t.userId),
  ],
)

export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: ts().notNull(),
    ...timestamps,
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
)

export const passkeys = pgTable(
  "passkeys",
  {
    id: id(),
    name: text(),
    publicKey: text().notNull(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull().unique(),
    counter: bigint({ mode: "number" }).notNull(),
    deviceType: text().notNull(),
    backedUp: boolean().notNull(),
    transports: text(),
    createdAt: ts().defaultNow(),
    aaguid: text(),
    // Lifo: a passkey is bound to the device/session that created it
    sessionId: uuid().references(() => sessions.id, { onDelete: "cascade" }),
    lastUsedAt: ts(),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
)
