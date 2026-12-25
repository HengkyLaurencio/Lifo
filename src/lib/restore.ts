import "server-only"
import { and, eq, getTableColumns, isNull, sql } from "drizzle-orm"
import type { PgColumn, PgTable } from "drizzle-orm/pg-core"
import { RRule } from "rrule"
import { z } from "zod"
import type { Tx } from "@/db"
import { noteImages, notes, tasks, transactions, userSettings } from "@/db/schema"
import { LINK_KINDS, type LinkKind } from "@/db/schema/links"
import { EXPORT_TABLES } from "./export-tables"
import { rescheduleReminders } from "./reminders-db"
import { WEEKDAYS } from "./repeat"

// AC-29: puts the rows of an export back. The file is not trusted: `user_id` is never read from it, and every
// reference must point to a row this user owns, because foreign keys ignore row-level security.

/** Can be shown to the user. */
export class BackupError extends Error {}

type Row = Record<string, unknown>
type Refs = Record<string, string>
type Plan = {
  /** column → the table it points to. One that isn't the user's is cleared, or the row is skipped when it is `required`. */
  refs?: (r: Row) => Refs
  required?: (r: Row) => string[]
  /** What the database allows once per user: a row that matches an existing one stands for it. */
  key?: (r: Row) => string | null
  /** Part of another record: goes in only with it, so an item changed since the backup keeps its own parts. */
  goesIn?: (r: Row, isNew: (table: string, id: unknown) => boolean) => boolean
  /** Pages and the daily job would fail on it, or never finish. */
  works?: (r: Row) => boolean
  /** Set when every table is in: tasks point to each other and to events, events to tasks. */
  later?: string[]
  /** Never read from the file. */
  drop?: string[]
}

const lower = (v: unknown) => String(v).toLowerCase()
const time = (v: unknown) => (v as Date).getTime()

const zoneWorks = (tz: unknown) => {
  if (tz == null) return true
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: String(tz) })
    return true
  } catch {
    return false
  }
}
const ruleWorks = (rule: unknown) => {
  if (rule == null) return true
  // days or longer: "every second" would fill the memory of each page that shows it
  if (!/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;(INTERVAL|COUNT|WKST|BYDAY|BYMONTHDAY|BYYEARDAY|BYWEEKNO|BYMONTH|BYSETPOS)=[\w,+-]+)*$/.test(String(rule))) return false
  try {
    new RRule(RRule.parseString(String(rule)))
    return true
  } catch {
    return false
  }
}

const LINKED: Record<LinkKind, string> = { task: "tasks", event: "events", note: "notes", transaction: "transactions", subscription: "subscriptions", goal: "goals", debt: "debts", wallet: "wallets" }
const isTransfer = (type: unknown) => type === "transfer"

