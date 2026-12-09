import type { Metadata } from "next"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { withUser } from "@/db"
import { todayIn } from "@/lib/dates"
import { formOptions } from "@/lib/finance-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { ShareClient } from "./share-client"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Shared to Lifo" }

/** AC-21: what another app shared (kept by the service worker) becomes a note or a transaction with its receipt. */
export default async function SharePage() {
  const { userId } = await requireUnlocked()
  const { timezone } = await getSettings(userId)
  const options = await withUser(userId, (tx) => formOptions(tx))
  return (
    <>
      <PageHeader eyebrow="Share">
        <PageTitle>Shared to Lifo</PageTitle>
      </PageHeader>
      <ShareClient options={options} today={todayIn(timezone)} />
    </>
  )
}
