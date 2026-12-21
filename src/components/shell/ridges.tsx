import { useId } from "react"
import { STARS } from "./landscape-paths"

// The drawing alone, without Next.js: shared by Today (landscape.tsx) and the new tab extension.
export { DESKTOP, PHONE } from "./landscape-paths"

// where each ridge starts and where the haze swallows it (y in the viewbox)
export const HAZE = { desktop: [[345, 500], [357, 519], [376, 539], [469, 558]], phone: [[290, 376], [300, 390], [313, 404], [364, 418]] }

export function Stars({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 1440 620" preserveAspectRatio="xMidYMin slice" className={`absolute inset-x-0 top-0 w-full opacity-(--star-opacity) ${className}`}>
      {STARS.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#fff" strokeOpacity={i ? 0.7 : 0.35} strokeWidth={i ? 2 : 1.6} strokeLinecap="round" />
      ))}
    </svg>
  )
}

export function Ridges({ paths, haze, viewBox, className }: { paths: string[]; haze: number[][]; viewBox: string; className: string }) {
  const id = useId()
  const [r0, r1, r2, r3, pines, hill, nearPines] = paths
  return (
    <svg viewBox={viewBox} preserveAspectRatio="none" className={`w-full ${className}`}>
      <defs>
        {haze.map(([y1, y2], i) => (
          <linearGradient key={i} id={`${id}${i}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={y1} y2={y2}>
            <stop stopColor={`var(--ridge-${i})`} />
            <stop offset="1" stopColor={`var(--haze-${i})`} />
          </linearGradient>
        ))}
      </defs>
      {[r0, r1, r2, r3].map((d, i) => (
        <path key={i} d={d} fill={`url(#${id}${i})`} />
      ))}
      <path d={pines} fill="var(--ridge-3)" />
      <path d={hill + nearPines} fill="var(--ground)" />
    </svg>
  )
}
