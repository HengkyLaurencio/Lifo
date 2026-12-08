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
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }
}
