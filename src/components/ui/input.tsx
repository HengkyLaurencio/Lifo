import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        // Lifo Input: 44px, radius-sm (design-system/components/Input)
        "h-11 w-full min-w-0 rounded-sm border border-line-strong bg-surface px-4 text-[15px] text-ink placeholder:text-ink-muted focus:border-ring focus:outline-2 focus:outline-offset-1 focus:outline-ring disabled:cursor-not-allowed disabled:opacity-45 aria-invalid:border-negative",
        className
      )}
      {...props}
    />
  )
}

export { Input }
