import { ListChecksIcon } from "lucide-react"
import type { Metadata } from "next"
import { EmptyState } from "@/components/empty-state"
import { PageHeader } from "@/components/shell/page-header"
import { formatLongDate, greeting, hourIn } from "@/lib/format"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

export const metadata: Metadata = { title: "Today · Lifo" }

// The summary (stat tiles, goal, balance, agenda, due bills) is built in the Today phase.
export default async function TodayPage() {
  const { user, userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const now = new Date()
  const name = user.nickname ?? user.name.split(" ")[0]
  return (
    <>
      <PageHeader eyebrow={formatLongDate(now, timezone)}>
        <h1 className="mt-1 font-display text-[28px] leading-8 font-bold tracking-[-0.03em] md:text-[40px] md:leading-[44px]">
          {greeting(hourIn(now, timezone))},{" "}
          <span className="rounded-full bg-peach px-[.2em] text-on-peach [box-decoration-break:clone]">{name}</span>
        </h1>
      </PageHeader>
      <section className="rounded-lg bg-surface p-5 shadow-card">
        <EmptyState
          icon={ListChecksIcon}
          title="No tasks for today"
          text="Add one small task to keep moving. The daily summary arrives with the modules."
        />
      </section>
    </>
  )
}
