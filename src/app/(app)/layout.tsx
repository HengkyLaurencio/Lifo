import Link from "next/link"
import { Suspense } from "react"
import { Avatar } from "@/components/avatar"
import { AssistantPanel } from "@/components/shell/assistant-panel"
import { BottomNav } from "@/components/shell/bottom-nav"
import { CommandPalette } from "@/components/shell/command-palette"
import { Landscape } from "@/components/shell/landscape"
import { LockGuard } from "@/components/shell/lock-guard"
import { OfflineSync } from "@/components/shell/offline-sync"
import { ThemeSync } from "@/components/shell/theme-sync"
import { TopNav } from "@/components/shell/top-nav"
import { UnreadSync } from "@/components/shell/unread-bell"
import { unreadCount } from "@/lib/notify-db"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

/** No user data renders before the session is unlocked (PIN/biometrics). */
async function Gate({ children }: { children: React.ReactNode }) {
  const { userId, sessionId } = await requireUnlocked()
  const settings = await getSettings(userId)
  return (
    <>
      {children}
      <LockGuard />
      <OfflineSync userId={userId} sessionId={sessionId} />
      <CommandPalette />
      <AssistantPanel enabled={settings.aiEnabled} />
      <ThemeSync theme={settings.theme} timezone={settings.timezone} />
    </>
  )
}

async function Profile() {
  const { user, userId } = await requireUnlocked()
  const unread = await unreadCount(userId)
  return (
    <>
      <Link href="/settings" aria-label="Account settings" className="press grid size-11 place-items-center rounded-full">
        <Avatar name={user.name} image={user.image} size={36} />
      </Link>
      <UnreadSync n={unread} />
    </>
  )
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    // isolate: Today's scenery sits behind everything with negative z-indexes, but stays above the page background
    <div className="relative isolate flex min-h-dvh flex-col">
      <Suspense fallback={null}>
        <Landscape />
      </Suspense>
      <TopNav
        profile={
          <Suspense fallback={<span className="size-11" />}>
            <Profile />
          </Suspense>
        }
      />
      <main className="mx-auto flex w-full max-w-[1440px] min-w-0 flex-1 flex-col px-4 pt-4 pb-36 md:px-8 md:pt-2 md:pb-14 lg:px-14">
        <Suspense fallback={<p className="sr-only">Loading…</p>}>
          <Gate>{children}</Gate>
        </Suspense>
      </main>
      <BottomNav />
    </div>
  )
}
