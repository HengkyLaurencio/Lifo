/** A name or code, not a sentence: anything else could carry what the user wrote. */
const word = (v: unknown) => (typeof v === "string" || typeof v === "number") && /^[\w.@-]{1,60}$/.test(String(v)) ? String(v) : ""

/** What may be kept of an error. Never its message: a database error quotes the values of the query. */
export function errorFacts(err: unknown) {
  const digest = word((err as { digest?: unknown } | null)?.digest)
  // the database library wraps the error that says what went wrong
  let e = err as { name?: unknown; code?: unknown; statusCode?: unknown; __NEXT_ERROR_CODE?: unknown; cause?: unknown } | null
  for (let i = 0; i < 5 && e?.cause instanceof Error; i++) e = e.cause
  return { name: word(e?.name) || "Error", code: word(e?.code ?? e?.statusCode ?? e?.__NEXT_ERROR_CODE), digest }
}
