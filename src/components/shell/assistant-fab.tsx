"use client"

import { KeyRoundIcon, SparklesIcon } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import { EmptyState } from "@/components/empty-state"
import { buttonVariants } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { AssistantChat, preloadForms } from "./lazy-forms"

/** `window.dispatchEvent(new Event(OPEN_ASSISTANT))` opens the panel (top nav, command palette "Ask AI"). */
export const OPEN_ASSISTANT = "lifo:assistant-open"

/**
 * AI-01: floating Assistant button above the bottom nav on phones; desktop has a button in the top nav (OPEN_ASSISTANT).
 * Opens the chat in a right-hand panel, not a new page.
 */
export function AssistantFab({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()

  useEffect(preloadForms, []) // for the + sheet too; this button is on every page once
  useEffect(() => {
    const onOpen = () => setOpen(true)
    window.addEventListener(OPEN_ASSISTANT, onOpen)
    return () => window.removeEventListener(OPEN_ASSISTANT, onOpen)
  }, [])

  // the full page already shows the chat (same sessionStorage history)
  if (pathname.startsWith("/assistant")) return null

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Assistant"
        className="vt-float hide-when-typing fixed right-4 bottom-[calc(var(--space-4)+env(safe-area-inset-bottom)+80px)] z-40 grid size-12 place-items-center rounded-full bg-peach text-on-peach shadow-fab press hover:scale-105 active:scale-95 md:hidden"
      >
        <SparklesIcon className="size-5" aria-hidden="true" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="gap-3 p-4 pt-5 data-[side=right]:w-full data-[side=right]:sm:max-w-[440px]">
          <SheetTitle className="flex items-center gap-2 pr-8 text-[17px] font-bold text-ink">
            <SparklesIcon className="size-5 text-ink-muted" aria-hidden="true" />
            Assistant
          </SheetTitle>
          <SheetDescription className="sr-only">Chat with your tasks, calendar and money</SheetDescription>
          {open &&
            (enabled ? (
              <AssistantChat />
            ) : (
              <EmptyState
                icon={KeyRoundIcon}
                title="Add your Gemini API key"
                text="The Assistant uses your own Gemini API key. Turn it on in Settings to chat with your tasks, calendar and money."
                action={
                  <Link href="/settings#assistant" onClick={() => setOpen(false)} className={buttonVariants({ variant: "soft" })}>
                    Open Settings
                  </Link>
                }
              />
            ))}
        </SheetContent>
      </Sheet>
    </>
  )
}
