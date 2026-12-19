"use client"

import { BellIcon } from "lucide-react"
import Link from "next/link"
import { useEffect, useSyncExternalStore } from "react"

// The top nav lives in the layout, which does not render again on a navigation; every page header reports the fresh count here.
let unread = 0
const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => void listeners.delete(fn)
}

export function UnreadSync({ n }: { n: number }) {
  useEffect(() => {
    unread = n
    listeners.forEach((fn) => fn())
  }, [n])
  return null
}

export function UnreadBell() {
  const n = useSyncExternalStore(
    subscribe,
    () => unread,
    () => 0,
  )
  return (
    <Link href="/notifications" aria-label={n ? `Notifications, ${n} unread` : "Notifications"} className="press relative grid size-11 place-items-center rounded-full">
      <BellIcon className="size-5" strokeWidth={1.75} aria-hidden="true" />
      {n > 0 && <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-2 rounded-full bg-orange" />}
    </Link>
  )
}
