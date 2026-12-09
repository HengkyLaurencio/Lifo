import { eq } from "drizzle-orm"
import { db, withUser } from "@/db"
import {
  aiActions,
  budgets,
  calendars,
  categories,
  debts,
  eventExceptions,
  eventReminders,
  events,
  goals,
  labels,
  noteLabels,
  notes,
  notifications,
  payees,
  subscriptionCharges,
  subscriptions,
  taskLabels,
  taskLists,
  tasks,
  transactionSplits,
  transactionTemplates,
  transactions,
  usageEvents,
  users,
  userSettings,
  wallets,
} from "@/db/schema"
import { toCsv, zip } from "@/lib/export"
import { checkPin } from "@/lib/pin-check"
import { getAuthState } from "@/lib/session"

/** Every user-data table, by module. Auth secrets (PIN hash, sessions, OAuth tokens, passkeys, push keys) are left out. */
const TABLES = {
  todo: { task_lists: taskLists, tasks, labels, task_labels: taskLabels },
  agenda: { calendars, events, event_exceptions: eventExceptions, event_reminders: eventReminders },
  finance: {
    wallets,
    categories,
    payees,
    transactions,
    transaction_splits: transactionSplits,
    transaction_templates: transactionTemplates,
    budgets,
    goals,
    debts,
    subscriptions,
    subscription_charges: subscriptionCharges,
  },
  notes: { notes, note_labels: noteLabels },
  settings: { user_settings: userSettings, notifications, usage_events: usageEvents, ai_actions: aiActions },
}

/** AC-14: POST { pin } → lifo-export-YYYY-MM-DD.zip with data.json + one UTF-8 CSV per table, grouped by module. */
export async function POST(req: Request) {
  const a = await getAuthState()
  if (!a || a.state !== "unlocked") return Response.json({ error: "Unlock Lifo first" }, { status: 401 })
  const { pin } = (await req.json().catch(() => ({}))) as { pin?: unknown }
  const r = await checkPin(a.user.id, a.session.id, typeof pin === "string" ? pin : "")
  if (!r.ok) return Response.json(r, { status: 403 })

  const [profile] = await db
    .select({ id: users.id, name: users.name, email: users.email, nickname: users.nickname, createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, a.user.id))
  const data = await withUser(a.user.id, async (tx) => {
    const out: Record<string, Record<string, Record<string, unknown>[]>> = {}
    for (const [module, tables] of Object.entries(TABLES)) {
      out[module] = {}
      for (const [name, table] of Object.entries(tables)) {
        const rows = (await tx.select().from(table)) as Record<string, unknown>[]
        for (const row of rows) delete row.searchVector // derived search index, not data
        out[module][name] = rows
      }
    }
    return out
  })

  const now = new Date()
  const enc = new TextEncoder()
  const files = [
    { name: "data.json", data: enc.encode(JSON.stringify({ exportedAt: now.toISOString(), profile, ...data }, null, 2)) },
    ...Object.entries(data).flatMap(([module, tables]) =>
      Object.entries(tables).map(([name, rows]) => ({ name: `${module}/${name}.csv`, data: enc.encode(toCsv(rows)) })),
    ),
  ]
  const body = zip(files, now)
  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="lifo-export-${now.toISOString().slice(0, 10)}.zip"`,
      "Cache-Control": "no-store",
    },
  })
}
