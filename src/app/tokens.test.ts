import { readFileSync } from "node:fs"
import { expect, test } from "vitest"

// WCAG AA for the pairs that carry text (4.5) or outline a control (3), in both themes and all three skies.
const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8")
const block = (selector: string) => {
  const at = css.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`No ${selector} in tokens.css`)
  return Object.fromEntries([...css.slice(at, css.indexOf("}", at)).matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]))
}
const luminance = (hex: string) =>
  [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const light = block('[data-theme="light"]')
const dark = block('[data-theme="dark"]')
const night = { ...dark, ...block('[data-mood="night"][data-theme="dark"]') }
const TEXT = [
  ["ink", "canvas"], ["ink", "surface"], ["ink", "surface-sunken"], ["ink-muted", "canvas"], ["ink-muted", "surface"], ["ink-muted", "surface-sunken"],
  ["ink-muted", "raised"], ["on-action", "action"], ["on-action", "action-hover"], ["on-brand", "brand"], ["brand-ink", "surface"], ["brand-ink", "brand-soft"],
  ["on-peach", "peach"], ["peach-ink", "surface"], ["peach-ink", "peach-soft"], ["ink", "brand-soft"], ["ink", "peach-soft"], ["ink-muted", "brand-soft"], ["ink-muted", "peach-soft"],
  ["on-orange", "orange"], ["on-inverse", "inverse"], ["on-inverse-muted", "inverse"], ["positive", "surface"], ["negative", "surface"], ["on-negative", "negative"],
]

test.each([["light", light], ["dark", dark], ["night", night]] as const)("%s theme keeps AA contrast", (_, t) => {
  const low = TEXT.map(([a, b]) => [a, b, contrast(t[a], t[b])] as const).filter(([, , c]) => c < 4.5)
  expect(low).toEqual([])
  expect(contrast(t["line-strong"], t.surface)).toBeGreaterThanOrEqual(3)
})

test.each(["day", "dusk", "night"])("text over the %s sky keeps AA contrast", (mood) => {
  const s = block(`[data-mood="${mood}"]`)
  for (const ink of ["sky-ink", "sky-ink-muted"]) for (const sky of ["sky-0", "sky-1"]) expect(contrast(s[ink], s[sky])).toBeGreaterThanOrEqual(4.5)
  // the new tab puts its widgets lower, down to the ridges
  expect(contrast(s["sky-ink"], s["sky-2"])).toBeGreaterThanOrEqual(4.5)
  expect(contrast("#ffffff", s.ground)).toBeGreaterThanOrEqual(4.5)
  // labels low on the arc can sit over the farthest ridge
  expect(contrast(s["sky-ink"], s["ridge-0"])).toBeGreaterThanOrEqual(4.5)
  expect(contrast(s["on-sky-button"], s["sky-button"])).toBeGreaterThanOrEqual(4.5)
})
