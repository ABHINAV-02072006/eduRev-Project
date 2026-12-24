import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { ToastProvider } from "@/lib/toast";
import { PwaSetup } from "@/components/pwa/pwa-setup";

// U1: self-hosted at build time by next/font (no request to Google from the browser, so the CSP stays 'self').
// If a font can't load, the system fallbacks in globals.css take over; scripts Inter lacks (e.g. Devanagari in a
// name) fall through to the system fonts listed there.
const sans = Inter({ subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], display: "swap", variable: "--font-mono", weight: ["500", "700"] });

export const metadata: Metadata = {
  title: {
    default: "REVALANCHE",
    template: "%s · REVALANCHE",
  },
  description: "REVALANCHE Student Earning & Venture Tracking Operations OS",
  // Installable app (docs/modules/pwa.md): app/manifest.ts, the Apple home-screen icon and full-screen mode on iOS
  applicationName: "REVALANCHE",
  appleWebApp: { capable: true, title: "REVALANCHE", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#30343B",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html className={`${sans.variable} ${mono.variable}`} lang="en" suppressHydrationWarning>
      <head>
        {/* Paints the saved theme on the first frame (workspace pages only; login and the public trust pages stay light) */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem("revalanche-theme")==="dark"&&!/^\\/(login|verify|certificate|feedback)(\\/|$)/.test(location.pathname))document.documentElement.dataset.theme="dark"}catch(e){}`,
          }}
        />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>{children}</ToastProvider>
          <PwaSetup />
        </AuthProvider>
      </body>
    </html>
  );
}
