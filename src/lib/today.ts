/** TY-03 default goal; the user sets their own in Settings (AC-16). */
export const WEEK_GOAL = 80

/** TY-03: progress of this week's tasks against the goal, with an encouraging line. */
export function weekGoal(done: number, total: number, name: string, goal = WEEK_GOAL) {
  const pct = total ? Math.round((done / total) * 100) : 0
  if (!total) return { pct, title: `A fresh week, ${name}.`, sub: "No tasks due this week yet." }
  const left = Math.ceil((goal / 100) * total) - done
  const sub = `${done} of ${total} tasks done${left > 0 ? `, ${left} more to your ${goal}% goal` : ""}.`
  if (pct >= 100) return { pct, title: `All done, ${name}!`, sub }
  if (pct >= goal) return { pct, title: `Goal reached, ${name}.`, sub }
  if (pct >= goal / 2) return { pct, title: `Almost there, ${name}.`, sub }
  return { pct, title: `One task at a time, ${name}.`, sub }
}

/** TY-14: staying within this month's budgets (bar = share used). */
export function budgetGoal(spent: number, limit: number, name: string, fmt: (n: number) => string = String) {
  if (!limit) return { pct: 0, title: `Set a budget, ${name}.`, sub: "Add monthly budgets in Finance to track this goal." }
  const pct = Math.round((spent / limit) * 100)
  const sub = `${fmt(spent)} of ${fmt(limit)} spent this month.`
  if (pct > 100) return { pct, title: `Over budget, ${name}.`, sub }
  if (pct >= 90) return { pct, title: `Careful, ${name}.`, sub }
  return { pct, title: `On budget, ${name}.`, sub }
}

/** TY-14: progress toward a savings goal (FN-22). */
export function savingsGoal(saved: number, target: number, goal: string, name: string, fmt: (n: number) => string) {
  const pct = target ? Math.max(0, Math.round((saved / target) * 100)) : 0
  const sub = `${fmt(Math.max(saved, 0))} of ${fmt(target)} saved for ${goal}.`
  if (pct >= 100) return { pct, title: `${goal} reached, ${name}!`, sub }
  if (pct >= 50) return { pct, title: `More than halfway, ${name}.`, sub }
  return { pct, title: `Every bit counts, ${name}.`, sub }
}

/** TY-04: whole-percent change from `prev` to `now`; null when there is nothing to compare with. */
export function percentChange(now: number, prev: number) {
  if (!prev) return null
  const pct = Math.round(((now - prev) / Math.abs(prev)) * 100)
  // a tiny base (e.g. last month started near zero) gives numbers like +917433% that say nothing
  return Math.abs(pct) > 999 ? null : pct
}

/** TY-12: "+3 vs the week before" style change; null when the week before had nothing to compare. */
export function weekChange(now: number, before: number) {
  if (!before) return null
  const diff = now - before
  return { diff, pct: Math.round((diff / before) * 100) }
}

const OLD_ORDER = ["start", "attn", "plan", "tasks", "weekly", "money", "goal", "upcoming"]

/**
 * TY-10: the order of the Today cards. Layouts saved before Horizon had two columns: they read as one list, main column first;
 * if the user had only hidden cards there (the order was still the old default), the new default order applies.
 */
export function cardOrder(ids: string[], saved: { main: string[]; side: string[] } | null | undefined) {
  const flat = saved ? [...saved.main, ...saved.side] : []
  const untouched = !!saved?.side.length && flat.every((id, i) => !i || OLD_ORDER.indexOf(flat[i - 1]) < OLD_ORDER.indexOf(id))
  const known = untouched ? [] : flat.filter((id) => ids.includes(id))
  return [...known, ...ids.filter((id) => !known.includes(id))]
}