/** The order rows go in: what others point to comes first. */
export const PLAN: Record<string, Plan> = {
  wallets: {},
  categories: { key: (r) => `${r.kind}|${lower(r.name)}` },
  payees: { refs: () => ({ defaultCategoryId: "categories" }), key: (r) => lower(r.name) },
  goals: { refs: () => ({ walletId: "wallets" }) },
  debts: {},
  transactions: {
    refs: () => ({ walletId: "wallets", toWalletId: "wallets", categoryId: "categories", payeeId: "payees", goalId: "goals", debtId: "debts" }),
    required: (r) => ["walletId", isTransfer(r.type) ? "toWalletId" : "categoryId"],
    drop: ["receiptUrl"],
  },
  transaction_splits: {
    refs: () => ({ transactionId: "transactions", categoryId: "categories" }),
    required: () => ["transactionId", "categoryId"],
    goesIn: (r, isNew) => isNew("transactions", r.transactionId),
  },
  transaction_templates: { refs: () => ({ walletId: "wallets", toWalletId: "wallets", categoryId: "categories", payeeId: "payees" }) },
  budgets: { refs: () => ({ categoryId: "categories" }), required: () => ["categoryId"], key: (r) => `${r.categoryId}|${r.month}` },
  subscriptions: {
    refs: () => ({ walletId: "wallets", toWalletId: "wallets", categoryId: "categories" }),
    required: (r) => (isTransfer(r.kind) ? ["walletId", "toWalletId"] : ["categoryId"]),
    // the daily job adds a charge for every date since
    works: (r) => String(r.nextBillingDate) >= "2000-01-01",
  },
  subscription_charges: {
    refs: () => ({ subscriptionId: "subscriptions", transactionId: "transactions" }),
    required: () => ["subscriptionId"],
    key: (r) => `${r.subscriptionId}|${r.dueDate}`,
    // an unpaid charge is dropped when its bill moves to another date; it must not come back as overdue
    goesIn: (r, isNew) => r.status !== "pending" || isNew("subscriptions", r.subscriptionId),
  },
  labels: { key: (r) => lower(r.name) },
  task_lists: { key: (r) => (r.isInbox ? "inbox" : null) },
  tasks: { refs: () => ({ listId: "task_lists" }), required: () => ["listId"], later: ["parentTaskId", "eventId"] },
  task_labels: {
    refs: () => ({ taskId: "tasks", labelId: "labels" }),
    required: () => ["taskId", "labelId"],
    key: (r) => `${r.taskId}|${r.labelId}`,
    goesIn: (r, isNew) => isNew("tasks", r.taskId) || isNew("labels", r.labelId),
  },
  calendars: {
    key: (r) => (r.isDefault ? "default" : null),
    drop: ["googleSynced", "googleWritable", "syncToken", "syncedAt", "channelId", "channelResourceId", "channelExpiresAt"],
  },
  events: {
    refs: () => ({ calendarId: "calendars", taskId: "tasks" }),
    required: () => ["calendarId"],
    key: (r) => (r.externalId ? `${r.calendarId}|${r.externalId}` : null),
    works: (r) => ruleWorks(r.recurrenceRule) && zoneWorks(r.timeZone),
    drop: ["etag", "googleLink", "googleLocked"],
  },
  event_exceptions: {
    refs: () => ({ eventId: "events" }),
    required: () => ["eventId"],
    key: (r) => `${r.eventId}|${time(r.originalStart)}`,
    goesIn: (r, isNew) => isNew("events", r.eventId),
  },
  event_reminders: {
    refs: () => ({ eventId: "events" }),
    required: () => ["eventId"],
    key: (r) => `${r.eventId}|${r.minutesBefore}`,
    goesIn: (r, isNew) => isNew("events", r.eventId),
  },
  notes: { refs: () => ({ eventId: "events" }) },
  note_labels: {
    refs: () => ({ noteId: "notes", labelId: "labels" }),
    required: () => ["noteId", "labelId"],
    key: (r) => `${r.noteId}|${r.labelId}`,
    goesIn: (r, isNew) => isNew("notes", r.noteId) || isNew("labels", r.labelId),
  },
  habits: {},
  habit_checks: { refs: () => ({ habitId: "habits" }), required: () => ["habitId"], key: (r) => `${r.habitId}|${r.day}` },
  // CX-09: no foreign keys, so both ends are checked here
  links: {
    refs: (r) => ({ aId: LINKED[r.aKind as LinkKind], bId: LINKED[r.bKind as LinkKind] }),
    required: () => ["aId", "bId"],
    key: (r) => `${r.aKind}|${r.aId}|${r.bKind}|${r.bId}`,
  },
}

/** Every exported table that comes back; photos of notes come one by one, after the data. */
export const RESTORED = [...Object.keys(PLAN), "note_images"]
export const NOT_RESTORED: Record<string, string> = {
  user_settings: "the settings of this account stay as they are",
  notifications: "planned again from the restored items",
  usage_events: "counts what was done in the app, not data of the user",
  ai_actions: "Undo there would work on items as they were then",
}

const guid = z.guid().transform((s) => s.toLowerCase())
const instant = z.iso.datetime({ offset: true }).transform((s) => new Date(s))
const BY_TYPE: Record<string, z.ZodType> = {
  PgUUID: guid,
  // Postgres has no NUL in text
  PgText: z.string().refine((s) => !s.includes("\0")),
  PgBoolean: z.boolean(),
  PgInteger: z.int(),
  PgSmallInt: z.int(),
  PgBigInt53: z.int(),
  PgDateString: z.iso.date(),
  PgTime: z.iso.time(),
  PgTimestamp: instant,
}
const BY_NAME: Record<string, z.ZodType> = {
  days: z.array(z.enum(WEEKDAYS)),
  aKind: z.enum(LINK_KINDS),
  bKind: z.enum(LINK_KINDS),
  // only a remembered choice: an unknown one is asked again
  statementFormat: z
    .object({ date: z.string(), amount: z.string(), note: z.string(), type: z.string().nullable(), dateFormat: z.enum(["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY"]), positiveIsSpending: z.boolean() })
    .nullable()
    .catch(null),
}

