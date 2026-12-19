import { Suspense } from "react"
import { Avatar } from "@/components/avatar"
import { AssistantFab } from "@/components/shell/assistant-fab"
import { BottomNav } from "@/components/shell/bottom-nav"
import { CommandPalette } from "@/components/shell/command-palette"
import { LockGuard } from "@/components/shell/lock-guard"
import { OfflineSync } from "@/components/shell/offline-sync"
import { QuickAdd } from "@/components/shell/quick-add"
import { Sidebar } from "@/components/shell/sidebar"
import { ThemeSync } from "@/components/shell/theme-sync"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

/** No user data renders before the session is unlocked (PIN/biometrics). */
async function Gate({ children }: { children: React.ReactNode }) {
  const { userId } = await requireUnlocked()
  const settings = await getSettings(userId)
  return (
    <>
      {children}
      <LockGuard />
      <OfflineSync />
      <CommandPalette />
      <AssistantFab enabled={settings.aiEnabled} />
      <ThemeSync theme={settings.theme} timezone={settings.timezone} />
    </>
  )
}

async function SidebarProfile() {
  const { user } = await requireUnlocked()
  return (
    <>
      <Avatar name={user.name} image={user.image} size={32} />
      <span className="truncate max-lg:sr-only">{user.nickname ?? user.name}</span>
    </>
  )
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-[1440px] gap-6 p-4 md:p-6">
      <Sidebar
        profile={
          <Suspense fallback={null}>
            <SidebarProfile />
          </Suspense>
        }
      />
      <main className="flex min-w-0 flex-1 flex-col gap-4 pb-40 md:gap-6 md:pb-20">
        <Suspense fallback={<p className="sr-only">Loading…</p>}>
          <Gate>{children}</Gate>
        </Suspense>
      </main>
      <BottomNav />
      <QuickAdd variant="corner" />
    </div>
  )
}
