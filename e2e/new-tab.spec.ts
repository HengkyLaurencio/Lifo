// The new tab extension (XT), built and loaded in Chromium, against the dev server.
import { execSync } from "node:child_process"
import { resolve } from "node:path"
import { hash } from "@node-rs/argon2"
import { type BrowserContext, chromium, type Page } from "@playwright/test"
import { and, eq } from "drizzle-orm"
import { db, withUser } from "@/db"
import { allowedEmails, extensionTokens, notes, tasks, users } from "@/db/schema"
import { expect, test } from "./fixtures"

const DIST = resolve("extension/dist-e2e")
const PIN = "482913"

test.skip(({ isMobile }) => isMobile, "extensions are desktop only")
test.describe.configure({ mode: "serial" })

let ext: BrowserContext
let email = ""

test.beforeAll(async ({}, info) => {
  if (info.project.name !== "desktop") return
  execSync("pnpm ext:build --mode development", { env: { ...process.env, EXT_OUT: "dist-e2e" }, stdio: "pipe" })
  ext = await chromium.launchPersistentContext(info.outputPath("profile"), {
    // the full browser: the headless shell has no extensions. EXT_BROWSER runs the same tests in another Chromium, e.g. Helium
    ...(process.env.EXT_BROWSER ? { executablePath: process.env.EXT_BROWSER } : { channel: "chromium" }),
    ignoreDefaultArgs: ["--disable-extensions"],
    viewport: { width: 1440, height: 900 },
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
  })
  ext.setDefaultTimeout(8000)
})
test.beforeEach(async ({ userId }) => {
  if (email) return
  const [u] = await db.update(users).set({ pinHash: await hash(PIN) }).where(eq(users.id, userId)).returning({ email: users.email })
  email = u.email
  await db.insert(allowedEmails).values({ email })
})
test.afterAll(async () => {
  await ext?.close()
  if (!email) return
  await db.update(users).set({ pinHash: "e2e-no-pin" }).where(eq(users.email, email))
  await db.delete(allowedEmails).where(eq(allowedEmails.email, email))
})

async function newTab() {
  const page = await ext.newPage()
  await page.goto("chrome://newtab")
  return page
}
/** Every call this page makes to Lifo. */
function calls(page: Page) {
  const seen: string[] = []
  page.on("request", (r) => {
    if (r.url().includes("/api/newtab")) seen.push((r.postDataJSON() as { op: string }).op)
  })
  return seen
}
const taskOf = (userId: string, title: string) => withUser(userId, (tx) => tx.select().from(tasks).where(eq(tasks.title, title)))
const noteTexts = (userId: string) => withUser(userId, (tx) => tx.select().from(notes)).then((r) => r.map((n) => n.body))

