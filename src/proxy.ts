import { getSessionCookie } from "better-auth/cookies"
import { type NextRequest, NextResponse } from "next/server"
import { PATH_HEADER } from "@/lib/return-path"

// Quick check: no session cookie → straight to /sign-in. The real checks (valid session,
// PIN, lock) happen in requireUnlocked() on the server.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) return NextResponse.redirect(new URL("/sign-in", request.url))
  const headers = new Headers(request.headers)
  headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search) // to come back here after the PIN
  return NextResponse.next({ request: { headers } })
}

export const config = {
  matcher: ["/((?!sign-in|privacy$|api|_next/static|_next/image|favicon.ico|sw\\.js|offline\\.html|.*\\.(?:svg|png|ico|webmanifest)$).*)"],
}
