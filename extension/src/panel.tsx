import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, PlusIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { fieldError, fieldLabel, hint, select } from "@/components/form"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Switch } from "@/components/ui/switch"
import { ENGINES, LABELS, MAX_WIDGETS, newWidget, parseImport, POSITIONS, searchUrl, webUrl, type Widget, type WidgetOf, type WidgetType } from "./settings"
import { editWidget, get, set, useStore } from "./store"
import { connect, disconnect, sync } from "./sync"
import { findPlaces, type Place } from "./weather"

const setWidgets = (widgets: Widget[]) => set({ settings: { ...get().settings, widgets } })
const heading = "text-base font-bold"

export function Panel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-8 overflow-y-auto p-5">
        <div>
          <SheetTitle className="text-xl font-bold">New tab settings</SheetTitle>
          <SheetDescription className={hint}>Kept in this browser.</SheetDescription>
        </div>
        <Lifo />
        <Widgets />
        <Backup />
      </SheetContent>
    </Sheet>
  )
}

function Lifo() {
  const { code } = useStore()
  const [value, setValue] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const run = async (job: () => Promise<void>) => {
    setPending(true)
    await job().finally(() => setPending(false))
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className={heading}>Lifo</h2>
      {code ? (
        <>
          <p>Connected. Your tasks and notes sync when you open or return to this page.</p>
          <Button className="self-start" disabled={pending} onClick={() => void run(disconnect)}>
            Disconnect
          </Button>
        </>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              const problem = await connect(value.trim())
              setError(problem)
              if (!problem) setValue("")
            })
          }}
        >
          <p>
            In{" "}
            <a href={`${__LIFO_URL__}/settings#new-tab`} target="_blank" rel="noreferrer" className="underline decoration-orange decoration-2 underline-offset-2">
              Lifo&apos;s settings
            </a>
            , choose Connect new tab, then paste the code here.
          </p>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Connection code</span>
            <Input type="password" autoComplete="off" required value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "code-error" : undefined} />
          </label>
          {error && (
            <p id="code-error" role="alert" className={fieldError}>
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" className="self-start" disabled={pending}>
            {pending ? "Connecting…" : "Connect"}
          </Button>
        </form>
      )}
    </section>
  )
}

function Widgets() {
  const { widgets } = useStore().settings
  const [type, setType] = useState<WidgetType>("weather")
  const move = (i: number, by: number) => {
    const next = [...widgets]
    next.splice(i + by, 0, ...next.splice(i, 1))
    void setWidgets(next)
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className={heading}>Widgets</h2>
      <ul className="flex flex-col">
        {widgets.map((w, i) => (
          <li key={w.id} className="border-b border-line">
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">
                {LABELS[w.type]}
                <span className="font-normal text-ink-muted">{placeName(w.at)}</span>
              </summary>
              <div className="flex flex-col gap-4 pt-1 pb-5">
                <div className="grid grid-cols-2 gap-3">
                  <Choice label="Position" value={w.at} options={POSITIONS.map((p) => [p, placeName(p)])} onChange={(at) => editWidget(w.id, { at })} />
                  <Choice label="Size" value={w.size} options={[["s", "Small"], ["m", "Medium"], ["l", "Large"]]} onChange={(size) => editWidget(w.id, { size })} />
                </div>
                <Options w={w} />
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" aria-label={`Move ${LABELS[w.type]} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUpIcon />
                  </Button>
                  <Button size="icon" variant="ghost" aria-label={`Move ${LABELS[w.type]} down`} disabled={i === widgets.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDownIcon />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="ml-auto"
                    aria-label={`Remove ${LABELS[w.type]}`}
                    onClick={() => {
                      void setWidgets(widgets.filter((x) => x.id !== w.id))
                      toast(`${LABELS[w.type]} removed`, { action: { label: "Undo", onClick: () => void setWidgets(get().settings.widgets.toSpliced(i, 0, w)) } })
                    }}
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ul>
      <div className="flex items-end gap-3">
        <div className="flex-1">
          <Choice label="Add a widget" value={type} options={Object.entries(LABELS) as [WidgetType, string][]} onChange={setType} />
        </div>
        <Button disabled={widgets.length >= MAX_WIDGETS} onClick={() => void setWidgets([...widgets, newWidget(type)])}>
          <PlusIcon /> Add
        </Button>
      </div>
    </section>
  )
}

const placeName = (at: string) => {
  const s = at.replace("-", " ")
  return s === "middle center" ? "Center" : s[0].toUpperCase() + s.slice(1)
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (v: T) => void }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={fieldLabel}>{label}</span>
      <select className={select} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, name]) => (
          <option key={v} value={v}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  )
}

function Options({ w }: { w: Widget }) {
  const edit = (change: object) => void editWidget(w.id, change)
  switch (w.type) {
    case "clock":
      return (
        <div>
          <Toggle label="12-hour clock" checked={w.hour12} onChange={(hour12) => edit({ hour12 })} />
          <Toggle label="Seconds" checked={w.seconds} onChange={(seconds) => edit({ seconds })} />
          <Toggle label="Date" checked={w.date} onChange={(date) => edit({ date })} />
        </div>
      )
    case "greeting":
      return (
        <label className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Name</span>
          <Input value={w.name} maxLength={40} placeholder="Your name in Lifo" onChange={(e) => edit({ name: e.target.value })} />
        </label>
      )
    case "todo":
      return <Toggle label="Show finished tasks" checked={w.done} onChange={(done) => edit({ done })} />
    case "note":
      return w.noteId ? (
        <Button className="self-start" onClick={() => edit({ noteId: null })}>
          Choose another note
        </Button>
      ) : (
        <p className={hint}>Choose the note on the page itself.</p>
      )
    case "search":
      return (
        <>
          <Choice label="Search engine" value={w.engine} options={Object.entries(ENGINES).map(([k, e]) => [k as keyof typeof ENGINES, e.label] as const)} onChange={(engine) => edit({ engine })} />
          {w.engine === "custom" && <UrlField label="Search address, with %s for the text" value={w.custom} schema={searchUrl} onSave={(custom) => edit({ custom })} />}
        </>
      )
    case "links":
      return <LinkOptions w={w} />
    case "weather":
      return (
        <>
          <City place={w.place} onPick={(place) => edit({ place })} />
          <Choice label="Unit" value={w.unit} options={[["celsius", "Celsius (°C)"], ["fahrenheit", "Fahrenheit (°F)"]]} onChange={(unit) => edit({ unit })} />
        </>
      )
    case "message":
      return (
        <label className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Text</span>
          <textarea value={w.text} maxLength={500} rows={3} onChange={(e) => edit({ text: e.target.value })} className={`${select} h-auto py-2.5`} />
        </label>
      )
    case "agenda":
    case "habits":
      return <p className={hint}>Shown when the connection was made with events and habits allowed.</p>
    case "quote":
      return <p className={hint}>A new proverb every day.</p>
  }
}

/** Saved when the field is left, and only when it is a web address. */
function UrlField({ label, value, schema, onSave }: { label: string; value: string; schema: typeof webUrl; onSave: (url: string) => void }) {
  const [text, setText] = useState(value)
  const [error, setError] = useState<string>()
  return (
    <label className="flex flex-col gap-1.5">
      <span className={fieldLabel}>{label}</span>
      <Input
        value={text}
        aria-invalid={!!error}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const v = schema.safeParse(text)
          setError(v.error?.issues[0].message)
          if (v.success) onSave(v.data)
        }}
      />
      {error && (
        <span role="alert" className={fieldError}>
          {error}
        </span>
      )}
    </label>
  )
}

