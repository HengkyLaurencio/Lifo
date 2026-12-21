import { fileURLToPath } from "node:url"
import { config } from "dotenv"
import { defineConfig } from "vitest/config"

config({ path: ".env.local", quiet: true })

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    include: ["src/**/*.test.ts", "extension/**/*.test.ts"],
    testTimeout: 30_000,
  },
})
