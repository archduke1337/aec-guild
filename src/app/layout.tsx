import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PwaRegistration } from "@/components/pwa-registration";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: { default: "AEC Guild — Specialist AEC recruitment", template: "%s | AEC Guild" },
  description: "Specialist recruitment for architecture, engineering, construction and design.",
  applicationName: "AEC Guild",
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false }, // Foundation preview. Deliberate release gate.
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}<PwaRegistration /></body></html>;
}
