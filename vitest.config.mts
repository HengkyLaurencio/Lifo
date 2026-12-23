import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"
import { loadTestEnv } from "./test/env"

loadTestEnv(process.argv.includes("db.test")) // `pnpm test:db` needs a database; the unit tests don't

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts", "extension/**/*.test.ts"],
    testTimeout: 30_000,
  },
})