test("works without Lifo: clock and settings", async () => {
  await ext.setOffline(true)
  const page = await newTab()
  await expect(page.getByRole("search")).toBeVisible()
  await expect(page.getByText(/Good (morning|afternoon|evening)/)).toBeVisible()
  await page.getByRole("button", { name: "Settings" }).click()
  const panel = page.getByRole("dialog")
  await panel.locator("summary", { hasText: "Clock" }).click()
  await panel.getByRole("switch", { name: "Seconds" }).click()
  await panel.getByLabel("Add a widget").selectOption("quote")
  await panel.getByRole("button", { name: "Add", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("time")).toHaveText(/^\d\d:\d\d:\d\d$/)
  await page.reload()
  await expect(page.getByRole("time")).toHaveText(/^\d\d:\d\d:\d\d$/)
  await expect(page.getByRole("figure")).toContainText("proverb")
  await page.close()
  await ext.setOffline(false)
})

test("connects with the PIN from Settings", async ({ page }, info) => {
  await page.goto("/settings")
  await page.getByRole("button", { name: "Connect new tab" }).click()
  await page.getByLabel("Browser name").fill("Playwright")
  await page.getByLabel("PIN", { exact: true }).fill(PIN)
  const code = await page.getByRole("textbox", { name: "Connection code" }).inputValue()
  expect(code).toMatch(/^lifo_nt_/)

  await page.screenshot({ path: info.outputPath("code.png") })
  await page.keyboard.press("Escape")
  await page.locator("#new-tab").screenshot({ path: info.outputPath("settings-card.png") })

  const tab = await newTab()
  await tab.getByRole("button", { name: "Settings" }).click()
  await tab.getByLabel("Connection code").fill("lifo_nt_wrong")
  await tab.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(tab.getByRole("alert")).toContainText("doesn't work", { timeout: 20_000 }) // the dev server compiles the route first
  await tab.getByLabel("Connection code").fill(code)
  await tab.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(tab.getByText(/^Connected/)).toBeVisible()
  await tab.keyboard.press("Escape")
  await expect(tab.getByRole("region", { name: "Todo" })).toBeVisible()
  await expect(tab.getByText(/Good \w+, E2E/)).toBeVisible()
  await tab.close()
})

test("tasks go both ways", async ({ page, userId }) => {
  const title = `From new tab ${Date.now() % 100000}`
  const tab = await newTab()
  await tab.getByLabel("New task").fill(`${title} !2`)
  await tab.getByLabel("New task").press("Enter")
  await expect(tab.getByRole("checkbox", { name: title })).toBeVisible()
  await page.goto("/todo?view=today")
  await expect(page.getByText(title)).toBeVisible()

  const back = `From Lifo ${Date.now() % 100000}`
  await page.getByRole("textbox", { name: "New task" }).fill(`${back} today`)
  await page.getByRole("textbox", { name: "New task" }).press("Enter")
  await expect.poll(async () => (await taskOf(userId, back)).length).toBe(1) // on screen before it is saved
  await tab.getByRole("button", { name: "Refresh from Lifo" }).click()
  await tab.getByRole("checkbox", { name: back }).check()
  await expect.poll(async () => (await taskOf(userId, back))[0]?.status).toBe("done")
  await tab.close()
})

test("a task added offline is sent once, on return", async ({ userId }) => {
  const title = `Offline ${Date.now() % 100000}`
  const tab = await newTab()
  await expect(tab.getByRole("region", { name: "Todo" })).toBeVisible()
  await ext.setOffline(true)
  await tab.getByLabel("New task").fill(title)
  await tab.getByLabel("New task").press("Enter")
  await expect(tab.getByRole("status")).toContainText("can't be reached")
  await tab.reload()
  await expect(tab.getByRole("checkbox", { name: title })).toBeVisible()
  await ext.setOffline(false)
  await expect.poll(async () => (await taskOf(userId, title)).length, { timeout: 15_000 }).toBe(1)
  await tab.reload()
  await expect(tab.getByRole("checkbox", { name: title })).toBeVisible()
  expect(await taskOf(userId, title)).toHaveLength(1)
  await tab.close()
})

test("notes: written here, sent when the page closes, both kept on a conflict", async ({ userId }, info) => {
  const tab = await newTab()
  await tab.getByRole("button", { name: "New note" }).click()
  await tab.getByLabel("Note title").fill("Shopping")
  await tab.getByLabel("Note text").fill("- [ ] eggs\n- [ ] milk")
  await tab.goto("about:blank") // long before the 10 seconds are over
  await expect.poll(() => noteTexts(userId)).toContain("- [ ] eggs\n- [ ] milk")

  await tab.goto("chrome://newtab")
  await tab.getByRole("checkbox", { name: "eggs" }).check()
  await expect.poll(() => noteTexts(userId), { timeout: 20_000 }).toContain("- [x] eggs\n- [ ] milk")
  await tab.screenshot({ path: info.outputPath("connected.png") })

  // changed in Lifo while the new tab still shows the old text
  await tab.getByRole("button", { name: "Edit note" }).click()
  await withUser(userId, (tx) => tx.update(notes).set({ body: "from the phone", updatedAt: new Date() }).where(eq(notes.title, "Shopping")))
  await tab.getByLabel("Note text").fill("from the new tab")
  await expect(tab.getByText("saved as a copy")).toBeVisible({ timeout: 20_000 })
  await expect(tab.getByLabel("Note text")).toHaveValue("from the phone")
  expect((await noteTexts(userId)).sort()).toEqual(expect.arrayContaining(["from the new tab", "from the phone"]))
  await tab.close()
})

test("opening again asks Lifo at most every 30 seconds", async () => {
  const first = await newTab()
  await first.getByRole("button", { name: "Refresh from Lifo" }).click()
  await expect(first.getByRole("button", { name: "Refresh from Lifo" })).toBeEnabled()
  await first.close()
  const tab = await ext.newPage()
  const seen = calls(tab)
  await tab.goto("chrome://newtab")
  await expect(tab.getByRole("region", { name: "Todo" })).toBeVisible()
  await tab.waitForTimeout(1500)
  expect(seen).toEqual([])
  await tab.close()
})

test("links, weather and import", async ({}, info) => {
  await ext.route("https://api.open-meteo.com/**", (r) => r.fulfill({ status: 500 }))
  await ext.route("https://links.test/**", (r) => r.fulfill({ body: "opened" }))
  const tab = await newTab()
  await tab.getByRole("button", { name: "Settings" }).click()
  const file = (widgets: object[]) => ({ name: "s.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ app: "lifo-new-tab", version: 1, widgets })) })
  await tab.getByLabel("Settings file").setInputFiles(file([{ type: "nope" }]))
  await expect(tab.getByText("Nothing changed")).toBeVisible()
  await tab.getByLabel("Settings file").setInputFiles(
    file([
      { id: "l", type: "links", at: "middle-center", size: "m", links: [{ name: "One", url: "https://links.test/1" }] },
      { id: "w", type: "weather", at: "top-left", size: "m", place: { name: "Jakarta", lat: -6.2, lon: 106.8 }, unit: "celsius" },
      { id: "t", type: "todo", at: "bottom-left", size: "m", done: true },
    ]),
  )
  await expect(tab.getByText("Settings imported")).toBeVisible()
  await tab.keyboard.press("Escape")
  await expect(tab.getByText("The weather isn't available")).toBeVisible()
  await expect(tab.getByRole("region", { name: "Todo" })).toBeVisible()
  await tab.screenshot({ path: info.outputPath("links.png") })
  await tab.getByLabel("New task").press("1")
  await expect(tab.getByLabel("New task")).toHaveValue("1")
  await tab.getByLabel("New task").fill("")
  await tab.getByLabel("New task").blur()
  await tab.keyboard.press("1")
  await expect(tab).toHaveURL("https://links.test/1")
  await tab.close()
})

test("a revoked browser asks to connect again", async ({ page, userId }) => {
  await page.goto("/settings")
  await page.getByRole("button", { name: "Revoke Playwright" }).click()
  await expect(page.getByText("Playwright disconnected")).toBeVisible()
  expect(await db.select().from(extensionTokens).where(and(eq(extensionTokens.userId, userId)))).toEqual([])
  const tab = await newTab()
  await tab.getByRole("button", { name: "Refresh from Lifo" }).click()
  await expect(tab.getByText("Connect Lifo in settings to see your tasks.")).toBeVisible()
  await tab.close()
})

// From here on the browser's clock is a fake one, for every page: keep these last.
test("standby: a page left open for two hours calls nobody", async () => {
  const code = `lifo_nt_${"s".repeat(43)}`
  const tab = await newTab()
  await tab.evaluate((c) => chrome.storage.local.set({ code: c, syncedAt: Date.now(), snapshot: { version: "1", day: "2026-12-21", timezone: "Asia/Jakarta", name: "E2E", tasks: [], notes: [] } }), code)
  await tab.clock.install()
  await tab.reload()
  await expect(tab.getByRole("region", { name: "Todo" })).toBeVisible()
  const seen: string[] = []
  tab.on("request", (r) => seen.push(r.url()))
  await tab.clock.runFor(2 * 60 * 60_000)
  expect(seen).toEqual([])
  await tab.close()
})

test("follows the time of day", async ({}, info) => {
  const page = await newTab()
  for (const [mood, hour] of [["day", 10], ["dusk", 18], ["night", 22]] as const) {
    await page.clock.setFixedTime(new Date(2026, 11, 21, hour))
    await page.reload()
    await expect(page.locator("html")).toHaveAttribute("data-mood", mood)
    await page.screenshot({ path: info.outputPath(`${mood}.png`) })
  }
  await page.close()
})
