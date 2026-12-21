import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig, loadEnv } from "vite"

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url))

export default defineConfig(({ mode }) => {
  const url = loadEnv(mode, path("."), "LIFO_").LIFO_URL ?? (mode === "production" ? undefined : "http://localhost:3000")
  if (!url) throw new Error("Set LIFO_URL in extension/.env.production.local (see extension/.env.example)")
  const origin = new URL(url).origin
  const manifest = {
    manifest_version: 3,
    name: "Lifo New Tab",
    version: "1.0.0",
    description: "Your new tab: the sky, the time, and your Lifo tasks and notes.",
    icons: { 192: "icon-192.png", 512: "icon-512.png" },
    chrome_url_overrides: { newtab: "index.html" },
    // favicon: site icons for quick links come from the browser's own cache
    permissions: ["storage", "favicon"],
    host_permissions: [`${origin}/*`],
  }
  return {
    root: path("."),
    base: "./",
    publicDir: false,
    resolve: { alias: { "@": path("../src") } },
    define: { __LIFO_URL__: JSON.stringify(origin) },
    build: { outDir: process.env.EXT_OUT ?? "dist", emptyOutDir: true, target: "chrome120", modulePreload: false, rolldownOptions: { onwarn: (w, warn) => w.code !== "MODULE_LEVEL_DIRECTIVE" && warn(w) } },
    plugins: [
      tailwindcss(),
      {
        name: "extension-files",
        generateBundle() {
          this.emitFile({ type: "asset", fileName: "manifest.json", source: JSON.stringify(manifest, null, 2) })
          for (const size of [192, 512])
            this.emitFile({ type: "asset", fileName: `icon-${size}.png`, source: readFileSync(path(`../public/icons/icon-${size}.png`)) })
        },
      },
    ],
  }
})
