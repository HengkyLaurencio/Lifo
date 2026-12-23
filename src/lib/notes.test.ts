import { describe, expect, it } from "vitest"
import { BODY_START, displayTitle, excerpt, HL_START, imageMarkdown, HL_STOP, parseInline, parseMarkdown, prefixLines, splitHighlights, toggleTask, toTsQuery, wrapSelection, syncOutcome } from "./notes"

describe("titles and excerpts", () => {
  it("are the same from the part of the body that lists load (PRF-03)", () => {
    const link = "- [x] **eggs** and [milk](https://shop.example/a/long/path?with=a-query-string-that-is-long)\n"
    for (const body of [link.repeat(500), `${imageMarkdown("x".repeat(36))}\n\n`.repeat(10) + "word ".repeat(5000), "One line without a break ".repeat(4000), "short"])
      for (const title of [null, "Shopping"]) {
        const start = body.slice(0, BODY_START)
        expect([displayTitle(title, start), excerpt(title, start)]).toEqual([displayTitle(title, body), excerpt(title, body)])
      }
  })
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

describe("checklists (NT-08)", () => {
  const md = "Groceries\n- [ ] eggs\n- [x] **milk**\n- bread"
  it("parses checklist lines apart from bullets", () => {
    const [, task, ul] = parseMarkdown(md)
    expect(task).toEqual({
      t: "task",
      items: [
        { checked: false, text: "eggs", parts: [{ t: "text", text: "eggs" }], line: 1 },
        { checked: true, text: "**milk**", parts: [{ t: "b", text: "milk" }], line: 2 },
      ],
    })
    expect(ul.t).toBe("ul")
  })
  it("toggles one line", () => {
    expect(toggleTask(md, 1)).toBe("Groceries\n- [x] eggs\n- [x] **milk**\n- bread")
    expect(toggleTask(md, 2)).toBe("Groceries\n- [ ] eggs\n- [ ] **milk**\n- bread")
    expect(toggleTask(md, 3)).toBe(md)
  })
  it("the toolbar turns lines into checklist items", () => {
    expect(prefixLines("eggs\n- milk", 0, 11, "task").text).toBe("- [ ] eggs\n- [ ] milk")
    expect(prefixLines("- [x] eggs", 0, 10, "ul").text).toBe("- eggs")
  })
  it("excerpts drop the boxes", () => {
    expect(excerpt("List", "- [ ] eggs\n- [x] milk")).toBe("eggs milk")
  })
})

describe("images (NT-11)", () => {
  const id = "01a258a9-135d-7cf2-93d1-b438ac2b3ebb"
  it("renders only the note's own photos", () => {
    expect(parseMarkdown(`Board\n![photo](/api/note-images/${id})`)).toEqual([
      { t: "p", lines: [[{ t: "text", text: "Board" }]] },
      { t: "img", alt: "photo", src: `/api/note-images/${id}` },
    ])
    expect(parseMarkdown("![x](https://tracker.example/p.gif)")[0].t).toBe("p")
  })
  it("leaves images out of titles and excerpts", () => {
    expect(displayTitle(null, `![photo](/api/note-images/${id})\nWhiteboard`)).toBe("Whiteboard")
  })
})

describe("syncOutcome (OFF-05): a note edited on two devices", () => {
  const at = new Date("2026-12-08T10:00:00.123Z")
  const cur = { title: "Ideas", body: "from the phone", updatedAt: at, deletedAt: null }
  const edit = { title: "Ideas", body: "from the laptop", base: at.toISOString() }
  it("saves over the version the edit started from", () => expect(syncOutcome(cur, edit)).toBe("save"))
  it("keeps both when the note changed meanwhile", () => {
    expect(syncOutcome(cur, { ...edit, base: "2026-12-08T09:00:00.000Z" })).toBe("copy")
    expect(syncOutcome(cur, { ...edit, base: "" })).toBe("copy") // a draft from before versions were kept
    expect(syncOutcome({ ...cur, deletedAt: at }, edit)).toBe("copy")
  })
  it("knows its own earlier text when that answer never arrived", () =>
    expect(syncOutcome(cur, { ...edit, base: "2026-12-08T09:00:00.000Z", sent: [{ title: "Ideas ", body: "from the phone" }] })).toBe("save"))
  it("has nothing to do for the same text, or an emptied note that changed", () => {
    expect(syncOutcome(cur, { ...edit, body: "from the phone", base: "" })).toBe("none")
    expect(syncOutcome(cur, { title: "", body: " ", base: "" })).toBe("none")
  })
})

describe("underscores inside words (NOT-01)", () => {
  it("are kept as written", () => {
    expect(parseInline("run foo_bar_baz and __a__ or a__b__c")).toEqual([
      { t: "text", text: "run foo_bar_baz and " },
      { t: "b", text: "a" },
      { t: "text", text: " or a__b__c" },
    ])
    expect(displayTitle(null, "foo_bar_baz.ts")).toBe("foo_bar_baz.ts")
  })
  it("still mark italics at word edges", () => {
    expect(parseInline("(_foo_bar_)")).toEqual([{ t: "text", text: "(" }, { t: "i", text: "foo_bar" }, { t: "text", text: ")" }])
    expect(displayTitle(null, "_an_ __old__ note")).toBe("an old note")
  })
})
