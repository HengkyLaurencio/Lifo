import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Suspense } from "react";
import { InlineScript } from "@/components/inline-script";
import { KeyboardViewport } from "@/components/keyboard-viewport";
import { ServiceWorkerRegister } from "@/components/sw-register";
import { ThemeColor } from "@/components/theme-color";
import { Toaster } from "@/components/ui/sonner";
import { MOOD_SCRIPT } from "@/lib/mood";
import "./globals.css";

// variable font: one file for every weight from 300 to 600
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Lifo",
  description: "Tasks, agenda, money, subscriptions and notes on one screen.",
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Lifo", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  // Android: the keyboard shrinks the layout, so bottom bars and sheets sit above it (iOS: KeyboardViewport)
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef3f2" },
    { media: "(prefers-color-scheme: dark)", color: "#0d1520" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${figtree.variable} h-full`}>
      <body className="min-h-full">
        {/* before next-themes' own script: picks the sky and the Auto theme before the first paint */}
        <InlineScript html={MOOD_SCRIPT} />
        <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <Toaster />
          <ServiceWorkerRegister />
          <KeyboardViewport />
          <Suspense>
            <ThemeColor />
          </Suspense>
        </ThemeProvider>
      </body>
    </html>
  );
}
