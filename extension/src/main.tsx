import { createRoot } from "react-dom/client"
import { toast } from "sonner"
import { Toaster } from "@/components/ui/sonner"
import { App } from "./app"
import { loadStore } from "./store"
import { speakWith, startSync } from "./sync"

async function start() {
  speakWith(toast)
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
