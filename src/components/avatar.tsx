import { initials } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Avatar: foto Google atau inisial; pengguna sendiri selalu tone peach. */
export function Avatar({ name, image, size = 40, className }: { name: string; image?: string | null; size?: 32 | 40 | 56; className?: string }) {
  const cls = cn(
    "grid flex-none place-items-center overflow-hidden rounded-full bg-peach-soft font-bold text-peach-ink",
    size === 32 ? "size-8 text-xs" : size === 56 ? "size-14 text-xl" : "size-10 text-sm",
    className,
  )
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element -- foto Google kecil, tanpa optimasi
    <img src={image} alt="" aria-hidden="true" referrerPolicy="no-referrer" className={cn(cls, "object-cover")} />
  ) : (
    <span aria-hidden="true" className={cls}>
      {initials(name)}
    </span>
  )
}
