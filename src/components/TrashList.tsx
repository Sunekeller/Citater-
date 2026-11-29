"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatDate } from "@/lib/dates";
import { apiFetch, errorMessage } from "@/lib/client";
import { photoUrl, type QuoteDTO } from "@/lib/types";

const TRASH_DAYS = 30;

function daysLeft(deletedAt: string, now: number): number {
  return Math.max(0, Math.ceil((Date.parse(deletedAt) + TRASH_DAYS * 86_400_000 - now) / 86_400_000));
}

export function TrashList({ quotes, now }: { quotes: QuoteDTO[]; now: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function act(id: string, kind: "restore" | "purge") {
    if (kind === "purge" && !window.confirm("Slet permanent? Det kan ikke fortrydes.")) return;
    setBusy(id);
    setError("");
    try {
      if (kind === "restore") await apiFetch(`/api/quotes/${id}/restore`, { method: "POST" });
      else await apiFetch(`/api/quotes/${id}?permanent=1`, { method: "DELETE" });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy("");
    }
  }

  if (quotes.length === 0) {
    return (
      <div className="empty">
        <p className="big">Papirkurven er tom</p>
        <p>Slettede guldkorn ligger her i 30 dage.</p>
      </div>
    );
  }

  return (
    <div className="stack" style={{ marginTop: 8 }}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {quotes.map((q) => {
        const left = daysLeft(q.deletedAt!, now);
        return (
          <article className="card trash-item" key={q.id} data-testid="trash-item">
            {q.text && <p className="quote">{q.text}</p>}
            {q.photos.length > 0 && (
              <div className="thumbs row5">
                {q.photos.map((p) => (
                  <div key={p.id} className="thumb">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoUrl(p.id, "thumb")} alt="" loading="lazy" />
                  </div>
                ))}
              </div>
            )}
            <p className="hint" style={{ marginTop: 10 }}>
              {formatDate(q.saidAt)} · slettes permanent om {left} {left === 1 ? "dag" : "dage"}
            </p>
            <div className="photo-actions" style={{ marginTop: 12, marginBottom: 8 }}>
              <button type="button" className="btn btn-primary btn-small" onClick={() => act(q.id, "restore")} disabled={busy === q.id}>
                Gendan
              </button>
              <button type="button" className="btn btn-small" onClick={() => act(q.id, "purge")} disabled={busy === q.id}>
                Slet permanent
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
