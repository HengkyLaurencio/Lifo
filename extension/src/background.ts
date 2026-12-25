import { formatDue, todayIn } from "@/lib/dates"
import { parseQuickAdd } from "@/lib/quick-add"
import { clipNote, clipTask } from "./clip"
import type { Change } from "./queue"
import { get, loadStore } from "./store"
import { newTask, send, speakWith } from "./sync"
import { deviceZone } from "./use-now"

// The worker: saving from any page (XT-11) and from the address bar (XT-12). It only wakes for an event of the user's; it sets no timers.
// Listeners are added here at the top, or a worker that was asleep would miss the event that woke it.

const notify = (title: string, message: string) =>
  void chrome.notifications.create({ type: "basic", iconUrl: chrome.runtime.getURL("icon-192.png"), title, message })
speakWith({ error: (text) => notify("Lifo", text), info: (text) => notify("Lifo", text) })

async function save(change: Change, done: string, name: string) {
  const result = await send(change)
  if (result === "sent") notify(done, name)
  // without a code Lifo just refused it: that message is already on screen, and the change is kept
  else if (result === "waiting" && get().code) notify("Saved, will be sent later", name)
}

/** Fresh from storage every time: a sleeping worker hears nothing from the open tabs. */
async function connected() {
  await loadStore()
  if (get().code) return true
  notify("Connect Lifo first", "Open a new tab and connect Lifo in its settings. Nothing was saved.")
  return false
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    const contexts: chrome.contextMenus.CreateProperties["contexts"] = ["page", "selection", "link"]
    chrome.contextMenus.create({ id: "task", title: "Add to Lifo as task", contexts })
    chrome.contextMenus.create({ id: "note", title: "Add to Lifo as note", contexts })
  })
})

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!(await connected())) return
  const [key, id] = [crypto.randomUUID(), crypto.randomUUID()]
  if (info.menuItemId === "task") {
    const task = clipTask(info, tab?.title)
    if (task) return save({ op: "save-task", key, id, ...task }, "Saved to Inbox", task.title)
  } else {
    const note = clipNote(info, tab?.title)
    // at: 0 = nobody is typing in it, so it doesn't wait
    if (note) return save({ op: "save-note", key, id, at: 0, base: null, copyId: crypto.randomUUID(), ...note }, "Saved to Notes", note.title || "New note")
  }
  notify("Nothing to save", "This page has no title, link or selected text.")
})

chrome.omnibox.setDefaultSuggestion({ description: "Add a task to Lifo: %s" })
chrome.omnibox.onInputEntered.addListener(async (input) => {
  if (!(await connected())) return
  const text = input.slice(0, 600)
  const today = todayIn(get().snapshot?.timezone ?? deviceZone())
  const p = parseQuickAdd(text, today)
  if (!p.title) return notify("Add a title", "For example: lifo buy milk tomorrow")
  await save(newTask(text), `Added for ${formatDue(p.dueDate ?? today, p.dueTime, today)}`, p.title)
})
