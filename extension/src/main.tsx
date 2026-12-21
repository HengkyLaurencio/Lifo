import { createRoot } from "react-dom/client"
import { Toaster } from "@/components/ui/sonner"
import { App } from "./app"
import { loadStore } from "./store"
import { startSync } from "./sync"

async function start() {
  await loadStore()
  createRoot(document.getElementById("root")!).render(
    <>
      <App />
      <Toaster />
    </>,
  )
  startSync()
}
void start()
