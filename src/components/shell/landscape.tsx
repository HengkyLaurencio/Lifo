"use client"

import { usePathname } from "next/navigation"
import { useId } from "react"
import { DESKTOP, PHONE, STARS } from "./landscape-paths"

// where each ridge starts and where the haze swallows it (y in the viewbox)
const HAZE = { desktop: [[345, 500], [357, 519], [376, 539], [469, 558]], phone: [[290, 376], [300, 390], [313, 404], [364, 418]] }

/**
 * The mountains behind Today (decorative). It needs no data, so it is part of the static shell and paints with the first bytes;
 * its colors come from html[data-mood]. Two layers: the sun's path (today-scene.tsx) sits between the sky and the ridges.
 */
export function Landscape() {
  if (usePathname() !== "/") return null
  return (
    <>
      <div data-sky aria-hidden="true" className="absolute inset-0 -z-30 overflow-hidden bg-(--ground)">
        <div className="h-[408px] bg-[linear-gradient(var(--sky-0),var(--sky-1)_42%,var(--sky-2)_80%,var(--sky-3))] md:h-[548px]" />
        <svg viewBox="0 0 1440 620" preserveAspectRatio="xMidYMin slice" className="absolute inset-x-0 top-0 h-[408px] w-full opacity-(--star-opacity) md:h-[620px]">
          {STARS.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="#fff" strokeOpacity={i ? 0.7 : 0.35} strokeWidth={i ? 2 : 1.6} strokeLinecap="round" />
          ))}
        </svg>
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden">
        <Ridges paths={PHONE} haze={HAZE.phone} viewBox="0 0 390 470" className="h-[470px] md:hidden" />
        <Ridges paths={DESKTOP} haze={HAZE.desktop} viewBox="0 0 1440 620" className="hidden h-[620px] md:block" />
      </div>
    </>
  )
}

function Ridges({ paths, haze, viewBox, className }: { paths: string[]; haze: number[][]; viewBox: string; className: string }) {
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
