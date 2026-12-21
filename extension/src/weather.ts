import { z } from "zod"

export type Place = { name: string; lat: number; lon: number }
export type Weather = { at: number; now: number; code: number; days: { date: string; code: number; max: number; min: number }[] }

export const MAX_AGE = 30 * 60_000
export const isStale = (w: Weather | undefined, now: number) => !w || now - w.at > MAX_AGE || w.at > now
export const weatherKey = (p: Place, unit: string) => `${p.lat},${p.lon},${unit}`

const forecast = z.object({
  current: z.object({ temperature_2m: z.number(), weather_code: z.number() }),
  daily: z.object({ time: z.array(z.string()), weather_code: z.array(z.number()), temperature_2m_max: z.array(z.number()), temperature_2m_min: z.array(z.number()) }),
})

/** Open-Meteo's answer → what the widget shows: now and the next 3 days. */
export function parseWeather(raw: unknown, at: number): Weather {
  const { current, daily } = forecast.parse(raw)
  return {
    at,
    now: Math.round(current.temperature_2m),
    code: current.weather_code,
    days: daily.time.slice(1, 4).map((date, i) => ({
      date,
      code: daily.weather_code[i + 1],
      max: Math.round(daily.temperature_2m_max[i + 1]),
      min: Math.round(daily.temperature_2m_min[i + 1]),
    })),
  }
}

async function getJson(url: string) {
  const res = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json() as Promise<unknown>
}

export async function fetchWeather(p: Place, unit: "celsius" | "fahrenheit") {
  const q = new URLSearchParams({
    latitude: String(p.lat),
    longitude: String(p.lon),
    current: "temperature_2m,weather_code",
    daily: "weather_code,temperature_2m_max,temperature_2m_min",
    temperature_unit: unit,
    timezone: "auto",
    forecast_days: "4",
  })
  return parseWeather(await getJson(`https://api.open-meteo.com/v1/forecast?${q}`), Date.now())
}

const places = z.object({
  results: z.array(z.object({ name: z.string(), admin1: z.string().optional(), country: z.string().optional(), latitude: z.number(), longitude: z.number() })).optional(),
})

export async function findPlaces(name: string): Promise<Place[]> {
  const q = new URLSearchParams({ name, count: "6", language: "en", format: "json" })
  const { results = [] } = places.parse(await getJson(`https://geocoding-api.open-meteo.com/v1/search?${q}`))
  return results.map((r) => ({ name: [r.name, r.admin1, r.country].filter(Boolean).join(", "), lat: r.latitude, lon: r.longitude }))
}

export type Sky = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm"

/** WMO weather codes, grouped. */
export function skyOf(code: number): { sky: Sky; label: string } {
  if (code === 0) return { sky: "clear", label: "Clear" }
  if (code <= 2) return { sky: "partly", label: "Partly cloudy" }
  if (code === 45 || code === 48) return { sky: "fog", label: "Fog" }
  if (code >= 51 && code <= 57) return { sky: "drizzle", label: "Drizzle" }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { sky: "snow", label: "Snow" }
  if (code >= 95) return { sky: "storm", label: "Thunderstorm" }
  if (code >= 61 && code <= 82) return { sky: "rain", label: "Rain" }
  return { sky: "cloudy", label: "Cloudy" }
}
