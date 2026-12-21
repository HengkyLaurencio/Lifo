import { CloudOffIcon, RefreshCwIcon, SettingsIcon } from "lucide-react"
import { useLayoutEffect, useState } from "react"
import { DESKTOP, HAZE, Ridges, Stars } from "@/components/shell/ridges"
import { Button } from "@/components/ui/button"
import { moodIn, resolveTheme } from "@/lib/mood"
import { cn } from "@/lib/utils"
import { Panel } from "./panel"
import type { Widget } from "./settings"
import { useStore } from "./store"
import { sync, useStatus } from "./sync"
import { deviceZone, useNow } from "./use-now"
import { WidgetView } from "./widgets"

const COLUMNS = ["left", "center", "right"] as const

export function App() {
  const { settings, snapshot, code } = useStore()
  const status = useStatus()
  const [panel, setPanel] = useState(false)
  const mood = moodIn(useNow("minute"), snapshot?.timezone ?? deviceZone())
  useLayoutEffect(() => {
    document.documentElement.dataset.mood = mood
    document.documentElement.dataset.theme = resolveTheme("auto", mood)
  }, [mood])

  const row = (name: "top" | "middle" | "bottom", className?: string) =>
    settings.widgets.some((w) => w.at.startsWith(name)) && (
      <div className={cn("grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]", className)}>
        {COLUMNS.map((c) => (
          <Cell key={c} column={c} widgets={settings.widgets.filter((w) => w.at === `${name}-${c}`)} />
        ))}
      </div>
    )

  return (
    <main className="flex min-h-dvh flex-col">
      <h1 className="sr-only">New tab</h1>
      {/* the sky grows with its widgets and always ends in the ridges, so no text sits on the mountains */}
      <div className="over-sky relative isolate flex flex-1 flex-col overflow-hidden">
        <div data-sky aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(var(--sky-0),var(--sky-1)_45%,var(--sky-2)_85%,var(--sky-3))]">
          <Stars className="h-[620px]" />
          <div className="absolute inset-x-0 -bottom-px">
            <Ridges paths={DESKTOP} haze={HAZE.desktop} viewBox="0 0 1440 620" className="block h-[44vh]" />
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-10 px-6 pt-6 pb-[19vh] lg:px-10 lg:pt-8">
          {row("top")}
          {row("middle", "my-auto")}
        </div>
      </div>
      <div className="on-ground bg-(--ground) px-6 pb-3 lg:px-10">
        {row("bottom")}
        <div className="sticky bottom-0 flex items-center justify-end gap-1 bg-(--ground)">
          {code && status === "offline" && (
            <p role="status" className="mr-2 flex items-center gap-2 text-sm">
              <CloudOffIcon className="size-4" aria-hidden="true" /> Lifo can&apos;t be reached. Changes are kept here.
            </p>
          )}
          {code && (
            <Button variant="ghost" size="icon" className="hover:bg-white/10" aria-label="Refresh from Lifo" title="Refresh from Lifo" disabled={status === "busy"} onClick={() => void sync(true)}>
              <RefreshCwIcon />
            </Button>
          )}
          <Button variant="ghost" size="icon" className="hover:bg-white/10" aria-label="Settings" title="Settings" onClick={() => setPanel(true)}>
            <SettingsIcon />
          </Button>
        </div>
      </div>
      <Panel open={panel} onOpenChange={setPanel} />
    </main>
  )
}

function Cell({ column, widgets }: { column: (typeof COLUMNS)[number]; widgets: Widget[] }) {
  if (!widgets.length) return <div className="hidden lg:block" />
  return (
    <div className={cn("flex min-w-0 flex-col items-center gap-5 text-center", column === "left" && "lg:items-start lg:text-left", column === "right" && "lg:items-end lg:text-right")}>
      {widgets.map((w) => (
        <WidgetView key={w.id} widget={w} />
      ))}
    </div>
  )
}
