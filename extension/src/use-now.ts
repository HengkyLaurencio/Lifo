import { useEffect, useState } from "react"

/** The time, redrawn at the start of each second or minute. */
export function useNow(every: "second" | "minute") {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const step = every === "second" ? 1000 : 60_000
    let timer: ReturnType<typeof setTimeout>
    const wait = () => {
      timer = setTimeout(() => {
        setNow(new Date())
        wait()
      }, step - (Date.now() % step))
    }
    wait()
    // timers are late in a hidden tab and after sleep
    const seen = () => document.visibilityState === "visible" && setNow(new Date())
    document.addEventListener("visibilitychange", seen)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", seen)
    }
  }, [every])
  return now
}

export const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
