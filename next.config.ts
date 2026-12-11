import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // reuse a visited page for 30 s on back/forward and revisits; server actions still revalidate
  experimental: { staleTimes: { dynamic: 30 } },
  // dev logs print Server Function arguments: that would put PINs and API keys in the terminal
  logging: { serverFunctions: false },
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
