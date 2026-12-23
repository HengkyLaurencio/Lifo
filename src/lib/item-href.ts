import type { LinkKind } from "@/db/schema/links"

const PAGE: Record<Exclude<LinkKind, "note">, string> = {
  task: "/todo",
  event: "/agenda",
  transaction: "/finance/transactions",
  subscription: "/finance/subscriptions",
  goal: "/finance/goals",
  debt: "/finance/debts",
  wallet: "/finance/accounts",
}

/** The page an item is on, with its detail open (useOpenParam reads `open`). `from`: which occurrence of a repeating event, the next one if left out. */
export function itemHref(kind: LinkKind, id: string, from?: Date) {
  if (kind === "note") return `/notes/${id}`
  return `${PAGE[kind]}?open=${id}${from ? `&from=${from.toISOString()}` : ""}`
}
