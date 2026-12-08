import { cn } from "@/lib/utils"

/** Lifo mark (design-system/components/Logo): teal square, white L, orange dot. */
export function LogoMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={cn("block flex-none", className)}>
      <rect width="48" height="48" rx="14" fill="var(--brand)" />
      <path d="M17 12v17a7 7 0 0 0 7 7h9" fill="none" stroke="#fff" strokeWidth="6.5" strokeLinecap="round" />
      <circle cx="32" cy="15.5" r="5" fill="var(--orange)" />
    </svg>
  )
}

/** Mark + "lifo" wordmark lockup with an orange dot on the i. */
export function Logo({ className, markSize = 30 }: { className?: string; markSize?: number }) {
  return (
    <span aria-label="Lifo" role="img" className={cn("flex items-center gap-2 text-ink", className)}>
      <LogoMark size={markSize} />
      <span aria-hidden="true" className="font-display text-2xl leading-7 font-extrabold tracking-[-0.04em]">
        l
        <span className="relative after:absolute after:top-[.13em] after:left-1/2 after:size-[.2em] after:-translate-x-1/2 after:rounded-full after:bg-orange">
          ı
        </span>
        fo
      </span>
    </span>
  )
}
