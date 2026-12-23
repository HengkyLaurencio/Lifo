import { and, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm"
import { NotebookPenIcon, PinIcon, PlusIcon, SearchIcon, Trash2Icon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { withUser } from "@/db"
import { labels, noteLabels, notes } from "@/db/schema"
import { formatDue, timeIn, todayIn } from "@/lib/dates"
import { BODY_START, displayTitle, excerpt, HL_START, HL_STOP, plain, splitHighlights, toTsQuery } from "@/lib/notes"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { cn } from "@/lib/utils"
import { RestoreNoteButton } from "./notes-client"
import { SlidingPill } from "@/components/sliding-pill"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Notes · Lifo" }

/** NT-03/04/05/06 */
export default async function NotesPage({ searchParams }: PageProps<"/notes">) {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const sp = await searchParams
  const trash = sp.view === "trash"
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : ""
  const tsq = trash ? null : toTsQuery(q)
  const query = sql`to_tsquery('simple', ${tsq})`
  const today = todayIn(timezone)
  // one transaction: each extra one costs database round trips
  const { allLabels, label, rows, tags } = await withUser(userId, async (tx) => {
    const allLabels = await tx.select({ id: labels.id, name: labels.name }).from(labels).orderBy(sql`lower(${labels.name})`)
    const label = trash ? undefined : allLabels.find((l) => l.id === sp.label) // NT-07

    const rows = await tx
        .select({
          tone: notes.tone,
          id: notes.id,
          title: notes.title,
          body: sql<string>`left(${notes.body}, ${BODY_START})`,
          isPinned: notes.isPinned,
          updatedAt: notes.updatedAt,
          headline: tsq
            ? sql<string>`ts_headline('simple', coalesce(${notes.title}, '') || ' ' || ${notes.body}, ${query}, ${`StartSel=${HL_START}, StopSel=${HL_STOP}, MaxWords=30, MinWords=12`})`
            : sql<null>`null`,
        })
        .from(notes)
        .where(
          trash
            ? and(isNotNull(notes.deletedAt), gt(notes.deletedAt, sql`now() - interval '30 days'`))
            : and(
                isNull(notes.deletedAt),
                tsq ? sql`${notes.searchVector} @@ ${query}` : undefined,
                label ? inArray(notes.id, sql`(select ${noteLabels.noteId} from ${noteLabels} where ${noteLabels.labelId} = ${label.id})`) : undefined,
              ),
        )
        .orderBy(...(trash ? [desc(notes.deletedAt)] : [desc(notes.isPinned), desc(notes.updatedAt)]))
        .limit(200)

    const ids = rows.map((r) => r.id)
    const tags = ids.length
      ? await tx
          .select({ noteId: noteLabels.noteId, name: labels.name })
          .from(noteLabels)
          .innerJoin(labels, eq(labels.id, noteLabels.labelId))
          .where(inArray(noteLabels.noteId, ids))
      : []
    return { allLabels, label, rows, tags }
  })
  const edited = (d: Date) => formatDue(todayIn(timezone, d), timeIn(timezone, d), today)
  const card = (n: (typeof rows)[number]) => {
    const title = displayTitle(n.title, n.body)
    const body = (
      <>
        <h3 className="truncate text-[15px] leading-[22px] font-bold">{title}</h3>
        <p className="line-clamp-2 min-h-10 text-sm leading-5 text-ink-muted">
          {n.headline
            ? splitHighlights(plain(n.headline)).map((p, i) =>
                p.hit ? (
                  <mark key={i} className="rounded-[4px] bg-peach-soft px-0.5 text-peach-ink">
                    {p.text}
                  </mark>
                ) : (
                  p.text
                ),
              )
            : excerpt(n.title, n.body)}
        </p>
        <p className="mt-auto flex items-center justify-between gap-2 text-xs leading-4 font-medium text-ink-muted">
          <span className="truncate">
            {[edited(n.updatedAt), ...tags.filter((t) => t.noteId === n.id).map((t) => `#${t.name}`)].join(" · ")}
          </span>
          {n.isPinned && !trash && <PinIcon className="size-4" strokeWidth={1.75} aria-label="Pinned" />}
        </p>
      </>
    )
    // NT-10: teal or peach card
    const box = cn(
      "flex h-full flex-col gap-2 rounded-lg p-4 shadow-card",
      n.tone === "brand" ? "bg-brand-soft" : n.tone === "peach" ? "bg-peach-soft" : "bg-surface",
    )
    return (
      <li key={n.id}>
        {trash ? (
          <article className={box}>
            {body}
            <RestoreNoteButton id={n.id} />
          </article>
        ) : (
          <Link href={`/notes/${n.id}`} className={`${box} transition-colors duration-150 hover:bg-sunken`}>
            {body}
          </Link>
        )}
      </li>
    )
  }
  const grid = "grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(240px,1fr))]"
  const pinned = rows.filter((n) => n.isPinned && !trash)
  const others = rows.filter((n) => !n.isPinned || trash)
  const caption = "text-xs leading-4 font-semibold tracking-[.04em] text-ink-muted uppercase"

  return (
    <>
      <PageHeader eyebrow="Notes">
        <PageTitle>{trash ? "Trash" : q ? "Search" : "Notes"}</PageTitle>
      </PageHeader>
      <div className="flex flex-wrap items-center gap-2">
        {!trash && (
          <form action="/notes" role="search" className="relative min-w-0 basis-full sm:basis-0 sm:flex-1 sm:max-w-sm">
            <SearchIcon className="pointer-events-none absolute top-3 left-3.5 size-5 text-ink-muted" strokeWidth={1.75} aria-hidden="true" />
            <input
              type="search"
              enterKeyHint="search"
              name="q"
              defaultValue={q}
              aria-label="Search notes"
              placeholder="Search notes"
              className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-[42px] text-[15px] shadow-card placeholder:text-ink-muted focus:outline-2 focus:outline-offset-1 focus:outline-ring"
            />
          </form>
        )}
        <div className="ml-auto flex gap-2">
          <Link href={trash ? "/notes" : "/notes?view=trash"} className={buttonVariants({ variant: "ghost" })}>
            {trash ? "Back to notes" : (
              <>
                <Trash2Icon /> Trash
              </>
            )}
          </Link>
          {!trash && (
            <Link href="/notes/new" className={buttonVariants({ variant: "primary" })}>
              <PlusIcon /> Write note
            </Link>
          )}
        </div>
      </div>
      {trash && <p className="text-sm text-ink-muted">Deleted notes stay here for 30 days.</p>}
      {!trash && allLabels.length > 0 && (
        <nav aria-label="Filter by label" className="relative isolate flex flex-wrap gap-1.5">
          <SlidingPill className="rounded-full bg-brand-soft" />
          {[{ id: "", name: "All" }, ...allLabels].map((l) => (
            <Link
              key={l.id}
              href={l.id ? `/notes?label=${l.id}` : "/notes"}
              data-tab
              aria-current={(label?.id ?? "") === l.id ? "page" : undefined}
              className="inline-flex h-11 items-center rounded-full bg-surface px-4 text-sm font-semibold text-ink-muted shadow-card transition-[color,background-color] duration-300 aria-[current=page]:bg-transparent aria-[current=page]:text-brand-ink"
            >
              {l.id ? `#${l.name}` : l.name}
            </Link>
          ))}
        </nav>
      )}
      {rows.length === 0 ? (
        <div className="rounded-lg bg-surface shadow-card">
          <EmptyState
            icon={trash ? Trash2Icon : NotebookPenIcon}
            tone="peach"
            title={trash ? "Trash is empty" : q ? `Nothing found for “${q}”` : "No notes yet"}
            text={trash ? "Deleted notes show up here." : q ? "Try another word." : "Capture an idea before it slips away."}
          />
        </div>
      ) : (
        <>
          {pinned.length > 0 && (
            <section aria-label="Pinned" className="flex flex-col gap-2">
              <h2 className={caption}>Pinned</h2>
              <ul className={grid}>{pinned.map(card)}</ul>
            </section>
          )}
          {others.length > 0 && (
            <section aria-label={trash ? "Deleted notes" : "Notes"} className="flex flex-col gap-2">
              {pinned.length > 0 && <h2 className={caption}>Others</h2>}
              <ul className={grid}>{others.map(card)}</ul>
            </section>
          )}
        </>
      )}
    </>
  )
}
