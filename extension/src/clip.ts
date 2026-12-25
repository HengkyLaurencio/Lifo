import { MAX_TASK_NOTES } from "@/lib/newtab"
import { MAX_BODY } from "@/lib/notes"

/** What the browser says about a right-click (chrome.contextMenus.OnClickData). */
export type Clicked = { selectionText?: string; linkUrl?: string; pageUrl?: string }

// XT-11: all of this was written by the web page. It is saved as text: not read as quick add, and not able to make its own links or images.

/** Never half an emoji at the end. */
const cut = (s: string, max: number) => s.slice(0, max).replace(/[\uD800-\uDBFF]$/, "")
const oneLine = (s = "") => s.replace(/[\p{Cc}\s]+/gu, " ").trim()

/** The link that was clicked, else the page; web addresses only. A longer one than a task can hold is left out: half a link leads nowhere. */
function linkOf({ linkUrl, pageUrl }: Clicked) {
  for (const s of [linkUrl, pageUrl]) {
    const url = s && URL.canParse(s) ? new URL(s) : null
    if (url && /^https?:$/.test(url.protocol) && url.href.length <= MAX_TASK_NOTES) return url
  }
}

/** The selected text, else the page's title, with the link in the notes. null = nothing to save. */
export function clipTask(info: Clicked, pageTitle?: string) {
  const link = linkOf(info)?.href ?? ""
  const title = cut(oneLine(info.selectionText) || oneLine(pageTitle) || link, 500).trim()
  return title ? { title, notes: link } : null
}

/** The page's title, the selected text as a quote, then the link. */
export function clipNote(info: Clicked, pageTitle?: string) {
  const url = linkOf(info)
  // the only Markdown link here is this one; its text is the real host
  const link = url ? `[${url.hostname.replace(/[[\]]/g, "")}](${url.href.replaceAll("(", "%28").replaceAll(")", "%29")})` : ""
  const quote = (info.selectionText ?? "")
    .split(/\r\n?|\n/)
    .map(oneLine)
    .filter(Boolean)
    // "](" is what makes a Markdown link or image; "> " keeps a line from starting a list, a checklist or a photo
    .map((l) => `> ${l.replaceAll("](", "] (")}`)
    .join("\n")
  const title = cut(oneLine(pageTitle), 500).trim()
  const body = [cut(quote, MAX_BODY - link.length - 2), link].filter(Boolean).join("\n\n")
  return title || body ? { title, body } : null
}
