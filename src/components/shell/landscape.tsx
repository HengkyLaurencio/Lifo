"use client"

import { usePathname } from "next/navigation"
import { DESKTOP, HAZE, PHONE, Ridges, Stars } from "./ridges"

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
        <Stars className="h-[408px] md:h-[620px]" />
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden">
        <Ridges paths={PHONE} haze={HAZE.phone} viewBox="0 0 390 470" className="h-[470px] md:hidden" />
        <Ridges paths={DESKTOP} haze={HAZE.desktop} viewBox="0 0 1440 620" className="hidden h-[620px] md:block" />
      </div>
    </>
  )
}
