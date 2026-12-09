import type { z } from "zod"

/** CX-02: the first validation problem, with the field it belongs to so the form can show it there. */
export function firstIssue(e: z.ZodError) {
  const i = e.issues[0]
  return { ok: false as const, error: i.message, field: i.path.length ? String(i.path[0]) : undefined }
}