/** What a row of an exported table looks like, from its columns. Checks on values (amount > 0) are the database's. */
function rowSchema(table: PgTable, drop: string[] = []) {
  const shape: Record<string, z.ZodType> = {}
  for (const [name, c] of Object.entries(getTableColumns(table) as Record<string, PgColumn>)) {
    if (name === "userId" || c.generated || drop.includes(name)) continue
    const type = BY_NAME[name] ?? BY_TYPE[c.columnType]
    if (!type) throw new Error(`Restore can't read ${c.columnType} (${name})`)
    // a column that is newer than the backup gets its default
    shape[name] = name === "id" ? type : !c.notNull ? type.nullish() : c.hasDefault ? type.optional() : type
  }
  return z.object(shape)
}

const TABLES = Object.fromEntries(Object.values(EXPORT_TABLES).flatMap((m) => Object.entries(m))) as Record<string, PgTable>
const SCHEMAS = Object.fromEntries(RESTORED.map((name) => [name, rowSchema(TABLES[name], name === "note_images" ? ["data"] : PLAN[name].drop)]))

const fileHead = z.object({ version: z.int().min(1).default(1), exportedAt: z.string(), todo: z.record(z.string(), z.unknown()), finance: z.record(z.string(), z.unknown()) })

/** data.json → the rows to restore, by table. Throws a BackupError before anything is written. */
export function readBackup(file: unknown) {
  const head = fileHead.safeParse(file)
  if (!head.success) throw new BackupError("This file isn't a Lifo export.")
  if (head.data.version > 1) throw new BackupError("This backup comes from a newer version of Lifo. Reload the page and try again.")
  const rows: Record<string, Row[]> = {}
  // photos are files of their own; the data only says whether there is one
  const withPhoto = new Set<string>()
  for (const [module, tables] of Object.entries(EXPORT_TABLES))
    for (const name of Object.keys(tables)) {
      if (name in NOT_RESTORED) continue
      const list = (file as Record<string, Record<string, unknown> | undefined>)[module]?.[name] ?? []
      const bad = new BackupError(`Part of this backup can't be read (${name.replaceAll("_", " ")}). Nothing was added.`)
      if (!Array.isArray(list)) throw bad
      rows[name] = []
      // one by one, so a file full of nonsense stops at its first row
      for (const raw of list) {
        const r = SCHEMAS[name].safeParse(raw)
        if (!r.success) throw bad
        rows[name].push(r.data)
        if (raw.receiptUrl || raw.data) withPhoto.add(`${name}/${r.data.id}`)
      }
    }
  return { rows, withPhoto }
}

export type Photo = { kind: "receipt"; id: string } | { kind: "note"; id: string; noteId: string; createdAt?: Date; updatedAt?: Date }
export type RestoreResult = {
  tables: Record<string, { added: number; here: number; skipped: number }>
  /** Google calendars and what is in them: connecting Google brings them back. */
  google: number
  /** Still to be sent, one request each. */
  photos: Photo[]
}

/** Postgres takes 65,535 parameters per query; the widest table has under 30 columns. */
const BATCH = 1000

