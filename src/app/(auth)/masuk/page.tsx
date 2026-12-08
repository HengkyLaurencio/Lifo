import type { Metadata } from "next"
import { GoogleSignIn } from "./google-sign-in"

export const metadata: Metadata = { title: "Masuk · Lifo" }

export default function MasukPage() {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em]">Masuk ke Lifo</h1>
        <p className="text-sm text-ink-muted">Tugas, agenda, uang, langganan, dan catatan dalam satu layar.</p>
      </div>
      <GoogleSignIn />
    </>
  )
}
