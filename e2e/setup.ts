import { writeFileSync } from "node:fs"
import { createTestUser, STATE, USER_FILE } from "./db"

export default async function setup() {
  const { userId, cookie } = await createTestUser()
  writeFileSync(USER_FILE, JSON.stringify({ userId }))
  const expires = Math.floor(Date.now() / 1000) + 24 * 60 * 60
  writeFileSync(
    STATE,
    JSON.stringify({
      cookies: [{ name: "better-auth.session_token", value: cookie, domain: "localhost", path: "/", expires, httpOnly: true, secure: false, sameSite: "Lax" }],
      origins: [],
    }),
  )
}
