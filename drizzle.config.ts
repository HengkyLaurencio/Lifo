import { config } from "dotenv"
import { defineConfig } from "drizzle-kit"

config({ path: ".env.local", quiet: true })

// Migrations use the owner role (not lifo_app); direct connection, not the pooler.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  casing: "snake_case",
  dbCredentials: { url: process.env.DATABASE_URL_OWNER! },
  entities: { roles: true },
  strict: true,
  verbose: true,
})