/** Adds what is missing. Existing rows are never changed or deleted. Run inside withUser(); an error must roll it all back. */
export async function restoreBackup(tx: Tx, userId: string, file: unknown): Promise<RestoreResult> {
  const { rows, withPhoto } = readBackup(file)
  const result: RestoreResult = { tables: {}, google: 0, photos: [] }
  /** Per table: the ids this user really has, the new ones, and which existing row stands for one in the file. */
  const state: Record<string, { owned: Set<string>; added: Set<string>; to: Map<string, string> }> = {}
  const google = new Set<unknown>()
  const resolve = (table: string, id: unknown) => {
    const s = state[table]
    const real = s?.to.get(id as string) ?? (id as string)
    return s?.owned.has(real) ? real : null
  }
  const isNew = (table: string, id: unknown) => state[table].added.has(id as string)

  for (const [name, plan] of Object.entries(PLAN)) {
    const table = TABLES[name]
    const columns = getTableColumns(table) as Record<string, PgColumn>
    // row-level security: only this user's rows
    const existing = (await (plan.key ? tx.select().from(table) : tx.select({ id: columns.id }).from(table))) as Row[]
    const here = new Set(existing.map((r) => r.id as string))
    const byKey = new Map(existing.map((r) => [plan.key?.(r) ?? null, r.id as string]))
    const s = (state[name] = {
      // nothing is put in a calendar that Google fills
      owned: name === "calendars" ? new Set(existing.filter((r) => !r.googleId).map((r) => r.id as string)) : here,
      added: new Set<string>(),
      to: new Map<string, string>(),
    })
    const count = (result.tables[name] = { added: 0, here: 0, skipped: 0 })
    const insert: Row[] = []

    for (const r of rows[name]) {
      const id = r.id as string | undefined
      if (id && here.has(id)) {
        count.here++
        continue
      }
      if (r.googleId) {
        google.add(id)
        result.google++
        continue
      }
      const row: Row = { ...r, ...(columns.userId && { userId }) }
      for (const [col, target] of Object.entries(plan.refs?.(r) ?? {})) row[col] = resolve(target, r[col])
      for (const col of plan.later ?? []) row[col] = null
      // an event that once came from Google is no longer the one there
      if (row.externalSource === "google") row.externalSource = row.externalId = null
      const lost = plan.required?.(r).filter((c) => row[c] == null) ?? []
      if (lost.some((c) => google.has(r[c]))) {
        if (id) google.add(id)
        result.google++
        continue
      }
      if (lost.length || plan.works?.(r) === false) {
        count.skipped++
        continue
      }
      const key = plan.key?.(row) ?? null
      if (key !== null && byKey.has(key)) {
        if (id) s.to.set(id, byKey.get(key)!)
        count.here++
        continue
      }
      if (plan.goesIn?.(row, isNew) === false) {
        count.here++ // its item is here, as the user left it
        continue
      }
      if (key !== null) byKey.set(key, id!)
      insert.push(row)
    }

    for (let i = 0; i < insert.length; i += BATCH) {
      const batch = insert.slice(i, i + BATCH)
      // an id that belongs to someone else is not inserted, so it never gets into `owned` and nothing attaches to it
      const added = await tx
        .insert(table)
        .values(batch as never)
        .onConflictDoNothing()
        .returning(columns.id ? { id: columns.id } : { id: sql<null>`null` })
      count.added += added.length
      count.skipped += batch.length - added.length
      for (const a of added) if (a.id) s.added.add(a.id as string)
    }
    for (const id of s.added) s.owned.add(id)
  }

  const late = rows.tasks
    .filter((t) => isNew("tasks", t.id) && (t.parentTaskId || t.eventId))
    .map((t) => ({ id: t.id, parent: resolve("tasks", t.parentTaskId), event: resolve("events", t.eventId) }))
  if (late.length)
    await tx.execute(sql`update ${tasks} set parent_task_id = v.parent, event_id = v.event
      from jsonb_to_recordset(${JSON.stringify(late)}::jsonb) as v(id uuid, parent uuid, event uuid) where ${tasks}.id = v.id`)

  const noReceipt = await tx.select({ id: transactions.id }).from(transactions).where(isNull(transactions.receiptUrl))
  for (const { id } of noReceipt) if (withPhoto.has(`transactions/${id}`)) result.photos.push({ kind: "receipt", id })
  const images = new Set((await tx.select({ id: noteImages.id }).from(noteImages)).map((r) => r.id))
  const count = (result.tables.note_images = { added: 0, here: 0, skipped: 0 }) // added by the photo requests
  for (const r of rows.note_images) {
    if (images.has(r.id as string)) count.here++
    else if (!resolve("notes", r.noteId) || !withPhoto.has(`note_images/${r.id}`)) count.skipped++
    else result.photos.push({ kind: "note", ...r } as Photo)
  }

  if (Object.values(result.tables).some((c) => c.added)) {
    const [s] = await tx.select({ tz: userSettings.timezone }).from(userSettings)
    await rescheduleReminders(tx, s?.tz ?? "Asia/Jakarta")
  }
  return result
}

/** Like the photos of a transaction and a note when they are added by hand (FN-09, NT-11). */
export const photoInput = z.object({
  photo: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("receipt"), id: guid }),
    z.object({ kind: z.literal("note"), id: guid, noteId: guid, createdAt: instant.optional(), updatedAt: instant.optional() }),
  ]),
  dataUrl: z
    .string()
    .max(700_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/),
})

/** One photo, for a row of this user that has none yet. False: nothing to add it to. */
export async function restorePhoto(tx: Tx, userId: string, { photo, dataUrl }: z.output<typeof photoInput>) {
  if (photo.kind === "receipt") {
    const saved = await tx
      .update(transactions)
      .set({ receiptUrl: dataUrl, updatedAt: sql`${transactions.updatedAt}` })
      .where(and(eq(transactions.id, photo.id), isNull(transactions.receiptUrl)))
      .returning({ id: transactions.id })
    return saved.length > 0
  }
  const [note] = await tx.select({ id: notes.id }).from(notes).where(eq(notes.id, photo.noteId))
  if (!note) return false
  const { id, createdAt, updatedAt } = photo
  const saved = await tx.insert(noteImages).values({ id, userId, noteId: note.id, data: dataUrl, createdAt, updatedAt }).onConflictDoNothing().returning({ id: noteImages.id })
  return saved.length > 0
}
