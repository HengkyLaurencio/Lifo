// Notes are Markdown (NT-02: **bold**, _italic_, - lists, 1. lists, [links](https://…)).
// The parser returns plain data that React renders, so note text can never become HTML.

export const MAX_BODY = 100_000

// an underscore inside a word (foo_bar) is text, not formatting (NOT-01)
const MD_MARKS = /(\*\*|\*|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])|`|^#+\s+|^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s?)?)/gmu

/** Markdown → plain text for titles and excerpts. */
export function plain(md: string) {
  return md.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(MD_MARKS, "")
}

/** Empty title → the first non-empty line of the body. */
export function displayTitle(title: string | null, body: string) {
  const t = title?.trim()
  if (t) return t
  const line = body.split("\n").find((l) => plain(l).trim())
  return line ? plain(line).trim().slice(0, 80) : "Untitled"
}

/**
 * Lists load only this much of each body (`left(body, …)`): far more than a title and an excerpt use.
 * shortcut: a note that starts with some 25 photos or 2,000 blanks gets a shorter excerpt; load more if that shows up.
 */
export const BODY_START = 2000

/** Card preview: the body as one line of plain text, minus the line used as the title. */
export function excerpt(title: string | null, body: string) {
  const lines = body.split("\n").filter((l) => plain(l).trim())
  return (title?.trim() ? lines : lines.slice(1)).map(plain).join(" ").replace(/\s+/g, " ").trim().slice(0, 240)
}

export type Inline = { t: "text" | "b" | "i"; text: string } | { t: "link"; text: string; href: string }
export type Task = { checked: boolean; text: string; parts: Inline[]; line: number }
export type Block =
  | { t: "p"; lines: Inline[][] }
  | { t: "ul" | "ol"; items: Inline[][] }
  | { t: "task"; items: Task[] }
  | { t: "img"; alt: string; src: string }

/** NT-08: a checklist line, "- [ ] eggs" / "- [x] eggs". */
/** NT-11: only photos stored with the note, never outside URLs (no tracking pixels). */
const IMAGE_LINE = /^\s*!\[([^\]]*)\]\((\/api\/note-images\/[0-9a-f-]{36})\)\s*$/i
export const imageMarkdown = (id: string) => `![photo](/api/note-images/${id})`
const TASK_LINE = /^(\s*[-*+]\s+)\[( |x|X)\]\s?(.*)$/

const SAFE_URL = /^(https?:\/\/|mailto:)/i

export function parseInline(s: string): Inline[] {
  const out: Inline[] = []
  const re = /\*\*(.+?)\*\*|(?<![\p{L}\p{N}_])__(.+?)__(?![\p{L}\p{N}_])|\*(.+?)\*|(?<![\p{L}\p{N}_])_(.+?)_(?![\p{L}\p{N}_])|\[([^\]]+)\]\(([^)\s]+)\)/gu
  let last = 0
  for (const m of s.matchAll(re)) {
    if (m.index > last) out.push({ t: "text", text: s.slice(last, m.index) })
    if (m[1] ?? m[2]) out.push({ t: "b", text: (m[1] ?? m[2])! })
    else if (m[3] ?? m[4]) out.push({ t: "i", text: (m[3] ?? m[4])! })
    else out.push(SAFE_URL.test(m[6]) ? { t: "link", text: m[5], href: m[6] } : { t: "text", text: m[5] })
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ t: "text", text: s.slice(last) })
  return out
}

/** Paragraphs and bulleted/numbered lists; blank lines separate blocks. */
export function parseMarkdown(md: string): Block[] {
  const blocks: Block[] = []
  for (const [n, line] of md.split("\n").entries()) {
    const img = line.match(IMAGE_LINE)
    if (img) {
      blocks.push({ t: "img", alt: img[1], src: img[2] })
      continue
    }
    const task = line.match(TASK_LINE)
    if (task) {
      const item = { checked: task[2] !== " ", text: task[3], parts: parseInline(task[3]), line: n }
      const last = blocks.at(-1)
      if (last?.t === "task") last.items.push(item)
      else blocks.push({ t: "task", items: [item] })
      continue
    }
    const ul = line.match(/^\s*[-*+]\s+(.*)$/)
    const ol = line.match(/^\s*\d+\.\s+(.*)$/)
    const last = blocks.at(-1)
    if (ul || ol) {
      const t = ul ? "ul" : "ol"
      const item = parseInline((ul ?? ol)![1])
      if (last?.t === t) last.items.push(item)
      else blocks.push({ t, items: [item] })
    } else if (!line.trim()) {
      blocks.push({ t: "p", lines: [] }) // a break; empty paragraphs are dropped below
    } else if (last?.t === "p" && last.lines.length) {
      last.lines.push(parseInline(line))
    } else {
      blocks.push({ t: "p", lines: [parseInline(line)] })
    }
  }
  return blocks.filter((b) => b.t !== "p" || b.lines.length)
}

/** Toolbar: wrap the selection in a mark ("**", "_"); with no selection, insert an empty pair. */
export function wrapSelection(text: string, start: number, end: number, mark: string) {
  const inner = text.slice(start, end)
  return {
    text: text.slice(0, start) + mark + inner + mark + text.slice(end),
    start: start + mark.length,
    end: end + mark.length,
  }
}

/** Toolbar: prefix every line touched by the selection ("- " or numbered "1. ", "2. "…). */
export function prefixLines(text: string, start: number, end: number, kind: "ul" | "ol" | "task") {
  const from = text.lastIndexOf("\n", start - 1) + 1
  const to = end > start && text[end - 1] === "\n" ? end - 1 : end
  const lineEnd = text.indexOf("\n", to)
  const stop = lineEnd === -1 ? text.length : lineEnd
  const lines = text.slice(from, stop).split("\n")
  const mark = (i: number) => (kind === "ul" ? "- " : kind === "task" ? "- [ ] " : `${i + 1}. `)
  const next = lines.map((l, i) => mark(i) + l.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s?)?/, "")).join("\n")
  return { text: text.slice(0, from) + next + text.slice(stop), start: from, end: from + next.length }
}

/** Search highlights come back from ts_headline between these two control characters. */
export const HL_START = "\u0002"
export const HL_STOP = "\u0003"

export function splitHighlights(s: string) {
  return s.split(new RegExp(`(${HL_START}[^${HL_STOP}]*${HL_STOP})`)).map((part) =>
    part.startsWith(HL_START) ? { hit: true, text: part.slice(1, -1) } : { hit: false, text: part },
  )
}

/** NT-05: "chapter 3" → 'chapter':* & '3':* (prefix match on every word; punctuation dropped). */
export function toTsQuery(q: string) {
  const words = q
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean)
    .slice(0, 8)
  return words.length ? words.map((w) => `'${w}':*`).join(" & ") : null
}


/** NT-08: tick or untick the checklist item on line `n`. */
export function toggleTask(md: string, n: number) {
  const lines = md.split("\n")
  const m = lines[n]?.match(TASK_LINE)
  if (!m) return md
  lines[n] = `${m[1]}[${m[2] === " " ? "x" : " "}] ${m[3]}`
  return lines.join("\n")
}

/** NT-12: starting points for a new note. Event notes start from Meeting. */
export const NOTE_TEMPLATES = {
  meeting: "**Agenda**\n- \n\n**Notes**\n- \n\n**Action items**\n- [ ] ",
  class: "**Topic**\n\n**Key points**\n- \n\n**Questions**\n- ",
  checklist: "- [ ] ",
} as const
export type NoteTemplate = keyof typeof NOTE_TEMPLATES

type Text = { title: string; body: string }
const titleOf = (t: { title: string }) => t.title.trim() || null

/**
 * What to do with an edit of an existing note. `base`: the version (updatedAt) it started from; `sent`: earlier texts
 * of the same edit that may have arrived already. "copy": the note changed or was deleted meanwhile, so both texts are kept.
 */
export function syncOutcome(
  cur: { title: string | null; body: string; updatedAt: Date; deletedAt: Date | null } | undefined,
  edit: Text & { base: string | null; sent?: Text[] },
): "none" | "save" | "copy" {
  const title = titleOf(edit)
  if (cur && cur.title === title && cur.body === edit.body) return "none"
  const ours = cur && ((!!edit.base && cur.updatedAt.getTime() === Date.parse(edit.base)) || edit.sent?.some((s) => titleOf(s) === cur.title && s.body === cur.body))
  if (cur && !cur.deletedAt && ours) return "save"
  return title || edit.body.trim() ? "copy" : "none"
}
