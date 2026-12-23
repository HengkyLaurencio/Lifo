"use client"

import { MoreHorizontalIcon, PlusIcon } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useActionTransition } from "@/components/use-action-transition"
import { CategoryIcon, ICONS } from "@/components/category-icon"
import { Segmented } from "@/components/segmented"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { CATEGORY_ICONS, type CategoryIcon as IconName } from "@/lib/finance"
import { cn } from "@/lib/utils"
import { deleteCategory, saveCategory, setCategoryArchived } from "./actions"
import { type CategoryOption, type Tone, useAction } from "./finance-client"

/** FN-03: custom categories with an icon; used ones are archived instead of deleted. */
export function CategoryManager({ categories }: { categories: (CategoryOption & { isSystem: boolean; archived: boolean })[] }) {
  const [editing, setEditing] = useState<(typeof categories)[number] | "new" | null>(null)
  const [pending, run] = useAction()
  const section = (title: string, list: typeof categories) =>
    list.length > 0 && (
      <section aria-label={title} className="flex flex-col rounded-lg bg-surface px-5 py-3 shadow-card">
        <h2 className="py-2 text-base leading-6 font-bold">{title}</h2>
        <ul>
          {list.map((c) => (
            <li key={c.id} className={cn("flex items-center gap-3 py-2.5 [&+&]:border-t [&+&]:border-line", c.archived && "opacity-60")}>
              <CategoryIcon icon={c.icon} tone={c.tone} />
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{c.name}</span>
              <span className="text-[13px] text-ink-muted tabular-nums">{c.uses ? `${c.uses} used` : ""}</span>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`${c.name} options`} disabled={pending} />}>
                  <MoreHorizontalIcon />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="w-44">
                  <DropdownMenuItem onClick={() => setEditing(c)}>Edit</DropdownMenuItem>
                  {!c.isSystem && (
                    <DropdownMenuItem
                      onClick={() => run(() => setCategoryArchived(c.id, !c.archived), c.archived ? "Category unarchived" : "Category archived")}
                    >
                      {c.archived ? "Unarchive" : "Archive"}
                    </DropdownMenuItem>
                  )}
                  {!c.isSystem && <DropdownMenuItem onClick={() => run(() => deleteCategory(c.id), "Category deleted")}>Delete</DropdownMenuItem>}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ul>
      </section>
    )
  return (
    <div className="flex flex-col gap-4">
      <Button variant="primary" className="self-start" onClick={() => setEditing("new")}>
        <PlusIcon /> New category
      </Button>
      {section("Expense", categories.filter((c) => c.kind === "expense" && !c.archived))}
      {section("Income", categories.filter((c) => c.kind === "income" && !c.archived))}
      {section("Archived", categories.filter((c) => c.archived))}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogTitle className="text-xl leading-7 font-bold">{editing === "new" ? "New category" : "Edit category"}</DialogTitle>
          <CategoryForm
            key={editing === "new" ? "new" : editing?.id}
            category={editing && editing !== "new" ? editing : undefined}
            onDone={() => setEditing(null)}
          />
        </DialogContent>
      </Dialog>
    </div>
  )
}

function CategoryForm({ category, onDone }: { category?: CategoryOption; onDone: () => void }) {
  const [f, setF] = useState({
    name: category?.name ?? "",
    kind: category?.kind ?? ("expense" as "expense" | "income"),
    icon: (category?.icon ?? "ellipsis") as IconName,
    tone: category?.tone ?? ("brand" as Tone),
  })
  const [error, setError] = useState<string>()
  const [pending, start] = useActionTransition()
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        start(async () => {
          const r = await saveCategory(category?.id ?? null, f)
          if (!r.ok) return setError(r.error)
          onDone()
          toast.success(category ? "Category saved" : "Category added")
        })
      }}
    >
      <Input aria-label="Category name" value={f.name} maxLength={40} autoFocus onChange={(e) => set({ name: e.target.value })} aria-invalid={!!error} />
      {!category && (
        <Segmented label="Kind" full value={f.kind} onChange={(kind) => set({ kind })} options={[["expense", "Expense"], ["income", "Income"]]} />
      )}
      <Segmented label="Color" full value={f.tone} onChange={(tone) => set({ tone })} options={[["brand", "Teal"], ["peach", "Peach"]]} />
      <div role="group" aria-label="Icon" className="grid grid-cols-6 gap-2">
        {CATEGORY_ICONS.map((name) => {
          const Icon = ICONS[name]
          return (
            <button
              key={name}
              type="button"
              aria-label={name.replace(/-\d*$/, "").replace(/-/g, " ")}
              aria-pressed={f.icon === name}
              onClick={() => set({ icon: name })}
              className="grid h-11 place-items-center rounded-md border border-line text-ink-muted transition-colors duration-150 hover:bg-sunken aria-pressed:border-action aria-pressed:bg-brand-soft aria-pressed:text-brand-ink"
            >
              <Icon className="size-5" strokeWidth={1.75} />
            </button>
          )
        })}
      </div>
      <p role="alert" className="min-h-4 text-xs text-negative">
        {error}
      </p>
      <Button type="submit" variant="primary" className="self-end" disabled={pending || !f.name.trim()}>
        {category ? "Save" : "Create"}
      </Button>
    </form>
  )
}
