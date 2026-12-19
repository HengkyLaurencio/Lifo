import { Fragment } from "react"
import { parseMarkdown, type Inline } from "@/lib/notes"

function Inlines({ parts }: { parts: Inline[] }) {
  return parts.map((p, i) =>
    p.t === "b" ? (
      <strong key={i}>{p.text}</strong>
    ) : p.t === "i" ? (
      <em key={i}>{p.text}</em>
    ) : p.t === "link" ? (
      <a key={i} href={p.href} target="_blank" rel="noopener noreferrer nofollow" className="underline decoration-orange decoration-2 underline-offset-2">
        {p.text}
      </a>
    ) : (
      <Fragment key={i}>{p.text}</Fragment>
    ),
  )
}

/**
 * NT-02: renders the note's Markdown subset as React elements (never as raw HTML).
 * NT-08: checklist items tick with `onToggle` and become tasks with `onTodo` (read-only without them).
 */
export function Markdown({
  source,
  onToggle,
  onTodo,
}: {
  source: string
  onToggle?: (line: number) => void
  onTodo?: (text: string) => void
}) {
  return (
    <div className="flex flex-col gap-3 text-[15px] leading-6 break-words">
      {parseMarkdown(source).map((b, i) =>
        b.t === "task" ? (
          <ul key={i} className="flex flex-col gap-1">
            {b.items.map((t) => (
              <li key={t.line} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={t.checked}
                  disabled={!onToggle}
                  onChange={() => onToggle?.(t.line)}
                  aria-label={t.text}
                  className="size-5 flex-none accent-action"
                />
                <span className={t.checked ? "flex-1 text-ink-muted line-through" : "flex-1"}>
                  <Inlines parts={t.parts} />
                </span>
                {onTodo && !t.checked && (
                  <button
                    type="button"
                    onClick={() => onTodo(t.text)}
                    className="tap relative h-8 flex-none rounded-full bg-brand-soft px-3 text-xs font-semibold text-brand-ink"
                  >
                    Add to Todo
                  </button>
                )}
              </li>
            ))}
          </ul>
        ) : b.t === "img" ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private API image, not for next/image
          <img key={i} src={b.src} alt={b.alt === "photo" ? "Photo in this note" : b.alt} loading="lazy" className="max-h-96 w-auto max-w-full self-start rounded-md shadow-card" />
        ) : b.t === "p" ? (
          <p key={i}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                <Inlines parts={l} />
              </Fragment>
            ))}
          </p>
        ) : (
          (() => {
            const List = b.t
            return (
              <List key={i} className={b.t === "ul" ? "list-disc pl-6" : "list-decimal pl-6"}>
                {b.items.map((item, j) => (
                  <li key={j}>
                    <Inlines parts={item} />
                  </li>
                ))}
              </List>
            )
          })()
        ),
      )}
    </div>
  )
}
