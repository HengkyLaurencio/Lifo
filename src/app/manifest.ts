import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lifo",
    short_name: "Lifo",
    description: "Tasks, agenda, money, subscriptions and notes on one screen.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0f171b",
    theme_color: "#2f6f86",
    // AC-21: long-press the app icon; QuickAdd opens the form from ?add=
    shortcuts: [
      { name: "Add task", url: "/?add=task", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Log transaction", url: "/?add=transaction", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Add event", url: "/?add=event", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
    // AC-21: text, links and photos shared from other apps; public/sw.js keeps them for /share
    share_target: {
      action: "/share",
      method: "POST",
      enctype: "multipart/form-data",
      params: { title: "title", text: "text", url: "url", files: [{ name: "photo", accept: ["image/*"] }] as never },
    },
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
