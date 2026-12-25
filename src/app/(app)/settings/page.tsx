import { asc, desc, eq, isNull, sql } from "drizzle-orm"
import { Trash2Icon } from "lucide-react"
import type { Metadata } from "next"
import Link from "next/link"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { db, withUser } from "@/db"
import { extensionTokens, goals, googleConnections, labels, noteLabels, passkeys, sessions, taskLabels } from "@/db/schema"
import { Avatar } from "@/components/avatar"
import { PageHeader, PageTitle } from "@/components/shell/page-header"
import { deviceLabel } from "@/lib/device"
import { formatDateTime } from "@/lib/format"
import { requireUnlocked } from "@/lib/session"
import { getSettings } from "@/lib/settings"
import { DeleteAccount, ExportData, RestoreData } from "./data-settings"
import { GoogleSettings } from "./google-settings"
import { NewTabSettings } from "./new-tab-settings"
import { NotificationSettings } from "./notification-settings"
import { AssistantSettings } from "./assistant-settings"
import { hint } from "@/components/form"
import { aiStatus } from "@/lib/ai/status"
import { recentErrors } from "@/lib/error-log"
import { todayIn } from "@/lib/dates"
import { BiometricSwitch, ChangePin, DeviceList, LabelManager, NicknameForm, RegionalForm, SignOutButton, ThemeForm, TodayForm, UsageSwitch } from "./settings-forms"

// Every page reads the signed-in user's data on each request, so navigations wait on the server by design.
export const instant = false

export const metadata: Metadata = { title: "Settings · Lifo" }

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { user, userId, sessionId } = await requireUnlocked()
  const settings = await getSettings(userId)
  const devices = await db
    .select({ id: sessions.id, userAgent: sessions.userAgent, lastSeenAt: sessions.lastSeenAt, createdAt: sessions.createdAt, passkeyId: passkeys.id })
    .from(sessions)
    .leftJoin(passkeys, eq(passkeys.sessionId, sessions.id))
    .where(eq(sessions.userId, userId))
    .orderBy(desc(sessions.lastSeenAt))

  const connections = await db
    .select({ id: extensionTokens.id, name: extensionTokens.name, lastUsedAt: extensionTokens.lastUsedAt, showsAgenda: extensionTokens.showsAgenda, createdAt: extensionTokens.createdAt })
    .from(extensionTokens)
    .where(eq(extensionTokens.userId, userId))
    .orderBy(desc(extensionTokens.createdAt))

  const errors = await recentErrors()
  const ai = await aiStatus(userId, todayIn(settings.timezone))
  const [goalRows, labelRows, [google]] = await withUser(userId, async (tx) => [
    await tx.select({ id: goals.id, name: goals.name }).from(goals).where(isNull(goals.archivedAt)).orderBy(asc(goals.createdAt)),
    await tx
      .select({
        id: labels.id,
        name: labels.name,
        uses: sql<number>`(select count(*) from ${taskLabels} where ${taskLabels.labelId} = ${labels.id}) + (select count(*) from ${noteLabels} where ${noteLabels.labelId} = ${labels.id})`.mapWith(Number),
      })
      .from(labels)
      .orderBy(sql`lower(${labels.name})`),
    await tx.select({ email: googleConnections.email, status: googleConnections.status }).from(googleConnections),
  ] as const)
  const { google: googleResult } = await searchParams

  return (
    <>
      <PageHeader eyebrow="Account">
        <PageTitle>Settings</PageTitle>
      </PageHeader>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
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
          <ThemeForm theme={settings.theme} timezone={settings.timezone} />
        </Card>
        <Card title="Regional">
          <RegionalForm timezone={settings.timezone} weekStart={settings.weekStart} zones={Intl.supportedValuesOf("timeZone")} />
        </Card>
        <Card title="Today">
          <TodayForm
            prefs={{
              weeklyTaskTarget: settings.weeklyTaskTarget,
              hideBalance: settings.hideBalance,
              weeklyGoalKind: settings.weeklyGoalKind,
              weeklyGoalRefId: settings.weeklyGoalRefId,
            }}
            goals={goalRows}
          />
        </Card>
        <Card title="Labels">
          <LabelManager labels={labelRows} />
        </Card>
        <Card title="Notifications">
          <NotificationSettings
            initial={{
              task: settings.notifyPrefs.task,
              event: settings.notifyPrefs.event,
              subscription: settings.notifyPrefs.subscription,
              budget: settings.notifyPrefs.budget,
              summary: settings.notifyPrefs.summary,
              // added later: rows saved before then have no key, which means on
              credit_card: settings.notifyPrefs.credit_card ?? true,
              debt: settings.notifyPrefs.debt ?? true,
              habit: settings.notifyPrefs.habit ?? true,
              backup: settings.notifyPrefs.backup ?? true,
              quietStart: settings.quietStart.slice(0, 5),
              quietEnd: settings.quietEnd.slice(0, 5),
              summaryTime: settings.dailySummaryTime.slice(0, 5),
            }}
          />
        </Card>
        <Card title="Google Calendar" id="google">
          <GoogleSettings connection={google ?? null} result={typeof googleResult === "string" ? googleResult : undefined} />
        </Card>
        <Card title="Assistant" id="assistant">
          <AssistantSettings enabled={settings.aiEnabled} status={ai} timezone={settings.timezone} />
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
        <Card title="New tab extension" id="new-tab" className="lg:col-span-2">
          <NewTabSettings connections={connections.map((c) => ({ id: c.id, name: c.name, showsAgenda: c.showsAgenda, lastUsed: c.lastUsedAt && formatDateTime(c.lastUsedAt, settings.timezone) }))} />
        </Card>
        <Card title="Your data" id="data" className="lg:col-span-2">
          <Link href="/trash" className={cn(buttonVariants({ variant: "default" }), "self-start")}>
            <Trash2Icon /> Open Trash
          </Link>
          <UsageSwitch enabled={settings.usageEventsEnabled} />
          <ExportData />
          <RestoreData />
          <DeleteAccount />
        </Card>
        <Card title="App errors" className="lg:col-span-2">
          <p className={hint}>Problems on the server in the last 30 days, without what you wrote or whose it was.</p>
          {errors.length ? (
            <ul>
              {errors.map((e) => (
                <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-line py-2 last:border-0">
                  <span className="min-w-0 text-sm font-semibold break-words">
                    {[e.name, e.code].filter(Boolean).join(" ")} · {e.route}
                  </span>
                  <span className={hint}>
                    {e.count === 1 ? "once" : `${e.count} times`} on {formatDateTime(e.lastAt, settings.timezone)}
                    {e.digest && ` · ${e.digest}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm">No errors.</p>
          )}
        </Card>
      </div>
    </>
  )
}

function Card({ title, className, id, children }: { title: string; className?: string; id?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={`flex scroll-mt-4 flex-col gap-4 rounded-lg bg-surface p-5 shadow-card ${className ?? ""}`}>
      <h2 className="text-base leading-6 font-bold">{title}</h2>
      {children}
    </section>
  )
}
