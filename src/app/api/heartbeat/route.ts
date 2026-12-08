import { getAuthState, touch } from "@/lib/session"

/** Dipanggil client tiap 30 dtk saat tab terlihat; menjaga sesi tetap terbuka selama dipakai. */
export async function POST() {
  const a = await getAuthState()
  if (!a) return Response.json({ state: "signed-out" })
  // Hanya sesi yang masih terbuka yang diperpanjang; yang sudah terkunci tetap terkunci.
  if (a.state === "unlocked") await touch(a)
  return Response.json({ state: a.state })
}
