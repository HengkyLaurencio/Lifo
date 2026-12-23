import { refresh as nextRefresh } from "next/cache"

/**
 * `refresh()` for server actions. Next.js throws from it when the browser has left the page before the action
 * finished; inside withUser() that rolled back the save (OFF-09). There is no page left to refresh then.
 */
export function refresh() {
  try {
    nextRefresh()
  } catch {}
}
