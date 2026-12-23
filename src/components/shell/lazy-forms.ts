"use client"

import dynamic from "next/dynamic"

// The + sheet and the Assistant panel are on every page; their forms load on demand (PRF-01).
const agenda = () => import("@/app/(app)/agenda/agenda-client")
const finance = () => import("@/app/(app)/finance/finance-client")
const chat = () => import("@/components/assistant-chat")

export const EventSheet = dynamic(() => agenda().then((m) => m.EventSheet), { ssr: false })
export const TransactionSheet = dynamic(() => finance().then((m) => m.TransactionSheet), { ssr: false })
export const AssistantChat = dynamic(() => chat().then((m) => m.AssistantChat), { ssr: false })

/** Fetch them once the page is idle: the first tap doesn't wait, and the service worker keeps them for offline use. */
export function preloadForms() {
  const load = () => void Promise.all([agenda(), finance(), chat()]).catch(() => {}) // offline: tried again when one opens
  // Safari has no requestIdleCallback
  if (!("requestIdleCallback" in window)) return void setTimeout(load, 3000)
  requestIdleCallback(load, { timeout: 5000 })
}
