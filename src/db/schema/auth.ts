// Tabel auth standar Better Auth (adapter Drizzle, usePlural) + kolom Lifo.
// Kolom tambahan tidak didaftarkan ke Better Auth, jadi tidak pernah dikirim ke client.
import { bigint, boolean, index, pgTable, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core"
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
  /** PIN terakhir diketik benar; biometrik ditolak bila > 7 hari */
  pinVerifiedAt: ts(),
  pinFailedCount: smallint().notNull().default(0),
  pinLockedUntil: ts(),
  /** "Lupa PIN" diminta; berlaku 10 menit untuk login Google berikutnya */
  pinResetRequestedAt: ts(),
  onboardedAt: ts(),
  deletedAt: ts(),
})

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
    // Lifo: kunci aplikasi
    unlockedAt: ts(),
    lastSeenAt: ts(),
    unlockChallenge: text(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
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
    // satu akun Google = satu pengguna Lifo (klaim `sub`)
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
    // Lifo: passkey terikat ke perangkat/sesi tempat dibuat
    sessionId: uuid().references(() => sessions.id, { onDelete: "cascade" }),
    lastUsedAt: ts(),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
)
