import { isNetworkError, isRedirect } from "./offline"

/** What to tell the user when a request failed without an answer; null when the action redirected (the router follows it). */
export function failureMessage(e: unknown): string | null {
  if (isRedirect(e)) return null
  if (isNetworkError(e)) return "You seem to be offline. Try again when you're back online."
  if (e instanceof Error && e.name === "UnrecognizedActionError") return "Lifo was updated. Reload the page and try again."
  return "Something went wrong. Try again."
}
