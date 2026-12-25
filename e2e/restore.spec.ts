// AC-29: export, lose a task, and get it back from the ZIP.
import { hash } from "@node-rs/argon2"
import { eq } from "drizzle-orm"
import { db, withUser } from "@/db"
import { taskLists, tasks, users, userSettings } from "@/db/schema"
import { expect, test } from "./fixtures"

const PIN = "135790"

test("restores what is missing from an exported ZIP", async ({ page, userId }, info) => {
  test.slow() // hashes the PIN three times and compiles two routes on the dev server
  const title = `Lost ${info.project.name} ${Date.now() % 100000}`
  await db.update(users).set({ pinHash: await hash(PIN) }).where(eq(users.id, userId))
  const id = await withUser(userId, async (tx) => {
    const [inbox] = await tx.select().from(taskLists).where(eq(taskLists.isInbox, true))
    const [t] = await tx.insert(tasks).values({ userId, listId: inbox.id, title, position: 99 }).returning()
    return t.id
  })
  const saved = () => withUser(userId, (tx) => tx.select({ title: tasks.title }).from(tasks).where(eq(tasks.id, id)))
  const dialog = page.getByRole("dialog")
  const typePin = () => dialog.getByLabel("PIN", { exact: true }).fill(PIN)
  try {
    await page.goto("/settings#data")
    const data = page.locator("#data")
    const download = page.waitForEvent("download")
    await expect(async () => {
      await data.getByRole("button", { name: "Export" }).click()
      await expect(dialog).toBeVisible({ timeout: 1000 })
    }).toPass()
    await typePin()
    const zip = info.outputPath("backup.zip")
    await (await download).saveAs(zip)
    await expect(dialog).toBeHidden()

    await withUser(userId, (tx) => tx.delete(tasks).where(eq(tasks.id, id)))
    await data.getByRole("button", { name: "Restore" }).click()
    const file = dialog.getByLabel("Backup file")
    await file.setInputFiles({ name: "other.zip", mimeType: "application/zip", buffer: Buffer.from("not a zip") })
    await expect(dialog.getByRole("alert")).toContainText("This file can't be read")
    await file.setInputFiles(zip)
    await typePin()
    await expect(dialog.getByText("1 task", { exact: true })).toBeVisible({ timeout: 30_000 })
    expect(await saved()).toEqual([]) // the preview saves nothing
    await page.screenshot({ path: info.outputPath("restore.png") })
    await dialog.getByRole("button", { name: "Restore", exact: true }).click()
    await expect(page.getByText("Backup restored")).toBeVisible({ timeout: 30_000 })
    expect(await saved()).toEqual([{ title }])

    // the same file again has nothing to add
    await data.getByRole("button", { name: "Restore" }).click()
    await file.setInputFiles(zip)
    await typePin()
    await expect(dialog.getByText("Everything in this backup is already here.")).toBeVisible({ timeout: 30_000 })
  } finally {
    await db.update(users).set({ pinHash: "e2e-no-pin" }).where(eq(users.id, userId))
    await withUser(userId, async (tx) => {
      await tx.delete(tasks).where(eq(tasks.id, id))
      await tx.update(userSettings).set({ lastExportAt: null }).where(eq(userSettings.userId, userId))
    })
  }
})
