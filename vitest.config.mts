import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"
import { loadTestEnv } from "./test/env"

// `pnpm test:db` and a single *.db.test.ts file need a database; the unit tests don't (`pnpm test` names the pattern only to exclude it)
loadTestEnv(process.argv.some((a) => a === "db.test" || (a.endsWith(".db.test.ts") && !a.includes("*"))))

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
