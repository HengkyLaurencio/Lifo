"use client"

import { Switch as SwitchPrimitive } from "@base-ui/react/switch"
import { cn } from "cn"

// Lifo Switch: 44×26, thumb 20px (design-system/components/Switch)
function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        "peer relative inline-flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] transition-colors duration-150 after:absolute after:-inset-x-1 after:-inset-y-2 data-checked:bg-action data-unchecked:bg-line-strong data-disabled:cursor-not-allowed data-disabled:opacity-45",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none block size-5 rounded-full bg-surface shadow-[0_1px_2px_rgba(0,0,0,.2)] transition-transform duration-150 data-checked:translate-x-[18px]"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
