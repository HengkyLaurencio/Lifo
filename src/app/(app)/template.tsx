/** Remounts on every navigation: a short fade so the new page doesn't snap in. Fade only, so the sticky header isn't affected. */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-1 animate-in flex-col gap-4 duration-150 fade-in md:gap-6">{children}</div>
}
