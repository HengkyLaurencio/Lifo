import { SearchIcon } from "lucide-react"
import { ENGINES, searchHref, type WidgetOf } from "../settings"

const WIDTH = { s: "max-w-xs", m: "max-w-md", l: "max-w-xl" }

export function Search({ w }: { w: WidgetOf<"search"> }) {
  const label = w.engine === "custom" ? "Search the web" : `Search with ${ENGINES[w.engine].label}`
  return (
    <form
      role="search"
      className={`relative w-full ${WIDTH[w.size]}`}
      onSubmit={(e) => {
        e.preventDefault()
        const text = String(new FormData(e.currentTarget).get("q")).trim()
        if (text) location.assign(searchHref(w, text))
      }}
    >
      <SearchIcon className="absolute top-3 left-4 size-5" aria-hidden="true" />
      <input
        name="q"
        autoComplete="off"
        aria-label={label}
        placeholder={label}
        className="h-11 w-full rounded-full border border-ink bg-transparent pr-4 pl-12 text-[15px] text-ink placeholder:text-ink placeholder:opacity-100"
      />
    </form>
  )
}
