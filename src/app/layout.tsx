import type { Metadata,Viewport } from "next";
import type { ReactNode } from "react";
import { PwaRegistration } from "@/components/pwa-registration";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: "AEC Guild — Specialist AEC recruitment", template: "%s | AEC Guild" },
  description: "Specialist recruitment for architecture, engineering, construction and design.",
  applicationName: "AEC Guild",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{url:"/favicon.ico",sizes:"any"},{url:"/icons/icon-192.png",type:"image/png",sizes:"192x192"}],apple:[{url:"/icons/apple-touch-icon.png",sizes:"180x180",type:"image/png"}] },
  robots: { index: false, follow: false }, // Foundation preview. Deliberate release gate.
};

export const viewport:Viewport={themeColor:"#633742",colorScheme:"light"};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}<PwaRegistration /></body></html>;
}
