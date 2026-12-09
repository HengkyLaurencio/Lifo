/** TY-03 default goal; the user sets their own in Settings (AC-16). */
export const WEEK_GOAL = 80

/** TY-03: progress of this week's tasks against the goal, with an encouraging line. */
export function weekGoal(done: number, total: number, name: string, goal = WEEK_GOAL) {
  const pct = total ? Math.round((done / total) * 100) : 0
  if (!total) return { pct, title: `A fresh week, ${name}.`, sub: "No tasks due this week yet." }
  const sub = `You've finished ${pct}% of this week's tasks.`
  if (pct >= 100) return { pct, title: `All done, ${name}!`, sub }
  if (pct >= goal) return { pct, title: `Goal reached, ${name}.`, sub }
  if (pct >= goal / 2) return { pct, title: `Almost there, ${name}.`, sub }
  return { pct, title: `One task at a time, ${name}.`, sub }
}

/** TY-04: whole-percent change from `prev` to `now`; null when there is nothing to compare with. */
export function percentChange(now: number, prev: number) {
  if (!prev) return null
  return Math.round(((now - prev) / Math.abs(prev)) * 100)
}

/** TY-12: "+3 vs the week before" style change; null when the week before had nothing to compare. */
export function weekChange(now: number, before: number) {
  if (!before) return null
  const diff = now - before
  return { diff, pct: Math.round((diff / before) * 100) }
}
