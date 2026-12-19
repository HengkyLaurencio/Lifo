"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useState } from "react"
import { timeIn, todayIn } from "@/lib/dates"
import { ARC_END, ARC_START, type ArcLabel, arcPoint, type DayEvent, layoutDay } from "@/lib/day-arc"
import { moodAt } from "@/lib/mood"
import { cn } from "@/lib/utils"

const minutesIn = (tz: string, now: Date) => {
  const [h, m] = timeIn(tz, now).split(":").map(Number)
  return h * 60 + m
}

/** Minutes since midnight: the server's value first (so hydration matches), then the device clock in the account's time zone. */
function useNow(initial: number, today: string, tz: string) {
  const [now, setNow] = useState(initial)
  const router = useRouter()
  useEffect(() => {
    const tick = () => {
      const d = new Date()
      setNow(minutesIn(tz, d))
      if (todayIn(tz, d) !== today) router.refresh() // past midnight, or a page kept from yesterday
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 30_000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      clearTimeout(first)
      clearInterval(id)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [tz, today, router])
  return now
}

type Shape = { events: DayEvent[]; now: number; href: string }

/** The sun's path: solid = already behind you, dotted = still ahead; today's events are dots on it (TY-18). */
export function TodayScene({ events, now: initial, today, timezone }: { events: DayEvent[]; now: number; today: string; timezone: string }) {
  const shape = { events, now: useNow(initial, today, timezone), href: `/agenda?date=${today}` }
  return (
    <>
      <Arc {...shape} phone />
      <Arc {...shape} />
    </>
  )
}

// phones have room for three labels side by side: left, middle, right
const slot = (x: number) => (x < 0.3 ? 0 : x > 0.7 ? 2 : 1)

const pct = (n: number) => `${Math.round(n * 1e4) / 100}%`

function Arc({ events, now, href, phone }: Shape & { phone?: boolean }) {
  const mood = moodAt(Math.floor(now / 60))
  const night = mood === "night"
  const sun = arcPoint(now)
  const { dots, labels } = layoutDay(events, now, { max: 3, clash: (a, b) => (phone ? slot(a) === slot(b) : Math.abs(a - b) < 0.2), past: !night })
  // at night the moon has its own place in the sky, off the path
  const disc = night ? (phone ? { left: "76%", top: "-21.5%" } : { left: "78%", top: "7%" }) : { left: pct(sun.x), top: pct(1 - sun.y) }
  const size = phone ? 46 : night ? 76 : 92
  const box = cn("absolute left-1/2 w-(--arc-w) -translate-x-1/2", phone ? "top-[152px] h-[186px] [--arc-w:calc(100vw-36px)]" : "top-[128px] h-[312px] [--arc-w:min(72vw,1040px)]")
  return (
    <div className={phone ? "contents md:hidden" : "hidden md:contents"}>
      {/* behind the ridges, so the sun sets */}
      <div aria-hidden="true" data-testid={phone ? undefined : "sun-path"} className="pointer-events-none absolute inset-x-0 top-0 -z-20 h-[470px] overflow-hidden md:h-[620px]">
        <div className={box}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" fill="none" stroke="var(--arc)" strokeLinecap="round">
            <path d="M0 100A50 100 0 0 1 100 100" vectorEffect="non-scaling-stroke" strokeOpacity={night ? 0.5 : 0.75} strokeDasharray={night ? undefined : "1 6"} strokeWidth={night ? 1 : 1.25} />
            {!night && now > ARC_START && now < ARC_END && (
              <path d={`M0 100A50 100 0 0 1 ${sun.x * 100} ${100 - sun.y * 100}`} vectorEffect="non-scaling-stroke" strokeWidth="1.5" />
            )}
          </svg>
          <span
            className={cn(
              "absolute -translate-1/2 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--sun-glow)_85%,transparent),color-mix(in_srgb,var(--sun-glow)_28%,transparent)_45%,transparent)]",
              phone ? "size-[253px]" : "size-[506px]",
              night && (phone ? "size-[193px] opacity-55" : "size-[320px] opacity-55"),
            )}
            style={disc}
          />
          {dots.map((d, i) => (
            <span
              key={i}
              className={cn("absolute -translate-1/2 rounded-full", mood === "day" ? "size-2.5 border-[1.5px] border-(--sky-ink) bg-white md:size-3" : "size-[7px] bg-(--arc) md:size-[9px]")}
              style={{ left: pct(d.x), top: pct(1 - d.y) }}
            />
          ))}
          <span className="absolute -translate-1/2 rounded-full bg-(--sun)" style={{ ...disc, width: size, height: size }} />
        </div>
      </div>
      <div className={cn(box, "pointer-events-none z-[1]")}>
        {labels.map((l) => (
          <Label key={l.id} l={l} others={labels.filter((o) => o !== l).map((o) => o.x)} href={href} sun={night ? null : sun} phone={phone} />
        ))}
      </div>
    </div>
  )
}

/** Labels hang outside the arc so they never reach the greeting under it, and step aside for the sun. */
function Label({ l, others, href, sun, phone }: { l: ArcLabel; others: number[]; href: string; sun: { x: number; y: number } | null; phone?: boolean }) {
  const near = !!sun && Math.abs(sun.x - l.x) < (phone ? 0.12 : l.x > 0.4 && l.x < 0.6 ? 0.13 : 0.1)
  const a = near ? sun! : l
  const top = pct(1 - a.y)
  const r = near ? (phone ? 30 : 58) : phone ? 9 : 8
  let style: React.CSSProperties
  let align = "text-center"
  if (phone) {
    const edge = l.x < 0.18 || l.x > 0.82
    // beside the greeting there is no room: under it instead, unless a short title fits above the sun
    const low = edge && !(near && l.title.length <= 12)
    align = ["text-left", "text-center", "text-right"][slot(l.x)]
    const mid = Math.min(Math.max(a.x, 0.42), 0.58)
    style = {
      maxWidth: align === "text-center" ? `min(116px, calc(var(--arc-w) * ${(2 * Math.min(mid, 1 - mid)).toFixed(3)} - 206px))` : edge ? 84 : 108,
      ...(low ? { top: 148 } : { bottom: `calc(${pct(a.y)} + ${r}px)` }),
      ...(align === "text-left" ? { left: -6 } : align === "text-right" ? { right: -6 } : { left: pct(mid), transform: "translateX(-50%)" }),
    }
  } else if (near && (l.x < 0.2 || l.x > 0.8)) {
    style = { left: pct(a.x), transform: "translateX(-50%)", bottom: `calc(${pct(a.y)} + ${r}px)`, maxWidth: 170 }
  } else if (l.x > 0.4 && l.x < 0.6 && !near) {
    style = { left: pct(l.x), transform: "translateX(-50%)", top: `calc(${top} + 14px)`, maxWidth: "min(170px, 17vw)" }
  } else {
    // beside the sun: on the free side, and no wider than the room up to the next label
    const left = near ? !others.some((x) => x < l.x && l.x - x < 0.35) : l.x <= 0.5
    const next = Math.min(1, ...others.filter((x) => x < l.x === left).map((x) => Math.abs(x - a.x)))
    align = left ? "text-right" : "text-left"
    const room = `calc((100vw - var(--arc-w)) / 2 + var(--arc-w) * ${(left ? a.x : 1 - a.x).toFixed(4)} - 24px)`
    const vertical = near ? { top: `calc(${top} - 46px)` } : { bottom: `calc(${pct(a.y)} + ${r}px)` }
    const side = near ? r + 4 : 4
    style = { ...vertical, maxWidth: `min(170px, ${room}${near ? `, calc(var(--arc-w) * ${next.toFixed(3)} - ${r + 16}px)` : ""})`, ...(left ? { right: `calc(${pct(1 - a.x)} + ${side}px)` } : { left: `calc(${pct(a.x)} + ${side}px)` }) }
  }
  return (
    <Link
      href={href}
      data-arc-label
      style={style}
      className={cn("pointer-events-auto absolute w-max text-sm leading-[1.35] text-(--sky-ink) after:absolute after:-inset-1 hover:underline md:text-[15px]", align, phone && others.length > 0 && slot(l.x) === 1 && "max-[359px]:hidden")}
    >
      <span className={cn("flex gap-1", align === "text-right" ? "justify-end" : align === "text-center" && "justify-center", l.past ? "font-normal" : "font-semibold")}>
        <span className="truncate">{l.title}</span>
        {l.more > 0 && <span className="flex-none">+{l.more}</span>}
      </span>
      <span className="block truncate">{l.when}</span>
    </Link>
  )
}
