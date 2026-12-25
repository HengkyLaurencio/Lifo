import type { Metadata } from "next"
import { Logo } from "@/components/logo"

export const metadata: Metadata = { title: "Privacy policy · Lifo" }

const SECTIONS: { title: string; text: string[] }[] = [
  {
    title: "What Lifo stores",
    text: [
      "From your Google sign-in: your name, email address and profile photo.",
      "What you add yourself: tasks, events, transactions, notes, habits, photos and settings.",
      "To keep your account safe: your devices, their IP addresses and browsers, and your PIN as a hash that can't be read back. Fingerprint and face data never leave your device.",
      "Usage events, such as how long adding a task takes, without the content of what you add. You can turn them off in Settings.",
    ],
  },
  {
    title: "Google Calendar",
    text: [
      "Connecting Google Calendar is optional and separate from signing in. Lifo then reads your list of calendars, and reads, adds, changes and deletes events in the calendars you pick.",
      "It uses this data only to show your events in Lifo and to make the changes you ask for. It keeps a copy of those events. The access keys Google gives it are stored encrypted.",
      "When you disconnect in Settings, Lifo deletes those keys and stops syncing. Events already copied stay in Lifo until you delete them. You can also remove Lifo's access in your Google Account.",
    ],
  },
  {
    title: "The Assistant",
    text: [
      "The Assistant is off until you turn it on with your own Gemini API key. Your messages, and the data it looks up to answer them, then go to Google's Gemini API. That can include events from Google Calendar.",
      "With a free Gemini key, Google may use this to improve its products and people may review it. With a paid one it does not.",
    ],
  },
  {
    title: "The new tab extension",
    text: [
      "If you connect the new tab extension, that browser shows your tasks and notes without a PIN and keeps a copy of them. It shows today's events, including those from Google Calendar, and habits only if you allow it when connecting.",
      "When you choose Add to Lifo on a page, the extension saves the text you selected, the page's title and its link. It reads nothing else on the pages you visit.",
    ],
  },
  {
    title: "Who else handles your data",
    text: [
      "Vercel runs the app, Neon hosts the database, and your browser's push service delivers notifications. They handle data only to provide these services.",
      "Lifo doesn't sell your data, show ads or use third-party analytics.",
    ],
  },
  {
    title: "Your choices",
    text: [
      "You can export everything or delete your account in Settings. A deleted account is erased for good after 30 days; until then you can sign in to restore it.",
      "Questions? Write to the support email shown when you sign in with Google or connect Google Calendar.",
    ],
  },
]

/** Open without signing in (see proxy.ts): Google asks for this address before an app can be published. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10">
      <Logo markSize={32} />
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-[30px] leading-[34px] font-light tracking-[-0.04em]">Privacy policy</h1>
        <p className="text-sm text-ink-muted">Lifo is a personal dashboard for tasks, agenda, money and notes. Last updated December 25, 2026.</p>
      </div>
      {SECTIONS.map((s) => (
        <section key={s.title} className="flex flex-col gap-2 rounded-lg bg-surface p-5 shadow-card">
          <h2 className="text-base leading-6 font-bold">{s.title}</h2>
          {s.text.map((t) => (
            <p key={t} className="text-[15px] leading-6">
              {t}
            </p>
          ))}
        </section>
      ))}
    </main>
  )
}
