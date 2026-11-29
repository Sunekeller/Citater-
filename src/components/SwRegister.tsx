"use client";

import { useEffect } from "react";

/** Registrerer service workeren, så appen kan installeres på hjemmeskærmen. */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
