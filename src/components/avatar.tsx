import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Avatar: Google photo or initials; the user themself is always the peach tone. */
export function Avatar({ name, image, size = 40, className }: { name: string; image?: string | null; size?: 32 | 36 | 40 | 56; className?: string }) {
  const cls = cn(
    "grid flex-none place-items-center overflow-hidden rounded-full bg-peach-soft font-bold text-peach-ink",
    size === 32 ? "size-8 text-xs" : size === 36 ? "size-9 text-xs" : size === 56 ? "size-14 text-xl" : "size-10 text-sm",
    className,
  )
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element -- small Google photo, no optimization needed
    <img src={image} alt="" aria-hidden="true" referrerPolicy="no-referrer" className={cn(cls, "object-cover")} />
  ) : (
    <span aria-hidden="true" className={cls}>
      {initials(name)}
    </span>
  )
}
