import { Suspense } from "react"
import { Avatar } from "@/components/avatar"
import { BottomNav } from "@/components/shell/bottom-nav"
import { LockGuard } from "@/components/shell/lock-guard"
import { QuickAdd } from "@/components/shell/quick-add"
import { Sidebar } from "@/components/shell/sidebar"
import { ThemeSync } from "@/components/shell/theme-sync"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"

/** Tidak ada data pengguna yang dirender sebelum sesi terbuka (PIN/biometrik). */
async function Gate({ children }: { children: React.ReactNode }) {
  const { userId } = await requireUnlocked()
  const settings = await getSettings(userId)
  return (
    <>
      {children}
      <LockGuard />
      <ThemeSync theme={settings.theme} />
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
      <main className="flex min-w-0 flex-1 flex-col gap-4 pb-28 md:gap-6 md:pb-0">
        <Suspense fallback={<p className="sr-only">Memuat…</p>}>
          <Gate>{children}</Gate>
        </Suspense>
      </main>
      <BottomNav />
      <QuickAdd variant="corner" />
    </div>
  )
}
