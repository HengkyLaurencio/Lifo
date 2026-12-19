import { cn } from "@/lib/utils"

/** Lifo mark: the sun on the horizon. Same fixed colors as the app icon (public/icons/icon.svg) in every theme. */
export function LogoMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className={cn("block flex-none", className)}>
      <rect width="48" height="48" rx="14" fill="#f7efe2" />
      <path d="M12 24A12 12 0 0 1 36 24Z" fill="#f79a3c" />
      <path d="M9 29H39M15 34.5H33" fill="none" stroke="#123638" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/** Mark + "lifo" wordmark lockup with an orange dot on the i. */
export function Logo({ className, markSize = 30 }: { className?: string; markSize?: number }) {
  return (
    <span aria-label="Lifo" role="img" className={cn("flex items-center gap-2 text-ink", className)}>
      <LogoMark size={markSize} />
      <span aria-hidden="true" className="font-display text-[26px] leading-7 font-bold tracking-[-0.04em]">
        l
        <span className="relative after:absolute after:top-[.13em] after:left-1/2 after:size-[.2em] after:-translate-x-1/2 after:rounded-full after:bg-orange">
          ı
        </span>
        fo
      </span>
    </span>
  )
}
