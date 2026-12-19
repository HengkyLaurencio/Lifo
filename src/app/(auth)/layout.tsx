import { Logo } from "@/components/logo"

/** Sign-in and PIN: the card under the current sky (data-sky: the status bar takes its color too). */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main
      data-sky
      className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-[linear-gradient(var(--sky-0),var(--sky-1)_55%,var(--sky-2))] p-4"
    >
      <Logo markSize={40} className="text-sky-ink" />
      <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-lg bg-surface p-6 text-center shadow-card">
        {children}
      </div>
    </main>
  )
}
