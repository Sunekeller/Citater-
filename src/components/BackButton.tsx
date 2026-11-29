"use client";

import { useRouter } from "next/navigation";
import { BackIcon } from "./Icons";

/** Tilbage til der, hvor man kom fra (så filtre og placering på tidslinjen bevares). */
export function BackButton({ fallback = "/" }: { fallback?: string }) {
  const router = useRouter();
  return (
    <a
      href={fallback}
      className="icon-btn"
      aria-label="Tilbage"
      onClick={(e) => {
        if (window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
    >
      <BackIcon />
    </a>
  );
}
