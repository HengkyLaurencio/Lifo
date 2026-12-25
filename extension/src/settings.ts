import { z } from "zod"

export const POSITIONS = ["top-left", "top-center", "top-right", "middle-left", "middle-center", "middle-right", "bottom-left", "bottom-center", "bottom-right"] as const
export type Position = (typeof POSITIONS)[number]

/** http(s) only: a javascript: or file: address must never become a link. */
export const webUrl = z
  .string()
  .trim()
  .transform((s) => (/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[^/]+:\d/.test(s) ? s : `https://${s}`))
  .pipe(z.url({ protocol: /^https?$/, error: "Enter a web address" }))
export const searchUrl = webUrl.refine((s) => s.includes("%s"), "Put %s where the search text goes")

export const ENGINES = {
  google: { label: "Google", url: "https://www.google.com/search?q=%s" },
  duckduckgo: { label: "DuckDuckGo", url: "https://duckduckgo.com/?q=%s" },
  bing: { label: "Bing", url: "https://www.bing.com/search?q=%s" },
  brave: { label: "Brave Search", url: "https://search.brave.com/search?q=%s" },
  custom: { label: "Custom", url: "" },
} as const
type Engine = keyof typeof ENGINES
export const searchHref = (w: { engine: Engine; custom: string }, text: string) => {
  const url = w.engine === "custom" ? w.custom || ENGINES.google.url : ENGINES[w.engine].url
  return url.replaceAll("%s", () => encodeURIComponent(text)) // a function: "$&" in the text stays as typed
}

export const MAX_WIDGETS = 40
const base = { id: z.string().min(1), at: z.enum(POSITIONS), size: z.enum(["s", "m", "l"]) }
const widget = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("clock"), hour12: z.boolean(), seconds: z.boolean(), date: z.boolean() }),
  z.object({ ...base, type: z.literal("greeting"), name: z.string().max(40) }),
  z.object({ ...base, type: z.literal("todo"), done: z.boolean() }),
  z.object({ ...base, type: z.literal("note"), noteId: z.uuid().nullable() }),
  z.object({ ...base, type: z.literal("search"), engine: z.enum(Object.keys(ENGINES) as [Engine, ...Engine[]]), custom: z.union([z.literal(""), searchUrl]) }),
  z.object({ ...base, type: z.literal("links"), links: z.array(z.object({ name: z.string().max(40), url: webUrl })).max(30) }),
  z.object({
    ...base,
    type: z.literal("weather"),
    place: z.object({ name: z.string(), lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable(),
    unit: z.enum(["celsius", "fahrenheit"]),
  }),
  z.object({ ...base, type: z.literal("agenda") }),
  z.object({ ...base, type: z.literal("habits") }),
  z.object({ ...base, type: z.literal("quote") }),
  z.object({ ...base, type: z.literal("message"), text: z.string().max(500) }),
])
export type Widget = z.infer<typeof widget>
export type WidgetType = Widget["type"]
export type WidgetOf<T extends WidgetType> = Extract<Widget, { type: T }>
const settings = z.object({ app: z.literal("lifo-new-tab"), version: z.literal(1), widgets: z.array(widget).max(MAX_WIDGETS) })
export type Settings = z.infer<typeof settings>

/** The API takes 10 notes at a time. */
export const MAX_NOTES = 10
export const LABELS: Record<WidgetType, string> = {
  clock: "Clock",
  greeting: "Greeting",
  todo: "Todo",
  note: "Note",
  agenda: "Agenda",
  habits: "Habits",
  search: "Search",
  links: "Quick links",
  weather: "Weather",
  quote: "Quote",
  message: "Message",
}

const make = (w: Widget) => w
export function newWidget(type: WidgetType, id: string = crypto.randomUUID()): Widget {
  const b = { id, at: "middle-center" as const, size: "m" as const }
  switch (type) {
    case "clock":
      return make({ ...b, type, hour12: false, seconds: false, date: true })
    case "greeting":
      return make({ ...b, type, name: "" })
    case "todo":
      return make({ ...b, type, at: "bottom-left", done: true })
    case "note":
      return make({ ...b, type, at: "bottom-right", noteId: null })
    case "search":
      return make({ ...b, type, engine: "google", custom: "" })
    case "links":
      return make({ ...b, type, links: [] })
    case "weather":
      return make({ ...b, type, at: "top-left", place: null, unit: "celsius" })
    case "agenda":
    case "habits":
    case "quote":
      return make({ ...b, type, at: "bottom-center" })
    case "message":
      return make({ ...b, type, text: "" })
  }
}

export const defaults = (): Settings => ({
  app: "lifo-new-tab",
  version: 1,
  widgets: (["clock", "greeting", "search", "todo", "note"] as const).map((t) => (t === "clock" ? { ...newWidget(t, t), size: "l" as const } : newWidget(t, t))),
})

/** Stored settings: one widget this version can't read is left out, the rest stays. */
export function readSettings(raw: unknown): Settings {
  const list = (raw as { widgets?: unknown } | undefined)?.widgets
  if (!Array.isArray(list)) return defaults()
  return { ...defaults(), widgets: list.flatMap((w) => widget.safeParse(w).data ?? []) }
}

/** An imported file must be right as a whole, or nothing changes. */
export function parseImport(text: string): Settings | null {
  try {
    const s = settings.parse(JSON.parse(text))
    return new Set(s.widgets.map((w) => w.id)).size === s.widgets.length && noteIdsOf(s, true).length <= MAX_NOTES ? s : null
  } catch {
    return null
  }
}

export const noteIdsOf = (s: Settings, all = false) => [...new Set(s.widgets.flatMap((w) => (w.type === "note" && w.noteId ? [w.noteId] : [])))].slice(0, all ? undefined : MAX_NOTES)

/** XT-13: events and habits are only asked for when a widget shows them. */
export const wantsAgenda = (s: Settings) => s.widgets.some((w) => w.type === "agenda" || w.type === "habits")

/** Photos need a Lifo session, so each one becomes a link to the note; the lines stay the same for the checklist. */
export const withoutPhotos = (body: string, href: string) =>
  body.replace(/^[ \t]*!\[[^\]\n]*\]\(\/api\/note-images\/[0-9a-f-]{36}\)[ \t]*$/gim, () => `[Photo in Lifo](${href})`)
