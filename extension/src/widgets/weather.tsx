import { CloudDrizzleIcon, CloudFogIcon, CloudIcon, CloudLightningIcon, CloudRainIcon, CloudSunIcon, SnowflakeIcon, SunIcon } from "lucide-react"
import { useEffect, useState } from "react"
import type { WidgetOf } from "../settings"
import { get, set, useStore } from "../store"
import { fetchWeather, isStale, type Sky, skyOf, weatherKey } from "../weather"

const ICONS: Record<Sky, typeof SunIcon> = {
  clear: SunIcon,
  partly: CloudSunIcon,
  cloudy: CloudIcon,
  fog: CloudFogIcon,
  drizzle: CloudDrizzleIcon,
  rain: CloudRainIcon,
  snow: SnowflakeIcon,
  storm: CloudLightningIcon,
}
const SIZE = { s: "text-2xl", m: "text-4xl", l: "text-6xl" }

/** Only the places still on the page keep their weather. */
const used = () => new Set(get().settings.widgets.flatMap((x) => (x.type === "weather" && x.place ? [weatherKey(x.place, x.unit)] : [])))

export function WeatherWidget({ w }: { w: WidgetOf<"weather"> }) {
  const { place, unit } = w
  const data = useStore().weather[place ? weatherKey(place, unit) : ""]
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!place) return
    const key = weatherKey(place, unit)
    // on open and on return only, like the sync with Lifo
    const load = async () => {
      if (document.visibilityState !== "visible" || !isStale(get().weather[key], Date.now())) return
      try {
        const fresh = await fetchWeather(place, unit)
        const kept = Object.entries(get().weather).filter(([k]) => used().has(k))
        void set({ weather: { ...Object.fromEntries(kept), [key]: fresh } })
        setFailed(false)
      } catch {
        setFailed(true)
      }
    }
    void load()
    document.addEventListener("visibilitychange", load)
    return () => document.removeEventListener("visibilitychange", load)
  }, [place, unit])

  if (!place) return <p className="text-sm">Choose a city for the weather in settings.</p>
  if (!data) return <p className="text-sm">{failed ? "The weather isn't available right now." : "Loading the weather…"}</p>
  const { sky, label } = skyOf(data.code)
  const Icon = ICONS[sky]
  return (
    <section aria-label={`Weather in ${place.name}`}>
      <p className={`inline-flex items-center gap-3 font-light tabular-nums ${SIZE[w.size]}`}>
        <Icon className="size-[1em]" strokeWidth={1.25} aria-hidden="true" />
        {data.now}°
      </p>
      <p className="text-sm">
        {label}, {place.name.split(",")[0]}
      </p>
      <ul className="mt-1 inline-flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {data.days.map((d) => {
          const day = skyOf(d.code)
          const DayIcon = ICONS[day.sky]
          return (
            <li key={d.date} className="flex items-center gap-1.5 tabular-nums">
              {new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" }).format(new Date(d.date))}
              <DayIcon className="size-4" role="img" aria-label={day.label} />
              {d.max}°/{d.min}°
            </li>
          )
        })}
      </ul>
    </section>
  )
}
