import type { Instrumentation } from "next"

/** QLT-01: server errors go to Lifo's own log, by route pattern (never the address, which holds ids and searches). */
export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return
  const { logError } = await import("@/lib/error-log")
  await logError(context.routeType, context.routePath, err)
}
