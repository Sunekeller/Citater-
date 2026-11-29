"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ageLabel } from "@/lib/age";
import { formatDate } from "@/lib/dates";
import { apiFetch, errorMessage } from "@/lib/client";
import { photoUrl, type ChildDTO, type EmojiMap, type QuoteDTO, type TagInfo } from "@/lib/types";
import { FavoriteButton } from "./FavoriteButton";
import { EditIcon, TrashIcon } from "./Icons";
import { Lightbox } from "./Lightbox";
import { LONG_QUOTE, TagChip } from "./QuoteCard";
import { QuoteForm } from "./QuoteForm";

type Props = { quote: QuoteDTO; child: ChildDTO; emojis: EmojiMap; allTags: TagInfo[] };

/** Fuld visning af ét citat – med redigering på stedet, favorit og sletning til papirkurv. */
export function QuoteDetail({ quote, child, emojis, allTags }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const deleted = Boolean(quote.deletedAt);
  const age = ageLabel(child.birthDate, quote.saidAt);

  async function remove() {
    setBusy(true);
    try {
      await apiFetch(`/api/quotes/${quote.id}`, { method: "DELETE" });
      router.push("/?slettet=1");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      dialog.current?.close();
    }
  }

  async function restore() {
    setBusy(true);
    try {
      await apiFetch(`/api/quotes/${quote.id}/restore`, { method: "POST" });
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <QuoteForm
        key={quote.updatedAt}
        child={child}
        allTags={allTags}
        emojis={emojis}
        quote={quote}
        onCancel={() => setEditing(false)}
        onSaved={() => {
          // Siden genindlæses med de nye data og viser så citatet igen (komponenten får ny nøgle).
          router.refresh();
          setTimeout(() => setEditing(false), 4000); // sikkerhedsnet, hvis genindlæsningen trækker ud
        }}
      />
    );
  }

  return (
    <>
      {deleted && (
        <div className="notice" style={{ marginTop: 8 }}>
          <p>Dette guldkorn ligger i papirkurven.</p>
          <div className="photo-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn-primary" onClick={restore} disabled={busy}>
              Gendan
            </button>
          </div>
        </div>
      )}

      <article className="detail">
        {quote.text && <p className={`quote${quote.text.length > LONG_QUOTE ? " is-long" : ""}`}>{quote.text}</p>}
        {quote.context && <p className="context">{quote.context}</p>}
        <p className="meta">
          {formatDate(quote.saidAt)}
          {age && ` · ${age}`}
        </p>
        {quote.tags.length > 0 && (
          <div className="tags">
            {quote.tags.map((t) => (
              <TagChip key={t} tag={t} emojis={emojis} />
            ))}
          </div>
        )}
        {quote.photos.length > 0 && (
          <div className="detail-photos">
            {quote.photos.map((p, i) => (
              <button key={p.id} type="button" onClick={() => setLightbox(i)} aria-label={`Vis billede ${i + 1} i fuld størrelse`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photoUrl(p.id)} alt="" width={p.width} height={p.height} loading={i === 0 ? "eager" : "lazy"} decoding="async" />
              </button>
            ))}
          </div>
        )}
      </article>

      {error && (
        <p className="error" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}

      {!deleted && (
        <div className="actions">
          <FavoriteButton id={quote.id} initial={quote.isFavorite} className="btn fav" withLabel onChange={() => router.refresh()} />
          <button type="button" className="btn" onClick={() => setEditing(true)}>
            <EditIcon />
            Redigér
          </button>
          <button type="button" className="btn" onClick={() => dialog.current?.showModal()}>
            <TrashIcon />
            Slet
          </button>
        </div>
      )}

      <p className="byline">
        Oprettet af {quote.createdBy.name} d. {formatDate(quote.createdAt.slice(0, 10))}
        {quote.updatedAt.slice(0, 16) !== quote.createdAt.slice(0, 16) && ` · senest ændret ${formatDate(quote.updatedAt.slice(0, 10))}`}
      </p>

      <dialog className="confirm" ref={dialog} aria-labelledby="del-title">
        <h2 id="del-title">Slet dette guldkorn?</h2>
        <p>Det lægges i papirkurven og kan gendannes i 30 dage. Derefter slettes det permanent.</p>
        <div className="row">
          <button type="button" className="btn" onClick={() => dialog.current?.close()} autoFocus>
            Annullér
          </button>
          <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
            Slet
          </button>
        </div>
      </dialog>

      {lightbox !== null && <Lightbox photos={quote.photos} start={lightbox} onClose={() => setLightbox(null)} />}
    </>
  );
}
