import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SwRegister } from "@/components/SwRegister";
import "./globals.css";

// Skrifttypen ligger i repoet og serveres af appen selv – ingen tredjeparts-fonts.
const serif = localFont({
  src: [
    { path: "../../assets/fonts/fraunces-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../../assets/fonts/fraunces-latin-400-italic.woff2", weight: "400", style: "italic" },
    { path: "../../assets/fonts/fraunces-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-serif",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Guldkorn",
  description: "Familiens guldkorn – citater og billeder.",
  applicationName: "Guldkorn",
  appleWebApp: { capable: true, title: "Guldkorn", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  robots: { index: false, follow: false },
  formatDetection: { telephone: false, date: false, address: false, email: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf5ea" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1613" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="da" className={serif.variable}>
      <body>
        {children}
        <SwRegister />
      </body>
    </html>
  );
}
