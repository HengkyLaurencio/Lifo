import { KeyRoundIcon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { AssistantChat } from "@/components/assistant-chat"
import { EmptyState } from "@/components/empty-state"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { buttonVariants } from "@/components/ui/button"
import { aiStatus } from "@/lib/ai/status"
import { todayIn } from "@/lib/dates"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Assistant · Lifo" }

/** AI-01 */
export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  const { userId } = await requireUnlocked()
  const s = await getSettings(userId)
  const status = await aiStatus(userId, todayIn(s.timezone))
  const q = (await searchParams).q
  const ready = s.aiEnabled && status.last4
  return (
    <>
      <PageHeader eyebrow="Lifo">
        <PageTitle>Assistant</PageTitle>
      </PageHeader>
      <section aria-label="Chat" className="flex min-h-[calc(100dvh-220px)] flex-col rounded-lg bg-surface p-4 shadow-card">
        {ready ? (
          <AssistantChat initial={typeof q === "string" ? q.slice(0, 500) : ""} />
        ) : (
          <EmptyState
            icon={KeyRoundIcon}
            title={status.last4 ? "The Assistant is off" : "Add your Gemini API key"}
            text="The Assistant uses your own Gemini API key. Turn it on in Settings to chat with your tasks, calendar and money."
            action={
              <Link href="/settings#assistant" className={buttonVariants({ variant: "soft" })}>
                Open Settings
              </Link>
            }
          />
        )}
      </section>
    </>
  )
}
