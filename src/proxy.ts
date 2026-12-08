import { getSessionCookie } from "better-auth/cookies"
import { type NextRequest, NextResponse } from "next/server"

// Quick check: no session cookie → straight to /sign-in. The real checks (valid session,
// PIN, lock) happen in requireUnlocked() on the server.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/sign-in", request.url))
}

export const config = {
  matcher: ["/((?!sign-in|api|_next/static|_next/image|favicon.ico|sw\\.js|offline\\.html|.*\\.(?:svg|png|ico|webmanifest)$).*)"],
}
