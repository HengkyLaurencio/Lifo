"use client"

import { XIcon } from "lucide-react"
import { useState } from "react"
import { Input } from "@/components/ui/input"

/** TD-09/NT-07: free labels shared by Todo and Notes; type a name and press Enter. */
export function LabelField({ value, options, onChange }: { value: string[]; options: string[]; onChange: (labels: string[]) => void }) {
  const [text, setText] = useState("")
  const add = () => {
    const name = text.trim().replace(/^#/, "").slice(0, 30)
    if (name && !value.some((v) => v.toLowerCase() === name.toLowerCase()) && value.length < 10) onChange([...value, name])
    setText("")
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="labels-input" className="text-[13px] leading-[18px] font-semibold">
        Labels
      </label>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Labels">
          {value.map((l) => (
            <li key={l} className="inline-flex h-8 items-center gap-1 rounded-full bg-brand-soft pr-1 pl-3 text-xs font-semibold text-brand-ink">
              #{l}
              <button
                type="button"
                aria-label={`Remove label ${l}`}
                className="tap relative grid size-6 place-items-center rounded-full hover:bg-surface"
                onClick={() => onChange(value.filter((v) => v !== l))}
              >
                <XIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input
        id="labels-input"
        list="label-options"
        placeholder="Add a label, e.g. thesis"
        value={text}
        maxLength={31}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault()
            add()
          }
        }}
        onBlur={add}
      />
      <datalist id="label-options">
        {options.filter((o) => !value.includes(o)).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
    </div>
  )
}
