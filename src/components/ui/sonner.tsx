"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      // not over the + button (bottom right on desktop) or the bottom nav (72 px + 16 px gap on phones)
      position="bottom-center"
      mobileOffset={{ bottom: "calc(104px + env(safe-area-inset-bottom))" }}
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          // Lifo Toast: dark surface in both themes, orange icon
          "--normal-bg": "var(--toast)",
          "--normal-text": "var(--on-inverse)",
          "--normal-border": "color-mix(in srgb, var(--on-inverse) 12%, transparent)",
          "--border-radius": "var(--radius-md)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast !shadow-pop !font-medium",
          icon: "!text-orange",
          actionButton:
            "!-my-1.5 !h-11 !bg-transparent !text-on-inverse !font-bold underline decoration-orange decoration-2 underline-offset-[3px]",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
