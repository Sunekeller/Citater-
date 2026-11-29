"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/client";
import { HeartIcon } from "./Icons";

export function FavoriteButton({
  id,
  initial,
  className = "icon-btn fav",
  withLabel = false,
  onChange,
}: {
  id: string;
  initial: boolean;
  className?: string;
  withLabel?: boolean;
  onChange?: (value: boolean) => void;
}) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (busy) return;
    const next = !on;
    setOn(next); // optimistisk
    setBusy(true);
    try {
      await apiFetch(`/api/quotes/${id}`, { method: "PATCH", json: { isFavorite: next } });
      onChange?.(next);
    } catch {
      setOn(!next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={className}
      aria-pressed={on}
      aria-label={withLabel ? undefined : on ? "Fjern som favorit" : "Markér som favorit"}
      onClick={toggle}
    >
      <HeartIcon />
      {withLabel && "Favorit"}
    </button>
  );
}
