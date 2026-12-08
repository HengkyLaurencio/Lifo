import { desc, eq } from "drizzle-orm"
import type { Metadata } from "next"
import { db } from "@/db"
import { passkeys, sessions } from "@/db/schema"
import { Avatar } from "@/components/avatar"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { deviceLabel } from "@/lib/device"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { BiometricSwitch, ChangePin, DeviceList, NicknameForm, RegionalForm, SignOutButton, ThemeForm } from "./settings-forms"

export const metadata: Metadata = { title: "Settings · Lifo" }

export default async function SettingsPage() {
  const { user, userId, sessionId } = await requireUnlocked()
  const settings = await getSettings(userId)
  const devices = await db
    .select({ id: sessions.id, userAgent: sessions.userAgent, lastSeenAt: sessions.lastSeenAt, createdAt: sessions.createdAt, passkeyId: passkeys.id })
    .from(sessions)
    .leftJoin(passkeys, eq(passkeys.sessionId, sessions.id))
    .where(eq(sessions.userId, userId))
    .orderBy(desc(sessions.lastSeenAt))

  return (
    <>
      <PageHeader eyebrow="Account">
        <PageTitle>Settings</PageTitle>
      </PageHeader>
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Profile">
          <div className="flex items-center gap-3">
            <Avatar name={user.name} image={user.image} size={56} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{user.name}</p>
              <p className="truncate text-sm text-ink-muted">{user.email}</p>
            </div>
          </div>
          <NicknameForm nickname={user.nickname ?? ""} />
        </Card>
        <Card title="Appearance">
          <ThemeForm />
        </Card>
        <Card title="Regional">
          <RegionalForm timezone={settings.timezone} weekStart={settings.weekStart} zones={Intl.supportedValuesOf("timeZone")} />
        </Card>
        <Card title="Security">
          <ChangePin />
          <BiometricSwitch enabled={devices.some((d) => d.id === sessionId && d.passkeyId)} />
        </Card>
        <Card title="Devices & sessions" className="lg:col-span-2">
          <DeviceList
            devices={devices.map((d) => ({
              id: d.id,
              label: deviceLabel(d.userAgent),
              current: d.id === sessionId,
              biometric: !!d.passkeyId,
              lastSeen: (d.lastSeenAt ?? d.createdAt).toISOString(),
            }))}
            timezone={settings.timezone}
          />
          <SignOutButton />
        </Card>
      </div>
    </>
  )
}

function Card({ title, className, children }: { title: string; className?: string; children: React.ReactNode }) {
  return (
    <section className={`flex flex-col gap-4 rounded-lg bg-surface p-5 shadow-card ${className ?? ""}`}>
      <h2 className="text-base leading-6 font-bold">{title}</h2>
      {children}
    </section>
  )
}
