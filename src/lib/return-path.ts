/** Request header set by the proxy, so requireUnlocked() knows which page it is guarding. */
export const PATH_HEADER = "x-lifo-path"

/** The page to open after unlocking. Only a path inside the app; anything else is Today. */
export function returnPath(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/")) return "/"
  const u = new URL(next, "http://app.invalid") // resolves "//host" and "/\host" the way a browser would
  if (u.origin !== "http://app.invalid" || /^\/(sign-in|unlock|create-pin|restore)(\/|$)/.test(u.pathname)) return "/"
  u.searchParams.delete("_rsc")
  return u.pathname + u.search
}

export function unlockHref(from: unknown) {
  const next = returnPath(from)
  return next === "/" ? "/unlock" : `/unlock?next=${encodeURIComponent(next)}`
}
