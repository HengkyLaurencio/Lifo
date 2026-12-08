import { getSessionCookie } from "better-auth/cookies"
import { type NextRequest, NextResponse } from "next/server"

// Cek cepat: tanpa cookie sesi langsung ke /masuk. Pemeriksaan sebenarnya (sesi valid,
// PIN, kunci) ada di requireUnlocked() di server.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/masuk", request.url))
}

export const config = {
  matcher: ["/((?!masuk|api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|ico|webmanifest)$).*)"],
}
