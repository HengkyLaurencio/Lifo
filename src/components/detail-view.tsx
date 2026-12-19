import { PencilIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

/**
 * CX-07: the read-only half of every item sheet. Tapping an item shows this first;
 * the form only appears after Edit, and Save comes back here.
 */
export function DetailView({
  hero,
  rows,
  children,
  primary,
  secondary,
  onEdit,
}: {
  hero?: React.ReactNode
  /** label → value; empty values are skipped */
  rows: [string, React.ReactNode][]
  children?: React.ReactNode
  /** main action (Mark done, Mark paid…), shown before Edit */
  primary?: React.ReactNode
  /** left side of the footer, usually Delete */
  secondary?: React.ReactNode
  onEdit?: () => void
}) {
  const shown = rows.filter(([, v]) => v !== null && v !== undefined && v !== false && v !== "")
  return (
    <div className="flex flex-col gap-4">
      {hero}
      {shown.length > 0 && (
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm leading-5">
          {shown.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-medium text-ink-muted">{k}</dt>
              <dd className="font-semibold [overflow-wrap:anywhere]">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {children}
      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        {secondary}
        <span className="ml-auto flex gap-2">
          {primary}
          {onEdit && (
            <Button type="button" onClick={onEdit}>
              <PencilIcon /> Edit
            </Button>
          )}
        </span>
      </div>
    </div>
  )
}

/** Big amount line for money details. */
export function DetailAmount({ children, tone }: { children: React.ReactNode; tone?: "positive" | "negative" }) {
  return (
    <p
      className={
        "font-display text-[32px] leading-10 font-light tracking-[-0.04em] tabular-nums " +
        (tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : "")
      }
    >
      {children}
    </p>
  )
}
