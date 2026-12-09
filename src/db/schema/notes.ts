import { sql } from "drizzle-orm"
import { boolean, check, customType, index, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core"
import { deletedAt, id, ownerPolicy, parentPolicy, timestamps } from "./_common"
import { events } from "./agenda"
import { users } from "./auth"
import { labels } from "./todo"

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" })

export const notes = pgTable(
  "notes",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text(),
    body: text().notNull().default(""),
    isPinned: boolean().notNull().default(false),
    tone: text().$type<"none" | "brand" | "peach">().notNull().default("none"),
    eventId: uuid().references(() => events.id, { onDelete: "set null" }),
    // 'simple': language-neutral config, since notes may be written in any language
    searchVector: tsvector().generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(title, '') || ' ' || body)`,
    ),
    deletedAt: deletedAt(),
    ...timestamps,
  },
  (t) => [
    check("notes_body_ck", sql`char_length(${t.body}) <= 100000`),
    check("notes_tone_ck", sql`${t.tone} in ('none', 'brand', 'peach')`),
    index("notes_search_idx").using("gin", t.searchVector),
    index("notes_user_idx").on(t.userId, t.isPinned, t.updatedAt).where(sql`${t.deletedAt} is null`),
    ownerPolicy("notes"),
  ],
)

export const noteLabels = pgTable(
  "note_labels",
  {
    noteId: uuid()
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    labelId: uuid()
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.labelId] }), parentPolicy("note_labels", "notes", "note_id")],
)

/** NT-11: photos inside a note, as data URLs (resized on the device), referenced from the body as ![](/api/note-images/{id}). */
// shortcut: images live in Postgres like receipts; move both to object storage if they grow large
export const noteImages = pgTable(
  "note_images",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    noteId: uuid()
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    data: text().notNull(),
    ...timestamps,
  },
  (t) => [check("note_images_size_ck", sql`char_length(${t.data}) <= 700000`), index("note_images_note_idx").on(t.noteId), ownerPolicy("note_images")],
)
