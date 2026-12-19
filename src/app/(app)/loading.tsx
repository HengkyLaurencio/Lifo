/** Shown at once on navigation (prefetched) while the page's data loads on the server. On Today it starts at the foot of the mountains. */
export default function Loading() {
  return (
    <div role="status" aria-busy="true" className="skeleton-in flex flex-col gap-4 *:animate-pulse">
      <span className="sr-only">Loading…</span>
      <div className="flex flex-col gap-2 pt-1 on-sky:invisible on-sky:h-[368px] md:on-sky:h-[424px]">
        <div className="h-4 w-24 rounded-full bg-sunken" />
        <div className="h-8 w-48 rounded-full bg-sunken" />
      </div>
      <div className="h-40 rounded-lg bg-surface shadow-card" />
      <div className="h-64 rounded-lg bg-surface shadow-card" />
    </div>
  )
}
