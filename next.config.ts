import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // reuse a visited page for 30 s on back/forward and revisits; server actions still revalidate
  experimental: { staleTimes: { dynamic: 30 } },
  // dev logs print Server Function arguments: that would put PINs and API keys in the terminal
  logging: { serverFunctions: false },
  poweredByHeader: false,
  // shortcut: the CSP only covers framing, plugins and <base>; add script-src once inline scripts carry nonces (try it report-only first)
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      ],
    },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
