import { config } from "dotenv"

type Env = Record<string, string>
/** Everything that holds data. Empty counts as set, so Next.js won't fill it in from .env.local. */
const DATA = ["DATABASE_URL", "DATABASE_URL_OWNER", "KV_REST_API_URL", "KV_REST_API_TOKEN"]

export function testEnv(app: Env, test: Env, needsDatabase: boolean): Env {
  if (needsDatabase && !test.DATABASE_URL)
    throw new Error("These tests write to a database. Put the DATABASE_URL of a development database in .env.test.local first (README, Scripts). Never use production.")
  return { ...app, ...Object.fromEntries(DATA.map((k) => [k, ""])), ...test }
}

/** Secrets come from .env.local; the database must be named separately in .env.test.local, because tests write to it (SEC-06). */
export function loadTestEnv(needsDatabase: boolean) {
  const read = (path: string) => config({ path, quiet: true, processEnv: {} }).parsed ?? {}
  const env = testEnv(read(".env.local"), read(".env.test.local"), needsDatabase)
  Object.assign(process.env, env)
  return env
}
