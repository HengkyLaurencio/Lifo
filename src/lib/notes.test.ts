import { describe, expect, it } from "vitest"
import { displayTitle, excerpt, HL_START, HL_STOP, parseInline, parseMarkdown, prefixLines, splitHighlights, toTsQuery, wrapSelection } from "./notes"

describe("titles and excerpts", () => {
  it("uses the first body line when the title is empty", () => {
    expect(displayTitle(null, "\n**Groceries** for the week\n- eggs")).toBe("Groceries for the week")
    expect(displayTitle("  ", "")).toBe("Untitled")
    expect(displayTitle("Ideas", "body")).toBe("Ideas")
  })
  it("drops the title line from the excerpt and strips Markdown", () => {
    expect(excerpt(null, "Shopping\n- eggs\n- [milk](https://x.test)")).toBe("eggs milk")
    expect(excerpt("Shopping", "- eggs\n- milk")).toBe("eggs milk")
  })
})

describe("parseMarkdown", () => {
  it("parses inline marks and keeps only safe links", () => {
    expect(parseInline("a **b** _c_ [d](https://e.test) [x](javascript:alert(1))")).toEqual([
      { t: "text", text: "a " },
      { t: "b", text: "b" },
      { t: "text", text: " " },
      { t: "i", text: "c" },
      { t: "text", text: " " },
      { t: "link", text: "d", href: "https://e.test" },
      { t: "text", text: " " },
      { t: "text", text: "x" },
      { t: "text", text: ")" },
    ])
  })
  it("groups lists and paragraphs", () => {
    const blocks = parseMarkdown("Intro\nsecond line\n\n- one\n- two\n1. first\n\nEnd")
    expect(blocks.map((b) => b.t)).toEqual(["p", "ul", "ol", "p"])
    expect(blocks[0]).toEqual({ t: "p", lines: [[{ t: "text", text: "Intro" }], [{ t: "text", text: "second line" }]] })
    expect(blocks[1]).toMatchObject({ items: [[{ text: "one" }], [{ text: "two" }]] })
  })
  it("never produces HTML from note text", () => {
    expect(parseMarkdown("<img src=x onerror=alert(1)>")).toEqual([{ t: "p", lines: [[{ t: "text", text: "<img src=x onerror=alert(1)>" }]] }])
  })
})

describe("toolbar", () => {
  it("wraps the selection", () => {
    expect(wrapSelection("say hi now", 4, 6, "**")).toEqual({ text: "say **hi** now", start: 6, end: 8 })
    expect(wrapSelection("ab", 1, 1, "_")).toEqual({ text: "a__b", start: 2, end: 2 })
  })
  it("turns the selected lines into a list", () => {
    expect(prefixLines("title\neggs\nmilk", 7, 13, "ul").text).toBe("title\n- eggs\n- milk")
    expect(prefixLines("- eggs\n- milk", 0, 13, "ol").text).toBe("1. eggs\n2. milk")
  })
})

it("splits search highlights", () => {
  expect(splitHighlights(`revise ${HL_START}chapter${HL_STOP} 3`)).toEqual([
    { hit: false, text: "revise " },
    { hit: true, text: "chapter" },
    { hit: false, text: " 3" },
  ])
})

it("builds a prefix tsquery from free text", () => {
  expect(toTsQuery("chapter 3")).toBe("'chapter':* & '3':*")
  expect(toTsQuery("  it's (draft)! ")).toBe("'its':* & 'draft':*")
  expect(toTsQuery("!!!")).toBeNull()
})
