import { Logo } from "@/components/logo"

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-8 p-4">
      <Logo markSize={40} />
      <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-lg bg-surface p-6 text-center shadow-card">
        {children}
      </div>
    </main>
  )
}
