import { todayIn } from "@/lib/dates"
import { greeting, hourIn } from "@/lib/format"
import { quoteFor } from "../quotes"
import type { WidgetOf } from "../settings"
import { useStore } from "../store"
import { deviceZone, useNow } from "../use-now"

const CLOCK = { s: "text-5xl", m: "text-7xl", l: "text-7xl lg:text-9xl" }
const LINE = { s: "text-lg", m: "text-2xl", l: "text-4xl" }
const TEXT = { s: "text-sm", m: "text-base", l: "text-xl" }

export function Clock({ w }: { w: WidgetOf<"clock"> }) {
  const now = useNow(w.seconds ? "second" : "minute")
  const time = new Intl.DateTimeFormat("en-US", {
    hour: w.hour12 ? "numeric" : "2-digit",
    minute: "2-digit",
    second: w.seconds ? "2-digit" : undefined,
    hourCycle: w.hour12 ? "h12" : "h23",
  }).format(now)
  return (
    <div>
      <time dateTime={now.toISOString()} className={`block font-light tracking-[-0.03em] tabular-nums ${CLOCK[w.size]} leading-none!`}>
        {time}
      </time>
      {w.date && <p className={`mt-3 ${TEXT[w.size]}`}>{new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(now)}</p>}
    </div>
  )
}

export function Greeting({ w }: { w: WidgetOf<"greeting"> }) {
  const { snapshot } = useStore()
  const name = w.name || snapshot?.name
  const hello = greeting(hourIn(useNow("minute"), snapshot?.timezone ?? deviceZone()))
  return <p className={`font-light ${LINE[w.size]}`}>{name ? `${hello}, ${name}` : hello}</p>
}

export function Quote({ w }: { w: WidgetOf<"quote"> }) {
  const [text, from] = quoteFor(todayIn(deviceZone(), useNow("minute")))
  return (
    <figure className={`max-w-md ${TEXT[w.size]}`}>
      <blockquote>{text}</blockquote>
      <figcaption className="mt-1 text-sm">{from}</figcaption>
    </figure>
  )
}

export function Message({ w }: { w: WidgetOf<"message"> }) {
  return <p className={`max-w-xl font-light break-words whitespace-pre-line ${LINE[w.size]}`}>{w.text || "Write your message in settings."}</p>
}
