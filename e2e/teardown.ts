import { readFileSync, rmSync } from "node:fs"
import { deleteTestUser, STATE, USER_FILE } from "./db"

export default async function teardown() {
  const { userId } = JSON.parse(readFileSync(USER_FILE, "utf8")) as { userId: string }
  await deleteTestUser(userId)
  rmSync(USER_FILE, { force: true })
  rmSync(STATE, { force: true })
}
