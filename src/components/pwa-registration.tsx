"use client";

import { useEffect } from "react";

export function PwaRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Offline shell is optional. A failed worker registration must not block the website.
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // No personal data or browser fingerprint is logged.
    });
  }, []);
  return null;
}
