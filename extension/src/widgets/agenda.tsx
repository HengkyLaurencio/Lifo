import { useEffect } from "react"
import { eventWhen } from "@/lib/day-arc"
import { daysBetween, timeIn, todayIn } from "@/lib/dates"
import type { NewTabEvent } from "@/lib/newtab"
import { cn } from "@/lib/utils"
import { applyQueue } from "../queue"
import type { WidgetOf } from "../settings"
import { useStore } from "../store"
import { setHabit, sync, useStatus } from "../sync"
import { useNow } from "../use-now"
import { WIDTH } from "./todo"

/** XT-13: Lifo's last answer about today, or the sentence to show instead. */
function useToday(what: "events" | "habits") {
  const { code, snapshot, queue } = useStore()
  const status = useStatus()
  const now = useNow("minute")
  const missing = !!code && snapshot?.agenda === undefined
  // a widget that was just added
  useEffect(() => {
    if (missing) void sync()
  }, [missing])
  if (!code) return `Connect Lifo in settings to see your ${what}.`
  if (!snapshot || snapshot.agenda === undefined) return status === "offline" ? `Your ${what} will show once Lifo can be reached.` : `Loading your ${what}…`
  if (!snapshot.agenda) return `This connection doesn't include your ${what}. In Lifo's settings, choose Connect new tab and allow events and habits. Then disconnect here and paste the new code.`
  // left open past midnight: a page asks Lifo nothing by itself
  if (todayIn(snapshot.timezone, now) !== snapshot.day) return `A new day has started. Refresh to see today's ${what}.`
  return { events: snapshot.agenda.events, habits: applyQueue(snapshot, queue).habits, day: snapshot.day, tz: snapshot.timezone, now }
}

const list = "-mx-1 max-h-[max(20vh,11rem)] overflow-y-auto px-1"
const row = "flex min-h-11 items-center gap-3 py-1"

function Section({ w, title, path, count, children }: { w: WidgetOf<"agenda" | "habits">; title: string; path: string; count: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={`w-full text-left ${WIDTH[w.size]}`}>
      <h2 className="flex min-h-11 items-center justify-between gap-3 font-semibold">
        <a href={`${__LIFO_URL__}${path}`} className="leading-[44px] hover:underline">
          {title}
        </a>
        <span className="text-sm font-normal">{count}</span>
      </h2>
      {children}
    </section>
  )
}

export function Agenda({ w }: { w: WidgetOf<"agenda"> }) {
  const d = useToday("events")
  if (typeof d === "string") return <p className="max-w-sm text-sm">{d}</p>
  const minutes = (at: Date) => {
    const [h, m] = timeIn(d.tz, at).split(":").map(Number)
    return daysBetween(d.day, todayIn(d.tz, at)) * 1440 + h * 60 + m
  }
  const now = minutes(d.now)
  const timed = (e: NewTabEvent) => ({ id: "", title: e.title, start: minutes(new Date(e.start)), end: minutes(new Date(e.end)) })
  // what is on now, what is next, the rest of the day; what lasts all day comes last
  const ahead = d.events
    .filter((e) => !e.allDay)
    .map(timed)
    .filter((e) => e.end > now || e.start >= now)
    .map((e) => ({ title: e.title, on: e.start <= now, when: eventWhen(e, now) }))
  const rows = [...ahead, ...d.events.filter((e) => e.allDay).map((e) => ({ title: e.title, on: false, when: "All day" }))]
  return (
    <Section w={w} title="Agenda" path="/agenda" count={ahead.length ? `${ahead.length} left` : d.events.length ? "Nothing left" : "No events today"}>
      {rows.length > 0 && (
        <ul className={list}>
          {rows.map((e, i) => (
            <li key={i} className={cn(row, e.on && "font-semibold")}>
              <span className="min-w-0 flex-1 break-words">{e.title}</span>
              <span className="flex-none text-sm">{e.when}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

export function Habits({ w }: { w: WidgetOf<"habits"> }) {
  const d = useToday("habits")
  if (typeof d === "string") return <p className="max-w-sm text-sm">{d}</p>
  const left = d.habits.filter((h) => !h.done).length
  return (
    <Section w={w} title="Habits" path="/habits" count={left ? `${left} left` : d.habits.length ? "All done" : "No habits today"}>
      {d.habits.length > 0 && (
        <ul className={list}>
          {d.habits.map((h) => (
            <li key={h.id}>
              <label className={`${row} cursor-pointer`}>
                <input type="checkbox" checked={h.done} onChange={(e) => setHabit(h.id, d.day, e.target.checked)} className="size-5 flex-none accent-action" />
                <span className={cn("min-w-0 flex-1 break-words", h.done && "line-through")}>{h.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