function LinkOptions({ w }: { w: WidgetOf<"links"> }) {
  const [error, setError] = useState<string>()
  const save = (links: typeof w.links) => void editWidget(w.id, { links })
  return (
    <div className="flex flex-col gap-3">
      <ul>
        {w.links.map((l, i) => (
          <li key={i} className="flex min-h-11 items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{l.name || l.url}</span>
            <Button size="icon" variant="ghost" aria-label={`Remove ${l.name || l.url}`} onClick={() => save(w.links.filter((_, j) => j !== i))}>
              <Trash2Icon />
            </Button>
          </li>
        ))}
      </ul>
      {w.links.length < 30 && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const data = new FormData(form)
            const url = webUrl.safeParse(data.get("url"))
            setError(url.error?.issues[0].message)
            if (!url.success) return
            save([...w.links, { name: String(data.get("name")).trim(), url: url.data }])
            form.reset()
          }}
        >
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Address</span>
            <Input name="url" placeholder="github.com" autoComplete="off" aria-invalid={!!error} />
            {error && (
              <span role="alert" className={fieldError}>
                {error}
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Name (optional)</span>
            <Input name="name" maxLength={40} autoComplete="off" />
          </label>
          <Button type="submit" className="self-start">
            Add link
          </Button>
        </form>
      )}
    </div>
  )
}

function City({ place, onPick }: { place: Place | null; onPick: (p: Place) => void }) {
  const [found, setFound] = useState<Place[]>()
  const [error, setError] = useState<string>()
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        const name = String(new FormData(e.currentTarget).get("city")).trim()
        if (name.length < 2) return setError("Type at least 2 letters")
        findPlaces(name).then(
          (list) => (setFound(list), setError(list.length ? undefined : "No city found")),
          () => setError("The city search isn't available right now"),
        )
      }}
    >
      <label className="flex flex-col gap-1.5">
        <span className={fieldLabel}>City</span>
        <Input key={place?.name} name="city" defaultValue={place?.name.split(",")[0]} autoComplete="off" aria-invalid={!!error} />
      </label>
      <p className={hint}>Its coordinates are sent to Open-Meteo for the forecast.</p>
      {error && (
        <p role="alert" className={fieldError}>
          {error}
        </p>
      )}
      <Button type="submit" className="self-start">
        Find city
      </Button>
      {found?.map((p) => (
        <Button key={`${p.lat},${p.lon}`} variant="ghost" className="justify-start px-3 whitespace-normal" onClick={() => (onPick(p), setFound(undefined))}>
          {p.name}
        </Button>
      ))}
    </form>
  )
}

function Backup() {
  const file = useRef<HTMLInputElement>(null)
  const save = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(get().settings, null, 2)], { type: "application/json" }))
    const a = document.createElement("a")
    a.href = url
    a.download = "lifo-new-tab.json"
    a.click()
    URL.revokeObjectURL(url)
  }
  const load = async (f: File) => {
    const next = parseImport(await f.text())
    if (!next) return toast.error("This isn't a Lifo New Tab settings file. Nothing changed.")
    const old = get().settings
    await set({ settings: next })
    void sync(true)
    toast.success("Settings imported", { action: { label: "Undo", onClick: () => void set({ settings: old }) } })
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className={heading}>Move to another browser</h2>
      <p>The file holds the widgets and their settings. It never holds your connection code, tasks or note texts.</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={save}>
          <DownloadIcon /> Export
        </Button>
        <Button onClick={() => file.current?.click()}>
          <UploadIcon /> Import
        </Button>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          aria-label="Settings file"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ""
            if (f) void load(f)
          }}
        />
      </div>
    </section>
  )
}
