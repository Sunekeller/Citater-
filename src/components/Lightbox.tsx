"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { photoUrl, type PhotoDTO } from "@/lib/types";
import { BackIcon, CloseIcon, ForwardIcon } from "./Icons";

/** Billeder i fuld størrelse. Swipe mellem billederne (scroll-snap), piletaster og Esc på tastatur. */
export function Lightbox({ photos, start, onClose }: { photos: PhotoDTO[]; start: number; onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [index, setIndex] = useState(start);

  const go = useCallback(
    (i: number, smooth = true) => {
      const el = track.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(photos.length - 1, i));
      el.scrollTo({ left: clamped * el.clientWidth, behavior: smooth ? "smooth" : "instant" });
    },
    [photos.length],
  );

  useEffect(() => {
    go(start, false);
    const previous = document.activeElement as HTMLElement | null;
    closeBtn.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [go, start]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") go(index + 1);
      if (e.key === "ArrowLeft") go(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, onClose]);

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Billeder" data-testid="lightbox">
      <div
        className="lightbox-track"
        ref={track}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1)));
        }}
      >
        {photos.map((p, i) => (
          <div className="lightbox-slide" key={p.id} onClick={(e) => e.target === e.currentTarget && onClose()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(p.id)} alt={`Billede ${i + 1} af ${photos.length}`} width={p.width} height={p.height} loading={Math.abs(i - start) <= 1 ? "eager" : "lazy"} />
          </div>
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <div className="lightbox-count" aria-live="polite">
            {index + 1} / {photos.length}
          </div>
          {index > 0 && (
            <button type="button" className="icon-btn prev" aria-label="Forrige billede" onClick={() => go(index - 1)}>
              <BackIcon />
            </button>
          )}
          {index < photos.length - 1 && (
            <button type="button" className="icon-btn next" aria-label="Næste billede" onClick={() => go(index + 1)}>
              <ForwardIcon />
            </button>
          )}
        </>
      )}
      <button type="button" className="icon-btn close" aria-label="Luk" onClick={onClose} ref={closeBtn}>
        <CloseIcon />
      </button>
    </div>
  );
}
