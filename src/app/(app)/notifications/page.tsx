import { desc } from "drizzle-orm"
import { BellIcon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { notifications } from "@/db/schema"
import { formatDateTime } from "@/lib/format"
import { notificationHref } from "@/lib/notify"
import { shown } from "@/lib/notify-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { MarkAllRead, NotificationRow } from "./notifications-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Notifications · Lifo" }

/** AC-09: the latest 100 notifications that are due; newest first. */
export default async function NotificationsPage() {
  const { userId } = await requireUnlocked()
  const { timezone, notifyPrefs } = await getSettings(userId)
  const rows = await withUser(userId, (tx) =>
    tx.select().from(notifications).where(shown(notifyPrefs)).orderBy(desc(notifications.scheduledFor)).limit(100),
  )
  const unread = rows.some((r) => !r.readAt)
  return (
    <>
      <PageHeader eyebrow="Account">
        <PageTitle>Notifications</PageTitle>
      </PageHeader>
      <section aria-label="Notifications" className="rounded-lg bg-surface px-5 pt-4 pb-1 shadow-card lg:max-w-2xl">
        {rows.length ? (
          <>
            {unread && (
              <div className="flex justify-end">
                <MarkAllRead />
              </div>
            )}
            <ul>
              {rows.map((n) => (
                <NotificationRow
                  key={n.id}
                  id={n.id}
                  type={n.type}
                  title={n.title}
                  body={n.body}
                  when={formatDateTime(n.scheduledFor, timezone)}
                  href={notificationHref(n.sourceType)}
                  unread={!n.readAt}
                />
              ))}
            </ul>
          </>
        ) : (
          <EmptyState icon={BellIcon} title="No notifications yet" text="Reminders for tasks, events and bills show up here." />
        )}
      </section>
    </>
  )
}
