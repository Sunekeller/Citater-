"use client";

import { useEffect, useState } from "react";

const MESSAGES: Record<string, string> = {
  gemt: "Guldkorn gemt ✨",
  slettet: "Flyttet til papirkurven",
};

/** Kort bekræftelse efter gem/slet. Læser ?gemt=… / ?slettet=1 og rydder URL'en igen. */
export function Toast() {
  const [message, setMessage] = useState("");

  useEffect(() => {
    const url = new URL(window.location.href);
    const key = Object.keys(MESSAGES).find((k) => url.searchParams.has(k));
    if (!key) return;
    setMessage(MESSAGES[key]);
    url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    const t = setTimeout(() => setMessage(""), 3500);
    return () => clearTimeout(t);
  }, []);

  return (
    <div aria-live="polite" role="status">
      {message && <div className="toast">{message}</div>}
    </div>
  );
}
